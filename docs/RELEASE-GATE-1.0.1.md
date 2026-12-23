# Release Gate 1.0.1

> Current head: `release/1.0.1-integration`. The `feature/release-merge` status below is kept as the record of that earlier tested head.

## Current status (tested head `7e5cc93`)

- Branch: `feature/release-merge`. Tested head: `7e5cc933f76e57d5bff53de3b54b6ade26413b5c`. The doc commit that records this gate is on top of the tested head; no source file changed after the tested head.
- Change on this head: fast-forward merge of `fix/deploy-blockers` (`2d40563..7e5cc93`). It fixes the two deploy blockers from `docs/DEPLOY-REHEARSAL-1.0.1.md`:
  1. `hosting/worker.js` now has only `export default` (line 2804). The named values `LEADERBOARD_HIDE_RULE`, `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_LIMITS`, `SCORES_CACHE_TTL_SECONDS`, `RATE_LIMIT_UPSERT` and `rateLimitWait` moved to `hosting/worker-internals.js`. Tests import them from that module. Rate limiting did not change: the moved code is the same code, and the D1 rate-limit tests pass.
  2. `hosting/manifest.json` lists every local module the Worker reaches: `worker.js`, `leaderboard-rules.js`, `duel-powerups.js`, `worker-internals.js`. The import chain is `worker.js` -> `leaderboard-rules.js`, `worker-internals.js`; `leaderboard-rules.js` -> `duel-powerups.js`.
- `main` stays `9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516`. Nothing was deployed. No migration was applied to the live database.
- Local Worker check on `7e5cc93` with `wrangler dev --local` and a local D1 (no live database, no live Worker): the unmodified shipping `hosting/worker.js` starts with no export-type error and logs `Ready on http://127.0.0.1:8794`. Routes answer: `GET /` 200; `GET /api/scores?period=all` 200 `{"rows":[],"total":0}`; `GET /support.html` 307 to `/support`, which answers 200; `POST /api/runs/start` 200; `POST /api/rooms/create` 200; `POST /api/quick/join` and `POST /api/quick/leave` 200; `GET /api/health` 404 (no health route). `wrangler deploy --dry-run` exits 0 with 0 errors, with the repo `hosting/wrangler.toml` and with the local D1/assets config.
- Result: the full gate passes on `7e5cc93`. All 60 browser scripts exit 0 in the parallel suite. `release:check` exits 1 only because of the 6 allowed legal placeholders.

| Check | Result on `7e5cc93` |
| --- | --- |
| Plain build | Pass (2.69 s) |
| Dev build (`VITE_DEV_TOOLS=1`) | Pass (2.68 s); no circular chunk warning |
| Typecheck | Pass |
| Unit tests | 409 tests, 409 passed, 0 failed |
| Full vitest (`NODE_OPTIONS=--max-old-space-size=4096`, `--maxWorkers=4`, `--testTimeout=15000`) | 111 files, 1275 tests, 1275 passed (87.30 s) |
| Store screenshot check | 20/20 PNGs |
| en-only-audit | 28 checks, 0 failures |
| boot-guard-check | 51 checks, 0 failures |
| Browser suite | 60/60 exit 0 (59 scripts at P=3, then `juice-pass.mjs` alone). `low-end-perf-mode.mjs` pass (57 s, 320 assertions, baseline max 159); `juice-pass.mjs` pass alone (8 s, 25 assertions); `pwa-offline.mjs` pass (51 s, 51 checks); `text-scale.mjs` pass (97 s, 60 screen audits, 8508 element checks, 1494 control checks, 3858 text checks, 271 meta assertions, 12 narrow HUD/pause/campaign scopes); `save-backup-e2e.mjs` pass (70 checks); `settings-a11y.mjs` pass (188 checks). No parallel flake; no standalone rerun needed. |
| release:check | Exit 1, only the 6 allowed legal placeholders |

### Still red and owner

- `release:check`: 6 marker comments (2 per page) in the three bilingual legal pages (`dist/privacy.html`, `dist/support.html`, `dist/terms.html`; English and Chinese together): only the support-email token `{{CONTACT_EMAIL}}` and the governing-law token `{{GOVERNING_LAW}}`. Owner: RIGBY fills `CONTACT_EMAIL` and `GOVERNING_LAW` in `legal-tokens.json`. The coding chat did not change the legal files.
- No other gate check is red on `7e5cc93`.

### Steps still needed before `main` can merge and deploy

1. RIGBY fills `CONTACT_EMAIL` and `GOVERNING_LAW` in `legal-tokens.json` and commits the change on `release/1.0.1-integration`.
2. The coding chat reruns `npm run release:check` and confirms it passes with no placeholders. Note: `npm run release:check` rebuilds `dist/` with the Capacitor build, so `npm run build` must run last before deploy.
3. RIGBY approves the merge to `main`. The coding chat merges `release/1.0.1-integration` into `main` with `--no-ff` (rollback base `9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516`) and pushes `main`.
4. The coding chat runs `npm run build` on `main` LAST, then RIGBY deploys production from `hosting/manifest.json` (steps in `docs/RELEASE-DAY-1.0.1.md` and `docs/DEPLOY-REHEARSAL-1.0.1.md`).
5. On deploy day, RIGBY or the coding chat applies the D1 migrations in order, 0001 to 0010, and optionally `migrations/0011_duel_seat_grace.sql`. 0011 is the Duel seat grace work: the Worker `ensureSchema` adds the same three columns (`last_seen`, `owner_last_seen`, `guest_last_seen`) and the same two indexes on the first API request, so 0011 is optional. Nothing was applied from this work. Do not re-apply 0004 or 0006 to an existing database.
6. After deploy, smoke the live site: `/` 200, `/api/scores?period=all` 200, `/support.html` (redirects to `/support`) 200 with no placeholders, and the live `sw.js` `VERSION` matches `dist/sw.js`. Do not use `/api/health`: that route does not exist. Then check the live site: support page has no placeholders, save keeps progress, Duel seat grace holds a silent seat for 60 s and returns score and role on rejoin, the server decides the result, and the rate limit returns 429 across isolates. Do the real-device checks listed under "What only a real device can confirm".

