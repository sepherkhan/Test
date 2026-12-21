# QA sign-off 1.0.1-B — second independent release walk

Date: 2026-12-21
Commit tested: `61ec2ab6f6fadafed927284d94d0b77360a8fe1c` (`origin/feature/release-merge`, merge of `fix/collection-tile-badges-1.0.1`)
Branch: `qa/signoff-1.0.1-b`
Result: **FAIL — one real text-overflow defect in Collection skin names at 390x844 EN Large text.**

The two defects from `docs/QA-SIGNOFF-1.0.1.md` are fixed. The newest Selected / Equipped badge fix passes. The gates pass, with only the 6 allowed legal placeholders. A separate Large-text overflow defect that was already in the build now blocks sign-off.

No app source was changed. No fix was made in this job. No merge, no deploy. `main` is not touched. `fix/offline-shell` is not merged.

## 1. Gates (on `61ec2ab`)

| Gate | Command | Exit | Result |
| --- | --- | --- | --- |
| Unit / UI tests | `NODE_OPTIONS=--max-old-space-size=4096 npx vitest run --maxWorkers=4 --testTimeout=15000` | 0 | 113 test files passed, 1288 tests passed, 115.40 s |
| Release build | `npm run build` | 0 | `VITE_DEV_TOOLS=0`; `dist/index.html` has `<meta name="neon-build-dev-tools" content="off">`; `window.__neonDodge` is undefined in the built page |
| Release strings | `npm run release:check` | 1 | Only the 6 allowed legal placeholders: `{{CONTACT_EMAIL}}` and `{{GOVERNING_LAW}}` in `dist/privacy.html`, `dist/support.html` and `dist/terms.html`. No debug handle, dev panel, cheat string or `[support email]` match. |
| BOSS 4 gate | `npm run boss4:check` | 0 | All checks pass; "BOSS 04 ECHO CORE check passed." |

Note: `scripts/check-release-strings.mjs` runs `npm run build:app` first and replaces `dist/` with the Capacitor build. After the gates I ran `npm run build` again and served that web release build for every browser check. `dist/sw.js` has `VERSION = '95278fa4104a631b'`.

## Build and method

- Tested commit: `61ec2ab6f6fadafed927284d94d0b77360a8fe1c`. Branch: `qa/signoff-1.0.1-b`. `origin/feature/release-merge` was at `61ec2ab` when fetched (`git ls-remote`).
- Real release build served from `dist/` by the local QA server at `http://127.0.0.1:4180`. `/api/*` returned local 200 JSON. Waiting service worker: the local server swaps the service worker `VERSION` to `95278fa4104a6310` on `GET /__stage?on=1`.
- Browser: Playwright headless Chromium. Viewports: phone `390x844` (mobile + touch) and iPad `1024x768`. Languages: EN and ZH. Text sizes: normal (Medium, `html[data-text-size='m']`, `--text-scale: 1`) and Large (`html[data-text-size='l']`, `--text-scale: 1.15`), set through Settings (`#set-text-m` / `#set-text-l`).
- Screenshots are 1x CSS pixels, except names with `-2x` (device scale 2). All 310 screenshots are in `docs/qa-signoff-1.0.1-b/`: label walks use `{size}-{lang}-{m|l}-{screen}.png`; BOSS 60 uses `boss60-{size}-{lang}-{reduce|calm|both}-{2s|4.5s|6s|fail-card}.png`; result-card and Home checks use `{size}-{lang}-{fail-card-update|after-update-tap-home|home-waiting-update|home-update-home...}.png`; fix checks use `{size}-{lang}-{m|l}[-2x]-{home-large-top|home-normal-top|campaign-card|collection-top|selected-tile|collection-crate-night-market[-tile|-zoom]|collection-crate-clock-tower[-tile|-zoom]}.png`.
- BOSS 60: seeded save with levels 1–59 cleared. Reduce Motion = browser `reducedMotion: 'reduce'`; Calm Play = Settings `#set-calm-play`; both = both. A keyboard-only bot followed the compiled `boss4Schedule('phone', 1000, 1000)`. The canvas was sampled on a 48x36 grid at every rAF for 6 s. Screenshots at 2 s and 4.5 s. Turns/s = most turns in any 1 s window at a 4/255 or 3/255 brightness swing. MAD = mean frame-to-frame grid change. Red max % = pixels that match the red bar test.
- Result card: Campaign level 60 fail card at Large text, reached by play, with a real waiting service worker. Tap test: 9 hit points across the bar, two tap points near the top and bottom edges, then one real tap. Main-frame document navigations were counted from `sessionStorage` and `framenavigated`. After the tap I waited 3 s to catch a second reload.
- Collection skin names: Collection was scrolled until it reported "Showing 410 of 410". Then all 410 `.col-tile__name` text boxes were measured with range rects, at 1x and 2x.

