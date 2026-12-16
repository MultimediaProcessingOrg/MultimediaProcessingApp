
export const JOB_TYPE_ORDER = [
  'TRANSCODE',
  'THUMBNAIL',
  'GIF',
  'PREVIEW',
  'AUDIO_PROCESS',
  'INSPECT',
]

export const JOB_TYPE_LABELS = {
  TRANSCODE: 'Transkodowanie',
  THUMBNAIL: 'Miniatura',
  GIF: 'GIF',
  PREVIEW: 'Podgląd',
  AUDIO_PROCESS: 'Przetwarzanie audio',
  INSPECT: 'Inspekcja',
}

export const JOB_STATUSES = ['PENDING', 'STARTED', 'PROGRESS', 'SUCCESS', 'FAILURE', 'REVOKED']

export const JOB_STATUS_LABELS = {
  PENDING: 'Oczekuje',
  STARTED: 'Rozpoczęty',
  PROGRESS: 'W toku',
  SUCCESS: 'Sukces',
  FAILURE: 'Błąd',
  REVOKED: 'Anulowany',
}

export const ACTIVE_JOB_STATUSES = ['PENDING', 'STARTED', 'PROGRESS']
export const TERMINAL_JOB_STATUSES = ['SUCCESS', 'FAILURE', 'REVOKED']
export const RETRYABLE_JOB_STATUSES = ['FAILURE', 'REVOKED']
export const CANCELLABLE_JOB_STATUSES = ['PENDING', 'STARTED', 'PROGRESS']

export const JOB_STAGES = ['QUEUED', 'VALIDATING', 'PROBING', 'ENCODING', 'FINALIZING', 'DONE']

export const JOB_STAGE_LABELS = {
  QUEUED: 'W kolejce',
  VALIDATING: 'Walidacja',
  PROBING: 'Sondowanie',
  ENCODING: 'Kodowanie',
  FINALIZING: 'Finalizacja',
  DONE: 'Zakończone',
}

export const FILE_STATUSES = ['UPLOADED', 'INSPECTING', 'READY', 'REJECTED']

export const FILE_STATUS_LABELS = {
  UPLOADED: 'Wgrany',
  INSPECTING: 'Inspekcja',
  READY: 'Gotowy',
  REJECTED: 'Odrzucony',
}

export const HISTORY_ACTIONS = [
  'FILE_UPLOADED',
  'FILE_REJECTED',
  'FILE_DELETED',
  'JOB_CREATED',
  'JOB_SUCCESS',
  'JOB_FAILURE',
  'JOB_CANCELLED',
  'JOB_RETRIED',
]

export const HISTORY_ACTION_LABELS = {
  FILE_UPLOADED: 'Plik wgrany',
  FILE_REJECTED: 'Plik odrzucony',
  FILE_DELETED: 'Plik usunięty',
  JOB_CREATED: 'Zadanie utworzone',
  JOB_SUCCESS: 'Zadanie zakończone sukcesem',
  JOB_FAILURE: 'Zadanie zakończone błędem',
  JOB_CANCELLED: 'Zadanie anulowane',
  JOB_RETRIED: 'Zadanie ponowione',
}

export const ALLOWED_EXTENSIONS = [
  'mp4',
  'mov',
  'mkv',
  'avi',
  'webm',
  'mp3',
  'wav',
  'flac',
  'aac',
  'm4a',
  'ogg',
  'm4b',
]

export const ACCEPT_ATTRIBUTE = ALLOWED_EXTENSIONS.map((ext) => `.${ext}`).join(',')

export const MAX_UPLOAD_MB = Number(import.meta.env?.VITE_MAX_UPLOAD_MB ?? 2048)
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024

