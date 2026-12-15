# NEON DODGE

A fast, polished neon arcade survival game for iPad, mobile and desktop. Dodge the red neon
blocks, grab the gold power-ups, earn sparks, unlock orb skins and survive as long as you can.
Built with Vite and TypeScript on a single HTML canvas — no backend, no accounts, no external
assets, no real money.

## Play

- **Touch (iPad / phone):** touch and drag anywhere on the playfield to steer, or hold the
  ◀ / ▶ pads in the bottom corners. The orb follows your finger exactly and holds its place the
  moment you let go — there is no drift and no momentum.
- **Keyboard:** ← → or A / D to steer (Caps Lock and Shift are fine), Esc / P to pause,
  Enter / Space to start or restart.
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
- A bottom-left chip shows `SPEED 1000 · L4 OVERDRIVE · x1.8`, with a speed meter under it that
  fills as the hazard speed rises from 320 to 1040.
- Each active power-up has a small pill in its own colour with a shrinking bar. The pill blinks
  in the last 1.5 s. A short combo chip appears for near misses in a row and hides after 4 s.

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
| 240 s and later | `1040` | `0.50` |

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

## Shop and sparks

**SHOP** on the start screen, the pause card and the game-over card opens the skins overlay (in the
same card style) and returns to the same card. Sparks are earned only by playing:

- about 5 per 100 score (`floor(score / 18)`)
- 3 per shield-smashed hazard
- 10 for a new best score
- 5 for the first completed run of each day (never twice for the same date)

A run under 100 score pays nothing, and one run never pays more than 150 sparks. The shop hint,
the game-over breakdown and this list use the same numbers. The balance is kept inside the save
object and shown with thousands separators on the menu, in the shop and on the end screen. Ten orb
skins:

| Skin | Sparks | Look |
| --- | --- | --- |
| Classic Cyan | 0 | The default cyan orb |
| Ember | 40 | Red / orange with a fiery trail |
| Violet Pulse | 60 | Purple orb and halo |
| Toxic Lime | 100 | Bright green |
| Solar Gold | 110 | Gold orb with a sunny shimmer |
| Panda | 120 | White panda orb with dark ears, eye patches, nose and paws |
| Magma | 140 | Dark obsidian core with a molten orange rim |
| Ice White | 160 | Cold white light |
| Prism | 250 | Cycling rainbow hue |
| Star | 400 | White-gold orb with a sparkling trail |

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

One token at a time: the first at 12 s, then one every 20 to 26 s. Tokens fall at 180 units/s,
are collected within 38 units of the orb centre, and are never hazards. Weights: Slow-Mo 20%,
Ghost 15%, Magnet 25%, Double Points 30%, Bomb 10%. There are two slots, one protective and one
greedy, and both can run together. A new token of the same slot replaces the effect and
refreshes its timer (it never adds time).

| Token | Colour | Effect |
| --- | --- | --- |
| Slow-Mo | cyan ring `#00E5FF` | hazards fall at 60% speed for 5 s |
| Ghost | violet `#B26BFF` | no hazard can hit for 4 s; the orb is 50% transparent; the shield does not smash |
| Magnet | lime arc `#9CFF3A` | stars within 220 units fly to the orb at 260 units/s for 6 s |
| Double Points | orange `x2` `#FF8A00` | all points x2 for 8 s |
| Bomb | white core, `#FF2E88` ring | instant: clears every hazard, 10 points each, max 100 |

Ghost and Slow-Mo cannot overlap: after one ends, the other cannot start for 2 s (a token of the
other kind stays on the field during that lock). Bomb is instant and never takes a slot. The
first time each effect appears a short hint names it; the seen list is stored under
`neonDodge.powerHints`.

## Leaderboard

A shared username leaderboard, reachable from the main menu (**SCORES**) and from the game-over
card (**LEADERBOARD**). It shows the top 20 rows: rank, username, score and level (`L4`). The
player's own rows are highlighted with a **YOU** tag and scrolled into view. **ALL TIME** and
**TODAY** tabs filter the board. The footer shows the player's best rank on the active filter,
even when that rank is below the top 20.

- **Name:** asked once on the game-over card in a small inline field (letters, numbers and `_`
only, max 12, trimmed, checked against a tiny word list, blank is rejected). Saved under
`neonDodge.username`. The prompt is dismissable (**NOT NOW**) and never blocks the card: the best
score, sparks and shop still save locally if it is skipped. **CHANGE NAME** on the leaderboard
changes it later.
- **Rank line:** the game-over card shows `RANK 12 · 340 TO TOP 10` (or `RANK 4 · 120 TO RANK 3`,
`RANK 1 · TOP OF THE BOARD`) in the old `#over-extra` slot.
- **Guards:** one submit per run (a second game over or a refresh never writes again), scores are
clamped to `0..9,999,999`, levels to `1..6`, and only one submit is accepted per 20 s (saved in
`neonDodge.lastSubmit`). A refused submit still shows the rank line; the game never shows an
error dialog.

