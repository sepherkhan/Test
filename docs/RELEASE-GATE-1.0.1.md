# Release Gate 1.0.1

- Head commit: `9c1f51f1e071f9178bb1a02e60991afb84814758`
- Branch: `feature/release-merge`
- Date: 2026-12-20
- Result: build, typecheck, unit tests, vitest, browser audit, boot guard, store screenshot check and the new Settings accessibility check pass. `release:check` exits 1 only because of the 6 allowed legal placeholders. The full browser suite has 4 failing scripts: `text-scale.mjs` (9 failures), `campaign-hud-overlap.mjs`, `board-phone.mjs` and `backup-reminder.mjs`. `juice-pass.mjs` failed once in the parallel run and passed on a standalone rerun. Details are below.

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
- `fix/text-scale-browser` (`2ed042c`, merge `e02a9a5`): score HUD, campaign strip and pause stats at large text; the text-scale browser test now exits 1 with a clear message when the CJK font directory is missing and adds 320/360/390 narrow phone checks; `tests/browser/phone-layout-blockers.mjs` accepts `TEXT_SCALE=150`.
- `fix/save-backup-e2e` (`6ebc07a`, merge `a2493cd`): a confirmed backup restore clears the old unreadable-save failure flags so saves are live and writable again, plus the save backup and restore browser end-to-end check `tests/browser/save-backup-e2e.mjs`.
- `fix/stale-docs` (`739a2f3`, merge `b9b9a7d`): docs only. Brings the release and clean-room docs to the current release head, fixes the release-day screenshot steps, and refreshes the upload SHA-256 table. One conflict in this document was resolved by keeping the current head line.
- `fix/settings-a11y-test` (`1231c5d`, merge `2d1a7a5`, follow-up `9c1f51f`): adds `tests/browser/settings-a11y.mjs`, a Settings accessibility check for 320x568 and 375x667 in Chinese with Large text. The original branch failed on a missing in-game Reduce Motion control. No control was added: RIGBY has not approved one, and the shipped Help text says Reduce Motion follows the device setting. The follow-up commit changed that one check to assert the Settings screen shows the device Reduce Motion note (`#settings-rm-note`) when the device setting is on, and hides it when the device setting is off. The rest of the new check is unchanged.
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
| Settings accessibility browser check | `node tests/browser/settings-a11y.mjs` | Pass. 188 checks, 0 failures. `SETTINGS A11Y PASSED: 188 checks, 0 failed`. |
| Full browser suite | all 60 scripts in `tests/browser/*.mjs`, with `FONTCONFIG_FILE=/tmp/neon-fonts-cjk.conf` | Fail. 55 passed, 5 failed in the parallel run: `text-scale.mjs`, `campaign-hud-overlap.mjs`, `board-phone.mjs`, `backup-reminder.mjs` and `juice-pass.mjs`. `juice-pass.mjs` passed on a standalone rerun, so 4 scripts stay failing. |
| Release string check | `npm run release:check` | Exit 1. Only the 6 allowed legal placeholders. |

QA gate browser checks total: 61 checks, 0 failures (browser audit plus boot guard).

The save backup and restore browser check (`tests/browser/save-backup-e2e.mjs`) was added on `fix/save-backup-e2e`. It plays Campaign level 1, exports the Settings backup code, checks `neonDodge.save.backup` and `neonDodge.campaign.backup`, breaks the live save keys, restores through Settings, and checks the same level and SPARKS with no crash screen. It also checks the unreadable-save fallback keeps the bad text in `neonDodge.save.unreadable`, both with a good backup and with no backup.

The Settings accessibility check (`tests/browser/settings-a11y.mjs`) was added on `fix/settings-a11y-test`. It opens Settings from Home at 320x568 and 375x667, in Chinese with Large text. It checks each present control (Calm Play, text size group and buttons, higher contrast, backup, restore, close) for reachability, DOM label, screen-reader role and state, 44x44 px box, hit test, clipping and sideways scroll. It toggles Calm Play on and off and checks focus, saved value and reload. For Reduce Motion it checks the device-setting note: with the emulated device Reduce Motion setting on, `#settings-rm-note` is visible and reads `已开启“减少动态效果”，淡入淡出已关闭。`; with the setting off, the note is hidden. No in-game Reduce Motion control was added.

