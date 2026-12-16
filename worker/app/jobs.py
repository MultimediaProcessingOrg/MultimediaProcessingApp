from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import os
import time
from collections import deque
from dataclasses import dataclass, field
from typing import Any

from .config import cancel_grace_s, ffmpeg_bin, ffprobe_bin, job_timeout_s, max_concurrent_jobs
from .ffmpeg import (
    build_ffmpeg_plan,
    build_ffprobe_args,
    normalize_probe,
    parse_progress_line,
    progress_percent,
)
from .params import PARAMS_MODELS, ParamValidationError, validate_params
from .security import relative_to_media_root, resolve_path

logger = logging.getLogger("worker.jobs")

STATUS_STARTED = "STARTED"
STATUS_RUNNING = "RUNNING"
STATUS_SUCCESS = "SUCCESS"
STATUS_FAILURE = "FAILURE"
STATUS_REVOKED = "REVOKED"

ACTIVE_STATUSES = {STATUS_STARTED, STATUS_RUNNING}
TERMINAL_STATUSES = {STATUS_SUCCESS, STATUS_FAILURE, STATUS_REVOKED}

STAGE_VALIDATING = "VALIDATING"
STAGE_PROBING = "PROBING"
STAGE_ENCODING = "ENCODING"
STAGE_FINALIZING = "FINALIZING"
STAGE_DONE = "DONE"

FINISHED_TTL_S = 600.0
MAX_RECORDS = 500
PROBE_TIMEOUT_S = 30.0

class JobNotFound(KeyError):

class JobConflict(Exception):

class ProbeError(RuntimeError):

class FFmpegError(RuntimeError):

def _decode(data: bytes) -> str:
    return (data or b"").decode("utf-8", "replace").strip()

async def _spawn(*args: str) -> asyncio.subprocess.Process:
    return await asyncio.create_subprocess_exec(
        *args,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )

async def run_ffprobe(path: str, timeout: float | None = None) -> dict:
    args = [ffprobe_bin(), *build_ffprobe_args(path)]
    try:
        proc = await _spawn(*args)
    except (FileNotFoundError, PermissionError, OSError) as exc:
        raise ProbeError(f"ffprobe niedostępny: {exc}") from exc

    try:
        stdout, stderr = await asyncio.wait_for(
            proc.communicate(), timeout=timeout or PROBE_TIMEOUT_S
        )
    except asyncio.TimeoutError:
        with contextlib.suppress(ProcessLookupError):
            proc.kill()
        raise ProbeError("ffprobe: przekroczono limit czasu.")

    if proc.returncode != 0:
        raise ProbeError(_decode(stderr) or f"ffprobe zakończył się kodem {proc.returncode}")

    try:
        data = json.loads(_decode(stdout) or "{}")
    except json.JSONDecodeError as exc:
        raise ProbeError("ffprobe: nieprawidłowe JSON metadanych.") from exc

    if not isinstance(data, dict):
        raise ProbeError("ffprobe: nieoczekiwana struktura metadanych.")
    return data

async def inspect_file(path: str) -> dict:
    probe = await run_ffprobe(path)
    return normalize_probe(probe)

async def _binary_ok(binary: str) -> bool:
    try:
        proc = await asyncio.create_subprocess_exec(
            binary,
            "-version",
            stdout=asyncio.subprocess.DEVNULL,
            stderr=asyncio.subprocess.DEVNULL,
        )
    except (FileNotFoundError, PermissionError, OSError):
        return False
    try:
        returncode = await asyncio.wait_for(proc.wait(), timeout=5.0)
    except asyncio.TimeoutError:
        with contextlib.suppress(ProcessLookupError):
            proc.kill()
        return False
    return returncode == 0

async def probe_binaries() -> tuple[bool, bool]:
    return await _binary_ok(ffmpeg_bin()), await _binary_ok(ffprobe_bin())

@dataclass
class JobRecord:
    job_id: str
    job_type: str
    source_path: str
    output_dir: str
    params: Any
    status: str = STATUS_STARTED
    stage: str = STAGE_VALIDATING
    progress: int = 0
    error: str | None = None
    outputs: list[str] = field(default_factory=list)
    output_abs: str | None = None
    output_size: int | None = None
    metadata: dict | None = None
    created_at: float = field(default_factory=time.time)
    finished_at: float | None = None
    process: asyncio.subprocess.Process | None = None
    task: asyncio.Task | None = None
    cancel_requested: bool = False
    temp_files: list[str] = field(default_factory=list)

    @property
    def is_terminal(self) -> bool:
        return self.status in TERMINAL_STATUSES

    def to_status(self) -> dict:
        output_rel = (
            relative_to_media_root(self.output_abs) if self.output_abs else None
        )
        return {
            "job_id": self.job_id,
            "status": self.status,
            "progress": self.progress,
            "stage": self.stage,
            "error": self.error,
            "output_path": output_rel,
            "output_size": self.output_size,
            "outputs": list(self.outputs),
        }

