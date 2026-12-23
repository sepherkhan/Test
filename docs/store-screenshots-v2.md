# Store screenshots v2: slots 1–10

> Current head: `release/1.0.1-integration`. The `feature/release-merge` head named below is kept as a record of the capture snapshot.

Status: all 10 slots (20 PNGs, one phone and one iPad image each) were captured in one run from build `79a9f3519611f9c8a97a94cb0eb9b5d7666fdcc7` (`79a9f35`) and pass the script checks and full-size visual review. The 20 PNGs are committed in `store/screenshots-final/` with the names `slot-01-phone.png` … `slot-10-ipad.png` (added in `0aef47b`, merged into `feature/release-merge` in `595485c`). They are the only screenshot upload set in the release folder. The App Store build is iPhone only and portrait only, so only the 10 phone PNGs are uploaded for this release; the 10 iPad PNGs stay for a future iPad build (an iPad portrait lock needs `UIRequiresFullScreen`, which iPadOS 26 ignores, so Apple can reject the build). Byte sizes and SHA-256 values are in `docs/store-screenshots-upload-1.0.1.md`; `npm run store:shots:check` passes on `feature/release-merge` at `b0dcab1`.

## Reviewed build

- Release head used: `79a9f3519611f9c8a97a94cb0eb9b5d7666fdcc7` (`origin/feature/release-merge`, short `79a9f35`). This head includes the accepted slot 6 fix `e0eebee` and the earlier slot 6/8/9/10 capture work.
- Branch: `fix/store-shots-final`, created from `79a9f35`.
- App code on the capture branch is unchanged from `79a9f35`; only `scripts/capture-store-slots.mjs` and this document differ on that branch.
- Verification on the capture branch: `npm run typecheck` (`tsc --noEmit`) passed; `npm run build` passed and produced `dist/`; `node scripts/capture-store-slots.mjs --out store/screenshots-final` captured all 20 PNGs in one run with all checks green.
- The final capture run wrote the 20 images below into `store/screenshots-final/`. They replaced the older 4b39eed images and were committed in `0aef47b`.

| File | Pixel size | File size | Result |
| --- | --- | ---: | --- |
| `slot-01-phone.png` | 1320 × 2868 | 1,187,142 bytes | PASS |
| `slot-01-ipad.png` | 2048 × 2732 | 1,267,332 bytes | PASS |
| `slot-02-phone.png` | 1320 × 2868 | 797,447 bytes | PASS |
| `slot-02-ipad.png` | 2048 × 2732 | 631,443 bytes | PASS |
| `slot-03-phone.png` | 1320 × 2868 | 536,173 bytes | PASS |
| `slot-03-ipad.png` | 2048 × 2732 | 746,611 bytes | PASS |
| `slot-04-phone.png` | 1320 × 2868 | 510,802 bytes | PASS |
| `slot-04-ipad.png` | 2048 × 2732 | 259,158 bytes | PASS |
| `slot-05-phone.png` | 1320 × 2868 | 184,481 bytes | PASS |
| `slot-05-ipad.png` | 2048 × 2732 | 148,858 bytes | PASS |
| `slot-06-phone.png` | 1320 × 2868 | 155,847 bytes | PASS |
| `slot-06-ipad.png` | 2048 × 2732 | 216,626 bytes | PASS |
| `slot-07-phone.png` | 1320 × 2868 | 458,285 bytes | PASS |
| `slot-07-ipad.png` | 2048 × 2732 | 293,953 bytes | PASS |
| `slot-08-phone.png` | 1320 × 2868 | 305,076 bytes | PASS |
| `slot-08-ipad.png` | 2048 × 2732 | 622,462 bytes | PASS |
| `slot-09-phone.png` | 1320 × 2868 | 186,047 bytes | PASS |
| `slot-09-ipad.png` | 2048 × 2732 | 136,341 bytes | PASS |
| `slot-10-phone.png` | 1320 × 2868 | 608,186 bytes | PASS |
| `slot-10-ipad.png` | 2048 × 2732 | 823,633 bytes | PASS |

## Script and release-day commands

`scripts/capture-store-slots.mjs` captures all 10 slots at both sizes in one run.

The committed PNGs in `store/screenshots-final/` were captured at `79a9f35`. To capture from the current release branch:

```bash
git fetch origin '+refs/heads/*:refs/remotes/origin/*'
git switch release/1.0.1-integration
git merge --ff-only origin/release/1.0.1-integration
npm ci
npx playwright install chromium   # only if Chromium is missing
npm run typecheck
npm run build
node scripts/capture-store-slots.mjs --out store/screenshots-next
```

