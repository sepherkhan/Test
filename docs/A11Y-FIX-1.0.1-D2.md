# Accessibility sign-off #4 fixes — NEON DODGE 1.0.1

Branch: `fix/signoff-d-1.0.1`, cut from `origin/feature/release-merge` (`ced7a1e`).
Fixes D1, D2, D3 and F1 from `docs/QA-SIGNOFF-1.0.1-D.md` (sign-off branch `qa/signoff-1.0.1-d`, `42b8049`; the sign-off document itself is not edited here).

Proof method: Chromium via Playwright against two Vite dev servers with `?debug` for seed hooks — base `ced7a1e` (before) and this branch (after). All screenshots are 1x JPEG in `docs/a11y-fix-1.0.1-d2/`:
`before/<combo>/<screen>.jpg` and `after/<combo>/<screen>.jpg`, where `<combo>` is
`390x844-en-m`, `390x844-en-l`, `390x844-zh-m`, `390x844-zh-l`, `1024x768-en-m`,
`1024x768-en-l`, `1024x768-zh-m`, `1024x768-zh-l`; `<screen>` is `levels-hint`,
`levels-practice`, `settings`, `duel-setter-result`, `duel-win-result`. 40 before + 40 after = 80 images.
`m` = normal text size (`--text-scale: 1`), `l` = Large (`data-text-size="l"`, `--text-scale: 1.15`).

Source files changed: `src/style.css`, `src/settings.css`, `src/ui/settings.ts`, `src/ui/levelSelect.ts`.

---

## D1 — Duel result action bar clips buttons

**Defect.** In portrait, the result action bar had a fixed 96 px height (`--duel-action-h: 96px`). Large text (and normal text at 343 px EN) wrapped the result buttons to 3 rows, which overflowed the fixed bar; the bar/panel/page did not scroll, so the clipped parts were unreachable.

**Cause.** `src/style.css` `@media (max-aspect-ratio: 1/1)` set `--duel-action-h: 96px`. `.duel-actionbar` has fixed `height: calc(var(--duel-action-h) + var(--safe-bottom))`, and `.duel-playfield` is positioned above that height. The buttons wrap, but the bar height never grew.

**Exact fix (`src/style.css`, CSS only).**
- `@media (max-aspect-ratio: 1/1)`: `:root { --duel-action-h: 104px; }` (normal text: 2 rows = 98 px) and `html[data-text-size='l'] { --duel-action-h: 176px; }` (Large: 3 rows = 160 px).
- Added `@media (max-width: 360px) and (max-aspect-ratio: 1/1)`: `:root { --duel-action-h: 160px; }` for 343 px normal EN setter (3 rows), with `html[data-text-size='l']` kept at `176px`.
- Landscape 64 px bar is unchanged.
- No DOM, focus or Tab-handler change.

**Measured result (after).** All buttons fully inside the bar, 0 overlap between buttons, bar `scrollHeight == clientHeight`, panel `scrollHeight == clientHeight`, page `scrollHeight == clientHeight`.

