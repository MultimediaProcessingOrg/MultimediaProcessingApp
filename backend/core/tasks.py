from __future__ import annotations

import logging
import os
import time
from pathlib import Path

from celery import shared_task
from django.conf import settings
from django.db import transaction
from django.utils import timezone

from .choices import (
    ACTIVE_JOB_STATUSES,
    TERMINAL_JOB_STATUSES,
    HistoryAction,
    JobStage,
    JobStatus,
    SourceFileStatus,
)
from .models import Job, MediaMetadata, OutputFile, SourceFile
from .services import (
    FastAPIClient,
    FastAPIError,
    absolute_media_path,
    build_output_dir,
    record_history,
)

logger = logging.getLogger("core.tasks")

def _log(level, message, **extra):
    logger.log(level, message, extra=extra)

def enqueue_inspect_file(source_file: SourceFile) -> str | None:
    result = inspect_file.apply_async(args=[str(source_file.id)], queue=settings.CELERY_TASK_DEFAULT_QUEUE)
    return result.id

def enqueue_process_job(job: Job) -> str | None:
    if job.celery_task_id and job.status in ACTIVE_JOB_STATUSES:
        _log(logging.INFO, "process_job już zakolejkowany — pomijam", job_id=job.id)
        return job.celery_task_id

    result = process_job.apply_async(
        args=[str(job.id)], queue=settings.CELERY_TASK_DEFAULT_QUEUE
    )
    Job.objects.filter(pk=job.pk).update(celery_task_id=result.id)
    job.celery_task_id = result.id
    return result.id

def enqueue_cancel_job(job: Job) -> str | None:
    result = cancel_job.apply_async(
        args=[str(job.id)], queue=settings.CELERY_TASK_DEFAULT_QUEUE
    )
    return result.id

@shared_task(bind=True, name="core.inspect_file", max_retries=3, acks_late=True)
def inspect_file(self, source_file_id: str):
    try:
        source_file = SourceFile.objects.get(pk=source_file_id)
    except SourceFile.DoesNotExist:
        _log(logging.WARNING, "inspect_file: brak SourceFile", source_file_id=source_file_id)
        return {"status": "missing"}

    if source_file.is_deleted:
        return {"status": "deleted"}

    SourceFile.objects.filter(pk=source_file.pk).update(status=SourceFileStatus.INSPECTING)

    client = FastAPIClient()
    try:
        data = client.inspect(source_file.storage_path)
    except FastAPIError as exc:
        if self.request.retries < self.max_retries:
            _log(logging.WARNING, f"inspect_file retry: {exc}", source_file_id=source_file_id)
            raise self.retry(exc=exc, countdown=2 ** self.request.retries)
        _reject_source_file(source_file, str(exc))
        return {"status": "rejected", "error": str(exc)}

    _save_metadata(source_file, data)
    return {"status": "ready"}

def _save_metadata(source_file: SourceFile, data: dict) -> None:
    streams = data.get("streams_raw") or data.get("streams") or []
    video_stream = next(
        (s for s in streams if s.get("codec_type") == "video"), {}
    ) if isinstance(streams, list) else {}
    audio_stream = next(
        (s for s in streams if s.get("codec_type") == "audio"), {}
    ) if isinstance(streams, list) else {}

    MediaMetadata.objects.update_or_create(
        source_file=source_file,
        defaults={
            "duration_s": data.get("duration_s"),
            "width": data.get("width"),
            "height": data.get("height"),
            "fps": data.get("fps"),
            "video_codec": data.get("video_codec"),
            "audio_codec": data.get("audio_codec"),
            "video_profile": data.get("video_profile") or video_stream.get("profile"),
            "audio_profile": data.get("audio_profile") or audio_stream.get("profile"),
            "container": data.get("container"),
            "audio_channels": data.get("audio_channels"),
            "sample_rate_hz": data.get("sample_rate_hz"),
            "bitrate_bps": data.get("bitrate_bps"),
            "stream_count": data.get("stream_count")
            or (len(streams) if isinstance(streams, list) else None),
            "streams_raw": data.get("streams_raw") or data,
            "probed_at": timezone.now(),
        },
    )
    SourceFile.objects.filter(pk=source_file.pk).update(status=SourceFileStatus.READY)
    _log(logging.INFO, "inspect_file: READY", source_file_id=source_file.id)

