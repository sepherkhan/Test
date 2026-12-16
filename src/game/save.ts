/**
 * One versioned save object (`neonDodge.save`) shared by every open tab.
 *
 * Every write is a read-merge-write:
 *   1. read the save from storage (merged with the old individual keys on load),
 *   2. merge it with the in-memory state: highest best, union of owned skins,
 *      newest spark balance / selected skin / theme / sound (by timestamp),
 *      union of recent daily dates,
 *   3. apply the operation (earn, spend, select) on top of the merged values,
 *   4. write the result back.
 *
 * The balance is merged by timestamp, not by max: each write starts from the
 * merged, up-to-date balance, so spends stick and concurrent earns add up,
 * while a stale tab with an older (possibly larger) balance can never undo a
 * newer write. Equal timestamps keep the stored value.
 *
 * So a stale tab can never write back an older value than what is in storage.
 * The old keys are migrated once and then removed. `neonDodge.best` is kept as
 * a plain number mirror of the best score.
 */

import { SHOP, STORAGE_KEYS } from './config';
import { ALL_SKINS, CRATE_LOOT_CATALOGUES, getSkin, isSkinId, STARTER_SKIN_ID, type CrateId } from './skins';
import { isCrateId } from './crates';
import { resolveLootOpen, type LootOpenResult } from './loot';
import { getTheme, isThemeId } from './themes';
import {
  claimDailyHub,
  emptyDailyHub,
  markDailyActivity,
  mergeDailyHub,
  sameDailyHub,
  sanitizeDailyHub,
  type DailyClaimOutcome,
  type DailyHubClaimId,
  type DailyHubKind,
  type DailyHubState,
} from './daily';
import type { SparksBreakdown } from './types';
import type { CampaignState } from './campaignSave';
import {
  backfillBadges,
  emptyStats,
  mergeBadgeLists,
  mergeStats,
  newlyEarnedBadges,
  previousDateKey,
  sameBadges,
  sameStats,
  sanitizeBadges,
  sanitizeStats,
  type BadgeId,
  type BadgeRecord,
  type SaveStats,
} from './badges';

export const SAVE_VERSION = 1;
/** Hard upper bound for a stored balance or best score (1 billion). */
export const MAX_SAVE_BALANCE = 1_000_000_000;
/** How many recent paid dates the daily bonus remembers. */
export const DAILY_KEEP = 14;
/** Player-facing settings ranges. Ball speed is a percent of the default input speed. */
export const BALL_SPEED_MIN = 50;
export const BALL_SPEED_MAX = 150;
export const BALL_SPEED_DEFAULT = 100;
export const VOLUME_DEFAULT = 70;

/** Public plain-key mirror names required by the Calm Play brief. */
export const CALM_MIRROR_KEYS = Object.freeze({
  calmPlay: 'nd.calmPlay',
  softerFx: 'nd.softerFx',
  stillBg: 'nd.stillBg',
  steadyField: 'nd.steadyField',
  volume: 'nd.volume',
  mute: 'nd.mute',
} as const);

export type ControlsMode = 'drag' | 'pads' | 'keys';
export type ShakeMode = 'off' | 'low' | 'full';
export const CONTROLS_MODES: readonly ControlsMode[] = ['drag', 'pads', 'keys'];
export const SHAKE_MODES: readonly ShakeMode[] = ['off', 'low', 'full'];

export interface SaveState {
  v: number;
  best: number;
  /** Separate local best for campaign runs with Steady field on. */
  bestSteady: number;
  sparks: number;
  /** Time (ms) the current balance was written. Newest wins when two tabs merge. */
  sparksAt: number;
  owned: string[];
  skin: string;
  /** Time (ms) the current skin was chosen. Newest wins when two tabs merge. */
  skinAt: number;
  theme: string;
  themeAt: number;
  /** Dates (YYYY-MM-DD) that already paid the daily bonus, oldest first. */
  daily: string[];
  /** Daily Hub claims (ids + UTC+8 date + timestamp), streak and today's activity flags. */
  dailyHub: DailyHubState;
  sound: boolean;
  soundAt: number;
  /** Background music switch (separate from sound effects). */
  music: boolean;
  musicAt: number;
  /** Sound volume 0..100. */
  volume: number;
  volumeAt: number;
  /** Mute all sound without changing the saved volume. */
  mute: boolean;
  muteAt: number;
  /** Calm Play preferences (default OFF). */
  calmPlay: boolean;
  calmPlayAt: number;
  softerFx: boolean;
  softerFxAt: number;
  stillBg: boolean;
  stillBgAt: number;
  steadyField: boolean;
  steadyFieldAt: number;
  /** Ball left-right move speed as a percent of the default (50..150). Input feel only. */
  ballSpeed: number;
  ballSpeedAt: number;
  controls: ControlsMode;
  controlsAt: number;
  leftHanded: boolean;
  leftHandedAt: number;
  shake: ShakeMode;
  shakeAt: number;
  /** Explicit reduce-motion choice, or null to follow the system setting. */
  reduceMotion: boolean | null;
  reduceMotionAt: number;
  haptics: boolean;
  hapticsAt: number;
  /** PASS C: premium opens since the last epic+ result (0..9). Missing in old saves = 0. */
  premiumPity: number;
  premiumPityAt: number;
  /** True once the first-run onboarding was completed or skipped. */
  onboarded: boolean;
  onboardedAt: number;
  /** Earned badges, one record per id (missing in saves made before the badges wall). */
  badges: BadgeRecord[];
  /** Lifetime counters for badge rules (missing in old saves). */
  stats: SaveStats;
  /** 1 once the one-time badge backfill has run on this save. */
  badgeMigration: number;
  updatedAt: number;
}

export interface RunCommitResult {
  score: number;
  best: number;
  isRecord: boolean;
  overBest: number;
  sparks: number;
  breakdown: SparksBreakdown;
}

const LEGACY_KEYS: readonly string[] = [
  STORAGE_KEYS.bestLegacy,
  STORAGE_KEYS.soundLegacy,
  STORAGE_KEYS.coinsLegacy,
  STORAGE_KEYS.skinsLegacy,
  STORAGE_KEYS.skinLegacy,
  STORAGE_KEYS.themeLegacy,
  STORAGE_KEYS.dailyLegacy,
];

const WATCH_KEYS = new Set<string>([
  STORAGE_KEYS.save,
  STORAGE_KEYS.saveBackup,
  STORAGE_KEYS.best,
  STORAGE_KEYS.campaign,
  STORAGE_KEYS.campaignBackup,
  ...LEGACY_KEYS,
]);

/** True when a `storage` event key can change the save. */
export function isSaveStorageKey(key: string | null): boolean {
  return key === null || WATCH_KEYS.has(key);
}

/** Local date as YYYY-MM-DD. */
export function dateKey(d: Date = new Date()): string {
  const month = `${d.getMonth() + 1}`.padStart(2, '0');
  const day = `${d.getDate()}`.padStart(2, '0');
  return `${d.getFullYear()}-${month}-${day}`;
}