class JobRegistry:

    def __init__(self, max_jobs: int | None = None) -> None:
        self._max_jobs = max_jobs
        self._jobs: dict[str, JobRecord] = {}
        self._semaphore: asyncio.Semaphore | None = None

    def _get_semaphore(self) -> asyncio.Semaphore:
        if self._semaphore is None:
            self._semaphore = asyncio.Semaphore(self._max_jobs or max_concurrent_jobs())
        return self._semaphore

    def get(self, job_id: str) -> JobRecord:
        record = self._jobs.get(job_id)
        if record is None:
            raise JobNotFound(job_id)
        return record

    def submit(
        self,
        *,
        job_id: str,
        job_type: str,
        source_path: str,
        output_dir: str,
        params: dict | None,
    ) -> JobRecord:
        if job_type not in PARAMS_MODELS:
            raise ParamValidationError(f"Nieznany typ zadania: {job_type}")

        validated_params = validate_params(job_type, params)
        source_abs = resolve_path(source_path, must_exist=True, expect_file=True)
        output_abs = resolve_path(output_dir)

        existing = self._jobs.get(job_id)
        if existing is not None and not existing.is_terminal:
            raise JobConflict(f"Zadanie {job_id} jest już aktywne.")

        self._prune()

        record = JobRecord(
            job_id=job_id,
            job_type=job_type,
            source_path=source_abs,
            output_dir=output_abs,
            params=validated_params,
        )
        self._jobs[job_id] = record
        record.task = asyncio.create_task(self._run_job(record))
        logger.info("job started", extra={"job_id": job_id, "job_type": job_type})
        return record

    async def cancel(self, job_id: str) -> JobRecord:
        record = self.get(job_id)
        if record.is_terminal:
            return record

        record.cancel_requested = True
        proc = record.process
        if proc is not None and proc.returncode is None:
            await self._terminate(proc)
            self._finalize_cancel(record)
        elif record.task is not None and not record.task.done():
            record.task.cancel()
        else:
            self._finalize_cancel(record)
        return record

    async def shutdown(self) -> None:
        for record in list(self._jobs.values()):
            if record.is_terminal:
                continue
            record.cancel_requested = True
            if record.process is not None and record.process.returncode is None:
                await self._terminate(record.process, grace=2.0)
            if record.task is not None and not record.task.done():
                record.task.cancel()

    async def _run_job(self, record: JobRecord) -> None:
        try:
            async with self._get_semaphore():
                if record.cancel_requested or record.is_terminal:
                    self._finalize_cancel(record)
                    return
                await self._execute(record)
        except asyncio.CancelledError:
            self._finalize_cancel(record)
            raise
        except Exception as exc:
            logger.exception("job crashed", extra={"job_id": record.job_id})
            self._fail(record, f"Błąd wewnętrzny: {exc}")

    async def _execute(self, record: JobRecord) -> None:
        record.stage = STAGE_PROBING
        try:
            probe = await run_ffprobe(record.source_path)
        except ProbeError as exc:
            self._fail(record, f"ffprobe: {exc}")
            return

        record.metadata = normalize_probe(probe)
        duration_s = record.metadata.get("duration_s")

        if record.job_type == "INSPECT":
            record.status = STATUS_SUCCESS
            record.stage = STAGE_DONE
            record.progress = 100
            record.finished_at = time.time()
            logger.info("job success", extra={"job_id": record.job_id})
            return

        try:
            plan = build_ffmpeg_plan(
                record.job_type, record.params, record.source_path, record.output_dir, record.job_id
            )
        except ParamValidationError as exc:
            self._fail(record, f"Parametry: {exc}")
            return

        record.output_abs = plan.output_path
        record.temp_files = list(plan.temp_files)

        try:
            os.makedirs(record.output_dir, exist_ok=True)
        except OSError as exc:
            self._fail(record, f"Nie udało się utworzyć katalogu wyniku: {exc}")
            return

        args = [ffmpeg_bin(), *plan.args]
        logger.info("ffmpeg exec", extra={"job_id": record.job_id, "cmd": plan.as_command()})

        try:
            proc = await _spawn(*args)
        except (FileNotFoundError, PermissionError, OSError) as exc:
            self._fail(record, f"ffmpeg niedostępny: {exc}")
            return

        record.process = proc
        record.status = STATUS_RUNNING
        record.stage = STAGE_ENCODING

        stderr_tail: deque[str] = deque(maxlen=40)
        stderr_task = asyncio.create_task(self._drain_stderr(proc, stderr_tail))
        deadline = time.monotonic() + job_timeout_s()
        timed_out = False
        returncode: int | None = None

        try:
            assert proc.stdout is not None
            while True:
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    timed_out = True
                    break
                try:
                    line = await asyncio.wait_for(proc.stdout.readline(), timeout=remaining)
                except asyncio.TimeoutError:
                    timed_out = True
                    break
                if not line:
                    break
                elapsed = parse_progress_line(line.decode("utf-8", "replace"))
                if elapsed is not None:
                    record.progress = min(99, progress_percent(elapsed, duration_s))

            if not timed_out:
                remaining = max(0.1, deadline - time.monotonic())
                try:
                    returncode = await asyncio.wait_for(proc.wait(), timeout=remaining)
                except asyncio.TimeoutError:
                    timed_out = True
        finally:
            if timed_out or record.cancel_requested or proc.returncode is None:
                await self._terminate(proc)
            with contextlib.suppress(asyncio.CancelledError, asyncio.TimeoutError, Exception):
                await asyncio.wait_for(stderr_task, timeout=5.0)
            if not stderr_task.done():
                stderr_task.cancel()

        if record.cancel_requested:
            self._finalize_cancel(record)
            return
        if timed_out:
            self._fail(record, "Przekroczono limit czasu przetwarzania (SIGKILL).")
            return
        if returncode != 0:
            message = "\n".join(stderr_tail).strip() or f"ffmpeg zakończył się kodem {returncode}"
            self._fail(record, message[:2000])
            return

        self._succeed(record)

    async def _drain_stderr(self, proc: asyncio.subprocess.Process, tail: deque[str]) -> None:
        assert proc.stderr is not None
        while True:
            line = await proc.stderr.readline()
            if not line:
                break
            tail.append(line.decode("utf-8", "replace").rstrip())

    async def _terminate(
        self, proc: asyncio.subprocess.Process, grace: float | None = None
    ) -> None:
        if proc.returncode is not None:
            return
        with contextlib.suppress(ProcessLookupError):
            proc.terminate()
        wait_grace = cancel_grace_s() if grace is None else grace
        try:
            await asyncio.wait_for(proc.wait(), timeout=wait_grace)
            return
        except asyncio.TimeoutError:
            pass
        with contextlib.suppress(ProcessLookupError):
            proc.kill()
        try:
            await asyncio.wait_for(proc.wait(), timeout=5.0)
        except (asyncio.TimeoutError, ProcessLookupError):
            logger.warning("proces nie dał się zabić (SIGKILL)", extra={"pid": getattr(proc, "pid", None)})

    def _succeed(self, record: JobRecord) -> None:
        record.stage = STAGE_FINALIZING
        path = record.output_abs
        if not path or not os.path.isfile(path) or os.path.getsize(path) == 0:
            self._fail(record, "ffmpeg nie wyprodukował pliku wyniku.")
            return
        record.output_size = os.path.getsize(path)
        record.outputs = [relative_to_media_root(path)]
        self._cleanup_temp_files(record)
        record.status = STATUS_SUCCESS
        record.stage = STAGE_DONE
        record.progress = 100
        record.error = None
        record.finished_at = time.time()
        logger.info("job success", extra={"job_id": record.job_id, "output": record.outputs})

    def _fail(self, record: JobRecord, error: str) -> None:
        record.status = STATUS_FAILURE
        record.stage = STAGE_DONE
        record.error = error[:2000]
        record.finished_at = time.time()
        self._cleanup_partial_output(record)
        logger.warning("job failure", extra={"job_id": record.job_id, "error": record.error})

    def _finalize_cancel(self, record: JobRecord) -> None:
        if record.status == STATUS_SUCCESS:
            return
        record.status = STATUS_REVOKED
        record.stage = STAGE_DONE
        record.error = record.error or "Zadanie anulowane."
        record.finished_at = record.finished_at or time.time()
        self._cleanup_partial_output(record)
        logger.info("job revoked", extra={"job_id": record.job_id})

    def _cleanup_partial_output(self, record: JobRecord) -> None:
        if record.output_abs and os.path.isfile(record.output_abs):
            with contextlib.suppress(OSError):
                os.remove(record.output_abs)
        self._cleanup_temp_files(record)

    def _cleanup_temp_files(self, record: JobRecord) -> None:
        for path in record.temp_files:
            with contextlib.suppress(OSError):
                os.remove(path)
        record.temp_files.clear()

    def _prune(self) -> None:
        if len(self._jobs) <= MAX_RECORDS:
            return
        now = time.time()
        finished = [
            job_id
            for job_id, record in self._jobs.items()
            if record.is_terminal and record.finished_at and now - record.finished_at > FINISHED_TTL_S
        ]
        for job_id in finished:
            self._jobs.pop(job_id, None)
        if len(self._jobs) > MAX_RECORDS:
            oldest = sorted(
                (r.finished_at or r.created_at, job_id)
                for job_id, r in self._jobs.items()
                if r.is_terminal
            )
            for _, job_id in oldest[: len(self._jobs) - MAX_RECORDS]:
                self._jobs.pop(job_id, None)
