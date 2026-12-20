# Canvas 2D context recovery

Branch: `fix/canvas-context-recovery`
Base: `cd2a41431942eb22f10382422adf501e83aee8fb` (`origin/feature/release-merge`)

## Why

WebKit features for Safari 27.3 (Fixes > Canvas) says: "Fixed an issue where a canvas 2D context remained unusable after a temporary failure to allocate its backing store" (Apple bug 186799597, <https://webkit.org/blog/18661/webkit-features-for-safari-27-3/>). Safari below 27.3 (iOS 16, 17, 18, 26, 27.0 to 27.2) still has the bug.

That release also fixed drawing a canvas onto itself with `drawImage` keeping the backing surface from being recycled (186731221). WebKit bug 195325 shows canvases with no strong references are not reclaimed fast; set `width = 0` and `height = 0` before dropping them.

This change does not size work around a memory cap (that cap was removed in 2023).

## Gate: every canvas creation place

Checked `src/` and `index.html` before editing. There is more than one canvas, so the sprite-release and watchdog work applies.

### Static HTML canvases

- `index.html`: `#game` main game canvas (replaced and zeroed on context recovery).
- Shop preview canvases in `index.html`.
- Loot / collection preview canvases in `index.html`.

### Dynamic game-run canvases

- `src/game/renderer.ts`: main game canvas context (owned by `Renderer`, swapped by `adoptCanvas`).
- `src/game/renderer.ts`: `ensureLowFxOrbSprite` baked low-FX orb canvas.
- `src/game/renderer.ts`: `makeSprite` baked obstacle / pickup / hazard sprite canvases (cache cap `MAX_SPRITES = 64`).
- `src/game/renderer.ts`: `radialHalo` baked halo canvases (cache cap `MAX_HALOS = 48`, aliases in pickup/power/glow maps and slab aliases in `slabSprites`, cap 32).
- `src/game/glowCache.ts`: `makeCanvas` baked glow sprite canvases (bounded entries, colours and buckets; default `maxEntries = 64`).
- `src/game/canvasRecovery.ts`: 1 x 1 probe canvas used only by the watchdog.

### UI / share canvases outside the run loop

- `src/share/shareCard.ts`
- `src/share/resultImage.ts`
- `src/ui/shop.ts`
- `src/ui/collection.ts` (includes the temporary silhouette canvas)
- `src/ui/loot.ts`

### Self-draw check

No source draws the main game canvas onto itself. `drawImage` in `renderer.ts` draws baked sprites, halos, trails or beams onto the game context. `src/ui/collection.ts` draws a temporary canvas onto another canvas, not the game canvas onto itself. Recovery uses a second fresh canvas, swaps it into the page, then drops (zeroes) the old one.

## Changes

- `src/game/canvasRecovery.ts`
  - `releaseCanvas(canvas)` sets `width = 0` and `height = 0` before dropping a reference.
  - `probeCanvas2d(probe)` draws one white pixel into a 1 x 1 probe canvas and reads it with one 1 px `getImageData(0, 0, 1, 1)` on that probe only. It never reads the game canvas.
  - `CanvasHealthWatchdog` checks once per second while a run is live. After 3 failed reads in a row it calls `onRecover` once per live run. A passing read clears the failure streak; leaving the run resets the probe. Injectable probe, reader and log make it testable.
- `src/game/glowCache.ts`
  - Evicted and cleared canvases are zeroed before release.
  - A canvas whose 2D context cannot be created is zeroed and not cached.
  - Fixed cache cap stays in place; entries rebuild on demand.
- `src/game/renderer.ts`
  - Sprite, slab, halo and low-FX orb caches zero canvases before releasing them on eviction, clear, resize, contrast/low-FX/skin change and destroy.
  - Cached canvases with zero dimensions are not reused; they rebuild on demand.
  - `adoptCanvas(newCanvas)` creates a fresh 2D context, rebuilds the low-FX budget wrapper and clears all baked caches while keeping renderer settings.
- `src/game/input.ts`
  - Canvas pointer/touch listeners use their own abort signal. `rebindCanvas(newCanvas)` moves those listeners after the swap. Keyboard and pads stay bound.
- `src/game/game.ts`
  - Calls `canvasWatchdog.setLive(inRun)` and `tick(now)` in the frame loop.
  - Wraps duel, quick, normal and debug-frozen draw calls so a draw error cannot crash the loop.
  - After 3 failed probes, builds a fresh canvas with the same attributes, adopts it in `Renderer`, swaps it into the DOM, zeroes the old canvas, rebinds input, clears the shared glow cache, resizes through the existing layout path (run state stays in the engine) and logs the recovery.
  - Shows a small bilingual "Screen reloaded" / "画面已重新载入" chip for 4 seconds and announces it through the existing live region. No new in-game setting.
- `index.html` and `src/style.css`
  - Added the hidden chip and calm static styling. Reduce Motion and Calm Play behaviour is unchanged; the device Reduce Motion setting is followed as today.

## Tests

- `tests/glow-perf.test.mjs`: glow cache zeroes evicted and cleared canvases, rebuilds on demand, and does not cache a failed backing store.
- `tests/canvas-recovery.test.ts`:
  - `releaseCanvas` zeroes dimensions and tolerates failures.
  - Probe normalises to 1 x 1, reads exactly one pixel, and treats throws, empty data, transparent pixels and missing contexts as failures.
  - Watchdog probes once per second only while live; recovers once after 3 failed reads; resets on success and on a new run; tolerates a throwing recovery callback.
  - `Renderer` sprite cache zeroes evicted/destroyed sprites and rebuilds on demand; `adoptCanvas` swaps canvases and clears caches, and fails without losing the old canvas.
  - Source guards keep `getImageData` out of the game/renderer path and forbid main-canvas self-draw.

Licences: no code was ported from another repository. No third-party source or licence notice is needed.

## Manual iPad step

On a real iPad with Safari below 27.3:

1. Play 3 long runs with music on.
2. Background the app and return to it after a short wait.
3. Open another heavy app to trigger a memory warning, then return to the game.
4. Check that the screen stays lit on all 3 runs, the run continues, and after a context loss the game rebuilds the canvas once, shows the small "Screen reloaded" chip, and keeps the current score and run state.
