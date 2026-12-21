# Collection selected tile: Selected / Equipped badge overlap (1.0.1)

Follow-up to `docs/LARGE-TEXT-OVERFLOW-1.0.1.md`, where this pre-existing
overlap was observed and left unchanged.

Branch: `fix/collection-tile-badges-1.0.1`, based on
`origin/feature/release-merge` (`5bb382f`). No merge, no deploy, `main`
untouched.

## Defect

On the selected skin tile in Collection, `.col-tile__state` (`Selected` /
`已选中`) and `.col-tile__equipped` (`✓ Equipped` / `✓ 已装备`) were both
absolutely positioned at the top-left (`top: 2px; left: 2px` and
`top: 4px; left: 4px`). They drew on top of each other.

Reproduced on the first tile, `STARHOPPER` / `星跃火箭` (`ship-starhopper`), in
all 8 runs: 390x844 and 1024x768, EN and ZH, normal and Large text. At normal
text every selected tile has the same overlap; at Large text the equipped
pill is wider and moves further right.

| Run | Selected box | Equipped box | Overlap area | Share of Selected box covered | Share of Equipped box covered |
| --- | --- | --- | --- | --- | --- |
| 390 EN normal | 58 x 13.19 | 66 x 15.89 | 626.08 px2 | 81.8% | 59.7% |
| 390 EN Large | 58 x 13.19 | 73 x 17.38 | 626.64 px2 | 81.9% | 49.4% |
| 390 ZH normal | 43 x 13.19 | 48 x 15.89 | 458.38 px2 | 80.9% | 60.1% |
| 390 ZH Large | 43 x 13.19 | 51 x 17.38 | 458.79 px2 | 80.9% | 51.8% |
| 1024 EN normal | 58 x 13.19 | 66 x 15.89 | 626.64 px2 | 81.9% | 59.7% |
| 1024 EN Large | 58 x 13.19 | 73 x 17.38 | 626.08 px2 | 81.8% | 49.4% |
| 1024 ZH normal | 43 x 13.19 | 48 x 15.89 | 458.79 px2 | 80.9% | 60.1% |
| 1024 ZH Large | 43 x 13.19 | 51 x 17.38 | 458.79 px2 | 80.9% | 51.8% |

How bad for a player: worse than touching. The text itself overlaps by
39 x 7 px (EN) or 24 x 7 px (ZH). `Selected` sits on top (`z-index: 3`), so
most of the `✓ Equipped` label is covered and not readable; in the EN normal
tile only the end of `Equipped` is visible. In ZH both labels are drawn over
each other. At 390 EN the equipped pill also extends under the star icon
(`equipped` vs star path: 64.75 px2 normal, 128.05 px2 Large). At 1024 the star
is clear.

## Fix (CSS only)

`src/style.css`, `.col-tile__equipped`:

```css
.col-tile__equipped {
  position: absolute;
  /* Bottom-left inside the tile box, clear of the top-left state badge and the top-right star. */
  bottom: calc(8px + 1.4666667em);
  left: 4px;
  ...
}
```

- `Selected` stays at the top-left; `✓ Equipped` moves to the bottom-left of
  the tile box. The star stays top-right and the centred art is untouched.
- `1.4666667em` is the 11 px x 1.2 name line box measured in the equipped
  badge's 9 px font, so it scales with `--text-scale`: `8px` is the 4 px gap
  below the box plus the 4 px inset. The name is always one line, so the pill
  sits 4 px above the box bottom at normal and Large text.
- No markup change, no label text change, no motion, no grid or tile size
  change. `top: 4px` is removed.
- Regression assertion added in `tests/collection-filter-search.test.ts`:
  state badge stays top-left, equipped badge is bottom-left and has no `top`.

## Before / after measurements

Real builds (`VITE_DEV_TOOLS=1 npm run build`) served from `dist`, Chromium via
Playwright with the project fonts, seeded save (`owned` 4 skins, selected
`ship-starhopper`). CSS px from `getBoundingClientRect`. Raw data:
[measurements-before.json](collection-tile-badges-1.0.1/measurements-before.json),
[measurements-after.json](collection-tile-badges-1.0.1/measurements-after.json).