| Viewport | Lang | Text | Result | Bar client/scroll | Visible/total px per button | Overlaps | Panel client/scroll | Page client/scroll |
|---|---|---|---|---|---|---|---|---|
| 390x844 | EN | normal | setter | 103/103 | Copy link 46/46; Let them try… 44/44; New field 44/44 | 0 | 235/235 | 844/844 |
| 390x844 | EN | normal | win | 103/103 | Send it back 46/46; Copy result 44/44; Play solo 44/44 | 0 | 129/129 | 844/844 |
| 390x844 | EN | Large | setter | 175/175 | Copy link 48/48; Let them try… 48/48; New field 48/48 | 0 | 302/302 | 844/844 |
| 390x844 | EN | Large | win | 175/175 | Send it back 48/48; Copy result 48/48; Play solo 48/48 | 0 | 139/139 | 844/844 |
| 390x844 | ZH | normal | setter | 103/103 | 复制链接 46/46; 让好友在这台 iPad 上挑战 44/44; 新场地 44/44 | 0 | 220/220 | 844/844 |
| 390x844 | ZH | normal | win | 103/103 | 发回给好友 46/46; 复制结果 44/44; 单人游玩 44/44 | 0 | 132/132 | 844/844 |
| 390x844 | ZH | Large | setter | 175/175 | 复制链接 48/48; 让好友在这台 iPad 上挑战 48/48; 新场地 48/48 | 0 | 237/237 | 844/844 |
| 390x844 | ZH | Large | win | 175/175 | 发回给好友 48/48; 复制结果 48/48; 单人游玩 48/48 | 0 | 143/143 | 844/844 |
| 343x740 | EN | normal | setter | 159/159 | Copy link 46/46; Let them try… 44/44; New field 44/44 | 0 | 276/276 | 740/740 |
| 343x740 | EN | normal | win | 159/159 | Send it back 46/46; Copy result 44/44; Play solo 44/44 | 0 | 129/129 | 740/740 |
| 343x740 | EN | Large | setter | 175/175 | Copy link 48/48; Let them try… 48/48; New field 48/48 | 0 | 302/302 | 740/740 |
| 343x740 | EN | Large | win | 175/175 | Send it back 48/48; Copy result 48/48; Play solo 48/48 | 0 | 139/139 | 740/740 |
| 343x740 | ZH | normal | setter | 159/159 | 复制链接 46/46; 让好友在这台 iPad 上挑战 44/44; 新场地 44/44 | 0 | 236/236 | 740/740 |
| 343x740 | ZH | normal | win | 159/159 | 发回给好友 46/46; 复制结果 44/44; 单人游玩 44/44 | 0 | 132/132 | 740/740 |
| 343x740 | ZH | Large | setter | 175/175 | 复制链接 48/48; 让好友在这台 iPad 上挑战 48/48; 新场地 48/48 | 0 | 308/308 | 740/740 |
| 343x740 | ZH | Large | win | 175/175 | 发回给好友 48/48; 复制结果 48/48; 单人游玩 48/48 | 0 | 143/143 | 740/740 |
| 1024x768 | EN | normal | setter | 63/63 | Copy link 46/46; Let them try… 44/44; New field 44/44 | 0 | 229/229 | 768/768 |
| 1024x768 | EN | normal | win | 63/63 | Send it back 46/46; Copy result 44/44; Play solo 44/44 | 0 | 155/155 | 768/768 |
| 1024x768 | EN | Large | setter | 63/63 | Copy link 48/48; Let them try… 48/48; New field 48/48 | 0 | 294/294 | 768/768 |
| 1024x768 | EN | Large | win | 63/63 | Send it back 48/48; Copy result 48/48; Play solo 48/48 | 0 | 169/169 | 768/768 |
| 1024x768 | ZH | normal | setter | 63/63 | 复制链接 46/46; 让好友在这台 iPad 上挑战 44/44; 新场地 44/44 | 0 | 235/235 | 768/768 |
| 1024x768 | ZH | normal | win | 63/63 | 发回给好友 46/46; 复制结果 44/44; 单人游玩 44/44 | 0 | 158/158 | 768/768 |
| 1024x768 | ZH | Large | setter | 63/63 | 复制链接 48/48; 让好友在这台 iPad 上挑战 48/48; 新场地 48/48 | 0 | 254/254 | 768/768 |
| 1024x768 | ZH | Large | win | 63/63 | 发回给好友 48/48; 复制结果 48/48; 单人游玩 48/48 | 0 | 172/172 | 768/768 |