## 2. Results

| # | Check | Result |
| --- | --- | --- |
| 1 | Exact on-screen labels (`docs/BUILD-LABELS-1.0.1.md`), 390/1024 × EN/ZH × normal/Large | **PASS** — 8 walks, 39/39 checks each (312/312); 0 audit issues |
| 2 | BOSS 60 motion: Reduce Motion, Calm Play, both | **PASS** — 12/12 runs |
| 3 | Result card update bar: size, 44 px tap target, clear of card, tap reloads once to Home | **PASS** — 4/4 runs, 21/21 checks in each run |
| 4 | Home `CAMPAIGN` title on one line at Large (and normal) | **PASS** — 12/12 runs (8 size × language × text runs + 4 at 2x) |
| 5 | Collection crate names `CLOCK TOWER`, `NIGHT MARKET` at 1024 EN Large, and all 41 crate names | **PASS** — first sign-off Defect 1 is fixed; 12/12 runs, 0 clipped or overflowing crate names |
| 6 | Newest fix: first selected skin tile `Selected` / `✓ Equipped` readable, no overlap | **PASS** — 12/12 runs, 0 overlap |
| 7 | Text overflow at Large text on all visited screens | **FAIL** — Defect 1: Collection skin names overlap at 390x844 EN Large |
| 8 | Console, page and network errors | **PASS** — 0 page errors, 0 console errors, 0 failed requests, 0 HTTP ≥ 400 in all 50 recorded runs and 2 default reference probes |

## 3. Labels (`docs/BUILD-LABELS-1.0.1.md`)

Checked at 390x844 and 1024x768, EN and ZH, at normal and Large text (8 walks). Every value below matched the exact string in the built release. The first-sign-off label list is the same, plus the Campaign title line check.

| Item | EN seen | ZH seen | Evidence (examples) |
| --- | --- | --- | --- |
| Shop button `#btn-shop` and shop title `#loot-title` | `SHOP` | `商店` | `qa-signoff-1.0.1-b/390x844-en-l-home.png`, `qa-signoff-1.0.1-b/390x844-zh-m-shop-picker.png` |
| Crate odds button `#btn-loot-odds-picker`, `#btn-loot-odds-sheet` and title `#loot-odds-title`, `.shop-odds__title` | `Crate odds` | `宝箱概率` | `qa-signoff-1.0.1-b/390x844-en-l-shop-picker.png`, `qa-signoff-1.0.1-b/1024x768-zh-l-crate-sheet.png`, `qa-signoff-1.0.1-b/390x844-en-m-odds-sheet.png` |
| Crate sheet title `#shop-sheet-title` (test crate VOLCANO) | `VOLCANO` | `火山宝箱` | `qa-signoff-1.0.1-b/390x844-en-l-crate-sheet.png`, `qa-signoff-1.0.1-b/390x844-zh-l-crate-sheet.png` |
| Mute label `#set-mute-label` and button `#set-mute` | `Mute` / `Mute` | `静音` / `静音` | `qa-signoff-1.0.1-b/390x844-en-l-settings-sound-row.png`, `qa-signoff-1.0.1-b/1024x768-zh-m-settings-sound-row.png` |
| Pause sound button `#btn-sound-pause` | `SOUND: ON` / `SOUND: OFF` | `声音：开` / `声音：关` | `qa-signoff-1.0.1-b/390x844-en-l-pause-on.png`, `qa-signoff-1.0.1-b/390x844-en-l-pause-off.png`, `qa-signoff-1.0.1-b/390x844-zh-l-pause-on.png` |
| Calm play row `#set-calm-play` | Label `Calm play`; no on/off text; aria `Calm Play, off` → `Calm Play, on` → `Calm Play, off` | Label `平静模式`; no on/off text; aria `平静模式，关` → `平静模式，开` → `平静模式，关` | `qa-signoff-1.0.1-b/390x844-en-l-settings-calm-row.png`, `qa-signoff-1.0.1-b/390x844-zh-l-settings-calm-row.png` |
| Campaign entry `#btn-campaign` | `MODE 02` / `CAMPAIGN` / `100 levels. New hazards as you go.` / `LEVEL 1 · FIRST LIGHT` | `模式 02` / `战役` / `100 个关卡，一路解锁新障碍。` / `关卡 1 · 霓虹初光` | `qa-signoff-1.0.1-b/390x844-en-l-home.png`, `qa-signoff-1.0.1-b/1024x768-zh-l-home-large-top.png` |
| Campaign progress `#menu-campaign-pct`, `#menu-campaign-label` | `CAMPAIGN 0%`, `0/100 LEVELS · 0/300 ★` | `战役 0%`, `0/100 关卡 · 0/300 ★` | same Home screenshots |
| Card subtitle `#menu-campaign-sub` | `LEVEL 1 · FIRST LIGHT` | `关卡 1 · 霓虹初光` | same Home screenshots |
| Rarity names (odds views and Collection chips) | `Common`, `Uncommon`, `Rare`, `Epic`, `Secret` | `普通`, `精良`, `稀有`, `史诗`, `隐藏` | `qa-signoff-1.0.1-b/390x844-en-l-odds-sheet.png`, `qa-signoff-1.0.1-b/390x844-zh-l-odds-sheet.png`, `qa-signoff-1.0.1-b/390x844-en-l-collection.png`, `qa-signoff-1.0.1-b/390x844-zh-l-collection.png` |
| Duel short-code error `#duel-lobby-error` (Enter with `AB`) | `Enter all 4 characters.` | `请输入 4 个字符。` | `qa-signoff-1.0.1-b/390x844-en-l-duel-code-error.png`, `qa-signoff-1.0.1-b/1024x768-zh-m-duel-code-error.png` |