## Browser suite

Command: every script in `tests/browser/*.mjs` with `FONTCONFIG_FILE=/tmp/neon-fonts-cjk.conf` and `LD_LIBRARY_PATH=/tmp/neon-libs/usr/lib/x86_64-linux-gnu`, run after `VITE_DEV_TOOLS=1 npm run build` (required by tests that serve `dist/` or use the debug handle). Result: 60 scripts, 55 exit 0, 5 exit 1 in the parallel run. `juice-pass.mjs` passed on a standalone rerun: `JUICE PASS BROWSER TEST (343 px): PASS (25 assertions)`. The other 4 failures repeat on a standalone rerun on the same head.

### Failing scripts on `9c1f51f`

| Script | Result | Exact failure |
| --- | --- | --- |
| `tests/browser/text-scale.mjs` | Exit 1. `TEXT SCALE LAYOUT TEST: FAIL (9)` (60 screen audits, 8508 element checks, 1494 control checks, 3858 text checks, 271 meta assertions, 12 narrow HUD/pause/campaign scopes) | 9 failures, listed below. |
| `tests/browser/campaign-hud-overlap.mjs` | Exit 1 | `375x667 en 115%: 15 px gap at supported Large text (gap 65.00 px)`. Introduced by the `fix/text-scale-browser` merge: the new flow layout places the strip 15 px under the whole HUD bar rather than under the score box, and the test measured the gap from the score box. The test passes on `5135f05` (76 assertions). |
| `tests/browser/board-phone.mjs` | Exit 1 | `343x640: 24+ char name is present and ellipsizes`. Same failure on `5135f05` (not caused by a merge). |
| `tests/browser/backup-reminder.mjs` | Exit 1. 606/607 checks passed | `FAIL: 343x596-en-200: card stays inside the viewport height (235.1..615.5 / 596)`. Same failure on `5135f05` (not caused by a merge). |
| `tests/browser/juice-pass.mjs` | Exit 1 in the parallel run (4 s). Passed on standalone rerun (25 assertions). | `AssertionError [ERR_ASSERTION]: 343px: clear confetti event logged`. The standalone rerun passed on the same head, so this is a load flake, not a layout failure. |

`text-scale.mjs` failures on `9c1f51f` (Simplified Chinese; menu checks at 150%, narrow-phone checks at 100%):

```text
FAIL se 150%
  - [screen-menu] clips-x: div.menu "街机生存 NEON 闪避 闪避。生存。再来一次。 最佳 12,345 火" scrollWidth 368 > clientWidth 355
  - [screen-menu] overflows-parent-x: div.best-chip "最佳 12,345" child -3.2-138.8 vs parent 10.0-365.0 (div.menu-chips "最佳 12,345 火花 5,020")
  - [screen-menu] overflows-parent-x: div.coin-chip "火花 5,020" child 144.8-378.2 vs parent 10.0-365.0 (div.menu-chips "最佳 12,345 火花 5,020")
FAIL 15 150%
  - [screen-menu] clips-x: div.menu "街机生存 NEON 闪避 闪避。生存。再来一次。 最佳 12,345 火" scrollWidth 377 > clientWidth 373
  - [screen-menu] overflows-parent-x: div.best-chip "最佳 12,345" child 5.8-147.8 vs parent 10.0-383.0 (div.menu-chips "最佳 12,345 火花 5,020")
  - [screen-menu] overflows-parent-x: div.coin-chip "火花 5,020" child 153.8-387.2 vs parent 10.0-383.0 (div.menu-chips "最佳 12,345 火花 5,020")
FAIL 320 100% en narrow HUD, pause and campaign strip
  - [pause] clips-x: button#btn-sound-pause.btn.btn--text.pause-sound "SOUND: OFF" scrollWidth 71 > clientWidth 69
  - [pause] ellipsis: button#btn-sound-pause.btn.btn--text.pause-sound "SOUND: OFF" scrollWidth 71 > clientWidth 69
FAIL 360 100% en narrow HUD, pause and campaign strip
  - [play] overlap:  .hud__score overlaps .hud__timer by 8.2 x 44.0 px
```

