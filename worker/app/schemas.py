from __future__ import annotations

from typing import Any

from pydantic import AliasChoices, BaseModel, ConfigDict, Field

class ProcessRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True, extra="ignore")

    job_id: str = Field(min_length=1, max_length=128)
    job_type: str = Field(
        validation_alias=AliasChoices("job_type", "type"),
        description="TRANSCODE | THUMBNAIL | GIF | PREVIEW | AUDIO_PROCESS | INSPECT",
    )
    source_path: str = Field(
        validation_alias=AliasChoices("source_path", "input_path"),
        description="Path relative to MEDIA_ROOT.",
    )
    output_dir: str = Field(description="Directory relative to MEDIA_ROOT.")
    params: dict[str, Any] = Field(default_factory=dict)

class ProcessAccepted(BaseModel):
    job_id: str
    status: str

class JobStatusResponse(BaseModel):
    job_id: str
    status: str
    progress: int = 0
    stage: str | None = None
    error: str | None = None
    output_path: str | None = None
    output_size: int | None = None
    outputs: list[str] = Field(default_factory=list)

class CancelResponse(BaseModel):
    job_id: str
    status: str

class HealthResponse(BaseModel):
    status: str
    ffmpeg: bool
    ffprobe: bool