- That single command writes all 20 files (`slot-01-phone.png` … `slot-10-ipad.png`) into the output folder. It never commits or stages them.
- On release day, run the capture from the merged `main` build and follow `docs/RELEASE-DAY-1.0.1.md` step 6 for the size checks, build hash update, SHA-256 table update and `npm run store:shots:check`.
- Default output folder is `store/screenshots-next/`; pass `--out <dir>` to choose another folder, for example `--out .review-store-shots`.
- `--dist <dir>` points at another built release folder; `--port <n>` sets the local port (default `4305`; the script picks a free port if that one is busy).
- The script fails with a non-zero exit code if any check fails; it does not keep a bad shot silently.
- Slot 7 rewards and slot 5 room codes are real random results each run, so file sizes and the exact revealed skin/room code can change between runs. Slot 4 runs a real two-player Quick Match and retries up to three times if the random hazard seed ends the run before capture.

## Slots captured

| Slot | Screen | Phone file | iPad file |
| --- | --- | --- | --- |
| 1 | Home with Play | `slot-01-phone.png` | `slot-01-ipad.png` |
| 2 | A run in play | `slot-02-phone.png` | `slot-02-ipad.png` |
| 3 | Campaign list | `slot-03-phone.png` | `slot-03-ipad.png` |
| 4 | Quick Match | `slot-04-phone.png` | `slot-04-ipad.png` |
| 5 | Duel lobby with a room code | `slot-05-phone.png` | `slot-05-ipad.png` |
| 6 | Crates picker | `slot-06-phone.png` | `slot-06-ipad.png` |
| 7 | Crate reveal | `slot-07-phone.png` | `slot-07-ipad.png` |
| 8 | Collection | `slot-08-phone.png` | `slot-08-ipad.png` |
| 9 | Crate odds | `slot-09-phone.png` | `slot-09-ipad.png` |
| 10 | Leaderboard | `slot-10-phone.png` | `slot-10-ipad.png` |

## Method reused from build 4b39eed

Source notes: `store/screenshots-final/SHOT-LIST.md` and `store/screenshots-final/README.md`.

- Built `dist/` is served on `127.0.0.1`, and every `/api/*` request is intercepted and answered by the real `hosting/worker.js` with an in-memory D1 database (`node:sqlite`). This matters when the build sets `VITE_API_BASE_URL` to the production Worker: the route sends that request to the local seeded Worker, never the live network.
- Playwright Chromium, fresh context for each image (slot 4 uses two fresh contexts in one match):
  - Phone: viewport `440 × 956`, device scale factor `3` → `1320 × 2868` (iPhone 6.9-inch).
  - iPad: viewport `1024 × 1366`, device scale factor `2` → `2048 × 2732` (iPad 13-inch).
  - `isMobile`, `hasTouch`, `locale: en-US`, `colorScheme: dark`, English UI.
- Naming matches the current set: `slot-XX-phone.png` and `slot-XX-ipad.png` in one folder.
- No Vite dev server and no `?debug` hook are used. All states are reached through visible buttons.
- Capture-only styles, inserted inside the test page and never part of the shipped CSS or HTML:
  - **Slot 3:** `#capture-slot3-frame` adds `padding-top` to `.levels-chapters`, computed from the rendered rows at run time. Phone: `35px`; iPad: `66px`. The scroll stops at the top (`scrollTop = 0`) and ends on whole rows.
  - **Slot 5 phone:** `#capture-slot5-fit` scales `.duel-lobby__content` with CSS `zoom` and adds 20 px top/bottom padding to `.duel-lobby__scroll`, computed from the rendered lobby height. Phone: zoom `0.89` (content `1028.61px` tall fits into the `916px` available height, rendered `20–935.55` of `956px`). iPad fits naturally at zoom `1` (content `12–1111.81` of `1366px`), so no style is added there.
  - **Slot 6:** `#capture-slot6-frame` adds `padding-top: 42px` on phone and `padding-bottom: 104px` on iPad to `#shop-grid`, computed from the rendered rows at run time.
- Slot 4 adds a per-context `cf-connecting-ip` header (`198.51.100.x`) so the two local seeded players are separate Worker clients; no production request is made.
- No real external names, odds, prices or scores are invented: values come from the seed, the Worker, or game simulation/UI.

## Seeded state (same seed method for every slot and size)

Fresh localStorage before first load:

- `nd.lang = "en"`, `neonDodge.username = "TESTPILOT"`, `nd.name = "TESTPILOT"` (slot 4 guest uses `RIVAL01` for both name fields).
- `nd.newsSeen = "passD-1"`, `nd.seenIntro = "true"`, `nd.tutDone = "true"`, `nd.tour.done = "1"`.
- Backup reminder off: `nd.bk.done = "1"`, `nd.bk.off = "1"`.
- Save `neonDodge.save` and `neonDodge.save.backup`:
  - `v: 3`, `best: 55`, `sparks: 5020`, `sparksAt: now`, `owned: ["ship-starhopper"]`, `skin: "ship-starhopper"`.
  - `theme: "midnight"`, `reduceMotion: false`, `calmPlay: false`, `lang: "en"`, `onboarded: true`, `stats.runs: 0`.
  - `newSeen`: all 41 crate ids set to `true` (no NEW pills in the picker).
  - `badges: []`, `badgeMigration: 1`, `badgeAchBackfill: 1`, `badgeWave3Backfill: 1`, `badgeWave4Backfill: 1` (no unlock toast).
  - Fresh collection: only the starter skin is owned (`Collected 1 of 410`).
- Campaign save `neonDodge.campaign` and `neonDodge.campaign.backup`:
  - Levels 1–6 cleared with 3 stars each (best `1,100`–`1,600`).
  - All 16 legacy achievements pre-seeded, including `shard_saver` (Spark Saver). Without it the game unlocks Spark Saver on boot and pays +20 SPARKS, which would show `5,040` instead of `5,020`.
- Local worker seed (`/api/scores`):
  - Row 1: `TESTPILOT`, score `55`, mode `campaign`, `verified = 1`, `steady = 1`, `created_at = now - 1s`.
  - Row 2: `RIVAL01`, score `24`, mode `campaign`, `verified = 1`, `steady = 1`, `created_at = now - 2s`.
  - `day` is today in UTC (`YYYY-MM-DD`).
  - These are the same names and scores as the old set, marked as Steady Field runs so the `STEADY FIELD` board has rows.

## Exact state per slot

### Slot 1: Home with Play (`slot-01-phone.png`, `slot-01-ipad.png`)

Steps:

1. Load Home with the fresh seeded save and settle (fonts + 350 ms). No taps.

State shown:

- Home screen `NEON DODGE`, tagline `DODGE. SURVIVE. REPEAT.`, language button `EN`.
- `BEST 55`, `SPARKS 5,020`.
- `Play` button fully visible; `Continue` hidden (seed `stats.runs = 0`).
- Campaign progress: `CAMPAIGN 6%`, `NEXT: LEVEL 7`, `6/100 LEVELS · 18/300 ★`, and Campaign card sub-line `LEVEL 7 · LASER LINE`.
- `Crate open ready`, campaign card `LEVEL 7 · LASER LINE`, and `Start a streak today.` are the shipped Home copy.
- All Home overlays are hidden: install banner/note, backup reminder, daily reminder, save warning, name-required, update notice, offline chip, quiet recap, boot error, a11y error, a11y cue.
- No toast, no dev/debug panel, no placeholder, no Chinese.

SPARKS balance: `5,020`.

### Slot 2: A run in play (`slot-02-phone.png`, `slot-02-ipad.png`)

Steps:

1. Tap `CAMPAIGN` (`#btn-campaign`), wait for the Campaign list and 100 tiles.
2. Tap level 07 `LASER LINE` (`#levels-scroll .level-tile[data-level="7"]`), wait for the intro screen.
3. Tap `PLAY` (`#btn-intro-play`).
4. Wait until the run is live (`data-state="playing"`), HUD score is at least `250`, the countdown cue is off and the `LASER INCOMING` banner is off. Do not tap pause or pads; capture immediately.

State shown (final run, both sizes):

- Live Campaign run on `LEVEL 7 · LASER LINE`; HUD `SCORE 260`, `BEST 260`, `NEW BEST!`, timer `35 s`.
- Campaign HUD bar and `LEVEL 7 · LASER LINE` label visible; pause button and both touch pads visible.
- Laser beam, falling hazards, power-up orb and the player orb are live gameplay from the real engine.
- No intro, pause, game-over, fail or clear screen; no banner, no countdown; no toast, no error UI, no dev panel.
- The score and timer come from the live run; the script only waits for the state and never edits the score, odds or rules.

SPARKS balance: not shown during the run; seed remains `5,020`.

### Slot 3: Campaign list (`slot-03-phone.png`, `slot-03-ipad.png`)

Steps:

1. Tap `CAMPAIGN` (`#btn-campaign`), wait for the 100 tiles.
2. Apply the capture-only slot 3 framing: compute the top padding from rendered chapter/cell rows, add `#capture-slot3-frame` `.levels-chapters { padding-top: Npx }` and keep `scrollTop = 0`.
3. Wait for fonts and 350 ms settle, then capture.

State shown:

- Eyebrow `CAMPAIGN`, title `LEVELS`, summary `6/100 CLEARED · 18/300 ★ · 6%`.
- Level mastery card: `Level mastery`, `Levels cleared: 6 of 100`, `Stars: 18 of 300`, `Mastered: 6`.
- 100 level tiles: 6 cleared (01–06, three stars each, best `1,100`–`1,600`), 07 current (`LASER LINE`, `Best 0`), 93 locked.
- Phone framing: `35px` top padding, shows whole tiles 01–13 and chapter headings `Levels 1-10` and `Levels 11-20` (rows through 11–13 are whole above the bottom edge).
- iPad framing: `66px` top padding, shows whole tiles 01–35 and chapter headings `Levels 1-10`, `Levels 11-20`, `Levels 21-30`, `Levels 31-40` (rows through 31–35 are whole above the bottom edge).
- Scroll at top (`scrollTop = 0`); all-clear message hidden; mastery sheet closed; no toast; no error; no scrollbar; no cut tile, label or button.

SPARKS balance: not shown on this screen; seed remains `5,020`.

### Slot 4: Quick Match (`slot-04-phone.png`, `slot-04-ipad.png`)

Steps (real two-player match, one shot taken from the host context):

1. Open two fresh seeded pages against the same local Worker: host `TESTPILOT` and guest `RIVAL01`.
2. Host taps `QUICK MATCH` (`#btn-quick`), then guest taps `#btn-quick` after 200 ms.
3. Wait until both ready panels show the real names: host `You TESTPILOT VS RIVAL01`, guest `You RIVAL01 VS TESTPILOT`. Host has the visible `Start duel` button; guest does not see it.
4. Host taps `Start duel` (`#btn-quick-ready`). Both pages hold the real keyboard steering key `ArrowLeft` so the orb survives long enough to capture a live race.
5. Poll both pages until both are live in `#screen-quick.is-race`, HUD tag `Quick Match`, both own and opponent scores are above zero, timer is between `4:40` and `5:00`, there is no result card, no panel, no countdown, no pause. The opponent score updates from real progress sent to the local Worker.
6. Capture the host page immediately, then re-check both pages are still live with no result. If the random hazard seed ends the run early, retry with a new match (up to three attempts).

State shown (final run):

- Phone: `QUICK MATCH`, `You 38`, `4:56`, `Opponent 29`; live race field with hazards, the player orb and real progress bars.
- iPad: `QUICK MATCH`, `You 38`, `4:56`, `Opponent 29`; same live race state.
- Both players are real seeded clients (`TESTPILOT` started, `RIVAL01` joined); no computer player label; no result card, no offline note, no error state, no toast, no dev panel.
- Scores are live simulation scores; the opponent value can lag behind the local score because it comes from server progress updates.

SPARKS balance: not shown on this screen; each player's seed remains `5,020`.

### Slot 5: Duel lobby with a room code (`slot-05-phone.png`, `slot-05-ipad.png`)

Steps:

1. Tap `DUEL A FRIEND` (`#btn-duel`), wait for the lobby start panel.
2. Tap `Create room` (`#btn-duel-create`).
3. Wait for the waiting view (`#duel-lobby-waiting` visible) and four single-character cells in `#duel-lobby-code-display`.
4. Fit the view: phone uses the computed capture-only zoom (`#capture-slot5-fit`, `0.89` + 20 px top/bottom padding on `.duel-lobby__scroll`); iPad needs no zoom.

State shown (final run):

- Phone room code `TJDB`; iPad room code `GEP9`. Codes are real 4-character Worker room codes from its alphabet `ABCDEFGHJKMNPQRSTUVWXYZ23456789`; a new run shows a new code.
- `DUEL` title, room code label + four cells, `Copy code`, `Waiting for a player.`, `No player yet.`.
- Seats: `You` + `Host` tag + `TESTPILOT`; `Opponent` + `Waiting...`.
- Buttons: `No computer player`, `Computer: Easy`, `Computer: Normal` (selected), `Start duel` (visible but disabled while waiting), `Leave`, and back button.
- Power-ups legend: `Shield — Blocks all hits for 8 s.`, `Blink — Skips up to 2 hazards for 6 s.`, `Slow Time — Hazards slow to 0.75 speed for 3 s after 70 ms.`, `Surge — Score gain x1.5 for 2.5 s.`.
- Phone content sits at `20–935.55` of `956px`; iPad content sits at `12–1111.81` of `1366px`; lobby `scrollHeight === clientHeight`, `scrollTop = 0`; no scrollbar, no cut code cell, row, label or button; no copied status, no error/offline/bot notice, no toast.

SPARKS balance: not shown on this screen; seed remains `5,020`.

