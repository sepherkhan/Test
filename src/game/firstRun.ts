/**
 * First-run state, timing and copy for the first 60 seconds on a phone.
 *
 * Persistent keys live beside the main save so old saves stay untouched:
 *   nd.name        public display name, default "Player" / "玩家"
 *   nd.seenIntro   true once the tutorial was entered
 *   nd.tutDone     true after the tutorial is completed or skipped
 *   nd.tutBeat     0..2 beat saved mid-tutorial
 *   nd.controlMode "touch" | "keys" picked automatically or from settings
 *   nd.lang        "en" | "zh"
 */

import { getLang as coreGetLang, setLang as coreSetLang } from '../i18n';
import { readBool, readString, writeString } from './storage';
import { t, type Locale } from './strings';
import type { SaveState } from './save';

export const FIRST_RUN_KEYS = {
  name: 'nd.name',
  seenIntro: 'nd.seenIntro',
  tutDone: 'nd.tutDone',
  tutBeat: 'nd.tutBeat',
  controlMode: 'nd.controlMode',
  lang: 'nd.lang',
} as const;

export const SPLASH_FILL = '#0B0A1F';
export const SPLASH_WORDMARK_COLOR = '#35F2FF';
export const SPLASH_WORDMARK_SIZE = 34;
export const SPLASH_FADE_MS = 120;
export const HOME_READY_MS = 400;

export const DEFAULT_NAME = 'Player';
export const DEFAULT_NAME_ZH = '玩家';
export const DEFAULT_NAMES: Readonly<Record<Locale, string>> = {
  en: DEFAULT_NAME,
  zh: DEFAULT_NAME_ZH,
};

export const ONBOARDING_LEVEL = 1;

export type ControlMode = 'touch' | 'keys';
export type OnboardingPhase = 'closed' | 'tutorial';
export type TutorialBeatId = 'turn' | 'slow' | 'dodge';

export interface TutorialBeat {
  id: TutorialBeatId;
  /** STRINGS key for the panel line. */
  key: 'tut.turn' | 'tut.slow' | 'tut.dodge';
  /** Static guide glyph name. */
  glyph: TutorialBeatId;
}

export const TUTORIAL_BEATS: readonly TutorialBeat[] = [
  { id: 'turn', key: 'tut.turn', glyph: 'turn' },
  { id: 'slow', key: 'tut.slow', glyph: 'slow' },
  { id: 'dodge', key: 'tut.dodge', glyph: 'dodge' },
];

/** Backwards-compatible alias for older imports. */
export const ONBOARDING_BEATS = TUTORIAL_BEATS;

/** Tutorial panel and skip geometry from the first-run brief. */
export const TUTORIAL_PANEL = {
  width: 311,
  fill: '#171233',
  fillAlpha: 0.8,
  background: 'rgba(23, 18, 51, 0.8)',
  radius: 16,
  textColor: '#F4F1FF',
  fontSize: 18,
  bottomGap: 40,
  glyphSize: 28,
  glyphColor: '#35F2FF',
  skipHit: 44,
} as const;

export const RUN_END_TAP_GUARD_MS = 300;
export const TUTORIAL_HOLD_MS = 350;

export function isLocale(value: unknown): value is Locale {
  return value === 'en' || value === 'zh';
}

