# Hosting notes

NEON DODGE is a Vite + TypeScript game served by a small Cloudflare Worker on Freebuff Sites.
`npm run build` writes the game to `dist/` (`index.html`, `favicon.svg`, and one hashed JS + CSS
bundle). The Worker serves `dist/` and also runs the shared leaderboard API on `/api/scores`,
backed by a D1 database (`env.DB`).

**Live site:** https://neon-dodge-2xp8rz.freebuff.site

## Freebuff Sites (Cloudflare Workers)

- `hosting/manifest.json` is the deploy manifest. Paths inside it are relative to the manifest
  file: the worker entry is `worker.js`, the shared validation module is
  `leaderboard-rules.js`, and the static build is `../dist`, with SPA fallback.
- `hosting/worker.js` serves `dist/` through the `ASSETS` binding and adds cache headers
  (hashed assets are immutable, `index.html` always revalidates). `/api/*` requests never hit
  the static assets.
- The site's D1 binding `DB` is attached for preview and production. `migrations/0001_scores.sql`
  documents the `scores` table and indexes. The Worker also runs the same
  `CREATE TABLE/INDEX IF NOT EXISTS` statements on the first API request, so a fresh D1 gets
  its schema automatically on deploy.
- `GET /api/scores?period=all|today` returns the public top 20 (`{rank, name, score, mode, when}`)
  and `total`. `POST /api/scores` accepts `{name, score, mode}`, validates on the server, applies a
  per-IP rate limit in D1 (`rate_limits`, one insert per 3 s), and returns
  `{ok, rank, best, rows, total}`.
  Mode `test` inserts a transient row that is never shown on the public board and is removed on
  the next API request, so live checks leave no junk scores.
- Re-deploy after a new build with the Freebuff Sites tools, using `hosting/manifest.json`.

## Any static host

Upload the contents of `dist/` to any HTTPS static host (GitHub Pages, Netlify, Vercel,
Cloudflare Pages, S3, ...). All asset URLs are relative (`base: './'`), so the game also works
from a sub-folder such as `https://user.github.io/Test/`. Without the `/api/scores` Worker route,
the game falls back silently to the local leaderboard and shows the **OFFLINE** tag.
