/**
 * Code-drawn badge icons: one SVG shape + two colors from the badge definition.
 * No image files, no emoji, no remote assets. Locked badges reuse the same shape
 * with a muted slate palette so the wall stays calm and readable.
 */

import type { BadgeDef, BadgeGroupId, BadgeShape } from '../game/badges';

/** Muted two-color pair for locked badges: [shape, background]. */
export const LOCKED_BADGE_COLORS: readonly [string, string] = ['#4f5d80', '#1a2236'];

function glyph(shape: BadgeShape, fg: string, bg: string): string {
  switch (shape) {
    case 'flag':
      return (
        `<rect x="7.6" y="4.8" width="1.8" height="14.4" rx="0.9" fill="${fg}"/>` +
        `<path d="M10.4 6.2h6.8l-2.3 3.1 2.3 3.1h-6.8V6.2Z" fill="${fg}"/>` +
        `<path d="M10.4 6.2v6.2" stroke="${bg}" stroke-width="0.9" opacity="0.55"/>`
      );
    case 'step':
      return (
        `<path d="M4.8 18.6h3.4v-3.4h3.4v-3.4h3.4V8.4h4.2v10.2H4.8Z" fill="${fg}"/>` +
        `<path d="M8.2 15.2h3.4v-3.4h3.4V8.4" fill="none" stroke="${bg}" stroke-width="1" opacity="0.55"/>`
      );
    case 'crown':
      return (
        `<path d="M5.2 15.6 4 8.2l4.4 2.8L12 5.8l3.6 5.2L20 8.2l-1.2 7.4H5.2Z" fill="${fg}"/>` +
        `<rect x="5.8" y="17" width="12.4" height="2.1" rx="1" fill="${fg}"/>` +
        `<circle cx="12" cy="11.6" r="1" fill="${bg}"/>`
      );
    case 'orb':
      return (
        `<circle cx="12" cy="12" r="5.2" fill="${fg}"/>` +
        `<circle cx="12" cy="12" r="7.7" fill="none" stroke="${fg}" stroke-width="1.2" stroke-dasharray="2.6 2.6" opacity="0.8"/>` +
        `<path d="M10 9.8a2.8 2.8 0 0 1 2.4-.7" fill="none" stroke="${bg}" stroke-width="1.3" stroke-linecap="round"/>`
      );
    case 'box':
      return (
        `<path d="M5 8.4 12 5.4l7 3v8.2l-7 3-7-3V8.4Z" fill="${fg}"/>` +
        `<path d="M5.2 8.5 12 11.5l6.8-3M12 11.5v8" fill="none" stroke="${bg}" stroke-width="1.2" stroke-linejoin="round"/>`
      );
    case 'gem':
      return (
        `<path d="M12 4.2 18 9.4 12 19.8 6 9.4 12 4.2Z" fill="${fg}"/>` +
        `<path d="M6.4 9.6h11.2M9.6 9.6 12 19M14.4 9.6 12 19M12 4.6 9.6 9.6M12 4.6l2.4 5" fill="none" stroke="${bg}" stroke-width="1" stroke-linejoin="round"/>`
      );
    case 'sparkle':
      return (
        `<path d="M11.4 3.6c.6 4.6 2.3 6.3 6.9 6.9-4.6.6-6.3 2.3-6.9 6.9-.6-4.6-2.3-6.3-6.9-6.9 4.6-.6 6.3-2.3 6.9-6.9Z" fill="${fg}"/>` +
        `<path d="M17.4 14.8c.2 1.6.8 2.2 2.4 2.4-1.6.2-2.2.8-2.4 2.4-.2-1.6-.8-2.2-2.4-2.4 1.6-.2 2.2-.8 2.4-2.4Z" fill="${fg}"/>`
      );
    case 'flame':
      return (
        `<path d="M12.4 3.4c.8 3.1 4 4.6 4 8.3a4.4 4.4 0 0 1-8.8 0c0-1.5.6-2.5 1.4-3.4.4 1 1 1.7 1.8 2.2-.2-2.6 0-5 1.6-7.1Z" fill="${fg}"/>` +
        `<path d="M12.2 12.6c1.3 1 2 1.9 2 3.1a2 2 0 0 1-4 0c0-1 .7-1.9 2-3.1Z" fill="${bg}"/>`
      );
    case 'bolt':
      return `<path d="M13.4 3.4 6 13.2h4.7L9.9 20.6 18 10.6h-4.9l.3-7.2Z" fill="${fg}"/>`;
    case 'duel':
      return (
        `<path d="M8.2 6.2 3.9 12l4.3 5.8M15.8 6.2 20.1 12l-4.3 5.8" fill="none" stroke="${fg}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>` +
        `<path d="M12 9v6" fill="none" stroke="${fg}" stroke-width="1.6" stroke-linecap="round" opacity="0.9"/>`
      );
    case 'trophy':
      return (
        `<path d="M8 4.6h8v3.6a4 4 0 0 1-8 0V4.6Z" fill="${fg}"/>` +
        `<path d="M8 6H5.4v1.4A2.8 2.8 0 0 0 8.2 10M16 6h2.6v1.4A2.8 2.8 0 0 1 15.8 10" fill="none" stroke="${fg}" stroke-width="1.4" stroke-linecap="round"/>` +
        `<path d="M12 12.2v3.4M9.6 15.6h4.8v3h-4.8z" fill="none" stroke="${fg}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>`
      );
    case 'star':
      return `<path d="M12 3.4 14.6 8.7l5.8.8-4.2 4.1 1 5.8L12 16.7 6.8 19.4l1-5.8L3.6 9.5l5.8-.8L12 3.4Z" fill="${fg}"/>`;
    default:
      return `<circle cx="12" cy="12" r="5" fill="${fg}"/>`;
  }
}

