/**
 * Backup code export/import for the main NEON DODGE save (`neonDodge.save`).
 *
 * Export turns the complete current save, plus the campaign store, into one
 * copyable text code:
 *
 *   ND1.<8-hex checksum>.<base64url JSON of the save + campaign>
 *
 * Pass J item 8: Settings parses and validates the whole backup in memory with
 * `previewBackupCode` before it shows the restore preview. Nothing is written
 * while parsing. `confirmBackupRestore` builds the full replacement save in
 * memory and commits every changed key once; if a write fails, every touched
 * key is restored to its old value.
 *
 * Import checks the version, checksum and save shape. Old ND1 codes without a
 * campaign still parse. A bad, cut-off or tampered code changes nothing.
 */

import {
  CampaignStore,
  emptyCampaign,
  sameCampaign,
  sanitizeCampaign,
  type CampaignState,
} from './game/campaignSave';
import { SAVE_VERSION, dateKey, SaveStore, defaultSave, sanitizeSave, sameSave, type SaveState } from './game/save';
import { STORAGE_KEYS } from './game/config';
import {
  BACKUP_REMINDER_KEYS,
  applyBackupReminderPayload,
  backupReminderExportData,
  isBackupReminderPayload,
  markBackupReminderDone,
  sanitizeBackupReminderPayload,
  type BackupReminderExport,
} from './game/backupReminder';
import { LANG_KEY } from './i18n';
/** Prefix of the current backup code format. */
export const BACKUP_CODE_VERSION = 'ND1';

const CHECKSUM_LENGTH = 8;
/** Stable copy of Storage methods so a failed transaction can restore its snapshot. */
const NATIVE_SET_ITEM = typeof Storage !== 'undefined' ? Storage.prototype.setItem : null;
const NATIVE_REMOVE_ITEM = typeof Storage !== 'undefined' ? Storage.prototype.removeItem : null;

export interface ImportSaveCodeResult {
  ok: boolean;
  message: string;
}

export interface BackupPreviewCounts {
  version: number;
  sparks: number;
  cratesOpened: number;
  skinsOwned: number;
  badges: number;
  noProgress: boolean;
}

export interface BackupRestorePlan {
  save: SaveState;
  campaign: CampaignState;
  reminder: BackupReminderExport | null;
  /** Progress keys carried by the backup, or null when an old code has none. */
  progress: Record<string, string> | null;
  preview: BackupPreviewCounts;
}

export type BackupPreviewResult =
  | { ok: false; reason: 'empty' | 'invalid' | 'newer'; message: string }
  | { ok: true; preview: BackupPreviewCounts; plan: BackupRestorePlan };

export type BackupRestoreResult = { ok: true } | { ok: false; message: string };

type StampKey =
  | 'sparksAt'
  | 'skinAt'
  | 'themeAt'
  | 'soundAt'
  | 'musicAt'
  | 'volumeAt'
  | 'volSfxAt'
  | 'volMusicAt'
  | 'ballSpeedAt'
  | 'controlsAt'
  | 'leftHandedAt'
  | 'shakeAt'
  | 'reduceMotionAt'
  | 'hapticsAt'
  | 'langAt'
  | 'muteAt'
  | 'mutedAt'
  | 'calmPlayAt'
  | 'calmSofterAt'
  | 'calmNoBgAt'
  | 'calmSteadyAt'
  | 'onboardedAt';

/** Save fields that belong to this device's settings, not to imported progress. */
const KEPT_SETTING_FIELDS = [
  'sound',
  'soundAt',
  'music',
  'musicAt',
  'volume',
  'volumeAt',
  'volSfx',
  'volSfxAt',
  'volMusic',
  'volMusicAt',
  'ballSpeed',
  'ballSpeedAt',
  'controls',
  'controlsAt',
  'leftHanded',
  'leftHandedAt',
  'shake',
  'shakeAt',
  'reduceMotion',
  'reduceMotionAt',
  'haptics',
  'hapticsAt',
  'lang',
  'langAt',
  'mute',
  'muteAt',
  'muted',
  'mutedAt',
  'textSize',
  'textSizeAt',
  'contrast',
  'contrastAt',
  'calmPlay',
  'calmPlayAt',
  'calmSofter',
  'calmSofterAt',
  'calmNoBg',
  'calmNoBgAt',
  'calmSteady',
  'calmSteadyAt',
  'softerFx',
  'softerFxAt',
  'stillBg',
  'stillBgAt',
  'steadyField',
  'steadyFieldAt',
  'oneThumb',
  'oneThumbAt',
  'theme',
  'themeAt',
] as const;