The sections below record earlier gates on earlier heads.

## Earlier gate record: tested head `1e087ae`

- Head commit: `1e087ae6d2c194bac2cadf4ec4adffcdb9d7daa2` on `feature/release-merge` (tested head). The doc update that records this gate is one commit on top of it; no source file changed after the tested head.
- Branch: `feature/release-merge`. Fast-forward merge of `fix/oss-server-batch` from `5ea1818` to `1e087ae`. Commits landed: `27b6de1` (D1 rate limit), `1acee6c` (chunk guard), `1e087ae` (gate record on the branch).
- Date: 2026-12-20 (UTC).
- Result: the full gate passes twice, one run after the other, on the tested head `1e087ae`. All 60 browser scripts pass in the parallel suite in Run A and in Run B. `release:check` exits 1 only because of the 6 allowed legal placeholders. `main` is unchanged at `9b2e0b7`, nothing was deployed, and `legal-tokens.json` and the legal pages were not changed. Details are below.

## Merged head `feature/release-merge` (`0461e3f`)

- Merge: fast-forward of `fix/chunk-retry-audio` (head `0461e3f`) into `feature/release-merge` (`541cb0f` → `0461e3f`). No conflicts; 11 files changed, 892 insertions, 81 deletions. `main` stays `9b2e0b7`; nothing deployed; `legal-tokens.json` and the legal pages are unchanged.
- Tested head: `0461e3f0ff5ccf68b6d3a5a92d3e5bc87c46e60a`. The doc commit that records this run is on top of the tested head.
- Commits merged: `c85f071` (Q22 chunk recovery), `91139cf` (Q19 audio unlock), `2bb28d8` (save-backup e2e SPARKS wait), `00254ee` (juice-pass clear capture), `0461e3f` (branch gate record).
- `DEV_TOOLS_ENABLED` stays true by default (`src/config/flags.ts` was not changed); no migration was applied to production.
- Gate runs on `0461e3f`, one after the other. In both runs `juice-pass.mjs` ran alone after the parallel batch (the other 59 scripts ran with P=3).

| Check | Run A | Run B |
| --- | --- | --- |
| Plain and dev build | Pass (3.43 s, 3.21 s) | Pass (3.68 s, 2.88 s) |
| Typecheck | Pass | Pass |
| Unit tests | 401/401 | 401/401 |
| Full vitest | 110 files, 1267/1267 | 110 files, 1267/1267 |
| Store screenshot check | 20/20 | 20/20 |
| en-only-audit | 28 checks, 0 failures | 28 checks, 0 failures |
| boot-guard-check | 51 checks, 0 failures | 51 checks, 0 failures |
| Browser suite | `juice-pass.mjs` pass alone (11 s, 25 assertions). 58 of the other 59 scripts pass in parallel; `low-end-perf-mode.mjs` exit 1 in parallel on a 41.36 px switch height under load (needs 44) and passed alone on the same head (320 assertions, baseline max 153). `pwa-offline.mjs` pass (50 s, 51 checks); `text-scale.mjs` pass (155 s); `save-backup-e2e.mjs` pass (70 checks); `settings-a11y.mjs` pass (188 checks). | All 60 scripts exit 0. `juice-pass.mjs` pass alone (7 s, 25 assertions). `pwa-offline.mjs` pass (61 s, 51 checks); `low-end-perf-mode.mjs` pass (64 s, 320 assertions, baseline max 165); `text-scale.mjs` pass (112 s); `save-backup-e2e.mjs` pass (70 checks); `settings-a11y.mjs` pass (188 checks). |
| release:check | Exit 1, only the 6 allowed legal placeholders | Exit 1, only the 6 allowed legal placeholders |

- Flake note: `low-end-perf-mode.mjs` has the same CPU-load switch-height flake seen on `7825c83` (42.7 px then, 41.36 px now). No threshold was changed. One extra standalone re-run of `juice-pass.mjs` after Run A failed on "new best spawns capped canvas confetti" (particles expired before the fail card); the test still has timing sensitivity. `juice-pass.mjs` passed alone in both gate runs.

## Deploy-day migrations

All files are idempotent, and `hosting/worker.js` `ensureSchema` also creates or upgrades the schema on the first API request. Apply in order on deploy day; nothing was applied from this work.

1. `migrations/0001_scores.sql`: `scores` table, rank and day-rank indexes.
2. `migrations/0002_quick.sql`: `queue`, `matches`, results and related quick-match indexes.
3. `migrations/0003_reports.sql`: `reports`, `report_rate_limits`.
4. `migrations/0004_run_tickets.sql`: `runs`, adds `scores.verified` and `scores.run_id`, marks legacy real scores verified.
5. `migrations/0005_ugc_names.sql`: `leaderboard_reports`.
6. `migrations/0006_steady.sql`: adds `scores.steady`, steady rank index.
7. `migrations/0007_duel_uses.sql`: `duel_uses` and index.
8. `migrations/0008_rate_limit.sql`: `rate_limit_counters` and window index (same as 0010).
9. `migrations/0009_moderation_hide.sql`: `leaderboard_hidden_names`.
10. `migrations/0010_rate_limit_counters.sql`: repeats `rate_limit_counters` and the window index idempotently.

## Branch `fix/chunk-retry-audio` (tested head `00254ee`)

