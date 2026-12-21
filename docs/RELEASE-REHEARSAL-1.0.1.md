# Release Rehearsal 1.0.1 — Legal Tokens

Date: 2026-12-21 (UTC).

Branch: `test/release-rehearsal`, cut from `origin/feature/release-merge` at `a819350574bfcd0c231b7c7ae78e584c00c69de9`. Branch only: no merge to `main`, no deploy, and no production D1 access. `origin/main` was not changed.

Test values were used in a scratch copy of `legal-tokens.json` only. They were never committed or pushed. The file was restored to its committed empty state, and `git status` showed a clean tree before this document was added. The test values are not named in this file.

## 1. Baseline: empty legal tokens

Command on the base commit before the scratch edit:

```bash
npm run release:check
```

Exact exit code: `1`. Output:

```text
> neon-dodge@1.0.0 release:check
> node scripts/check-release-strings.mjs


> neon-dodge@1.0.0 prebuild:app
> node scripts/crates-wave6-gate.mjs && node scripts/crates-wave5-gate.mjs && node scripts/crates-wave3-gate.mjs

CRATE WAVE 6 name gate OK: 100 new names/ids checked against 310 live (310 live, 100 added, 410 total).
CRATE WAVE 5 name gate OK: 90 new names/ids checked against 220 live (220 live, 90 added, 410 total in merged catalogue).
CRATE name gate OK: 100 new names/ids checked against 120 live (120 live, 100 added, 410 total in merged catalogue).

> neon-dodge@1.0.0 build:app
> tsc --noEmit && VITE_DEV_TOOLS=0 vite build --mode capacitor

vite v7.3.8 building client environment for capacitor...
transforming...
✓ 174 modules transformed.
rendering chunks...
computing gzip size...
dist/.vite/manifest.json             1.66 kB │ gzip:  0.32 kB
dist/index.html                    232.19 kB │ gzip: 42.81 kB
dist/assets/chunk-07-Bu3w3HsX.css  537.59 kB │ gzip: 80.42 kB
dist/assets/chunk-06-DwtskFmo.js   199.30 kB │ gzip: 48.98 kB
dist/assets/chunk-01-DC_Do3jD.js   205.07 kB │ gzip: 52.12 kB
dist/assets/chunk-05-83CNgiZp.js   216.14 kB │ gzip: 59.69 kB
dist/assets/chunk-03-Dzu8XsJz.js   223.21 kB │ gzip: 71.07 kB
dist/assets/chunk-02-DYl5OmBl.js   253.47 kB │ gzip: 74.99 kB
dist/assets/chunk-07-VsUsM-rG.js   259.28 kB │ gzip: 60.66 kB
dist/assets/chunk-04-B6PHZhVw.js   295.42 kB │ gzip: 91.07 kB
✓ built in 2.91s
RELEASE STRING CHECK FAILED: 6 forbidden string match(es) in dist:
  - dist/privacy.html: {{CONTACT_EMAIL}} (unfilled placeholder)
  - dist/privacy.html: {{GOVERNING_LAW}} (unfilled placeholder)
  - dist/support.html: {{CONTACT_EMAIL}} (unfilled placeholder)
  - dist/support.html: {{GOVERNING_LAW}} (unfilled placeholder)
  - dist/terms.html: {{CONTACT_EMAIL}} (unfilled placeholder)
  - dist/terms.html: {{GOVERNING_LAW}} (unfilled placeholder)
  Fill CONTACT_EMAIL and GOVERNING_LAW in legal-tokens.json, and remove any [support email] text, then rerun.
```

The build succeeded. The check failed only on the two empty legal tokens.

## 2. Scratch fill and `release:check`

Step 1: filled `CONTACT_EMAIL` and `GOVERNING_LAW` in the scratch `legal-tokens.json` with obvious fake values.

Step 2: ran `npm run release:check`. Exact exit code: `0`. Output:

```text
> neon-dodge@1.0.0 release:check
> node scripts/check-release-strings.mjs


> neon-dodge@1.0.0 prebuild:app
> node scripts/crates-wave6-gate.mjs && node scripts/crates-wave5-gate.mjs && node scripts/crates-wave3-gate.mjs

CRATE WAVE 6 name gate OK: 100 new names/ids checked against 310 live (310 live, 100 added, 410 total).
CRATE WAVE 5 name gate OK: 90 new names/ids checked against 220 live (220 live, 90 added, 410 total in merged catalogue).
CRATE name gate OK: 100 new names/ids checked against 120 live (120 live, 100 added, 410 total in merged catalogue).

> neon-dodge@1.0.0 build:app
> tsc --noEmit && VITE_DEV_TOOLS=0 vite build --mode capacitor

vite v7.3.8 building client environment for capacitor...
transforming...
✓ 174 modules transformed.
rendering chunks...
computing gzip size...
dist/.vite/manifest.json             1.66 kB │ gzip:  0.32 kB
dist/index.html                    232.19 kB │ gzip: 42.81 kB
dist/assets/chunk-07-Bu3w3HsX.css  537.59 kB │ gzip: 80.42 kB
dist/assets/chunk-06-jW_B9QvJ.js   199.30 kB │ gzip: 48.98 kB
dist/assets/chunk-01-DC_Do3jD.js   205.07 kB │ gzip: 52.12 kB
dist/assets/chunk-05-BWf_EZOn.js   216.14 kB │ gzip: 59.69 kB
dist/assets/chunk-03-Dzu8XsJz.js   223.21 kB │ gzip: 71.07 kB
dist/assets/chunk-02-DYl5OmBl.js   253.47 kB │ gzip: 74.99 kB
dist/assets/chunk-07-BfxhmPz5.js   259.28 kB │ gzip: 60.66 kB
dist/assets/chunk-04-B6PHZhVw.js   295.42 kB │ gzip: 91.07 kB
✓ built in 3.36s
RELEASE STRING CHECK PASSED: scanned 84 files in dist; DEV tools OFF; no __neonDodge, DEV panel, cheat strings or unfilled placeholders.
```

This command rebuilds `dist/` with the app build (`build:app`), so `npm run build` must run last before deploy.

## 3. Release build and legal pages

Command with the same scratch values:

```bash
npm run build
```

Exit code: `0`. Output ended with `✓ built in 2.82s`.

Counts in the built pages:

| File | Raw `{{...}}` tokens | Test email occurrences | Test law occurrences |
| --- | ---: | ---: | ---: |
| `dist/privacy.html` | 0 | 8 | 4 |
| `dist/support.html` | 0 | 6 | 2 |
| `dist/terms.html` | 0 | 6 | 4 |

No `{{...}}` token was left in any of the three pages. Both test values appeared in EN and ZH text.

## 4. Service worker version and cache key

Built twice with `npm run build`. Build 1 used the first scratch values. Build 2 changed one scratch value (the email address); the old value appeared 0 times in `dist/support.html` and the new value appeared 6 times.

| Build | `dist/sw.js` line |
| --- | --- |
| 1 | `const VERSION = 'acb0f2c032b95d9e';` |
| 2 | `const VERSION = 'e20cb47137ca364f';` |

`VERSION` changed between builds. It is a 16-character SHA-256 hash of the build inputs (including `src/`, `public/`, `hosting/`, `index.html`, `package.json`, `vite.config.ts`, `tsconfig.json`, `legal-tokens.json`, `scripts/legal-tokens.mjs` and `scripts/pwa-offline.mjs`) with the cache seed `neon-dodge-shell-v4`.

How an old cache is kept away from a new build:

- The cache name is keyed by `VERSION`: `const CACHE_NAME = \`nd-shell-${VERSION}\`;`.
- `install` precaches the new build's file list into the new cache. It does not call `skipWaiting`; the new worker waits.
- `activate` runs `keys.filter((key) => key !== CACHE_NAME)`, deletes every old cache name, then calls `clients.claim()`.
- `fetch` reads only the current cache. Hashed assets are cache-first from that cache; a missing chunk goes to the network. Navigation is network-first with a 4 s abort, then the current cache. Nothing is cached at runtime (`no cache.put`).
- A new build has new hashed asset names in `index.html`. The old cache under `nd-shell-<old version>` does not hold those files, and the fetch path does not look in it. The old worker can still serve the old build to an old page until the update is accepted, but it cannot serve the new build from the old cache.

