
export default function ProgressBar({
  value = 0,
  label = 'Postęp',
  status = null,
  showValue = true,
  className = '',
}) {
  const numeric = Number(value)
  const safe = Number.isFinite(numeric) ? Math.min(100, Math.max(0, numeric)) : 0
  const clamped = Math.round(safe)

  const barColor =
    status === 'FAILURE'
      ? 'bg-rose-500'
      : status === 'REVOKED'
        ? 'bg-slate-500'
        : status === 'SUCCESS'
          ? 'bg-emerald-500'
          : 'bg-accent'

  return (
    <div className={`w-full ${className}`}>
      <div
        className="h-2 w-full overflow-hidden rounded-full bg-surface-line"
        role="progressbar"
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label}
      >
        <div
          className={`h-full rounded-full transition-[width] duration-500 ease-out ${barColor}`}
          style={{ width: `${clamped}%` }}
        />
      </div>
      {showValue ? (
        <span className="mt-1 block text-xs tabular-nums text-slate-400">{clamped}%</span>
      ) : null}
    </div>
  )
}