Notes:

- **Mute:** label, button and row text stay equal before and after the toggle. `aria-pressed` changes `false` → `true`. The row has no On/Off text.
- **Calm play:** label and row text stay the same when the switch is on. The row has no visible on/off text. The switch accessible name changes off → on → off in both languages.
- **Crate sheet inline odds (VOLCANO):** shows `Common`, `Uncommon`, `Rare`, `Epic` and the note `No Secret skin in this crate` / `这个宝箱没有隐藏皮肤`. The crate has no Secret skin, so the inline panel has no Secret row. The full Crate odds sheet shows all five rarity rows plus the same note. Collection chips show all five names in both languages.
- **Campaign title:** `CAMPAIGN` / `战役` renders on one line in all 8 walks and all 4 2x runs. See section 6.2.
- **Text/font check:** `html[data-text-size]` was `m` or `l` as selected, and `--text-scale` was `1` or `1.15`.

## 4. BOSS 60 motion

12 runs: 2 viewports × 2 languages × 3 settings, at Large text. The bot survived the full sample in every run (7.03–7.08 s). All runs had 0 audit issues and 0 errors. Fail cards reached level 60, 8/45.

| Viewport | Lang | Setting | Field mean range | Red max % | Turns/s (4/255) | Turns/s (3/255) | MAD | Bot run |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 390x844 | EN | Reduce Motion | 5.25–10.32 | 4.3 | 0 | 0 | 0.08 | survived 7.04 s |
| 390x844 | EN | Calm Play | 5.25–13.22 | 0 | 0 | 0 | 1.04 | survived 7.08 s |
| 390x844 | EN | Both | 5.25–10.31 | 4.3 | 0 | 0 | 0.07 | survived 7.04 s |
| 390x844 | ZH | Reduce Motion | 5.25–10.33 | 4.3 | 0 | 0 | 0.08 | survived 7.06 s |
| 390x844 | ZH | Calm Play | 5.25–13.25 | 0 | 0 | 0 | 1.05 | survived 7.04 s |
| 390x844 | ZH | Both | 5.25–10.30 | 4.3 | 0 | 0 | 0.07 | survived 7.06 s |
| 1024x768 | EN | Reduce Motion | 8.95–20.11 | 5.2 | 0 | 0 | 0.13 | survived 7.03 s |
| 1024x768 | EN | Calm Play | 8.95–19.56 | 0 | 2 | 2 | 1.60 | survived 7.04 s |
| 1024x768 | EN | Both | 8.95–20.13 | 5.2 | 0 | 0 | 0.15 | survived 7.06 s |
| 1024x768 | ZH | Reduce Motion | 8.95–20.11 | 5.2 | 0 | 0 | 0.15 | survived 7.04 s |
| 1024x768 | ZH | Calm Play | 8.95–19.59 | 0 | 2 | 2 | 1.61 | survived 7.06 s |
| 1024x768 | ZH | Both | 8.95–20.12 | 5.2 | 0 | 0 | 0.15 | survived 7.07 s |