export function isDateKey(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function safeGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Read one key and say whether storage could be read at all (blocked storage throws). */
function readRaw(key: string): { ok: boolean; value: string | null } {
  try {
    return { ok: true, value: window.localStorage.getItem(key) };
  } catch {
    return { ok: false, value: null };
  }
}

/** True when a raw save still lists retired skin ids (old box/shop/level/event skins) that must be cleaned. */
/** True when a readable save predates the Calm Play fields and needs a migration write. */
function saveNeedsCalmMigration(raw: string | null): boolean {
  if (!raw) return false;
  try {
    const obj = JSON.parse(raw) as Record<string, unknown> | null;
    if (!obj || typeof obj !== 'object') return false;
    return (
      typeof obj.calmPlay !== 'boolean' ||
      typeof obj.softerFx !== 'boolean' ||
      typeof obj.stillBg !== 'boolean' ||
      typeof obj.steadyField !== 'boolean' ||
      typeof obj.volume !== 'number' ||
      typeof obj.mute !== 'boolean'
    );
  } catch {
    return false;
  }
}

function saveNeedsSkinCleanup(raw: string | null): boolean {
  if (!raw) return false;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
    const r = parsed as Record<string, unknown>;
    if (Array.isArray(r.owned) && r.owned.some((id) => typeof id === 'string' && !isSkinId(id))) return true;
    return typeof r.skin === 'string' && !isSkinId(r.skin);
  } catch {
    return false;
  }
}

/** True when a parsed value has the shape of a save object (not an empty or foreign object). */
function looksLikeSave(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const r = value as Record<string, unknown>;
  const numish = (v: unknown) => typeof v === 'number' || typeof v === 'string';
  return numish(r.best) || numish(r.sparks) || Array.isArray(r.owned);
}

/** Parse stored save JSON. Returns null when it is absent, unreadable or not a save object. */
function parseSaveRaw(raw: string | null): SaveState | null {
  if (raw === null || raw === '') return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!looksLikeSave(parsed)) return null;
    return sanitizeSave(parsed);
  } catch {
    return null;
  }
}

function readNumberish(key: string): number {
  const raw = safeGet(key);
  if (raw === null || raw === '') return NaN;
  const n = Number(raw);
  return Number.isFinite(n) ? n : NaN;
}

function readListish(key: string): string[] {
  const raw = safeGet(key);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: string[] = [];
    for (const item of parsed) if (typeof item === 'string' && item.length > 0 && !out.includes(item)) out.push(item);
    return out;
  } catch {
    return [];
  }
}

function toInt(value: unknown, fallback = 0): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.trunc(n);
}

function clampInt(value: unknown, min: number, max: number, fallback = 0): number {
  return Math.max(min, Math.min(max, toInt(value, fallback)));
}

function stamp(value: unknown): number {
  const n = typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.trunc(value) : 0;
  return Math.min(n, 8_640_000_000_000_000);
}

export function defaultSave(): SaveState {
  // The first crate character is the always-owned starter skin.
  const owned = [STARTER_SKIN_ID];
  return {
    v: SAVE_VERSION,
    best: 0,
    bestSteady: 0,
    sparks: 0,
    sparksAt: 0,
    owned,
    skin: STARTER_SKIN_ID,
    skinAt: 0,
    theme: getTheme(null).id,
    themeAt: 0,
    daily: [],
    dailyHub: emptyDailyHub(),
    sound: true,
    soundAt: 0,
    music: true,
    musicAt: 0,
    volume: VOLUME_DEFAULT,
    volumeAt: 0,
    mute: false,
    muteAt: 0,
    calmPlay: false,
    calmPlayAt: 0,
    softerFx: false,
    softerFxAt: 0,
    stillBg: false,
    stillBgAt: 0,
    steadyField: false,
    steadyFieldAt: 0,
    ballSpeed: BALL_SPEED_DEFAULT,
    ballSpeedAt: 0,
    controls: 'drag',
    controlsAt: 0,
    leftHanded: false,
    leftHandedAt: 0,
    shake: 'full',
    shakeAt: 0,
    reduceMotion: null,
    reduceMotionAt: 0,
    haptics: true,
    hapticsAt: 0,
    premiumPity: 0,
    premiumPityAt: 0,
    onboarded: false,
    onboardedAt: 0,
    badges: [],
    stats: emptyStats(),
    badgeMigration: 0,
    updatedAt: 0,
  };
}

/** Validate and clamp anything read from storage or a debug snapshot. */
export function sanitizeSave(raw: unknown): SaveState {
  const base = defaultSave();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Record<string, unknown>;

  const owned = new Set<string>(base.owned);
  if (Array.isArray(r.owned)) {
    for (const id of r.owned) if (typeof id === 'string' && isSkinId(id)) owned.add(id);
  }
  const skin = typeof r.skin === 'string' && isSkinId(r.skin) && owned.has(r.skin) ? r.skin : base.skin;
  const theme = typeof r.theme === 'string' && isThemeId(r.theme) ? r.theme : base.theme;

  const daily: string[] = [];
  if (Array.isArray(r.daily)) {
    for (const d of r.daily) if (isDateKey(d) && !daily.includes(d)) daily.push(d);
  }
  while (daily.length > DAILY_KEEP) daily.shift();

  // Older saves predate onboarding: treat them as returning players so they are never blocked.
  const hasOnboarded = typeof r.onboarded === 'boolean';
  return {
    v: SAVE_VERSION,
    best: clampInt(r.best, 0, MAX_SAVE_BALANCE, 0),
    bestSteady: clampInt(r.bestSteady, 0, MAX_SAVE_BALANCE, 0),
    sparks: clampInt(r.sparks, 0, MAX_SAVE_BALANCE, 0),
    sparksAt: stamp(r.sparksAt),
    owned: Array.from(owned).filter(isSkinId),
    skin,
    skinAt: stamp(r.skinAt),
    theme,
    themeAt: stamp(r.themeAt),
    daily,
    dailyHub: sanitizeDailyHub(r.dailyHub),
    sound: typeof r.sound === 'boolean' ? r.sound : true,
    soundAt: stamp(r.soundAt),
    music: typeof r.music === 'boolean' ? r.music : true,
    musicAt: stamp(r.musicAt),
    volume: clampInt(r.volume, 0, 100, base.volume),
    volumeAt: stamp(r.volumeAt),
    mute: typeof r.mute === 'boolean' ? r.mute : base.mute,
    muteAt: stamp(r.muteAt),
    calmPlay: typeof r.calmPlay === 'boolean' ? r.calmPlay : base.calmPlay,
    calmPlayAt: stamp(r.calmPlayAt),
    softerFx: typeof r.softerFx === 'boolean' ? r.softerFx : base.softerFx,
    softerFxAt: stamp(r.softerFxAt),
    stillBg: typeof r.stillBg === 'boolean' ? r.stillBg : base.stillBg,
    stillBgAt: stamp(r.stillBgAt),
    steadyField: typeof r.steadyField === 'boolean' ? r.steadyField : base.steadyField,
    steadyFieldAt: stamp(r.steadyFieldAt),
    ballSpeed: clampInt(r.ballSpeed, BALL_SPEED_MIN, BALL_SPEED_MAX, base.ballSpeed),
    ballSpeedAt: stamp(r.ballSpeedAt),
    controls:
      typeof r.controls === 'string' && (CONTROLS_MODES as readonly string[]).includes(r.controls)
        ? (r.controls as ControlsMode)
        : base.controls,
    controlsAt: stamp(r.controlsAt),
    leftHanded: typeof r.leftHanded === 'boolean' ? r.leftHanded : base.leftHanded,
    leftHandedAt: stamp(r.leftHandedAt),
    shake:
      typeof r.shake === 'string' && (SHAKE_MODES as readonly string[]).includes(r.shake)
        ? (r.shake as ShakeMode)
        : base.shake,
    shakeAt: stamp(r.shakeAt),
    reduceMotion: typeof r.reduceMotion === 'boolean' ? r.reduceMotion : null,
    reduceMotionAt: stamp(r.reduceMotionAt),
    haptics: typeof r.haptics === 'boolean' ? r.haptics : base.haptics,
    hapticsAt: stamp(r.hapticsAt),
    premiumPity: clampInt(r.premiumPity, 0, 9, 0),
    premiumPityAt: stamp(r.premiumPityAt),
    onboarded: hasOnboarded ? (r.onboarded as boolean) : true,
    onboardedAt: hasOnboarded ? stamp(r.onboardedAt) : 1,
    badges: sanitizeBadges(r.badges),
    stats: sanitizeStats(r.stats),
    badgeMigration: r.badgeMigration === 1 ? 1 : 0,
    updatedAt: stamp(r.updatedAt),
  };
}

