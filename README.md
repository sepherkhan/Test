# NEON DODGE

A fast, polished neon arcade survival game for iPad, mobile and desktop. Dodge the red neon
blocks, grab the gold power-ups, earn sparks, unlock orb skins and survive as long as you can.
Built with Vite and TypeScript on a single HTML canvas — no backend, no accounts, no external
assets, no real money.

## Play

- **Touch (iPad / phone):** touch and drag anywhere on the playfield to steer, or hold the
  ◀ / ▶ pads in the bottom corners.
- **Keyboard:** ← → or A / D to steer, Esc / P to pause, Enter / Space to start or restart.
- Score rises while you survive. Gold **stars** add +250 points. Gold **shield** tokens give
  7.5 seconds of protection that smashes hazards on contact (+25 points each).
- Your best score, sound setting, sparks, owned skins, selected skin and theme are stored in
  `localStorage`.

## Shop and sparks

**SHOP** on the start screen opens the skins overlay (in the same card style as pause and game
over). Sparks are earned only by playing:

- +1 per 100 score
- +2 per shield-smashed hazard
- +5 for a new best score

The balance is saved in `localStorage` under `neonDodge.coins`. Ten orb skins (0–400 sparks):

| Skin | Sparks | Look |
| --- | --- | --- |
| Classic Cyan | 0 | The default cyan orb |
| Ember | 15 | Red / orange with a fiery trail |
| Violet Pulse | 30 | Purple orb and halo |
| Toxic Lime | 45 | Bright green |
| Solar Gold | 60 | Gold orb with a sunny shimmer |
| Ice White | 80 | Cold white light |
| Magma | 110 | Dark obsidian core with a molten orange rim |
| Prism | 140 | Cycling rainbow hue |
| Panda | 180 | White orb with black ears, eye patches and limbs |
| Star | 240 | White-gold orb with a sparkling trail |

Tap a skin tile to preview it (animated swatch plus a large live preview showing its shield ring
tint). A locked skin shows **BUY · price**; the button is disabled and greyed when you do not have
enough sparks, and a hint says how many more you need. Buying deducts the price and saves the
owned list (`neonDodge.skins`) and selection (`neonDodge.skin`). Each skin changes the core colour,
glow, trail/particles and shield ring tint only; hazards, pickups and interface colours stay the
same so gameplay stays clear.

## Colour themes

Four free background themes are picked inside the shop: **Midnight** (default), **Magenta Dusk**,
**Deep Teal** and **Blood Moon**. A theme changes only the backdrop gradient, the perspective grid
colours and the star tint. The choice applies at once and is saved under `neonDodge.theme`.

## Juice (kept calm and safe)

No strobing, no more than 3 flashes per second, and every timed effect stays at or under 400 ms
except the milestone text and the fever border glow:

- **Score pulse:** the HUD score pops to 1.15x on a bonus, smash, near miss or milestone.
- **Milestones:** every 500 points a big short "500!" burst, two ring pulses and a quiet bright
  chime play without pausing the game.
- **Near miss:** slipping past a hazard with a 25–45 unit gap between hitboxes gives a tiny white
  spark burst and +2 score.
- **Fever:** collecting a second pickup within 6 seconds starts a fever (0.8 s pink border glow,
  FEVER pill with its timer) for 8 seconds; pickups are worth 1.5x while it lasts (stars +375,
  shields 11.25 s).
- **Confetti:** about 24 coloured pieces on a new best and on every shield smash.
- **Edge glow:** a soft violet/cyan edge glow that grows slightly with the level and is capped.
- `prefers-reduced-motion` removes the CSS animations (score bump, card/menu entrances, confetti,
  loops) and quietens the in-canvas effects.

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

Add `?debug` to the URL to expose a read-only `window.__neonDodge.debugState()` snapshot
(score, level, sparks, owned/selected skins, theme, fever time and run counters).
