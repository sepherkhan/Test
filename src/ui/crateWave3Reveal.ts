/**
 * CRATE WAVE 3 Secret reveal cues: Giant Kraken (OCEAN) and T-Rex King (DINOSAUR).
 *
 * Draws onto the reveal canvas with requestAnimationFrame while the Secret
 * reveal is open. The card, art and name stay at full opacity in normal motion
 * like every other crate; Reduce Motion uses the shared CSS 0.3 s name fade.
 * Reduce Motion draws one static tile frame (no rings, bubbles or sparks).
 */

import { drawWave3SecretReveal, isWave3SecretSkinId } from '../game/charactersWave3';

let frame = 0;
let activeName: HTMLElement | null = null;

export function stopWave3Reveal(resetNameEl?: HTMLElement | null): void {
  if (frame) {
    cancelAnimationFrame(frame);
    frame = 0;
  }
  const nameEl = resetNameEl ?? activeName;
  if (nameEl) {
    nameEl.style.transition = '';
    nameEl.style.opacity = '';
  }
  activeName = null;
}

/**
 * Start a cue when `skinId` is one of the two Wave 3 Secrets. Returns true
 * when this helper has taken over the reveal canvas.
 */
export function startWave3Reveal(
  canvas: HTMLCanvasElement,
  skinId: string,
  nameEl: HTMLElement | null,
  reducedMotion: boolean,
): boolean {
  if (!isWave3SecretSkinId(skinId)) return false;
  if (frame) {
    cancelAnimationFrame(frame);
    frame = 0;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  activeName = nameEl;

  const box = canvas.getBoundingClientRect();
  const size = Math.max(140, Math.min(280, Math.round(box.width || 220)));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const px = Math.round(size * dpr);
  if (canvas.width !== px || canvas.height !== px) {
    canvas.width = px;
    canvas.height = px;
  }
  const tileRadius = size * 0.28;
  const draw = (elapsed: number): void => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.translate(size / 2, size / 2);
    drawWave3SecretReveal(ctx, skinId, tileRadius, elapsed, reducedMotion);
    ctx.restore();
  };

  if (nameEl) {
    // Use the shared reveal CSS for all 12 crates: normal motion shows the
    // name at full brightness at once, and Reduce Motion uses one 0.3 s fade.
    nameEl.style.transition = '';
    nameEl.style.opacity = '';
  }

  if (reducedMotion) {
    draw(2);
    return true;
  }

  const duration = 1.3;
  let started: number | null = null;
  const tick = (now: number): void => {
    if (started === null) started = now;
    const elapsed = (now - started) / 1000;
    draw(elapsed);
    if (elapsed < duration) {
      frame = requestAnimationFrame(tick);
    } else {
      frame = 0;
      draw(2);
    }
  };
  draw(0);
  frame = requestAnimationFrame(tick);
  return true;
}
