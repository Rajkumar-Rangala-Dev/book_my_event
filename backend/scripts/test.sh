#!/usr/bin/env bash
# Run the backend test suite in Docker against a throwaway local Postgres, on the same Python as production.
# Never touches backend/.env or the live database: .env is masked and DATABASE_URL points at the test container.
#
# Usage (from anywhere):  backend/scripts/test.sh [test labels...]    e.g. backend/scripts/test.sh apps.accounts
set -euo pipefail
cd "$(dirname "$0")/.."
NET=prazio-test
docker network inspect "$NET" >/dev/null 2>&1 || docker network create "$NET" >/dev/null
if ! docker ps --format '{{.Names}}' | grep -q '^prazio-test-db$'; then
  docker rm -f prazio-test-db >/dev/null 2>&1 || true
  docker run -d --name prazio-test-db --network "$NET" -e POSTGRES_USER=test -e POSTGRES_PASSWORD=test -e POSTGRES_DB=test \
    postgres:16-alpine >/dev/null
  until docker exec prazio-test-db pg_isready -U test >/dev/null 2>&1; do sleep 1; done
fi
docker build -q -t prazio-api-test -f Dockerfile . >/dev/null
docker run --rm --network "$NET" \
  -v "$PWD":/app -v /dev/null:/app/.env:ro -w /app \
  -e SECRET_KEY=test-only-not-secret -e DEBUG=False -e SECURE_SSL_REDIRECT=False -e DATABASE_URL=postgres://test:test@prazio-test-db:5432/test \
  -e CACHE_BACKEND=locmem -e CELERY_TASK_ALWAYS_EAGER=True \
  prazio-api-test python manage.py test "${@:-apps}" --noinput -v 1
