from __future__ import annotations

import logging
import os
from dataclasses import dataclass, field

from .params import (
    AudioProcessParams,
    GifParams,
    ParamValidationError,
    PreviewParams,
    ThumbnailParams,
    TranscodeParams,
)

logger = logging.getLogger("worker.ffmpeg")

RESOLUTION_HEIGHTS = {
    "240p": 240,
    "360p": 360,
    "480p": 480,
    "720p": 720,
    "1080p": 1080,
}

VIDEO_CODEC_ARGS = {
    "h264": ["-c:v", "libx264"],
    "h265": ["-c:v", "libx265"],
    "vp9": ["-c:v", "libvpx-vp9"],
}

AUDIO_CODEC_ARGS = {
    "aac": ["-c:a", "aac"],
    "opus": ["-c:a", "libopus"],
    "mp2": ["-c:a", "mp2"],
    "mp3": ["-c:a", "libmp3lame"],
    "flac": ["-c:a", "flac"],
    "copy": ["-c:a", "copy"],
}

CONTAINER_EXT = {
    "mp4": "mp4",
    "mkv": "mkv",
    "webm": "webm",
    "mov": "mov",
    "avi": "avi",
}

AUDIO_EXT = {
    "mp3": "mp3",
    "aac": "aac",
    "wav": "wav",
    "flac": "flac",
    "ogg": "ogg",
    "opus": "opus",
}

IMAGE_EXT = {"jpg": "jpg", "png": "png", "webp": "webp"}

AUDIO_CODEC_DEFAULT_EXT = {"aac": "aac", "mp3": "mp3", "opus": "opus", "flac": "flac"}

BASE_ARGS = ["-hide_banner", "-nostdin", "-y", "-loglevel", "error"]
PROGRESS_ARGS = ["-progress", "pipe:1", "-nostats"]

@dataclass
class FFmpegPlan:

    args: list[str]
    output_path: str
    temp_files: list[str] = field(default_factory=list)

    def as_command(self) -> str:
        return " ".join(self.args)

def _scale_by_height(height: int) -> list[str]:
    return ["-vf", f"scale=-2:{height}"]

def _fps_args(fps) -> list[str]:
    if fps in (None, "original"):
        return []
    return ["-r", str(int(fps))]

def _seek_args(start_time_s: float | None, duration_s: float | None) -> list[str]:
    args: list[str] = []
    if start_time_s is not None:
        args += ["-ss", f"{float(start_time_s):.3f}"]
    if duration_s is not None:
        args += ["-t", f"{float(duration_s):.3f}"]
    return args

def _output_path(output_dir: str, stem: str, ext: str) -> str:
    return os.path.join(output_dir, f"{stem}.{ext}")

def _plan_transcode(params: TranscodeParams, source: str, output_dir: str, job_id: str) -> FFmpegPlan:
    ext = CONTAINER_EXT[params.target_container]
    output_path = _output_path(output_dir, "output", ext)

    args = list(BASE_ARGS)
    args += _seek_args(params.start_time_s, params.duration_s)
    args += ["-i", source]
    args += VIDEO_CODEC_ARGS[params.video_codec]

    if params.video_bitrate_kbps is not None:
        args += ["-b:v", f"{int(params.video_bitrate_kbps)}k"]
    elif params.video_codec in ("h264", "h265"):
        args += ["-crf", str(int(params.crf)), "-preset", params.preset]
    else:
        args += ["-crf", str(int(params.crf))]

    args += _fps_args(params.fps)

    if params.resolution and params.resolution != "original":
        args += _scale_by_height(RESOLUTION_HEIGHTS[params.resolution])

    args += ["-pix_fmt", "yuv420p"] if params.video_codec in ("h264", "h265") else []
    args += AUDIO_CODEC_ARGS[params.audio_codec]

    if params.audio_codec != "copy":
        if params.audio_bitrate_kbps is not None:
            args += ["-b:a", f"{int(params.audio_bitrate_kbps)}k"]
        if params.sample_rate_hz is not None:
            args += ["-ar", str(int(params.sample_rate_hz))]
        if params.channels is not None:
            args += ["-ac", str(int(params.channels))]

    args += PROGRESS_ARGS
    args += [output_path]
    return FFmpegPlan(args=args, output_path=output_path)