const RESOLUTIONS = ['240p', '360p', '480p', '720p', '1080p', 'original']
const PREVIEW_RESOLUTIONS = ['360p', '480p']
const TARGET_CONTAINERS = ['mp4', 'mkv', 'webm', 'mov', 'avi']
const VIDEO_CODECS = ['h264', 'h265', 'vp9']
const AUDIO_CODECS_TRANSCODE = ['aac', 'opus', 'mp2', 'copy']
const AUDIO_CODECS_AUDIO = ['aac', 'mp3', 'opus', 'flac']
const AUDIO_OUTPUT_FORMATS = ['mp3', 'aac', 'wav', 'flac', 'ogg', 'opus']
const PRESETS = [
  'ultrafast',
  'superfast',
  'veryfast',
  'faster',
  'fast',
  'medium',
  'slow',
  'slower',
  'veryslow',
]
const SAMPLE_RATES = [22050, 44100, 48000]
const CHANNELS = [1, 2]
const IMAGE_FORMATS = ['jpg', 'png', 'webp']

const select = (name, label, options, defaultValue, extra = {}) => ({
  name,
  label,
  type: 'select',
  options,
  default: defaultValue,
  ...extra,
})

const number = (name, label, options = {}) => {
  const {
    min,
    max,
    step = 1,
    default: defaultValue = null,
    unit = null,
    optional = true,
  } = options
  return {
    name,
    label,
    type: 'number',
    min,
    max,
    step,
    default: defaultValue,
    unit,
    optional,
  }
}

const checkbox = (name, label, defaultValue = false) => ({
  name,
  label,
  type: 'checkbox',
  default: defaultValue,
})

export const JOB_PARAM_SCHEMAS = {
  TRANSCODE: [
    select('target_container', 'Kontener wyniku', TARGET_CONTAINERS, 'mp4'),
    select('video_codec', 'Kodek wideo', VIDEO_CODECS, 'h264'),
    select('audio_codec', 'Kodek audio', AUDIO_CODECS_TRANSCODE, 'aac'),
    select('resolution', 'Rozdzielczość', RESOLUTIONS, 'original'),
    select('fps', 'FPS', [24, 25, 30, 60, 'original'], 'original'),
    number('video_bitrate_kbps', 'Bitrate wideo (kbps)', { min: 100, max: 100000, default: null }),
    number('crf', 'CRF (jakość)', { min: 18, max: 40, default: 23, optional: false }),
    select('preset', 'Preset szybkości', PRESETS, 'medium'),
    number('audio_bitrate_kbps', 'Bitrate audio (kbps)', { min: 32, max: 512, default: null }),
    select('sample_rate_hz', 'Częstotliwość próbkowania', SAMPLE_RATES, ''),
    select('channels', 'Kanały audio', CHANNELS, ''),
    number('start_time_s', 'Start (s)', { min: 0, max: 86400, step: 0.1, default: null }),
    number('duration_s', 'Czas trwania (s)', { min: 0.1, max: 86400, step: 0.1, default: null }),
  ],
  THUMBNAIL: [
    number('time_s', 'Znacznik czasu (s)', { min: 0, max: 86400, step: 0.1, default: 1, optional: false }),
    number('width', 'Szerokość (px)', { min: 64, max: 1920, default: 640, optional: false }),
    number('height', 'Wysokość (px)', { min: 64, max: 1920, default: null }),
    select('format', 'Format obrazu', IMAGE_FORMATS, 'jpg'),
  ],
  GIF: [
    number('start_time_s', 'Start (s)', { min: 0, max: 86400, step: 0.1, default: 0, optional: false }),
    number('duration_s', 'Czas trwania (s, max 30)', { min: 0.1, max: 30, step: 0.1, default: 10, optional: false }),
    number('fps', 'FPS (5–25)', { min: 5, max: 25, default: 15, optional: false }),
    number('width', 'Szerokość (px, 128–640)', { min: 128, max: 640, default: 480, optional: false }),
  ],
  PREVIEW: [
    number('preview_length_s', 'Długość podglądu (s, max 60)', { min: 1, max: 60, step: 1, default: 30, optional: false }),
    select('resolution', 'Rozdzielczość', PREVIEW_RESOLUTIONS, '360p'),
    checkbox('audio', 'Zachowaj audio', true),
  ],
  AUDIO_PROCESS: [
    select('audio_codec', 'Kodek audio', AUDIO_CODECS_AUDIO, 'aac'),
    select('output_format', 'Format wyniku', AUDIO_OUTPUT_FORMATS, ''),
    number('audio_bitrate_kbps', 'Bitrate audio (kbps)', { min: 32, max: 512, default: 192, optional: false }),
    select('sample_rate_hz', 'Częstotliwość próbkowania', SAMPLE_RATES, 48000),
    select('channels', 'Kanały', CHANNELS, ''),
    number('volume', 'Korekcja głośności (dB, −60…60)', { min: -60, max: 60, step: 0.5, default: null }),
    checkbox('loudnorm', 'Normalizacja głośności (loudnorm)', false),
    checkbox('denoise', 'Redukcja szumu', false),
    number('start_time_s', 'Start (s)', { min: 0, max: 86400, step: 0.1, default: null }),
    number('duration_s', 'Czas trwania (s)', { min: 0.1, max: 86400, step: 0.1, default: null }),
  ],
  INSPECT: [],
}

