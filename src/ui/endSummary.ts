/**
 * PASS J: spoken end-card run summary.
 * One polite live-region sentence per end card, gated by an in-memory toggle
 * (default off). No storage keys, no timers, no second live region.
 */
import { announce, clearAnnouncement } from './a11y';
import { formatString, t, type Locale } from '../game/strings';
import { modeName } from '../game/modes';

export type EndSummaryMode = 'campaign' | 'infinite' | 'practice' | 'daily' | 'quick' | 'duel';

export interface EndSummaryDetails {
  /** Stable in-memory id for one finished run/card. Rerenders reuse the same id. */
  runId: string;
  mode: EndSummaryMode;
  /** Only pass a level when the open card shows a level row. */
  level?: number | null;
  score: number;
  best: number;
  /** True only when the open card shows its new-best marker. */
  newBest?: boolean;
  locale?: Locale;
}

let endSummaryEnabled = false;
let activeRunId: string | null = null;
let summaryAnnouncedForRun: string | null = null;
let pendingFrame: number | null = null;

export function isEndSummaryEnabled(): boolean {
  return endSummaryEnabled;
}

export function setEndSummaryEnabled(on: boolean): void {
  endSummaryEnabled = Boolean(on);
  if (!endSummaryEnabled) cancelPending();
}

export function formatEndSummary(details: EndSummaryDetails): string {
  const locale: Locale = details.locale === 'zh' ? 'zh' : 'en';
  const mode = endModeLabel(details.mode, locale);
  const level =
    typeof details.level === 'number' && Number.isFinite(details.level) && details.level > 0
      ? String(Math.floor(details.level))
      : null;
  const score = formatNumber(details.score);
  const best = formatNumber(details.best);
  const base =
    level !== null
      ? formatString(t('vo.endSummaryWithLevel', locale), { mode, level, score, best })
      : formatString(t('vo.endSummaryNoLevel', locale), { mode, score, best });
  return details.newBest ? `${base}${t('vo.endSummaryNewBest', locale)}` : base;
}

export function cardHasNewBestMarker(root: ParentNode | null): boolean {
  if (!root) return false;
  const el = root as Element;
  return el.classList?.contains('is-record') === true || Boolean(root.querySelector('.run-end__new-best'));
}

/**
 * Present the summary for a newly opened end card. The region is cleared now
 * and written on the next animation frame, after focus has moved to the card.
 * A rerender of the same run id never clears or repeats the sentence.
 */
export function presentEndSummary(details: EndSummaryDetails): void {
  const runId = String(details.runId ?? '');
  if (!runId) return;
  if (runId === activeRunId) return;
  activeRunId = runId;
  cancelPending();
  clearAnnouncement();
  if (!endSummaryEnabled) {
    summaryAnnouncedForRun = runId;
    return;
  }
  if (summaryAnnouncedForRun === runId) return;
  const schedule =
    typeof requestAnimationFrame === 'function'
      ? (cb: FrameRequestCallback): number => requestAnimationFrame(cb)
      : (cb: FrameRequestCallback): number => {
          cb(typeof performance !== 'undefined' ? performance.now() : 0);
          return 0;
        };
  pendingFrame = schedule(() => {
    pendingFrame = null;
    if (activeRunId !== runId) return;
    if (!endSummaryEnabled) return;
    if (summaryAnnouncedForRun === runId) return;
    if (!liveRegionIsEmpty()) return;
    summaryAnnouncedForRun = runId;
    announce(formatEndSummary(details));
  });
}

/** Clear on end-card close, Home, Next level, Restart and sheet close. */
export function clearEndSummary(): void {
  cancelPending();
  activeRunId = null;
  clearAnnouncement();
}

function cancelPending(): void {
  if (pendingFrame === null) return;
  if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(pendingFrame);
  pendingFrame = null;
}

function liveRegionIsEmpty(): boolean {
  if (typeof document === 'undefined') return true;
  const el = document.getElementById('sr-live');
  return !el || el.textContent === '';
}

function formatNumber(value: number): string {
  const safe = Number.isFinite(value) ? Math.floor(value) : 0;
  return Math.max(0, safe).toLocaleString('en-US');
}

function endModeLabel(mode: EndSummaryMode, locale: Locale): string {
  const zh = locale === 'zh';
  switch (mode) {
    case 'campaign':
      return zh ? modeName('campaign', 'zh') : 'Campaign';
    case 'infinite':
      return zh ? t('vo.runStartInfinite', 'zh').replace(/。$/, '') : 'Infinite';
    case 'practice':
      return zh ? t('practice.tag', 'zh') : 'Practice';
    case 'daily':
      return zh ? t('dc.title', 'zh') : 'Daily Challenge';
    case 'quick':
      return t('duel.quickMatch', locale);
    case 'duel': {
      const raw = t('vo.runStartDuel', locale).trim();
      const clean = raw.replace(/[.。]\s*$/, '');
      return clean || (zh ? '好友对战' : 'Duel');
    }
  }
}
