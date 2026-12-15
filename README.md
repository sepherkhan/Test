# NEON DODGE

A fast, polished neon arcade survival game for iPad, mobile and desktop. Dodge the red neon
blocks, grab the gold power-ups, earn sparks, unlock orb skins and survive as long as you can.
Built with Vite and TypeScript on a single HTML canvas — a small shared leaderboard runs on a
Freebuff Sites Worker with D1 storage, with no accounts, no external assets and no real money. The menu has three modes: **INFINITE** (the endless arcade run),
**CAMPAIGN** (60 hand-tuned levels with new hazards, six scripted gauntlets with bosses at
L40/L50/L60 and level-locked cosmetics) and **DUEL A FRIEND** (1v1 WITH A FRIEND — a no-backend link challenge where one
run each is played on the same seeded field). A full **SETTINGS** screen (sound/volume, ball
speed, controls, screen shake, reduce motion, haptics, reset progress) and **16 ACHIEVEMENTS**
live behind the menu, pause card and game-over card.

## Play

- **Touch (iPad / phone):** touch and drag anywhere on the playfield to steer, or hold the
  ◀ / ▶ pads in the bottom corners. The orb follows your finger exactly and holds its place the
  moment you let go — there is no drift and no momentum. SETTINGS lets you pick **DRAG**,
  **PADS** (pads always shown, field drag off) or **KEYS** (keyboard only), swap the pads to the
  left-hand side and set the ball's move speed to 60%–140% of the 900 units/s default.
- **Keyboard:** ← → or A / D to steer (Caps Lock and Shift are fine), Esc / P to pause,
  Enter / Space to start or restart. Keyboard steering always works in every control mode.
- Score rises while you survive. Gold **stars** add +250 points. Gold **shield** tokens give
  7.5 seconds of protection that smashes hazards on contact (+25 points each).
- A short **READY / GO!** cue plays on Start and Play Again. It lasts 900 ms and never blocks
  play: the run starts on the first frame and the first hazard timing is unchanged.
- On the very first run a small **DRAG TO STEER** hint fades in near the orb for about 2 s. It is
  stored under `neonDodge.hintShown` and never shows again. Reduced motion skips it.
- Your best score, sound setting, sparks, owned skins, selected skin, theme and daily dates are
  kept in one versioned save object in `localStorage` (see **Save data and storage keys**).

## HUD and pause

- The HUD shows the score, a small **BEST** chip under it, the run timer, a sound toggle and
  Pause. The BEST chip pulses once (200 ms, scale 1.0 → 1.12 → 1.0) when the live score first
  passes the stored best, then keeps showing the new best.
- The sound toggle appears on the menu, in the HUD and on the pause card. All three share one
  state and one `aria-pressed` value. The HUD buttons sit in the top bar, so they never take a
  tap from the play area.
- The pause card shows the score, run time and best above its buttons.
- A bottom-left chip shows `LVL 4 · OVERDRIVE · x1.8`, with a speed meter under it that
  fills as the hazard speed rises from 320 to 1040.
- Each active power-up has a small pill in its own colour with a shrinking bar. The pill blinks
  in the last 1.5 s. Status pills sit in a wrapping row under the score bar (never over the
  score); a short combo chip joins that row from combo 2 upward and hides after 4 s.

## Precision and forgiveness

- **One pointer only.** The first finger down takes control (with pointer capture); other touches
  are ignored, so two fingers never average into a jump.
- **Absolute drag.** Every pointer event sets the target from `clientX` in field units; `clientY`
  is ignored. The orb eases to the target with `x += (target - x) * (1 - exp(-30 * dt))`, snaps
  straight to it on a grab, a move over 180 units or a finger speed over 2500 units/s, and holds
  its place in the same frame as release. A 4-unit drag dead zone and a 6-unit pad dead zone stop
  jitter; pads run at 900 units/s with 10 ms of hysteresis so a quick tap latches, and they fade
  out while a finger drags near the orb.
- **Forgiving hitbox.** The orb is drawn at r=24 but collides at r=17, and hazards are treated
  2.5 units smaller on every side. Pickups reach `17 + pickup radius + 6`. A shield smash gives
  0.6 s of grace, and every run starts (and resumes) with 0.25 s of mercy.
- **Fair gaps.** Paired hazards keep a corridor of at least 230 units, walls at least 220, and the
  spawner still checks that a reachable path exists. At most 7 hazards are on screen at once.
  The player speed stays 900.

## Difficulty surge and levels

Hazard speed `v` and spawn interval `S` follow one curve, where
`p = (1 - (1 - clamp(t/120, 0, 1))^1.7) * clamp(t/20, 0, 1)`:

| Time | Speed `v` | Interval `S` |
| --- | --- | --- |
| 0 to 120 s | `320 + 640p` | `1.10 - 0.48p` |
| 120 to 240 s | `960 + 80w`, `w = (t-120)/120` | `0.62 - 0.12w` |
| 240 s and later (DEEP REDLINE) | `min(1400, 1040 + 0.40(t-240))` | `max(0.36, 0.50 x 0.996^(t-240))` |

The first 20 s stay gentle because `p` is scaled by `t/20`. Levels, labels and score
multipliers:

| Level | Name | Starts | Multiplier |
| --- | --- | --- | --- |
| L1 | WARM UP | 0 s | x1.0 |
| L2 | HEAT | 30 s | x1.2 |
| L3 | SURGE | 75 s | x1.5 |
| L4 | OVERDRIVE | 120 s | x1.8 |
| L5 | MELTDOWN | 165 s | x2.2 |
| L6 | REDLINE | 210 s | x2.6 |

Every score gain is multiplied by the level multiplier (and by Double Points and fever when they
are on). A level-up gives a 0.35 s ring flash on the orb, the level label with its multiplier and
a short sound. It never pauses spawning.

### DEEP REDLINE (240 s and later, Infinite)

At 240 s the stage badge becomes **DEEP REDLINE**. The 0-240 s curve above is unchanged. After
that:

- Speed `v = min(1400, 1040 + 0.40 x (t - 240))` units/s, spawn interval
  `s = max(0.36, 0.50 x 0.996^(t - 240))` s.
- Multiplier `2.6 + 0.05 x floor((t - 240) / 30)`, capped at `5.0`.
- New campaign mechanics join one at a time, 50 s apart, with a `NEW:` banner: **BN** bouncing
  hazard (240 s), **LS** laser sweep (290 s), **SP** splitting hazard (340 s), **HM** homing mote
  (390 s), **FN** rotating fan (440 s), **MF** mirror flip (490 s), **SZ** speed zone (540 s),
  **MG** moving gap (590 s), **CG** collapsing gap (640 s) and **CC** narrow corridor (690 s).
- Each run picks a seed. From 240 s the full 19-code campaign pool (`SG`, `PR`, `WG`, `FS`, `CO`,
  `ST`, `DG`, `DR`, `DS`, `CC`, `MG`, `BN`, `LS`, `SP`, `CG`, `HM`, `FN`, `MF`, `SZ`) rotates
  through seeded 30 s phases using late-campaign style mixes: **FULL MIX**, **PRESSURE** (no
  single blocks), **TIGHTEN** (gap tools), **CROSS CURRENT** (stream-heavy), **OVERCLOCK**
  (mechanics-heavy) and **TWIN STREAMS**. Seeded shuffles, mix order and surge timing mean two
  runs do not repeat the same sequence.
