# Collection skin tile name fit (1.0.1)

Follow-up to the second QA sign-off (`docs/QA-SIGNOFF-1.0.1-B.md`), which failed on `61ec2ab` for skin names overlapping at 390x844 EN Large text. This document covers the first fix (`f300525`) and the polish pass on the same branch.

Branch: `fix/collection-tile-name-fit`, cut from `origin/feature/release-merge` `61ec2ab6f6fadafed927284d94d0b77360a8fe1c`.
No merge, no deploy, `main` untouched.

## Baseline (before any change)

Real release build (`VITE_DEV_TOOLS=0 npm run build`) at `61ec2ab`, headless Chromium, seeded local save, all 410 names loaded with `Showing 410 of 410`. CSS px from element rects and text range line rects. Tile name content width is **97 px** at 390 and **128 px** at 1024; name font at Large is 12.65 px (11 px x 1.15).

### 390x844 EN Large (1x): widest 10 names

| # | Name | Name width | Content width | Overflow |
| --- | --- | ---: | ---: | ---: |
| 1 | `MONSTER TRUCK` | 123.72 | 97 | +26.72 |
| 2 | `GALAXY CRUISER` | 123.47 | 97 | +26.47 |
| 3 | `SOLAR PHOENIX` | 116.72 | 97 | +19.72 |
| 4 | `Moss Mushroom` | 116.72 | 97 | +19.72 |
| 5 | `OVERLORD ZRG` | 111.97 | 97 | +14.97 |
| 6 | `Archmage Staff` | 111.47 | 97 | +14.47 |
| 7 | `Counting Sheep` | 111.47 | 97 | +14.47 |
| 8 | `Midnight Chime` | 110.47 | 97 | +13.47 |
| 9 | `GOLDEN CHICK` | 108.97 | 97 | +11.97 |
| 10 | `Kitchen Keeper` | 108.47 | 97 | +11.47 |

- **43 of 410 names** were wider than 97 px at 390 EN Large (41 by more than 0.6 px, 36 by more than 1 px). All 43 were one line (`white-space: nowrap; overflow: visible`).
- **2 name-name overlaps**:
  - `GALAXY CRUISER` vs `NOVA TITAN`: **7.22 x 15 px** (108.30 px2).
  - `MONSTER TRUCK` vs `GOLDEN GT`: **6.09 x 15 px** (91.35 px2).
- **390 EN Large at 2x DPR**: 28 names wider than 97 px (25 by more than 0.6 px); 1 overlap, `GALAXY CRUISER` vs `NOVA TITAN`, **1.17 x 15 px** (17.55 px2). Widest were `GALAXY CRUISER` 119.22 (+22.22) and `MONSTER TRUCK` 118.81 (+21.81).
- **390 EN normal (1x)**: 4 names wider than 97 px: `MONSTER TRUCK` +7.14, `GALAXY CRUISER` +6.92, `Moss Mushroom` +3.14, `SOLAR PHOENIX` +0.14. They reached into the 14 px gap; **0 overlaps**.
- **390 ZH normal/Large, 1024 EN normal/Large, 1024 ZH normal/Large**: 0 names wider than their content, 0 overlaps.
- 0 clipped text, 0 badge/star overlaps with names, all tap targets at least 44 px in all 9 baseline runs.

Raw baseline: [baseline-summary.json](collection-tile-name-fit-1.0.1/baseline-summary.json), all 410 widths: [baseline-390x844-en-l-names.json](collection-tile-name-fit-1.0.1/baseline-390x844-en-l-names.json).

## Change: first fix (`f300525`)

`src/style.css` (CSS only; no markup change, no font size change):

1. Skin names wrap at Large text with the same mechanism as crate tile names. Scoped to Large so normal-text layouts stay pixel-identical:
   ```css
   html[data-text-size='l'] .col-tile__name {
     white-space: normal;
     overflow-wrap: break-word;
   }
   ```
2. The `✓ Equipped` badge was anchored to the tile bottom with `bottom: calc(8px + 1.4666667em)`. That offset assumed one name line; when a wrapped name grows the tile or grid row, the badge moved onto the name. It is now anchored to the tile box bottom:
   ```css
   .col-tile { --col-tile-box-size: 97px; }          /* 128px at min-width: 740px */
   .col-tile__equipped { bottom: calc(100% - var(--col-tile-box-size) + 4px); }
   ```
   At 390/1024 this is the same visual position as before (4 px above the box bottom and 4 px from the left edge): exact at normal text, within 0.016 px at Large from subpixel rounding. The old formula is kept for the `max-width: 342px` grid.

