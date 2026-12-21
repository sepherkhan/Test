# QA sign-off 1.0.1 — release build walk

Date: 2026-12-21
Base: `origin/feature/release-merge` at `cef468e274e2369bd0ccf74918d53971a205c177`
Branch: `qa/signoff-1.0.1`
Result: **FAIL — 1 blocking text-overflow defect and 1 minor label-layout defect.**

No app source was changed. No fix was made in this job. No merge, no deploy. `main` is not touched. `fix/offline-shell` is not merged.

## Build and method

- Built the real release build on `cef468e` with `npm run build` (exit 0, `VITE_DEV_TOOLS=0`). `dist/index.html` has `<meta name="neon-build-dev-tools" content="off">`; `window.__neonDodge` is undefined.
- Served `dist/` from a local QA server at `http://127.0.0.1:4180`. `/api/*` returned local 200 JSON (no real backend). Active service worker version: `f6597bc84348e90f`. Waiting update staged by the local server: `f6597bc84348e900`.
- Browser: Playwright headless Chromium. Viewports: phone `390x844` (mobile + touch) and iPad `1024x768`. Languages: EN and ZH (seeded save and `nd.lang`). Screenshots are 1x CSS pixels unless a `-zoom` name says otherwise (2x device scale).
- Largest text: set with Settings → Text size → Large (`#set-text-l`). Result: `html[data-text-size='l']`, `--text-scale: 1.15`. All label, Home, result-card and overflow runs below use Large text.
- BOSS 60: seeded save with campaign levels 1–59 cleared. Home → Campaign → level 60 → Play. Reduce Motion = browser `reducedMotion: 'reduce'`; Calm Play = Settings `#set-calm-play`; both = both. A keyboard-only bot followed the compiled `boss4Schedule('phone', 1000, 1000)` schedule. No debug hooks were used. Recorded the canvas at every rAF for 6 s on a 48x36 grid; screenshots at 2 s and 4.5 s. Turns/s = most turns in any 1 s window at a 4/255 brightness swing. MAD = mean frame-to-frame grid change. Red max % = pixels that match the red test (bar presence and brightness).

## Results

| # | Check | Result |
| --- | --- | --- |
| 1 | Exact on-screen labels | **PASS** — 37/37 exact checks in each of 4 size × language runs (148/148). One label wraps mid-word at Large on 1024 EN (Defect 2). |
| 2 | BOSS 60 motion: Reduce Motion, Calm Play, both | **PASS** — 12/12 runs. Bars hold still under Reduce Motion. Bars are slower and dimmer under Calm Play. Reduce Motion wins when both are on. |
| 3 | Result card update bar | **PASS** — 4/4 sizes/languages; bar visible, 44 px tall, clear of card, 3/3 hit points on bar. Home normal-text layout unchanged (4/4). |
| 4 | Text overflow at largest text | **FAIL** — Collection crate tile name clipped at 1024 EN Large (Defect 1). All other visited screens had no clipped or overlapping text. |
| 5 | Console errors and failed requests | **PASS** — 0 page errors, 0 console errors, 0 failed requests, 0 HTTP ≥ 400 in all recorded runs. |

## 1. Labels (docs/BUILD-LABELS-1.0.1.md)

Checked at 390x844 and 1024x768, EN and ZH, at Large text. Every value below matched the exact string in the built release.