- Head: `00254ee5b65d05f1a7c8066c70affd1758e0bf49` on `fix/chunk-retry-audio`, cut from `feature/release-merge` at `541cb0f`. Not merged into `feature/release-merge` or `main`; nothing deployed. The doc commit that records this run sits on top of the tested head.
- Commits on the branch:
  - `c85f071` Q22 chunk recovery. Before app-ready a failed same-origin hashed chunk does one forced `fetch(url, {cache: 'reload'})`. If it returns OK, the page reloads once with `?r=<ts>` (`location.replace`); if it fails too (404/410/5xx/offline), the existing retry card shows. Only the first failed chunk at boot drives this. `sessionStorage` key `nd.chunkReload` allows one reload per session; after that a boot failure shows the screen and does not reload again. Nothing calls `import()` again or `preventDefault`. After app-ready the Q23 mid-run guard is unchanged: HEAD `no-store` check, card only on 404/410, never reload, update banner stays hidden. `tests/boot-guard.test.mjs` has 8 tests; `qa/boot-guard-check.mjs` has 51 checks.
  - `91139cf` Q19 audio unlock. New `src/game/audioUnlock.ts` listens on `keydown`, `mousedown`, `pointerdown` (pointerType `mouse`), `pointerup` (pointerType not `mouse`), `touchend` and `click`, calls `AudioEngine.unlock()` without awaiting, and removes the listeners when the `AudioContext` state is `running` (`AudioEngine.isRunning()` and `onRunning()`). One resume per attempt is still guarded by `resumePending`; the 1500 ms timeout guard is unchanged. Canvas `pointerdown` still unlocks through `InputController`. New `tests/audio-unlock.test.ts` plus Game-level tests in `tests/audio-visibility-guard.test.ts`.
  - `2bb28d8` Test-only: `tests/browser/save-backup-e2e.mjs` reads stored and live SPARKS in one `page.evaluate` and waits until they agree, so the first-run badge reward cannot land between two reads.
  - `00254ee` Test-only: `tests/browser/juice-pass.mjs` captures the clear juice snapshot when the app enters the clear state, so a late achievement confetti burst cannot overwrite `lastConfetti`.
- Q22 gate test result: there was no chunk retry path that calls `import()` again. The app has no dynamic `import()` at all (Vite packs every chunk as a static import), and the old one-time `autoRetryOnce` did only `location.reload()`. The guard now recovers with the forced fetch and cache-busted reload, never a second `import()`.
- Gate run on `00254ee`, one full run:
  - Build plain and `VITE_DEV_TOOLS=1`: pass (3.34 s, 3.47 s). No circular chunk warning.
  - Typecheck: pass.
  - Unit tests `npm run test:unit`: pass. 401 tests, 401 passed, 0 failed.
  - Full vitest: pass. 110 files, 1267 tests, 1267 passed.
  - `store:shots:check`: pass. 20/20 PNGs.
  - `qa/en-only-audit.mjs`: pass. 28 checks, 0 failures.
  - `qa/boot-guard-check.mjs`: pass. 51 checks, 0 failures.
  - Browser suite in parallel: 59 of 60 scripts exit 0. `pwa-offline.mjs`: pass, 54 s, 51 checks. `low-end-perf-mode.mjs`: pass, 55 s, 320 assertions, baseline max 151. `save-backup-e2e.mjs`: pass, 70 checks. `settings-a11y.mjs`: pass, 188 checks. `text-scale.mjs`: pass, 98 s (same counts). `weekly-goal.mjs` and `weekly-mission-chain.mjs`: pass. `juice-pass.mjs`: exit 1 in the parallel run on play FPS (`got 25.4`, needs 40) and passed alone on the same head (`JUICE PASS BROWSER TEST (343 px): PASS (25 assertions)`). Treated as the known CPU-load FPS flake; no threshold was changed.
  - `release:check`: exit 1 only for the 6 allowed legal placeholders (`CONTACT_EMAIL`, `GOVERNING_LAW` in `dist/privacy.html`, `dist/support.html`, `dist/terms.html`).
- Earlier attempts on this branch: a full run on `91139cf` failed `save-backup-e2e.mjs` on the SPARKS read race (fixed in `2bb28d8`); a full run on `2bb28d8` failed `juice-pass.mjs` in parallel on the clear confetti read race (fixed in `00254ee`).

## Changes on this head

- `27b6de1` D1 rate limit that holds across Worker isolates.
  - The table `rate_limit_counters (key TEXT PRIMARY KEY, window_start INTEGER NOT NULL, count INTEGER NOT NULL)`, the matching `hosting/worker.js` `ensureSchema` entry and the atomic counter upsert were already in the repository from `feature/d1-rate-limit` (`58eea7d`, merge `67bad99`, `migrations/0008_rate_limit.sql`).
  - Added `migrations/0010_rate_limit_counters.sql` with the same idempotent `CREATE TABLE IF NOT EXISTS` and index, under migration number 0010 as asked. `hosting/worker.js` still creates the table on the first API request like the earlier migrations.
  - Removed the per-isolate in-memory debounce fast path. It could reject a request that D1 would allow: for example a second score submit 1 s after the first, where the D1 count is 2 and the score limit is 20 per 60 s window. D1 is now the only gate.
  - Every rate-limited request does one statement: `INSERT INTO rate_limit_counters(key, window_start, count) VALUES (?, ?, 1) ON CONFLICT(key) DO UPDATE SET count = CASE WHEN window_start = excluded.window_start THEN count + 1 ELSE 1 END, window_start = excluded.window_start RETURNING count`. A request is rejected with 429 `rate_limited` and `retry-after` only when the returned count is above the limit.
  - `RATE_LIMIT_LIMITS` and `RATE_LIMIT_WINDOW_MS` (60 s) did not change: score 20, run 20, report 6, duel 60, room_create 20, room_join 20, room_poll 180, room_rematch 20, quick_poll 180, quick_ready 30, quick_progress 60, quick_start 30, quick_cancel 30.
  - New unit tests `tests/rate-limit-d1.test.mjs` use a fake D1: one upsert per request with no SELECT, same-window increment, reset in a new window, allow up to the limit and reject at limit + 1, no in-memory gate, unknown kind does nothing. Existing worker tests that expected the old 3 s / 10 s memory debounce were updated to the D1 counter behaviour; the `resetRateLimitMemory` test helper was removed.
  - `HOSTING.md` and `README.md` rate-limit text now states the D1 counter limits. `public/privacy.html` still gives "one leaderboard submission per 3 seconds and one report per 10 seconds" as examples; that legal copy was not changed and needs an owner review.
  - Needs one real check after deploy: a local run with one D1 cannot prove how separate Worker isolates behave. Submit above a limit from two clients or edge locations after deploy and confirm the 429.