function failure(message: string): ImportSaveCodeResult {
  return { ok: false, message };
}

/** Short 32-bit FNV-1a checksum as 8 lowercase hex chars. */
function checksumOf(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(CHECKSUM_LENGTH, '0');
}

function encodeBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Decode base64url to text. Returns null for any invalid input. */
function decodeBase64Url(payload: string): string | null {
  if (!/^[A-Za-z0-9_-]+$/.test(payload) || payload.length % 4 === 1) return null;
  const padded = payload.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (payload.length % 4)) % 4);
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** True when the decoded value has the required fields of the existing save object. */
function hasSaveFields(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value)) return false;
  return (
    typeof value.best === 'number' &&
    Number.isFinite(value.best) &&
    typeof value.sparks === 'number' &&
    Number.isFinite(value.sparks) &&
    Array.isArray(value.owned) &&
    typeof value.skin === 'string' &&
    typeof value.theme === 'string' &&
    typeof value.sound === 'boolean'
  );
}

/** True when the decoded value has the required fields of the existing save object. */
function looksLikeSave(value: unknown): value is SaveState & { campaign?: unknown } {
  if (!isRecord(value)) return false;
  const r = value;
  return (r.v === 1 || r.v === 2 || r.v === SAVE_VERSION) && hasSaveFields(r);
}

function storedLanguage(): 'en' | 'zh' {
  try {
    const raw = typeof window !== 'undefined' ? window.localStorage.getItem(LANG_KEY) : null;
    return raw === 'zh' ? 'zh' : 'en';
  } catch {
    return 'en';
  }
}

/** True when the backup payload carries a campaign object shape. */
function looksLikeCampaign(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value)) return false;
  return 'levels' in value || 'unlockedCosmetics' in value || 'achievements' in value || 'daily' in value;
}

/** Progress keys restored from a backup; never settings, language, tour or error-log keys. */
export function isBackupProgressKey(key: string): boolean {
  return (
    key === 'nd.stats' ||
    key.startsWith('nd.st.') ||
    key === 'nd.rec.rooms' ||
    key.startsWith('nd.dc') ||
    key.startsWith('nd.q') ||
    key.startsWith('nd.wg') ||
    key === 'nd.col.fav' ||
    key === 'nd.hs.notice'
  );
}

function safeStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function listStorageKeys(storage: Storage): string[] {
  const keys: string[] = [];
  try {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (typeof key === 'string') keys.push(key);
    }
  } catch {
    /* Storage blocked. */
  }
  return keys;
}

/** Snapshot local progress keys for export. Missing keys stay missing; values are copied verbatim. */
function readProgressSnapshot(): Record<string, string> | null {
  const storage = safeStorage();
  if (!storage) return null;
  const keys = listStorageKeys(storage).filter(isBackupProgressKey).sort();
  if (keys.length === 0) return null;
  const out: Record<string, string> = {};
  for (const key of keys) {
    try {
      const value = storage.getItem(key);
      if (value !== null) out[key] = value;
    } catch {
      /* Skip an unreadable key. */
    }
  }
  return Object.keys(out).length > 0 ? out : null;
}

function readCurrentSave(storage: Storage): SaveState {
  const parse = (key: string): SaveState | null => {
    try {
      const raw = storage.getItem(key);
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      return isRecord(parsed) ? sanitizeSave(parsed) : null;
    } catch {
      return null;
    }
  };
  return parse(STORAGE_KEYS.save) ?? parse(STORAGE_KEYS.saveBackup) ?? defaultSave();
}

