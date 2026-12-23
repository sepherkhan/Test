# Hosting notes

NEON DODGE is a Vite + TypeScript game served by a small Cloudflare Worker on Freebuff Sites.
`npm run build` is the site release build. It runs `tsc --noEmit && VITE_DEV_TOOLS=${VITE_DEV_TOOLS:-0} vite build`,
so DEV tools are OFF by default, and writes the game to `dist/` (`index.html`, `favicon.svg`, icons, splash screens,
manifest, policy pages, and one hashed JS + CSS bundle plus public assets). The Worker serves
`dist/` and runs the API on `/api/*`, backed by a D1 database (`env.DB`).

**Live site:** https://neon-dodge-2xp8rz.freebuff.site

## Release build command

```bash
npm run build          # site release: tsc --noEmit && VITE_DEV_TOOLS=0 vite build -> dist/, DEV tools OFF
npm run release:check  # builds the app release (VITE_DEV_TOOLS=0) and scans dist/; fails if DEV tools are ON
```

Use `npm run build` (or `npm run build:app` for the iOS bundle) for every deploy. DEV tools stay ON
only for local dev and opt-in test builds:

- `npm run dev` — Vite dev server on port 3000, DEV tools ON.
- `npm run build:dev` — test build with DEV tools ON (`VITE_DEV_TOOLS=1 vite build`).
- `VITE_DEV_TOOLS=1 npm run build` — same opt-in on the normal build script.

## Freebuff Sites (Cloudflare Workers)

- `hosting/manifest.json` is the deploy manifest. Paths inside it are relative to the manifest
  file: the worker entry is `worker.js`, the shared validation module is
  `leaderboard-rules.js`, and the static build is `../dist`, with SPA fallback. The Sites deploy
  manifest schema does not accept a `triggers` field. `hosting/wrangler.toml` declares the
  cleanup trigger `[triggers] crons = ["*/10 * * * *"]` (every 10 minutes, see the comment in
  that file), and the same trigger must be attached in the Worker's Cloudflare dashboard for
  the Sites deploy (the `scheduled()` handler is in `worker.js`).
- `hosting/worker.js` serves `dist/` through the `ASSETS` binding and adds cache headers
  (hashed assets are immutable, `index.html` and `.html` pages always revalidate). `/api/*`
  requests never hit the static assets. The Worker maps both `/support` and `/support.html`
  to the static support page asset, so the SPA fallback cannot return the game shell there.
- The site's D1 binding `DB` is attached for preview and production. `migrations/0001_scores.sql`,
  `0002_quick.sql`, `0003_reports.sql`, `0004_run_tickets.sql` and `0010_rate_limit_counters.sql`
  document the tables and indexes.
  The Worker also runs the schema setup on the first API request, so a fresh D1 gets its tables
  automatically. On an existing D1 it adds the `scores.verified` and `scores.run_id` columns,
  creates `runs`, keeps real legacy scores verified, and deletes `QATMP%` junk rows.
- Variables:
  - `CORS_ORIGINS` (optional): comma-separated allowed origins, for example
    `https://neon-dodge-2xp8rz.freebuff.site, capacitor://localhost, http://localhost`. When empty
    (default), API responses send `access-control-allow-origin: *`, which already covers the
    Capacitor wrapper origins (`capacitor://localhost` on iOS and `http://localhost`).
    `OPTIONS` preflight on `/api/*` returns 204.
