# NEON DODGE 1.0.1 — Accessibility pass

Branch: `fix/accessibility-1.0.1` (from `origin/feature/release-merge`, base `91165d2`).
No merge, no `main` change, no deploy.

## Result

- 19 issue groups fixed: 3 label fixes (42 mixed ZH names), 8 focus fixes, 7 contrast fixes, 1 layout fix.
- 0 label failures remain on the tested screens (EN and ZH, 390×844 and 1024×768).
- 0 focus failures remain. All 2,824 focus stops had a visible ring. The minimum ring contrast was 13.07:1.
- 0 text or icon contrast failures remain except one documented false positive (gradient chip).
- Reduce Motion (system) and `Calm play` work on Campaign, boss 60 and crate reveal. No strobing was seen.
- Gates: full Vitest 113/113 files and 1,289/1,289 tests pass. `npm run build` passes. `npm run release:check` fails only the 6 legal placeholders.

## What I checked and how

- Screens: Home, Campaign level list, Collection (all filters, search, skin detail), Shop, crate sheet, crate reveal, Pause, Settings, clear/fail/game-over result cards, Duel lobby, Duel run and Duel result panels.
- Sizes: 390×844 and 1024×768. Languages: EN and ZH.
- State: seeded save with 10 cleared levels, 300 sparks, 410 collection tiles, and all 12 campaign levels available to the audit harness.
- Tools: Playwright scripts against the local Vite app in `?debug` mode, plus the existing Vitest suite. The temporary harness scripts were removed before the commit.
- Contrast method: computed foreground color, background color and opacity blend from the live DOM, then WCAG relative luminance. Large text is ≥ 24 px or ≥ 18.66 px bold (3:1). All other text needs 4.5:1. Icons and UI lines need 3:1.
- Focus method: keyboard Tab cycle from a blurred state. I recorded every stop: tag, id, ring outline, ring contrast, viewport position, scroll position and visual order. I checked that the cycle ends or wraps without a trap.

## 1. Screen reader labels

Finding:

- **ZH Campaign level names were EN-only (42 occurrences).** In both ZH viewports, 21 controls per view showed English level names:
  - 12 level tiles used `def.name` in visible text and accessible name.
  - 10 halfway buttons used `从中点开始 — <English name>`.
  - 1 practice button used English text and an English aria-label.
  - The level grid aria-label was `${total} campaign levels` in ZH.
  - No other missing, symbol-only or EN-only labels were found on the tested screens.
  - `#btn-duel-join`, lobby code input, result actions, collection filter/search, shop, crate open, pause, settings and result cards already had useful names in EN and ZH.

Fix:

- Added `levelDisplayName()` in `src/game/levelSelect.ts`. It uses `t('level.<id>.name', lang)` and falls back to `def.name`.
- `levelTileModel()` now returns the localized name for visible text, locked tiles and the accessible name parts.
- `src/ui/levelSelect.ts` uses localized names for tiles, halfway buttons, practice buttons (visible text and aria-label), and the grid aria-label.
- Added `lv.grid` to EN and ZH strings (`{n} campaign levels` / `{n} 个战役关卡`).

After the fix: the label audit found 0 missing or poor names and 0 mixed-language names. The only remaining Latin words are `iPad` (product name) and the seeded player name in Settings.

## 2. Focus order, focus loss and focus ring

### Fixed focus issues (8)