- Every 5 or 6 phases after 540 s, a seeded **GAUNTLET SURGE** runs a scripted 3-wave pressure
  rush (9 entries, 12 s window, 2 s calm) with a `GAUNTLET SURGE` banner, then normal spawning
  resumes. All power-ups work with the new hazards (Bomb clears every mechanic; Speed Zones
  speed free hazards inside to 1.35x in Infinite too).
- The same fairness rules as the campaign apply (7 hazards max, gaps >= 230 and >= 220 for
  double gaps, visible warnings of at least 0.60 s, one new code at a time in the intro,
  reachable gaps and no unavoidable wall).

## CAMPAIGN

**CAMPAIGN** on the modes menu (or **LEVELS** at the bottom) opens the 60-tile level select,
tap targets at least 88 units. Tiles are locked
(`CLEAR LEVEL N`), current (`NEXT` tag, cyan border, only on an uncleared tile) or cleared
(stars and best score; tap to replay, a replay never removes stars). A failed run saves the
level best only — no stars and no clear — and the tile shows that `BEST` too. At 60/60 cleared
no tile is current and no `NEXT` marker shows. Tapping a locked tile shows
`LOCKED — Clear Level N to open this level.` Level 1 is open and clearing level N opens level
N+1 with no star minimum. The menu progress bar shows `CAMPAIGN {pct}%`, `{cleared}/60 LEVELS ·
{stars}/180 ★`, ticks every 10 levels, and an orb marker at `stars/180` (the same stars metric as
the fill and the percent) plus a `NEXT: LEVEL N` chip or `ALL LEVELS CLEAR` at 60/60.

### Level table and formulas

- Difficulty `D(L) = 1.045^(L - 1)`, speed `v(L) = round5(320 x 1.04^(L - 1))`,
  spawn interval `s(L) = max(0.46, 1.10 x 0.968^(L - 1))`, target
  `T(L) = 30 + L` seconds, multiplier `m(L) = 1 + 0.05(L - 1)`. Samples: L1 320/1.100, L10
  455/0.821, L18 625/0.633, L20 675/0.593, L25 820/0.504, L30 1000/0.460.
  L31-60 continue the same formulas with interval fixed at 0.460: L31 1040, L40 1475, L50 2185,
  L60 3235. Pressure `P = v / s` rises 3.56-4.29% per level (average ~4.0%) from 2,174 at L30 to
  7,033 at L60 (3.23x L30 pressure).
- Stars: time `T(L) = 30 + L`, gold stars in a perfect run `gold(L) = floor(T/4)`, gold value
  `goldValue(L) = round(250 x m(L))`, perfect run `P(L) = 100 x T + gold(L) x goldValue(L)`.
  The 3-star goal is `round(P(L) x share(L))`, where share rises linearly from 0.80 at L1 to
  0.88 at L60. The 2-star goal keeps the old Silver/Gold ratio `round(Gold x 131.25 / 178.125)`.
  1 star = clear, 2 = score >= Silver, 3 = score >= Gold. L1 3,880 / 2,859; L10 6,197 / 4,566;
  L20 8,964 / 6,605; L30 12,753 / 9,397; L31 13,009 / 9,586; L40 16,670 / 12,283;
  L50 21,886 / 16,127; L60 27,048 / 19,930. Old saves keep their stored stars.
- Scoring: `100 x m(L)` per full second alive, star `250 x m(L)`, shield `100 x m(L)`, power
  token `100 x m(L)`, bomb smash `10 x m(L)` per hazard. Gold stars every 2.0 s; power tokens at
  7 s then every 11 s (random type). Campaign score never touches the Infinite best, sparks
  breakdown or leaderboard; Double Points still applies; fever and near misses are off.
- L31-60 bring back existing codes one at a time and never two at once: L31-46 add MG, BN, FS,
  LS, SP, CO, CG, ST, HM, DG, DR, DS, FN, MF, SZ, CC in that order (one focus intro and solo
  window where the engine supports it); L47-60 use the full 19-code pool. No BL or GW.
- L40 GATEKEEPER, L50 WARDEN and L60 OVERLORD are boss gauntlets with 20/22/24 s windows,
  4/5/5 s calm, 1200/1320/1450 script speed, `BOSS INCOMING` 3 s before start, `BOSS: NAME`
  banner, `BOSS n/3` HUD tag and longer warnings (laser 2.0-2.4 s, mirror 2.0-2.2 s, speed
  zone 2.0 s).
- The full 60-row table (names, target, speed, spawn, multiplier, allowed pool, twists, tips,
  gauntlet scripts) is typed in `src/game/levels.ts`.

### Mechanics

| Code | Name | First level | Behaviour |
| --- | --- | --- | --- |
| MG | Moving gap | L3 | Full-width wall, gap 280 / 265 / 250 / 240 by level band, centre starts 500 +-150 and moves 180 u/s bouncing inside the field margins. |
| BN | Bouncing hazard | L5 | Falls at 1.0v to y=560, pauses 0.10 s, rises to y=420 in 0.35 s, pauses 0.05 s, falls again at 1.15v. x is fixed and shown from spawn; max 2. |
| LS | Laser sweep | L7 | Beam 100 wide, sweeps at 380 u/s (2.89 s crossing), 1.1 s amber dashed warn column with countdown bar and direction arrow. Max 1. |
| SP | Splitting hazard | L9 | Block 200 wide at 0.9v; at y=400 splits over 0.45 s into two 70-wide children at centre +-110, leaving a 150 gap; children fall at 1.0v. |
| GT | Gauntlet | L10, 20, 30, 40, 50, 60 | Scripted 3-wave rush (see below); no random spawns, no tokens. |
| CG | Collapsing gap | L12 | Wall with a fixed gap 240-300 and a closing gap 260-280; from y=150 the closing gap shrinks to 0 over 1.2 s. |
| HM | Homing mote | L14 | Falls at 0.55v, steers toward orb x up to 125 u/s with 0.35 s lag, locks x at y=520 and falls at 0.8v. Max 1. |
| FN | Rotating fan | L21 | Hub x 470-530 at y=600, three 40-wide 320-long arms at 90 deg/s for 3.2 s; 1.2 s ghost warn; safe outside hub +-360. |
| MF | Mirror flip | L23 | WG/DG walls flip `x -> 1000 - x` at y=300 over 0.6 s; ghost final layout and curved arrows from spawn; 8 s cooldown. |
| SZ | Speed zone | L25 | Lane 180 wide turns amber for 4.0 s; free hazards inside fall at 1.35x; 1.5 s amber chevron warn; no walls during SZ. |

Fairness rules apply on every level: at most 7 hazards, gaps >= 230 (double gaps >= 220),
reachable safe-lane movement between spawns, at least 0.60 s visible warnings, one new mechanic
per intro level alone for its solo window first, and no unavoidable wall.