Regression assertions in `tests/collection-filter-search.test.ts`: Large-text wrap rule on `.col-tile__name`, normal rule still `nowrap`, and the box-anchored equipped badge.

## First fix result (`f300525`)

### 390x844 EN Large (1x)

- **0 names wider than 97 px, 0 overlaps, 0 clipped text.**
- **43 names wrap to 2 lines** (max 2 lines). All 43 baseline-overflowing names fit.
- Widest single line is 96.97 px (`Aurora Crown`, `Catcher Hoop`, `Sugar Dragon`, all on one line).
- Two worst names from the sign-off:
  - `MONSTER TRUCK`: two lines `MONSTER` (70.23 px) / `TRUCK` (48.75 px); max line 70.23 px, overflow **-26.77 px**.
  - `GALAXY CRUISER`: two lines `GALAXY` (56.48 px) / `CRUISER` (62.23 px); max line 62.23 px, overflow **-34.77 px**.
- Row height grows on wrapped rows from 116.19 to 131.38 px (+15.19), like the crate name fix. Tile box stays 97 x 97 px; grid stays 3 x 97 px, gap 14 px, width 319 px.
- `GINGERBREAD` wrapped as `GINGERBREA` (93.48 px) / `D` (10.75 px) at 390 EN Large. This fixed the overflow but left a single letter on the second line; the polish pass below fixes that break.

### All runs at `f300525`

| Run | Before: names > content / overlaps | After: names > content / overlaps / wrapped | Clipped / badge over name / star over name / taps < 44 px |
| --- | --- | --- | --- |
| 390x844 EN normal | 4 / 0 | 4 / 0 / 0 | 0 / 0 / 0 / 0 |
| 390x844 EN Large | 43 / 2 | 0 / 0 / 43 | 0 / 0 / 0 / 0 |
| 390x844 EN Large 2x | 28 / 1 | 0 / 0 / 28 | 0 / 0 / 0 / 0 |
| 390x844 ZH normal | 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 / 0 |
| 390x844 ZH Large | 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 / 0 |
| 1024x768 EN normal | 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 / 0 |
| 1024x768 EN Large | 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 / 0 |
| 1024x768 ZH normal | 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 / 0 |
| 1024x768 ZH Large | 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 / 0 |

- At 1024 Large, `MONSTER TRUCK` (123.72 px) and `GALAXY CRUISER` (123.47 px) already fit the 128 px content width and stay on one line. At 390 ZH Large the widest names are `月球侦察机` and `类星喷气机` at 63.75 px (fit).
- Tile/grid size unchanged in every run: 390 = 3 columns of 97 px, gap 14 px, width 319 px, box 97 x 97; 1024 = 5 columns of 128 px, gap 13 px, width 692 px, box 128 x 128. Max 2 lines in every run.
- Tap targets: 427 controls in each run (428 when a long name is selected), minimum 48 x 44 px, 0 below 44 px.
- 0 page errors, 0 console errors, 0 failed requests in all runs.
- Selected long-name check: with `ship-galaxy-cruiser` selected at 390 EN Large, its name wraps to 2 lines and `✓ Equipped` stays 4 px above its 97 px box bottom; 0 badge overlap, 0 name overlap. See [selected-long-name-check.json](collection-tile-name-fit-1.0.1/selected-long-name-check.json).

## Polish pass: bad breaks (`f300525` -> polish tip)

### Bad-break check

Criterion: a wrapping name breaks badly when its last line has 1 or 2 characters, or the last line is under 15% of the 97 px tile content width (under 14.55 px). All wrapping names were checked at 390 EN Large 1x (43 names) and 2x (28 names), with line text from character range rects.

**Before polish (`f300525`): 1 bad break at 1x and the same 1 at 2x.**

| Name | 1x break | 2x break | Why bad |
| --- | --- | --- | --- |
| `GINGERBREAD` | `GINGERBREA` (93.48 px) / `D` (10.75 px) | `GINGERBREA` (89.67 px) / `D` (10.25 px) | Last line is 1 character; 10.75 px = 11.1% of 97 px (10.25 px = 10.6% at 2x) |

