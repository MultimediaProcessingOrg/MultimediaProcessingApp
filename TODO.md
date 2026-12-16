# TODO - znalezione problemy (nie poprawione)

## Backend

- `backend/core/views.py`: endpoint `download` nie sprawdza, czy plik wyniku istnieje na dysku - brak pliku da wyjatek 500 zamiast kontrolowanego bledu.
- `backend/core/tasks.py`: `_poll_until_done` to petla while z `time.sleep` w watku Celery - przy duzej liczbie zadan obciaza worker (polling blokujacy zamiast `self.retry`).
- `backend/core/tasks.py`: `_mark_revoked` ustawia `finished_at` w `update_fields`, ale status REVOKED nie zapisuje `stage` - UI moze pokazac niekompletny stan.
- `backend/core/services.py`: `validate_upload_size` odrzuca rozmiar 0 bajtow (pliki puste) bez komunikatu przyczyny.
- `backend/backend/settings.py`: brak `SECURE_*` ustawien dla produkcji (SECURE_SSL_REDIRECT, SESSION_COOKIE_SECURE) - tylko dev.
- `backend/core/models.py`: `Job.params` (JSONField) nie ma walidacji po stronie bazy - cala walidacja w serializers/validators.

## Worker (FastAPI / FFmpeg)

- `worker/app/security.py`: `verify_token` gdy `INTERNAL_SHARED_TOKEN` jest pusty zwraca `bool(token)` - kazdy niepusty token przejdzie (konfiguracja krytyczna).
- `worker/app/jobs.py`: rejestr zadan jest in-memory - restart kontenera gubi zadania STARTED/PROGRESS; backend przy pollingu dostanie 404 i oznaczy Job jako FAILURE.
- `worker/app/jobs.py`: `_prune` usuwa rekordy po przekroczeniu MAX_RECORDS - backend odpytujacy status starego joba dostanie 404.
- `worker/app/ffmpeg.py`: budowa argumentow FFmpeg laczy parametry z whitelisty - brak sanity-check, czy sciezka zrodla istnieje przed odpaleniem procesu.

## Celery / infrastruktura

- `compose.yaml`: uslugi `worker` i `fastapi` budowane z dwoch obrazow (backend i worker) - ten sam kod `backend/core/tasks.py` po stronie Celery; ryzyko rozjazdu zaleznosci przy aktualizacji requirements.
- `compose.yaml`: jedna kolejka Celery "media" - dlugie transkodowanie blokuje krotkie inspekcje (brak kolejki priorytetowej).
- `worker/Dockerfile`: obraz bez `curl` - healthcheck `fastapi` w `compose.yaml` uzycie `curl` moze padnac jesli curl nie jest w obrazie (w obrazie workera nie ma curl - fastapi build context ./worker).

## Frontend

- `frontend/src/api/client.js`: `downloadUrl` nie przesyla naglowka Authorization - pobieranie przez `<a href>` nie przejdzie autoryzacji JWT.
- `frontend/src/hooks/useJobsPolling.js`: brak gornego limitu czestotliwosci przy wielu aktywnych jobach - ryzyko floodu API przy 100+ zadan.
- `frontend/src/components/OutputPreview.jsx`: podglad video `preload="metadata"` dla duzych plikow moze generowac wolne ladowanie (brak lazy).