**Documented deviation from the spec:** the spec's laser is a 100-wide beam sweeping 380 u/s
across the full field (2.89 s). A full-width sweep is mathematically undodgeable in a 1D lane
game, so the implemented beam stops 160 units short of the far wall (sweep centre ends at x=790
for a left-to-right sweep and x=210 for right-to-left), leaving a 160-unit safe lane on the far
side. Width 100, the 1.0 s warning, 380 u/s sweep speed and the scripted gauntlet sweep timings
are unchanged.

### Gauntlets

Random spawns stop and the field is cleared at the end of the window; the HUD shows a 3-pip
tracker and a `GAUNTLET n/3` tag, and a `GAUNTLET` banner opens the rush. Spawner off at 10.5 s
(L10/L20) and 12.8 s (L30), so the last spawn is at least 2.2 s before the window ends.

- **L10 GAUNTLET I** (12 s window, 2 s calm, speed 455): MG 280@400, PR@560, MG 280@440, LS left
  (warn 4.0-5.0, sweep 5.0-7.4) + SG x=760, BN x=350, SP@560, WG 280@560.
- **L20 GAUNTLET II** (12 s window, 2 s calm, speed 675): CG fixed 300@380 + closing 280@640,
  BN x=400, PR@560, LS right (warn 4.0-5.0, sweep 5.0-7.4) + SG x=240, FS lane 220, DG 280@320
  and 680.
- **L30 REDLINE GAUNTLET** (15 s window, 3 s calm, speed 1000): MG 230@380 lateral 90 u/s
  range +-60, MF 240@260/620 flipping to 740/380, SZ x=700 (2.4-6.4), PR@700, LS left (warn
  4.6-5.6, sweep 5.6-8.1), HM, CG fixed 240@620 + closing 240@380, SZ x=300 (8.6-12.6), SP@300,
  DG 230@380 and 680.
- **L40 BOSS GATEKEEPER** (20 s window, 4 s calm, speed 1200, 10 entries, clear margin 2.6 s):
  MG 320@360, LS left (warn 2.0 s, sweep 2.6 s) + SG, PR@560, DG 300@280/720, SP@500, BN x=320,
  CG fixed 300@340 + closing 280@660, HM, PR@500.
- **L50 BOSS WARDEN** (22 s window, 5 s calm, speed 1320, 11 entries, clear margin 2.2 s): MG
  300@360, LS left (warn 2.2 s) + SG, PR@500, MF 300@280/720 preview 2.0 s flip 0.8 s, SZ x=700
  (warn 2.0 s, 4 s) + SG, SP@300, DG 300@300/700, CG fixed 300@640 + closing 280@340, PR@500.
- **L60 BOSS OVERLORD** (24 s window, 5 s calm, speed 1450, 13 entries, clear margin 2.4 s): MG
  320@360, LS right (warn 2.4 s) + SG, DG 300@280/720, MF 300@280/720 preview 2.2 s, SZ x=300
  (warn 2.0 s, 4 s) + SG, PR@640, CG fixed 300@340 + closing 280@660, LS left (warn 2.4 s) + SG,
  SP@500, PR@500.

### Cards and HUD

- **Intro card:** `LEVEL 7 · LASER LINE`, `SURVIVE 37 s`, `NEW: LASER SWEEP` + line, optional
  `ENDS WITH A GAUNTLET · 3 WAVES` (bosses: `ENDS WITH A BOSS · LONG TELEGRAPHS`), star line
  `1 CLEAR · 2 3,945 · 3 5,354`, `BEST 9,250`, `PLAY` and `BACK`.
- **In-play HUD:** countdown (`37 s`), time bar with red hatched last 12 s (15 s at L30),
  `LEVEL N · NAME`, 3-pip gauntlet tracker inside gauntlet levels, `GAUNTLET n/3` (bosses
  `BOSS n/3`) tag during the rush, pause button `II`, and banners `LASER INCOMING`, `FAN INCOMING`,
  `MIRROR`, `SPEED ZONE`, `BOSS INCOMING`, `BOSS: NAME`, `COLLAPSING GAP`.
- **Clear card:** `LEVEL CLEAR`, level name, stars, `SCORE · BEST · NEW BEST`, `UNLOCKED — NEXT
  LEVEL: ...` or `UNLOCKED — <reward>`, reward line, spark payout, `NEXT LEVEL / REPLAY / LEVELS`
  (NEXT LEVEL hides after L60; `ALL 60 LEVELS CLEARED`).
- **Fail card:** `RUN OVER`, `LEVEL 7 · 31 s / 37 s`, `SCORE 6,800 · BEST 12,450`, an optional
  `+25 SPARKS · DAILY BONUS` line when the daily bonus pays, a gold-goal shortfall line, one tip
  line and `TRY AGAIN / LEVELS`. No ad-continue offers.

### Campaign rewards and save

`neonDodge.campaign` holds
`{ version, levels: { "1": { cleared, stars, best } }, unlockedCosmetics, achievements, daily }`
and uses the same read-merge-write layer as the main save: merged clears, per-level max stars
and best, union of unlocked cosmetics and campaign daily dates. `Game` exposes the next-pass hook
`onLevelClear(level, stars)`; it is called after the clear is saved and errors are caught.

- **Currency:** **SPARKS** is the only currency name used in the interface, rules and toasts. First clear
  pays +20, each new star +10, replays pay 0 (total 1,500 across the campaign), and the first
  campaign run of the day with score >= 5,000 pays +25 once (on a clear or a fail). A failed run
  saves the level best only (no stars, no clear) and the fail card shows the sparks it paid.
- **Level-only rewards** (free, granted on first clear, shown once on the clear card):
  **NEON VOID** theme (L10), **VOLT** skin (L15), **AURORA** skin (L20), **EMBER DUSK** theme
  (L25), **NOVA** skin (L30).
- **Level-locked shop skins:** Classic Cyan start, Ember clear L3, Violet Pulse L6, Toxic Lime L9,
  Solar Gold L12, Panda L15, Magma L18, Ice White L21, Prism L24, Star L27. Locked items show
  `CLEAR LEVEL N` and cannot be bought or equipped until that level is cleared; already-bought
  skins stay owned (including after a campaign reset). Volt, Aurora and Nova are level-only and
  free once unlocked; NEON VOID and EMBER DUSK are level-only themes.
- **Reduce Motion:** mirror flips become a 0.2 s crossfade, power tokens stop bobbing and
  spinning, and the existing no-shake / no-particles rules also apply to campaign runs. Reduce Motion can be
  set to follow the device automatically or overridden in SETTINGS.

Pattern mix by time (basic / wall / stream / advanced): 0 s 100/0/0/0, 60 s 50/22/18/10,
120 s 30/22/25/23, 240 s 14/22/28/36. New patterns and their first time:

- **Fast stream** (30 s): 4 to 6 blocks in one lane, spacing 0.42 s down to 0.30 s.
- **Shrinking wall** (60 s): gap 260, -10 per level, floor 220.
- **Double-gap wall** (90 s): two gaps of at least 220 with a divider of at least 180; the nearest
  gap is within 300 of the orb.
- **Drifting wall** (120 s): a wall that slides sideways at up to 120 units/s, at most 110 units
  of drift.
- **Diagonal stream** (135 s): 4 to 5 blocks 0.34 s apart, stepping 60 to 90 units sideways.
- **Corridor cluster** (165 s): 3 to 5 blocks with one gap of at least 240, centred within 260 of
  the orb.

