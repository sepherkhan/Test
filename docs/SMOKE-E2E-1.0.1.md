# NEON DODGE 1.0.1 — whole-game browser smoke test

> Status: smoke report for `fix/smoke-e2e` at `68a3569` (based on `79a9f35`), merged into `feature/release-merge` in `c2a948f`. Current release head, test counts and gate results are in `docs/RELEASE-GATE-1.0.1.md` (unit tests 392, vitest 109 files / 1258 tests, browser checks 61). Follow-ups on later heads: the 150% campaign strip overlap was fixed in `f41f00b`; the two pre-existing browser failures listed below were fixed in `b1b81f1` and `58fb56b`.

Date: 20 December 2026
Branch: `fix/smoke-e2e`, from `origin/feature/release-merge` at `79a9f35`
Final code head: `68a3569` (three fixes below)
Result: **EN PASS**, **ZH PASS**, **ZH + Reduce Motion + 150% text PASS** (one 150% stress finding listed below)

## How it ran

- Built preview from `dist` after `npm run build`, opened in Chromium through Playwright.
- Phone viewport 440 x 956, touch on, dark color scheme. New browser profile for each pass, so no save, no tour flag and no news flag.
- Language set on first load (`nd.lang` = `en` or `zh`).
- API calls were answered by a local mock that returned HTTP 200, as in the existing browser checks. All API calls were logged. The leaderboard, quick match, run start and score endpoints were called as listed under each pass. No request failed. No score POST was made because this path does not submit a score.
- Third pass: `prefers-reduced-motion: reduce` was set in the browser, and text scale was set to 1.5 with `--text-scale: 1.5` on `<html>`. The settings screen only offers Small 0.92, Medium 1 and Large 1.15, so 150% is a stress value above the in-app maximum. The Settings step still tapped Medium then Large, and the app stored Large. The page uses 1.5 for the whole pass.
- Screenshots are outside the repo: `/tmp/neon-smoke-shots/<pass>/`. Each pass has 25 PNGs (75 total). Raw results: `/tmp/neon-smoke-shots/results.json`.

## Path and result per step per language

Common notes for every step in every pass: 0 console errors, 0 console warnings, 0 failed requests, 0 HTTP 4xx/5xx responses, 0 unhandled promise rejections. The table records the screen reached and the saved screenshots for that step.

### English (pass `en`)

Screenshot folder: `/tmp/neon-smoke-shots/en/`

| # | Screen reached | Console errors / warnings | Failed requests | Unhandled rejections | Screenshots |
|---|---|---|---|---|---|
| 1 | Launch → calm tour cards Move, Calm Play, One-thumb → What's new card (dismissed) → Home | 0 / 0 | 0 | 0 | step-1-launch.png, step-1-tour-1.png, step-1-tour-3.png, step-1-news.png, step-1-home.png |
| 2 | Run in Play (Campaign Level 1, First Light) → died at 4 s, score 400 → run-over card (`#screen-fail`, RUN OVER) → Levels → Home | 0 / 0 | 0 | 0 | step-2-run.png, step-2-gameover.png |
| 3 | Campaign levels → Level 1 intro → back to levels → Home | 0 / 0 | 0 | 0 | step-3-campaign.png, step-3-level1.png |
| 4 | Quick Match, "Finding a player / Loading…" → Cancel → Home | 0 / 0 | 0 | 0 | step-4-quick.png |
| 5 | Duel lobby: tapped code box, typed ABCD; boxes show A B C D, Join enabled, no error → back → Home | 0 / 0 | 0 | 0 | step-5-duel-lobby.png, step-5-duel-code.png |
| 6 | Crates picker → Crate odds (5 rows, sparks 0 before and 0 after) → close odds and shop → Home | 0 / 0 | 0 | 0 | step-6-picker.png, step-6-odds.png |
| 7 | Collection: 410 tiles, "Collected 1 of 410" → Common filter tapped, "Showing 197 of 410", 410 tiles still in grid → Home | 0 / 0 | 0 | 0 | step-7-collection.png, step-7-collection-filter.png |
| 8 | Leaderboard: THIS WEEK → TODAY; rows TESTPILOT 55 and RIVAL01 24; no loading, error or offline note → Home | 0 / 0 | 0 | 0 | step-8-board.png, step-8-board-today.png |
| 9 | Settings: Large text, higher contrast, Calm Play → close and reopen; Large selected, contrast On, Calm Play checked; stored `nd.set.textSize=l`, contrast true, calmPlay true; scale 1.15 → Home | 0 / 0 | 0 | 0 | step-9-settings.png, step-9-settings-changed.png, step-9-settings-reopen.png |
| 10 | Infinite run → Pause → Resume → Pause → Quit; quit landed on Campaign levels (`state=levels`), then closed them to Home | 0 / 0 | 0 | 0 | step-10-run.png, step-10-paused.png, step-10-resumed.png, step-10-quit.png |