1. **Home Tab order did not follow reading order.** `Continue` came before `Play` even though `Play` is above it. Moved `Play` before `Continue`, and moved the language and sound controls to the start of the screen. Updated `tests/browser/home-continue.mjs` and `tests/browser/voiceover-labels.mjs` to the new order.
2. **Duel result focus stayed on BODY.** `applyA11yFocus()` selected the first `h1, h2` in `#screen-duel`, which was the hidden `#duel-lobby-title`, so focus never landed on setter/win/loss/draw/bad/challenge/start panels. It now selects the first visible heading (`!hidden`, not in `[hidden]`, has client rects). Duel panels also focus their own visible heading after they are shown.
3. **Duel result had a real keyboard trap.** Chromium makes the scrollable `.duel-panel` a Tab stop. The dialog Tab trap treated that stop as "not in the list" and wrapped focus back to the top, so focus bounced between Back and the scroll panel and skipped Copy link, iPad and New field. Fixed the global Tab handler in `src/ui/a11y.ts`: when focus is on a heading, a scroll container or another non-listed node inside a dialog, it moves to the next or previous control in DOM order; it wraps only at the real ends or when focus is outside the dialog. Final audit: all 4 Duel result actions visited in order, 0 traps.
4. **Crate reveal: Skip was not focused when it appeared.** `showView()` now focuses `#btn-loot-skip` when the Skip view is shown.
5. **Crate reveal: focus was lost when the result replaced Skip.** `finishSecretReveal()` now focuses `#btn-loot-reveal-done`.
6. **Loot summary dialog: focus did not move into the dialog.** `showSummary()` now focuses `#btn-loot-summary-done`.
7. **Loot bundle summary: focus did not move into the dialog.** `showBundleSummary()` now focuses `#btn-loot-bundle-close`.
8. **Return to Shop lost focus.** `returnToShop()` now restores focus to the sheet opener, or to `#btn-loot-close` if the opener is gone.

### Focus ring and order results

- 2,824 Tab stops were recorded. 2,824 of 2,824 had a visible outline/ring.
- Ring contrast range: 13.07:1 to 14.89:1 on the dark backgrounds.
- 0 focused hidden controls. 0 focused offscreen controls. 0 skipped controls. 0 keyboard traps.
- Tab wraps at the end of each screen and inside dialogs as expected.
- Reviewed and accepted (not defects):
  - Campaign level cells use card order: level tile → halfway → practice → next level tile. The focus walker reported this as a visual up-jump, but each cell is read top-to-bottom before the next cell, which is the intended cell grouping.
  - Shop's Odds button is a sticky footer after the tile grid. It stays in view at the bottom; the walker saw it as a visual jump from the last tile.
  - Duel result actions wrap to the Back button at the top of the screen. This is the normal end-of-cycle wrap.
  - Collection loads more tiles as focus reaches the end of the grid. The walker saw lazy-loaded buttons beyond the initial 39-stop page snapshot.

## 3. Contrast

### Text and icon failures found

| Element | Before | After | Result |
|---|---:|---:|---|
| Shop owned count `0/10` (`span.shop-tile__owned.is-zero`, 40 tiles per view, 160 occurrences across 4 runs) | **3.11:1** — `#5E687B` on `#131A27` | **5.71:1** — `#8A94A8` on `#131A27` | Fixed. Body text needs 4.5:1. |
| Unearned level star SVG (3 stars per view, 12 occurrences across 4 runs) | **1.16:1** — `#2B2456` stroke on `#1F1A42` | **3.71:1** — `#7A72A3` stroke on `#1F1A42` | Fixed. Icon needs 3:1. |

All other text and SVG checks passed: 2,706 text checks and 676 SVG checks across the 4 viewport/language runs.

### Documented false positive (no change)

- `#menu-next-chip` ("NEXT: LEVEL 11"): computed style gives **1.17:1** (`#062033` on the dark page background `rgb(7, 11, 31)` sampled by the script), but the text actually sits on a cyan gradient pill (`#9bf3ff` to `#22d3ee`). The real minimum is **9.21:1** (`#062033` on `#22d3ee`); on `#9bf3ff` it is 13.20:1. This is not a failure; the scan script cannot read gradient text backgrounds. Left unchanged.

### UI line failures fixed (measured against adjacent background)

| Line | Before | After |
|---|---:|---:|
| Collection search field border `.col-search` | 1.38:1 (`#2B2456` on `#0B0A1F`) | 3.56:1 (`#6B6394` on `#0B0A1F`) |
| Collection search Clear button border `.col-search__clear` | 1.30:1 (`#2B2456` on `#14102E`) | 3.36:1 (`#6B6394` on `#14102E`) |
| Collection filter chips border `.col-chip` | 1.38:1 (`#2B2456` on `#0B0A1F`) | 3.56:1 (`#6B6394` on `#0B0A1F`) |
| Settings switch off-track border `.set-switch__track` | 1.70:1 (`rgba(130,165,255,0.28)` on `#0C122E`) | 3.36:1 (`#6B6394` on `#0C122E`) |
| Settings slider unfilled track (Volume) | 1.30:1 (`#2B2456` on `#0C122E`) | 4.17:1 (`#7A72A3` on `#0C122E`) |

