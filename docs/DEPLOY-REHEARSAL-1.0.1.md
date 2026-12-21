# Deploy Rehearsal 1.0.1

Date: 2026-12-21 (UTC).
Fix branch: `fix/deploy-blockers` (cut from `2d40563bd3c2e1d8e674bf00a997f01cc29b48e0`), merged into `feature/release-merge` by fast-forward.
Merged head: `7e5cc933f76e57d5bff53de3b54b6ade26413b5c` on `feature/release-merge`. The doc commit that records this update is on top of the merged head.
`main` stayed at `9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516`.

This was a local dry run only. Nothing was deployed. No live D1 database was touched. No request went to the live Worker.

Status: Problems 1 and 2 below are fixed and merged into `feature/release-merge` at `7e5cc93`. `hosting/worker.js` now has only `export default`. The test-only values and `rateLimitWait` moved to `hosting/worker-internals.js`. `hosting/manifest.json` now lists all four shipping modules: `worker.js`, `leaderboard-rules.js`, `duel-powerups.js`, and `worker-internals.js`. Local workerd starts the unmodified shipping Worker with no export-type error.

## Fix verification (merged head `7e5cc93`)

- Merged head: `7e5cc933f76e57d5bff53de3b54b6ade26413b5c` on `feature/release-merge`. Fix branch base: `2d40563bd3c2e1d8e674bf00a997f01cc29b48e0`. `main` stayed at `9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516`.
- `hosting/worker.js` has only `export default` (line 2804). No test-only named export is left in it.
- Manifest modules (full import chain, no missing local module): `worker.js` -> `leaderboard-rules.js`, `worker-internals.js`; `leaderboard-rules.js` -> `duel-powerups.js`. Manifest list: `worker.js`, `leaderboard-rules.js`, `duel-powerups.js`, `worker-internals.js`.
- Rate limiting did not change: `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_LIMITS`, `RATE_LIMIT_UPSERT` and `rateLimitWait` moved to `hosting/worker-internals.js` with the same code. The Worker imports them from there. Worker tests import the constants and `rateLimitWait` from `hosting/worker-internals.js`. The tests in `tests/rate-limit-d1.test.mjs` still test the real `RATE_LIMIT_UPSERT` and `rateLimitWait` code.
- `wrangler dev --local` on the unmodified shipping Worker with local D1 started and logged `Ready on http://127.0.0.1:8794`; no export-type error. Routes: `GET /` 200, `GET /api/scores?period=all` 200, `GET /support.html` 307 to `/support` which answers 200, `POST /api/runs/start` 200, `POST /api/rooms/create` 200, `POST /api/quick/join` and `/api/quick/leave` 200, `GET /api/health` 404. Fake rows only; local D1 only.
- `wrangler deploy --dry-run` exits 0 with 0 errors, with the repo `hosting/wrangler.toml` and with the local D1/assets config.
- Gate on merged head `7e5cc93`: plain build pass (2.69 s), dev build pass (2.68 s), typecheck pass, unit 409/409, vitest 111 files / 1275 tests pass, store shots 20/20, en-only-audit 28 checks 0 failures, boot-guard 51 checks 0 failures, browser 60/60 exit 0 in the parallel suite (no flake), `npm run release:check` exit 1 with only the 6 legal placeholders. `npm run release:check` leaves the Capacitor build in `dist/`; `npm run build` must run last before deploy.

## Results

| Step | Result |
| --- | --- |
| 1. Cut `fix/deploy-rehearsal` from `origin/feature/release-merge` | Pass. Branch started at `2d40563`. |
| 2. Release build `npm run build` (`VITE_DEV_TOOLS=0`) | Pass. `dist/index.html` has `<meta name="neon-build-dev-tools" content="off">`. 174 modules built. |
| 2. `npm run release:check` | Exit 1, only the 6 allowed legal placeholders: `{{CONTACT_EMAIL}}` and `{{GOVERNING_LAW}}` in `dist/privacy.html`, `dist/support.html`, and `dist/terms.html`. No DEV token, cheat string, or other forbidden token matched. |
| 3. Local D1 migrations pass 1 (empty DB, 0001 to 0010, then 0011) | Pass. All 11 files exited 0. |
| 3. Local D1 migrations pass 2 (same DB, 0001 to 0011 again) | **Fail.** `0004_run_tickets.sql` exited 1: `duplicate column name: verified: SQLITE_ERROR`. `0006_steady.sql` exited 1: `duplicate column name: steady: SQLITE_ERROR`. All other files exited 0, including `0011_duel_seat_grace.sql`. |
| 4. Local Worker with local D1, main routes | **Pass on merged head `7e5cc93`.** The unmodified shipping Worker starts in `wrangler dev --local` and answers all routes; see Fix verification and Route check below. |
| 5. Read `hosting/manifest.json` and check paths | **Pass on merged head `7e5cc93`.** All four modules in the Worker import graph are listed in `hosting/manifest.json`. |
| 6. This report | Done. |
| 7. Commit only this doc, push branch, no merge | Done. |

