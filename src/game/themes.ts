/**
 * Background themes. Each theme changes only the backdrop gradient (CSS, via
 * #app[data-theme]), the perspective grid colours and the star tint.
 * Obstacles, pickups and interface colours stay the same in every theme.
 *
 * Midnight, Magenta Dusk, Deep Teal and Blood Moon are free. Neon Void (clear
 * Level 10) and Ember Dusk (clear Level 25) are level-only campaign rewards.
 */

export interface ThemeDef {
  id: string;
  name: string;
  /** Grid gradient colours as "r, g, b": near horizon, middle, bottom. */
  grid: readonly [string, string, string];
  /** Star tint palette as "r, g, b". */
  stars: readonly string[];
  /** Campaign level needed to unlock this theme (0 = free from the start). */
  unlockLevel: number;
}

export const THEMES: readonly ThemeDef[] = [
  {
    id: 'midnight',
    name: 'Midnight',
    unlockLevel: 0,
    grid: ['124,92,255', '99,102,241', '56,189,248'],
    stars: ['214,228,255', '168,231,255', '204,190,255', '255,255,255', '148,197,255'],
  },
  {
    id: 'magenta',
    name: 'Magenta Dusk',
    unlockLevel: 0,
    grid: ['236,72,153', '217,70,239', '251,146,60'],
    stars: ['255,214,235', '255,170,220', '240,190,255', '255,255,255', '255,200,170'],
  },
  {
    id: 'teal',
    name: 'Deep Teal',
    unlockLevel: 0,
    grid: ['45,212,191', '20,184,166', '103,232,249'],
    stars: ['190,250,240', '130,230,220', '160,240,210', '255,255,255', '140,220,255'],
  },
  {
    id: 'blood',
    name: 'Blood Moon',
    unlockLevel: 0,
    grid: ['248,113,113', '239,68,68', '251,146,60'],
    stars: ['255,214,200', '255,170,150', '255,200,150', '255,255,255', '255,140,120'],
  },
  {
    id: 'neonvoid',
    name: 'Neon Void',
    unlockLevel: 10,
    grid: ['168,85,247', '88,28,235', '34,211,238'],
    stars: ['224,214,255', '160,220,255', '236,200,255', '255,255,255', '120,240,255'],
  },
  {
    id: 'emberdusk',
    name: 'Ember Dusk',
    unlockLevel: 25,
    grid: ['251,146,60', '239,68,68', '168,85,247'],
    stars: ['255,224,190', '255,180,140', '255,200,170', '255,255,255', '220,170,255'],
  },
];

const THEME_INDEX: Map<string, ThemeDef> = new Map(THEMES.map((theme) => [theme.id, theme]));

export function isThemeId(value: unknown): value is string {
  return typeof value === 'string' && THEME_INDEX.has(value);
}

/** Level-only themes (not free) must be granted by a campaign clear. */
export function isLevelOnlyTheme(id: string): boolean {
  return getTheme(id).unlockLevel > 0;
}

/** Look up a theme by id. Unknown or missing ids fall back to Midnight. */
export function getTheme(id: string | null | undefined): ThemeDef {
  if (id) {
    const found = THEME_INDEX.get(id);
    if (found) return found;
  }
  return THEMES[0];
}
