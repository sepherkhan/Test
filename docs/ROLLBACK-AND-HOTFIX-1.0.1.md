# Rollback and Hotfix Rehearsal — NEON DODGE 1.0.1

Date: 2026-12-21
Branch: `test/rollback-hotfix` (off `origin/feature/release-merge` `a819350`)
Deliverables: this report, `scripts/smoke-after-deploy.mjs`, evidence in `docs/rollback-hotfix-evidence/`.

## Scope and honesty

- **Local and branches only.** Nothing was merged to `main`, nothing was deployed to Freebuff Sites or Cloudflare, and production D1 was not touched.
- Rehearsal builds were served by a local static server (Playwright Chromium 390x844) and the real `hosting/worker.js` on a local `wrangler dev` with a local D1.
- The hotfix and rollback rehearsals used **fake legal tokens** (`support@example.com`, `California, USA`) in scratch local branches/worktrees only (`rehearsal/baseline-1.0.1`, `hotfix/rehearsal-1.0.2`, `rehearsal/rollback-main`). They are not committed to `test/rollback-hotfix`, not pushed, and not real values.
- Timings are **local command time**. They do not include Freebuff Sites upload/deploy time, git push time, or RIGBY's phone taps. The real deploy time is not measured here.

Rollback base (old deployed build): `9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516` (`origin/main`, v1.0.0 build `7f5e9e3ff69b5dc9`).
New build in the rollback rehearsal: 1.0.1 release candidate `a819350` with the rehearsal legal tokens (`b499fe43b5fcee14`).

---

## 1. Rollback rehearsal

### Exact steps to return to the previous deployed build

Before launch, write down:
- old `main`: `9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516`
- the merge commit that put 1.0.1 on `main` (created by `git merge --no-ff`; write it down).

On rollback:

```bash
git fetch origin '+refs/heads/*:refs/remotes/origin/*'
git switch main
git merge --ff-only origin/main
git revert -m 1 <release-merge-commit> --no-edit
npm ci
npm run build
grep -aE "^const VERSION" dist/sw.js      # old build: 7f5e9e3ff69b5dc9
```

Then:
1. Push `main` with the connected GitHub push in Freebuff (or `git push origin main` if it works). Do not paste a token.
2. RIGBY deploys production from `hosting/manifest.json` in the Freebuff Sites tools.
3. Check that `/` loads and live `sw.js` shows the old `VERSION` (`7f5e9e3ff69b5dc9`). Then run the smoke script (`node scripts/smoke-after-deploy.mjs --version 7f5e9e3ff69b5dc9` if the local `dist/` is not the old build).
4. Do not run or undo any SQL on D1 (see section 2).

Only if `npm run build` or the revert conflicts: stop and ask the coding chat. Do not force push. The alternate old-guide method (`git reset --hard 9b2e0b7…` and `git push --force-with-lease origin main`) was not needed in this rehearsal; the revert route is the one to use.

### What was rehearsed and how long it took

Rehearsal on a scratch simulated `main` (merge `a9c74d60153458be46f1aa343554f57a23f7ba0b`, revert commit `ed68e54dba5db62fb3a6696f2a0fb090f3b9ac11`):

| Step | Measured locally | Result |
| --- | --- | --- |
| `git revert -m 1 <merge> --no-edit` | **1.245 s** | tree back at old `main` |
| `npm run build` (old shell) | **5.189 s** | `sw.js VERSION` `7f5e9e3ff69b5dc9` |
| **Git revert + build total** | **6.434 s** | old build ready to deploy |
| Deploy swap on the local server | 35 ms | server served old `sw.js` immediately |
| Player reload after deploy | 223 ms | old shell boots Home |
| Old worker activation after tapping the old reload button | 1.630 s | old worker active |
| Offline reload on old shell | 154 ms | old shell boots offline |

Evidence: `rollback-hotfix-evidence/rollback-git-timing.json`, `rollback-hotfix-evidence/rollback-results.json` (33/33 checks passed, 0 page errors, 0 console errors).

### What a player sees during a rollback