function withKeptSettings(imported: SaveState, current: SaveState): SaveState {
  const out = { ...imported, v: SAVE_VERSION } as unknown as Record<string, unknown>;
  const source = current as unknown as Record<string, unknown>;
  for (const key of KEPT_SETTING_FIELDS) out[key] = source[key];
  return out as unknown as SaveState;
}

type DecodeResult =
  | { ok: false; reason: 'empty' | 'invalid' | 'newer'; oldMessage: string }
  | {
      ok: true;
      rawSave: Record<string, unknown>;
      save: SaveState;
      campaign: CampaignState | null;
      reminder: BackupReminderExport | null;
      progress: Record<string, string> | null;
      lang: 'en' | 'zh' | null;
    };

/**
 * One decoder used by both the legacy direct import (DEV panel and unit tests)
 * and the preview/confirm restore flow. It is pure: it never reads or writes storage.
 */
function decodeBackup(raw: string): DecodeResult {
  if (typeof raw !== 'string') return { ok: false, reason: 'empty', oldMessage: 'Enter a backup code first.' };
  const cleaned = raw.replace(/\s+/g, '');
  if (cleaned === '') return { ok: false, reason: 'empty', oldMessage: 'Enter a backup code first.' };

  const parts = cleaned.split('.');
  if (parts.length !== 3) {
    if (/^ND\d+$/i.test(parts[0] ?? '')) {
      return {
        ok: false,
        reason: 'invalid',
        oldMessage: 'That backup code is cut off. Paste the whole code and try again.',
      };
    }
    return { ok: false, reason: 'invalid', oldMessage: 'That is not a NEON DODGE backup code.' };
  }

  const [version, check, payload] = parts;
  const label = version.toUpperCase();
  if (label !== BACKUP_CODE_VERSION) {
    if (/^ND\d+$/.test(label)) {
      return {
        ok: false,
        reason: 'newer',
        oldMessage: `Backup code version ${label} is not supported here.`,
      };
    }
    return { ok: false, reason: 'invalid', oldMessage: 'That is not a NEON DODGE backup code.' };
  }
  if (!new RegExp(`^[0-9a-fA-F]{${CHECKSUM_LENGTH}}$`).test(check) || payload === '') {
    return {
      ok: false,
      reason: 'invalid',
      oldMessage: 'That backup code is damaged or cut off. Paste the whole code and try again.',
    };
  }
  if (checksumOf(payload) !== check.toLowerCase()) {
    return {
      ok: false,
      reason: 'invalid',
      oldMessage: 'That backup code is damaged or was changed. Paste the whole code and try again.',
    };
  }

  const json = decodeBase64Url(payload);
  if (json === null) {
    return {
      ok: false,
      reason: 'invalid',
      oldMessage: 'That backup code is damaged or was changed. Paste the whole code and try again.',
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { ok: false, reason: 'invalid', oldMessage: 'That backup code does not contain a valid save.' };
  }
  if (!isRecord(parsed)) {
    return {
      ok: false,
      reason: 'invalid',
      oldMessage: 'That backup code does not contain a valid NEON DODGE save.',
    };
  }
  const rawVersion = typeof parsed.v === 'number' && Number.isFinite(parsed.v) ? Math.trunc(parsed.v) : NaN;
  if (rawVersion > SAVE_VERSION) {
    return {
      ok: false,
      reason: 'newer',
      oldMessage: 'That backup code does not contain a valid NEON DODGE save.',
    };
  }
  if (!hasSaveFields(parsed)) {
    return {
      ok: false,
      reason: 'invalid',
      oldMessage: 'That backup code does not contain a valid NEON DODGE save.',
    };
  }
  if (!looksLikeSave(parsed)) {
    return {
      ok: false,
      reason: 'invalid',
      oldMessage: 'That backup code does not contain a valid NEON DODGE save.',
    };
  }

  const importedLang =
    (parsed as { lang?: unknown }).lang === 'zh'
      ? 'zh'
      : (parsed as { lang?: unknown }).lang === 'en'
        ? 'en'
        : null;
  let importedCampaign: CampaignState | null = null;
  if (parsed.campaign !== undefined) {
    if (!looksLikeCampaign(parsed.campaign)) {
      return {
        ok: false,
        reason: 'invalid',
        oldMessage: 'That backup code does not contain a valid NEON DODGE save.',
      };
    }
    importedCampaign = sanitizeCampaign(parsed.campaign);
  }
  let importedBackupReminder: BackupReminderExport | null = null;
  const rawBackupReminder = (parsed as { backupReminder?: unknown }).backupReminder;
  if (rawBackupReminder !== undefined) {
    if (!isBackupReminderPayload(rawBackupReminder)) {
      return {
        ok: false,
        reason: 'invalid',
        oldMessage: 'That backup code does not contain a valid NEON DODGE save.',
      };
    }
    importedBackupReminder = sanitizeBackupReminderPayload(rawBackupReminder);
  }
  let importedProgress: Record<string, string> | null = null;
  const rawProgress = (parsed as { progress?: unknown }).progress;
  if (rawProgress !== undefined) {
    if (!isRecord(rawProgress)) {
      return {
        ok: false,
        reason: 'invalid',
        oldMessage: 'That backup code does not contain a valid NEON DODGE save.',
      };
    }
    importedProgress = {};
    for (const [key, value] of Object.entries(rawProgress)) {
      // Never accept settings, language, tour, error-log or dev keys from a backup payload.
      if (!isBackupProgressKey(key)) continue;
      if (typeof value === 'string') importedProgress[key] = value;
    }
  }

  return {
    ok: true,
    rawSave: parsed,
    save: sanitizeSave(parsed),
    campaign: importedCampaign,
    reminder: importedBackupReminder,
    progress: importedProgress,
    lang: importedLang,
  };
}

/**
 * Encode the whole current save and campaign as one compact text code.
 * The code is prefix + checksum + base64url JSON, safe to copy and paste.
 */
export function encodeSaveCode(): string {
  const store = new SaveStore();
  const state = sanitizeSave(store.current);
  const defaults = defaultSave() as unknown as Record<string, unknown>;
  const compact: Record<string, unknown> = {};
  // Keep the keys looksLikeSave() requires, plus every value that differs from defaults.
  // `onboarded` is always kept: a missing `onboarded` is treated as an old returning save (true).
  const required = new Set(['v', 'best', 'sparks', 'owned', 'skin', 'theme', 'sound', 'onboarded']);
  for (const [key, value] of Object.entries(state as unknown as Record<string, unknown>)) {
    if (required.has(key) || JSON.stringify(value) !== JSON.stringify(defaults[key])) compact[key] = value;
  }
  const campaign = sanitizeCampaign(new CampaignStore().current);
  // Pass F: include the eight local backup reminder keys when there is reminder state to carry.
  // Default reminder values stay out of the payload so a default save code keeps its compact size.
  // Export success sets done=1, so the payload carries the post-export done=1 and stays deterministic.
  const reminder = backupReminderExportData();
  const hasReminderState =
    reminder.need === 1 ||
    reminder.last > 0 ||
    reminder.later > 0 ||
    reminder.got > 0 ||
    reminder.off === 1 ||
    reminder.dayCount > 0 ||
    reminder.dayLast !== '';
  const backupReminder = hasReminderState ? { ...reminder, done: 1 } : undefined;
  const progress = readProgressSnapshot();
  const payload = encodeBase64Url(
    JSON.stringify({
      ...compact,
      campaign,
      lang: storedLanguage(),
      ...(backupReminder ? { backupReminder } : {}),
      ...(progress ? { progress } : {}),
    }),
  );
  const code = `${BACKUP_CODE_VERSION}.${checksumOf(payload)}.${payload}`;
  // Export code success sets nd.bk.done=1 forever.
  markBackupReminderDone();
  return code;
}

/**
 * Validate a backup code and restore the save through the normal save store.
 * Legacy direct path used by the DEV panel and existing tests. Settings uses
 * previewBackupCode + confirmBackupRestore instead.
 * Bad, truncated or tampered codes change nothing and return `ok: false`.
 */
export function importSaveCode(raw: string): ImportSaveCodeResult {
  const decoded = decodeBackup(raw);
  if (!decoded.ok) return failure(decoded.oldMessage);

  const imported = decoded.save;
  const importedCampaign = decoded.campaign;
  const importedLang = decoded.lang;
  const importedBackupReminder = decoded.reminder;
  try {
    const store = new SaveStore();
    const stored = store.readStored();
    // mergeWrite unions current and imported badgePaid; imported earned badges are already
    // marked paid with 0 SPARKS by sanitizeSave.
    const merged = store.mergeWrite(restorePatch(imported, stored));
    // Read back to confirm the normal save path actually wrote to storage.
    const after = store.readStored();
    if (!sameSave(merged, after)) return failure('Could not write the save on this device.');
    let campaignState = new CampaignStore().current;
    if (importedCampaign) {
      const campaignStore = new CampaignStore();
      const mergedCampaign = campaignStore.mergeWrite(importedCampaign);
      const campaignAfter = campaignStore.readStored();
      if (!sameCampaign(mergedCampaign, campaignAfter)) {
        return failure('Could not restore the campaign on this device.');
      }
      campaignState = mergedCampaign;
    }
    if (importedLang) {
      try {
        window.localStorage.setItem(LANG_KEY, importedLang);
      } catch {
        /* Language is still applied from storage when available. */
      }
    }
    // Restore the eight local backup reminder keys from new codes; old codes keep local values.
    if (importedBackupReminder && !applyBackupReminderPayload(importedBackupReminder)) {
      return failure('Could not restore the save on this device.');
    }
    // Import code success hides the reminder forever, even for old codes without reminder keys.
    markBackupReminderDone();
    // Run one achievement check after the import. Paid/imported badges never pay again, so
    // importing the same code twice adds 0 SPARKS the second time.
    store.checkAchievements(campaignState, dateKey(), Date.now());
  } catch {
    return failure('Could not restore the save on this device.');
  }
  return { ok: true, message: 'Save restored from backup code.' };
}

function backupCount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0;
  return Math.min(1_000_000_000, Math.trunc(value));
}