The 6 `screen-menu` chip failures at 150% are the same ones reported on `595485c`; the pause-stat clipping at 150% is fixed on this head. The 320 and 360 narrow-phone failures are new checks added by `fix/text-scale-browser` (8271648); they fail at 100% text and pass at 150%. On this run the 360 100% failure was the English scope (8.2 x 44.0 px overlap); the run on `a2493cd` failed the Chinese scope by 12.2 x 44.0 px. It is the same check: `.hud__score` overlaps `.hud__timer`. All 6 `screen-menu` checks and the `screen-pause` stat checks pass at 100% and 125%.

### Passing scripts (55)

`a11y-fixes.mjs`, `background-themes.mjs`, `backup-restore-preview.mjs`, `boss-chain-practice.mjs`, `calm-tour.mjs`, `collection-filter-search.mjs`, `collection-wishlist.mjs`, `crate-milestones.mjs`, `custom-drag-tuning.mjs`, `daily-challenge-run.mjs`, `daily-reminder-inapp.mjs`, `display-options.mjs`, `duel-copy-code.mjs`, `duel-rematch.mjs`, `endcard-spoken-summary.mjs`, `first-run-refresh.mjs`, `gameover-name-submit.mjs`, `hazard-shape-markers.mjs`, `help-page.mjs`, `home-continue.mjs`, `ios-haptics.mjs`, `last-20-runs.mjs`, `level-mastery-display.mjs`, `local-error-log.mjs`, `local-stats.mjs`, `login-streak-8-14.mjs`, `low-end-perf-mode.mjs`, `one-thumb-layout.mjs`, `pause-restart.mjs`, `phone-layout-blockers.mjs`, `practice-halfway.mjs`, `practice-review.mjs`, `pwa-offline.mjs`, `quick-station-locale.mjs`, `quiet-hub-weekly-recap.mjs`, `quiet-hub.mjs`, `recent-rooms.mjs`, `rematch-polish.mjs`, `save-backup-e2e.mjs`, `season-archive.mjs`, `season-mission-chain.mjs`, `season-rollover.mjs`, `settings-a11y.mjs`, `share-card-challenge-hook.mjs`, `share-image-formats.mjs`, `share-result-card.mjs`, `skin-favorites.mjs`, `sound-sliders.mjs`, `sparks-bundles.mjs`, `support-page.mjs`, `support-route.mjs`, `voiceover-labels.mjs`, `weekly-goal.mjs`, `weekly-mission-chain.mjs`, `zh-release-fixes.mjs`.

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
dist/assets/chunk-07-BuHt0M1X.css  536.40 kB │ gzip: 80.18 kB
dist/assets/chunk-06-DgdlvNGL.js   199.11 kB │ gzip: 48.83 kB
dist/assets/chunk-01-DC_Do3jD.js   205.07 kB │ gzip: 52.12 kB
dist/assets/chunk-05-DYPLW3gl.js   216.14 kB │ gzip: 59.69 kB
dist/assets/chunk-03-ChInl6wx.js   222.55 kB │ gzip: 70.80 kB
dist/assets/chunk-02-CJJPVbi2.js   250.56 kB │ gzip: 74.10 kB
dist/assets/chunk-07--a4lmx-5.js   256.09 kB │ gzip: 59.52 kB
dist/assets/chunk-04-DERJDKDq.js   295.10 kB │ gzip: 91.01 kB
✓ built in 4.32s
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
