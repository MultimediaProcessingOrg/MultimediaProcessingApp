import { Link } from 'react-router-dom'
import EmptyState from '../components/EmptyState'

export default function NotFoundPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-16">
      <EmptyState
        icon="🧭"
        title="Nie znaleziono strony"
        description="Adres nie istnieje lub został przeniesiony."
        action={
          <Link to="/" className="btn-primary">
            Wróć do pulpitu
          </Link>
        }
      />
    </div>
  )
}
