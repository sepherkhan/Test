# QUICK MATCH POWER-UPS AND LEVEL MECHANICS

This is the reference design for the Quick Match power-ups and stage mechanics feature.
Piece 1 adds the power-up core (`src/game/quickPowerups.ts`). Piece 2 adds the full level
mechanic timeline (`src/game/quickMechanics.ts`). Piece 3 wires both into the Quick Match
simulation (`duelSim.ts` and `quickRun.ts`). Later chats build the HUD and visuals, and
verify the result in the browser.

## 1. Facts from the current Quick Match code

- **Round length:** `QUICK.MATCH_MS` is 300,000 ms (300 s) and `QUICK.GRACE_MS` is 15 s
  (`hosting/leaderboard-rules.js`). Both players get the same `startAt` and `endsAt`.
- **Field:** 1000 x 1000 world units, orb centre at y = 850 (`DUEL` in
  `src/game/duelSim.ts`). Hazards always fall down.
- **Simulation:** `stepDuel(state, input)` is a pure 60 Hz fixed-step simulation. Its
  seeded generator reads only the 16-bit `match.seed` and the step count, never the orb.
  Both players get the same field and the same hazard timeline.
- **Scoring:** `quickScoreRateAt(t)` in `src/game/quickRun.ts` uses the real survival
  scoring rules: `(SCORING.baseRate + SCORING.ratePerLevel * (level - 1)) *
  infiniteMultiplierFor(t)`, with `level = levelFor(t)`. Score is survival based only;
  there are no stars, shields or pickups on the duel field today.
- **Server guard:** `maxScoreAt(tMs) = floor(80 * tMs / 1000) + 100`
  (`hosting/leaderboard-rules.js`). A higher score is rejected with `invalid_score`.
  Honest base score at 300 s is 12,212 points. Do not change the Worker.
- **State today:** Quick Match has no power-ups, no pickups and no stage mechanics other
  than the seeded hazard patterns.

## 2. Power-up kinds

Quick Match uses the seven existing solo kinds. No new art, skins, colours or economy are
invented. The HUD chat reuses the existing token colours, icons, ring/spark cue and sounds
from `src/game/renderer.ts`, `src/game/audio.ts` and `src/game/engine.ts`.

Weights come from `POWER.weights` (17 + 12 + 22 + 27 + 9 + 6 + 7 = 100).
Durations come from `POWER` and `SHIELD`.

| Kind | Weight | Duration | Quick Match effect (own field only) |
| --- | --- | --- | --- |
| `slow` | 17% | 5 s | Hazards on your field fall at 60% speed (`POWER.slowFactor`). |
| `ghost` | 12% | 4 s | No hazard can hit you. The shield does not smash while Ghost is on (same as solo). |
| `magnet` | 22% | 6 s | Pulls in the next token: the next power-up that spawns on your field is pulled straight to your orb at 260 units/s (`POWER.magnetSpeed`) and collected when it spawns. If that token is blocked by the protective rule below, the pull fizzles and the token falls normally. |
| `double` | 27% | 8 s | Survival score rate x2 (`POWER.doubleMultiplier`). See the server guard note below. |
| `freeze` | 9% | 2.5 s | All hazard movement on your field stops in place (fall speed and sideways drift). Power timers keep running and tokens keep falling. |
| `aegis` | 6% | instant | Starts a full shield (`SHIELD.duration` = 7.5 s) and stores 1 extra charge (`POWER.aegisCharges`). |
| `bomb` | 7% | instant | Clears every hazard on your field. It pays no points in Quick Match, because Quick Match score is survival only. |

**Magnet note:** Quick Match has no stars to attract, so Magnet is adapted to attract the
next power-up token. The next spawn is about 5 s after a token is collected (spawn
interval 10 s, collection near y = 850 after about 5 s of fall), so it always falls inside
the 6 s Magnet window.

**Double Points and the existing server guard:** two tokens never collect closer than
10 s apart. Double lasts 8 s, so at most 80% of the match after the first collection can
be doubled. Even in the impossible worst case where every token is Double, the score is
at most `1.8 x 12,212 = 21,982`, below `maxScoreAt(300000) = 24,100`. No Worker or
leaderboard change is needed.

