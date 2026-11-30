#!/usr/bin/env bash
# One-off: copy the seed-load datasets from the host Postgres into the pinned
# stack's Postgres as template databases. load/run-pinned.sh clones one per run.
#   load/pinned-setup.sh
set -euo pipefail

COMPOSE=(docker compose -f "$(dirname "$0")/docker-compose.pinned.yml")
# The 1M dataset is only worth copying once seed-load has finished it.
MIN_FULL_EVENTS=900000

container_psql() {
  "${COMPOSE[@]}" exec -T db psql -U postgres -v ON_ERROR_STOP=1 -Atq "$@"
}

copy_dataset() {
  name=$1
  echo "Copying $name"
  # A template database cannot be dropped, so unmark it first.
  if [ "$(container_psql -c "SELECT 1 FROM pg_database WHERE datname = '$name'")" = 1 ]; then
    container_psql -c "ALTER DATABASE $name IS_TEMPLATE false"
    container_psql -c "DROP DATABASE $name"
  fi
  container_psql -c "CREATE DATABASE $name"
  pg_dump -Fc -d "$name" | "${COMPOSE[@]}" exec -T db pg_restore -U postgres -d "$name" --no-owner --no-acl
  # pg_restore does not bring planner statistics; without them plans are guesses.
  container_psql -d "$name" -c "CREATE EXTENSION IF NOT EXISTS pg_stat_statements" -c "ANALYZE"
  container_psql -c "ALTER DATABASE $name IS_TEMPLATE true"
}

"${COMPOSE[@]}" up -d --wait db redis

copy_dataset club_setup_tool_load

events=$(psql -d club_setup_tool_load_1m -Atc "SELECT count(*) FROM events" 2>/dev/null || echo 0)
if [ "$events" -ge "$MIN_FULL_EVENTS" ]; then
  copy_dataset club_setup_tool_load_1m
else
  echo "Skipping club_setup_tool_load_1m: $events events, not yet fully seeded"
fi
