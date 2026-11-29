# Handoff: scaling, polish, Charter rebrand, trailer

## State

- Branch `v3-cache-load-demo`, from `main`. Not merged, not pushed, not deployed.
- Latest code commit: `19b9da0` (Add the Charter logo). This file is committed on its own after it.
- One stash: `stash@{0}`, "Trailer v2 WIP: screencast recorder (capture.mjs) and gitignore, untested". See "Left", step 1.
- Last full check run, before the rename and the logo:
  - Lint and mypy were clean (8 old lint warnings remain).
  - Backend: 431 passed, 97.05% coverage.
  - Frontend: 150 passed. The build and e2e (1 test) passed.
  - Trailer lint and `alembic check` passed.
- After the rename and the logo, only the affected tests were run. All 150 frontend tests passed; backend `tests/test_frontend_serving.py` passed (9).
- **The full suite hasn't been run since.**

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
5. **First trailer** (`eed7be8`). The effects-heavy style, now rejected. It's still on the README as `docs/trailer.mp4` and `docs/trailer.gif`, and it shows the **old name and logo**.
6. **GitHub audit:** none was done this session, so there's nothing to report.

## Left, in order

1. **Trailer v2, minimal and Apple-inspired, as briefed.** What it needs:
   - Solid near-black background, large readable screens, Inter, gentle motion, crossfades, captions top-left, 3–4 s scenes, about 35 s.
   - The new logo on the title and end cards.
   - Steps:
     1. Run `git stash pop`. That restores the new `capture.mjs`, which records real interactions as 2× screencast frames plus logged cursor moves into `public/clips/`. It has never been run.
     2. Run `demo/trailer/prepare-db.sh`, serve the app on port 8010 (command in the README "Trailer" section), then run the recorder. Fix any selectors that fail; the timing of each clip is printed.
     3. Rewrite `demo/trailer/src/`. The current files are the old style and read `public/shots/`, which has been deleted.
     4. Copy `docs/brand/charter-mark.svg` into `demo/trailer/public/`. The old `logo-icon.svg` there is the previous logo.
     5. Render, then export one still per scene for review.
     6. Regenerate the README GIF (about 10 s, 3–5 MB), replace `docs/trailer.mp4` and `docs/trailer.gif`, and update the README "Trailer" section (it still mentions the 120 BPM beat grid).
2. Run the full check suite once, then commit.
3. Optional cleanup: drop the local databases `club_setup_tool_trailer`, `_screens`, `_load_1m`, `_1m_run`, `_load_run` and `_demo_video`, and the stopped `club-pinned-*` containers (`docker compose -f load/docker-compose.pinned.yml down`).

## Waiting on you

- **Trailer v2 review:** you asked for one still per scene before any fine-tuning.
- **Music:** add a royalty-free track at `demo/trailer/public/music.mp3`. Render with `--props='{"music":"music.mp3"}'`.
- **Live demo URL:** the README and the trailer's end card have placeholders until it's deployed.

## Fragile or surprising

- **`prepare-db.sh`** briefly turns off the events table's no-edit trigger in the trailer's database only, to spread the seeded history over three weeks. It also moves request and approval times to match. Never point it at a real database.
- **Recording needs a fresh database:** both `capture.mjs` and `demo/record-demo.mjs` file the requests they show.
- **Role changes in the demo data:** someone who owns clubs can't have their role changed (the app refuses with a 409). The trailer uses Nadia Haddad, who owns none.
- **Remotion:**
  - Renders need `--timeout=120000`, because the stills are large.
  - Remotion's bundled ffmpeg lacks the `fps` and `select` filters, so for review sheets render frames with `--frames` instead.
  - In the old composition, a `preserve-3d` grid and a vignette drawn over the screens both greyed them. Avoid both in v2.
- **Login limit:** the per-IP part trusts `X-Forwarded-For`, and how Render sets that header isn't verified. The per-email cap of 50 per 15 minutes is the real protection. Anyone can lock an account out for 15 minutes by spamming its email.
- **Admission limit:** `LimitApiConcurrency` (15 = the pool's size plus overflow) prevents the pool/threadpool deadlock. Keep it in step with `app/database.py`.
- **Production:** Render runs 1 worker on 0.1 CPU. The load numbers come from a pinned local machine, not production.

## Local state at stop

- Stopped: the app servers on ports 8000 and 8010, the `club-pinned-*` Docker containers, and Redis on 6379. Docker Desktop itself is still open.
- Postgres `max_connections` is back to 100 (it was raised to 200 for the load tests).
- The scratch copy of the old code (a git worktree) has been removed.