function queryLocale(): Locale | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('lang');
    return isLocale(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function getLang(): Locale {
  const stored = readString(FIRST_RUN_KEYS.lang, '');
  if (isLocale(stored)) return stored;
  const query = queryLocale();
  if (query) return query;
  return coreGetLang();
}

/** Delegate to the shared i18n store so DOM translation and state stay in sync. */
export function setLang(lang: Locale): void {
  if (!isLocale(lang)) return;
  coreSetLang(lang);
}

export function defaultName(lang: Locale = getLang()): string {
  return t('first.name.default', lang) || DEFAULT_NAMES[lang];
}

export function isDefaultName(name: string): boolean {
  return name === DEFAULT_NAME || name === DEFAULT_NAME_ZH;
}

export function controlLine(mode: ControlMode, lang: Locale = getLang()): string {
  return t(mode === 'keys' ? 'ctrl.line.keys' : 'ctrl.line.touch', lang);
}

/** Phone/tablet auto pick: touch for coarse pointers, touch capable screens or phone widths. */
export function detectControlMode(): ControlMode {
  if (typeof window === 'undefined') return 'touch';
  try {
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return 'touch';
    if (window.matchMedia && window.matchMedia('(any-pointer: coarse)').matches) return 'touch';
  } catch {
    /* Ignore unsupported media queries. */
  }
  const nav = typeof navigator !== 'undefined' ? navigator : null;
  if (nav && ((nav.maxTouchPoints ?? 0) > 0 || 'ontouchstart' in window)) return 'touch';
  const width = window.innerWidth || 0;
  if (width > 0 && width <= 1024) return 'touch';
  return 'keys';
}

export function readControlMode(): ControlMode | null {
  const raw = readString(FIRST_RUN_KEYS.controlMode, '');
  return raw === 'touch' || raw === 'keys' ? raw : null;
}

export function saveControlMode(mode: ControlMode): void {
  if (mode !== 'touch' && mode !== 'keys') return;
  writeString(FIRST_RUN_KEYS.controlMode, mode);
}

function readFlag(key: string, fallback: boolean): boolean {
  const raw = readString(key, '');
  if (raw === '') return fallback;
  return readBool(key, fallback);
}

function writeFlag(key: string, value: boolean): void {
  writeString(key, value ? 'true' : 'false');
}

/** True when the tutorial is finished/skipped, including old saves from before nd.* keys. */
export function isTutorialDone(save?: Pick<SaveState, 'onboarded'> | null): boolean {
  const raw = readString(FIRST_RUN_KEYS.tutDone, '');
  if (raw !== '') return raw === 'true' || raw === '1' || raw === 'yes';
  return Boolean(save && save.onboarded === true);
}

/** Runtime-only marker: the tutorial actually opened (not just the launch card). */
const TUT_ACTIVE_KEY = 'nd.tutActive';
export function markTutorialActive(): void {
  writeString(TUT_ACTIVE_KEY, 'true');
}
export function clearTutorialActive(): void {
  writeString(TUT_ACTIVE_KEY, '');
}
export function isTutorialActive(): boolean {
  return readString(TUT_ACTIVE_KEY, '') === 'true';
}

export function hasSeenIntro(): boolean {
  return readFlag(FIRST_RUN_KEYS.seenIntro, false);
}

export function markIntroSeen(): void {
  writeFlag(FIRST_RUN_KEYS.seenIntro, true);
}

export function markTutorialDone(): void {
  writeFlag(FIRST_RUN_KEYS.tutDone, true);
  writeString(FIRST_RUN_KEYS.tutBeat, '0');
  writeFlag(FIRST_RUN_KEYS.seenIntro, true);
  writeString(FIRST_RUN_KEYS.tutDone, 'true');
  clearTutorialActive();
}

/** Initialise fresh first-run keys: nd.tutDone false, nd.tutBeat 0, nd.name, nd.controlMode. */
export function initFirstRunKeys(save: Pick<SaveState, 'onboarded'> | null, mode: ControlMode, name: string): void {
  if (isTutorialDone(save)) {
    writeString(FIRST_RUN_KEYS.tutDone, 'true');
    writeString(FIRST_RUN_KEYS.tutBeat, '0');
    if (readString(FIRST_RUN_KEYS.seenIntro, '') === '') writeFlag(FIRST_RUN_KEYS.seenIntro, true);
  } else {
    if (readString(FIRST_RUN_KEYS.tutDone, '') === '') writeString(FIRST_RUN_KEYS.tutDone, 'false');
    if (readString(FIRST_RUN_KEYS.tutBeat, '') === '') writeString(FIRST_RUN_KEYS.tutBeat, '0');
    if (readString(FIRST_RUN_KEYS.seenIntro, '') === '') writeString(FIRST_RUN_KEYS.seenIntro, 'false');
  }
  writeString(FIRST_RUN_KEYS.name, name);
  writeString(FIRST_RUN_KEYS.controlMode, mode);
}

export function readTutorialBeat(): number {
  const raw = readString(FIRST_RUN_KEYS.tutBeat, '0');
  const n = Number(raw);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(TUTORIAL_BEATS.length - 1, Math.trunc(n)));
}

export function saveTutorialBeat(beat: number): void {
  const safe = Math.max(0, Math.min(TUTORIAL_BEATS.length - 1, Math.trunc(beat)));
  writeString(FIRST_RUN_KEYS.tutBeat, String(safe));
  writeFlag(FIRST_RUN_KEYS.seenIntro, true);
}

export function getStoredName(): string {
  const raw = readString(FIRST_RUN_KEYS.name, '');
  return raw;
}

export function saveStoredName(name: string): void {
  writeString(FIRST_RUN_KEYS.name, name);
}

export function tutorialLine(beat: number, lang: Locale = getLang()): string {
  const safe = Math.max(0, Math.min(TUTORIAL_BEATS.length - 1, Math.trunc(beat)));
  return t(TUTORIAL_BEATS[safe].key, lang);
}