The other 42 wrapping names at 1x have 3 or more characters on the last line and at least 26.25 px (27.1% of 97 px, `RAINBOW UNI`); the other 27 wrapping names at 2x have at least 28.53 px (29.4%, `OVERLORD ZRG`). Full list of all wrapping lines before and after: [polish-wrapping-before-after.json](collection-tile-name-fit-1.0.1/polish-wrapping-before-after.json).

### Fix tried and chosen

1. **Balanced wrapping first:** injected `text-wrap: balance` on `html[data-text-size='l'] .col-tile__name`. It changed **0 of 43** line breaks at 390 EN Large 1x; `GINGERBREAD` still broke as `GINGERBREA` / `D`. Balance cannot split a single word because the word has no break opportunity inside it. So this option was not added.
2. **Explicit break point (smallest change):** in `src/ui/collection.ts`, add a Collection-tile-only helper `setTileName` with one entry:
   ```ts
   const TILE_NAME_BREAKS: Record<string, readonly [string, string]> = {
     GINGERBREAD: ['GINGER', 'BREAD'],
   };
   ```
   It builds the name from text nodes with `<wbr>` between `GINGER` and `BREAD`. It is used in `buildTiles` and in the locale/state update that sets `.col-tile__name`. The element's `textContent` stays `GINGERBREAD`; normal text keeps `white-space: nowrap` so `<wbr>` creates no line break; all CSS rules and scoping stay Large-text and `.col-tile__name` only. No font, tile box, grid column, row rhythm, badge or star position changed.

### After numbers (polish tip)

| Run | Before polish: bad last lines | After polish: bad last lines | `GINGERBREAD` after |
| --- | ---: | ---: | --- |
| 390 EN Large 1x | 1 | **0** | `GINGER` (55.48 px) / `BREAD` (48.75 px); last line 50.3% |
| 390 EN Large 2x | 1 | **0** | `GINGER` (52.89 px) / `BREAD` (47.02 px); last line 48.5% |

- 43 names wrap at 390 EN Large 1x and 28 wrap at 2x, same as before. The only line change among the 43 at 1x is `GINGERBREAD`; all other wrapping names are unchanged.
- Max lines is still 2. Minimum last-line width of a wrapping name is now 26.25 px (27.1% of 97 px) at 1x and 28.53 px (29.4%) at 2x. No wrapping name has a 1- or 2-character last line at 1x or 2x.

### Full re-proof at polish tip (all 410 names per run)

| Run | Names > content | Name overlaps | Wrapped / bad last lines | Clipped | Badge over name / star over name | Taps < 44 px | Errors / reqfail |
| --- | ---: | ---: | --- | ---: | ---: | ---: | ---: |
| 390x844 EN normal | 4 (unchanged baseline) | 0 | 0 / 0 | 0 | 0 / 0 | 0 | 0 / 0 |
| 390x844 EN Large | 0 | 0 | 43 / 0 | 0 | 0 / 0 | 0 | 0 / 0 |
| 390x844 EN Large 2x | 0 | 0 | 28 / 0 | 0 | 0 / 0 | 0 | 0 / 0 |
| 390x844 ZH normal | 0 | 0 | 0 / 0 | 0 | 0 / 0 | 0 | 0 / 0 |
| 390x844 ZH Large | 0 | 0 | 0 / 0 | 0 | 0 / 0 | 0 | 0 / 0 |
| 1024x768 EN normal | 0 | 0 | 0 / 0 | 0 | 0 / 0 | 0 | 0 / 0 |
| 1024x768 EN Large | 0 | 0 | 0 / 0 | 0 | 0 / 0 | 0 | 0 / 0 |
| 1024x768 ZH normal | 0 | 0 | 0 / 0 | 0 | 0 / 0 | 0 | 0 / 0 |
| 1024x768 ZH Large | 0 | 0 | 0 / 0 | 0 | 0 / 0 | 0 | 0 / 0 |

- All runs: 410 names, max 2 lines, 427 controls, minimum tap target 48 x 44 px, 0 page errors, 0 console errors, 0 failed requests.
- Grid, tile boxes and row rhythm are unchanged from `f300525`: 390 = 97 px x 3 columns, gap 14 px, grid width 319 px, box 97 x 97; 1024 = 128 px x 5 columns, gap 13 px, grid width 692 px, box 128 x 128.
- Normal 390 EN keeps the same 4 names wider than 97 px as baseline: `MONSTER TRUCK` +7.14, `GALAXY CRUISER` +6.92, `Moss Mushroom` +3.14, `SOLAR PHOENIX` +0.14. They do not touch, overlap or clip.
- Raw polish summary: [polish-after-summary.json](collection-tile-name-fit-1.0.1/polish-after-summary.json).

