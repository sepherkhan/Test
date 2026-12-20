# Store screenshots v2: slots 6, 8, 9 and 10

Status: capture script and state notes only. The review PNGs are in `.review-store-shots/` inside the worktree; they are not committed. No image is added to `store/screenshots-final/`. RIGBY decides if and when to re-shoot.

## Reviewed build

- Release head used: `f8f54f8578dfa17b1dbc28334fc2aa791eaa143b` (`feature/release-merge`, short `f8f54f8`).
- This head includes `9d7108c` (one-language `STEADY FIELD` label), `f40cbbf` (the `copy-terms` merge), `6774772` and `f8f54f8`.
- Built from the `fix/store-shots-v2` worktree after merging `origin/feature/release-merge` (`12bb702` merge commit), then `npm run build`. No app code differs from `f8f54f8`; this branch only adds the capture script and docs.
- Review folder: `.review-store-shots/` (8 PNGs, kept in the worktree, never committed).

| File | Pixel size | File size |
| --- | --- | ---: |
| `slot-06-phone.png` | 1320 × 2868 | 165,710 bytes |
| `slot-06-ipad.png` | 2048 × 2732 | 226,187 bytes |
| `slot-08-phone.png` | 1320 × 2868 | 305,310 bytes |
| `slot-08-ipad.png` | 2048 × 2732 | 622,508 bytes |
| `slot-09-phone.png` | 1320 × 2868 | 187,685 bytes |
| `slot-09-ipad.png` | 2048 × 2732 | 136,341 bytes |
| `slot-10-phone.png` | 1320 × 2868 | 609,371 bytes |
| `slot-10-ipad.png` | 2048 × 2732 | 821,968 bytes |

## Script and release-day commands

`scripts/capture-store-slots.mjs`

Run these exact commands on release day from a checkout at the release head (no `--dist` is needed when `dist/` was built in that same checkout):

```bash
git fetch origin feature/release-merge
git checkout <release-head>
npm ci
npx playwright install chromium   # only if Chromium is missing
npm run build
rm -rf .review-store-shots
node scripts/capture-store-slots.mjs --out .review-store-shots
```

To repeat from the `fix/store-shots-v2` branch checkout, merge the current release head first:

```bash
git fetch origin +refs/heads/feature/release-merge:refs/remotes/origin/feature/release-merge
git merge --no-edit origin/feature/release-merge
npm ci
npm run build
rm -rf .review-store-shots
node scripts/capture-store-slots.mjs --out .review-store-shots
```

- Default output folder: `store/screenshots-next/`. `--out <dir>` selects the folder.
- The script never writes to `store/screenshots-final/` by default.
- `--dist <dir>` points at another built release folder.
- `--port <n>` sets the local port (default `4305`; the script picks a free port if that one is busy).

The script captures these four slots at both sizes:

| Slot | Screen | Phone file | iPad file |
| --- | --- | --- | --- |
| 6 | Crates picker | `slot-06-phone.png` | `slot-06-ipad.png` |
| 8 | Collection | `slot-08-phone.png` | `slot-08-ipad.png` |
| 9 | Crate odds | `slot-09-phone.png` | `slot-09-ipad.png` |
| 10 | Leaderboard | `slot-10-phone.png` | `slot-10-ipad.png` |

## Method reused from build 4b39eed

Source notes: `store/screenshots-final/SHOT-LIST.md` and `store/screenshots-final/README.md`.

- Built `dist/` is served on `127.0.0.1`, and every `/api/*` request is intercepted and answered by the real `hosting/worker.js` with an in-memory D1 database (`node:sqlite`). This matters when the build sets `VITE_API_BASE_URL` to the production Worker: the route sends that request to the local seeded Worker, never the live network.
- Playwright Chromium, fresh context for each image:
  - Phone: viewport `440 × 956`, device scale factor `3` → `1320 × 2868` (iPhone 6.9-inch).
  - iPad: viewport `1024 × 1366`, device scale factor `2` → `2048 × 2732` (iPad 13-inch).
  - `isMobile`, `hasTouch`, `locale: en-US`, `colorScheme: dark`, English UI.
- Naming matches the current set: `slot-XX-phone.png` and `slot-XX-ipad.png` in one folder.
- No Vite dev server and no `?debug` hook are used. Slot 9 uses the visible `Crate odds` entry added after `4b39eed`.

