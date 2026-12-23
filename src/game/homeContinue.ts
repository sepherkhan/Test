/**
 * PASS G item 1: HOME CONTINUE.
 *
 * One plain localStorage key outside the save shape:
 *   nd.st.last   string, default "" (written only when a run starts)
 *
 * Values: "camp:<id>", "inf", "daily", "duel".
 * No other key is added, and the value is never cleared on season rollover.
 */

import { translateExact } from '../i18n';
import type { CampaignState } from './campaignSave';
import { clearedLevelSet } from './campaignSave';
import { LEVELS_TABLE, getLevel, isLevelOpen } from './levels';
import { readString, writeString } from './storage';
import { t, type Locale } from './strings';

export const HOME_CONTINUE_KEY = 'nd.st.last';
export const HOME_CONTINUE_DEFAULT = '';

export type HomeContinueMode = 'inf' | 'daily' | 'duel';
export type HomeContinueTarget = { kind: 'camp'; level: number } | { kind: HomeContinueMode };

/** Read the raw key safely. Missing, blocked or non-string values become "". */
export function readHomeContinueRaw(): string {
  return readString(HOME_CONTINUE_KEY, HOME_CONTINUE_DEFAULT);
}

/** Write one exact value. Storage failures are ignored by the safe helper. */
export function writeHomeContinueValue(value: string): void {
  writeString(HOME_CONTINUE_KEY, value);
}

/** Remember the campaign level for a real run (never practice, tutorial or Boss Chain). */
export function writeCampaignContinue(level: number): void {
  const n = Math.trunc(level);
  if (!Number.isFinite(n) || n < 1 || n > LEVELS_TABLE.length) return;
  const def = LEVELS_TABLE[n - 1];
  if (!def || def.id !== n) return;
  writeHomeContinueValue(`camp:${n}`);
}

/** Remember a mode run. */
export function writeModeContinue(mode: HomeContinueMode): void {
  writeHomeContinueValue(mode);
}

/** Parse one stored value strictly: exact mode word or camp:<1..100>, nothing else. */
export function parseHomeContinueValue(raw: string | null | undefined): HomeContinueTarget | null {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (value === 'inf' || value === 'daily' || value === 'duel') return { kind: value };
  const match = /^camp:([1-9]\d*)$/.exec(value);
  if (!match) return null;
  const level = Number(match[1]);
  if (!Number.isSafeInteger(level) || level < 1 || level > LEVELS_TABLE.length) return null;
  const def = LEVELS_TABLE[level - 1];
  if (!def || def.id !== level) return null;
  return { kind: 'camp', level };
}

/**
 * A stored value is usable only when it still points at a real open level or a
 * valid mode. Locked/removed levels and malformed/empty values resolve to null,
 * so the Home button stays hidden.
 */
export function resolveHomeContinue(
  raw: string | null | undefined,
  campaign: Pick<CampaignState, 'levels' | 'lateUnlocked'> | null,
): HomeContinueTarget | null {
  const target = parseHomeContinueValue(raw);
  if (!target) return null;
  if (target.kind === 'camp' && campaign) {
    const cleared = clearedLevelSet(campaign as CampaignState);
    if (!isLevelOpen(target.level, cleared, campaign.lateUnlocked === true)) return null;
  }
  return target;
}

/** Main button label from the central strings (EN "Continue", zh "继续"). */
export function homeContinueTitle(lang: Locale): string {
  return t('common.continue', lang);
}

/** Sub-label: level name or mode name from existing strings only. */
export function homeContinueSub(target: HomeContinueTarget, lang: Locale): string {
  if (target.kind === 'camp') {
    const def = getLevel(target.level);
    const name = t(`level.${target.level}.name`, lang) || def.name;
    return lang === 'zh' ? `关卡 ${target.level} · ${name}` : `LEVEL ${target.level} · ${name}`;
  }
  if (target.kind === 'inf') return lang === 'zh' ? translateExact('INFINITE') : 'INFINITE';
  if (target.kind === 'daily') return t('dc.title', lang);
  return lang === 'zh' ? translateExact('DUEL A FRIEND') : 'DUEL A FRIEND';
}