Default reference measured on the same build (probe, no motion setting, 390x844 / 1024x768 EN): red max 14.4% / 13.7%, turns/s(4) 9 / 0, turns/s(3) 13 / 5, MAD 3.56 / 5.36. Probe ended with 0 page errors, 0 console errors, 0 failed requests and 0 bad responses.

Conclusions:

- **Reduce Motion holds the bars still.** 0 turns/s at 4/255 and 3/255; MAD 0.07–0.15; the 2 s and 4.5 s frames show full-opacity bars at the same place. See `qa-signoff-1.0.1-b/boss60-390x844-en-reduce-2s.png`, `-4.5s.png`, `qa-signoff-1.0.1-b/boss60-1024x768-en-reduce-2s.png`, `-4.5s.png`.
- **Calm Play bars are dimmer and slower.** Red max is 0% in every Calm run, against 4.3–5.2% for Reduce Motion and 13.7–14.4% for the default reference. MAD is 1.04–1.61, against 3.56–5.36 for the default reference. The 2 s and 4.5 s frames show dim bars near the player plane. See `qa-signoff-1.0.1-b/boss60-390x844-en-calm-2s.png`, `-4.5s.png`, `qa-signoff-1.0.1-b/boss60-1024x768-en-calm-2s.png`, `-4.5s.png`.
- **Reduce Motion wins when both are on.** Both runs match Reduce Motion, not Calm Play: 0 turns/s, MAD 0.07–0.15, red max 4.3–5.2%, full-opacity bars at the same place in the 2 s and 4.5 s frames. See `qa-signoff-1.0.1-b/boss60-390x844-en-both-2s.png`, `-4.5s.png`, `qa-signoff-1.0.1-b/boss60-1024x768-en-both-2s.png`, `-4.5s.png`.
- Fail cards at Large text: 12 screenshots `qa-signoff-1.0.1-b/boss60-<size>-<lang>-<mode>-fail-card.png`; 0 audit issues.

## 5. Result card and Home

Real waiting service worker (`state: installed`) in all 4 runs. Card: Campaign level 60 fail card, reached by normal play, at Large text.

| Viewport | Lang | Bar (w × h at top–bottom) | Parent | Visible | Card bottom | Gap below card | Overlap | Hit points | Bar text |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 390x844 | EN | 370 × 44 at 788–832 | `#app` | yes | 676.2 | 111.8 px | 0 | 9/9 | `Update ready. Tap to restart.` |
| 390x844 | ZH | 370 × 44 at 788–832 | `#app` | yes | 686.8 | 101.2 px | 0 | 9/9 | `更新已就绪，点击重启。` |
| 1024x768 | EN | 760 × 44 at 712–756 | `#app` | yes | 675.6 | 36.4 px | 0 | 9/9 | `Update ready. Tap to restart.` |
| 1024x768 | ZH | 760 × 44 at 712–756 | `#app` | yes | 688.1 | 23.9 px | 0 | 9/9 | `更新已就绪，点击重启。` |

Tap on the result bar:

| Viewport | Lang | Edge tap points on bar | Document reloads | `framenavigated` | Reload time | Lands on | Waiting worker | Controller active | Bar after reload | Text size kept |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 390x844 | EN | 2/2 | 1 | 1 | 1545 ms | Home (`menu`) | no | yes | hidden | Large |
| 390x844 | ZH | 2/2 | 1 | 1 | 1791 ms | Home (`menu`) | no | yes | hidden | Large |
| 1024x768 | EN | 2/2 | 1 | 1 | 1586 ms | Home (`menu`) | no | yes | hidden | Large |
| 1024x768 | ZH | 2/2 | 1 | 1 | 1949 ms | Home (`menu`) | no | yes | hidden | Large |

After the tap I waited 3 s more: still 1 reload, state `menu`, Home cards present, bar hidden. The achievement toasts in the after-tap screenshot come from the QA init script that re-seeds the save on every reload.

Screenshots: `qa-signoff-1.0.1-b/390x844-en-fail-card-update.png`, `qa-signoff-1.0.1-b/390x844-zh-fail-card-update.png`, `qa-signoff-1.0.1-b/1024x768-en-fail-card-update.png`, `qa-signoff-1.0.1-b/1024x768-zh-fail-card-update.png`; after tap: `qa-signoff-1.0.1-b/390x844-en-after-update-tap-home.png`, `qa-signoff-1.0.1-b/1024x768-zh-after-update-tap-home.png` and the same for the other two.

