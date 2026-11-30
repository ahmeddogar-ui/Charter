# Deployment

Charter deploys as one Docker web service on [Render](https://render.com),
with Postgres on [Neon](https://neon.tech). Both have free tiers.

1. **Database:** create a Neon project and copy its connection string
   (`postgresql://…?sslmode=require`).
2. **App:** in Render, choose **New → Blueprint** and connect this repository.
   Render reads `render.yaml`, which defines the web service and a free
   Render Key Value (Redis) instance, generates `SECRET_KEY` and sets
   `SESSION_HTTPS_ONLY=true`.
3. When Render asks for `DATABASE_URL`, paste the Neon connection string.
4. Deploy. Each start runs `alembic upgrade head` before the server, so the
   tables are created on the first deploy. Render checks `/health`.
5. **Demo data (optional):** Render's free plan has no shell, so seed from your
   own machine against the Neon database:
   `DATABASE_URL='<neon connection string>' uv run python -m app.cli seed-demo`.
   The demo password is public, so anyone can then sign in as the demo admin.
   That suits a public demo; skip this step otherwise.

On the free plan the service sleeps after 15 minutes without traffic, so the
first request after that takes about a minute.

## Environment variables

| Name | Required | Default | Purpose |
| --- | --- | --- | --- |
| `DATABASE_URL` | yes | | Postgres connection string. `postgres://` is accepted and converted |
| `SECRET_KEY` | yes | | Signs JWTs; at least 32 characters. Generate with `python -c "import secrets; print(secrets.token_hex(32))"` |
| `SESSION_HTTPS_ONLY` | no | `false` | Marks the refresh cookie `Secure`. Must be `true` in production |
| `ENABLE_API_DOCS` | no | `false` | Serves interactive API docs at `/api/docs` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | no | `30` | Lifetime of an access token |
| `REFRESH_TOKEN_EXPIRE_DAYS` | no | `14` | Lifetime of a login (refresh token) |
| `ALGORITHM` | no | `HS256` | JWT signing algorithm |
| `REDIS_URL` | no | unset | Redis 7+ for the room-schedule cache and the login limit (`redis://localhost:6379/0`). Unset, nothing is cached or limited; if Redis goes down, reads fall back to Postgres and logins are allowed |
| `WEB_CONCURRENCY` | no | `1` | Number of uvicorn worker processes in the Docker image |
| `PORT` | no | `8000` | Port the Docker image listens on (Render sets it) |
| `TEST_DATABASE_URL` | tests | `postgresql://localhost:5432/club_setup_tool_test` (via `make`) | Disposable database for pytest; its name must contain `test` |
| `E2E_DATABASE_URL` | tests | `postgresql://localhost:5432/club_setup_tool_e2e_test` | Database for the Playwright run |
| `API_URL` | no | `http://localhost:8000` | Where Vite's dev server proxies `/api` |
