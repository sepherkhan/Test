# Hosting notes

NEON DODGE is a static site. `npm run build` writes the whole game to `dist/`
(`index.html`, `favicon.svg`, and one hashed JS + CSS bundle). There is no backend.

## Any static host

Upload the contents of `dist/` to any HTTPS static host (GitHub Pages, Netlify, Vercel,
Cloudflare Pages, S3, ...). All asset URLs are relative (`base: './'`), so the game also works
from a sub-folder such as `https://user.github.io/Test/`.

## Cloudflare Workers (Freebuff Sites)

- `hosting/worker.js` serves `dist/` through the `ASSETS` binding and adds cache headers.
- `hosting/manifest.json` is the deploy manifest (`assetsDirectory: dist`, SPA fallback).
