# Large-text overflow fixes (1.0.1)

Follow-up to the independent QA sign-off on `cef468e` (`origin/feature/release-merge`).
Branch: `fix/large-text-overflow-1.0.1`. No merge, no deploy, `main` untouched.

## Defects and fixes

### 1. Crate tile name clipped (blocking)

Collection crate grid, `.col-crate-tile__name` had `white-space: nowrap`,
`overflow: hidden` and `text-overflow: ellipsis`.

`src/style.css`:

```css
.col-crate-tile__name {
  min-width: 0;
  overflow: visible;
  text-overflow: clip;
  white-space: normal;
  overflow-wrap: break-word;
  ...
}
```

- A crate name now wraps to a second line inside the tile.
- The tile grid, tile padding, claim button (48 px) and motion are unchanged.
- Tile height can grow (grid rows are auto), so the name never needs a smaller
  size: `NIGHT MARKET` and `CLOCK TOWER` wrap at the space and the row grows
  from 34.55 px to 48.38 px.
- At normal text every name still fits one line, so the layout does not change.

### 2. `CAMPAIGN` split mid-word (minor)

At 1024x768 EN Large text the 4-card Home row gave the title a 147 px box.
The card inherited `overflow-wrap: anywhere` from the Large-text wrap rule, so
`CAMPAIGN` broke as `CAMPAIG` / `N`.

`src/style.css`:

```css
html[data-text-size='l'] .mode-cards .mode-card__title,
html[data-text-size='l'] .mode-card-quick .mode-card__title {
  overflow-wrap: normal;
  word-break: keep-all;
}

@media (min-width: 720px) and (min-height: 560px) {
  html[data-text-size='l'] .mode-card--campaign .mode-card__title {
    font-size: min(calc(1.25rem * var(--text-scale)), 21px);
  }
}
```

- Mode card titles only break at word boundaries at Large text.
- In the narrow 4-card row the Campaign title is capped at 21 px (still 1 px
  above the 20 px normal size) so `CAMPAIGN` fits the 147 px content box on one
  line. The label text is unchanged; `战役` is unchanged and intact.

Regression assertions were added to `tests/crate-milestone-ui.test.ts` and
`tests/display-options.test.ts`.

## Before / after measurements

Real builds (`VITE_DEV_TOOLS=1 npm run build`) served from `dist`, Chromium via
Playwright with the project CJK fonts, seeded local save, screens at 100% and
Large (`--text-scale: 1.15`). CSS px from `getBoundingClientRect`,
`scrollWidth` / `clientWidth`, and text range line boxes. Raw data:
[measurements-verification.json](large-text-overflow-1.0.1/measurements-verification.json).

### Defect 1 - crate names (1024x768 EN Large, 1x)

| Name | Before | After |
| --- | --- | --- |
| `CLOCK TOWER` | box 108.00 x 15.19, scrollWidth 110 / clientWidth 108, 1 line, ellipsis clip | box 108.00 x 30.38, 2 lines (`CLOCK` / `TOWER`), scrollWidth 108 / clientWidth 108, tile h 48.38 |
| `NIGHT MARKET` | box 108.00 x 15.19, scrollWidth 116 / clientWidth 108, 1 line, ellipsis clip | box 108.00 x 30.38, 2 lines (`NIGHT` / `MARKET`), scrollWidth 108 / clientWidth 108, tile h 48.38 |

At 2x (the QA measurement):

| Name | Before | After |
| --- | --- | --- |
| `NIGHT MARKET` | box 109.16, scrollWidth 111 / clientWidth 109, clipped | box 109.16 x 30.38, 2 lines, scrollWidth 109 / clientWidth 109, tile h 48.38 |
| `CLOCK TOWER` | box 105.56, scrollWidth 106 / clientWidth 106, 1 line (fits at 2x) | box 105.56 x 15.19, 1 line, scrollWidth 106 / clientWidth 106, tile h 48.38 (same row as `NIGHT MARKET`) |

All 41 crate names:

| Run | Before clipped names | After clipped names |
| --- | --- | --- |
| 1024x768 EN Large 1x | 2 (`CLOCK TOWER`, `NIGHT MARKET`) | 0 (both wrap to 2 lines) |
| 1024x768 EN Large 2x | 1 (`NIGHT MARKET`) | 0 (`NIGHT MARKET` wraps to 2 lines) |
| Other 14 runs (390/1024, EN/ZH, normal/Large, 1x/2x) | 0 | 0 |