**Their open tab (before reload):** the page keeps running the new build. `Build b499fe43b5fcee14` stays on screen, Home stays usable, no white screen. When the page next checks for an update (it checks when it returns to the foreground), it sees old `sw.js`, downloads the old worker (16-entry cache `neon-dodge-precache-7f5e9e3ff69b5dc9`), and that old worker waits. The new page shows **no update banner** because the old worker does not use the new build-id handshake. The page stays on the new shell until the player reloads. The new cache `nd-shell-b499fe43b5fcee14` (69 entries) and the old cache (16 entries) both exist at this point.

![New shell before rollback: Home, Build b499fe43b5fcee14](rollback-hotfix-evidence/01-new-shell-home-before-rollback.png)

![Open tab after rollback deploy: still the new shell, no white screen](rollback-hotfix-evidence/02-open-tab-after-rollback-deploy.png)

**Their cached service worker and first reload:** the active new worker fetches navigation network-first, so the reload gets the old page from the old server build. The old shell boots Home in 223 ms (`v1.0.0`, old script `/assets/index-BEnqgCYC.js`). The old page registers old `sw.js`; the old worker installs and waits behind the new worker, and the old page shows its old bottom bar: **"Update ready — tap to reload / 更新已就绪 — 点击刷新"** with a **RELOAD · 刷新** button. The player can play while it waits. The new cache is still present.

![Reload after rollback: old shell with the old update bar](rollback-hotfix-evidence/03-reload-old-shell-with-update-prompt.png)

**After tapping RELOAD:** the old worker activates and claims the page (1.630 s measured). The old page reloads onto the old shell; old cache `neon-dodge-precache-7f5e9e3ff69b5dc9` has 16 entries. The old worker only deletes caches starting with `neon-dodge-`, so it **leaves the new `nd-shell-b499fe43b5fcee14` cache in place** (69 orphan entries). An offline reload then boots the old shell from cache in 154 ms.

![Old shell after reload tap: old worker active](rollback-hotfix-evidence/04-old-shell-after-reload-tap.png)

![Old shell offline: v1.0.0 boots from the old cache](rollback-hotfix-evidence/05-old-shell-offline.png)

**Their save data:** the new build's run (Infinite, score 266) wrote a **v3 save**: 77 fields, 3009 bytes, best 266, SPARKS 329, plus 44 localStorage keys. The old shell read that save and showed **BEST 266 / SPARKS 329**; it did not show a save warning. The stored save stayed v3 until the old shell wrote something. On the first old-shell write (a sound toggle in the rehearsal), old `SAVE_VERSION = 1` rewrote **both** main and backup slots as v1: 37 fields, 999 bytes, best 266 and SPARKS 329 kept, but **40 new-only fields dropped**, including `bestSteady`, `steadyField`, `season`, `calmPlay`, `calmSteady`, `calmSofter`, `calmNoBg`, `contrast`, `textSize`, `mute`/`muted`, `volMusic`/`volSfx`, `oneThumb`, `lang`, `newSeen`, duplicate-refund counters and badge backfill flags. Separate newer keys (`nd.set.*`, `nd.st.*`, `nd.lang`, …) stay in localStorage, but the old save object does not contain those fields.

![Old shell after its first save write: best and SPARKS kept, save rewritten as v1](rollback-hotfix-evidence/06-old-shell-after-save-write.png)

### What cannot be rolled back

- **Any migration that already ran on production D1.** Git rollback does not undo schema or data. Run no SQL on rollback. Extra tables and columns stay; rows written by the new build stay (scores with `steady`, reports, hidden names, duel uses, rate counters, rooms). Migration `0004` has already deleted `QATMP%` rows and set `verified = 1` on legacy rows; that cannot be undone.
- **Any player save written by the new version.** The old shell can read common progress (best, SPARKS, owned skins, settings it knows), but on its first write it replaces the save and its backup with the old v1 shape and drops the 40 new-only fields. Redeploying the new build later will see that v1 save and reset those fields to defaults. New-only local keys stay but old code ignores them. The old build has no "newer save" guard (`SAVE_VERSION` is 1 and it ignores the `v` field); the new build protects v > 3 saves, the old build does not.
- **New-build-only moderation/features on D1.** Old `hosting/worker.js` does not read `leaderboard_hidden_names`, so names hidden by the new build appear again on the public board until the new build is back. The table and its rows remain.
- **Old worker leaves the new shell cache behind.** `nd-shell-<new>` remains until a new worker activates again; this is harmless but takes storage space.

