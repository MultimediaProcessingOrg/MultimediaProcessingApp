from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import ValidationError

from . import __version__
from .config import get_media_root, max_concurrent_jobs
from .jobs import (
    JobConflict,
    JobNotFound,
    JobRegistry,
    STATUS_REVOKED,
    STATUS_STARTED,
    inspect_file,
    probe_binaries,
)
from .params import ParamValidationError
from .schemas import CancelResponse, HealthResponse, JobStatusResponse, ProcessAccepted, ProcessRequest
from .security import PathValidationError, relative_to_media_root, resolve_path, verify_token

logger = logging.getLogger("worker.app")

logging.basicConfig(
    level=logging.INFO,
    format='{"time":"%(asctime)s","level":"%(levelname)s","logger":"%(name)s","msg":"%(message)s"}',
)

class State:

    registry: JobRegistry | None = None

state = State()

@asynccontextmanager
async def lifespan(app: FastAPI):
    state.registry = JobRegistry()
    ffmpeg_ok, ffprobe_ok = await probe_binaries()
    logger.info(
        "worker started",
        extra={
            "version": __version__,
            "media_root": get_media_root(),
            "max_concurrent_jobs": max_concurrent_jobs(),
            "ffmpeg": ffmpeg_ok,
            "ffprobe": ffprobe_ok,
        },
    )
    try:
        yield
    finally:
        await state.registry.shutdown()
        state.registry = None

app = FastAPI(
    title="Media Converter — computational service",
    version=__version__,
    lifespan=lifespan,
    docs_url=None,
    redoc_url=None,
    openapi_url="/internal/openapi.json",
)

def require_internal_token(
    x_internal_token: str | None = Header(default=None, alias="X-Internal-Token"),
) -> None:
    if not verify_token(x_internal_token):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Nieautoryzowany dostęp wewnętrzny.",
            headers={"WWW-Authenticate": "X-Internal-Token"},
        )

def get_registry() -> JobRegistry:
    if state.registry is None:
        raise HTTPException(status_code=503, detail="Usługa niegotowa.")
    return state.registry

@app.exception_handler(RequestValidationError)
async def request_validation_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_400_BAD_REQUEST,
        content={"detail": "Nieprawidłowe zapytanie.", "errors": exc.errors()},
    )

@app.exception_handler(ValidationError)
async def pydantic_validation_handler(request: Request, exc: ValidationError) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_400_BAD_REQUEST,
        content={"detail": "Nieprawidłowe parametry.", "errors": exc.errors()},
    )

@app.exception_handler(PathValidationError)
@app.exception_handler(ParamValidationError)
async def validation_handler(request: Request, exc: PathValidationError | ParamValidationError) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_400_BAD_REQUEST,
        content={"detail": str(exc)},
    )

@app.exception_handler(JobNotFound)
async def job_not_found_handler(request: Request, exc: JobNotFound) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_404_NOT_FOUND,
        content={"detail": "Nieznany identyfikator zadania."},
    )

@app.exception_handler(JobConflict)
async def job_conflict_handler(request: Request, exc: JobConflict) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_409_CONFLICT,
        content={"detail": str(exc)},
    )

@app.get("/internal/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    ffmpeg_ok, ffprobe_ok = await probe_binaries()
    return HealthResponse(status="ok", ffmpeg=ffmpeg_ok, ffprobe=ffprobe_ok)

@app.post(
    "/internal/process",
    response_model=ProcessAccepted,
    status_code=status.HTTP_202_ACCEPTED,
    dependencies=[Depends(require_internal_token)],
)
async def process(payload: ProcessRequest, registry: JobRegistry = Depends(get_registry)) -> ProcessAccepted:
    record = registry.submit(
        job_id=payload.job_id,
        job_type=payload.job_type,
        source_path=payload.source_path,
        output_dir=payload.output_dir,
        params=payload.params,
    )
    return ProcessAccepted(job_id=record.job_id, status=STATUS_STARTED)

@app.get(
    "/internal/jobs/{job_id}/status",
    response_model=JobStatusResponse,
    dependencies=[Depends(require_internal_token)],
)
async def job_status(job_id: str, registry: JobRegistry = Depends(get_registry)) -> JobStatusResponse:
    return JobStatusResponse(**registry.get(job_id).to_status())

@app.post(
    "/internal/jobs/{job_id}/cancel",
    response_model=CancelResponse,
    dependencies=[Depends(require_internal_token)],
)
async def job_cancel(job_id: str, registry: JobRegistry = Depends(get_registry)) -> CancelResponse:
    record = await registry.cancel(job_id)
    return CancelResponse(job_id=record.job_id, status=record.status or STATUS_REVOKED)

@app.get(
    "/internal/inspect",
    dependencies=[Depends(require_internal_token)],
)
async def inspect(path: str = Query(..., min_length=1, max_length=512)) -> dict:
    absolute = resolve_path(path, must_exist=True, expect_file=True)
    try:
        metadata = await inspect_file(absolute)
    except Exception as exc:
        logger.warning("inspect failed", extra={"path": relative_to_media_root(absolute), "error": str(exc)})
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"ffprobe nie rozpoznał pliku: {exc}",
        ) from exc

    if not metadata.get("streams_raw"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Plik nie zawiera strumieni audio/wideo.",
        )

    return _inspect_payload(metadata)

def _inspect_payload(metadata: dict) -> dict:
    payload = dict(metadata)
    payload["duration"] = metadata.get("duration_s")
    payload["bitrate"] = metadata.get("bitrate_bps")
    payload["streams"] = metadata.get("streams_raw")
    payload["audio_channels"] = metadata.get("channels")
    payload["sample_rate_hz"] = metadata.get("audio_sample_rate")
    return payload

@app.get("/")
async def root() -> dict:
    return {"service": "media-converter-worker", "version": __version__, "status": "ok"}
