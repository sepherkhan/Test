# Local API + D1 test (no mocks)

Date: 2026-12-21 (UTC). Branch: `test/api-local-d1`, based on `feature/release-merge` at `46faf6b`.

## One command

```bash
node scripts/api-local-d1-test.mjs
```

Or `npm run test:api:local`. Needs Node 22+ (tested on Node 24.22.1) and `npx` access to Wrangler 4.176.0 (the first run downloads Wrangler if it is not cached). It takes about 3 minutes because the 60-second rate-limit reset and the 45-second room close use real elapsed time. It needs no install step and no Cloudflare login. It never touches the production D1 or any live site.

## What the command does

1. Makes a fresh local D1 directory `.tmp-local-d1/state` and a temporary Wrangler config with a `DB` binding called `neon-dodge-local-test`. The config is deleted at the end.
2. Applies `migrations/0001_scores.sql` through `migrations/0010_rate_limit_counters.sql` in order with `wrangler d1 execute DB --local --file=...`. `0011_duel_seat_grace.sql` is not used. The Worker `ensureSchema` creates the `rooms` table on the first request, as it does in production.
3. Starts the real `hosting/worker.js` with `wrangler dev --local` and `--test-scheduled`, so the API and the cron handler run in workerd against local D1. No FakeD1, no mocked `fetch`, no mocked `env.DB`.
4. Sends real HTTP requests and records every request and response in `qa/api-local-d1/transcript.json`.
5. Exits 0 only if every check passes; it exits 1 and lists failed checks with the exact response otherwise.

## Recorded result (last run)

`66` HTTP requests, `129` checks passed, `0` failed. Transcript: `qa/api-local-d1/transcript.json`.

| Area | Result | Key recorded response |
| --- | --- | --- |
| Migrations 0001–0010 | PASS | Each file exited 0 on a fresh local D1. |
| Leaderboard | PASS | `GET /api/scores?period=all` and `period=today`: `{"rows":[{"rank":1,"name":"ALPHA","score":450,...},{"rank":2,"name":"CHARLIE","score":400,...},{"rank":3,"name":"ALPHA","score":300,...},{"rank":4,"name":"BRAVO","score":300,...}],"total":4}`. Sort is score descending, ties older first. Duplicate name adds another row; `best` is the max for that name (450) and `rank` is 1. |
| Weekly board | PASS | `GET /api/scores?period=week` returns one best row per name: ALPHA 450, CHARLIE 400, BRAVO 300, `total:3`. Week rows have keys `rank,name,score,mode,when`; all/today rows add `steady`. |
| Score rate limit | PASS | 20 submits from one IP returned 200; submit 21 returned 429 `{"ok":false,"error":"rate_limited"}` with `retry-after: 52`. Counter reached 21. After the real 60 s window boundary the next submit returned 200 and the counter was 1. |
| Report rate limit | PASS | 6 reports from one IP returned 200; report 7 returned 429 `{"ok":false,"error":"rate_limited"}` with `retry-after: 50`. Report 7 was not stored. After the window reset the next report returned 200, counter 1. |
| Rooms | PASS | Create returned 200 with code `DTPD`, `status:"open"`, and `expiresAt - createdAt = 1800000` ms (30 minutes). Join returned 200 as BOB; wrong code returned 404 `{"ok":false,"error":"not_found","serverTime":...}`. |
| Expired room | PASS | After `expires_at` was set 60 s in the past, join returned 410 `{"ok":false,"error":"ended","serverTime":...}` and the room row was `closed`. |
| 45-second close | PASS | Start returned 200 `status:"racing"`; two `POST /api/quick/result` calls returned 200 and finished the match. Poll right after returned 200 `status:"racing"`; poll after a real 46 s wait returned 409 `{"ok":false,"error":"ROOM_CLOSED","serverTime":...}` and the room row was `closed`. |
| Report and hide | PASS | 4 distinct UTC+8 days kept TROLLNAME visible. The 5th day (today) returned 200 `{"ok":true}`; `leaderboard_hidden_names` got `trollname = 1`; the score row stayed in `scores`; `GET /api/scores?period=all&name=TROLLNAME` returned `hidden:true` and no TROLLNAME row. A report with a day 5 days old returned 400 `{"ok":false,"error":"invalid_day"}`. |
| Retention cron | PASS | `GET /__scheduled?cron=*/10+*+*+*+*` returned 200 `Ran scheduled event`. All old seeded rows were deleted and fresh rows kept: scores/runs over 180 days, reports/leaderboard_reports over 90 days, finished matches/results over 24 hours, expired rooms, rate-limit rows over 7 days. |
| Errors and leaks | PASS | Unknown API route: 404 `{"ok":false,"error":"not_found"}`. Malformed JSON report: 400 `{"ok":false,"error":"bad_json"}`. No HTTP 5xx in any recorded request. No response contained a stack trace or SQLite/table detail. |