API calls: step 2 `POST /api/runs/start` 200; step 4 `POST /api/quick/join` 200, `GET /api/quick/poll` 200, `POST /api/quick/cancel` 200 twice; step 8 `GET /api/scores` 200 twice; step 10 `POST /api/runs/start` 200. Step 5 made no request (no join or create was pressed).

### Simplified Chinese (pass `zh`)

Screenshot folder: `/tmp/neon-smoke-shots/zh/`

| # | Screen reached | Console errors / warnings | Failed requests | Unhandled rejections | Screenshots |
|---|---|---|---|---|---|
| 1 | Launch → calm tour cards 移动, 平静模式, 单手玩 → What's new card 更新内容 (dismissed) → Home | 0 / 0 | 0 | 0 | step-1-launch.png, step-1-tour-1.png, step-1-tour-3.png, step-1-news.png, step-1-home.png |
| 2 | Run in Play (关卡 1 · 霓虹初光) → died at 4 s, 得分 400 → run-over card (关卡 1, 得分 400 · 最佳 400) → Levels → Home | 0 / 0 | 0 | 0 | step-2-run.png, step-2-gameover.png |
| 3 | Campaign levels → Level 1 intro → back to levels → Home | 0 / 0 | 0 | 0 | step-3-campaign.png, step-3-level1.png |
| 4 | Quick Match 正在寻找对手 / 正在加载… → 取消 → Home | 0 / 0 | 0 | 0 | step-4-quick.png |
| 5 | Duel lobby 好友对战: tapped code box, typed ABCD; boxes show A B C D, 用代码加入 enabled, no error → back → Home | 0 / 0 | 0 | 0 | step-5-duel-lobby.png, step-5-duel-code.png |
| 6 | Crates picker 商店 → 宝箱概率 (5 rows, 火花 0 before and 0 after) → close odds and shop → Home | 0 / 0 | 0 | 0 | step-6-picker.png, step-6-odds.png |
| 7 | Collection 图鉴: 410 tiles, 已收集 1/410 → 普通 filter tapped, 显示 197 / 410, 410 tiles still in grid → Home | 0 / 0 | 0 | 0 | step-7-collection.png, step-7-collection-filter.png |
| 8 | Leaderboard 排行榜: 本周 → 今天; rows TESTPILOT 55 and RIVAL01 24; no loading, error or offline note → Home | 0 / 0 | 0 | 0 | step-8-board.png, step-8-board-today.png |
| 9 | Settings: Large text, higher contrast, Calm Play → close and reopen; Large selected, contrast 开, Calm Play checked; stored `nd.set.textSize=l`, contrast true, calmPlay true; scale 1.15 → Home | 0 / 0 | 0 | 0 | step-9-settings.png, step-9-settings-changed.png, step-9-settings-reopen.png |
| 10 | Infinite run → Pause → Resume → Pause → Quit; quit landed on Campaign levels (`state=levels`), then closed them to Home | 0 / 0 | 0 | 0 | step-10-run.png, step-10-paused.png, step-10-resumed.png, step-10-quit.png |

API calls: same as EN, all 200. Step 5 made no request.

### Chinese + Reduce Motion + 150% text (pass `zh-rm-150`)

Screenshot folder: `/tmp/neon-smoke-shots/zh-rm-150/`
Reduce Motion was active in system media, app setting and app root for the whole pass (`reduceMotionSystem=true`, `reduceMotionSetting=true`, `reduceMotionApp=true`).

