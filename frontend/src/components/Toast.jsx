import { createContext, useCallback, useContext, useMemo, useState } from 'react'

const ToastContext = createContext(null)

let toastSeq = 0

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])

  const dismiss = useCallback((id) => {
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  const push = useCallback((message, { type = 'info', timeout = 5000 } = {}) => {
    toastSeq += 1
    const id = toastSeq
    setToasts((current) => [...current, { id, message, type }])
    if (timeout > 0) {
      setTimeout(() => dismiss(id), timeout)
    }
    return id
  }, [dismiss])

  const value = useMemo(
    () => ({
      push,
      dismiss,
      success: (message, options) => push(message, { type: 'success', ...options }),
      error: (message, options) => push(message, { type: 'error', ...options }),
      info: (message, options) => push(message, { type: 'info', ...options }),
      warning: (message, options) => push(message, { type: 'warning', ...options }),
    }),
    [push, dismiss],
  )

  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastViewport toasts={toasts} onDismiss={dismiss} />
    </ToastContext.Provider>
  )
}

const TOAST_STYLES = {
  success: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200',
  error: 'border-rose-500/40 bg-rose-500/10 text-rose-200',
  warning: 'border-amber-500/40 bg-amber-500/10 text-amber-200',
  info: 'border-sky-500/40 bg-sky-500/10 text-sky-200',
}

function ToastViewport({ toasts, onDismiss }) {
  if (!toasts.length) return null
  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex flex-col items-center gap-2 p-4 sm:items-end"
      role="status"
      aria-live="polite"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`pointer-events-auto flex w-full max-w-sm animate-toast-in items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm shadow-lg ${
            TOAST_STYLES[toast.type] ?? TOAST_STYLES.info
          }`}
        >
          <span>{toast.message}</span>
          <button
            type="button"
            className="text-xs text-slate-300 hover:text-white"
            onClick={() => onDismiss(toast.id)}
            aria-label="Zamknij powiadomienie"
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  )
}

export function useToast() {
  const context = useContext(ToastContext)
  if (!context) throw new Error('useToast musi być użyty wewnątrz ToastProvider')
  return context
}