**Before, same harness (base `ced7a1e`).**
- 390x844 EN Large setter: bar 95/128; Copy link 16.5/48, Let them try… 48/48, New field 15.5/48. Win: bar 95/100; 44.5/48, 44.5/48, 43.5/48.
- 390x844 ZH Large setter: bar 95/100; 44.5/48, 44.5/48, 43.5/48. Win: bar 95/95, all 48/48.
- 390x844 normal EN/ZH setter and win: bar 95/97; New field/Play solo 42.5/44 (1.5 px bottom clip). This is the sign-off 390 normal 0.5/1.5 px clip.
- 343x740 EN normal setter: bar 95/123; 19.5/46, 44/44, 16.5/44. Win: bar 95/97, Play solo 42.5/44. ZH normal setter/win: bar 95/97, New field 42.5/44.
- 343x740 Large EN/ZH: bar 95/128 (setter EN), 95/100 (setter ZH and win EN/ZH), with 44.5/48 or 43.5/48 on clipped rows.
- 1024x768: all before runs 63/63 full (64 px landscape bar, no wrap).

**Focus and Tab (unchanged before and after, all 12 combos).**
- On open, focus lands inside the result panel on the `H2` heading (`#duel-setter-title` for setter, the win heading for win): `isHeading = true`.
- Setter Tab order: `btn-duel-copy-link > btn-duel-ipad > btn-duel-newfield > btn-duel-menu > btn-duel-copy-link …` (wraps every 4 presses). Shift+Tab from heading: `btn-duel-menu > btn-duel-newfield > btn-duel-ipad > btn-duel-copy-link` (reverse wrap).
- Win Tab order: `btn-duel-sendback > btn-duel-copy-result-win > btn-duel-play-solo > btn-duel-menu > btn-duel-sendback …`. Identical before/after.

---

## D2 — Settings slider unfilled track contrast

**Defect.** Live sliders `#set-vol-sfx` and `#set-vol-music` used the browser track `#3B3B3B`; measured on the row background `#090E24`/`#090F25` that is **1.69–1.70:1** (sign-off quoted 1.76:1 on `#06091A`). Below 3:1. The `49eccc5` CSS targeted `.settings-slider`, which matches 0 elements.

**Cause.** The live sliders have class `set-slider` and are styled by `src/settings.css`; `src/style.css` still carried dead `.settings-slider` rules from an older class name.

**Exact fix.**
- `src/style.css`: removed every dead `.settings-slider` and `.settings-slider input[type='range']` block (base, mobile, type, and ~13303 query rules). `rg -n "settings-slider" src` returns no match.
- `src/settings.css`: styled the live `.set-slider input[type='range']` with `appearance: none`, transparent input background, a 4 px rounded track whose unfilled part is `#7A72A3` and whose filled part is `#22d3ee 0 var(--fill, 70%)`, a 24 px cyan thumb (WebKit + Moz), and a white `:focus-visible` outline.
- `src/ui/settings.ts`: set `--fill` from the value in `setView`, `commitSfx` and `commitMusic`, so the gradient follows the slider and mute/restore state.

**Measured result.** Pixel-sampled each slider's 1x clip PNG at 90% width (unfilled track) and its local row background. `#7A72A3` on the row gradient `#090E24` / `#090F25` / `#0A0F26` = **4.29–4.33:1** in every run (on the declared `#06091A` it is 4.48:1). Both sliders, EN and ZH, normal and Large, 390 and 1024:

| Combo | `#set-vol-sfx` before → after | `#set-vol-music` before → after |
|---|---|---|
| 390x844 EN normal | 1.69:1 → 4.29:1 | 1.70:1 → 4.33:1 |
| 390x844 EN Large | 1.69:1 → 4.30:1 | 1.70:1 → 4.33:1 |
| 390x844 ZH normal | 1.69:1 → 4.30:1 | 1.70:1 → 4.33:1 |
| 390x844 ZH Large | 1.69:1 → 4.30:1 | 1.70:1 → 4.33:1 |
| 1024x768 EN normal | 1.70:1 → 4.33:1 | 1.70:1 → 4.33:1 |
| 1024x768 EN Large | 1.69:1 → 4.30:1 | 1.70:1 → 4.33:1 |
| 1024x768 ZH normal | 1.70:1 → 4.33:1 | 1.70:1 → 4.33:1 |
| 1024x768 ZH Large | 1.69:1 → 4.30:1 | 1.70:1 → 4.33:1 |

