import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import api, { getAccessToken, getStoredUser, normalizeApiError, userFromToken } from '../api/client'
import { useToast } from '../components/Toast'
import Spinner from '../components/Spinner'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const toast = useToast()
  const [user, setUser] = useState(() => resolveInitialUser())
  const [initializing, setInitializing] = useState(() => Boolean(getAccessToken()))

  useEffect(() => {
    const unregister = api.registerUnauthorizedHandler(() => {
      setUser(null)
      toast.warning('Sesja wygasła — zaloguj się ponownie.')
    })
    return unregister
  }, [toast])

  useEffect(() => {
    if (!getAccessToken()) return undefined
    let cancelled = false
    api
      .verify()
      .then(() => {
        if (!cancelled) setUser((current) => current ?? userFromToken(getAccessToken()) ?? getStoredUser())
      })
      .catch((error) => {
        if (cancelled) return
        const status = error?.response?.status
        if (status === 401) {
          setUser(null)
        } else {
          toast.error(normalizeApiError(error).message)
        }
      })
      .finally(() => {
        if (!cancelled) setInitializing(false)
      })
    return () => {
      cancelled = true
    }
  }, [toast])

  const login = useCallback(async (username, password) => {
    const data = await api.login(username, password)
    const claims = userFromToken(data.access)
    const profile = {
      id: data.user_id ?? claims?.id ?? null,
      username: data.username ?? claims?.username ?? username,
      role: data.role ?? claims?.role ?? null,
    }
    setUser(profile)
    return profile
  }, [])

  const logout = useCallback(() => {
    api.logout()
    setUser(null)
  }, [])

  const value = useMemo(
    () => ({
      user,
      role: user?.role ?? null,
      isAdmin: Boolean(user && (user.role === 'ADMIN' || user.isStaff || user.is_superuser)),
      isAuthenticated: Boolean(user),
      initializing,
      login,
      logout,
    }),
    [user, initializing, login, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

function resolveInitialUser() {
  const token = getAccessToken()
  if (!token) return null
  return userFromToken(token) ?? getStoredUser()
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth musi być użyty wewnątrz AuthProvider')
  return context
}

export function RequireAuth({ children }) {
  const { isAuthenticated, initializing } = useAuth()
  const location = useLocation()

  if (initializing) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2">
        <Spinner />
        <span className="text-sm text-slate-400">Sprawdzanie sesji…</span>
      </div>
    )
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  return children
}

export function RequireAnonymous({ children }) {
  const { isAuthenticated, initializing } = useAuth()
  if (initializing) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2">
        <Spinner />
        <span className="text-sm text-slate-400">Ładowanie…</span>
      </div>
    )
  }
  if (isAuthenticated) return <Navigate to="/" replace />
  return children
}
