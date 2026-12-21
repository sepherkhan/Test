PASS

# QA sign-off 1.0.1-C — third and final independent release walk

Date: 2026-12-21
Commit tested: `91165d2be196c02c3ce7cf9848856e5e756b741a` (`origin/feature/release-merge`, merge of `61ec2ab` + `fix/collection-tile-name-fit` `5f2c63e`)
Branch: `qa/signoff-1.0.1-c` (cut from `91165d2`)
Result: **PASS — no defect found.**

The two named overlaps from sign-off B are 0 px² now. All 410 names pass in 18 Collection runs: 0 overlaps with the next tile, 0 clipped names, 0 overlap with the state badge, the equipped badge or the painted star. The equipped pill is exactly 4.00 px above the tile box bottom in every run, wrapped and unwrapped. The Selected / Equipped badges do not overlap each other, the name or the star. No regression was seen outside Collection. Gates pass, with only the 6 allowed legal placeholders.

No app source was changed. No fix was made in this job. No merge, no deploy. `main` is not touched.

## 1. Gates (on `91165d2`)

| Gate | Command | Exit | Result |
| --- | --- | --- | --- |
| Unit / UI tests | `NODE_OPTIONS=--max-old-space-size=4096 npx vitest run --maxWorkers=4 --testTimeout=15000` | 0 | 113 test files passed, 1289 tests passed, 88.83 s |
| Release build | `npm run build` | 0 | `VITE_DEV_TOOLS=0`; `dist/index.html` has `<meta name="neon-build-dev-tools" content="off">`; `__neonDodge` is absent from `dist/assets/*.js`; built in 2.63 s |
| Release strings | `npm run release:check` | 1 | Only the 6 allowed legal placeholders: `{{CONTACT_EMAIL}}` and `{{GOVERNING_LAW}}` in `dist/privacy.html`, `dist/support.html`, `dist/terms.html` |
| BOSS 4 gate | `npm run boss4:check` | 0 | "BOSS 04 ECHO CORE check passed." |
| Help pages | `plans/signoff-1.0.1-c/help-check.mjs` on the release build | 0 | 26 EN + 26 ZH = 52 pages. Loaded at 390x844 and 1024x768: 104/104 page loads pass (status 200, title, `h1`, main text, no horizontal overflow, no visible placeholder token, back link visible in viewport, `html.lang` matches EN/ZH). 0 console errors, 0 failed requests, 0 HTTP >= 400 |

Note: `npm run release:check` runs `npm run build:app` first and replaces `dist/` with the Capacitor build. After the gates I ran `npm run build` again (exit 0) and served that web release build for every browser check. `dist/sw.js` `VERSION = '82ddc0a4d92eab6f'`; local staging used `82ddc0a4d92eab60`.

### Merge diff (scope)

`git diff --stat 61ec2ab 91165d2`: product files changed are only `src/style.css` (+20/-2), `src/ui/collection.ts` (+19), `tests/collection-filter-search.test.ts` (+22/-1). The rest is docs and screenshots (`docs/COLLECTION-TILE-NAME-FIT-1.0.1.md`, `docs/collection-tile-name-fit-1.0.1/`). No other product file changed.

## 2. Build and method

- Tested commit: `91165d2be196c02c3ce7cf9848856e5e756b741a`. Branch: `qa/signoff-1.0.1-c`. `git ls-remote` confirmed `origin/feature/release-merge` = `91165d2` before the branch was cut.
- Real release build served from `dist/` by the local QA server at `http://127.0.0.1:4180`. `/api/*` returned local 200 JSON.
- Browser: Playwright headless Chromium (limit: no real device; see section 11). Viewports: phone `390x844` (mobile + touch) and iPad `1024x768`. Languages: EN and ZH. Text sizes: normal (`html[data-text-size='m']`, `--text-scale: 1`) and Large (`html[data-text-size='l']`, `--text-scale: 1.15`), set through Settings (`#set-text-m` / `#set-text-l`).
- Collection check (`col-check.mjs`): Collection was scrolled until it reported "Showing 410 of 410". All 410 `.col-tile` cells were measured from element rects, per-character text range rects (line boxes) and path `getBBox` screen rects (painted star). Same text-box method as sign-off B, so before/after numbers compare directly. Overlap = positive intersection area of two rects (report threshold 0.01 px²). A name is clipped when a text line passes outside an `overflow: hidden/clip` ancestor, is ellipsised, or leaves its own tile cell. Name-vs-next-tile = name text box against every other `.col-tile` cell and every other `.col-tile__box`. Name-vs-badge/star = every name text box against every tile's state box, state text, equipped box, equipped text, painted star path box and star button box.
- Selected-tile skin: seeded save `skin` field. Default `ship-starhopper` (first tile). Extra runs select `ship-galaxy-cruiser`, `car-monster-truck` or `xmas-gingerbread` to put the equipped pill on a wrapped or tall tile and on another row.
- Outside-Collection walk (`regress-walk.mjs`): Settings, Home, Shop, crate sheet (VOLCANO), crate open (OPEN 1, 50 SPARKS, spin, skip to reveal, Done), Campaign level list, Intro, playing HUD, Pause menu. One screenshot, one text/overlap audit and one tap-target pass per screen. Tap targets = every visible enabled `button`, `a[href]`, `input`, `select`, `textarea`, `[role=button|tab|switch|checkbox]` in the screen root.
- Results card (`result-card.mjs`): Campaign level 60 fail card, reached by play, with a real waiting service worker. Bar size, hit points, gap to card, and one real tap (counts document navigations and main-frame `framenavigated`).
- Help pages: every `dist/help/*.html` (26) and `dist/help/zh/*.html` (26) loaded directly at both sizes.