### Slot 6: Crates picker (`slot-06-phone.png`, `slot-06-ipad.png`)

Steps:

1. Open Home and tap `SHOP` (`#btn-shop`). This opens the crate picker.
2. Keep filter `All` selected (`#shop-filters [data-filter="all"]`).
3. Apply the capture-only slot 6 framing (see Method).
4. Wait for fonts and 350 ms settle, then take the shot.

Capture-only framing (never part of the shipped layout):

- **Phone:** stop at the top (`scrollTop = 0`) with `#shop-grid { padding-top: 42px !important; }`. Shows the whole `NEW THIS WAVE` block (10 new crates, 4 rows), the `LIVE CRATES` heading and the whole Spaceship / Animal / Alien row. The next row stays fully hidden; the last visible row ends 4 px above the scroll edge. The fixed `Crate odds` button is fully visible below the grid and overlaps nothing.
- **iPad:** stop at the end (`scrollTop = scrollHeight`) with `#shop-grid { padding-bottom: 104px !important; }`. The scroll stops at the `LIVE CRATES` heading; all 31 live crates show in 7 complete rows through `SPELLBOOK`, with a 104 px bottom margin above the `Crate odds` zone. The `Crate odds` button is fully visible and overlaps nothing.
- The script computes both padding values from the rendered rows at run time and fails if a clean whole-row stop is not found. No tile, label or heading is cut by an edge or a button.

State shown:

- Title `SHOP`, balance `SPARKS 5,020`, filter `All` selected, 41 crate tiles, no `NEW` pills.
- Visible `Crate odds` button (`#btn-loot-odds-picker`) at the bottom of the picker, fully inside the viewport and on top.
- Phone shows `NEW THIS WAVE`, all 10 new crates, `LIVE CRATES` and Spaceship / Animal / Alien. iPad shows `LIVE CRATES` and all 31 live crates through Spellbook.
- No partial row at either edge, no scrollbar, no crate sheet, no toast, no dev/debug panel.

SPARKS balance: `5,020`.

### Slot 7: Crate reveal (`slot-07-phone.png`, `slot-07-ipad.png`)

Steps:

1. Tap `SHOP` (`#btn-shop`), wait for 41 crate tiles, keep filter `All`, tap the `VOLCANO` crate tile, and wait for the crate sheet.
2. Tap `OPEN 1 · 50` (`#btn-loot-open-one`). In this build the open starts directly; do not tap the hidden confirmation button.
3. Wait until `#loot-view-reveal` is visible and `#loot-reveal-actions` is visible (this also covers the longer SECRET reveal sequence), then settle for fonts and 350 ms.

State shown (final run; the result is random and real on every open):

- Phone: `COMMON · VOLCANO CRATE`, `Steam Vent`, `NEW SKIN`, `So close!`.
- iPad: `COMMON · VOLCANO CRATE`, `Ash Puff`, `NEW SKIN`, `So close!`.
- Header `SHOP`, balance `SPARKS 4,970` (5,020 minus the real 50-SPARK single-open price; seed saved value is also `4970`).
- Visible `Crate opened` a11y cue (`#a11y-visual`); reveal card/actions; buttons `OPEN AGAIN · 50`, `OPEN 10 · 500`, `COLLECTION`, `Done`.
- Crate sheet closed; open/spin/odds views hidden; duplicate refund text absent on a new skin; no error UI, no toast, no dev panel, no cut label, card, row or button.
- The script validates that the tier ends with `· VOLCANO CRATE`, the skin name is not the `SKIN` placeholder, the note is `NEW SKIN`, the near-miss line is `So close!` except for `SECRET`, and all prices/buttons match the real UI. Observed final results are listed above; other runs may show different real Volcano skins or tiers.

SPARKS balance: `4,970`.

### Slot 8: Collection (`slot-08-phone.png`, `slot-08-ipad.png`)

Steps:

1. Open Home and tap `COLLECTION` (`#btn-collection`).
2. Tap the crate selector (`#collection-crate-button`), then choose `VOLCANO` (`#collection-crate-list [data-crate="volcano"]`).
3. Tap rarity `Common` (`#collection-rarity-chips [data-rarity="common"]`).
4. Wait for `Showing 5 of 410`, fonts, and 350 ms settle.

State shown:

- Title `Collection`, `Collected 1 of 410`, `409 skins left`, `Milestones 0/41`.
- Crate selector `VOLCANO`; rarity chips `All`, `Common`, `Uncommon`, `Rare`, `Epic`, `Secret`; `Common` selected.
- Owned `All`; empty search field; `Showing 5 of 410`.
- Five cards, all `Locked`: `Magma Lamp`, `Ash Puff`, `Steam Vent`, `Fire Gem`, `Rock Heap`.
- Crate sheet closed, detail sheet closed. Back button, all chips, search box and card labels are fully inside the viewport and the card; no scrollbar.

