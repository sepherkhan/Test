# Release Gate 1.0.1

- Head commit: `b8b1f1f8c684a60a018ed857be83fdd3dfff4b6c`
- Branch: `feature/release-merge`
- Date: 2026-12-20
- Result: all checks pass. `release:check` exits 1 only because of the 6 allowed legal placeholders.

## Gate results

| Check | Command | Result |
| --- | --- | --- |
| Build | `npm run build` | Pass. No circular chunk warning. |
| Typecheck | `npm run typecheck` | Pass. |
| Unit tests | `npm run test:unit` | Pass. 363 tests, 363 passed, 0 failed. |
| Full vitest | `NODE_OPTIONS=--max-old-space-size=4096 npx vitest run --maxWorkers=4 --testTimeout=15000` | Pass. 106 files, 1234 tests, 1234 passed. |
| Browser audit EN + ZH | `node qa/en-only-audit.mjs` | Pass. 28 checks, 0 failures. 13 screens in each language, plus 2 page-error checks. |
| Boot guard browser check | `node qa/boot-guard-check.mjs` | Pass. 33 checks, 0 failures. |
| Release string check | `npm run release:check` | Exit 1. Only the 6 allowed legal placeholders. |

Browser checks total: 61 checks, 0 failures.

### Browser audit screens

Audited in EN and ZH: home, campaign, shop / crate picker, crate detail sheet, odds, crate reveal, collection, leaderboard, settings, pause, game over, daily, season.

- EN: no visible Chinese text, labels, placeholders, titles, or values.
- ZH: Chinese text is visible on every screen, and no paired English label is visible.
- Page errors: none in EN and none in ZH.

## Exact `release:check` output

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
✓ 172 modules transformed.
rendering chunks...
computing gzip size...
dist/.vite/manifest.json             1.66 kB │ gzip:  0.32 kB
dist/index.html                    227.80 kB │ gzip: 41.61 kB
dist/assets/chunk-07-D6F2OXEk.css  533.70 kB │ gzip: 79.77 kB
dist/assets/chunk-06-D8rDoC5J.js   199.49 kB │ gzip: 48.92 kB
dist/assets/chunk-01-DC_Do3jD.js   205.07 kB │ gzip: 52.12 kB
dist/assets/chunk-05-Cm5ch73v.js   215.35 kB │ gzip: 59.46 kB
dist/assets/chunk-03-COw_vBR-.js   222.47 kB │ gzip: 70.77 kB
dist/assets/chunk-02-CROmw543.js   247.00 kB │ gzip: 73.43 kB
dist/assets/chunk-07-C1_kbNaM.js   254.32 kB │ gzip: 59.10 kB
dist/assets/chunk-04-DF_KHgaN.js   289.27 kB │ gzip: 89.46 kB
✓ built in 2.74s
RELEASE STRING CHECK FAILED: 6 forbidden string match(es) in dist:
  - dist/privacy.html: {{CONTACT_EMAIL}} (unfilled placeholder)
  - dist/privacy.html: {{GOVERNING_LAW}} (unfilled placeholder)
  - dist/support.html: {{CONTACT_EMAIL}} (unfilled placeholder)
  - dist/support.html: {{GOVERNING_LAW}} (unfilled placeholder)
  - dist/terms.html: {{CONTACT_EMAIL}} (unfilled placeholder)
  - dist/terms.html: {{GOVERNING_LAW}} (unfilled placeholder)
  Fill CONTACT_EMAIL and GOVERNING_LAW in legal-tokens.json, and remove any [support email] text, then rerun.
```

Exit code: `1`.

## What only a real device can confirm

- iOS Safari below 27.3 with a cached failed dynamic import, and recovery by page reload (Apple bug 182908208). The browser audit ran in Chromium.
- Installed iOS PWA in standalone mode: offline boot, service worker update, boot guard one-time reload, and recovery after real network loss.
- Real iOS Reduce Motion behavior and timing for the calm paths: crate reveal, level up, boss intro and death, hit flashes, game over, achievement toast, shop press, crate picker press, duel countdown, level-select cards, and splash.
- iOS app shell behavior on a physical device or TestFlight build: portrait lock, status bar, safe areas, haptics, audio, and legal links.
- Final App Store screenshots on target devices and the App Store Connect upload checks.
