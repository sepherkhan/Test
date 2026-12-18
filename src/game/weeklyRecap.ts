/**
 * PASS L item 10: QUIET HUB WEEKLY RECAP.
 *
 * Short static recap of this week's runs, crates opened and best level.
 * Reads only `nd.st.history` and the optional crate counter in `nd.stats`.
 * Writes nothing, pays nothing and adds no storage key.
 *
 * The week boundary is the Weekly Goal week key (UTC+8 Monday, from
 * weeklyGoalWeekKey) so there is only one weekly boundary.
 */

import { mondayWeekKey } from './daily';
import { LOCAL_STATS_KEY } from './localStats';
import { RUN_HISTORY_KEY, RUN_HISTORY_LIMIT, readRunHistory, type RunHistoryEntry } from './runHistory';
import type { Locale } from './strings';
import { isWeeklyGoalWeekKey, weeklyGoalWeekKey } from './weeklyGoal';

export const WEEKLY_RECAP_READ_KEYS = Object.freeze({
  history: RUN_HISTORY_KEY,
  stats: LOCAL_STATS_KEY,
});

export interface WeeklyRecapData {
  week: string;
  runs: number;
  /** True at the 20-entry history cap: show "20 or more". */
  runsCapped: boolean;
  cratesOpened: number | null;
  bestLevel: number | null;
  empty: boolean;
}

export interface WeeklyRecapText {
  heading: string;
  runs: string;
  crates: string | null;
  best: string;
  empty: string;
  sr: string;
}

const MAX_CRATES = 1_000_000_000;

function safeGet(key: string): string | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

/** Read an optional crate counter from `nd.stats`. Missing or invalid means the row is hidden. */
export function parseWeeklyRecapCrates(raw: string | null): number | null {
  if (raw === null || raw === '') return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const record = parsed as Record<string, unknown>;
    const value = Object.prototype.hasOwnProperty.call(record, 'cratesOpened')
      ? record.cratesOpened
      : Object.prototype.hasOwnProperty.call(record, 'crates')
        ? record.crates
        : undefined;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
    return Math.min(MAX_CRATES, Math.floor(value));
  } catch {
    return null;
  }
}

export function readWeeklyRecapCrates(): number | null {
  return parseWeeklyRecapCrates(safeGet(WEEKLY_RECAP_READ_KEYS.stats));
}

/** Build the recap view from explicit inputs. Never writes. */
export function buildWeeklyRecap(
  weekKey: string = weeklyGoalWeekKey(),
  entries: readonly RunHistoryEntry[] = readRunHistory(),
  cratesOpened: number | null = readWeeklyRecapCrates(),
): WeeklyRecapData {
  const week = isWeeklyGoalWeekKey(weekKey) ? weekKey : weeklyGoalWeekKey();
  const recent = entries.slice(0, RUN_HISTORY_LIMIT);
  const weekEntries = recent.filter((entry) => mondayWeekKey(entry.date) === week);
  const runs = weekEntries.length;
  let best = 0;
  for (const entry of weekEntries) {
    const level = Number.isFinite(entry.level) ? Math.floor(entry.level) : 0;
    if (level > best) best = level;
  }
  const crates =
    typeof cratesOpened === 'number' && Number.isFinite(cratesOpened) && cratesOpened >= 0
      ? Math.min(MAX_CRATES, Math.floor(cratesOpened))
      : null;
  return {
    week,
    runs,
    runsCapped: runs >= RUN_HISTORY_LIMIT,
    cratesOpened: crates,
    bestLevel: best > 0 ? best : null,
    empty: runs === 0,
  };
}

/** Read this week's recap from existing storage. Read-only: no key is written. */
export function readWeeklyRecap(weekKey: string = weeklyGoalWeekKey()): WeeklyRecapData {
  return buildWeeklyRecap(weekKey, readRunHistory(), readWeeklyRecapCrates());
}

/** Exact EN / zh copy for the visible card and its single static SR block. */
export function weeklyRecapText(data: WeeklyRecapData, locale: Locale = 'en'): WeeklyRecapText {
  const zh = locale === 'zh';
  const runsLabel = data.runsCapped ? (zh ? '20 或更多' : '20 or more') : String(data.runs);
  const bestLabel = data.bestLevel === null ? null : String(data.bestLevel);

  if (zh) {
    const crates = data.cratesOpened === null ? null : `已开宝箱：${data.cratesOpened}`;
    const best = data.bestLevel === null ? '最高关卡：暂无' : `最高关卡：${data.bestLevel}`;
    const srParts = ['本周。'];
    if (!data.empty) {
      srParts.push(`对局 ${runsLabel}。`);
      if (data.cratesOpened !== null) srParts.push(`已开宝箱 ${data.cratesOpened}。`);
      srParts.push(data.bestLevel === null ? '最高关卡暂无。' : `最高关卡 ${data.bestLevel}。`);
    } else {
      srParts.push('本周还没有对局。');
    }
    return {
      heading: '本周',
      runs: `对局：${runsLabel}`,
      crates,
      best,
      empty: '本周还没有对局。',
      sr: srParts.join(''),
    };
  }

  const crates = data.cratesOpened === null ? null : `Crates opened: ${data.cratesOpened}`;
  const best = bestLabel === null ? 'Best level: none yet' : `Best level: ${bestLabel}`;
  const srParts = ['This week.'];
  if (!data.empty) {
    srParts.push(`Runs ${runsLabel}.`);
    if (data.cratesOpened !== null) srParts.push(`Crates opened ${data.cratesOpened}.`);
    srParts.push(bestLabel === null ? 'Best level none yet.' : `Best level ${bestLabel}.`);
  } else {
    srParts.push('No runs yet this week.');
  }
  return {
    heading: 'This week',
    runs: `Runs: ${runsLabel}`,
    crates,
    best,
    empty: 'No runs yet this week.',
    sr: srParts.join(' '),
  };
}