**Shield (Aegis):** the shield timer runs whether or not it blocks. A hazard hit while
`shieldTime > 0` is smashed (the hazard is removed on your field only) and gives
`PLAYER.smashGrace` (0.6 s) of grace. It does not shorten the shield timer. When the
shield timer ends with a stored charge, the next charge starts a fresh full shield and
gives 0.6 s of grace. Aegis sets the active shield and one extra charge; it does not add
time to an existing shield timer.

**Timed slots:** `slow`, `ghost`, `magnet`, `double` and `freeze` share the five solo
`PowerSlot`s. A new token of the same slot replaces that effect and refreshes its timer
from the full duration. It never adds time. Bomb and Aegis are instant and never take a
slot.

**Protective rule:** Slow-Mo, Ghost and Freeze never overlap. While one is active, a
different protective kind cannot be collected; the token stays on the field and falls
normally. When a protective effect ends, `POWER.lockSeconds` (2 s) of lock starts and all
three protective kinds are blocked while the lock runs. A token of the same kind may
refresh its own timer while it is active. With the standard schedule (10 s apart) a
protective token is normally gone before the next one can be collected, but the rule is
implemented for short or custom schedules.

No other score source is added. Double Points is the only score change.

## 3. Seed, schedule and fairness

Both players must get exactly the same power-up kinds, positions and times. No device
ever rolls a random power-up.

- **Seed:** the 16-bit `match.seed` already used by `createQuickRun` / `createDuelState`.
  It is normalized the same way: `(Number.isFinite(seed) ? Math.floor(seed) : 0) & 0xffff`.
  A bad seed (NaN, Infinity, negative, fractional, non-number) becomes a safe 16-bit value
  and never throws.
- **Separate random stream:** power-ups use their own `mulberry32` stream, salted from the
  match seed (`QUICK_POWERUP.seedSalt = 0x9e3779b9`, then a 32-bit mix). The duel hazard
  RNG state is never read or advanced by the power-up schedule, so the hazard timeline
  stays exactly as it is today for the same seed.
- **Fixed times:** the first token spawns at **4 s**, then one every **10 s**:
  4, 14, 24, 34, ... up to 294 s. That is 30 tokens for the 300 s match cap. Each player
  gets 3 spawns by 24 s, and 3 pickups are collectible by about 29 s. A typical round gets
  at least 3 power-ups. The timing is identical for both players and never depends on
  the orb.
- **Seeded kind and position:** each spawn picks a kind with `POWER.weights`, then an x
  position uniformly inside `[68, 1000 - 68]` (= 44 + token radius 24 margin from each
  edge). The generator reads only the seed stream, never the orb position, so both players
  get the same kind at the same x at the same time.
- **Token motion:** token radius 24 (`POWER.radius`), spawn y = -44
  (`-(PLAYER.radius + 20)`, same as solo), fall speed 180 units/s (`POWER.fallSpeed`).
  A token is removed once `y - radius > 1050` (field height + 50). It is collectible when
  the distance from the orb centre is at most `POWER.reach` = 74. At y = 850 that gives a
  collection window from about y = 776 to y = 924 (about 0.8 s), so both players have the
  same visible chance to reach it.
- **One at a time:** 10 s spacing is longer than the ~6.1 s a token needs to fall through
  the field, so normally only one token is on a field at a time.
- **No player-dependent rolls:** there is no `Math.random`, no wall-clock read and no
  orb-position term anywhere in the schedule. A different orb path can change whether a
  player collects a token, but never the token's kind, position or time.

## 4. Per-player fields and collection

- Each device creates its own power-up state from the match seed for its own field.
  The schedule is immutable and shared (identical data); the rest of the state is local.
- **Collection is per player.** Each state has its own `taken: boolean[]` mask, one entry
  per schedule token. When a player collects token `i`, only that player's mask is set.
  The token stays on the field for the rival with the same kind, x and time, and the
  rival can still collect it.
- **Effects are per player.** Slow, Ghost, Magnet, Double, Freeze, Aegis and Bomb change
  only the collecting player's own field, orb, shield, hazards and score. The rival's
  hazards, timer and effects never change. Bomb clears only the local hazards. Freeze
  stops only local hazards.
