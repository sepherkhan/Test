# Duel D1 rollout plan — 1.0.1

Date: 2026-12-23
Branch: `docs/duel-d1-rollout-1.0.1`, cut from `origin/feature/release-merge` at
`62f356e1b8953dd91c4ec26aeff493d500a2e176`.
Scope: docs only. This branch changes one file. No code change, no merge, no deploy, `main`
untouched.

This plan is for the owner, who works only from an iPhone and cannot run a shell on a laptop.
Every step is a Safari page, the Cloudflare dashboard, the Freebuff app, or a message in the
Freebuff chat. Where a shell command is needed, the coding chat runs it.

What this plan is about: the duel fix commit `24b0057` is already in the release head
(`origin/feature/release-merge` = `62f356e` contains `24b0057`; `hosting/worker.js` is the same
file at both commits, blob `b6751433193b7408d8eb2b9a6d816fd6627122a5`). On the first production
deploy of this Worker, the Worker itself adds two columns to the `matches` table in D1 (the
site database). An earlier local review found that this one-time change could be slow or hit a
limit on a large production table. Those review notes are not on this branch or at `62f356e`.
Production size and concurrency were never measured. This plan closes that gap: measure first,
use exact cut-off numbers, deploy in a controlled order, and roll back without a laptop if
needed.

**Read this first:** nothing in this plan was run against production. No production database
was queried, no production deploy was made, and no iPhone screen was touched. Section 6 lists
what was tested and what was not.

---

## 1. What the schema change does, in plain words

The `matches` table stores every duel match (friend room and public Quick match). The fix adds
two columns to it:

- `seen_a`: the last time (in milliseconds) the player on side A was seen in a public Quick
  match.
- `seen_b`: the same for side B.

The new Worker writes these times during a Quick match. If one player stops polling for more
than 60 seconds, the other player gets a clean result card instead of waiting for the 5-minute
deadline. The columns are only for this. They are never sent to the phone.

The change is automatic. No migration file and no button run it. On the first call to the new
Worker, `ensureSchema` runs. This can be a player's API request, a request to the leaderboard
API, or the every-10-minutes cleanup timer (cron). `ensureSchema` creates missing tables
(nothing to do on the live database), checks the columns of `matches`, and, if they are
missing, runs:

```sql
ALTER TABLE matches ADD COLUMN seen_a INTEGER NOT NULL DEFAULT 0;
UPDATE matches SET seen_a = ? WHERE seen_a = 0;   -- ? = the current time in ms
ALTER TABLE matches ADD COLUMN seen_b INTEGER NOT NULL DEFAULT 0;
UPDATE matches SET seen_b = ? WHERE seen_b = 0;   -- ? = the current time in ms
```

### Why it can be slow on a big table

- **The `ALTER TABLE` is fast.** SQLite (the storage engine inside D1) only changes the table
  definition text for `ADD COLUMN ... DEFAULT 0`. It does not rewrite the stored rows. SQLite's
  own documentation says this takes the same time on 10 million rows as on 1 row. A local test
  below agrees: under 3 milliseconds at every size tested.
- **The `UPDATE` is the slow part.** Each `UPDATE` reads every row of `matches` and writes every
  row, because `seen_a` (or `seen_b`) starts at `0` on every existing row and changes to a
  timestamp. There are two such statements. Each writes every row once, so the backfill
  writes `2 × rows` rows in total.
- **D1 runs one query at a time per database.** Cloudflare's D1 documentation says each
  database is single-threaded and processes queries one at a time. While the `UPDATE` runs, all
  other queries wait: player polls, score saves, leaderboard reads, the cleanup timer.
- **D1 has a 30-second limit for one query.** Cloudflare's limits page lists "Maximum SQL query
  duration: 30 seconds". Cloudflare's D1 FAQ says a single migration `UPDATE` that touches
  "hundreds of thousands of rows or hundreds of MBs of data at once will exceed execution
  limits", and advises doing large updates in batches.
- **On the Workers Free plan, rows written are capped at 100,000 per day.** Since
  1 September 2026, D1 rejects queries after the daily row read or row write limit is reached,
  until midnight UTC. The backfill counts `2 × rows` rows written.
- **What happens if an `UPDATE` fails.** The request that ran it returns an error (500 on the
  site). The column already exists (the `ALTER` committed first), so later requests skip the
  backfill: `ensureSchema` only runs the `UPDATE` inside the "column is missing" branch. If
  the first `UPDATE` (`seen_a`) fails after its `ALTER`, the column exists, but the next
  request still finds `seen_b` missing: it runs the `seen_b` `ALTER` and a second full-table
  `UPDATE` over every row. The failed attempt may also count rows written. So total attempted
  writes can be more than `2 × rows` (Section 2.4). The fix still works, because the code
  falls back to the match start time when `seen_a` or `seen_b` is `0`, but that fallback has
  a risk for matches already running (Section 5). You can finish the backfill by hand in
  small batches (Section 3).

### How big the table should normally be

