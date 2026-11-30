# Performance

How Charter behaves under load, measured on one laptop. Every number comes
from a file in [`load/results/`](../load/results/), named next to each table.
Why each change was made is in [ARCHITECTURE.md](../ARCHITECTURE.md#scaling-on-one-machine).

**Headline:** 4 workers sustained 1,242–1,245 requests per second at a p95 of
46–48 ms, with no errors.

## Setup

- **Each part on its own cores.** Docker Desktop (a 10-vCPU, 8 GB VM) runs the
  app on vCPUs 0–3, Redis on 4, Postgres 17 on 5–7 and the k6 load generator
  on 8–9 (`load/docker-compose.pinned.yml`). On shared cores, identical runs
  differed by about 30% (728 and 528 req/s, `load/results/w1-vu300-on*.txt`).
  k6 never used more than 27.5% of its two vCPUs, so it was never the limit.
- **Generated data, copied fresh for every run:** about 231,000 recorded
  actions, and a second set of 1.0 million for the paging tests. Postgres has
  its planner statistics and a 1 GB `/dev/shm`.
- **A fixed arrival rate.** k6 starts a set number of simulated visits per
  second (`load/club-traffic.js`: about 3.45 requests each, mixing reads and
  booking writes), so a slow setup can't lower its own load. Rates below are
  in requests per second.
- **"Sustained"** means p95 under 100 ms, no failed requests and no dropped
  visits, for 1 minute. Every setting ran twice; ranges cover both runs.

## Workers

`load/results/pinned/capacity.txt`, `capacity-high.txt`

| Workers | Max sustained | p95 there | The next step up |
| --- | --- | --- | --- |
| 1 | 689–691 req/s | 14.5–17.8 ms | 736 req/s: p95 1.64–1.66 s, 775–802 visits dropped |
| 2 | 830–1,037 req/s | 6.7–30.9 ms | ~1,000 req/s failed in one run: p95 668 ms, 58 dropped |
| 4 | 1,242–1,245 req/s | 46–48 ms | ~1,370 req/s: p95 131–543 ms |

Four workers gave 1.8× one worker. At the next step up, the app used
371–376% of its 400% CPU and Postgres 205–208% of its 300%, so the app's
cores were the limit (`cap-w4-*-r400.txt`).

## The activity log at 1 million events

Each activity page used to count every matching event and skip rows by
offset. It now pages by cursor ("events older than this one"), read straight
off an index.

One request at a time, p50 / p95 (`load/results/pagination.txt`):

| Events | Paging | Page 1 | Page 100 | Page 500 |
| --- | --- | --- | --- | --- |
| 231k | offset | 32.8 / 50.5 ms | 35.1 / 36.4 ms | 45.3 / 47.7 ms |
| 231k | cursor | 7.3 / 8.3 ms | 7.7 / 8.7 ms | 7.2 / 8.5 ms |
| 1.0M | offset | 83.3 / 102.4 ms | 91.4 / 96.5 ms | 98.9 / 104.3 ms |
| 1.0M | cursor | 7.3 / 8.1 ms | 8.0 / 9.9 ms | 8.6 / 9.5 ms |

In Postgres alone, the count took 32.7 ms at 231k events and 93.1 ms at 1.0M;
a cursor page took about 0.05 ms at any depth.

Under load: 4 workers, about 345 req/s offered, the full traffic mix
(`load/results/pinned/paging-*.txt`):

| Events | Paging | req/s served | Overall p95 | Activity p95 | Postgres CPU |
| --- | --- | --- | --- | --- | --- |
| 231k | offset | 345–346 | 27.8 ms | 46.2–47.2 ms | 121–145% |
| 231k | cursor | 345–347 | 4.05–4.07 ms | 3.85–4.05 ms | 14–16% |
| 1.0M | offset | 153–171 | 11.5–13.5 s | 16.0–17.9 s | 303–305% |
| 1.0M | cursor | 344–345 | 9.6–9.7 ms | 4.5–4.7 ms | 31–33% |

At 1M events the old count used all three of Postgres's cores, and every
other request queued behind it.

## Room-schedule cache

A read-heavy mix: 90% reads, mostly of a few popular rooms and days, and 10%
booking writes (`load/read-heavy.js`), at 400 req/s on 4 workers
(`load/results/pinned/cache-{off,on}-{1,2}.txt`):

| | Cache off | Cache on |
| --- | --- | --- |
| Postgres queries/s | 1,093–1,094 | 798–800 (−27%) |
| Schedule read, mean / p95 | 1.50–1.53 / 1.85–1.90 ms | 1.25 / 1.85–1.87 ms |
| All requests, p50 / p95 | 1.35–1.38 / 3.49–3.57 ms | 1.04–1.05 / 3.81–3.83 ms |
| Cache hit rate | – | 86% |
| Errors | 0% | 0% |

The cache takes load off Postgres; it doesn't make the slowest requests
faster, since a schedule read is one index lookup either way.

## 500 simultaneous bookings

A script sent 500 submits for the same room and time, each on its own
connection, released together over HTTP: 4 workers, two runs
(`load/results/pinned/booking-race.txt`).

| Run | Time for all 500 | Accepted | Refused (409) | 5xx | Overlapping bookings | New deadlocks |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 0.81 s | 1 | 499 | 0 | 0 | 0 |
| 2 | 0.71 s | 1 | 499 | 0 | 0 | 0 |

A Postgres exclusion constraint rules out overlaps; a lock on the room's row
makes racing bookings wait their turn instead of deadlocking.

## The freeze at 100 users

The first load test, at 100 simultaneous users on shared laptop cores,
froze. Each request ran its steps on a pool of 40 threads while holding one
of 15 database connections. Once waiting requests held every thread, the
requests holding connections couldn't get a thread back, and everything
waited until the pool's 30 s timeout. The app now runs at most 15 API
requests at once per worker, one per connection. The same test afterwards:
0 of 41,660 requests failed (`load/results/k6-on.txt`).

## Limitations

- **A laptop, not production.** Production on Render's free plan runs one
  worker on a tenth of a CPU (`render.yaml`) and serves far less.
- **The load generator shares the laptop.** Pinning keeps it off the app's
  cores, not off the same memory and host.
- **The data is generated**, sized and shaped like real use.
- **Scaling isn't linear** (1.8× for 4×), and why CPU per request rose with
  more workers wasn't isolated. Two workers' limit is a range: one run
  sustained the higher rate and the other didn't.
- **The freeze test** ran on shared cores, before the pinned setup existed.
- **A test-harness bug, not an app speed-up:** the generated database once
  had no planner statistics, because `seed-load` never committed its
  `ANALYZE`, which made the admin review queue look slow. Fixing the harness
  fixed it; no index was missing.
