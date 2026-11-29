"""Login rate limiting: Redis counters per client IP and email and per email
alone, shared by every worker process (app/login_limit.py)."""

import time
from concurrent.futures import ThreadPoolExecutor

import fakeredis
import pytest

from app import cache, login_limit
from app.exceptions import TooManyRequests
from app.login_limit import (
    MAX_ATTEMPTS_PER_EMAIL,
    MAX_LOGIN_ATTEMPTS,
    count_login_attempt,
)
from tests.test_auth import login, register

EMAIL = "ada@example.com"
PASSWORD = "hunter2-hunter2"


@pytest.fixture
def server(monkeypatch):
    """One Redis server; each FakeRedis on it is a separate connection, as
    each worker process has its own."""
    server = fakeredis.FakeServer()
    monkeypatch.setattr(cache, "client", fakeredis.FakeRedis(server=server))
    return server


def fail_logins(client, attempts: int) -> None:
    for _ in range(attempts):
        assert login(client, EMAIL, "wrong-password").status_code == 401


def test_login_under_the_limit_passes(client, server):
    register(client)
    fail_logins(client, MAX_LOGIN_ATTEMPTS - 1)

    assert login(client, EMAIL, PASSWORD).status_code == 200


def test_login_over_the_limit_is_429_even_with_the_right_password(client, server):
    register(client)
    fail_logins(client, MAX_LOGIN_ATTEMPTS)

    response = login(client, EMAIL, PASSWORD)

    assert response.status_code == 429
    assert response.json()["detail"] == "Too many sign-in attempts. Try again later."


def test_the_limit_counts_an_email_in_any_case_as_one(client, server):
    register(client)
    fail_logins(client, MAX_LOGIN_ATTEMPTS)

    assert login(client, EMAIL.upper(), PASSWORD).status_code == 429


def test_another_email_has_its_own_limit(client, server):
    register(client)
    register(client, email="grace@example.com")
    fail_logins(client, MAX_LOGIN_ATTEMPTS)

    assert login(client, "grace@example.com", PASSWORD).status_code == 200


def test_the_counter_resets_after_the_window(client, server, monkeypatch):
    monkeypatch.setattr(login_limit, "LOGIN_WINDOW_SECONDS", 1)
    register(client)
    fail_logins(client, MAX_LOGIN_ATTEMPTS)
    assert login(client, EMAIL, PASSWORD).status_code == 429

    time.sleep(1.1)

    assert login(client, EMAIL, PASSWORD).status_code == 200


def test_every_counter_expires(server):
    count_login_attempt("203.0.113.7", EMAIL)

    for key in (
        "login-attempts:203.0.113.7:ada@example.com",
        "login-attempts-by-email:ada@example.com",
    ):
        assert 0 < cache.client.ttl(key) <= login_limit.LOGIN_WINDOW_SECONDS


def test_one_blocked_address_does_not_block_the_email_elsewhere(server):
    for _ in range(MAX_LOGIN_ATTEMPTS):
        count_login_attempt("203.0.113.7", EMAIL)
    with pytest.raises(TooManyRequests):
        count_login_attempt("203.0.113.7", EMAIL)

    count_login_attempt("198.51.100.4", EMAIL)


def test_rotating_addresses_on_one_email_hit_the_email_limit(server):
    for attempt in range(MAX_ATTEMPTS_PER_EMAIL):
        count_login_attempt(f"203.0.113.{attempt}", EMAIL)

    with pytest.raises(TooManyRequests):
        count_login_attempt("198.51.100.4", EMAIL)


def test_two_workers_share_one_count(server, monkeypatch):
    workers = [fakeredis.FakeRedis(server=server) for _ in range(2)]
    for attempt in range(MAX_LOGIN_ATTEMPTS):
        monkeypatch.setattr(cache, "client", workers[attempt % 2])
        count_login_attempt("203.0.113.7", EMAIL)

    monkeypatch.setattr(cache, "client", workers[1])
    with pytest.raises(TooManyRequests):
        count_login_attempt("203.0.113.7", EMAIL)


def test_simultaneous_attempts_admit_exactly_the_limit(server):
    attempts = 2 * MAX_LOGIN_ATTEMPTS

    def attempt(_: int) -> bool:
        try:
            count_login_attempt("203.0.113.7", EMAIL)
        except TooManyRequests:
            return False
        return True

    with ThreadPoolExecutor(max_workers=attempts) as pool:
        admitted = sum(pool.map(attempt, range(attempts)))

    assert admitted == MAX_LOGIN_ATTEMPTS


def test_login_works_when_redis_is_down(client, server, caplog):
    register(client)
    server.connected = False

    assert login(client, EMAIL, PASSWORD).status_code == 200
    assert "Login rate limit unavailable" in caplog.text
    assert EMAIL not in caplog.text


def test_login_is_unlimited_without_redis(client, monkeypatch):
    monkeypatch.setattr(cache, "client", None)
    register(client)
    fail_logins(client, MAX_LOGIN_ATTEMPTS + 1)

    assert login(client, EMAIL, PASSWORD).status_code == 200