/** Next strictly newer timestamp (ms), so two picks in the same ms still order. */
function nextStamp(prev: number): number {
  return Math.max(Date.now(), prev + 1);
}

/** Merge two saves: highest best, newest balance, union of skins, newest picks. */
export function mergeSaves(a: SaveState, b: SaveState): SaveState {
  const owned = new Set<string>([...a.owned, ...b.owned]);
  owned.add(STARTER_SKIN_ID);

  const sparksSrc = b.sparksAt > a.sparksAt ? b : a;
  const skinSrc = b.skinAt > a.skinAt ? b : a;
  const themeSrc = b.themeAt > a.themeAt ? b : a;
  const soundSrc = b.soundAt > a.soundAt ? b : a;
  const musicSrc = b.musicAt > a.musicAt ? b : a;
  const volumeSrc = b.volumeAt > a.volumeAt ? b : a;
  const muteSrc = b.muteAt > a.muteAt ? b : a;
  const calmPlaySrc = b.calmPlayAt > a.calmPlayAt ? b : a;
  const softerFxSrc = b.softerFxAt > a.softerFxAt ? b : a;
  const stillBgSrc = b.stillBgAt > a.stillBgAt ? b : a;
  const steadyFieldSrc = b.steadyFieldAt > a.steadyFieldAt ? b : a;
  const ballSpeedSrc = b.ballSpeedAt > a.ballSpeedAt ? b : a;
  const controlsSrc = b.controlsAt > a.controlsAt ? b : a;
  const leftHandedSrc = b.leftHandedAt > a.leftHandedAt ? b : a;
  const shakeSrc = b.shakeAt > a.shakeAt ? b : a;
  const reduceMotionSrc = b.reduceMotionAt > a.reduceMotionAt ? b : a;
  const hapticsSrc = b.hapticsAt > a.hapticsAt ? b : a;
  const premiumPitySrc = b.premiumPityAt > a.premiumPityAt ? b : b.premiumPityAt === a.premiumPityAt ? b : a;

  const daily = a.daily.slice();
  for (const d of b.daily) if (!daily.includes(d)) daily.push(d);
  while (daily.length > DAILY_KEEP) daily.shift();

  return {
    v: SAVE_VERSION,
    best: Math.max(a.best, b.best),
    bestSteady: Math.max(a.bestSteady, b.bestSteady),
    sparks: sparksSrc.sparks,
    sparksAt: sparksSrc.sparksAt,
    owned: Array.from(owned).filter(isSkinId),
    skin: owned.has(skinSrc.skin) ? skinSrc.skin : STARTER_SKIN_ID,
    skinAt: skinSrc.skinAt,
    theme: themeSrc.theme,
    themeAt: themeSrc.themeAt,
    daily,
    dailyHub: mergeDailyHub(a.dailyHub, b.dailyHub),
    sound: soundSrc.sound,
    soundAt: soundSrc.soundAt,
    music: musicSrc.music,
    musicAt: musicSrc.musicAt,
    volume: volumeSrc.volume,
    volumeAt: volumeSrc.volumeAt,
    mute: muteSrc.mute,
    muteAt: muteSrc.muteAt,
    calmPlay: calmPlaySrc.calmPlay,
    calmPlayAt: calmPlaySrc.calmPlayAt,
    softerFx: softerFxSrc.softerFx,
    softerFxAt: softerFxSrc.softerFxAt,
    stillBg: stillBgSrc.stillBg,
    stillBgAt: stillBgSrc.stillBgAt,
    steadyField: steadyFieldSrc.steadyField,
    steadyFieldAt: steadyFieldSrc.steadyFieldAt,
    ballSpeed: ballSpeedSrc.ballSpeed,
    ballSpeedAt: ballSpeedSrc.ballSpeedAt,
    controls: controlsSrc.controls,
    controlsAt: controlsSrc.controlsAt,
    leftHanded: leftHandedSrc.leftHanded,
    leftHandedAt: leftHandedSrc.leftHandedAt,
    shake: shakeSrc.shake,
    shakeAt: shakeSrc.shakeAt,
    reduceMotion: reduceMotionSrc.reduceMotion,
    reduceMotionAt: reduceMotionSrc.reduceMotionAt,
    haptics: hapticsSrc.haptics,
    hapticsAt: hapticsSrc.hapticsAt,
    premiumPity: Math.max(0, Math.min(9, premiumPitySrc.premiumPity)),
    premiumPityAt: premiumPitySrc.premiumPityAt,
    // Onboarding completion is one-way: a stale tab never brings the tutorial back.
    onboarded: a.onboarded || b.onboarded,
    onboardedAt: Math.max(a.onboardedAt, b.onboardedAt),
    badges: mergeBadgeLists(a.badges, b.badges),
    stats: mergeStats(a.stats, b.stats),
    badgeMigration: Math.max(a.badgeMigration, b.badgeMigration),
    updatedAt: Math.max(a.updatedAt, b.updatedAt),
  };
}

