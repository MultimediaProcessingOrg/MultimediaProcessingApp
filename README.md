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
- Podman + Podman Compose

## Konfiguracja

1. Skopiuj `.env.example` do `.env`.
2. Ustaw `SECRET_KEY`, `POSTGRES_PASSWORD`, `INTERNAL_SHARED_TOKEN`.
3. Uruchom `podman compose up -d` w katalogu głównym projektu.
4. Utwórz konto: `podman compose exec backend python manage.py createsuperuser`.

## Struktura

- `backend/` - Django REST API
- `worker/` - Celery worker + FastAPI (FFmpeg)
- `frontend/` - React SPA
- `docs/` - Dokumentacja
- `scripts/` - Skrypty pomocnicze

## Interfejs webowy

Otwórz `http://localhost:3000`.

- `/login` - logowanie
- `/` - dashboard
- `/files` - pliki
- `/jobs` - zadania
- `/jobs/{id}` - szczegóły zadania
- `/upload` - przesyłanie plików
- `/history` - historia operacji

Wszystkie ścieżki poza `/login` wymagają zalogowania.

## API

Autoryzacja JWT: `POST /api/auth/token/` (username + password).

- `GET/POST /api/files/` - lista i upload plików źródłowych
- `GET/POST /api/jobs/` - lista i tworzenie zadań
- `POST /api/jobs/{id}/cancel/` - anulowanie zadania
- `POST /api/jobs/{id}/retry/` - ponowienie zadania
- `GET /api/jobs/{id}/download/` - pobranie wyniku
- `GET /api/history/` - historia operacji

### Przykładowy przepływ (curl)

```bash
TOKEN=$(curl -s -X POST http://localhost:8000/api/auth/token/ \
  -H 'Content-Type: application/json' \
  -d '{"username":"<USERNAME>","password":"<PASSWORD>"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["access"])')

curl -X POST http://localhost:8000/api/files/ \
  -H "Authorization: Bearer $TOKEN" \
  -F "file=@sample.mp4"

curl -X POST http://localhost:8000/api/jobs/ \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"source_file":"<ID>","type":"TRANSCODE","params":{"video_codec":"libx264","crf":23}}'

curl -X GET http://localhost:8000/api/jobs/<JOB_ID>/download/ \
  -H "Authorization: Bearer $TOKEN" --output output.mp4
```

## Testy

- Backend: `cd backend && python manage.py test core`
- Worker: `cd worker && pytest`
- Frontend: `cd frontend && npm test`

## Role użytkowników

- ADMIN - pełny dostęp
- USER - własne zasoby