function campaignHasProgress(campaign: CampaignState): boolean {
  return (
    Object.keys(campaign.levels).length > 0 ||
    campaign.unlockedCosmetics.length > 0 ||
    Object.keys(campaign.achievements).length > 0 ||
    campaign.daily.length > 0
  );
}

/**
 * Parse and validate the whole backup in memory and return preview counts.
 * This function never reads or writes storage. Bad, empty or newer backups
 * return a calm reason the Settings UI turns into its static line.
 */
export function previewBackupCode(raw: string): BackupPreviewResult {
  const decoded = decodeBackup(raw);
  if (!decoded.ok) {
    if (decoded.reason === 'empty') {
      return { ok: false, reason: 'empty', message: 'Enter a backup code first.' };
    }
    if (decoded.reason === 'newer') {
      return {
        ok: false,
        reason: 'newer',
        message: 'This backup is from a newer version. Update the game before loading it.',
      };
    }
    return {
      ok: false,
      reason: 'invalid',
      message: 'This backup code is not valid. Your save was not changed.',
    };
  }

  const rawSave = decoded.rawSave;
  const rawStats = isRecord(rawSave.stats) ? rawSave.stats : null;
  const version =
    typeof rawSave.v === 'number' && Number.isFinite(rawSave.v) ? Math.trunc(rawSave.v) : SAVE_VERSION;
  // Counts come from the backup object only. A missing count shows 0; never guess from this device.
  const sparks = backupCount(rawSave.sparks);
  const cratesOpened = backupCount(rawStats ? rawStats.cratesOpened : undefined);
  const skinsOwned = Array.isArray(rawSave.owned) ? rawSave.owned.length : 0;
  const badges = Array.isArray(rawSave.badges) ? rawSave.badges.length : 0;
  const campaign = decoded.campaign ?? emptyCampaign();
  const hubClaims = decoded.save.dailyHub?.claims;
  const noProgress =
    decoded.save.best === 0 &&
    decoded.save.bestSteady === 0 &&
    sparks === 0 &&
    cratesOpened === 0 &&
    badges === 0 &&
    skinsOwned <= 1 &&
    decoded.save.daily.length === 0 &&
    (!Array.isArray(hubClaims) || hubClaims.length === 0) &&
    !campaignHasProgress(campaign);
  const preview: BackupPreviewCounts = {
    version,
    sparks,
    cratesOpened,
    skinsOwned,
    badges,
    noProgress,
  };
  return {
    ok: true,
    preview,
    plan: {
      save: decoded.save,
      campaign,
      reminder: decoded.reminder,
      progress: decoded.progress,
      preview,
    },
  };
}