The same `#6B6394` token was also applied to `.switch__track` and `.seg__opt span` borders so switch and segmented controls use one consistent border color in dark mode. The slider fill and thumb stay cyan (`#35F2FF`).

### UI border failures left with reasons

These are measured borders below 3:1 that sit on controls with a readable text label, an icon, and a ≥13:1 focus ring. Changing them would brighten large parts of the neon UI or the 40-tile Shop grid, so I left them. They are not the only way to identify the control (WCAG 1.4.11 applies to information needed to identify a control or state).

- **Home (14 visible borders):** `#btn-lang` 1.32:1; `#btn-sound` 1.39:1; `#btn-start` 2.31:1; `#btn-campaign` 1.97:1; `#btn-quick` 2.65:1; `#btn-daily`, `#btn-season`, `#btn-levels`, `#btn-shop`, `#btn-badges`, `#btn-board`, `#btn-achievements`, `#btn-settings` 2.19:1; `#btn-collection` 1.27:1. (`#btn-home-play` has a transparent border and no line, so it is excluded.)
- **Campaign (4):** `#btn-levels-close` 1.28:1; `#level-mastery-card` 1.38:1; open/current and locked `.level-tile` borders 1.38:1. Cleared tiles already pass at 14.12:1.
- **Collection (1):** `#btn-collection-back` 1.38:1.
- **Settings (9):** `#btn-settings-close` 1.45:1; `#set-text-s`, `#set-text-l`, `#set-drag-slow`, `#set-drag-fast` 1.56:1; `#set-mute` 1.87:1; `#btn-help` 1.21:1; `#btn-error-log-copy`, `#btn-error-log-clear` 2.19:1.
- **Shop (3):** filter chips 1.46:1; crate tiles 1.39:1; Odds picker 1.54:1.
- **Crate sheet (4):** chips 1.33:1; Open 10 and bundle 25 buttons 1.52:1; odds sheet button 1.47:1.
- **Crate reveal (0):** `#btn-loot-skip` has a transparent border (no visible line) and is excluded.
- **Pause (6):** close, Restart, Quit, Shop, Settings and Sound buttons 1.27:1. Resume passes at 12.63:1.
- **Duel lobby (2):** Back and Join borders 1.30:1.
- **Duel result (3):** Back to menu 1.89:1; iPad and New field 2.13:1. (`#btn-duel-copy-link` has a transparent border and is excluded.)
- **Clear / fail game-over cards:** 0 failures.

### Contrast summary

- Text/icon failures before: 176 occurrences = 160 shop zero counts + 12 unearned level stars + 4 gradient chip false positives.
- Text/icon failures after: 4 (all the same `#menu-next-chip` false positive).
- Fixed occurrences: 172 real text/icon failures + 4 measured UI line groups (search, Clear, chips, switch track) + the 4 px slider track.

## 4. Reduce Motion and Calm play

### Tests

- `tests/calm-motion-guard.test.ts`, `tests/calm-motion-controls.test.ts`, `tests/calm-play.test.ts`, `tests/boss-60-motion-bars.test.ts`: 4 files, 35 tests, all pass.
- Browser check at 390×844: default, OS `prefers-reduced-motion: reduce`, and `Calm play` turned on through the Settings switch.

### Browser results

