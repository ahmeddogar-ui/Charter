# Development

## Run it without Docker

You need Postgres, [uv](https://docs.astral.sh/uv/) and Node (the version in
`frontend/.nvmrc`). Redis is optional.

```sh
cp .env.example .env                 # then check DATABASE_URL and set SECRET_KEY
createdb club_setup_tool
uv sync && uv run alembic upgrade head && uv run python -m app.cli seed-demo
cd frontend && npm ci && npm run build && cd ..
uv run uvicorn app.main:app          # http://localhost:8000
```

`seed-demo` creates the demo accounts listed in the README, 32 clubs in every
status, and funding and room-booking requests in every status. To make your
own account an admin: `uv run python -m app.cli make-admin you@example.com`.

For hot reload, run the API and Vite's dev server instead of the last two
lines:

```sh
uv run uvicorn app.main:app --reload     # API on http://localhost:8000
cd frontend && npm run dev               # app on http://localhost:5173
```

## Tests and checks

```sh
createdb club_setup_tool_test
createdb club_setup_tool_e2e_test
cd frontend && npx playwright install chromium && cd ..

make test        # backend, frontend and end-to-end: what CI runs
make lint        # every static check CI runs
```

[TESTING.md](../TESTING.md) covers the test layers, single-test commands and
conventions. The load tests are in [`load/`](../load/), and their results in
[performance.md](performance.md).

## Screenshots and trailer

The README's screenshots, trailer and GIF are generated from the running
app; see [demo/README.md](../demo/README.md).