function reminderWrites(reminder: BackupReminderExport | null): Array<[string, string]> {
  if (!reminder) return [[BACKUP_REMINDER_KEYS.done, '1']];
  const clean = sanitizeBackupReminderPayload({ ...reminder, done: 1 });
  return [
    [BACKUP_REMINDER_KEYS.need, String(clean.need)],
    [BACKUP_REMINDER_KEYS.last, String(clean.last)],
    [BACKUP_REMINDER_KEYS.later, String(clean.later)],
    [BACKUP_REMINDER_KEYS.got, String(clean.got)],
    [BACKUP_REMINDER_KEYS.off, String(clean.off)],
    [BACKUP_REMINDER_KEYS.done, '1'],
    [BACKUP_REMINDER_KEYS.dayCount, String(clean.dayCount)],
    [BACKUP_REMINDER_KEYS.dayLast, clean.dayLast],
  ];
}

const CORE_RESTORE_KEYS = [
  STORAGE_KEYS.save,
  STORAGE_KEYS.saveBackup,
  STORAGE_KEYS.best,
  STORAGE_KEYS.campaign,
  STORAGE_KEYS.campaignBackup,
] as const;

function rollbackStorage(storage: Storage, snapshot: Map<string, string | null>): void {
  for (const [key, value] of snapshot) {
    try {
      if (value === null) {
        if (NATIVE_REMOVE_ITEM && storage instanceof Storage) NATIVE_REMOVE_ITEM.call(storage, key);
        else storage.removeItem(key);
      } else if (NATIVE_SET_ITEM && storage instanceof Storage) {
        NATIVE_SET_ITEM.call(storage, key, value);
      } else {
        storage.setItem(key, value);
      }
    } catch {
      /* Best-effort rollback after a storage failure. */
    }
  }
}