| Item | EN seen | ZH seen | Evidence (examples) |
| --- | --- | --- | --- |
| Shop button (`#btn-shop`) and shop title (`#loot-title`) | `SHOP` | `商店` | `qa-signoff-1.0.1/390x844-en-home.png`, `qa-signoff-1.0.1/390x844-zh-home.png`, `qa-signoff-1.0.1/390x844-en-shop-picker.png`, `qa-signoff-1.0.1/1024x768-zh-shop-picker.png` |
| Crate odds button (`#btn-loot-odds-picker`, `#btn-loot-odds-sheet`) and title (`#loot-odds-title`, `.shop-odds__title`) | `Crate odds` | `宝箱概率` | `qa-signoff-1.0.1/390x844-en-shop-picker.png`, `qa-signoff-1.0.1/390x844-zh-odds-sheet.png`, `qa-signoff-1.0.1/1024x768-en-odds-sheet.png` |
| Crate sheet title (`#shop-sheet-title`, test crate VOLCANO) | `VOLCANO` | `火山宝箱` | `qa-signoff-1.0.1/390x844-en-crate-sheet.png`, `qa-signoff-1.0.1/390x844-zh-crate-sheet.png`, `qa-signoff-1.0.1/1024x768-en-crate-sheet.png` |
| Mute label (`#set-mute-label`) and button (`#set-mute`) | `Mute` / `Mute` | `静音` / `静音` | `qa-signoff-1.0.1/390x844-en-settings-sound-row.png`, `qa-signoff-1.0.1/390x844-zh-settings-sound-row.png`, `qa-signoff-1.0.1/1024x768-en-settings-sound-row.png` |
| Pause sound button (`#btn-sound-pause`) | `SOUND: ON` / `SOUND: OFF` | `声音：开` / `声音：关` | `qa-signoff-1.0.1/390x844-en-pause-on.png`, `qa-signoff-1.0.1/390x844-en-pause-off.png`, `qa-signoff-1.0.1/390x844-zh-pause-on.png`, `qa-signoff-1.0.1/390x844-zh-pause-off.png` |
| Calm play row (`#set-calm-play`) | Label `Calm play`; no on/off text; aria `Calm Play, off` → `Calm Play, on` | Label `平静模式`; no on/off text; aria `平静模式，关` → `平静模式，开` | `qa-signoff-1.0.1/390x844-en-settings-calm-row.png`, `qa-signoff-1.0.1/390x844-zh-settings-calm-row.png`, `qa-signoff-1.0.1/1024x768-en-settings-calm-row.png` |
| Campaign entry (`#btn-campaign`) | `MODE 02` / `CAMPAIGN` / `100 levels. New hazards as you go.` / `LEVEL 1 · FIRST LIGHT` | `模式 02` / `战役` / `100 个关卡，一路解锁新障碍。` / `关卡 1 · 霓虹初光` | `qa-signoff-1.0.1/390x844-en-home.png`, `qa-signoff-1.0.1/390x844-zh-home.png`, `qa-signoff-1.0.1/1024x768-en-home-large-top.png` |
| Campaign progress (`#menu-campaign-pct`, `#menu-campaign-label`) | `CAMPAIGN 0%`, `0/100 LEVELS · 0/300 ★` | `战役 0%`, `0/100 关卡 · 0/300 ★` | same Home screenshots |
| Card subtitle (`#menu-campaign-sub`) | `LEVEL 1 · FIRST LIGHT` | `关卡 1 · 霓虹初光` | same Home screenshots |
| Rarity names (odds views and Collection chips) | `Common`, `Uncommon`, `Rare`, `Epic`, `Secret` | `普通`, `精良`, `稀有`, `史诗`, `隐藏` | `qa-signoff-1.0.1/390x844-en-odds-sheet.png`, `qa-signoff-1.0.1/390x844-zh-odds-sheet.png`, `qa-signoff-1.0.1/390x844-en-collection.png`, `qa-signoff-1.0.1/390x844-zh-collection.png` |
| Duel short-code error (`#duel-lobby-error`, Enter with `AB`) | `Enter all 4 characters.` | `请输入 4 个字符。` | `qa-signoff-1.0.1/390x844-en-duel-code-error.png`, `qa-signoff-1.0.1/390x844-zh-duel-code-error.png`, `qa-signoff-1.0.1/1024x768-en-duel-code-error.png`, `qa-signoff-1.0.1/1024x768-zh-duel-code-error.png` |

Notes:

