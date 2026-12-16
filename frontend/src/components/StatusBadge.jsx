import { JOB_STATUS_LABELS, JOB_STATUSES, FILE_STATUS_LABELS, FILE_STATUSES } from '../config/jobTypes'

const JOB_STYLES = {
  PENDING: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  STARTED: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  PROGRESS: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  SUCCESS: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  FAILURE: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  REVOKED: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
}

const FILE_STYLES = {
  UPLOADED: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  INSPECTING: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  READY: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  REJECTED: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
}

export default function StatusBadge({ status, kind = 'job', label = null, className = '' }) {
  const known = kind === 'file' ? FILE_STATUSES : JOB_STATUSES
  const styles = kind === 'file' ? FILE_STYLES : JOB_STYLES
  const labels = kind === 'file' ? FILE_STATUS_LABELS : JOB_STATUS_LABELS

  const normalized = status ? String(status).toUpperCase() : ''
  const style = styles[normalized] ?? 'bg-slate-500/15 text-slate-300 border-slate-500/30'
  const text = label || labels[normalized] || normalized || '—'
  const pulse = known.includes(normalized) && (normalized === 'PROGRESS' || normalized === 'STARTED' || normalized === 'INSPECTING')

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${style} ${className}`}
    >
      {pulse ? (
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" aria-hidden="true" />
      ) : null}
      {text}
    </span>
  )
}
