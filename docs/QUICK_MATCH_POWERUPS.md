# QUICK MATCH POWER-UPS AND LEVEL MECHANICS

This is the reference design for the Quick Match power-ups and stage mechanics feature.
It is piece 1 of 5. Later chats add the stage mechanics, wire everything into the Quick
Match simulation, build the HUD, and verify the result.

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

## 6. Level mechanics (Quick Match stages)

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
- **Seeded stage waves.** At each stage start from L2 on, one scripted stage wave uses an
  existing campaign mechanic and its existing constants from `src/game/mechanics.ts`.
  Stage positions come from a third independent `mulberry32` stream salted from the same
  match seed (hazards, power-ups and stages are three separate streams), so the wave is
  identical for both players and the existing hazard and power-up streams stay unchanged.
  No new art or new mechanics are invented.

| Stage | Time | Code | Wave | Warning |
| --- | --- | --- | --- | --- |
| L2 HEAT | 30 s | MG | Moving-gap wall: height 44 (`MECH.wallH`), gap 280, centre seeded in `[260, 740]`, moves at 180 units/s inside the gap margins (gap/2 + 120 from each wall). | Banner `MOVING GAP` 1.0 s before the wall spawns; the moving gap is visible from spawn. |
| L3 SURGE | 75 s | LS | Laser sweep: side seeded left/right, sweeps at 380 units/s for 2.89 s, stops 160 units short of the far wall (`MECH.laser.safeLane`), leaving a 160-unit safe lane. | 1.1 s amber dashed column with countdown (`MECH.laser.warn`). |
| L4 OVERDRIVE | 120 s | SP | Splitting hazard: centre seeded in `[160, 840]`, falls at 0.9x current speed, splits at y = 400 over 0.45 s into two 70-wide children at centre +-110, leaving a 150 gap; children fall at 1.0x. | Visible from spawn; the split and its 150 gap are shown over 0.45 s. |
| L5 MELTDOWN | 165 s | BN | Bouncing hazard: x seeded in `[60, 940]`; falls at 1.0x to y = 560, pauses 0.10 s, rises to y = 420 in 0.35 s, pauses 0.05 s, then falls at 1.15x. | Visible from spawn and shown from its spawn x. |
| L6 REDLINE | 210 s | HM | Homing mote: x seeded in `[60, 940]`; falls at 0.55x, steers toward the orb x at up to 125 units/s with 0.35 s lag, locks x at y = 520, then falls at 0.8x. | Visible from spawn. |
| L7 DEEP REDLINE | 240 s | FN | Rotating fan: hub x seeded in `[360, 640]`, y = 600, three 40-wide 320-long arms at 90 deg/s for 3.2 s; safe outside hub +-360. | 1.2 s ghost warning (`MECH.fan.warn`). |
| L7 DEEP REDLINE | 270 s | SZ | Speed zone: lane 180 wide, centre seeded in `[160, 840]`, hazards inside fall at 1.35x for 4.0 s; no walls during the zone. | 1.5 s amber chevron warning (`MECH.zone.warn`). |

Stage wave fairness rules (same as the campaign):

- Every stage hazard has a visible warning of at least 0.60 s before it can hit. The
  MG banner (1.0 s), LS column (1.1 s), FN ghost (1.2 s) and SZ chevrons (1.5 s) meet
  this; SP, BN and HM are visible from spawn at the top of the field.
- At most 7 hazards on the field (`DIFFICULTY.maxHazards`). Each wave reserves its cost
  (1 for MG, 2 for SP, 1 for others). At the trigger time, if `hazards.length + cost > 7`,
  the wave waits in 0.1 s steps for room, up to 1.5 s, then is skipped. The decision is a
  pure function of the deterministic hazard list, so both players behave the same.
- No random spawn group starts in the 1.0 s before a stage wave trigger and in the 1.0 s
  after a scripted wave ends. The skipped random group is not moved, so the hazard
  stream is unchanged before and after the solo window.
- Only one stage wave at a time. Never two stage mechanics at once.
- Reachable gaps: all gaps follow the existing fairness rules (double gaps >= 220,
  reachable lane movement, no unavoidable wall). The LS laser keeps its 160-unit safe
  lane; the MG gap moves inside the field margins; the SP gap is 150 wide after the
  split but both children are visible and the split is slow (0.45 s).
- Stage waves never pause the sim or the clock, never grant extra score, and do not
  change the power-up schedule. Bomb clears stage wave hazards on the local field like
  any other hazard.
- If a player dies, the stage timeline of the rival does not change; stage waves keep
  their fixed seed and times.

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

`src/game/quickPowerups.ts` exports:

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

## 9. Verification expectations

This piece adds unit tests in `tests/quickPowerups.test.ts` for: the same seed gives the
same schedule twice; both players get the same schedule and chances; one player
collecting does not remove the pickup for the other; timed effects expire correctly
(including shield recharge, Aegis, Bomb, Magnet pull, protective lock and refresh);
Double Points stays under the existing server score cap; bad seeds, bad times, bad dt,
bad orb values and unknown kinds do not crash.

Later pieces verify in the browser: both players see the same token at the same time;
collecting on one device does not remove the token on the other; the HUD shows the
schedule token, active pills, shield charges and stage name; stage waves have their
warnings and respect the 7-hazard cap; an iPad stays smooth.
