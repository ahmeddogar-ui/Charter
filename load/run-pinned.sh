#!/usr/bin/env bash
# One measurement on the pinned stack (load/docker-compose.pinned.yml), from a
# fresh copy of the dataset, with Redis and Postgres counters reset first.
#   load/run-pinned.sh <workers> <cache on|off> <name> [k6 env, e.g. RATE=40 DURATION=1m]
#   DATASET=club_setup_tool_load_1m load/run-pinned.sh 4 on w4-rate40 RATE=40
#   SCRIPT=read-heavy.js load/run-pinned.sh 4 off cache-off RATE=100
#   APP_IMAGE=club-offset-app load/run-pinned.sh 4 on old-paging RATE=40
# Writes load/results/pinned/<name>.txt.
set -eu

if [ $# -lt 3 ] || { [ "$2" != on ] && [ "$2" != off ]; }; then
  echo "usage: $0 <workers> <cache on|off> <name> [k6 env...]" >&2
  exit 2
fi
workers=$1 cache=$2 name=$3
shift 3

LOAD_DIR=$(cd "$(dirname "$0")" && pwd)
COMPOSE=(docker compose -f "$LOAD_DIR/docker-compose.pinned.yml")
DATASET=${DATASET:-club_setup_tool_load}
SCRIPT=${SCRIPT:-club-traffic.js}
RUN_DB=club_setup_tool_load_run
HEALTH_TIMEOUT_SECONDS=60
RESULT="$LOAD_DIR/results/pinned/$name.txt"
mkdir -p "$(dirname "$RESULT")"

k6_env=() duration=2m
for setting in "$@"; do
  k6_env+=(-e "$setting")
  case $setting in DURATION=*) duration=${setting#DURATION=} ;; esac
done
# k6 durations such as 90s, 2m or 1h.
case $duration in
  *s) seconds=${duration%s} ;;
  *m) seconds=$((${duration%m} * 60)) ;;
  *h) seconds=$((${duration%h} * 3600)) ;;
  *) echo "unsupported DURATION $duration: use a number with s, m or h" >&2; exit 2 ;;
esac

db_psql() { "${COMPOSE[@]}" exec -T db psql -U postgres -v ON_ERROR_STOP=1 -Atq "$@"; }
redis_cli() { "${COMPOSE[@]}" exec -T redis redis-cli "$@"; }

"${COMPOSE[@]}" stop app
db_psql -c "DROP DATABASE IF EXISTS $RUN_DB WITH (FORCE)" -c "CREATE DATABASE $RUN_DB TEMPLATE $DATASET"
redis_cli FLUSHALL >/dev/null
redis_cli CONFIG RESETSTAT >/dev/null

redis_url=""
[ "$cache" = on ] && redis_url=redis://redis:6379/0
WEB_CONCURRENCY=$workers REDIS_URL=$redis_url "${COMPOSE[@]}" up -d --no-deps --force-recreate app
waited=0
until curl -sf http://localhost:8001/health >/dev/null; do
  if [ $waited -ge $HEALTH_TIMEOUT_SECONDS ]; then
    echo "app not healthy after ${HEALTH_TIMEOUT_SECONDS}s: see ${COMPOSE[*]} logs app" >&2
    exit 1
  fi
  sleep 1
  waited=$((waited + 1))
done
sleep 3
# Reset after startup, so migrations and pool warm-up are not counted.
db_psql -d "$RUN_DB" -c "SELECT pg_stat_statements_reset()" >/dev/null

stats_file=$(mktemp)
(
  sleep $((seconds / 2))
  docker ps -q --filter label=com.docker.compose.project=club-pinned |
    xargs docker stats --no-stream --format 'table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}' >"$stats_file"
) &

k6_status=0
# The guarded expansion: bash 3.2 (macOS) calls an empty array unbound.
"${COMPOSE[@]}" run --rm --no-deps ${k6_env[@]+"${k6_env[@]}"} k6 run -q "/load/$SCRIPT" >"$RESULT" || k6_status=$?
wait

queries=$(db_psql -d "$RUN_DB" -c "
  SELECT coalesce(sum(calls), 0) FROM pg_stat_statements
  WHERE dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
    AND query NOT LIKE '%pg_stat_statements%'
    -- Real queries only: not BEGIN/COMMIT/ROLLBACK or the pool's SELECT 1 ping.
    AND query ~* '^\\s*(select|insert|update|delete|with)'
    AND query !~* '^\\s*select \\\$1\\s*$'")
{
  echo
  echo "== run: workers=$workers cache=$cache dataset=$DATASET script=$SCRIPT image=${APP_IMAGE:-club-pinned-app} k6=$* (k6 exit $k6_status)"
  echo "== redis"
  redis_cli INFO stats | tr -d '\r' | grep -E '^keyspace_(hits|misses):'
  echo "== postgres"
  echo "queries: $queries"
  awk -v q="$queries" -v s="$seconds" 'BEGIN { printf "queries/s: %.1f\n", q / s }'
  echo "== docker stats at ${seconds}s / 2 (CPU % of one vCPU: k6's ceiling is 200%)"
  cat "$stats_file"
} >>"$RESULT"
rm "$stats_file"
echo "Wrote $RESULT"