The table should stay small:

- The cleanup timer runs every 10 minutes and deletes `finished` and `abandoned` matches older
  than 24 hours (`MATCH_MAX_AGE_MS`).
- A room expires after 30 minutes without activity (`ROOM_TTL_MS`). A finished room closes to
  rematches 45 seconds after the result (`DUEL_REMATCH_CLOSE_MS`); a closed room stays readable
  for 10 minutes (`ROOM_CLOSED_TTL_MS`), then cleanup deletes expired rooms and their match
  chain.
- So a healthy database holds roughly the last 24 hours of matches, plus rooms in their short
  cleanup grace.

A large `matches` table is itself a signal: the cleanup timer may be missing or not running
(check it in Section 2). A `matches` table with rows older than a day is a warning.

### Local measurements (not production, not D1)

- Old-schema local D1 run (from the earlier local review): a local database with a 23-column
  `matches` table and 1 old row. The new Worker's first request added the 2 columns and
  backfilled the row; a full friend-room duel and a full public Quick match then passed with
  correct result cards and no page errors. That run was done in the earlier workspace; its
  evidence files are not committed to this branch.
- Local SQLite benchmark on this machine (Node `node:sqlite`, in-memory, **not D1**): one
  `UPDATE` over all rows took 0.6 ms at 1,000 rows, 15 ms at 10,000, 51 ms at 50,000 and
  137 ms at 100,000. The second `UPDATE` took 0.6 / 9 / 28 / 80 ms. `ALTER TABLE` took under
  3 ms at all sizes. The 100,000-row table was 17 MB including its 3 indexes (about 0.17 KB
  per match row).
  This test shows the shape only: the work grows with the number of rows, and the `ALTER` is
  not the cost. It does **not** predict D1 time: D1 persists writes to several locations and
  runs on a shared service, so real D1 writes are much slower than local memory SQLite.

---

## 2. Measure production first (read only)

Do all of this in Safari on the iPhone before you deploy anything. These queries only read.
They do not change data.

### 2.1 Open the production database

1. Open the Cloudflare dashboard: `https://dash.cloudflare.com/?to=/:account/workers/d1`
   (Workers & Pages → **D1 SQL database**; the menu name may move between Cloudflare updates).
2. Pick the NEON DODGE production database. It is the database bound as `DB` to the production
   Worker. If there is more than one database, open Freebuff → Sites → NEON DODGE →
   production settings and read the `DB` binding to see which database it is.
3. Write down the **database size** shown on the database page (or its **Metrics** tab) in MB.
   D1 shows the size of the whole database, not of one table.
4. Note your plan: **Workers Free** or **Workers Paid**. It decides the row-write limit that
   matters below (Free: 100,000 rows written per day; Paid: first 50 million per month
   included, then billed).

### 2.2 Check whether the columns already exist

Open the database's **Console** tab and run this query:

```sql
SELECT name FROM pragma_table_info('matches') WHERE name IN ('seen_a','seen_b');
```

What the result means:

- **Two rows: `seen_a`, `seen_b`.** The schema change is already done on this database
  (an earlier deploy, a preview, or manual SQL). Do not add or change anything. Run the count
  query in 2.3 to check the backfill values, then go to Section 3.
- **No rows.** The columns are missing. Run the queries in 2.3.
- **One row.** The database is half-changed (a failed earlier attempt or manual `ALTER`).
  Stop. Do not add the missing column by hand. Ask the coding chat to check it; the Worker
  will try to add the missing column on the next new Worker instance, but a missing backfill
  has the risk in Section 5.

### 2.3 Count the work

Run this query (it works when the columns are missing):

```sql
SELECT COUNT(*) AS rows,
       SUM(status IN ('ready','racing')) AS active,
       datetime(MIN(created_at)/1000, 'unixepoch') AS oldest_utc,
       datetime(MAX(created_at)/1000, 'unixepoch') AS newest_utc
FROM matches;
```

Write down `rows`, `active` and `oldest_utc`. (`COUNT(*)` reads every row once. Cloudflare
counts this as rows read; Free plan allows 5 million rows read per day.)

If the columns already exist, also run:

```sql
SELECT COUNT(*) AS rows,
       SUM(CASE WHEN seen_a = 0 THEN 1 ELSE 0 END) AS zero_a,
       SUM(CASE WHEN seen_b = 0 THEN 1 ELSE 0 END) AS zero_b,
       datetime(MAX(seen_a)/1000, 'unixepoch') AS newest_seen_a_utc
FROM matches;
```

`zero_a = 0` and `zero_b = 0` means the backfill is complete. A large `zero_a` or `zero_b`
means the backfill did not finish; see Section 3, "If the backfill did not finish".

Also check the cleanup timer and binding before you decide:

- Freebuff → Sites → NEON DODGE → production settings: the Worker has a D1 binding named
  `DB` to this database.
- Cloudflare dashboard → Workers & Pages → NEON DODGE Worker → Settings → Triggers (cron):
  the timer `*/10 * * * *` is attached. Without it, old matches are never deleted.