SPARKS balance: not shown on this screen. The seed still has `5,020` so the save stays consistent.

### Slot 9: Crate odds (`slot-09-phone.png`, `slot-09-ipad.png`)

Steps:

1. Open Home and tap `SHOP` (`#btn-shop`).
2. Tap the `VOLCANO` crate tile (`#shop-grid .shop-tile[data-crate="volcano"]`), then close the crate sheet (`#btn-shop-sheet-close`).
3. Tap the visible `Crate odds` entry on the picker (`#btn-loot-odds-picker`).
4. Wait until `#loot-view-odds` is visible and `#loot-view-open` is hidden, then settle.

State shown (pre-open, before any crate is opened):

- Header `SHOP`, balance `SPARKS 5,020` (unchanged; no spend).
- Title `Crate odds` (not `REAL ODDS` / `PER OPEN`).
- Crate line `VOLCANO CRATE · SAME ODDS IN EVERY CRATE`.
- Note `These odds are fixed. They are the same for every player, and they show before every crate you open.`
- Five rows:
  - `Common` `49.9%` `1 in 2.004` `DUPLICATE +5`
  - `Uncommon` `30%` `1 in 3.333` `DUPLICATE +10`
  - `Rare` `15%` `1 in 6.667` `DUPLICATE +20`
  - `Epic` `5%` `1 in 20` `DUPLICATE +40`
  - `Secret` `0.1%` `1 in 1,000` `DUPLICATE +50`
- Refunds line `DUPLICATE REFUNDS: COMMON +5 · UNCOMMON +10 · RARE +20 · EPIC +40 · SECRET +50 SPARKS`.
- No open/spin/reveal view, no debug panel, no scrollbar, no cut row or label at either edge.

SPARKS balance: `5,020` before and after opening the odds page.

### Slot 10: Leaderboard (`slot-10-phone.png`, `slot-10-ipad.png`)

Steps:

1. Open Home and tap `LEADERBOARD` (`#btn-board`).
2. Tap the `STEADY FIELD` tab (`#board-tab-steady`).
3. Wait until the tab has `is-active` and `aria-selected="true"`, loading is hidden, and the Worker returns two Steady rows.
4. Settle and take the shot.

State shown:

- `TOP SCORES` / `LEADERBOARD`; tabs `THIS WEEK`, `TODAY`, `ALL TIME`, `STEADY FIELD`; `STEADY FIELD` selected.
- Worker rows:
  - 1 `TESTPILOT` (`Steady` tag, `YOU`, row highlighted) — `55`
  - 2 `RIVAL01` (`Steady` tag) — `24`
- Footer `YOUR BEST · RANK 1 · 55 PTS · TESTPILOT`, `PLAYING AS TESTPILOT`, public name note.
- No loading, offline tag, error card, toast, scrollbar, cut tab label or cut row.

SPARKS balance: not shown on this screen. The seed still has `5,020` so the save stays consistent.

Shipped labels checked in the built `dist/index.html` and the captured DOM:

- Slot 9 entry: `#btn-loot-odds-picker` reads `Crate odds` (aria-label `Crate odds`); both sizes use the visible entry.
- Slot 10 tab: `#board-tab-steady` reads `STEADY FIELD` (one language, no Chinese aria-label); `is-active` and `aria-selected="true"`.

## Visible difference from the old 4b39eed set

