PASS

# QA sign-off 1.0.1-F — release merge `8da6a33`

**Verdict: PASS.** Sign-off #6 of NEON DODGE 1.0.1 on `feature/release-merge` @ `8da6a337c86a5cc0afebf443ca030077c5e40ac9` (parents `1bc6478d9a9b8b563c7ed483a82a86460c6c2936` and `4978a891fe62e3761042978022f5868389370524`). Branch `qa/signoff-1.0.1-f` is cut from `8da6a33`; `main` (origin `9b2e0b7`) was not touched; this sign-off changed no product code, did no merge and did no deploy.

Sign-off #5 failed on two 343x740 English truncations in Campaign. Both are fixed on this head and re-measured in a real browser: **0 clipped Campaign tiles** in all 8 main combos and at 343 with a 7-digit score `9,999,999`; the new English Boss Chain sub-label `PRACTICE · NO REWARDS` fits on all three cards (Campaign, countdown, result) at 343 normal and Large, and Chinese stays `连战练习 · 无奖励`. The D1, D2, D3, F1 and Collection 343 results do not move from sign-off E, except the two intended tile-height changes below.

## Release blockers (item 5)

**The only thing that blocks 1.0.1 is the 6 legal placeholders in `legal-tokens.json`:**

1. `{{CONTACT_EMAIL}}` and `{{GOVERNING_LAW}}` in `dist/privacy.html`
2. `{{CONTACT_EMAIL}}` and `{{GOVERNING_LAW}}` in `dist/support.html`
3. `{{CONTACT_EMAIL}}` and `{{GOVERNING_LAW}}` in `dist/terms.html`

`npm run release:check` exits 1 with exactly these 6 matches and no other string. No product defects block 1.0.1. Section 5 lists the non-blocking notes (one pre-existing cosmetic label overflow, already left unchanged by the fix) and the limits of this check.

---

## 0. What was tested