## SETTINGS

**SETTINGS** is reachable from the menu, the pause card and the game-over card and returns to
the card it came from (the close X and BACK both work; Esc closes it). Every control has a touch
target of at least 44 x 44 px, is keyboard reachable, saves in the safe save layer and applies
live. The card has a scrolling body so it never overflows the page at 768 x 1024 or 1024 x 768.

- **Sound:** ON/OFF toggle plus a volume slider 0–100 (shown as a number). The existing sound
  preference stays in `neonDodge.save.sound`; the old `neondodge.sound.v1` key is still migrated
  once and removed. Master gain is `0.5 x volume / 100`.
- **Ball speed:** slider 60%–140% (step 1, default 100%, shown as `100%` and stored as
  `ballSpeed`). It scales key/pad steering speed only (900 x percent/100 units/s, 540–1260);
  drag steering still follows the finger. It never touches hazard speed, spawn interval or the
difficulty curve. Applied live, including after a reload.
- **Controls:** **DRAG** (default: drag anywhere; touch pads still auto-show on touch devices),
  **PADS** (pads always shown, field dragging off) or **KEYS** (keyboard only; pads hidden and
  dragging off). Keyboard steering always works. **LEFT-HANDED PADS** swaps the two pads
  (`row-reverse`) and is remembered.
- **Screen shake:** **OFF** (0x), **LOW** (0.4x) or **FULL** (1x), scaling the renderer shake.
- **Reduce motion:** ON/OFF switch whose default follows the system
  `prefers-reduced-motion` media query (`reduceMotion: null` in the save). An explicit choice
  overrides the system; while on auto the game follows live media-query changes. It drives the
  engine, renderer, UI and `#app[data-reduce-motion]` CSS rules.
- **Haptics:** ON/OFF switch. When `navigator.vibrate` is unavailable the switch is disabled and
  the hint reads `Not supported on this device.` Small taps fire on shield pickup, smash,
  achievement unlock and death when enabled.
- **Reset progress:** the first tap only opens a confirm (`RESET ALL PROGRESS?`) and never
  clears anything; confirm choices ignore input for 350 ms and ignore any click pressed before
  the confirm opened. **CANCEL** closes it. The confirm states both paths: **KEEP** keeps
  sparks and bought skins, clears campaign levels, stars, level-only rewards, daily dates,
  achievements, best score (including the `neonDodge.best` mirror), leaderboard name and the
  local leaderboard rows for that name; it removes level-only skins/themes and reverts a
  level-only selection/theme to classic/midnight. **FULL** erases sparks, bought skins,
  level-reward cosmetics, themes and all local scores, resets owned skins to Classic Cyan and
  skin/theme to defaults. Both paths keep every preference setting. A normal reset does not
  instantly re-unlock Spark Saver from kept sparks; the achievement stays cleared until the
  next real earn.

## ACHIEVEMENTS

**ACHIEVEMENTS** on the menu opens the achievements screen. The header shows `N/16 UNLOCKED`.
All 16 slots are always listed: each has a badge icon, name, rule and spark value; locked slots
show a dashed lock badge and `LOCKED · rule · +N SPARKS`, unlocked slots show a gold star badge
and `UNLOCKED YYYY-MM-DD · +N SPARKS`. Every slot has content so an empty one never looks like
a bug. The grid is two columns (one column on very narrow screens) and fits both iPad layouts.

| id | Name | Rule | Sparks |
| --- | --- | --- | --- |
| `first_light` | First Light | clear L1 | +10 |
| `clean_exit` | Clean Exit | 3 stars on any level | +20 |
| `campaign_10` | Gauntlet Breaker | clear L10 | +30 |
| `halfway` | Halfway | clear L15 | +40 |
| `gauntlet_runner` | Gauntlet Runner | clear L20 | +50 |
| `redline` | Redline | clear L30 | +100 |
| `stars_30` | Star Collector | 30 stars | +40 |
| `stars_60` | Star Master | 60 stars | +80 |
| `perfect_10` | Perfectionist | 3-star 10 levels | +60 |
| `no_shield` | Bare Orb | clear any level without a shield | +20 |
| `star_hunter` | Star Hunter | 25 stars in one run | +25 |
| `bombardier` | Bombardier | 5 hazards with one Bomb | +20 |
| `ghost_walker` | Ghost Walker | 10 hazards in one Ghost | +20 |
| `marathon` | Marathon | 240 s in Infinite | +40 |
| `redline_diver` | Redline Diver | reach REDLINE in Infinite | +50 |
| `shard_saver` | Spark Saver | hold 500 sparks | +20 |

Unlock rules fire from real game events only, never from timers: recorded level clear outcomes
(level, stars, shield picked up during the level), cumulative campaign stars and 3-star level
count after a clear, bonus-star pickups in one run, a Bomb event whose `cleared >= 5`, the 10th
unique hazard passed during one Ghost activation (tracked in the engine), the live Infinite
clock at 240 s and reaching REDLINE (level 6, 210 s), and the held spark balance crossing 500
on a spark balance update. Each unlock is read-merge-write in `neonDodge.campaign.achievements` as
`{ [id]: { at, date, claim? } }`, then read back before sparks are credited, so a rule firing
again, a replay, a second tab or a reload can never unlock or pay twice. The spark reward is
paid once through `save.earnSparks` (the existing spark path and 1,000,000,000 cap) and the
record survives reloads and merges. Campaign achievement merging unions both saves and keeps
the earliest unlock; only the tab whose claim is still stored credits and toasts.

On unlock a small toast appears at the top of the playfield: it is stacked below the whole HUD
(bar, pills and campaign strip) and far above the orb, has `pointer-events: none`, stacks up to
3 and fades out after 3.2 s. Toasts never draw over a card: unlocks while a card is open are
held and shown on the menu or in gameplay. With Reduce Motion the toast fades only (opacity
transition, no slide or loop animation).

## Shop and sparks

**SHOP** on the start screen, the pause card and the game-over card opens the skins overlay (in the
same card style) and returns to the same card. Sparks are earned only by playing:

- about 5 per 100 score (`floor(score / 18)`)
- 3 per shield-smashed hazard
- 10 for a new best score
- 5 for the first completed run of each day (never twice for the same date)

A run under 100 score pays nothing, and one run never pays more than 150 sparks. The shop hint,
the game-over breakdown and this list use the same numbers. The balance is kept inside the save
object and shown with thousands separators on the menu, in the shop and on the end screen. Thirteen
orb skins (the ten spark-bought skins are also gated by campaign level; the last three are free
level-only rewards):

| Skin | Sparks | Campaign unlock | Look |
| --- | --- | --- | --- |
| Classic Cyan | 0 | Start | The classic cyan orb. |
| Ember | 40 | Clear L3 | Red / orange with a fiery trail |
| Violet Pulse | 60 | Clear L6 | Purple orb and halo |
| Toxic Lime | 100 | Clear L9 | Bright green |
| Solar Gold | 110 | Clear L12 | Gold orb with a sunny shimmer |
| Panda | 120 | Clear L15 | White panda orb with dark ears, eye patches, nose and paws |
| Magma | 140 | Clear L18 | Dark obsidian core with a molten orange rim |
| Ice White | 160 | Clear L21 | Cold white light |
| Prism | 250 | Clear L24 | Cycling rainbow hue |
| Star | 400 | Clear L27 | White-gold orb with a sparkling trail |
| Volt | Free | Clear L15 | Yellow orb, white core, zigzag trail (static with Reduce Motion) |
| Aurora | Free | Clear L20 | Hue cycles over 6 s; fixed gradient with Reduce Motion |
| Nova | Free | Clear L30 | White-gold orb with a 6-point flare |