- **Mute:** label, button text and row text stayed equal before and after the toggle. `aria-pressed` changed from `false` to `true`. The row has no On/Off text.
- **Calm play:** the label and row text stayed the same when the switch was on. The row has no visible on/off text. The switch accessible name changed `off` → `on` → `off` in both languages.
- **Crate sheet inline odds (VOLCANO):** it shows `Common`, `Uncommon`, `Rare`, `Epic` and the note `No Secret skin in this crate` / `这个宝箱没有隐藏皮肤`. The crate has no Secret skin, so the inline panel has no Secret row. The full Crate odds sheet shows all five rarity rows (Secret at 0%) plus the same note. Collection chips show all five names in both languages.
- **Campaign card at 1024 EN Large:** the text content is `CAMPAIGN`, but the word is broken onto two lines as `CAMPAIG` / `N`. See Defect 2.

## 2. BOSS 60 motion

12 runs: 2 viewports × 2 languages × 3 settings. All runs were at Large text. The bot held the run through the full 6 s sample in every run. All runs had 0 audit issues and 0 errors.

| Viewport | Lang | Setting | Field mean range | Red max % | Turns/s (4/255) | Turns/s (3/255) | MAD | Bot run |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 390x844 | EN | Reduce Motion | 5.25–10.31 | 4.3 | 0 | 0 | 0.07 | survived 7.05 s |
| 390x844 | EN | Calm Play | 5.25–13.24 | 0 | 2 | 5 | 1.04 | survived 7.04 s |
| 390x844 | EN | Both | 5.25–10.30 | 4.3 | 0 | 0 | 0.07 | survived 7.06 s |
| 390x844 | ZH | Reduce Motion | 5.25–10.31 | 4.3 | 0 | 0 | 0.09 | survived 7.05 s |
| 390x844 | ZH | Calm Play | 5.25–13.88 | 0 | 0 | 0 | 1.03 | survived 7.04 s |
| 390x844 | ZH | Both | 5.25–10.30 | 4.3 | 0 | 0 | 0.07 | survived 7.04 s |
| 1024x768 | EN | Reduce Motion | 8.95–20.06 | 5.2 | 0 | 0 | 0.14 | survived 7.07 s |
| 1024x768 | EN | Calm Play | 8.95–19.56 | 0 | 2 | 2 | 1.53 | survived 7.03 s |
| 1024x768 | EN | Both | 8.95–20.14 | 5.2 | 0 | 0 | 0.15 | survived 7.09 s |
| 1024x768 | ZH | Reduce Motion | 8.95–20.20 | 5.2 | 0 | 0 | 0.11 | survived 7.05 s |
| 1024x768 | ZH | Calm Play | 8.95–20.12 | 0 | 2 | 2 | 1.62 | survived 7.06 s |
| 1024x768 | ZH | Both | 8.95–20.13 | 5.2 | 0 | 0 | 0.15 | survived 7.04 s |

Default reference measured on the same release build (probe, 390x844 and 1024x768): red max 14.1% / 13.7%, turns/s(3) 13 / 5, MAD 2.59 / 5.36.

Conclusions:

- **Reduce Motion holds the bars still.** 0 turns/s at 4/255 and 3/255; MAD 0.07–0.14; the 2 s and 4.5 s frames show the bars at the same place at full opacity. See `qa-signoff-1.0.1/boss60-390x844-en-reduce-2s.png` and `-4.5s.png`; same for 1024: `qa-signoff-1.0.1/boss60-1024x768-en-reduce-2s.png` and `-4.5s.png`.
- **Calm Play bars are dimmer and slower.** Red max is 0% in every Calm run, against 4.3–5.2% for Reduce Motion and 13.7–14.1% for the default reference. MAD is 1.03–1.62, against 2.59–5.36 for the default reference. The 2 s and 4.5 s frames show the dim bars move slowly near the player plane. See `qa-signoff-1.0.1/boss60-390x844-en-calm-2s.png`, `-4.5s.png`, `qa-signoff-1.0.1/boss60-1024x768-en-calm-2s.png`, `-4.5s.png`.
- **Reduce Motion wins when both are on.** Both runs match Reduce Motion, not Calm Play: 0 turns/s, MAD 0.07–0.15, red max 4.3–5.2%, and full-opacity bars at the same place in the 2 s and 4.5 s frames. See `qa-signoff-1.0.1/boss60-390x844-en-both-2s.png`, `-4.5s.png`, `qa-signoff-1.0.1/boss60-1024x768-en-both-2s.png`, `-4.5s.png`.