## 5. Deploy-day steps for RIGBY after filling the real values

These are the steps after `legal-tokens.json` has the real support email and law and is saved. Use the Freebuff chat for command blocks. Push with the connected GitHub push; never paste a token.

1. **Check the values are filled.** Paste:

```bash
node -e "const t=require('./legal-tokens.json'); console.log(t.CONTACT_EMAIL && t.GOVERNING_LAW ? 'TOKENS FILLED' : 'TOKENS EMPTY')"
```

Expect `TOKENS FILLED`.

2. **Run the release gate.** Paste:

```bash
npm run release:check
```

Expect exit 0 and the line `RELEASE STRING CHECK PASSED: scanned ... files in dist; DEV tools OFF; ...`. Stop on any other result. Do not run `npm run release:check` again after the final build.

3. **Commit and push the real values.** Paste:

```bash
git add legal-tokens.json
git commit -m "Fill legal tokens for 1.0.1"
```

Push `feature/release-merge` with the connected GitHub push (or `git push origin feature/release-merge` if it works).

4. **Approve and merge to `main`.** Post in chat: `Merge feature/release-merge into main now. I approve this merge.` Then paste:

```bash
git fetch origin '+refs/heads/*:refs/remotes/origin/*'
git switch main
git merge --ff-only origin/main
git merge --no-ff origin/feature/release-merge -m "Release 1.0.1"
git rev-parse HEAD
```

Write down the printed merge hash for rollback. Push `main` with the connected GitHub push (or `git push origin main` if it works).

5. **Database migrations (only if needed; skip on a phone).** On the existing database, do not rerun `0004_run_tickets.sql` or `0006_steady.sql` (`duplicate column name`). The Worker `ensureSchema` creates or upgrades the schema on the first API request. Nothing was applied to production in this rehearsal.

6. **Build `main` LAST.** Paste:

```bash
git switch main
git merge --ff-only origin/main
npm ci
npm run build
grep -aE "^const VERSION" dist/sw.js
node scripts/check-release-strings.mjs --dir dist
```

Write down the `VERSION` line. `npm run build` must be the last build. Do not run `release:check` after it.

7. **Deploy production.** In Freebuff, open Sites, pick NEON DODGE, choose production, and deploy `hosting/manifest.json`. Do not run `wrangler deploy` against the live Worker. Before this, confirm the production `DB` binding and the `*/10 * * * *` cleanup timer in the Sites production settings (see `docs/DEPLOY-REHEARSAL-1.0.1.md` step 9).

8. **Smoke test the live site.** Paste:

```bash
curl -fsS -o /dev/null -w "HTTP %{http_code}\n" https://neon-dodge-2xp8rz.freebuff.site/
curl -fsS -o /dev/null -w "HTTP %{http_code}\n" "https://neon-dodge-2xp8rz.freebuff.site/api/scores?period=all"
curl -fsSL -o /dev/null -w "HTTP %{http_code}\n" https://neon-dodge-2xp8rz.freebuff.site/support.html
curl -fsSL https://neon-dodge-2xp8rz.freebuff.site/support.html | grep -F '{{' || echo "No placeholders"
curl -fsS https://neon-dodge-2xp8rz.freebuff.site/sw.js | grep -aE "^const VERSION"
```

Expect `HTTP 200` for `/` and `/api/scores?period=all`, `HTTP 200` for `/support.html` (with `-L`; it may redirect to `/support`), `No placeholders`, and a live `VERSION` that matches `dist/sw.js` from step 6. Open the site and the support page in Safari and check the real email and law.

Unverified live: all deploy, dashboard, migration and smoke steps were not run against production. The local proof above covers only `release:check`, `npm run build`, the three legal pages and `sw.js`.

## Verdict

Yes. On `release-merge` tip `a819350`, `npm run release:check` exits 1 only for the 6 unfilled `{{CONTACT_EMAIL}}` / `{{GOVERNING_LAW}}` placeholders, and it exits 0 when those two values are filled in `legal-tokens.json`.