A locked card shows a lock and `CLEAR LEVEL N`; it can be previewed but not bought or equipped,
and the game ignores direct buy/equip calls for it. Already-bought skins stay owned.

Tap a skin tile to preview it (animated swatch plus a large live preview showing its shield ring
tint). With a keyboard, the grid is a listbox with a roving tabindex and `aria-activedescendant`:
arrow keys move across the tiles, Home/End jump to the ends, and Enter or Space equips an owned
skin or buys a locked one. The theme row is a radiogroup: left/right (or up/down) moves between
themes and selects them. Touch behaviour is unchanged. A locked tile shows its price and a shortfall line such as **120 more**; the **BUY · price**
button is disabled and greyed when you do not have enough sparks. Buying deducts the price and
saves the owned list and selection inside `neonDodge.save`. Each skin changes the
core colour, glow, trail/particles and shield ring tint only; hazards, pickups and interface
colours stay the same so gameplay stays clear.

The **Panda** skin is drawn in orb units: white radial body, dark ears, tilted eye patches with no
pupils, nose, two mouth strokes and paws kept inside the body. A soft inner ring marks the true
r=17 hitbox, the ears blink and bounce briefly (skipped in the first second of a run and with
reduced motion), and its shield is a violet ring at r=31 with a dark violet halo.

## Power-ups

One token at a time: the first at 12 s, then one every 20 to 26 s. Tokens fall at 180 units/s
with a drawn radius of 24 and a glow radius of 50.4 (`24 x 2.1`). They are collected when the
distance from the orb centre is at most 74 units (`24 + 50.4`, rounded), so the orb edge collects
as soon as it touches the token glow. They are never hazards. Weights: Slow-Mo 17%, Ghost 12%,
Magnet 22%, Double Points 27%, Freeze 9%, Aegis 6%, Bomb 7% (100% total). Timed powers share a
slot; Bomb and Aegis are instant. A new token of the same slot replaces the effect and
refreshes its timer (it never adds time). Both new powers work in Campaign and Infinite.

| Token | Colour | Effect |
| --- | --- | --- |
| Slow-Mo | cyan ring `#00E5FF` | hazards fall at 60% speed for 5 s |
| Ghost | violet `#B26BFF` | no hazard can hit for 4 s; the orb is 50% transparent; the shield does not smash |
| Magnet | lime arc `#9CFF3A` | stars within 220 units fly to the orb at 260 units/s for 6 s |
| Double Points | orange `x2` `#FF8A00` | all points x2 for 8 s |
| Freeze | ice white `#DFF7FF`, snowflake | hazards and lasers stop in place for 2.5 s; a static frost veil tints the field; HUD FREEZE pill |
| Aegis | mint `#2DE2A6`, shield-plus | instant: adds a second shield charge; one shield starts now and the extra charge starts a fresh full shield when it ends; shield pill shows `+1` |
| Bomb | white core, `#FF2E88` ring | instant: clears every hazard, 10 points each, max 100 |

Ghost, Slow-Mo and Freeze cannot overlap: after one ends, the others cannot start for 2 s (a
token of the other kind stays on the field during that lock). Bomb and Aegis are instant and
never take a slot. Aegis sets the active shield to a full timer and stores one extra charge.
The first time each effect appears a short hint names it; the seen list is stored under
`neonDodge.powerHints`.

## Leaderboard

A shared username leaderboard, reachable from the main menu (**LEADERBOARD**) and from the game-over
card (**LEADERBOARD**). It shows the top 20 rows: rank, username, mode (or level on the local
fallback board) and score. The player's own rows are highlighted with a **YOU** tag and scrolled into
view. **ALL TIME** and **TODAY** tabs filter the board; Today uses the UTC date. The footer shows the
player's best rank on the active filter when their row is in the top 20.

- **Name:** asked once on the game-over card in a small inline field (letters, numbers, Chinese
characters, `_` and `-`; max 12, trimmed, checked against a tiny word list, blank is rejected).
Saved under `neonDodge.username`. The field is labelled **SAVE YOUR SCORE** (placeholder
`Enter name`), and the prompt is dismissable (**SKIP**) and never blocks the card: the best score,
sparks and shop still save locally if it is skipped. **CHANGE NAME** on the leaderboard changes it
later.
- **Rank line:** the game-over card shows `RANK 12 · 340 TO TOP 10` (or `RANK 4 · 120 TO RANK 3`,
`RANK 1 · TOP OF THE BOARD`) in the old `#over-extra` slot.
- **Guards:** one submit per run (a second game over or a refresh never writes again), scores are
clamped to `0..1,000,000`, levels to `1..6`, and the client accepts one submit per 20 s (saved in
`neonDodge.lastSubmit`). The server also allows one insert per IP per 3 s. A refused submit still
shows the rank line; the game never shows an error dialog.

### API and providers (one interface, two implementations)

`src/game/leaderboard.ts` holds the board logic and `hosting/leaderboard-rules.js` holds the shared
validation rules used by both the browser and the Worker:

- **Remote:** same-origin Freebuff Sites Worker API backed by D1 (`env.DB`), 2.5 s timeout.
  - `GET /api/scores?period=all|today` returns the top 20 rows sorted by score descending (ties
    older first) as `{rank, name, score, mode, when}` plus `total`. It never returns other fields.
  - `POST /api/scores {name, score, mode}` validates the name, integer score `0..1000000` and known
    mode (`infinite`, `campaign`, `duel`) on the server, inserts
    with a server timestamp and UTC `day`, and returns `{ok, rank, best, rows, total}`.
  - `scores` table: `id`, `name`, `score`, `mode`, `created_at` (epoch ms), `day` (UTC
    `YYYY-MM-DD`), with indexes on `(score DESC, created_at ASC)` and
    `(day, score DESC, created_at ASC)`; `rate_limits` holds the per-IP 3 s guard (see
    `migrations/0001_scores.sql`). The Worker runs the same `CREATE IF NOT EXISTS` schema on the
    first API request.
- **Local fallback:** keeps the top 50 in `localStorage` under `neonDodge.leaderboard`. It is used
  when the browser is offline, or when a request fails or times out. The board then shows a small
  **OFFLINE** tag (the offline tag) and the LEVEL column.

### Tests

`npm run test:unit` runs the shared validation, Worker API (fake D1 via `node:sqlite`) and API
client unit tests. `shots/t14-leaderboard.mjs` checks the browser flows against a mocked API.

## Colour themes

Six background themes are picked inside the shop: four free themes — **Midnight** (default),
**Magenta Dusk**, **Deep Teal** and **Blood Moon** — plus two free level-only themes,
**NEON VOID** (clear L10) and **EMBER DUSK** (clear L25). A theme changes only the backdrop
gradient, the perspective grid colours and the star tint. The choice applies at once and is
saved inside `neonDodge.save`. Locked level-only themes show `CLEAR LEVEL N` and cannot be
selected until they are earned.