## 3. Result card and Home

Real waiting service worker (`state: installed`) in all 4 runs. Card: Campaign level 60 fail card, reached by playing normally and letting the orb stay still. Large text.

| Viewport | Lang | Bar (w × h at top–bottom) | Parent | Visible | Card bottom | Gap below card | Overlap | Hit points on bar | Bar text |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 390x844 | EN | 370 × 44 at 788–832 | `#app` | yes | 676.2 | 111.8 px | 0 | 3/3 | `Update ready. Tap to restart.` |
| 390x844 | ZH | 370 × 44 at 788–832 | `#app` | yes | 686.8 | 101.2 px | 0 | 3/3 | `更新已就绪，点击重启。` |
| 1024x768 | EN | 760 × 44 at 712–756 | `#app` | yes | 675.6 | 36.4 px | 0 | 3/3 | `Update ready. Tap to restart.` |
| 1024x768 | ZH | 760 × 44 at 712–756 | `#app` | yes | 688.1 | 23.9 px | 0 | 3/3 | `更新已就绪，点击重启。` |

Screenshots: `qa-signoff-1.0.1/390x844-en-fail-card-update.png`, `qa-signoff-1.0.1/390x844-zh-fail-card-update.png`, `qa-signoff-1.0.1/1024x768-en-fail-card-update.png`, `qa-signoff-1.0.1/1024x768-zh-fail-card-update.png`.

Home with the waiting update (normal text, no toast):

| Viewport | Lang | Menu scrollHeight / clientHeight | Bar at scroll top (w × h at top–bottom) | In view at top | Bar at scroll bottom | In view at bottom |
| --- | --- | --- | --- | --- | --- | --- |
| 390x844 | EN | 738 / 738 (no scroll) | 370 × 44 at 746.8–790.8 | yes | same | yes |
| 390x844 | ZH | 689 / 689 (no scroll) | 370 × 44 at 722.7–766.7 | yes | same | yes |
| 1024x768 | EN | 902 / 736 (scrolls) | 760 × 44 at 873.5–917.5 | no | at 707.5–751.5 | yes |
| 1024x768 | ZH | 874 / 736 (scrolls) | 760 × 44 at 846.1–890.1 | no | at 708.1–752.1 | yes |

Home behavior matches the earlier result-card notes: the bar stays in the `.menu` flow (`position: static`), no Home scroll at 390, and a scrolling Home with the bar below the fold then visible after scroll at 1024. Screenshots: `qa-signoff-1.0.1/390x844-en-home-waiting-update.png`, `qa-signoff-1.0.1/390x844-zh-home-waiting-update.png`, `qa-signoff-1.0.1/1024x768-en-home-waiting-update-bottom.png`, `qa-signoff-1.0.1/1024x768-zh-home-waiting-update-bottom.png`.

## 4. Text overflow at largest text

Checked every visited screen at Large text: Home, Settings, Shop picker, crate sheet, Crate odds sheet, Collection, Levels, Intro, playing HUD, Pause, Duel lobby, BOSS 60 HUD, fail/result card with update bar. Automated check covered clipped text, off-screen text, element overflow and overlapping text lines; findings were then checked on screenshots.

- **390x844 EN and ZH:** 0 issues.
- **1024x768 ZH:** 0 issues.
- **1024x768 EN:** 4 findings, all in the Collection crate tile grid: 2 clipped names (Defect 1).
- **BOSS 60 playing / fail card (12 runs), result card with update bar (4 runs), Home with waiting update (4 runs):** 0 issues.