On Workers Free, also open the database's **Metrics** page and write down today's **rows
written** so far.

### 2.4 The numbers: safe, wait, or stop

Use the `matches` row count from 2.3 as the main number. The table size estimate is
`rows × 0.17 KB` (from the local test; the 3 indexes included). The dashboard database size
covers all tables, so it is a second check only.

**SAFE — all of these are true, deploy as planned:**

- `matches` rows: **10,000 or fewer** (table about 2 MB).
- Estimated backfill writes `2 × rows`: **20,000 or fewer**.
- On Workers Free: today's rows written plus `2 × rows` is **80,000 or fewer** (leaves 20% of
  the 100,000 daily limit for players).
- The write count assumes one clean run. If the first `UPDATE` fails after its `ALTER`, the
  next request runs the `seen_b` `ALTER` and a second full-table `UPDATE`, so attempted writes
  can exceed `2 × rows` (Section 1). On a SAFE table (10,000 rows or fewer) the 20% margin
  (20,000 rows on Free) covers one extra full-table attempt. A bigger table does not have that
  room. If the Step 8 trigger request fails, check today's rows written again before you retry.
- `oldest_utc`: **48 hours old or newer** (cleanup timer is working).
- `active` (rows in `ready` or `racing`): **50 or fewer**.
- Database size is under **450 MB** on Free (limit 500 MB) or under **9 GB** on Paid (limit
  10 GB), so the write has room.
- The `DB` binding and the `*/10 * * * *` timer are present.

**STOP AND THINK — any one of these is true, do not deploy this build yet:**

- `matches` rows: **more than 50,000** (table about 8 MB or more; backfill writes more than
  100,000 rows, the whole Free daily write allowance; it also closes in on Cloudflare's
  "hundreds of thousands of rows" warning).
- `oldest_utc`: **older than 7 days** (the cleanup timer is not deleting, or a lot of old
  data exists; the table is not in its normal state).
- `active` (rows in `ready` or `racing`): **more than 200** (the backfill overlaps many
  matches in flight).
- The `DB` binding or the `*/10 * * * *` timer is missing.
- Database size is **450 MB or more** on Free, or **9 GB or more** on Paid (the write needs
  free pages for the journal).
- The columns are half-present (2.2 returned one row).

If any STOP number is true: do not deploy. Ask the coding chat to either change the backfill
to small batches (a code change, new branch) or fix the cleanup first and measure again after
the table shrinks.

**BETWEEN the two** (for example 20,000 rows, about 40,000 writes, timer present): wait and
ask the coding chat first. Treat it as "not yet safe".

These cut-offs are our safety margins built around Cloudflare's published limits and D1
guidance. They are not published Cloudflare numbers. Keep the margin: the production time of
the `UPDATE` has never been measured.

---

## 3. Safe order for the first deploy

Do the steps in order. Check the result of each step before you go to the next. If a step says
"stop", stop and send the step number and the exact error to the coding chat.

### Step 1 — Confirm the branches and the code (coding chat, read only)

The live site is built from `main`. `origin/main` is `9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516`.
It does not contain `24b0057`, and its `hosting/worker.js` has no `seen_a` / `seen_b` code (blob
`5b26eea244b000260dfbd0a38c4b1b93088d49a3`). So a deploy from the current `main` puts the old
Worker live and the fix does not go out. You must merge the release branch into `main`
(Step 6) and build `main` before you deploy (Step 7).

In the Freebuff chat, paste:

> Read only; do not merge and do not deploy yet. Confirm that `origin/release/1.0.1-integration`
> still contains commit `24b0057`, and show its head hash and the `hosting/worker.js` blob
> hash. Show `origin/main`, and how many commits `origin/main..origin/release/1.0.1-integration`
> is ahead. Also confirm `legal-tokens.json` has real values and `npm run release:check` passes.

Expected: `git merge-base --is-ancestor 24b0057 origin/release/1.0.1-integration` exits 0;
`git rev-parse origin/release/1.0.1-integration:hosting/worker.js` prints
`b6751433193b7408d8eb2b9a6d816fd6627122a5`; `origin/main` is
`9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516`; the count is the whole release (523 commits when
this plan was written); `npm run release:check` exits 0 with `RELEASE STRING CHECK PASSED`.

- All as expected: write down `origin/main` = `9b2e0b7...` (your rollback base), then go to
  Step 2.
- Different Worker hash: stop. A newer commit changed the Worker; this plan must be checked
  again before deploy.
- `origin/main` moved: stop. Ask the coding chat what is on `main` now before you merge.
- `release:check` fails, `legal-tokens.json` is empty, or `24b0057` is missing: stop.

As of this writing, `origin/feature/release-merge` = `62f356e`, and the check passes.

### Step 2 — Measure production (Section 2)

- Result is **SAFE** (or the columns already exist with `zero_a = 0` and `zero_b = 0`): go
  to Step 3.