| Check | OS Reduce Motion | Calm play (toggle on) |
|---|---|---|
| `#app` flags | `reduceMotion=true`, `reduceMotionSetting=true`, `calm=false` | `reduceMotion=true`, `calm=true`, `calmPlay=true` |
| Debug state | `systemReducedMotion=true`, `reducedMotion=true`, `shakeScale=0`, `stillBgEffective=true` | `systemReducedMotion=false`, `reducedMotion=true`, `calm=true`, `calmPlay=true`, `shakeScale=0`, `stillBgEffective=true` |
| Campaign level 1 | 0 shake, 0 flash. 12 canvas frames: mean 5.2/5.2, max frame change 0. | 0 shake, 0 flash. 13 frames: mean 5.2/5.2, max frame change 0. |
| Campaign hit (debug kill) | `hitLastSecond=0`, flash 0, shake 0 | `hitLastSecond=0`, flash 0, shake 0 |
| Campaign clear (debug win) | `edgeLastSecond=1`, `stillFlash=0.067`, flash 0, shake 0. No animated flash. | `edgeLastSecond=1`, `stillFlash=0.083`, flash 0, shake 0. No animated flash. |
| Boss 60 (ECHO CORE, boss4) | level 60 active, boss4 true, shakeScale 0, flash 0, shake 0. 17 frames: max frame change 5.3/255 (normal hazard draw, not a full-screen flash). | level 60 active, boss4 true, shakeScale 0, flash 0, shake 0. 17 frames: max frame change 3.8/255. |
| Crate reveal | Done visible after **1,455 ms** (default **8,390 ms**). 0 running animations; card animation `none`, `0s`. | Done visible after **1,434 ms** (default **8,390 ms**). 0 running animations; card animation `none`, `0s`. |
| Strobing | Flash history cap is 1 per rolling second; observed counts stay at or below 1. No moving flash or shake. | Same; Calm Play also turns off the aggressive effects. |

The Settings switch updated the live state immediately (`data-reduce-motion`, `data-calm`, `data-calm-play`, `shakeScale`) and persisted.

No motion regressions were found after the merge.

## Extra fix found during screenshot review

- **Duel setter result code/link layout.** `.duel-code-box` was defined twice: once for the result box (full-width card with code and link) and once for the 4 lobby code boxes (56/80 px squares). The lobby rule won, so the result code box shrank to 56 px and the code/link wrapped into vertical overlapping text. Scoped the lobby rules to `.duel-code-boxes .duel-code-box`. The result panel now shows the code and link on one line each, as intended. This does not change game art or skins.

## Screenshots

44 files in `docs/accessibility-1.0.1/`: 11 screens × 2 sizes × 2 languages. Animations and transitions were set to `none` for stable captures; the first-run achievement toast was allowed to clear before the Home shot, and the first-run drag hint was marked seen in the seed.

### 390×844

| Screen | EN | ZH |
|---|---|---|
| Home | ![Home EN 390](accessibility-1.0.1/390x844/en/home.jpg) | ![Home ZH 390](accessibility-1.0.1/390x844/zh/home.jpg) |
| Campaign | ![Levels EN 390](accessibility-1.0.1/390x844/en/levels.jpg) | ![Levels ZH 390](accessibility-1.0.1/390x844/zh/levels.jpg) |
| Collection | ![Collection EN 390](accessibility-1.0.1/390x844/en/collection.jpg) | ![Collection ZH 390](accessibility-1.0.1/390x844/zh/collection.jpg) |
| Shop | ![Shop EN 390](accessibility-1.0.1/390x844/en/shop.jpg) | ![Shop ZH 390](accessibility-1.0.1/390x844/zh/shop.jpg) |
| Crate open sheet | ![Crate open EN 390](accessibility-1.0.1/390x844/en/crate-open.jpg) | ![Crate open ZH 390](accessibility-1.0.1/390x844/zh/crate-open.jpg) |
| Crate reveal | ![Crate reveal EN 390](accessibility-1.0.1/390x844/en/crate-reveal.jpg) | ![Crate reveal ZH 390](accessibility-1.0.1/390x844/zh/crate-reveal.jpg) |
| Pause | ![Pause EN 390](accessibility-1.0.1/390x844/en/pause.jpg) | ![Pause ZH 390](accessibility-1.0.1/390x844/zh/pause.jpg) |
| Settings | ![Settings EN 390](accessibility-1.0.1/390x844/en/settings.jpg) | ![Settings ZH 390](accessibility-1.0.1/390x844/zh/settings.jpg) |
| Results card | ![Results EN 390](accessibility-1.0.1/390x844/en/results.jpg) | ![Results ZH 390](accessibility-1.0.1/390x844/zh/results.jpg) |
| Duel lobby | ![Duel lobby EN 390](accessibility-1.0.1/390x844/en/duel-lobby.jpg) | ![Duel lobby ZH 390](accessibility-1.0.1/390x844/zh/duel-lobby.jpg) |
| Duel result | ![Duel result EN 390](accessibility-1.0.1/390x844/en/duel-result.jpg) | ![Duel result ZH 390](accessibility-1.0.1/390x844/zh/duel-result.jpg) |