### Runs done

| Group | Runs | What |
| --- | --- | --- |
| Gates | 5 | vitest, build, release:check, build again, boss4:check; plus the help-page check |
| Collection (`col-check`) | 18 | 8 matrix runs (390/1024 × EN/ZH × normal/Large) + 2 DPR-2 runs (390 EN Large, 1024 EN Large) + 8 selected-skin runs (4 sizes × EN/ZH Large with `ship-galaxy-cruiser`; 390 EN Large 2x with `ship-galaxy-cruiser`; 390 EN Large with `car-monster-truck`; 390 EN normal with `ship-galaxy-cruiser`; 1024 EN Large with `xmas-gingerbread`) |
| Outside Collection (`regress-walk`) | 8 | 390/1024 × EN/ZH × normal/Large |
| Results card (`result-card`) | 8 | 390/1024 × EN/ZH × normal/Large |
| Help pages | 2 sizes | 52 pages × 2 = 104 loads |

## 3. Former overlaps from sign-off B — 0 px² now

Before = sign-off B on `61ec2ab` at 390x844 EN Large, `GALAXY CRUISER` vs `NOVA TITAN` **7.22 x 15 px = 108.30 px²** and `MONSTER TRUCK` vs `GOLDEN GT` **6.09 x 15 px = 91.35 px²** (2x DPR: `GALAXY CRUISER` vs `NOVA TITAN` 1.17 x 15 px = 17.55 px²). After = `91165d2`, same method:

| Run | Pair | Before (61ec2ab) | After (91165d2) | Lines after | Clearance between the two name boxes |
| --- | --- | --- | --- | --- | --- |
| 390x844 EN Large (1x) | `GALAXY CRUISER` vs `NOVA TITAN` | 7.22 x 15 px, 108.30 px² | **0 x 15 px, 0 px²** | `GALAXY` 56.48 / `CRUISER` 62.23; `NOVA TITAN` one line 86.48 | 36.64 px |
| 390x844 EN Large (1x) | `MONSTER TRUCK` vs `GOLDEN GT` | 6.09 x 15 px, 91.35 px² | **0 x 15 px, 0 px²** | `MONSTER` 70.23 / `TRUCK` 48.75; `GOLDEN GT` one line 83.73 | 34.02 px |
| 390x844 EN Large (2x) | `GALAXY CRUISER` vs `NOVA TITAN` | 1.17 x 15 px, 17.55 px² | **0 x 15 px, 0 px²** | `GALAXY` 55.39 / `CRUISER` 59.69; `NOVA TITAN` one line 82.91 | 39.71 px |
| 390x844 EN Large (2x) | `MONSTER TRUCK` vs `GOLDEN GT` | 0 (no overlap at 2x in B) | 0 px² | `MONSTER` 68.23 / `TRUCK` 46.44; `GOLDEN GT` one line 79.80 | 36.98 px |
| 1024x768 EN Large (1x) | `GALAXY CRUISER` vs `NOVA TITAN` | 0 | 0 px² | one line each | 36.02 px |
| 1024x768 EN Large (1x) | `MONSTER TRUCK` vs `GOLDEN GT` | 0 | 0 px² | one line each | 37.27 px |
| 390x844 EN normal | `GALAXY CRUISER` vs `NOVA TITAN` | 0 | 0 px² | one line each (normal text stays on one line) | 18.67 px |
| 390x844 EN normal | `MONSTER TRUCK` vs `GOLDEN GT` | 0 | 0 px² | one line each | 20.34 px |

Both names stay inside their own 97 px tile cell at Large text in every run (1x and 2x). No overlap with any other tile cell or painted box in any run (`nameVsOtherTile = 0`).

`GINGERBREAD`: `textContent` is `GINGERBREAD`, the `<wbr>` is present, and the element is 2 lines at 390 EN Large: `GINGER` 55.48 px / `BREAD` 48.75 px at 1x (52.89 / 47.02 at 2x). At 390 EN normal it stays one line (86.59 px, `white-space: nowrap`). At 1024 EN Large it stays one line (104.23 px; it fits the 128 px content width).

Screenshots: see section 8.

## 4. All 410 names — 18 runs

Every run loaded "Showing 410 of 410" and measured 410 names. Checks passed 552/552 across the 18 runs.