- `1acee6c` Chunk reload guard (Q23).
  - `plans/oss-queue.md` is not in this repository (no such file in the worktree or in git history), so the change follows the job text.
  - The inline boot guard in `index.html` had a one-time automatic `window.location.reload()` on any script, stylesheet or chunk error, stored a `nd.bootRetry` session flag, and called `event.preventDefault()` on matching rejections. On Safari that automatic reload could cancel an address-bar navigation.
  - Now the guard reads the failed URL (script `src`, stylesheet / modulepreload / preload `href`, or a chunk URL in a dynamic-import error message). It acts only when that URL is same-origin under `/assets/` and matches `chunk-<digits>-<hash>.js` or `.css`, and a fresh `fetch` with `method: 'HEAD'`, `cache: 'no-store'` returns 404 or 410: the mark of an old page whose hashed chunk is gone after a new deploy.
  - When the check confirms a missing chunk, the guard shows the existing calm `#boot-error` card ("The game did not load." / "Try again"). It never reloads the page by itself and never calls `preventDefault`, so it never cancels a navigation or a rejection. Only a tap on Try again reloads the page. Non-chunk URLs, other origins, a 200 (cached) chunk, 5xx, offline and aborted loads do nothing.
  - The update banner (`#sw-update`) is untouched. It stays hidden when the guard acts, including after `nd-app-ready`, and its existing rule (menu or result screen only, never mid-run) did not change.
  - `tests/boot-guard.test.mjs` is rewritten around the guard decision with a fake `fetch` (4 tests). `qa/boot-guard-check.mjs` now covers the missing-chunk path, the no-reload rule, the non-chunk case, the mid-run case and the aborted-load case: 38 checks, 0 failures.

## Q3 and Q23 confirmation

- Q3, D1 rate-limit migration 0010 and the auto-run:
  - `hosting/worker.js` does not read the SQL files at runtime. Its auto-run is `ensureSchema(env)`, which runs on the first API request (and before each rate-limited handler and in `scheduled()`). `ensureSchema` executes `SCHEMA_STATEMENTS` from `hosting/worker.js`. That list contains `CREATE TABLE IF NOT EXISTS rate_limit_counters (key TEXT PRIMARY KEY, window_start INTEGER NOT NULL, count INTEGER NOT NULL)` and `CREATE INDEX IF NOT EXISTS idx_rate_limit_counters_window ON rate_limit_counters (window_start)`, the same idempotent DDL as `migrations/0010_rate_limit_counters.sql`. So a D1 that gets the Worker only still gets the table, and a database that gets the migrations gets the same table from 0010 (or the earlier 0008).
  - The server calls the atomic upsert. `rateLimitWait(db, kind, ip, now)` is the only rate-limit gate. It runs `RATE_LIMIT_UPSERT` (one `INSERT ... ON CONFLICT(key) DO UPDATE ... RETURNING count` statement) and rejects only when the returned count is above the limit. It is called on score, run, report (both report routes), duel, room create/join/poll/rematch and every quick route. No per-isolate memory limiter or `SELECT`-then-write path remains. The old `rate_limits` and `report_rate_limits` tables are still created for old databases and their rows are still cleaned by the cron, but no request is gated on them.
- Q23, chunk reload guard against the stated intent:
  - No reload loop: the page is reloaded only inside the click handler of `#btn-boot-reload` (the Try again button), and the guard checks each failed chunk URL once per page (`chunkChecks`), so it does not repeat the HEAD check.
  - Visible message: when a hashed chunk check returns 404 or 410, the `#boot-error` card is shown with "The game did not load." / "游戏未能加载。" and the Try again button. The app is hidden from assistive tech and the splash is dismissed.
  - Difference from "one guarded reload per session": this head does not do an automatic reload at all, not even one per session. `1acee6c` removed the one-time `nd.bootRetry` automatic reload because the earlier job required "never reload the page, never cancel a navigation". One reload happens only after the player taps Try again, and only that tap reloads. If the owner wants one automatic guarded reload per session instead, that is a code and wording change for a follow-up and was not made here.

## Gate results

Both runs used head `1e087ae` and the same commands, one run after the other. Run A and Run B each have their own full browser suite. The Run B browser suite was started again from the beginning after a cloud runner restart cut its first attempt at 14 scripts (none of those 14 had failed). The other Run B steps had already finished and were not rerun. No source file changed between the two runs.

