# NEON DODGE

A fast, polished neon arcade survival game for iPhone, mobile and desktop. Dodge the red
neon blocks, grab the gold power-ups, earn Sparks, unlock character skins and survive as long as you can.
The iOS App Store build is iPhone only and portrait only: an iPad portrait lock needs `UIRequiresFullScreen`, which iPadOS 26 ignores, so Apple can reject the build.
Built with Vite + TypeScript on one HTML canvas. A small Cloudflare Worker + D1 backend runs the
shared leaderboard and live 1v1 **QUICK MATCH**. There are no accounts, no ads, no third-party
trackers and no real-money purchases.

## Modes

- **INFINITE** — the endless arcade run. The hazard curve rises through WARM UP, HEAT, SURGE,
  OVERDRIVE, MELTDOWN and REDLINE, then **DEEP REDLINE** from 240 s with new mechanics and a score
  multiplier up to x5.0.
- **CAMPAIGN** — **100 levels** with new hazards, six scripted gauntlets and bosses at
  L15/L30/L45/L60/L75, and a tuned L31-100 difficulty curve (capped speed, fair reaction time,
  lasers that stop at the middle of the field). Level 1 is open; clearing level N opens level N+1. Each level has
  3 stars (clear, Silver, Gold) and a saved best score.
- **QUICK MATCH** — live 1v1 against a random player. Same seed, same start, 5-minute race with
  progress updates and a rematch flow. Needs the Worker backend.
- **DUEL A FRIEND** — a no-backend link challenge. One run each on the same seeded field; share a
  short code or link, or pass the phone.

## Game features

- **Skins and crates**: 41 themed crates of 10 character skins each — 410 skins in total.
  Opening costs **50 SPARKS** for one or **500 SPARKS** for
  ten, with fixed odds 49.9% / 30% / 15% / 5% / 0.1% shown in the ODDS panel. **Sparks** are a free
  soft currency earned only by playing (1 per 18 score, 3 per smash, 10 per new best, 5 daily,
  max 150 per run). Duplicates refund Sparks. There is no paid currency. Retired legacy skin ids
  in old saves are dropped quietly on load while progress and settings are kept.
- **Collection and themes**: preview and equip the 410 crate characters, filter by crate or OWNED
  ONLY, and pick a background theme.
- **16 achievements**, daily bonus, power-ups (shield, slow-mo, ghost, magnet, double points,
  aegis, bomb), combo/fever scoring, and a soft music loop with a sound cue set.
- **First-run onboarding**: a short tap-to-start cover and three tutorial beats on level 1, skipped
  with one tap and remembered once complete.
- **Settings**: sound, music and volume, ball speed (50-150%), controls (drag, pads, keys),
  left-handed pads, screen shake, reduce motion, haptics, local blocked players, privacy/terms
  links and reset progress (KEEP only).
- **Leaderboard**: shared top 20 with THIS WEEK (default), TODAY, ALL TIME and Steady field
  tabs, own rank line and nickname. Falls back to a local top 50 when offline.
- **Offline PWA**: the production build generates `sw.js` that precaches the whole versioned
  build (hashed assets, pages, icons and splash images) and deletes the previous cache on
  activate, so a new deploy never serves stale files. `/api/*` is never cached.
- **Backup code**: export the save as a text code and import it on another device. Also in the
  hidden DEV panel.
- **Hidden DEV panel**: tap the version line in Settings 7 times. It holds the cheat codes
  `UNLOCKALL`, `SPARKS<number>`, `ALLSKINS`, `STARS25`, `RESETPROGRESS` and backup
  export/import. The build-time switch is `VITE_DEV_TOOLS`: missing or `1` keeps the panel ON
  (the dev server and test builds); any other value turns it OFF and drops the DEV code and text
  from the build. `npm run build` sets `VITE_DEV_TOOLS=0` by default, so every site release build
  ships with DEV tools OFF. Use `npm run build:dev` or `VITE_DEV_TOOLS=1 npm run build` for a
  test build with DEV tools ON.

## Controls

- **Touch**: drag anywhere on the playfield, or hold the ◀ / ▶ pads. SETTINGS can switch to
  **PADS** or **KEYS**.
- **Keyboard**: ← → or A / D to steer, Esc / P to pause, Enter / Space to start or restart.
- Score rises while you survive. Gold stars give +250 × multiplier. Shield tokens protect for
  7.5 s and smash hazards (+25 × multiplier each).

## Privacy and moderation

- No accounts, no sign-up, no ads, no analytics and no third-party trackers.
- Stored on the device: save data (best score, Sparks, skins, themes, campaign progress,
  achievements, settings, nickname), a random Quick Match player ID and the local block list.
- Sent to the server only when you use the shared leaderboard, Quick Match or REPORT: nickname,
  score, mode, time played, match data, random player ID, reported name, mode and day, and the IP
  address used for rate limiting.
- **REPORT** and **BLOCK** buttons appear on leaderboard rows and on Quick Match opponent
  screens. Blocked names are hidden on the leaderboard and replaced with BLOCKED PLAYER in
  Quick Match. Manage the block list in Settings.
- Policy pages served by the site: [privacy.html](public/privacy.html) and
  [terms.html](public/terms.html). The links used by Settings are constants in
  `src/config/appLinks.ts`, so they can move to a real domain later.

## Anti-cheat and server rules

