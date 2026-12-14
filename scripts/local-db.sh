#!/usr/bin/env bash
# Manage the project-local PostgreSQL cluster used for development.
# Keeps day-to-day work off the Neon free tier; Neon is for staging/production.
#
#   ./scripts/local-db.sh start|stop|status|reset
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DATA="$ROOT/.devdb/data"
LOG="$ROOT/.devdb/postgres.log"
PORT="${PGPORT:-5433}"
DBNAME="${PGDATABASE:-jamcas_boutique}"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"

if [ -z "${PGBIN:-}" ]; then
  echo "PostgreSQL server binaries not found (looked in /usr/lib/postgresql/*/bin)." >&2
  exit 1
fi

start() {
  if [ ! -f "$DATA/PG_VERSION" ]; then
    mkdir -p "$ROOT/.devdb"
    "$PGBIN/initdb" -D "$DATA" -U "$(whoami)" --auth=trust >/dev/null
  fi
  "$PGBIN/pg_ctl" -D "$DATA" -l "$LOG" -o "-p $PORT -k /tmp" start >/dev/null 2>&1 || true
  sleep 1
  "$PGBIN/createdb" -h localhost -p "$PORT" -U "$(whoami)" "$DBNAME" 2>/dev/null || true
  echo "Local Postgres running on port $PORT (database: $DBNAME)"
  echo "DATABASE_URL=postgresql://$(whoami)@localhost:$PORT/$DBNAME"
}

stop() {
  "$PGBIN/pg_ctl" -D "$DATA" stop >/dev/null 2>&1 || true
  echo "Local Postgres stopped"
}

status() {
  "$PGBIN/pg_ctl" -D "$DATA" status 2>&1 || true
}

reset() {
  stop
  rm -rf "$ROOT/.devdb"
  start
}

case "${1:-start}" in
  start) start ;;
  stop) stop ;;
  status) status ;;
  reset) reset ;;
  *) echo "Usage: $0 start|stop|status|reset" >&2; exit 1 ;;
esac
