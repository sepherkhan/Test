# Release Gate 1.0.1

- Head commit: `8f7ee236018e5eba70698e2f45730daea5b3ed6b`
- Branch: `fix/pwa-offline-flake` (from `feature/release-merge` at `c54f97c`)
- Date: 2026-12-20
- Result: the full gate passes twice on the same head. All 60 browser scripts exit 0 in both parallel runs, including `pwa-offline.mjs`. `release:check` exits 1 only because of the 6 allowed legal placeholders. Details are below.

## Changes on this head

- `fix/ios-safari-pass` was at `1bb346e` on the remote before this job (the job brief named `36f0ba7`, which is an older base commit on that branch). All of its commits (`6168c44` to `1bb346e`: safe areas, dynamic viewport height, audio recovery, touch input, pause and resume on rotation and app switches, Chinese button wrapping, home screen web app manifest) are already in `feature/release-merge` at `c54f97c`. A rebase onto `c54f97c` has no commits to replay and no conflicts. The branch was fast-forwarded from `1bb346e` to `e056387`, which is `c54f97c` plus the offline PWA fix (`8f7ee23`) and this gate record.
- `tests/browser/pwa-offline.mjs`:
  - Root cause of the hidden button failure: on a clear card the LEVELS button is hidden. A first clear of level 1 shows only NEXT LEVEL (`#btn-clear-next`), and a later clear with a next level shows only the run-end NEXT LEVEL button. The idle offline campaign run sometimes clears, so the test clicked a hidden `#btn-clear-levels` and timed out. On a fail card the LEVELS button (`#btn-fail-levels`) is visible.
  - Fix: wait for `#screen-clear.show, #screen-fail.show` to be visible. On fail, wait for `#btn-fail-levels` to be visible and click it. On clear, press Escape, which closes the clear card to the level select through the game key handler for both a first clear and a repeat clear.
  - Second flake seen in a parallel run: the offline Infinite run did not reach `gameover` within the fixed 45 s wait. The game clamps each frame delta to 0.05 s, so a heavy parallel run lowers game time; the Infinite run measured 20 to 25 s at moderate load. The run wait now polls the app state for up to 90 s, and presses Escape if a lost window focus auto-paused the run.
  - Direct proof on the dev server with the `?debug` handle covered three paths: first clear of level 1 (LEVELS hidden, Escape goes to levels, then Home), repeat clear of level 2 (run-end card shows only NEXT LEVEL, Escape goes to levels, then Home), and fail (LEVELS visible and enabled, click goes to levels, then Home). All three paths passed.
- The offline fix and this document update are on `fix/pwa-offline-flake`, and `fix/ios-safari-pass` was fast-forwarded to the same head `e056387`. `feature/release-merge` stays at `c54f97c` and was not changed or pushed by this job. `main` stays at `9b2e0b7`.

## Included work

