/**
 * Code-drawn Daily Hub artwork: one flat SVG icon per row plus the small static
 * flag for the unclaimed free box. No image files, no gradients, no motion.
 */

import type { DailyHubClaimId } from '../game/daily';

export type DailyIconId = DailyHubClaimId;

const BASE = '#0f1a38';

function wrap(accent: string, inner: string): string {
  return (
    `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">` +
    `<circle cx="12" cy="12" r="11" fill="${BASE}"></circle>` +
    `<circle cx="12" cy="12" r="10.5" fill="none" stroke="${accent}" stroke-opacity="0.38" stroke-width="1"></circle>` +
    inner +
    `</svg>`
  );
}

const ICONS: Record<DailyIconId, string> = {
  // Gift box with a ribbon. Cyan box, gold ribbon.
  free_box: wrap(
    '#7deaff',
    `<rect x="5.6" y="10.2" width="12.8" height="9" rx="1.6" fill="#7deaff"></rect>` +
      `<rect x="4.8" y="7.6" width="14.4" height="3.2" rx="1.2" fill="#7deaff"></rect>` +
      `<rect x="11" y="7.6" width="2" height="11.6" fill="#ffd166"></rect>` +
      `<path d="M12 7.6c-1.2-2.2-3.6-2.6-4.4-1.2-.6 1.1.8 1.8 4.4 1.2Zm0 0c1.2-2.2 3.6-2.6 4.4-1.2.6 1.1-.8 1.8-4.4 1.2Z" fill="#ffd166"></path>`,
  ),
  // SPARKS coin with a star. Gold coin, dark star.
  sparks: wrap(
    '#ffd166',
    `<circle cx="12" cy="12" r="7.8" fill="#ffd166"></circle>` +
      `<circle cx="12" cy="12" r="5.6" fill="none" stroke="#b7791f" stroke-width="1"></circle>` +
      `<path d="m12 7.9 1.25 2.55 2.8.4-2.05 1.98.48 2.77L12 14.3l-2.48 1.3.48-2.77-2.05-1.98 2.8-.4L12 7.9Z" fill="#6b4a12"></path>`,
  ),
  // Checkered flag. Pink pennant.
  challenge: wrap(
    '#f472b6',
    `<path d="M8 18.6V5.2" stroke="#ffd6ea" stroke-width="1.6" stroke-linecap="round"></path>` +
      `<path d="M9.2 5.6h8.2l-2.1 3.3 2.1 3.3H9.2Z" fill="#f472b6"></path>` +
      `<circle cx="8" cy="19.2" r="1.5" fill="#ffd6ea"></circle>`,
  ),
  // Three steps up. Cyan steps with a gold top marker.
  quest_level: wrap(
    '#7deaff',
    `<rect x="5.4" y="14.4" width="4" height="4.2" rx="0.9" fill="#7deaff"></rect>` +
      `<rect x="10" y="11.2" width="4" height="7.4" rx="0.9" fill="#7deaff" fill-opacity="0.82"></rect>` +
      `<rect x="14.6" y="8" width="4" height="10.6" rx="0.9" fill="#7deaff" fill-opacity="0.64"></rect>` +
      `<circle cx="16.6" cy="5.6" r="1.7" fill="#ffd166"></circle>`,
  ),
  // Crate with straps. Violet box, cyan latch.
  quest_crate: wrap(
    '#a78bfa',
    `<rect x="5.6" y="8.6" width="12.8" height="9.8" rx="1.6" fill="#a78bfa"></rect>` +
      `<rect x="4.8" y="6.4" width="14.4" height="3" rx="1.1" fill="#c4b5fd"></rect>` +
      `<path d="M8.4 8.6v9.8M15.6 8.6v9.8" stroke="#2a1d55" stroke-width="1.1" stroke-opacity="0.55"></path>` +
      `<rect x="10.8" y="11.2" width="2.4" height="3.2" rx="0.7" fill="#7deaff"></rect>`,
  ),
  // Lightning bolt. Green bolt.
  quest_quick: wrap(
    '#7dffb2',
    `<path d="M13.4 4.8 7.2 13h4l-1 6.2 6.6-8.6h-4.1l.7-5.8Z" fill="#7dffb2"></path>`,
  ),
  // Big star with two small side sparks. Gold.
  quest_bonus: wrap(
    '#ffd166',
    `<path d="m12 5.2 2.15 4.35 4.8.7-3.47 3.38.82 4.77L12 16.15l-4.3 2.25.82-4.77L5.05 10.25l4.8-.7L12 5.2Z" fill="#ffd166"></path>` +
      `<circle cx="6.2" cy="6.2" r="1.1" fill="#fff3c4"></circle>` +
      `<circle cx="18.1" cy="17.6" r="1" fill="#fff3c4"></circle>`,
  ),
};

/** Flat SVG for one Daily Hub row icon. Static, decorative and hidden from screen readers. */
export function dailyIconSvg(id: DailyIconId): string {
  return ICONS[id];
}

/** Small static flag that marks the unclaimed free box only. */
export function dailyFlagSvg(): string {
  return (
    `<svg class="daily-flag" viewBox="0 0 12 14" aria-hidden="true" focusable="false">` +
    `<path d="M2.6 1.4v11.2" stroke="#ffd166" stroke-width="1.6" stroke-linecap="round"></path>` +
    `<path d="M3.8 2.1h6.4L8.5 4.9l1.7 2.8H3.8Z" fill="#ffd166"></path>` +
    `</svg>`
  );
}