Home with the waiting update (normal text, no toast; levels 1–59 not cleared):

| Viewport | Lang | Menu scrollHeight / clientHeight | Bar at scroll top (w × h at top–bottom) | In view at top | Bar at scroll bottom | In view at bottom | Parent / position |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 390x844 | EN | 738 / 738 (no scroll) | 370 × 44 at 746.8–790.8 | yes | same | yes | `.menu` / static |
| 390x844 | ZH | 689 / 689 (no scroll) | 370 × 44 at 722.7–766.7 | yes | same | yes | `.menu` / static |
| 1024x768 | EN | 902 / 736 (scrolls) | 760 × 44 at 873.5–917.5 | no | at 707.5–751.5 | yes | `.menu` / static |
| 1024x768 | ZH | 874 / 736 (scrolls) | 760 × 44 at 846.1–890.1 | no | at 708.1–752.1 | yes | `.menu` / static |

Home behavior matches `docs/RESULT-CARD-UPDATE-BAR-1.0.1.md`: the bar stays in the `.menu` flow, no Home scroll at 390, and a scrolling Home with the bar below the fold then visible after scroll at 1024. Screenshots: `qa-signoff-1.0.1-b/390x844-en-home-waiting-update.png`, `qa-signoff-1.0.1-b/390x844-zh-home-waiting-update.png`, `qa-signoff-1.0.1-b/1024x768-en-home-waiting-update-bottom.png`, `qa-signoff-1.0.1-b/1024x768-zh-home-waiting-update-bottom.png`.

## 6. Fixed defects verification

### 6.1 Collection crate names (first sign-off Defect 1) — PASS

The 41 crate names were measured in all 12 fixes-check runs (390/1024 × EN/ZH × normal/Large, plus 4 runs at 2x). No crate name is clipped, overflows its box or tile, overlaps its progress counter or another name.

| Run | Crate name | Lines | Box (w × h) | Tile height | scrollWidth / clientWidth | Rendered lines |
| --- | --- | --- | --- | --- | --- | --- |
| 1024x768 EN Large 1x | `CLOCK TOWER` | 2 | 108 × 30.38 | 48.38 | 108 / 108 | `CLOCK` / `TOWER` |
| 1024x768 EN Large 1x | `NIGHT MARKET` | 2 | 108 × 30.38 | 48.38 | 108 / 108 | `NIGHT` / `MARKET` |
| 1024x768 EN Large 2x | `CLOCK TOWER` | 1 | 105.56 × 15.19 | 48.38 | 106 / 106 | `CLOCK TOWER` |
| 1024x768 EN Large 2x | `NIGHT MARKET` | 2 | 109.16 × 30.38 | 48.38 | 109 / 109 | `NIGHT` / `MARKET` |
| 390x844 EN Large 1x | `CLOCK TOWER` / `NIGHT MARKET` | 1 / 1 | 109.8 × 15.19 / 116.05 × 15.19 | 34.55 | 110 / 110, 116 / 116 | full, one line |
| 1024x768 ZH Large 1x | `钟楼宝箱` / `夜市宝箱` | 1 / 1 | 53.02 × 15.19 each | 34.55 | 53 / 53 each | full, one line |
| 390x844 EN normal | `CLOCK TOWER` / `NIGHT MARKET` | 1 / 1 | 92.42 × 13.19 / 98.64 × 13.19 | 32.39 | 92 / 92, 99 / 99 | full, one line |
| 1024x768 ZH normal | `钟楼宝箱` / `夜市宝箱` | 1 / 1 | 44.89 × 13.19 each | 32.39 | 45 / 45 each | full, one line |

Computed style of `.col-crate-tile__name`: `white-space: normal`, `overflow: visible`, `text-overflow: clip`, `overflow-wrap: break-word`. The tile row grows when a name wraps (32.39/34.55 px one line → 48.38 px two lines at 1024).

The selected first tile, the crate grid and the claim buttons are unchanged from the fix notes. The full screenshots are `qa-signoff-1.0.1-b/1024x768-en-l-collection-crate-night-market.png` and `-clock-tower.png`; the zoom crops are `qa-signoff-1.0.1-b/1024x768-en-l-collection-crate-night-market-zoom.png`, `-clock-tower-zoom.png`, plus their `-tile.png` and `-2x-` versions; normal, 390 and ZH versions exist for all runs.

