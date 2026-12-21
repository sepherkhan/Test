# NEON DODGE — player-claims release-candidate walk (2026-12-21)

Branch `qa/claims-walk` on `feature/release-merge` tip `86b20eb` (includes the merged
`qa/ipad-walk` CSS fixes `7250132` and the runbook merge). Nothing was merged to `main`
and nothing was deployed.

## Flash stop-check (Reduce Motion) — no flash found

**No flash, strobe or fast zoom was found in any Reduce Motion capture.** The crate
reveal (ordinary and forced Secret), level start and death all cut or fade without a
repeating bright frame. Details and numbers are under "Reduce Motion" below.

## Proven / Not proven

All claims were walked on the DEV-tools build (`VITE_DEV_TOOLS=1`, meta
`neon-build-dev-tools=on`) at 1024x768, 820x1180 and 390x844 with Chromium touch
emulation and mocked `/api/**` (except the offline test, which used the plain release
build and a real local server).

| # | Player claim | Result | Proof (same at all 3 sizes unless noted) |
| --- | --- | --- | --- |
| 1 | First-screen button label | **PROVEN** | Launch card button reads `Start`, 180x44, inside viewport (1024: x422 y442; 820: x320 y648; 390: x105 y480). `1024x768-claim-01-first-screen.png` |
| 2 | Campaign starts in two taps | **NOT PROVEN** | No 2-tap path exists. Fresh install: `Start` opens the 3-card calm tour, then `Next`, `Next`, `Start First Run` starts Level 1 = **4 taps**. Returning device (save): Home opens directly, `Play` = **1 tap**. Campaign card path: `CAMPAIGN` → level 1 tile → `PLAY` on intro = **3 taps**. `claim-01/02/03/04/06/07` |
| 3 | Crates screen and its odds panel | **PROVEN** | 41 crate tiles; crate sheet shows odds before open: `Common 49.9% / Uncommon 30% / Rare 15% / Epic 5.1%` in a 104 px panel (100 px at 390). Secret crate (`spaceship`) shows `Secret 0.1%`. `Crate odds` opens the full odds view. `claim-09/10/11/12`, `css-01/02/03` |
| 4 | 0% Secret and "No Secret skin in this crate" before opening | **PROVEN** | On `volcano` (no-Secret crate): crate sheet replaces the Secret row with `No Secret skin in this crate`; the full odds view shows `Secret 0% — —` and the same line. Balance unchanged (no open). `claim-10/11/12` |
| 5 | Collection | **PROVEN** | Button in the bottom bar; screen reads `Collected 410 of 410`, 410 cards rendered (search, crate, rarity, owned filters). `claim-08` |
| 6 | Report and Block on a leaderboard name | **PROVEN** | Row menu on `Adong` shows `Report` and `Block`; Block hides `Adong` (rows 6 → 5, blocked list `["adong"]`). Own row has no menu. Mock rows. `claim-13/14/15` |
| 7 | Duel room code and where it is typed | **PROVEN** | Create room shows `Room code` `GEP9` in 4 cells plus `Copy code`. Joining: `Room code` label over 4 boxes, hint `Enter 4-character code`, `Join with code` below. Tapping the boxes focuses the hidden input covering them; typing lowercase `gep9` shows `G E P 9` and enables Join. Mock room. `claim-16/17/18` |
| 8 | Settings with Calm Play and Reduce Motion | **NOT PROVEN** | Calm Play is in Settings (Calm play group: Calm play, Softer effects, No moving background, Steady field). **No Reduce Motion control or visible Reduce Motion text exists in Settings** at any size when the device setting is off (0 controls, 0 visible text nodes). With device Reduce Motion on, a note appears: `Reduce Motion is on. Fades are off.` No switch. `claim-19/20/21` |

## Offline test (the open BLOCKED row) — app opens and Campaign plays

Method: plain release build (`VITE_DEV_TOOLS=0`, meta `off`), served by a local static
server; Chromium loaded the launch screen once online (service worker confirmed), then
the server was **stopped** and the page reloaded. Run at 1024x768 and 390x844.

