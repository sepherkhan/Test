/**
 * Backup code export/import for the main NEON DODGE save (`neonDodge.save`).
 *
 * Export turns the complete current save, plus the campaign store, into one
 * copyable text code:
 *
 *   ND1.<8-hex checksum>.<base64url JSON of the save + campaign>
 *
 * Import checks the version, checksum and save shape, then applies the save
 * through the normal `SaveStore` read-merge-write path so `neonDodge.save`
 * and its `neonDodge.best` mirror stay in sync, and restores the campaign
 * through the normal `CampaignStore` read-merge-write path. Old ND1 codes
 * without a campaign still import. A bad, cut-off or tampered code changes
 * nothing.
 */

import {
  CampaignStore,
  sameCampaign,
  sanitizeCampaign,
  type CampaignState,
} from './game/campaignSave';
import { SAVE_VERSION, dateKey, SaveStore, defaultSave, sanitizeSave, sameSave, type SaveState } from './game/save';
import {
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

export interface ImportSaveCodeResult {
  ok: boolean;
  message: string;
}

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

/** True when the decoded value has the required fields of the existing save object. */
function looksLikeSave(value: unknown): value is SaveState & { campaign?: unknown } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const r = value as Record<string, unknown>;
  return (
    (r.v === 1 || r.v === 2 || r.v === SAVE_VERSION) &&
    typeof r.best === 'number' &&
    Number.isFinite(r.best) &&
    typeof r.sparks === 'number' &&
    Number.isFinite(r.sparks) &&
    Array.isArray(r.owned) &&
    typeof r.skin === 'string' &&
    typeof r.theme === 'string' &&
    typeof r.sound === 'boolean'
  );
}

/** Read the language choice stored outside the save shape. */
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
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const r = value as Record<string, unknown>;
  return 'levels' in r || 'unlockedCosmetics' in r || 'achievements' in r || 'daily' in r;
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
  const payload = encodeBase64Url(
    JSON.stringify({ ...compact, campaign, lang: storedLanguage(), ...(backupReminder ? { backupReminder } : {}) }),
  );
  const code = `${BACKUP_CODE_VERSION}.${checksumOf(payload)}.${payload}`;
  // Export code success sets nd.bk.done=1 forever.
  markBackupReminderDone();
  return code;
}

/**
 * Validate a backup code and restore the save through the normal save store.
 * Bad, truncated or tampered codes change nothing and return `ok: false`.
 */
export function importSaveCode(raw: string): ImportSaveCodeResult {
  if (typeof raw !== 'string') return failure('Enter a backup code first.');
  const cleaned = raw.replace(/\s+/g, '');
  if (cleaned === '') return failure('Enter a backup code first.');

  const parts = cleaned.split('.');
  if (parts.length !== 3) {
    if (/^ND\d+$/i.test(parts[0] ?? '')) {
      return failure('That backup code is cut off. Paste the whole code and try again.');
    }
    return failure('That is not a NEON DODGE backup code.');
  }

  const [version, check, payload] = parts;
  const label = version.toUpperCase();
  if (label !== BACKUP_CODE_VERSION) {
    if (/^ND\d+$/.test(label)) return failure(`Backup code version ${label} is not supported here.`);
    return failure('That is not a NEON DODGE backup code.');
  }
  if (!new RegExp(`^[0-9a-fA-F]{${CHECKSUM_LENGTH}}$`).test(check) || payload === '') {
    return failure('That backup code is damaged or cut off. Paste the whole code and try again.');
  }
  if (checksumOf(payload) !== check.toLowerCase()) {
    return failure('That backup code is damaged or was changed. Paste the whole code and try again.');
  }

  const json = decodeBase64Url(payload);
  if (json === null) {
    return failure('That backup code is damaged or was changed. Paste the whole code and try again.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return failure('That backup code does not contain a valid save.');
  }
  if (!looksLikeSave(parsed)) {
    return failure('That backup code does not contain a valid NEON DODGE save.');
  }
  const importedLang = (parsed as { lang?: unknown }).lang === 'zh' ? 'zh' : (parsed as { lang?: unknown }).lang === 'en' ? 'en' : null;
  let importedCampaign: CampaignState | null = null;
  if (parsed.campaign !== undefined) {
    if (!looksLikeCampaign(parsed.campaign)) {
      return failure('That backup code does not contain a valid NEON DODGE save.');
    }
    importedCampaign = sanitizeCampaign(parsed.campaign);
  }
  let importedBackupReminder: BackupReminderExport | null = null;
  const rawBackupReminder = (parsed as { backupReminder?: unknown }).backupReminder;
  if (rawBackupReminder !== undefined) {
    if (!isBackupReminderPayload(rawBackupReminder)) {
      return failure('That backup code does not contain a valid NEON DODGE save.');
    }
    importedBackupReminder = sanitizeBackupReminderPayload(rawBackupReminder);
  }

  const imported = sanitizeSave(parsed);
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