## Save data and storage keys

All progress lives in `localStorage`. The save is one versioned JSON object, written with
read-merge-write so two open tabs never overwrite each other:

| Key | What it holds |
| --- | --- |
| `neonDodge.save` | The save object: `{ v: 1, best, sparks, sparksAt, owned, skin, skinAt, theme, themeAt, daily, sound, soundAt, volume, volumeAt, ballSpeed, ballSpeedAt, controls, controlsAt, leftHanded, leftHandedAt, shake, shakeAt, reduceMotion, reduceMotionAt, haptics, hapticsAt, updatedAt }` |
| `neonDodge.campaign` | Campaign save: `{ version, levels: { "1": { cleared, stars, best } }, unlockedCosmetics, achievements: { [id]: { at, date } }, daily }`, merged read-merge-write (merged clears, per-level max stars/best, union of cosmetics, earliest achievement unlock, campaign daily dates) |
| `neonDodge.best` | Plain number mirror of the best score (same value as `save.best`) |
| `neonDodge.hintShown` | First-run drag hint shown |
| `neonDodge.powerHints` | Power-up kinds whose first-time hint was shown |
| `neonDodge.username` | Leaderboard username |
| `neonDodge.leaderboard` | Local leaderboard fallback (top 50 rows) |
| `neonDodge.lastSubmit` | Time of the last accepted leaderboard submit (20 s rate limit) |

Old keys are read once for migration and then removed: `neondodge.best.v1` (the old best key;
`neonDodge.best` is the new one), `neondodge.sound.v1`, `neonDodge.coins`, `neonDodge.skins`,
`neonDodge.skin`, `neonDodge.theme` and `neonDodge.daily`. If both `neondodge.best.v1` and
`neonDodge.best` exist, the higher score wins and only `neonDodge.best` is written.

- **Merge rules:** every write reads storage first, then merges the highest `best`, the union of
  `owned` skins, the newest `sparks` balance, `skin`, `theme`, `sound` and every settings field
  (`volume`, `ballSpeed`, `controls`, `leftHanded`, `shake`, `reduceMotion`, `haptics`) by their
  own timestamps, plus the union of recent `daily` dates. `reduceMotion` is `null` when it follows
  the system and `true`/`false` for an explicit choice, merged by `reduceMotionAt`. An operation (earning, buying, selecting) is applied on top of
  the merged values, so a stale tab never writes back an older value. The balance is ordered by
  `sparksAt` rather than a plain maximum: each write starts from the merged balance, so a purchase
  sticks and two tabs that each buy a skin end with the union of skins and the right balance, even
  when one tab had not refreshed yet. When only earnings differ, the merged balance is the larger
  one plus the new earnings.
- **Other tabs:** a `storage` event listener refreshes best, sparks, skins, theme and sound in open
  tabs at once. A record and its +10 sparks bonus are always checked against the merged best.
- **Death-time commit:** best, sparks, the daily date and the leaderboard submit are written the
  moment the orb dies, not when the game-over card appears. A reload during the death animation
  keeps them. The commit runs once per run.
- **Daily dates:** the save keeps the last 14 paid dates (`daily`). A date that is already in the
  list never pays again, even if the device clock goes back.
- **Balance clamp:** a loaded balance is a finite whole number between 0 and 1,000,000,000, and
  every balance is shown with thousands separators.

## Juice / feel layer (presentation only, capped and safe)

All feedback is presentation only: no game rule, mode, score value, spark value or level curve
changes. Every item has a Reduce Motion version and safety caps.

- **Star collect:** ring 10 → 44u over 220 ms, 8 gold sparks, 880+1320 Hz bell, and a +score number
  that starts 36u above the star, rises 44u, fades over 400 ms and is capped at 6 live numbers.
- **Combo chip:** 5 tiers (cyan, gold, amber, hot pink, violet) in the centred wrapping HUD pills
  row, 160 px wide and kept at the 22 px pill height. It shows the count plus 5 pips, grows +1 on
  a star, near miss, pickup, shield block or bomb, and resets on an unshielded hit or 4 s idle.
  The chip stays hidden at combo 1 and appears from combo 2 upward. An orb trail shows 0–6 nodes
  at 0.22 → 0.06 opacity.
- **Near miss:** ring 12 → 36u at the closest midpoint over 180 ms, 4 cyan sparks and a soft
  1600+2000 Hz tick. No freeze, no flash.
- **Shield hit:** ring 28 → 84u over 320 ms, 10 blue shards (under 400 ms), local blue glow 0.18
  (150 ms up, 200 ms down), 40 ms freeze, 4u shake over 140 ms, glass clang + thud.
- **Power-up pickups:** slow, ghost, magnet, double, freeze, aegis and bomb each have a ring 12 → 56u, 8 sparks in
  the pickup colour, a 30 ms freeze and their own short sound, plus a visible icon cue (Reduce Motion keeps the icon and static ring, with no sparks or freeze).
- **Bomb smash:** ring 24 → 220u over 400 ms, 24 orange/gold sparks, whole-screen glow 0.18
  (150 ms up, 200 ms down, rate-limited to 3 per second), 60 ms freeze, 6u shake over 160 ms and
  a deep boom. One event per bomb token.
- **Level clear:** 1250 ms sequence (1500 ms for 3 stars): 250 ms dim, gold ring 36 → 160u
  (400 ms), banner, 32/16 confetti (40/20 for 3 stars, each under 400 ms), three star pings and a
  final chord on 3 stars, plus a rising arpeggio cue.
- **Game over / NEW BEST:** 1100 ms sequence with 50 ms freeze, 4u shake, pink ring 24 → 140u
  (400 ms), 16 shards (under 400 ms), 250 ms dim, panel fade, score roll and the NEW BEST!
  badge. A gold NEW BEST! chip also shows beside the score during play.

Safety caps:

- No strobe and no full-screen brightness flash; engine flash stays at 0. Spec glows cap at 0.18
  with smooth ease in/out, never pulse, and screen glows are limited to 3 per second. Nothing on
  screen flashes more than 3 times per second.
- Master audio passes through a limiter at -3 dBFS (ratio 20, knee 0, master 0.5); at most 10
  one-shot cues are admitted per second, and the same cue cannot retrigger within 45 ms. Every
  sound has a visible partner.
- Reduce Motion: no zoom, slide, confetti, sparks, shards, projectile particles, trail or flash;
  rings become static outlines fading in place (140–240 ms) and glows are removed. Durations and
  sound cues stay the same and no gameplay cue is removed; numbers stay static, the combo chip
  keeps colour/count/pips, power pickups keep the ring and icon, and the game-over panel and
  badge stay with no count-up.
- Sequences use the DOM FX layer above screens and clean up timers, classes, nodes and scheduled
  sounds on end or interrupt. Pausing, resetting, resizing, rotating, backgrounding or a second
  tab does not leave a stuck freeze, leftover FX or a doubled cue.

Earlier calm juice is kept: score pulse, 500-point milestones, 25–45u near-miss bonus, 8-near-miss
fever window at 2x, level-up ring/label, warm hazards, hue drift and capped edge glow.