- **Online first load:** launch card `Start`, service worker controller ready at
  1461 ms (1024) / 1119 ms (390); cache `nd-shell-3e9a455159ef0a19` holds 69 URLs,
  3,013,125 bytes, including `/`, help index and support page.
- **Reload with server stopped:** app **opens** (reload 296 ms at 1024, 264 ms at 390)
  at the menu with no boot error; first-run guide and news card show.
- **Campaign plays offline:** Levels → Level 1 intro → `PLAY`; gameplay HUD starts
  (30 s timer, canvas), score/time advance (100 → 300, 30 → 28 s), score samples change,
  run ends at `fail`, local save changes.
- **What breaks:** only `/api/**` calls fail (3 failed requests, 3 console
  `ERR_CONNECTION_REFUSED`, 0 HTTP >= 400 responses):
  - `POST /api/runs/start` fails, but does not block the run.
  - `GET /api/scores?period=week&name=Player` fails → board shows
    `Can't load the board. Check your connection and try again. Retry`.
  - `POST /api/rooms/create` fails → Duel shows `Could not connect. Try again.`
  - No offline chip appears in this method because stopping the local server leaves
    `navigator.onLine=true`; the UI shows the connection-error message plus Retry instead.
  - Run score is kept locally but not posted to the server.
- **Result:** the offline row is supported for "app opens after one online load and
  Campaign plays"; leaderboard, Duel and score posting need the network. Evidence:
  `offline-1024x768.json`, `offline-390x844.json`, `screenshots/*-offline-*.png`.
  Service worker not changed.

## CSS fixes from `plans/ipad-walk-2026-12-21.md` (all 5 hold; phone not broken)

| Fix | 1024x768 | 820x1180 | 390x844 |
| --- | --- | --- | --- |
| Crate sheet + Crate odds button inside | Sheet 560x672 (y48..720), scroll `672/672`, button y668..712 inside and in viewport, odds panel 104 px | Sheet 560x672 (y254..926), scroll `672/672`, button y874..918 inside and in viewport | Sheet 390x440, scrollable `656/440`; button sits below the fold and is reachable after scroll (scrollTop 216, button y800..844, inside sheet/viewport); no horizontal scroll |
| Reveal actions width / centering | 480x166 at x272, centered (offset 0), buttons 236x50, Done 480x50 | 480x166 at x170, centered (offset 0) | 390x224 at x0, centered, four 390x50 buttons |
| HUD Pause / Sound no overlap | Pause x960..1008, Sound x904..952, overlap 0; tap at Sound centre hits Sound | Pause x756..804, Sound x700..748, overlap 0; tap at Sound centre hits Sound | **Pre-existing phone overlap:** Sound (330,8,48x48) sits under Pause (330,12,48x48, z-index 70); overlap 2112 px², tap at Sound centre hits Pause. See defect 3 |
| PRACTICE buttons | 5 buttons, all 128x44, inside tile cell | 5 buttons, all 128x44, inside tile cell | 5 buttons, all 112.7x44, inside tile cell |
| Install banner Add/Later | 76x44 both | 76x44 both | 76x44 both |

Phone layout at 390x844 was checked on menu, crate sheet, reveal, levels and HUD:
`scrollWidth == innerWidth` on every screen and 0 horizontal scroll. The crate sheet
scrolls to its Crate odds button; reveal actions fit; no clipping found beyond the HUD
Sound/Pause overlap above (that rule starts at `min-width: 700px`, so the tablet fixes did
not cause it).

## Reduce Motion

Device Reduce Motion emulated (`prefers-reduced-motion: reduce`), `#app` reported
`data-reduce-motion=true`, 0 running animations at Home. Walked at 1024x768 and 390x844.
Full-page frames plus a 60 fps in-page canvas sampler (64x48, luminance/bright/dark/red
fractions and frame-to-frame deltas).