### 6.2 Home `CAMPAIGN` title (first sign-off Defect 2) — PASS

`#btn-campaign .mode-card__title` is one line in every run, inside the card, with no clip.

| Run | Text | Lines | Font size | Title box (w × h) | `overflow-wrap` / `word-break` |
| --- | --- | --- | --- | --- | --- |
| 1024x768 EN Large 1x | `CAMPAIGN` | 1 | 21 px | 137.45 × 22.05 | `normal` / `keep-all` |
| 1024x768 EN Large 2x | `CAMPAIGN` | 1 | 21 px | 138.34 × 22.05 | `normal` / `keep-all` |
| 1024x768 EN normal | `CAMPAIGN` | 1 | 20 px | 130.81 × 21 | `normal` / `normal` |
| 1024x768 ZH Large 1x / 2x | `战役` | 1 | 21 px | 45.38 × 22.05 | `normal` / `keep-all` |
| 1024x768 ZH normal | `战役` | 1 | 20 px | 43.2 × 21 | `anywhere` / `normal` |
| 390x844 EN Large 1x / 2x | `CAMPAIGN` | 1 | 20.7 px | 128.97 × 21.73 / 128.02 × 21.73 | `normal` / `keep-all` |
| 390x844 EN normal | `CAMPAIGN` | 1 | 18 px | 111.33 × 18.89 | `normal` / `normal` |
| 390x844 ZH Large 1x / 2x | `战役` | 1 | 20.7 px | 43.25 × 21.73 / 42.63 × 21.73 | `normal` / `keep-all` |
| 390x844 ZH normal | `战役` | 1 | 18 px | 37.09 × 18.89 | `anywhere` / `normal` |

Evidence: `qa-signoff-1.0.1-b/1024x768-en-l-2x-campaign-card.png`, `qa-signoff-1.0.1-b/1024x768-en-l-2x-home-large-top.png`, `qa-signoff-1.0.1-b/1024x768-en-l-campaign-card.png`, `qa-signoff-1.0.1-b/1024x768-en-m-campaign-card.png`, `qa-signoff-1.0.1-b/1024x768-zh-l-2x-campaign-card.png`, `qa-signoff-1.0.1-b/390x844-en-l-campaign-card.png`, `qa-signoff-1.0.1-b/390x844-zh-m-campaign-card.png`.

### 6.3 Selected skin tile: `Selected` / `✓ Equipped` (newest fix) — PASS

First tile, `ship-starhopper` (`STARHOPPER` / `星跃火箭`). 8 runs (390/1024 × EN/ZH × normal/Large) plus 4 runs at 2x. In every run both badges are visible, fully inside their own boxes and the tile, not clipped, and have 0 overlap with each other, the skin name, the star path or the art canvas.

| Run | State badge text | State box (w × h at top–bottom) | Equipped badge text | Equipped box (w × h at top–bottom) | State vs Equipped overlap | Texts overlap | Equipped vs name / star path / art |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 390x844 EN normal | `Selected` | 58 × 13.19 at 631.38–644.56 | `✓ Equipped` | 66 × 15.89 at 706.48–722.38 | 0 | 0 | 0 / 0 / 0 |
| 390x844 EN Large | `Selected` | 58 × 13.19 at 635.7–648.89 | `✓ Equipped` | 73 × 17.38 at 709.34–726.72 | 0 | 0 | 0 / 0 / 0 |
| 390x844 ZH normal | `已选中` | 43 × 13.19 at 630.13–643.31 | `✓ 已装备` | 48 × 15.89 at 705.23–721.13 | 0 | 0 | 0 / 0 / 0 |
| 390x844 ZH Large | `已选中` | 43 × 13.19 at 635.25–648.44 | `✓ 已装备` | 51 × 17.38 at 708.89–726.27 | 0 | 0 | 0 / 0 / 0 |
| 1024x768 EN normal | `Selected` | 58 × 13.19 at 540.08–553.27 | `✓ Equipped` | 66 × 15.89 at 646.19–662.08 | 0 | 0 | 0 / 0 / 0 |
| 1024x768 EN Large | `Selected` | 58 × 13.19 at 544.52–557.7 | `✓ Equipped` | 73 × 17.38 at 649.16–666.53 | 0 | 0 | 0 / 0 / 0 |
| 1024x768 ZH normal | `已选中` | 43 × 13.19 at 539.83–553.02 | `✓ 已装备` | 48 × 15.89 at 645.94–661.83 | 0 | 0 | 0 / 0 / 0 |
| 1024x768 ZH Large | `已选中` | 43 × 13.19 at 543.23–556.42 | `✓ 已装备` | 51 × 17.38 at 647.88–665.25 | 0 | 0 | 0 / 0 / 0 |

