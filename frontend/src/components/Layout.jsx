import { useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', end: true },
  { to: '/files', label: 'Pliki' },
  { to: '/jobs', label: 'Zadania' },
  { to: '/history', label: 'Historia' },
]

export default function Layout() {
  const { user, isAdmin, logout } = useAuth()
  const navigate = useNavigate()
  const [menuOpen, setMenuOpen] = useState(false)

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-surface-line bg-surface-raised/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3">
          <NavLink to="/" className="flex items-center gap-2 text-base font-semibold text-slate-100">
            <span aria-hidden="true">🎬</span>
            <span>Media Converter</span>
          </NavLink>

          <button
            type="button"
            className="btn-ghost ml-auto md:hidden"
            aria-expanded={menuOpen}
            aria-controls="main-navigation"
            aria-label="Menu nawigacji"
            onClick={() => setMenuOpen((open) => !open)}
          >
            ☰
          </button>

          <nav
            id="main-navigation"
            aria-label="Nawigacja główna"
            className={`${menuOpen ? 'flex' : 'hidden'} w-full flex-col gap-1 md:ml-6 md:flex md:w-auto md:flex-row md:items-center`}
          >
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMenuOpen(false)}
                className={({ isActive }) =>
                  `rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-accent/15 text-accent'
                      : 'text-slate-300 hover:bg-surface hover:text-slate-100'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-3 md:ml-4">
            <NavLink to="/upload" className="btn-primary hidden sm:inline-flex">
              + Wgraj plik
            </NavLink>
            <span className="text-sm text-slate-400">
              {user?.username ?? '—'}
              {isAdmin ? (
                <span className="ml-2 rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 text-xs text-accent">
                  admin
                </span>
              ) : null}
            </span>
            <button type="button" className="btn-secondary" onClick={handleLogout}>
              Wyloguj
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 py-6">
        <Outlet />
      </main>

      <footer className="mx-auto max-w-6xl px-4 py-6 text-xs text-slate-500">
        Media Converter — transkodowanie wideo/audio (Django API + kolejka Celery).
      </footer>
    </div>
  )
}