### Providers (one interface, two implementations)

`src/game/leaderboard.ts` holds the board logic:

- **Remote:** Supabase REST at `/rest/v1/scores` — `POST` on submit, ordered `GET` for each
  filter, 2.5 s timeout. It is switched on when both env vars are set at build time:
  `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (the publishable anon key; put them in a `.env`
  file for local builds or in the build environment for deploys — they are inlined into the
  client bundle, so never use a service key).
- **Local fallback:** keeps the top 50 in `localStorage` under `neonDodge.leaderboard`. It is used
  when the env vars are missing, when the browser is offline, or when a request fails or times
  out. The board then shows a small **OFFLINE BOARD** tag.

### Turn it on with your own free Supabase project

1. Create a free project at supabase.com and open **SQL Editor**.
2. Run this SQL (also in `supabase/schema.sql`):

```sql
create table if not exists public.scores (
  id bigint generated always as identity primary key,
  username text not null check (char_length(username) between 1 and 12),
  score integer not null check (score >= 0 and score <= 9999999),
  level smallint not null check (level between 1 and 6),
  created_at timestamptz not null default now()
);

alter table public.scores enable row level security;

create policy "scores_read_all" on public.scores
  for select using (true);

create policy "scores_insert_all" on public.scores
  for insert with check (true);

create index if not exists scores_rank_idx on public.scores (score desc, created_at asc);
create index if not exists scores_day_idx on public.scores (created_at desc);
```

3. In **Project Settings → API**, copy the Project URL and the `anon` public key.
4. Build with `VITE_SUPABASE_URL=https://YOUR-PROJECT.supabase.co` and
   `VITE_SUPABASE_ANON_KEY=YOUR-ANON-KEY` (or save them as project secrets / build env). Rebuild
   and deploy. Without them the game uses the local board and shows **OFFLINE BOARD**.

## Colour themes

Four free background themes are picked inside the shop: **Midnight** (default), **Magenta Dusk**,
**Deep Teal** and **Blood Moon**. A theme changes only the backdrop gradient, the perspective grid
colours and the star tint. The choice applies at once and is saved inside `neonDodge.save`.

## Save data and storage keys

All progress lives in `localStorage`. The save is one versioned JSON object, written with
read-merge-write so two open tabs never overwrite each other:

| Key | What it holds |
| --- | --- |
| `neonDodge.save` | The save object: `{ v: 1, best, sparks, sparksAt, owned, skin, skinAt, theme, themeAt, daily, sound, soundAt, updatedAt }` |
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
  `owned` skins, the newest `sparks` balance, `skin`, `theme` and `sound` (by their timestamps) and
  the union of recent `daily` dates. An operation (earning, buying, selecting) is applied on top of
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

## Juice (kept calm and safe)

No strobing, no more than 3 flashes per second, and every timed effect stays at or under 400 ms:

- **Score pulse:** the HUD score pops 1.0 → 1.18 → 1.0 in 180 ms, one pop at a time.
- **Milestones:** every 500 points a "500!" text (400 ms) and 12 short particles (300 ms) play
  without pausing the game.
- **Near miss:** slipping past a hazard with a 25–45 unit gap between hitboxes gives a tiny white
  spark burst and +2 score.
- **Fever:** 8 near misses inside 12 seconds open a 4-second window at 2x score (survival, stars,
  smashes and near misses). A steady pink edge glow and the FEVER pill show it; there is no screen
  flash, and the window always ends on its own.
- **Confetti:** 40 coloured pieces in 380 ms on a new best (once per run), and a small pop on every
  shield smash.
- **Level up:** a 0.35 s ring flash on the orb, the level label with its multiplier and a short
  sound. No spawn pause.
- **Combo:** near misses in a row raise a combo counter with a rising pitch. It resets after 4 s
  without a near miss. The combo chip hides after 4 s.
- **Hazards** turn slightly warmer as the level rises, and the grid makes a slow hue drift inside
  the current theme colours.
- **Edge glow:** a soft violet/cyan edge glow that grows slightly with the level and is capped.
- `prefers-reduced-motion` removes the CSS animations (score bump, card/menu entrances, confetti,
  loops) and the in-canvas pops, particles and shake.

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
src/game/engine.ts      simulation: movement, collisions, pickups, scoring, milestones, near misses, fever
src/game/renderer.ts    canvas renderer: background, sprites, glow, effects
src/game/game.ts        state machine, animation loop, layout, persistence, shop actions
src/ui/ui.ts            DOM screens, HUD, counters, countdown, glows, confetti
src/ui/shop.ts          shop overlay: animated skin tiles, live preview, buy/equip, themes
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
tests.

## Performance guards

- Floating labels are capped at 24; the oldest is dropped when a new one arrives.
- Floating-text font strings are cached per rounded size, so no string is built per frame.
- The renderer's sprite cache is capped at 48 entries and evicts the oldest sprite.
- Shop swatches redraw at about 30 fps; the large preview stays at full rate.
