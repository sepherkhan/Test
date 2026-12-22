FAIL

# QA sign-off 1.0.1-E — release merge `1bc6478`

**Verdict: FAIL.** Final sign-off (#5) of NEON DODGE 1.0.1 on `feature/release-merge` @ `1bc6478d9a9b8b563c7ed483a82a86460c6c2936` (merge of `ba02fae` + `fix/collection-343-clip` `8ff4e58`). Branch `qa/signoff-1.0.1-e` is cut from `1bc6478`; `main` (origin `9b2e0b7`) was not touched; no product code was changed, merged or deployed.

All four sign-off #4 defects (D1, D2, D3, F1) are fixed, the Collection 343 clip is fixed, and every gate passes apart from the 6 legal placeholders. Two remaining text-truncation defects were found at **343x740 English** in Campaign (not touched by this merge; 343 px was not in the earlier Campaign matrices):

| ID | Defect | From this merge? | Fails requirement |
| --- | --- | --- | --- |
| **E1** | Campaign tile best score is shown as **"Best 12,…"** instead of "Best 12,000" on **all 100 tiles** at 343x740, English, Large text | No — `.level-tile__best` and the tile width are not in the merge diff | 1/3 (Campaign text fits) |
| **E2** | Campaign "Boss Chain" card sub-label is shown as **"CHAIN PRACTICE · NO REW…"** at 343x740 English: 18 px short at normal text, 36 px short at Large | No — `#chain-entry-intro` is not in the merge diff | 1/3 (Campaign text fits) |

Closed and verified in this sign-off: **D1** duel result action bar (all buttons fully visible at 343, 390 and 1024, normal and Large, EN and ZH; bar, panel and page do not scroll); **D2** Settings slider track (4.23–4.29:1 before→after, was 1.76:1); **D3** ZH practice aria-labels (pure ZH, EN unchanged); **F1** next-star hint fully inside tiles 39–41 at 343/390/1024, EN/ZH, normal/Large; **Collection 343** (24 runs, 410 names each, 0 clips, 0 overlaps, both wrapped names read well, 390/1024 normal unchanged).

---

## 0. What was tested, and the runs done

- **Head:** `1bc6478d9a9b8b563c7ed483a82a86460c6c2936`. Commits since sign-off #4 (`ced7a1e`): `b47cc21` (fix/signoff-d-1.0.1), `014d007` (fix/signoff-d2-1.0.1), `8ff4e58` (fix/collection-343-clip), merges `6d62430`, `ba02fae`, `1bc6478`.
- **Product diff since `ced7a1e`:** `src/style.css`, `src/settings.css`, `src/ui/duel.ts`, `src/ui/levelSelect.ts`, `src/ui/settings.ts`, `src/ui/collection.ts`, `tests/collection-filter-search.test.ts` (plus `docs/collection-343-clip/*` evidence files).
- **Web release served for all browser checks:** `npm run build` on `1bc6478`; `dist/sw.js` `VERSION = '5984d2b8b47de8a7'`; `dist/index.html` meta `neon-build-dev-tools` = `off`; `__neonDodge` is absent from `dist/assets/*.js`.
- **Browser:** Playwright headless Chromium. Viewports: **343x740**, **390x844** (mobile + touch) and **1024x768**; languages EN and ZH; text sizes normal (`m`) and Large (`l`); Collection at DPR 1× and 2×.
- **Server:** local static server on `127.0.0.1:4180` serving `dist/` (QA script in `plans/signoff-1.0.1-e/serve.mjs`).
- **Seeds (through the app's own `localStorage` keys):** username `SignoffQA`, 5,000 sparks, `ship-starhopper` selected, onboarding done; 100 levels cleared with 3 stars and best 12,000 for Campaign/Collection; level 1 cleared for Home; 59 cleared for boss 60; 1 cleared for Shop/Settings/Collection screenshots.

Runs done (raw JSON in `plans/signoff-1.0.1-e/out/`, harness in `plans/signoff-1.0.1-e/`, both untracked):

| Check | Runs | What each run did |
| --- | ---: | --- |
| Gates (`1bc6478`) | 5 commands | `tsc --noEmit`; full Vitest; `npm run build`; `npm run release:check`; `npm run boss4:check` |
| Help pages (`help-check.mjs`) | 104 page loads | 26 EN + 26 ZH = 52 pages loaded from `dist` at 390x844 and 1024x768 |
| Campaign levels (`levels-check.mjs`) | 12 | 343/390/1024 × EN/ZH × normal/Large; 100 tiles measured in each |
| Collection (`col-check.mjs`) | 24 | 343/390/1024 × EN/ZH × normal/Large × DPR 1×/2×; 410 names measured in each |
| Duel (`duel-check.mjs`) | 12 | 343/390/1024 × EN/ZH × normal/Large; lobby, challenge, setter/win/loss results, Tab both ways, action-bar geometry |
| Settings sliders (`slider-check.mjs`) | 12 | 343/390/1024 × EN/ZH × normal/Large; both sliders, rendered-pixel contrast |
| Home (`home-tab.mjs`) | 12 | 343/390/1024 × EN/ZH × normal/Large; 17 controls, Tab cycle, focus rings, 5 destinations |
| Reduce Motion / Calm play (`motion-check.mjs`) | 8 | system Reduce Motion × 4, Calm play × 3, default baseline × 1 |
| Screens (`screens.mjs`) | 12 | 343/390/1024 × EN/ZH × normal/Large: Settings, Shop, crate sheet/spin/reveal, Collection search |
| 343 audit sweep (probe) | 3 | Settings, Home, Shop, crate sheet/reveal at 343 EN Large, EN normal, ZH Large |

Screenshots: **536 PNG files** in `docs/qa-signoff-1.0.1-e/` (every combo has 31 named screens plus extras; see section 6).

---

## 1. Sign-off #4 defects — all closed

### D1 — Duel result action bar: fixed

All 12 runs (`duel-check.mjs`): **78/78 checks pass each**, `clipped=[]`, audit issues 0 on lobby / challenge / setter / win / loss, 0 tap targets below 44 px, 0 page/console errors, 0 failed requests.

| Combo | Result bar | Bar height / content (sh/ch) | Setter buttons (top–bottom, height) | Win / loss buttons | Panel (sh/ch) | Page |
| --- | --- | --- | --- | --- | --- | --- |
| 390x844 EN Large | 3 rows; fully visible | **176 / 175** (was 95 ch vs 128 sh) | Copy link 676.5–724.5, iPad 732.5–780.5, New field 788.5–836.5 (48 px each) | Win 2 rows 48 px; Loss 1 row 48 px | Setter 302/302; win 139/139; loss 139/139 | 844/844 |
| 390x844 ZH Large | 2 rows; fully visible | **176 / 175** | Copy link 704.5–752.5, iPad 704.5–752.5, New field 760.5–808.5 (48 px) | Win/Loss 1 row 48 px | Setter 256/256; win/loss 143/143 | 844/844 |
| 390x844 EN normal | 3 rows; fully visible | **104 / 103** | Copy link 743.5–789.5 (46), iPad 744.5–788.5 (44), New field 797.5–841.5 (44) | Win 3 rows; Loss 2 rows | 235/235; 129/129 | 844/844 |
| 390x844 ZH normal | 3 rows; fully visible | **104 / 103** | Copy link 743.5–789.5 (46), iPad 744.5–788.5 (44), New field 797.5–841.5 (44) | Win/Loss 2 rows | Setter 220/220; win/loss 132/132 | 844/844 |
| 343x740 EN Large | 3 rows; fully visible | **176 / 175** (was 95 ch vs 128 sh) | Copy link 572.5–620.5, iPad 628.5–676.5, New field 684.5–732.5 (48 px) | Win 2 rows; Loss 1 row | Setter 302/302; win/loss 139/139 | 740/740 |
| 343x740 ZH Large | 2 rows; fully visible | **176 / 175** | Copy link 600.5–648.5, iPad 656.5–704.5, New field 656.5–704.5 (48 px) | Win 2 rows; Loss 1 row | Setter 308/308; win/loss 143/143 | 740/740 |
| 343x740 EN normal | 3 rows; fully visible | **160 / 159** | Copy link 585.5–631.5 (46), iPad 639.5–683.5 (44), New field 691.5–735.5 (44) | Win 3 rows; Loss 2 rows | 276/276; 129/129 | 740/740 |
| 343x740 ZH normal | 3 rows; fully visible | **160 / 159** | Copy link 611.5–657.5 (46), iPad 612.5–656.5 (44), New field 665.5–709.5 (44) | Win/Loss 2 rows | Setter 236/236; win/loss 132/132 | 740/740 |
| 1024x768 (EN/ZH × normal/Large) | 1–2 rows; fully visible | **64 / 63** | 48 px (Large) or 44–46 px (normal), y 712.5–760.5 / 713.5–759.5 | 1–2 rows, same sizes | Setter 229–294, win/loss 155–172 (all equal sh/ch) | 768/768 |

In every run `topClip = 0` and `botClip = 0` on every button; the bar's `scrollHeight <= clientHeight`; the visible result panel's `scrollHeight == clientHeight` (not scrollable); `document.scrollHeight == innerHeight` (page does not scroll). Focus still lands on the panel heading, every control is reached in both directions, the cycle wraps, every focus stop has a ring, and the panel-focus / scroller focus checks all pass.

![Duel setter result 390 EN Large](qa-signoff-1.0.1-e/390x844-en-l-duel-setter-result.png)
![Duel setter result 343 ZH Large](qa-signoff-1.0.1-e/343x740-zh-l-duel-setter-result.png)
![Duel win result 390 EN Large](qa-signoff-1.0.1-e/390x844-en-l-duel-win-result.png)

### D2 — Settings slider track contrast: fixed

`slider-check.mjs` measures the **rendered pixels** of each slider row (screenshot decoded on a canvas) plus the computed style and the matched CSS rule.

- Live rule now matched: `.set-slider input[type="range"]::-webkit-slider-runnable-track` → `linear-gradient(to right,#22d3ee 0 var(--fill, 70%),#7A72A3 var(--fill, 70%) 100%)`; input `appearance: none`; `--fill` is `70%` for both sliders (`volSfx = volMusic = 70`); unfilled track renders **4 px** tall.
- Rendered colours: unfilled **#7A72A3**, filled **#22D3EE**; row surface behind the track is `#0A0F27`–`#0A112A` (not `#06091A` as the CSS comment says), so the true ratio is **4.23–4.29:1** (was **1.76:1** in sign-off #4).

| Combo | SFX track (unfilled / bg → ratio) | Music track | Filled segment | Checks |
| --- | --- | --- | --- | --- |
| 343x740 EN normal | 4.26 (`#0A1029`) | 4.29 (`#0A0F27`) | 10.38–10.46:1 | 17/17 each |
| 343x740 EN Large | 4.25 (`#0A102A`) | 4.26 (`#0A1028`) | 10.37–10.40:1 | 17/17 each |
| 343x740 ZH normal | 4.26 (`#0A1029`) | 4.29 (`#0A0F27`) | 10.38–10.46:1 | 17/17 each |
| 343x740 ZH Large | 4.25 (`#0A102A`) | 4.26 (`#0A1028`) | 10.37–10.40:1 | 17/17 each |
| 390x844 EN normal | 4.26 (`#0A1029`) | 4.26 (`#0A1028`) | 10.38–10.40:1 | 17/17 each |
| 390x844 EN Large | 4.23 (`#0A112A`) | 4.26 (`#0A1028`) | 10.32–10.40:1 | 17/17 each |
| 390x844 ZH normal | 4.26 (`#0A1029`) | 4.26 (`#0A1028`) | 10.38–10.40:1 | 17/17 each |
| 390x844 ZH Large | 4.23 (`#0A112A`) | 4.26 (`#0A1028`) | 10.32–10.40:1 | 17/17 each |
| 1024x768 EN normal | 4.26 (`#0A1028`) | 4.27 (`#0A1027`) | 10.40–10.41:1 | 17/17 each |
| 1024x768 EN Large | 4.23 (`#0A112A`) | 4.26 (`#0A1028`) | 10.32–10.40:1 | 17/17 each |
| 1024x768 ZH normal | 4.26 (`#0A1028`) | 4.27 (`#0A1027`) | 10.40–10.41:1 | 17/17 each |
| 1024x768 ZH Large | 4.23 (`#0A112A`) | 4.26 (`#0A1028`) | 10.32–10.40:1 | 17/17 each |

All 24 sliders across 12 runs: 408/408 checks pass; each `<output>` still shows the value (`70`); no page/console errors. Both unfilled track and filled segment pass the 3:1 non-text minimum.

![Settings sliders 390 EN Large](qa-signoff-1.0.1-e/390x844-en-l-slider-set-vol-sfx.png)
![Settings sliders 343 EN Large](qa-signoff-1.0.1-e/343x740-en-l-slider-set-vol-music.png)

### D3 — ZH practice boss labels: fixed; EN unchanged

Measured on all 12 Campaign runs (5 practice buttons each, levels 15/30/45/60/75):

| Level | EN visible / aria (unchanged) | ZH visible / aria (fixed) |
| --- | --- | --- |
| 15 | `PRACTICE` / `PRACTICE — PULSE WARDEN` | `练习` / `练习 — 脉冲守卫` |
| 30 | `PRACTICE` / `PRACTICE — TWIN TIDE` | `练习` / `练习 — 双子潮汐` |
| 45 | `PRACTICE` / `PRACTICE — LOCK CORE` | `练习` / `练习 — 锁定核心` |
| 60 | `PRACTICE` / `PRACTICE — ECHO CORE` | `练习` / `练习 — 回声核心` |
| 75 | `PRACTICE` / `PRACTICE — BOUNCE CORE` | `练习` / `练习 — 反弹核心` |

ZH practice aria-labels contain 0 Latin letters in all 6 ZH runs; EN labels are identical to sign-off #4. ZH level names: 98 pure Chinese + 2 Roman numerals (`试炼 I` L10, `试炼 II` L20, the only Latin in names/aria, as before); `enOnly = 0`.

![Levels boss 15 390 ZH Large](qa-signoff-1.0.1-e/390x844-zh-l-levels-boss15.png)

### F1 — Next-star hint clipping: fixed

Tiles 39–41 are the only tiles that show the next-star hint with the test seed (best 12,000). All 12 runs: hint lines are fully inside the tile and inside its left/right edges; tile `scrollHeight == clientHeight`; tile heights match the design (136 px at 343/390, 160 px at ≤360 px, 152 px at ≥600 px).

| Combo | Tile height | Tile scroll (sh/ch) | Hint lines | Hint font | Bottom gap to tile edge |
| --- | --- | --- | --- | --- | --- |
| 390 EN Large | 136 | 132/132 | 2 | 14.95 px | 8.09–8.10 px |
| 390 EN normal | 136 | 132/132 | 2 | 13 px | 15.25 px |
| 390 ZH Large | 136 | 132/132 | 2 | 14.95 px | 8.10 px |
| 390 ZH normal | 136 | 132/132 | 2 | 13 px | 15.25 px |
| 343 EN Large | 160 | 156/156 | 3 | 14.95 px | 13.41 px |
| 343 EN normal | 160 | 156/156 | 3 | 13 px | 23.00 px |
| 343 ZH Large | 160 | 156/156 | 3 | 14.95 px | 13.41 px |
| 343 ZH normal | 160 | 156/156 | 2 | 13 px | 39.25 px |
| 1024 EN Large | 152 | 148/148 | 2 | 17.25 px | 7.89 px |
| 1024 EN normal | 152 | 148/148 | 2 | 15 px | 14.61 px |
| 1024 ZH Large | 152 | 148/148 | 2 | 17.25 px | 7.89 px |
| 1024 ZH normal | 152 | 148/148 | 2 | 15 px | 14.61 px |

Before (sign-off #4): tile 104 px, client 100, scrollHeight 127; the hint ran 484.2–520.8 against a tile bottom of 496.9 at 390 ZH Large. No level-tile text issues remain in the audit at 390, 1024, or 343 ZH; 343 EN is E1/E2 below.

![Next-star 343 EN Large](qa-signoff-1.0.1-e/343x740-en-l-levels-nextstar-39-zoom.png)
![Next-star 390 ZH Large](qa-signoff-1.0.1-e/390x844-zh-l-levels-nextstar-39-zoom.png)
![Next-star 1024 EN Large](qa-signoff-1.0.1-e/1024x768-en-l-levels-nextstar-40-zoom.png)

---

## 2. New Collection fix — 343x740 clip on `Moss Mushroom` and `SOLAR PHOENIX`

24 runs (`col-check.mjs`): 343/390/1024 × EN/ZH × normal/Large × DPR 1×/2×. **All 24 runs pass every check (793/793 checks, 28–44 per run); 9,840 name measurements (410 per run).**

- **Zero clips, zero overlaps:** clipped names **0**, name–name overlaps **0**, name vs other tile cell / painted box **0**, name vs badge / star **0** in every run. Audits (top and selected tile) 0 issues; logs 0/0/0/0.
- **The two wrapped names at 343 EN normal** (`white-space: normal`, `text-align: center`, 11 px, tile 97 px, name box 97 px, scrollWidth = clientWidth = 97):
  - `Moss Mushroom` → **Moss** 32.13 px / **Mushroom** 64.25 px on 2 lines, inside its own tile cell, not clipped.
  - `SOLAR PHOENIX` → **SOLAR** 39.91 px / **PHOENIX** 53.47 px on 2 lines, inside its own tile cell, not clipped.
- At 343 EN Large (12.65 px): `Moss` 37 / `Mushroom` 75 px, `SOLAR` 46.8 / `PHOENIX` 65.2 px, 2 lines, inside. At 343 ZH the localized names stay on one line (0 wrapped), 0 clipped.
- Wrapped names at Large: 343 EN Large and 390 EN Large 43 names at 1× and 28 names at 2× (subpixel width rounding changes which marginal names wrap); all inside the tile, 0 clipped/overlaps. 1024 none.
- Names past their own tile cell (glyph overhang, not clipped, 0 overlaps, same class as sign-off #4): 343 EN normal GALAXY CRUISER 6.92 px, MONSTER TRUCK 7.14 px; 390 EN normal GALAXY CRUISER 6.92, MONSTER TRUCK 7.14, Moss Mushroom 3.14; 390 EN normal 2× also SOLAR PHOENIX 1.16. `Moss Mushroom` and `SOLAR PHOENIX` at 343 are inside their cells (0 px outside).
- **Normal text at 390 and 1024 did not change:** compared with sign-off #4's raw `col-*.json` for 390/1024 EN/ZH normal (1×): 410 names each, **0 geometry differences** (text, line count, font size, every line's left/top/right/bottom, tile position and size); same font sizes (11 px), box sizes (97×97 / 128×128), tile heights ([114.19, 128.08] / [145.19, 159.08]); `white-space` stays `nowrap`. The narrow-wrap class is present on the two names but its rule only applies at `max-width: 360px`.
- **Pill and badges (regression):** equipped pill is 4.00 px above the box bottom and 4.00 px from the box left in all 24 runs (pill 15.89 px high normal, 17.37–17.38 px Large; width 47.69–76.89 px). Selected state: `Selected` / `✓ Equipped` (ZH `已选中` / `✓ 已装备`), both visible, inside the tile and inside their boxes, no overlap with each other, the name, the star or the art; former defect pairs `GALAXY CRUISER` vs `NOVA TITAN` and `MONSTER TRUCK` vs `GOLDEN GT` have 0 px² overlap (minimum gap 18.67 px at 343 normal). Tap targets 424 per run, minimum 48×44, 0 small.

![Moss Mushroom tile 343 EN normal](qa-signoff-1.0.1-e/343x740-en-m-tile-moss-mushroom.png)
![SOLAR PHOENIX tile 343 EN normal](qa-signoff-1.0.1-e/343x740-en-m-tile-solar-phoenix.png)
![Collection top 343 EN normal](qa-signoff-1.0.1-e/343x740-en-m-collection-top.png)
![Collection top 343 EN Large 2x](qa-signoff-1.0.1-e/343x740-en-l-2x-collection-top.png)
![Collection top 390 EN normal](qa-signoff-1.0.1-e/390x844-en-m-collection-top.png)
![Collection top 1024 EN normal](qa-signoff-1.0.1-e/1024x768-en-m-collection-top.png)

---

## 3. Regression sweep

### Campaign levels (all 100 names, 12 runs)

| Combo | Names | Clipped / past tile / overlaps / vs tile / vs star / vs chrome | Font sizes used (shrunk names) | Widest name | Grid label, first / last, halfway, practice |
| --- | ---: | --- | --- | --- | --- |
| 343 EN normal | 100 | 0 / 0 / 0 / 0 / 0 / 0 | 11, 10, 9, 8, 7 px (52 shrunk) | `MOVING GAP` 73 px in 97 | `100 campaign levels`, `FIRST LIGHT` / `GRAND GATE`, 100 × `From halfway`, 5 × `PRACTICE` |
| 343 EN Large | 100 | 0 / 0 / 0 / 0 / 0 / 0 | 11, 10, 9, 8, 7 px (52) | `MOVING GAP` 73 px in 97 | same |
| 343 ZH normal / Large | 100 | 0 / 0 / 0 / 0 / 0 / 0 | 11 px (0) | `赤色地平线` 55 px in 97 | `100 个战役关卡`, `霓虹初光` / `终极大闸`, 100 × `从中点开始`, 5 × `练习` |
| 390 EN normal / Large | 100 | 0 / 0 / 0 / 0 / 0 / 0 | 11, 10, 9, 8 px (16) | `SECOND WIND` 89 px in 112.66 | same as 343 EN |
| 390 ZH normal / Large | 100 | 0 / 0 / 0 / 0 / 0 / 0 | 11 px (0) | `赤色地平线` 55 px in 112.66 | same as 343 ZH |
| 1024 EN normal / Large | 100 | 0 / 0 / 0 / 0 / 0 / 0 | 13, 12, 11, 10, 9 px (24) | `REDLINE RUN` 100 px in 128 | same as 343 EN |
| 1024 ZH normal / Large | 100 | 0 / 0 / 0 / 0 / 0 / 0 | 13 px (0) | `赤色地平线` 65 px in 128 | same as 343 ZH |

All 12 runs: 208 tap targets, minimum 48×44, 0 small; 0 page/console errors. Check totals: **344/348** — the 4 failures are the E1/E2 checks in section 5; the other 344 checks pass.

### Home Tab order and focus rings (12 runs)

12 runs (343/390/1024 × EN/ZH × normal/Large): **25/25 checks each**. 17 controls in this DOM order = Tab cycle = visual order: `btn-lang, btn-sound, btn-home-play, btn-home-continue, btn-start, btn-campaign, btn-quick, btn-duel, btn-daily, btn-season, btn-levels, btn-shop, btn-collection, btn-badges, btn-board, btn-achievements, btn-settings`. Every control reached once, nothing lost or duplicated; Shift+Tab from the first control reaches `btn-settings`; 19 focus stops, ring 3 px solid cyan, minimum contrast **13.2:1**, all in viewport. Destinations: Play → playing / `FIRST LIGHT` (`霓虹初光`), Continue → intro / `SIDE STEP` (`侧步`), Shop → Shop, Collection → Collection, Settings → Settings. 17 tap targets, 0 small, audit 0 issues.

### Duel focus and Tab cycle (12 runs)

All 12 runs 78/78 checks: lobby controls `btn-duel-lobby-back, btn-duel-create, duel-lobby-code-input` cycle both ways; challenge and start panels focus their visible `h2`; setter / win / loss focus the panel heading and wrap in both directions; every focus stop has a 3 px ring; code and link do not overlap; all 5 surfaces audit 0 issues. Geometry and scroll results are in section 1.

### Reduce Motion and Calm play (8 runs)

| Mode | Combo | Campaign L1 (max frame jump / bright pixels) | Boss 60 (jump / bright, bar) | Crate reveal (first name → Done) | Running animations | Check result |
| --- | --- | --- | --- | --- | --- | --- |
| OS Reduce Motion | 390 EN Large | 0.01/255 / 0.41% | 0.01 / 0.29%, visible | 80 → 1421 ms | none | pass |
| OS Reduce Motion | 390 ZH Large | 0.01 / 0.35% | 0.01 / 0.29%, visible | 94 → 1419 ms | none | pass |
| OS Reduce Motion | 343 EN Large | 0.01 / 0.46% | 0.02 / 0.41%, visible | 99 → 1442 ms | none | pass |
| OS Reduce Motion | 1024 EN normal | 0 / 0.12% | 0.04 / 0.12%, visible | 109 → 1425 ms | none | pass |
| Calm play | 390 EN Large | 0.01 / 0.35% | 0.01 / 0.29%, visible | 103 → 1447 ms (calm path) | none | pass |
| Calm play | 390 ZH Large | 0 / 0.35% | 0.02 / 0.29%, visible | 98 → 1425 ms (calm path) | none | pass |
| Calm play | 1024 ZH normal | 0 / 0.17% | 0.02 / 0.12%, visible | 83 → 1421 ms (calm path) | none | pass |
| Default (baseline) | 390 EN Large | 0.01 / 0.12% | 0.04 / 0.41%, visible | 3212 → 8320 ms | nebula-a, nebula-b, secret-reveal-aura, sheen | pass |

No strobing: max frame-to-frame mean jump 0.04/255 (limit 8), bright pixels ≤0.46% (limit 2%), MAD ≤0.04 campaign / ≤0.17 boss. Reduce Motion and Calm play both keep the crate reveal on the ~1.4 s path with no running animations; the default path still takes 8.3 s with its 4 animations. Calm play sets `calm`, `calmPlay` and `reduceMotion` flags.

### Help pages (52 pages from `dist`)

26 EN + 26 ZH = 52 pages loaded at 390x844 and 1024x768: **104/104 loads pass** (status 200, title, h1, main text, no horizontal overflow, no visible placeholder token, back link visible and inside the viewport, language matches); 0 console errors, 0 failed requests, 0 bad responses.

### Screens (12 runs)

12 runs × 8 shots each (Settings top + sliders, Shop top, crate sheet, crate spin, crate reveal, Collection top, Collection search): 0 page/console errors; the crate reveal shows the localized item name and `Done`/`完成`; search `galaxy` keeps all 410 tiles and shows the Clear button.

---

## 4. Gates on `1bc6478`

| Command | Exit | Result |
| --- | ---: | --- |
| `npx tsc --noEmit` | 0 | clean |
| `npx vitest run` | 0 | **113 test files passed, 1,289 tests passed** (95.46 s) |
| `npm run build` | 0 | built in 2.40 s; `dist/sw.js` `VERSION = '5984d2b8b47de8a7'`; meta `neon-build-dev-tools` = `off`; no `__neonDodge` in `dist/assets/*.js` |
| `npm run release:check` | **1** | **only the 6 legal placeholders**: `{{CONTACT_EMAIL}}` and `{{GOVERNING_LAW}}` in `dist/privacy.html`, `dist/support.html`, `dist/terms.html`. No other forbidden string. |
| `npm run boss4:check` | 0 | `PASS EN + zh boss4 strings exact` — `BOSS 04 ECHO CORE check passed.` |
| Help pages (`help-check.mjs`) | 0 | 26 EN + 26 ZH pages, 104/104 loads pass, 0 errors |

---

## 5. Defects found in this sign-off

Both are at **343x740 English** in Campaign. Neither selector is in the merge diff (`git diff ced7a1e..1bc6478 -- src/style.css` adds only the `.has-next-star` tile-height rules; `.level-tile__best` and `#chain-entry-intro` are untouched), and 343 px was not in the earlier Campaign matrices (sign-off #4 ran Campaign at 390 and 1024 only; 343 was run for Duel and Collection). A 343 sweep of Settings, Home, Shop, crate sheet and crate reveal (EN Large, EN normal, ZH Large) found 0 audit issues, so the rest of the 343 layout is clean.

### E1 — Campaign tile best score is ellipsized to "Best 12,…" at 343x740 EN Large

- **What is seen:** every level tile with a best score shows `Best 12,…` instead of `Best 12,000` (see `probe-best-343x740-en-l-tile31.png` and `343x740-en-l-levels-nextstar-39-zoom.png`).
- **Size:** **100 of 100** `.level-tile__best` elements overflow: `scrollWidth 79 px > clientWidth 73 px` — **6 px short**; font 11.5 px (`11px × 1.15`), tile 97 px wide (3 columns at 343), style `overflow: hidden; text-overflow: ellipsis; white-space: nowrap`. 0 of 100 overflow at 343 EN normal, 343 ZH Large, 390 and 1024 (all four combos each). Audit on the Campaign screen: 8 level-tile issues (ellipsis + text-clipped-x on the visible rows) at 343 EN Large only.
- **Reproduce:** viewport 343x740, language English, Settings → Text size Large, Campaign with any best score (seed: all 100 levels cleared, best 12,000), look at any tile.
- **Cause / scope:** pre-existing; not part of this merge's diff. It affects English Large text at ≤360 px widths; the ZH text `最佳 12,000` fits.

![E1 tile 31 343 EN Large](qa-signoff-1.0.1-e/probe-best-343x740-en-l-tile31.png)
![E1 tile 39 343 EN Large](qa-signoff-1.0.1-e/probe-best-343x740-en-l-tile39.png)
![E1 tile 39 zoom 343 EN Large](qa-signoff-1.0.1-e/343x740-en-l-levels-nextstar-39-zoom.png)

### E2 — Campaign "Boss Chain" sub-label is ellipsized to "CHAIN PRACTICE · NO REW…" at 343x740 EN

- **What is seen:** the sub-label under the Boss Chain card title is truncated with an ellipsis at 343 px in English (see `343x740-en-m-levels-top.png` and `343x740-en-l-levels-top.png`).
- **Size:** `#chain-entry-intro` — **normal text:** `scrollWidth 179 px > clientWidth 161 px` (**18 px short**); **Large text:** `scrollWidth 197 px > clientWidth 161 px` (**36 px short**). Style `overflow: hidden; text-overflow: ellipsis; white-space: nowrap`. At 343 ZH the label is `连战练习 · 无奖励` and fits exactly (161/161). Fits at 390 (208/208) and 1024 (742/742).
- **Reproduce:** viewport 343x740, language English (normal or Large text), open Campaign — the bottom Boss Chain card shows `CHAIN PRACTICE · NO REW…`.
- **Cause / scope:** pre-existing; not part of this merge's diff.

![Levels top 343 EN normal](qa-signoff-1.0.1-e/343x740-en-m-levels-top.png)
![Levels top 343 EN Large](qa-signoff-1.0.1-e/343x740-en-l-levels-top.png)

---

## 6. Screenshots

`docs/qa-signoff-1.0.1-e/` holds **536 PNG files** (no other file types). For each of the 12 combos (343/390/1024 × EN/ZH × normal/Large) the folder has: home; settings top + sliders; two slider-row crops (`slider-set-vol-sfx`, `slider-set-vol-music`); shop top; crate sheet, spin and reveal; Collection top, search, selected tile (+ zoom), GINGERBREAD tile (EN); Campaign top, boss 15/30/60, last level, longest-name zoom, tiles 39/40/41 with zooms; duel lobby, challenge, setter result, win result, loss result. Collection 2× runs add 78 files (`-2x-…`). Extra evidence: `343x740-en-{m,l}-tile-{moss-mushroom,solar-phoenix}.png`, `probe-best-343x740-{en-l,en-m,zh-l}-tile{31,39}.png`, `390x844-en-m-levels-scrolled-34.png`, `390x844-en-l-levels-auditlast.png`.

| | | |
| --- | --- | --- |
| ![Home 343 ZH normal](qa-signoff-1.0.1-e/343x740-zh-m-home.png) | ![Home 390 EN normal](qa-signoff-1.0.1-e/390x844-en-m-home.png) | ![Levels top 390 EN Large](qa-signoff-1.0.1-e/390x844-en-l-levels-top.png) |
| ![Duel setter 343 EN normal](qa-signoff-1.0.1-e/343x740-en-m-duel-setter-result.png) | ![Crate reveal 343 ZH Large](qa-signoff-1.0.1-e/343x740-zh-l-crate-reveal.png) | ![Settings sliders 390 EN Large](qa-signoff-1.0.1-e/390x844-en-l-settings-sliders.png) |

---

## 7. Changes in this merge round checked against the code diff

- `src/ui/duel.ts`: adds `is-result` to the duel screen on setter/win/loss/draw results and removes it on reset. `src/style.css` uses it for `--duel-result-action-h` (64 px default, 104 px portrait, 160 px ≤360 px portrait normal, 176 px portrait Large), applied to `.duel-playfield` bottom and `.duel-actionbar` height. Verified in section 1: bar height >= content, all buttons fully visible, no scrolling.
- `src/ui/settings.ts` + `src/settings.css`: sets `--fill` from the slider value at load and on commit; replaces the native range track on the live `.set-slider input[type='range']` (with `-webkit-slider-runnable-track` / `-moz-range-track` / thumbs). Verified in section 1 by rendered pixels and rule lookup; the dead `.settings-slider` rules are removed from `style.css`.
- `src/ui/levelSelect.ts`: practice aria-label now uses `levelDisplayName(def, lang)`; tiles with a next-star hint get `has-next-star` → CSS heights 136 px (default), 160 px (≤360 px), 152 px (≥600 px). Verified in section 1 (D3, F1).
- `src/ui/collection.ts` + `src/style.css`: adds `col-tile__name--wrap` for `Moss Mushroom` and `SOLAR PHOENIX`; rule `white-space: normal; overflow-wrap: break-word` only inside `@media (max-width: 360px)`. Verified in section 2.
- `tests/collection-filter-search.test.ts`: new assertions for the narrow-wrap CSS and classes; included in the Vitest gate (section 4).

---

## 8. Non-blocking observations

1. **Campaign audit noise from the sticky header:** the generic text-overlap audit reports `CAMPAIGN` / `levels-summary` overlapping tile numbers, `Levels 31-40` or `Best 12,000` while tiles are scrolled under the sticky header (e.g. 32×11.4 px at 390 EN Large). The screenshots at that scroll position (`390x844-en-l-levels-nextstar-41.png`, `390x844-en-m-levels-scrolled-34.png`) show no visible overlap; the same noise is in sign-off #4's raw data. The E1/E2 checks in section 5 are separate measured fields, not this noise.
2. **External network noise:** 3 Home runs (1024 EN normal, 1024 ZH Large, 343 EN normal) logged one HTTP **429** from `https://neon-dodge-2xp8rz.freebuff.site/api/runs/start` (production rate limit reached by parallel runs), and 3 Calm motion runs logged one aborted `/api/scores?period=all&name=SignoffQA` request. No page errors; no check depends on these requests.
3. **Duel result bar heights differ by text size and width** (64 / 104 / 160 / 176 px). At 1024 normal the setter/win buttons wrap to 2 rows (44–46 px high) while at 1024 Large they sit in 1 row (48 px); both fully visible and not scrollable.
4. **Slider surface colour:** the live row surface is `#0A0F27`–`#0A112A`, not `#06091A` as the CSS comment says, so the real ratio is 4.23–4.29:1, not the declared 4.48:1. Still passes 3:1.
5. **Wrapped-name count at Large differs between 1× and 2×** (43 vs 28 names at 343/390 EN Large) because subpixel rounding changes which marginal names wrap; 0 clips and 0 overlaps in both.
6. **E1/E2 are ellipsis truncations** (`text-overflow: ellipsis`), not hard pixel cuts; the text is still cut short (6 px, 18 px, 36 px).

---

## 9. What could not be checked (limits)

- **Headless Chromium only (Playwright).** No real iPhone, no real iPad, no iOS Safari, no Android Chrome, no VoiceOver/TalkBack. "Focus ring visible" means a computed 3 px solid outline on every focus stop; "contrast" is computed from rendered sRGB pixels; "labels" are the DOM accessible name/aria-label.
- **Real screen readers and real keyboard hardware** were not used; Tab/Shift+Tab input is synthetic.
- **Online quick-match dialog** (server match) could not be reached: the local QA server stubs `/api/*` with empty JSON. Friend duel via `#d/<code>` (lobby, challenge, setter, win, loss, draw code paths) was tested.
- **Prod-bundle app screens** were not checked: the checks run the web `dist/` build served locally (`VITE_DEV_TOOLS=0`); no Capacitor/native app build was installed or launched, and no production deployment was tested.
- **Other engines:** the slider has Firefox (`-moz-range-*`) rules that were not exercised; Chromium's rendering was measured.
- **Motion sampling** reads the canvas at 48×36 px at ~20 Hz; a flash shorter than ~50 ms could be missed. No audio was checked.
- **Test data** is seeded through `localStorage` (5,000 sparks, 3-star best 12,000 campaign, 1 level cleared for Home, 59 for boss 60); screenshots show the seeded state.
- **Screenshots** are 1× DPR except the Collection 2× runs; animations were left running. 343 is below the 360-px narrow-wrap threshold, so its Collection screens are the only 343 Collection shots.
- **Network:** the local static server on `127.0.0.1:4180` plus incidental calls the build makes to `neon-dodge-2xp8rz.freebuff.site` (section 8). Nothing was merged, pushed to `main` or deployed; origin `main` stayed at `9b2e0b7`.

---

## 10. Release readiness

**Apart from the legal placeholders the merge round itself is clean, but this build is not ready to ship as-is.** The four sign-off #4 defects (D1, D2, D3, F1) and the Collection 343 clip are fixed and verified with numbers; all gates pass (Vitest 1,289/1,289, tsc, build, boss4, 104/104 help loads) and `release:check` fails only on the 6 legal placeholders. The remaining blockers are two 343x740 English truncations in Campaign that predate this merge:

- **E1:** all 100 Campaign tiles show `Best 12,…` instead of `Best 12,000` at 343 EN Large (6 px short).
- **E2:** the Boss Chain sub-label shows `CHAIN PRACTICE · NO REW…` at 343 EN normal (18 px short) and Large (36 px short).

**Owner actions needed:**

1. Fix E1 and E2 (small CSS changes: let the tile best line and the Boss Chain sub-label fit or wrap at ≤360 px), or explicitly accept them as known 1.0.1 issues in writing; the verdict stays **FAIL** until one of those happens.
2. Fill `CONTACT_EMAIL` and `GOVERNING_LAW` in `legal-tokens.json` (6 placeholders in `privacy.html`, `support.html`, `terms.html`) so `npm run release:check` exits 0.
3. Re-run this sign-off on the follow-up head when E1/E2 are fixed; the harness in `plans/signoff-1.0.1-e/` can be pointed at a new build unchanged.

