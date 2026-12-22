FAIL

# QA sign-off 1.0.1-D — release merge `ced7a1e`

**Verdict: FAIL.** Sign-off #4 of the 1.0.1 accessibility merge on `feature/release-merge` @ `ced7a1eb22a2c1d371d4001570b4776125bc7b48` (merge of `91165d2` + `fix/accessibility-1.0.1` `49eccc5`). Base was `ced7a1e`; the report is written on branch `qa/signoff-1.0.1-d`. No product code was changed, nothing was deployed, `main` was not touched.

Three defects block sign-off and one more pre-existing defect was found in the same screens:

| ID | Defect | From this merge? | Fails requirement |
| --- | --- | --- | --- |
| **D1** | Duel result action bar clips the action buttons at 390x844 and 343x740 in Large text (and by 0.5–1.5 px in normal text) | No — same numbers on `91165d2` | 7 (no control unreachable / partially hidden) |
| **D2** | Settings slider unfilled track is **not fixed**: the changed CSS rule matches 0 elements; the live slider track stays at **1.76:1** before and after | Yes — the merge changes the wrong selector | 5 (contrast fixes, before/after) |
| **D3** | ZH practice buttons: visible text is localized (`练习`) but 5 aria-labels mix English boss names (`练习 — PULSE WARDEN`, …) | Yes — the merge localizes the visible text only | 3 (labels in EN and ZH) |
| **F1** | Campaign tiles that show the "next star" hint clip that hint at the tile bottom (tiles 39–41 in the test data; EN and ZH, normal and Large, 390 and 1024) | No — pre-existing, outside the merge diff | 2 (found while checking all 100 tiles) |

What passed: all gates on `ced7a1e`; all 100 Campaign level names fit in EN and ZH at 390 and 1024 (0 clipped, 0 overlaps, 0 past own tile, 0 past the star); the `lv.grid` label, first/last level and halfway labels; Home Tab order, ring and all five actions; 6 of 7 contrast fixes; the full Collection regression (18 runs, 410 names each, 0 overlaps, 0 clips, pill 4.00 px); the duel keyboard fix (focus moves to the visible panel heading, Tab and Shift+Tab leave the panel and wrap back, all controls reachable, no trap); Reduce Motion and Calm play on Campaign, boss 60 and the crate reveal; 326 screenshots.

---

## 0. What was tested, and the runs done