- `fix/smoke-e2e` (`af6f493`, merge `c2a948f`): whole-game browser smoke test, Duel legend rows grow with scaled text, side padding on the crate odds panel, and hiding visual cues on state change.
- `fix/text-scale-tests` (`bee0ece`, merge `041a7cb`): large-text overlay layout fixes and text-scale browser test.
- `fix/overlap-and-stale-checks` (`58fb56b`, merge `f41f00b`): campaign strip below the HUD at every text size, focus-loss check updated to auto-resume, loot cue clear of the Share button at 320 px, and a new campaign HUD overlap browser test.
- `fix/store-shots-final` (`0aef47b`, merge `595485c`): 20 release PNGs under `store/screenshots-final/`, screenshot upload doc `docs/store-screenshots-upload-1.0.1.md`, and capture script updates.
- `fix/ios-safari-pass` (`1bb346e`, in `feature/release-merge` at `c54f97c`): safe area, viewport, audio interruption, touch, resize, text fit, PWA.
- `fix/store-shots-v2` (`e0eebee`): capture script slot 6 padding fix and docs only.
- `fix/save-integrity` (`4db5da3`): save validation, last-good backup with read-back, version 4 saves kept and writes blocked.
- `fix/leaderboard-tests` (`7c54b4b`): hidden names are filtered from remote leaderboard responses, and a failed refresh keeps the last good list on screen. 19 new tests.
- `fix/pwa-update-tests` (`2dc11c4`, rebased onto the current release head): the update prompt and reload wait for a safe point. They do not interrupt a run, the SAVE/SKIP name choice, or a score post. Tests cover reload during a run, reload while a score posts, and an old cached chunk with no white screen.
- `fix/store-shots-guard` (`55e3213`, merge `5135f05`): store screenshot guard `scripts/check-store-shots.mjs` with `npm run store:shots:check`, a Node test `tests/store-shots-check.test.mjs`, and a "Check before upload" note in `docs/store-screenshots-upload-1.0.1.md`.
- `fix/text-scale-browser` (`2ed042c`, merge `e02a9a5`): score HUD, campaign strip and pause stats at large text; the text-scale browser test now exits 1 with a clear message when the CJK font directory is missing and adds 320/360/390 narrow phone checks; `tests/browser/phone-layout-blockers.mjs` accepts `TEXT_SCALE=150`.
- `fix/save-backup-e2e` (`6ebc07a`, merge `a2493cd`): a confirmed backup restore clears the old unreadable-save failure flags so saves are live and writable again, plus the save backup and restore browser end-to-end check `tests/browser/save-backup-e2e.mjs`.
- `fix/stale-docs` (`739a2f3`, merge `b9b9a7d`): docs only. Brings the release and clean-room docs to the current release head, fixes the release-day screenshot steps, and refreshes the upload SHA-256 table. One conflict in this document was resolved by keeping the current head line.
- `fix/settings-a11y-test` (`1231c5d`, merge `2d1a7a5`, follow-up `9c1f51f`): adds `tests/browser/settings-a11y.mjs`, a Settings accessibility check for 320x568 and 375x667 in Chinese with Large text. The original branch failed on a missing in-game Reduce Motion control. No control was added: RIGBY has not approved one, and the shipped Help text says Reduce Motion follows the device setting. The follow-up commit changed that one check to assert the Settings screen shows the device Reduce Motion note (`#settings-rm-note`) when the device setting is on, and hides it when the device setting is off. The rest of the new check is unchanged.
- `fix/store-shots-text-scale` (`99ff5eb`, doc `28feea3`, merge `2c4df2e`): fixes the 4 failing store screenshot layout checks. Home menu chips wrap at 150% text; the HUD timer wraps below the score at 389 px and below; the pause utility row gap is 4 px so `SOUND: OFF` fits at 320 px. The `board-phone.mjs` check now asserts that long names wrap without clipping, the `backup-reminder.mjs` check scrolls the reminder into view before it measures the card, and the `campaign-hud-overlap.mjs` check measures the 15 px gap under the HUD bar. Details are in `docs/store-screenshots-upload-1.0.1.md`. The 20 PNGs did not change.
- `fix/pwa-offline-flake` (`8f7ee23`, doc commit follows): hardens `tests/browser/pwa-offline.mjs` as described above.
- One test-only timeout change: the heavy `season-mission-chain` real-game test now has a 15s timeout instead of the 5s default. No assertion changed.
- One test run on the PWA merge hit the 5s default timeout in `tests/last-20-runs.test.ts` under full load. The same file passed once in isolation with `NODE_OPTIONS=--max-old-space-size=4096`. No test file changed for this.

## Gate results

Both runs used the same head `8f7ee23` and the same commands. Run A and Run B are two complete gate runs, each with its own full browser suite.

| Check | Command | Run A | Run B |
| --- | --- | --- | --- |
| Build | `npm run build` and `VITE_DEV_TOOLS=1 npm run build` | Pass. No circular chunk warning. | Pass. No circular chunk warning. |
| Typecheck | `npm run typecheck` | Pass. | Pass. |
| Unit tests | `npm run test:unit` | Pass. 392 tests, 392 passed, 0 failed. | Pass. 392 tests, 392 passed, 0 failed. |
| Full vitest | `NODE_OPTIONS=--max-old-space-size=4096 npx vitest run --maxWorkers=4 --testTimeout=15000` | Pass. 109 files, 1258 tests, 1258 passed. | Pass. 109 files, 1258 tests, 1258 passed. |
| Browser audit EN + ZH | `node qa/en-only-audit.mjs` | Pass. 28 checks, 0 failures. | Pass. 28 checks, 0 failures. |
| Boot guard browser check | `node qa/boot-guard-check.mjs` | Pass. 33 checks, 0 failures. | Pass. 33 checks, 0 failures. |
| Store screenshot check | `npm run store:shots:check` | Pass. 20/20 PNGs present; phone 1320x2868 portrait, iPad 2048x2732 portrait; 20/20 SHA-256 values match `docs/store-screenshots-upload-1.0.1.md`; slot-01 to slot-10 complete and unique in both sets. | Pass. Same 20/20 result. |
| Full browser suite | all 60 scripts in `tests/browser/*.mjs`, with `FONTCONFIG_FILE=/tmp/neon-fonts-cjk.conf` | Pass. 60 scripts, 60 exit 0. `pwa-offline.mjs`: exit 0, 53 s, 51 checks in the parallel run. | Pass. 60 scripts, 60 exit 0. `pwa-offline.mjs`: exit 0, 46 s, 51 checks in the parallel run. |
| Release string check | `npm run release:check` | Exit 1. Only the 6 allowed legal placeholders. | Exit 1. Only the 6 allowed legal placeholders. |

