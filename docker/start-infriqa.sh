#!/bin/sh
set -eu

: "${DATABASE_URL:?DATABASE_URL must be configured in Infriqa}"

# The frontend and backend share one container in the root-Dockerfile fallback.
# Infriqa can override these at runtime with the public service URLs when needed.
export FLOWGRID_BACKEND_URL="${FLOWGRID_BACKEND_URL:-http://127.0.0.1:8000}"
export FLOWGRID_DASHBOARD_ORIGIN="${FLOWGRID_DASHBOARD_ORIGIN:-http://127.0.0.1:3000}"

cd /app/backend
python -m app.readiness --migrate
python -m uvicorn app.main:app \
  --host 127.0.0.1 \
  --port 8000 \
  --no-access-log &
backend_pid=$!

cleanup() {
  kill "$backend_pid" 2>/dev/null || true
  wait "$backend_pid" 2>/dev/null || true
}
trap cleanup INT TERM EXIT

# Wait briefly for the backend before starting Next.js. This keeps the public
# dashboard from serving while its API gateway target is still unavailable.
i=0
while [ "$i" -lt 60 ]; do
  if python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health/live', timeout=2).close()" 2>/dev/null; then
    break
  fi
  if ! kill -0 "$backend_pid" 2>/dev/null; then
    wait "$backend_pid"
    exit 1
  fi
  i=$((i + 1))
  sleep 1
done

if [ "$i" -ge 60 ]; then
  echo "backend did not become live within 60 seconds" >&2
  exit 1
fi

cd /app/frontend
exec node node_modules/next/dist/bin/next start --hostname 0.0.0.0 --port 3000
