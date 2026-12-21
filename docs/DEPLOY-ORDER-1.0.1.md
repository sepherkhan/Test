# Deploy Order 1.0.1 — Phone Only

You are RIGBY. Paste each block into Freebuff chat in the numbered order. Stop if a check fails. The order is: database changes first, then `npm run build` LAST.

Local proof: `test/deploy-order`, based on `origin/feature/release-merge` at `86b20eb`. Test run: 67 checks passed, 0 failed. Full record: `qa/deploy-order/transcript.json`. Rerun locally with `npm run test:deploy-order`.

## 1. What the local test proved

- Fresh local D1: `0001` through `0010` applied one at a time in filename order, exit 0 for all 10. No statement failed.
- After `0010`: all 12 tables and the new `scores` columns exist. `rooms` does not exist yet.
- First Worker API request runs `ensureSchema` and creates `rooms` with `last_seen`, `owner_last_seen`, `guest_last_seen`.
- Real API calls on that schema all worked: run ticket, verified score, `GET /api/scores?period=all`, room create and join, report, and the rate-limit counter rows.
- No HTTP 5xx and no stack trace or table name in any response.
- `npm ci` and `npm run build` ran after the migrations, exit 0. `dist/sw.js` printed `const VERSION = 'cca5f0b17f47289e';`. The hash can change on `main` or with your legal values.

## 2. One-time-only migrations

Never rerun `0004_run_tickets.sql` or `0006_steady.sql` on an existing database. Both use `ALTER TABLE scores ADD COLUMN`, which SQLite has no `IF NOT EXISTS` form for.

| File | Rerun result on existing schema | Error text | Data loss seen? |
| --- | --- | --- | --- |
| `0004_run_tickets.sql` | exit 1 | `✘ [ERROR] duplicate column name: verified: SQLITE_ERROR` | No. A keep row and a `QATMPKEEP` row were both present before and after. Wrangler stopped at the first failing `ALTER`, before the later `UPDATE`/`DELETE` of `QATMP%` rows. |
| `0006_steady.sql` | exit 1 | `✘ [ERROR] duplicate column name: steady: SQLITE_ERROR` | No. The only change is the index statement after the failed `ALTER`. |

All other files were rerun on the existing schema: `0001`, `0002`, `0003`, `0005`, `0007`, `0008`, `0009`, `0010` all exited 0 and kept existing data. `0011` also exited 0 after the Worker schema existed. Use `CREATE IF NOT EXISTS` files freely; never rerun `0004` or `0006`.

## 3. Is the chain complete without 0011?

`0011_duel_seat_grace.sql` creates `rooms`, its two indexes, and includes the three presence columns in the `CREATE TABLE`. It does not add columns to an older `rooms` table (`CREATE TABLE IF NOT EXISTS` skips it); the Worker `ensureSchema` adds missing columns on the first API request.

Without `0011`: `0001` through `0010` alone leave no `rooms` table. Local proof: a query on `rooms` after `0010` only failed with `✘ [ERROR] no such table: rooms: SQLITE_ERROR`. After the first API request, `ensureSchema` created `rooms` and the room create/join calls passed. Then `0011` exited 0 as a no-op (`3 commands executed successfully.`).

Which feature breaks if `0011` is skipped? With this Worker, nothing breaks, because `ensureSchema` adds the same table, three columns and two indexes on the first API request. Without that Worker step (SQL-only setup or an older Worker), Friend Room and Duel rooms fail because `rooms` is missing, and the 60-second Duel seat grace needs `last_seen`, `owner_last_seen` and `guest_last_seen`. So `0011` is optional on deploy day, but run it on a new database if you want the SQL files alone to be complete.

## 4. Phone command list (paste in order)

### Step 1. Get the release code on `main`

```bash
git fetch origin '+refs/heads/*:refs/remotes/origin/*'
git switch main
git merge --ff-only origin/main
git rev-parse HEAD
```

Expect `Already up to date.` or `Fast-forward`, then a 40-character commit hash. Write it down. **Not run locally:** the main merge was not run; local work stayed on `test/deploy-order`.

### Step 2. Install the tools

```bash
npm ci
```

Expect exit 0 and `found 0 vulnerabilities`. Local: exit 0. **Verified locally.**

### Step 3. Apply database changes to the existing production database

The production database in `hosting/manifest.json` already has data, so skip `0004` and `0006`. Paste:

```bash
for f in migrations/0001_*.sql migrations/0002_*.sql migrations/0003_*.sql migrations/0005_*.sql migrations/0007_*.sql migrations/0008_*.sql migrations/0009_*.sql migrations/0010_*.sql; do
  echo "APPLY $f"
  npx wrangler d1 execute "the production database in hosting/manifest.json" --remote --file="$f" || break
done
```

Expect each file to print `APPLY migrations/...`, then `🚣 N commands executed successfully.` and exit 0. If a file prints `✘ [ERROR]` or the loop stops, stop and send the full output. Do not rerun `0004` or `0006`. Replace the quoted database name with the real name or ID from Sites production settings if wrangler asks for it. **Not run locally:** the `--remote` production command was not run. Local only: `--local` with a temporary config, where `0001`–`0010` all exited 0. Fresh database only: run all ten in order instead (`0001` through `0010`), including `0004` and `0006`.

### Step 4. Optional: apply 0011

```bash
npx wrangler d1 execute "the production database in hosting/manifest.json" --remote --file="migrations/0011_duel_seat_grace.sql"
```

Expect exit 0 and `3 commands executed successfully.` It is optional: the Worker `ensureSchema` creates `rooms`, the three presence columns and the two indexes on the first API request. **Not run locally against production:** local `0011` after the Worker schema exited 0.

### Step 5. Build `main` LAST

```bash
git switch main
git merge --ff-only origin/main
npm ci
npm run build
grep -aE "^const VERSION" dist/sw.js
```

Expect `built in ...s` and a `const VERSION = '...';` line. Local: `npm ci` exit 0, `npm run build` exit 0, `✓ built in 4.54s`, `const VERSION = 'cca5f0b17f47289e';`. **Verified locally on `test/deploy-order`.** The hash can differ on `main`; write down the line printed here. `npm run build` must be last. Do not run `npm run release:check` after it, because it replaces `dist/` with the app build.

### Step 6. Check production settings

In Sites production settings, confirm the `DB` database link and the `*/10 * * * *` cleanup timer. **Not run locally:** settings are not in the code. If missing, do not deploy.

### Step 7. Deploy production

In Freebuff: Sites → NEON DODGE → production → deploy from `hosting/manifest.json`. Do not use `wrangler deploy` on the live Worker. **Not run locally:** no deploy was done.

### Step 8. Smoke test the live API (read only)

```bash
curl -fsS "https://neon-dodge-2xp8rz.freebuff.site/api/scores?period=all"
```

Expect HTTP 200 JSON with `rows` and `total`. **Not run locally:** live smoke was not run.

## 5. Local proof details

Run command: `npm run test:deploy-order` (also `node scripts/deploy-order-test.mjs`). It creates a fresh local D1 under `.tmp-deploy-order/`, applies `0001`–`0010` one file at a time, reruns every migration on the existing schema, starts `wrangler dev --local`, calls the real HTTP API, applies `0011`, and writes `qa/deploy-order/transcript.json`. It needs Node 22+ and `npx wrangler` (Wrangler 4.176.1 used); the first run may need network to download wrangler.

Recorded API results on the fresh schema:

- `POST /api/runs/start` → HTTP 200 `{"ok":true,"runId":"run_...","id":"run_...","seed":...,"simVersion":1}`; `runs` row has `used = 0`; `rate_limit_counters` row for `run:<ip>` count 1.
- `POST /api/scores` with that ticket, score 250, `durationMs: 0` → HTTP 200 `{"ok":true,"rank":1,"best":250,"rows":[{"rank":1,"name":"ORDER1","score":250,...}],"total":1}`; score row has `verified = 1` and the run id; `runs.used = 1`; counter row for `score:<ip>` count 1.
- `GET /api/scores?period=all` → HTTP 200 with the same row, `total: 1`.
- `POST /api/rooms/create` → HTTP 200, room code, `expiresAt - createdAt = 1800000`; `POST /api/rooms/join` → HTTP 200 with guest seated; `rooms` row filled both seats and the three presence columns; counters for `room_create` and `room_join` inserted.
- `POST /api/report` → HTTP 200 `{"ok":true}`; `leaderboard_reports` row inserted; counter for `report:<ip>` inserted.

What the local test cannot prove about production: the live `--remote` database command, the production database name in Sites, the live D1 binding and cron trigger, the live deploy, the live `VERSION` hash, and that production data survives the skipped `0004`/`0006` path. No production database, Worker or site was touched.