/** Field-by-field comparison (owned skins and daily dates are sets). */
export function sameSave(a: SaveState, b: SaveState): boolean {
  if (
    a.best !== b.best ||
    a.bestSteady !== b.bestSteady ||
    a.sparks !== b.sparks ||
    a.sparksAt !== b.sparksAt ||
    a.skin !== b.skin ||
    a.skinAt !== b.skinAt ||
    a.theme !== b.theme ||
    a.themeAt !== b.themeAt ||
    a.sound !== b.sound ||
    a.soundAt !== b.soundAt ||
    a.music !== b.music ||
    a.musicAt !== b.musicAt ||
    a.volume !== b.volume ||
    a.volumeAt !== b.volumeAt ||
    a.mute !== b.mute ||
    a.muteAt !== b.muteAt ||
    a.calmPlay !== b.calmPlay ||
    a.calmPlayAt !== b.calmPlayAt ||
    a.softerFx !== b.softerFx ||
    a.softerFxAt !== b.softerFxAt ||
    a.stillBg !== b.stillBg ||
    a.stillBgAt !== b.stillBgAt ||
    a.steadyField !== b.steadyField ||
    a.steadyFieldAt !== b.steadyFieldAt ||
    a.ballSpeed !== b.ballSpeed ||
    a.ballSpeedAt !== b.ballSpeedAt ||
    a.controls !== b.controls ||
    a.controlsAt !== b.controlsAt ||
    a.leftHanded !== b.leftHanded ||
    a.leftHandedAt !== b.leftHandedAt ||
    a.shake !== b.shake ||
    a.shakeAt !== b.shakeAt ||
    a.reduceMotion !== b.reduceMotion ||
    a.reduceMotionAt !== b.reduceMotionAt ||
    a.haptics !== b.haptics ||
    a.hapticsAt !== b.hapticsAt ||
    a.premiumPity !== b.premiumPity ||
    a.premiumPityAt !== b.premiumPityAt ||
    a.onboarded !== b.onboarded ||
    a.onboardedAt !== b.onboardedAt ||
    a.badgeMigration !== b.badgeMigration ||
    !sameBadges(a.badges, b.badges) ||
    !sameStats(a.stats, b.stats) ||
    a.updatedAt !== b.updatedAt ||
    a.daily.length !== b.daily.length
  ) {
    return false;
  }
  const oa = a.owned.slice().sort();
  const ob = b.owned.slice().sort();
  if (oa.length !== ob.length || oa.some((v, i) => v !== ob[i])) return false;
  if (!a.daily.every((v, i) => v === b.daily[i])) return false;
  return sameDailyHub(a.dailyHub, b.dailyHub);
}

export type StorageIssue = 'none' | 'recovered' | 'unreadable' | 'blocked';

export class SaveStore {
  private state: SaveState = defaultSave();
  /** True when the stored save could not be read and no usable backup exists: nothing is written. */
  private loadFailed = false;
  private recoveredFromBackup = false;
  private blocked = false;

  constructor() {
    const hadLegacy = LEGACY_KEYS.some((key) => safeGet(key) !== null);
    const mainRead = readRaw(STORAGE_KEYS.save);
    const backupRead = readRaw(STORAGE_KEYS.saveBackup);
    if (!mainRead.ok || !backupRead.ok) {
      // Storage threw on read (blocked, private tab): keep the in-memory save and never
      // write defaults over a save that may still be in storage.
      this.loadFailed = true;
      this.blocked = true;
      this.state = this.readStored();
      return;
    }
    const mainRaw = mainRead.value;
    const backupRaw = backupRead.value;
    const main = parseSaveRaw(mainRaw);
    const backup = parseSaveRaw(backupRaw);
    const mainPresent = mainRaw !== null && mainRaw !== '';
    const backupPresent = backupRaw !== null && backupRaw !== '';
    const mainBroken = mainPresent && main === null;
    const backupBroken = backupPresent && backup === null;
    const needsSkinCleanup = saveNeedsSkinCleanup(mainRaw) || saveNeedsSkinCleanup(backupRaw);
    const needsCalmMigration = saveNeedsCalmMigration(mainRaw) || saveNeedsCalmMigration(backupRaw);

    // Keep the raw text of an unreadable save under its own key before anything else.
    const mainRawKept = mainBroken ? this.preserveRaw(mainRaw as string) : true;
    if (backupBroken && !mainBroken) this.preserveRaw(backupRaw as string);

    if (mainBroken) {
      if (backup && mainRawKept) {
        // Fall back to the backup and repair the main slot from it.
        this.state = this.readStored();
        this.recoveredFromBackup = true;
        this.persist(this.state);
      } else {
        // Never write defaults over an unreadable save: keep the raw text and play in memory.
        this.state = this.readStored();
        this.loadFailed = true;
        if (backup) this.recoveredFromBackup = true;
      }
      return;
    }

    if (main === null) {
      if (backup) {
        // Main slot missing but the backup is good: restore it.
        this.state = this.readStored();
        this.recoveredFromBackup = true;
        this.persist(this.state);
        return;
      }
      if (backupBroken) {
        // Only an unreadable backup exists: keep its raw text and do not write defaults.
        this.state = this.readStored();
        this.loadFailed = true;
        return;
      }
      // Fresh device (or first load after legacy keys): write the first save.
      this.state = this.readStored();
      this.persist(this.state);
      return;
    }

    // Main save is readable. Migrate legacy keys, seed or repair the backup slot,
    // and quietly clean retired skin ids out of both slots.
    this.state = this.readStored();
    if (hadLegacy || backup === null || needsSkinCleanup || needsCalmMigration) this.persist(this.state);
    else {
      this.persistBestMirror(this.state.best);
      this.persistCalmMirrors(this.state);
    }
  }

  get current(): SaveState {
    return this.state;
  }

  /** What happened to storage on load or on the last write. Never throws. */
  get storageIssue(): StorageIssue {
    if (this.blocked) return 'blocked';
    if (this.loadFailed) return 'unreadable';
    if (this.recoveredFromBackup) return 'recovered';
    return 'none';
  }

  /** True when the load fell back to the backup slot. */
  get recovered(): boolean {
    return this.recoveredFromBackup;
  }