| Run | Checks | Wrapped | Max lines | Name-name overlaps | Name vs other tile | Clipped | Name vs badge/star | Names past own cell | Pill offset (px above box bottom) | Taps (count / min) | Taps < 44 px |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| `390x844-en-m` | 32/32 | 0 | 1 | 0 | 0 | 0 | 0 | 3 | 4.00 | 424 / 48x44 | 0 |
| `390x844-en-l` | 32/32 | 43 | 2 | 0 | 0 | 0 | 0 | 0 | 4.00 | 424 / 48x44 | 0 |
| `390x844-en-l-2x` | 32/32 | 28 | 2 | 0 | 0 | 0 | 0 | 0 | 4.00 | 424 / 48x44 | 0 |
| `390x844-zh-m` | 28/28 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 4.00 | 424 / 48x44 | 0 |
| `390x844-zh-l` | 27/27 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 4.00 | 424 / 48x44 | 0 |
| `1024x768-en-m` | 34/34 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 4.00 | 424 / 48x44 | 0 |
| `1024x768-en-l` | 32/32 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 4.00 | 424 / 48x44 | 0 |
| `1024x768-en-l-2x` | 32/32 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 4.00 | 424 / 48x44 | 0 |
| `1024x768-zh-m` | 28/28 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 4.00 | 424 / 48x44 | 0 |
| `1024x768-zh-l` | 27/27 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 4.00 | 424 / 48x44 | 0 |
| `390x844-en-m-sel-ship-galaxy-cruiser` | 32/32 | 0 | 1 | 0 | 0 | 0 | 0 | 3 | 4.00 | 425 / 48x44 | 0 |
| `390x844-en-l-sel-ship-galaxy-cruiser` | 33/33 | 43 | 2 | 0 | 0 | 0 | 0 | 0 | 4.00 | 425 / 48x44 | 0 |
| `390x844-en-l-2x-sel-ship-galaxy-cruiser` | 33/33 | 28 | 2 | 0 | 0 | 0 | 0 | 0 | 4.00 | 425 / 48x44 | 0 |
| `390x844-en-l-sel-car-monster-truck` | 32/32 | 43 | 2 | 0 | 0 | 0 | 0 | 0 | 4.00 | 425 / 48x44 | 0 |
| `390x844-zh-l-sel-ship-galaxy-cruiser` | 27/27 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 4.00 | 425 / 48x44 | 0 |
| `1024x768-en-l-sel-ship-galaxy-cruiser` | 32/32 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 4.00 | 425 / 48x44 | 0 |
| `1024x768-en-l-sel-xmas-gingerbread` | 32/32 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 4.00 | 425 / 48x44 | 0 |
| `1024x768-zh-l-sel-ship-galaxy-cruiser` | 27/27 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 4.00 | 425 / 48x44 | 0 |

Details:

- **390 EN normal**: 3 names are wider than their own 97 px cell and reach into the 14 px column gap: `MONSTER TRUCK` +7.14 px, `GALAXY CRUISER` +6.92 px, `Moss Mushroom` +3.14 px (`SOLAR PHOENIX` +0.14 px, under the 0.5 px report threshold). This is the unchanged baseline behaviour (same numbers in `docs/COLLECTION-TILE-NAME-FIT-1.0.1.md`): no overlap with the next tile (tightest clearance 6.86 px), no clipping, no ellipsis. Normal text keeps `white-space: nowrap`.
- **390 EN Large**: 0 names leave their cell. Tightest name-to-next-tile clearance is 14.02 px (the 14 px column gap). 43 names wrap to 2 lines (28 at 2x); no name is more than 2 lines. Longest single line is 96.97 px (`Aurora Crown`, `Catcher Hoop`, `Sugar Dragon`, all one line).
- **1024 EN Large**: 0 names wrap; tightest name-to-next-tile clearance 15.14 px (128 px tiles, 13 px gap). `MONSTER TRUCK` (123.72 px) and `GALAXY CRUISER` (123.47 px) fit the 128 px content width.
- **ZH**: widest name 63.75 px at 390 Large (`银河巡洋舰`, `迅捷迅猛龙`, `苔藓史莱姆`, `花园守护者`); 0 wrapped, 0 overlaps, 0 clipped.
- **Grid and tiles unchanged**: 390 = 3 columns of 97 px, gap 14 px, painted box 97 x 97 px in every run; 1024 = 5 columns of 128 px, gap 13 px, painted box 128 x 128 px. Row height grows only on wrapped rows / rows with a hidden-skin tag line: 390 EN Large rows are 116.19 / 131.38 / 131.56 px (normal: 114.19 / 128.08); 1024 EN Large rows are 147.19 / 162.56 px (normal: 145.19 / 159.08).
- **Name vs state badge / equipped badge / painted star**: 0 overlaps of any kind in all 18 runs (every one of the 410 name text boxes against the state box and text, the equipped box and text, the 24.64 px star path box and the star button box on the selected tile).
- **Collection audits**: 0 text/clipping/overlap issues at Collection top and at the selected tile in all 18 runs.
- **Collection taps**: 424 controls (425 with a different skin selected), minimum 48 x 44 px, 0 below 44 px in every run.
- **Console/network**: 0 page errors, 0 console errors, 0 failed requests, 0 HTTP >= 400 in all 18 runs.

## 5. Equipped pill offset — exactly 4 px above the box bottom

The equipped pill exists on one tile per page (the selected tile). Measured in every Collection run as `col-tile__box.bottom - equipped.bottom` and `equipped.left - col-tile__box.left`:

| Case | Tile / box (px) | Pill (px) | Offset above box bottom | Offset from box left | Tile is taller than box? |
| --- | --- | --- | ---: | ---: | --- |
| 390x844 EN Large, selected `ship-starhopper` (1x) | tile 131.38 tall, box 97 x 97 | 73 x 17.37 | **4.00** | 4.00 | yes (+34.38) |
| 390x844 EN Large, selected `ship-galaxy-cruiser` (1x, **2-line name**) | tile 131.38 tall, box 97 x 97 | 73 x 17.37 | **4.00** | 4.00 | yes (+34.38) |
| 390x844 EN Large, selected `ship-galaxy-cruiser` (2x, **2-line name**) | tile 131.38 tall, box 97 x 97 | 76.89 x 17.37 | **4.00** | 4.00 | yes (+34.38) |
| 390x844 EN Large, selected `car-monster-truck` (1x, **2-line name**) | tile 131.38 tall, box 97 x 97 | 73 x 17.37 | **4.00** | 4.00 | yes (+34.38) |
| 390x844 EN normal, selected `ship-galaxy-cruiser` (1x, one line) | tile 114.19 tall, box 97 x 97 | 73 x 17.37 | **4.00** | 4.00 | yes (+17.19) |
| 390x844 ZH Large, selected `ship-starhopper` / `ship-galaxy-cruiser` | tile 116.19 tall, box 97 x 97 | 51 x 17.38 | **4.00** | 4.00 | yes (+19.19) |
| 1024x768 EN Large, selected `ship-starhopper` | tile 147.19 tall, box 128 x 128 | 73 x 17.38 | **4.00** | 4.00 | yes (+19.19) |
| 1024x768 EN Large, selected `ship-galaxy-cruiser` (1x) | tile 162.56 tall, box 128 x 128 | 73 x 17.38 | **4.00** | 4.00 | yes (+34.56) |
| 1024x768 EN Large, selected `xmas-gingerbread` (1x) | tile 147.19 tall, box 128 x 128 | 73 x 17.38 | **4.00** | 4.00 | yes (+19.19) |
| 1024x768 ZH Large, selected `ship-starhopper` / `ship-galaxy-cruiser` | tile 147.19 / 162.56 tall, box 128 x 128 | 51 x 17.37 | **4.00** | 4.00 | yes (+19.19 / +34.56) |
| All 18 runs (8 matrix + 10 selected-skin / DPR-2) | 97 x 97 or 128 x 128 box | 51–76.89 x 17.37–17.38 | **4.00** | 4.00 | yes in all 18 |

**Worst measured offset: 4.00 px above the box bottom in every run; worst deviation from 4 px = 0.00 px.** The pill is never on or inside the wrapped name, never below the box bottom, and always inside the tile. In the tallest measured tile (162.56 px, 1024 EN Large row with a hidden-skin tile, 128 px box), the pill is still 4.00 px above the box bottom. In the 2-line-name tiles (131.38 px, 97 px box), the tile is 34.38 px taller than the box, and the pill is still 4.00 px above the box bottom (the name text starts below the pill with an 8.00 px gap).

## 6. Selected tile: `Selected` / `已选中` and `✓ Equipped` / `✓ 已装备`

Both badges are visible on the selected tile in all 18 runs; both texts sit inside their own badge boxes and both badges sit inside the tile; neither is clipped. All measured overlap areas are 0 px².

Clearances in CSS px (gap between the two rects; 0 px² means no intersection):

| Pair | 390x844 EN Large (1x) | 390x844 min over all 18 runs | 1024x768 EN Large | Overlap area |
| --- | --- | --- | --- | --- |
| `Selected` badge box vs `✓ Equipped` badge box | 60.44 px (vertical) | 60.43 px (390 ZH Large) | 91.44 px (vertical) | 0 px² |
| `Selected` text vs `✓ Equipped` text | 64.63 px (vertical) | 64.62 px (390 ZH Large) | 95.62 px (EN) / 95.63 px (ZH) | 0 px² |
| `Selected` badge box vs painted star (`path` box) | 0.15 px (vertical; 4.2 px horizontal overlap) | 0.14 px (390 EN Large `car-monster-truck`; 390 ZH Large 0.14 px) | 26.80 px (horizontal) | 0 px² |
| `Selected` text vs painted star | 2.34 px (vertical) | 2.33 px | 30.80 px (horizontal) | 0 px² |
| `✓ Equipped` badge box vs painted star | 35.65 px (vertical) | 35.65 px (390, 2x run) | 66.65 px (vertical) | 0 px² |
| `✓ Equipped` text vs painted star | 37.65 px (vertical) | 37.65 px | 68.65 px (vertical) | 0 px² |
| `✓ Equipped` badge box vs skin name text | 8.00 px (vertical) | 8.00 px | 8.00 px (vertical) | 0 px² |
| `Selected` badge box vs skin name text | 85.81 px (vertical) | 85.81 px | 116.81 px (vertical; 1024 ZH Large) | 0 px² |
| `✓ Equipped` badge box vs tile art canvas | 3.13 px (vertical) | 3.12 px (390 ZH Large) | 18.63 px (vertical) | 0 px² |
| `Selected` badge box vs tile art canvas | 9.31 px (vertical) | 9.31 px | 24.81 px (vertical) | 0 px² |
| Star button 48 px tap box vs `Selected` badge box | 15 x 11.19 px overlap = 167.85 px² (tap halo only; see section 9) | 167.85 px² at 1x, 168.75 px² at 2x; 0 px² at 1024 | 0 px² (16 px horizontal gap) | tap halo only |

