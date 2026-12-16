# Hosting notes

NEON DODGE is a Vite + TypeScript game served by a small Cloudflare Worker on Freebuff Sites.
`npm run build` writes the game to `dist/` (`index.html`, `favicon.svg`, icons, splash screens,
manifest, policy pages, and one hashed JS + CSS bundle plus public assets). The Worker serves
`dist/` and runs the API on `/api/*`, backed by a D1 database (`env.DB`).

**Live site:** https://neon-dodge-2xp8rz.freebuff.site

## Freebuff Sites (Cloudflare Workers)

- `hosting/manifest.json` is the deploy manifest. Paths inside it are relative to the manifest
  file: the worker entry is `worker.js`, the shared validation module is
  `leaderboard-rules.js`, and the static build is `../dist`, with SPA fallback. It also declares
  the cron trigger `"triggers": { "crons": ["*/10 * * * *"] }`.
- `hosting/worker.js` serves `dist/` through the `ASSETS` binding and adds cache headers
  (hashed assets are immutable, `index.html` and `.html` pages always revalidate). `/api/*`
  requests never hit the static assets.
- The site's D1 binding `DB` is attached for preview and production. `migrations/0001_scores.sql`,
  `0002_quick.sql` and `0003_reports.sql` document the tables and indexes. The Worker also runs
  the same `CREATE TABLE/INDEX IF NOT EXISTS` statements on the first API request, so a fresh D1
  gets its schema automatically on deploy.
- Variables:
  - `CORS_ORIGINS` (optional): comma-separated allowed origins, for example
    `https://localhost, https://app.example.com`. When empty (default), API responses send
    `access-control-allow-origin: *`. `OPTIONS` preflight on `/api/*` returns 204.
- Endpoints:
  - `GET /api/scores?period=all|today` returns the public top 20 (`{rank, name, score, mode, when}`)
    and `total`.
  - `POST /api/scores` accepts `{name, score, mode, durationMs}`, validates on the server, caps
    score by time played (`900 pts/s + 500`, 6 h max), applies a per-IP rate limit in D1
    (`rate_limits`, one insert per 3 s), and returns `{ok, rank, best, rows, total}`.
    Error codes: `invalid_name`, `invalid_score`, `invalid_mode`, `invalid_duration`,
    `score_too_high`, `rate_limited`, `bad_json`, `bad_body`, `body_too_large`.
  - `POST /api/report` accepts `{name, reason?, source?}` and records a report in `reports`,
    rate-limited to one per 10 s per IP (`report_rate_limits`). Error codes: `invalid_name`,
    `invalid_reason`, `rate_limited`.
  - `/api/quick/*` — join, poll, cancel, ready, progress, result, rematch, leave.
- Cron `scheduled()` every 10 minutes: drops stale queue rows, abandons timed-out ready matches,
  finalizes racing matches, deletes finished/abandoned matches, results and claimed queue rows
  older than 24 h, deletes scores and reports older than 180 days, and prunes rate-limit rows
  older than 7 days. Every query is a plain delete by age, so repeated runs are idempotent.
- Re-deploy after a new build with the Freebuff Sites tools, using `hosting/manifest.json`.
  The free plan allows cron triggers; confirm the trigger is shown in the Cloudflare dashboard
  after deploy.

## App wrapper (iOS / Capacitor)

- Build with `VITE_API_BASE_URL=https://your-worker.example.com npm run build`, or set
  `window.__NEON_DODGE_API_BASE__` at runtime before the bundle runs. The default empty value
  keeps same-origin `/api/...` paths on the website.
- Add the wrapper origin to `CORS_ORIGINS` if you want a strict allow list; otherwise the default
  `*` works for read/write JSON API calls with no cookies.
- Theme colour, status bar style, apple-touch-icon, manifest icons and launch images are in
  `index.html` + `public/`.

## Any static host

Upload the contents of `dist/` to any HTTPS static host (GitHub Pages, Netlify, Vercel,
Cloudflare Pages, S3, ...). All asset URLs are relative (`base: './'`), so the game also works
from a sub-folder such as `https://user.github.io/Test/`. Without the Worker routes, the game
falls back silently to the local leaderboard and shows the **OFFLINE** tag.