After computed style: `appearance: none`, `--fill: 70%` at value 70, input background transparent; sampled unfilled track is `#7A72A3` in all 16 clips (before it was `#3B3B3B`). Dead selector check: 0 occurrences of `settings-slider` in `src/`.

---

## D3 — ZH practice aria-labels mixed English boss names

**Defect.** On levels 15/30/45/60/75, visible text was `练习`, but `aria-label` was `练习 — PULSE WARDEN` etc.

**Cause.** `src/ui/levelSelect.ts` built the practice label from `bossPracticeEntry(def.id)?.name` (the English `bossSlot.name`) instead of the localized level name.

**Exact fix (`src/ui/levelSelect.ts`).** Use `${levelDisplayName(def, this.lang)}` for the practice button's `aria-label` (the same localized `level.<id>.name` string the boss/level card shows), and remove the now-unused `bossPracticeEntry` import. Visible text (`练习` / `PRACTICE`) and the half-way label were not changed.

**Measured result (all 8 runs, ZH + EN).**

| Level | Visible text | ZH aria-label before | ZH aria-label after | EN aria-label (before = after) |
|---|---|---|---|---|
| 15 | 练习 | 练习 — PULSE WARDEN | 练习 — 脉冲守卫 | PRACTICE — PULSE WARDEN |
| 30 | 练习 | 练习 — TWIN TIDE | 练习 — 双子潮汐 | PRACTICE — TWIN TIDE |
| 45 | 练习 | 练习 — LOCK CORE | 练习 — 锁定核心 | PRACTICE — LOCK CORE |
| 60 | 练习 | 练习 — ECHO CORE | 练习 — 回声核心 | PRACTICE — ECHO CORE |
| 75 | 练习 | 练习 — BOUNCE CORE | 练习 — 反弹核心 | PRACTICE — BOUNCE CORE |

The five ZH names are the `nameZh` values on the level table: 脉冲守卫 / 双子潮汐 / 锁定核心 / 回声核心 / 反弹核心. All ZH practice visible labels remain `练习`; all 5 EN labels are byte-identical before/after.

---

## F1 — Campaign "next star" hint clipped on tiles 39–41

**Defect.** Tiles 39/40/41 have a two-line "next star" hint. At the fixed 104 px tile height the hint overflowed the tile; at 390 ZH Large the second line sat 23.9 px below the tile bottom (`scrollHeight 127` vs `clientHeight 100`), so it was hidden.

**Cause.** `.screen--levels .level-tile` has a fixed 104 px height and `overflow: hidden`; the next-star hint adds a line, but the tile never grew.

**Exact fix.**
- `src/ui/levelSelect.ts`: when the next-star line is rendered, add class `has-next-star` to the tile button, and only there.
- `src/style.css`: `.screen--levels .level-tile.has-next-star { height: 136px; min-height: 136px; max-height: 136px; }`, and inside the existing tablet media query (`min-width: 600px` block that already holds the tablet `.level-tile` rule): `height/min-height/max-height: 152px`.
- Font sizes and grid columns are untouched. Scoped to `.screen--levels` only; no other screen is touched. 97 tiles without a hint stay 104 px.

**Measured result — tile height and hint (after; tiles 40 and 41 match 39).**