## Problems found

1. **Blocker: named value exports in `hosting/worker.js` stop workerd from starting. (Fixed and merged at `7e5cc93`.)**
   - Fixed: the 5 constants and `rateLimitWait` are now in `hosting/worker-internals.js`; `hosting/worker.js` has only `export default`; worker tests import the internals module.
   - Command: `wrangler dev --local` against the unmodified `hosting/worker.js` with a local D1 binding.
   - Error: `Uncaught TypeError: Incorrect type for map entry 'RATE_LIMIT_UPSERT': the provided value is not of type 'function or ExportedHandler'`.
   - `hosting/worker.js` has these named exports: `LEADERBOARD_HIDE_RULE` (line 59), `RATE_LIMIT_WINDOW_MS` (77), `RATE_LIMIT_LIMITS` (78), `SCORES_CACHE_TTL_SECONDS` (93), `RATE_LIMIT_UPSERT` (504), and `rateLimitWait` (517). `main` at `9b2e0b7` has only `export default`.
   - `wrangler deploy --dry-run` exits 0 and keeps the named exports in its bundle, so it does not catch this.
   - Fix before deploy: keep only the default handler export in the shipping `hosting/worker.js`. Move test-only constants and helpers to a separate module and update the worker tests that import them.
   - I did not change Worker code on this branch.

2. **Blocker if the Sites deploy uses the manifest module list without bundling: `hosting/manifest.json` is missing `duel-powerups.js`. (Fixed and merged at `7e5cc93`.)**
   - Fixed: `hosting/manifest.json` now lists `worker.js`, `leaderboard-rules.js`, `duel-powerups.js`, and `worker-internals.js`. The full Worker import chain has no missing module.
   - The old manifest named only `worker.js` and `leaderboard-rules.js`.
   - `hosting/leaderboard-rules.js` imports `./duel-powerups.js`. That file exists at `hosting/duel-powerups.js` but is not listed under `modules`.
   - Add it to `modules` or confirm the Sites deploy bundles imports itself. `wrangler deploy --dry-run` bundles the import, so it does not prove the manifest list is enough.

3. **Migrations `0004_run_tickets.sql` and `0006_steady.sql` are not re-runnable.**
   - Pass 1 from an empty database succeeded for all files.
   - Pass 2 failed at `ALTER TABLE scores ADD COLUMN verified` in 0004 and `ALTER TABLE scores ADD COLUMN steady` in 0006. SQLite has no `ADD COLUMN IF NOT EXISTS`.
   - On deploy day, do not apply 0004 or 0006 to an existing database that already has those columns. The Worker `ensureSchema` adds them only when missing.
   - Migrations 0001 to 0010 do not create the `rooms` table. `0011_duel_seat_grace.sql` creates it and both room indexes, and it passed on both passes. **0011 is optional on deploy day** because `ensureSchema` creates the same columns and indexes on the first API request.

4. **No health route.**
   - `GET /api/health` returns 404 with `{"ok":false,"error":"not_found"}`.
   - `GET /api` also returns 404.
   - Use `GET /` and `GET /api/scores?period=all` as smoke checks instead.

5. **`npm run release:check` overwrites `dist/` with the Capacitor build.**
   - The script with no arguments runs `npm run build:app`, which uses `vite build --mode capacitor` and `.env.capacitor` (`VITE_API_BASE_URL=https://neon-dodge-2xp8rz.freebuff.site`).
   - The build artifacts differ from `npm run build` (site build). Always run `npm run build` last before deploying `hosting/manifest.json`.

6. **D1 binding is not in `hosting/manifest.json` or `hosting/wrangler.toml`.**
   - The Worker needs the `DB` binding. The site relies on the D1 binding already attached to the production Worker.
   - Local rehearsal used a temporary config outside the repo with a local D1 binding. Confirm the `DB` binding is still attached in production before deploy day.

## Local D1 migration detail

