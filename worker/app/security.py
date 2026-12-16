from __future__ import annotations

import hmac
import os

from .config import get_internal_token, get_media_root

class PathValidationError(ValueError):

def resolve_path(
    relative_path: str,
    media_root: str | None = None,
    *,
    must_exist: bool = False,
    expect_file: bool = False,
    expect_dir: bool = False,
) -> str:
    if not isinstance(relative_path, str) or not relative_path.strip():
        raise PathValidationError("Ścieżka jest wymagana.")
    if "\x00" in relative_path:
        raise PathValidationError("Ścieżka zawiera niedozwolone znaki.")
    if "\\" in relative_path:
        raise PathValidationError("Ścieżka zawiera niedozwolone separatory.")
    if os.path.isabs(relative_path):
        raise PathValidationError("Ścieżka musi być względna wobec MEDIA_ROOT.")

    root = os.path.realpath(media_root or get_media_root())
    candidate = os.path.realpath(os.path.join(root, relative_path))

    try:
        common = os.path.commonpath([root, candidate])
    except ValueError as exc:
        raise PathValidationError("Ścieżka poza MEDIA_ROOT.") from exc

    if common != root or candidate == root:
        raise PathValidationError("Ścieżka poza MEDIA_ROOT.")

    if must_exist and not os.path.exists(candidate):
        raise PathValidationError("Plik nie istnieje.")
    if expect_file and os.path.exists(candidate) and not os.path.isfile(candidate):
        raise PathValidationError("Ścieżka nie wskazuje pliku.")
    if expect_dir and os.path.exists(candidate) and not os.path.isdir(candidate):
        raise PathValidationError("Ścieżka nie wskazuje katalogu.")

    return candidate

def verify_token(token: str | None) -> bool:
    expected = get_internal_token()
    if not expected:
        return False
    return hmac.compare_digest(token or "", expected)

def relative_to_media_root(absolute_path: str, media_root: str | None = None) -> str:
    root = os.path.realpath(media_root or get_media_root())
    rel = os.path.relpath(absolute_path, root)
    return rel.replace(os.sep, "/")