| Run | Equipped before | Equipped after | State vs Equipped overlap | Equipped vs star icon |
| --- | --- | --- | --- | --- |
| 390 EN normal | (39.5, 621.38) 66 x 15.89 | (39.5, 694.48) 66 x 15.89 | 626.08 -> 0 | 64.75 -> 0 |
| 390 EN Large | (39.5, 625.70) 73 x 17.38 | (39.5, 697.34) 73 x 17.38 | 626.64 -> 0 | 128.05 -> 0 |
| 390 ZH normal | (39.5, 620.13) 48 x 15.89 | (39.5, 693.23) 48 x 15.89 | 458.38 -> 0 | 0 -> 0 |
| 390 ZH Large | (39.5, 625.25) 51 x 17.38 | (39.5, 696.89) 51 x 17.38 | 458.79 -> 0 | 0 -> 0 |
| 1024 EN normal | (170, 530.08) 66 x 15.89 | (170, 634.19) 66 x 15.89 | 626.64 -> 0 | 0 -> 0 |
| 1024 EN Large | (170, 534.52) 73 x 17.38 | (170, 637.16) 73 x 17.38 | 626.08 -> 0 | 0 -> 0 |
| 1024 ZH normal | (170, 529.83) 48 x 15.89 | (170, 633.94) 48 x 15.89 | 458.79 -> 0 | 0 -> 0 |
| 1024 ZH Large | (170, 533.23) 51 x 17.38 | (170, 635.88) 51 x 17.38 | 458.79 -> 0 | 0 -> 0 |

The selected tile box, tile grid, tile height, name box, star box and all
open/star button boxes are identical before and after in every run
(390: 3 columns of 97 px, gap 14; 1024: 5 columns of 128 px, gap 13).

## Collection walk (after)

8 runs: 390x844 and 1024x768, EN and ZH, normal and Large text. Audited the
visible Collection screen: every text run compared by its real glyph box,
clipped-text check against clipping containers, all visible buttons/inputs.

- Page errors: 0 in all runs.
- Text overlaps: 0 in all runs (before: 1 in each run, the two tile badges).
- Tile badge/icon issues: 0 in all runs (before: 1 in each run).
- Clipped text: 0 in all runs.
- Tap targets: 0 visible controls below 44 px; smallest button is 48 x 44 px.
- Grid and tile geometry: unchanged. Selected tile labels intact:
  `Selected` / `✓ Equipped` at 390 and 1024 EN; `已选中` / `✓ 已装备` in ZH.

## Screenshots

All 8 runs, before and after, are in
[docs/collection-tile-badges-1.0.1/](collection-tile-badges-1.0.1/). Key tiles:

| Run | Before | After |
| --- | --- | --- |
| 390 EN normal | [tile](collection-tile-badges-1.0.1/before-390x844-en-m-tile.png) | [tile](collection-tile-badges-1.0.1/after-390x844-en-m-tile.png) |
| 390 EN Large | [tile](collection-tile-badges-1.0.1/before-390x844-en-l-tile.png) | [tile](collection-tile-badges-1.0.1/after-390x844-en-l-tile.png) |
| 390 ZH Large | [tile](collection-tile-badges-1.0.1/before-390x844-zh-l-tile.png) | [tile](collection-tile-badges-1.0.1/after-390x844-zh-l-tile.png) |
| 1024 EN normal | [tile](collection-tile-badges-1.0.1/before-1024x768-en-m-tile.png) | [tile](collection-tile-badges-1.0.1/after-1024x768-en-m-tile.png) |
| 1024 EN Large | [tile](collection-tile-badges-1.0.1/before-1024x768-en-l-tile.png) | [tile](collection-tile-badges-1.0.1/after-1024x768-en-l-tile.png) |
| 1024 ZH Large | [tile](collection-tile-badges-1.0.1/before-1024x768-zh-l-tile.png) | [tile](collection-tile-badges-1.0.1/after-1024x768-zh-l-tile.png) |

Full-screen after examples:
[390 EN normal](collection-tile-badges-1.0.1/after-390x844-en-m-screen.png),
[390 EN Large](collection-tile-badges-1.0.1/after-390x844-en-l-screen.png),
[1024 EN Large](collection-tile-badges-1.0.1/after-1024x768-en-l-screen.png),
[1024 ZH Large](collection-tile-badges-1.0.1/after-1024x768-zh-l-screen.png).
Every run also has `before-...-screen.png` and the other 4 `after-...-screen.png`.

## Gates

Run on `fix/collection-tile-badges-1.0.1` (logs in
[gates.txt](collection-tile-badges-1.0.1/gates.txt)):

- `NODE_OPTIONS=--max-old-space-size=4096 npx vitest run --maxWorkers=4 --testTimeout=15000`:
  exit 0, 113 test files passed, 1288 tests passed.
- `npm run build`: exit 0.
- `npm run release:check`: exit 1, only the 6 legal placeholders
  (`{{CONTACT_EMAIL}}`, `{{GOVERNING_LAW}}` in `privacy.html`, `support.html`,
  `terms.html`).

## Limits

- Measurements come from headless Chromium at 390x844 and 1024x768, 1x DPR,
  not from a physical iOS device. Large text is the game's Large setting
  (`--text-scale: 1.15`); the game does not follow iOS Dynamic Type.
- At 390 EN Large, 8 long skin names are wider than the 97 px tile box and
  extend into the 14 px gap (pre-existing, unchanged by this fix). They were
  not clipped and did not overlap another text run in the walk.
- The audit ignores the visually hidden star label (`.col-tile__star-label`,
  1 x 1 px, `clip-path: inset(50%)`) and content scrolled out of the grid
  viewport.