### Normal text is byte-identical to baseline (polish re-check)

- Layout geometry is identical before (61ec2ab) and after (polish tip) for all 410 names, boxes, state/equipped badges, star buttons, controls, grid and gridWrap in all 4 normal runs.
- With `#game` hidden and animations/transitions off, a full scroll sweep of the whole Collection list (4 normal runs, 72 + 72 + 53 + 53 = **250** overlapping segments at 1x) gave **250/250 byte-identical PNG segments** versus baseline, using deterministic Chromium flags (`--disable-gpu --force-color-profile=srgb --disable-lcd-text --font-render-hinting=none`).
- `GINGERBREAD` at normal text stays on one line with the same width; the `<wbr>` has no visual effect under `white-space: nowrap`.
- Raw: [polish-normal-pixel-compare.json](collection-tile-name-fit-1.0.1/polish-normal-pixel-compare.json). The earlier first-fix proof also had 311/311 frozen segments identical: [normal-text-pixel-compare.json](collection-tile-name-fit-1.0.1/normal-text-pixel-compare.json).

## Screenshots

### Polish pass: before (`f300525`) and after (polish tip), 390x844 EN Large

Row shots show the name with its neighbours; screen shots show the full Collection view at the same scroll position. Before polish had `GINGERBREA` / `D`; after polish has `GINGER` / `BREAD`. `MONSTER TRUCK` is unchanged (`MONSTER` / `TRUCK`).

| Name | Before polish (`f300525`) | After polish (tip) |
| --- | --- | --- |
| `GINGERBREAD` | [row](collection-tile-name-fit-1.0.1/polish-before-gingerbread-row.png), [screen](collection-tile-name-fit-1.0.1/polish-before-gingerbread-screen.png) | [row](collection-tile-name-fit-1.0.1/polish-after-gingerbread-row.png), [screen](collection-tile-name-fit-1.0.1/polish-after-gingerbread-screen.png) |
| `MONSTER TRUCK` | [row](collection-tile-name-fit-1.0.1/polish-before-monster-truck-row.png), [screen](collection-tile-name-fit-1.0.1/polish-before-monster-truck-screen.png) | [row](collection-tile-name-fit-1.0.1/polish-after-monster-truck-row.png), [screen](collection-tile-name-fit-1.0.1/polish-after-monster-truck-screen.png) |

### First fix screenshots (baseline `61ec2ab` -> `f300525`)

Two worst names per size and language at Large (`worst1` = widest overflow; where there was no overflow, the two widest names). Full-screen shots are included for the two 390 EN names.

