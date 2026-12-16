
export default function EmptyState({ title = 'Brak danych', description = null, action = null, icon = null }) {
  return (
    <div className="card flex flex-col items-center gap-3 py-10 text-center">
      <div className="text-3xl" aria-hidden="true">
        {icon ?? '📭'}
      </div>
      <h3 className="text-base font-semibold text-slate-200">{title}</h3>
      {description ? <p className="max-w-md text-sm text-slate-400">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  )
}