/** SVG markup for one badge icon. Earned uses the badge colors; locked uses the muted pair. */
export function badgeIconSvg(shape: BadgeShape, colors: readonly [string, string], earned: boolean): string {
  const [fg, bg] = earned ? colors : LOCKED_BADGE_COLORS;
  return (
    `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">` +
    `<circle cx="12" cy="12" r="11" fill="${bg}"/>` +
    `<circle cx="12" cy="12" r="10.4" fill="none" stroke="${fg}" stroke-width="1" opacity="0.6"/>` +
    glyph(shape, fg, bg) +
    `</svg>`
  );
}

/** SVG markup for one badge definition. */
export function iconSvgForBadge(def: BadgeDef, earned: boolean): string {
  return badgeIconSvg(def.shape, def.colors, earned);
}

/** Fallback colours for the four wave-1 groups; wave-2 groups use their fixed group colour. */
const GROUP_ICON_COLORS: Readonly<Record<BadgeGroupId, string>> = Object.freeze({
  progress: '#38bdf8',
  collection: '#fde047',
  play: '#38E07B',
  online: '#FF3EA5',
  crates: '#FFD36B',
  campaign: '#35F2FF',
  daily: '#38E07B',
  score: '#FF3EA5',
  fun: '#8A5CFF',
});

const GROUP_ICON_SHAPES: Readonly<Record<BadgeGroupId, BadgeShape>> = Object.freeze({
  progress: 'flag',
  collection: 'gem',
  play: 'star',
  online: 'duel',
  crates: 'box',
  campaign: 'crown',
  daily: 'flame',
  score: 'trophy',
  fun: 'bolt',
});

/**
 * One code-drawn static 48 px group icon in its group colour. No image files, no
 * animation and no pulse; the mark is plain SVG so it stays crisp at every size.
 */
export function groupIconSvg(groupId: BadgeGroupId, color?: string): string {
  const fg = color || GROUP_ICON_COLORS[groupId] || '#7dd3fc';
  const bg = '#0b1226';
  const shape = GROUP_ICON_SHAPES[groupId] ?? 'star';
  return (
    `<svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true" focusable="false" data-group-icon="${groupId}">` +
    `<circle cx="24" cy="24" r="22" fill="${bg}"/>` +
    `<circle cx="24" cy="24" r="20.8" fill="none" stroke="${fg}" stroke-width="2" opacity="0.75"/>` +
    `<g transform="translate(9.6 9.6) scale(1.2)">${glyph(shape, fg, bg)}</g>` +
    `</svg>`
  );
}