## Retention queries found in `hosting/worker.js`

All are in `runQuickCron`. The cron trigger `*/10 * * * *` in `hosting/wrangler.toml` calls `scheduled()`, which calls `ensureSchema(env)` then `runQuickCron(env.DB, Date.now())`. Local proof uses `--test-scheduled` and `/__scheduled`.

| Data | Rule found | Query exists | Called by clear job |
| --- | --- | --- | --- |
| Scores | Delete rows where `created_at < now - 180 days` | Yes (`DELETE FROM scores WHERE created_at < ?`) | Yes, `runQuickCron` |
| Run tickets | Delete rows where `started_at < now - 180 days` | Yes | Yes |
| Reports (legacy table) | Delete rows where `created_at < now - 90 days` | Yes | Yes |
| Leaderboard reports | Delete rows where `day < UTC+8 day of now - 90 days` | Yes | Yes |
| Matches / results / queue | Delete finished/abandoned rows older than 24 hours | Yes | Yes |
| Rooms | Delete rooms where `expires_at < now` (not a 24-hour age query). Open rooms expire after 30 minutes, closed rooms get 10 minutes, rematch cleanup is 1 hour. | Yes, by `expires_at` | Yes |
| Rate limit rows | Delete `rate_limits` and `report_rate_limits` where `last_at < now - 7 days`, and `rate_limit_counters` where `window_start < now - 7 days` | Yes | Yes |

## Seeded values (not faked responses)

The Worker calls `Date.now()`, so the script cannot advance the clock inside the Worker. These are the only values written by SQL instead of real API calls; every response above came from the Worker:

- 3 older UTC+8 report days (`-2`, `-3`, `-4`) for TROLLNAME. The 4th day (`yesterday`) and 5th day (`today`) came from real `POST /api/report` calls. The API rejects any other day, which was also tested. This lets the real hide query fire; it does not fake the hide.
- One room `expires_at` set 60 s in the past to test the expiry path without waiting 30 minutes. Creation time and `expiresAt` come from the real create response (`+1,800,000` ms).
- Old rows with past timestamps for the retention cron test (scores, runs, reports, leaderboard_reports, matches, results, rooms, rate-limit tables).
- No request bodies, status codes, or hide decisions were seeded.

## Side finding: 30-second edge cache

The Worker caches `GET /api/scores*` with the Cache API for 30 seconds (`SCORES_CACHE_TTL_SECONDS`). In the local Worker, a cached empty board was returned for the same URL after four scores were added, until the cache entry expired or the URL changed. The board checks use a unique `cb=` query parameter (ignored by the API) to read fresh data, and the test records the cache hit separately. This is not a failure in the test, but production clients on the same URL can see a board up to 30 seconds old.

## What the local test cannot prove about production

- That the production Worker has the `DB` binding attached to the right database, or that the production D1 schema matches these migrations. No production D1 was read or written.
- That the `*/10 * * * *` cron trigger is attached in the Sites / Cloudflare dashboard. The test invokes `scheduled()` through Wrangler's test endpoint.
- Production edge-cache behavior, CORS origin handling in a real browser, and real client IP headers. The test sends `cf-connecting-ip` itself.
- That the 30-minute room life works after 30 real minutes; the test proves the stored `expires_at` is exactly `createdAt + 1,800,000` ms and that an expired room is rejected. The 45-second close and 60-second rate-limit reset were tested with real time.
- Production D1 latency, locking, row volume (top-20 over many rows), and Cloudflare runtime limits. Local D1 is a local SQLite database.
- That the live site serves the same responses after deploy; the live smoke check is separate (`docs/SMOKE-E2E-1.0.1.md`).
