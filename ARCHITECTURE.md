# Architecture

Charter is one service: a FastAPI backend that serves a JSON API under
`/api` and the built React app at every other path, backed by Postgres.

```
browser ──► FastAPI ──┬─ /api/...            routers → services → SQLAlchemy → Postgres
                      │                      (room schedules: services → app/cache.py → Redis, optional)
                      ├─ /health, /dbhealth  liveness and database checks
                      └─ any other path      frontend/dist (index.html for page navigations)
```

In development Vite serves the React app on port 5173 and proxies `/api` to
FastAPI on port 8000, so the frontend calls the same `/api/...` paths in both
setups.

## Backend (`app/`)

| Path | Role |
| --- | --- |
| `main.py` | Builds the app: the domain-error handler, health checks, the `/api` router, and FastAPI's `app.frontend` serving `frontend/dist` |
| `routers/` | HTTP only: parse the request, call one service function, return a schema. `auth`, `clubs`, `requirements`, `comments`, `users`, `activity`, `requests` (and `/rooms`) |
| `services/` | Business rules: `auth`, `clubs`, `requirements`, `comments`, `users`, `activity`, `requests`. No FastAPI imports |
| `request_types.py` | Request types as data: each type's form fields (a details model) and its ordered approval steps |
| `request_transitions.py` | The one request state machine every type shares |
| `cache.py` | The optional Redis cache: JSON get/set/delete, a no-op without `REDIS_URL`, a logged miss when Redis fails. Holds the app's one Redis client |
| `login_limit.py` | Login rate limiting: Redis counters per client IP and email and per email alone, shared by every worker process |
| `listing.py` | What every paged list shares: `Page`, `paginate` (items + count) and `contains` (escaped `ILIKE`) |
| `club_transitions.py` | The club state machine: which status changes are allowed, by whom, and their guards |
| `models.py` | SQLAlchemy tables, enums and constraints |
| `schemas.py` | Request/response shapes and every input limit (named constants) |
| `exceptions.py` | `NotFound`, `Forbidden`, `Conflict`, `Unauthorized`, raised by services |
| `core/config.py` | Settings, read once from the environment or `.env` |
| `core/security.py` | Password hashing, JWTs, and the `get_current_user` / `require_role` dependencies |
| `seed.py`, `cli.py` | `make-admin` (the fallback for granting the admin role) and `seed-demo` operator commands |
| `seed_load.py` | `seed-load`: a production-scale dataset for the load test (bulk inserts, into an empty database named `*load*`) |

Every schema change is an Alembic migration in `alembic/` at the repo root.

### Rules the code follows

- **Dependencies point inward.** Routers import services; services never raise
  HTTP errors or use FastAPI's routing. A service raises a domain error
  (`Conflict("Cannot move drafting -> approved")`) and the single handler in
  `main.py` turns it into a status code. (`services/auth.py` does use the
  hashing and token helpers in `core/security.py`, a module that also holds the
  FastAPI auth dependencies.)
- **One state machine.** `transitions.ALLOWED` lists every legal
  `(from, to)` status move and the role that may make it. An illegal move is a
  409; the wrong role is a 403. Guards (documents provided, all requirements
  approved, a note for rejecting or requesting changes) live next to it in
  `_check_guards`.
- **Every write locks the club row first.** `get_club_for_update` loads the club
  with `SELECT … FOR UPDATE`; every service that changes an existing club or
  its requirements starts there. Two requests on one club therefore run one after
  the other, and the second sees the first's result. Before the lock, ten
  parallel submits all succeeded; `tests/test_concurrency.py` now proves
  exactly one does.
- **One transaction per request.** `get_db` (`database.py`) opens a session per
  request and rolls back if anything raises; each service commits once, so a
  status change and its history event are saved together or not at all.
- **One permanent history.** `events` is the app's only log, and append-only: a
  database trigger rejects `UPDATE` and `DELETE`, and its foreign keys are
  `RESTRICT`, so nothing with history can be deleted either. Every action
  writes one row in the same commit as the change it records: club and
  requirement steps, comments, role changes and request actions. A club's
  history, its discussion, a request's history and the admin's activity log
  are all queries over it. `EventType` names the vocabulary.
- **One API request per database connection.** `LimitApiConcurrency`
  (`main.py`) lets at most 15 `/api` requests (the pool's size plus
  overflow) run at once; the rest wait on the event loop. FastAPI runs a
  request's sync dependencies, handler and `get_db` cleanup as separate steps
  on one 40-thread pool, holding the connection between them. Without the
  limit, the first load test deadlocked: every thread was a new request
  waiting for a connection, while the 15 requests holding connections waited
  for a thread, until the pool's 30 s timeout failed them all.
- **Validate at the edge.** Pydantic schemas trim and bound every string
  (`schemas.py`); the database adds enums, unique constraints, a lowercase-email
  check and foreign keys. Services trust their input.

