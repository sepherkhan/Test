# Collection skin tile name fit (1.0.1)

Follow-up to the second QA sign-off (`docs/QA-SIGNOFF-1.0.1-B.md`, `feb76d5`), which failed on `61ec2ab` for skin names overlapping at 390x844 EN Large text.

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
- 0 clipped text, 0 badge/star overlaps, all tap targets at least 44 px in all 9 baseline runs.

Raw baseline: [baseline-summary.json](collection-tile-name-fit-1.0.1/baseline-summary.json), all 410 widths: [baseline-390x844-en-l-names.json](collection-tile-name-fit-1.0.1/baseline-390x844-en-l-names.json).

## Change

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

Regression assertions added in `tests/collection-filter-search.test.ts`: Large-text wrap rule on `.col-tile__name`, normal rule still `nowrap`, and the box-anchored equipped badge.

## After numbers

### 390x844 EN Large (1x)

- **0 names wider than 97 px, 0 overlaps, 0 clipped text.**
- **43 names wrap to 2 lines** (max 2 lines). All 43 baseline-overflowing names now fit.
- Widest single line is 96.97 px (`Aurora Crown`, `Catcher Hoop`, `Sugar Dragon`, all on one line).
- Two worst names from the sign-off:
  - `MONSTER TRUCK`: two lines `MONSTER` (70.23 px) / `TRUCK` (48.75 px); max line 70.23 px, overflow **-26.77 px**.
  - `GALAXY CRUISER`: two lines `GALAXY` (56.48 px) / `CRUISER` (62.23 px); max line 62.23 px, overflow **-34.77 px**.
- One single long word, `GINGERBREAD`, breaks at a word-boundary overflow (`GINGERBREA` 93.48 px / `D` 10.75 px) instead of pushing out of the tile.
- Row height grows on wrapped rows from 116.19 to 131.38 px (+15.19), like the crate name fix. Tile box stays 97 x 97 px; grid stays 3 x 97 px, gap 14 px, width 319 px.

### Other runs (all 410 names each)

| Run | Before: names > content / overlaps | After: names > content / overlaps / wrapped | After: clipped / badge or star overlaps / taps < 44 px |
| --- | --- | --- | --- |
| 390x844 EN normal | 4 / 0 | 4 / 0 / 0 | 0 / 0 / 0 |
| 390x844 EN Large | 43 / 2 | 0 / 0 / 43 | 0 / 0 / 0 |
| 390x844 EN Large 2x | 28 / 1 | 0 / 0 / 28 | 0 / 0 / 0 |
| 390x844 ZH normal | 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 |
| 390x844 ZH Large | 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 |
| 1024x768 EN normal | 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 |
| 1024x768 EN Large | 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 |
| 1024x768 ZH normal | 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 |
| 1024x768 ZH Large | 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 |

- At 1024 Large, `MONSTER TRUCK` (123.72 px) and `GALAXY CRUISER` (123.47 px) already fit the 128 px content width and stay on one line. At 390 ZH Large the widest names are `月球侦察机` and `类星喷气机` at 63.75 px (fit).
- Tile/grid size unchanged in every run: 390 = 3 columns of 97 px, gap 14 px, width 319 px, box 97 x 97; 1024 = 5 columns of 128 px, gap 13 px, width 692 px, box 128 x 128. Max 2 lines in every run.
- Tap targets: 427 controls in each run (428 when a long name is selected), minimum 48 x 44 px, 0 below 44 px.
- 0 page errors, 0 console errors, 0 failed requests in all runs.
- Selected long-name check: with `ship-galaxy-cruiser` selected at 390 EN Large, its name wraps to 2 lines and `✓ Equipped` stays 4 px above its 97 px box bottom; 0 badge overlap, 0 name overlap. See [selected-long-name-check.json](collection-tile-name-fit-1.0.1/selected-long-name-check.json).

### Normal text is pixel-identical to baseline

- Layout geometry is identical before and after for all 410 names, boxes, names, state badges, stars, equipped badge, controls, grid and gridWrap in the 4 normal runs (`layoutGeometryDiffs: []`).
- With the moving `#game` canvas hidden and animations off, a full scroll sweep of the whole Collection list (4 normal runs, 311 overlapping segments at 1x) gave **311/311 byte-identical PNG segments** versus baseline, using deterministic Chromium flags (`--disable-gpu --force-color-profile=srgb --disable-lcd-text --font-render-hinting=none`).
- Raw: [normal-text-pixel-compare.json](collection-tile-name-fit-1.0.1/normal-text-pixel-compare.json).
- Normal-text note: at 390 EN normal the same 3 names still reach into the 14 px gap as baseline (`MONSTER TRUCK` 7.14 px, `GALAXY CRUISER` 6.92 px, `Moss Mushroom` 3.14 px; `SOLAR PHOENIX` 0.14 px). They do not touch, overlap or clip, and this is unchanged from baseline.

## Limits of the check

- Headless Chromium only (Playwright), not a real iPhone, iPad or Safari. No iOS standalone or safe-area device run.
- Sizes checked: 390x844 and 1024x768 at 1x CSS pixels, plus 390x844 EN Large at 2x DPR.
- Languages checked: English and Simplified Chinese.
- Large text = `html[data-text-size='l']`, `--text-scale: 1.15`. Small (0.92) was not re-walked.
- Measurements are CSS px from `getBoundingClientRect` and text `Range` line rects. Overlap = positive rectangle intersection area of visible text line boxes; clipping = text outside its own line box or clip region / CSS hidden or ellipsis.
- The normal pixel check freezes the moving background canvas and animations and uses deterministic raster flags; it proves the static UI pixels, not animated backgrounds.
- The 2x run was 390x844 EN Large only, as requested.
- The small-phone `max-width: 342px` layout was not re-walked; its old badge offset is kept.

## Screenshots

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

## Gates (on branch tip)

| Gate | Exit | Result |
| --- | --- | --- |
| `NODE_OPTIONS=--max-old-space-size=4096 npx vitest run --maxWorkers=4 --testTimeout=15000` | 0 | 113 files passed, 1289 tests passed (76.60 s) |
| `npm run build` | 0 | `tsc --noEmit` and `VITE_DEV_TOOLS=0 vite build` passed |
| `npm run release:check` | 1 | Only the 6 allowed placeholders: `{{CONTACT_EMAIL}}` and `{{GOVERNING_LAW}}` in `dist/privacy.html`, `dist/support.html`, `dist/terms.html` |

Gate summary: [gates.txt](collection-tile-name-fit-1.0.1/gates.txt). After numbers: [after-summary.json](collection-tile-name-fit-1.0.1/after-summary.json), all 410 after line widths: [after-390x844-en-l-names.json](collection-tile-name-fit-1.0.1/after-390x844-en-l-names.json).
