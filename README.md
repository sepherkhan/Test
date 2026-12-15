# NEON DODGE

A fast, polished neon arcade survival game for iPad, mobile and desktop. Dodge the red neon
blocks, grab the gold power-ups and survive as long as you can. Built with Vite and TypeScript
on a single HTML canvas — no backend, no accounts, no external assets.

## Play

- **Touch (iPad / phone):** touch and drag anywhere on the playfield to steer, or hold the
  ◀ / ▶ pads in the bottom corners.
- **Keyboard:** ← → or A / D to steer, Esc / P to pause, Enter / Space to start or restart.
- Score rises while you survive. Gold **stars** add +250 points. Gold **shield** tokens give
  7.5 seconds of protection that smashes hazards on contact.
- Your best score and sound setting are stored in `localStorage`.

## Develop

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # type-check + production build into dist/
npm run preview  # serve the production build on http://localhost:4173
```

## Structure

```
index.html              page shell, screens and HUD markup
src/style.css           interface styling, animations, safe-area handling
src/main.ts             entry point
src/game/config.ts      tuning constants
src/game/types.ts       shared types
src/game/math.ts        math helpers
src/game/storage.ts     localStorage helpers
src/game/audio.ts       procedural Web Audio sound effects
src/game/input.ts       keyboard, drag and touch-pad input
src/game/particles.ts   particle system
src/game/spawner.ts     obstacle patterns, fairness check and difficulty curve
src/game/engine.ts      simulation: movement, collisions, pickups, scoring
src/game/renderer.ts    canvas renderer: background, sprites, glow, effects
src/game/game.ts        state machine, animation loop, layout, persistence
src/ui/ui.ts            DOM screens, HUD, counters, countdown, confetti
```

Add `?debug` to the URL to expose a read-only `window.__neonDodge.debugState()` snapshot.
