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

## Follow-up: clear/fail cards, large text and safe areas (2026-12-21)

Base: `origin/feature/release-merge` at `167df22` (includes the bar fix `09d8cd0`).
Branch: `fix/result-card-update-bar-limits`.
Result: **a fix branch was needed.** At Large text the bar was 24 px tall, below the 44 px minimum tap target. No overlap or clip was found at Large text. No merge, no deploy; `main` untouched; `fix/offline-shell` not merged.

### Build and method

- Site build: the default `npm run build` in this base has DEV tools OFF. For these checks the same build was made with `VITE_DEV_TOOLS=1 npm run build` (`<meta name="neon-build-dev-tools" content="on">`) so the hidden DEV panel is available in the site build. The gates below still use the default `npm run build`.
- Active fixed build: service-worker version `f6597bc84348e90f` (`Build f6597bc84348e90f` / `版本 f6597bc84348e90f`); waiting update staged as `f6597bc84348e910`. Before-fix baseline: active `9b566aa068950815`, waiting `ce5be52f254f8e9a`.
- Each page started from a returning save with a real waiting service worker before the checks.
- Hidden DEV panel path: Settings → 7 taps on the version row → type `UNLOCKALL` → Apply. Result in all 16 runs: `UNLOCKALL applied. All 100 levels unlocked.`
- Clear card: Campaign → Level 1 → Play, auto-steered to the normal 0:31 clear card (3/3 stars). Fail card: Campaign → Level 100 → Play, orb stayed still, hit a hazard at 0:01 (0/3 stars) → fail card. The pause quit path returns to Levels, so the fail card is the quit/lose result card tested.

### 1. Clear and fail cards at 390 × 844 (normal text)

All 4 runs: bar visible, parent `#app`, 44 px tall, text fully inside, 3/3 hit points (`elementFromPoint` at 5 px, center, height − 5 px) resolve inside `#sw-update`, no overlap with the card, no clip, inside the viewport, 0 page errors. EN text: “Update ready. Tap to restart.”; ZH text: “更新已就绪，点击重启。”

| Card | Lang | Bar w × h @ top–bottom | Card bottom | Gap below card | Hit test top / mid / bottom | Overlap / clip |
| --- | --- | --- | --- | --- | --- | --- |
| Clear | EN | 370 × 44 @ 788–832 | 663 | 125 px | bar / bar / bar | none / none |
| Clear | ZH | 370 × 44 @ 788–832 | 663 | 125 px | bar / bar / bar | none / none |
| Fail | EN | 370 × 44 @ 788–832 | 691 | 97 px | bar / bar / bar | none / none |
| Fail | ZH | 370 × 44 @ 788–832 | 691 | 97 px | bar / bar / bar | none / none |

Screenshots — clear and fail cards, 390 × 844, EN and ZH:

![EN 390 clear card with update bar](result-card-update-bar-1.0.1/clear-en-390.png)

![ZH 390 clear card with update bar](result-card-update-bar-1.0.1/clear-zh-390.png)

![EN 390 fail card with update bar](result-card-update-bar-1.0.1/fail-en-390.png)

![ZH 390 fail card with update bar](result-card-update-bar-1.0.1/fail-zh-390.png)

### 2. Largest text size — 390 × 844 and 1024 × 768

The largest text size the game offers is **Large**: `html[data-text-size='l']` sets `--text-scale: 1.15` (Small 0.92 / Medium 1 / Large 1.15). The game does **not** follow iOS Accessibility larger text: it uses px/rem font sizes with `-webkit-text-size-adjust: 100%` and has no Dynamic Type (`-apple-system-body` etc.) text styles, so only the in-game Text size setting applies.

Before the fix, at Large the bar was **24 px tall (24.1 measured)** on clear/fail at 390 × 844 and clear at 1024 × 768. It did not overlap or clip (gaps 101–143 px) and hit tests landed on the bar, but it failed the 44 px minimum tap target. That is the fix on this branch:

- `src/pwa.css`: `.menu-update` gets `min-height: 44px`. Global `box-sizing: border-box` and flex centering keep the line centered. It applies on result cards and Home. No card CSS or markup changed.
- `tests/update-prompt.test.ts`: asserts `min-height: 44px` in the bar rule.

After the fix, all 12 Large-text runs pass: bar 44 px tall, text inside, no clip, no overlap, inside viewport, 3/3 hits on bar, 0 page errors.