- `POST /api/runs/start` creates one run ticket (id + seed, rate-limited per IP) for a verified
  score. `POST /api/scores` accepts `{ name, score, mode, durationMs, runId }`; the server caps
  score by time played (same approach as Quick Match: `900 pts/s + 500` slack, 6 h max
  duration), rejects impossible or malformed input with clear error codes (`invalid_name`,
  `invalid_score`, `invalid_mode`, `invalid_duration`, `score_too_high`, `unknown_run`,
  `run_used`, `too_fast`) and rate-limits submissions per IP (20 per 60 s window in D1). One run ticket can
  submit one score ever. A cached client without a run id is accepted for now with
  `verified = 0` and kept out of the top 20. Honest runs pass.
- Quick Match validates score against elapsed time, match state and deadlines, with the shared
  `maxScoreAt` rule.
- `POST /api/report` and `POST /api/leaderboard/report` accept `{ name, mode, day }`, store the
  reported name, mode and day in `leaderboard_reports`, and are rate-limited to 6 per 60 s window per IP.
  The legacy `{ name, reason, source }` shape still works: `reason` and `source` are ignored, mode
  defaults to `infinite` and day to today (UTC+8). Reports on 5 different UTC+8 days in the last 90
  days hide the name from every leaderboard view; score rows stay. Restore a hidden name with
  `UPDATE leaderboard_hidden_names SET hidden = 0 WHERE name = 'badname';` (names are lower-case).
- CORS headers are set on all `/api/*` responses and `OPTIONS` preflight returns 204, so an app
  wrapper on another origin can call the leaderboard and Quick Match. By default
  `access-control-allow-origin: *`; set the Worker variable `CORS_ORIGINS` to a comma list to
  restrict origins.
- The Worker cron trigger (every 10 minutes in the Cloudflare dashboard) runs `scheduled()`: drops stale
  queue rows, abandons timed-out ready matches, finalizes racing matches, deletes finished /
  abandoned matches and results after 24 h, deletes scores and run tickets after 180 days, deletes
  leaderboard reports after 90 days and prunes rate-limit rows after 7 days. The cleanup is
  idempotent.

## API base URL (iOS wrapper)

The website uses relative `/api/...` paths by default. For a Capacitor/iOS wrapper on another
origin, set a full backend URL in one of two ways:

- Build time: `VITE_API_BASE_URL=https://your-api.example.com npm run build`
- Runtime: set `window.__NEON_DODGE_API_BASE__ = 'https://your-api.example.com'` before the app
  bundle runs.

Both `LeaderboardService` and `QuickClient` use `resolveApiBase()` in `src/config/api.ts`.

## Haptics

`src/haptics.ts` is the single haptics helper. It uses the Capacitor Haptics plugin when present
(`impact` with LIGHT / MEDIUM / HEAVY, or `vibrate` as a fallback) and does nothing quietly
otherwise. iOS Safari has no Vibration API and iPad has no Taptic Engine; no path throws. The
Settings HAPTICS toggle is disabled automatically when no plugin is available.

## App package assets

- `public/icons/icon-1024.png`, `icon-512.png`, `icon-192.png`
- `public/apple-touch-icon.png` (180×180)
- `public/splash/apple-splash-1170x2532.png`, `1290x2796.png`, `2048x2732.png`
- `public/manifest.webmanifest`, theme colour and status bar meta in `index.html`

Regenerate every PNG with `npm run icons` (`scripts/generate-icons.mjs`, no image libraries).
See [docs/APP_STORE_CHECKLIST.md](docs/APP_STORE_CHECKLIST.md) for screenshot sizes, loot-box
wording, age rating and what to remove before shipping.

## Dev hooks and flags

- `src/config/flags.ts`:
  - `DEV_TOOLS_ENABLED` is build-switched by `VITE_DEV_TOOLS`: missing or `'1'` keeps the hidden
    DEV panel, cheats and DEV backup tools ON (RIGBY testing); any other value (`VITE_DEV_TOOLS=0`)
    turns them OFF and removes them from the build. The npm scripts set `0` for `npm run build`
    and `npm run build:app`, and `1` for `npm run build:dev`; `npm run dev` leaves it missing (ON).
  - `DEBUG_URL_HOOKS_ENABLED = DEV_TOOLS_ENABLED && import.meta.env.DEV` keeps `?debug` /
    `window.__neonDodge` in development only. Production builds do not expose the debug URL hook.
- Debug methods on `Game` exist for tests, but are removed from release builds when
  `VITE_DEV_TOOLS=0`.

## Run, build and test

```bash
npm install
npm run dev                       # Vite dev server on port 3000, DEV tools ON
npm run build                     # site release build -> dist/, DEV tools OFF (VITE_DEV_TOOLS=0)
npm run build:dev                 # opt-in test build -> dist/, DEV tools ON (VITE_DEV_TOOLS=1)
VITE_DEV_TOOLS=1 npm run build    # same opt-in on the build script
npm run build:app                 # iOS release build -> dist/, DEV tools OFF
npm run release:check             # app release build + scan dist/ (fails if DEV tools are ON)
npm run preview                   # preview dist/ on port 4173
npm run test                      # node --test tests/*.test.mjs + vitest run
npm run icons                     # regenerate PNG app icons and splash screens
```

Tests cover leaderboard validation and anti-cheat, CORS preflight, report/block, haptics helper,
cron cleanup/prune, Quick Match worker and client, save/backup/cheat codes, loot and level data.

## Hosting

See [HOSTING.md](HOSTING.md). The live site is
https://neon-dodge-2xp8rz.freebuff.site and deploys from `hosting/manifest.json` (worker entry
`worker.js`, shared rules `leaderboard-rules.js`, assets `../dist`). The cron trigger is
attached separately in the Cloudflare dashboard because the manifest cannot declare it; see
[docs/APP-STORE.md](docs/APP-STORE.md#worker-cron-trigger-cloudflare-dashboard).
