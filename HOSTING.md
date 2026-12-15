# Hosting notes

NEON DODGE is a static site. `npm run build` writes the whole game to `dist/`
(`index.html`, `favicon.svg`, and one hashed JS + CSS bundle). There is no backend.

**Live site:** https://neon-dodge-2xp8rz.freebuff.site

## Any static host

Upload the contents of `dist/` to any HTTPS static host (GitHub Pages, Netlify, Vercel,
Cloudflare Pages, S3, ...). All asset URLs are relative (`base: './'`), so the game also works
from a sub-folder such as `https://user.github.io/Test/`.

## Freebuff Sites (Cloudflare Workers)

- `hosting/manifest.json` is the deploy manifest. Paths inside it are relative to the manifest
  file: the worker entry is `worker.js` and the static build is `../dist`, with SPA fallback.
- `hosting/worker.js` serves `dist/` through the `ASSETS` binding and adds cache headers
  (hashed assets are immutable, `index.html` always revalidates).
- Re-deploy after a new build with the Freebuff Sites tools, using `hosting/manifest.json`.
