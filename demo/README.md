# Screenshots and trailer

Both are generated from the running app with Playwright, so they show its
real UI and data.

## README screenshots

From a database seeded with `seed-demo`:

```sh
BASE_URL=http://localhost:8000 node demo/capture-screenshots.mjs   # writes docs/screenshots/
```

## Trailer and GIF

A [Remotion](https://www.remotion.dev) project in [`trailer/`](trailer/). Its
scenes are real interactions, recorded as 2x screencast frames plus the
cursor's path, from a fresh demo database:

```sh
demo/trailer/prepare-db.sh                    # seed-demo, history spread over three weeks
DATABASE_URL=postgresql://localhost:5432/club_setup_tool_trailer uv run uvicorn app.main:app --port 8010
cd demo/trailer && npm ci
BASE_URL=http://localhost:8010 npm run capture
npm run render                                # out/trailer.mp4
npm run render:gif                            # out/trailer.gif
```

Copy `out/trailer.mp4` and `out/trailer.gif` to `docs/` to update the README.
For music, put a track at `demo/trailer/public/music.mp3` and add
`-- --props='{"music":"music.mp3"}'` to the render command.

The trailer's database is `seed-demo` with one change: its history is spread
over three weeks, because the app stamps every event "now" and a fresh seed
would show one minute of activity.
