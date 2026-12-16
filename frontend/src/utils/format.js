
export function formatBytes(bytes) {
  if (bytes === null || bytes === undefined || Number.isNaN(Number(bytes))) return '—'
  const size = Number(bytes)
  if (size < 1024) return `${size} B`
  const units = ['kB', 'MB', 'GB', 'TB']
  let value = size / 1024
  let unitIndex = 0
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex += 1
  }
  return `${value.toFixed(value >= 100 ? 0 : 1)} ${units[unitIndex]}`
}

export function formatDuration(seconds) {
  if (seconds === null || seconds === undefined || Number.isNaN(Number(seconds))) return '—'
  const total = Math.round(Number(seconds))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const secs = total % 60
  const pad = (n) => String(n).padStart(2, '0')
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(secs)}` : `${minutes}:${pad(secs)}`
}

export function formatDateTime(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  return date.toLocaleString('pl-PL', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  })
}

export function formatRelativeTime(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  const diffMs = Date.now() - date.getTime()
  const diffSec = Math.round(diffMs / 1000)
  if (diffSec < 45) return 'przed chwilą'
  if (diffSec < 3600) return `${Math.round(diffSec / 60)} min temu`
  if (diffSec < 86400) return `${Math.round(diffSec / 3600)} godz. temu`
  const diffDays = Math.round(diffSec / 86400)
  if (diffDays < 30) return `${diffDays} dni temu`
  return formatDateTime(value)
}

export function formatResolution(metadata) {
  if (!metadata || !metadata.width || !metadata.height) return '—'
  return `${metadata.width}×${metadata.height}`
}

export function truncateMiddle(value, max = 48) {
  if (!value) return ''
  const text = String(value)
  if (text.length <= max) return text
  const half = Math.floor((max - 1) / 2)
  return `${text.slice(0, half)}…${text.slice(text.length - half)}`
}

export function shortId(id) {
  return truncateMiddle(id, 14)
}

export function fieldErrorsOf(error) {
  if (!error) return {}
  if (error.fieldErrors) return error.fieldErrors
  const data = error.response?.data
  if (data && typeof data === 'object') {
    const errors = data.errors ?? data
    const out = {}
    for (const [key, value] of Object.entries(errors)) {
      if (key === 'detail' || key === 'errors') continue
      out[key] = Array.isArray(value) ? value.map(String) : [String(value)]
    }
    return out
  }
  return {}
}
