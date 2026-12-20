# Release Gate 1.0.1

- Head commit: `5135f053ed4f3948054f2756b8c9927e1d8f7286`
- Branch: `feature/release-merge`
- Date: 2026-12-20
- Result: all checks pass. `release:check` exits 1 only because of the 6 allowed legal placeholders.

## Included work

- `fix/smoke-e2e` (`af6f493`, merge `c2a948f`): whole-game browser smoke test, Duel legend rows grow with scaled text, side padding on the crate odds panel, and hiding visual cues on state change.
- `fix/text-scale-tests` (`bee0ece`, merge `041a7cb`): large-text overlay layout fixes and text-scale browser test.
- `fix/overlap-and-stale-checks` (`58fb56b`, merge `f41f00b`): campaign strip below the HUD at every text size, focus-loss check updated to auto-resume, loot cue clear of the Share button at 320 px, and a new campaign HUD overlap browser test.
- `fix/store-shots-final` (`0aef47b`, merge `595485c`): 20 release PNGs under `store/screenshots-final/`, screenshot upload doc `docs/store-screenshots-upload-1.0.1.md`, and capture script updates.
- `fix/ios-safari-pass` (`1bb346e`): safe area, viewport, audio interruption, touch, resize, text fit, PWA.
- `fix/store-shots-v2` (`e0eebee`): capture script slot 6 padding fix and docs only.
- `fix/save-integrity` (`4db5da3`): save validation, last-good backup with read-back, version 4 saves kept and writes blocked.
- `fix/leaderboard-tests` (`7c54b4b`): hidden names are filtered from remote leaderboard responses, and a failed refresh keeps the last good list on screen. 19 new tests.
- `fix/pwa-update-tests` (`2dc11c4`, rebased onto the current release head): the update prompt and reload wait for a safe point. They do not interrupt a run, the SAVE/SKIP name choice, or a score post. Tests cover reload during a run, reload while a score posts, and an old cached chunk with no white screen.
- `fix/store-shots-guard` (`55e3213`, merge `5135f05`): store screenshot guard `scripts/check-store-shots.mjs` with `npm run store:shots:check`, a Node test `tests/store-shots-check.test.mjs`, and a "Check before upload" note in `docs/store-screenshots-upload-1.0.1.md`.
- One test-only timeout change: the heavy `season-mission-chain` real-game test now has a 15s timeout instead of the 5s default. No assertion changed.
- One test run on the PWA merge hit the 5s default timeout in `tests/last-20-runs.test.ts` under full load. The same file passed once in isolation with `NODE_OPTIONS=--max-old-space-size=4096`. No test file changed for this.

## Gate results

| Check | Command | Result |
| --- | --- | --- |
| Build | `npm run build` | Pass. No circular chunk warning. |
| Typecheck | `npm run typecheck` | Pass. |
| Unit tests | `npm run test:unit` | Pass. 392 tests, 392 passed, 0 failed. |
| Full vitest | `NODE_OPTIONS=--max-old-space-size=4096 npx vitest run --maxWorkers=4 --testTimeout=15000` | Pass. 109 files, 1258 tests, 1258 passed. |
| Browser audit EN + ZH | `node qa/en-only-audit.mjs` | Pass. 28 checks, 0 failures. 13 screens in each language, plus 2 page-error checks. |
| Boot guard browser check | `node qa/boot-guard-check.mjs` | Pass. 33 checks, 0 failures. |
| Store screenshot check | `npm run store:shots:check` | Pass. 20/20 PNGs present; phone 1320x2868 portrait, iPad 2048x2732 portrait; 20/20 SHA-256 values match `docs/store-screenshots-upload-1.0.1.md`; slot-01 to slot-10 complete and unique in both sets. |
| Save backup and restore browser check | `node tests/browser/save-backup-e2e.mjs` | Pass. 70 checks, 0 failures. |
| Release string check | `npm run release:check` | Exit 1. Only the 6 allowed legal placeholders. |

Browser checks total: 131 checks, 0 failures.

The save backup and restore browser check (`tests/browser/save-backup-e2e.mjs`) was added on `fix/save-backup-e2e`. It plays Campaign level 1, exports the Settings backup code, checks `neonDodge.save.backup` and `neonDodge.campaign.backup`, breaks the live save keys, restores through Settings, and checks the same level and SPARKS with no crash screen. It also checks the unreadable-save fallback keeps the bad text in `neonDodge.save.unreadable`, both with a good backup and with no backup.

## Extra browser tests

Checked on head `595485c` for the merged UI branches. They were not re-run on `5135f05`, because `fix/store-shots-guard` only adds a screenshot check script, its Node test, and docs:

| Check | Command | Result |
| --- | --- | --- |
| Campaign HUD overlap | `node tests/browser/campaign-hud-overlap.mjs` | Pass. 76 assertions. |
| Accessibility fixes | `node tests/browser/a11y-fixes.mjs` | Pass. 432 passed. |
| Phone layout blockers | `node tests/browser/phone-layout-blockers.mjs` | Pass. 256 assertions. |
| Text scale layout (known red) | `node tests/browser/text-scale.mjs` | Fail. 12 checks at 150%: screen-menu chip clipping and screen-pause stat clipping (`div.stat 288 > 278`, `b#pause-best` clipped) on 375x667 and 393x852. This is the known failure owned by another branch and not fixed here. |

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
dist/assets/chunk-07-BhctHhwo.css  535.22 kB │ gzip: 79.96 kB
dist/assets/chunk-06-BtHsTLxA.js   199.11 kB │ gzip: 48.83 kB
dist/assets/chunk-01-DC_Do3jD.js   205.07 kB │ gzip: 52.12 kB
dist/assets/chunk-05-CvBdsfOq.js   216.14 kB │ gzip: 59.69 kB
dist/assets/chunk-03-Djr-MdqK.js   222.55 kB │ gzip: 70.80 kB
dist/assets/chunk-02-jxVpcAS6.js   249.94 kB │ gzip: 73.97 kB
dist/assets/chunk-07-C4-76ZK4.js   256.09 kB │ gzip: 59.52 kB
dist/assets/chunk-04-DMGmN0UI.js   294.49 kB │ gzip: 90.86 kB
✓ built in 2.56s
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

- iOS Safari real-device pass: safe areas in portrait and landscape, viewport height during address bar changes, audio recovery after interruptions, touch input, Chinese button text wrapping, and the home screen web app manifest.
- iOS Safari below 27.3 with a cached failed dynamic import, and recovery by page reload (Apple bug 182908208). The browser audit ran in Chromium.
- Installed iOS PWA in standalone mode: offline boot, service worker update, boot guard one-time reload, and recovery after real network loss.
- Real iOS Reduce Motion behavior and timing for the calm paths: crate reveal, level up, boss intro and death, hit flashes, game over, achievement toast, shop press, crate picker press, duel countdown, level-select cards, and splash.
- Real save durability on iPhone Safari and installed PWA: save write, relaunch, last-good backup recovery after a bad or half-written save, and version 4 saves kept with writes blocked.
- iOS app shell behavior on a physical device or TestFlight build: portrait lock, status bar, safe areas, haptics, audio, and legal links.
- Final App Store screenshots on target devices and the App Store Connect upload checks.