Local D1 only (persist directory under `/tmp`, empty start).

Pass 1, all exit 0:

- `migrations/0001_scores.sql`
- `migrations/0002_quick.sql`
- `migrations/0003_reports.sql`
- `migrations/0004_run_tickets.sql`
- `migrations/0005_ugc_names.sql`
- `migrations/0006_steady.sql`
- `migrations/0007_duel_uses.sql`
- `migrations/0008_rate_limit.sql`
- `migrations/0009_moderation_hide.sql`
- `migrations/0010_rate_limit_counters.sql`
- `migrations/0011_duel_seat_grace.sql`

Pass 2 on the same database:

- 0001, 0002, 0003: exit 0
- 0004: exit 1, `duplicate column name: verified: SQLITE_ERROR`
- 0005: exit 0
- 0006: exit 1, `duplicate column name: steady: SQLITE_ERROR`
- 0007, 0008, 0009, 0010, 0011: exit 0

Tables and indexes present after both passes include `duel_uses`, `leaderboard_hidden_names`, `leaderboard_reports`, `matches`, `queue`, `rate_limit_counters`, `rate_limits`, `report_rate_limits`, `reports`, `results`, `rooms`, `runs`, and `scores`.

## Route check on local Worker

On merged head `7e5cc93` the unmodified shipping Worker started with `wrangler dev --local` on port 8794 with a temp config outside the repo and a local D1 (no live database, no live Worker). All data was fake. The earlier copy workaround was removed.

| Route | Status | Result |
| --- | --- | --- |
| `GET /` | 200 | HTML shell served. |
| `GET /support.html` | 307 to `/support` | `/support` serves the support page with 200. |
| `GET /api/health` | 404 | No health route. |
| `GET /api/scores?period=all` | 200 | `{"rows":[],"total":0}` before submit. |
| `POST /api/runs/start` | 200 | Returned `runId`, `seed`, `simVersion`. |
| `POST /api/scores` | 200 | Verified row `REHEARSAL` score 100 accepted with run ticket. |
| `GET /api/scores?period=all` after submit | 200 | Row present with a cache-busting query; plain GET hit the 30 s edge cache and still showed empty. |
| `POST /api/report` | 200 | `{"ok":true}` with fake name, mode and UTC+8 day. |
| `POST /api/quick/join` player 1 | 200 | `searching:true`. |
| `POST /api/quick/leave` player 1 | 200 | `left:true`. |
| `POST /api/quick/join` players 2 and 3 | 200 | Player 3 paired with player 2, match status `ready`. |
| `POST /api/quick/leave` players 2 and 3 | 200 | Both left cleanly. |
| `POST /api/rooms/create` | 200 | Room code `5QTN` (first run `FMZU`). |
| `POST /api/rooms/join` guest | 200 | Guest took seat `b`. |
| `GET /api/rooms/poll` owner | 200 | Room open with both seats. |
| `POST /api/rooms/leave` guest | 200 | Guest seat cleared. |

## Deploy-day checklist

Do these in order. Stop at the first failed check. Problems 1 and 2 are fixed and merged at `7e5cc93`; stop if the step 2 checks fail.

1. Check the branch and rollback base:

```bash
git fetch origin '+refs/heads/*:refs/remotes/origin/*'
git rev-parse origin/feature/release-merge
git rev-parse origin/main
```

`origin/main` must be `9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516`. Keep that hash for rollback.

2. Confirm both deploy blockers stay fixed:

```bash
grep -nE '^export' hosting/worker.js
node -e "const fs=require('fs');const m=JSON.parse(fs.readFileSync('hosting/manifest.json','utf8'));const need=['worker.js','leaderboard-rules.js','duel-powerups.js','worker-internals.js'];const have=m.modules.map(x=>x.path);for(const f of need){console.log(f, have.includes(f)||m.entrypoint===f?'listed':'MISSING')}"
```

The first command must show only `export default {`. All four modules (`worker.js`, `leaderboard-rules.js`, `duel-powerups.js`, `worker-internals.js`) must print `listed`.

3. Start on the release branch and install:

```bash
git switch feature/release-merge
git merge --ff-only origin/feature/release-merge
npm ci
```

4. RIGBY fills `CONTACT_EMAIL` and `GOVERNING_LAW` in `legal-tokens.json`. Keep the quotes and the comma.

5. Run the release string check, commit the legal values, and push the branch:

```bash
npm run release:check
git add legal-tokens.json
git commit -m "Fill legal tokens for 1.0.1"
```

