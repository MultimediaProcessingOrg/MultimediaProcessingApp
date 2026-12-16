#!/bin/sh
set -e

if [ "${RUN_MIGRATIONS:-1}" = "1" ]; then
    python manage.py migrate --noinput
fi

if [ -n "$DJANGO_SUPERUSER_USERNAME" ] && [ -n "$DJANGO_SUPERUSER_PASSWORD" ]; then
    python manage.py ensure_superuser
fi

if [ "${COLLECTSTATIC:-1}" = "1" ]; then
    python manage.py collectstatic --noinput || true
fi

exec "$@"
