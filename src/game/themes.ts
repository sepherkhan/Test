/**
 * Background themes. Each theme changes only the backdrop gradient (CSS, via
 * #app[data-theme]), the perspective grid colours and the star tint.
 * Obstacles, pickups and interface colours stay the same in every theme.
 */

export interface ThemeDef {
  id: string;
  name: string;
  /** Grid gradient colours as "r, g, b": near horizon, middle, bottom. */
  grid: readonly [string, string, string];
  /** Star tint palette as "r, g, b". */
  stars: readonly string[];
}

export const THEMES: readonly ThemeDef[] = [
  {
    id: 'midnight',
    name: 'Midnight',
    grid: ['124,92,255', '99,102,241', '56,189,248'],
    stars: ['214,228,255', '168,231,255', '204,190,255', '255,255,255', '148,197,255'],
  },
  {
    id: 'magenta',
    name: 'Magenta Dusk',
    grid: ['236,72,153', '217,70,239', '251,146,60'],
    stars: ['255,214,235', '255,170,220', '240,190,255', '255,255,255', '255,200,170'],
  },
  {
    id: 'teal',
    name: 'Deep Teal',
    grid: ['45,212,191', '20,184,166', '103,232,249'],
    stars: ['190,250,240', '130,230,220', '160,240,210', '255,255,255', '140,220,255'],
  },
  {
    id: 'blood',
    name: 'Blood Moon',
    grid: ['248,113,113', '239,68,68', '251,146,60'],
    stars: ['255,214,200', '255,170,150', '255,200,150', '255,255,255', '255,140,120'],
  },
];

const THEME_INDEX: Map<string, ThemeDef> = new Map(THEMES.map((theme) => [theme.id, theme]));

export function isThemeId(value: unknown): value is string {
  return typeof value === 'string' && THEME_INDEX.has(value);
}

/** Look up a theme by id. Unknown or missing ids fall back to Midnight. */
export function getTheme(id: string | null | undefined): ThemeDef {
  if (id) {
    const found = THEME_INDEX.get(id);
    if (found) return found;
  }
  return THEMES[0];
}
