import { useCallback, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  JOB_STATUS_LABELS,
  JOB_STATUSES,
  JOB_TYPE_LABELS,
  JOB_TYPE_ORDER,
} from '../config/jobTypes'
import { useJobsPolling } from '../hooks/useJobsPolling'
import StatusBadge from '../components/StatusBadge'
import ProgressBar from '../components/ProgressBar'
import Spinner from '../components/Spinner'
import EmptyState from '../components/EmptyState'
import { formatDateTime, shortId } from '../utils/format'

const PAGE_SIZE = 20

const SORT_OPTIONS = [
  { value: 'created_at:desc', label: 'Najnowsze' },
  { value: 'created_at:asc', label: 'Najstarsze' },
  { value: 'progress:desc', label: 'Postęp malejąco' },
  { value: 'progress:asc', label: 'Postęp rosnąco' },
  { value: 'type:asc', label: 'Typ (A–Z)' },
]

export default function JobsPage() {
  const [searchParams, setSearchParams] = useSearchParams()

  const statusFilter = searchParams.get('status') ?? ''
  const typeFilter = searchParams.get('type') ?? ''
  const page = Math.max(1, Number(searchParams.get('page') ?? 1) || 1)
  const [search, setSearch] = useState(searchParams.get('search') ?? '')
  const [sort, setSort] = useState(searchParams.get('sort') ?? 'created_at:desc')

  const query = useMemo(() => {
    const params = { page }
    if (statusFilter) params.status = statusFilter
    if (typeFilter) params.type = typeFilter
    return params
  }, [statusFilter, typeFilter, page])

  const { jobs, loading, error, lastUpdated, isPolling, pagination, refresh } = useJobsPolling({
    params: query,
  })

  const visibleJobs = useMemo(() => {
    let list = [...jobs]

    const term = search.trim().toLowerCase()
    if (term) {
      list = list.filter(
        (job) =>
          String(job.id).toLowerCase().includes(term) ||
          String(job.type).toLowerCase().includes(term) ||
          String(job.source_file ?? '').toLowerCase().includes(term),
      )
    }

    const [field, direction] = sort.split(':')
    const asc = direction !== 'desc'
    list.sort((a, b) => {
      const left = a?.[field] ?? ''
      const right = b?.[field] ?? ''
      if (field === 'progress') return asc ? left - right : right - left
      const leftValue = String(left)
      const rightValue = String(right)
      return asc ? leftValue.localeCompare(rightValue) : rightValue.localeCompare(leftValue)
    })

    return list
  }, [jobs, search, sort])

  const setParam = useCallback(
    (key, value) => {
      const next = new URLSearchParams(searchParams)
      if (value) next.set(key, value)
      else next.delete(key)
      if (key !== 'page') next.delete('page')
      setSearchParams(next, { replace: true })
    },
    [searchParams, setSearchParams],
  )

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-slate-100">Zadania</h1>
        <div className="flex items-center gap-2 text-xs text-slate-400">
          {isPolling ? (
            <span className="inline-flex items-center gap-2">
              <Spinner size={14} label="Odświeżanie statusów" />
              Auto-odświeżanie (aktywne zadania)
            </span>
          ) : (
            <span>{lastUpdated ? `Zaktualizowano: ${formatDateTime(lastUpdated)}` : 'Auto-odświeżanie wyłączone'}</span>
          )}
          <button type="button" className="btn-secondary" onClick={refresh}>
            Odśwież
          </button>
        </div>
      </div>

      <section className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Filtry zadań">
        <div>
          <label className="field-label" htmlFor="jobs-search">
            Szukaj (ID, typ, plik)
          </label>
          <input
            id="jobs-search"
            type="search"
            className="field-input"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="np. TRANSCODE lub fragment ID"
          />
        </div>

        <div>
          <label className="field-label" htmlFor="jobs-status">
            Status
          </label>
          <select
            id="jobs-status"
            className="field-input"
            value={statusFilter}
            onChange={(event) => setParam('status', event.target.value)}
          >
            <option value="">Wszystkie</option>
            {JOB_STATUSES.map((status) => (
              <option key={status} value={status}>
                {JOB_STATUS_LABELS[status] ?? status}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="field-label" htmlFor="jobs-type">
            Typ
          </label>
          <select
            id="jobs-type"
            className="field-input"
            value={typeFilter}
            onChange={(event) => setParam('type', event.target.value)}
          >
            <option value="">Wszystkie</option>
            {JOB_TYPE_ORDER.map((type) => (
              <option key={type} value={type}>
                {JOB_TYPE_LABELS[type] ?? type}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="field-label" htmlFor="jobs-sort">
            Sortowanie
          </label>
          <select
            id="jobs-sort"
            className="field-input"
            value={sort}
            onChange={(event) => setSort(event.target.value)}
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </section>

      {error ? (
        <div className="card border-rose-500/40 bg-rose-500/10 text-sm text-rose-200" role="alert">
          Nie udało się pobrać listy zadań: {error?.message ?? 'błąd'}
        </div>
      ) : null}

      {loading && visibleJobs.length === 0 ? (
        <div className="card flex items-center gap-3">
          <Spinner />
          <span className="text-sm text-slate-400">Ładowanie zadań…</span>
        </div>
      ) : null}

      {!loading && visibleJobs.length === 0 ? (
        <EmptyState
          title="Brak zadań"
          description="Zadania pojawią się po zleceniu operacji na wgranym pliku."
          action={
            <Link to="/upload" className="btn-primary">
              Wgraj plik
            </Link>
          }
        />
      ) : null}

      {visibleJobs.length > 0 ? (
        <nav
          className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-400"
          aria-label="Paginacja listy zadań"
        >
          <span>
            Strona {page}
            {pagination.count > 0 ? ` z ${Math.max(1, Math.ceil(pagination.count / PAGE_SIZE))}` : ''}
            {pagination.count > 0 ? ` (łącznie ${pagination.count})` : ''}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn-secondary"
              disabled={!pagination.previous}
              onClick={() => setParam('page', String(page - 1))}
            >
              Poprzednia
            </button>
            <button
              type="button"
              className="btn-secondary"
              disabled={!pagination.next}
              onClick={() => setParam('page', String(page + 1))}
            >
              Następna
            </button>
          </div>
        </nav>
      ) : null}

      {visibleJobs.length > 0 ? (
        <div className="card overflow-x-auto p-0">
          <table className="w-full min-w-[640px] border-collapse">
            <thead>
              <tr>
                <th className="table-head">Typ</th>
                <th className="table-head">ID</th>
                <th className="table-head">Status</th>
                <th className="table-head">Postęp</th>
                <th className="table-head">Utworzono</th>
                <th className="table-head">Akcje</th>
              </tr>
            </thead>
            <tbody>
              {visibleJobs.map((job) => (
                <tr key={job.id} className="border-b border-surface-line last:border-0">
                  <td className="table-cell font-medium">{JOB_TYPE_LABELS[job.type] ?? job.type}</td>
                  <td className="table-cell font-mono text-xs text-slate-400">{shortId(job.id)}</td>
                  <td className="table-cell">
                    <StatusBadge status={job.status} />
                  </td>
                  <td className="table-cell w-40">
                    <ProgressBar value={job.progress} label={`Postęp zadania ${job.id}`} showValue />
                  </td>
                  <td className="table-cell text-xs text-slate-400">{formatDateTime(job.created_at)}</td>
                  <td className="table-cell">
                    <Link to={`/jobs/${job.id}`} className="text-sm text-accent hover:text-accent-hover">
                      Szczegóły
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  )
}
