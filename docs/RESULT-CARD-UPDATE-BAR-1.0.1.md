# Result-card update bar — 1.0.1

Date: 2026-12-21
Base: `origin/feature/release-merge` at `2e2b5d9934071537e140d0f0b012ebf376a70608` (`2e2b5d9`)
Branch: `fix/result-card-update-bar`
Scope: local browser checks only. No merge, no deploy, no production change.

## Decision

**Worth fixing for 1.0.1.** Use a small change that shows the existing update line where the player already is on a result card.

On the result card the line is released (`hidden = false`), but it sits inside `#screen-menu`, which is hidden and inert. The player must return Home to see it. At 390 × 844 and 1024 × 768, in English and Chinese, the result card leaves about 192–227 px of free space below it. A static bottom line fits there without moving the card, adding motion, or changing any words.

I did not use a separate “go Home” line on the card: it would add text to the card or change its layout, and the existing bar already gives the player one tap.

## What changed

- `src/pwa/updatePrompt.ts`: adds `isCardResultScreen(state)` for the three card results (`gameover`, `clear`, `fail`). The visibility and hold rules are unchanged.
- `src/ui/ui.ts`: while a card result is shown, `#sw-update` is moved to `#app`; on all other states it stays in the Home menu. The click listener and element id are unchanged.
- `src/pwa.css`: `#app > .menu-update` is a static bottom line above the overlay (`z-index: 37`, safe-area bottom, 760 px max width, no animation or transition). Existing 14 px colour and type are unchanged.
- `tests/update-prompt.test.ts` and `tests/pwa-update-safety.test.ts`: cover the card-result helper, the static overlay rule, and moving the line out on a result card and back on Home.

No result-card markup or layout CSS changed. No copy changed. Duel result states keep the old placement.

## Evidence

Local Playwright Chromium, 390 × 844 and 1024 × 768, EN and ZH. Each page ran the real release build (`VITE_DEV_TOOLS=0`) from a returning save, with a real waiting service worker:

- Before build: `36c2f68d847c2257` (V2 staging `7ce68bf4a118a531`)
- After build: `9b566aa068950815` (V2 staging `ce5be52f254f8e9a`)

The run reached the game over card by playing Infinite normally. The bar was released on that card after the name/score holds cleared. Raw data: `result-card-update-bar-1.0.1/before-results.json`, `result-card-update-bar-1.0.1/after-results.json`. All pages had 0 page errors.

### Layout readings

| Viewport | Lang | Before: bar on result card | After: bar on result card | Result card bottom / free space below (after) |
| --- | --- | --- | --- | --- |
| 390 × 844 | EN | hidden = false, visible = false (parent Home hidden/inert) | visible = true, rect 370 × 22 at y 811, tap hit test lands on bar | bottom 628, 216 px free |
| 390 × 844 | ZH | hidden = false, visible = false | visible = true, rect 370 × 22 at y 811, tap hit test lands on bar | bottom 617, 227 px free |
| 1024 × 768 | EN | hidden = false, visible = false | visible = true, rect 760 × 22 at y 735, tap hit test lands on bar | bottom 565, 203 px free |
| 1024 × 768 | ZH | hidden = false, visible = false | visible = true, rect 760 × 22 at y 735, tap hit test lands on bar | bottom 565, 203 px free |

Before the fix the bar was in the Home screen and the result card was the only visible screen (`screen-over`). After the fix the bar is a direct child of `#app`, outside the card and result screen; the card itself was not changed. Free space below the card in the before runs was 192–217 px.

### Home and result layout at both sizes

- **390 × 844:** Home has no menu scroll; the bar is visible at the bottom of the Home menu before and after (EN y 758–780, ZH y 734–755).
- **1024 × 768:** Home is taller than the viewport (`scrollHeight` 885 vs `clientHeight` 736 in EN; 852 vs 736 in ZH). At scroll top the Home bar is below the fold, and scrolling down brings it into view. This was already true before the fix and is unchanged; the fix deliberately leaves Home layout alone.
- **Result card:** compact card with 203–227 px free below it at both sizes, in both languages. The fixed bar sits at the bottom of the viewport, clear of the card and its buttons.

