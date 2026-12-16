from dataclasses import dataclass

@dataclass
class FFmpegPlan:
    args: list
    output_files: list

def build_ffprobe_args(path):
    return [
        "ffprobe",
        "-v",
        "error",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        path,
    ]
