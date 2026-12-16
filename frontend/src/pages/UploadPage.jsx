import { useCallback, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api, { normalizeApiError } from '../api/client'
import {
  ACCEPT_ATTRIBUTE,
  ALLOWED_EXTENSIONS,
  MAX_UPLOAD_MB,
  allowedJobTypesForFile,
} from '../config/jobTypes'
import { useToast } from '../components/Toast'
import ProgressBar from '../components/ProgressBar'
import StatusBadge from '../components/StatusBadge'
import JobForm from '../components/JobForm'
import { formatBytes } from '../utils/format'

export default function UploadPage() {
  const toast = useToast()
  const navigate = useNavigate()

  const inputRef = useRef(null)
  const [dragActive, setDragActive] = useState(false)
  const [file, setFile] = useState(null)
  const [validationError, setValidationError] = useState(null)
  const [uploadState, setUploadState] = useState({ running: false, progress: 0 })
  const [uploaded, setUploaded] = useState(null)
  const [abortRef] = useState(() => ({ current: null }))

  const validateFile = useCallback((candidate) => {
    if (!candidate) return 'Nie wybrano pliku.'
    const ext = (candidate.name.split('.').pop() || '').toLowerCase()
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      return `Dozwolone rozszerzenia: ${ALLOWED_EXTENSIONS.join(', ')}.`
    }
    if (candidate.size <= 0) return 'Plik jest pusty.'
    if (candidate.size > MAX_UPLOAD_MB * 1024 * 1024) {
      return `Plik przekracza limit ${MAX_UPLOAD_MB} MB.`
    }
    return null
  }, [])

  const selectFile = useCallback(
    (candidate) => {
      const error = validateFile(candidate)
      setValidationError(error)
      if (error) {
        setFile(null)
        return
      }
      setFile(candidate)
      setUploaded(null)
      setUploadState({ running: false, progress: 0 })
    },
    [validateFile],
  )

  const onDrop = useCallback(
    (event) => {
      event.preventDefault()
      setDragActive(false)
      const dropped = event.dataTransfer?.files?.[0]
      if (dropped) selectFile(dropped)
    },
    [selectFile],
  )

  const onPick = useCallback(
    (event) => {
      const picked = event.target.files?.[0]
      if (picked) selectFile(picked)
    },
    [selectFile],
  )

  const startUpload = useCallback(async () => {
    if (!file) return
    const controller = new AbortController()
    abortRef.current = controller

    setUploadState({ running: true, progress: 0 })
    setValidationError(null)
    try {
      const created = await api.uploadFile(file, {
        signal: controller.signal,
        onUploadProgress: (event) => {
          const total = event.total || file.size || 0
          const percent = total > 0 ? Math.round((event.loaded * 100) / total) : 0
          setUploadState({ running: true, progress: percent })
        },
      })
      setUploaded(created)
      setUploadState({ running: false, progress: 100 })
      if (created.status === 'REJECTED') {
        toast.error('Plik został odrzucony przez inspekcję (ffprobe).')
      } else {
        toast.success('Plik wgrany. Trwa inspekcja metadanych.')
      }
    } catch (error) {
      setUploadState({ running: false, progress: 0 })
      if (error?.code === 'ERR_CANCELED') {
        toast.info('Upload anulowany.')
        return
      }
      const normalized = normalizeApiError(error)
      setValidationError(normalized.message)
      toast.error(normalized.message)
    }
  }, [abortRef, file, toast])

  const cancelUpload = useCallback(() => {
    abortRef.current?.abort()
  }, [abortRef])

  const onJobCreated = useCallback(
    (job) => {
      navigate(`/jobs/${job.id}`)
    },
    [navigate],
  )

  const availableTypes = uploaded ? allowedJobTypesForFile(uploaded) : []

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold text-slate-100">Wgraj plik</h1>

      <section
        className={`card border-dashed text-center transition-colors ${
          dragActive ? 'border-accent bg-accent/5' : 'border-surface-line'
        }`}
        onDragOver={(event) => {
          event.preventDefault()
          setDragActive(true)
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={onDrop}
        aria-label="Strefa uploadu pliku"
      >
        <div className="flex flex-col items-center gap-3 py-4">
          <span className="text-3xl" aria-hidden="true">
            ⬆️
          </span>
          <p className="text-sm text-slate-300">
            Przeciągnij plik tutaj lub wybierz z dysku.
          </p>
          <p className="text-xs text-slate-500">
            Dozwolone: {ALLOWED_EXTENSIONS.join(', ')} · limit {MAX_UPLOAD_MB} MB
          </p>

          <input
            ref={inputRef}
            id="upload-input"
            name="file"
            type="file"
            accept={ACCEPT_ATTRIBUTE}
            className="sr-only"
            onChange={onPick}
          />
          <label htmlFor="upload-input" className="btn-secondary cursor-pointer">
            Wybierz plik
          </label>
        </div>
      </section>

      {validationError ? (
        <p className="field-error" role="alert" data-testid="upload-error">
          {validationError}
        </p>
      ) : null}

      {file ? (
        <section className="card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-slate-100">{file.name}</p>
              <p className="text-xs text-slate-400">{formatBytes(file.size)}</p>
            </div>
            <div className="flex gap-2">
              {!uploadState.running && !uploaded ? (
                <button type="button" className="btn-primary" onClick={startUpload}>
                  Wyślij na serwer
                </button>
              ) : null}
              {uploadState.running ? (
                <button type="button" className="btn-danger" onClick={cancelUpload}>
                  Anuluj upload
                </button>
              ) : null}
            </div>
          </div>

          {uploadState.running ? (
            <div>
              <ProgressBar value={uploadState.progress} label="Postęp uploadu" />
              <p className="mt-1 text-xs text-slate-400">Wysyłanie…</p>
            </div>
          ) : null}

          {uploaded ? (
            <div className="space-y-4 border-t border-surface-line pt-4">
              <div className="flex flex-wrap items-center gap-2 text-sm text-slate-300">
                <span className="font-medium">{uploaded.original_name}</span>
                <StatusBadge status={uploaded.status} kind="file" />
                <span className="text-xs text-slate-500">
                  {uploaded.metadata?.width
                    ? `${uploaded.metadata.width}×${uploaded.metadata.height}`
                    : 'metadane w trakcie pobierania'}
                </span>
              </div>

              {uploaded.status === 'REJECTED' ? (
                <p className="text-sm text-rose-300">
                  Plik odrzucony — ffprobe nie potwierdził poprawnych mediów.
                </p>
              ) : (
                <>
                  <h2 className="text-base font-semibold text-slate-100">Wybierz operację</h2>
                  {uploaded.status !== 'READY' ? (
                    <p className="text-sm text-amber-300">
                      Plik jest jeszcze inspekcjonowany — zadanie można zlecić po statusie READY
                      (poza inspekcją).
                    </p>
                  ) : null}
                  <JobForm
                    sourceFile={uploaded.id}
                    initialType={availableTypes[0] ?? 'TRANSCODE'}
                    availableTypes={availableTypes.length ? availableTypes : ['INSPECT']}
                    onCreated={onJobCreated}
                  />
                </>
              )}
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  )
}
