/**
 * PASS L item 3: pure read-only Level mastery model.
 *
 * Reads per-level cleared flags and best stars from the existing campaign
 * state (`neonDodge.campaign` / CampaignState.levels). It never writes,
 * never pays SPARKS, and ignores level ids that are not in the level table.
 */

import { LEVELS_TABLE, type LevelDef } from './levels';
import { formatString, t, type Locale } from './strings';

export const MASTERY_STARS_PER_LEVEL = 3;

export interface LevelMasterySource {
  levels?: Readonly<Record<string, { cleared?: boolean; stars?: number; best?: number } | undefined>>;
}

export interface LevelMasteryRow {
  id: number;
  cleared: boolean;
  stars: number;
  mastered: boolean;
  label: string;
  starsText: string;
  statusText: string;
  tagText: string | null;
  srText: string;
}

export interface LevelMasterySummary {
  total: number;
  cleared: number;
  stars: number;
  maxStars: number;
  mastered: number;
  empty: boolean;
  allMastered: boolean;
  rows: readonly LevelMasteryRow[];
  title: string;
  clearedText: string;
  starsLine: string;
  masteredLine: string;
  srCard: string;
  emptyText: string;
  allMasteredText: string;
}

function clampStars(value: unknown): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : 0;
  return Math.max(0, Math.min(MASTERY_STARS_PER_LEVEL, n));
}

/** Build the summary and all known level rows. Unknown saved level ids are ignored. */
export function buildLevelMastery(
  state: LevelMasterySource | null | undefined,
  lang: Locale = 'en',
  defs: readonly Pick<LevelDef, 'id'>[] = LEVELS_TABLE,
): LevelMasterySummary {
  const known = new Map<number, Pick<LevelDef, 'id'>>();
  for (const def of defs) {
    if (Number.isInteger(def.id) && def.id >= 1) known.set(def.id, def);
  }
  const ordered = [...known.values()].sort((a, b) => a.id - b.id);
  const total = ordered.length;
  const maxStars = total * MASTERY_STARS_PER_LEVEL;

  const rows: LevelMasteryRow[] = [];
  let clearedCount = 0;
  let totalStars = 0;
  let masteredCount = 0;

  for (const def of ordered) {
    const raw = state?.levels?.[String(def.id)];
    const cleared = raw?.cleared === true;
    const stars = cleared ? clampStars(raw?.stars) : 0;
    const mastered = cleared && stars === MASTERY_STARS_PER_LEVEL;
    if (cleared) clearedCount += 1;
    totalStars += stars;
    if (mastered) masteredCount += 1;

    const label = formatString(t('mastery.row', lang), { n: def.id });
    const starsText = formatString(t('mastery.row.stars', lang), { n: stars });
    const statusText = cleared ? t('mastery.row.cleared', lang) : t('mastery.row.notCleared', lang);
    const tagText = mastered ? t('mastery.masteredTag', lang) : null;
    let srText = formatString(t(cleared ? 'mastery.sr.row' : 'mastery.sr.rowNot', lang), {
      n: def.id,
      s: stars,
    });
    if (mastered) {
      srText += (lang === 'zh' ? '' : ' ') + t('mastery.sr.mastered', lang);
    }
    rows.push({ id: def.id, cleared, stars, mastered, label, starsText, statusText, tagText, srText });
  }

  const empty = clearedCount === 0;
  const allMastered = total > 0 && masteredCount === total;
  return {
    total,
    cleared: clearedCount,
    stars: totalStars,
    maxStars,
    mastered: masteredCount,
    empty,
    allMastered,
    rows,
    title: t('mastery.title', lang),
    clearedText: formatString(t('mastery.cleared', lang), { n: clearedCount, m: total }),
    starsLine: formatString(t('mastery.stars', lang), { n: totalStars, m: maxStars }),
    masteredLine: formatString(t('mastery.mastered', lang), { n: masteredCount }),
    srCard: formatString(t('mastery.sr.card', lang), {
      c: clearedCount,
      m: total,
      s: totalStars,
      sm: maxStars,
      k: masteredCount,
    }),
    emptyText: t('mastery.empty', lang),
    allMasteredText: t('mastery.allMastered', lang),
  };
}
