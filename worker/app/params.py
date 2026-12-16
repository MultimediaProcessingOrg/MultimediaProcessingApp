from __future__ import annotations

from typing import Literal, Union

from pydantic import BaseModel, ConfigDict, Field, model_validator

TARGET_CONTAINERS = Literal["mp4", "mkv", "webm", "mov", "avi"]
VIDEO_CODECS = Literal["h264", "h265", "vp9"]
AUDIO_CODECS_TRANSCODE = Literal["aac", "opus", "mp2", "copy"]
AUDIO_CODECS_AUDIO = Literal["aac", "mp3", "opus", "flac"]
AUDIO_OUTPUT_FORMATS = Literal["mp3", "aac", "wav", "flac", "ogg", "opus"]
RESOLUTIONS = Literal["240p", "360p", "480p", "720p", "1080p", "original"]
PREVIEW_RESOLUTIONS = Literal["360p", "480p"]
FPS_CHOICES = Union[Literal[24, 25, 30, 60], Literal["original"]]
PRESETS = Literal[
    "ultrafast",
    "superfast",
    "veryfast",
    "faster",
    "fast",
    "medium",
    "slow",
    "slower",
    "veryslow",
]
SAMPLE_RATES = Literal[22050, 44100, 48000]
CHANNELS = Literal[1, 2]
IMAGE_FORMATS = Literal["jpg", "png", "webp"]

JOB_TYPES = ("TRANSCODE", "THUMBNAIL", "GIF", "PREVIEW", "AUDIO_PROCESS", "INSPECT")

class _ParamsModel(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    @model_validator(mode="before")
    @classmethod
    def _replace_explicit_nulls_with_defaults(cls, data):
        if not isinstance(data, dict):
            return data
        normalized = {}
        for key, value in data.items():
            field = cls.model_fields.get(key)
            if value is None and field is not None and field.default is not None:
                normalized[key] = field.default
            else:
                normalized[key] = value
        return normalized

class TranscodeParams(_ParamsModel):
    target_container: TARGET_CONTAINERS = "mp4"
    video_codec: VIDEO_CODECS = "h264"
    audio_codec: AUDIO_CODECS_TRANSCODE = "aac"
    resolution: RESOLUTIONS = "original"
    fps: FPS_CHOICES = "original"
    video_bitrate_kbps: int | None = Field(default=None, ge=100, le=100000)
    crf: int = Field(default=23, ge=18, le=40)
    preset: PRESETS = "medium"
    audio_bitrate_kbps: int | None = Field(default=None, ge=32, le=512)
    sample_rate_hz: SAMPLE_RATES | None = None
    channels: CHANNELS | None = None
    start_time_s: float | None = Field(default=None, ge=0, le=86400)
    duration_s: float | None = Field(default=None, ge=0.1, le=86400)

class ThumbnailParams(_ParamsModel):
    time_s: float | None = Field(default=1.0, ge=0, le=86400)
    width: int | None = Field(default=640, ge=64, le=1920)
    height: int | None = Field(default=None, ge=64, le=1920)
    format: IMAGE_FORMATS = "jpg"

class GifParams(_ParamsModel):
    start_time_s: float | None = Field(default=0.0, ge=0, le=86400)
    duration_s: float | None = Field(default=10.0, ge=0.1, le=30)
    fps: int | None = Field(default=15, ge=5, le=25)
    width: int | None = Field(default=480, ge=128, le=640)

class PreviewParams(_ParamsModel):
    preview_length_s: float | None = Field(default=30.0, ge=1, le=60)
    resolution: PREVIEW_RESOLUTIONS = "360p"
    audio: bool | None = True

class AudioProcessParams(_ParamsModel):
    audio_codec: AUDIO_CODECS_AUDIO = "aac"
    output_format: AUDIO_OUTPUT_FORMATS | None = None
    audio_bitrate_kbps: int | None = Field(default=192, ge=32, le=512)
    sample_rate_hz: SAMPLE_RATES | None = 48000
    channels: CHANNELS | None = None
    loudnorm: bool | None = False
    volume: float | None = Field(default=None, ge=-60, le=60)
    denoise: bool | None = False
    start_time_s: float | None = Field(default=None, ge=0, le=86400)
    duration_s: float | None = Field(default=None, ge=0.1, le=86400)

class InspectParams(_ParamsModel):

PARAMS_MODELS: dict[str, type[BaseModel]] = {
    "TRANSCODE": TranscodeParams,
    "THUMBNAIL": ThumbnailParams,
    "GIF": GifParams,
    "PREVIEW": PreviewParams,
    "AUDIO_PROCESS": AudioProcessParams,
    "INSPECT": InspectParams,
}

class ParamValidationError(ValueError):

def validate_params(job_type: str, params: dict | None):
    model_cls = PARAMS_MODELS.get(job_type)
    if model_cls is None:
        raise ParamValidationError(f"Nieznany typ zadania: {job_type}")
    if params is None:
        params = {}
    if not isinstance(params, dict):
        raise ParamValidationError("params musi być obiektem JSON.")
    try:
        return model_cls.model_validate(params)
    except Exception as exc:
        raise ParamValidationError(str(exc)) from exc