QA gate browser checks total: 61 checks, 0 failures (browser audit plus boot guard).

The save backup and restore browser check (`tests/browser/save-backup-e2e.mjs`) was added on `fix/save-backup-e2e`. It plays Campaign level 1, exports the Settings backup code, checks `neonDodge.save.backup` and `neonDodge.campaign.backup`, breaks the live save keys, restores through Settings, and checks the same level and SPARKS with no crash screen. It also checks the unreadable-save fallback keeps the bad text in `neonDodge.save.unreadable`, both with a good backup and with no backup.

The Settings accessibility check (`tests/browser/settings-a11y.mjs`) was added on `fix/settings-a11y-test`. It opens Settings from Home at 320x568 and 375x667, in Chinese with Large text. It checks each present control (Calm Play, text size group and buttons, higher contrast, backup, restore, close) for reachability, DOM label, screen-reader role and state, 44x44 px box, hit test, clipping and sideways scroll. It toggles Calm Play on and off and checks focus, saved value and reload. For Reduce Motion it checks the device-setting note: with the emulated device Reduce Motion setting on, `#settings-rm-note` is visible and reads `已开启“减少动态效果”，淡入淡出已关闭。`; with the setting off, the note is hidden. No in-game Reduce Motion control was added.

## Browser suite

Command: every script in `tests/browser/*.mjs` with `FONTCONFIG_FILE=/tmp/neon-fonts-cjk.conf` and `LD_LIBRARY_PATH=/tmp/neon-libs/usr/lib/x86_64-linux-gnu`, run after `VITE_DEV_TOOLS=1 npm run build` (required by tests that serve `dist/` or use the debug handle). Result on `8f7ee23`, Run A: 60 scripts, 60 exit 0. Run B: 60 scripts, 60 exit 0. `pwa-offline.mjs` passed in the parallel run in both: Run A exit 0, 53 s; Run B exit 0, 46 s; `PWA offline browser check passed (51 checks).`

### Key script results on `8f7ee23` (both runs)

| Script | Result |
| --- | --- |
| `tests/browser/pwa-offline.mjs` | Pass in the parallel run, Run A (53 s) and Run B (46 s). `PWA offline browser check passed (51 checks)`. |
| `tests/browser/text-scale.mjs` | Pass. `TEXT SCALE LAYOUT TEST: PASS (60 screen audits, 8508 element checks, 1494 control checks, 3858 text checks, 271 meta assertions, 12 narrow HUD/pause/campaign scopes)`. |
| `tests/browser/campaign-hud-overlap.mjs` | Pass. `CAMPAIGN HUD OVERLAP BROWSER TEST: PASS (76 assertions)`. |
| `tests/browser/board-phone.mjs` | Pass. `BOARD PHONE BROWSER TEST: PASS (425 assertions)`. |
| `tests/browser/backup-reminder.mjs` | Pass. `Backup reminder browser check: 607/607 checks passed.` |
| `tests/browser/juice-pass.mjs` | Pass in both parallel runs. `JUICE PASS BROWSER TEST (343 px): PASS (25 assertions)`. |
| `tests/browser/settings-a11y.mjs` | Pass. `SETTINGS A11Y PASSED: 188 checks, 0 failed`. |
| `tests/browser/save-backup-e2e.mjs` | Pass. `SAVE BACKUP E2E PASSED: 70 checks, 0 failed`. |

### Passing scripts in the parallel run (60)