- Endpoints:
  - `GET /api/scores?period=all|today` returns the public top 20 (`{rank, name, score, mode, when}`)
    and `total`.
  - `POST /api/runs/start` inserts one row in `runs`, returns `{ok, runId, id, seed}` and is
    rate-limited per IP like scores (20 starts per 60 s window). The ticket has `sim_version` and an
    unused `used = 0` flag.
  - `POST /api/scores` accepts `{name, score, mode, durationMs, runId?}`, validates on the
    server, caps score by time played (`900 pts/s + 500` RUN_CAP 6 h), applies an atomic per-IP
    fixed-window rate limit in D1 (`rate_limit_counters`, one upsert per request, 20 per 60 s
    window), and returns `{ok, rank, best, rows, total}`.
    With a run id the ticket must exist (`unknown_run`), be unused (`run_used`), and the server
    elapsed time must be at least `durationMs - 5000` (`too_fast`); the ticket is marked used in
    the same D1 batch that inserts the verified score. A cached client without a run id is
    accepted for now with `verified = 0` and kept out of the public top 20.
    Error codes: `invalid_name`, `invalid_score`, `invalid_mode`, `invalid_duration`,
    `score_too_high`, `unknown_run`, `run_used`, `too_fast`, `rate_limited`, `bad_json`,
    `bad_body`, `body_too_large`.
  - `POST /api/report` and `POST /api/leaderboard/report` accept `{name, mode, day}` (day is today
    or yesterday in UTC+8) and store only the reported name, mode and day in `leaderboard_reports`,
    rate-limited to 6 per 60 s window per IP. The legacy `{name, reason, source}` shape still works:
    `reason` and `source` are ignored, mode defaults to `infinite` and day to today (UTC+8).
    Reports on 5 different UTC+8 days in the last 90 days hide the name from every leaderboard view
    (`leaderboard_hidden_names`, scores stay in `scores`). Restore line:
    `UPDATE leaderboard_hidden_names SET hidden = 0 WHERE name = 'badname';` (names are lower-case).
    Error codes: `invalid_name`, `invalid_mode`, `invalid_day`, `rate_limited`.
  - `/api/quick/*` — join, poll, cancel, ready, progress, result, rematch, leave.
- Cron `scheduled()` every 10 minutes: drops stale queue rows, abandons timed-out ready matches,
  finalizes racing matches, deletes finished/abandoned matches, results and claimed queue rows
  older than 24 h, deletes scores and run tickets older than 180 days, deletes leaderboard
  reports older than 90 days, and prunes rate-limit rows older than 7 days. Every query is a
  plain delete by age, so repeated runs are idempotent.
- Re-deploy after a new build with the Freebuff Sites tools, using `hosting/manifest.json`.
  The free plan allows cron triggers; set the `*/10 * * * *` trigger in the Cloudflare dashboard
  if it is not already attached to the Worker. Short dashboard steps are in
  [docs/APP-STORE.md](docs/APP-STORE.md#worker-cron-trigger-cloudflare-dashboard).

## App wrapper (iOS / Capacitor)

- `capacitor.config.ts`, `.env.capacitor`, the Capacitor npm scripts and the generated `ios/` Xcode
  project (Swift Package Manager) are in this repo. App id `com.rigbyplayz.neondodge`.
- The wrapper bundles the built site (`webDir: 'dist'`) instead of using `server.url`
  (Capacitor marks `server.url` as not for production) and talks to the live Worker with the
  full HTTPS API base:
  - `npm run build:app` — builds `dist/` with `--mode capacitor`, so `.env.capacitor` sets
    `VITE_API_BASE_URL=https://neon-dodge-2xp8rz.freebuff.site`.
  - `npm run cap:sync` — runs `build:app` and `cap sync ios`.
  - `npm run cap:open` — opens the iOS project in Xcode on a Mac.
- The website build (`npm run build`) keeps relative `/api/...` paths and sets DEV tools OFF
  (`VITE_DEV_TOOLS=0`). Use `npm run build:dev` for a site test build with DEV tools ON. You can
  also set `window.__NEON_DODGE_API_BASE__` at runtime before the bundle runs.
- CORS covers `capacitor://localhost` (iOS WebView origin) and `http://localhost`. If you set
  `CORS_ORIGINS` as a strict allow list, include both.
- `@capacitor/haptics` is in `package.json` and the iOS `Package.swift`; `src/haptics.ts` uses the
  native plugin on native platforms and does nothing on the web.
- Theme colour, status bar style, apple-touch-icon, manifest icons and launch images are in
  `index.html` + `public/`; the native icon and launch images are in `ios/App/App/Assets.xcassets`.
- Full Mac/Xcode build and App Store Connect steps: [docs/APP-STORE.md](docs/APP-STORE.md).
  Building and signing needs a Mac with Xcode and an Apple Developer account (not possible from
  the cloud).

## Any static host

Upload the contents of `dist/` to any HTTPS static host (GitHub Pages, Netlify, Vercel,
Cloudflare Pages, S3, ...). All asset URLs are relative (`base: './'`), so the game also works
from a sub-folder such as `https://user.github.io/Test/`. Without the Worker routes, the game
falls back silently to the local leaderboard and shows the **OFFLINE** tag.