- Result is **STOP**: do not deploy. Tell the coding chat the numbers.
- Result is **BETWEEN**: wait. Ask the coding chat first.

### Step 3 — Confirm the production wiring

In Freebuff → Sites → NEON DODGE → production settings, confirm the D1 binding `DB` points to
the measured database. In Cloudflare → Workers & Pages → NEON DODGE → Settings → Triggers,
confirm the cron `*/10 * * * *` is there.

- Both present: go to Step 4.
- Missing: stop. Add it first, then measure again (a missing timer can mean a bigger table).

### Step 4 — Pick a quiet time

Pick a time when few players are online (usually late night in your main player region). Try
to deploy just after a cleanup timer tick: the timer fires at UTC minutes 00, 10, 20, 30, 40
and 50. Deploying at minute 01, 11, 21, 31, 41 or 51 gives about 9 minutes before the next
timer. This helps, but it is not a guarantee: the timer and any player request both call
`ensureSchema`, so the schema change can start before you trigger it yourself.

Write down the UTC time now (for example from the clock on your phone). This is your reference
point.

### Step 5 — Know your backup (no action needed)

D1 Time Travel is always on and takes automatic bookmarks. It keeps 7 days on Workers Free and
30 days on Workers Paid. It is for data damage only, not for rolling back the Worker
(Section 4). Cloudflare's documented export methods are Wrangler or the REST API. They need a
computer or the coding chat (untested). This plan did not open the Cloudflare dashboard on a
phone, so it makes no claim about whether the dashboard has an export button on a phone
screen. Do not plan to restore the database for this change.

### Step 6 — Merge the release into `main` and build it (you approve; coding chat runs commands)

The deploy uploads the files in the workspace checkout, so `main` must hold the release code
and a fresh `dist/` before you deploy. `dist/` is in `.gitignore`, not in the repo: without
`npm run build`, `hosting/manifest.json` has no new site files to upload. Without the merge,
the deploy ships the old `main` Worker, with no `seen_a` / `seen_b` change.

What you do: in the Freebuff chat, write:

> Merge release/1.0.1-integration into main now. I approve this merge. Then push `main`, run
> steps 7-8 and 11 of docs/RELEASE-RUNBOOK-1.0.1.md (build `main` last), and tell me the
> merge hash and the `dist/sw.js` VERSION line. Do not deploy and do not touch D1.

What the coding chat runs (same commands as `docs/RELEASE-RUNBOOK-1.0.1.md` steps 7-8, 11 and
`docs/DEPLOY-REHEARSAL-1.0.1.md` steps 6 and 8):

```bash
git fetch origin '+refs/heads/*:refs/remotes/origin/*'
git switch main
git merge --ff-only origin/main
git merge --no-ff origin/release/1.0.1-integration -m "Release 1.0.1"
git rev-parse HEAD
```

Push `main` with the connected GitHub push. Then, still on `main`:

```bash
git switch main
git merge --ff-only origin/main
npm ci
npm run build
grep -aE "^const VERSION" dist/sw.js
```

Expected: a merge commit hash prints; `main` is pushed; `npm ci` and `npm run build` exit 0;
a `const VERSION = '...'` line prints. Write down the merge hash and `VERSION`.

- All good: go to Step 7.
- Merge conflict: the coding chat runs `git merge --abort` and stops. Do not deploy. Do not
  resolve on the phone.
- Push fails: stop. Do not deploy. Use the connected GitHub push; never paste a token.
- Build fails: stop. Do not deploy. Send the full output.

`npm run build` must be the last build before deploy. Do not run `npm run release:check` after
it: that command replaces `dist/` with the Capacitor build. Do not run `wrangler deploy` from
the phone. Do not run the migration loop from a phone: the Worker's `ensureSchema` does the
schema change itself.

### Step 7 — Deploy production (you, in the Freebuff app)

In the Freebuff app: Sites → NEON DODGE → production → deploy from `hosting/manifest.json`.
Or write in the Freebuff chat: "Deploy the site to production with hosting/manifest.json."
This is the same deploy path as the release runbook. Do not touch D1 first.

This deploy ships the whole release branch, not only the duel fix. To go back, you go back to
the whole previous build (Section 4).

Expected: the deploy finishes without error. Open `https://neon-dodge-2xp8rz.freebuff.site/`
in Safari and see the Home screen.

- Home loads: go to Step 8.
- Deploy fails or the site is down: stop. The old Worker stays live and the database has not
  changed. Send the exact error.

**Do not add the columns by hand before deploy.** If you add them in the D1 Console, the new
Worker sees them as present and skips the backfill: old rows keep `0`. Let the Worker do the
`ALTER` and the `UPDATE` together.

### Step 8 — Trigger the schema step yourself

In Safari, open this URL (keep the whole line):

```
https://neon-dodge-2xp8rz.freebuff.site/api/scores?period=all&rollout=1
```

The number after `rollout=` only makes a fresh address. The scores API keeps a 30-second edge
cache; a fresh address skips that cache so the request really reaches the Worker and D1. (If
you open the address again later, change the number to `2`, `3`, and so on.)