/**
 * Confirm the preview: build the full replacement save in memory using this
 * device's current settings, then commit all changed keys once. Any write
 * error restores every touched key and leaves the old save in place.
 */
export function confirmBackupRestore(plan: BackupRestorePlan): BackupRestoreResult {
  const storage = safeStorage();
  if (!storage) return { ok: false, message: 'Could not restore the save on this device.' };

  const currentSave = readCurrentSave(storage);
  const nextSave = withKeptSettings(plan.save, currentSave);
  const nextCampaign = sanitizeCampaign(plan.campaign);
  const saveJson = JSON.stringify(nextSave);
  const campaignJson = JSON.stringify(nextCampaign);

  const finalProgress: Record<string, string> = {};
  if (plan.progress) {
    for (const [key, value] of Object.entries(plan.progress)) {
      if (isBackupProgressKey(key) && typeof value === 'string') finalProgress[key] = value;
    }
  }
  const currentProgress = listStorageKeys(storage).filter(isBackupProgressKey);
  const reminder = reminderWrites(plan.reminder);

  const snapshot = new Map<string, string | null>();
  const remember = (key: string): void => {
    if (snapshot.has(key)) return;
    try {
      snapshot.set(key, storage.getItem(key));
    } catch {
      snapshot.set(key, null);
    }
  };
  for (const key of CORE_RESTORE_KEYS) remember(key);
  for (const key of currentProgress) remember(key);
  for (const key of Object.keys(finalProgress)) remember(key);
  for (const [key] of reminder) remember(key);

  const ops: Array<[string, string | null]> = [
    [STORAGE_KEYS.save, saveJson],
    [STORAGE_KEYS.saveBackup, saveJson],
    [STORAGE_KEYS.best, String(nextSave.best)],
    [STORAGE_KEYS.campaign, campaignJson],
    [STORAGE_KEYS.campaignBackup, campaignJson],
  ];
  for (const key of currentProgress) {
    if (!(key in finalProgress)) ops.push([key, null]);
  }
  for (const [key, value] of Object.entries(finalProgress)) ops.push([key, value]);
  for (const [key, value] of reminder) ops.push([key, value]);

  try {
    for (const [key, value] of ops) {
      if (value === null) storage.removeItem(key);
      else storage.setItem(key, value);
    }
    if (
      storage.getItem(STORAGE_KEYS.save) !== saveJson ||
      storage.getItem(STORAGE_KEYS.best) !== String(nextSave.best) ||
      storage.getItem(STORAGE_KEYS.campaign) !== campaignJson
    ) {
      throw new Error('Backup restore verification failed.');
    }
  } catch {
    rollbackStorage(storage, snapshot);
    return { ok: false, message: 'Could not restore the save on this device.' };
  }
  return { ok: true };
}

