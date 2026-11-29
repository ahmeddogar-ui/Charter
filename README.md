<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/charter-logo-dark.svg">
    <img src="docs/brand/charter-logo-light.svg" alt="Charter" height="56">
  </picture>
</h1>

Club operations for student unions.

[![CI](https://github.com/ahmeddogar-ui/CLUB_SETUP_TOOL/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ahmeddogar-ui/CLUB_SETUP_TOOL/actions/workflows/ci.yml)

A web app where student clubs register, book rooms and get funding approved,
with every decision kept on record.

**Live demo:** _not deployed yet; the link goes here._ It runs on a free
server that sleeps when nobody uses it, so the first page can take about a
minute to load.

Sign in with any of these demo accounts (password `demo-password`):

| Account | Role | What you can do |
| --- | --- | --- |
| `demo-lead@example.com` | Club lead | Register clubs, book rooms, ask for funding |
| `demo-admin@example.com` | Admin | Review clubs and requests, see the activity log |
| `demo-finance@example.com` | Finance approver | Give funding requests their second approval |

![Registering a club, booking a room and a two-step approval](docs/trailer.gif)

[Watch the full 28-second trailer](docs/trailer.mp4)

## Screenshots

| | |
| --- | --- |
| **Booking a room: the form shows the times already taken**<br>![Booking form with the room's taken times](docs/screenshots/booking-form-taken-times.png) | **The review queue: what waits for the admin, oldest first**<br>![Review queue](docs/screenshots/review-queue.png) |
| **A funding request: approved by the admin, waiting for finance**<br>![Request with two approval steps](docs/screenshots/request-two-step-approval.png) | **The activity log: every action in the app**<br>![Activity log](docs/screenshots/activity-log.png) |

## Highlights

- **No double bookings, even in a rush.** 500 people tried to book the same
  room for the same time at the same moment: exactly 1 got it, and the other
  499 were told it was taken.
- **Fixed a freeze under load.** With 100 people using the app at once it
  used to stop answering. After the fix, 0 of 41,660 requests failed in the
  same test.
- **The history stays fast as it grows.** With 1 million recorded actions,
  the slowest page loads of the activity log went from 16–18 seconds to under
  5 milliseconds.
- **Handles about 1,240 requests a second** with no errors, running 4 app
  processes on 4 processor cores: 1.8× what 1 process handles.

How these were measured, and their limits, is under [Results](#results).

## Stack

- **Backend:** Python 3.13, FastAPI, SQLAlchemy 2, Alembic, Postgres, Redis
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS 4, TanStack Query, React Hook Form + Zod
- **Tests:** pytest against a real Postgres, Vitest + Testing Library + MSW, Playwright; k6 for load tests
- **Tooling and deployment:** uv, ruff, mypy, ESLint, Prettier, GitHub Actions, Docker (Render), Postgres on Neon

## Run it locally

With Docker:

```sh
docker compose up --build                           # http://localhost:8000
docker compose exec app python -m app.cli seed-demo # the demo accounts and clubs
```

Without Docker you need Postgres, [uv](https://docs.astral.sh/uv/) and Node
(`frontend/.nvmrc`):

```sh
cp .env.example .env                 # then check DATABASE_URL and set SECRET_KEY
createdb club_setup_tool
uv sync && uv run alembic upgrade head && uv run python -m app.cli seed-demo
cd frontend && npm ci && npm run build && cd ..
uv run uvicorn app.main:app          # http://localhost:8000
```

For hot reload, run `uv run uvicorn app.main:app --reload` and
`cd frontend && npm run dev` (http://localhost:5173) instead of the last two
lines.

---

## Results

Every number here comes from a file in [`load/results/`](load/results/);
the file is named next to each table.

### Setup

- **One laptop, each part on its own cores.** Docker Desktop (a 10-vCPU,
  8 GB VM) runs the app on vCPUs 0–3, Redis on 4, Postgres 17 on 5–7 and the
  k6 load generator on 8–9 (`load/docker-compose.pinned.yml`). Without this,
  identical runs on shared cores differed by about 30% (728 and 528 req/s,
  `load/results/w1-vu300-on*.txt`).
- **k6 is not the limit.** It never used more than 27.5% of its two vCPUs.
- **Generated data, copied fresh for every run.** About 231,000 recorded
  actions by default, and a second set of 1.0 million for paging, standing
  in for several years of history. Postgres has
  its planner statistics (`ANALYZE`) and a 1 GB `/dev/shm`.
- **A fixed arrival rate**, in iterations per second, so a slow setup can't
  lower its own load. An iteration is one simulated visit
  (`load/club-traffic.js`): about 3.45 requests mixing reads and booking
  writes.
- **"Sustained"** means p95 under 100 ms, no failed requests and no dropped
  iterations, for 1 minute. Every setting was run twice; ranges show both
  runs.

**Headline: sustained 1,242–1,245 req/s at p95 46–48 ms, 0% errors
(4 workers).**

### Workers

`load/results/pinned/capacity.txt`, `capacity-high.txt`

| Workers | Max sustained | p95 there | One step higher |
| --- | --- | --- | --- |
| 1 | 200 it/s = 689–691 req/s | 14.5–17.8 ms | 240 it/s: p95 1.64–1.66 s, 775–802 dropped |
| 2 | 240–300 it/s = 830–1,037 req/s | 6.7–30.9 ms | 300 it/s failed in one run (p95 668 ms, 58 dropped) |
| 4 | 360 it/s = 1,242–1,245 req/s | 46–48 ms | 400 it/s: p95 131–543 ms |

Four workers gave 1.8× one worker, not 4×. At 400 it/s the app used
371–376% of its 400% CPU while Postgres used 205–208% of its 300%, so the
app's cores were the limit (`cap-w4-*-r400.txt`). Why the CPU per request
rose with more workers wasn't isolated.

### Bottleneck: the activity log

Each activity page counted every matching event and skipped rows by offset.
It now pages by cursor: "events older than this one", read straight off an
index.

One request at a time, p50 / p95 (`load/results/pagination.txt`):

| Events | Paging | Page 1 | Page 100 | Page 500 |
| --- | --- | --- | --- | --- |
| 231k | offset | 32.8 / 50.5 ms | 35.1 / 36.4 ms | 45.3 / 47.7 ms |
| 231k | cursor | 7.3 / 8.3 ms | 7.7 / 8.7 ms | 7.2 / 8.5 ms |
| 1.0M | offset | 83.3 / 102.4 ms | 91.4 / 96.5 ms | 98.9 / 104.3 ms |
| 1.0M | cursor | 7.3 / 8.1 ms | 8.0 / 9.9 ms | 8.6 / 9.5 ms |

In Postgres alone, the count took 32.7 ms at 231k events and 93.1 ms at
1.0M. A cursor page took about 0.05 ms at any depth.

Under load: 4 workers, 100 it/s offered (about 345 req/s), the full traffic
mix (`load/results/pinned/paging-*.txt`):

| Events | Paging | req/s served | Overall p95 | Activity p95 | Postgres CPU |
| --- | --- | --- | --- | --- | --- |
| 231k | offset | 345–346 | 27.8 ms | 46.2–47.2 ms | 121–145% |
| 231k | cursor | 345–347 | 4.05–4.07 ms | 3.85–4.05 ms | 14–16% |
| 1.0M | offset | 153–171 (1,893–2,097 visits dropped) | 11.5–13.5 s | 16.0–17.9 s | 303–305% |
| 1.0M | cursor | 344–345 | 9.6–9.7 ms | 4.5–4.7 ms | 31–33% |

At 1M events the old count used all three of Postgres's cores, and every
other endpoint queued behind it.

### Room-schedule cache

A read-heavy mix: 90% reads, most of them on a few popular rooms and days,
and 10% booking writes (`load/read-heavy.js`). 4 workers at 400 req/s
(`load/results/pinned/cache-{off,on}-{1,2}.txt`):

| | Cache off | Cache on |
| --- | --- | --- |
| Postgres queries/s | 1,093–1,094 | 798–800 (−27%) |
| Schedule read, mean / p95 | 1.50–1.53 / 1.85–1.90 ms | 1.25 / 1.85–1.87 ms |
| All requests, p50 / p95 | 1.35–1.38 / 3.49–3.57 ms | 1.04–1.05 / 3.81–3.83 ms |
| Cache hit rate | – | 86% |
| Errors | 0% | 0% |

The cache takes load off Postgres. It doesn't make the slowest requests
faster: a schedule read is one index lookup either way.

### 500-way booking race

500 submits for the same room and time, each on its own connection, released
together over HTTP: 4 workers, cache on, two runs
(`load/results/pinned/booking-race.txt`).

| Run | Time for all 500 | Accepted | Refused (409) | 5xx | Overlapping bookings | New deadlocks |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 0.81 s | 1 | 499 | 0 | 0 | 0 |
| 2 | 0.71 s | 1 | 499 | 0 | 0 | 0 |

A Postgres exclusion constraint makes an overlap impossible. A lock on the
room's row makes racing bookings wait their turn instead of deadlocking.

### The deadlock fix

The first load test, at 100 simultaneous users, froze. Each request ran its
steps on a shared pool of 40 threads while holding a database connection
from a pool of 15. Once new requests had taken every thread while waiting
for a connection, the requests holding connections couldn't get a thread
back, and everything waited until the connection pool's 30 s timeout. The app now
lets at most 15 API requests run at once, one per connection, so a running
request always has its connection. Same test after the fix: 0 of 41,660
requests failed (`load/results/k6-on.txt`, 100 users, shared laptop cores).

### Limitations

- **One machine, not production.** Production on Render's free plan runs 1
  worker on a tenth of a CPU (`render.yaml`), so it serves far less than
  these numbers.
- **The app and its load generator share one laptop.** Pinning keeps them
  off each other's cores, not off the same memory and host.
- **The data is generated.** It's sized and shaped like real use, but it
  isn't real.
- **Scaling isn't linear** (1.8× for 4×), and the rise in CPU per request
  with more workers wasn't explained.
- **Two workers' limit is a range:** one run sustained 300 it/s and the other
  didn't.
- **A test-harness bug, not an app speed-up.** The generated database once
  had no planner statistics, because `seed-load` never committed its
  `ANALYZE`. That made the admin review queue look slow. Fixing the harness
  fixed it; no index was missing, and the app didn't change.

## Design decisions

One line each; the reasons and the rejected alternatives are in
[ARCHITECTURE.md](ARCHITECTURE.md#decisions-and-why).

- **One request engine for every type:** funding and room bookings are data
  (their details and approval steps), not separate workflows.
- **The database refuses double bookings** with an exclusion constraint, and
  a room row lock queues racing bookings.
- **History is append-only, enforced by the database:** one events table
  feeds every history view and the activity log.
- **At most one API request per database connection**, which makes the
  pool/threadpool deadlock impossible.
- **Cursor paging for the activity log only**, the one list that grows
  without bound; offset paging everywhere else.
- **A Redis cache for the room schedule only**, cleared after each booking
  write, kept after measuring it.
- **A stateless app, scaled by workers (`WEB_CONCURRENCY`)**; all shared
  state lives in Postgres and Redis.
- **The login limit is in Redis:** one count across workers, per IP and email
  and per email alone.
- **Money is stored as integer cents.**
- **Refresh token in an httpOnly cookie, short access token in
  `localStorage`.**

## Known trade-offs

- **Login limiting has limits.** Each attempt counts against 10 per IP and
  email and 50 per email, per 15 minutes. The IP comes from `X-Forwarded-For`;
  how Render sets that header isn't verified, so the per-IP part could be
  dodged, and the per-email cap is what holds. Anyone can lock an account out
  for 15 minutes by spamming its email. If Redis is down, logins are allowed.
- **No refresh-token rotation.** A refresh token stays valid for its 14 days
  unless that session logs out, so a stolen cookie keeps working until then.
- **Access token in `localStorage`.** Any XSS bug could read it. It expires
  after 30 minutes, and the long-lived refresh token is in an httpOnly cookie
  that scripts can't read.
- **The activity log has no total or page numbers**, only Newest and Older.
  An event whose transaction commits late can be skipped by someone already
  paging past it.
- **Simple search.** Club and user search is a substring match (`ILIKE`),
  fine for thousands of rows; beyond that, add a trigram index.
- **No email notifications**, and **rooms have no admin screen**: the
  migration seeds them.

## Trailer

The trailer is a [Remotion](https://www.remotion.dev) project in
[`demo/trailer/`](demo/trailer/), built from stills of the real app that
Playwright captures from a fresh demo database:

```sh
demo/trailer/prepare-db.sh                    # seed-demo, history spread over three weeks
DATABASE_URL=postgresql://localhost:5432/club_setup_tool_trailer uv run uvicorn app.main:app --port 8010
cd demo/trailer && npm ci
BASE_URL=http://localhost:8010 npm run capture
npm run render                                # out/trailer.mp4
```

`npm run render:calm` renders the calmer cut and `npm run render:gif` the
README's GIF. Every cut lands on a **120 BPM** beat (15 frames at 30 fps), so a
120 BPM track lines up: put it at `demo/trailer/public/music.mp3` and add
`-- --props='{"music":"music.mp3"}'` to the render command.

The trailer's database is `seed-demo` with one change: its history is spread
over three weeks (the app stamps every event "now", so a fresh seed shows one
minute of activity). Everything on screen is the app's real UI and data.

## Running the tests

```sh
createdb club_setup_tool_test
createdb club_setup_tool_e2e_test
cd frontend && npx playwright install chromium && cd ..

make test        # backend, frontend and end-to-end: what CI runs
make lint        # every static check CI runs
```

[TESTING.md](TESTING.md) covers the test layers, single-test commands and conventions.

## Deployment

The app deploys as one Docker web service on [Render](https://render.com),
with Postgres on [Neon](https://neon.tech). Both have free tiers.

1. **Database:** create a Neon project and copy its connection string
   (`postgresql://…?sslmode=require`).
2. **App:** in Render, choose **New → Blueprint** and connect this GitHub
   repository. Render reads `render.yaml`, which defines the service and a
   free Render Key Value (Redis) instance, generates `SECRET_KEY` and sets
   `SESSION_HTTPS_ONLY=true`.
3. When Render asks for `DATABASE_URL`, paste the Neon connection string.
4. Deploy. Each start runs `alembic upgrade head` before the server, so the
   tables are created on the first deploy. Render checks `/health`.
5. **Demo data (optional):** Render's free plan has no shell, so seed from your
   own machine against the Neon database:
   `DATABASE_URL='<neon connection string>' uv run python -m app.cli seed-demo`.
   The demo password is in this README, so anyone can then sign in to your
   deployment as the demo admin. That suits a public demo; skip this step otherwise.

On the free plan the service sleeps after 15 minutes without traffic, so the
first request after that takes about a minute.

## Environment variables

| Name | Required | Default | Purpose |
| --- | --- | --- | --- |
| `DATABASE_URL` | yes | | Postgres connection string. `postgres://` is accepted and converted |
| `SECRET_KEY` | yes | | Signs JWTs; at least 32 characters. Generate with `python -c "import secrets; print(secrets.token_hex(32))"` |
| `SESSION_HTTPS_ONLY` | no | `false` | Marks the refresh cookie `Secure`. Must be `true` in production |
| `ENABLE_API_DOCS` | no | `false` | Serves interactive API docs at `/api/docs` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | no | `30` | Lifetime of an access token |
| `REFRESH_TOKEN_EXPIRE_DAYS` | no | `14` | Lifetime of a login (refresh token) |
| `ALGORITHM` | no | `HS256` | JWT signing algorithm |
| `REDIS_URL` | no | unset | Redis 7+ for the room-schedule cache and the login limit (`redis://localhost:6379/0`). Unset, nothing is cached or limited and the app works the same; if Redis goes down, reads fall back to Postgres and logins are allowed |
| `WEB_CONCURRENCY` | no | `1` | Number of uvicorn worker processes in the Docker image |
| `PORT` | no | `8000` | Port the Docker image listens on (Render sets it) |
| `TEST_DATABASE_URL` | tests | `postgresql://localhost:5432/club_setup_tool_test` (via `make`) | Disposable database for pytest; its name must contain `test` |
| `E2E_DATABASE_URL` | tests | `postgresql://localhost:5432/club_setup_tool_e2e_test` | Database for the Playwright run |
| `API_URL` | no | `http://localhost:8000` | Where Vite's dev server proxies `/api` |