### 1024×768

| Screen | EN | ZH |
|---|---|---|
| Home | ![Home EN 1024](accessibility-1.0.1/1024x768/en/home.jpg) | ![Home ZH 1024](accessibility-1.0.1/1024x768/zh/home.jpg) |
| Campaign | ![Levels EN 1024](accessibility-1.0.1/1024x768/en/levels.jpg) | ![Levels ZH 1024](accessibility-1.0.1/1024x768/zh/levels.jpg) |
| Collection | ![Collection EN 1024](accessibility-1.0.1/1024x768/en/collection.jpg) | ![Collection ZH 1024](accessibility-1.0.1/1024x768/zh/collection.jpg) |
| Shop | ![Shop EN 1024](accessibility-1.0.1/1024x768/en/shop.jpg) | ![Shop ZH 1024](accessibility-1.0.1/1024x768/zh/shop.jpg) |
| Crate open sheet | ![Crate open EN 1024](accessibility-1.0.1/1024x768/en/crate-open.jpg) | ![Crate open ZH 1024](accessibility-1.0.1/1024x768/zh/crate-open.jpg) |
| Crate reveal | ![Crate reveal EN 1024](accessibility-1.0.1/1024x768/en/crate-reveal.jpg) | ![Crate reveal ZH 1024](accessibility-1.0.1/1024x768/zh/crate-reveal.jpg) |
| Pause | ![Pause EN 1024](accessibility-1.0.1/1024x768/en/pause.jpg) | ![Pause ZH 1024](accessibility-1.0.1/1024x768/zh/pause.jpg) |
| Settings | ![Settings EN 1024](accessibility-1.0.1/1024x768/en/settings.jpg) | ![Settings ZH 1024](accessibility-1.0.1/1024x768/zh/settings.jpg) |
| Results card | ![Results EN 1024](accessibility-1.0.1/1024x768/en/results.jpg) | ![Results ZH 1024](accessibility-1.0.1/1024x768/zh/results.jpg) |
| Duel lobby | ![Duel lobby EN 1024](accessibility-1.0.1/1024x768/en/duel-lobby.jpg) | ![Duel lobby ZH 1024](accessibility-1.0.1/1024x768/zh/duel-lobby.jpg) |
| Duel result | ![Duel result EN 1024](accessibility-1.0.1/1024x768/en/duel-result.jpg) | ![Duel result ZH 1024](accessibility-1.0.1/1024x768/zh/duel-result.jpg) |

## What I left and why

- **Decorative/low-alpha control borders below 3:1:** listed above with measured ratios. Text, icons and focus rings on those controls pass. Brightening them would restyle the Home, Shop grid, Pause and Duel look. No game art or skins were changed.
- **`#menu-next-chip`:** false positive from gradient text background; real ratio is ≥ 9.21:1.
- **ZH names containing `iPad`:** product name, kept in Latin text. The seeded player name is user data, not a label.
- **Cell-order focus in Campaign, sticky Shop footer, end-of-cycle wrap in Duel and lazy-loaded Collection tiles:** reviewed as intended, not traps or skipped focus.
- **Duel quick-match result dialog:** needs an online quick match; it is not reachable offline. Duel friend results and setter/challenge panels were checked.
- **Screen reader speech:** I checked accessible names, roles, focus order and focus visibility in the DOM. I did not use a real iOS VoiceOver or Android TalkBack device in this pass.
- **Screenshots** show the fixed screens at one scroll position each; full screen state was checked by the automated audits.

## Gates

| Gate | Command | Result |
|---|---|---|
| Typecheck | `npx tsc --noEmit` | Pass |
| Full Vitest | `NODE_OPTIONS=--max-old-space-size=4096 npx vitest run --maxWorkers=4 --testTimeout=15000` | **Pass** — 113 files, 1,289 tests |
| Build | `npm run build` | **Pass** — Vite build OK |
| Release check | `npm run release:check` | Fails only the 6 expected legal placeholders: `{{CONTACT_EMAIL}}` and `{{GOVERNING_LAW}}` in `privacy.html`, `support.html`, `terms.html` (3 files × 2 placeholders). No other forbidden strings. |