- **Missed tokens:** a token that falls past the bottom is gone for that player only.
  The rival's copy is unaffected.
- **Stage mechanics are shared:** stage waves (section 6) come from the same seed and
  time for both players, so both fields get the same stage hazards. Power-ups never
  alter the stage schedule.

## 5. Active effect state and step contract

The pure module is `src/game/quickPowerups.ts`. It has no DOM, no rendering, no timers,
no `Math.random` and no new dependencies.

State (per player field):

- `seed` - normalized 16-bit match seed.
- `schedule` - shared read-only list of tokens (`index`, `at` seconds, `kind`, `x`,
  `radius`, `fallSpeed`, `spawnY`).
- `taken` - per-player boolean mask (`taken[i]` true once this player collected token i).
- `collected` - number of tokens this player collected.
- `powers` - `{ slow, ghost, magnet, double, freeze }` timers in seconds (0 = off).
- `protectLock` - seconds of protective lock left.
- `shieldTime` - active shield seconds left (0 = no shield).
- `shieldCharges` - stored extra shield charges (0 or 1 from Aegis).
- `graceTime` - seconds of smash grace left.
- `magnetTarget` - schedule index the active Magnet will pull in (-1 = none).
- `events` - reused list of events from the last step; cleared at the start of every
  step so the hot path allocates nothing when there is no event.

Events (`QuickPowerEvent`):

- `{ type: 'collect', index, kind, at, duration, source: 'touch' | 'magnet' }` - emitted
  when this player collects token `index`. `duration` is 0 for Aegis and Bomb.
- `{ type: 'end', kind, at }` - emitted when a timed effect reaches 0.
- `{ type: 'shield-end', at }` - emitted when the last shield charge ends.

Step order (`stepQuickPowerup(state, time, dt, orbX, orbY)`):

1. Clear the event list.
2. Tick down `protectLock`, `graceTime` and `shieldTime`. When the shield ends with a
   stored charge, start the next full shield and add 0.6 s grace; otherwise emit
   `shield-end`.
3. Tick down the five timed slots. An expired effect emits `end`; Slow, Ghost and Freeze
   start the 2 s protective lock; Magnet clears its target.
4. If Magnet is active and its target has spawned, collect that token at its spawn time
   (source `magnet`). If the protective rule blocks it, the pull fizzles.
5. For every untaken, spawned token still on the field, check the orb distance against
   `POWER.reach`. Collect the first matching tokens and apply the kind. A protected token
   stays on the field.
6. Return the same state object.

The sim chat calls this once per fixed 60 Hz step with `time = sim.time`, `dt = 1/60`,
`orbX = sim.player.x`, `orbY = sim.player.y`, and drains `state.events` after the step.
Because `time` comes from the deterministic sim (not the device clock), both players stay
in sync.

Hit resolution for the sim chat (helpers in the module):

- If `quickPowerGhostActive(state)` is true, the hazard passes through and is not removed.
- Else if `quickPowerShieldSmash(state)` returns true, remove the local hazard (shield
  smash) and keep going; the helper sets the 0.6 s grace.
- Else if `state.graceTime > 0`, the hazard passes through.
- Else the hit is fatal as today.
- Hazard movement is multiplied by `quickPowerHazardFactor(state)` (0 during Freeze, 0.6
  during Slow, 1 otherwise).
- The score rate for a step is multiplied by `quickPowerScoreMultiplier(state)` (2 during
  Double, 1 otherwise).
- On a `collect` event with `kind === 'bomb'`, clear the local hazards. On `aegis`, the
  state already has the shield and charge set. On other kinds the state already has the
  timer (or magnet target) set.

Reduce Motion and presentation are the HUD chat's job. They never change the schedule,
collection checks or timers.

## 6. Level mechanics (Quick Match mechanic timeline)

Quick Match uses the existing Infinite stage curve, not a new curve:

| Level | Name | Starts | Multiplier |
| --- | --- | --- | --- |
| L1 | WARM UP | 0 s | x1.0 |
| L2 | HEAT | 30 s | x1.2 |
| L3 | SURGE | 75 s | x1.5 |
| L4 | OVERDRIVE | 120 s | x1.8 |
| L5 | MELTDOWN | 165 s | x2.2 |
| L6 | REDLINE | 210 s | x2.6 |
| L7 | DEEP REDLINE | 240 s | 2.6 + 0.05 per 30 s, capped at 5.0 |