## 1v1 WITH A FRIEND (link challenge)

**DUEL A FRIEND** on the modes menu (MODE 03) is a no-backend link challenge: one run each on
the same field. Everything travels in the URL hash `#d/<code>` (never the query string), so a
link works in a fresh browser context and keeps the code out of server logs. Duel runs never
touch the save, best score, sparks, daily bonus, leaderboard, campaign or achievements.

- **Setter flow:** Start my run -> countdown 3-2-1-GO at 0.8 s each with hazards frozen -> run ->
  result `Your score — 42.35 s` with a code box. A run under 1.00 s gives no code:
  `Too short to send. Try again.` Buttons: Copy link, Share… (only when `navigator.share`
  exists), Let them try on this iPad (pass-and-play chaser run on the same code), New field
  (new seed, the tapper plays first).
- **Challenge flow:** opening a link or pasting a code/link into `Have a code?` shows
  `CHALLENGE`, `A friend scored 42.35 s.`, `Beat it on the same field.` and the big target with
  Start run / My own duel. The chaser HUD shows `YOU x.xx s`, `TARGET x.xx s` and a fill bar;
  passing the target turns the target chip green and shows `BEATEN — keep going` for 1 s
  without ending the run.
- **Results:** win (`You win!` / `47.80 s beats 42.35 s.`: Send it back, Copy result, Play solo),
  loss (`Not this time.` / `38.10 s vs 42.35 s.`: Try again, Copy result), draw
  (`You matched it.` / `42.35 s each.`: Try again, Copy result). Send it back makes a new code
  with the same seed, target = the winner's time, roles swap. Try again reuses the same code.
- **Bad codes:** wrong length/characters/target show `That code is not valid. Check the link.`;
  wrong version shows `This code is from another version of the game.` Both have Back.
- **Fairness and simulation:** `src/game/duelSim.ts` is a pure 60 Hz fixed-step simulation
  `stepDuel(state, input)` (one 1000 x 1000 world, orb at y=850). DUEL A FRIEND uses the
  shared QUICK MATCH runtime from the duel-code seed: both clients get the same power-up
  schedule and 19-mechanic stage timeline, while pickups, effects, hazards and timers stay on
  each player's own field. The timeline keeps the 7-hazard cap, gaps of at least 230 (220 for
  double gaps) and warnings of at least 0.6 s. Hazards come from a seeded mulberry32 generator
  that reads only the 16-bit seed and simulation time, never the orb. The render loop
  accumulates real time into fixed steps (cap 15 steps/frame), uses `resyncQuickRun` for
  deterministic catch-up, and renders an interpolated view; the result does not depend on
  display frame rate. Score is survival time in whole centiseconds (two decimals), capped at
  300.00 s (`Max reached`), and counts up over 0.5 s on the result screen. Solo `GameEngine`
  is unchanged.
- **Code:** 40 bits = 5 bytes = 7 base64url chars, no padding. Byte layout: version (8 bits,
  currently 1), seed low, seed high, target low, target high; target is centiseconds 100..30000.
  Example: v1 seed 16170 target 4235 -> `01 2A 3F 8B 10` -> `ASo_ixA`. Links are built from
  `location.origin + location.pathname` (`...#d/<code>`) and stay <= 64 chars (falls back to the
  bare `#d/<code>` hash if needed).
- **Layout:** fixed bands with buttons off the playing field: portrait 768x1024 -> HUD 0-96,
  playfield 96-928, action bar 928-1024; landscape 1024x768 -> HUD 0-64, playfield 64-704, action
  bar 704-768. Pause is 48x48 top right in the HUD. The action bar is inert during a live run and
  has a 0.4 s input lock after a run ends; every button is at least 44x44; the bottom safe-area
  inset is applied to the action bar. The duel world stays fixed, so rotating or resizing pauses
  the run and never moves the orb.
- **Controls:** touch/drag in the playfield, arrows/A/D, P (or Esc) to pause. Pause overlay:
  Resume / Give up. A second touch or palm never steers, and a second touch on Pause is ignored.
  Backgrounding the tab also pauses a live duel.

## Duel and Quick Match power-ups, mechanics and display

**QUICK MATCH** and **DUEL A FRIEND** share one seeded runtime (`src/game/quickRun.ts`).

- **Power-ups:** all seven kinds (Slow-Mo, Ghost, Magnet, Double Points, Freeze, Aegis, Bomb).
  Tokens spawn from the match seed at 4 s, then every 10 s (30 tokens over the 300 s cap) at
  seeded x positions in `[68, 932]`; they fall at 180 units/s and collect at reach 74. Each
  player has its own collection mask and effect timers, so one player collecting a token never
  removes it from the rival's field. Slow, Freeze, Ghost, Aegis and Bomb change only the
  collecting player's field. Slow, Ghost and Freeze never overlap (2 s lock after one ends).
  Magnet pulls the next token in its 6 s window; Double Points doubles survival score; Aegis
  gives a 7.5 s shield plus one extra charge; Bomb clears local hazards and pays no points.
  The score stays under the existing Worker cap; no Worker or leaderboard change.
- **Mechanics:** a seeded 19-code timeline starts its first warning at 8.5 s. Every code
  appears once in teaching order (`SG PR WG MG BN FS CO ST LS SP CG DG HM DR DS CC FN MF SZ`),
  then rotates in seeded full-pool bags; DEEP REDLINE (240 s and later) keeps mixing with a
  0.9 s gap to the 300 s cap. Warnings are at least 0.6 s (0.7-1.5 s per code), active waves
  cost 1-5 hazards, gaps are at least 230 (220 for double gaps; the CG decoy gap closes by
  design while its 280 fixed gap stays open), and hazards are capped at 7. Stage waves, Slow,
  Freeze and Bomb are local to each field.
- **Simulation:** `stepDuel` is a pure 60 Hz fixed-step sim; both clients build the same
  power-up schedule and mechanic timeline from the 16-bit match seed. No `Math.random` or
  clock is used in the sim, schedules or seed choice: duel and Infinite seeds use Web Crypto
  (`getRandomValues`) with a deterministic counter fallback, and the Quick Match seed comes
  from the server handshake. Catch-up uses `resyncQuickRun`, so no token, warning or stage wave
  is skipped; the round cap is exactly 18000 steps / 300.00 s (`centis = 30000`).
- **On-screen display:** the Duel and Quick Match HUD shows effect pills with icon, name,
  countdown and shrinking bar, an `x2` chip while Double Points is on, a shield chip with
  timer and `+N` charge, and a mechanic tag (warning or active) with banner text and progress
  bar. Quick Match shows the `x2` and shield chips in its HUD top row. A token the rival took
  still shows as a dim ghost on your field. The solo HUD power pills now carry the same icons
  and timers.
- **Infinite display:** at DEEP REDLINE the solo HUD shows a small strip with the current phase
  name (`FULL MIX`, `PRESSURE`, `TIGHTEN`, `CROSS CURRENT`, `OVERCLOCK`, `TWIN STREAMS` or
  `GAUNTLET SURGE`) and the active mechanic name; the power-pill row moves down to make room.
  All 19 codes rotate in seeded 30 s phases, and every 5 or 6 phases after 540 s a scripted
  3-wave `GAUNTLET SURGE` runs.