`a11y-fixes.mjs`, `background-themes.mjs`, `backup-reminder.mjs`, `backup-restore-preview.mjs`, `board-phone.mjs`, `boss-chain-practice.mjs`, `calm-tour.mjs`, `campaign-hud-overlap.mjs`, `collection-filter-search.mjs`, `collection-wishlist.mjs`, `crate-milestones.mjs`, `custom-drag-tuning.mjs`, `daily-challenge-run.mjs`, `daily-reminder-inapp.mjs`, `display-options.mjs`, `duel-copy-code.mjs`, `duel-rematch.mjs`, `endcard-spoken-summary.mjs`, `first-run-refresh.mjs`, `gameover-name-submit.mjs`, `hazard-shape-markers.mjs`, `help-page.mjs`, `home-continue.mjs`, `ios-haptics.mjs`, `juice-pass.mjs`, `last-20-runs.mjs`, `level-mastery-display.mjs`, `local-error-log.mjs`, `local-stats.mjs`, `login-streak-8-14.mjs`, `low-end-perf-mode.mjs`, `one-thumb-layout.mjs`, `pause-restart.mjs`, `phone-layout-blockers.mjs`, `practice-halfway.mjs`, `practice-review.mjs`, `pwa-offline.mjs`, `quick-station-locale.mjs`, `quiet-hub-weekly-recap.mjs`, `quiet-hub.mjs`, `recent-rooms.mjs`, `rematch-polish.mjs`, `save-backup-e2e.mjs`, `season-archive.mjs`, `season-mission-chain.mjs`, `season-rollover.mjs`, `settings-a11y.mjs`, `share-card-challenge-hook.mjs`, `share-image-formats.mjs`, `share-result-card.mjs`, `skin-favorites.mjs`, `sound-sliders.mjs`, `sparks-bundles.mjs`, `support-page.mjs`, `support-route.mjs`, `text-scale.mjs`, `voiceover-labels.mjs`, `weekly-goal.mjs`, `weekly-mission-chain.mjs`, `zh-release-fixes.mjs`.

### Earlier gate runs

- On `2c4df2e`: 59 of 60 scripts passed in the parallel run. `pwa-offline.mjs` exited 1 on a timed-out click of the hidden `#btn-clear-levels` and passed on a standalone rerun (51 checks). That failure is fixed on `8f7ee23`.
- On `9c1f51f`: 55 of 60 scripts passed in the parallel run. `juice-pass.mjs` passed on a standalone rerun. `text-scale.mjs` (9 failures), `campaign-hud-overlap.mjs`, `board-phone.mjs` and `backup-reminder.mjs` failed on a standalone rerun too. The `fix/store-shots-text-scale` merge (`2c4df2e`) fixed those 4 scripts and did not change any assertion to hide a layout fault; it changed only the stale wrap check in `board-phone.mjs`, added a scroll-into-view step in `backup-reminder.mjs`, and moved the gap reference in `campaign-hud-overlap.mjs` to the HUD bar. The layout fixes and causes are in `docs/store-screenshots-upload-1.0.1.md`.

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
dist/assets/chunk-07-C7Urk37n.css  536.40 kB │ gzip: 80.18 kB
dist/assets/chunk-06-CpbXhKz2.js   199.11 kB │ gzip: 48.83 kB
dist/assets/chunk-01-DC_Do3jD.js   205.07 kB │ gzip: 52.12 kB
dist/assets/chunk-05-BMoHXzwh.js   216.14 kB │ gzip: 59.69 kB
dist/assets/chunk-03-ChInl6wx.js   222.55 kB │ gzip: 70.80 kB
dist/assets/chunk-02-CJJPVbi2.js   250.56 kB │ gzip: 74.10 kB
dist/assets/chunk-07-B9CMPtIU.js   256.09 kB │ gzip: 59.52 kB
dist/assets/chunk-04-DERJDKDq.js   295.10 kB │ gzip: 91.01 kB
✓ built in 2.97s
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
- Real iOS Reduce Motion behavior and timing for the calm paths: crate reveal, level up, boss intro and death, hit flashes, game over, achievement toast, shop press, crate picker press, duel countdown, level-select cards, and splash. The Settings accessibility check ran in Chromium with an emulated device Reduce Motion setting, not on a real device.
- Real save durability on iPhone Safari and installed PWA: save write, relaunch, last-good backup recovery after a bad or half-written save, and version 4 saves kept with writes blocked.
- iOS app shell behavior on a physical device or TestFlight build: portrait lock, status bar, safe areas, haptics, audio, and legal links.
- Final App Store screenshots on target devices and the App Store Connect upload checks.