- The level at time `t` is `levelFor(t)`, the multiplier is `infiniteMultiplierFor(t)`,
  and hazard speed / spawn interval stay `speedFor(t)` / `intervalFor(t)` from
  `src/game/spawner.ts`. `duelView` currently computes `min(6, floor(time / 30) + 1)`;
  the sim/HUD chat must use `levelFor(time)` for the HUD level so it matches scoring.
- Stage changes happen at the same match time for both players and never pause the sim.
  The HUD shows `L{n} NAME` and the multiplier, with a stage-up cue that does not block
  play.

### 6.1 Seeded mechanic timeline (`src/game/quickMechanics.ts`)

The scripted mechanics live in `quickMechanics.ts`. The timeline is precomputed once from
`match.seed` through its own salted `mulberry32` stream (`QUICK_MECH.seedSalt =
0x51ed270b`). It never reads or advances the duel hazard RNG and never reads `Math.random`.
Both players get the same events at the same times.

- **Full pool:** all 19 non-gauntlet campaign codes are used: `SG`, `PR`, `WG`, `FS`,
  `CO`, `ST`, `DG`, `DR`, `DS`, `CC`, `MG`, `BN`, `LS`, `SP`, `CG`, `HM`, `FN`, `MF`,
  `SZ`. The campaign code names are kept: `SG` is the single block, `ST` is the shrinking
  gap, `DG` is the double gap, `DS` is the diagonal stream, `DR` is the drifting wall and
  `CC` is the narrow corridor. (`GT` gauntlets are not used.)
- **Opening:** no scripted mechanic before 8.5 s. The first warning starts at 8.5 s.
- **Intro (19 events, one at a time):** fixed teaching order `SG, PR, WG, MG, BN, FS, CO,
  ST, LS, SP, CG, DG, HM, DR, DS, CC, FN, MF, SZ`. Every code appears once before any
  repeat. All 19 codes are seen in a normal round before about 100 s.
- **Mix (after the intro):** seeded shuffle bags of all 19 codes. Each bag contains every
  code exactly once; the first item of a new bag never repeats the previous code. A slot
  gap of 1.2 s follows each event, so mechanics keep rotating and mixing to the end.
- **Deep (240 s and later):** the same full-pool rotation with a 0.9 s slot gap, so the
  late-level mixes use every code up to the 300 s cap.
- **No overlap:** every event has a warning phase `[warnAt, at)` and an active phase
  `[at, end)`. The next event's warning starts after the previous `end` plus the slot gap,
  so only one scripted mechanic is live at once and "one new mechanic at a time in its
  first window" holds by construction. The last event ends at or before 300 s.
- **Sim duties (wired in piece 3):** the timeline does not spawn hazards itself. The
  sim spawns one local wave from the active event's geometry at `event.at` and keeps the
  total hazard list at or below 7 by reserving the next event cost and pruning the
  oldest filler hazards if a slowed earlier wave still occupies too many slots.
  `event.blocksWalls` is true for `LS`, `FN` and `SZ`: while their warning or active
  phase runs, the sim pauses all random spawns (and any active random stream). Stage
  hazards carry a `DuelHazard.q` tag (`code`, `eventIndex`, `part`, `elapsed`, `locked`).

### 6.2 Wave table (all 19 codes)

Geometry comes from the seeded event; constants are reused from `MECH`, `POWER`-style
config and campaign rules. `speed` is `speedFor(at)` at spawn; `speedScale` multiplies it.