Badge sizes at 1x: `Selected` box 58 x 13.19 px (ZH `已选中` 43 x 13.19 px); `✓ Equipped` pill 73 x 17.38 px (ZH `✓ 已装备` 51 x 17.38 px); painted star 26.4 x 24.64 px. The selected wrapped-name tile (`GALAXY CRUISER` at 390 EN Large, 2 lines) has the same clearances: `Selected` box vs `✓ Equipped` box 60.44 px, state box vs painted star 0.15 px, equipped box vs name text 8.00 px, all 0 px² overlap.

The tightest selected-tile clearance is 0.14 px: the bottom edge of the `Selected` badge box to the top edge of the painted star path box at 390x844 at Large text (ZH `已选中` 0.14 px; EN `Selected` 0.15 px; 2x DPR 0.15 px). The two boxes do not touch or overlap (0 px²). The `Selected` text itself is 2.33–2.34 px from the star path at 390.

Screenshots: section 8.

## 7. Regressions outside Collection

### 7.1 Walk: Settings, Home, Shop, crate open, Campaign level list, Pause menu

8 runs: 390x844 and 1024x768 × EN and ZH × normal and Large. Each run opens Settings (sets text size), Home, Shop, the VOLCANO crate sheet, opens one crate (OPEN 1 · 50; spin → skip → reveal card → Done), the Campaign level list, level 1 Intro, the playing HUD, and the Pause menu. Screens audited: Settings, Home, Shop, crate sheet, crate reveal, Levels, Intro, playing HUD, Pause (9 screens + taps on the spin view).

| Run | Checks | Tap targets measured | Min tap target | Taps < 44 px | Audit issues | Crate open (balance 5,020 → 4,970) |
| --- | --- | ---: | --- | ---: | ---: | --- |
| `390x844-en-m` | 5/5 | 225 | 44x44 | 0 | 0 | `Ember Spark` (UNCOMMON · VOLCANO CRATE), NEW SKIN |
| `390x844-en-l` | 5/5 | 225 | 44x44 | 0 | 0 | `Caldera King` (RARE · VOLCANO CRATE), NEW SKIN |
| `390x844-zh-m` | 5/5 | 225 | 44x44 | 0 | 0 | `熔岩流` (精良 · 火山宝箱), 新皮肤 |
| `390x844-zh-l` | 5/5 | 225 | 44x44 | 0 | 0 | `灰烟` (普通 · 火山宝箱), 新皮肤 |
| `1024x768-en-m` | 5/5 | 223 | 44x44 | 0 | 0 | `Caldera King` (RARE · VOLCANO CRATE), NEW SKIN |
| `1024x768-en-l` | 5/5 | 223 | 44x44 | 0 | 0 | `Ember Spark` (UNCOMMON · VOLCANO CRATE), NEW SKIN |
| `1024x768-zh-m` | 5/5 | 223 | 44x44 | 0 | 0 | `石堆` (普通 · 火山宝箱), 新皮肤 |
| `1024x768-zh-l` | 5/5 | 223 | 44x44 | 0 | 0 | `火山王` (稀有 · 火山宝箱), 新皮肤 |

- Checks per run: text size applied (`m` scale 1, `l` scale 1.15); crate reveal name present; reveal tier present; balance changed (5,020 → 4,970, −50); 0 tap targets below 44 px.
- Minimum tap target per screen in all 8 runs (smallest width x smallest height over the 8 runs): Settings 44 x 44 (24 controls), Home 44 x 44 (16), Shop 48 x 44 (48), crate sheet 44 x 44 (16), crate spin 100 x 44 (1), crate reveal 236 x 48 (4), Levels 48 x 48 (102), Intro 48 x 48 (3), playing HUD 48 x 48 (2 on 1024, 4 on 390), Pause 44 x 44 (7). 0 controls below 44 px in any screen or run.
- 0 text/clipping/overlap audit issues on every walked screen in all 8 runs (the crate spin view is a moving wheel strip and was checked for taps only, not text overlap).
- Pause menu text observed: EN `Paused · Your run is safe. … Resume · Restart · QUIT · SHOP · SETTINGS · SOUND: ON`; ZH `已暂停 · 你的成绩已保存。 … 继续 · 重新开始 · 退出 · 商店 · 设置 · 声音：开`.
- Crate open works at normal and Large text, both sizes, both languages: sheet title `VOLCANO` / `火山宝箱`, single open goes straight to the spin then the reveal card (no confirm dialog for 1 crate), reveal card and Done button are readable with 0 audit issues.
- 0 page errors, 0 console errors, 0 failed requests, 0 HTTP >= 400 in all 8 runs.

### 7.2 Results card (Campaign level 60 fail card, waiting update bar, tap reload)

8 runs: 390x844 and 1024x768 × EN and ZH × normal and Large. Each run has 21 checks (20 applicable on 390 plus the 1024-only Home-scroll check; 21 applicable on 1024). All pass in every run.