| Combo | Tile height before → after | Hint `clientHeight`/`scrollHeight` after | Bottom margin of last hint line after (before) | Hint fully visible | Other 97 tiles height |
|---|---|---|---|---|---|
| 390x844 EN normal | 104 → 136 | 132/132 | 15.3 px (−16.7) | yes (39/40/41) | 97 × 104 |
| 390x844 EN Large | 104 → 136 | 132/132 | 8.1 px (−23.9) | yes (39/40/41) | 97 × 104 |
| 390x844 ZH normal | 104 → 136 | 132/132 | 15.3 px (−16.7) | yes (39/40/41) | 97 × 104 |
| 390x844 ZH Large | 104 → 136 | 132/132 | 8.1 px (−23.9) | yes (39/40/41) | 97 × 104 |
| 1024x768 EN normal | 104 → 152 | 148/148 | 14.6 px (−33.4) | yes (39/40/41) | 97 × 104 |
| 1024x768 EN Large | 104 → 152 | 148/148 | 7.9 px (−40.1) | yes (39/40/41) | 97 × 104 |
| 1024x768 ZH normal | 104 → 152 | 148/148 | 14.6 px (−33.4) | yes (39/40/41) | 97 × 104 |
| 1024x768 ZH Large | 104 → 152 | 148/148 | 7.9 px (−40.1) | yes (39/40/41) | 97 × 104 |

Before `scrollHeight` at 390 was 120 (normal) / 127 (Large) against `clientHeight 100`; at 1024 it was 136 (normal) / 144 (Large). After all 24 hint instances (3 tiles × 8 runs) have `fullyVisible = true`, no internal overflow, and are in the viewport.
The tile height change is **+32 px on phone (104 → 136) and +48 px on tablet (104 → 152)**, only for tiles 39/40/41.

**Level names.** All 8 runs report 100/100 names, 0 clipped, 0 outside tile, 0 overlaps, before and after. First tile 1 and last tile 100 names unchanged; ZH Latin-only check remains the intended `试炼 I`/`试炼 II`.

---

## Gates on this branch head

| Gate | Result |
|---|---|
| `npx tsc --noEmit` | pass (exit 0) |
| Full Vitest (`NODE_OPTIONS=--max-old-space-size=4096 npx vitest run --maxWorkers=4 --testTimeout=15000`) | pass: 113 files / 1289 tests |
| `npm run build` | pass (174 modules, production build) |
| `npm run release:check` | exit 1 with only the 6 legal placeholders: `{{CONTACT_EMAIL}}` and `{{GOVERNING_LAW}}` in `dist/privacy.html`, `dist/support.html`, `dist/terms.html`; no other match |
| `npm run boss4:check` | pass: BOSS 04 ECHO CORE check passed (15 checks) |
| Help pages | 26 EN + 26 ZH present; 104 Playwright loads (each page at 390x844 and 1024x768): all HTTP 200, EN `lang="en"`, ZH `lang="zh-Hans"`, non-empty title/H1, 0 horizontal overflow, 0 page/console errors |

## No-regression checks (after vs before `ced7a1e`, all 8 combos)

- **Collection:** 410 tiles / 410 names in every run, 8 runs; before and after identical (410; 396 distinct names because 14 names repeat across variants). 0 name overlaps with another name in all runs. 7/8 runs have 0 name text outside its tile; 390x844 EN normal has the same single baseline box overhang (`GALAXY CRUISER`, extending into the 14 px column gap without touching the neighbour) before and after. No regression.
- **Campaign level names:** 100/100 visible names per run, 0 clipped / 0 outside / 0 overlaps, before and after identical; heights 104 for the other 97 tiles.
- **Home Tab order:** identical before and after in all 8 runs. Tab cycle has 20 stops (19 controls from `#btn-lang` through `#btn-settings` + BODY) and repeats; Continue (`#btn-home-continue`) remains visible when seeded with `camp:2`; Shift+Tab from the first stop goes to BODY as before. Tab order: `btn-lang > btn-sound > btn-install-add > btn-install-later > btn-home-play > btn-home-continue > btn-start > btn-campaign > btn-quick > btn-duel > btn-daily > btn-season > btn-levels > btn-shop > btn-collection > btn-badges > btn-board > btn-achievements > btn-settings > BODY`.
- **Duel focus / Tab wrap:** heading focus on open in all 12 combos; Tab and Shift+Tab cycles identical before and after (see D1 above).
- **Reduce Motion crate reveal:** system-reduce and Calm Play runs (EN/ZH × 390/1024) reveal in 1369–1394 ms (matches sign-off ~1.4 s), with 0 running animations at 600 ms and at end, done button visible, stage `complete`. Default runs reveal in 8282 ms (390 EN) and 8294 ms (1024 ZH) with 4 animations at 600 ms and end.

