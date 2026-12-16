# App Store Review Preflight — NEON DODGE

- Branch: `feature/review-preflight`
- Base: `origin/main` at `31ee107` (Merge feature/crates-wave3 into main)
- Date: December 16, 2026
- Scope: preflight audit and small safe fixes only. No deploy.

## 1. Preflight summary (one line each)

1. **Randomized virtual items:** Crate odds are now visible before spending on the crate picker and inside the single reveal and OPEN 10 summary, in English and Simplified Chinese, with "ODDS PER OPEN / 每次开启概率" wording built from the live `LOOT_ODDS` table. — **FIXED** (`1ba2195`)
2. **Legal pages:** `public/privacy.html` and `public/terms.html` still need the owner's real contact email and governing law; a production build now fails loudly while either `{{CONTACT_EMAIL}}` or `{{GOVERNING_LAW}}` remains. — **OWNER action** (guard **FIXED** in `aebb11d`)
3. **Data and privacy:** The privacy page now matches the actual device storage and server payloads, including leaderboard duration and run ID, local leaderboard cache/hints, Quick Match fields, and 180-day run-ticket cleanup. — **FIXED** (`b745e5a`)
4. **No placeholder/debug text:** No TODO, FIXME, lorem ipsum, "coming soon" or debug text was found in the game screens or EN/ZH string tables; the hidden DEV panel and cheats are now disabled in production builds (owner placeholders on legal pages are tracked in item 2). — **FIXED** (`af0e5c4`)
5. **Age rating and content:** No violence, blood, real-money purchases, ads or free-text chat; 1v1 and the leaderboard show player-typed nicknames to other players, with REPORT/BLOCK tools, so answer the user-generated-content / age-rating questions with that in mind. — **PASS** (owner should confirm the age-rating answer)
6. **External links:** Only same-origin `privacy.html` and `terms.html` links exist in Settings; the share flow uses the system share sheet/copy link to the game site, with no GitHub, review, social or payment links. — **PASS**
7. **Crash and offline:** The native/bundled app reaches the menu with no network because assets are local and network calls are optional; after one online visit the service worker precaches the whole build for offline launch; a brand-new browser URL cannot load without any network by definition (browser error page, not an app blank screen). — **PASS** (offline cache requires a successful build, blocked by item 2)
8. **App review notes:** A paste-ready paragraph is included below; it explains testing without an account and that the leaderboard needs one completed run. — **PASS**

## 2. Changes made on this branch

| Commit | Change |
| --- | --- |
| `1ba2195` | Added bilingual per-open odds lines to the crate picker, single reveal, OPEN 10 summary and odds panel; all values come from `LOOT_ODDS`. |
| `aebb11d` | Added a Vite production build guard that errors if `{{CONTACT_EMAIL}}` or `{{GOVERNING_LAW}}` remains in `dist/privacy.html` or `dist/terms.html`. |
| `b745e5a` | Updated `public/privacy.html` to match actual local storage and server payloads; added 180-day cleanup for leaderboard run tickets in `hosting/worker.js`. |
| `af0e5c4` | Set `DEV_TOOLS_ENABLED = false` so the hidden DEV panel, cheat codes and backup code UI do not ship in production; updated README notes. |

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

## 4. Owner actions

1. **Supply legal values:** Replace every `{{CONTACT_EMAIL}}` and `{{GOVERNING_LAW}}` in `public/privacy.html` and `public/terms.html` with the real contact email and governing law. Do not ship until `npm run build` passes.
2. **Re-run the production build:** After the values are in place, run `npm run build` and confirm the legal guard passes and `dist/sw.js` is generated for offline use.
3. **App Store Connect age rating:** Confirm the age-rating answers account for player-typed nicknames shown on the leaderboard and in 1v1 (optional online display names, with REPORT/BLOCK; no free-text chat).
4. **Keep `DEV_TOOLS_ENABLED = false` for shipping:** Set it to `true` only for local testing; do not enable it in the App Store build.
5. **Legal review (recommended):** Have the owner or counsel confirm the filled legal pages before submission.

## 5. App Review notes (paste-ready)

NEON DODGE does not require an account, email or login. To test, open the app and tap PLAY: drag anywhere on the playfield (or use the on-screen arrow pads or arrow keys) to dodge red blocks and collect gold stars. SPARKS are earned by playing and can be spent in the CRATE screen; the per-open odds are shown on the crate picker and inside each reveal (OPEN 1 and OPEN 10), and there are no real-money purchases. The leaderboard is optional and needs one completed run: play one full run, enter a nickname when prompted, and submit the score to see the entry; without a run the board is empty. Optional online features (shared leaderboard and Quick Match 1v1) need a network connection, and the game is fully playable offline. Settings → PRIVACY POLICY / TERMS & CHILDREN open the legal pages. No account is needed to test any feature.

## 6. Verification

- `npm run typecheck` — PASS.
- `npm run test:unit` — PASS, 138/138 tests.
- `npm run test:vitest` — PASS, 224/224 tests across 19 files.
- `npm run build` — FAILS BY DESIGN at the legal placeholder guard because the owner values are still missing:
  - `privacy.html still contains {{CONTACT_EMAIL}}`
  - `privacy.html still contains {{GOVERNING_LAW}}`
  - `terms.html still contains {{CONTACT_EMAIL}}`
  - `terms.html still contains {{GOVERNING_LAW}}`
- The failed production build still produced `dist/`; confirmed `dist/assets` contains no `__neonDodge` debug handle. A successful production build and its generated offline service worker cannot be confirmed until the owner action in item 2 is complete.

## 7. Unfinished / not verified

- Real legal contact email and governing law are still owner-supplied placeholders; the production build intentionally fails until they are replaced.
- The successful production build with real values and device-level offline launch were not run; offline behaviour was confirmed by code inspection and the existing PWA worker tests. The native app uses bundled local assets for first launch offline.
- No live App Store Connect submission or device install was performed.