Grid unchanged in every run: 390x844 = 2 columns, 366 px, gap 8; 1024x768 =
4 columns, 692 px, gap 8; 41 tiles. Tap targets unchanged: all buttons are at
least 44 px tall on Home and Collection before and after; Collection button
boxes are identical; Home buttons are identical except the mode cards at
1024x768 EN Large, which shrink from 210.48 to 188.77 px tall because the
Campaign card no longer needs two title lines (width 181 px unchanged, still
above 44 px). At normal text all title boxes, crate tile boxes, grid boxes and
buttons are identical before and after.

### Defect 2 - Home `CAMPAIGN` (1024x768 EN Large)

| | Before | After |
| --- | --- | --- |
| Font size | 23 px | 21 px |
| Title box | 147.00 x 48.28 | 137.45 x 22.05 (138.34 x 22.05 at 2x) |
| Lines | 2 (`CAMPAIG` / `N`) | 1 (`CAMPAIGN`) |
| scrollWidth / clientWidth | 147 / 147 | 137 / 137 (138 / 138 at 2x) |
| Clipped | no (but word split) | no |

`战役` at 1024x768 ZH Large: 21 px, box 45.38 x 22.05, 1 line, intact. At
390x844 `CAMPAIGN` stays 20.7 px on one line (128.02 x 21.73), unchanged.

### Walk results (after build)

16 runs: 390x844 and 1024x768, EN and ZH, normal and Large, at 1x and 2x.

- 0 page errors.
- 0 clipped text boxes on Home and Collection; 0 clipped crate names.
- `CAMPAIGN` and `战役` each render on one line, unclipped, in every run.
- No new overlapping text. One pre-existing overlap on the selected Collection
  skin tile (`Selected` and `✓ Equipped`, EN and ZH) is present before and
  after and at normal text; it is outside this change. At 390x844 EN Large 1x
  the audit also sees two long skin names overlapping, identical before and
  after.

## Screenshots

`docs/large-text-overflow-1.0.1/`:

- Home, 1024x768 EN Large 1x:
  [before](large-text-overflow-1.0.1/home-1024x768-en-l-before-1x.png) /
  [after](large-text-overflow-1.0.1/home-1024x768-en-l-after-1x.png)
- Collection crate tiles, 1024x768 EN Large 1x:
  [before](large-text-overflow-1.0.1/collection-tiles-1024x768-en-l-before-1x.png) /
  [after](large-text-overflow-1.0.1/collection-tiles-1024x768-en-l-after-1x.png)
- Collection crate tiles, 1024x768 EN Large 2x:
  [before](large-text-overflow-1.0.1/collection-tiles-1024x768-en-l-before-2x.png) /
  [after](large-text-overflow-1.0.1/collection-tiles-1024x768-en-l-after-2x.png)
- After walk, 390x844 EN Large:
  [Home](large-text-overflow-1.0.1/home-390x844-en-l-after.png) /
  [crate tiles](large-text-overflow-1.0.1/collection-tiles-390x844-en-l-after.png)
- After walk, 390x844 ZH Large:
  [Home](large-text-overflow-1.0.1/home-390x844-zh-l-after.png) /
  [crate tiles](large-text-overflow-1.0.1/collection-tiles-390x844-zh-l-after.png)
- After walk, 1024x768 ZH Large:
  [Home](large-text-overflow-1.0.1/home-1024x768-zh-l-after.png) /
  [crate tiles](large-text-overflow-1.0.1/collection-tiles-1024x768-zh-l-after.png)

## Gates

Run on `fix/large-text-overflow-1.0.1` (log: [gates.txt](large-text-overflow-1.0.1/gates.txt)):

- `NODE_OPTIONS=--max-old-space-size=4096 npx vitest run --maxWorkers=4 --testTimeout=15000`:
  exit 0, 113 test files passed, 1287 tests passed.
- `npm run build`: exit 0.
- `npm run release:check`: exit 1, only the 6 legal placeholders
  (`{{CONTACT_EMAIL}}`, `{{GOVERNING_LAW}}` in `privacy.html`, `support.html`,
  `terms.html`).

## Limits

- Measurements come from headless Chromium at the two viewports, not from a
  physical iOS device.
- Large text here is the game's Large setting (`--text-scale: 1.15`). The game
  does not follow iOS Dynamic Type / Accessibility larger text.
- The pre-existing `Selected` / `✓ Equipped` badge overlap was observed, not
  changed.