## Seeded state (same seed for every slot and size)

Fresh localStorage before first load:

- `nd.lang = "en"`, `neonDodge.username = "TESTPILOT"`, `nd.name = "TESTPILOT"`.
- `nd.newsSeen = "passD-1"`, `nd.seenIntro = "true"`, `nd.tutDone = "true"`, `nd.tour.done = "1"`.
- Backup reminder off: `nd.bk.done = "1"`, `nd.bk.off = "1"`.
- Save `neonDodge.save` and `neonDodge.save.backup`:
  - `v: 3`, `best: 55`, `sparks: 5020`, `sparksAt: now`, `owned: ["ship-starhopper"]`, `skin: "ship-starhopper"`.
  - `theme: "midnight"`, `reduceMotion: false`, `calmPlay: false`, `lang: "en"`, `onboarded: true`.
  - `newSeen`: all 41 crate ids set to `true` (no NEW pills in the picker).
  - `badges: []`, `badgeMigration: 1`, `badgeAchBackfill: 1`, `badgeWave3Backfill: 1`, `badgeWave4Backfill: 1` (no unlock toast).
  - Fresh collection: only the starter skin is owned (`Collected 1 of 410`).
- Campaign save `neonDodge.campaign` and `neonDodge.campaign.backup`:
  - Levels 1–6 cleared with 3 stars each (same seed method as the current set).
  - All 16 legacy achievements pre-seeded, including `shard_saver` (Spark Saver). Without it the game unlocks Spark Saver on boot and pays +20 SPARKS, which would show `5,040` instead of `5,020`.
- Local worker seed (`/api/scores`):
  - Row 1: `TESTPILOT`, score `55`, mode `campaign`, `verified = 1`, `steady = 1`, `created_at = now - 1s`.
  - Row 2: `RIVAL01`, score `24`, mode `campaign`, `verified = 1`, `steady = 1`, `created_at = now - 2s`.
  - `day` is today in UTC (`YYYY-MM-DD`).
  - These are the same names and scores as the old set, marked as Steady Field runs so the `STEADY FIELD` board has rows.

## Exact state per slot

### Slot 6: Crates picker (`slot-06-phone.png`, `slot-06-ipad.png`)

Steps:

1. Open Home and tap `SHOP` (`#btn-shop`). This opens the crate picker.
2. Keep filter `All` selected (`#shop-filters [data-filter="all"]`).
3. Phone: scroll position top (`#shop-grid-scroll` `scrollTop = 0`). iPad: scroll to the last row (`scrollTop = scrollHeight`).
4. Wait for fonts and 350 ms settle, then take the shot.

State to show:

- Title `SHOP`, balance `SPARKS 5,020`, filter `All` selected, 41 crate tiles, no `NEW` pills.
- Visible `Crate odds` button (`#btn-loot-odds-picker`) at the bottom of the picker, on top and inside the viewport.
- No crate sheet, no toast, no dev/debug panel.

SPARKS balance: must read `5,020`.

### Slot 8: Collection (`slot-08-phone.png`, `slot-08-ipad.png`)

Steps:

1. Open Home and tap `COLLECTION` (`#btn-collection`).
2. Tap the crate selector (`#collection-crate-button`), then choose `VOLCANO` (`#collection-crate-list [data-crate="volcano"]`).
3. Tap rarity `Common` (`#collection-rarity-chips [data-rarity="common"]`).
4. Wait for `Showing 5 of 410`, fonts, and 350 ms settle.

State to show:

- Title `Collection`, `Collected 1 of 410`, `409 skins left`, `Milestones 0/41`.
- Crate selector `VOLCANO`; rarity chips `All`, `Common`, `Uncommon`, `Rare`, `Epic`, `Secret`; `Common` selected.
- Owned `All`; empty search field; `Showing 5 of 410`.
- Five cards, all `Locked`: `Magma Lamp`, `Ash Puff`, `Steam Vent`, `Fire Gem`, `Rock Heap`.
- Crate sheet closed, detail sheet closed.

SPARKS balance: not shown on this screen. The seed still has `5,020` so the save stays consistent.

### Slot 9: Crate odds (`slot-09-phone.png`, `slot-09-ipad.png`)

Steps:

1. Open Home and tap `SHOP` (`#btn-shop`).
2. Tap the `VOLCANO` crate tile (`#shop-grid .shop-tile[data-crate="volcano"]`), then close the crate sheet (`#btn-shop-sheet-close`).
3. Tap the visible `Crate odds` entry on the picker (`#btn-loot-odds-picker`).
4. Wait until `#loot-view-odds` is visible and `#loot-view-open` is hidden, then settle.

State to show (pre-open, before any crate is opened):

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
- No open/spin/reveal view, no debug panel.

SPARKS balance: must read `5,020` before and after opening the odds page.

### Slot 10: Leaderboard (`slot-10-phone.png`, `slot-10-ipad.png`)

Steps:

1. Open Home and tap `LEADERBOARD` (`#btn-board`).
2. Tap the `STEADY FIELD` tab (`#board-tab-steady`).
3. Wait until the tab has `is-active` and `aria-selected="true"`, loading is hidden, and the worker returns two Steady rows.
4. Settle and take the shot.

State to show:

- `TOP SCORES` / `LEADERBOARD`; tabs `THIS WEEK`, `TODAY`, `ALL TIME`, `STEADY FIELD`; `STEADY FIELD` selected.
- Worker rows:
  - 1 `TESTPILOT` (`Steady` tag, `YOU`, row highlighted) — `55`
  - 2 `RIVAL01` (`Steady` tag) — `24`
- Footer `YOUR BEST · RANK 1 · 55 PTS · TESTPILOT`, `PLAYING AS TESTPILOT`, public name note.
- No loading, offline tag, error card or toast.

SPARKS balance: not shown on this screen. The seed still has `5,020` so the save stays consistent.

Shipped labels checked in the built `dist/index.html` and the captured DOM:

- Slot 9 entry: `#btn-loot-odds-picker` reads `Crate odds` (aria-label `Crate odds`); both sizes use the visible entry.
- Slot 10 tab: `#board-tab-steady` reads `STEADY FIELD` (one language, no Chinese aria-label); `is-active` and `aria-selected="true"`.

## Visible difference from the old 4b39eed set

- **Slot 6 (Crates picker):** New picker adds the `NEW THIS WAVE` heading and fixed `Crate odds` button; phone top now cuts the Car / Christmas / Sports row behind the button, and iPad scroll-to-end clips the top row; old had no heading or button.
- **Slot 8 (Collection):** Rarity chips now read `All Common Uncommon Rare Epic Secret` (old read `All Common Rare Epic Legendary Secret`); counts, crate filter and the five Locked cards are unchanged.
- **Slot 9 (Crate odds):** Old `REAL ODDS` / `PER OPEN` header and bottom "roll out of 1,000,000" note are replaced by the `Crate odds` title and the new fixed-odds note above the rows; bottom note is gone; balance and five rows are unchanged.
- **Slot 10 (Leaderboard):** Old `THIS WEEK` active with a lowercase `Steady field` tab and no row tags is replaced by active `STEADY FIELD` with uppercase label and a `Steady` tag on both rows.

## Checks built into the script

For every PNG the script checks:

- File name and exact pixel size (`1320 × 2868` phone, `2048 × 2732` iPad).
- Visible copy for that slot, including `Crate odds`, the new note, the rarity chips, and `STEADY FIELD`.
- SPARKS balance `5,020` where shown.
- No visible Chinese characters in the English set, no legal placeholders (`{{...}}`, `CONTACT_EMAIL`, `GOVERNING_LAW`), no dev/debug panel, and no visible toast (`#achievement-toasts`, `.ach-toast`, `#levels-toast`, `#bg-toast`).
- No page errors during boot or navigation.

If any check fails, the script exits non-zero and does not silently keep a bad shot.

Review run on `f8f54f8`: all 8 files passed every check. Visual review of all 16 images (8 new, 8 old) found no Chinese, no legal placeholder, no debug overlay, no toast over a label, and SPARKS `5,020` on slots 6 and 9.

## After RIGBY approves a re-shoot

1. Run the release-day commands above on the final release build.
2. Review the 8 PNGs in `.review-store-shots/`.
3. Copy only the approved files into `store/screenshots-final/` with the same names.
4. Update `store/screenshots-final/README.md` and `SHOT-LIST.md` with the new build hash and state.
