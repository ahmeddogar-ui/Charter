#!/usr/bin/env bash
# The highest arrival rate a worker count sustains: p95 under P95_TARGET_MS,
# no failed requests and no dropped iterations (k6 drops one when no VU is
# free to start it: the app has fallen behind the offered load). Tries the
# rates in order and stops at the first that fails.
#   load/find-capacity.sh <workers> <name prefix> <rate> [rate...]
#   load/find-capacity.sh 2 cap-w2-a 60 80 100 120
set -eu

P95_TARGET_MS=100
DURATION=1m
workers=$1 prefix=$2
shift 2
LOAD_DIR=$(cd "$(dirname "$0")" && pwd)

# k6 prints durations as 950µs, 12.5ms or 1.2s.
to_ms() {
  case $1 in
    *µs) awk -v v="${1%µs}" 'BEGIN { print v / 1000 }' ;;
    *ms) echo "${1%ms}" ;;
    *s) awk -v v="${1%s}" 'BEGIN { print v * 1000 }' ;;
  esac
}

for rate in "$@"; do
  name=$prefix-r$rate
  "$LOAD_DIR/run-pinned.sh" "$workers" on "$name" "RATE=$rate" "DURATION=$DURATION" >/dev/null
  result=$LOAD_DIR/results/pinned/$name.txt
  p95=$(to_ms "$(grep -m1 'http_req_duration\.\.' "$result" | sed -E 's/.*p\(95\)=([^ ]+).*/\1/')")
  failed=$(grep -m1 'http_req_failed\.\.' "$result" | awk '{ print $2 }')
  dropped=$(grep -m1 'dropped_iterations' "$result" | awk '{ print $2 }' || true)
  req_per_s=$(grep -m1 'http_reqs\.\.' "$result" | awk '{ print $3 }')
  echo "workers=$workers rate=$rate req/s=$req_per_s p95=${p95}ms failed=$failed dropped=${dropped:-0}"
  if awk -v p="$p95" -v t=$P95_TARGET_MS 'BEGIN { exit !(p >= t) }' ||
    [ "$failed" != "0.00%" ] || [ -n "$dropped" ]; then
    echo "workers=$workers: rate $rate not sustained"
    exit 0
  fi
done
echo "workers=$workers: every rate sustained; try higher"