Expected: a page of JSON text with `rows` and `total`, loaded in a few seconds.

What the result means:

- **Loads in a few seconds:** the Worker and D1 answered normally. Go to Step 9 to confirm the
  columns and the backfill.
- **Spins for more than about 10 seconds, then loads:** the `UPDATE` is running and D1 is
  making other queries wait. Do not open more tabs or repeat the request. Wait for it. When it
  loads, go to Step 9. If it is still spinning after 2 minutes, stop using the game and go to
  Step 9 from another Safari tab (the Console query will also wait for the `UPDATE`).
- **Error page, or `{"ok":false,"error":"server_error"}` (HTTP 500):** the first request
  failed. Open the same address once more with `rollout=2`.
  - Second try loads: a one-time failure (for example a second Worker instance tried the same
    `ALTER` and got "duplicate column name"). Go to Step 9.
  - Second try also fails: stop. Do not loop. Go to "If the first trigger fails" below.
- **`{"ok":false,"error":"..."}` with another message:** write it down and send it to the
  coding chat.

### Step 9 — Check the database (D1 Console, read only)

Back in Cloudflare → D1 → the database → Console.

Check 1 — columns:

```sql
SELECT name FROM pragma_table_info('matches') WHERE name IN ('seen_a','seen_b');
```

Expected: exactly two rows, `seen_a` and `seen_b`.

- Two rows: go to Check 2.
- No rows: the schema step did not run. Try the Step 8 address once with a new number. If the
  columns are still missing after the 500 retry, roll back the Worker (Section 4). The old
  Worker does not need these columns.
- One row: partial change. Roll back the Worker and tell the coding chat.

Check 2 — backfill:

```sql
SELECT COUNT(*) AS rows,
       SUM(CASE WHEN seen_a = 0 THEN 1 ELSE 0 END) AS zero_a,
       SUM(CASE WHEN seen_b = 0 THEN 1 ELSE 0 END) AS zero_b,
       datetime(MAX(seen_a)/1000, 'unixepoch') AS newest_seen_a_utc
FROM matches;
```

- `rows` is about your pre-deploy count, `zero_a = 0`, `zero_b = 0` (or the table was empty
  before deploy), and `newest_seen_a_utc` is about the current UTC time: the backfill is done.
  Go to Step 10.
- `zero_a` or `zero_b` is large (close to `rows`, thousands): the backfill `UPDATE` did not
  finish. Go to "If the backfill did not finish".
- Only a few zeros (say 20 or fewer) and the rest filled: these are rows written by the old
  Worker while the deploy switched over. They are harmless. Run Check 2 again after a minute
  and confirm the zero count does not grow. If a `racing` row is among those zeros and its
  match started more than 60 seconds ago, finish it with the small-batch SQL below or roll
  back — see Section 5 for why.
- `rows = 0`: there was nothing to backfill. This is fine if the pre-deploy count was 0.

Optional look at active rows:

```sql
SELECT status, COUNT(*) AS n FROM matches GROUP BY status;
```

Expect mostly `finished`, with only a few `ready` or `racing`.

### If the first trigger fails

If Step 8 still returns 500 after one retry, or Step 9 Check 1 still shows no columns:

1. Do not keep opening the game or retrying in a loop.
2. Roll back the Worker (Section 4). The old Worker works with the old table.
3. Send the coding chat: the HTTP status, the JSON error text, and the Step 9 results.
4. If Check 1 shows both columns but Check 2 shows many zeros, rolling back the Worker is
   still safe: the old Worker ignores `seen_a` and `seen_b` completely, so the zero fallback
   cannot lock anyone. Then finish the backfill later with the coding chat or the small-batch
   SQL below, and deploy again.

### If the backfill did not finish (columns exist, many zeros)

The Worker will not repeat the backfill by itself: it only runs the `UPDATE` when a column is
missing. Do one of these:

- **Roll back the Worker** (Section 4) and let the coding chat finish the backfill with a
  batched script or a new build. This is the safe choice if the table was not in the SAFE
  band or if you are unsure.
- **Finish it by hand in the D1 Console**, only when the table was in the SAFE band (10,000
  rows or fewer). Run small batches of at most 1,000 rows. Paste this for `seen_a`:

```sql
UPDATE matches
SET seen_a = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)
WHERE rowid IN (
  SELECT rowid FROM matches WHERE seen_a = 0 ORDER BY rowid LIMIT 1000
);
```

Tap Run again until Step 9 Check 2 shows `zero_a = 0`. Then do the same for `seen_b`:

```sql
UPDATE matches
SET seen_b = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)
WHERE rowid IN (
  SELECT rowid FROM matches WHERE seen_b = 0 ORDER BY rowid LIMIT 1000
);
```

Tap Run again until `zero_b = 0`. Each tap touches at most 1,000 rows, so one tap stays well
under the 30-second query limit. The SQL syntax was tested on local SQLite only; the D1
Console row-change output on iPhone was not tested. If a tap errors, stop and roll back.