| # | Screen reached | Console errors / warnings | Failed requests | Unhandled rejections | Screenshots |
|---|---|---|---|---|---|
| 1 | Launch → calm tour cards → 更新内容 card (dismissed) → Home | 0 / 0 | 0 | 0 | step-1-launch.png, step-1-tour-1.png, step-1-tour-3.png, step-1-news.png, step-1-home.png |
| 2 | Run in Play (关卡 1 · 霓虹初光) → died at 5 s, 得分 500 → run-over card → Levels → Home | 0 / 0 | 0 | 0 | step-2-run.png, step-2-gameover.png |
| 3 | Campaign levels → Level 1 intro → back to levels → Home | 0 / 0 | 0 | 0 | step-3-campaign.png, step-3-level1.png |
| 4 | Quick Match 正在寻找对手 → 取消 → Home | 0 / 0 | 0 | 0 | step-4-quick.png |
| 5 | Duel lobby 好友对战: typed ABCD, Join enabled → back → Home | 0 / 0 | 0 | 0 | step-5-duel-lobby.png, step-5-duel-code.png |
| 6 | Crates picker → 宝箱概率 (5 rows, 火花 0 before and 0 after) → close → Home | 0 / 0 | 0 | 0 | step-6-picker.png, step-6-odds.png |
| 7 | Collection 图鉴: 410 tiles → 普通 filter tapped, 显示 197 / 410 → Home | 0 / 0 | 0 | 0 | step-7-collection.png, step-7-collection-filter.png |
| 8 | Leaderboard 排行榜: 本周 → 今天 → Home | 0 / 0 | 0 | 0 | step-8-board.png, step-8-board-today.png |
| 9 | Settings: tapped Medium then Large, contrast on, Calm Play on → close and reopen; values stuck; scale stayed 1.5, stored `nd.set.textSize=l` → Home | 0 / 0 | 0 | 0 | step-9-settings.png, step-9-settings-changed.png, step-9-settings-reopen.png |
| 10 | Infinite run → Pause → Resume → Pause → Quit (landed on Campaign levels, closed to Home) | 0 / 0 | 0 | 0 | step-10-run.png, step-10-paused.png, step-10-resumed.png, step-10-quit.png |

API calls: same as EN, all 200. No leftover visual cue appeared at the end of any step. No horizontal page overflow or clipped control was found at step end.

## Bugs found and fixed

Three real runtime bugs were found. Each got its own small commit and push. Odds values, prices, scores, counts, rules, save keys, the DEV panel and cheat codes were not changed.

### 1. Score cue stayed on screen after a run ended — `00f8181`

- Seen in EN and ZH before the fix. During a run, the visible audio-twin cue (`#a11y-visual`, for example "Score 500", "Score 1000" or "得分 500") appeared at the top. After the run ended it stayed on every screen: Campaign levels, level intro, Quick Match, Duel lobby, Crates picker, Crate odds, Collection, Leaderboard, Settings and Pause. It sat on top of screen headers.
- Cause: the cue has no timer and no dismiss action, and nothing cleared it when the player left the run.
- Fix: added `hideVisualCue` in `src/ui/a11y.ts`. `setState` in `src/ui/ui.ts` now hides score and boss cues when the game leaves the `playing` state for another state. Quest and crate cues were left alone.
- Checked: focused browser probe played a Chinese run. Cue "得分 500" was visible during play, then hidden on the run-over card and hidden on Home. Final smoke had no leftover cue in any of the 30 step runs.

### 2. Crate odds panel had no side padding — `2c46b51`

- Seen in EN, ZH and ZH + Reduce Motion + 150% at step 6. The "Crate odds" / "宝箱概率" title, note text and row borders touched both screen edges. Some text looked cut at the edge.
- Cause: the later full-bleed shop rule for `.screen--loot .loot-view--odds` set padding to safe-area only, which is 0 on a normal screen, and overrode the earlier 12 px phone rule.
- Fix in `src/style.css`: added 12 px left and right padding plus safe-area insets on phones, and 26 px side padding at 600 px and wider, plus 12 px bottom padding.
- Checked: measured left/right padding is now 12 px at 343, 393 and 440 px wide, and 26 px at 768 and 1024 px wide. Title and rows now sit inside the screen. New screenshots at step 6 confirm it in all three passes.