| Event | 1024x768 | 390x844 | Finding |
| --- | --- | --- | --- |
| Crate reveal, ordinary (RARE, QUASAR JET) | 1.39 s, 13 frames; max mean delta 1.76, max bright 0.35%, red 0, reversals 0; card animation `none`, transition `0s`, opacity 1, transform none | 1.36 s, 15 frames; max mean delta 7.72 at the single cut where the action buttons appear (21.46 → 29.18, then flat); max bright 0.55%, reversals 0 | No flash/strobe/zoom; static card |
| Crate reveal, Secret (VOID STAR, "NEW SECRET SKIN!") | 1.38 s, 14 frames; max mean delta 1.71, max bright 0.31%, red 0, reversals 0; `is-secret`, animation `none`, transition `0s`, opacity 1, transform none, name animation `none` | 1.37 s, 15 frames; max mean delta 7.73 at the actions cut (23.23 → 30.96, flat after); max bright 0.44%, reversals 0 | No flash/strobe/zoom; static secret card |
| Level start (Home → Play, Level 1) | menu → playing at 68 ms; canvas 136 frames, max delta 0.83, max bright 0.03%, reversals 0; no countdown animation (`none`) | menu → playing at 51 ms; canvas 143 frames, max delta 1.04, max bright 0.07%, reversals 0 | No flash/strobe/zoom |
| Death (stand still, fail at ~8 s) | canvas 706 frames; window ±3 s/2 s around death 296 frames, max delta 1.32, max bright 0.55%, max red 0.52%, reversals 0, no delta ≥ 2.5; 24 post-fail frames identical, fail card animation `none` | canvas 615 frames; around death 297 frames, max delta 0.60, max bright 0.29%, max red 2.44%, reversals 0; 24 post-fail frames identical | No flash/strobe/zoom; fail card is static |

Evidence: `motion-1024x768.json`, `motion-390x844.json`,
`screenshots/*-reduce-reveal*-*.png`, `*-reduce-levelstart-*.png`, `*-reduce-death-*.png`.
(Secret pull was targeted by overriding `crypto.getRandomValues` for one open with seed
43; the roll landed on Secret as expected; no gameplay code changed.)

## Help pages (6 random: 3 EN + 3 ZH)