| Run | Before | After |
| --- | --- | --- |
| 390x844 EN Large, `MONSTER TRUCK` | [row](collection-tile-name-fit-1.0.1/before-390x844-en-l-worst1-car-monster-truck-row.png), [screen](collection-tile-name-fit-1.0.1/before-390x844-en-l-worst1-car-monster-truck-screen.png) | [row](collection-tile-name-fit-1.0.1/after-390x844-en-l-worst1-car-monster-truck-row.png), [screen](collection-tile-name-fit-1.0.1/after-390x844-en-l-worst1-car-monster-truck-screen.png) |
| 390x844 EN Large, `GALAXY CRUISER` | [row](collection-tile-name-fit-1.0.1/before-390x844-en-l-worst2-ship-galaxy-cruiser-row.png), [screen](collection-tile-name-fit-1.0.1/before-390x844-en-l-worst2-ship-galaxy-cruiser-screen.png) | [row](collection-tile-name-fit-1.0.1/after-390x844-en-l-worst2-ship-galaxy-cruiser-row.png), [screen](collection-tile-name-fit-1.0.1/after-390x844-en-l-worst2-ship-galaxy-cruiser-screen.png) |
| 390x844 ZH Large, `月球侦察机` | [row](collection-tile-name-fit-1.0.1/before-390x844-zh-l-worst1-ship-lunar-scout-row.png) | [row](collection-tile-name-fit-1.0.1/after-390x844-zh-l-worst1-ship-lunar-scout-row.png) |
| 390x844 ZH Large, `类星喷气机` | [row](collection-tile-name-fit-1.0.1/before-390x844-zh-l-worst2-ship-quasar-jet-row.png) | [row](collection-tile-name-fit-1.0.1/after-390x844-zh-l-worst2-ship-quasar-jet-row.png) |
| 1024x768 EN Large, `MONSTER TRUCK` | [row](collection-tile-name-fit-1.0.1/before-1024x768-en-l-worst1-car-monster-truck-row.png) | [row](collection-tile-name-fit-1.0.1/after-1024x768-en-l-worst1-car-monster-truck-row.png) |
| 1024x768 EN Large, `GALAXY CRUISER` | [row](collection-tile-name-fit-1.0.1/before-1024x768-en-l-worst2-ship-galaxy-cruiser-row.png) | [row](collection-tile-name-fit-1.0.1/after-1024x768-en-l-worst2-ship-galaxy-cruiser-row.png) |
| 1024x768 ZH Large, `月球侦察机` | [row](collection-tile-name-fit-1.0.1/before-1024x768-zh-l-worst1-ship-lunar-scout-row.png) | [row](collection-tile-name-fit-1.0.1/after-1024x768-zh-l-worst1-ship-lunar-scout-row.png) |
| 1024x768 ZH Large, `类星喷气机` | [row](collection-tile-name-fit-1.0.1/before-1024x768-zh-l-worst2-ship-quasar-jet-row.png) | [row](collection-tile-name-fit-1.0.1/after-1024x768-zh-l-worst2-ship-quasar-jet-row.png) |
| 390x844 EN Large 2x, `GALAXY CRUISER` | [row](collection-tile-name-fit-1.0.1/before-390x844-en-l-2x-worst1-ship-galaxy-cruiser-row.png) | [row](collection-tile-name-fit-1.0.1/after-390x844-en-l-2x-worst1-ship-galaxy-cruiser-row.png) |
| 390x844 EN Large 2x, `MONSTER TRUCK` | [row](collection-tile-name-fit-1.0.1/before-390x844-en-l-2x-worst2-car-monster-truck-row.png) | [row](collection-tile-name-fit-1.0.1/after-390x844-en-l-2x-worst2-car-monster-truck-row.png) |

## Limits of the check

- Headless Chromium only (Playwright), not a real iPhone, iPad or Safari. No iOS standalone or safe-area device run.
- Sizes checked: 390x844 and 1024x768 at 1x CSS pixels, plus 390x844 EN Large at 2x DPR.
- Languages checked: English and Simplified Chinese.
- Large text = `html[data-text-size='l']`, `--text-scale: 1.15`. Small (0.92) was not re-walked.
- Measurements are CSS px from `getBoundingClientRect` and text `Range` line rects. Overlap = positive rectangle intersection area of visible text line boxes; clipping = text passing outside a horizontal clipping ancestor.
- The normal pixel check freezes the moving background canvas and animations and uses deterministic raster flags; it proves the static UI pixels, not animated backgrounds.
- The 2x run was 390x844 EN Large only, as requested.
- The small-phone `max-width: 342px` layout was not re-walked; its old badge offset is kept.
- Bad-break check was done at 390 EN Large 1x and 2x only, because all 43 wrapping names occur there; 1024 and ZH runs have 0 wrapping names.
- The `<wbr>` break point is in the Collection tile name only (one name, `GINGERBREAD`); other screens that show the skin name (detail sheet, loot, shop) are not changed.
- `text-wrap: balance` was tested in this headless Chromium build only; a different browser engine may balance wrapping names differently, but no balance rule is used in the final code.

## Gates (polish tip)

| Gate | Exit | Result |
| --- | --- | --- |
| `NODE_OPTIONS=--max-old-space-size=4096 npx vitest run --maxWorkers=4 --testTimeout=15000` | 0 | 113 files passed, 1289 tests passed (78.36 s) |
| `npm run build` | 0 | `tsc --noEmit` and `VITE_DEV_TOOLS=0 vite build` passed (2.50 s) |
| `npm run release:check` | 1 | Only the 6 allowed placeholders: `{{CONTACT_EMAIL}}` and `{{GOVERNING_LAW}}` in `dist/privacy.html`, `dist/support.html`, `dist/terms.html` |