def _plan_thumbnail(params: ThumbnailParams, source: str, output_dir: str, job_id: str) -> FFmpegPlan:
    ext = IMAGE_EXT[params.format]
    output_path = _output_path(output_dir, "thumbnail", ext)

    args = list(BASE_ARGS)
    if params.time_s is not None:
        args += ["-ss", f"{float(params.time_s):.3f}"]
    args += ["-i", source, "-frames:v", "1"]

    if params.width is not None and params.height is not None:
        vf = f"scale={int(params.width)}:{int(params.height)}"
    elif params.width is not None:
        vf = f"scale={int(params.width)}:-2"
    elif params.height is not None:
        vf = f"scale=-2:{int(params.height)}"
    else:
        vf = "scale=-2:640"
    args += ["-vf", vf]

    if params.format == "jpg":
        args += ["-q:v", "2"]
    args += PROGRESS_ARGS
    args += [output_path]
    return FFmpegPlan(args=args, output_path=output_path)

def _plan_gif(params: GifParams, source: str, output_dir: str, job_id: str) -> FFmpegPlan:
    output_path = _output_path(output_dir, "preview", "gif")

    fps = int(params.fps if params.fps is not None else 15)
    width = int(params.width if params.width is not None else 480)
    duration = float(params.duration_s if params.duration_s is not None else 5.0)

    vf = (
        f"fps={fps},"
        f"scale={width}:-1:flags=lanczos,"
        "split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse"
    )

    args = list(BASE_ARGS)
    args += _seek_args(params.start_time_s, duration)
    args += ["-i", source, "-vf", vf, "-gifflags", "+transdiff"]
    args += PROGRESS_ARGS
    args += [output_path]
    return FFmpegPlan(args=args, output_path=output_path)

def _plan_preview(params: PreviewParams, source: str, output_dir: str, job_id: str) -> FFmpegPlan:
    output_path = _output_path(output_dir, "preview", "mp4")
    duration = float(params.preview_length_s if params.preview_length_s is not None else 5.0)
    height = RESOLUTION_HEIGHTS[params.resolution]

    args = list(BASE_ARGS)
    args += _seek_args(0.0, duration)
    args += ["-i", source]
    args += VIDEO_CODEC_ARGS["h264"]
    args += ["-crf", "30", "-preset", "veryfast"]
    args += _scale_by_height(height)
    args += ["-pix_fmt", "yuv420p"]
    args += ["-movflags", "+faststart"]
    args += AUDIO_CODEC_ARGS["aac"] if params.audio else ["-an"]
    args += ["-b:a", "96k"] if params.audio else []
    args += PROGRESS_ARGS
    args += [output_path]
    return FFmpegPlan(args=args, output_path=output_path)

def _plan_audio(params: AudioProcessParams, source: str, output_dir: str, job_id: str) -> FFmpegPlan:
    ext = params.output_format or AUDIO_CODEC_DEFAULT_EXT[params.audio_codec]
    output_path = _output_path(output_dir, "audio", AUDIO_EXT[ext])

    filters: list[str] = []
    if params.volume is not None:
        filters.append(f"volume={float(params.volume):.2f}")
    if params.denoise:
        filters.append("afftdn")
    if params.loudnorm:
        filters.append("loudnorm")

    args = list(BASE_ARGS)
    args += _seek_args(params.start_time_s, params.duration_s)
    args += ["-i", source]
    args += AUDIO_CODEC_ARGS[params.audio_codec]

    if filters:
        args += ["-af", ",".join(filters)]

    if params.audio_codec in ("aac", "mp3", "opus"):
        if params.audio_bitrate_kbps is not None:
            args += ["-b:a", f"{int(params.audio_bitrate_kbps)}k"]
    if params.sample_rate_hz is not None:
        args += ["-ar", str(int(params.sample_rate_hz))]
    if params.channels is not None:
        args += ["-ac", str(int(params.channels))]

    if params.output_format is not None:
        args += ["-f", params.output_format]

    args += PROGRESS_ARGS
    args += [output_path]
    return FFmpegPlan(args=args, output_path=output_path)

_BUILDERS = {
    "TRANSCODE": _plan_transcode,
    "THUMBNAIL": _plan_thumbnail,
    "GIF": _plan_gif,
    "PREVIEW": _plan_preview,
    "AUDIO_PROCESS": _plan_audio,
}

