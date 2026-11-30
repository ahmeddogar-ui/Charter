"""At most one API request per database connection runs at once; see
LimitApiConcurrency in app/main.py for the deadlock this prevents."""

import asyncio

from app.database import DB_CONNECTIONS
from app.main import LimitApiConcurrency


def run_concurrently(path: str, requests: int) -> int:
    """The most requests the wrapped app saw at the same time."""
    running = 0
    most = 0

    async def slow_app(scope, receive, send):
        nonlocal running, most
        running += 1
        most = max(most, running)
        await asyncio.sleep(0.01)
        running -= 1

    limited = LimitApiConcurrency(slow_app)

    async def fire():
        scope = {"type": "http", "path": path}
        await asyncio.gather(*(limited(scope, None, None) for _ in range(requests)))

    asyncio.run(fire())
    return most


def test_api_requests_wait_for_a_connection_slot():
    assert run_concurrently("/api/clubs", DB_CONNECTIONS * 3) == DB_CONNECTIONS


def test_other_paths_are_not_limited():
    assert run_concurrently("/assets/app.js", DB_CONNECTIONS * 3) == DB_CONNECTIONS * 3