Route from the game: the in-game Help sheet (`#btn-help`) has 11 topic anchors/accordions
and **no link to the 42 static pages**. The in-game help link is Settings → `Support`
(`#link-support`, target `_blank`, href
`https://neon-dodge-2xp8rz.freebuff.site/support.html`). Its path was mapped to the local
candidate build (`/support.html`); that page links `help/index.html` ("Help and how-to
pages") and `help/zh/index.html` ("帮助与说明"). At the walk tip each index linked 19
topic pages (the EN list also repeats `../support.html` twice; `support-replies.html`
exists in both languages but is not linked from the help index — observed only). After
the walk fix (defect 4) both indexes link 20 topic pages.

Random picks (`crypto.randomInt`, without replacement, at run time):

- EN: `/help/collection.html`, `/help/daily-practice.html`, `/help/game-modes.html`
- ZH: `/help/zh/faq.html`, `/help/zh/one-minute.html`, `/help/zh/wont-load.html`

Result: **12/12 page loads pass** (6 pages × 390x844 and 1024x768): HTTP 200, correct
`lang`/title/H1, `scrollWidth == innerWidth`, 0 visible elements outside the viewport,
**no raw `{{...}}` or `CONTACT_EMAIL`/`GOVERNING_LAW` text** (visible text or HTML), 0
broken images, `.back` link visible and inside the viewport (target `/`, HTTP 200), 0
console errors, 0 failed requests, 0 HTTP >= 400. EN pages carry CJK only in the 简体中文
language link. Evidence: `help-random.json`, `screenshots/help-*.png` and
`screenshots/{390x844,1024x768}-help-*.png`.

## Defects and mismatches (not fixed)

1. **Reduce Motion claim does not match the app (NOT PROVEN).** Settings has no Reduce
   Motion control or row; it only shows the note `Reduce Motion is on. Fades are off.`
   when the device setting is on. Printed material says Settings lets you adjust Reduce
   Motion (`README.md` line 38, `store/listing.md` line 41), and
   `/help/calm-settings.html` says "Reduce Motion is the game's own switch. It is separate
   from the iOS setting." (ZH: "减少动态效果是游戏自己的开关。和 iOS 的设置是两个开关。"),
   while in-game Help topic 5 says "Reduce Motion follows your device setting."
   (`docs/RELEASE-GATE-1.0.1.md` records that no in-game control was added.) Needs a
   product decision: add the control or correct the printed and help text.
2. **"Campaign starts in two taps" is not true (NOT PROVEN).** Fresh install needs 4 taps
   through the calm tour; a returning save needs 1 tap from Home; the Campaign card route
   needs 3 taps. Update the claim or the flow.
3. **Phone HUD Sound toggle is covered by Pause at 390x844 (pre-existing, not caused by
   the merged tablet CSS).** Sound rect 330,8 48x48; Pause rect 330,12 48x48 with
   z-index 70; overlap 2112 px²; tap at Sound centre hits Pause. At 1024 and 820 the
   merged tablet fix holds (overlap 0, Sound centre hits Sound). Screenshot:
   `390x844-css-05-hud-actions.png`.
4. **Help index omits `support-replies.html` in both languages** (minor navigation gap;
   page is reachable by direct URL and passed the earlier 45-page sweep). **Fixed on
   `feature/release-merge` after the walk:** both help homes now link it (20 topic pages
   per language).
5. **Environment limits:** Playwright WebKit is unavailable here, so this is Chromium
   touch emulation, not real iPad/iPhone Safari; safe-area insets read 0 px; real-device
   iOS Reduce Motion, production `/api/**` and the live support URL content were not
   tested (board/duel used mocked responses; support path was tested on the local build).

## Screenshots (`plans/claims-walk/screenshots/`, 153 files)

- Claims (21 per size × 3 sizes = 63): `{size}-claim-01-first-screen.png` …
  `{size}-claim-21-settings-reduce-device.png` (first screen, fresh guide/started,
  campaign playing/levels/intro, collection, crates picker, no-Secret sheet + scrolled,
  odds view, board + menu + after block, duel lobby + code typed + room code, settings,
  settings calm, settings with device Reduce Motion note).
- Offline (12 per size = 24): `{size}-offline-online-first.png`, `-first-run-guide`,
  `-news-card`, `-reloaded`, `-menu`, `-campaign-intro`, `-campaign-play`,
  `-campaign-end`, `-board`, `-duel`, `-duel-create`, `-campaign-error` (1024 and 390).
- CSS fixes (7 per size × 3 = 21): `{size}-css-01-no-secret-sheet.png`,
  `-02-no-secret-sheet-scrolled`, `-03-secret-crate-sheet`, `-04-reveal-actions`,
  `-05-hud-actions`, `-06-levels-practice`, `-07-install-banner`.
- Reduce Motion (30): `{1024x768,390x844}-reduce-reveal-{early,mid,done}.png`,
  `-reveal-secret-{early,mid,done,final}.png`, `-levelstart-{0,early,mid,play}.png`,
  `-death-{0,early,mid,done}.png`.
- Help (15): `help-00-in-game-help-sheet.png`, `help-01-support-page.png`,
  `help-02-en-index.png`, and `{390x844,1024x768}-help-{en,zh}-*.png` for the 6 picks.

## Evidence index

- `plans/claims-walk/claims.mjs`, `claims-{1024x768,820x1180,390x844}.json`
- `plans/claims-walk/offline.mjs`, `offline-{1024x768,390x844}.json`
- `plans/claims-walk/css-fixes.mjs`, `css-fixes-{1024x768,820x1180,390x844}.json`
- `plans/claims-walk/motion.mjs`, `motion-{1024x768,390x844}.json`
- `plans/claims-walk/help-random.mjs`, `help-random.json`
- `plans/claims-walk/screenshots/` (all captures above)

## Checks run

- `npm run build` (plain release): passed earlier for the offline test (`meta off`).
- `VITE_DEV_TOOLS=1 npm run build`: passed for the walks (`meta on`).
- Claim walk at 1024x768, 820x1180, 390x844: 0 console errors, 0 failed requests, 0
  HTTP >= 400 in each.
- CSS-fix walk at 1024x768, 820x1180, 390x844: 0 errors in each.
- Reduce Motion walk at 1024x768 and 390x844: 0 errors in each.
- Help random walk: 12/12 page loads pass, 0 errors.
- No application source or config files were changed on this branch.
