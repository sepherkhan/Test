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
- Your best score, sound setting, sparks, owned skins, selected skin and theme are stored in
  `localStorage`.

## HUD and pause

- The HUD shows the score, a small **BEST** chip under it, the run timer, a sound toggle and
  Pause. The BEST chip pulses once (200 ms, scale 1.0 → 1.12 → 1.0) when the live score first
  passes the stored best, then keeps showing the new best.
- The sound toggle appears on the menu, in the HUD and on the pause card. All three share one
  state and one `aria-pressed` value. The HUD buttons sit in the top bar, so they never take a
  tap from the play area.
- The pause card shows the score, run time and best above its buttons.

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
  spawner still checks that a reachable path exists. Difficulty still rises with time.

## Shop and sparks

**SHOP** on the start screen opens the skins overlay (in the same card style as pause and game
over). Sparks are earned only by playing:

- 2 per 100 score (`floor(score / 50)`)
- 3 per shield-smashed hazard
- 10 for a new best score
- 5 for the first completed run of each day (the local date is stored; no timer is shown)

A run under 100 score pays nothing, and one run never pays more than 150 sparks. The balance is
saved in `localStorage` under `neonDodge.coins` and shown small on the menu, in the shop and on the
end screen. Ten orb skins:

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
saves the owned list (`neonDodge.skins`) and selection (`neonDodge.skin`). Each skin changes the
core colour, glow, trail/particles and shield ring tint only; hazards, pickups and interface
colours stay the same so gameplay stays clear.

The **Panda** skin is drawn in orb units: white radial body, dark ears, tilted eye patches with no
pupils, nose, two mouth strokes and paws kept inside the body. A soft inner ring marks the true
r=17 hitbox, the ears blink and bounce briefly (skipped in the first second of a run and with
reduced motion), and its shield is a violet ring at r=31 with a dark violet halo.

## Colour themes

Four free background themes are picked inside the shop: **Midnight** (default), **Magenta Dusk**,
**Deep Teal** and **Blood Moon**. A theme changes only the backdrop gradient, the perspective grid
colours and the star tint. The choice applies at once and is saved under `neonDodge.theme`.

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
counters, particle count, shake and flash) and `window.__neonDodge.debugSetScore(n)` to force a
score for automated checks.

## Performance guards

- Floating labels are capped at 24; the oldest is dropped when a new one arrives.
- Floating-text font strings are cached per rounded size, so no string is built per frame.
- The renderer's sprite cache is capped at 48 entries and evicts the oldest sprite.
- Shop swatches redraw at about 30 fps; the large preview stays at full rate.
