import { useEffect, useState } from 'react'
import api from '../api/client'

const IMAGE_FORMATS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'])
const VIDEO_FORMATS = new Set(['mp4', 'mkv', 'webm', 'mov', 'avi'])
const AUDIO_FORMATS = new Set(['mp3', 'aac', 'wav', 'flac', 'ogg', 'opus', 'm4a'])

export default function OutputPreview({ jobId, output }) {
  const [url, setUrl] = useState(null)
  const [failed, setFailed] = useState(false)
  const [loading, setLoading] = useState(false)

  const format = String(output?.format ?? '').toLowerCase()
  const isImage = IMAGE_FORMATS.has(format)
  const isVideo = VIDEO_FORMATS.has(format)
  const isAudio = AUDIO_FORMATS.has(format)
  const previewable = isImage || isVideo || isAudio

  useEffect(() => {
    if (!previewable || !output?.id) return undefined
    let objectUrl = null
    let cancelled = false
    const controller = new AbortController()

    setLoading(true)
    setFailed(false)

    api
      .downloadOutput(jobId, output.id, { signal: controller.signal })
      .then((blob) => {
        if (cancelled) return
        objectUrl = URL.createObjectURL(blob)
        setUrl(objectUrl)
      })
      .catch((error) => {
        if (cancelled || error?.code === 'ERR_CANCELED') return
        setFailed(true)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [jobId, output?.id, previewable])

  if (!previewable) return null
  if (loading) return <p className="mt-2 text-xs text-slate-400">Ładowanie podglądu…</p>
  if (failed || !url) return <p className="mt-2 text-xs text-slate-400">Podgląd niedostępny.</p>

  if (isImage) {
    return (
      <img
        src={url}
        alt={`Podgląd ${output.file_name}`}
        className="mt-3 max-h-64 w-auto rounded-lg border border-surface-line object-contain"
        loading="lazy"
      />
    )
  }

  if (isVideo) {
    return (
      <video
        src={url}
        controls
        preload="metadata"
        aria-label={`Podgląd wideo ${output.file_name}`}
        className="mt-3 max-h-72 w-full rounded-lg border border-surface-line bg-black"
      />
    )
  }

  return (
    <audio src={url} controls preload="metadata" aria-label={`Podgląd audio ${output.file_name}`} className="mt-3 w-full" />
  )
}