| Run | Checks | Bar size and position | Gap below card | Bar/card overlap | Hit points on bar | Tap: document reloads / `framenavigated` | Lands on Home | Bar hidden after |
| --- | --- | --- | ---: | ---: | --- | --- | --- | --- |
| 390x844 EN Large | 20/20 (+1 N/A) | 370 x 44 @ 788–832 | 111.8 px | 0 | 9/9 | 1 / 1 | `menu` | yes |
| 390x844 EN normal | 20/20 (+1 N/A) | 370 x 44 @ 788–832 | 108.3 px | 0 | 9/9 | 1 / 1 | `menu` | yes |
| 390x844 ZH Large | 20/20 (+1 N/A) | 370 x 44 @ 788–832 | 101.2 px | 0 | 9/9 | 1 / 1 | `menu` | yes |
| 390x844 ZH normal | 20/20 (+1 N/A) | 370 x 44 @ 788–832 | 99.1 px | 0 | 9/9 | 1 / 1 | `menu` | yes |
| 1024x768 EN Large | 21/21 | 760 x 44 @ 712–756 | 36.4 px | 0 | 9/9 | 1 / 1 | `menu` | yes |
| 1024x768 EN normal | 21/21 | 760 x 44 @ 712–756 | 33.4 px | 0 | 9/9 | 1 / 1 | `menu` | yes |
| 1024x768 ZH Large | 21/21 | 760 x 44 @ 712–756 | 23.9 px | 0 | 9/9 | 1 / 1 | `menu` | yes |
| 1024x768 ZH normal | 21/21 | 760 x 44 @ 712–756 | 22.6 px | 0 | 9/9 | 1 / 1 | `menu` | yes |

In every run: bar text `Update ready. Tap to restart.` / `更新已就绪，点击重启。`; bar height 44 px (>= 44); bar parent `#app` on the fail card and `#app` in viewport; waiting service worker present before the tap; after the tap: 1 document reload, 1 main-frame navigation, Home `menu` state, waiting worker gone, new worker controlling, bar hidden, Large text kept; 0 audit issues; 0 page errors, 0 console errors, 0 failed requests, 0 HTTP >= 400. On 1024 the Home update bar is below the fold at scroll top and comes into view after scrolling Home to the bottom; on 390 no Home scroll is needed (as in sign-off B).

## 8. Screenshots

All 232 screenshots are in `docs/qa-signoff-1.0.1-c/` (1x CSS pixels unless the name has `-2x`).

### 8.1 Two former overlaps — now 0 px²

| Case | Evidence |
| --- | --- |
| 390x844 EN Large: `GALAXY CRUISER` (2 lines) next to `NOVA TITAN` | [zoom](qa-signoff-1.0.1-c/390x844-en-l-former-overlap-galaxy-cruiser-vs-nova-titan-zoom.png), [full screen](qa-signoff-1.0.1-c/390x844-en-l-former-overlap-galaxy-cruiser-vs-nova-titan.png) |
| 390x844 EN Large: `MONSTER TRUCK` (2 lines) next to `GOLDEN GT` | [zoom](qa-signoff-1.0.1-c/390x844-en-l-former-overlap-monster-truck-vs-golden-gt-zoom.png), [full screen](qa-signoff-1.0.1-c/390x844-en-l-former-overlap-monster-truck-vs-golden-gt.png) |
| 390x844 EN Large at 2x DPR: `GALAXY CRUISER` next to `NOVA TITAN` | [zoom](qa-signoff-1.0.1-c/390x844-en-l-2x-former-overlap-galaxy-cruiser-vs-nova-titan-zoom.png), [full screen](qa-signoff-1.0.1-c/390x844-en-l-2x-former-overlap-galaxy-cruiser-vs-nova-titan.png) |
| 390x844 EN Large at 2x DPR: `MONSTER TRUCK` next to `GOLDEN GT` | [zoom](qa-signoff-1.0.1-c/390x844-en-l-2x-former-overlap-monster-truck-vs-golden-gt-zoom.png) |
| 1024x768 EN Large: both pairs | [GALAXY CRUISER / NOVA TITAN zoom](qa-signoff-1.0.1-c/1024x768-en-l-former-overlap-galaxy-cruiser-vs-nova-titan-zoom.png), [MONSTER TRUCK / GOLDEN GT zoom](qa-signoff-1.0.1-c/1024x768-en-l-former-overlap-monster-truck-vs-golden-gt-zoom.png) |
| 390x844 EN Large: `GINGER` / `BREAD` (one `<wbr>` break) | [tile](qa-signoff-1.0.1-c/390x844-en-l-gingerbread-tile.png), [2x tile](qa-signoff-1.0.1-c/390x844-en-l-2x-gingerbread-tile.png) |
| 390x844 EN normal: `GINGERBREAD` stays one line | [tile](qa-signoff-1.0.1-c/390x844-en-m-gingerbread-tile.png) |

![390x844 EN Large: GALAXY / CRUISER next to NOVA TITAN, clear gap](qa-signoff-1.0.1-c/390x844-en-l-former-overlap-galaxy-cruiser-vs-nova-titan-zoom.png)

![390x844 EN Large: MONSTER / TRUCK next to GOLDEN GT, clear gap](qa-signoff-1.0.1-c/390x844-en-l-former-overlap-monster-truck-vs-golden-gt-zoom.png)

![390x844 EN Large at 2x DPR: GALAXY CRUISER next to NOVA TITAN](qa-signoff-1.0.1-c/390x844-en-l-2x-former-overlap-galaxy-cruiser-vs-nova-titan-zoom.png)

### 8.2 Selected tile and badge (worst cases)