/**
 * Build the patch for `SaveStore.mergeWrite`. Imported values win over older
 * or equal timestamps; when the target has a newer timestamp for a different
 * value, the imported stamp is moved just above it so the backup still wins
 * through the normal merge.
 */
function restorePatch(imported: SaveState, stored: SaveState): Partial<SaveState> {
  const patch: SaveState = { ...imported };

  const force = (key: StampKey, importedAt: number, storedAt: number, sameValue: boolean): void => {
    if (importedAt > storedAt) return;
    if (sameValue) return;
    if (importedAt === storedAt || importedAt < storedAt) patch[key] = storedAt + 1;
  };

  force('sparksAt', imported.sparksAt, stored.sparksAt, imported.sparks === stored.sparks);
  force('skinAt', imported.skinAt, stored.skinAt, imported.skin === stored.skin);
  force('themeAt', imported.themeAt, stored.themeAt, imported.theme === stored.theme);
  force('soundAt', imported.soundAt, stored.soundAt, imported.sound === stored.sound);
  force('musicAt', imported.musicAt, stored.musicAt, imported.music === stored.music);
  force('volumeAt', imported.volumeAt, stored.volumeAt, imported.volume === stored.volume);
  force('volSfxAt', imported.volSfxAt, stored.volSfxAt, imported.volSfx === stored.volSfx);
  force('volMusicAt', imported.volMusicAt, stored.volMusicAt, imported.volMusic === stored.volMusic);
  force('ballSpeedAt', imported.ballSpeedAt, stored.ballSpeedAt, imported.ballSpeed === stored.ballSpeed);
  force('controlsAt', imported.controlsAt, stored.controlsAt, imported.controls === stored.controls);
  force('leftHandedAt', imported.leftHandedAt, stored.leftHandedAt, imported.leftHanded === stored.leftHanded);
  force('shakeAt', imported.shakeAt, stored.shakeAt, imported.shake === stored.shake);
  force(
    'reduceMotionAt',
    imported.reduceMotionAt,
    stored.reduceMotionAt,
    imported.reduceMotion === stored.reduceMotion,
  );
  force('hapticsAt', imported.hapticsAt, stored.hapticsAt, imported.haptics === stored.haptics);
  force('langAt', imported.langAt, stored.langAt, imported.lang === stored.lang);
  force('muteAt', imported.muteAt, stored.muteAt, imported.mute === stored.mute);
  force('mutedAt', imported.mutedAt, stored.mutedAt, imported.muted === stored.muted);
  force('calmPlayAt', imported.calmPlayAt, stored.calmPlayAt, imported.calmPlay === stored.calmPlay);
  force('calmSofterAt', imported.calmSofterAt, stored.calmSofterAt, imported.calmSofter === stored.calmSofter);
  force('calmNoBgAt', imported.calmNoBgAt, stored.calmNoBgAt, imported.calmNoBg === stored.calmNoBg);
  force('calmSteadyAt', imported.calmSteadyAt, stored.calmSteadyAt, imported.calmSteady === stored.calmSteady);
  force('onboardedAt', imported.onboardedAt, stored.onboardedAt, imported.onboarded === stored.onboarded);

  return patch;
}
