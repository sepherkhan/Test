# App Store Review Preflight — NEON DODGE

- Branch: `feature/review-preflight`
- Base: `origin/main` at `31ee107` (Merge feature/crates-wave3 into main)
- Date: December 16, 2026
- Scope: preflight audit and small safe fixes only. No deploy.

## 1. Preflight summary (one line each)

1. **Randomized virtual items:** Crate odds are visible before spending on the crate picker and inside the single reveal and OPEN 10 summary, in English and Simplified Chinese, with "ODDS PER OPEN / 每次开启概率" wording built from the live `LOOT_ODDS` table. — **FIXED** (`1ba2195`)
2. **Legal pages:** `public/privacy.html` and `public/terms.html` are templated from `legal.config.json` (`contactEmail`, `governingLaw`); normal `npm run build` still works with placeholders, and `npm run build:release` fails loudly while either placeholder remains. Real values are still owner-supplied. — **OWNER action** (release guard **FIXED** in `5aa94c6`)
3. **Data and privacy:** The privacy page matches the actual device storage and server payloads, including leaderboard duration and run ID, local leaderboard cache/hints, Quick Match fields, and 180-day run-ticket cleanup. — **FIXED** (`b745e5a`)
4. **No placeholder/debug text:** No TODO, FIXME, lorem ipsum or "coming soon" text was found in the game screens or EN/ZH string tables; the hidden DEV panel and cheat codes stay ON for cloud/site builds as RIGBY requested (7-tap opener unchanged) and are OFF only in `build:release`; `?debug` stays development-only. Legal owner tokens remain on the two legal pages until item 2 is done. — **PASS**
5. **Age rating and content:** No violence, blood, real-money purchases, ads or free-text chat; 1v1 and the leaderboard show player-typed nicknames to other players, with REPORT/BLOCK tools, so answer the user-generated-content / age-rating questions with that in mind. — **PASS** (owner should confirm the age-rating answer)
6. **External links:** Only same-origin `privacy.html` and `terms.html` links exist in Settings; the share flow uses the system share sheet/copy link to the game site, with no GitHub, review, social or payment links. — **PASS**
7. **Crash and offline:** The native/bundled app reaches the menu with no network because assets are local and network calls are optional; after one online visit the service worker precaches the whole build for offline launch; a brand-new browser URL cannot load without any network by definition (browser error page, not an app blank screen). — **PASS**
8. **App review notes:** A paste-ready paragraph is included below; it explains testing without an account and that the leaderboard needs one completed run. — **PASS**

## 2. Changes on this branch

| Commit | Change |
| --- | --- |
| `1ba2195` | Added bilingual per-open odds lines to the crate picker, single reveal, OPEN 10 summary and odds panel; all values come from `LOOT_ODDS`. |
| `aebb11d` | Added the original hard build guard for legal placeholders. |
| `b745e5a` | Updated `public/privacy.html` to match actual local storage and server payloads; added 180-day cleanup for leaderboard run tickets in `hosting/worker.js`. |
| `af0e5c4` | Temporarily disabled the hidden DEV panel / cheat codes in production. |
| `bfaeeef` | Reverted `af0e5c4` so RIGBY keeps the DEV panel and cheat codes for iPad testing. |
| `ec7b44a` | Added the first version of this preflight report. |
| `5aa94c6` | Put the DEV tools switch in one mode-based place (`DEV_TOOLS_ENABLED`), ON for cloud/site builds and OFF only for `npm run build:release`; added `legal.config.json`, templated the legal pages, added `npm run build:release`, and moved the hard placeholder failure to release builds only. |

A final report commit adds the updated report and the four browser screenshots.

## 3. Device storage and server sends (exact list)

### Stored on the device (localStorage plus service-worker cache)

- `neonDodge.save` — best score, SPARKS, owned/equipped skins and themes, campaign levels and stars, achievements, settings, chosen nickname.
- `neonDodge.save.backup`, `neonDodge.save.unreadable` — save recovery copy/raw unreadable text.
- `neonDodge.best` — plain best-score mirror.
- `neonDodge.campaign`, `neonDodge.campaign.backup`, `neonDodge.campaign.unreadable` — campaign progress, recovery copy/raw unreadable text.
- `neonDodge.username` — saved leaderboard nickname.
- `neonDodge.leaderboard` — local leaderboard fallback cache (top 50).
- `neonDodge.lastSubmit` — timestamp for the client leaderboard submit rate limit.
- `neonDodge.playerId` — random 32-hex Quick Match player ID.
- `neonDodge.blockedNames` — local blocked-player list.
- `neonDodge.collection.v1` — collection UI preferences.
- `neonDodge.hintShown`, `neonDodge.powerHints`, `neonDodge.installHint.v1` — one-time UI hints.
- Service-worker cache — precached game shell/assets/legal pages for offline launch.

Backup codes are generated, exported and imported on the device only; the game does not upload or persist them.

### Sent to the server (only when the player chooses an online feature)

- Leaderboard run ticket: `POST /api/runs/start` sends `{}`; the server reads IP for rate limiting and returns a `runId`/`seed`.
- Leaderboard score: `POST /api/scores` sends `{ name, score, mode, durationMs, runId }` (leaderboard `name`, score, mode, duration/time played, run ID).
- Leaderboard read: `GET /api/scores?period=today|all` sends no player data beyond the HTTP request/IP.
- Quick Match: `POST /api/quick/join` sends `{ playerId, name }`; poll sends `playerId` and optional `matchId` as query parameters; ready/rematch/leave send `{ playerId, matchId? }`; progress/result send `{ playerId, matchId, score, tMs }`. The server creates match ID, race seed, target and results.
- Report: `POST /api/report` sends `{ name, reason, source }` (reported nickname, optional reason, source screen).
- IP address: read by the server for rate limiting on leaderboard, run-ticket, report and Quick Match endpoints.