| Code | Hazard | Geometry and behaviour | Cost | Warning lead |
| --- | --- | --- | --- | --- |
| `SG` | block | 64x44 single block at seeded x in `[40, 960]`. | 1 | 0.7 s |
| `PR` | pair | Two 88x48 blocks with a 280 gap, centre in `[236, 764]`. | 2 | 0.7 s |
| `WG` | wall | Full-width 44 wall, one 280 gap, centre in `[180, 820]` (same as campaign 280). | 2 | 0.8 s |
| `FS` | stream | 4 blocks (64x44) in one lane, 0.32 s apart. | 4 | 0.7 s |
| `CO` | corridor | 4 blocks with a 240 gap, centre in `[150, 850]`. | 4 | 0.7 s |
| `ST` | shrink-wall | 44 wall, 300 gap shrinks to 230 over 1.2 s once the wall reaches y = 150. | 2 | 0.8 s |
| `DG` | double-gap-wall | 44 wall with two 230 gaps, 320 apart (divider 90); first centre in `[135, 545]`. | 3 | 0.8 s |
| `DR` | drift-wall | 44 wall, 280 gap, centre seeded in `[250, 750]`, drifts at 120 units/s and bounces. | 2 | 0.7 s |
| `DS` | diagonal-stream | 5 blocks (64x44), 0.30 s apart, sideways +/-90 units/s. | 5 | 0.7 s |
| `CC` | narrow-corridor | 4 blocks with a 230 gap, centre in `[150, 850]`. | 4 | 0.7 s |
| `MG` | moving-gap-wall | 44 wall, gap 280 (< 30 s), 260 (< 120 s), 240 after; moves at 180 units/s and bounces inside `[gap/2 + 120, 1000 - gap/2 - 120]`. | 2 | 1.0 s |
| `BN` | bouncer | 64x48, x in `[60, 940]`; falls to y = 560, pauses 0.10 s, rises to 420 in 0.35 s, pauses 0.05 s, falls at 1.15x (campaign `MECH.bouncer`). | 1 | 0.7 s |
| `LS` | laser | 100-wide beam, side seeded, sweeps 2.89 s at 380 units/s; stops 160 short of the far wall (`MECH.laser.safeLane`), safe lane is the far 160. `blocksWalls`. | 1 | 1.1 s |
| `SP` | splitter | 200x44 block at seeded x in `[200, 800]`, falls at 0.9x, splits at y = 400 over 0.45 s into two 70-wide children offset +/-150, leaving a 230 gap; children fall at 1.0x. | 2 | 0.8 s |
| `CG` | collapsing-wall | 44 wall with a fixed 280 gap and a 260 decoy gap 370 away; the decoy closes to 0 over 1.2 s from y = 150. Fixed gap is always open. | 3 | 1.0 s |
| `HM` | homing | 52x52 mote, x in `[60, 940]`, falls at 0.55x, steers at up to 125 units/s with 0.35 s lag, locks x at y = 520, falls at 0.8x. | 1 | 0.8 s |
| `FN` | fan | Hub x seeded in `[470, 530]` (`MECH.fan.hubMin`/`hubMax`), y = 600, three 40-wide 320-long arms at 90 deg/s for 3.2 s. Arms leave at least 150 units safe at each edge; safe radius 360. `blocksWalls`. | 1 | 1.2 s |
| `MF` | mirror-wall | 44 wall, single 280 gap (centre in `[180, 820]`) or two 230 gaps 320 apart; gaps show mirrored and flip to `x -> 1000 - x` over 0.6 s once the wall reaches y = 300 (`MECH.mirror`). Cost 3 for the double variant. | 2 or 3 | 0.75 s |
| `SZ` | zone | 180-wide lane, centre seeded in `[160, 340]` or `[660, 840]`, active 4.0 s; hazards inside fall at 1.35x (`MECH.zone.factor`), no walls. `blocksWalls`. | 1 | 1.5 s |

### 6.3 Fairness rules for the timeline

- **Hazard cap:** event costs are 1, 2, 3, 4 or 5 (maximum 5, always <= 7). Events
  never overlap, so the scripted mechanic contribution is at most 5 on its own. The sim
  must keep its own local hazards plus `event.cost` at or below 7.
- **Warnings:** every event has `warningLead >= 0.6 s`; the table gives the exact lead.
- **Gaps:** single gaps are always >= 230 and double gaps >= 220. `WG` 280, `PR` 280,
  `CO` 240, `CC` 230, `ST` 300 -> 230, `DG` 230 + 230, `DR` 280, `MG` 280/260/240,
  `MF` 280 or 230 + 230, `CG` fixed gap 280 (its second gap is a collapsing decoy that
  may reach 0; the fixed gap stays open), `SP` final gap 230. `SP` uses a split offset of
  150 instead of the campaign 110 so the final gap is 230; this is the Quick Match
  fairness value for the same splitter primitive.
