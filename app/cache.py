"""An optional Redis cache for JSON values. Without REDIS_URL every read is a
miss and writes do nothing, so the app runs the same, only uncached. A Redis
error is logged and treated the same way: the cache must never take the app
down, because Postgres still has every answer."""

import json
import logging
from typing import Any

import redis

from app.core.config import settings

logger = logging.getLogger(__name__)

# Fail over to Postgres quickly instead of holding a request on a dead Redis.
SOCKET_TIMEOUT_SECONDS = 0.5

client: redis.Redis | None = (
    redis.Redis.from_url(
        settings.REDIS_URL,
        decode_responses=True,
        socket_timeout=SOCKET_TIMEOUT_SECONDS,
        socket_connect_timeout=SOCKET_TIMEOUT_SECONDS,
    )
    if settings.REDIS_URL
    else None
)


def get_json(key: str) -> Any | None:
    if client is None:
        return None
    try:
        cached = client.get(key)
    except redis.RedisError:
        logger.warning("Cache read failed for %s", key, exc_info=True)
        return None
    return None if cached is None else json.loads(cached)


def set_json(key: str, value: Any, ttl_seconds: int) -> None:
    if client is None:
        return
    try:
        client.set(key, json.dumps(value), ex=ttl_seconds)
    except redis.RedisError:
        logger.warning("Cache write failed for %s", key, exc_info=True)


def delete(*keys: str) -> None:
    if client is None or not keys:
        return
    try:
        client.delete(*keys)
    except redis.RedisError:
        # The entry stays until its TTL runs out.
        logger.warning("Cache delete failed for %s", keys, exc_info=True)