## Not checked

- Real screen-reader output (VoiceOver / NVDA) was not run; labels and ARIA were measured from the live DOM.
- Online quick-match dialog was not exercised; the Playwright API routes were stubbed as offline for the seeded QA.
- Browser proof used Vite dev servers with `?debug` seed hooks (base `ced7a1e` vs this branch), not the production bundle; the help-page check used the production `dist`.

---

## 2026-12-22 — Merge-round fixes (branch `fix/signoff-d2-1.0.1`)

Branch: `fix/signoff-d2-1.0.1`, cut from `origin/feature/release-merge` (`6d6243051294a93cead4d3de076b51c95146f71f`, which includes `b47cc21`).
This round fixes the two findings from the merge check of `b47cc21` and republishes the branches.

- **Fix 1 (F1 at 343x740):** `@media (max-width: 360px)` grows `.screen--levels .level-tile.has-next-star` to **160 px** so the EN/ZH hint fits in 3 lines at the same font size. 390 stays 136 px, 1024 stays 152 px, the other 97 tiles stay 104 px.
- **Fix 2 (live duel geometry):** the result height moved to a new variable `--duel-result-action-h` (64 base, 104 portrait, 160 at ≤360 px normal, 176 Large) and a new rule `.screen--duel.is-result > .duel-playfield` / `.screen--duel.is-result > .duel-actionbar`. `--duel-action-h` is back to its base values (64 landscape, 96 portrait). `src/ui/duel.ts` adds `is-result` to the screen only in setter/win/loss/draw result views and removes it in `resetTransient`.
- **Fix 3 (push):** `origin/fix/signoff-d-1.0.1` moved from `6495673` to `b47cc21` with an explicit ref push; `fix/signoff-d2-1.0.1` is pushed from this branch head and its remote ref is reported below.

**Proof method.** Playwright Chromium against three Vite dev servers with `?debug`: before = `6d6243` tree (same tree as `b47cc21`, worktree `.worktrees/signoff-d-1.0.1`), after = this branch, and baseline `ced7a1e` for live-duel geometry. All 12 combinations: 390x844, 343x740, 1024x768 × EN/ZH × normal (`m`)/Large (`l`). `m` = `--text-scale: 1`, `l` = 1.15. API routes were stubbed offline. Screenshots: 96 JPEGs in `docs/a11y-fix-1.0.1-d2-round2/{before,after}/<combo>/<screen>.jpg` (4 screens: `levels-hint`, `live-duel`, `duel-setter-result`, `duel-win-result`).

### Fix 1 — F1 next-star hint at 343x740

Tiles 39/40/41 behave the same; numbers below are tile 39, with 40 and 41 identical.

| Combo at 343x740 | Before: tile height / hint lines / last-line margin | After: tile height / hint lines / last-line margin | Font before → after | Fully visible (after) |
|---|---|---|---|---|
| EN normal | 136 / 3 / **−1.00 px (outside)** | 160 / 3 / **+23.00 px** | 13 → 13 px | yes (3/3 tiles) |
| EN Large | 136 / 3 / **−10.59 px (outside)** | 160 / 3 / **+13.41 px** | 14.95 → 14.95 px | yes (3/3 tiles) |
| ZH normal | 136 / 2 / +15.25 px | 160 / 2 / +39.25 px | 13 → 13 px | yes (3/3 tiles) |
| ZH Large | 136 / 3 / **−10.59 px (outside)** | 160 / 3 / **+13.41 px** | 14.95 → 14.95 px | yes (3/3 tiles) |

