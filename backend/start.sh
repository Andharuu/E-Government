#!/bin/sh
set -e

echo "[entrypoint] Running database migrations..."
python scripts/run_migrations.py

echo "[entrypoint] Starting Uvicorn server on port ${PORT:-8000}..."
exec uvicorn main:app --host 0.0.0.0 --port "${PORT:-8000}" --proxy-headers --forwarded-allow-ips="*"