### Step 10 — Smoke test on your iPhone

1. Open the game Home screen in Safari. Home must load.
2. Open the leaderboard (scores). It must load.
3. Play a friend-room duel against the computer player: create a room, wait about 10 seconds
   for the computer button, play to the end, and check the result card and its Back button.
   Expected: the race plays and the result card is correct. (This uses the room path, not the
   new Quick-match heartbeat columns, but it proves the deployed Worker and database work.)
4. Open the public **Quick match**, join, then cancel from the queue. Expected: join and cancel
   work with no error. A full public Quick match needs two players, so one phone cannot test
   it (Section 6).
5. Check the newest match rows in the D1 Console:

```sql
SELECT match_id, status, seen_a, seen_b,
       datetime(created_at/1000, 'unixepoch') AS created_utc
FROM matches ORDER BY created_at DESC LIMIT 5;
```

Expected: the newest row is your room duel, `created_utc` is about now, and `seen_a` and
`seen_b` are numbers greater than 0 (the new Worker filled them at match start).

- All four checks pass: go to Step 11.
- Result card fails, the API returns errors, or scores do not save: roll back (Section 4).

### Step 11 — Watch, then close the rollout

For the next 30 minutes:

- Cloudflare → Workers & Pages → NEON DODGE → Logs (or Observability): look for 500 errors.
  A single 500 at the first request that then stops is the harmless one-time case above.
  Repeated 500s, or errors that keep coming every minute, mean trouble: roll back.
- D1 database → Metrics: rows read, rows written and query latency. Expect one short write
  spike of about `2 × rows` and one read spike of about `rows` when the backfill ran, then
  normal traffic. Rows written that keep climbing fast in a new way, or failed queries that
  keep appearing: roll back.
- Cloudflare's dashboard labels may move; the Logs page is documented under Workers & Pages →
  the Worker → Logs → Live. It was not checked on an iPhone.

If the game works and there are no repeated errors after 30 minutes, the rollout is done. You
do not need to do anything later: new Worker instances run `ensureSchema` again, but the
columns now exist, so they only run fast checks and never repeat the backfill.

---

## 4. Rollback plan that works without a laptop

Rollback here means: put the **previous production build** back. It does not mean touching the
database. Commit `24b0057` itself changes one Worker file and no client code. But the production
deploy ships the whole release branch, not one commit: `origin/feature/release-merge` is 523
commits and 1,439 files ahead of `origin/main` (`9b2e0b7`), including `hosting/worker.js`, new
Worker modules, `hosting/manifest.json`, migrations, client code and `public/` pages. So a Site
rollback (or a revert of the release on `main`) also reverts every other release change that
went live with the duel fix. Nothing smaller than the whole build was tested or is offered here.

### Route A — Cloudflare dashboard (try this first)

1. Open `https://dash.cloudflare.com/?to=/:account/workers-and-pages`.
2. Look for the production NEON DODGE Worker. The repo file `hosting/wrangler.toml` has
   `name = "neon-dodge"` and the cron, but it has **no D1 binding**: `wrangler deploy --dry-run`
   with that file prints "No bindings found" (see `docs/DEPLOY-REHEARSAL-1.0.1.md`). The real
   `DB` binding lives in the Freebuff Sites production settings for NEON DODGE, not in the
   repo. To confirm it on your phone: open Freebuff → Sites → NEON DODGE → production settings
   and look for a D1 database binding named `DB`. If the screen shows a database name or ID,
   check it is the database you measured in Section 2.
3. Open **Deployments**.
4. Find the deployment that was live before today's deploy (date and time before your Step 4
   UTC note).
5. Tap the three-dot menu on its right and choose **Rollback**.
6. Confirm.

Cloudflare's documentation says a rollback makes the chosen version serve 100% of traffic.
A Worker rollback reverts the whole deployed version, not just the duel fix. Not tested:
whether the Freebuff Sites production deploy appears in your Cloudflare account's Workers list
under the name `neon-dodge`, what a rollback does to the site files (assets) deployed with the
Worker, and how this screen looks on an iPhone. If you do not see the Worker or the
Deployments list, use Route B.

### Route B — Freebuff app

- In Freebuff → Sites → NEON DODGE → production, use the previous deployment/version if the
  screen offers one.
- Or in the Freebuff chat write: "Roll back the production NEON DODGE Worker to the build
  before <your UTC time>. Do not touch D1." The coding chat can redeploy the previous build
  or revert the release on `main` (the release runbook in Section 5 describes this path).
  This was not tested end to end.

### What to check after rollback

- The site Home loads in Safari.
- The leaderboard loads.
- A friend-room duel against the computer plays to the result card.
- Step 8's address (with a new `rollout=` number) returns JSON, not a 500.

### Do not do this during rollback