- Tile heights at 390x844 stay **136 px** (3 tiles) with margins 15.25 px normal / 8.09 px Large; at 1024x768 **152 px** with margins 14.61 px normal / 7.89 px Large. All 24 hint instances × 12 runs fully visible.
- The other **97 tiles are 104 px** in every run (height histogram `{104: 97, 136: 3}` at 390, `{104: 97, 160: 3}` at 343, `{104: 97, 152: 3}` at 1024).
- 0 overlaps between tiles 36–44 in all 12 runs. The Campaign list scrolls internally (`overflow-y: auto`; client/scroll heights: 390 604–631/7484, 343 500–527/7556, 1024 517–530/4280; `canScroll = true`); the page does not scroll (`scrollHeight == clientHeight`). No font size, grid column or hint copy change.

### Fix 2 — Live duel geometry restored; result bars kept

Live duel `.duel-playfield` height / `.duel-actionbar` height (CSS px):

| Combo | Before `6d6243` (regression) | Baseline `ced7a1e` | After | `--duel-action-h` after | `--duel-result-action-h` after |
|---|---|---|---|---|---|
| 390x844 EN/ZH normal | 644 / 104 | 652 / 96 | **652 / 96** | 96px | 104px |
| 390x844 EN/ZH Large | 572 / 176 | 652 / 96 | **652 / 96** | 96px | 176px |
| 343x740 EN/ZH normal | 484 / 160 | 548 / 96 | **548 / 96** | 96px | 160px |
| 343x740 EN/ZH Large | 468 / 176 | 548 / 96 | **548 / 96** | 96px | 176px |
| 1024x768 EN/ZH normal & Large | 640 / 64 | 640 / 64 | **640 / 64** | 64px | 64px |

All 12 runs match `ced7a1e` exactly on both the playfield and the action bar; the result variable does not affect the live `.screen--duel.show` (no `is-result` class in the live run).

Result bars after (same as `b47cc21`, all 12 runs, 0 button overlaps, 0 clipped button px):

| Combo | Setter bar client/scroll | Win bar client/scroll | Buttons visible/total px | Panel client/scroll | Page client/scroll |
|---|---|---|---|---|---|
| 390 normal EN/ZH | 103/103 | 103/103 | 46/46, 44/44, 44/44 | EN: setter 235/235, win 129/129; ZH: setter 220/220, win 132/132 | 844/844 |
| 390 Large EN/ZH | **175/175** | **175/175** | **48/48, 48/48, 48/48** | EN: setter 302/302, win 139/139; ZH: setter 237/237, win 143/143 | 844/844 |
| 343 normal EN/ZH | 159/159 | 159/159 | 46/46, 44/44, 44/44 | EN: setter 276/276, win 129/129; ZH: setter 236/236, win 132/132 | 740/740 |
| 343 Large EN/ZH | **175/175** | **175/175** | **48/48, 48/48, 48/48** | EN: setter 302/302, win 139/139; ZH: setter 308/308, win 143/143 | 740/740 |
| 1024 normal EN/ZH | 63/63 | 63/63 | 46/46, 44/44, 44/44 | EN: setter 229/229, win 155/155; ZH: setter 235/235, win 158/158 | 768/768 |
| 1024 Large EN/ZH | 63/63 | 63/63 | 48/48, 48/48, 48/48 | EN: setter 294/294, win 169/169; ZH: setter 254/254, win 172/172 | 768/768 |