| Card | Viewport | Lang | Scale | Bar w × h @ top–bottom | Card bottom / gap | Hit test | Overlap / clip |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Clear | 390 × 844 | EN | 1.15 | 370 × 44 @ 788–832 | 665 / 123 px | 3/3 bar | none / none |
| Clear | 390 × 844 | ZH | 1.15 | 370 × 44 @ 788–832 | 665 / 123 px | 3/3 bar | none / none |
| Clear | 1024 × 768 | EN | 1.15 | 760 × 44 @ 712–756 | 631 / 81 px | 3/3 bar | none / none |
| Clear | 1024 × 768 | ZH | 1.15 | 760 × 44 @ 712–756 | 631 / 81 px | 3/3 bar | none / none |
| Fail | 390 × 844 | EN | 1.15 | 370 × 44 @ 788–832 | 693 / 95 px | 3/3 bar | none / none |
| Fail | 390 × 844 | ZH | 1.15 | 370 × 44 @ 788–832 | 693 / 95 px | 3/3 bar | none / none |
| Fail | 1024 × 768 | EN | 1.15 | 760 × 44 @ 712–756 | 688 / 24 px | 3/3 bar | none / none |
| Fail | 1024 × 768 | ZH | 1.15 | 760 × 44 @ 712–756 | 688 / 24 px | 3/3 bar | none / none |
| Game over | 390 × 844 | EN | 1.15 | 370 × 44 @ 788–832 | 598 / 190 px | 3/3 bar | none / none |
| Game over | 390 × 844 | ZH | 1.15 | 370 × 44 @ 788–832 | 598 / 190 px | 3/3 bar | none / none |
| Game over | 1024 × 768 | EN | 1.15 | 760 × 44 @ 712–756 | 550 / 162 px | 3/3 bar | none / none |
| Game over | 1024 × 768 | ZH | 1.15 | 760 × 44 @ 712–756 | 550 / 162 px | 3/3 bar | none / none |

The tightest clear space is the fail card at 1024 × 768 with Large text: 24 px between the card bottom and the bar. There is no overlap, the bar text is fully inside, the bar is 44 px tall and all hit points land on it.

Representative Large-text screenshots (all 12 are saved as `large-*.png` in `docs/result-card-update-bar-1.0.1/`):

![Large text EN 390 clear card with update bar](result-card-update-bar-1.0.1/large-clear-en-390.png)

![Large text ZH 390 fail card with update bar](result-card-update-bar-1.0.1/large-fail-zh-390.png)

![Large text EN 1024 fail card with update bar, 24 px gap](result-card-update-bar-1.0.1/large-fail-en-1024.png)

![Large text ZH 1024 clear card with update bar](result-card-update-bar-1.0.1/large-clear-zh-1024.png)

Home check with the 44 px tap box and a waiting update: at 390 × 844 the menu still does not scroll (EN scrollHeight = clientHeight = 738; ZH 689 = 689); the bar is 370 × 44, fully inside `.menu`, visible and the hit test lands on it. At 1024 × 768 Home already scrolled before this change; the bar sits in menu flow below the fold at scroll top and scrolls into view as before.

### 3. Safe areas

- **Result cards:** `#app > .menu-update` is `position: absolute; bottom: calc(var(--safe-bottom) + 12px)` with `width: min(calc(100% - var(--safe-left) - var(--safe-right) - 20px), 760px)` centered, `z-index: 37`. `--safe-top/right/bottom/left` are the existing tokens `env(safe-area-inset-*, 0px)` in `src/style.css`. A bottom home indicator therefore lifts the bar 12 px above the inset, and left/right notch insets shrink and shift it inward. The bar cannot sit under the home indicator or a side notch.
- **Home:** the bar is in normal flow at the bottom of `.menu`. `.screen` has `padding-bottom: calc(var(--safe-bottom) + var(--s4))` (`--s4: 16px`) and side padding using `--safe-left/right`, so the menu bottom clears the inset.
- **No new safe-area CSS values were added**; the bar uses only the existing `--safe-*` tokens.
- **Local browser:** headless Chromium reports `--safe-bottom/left/right: 0px`. To simulate a home indicator on the clear card (EN, 390 × 844), `--safe-bottom` was set to `34px` on `:root` (existing variable only): `bottom` computed to `46px` (34 + 12), bar rect y 754–798 (44 px tall), card bottom 646 (`.screen` padding shifted the card up 17 px), gap 108 px, 3/3 hit points on bar, no overlap, no clip, inside viewport. Screenshot: `safe-area-sim-en-390.png`. A physical iPhone notch/home indicator was not tested here.

![Simulated 34 px bottom safe area on EN 390 clear card](result-card-update-bar-1.0.1/safe-area-sim-en-390.png)

Raw data: `docs/result-card-update-bar-1.0.1/limits-after.json` (16 runs + safe-area simulation) and `limits-before.json` (pre-fix baseline).

### 4. Gates on `fix/result-card-update-bar-limits`

```bash
NODE_OPTIONS=--max-old-space-size=4096 npx vitest run --maxWorkers=4 --testTimeout=15000
npm run build
npm run release:check
```

- **Vitest: PASS** — exit 0, 113 files, 1287 tests passed, 0 failed.
- **`npm run build`: PASS** — exit 0, release build succeeded.
- **`npm run release:check`: expected FAIL** — exit 1 with exactly the 6 legal placeholders: `{{CONTACT_EMAIL}}` and `{{GOVERNING_LAW}}` in `privacy.html`, `support.html`, and `terms.html`; no other forbidden strings. Log: `result-card-update-bar-1.0.1/gates-limits.txt`.
- `release:check` runs `build:app` with DEV tools OFF and overwrites `dist/`; that does not affect the branch sources.

### Limits of this follow-up

- Checked in local headless Chromium only; no physical iPhone was used. Safe-area behavior was verified from the existing CSS values plus a CSS-variable override (`--safe-bottom: 34px`), not on real notch hardware.
- The game follows only its own Text size setting (largest Large, 1.15), not iOS Accessibility larger text.
- The hidden DEV panel was reached in a site build made with `VITE_DEV_TOOLS=1`; the default gate build has DEV tools OFF.
- No merge to `main` or any other branch, no deploy. `fix/offline-shell` was not merged.
