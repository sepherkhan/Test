/**
 * DOM helpers for the RETENTION QUICK-WINS pack.
 * Game code and UI controllers call these small functions; nothing here animates.
 */

import type { CampaignState } from '../game/campaignSave';
import { homeStreakLine } from '../game/daily';
import {
  nearStar3Line,
  nearWinLine,
  nextUnlockLine,
  type NearWinInput,
  type RetentionLine,
} from '../game/retention';

/** Fill one bilingual line element, or hide it when there is no line. */
export function setRetentionLine(el: HTMLElement | null, line: RetentionLine | null): void {
  if (!el) return;
  if (!line) {
    el.hidden = true;
    el.replaceChildren();
    return;
  }
  const en = document.createElement('span');
  en.className = 'retention-line__en';
  en.textContent = line.en;
  const zh = document.createElement('span');
  zh.className = 'retention-line__zh';
  zh.lang = 'zh-CN';
  zh.textContent = line.zh;
  el.replaceChildren(en, zh);
  el.hidden = false;
}

/** Near-win line on a campaign end card ("clear-near" or "fail-near"). */
export function showNearStar3Line(elementId: 'clear-near' | 'fail-near', level: number, score: number): void {
  setRetentionLine(document.getElementById(elementId), nearStar3Line(level, score));
}

/** Near-win line for 1 and 2 star goals, including the 3-star margin for 2-star clears. */
export function showNearWinLine(elementId: 'clear-near' | 'fail-near', input: NearWinInput): void {
  setRetentionLine(document.getElementById(elementId), nearWinLine(input));
}

/** Home next-unlock line from the current campaign save and spark balance. */
export function updateHomeNextUnlock(state: CampaignState, sparks: number): void {
  const line = nextUnlockLine({ levels: state.levels, achievements: state.achievements, sparks });
  setRetentionLine(document.getElementById('menu-next-unlock'), line);
}

/** Home streak line under the Daily button. */
export function updateHomeStreak(streak: number): void {
  setRetentionLine(document.getElementById('menu-streak'), homeStreakLine(streak));
}
