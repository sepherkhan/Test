/**
 * Small first-run and install-hint metadata stored outside the versioned save:
 * `nd.seenIntro`, `nd.sessions`, `nd.installHint` and `nd.installNote`.
 *
 * Every read is safe when localStorage is blocked, and missing values default to 0.
 */

import { STORAGE_KEYS } from './config';

export const ND_KEYS = {
  seenIntro: 'nd.seenIntro',
  sessions: 'nd.sessions',
  installHint: 'nd.installHint',
  installNote: 'nd.installNote',
} as const;

function safeGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): boolean {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/** Parse an integer metadata value; missing, blank or malformed values are 0. */
export function parseNdInt(raw: string | null): number {
  if (raw === null) return 0;
  const trimmed = raw.trim();
  if (!/^-?\d+$/.test(trimmed)) return 0;
  const value = Number(trimmed);
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.trunc(value));
}

export function readNdInt(key: string): number {
  return parseNdInt(safeGet(key));
}

export function writeNdInt(key: string, value: number): boolean {
  return safeSet(key, String(Math.max(0, Math.trunc(Number.isFinite(value) ? value : 0))));
}

/** True when a save from before `nd.seenIntro` exists on this device. */
export function hasOldSave(): boolean {
  const keys = [
    STORAGE_KEYS.save,
    STORAGE_KEYS.saveBackup,
    STORAGE_KEYS.best,
    STORAGE_KEYS.bestLegacy,
    STORAGE_KEYS.coinsLegacy,
    STORAGE_KEYS.skinsLegacy,
    STORAGE_KEYS.skinLegacy,
    STORAGE_KEYS.themeLegacy,
    STORAGE_KEYS.dailyLegacy,
    STORAGE_KEYS.soundLegacy,
    STORAGE_KEYS.campaign,
  ];
  for (const key of keys) {
    const raw = safeGet(key);
    if (raw !== null && raw !== '') return true;
  }
  return false;
}

/** Read `nd.seenIntro`. An absent key with an old save migrates to true once. */
export function readSeenIntro(oldSave: boolean): boolean {
  const raw = safeGet(ND_KEYS.seenIntro);
  if (raw === null || raw === '') {
    if (oldSave) {
      safeSet(ND_KEYS.seenIntro, 'true');
      return true;
    }
    return false;
  }
  return raw === 'true' || raw === '1' || raw === 'yes';
}

export function writeSeenIntro(): boolean {
  return safeSet(ND_KEYS.seenIntro, 'true');
}

/** Count this launch. Missing/invalid values start at 0 before counting. */
export function countSession(): number {
  const next = readNdInt(ND_KEYS.sessions) + 1;
  writeNdInt(ND_KEYS.sessions, next);
  return next;
}

export function readInstallHint(): number {
  return readNdInt(ND_KEYS.installHint);
}

/** Missing install-hint metadata becomes an explicit 0 on first load. */
export function ensureInstallHint(): number {
  const raw = safeGet(ND_KEYS.installHint);
  if (raw === null || raw === '') safeSet(ND_KEYS.installHint, '0');
  return parseNdInt(raw);
}

export function writeInstallHint(value: number): void {
  writeNdInt(ND_KEYS.installHint, value);
}

/** True after the player dismisses the Home Screen save note once. */
export function readInstallNote(): boolean {
  return safeGet(ND_KEYS.installNote) === '1';
}

export function writeInstallNote(): void {
  safeSet(ND_KEYS.installNote, '1');
}