def _reject_source_file(source_file: SourceFile, error: str) -> None:
    SourceFile.objects.filter(pk=source_file.pk).update(status=SourceFileStatus.REJECTED)
    try:
        path = absolute_media_path(source_file.storage_path)
        if os.path.exists(path):
            os.remove(path)
    except (ValueError, OSError):
        _log(logging.WARNING, "inspect_file: nie udało się usunąć pliku", source_file_id=source_file.id)
    record_history(
        user=source_file.owner,
        action=HistoryAction.FILE_REJECTED,
        source_file=source_file,
        details={"error": error},
    )

@shared_task(bind=True, name="core.process_job", max_retries=3, acks_late=True)
def process_job(self, job_id: str):
    try:
        job = Job.objects.select_related("source_file", "owner").get(pk=job_id)
    except Job.DoesNotExist:
        _log(logging.WARNING, "process_job: brak Job", job_id=job_id)
        return {"status": "missing"}

    if job.status in TERMINAL_JOB_STATUSES:
        _log(logging.INFO, "process_job: status końcowy — pomijam", job_id=job.id)
        return {"status": job.status}

    if job.cancel_requested:
        _mark_revoked(job, reason="Anulowano przed startem.")
        return {"status": JobStatus.REVOKED}

    Job.objects.filter(pk=job.pk).update(
        status=JobStatus.STARTED,
        stage=JobStage.VALIDATING,
        started_at=job.started_at or timezone.now(),
        attempts=job.attempts + 1,
        error_message=None,
    )
    job.refresh_from_db()

    client = FastAPIClient()
    internal_job_id = job.internal_job_id or str(job.id)
    Job.objects.filter(pk=job.pk).update(internal_job_id=internal_job_id)

    payload = {
        "job_id": internal_job_id,
        "type": job.type,
        "params": job.params,
        "input_path": job.source_file.storage_path,
        "output_dir": build_output_dir(job.owner_id, job.id),
    }

    try:
        client.process(payload)
    except FastAPIError as exc:
        return _handle_fastapi_error(self, job, exc)

    return _poll_until_done(self, job, client, internal_job_id)

def _handle_fastapi_error(task, job: Job, exc: FastAPIError):
    if task.request.retries < task.max_retries:
        _log(logging.WARNING, f"process_job retry: {exc}", job_id=job.id)
        raise task.retry(exc=exc, countdown=2 ** task.request.retries)
    _mark_failure(job, str(exc))
    return {"status": JobStatus.FAILURE, "error": str(exc)}

def _poll_until_done(task, job: Job, client: FastAPIClient, internal_job_id: str):
    interval = float(getattr(settings, "JOB_POLL_INTERVAL_S", 1.0))
    deadline = time.monotonic() + float(getattr(settings, "JOB_TIMEOUT_S", 1800))

    while True:
        job.refresh_from_db()
        if job.status in TERMINAL_JOB_STATUSES:
            return {"status": job.status}

        if job.cancel_requested:
            try:
                client.cancel(internal_job_id)
            except FastAPIError as exc:
                _log(logging.WARNING, f"cancel w trakcie pollingu: {exc}", job_id=job.id)
            _mark_revoked(job, reason="Anulowano przez użytkownika.")
            return {"status": JobStatus.REVOKED}

        if time.monotonic() > deadline:
            _mark_failure(job, "Przekroczono limit czasu zadania.")
            return {"status": JobStatus.FAILURE}

        try:
            status_data = client.job_status(internal_job_id)
        except FastAPIError as exc:
            return _handle_fastapi_error(task, job, exc)

        remote_status = (status_data.get("status") or "").upper()
        progress = status_data.get("progress")
        stage = status_data.get("stage")

        if remote_status in ("RUNNING", "STARTED", "PROGRESS"):
            update = {
                "status": JobStatus.PROGRESS,
                "progress": max(0, min(100, int(progress or 0))),
            }
            if stage:
                update["stage"] = _normalize_stage(stage)
            Job.objects.filter(pk=job.pk).update(**update)
        elif remote_status == "SUCCESS":
            _mark_success(job, status_data)
            return {"status": JobStatus.SUCCESS}
        elif remote_status == "FAILURE":
            _mark_failure(job, status_data.get("error") or "Błąd przetwarzania.")
            return {"status": JobStatus.FAILURE}
        elif remote_status in ("CANCELLED", "CANCELED", "REVOKED"):
            _mark_revoked(job, reason="Anulowano przez użytkownika.")
            return {"status": JobStatus.REVOKED}

        if interval > 0:
            time.sleep(interval)