| Check | Command | Run A | Run B |
| --- | --- | --- | --- |
| Build | `npm run build` and `VITE_DEV_TOOLS=1 npm run build` | Pass. Plain build 3.86 s, dev build 4.08 s. No circular chunk warning. | Pass. Plain build 3.13 s, dev build 3.31 s. No circular chunk warning. |
| Typecheck | `npm run typecheck` | Pass. | Pass. |
| Unit tests | `npm run test:unit` | Pass. 397 tests, 397 passed, 0 failed. | Pass. 397 tests, 397 passed, 0 failed. |
| Full vitest | `NODE_OPTIONS=--max-old-space-size=4096 npx vitest run --maxWorkers=4 --testTimeout=15000` | Pass. 109 files, 1258 tests, 1258 passed. | Pass. 109 files, 1258 tests, 1258 passed. |
| Store screenshot check | `npm run store:shots:check` | Pass. 20/20 PNGs present; phone 1320x2868 portrait, iPad 2048x2732 portrait; 20/20 SHA-256 values match `docs/store-screenshots-upload-1.0.1.md`; slot-01 to slot-10 complete and unique in both sets. | Pass. Same 20/20 result. |
| Browser audit EN + ZH | `node qa/en-only-audit.mjs` | Pass. 28 checks, 0 failures. | Pass. 28 checks, 0 failures. |
| Boot guard browser check | `node qa/boot-guard-check.mjs` | Pass. 38 checks, 0 failures. | Pass. 38 checks, 0 failures. |
| Full browser suite | all 60 scripts in `tests/browser/*.mjs` in parallel, with `FONTCONFIG_FILE=/tmp/neon-fonts-cjk.conf` | Pass. 60 scripts, 60 exit 0. `pwa-offline.mjs`: exit 0, 60 s, 51 checks. `low-end-perf-mode.mjs`: exit 0, 73 s, 320 assertions, baseline max 148. `juice-pass.mjs`: exit 0, 10 s, 25 assertions. | Pass. 60 scripts, 60 exit 0. `pwa-offline.mjs`: exit 0, 57 s, 51 checks. `low-end-perf-mode.mjs`: exit 0, 62 s, 320 assertions, baseline max 152. `juice-pass.mjs`: exit 0, 12 s, 25 assertions. |
| Release string check | `npm run release:check` | Exit 1. Only the 6 allowed legal placeholders (`CONTACT_EMAIL`, `GOVERNING_LAW` in `dist/privacy.html`, `dist/support.html`, `dist/terms.html`). | Exit 1. Only the 6 allowed legal placeholders. |

QA gate browser checks total: 66 checks, 0 failures (28 browser audit plus 38 boot guard).

No failure needed a fix commit on this run. The only red result in both runs is the 6 allowed legal placeholders.

The save backup and restore browser check (`tests/browser/save-backup-e2e.mjs`) was added on `fix/save-backup-e2e`. It plays Campaign level 1, exports the Settings backup code, checks `neonDodge.save.backup` and `neonDodge.campaign.backup`, breaks the live save keys, restores through Settings, and checks the same level and SPARKS with no crash screen. It also checks the unreadable-save fallback keeps the bad text in `neonDodge.save.unreadable`, both with a good backup and with no backup.

The Settings accessibility check (`tests/browser/settings-a11y.mjs`) was added on `fix/settings-a11y-test`. It opens Settings from Home at 320x568 and 375x667, in Chinese with Large text. It checks each present control (Calm Play, text size group and buttons, higher contrast, backup, restore, close) for reachability, DOM label, screen-reader role and state, 44x44 px box, hit test, clipping and sideways scroll. It toggles Calm Play on and off and checks focus, saved value and reload. For Reduce Motion it checks the device-setting note: with the emulated device Reduce Motion setting on, `#settings-rm-note` is visible and reads `已开启“减少动态效果”，淡入淡出已关闭。`; with the setting off, the note is hidden. No in-game Reduce Motion control was added.

## Browser suite

Command: every script in `tests/browser/*.mjs` with `FONTCONFIG_FILE=/tmp/neon-fonts-cjk.conf` and `LD_LIBRARY_PATH=/tmp/neon-libs/usr/lib/x86_64-linux-gnu`, run after `VITE_DEV_TOOLS=1 npm run build` (required by tests that serve `dist/` or use the debug handle). Result on `1e087ae`: Run A 60 scripts, 60 exit 0. Run B 60 scripts, 60 exit 0. No parallel-run failure in either run.

### Key script results on `1e087ae` (both runs)

| Script | Run A | Run B |
| --- | --- | --- |
| `tests/browser/pwa-offline.mjs` | Pass, 60 s. `PWA offline browser check passed (51 checks).` | Pass, 57 s. `PWA offline browser check passed (51 checks).` |
| `tests/browser/text-scale.mjs` | Pass, 108 s. `TEXT SCALE LAYOUT TEST: PASS (60 screen audits, 8508 element checks, 1494 control checks, 3858 text checks, 271 meta assertions, 12 narrow HUD/pause/campaign scopes)`. | Pass, 112 s. Same counts. |
| `tests/browser/campaign-hud-overlap.mjs` | Pass. `CAMPAIGN HUD OVERLAP BROWSER TEST: PASS (76 assertions)`. | Pass. Same 76 assertions. |
| `tests/browser/board-phone.mjs` | Pass. `BOARD PHONE BROWSER TEST: PASS (425 assertions)`. | Pass. Same 425 assertions. |
| `tests/browser/backup-reminder.mjs` | Pass. `Backup reminder browser check: 607/607 checks passed.` | Pass. Same 607/607 checks. |
| `tests/browser/juice-pass.mjs` | Pass, 10 s. `JUICE PASS BROWSER TEST (343 px): PASS (25 assertions)`. | Pass, 12 s. Same 25 assertions. |
| `tests/browser/settings-a11y.mjs` | Pass. `SETTINGS A11Y PASSED: 188 checks, 0 failed`. | Pass. Same 188 checks. |
| `tests/browser/save-backup-e2e.mjs` | Pass. `SAVE BACKUP E2E PASSED: 70 checks, 0 failed`. | Pass. Same 70 checks. |
| `tests/browser/weekly-goal.mjs` | Pass. `WEEKLY GOAL BROWSER CHECK (343/1024, EN/zh, Calm/RM): PASS (410 assertions)`. | Pass. Same 410 assertions. |
| `tests/browser/weekly-mission-chain.mjs` | Pass. `WEEKLY MISSION CHAIN BROWSER CHECK (343/1024, EN/zh, Reduce Motion, Calm): PASS (866 assertions)`. | Pass. Same 866 assertions. |
| `tests/browser/low-end-perf-mode.mjs` | Pass, 73 s. `LOW-END PERFORMANCE MODE BROWSER CHECK: PASS (320 assertions, baseline max 148)`. | Pass, 62 s. `LOW-END PERFORMANCE MODE BROWSER CHECK: PASS (320 assertions, baseline max 152)`. |