def build_ffmpeg_plan(
    job_type: str,
    params,
    source_path: str,
    output_dir: str,
    job_id: str,
) -> FFmpegPlan:
    builder = _BUILDERS.get(job_type)
    if builder is None:
        raise ParamValidationError(f"Typ {job_type} nie uruchamia FFmpeg.")
    plan = builder(params, source_path, output_dir, job_id)
    if any(arg.startswith("-") is False and "\n" in arg for arg in plan.args):
        raise ParamValidationError("Nieprawidłowe argumenty FFmpeg.")
    return plan

def build_ffprobe_args(path: str) -> list[str]:
    return [
        "-v", "error",
        "-print_format", "json",
        "-show_format",
        "-show_streams",
        path,
    ]

def _as_float(value) -> float | None:
    try:
        if value is None:
            return None
        return float(value)
    except (TypeError, ValueError):
        return None

def _parse_rate(value) -> float | None:
    if not value:
        return None
    text = str(value).strip()
    if "/" in text:
        num, _, den = text.partition("/")
        num_f, den_f = _as_float(num), _as_float(den)
        if num_f is None or den_f is None or den_f == 0:
            return None
        return num_f / den_f
    return _as_float(text)

def normalize_probe(probe: dict) -> dict:
    streams = probe.get("streams") or []
    if not isinstance(streams, list):
        streams = []
    fmt = probe.get("format") or {}

    video = next((s for s in streams if s.get("codec_type") == "video"), {})
    audio = next((s for s in streams if s.get("codec_type") == "audio"), {})

    duration = _as_float(fmt.get("duration"))
    if duration is None:
        for stream in streams:
            stream_duration = _as_float(stream.get("duration"))
            if stream_duration is not None:
                duration = stream_duration
                break

    fps = _parse_rate(video.get("r_frame_rate")) or _parse_rate(video.get("avg_frame_rate"))

    bitrate = _as_float(fmt.get("bit_rate"))
    if bitrate is None:
        bitrate = _as_float(video.get("bit_rate")) or _as_float(audio.get("bit_rate"))

    stream_types: dict[str, int] = {}
    for stream in streams:
        key = str(stream.get("codec_type") or "unknown")
        stream_types[key] = stream_types.get(key, 0) + 1

    return {
        "duration_s": duration,
        "width": int(video["width"]) if video.get("width") else None,
        "height": int(video["height"]) if video.get("height") else None,
        "fps": round(fps, 6) if fps is not None else None,
        "bitrate_bps": int(bitrate) if bitrate is not None else None,
        "video_codec": video.get("codec_name"),
        "audio_codec": audio.get("codec_name"),
        "profile": video.get("profile") or audio.get("profile"),
        "video_profile": video.get("profile"),
        "audio_profile": audio.get("profile"),
        "format": fmt.get("format_name") or fmt.get("format_long_name"),
        "container": fmt.get("format_name"),
        "stream_count": len(streams),
        "stream_types": stream_types,
        "audio_sample_rate": _as_int(audio.get("sample_rate")),
        "channels": _as_int(audio.get("channels")),
        "streams_raw": streams,
    }

def _as_int(value) -> int | None:
    try:
        if value is None:
            return None
        return int(value)
    except (TypeError, ValueError):
        return None

def parse_progress_line(line: str) -> float | None:
    line = line.strip()
    if not line or "=" not in line:
        return None

    key, _, raw = line.partition("=")
    key = key.strip()

    if key in ("out_time_us", "out_time_ms"):
        value = _as_float(raw)
        if value is None or value < 0:
            return None
        return value / 1_000_000.0

    if key == "out_time":
        text = raw.strip()
        if not text:
            return None
        try:
            hours, minutes, seconds = text.split(":")
            return int(hours) * 3600 + int(minutes) * 60 + float(seconds)
        except (ValueError, AttributeError):
            return None

    return None

def progress_percent(elapsed_s: float | None, duration_s: float | None) -> int:
    if elapsed_s is None or duration_s is None or duration_s <= 0:
        return 0
    pct = (elapsed_s / duration_s) * 100.0
    if pct < 0:
        return 0
    if pct > 100:
        return 100
    return int(pct)