### 3. Duel lobby power-up rows overlapped with larger text — `68a3569`

- Found in the Chinese Reduce Motion + 150% pass at step 5: the four power-up descriptions in Duel lobby ran into the next row.
- Measured also at the supported Large size (115%): in ZH the Slow Time row overflowed 4 px into the Surge row; in EN the Slow Time row overflowed 4 px at 115%. At 150% EN had 12 px overflow on two rows and ZH Slow Time 12 px.
- Cause: `.duel-legend-row` had fixed `height: 48px` while the text wraps.
- Fix in `src/style.css`: removed the fixed height, kept `min-height: 48px`, and added 7 px top and bottom padding so rows grow with the text.
- Checked: at 100%, 115% and 150%, every row now fits its text with 7 px spare. At 150% the lobby content is 850 px tall in a 956 px viewport. The existing `recent-rooms.mjs` browser check passes (293 assertions).

## What still broke at Reduce Motion + 150% in Chinese at the smoke head

After the three fixes, one 150% stress break remained at this head (fixed later in `f41f00b`):

- The campaign level strip in a Play run overlaps the score HUD at 150%. The strip starts at y = 84 px while the score bar ends at y = 88 px, a 4 px overlap over "最佳 0". At the supported Large size (115%) the gap is 15 px and there is no overlap. Both ZH and EN measure the same. This is outside the in-app maximum text size, so it was listed and not changed.
- No other clipped text or overlap was seen in the 150% screenshots after the fixes. Duel lobby and crate odds were fixed. Settings, news card and home scroll or wrap as expected.

## Checks run

- After each fix: `npm run build` PASS, `npm run typecheck` PASS, `npm test` PASS (at the smoke head: unit 389/389; vitest 109 files, 1258 tests). Current gate counts: unit 392 tests, vitest 109 files / 1258 tests, browser checks 61 — see `docs/RELEASE-GATE-1.0.1.md`.
- Final browser smoke on the fixed build: 30 of 30 step runs passed; 0 console errors, 0 console warnings, 0 failed requests, 0 unhandled rejections, 0 leftover score cues.
- Existing browser checks tried:
  - `tests/browser/recent-rooms.mjs`: PASS (293 assertions).
  - `tests/browser/a11y-fixes.mjs`: FAIL at line 491, "343-en: visibilitychange keeps paused" (got `playing`). Base commit `c8f0b7f` now auto-resumes focus-loss pauses when the app becomes visible, so this old assertion is stale. It is in base `79a9f35` and is not caused by these fixes.
  - `tests/browser/phone-layout-blockers.mjs`: FAIL at 320x568 loot open: a manually shown "Quest done · +30 SPARKS" cue overlaps `btn-loot-share` by 5 px. This is an existing base issue in a state outside the smoke path and is not caused by these fixes.
- Neither pre-existing browser failure was changed or waived in this job.

## What still needs a real iPhone (web Safari and PWA; the App Store app is iPhone only and portrait locked)

- Real touch and the real iOS keyboard in the Duel code box, including paste, autofill and viewport resize when the keyboard opens.
- Safe-area insets and notch / home indicator. The smoke viewport had zero insets; the new odds margins and fixed top cues use `env(safe-area-inset-*)`.
- Real iOS Safari audio unlock, haptics / vibration, share sheet, download of the result image, PWA install and standalone mode, service-worker update and offline use.
- Live server calls: Quick Match with a real opponent, leaderboard with live data, run start and score submit, plus offline and error states. All API calls here returned 200 from a local mock.
- Duel with a second device: create / join, a real opponent and the duel result. Step 5 only typed a code and backed out, so no network call was made.
- Real iPhone Reduce Motion and Dynamic Type, text scale 150% on device, and Large text on short phones. Duel lobby at 150% fits 440 x 956; a shorter screen will scroll and needs a device check.
- Device rotation, app background / foreground interruptions and pause / resume over longer periods. Step 10 only paused, resumed and quit in a short run.
- Full tablet-width web layout walk (not the iPhone-only app). Only the odds padding was measured at 768 and 1024 px, not a full tap pass.
- Longer real runs for frame rate, memory, audio cues and haptics. The smoke runs died after 4 to 5 seconds.