At 2x the boxes are 0–3.89 px wider but the overlap values are still 0 in all four runs (`390x844-en-l-2x`: Selected 58.08 × 13.19, `✓ Equipped` 76.89 × 17.38; `1024x768-en-l-2x`: 58.08 × 13.19 and 76.89 × 17.38). The equipped pill sits above the one-line skin name at the bottom-left of the tile box; the state badge stays at the top-left. Selected tile, grid and name geometry match `docs/COLLECTION-TILE-BADGES-1.0.1.md`.

Evidence: `qa-signoff-1.0.1-b/1024x768-en-l-2x-selected-tile.png`, `qa-signoff-1.0.1-b/390x844-en-l-2x-selected-tile.png`, `qa-signoff-1.0.1-b/1024x768-zh-l-2x-selected-tile.png`, `qa-signoff-1.0.1-b/390x844-zh-l-2x-selected-tile.png`; all 12 runs have `qa-signoff-1.0.1-b/<size>-<lang>-<m|l>[-2x]-selected-tile.png` and `-collection-top.png`, e.g. `qa-signoff-1.0.1-b/390x844-en-l-selected-tile.png`, `qa-signoff-1.0.1-b/390x844-en-m-selected-tile.png`, `qa-signoff-1.0.1-b/1024x768-en-l-selected-tile.png`, `qa-signoff-1.0.1-b/1024x768-zh-m-selected-tile.png`.

## 7. Defect 1 — Collection skin tile names overlap at Large text (390x844, EN) — FAIL

**Severity:** blocks the Large-text overflow criterion (item 4 of the first sign-off, re-run in this job).

**Steps:**

1. Open the release build `61ec2ab` in English at 390x844 (phone).
2. Open Settings → Text size → Large (1.15) → Back.
3. Open Collection.
4. Scroll the skin grid to the rows with `GALAXY CRUISER` / `NOVA TITAN` and `MONSTER TRUCK` / `GOLDEN GT` (all skins are in the default locked list; no special save is needed).

**Observed:**

- `GALAXY CRUISER` (`.col-tile[data-skin="ship-galaxy-cruiser"]`, tile box x 35.5–132.5) draws its name text from x 35.5 to 158.97. The name is 26.47 px wider than the 97 px tile. It runs into `NOVA TITAN` (text box x 151.75–238.23) and overlaps it by **7.22 × 15 px (108.3 px²)**. The two names read as `GALAXY CRUISENOVA TITAN`.
- `MONSTER TRUCK` (`.col-tile[data-skin="car-monster-truck"]`) draws its name text from x 35.5 to 159.22 (26.72 px wider than its tile). It runs into `GOLDEN GT` (text starts at x 153.13) and overlaps it by **6.09 × 15 px (91.35 px²)**. The two names read as `MONSTER TRUCKGOLDEN GT`.
- 41 of 410 skin tile names at 390x844 EN Large are wider than the 97 px tile box: `MONSTER TRUCK` 26.72 px, `GALAXY CRUISER` 26.47 px, `SOLAR PHOENIX` 19.72 px, `Moss Mushroom` 19.72 px, `OVERLORD ZRG` 14.97 px, `Archmage Staff` 14.47 px, `Counting Sheep` 14.47 px, `Midnight Chime` 13.47 px, `GOLDEN CHICK` 11.97 px, `Kitchen Keeper` 11.47 px, and 31 more. `.col-tile__name` has `white-space: nowrap; overflow: visible; text-align: center`, so the text spills out of the tile.
- At device scale 2 the same build still overlaps: `GALAXY CRUISER` and `NOVA TITAN` overlap by **1.17 × 15 px (17.55 px²)** at 390x844 EN Large, and 26 names overflow the tile box. `MONSTER TRUCK` / `GOLDEN GT` do not collide at 2x.
- Scoped to the other runs (all 410 names each): 390x844 ZH normal and Large: 0 overflowing names, 0 overlaps. 1024x768 EN and ZH normal and Large: 0 overflowing names, 0 overlaps. 390x844 EN normal: 3 names extend into the 14 px gap (`GALAXY CRUISER` 6.92 px, `MONSTER TRUCK` 7.14 px, `Moss Mushroom` 3.14 px) but no text overlaps.