| Case | Evidence |
| --- | --- |
| 390x844 EN Large, selected `STARHOPPER` | [zoom](qa-signoff-1.0.1-c/390x844-en-l-selected-tile-zoom.png), [tile](qa-signoff-1.0.1-c/390x844-en-l-selected-tile.png), [screen](qa-signoff-1.0.1-c/390x844-en-l-selected-tile-screen.png) |
| 390x844 EN Large, selected wrapped `GALAXY CRUISER` — pill on a 2-line tile (worst case) | [zoom](qa-signoff-1.0.1-c/390x844-en-l-sel-ship-galaxy-cruiser-selected-tile-zoom.png), [tile](qa-signoff-1.0.1-c/390x844-en-l-sel-ship-galaxy-cruiser-selected-tile.png) |
| 390x844 EN Large at 2x DPR, selected wrapped `GALAXY CRUISER` — worst case | [zoom](qa-signoff-1.0.1-c/390x844-en-l-2x-sel-ship-galaxy-cruiser-selected-tile-zoom.png), [tile](qa-signoff-1.0.1-c/390x844-en-l-2x-sel-ship-galaxy-cruiser-selected-tile.png) |
| 390x844 EN Large, selected wrapped `MONSTER TRUCK` | [zoom](qa-signoff-1.0.1-c/390x844-en-l-sel-car-monster-truck-selected-tile-zoom.png) |
| 390x844 ZH Large, selected `星跃火箭` (`已选中` / `✓ 已装备`) | [zoom](qa-signoff-1.0.1-c/390x844-zh-l-selected-tile-zoom.png), [screen](qa-signoff-1.0.1-c/390x844-zh-l-selected-tile-screen.png) |
| 1024x768 EN Large, selected `GALAXY CRUISER` on the tallest tile (162.56 px) | [zoom](qa-signoff-1.0.1-c/1024x768-en-l-sel-ship-galaxy-cruiser-selected-tile-zoom.png) |
| 1024x768 EN Large, selected `STARHOPPER` | [zoom](qa-signoff-1.0.1-c/1024x768-en-l-selected-tile-zoom.png) |
| 1024x768 ZH Large, selected `星跃火箭` | [zoom](qa-signoff-1.0.1-c/1024x768-zh-l-selected-tile-zoom.png) |

![390x844 EN Large: selected GALAXY CRUISER, Selected, star, pill 4 px above the box bottom, wrapped name](qa-signoff-1.0.1-c/390x844-en-l-sel-ship-galaxy-cruiser-selected-tile-zoom.png)

![390x844 EN Large at 2x DPR: selected GALAXY CRUISER with wrapped name and pill](qa-signoff-1.0.1-c/390x844-en-l-2x-sel-ship-galaxy-cruiser-selected-tile-zoom.png)

![390x844 ZH Large: selected tile with 已选中 and ✓ 已装备](qa-signoff-1.0.1-c/390x844-zh-l-selected-tile-zoom.png)

### 8.3 Outside-Collection walk (examples; every run has the same screen set)

Files are `{size}-{lang}-{m|l}-{screen}.png` in `docs/qa-signoff-1.0.1-c/`: `settings`, `home`, `shop`, `crate-sheet`, `crate-spin`, `crate-reveal`, `levels`, `intro`, `playing`, `pause` for all 8 runs; results-card runs add `{size}-{lang}-{m|l}-fail-card-update.png`, `home-update-home*.png` and `after-update-tap-home.png`.

| Screen | 390x844 EN Large | 390x844 ZH Large | 1024x768 EN Large | 1024x768 ZH Large |
| --- | --- | --- | --- | --- |
| Settings | [png](qa-signoff-1.0.1-c/390x844-en-l-settings.png) | [png](qa-signoff-1.0.1-c/390x844-zh-l-settings.png) | [png](qa-signoff-1.0.1-c/1024x768-en-l-settings.png) | [png](qa-signoff-1.0.1-c/1024x768-zh-l-settings.png) |
| Home | [png](qa-signoff-1.0.1-c/390x844-en-l-home.png) | [png](qa-signoff-1.0.1-c/390x844-zh-l-home.png) | [png](qa-signoff-1.0.1-c/1024x768-en-l-home.png) | [png](qa-signoff-1.0.1-c/1024x768-zh-l-home.png) |
| Shop | [png](qa-signoff-1.0.1-c/390x844-en-l-shop.png) | [png](qa-signoff-1.0.1-c/390x844-zh-l-shop.png) | [png](qa-signoff-1.0.1-c/1024x768-en-l-shop.png) | [png](qa-signoff-1.0.1-c/1024x768-zh-l-shop.png) |
| Crate sheet | [png](qa-signoff-1.0.1-c/390x844-en-l-crate-sheet.png) | [png](qa-signoff-1.0.1-c/390x844-zh-l-crate-sheet.png) | [png](qa-signoff-1.0.1-c/1024x768-en-l-crate-sheet.png) | [png](qa-signoff-1.0.1-c/1024x768-zh-l-crate-sheet.png) |
| Crate reveal | [png](qa-signoff-1.0.1-c/390x844-en-l-crate-reveal.png) | [png](qa-signoff-1.0.1-c/390x844-zh-l-crate-reveal.png) | [png](qa-signoff-1.0.1-c/1024x768-en-l-crate-reveal.png) | [png](qa-signoff-1.0.1-c/1024x768-zh-l-crate-reveal.png) |
| Campaign levels | [png](qa-signoff-1.0.1-c/390x844-en-l-levels.png) | [png](qa-signoff-1.0.1-c/390x844-zh-l-levels.png) | [png](qa-signoff-1.0.1-c/1024x768-en-l-levels.png) | [png](qa-signoff-1.0.1-c/1024x768-zh-l-levels.png) |
| Pause | [png](qa-signoff-1.0.1-c/390x844-en-l-pause.png) | [png](qa-signoff-1.0.1-c/390x844-zh-l-pause.png) | [png](qa-signoff-1.0.1-c/1024x768-en-l-pause.png) | [png](qa-signoff-1.0.1-c/1024x768-zh-l-pause.png) |
| Results card + update bar | [png](qa-signoff-1.0.1-c/390x844-en-l-fail-card-update.png) | [png](qa-signoff-1.0.1-c/390x844-zh-l-fail-card-update.png) | [png](qa-signoff-1.0.1-c/1024x768-en-l-fail-card-update.png) | [png](qa-signoff-1.0.1-c/1024x768-zh-l-fail-card-update.png) |

