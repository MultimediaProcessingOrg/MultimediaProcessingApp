from __future__ import annotations

import logging
import os
import shutil
import tempfile

from django.conf import settings
from django.db import transaction
from django.http import FileResponse, Http404
from django.utils import timezone
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle

from . import tasks
from .choices import (
    ACTIVE_JOB_STATUSES,
    RETRYABLE_JOB_STATUSES,
    HistoryAction,
    JobStage,
    JobStatus,
    SourceFileStatus,
)
from .models import Job, OperationHistory, OutputFile, SourceFile
from .permissions import IsOwnerOrAdmin
from .serializers import (
    JobCreateSerializer,
    JobSerializer,
    OperationHistorySerializer,
    SourceFileSerializer,
    SourceFileUploadSerializer,
)
from .services import (
    UploadValidationError,
    absolute_media_path,
    build_storage_path,
    compute_sha256,
    record_history,
    validate_upload_extension,
    validate_upload_mime,
    validate_upload_size,
)

logger = logging.getLogger("core.views")

class SourceFileViewSet(
    mixins.CreateModelMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    permission_classes = [IsAuthenticated, IsOwnerOrAdmin]
    parser_classes = [MultiPartParser, FormParser]
    serializer_class = SourceFileSerializer
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "upload"

    def get_queryset(self):
        user = self.request.user
        qs = SourceFile.objects.select_related("metadata").filter(is_deleted=False)
        if not user.is_admin_role:
            qs = qs.filter(owner=user)
        status_filter = self.request.query_params.get("status")
        if status_filter:
            qs = qs.filter(status=status_filter)
        search = self.request.query_params.get("search")
        if search:
            qs = qs.filter(original_name__icontains=search)
        return qs

    def get_throttles(self):
        if self.request.method == "POST":
            return [ScopedRateThrottle()]
        return []

    def create(self, request, *args, **kwargs):
        upload_serializer = SourceFileUploadSerializer(data=request.data)
        upload_serializer.is_valid(raise_exception=True)
        uploaded = upload_serializer.validated_data["file"]

        upload_size = uploaded.size or 0
        try:
            ext = validate_upload_extension(uploaded.name)
            validate_upload_size(upload_size)
        except UploadValidationError as exc:
            raise ValidationError(exc.detail)

        media_root = settings.MEDIA_ROOT
        os.makedirs(media_root, exist_ok=True)
        tmp_dir = os.path.join(media_root, "tmp")
        os.makedirs(tmp_dir, exist_ok=True)

        fd, tmp_path = tempfile.mkstemp(dir=tmp_dir, suffix=f".{ext}")
        os.close(fd)
        try:
            with open(tmp_path, "wb") as dest:
                for chunk in uploaded.chunks():
                    dest.write(chunk)

            try:
                mime = validate_upload_mime(tmp_path, ext)
            except UploadValidationError as exc:
                raise ValidationError(exc.detail)

            sha256 = compute_sha256(tmp_path)
            rel_path = build_storage_path(request.user.id, ext)
            abs_path = absolute_media_path(rel_path)
            os.makedirs(os.path.dirname(abs_path), exist_ok=True)
            shutil.move(tmp_path, abs_path)
        finally:
            if os.path.exists(tmp_path):
                os.remove(tmp_path)

        with transaction.atomic():
            source_file = SourceFile.objects.create(
                owner=request.user,
                original_name=uploaded.name[:255],
                storage_path=rel_path,
                size_bytes=upload_size,
                sha256=sha256,
                mime_type=mime,
                status=SourceFileStatus.UPLOADED,
            )
            record_history(
                user=request.user,
                action=HistoryAction.FILE_UPLOADED,
                source_file=source_file,
                details={
                    "original_name": source_file.original_name,
                    "size_bytes": source_file.size_bytes,
                    "mime_type": mime,
                },
            )

        try:
            tasks.enqueue_inspect_file(source_file)
        except Exception:
            logger.exception("Nie udało się zakolejkować inspect_file", extra={"source_file_id": source_file.id})

        serializer = self.get_serializer(source_file)
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    def destroy(self, request, *args, **kwargs):
        source_file = self.get_object()
        with transaction.atomic():
            SourceFile.objects.filter(pk=source_file.pk).update(is_deleted=True)
            record_history(
                user=request.user,
                action=HistoryAction.FILE_DELETED,
                source_file=source_file,
                details={"original_name": source_file.original_name},
            )
        return Response(status=status.HTTP_204_NO_CONTENT)

class JobViewSet(
    mixins.CreateModelMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    viewsets.GenericViewSet,
):
    permission_classes = [IsAuthenticated, IsOwnerOrAdmin]
    serializer_class = JobSerializer

    def get_queryset(self):
        user = self.request.user
        qs = Job.objects.select_related("source_file").prefetch_related("output_files")
        if not user.is_admin_role:
            qs = qs.filter(owner=user)
        status_filter = self.request.query_params.get("status")
        if status_filter:
            qs = qs.filter(status=status_filter)
        status_in = self.request.query_params.get("status__in")
        if status_in:
            qs = qs.filter(status__in=[s.strip() for s in status_in.split(",") if s.strip()])
        type_filter = self.request.query_params.get("type")
        if type_filter:
            qs = qs.filter(type=type_filter)
        source_file = self.request.query_params.get("source_file")
        if source_file:
            qs = qs.filter(source_file_id=source_file)
        return qs

    def create(self, request, *args, **kwargs):
        serializer = JobCreateSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        with transaction.atomic():
            job = Job.objects.create(
                owner=request.user,
                source_file=data["source_file_obj"],
                type=data["type"],
                params=data["params"],
                status=JobStatus.PENDING,
                stage=JobStage.QUEUED,
                progress=0,
            )
            record_history(
                user=request.user,
                action=HistoryAction.JOB_CREATED,
                job=job,
                source_file=job.source_file,
                details={"type": job.type, "params": job.params},
            )

        try:
            tasks.enqueue_process_job(job)
        except Exception:
            logger.exception("Nie udało się zakolejkować process_job", extra={"job_id": job.id})

        job.refresh_from_db()
        return Response(JobSerializer(job).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def cancel(self, request, *args, **kwargs):
        job = self.get_object()

        if job.status == JobStatus.REVOKED:
            return Response(JobSerializer(job).data, status=status.HTTP_200_OK)
        if job.status in (JobStatus.SUCCESS, JobStatus.FAILURE):
            return Response(
                {"detail": "Nie można anulować zakończonego zadania."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            Job.objects.filter(pk=job.pk).update(cancel_requested=True)
            if job.status == JobStatus.PENDING:
                Job.objects.filter(pk=job.pk).update(
                    status=JobStatus.REVOKED,
                    stage=JobStage.DONE,
                    finished_at=timezone.now(),
                )
                record_history(
                    user=request.user,
                    action=HistoryAction.JOB_CANCELLED,
                    job=job,
                    source_file=job.source_file,
                    details={"reason": "Anulowano przed startem."},
                )

        try:
            tasks.enqueue_cancel_job(job)
        except Exception:
            logger.exception("Nie udało się zakolejkować cancel_job", extra={"job_id": job.id})

        job.refresh_from_db()
        return Response(JobSerializer(job).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["post"])
    def retry(self, request, *args, **kwargs):
        job = self.get_object()

        if job.status in ACTIVE_JOB_STATUSES:
            return Response(JobSerializer(job).data, status=status.HTTP_200_OK)

        if job.status not in RETRYABLE_JOB_STATUSES:
            return Response(
                {"detail": "Ponowienie dozwolone tylko dla FAILURE/REVOKED."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if job.attempts >= settings.MAX_JOB_ATTEMPTS:
            return Response(
                {"detail": f"Przekroczono limit prób ({settings.MAX_JOB_ATTEMPTS})."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            Job.objects.filter(pk=job.pk).update(
                status=JobStatus.PENDING,
                stage=JobStage.QUEUED,
                progress=0,
                error_message=None,
                cancel_requested=False,
                celery_task_id=None,
                internal_job_id=None,
                started_at=None,
                finished_at=None,
            )
            record_history(
                user=request.user,
                action=HistoryAction.JOB_RETRIED,
                job=job,
                source_file=job.source_file,
                details={"attempts": job.attempts},
            )

        job.refresh_from_db()
        try:
            tasks.enqueue_process_job(job)
        except Exception:
            logger.exception("Nie udało się zakolejkować process_job (retry)", extra={"job_id": job.id})

        job.refresh_from_db()
        return Response(JobSerializer(job).data, status=status.HTTP_200_OK)

    @action(detail=True, methods=["get"])
    def download(self, request, *args, **kwargs):
        job = self.get_object()

        output_id = request.query_params.get("output_id")
        outputs = job.output_files.all()
        if output_id:
            output = outputs.filter(id=output_id).first()
        else:
            output = outputs.first()

        if output is None:
            raise Http404("Brak pliku wynikowego dla tego zadania.")

        try:
            abs_path = absolute_media_path(output.storage_path)
        except ValueError:
            raise Http404("Nieprawidłowa ścieżka pliku.")

        if not os.path.exists(abs_path):
            raise Http404("Plik wynikowy nie istnieje na dysku.")

        return FileResponse(
            open(abs_path, "rb"),
            as_attachment=True,
            filename=output.file_name,
        )

class OperationHistoryViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    permission_classes = [IsAuthenticated]
    serializer_class = OperationHistorySerializer

    def get_queryset(self):
        user = self.request.user
        qs = OperationHistory.objects.select_related("job", "source_file")
        if not user.is_admin_role:
            qs = qs.filter(user=user)
        action_filter = self.request.query_params.get("action")
        if action_filter:
            qs = qs.filter(action=action_filter)
        job_filter = self.request.query_params.get("job")
        if job_filter:
            qs = qs.filter(job_id=job_filter)
        return qs

def page_not_found(request, exception=None):
    from django.http import JsonResponse

    return JsonResponse({"detail": "Not found."}, status=404)
