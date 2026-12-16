import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  JOB_TYPE_LABELS,
  JOB_TYPE_ORDER,
  buildParams,
  getDefaultParams,
  getParamSchema,
  validateParams,
} from '../config/jobTypes'
import api, { flattenFieldErrors, normalizeApiError } from '../api/client'
import { useToast } from './Toast'

export default function JobForm({
  sourceFile,
  initialType = 'TRANSCODE',
  onCreated = null,
  availableTypes = JOB_TYPE_ORDER,
  submitLabel = 'Utwórz zadanie',
  compact = false,
}) {
  const toast = useToast()
  const [jobType, setJobType] = useState(initialType)
  const [values, setValues] = useState(() => getDefaultParams(initialType))
  const [fieldErrors, setFieldErrors] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const [apiError, setApiError] = useState(null)

  const schema = useMemo(() => getParamSchema(jobType), [jobType])

  useEffect(() => {
    setValues(getDefaultParams(jobType))
    setFieldErrors({})
    setApiError(null)
  }, [jobType])

  const handleChange = useCallback((name, value) => {
    setValues((current) => ({ ...current, [name]: value }))
    setFieldErrors((current) => {
      if (!current[name]) return current
      const next = { ...current }
      delete next[name]
      return next
    })
  }, [])

  const handleSubmit = useCallback(
    async (event) => {
      event.preventDefault()
      if (!sourceFile) {
        setApiError('Wybierz plik źródłowy.')
        return
      }

      const clientErrors = validateParams(jobType, values)
      if (Object.keys(clientErrors).length > 0) {
        setFieldErrors(clientErrors)
        setApiError('Popraw wartości w formularzu.')
        return
      }

      setSubmitting(true)
      setApiError(null)
      setFieldErrors({})
      try {
        const job = await api.createJob({
          source_file: sourceFile,
          type: jobType,
          params: buildParams(jobType, values),
        })
        toast.success(`Zadanie ${job.type} zostało utworzone.`)
        onCreated?.(job)
      } catch (error) {
        const normalized = normalizeApiError(error)
        const paramsErrors = normalized.fieldErrors.params
        const hasNestedParams = Boolean(paramsErrors) && !Array.isArray(paramsErrors)

        const mapped = {}
        if (hasNestedParams) {
          for (const [param, messages] of Object.entries(paramsErrors)) {
            mapped[param] = Array.isArray(messages) ? messages : [String(messages)]
          }
        }
        for (const [key, value] of Object.entries(normalized.fieldErrors)) {
          if (key === 'params') continue
          mapped[key] = Array.isArray(value) ? value : [String(value)]
        }

        setApiError(
          hasNestedParams
            ? 'Popraw wartości parametrów zadania.'
            : normalized.message ?? flattenFieldErrors(normalized.fieldErrors)[0],
        )
        setFieldErrors(mapped)
      } finally {
        setSubmitting(false)
      }
    },
    [jobType, onCreated, sourceFile, toast, values],
  )

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      <div>
        <label className="field-label" htmlFor={`jobform-${sourceFile ?? 'new'}-type`}>
          Typ operacji
        </label>
        <select
          id={`jobform-${sourceFile ?? 'new'}-type`}
          name="type"
          className="field-input"
          value={jobType}
          onChange={(event) => setJobType(event.target.value)}
          data-testid="job-type"
        >
          {availableTypes.map((type) => (
            <option key={type} value={type}>
              {JOB_TYPE_LABELS[type] ?? type}
            </option>
          ))}
        </select>
      </div>

      {schema.length === 0 ? (
        <p className="text-sm text-slate-400">Ten typ zadania nie wymaga parametrów.</p>
      ) : (
        <fieldset className={compact ? 'grid gap-3' : 'grid gap-3 sm:grid-cols-2'}>
          <legend className="sr-only">Parametry zadania</legend>
          {schema.map((field) => (
            <JobParamField
              key={field.name}
              field={field}
              value={values[field.name] ?? ''}
              error={fieldErrors[field.name] ?? fieldErrors[`params.${field.name}`] ?? null}
              onChange={handleChange}
            />
          ))}
        </fieldset>
      )}

      {apiError ? (
        <p className="field-error" role="alert" data-testid="jobform-error">
          {apiError}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" className="btn-primary" disabled={submitting || !sourceFile}>
          {submitting ? 'Tworzenie…' : submitLabel}
        </button>
      </div>
    </form>
  )
}

function JobParamField({ field, value, error, onChange }) {
  const id = `jobparam-${field.name}`
  const describedBy = error ? `${id}-error` : undefined
  const errorText = error ? error.join(' ') : null

  if (field.type === 'checkbox') {
    return (
      <div className="flex items-center gap-2">
        <input
          id={id}
          name={field.name}
          type="checkbox"
          className="h-4 w-4 rounded border-surface-line bg-surface text-accent"
          checked={Boolean(value)}
          onChange={(event) => onChange(field.name, event.target.checked)}
          aria-describedby={describedBy}
        />
        <label htmlFor={id} className="text-sm text-slate-300">
          {field.label}
        </label>
        {errorText ? (
          <span id={`${id}-error`} className="field-error">
            {errorText}
          </span>
        ) : null}
      </div>
    )
  }

  if (field.type === 'select') {
    return (
      <div>
        <label className="field-label" htmlFor={id}>
          {field.label}
        </label>
        <select
          id={id}
          name={field.name}
          className="field-input"
          value={value ?? ''}
          onChange={(event) => onChange(field.name, event.target.value)}
          aria-describedby={describedBy}
        >
          <option value="">—</option>
          {field.options.map((option) => (
            <option key={String(option)} value={String(option)}>
              {String(option)}
            </option>
          ))}
        </select>
        {errorText ? (
          <p id={`${id}-error`} className="field-error">
            {errorText}
          </p>
        ) : null}
      </div>
    )
  }

  return (
    <div>
      <label className="field-label" htmlFor={id}>
        {field.label}
        {field.optional ? <span className="ml-1 text-xs text-slate-500">(opcjonalne)</span> : null}
      </label>
      <input
        id={id}
        name={field.name}
        type="number"
        className="field-input"
        value={value ?? ''}
        min={field.min}
        max={field.max}
        step={field.step}
        onChange={(event) => onChange(field.name, event.target.value)}
        aria-describedby={describedBy}
        inputMode="decimal"
      />
      {errorText ? (
        <p id={`${id}-error`} className="field-error">
          {errorText}
        </p>
      ) : null}
    </div>
  )
}