- **Slot 1 (Home):** Old Home did not show the current campaign-progress block, `Crate open ready`, `Start a streak today.`, or the current four-card mode layout. New Home shows `BEST 55`, `SPARKS 5,020`, a single `Play` button (Continue hidden with this seed), `CAMPAIGN 6%` / `NEXT: LEVEL 7` / `6/100 LEVELS · 18/300 ★`, and the current mode and hub cards.
- **Slot 2 (Run in play):** New capture shows Campaign level 07 `LASER LINE` with the current campaign HUD, `NEW BEST!`, live laser/hazards and touch pads; old set was a different run state.
- **Slot 3 (Campaign list):** New Campaign list shows 100 levels in chapter sections with the `Level mastery` card, clear summary, three-star cleared tiles 01–06, current 07 and locked later levels; framing ends on whole rows at both sizes.
- **Slot 4 (Quick Match):** New Quick Match shows a live two-player race with the `Quick Match` HUD, real own/opponent scores and no result card; old set had older scores/state.
- **Slot 5 (Duel lobby):** New capture shows the created waiting room with a real 4-character room code, host/opponent seats, computer-tier controls, disabled Start duel and the full power-up legend; phone uses capture-only fit `0.89` so the complete waiting card and legend fit without a scrollbar.
- **Slot 6 (Crates picker):** Old picker had no `NEW THIS WAVE` heading or `Crate odds` button; new phone shows a 42 px top margin, `NEW THIS WAVE`, `LIVE CRATES` and three live crates, and new iPad shows `LIVE CRATES` through Spellbook with a 104 px bottom margin; both end on whole rows above `Crate odds`.
- **Slot 7 (Crate reveal):** New capture shows the current reveal view: `Crate opened` cue, tier line, real Volcano skin name, `NEW SKIN`, near-miss line, `SPARKS 4,970`, and the current four action buttons; the result is a real random open each run.
- **Slot 8 (Collection):** Rarity chips now read `All Common Uncommon Rare Epic Secret` (old read `All Common Rare Epic Legendary Secret`); counts, crate filter and the five Locked cards are unchanged.
- **Slot 9 (Crate odds):** Old `REAL ODDS` / `PER OPEN` header and bottom “roll out of 1,000,000” note are replaced by the `Crate odds` title and the new fixed-odds note above the rows; bottom note is gone; balance and five rows are unchanged.
- **Slot 10 (Leaderboard):** Old `THIS WEEK` active with a lowercase `Steady field` tab and no row tags is replaced by active `STEADY FIELD` with uppercase label and a `Steady` tag on both rows.

## Checks built into the script

For every PNG the script checks:

- File name and exact pixel size (`1320 × 2868` phone, `2048 × 2732` iPad).
- Visible copy and state for that slot:
  - Slot 1: Home `Play` visible, `Continue` hidden, `BEST 55`, `SPARKS 5,020`, campaign progress `CAMPAIGN 6%` / `NEXT: LEVEL 7` / `6/100 LEVELS · 18/300 ★` / `LEVEL 7 · LASER LINE`, all overlays hidden.
  - Slot 2: live `playing` state, HUD score ≥ 250, `BEST` line, timer in range, `LEVEL 7 · LASER LINE`, campaign HUD, pause and both pads visible, no countdown/banner/intro/pause/end/error screen.
  - Slot 3: `CAMPAIGN`, `LEVELS`, `6/100 CLEARED · 18/300 ★ · 6%`, mastery lines, 100 tiles, 6 cleared / 93 locked, current 07 `LASER LINE`, whole visible tiles 1–13 (phone) or 1–35 (iPad), expected chapter headings, top scroll, no toast/sheet/all-clear.
  - Slot 4: both ready panels show real names, host `Start duel` visible and guest cannot see it, both pages live in `Quick Match`, both scores > 0, timer 4:40–5:00, no result/panel/countdown/offline/pause, no `Computer` text; capture taken while live and post-capture still live.
  - Slot 5: waiting view, 4-character code from the real alphabet, `Room code` aria label, host + `Waiting...` seats, `Host` tag, required buttons (disabled Start duel), selected tier, four exact legend rows, no errors/offline/bot notices, no scroll (`scrollHeight <= clientHeight + 1`), content inside margins, computed phone zoom; natural iPad fit.
  - Slot 6: `Crate odds` entry, balance `5,020`, 41 tiles, no NEW pills, filter `All`, framing stop and padding assertions.
  - Slot 7: `SHOP`, balance `4,970` and saved `4970`, reveal visible, tier ends `· VOLCANO CRATE`, non-placeholder skin name, `NEW SKIN`, near line unless SECRET, no duplicate text, `Crate opened` cue visible, exact four button labels and enabled state, no sheet/other loot view/error.
  - Slot 8: Collection counts, crate filter `VOLCANO`, six rarity chips, `Showing 5 of 410`, five exact Locked cards.
  - Slot 9: `Crate odds` title/note/crate line/refund line, exact five odds rows, balance `5,020`, no old `REAL ODDS` / `PER OPEN` copy, only odds view visible.
  - Slot 10: `STEADY FIELD` selected, tabs list, two Worker rows (`TESTPILOT` 55 `Steady` `YOU`; `RIVAL01` 24 `Steady`), footer lines, loading/error/offline hidden.
- No visible Chinese characters in the English set, no legal placeholders (`{{...}}`, `CONTACT_EMAIL`, `GOVERNING_LAW`), no dev/debug panel, and no visible toast (`#achievement-toasts`, `.ach-toast`, `#levels-toast`, `#bg-toast`).
- No visible scrollbar: page viewport and every active scroll container have zero scrollbar thickness.
- No cut element or label: every visible button, tile, row, chip, tab, heading and text node in the active screen is fully inside the viewport and every clipping ancestor. Key labels/cards do not intersect another visible button (for example, the `Crate odds` button or the HUD pause button). Screen-reader-only nodes are ignored. The slot 3/5/6 capture-only framing is checked by the same rule.
- No page errors during boot, navigation or the live Quick Match.

