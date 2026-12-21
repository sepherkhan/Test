# Offline proof 1.0.1 — airplane mode after one online load

Gate row: **"open the app in airplane mode after one online load"**.

- Base: `origin/feature/release-merge` `a819350574bfcd0c231b7c7ae78e584c00c69de9`
- Proof branch: `test/offline-proof` (evidence and this report only; no app source changed)
- Fix branch: `fix/offline-shell` (commit `12d2b15a0bc485c8c981a48a8b51508fecade7b3`)
- Date of runs: 2026-12-21
- Browser: Playwright Chromium (headless), viewport 390x844

## Verdict

**FAIL on base `a819350`** — steps 1, 2 and 3 pass, step 4 (update path) fails: after an offline load, an online reload shows the new page (V2) but the old worker (V1) stays in control, the V2 worker waits forever, both shell caches remain, and the next offline reload reverts to V1. There is no white screen, but there is a half-old / half-new state.

**PASS after the fix** on `fix/offline-shell` — the same proof run passes **138 / 138 checks** with exit 0. Steps 1, 2, 3 and 5 are unchanged by the fix; step 4 now takes over cleanly.

| Step | Base `a819350` | With fix `12d2b15` |
| --- | --- | --- |
| 1. Online first load, SW activates, `nd-shell` filled | PASS | PASS |
| 2. Airplane mode reload, boot Home, play and finish a level | PASS | PASS |
| 3. Offline failures are calm, no endless spinner | PASS | PASS |
| 4. Update path: online reload takes over new VERSION cleanly | **FAIL** | PASS |
| 5. Storage eviction note | noted | noted |

## Method

Script: `qa/offline-proof-1.0.1.mjs`. It builds two release-style bundles from the checkout under test — V1 production (`f0b3b742184437ff` on base, `c23f42b2168c91e0` with the fix) and V2 staging (`3e53ea74dc2ba904` on base, `e3d9f9d51d5ec285` with the fix) — and serves them from a local HTTP server on `127.0.0.1`. Each bundle has 69 precache entries. Using a real second build gives a different shell `VERSION` and hashed asset names without editing app source.

Run from the repo root:

```bash
node qa/offline-proof-1.0.1.mjs            # writes docs/offline-proof-1.0.1/
node qa/offline-proof-1.0.1.mjs --out DIR  # optional output folder
```

The script needs Playwright Chromium (`node node_modules/playwright/cli.js install chromium`).

Offline is enforced at three levels: `context.setOffline(true)` (so `navigator.onLine` is false), `context.route('**/*', route => route.abort('internetdisconnected'))` (request-level block), and the local server destroys the socket if a request still reaches it. A separate phase keeps the browser flag "online" and blocks only at request level, to model train wifi / a captive portal.

Artifacts in `docs/offline-proof-1.0.1/`:

- `results.json` — base run, 138 checks, 128 passed, 10 failed
- `results-after-fix.json` — fixed run, 138 checks, 138 passed, 0 failed
- `run-base.log`, `run-after-fix.log` — full PASS/FAIL logs
- 15 screenshots from the base run, plus `fixed-14-*.png` and `fixed-15-*.png` from the fixed run

---

## Step 1 — First load online

Base run, V1 `f0b3b742184437ff`:

- Home boots in **547 ms**; 9 HTTP responses; no boot error; build line `Build f0b3b742184437ff`.
- Service worker: registered, controller present, active worker **`activated`**, scope `/`, no installing or waiting worker.
- Shell cache **`nd-shell-f0b3b742184437ff`** exists with **69 entries** (3,067,673 bytes) and those entries match the built precache list exactly. `sw.js` itself is not precached.

![Online first load: Home, no offline chip](offline-proof-1.0.1/01-online-first-load-home.png)

### Shell assets in `nd-shell-<V1>` (69)