Local compatibility check: old `hosting/worker.js` (`9b2e0b7`) was run against the local D1 after the new Worker `ensureSchema` had added the new tables/columns. `GET /api/scores?period=all` returned HTTP 200 `{"rows":[],"total":0}` and `/` returned HTTP 200 (`rollback-hotfix-evidence/old-worker-on-new-d1.log`). This is a local check only; production D1 was not touched.

---

## 2. Migration safety (0001–0011)

All files stay in the database after a code rollback. "Leave in place" means do not drop or undo it; "must not re-run" means running the file again on an existing database fails or repeats data changes.

| File | What it does | Leave in place after rollback? | Safe to re-run? | Why / note |
| --- | --- | --- | --- | --- |
| `0001_scores.sql` | Creates `scores`, `rate_limits`, indexes (`IF NOT EXISTS`) | Yes | Yes | Idempotent `CREATE IF NOT EXISTS`; harmless duplicate statement. |
| `0002_quick.sql` | Creates `queue`, `matches`, `results`, indexes (`IF NOT EXISTS`) | Yes | Yes | Idempotent. |
| `0003_reports.sql` | Creates `reports`, `report_rate_limits`, index (`IF NOT EXISTS`) | Yes | Yes | Idempotent. |
| `0004_run_tickets.sql` | Creates `runs`; **ALTER `scores` ADD `verified`, ADD `run_id`**; `UPDATE scores SET verified=1`; **DELETE `QATMP%`**; indexes | Yes | **NO — must not be re-run** | Fails on existing DB: `duplicate column name: verified` (verified locally with `wrangler d1 execute`). Its data cleanup cannot be undone. |
| `0005_ugc_names.sql` | Creates `leaderboard_reports` (`IF NOT EXISTS`) | Yes | Yes | Idempotent. Report rows written by the new build stay. |
| `0006_steady.sql` | **ALTER `scores` ADD `steady`**; index | Yes | **NO — must not be re-run** | Fails on existing DB: `duplicate column name: steady` (verified locally). Old Worker inserts without `steady` (default 0) and its board query ignores it. |
| `0007_duel_uses.sql` | Creates `duel_uses`, index (`IF NOT EXISTS`) | Yes | Yes | Idempotent; old Worker ignores the table. |
| `0008_rate_limit.sql` | Creates `rate_limit_counters`, index (`IF NOT EXISTS`) | Yes | Yes | Idempotent. |
| `0009_moderation_hide.sql` | Creates `leaderboard_hidden_names` (`IF NOT EXISTS`) | Yes | Yes | Idempotent. Old Worker does not apply hidden names (they show again until new build returns). |
| `0010_rate_limit_counters.sql` | Repeats `rate_limit_counters` (`IF NOT EXISTS`) | Yes | Yes | Same idempotent table as 0008; comment says it is safe to apply. |
| `0011_duel_seat_grace.sql` | Creates `rooms` with presence columns and indexes (`IF NOT EXISTS`) | Yes | Yes | Re-run tested locally: exit 0. For an existing `rooms` table the Worker `ensureSchema` adds the three missing columns on the first API request (SQLite has no `ADD COLUMN IF NOT EXISTS`). |

Verified locally on the rehearsal D1:
- `0004_run_tickets.sql` → exit 1, `duplicate column name: verified`
- `0006_steady.sql` → exit 1, `duplicate column name: steady`
- `0011_duel_seat_grace.sql` re-run → exit 0

**The 2 am rule (one line):** **On rollback, run no SQL at all — leave D1 as it is; `0004` and `0006` must never be re-run, and the Worker adds any missing table or column itself.**

---

## 3. Hotfix route

Rehearsed from a clean branch on the simulated deployed baseline (`03f889ba…`, fake legal tokens, build `b499fe43b5fcee14`) to a new deploy (`8e10ebaeb23cf2af`). The rehearsal fix was a small built help-page wording fix: FAQ 13 now ends "The room closes 45 seconds after a match **ends**." in `public/help/faq.html`. Local scratch commits: fix `e5b9c0ae0088505559762aa8437985bf1db9f495`, merge `120e403cfff4672f35ddad2155ab31a0f2a857f1` (not pushed).

