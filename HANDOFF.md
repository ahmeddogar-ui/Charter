# Handoff: v3 round (privacy, rename, cache, load test, demo)

## State

- Branch: `v3-cache-load-demo`, from `main` (`bb78788`). Not merged, not pushed.
- Latest commit before this handoff: `ac0e058`. The working tree was clean
  apart from this file, which is committed on its own.
- Plan: `docs/superpowers/plans/2026-11-27-v3-cache-load-demo.md` (written
  before the switch to per-day schedules and seed-load; the commits supersede
  it where they differ).
- Last full check run (once, at the end): backend 416 passed, 96.88% coverage
  (gate 90%); frontend 147 passed; e2e 1 passed; lint 0 errors after
  formatting 3 files the rename touched (the 8 lint warnings are older).

## Done and verified

1. **Draft privacy:** the activity log hides events of drafting clubs and
   draft requests until they are submitted (`services/activity.py`; test in
   `tests/test_draft_privacy.py`).
2. **Rename** to "Club Operations Platform": UI title, page titles, landing,
   sign in and sign up, 404, README title, ARCHITECTURE.md, `pyproject.toml`,
   `frontend/package.json`, `render.yaml` service name. Database names and the
   repo are unchanged.
3. **Room schedule + Redis cache:** `GET /api/rooms/{room_id}/bookings?day=`
   returns the taken slots (start and end only) for one campus day
   (America/Toronto). The booking form shows them for the chosen room and date.
   Cache-aside, key `room-schedule:{room}:{day}`, 60 s TTL. Redis is optional
   (`REDIS_URL`); a Redis error counts as a miss. Redis is in
   docker-compose.yml, and `REDIS_URL` is documented in the README env table
   and `.env.example`. Tests: `tests/test_room_schedule.py` (fakeredis).
4. **Deadlock fix found by the load test:** `LimitApiConcurrency` in
   `app/main.py` (test: `tests/test_api_concurrency_limit.py`).
5. **seed-load:** `app/seed_load.py` and `python -m app.cli seed-load`
   (tests: `tests/test_seed_load.py`).
6. **k6 script:** `load/club-traffic.js`; raw summaries in `load/results/`.

## Not done, or broken

- **Item 5, README as a product page:** not started. The README still has
  the old layout (only the title is renamed). It also lacks the load-test
  table, and seed-load and the k6 commands aren't documented there yet.