```text
/help/contact.html
/favicon.svg
/index.html
/manifest.webmanifest
/privacy.html
/support.html
/terms.html
/fixtures/golden.json
/apple-touch-icon.png
/assets/chunk-01-CmaDLq81.js
/assets/chunk-02-B6pV7x3Y.js
/assets/chunk-03-CBEqHsWj.js
/assets/chunk-04-B3W3rU0k.js
/assets/chunk-05-BzPIhX3Y.js
/assets/chunk-06-BISvdVLw.js
/assets/chunk-07-BdPk2s2r.js
/assets/chunk-07-CpMk_T9O.css
/icons/icon-1024.png
/icons/icon-120.png
/icons/icon-152.png
/icons/icon-167.png
/icons/icon-180.png
/icons/icon-192.png
/icons/icon-512.png
/legal/privacy.html
/legal/privacy.zh.html
/legal/terms.html
/legal/terms.zh.html
/help/add-to-home-screen.html
/help/calm-settings.html
/help/collection.html
/help/crates-odds.html
/help/daily-practice.html
/help/duel.html
/help/faq.html
/help/game-modes.html
/help/index.html
/help/one-minute.html
/help/parent-note.html
/help/progress-saved.html
/help/report-block.html
/help/score-not-posted.html
/help/sparks.html
/help/starting-page.html
/help/support-replies.html
/help/text-size.html
/help/troubleshooting.html
/help/wont-load.html
/help/zh/add-to-home-screen.html
/help/zh/calm-settings.html
/help/zh/collection.html
/help/zh/contact.html
/help/zh/crates-odds.html
/help/zh/daily-practice.html
/help/zh/duel.html
/help/zh/faq.html
/help/zh/game-modes.html
/help/zh/index.html
/help/zh/one-minute.html
/help/zh/parent-note.html
/help/zh/progress-saved.html
/help/zh/report-block.html
/help/zh/score-not-posted.html
/help/zh/sparks.html
/help/zh/starting-page.html
/help/zh/support-replies.html
/help/zh/text-size.html
/help/zh/troubleshooting.html
/help/zh/wont-load.html
```

| Group | Count |
| --- | --- |
| HTML shell, manifest, fixture, CSS | 4 |
| JS chunks | 7 |
| Icons / apple-touch-icon / favicon | 9 |
| Help pages (21 EN + 21 ZH) | 42 |
| Legal pages (EN + ZH privacy/terms) and root copies | 7 |
| **Total** | **69** |

---

## Step 2 — Airplane mode: reload, boot, start, play, finish

Offline controls on: `context.setOffline(true)` (`navigator.onLine` false), every request aborted at request level, server socket destroy as backstop.

### 2a. Reload boots to Home — PASS

- Reload is served by the service worker (`fromServiceWorker: true`); **0 requests served by the local server**.
- Home boots in **427 ms**, app state `menu`, build `Build f0b3b742184437ff`, **Offline** chip visible, no boot-error screen, no page errors, no console errors.
- The only network attempts were 7 worker update checks (`GET /sw.js`): they reached the server socket and were destroyed there (`blocked-socket-destroyed`); none was served.
- A cold page open while still offline also boots Home in **492 ms** with the Offline chip, same build and active worker.

![Airplane mode home with Offline chip](offline-proof-1.0.1/02-airplane-offline-home.png)

### 2b. Start, play, finish Campaign Level 1 — PASS

- Mode select → Campaign → Level 1 intro → level starts: state `playing`, HUD `SCORE 0`, `31 s`, `offline: true`, `appOffline: true`. ([03 levels](offline-proof-1.0.1/03-airplane-offline-levels.png), [04 level intro](offline-proof-1.0.1/04-airplane-offline-level-intro.png))
- Player input works offline: a drag on the field moves the craft, score rises to `100` at `30 s` while `state` stays `playing`. ([05 playing](offline-proof-1.0.1/05-airplane-offline-playing.png))
- The run finishes on the result card: `LEVEL 1 · 8 s / 31 s`, `SCORE 800 · BEST 800`, 0 of 3 stars, with Retry / Levels / Revive / Share card / Save result image. The save in `localStorage` changed and the campaign progress changed. No boot error, no page error.
- Outcome of this specific run was a **failed run at 0:08**, not a clear. The complete start → play → result loop, physics, scoring and local save work offline; a clear was not attempted separately.

![Level 1 playing offline](offline-proof-1.0.1/05-airplane-offline-playing.png)

![Level 1 result card offline](offline-proof-1.0.1/06-airplane-offline-level-result.png)

### 2c. Leaderboard and Quick Match offline (airplane mode) — PASS

- **Leaderboard**: opens in **107 ms** with the `OFFLINE` tag and the calm note *"Leaderboard needs a connection. Your scores are saved on this device."* No spinner, no error card, no loading skeleton. 0 rows, no animation.
- **Quick Match**: opens in **75 ms** with *"Duels need a connection. You can play levels and Infinite offline."* No search spinner; Back, Add computer player and Retry are visible.
- No `/api` request is attempted in this phase, because the app sees `navigator.onLine === false`.

![Leaderboard offline note](offline-proof-1.0.1/07-airplane-offline-leaderboard.png)

![Quick Match offline note](offline-proof-1.0.1/08-airplane-offline-quick-match.png)

---

## Step 3 — What fails offline, and how it fails

### 3a. Request-level block while the browser flag still says online (train wifi)

Reload in **415 ms** to Home, build V1, no Offline chip (`online: true`), active worker, 0 requests reached the local server, 0 page errors, 0 HTTP 4xx/5xx. Exact failed page requests:

| Method | URL | Failure | What the player sees |
| --- | --- | --- | --- |
| `GET` | `http://127.0.0.1:42645/api/scores?period=week&name=Player` | `net::ERR_INTERNET_DISCONNECTED` | Leaderboard error card in **84 ms**: *"Can't load the board. Check your connection and try again."* + **Retry**. No spinner, no rows. |
| `POST` | `http://127.0.0.1:42645/api/quick/join` | `net::ERR_INTERNET_DISCONNECTED` | Quick panel in **86 ms**: *"NO ONE IS ONLINE"* / *"Add a computer player or try again."* Back and Add computer player available. No spinner. |
| `POST` | `http://127.0.0.1:42645/api/quick/cancel` | `net::ERR_INTERNET_DISCONNECTED` | Cleanup of the failed join attempt; no extra visible error, no spinner. |

The only console entries were the 3 browser-generated `Failed to load resource: net::ERR_INTERNET_DISCONNECTED` lines for those requests. No uncaught page errors.

![Request-blocked Home, flag still online](offline-proof-1.0.1/09-request-blocked-flag-online-home.png)

![Leaderboard error card with Retry](offline-proof-1.0.1/10-request-blocked-leaderboard.png)

![Quick Match panel with no online players](offline-proof-1.0.1/11-request-blocked-quick-match.png)

### 3b. Hanging `/api/scores` (slow / dead line) — no endless spinner

The request `GET /api/scores?period=week&name=Player` was held at request level without a response:

- At **1 s**: loading skeleton only; no slow-line text, no Retry, no error yet.
- At **8.0 s** (8045 ms): *"Still loading. Check your connection."* appears together with **Retry**.
- At **10.0 s** (10045 ms): the app aborts the request (`net::ERR_ABORTED`) and replaces the card with *"Can't load the board. Check your connection and try again."* + **Retry**. No spinner remains, no page error.

![Leaderboard slow-line message at 8 s with Retry](offline-proof-1.0.1/12-hanging-network-leaderboard-slow.png)

![Leaderboard final error card at 10 s](offline-proof-1.0.1/13-hanging-network-leaderboard-final.png)

**Step 3 result:** every offline failure mode gives a calm, bounded message with a retry path in under 110 ms when the request fails fast, and at 8 s / 10 s when the line hangs. No broken screen and no endless spinner.

---

## Step 4 — Update path: offline load, come back online, reload

### 4a. Base `a819350` — FAIL

Setup: V1 `f0b3b742184437ff` cached and active after an offline load (`nd-shell-f0b3b742184437ff` only, V1 worker `activated`, no waiting worker). Then V2 `3e53ea74dc2ba904` was put on the server, the browser went online and reloaded.

What happened:

- The page loaded **V2**: build line `Build 3e53ea74dc2ba904`, all 7 script hashes are the V2 hashes (no V1-only script), Home rendered in **460 ms**, no white screen, no mixed old/new scripts.
- The V2 worker installed `nd-shell-3e53ea74dc2ba904` with 69 entries in **2899 ms**.
- **But the V2 worker never activated**: the active worker stayed V1 `activated`, the V2 worker stayed `installed` (waiting), and the update banner stayed hidden. Waited **11120 ms** — no takeover.
- **Both caches stayed**: `nd-shell-3e53ea74dc2ba904` (69) and `nd-shell-f0b3b742184437ff` (69).
- **Offline reload after the update reverted to V1**: build `Build f0b3b742184437ff` and the V1 script hashes, with 2 shell caches and the V2 worker still waiting.
- Further online and stable reloads stayed on the V2 page but never cleared the waiting V2 worker or the V1 cache.

Cause: the page already runs V2 when it reloads online. `UpdateNotice.announce` saw `buildId === currentBuildId` and returned `false` without posting `SKIP_WAITING`; no `controllerchange` ever fired, so the worker was never promoted and the cache cleanup in `activate` never ran.

Failed checks in the base run (10 of 138):

```text
no V2 worker is left waiting after the online reload (got "installed", expected null)
only one shell cache exists after the online reload (got 2, expected 1)
offline reload after the online update keeps the V2 build (got "Build f0b3b742184437ff", expected "Build 3e53ea74dc2ba904")
offline reload after the online update keeps the V2 scripts (got V1 scripts, expected V2 scripts)
offline reload after the online update has one shell cache (got 2, expected 1)
offline reload after the online update has no waiting worker (got "installed", expected null)
online reload after the offline check has one shell cache (got 2, expected 1)
online reload after the offline check has no waiting worker (got "installed", expected null)
a further online reload keeps one shell cache (got 2, expected 1)
a further online reload has no waiting worker (got "installed", expected null)
```