  /** Read the save from storage, merged with the backup, legacy keys and the best mirror. Never throws. */
  readStored(): SaveState {
    let out = defaultSave();

    // Legacy layer: old individual keys, timestamp 1 so a real pick (Date.now) always beats them.
    const legacy = defaultSave();
    let anyLegacy = false;
    const oldBest = readNumberish(STORAGE_KEYS.bestLegacy);
    if (Number.isFinite(oldBest)) {
      legacy.best = clampInt(oldBest, 0, MAX_SAVE_BALANCE, 0);
      anyLegacy = true;
    }
    const oldCoins = readNumberish(STORAGE_KEYS.coinsLegacy);
    if (Number.isFinite(oldCoins)) {
      legacy.sparks = clampInt(oldCoins, 0, MAX_SAVE_BALANCE, 0);
      legacy.sparksAt = 1;
      anyLegacy = true;
    }
    const oldSkins = readListish(STORAGE_KEYS.skinsLegacy);
    if (oldSkins.length > 0) {
      const set = new Set<string>([...legacy.owned, ...oldSkins.filter(isSkinId)]);
      legacy.owned = Array.from(set);
      anyLegacy = true;
    }
    const oldSkin = safeGet(STORAGE_KEYS.skinLegacy);
    if (oldSkin && isSkinId(oldSkin) && legacy.owned.includes(oldSkin)) {
      legacy.skin = oldSkin;
      legacy.skinAt = 1;
      anyLegacy = true;
    }
    const oldTheme = safeGet(STORAGE_KEYS.themeLegacy);
    if (oldTheme && isThemeId(oldTheme)) {
      legacy.theme = oldTheme;
      legacy.themeAt = 1;
      anyLegacy = true;
    }
    const oldDaily = safeGet(STORAGE_KEYS.dailyLegacy);
    if (isDateKey(oldDaily)) {
      legacy.daily = [oldDaily];
      anyLegacy = true;
    }
    const oldSound = safeGet(STORAGE_KEYS.soundLegacy);
    if (oldSound !== null && oldSound !== '') {
      legacy.sound = oldSound !== '0' && oldSound !== 'false';
      legacy.soundAt = 1;
      anyLegacy = true;
    }
    if (anyLegacy) {
      // A migrated old save belongs to a returning player.
      legacy.onboarded = true;
      legacy.onboardedAt = 1;
      out = mergeSaves(out, legacy);
    }

    // Current versioned save object first so it wins timestamp ties against the defaults and
    // the legacy layer (a hand-written save without timestamps is still read). The backup is
    // only used when the main slot is unreadable or missing (it is never merged over a good main).
    const main = parseSaveRaw(safeGet(STORAGE_KEYS.save));
    if (main) {
      out = mergeSaves(main, out);
    } else {
      const backup = parseSaveRaw(safeGet(STORAGE_KEYS.saveBackup));
      if (backup) out = mergeSaves(backup, out);
    }

    // Calm Play plain-key mirrors (nd.*): only fill fields that the stored save object
    // does not have yet, so complete saves ignore the mirrors and never move timestamps.
    const boolKey = (raw: string | null): boolean | null => {
      if (raw === null) return null;
      const v = raw.trim().toLowerCase();
      if (v === 'true' || v === '1' || v === 'on') return true;
      if (v === 'false' || v === '0' || v === 'off') return false;
      return null;
    };
    const sourceRaw = main ? safeGet(STORAGE_KEYS.save) : parseSaveRaw(safeGet(STORAGE_KEYS.saveBackup)) ? safeGet(STORAGE_KEYS.saveBackup) : null;
    let sourceObj: Record<string, unknown> | null = null;
    try {
      const parsed: unknown = sourceRaw ? JSON.parse(sourceRaw) : null;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) sourceObj = parsed as Record<string, unknown>;
    } catch {
      sourceObj = null;
    }
    const missingNd = (key: string): boolean => !sourceObj || !Object.prototype.hasOwnProperty.call(sourceObj, key);
    if (missingNd('calmPlay')) {
      const v = boolKey(safeGet(CALM_MIRROR_KEYS.calmPlay));
      if (v !== null) out.calmPlay = v;
    }
    if (missingNd('softerFx')) {
      const v = boolKey(safeGet(CALM_MIRROR_KEYS.softerFx));
      if (v !== null) out.softerFx = v;
    }
    if (missingNd('stillBg')) {
      const v = boolKey(safeGet(CALM_MIRROR_KEYS.stillBg));
      if (v !== null) out.stillBg = v;
    }
    if (missingNd('steadyField')) {
      const v = boolKey(safeGet(CALM_MIRROR_KEYS.steadyField));
      if (v !== null) out.steadyField = v;
    }
    if (missingNd('mute')) {
      const v = boolKey(safeGet(CALM_MIRROR_KEYS.mute));
      if (v !== null) out.mute = v;
    }
    if (missingNd('volume')) {
      const rawV = safeGet(CALM_MIRROR_KEYS.volume);
      if (rawV !== null && rawV.trim() !== '') {
        const v = Number(rawV);
        if (Number.isFinite(v)) out.volume = clampInt(v, 0, 100, VOLUME_DEFAULT);
      }
    }

    // New best key (neonDodge.best) is a plain mirror of the best score.
    const mirror = readNumberish(STORAGE_KEYS.best);
    if (Number.isFinite(mirror)) out.best = Math.max(out.best, clampInt(mirror, 0, MAX_SAVE_BALANCE, 0));

    return out;
  }

  private preserveRaw(raw: string): boolean {
    try {
      window.localStorage.setItem(STORAGE_KEYS.saveUnreadable, raw);
      return true;
    } catch {
      return false;
    }
  }

  private clearUnreadable(): void {
    try {
      window.localStorage.removeItem(STORAGE_KEYS.saveUnreadable);
    } catch {
      /* Ignore. */
    }
  }

  private persistBestMirror(best: number): void {
    try {
      window.localStorage.setItem(STORAGE_KEYS.best, String(best));
    } catch {
      this.blocked = true;
    }
  }

  /** Write the six nd.* plain mirrors. Never throws. */
  private persistCalmMirrors(state: SaveState): void {
    try {
      window.localStorage.setItem(CALM_MIRROR_KEYS.calmPlay, String(state.calmPlay));
      window.localStorage.setItem(CALM_MIRROR_KEYS.softerFx, String(state.softerFx));
      window.localStorage.setItem(CALM_MIRROR_KEYS.stillBg, String(state.stillBg));
      window.localStorage.setItem(CALM_MIRROR_KEYS.steadyField, String(state.steadyField));
      window.localStorage.setItem(CALM_MIRROR_KEYS.volume, String(state.volume));
      window.localStorage.setItem(CALM_MIRROR_KEYS.mute, String(state.mute));
    } catch {
      /* Storage full or blocked: the save object still holds the values. */
    }
  }

  private persist(state: SaveState): SaveState {
    this.state = state;
    // A load failure must never be replaced by defaults (or any new in-memory state).
    if (this.loadFailed) return state;
    const json = JSON.stringify(state);
    let mainOk = false;
    let backupOk = false;
    try {
      window.localStorage.setItem(STORAGE_KEYS.save, json);
      mainOk = true;
    } catch {
      /* Storage full or blocked: the game keeps running with the in-memory save. */
    }
    if (mainOk) {
      // Refresh the backup only after the main write succeeded, so the backup is always a
      // valid last-good copy and never newer than the main slot.
      try {
        window.localStorage.setItem(STORAGE_KEYS.saveBackup, json);
        backupOk = true;
      } catch {
        /* The previous backup is still usable. */
      }
      this.persistBestMirror(state.best);
      this.persistCalmMirrors(state);
      for (const key of LEGACY_KEYS) {
        try {
          window.localStorage.removeItem(key);
        } catch {
          /* Ignore. */
        }
      }
    }
    this.blocked = !mainOk || !backupOk;
    return state;
  }

  /** Stored save merged with the in-memory state: the base for every operation. */
  private base(): SaveState {
    return mergeSaves(this.readStored(), this.state);
  }

  /** Read-merge-write an external (possibly stale) snapshot. Never lowers a stored value. */
  mergeWrite(incoming: Partial<SaveState>): SaveState {
    const stored = this.readStored();
    const patch: Partial<SaveState> = { ...incoming };
    // A patched field without an explicit timestamp counts as the newest write; pass an old
    // timestamp (for example 0) to simulate a stale snapshot that must not win.
    if (patch.sparks !== undefined && patch.sparksAt === undefined) patch.sparksAt = nextStamp(stored.sparksAt);
    if (patch.skin !== undefined && patch.skinAt === undefined) patch.skinAt = nextStamp(stored.skinAt);
    if (patch.theme !== undefined && patch.themeAt === undefined) patch.themeAt = nextStamp(stored.themeAt);
    if (patch.sound !== undefined && patch.soundAt === undefined) patch.soundAt = nextStamp(stored.soundAt);
    if (patch.music !== undefined && patch.musicAt === undefined) patch.musicAt = nextStamp(stored.musicAt);
    if (patch.volume !== undefined && patch.volumeAt === undefined) patch.volumeAt = nextStamp(stored.volumeAt);
    if (patch.mute !== undefined && patch.muteAt === undefined) patch.muteAt = nextStamp(stored.muteAt);
    if (patch.calmPlay !== undefined && patch.calmPlayAt === undefined) patch.calmPlayAt = nextStamp(stored.calmPlayAt);
    if (patch.softerFx !== undefined && patch.softerFxAt === undefined) patch.softerFxAt = nextStamp(stored.softerFxAt);
    if (patch.stillBg !== undefined && patch.stillBgAt === undefined) patch.stillBgAt = nextStamp(stored.stillBgAt);
    if (patch.steadyField !== undefined && patch.steadyFieldAt === undefined) patch.steadyFieldAt = nextStamp(stored.steadyFieldAt);
    if (patch.ballSpeed !== undefined && patch.ballSpeedAt === undefined) patch.ballSpeedAt = nextStamp(stored.ballSpeedAt);
    if (patch.controls !== undefined && patch.controlsAt === undefined) patch.controlsAt = nextStamp(stored.controlsAt);
    if (patch.leftHanded !== undefined && patch.leftHandedAt === undefined) patch.leftHandedAt = nextStamp(stored.leftHandedAt);
    if (patch.shake !== undefined && patch.shakeAt === undefined) patch.shakeAt = nextStamp(stored.shakeAt);
    if (patch.reduceMotion !== undefined && patch.reduceMotionAt === undefined) patch.reduceMotionAt = nextStamp(stored.reduceMotionAt);
    if (patch.haptics !== undefined && patch.hapticsAt === undefined) patch.hapticsAt = nextStamp(stored.hapticsAt);
    if (patch.premiumPity !== undefined && patch.premiumPityAt === undefined) patch.premiumPityAt = nextStamp(stored.premiumPityAt);
    if (patch.onboarded !== undefined && patch.onboardedAt === undefined) patch.onboardedAt = nextStamp(stored.onboardedAt);
    const merged = mergeSaves(stored, sanitizeSave({ ...defaultSave(), ...patch }));
    return this.persist(merged);
  }

  /** Refresh the in-memory save after another tab wrote. Returns true when something changed. */
  syncFromStorage(): boolean {
    const merged = mergeSaves(this.readStored(), this.state);
    const changed = !sameSave(merged, this.state);
    this.state = merged;
    return changed;
  }

  /**
   * Take storage as the source of truth without merging with memory. Used after the DEV
   * panel resets progress or restores a backup, where old memory values must not come back.
   */
  reloadFromStorage(): boolean {
    const stored = this.readStored();
    const changed = !sameSave(stored, this.state);
    this.state = stored;
    return changed;
  }

  /** Update the separate Steady field local best without touching best or SPARKS. */
  recordSteadyCampaignBest(scoreRaw: number): number {
    const score = clampInt(scoreRaw, 0, MAX_SAVE_BALANCE, 0);
    const s = this.base();
    if (score > s.bestSteady) {
      s.bestSteady = score;
      s.updatedAt = nextStamp(s.updatedAt);
      this.persist(s);
    }
    return s.bestSteady;
  }