- **Item 6, demo video:** `demo/record-demo.mjs` exists but fails, and there
  is no `docs/demo.webm`. Last error, at the second step (`fileBooking`):
  `TimeoutError: locator.click` on `getByRole("radio", { name: /Room booking/ })`:
  `<span class="block font-medium ...">Room booking</span> intercepts pointer events`.
  The radio input is covered by its label. The untested next step is to click
  `getByText("Room booking", { exact: true })`, now that the script waits for
  the "New request" heading first. (Clicking the text before that wait was
  ambiguous, because the club's Requests table also contains "Room booking".)
  The script expects a freshly seeded `seed-demo` database each run, because
  it creates requests.
- **Docs:** ARCHITECTURE.md covers the cache, the per-day keys and the
  deadlock fix, but has no rows yet for `seed_load.py` or the load test.
- **Process:** the final `requesting-code-review` pass on the branch diff was
  not run.

## Load-test numbers so far

Setup: Apple M5 (10 cores, 16 GB), macOS 26.7.3. Postgres 17.11 (Homebrew;
CI and production use 16), Redis 8.12.0, k6 2.4.0 and the app all on the same
machine. Python 3.13.15, one uvicorn process started like the Dockerfile
(`uvicorn app.main:app`, no `--reload`, 1 worker).

Dataset (seed-load, about 103 MB): 3,000 users, 1,000 clubs (every status),
20 rooms, 50,000 bookings (Sept 2025 to Aug 2027), 10,000 funding requests,
25,093 line items, 46,024 approvals, 229,217 events. Each run started from a
fresh copy (`createdb -T club_setup_tool_load club_setup_tool_load_run`),
with Redis flushed and its stats reset.

Traffic: `load/club-traffic.js`, 2 minutes, think time 0.5–1.5 s. Mix:
availability checks 50% (rooms, then two room-day schedules), admin review
20%, lead browsing 12%, finance queue 8%, booking create+submit 6%, admin
approvals 4%. 409s (a booking clash, or an approval someone else made first)
count as expected, not errors. Each configuration ran once, so run-to-run
variance isn't measured.

| VUs | Cache | req/s | p50 | p95 | Errors | Schedule p50 / p95 | Hit rate | Writes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 100 | off | 346.1 | 2.20 ms | 31.74 ms | 0% (0 / 42,069) | 1.93 / 4.31 ms | n/a | 2,327 |
| 100 | on | 342.9 | 2.21 ms | 33.71 ms | 0% (0 / 41,660) | 1.74 / 4.63 ms | 84.9% (10,032 / 11,820) | 2,107 |
| 300 | off | 542.1 | 252.16 ms | 446.41 ms | 0% (0 / 66,610) | 239.05 / 377.59 ms | n/a | 3,524 |
| 300 | on | 528.1 | 260.17 ms | 479.34 ms | 0% (0 / 64,713) | 244.57 / 400.12 ms | 86.7% (15,768 / 18,182) | 3,550 |

Honest reading: **the cache doesn't help at this scale.**

- At 100 VUs the throughput is set by the virtual users and their think time,
  not by the server. The uncached schedule query is a ~2 ms GiST index lookup,
  about what a Redis round trip plus JSON decode costs.
- At 300 VUs the single uvicorn process saturates at about 540 req/s. Every
  endpoint, even `/rooms` (20 rows), has the same ~250 ms median, so the time
  is spent queueing in the server, not doing query work, and the cache can't
  remove it.
- More throughput would mean more server processes, not a cache. Each process
  has its own pool and admission limit, so check Postgres `max_connections`
  first.

The first attempt at 100 VUs deadlocked: 94% errors, 60 s timeouts. That led
to the fix below.

## Commands

```sh
# App (dev)
uv run uvicorn app.main:app --reload              # API :8000 (port 8000 had a server already running: use another)
cd frontend && npm run dev                        # :5173
# Production-style: cd frontend && npm run build; then
DATABASE_URL=... REDIS_URL=redis://localhost:6379/0 uv run uvicorn app.main:app --port 8001

# Tests and checks
make test        # backend + frontend + e2e (needs TEST_DATABASE_URL / E2E_DATABASE_URL, set by the Makefile)
make lint
uv run pytest -q --cov

# Production-scale dataset: only into an empty database whose name contains "load"
createdb club_setup_tool_load
DATABASE_URL=postgresql://localhost:5432/club_setup_tool_load uv run alembic upgrade head
DATABASE_URL=postgresql://localhost:5432/club_setup_tool_load uv run python -m app.cli seed-load   # ~35 s
# logins: load-admin@ / load-finance@ / load-lead@example.com, password load-password

# Load test (one run; repeat with REDIS_URL unset for cache off)
dropdb --if-exists club_setup_tool_load_run && createdb -T club_setup_tool_load club_setup_tool_load_run
redis-server --daemonize yes --save '' ; redis-cli flushall ; redis-cli config resetstat
DATABASE_URL=postgresql://localhost:5432/club_setup_tool_load_run REDIS_URL=redis://localhost:6379/0 uv run uvicorn app.main:app --port 8001 &
BASE_URL=http://localhost:8001 VUS=100 DURATION=2m k6 run load/club-traffic.js
redis-cli info stats | grep keyspace_      # hit rate

# Demo (broken, see above)
createdb club_setup_tool_demo_video && DATABASE_URL=... uv run alembic upgrade head && ... seed-demo
BASE_URL=http://localhost:8001 node demo/record-demo.mjs
```

Local databases this round created: `club_setup_tool_load` (seed-load
source), `club_setup_tool_load_run` (a copy, recreated per run),
`club_setup_tool_demo_video` (seed-demo, for the video). Homebrew installed
k6 and Redis. The Redis server started this round has been shut down.

## Known trade-offs (as listed in the README)

- No login rate limiting.
- No refresh-token rotation (a stolen cookie works for 14 days unless that
  session logs out).
- Access token in `localStorage` (XSS could read it; it expires in 30 min).
- Simple `ILIKE` search (needs a trigram index past thousands of rows).
- No email notifications.
- Rooms have no admin screen (seeded by migration).

## Surprising or fragile

- **The API admission limit is load-bearing.** `LimitApiConcurrency` admits at
  most `DB_CONNECTIONS` (15 = `POOL_SIZE` 5 + `MAX_OVERFLOW` 10, in
  `app/database.py`) `/api` requests at once.
  - Without it, FastAPI's sync dependencies (`get_db`, `get_current_user`),
    the handler and `get_db`'s cleanup each take a separate step on one
    40-thread pool, and a request holds its connection between steps. Under
    load, every thread waits on the pool while the connection holders wait
    for a thread, until the 30 s pool timeout.
  - An async `get_db` was tried and did not fix it.
  - It must stay a pure ASGI middleware, so the slot is freed only after
    `get_db` returns the connection. Change the pool size and the limit
    follows.
- **Room-lock ordering:** booking writes lock the room row (`FOR UPDATE`)
  before the exclusion constraint check, and a move locks the old and new
  rooms in id order (`_lock_rooms`). Without that, racing bookings deadlock
  in Postgres instead of getting a clean 409.
- **Cache invalidation points** (`app/services/requests.py`):
  - `_commit` deletes the schedule keys of the days the booking covers, after
    the commit, for every booking write (create, edit, submit, start review,
    approve, reject, request changes, cancel).
  - `update_request` also deletes the keys the booking held before the edit
    (old room and day).
  - A booking past midnight covers two days, so two keys.
  - Any new code path that writes a booking must go through `_commit`, or the
    cache stays stale for up to 60 s.
- **Tests run with the cache off:** `tests/conftest.py` sets `REDIS_URL=""`,
  because a cache outlives the per-test rollback. Cache tests install
  fakeredis per test.
- **Campus days** are America/Toronto (`CAMPUS_TIME_ZONE` in
  `services/requests.py`, also used by `seed.py` and `seed_load.py`).
- **seed-load** bypasses the services (bulk inserts) and runs `ANALYZE`
  afterwards. It refuses a database with users, and the CLI refuses one
  whose name lacks `load`.