### Defect 1 — Collection crate tile name is clipped at Large text (1024x768, EN)

**Severity:** blocks sign-off item 4.

**Steps:**

1. Open the release build in English at 1024x768.
2. Open Settings → Text size → Large (1.15) → Back.
3. Open Collection.
4. Scroll the crate grid to the row with `CLOCK TOWER` and `NIGHT MARKET` (near the bottom of the first crate list).

**Observed:**

- `NIGHT MARKET` renders as `NIGHT MARK…` (ellipsis) at 1x and at 2x device scale. Element `.col-crate-tile__name` has `white-space: nowrap`, `overflow: hidden`, `text-overflow: ellipsis`; measured `clientWidth 109` vs `scrollWidth 111` at 2x, and `clientWidth 108` vs `scrollWidth 116` at 1x.
- At 1x, `CLOCK TOWER` also renders as `CLOCK TOW…` (`clientWidth 108` vs `scrollWidth 110`). At 2x it fits exactly (`106 / 106`), so this name is borderline and depends on sub-pixel rounding.
- The same screen in Chinese has no issue; 390x844 EN/ZH has no issue.

**Expected:** the full crate name is shown at the largest text size the game offers.

**Evidence:**

![NIGHT MARKET clipped to NIGHT MARK… at Large text, 1024 EN](qa-signoff-1.0.1/1024x768-en-collection-crate-night-market-zoom.png)

![CLOCK TOWER fits at 2x but is clipped at 1x, 1024 EN](qa-signoff-1.0.1/1024x768-en-collection-crate-clock-tower-zoom.png)

![Full Collection screen at 1024x768 EN, Large text](qa-signoff-1.0.1/1024x768-en-collection-crate-night-market.png)

### Defect 2 — Campaign card title breaks mid-word at Large text (1024x768, EN)

**Severity:** minor label layout defect.

**Steps:**

1. Open the release build in English at 1024x768.
2. Open Settings → Text size → Large (1.15) → Back.
3. Look at the Campaign card on Home.

**Observed:** the title `CAMPAIGN` (23 px, `overflow-wrap: anywhere`, card width 181 px) wraps onto two lines as `CAMPAIG` / `N` (title box 147 × 48.3 px, two lines). The text content is correct; it is not clipped or overlapping. In ZH the title `战役` stays on one line.

**Expected:** the label `CAMPAIGN` reads as one intact word, as in `docs/BUILD-LABELS-1.0.1.md`.

**Evidence:**

![Campaign card title broken as CAMPAIG / N at Large text, 1024 EN](qa-signoff-1.0.1/1024x768-en-campaign-card-large-zoom.png)

![Home at 1024x768 EN, Large text, scrolled to top](qa-signoff-1.0.1/1024x768-en-home-large-top.png)

## 5. Console and network

| Run group | Runs | Page errors | Console errors | Failed requests | HTTP ≥ 400 |
| --- | --- | --- | --- | --- | --- |
| Label / UI walks | 4 | 0 | 0 | 0 | 0 |
| BOSS 60 motion | 12 | 0 | 0 | 0 | 0 |
| Result card with update bar | 4 | 0 | 0 | 0 | 0 |
| Home with waiting update | 4 | 0 | 0 | 0 | 0 |
| Collection / shop zoom probes | 4 | 0 | 0 | 0 | 0 |

All `/api/*` calls were answered by the local QA server. No real backend or network error was seen.

## Limits

- Tested in headless Chromium only, not on a physical iPad, Safari or iPhone.
- `/api/*` was local mock JSON 200; real leaderboard, duel room and profile network paths were not exercised.
- Result card check used the Campaign fail card. Clear and gameover cards were not re-captured in this walk.
- Real safe-area insets were not tested (headless browser reports 0 px).
- Languages checked: English and Chinese only.
