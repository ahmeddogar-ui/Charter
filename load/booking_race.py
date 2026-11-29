"""Prove no double booking at scale: RACERS leads submit overlapping bookings of
one room at the same moment, over real HTTP, and exactly one wins.

Each racer drafts a booking first (drafts hold no slot), opens its own TCP
connection, then waits at a barrier; all submits are released together. The
Postgres exclusion constraint must let one through (200) and turn every other
into a clean 409, with no 5xx and no deadlock. Postgres is then asked directly.

Needs the seed-load dataset (`python -m app.cli seed-load`) behind a running app:

    DATABASE_URL=postgresql://localhost:5432/club_setup_tool_load \\
    BASE_URL=http://localhost:8000 RACERS=500 uv run python load/booking_race.py

Logs in once only: logins are rate limited. Exits non-zero if a check fails.
"""

import asyncio
import os
import random
import sys
import time
from datetime import UTC, datetime, timedelta

import httpx
import psycopg2

BASE_URL = os.environ.get("BASE_URL", "http://localhost:8000")
DATABASE_URL = os.environ["DATABASE_URL"]
RACERS = int(os.environ.get("RACERS", "500"))

LEAD_EMAIL = "load-lead@example.com"
LEAD_PASSWORD = "load-password"
DAYS_AHEAD_MIN, DAYS_AHEAD_MAX = 300, 700
CORE_START_HOUR = 2
BOOKING_LENGTH = timedelta(hours=2)
# Racer i starts i % SHIFT_SPAN_MINUTES minutes after the core start, so the
# ranges differ but all overlap the last hour of the earliest booking.
SHIFT_SPAN_MINUTES = 60
DRAFT_CONCURRENCY = 10
REQUEST_TIMEOUT_SECONDS = 120.0
# Backends report stats to pg_stat_database at most once a second.
STATS_FLUSH_WAIT_SECONDS = 2
HOLDING = "('submitted', 'in_review', 'changes_requested', 'approved')"


def count_holding_in_window(
    cursor, room_id: int, start: datetime, end: datetime
) -> int:
    cursor.execute(
        f"SELECT count(*) FROM requests WHERE room_id = %s AND status IN {HOLDING}"
        " AND booked_during && tstzrange(%s, %s)",
        (room_id, start, end),
    )
    return cursor.fetchone()[0]


def count_overlapping_pairs(cursor, room_id: int) -> int:
    cursor.execute(
        f"SELECT count(*) FROM requests a JOIN requests b ON a.id < b.id"
        f" AND a.room_id = b.room_id AND a.booked_during && b.booked_during"
        f" WHERE a.room_id = %s AND a.status IN {HOLDING} AND b.status IN {HOLDING}",
        (room_id,),
    )
    return cursor.fetchone()[0]


def read_deadlocks(cursor) -> int:
    cursor.execute(
        "SELECT deadlocks FROM pg_stat_database WHERE datname = current_database()"
    )
    return cursor.fetchone()[0]


async def create_draft(client, semaphore, club_id, room_id, starts_at) -> int:
    details = {
        "request_type": "room_booking",
        "room_id": room_id,
        "starts_at": starts_at.isoformat(),
        "ends_at": (starts_at + BOOKING_LENGTH).isoformat(),
    }
    async with semaphore:
        response = await client.post(
            f"/api/clubs/{club_id}/requests",
            json={"title": "Booking race", "details": details},
        )
    response.raise_for_status()
    return response.json()["id"]


async def race_submit(request_id: int, headers: dict, barrier: asyncio.Barrier):
    limits = httpx.Limits(max_connections=1)
    async with httpx.AsyncClient(
        base_url=BASE_URL,
        headers=headers,
        limits=limits,
        timeout=REQUEST_TIMEOUT_SECONDS,
    ) as client:
        (
            await client.get("/health")
        ).raise_for_status()  # opens this racer's connection
        await barrier.wait()
        response = await client.post(f"/api/requests/{request_id}/submit")
    return response.status_code, response.text, time.perf_counter()


async def main() -> int:
    async with httpx.AsyncClient(
        base_url=BASE_URL, timeout=REQUEST_TIMEOUT_SECONDS
    ) as setup:
        login = await setup.post(
            "/api/auth/login", data={"username": LEAD_EMAIL, "password": LEAD_PASSWORD}
        )
        login.raise_for_status()
        headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
        setup.headers.update(headers)
        clubs_response = await setup.get("/api/clubs?status=approved&limit=1")
        clubs_response.raise_for_status()
        clubs = clubs_response.json()["items"]
        rooms_response = await setup.get("/api/rooms")
        rooms_response.raise_for_status()
        room_id = random.choice(rooms_response.json())["id"]

        day = datetime.now(UTC).date() + timedelta(
            days=random.randint(DAYS_AHEAD_MIN, DAYS_AHEAD_MAX)
        )
        core_start = datetime(day.year, day.month, day.day, CORE_START_HOUR, tzinfo=UTC)
        window_end = core_start + timedelta(minutes=SHIFT_SPAN_MINUTES) + BOOKING_LENGTH

        connection = psycopg2.connect(DATABASE_URL)
        connection.autocommit = True
        cursor = connection.cursor()
        if count_holding_in_window(cursor, room_id, core_start, window_end):
            print(f"room {room_id} already has a booking on {day}; run again")
            return 1

        semaphore = asyncio.Semaphore(DRAFT_CONCURRENCY)
        starts = [
            core_start + timedelta(minutes=i % SHIFT_SPAN_MINUTES)
            for i in range(RACERS)
        ]
        request_ids = await asyncio.gather(
            *(
                create_draft(setup, semaphore, clubs[0]["id"], room_id, start)
                for start in starts
            )
        )

    deadlocks_before = read_deadlocks(cursor)
    barrier = asyncio.Barrier(RACERS + 1)
    racers = [
        asyncio.create_task(race_submit(i, headers, barrier)) for i in request_ids
    ]
    await barrier.wait()
    released_at = time.perf_counter()
    results = await asyncio.gather(*racers)
    duration = max(finished for _, _, finished in results) - released_at

    await asyncio.sleep(STATS_FLUSH_WAIT_SECONDS)
    statuses = [status for status, _, _ in results]
    conflicts_clean = all(
        "already booked" in text for status, text, _ in results if status == 409
    )
    holding = count_holding_in_window(cursor, room_id, core_start, window_end)
    overlaps = count_overlapping_pairs(cursor, room_id)
    new_deadlocks = read_deadlocks(cursor) - deadlocks_before
    connection.close()

    other = {status: statuses.count(status) for status in set(statuses) - {200, 409}}
    print(f"room {room_id}, {core_start:%Y-%m-%d %H:%M} to {window_end:%H:%M} UTC")
    print(
        f"{RACERS} submits in {duration:.2f}s: 200={statuses.count(200)}"
        f" 409={statuses.count(409)} other={other}"
    )
    checks = {
        "exactly one 200": statuses.count(200) == 1,
        "all others 409 'already booked'": statuses.count(409) == RACERS - 1
        and conflicts_clean,
        "no 5xx": not any(status >= 500 for status in statuses),
        f"one holding booking in window (got {holding})": holding == 1,
        f"no overlapping holding bookings (got {overlaps})": overlaps == 0,
        f"no new deadlocks (got {new_deadlocks})": new_deadlocks == 0,
    }
    for name, passed in checks.items():
        print(f"{'PASS' if passed else 'FAIL'}  {name}")
    return 0 if all(checks.values()) else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
