import { useCallback, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { normalizeApiError } from '../api/client'
import { useToast } from '../components/Toast'

export default function LoginPage() {
  const { login } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const location = useLocation()

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState(null)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = useCallback(
    async (event) => {
      event.preventDefault()
      setErrors({})
      setFormError(null)

      if (!username.trim() || !password) {
        setErrors({
          ...(username.trim() ? {} : { username: ['Podaj nazwę użytkownika.'] }),
          ...(password ? {} : { password: ['Podaj hasło.'] }),
        })
        return
      }

      setSubmitting(true)
      try {
        const profile = await login(username.trim(), password)
        toast.success(`Zalogowano jako ${profile.username}.`)
        const from = location.state?.from?.pathname || '/'
        navigate(from, { replace: true })
      } catch (error) {
        const normalized = normalizeApiError(error)
        const fieldErrors = normalized.fieldErrors ?? {}
        const mapped = {}
        if (fieldErrors.non_field_errors) mapped.form = fieldErrors.non_field_errors
        if (fieldErrors.username) mapped.username = fieldErrors.username
        if (fieldErrors.password) mapped.password = fieldErrors.password
        setErrors(mapped)
        setFormError(normalized.status === 401 ? 'Nieprawidłowy login lub hasło.' : normalized.message)
      } finally {
        setSubmitting(false)
      }
    },
    [location, login, navigate, toast, username, password],
  )

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="card w-full max-w-md">
        <h1 className="mb-1 text-xl font-semibold text-slate-100">Logowanie</h1>
        <p className="mb-5 text-sm text-slate-400">Zaloguj się, aby zarządzać plikami i zadaniami.</p>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label className="field-label" htmlFor="login-username">
              Nazwa użytkownika
            </label>
            <input
              id="login-username"
              name="username"
              type="text"
              autoComplete="username"
              className="field-input"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              aria-invalid={Boolean(errors.username)}
              aria-describedby={errors.username ? 'login-username-error' : undefined}
              required
            />
            {errors.username ? (
              <p id="login-username-error" className="field-error">
                {errors.username.join(' ')}
              </p>
            ) : null}
          </div>

          <div>
            <label className="field-label" htmlFor="login-password">
              Hasło
            </label>
            <input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              className="field-input"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={Boolean(errors.password)}
              aria-describedby={errors.password ? 'login-password-error' : undefined}
              required
            />
            {errors.password ? (
              <p id="login-password-error" className="field-error">
                {errors.password.join(' ')}
              </p>
            ) : null}
          </div>

          {formError ? (
            <p className="field-error" role="alert" data-testid="login-error">
              {formError}
            </p>
          ) : null}

          <button type="submit" className="btn-primary w-full" disabled={submitting}>
            {submitting ? 'Logowanie…' : 'Zaloguj się'}
          </button>
        </form>
      </div>
    </div>
  )
}
