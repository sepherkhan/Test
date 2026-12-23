import type { Locale } from './strings';

/**
 * One shared label source for the five crate buckets (and the raw uncommon tier).
 * Both the crate UI and the Collection screen read these names.
 * English: Common, Uncommon, Rare, Epic, Secret.
 * Chinese: 普通, 精良, 稀有, 史诗, 隐藏.
 */
export type TierLabelKey = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'secret';

export const TIER_LABEL_KEYS: readonly TierLabelKey[] = Object.freeze([
  'common',
  'uncommon',
  'rare',
  'epic',
  'legendary',
  'secret',
]);

const EN_TIER_LABELS: Readonly<Record<TierLabelKey, string>> = Object.freeze({
  common: 'Common',
  uncommon: 'Uncommon',
  rare: 'Uncommon',
  epic: 'Rare',
  legendary: 'Epic',
  secret: 'Secret',
});

const ZH_TIER_LABELS: Readonly<Record<TierLabelKey, string>> = Object.freeze({
  common: '普通',
  uncommon: '精良',
  rare: '精良',
  epic: '稀有',
  legendary: '史诗',
  secret: '隐藏',
});

export const TIER_LABELS: Readonly<Record<Locale, Readonly<Record<TierLabelKey, string>>>> = Object.freeze({
  en: EN_TIER_LABELS,
  zh: ZH_TIER_LABELS,
});

export function tierBucketLabel(tier: TierLabelKey, locale: Locale): string {
  return TIER_LABELS[locale][tier];
}
