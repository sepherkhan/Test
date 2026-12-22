# Campaign 343 px text fix (1.0.1)

Date: 2026-12-22

- **Branch:** `fix/campaign-343-fix`
- **Base:** `origin/feature/release-merge` `1bc6478d9a9b8b563c7ed483a82a86460c6c2936` (sign-off #5 head, `docs/QA-SIGNOFF-1.0.1-E.md`)
- **Fix commit:** `17cbc346d427f30e8d16601d8cada725583b1c37` (`fix(campaign): fit 343 px best score and Boss Chain label`)
- No merge, no deploy, `main` untouched.

Sign-off #5 found two pre-existing Campaign text truncations that only show at **343x740 English**:

- **E1:** every Campaign tile best score showed `Best 12,…` instead of `Best 12,000` at 343 EN Large.
- **E2:** the Boss Chain sub-label showed `CHAIN PRACTICE · NO REW…` at 343 EN normal and Large.

## What changed

CSS and copy only. No gameplay, no 390/1024 layout, no D1 duel bar values, no D2 slider track colour, no Collection name wrapping, no Reduce Motion or Calm play changes.

### E1 — Campaign tile best score (`src/style.css` only)

1. `@media (max-width: 360px) { .screen--levels .level-tile__best { white-space: normal; overflow-wrap: break-word; text-overflow: clip; } }`
   - The score wraps at the space (`Best` / `12,000`) instead of clipping with an ellipsis. Font stays 10 px normal / 11.5 px Large. Tile size, grid, gap and fonts are unchanged.
2. Inside the existing `@media (max-width: 360px)` block, at Large text only:
   `html[data-text-size='l'] .screen--levels .level-tile.has-next-star { height: 176px; min-height: 176px; max-height: 176px; }`
   - The 3 next-star tiles (39–41) at 343 Large were 160 px; the wrapped best score adds one 13.22 px line and would clip the 3-line hint. They are now 176 px at 343 Large only. 343 normal stays 160 px; 390 stays 136 px; 1024 stays 152 px.

### E2 — Boss Chain sub-label (copy only)

English `chain.intro` changed from `CHAIN PRACTICE · NO REWARDS` to **`PRACTICE · NO REWARDS`** in:

- `src/game/strings.ts` (`chain.intro`, EN only; ZH stays `连战练习 · 无奖励`)
- `index.html` defaults for `#chain-entry-intro`, `#chain-countdown-note`, `#chain-result-eyebrow`
- `tests/boss-chain-practice.test.ts` and `tests/browser/boss-chain-practice.mjs` expected text

Same wording is used everywhere the label appears: Campaign Boss Chain card, boss chain countdown card, boss chain result card. No help page names it (checked repository text).

## Measurements

Browser: Playwright headless Chromium, release build (`VITE_DEV_TOOLS=0`), static server over `dist/`, seeded `localStorage` (100 levels cleared, 3 stars, best 12,000; EN/ZH; normal/Large). Viewports 343x740, 390x844, 1024x1366. Full 12-combo runs: 100 tiles each = 1,200 tile measurements per phase. Raw summaries: [before-summary.json](campaign-343-fix/before-summary.json), [after-summary.json](campaign-343-fix/after-summary.json), [seven-digit-summary.json](campaign-343-fix/seven-digit-summary.json).

### E1 — best score

| Combo | Before | After |
| --- | --- | --- |
| 343x740 EN normal | 0/100 clipped; `Best 12,000` 68 px in 68 px box, 1 line | 0/100 clipped; 0 wrapped; unchanged (68 px, 1 line, bottom gap 19.5 px) |
| 343x740 EN Large | **100/100 clipped**; scrollWidth 79 vs clientWidth 73 (**6 px short**); font 11.5 px | **0/100 clipped, 0 tile issues**; 100/100 wrapped to 2 lines: `Best` 30 px / `12,000` 45 px; box 73 px; scrollWidth = clientWidth = 73; tile 1 bottom gap 4.563 px; tile scrollHeight = clientHeight = 100/100 |
| 343x740 EN Large next-star tiles 39–41 | tile 160 px; 3-line hint, bottom gap 10.719 px; best clipped 6 px | tile 176 px; best 2 lines + 3-line hint; bottom gap 13.5 px; tile scrollHeight = clientHeight = 172/172; 0 overlaps |
| 343x740 ZH normal / Large | 0/100 clipped (62 / 71 px, 1 line) | 0/100 clipped; 0 wrapped; 1 line; gap 19.5 / 17.782 px |
| 390x844 and 1024x1366 (EN/ZH, normal/Large) | 0/100 clipped | 0/100 clipped; **0 differences in all 100 tile geometries** before vs after in all 8 combos |

No best label overlaps the number, tile name, pegs or next-star hint in any combo (0 overlaps in all 12 runs).

#### 7-digit scores at 343x740 (the game's save cap is `MAX_CAMPAIGN_SCORE = 1,000,000,000`)

Tested `Best 1,234,567` and `Best 9,999,999` at 343 EN/ZH normal/Large:

- 100/100 tiles wrapped to 2 lines (`Best` / `1,234,567`), **0 clipped, 0 tile issues, 0 overflow**.
- Line widths: 26 px / 57 px at normal, 30 px / 66 px at Large (box 73 px). Bottom gap 8 px normal, 4.563 px Large. Next-star tiles: 0 tile issues (height 176 px at Large).

**Limit to note:** the 10-digit sanitize cap `1,000,000,000` is not reachable in Campaign play, but a seeded save with that value wraps to 3 lines and overflows the regular 104 px tile bottom by 3.5 px at 343 normal and 8.656 px at 343 Large. 7-digit scores are fully covered; tell the owner if 8+ digits must also be supported.

### E2 — Boss Chain sub-label

Element `#chain-entry-intro` at 343x740: available width 161 px; entry card stays 311x72 px at 343, 358x72 at 390, 956x80 at 1024 (same before/after).

| Combo | Before | After |
| --- | --- | --- |
| 343x740 EN normal | `CHAIN PRACTICE · NO REWARDS`: 179 vs 161 px (**18 px short**), ellipsis | `PRACTICE · NO REWARDS`: text width **139.344 px** in 161 px (21.656 px spare), 1 line, 0 clipped, scrollWidth 161 = clientWidth 161 |
| 343x740 EN Large | `CHAIN PRACTICE · NO REWARDS`: 197 vs 161 px (**36 px short**), ellipsis | `PRACTICE · NO REWARDS`: text width **155.047 px** in 161 px (5.953 px spare), 1 line, 0 clipped, scrollWidth 161 = clientWidth 161 |
| 343x740 ZH normal / Large | `连战练习 · 无奖励` 161/161, fits (text width 77.406 / 86.219 px) | unchanged text and geometry; fits |
| 390x844 EN normal/Large | fits (208 px box) | fits (text width 139.344 / 155.047 px); entry and intro boxes identical |
| 1024x1366 EN normal/Large | fits (742 px box) | fits; entry and intro boxes identical |

- Entry, countdown note and result eyebrow all show the same new English text (`sameTextEverywhere: true` in all 12 runs); ZH text is unchanged.
- Intro stays inside the entry card and does not overlap the START button (0 overlap in all 12 runs); no clipped elements in the entry after the fix.
- Affected tests updated to the new EN string; ZH assertions unchanged.

## Screenshots

`docs/campaign-343-fix/before/` and `docs/campaign-343-fix/after/` hold **60 PNGs each** (120 total):

- 12 combos: 343x740 / 390x844 / 1024x1366 × EN / ZH × normal / Large
- 5 shots per combo: `levels-top`, `tile1` (best score), `tile39` (next-star tile), `levels-bottom` (Boss Chain card in context), `bosschain` (Boss Chain card element)

Key evidence:

- E1: [before tile 1 343 EN Large](campaign-343-fix/before/343x740-en-l-before-tile1.png) / [after tile 1 343 EN Large](campaign-343-fix/after/343x740-en-l-after-tile1.png)
- E1 next-star tile: [after tile 39 343 EN Large](campaign-343-fix/after/343x740-en-l-after-tile39.png)
- E2: [before Boss Chain 343 EN Large](campaign-343-fix/before/343x740-en-l-before-bosschain.png) / [after Boss Chain 343 EN Large](campaign-343-fix/after/343x740-en-l-after-bosschain.png)

## Gates (on `17cbc34`, 2026-12-22)

- `npx tsc --noEmit` — exit 0
- `NODE_OPTIONS=--max-old-space-size=4096 npx vitest run --maxWorkers=4 --testTimeout=15000` — exit 0; **113 test files, 1289 tests passed** (96.24 s)
- `npm run build` — exit 0 (built in 2.83 s)

Not run for this job (not requested): `npm run release:check`, `npm run boss4:check`, help-page load checks, browser `tests/browser/boss-chain-practice.mjs` (its expected EN string was updated; no debug hooks exist in the release `dist` used here).

## Not checked / notes

- 343x740 was the failing size; 390x844 and 1024x1366 were checked for no layout change and fit.
- The `START CHAIN` button text has `overflow: visible` and its scrollWidth is 119 vs 112 at 343 EN Large (pre-existing, not E1/E2; text is fully visible in the card and not clipped by any ancestor). Left unchanged.
- 10-digit max save-cap scores at 343 (see E1 limit above).
- Only `docs/campaign-343-fix/` evidence and the doc were added; no deploy, no merge.