- **Head:** `ced7a1eb22a2c1d371d4001570b4776125bc7b48`. **Before build:** `91165d2`, built locally from `git archive 91165d2` and served on a second port (`sw 82ddc0a4d92eab6f`) for the before/after contrast numbers and the duel action-bar comparison.
- **Web release served for all browser checks:** `npm run build` on `ced7a1e`; `dist/sw.js` `VERSION = 'e9fb4b371c0dc1fc'`, local staging cache `e9fb4b371c0dc1f0`; `dist/index.html` meta `neon-build-dev-tools` = `off`; `__neonDodge` is absent.
- **Browser:** Playwright headless Chromium (limit: no real device; see section 12). Viewports: phone **390x844** (mobile + touch) and iPad **1024x768**; one extra duel run at **343x740**. Languages: EN and ZH. Text sizes: normal (`html[data-text-size='m']`, `--text-scale: 1`) and Large (`html[data-text-size='l']`, `--text-scale: 1.15`), set through Settings (`#set-text-m` / `#set-text-l`).
- **Running before every browser run:** local static server on `127.0.0.1:4180` serving the `ced7a1e` web build. No network beyond localhost.
- **Seeded data (through the app's own `localStorage` keys):** `neonDodge.username = SignoffQA`, 5,000 sparks, `ship-starhopper` selected, onboarding/tutorial done. Seeds: all 100 levels cleared with 3 stars / best 12,000 (Campaign levels, Collection, screenshots); level 1 cleared + last mode `camp:2` (Home Tab, so Continue is visible); 59 levels cleared (boss 60 run).

Runs done (raw JSON is in `plans/signoff-1.0.1-d/out/`, harness in `plans/signoff-1.0.1-d/`, both untracked):

| Check | Runs | What each run did |
| --- | ---: | --- |
| Gates (`ced7a1e`) | 7 | `tsc --noEmit`; full Vitest; `npm run build`; `npm run release:check`; `npm run boss4:check`; `npm run build` again; help-page check |
| Help pages (`help-check.mjs`) | 104 page loads | 26 EN + 26 ZH = 52 pages loaded at 390x844 and 1024x768 |
| Campaign levels (`levels-check.mjs`) | 8 | 390/1024 × EN/ZH × normal/Large; 100 tiles measured in each |
| Home Tab order (`home-tab.mjs`) | 8 | 390/1024 × EN/ZH × normal/Large; 17 controls, full Tab cycle + Shift+Tab wrap; 5 button destinations (fresh reload each) |
| Contrast (`contrast.mjs`) | 8 | new build × 4 combos (390/1024 × EN/ZH Large) + old build × 4 combos (Large) |
| Collection (`col-check.mjs`) | 18 | the same 18-run matrix as sign-off C (8 matrix + 2 DPR-2 + 8 selected-skin) |
| Duel (`duel-check.mjs`) | 9 | 8 matrix runs (390/1024 × EN/ZH × normal/Large) + 1 at 343x740 EN Large; lobby, challenge, setter/win/loss result panels, Tab both ways, action-bar layout |
| Reduce Motion / Calm play (`motion-check.mjs`) | 10 | system Reduce Motion × 4, Calm play × 4 (390/1024 × EN/ZH), default baseline × 2 |
| Screens (`screens.mjs`) | 8 | 390/1024 × EN/ZH × normal/Large: Shop, crate sheet, crate spin, crate reveal, Collection search, Settings |
| Old-build probes | 3 | `91165d2`: 390 EN Large and 390 EN normal duel action-bar layout; slider live-track measurement (part of the 4 old contrast runs) |

---

## 1. Defects (exact numbers and how to reproduce)

### D1 — Duel result action bar clips the action buttons (390x844 and 343x740, Large; 0.5–1.5 px in normal)

`#duel-actionbar` is 390 px wide × **96 px** tall (y 748–844 at 390x844; y 644–740 at 343x740), `display:flex; align-items:center; justify-content:center; overflow:hidden`, and `#duel-actionbar .duel-actions` is a wrapping flex row (362 px wide, `gap:8px`). At Large text the 48 px buttons wrap to 3 rows = 160 px of content in a 95 px client box, so the centered content overflows **31.5 px above** and **32.5 px below** the bar. The document is 844/844 px (not scrollable) and the result panel is 302/302 px (not scrollable), so the clipped parts cannot be scrolled into view.

Measured on `ced7a1e` (element rects, CSS px):

| Run | Panel | Action bar scrollHeight / clientHeight | Button | y–bottom | Clipped | Visible height of 48 px |
| --- | --- | --- | --- | --- | --- | ---: |
| **390x844 EN Large** | setter (`duel-setter-result`) | **128 / 95** | `Copy link` | 716.5–764.5 | **top 31.5 px** (above bar top 748) | **16.5 px** |
| | | | `Let them try on this iPad` | 772.5–820.5 | 0 | 48 px |
| | | | `New field` | 828.5–876.5 | **bottom 32.5 px** (below viewport 844) | **15.5 px** |
| **390x844 EN Large** | win (`duel-win`) | **100 / 95** | `Send it back` | 744.5–792.5 | top 3.5 px | 44.5 px |
| | | | `Copy result` | 744.5–792.5 | top 3.5 px | 44.5 px |
| | | | `Play solo` | 800.5–848.5 | bottom 4.5 px | 43.5 px |
| **390x844 EN Large** | loss (`duel-loss`) | 95 / 95 | `Try again`, `Copy result` | 772.5–820.5 | 0 | 48 px |
| **343x740 EN Large** | setter / win / loss | 128/95, 100/95, 95/95 | same five buttons as above | bar 644–740 | **same numbers**: 31.5, 32.5; 3.5, 3.5, 4.5 | 16.5 / 15.5; 44.5 / 44.5 / 43.5 |
| **390x844 ZH Large** | setter | 100 / 95 | `Copy link` (复制链接) | — | top 3.5 px | 44.5 px |
| | | | `Let them try on this iPad` (让好友在这台 iPad 上挑战) | — | top 3.5 px | 44.5 px |
| | | | `New field` (新场地) | — | bottom 4.5 px | 43.5 px |
| **390x844 EN normal** | setter | 97 / 95 | `Copy link` | 747.5–793.5 | top 0.5 px | 45.5 px |
| | | | `New field` | 801.5–845.5 | bottom 1.5 px | 42.5 px |
| **390x844 EN normal** | win | 97 / 95 | `Send it back`, `Play solo` | 747.5–793.5, 801.5–845.5 | top 0.5 px, bottom 1.5 px | 45.5, 42.5 px |
| **390x844 ZH normal** | setter | 97 / 95 | `Copy link`, `New field` | — | top 0.5 px, bottom 1.5 px | 45.5, 42.5 px |
| **1024x768, all 4 combos** | setter, win, loss | 63 / 63 (bar 1024 × 64, y 704–768) | all | 712.5–713.5 + 46/48 | **0** | full |

- A text audit also flags `text-clipped-y`: `New field` ink 846.0–857.0 is inside the action bar 748.0–844.0 (390 EN Large and 343 EN Large).
- Keyboard and pointer still activate the buttons (Playwright clicked `#btn-duel-newfield` and the app entered `duel-run`), and Tab reaches every control (section 8). The defect is visual: part of `Copy link` and 2/3 of `New field` are hidden.
- **Old build `91165d2`:** 390 EN Large gives the **same numbers** — bar 748–844, scrollHeight 128 / clientHeight 95, `Copy link` 716.5–764.5 (top 31.5 px), `New field` 828.5–876.5 (bottom 32.5 px); 390 EN normal gives scrollHeight 97 / 95, `Copy link` top 0.5 px, `New field` bottom 1.5 px. So D1 is pre-existing and not caused by the merge. It was not reported in sign-off C or the accessibility note (their 390 duel screenshot used normal text: `docs/accessibility-1.0.1/390x844/zh/duel-result.jpg`). It still fails requirement 7 at the tested head.

Reproduce D1: viewport 390x844 (or 343x740), EN or ZH, Settings → text size 大/Large. Duels → Create room → Start run → Pause → Give up (setter result), or open `/#d/<code>` and start a run to see win/loss. On the setter result the action bar shows only the middle button fully; `Copy link` is cut at the top and `New field` at the bottom. Screenshots: `docs/qa-signoff-1.0.1-d/390x844-en-l-duel-setter-result.png`, `390x844-en-l-duel-win-result.png`, `343x740-en-l-duel-setter-result.png`, `390x844-zh-l-duel-setter-result.png`, `1024x768-en-l-duel-setter-result.png`.

### D2 — Settings slider unfilled track contrast is not fixed (1.76:1 before and after)

The merge changes the unfilled track colour of `.settings-slider input[type='range']::-webkit-slider-runnable-track` and `::-moz-range-track` from `#2B2456` to `#7A72A3` in `src/style.css` (~lines 13403–13412). **No element has the class `.settings-slider`.** The live volume sliders `#set-vol-sfx` and `#set-vol-music` are `<input id="set-vol-sfx" type="range" class="set-row__control set-slider">` inside `.set-row`, styled natively (`appearance: auto`, `accent-color: rgb(34, 211, 238)`) by the `.set-slider input[type='range']` rules in `src/settings.css` (~lines 701–710). The browser draws the unfilled track in the UA colour `rgb(59, 59, 59)` = `#3B3B3B`.

| Element | Before `91165d2` | After `ced7a1e` | Target | Result |
| --- | --- | --- | --- | --- |
| Live slider unfilled track (`#set-vol-sfx`, `#set-vol-music`), UA track `#3B3B3B` on Settings row `#06091A` | **1.76:1** | **1.76:1** | 3:1 (UI component) | **not fixed** |
| Rule changed by the merge `.settings-slider input[type='range']::-webkit-slider-runnable-track` (unfilled `#2B2456` → `#7A72A3` on the live row `#06091A`) | 1.40:1 (declared) | 4.48:1 (declared) | — | rule matches **0 elements**; value has no effect |

- Selector usage measured on Settings: `.settings-slider` elements = **0**, `.settings-row-volume` = **0**, `.switch__track` = **0**, `.seg__opt span` = **0**. The live selectors are `.set-slider` (slider), `.set-switch__track` (switch), `.set-seg__opt` (text size). Identical in all 8 contrast runs (new and old, 390/1024, EN/ZH).
- `docs/ACCESSIBILITY-1.0.1.md` section 2 lists "Settings slider unfilled track (Volume) 1.30:1 (`#2B2456` on `#0C122E`) → 4.17:1 (`#7A72A3` on `#0C122E`)". Those numbers belong to the unused rule, not to the live slider. The same section's sentence "The same `#6B6394` token was also applied to `.switch__track` and `.seg__opt span` borders" also names elements that do not exist; the Settings switch track itself **is** fixed (via `.set-switch__track` in `src/settings.css`, 1.64 → 3.61:1, see section 5).
- Visual proof: `docs/qa-signoff-1.0.1-d/slider-probe-new.png` (cyan fill, grey unfilled track on the live sliders) and `390x844-en-l-settings-sliders.png`.

Reproduce D2: open Settings → Sound. The Sound effects and Music sliders show a cyan fill and a grey unfilled track (`rgb(59,59,59)`) on the row background `#06091A` = 1.76:1. Inspect the rule that was changed: `.settings-slider` matches nothing; the sliders have class `set-slider`.

### D3 — ZH practice buttons: aria-labels mix English boss names

In ZH at 390 and 1024, normal and Large, the 5 practice buttons (levels 15, 30, 45, 60, 75, all cleared) show the localized visible text `练习`, but their `aria-label` is:

| Level | Visible text | aria-label (ZH build) |
| ---: | --- | --- |
| 15 | 练习 | `练习 — PULSE WARDEN` |
| 30 | 练习 | `练习 — TWIN TIDE` |
| 45 | 练习 | `练习 — LOCK CORE` |
| 60 | 练习 | `练习 — ECHO CORE` |
| 75 | 练习 | `练习 — BOUNCE CORE` |

- EN is consistent: visible `PRACTICE`, aria-label `PRACTICE — PULSE WARDEN`, `PRACTICE — TWIN TIDE`, `PRACTICE — LOCK CORE`, `PRACTICE — ECHO CORE`, `PRACTICE — BOUNCE CORE`.
- Cause: `src/ui/levelSelect.ts` (~line 246) builds the practice label from the visible practice tag plus `bossPracticeEntry(def.id)?.name`, which is the English `bossSlot.name`; the visible tag uses `t('practice.tag', lang)`.
- This contradicts `docs/ACCESSIBILITY-1.0.1.md`: "`src/ui/levelSelect.ts` uses localized names for tiles, halfway buttons, practice buttons (visible text and aria-label)" and "0 mixed-language names"; before this merge the button was English in both places, so the merge fixed the visible half only.
- Related, lower severity: 2 of the 100 ZH names are `试炼 I` (level 10) and `试炼 II` (level 20) — Roman numerals, not English words. They are counted as Latin letters by an "EN in ZH" check and also appear in the tile aria-labels (`10, 试炼 I, 3 ★, 最佳 12,000`) and halfway aria-labels (`从中点开始 — 试炼 I`, `从中点开始 — 试炼 II`). 98 names are pure ZH; no English level name appears in ZH.

Reproduce D3: ZH, Campaign with levels 15/30/45/60/75 cleared. The practice buttons show `练习`. Read the accessible name of `.level-practice-btn[data-practice-level="15"]` … `"75"`: it is `练习 — PULSE WARDEN`, `练习 — TWIN TIDE`, `练习 — LOCK CORE`, `练习 — ECHO CORE`, `练习 — BOUNCE CORE`. Screenshot of the ZH Campaign list: `390x844-zh-l-levels-top.png`.

### F1 — Pre-existing: Campaign "next star" hint clipped at the tile bottom (tiles 39–41)

Not caused by the merge (the next-star markup and CSS are untouched by `ced7a1e` and the EN names are unchanged), found while checking every tile for requirement 2. Each tile is 104 px tall with `overflow: hidden` (`clientHeight 100`), but a tile that shows the "next star" hint needs more height; the hint is cut at the tile bottom:

| Run | Tile 39 measurement | Result |
| --- | --- | --- |
| 390x844 ZH Large | tile box 392.9–496.9 (104 px; client 100, scrollHeight **127**); hint box 484.2–521.5, 2 lines (484.2–502.2, 502.8–520.8) | first line cut at 496.9 (12.7 of 18 px visible), **second line fully hidden**; 23.9 px below the tile bottom |
| 390x844 EN Large | tile box 402.4–506.4 (104; scrollHeight **127**); hint `70 more for 2 stars` 2 lines 493.6–530.3 | first line cut at 506.4, second line hidden; 23.9 px below the tile bottom |
| 390x844 ZH normal | tile 104 (client 100, scrollHeight **120**); hint 2 lines 478.4–509.6 | clipped below the tile bottom |
| 1024x768 ZH Large | audit: `再得` ink 1832.6–1849.6 inside tile bottom 1832.6 (scrollHeight > client) | whole line below the tile |
| 1024x768 EN normal | audit: `70` ink 1820.2–1831.2 inside tile bottom 1820.1 | clipped |

In the seeded data the hint appears on tiles 39, 40 and 41 (best 12,000 is just below the next star target for those levels), in EN and ZH. The same audit reports 6 (normal) / 18–24 (Large) next-star text-clip findings in every one of the 8 levels runs. The tile **names** are not involved (section 2 is clean). Evidence: `docs/qa-signoff-1.0.1-d/tile39-zh-l-screen.png` (tiles 39 and 40 show `再得 70 分` cut mid-glyph), `tile39-zh-l.png`, `tile39-en-l.png`.

Reproduce F1: 390x844, ZH or EN, Large or normal, Campaign with a level whose best score is below the next star target (seed best 12,000). Scroll to level 39/40/41: the grey "next star" line is cut at the bottom edge of the tile.

---

## 2. Gates on `ced7a1e`

Log: `/tmp/signoff-d-gates.log` (not committed).

| Gate | Command | Exit | Result |
| --- | --- | ---: | --- |
| Typecheck | `npx tsc --noEmit` | 0 | Pass |
| Full Vitest | `NODE_OPTIONS=--max-old-space-size=4096 npx vitest run --maxWorkers=4 --testTimeout=15000` | 0 | **113 files, 1,289 tests passed**, 118.85 s |
| Build | `npm run build` | 0 | Pass, built in 2.63 s; `dist/sw.js` `VERSION = 'e9fb4b371c0dc1fc'` |
| Release check | `npm run release:check` | 1 | **Only the 6 legal placeholders**: `{{CONTACT_EMAIL}}` and `{{GOVERNING_LAW}}` in `dist/privacy.html`, `dist/support.html`, `dist/terms.html` |
| Boss 4 | `npm run boss4:check` | 0 | "BOSS 04 ECHO CORE check passed." |
| Build again | `npm run build` (after `release:check` replaced `dist/` with the app build) | 0 | Pass, 2.63 s; this web build was served for all browser checks |
| Help pages | `plans/signoff-1.0.1-d/help-check.mjs` on the release build | 0 | **26 EN + 26 ZH = 52 pages**; loaded at 390x844 and 1024x768: **104/104 loads pass** (status 200, title, `h1`, main text, no horizontal overflow, no visible placeholder token, back link visible, `html.lang` matches). 0 console errors, 0 failed requests, 0 HTTP ≥ 400 |

---

## 3. Campaign level names — 100 levels, 8 runs

Method: all 100 levels cleared, Campaign list opened, all 100 `.level-tile` cells measured from element rects and per-character text range rects (line boxes): name text box vs its own tile, vs every other tile, vs the star (path box + star button), vs the number/best/next-star/pegs/boss bar; clipped = ellipsised, outside an `overflow: hidden/clip` ancestor, or leaving its own tile cell. Screenshots of the longest names at 390 and 1024 are in `docs/qa-signoff-1.0.1-d/*-levels-longest-*-zoom.png`.

| Run | Tiles measured | Names clipped | Name–name overlaps | Name vs other tile | Name vs star | Past own cell | Font sizes used (count) | Widest name | Longest by chars | Tightest gap to next tile |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- | ---: |
| 390x844 EN normal | 100 | 0 | 0 | 0 | 0 | 0 | 11 px ×84, 10 px ×11, 9 px ×4, 8 px ×1 | `SECOND WIND` **89 px** @11 px (tile 112.66) | `OPENING GAMBIT` (14 ch) **89 px** @9 px | 21.66 px |
| 390x844 EN Large | 100 | 0 | 0 | 0 | 0 | 0 | same as normal | same | same | 21.66 px |
| 390x844 ZH normal | 100 | 0 | 0 | 0 | 0 | 0 | 11 px ×100 (no shrink) | `赤色地平线` **55 px** @11 px | `赤色地平线` (5 ch) 55 px @11 px | 22.00 px |
| 390x844 ZH Large | 100 | 0 | 0 | 0 | 0 | 0 | 11 px ×100 | same | same | 22.00 px |
| 1024x768 EN normal | 100 | 0 | 0 | 0 | 0 | 0 | 13 px ×76, 12 px ×14, 11 px ×5, 10 px ×4, 9 px ×1 | `REDLINE RUN` **100 px** @13 px (tile 128) | `OVERDRIVE LANE` / `OPENING GAMBIT` (14 ch) **99 px** @10 px | 83.59 px |
| 1024x768 EN Large | 100 | 0 | 0 | 0 | 0 | 0 | same as normal | same | same | 83.59 px |
| 1024x768 ZH normal | 100 | 0 | 0 | 0 | 0 | 0 | 13 px ×100 (no shrink) | `赤色地平线` **65 px** @13 px | `赤色地平线` 65 px @13 px | 83.59 px |
| 1024x768 ZH Large | 100 | 0 | 0 | 0 | 0 | 0 | 13 px ×100 | same | same | 83.59 px |

How the longest names fit:

- **Phone 390 (tile 112.66 px wide, content 96.66 px):** the base name size is 11 px. Each tile name is auto-shrunk to fit on one line: 16 EN names shrink at 390 (4 to 10 px, 8 to 9 px, 1 to 8 px — e.g. `CLOSE QUARTERS` 14 chars in 80 px at 8 px; `OPENING GAMBIT` 14 chars in 89 px at 9 px; `SPLIT DECISION` 14 chars in 88 px at 10 px; `OVERDRIVE LANE` 14 chars in 88 px at 9 px; `PRESSURE POINT` 14 chars in 87 px at 9 px). The three widest names (`SECOND WIND`, `STEADY HAND`, `CROSS SWEEP`, 89 px at 11 px) keep 21.66 px clear to the next tile; no name reaches its own tile edge.
- **iPad 1024 (tile 128 px wide):** base name size 13 px; 24 EN names shrink (14 to 12 px, 5 to 11 px, 4 to 10 px, 1 to 9 px). Widest is `REDLINE RUN` 100 px at 13 px in a 128 px tile; `LASER LATTICE` 100 px at 12 px; `PULSE WARDEN` 99 px at 11 px; `OVERDRIVE LANE` 99 px at 10 px.
- **ZH:** all 100 names stay on one line at the base size (11 px at 390, 13 px at 1024), never shrink (0 shrunk). Widest is `赤色地平线` (level 99): 55 px at 390 (49% of the 112.66 px tile) and 65 px at 1024 (51% of 128 px). Next widest are 44 px (`霓虹初光`, `移动缺口`, `守住路线`, `交叉火力`).
- **Language check in ZH:** 98 names are pure Chinese; 2 contain Roman numerals (`试炼 I`, `试炼 II`); 0 names contain an English level name. EN: all 100 names are the English names.
- **Boss/tall tiles:** tile height differences (boss bar, pegs) did not cause any name/star/tile overlap (0 in all runs; 0 name vs boss bar, pegs, best, next star).
- **Tap targets:** 208 visible controls in Campaign per run, minimum 48 × 44 px, 0 below 44 px.
- **Errors:** 0 page errors, 0 console errors, 0 failed requests, 0 HTTP ≥ 400 in all 8 runs.
- Harness notes: (1) the check named "first level (1) name" compares against `FIRST LIGHT` in every run, so it is listed as failed in the 4 ZH runs although the ZH name is correct (`霓虹初光`); (2) the 5 ZH "Latin" check failures are the 2 Roman-numeral names / their tile and halfway aria-labels and the 5 practice aria-labels (D3 and the Roman-numeral note); (3) the generic text audit on Campaign also reports items on tiles scrolled under the sticky header ("CAMPAIGN eyebrow overlaps Best 12,000") — not visible in the viewport screenshots — and the next-star text clips counted for F1.

---

## 4. `lv.grid` label, first and last level, halfway and practice labels

| Item | EN (390 and 1024, normal and Large) | ZH (390 and 1024, normal and Large) |
| --- | --- | --- |
| Grid label `#levels-grid` `aria-label` | `100 campaign levels` | `100 个战役关卡` |
| First level (1) visible name | `FIRST LIGHT` | `霓虹初光` |
| First level tile aria-label | `1, FIRST LIGHT, 3 ★, Best 12,000` | `1, 霓虹初光, 3 ★, 最佳 12,000` |
| Last level (100) visible name | `GRAND GATE` | `终极大闸` |
| Last level tile aria-label | `100, GRAND GATE, 3 ★, Best 12,000` | `100, 终极大闸, 3 ★, 最佳 12,000` |
| Halfway buttons | 100 buttons, all visible, text `From halfway`; aria `From halfway — <level name>` (e.g. `From halfway — FIRST LIGHT` … `From halfway — GRAND GATE`) | 100 buttons, all visible, text `从中点开始`; aria `从中点开始 — <ZH level name>` (e.g. `从中点开始 — 霓虹初光` … `从中点开始 — 终极大闸`; levels 10 and 20 read `从中点开始 — 试炼 I` / `试炼 II`) |
| Practice buttons | 5 buttons (levels 15/30/45/60/75), visible `PRACTICE`; aria `PRACTICE — PULSE WARDEN`, `PRACTICE — TWIN TIDE`, `PRACTICE — LOCK CORE`, `PRACTICE — ECHO CORE`, `PRACTICE — BOUNCE CORE` | 5 buttons, visible `练习`; aria **`练习 — PULSE WARDEN`, `练习 — TWIN TIDE`, `练习 — LOCK CORE`, `练习 — ECHO CORE`, `练习 — BOUNCE CORE`** (D3) |
| Summary line | `100/100 CLEARED · 300/300 ★ · 100%` | `100/100 已通关 · 300/300 ★ · 100%` |
| Chapters | `Levels 1-10` … `Levels 91-100` (10) | `第 1-10 关` … (10) |

The visible practice text is localized (`练习`); the defect is the aria-label only. Halfway and practice buttons are 44 px tall and 112.66 px wide (48 × 44 minimum across all Campaign controls).

---

## 5. Contrast fixes — measured before and after

Measured live on both builds with the same probe: computed colour, effective background (alpha-composited ancestor chain), WCAG 2.x relative-luminance ratio. Values are identical in all 4 new runs (390/1024 × EN/ZH Large) and all 4 old runs, so one value is shown per column. The live old build was `91165d2` on a second port.

| Fixed item | Selector (live element) | Before `91165d2` | After `ced7a1e` | Target | Result |
| --- | --- | --- | --- | ---: | --- |
| Shop zero count (40 per Shop view) | `span.shop-tile__owned.is-zero` | `#5E687B` on `#131A27` = **3.11:1** | `#8A94A8` on `#131A27` = **5.71:1** | 4.5:1 text | fixed |
| Unearned level star stroke | `.screen--levels .level-tile__star path` stroke | `#2B2456` on tile `#1F1A42` = **1.16:1** | `#7A72A3` on `#1F1A42` = **3.71:1** | 3:1 UI | fixed |
| Collection search field border | `.col-search` (`#collection-search-field`) | `#2B2456` on `#0B0A1E` = **1.39:1** | `#6B6394` on `#0B0A1E` = **3.57:1** | 3:1 UI | fixed |
| Collection search Clear border | `.col-search__clear` (`#btn-collection-search-clear`) | `#2B2456` on own `#171233` = **1.27:1** (on field `#14102E` = 1.30:1) | `#6B6394` on own `#171233` = **3.28:1** (on field `#14102E` = **3.36:1**) | 3:1 UI | fixed |
| Collection unselected filter chip border | `.col-chip` (unselected) | `#2B2456` on `#0B0A1E` = **1.39:1** (on own `#14102E` = 1.30:1) | `#6B6394` on `#0B0A1E` = **3.57:1** (on own `#14102E` = **3.36:1**) | 3:1 UI | fixed |
| Settings switch off-track border | `.set-switch__track` (in `src/settings.css`) | `rgba(130,165,255,0.28)` → effective `#29355A` on `#06091A` = **1.64:1** | `#6B6394` on `#06091A` = **3.61:1** | 3:1 UI | fixed |
| Settings slider unfilled track | live `.set-slider` (UA track), NOT `.settings-slider` | `#3B3B3B` on `#06091A` = **1.76:1** | `#3B3B3B` on `#06091A` = **1.76:1** | 3:1 UI | **NOT fixed (D2)** |

Notes: `docs/ACCESSIBILITY-1.0.1.md` quotes slightly different values for the Collection lines (1.38 / 3.56:1) because it uses `#0B0A1F` as the outer colour; the lightest and darkest readings here are 1.39 → 3.57:1 and 1.27/1.30 → 3.28/3.36:1. The slider row in that document (1.30 → 4.17:1) is for the unused `.settings-slider` rule and does not describe the live slider. Every other item above is fixed as claimed.

---

## 6. Collection regression against sign-off #3 (report `d3ed551` on `91165d2`)

Same 18-run matrix and the same measurement script as sign-off C (`col-check.mjs`), run on `ced7a1e`. Every run loaded "Showing 410 of 410" and measured **410** names. **550/550 checks passed, 0 failed.** (Sign-off C's copy of the script ran 552 checks only because it had 2 more checks in `1024x768-en-m` (34 vs 32); every measured value is identical.)

| Run | Checks | Names | Wrapped | Max lines | Name–name overlaps | Name vs other tile | Clipped | Name vs badge/star | Past own cell | Equipped pill above box bottom / from box left | Taps (count / min) | Taps < 44 px |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | ---: |
| `390x844-en-m` | 32/32 | 410 | 0 | 1 | 0 | 0 | 0 | 0 | 3 | 4.00 / 4.00 | 424 / 48x44 | 0 |
| `390x844-en-l` | 32/32 | 410 | 43 | 2 | 0 | 0 | 0 | 0 | 0 | 4.00 / 4.00 | 424 / 48x44 | 0 |
| `390x844-en-l-2x` | 32/32 | 410 | 28 | 2 | 0 | 0 | 0 | 0 | 0 | 4.00 / 4.00 | 424 / 48x44 | 0 |
| `390x844-zh-m` | 28/28 | 410 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 4.00 / 4.00 | 424 / 48x44 | 0 |
| `390x844-zh-l` | 27/27 | 410 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 4.00 / 4.00 | 424 / 48x44 | 0 |
| `1024x768-en-m` | 32/32 | 410 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 4.00 / 4.00 | 424 / 48x44 | 0 |
| `1024x768-en-l` | 32/32 | 410 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 4.00 / 4.00 | 424 / 48x44 | 0 |
| `1024x768-en-l-2x` | 32/32 | 410 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 4.00 / 4.00 | 424 / 48x44 | 0 |
| `1024x768-zh-m` | 28/28 | 410 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 4.00 / 4.00 | 424 / 48x44 | 0 |
| `1024x768-zh-l` | 27/27 | 410 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 4.00 / 4.00 | 424 / 48x44 | 0 |
| `390x844-en-m-sel-ship-galaxy-cruiser` | 32/32 | 410 | 0 | 1 | 0 | 0 | 0 | 0 | 3 | 4.00 / 4.00 | 425 / 48x44 | 0 |
| `390x844-en-l-sel-ship-galaxy-cruiser` | 33/33 | 410 | 43 | 2 | 0 | 0 | 0 | 0 | 0 | 4.00 / 4.00 | 425 / 48x44 | 0 |
| `390x844-en-l-2x-sel-ship-galaxy-cruiser` | 33/33 | 410 | 28 | 2 | 0 | 0 | 0 | 0 | 0 | 4.00 / 4.00 | 425 / 48x44 | 0 |
| `390x844-en-l-sel-car-monster-truck` | 32/32 | 410 | 43 | 2 | 0 | 0 | 0 | 0 | 0 | 4.00 / 4.00 | 425 / 48x44 | 0 |
| `390x844-zh-l-sel-ship-galaxy-cruiser` | 27/27 | 410 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 4.00 / 4.00 | 425 / 48x44 | 0 |
| `1024x768-en-l-sel-ship-galaxy-cruiser` | 32/32 | 410 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 4.00 / 4.00 | 425 / 48x44 | 0 |
| `1024x768-en-l-sel-xmas-gingerbread` | 32/32 | 410 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 4.00 / 4.00 | 425 / 48x44 | 0 |
| `1024x768-zh-l-sel-ship-galaxy-cruiser` | 27/27 | 410 | 0 | 1 | 0 | 0 | 0 | 0 | 0 | 4.00 / 4.00 | 425 / 48x44 | 0 |

Comparison with sign-off #3 numbers: identical in every column.

- **All 410 names:** measured in all 18 runs; 0 overlaps with the next tile, 0 clipped, 0 overlap with the state badge, the equipped badge or the painted star, 0 beyond the own cell except the unchanged 390 EN normal baseline: 3 names reach into the 14 px column gap — `GALAXY CRUISER` +6.92 px, `MONSTER TRUCK` +7.14 px, `Moss Mushroom` +3.14 px (same three names and numbers as sign-off C; no name touches the next tile).
- **Wrapping:** 43 names wrap to 2 lines at 390 EN Large (28 at 2x), none more than 2 lines; 0 wrap elsewhere. Longest single line at 390 Large is 96.97 px (`Aurora Crown`, `Catcher Hoop`, `Sugar Dragon`).
- **Former overlaps:** `GALAXY CRUISER` vs `NOVA TITAN` = **0 x 15 px, 0 px²**, gap **36.64 px**; `MONSTER TRUCK` vs `GOLDEN GT` = **0 x 15 px, 0 px²**, gap **34.02 px** (same as C; were 108.30 px² and 91.35 px² in sign-off B).
- **Equipped pill:** exists once per page (the selected tile); `box.bottom − pill.bottom` = **4.00 px** and `pill.left − box.left` = **4.00 px** in all 18 runs (tolerance 0.5 px, worst deviation 0.00 px). Pill sizes: 73 × 17.37/17.38 px (390), 76.89 × 17.38 px (390 2x `GALAXY CRUISER`), 51 × 17.38 px (ZH), 73 × 17.38 px (1024). Tile heights: 114.19 / 116.19 / 131.38 / 145.19 / 147.19 / 162.56 px — same as C. The box is always 97 × 97 px (390) or 128 × 128 px (1024); the pill always sits 4 px above the bottom of the painted box, inside the tile, not on the name.
- **Selected tile badges:** `Selected` / `✓ Equipped` (EN) and `已选中` / `✓ 已装备` (ZH) visible on the selected tile in all 18 runs; both texts inside their badge boxes; both badges inside the tile; badge boxes vs each other, badge texts, star ink, equipped pill, name text: all overlap areas **0 px²** (the only zero-height "touching" edges are non-overlapping; tap halo excluded as in C).
- **Audits and taps:** 0 Collection text/clipping/overlap issues at top and at the selected tile; 424 controls (425 with a different skin selected), minimum 48 × 44 px, 0 below 44 px.
- **Console/network:** 0 page errors, 0 console errors, 0 failed requests, 0 HTTP ≥ 400 in all 18 runs.
- Screenshots in `docs/qa-signoff-1.0.1-d/`: `<tag>-collection-top.png`, `<tag>-selected-tile-screen.png`, `<tag>-selected-tile.png`, `<tag>-selected-tile-zoom.png`, `<tag>-gingerbread-tile.png`, and for Large/2x runs `<tag>-former-overlap-galaxy-cruiser-vs-nova-titan[-zoom].png`, `<tag>-former-overlap-monster-truck-vs-golden-gt[-zoom].png`.

---

## 7. Duel lobby, duel results and the duel keyboard trap — 9 runs

9 runs (8 matrix + 343x740 EN Large): **56/56 checks passed in every run**; 0 page errors, 0 console errors, 0 failed requests, 0 HTTP ≥ 400. Duel screens are reachable offline: lobby → Create room → Start run; friend links via `/#d/<code>` (7-char code); challenge, setter result, win and loss panels were all opened in each run.

- **Lobby (`duel-lobby`):** `#duel-lobby-title` (`DUEL`) is focused on open; visible controls are `btn-duel-lobby-back` → `btn-duel-create` → `duel-lobby-code-input`. Forward and backward cycles visit all three once and wrap (`… code-input → btn-duel-lobby-back …`), no trap, no focusable scrollers.
- **Challenge panel (`duel-challenge`):** heading `CHALLENGE` focused (`h2`, `tabindex="-1"`); controls `btn-duel-menu`, `btn-duel-challenge-start`, `btn-duel-challenge-own`; the action buttons sit in the bar at y 773.5/774.5 (fully visible in normal text).
- **Result panels:** focus moves to the visible panel heading as soon as the panel shows — setter `#duel-setter-title` (`Your score — 2.41 s`), win `h2` (`You win!`), loss `h2` (`Not this time.`), all `tabindex="-1"`. (Before the merge, `applyA11yFocus()` picked the hidden lobby heading, so focus stayed on BODY.)
- **Tab out of the result panel, both directions (setter example, 390 EN normal):** from the heading, Tab → `Copy link` → `Let them try on this iPad` → `New field` → `Back to menu` (wrap) → `Copy link` …; Shift+Tab from the heading → `Back to menu` → `New field` → `Let them try on this iPad` → `Copy link` → `Back to menu` … . Win: `Send it back` → `Copy result` → `Play solo` → `Back to menu` → wrap (reverse for Shift+Tab). Loss: `Try again` → `Copy result` → `Back to menu` → wrap (reverse for Shift+Tab). Every visible control is reached in both directions, focus leaves the panel into the action bar and comes back, no control is skipped or unreachable, and the cycle repeats.
- **Focus ring:** 3 px solid `rgb(53, 242, 255)` on every control stop in every run (the heading is `tabindex="-1"` and also draws the same 3 px cyan ring).
- **Scrollable-panel case:** in the new build `.duel-panel` is **not scrollable at any tested size** — setter panel `clientHeight == scrollHeight` = 235 (390 EN normal), 302 (390 EN Large and 343x740 Large), 220 (390 ZH normal), 256 (390 ZH Large), 229 (1024 EN normal), 294 (1024 EN Large), 235 (1024 ZH normal), 254 (1024 ZH Large). So Chromium's automatic "scroll container is a Tab stop" never occurs. The handler's non-list branch was still exercised by forcing focus on the panel (`tabindex="-1"`): Tab → `Copy link` (next control), Shift+Tab → `Back to menu` (previous control), no wrap. (On `91165d2` the 390 Large setter panel was scrollable — 405/206 px — because the `.duel-code-box` rule collision shrank the code box; this merge fixes that: code 7 characters, link contains `#d/<code>`, code vs link overlap 0 px² (140.17 × 0 px).)
- **Action-bar layout:** D1 above. 1024x768 is clean in all 4 combos (action bar 64 px, 63/63, all buttons fully inside the viewport); 390/343 Large clips 3.5–32.5 px.
- **Duel audits / tap targets:** `duel-lobby` 0, `duel-challenge` 0, `duel-win` 0, `duel-loss` 0 issues in all runs; `duel-setter-result` 1 issue in 390 EN Large and 343 EN Large only — the clipped `New field` text (D1). 0 tap targets below 44 × 44 px on any duel surface.
- **Limit:** the online quick-match result dialog needs a server match and is not reachable offline; the friend/setter/challenge/win/loss/draw/bad panels were checked.

---

## 8. Reduce Motion and Calm play on Campaign, boss 60 and the crate reveal — 10 runs

Runs: OS Reduce Motion (`prefers-reduced-motion: reduce`, context emulation) at 390 EN Large, 390 ZH Large, 1024 EN normal, 1024 ZH normal (4); Calm play switched on through Settings (`#set-calm-play`) at the same 4 combos (4); default baseline at 390 EN Large and 1024 EN normal (2).

Flags read from `#app.dataset`: Reduce Motion runs → `reduceMotion=true`, `reduceMotionSetting=true`, `matchMedia` true, `calm=false`. Calm play runs → before toggle `calm=false`, after toggle `checked=true`, `calm=true`, `calmPlay=true`, `reduceMotion=true`, `nd.calmPlay='true'`; the toggle is re-applied through Settings after each page reload (the test harness resets storage on reload). At the crate open, Calm play runs still report `calm=true, calmPlay=true, reduceMotion=true`.

| Run | Mode | Campaign lvl 1: max frame jump / max bright / max MAD | Boss 60 (ECHO CORE): max frame jump / max bright / max MAD / max red | Crate reveal (VOLCANO, OPEN 1): reveal visible / Done visible | Animations running at reveal | Result |
| --- | --- | --- | --- | --- | --- | --- |
| 390 EN Large | OS Reduce Motion | 0.00 / 0.41% / 0.041 | 0.01 / 0.29% / 0.043 / 5.85% | **107 ms / 1,438 ms** | none | pass 10/10 |
| 390 ZH Large | OS Reduce Motion | 0.00 / 0.29% / 0.039 | 0.01 / 0.29% / 0.043 / 5.83% | **75 ms / 1,418 ms** | none | pass 10/10 |
| 1024 EN normal | OS Reduce Motion | 0.00 / 0.17% / 0.020 | 0.04 / 0.12% / 0.082 / 10.42% | **86 ms / 1,434 ms** | none | pass 10/10 |
| 1024 ZH normal | OS Reduce Motion | 0.00 / 0.29% / 0.020 | 0.04 / 0.12% / 0.082 / 10.42% | **79 ms / 1,410 ms** | none | pass 10/10 |
| 390 EN Large | Calm play | 0.01 / 0.46% / 0.040 | 0.01 / 0.29% / 0.057 / 6.41% | **80 ms / 1,418 ms**, `is-calm-open` | none | pass 13/13 |
| 390 ZH Large | Calm play | 0.00 / 0.12% / 0.037 | 0.01 / 0.29% / 0.055 / 6.36% | **93 ms / 1,429 ms**, `is-calm-open` | none | pass 13/13 |
| 1024 EN normal | Calm play | 0.00 / 0.17% / 0.020 | 0.02 / 0.12% / 0.066 / 9.94% | **59 ms / 1,409 ms**, `is-calm-open` | none | pass 13/13 |
| 1024 ZH normal | Calm play | 0.00 / 0.23% / 0.020 | 0.02 / 0.12% / 0.073 / 10.25% | **98 ms / 1,427 ms**, `is-calm-open` | none | pass 13/13 |
| 390 EN Large | default baseline | 0.01 / 0.46% / 0.041 | 0.03 / 0.46% / 0.170 / 16.91% | 3,261 ms / 8,346 ms | `nebula-a`, `nebula-b`, `secret-reveal-aura`, `sheen` | pass 9/9 |
| 1024 EN normal | default baseline | 0.00 / 0.41% / 0.021 | 0.02 / 0.41% / 0.133 / 17.00% | 3,238 ms / 8,332 ms | same 4 | pass 9/9 |

- **Crate reveal:** Reduce Motion and Calm play both take the calm path (`#screen-loot.is-calm-open`): the reveal view shows within 59–107 ms, `Done` is visible at **1,409–1,438 ms**, no spin, no running animations. Default takes 3,238–3,261 ms to reveal and **8,332–8,346 ms** to `Done`, with the 4 reveal animations running. So both modes win; Calm play equals Reduce Motion here.
- **Campaign level 1 and boss 60 (level 60) on the canvas:** the game canvas was sampled at 48 × 36 px, ~20 Hz (Campaign 91–101 frames, ~4.6–5.1 s standing still; boss 51–53 frames, 2.6 s). Boss bar visible in every boss run. No frame-to-frame mean jump over 8/255 in any run (measured maximum 0.04/255); no bright flash frames (pixels with luma > 0.85 never exceeded 0.46% of the field in any run, including default); maximum mean absolute deviation 0.04 (Campaign) and 0.17 (boss 60 default, 0.04–0.08 under Reduce Motion/Calm play). **No strobing** in any mode or run.
- **Console/network:** 0 page errors, 0 console errors, 0 HTTP ≥ 400 in all 10 runs; one aborted request (`/api/scores?period=all net::ERR_ABORTED`) on the page reload in the 1024 ZH Calm play run — a reload abort, not a failure.

---

## 9. Screenshots — 390x844 and 1024x768, EN and ZH, normal and Large

`docs/qa-signoff-1.0.1-d/` holds **330 PNG files** (none empty). Every one of the 8 combinations (`390x844|1024x768` × `en|zh` × `m|l`) has all 18 named screens below, plus extras:

| Screen (changed or named in this sign-off) | File pattern | Kinds per combo |
| --- | --- | --- |
| Home after the Tab-order change (Continue visible) | `<combo>-home.png` | all 8 |
| Campaign level list: top, last level, boss 60, longest name + zoom | `<combo>-levels-top.png`, `-levels-last.png`, `-levels-boss60.png`, `-levels-boss15.png`, `-levels-boss30.png`, `-levels-longest-<id>[-zoom].png` | all 8 |
| Shop (zero counts, top) | `<combo>-shop-top.png` | all 8 |
| Settings: top (switches) and sliders | `<combo>-settings-top.png`, `-settings-sliders.png` | all 8 |
| Crate sheet, spin, reveal | `<combo>-crate-sheet.png`, `-crate-spin.png`, `-crate-reveal.png` | all 8 |
| Collection: top, search with query, selected tile + zoom | `<combo>-collection-top.png`, `-collection-search.png`, `-selected-tile-screen.png`, `-selected-tile.png`, `-selected-tile-zoom.png` | all 8 |
| Duel: lobby, challenge, setter result, win result, loss result | `<combo>-duel-lobby.png`, `-duel-challenge.png`, `-duel-setter-result.png`, `-duel-win-result.png`, `-duel-loss-result.png` | all 8 |
| Extras | `343x740-en-l-duel-*.png` (5), 18 Collection runs: `<tag>-collection-top.png`, `-selected-tile*`, `-gingerbread-tile.png`, `-former-overlap-*-zoom.png`; `slider-probe-new.png`; `tile39-zh-l-screen.png`, `tile39-zh-l.png`, `tile39-en-l-screen.png`, `tile39-en-l.png` | — |

Representative screens (all links are files in this repo; the rest of the 330 files are in the same folder):

**390x844 EN Large** — Home · Campaign top · Campaign last · Shop · Settings top / sliders

| | | | |
| --- | --- | --- | --- |
| ![Home 390 EN Large](qa-signoff-1.0.1-d/390x844-en-l-home.png) | ![Levels top 390 EN Large](qa-signoff-1.0.1-d/390x844-en-l-levels-top.png) | ![Levels last 390 EN Large](qa-signoff-1.0.1-d/390x844-en-l-levels-last.png) | ![Shop 390 EN Large](qa-signoff-1.0.1-d/390x844-en-l-shop-top.png) |
| ![Settings top 390 EN Large](qa-signoff-1.0.1-d/390x844-en-l-settings-top.png) | ![Settings sliders 390 EN Large](qa-signoff-1.0.1-d/390x844-en-l-settings-sliders.png) | ![Crate sheet 390 EN Large](qa-signoff-1.0.1-d/390x844-en-l-crate-sheet.png) | ![Crate reveal 390 EN Large](qa-signoff-1.0.1-d/390x844-en-l-crate-reveal.png) |
| ![Collection top 390 EN Large](qa-signoff-1.0.1-d/390x844-en-l-collection-top.png) | ![Collection search 390 EN Large](qa-signoff-1.0.1-d/390x844-en-l-collection-search.png) | ![Duel lobby 390 EN Large](qa-signoff-1.0.1-d/390x844-en-l-duel-lobby.png) | ![Duel setter result 390 EN Large — D1](qa-signoff-1.0.1-d/390x844-en-l-duel-setter-result.png) |
| ![Duel win result 390 EN Large](qa-signoff-1.0.1-d/390x844-en-l-duel-win-result.png) | ![Duel loss result 390 EN Large](qa-signoff-1.0.1-d/390x844-en-l-duel-loss-result.png) | ![Settings sliders probe](qa-signoff-1.0.1-d/slider-probe-new.png) | ![Tile 39 next-star clip 390 EN Large — F1](qa-signoff-1.0.1-d/tile39-en-l-screen.png) |

**390x844 ZH Large** — Home · Campaign top · Campaign last · Duel setter result (D1)

| | | | |
| --- | --- | --- | --- |
| ![Home 390 ZH Large](qa-signoff-1.0.1-d/390x844-zh-l-home.png) | ![Levels top 390 ZH Large](qa-signoff-1.0.1-d/390x844-zh-l-levels-top.png) | ![Levels last 390 ZH Large](qa-signoff-1.0.1-d/390x844-zh-l-levels-last.png) | ![Duel setter result 390 ZH Large](qa-signoff-1.0.1-d/390x844-zh-l-duel-setter-result.png) |
| ![Collection top 390 ZH Large](qa-signoff-1.0.1-d/390x844-zh-l-collection-top.png) | ![Crate reveal 390 ZH Large](qa-signoff-1.0.1-d/390x844-zh-l-crate-reveal.png) | ![Duel lobby 390 ZH Large](qa-signoff-1.0.1-d/390x844-zh-l-duel-lobby.png) | ![Tile 39 next-star clip 390 ZH Large — F1](qa-signoff-1.0.1-d/tile39-zh-l-screen.png) |

**1024x768 EN Large** — Home · Campaign top · Duel setter result (all buttons visible)

| | | | |
| --- | --- | --- | --- |
| ![Home 1024 EN Large](qa-signoff-1.0.1-d/1024x768-en-l-home.png) | ![Levels top 1024 EN Large](qa-signoff-1.0.1-d/1024x768-en-l-levels-top.png) | ![Levels last 1024 EN Large](qa-signoff-1.0.1-d/1024x768-en-l-levels-last.png) | ![Duel setter result 1024 EN Large](qa-signoff-1.0.1-d/1024x768-en-l-duel-setter-result.png) |
| ![Collection top 1024 EN Large](qa-signoff-1.0.1-d/1024x768-en-l-collection-top.png) | ![Settings sliders 1024 EN Large](qa-signoff-1.0.1-d/1024x768-en-l-settings-sliders.png) | ![Crate sheet 1024 EN Large](qa-signoff-1.0.1-d/1024x768-en-l-crate-sheet.png) | ![Shop 1024 EN Large](qa-signoff-1.0.1-d/1024x768-en-l-shop-top.png) |

**Normal text (EN and ZH), 390x844 and 1024x768** — one screen each

| | | | |
| --- | --- | --- | --- |
| ![Home 390 EN normal](qa-signoff-1.0.1-d/390x844-en-m-home.png) | ![Levels top 390 ZH normal](qa-signoff-1.0.1-d/390x844-zh-m-levels-top.png) | ![Duel setter result 390 EN normal](qa-signoff-1.0.1-d/390x844-en-m-duel-setter-result.png) | ![Duel setter result 390 ZH normal](qa-signoff-1.0.1-d/390x844-zh-m-duel-setter-result.png) |
| ![Home 1024 ZH normal](qa-signoff-1.0.1-d/1024x768-zh-m-home.png) | ![Levels top 1024 EN normal](qa-signoff-1.0.1-d/1024x768-en-m-levels-top.png) | ![Duel lobby 1024 ZH normal](qa-signoff-1.0.1-d/1024x768-zh-m-duel-lobby.png) | ![Collection search 390 EN normal](qa-signoff-1.0.1-d/390x844-en-m-collection-search.png) |

Screenshots are taken at 1× DPR (Collection also at 2× for two runs); animations were left running. The 343x740 duel run has its own five screens (`343x740-en-l-duel-*.png`).

---

## 10. Changes in the merge that I checked against the code diff

`git diff 91165d2 ced7a1e --stat` touches `src/game/levelSelect.ts`, `src/game/strings.ts`, `src/ui/levelSelect.ts`, `src/ui/a11y.ts`, `src/ui/duel.ts`, `src/ui/ui.ts`, `src/ui/loot.ts`, `src/style.css`, `src/settings.css`, `tests/browser/home-continue.mjs`, `tests/browser/voiceover-labels.mjs`, plus docs and screenshots.

- `levelDisplayName()` + `lv.grid`: verified in sections 2–4; EN fallback to `def.name` works, ZH names come from `src/game/uiStrings.ts`.
- `a11y.ts` dialog Tab handler: only wraps at the ends; verified in section 7 (focus on a heading or a non-list element moves to the next/previous focusable in DOM order).
- `duel.ts` `focusPanelHeading()`: verified in section 7 (all 5 panels that call it focus the visible `h2`).
- `ui.ts` Home order: Play before Continue, language then Sound first; verified in section 5.
- `loot.ts` focus moves: crate reveal `Done` is focused (`#btn-loot-reveal-done`), no focus regression seen in the motion runs.
- Contrast colour changes in `style.css` / `settings.css`: 6 of 7 live items fixed (section 5); the slider rule targets the wrong selector (D2).

---

## 11. Non-blocking observations

1. **Roman numerals in 2 ZH names:** `试炼 I` (level 10) and `试炼 II` (level 20) use I/II, not English words. They are the only Latin characters in ZH level names and appear in the tile aria-label (`10, 试炼 I, …`) and halfway aria-label (`从中点开始 — 试炼 I`). 98/100 ZH names are pure Chinese. Not counted as a defect; the accessibility note's sentence "the only remaining Latin words are iPad and the seeded player name" does not cover these.
2. **Dead selectors:** `.settings-slider`, `.settings-row-volume`, `.switch__track`, `.seg__opt span` match 0 elements (the live names are `.set-slider`, `.set-switch__track`, `.set-seg__opt`). Only the slider one has a user-visible effect (D2).
3. **Campaign text audit noise:** the generic audit reports `CAMPAIGN eyebrow overlaps Best 12,000` / `levels-summary overlaps 弹珠台` for tiles scrolled under the sticky header; these are not visible at rest (the screenshots show no overlap) and the targeted per-name measurements are 0. The next-star clip behind the audit is real (F1).
4. **ZH Campaign list at Large:** the bottom boss-practice card (`首领连战 5 个首领`) overlays the last visible row as a sticky footer; tiles scroll under it. By design (C noted the same sticky-footer behaviour on Shop).
5. **Collection screenshot state:** the 390 runs that visit Shop first keep the `Crate opened` pill at the top of the Collection shot; this is a transient status pill, not a layout change.
6. **Aborted leaderboard request on reload:** `/api/scores?period=all net::ERR_ABORTED` appears once in the two runs that reload while the menu score fetch is in flight; no page/console error and no HTTP ≥ 400.
7. **Duel result panel is now not scrollable** at all tested sizes (it was on `91165d2` at 390 Large because of the code-box rule collision), so the Chromium scroll-container Tab stop cannot be exercised naturally in the new build; the handler branch was tested by forcing focus on the panel.

---

## 12. Limits

- **Headless Chromium only (Playwright).** No real device, no iOS Safari, no Android Chrome, no VoiceOver/TalkBack. "Focus ring visible" means a computed outline of 3 px solid with 13.2:1 contrast on every focus stop; "labels" means accessible name/aria-label read from the DOM. A real screen reader was not run.
- **Slider track colour** of the live sliders is the Chromium UA default (`rgb(59,59,59)`); Firefox and Safari draw their own native track (the `.settings-slider` rule is unused there too, so the merge has no effect in any browser, but their exact UA colour was not measured).
- **Keyboard input** is synthetic (`page.keyboard.press('Tab' / 'Shift+Tab')`); the Chromium scroller stop was checked by measurement, not by a real scroll focus stop (not scrollable in the new build).
- **Duel quick match** (online) result dialog is not reachable offline; friend links, setter/challenge/win/loss panels were tested.
- **Motion measurements** sample the game canvas at 48 × 36 px, ~20 Hz, and the crate reveal timings with millisecond clocks; a strobe shorter than ~50 ms could be missed. No audio was checked.
- **Test data** is seeded through `localStorage` (all levels cleared with best 12,000; 1 level cleared for Home; 59 cleared for boss 60); level 39/40/41 show the next-star hint because best 12,000 is just below their next star target.
- **Screenshots** are at 1× DPR except the two 2× Collection runs; they show the seeded state (5,000 sparks, 3-star cleared campaign), not a played-in save.
- **Network:** local static server only; nothing was deployed; `main` was not touched (local `main` stays at `332fc18`).

---

## 13. Sign-off #3 baseline (for comparison)

Sign-off C on `91165d2` (report `docs/QA-SIGNOFF-1.0.1-C.md` at `d3ed551`): gates pass with the 6 legal placeholders; 26 EN + 26 ZH help pages; Collection 18 runs, 410 names each, 0 overlaps, 0 clipped, pill 4.00 px, selected badges clean; contrast table claimed 1.38/1.30 → 3.56/3.36:1 for the Collection lines and 1.30 → 4.17:1 for the Settings slider. On `ced7a1e`: the Collection numbers reproduce exactly; the Collection/Shop/star/switch contrast numbers measure as fixed (section 5); the Settings slider does not (D2); the new ZH level names, `lv.grid` label, Home Tab order, duel heading focus and dialog Tab handler all work except the ZH practice aria-labels (D3); the duel action bar still clips in Large text (D1, pre-existing); the next-star hint clip is pre-existing (F1).
