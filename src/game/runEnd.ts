/**
 * SPEC B: run-end breakdown model. Pure data so every mode and test uses the
 * same real values. No fake gains: SPARKS +0 only shows when the cap is truly
 * reached, and unearned stars are never filled.
 */
import { t, formatString, type Locale } from './strings';
import { modeName } from './modes';

export type RunEndMode = 'campaign' | 'infinite' | 'quick';

export interface RunEndInput {
  mode: RunEndMode;
  score: number;
  best: number;
  /** Campaign level number. Ignored for infinite/quick. */
  level?: number;
  /** Run time in seconds. */
  timeSec?: number;
  isNewBest: boolean;
  /** Earned campaign stars 0..3 (unearned stars stay empty). */
  stars?: number;
  /** SPARKS actually granted by this run. */
  sparks: number;
  /** Daily SPARKS cap already used, 0..150. Defaults to granted sparks. */
  sparksUsed?: number;
  /** True only when the daily SPARKS cap blocked this run's gain. */
  sparksCapReached?: boolean;
}

export interface RunEndModel {
  mode: RunEndMode;
  score: number;
  best: number;
  isNewBest: boolean;
  bestLine: string;
  bestLineZh: string;
  bestTag: string;
  bestTagZh: string;
  metaLine: string;
  metaLineZh: string;
  showStars: boolean;
  filledStars: boolean[];
  starsLabel: string;
  starsLabelZh: string;
  showSparks: boolean;
  sparksLine: string;
  sparksLineZh: string;
  sparkReason: string;
  sparkReasonZh: string;
  buttonLabel: string;
  buttonLabelZh: string;
}

export const RUN_END_SPARKS_CAP = 150;

function formatScore(value: number): string {
  return Math.max(0, Math.floor(Number.isFinite(value) ? value : 0)).toLocaleString('en-US');
}

export function formatRunTime(totalSecondsRaw: number): string {
  const total = Math.max(0, Math.floor(Number.isFinite(totalSecondsRaw) ? totalSecondsRaw : 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function runEndModel(input: RunEndInput, locale: Locale = 'en'): RunEndModel {
  const score = Math.max(0, Math.floor(Number.isFinite(input.score) ? input.score : 0));
  const best = Math.max(score, Math.floor(Number.isFinite(input.best) ? input.best : 0));
  const isNewBest = Boolean(input.isNewBest);
  const stars = Math.max(0, Math.min(3, Math.floor(Number.isFinite(input.stars) ? (input.stars as number) : 0)));
  const filledStars = [stars >= 1, stars >= 2, stars >= 3];
  const modeLabel = input.mode === 'campaign' ? 'Campaign' : input.mode === 'quick' ? 'Quick Match' : 'Infinite';
  const bits = [modeLabel];
  if (input.mode === 'campaign' && input.level && input.level > 0) bits.push(`Level ${input.level}`);
  if (Number.isFinite(input.timeSec)) bits.push(formatRunTime(input.timeSec as number));
  const metaLine = bits.join(' · ');
  const bitsZh = [
    input.mode === 'infinite' ? t('vo.runStartInfinite', 'zh').replace(/。$/, '') : modeName(input.mode, 'zh'),
  ];
  if (input.mode === 'campaign' && input.level && input.level > 0) bitsZh.push(`关卡 ${input.level}`);
  if (Number.isFinite(input.timeSec)) bitsZh.push(formatRunTime(input.timeSec as number));
  const metaLineZh = bitsZh.join(' · ');

  const sparks = Math.max(0, Math.floor(Number.isFinite(input.sparks) ? input.sparks : 0));
  const capped = Boolean(input.sparksCapReached);
  const usedRaw = Number.isFinite(input.sparksUsed) ? Math.floor(input.sparksUsed as number) : sparks;
  const used = Math.max(0, Math.min(RUN_END_SPARKS_CAP, usedRaw));
  const showSparks = capped || sparks > 0;
  const nValue = capped ? 0 : sparks;
  const usedValue = Math.min(RUN_END_SPARKS_CAP, capped ? 0 : Math.max(used, sparks));
  const sparksLine = showSparks ? formatString(t('run.sparks.line', locale), { n: nValue }) : '';
  const sparksLineZh = showSparks ? formatString(t('run.sparks.line', 'zh'), { n: nValue }) : '';
  const sparkReason = capped
    ? t('run.sparks.capped', locale)
    : showSparks
      ? formatString(t('run.sparks.cap', locale), { used: usedValue })
      : '';
  const sparkReasonZh = capped
    ? t('run.sparks.capped', 'zh')
    : showSparks
      ? formatString(t('run.sparks.cap', 'zh'), { used: usedValue })
      : '';

  const buttonKey = input.mode === 'campaign' ? 'run.next.campaign' : input.mode === 'quick' ? 'run.home' : 'run.retry';
  return {
    mode: input.mode,
    score,
    best,
    isNewBest,
    bestLine: `Best ${formatScore(best)}`,
    bestLineZh: `最佳 ${formatScore(best)}`,
    bestTag: isNewBest ? t('run.best.new', locale) : '',
    bestTagZh: isNewBest ? t('run.best.new', 'zh') : '',
    metaLine,
    metaLineZh,
    showStars: input.mode === 'campaign',
    filledStars,
    starsLabel: formatString(t('run.stars.count', locale), { n: stars }),
    starsLabelZh: formatString(t('run.stars.count', 'zh'), { n: stars }),
    showSparks,
    sparksLine,
    sparksLineZh,
    sparkReason,
    sparkReasonZh,
    buttonLabel: t(buttonKey, locale),
    buttonLabelZh: t(buttonKey, 'zh'),
  };
}