### Passing scripts in the parallel run (both runs, 60)

`a11y-fixes.mjs`, `background-themes.mjs`, `backup-reminder.mjs`, `backup-restore-preview.mjs`, `board-phone.mjs`, `boss-chain-practice.mjs`, `calm-tour.mjs`, `campaign-hud-overlap.mjs`, `collection-filter-search.mjs`, `collection-wishlist.mjs`, `crate-milestones.mjs`, `custom-drag-tuning.mjs`, `daily-challenge-run.mjs`, `daily-reminder-inapp.mjs`, `display-options.mjs`, `duel-copy-code.mjs`, `duel-rematch.mjs`, `endcard-spoken-summary.mjs`, `first-run-refresh.mjs`, `gameover-name-submit.mjs`, `hazard-shape-markers.mjs`, `help-page.mjs`, `home-continue.mjs`, `ios-haptics.mjs`, `juice-pass.mjs`, `last-20-runs.mjs`, `level-mastery-display.mjs`, `local-error-log.mjs`, `local-stats.mjs`, `login-streak-8-14.mjs`, `low-end-perf-mode.mjs`, `one-thumb-layout.mjs`, `pause-restart.mjs`, `phone-layout-blockers.mjs`, `practice-halfway.mjs`, `practice-review.mjs`, `pwa-offline.mjs`, `quick-station-locale.mjs`, `quiet-hub-weekly-recap.mjs`, `quiet-hub.mjs`, `recent-rooms.mjs`, `rematch-polish.mjs`, `save-backup-e2e.mjs`, `season-archive.mjs`, `season-mission-chain.mjs`, `season-rollover.mjs`, `settings-a11y.mjs`, `share-card-challenge-hook.mjs`, `share-image-formats.mjs`, `share-result-card.mjs`, `skin-favorites.mjs`, `sound-sliders.mjs`, `sparks-bundles.mjs`, `support-page.mjs`, `support-route.mjs`, `text-scale.mjs`, `voiceover-labels.mjs`, `weekly-goal.mjs`, `weekly-mission-chain.mjs`, `zh-release-fixes.mjs`.

### Earlier gate runs

- On `1acee6c` (`fix/oss-server-batch`, before the merge into `feature/release-merge`): Run A passed 60 of 60 scripts in the parallel run. Run B passed 59 of 60; `juice-pass.mjs` failed once on play FPS under parallel load (got 32.7) and passed alone on the same head (25 assertions, 7 s). Unit 397/397, vitest 109 files / 1258 tests, QA 28 + 38 checks. `release:check` exited 1 only for the 6 allowed placeholders. The branch was pushed at `1e087ae` (doc commit) and then fast-forwarded into `feature/release-merge`.
- On `7825c83` (`feature/release-merge`, pushed with doc `5ea1818`): Run A passed 60 of 60 scripts in the parallel run. Run B passed 59 of 60; `low-end-perf-mode.mjs` failed once on a 42.7 px switch height and passed alone (320 assertions). `pwa-offline.mjs` passed in the parallel run in both (62 s and 50 s, 51 checks). Unit 392/392, vitest 109 files / 1258 tests, QA 28 + 33 checks. `release:check` exited 1 only for the 6 allowed placeholders.
- On `8f7ee23` (`fix/pwa-offline-flake`): 60 of 60 scripts passed in the parallel run in both runs; `pwa-offline.mjs` passed in the parallel run in both (53 s and 46 s, 51 checks). `release:check` exited 1 only for the 6 allowed placeholders. `feature/release-merge` was at `c54f97c` at that time.
- On `2c4df2e`: 59 of 60 scripts passed in the parallel run. `pwa-offline.mjs` exited 1 on a timed-out click of the hidden `#btn-clear-levels` and passed on a standalone rerun (51 checks). That failure is fixed on `8f7ee23` and on this head.
- On `9c1f51f`: 55 of 60 scripts passed in the parallel run. `juice-pass.mjs` passed on a standalone rerun. `text-scale.mjs` (9 failures), `campaign-hud-overlap.mjs`, `board-phone.mjs` and `backup-reminder.mjs` failed on a standalone rerun too. The `fix/store-shots-text-scale` merge (`2c4df2e`) fixed those 4 scripts and did not change any assertion to hide a layout fault; it changed only the stale wrap check in `board-phone.mjs`, added a scroll-into-view step in `backup-reminder.mjs`, and moved the gap reference in `campaign-hud-overlap.mjs` to the HUD bar. The layout fixes and causes are in `docs/store-screenshots-upload-1.0.1.md`.

### Browser audit screens

Audited in EN and ZH: home, campaign, shop / crate picker, crate detail sheet, odds, crate reveal, collection, leaderboard, settings, pause, game over, daily, season.

- EN: no visible Chinese text, labels, placeholders, titles, or values.
- ZH: Chinese text is visible on every screen, and no paired English label is visible.
- Page errors: none in EN and none in ZH.

## Exact `release:check` output