- **Reduce Motion:** warning and surge CSS animations stop; pills and tags fade in place.

## Reduce Motion and accessibility

- Follows the system `prefers-reduced-motion` setting by default, with an explicit ON/OFF override
  in Settings.
- CSS animations (score bump, card/menu entrances, confetti, loops, star pops, ring growth) stop;
  in-canvas pops, particles, shards, trail, glow and shake are skipped. Static rings still fade.

## Develop

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # type-check + production build into dist/
npm run preview  # serve the production build on http://localhost:4173
```

## Structure

```
index.html              page shell, screens, shop overlay and HUD markup
src/style.css           interface styling, themes, animations, safe-area handling
src/main.ts             entry point
src/game/config.ts      tuning constants (gameplay, shop economy, juice)
src/game/types.ts       shared types
src/game/math.ts        math helpers
src/game/storage.ts     localStorage helpers (numbers, booleans, strings, lists)
src/game/audio.ts       procedural Web Audio sound effects (incl. milestone and fever)
src/game/input.ts       keyboard, drag and touch-pad input
src/game/particles.ts   particle system (dots, sparks, shards, rings, confetti, sparkles)
src/game/skins.ts       orb skins: prices and Canvas drawing for orb, glow, shield ring
src/game/themes.ts      background themes: grid colours and star palettes
src/game/spawner.ts     obstacle patterns, fairness check and difficulty curve
src/game/levels.ts      campaign: 30 typed level rows, formulas, stars, rewards, copy
src/game/mechanics.ts   campaign mechanics: MG, BN, LS, SP, CG, HM, FN, MF, SZ + fields
src/game/campaignSave.ts merge-safe campaign store (`neonDodge.campaign`)
src/game/achievements.ts the 16 achievement definitions (ids, names, rules, sparks)
src/game/engine.ts      simulation: movement, collisions, pickups, scoring, milestones, near misses, fever, campaign director, Ghost pass counter
src/game/duelCode.ts    duel link codec (40-bit 7-char base64url, #d/<code> links, validation)
src/game/duelSim.ts     pure 60 Hz fixed-step seeded duel simulation + offline debug helpers
src/game/renderer.ts    canvas renderer: background, sprites, glow, effects, shake scale, duel view
src/game/game.ts        state machine, animation loop, layout, persistence, settings, achievements, shop actions, duel wiring
src/ui/duel.ts          duel screens, HUD, action bar, pause overlay, copy/share
src/ui/ui.ts            DOM screens, HUD, counters, countdown, glows, confetti, achievement toasts
src/ui/shop.ts          shop overlay: animated skin tiles, live preview, buy/equip, themes
src/ui/settings.ts      settings screen controls + two-step reset
src/ui/achievements.ts  achievements screen (16 slots, header counter)
```

Add `?debug` to the URL to expose `window.__neonDodge.debugState()` (score, level, sparks,
owned/selected skins, theme, fever time, grace/mercy timers, the last sparks breakdown, run
counters, particle count, shake and flash, level name and multiplier, speed, interval, powers,
protect lock, tokens, combo and hazard count) plus debug hooks for automated checks:
`debugSetScore(n)`, `debugSetTime(seconds)` and `debugSpawnPower(kind)`, plus leaderboard hooks:
`debugState()` now includes username, board filter/source/rows/me, rate-limit time, last submit
outcome and the game-over rank line; `debugSetUsername(name|null)`, `debugResetBoard()` (clears
the local board and the rate limit) and `debugSetRemote(url, key)` (points the board at a
different REST base, `''` turns it off). Save and commit hooks: `debugState()` also includes
`save`, `saveStored`, `runCommitted`, `runResult`, `today` and `shopReturn`; `debugKill(score)`
ends the run now with a fixed score (death-time commit), `debugMergeSave(patch)` writes a stale
snapshot through read-merge-write and returns the merged save, `debugSyncSave()` refreshes from
storage like a storage event, and `debugSetToday('YYYY-MM-DD'|null)` overrides the daily date for
tests. Campaign hooks: `debugStartLevel(n)`, `debugWin(score?)`, `debugForceMech(code)`,
`debugMergeCampaign(patch)`, `debugSyncCampaign()`, `debugResetCampaign()`, `debugLevelInfo(n)`,
`debugCatalog()`, `debugStars(level, score)` and `debugGod()`; `debugState()` also includes
campaign, campaignStored, campaignSummary, nextLevel, activeLevel, fixedField, fieldRect,
fieldScale, levelDef, gauntlet, mechs, banner, shieldCharges, lastOutcome, onLevelClearHook and
reducedMotion; plus `systemReducedMotion`, `shakeScale`, `moveSpeed`, `audioVolume`, `runStars`,
`ghostPasses`, `shieldUsedThisRun` and `settingsReturn` for settings/achievement checks
(campaign runs use a fixed 1000 x 1000 letterboxed field with the orb at y=850). Feel-layer
hooks: `debugState()` also includes `juice` (engine rings, sparks, glows, freeze, shake, trail,
star numbers, bomb events and last-cue logs), `juiceUi` (combo chip, power icon, sequence state,
FX-layer counts and NEW BEST! chip) and `audio` (limiter/rate stats); plus `debugClearFx()`,
`debugSetCombo(n)`, `debugPlaySound(name)`, `debugResetAudio()` and `debugCancelSequences()`.
Duel hooks: `debugDuelEncode(seed, target)`, `debugDuelRaw(v, seed, target)`,
`debugDuelDecode(text)`, `debugDuelLink(seed, target)`, `debugDuelSetSeed(seed|null)`,
`debugDuelOpen(codeOrLink)`, `debugDuelStart(role, seed, targetCs?)`, `debugDuelSkipCountdown()`,
`debugDuelStep(count, input?)` (steps the live simulation without real time),
`debugDuelOffline(seed, input, maxSteps?, frameDt?)`, `debugDuelCap(seed)` and
`debugDuelEndRun(overrideCentis?)`; `debugState().duel` exposes active, view, role, seed,
targetCs, code, link, centis, time, mode, step, countdownRemainingMs, running,
actionLockRemainingMs, lastCopied, shareCalls, outcome, maxReached, playerX/Y, hazards, field
axes and the duel UI state.

## Performance guards

- Floating labels are capped at 24; the oldest is dropped when a new one arrives.
- Floating-text font strings are cached per rounded size, so no string is built per frame.
- The renderer's sprite cache is capped at 64 entries and evicts the oldest sprite. Sprites are
  rasterised at the current output pixel scale (1–2 px per world unit), and radial halos plus
  background gradients are cached offscreen so frames do not rebuild them.
- The internal render DPR is capped at `min(devicePixelRatio, 2)`, so iPad stays sharp at 2x.
- Particle emission and the live particle cap are trimmed during gauntlet (70%) phases; normal
  play keeps the full budget.
- Shop swatches redraw at about 30 fps; the large preview stays at full rate.
- Feel-layer caps: 6 star score numbers, 6 combo trail nodes, 8 live glows, 32/16 confetti
  (40/20 for 3 stars), 8–24 sparks per event, and one shared FX layer reused between sequences.
  Freeze is capped at 60 ms per event; screen glows at 3 per second.