- **Laser and fan:** `LS` keeps the documented campaign 160-unit safe lane on the far
  side. `FN` hub is limited to `[470, 530]` so both field edges keep at least 150 units
  outside the 320-long arms, plus the 360 safe radius warning zone from `MECH.fan.safe`.
- **No unavoidable wall:** every wall-like event has an open fair gap or a safe lane,
  and the warning is visible before the hazard reaches the orb.
- **One new mechanic at a time:** the 19 intro events are unique and sequential; no
  repeat happens until every code has appeared once.
- **Own field only:** the timeline is shared, but the sim applies hazards, slow, freeze
  and collisions per player field. Stage waves never pause the sim or score, and the
  power-up schedule is independent of this timeline.
- **Slow and Freeze (wired in piece 3):** `stepQuickMechanics` modifiers are computed
  from match time at 1x speed. Each local stage hazard tracks its own local active time
  `q.elapsed`, advanced by `dt * quickPowerHazardFactor` (0 during Freeze, 0.6 during
  Slow, 1 otherwise). The sim calls `quickMechGapCentre`, `quickMechGapWidth`,
  `quickMechLaserX`, `quickMechFanAngle` and `quickMechSplitProgress` with that local
  time, so wall gaps, mirror flips, shrink/collapse, laser sweep, fan angle and split
  progress slow or freeze on that player's field only. Stage waves still spawn at the
  shared match-time `event.at`, and a bomb clears that player's local hazards and waves.

## 7. Fairness checklist

1. All power-up events come from the match seed; both players get the same kinds,
   positions and times. No per-device power-up random rolls.
2. Stage waves come from the same seed and the same match times for both players.
3. Schedule never reads the orb, the player position, the device clock or `Math.random`.
4. Every player has the same number of power-up opportunities. One player collecting a
   token never removes it for the other; effects touch only the collecting player's field.
5. Power-up timing gives at least 3 pickups in a typical round: spawns at 4, 14, 24 s,
   collectible by about 29 s, then every 10 s, identical for both players.
6. No new score source except Double Points x2 survival score, proven under the existing
   server cap. No Worker, leaderboard, campaign or solo changes.
7. Same hazard cap, same gaps, same warnings, no unavoidable wall. Stage hazards are
   visible and deterministic.
8. iPad: one small pure module, precomputed 30-entry schedule, boolean mask, reused event
   list, no per-frame allocation when no event happens, no new dependencies.
9. Do not touch collection, shop, loot box/crate, skin data or skin animation files.

## 8. Module API reference (what the next chats use)

### 8.1 Power-up core: `src/game/quickPowerups.ts`

- `QUICK_POWERUP` - timing and field constants: `firstAt: 4`, `interval: 10`,
  `fieldW: 1000`, `fieldH: 1000`, `spawnY: -44`, `edgeMargin: 44`, `cullY: 1050`,
  `seedSalt`.
- `QUICK_POWER_KINDS`, `QUICK_POWER_SLOTS`, `QUICK_POWER_DURATION` - the seven kinds,
  the five timed slots and the duration per kind (0 for Aegis and Bomb).
- `normalizeQuickPowerSeed(seed)` - safe 16-bit seed.
- `isQuickPowerKind(kind)` - true for the seven valid kinds.
- `quickPowerupSchedule(seed)` - deterministic `QuickPowerSpawn[]` from the seed.
- `createQuickPowerupState(seed)` - one player's field state (schedule included).
- `quickPowerY(spawn, time)` / `quickPowerActive(spawn, time)` - token position and
  live check from the schedule and match time.
- `stepQuickPowerup(state, time, dt, orbX, orbY)` - advance timers, magnet pull and
  collection; returns the same state; fills `state.events`.
- `quickPowerGhostActive(state)` - true while Ghost is active.
- `quickPowerHazardFactor(state)` - 0 during Freeze, 0.6 during Slow, 1 otherwise.
- `quickPowerScoreMultiplier(state)` - 2 during Double, 1 otherwise.
- `quickPowerShieldSmash(state)` - true when a shield absorbs a hit; sets grace to 0.6 s.