def _normalize_stage(stage: str) -> str:
    stage = (stage or "").upper()
    valid = {c for c, _ in JobStage.choices}
    return stage if stage in valid else JobStage.ENCODING

def _mark_success(job: Job, status_data: dict) -> None:
    outputs = status_data.get("outputs") or []
    with transaction.atomic():
        for rel_path in outputs:
            _create_output_file(job, rel_path)
        Job.objects.filter(pk=job.pk).update(
            status=JobStatus.SUCCESS,
            progress=100,
            stage=JobStage.DONE,
            finished_at=timezone.now(),
            error_message=None,
        )
    record_history(
        user=job.owner,
        action=HistoryAction.JOB_SUCCESS,
        job=job,
        source_file=job.source_file,
        details={"outputs": outputs},
    )
    _log(logging.INFO, "process_job: SUCCESS", job_id=job.id)

def _create_output_file(job: Job, rel_path: str) -> OutputFile:
    file_name = Path(rel_path).name
    fmt = Path(rel_path).suffix.lower().lstrip(".")
    size_bytes = None
    try:
        abs_path = absolute_media_path(rel_path)
        if os.path.exists(abs_path):
            size_bytes = os.path.getsize(abs_path)
    except (ValueError, OSError):
        pass
    return OutputFile.objects.create(
        job=job,
        storage_path=rel_path,
        file_name=file_name,
        format=fmt,
        size_bytes=size_bytes,
    )

def _mark_failure(job: Job, error: str) -> None:
    Job.objects.filter(pk=job.pk).update(
        status=JobStatus.FAILURE,
        stage=JobStage.DONE,
        finished_at=timezone.now(),
        error_message=error[:2000],
    )
    record_history(
        user=job.owner,
        action=HistoryAction.JOB_FAILURE,
        job=job,
        source_file=job.source_file,
        details={"error": error},
    )
    _log(logging.ERROR, "process_job: FAILURE", job_id=job.id)

def _mark_revoked(job: Job, reason: str = "") -> None:
    Job.objects.filter(pk=job.pk).update(
        status=JobStatus.REVOKED,
        stage=JobStage.DONE,
        finished_at=timezone.now(),
        error_message=reason or None,
    )
    record_history(
        user=job.owner,
        action=HistoryAction.JOB_CANCELLED,
        job=job,
        source_file=job.source_file,
        details={"reason": reason},
    )
    _log(logging.INFO, "process_job: REVOKED", job_id=job.id)

@shared_task(bind=True, name="core.cancel_job", max_retries=3, acks_late=True)
def cancel_job(self, job_id: str):
    try:
        job = Job.objects.select_related("source_file", "owner").get(pk=job_id)
    except Job.DoesNotExist:
        return {"status": "missing"}

    if job.status in TERMINAL_JOB_STATUSES:
        return {"status": job.status}

    internal_job_id = job.internal_job_id or str(job.id)
    client = FastAPIClient()
    try:
        client.cancel(internal_job_id)
    except FastAPIError as exc:
        if exc.status_code == 404:
            _mark_revoked(job, reason="Anulowano (usługa nie zna zadania).")
            return {"status": JobStatus.REVOKED}
        if self.request.retries < self.max_retries:
            raise self.retry(exc=exc, countdown=2 ** self.request.retries)
        _mark_failure(job, f"Nie udało się anulować: {exc}")
        return {"status": JobStatus.FAILURE}

    _mark_revoked(job, reason="Anulowano przez użytkownika.")
    return {"status": JobStatus.REVOKED}
