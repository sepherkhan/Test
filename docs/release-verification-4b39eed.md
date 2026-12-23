# Release verification — `4b39eed`

> Status: historical verification report for head `4b39eed` (2026-12-19). It is not the current gate. The current release head `b0dcab1`, gate results, unit tests (392), vitest (109 files, 1258 tests), browser checks (61, 0 failures) and the 20 PNGs in `store/screenshots-final/` are recorded in `docs/RELEASE-GATE-1.0.1.md`.
> Current head: `release/1.0.1-integration`. The `feature/release-merge` lines below are kept as a historical record.

Date: 2026-12-19
Branch: `feature/release-merge`
Verified head: `4b39eed2408400657fad40923bdcabb95024392c`
`origin/main`: `9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516`

Verdict: **NO-GO** — `npm run release:check` fails on the 6 expected legal placeholder matches, and 1 of 56 browser scripts (`backup-reminder.mjs`) fails at 1024-zh with the required `FONTCONFIG_FILE` set.

No game code, `legal-tokens.json`, cheat codes or DEV panel flag were changed. Only this report file was added. No deploy and no migration were run.

## 1. Branch heads

```text
$ git rev-parse HEAD
4b39eed2408400657fad40923bdcabb95024392c

$ git rev-parse origin/main
9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516

$ git ls-remote origin refs/heads/feature/release-merge refs/heads/main
4b39eed2408400657fad40923bdcabb95024392c	refs/heads/feature/release-merge
9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516	refs/heads/main
```

## 2. Suites

| Suite | Command | Result |
| --- | --- | --- |
| Typecheck | `npm run typecheck` | PASS (exit 0) |
| Unit tests | `npm run test:unit` | PASS — 360/360 tests, 0 failed |
| Vitest | `NODE_OPTIONS=--max-old-space-size=4096 npx vitest run --maxWorkers=4 --testTimeout=20000` | PASS — 101/101 files, 1201/1201 tests |
| Bot — campaign / Infinite | `npm run bot:check` | PASS — campaign 860/860; Infinite good 20/20; Infinite new-player 20/20 (need >=16); Infinite opening 20/20; `BOT CHECK PASSED` |
| Boss 03 | `npm run boss3:check` | PASS — `BOSS 03 LOCK CORE check: ALL PASS` (exit 0) |
| Boss 04 | `npm run boss4:check` | PASS — `BOSS 04 ECHO CORE check passed.` (exit 0) |
| Boss 05 | `npm run boss5:check` | PASS — 81/81 checks passed; `BOSS 05 CHECK PASSED` (exit 0) |
| Browser tests | all 56 scripts in `tests/browser/*.mjs`, with `FONTCONFIG_FILE=/tmp/neon-fonts-cjk.conf` | FAIL — 55 passed, 1 failed |

Browser suite detail:
- Ran after a dev-enabled `npm run build` (required by the after-build browser tests), with `FONTCONFIG_FILE=/tmp/neon-fonts-cjk.conf` exported for every script.
- 56 scripts ran, 56 unique scripts covered: 55 exit 0, 1 exit 1.
- Failure: `tests/browser/backup-reminder.mjs` → `Backup reminder browser check: 410/411 checks passed.` / `FAIL: 1024-zh: title is not clipped (26/24)`.
- The failure repeated on a standalone rerun with `FONTCONFIG_FILE=/tmp/neon-fonts-cjk.conf` (exit 1, same 410/411 and same `26/24` line).
- With `FONTCONFIG_FILE` unset, the same script passed 411/411 checks (its own font setup). The release-required run with the preset font file still fails.
- Key release proofs all passed: `quick-station-locale.mjs` (13 assertions; English Quick Match HUD has no Chinese), `zh-release-fixes.mjs` (186 assertions; Chinese screens and `EN`/`中文` Home button), and `board-phone.mjs` (437 assertions, including 343x640).
- Full per-script browser result lines:

```text
0 37s tests/browser/a11y-fixes.mjs
0 15s tests/browser/background-themes.mjs
1 49s tests/browser/backup-reminder.mjs :: FAIL: 1024-zh: title is not clipped (26/24)
0 25s tests/browser/backup-restore-preview.mjs
0 13s tests/browser/board-phone.mjs :: PASS (437 assertions)
0 33s tests/browser/boss-chain-practice.mjs
0 8s tests/browser/calm-tour.mjs :: PASS J calm-tour compatibility smoke passed: 23
0 46s tests/browser/collection-filter-search.mjs :: PASS (694 assertions)
0 38s tests/browser/collection-wishlist.mjs :: PASS (454 assertions)
0 38s tests/browser/crate-milestones.mjs
0 49s tests/browser/custom-drag-tuning.mjs :: PASS K custom drag tuning browser checks passed: 255
0 37s tests/browser/daily-challenge-run.mjs :: PASS (696 checks)
0 28s tests/browser/daily-reminder-inapp.mjs
0 27s tests/browser/duel-copy-code.mjs :: PASS (194)
0 43s tests/browser/display-options.mjs :: PASS
0 50s tests/browser/first-run-refresh.mjs :: PASS J first-run refresh browser checks passed: 1202
0 16s tests/browser/rematch-polish.mjs :: PASS (204 checks)
0 10s tests/browser/ios-haptics.mjs :: PASS (141 checks)
0 1s tests/browser/support-route.mjs :: PASS (32 assertions)
0 16s tests/browser/gameover-name-submit.mjs :: PASS (91 assertions)
0 25s tests/browser/local-stats.mjs :: PASS (550 checks)
0 58s tests/browser/duel-rematch.mjs :: PASS (172)
0 35s tests/browser/login-streak-8-14.mjs :: PASS (296 checks)
0 49s tests/browser/low-end-perf-mode.mjs :: PASS (320 assertions)
0 72s tests/browser/endcard-spoken-summary.mjs :: PASS J end-card spoken summary browser checks passed: 508
0 49s tests/browser/share-card-challenge-hook.mjs :: PASS (312 assertions)
0 22s tests/browser/help-page.mjs :: PASS (541 assertions)
0 22s tests/browser/local-error-log.mjs :: PASS (343 checks)
0 54s tests/browser/one-thumb-layout.mjs :: PASS (238 checks)
0 9s tests/browser/juice-pass.mjs :: PASS (25 assertions)
0 35s tests/browser/level-mastery-display.mjs :: PASS (500 assertions)
0 38s tests/browser/pause-restart.mjs :: PASS (788 checks)
0 23s tests/browser/phone-layout-blockers.mjs :: PASS (247 assertions)
0 70s tests/browser/voiceover-labels.mjs :: PASS I VoiceOver labels browser checks passed: 712
0 45s tests/browser/practice-halfway.mjs :: PASS (570 assertions)
0 38s tests/browser/practice-review.mjs :: PASS (377 assertions)
0 23s tests/browser/quiet-hub.mjs :: PASS (80)
0 59s tests/browser/pwa-offline.mjs :: PASS (43 checks)
0 32s tests/browser/recent-rooms.mjs :: PASS (293 assertions)
0 33s tests/browser/season-archive.mjs :: PASS (256 assertions)
0 27s tests/browser/quiet-hub-weekly-recap.mjs :: PASS (658)
0 15s tests/browser/hazard-shape-markers.mjs :: PASS
0 71s tests/browser/season-mission-chain.mjs :: PASS (537 checks)
0 65s tests/browser/share-image-formats.mjs :: PASS (162 checks, 0 failed)
0 85s tests/browser/home-continue.mjs :: PASS (652 checks)
0 30s tests/browser/season-rollover.mjs :: PASS (260 assertions)
0 80s tests/browser/share-result-card.mjs :: PASS (251 checks, 0 failed)
0 57s tests/browser/sound-sliders.mjs :: PASS (402 assertions)
0 2s tests/browser/support-page.mjs :: PASS (370 assertions)
0 18s tests/browser/skin-favorites.mjs :: PASS (147 assertions)
0 18s tests/browser/weekly-goal.mjs :: PASS (410 assertions)
0 6s tests/browser/quick-station-locale.mjs :: PASS (13 assertions)
0 20s tests/browser/zh-release-fixes.mjs :: PASS (186 assertions)
0 43s tests/browser/sparks-bundles.mjs :: PASS (231 checks)
0 17s tests/browser/weekly-mission-chain.mjs :: PASS (866 assertions)
0 142s tests/browser/last-20-runs.mjs :: PASS (7772 checks)
```

## 3. Release build with `VITE_DEV_TOOLS=0`

Command: `VITE_DEV_TOOLS=0 npm run build` → exit 0.
Output: `dist/index.html`, `dist/assets/index-BQ8Y3fUL.css`, `dist/assets/index-emH7rmkt.js`, `dist/assets/web-9riW0R-H.js`, PWA files and all HTML pages. No `.map` files (0) and no `console.log` matches in `dist/assets` (0).

DEV panel / cheat path grep on the release build (`grep -RIlF` over `dist`):

```text
__neonDodge       files=0
dev-panel         files=0
dev-cheat         files=0
UNLOCKALL         files=0
ALLSKINS          files=0
STARS25           files=0
RESETPROGRESS     files=0
SPARKS<number>    files=0
SPARKS5000        files=0
CHEAT_DEFS        files=0
Enter code        files=0
DEV panel         files=0
CHEAT CODE        files=0
```

Placeholder grep on the release build:

```text
{{CONTACT_EMAIL}} files=3
  dist/privacy.html:339:    <!-- LEGAL_TOKEN_UNFILLED: {{CONTACT_EMAIL}} -->
  dist/terms.html:389:    <!-- LEGAL_TOKEN_UNFILLED: {{CONTACT_EMAIL}} -->
  dist/support.html:207:    <!-- LEGAL_TOKEN_UNFILLED: {{CONTACT_EMAIL}} -->
{{GOVERNING_LAW}} files=3
  dist/privacy.html:338:      <!-- LEGAL_TOKEN_UNFILLED: {{GOVERNING_LAW}} -->
  dist/terms.html:388:      <!-- LEGAL_TOKEN_UNFILLED: {{GOVERNING_LAW}} -->
  dist/support.html:206:      <!-- LEGAL_TOKEN_UNFILLED: {{GOVERNING_LAW}} -->
[support email] files=0
```

After `npm run release:check` rebuilt with `build:app` (`VITE_DEV_TOOLS=0 vite build --mode capacitor`), the same DEV/cheat token grep on the final `dist` also returned `files=0` for every token above.

## 4. `npm run release:check`

Exit code: **1**

```text
$ npm run release:check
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
✓ 169 modules transformed.
rendering chunks...
computing gzip size...
dist/.vite/manifest.json            0.52 kB │ gzip:   0.24 kB
dist/index.html                   220.49 kB │ gzip:  39.72 kB
dist/assets/index-BQ8Y3fUL.css    529.30 kB │ gzip:  79.10 kB
dist/assets/web-KeBTxEEU.js         0.90 kB │ gzip:   0.46 kB
dist/assets/index-BQVBQSqk.js   1,618.74 kB │ gzip: 444.14 kB

(!) Some chunks are larger than 500 kB after minification. Consider:
- Using dynamic import() to code-split the application
- Use build.rollupOptions.output.manualChunks to improve chunking: https://rollupjs.org/configuration-options/#output-manualchunks
- Adjust chunk size limit for this warning via build.chunkSizeWarningLimit.
✓ built in 3.29s
RELEASE STRING CHECK FAILED: 6 forbidden string match(es) in dist:
  - dist/privacy.html: {{CONTACT_EMAIL}} (unfilled placeholder)
  - dist/privacy.html: {{GOVERNING_LAW}} (unfilled placeholder)
  - dist/support.html: {{CONTACT_EMAIL}} (unfilled placeholder)
  - dist/support.html: {{GOVERNING_LAW}} (unfilled placeholder)
  - dist/terms.html: {{CONTACT_EMAIL}} (unfilled placeholder)
  - dist/terms.html: {{GOVERNING_LAW}} (unfilled placeholder)
  Fill CONTACT_EMAIL and GOVERNING_LAW in legal-tokens.json, and remove any [support email] text, then rerun.
```

Remaining failures are exactly the 6 expected legal placeholder matches (3 pages × 2 placeholders). No other release-check failures.

## 5. Fast-forward proof (`origin/main` `9b2e0b7` → `feature/release-merge` `4b39eed`)

```text
$ git merge-base --is-ancestor 9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516 4b39eed2408400657fad40923bdcabb95024392c
origin/main is an ancestor of feature/release-merge (exit 0)

$ git merge-base 9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516 4b39eed2408400657fad40923bdcabb95024392c
9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516

$ git rev-list --left-right --count 9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516...4b39eed2408400657fad40923bdcabb95024392c
0	275

$ git merge-tree --write-tree 9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516 4b39eed2408400657fad40923bdcabb95024392c
d3265576c699fc85378b0592deff3e83d25d0ca8

$ git rev-parse 4b39eed2408400657fad40923bdcabb95024392c^{tree}
d3265576c699fc85378b0592deff3e83d25d0ca8
```

Result: `origin/main` is an ancestor of `feature/release-merge`; the branch is 0 commits behind and 275 commits ahead. The merge tree equals the feature tree (`d3265576...`) with exit 0, so there are no conflicts and no divergence. `feature/release-merge` can fast-forward `main`.

## 6. RIGBY needs

1. Fill `CONTACT_EMAIL` and `GOVERNING_LAW` in `legal-tokens.json` (both are empty), confirm no `[support email]` text remains, then rerun `npm run release:check` until it passes.
2. Resolve or explicitly waive the `tests/browser/backup-reminder.mjs` failure at `1024-zh` with `FONTCONFIG_FILE=/tmp/neon-fonts-cjk.conf`: the title reports `scrollHeight 26` in `clientHeight 24` (`FAIL: 1024-zh: title is not clipped (26/24)`), 410/411 checks pass. It passes 411/411 when `FONTCONFIG_FILE` is unset.
3. Refresh `store/screenshots/` before App Store submission if the earlier screenshot refresh is still outstanding.

**NO-GO** — release:check fails on 6 expected legal placeholders, and the full browser suite with the required `FONTCONFIG_FILE` fails 1 of 56 scripts (`backup-reminder.mjs` at 1024-zh).
