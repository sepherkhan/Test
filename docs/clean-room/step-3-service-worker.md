# Clean room step 3 - Service worker and cache version

Note: the version values below are from the rehearsal build at `19c5f1f7685f5710ec465851ea79c0f07d092f0c`. The worker version is a hash of the build inputs, so it changes when code or `legal-tokens.json` changes. The current release head and gate results are in `docs/RELEASE-GATE-1.0.1.md`.

Answer: yes, the build bumps the cache name. Nothing must change on release day.

## Evidence

- The fresh build writes `dist/sw.js` with `const VERSION = '756eb473c5f5b5ce';` and `const CACHE_NAME = `nd-shell-${VERSION}`;`.
- The cache name for this fresh build is `nd-shell-756eb473c5f5b5ce`.
- The version is the first 16 hex characters of a SHA-256 hash over the build inputs: `src`, `public`, `hosting`, `index.html`, `package.json`, `vite.config.ts`, `tsconfig.json`, `legal-tokens.json`, `scripts/legal-tokens.mjs` and `scripts/pwa-offline.mjs`, plus the build mode and the cache seed `neon-dodge-shell-v4`.
- Any change to those inputs changes the version. Filling `legal-tokens.json` on release day changes it too.
- The live site `sw.js` currently has `const VERSION = 'd51bc3a6f2f670e2';`. The fresh build version `756eb473c5f5b5ce` is different, so a new deploy gets a new cache name. On activate, the new worker deletes every cache that is not the current cache name.
- `node --test tests/pwa-build.test.mjs` in the fresh clone passed (1 test). It checks that changing a built file changes the version and that the cached file list stays the same.
- Production build (`npm run build`) and app build (`npm run build:app`) use different mode text, so their versions differ. Deploy the site with `npm run build`, as the release-day guide says.

## Note

The worker waits for the page to ask for the switch at a safe point. The page shows the update line on the menu or result screen only when no run, name choice or score post is pending. This is the merged `fix/pwa-update-tests` behavior.