Types: `QuickPowerSpawn`, `QuickPowerEvent`, `QuickPowerupState`.

### 8.2 Level mechanics: `src/game/quickMechanics.ts`

- `QUICK_MECH` - timeline constants: `firstWarnAt: 8.5`, `introGap: 0.9`,
  `mixGap: 1.2`, `deepGap: 0.9`, `deepStart: 240`, `maxHazards: 7`, `minGap: 230`,
  `minDoubleGap: 220`, `minWarning: 0.6`, `fieldW: 1000`, `fieldH: 1000`,
  `matchSeconds: 300`, `laserSafeLane: 160`, `maxEvents: 120`, `seedSalt`.
- `QUICK_MECH_CODES` (all 19 codes) and `QUICK_MECH_INTRO` (teaching order).
- `quickMechTimeline(seed)` - deterministic `QuickMechEvent[]` from the match seed.
- `createQuickMechState(seed)` - one player's cursor, phase fields and reusable
  `modifiers` block, with the shared timeline included.
- `stepQuickMechanics(state, time, dt)` - update the cursor, phase, warning and active
  progress, transition flags (`warned`, `started`, `ended`) and the `modifiers` block
  from `time`; returns the same state; no allocations.
- State fields to read every frame: `phase` (`idle | warning | active`), `event`,
  `index`, `nextEvent`, `nextIndex`, `warning`, `active`, `warnRemaining`,
  `activeRemaining`, `progress`, `warned`, `started`, `ended`, `modifiers`.
- `modifiers` fields: `code`, `hazard`, `phase`, `warning`, `warnAt`, `at`, `end`,
  `warningLead`, `cost`, `blocksWalls`, `speed`, `speedScale`, `x`, `count`,
  `gapCentre`, `gapWidth`, `gap2Centre`, `gap2Width`, `gapMin`, `gapMax`, `shrink`,
  `split`, `laserX`, `laserDir`, `safeLaneX`, `safeLaneWidth`, `fanHubX`, `fanAngle`,
  `fanSafeRadius`, `zoneX`, `zoneWidth`, `zoneFactor`, `zoneActive`, `mirrorFlip`,
  `mirrorFlipped`, `warnRemaining`, `warnProgress`, `activeProgress`.
- `quickMechGapCentre(event, elapsed, gapIndex?)` and
  `quickMechGapWidth(event, elapsed, gapIndex?)` - current gap geometry at a hazard's
  local elapsed seconds (index 1 for the second gap of DG/CG/MF).
- `quickMechMirrorFlip(event, elapsed)` / `quickMechMirrorFlipped(event, elapsed)` -
  MF flip progress 0..1 and flipped flag.
- `quickMechShrinkProgress(event, elapsed)` - ST/CG trigger progress 0..1.
- `quickMechSplitProgress(event, elapsed)` - SP split progress 0..1.
- `quickMechLaserX(event, elapsed)` - beam x at active elapsed seconds.
- `quickMechFanAngle(event, elapsed)` - fan arm angle in radians.
- `quickMechPhaseOf(event, time)` - `idle`, `warning` or `active` for one event.
- `quickMechSpeedFactorAt(state, x)` - 1.35 inside the active SZ lane, else 1.
- `quickMechBlocksWalls(state)` - true while LS, FN or SZ is warning/active.

Types: `QuickMechCode`, `QuickMechHazard`, `QuickMechTier`, `QuickMechPhase`,
`QuickMechGap`, `QuickMechEvent`, `QuickMechModifiers`, `QuickMechState`.

### 8.3 Quick Match wiring: `duelSim.ts` and `quickRun.ts`

- `createQuickRun(seed)` - creates a `QuickRun` whose `sim` has a non-null `quick`
  runtime with the seeded power-up state, mechanic state and stage waves.
- `stepQuickRun(run, input)` - steps the 60 Hz sim, drains local power-up effects
  (Ghost, Freeze, Slow, Magnet, Double, Bomb, Aegis, shield smash) and adds survival
  score; Double Points multiplies the score rate by 2.
- `resyncQuickRun(run, targetSteps, input, maxStepsPerCall = 7200)` - deterministic
  catch-up after a pause, reconnect or poll resync. Replays every fixed step from the
  current step to the target (bounded per call so the UI can spread a long catch-up
  over frames) and never skips a token, warning or stage wave.
