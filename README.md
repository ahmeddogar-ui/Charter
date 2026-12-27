<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/charter-logo-dark.svg">
    <img src="docs/brand/charter-logo-light.svg" width="260" alt="Charter">
  </picture>
</p>
<p align="center">Club operations for student unions: every club, request and approval in one place.</p>
<h3 align="center"><a href="https://club-setup-tool-jbg4.onrender.com">Try the live demo →</a></h3>
<p align="center">One click, no sign-up: pick a demo role on the landing page.<br>
The free server can take up to a minute to wake on the first visit.</p>
<p align="center">
  <a href="docs/trailer.mp4">Watch the 36-second trailer</a> ·
  <a href="https://github.com/ahmeddogar-ui/charter/actions/workflows/ci.yml"><img src="https://github.com/ahmeddogar-ui/charter/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" align="center"></a>
</p>

![Charter: registering a club, booking a room and a two-step funding approval](docs/trailer.gif)

## Highlights

- **No double bookings.** 500 booking requests for the same room and time,
  sent at once: exactly 1 was accepted and 499 were refused, with no errors.
- **A freeze found by load testing, and fixed.** At 100 simultaneous users
  the app stopped responding; after the fix, 0 of 41,660 requests failed.
- **The history stays fast as it grows.** Under load with 1 million recorded
  actions, the activity log's slowest page loads fell from 16–18 s to under
  5 ms.
- **About 1,240 requests per second** with no errors, from 4 app processes
  on a laptop's 4 cores.

## Features

**Club leads**
- Register a club, link its required documents and submit it for review.
- Book rooms, seeing the day's taken times before picking a slot.
- Request funding with itemised line items and a running total.
- Follow every request's approval steps, and talk with admins on the club's page.

**Admins**
- Review clubs requirement by requirement, then approve, reject or ask for changes.
- Work through a review queue of clubs and requests, oldest first.
- See every action in an activity log, filtered by person, club, action or date.
- Manage users' roles, and export the club list as CSV.

**Finance approvers**
- Give funding requests their second approval, after the admin's.

## Screenshots

| | |
| --- | --- |
| **Booking a room: the day's taken times**<br>![Booking form with the room's taken times](docs/screenshots/booking-form-taken-times.png) | **The admin's review queue**<br>![Review queue](docs/screenshots/review-queue.png) |
| **A funding request at the finance step**<br>![Request with two approval steps](docs/screenshots/request-two-step-approval.png) | **The activity log**<br>![Activity log](docs/screenshots/activity-log.png) |

## Tech stack

- **Backend:** Python 3.13, FastAPI, SQLAlchemy 2, Alembic
- **Database:** PostgreSQL (Neon in production)
- **Cache:** Redis, for room schedules and login rate limits
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS 4, TanStack Query; UI built on the [TailAdmin](https://tailadmin.com) template
- **Infrastructure:** Docker, Render, GitHub Actions

## Try it

**Live demo:** [club-setup-tool-jbg4.onrender.com](https://club-setup-tool-jbg4.onrender.com).
On the landing page, **Explore the live demo** signs you in as the admin in
one click, and **Explore as …** opens any role. It runs on a free server that
sleeps when idle, so the first visit can take about a minute.

Or sign in with any of these accounts (password `demo-password`):

| Account | Role |
| --- | --- |
| `demo-lead@example.com` | Club lead |
| `demo-admin@example.com` | Admin |
| `demo-finance@example.com` | Finance approver |

## Run it locally

With Docker:

```sh
docker compose up --build                            # http://localhost:8000
docker compose exec app python -m app.cli seed-demo  # the demo accounts and clubs
```

Without Docker, see [docs/development.md](docs/development.md); to deploy, see
[docs/deployment.md](docs/deployment.md).

## Architecture and design decisions

One service: FastAPI serves the JSON API under `/api` and the built React
app, with Postgres for data and Redis as an optional cache. The main choices:

- **One request engine** for every request type: funding and room bookings
  are data (their fields and approval steps), not separate workflows.
- **The database enforces the rules that matter:** an exclusion constraint
  refuses overlapping bookings, and a trigger keeps the history append-only.
- **At most one API request per database connection**, which prevents the
  freeze above; the cost is 15 API requests in flight per worker.
- **Cursor paging for the activity log**, the one list that grows without
  bound.
- **A stateless app**, scaled by adding worker processes.

[ARCHITECTURE.md](ARCHITECTURE.md) has the full design, each decision's
reasons and the alternatives rejected.

## Performance and testing

Measured on one laptop with each part pinned to its own CPU cores, generated
data copied fresh for every run, and every setting run twice
([setup and all results](docs/performance.md); raw output in
[`load/results/`](load/results/)).

| Workers | Max sustained (p95 < 100 ms, no errors) | p95 there |
| --- | --- | --- |
| 1 | 689–691 req/s | 14.5–17.8 ms |
| 2 | 830–1,037 req/s | 6.7–30.9 ms |
| 4 | 1,242–1,245 req/s | 46–48 ms |

| Activity log at 1M events, under load | Offset paging (before) | Cursor paging (after) |
| --- | --- | --- |
| Activity page p95 | 16.0–17.9 s | 4.5–4.7 ms |
| Postgres CPU | 303–305% | 31–33% |

**Tests:** 431 backend tests (pytest against a real Postgres, 97% coverage),
150 frontend tests (Vitest), and an end-to-end journey (Playwright), all
run in CI. See [TESTING.md](TESTING.md).

**Limitations:** these are laptop numbers; production on Render's free plan
runs one worker on a tenth of a CPU. Four workers gave 1.8× one worker, not
4×. The data is generated, not real.

## Known trade-offs

- **Login rate limiting is per email as well as per IP.** That caps guessing
  at 50 attempts per account per 15 minutes, but anyone can lock an account
  out for 15 minutes by spamming its email.
- **No refresh-token rotation:** a stolen refresh cookie works until it
  expires (14 days) or that session logs out.
- **The access token is in `localStorage`**, so an XSS bug could read it; it
  expires after 30 minutes.
- **The activity log has no page numbers**, only Newest and Older.
- **Search is a simple substring match**, fine for thousands of rows.
- **No email notifications**, and rooms are added by migration, not in the app.

## License

[MIT](LICENSE). The frontend's UI components come from TailAdmin
([MIT](frontend/LICENSE.md)).