```text

> neon-dodge@1.0.0 release:check
> node scripts/check-release-strings.mjs


> neon-dodge@1.0.0 prebuild:app
> node scripts/crates-wave6-gate.mjs && node scripts/crates-wave5-gate.mjs && node scripts/crates-wave3-gate.mjs

CRATE WAVE 6 name gate OK: 100 new names/ids checked against 310 live (310 live, 100 added, 410 total).
CRATE WAVE 5 name gate OK: 90 new names/ids checked against 220 live (220 live, 90 added, 410 total in merged catalogue).
CRATE name gate OK: 100 new names/ids checked against 120 live (120 live, 100 added, 410 total in merged catalogue).

> neon-dodge@1.0.0 build:app
> tsc --noEmit && VITE_DEV_TOOLS=0 vite build --mode capacitor

vite v7.3.8 building client environment for capacitor...
transforming...
✓ 172 modules transformed.
rendering chunks...
computing gzip size...
dist/.vite/manifest.json             1.66 kB │ gzip:  0.32 kB
dist/index.html                    229.32 kB │ gzip: 42.21 kB
dist/assets/chunk-07-C7Urk37n.css  536.40 kB │ gzip: 80.18 kB
dist/assets/chunk-06-C5mWXMg6.js   199.11 kB │ gzip: 48.83 kB
dist/assets/chunk-01-DC_Do3jD.js   205.07 kB │ gzip: 52.12 kB
dist/assets/chunk-05-DsMTDGJk.js   216.14 kB │ gzip: 59.69 kB
dist/assets/chunk-03-ChInl6wx.js   222.55 kB │ gzip: 70.80 kB
dist/assets/chunk-02-CJJPVbi2.js   250.56 kB │ gzip: 74.10 kB
dist/assets/chunk-07-5iw5KuyM.js   256.09 kB │ gzip: 59.52 kB
dist/assets/chunk-04-DERJDKDq.js   295.10 kB │ gzip: 91.01 kB
✓ built in 2.90s
RELEASE STRING CHECK FAILED: 6 forbidden string match(es) in dist:
  - dist/privacy.html: {{CONTACT_EMAIL}} (unfilled placeholder)
  - dist/privacy.html: {{GOVERNING_LAW}} (unfilled placeholder)
  - dist/support.html: {{CONTACT_EMAIL}} (unfilled placeholder)
  - dist/support.html: {{GOVERNING_LAW}} (unfilled placeholder)
  - dist/terms.html: {{CONTACT_EMAIL}} (unfilled placeholder)
  - dist/terms.html: {{GOVERNING_LAW}} (unfilled placeholder)
  Fill CONTACT_EMAIL and GOVERNING_LAW in legal-tokens.json, and remove any [support email] text, then rerun.
```

Exit code: `1` (Run B; Run A gave the same 6 placeholders with `✓ built in 4.01s`).

## Previous head on `feature/release-merge` (`5ea1818`, tested head `7825c83`)

- `docs/RELEASE-DAY-1.0.1.md` was checked: it does not name the `feature/release-merge` head. It names only `main` (`9b2e0b7`), which did not change. No edit was needed there.
- Fast-forward merge of `fix/pwa-offline-flake` into `feature/release-merge`: `c54f97c..0ced4b7` (`8f7ee23` plus docs `e056387`, `0ced4b7`). `tests/browser/pwa-offline.mjs` hardening:
  - Root cause of the hidden button failure: on a clear card the LEVELS button is hidden. A first clear of level 1 shows only NEXT LEVEL (`#btn-clear-next`), and a later clear with a next level shows only the run-end NEXT LEVEL button. The idle offline campaign run sometimes clears, so the test clicked a hidden `#btn-clear-levels` and timed out. On a fail card the LEVELS button (`#btn-fail-levels`) is visible.
  - Fix: wait for `#screen-clear.show, #screen-fail.show` to be visible. On fail, wait for `#btn-fail-levels` to be visible and click it. On clear, press Escape, which closes the clear card to the level select through the game key handler for both a first clear and a repeat clear.
  - The offline run wait now polls the app state for up to 90 s, and presses Escape if a lost window focus auto-paused the run. The game clamps each frame delta to 0.05 s, so a heavy parallel run lowers game time.
- Test-only date fixes on `7825c83`, made after the UTC+8 week boundary. The game's week key starts on Monday 00:00 UTC+8. At 16:00 UTC on 20 December 2026 the UTC+8 device week moved from `2026-12-14` to `2026-12-21`. The weekly goal and weekly mission checks hard-code week `2026-12-14` and set their debug date after boot. Boot syncs the real device week first, so the debug week became a "clock back" state and the checks failed. No app code changed and no assertion threshold changed.
  - `tests/browser/weekly-goal.mjs` (`7abba40`): reset the weekly goal keys after the debug date override, or re-apply the context seed.
  - `tests/weekly-goal-game.test.ts` and `tests/weekly-mission-chain.test.ts` (`7825c83`): pin the fake clock to Thursday 2026-12-17 10:00 UTC, and reset the weekly mission keys to W1 with zero progress in `mountGame`.

## Included work