- Do not run `DROP COLUMN`, `ALTER TABLE`, `DELETE` or any SQL on the database.
- Do not use D1 Time Travel restore.
- Do not do a separate client or App Store rollback; the Site rollback goes back to the whole
  previous build, site files included.

### Why the old Worker works on the new table

The old Worker never reads `seen_a` or `seen_b`. Its inserts use explicit column lists, so new
rows get the default `0`. This was tested locally: the old Worker (`8da6a33`) ran a full
friend-room duel and a full public Quick match on a migrated database, both passed, and the
matches it created had `seen_a = 0, seen_b = 0`. The protocol did not change. (That run was done
in the earlier workspace; its evidence files are not committed to this branch.) No
down-migration is needed. Do not drop the columns; if they are ever removed, do it later with
a separate planned migration.

### What rollback cannot undo

- **The two new columns stay.** They are harmless while the old Worker runs.
- **The backfilled timestamps stay.** The old Worker ignores them.
- **Matches, results and scores written while the new Worker ran stay.** Rollback does not
  erase game data, and it should not.
- **An `UPDATE` already running inside D1 is not cancelled by a Worker rollback.** Cloudflare
  only documents that a Time Travel restore cancels in-flight queries. Wait for the query to
  finish or fail; then the column and any backfill value stay as they are.
- **The duel fix goes away.** After rollback, a player who leaves a public Quick match again
  gives the stayer no 60-second lock; the stayer can sit on "Checking result..." until the
  5-minute deadline. Public Quick matches already in progress follow the old Worker rules from
  the next request.

### D1 Time Travel (only for data damage)

Time Travel keeps automatic point-in-time backups (7 days on Free, 30 days on Paid). A restore
overwrites the whole database in place and cancels in-flight queries, so everything written
after the restore point is lost. It is not part of a normal rollback. Use it only if the data
itself is damaged, and ask the coding chat first. It was not tested here.

---

## 5. What happens to duels in progress when the deploy lands

First, when the change actually starts: the deploy button does not run SQL. The new Worker
runs `ensureSchema` on its first call. That can be your Step 8 request, any player's API
request or poll, or the 10-minute cleanup timer (the timer also calls `ensureSchema`). Because
of this, a player's request can be the one that starts the backfill.

While the backfill `UPDATE` runs:

- D1 handles one query at a time. Every other read and write to the database queues behind
  the `UPDATE`.
- With a SAFE-size table, the pause is expected to be short. A player poll may be slower than
  usual. Clients poll again on their next tick.
- If the pause reaches the 30-second limit, the request that ran the `UPDATE` fails with a
  server error, and other queued requests may fail or time out too. No score or result is lost
  unless its own write failed. The client can retry.

### Friend-room duel in progress

- Room timing does not use `seen_a` / `seen_b`. A room's presence and seat timing use the
  `rooms` table columns `last_seen`, `owner_last_seen` and `guest_last_seen`. The race seed,
  start time, deadline and result rules are unchanged.
- The migration only adds two columns to `matches`, and rewrites the current match row along
  with all other rows (both new values become the deploy time). Room logic does not read
  those two values. A room duel already racing should therefore play on and finish normally,
  as long as its HTTP requests get through the queue.
- A room started or restarted while the new Worker is live fills `seen_a` / `seen_b` at match
  start. Room logic still does not use them.
- Possible visible effect during the backfill: slower polls or a brief network error, then the
  next poll works. If the update fails and you roll back, the room continues on the old
  Worker.

### Public Quick match in progress

- **Backfill succeeds (normal case):** every existing row gets `seen_a = seen_b = deploy time`.
  Both players get a fresh 60-second grace window that starts at the deploy, not earlier. An
  active player keeps updating their own `seen` value on polls (at most one write per 5
  seconds per seat). If one player had already left before the deploy, the stayer gets the
  result about 60 seconds after the deploy instead of earlier. If both players are active,
  the match plays on normally. The match deadline is an absolute time set at match start; the
  migration does not move it.
- **Backfill fails for a column (values stay 0):** the code falls back to the match start time
  (`start_at`) or creation time when `seen` is 0. For a match that started more than 60
  seconds ago, the first poll after the new Worker takes over sees the other player as
  "silent for more than 60 seconds" and locks that player's last accepted score as final. A
  player who is still playing can then be locked at an early or zero score and lose when the
  match ends. That is why Section 3 checks `zero_a` and `zero_b` right after deploy and asks
  you to finish the backfill or roll back if they are large. After a rollback the old Worker
  ignores the columns completely, so zeros cause no problem.
- **Finished or abandoned matches:** only their `seen` values are filled. Scores, winners and
  result rows do not change.

### Limits of this section

This behaviour is reasoned from the Worker code and from the earlier local tests. No test
deployed or migrated mid-match, and nothing ran on production. A two-phone match running
through a real production deploy is still unproven (Section 6).

---

## 6. Tested and not tested

### Tested (all local, this workspace; nothing here touched production)