If any check fails, the script exits non-zero and does not silently keep a bad shot.

## Review result on 79a9f35

All 20 files passed every script check. Full-size visual review of all 20 final images found no half-cut tile, row, label or control; no scrollbar; no Chinese; no legal placeholder; no debug overlay; no toast; real names, odds, prices and scores only.

| Image | Result |
| --- | --- |
| `slot-01-phone.png` | PASS: 1320×2868; Home with Play; Continue hidden; BEST 55; SPARKS 5,020; CAMPAIGN 6% / NEXT: LEVEL 7; all controls whole |
| `slot-01-ipad.png` | PASS: 2048×2732; same Home state; Play, four mode cards, hub tiles and bottom line whole |
| `slot-02-phone.png` | PASS: 1320×2868; level 07 LASER LINE live run; SCORE 260, BEST 260, NEW BEST!, 35 s; HUD, laser, hazards and pads whole |
| `slot-02-ipad.png` | PASS: 2048×2732; same live run state; score, timer, campaign bar and pads whole |
| `slot-03-phone.png` | PASS: 1320×2868; Campaign list; 35 px top margin; tiles 01–13 whole; cleared/current/locked state correct; no cut |
| `slot-03-ipad.png` | PASS: 2048×2732; Campaign list; 66 px top margin; tiles 01–35 whole; chapter headings and tiles whole |
| `slot-04-phone.png` | PASS: 1320×2868; live Quick Match; You 38 / 4:56 / Opponent 29; TESTPILOT vs RIVAL01; no result card; no cut |
| `slot-04-ipad.png` | PASS: 2048×2732; same live Quick Match state; HUD score line and field whole; no cut |
| `slot-05-phone.png` | PASS: 1320×2868; waiting Duel lobby; room code TJDB; 0.89 capture-only fit; code, seats, tiers, buttons and legend whole; no scrollbar |
| `slot-05-ipad.png` | PASS: 2048×2732; waiting Duel lobby; room code GEP9; natural fit; all rows and legend whole |
| `slot-06-phone.png` | PASS: 1320×2868; SPARKS 5,020; 41 tiles; NEW THIS WAVE 4 whole rows; LIVE CRATES + 3 whole tiles; 42 px top margin; Crate odds whole and clear |
| `slot-06-ipad.png` | PASS: 2048×2732; SPARKS 5,020; 41 tiles; LIVE CRATES header + 31 tiles in 7 whole rows; 104 px bottom margin; Crate odds whole and clear |
| `slot-07-phone.png` | PASS: 1320×2868; Crate reveal; SPARKS 4,970; COMMON · VOLCANO CRATE / Steam Vent / NEW SKIN / So close!; four buttons and Crate opened cue whole |
| `slot-07-ipad.png` | PASS: 2048×2732; Crate reveal; SPARKS 4,970; COMMON · VOLCANO CRATE / Ash Puff / NEW SKIN / So close!; four buttons and Crate opened cue whole |
| `slot-08-phone.png` | PASS: 1320×2868; Collection; 409 skins left; six rarity chips; Showing 5 of 410; five whole Locked cards |
| `slot-08-ipad.png` | PASS: 2048×2732; same Collection state; all controls and cards whole |
| `slot-09-phone.png` | PASS: 1320×2868; Crate odds; SPARKS 5,020; fixed-odds note; five whole rows and refunds line |
| `slot-09-ipad.png` | PASS: 2048×2732; same Crate odds state; all rows and labels whole inside the viewport |
| `slot-10-phone.png` | PASS: 1320×2868; STEADY FIELD active; TESTPILOT 55 + Steady + YOU; RIVAL01 24 + Steady; footer whole |
| `slot-10-ipad.png` | PASS: 2048×2732; same Leaderboard state; tabs, rows and footer whole |

## After approval

1. The 20 PNGs in `store/screenshots-final/` are committed on `release/1.0.1-integration`. `docs/store-screenshots-upload-1.0.1.md` holds the byte-size and SHA-256 table.
2. Run `npm run store:shots:check` before upload. It must print `STORE SCREENSHOT CHECK PASSED`.
3. If the game changes or a new build is captured, run the script from the merged `main` build, update the build hash in `store/screenshots-final/README.md` and `SHOT-LIST.md`, update the SHA-256 and byte-size values in `docs/store-screenshots-upload-1.0.1.md`, and run `npm run store:shots:check` again. `docs/RELEASE-DAY-1.0.1.md` step 6 lists the commands.