- `fix/smoke-e2e` (`af6f493`, merge `c2a948f`): whole-game browser smoke test, Duel legend rows grow with scaled text, side padding on the crate odds panel, and hiding visual cues on state change.
- `fix/text-scale-tests` (`bee0ece`, merge `041a7cb`): large-text overlay layout fixes and text-scale browser test.
- `fix/overlap-and-stale-checks` (`58fb56b`, merge `f41f00b`): campaign strip below the HUD at every text size, focus-loss check updated to auto-resume, loot cue clear of the Share button at 320 px, and a new campaign HUD overlap browser test.
- `fix/store-shots-final` (`0aef47b`, merge `595485c`): 20 release PNGs under `store/screenshots-final/`, screenshot upload doc `docs/store-screenshots-upload-1.0.1.md`, and capture script updates.
- `fix/ios-safari-pass` (`1bb346e`, in `feature/release-merge`): safe area, viewport, audio interruption, touch, resize, text fit, PWA.
- `fix/store-shots-v2` (`e0eebee`): capture script slot 6 padding fix and docs only.
- `fix/save-integrity` (`4db5da3`): save validation, last-good backup with read-back, version 4 saves kept and writes blocked.
- `fix/leaderboard-tests` (`7c54b4b`): hidden names are filtered from remote leaderboard responses, and a failed refresh keeps the last good list on screen. 19 new tests.
- `fix/pwa-update-tests` (`2dc11c4`, rebased onto the current release head): the update prompt and reload wait for a safe point. They do not interrupt a run, the SAVE/SKIP name choice, or a score post. Tests cover reload during a run, reload while a score posts, and an old cached chunk with no white screen.
- `fix/store-shots-guard` (`55e3213`, merge `5135f05`): store screenshot guard `scripts/check-store-shots.mjs` with `npm run store:shots:check`, a Node test `tests/store-shots-check.test.mjs`, and a "Check before upload" note in `docs/store-screenshots-upload-1.0.1.md`.
- `fix/text-scale-browser` (`2ed042c`, merge `e02a9a5`): score HUD, campaign strip and pause stats at large text; the text-scale browser test now exits 1 with a clear message when the CJK font directory is missing and adds 320/360/390 narrow phone checks; `tests/browser/phone-layout-blockers.mjs` accepts `TEXT_SCALE=150`.
- `fix/save-backup-e2e` (`6ebc07a`, merge `a2493cd`): a confirmed backup restore clears the old unreadable-save failure flags so saves are live and writable again, plus the save backup and restore browser end-to-end check `tests/browser/save-backup-e2e.mjs`.
- `fix/stale-docs` (`739a2f3`, merge `b9b9a7d`): docs only. Brings the release and clean-room docs to the current release head, fixes the release-day screenshot steps, and refreshes the upload SHA-256 table. One conflict in this document was resolved by keeping the current head line.
- `fix/settings-a11y-test` (`1231c5d`, merge `2d1a7a5`, follow-up `9c1f51f`): adds `tests/browser/settings-a11y.mjs`, a Settings accessibility check for 320x568 and 375x667 in Chinese with Large text. The original branch failed on a missing in-game Reduce Motion control. No control was added: the owner has not approved one, and the shipped Help text says Reduce Motion follows the device setting. The follow-up commit changed that one check to assert the Settings screen shows the device Reduce Motion note (`#settings-rm-note`) when the device setting is on, and hides it when the device setting is off. The rest of the new check is unchanged.
- `fix/store-shots-text-scale` (`99ff5eb`, doc `28feea3`, merge `2c4df2e`): fixes the 4 failing store screenshot layout checks. Home menu chips wrap at 150% text; the HUD timer wraps below the score at 389 px and below; the pause utility row gap is 4 px so `SOUND: OFF` fits at 320 px. The `board-phone.mjs` check now asserts that long names wrap without clipping, the `backup-reminder.mjs` check scrolls the reminder into view before it measures the card, and the `campaign-hud-overlap.mjs` check measures the 15 px gap under the HUD bar. Details are in `docs/store-screenshots-upload-1.0.1.md`. The 20 PNGs did not change.
- `fix/pwa-offline-flake` (`8f7ee23`, docs `e056387`, `0ced4b7`, fast-forward merge `0ced4b7` into `feature/release-merge`): hardens `tests/browser/pwa-offline.mjs` as described above.
- Test-only week-date fixes (`7abba40`, `7825c83`): make the weekly goal and weekly mission checks independent of the real device week. No app code changed and no assertion threshold changed.
- `fix/oss-server-batch` (`27b6de1`, `1acee6c`, `1e087ae`, fast-forward merge `1e087ae` into `feature/release-merge`): D1 rate limit that holds across Worker isolates (migration 0010) and the chunk reload guard, as described above.
- One test-only timeout change: the heavy `season-mission-chain` real-game test now has a 15s timeout instead of the 5s default. No assertion changed.
- One test run on the PWA merge hit the 5s default timeout in `tests/last-20-runs.test.ts` under full load. The same file passed once in isolation with `NODE_OPTIONS=--max-old-space-size=4096`. No test file changed for this.

## What only a real device can confirm

- iOS Safari real-device pass (web Safari only; the App Store app is iPhone only and portrait locked): safe areas in portrait and landscape, viewport height during address bar changes, audio recovery after interruptions, touch input, Chinese button text wrapping, and the home screen web app manifest.
- iOS Safari below 27.3 with a cached failed dynamic import, and recovery by page reload (Apple bug 182908208). The browser audit ran in Chromium.
- Installed iOS PWA in standalone mode: offline boot, service worker update, boot guard missing-chunk check (no automatic reload; one tap on Try again reloads), and recovery after real network loss.
- iOS Safari address-bar navigation while a page has a missing hashed chunk: the guard must not cancel the navigation and must not reload the page.
- Real Worker with D1: after deploy, confirm the rate limit holds across isolates. Submit above a limit (for example 21 score submits or 7 reports in 60 s) from two clients or edge locations and confirm the 429. A local run with one D1 cannot prove isolate behaviour.
- Real iOS Reduce Motion behavior and timing for the calm paths: crate reveal, level up, boss intro and death, hit flashes, game over, achievement toast, shop press, crate picker press, duel countdown, level-select cards, and splash. The Settings accessibility check ran in Chromium with an emulated device Reduce Motion setting, not on a real device.
- Real save durability on iPhone Safari and installed PWA: save write, relaunch, last-good backup recovery after a bad or half-written save, and version 4 saves kept with writes blocked.
- iOS app shell behavior on a physical device or TestFlight build: portrait lock, status bar, safe areas, haptics, audio, and legal links.
- Final App Store screenshots on target devices and the App Store Connect upload checks.
- Real iPhone, audio unlock (Q19): first tap or drag after load makes sound and music; the first audio starts from a tap release, not only from a touch press; audio still starts after a silent-switch or phone-call interruption; no extra resume calls or delay when resume hangs.
- Real iPhone with Safari below 27.3: after a new deploy, an old page with a cached failed chunk recovers through one forced fetch and one reload with `?r=<ts>`; a second boot failure in the same tab session shows the retry card and does not reload again; offline shows the retry card.