Gate summary: [gates.txt](collection-tile-name-fit-1.0.1/gates.txt). First-fix after numbers: [after-summary.json](collection-tile-name-fit-1.0.1/after-summary.json), all 410 after line widths: [after-390x844-en-l-names.json](collection-tile-name-fit-1.0.1/after-390x844-en-l-names.json).

## 2026-12-22 — 343 px clip fix (branch fix/collection-343-clip)

Follow-up from the merge walk on `feature/release-merge` `ba02faef07a3fb34c737bc92176577680812d823` (merge of `6d62430` + `fix/signoff-d2-1.0.1` `014d007`). It found a pre-existing clip at 343x740: the Collection tile name `Moss Mushroom` clips on the card edge. Branch `fix/collection-343-clip` is cut from `origin/feature/release-merge` `ba02fae`. No merge, no deploy, `main` untouched.

### Baseline (ba02fae): all 410 names, 24 runs

Runs: 343x740, 390x844, 1024x768 x EN/ZH x normal/Large x 1x/2x DPR = 24 runs, 410 names each (9,840 name measurements). Same measurement method as above (text `Range` line rects against horizontal clipping ancestors).

Only **2 names** clip, and only at 343x740 EN normal text (both sit in the rightmost column, where the tile meets the card edge):

| Run | Name | Text width | Content width | Clipped right |
| --- | --- | ---: | ---: | ---: |
| 343x740 EN normal 1x | `Moss Mushroom` | 100.141 | 97 | **3.141 px** |
| 343x740 EN normal 1x | `SOLAR PHOENIX` | 97.141 | 97 | **0.141 px** |
| 343x740 EN normal 2x | `Moss Mushroom` | 97.734 | 97 | **0.734 px** |
| 343x740 EN normal 2x | `SOLAR PHOENIX` | 98.156 | 97 | **1.156 px** |

- **0 name-name overlaps and 0 overlaps with badge, star, tier line or neighbour tile** in all 24 baseline runs.
- 0 clips in the other 22 baseline runs: 343 ZH all, 343 EN Large, all 390, all 1024.
- 343 EN normal 1x also has 2 more names wider than the 97 px tile, but they sit in inner columns and overflow into the 14 px gap without clipping: `GALAXY CRUISER` +6.922 and `MONSTER TRUCK` +7.141. (`PHANTOM RACER` +8.141 and `AURORA WHALE` +1.375 are `secret` tier: on the release build a save that does not own them shows `???` on those tiles, so their names do not render; they were measured here only because the baseline run owned every ship. With those two owned, 4 names are wider.)
- 390 EN normal has the same 6 wider names and 0 clips (card has side margin); 1024 has 0 wider names.
- Baseline details: [before-summary.json](collection-343-clip/before-summary.json).

### Change

`src/ui/collection.ts` and `src/style.css` only (plus regression assertions in `tests/collection-filter-search.test.ts`):

1. `src/ui/collection.ts`: add `NARROW_TILE_NAME_WRAP = new Set(['Moss Mushroom', 'SOLAR PHOENIX'])`. `setTileName` toggles the class `col-tile__name--wrap` for those two names. The existing `TILE_NAME_BREAKS` / `<wbr>` for `GINGERBREAD` is kept unchanged.
   - Why no `<wbr>` for these two: both names already have a space to break at, and Chromium breaks at `<wbr>` even when `white-space: nowrap` is computed. Adding `<wbr>` made `Moss Mushroom` and `SOLAR PHOENIX` wrap at 390 normal text (not allowed). No `<wbr>` is added to them; their `textContent` and `innerHTML` stay exactly as baseline.
2. `src/style.css`: add one narrow rule:
   ```css
   @media (max-width: 360px) {
     .col-tile__name--wrap {
       white-space: normal;
       overflow-wrap: break-word;
     }
   }
   ```
   The Large-text wrap rule (`html[data-text-size='l'] .col-tile__name`) and base normal `white-space: nowrap` are unchanged.
3. Not changed: tile size (97 / 128), grid (3 x 97 + 14 gap / 5 x 128 + 13 gap), font family, font size (11 normal / 12.65 Large), next-star tile heights (160 / 136 / 152), duel variables (`--duel-action-h`, `--duel-result-action-h`), or any other screen.

### Before and after numbers

`Moss Mushroom` at 343x740 EN:

| Run | Before | After |
| --- | --- | --- |
| normal 1x | 1 line 100.141 px; clip right **3.141 px** | 2 lines `Moss` 32.125 / `Mushroom` 64.25; max line 64.25; clip **0**; overflow **-32.75 px** |
| normal 2x | 1 line 97.734 px; clip right **0.734 px** | 2 lines `Moss` 30.719 / `Mushroom` 63.406; max line 63.406; clip **0**; overflow **-33.594 px** |
| Large 1x | 2 lines 37 / 74.984 (unchanged) | 2 lines 37 / 74.984; clip 0 |

`SOLAR PHOENIX` at 343x740 EN:

| Run | Before | After |
| --- | --- | --- |
| normal 1x | 1 line 97.141 px; clip right **0.141 px** | 2 lines `SOLAR` 39.906 / `PHOENIX` 53.469; clip **0** |
| normal 2x | 1 line 98.156 px; clip right **1.156 px** | 2 lines `SOLAR` 40.172 / `PHOENIX` 54.375; clip **0** |
| Large 1x | 2 lines 46.75 / 65.234 (unchanged) | 2 lines 46.75 / 65.234; clip 0 |

At 390 EN normal `Moss Mushroom` is unchanged: 1 line 100.141 px, clip 0. At 1024 EN normal it is unchanged: 1 line 100.141 px inside 128 px, clip 0. Full geometry: [moss-solar-geometry.json](collection-343-clip/moss-solar-geometry.json).

### Full re-proof after fix (410 names x 24 runs)

| Runs | Names | Clipped | Name overlaps | Other overlaps | Wrapped |
| --- | ---: | ---: | ---: | ---: | ---: |
| 343x740 EN normal 1x | 410 | **0** | 0 | 0 | 2 |
| 343x740 EN normal 2x | 410 | **0** | 0 | 0 | 2 |
| 343x740 EN Large 1x / 2x | 410 each | **0** | 0 | 0 | 47 / 31 (unchanged) |
| 343x740 ZH normal/Large 1x/2x (4 runs) | 410 each | **0** | 0 | 0 | 0 |
| 390x844 EN normal 1x/2x | 410 each | **0** | 0 | 0 | 0 |
| 390x844 EN Large 1x/2x | 410 each | **0** | 0 | 0 | 47 / 31 (unchanged) |
| 390x844 ZH normal/Large 1x/2x (4 runs) | 410 each | **0** | 0 | 0 | 0 |
| 1024x768 all 8 runs (EN/ZH, normal/Large, 1x/2x) | 410 each | **0** | 0 | 0 | 0 |

- 343 EN normal 1x shows 2 names wider than 97 px on the release build: `GALAXY CRUISER` +6.922 and `MONSTER TRUCK` +7.141; they are unchanged from baseline and stay in the gap with clip 0. (`PHANTOM RACER` and `AURORA WHALE` are secret tier and show `???` until owned, so they add no wider names on the release build; see the baseline note above.) 390 EN normal keeps its baseline wider names (Moss and Solar unchanged at 100.141 / 97.141; clip 0).
- All 24 runs: 410 tiles, grid 3 x 97 px gap 14 px at 343/390 and 5 x 128 px gap 13 px at 1024, name font 11 px normal / 12.65 px Large, 0 page errors, 0 console errors.
- After summaries: [after-summary.json](collection-343-clip/after-summary.json).

### Normal text at 390 and 1024 is byte-identical to ba02fae

Full scroll sweep of the Collection list, normal text, hidden `#game`, animations/transitions off, deterministic Chromium raster flags (`--disable-gpu --force-color-profile=srgb --disable-lcd-text --font-render-hinting=none --hide-scrollbars`), grid-wrap viewport segments every `clientHeight - 60` px plus the last page:

| Run | Segments | Byte-identical PNG | Different | Scroll height / client height |
| --- | ---: | ---: | ---: | --- |
| 390x844 EN normal 1x | 77 | 77 | 0 | 19542 / 316 |
| 390x844 EN normal 2x | 77 | 77 | 0 | 19542 / 316 |
| 390x844 ZH normal 1x | 77 | 77 | 0 | 19542 / 316 |
| 390x844 ZH normal 2x | 77 | 77 | 0 | 19542 / 316 |
| 1024x768 EN normal 1x | 57 | 57 | 0 | 14009 / 307 |
| 1024x768 EN normal 2x | 57 | 57 | 0 | 14009 / 307 |
| 1024x768 ZH normal 1x | 57 | 57 | 0 | 14009 / 307 |
| 1024x768 ZH normal 2x | 57 | 57 | 0 | 14009 / 307 |
| **Total** | **536** | **536** | **0** | |