- The schema code on a local Wrangler + local D1 database with the old schema (23-column
  `matches`, one old match row): the new Worker's first request added the 2 columns, backfilled
  the row, and a full friend-room duel and a full public Quick match both finished with correct
  result cards and no page errors.
- The old Worker (`8da6a33`) on the migrated schema: full duel and Quick match passed; its new
  rows had `seen_a = 0, seen_b = 0`.
- The old client build with the new Worker: full duel and Quick match passed; the protocol was
  identical.
- Those three runs were done in the earlier workspace. Their evidence files are not committed to
  this branch and do not exist at `62f356e`.
- Local SQLite syntax check of every SQL block in this plan (column check, count queries,
  single and batched `UPDATE` with the `julianday('now')` timestamp) on a 2,500-row test table
  (`node:sqlite`, not D1).
- Local SQLite timing test on synthetic tables of 1,000 / 10,000 / 50,000 / 100,000 rows (one
  machine, in-memory, **not D1**): `ALTER` under 3 ms; one full-table `UPDATE` 0.6 / 15 / 51 /
  137 ms; the second `UPDATE` 0.6 / 9 / 28 / 80 ms. Shows the linear shape only; do not use it
  as a D1 prediction.
- Git check on 2026-12-23: `origin/feature/release-merge` = `62f356e` contains `24b0057`;
  `hosting/worker.js` blob is `b6751433193b7408d8eb2b9a6d816fd6627122a5` at both.
  `origin/main` = `9b2e0b7` does not contain `24b0057`; its `hosting/worker.js` blob is
  `5b26eea244b000260dfbd0a38c4b1b93088d49a3`. `origin/feature/release-merge` is 523 commits
  and 1,439 files ahead of `origin/main`. `dist/` is in `.gitignore`.

### Not tested (no claim is made)

- **Any production access:** no production D1 query, no production deploy, no Cloudflare
  dashboard click, no Time Travel restore, no Cloudflare API call.
- **Real production numbers:** the row count, table size, database size, plan and today's rows
  written of the live database are unknown until you do Section 2.
- **The iPhone screens:** the Cloudflare D1 Console, Metrics, Workers Logs and Deployments
  rollback, and the Freebuff Sites production screens were not opened on an iPhone. Menu
  names can differ; the paths in this plan come from Cloudflare documentation.
- **A database export button on the dashboard:** not checked, on a phone or on a computer.
  Cloudflare's documented export path is Wrangler or the REST API.
- **Production duration of the `UPDATE` and the pause it causes:** whether it stays far below
  30 seconds on the real table, and how player polls and saves behave during it.
- **Two Worker instances racing on the first call:** the code shows the risk (one may fail
  with "duplicate column name" and the next request works). This was not reproduced on
  production.
- **Freebuff Sites deploy and rollback:** whether the production deploy uploads the workspace
  `main` checkout (the plan assumes it, as in `docs/DEPLOY-REHEARSAL-1.0.1.md`), whether it
  shows in Cloudflare Worker Deployments, whether one-tap rollback works, and whether the Sites
  screen offers a previous version.
- **Time Travel restore** in any form, including from a phone.
- **Two real phones in a public Quick match**, including a mid-race leave and the 60-second
  result, and a match running while a deploy lands. The earlier end-to-end runs used two
  Chromium browser contexts with emulated phone size, not real phones.
- **The friend-room computer-player duel on a real iPhone** (the Step 10 smoke test): the local
  runs used two browser contexts; a single-phone bot path was not part of them.
- **The batched manual `UPDATE` in the D1 Console:** SQL syntax only was tested, locally. D1
  Console output, row-change counts and time per tap were not.
- **What D1 does with a timed-out `UPDATE`:** the plan assumes the statement does not partly
  apply. The `zero_a` / `zero_b` counts after the run will show the truth.

If a production result differs from this plan, stop and send the numbers and the exact error
to the coding chat.

---

## Sources

- Cloudflare D1 limits: https://developers.cloudflare.com/d1/platform/limits/ (query duration
  30 s, database size 10 GB Paid / 500 MB Free, row and SQL limits).
- Cloudflare D1 FAQ: https://developers.cloudflare.com/d1/reference/faq/ (one query at a time
  per database; large migration `UPDATE` in batches; Free daily limits).
- Cloudflare D1 pricing: https://developers.cloudflare.com/d1/platform/pricing/ (rows read and
  written per plan; Free daily enforcement changelog, 2026-09-01).
- Cloudflare D1 Time Travel: https://developers.cloudflare.com/d1/reference/time-travel/
- Cloudflare Workers rollbacks:
  https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/
- Cloudflare Workers logs:
  https://developers.cloudflare.com/workers/observability/logs/real-time-logs
- SQLite `ALTER TABLE`:
  https://www.sqlite.org/lang_altertable.html (`ADD COLUMN` is independent of table size;
  constant default).
- Release steps and deploy path: `docs/RELEASE-RUNBOOK-1.0.1.md` (steps 1-13) and
  `docs/DEPLOY-REHEARSAL-1.0.1.md` (steps 6-10), both on this branch.
