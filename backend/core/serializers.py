from __future__ import annotations

from django.conf import settings
from rest_framework import serializers

from .choices import JobStatus, JobType, SourceFileStatus
from .models import (
    Job,
    MediaMetadata,
    OperationHistory,
    OutputFile,
    SourceFile,
    User,
)
from .validators import validate_job_params

class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ("id", "username", "email", "role", "is_staff", "is_superuser")
        read_only_fields = fields

class MediaMetadataSerializer(serializers.ModelSerializer):
    class Meta:
        model = MediaMetadata
        fields = (
            "duration_s",
            "width",
            "height",
            "fps",
            "video_codec",
            "audio_codec",
            "video_profile",
            "audio_profile",
            "container",
            "audio_channels",
            "sample_rate_hz",
            "bitrate_bps",
            "stream_count",
            "probed_at",
        )
        read_only_fields = fields

class SourceFileSerializer(serializers.ModelSerializer):
    metadata = MediaMetadataSerializer(read_only=True)
    owner = serializers.UUIDField(source="owner_id", read_only=True)

    class Meta:
        model = SourceFile
        fields = (
            "id",
            "owner",
            "original_name",
            "storage_path",
            "size_bytes",
            "sha256",
            "mime_type",
            "status",
            "is_deleted",
            "uploaded_at",
            "metadata",
        )
        read_only_fields = fields

class SourceFileUploadSerializer(serializers.Serializer):

    file = serializers.FileField()

    def validate_file(self, value):
        max_bytes = int(settings.MAX_UPLOAD_SIZE_MB) * 1024 * 1024
        if file_size(value) > max_bytes:
            raise serializers.ValidationError(
                f"Plik przekracza limit {settings.MAX_UPLOAD_SIZE_MB} MB."
            )
        return value

def file_size(uploaded_file) -> int:
    size = getattr(uploaded_file, "size", None)
    if size is not None:
        return int(size)
    try:
        return int(uploaded_file.seek(0, 2))
    except Exception:
        return 0

class OutputFileSerializer(serializers.ModelSerializer):
    class Meta:
        model = OutputFile
        fields = (
            "id",
            "file_name",
            "format",
            "size_bytes",
            "width",
            "height",
            "duration_s",
            "created_at",
        )
        read_only_fields = fields

class JobSerializer(serializers.ModelSerializer):

    output_files = OutputFileSerializer(many=True, read_only=True)
    source_file = serializers.UUIDField(source="source_file_id", read_only=True)
    owner = serializers.UUIDField(source="owner_id", read_only=True)

    class Meta:
        model = Job
        fields = (
            "id",
            "owner",
            "source_file",
            "type",
            "status",
            "progress",
            "stage",
            "params",
            "error_message",
            "attempts",
            "created_at",
            "started_at",
            "finished_at",
            "output_files",
        )
        read_only_fields = fields

class JobCreateSerializer(serializers.Serializer):

    source_file = serializers.UUIDField()
    type = serializers.ChoiceField(choices=JobType.choices)
    params = serializers.JSONField(required=False, default=dict)

    def validate(self, attrs):
        request = self.context["request"]
        user = request.user
        source_file_id = attrs["source_file"]

        qs = SourceFile.objects.filter(id=source_file_id, is_deleted=False)
        if not user.is_admin_role:
            qs = qs.filter(owner=user)
        source_file = qs.first()
        if source_file is None:
            raise serializers.ValidationError(
                {"source_file": ["Plik nie istnieje lub brak dostępu."]}
            )

        job_type = attrs["type"]
        if source_file.status == SourceFileStatus.REJECTED:
            raise serializers.ValidationError(
                {"source_file": ["Plik został odrzucony przez inspekcję."]}
            )
        if source_file.status != SourceFileStatus.READY and job_type != JobType.INSPECT:
            raise serializers.ValidationError(
                {
                    "source_file": [
                        "Plik nie jest gotowy (status != READY). Poczekaj na inspekcję."
                    ]
                }
            )

        try:
            normalized = validate_job_params(job_type, attrs.get("params") or {})
        except serializers.ValidationError as exc:
            raise serializers.ValidationError({"params": exc.detail})

        attrs["params"] = normalized
        attrs["source_file_obj"] = source_file
        return attrs

class OperationHistorySerializer(serializers.ModelSerializer):
    user = serializers.UUIDField(source="user_id", read_only=True)
    job = serializers.UUIDField(source="job_id", read_only=True, allow_null=True)
    source_file = serializers.UUIDField(
        source="source_file_id", read_only=True, allow_null=True
    )

    class Meta:
        model = OperationHistory
        fields = (
            "id",
            "user",
            "action",
            "job",
            "source_file",
            "details",
            "created_at",
        )
        read_only_fields = fields

class JobStatusUpdateSerializer(serializers.Serializer):

    status = serializers.ChoiceField(choices=JobStatus.choices)
    progress = serializers.IntegerField(min_value=0, max_value=100, required=False)
    stage = serializers.CharField(required=False)
    error_message = serializers.CharField(required=False, allow_blank=True)