- **Head:** `8da6a337c86a5cc0afebf443ca030077c5e40ac9` = merge of `1bc6478` (sign-off E head) + `fix/campaign-343-fix` `4978a89` (fix commit `17cbc34`).
- **Product diff since `1bc6478`:** `src/game/strings.ts` (EN `chain.intro` → `PRACTICE · NO REWARDS`), `index.html` (3 default texts), `src/style.css` (2 rules: `@media (max-width: 360px) .screen--levels .level-tile__best` wraps; `html[data-text-size='l'] .screen--levels .level-tile.has-next-star` height 176 px inside the `max-width: 360px` block), `tests/boss-chain-practice.test.ts`, `tests/browser/boss-chain-practice.mjs` (expected EN text), plus `docs/CAMPAIGN-343-FIX-1.0.1.md` and `docs/campaign-343-fix/*`. Nothing else in `src/` or `tests/`.
- **Build served for all release checks:** `npm run build` on `8da6a33`; `dist/sw.js` `VERSION = '238c9e3440de28d8'`; `dist/index.html` meta `neon-build-dev-tools` = `off`.
- **Browser:** Playwright headless Chromium. Viewports **343x740**, **390x844** (mobile + touch), **1024x768**; EN and ZH; text sizes normal (`m`) and Large (`l`); Collection at DPR 1× and 2×.
- **Release static server:** `127.0.0.1:4180` serving `dist/` (`plans/signoff-1.0.1-f/serve.mjs`). The Boss Chain countdown/result flow (`e2-chain.mjs`) and `tests/browser/boss-chain-practice.mjs` run on a Vite dev server with the `?debug` hooks, because the release `dist` has no debug hooks (see section 5).
- **Seeds (through the app's own `localStorage` keys):** username `SignoffQA`, 5,000 sparks, `ship-starhopper` owned and selected, onboarding done; 100 levels cleared, 3 stars, best 12,000 (except the 7-digit runs: best `9,999,999`); buttons 15/30/45/60/75 cleared for the Boss Chain runs.

Runs done (raw JSON in `plans/signoff-1.0.1-f/out/`, harness in `plans/signoff-1.0.1-f/`, both untracked):

| Check | Runs | Result |
| --- | ---: | --- |
| Gates on `8da6a33` | 5 commands | tsc 0; Vitest 0 (113 files / 1,289 tests); build 0; `release:check` 1 (6 legal placeholders only); `boss4:check` 0 |
| `tests/browser/boss-chain-practice.mjs` | 1 | **748/748 checks passed**, exit 0 (343x720 and 1024x768, EN + ZH, chain flow, calm/reduce motion, fail/clear cards, storage) |
| Help pages (`help-check.mjs`) | 104 loads | 52 pages (26 EN + 26 ZH) × 2 sizes, 104/104 pass |
| Campaign levels (`levels-check.mjs`) | 12 | 343/390/1024 × EN/ZH × normal/Large, 100 tiles each: **all checks pass** (32–38 per run), 0 clipped tiles |
| 7-digit score (`levels-check.mjs BEST=9999999`) | 4 | 343 × EN/ZH × normal/Large, best `9,999,999`: **all checks pass** (32/32, 37/37), 0 clipped |
| Boss Chain sub-label flow (`e2-chain.mjs`) | 8 combos | 343 EN/ZH × normal/Large, 390 EN ×2, 1024 EN ×2; entry + countdown + result cards: **200/200 checks pass** |
| Collection (`col-check.mjs`) | 24 | 343/390/1024 × EN/ZH × normal/Large × DPR 1×/2×, 410 names each: **791/791 checks pass** |
| Duel (`duel-check.mjs`) | 12 | 343/390/1024 × EN/ZH × normal/Large: **936/936 checks pass** (78/78 each) |
| Settings sliders (`slider-check.mjs`) | 12 | 2 sliders each, **17/17 checks each**, rendered-pixel contrast |
| Home (`home-tab.mjs`) | 10 | 343 EN normal, 343 ZH Large, 390 ×4, 1024 ×4: 25/25 checks each |
| Reduce Motion / Calm play (`motion-check.mjs`) | 8 | 4 system, 3 calm, 1 default: all checks pass (11/11, 13/13, 8/8) |
| Screens (`screens.mjs`) | 12 | 343/390/1024 × EN/ZH × normal/Large, exit 0 |
| START CHAIN label probe | 5 | 343 × EN/ZH × normal/Large (1× and 3×) |

Screenshots: **603 PNG files** in `docs/qa-signoff-1.0.1-f/` (49 MB; no other file types).

---

## 1. E1 and E2 — fixed

### E1 — Campaign tile best score fits at 343 (and a 7-digit score fits)

All 12 main runs (100 tiles each = 1,200 tiles): `best` count 100, **overflow 0**, lines fit inside their box and tile 100/100, no best line overlaps the tile name or next-star hint, **tile audit issues 0** (was 8 at 343 EN Large in sign-off E).

| Combo | Best text | Wrapped / 100 | Lines (box 73 px at 343) | Tile height (regular / next-star) | Result |
| --- | --- | ---: | --- | --- | --- |
| 343x740 EN normal | `Best 12,000` | 0 | 1 line, 68 px | 104 / 160 px | fits, unchanged (white-space normal, clip; 1 line) |
| **343x740 EN Large** | `Best 12,000` | **100** | **2 lines: `Best` 30 px / `12,000` 45 px** | **104 / 176 px** | **fits, 0 clipped**; box 73x26, scrollH = clientH = 26 |
| 343x740 ZH normal | `最佳 12,000` | 0 | 1 line, 62 px | 104 / 160 px | fits, unchanged |
| 343x740 ZH Large | `最佳 12,000` | 0 | 1 line, 71 px | 104 / 176 px | fits, unchanged |
| 390x844 EN normal / Large | `Best 12,000` | 0 / 0 | 1 line | next-star 136 px | unchanged: `nowrap`, `ellipsis`, 0 overflow |
| 390x844 ZH normal / Large | `最佳 12,000` | 0 / 0 | 1 line | next-star 136 px | unchanged, 0 overflow |
| 1024x768 EN normal / Large | `Best 12,000` | 0 / 0 | 1 line | next-star 152 px | unchanged, 0 overflow |
| 1024x768 ZH normal / Large | `最佳 12,000` | 0 / 0 | 1 line | next-star 152 px | unchanged, 0 overflow |

- **7-digit score `9,999,999`** (4 runs at 343x740, seed best `9,999,999`): **0 overflow, 0 tile issues, 0 clipped names, 0 overlaps, 100/100 tiles wrap to 2 lines** in every combo, inside the regular 104 px tile and its 73 px box. Lines: EN Large `Best` 30 / `9,999,999` 66 px; EN normal 26 / 57 px; ZH Large `最佳` 22 / `9,999,999` 66 px; ZH normal 20 / 57 px. With this seed all best scores exceed the 3-star threshold, so no tile shows a next-star hint; the 7-digit runs therefore skip the "tiles 39–41 have a hint" precondition check (by design in the harness), and every other check passes.
- **Next-star tiles 39–41 at 343:** EN Large and ZH Large are **176 px** (scroll 172/172, 3-line hint, bottom gap 16.19 px EN / 29.41 px ZH, all inside tile); 343 normal stays **160 px** (EN 3 lines gap 23.00 px, ZH 2 lines gap 39.25 px); 390 **136 px**; 1024 **152 px**. F1 holds in all runs.

![343 EN Large Campaign top: Best / 12,000 wrapped, PRACTICE · NO REWARDS](qa-signoff-1.0.1-f/343x740-en-l-levels-top.png)
![343 EN normal Campaign top](qa-signoff-1.0.1-f/343x740-en-m-levels-top.png)
![Tile 39 343 EN Large: 2-line best + 3-line hint inside 176 px](qa-signoff-1.0.1-f/343x740-en-l-levels-nextstar-39-zoom.png)
![Tile 39 343 EN Large 7-digit score 9,999,999](qa-signoff-1.0.1-f/343x740-en-l-7d-levels-nextstar-39-zoom.png)

### E2 — Boss Chain sub-label on all three cards

Text is the same on all three cards in all 12 Campaign runs and in the 8 chain-flow runs: EN **`PRACTICE · NO REWARDS`**; ZH **`连战练习 · 无奖励`** (unchanged).

Chain-flow runs (`e2-chain.mjs`, real screens via the chain flow: Campaign entry → start → win boss 1 → countdown → skip → lose boss 2 → result; `#chain-entry-intro`, `#chain-countdown-note`, `#chain-result-eyebrow`):

| Combo | Entry card (`#chain-entry-intro`, 161 px block, nowrap/ellipsis) | Countdown card (`#chain-countdown-note`) | Result card (`#chain-result-eyebrow`) |
| --- | --- | --- | --- |
| **343 EN normal** | 139.344 px in 161 → **21.656 px spare**, 1 line, no overflow | 175.484 px in 175 px box, 1 line, scrollW = clientW = 175 | 167.203 px in 167 px box, 1 line, scrollW = clientW = 167 |
| **343 EN Large** | 155.047 px in 161 → **5.953 px spare**, 1 line, no overflow | 208.266 px in 208 px box, 1 line, scrollW = clientW = 208 | 196.984 px in 197 px box, 1 line, scrollW = clientW = 197 |
| **343 ZH normal** | `连战练习 · 无奖励` 77.406 px in 161 → 83.594 px spare | 97.813 px in 98 px box, 1 line | 92 px in 92 px box, 1 line |
| **343 ZH Large** | 86.219 px in 161 → 74.781 px spare | 116.125 px in 116 px box, 1 line | 103.813 px in 104 px box, 1 line |
| 390 EN normal / Large | 139.344 / 155.047 px in 208 → 68.656 / 52.953 px spare | 175.484 / 208.266 px, 1 line | 167.203 / 196.984 px, 1 line |
| 1024 EN normal / Large | 139.344 / 155.047 px in 742 → 602.656 / 586.953 px spare | 175.484 / 208.266 px, 1 line | 167.203 / 196.984 px, 1 line |

In all 8 combos: text matches on the three cards, visible, one line, `scrollWidth == clientWidth` (no ellipsis), box height not clipped, text inside its own box (0.5 px tolerance) and inside the card, spare ≥ 0 on the fixed-width entry block. Countdown and result labels are auto-width elements (`white-space: normal; text-overflow: clip`): their box equals the text width, so the measured width is 0.1–0.5 px above the box (glyph bearings); they do not overflow, wrap or clip. 0 page errors, 0 console errors. Entry card size unchanged: 311x72 at 343, 358x72 at 390, 956x80 at 1024.

![343 EN Large countdown card](qa-signoff-1.0.1-f/343x740-en-l-chain-countdown.png)
![343 EN Large result card](qa-signoff-1.0.1-f/343x740-en-l-chain-result.png)
![343 ZH normal countdown card, unchanged Chinese](qa-signoff-1.0.1-f/343x740-zh-m-chain-countdown.png)
![343 EN normal entry card](qa-signoff-1.0.1-f/343x740-en-m-chain-entry.png)

---

## 2. Regression — nothing moved except the two intended tile heights

### D1 — Duel result bar and buttons

12 runs (`duel-check.mjs`): **78/78 checks each, 936/936 in total**; `clipped=[]` in every run; 0 issues on lobby/challenge/setter/win/loss; 0 tap targets below 44 px; 0 page/console errors, 0 failed requests. Bar height / content (sh/ch) and rows, same values as sign-off E:

| Combo | Setter | Win | Loss |
| --- | --- | --- | --- |
| 343x740 EN normal | 160 / 159, 3 rows | 160 / 159, 3 rows | 160 / 159, 2 rows |
| 343x740 EN Large | 176 / 175, 3 rows | 176 / 175, 2 rows | 176 / 175, 1 row |
| 343x740 ZH normal | 160 / 159, 3 rows | 160 / 159, 2 rows | 160 / 159, 2 rows |
| 343x740 ZH Large | 176 / 175, 2 rows | 176 / 175, 2 rows | 176 / 175, 1 row |
| 390x844 EN / ZH normal | 104 / 103, 3 rows | 104 / 103, 3 / 2 rows | 104 / 103, 2 rows |
| 390x844 EN Large | 176 / 175, 3 rows | 176 / 175, 2 rows | 176 / 175, 1 row |
| 390x844 ZH Large | 176 / 175, 2 rows | 176 / 175, 1 row | 176 / 175, 1 row |
| 1024x768 (all 4) | 64 / 63, 1–2 rows | 64 / 63, 1–2 rows | 64 / 63, 1–2 rows |

### D2 — Settings slider track

12 runs × 2 sliders, **17/17 checks each**: rule gradient `#22d3ee 0 var(--fill, 70%), #7A72A3 var(--fill, 70%) 100%`, `--fill = 70%`, `appearance: none`, track 4 px, value `70`. Rendered pixels: unfilled `#7A72A3` on row surface `#0A0F27`–`#0A112A` → **4.23–4.29:1**; filled `#22D3EE` → **10.32–10.46:1** (same as E; the small per-run changes come from the animated starfield behind the slider row). Per combo SFX / music: 343 EN-m 4.26/4.27, EN-l 4.25/4.26, ZH-m 4.26/4.29, ZH-l 4.25/4.26; 390 EN-m 4.26/4.26, EN-l 4.23/4.26, ZH-m 4.26/4.26, ZH-l 4.23/4.26; 1024 EN-m 4.26/4.27, EN-l 4.23/4.26, ZH-m 4.26/4.27, ZH-l 4.23/4.26.

![Duel setter result 343 EN Large](qa-signoff-1.0.1-f/343x740-en-l-duel-setter-result.png)
![Slider row 343 EN Large](qa-signoff-1.0.1-f/343x740-en-l-slider-set-vol-sfx.png)

### D3 — ZH practice aria-labels

All 12 Campaign runs: EN unchanged (`PRACTICE` / `PRACTICE — PULSE WARDEN`, `TWIN TIDE`, `LOCK CORE`, `ECHO CORE`, `BOUNCE CORE`); ZH `练习` / `练习 — 脉冲守卫` (15), `练习 — 双子潮汐` (30), `练习 — 锁定核心` (45), `练习 — 回声核心` (60), `练习 — 反弹核心` (75); 0 Latin in ZH practice/halfway aria (only `试炼 I`, `试炼 II` at L10/L20 keep a Roman numeral).

![ZH practice button on boss 15, 343 ZH Large](qa-signoff-1.0.1-f/343x740-zh-l-levels-boss15.png)

### F1 — Next-star hint inside tiles 39–41

All 12 runs: hint lines inside the tile (vertical and horizontal), tile `scrollHeight == clientHeight`, 0 overlaps, 0 clipped names. **Moved vs sign-off E:** at **343 Large only**, next-star tiles 39–41 went from 160 to **176 px (+16 px)** in EN and ZH; their hint bottom gap went from 13.41 to **16.19 px EN (+2.78)** and **29.41 px ZH (+16.00)**. No other combo moved:

| Combo | Tile height | Tile scroll (sh/ch) | Hint lines | Bottom gap | Same as E? |
| --- | ---: | --- | ---: | ---: | --- |
| 343 EN normal | 160 | 156/156 | 3 | 23.00 px | yes |
| 343 EN Large | **176** | 172/172 | 3 | **16.19 px** | **+16 px / +2.78 px (intended)** |
| 343 ZH normal | 160 | 156/156 | 2 | 39.25 px | yes |
| 343 ZH Large | **176** | 172/172 | 3 | **29.41 px** | **+16 px / +16.00 px (intended)** |
| 390 EN Large | 136 | 132/132 | 2 | 8.09–8.10 px | yes |
| 390 EN normal | 136 | 132/132 | 2 | 15.25 px | yes |
| 390 ZH Large | 136 | 132/132 | 2 | 8.10 px | yes |
| 390 ZH normal | 136 | 132/132 | 2 | 15.25 px | yes |
| 1024 EN Large | 152 | 148/148 | 2 | 7.89 px | yes |
| 1024 EN normal | 152 | 148/148 | 2 | 14.61 px | yes |
| 1024 ZH Large | 152 | 148/148 | 2 | 7.89 px | yes |
| 1024 ZH normal | 152 | 148/148 | 2 | 14.61 px | yes |

### Collection 343 name wrap

24 runs (`col-check.mjs`, 343/390/1024 × EN/ZH × normal/Large × DPR 1×/2×): **791/791 checks, 9,840 name measurements (410 each)**, 0 clipped, 0 name overlaps, 0 other-tile overlaps, 0 badge/star overlaps, 0 tiny taps (424 taps per run, min 48x44), audit 0, logs 0/0/0/0. Same values as sign-off E:

- 343 EN normal wraps exactly the two names: `Moss Mushroom` → `Moss` 32.13 / `Mushroom` 64.25 px; `SOLAR PHOENIX` → `SOLAR` 39.91 / `PHOENIX` 53.47 px (2 lines, inside own cell, not clipped).
- Wrapped names at Large: 343 EN 43 (1×) / 28 (2×); 390 EN 43 (1×) / 28 (2×); 0 at 343 ZH, 390 ZH, 1024. Max 2 lines.
- Names past their own tile cell (glyph overhang into the 14 px gap, 0 overlaps): 343 EN normal 2 — `GALAXY CRUISER` 6.92 px, `MONSTER TRUCK` 7.14 px; 390 EN normal 3 (2×: 4, adds `SOLAR PHOENIX` 1.16); 0 in 343 EN Large, 343 ZH, 390 EN Large, 390 ZH, 1024. `PHANTOM RACER` and `AURORA WHALE` are `secret` tier and show `???` when not owned (see section 4), so they do not add wider names on the release build.
- Pill: `boxBottom − pillBottom = 4.00 px`, `pillLeft − boxLeft = 4.00 px`; tile heights 114.19 / 127.38 / 128.08 px at 343 EN normal; `Selected` / `✓ Equipped` (ZH `已选中` / `✓ 已装备`).

![Collection 343 EN normal selected tile](qa-signoff-1.0.1-f/343x740-en-m-selected-tile-screen.png)
![Collection 343 EN normal, former sparse row 2x](qa-signoff-1.0.1-f/343x740-en-m-2x-former-overlap-galaxy-cruiser-vs-nova-titan.png)

### Other sweeps

- **Home:** 10 runs, 25/25 checks each, audit 0. (The 10-run set covers 343 EN normal, 343 ZH Large, 390 ×4, 1024 ×4; sign-off E ran 12.)
- **Reduce Motion / Calm play:** 8 runs, all checks pass. System Reduce Motion: camp maxJump 0, bright 0.12–0.46%; boss maxJump 0.01–0.04, bright 0.12–0.41%, bar visible; crate tReveal 65–86 ms → Done 1412–1428 ms, `calmOpen: true`, running animations `[]`. Calm play: camp maxJump 0–0.01, boss 0.01–0.02, crate 77–106 ms → 1412–1431 ms, `[]`. Default: crate 3210 → 8314 ms, running `[nebula-a, nebula-b, secret-reveal-aura, sheen]`.
- **Help pages:** 52 pages (26 EN + 26 ZH), 104/104 loads pass at 390x844 and 1024x768, 0 console errors, 0 failed requests, 0 bad responses.
- **Screens:** 12 runs, exit 0, 8 shots each (Settings, Shop, crate sheet/spin/reveal, Collection top/search).

---

## 3. Gates on `8da6a33`

| Command | Exit | Result |
| --- | ---: | --- |
| `npx tsc --noEmit` | 0 | clean |
| `NODE_OPTIONS=--max-old-space-size=4096 npx vitest run --maxWorkers=4 --testTimeout=15000` | 0 | **113 test files passed, 1,289 tests passed** (87.82 s) |
| `npm run build` | 0 | built in 2.70 s; `dist/sw.js` `VERSION = '238c9e3440de28d8'`; meta `neon-build-dev-tools` = `off` |
| `npm run release:check` | **1** | **only the 6 legal placeholders**: `{{CONTACT_EMAIL}}` and `{{GOVERNING_LAW}}` in `dist/privacy.html`, `dist/support.html`, `dist/terms.html` |
| `npm run boss4:check` | 0 | `PASS EN + zh boss4 strings exact` — `BOSS 04 ECHO CORE check passed.` |
| `node tests/browser/boss-chain-practice.mjs` | 0 | **748/748 checks passed** (343x720 + 1024x768, EN + ZH) |

Gate log: `/tmp/signoff-f-gates.log` (not committed). The Vitest log contains happy-dom teardown noise (`DOMException [AbortError]: The operation was aborted`, 50 lines, from `teardownWindow`); it does not fail any test and the run exits 0. Sign-off E's gate log had 0 such lines; the tests and counts are the same (1,289 passed).

---

## 4. Wording fix — which names are wider than 97 px at 343 English

- `docs/QA-SIGNOFF-1.0.1-D.md` is **not in this branch's tree**: it exists only on `qa/signoff-1.0.1-d` (`42b8049`). Its text was checked: it has no 343 Collection "four names" sentence (its 343 run covered Duel only; the Collection matrix in D is 390/1024). Nothing to change there, and no history was rewritten.
- The sentence is in **`docs/COLLECTION-TILE-NAME-FIT-1.0.1.md`**, in the 343 px section (lines 223 and 278). Both places now say that on the release build only **two** names are wider than 97 px at 343 EN normal: `GALAXY CRUISER` +6.922 and `MONSTER TRUCK` +7.141; `PHANTOM RACER` and `AURORA WHALE` are `secret` tier (`src/game/crates.ts`: `tier: 'secret'`) and show `???` (`col.secret`) until owned, so their names do not render; the earlier +8.141 / +1.375 numbers came from a baseline save that owned every ship. Both lines are also re-measured in this sign-off: on a release save the 343 EN normal run lists exactly `GALAXY CRUISER` 6.92 px and `MONSTER TRUCK` 7.14 px as past their own cell.

---

## 5. Non-blocking notes, limits, and release statement

### Non-blocking notes (nothing here blocks 1.0.1)

1. **Pre-existing `START CHAIN` label overhang at 343 EN Large.** `#btn-chain-start` is 112 px wide (x 204–316, 8 px side padding). At 343 EN Large the label `START CHAIN` is 111.08 px of advance (1×) / 108.28 px (3×) and ends at x 323.08 (1×) / 320.28 (3×) — **7.08 px (1×) / 4.28 px (3×) past the cyan button's right edge**. The text colour is `rgb(11, 15, 26)` and the entry card background is the same `rgb(11, 15, 26)`, so the part of the final `N` outside the pill is dark on dark and the label reads as `START CHAI`. The text is inside the card (card right edge 327; 3.92 px margin) and no ancestor clips it. **Identical pixels on `1bc6478`** (see `/tmp/e-343-en-l-top.png` extraction vs this head; both `343x740-en-l-levels-top.png`), and already recorded as pre-existing and left unchanged in `docs/CAMPAIGN-343-FIX-1.0.1.md`. Not part of E1/E2 and not caused by this merge. At 343 EN normal (text 94.19 px) and ZH normal/Large (57.41 / 49.92 px) the label fits.
2. **Sticky-header audit noise** (same as signs E and D): generic audit reports `levels-summary` / `CAMPAIGN` overlapping a scrolled tile (e.g. 343 EN Large: `"100/100 CLEARED · 300/300 ★ · 100%" overlaps "GATEKEEPER" by 73.0x3.6 px`; 1024 EN normal: `"CAMPAIGN" overlaps "Levels 31-40" by 68.6x8.2 px`). Screenshots at those positions show no visible overlap. Tile audit issues are 0 in every run.
3. **10-digit scores:** the fix doc notes that the 10-digit cap `1,000,000,000` (not reachable in play) wraps to 3 lines and overflows a 104 px tile by 3.5 px (343 normal) / 8.656 px (343 Large). 7-digit `9,999,999` fits everywhere (section 1).
4. **Vitest teardown noise:** 50 `AbortError` lines from happy-dom in the gate log (section 3); all 1,289 tests pass, exit 0.
5. **External network noise:** 7 runs logged an aborted request or a 429 from `neon-dodge-2xp8rz.freebuff.site` — Home: `home-1024x768-zh-normal` (429 + aborted `/api/runs/start`), `home-343x740-zh-large` and `home-390x844-en-large` (aborted `/api/runs/start`); motion: `motion-390x844-en-large-system` and `motion-390x844-en-large-calm` (429 + aborted `/api/runs/start`), `motion-1024x768-zh-normal-calm` and `motion-390x844-zh-large-calm` (aborted `/api/scores`). No page errors; no check depends on these calls.
6. **Dev server for the countdown and result cards:** the Boss Chain countdown/result screens were driven and measured on the Vite dev server with `?debug` hooks (same source, same `index.html` strings and CSS as `dist/`); the release `dist` has no debug hooks. The Campaign entry card, the primary E2 target, was measured on the release `dist` in all 12 Campaign runs. `tests/browser/boss-chain-practice.mjs` also runs against the Vite dev server (that is how the test is built).

### What could not be checked (limits)

- Headless Chromium (Playwright) only. No real iPhone/iPad, no iOS Safari, no Android Chrome, no real screen reader (VoiceOver/TalkBack) and no hardware keyboard.
- Online quick-match dialog (server match) not reachable: the local server stubs `/api/*`; the dev-server Boss Chain runs stub `/api/**` with `{ok:true}`. Friend duel via `#d/<code>` was tested.
- Prod-bundle native app screens were not built or checked; the release checks serve the web `dist/` build over localhost. No deploy.
- Other engines (Firefox `-moz-range-*` slider rules) were not run.
- Motion sampling (48x36 px canvas, ~20 Hz) can miss flashes shorter than ~50 ms; no audio was checked.
- Seeded `localStorage` saves (5,000 sparks, 3-star best 12,000 or 9,999,999, `ship-starhopper`); screenshots show seeded state. Screenshots are 1× DPR except the Collection 2× runs and the two 3× `boss-chain-entry-3x` probes.
- `main` on origin stayed at `9b2e0b7`; nothing was merged or deployed by this sign-off.

### Release statement

**PASS.** E1 and E2 are fixed and verified in the browser on the merged head `8da6a33`: 0 clipped Campaign tiles at 343x740 EN normal/Large, ZH, 390 and 1024 (plus 4 runs with `9,999,999`), and `PRACTICE · NO REWARDS` fits on the Campaign card, the countdown card and the result card at 343 EN normal (21.656 px spare on the entry block) and Large (5.953 px spare), with Chinese unchanged. D1, D2, D3, F1 and Collection 343 pass with the same numbers as sign-off E; the only moves are the intended next-star tile heights at 343 Large (160 → 176 px) and their hint gaps. All gates pass; `tests/browser/boss-chain-practice.mjs` passes 748/748. The single release blocker is the **6 legal placeholders** (`{{CONTACT_EMAIL}}`, `{{GOVERNING_LAW}}` in `privacy.html`, `support.html`, `terms.html`). **Owner action:** fill `CONTACT_EMAIL` and `GOVERNING_LAW` in `legal-tokens.json` and re-run `npm run release:check` (expect exit 0), then release. Optional follow-up: the pre-existing `START CHAIN` label overhang at 343 EN Large (7.08 px at 1×, same as `1bc6478`) and support for 8+ digit scores.

---

## 6. Screenshots

`docs/qa-signoff-1.0.1-f/` holds **603 PNG files** (49 MB). Per combo (12 combos: 343/390/1024 × EN/ZH × normal/Large): Campaign top, boss 15/30/60, last, longest-name zoom, tiles 39/40/41 with zooms; duel lobby, challenge, setter result, win result, loss result; two slider crops; 10 Home shots; 12 screens sets; Collection 24 runs (top, search, selected tile/screen/zoom, GINGERBREAD tile, former-overlap zooms; 2× variants add 78 files). Extra evidence: 52 `*-7d-*` files (7-digit score runs), 24 `*-chain-{entry,countdown,result}.png` files (8 combos from `e2-chain.mjs`), 4 `343x740-{en,zh}-{m,l}-boss-chain-entry-3x.png` probes, `343x740-en-l-boss-chain-entry-zoom.png`.

| | | |
| --- | --- | --- |
| ![343 EN Large Campaign top](qa-signoff-1.0.1-f/343x740-en-l-levels-top.png) | ![343 ZH Large Campaign top](qa-signoff-1.0.1-f/343x740-zh-l-levels-top.png) | ![390 EN normal Campaign top](qa-signoff-1.0.1-f/390x844-en-m-levels-top.png) |
| ![1024 EN normal Campaign top](qa-signoff-1.0.1-f/1024x768-en-m-levels-top.png) | ![343 EN Large boss chain entry 3x](qa-signoff-1.0.1-f/343x740-en-l-boss-chain-entry-3x.png) | ![343 EN normal boss chain entry 3x](qa-signoff-1.0.1-f/343x740-en-m-boss-chain-entry-3x.png) |
| ![343 EN Large duel setter result](qa-signoff-1.0.1-f/343x740-en-l-duel-setter-result.png) | ![343 EN Large slider](qa-signoff-1.0.1-f/343x740-en-l-slider-set-vol-sfx.png) | ![343 ZH Large boss 15 practice](qa-signoff-1.0.1-f/343x740-zh-l-levels-boss15.png) |

