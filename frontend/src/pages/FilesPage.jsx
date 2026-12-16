import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import api, { normalizeApiError } from '../api/client'
import { FILE_STATUS_LABELS, FILE_STATUSES, allowedJobTypesForFile } from '../config/jobTypes'
import { useToast } from '../components/Toast'
import StatusBadge from '../components/StatusBadge'
import Spinner from '../components/Spinner'
import EmptyState from '../components/EmptyState'
import Modal from '../components/Modal'
import JobForm from '../components/JobForm'
import { formatBytes, formatDateTime, formatDuration, shortId } from '../utils/format'

export default function FilesPage() {
  const toast = useToast()
  const navigate = useNavigate()

  const [files, setFiles] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [page, setPage] = useState(1)
  const [pagination, setPagination] = useState({ count: 0, next: null, previous: null })

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [jobTarget, setJobTarget] = useState(null)
  const [busy, setBusy] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params = { page }
      if (statusFilter) params.status = statusFilter
      if (search.trim()) params.search = search.trim()
      const data = await api.listFiles(params)
      setFiles(Array.isArray(data?.results) ? data.results : [])
      setPagination({
        count: data?.count ?? 0,
        next: data?.next ?? null,
        previous: data?.previous ?? null,
      })
    } catch (err) {
      const normalized = normalizeApiError(err)
      setError(normalized.message)
      toast.error(normalized.message)
    } finally {
      setLoading(false)
    }
  }, [page, search, statusFilter, toast])

  useEffect(() => {
    const timeout = setTimeout(load, 300)
    return () => clearTimeout(timeout)
  }, [load])

  const handleDelete = useCallback(async () => {
    if (!deleteTarget) return
    setBusy('delete')
    try {
      await api.deleteFile(deleteTarget.id)
      toast.success(`Usunięto plik ${deleteTarget.original_name}.`)
      setDeleteTarget(null)
      await load()
    } catch (err) {
      toast.error(normalizeApiError(err).message)
    } finally {
      setBusy(null)
    }
  }, [deleteTarget, load, toast])

  const onJobCreated = useCallback(
    (job) => {
      setJobTarget(null)
      toast.success('Zadanie utworzone.')
      navigate(`/jobs/${job.id}`)
    },
    [navigate, toast],
  )

  const totalPages = useMemo(() => {
    const size = 20
    return Math.max(1, Math.ceil((pagination.count ?? 0) / size))
  }, [pagination.count])

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-slate-100">Pliki</h1>
        <Link to="/upload" className="btn-primary">
          Wgraj plik
        </Link>
      </div>

      <section className="card grid gap-3 sm:grid-cols-3" aria-label="Filtry plików">
        <div className="sm:col-span-2">
          <label className="field-label" htmlFor="files-search">
            Szukaj po nazwie
          </label>
          <input
            id="files-search"
            type="search"
            className="field-input"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value)
              setPage(1)
            }}
            placeholder="np. wide.mp4"
          />
        </div>
        <div>
          <label className="field-label" htmlFor="files-status">
            Status
          </label>
          <select
            id="files-status"
            className="field-input"
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value)
              setPage(1)
            }}
          >
            <option value="">Wszystkie</option>
            {FILE_STATUSES.map((status) => (
              <option key={status} value={status}>
                {FILE_STATUS_LABELS[status] ?? status}
              </option>
            ))}
          </select>
        </div>
      </section>

      {error ? (
        <div className="card border-rose-500/40 bg-rose-500/10 text-sm text-rose-200" role="alert">
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="card flex items-center gap-3">
          <Spinner />
          <span className="text-sm text-slate-400">Ładowanie plików…</span>
        </div>
      ) : null}

      {!loading && files.length === 0 ? (
        <EmptyState
          title="Brak plików"
          description="Wgraj plik wideo lub audio, aby rozpocząć przetwarzanie."
          action={
            <Link to="/upload" className="btn-primary">
              Wgraj plik
            </Link>
          }
        />
      ) : null}

      {!loading && files.length > 0 ? (
        <ul className="space-y-2">
          {files.map((file) => {
            const meta = file.metadata
            const types = allowedJobTypesForFile(file)
            return (
              <li key={file.id} className="card">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium text-slate-100">
                        {file.original_name}
                      </span>
                      <StatusBadge status={file.status} kind="file" />
                      <span className="font-mono text-xs text-slate-500">{shortId(file.id)}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-400">
                      {formatBytes(file.size_bytes)} · {file.mime_type || '—'} · {formatDateTime(file.uploaded_at)}
                    </p>
                    {meta ? (
                      <p className="mt-1 text-xs text-slate-400">
                        {meta.width && meta.height ? `${meta.width}×${meta.height}` : 'audio'} ·{' '}
                        {formatDuration(meta.duration_s)} ·{' '}
                        {meta.video_codec ? `wideo: ${meta.video_codec}` : ''}
                        {meta.audio_codec ? ` · audio: ${meta.audio_codec}` : ''}
                        {meta.container ? ` · ${meta.container}` : ''}
                      </p>
                    ) : (
                      <p className="mt-1 text-xs text-slate-500">Metadane jeszcze niegotowe.</p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => setJobTarget(file)}
                      disabled={file.status === 'REJECTED'}
                    >
                      Nowe zadanie
                    </button>
                    <button
                      type="button"
                      className="btn-danger"
                      onClick={() => setDeleteTarget(file)}
                      disabled={busy === 'delete'}
                    >
                      Usuń
                    </button>
                  </div>
                </div>

                {types.length > 0 && file.status === 'READY' ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {types.slice(0, 4).map((type) => (
                      <Link
                        key={type}
                        to={`/upload?file=${file.id}&type=${type}`}
                        className="rounded-full border border-surface-line px-2.5 py-1 text-xs text-slate-300 hover:border-accent/50 hover:text-accent"
                      >
                        {type}
                      </Link>
                    ))}
                  </div>
                ) : null}
              </li>
            )
          })}
        </ul>
      ) : null}

      {pagination.count > 20 ? (
        <nav className="flex items-center justify-between gap-3" aria-label="Paginacja plików">
          <button
            type="button"
            className="btn-secondary"
            disabled={!pagination.previous || loading}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
          >
            Poprzednia
          </button>
          <span className="text-sm text-slate-400">
            Strona {page} z {totalPages} (łącznie {pagination.count})
          </span>
          <button
            type="button"
            className="btn-secondary"
            disabled={!pagination.next || loading}
            onClick={() => setPage((current) => current + 1)}
          >
            Następna
          </button>
        </nav>
      ) : null}

      <Modal
        open={Boolean(deleteTarget)}
        title="Usunąć plik?"
        onClose={() => setDeleteTarget(null)}
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setDeleteTarget(null)}>
              Anuluj
            </button>
            <button type="button" className="btn-danger" onClick={handleDelete} disabled={busy === 'delete'}>
              {busy === 'delete' ? 'Usuwanie…' : 'Usuń plik'}
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-300">
          Plik <strong>{deleteTarget?.original_name}</strong> zostanie oznaczony jako usunięty.
          Powiązane zadania przestaną być widoczne.
        </p>
      </Modal>

      <Modal
        open={Boolean(jobTarget)}
        title={`Nowe zadanie — ${jobTarget?.original_name ?? ''}`}
        onClose={() => setJobTarget(null)}
      >
        {jobTarget ? (
          <JobForm
            sourceFile={jobTarget.id}
            initialType={allowedJobTypesForFile(jobTarget)[0] ?? 'TRANSCODE'}
            availableTypes={allowedJobTypesForFile(jobTarget)}
            onCreated={onJobCreated}
          />
        ) : null}
      </Modal>
    </div>
  )
}