/**
   * Commit a finished run: best, sparks, the daily bonus and its breakdown.
   * Compared against the merged best from storage, so a stale tab never takes
   * a false record bonus.
   */
  commitRun(scoreRaw: number, smashesRaw: number, today: string, steady = false): RunCommitResult {
    const score = clampInt(scoreRaw, 0, MAX_SAVE_BALANCE, 0);
    const smashes = clampInt(smashesRaw, 0, 1_000_000, 0);
    const s = this.base();
    const previousBest = steady ? s.bestSteady : s.best;
    const isRecord = score > previousBest;

    const breakdown: SparksBreakdown = { score: 0, smash: 0, best: 0, daily: 0 };
    let earned = 0;
    if (score >= SHOP.minScoreForSparks) {
      breakdown.score = Math.floor(score / SHOP.scoreDivisor);
      breakdown.smash = smashes * SHOP.sparksPerSmash;
      breakdown.best = isRecord ? SHOP.sparksPerRecord : 0;
      if (isDateKey(today) && !s.daily.includes(today)) {
        breakdown.daily = SHOP.sparksPerDay;
        s.daily.push(today);
        while (s.daily.length > DAILY_KEEP) s.daily.shift();
      }
      earned = Math.min(SHOP.sparksCap, breakdown.score + breakdown.smash + breakdown.best + breakdown.daily);
    }

    if (isRecord) {
      if (steady) s.bestSteady = score;
      else s.best = score;
    }
    s.sparks = Math.min(MAX_SAVE_BALANCE, s.sparks + earned);
    s.stats.sparksEarned = Math.min(MAX_SAVE_BALANCE, s.stats.sparksEarned + earned);
    s.sparksAt = nextStamp(s.sparksAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
    return {
      score,
      best: steady ? s.bestSteady : s.best,
      isRecord,
      overBest: isRecord ? score - previousBest : 0,
      sparks: earned,
      breakdown,
    };
  }

  /**
   * Final commit for a run that already committed at its first death, then
   * revived and continued. Only the extra run sparks are added, so the run
   * keeps its 150 SPARKS cap, one daily date and one record bonus.
   */
  commitRevivedRun(
    previous: RunCommitResult,
    scoreRaw: number,
    smashesRaw: number,
    today: string,
  ): RunCommitResult {
    const score = clampInt(scoreRaw, 0, MAX_SAVE_BALANCE, 0);
    const smashes = clampInt(smashesRaw, 0, 1_000_000, 0);
    const s = this.base();
    const originalBest = previous.isRecord
      ? Math.max(0, previous.best - previous.overBest)
      : previous.best;
    const currentBest = Math.max(s.best, previous.best);
    const isRecord = previous.isRecord || score > currentBest;
    const priorPaid = clampInt(previous.sparks, 0, SHOP.sparksCap, 0);
    const breakdown: SparksBreakdown = { score: 0, smash: 0, best: 0, daily: 0 };
    let total = priorPaid;

    if (score >= SHOP.minScoreForSparks) {
      breakdown.score = Math.floor(score / SHOP.scoreDivisor);
      breakdown.smash = smashes * SHOP.sparksPerSmash;
      breakdown.best = isRecord ? SHOP.sparksPerRecord : 0;
      breakdown.daily = previous.breakdown.daily;
      if (breakdown.daily === 0 && isDateKey(today) && !s.daily.includes(today)) {
        breakdown.daily = SHOP.sparksPerDay;
        s.daily.push(today);
        while (s.daily.length > DAILY_KEEP) s.daily.shift();
      }
      total = Math.min(
        SHOP.sparksCap,
        breakdown.score + breakdown.smash + breakdown.best + breakdown.daily,
      );
    }

    const extra = Math.max(0, total - priorPaid);
    const bestChanged = score > s.best;
    if (bestChanged) s.best = score;
    if (extra > 0) {
      s.sparks = Math.min(MAX_SAVE_BALANCE, s.sparks + extra);
      s.stats.sparksEarned = Math.min(MAX_SAVE_BALANCE, s.stats.sparksEarned + extra);
      s.sparksAt = nextStamp(s.sparksAt);
    }
    if (extra > 0 || bestChanged) {
      s.updatedAt = nextStamp(s.updatedAt);
      this.persist(s);
    } else {
      this.state = s;
    }

    return {
      score,
      best: s.best,
      isRecord,
      overBest: isRecord ? Math.max(0, score - originalBest) : 0,
      sparks: total,
      breakdown,
    };
  }

  /** Buy a locked skin: merge first, then subtract the price from the merged balance. */
  buySkin(id: string, priceRaw: number): boolean {
    if (!isSkinId(id)) return false;
    // Crate characters are won from crates only; they can never be bought with SPARKS.
    if (getSkin(id).source === 'crate') return false;
    const price = clampInt(priceRaw, 0, MAX_SAVE_BALANCE, 0);
    const s = this.base();
    if (s.owned.includes(id)) {
      this.state = s;
      return false;
    }
    if (s.sparks < price) {
      this.state = s;
      return false;
    }
    s.sparks -= price;
    s.sparksAt = nextStamp(s.sparksAt);
    if (!s.owned.includes(id)) s.owned.push(id);
    s.skin = id;
    s.skinAt = nextStamp(s.skinAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
    return true;
  }

  /**
   * Open one crate (1x or 10x) from the selected themed crate.
   * One read-merge-write: the cost is charged once, every result is applied in
   * order, and duplicate refunds are added back.
   */
  openCrateBox(crateId: CrateId, count: 1 | 10, seed: number): LootOpenResult {
    if (!isCrateId(crateId)) return { ok: false, reason: 'insufficient' };
    const s = this.base();
    const result = resolveLootOpen({
      balance: s.sparks,
      owned: s.owned,
      count,
      seed,
      catalogue: CRATE_LOOT_CATALOGUES[crateId],
    });
    if (!result.ok) {
      this.state = s;
      return result;
    }
    s.sparks = result.balanceAfter;
    s.sparksAt = nextStamp(s.sparksAt);
    s.owned = result.ownedAfter.filter(isSkinId);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
    return result;
  }

  /** Default crate path kept for older callers: opens the SPACESHIP crate. */
  openLootBox(count: 1 | 10, seed: number): LootOpenResult {
    return this.openCrateBox('spaceship', count, seed);
  }

  /** Add an already-unlocked skin (for example a level reward) to the save and equip it. */
  ownAndEquipSkin(id: string): boolean {
    if (!isSkinId(id)) return false;
    const s = this.base();
    let changed = false;
    if (!s.owned.includes(id)) {
      s.owned.push(id);
      changed = true;
    }
    if (s.skin !== id) {
      s.skin = id;
      s.skinAt = nextStamp(s.skinAt);
      changed = true;
    }
    if (!changed) {
      this.state = s;
      return false;
    }
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
    return true;
  }

  /** Equip an owned skin. */
  equipSkin(id: string): boolean {
    if (!isSkinId(id)) return false;
    const s = this.base();
    if (!s.owned.includes(id)) {
      this.state = s;
      return false;
    }
    if (s.skin === id) {
      this.state = s;
      return false;
    }
    s.skin = id;
    s.skinAt = nextStamp(s.skinAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
    return true;
  }

  /** Pick a background theme. */
  setTheme(id: string): boolean {
    if (!isThemeId(id)) return false;
    const s = this.base();
    if (s.theme === id) {
      this.state = s;
      return false;
    }
    s.theme = id;
    s.themeAt = nextStamp(s.themeAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
    return true;
  }

  /** Grant a level-only skin reward (read-merge-write, never equips it). */
  grantSkin(id: string): boolean {
    if (!isSkinId(id)) return false;
    const s = this.base();
    if (s.owned.includes(id)) {
      this.state = s;
      return false;
    }
    s.owned.push(id);
    s.owned = s.owned.filter(isSkinId);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
    return true;
  }

  /**
   * Claim one Daily Hub reward (read-merge-write, idempotent per id and UTC+8 date).
   * Two tabs, a double tap or a reload can never pay the same claim twice.
   */
  dailyClaim(id: DailyHubClaimId, today: string, seed: number, now: number = Date.now()): DailyClaimOutcome {
    const s = this.base();
    const outcome = claimDailyHub(s, id, today, now, seed);
    if (!outcome.ok) {
      this.state = s;
      return outcome;
    }
    // Daily Hub rewards count as lifetime earned SPARKS; duplicate free-box refunds do not.
    if (id !== 'free_box' && outcome.sparks > 0) {
      s.stats.sparksEarned = Math.min(MAX_SAVE_BALANCE, s.stats.sparksEarned + outcome.sparks);
    }
    s.sparksAt = nextStamp(s.sparksAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
    return outcome;
  }

  /** Record today's Daily Hub activity (level clear, crate open or Quick Match). */
  dailyMark(kind: DailyHubKind, today: string): boolean {
    const s = this.base();
    if (!markDailyActivity(s, kind, today)) {
      this.state = s;
      return false;
    }
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
    return true;
  }

  /** Add shards (sparks) from a campaign clear, on top of the merged balance. */
  earnSparks(amountRaw: number): number {
    const amount = clampInt(amountRaw, 0, MAX_SAVE_BALANCE, 0);
    const s = this.base();
    if (amount <= 0) {
      this.state = s;
      return s.sparks;
    }
    s.sparks = Math.min(MAX_SAVE_BALANCE, s.sparks + amount);
    s.stats.sparksEarned = Math.min(MAX_SAVE_BALANCE, s.stats.sparksEarned + amount);
    s.sparksAt = nextStamp(s.sparksAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
    return s.sparks;
  }

  /** Spend SPARKS once (for example a revive). Returns false when the balance is short. */
  spendSparks(amountRaw: number): boolean {
    const amount = clampInt(amountRaw, 0, MAX_SAVE_BALANCE, 0);
    const s = this.base();
    if (amount <= 0 || s.sparks < amount) {
      this.state = s;
      return false;
    }
    s.sparks -= amount;
    s.sparksAt = nextStamp(s.sparksAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
    return true;
  }

  /** Refund SPARKS without counting them as lifetime earned (revive cancel / page hide). */
  refundSparks(amountRaw: number): number {
    const amount = clampInt(amountRaw, 0, MAX_SAVE_BALANCE, 0);
    const s = this.base();
    if (amount <= 0) {
      this.state = s;
      return s.sparks;
    }
    s.sparks = Math.min(MAX_SAVE_BALANCE, s.sparks + amount);
    s.sparksAt = nextStamp(s.sparksAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
    return s.sparks;
  }

  /** One finished run of any mode: bump the run count and the day streak. No SPARKS change. */
  noteRun(today: string): void {
    const s = this.base();
    this.bumpRunStats(s, today);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
  }

  /** One finished 1v1 match (Quick Match or Duel challenge): counts as a run and a match. */
  noteMatch(win: boolean, today: string): void {
    const s = this.base();
    this.bumpRunStats(s, today);
    s.stats.matches = Math.min(1_000_000_000, s.stats.matches + 1);
    if (win) s.stats.wins = Math.min(s.stats.matches, s.stats.wins + 1);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
  }

  private bumpRunStats(s: SaveState, today: string): void {
    s.stats.runs = Math.min(1_000_000_000, s.stats.runs + 1);
    if (!isDateKey(today)) return;
    if (s.stats.lastPlayDate === today) {
      if (s.stats.streak < 1) s.stats.streak = 1;
      return;
    }
    s.stats.streak = s.stats.lastPlayDate === previousDateKey(today) ? Math.min(1_000_000_000, s.stats.streak + 1) : 1;
    s.stats.lastPlayDate = today;
    s.stats.bestStreak = Math.max(s.stats.bestStreak, s.stats.streak);
  }

  /**
   * Badges: run the one-time backfill on old saves, then award every badge whose rule is
   * met now. Badges pay no SPARKS. Safe to call any number of times (idempotent).
   */
  syncBadges(
    campaign: CampaignState | null,
    today: string,
    now: number = Date.now(),
  ): { newly: BadgeId[]; changed: boolean } {
    const s = this.base();
    const date = isDateKey(today) ? today : dateKey(new Date(now));
    let newly: BadgeId[] = [];
    let changed = false;
    if (s.badgeMigration < 1) {
      newly = backfillBadges(s, campaign, date, now);
      changed = true;
    } else {
      newly = newlyEarnedBadges(s, campaign, date, now);
      if (newly.length > 0) changed = true;
    }
    if (!changed) {
      this.state = s;
      return { newly: [], changed: false };
    }
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
    return { newly, changed: true };
  }

  /** Turn sound effects on or off. Music has its own switch. */
  setSound(on: boolean): void {
    const s = this.base();
    s.sound = on;
    s.soundAt = nextStamp(s.soundAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
  }

  /** Turn background music on or off (default on). */
  setMusic(on: boolean): void {
    const s = this.base();
    s.music = Boolean(on);
    s.musicAt = nextStamp(s.musicAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
  }

  /** Settings setters. Each one read-merge-writes its own timestamped field. */
  setVolume(percentRaw: number): void {
    const s = this.base();
    s.volume = clampInt(percentRaw, 0, 100, VOLUME_DEFAULT);
    s.volumeAt = nextStamp(s.volumeAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
  }

  setMute(on: boolean): void {
    const s = this.base();
    s.mute = Boolean(on);
    s.muteAt = nextStamp(s.muteAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
  }

  setCalmPlay(on: boolean): void {
    const s = this.base();
    s.calmPlay = Boolean(on);
    s.calmPlayAt = nextStamp(s.calmPlayAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
  }

  setSofterFx(on: boolean): void {
    const s = this.base();
    s.softerFx = Boolean(on);
    s.softerFxAt = nextStamp(s.softerFxAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
  }

  setStillBg(on: boolean): void {
    const s = this.base();
    s.stillBg = Boolean(on);
    s.stillBgAt = nextStamp(s.stillBgAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
  }

  setSteadyField(on: boolean): void {
    const s = this.base();
    s.steadyField = Boolean(on);
    s.steadyFieldAt = nextStamp(s.steadyFieldAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
  }

  setBallSpeed(percentRaw: number): void {
    const s = this.base();
    s.ballSpeed = clampInt(percentRaw, BALL_SPEED_MIN, BALL_SPEED_MAX, BALL_SPEED_DEFAULT);
    s.ballSpeedAt = nextStamp(s.ballSpeedAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
  }

  setControls(modeRaw: ControlsMode): void {
    if (!(CONTROLS_MODES as readonly string[]).includes(modeRaw)) return;
    const s = this.base();
    s.controls = modeRaw;
    s.controlsAt = nextStamp(s.controlsAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
  }

  setLeftHanded(on: boolean): void {
    const s = this.base();
    s.leftHanded = Boolean(on);
    s.leftHandedAt = nextStamp(s.leftHandedAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
  }

  setShake(modeRaw: ShakeMode): void {
    if (!(SHAKE_MODES as readonly string[]).includes(modeRaw)) return;
    const s = this.base();
    s.shake = modeRaw;
    s.shakeAt = nextStamp(s.shakeAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
  }

  setReduceMotion(value: boolean | null): void {
    const s = this.base();
    s.reduceMotion = value === null ? null : Boolean(value);
    s.reduceMotionAt = nextStamp(s.reduceMotionAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
  }

  setHaptics(on: boolean): void {
    const s = this.base();
    s.haptics = Boolean(on);
    s.hapticsAt = nextStamp(s.hapticsAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
  }

  /** Mark the first-run onboarding as complete (also called when skipped). One-way. */
  setOnboarded(): SaveState {
    const s = this.base();
    if (s.onboarded && s.onboardedAt > 0) {
      this.state = s;
      return s;
    }
    s.onboarded = true;
    s.onboardedAt = nextStamp(s.onboardedAt);
    s.updatedAt = nextStamp(s.updatedAt);
    return this.persist(s);
  }

  /**
   * Reset progress. Both paths clear the best score, sparks daily history and keep every
   * preference setting. `full` also wipes sparks, bought cosmetics, the selected skin/theme
   * and every campaign cosmetic; otherwise bought and starter cosmetics stay and only
   * level-only rewards are removed. Campaign data is cleared separately by CampaignStore.
   */
  resetProgress(full: boolean): SaveState {
    const cur = this.loadFailed ? defaultSave() : this.base();
    const def = defaultSave();
    const s: SaveState = {
      ...def,
      // Preferences always survive a reset.
      sound: cur.sound,
      soundAt: cur.soundAt,
      music: cur.music,
      musicAt: cur.musicAt,
      volume: cur.volume,
      volumeAt: cur.volumeAt,
      mute: cur.mute,
      muteAt: cur.muteAt,
      calmPlay: cur.calmPlay,
      calmPlayAt: cur.calmPlayAt,
      softerFx: cur.softerFx,
      softerFxAt: cur.softerFxAt,
      stillBg: cur.stillBg,
      stillBgAt: cur.stillBgAt,
      steadyField: cur.steadyField,
      steadyFieldAt: cur.steadyFieldAt,
      ballSpeed: cur.ballSpeed,
      ballSpeedAt: cur.ballSpeedAt,
      controls: cur.controls,
      controlsAt: cur.controlsAt,
      leftHanded: cur.leftHanded,
      leftHandedAt: cur.leftHandedAt,
      shake: cur.shake,
      shakeAt: cur.shakeAt,
      reduceMotion: cur.reduceMotion,
      reduceMotionAt: cur.reduceMotionAt,
      haptics: cur.haptics,
      hapticsAt: cur.hapticsAt,
      // Resetting progress never brings the first-run onboarding back.
      onboarded: true,
      onboardedAt: nextStamp(cur.onboardedAt),
      best: 0,
      updatedAt: nextStamp(cur.updatedAt),
    };
    if (full) {
      s.sparks = 0;
      s.sparksAt = nextStamp(cur.sparksAt);
      s.owned = def.owned.slice();
      s.skin = def.skin;
      s.skinAt = nextStamp(cur.skinAt);
      s.theme = def.theme;
      s.themeAt = nextStamp(cur.themeAt);
    } else {
      s.sparks = cur.sparks;
      s.sparksAt = cur.sparksAt;
      const keep = new Set<string>(def.owned);
      for (const id of cur.owned) {
        const sk = ALL_SKINS.find((x) => x.id === id);
        if (sk) keep.add(id);
      }
      s.owned = Array.from(keep).filter(isSkinId);
      s.skin = s.owned.includes(cur.skin) ? cur.skin : def.skin;
      s.skinAt = nextStamp(cur.skinAt);
      s.theme = getTheme(cur.theme).unlockLevel > 0 ? def.theme : cur.theme;
      s.themeAt = nextStamp(cur.themeAt);
    }
    // An explicit reset may replace an unreadable save: clear the quarantined raw copy and
    // write the reset state to both slots so old progress cannot come back.
    this.loadFailed = false;
    this.blocked = false;
    this.recoveredFromBackup = false;
    this.clearUnreadable();
    return this.persist(s);
  }
}
