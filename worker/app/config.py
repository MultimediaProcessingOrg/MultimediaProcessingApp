from __future__ import annotations

import os

DEFAULT_MEDIA_ROOT = "/media"
DEFAULT_MAX_CONCURRENT_JOBS = 2
DEFAULT_JOB_TIMEOUT_S = 1800.0
DEFAULT_CANCEL_GRACE_S = 10.0

def get_media_root() -> str:
    return os.path.realpath(os.environ.get("MEDIA_ROOT", DEFAULT_MEDIA_ROOT))

def get_internal_token() -> str:
    return os.environ.get("INTERNAL_TOKEN") or os.environ.get("INTERNAL_API_TOKEN") or ""

def ffmpeg_bin() -> str:
    return os.environ.get("FFMPEG_BIN", "ffmpeg")

def ffprobe_bin() -> str:
    return os.environ.get("FFPROBE_BIN", "ffprobe")

def _int_env(name: str, default: int) -> int:
    try:
        return int(os.environ.get(name, default))
    except (TypeError, ValueError):
        return default

def _float_env(name: str, default: float) -> float:
    try:
        return float(os.environ.get(name, default))
    except (TypeError, ValueError):
        return default

def max_concurrent_jobs() -> int:
    return max(1, _int_env("MAX_CONCURRENT_JOBS", DEFAULT_MAX_CONCURRENT_JOBS))

def job_timeout_s() -> float:
    return max(1.0, _float_env("JOB_TIMEOUT_S", DEFAULT_JOB_TIMEOUT_S))

def cancel_grace_s() -> float:
    return max(0.1, _float_env("CANCEL_GRACE_S", DEFAULT_CANCEL_GRACE_S))
