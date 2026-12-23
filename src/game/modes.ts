/**
 * Live mode names shared by the SHARE CARD and result screens.
 * English follows the menu mode cards; Chinese follows the live UI strings.
 */

export type GameMode = 'infinite' | 'campaign' | 'duel' | 'quick';
export type ModeLocale = 'en' | 'zh';

export const MODE_NAMES: Readonly<Record<GameMode, Readonly<Record<ModeLocale, string>>>> = Object.freeze({
  infinite: Object.freeze({ en: 'INFINITE', zh: '无限模式' }),
  campaign: Object.freeze({ en: 'CAMPAIGN', zh: '战役' }),
  duel: Object.freeze({ en: 'DUEL A FRIEND', zh: '好友对战' }),
  quick: Object.freeze({ en: 'QUICK MATCH', zh: '快速匹配' }),
});

const MODE_ALIASES: Readonly<Record<string, GameMode>> = Object.freeze({
  infinite: 'infinite',
  campaign: 'campaign',
  duel: 'duel',
  quick: 'quick',
  quickmatch: 'quick',
  gameover: 'infinite',
  classic: 'infinite',
  level: 'campaign',
});

/** Normalize any mode input to one of the four live modes. Unknown values fall back to Infinite. */
export function normalizeGameMode(raw: unknown): GameMode {
  if (typeof raw !== 'string') return 'infinite';
  const key = raw.trim().toLowerCase().replace(/[^a-z]/g, '');
  return MODE_ALIASES[key] ?? 'infinite';
}

/** Live mode name for the given locale. */
export function modeName(mode: unknown, locale: ModeLocale = 'en'): string {
  const key = normalizeGameMode(mode);
  return MODE_NAMES[key][locale === 'zh' ? 'zh' : 'en'];
}
