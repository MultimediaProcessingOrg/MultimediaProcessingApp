import { useEffect, useRef } from 'react'

export default function Modal({
  open = false,
  title,
  onClose,
  children,
  footer = null,
  closeOnBackdrop = true,
  labelledBy = 'modal-title',
}) {
  const panelRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose?.()
    }
    document.addEventListener('keydown', onKeyDown)
    const previousFocus = document.activeElement
    panelRef.current?.focus?.()
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      previousFocus?.focus?.()
    }
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 sm:items-center"
      onClick={closeOnBackdrop ? onClose : undefined}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
        className="card w-full max-w-lg"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-3 flex items-start justify-between gap-4">
          <h2 id={labelledBy} className="text-lg font-semibold text-slate-100">
            {title}
          </h2>
          <button type="button" className="btn-ghost" onClick={onClose} aria-label="Zamknij okno">
            ✕
          </button>
        </div>
        <div>{children}</div>
        {footer ? <div className="mt-4 flex flex-wrap justify-end gap-2">{footer}</div> : null}
      </div>
    </div>
  )
}
