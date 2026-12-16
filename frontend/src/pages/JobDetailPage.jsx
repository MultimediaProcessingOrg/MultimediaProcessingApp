import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import api, { normalizeApiError } from '../api/client'
import {
  ACTIVE_JOB_STATUSES,
  CANCELLABLE_JOB_STATUSES,
  JOB_STAGE_LABELS,
  JOB_TYPE_LABELS,
  RETRYABLE_JOB_STATUSES,
  TERMINAL_JOB_STATUSES,
} from '../config/jobTypes'
import { DEFAULT_POLL_INTERVAL_MS, MAX_POLL_INTERVAL_MS, nextPollDelay } from '../hooks/useJobsPolling'
import StatusBadge from '../components/StatusBadge'
import ProgressBar from '../components/ProgressBar'
import Spinner from '../components/Spinner'
import Modal from '../components/Modal'
import OutputPreview from '../components/OutputPreview'
import { useToast } from '../components/Toast'
import { formatBytes, formatDateTime, formatDuration, shortId } from '../utils/format'

export default function JobDetailPage() {
  const { id } = useParams()
  const toast = useToast()
  const navigate = useNavigate()

  const [job, setJob] = useState(null)
  const [sourceFile, setSourceFile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [actionBusy, setActionBusy] = useState(null)
  const [confirmCancel, setConfirmCancel] = useState(false)

  const timerRef = useRef(null)
  const errorsRef = useRef(0)
  const cancelledRef = useRef(false)

  const fetchJob = useCallback(async () => {
    try {
      const data = await api.getJob(id)
      if (cancelledRef.current) return data
      setJob(data)
      setError(null)
      errorsRef.current = 0
      return data
    } catch (err) {
      errorsRef.current += 1
      const normalized = normalizeApiError(err)
      setError(normalized)
      return null
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    cancelledRef.current = false
    errorsRef.current = 0

    async function tick() {
      const data = await fetchJob()
      if (cancelledRef.current) return
      const terminal = data && TERMINAL_JOB_STATUSES.includes(data.status)
      if (terminal) return
      const delay = nextPollDelay({
        consecutiveErrors: errorsRef.current,
        baseIntervalMs: DEFAULT_POLL_INTERVAL_MS,
        maxIntervalMs: MAX_POLL_INTERVAL_MS,
      })
      timerRef.current = setTimeout(tick, delay)
    }

    tick()

    return () => {
      cancelledRef.current = true
      if (timerRef.current) clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [fetchJob])

  useEffect(() => {
    const fileId = job?.source_file
    if (!fileId) return undefined
    let cancelled = false
    api
      .getFile(fileId)
      .then((data) => {
        if (!cancelled) setSourceFile(data)
      })
      .catch(() => {

      })
    return () => {
      cancelled = true
    }
  }, [job?.source_file])

  const runAction = useCallback(
    async (actionName, fn, successMessage) => {
      setActionBusy(actionName)
      try {
        const data = await fn()
        if (data) setJob(data)
        toast.success(successMessage)
      } catch (err) {
        const normalized = normalizeApiError(err)
        toast.error(normalized.message)
      } finally {
        setActionBusy(null)
      }
    },
    [toast],
  )

  const handleCancel = useCallback(() => {
    setConfirmCancel(false)
    runAction('cancel', () => api.cancelJob(id), 'Zadanie anulowane.')
  }, [id, runAction])

  const handleRetry = useCallback(() => {
    runAction('retry', () => api.retryJob(id), 'Zadanie ponowione.')
  }, [id, runAction])

  const handleDownload = useCallback(
    async (outputId) => {
      setActionBusy('download')
      try {
        const blob = await api.downloadOutput(id, outputId)
        const name =
          job?.output_files?.find((output) => output.id === outputId)?.file_name ?? 'wynik'
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = name
        document.body.appendChild(link)
        link.click()
        link.remove()
        URL.revokeObjectURL(url)
      } catch (err) {
        toast.error(normalizeApiError(err).message)
      } finally {
        setActionBusy(null)
      }
    },
    [id, job, toast],
  )

  if (loading) {
    return (
      <div className="card flex items-center gap-3">
        <Spinner />
        <span className="text-sm text-slate-400">Ładowanie zadania…</span>
      </div>
    )
  }

  if (!job) {
    return (
      <div className="card space-y-3">
        <h1 className="text-lg font-semibold text-slate-100">Nie znaleziono zadania</h1>
        <p className="text-sm text-slate-400">{error?.message ?? 'Zadanie nie istnieje lub brak dostępu.'}</p>
        <Link to="/jobs" className="btn-secondary">
          Wróć do listy
        </Link>
      </div>
    )
  }

  const isActive = ACTIVE_JOB_STATUSES.includes(job.status)
  const canCancel = CANCELLABLE_JOB_STATUSES.includes(job.status)
  const canRetry = RETRYABLE_JOB_STATUSES.includes(job.status) && (job.attempts ?? 0) < 3
  const outputs = job.output_files ?? []

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold text-slate-100">
            {JOB_TYPE_LABELS[job.type] ?? job.type}
          </h1>
          <StatusBadge status={job.status} />
          <span className="font-mono text-xs text-slate-500">{shortId(job.id)}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {canCancel ? (
            <button
              type="button"
              className="btn-danger"
              onClick={() => setConfirmCancel(true)}
              disabled={actionBusy === 'cancel'}
            >
              {actionBusy === 'cancel' ? 'Anulowanie…' : 'Anuluj'}
            </button>
          ) : null}
          {canRetry ? (
            <button
              type="button"
              className="btn-secondary"
              onClick={handleRetry}
              disabled={actionBusy === 'retry'}
            >
              {actionBusy === 'retry' ? 'Ponawianie…' : 'Ponów'}
            </button>
          ) : null}
          {outputs.length > 0 ? (
            <button
              type="button"
              className="btn-primary"
              onClick={() => handleDownload(outputs[0].id)}
              disabled={actionBusy === 'download'}
            >
              {actionBusy === 'download' ? 'Pobieranie…' : 'Pobierz wynik'}
            </button>
          ) : null}
          <Link to="/jobs" className="btn-ghost">
            Lista zadań
          </Link>
        </div>
      </div>

      <section className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-100">Postęp</h2>
          <span className="text-xs text-slate-400">
            Etap: {JOB_STAGE_LABELS[job.stage] ?? job.stage}
            {job.attempts ? ` · próba ${job.attempts}` : ''}
            {job.cancel_requested ? ' · anulowanie zgłoszone' : ''}
          </span>
        </div>
        <ProgressBar value={job.progress} status={job.status} label="Postęp zadania" />
        {isActive ? (
          <p className="flex items-center gap-2 text-xs text-slate-400">
            <Spinner size={14} label="Odświeżanie statusu" /> Status odświeżany automatycznie.
          </p>
        ) : null}
      </section>

      {job.error_message ? (
        <section className="card border-rose-500/40 bg-rose-500/10" role="alert">
          <h2 className="mb-1 text-sm font-semibold text-rose-200">Błąd zadania</h2>
          <p className="whitespace-pre-wrap break-words text-sm text-rose-100">{job.error_message}</p>
        </section>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card space-y-3">
          <h2 className="text-base font-semibold text-slate-100">Parametry</h2>
          {job.params && Object.keys(job.params).length > 0 ? (
            <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
              {Object.entries(job.params).map(([key, value]) => (
                <div key={key} className="flex justify-between gap-2 border-b border-surface-line py-1 last:border-0">
                  <dt className="text-slate-400">{key}</dt>
                  <dd className="font-mono text-slate-200">{String(value)}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-sm text-slate-400">Brak parametrów.</p>
          )}

          <h3 className="pt-2 text-sm font-semibold text-slate-100">Czas</h3>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
            <dt className="text-slate-400">Utworzono</dt>
            <dd className="text-slate-200">{formatDateTime(job.created_at)}</dd>
            <dt className="text-slate-400">Rozpoczęto</dt>
            <dd className="text-slate-200">{formatDateTime(job.started_at)}</dd>
            <dt className="text-slate-400">Zakończono</dt>
            <dd className="text-slate-200">{formatDateTime(job.finished_at)}</dd>
          </dl>
        </section>

        <section className="card space-y-3">
          <h2 className="text-base font-semibold text-slate-100">Plik źródłowy</h2>
          {sourceFile ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium text-slate-100">{sourceFile.original_name}</span>
                <StatusBadge status={sourceFile.status} kind="file" />
              </div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                <dt className="text-slate-400">Rozmiar</dt>
                <dd className="text-slate-200">{formatBytes(sourceFile.size_bytes)}</dd>
                <dt className="text-slate-400">MIME</dt>
                <dd className="text-slate-200">{sourceFile.mime_type || '—'}</dd>
                {sourceFile.metadata ? (
                  <>
                    <dt className="text-slate-400">Czas trwania</dt>
                    <dd className="text-slate-200">{formatDuration(sourceFile.metadata.duration_s)}</dd>
                    <dt className="text-slate-400">Rozdzielczość</dt>
                    <dd className="text-slate-200">
                      {sourceFile.metadata.width && sourceFile.metadata.height
                        ? `${sourceFile.metadata.width}×${sourceFile.metadata.height}`
                        : '—'}
                    </dd>
                    <dt className="text-slate-400">Kodek wideo</dt>
                    <dd className="text-slate-200">{sourceFile.metadata.video_codec || '—'}</dd>
                    <dt className="text-slate-400">Kodek audio</dt>
                    <dd className="text-slate-200">{sourceFile.metadata.audio_codec || '—'}</dd>
                    <dt className="text-slate-400">Kontener</dt>
                    <dd className="text-slate-200">{sourceFile.metadata.container || '—'}</dd>
                  </>
                ) : null}
              </dl>
              <Link to="/files" className="text-sm text-accent hover:text-accent-hover">
                Pliki
              </Link>
            </>
          ) : (
            <p className="text-sm text-slate-400">Brak danych pliku źródłowego.</p>
          )}
        </section>
      </div>

      <section className="card space-y-3">
        <h2 className="text-base font-semibold text-slate-100">Pliki wynikowe</h2>
        {outputs.length === 0 ? (
          <p className="text-sm text-slate-400">
            {isActive ? 'Wyniki pojawią się po zakończeniu zadania.' : 'Brak plików wynikowych.'}
          </p>
        ) : (
          <ul className="space-y-3">
            {outputs.map((output) => (
              <li key={output.id} className="rounded-lg border border-surface-line p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-100">{output.file_name}</p>
                    <p className="text-xs text-slate-400">
                      {output.format?.toUpperCase?.() ?? output.format ?? '—'} · {formatBytes(output.size_bytes)}
                      {output.width && output.height ? ` · ${output.width}×${output.height}` : ''}
                      {output.duration_s ? ` · ${formatDuration(output.duration_s)}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => handleDownload(output.id)}
                    disabled={actionBusy === 'download'}
                  >
                    Pobierz
                  </button>
                </div>
                <OutputPreview jobId={job.id} output={output} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <Modal
        open={confirmCancel}
        title="Anulować zadanie?"
        onClose={() => setConfirmCancel(false)}
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setConfirmCancel(false)}>
              Nie
            </button>
            <button type="button" className="btn-danger" onClick={handleCancel}>
              Anuluj zadanie
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-300">
          Zadanie zostanie przerwane (FFmpeg otrzyma SIGTERM). Będzie można je ponowić.
        </p>
      </Modal>
    </div>
  )
}