**Expected:** no overlapping text at the largest text size the game offers (Large, 1.15). A long skin name must fit inside its tile or wrap.

**Pre-existing:** This is not one of the two defects fixed in this release, and the three fixes on `61ec2ab` did not cause it. `docs/LARGE-TEXT-OVERFLOW-1.0.1.md` already noted long skin names wider than the 97 px tile at 390 EN Large before the fixes. The first sign-off (`docs/QA-SIGNOFF-1.0.1.md`) missed the collision because its sweep did not measure the skin grid tile names one by one. This walk loaded all 410 skins and measured every skin name.

**Evidence:**

![GALAXY CRUISER overlaps NOVA TITAN at 390x844 EN Large, 1x zoom](qa-signoff-1.0.1-b/390x844-en-l-collection-skin-overlap-galaxy-cruiser-vs-nova-titan-zoom.png)

![MONSTER TRUCK overlaps GOLDEN GT at 390x844 EN Large, 1x zoom](qa-signoff-1.0.1-b/390x844-en-l-collection-skin-overlap-monster-truck-vs-golden-gt-zoom.png)

![Full screen at 390x844 EN Large, GALAXY CRUISER / NOVA TITAN row](qa-signoff-1.0.1-b/390x844-en-l-collection-skin-overlap-galaxy-cruiser-vs-nova-titan.png)

![Full screen at 390x844 EN Large, MONSTER TRUCK / GOLDEN GT row](qa-signoff-1.0.1-b/390x844-en-l-collection-skin-overlap-monster-truck-vs-golden-gt.png)

![390x844 EN Large at 2x device scale: GALAXY CRUISER still touches NOVA TITAN](qa-signoff-1.0.1-b/390x844-en-l-2x-collection-skin-overlap-galaxy-cruiser-vs-nova-titan-zoom.png)

## 8. Console and network

| Run group | Runs | Page errors | Console errors | Failed requests | HTTP ≥ 400 |
| --- | --- | --- | --- | --- | --- |
| Label / UI walks | 8 | 0 | 0 | 0 | 0 |
| Fix checks (Home, Collection, crate names, badges) | 12 | 0 | 0 | 0 | 0 |
| BOSS 60 motion (playing + fail card) | 12 | 0 | 0 | 0 | 0 |
| Result card + tap reload | 4 | 0 | 0 | 0 | 0 |
| Home with waiting update | 4 | 0 | 0 | 0 | 0 |
| Collection skin-name probe (all 410 names) | 10 | 0 | 0 | 0 | 0 |
| Default BOSS reference probe | 2 | 0 | 0 | 0 | 0 |

All `/api/*` calls were answered by the local QA server. No real backend or network error was seen.

## 9. Other observations (not blocking)

- At 390x844 EN, the 48 px star button's tap box overlaps the right end of the top-left state badge box by 15 × 11 px at normal and Large text (15.08 × 11.19 px at 2x). The drawn star and the badge text do not overlap (0 px² with the star path in all runs), and the badge is not interactive. This is not a text defect.
- In the QA staging setup only `dist/sw.js` `VERSION` changes; the page bundle keeps build id `95278fa4104a631b`. After the reload, `neonDodge.updatePrompt.shownBuild` still holds `95278fa4104a6310`, so the bar stays suppressed on the reloaded page. This is a limit of the local staging method, not the app update path.

## 10. Limits

- Tested in headless Chromium only, not on a physical iPad, iPhone or Safari.
- `/api/*` was local mock JSON 200; real leaderboard, duel room and profile network paths were not exercised.
- Result card check used the Campaign fail card. Clear and gameover cards were not re-captured in this walk.
- Real safe-area insets were not tested (headless browser reports 0 px).
- Languages checked: English and Chinese only.
- Help pages were not walked in this job. The walked screens are the first-sign-off set (Home, Settings, Shop picker, crate sheet, Crate odds sheet, Collection, Levels, Intro, playing HUD, Pause, BOSS 60 HUD, Duel lobby, fail card with update bar, Home with waiting update) plus all 410 Collection skin tiles and 41 crate tiles.
- Large text is the game's Large setting (`--text-scale: 1.15`); the game does not follow iOS Dynamic Type.
- The after-tap screenshot shows achievement toasts on Home from the QA init script that re-seeds the save on reload.