### Privacy page match

`public/privacy.html` (English and Simplified Chinese) now states the same device storage categories and the same server fields, including duration and run ID, local leaderboard cache, last submission time, UI/collection hints, and the server-created Quick Match seed/target. It also states 180-day deletion for leaderboard scores, run tickets and reports, matching the Worker cron cleanup. No remaining data mismatch found.

## 4. Legal config and build behavior

- `legal.config.json` at the repo root is the ONE place for legal values:
  - `contactEmail`
  - `governingLaw`
- It currently holds the placeholder tokens `{{CONTACT_EMAIL}}` and `{{GOVERNING_LAW}}`.
- `public/privacy.html` and `public/terms.html` keep those tokens as templates. The Vite legal plugin (`scripts/legal.mjs`) fills them in `dist/` from `legal.config.json`.
- `npm run build` (site/cloud build): succeeds with placeholders and produces `dist/`, including `dist/sw.js`. When RIGBY fills the two keys, the same build fills the pages without touching any other source file.
- `npm run build:release` (App Store release, Vite mode `release`): fails loudly while either token remains in `dist/privacy.html` or `dist/terms.html`. It also sets `DEV_TOOLS_ENABLED = false` for the release build.
- `DEV_TOOLS_ENABLED` has one switch in `src/config/flags.ts`: ON for cloud/site builds, OFF only for `npm run build:release`. Every cheat code and the 7-tap version line opener are unchanged.

## 5. Owner actions

1. **Fill legal values in one place:** Set `contactEmail` and `governingLaw` in `legal.config.json`. Do not ship the release until `npm run build:release` passes.
2. **Run the release build:** After filling `legal.config.json`, run `npm run build:release` and confirm it passes and generates `dist/sw.js`.
3. **App Store Connect age rating:** Confirm the age-rating answers account for player-typed nicknames shown on the leaderboard and in 1v1 (optional online display names, with REPORT/BLOCK; no free-text chat).
4. **Keep DEV tools for site testing:** Do not remove cheat codes or change 7 taps on the version line. `npm run build` keeps them ON for RIGBY; `npm run build:release` turns them OFF automatically.
5. **Legal review (recommended):** Have the owner or counsel confirm the filled legal pages before submission.

## 6. App Review notes (paste-ready)

NEON DODGE does not require an account, email or login. To test, open the app and tap PLAY: drag anywhere on the playfield (or use the on-screen arrow pads or arrow keys) to dodge red blocks and collect gold stars. SPARKS are earned by playing and can be spent in the CRATE screen; the per-open odds are shown on the crate picker and inside each reveal (OPEN 1 and OPEN 10), and there are no real-money purchases. The leaderboard is optional and needs one completed run: play one full run, enter a nickname when prompted, and submit the score to see the entry; without a run the board is empty. Optional online features (shared leaderboard and Quick Match 1v1) need a network connection, and the game is fully playable offline. Settings → PRIVACY POLICY / TERMS & CHILDREN open the legal pages. No account is needed to test any feature.

## 7. Browser checks and screenshots

Normal build checked in a real browser (Chromium preview) at both requested sizes. Each screenshot shows both the English and Simplified Chinese odds line, because the game UI displays both together.

- `store/odds-screenshots/crate-picker-343x720.png` — crate picker, 343×720, odds line visible after scrolling the card.
- `store/odds-screenshots/open10-summary-343x720.png` — OPEN 10 summary, 343×720, odds line visible above the result grid.
- `store/odds-screenshots/crate-picker-740x1024.png` — crate picker, 740×1024, odds line visible with the action buttons.
- `store/odds-screenshots/open10-summary-740x1024.png` — OPEN 10 summary, 740×1024, odds line visible above the result grid.

## 8. Verification

- `npm run typecheck` — PASS.
- `npm run test:unit` — PASS, 138/138 tests.
- `npm run test:vitest` — PASS, 224/224 tests across 19 files.
- Focused `tests/qa-polish.test.mjs` — PASS, 4/4 tests.
- `npm run build` — PASS. Generated `dist/index.html`, hashed assets, `dist/privacy.html`, `dist/terms.html` and `dist/sw.js`; confirmed no `__neonDodge` debug handle in `dist/assets`. With the current placeholder config, the generated legal pages still contain the owner tokens; that is expected until `legal.config.json` is filled.
- Browser check of the normal production build — 7 taps on the version line opened the hidden DEV panel with all 5 cheat codes, and `?debug` did not expose `window.__neonDodge`.
- `npm run build:release` — FAILS AS REQUIRED, exit 1, with:
  - `privacy.html still contains {{CONTACT_EMAIL}}`
  - `privacy.html still contains {{GOVERNING_LAW}}`
  - `terms.html still contains {{CONTACT_EMAIL}}`
  - `terms.html still contains {{GOVERNING_LAW}}`
  - `Set contactEmail and governingLaw in legal.config.json before running npm run build:release.`

## 9. Unfinished / not verified

- Real legal contact email and governing law are still owner-supplied placeholders in `legal.config.json`; the release build intentionally refuses until they are replaced.
- A successful `npm run build:release` with real legal values was not run.
- Device-level offline launch was not run; offline behaviour was confirmed by code inspection and the existing PWA worker tests. The native app uses bundled local assets for first launch offline.
- No live App Store Connect submission or device install was performed.