At 390 and 1024 normal text the narrow media rule does not match, computed `white-space` stays `nowrap`, and the name markup for `Moss Mushroom` / `SOLAR PHOENIX` has no `<wbr>` and is unchanged. Compare data: [normal-pixel-compare.json](collection-343-clip/normal-pixel-compare.json).

### Screenshots (before ba02fae -> after fix)

Row shots show the target row with its neighbours; screen shots show the full Collection view at the same scroll position. All files are under [docs/collection-343-clip](collection-343-clip).

| Run / name | Before | After |
| --- | --- | --- |
| 343x740 EN normal 1x, `Moss Mushroom` | [row](collection-343-clip/before/343x740-en-m-1x-moss-mushroom-row.png), [screen](collection-343-clip/before/343x740-en-m-1x-moss-mushroom-screen.png) | [row](collection-343-clip/after/343x740-en-m-1x-moss-mushroom-row.png), [screen](collection-343-clip/after/343x740-en-m-1x-moss-mushroom-screen.png) |
| 343x740 EN normal 1x, `SOLAR PHOENIX` | [row](collection-343-clip/before/343x740-en-m-1x-solar-phoenix-row.png), [screen](collection-343-clip/before/343x740-en-m-1x-solar-phoenix-screen.png) | [row](collection-343-clip/after/343x740-en-m-1x-solar-phoenix-row.png), [screen](collection-343-clip/after/343x740-en-m-1x-solar-phoenix-screen.png) |
| 343x740 EN normal 2x, `Moss Mushroom` | [row](collection-343-clip/before/343x740-en-m-2x-moss-mushroom-row.png) | [row](collection-343-clip/after/343x740-en-m-2x-moss-mushroom-row.png) |
| 343x740 EN normal 2x, `SOLAR PHOENIX` | [row](collection-343-clip/before/343x740-en-m-2x-solar-phoenix-row.png) | [row](collection-343-clip/after/343x740-en-m-2x-solar-phoenix-row.png) |
| 343x740 EN Large 1x, `Moss Mushroom` | [row](collection-343-clip/before/343x740-en-l-1x-moss-mushroom-row.png) | [row](collection-343-clip/after/343x740-en-l-1x-moss-mushroom-row.png) |
| 343x740 EN Large 1x, `SOLAR PHOENIX` | [row](collection-343-clip/before/343x740-en-l-1x-solar-phoenix-row.png) | [row](collection-343-clip/after/343x740-en-l-1x-solar-phoenix-row.png) |

### Gates (fix/collection-343-clip)

| Gate | Exit | Result |
| --- | --- | --- |
| `npx tsc --noEmit` | 0 | no errors |
| `NODE_OPTIONS=--max-old-space-size=4096 npx vitest run --maxWorkers=4 --testTimeout=15000` | 0 | 113 files passed, 1289 tests passed (88.19 s) |
| `npm run build` | 0 | 174 modules transformed, built in 2.74 s |
| `npm run release:check` | 1 | only the 6 legal placeholders: `{{CONTACT_EMAIL}}` and `{{GOVERNING_LAW}}` in `dist/privacy.html`, `dist/support.html`, `dist/terms.html` |
| `npm run boss4:check` | 0 | BOSS 04 ECHO CORE check passed |
| Help pages (production `dist`) | 0 | 26 EN + 26 ZH pages, 104 loads (390x844 and 1024x768), 0 bad |

### Limits of this round

- Headless Chromium only (Playwright), not a real iPhone, iPad or Safari.
- Checked 343x740, 390x844, 1024x768; EN and Simplified Chinese; normal and Large text; 1x and 2x DPR. Small text (0.92) was not re-walked.
- Normal-text pixel comparison covers 390x844 and 1024x768 normal text at 1x and 2x (EN/ZH). 343 normal text changes by design for the two clipped names.
- The 2x runs use the same CSS pixel layout with `deviceScaleFactor: 2`; measurements are CSS px.
- No real screen-reader run; no online quick-match or API path was exercised for this CSS/text change.
- The `max-width: 342px` layout was not re-walked; the fix applies at `max-width: 360px`, but only 343 is measured.
- Other screens that show these skin names (detail sheet, loot, shop) are unchanged.
