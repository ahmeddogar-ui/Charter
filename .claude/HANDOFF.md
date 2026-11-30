# Handoff: scaling, polish, Charter rebrand, trailer

## State

- Branch `v3-cache-load-demo`, from `main`. Not merged, not pushed, not deployed.
- Latest code commit: `9d443d7`. This file is committed on its own after it. No stash.
- Full check suite, run once at the end of the trailer v2 round:
  - Static checks: lint (after formatting 4 files the rename had shortened), mypy, tsc and the trailer's lint were clean.
  - Backend: 431 passed, 97.05% coverage. Frontend: 150 passed. The build passed, and `alembic check` was clean.
  - End-to-end: it **failed once**, then passed 3 times in a row. The failure's details were overwritten, so the cause is unknown. Watch for it.

## Done this round

1. **Scaling work and review fixes** (ARCHITECTURE.md "Scaling on one machine", raw numbers in `load/results/`):
   - Keyset paging for the activity log.
   - Redis login limit: 10 attempts per IP and email, and 50 per email alone.
   - Worker count set by `WEB_CONCURRENCY`.
   - Pinned-CPU load scripts.
   - Measured results: worker scaling, the cache, and a 500-way booking race.
2. **Polish:**
   - "Try the demo" section on the landing page.
   - Four README screenshots, taken by `demo/capture-screenshots.mjs`.
   - README rewritten: quick read first, then results tables, decisions and trade-offs.
   - Lived-in `seed-demo` data: 32 clubs, 8 leads, and a treasurer who owns no club.
3. **Rename to Charter** (`f0e2136`). Applied to:
   - UI title, page titles and landing page (with the subtitle "Club operations for student unions").
   - Sign-in, sign-up, 404 and the API docs title.
   - README, ARCHITECTURE.md, the package names and the `render.yaml` services (`charter`, `charter-redis`).
   - Databases and the repo keep their names.
   - `docs/superpowers/plans/` and older notes keep the old name, on purpose: they're history.
4. **Logo** (`19b9da0`). The double arch, single brand colour (`#465FFF`). Assets in `docs/brand/`:
   - the mark
   - the full logo, light and dark (the wordmark is Outfit Bold converted to outlines)
   - the favicon (SVG, 32 px and 180 px PNG).
   - Favicon: at 16 px the regular mark's gap blurs. So it's drawn on whole pixels at 16 px (strokes and gap of 2 px each) and stays clear.
   - Where it's applied: the app header, landing page, sign-in/sign-up panel (white mark there), the favicons, and the README header (`<picture>` with a dark variant). Screenshots were recaptured.
5. **Trailer v2** (`b1f2826`). Minimal style, from real recorded interactions:
   - 12 scenes, 36 s: `docs/trailer.mp4` (4.5 MB).
   - README GIF: `docs/trailer.gif` (10 s, 3.2 MB).
   - Uses the new logo and the Charter name.
   - The first, effects-heavy trailer was replaced.
6. **GitHub audit** (latest round): a fresh-eyes review agent read only the README, its images and the file tree; its findings were acted on.
   - The README now follows the requested structure. Results moved to `docs/performance.md`; local setup to `docs/development.md`; deployment and environment variables to `docs/deployment.md`; screenshots and trailer to `demo/README.md`.
   - Agent files moved out of the root into `.claude/`: `CLAUDE.md`, this `HANDOFF.md` and `plans/`.
   - Added a root MIT LICENSE, and credited TailAdmin.
   - Removed uncited load results and the stale `demo/record-demo.mjs`.
   - The GIF now ends on the finance approval.
   - Added `docs/brand/social-preview.png`.

## Left, in order

1. **Fine-tune the trailer after your review** of the stills (one per scene, in `demo/trailer/out/scenes/`, not committed). One known issue: the discussion scene scrolls slightly past the admin's name. Fixing it means changing `scrollBy` in `capture.mjs` and recording again on a fresh database.
2. **Music**, once you choose a track.
3. **Optional cleanup:** drop the local databases `club_setup_tool_trailer`, `_screens`, `_load_1m`, `_1m_run`, `_load_run` and `_demo_video`, and the stopped `club-pinned-*` containers.

## Waiting on you

- **Your review** of the trailer stills and the video.
- **Music:** a royalty-free track at `demo/trailer/public/music.mp3`.
- **Live demo URL:** the README and the end card have placeholders.

## Fragile or surprising

- **`prepare-db.sh`** briefly turns off the events table's no-edit trigger in the trailer's database only, to spread the seeded history over three weeks. It also moves request and approval times to match. Never point it at a real database.
- **Recording needs a fresh database:** both `capture.mjs` and `demo/record-demo.mjs` file the requests they show.
- **Role changes in the demo data:** someone who owns clubs can't have their role changed (the app refuses with a 409). The trailer uses Nadia Haddad, who owns none.
- **Remotion:**
  - Inside a `TransitionSeries`, `useVideoConfig().durationInFrames` is the whole video's length, not the scene's. That's why each scene takes a `seconds` prop.
  - Renders need `--timeout=120000`, because the frames are large.
  - Remotion's bundled ffmpeg lacks the `fps` and `select` filters, so for review sheets render frames with `--frames` instead.
- **Login limit:** the per-IP part trusts `X-Forwarded-For`, and how Render sets that header isn't verified. The per-email cap of 50 per 15 minutes is the real protection. Anyone can lock an account out for 15 minutes by spamming its email.
- **Admission limit:** `LimitApiConcurrency` (15 = the pool's size plus overflow) prevents the pool/threadpool deadlock. Keep it in step with `app/database.py`.
- **Production:** Render runs 1 worker on 0.1 CPU. The load numbers come from a pinned local machine, not production.

## Local state at stop

- Stopped: the app servers on ports 8000 and 8010, the `club-pinned-*` Docker containers, and Redis on 6379. Docker Desktop itself is still open.
- Postgres `max_connections` is back to 100 (it was raised to 200 for the load tests).
- The scratch copy of the old code (a git worktree) has been removed.
