import asyncio
from collections.abc import Awaitable, Callable
from pathlib import Path

from fastapi import APIRouter, FastAPI, Request, Response
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import OperationalError
from starlette.types import ASGIApp, Receive, Scope, Send

from app.core.config import settings
from app.database import DB_CONNECTIONS, DbSession
from app.exceptions import (
    Conflict,
    DomainError,
    Forbidden,
    NotFound,
    TooManyRequests,
    Unauthorized,
)
from app.routers.activity import router as activity_router
from app.routers.auth import router as auth_router
from app.routers.clubs import router as clubs_router
from app.routers.comments import router as comments_router
from app.routers.requests import router as requests_router
from app.routers.requirements import router as requirements_router
from app.routers.users import router as users_router

# Where `npm run build` puts the React app. In development Vite serves it instead.
FRONTEND_DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"

app = FastAPI(
    title="Charter",
    docs_url="/api/docs" if settings.ENABLE_API_DOCS else None,
    openapi_url="/api/openapi.json" if settings.ENABLE_API_DOCS else None,
    redoc_url=None,
)


async def revalidate_html_pages(
    request: Request, call_next: Callable[[Request], Awaitable[Response]]
) -> Response:
    """Browsers must re-check index.html on every load: after a deploy, a cached
    copy would point at hashed asset files that no longer exist. The hashed
    assets themselves never change, so they keep normal caching."""
    response = await call_next(request)
    if response.headers.get("content-type", "").startswith("text/html"):
        response.headers["Cache-Control"] = "no-cache"
    return response


app.middleware("http")(revalidate_html_pages)


class LimitApiConcurrency:
    """Lets at most one API request per database connection run at a time;
    the rest wait here, on the event loop, holding neither a thread nor a
    connection.

    Without it the app deadlocks under load. FastAPI runs a request's sync
    dependencies (get_db, get_current_user), its handler and get_db's cleanup
    as separate steps on one 40-thread pool, and the request holds its
    connection between them. Once every thread is a new request waiting for
    a connection, the requests holding the 15 connections can't get a thread
    to finish, until the pool's 30 s timeout fails them all. A pure ASGI
    middleware, so the slot is freed only after get_db has returned the
    connection."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app
        self.slots = asyncio.Semaphore(DB_CONNECTIONS)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or not scope["path"].startswith("/api"):
            await self.app(scope, receive, send)
            return
        async with self.slots:
            await self.app(scope, receive, send)


app.add_middleware(LimitApiConcurrency)

STATUS_FOR_ERROR: dict[type[DomainError], int] = {
    NotFound: 404,
    Forbidden: 403,
    Conflict: 409,
    Unauthorized: 401,
    TooManyRequests: 429,
}


@app.exception_handler(DomainError)
def handle_domain_error(request: Request, error: DomainError) -> JSONResponse:
    status_code = STATUS_FOR_ERROR[type(error)]
    # RFC 6750: a 401 tells the client which auth scheme to use.
    headers = {"WWW-Authenticate": "Bearer"} if status_code == 401 else None
    return JSONResponse(
        status_code=status_code, content={"detail": str(error)}, headers=headers
    )


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/dbhealth")
def db_health(db: DbSession) -> JSONResponse:
    try:
        db.execute(text("SELECT 1"))
    except OperationalError:
        return JSONResponse(status_code=503, content={"status": "unavailable"})
    return JSONResponse(content={"status": "ok"})


# Everything the React app calls lives under /api, so the same paths work in
# development (through Vite's proxy) and in production (same origin).
api = APIRouter(prefix="/api")
api.include_router(auth_router)
api.include_router(clubs_router)
api.include_router(requirements_router)
api.include_router(comments_router)
api.include_router(users_router)
api.include_router(activity_router)
api.include_router(requests_router)
app.include_router(api)

# Checked only after every route above: built files as they are, index.html for
# page navigations to client-side routes (/clubs/3), and 404 for anything else.
if FRONTEND_DIST.is_dir():
    app.frontend("/", directory=FRONTEND_DIST, fallback="index.html")