- `DuelSimState.quick: QuickDuelRuntime | null` - QUICK MATCH and DUEL A FRIEND both use
  the shared `QuickRun` wrapper and seed runtime. `createQuickDuelState(seed)` creates a
  quick-enabled state, `createDuelState(seed, true)` does the same. `createDuelState(seed)`
  stays unchanged for legacy callers and leaves `quick` null.
- **DUEL A FRIEND wiring:** the duel code seed seeds `createQuickRun(seed)` for both clients,
  so both build the same power-up schedule and 19-mechanic timeline. Pickups, effects,
  hazards and score multipliers stay on each player's own field. Pause and catch-up use
  `resyncQuickRun` and the shared 300 s cap ends on the exact step.
- `QuickDuelRuntime`: `powerups` (`QuickPowerupState`), `mech` (`QuickMechState`),
  `waves` (`QuickWave[]`), `lastEventIndex`.
- `DuelHazard.q?: QuickHazardMeta`: `code`, `eventIndex`, `part`, `elapsed`, `locked`.
  `duelView` keeps this tag on viewed hazards so the HUD chat can style each stage
  hazard (walls are already split into segment rectangles with open gaps; `LS` is a
  full-height beam; `FN` is the hub marker; `SZ` is a zero-height lane marker).
- `DuelView.quick?: QuickDuelView`: `powerups`, `mechanics`, `scoreMultiplier`,
  `hazardFactor`, `events` (last step's `QuickPowerEvent[]`) and `tokens`
  (`QuickTokenView[]`: `index`, `kind`, `x`, `y`, `radius`, `at`) for the untaken
  tokens currently on this player's field. The HUD chat can also read
  `view.quick.mechanics.modifiers` for warning/banner/phase data.
- `DuelView.level` uses `levelFor(time)` for QUICK MATCH and DUEL A FRIEND runs
  (including DEEP REDLINE); legacy `createDuelState(seed)` runs keep their old level value.
- Round cap remains `DUEL.maxSteps` / `DUEL.maxCentis` (300.00 s). Double Points only
  changes the local score rate; the server limit (`maxScoreAt`) is unchanged.

## 9. Verification expectations

Piece 1 adds unit tests in `tests/quickPowerups.test.ts` for: the same seed gives the
same schedule twice; both players get the same schedule and chances; one player
collecting does not remove the pickup for the other; timed effects expire correctly
(including shield recharge, Aegis, Bomb, Magnet pull, protective lock and refresh);
Double Points stays under the existing server score cap; bad seeds, bad times, bad dt,
bad orb values and unknown kinds do not crash.

Piece 2 adds unit tests in `tests/quickMechanics.test.ts` for: the same seed gives the
same timeline twice; the full 19-code pool appears and keeps rotating across a 300 s
round (intro, mix and deep tiers); every mechanic warns before it acts and the phase
step is correct; hazard costs, gaps, double gaps, laser safe lane, fan edges and
non-overlap respect the fairness limits; timeline values are finite and in range;
moving/shrinking/collapsing/mirror/laser/fan/zone/splitter modifiers are correct; bad
seeds, bad times, bad `dt` and malformed inputs do not crash.

Piece 3 adds wiring tests in `tests/quickWiring.test.ts` for: same seed gives identical
power-up schedules, mechanic timelines and stage events for both players; collecting a
token on one side leaves it for the other; all seven kinds appear in seeded schedules;
Double Points doubles the score rate, expires and stays under `maxScoreAt`; Slow,
Freeze, Ghost, shield smash, grace, Bomb and Aegis work on the local field only; every
one of the 19 mechanics changes the wired hazard state correctly; Slow and Freeze scale
stage helper geometry on one field only; the 7-hazard cap and warning-before-active hold
through a full 300 s round; 0 s and 300 s boundaries are safe; and bounded resync catch-up
matches a continuous run with no missed events.

Later pieces verify in the browser: both players see the same token and stage mechanic
at the same time; collecting on one device does not remove the token on the other; the
HUD shows the schedule token, active pills, shield charges, stage name and warning
banner; stage mechanics respect the 7-hazard cap and their warnings; an iPad stays
smooth.