### Exact commands, in order

```bash
# 0. Start clean from main
git fetch origin '+refs/heads/*:refs/remotes/origin/*'
git switch main
git merge --ff-only origin/main
git status --short                         # must print nothing

# 1. Clean hotfix branch (one small fix only)
git switch -c hotfix/<short-name>
# ... edit the small fix ...

# 2. Test the change and types
npx vitest run <affected test files>
npm run typecheck

# 3. Legal token step (must be done before release:check)
node -e "const t=require('./legal-tokens.json'); console.log(t.CONTACT_EMAIL && t.GOVERNING_LAW ? 'TOKENS FILLED' : 'TOKENS EMPTY')"
# If TOKENS EMPTY: RIGBY edits legal-tokens.json in the Freebuff editor, fills
# CONTACT_EMAIL and GOVERNING_LAW, keeps quotes and comma, saves.
npm run release:check
# Expect: RELEASE STRING CHECK PASSED ... no unfilled placeholders. Exit 0.
# This command rebuilds dist/ as the Capacitor build, so step 6 must run LAST.

# 4. Commit the fix (and legal-tokens.json if it changed), then merge
git add <fixed files> legal-tokens.json
git commit -m "fix(...): ..."
git switch main
git merge --no-ff hotfix/<short-name> -m "Hotfix: ..."
git rev-parse HEAD                         # write this hotfix merge hash

# 5. Push main with the connected GitHub push in Freebuff
#    (or git push origin main if it works; never paste a token)

# 6. Build main LAST (do not run release:check after this)
npm ci
npm run build
grep -aE "^const VERSION" dist/sw.js       # write the new VERSION

# 7. RIGBY deploys production from hosting/manifest.json in Freebuff Sites

# 8. Smoke the deploy (one command)
node scripts/smoke-after-deploy.mjs
```

Why build last: `npm run release:check` runs `build:app` (`vite build --mode capacitor`), which replaces `dist/` with the iOS app build (absolute live API URL, capacitor mode). The site deploy must be the production build from `npm run build`. Never run `release:check` after the final `npm run build`.

### Rehearsal result and timing

| Phase | Local time |
| --- | --- |
| Create clean branch | 3 ms |
| Apply one-line fix | 23 ms |
| Token check + targeted tests (`help-page.test.ts`, `help-text-update.test.ts`, 9/9 passed) | 1.225 s |
| `npm run release:check` (rebuilt as Capacitor; **RELEASE STRING CHECK PASSED**, 84 files) | 9.766 s |
| Commit + merge `--no-ff` | 36 ms |
| `npm run build` LAST (production build, `VERSION = 8e10ebaeb23cf2af`) | 9.802 s |
| Local deploy copy + Worker serving the new `sw.js` | 45 ms |
| Smoke after hotfix (13/13 rows PASS) | 1.185 s |
| **Total local rehearsal (branch → smoke PASS)** | **22.085 s** |

Not included in the 22.1 s: `npm ci` (dependencies were already installed on the baseline), git push time, the Freebuff Sites deploy time, and RIGBY's phone taps. Expect the real deploy to take longer than this local number.

### Proof that the fix is live and the shell changed

- Before hotfix: smoke on the deployed baseline (`b499fe43b5fcee14`) passed **12/12** rows (`smoke-before-hotfix.log`).
- After build/deploy: local Worker served `sw.js` `VERSION = 8e10ebaeb23cf2af` (old `b499fe43b5fcee14` → new `8e10ebaeb23cf2af`), and smoke passed **13/13** rows with the extra check:

```text
PASS  sw.js VERSION matches the build (8e10ebaeb23cf2af)
PASS  help pages load (42/42 pages)
PASS  expected text on /help/faq.html (HTTP 200, found text)
RESULT: PASS (13/13 rows)
```

Evidence: `rollback-hotfix-evidence/hotfix-timing.json`, `smoke-before-hotfix.log`, `smoke-after-hotfix.log`, `hotfix-targeted-tests.log`, `hotfix-release-check.log`, `hotfix-build-last.log`.

---

## 4. Smoke test after any deploy

Script: [`scripts/smoke-after-deploy.mjs`](../scripts/smoke-after-deploy.mjs). Read-only (no POSTs, no score or report writes). One command from the repo root after `npm run build`:

```bash
node scripts/smoke-after-deploy.mjs
```

It checks the live site by default (`https://neon-dodge-2xp8rz.freebuff.site`). Options: `--url <base>` (or `SMOKE_URL`), `--dir <dist>` (default `dist`), `--version <id>` (when local `dist/sw.js` is absent), `--timeout <ms>`, and optional repeatable `--expect "/path=text"` for a hotfix check.

Rows (each prints `PASS` or `FAIL`; exit 0 only if all pass):

| Row | What it checks |
| --- | --- |
| `/` loads | HTTP 200, HTML, has `<div id="app"` and `NEON DODGE` |
| `/api/scores?period=all` answers | HTTP 200, valid JSON with `rows` array and numeric `total` |
| `/support.html` loads | HTTP 200 (follows 307 to `/support`), HTML with Support content |
| `sw.js VERSION matches the build` | Live `/sw.js` `const VERSION` equals local `dist/sw.js` (or `--version`) |
| `help pages load` | All 42 help pages under `help/` return HTTP 200 HTML (list from local `dist/help`; fallback: links on the help home pages) |
| legal pages have no `{{` token | 7 pages: `privacy.html`, `support.html`, `terms.html`, `legal/privacy.html`, `legal/privacy.zh.html`, `legal/terms.html`, `legal/terms.zh.html` — each HTTP 200 and no `{{` |
| optional `--expect` rows | Path returns 200 and contains the given text (used in hotfix rehearsal) |

Local test runs of the script:
- Baseline with filled rehearsal tokens: **PASS 12/12** (`smoke-before-hotfix.log`).
- Hotfix build with fix text check: **PASS 13/13** (`smoke-after-hotfix.log`).
- Wrong expected VERSION: **FAIL 1 of 12**, exit 1 (`smoke-negative.log`).
- Current branch build with empty legal tokens: **FAIL 3 of 12**, exit 1 — `privacy.html`, `support.html`, `terms.html` still contain `{{` (`smoke-deliverable-empty-tokens.log`). So the tokens must be filled before deploy, or these rows stay red.

**Not yet run against the live production site** (no deploy was allowed in this job). The first real run happens after the next actual deploy. Run it from a checkout built at the deployed commit so `dist/sw.js` matches live.

---

## 5. Decisions for RIGBY

- **Merge order:** merge `fix/offline-shell` into `feature/release-merge` first, then `test/rollback-hotfix` (so the smoke script is on `main` before deploy), then `test/offline-proof` — **yes or no?**
- **Token question:** fill `CONTACT_EMAIL` and `GOVERNING_LAW` in `legal-tokens.json` on `feature/release-merge` before the 1.0.1 deploy — **yes or no?**

---

## Gates on `test/rollback-hotfix`

```bash
NODE_OPTIONS=--max-old-space-size=4096 npx vitest run --maxWorkers=4 --testTimeout=15000
npm run build
```

- vitest: **PASS** — 111 files, **1278 tests** passed, 0 failed.
- `npm run build`: **PASS** — exit 0, `vite` built in 2.81 s (build `f0b3b742184437ff` on this branch with empty legal tokens).
- No app source changed on this branch; only `docs/ROLLBACK-AND-HOTFIX-1.0.1.md`, `scripts/smoke-after-deploy.mjs` and `docs/rollback-hotfix-evidence/` are added.
- `release:check` was not part of the gate list for this job; on this branch with empty tokens it would still exit 1 for the 6 known legal placeholders.
- No merge to `main`, no deploy, no production D1 change.

## Evidence index (`docs/rollback-hotfix-evidence/`)

- `rollback-results.json` — 33-check browser rollback rehearsal (new build → open tab → reload → old worker → offline → save write)
- `rollback-git-timing.json` — revert/build timing on the scratch main
- `01`–`06` PNG screenshots of the rollback steps
- `hotfix-timing.json`, `hotfix-targeted-tests.log`, `hotfix-release-check.log`, `hotfix-build-last.log`
- `smoke-before-hotfix.log`, `smoke-after-hotfix.log`, `smoke-negative.log`, `smoke-deliverable-empty-tokens.log`
- `old-worker-on-new-d1.log` — old Worker against the local D1 after new schema setup