(Each panel `scrollHeight == clientHeight` in every run; values are panel client/scroll height.) Focus opens on the panel heading (`isHeading = true`; setter `duel-setter-title`, win heading) and Tab/Shift+Tab cycles are identical before/after in all 12 runs: setter `btn-duel-copy-link > btn-duel-ipad > btn-duel-newfield > btn-duel-menu > …`, reverse `btn-duel-menu > btn-duel-newfield > btn-duel-ipad > btn-duel-copy-link`; win `btn-duel-sendback > btn-duel-copy-result-win > btn-duel-play-solo > btn-duel-menu > …`, reverse `btn-duel-menu > btn-duel-play-solo > btn-duel-copy-result-win > btn-duel-sendback`.

### No-regression checks (before/after, all 12 runs)

- **D2 sliders:** both `#set-vol-sfx` and `#set-vol-music` sampled unfilled track is `#7A72A3` (`rgb 122,114,163`) in all 24 samples, `appearance: none`, `--fill: 70%`; measured contrast on the sampled row background is **4.29:1–4.40:1** (minimum 4.294, maximum 4.400), identical before/after. `rg -n "settings-slider" src` returns no match.
- **D3 ZH practice labels:** levels 15/30/45/60/75 visible `练习`; ZH aria-labels `练习 — 脉冲守卫`, `练习 — 双子潮汐`, `练习 — 锁定核心`, `练习 — 回声核心`, `练习 — 反弹核心`; EN labels unchanged (`PRACTICE — PULSE WARDEN` …) in all 12 runs.
- **Collection:** 410 tiles / 410 names in every run; names and order identical before/after in all 12 runs; 0 name overlaps; 0 names outside the tile; the single `GALAXY CRUISER` width clip seen at 390 EN normal and 343 EN normal is identical before/after.
- **Home Tab order:** identical before/after in all 12 runs; 17-stop visible-control cycle repeats: `btn-lang > btn-sound > btn-home-play > btn-start > btn-campaign > btn-quick > btn-duel > btn-daily > btn-season > btn-levels > btn-shop > btn-collection > btn-badges > btn-board > btn-achievements > btn-settings > BODY`. (Continue and the install banner were not shown in this offline seeded context, same as before.)
- **Duel focus / Tab wrap:** identical sequences and heading focus in all 12 runs (detail above).
- **Reduce Motion crate reveal:** complete stage + Done visible + no pending reveal: after 390 EN **1371.7 ms**, 390 ZH **1386.7 ms**, 1024 EN **1385.9 ms**, 1024 ZH **1378.4 ms** (before 1370.8–1384.7 ms; nominal `reduceSingleMs = 1350 ms`).

### Gates on `fix/signoff-d2-1.0.1` head

| Gate | Result |
|---|---|
| `npx tsc --noEmit` | pass (exit 0) |
| Full Vitest (`NODE_OPTIONS=--max-old-space-size=4096 --maxWorkers=4 --testTimeout=15000`) | pass: 113 files / 1289 tests |
| `npm run build` | pass (174 modules, production build) |
| `npm run release:check` | exit 1 with only the 6 legal placeholders: `{{CONTACT_EMAIL}}` and `{{GOVERNING_LAW}}` in `dist/privacy.html`, `dist/support.html`, `dist/terms.html`; no other match |
| `npm run boss4:check` | pass: BOSS 04 ECHO CORE check passed |
| Help pages | 26 EN + 26 ZH present; 104 Playwright loads of the production `dist` (each page at 390x844 and 1024x768): all HTTP 200, EN `lang="en"`, ZH `lang="zh-Hans"`, non-empty title/H1, 0 horizontal overflow, 0 page/console errors |

### Not checked this round

- Real screen-reader output, the online quick-match dialog (API stubbed offline), and production-bundle browser proof of the app screens (browser proof used Vite dev `?debug`; help pages used production `dist`).
- The 17-stop Home Tab order was measured with the visible controls in the offline seed; Continue/install-banner-specific stops were not shown in that seed.