The last line must start with `RELEASE STRING CHECK PASSED` and list no placeholders. Note: `npm run release:check` rebuilds `dist/` with `build:app` (the Capacitor build), so `npm run build` in step 7 must run last before deploy. Push `feature/release-merge` with the connected GitHub push, or plain `git push origin feature/release-merge` if it works.

6. RIGBY approves the merge. Merge to `main` first:

```bash
git fetch origin '+refs/heads/*:refs/remotes/origin/*'
git switch main
git merge --ff-only origin/main
git merge --no-ff origin/feature/release-merge -m "Release 1.0.1"
git rev-parse HEAD
```

Write down the merge commit hash for the revert fallback in step 12. Push `main` with the connected GitHub push, or plain `git push origin main` if it works.

7. Build from the merged `main`. Run `npm run build` last so `dist/` is the site build. `npm run release:check` replaces `dist/` with the Capacitor build, so `npm run build` must run after it and just before deploy:

```bash
git switch main
git merge --ff-only origin/main
npm ci
npm run build
grep -aE "^const VERSION" dist/sw.js
```

Write down the `VERSION` line in `dist/sw.js`.

8. Check the deploy manifest paths and the D1 binding before deploy:

```bash
test -f hosting/worker.js && test -f hosting/leaderboard-rules.js && test -f hosting/duel-powerups.js && test -f hosting/worker-internals.js && test -d dist && echo "manifest files present"
node -e "const fs=require('fs');const m=JSON.parse(fs.readFileSync('hosting/manifest.json','utf8'));const need=['worker.js','leaderboard-rules.js','duel-powerups.js','worker-internals.js'];const have=m.modules.map(x=>x.path);for(const f of need){console.log(f, have.includes(f)||m.entrypoint===f?'listed':'MISSING')}"
```

All four modules (`worker.js`, `leaderboard-rules.js`, `duel-powerups.js`, `worker-internals.js`) must print `listed`. In the Freebuff Sites production settings / Cloudflare dashboard, confirm the Worker still has the `DB` D1 binding. Do not deploy if the binding is missing.

9. D1 migrations (optional for a normal deploy because `ensureSchema` runs on the first API request). `0011_duel_seat_grace.sql` is optional and safe to re-run. On an empty database, apply `0001` to `0010` in order, then optionally `0011`. On an existing database, do not re-apply `0004_run_tickets.sql` or `0006_steady.sql`: they fail with `duplicate column name`. The Worker `ensureSchema` adds the three room columns and the two room indexes from 0011 on the first API request.

10. Deploy production from `hosting/manifest.json` in the Freebuff Sites tools. Do not run `wrangler deploy` against the live Worker from this rehearsal branch.

11. Post-deploy smoke checks (read-only; do not post fake scores or reports to the live database):

```bash
curl -fsS -o /dev/null -w "HTTP %{http_code}\n" https://neon-dodge-2xp8rz.freebuff.site/
curl -fsS https://neon-dodge-2xp8rz.freebuff.site/sw.js | grep -aE "^const VERSION"
curl -fsS -o /dev/null -w "HTTP %{http_code}\n" https://neon-dodge-2xp8rz.freebuff.site/api/scores?period=all
curl -fsSL -o /dev/null -w "HTTP %{http_code}\n" https://neon-dodge-2xp8rz.freebuff.site/support.html
curl -fsSL https://neon-dodge-2xp8rz.freebuff.site/support.html | grep -F '{{' || echo "No placeholders"
```

Expect HTTP 200 on `/` and `/api/scores?period=all`. On the local Worker, `/support.html` answers 307 to `/support`, which answers 200; with `-L` the support check must print HTTP 200 and `No placeholders`. The live `VERSION` line must match `dist/sw.js`. Do not use `/api/health`: it returns 404. Then open the live URL in Safari and check that the game loads and saves progress.

12. Rollback if something fails:

```bash
git fetch origin '+refs/heads/*:refs/remotes/origin/*'
git switch main
git reset --hard 9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516
git push --force-with-lease origin main
npm run build
```

If `git push --force-with-lease` fails, do not force push. Undo with a new commit instead, using the merge commit hash from step 6:

```bash
git switch main
git merge --ff-only origin/main
git revert -m 1 <merge-commit> --no-edit
npm run build
```

Push `main`, deploy production again from `hosting/manifest.json`, and check that `/` returns HTTP 200 and the live `VERSION` line matches `dist/sw.js`.
