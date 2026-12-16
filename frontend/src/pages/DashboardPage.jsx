import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import api, { normalizeApiError } from '../api/client'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../components/Toast'
import StatusBadge from '../components/StatusBadge'
import ProgressBar from '../components/ProgressBar'
import Spinner from '../components/Spinner'
import EmptyState from '../components/EmptyState'
import { formatDateTime, shortId } from '../utils/format'
import { JOB_TYPE_LABELS } from '../config/jobTypes'

export default function DashboardPage() {
  const { user, isAdmin } = useAuth()
  const toast = useToast()

  const [stats, setStats] = useState({ files: 0, jobs: 0, success: 0, failure: 0, active: 0 })
  const [recentJobs, setRecentJobs] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [files, jobs, success, failure, active] = await Promise.all([
        api.listFiles({ page: 1 }),
        api.listJobs({ page: 1 }),
        api.listJobs({ status: 'SUCCESS', page: 1 }),
        api.listJobs({ status: 'FAILURE', page: 1 }),
        api.listJobs({ status__in: 'PENDING,STARTED,PROGRESS', page: 1 }),
      ])

      const countOf = (payload) =>
        typeof payload?.count === 'number' ? payload.count : payload?.results?.length ?? 0

      setStats({
        files: countOf(files),
        jobs: countOf(jobs),
        success: countOf(success),
        failure: countOf(failure),
        active: countOf(active),
      })
      setRecentJobs(Array.isArray(jobs?.results) ? jobs.results.slice(0, 8) : [])
    } catch (err) {
      const normalized = normalizeApiError(err)
      setError(normalized.message)
      toast.error(normalized.message)
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    load()
  }, [load])

  const cards = useMemo(
    () => [
      { label: 'Pliki', value: stats.files, to: '/files' },
      { label: 'Zadania łącznie', value: stats.jobs, to: '/jobs' },
      { label: 'Aktywne', value: stats.active, to: '/jobs?status=PROGRESS' },
      { label: 'Sukcesy', value: stats.success, to: '/jobs?status=SUCCESS' },
      { label: 'Błędy', value: stats.failure, to: '/jobs?status=FAILURE' },
    ],
    [stats],
  )

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-100">
            Cześć{user?.username ? `, ${user.username}` : ''} 👋
          </h1>
          <p className="text-sm text-slate-400">
            {isAdmin ? 'Widok administratora — wszystkie zasoby.' : 'Twoje pliki i zadania.'}
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn-secondary" onClick={load}>
            Odśwież
          </button>
          <Link to="/upload" className="btn-primary">
            Wgraj plik
          </Link>
        </div>
      </div>

      {loading ? (
        <div className="card flex items-center gap-3">
          <Spinner />
          <span className="text-sm text-slate-400">Ładowanie statystyk…</span>
        </div>
      ) : null}

      {error && !loading ? (
        <div className="card border-rose-500/40 bg-rose-500/10 text-sm text-rose-200" role="alert">
          {error}
        </div>
      ) : null}

      {!loading ? (
        <section aria-label="Statystyki" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {cards.map((card) => (
            <Link key={card.label} to={card.to} className="card transition-colors hover:border-accent/50">
              <span className="block text-xs uppercase tracking-wide text-slate-400">{card.label}</span>
              <span className="mt-1 block text-2xl font-semibold text-slate-100 tabular-nums">
                {card.value}
              </span>
            </Link>
          ))}
        </section>
      ) : null}

      <section aria-labelledby="recent-jobs-heading">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="recent-jobs-heading" className="text-lg font-semibold text-slate-100">
            Ostatnie zadania
          </h2>
          <Link to="/jobs" className="text-sm text-accent hover:text-accent-hover">
            Zobacz wszystkie
          </Link>
        </div>

        {loading ? null : recentJobs.length === 0 ? (
          <EmptyState
            title="Brak zadań"
            description="Wgraj plik i zleć pierwszą operację — transkodowanie, miniaturę lub podgląd."
            action={
              <Link to="/upload" className="btn-primary">
                Wgraj plik
              </Link>
            }
          />
        ) : (
          <ul className="space-y-2">
            {recentJobs.map((job) => (
              <li key={job.id}>
                <Link
                  to={`/jobs/${job.id}`}
                  className="card flex flex-col gap-2 transition-colors hover:border-accent/50 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-slate-100">
                        {JOB_TYPE_LABELS[job.type] ?? job.type}
                      </span>
                      <StatusBadge status={job.status} />
                      <span className="font-mono text-xs text-slate-500">{shortId(job.id)}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-400">
                      {formatDateTime(job.created_at)} · etap: {job.stage}
                    </p>
                  </div>
                  <div className="w-full sm:w-48">
                    <ProgressBar value={job.progress} label={`Postęp zadania ${job.id}`} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
