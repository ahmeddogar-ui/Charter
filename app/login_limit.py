"""Login rate limiting, kept in Redis so every worker process shares one count.

A fixed window: the first attempt for a client IP and email starts a counter
that expires after LOGIN_WINDOW_SECONDS, and attempts past MAX_LOGIN_ATTEMPTS
in that window are refused. A sliding window would stop a burst straddling
two windows (up to twice the limit in a short time), but needs a sorted set
per key; at ten attempts per fifteen minutes the burst doesn't matter.

Without Redis (development, tests) or when Redis fails, logins are allowed:
a Redis outage must not lock everyone out, and Argon2 still makes each guess
slow."""

import logging

import redis

from app import cache  # the app's one Redis connection
from app.exceptions import TooManyRequests

logger = logging.getLogger(__name__)

MAX_LOGIN_ATTEMPTS = 10
LOGIN_WINDOW_SECONDS = 15 * 60


def count_login_attempt(client_ip: str, email: str) -> None:
    """Counts one attempt; raises TooManyRequests past the limit. `email` must
    already be normalised, so one account has one counter."""
    if cache.client is None:
        return
    key = f"login-attempts:{client_ip}:{email}"
    try:
        # One transaction, so a counter never exists without its expiry.
        # INCR is atomic: workers racing on one key each get their own count.
        pipeline = cache.client.pipeline(transaction=True)
        pipeline.incr(key)
        pipeline.expire(key, LOGIN_WINDOW_SECONDS, nx=True)
        attempts, _ = pipeline.execute()
    except redis.RedisError:
        logger.warning("Login rate limit unavailable for %s", key, exc_info=True)
        return
    if attempts > MAX_LOGIN_ATTEMPTS:
        raise TooManyRequests("Too many sign-in attempts. Try again later.")
