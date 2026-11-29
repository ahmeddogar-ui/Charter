"""Login rate limiting, kept in Redis so every worker process shares one count.

Two fixed-window counters per attempt, both expiring after
LOGIN_WINDOW_SECONDS:
- per client IP and email, at most MAX_LOGIN_ATTEMPTS: stops one address
  guessing an account without locking its owner out from elsewhere;
- per email alone, at most MAX_ATTEMPTS_PER_EMAIL: caps guesses at one account
  however many addresses they come from, or claim to come from (the client IP
  is read from X-Forwarded-For, which a client can write). The cost: anyone
  can lock an account out for the window by spamming its email.
Every attempt counts, successful ones too. A sliding window would stop a
burst straddling two windows (up to twice the limit in a short time), but
needs a sorted set per key; at these limits the burst doesn't matter.

EXPIRE ... NX needs Redis 7 or later.

Without Redis (development, tests) or when Redis fails, logins are allowed:
a Redis outage must not lock everyone out, and Argon2 still makes each guess
slow."""

import logging

import redis

from app import cache  # the app's one Redis connection
from app.exceptions import TooManyRequests

logger = logging.getLogger(__name__)

MAX_LOGIN_ATTEMPTS = 10
MAX_ATTEMPTS_PER_EMAIL = 50
LOGIN_WINDOW_SECONDS = 15 * 60


def count_login_attempt(client_ip: str, email: str) -> None:
    """Counts one attempt; raises TooManyRequests past either limit. `email`
    must already be normalised, so one account has one counter."""
    if cache.client is None:
        return
    address_key = f"login-attempts:{client_ip}:{email}"
    email_key = f"login-attempts-by-email:{email}"
    try:
        # One transaction, so a counter never exists without its expiry.
        # INCR is atomic: workers racing on one key each get their own count.
        pipeline = cache.client.pipeline(transaction=True)
        for key in (address_key, email_key):
            pipeline.incr(key)
            pipeline.expire(key, LOGIN_WINDOW_SECONDS, nx=True)
        address_attempts, _, email_attempts, _ = pipeline.execute()
    except redis.RedisError:
        logger.warning(
            "Login rate limit unavailable (client %s)", client_ip, exc_info=True
        )
        return
    if address_attempts > MAX_LOGIN_ATTEMPTS or email_attempts > MAX_ATTEMPTS_PER_EMAIL:
        raise TooManyRequests("Too many sign-in attempts. Try again later.")