### Data model

`users` (role `admin`, `club_lead` or `finance_approver`) → `clubs` (one
submitter, one status) → `requirements` (six per club, created with the club:
four document links and two checklist items) and `requests` (see Requests).
`events` holds the history: each row is about a club (`club_id`) or, for a
role change, a user (`subject_user_id`); a check constraint
(`about_club_or_user`) requires one of them. Request events also carry
`request_id`, requirement events `requirement_id`. Indexes serve each view of
it: `idx_events_club_time` (a club's history and comments),
`idx_events_request_time`, and for the activity log `idx_events_time`,
`idx_events_actor_time` and `idx_events_type_time`, all newest first.
`refresh_tokens` stores SHA-256 hashes of login tokens.
`idx_clubs_status_updated` serves lists filtered by status and sorted by last
update (the review queue and the admin's status tabs),
`idx_clubs_submitter_updated` a lead's own list, and `idx_clubs_updated
(updated_at, id)` the admin's All tab, newest first (Postgres scans it
backwards). Name and owner sorts are unindexed: they are occasional, and a
sort over a few thousand rows is cheap.

### Club lifecycle

```
drafting ─submit─► submitted ─start review─► under_review ─┬─approve────────► approved
                       ▲                                    ├─reject─────────► rejected
                       └──resubmit── changes_requested ◄────┴─request changes
```

Leads submit and resubmit; admins do everything else. While a club is
`under_review`, admins approve or reject each requirement; the club can only be
approved once all six are approved.

### Listing clubs

`GET /api/clubs` returns one page: `{items, total, status_counts}`. It takes
`status` (repeatable), `sort` (`name`/`owner`/`status`/`updated`) with
`order` (`asc`/`desc`), `q` (case-insensitive name search; `%` and `_` match
literally), `limit` (1–100, default 20) and `offset`. Without `sort` the order
is creation order. Name and owner sort case-insensitively; status sorts in
lifecycle order, because Postgres orders an enum by declaration. `id` breaks
ties in the same direction, so `asc` and `desc` are exact reverses and paging
never repeats or skips a club.
Each item adds `owner_name`, `updated_at` and `documents_provided` /
`documents_total` to the club. A page costs three queries whatever its size:
the items (owner join plus correlated document counts), the filtered `total`,
and one `GROUP BY status` for `status_counts`, which covers every club the
user can see and ignores the filters. An admin sees every club except
drafts, which stay their lead's own until submitted (`_visible_clubs`, and
`ensure_owner_or_admin` for a single club). A document counts as provided while it
is `submitted` or `approved` (`DOCUMENT_PROVIDED_STATUSES`, shared with the
submit guard). A club's `updated_at` moves on every status change, edit and
new document link; reviewing a requirement doesn't move it, so the review
queue's "waiting" time is the time since the last status change.

`GET /api/clubs/export.csv` (admins only) returns every club matching the same
`status`, `q`, `sort` and `order` filters as the list, unpaged, through the same
filtering and summary query (`export_clubs`). The CSV is rendered in the router
because it is a transport format, not business logic; the service returns the
same `ClubSummary` rows the list uses. Text cells (club and owner names, which
users control) that start with `=`, `+`, `-`, `@`, tab or carriage return get a
leading `'`, so a spreadsheet shows them as text instead of running them as a
formula.

### Requests

Once a club is approved, its lead can file requests: funding and room
bookings so far. Club registration stays its own workflow (`club_transitions.py`),
because it creates the club; requests are one generic engine.

- **Types are data.** `request_types.py` gives each type its form fields (a
  Pydantic details model, validated at the edge, discriminated by
  `request_type`) and its ordered approval steps: funding is admin, then
  finance approver; a room booking is admin. Adding a type means adding its
  fields and steps there, and where its data is stored (`_store_details`);
  the state machine, approvals, locking, history and the UI's actions don't
  change.
- **One state machine.** `request_transitions.ACTIONS` lists each action, the
  statuses it may start from, and who may take it: the club's lead
  (`submit`, `cancel`) or the approver of the current step (`start_review`,
  `approve`, `reject`, `request_changes`).

  ```
  draft ─submit─► submitted ─start review─► in_review ─approve (last step)─► approved
    ▲                                         │ ├─approve (more steps): stays in_review
    └──────── submit ◄── changes_requested ◄──┤ ├─request changes
                                              └─┴─reject───────────────────► rejected
  The lead can cancel anything not yet decided, and an approved booking
  that hasn't started.
  ```
  Checks run in a fixed order: can this user see it (403), does the action fit
  the status (409), may this user take it (403), and the rules about time and
  money (409, `_refusal`): a booking whose time has come can't be submitted,
  reviewed or approved, and approved funding (perhaps already paid) or an
  approved booking that has started can't be cancelled, because either would
  rewrite what happened.
- **Approvals.** `request_approvals` has one row per approved step: who, when,
  an optional note. The API returns the current round's; earlier rounds stay
  in the table and in the request's history. `UNIQUE (request_id, round, step)` makes a second
  approval of one step impossible. The request is approved when the last
  step is. Every submit starts a new `round`, so after changes are requested
  every step approves again; earlier rounds stay on record.
- **Who it waits for.** `requests.awaiting_role` is the current step's role,
  set exactly while `submitted` or `in_review` (a check constraint). It is
  derivable from the steps and this round's approvals, but storing it makes
  the review queue one indexed query (`idx_requests_awaiting_updated`).
- **Who sees it.** The club's lead, and, once it is submitted, anyone who
  approves a step of its type: admins see every request, finance approvers
  only funding. A draft is the lead's own. The same rule is a
  Python check (`_can_see`) and a SQL filter (`_visible_to`).
- **The UI never re-derives rules.** Each request comes with `allowed_actions`
  and `can_edit` for the viewer, computed by the same code that enforces them.
- **Locks.** Like clubs, every write locks the request row (`FOR UPDATE`) and
  commits once with its event, so concurrent approvals queue and the second
  sees the first's result. `test_request_concurrency.py` fires two approvals
  of one step: one succeeds.
- **Funding** stores `funding_line_items` (description, `amount_cents > 0`)
  in whole cents, so totals are exact; the total is a `SUM`, never stored.
- **Room bookings** live on the request row: `room_id` and `booked_during`, a
  `tstzrange` stored `[start, end)` so back-to-back bookings fit. Check
  constraints require both exactly for bookings, and a non-empty, bounded
  range. Bookings are at most 12
  hours and start in the future. `rooms` is reference data seeded by its
  migration.

#### No double booking

The database guarantees it, not the application:

```sql
EXCLUDE USING gist (room_id WITH =, booked_during WITH &&)
  WHERE (status IN ('submitted', 'in_review', 'changes_requested', 'approved'))
```

Two bookings of one room can't overlap while both hold the slot. A draft holds
nothing, so a lead can't block a room without submitting; rejecting or
cancelling frees it at once. `btree_gist` lets one GiST index combine `=` on
the room with `&&` on the range. Submitting, or moving a booking during
changes requested, into a taken slot fails the constraint, and the service
turns that violation into a 409: "DV 2074 is already booked for part of that
time. Choose another time or room."

Writes to a booking also lock the room's row first. Without it, two
transactions booking one slot each insert their row, then each waits on the
other's uncommitted row to check the constraint: Postgres aborts one as a
deadlock, an error instead of a clear 409. The room lock queues them, so the
second sees the first's committed booking and gets the clean violation. A
move between rooms locks the old and the new room in id order, so two leads
swapping rooms at once queue instead of deadlocking (also tested).
`test_request_concurrency.py` books one slot from 20 parallel transactions and
asserts exactly one succeeds.

#### Room schedules and the cache

`GET /api/rooms/{room_id}/bookings?day=YYYY-MM-DD` lists a room's taken
slots on one campus day (`CAMPUS_TIME_ZONE`, America/Toronto): the bookings
that hold it (`SLOT_HOLDING_STATUSES`, the same set as the exclusion
constraint) and overlap the day, start and end only. The booking form shows
them for the chosen room and date, so a lead sees what is free before
submitting. No club
or title is returned, so every signed-in user may see the same answer.

It is the one cached endpoint, because it is the one read that is the same
for every user (no permission filter, so nothing can leak between users),
read every time someone plans a booking, and changed only by booking writes,
which all go through `_commit` in `services/requests.py`:

- **Cache-aside.** `list_room_schedule` reads `room-schedule:{room_id}:{day}`;
  on a miss it queries Postgres and stores the result for 60 seconds. An unknown
  room is a 404 and is never stored.
- **Invalidation.** After every committed write to a booking (create, edit,
  submit, start review, approve, reject, request changes, cancel) `_commit`
  deletes the keys of the days the booking covers (one, or two past
  midnight); an edit also deletes the keys of the room and days it held
  before. Deleting after the commit, not before, stops a reader from caching
  the old schedule from a transaction that hasn't committed. Some of these
  writes don't change the slots (approve keeps the slot held); clearing on
  every booking write is one rule with nothing to forget.
- **Staleness is bounded and harmless.** The usual cache-aside race (a slow
  reader stores what it read just before a write's delete) and a failed
  delete both end when the TTL does. The schedule is advice: the exclusion
  constraint still refuses a double booking whatever the form showed.
- **Optional.** Without `REDIS_URL` `app/cache.py` does nothing. A Redis
  error is logged and treated as a miss, with a 0.5 s socket timeout, so a
  dead Redis slows requests slightly but never fails them.
- **Tests** use fakeredis (`tests/test_room_schedule.py`): a second read is a
  hit, each kind of booking write clears the key, a move clears the old and
  new room and day, a booking past midnight shows on both days, and the endpoint works with no Redis and with Redis down. Every other test
  runs with the cache off (`REDIS_URL=""` in `conftest.py`), because a cache
  outlives the per-test rollback.

### Users, roles and the activity log

- `GET /api/users` (admins) searches name or email and filters by role;
  `PATCH /api/users/{id}/role` changes a role and records a `role_changed`
  event ("Club lead → Admin"). An admin can't change their own role, so the
  last admin can't remove themselves; `change_role` locks the actor and the
  user in id order and re-checks the actor, so two admins demoting each other
  at once leave one admin. A lead who owns clubs stays a lead, because only a
  lead can submit their clubs. `make-admin` applies the same rule.
- `GET/POST /api/clubs/{id}/comments`: anyone who can see the club (its lead,
  admins) reads and posts. A comment is a `comment_posted` event with the body
  as its note, paged newest first.
- `GET /api/activity` (admins): every event, newest first, filtered by actor,
  club, event type and a date range (`since` inclusive, `until` exclusive).
  Names come from joins. The log is paged by cursor: `before=<event id>`
  returns the events older than that one, `(created_at, id) <` the cursor's
  (the id breaks ties between events of one transaction), walking
  `idx_events_time`, and `next_cursor` is the id to pass for the next page,
  or null on the last. A page is one query of `limit + 1` rows, the extra
  row telling whether an older page exists; there is no total, so the UI
  offers Newest and Older instead of "1–20 of N". A known limit:
  `created_at` is the transaction's start time, so an event whose
  transaction commits after a reader has paged past that time is skipped by
  that reader (offset paging had a similar gap); acceptable for an admin
  log. Events
  of a drafting club or a draft request are left out until it is submitted;
  the filter reads the current status, because neither workflow ever returns
  to draft, so a draft has never been seen by a reviewer.

### Auth

- `POST /api/auth/login` checks the password (Argon2) and returns a 30-minute
  JWT access token. It also sets a 14-day refresh token in an `httpOnly`,
  `SameSite=strict` cookie (`Secure` when `SESSION_HTTPS_ONLY=true`).
- The frontend sends the access token as `Authorization: Bearer …`.
  `get_current_user` decodes it; `require_role(UserRole.admin)` guards admin
  routes before their body runs.
- `POST /api/auth/refresh` exchanges the refresh cookie for a new access token
  (the cookie itself is unchanged: there is no rotation);
  `POST /api/auth/logout` revokes it in the database.
- `PATCH /api/auth/me` renames the user. `POST /api/auth/me/password` needs
  the current password; a wrong one is a 403, not a 401, because the frontend
  treats a 401 as an expired session and signs out. Success revokes every
  other refresh token of the user, signing out their other devices once their
  access tokens expire (at most 30 minutes).
- **Login rate limit** (`login_limit.py`): two fixed 15-minute windows per
  attempt. At most 10 attempts per client IP and email
  (`login-attempts:{ip}:{email}`), and at most 50 per email alone
  (`login-attempts-by-email:{email}`), email normalised; past either, the
  attempt is a 429, even with the right password. Successful logins count
  too. Each counter is a Redis key that `INCR` bumps and `EXPIRE … NX` gives
  its window, all in one transaction, so a key never outlives its window and
  two worker processes hitting it at once each get an exact count
  (`EXPIRE … NX` needs Redis 7 or later). A sliding window would also stop a
  burst straddling two windows, but needs a sorted set per key; at these
  limits that burst doesn't matter.
  **What it protects:** the client IP comes from `X-Forwarded-For`, which a
  client can set (uvicorn trusts it, `--forwarded-allow-ips` in the
  Dockerfile), so the per-IP counter alone could be dodged by sending a new
  address each time. The per-email counter caps guesses at one account at 50
  per 15 minutes however the address is reported. **The trade-off:** anyone
  can lock an account out for 15 minutes by spamming its email. **Known
  limit:** how Render sets `X-Forwarded-For` isn't verified, so the proxy
  setting is unchanged and the per-IP counter is only as good as that header.
  **Without Redis, or when Redis fails, logins are allowed** and a warning
  naming only the client IP is logged: a cache outage must not lock every
  user out, and the cost is only that guesses are slowed by Argon2 alone
  while it lasts.
- Everyone who signs up is a club lead. Admins change roles on the users
  page; `python -m app.cli make-admin <email>` remains for the first admin.

## Frontend (`frontend/`)

React 19 + TypeScript + Vite + Tailwind, built on the TailAdmin template's UI
primitives (`src/components/ui`, MIT, see `frontend/LICENSE.md`).

| Path | Role |
| --- | --- |
| `src/main.tsx` | Entry point: query client, router, theme, auth providers |
| `src/App.tsx` | The only route table, and the one `Toaster` |
| `src/components/layout/app-layout/` | Sidebar (links per role) and header around every signed-in page |
| `src/components/shared/` | Route guards (`RequireAuth`, `RequireRole`), page title, logo, and what every list shares: `Pager`, `TableSkeleton`, `list-states` (error and empty), `NativeSelect` |
| `src/pages/main/clubs/` | Every club screen and its dialogs, the discussion and the review queue |
| `src/pages/main/requests/` | The club's Requests tab, new/edit request, request detail |
| `src/pages/main/users/`, `activity/`, `profile/` | Users and Activity (admins), Profile (everyone) |
| `src/pages/others/landing/` | `/welcome`, for signed-out visitors |
| `src/pages/others/auth/` | Sign in and sign up |
| `src/lib/api.ts` | `apiFetch()` for JSON and `apiDownload()` for files: the only ways to call the backend, sharing one request, refresh and error path |
| `src/lib/types.ts` | The backend's JSON shapes, mirroring `app/schemas.py` |
| `src/lib/limits.ts` | Input limits, mirroring `app/schemas.py` |
| `src/contexts/` | Auth (current user, sign in/out) and theme (light/dark) |

### Data fetching

TanStack Query handles all server data: `useQuery` to read, `useMutation` to
change. Query keys are `["me", token]`, `["clubs", "list", filters]` (every
club list: status, search, sort and page; built by `clubPageQuery`),
`["clubs", id]`, `["clubs", id, "requirements"]`, `["clubs", id, "events"]`,
`["clubs", id, "comments"]` (an infinite query: Show older comments),
`["requests", "list", filters]`, `["requests", id]`, `["users", "list",
filters]` and `["activity", filters]`.
Every club change goes through `useClubMutation`, which invalidates `["clubs"]`
so all club data refetches. Confirmation toasts (sonner) come from one place:
`createQueryClient()` (`src/lib/query-client.ts`) gives the `QueryClient` a
`MutationCache` whose `onSuccess` shows `mutation.meta.successMessage`, so a
mutation states its message and no component calls `toast` for success. The
tests build their client with the same function, so toasts are tested too.
`successMessage` may be a function of the mutation's variables ("Ada is now
Admin"). 4xx errors are not retried; 5xx and network errors retry up to
three times.

### Sessions and 401s

All 401 handling is in two places:

1. `apiFetch`: a 401 on a request that carried a token means the access token
   expired. It calls `/api/auth/refresh` once and retries. If the refresh fails
   too, it clears the token and dispatches a `session-expired` window event.
2. `AuthProvider`: listens for that event and signs out locally, clearing the
   token and the query cache. `RequireAuth` then sends the user to `/signin`
   (or, from `/`, to the landing page at `/welcome`).

An event is used because `apiFetch` is a plain module with no access to React
state; the auth context owns sign-out.

### Screens

| URL | Who | Page |
| --- | --- | --- |
| `/welcome` | anyone | Landing page: what the product does, sign in, sign up. A signed-out visit to `/` comes here |
| `/signin`, `/signup` | signed out | Sign in; register as a club lead |
| `/` | leads, admins | `clubs-page.tsx`: a lead's own clubs, or every club for an admin with status counts, status tabs and a name search. Status, search, sort and page are in the URL (`?status=&q=&sort=&order=&page=`); the column headers sort |
| `/clubs/new` | club leads | `new-club-page.tsx` |
| `/clubs/:clubId` | owner, or an admin once submitted | `club-detail-page.tsx`: Overview (details, requirements, actions, discussion, history) and Requests (`?tab=requests`: the club's requests, New request for the lead of an approved club) |
| `/clubs/:clubId/requests/new`, `/requests/:id/edit` | the club's lead | Funding (line items, live total) or room booking (room, date, times) |
| `/requests/:id` | lead, admins, finance (funding) | Details, the approval steps with who/when/note, exactly the viewer's `allowed_actions`, history |
| `/review` | admins, finance approvers | Clubs waiting for review (admins), and requests awaiting the viewer's role, oldest first. Finance approvers land here |
| `/users` | admins | Search, role filter, change a role |
| `/activity` | admins | Every event, newest first; click a person or club to filter by it; type and date filters |
| `/profile` | everyone | Change name and password |

The backend enforces every rule; the UI only hides buttons that would be
refused, and shows the backend's message when something is.

Every list pages through 20 clubs at a time, and every empty list says why
and offers a next step (create a club, clear the filters, go to the first page).
Lists keep the previous page as placeholder data (so the pager and counts
don't jump) but show skeleton rows over it while the next page loads, so a
stale page is never presented as current. Reject and request-changes take a
second, explicit confirmation that repeats the note: both notify the lead and
reject is final. Below the `md` breakpoint the clubs table drops its secondary
columns rather than scrolling sideways.

## Deployment

The `Dockerfile` builds the frontend in a Node stage, then copies
`frontend/dist` into a Python image that runs `alembic upgrade head` and
uvicorn. `render.yaml` deploys that image as one Render web service and a
free Render Key Value (Redis) instance for the cache and the login limit; the
database is Neon Postgres. See [docs/deployment.md](docs/deployment.md) for the steps.

## Scaling on one machine

### The app is stateless

Every piece of shared state is in Postgres (all data, refresh tokens) or
Redis (cached schedules, login counters). What each process holds in memory
is per-process by design and safe to have one of per worker:

| In-process state | Where | What it is | Kept, because |
| --- | --- | --- | --- |
| SQLAlchemy engine and pool | `database.py` | Up to 15 connections | Connections can't be shared between processes |
| `LimitApiConcurrency` semaphore | `main.py` | 15 slots | It guards this process's pool; each worker has its own pool, so its own limit |
| Redis client | `cache.py` | A connection pool | Holds connections, not data |
| `settings` | `core/config.py` | Read once from the environment | Read-only |

Nothing else: no session store (access tokens are JWTs, refresh tokens are
rows), no in-process cache. The login limit is the one feature that
counts across requests, and it was built in Redis (`login_limit.py`) so that
every worker sees one count; an in-process counter would let each worker
allow its own ten attempts.

**Startup runs once.** The Dockerfile runs `alembic upgrade head` and only
then `exec`s uvicorn, which then starts the workers, so migrations run once
per container start, never per worker. The app has no startup hook, and
seeding is a CLI command an operator runs.

### Workers

uvicorn reads its worker count from `WEB_CONCURRENCY` (default 1), so no app
setting was added. Each worker is a separate Python process with its own
interpreter, so the workers run Python in parallel, which threads in one
process can't (the GIL).

- **Production (Render free: 0.1 CPU, 512 MB): 1 worker.** A worker used
  about 160 MB under load locally, so memory would fit three, but 0.1 CPU is
  a tenth of one core: a second process would only share the same CPU time,
  adding memory and connections for no throughput. On a bigger instance,
  set `WEB_CONCURRENCY` to its core count.
- **Connections.** Each worker may open 15 Postgres connections, so
  `workers × 15` must stay under Postgres's `max_connections` (100 by
  default): 4 workers need 60.

### How it was measured

The first load tests ran the app, Postgres, Redis and k6 on one laptop's
shared cores: identical runs differed by about 30%, and adding workers mostly
moved CPU from one tier to another (`load/results/w*-vu*.txt`, with `top`
snapshots in the matching `.top.txt`). The measurements below (raw results in
`load/results/pinned/`) use
`load/docker-compose.pinned.yml` instead: each tier on its own vCPUs in the
Docker VM (app 0–3, Redis 4, Postgres 5–7, k6 8–9), the generated dataset
copied fresh for every run, and a fixed arrival rate (`RATE`), so a slow
configuration can't lower its own load. `load/run-pinned.sh` records each
container's CPU mid-run: k6 never passed 28% of its 200%, so the runs measure
the app, not the load generator. Repeat runs agreed within a few percent,
except at a configuration's limit: two workers sustained 300 iterations/s in
one pass and not in the other, so its limit is reported as a range.

### Bottlenecks found

- **Not the event loop.** Every route and dependency is a plain `def`, so
  FastAPI runs them in its threadpool; no `async def` route calls the
  synchronous session or other blocking code (the only `async def` code is
  two middlewares that only await). On the shared laptop, one worker's
  process sat at 95% of a core while Postgres used 3%: one process runs
  Python on one core at a time (the GIL), which more workers address.
- **The activity log's count.** Every activity page ran an exact `count()`
  of the matching events: 33 ms at 231,000 events and 93 ms at 1.0 million,
  with a parallel scan per call; an offset page also read every row before
  it. Under load at 1M events Postgres saturated (303% of its 300%) and every
  endpoint queued behind it. Cursor paging (see the activity log above)
  replaced it: 0.05 ms at any depth and either size.
- **A harness bug, not an app one: no planner statistics.** `seed-load` ran
  `ANALYZE` in a transaction that was never committed, so the generated
  database had no statistics. The planner guessed 312 requests awaiting an
  admin instead of 7,247 and sorted them all (17.8 ms) instead of walking
  `idx_requests_awaiting_updated` (0.34 ms with statistics). A real database
  has statistics from autovacuum. No index was missing.
- **A harness limit: Docker's 64 MB `/dev/shm`.** Parallel queries for the
  old count at 1M events failed with "could not resize shared memory
  segment" (3% of requests). The pinned Postgres gets 1 GB.

### Workers, measured

With p95 under 100 ms, no errors and no dropped iterations as "sustained",
one worker sustained 690 req/s, two 830–1,037 and four about 1,240
(`load/results/pinned/capacity.txt`, `capacity-high.txt`).
That is 1.8× for four times the workers. At four workers the app's four
vCPUs were the limit (371–376% used) while Postgres had headroom. Scaling is
below linear because one worker already uses more than one core (its threads
spend time in C code outside the GIL: up to 132%), and because CPU per
request rose with more workers (about 0.5% of a vCPU per iteration per
second with one worker, 0.9% with four). The second wasn't isolated; more
threads on the same vCPUs, and vCPUs sharing the host's cores with other
programs, are the likely causes.

### The cache, measured

The room-schedule cache stays, for what it measurably does: under a
read-heavy mix (90% reads, most on twelve hot room-days, 10% booking
writes) it served 86% of schedule reads from Redis and cut Postgres queries
by 27% (1,094 to 799 per second at 400 req/s;
`load/results/pinned/cache-{off,on}-{1,2}.txt`). The p95 of a schedule read
didn't change (1.85–1.90 ms off, 1.85–1.87 ms on); the mean fell from
1.50–1.53 to 1.25 ms. The gain is small because the query is one GiST
index lookup and a cached read still loads the user for authentication. The
cache would matter when Postgres is the bottleneck, which it isn't here.

### ADR: stateless app, scaled by workers, not replicas

- **Decision.** The app keeps no shared state in memory: all of it lives in
  Postgres and Redis. It scales on one machine by running more uvicorn
  workers, not by running several replicas behind a load balancer.
- **Why.** Workers already use every core of one machine, and the production
  instance is one free Render service with a tenth of a core. Replicas would
  add a load balancer, and more instances to deploy and pay for, without
  adding CPU this deployment would use.
- **Rejected.** Replicas behind a load balancer; sticky sessions; an
  in-process login counter or cache.
- **To move to replicas, nothing in the app changes.** Replicas share state
  the same way workers do, through Postgres and Redis. The deployment would
  add a load balancer (Render does this when the instance count is raised)
  and keep `replicas × workers × 15` connections under Postgres's limit, or
  put a connection pooler (Neon's pooled endpoint) in front of it.

## Decisions and why

| Decision | Why | Rejected alternative |
| --- | --- | --- |
| One service serves the API and the built frontend | Same origin: no CORS, and the `SameSite=strict` refresh cookie just works | A separate static host plus CORS and a cross-site cookie |
| API under `/api`, no proxy rewrite | Identical paths in development and production | Rewriting `/api` away in Vite, which only exists in development |
| Row lock on the club for every write | Simple and correct at this scale; one rule covers every write | Optimistic version columns, which need retry logic in every caller |
| Domain exceptions + one handler | Services stay free of HTTP; status codes are decided in one place | `HTTPException` raised from services |
| Refresh token in an `httpOnly` cookie, access token in `localStorage` | Short-lived access tokens limit the damage of XSS; the long-lived token is out of reach of scripts | Access token in memory only, which needs a refresh on every page load |
| Append-only history enforced by the database | No code path, or manual query, can rewrite what happened | Trusting the application not to update events |
| `event_type` is a string column, named by a Python `EventType` enum | Its vocabulary grows with each feature; a string costs no migration per value, the enum keeps code and the activity filter honest | A Postgres enum (a migration per value) |
| Sort as `sort` + `order` query params, `id` as tiebreak | Every column sorts both ways with one rule; stable paging | One enum value per column and direction (`oldest`/`newest`), which doubles with each column |
| Toasts from the `MutationCache`, by `meta.successMessage` | One place raises every confirmation; components only state the message | `toast()` calls in every `onSuccess` |
| Confirmation step inside the note dialog | Repeats the note before a hard-to-undo action, with no second modal | A separate confirm modal stacked on the note dialog |
| One `events` table for clubs, comments, role changes and requests | One append-only log: the activity log is a query, not a second log to keep in sync | A table per kind, or a separate audit log written alongside |
| Comments are `comment_posted` events | They are permanent and need exactly what an event has (who, when, text, club); the thread and the activity log read one table | A `comments` table plus an event per comment |
| A role change is an event about a user (`subject_user_id`, check constraint) | It belongs in the activity log but has no club | Leaving role changes out of the history |
| Offset paging everywhere but the activity log, comments deduped by id | One paging scheme for the lists, which stay small (thousands of rows, an indexed count in a few ms); a comment posted mid-scroll can only repeat, and the dedupe hides that | Cursor paging for every list, which loses "of N" and page numbers where they are cheap |
| Cursor paging for the activity log, cursor = the last event's id | The log grows with every action in the app; an exact count of every match cost 33 ms (32.7) at 231,000 events and an offset page reads every row before it. A cursor page costs the same at any depth and size. The id alone is the cursor because events are append-only: the row it names always exists | Offset + count (measured: grows with the log); an estimated count from the planner (wrong after filters); an opaque `(created_at, id)` token (more to encode and validate for the same query) |
| CSV rendered in the router, cells starting `= + - @` prefixed with `'`, UTF-8 BOM | CSV is a transport format; names are user input that Excel would run as formulas; Excel needs the BOM for non-ASCII | Rendering in the service; a CSV library |
| Wrong current password is 403 | A 401 would make the frontend refresh and sign the user out | 401, or 400 with a new exception type |
| Drafts are private to their lead (clubs and requests) | A draft is work in progress; reviewers see it once it is submitted. One rule per entity, used by both the row check and the list filter | Letting admins browse drafts |
| One request engine; types are data (details model + approval roles) | A new type adds fields and steps, not a new workflow, routes or UI states | A table and workflow per request type |
| Club registration stays its own workflow | It creates the club and has per-document review, which no request has | Making registration a request type |
| `awaiting_role` stored on the request | The review queue becomes one indexed query; a check constraint keeps it consistent with the status | Computing the current step per row from approvals |
| Approval rows unique per `(request, round, step)` | The database refuses a second approval of a step; a new round after changes keeps old approvals on record | Status flags per step on the request |
| `allowed_actions` in the response | The UI never re-implements the rules; the same table that enforces them lists them | Mirroring the state machine in TypeScript |
| Booking range on the request row | The exclusion constraint's `WHERE status IN (...)` must read the request's status in the same row | A `bookings` table, whose status would need syncing with the request's |
| Exclusion constraint for double booking | The database guarantees it under any concurrency or code path | Check-then-insert in the service, which races |
| Room row lock before booking writes | Racing bookings queue instead of deadlocking on each other's constraint checks; the 20-way test proves one wins | Retrying on deadlock |
| Money in integer cents | Exact sums; no float rounding | `Numeric`/`Decimal`, which also works but complicates JSON and the frontend |
| Cache only the room schedule | The only read that is identical for every user, read-heavy and changed through one write path (`_commit`); per-user lists (clubs, requests) would need a key per user and risk serving one user's data to another | Caching the admin activity log (cleared by every action in the app) or `/rooms` (rooms only change through migrations, and the query is already trivial) |
| Delete the key after the commit; 60 s TTL | Deleting before the commit lets a concurrent reader re-cache the old rows; the TTL bounds the remaining race and a failed delete | Write-through (updating the cached list on each write duplicates the query's logic) |
| Redis optional, errors are a miss | Postgres has every answer; a cache must not add an outage | Failing requests when Redis is down |
| One key per room and campus day | At the designed scale a room has over a thousand upcoming bookings; the form needs one day's. A booking covers at most two days, so a write clears at most four keys (old and new) | The whole upcoming schedule per room (about 80 KB per read at scale); arbitrary time ranges, whose keys no write could find to delete |
| Day boundaries in the campus time zone | Every user of a day shares one key; the rooms are on campus | The browser's time zone, which splits one day into a key per zone |
| fakeredis in tests | Tests stay one `pytest` against Postgres with no Redis to run; fakeredis implements the commands used | A Redis service in CI and locally |
| Admit one API request per pool connection | Makes the threadpool deadlock impossible: an admitted request always finds a free connection, so no thread waits on the pool | A bigger pool (moves the threshold, doesn't remove it); async `get_db` (tried: `get_current_user` still holds the connection between steps); rewriting every route as async |
| Login limit in Redis, fixed window, keyed by IP and email | Correct across worker processes (one atomic counter); a counter and an expiry are all there is to explain | An in-process counter (each worker would allow its own 10); a sliding window (a sorted set per key, for a burst that doesn't matter at this limit) |
| A second login counter per email alone, 50 per 15 minutes | The client IP comes from a header the client can write, so the per-IP counter can be dodged; a per-email cap holds however the address is reported. Costs a lockout anyone can trigger for 15 minutes | Trusting only the rightmost `X-Forwarded-For` hop (depends on Render's proxy behaviour, not verified); a per-email lockout alone (one guesser from one address would lock the owner out after 10) |
| Login limit fails open | A Redis outage must not stop every user signing in; Argon2 still slows each guess | Failing closed (Redis down = nobody can sign in) |
| Worker count from `WEB_CONCURRENCY` | uvicorn's standard variable: no app setting, one value per environment | A worker setting in `config.py`, or gunicorn as a process manager |
| Keep the room-schedule cache after measuring it | It took 27% of queries off Postgres under a read-heavy mix, p95 unchanged and the mean schedule read 1.53 → 1.25 ms; no other read was expensive enough to cache once the activity count was gone | Caching the activity log's first page (every action in the app invalidates it); removing the cache (it is cheap and correct) |
| Measure on pinned vCPUs, at a fixed arrival rate | Shared cores made identical runs differ by 30% and let one tier take another's CPU; a fixed rate means a slow configuration gets the same load, so "sustained" is comparable | A closed model with fixed virtual users (throughput capped by think time); k6 on a second machine (not needed: k6 used under 28% of its CPUs) |
| Rooms seeded by their migration | Every environment needs them; no admin UI exists for rooms yet | Seeding rooms only in `seed-demo` |
