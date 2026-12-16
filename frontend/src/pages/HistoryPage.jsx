import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api, { normalizeApiError } from '../api/client'
import { HISTORY_ACTIONS, HISTORY_ACTION_LABELS } from '../config/jobTypes'
import { useToast } from '../components/Toast'
import Spinner from '../components/Spinner'
import EmptyState from '../components/EmptyState'
import { formatDateTime, shortId } from '../utils/format'

const PAGE_SIZE = 20

const ACTION_COLORS = {
  FILE_UPLOADED: 'text-emerald-300',
  FILE_REJECTED: 'text-rose-300',
  FILE_DELETED: 'text-slate-400',
  JOB_CREATED: 'text-sky-300',
  JOB_SUCCESS: 'text-emerald-300',
  JOB_FAILURE: 'text-rose-300',
  JOB_CANCELLED: 'text-amber-300',
  JOB_RETRIED: 'text-sky-300',
}

function summarizeDetails(details) {
  if (!details || typeof details !== 'object') return null
  const parts = []
  for (const [key, value] of Object.entries(details)) {
    if (value === null || value === undefined || value === '') continue
    if (typeof value === 'object') continue
    parts.push(`${key}: ${String(value)}`)
    if (parts.length >= 4) break
  }
  return parts.length > 0 ? parts.join(' · ') : null
}

export default function HistoryPage() {
  const toast = useToast()

  const [entries, setEntries] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [actionFilter, setActionFilter] = useState('')
  const [page, setPage] = useState(1)
  const [pagination, setPagination] = useState({ count: 0, next: null, previous: null })

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params = { page }
      if (actionFilter) params.action = actionFilter
      const data = await api.listHistory(params)
      setEntries(Array.isArray(data?.results) ? data.results : [])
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
  }, [actionFilter, page, toast])

  useEffect(() => {
    load()
  }, [load])

  const totalPages = Math.max(1, Math.ceil((pagination.count ?? 0) / PAGE_SIZE))

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-slate-100">Historia operacji</h1>
        <span className="text-sm text-slate-400">Łącznie: {pagination.count ?? 0}</span>
      </div>

      <section className="card sm:max-w-xs" aria-label="Filtry historii">
        <label className="field-label" htmlFor="history-action">
          Rodzaj zdarzenia
        </label>
        <select
          id="history-action"
          className="field-input"
          value={actionFilter}
          onChange={(event) => {
            setActionFilter(event.target.value)
            setPage(1)
          }}
        >
          <option value="">Wszystkie</option>
          {HISTORY_ACTIONS.map((action) => (
            <option key={action} value={action}>
              {HISTORY_ACTION_LABELS[action] ?? action}
            </option>
          ))}
        </select>
      </section>

      {error ? (
        <div className="card border-rose-500/40 bg-rose-500/10 text-sm text-rose-200" role="alert">
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="card flex items-center gap-3">
          <Spinner />
          <span className="text-sm text-slate-400">Ładowanie historii…</span>
        </div>
      ) : null}

      {!loading && entries.length === 0 ? (
        <EmptyState
          title="Brak zdarzeń"
          description="Operacje pojawią się tutaj po wgraniu pliku lub utworzeniu zadania."
        />
      ) : null}

      {!loading && entries.length > 0 ? (
        <ol className="space-y-2">
          {entries.map((entry) => {
            const color = ACTION_COLORS[entry.action] ?? 'text-slate-300'
            const details = summarizeDetails(entry.details)
            return (
              <li key={entry.id} className="card">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className={`text-sm font-medium ${color}`}>
                      {HISTORY_ACTION_LABELS[entry.action] ?? entry.action}
                    </span>
                    <p className="mt-1 text-xs text-slate-400">
                      {formatDateTime(entry.created_at)}
                    </p>
                    {details ? (
                      <p className="mt-1 truncate text-xs text-slate-500">{details}</p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-2 text-xs">
                    {entry.job ? (
                      <Link
                        to={`/jobs/${entry.job}`}
                        className="btn-ghost px-2 py-1 text-xs"
                      >
                        Zadanie {shortId(entry.job)}
                      </Link>
                    ) : null}
                    {entry.source_file ? (
                      <Link to="/files" className="btn-ghost px-2 py-1 text-xs">
                        Plik {shortId(entry.source_file)}
                      </Link>
                    ) : null}
                  </div>
                </div>
              </li>
            )
          })}
        </ol>
      ) : null}

      <nav
        className="flex items-center justify-between gap-3 text-sm"
        aria-label="Paginacja historii"
      >
        <button
          type="button"
          className="btn-secondary"
          onClick={() => setPage((current) => Math.max(1, current - 1))}
          disabled={loading || page <= 1}
        >
          Poprzednia
        </button>
        <span className="text-slate-400">
          Strona {page} z {totalPages}
        </span>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => setPage((current) => current + 1)}
          disabled={loading || !pagination.next}
        >
          Następna
        </button>
      </nav>
    </div>
  )
}
