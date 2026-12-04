# Media Converter

Aplikacja webowa do transkodowania plików multimedialnych (wideo/audio).

## Stack

- Backend: Django 5 + DRF (REST API)
- Frontend: React 18 + Vite 5 + Tailwind
- Kolejka zadań: Celery + Redis
- DB: PostgreSQL 16
- Obliczenia: FastAPI + FFmpeg

## Wymagania

- Python 3.11+
- Node 18+
- Docker + Docker Compose

## Konfiguracja

1. Skopiuj `.env.example` do `.env`.
2. Ustaw `SECRET_KEY`, `POSTGRES_PASSWORD`, `INTERNAL_SHARED_TOKEN`.
3. Uruchom `docker compose up`.

## Struktura

- `backend/` - Django REST API
- `worker/` - Celery worker + FastAPI (FFmpeg)
- `frontend/` - React SPA
- `docs/` - Dokumentacja
- `scripts/` - Skrypty pomocnicze

## API

Autoryzacja JWT: `POST /api/auth/token/` (username + password).

- `GET/POST /api/files/` - lista i upload plików źródłowych
- `GET/POST /api/jobs/` - lista i tworzenie zadań
- `POST /api/jobs/{id}/cancel/` - anulowanie zadania
- `POST /api/jobs/{id}/retry/` - ponowienie zadania
- `GET /api/jobs/{id}/download/` - pobranie wyniku
- `GET /api/history/` - historia operacji

## Role użytkowników

- ADMIN - pełny dostęp
- USER - własne zasoby