## 9. Console and network

| Run group | Runs | Page errors | Console errors | Failed requests | HTTP >= 400 |
| --- | --- | ---: | ---: | ---: | ---: |
| Collection checks (all 410 names) | 18 | 0 | 0 | 0 | 0 |
| Outside-Collection walk | 8 | 0 | 0 | 0 | 0 |
| Results card + tap reload | 8 | 0 | 0 | 0 | 0 |
| Help pages (52 pages × 2 sizes) | 104 loads | 0 | 0 | 0 | 0 |

All `/api/*` calls were answered by the local QA server. No real backend or network error was seen.

## 10. Other observations (not blocking)

- **390x844 EN normal text**: 3 names are wider than their 97 px tile cell and reach into the 14 px column gap: `MONSTER TRUCK` +7.14 px, `GALAXY CRUISER` +6.92 px, `Moss Mushroom` +3.14 px. They do not touch the next tile (clearance 6.86 px or more), are not clipped and have no overlap. This is the same as the baseline in `docs/COLLECTION-TILE-NAME-FIT-1.0.1.md`; normal text is not changed by this merge.
- **Star tap halo vs `Selected` badge**: at 390x844 the 48 px star button's transparent tap box overlaps the right end of the top-left `Selected` badge box by 15 x 11.19 px (167.85 px² at 1x; 168.75 px² at 2x). The painted star and the badge text do not overlap (0 px² with the star path in all 18 runs), and the badge is not interactive. This is the same observation as sign-off B and is not a text defect. At 1024 the two boxes are 16 px apart.
- **Update-bar staging**: in the QA setup only `dist/sw.js` `VERSION` changes (`82ddc0a4d92eab6f` → `82ddc0a4d92eab60`); the page keeps build id `82ddc0a4d92eab6f`, so after the reload the wait prompt stays suppressed (`neonDodge.updatePrompt.shownBuild` still holds the staged version). This is a limit of the local staging method, not the app update path.
- **After-tap screenshot**: shows achievement toasts on Home because the QA init script re-seeds the save on reload.
- **Tile row heights** grow on wrapped rows (390 EN Large 116.19 → 131.38 px) and on rows with a hidden-skin tag line (131.56 / 159.08 / 162.56 px). Tile boxes stay 97 x 97 or 128 x 128 px.

## 11. Limits

- Headless Chromium (Playwright) only. Not tested on a real iPhone, iPad, Safari, or any physical device. No iOS standalone or safe-area run.
- Sizes checked: 390x844 and 1024x768. DPR 2 was checked only at 390 EN Large and 1024 EN Large (default selected skin) and 390 EN Large with `GALAXY CRUISER` selected. Other sizes and the `max-width: 342px` grid layout were not walked.
- Languages checked: English and Simplified Chinese only. Large text is the game's Large setting (`--text-scale: 1.15`); Small (0.92) was not walked, and the game does not follow iOS Dynamic Type.
- Collection measurements are CSS px from `getBoundingClientRect`, character text range rects and path `getBBox` screen rects. The painted star is measured by its path bounding box, not by rendered pixels; the state badge box includes its transparent padding.
- Overlap is a rectangle intersection of text line boxes or boxes; anti-aliased ink edges are not measured. Tight clearances are reported to 0.01 px and must be read with that tolerance (for example the 0.14–0.15 px `Selected` box to star path clearance).
- `/api/*` was local mock JSON 200; real leaderboard, duel room and profile network paths were not exercised.
- Results card check used the Campaign fail card (level 60). Clear and gameover cards were not captured in this walk.
- The crate spin view is animated; only taps were checked there, not text overlap.
- Screens from sign-off B that this merge does not touch (visible-label walk, BOSS 60 motion, Home waiting-update bar, Duel lobby, BOSS 60 HUD) were not re-walked in this job. The merge diff changes only Collection tile CSS/name helper and one test file.
- Help pages were checked for load, title, `h1`, main text, horizontal overflow, placeholder tokens, back link and language at 390x844 and 1024x768. The page copy was not re-read against the copy sheet in this job.
- The after-tap screenshot shows achievement toasts from the QA init script that re-seeds the save on reload.