### Behaviour

- **During an Infinite run:** bar was hidden and back inside the Home menu in 4/4 cases (`barVisible = false`).
- **On the result card:** bar became visible in 4/4 cases; tapping it reloaded the page once (load counter 1 → 2) into V2 (`Build ce5be52f254f8e9a` / `版本 ce5be52f254f8e9a`) and returned to Home with the bar hidden in 4/4 cases. No second reload.
- **Clear and fail cards:** not captured in the release build because it has no debug hook to reach those cards quickly. They use the same result overlay and run-end card rules and are covered by the state helper and placement tests.

### Before and after screenshots

Before — bar is not visible on the result card:

![Before EN 390: game over card, no update bar](result-card-update-bar-1.0.1/before-result-en-390.png)

![Before ZH 390: game over card, no update bar](result-card-update-bar-1.0.1/before-result-zh-390.png)

![Before EN 1024: game over card, no update bar](result-card-update-bar-1.0.1/before-result-en-1024.png)

![Before ZH 1024: game over card, no update bar](result-card-update-bar-1.0.1/before-result-zh-1024.png)

After — bar sits at the bottom, card unchanged:

![After EN 390: game over card with update bar at the bottom](result-card-update-bar-1.0.1/after-result-en-390.png)

![After ZH 390: game over card with update bar at the bottom](result-card-update-bar-1.0.1/after-result-zh-390.png)

![After EN 1024: game over card with update bar at the bottom](result-card-update-bar-1.0.1/after-result-en-1024.png)

![After ZH 1024: game over card with update bar at the bottom](result-card-update-bar-1.0.1/after-result-zh-1024.png)

Home before and after (layout unchanged):

![Before EN 390: Home with the existing update bar](result-card-update-bar-1.0.1/before-home-en-390.png)

![After EN 390: Home with the existing update bar](result-card-update-bar-1.0.1/after-home-en-390.png)

![Before EN 1024: Home at scroll top, update bar below the fold](result-card-update-bar-1.0.1/before-home-en-1024.png)

![After EN 1024: Home at scroll top, update bar below the fold](result-card-update-bar-1.0.1/after-home-en-1024.png)

![Before EN 1024: Home scrolled down, update bar visible](result-card-update-bar-1.0.1/before-home-bottom-en-1024.png)

![After EN 1024: Home scrolled down, update bar visible](result-card-update-bar-1.0.1/after-home-bottom-en-1024.png)

After tapping the bar on the result card — one reload lands on V2 Home:

![After tapping the result-card bar: Home on V2 with the bar hidden](result-card-update-bar-1.0.1/after-result-after-tap-en-390.png)

The ZH and after-tap screenshots for the other runs are in `docs/result-card-update-bar-1.0.1/`.

## Limits

- Clear/fail cards and large-text sizes were not captured in the browser. The CSS change does not target the card, and the existing text-scale test suite passes.
- The local browser reports 0 safe-area inset; the rule uses the existing `--safe-bottom` variable but was not checked on a physical phone.

## Gates

Commands on `fix/result-card-update-bar` at the commit tip:

```bash
NODE_OPTIONS=--max-old-space-size=4096 npx vitest run --maxWorkers=4 --testTimeout=15000
npm run build
npm run release:check
```

- **Vitest: PASS** — 113 files, 1287 tests passed, 0 failed.
- **`npm run build`: PASS** — exit 0, release build succeeded.
- **`npm run release:check`: FAIL with exactly the 6 expected legal placeholders** — `{{CONTACT_EMAIL}}` and `{{GOVERNING_LAW}}` in `privacy.html`, `support.html`, and `terms.html`; no other forbidden strings. Log: `result-card-update-bar-1.0.1/gates.txt`.
- No merge to `main` or any other branch, no deploy, production untouched. `fix/offline-shell` and `test/rollback-hotfix` remain unmerged.
