# Club Operations Platform v3 (privacy, rename, cache, load test, demo) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish draft privacy in the activity log, rename the product, add an optional Redis cache on a new room-schedule endpoint the booking form uses, measure it with k6, turn the README into a product page and record a demo video.

**Architecture:** Same layering (routers → services → SQLAlchemy). A new `app/cache.py` wraps an optional Redis client (no-op without `REDIS_URL`, Redis errors degrade to a miss). `services/requests.py` reads room schedules cache-aside and clears a room's key after every committed booking write.

**Tech Stack:** FastAPI, SQLAlchemy, Postgres, redis-py, fakeredis (tests), React + TanStack Query, k6, Playwright.

**Spec:** the user's request of 2026-11-27 (items 1–6), plus the decision to cache a new `GET /api/rooms/{room_id}/bookings` (taken slots, start/end only) used by the booking form.

## Global Constraints

- Product name: "Club Operations Platform". Don't rename the git repo or database names.
- Cache: cache-aside, TTL, invalidated on booking submit, update, approve, reject, cancel. App works with `REDIS_URL` unset.
- Availability returns start and end only, no club names.
- Each non-obvious decision gets a one-line "why" in ARCHITECTURE.md.
- Load-test numbers reported as measured; no tuning for nicer numbers.

## Review Focus

- A role-change event (no club, no request) must still appear after the draft filter (outer joins give NULL status).
- A club in `changes_requested` was submitted before: its events stay visible.
- A booking moved to another room clears both rooms' schedules.
- Unknown room id → 404, and is never cached.
- Redis configured but unreachable → requests still succeed (cache miss).

---

### Task 1: Activity log hides unsubmitted clubs and requests

**Files:** Modify `app/services/activity.py`; Test `tests/test_draft_privacy.py`.

- [ ] Test `test_the_activity_log_hides_drafts_until_submitted`: a drafting club's `created` event and a draft request's `request_created` event are absent from `/api/activity` (items and total); a role-change event is present; after submit both appear.
- [ ] Run, see it fail. Filter `Clubs.status IS NULL OR != drafting` and `Request.status IS NULL OR != draft`. Run area tests. Commit.

### Task 2: Rename to Club Operations Platform

**Files:** `frontend/index.html`, `app-logo.tsx`, `page-meta.tsx`, landing, sign-in/up, 404 page, their tests, `tests/test_frontend_serving.py`, `pyproject.toml`/`uv.lock`, `frontend/package.json`/lock, `render.yaml`, README, ARCHITECTURE.md. Run the touched frontend tests. Commit.

### Task 3: Room schedule endpoint, cached

**Files:** Create `app/cache.py`, `tests/test_room_schedule.py`; Modify `app/core/config.py` (`REDIS_URL: str | None = None`), `app/services/requests.py`, `app/routers/requests.py`, `app/schemas.py` (`BookedSlotOut`), `pyproject.toml` (`redis`, dev `fakeredis`), `docker-compose.yml`, `.env.example`, README env table, ARCHITECTURE.md.

**Interfaces:**
- `app.cache.get_json(key: str) -> Any | None`, `set_json(key: str, value: Any, ttl_seconds: int) -> None`, `delete(key: str) -> None`; module attribute `client: redis.Redis | None`.
- `services.requests.list_room_schedule(db, room_id) -> list[BookedSlot]` (`BookedSlot(starts_at, ends_at)`), upcoming holding bookings ordered by start; key `room-schedule:{room_id}`, TTL 60 s.
- `GET /api/rooms/{room_id}/bookings` → `list[BookedSlotOut]` for any signed-in user.

- [ ] Tests: lists only holding, upcoming bookings without names; 404 for unknown room; second read served from cache (row inserted behind the cache's back is not seen); submit / update (both rooms on a move) / approve / reject / cancel clear the key; works with `client = None`; works when Redis raises.
- [ ] Implement, run `tests/test_room_schedule.py` and booking tests. Commit.

### Task 4: Booking form shows taken slots

**Files:** `frontend/src/pages/main/requests/booking-fields.tsx`, `frontend/src/lib/request-types.ts` (`BookedSlot`), test in `new-request-page.test.tsx`.

- [ ] Test: choosing a room and a date lists that day's taken times ("Taken: 10:00–11:00"); a day with none says the room is free. Implement with `useQuery(["rooms", roomId, "bookings"])`, filtering slots overlapping the chosen local day. Commit.

### Task 5: k6 load test and results

**Files:** Create `load/club-traffic.js`, `load/README` section in main README. Run against `uvicorn app.main:app` (as the Dockerfile) on seed-demo data, cache off then on; hit rate from Redis `INFO stats`. Commit script + results.

### Task 6: Demo recording

**Files:** Create `demo/record-demo.mjs`, `docs/demo.webm`. Uses `@playwright/test` from `frontend/node_modules` via `createRequire`. Flow: lead files booking → second club refused for same slot → admin approves → funding request admin then finance → activity log. Commit.

### Task 7: README product page, final checks, review

- [ ] README top: name + pitch, CI + coverage badges, demo link/video placeholders, hero screenshot, headline numbers, Mermaid diagram; rest below.
- [ ] `make lint`, `make test`, coverage; requesting-code-review on the branch diff; verification-before-completion.
