#!/bin/sh
# Container start: migrate, run the finance deploy gate, then serve.
#
# If either step fails the container exits before gunicorn starts, the platform
# healthcheck (/api/health/) never passes, and Railway keeps the previous
# deployment live. A migration that already ran stays applied, so take a
# database backup before deploying a migration (README "Deploy").
#
# One replica at this scale. With several, set RUN_MIGRATIONS=0 on all but one
# so two containers never migrate the same schema at once. That also skips the
# finance gate there: it checks the shared database, so the one replica that
# migrates checks it for all.
set -eu

if [ "${RUN_MIGRATIONS:-1}" = "1" ]; then
  # No statement limit for migrate: a data migration may legitimately run long.
  DB_STATEMENT_TIMEOUT_MS=0 python manage.py migrate --noinput
  # FeeRecord -> finance move: exits 1 while any record still blocks (docs/finance.md).
  python manage.py fee_records_report --check
fi

# WEB_CONCURRENCY workers x WEB_THREADS threads (default 3 x 4 = 12 requests at
# once, and up to 12 database connections). Threads, not sync workers: each
# sign-in spends ~1s of CPU hashing the password, and with sync workers three
# junk sign-ins stalled every other request (public pages went from ~5ms to
# ~450ms, measured 2026-12-18); the hash releases the GIL, so other threads keep
# serving. Size WEB_CONCURRENCY to the plan's vCPUs.
# Under threads, --timeout only restarts a worker whose main loop hangs; it does
# NOT stop a slow request. Requests are bounded in the database instead
# (statement_timeout / lock_timeout, config/settings.py).
# --keep-alive 75: idle connections from the platform proxy are kept longer than
# its pool, so it never reuses one gunicorn just closed (an intermittent 502).
# --no-control-socket: the image user has no home directory for gunicorn's
# runtime control socket, and nothing here uses it.
exec gunicorn config.wsgi:application \
  --bind "0.0.0.0:${PORT:-8000}" \
  --workers "${WEB_CONCURRENCY:-3}" \
  --worker-class gthread \
  --threads "${WEB_THREADS:-4}" \
  --timeout 30 \
  --keep-alive 75 \
  --graceful-timeout 20 \
  --access-logfile - \
  --no-control-socket
