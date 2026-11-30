#!/usr/bin/env bash
# A fresh demo database for the trailer: seed-demo, then its history spread
# over the past three weeks so the activity log and waiting times look like a
# real term (the services stamp every event "now").
#   demo/trailer/prepare-db.sh
# Then serve the app on it:
#   DATABASE_URL=postgresql://localhost:5432/club_setup_tool_trailer uv run uvicorn app.main:app --port 8010
set -euo pipefail

DATABASE=club_setup_tool_trailer
HISTORY_DAYS=21
REPO_DIR=$(cd "$(dirname "$0")/../.." && pwd)
export DATABASE_URL=postgresql://localhost:5432/$DATABASE

dropdb --if-exists --force "$DATABASE"
createdb "$DATABASE"
cd "$REPO_DIR"
uv run alembic upgrade head
uv run python -m app.cli seed-demo

# Events are append-only for the app (a trigger rejects updates); this
# one-off rewrite of demo data turns the trigger off for its transaction.
# Order is kept: the newest event stays newest.
psql -v ON_ERROR_STOP=1 -q -d "$DATABASE" <<SQL
BEGIN;
ALTER TABLE events DISABLE TRIGGER events_append_only;
UPDATE events
SET created_at = now() - interval '$HISTORY_DAYS days' * ranked.age
FROM (
  SELECT id, (row_number() OVER (ORDER BY id DESC) - 1)::float / count(*) OVER () AS age
  FROM events
) AS ranked
WHERE events.id = ranked.id;
ALTER TABLE events ENABLE TRIGGER events_append_only;
UPDATE requests
SET created_at = first_event, updated_at = last_event
FROM (
  SELECT request_id, min(created_at) AS first_event, max(created_at) AS last_event
  FROM events WHERE request_id IS NOT NULL GROUP BY request_id
) AS times
WHERE requests.id = times.request_id;
-- Each approval at its approval event's new time, nth to nth per request.
UPDATE request_approvals
SET approved_at = approval_events.created_at
FROM (
  SELECT id, row_number() OVER (PARTITION BY request_id ORDER BY approved_at, id) AS n
  FROM request_approvals
) AS ordered,
(
  SELECT request_id, created_at,
    row_number() OVER (PARTITION BY request_id ORDER BY created_at, id) AS n
  FROM events
  WHERE event_type IN ('request_step_approved', 'request_approved')
) AS approval_events
WHERE request_approvals.id = ordered.id
  AND approval_events.request_id = request_approvals.request_id
  AND approval_events.n = ordered.n;
COMMIT;
SQL
echo "Ready: $DATABASE_URL"