export function getParamSchema(jobType) {
  return JOB_PARAM_SCHEMAS[jobType] ?? []
}

export function getDefaultParams(jobType) {
  const schema = getParamSchema(jobType)
  const values = {}
  for (const field of schema) {
    values[field.name] = field.default ?? ''
  }
  return values
}

export function buildParams(jobType, formValues = {}) {
  const schema = getParamSchema(jobType)
  const params = {}
  for (const field of schema) {
    const raw = formValues[field.name]
    if (raw === undefined || raw === null || raw === '') continue
    if (field.type === 'number') {
      const parsed = Number(raw)
      if (Number.isNaN(parsed)) continue
      params[field.name] = parsed
    } else if (field.type === 'checkbox') {
      params[field.name] = Boolean(raw)
    } else if (field.type === 'select' && Array.isArray(field.options)) {
      const numericOption = field.options.find((option) => String(option) === String(raw))
      params[field.name] = typeof numericOption === 'number' ? numericOption : raw
    } else {
      params[field.name] = raw
    }
  }
  return params
}

export function validateParams(jobType, formValues = {}) {
  const errors = {}
  for (const field of getParamSchema(jobType)) {
    const raw = formValues[field.name]
    if (field.type === 'number') {
      if (raw === '' || raw === null || raw === undefined) {
        if (!field.optional) errors[field.name] = ['To pole jest wymagane.']
        continue
      }
      const parsed = Number(raw)
      if (!Number.isFinite(parsed)) {
        errors[field.name] = ['Podaj wartość liczbową.']
        continue
      }
      if (field.min !== undefined && parsed < field.min) {
        errors[field.name] = [`Wartość nie może być mniejsza niż ${field.min}.`]
      } else if (field.max !== undefined && parsed > field.max) {
        errors[field.name] = [`Wartość nie może być większa niż ${field.max}.`]
      }
    } else if (field.type === 'select' && Array.isArray(field.options) && raw !== '') {
      const allowed = field.options.map((option) => String(option))
      if (!allowed.includes(String(raw))) {
        errors[field.name] = ['Nieprawidłowa wartość z listy.']
      }
    }
  }
  return errors
}

export function allowedJobTypesForFile(file) {
  if (!file) return [...JOB_TYPE_ORDER]
  if (file.status === 'REJECTED') return []
  const isAudio =
    (file.mime_type || '').startsWith('audio/') ||
    (file.metadata && !file.metadata.width && file.metadata.audio_codec)
  if (isAudio) return ['AUDIO_PROCESS', 'INSPECT']
  return JOB_TYPE_ORDER.filter((type) => type !== 'AUDIO_PROCESS' || true)
}