Base screenshots: page V2 after the online reload (no white screen), and the offline reload after it (Offline chip, build is V1 again per results.json).

![Base: V2 page after online reload](offline-proof-1.0.1/14-online-new-build-after-reload.png)

![Base: offline reload after update reverts to V1](offline-proof-1.0.1/15-offline-reload-after-update.png)

### 4b. Smallest fix on `fix/offline-shell` (`12d2b15`)

Changed only `src/pwa/updatePrompt.ts` and `tests/update-prompt.test.ts` (+45 / -1 lines).

- In `UpdateNotice.announce`, when the waiting worker's build equals the page build, post `{ type: 'SKIP_WAITING' }` to that waiting worker once (guard `sameBuildActivated`), still return `false` and do not show the update line or reload the page. See [updatePrompt.ts lines 141-160](https://github.com/sepherkhan/Test/blob/12d2b15a0bc485c8c981a48a8b51508fecade7b3/src/pwa/updatePrompt.ts#L141-L160).
- New test: *"activates a waiting worker that matches the page build, without a line or reload"* in `tests/update-prompt.test.ts` (line 354). It checks one `SKIP_WAITING` message, no banner, no reload on `controllerchange`, and no duplicate message on a second announce.
- The existing update-line behaviour (different build → banner → tap → reload) is unchanged.

### 4c. Proof with the fix — PASS (138 / 138 checks, exit 0)

V1 `c23f42b2168c91e0`, V2 `e3d9f9d51d5ec285`:

- Online reload: Home in **388 ms**, page build `Build e3d9f9d51d5ec285`, exactly the V2 scripts, no white screen, no boot error, **no banner**.
- V2 worker installed in **2633 ms** and activated; takeover completed in **3694 ms**. Active worker V2 `activated`, waiting `null`, installing `null`.
- **One shell cache**: `nd-shell-e3d9f9d51d5ec285` with 69 entries; V1 cache removed.
- V2 assets came from the network on the first online reload (31 V2 asset server hits, 287 server hits); 0 failed requests, 0 HTTP 4xx/5xx, 0 console errors, 0 page errors.
- **Offline reload after the update**: Home in **1621 ms** with the Offline chip, build `Build e3d9f9d51d5ec285`, the V2 scripts, active V2 worker, no waiting worker, only `nd-shell-e3d9f9d51d5ec285` (69).
- Further online reload (844 ms) and stable reload (1629 ms) stay on V2 with one cache and no waiting worker.

![With fix: V2 page after online reload](offline-proof-1.0.1/fixed-14-online-new-build-after-reload.png)

![With fix: offline reload after update stays on V2](offline-proof-1.0.1/fixed-15-offline-reload-after-update.png)

---

## Step 5 — Storage eviction note

Browser cache eviction under long storage pressure (for example iOS-style Cache Storage limits) is outside our control: if the OS evicts `nd-shell-*` while the player is offline, the app cannot load until the next online visit repopulates the cache.

---

## Gates

Commands on each branch:

```bash
NODE_OPTIONS=--max-old-space-size=4096 npx vitest run --maxWorkers=4 --testTimeout=15000
npm run build
npm run release:check
```

| Branch | vitest | npm run build | release:check |
| --- | --- | --- | --- |
| `fix/offline-shell` (`12d2b15`) | PASS — 111 files, **1279 tests** passed (includes the new test) | PASS — exit 0 | exit 1 — only the 6 known legal placeholders (see below) |
| `test/offline-proof` (base source + proof files) | PASS — 111 files, **1278 tests** passed | PASS — exit 0 | exit 1 — only the 6 known legal placeholders |

`release:check` reports and nothing else:

```text
dist/privacy.html: {{CONTACT_EMAIL}} (unfilled placeholder)
dist/privacy.html: {{GOVERNING_LAW}} (unfilled placeholder)
dist/support.html: {{CONTACT_EMAIL}} (unfilled placeholder)
dist/support.html: {{GOVERNING_LAW}} (unfilled placeholder)
dist/terms.html: {{CONTACT_EMAIL}} (unfilled placeholder)
dist/terms.html: {{GOVERNING_LAW}} (unfilled placeholder)
```

This is the same pre-existing state as `a819350`; the legal tokens were not filled here.

## Branches and tips

- `test/offline-proof` — proof script, this report, screenshots and result JSONs (no app source changes).
- `fix/offline-shell` — commit `12d2b15a0bc485c8c981a48a8b51508fecade7b3`, source fix and unit test only; no doc or script committed there.
- No merge to `main`, no deploy, no production data touched.
