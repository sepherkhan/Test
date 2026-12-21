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
import { completedCrateIds, CRATE_MILESTONE_SPARKS, readCratePaid, writeCratePaid } from './crateMilestones';
import { resolveLootOpen, type CrateBundleCount, type LootOpenCount, type LootOpenResult } from './loot';
import { getTheme, isThemeId } from './themes';
import {
  DISPLAY_KEYS,
  normalizeTextSize,
  readStoredContrast,
  readStoredTextSize,
  writeStoredContrast,
  writeStoredTextSize,
  type TextSize,
} from './displayOptions';
import {
  claimDailyHub,
  DAILY_HUB_QUEST_IDS,
  emptyDailyHub,
  hubDateKey,
  isHubDateKey,
  markDailyActivity,
  mondayWeekKeyAt,
  mergeDailyHub,
  rolloverDailyHub,
  sameDailyHub,
  sanitizeDailyHub,
  type DailyClaimOutcome,
  type DailyHubClaimId,
  type DailyHubKind,
  type DailyHubState,
  type DailyRolloverResult,
} from './daily';
import {
  SEASON_LAST_ID,
  SEASON_SEASONS,
  SEASON_TIERS,
  addSeasonPoints,
  emptySeasonState,
  mergeSeason,
  openSeasonState,
  sameSeason,
  sanitizeSeason,
  seasonDefInfo,
  seasonInfo,
  type SeasonOpenResult,
  type SeasonState,
} from './season';
import {
  cleanupExpiredSeasonClaims,
  readSeasonClaimsMap,
  recordSeasonClaimInMap,
  resetHistoryForNewSeason,
} from './seasonHistory';
import type { SparksBreakdown } from './types';
import type { CampaignState } from './campaignSave';
import {
  backfillBadges,
  BADGES,
  BACKFILL_GROUPS,
  badgeRuleMet,
  bossLevelIds,
  emptyAchPaid,
  emptyStats,
  getBadge,
  isWave4BadgeId,
  isWave5BadgeId,
  mergeAchPaid,
  mergeBadgeLists,
  mergeBadgePaid,
  mergeStats,
  previousDateKey,
  sameAchPaid,
  sameBadgePaid,
  sameBadges,
  sameStats,
  sanitizeAchPaid,
  sanitizeBadgePaid,
  sanitizeBadges,
  sanitizeStats,
  seasonTierForPoints,
  SEASON_TRACK_TIER_COUNT,
  sortBadges,
  WAVE3_BADGE_IDS,
  WAVE4_BADGE_IDS,
  type AchPaidMap,
  type BadgeId,
  type BadgePaidMap,
  type BadgeRecord,
  type SaveStats,
} from './badges';
import {
  applyLocalStatsWrite,
  rawSaveHasSparksTotal,
  readLocalStatsDisplay,
  readStoredCampaignBestLevel,
  type LocalStatsDisplay,
} from './localStats';

export const SAVE_VERSION = 3;
export type { TextSize } from './displayOptions';
/** Hard upper bound for a stored balance or best score (1 billion). */
export const MAX_SAVE_BALANCE = 1_000_000_000;
/** How many recent paid dates the daily bonus remembers. */
export const DAILY_KEEP = 14;
/** Player-facing settings ranges. Ball speed is a percent of the default input speed. */
export const BALL_SPEED_MIN = 50;
export const BALL_SPEED_MAX = 150;
export const BALL_SPEED_DEFAULT = 100;
export const VOLUME_DEFAULT = 70;
const MAX_SAVE_STAMP = 8_640_000_000_000_000;

/** Public plain-key mirror names required by the Calm Play brief. */
export const CALM_MIRROR_KEYS = Object.freeze({
  calmPlay: 'nd.calmPlay',
  softerFx: 'nd.softerFx',
  stillBg: 'nd.stillBg',
  steadyField: 'nd.steadyField',
  volume: 'nd.volume',
  mute: 'nd.mute',
} as const);

/** Pass F plain keys: separate Sound effects and Music volumes (0..100) plus Mute (bool). */
export const SOUND_KEYS = Object.freeze({
  volSfx: 'nd.set.volSfx',
  volMusic: 'nd.set.volMusic',
  muted: 'nd.set.muted',
} as const);

/** PASS H plain key: One-thumb layout switch (bool, default false). */
export const ONE_THUMB_KEY = 'nd.set.oneThumb';
export const ONE_THUMB_KEYS = Object.freeze({ oneThumb: ONE_THUMB_KEY } as const);

export type ControlsMode = 'drag' | 'pads' | 'keys';
export type ShakeMode = 'off' | 'low' | 'full';
export type SettingsLang = 'en' | 'zh';
export const SETTINGS_LANGS: readonly SettingsLang[] = ['en', 'zh'];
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
  /** Lifetime SPARKS returned from duplicate crate pulls. Default 0 in old saves. */
  dupRefundTotal: number;
  /** Lifetime duplicate crate pulls. Default 0 in old saves. */
  dupCount: number;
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
  /** Season track mirror: current season id, season score points and claimed tiers. */
  season: SeasonState;
  sound: boolean;
  soundAt: number;
  /** Background music switch (separate from sound effects). */
  music: boolean;
  musicAt: number;
  /** Legacy single Sound volume 0..100 (mirror of volSfx for old saves and backups). */
  volume: number;
  volumeAt: number;
  /** Sound effects volume 0..100 (Pass F). */
  volSfx: number;
  volSfxAt: number;
  /** Music volume 0..100 (Pass F). */
  volMusic: number;
  volMusicAt: number;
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
  /** Settings page language (English or Simplified Chinese). */
  lang: SettingsLang;
  langAt: number;
  /** Legacy Mute flag (mirror of muted for old saves and backups). */
  mute: boolean;
  muteAt: number;
  /** Pass F Mute state: silences output and keeps both slider values. */
  muted: boolean;
  mutedAt: number;
  /** Pass F item 9: display text size ("s" | "m" | "l"); unknown values become "m". */
  textSize: TextSize;
  textSizeAt: number;
  /** Pass F item 9: higher contrast switch (tokens swap, no red). */
  contrast: boolean;
  contrastAt: number;
  /** Calm play master and its three parts. */
  calmPlay: boolean;
  calmPlayAt: number;
  calmSofter: boolean;
  calmSofterAt: number;
  calmNoBg: boolean;
  calmNoBgAt: number;
  calmSteady: boolean;
  calmSteadyAt: number;
  /** Calm Play fields and mirrors (default OFF). */
  softerFx: boolean;
  softerFxAt: number;
  stillBg: boolean;
  stillBgAt: number;
  steadyField: boolean;
  steadyFieldAt: number;
  /** PASS H one-thumb layout switch (default OFF). */
  oneThumb: boolean;
  oneThumbAt: number;
  /** PASS C: premium opens since the last epic+ result (0..9). Missing in old saves = 0. */
  premiumPity: number;
  premiumPityAt: number;
  /** True once the first-run onboarding was completed or skipped. */
  onboarded: boolean;
  onboardedAt: number;
  /** Browser-tab launches counted in this save (standalone launches do not count). */
  tabSessions: number;
  /** True once the one-time browser-tab week-save notice has been shown. One-way. */
  tabSaveNoticeSeen: boolean;
  /** Crates whose NEW pill was cleared by the first paid open. Only a full reset clears it. */
  newSeen: Record<string, boolean>;
  /** Earned badges, one record per id (missing in saves made before the badges wall). */
  badges: BadgeRecord[];
  /** Append-only paid guard: true once this badge has paid (or was already old). */
  badgePaid: BadgePaidMap;
  /** Wave-4 paid guard: one boolean per wave-4 badge id, default false. */
  achPaid: AchPaidMap;
  /** Lifetime counters for badge rules (missing in old saves). */
  stats: SaveStats;
  /** 1 once the one-time badge backfill has run on this save. */
  badgeMigration: number;
  /** 1 once the one-time wave-2 (ach_*) backfill has run on this save. */
  badgeAchBackfill: number;
  /** 1 once the one-time wave-3 backfill has run on this save. */
  badgeWave3Backfill: number;
  /** 1 once the one-time wave-4 backfill has run on this save. */
  badgeWave4Backfill: number;
  updatedAt: number;
}

export interface BadgeAwardResult {
  /** Badge ids earned in this event, in fixed BADGES order. */
  newly: BadgeId[];
  /** SPARKS paid by those badges in this event. */
  sparks: number;
  changed: boolean;
}

export interface BadgeClaimResult {
  ok: boolean;
  id: string;
  /** SPARKS paid by this tap (0 on a paid or locked badge). */
  paid: number;
  /** Alias of `paid`. */
  sparks: number;
  /** Alias of `paid`. */
  reward: number;
  changed: boolean;
  reason: 'claimed' | 'paid' | 'locked' | 'unknown';
}

export interface CalmRunFlags {
  /** Wave 4: Calm Mode was on at run start (live Calm Play branch uses calmPlay). */
  calmMode?: boolean;
  calm?: boolean;
  calmPlay?: boolean;
}

export interface RunProgressOptions extends CalmRunFlags {
  /** Infinite run duration in seconds, used for stats.infiniteBestTime. */
  durationSeconds?: number;
  /** Wave 4: run-end Infinite duration in milliseconds (preferred over seconds). */
  durationMs?: number;
  campaign?: CampaignState | null;
  ticketRun?: boolean;
  now?: number;
  /** UTC+8 calendar date for LOCAL RUN STATS play days. */
  statsDay?: string;
  /** Calm Play steady field run: keeps bestSteady separate from best. */
  steady?: boolean;
  score?: number;
  flawless?: boolean;
  grantSkinIds?: readonly string[];
  /** Wave 3: new hazards dodged this run since the last reported value. */
  dodges?: number;
  /** Wave 3: highest combo reached in this run so far. */
  maxCombo?: number;
}

export interface RunCommitResult {
  score: number;
  best: number;
  isRecord: boolean;
  overBest: number;
  sparks: number;
  breakdown: SparksBreakdown;
  /** Badge ids earned at this commit. */
  newly?: BadgeId[];
  /** SPARKS paid by those badges (separate from run SPARKS). */
  badgeSparks?: number;
  /** Wave-4 internal: this run already counted one Calm Mode run. */
  calmCounted?: boolean;
}

export interface SeasonOpenOutcome {
  season: SeasonState;
  rolled: boolean;
  initialized: boolean;
  paid: number;
  paidSeason: number;
  changed: boolean;
}

export interface SeasonClaimResult {
  ok: boolean;
  tier: number;
  sparks: number;
  reason?: 'already' | 'not_ready' | 'invalid' | 'closed' | 'expired';
  balance: number;
  rolloverPaid: number;
  rolled: boolean;
  /** Season whose tier was claimed (0 on invalid). */
  seasonId: number;
}

export interface SeasonPlayOutcome {
  added: number;
  points: number;
  best: number;
  rolloverPaid: number;
  rolled: boolean;
}

export type DailyClaimStoreOutcome = DailyClaimOutcome & {
  newly?: BadgeId[];
  badgeSparks?: number;
};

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
  ...Object.values(SOUND_KEYS),
  ...Object.values(ONE_THUMB_KEYS),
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

/** True when an old save needs the duplicate counters and save version migrated on load. */
function saveNeedsDupMigration(raw: string | null): boolean {
  if (!raw) return false;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
    const r = parsed as Record<string, unknown>;
    const counterOk = (v: unknown): boolean => typeof v === 'number' && Number.isFinite(v) && v >= 0;
    return r.v !== SAVE_VERSION || !counterOk(r.dupRefundTotal) || !counterOk(r.dupCount);
  } catch {
    return false;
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

/** True when a readable save predates the Pass F separate sound keys and needs a migration write. */
function saveNeedsSoundMigration(raw: string | null): boolean {
  if (!raw) return false;
  try {
    const obj = JSON.parse(raw) as Record<string, unknown> | null;
    if (!obj || typeof obj !== 'object') return false;
    return typeof obj.volSfx !== 'number' || typeof obj.volMusic !== 'number' || typeof obj.muted !== 'boolean';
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

const SAVE_NUMBER_RANGES: Readonly<Record<string, readonly [number, number]>> = {
  best: [0, MAX_SAVE_BALANCE],
  bestSteady: [0, MAX_SAVE_BALANCE],
  sparks: [0, MAX_SAVE_BALANCE],
  dupRefundTotal: [0, MAX_SAVE_BALANCE],
  dupCount: [0, MAX_SAVE_BALANCE],
  volume: [0, 100],
  volSfx: [0, 100],
  volMusic: [0, 100],
  ballSpeed: [BALL_SPEED_MIN, BALL_SPEED_MAX],
  premiumPity: [0, 9],
  sparksAt: [0, MAX_SAVE_STAMP],
  skinAt: [0, MAX_SAVE_STAMP],
  themeAt: [0, MAX_SAVE_STAMP],
  soundAt: [0, MAX_SAVE_STAMP],
  musicAt: [0, MAX_SAVE_STAMP],
  volumeAt: [0, MAX_SAVE_STAMP],
  volSfxAt: [0, MAX_SAVE_STAMP],
  volMusicAt: [0, MAX_SAVE_STAMP],
  ballSpeedAt: [0, MAX_SAVE_STAMP],
  controlsAt: [0, MAX_SAVE_STAMP],
  leftHandedAt: [0, MAX_SAVE_STAMP],
  shakeAt: [0, MAX_SAVE_STAMP],
  reduceMotionAt: [0, MAX_SAVE_STAMP],
  hapticsAt: [0, MAX_SAVE_STAMP],
  langAt: [0, MAX_SAVE_STAMP],
  muteAt: [0, MAX_SAVE_STAMP],
  mutedAt: [0, MAX_SAVE_STAMP],
  textSizeAt: [0, MAX_SAVE_STAMP],
  contrastAt: [0, MAX_SAVE_STAMP],
  calmPlayAt: [0, MAX_SAVE_STAMP],
  calmSofterAt: [0, MAX_SAVE_STAMP],
  calmNoBgAt: [0, MAX_SAVE_STAMP],
  calmSteadyAt: [0, MAX_SAVE_STAMP],
  softerFxAt: [0, MAX_SAVE_STAMP],
  stillBgAt: [0, MAX_SAVE_STAMP],
  steadyFieldAt: [0, MAX_SAVE_STAMP],
  oneThumbAt: [0, MAX_SAVE_STAMP],
  premiumPityAt: [0, MAX_SAVE_STAMP],
  onboardedAt: [0, MAX_SAVE_STAMP],
  tabSessions: [0, MAX_SAVE_BALANCE],
  updatedAt: [0, MAX_SAVE_STAMP],
};

const SAVE_BOOLEAN_FIELDS = [
  'sound',
  'music',
  'mute',
  'muted',
  'leftHanded',
  'haptics',
  'contrast',
  'calmPlay',
  'calmSofter',
  'calmNoBg',
  'calmSteady',
  'softerFx',
  'stillBg',
  'steadyField',
  'oneThumb',
  'onboarded',
  'tabSaveNoticeSeen',
] as const;

const SAVE_OBJECT_FIELDS = ['dailyHub', 'season', 'stats', 'badgePaid', 'achPaid', 'newSeen'] as const;
const SAVE_BACKFILL_FIELDS = ['badgeMigration', 'badgeAchBackfill', 'badgeWave3Backfill', 'badgeWave4Backfill'] as const;
const SAVE_KNOWN_KEYS = [
  'best',
  'bestSteady',
  'sparks',
  'owned',
  'skin',
  'theme',
  'daily',
  'dailyHub',
  'season',
  'sound',
  'music',
  'volume',
  'volSfx',
  'volMusic',
  'ballSpeed',
  'controls',
  'leftHanded',
  'shake',
  'reduceMotion',
  'haptics',
  'lang',
  'mute',
  'muted',
  'textSize',
  'contrast',
  'calmPlay',
  'tabSessions',
  'tabSaveNoticeSeen',
  'newSeen',
  'badges',
  'stats',
  'updatedAt',
];

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function hasOwn(obj: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

/** True when a parsed value has the shape of a save object (not an empty or foreign object). */
function looksLikeSave(value: unknown): value is Record<string, unknown> {
  if (!isPlainRecord(value)) return false;
  const r = value;
  const numish = (v: unknown): boolean =>
    (typeof v === 'number' && Number.isFinite(v)) ||
    (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)));
  if (numish(r.best) || numish(r.sparks) || Array.isArray(r.owned)) return true;
  let known = 0;
  for (const key of SAVE_KNOWN_KEYS) if (hasOwn(r, key)) known++;
  return known >= 3;
}

/** Fields whose stored value has the wrong type or is out of range. Missing added fields are fine. */
function collectInvalidSaveFields(r: Record<string, unknown>): string[] {
  const invalid: string[] = [];
  for (const [field, [min, max]] of Object.entries(SAVE_NUMBER_RANGES)) {
    if (!hasOwn(r, field) || r[field] === undefined) continue;
    const v = r[field];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) invalid.push(field);
  }
  for (const field of SAVE_BOOLEAN_FIELDS) {
    if (!hasOwn(r, field) || r[field] === undefined) continue;
    if (typeof r[field] !== 'boolean') invalid.push(field);
  }
  if (hasOwn(r, 'reduceMotion') && r.reduceMotion !== undefined && r.reduceMotion !== null && typeof r.reduceMotion !== 'boolean') {
    invalid.push('reduceMotion');
  }
  if (hasOwn(r, 'skin') && r.skin !== undefined) {
    if (typeof r.skin !== 'string' || !isSkinId(r.skin)) invalid.push('skin');
  }
  if (hasOwn(r, 'theme') && r.theme !== undefined) {
    if (typeof r.theme !== 'string' || !isThemeId(r.theme)) invalid.push('theme');
  }
  if (hasOwn(r, 'controls') && r.controls !== undefined) {
    if (typeof r.controls !== 'string' || !(CONTROLS_MODES as readonly string[]).includes(r.controls)) invalid.push('controls');
  }
  if (hasOwn(r, 'shake') && r.shake !== undefined) {
    if (typeof r.shake !== 'string' || !(SHAKE_MODES as readonly string[]).includes(r.shake)) invalid.push('shake');
  }
  if (hasOwn(r, 'lang') && r.lang !== undefined) {
    if (typeof r.lang !== 'string' || !(SETTINGS_LANGS as readonly string[]).includes(r.lang)) invalid.push('lang');
  }
  if (hasOwn(r, 'textSize') && r.textSize !== undefined) {
    if (r.textSize !== 's' && r.textSize !== 'm' && r.textSize !== 'l') invalid.push('textSize');
  }
  if (hasOwn(r, 'owned') && r.owned !== undefined) {
    if (!Array.isArray(r.owned) || r.owned.some((id) => typeof id !== 'string' || !isSkinId(id))) invalid.push('owned');
  }
  if (hasOwn(r, 'daily') && r.daily !== undefined) {
    if (!Array.isArray(r.daily) || r.daily.some((d) => !isDateKey(d))) invalid.push('daily');
  }
  if (hasOwn(r, 'badges') && r.badges !== undefined && !Array.isArray(r.badges)) invalid.push('badges');
  for (const field of SAVE_OBJECT_FIELDS) {
    if (!hasOwn(r, field) || r[field] === undefined) continue;
    if (!isPlainRecord(r[field])) invalid.push(field);
  }
  for (const field of SAVE_BACKFILL_FIELDS) {
    if (!hasOwn(r, field) || r[field] === undefined) continue;
    if (r[field] !== 0 && r[field] !== 1) invalid.push(field);
  }
  for (const core of ['best', 'sparks', 'owned']) {
    if (!hasOwn(r, core)) invalid.push(core);
  }
  return invalid;
}

type SaveRawKind = 'none' | 'ok' | 'bad' | 'newer';

interface SaveRawInfo {
  kind: SaveRawKind;
  version: number | null;
  state: SaveState | null;
  rawObject: Record<string, unknown> | null;
  invalidFields: string[];
  /** True when a core key (best, sparks, owned) is missing: a half-written save, not a full write. */
  incomplete: boolean;
}

/** Classify stored save text before any value is used. Never throws. */
function inspectSaveRaw(raw: string | null): SaveRawInfo {
  const empty = { version: null, state: null, rawObject: null, invalidFields: [], incomplete: false };
  if (raw === null || raw === '') return { kind: 'none', ...empty };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { kind: 'bad', ...empty, invalidFields: ['json'] };
  }
  if (!isPlainRecord(parsed)) return { kind: 'bad', ...empty, invalidFields: ['shape'] };
  let version: number | null = null;
  if (parsed.v !== undefined && parsed.v !== null) {
    const v = parsed.v;
    if (typeof v !== 'number' || !Number.isFinite(v) || !Number.isInteger(v) || v < 1) {
      return { kind: 'bad', version: null, state: null, rawObject: parsed, invalidFields: ['v'], incomplete: false };
    }
    version = v;
  }
  if (version !== null && version > SAVE_VERSION) {
    return { kind: 'newer', version, state: null, rawObject: parsed, invalidFields: [], incomplete: false };
  }
  if (!looksLikeSave(parsed)) {
    return { kind: 'bad', version, state: null, rawObject: parsed, invalidFields: ['shape'], incomplete: false };
  }
  return {
    kind: 'ok',
    version,
    state: sanitizeSave(parsed),
    rawObject: parsed,
    invalidFields: collectInvalidSaveFields(parsed),
    incomplete: !hasOwn(parsed, 'best') || !hasOwn(parsed, 'sparks') || !hasOwn(parsed, 'owned'),
  };
}

/** Use good parts of the main save and fill bad or missing fields from the last-good backup. */
function parseSaveSlot(raw: string | null, fallbackRaw: string | null): SaveState | null {
  const info = inspectSaveRaw(raw);
  if (info.kind !== 'ok' || !info.state) return null;
  if (info.invalidFields.length === 0 || !info.rawObject) return info.state;
  const fallback = inspectSaveRaw(fallbackRaw);
  if (fallback.kind !== 'ok' || !fallback.rawObject) return info.state;
  const repaired: Record<string, unknown> = { ...info.rawObject };
  for (const field of info.invalidFields) {
    if (hasOwn(fallback.rawObject, field)) repaired[field] = fallback.rawObject[field];
    const at = `${field}At`;
    if (!field.endsWith('At') && hasOwn(fallback.rawObject, at)) repaired[at] = fallback.rawObject[at];
  }
  const repairedInfo = inspectSaveRaw(JSON.stringify(repaired));
  return repairedInfo.kind === 'ok' && repairedInfo.state ? repairedInfo.state : info.state;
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

/** Lifetime duplicate counters migrate to 0 when missing or not a real number. */
function lifetimeCounter(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 0;
  return Math.min(MAX_SAVE_BALANCE, Math.floor(value));
}

function stamp(value: unknown): number {
  const n = typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.trunc(value) : 0;
  return Math.min(n, MAX_SAVE_STAMP);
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
    dupRefundTotal: 0,
    dupCount: 0,
    owned,
    skin: STARTER_SKIN_ID,
    skinAt: 0,
    theme: getTheme(null).id,
    themeAt: 0,
    daily: [],
    dailyHub: emptyDailyHub(),
    season: emptySeasonState(),
    sound: true,
    soundAt: 0,
    music: true,
    musicAt: 0,
    volume: VOLUME_DEFAULT,
    volumeAt: 0,
    volSfx: VOLUME_DEFAULT,
    volSfxAt: 0,
    volMusic: VOLUME_DEFAULT,
    volMusicAt: 0,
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
    lang: 'en',
    langAt: 0,
    mute: false,
    muteAt: 0,
    muted: false,
    mutedAt: 0,
    textSize: 'm',
    textSizeAt: 0,
    contrast: false,
    contrastAt: 0,
    calmPlay: false,
    calmPlayAt: 0,
    calmSofter: false,
    calmSofterAt: 0,
    calmNoBg: false,
    calmNoBgAt: 0,
    calmSteady: false,
    calmSteadyAt: 0,
    softerFx: false,
    softerFxAt: 0,
    stillBg: false,
    stillBgAt: 0,
    steadyField: false,
    steadyFieldAt: 0,
    oneThumb: false,
    oneThumbAt: 0,
    premiumPity: 0,
    premiumPityAt: 0,
    onboarded: false,
    onboardedAt: 0,
    tabSessions: 0,
    tabSaveNoticeSeen: false,
    newSeen: {},
    badges: [],
    badgePaid: {},
    achPaid: emptyAchPaid(),
    stats: emptyStats(),
    badgeMigration: 0,
    badgeAchBackfill: 0,
    badgeWave3Backfill: 0,
    badgeWave4Backfill: 0,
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

  const dailyHub = sanitizeDailyHub(r.dailyHub);
  // Legacy streakBest seeding still reads the raw pre-bonus counter for old saves,
  // while the sanitized dailyHub itself defaults out-of-range days to day 1.
  const rawHub = r.dailyHub && typeof r.dailyHub === 'object' && !Array.isArray(r.dailyHub)
    ? (r.dailyHub as Record<string, unknown>)
    : null;
  const legacyHubStreak = rawHub && isHubDateKey(rawHub.lastStreakDate)
    ? clampInt(rawHub.streak, 0, 100_000, 0)
    : 0;
  const badges = sanitizeBadges(r.badges);
  // Old earned badges are marked paid at migration with no SPARKS, so they can never pay later.
  const badgePaid = sanitizeBadgePaid(r.badgePaid);
  const achPaid = sanitizeAchPaid(r.achPaid);
  for (const record of badges) {
    badgePaid[record.id] = true;
    if (isWave4BadgeId(record.id) || isWave5BadgeId(record.id)) achPaid[record.id] = true;
  }

  // Older saves predate onboarding: treat them as returning players so they are never blocked.
  const hasOnboarded = typeof r.onboarded === 'boolean';
  // Pass F: new per-slider fields fall back to the old single volume/mute fields.
  const legacyVolume = clampInt(r.volume, 0, 100, VOLUME_DEFAULT);
  const hasNewSfx = r.volSfx !== undefined;
  const hasNewMusic = r.volMusic !== undefined;
  const volSfx = clampInt(r.volSfx, 0, 100, legacyVolume);
  const volMusic = clampInt(r.volMusic, 0, 100, legacyVolume);
  const hasNewMuted = r.muted !== undefined;
  const muted = typeof r.muted === 'boolean' ? r.muted : typeof r.mute === 'boolean' ? r.mute : base.muted;
  return {
    v: SAVE_VERSION,
    best: clampInt(r.best, 0, MAX_SAVE_BALANCE, 0),
    bestSteady: clampInt(r.bestSteady, 0, MAX_SAVE_BALANCE, 0),
    sparks: clampInt(r.sparks, 0, MAX_SAVE_BALANCE, 0),
    sparksAt: stamp(r.sparksAt),
    dupRefundTotal: lifetimeCounter(r.dupRefundTotal),
    dupCount: lifetimeCounter(r.dupCount),
    owned: Array.from(owned).filter(isSkinId),
    skin,
    skinAt: stamp(r.skinAt),
    theme,
    themeAt: stamp(r.themeAt),
    daily,
    dailyHub,
    season: sanitizeSeason(r.season),
    sound: typeof r.sound === 'boolean' ? r.sound : true,
    soundAt: stamp(r.soundAt),
    music: typeof r.music === 'boolean' ? r.music : true,
    musicAt: stamp(r.musicAt),
    volume: r.volume === undefined && hasNewSfx ? volSfx : legacyVolume,
    volumeAt: stamp(r.volumeAt !== undefined ? r.volumeAt : r.volSfxAt),
    volSfx,
    volSfxAt: stamp(r.volSfxAt !== undefined ? r.volSfxAt : hasNewSfx ? 0 : r.volumeAt),
    volMusic,
    volMusicAt: stamp(r.volMusicAt !== undefined ? r.volMusicAt : hasNewMusic ? 0 : r.volumeAt),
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
    lang: typeof r.lang === 'string' && (SETTINGS_LANGS as readonly string[]).includes(r.lang) ? (r.lang as SettingsLang) : base.lang,
    langAt: stamp(r.langAt),
    mute: typeof r.mute === 'boolean' ? r.mute : hasNewMuted ? muted : base.mute,
    muteAt: stamp(r.muteAt !== undefined ? r.muteAt : r.mutedAt),
    muted,
    mutedAt: stamp(r.mutedAt !== undefined ? r.mutedAt : hasNewMuted ? 0 : r.muteAt),
    textSize: normalizeTextSize(r.textSize),
    textSizeAt: stamp(r.textSizeAt),
    contrast: typeof r.contrast === 'boolean' ? r.contrast : base.contrast,
    contrastAt: stamp(r.contrastAt),
    calmPlay: typeof r.calmPlay === 'boolean' ? r.calmPlay : base.calmPlay,
    calmPlayAt: stamp(r.calmPlayAt),
    calmSofter: typeof r.calmSofter === 'boolean' ? r.calmSofter : base.calmSofter,
    calmSofterAt: stamp(r.calmSofterAt),
    calmNoBg: typeof r.calmNoBg === 'boolean' ? r.calmNoBg : base.calmNoBg,
    calmNoBgAt: stamp(r.calmNoBgAt),
    calmSteady: typeof r.calmSteady === 'boolean' ? r.calmSteady : base.calmSteady,
    calmSteadyAt: stamp(r.calmSteadyAt),
    softerFx: typeof r.softerFx === 'boolean' ? r.softerFx : base.softerFx,
    softerFxAt: stamp(r.softerFxAt),
    stillBg: typeof r.stillBg === 'boolean' ? r.stillBg : base.stillBg,
    stillBgAt: stamp(r.stillBgAt),
    steadyField: typeof r.steadyField === 'boolean' ? r.steadyField : base.steadyField,
    steadyFieldAt: stamp(r.steadyFieldAt),
    oneThumb: typeof r.oneThumb === 'boolean' ? r.oneThumb : base.oneThumb,
    oneThumbAt: stamp(r.oneThumbAt),
    premiumPity: clampInt(r.premiumPity, 0, 9, 0),
    premiumPityAt: stamp(r.premiumPityAt),
    onboarded: hasOnboarded ? (r.onboarded as boolean) : true,
    onboardedAt: hasOnboarded ? stamp(r.onboardedAt) : 1,
    tabSessions: clampInt(r.tabSessions, 0, MAX_SAVE_BALANCE, 0),
    tabSaveNoticeSeen: r.tabSaveNoticeSeen === true,
    newSeen: sanitizeNewSeen(r.newSeen),
    badges,
    badgePaid,
    achPaid,
    stats: sanitizeStats(r.stats, legacyHubStreak),
    badgeMigration: r.badgeMigration === 1 ? 1 : 0,
    badgeAchBackfill: r.badgeAchBackfill === 1 ? 1 : 0,
    badgeWave3Backfill: r.badgeWave3Backfill === 1 ? 1 : 0,
    badgeWave4Backfill: r.badgeWave4Backfill === 1 ? 1 : 0,
    updatedAt: stamp(r.updatedAt),
  };
}

/** Keep only true NEW flags for real crate ids from a stored or imported save. */
function sanitizeNewSeen(raw: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (value === true && isCrateId(id)) out[id] = true;
  }
  return out;
}

/** Same crate NEW flags, regardless of key order. */
function sameNewSeen(a: Record<string, boolean>, b: Record<string, boolean>): boolean {
  const ka = Object.keys(a).filter((k) => a[k]);
  const kb = Object.keys(b).filter((k) => b[k]);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => b[k] === true);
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
  const volSfxSrc = b.volSfxAt > a.volSfxAt ? b : a;
  const volMusicSrc = b.volMusicAt > a.volMusicAt ? b : a;
  const ballSpeedSrc = b.ballSpeedAt > a.ballSpeedAt ? b : a;
  const controlsSrc = b.controlsAt > a.controlsAt ? b : a;
  const leftHandedSrc = b.leftHandedAt > a.leftHandedAt ? b : a;
  const shakeSrc = b.shakeAt > a.shakeAt ? b : a;
  const reduceMotionSrc = b.reduceMotionAt > a.reduceMotionAt ? b : a;
  const hapticsSrc = b.hapticsAt > a.hapticsAt ? b : a;
  const langSrc = b.langAt > a.langAt ? b : a;
  const muteSrc = b.muteAt > a.muteAt ? b : a;
  const mutedSrc = b.mutedAt > a.mutedAt ? b : a;
  const textSizeSrc = b.textSizeAt > a.textSizeAt ? b : a;
  const contrastSrc = b.contrastAt > a.contrastAt ? b : a;
  const calmPlaySrc = b.calmPlayAt > a.calmPlayAt ? b : a;
  const calmSofterSrc = b.calmSofterAt > a.calmSofterAt ? b : a;
  const calmNoBgSrc = b.calmNoBgAt > a.calmNoBgAt ? b : a;
  const calmSteadySrc = b.calmSteadyAt > a.calmSteadyAt ? b : a;
  const softerFxSrc = b.softerFxAt > a.softerFxAt ? b : a;
  const stillBgSrc = b.stillBgAt > a.stillBgAt ? b : a;
  const steadyFieldSrc = b.steadyFieldAt > a.steadyFieldAt ? b : a;
  const oneThumbSrc = b.oneThumbAt > a.oneThumbAt ? b : a;
  const premiumPitySrc = b.premiumPityAt > a.premiumPityAt ? b : b.premiumPityAt === a.premiumPityAt ? b : a;

  const newSeen: Record<string, boolean> = {};
  for (const [id, value] of Object.entries(a.newSeen ?? {})) if (value === true) newSeen[id] = true;
  for (const [id, value] of Object.entries(b.newSeen ?? {})) if (value === true) newSeen[id] = true;

  const daily = a.daily.slice();
  for (const d of b.daily) if (!daily.includes(d)) daily.push(d);
  while (daily.length > DAILY_KEEP) daily.shift();
  const badges = mergeBadgeLists(a.badges, b.badges);
  const badgePaid = mergeBadgePaid(a.badgePaid ?? {}, b.badgePaid ?? {});
  const achPaid = mergeAchPaid(a.achPaid ?? {}, b.achPaid ?? {});
  for (const record of badges) {
    badgePaid[record.id] = true;
    if (isWave4BadgeId(record.id) || isWave5BadgeId(record.id)) achPaid[record.id] = true;
  }

  return {
    v: SAVE_VERSION,
    best: Math.max(a.best, b.best),
    bestSteady: Math.max(a.bestSteady, b.bestSteady),
    sparks: sparksSrc.sparks,
    sparksAt: sparksSrc.sparksAt,
    dupRefundTotal: Math.min(MAX_SAVE_BALANCE, Math.max(a.dupRefundTotal, b.dupRefundTotal)),
    dupCount: Math.min(MAX_SAVE_BALANCE, Math.max(a.dupCount, b.dupCount)),
    owned: Array.from(owned).filter(isSkinId),
    skin: owned.has(skinSrc.skin) ? skinSrc.skin : STARTER_SKIN_ID,
    skinAt: skinSrc.skinAt,
    theme: themeSrc.theme,
    themeAt: themeSrc.themeAt,
    daily,
    dailyHub: mergeDailyHub(a.dailyHub, b.dailyHub),
    season: mergeSeason(a.season, b.season),
    sound: soundSrc.sound,
    soundAt: soundSrc.soundAt,
    music: musicSrc.music,
    musicAt: musicSrc.musicAt,
    volume: volumeSrc.volume,
    volumeAt: volumeSrc.volumeAt,
    volSfx: volSfxSrc.volSfx,
    volSfxAt: volSfxSrc.volSfxAt,
    volMusic: volMusicSrc.volMusic,
    volMusicAt: volMusicSrc.volMusicAt,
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
    lang: langSrc.lang,
    langAt: langSrc.langAt,
    mute: muteSrc.mute,
    muteAt: muteSrc.muteAt,
    muted: mutedSrc.muted,
    mutedAt: mutedSrc.mutedAt,
    textSize: normalizeTextSize(textSizeSrc.textSize),
    textSizeAt: textSizeSrc.textSizeAt,
    contrast: contrastSrc.contrast,
    contrastAt: contrastSrc.contrastAt,
    calmPlay: calmPlaySrc.calmPlay,
    calmPlayAt: calmPlaySrc.calmPlayAt,
    calmSofter: calmSofterSrc.calmSofter,
    calmSofterAt: calmSofterSrc.calmSofterAt,
    calmNoBg: calmNoBgSrc.calmNoBg,
    calmNoBgAt: calmNoBgSrc.calmNoBgAt,
    calmSteady: calmSteadySrc.calmSteady,
    calmSteadyAt: calmSteadySrc.calmSteadyAt,
    softerFx: softerFxSrc.softerFx,
    softerFxAt: softerFxSrc.softerFxAt,
    stillBg: stillBgSrc.stillBg,
    stillBgAt: stillBgSrc.stillBgAt,
    steadyField: steadyFieldSrc.steadyField,
    steadyFieldAt: steadyFieldSrc.steadyFieldAt,
    oneThumb: oneThumbSrc.oneThumb,
    oneThumbAt: oneThumbSrc.oneThumbAt,
    premiumPity: Math.max(0, Math.min(9, premiumPitySrc.premiumPity)),
    premiumPityAt: premiumPitySrc.premiumPityAt,
    // Onboarding completion is one-way: a stale tab never brings the tutorial back.
    onboarded: a.onboarded || b.onboarded,
    onboardedAt: Math.max(a.onboardedAt, b.onboardedAt),
    tabSessions: Math.max(a.tabSessions ?? 0, b.tabSessions ?? 0),
    tabSaveNoticeSeen: a.tabSaveNoticeSeen === true || b.tabSaveNoticeSeen === true,
    newSeen,
    badges,
    badgePaid,
    achPaid,
    stats: mergeStats(a.stats, b.stats),
    badgeMigration: Math.max(a.badgeMigration, b.badgeMigration),
    badgeAchBackfill: Math.max(a.badgeAchBackfill ?? 0, b.badgeAchBackfill ?? 0),
    badgeWave3Backfill: Math.max(a.badgeWave3Backfill ?? 0, b.badgeWave3Backfill ?? 0),
    badgeWave4Backfill: Math.max(a.badgeWave4Backfill ?? 0, b.badgeWave4Backfill ?? 0),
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
    a.dupRefundTotal !== b.dupRefundTotal ||
    a.dupCount !== b.dupCount ||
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
    a.volSfx !== b.volSfx ||
    a.volSfxAt !== b.volSfxAt ||
    a.volMusic !== b.volMusic ||
    a.volMusicAt !== b.volMusicAt ||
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
    a.lang !== b.lang ||
    a.langAt !== b.langAt ||
    a.mute !== b.mute ||
    a.muteAt !== b.muteAt ||
    a.muted !== b.muted ||
    a.mutedAt !== b.mutedAt ||
    a.textSize !== b.textSize ||
    a.textSizeAt !== b.textSizeAt ||
    a.contrast !== b.contrast ||
    a.contrastAt !== b.contrastAt ||
    a.calmPlay !== b.calmPlay ||
    a.calmPlayAt !== b.calmPlayAt ||
    a.calmSofter !== b.calmSofter ||
    a.calmSofterAt !== b.calmSofterAt ||
    a.calmNoBg !== b.calmNoBg ||
    a.calmNoBgAt !== b.calmNoBgAt ||
    a.softerFx !== b.softerFx ||
    a.softerFxAt !== b.softerFxAt ||
    a.stillBg !== b.stillBg ||
    a.stillBgAt !== b.stillBgAt ||
    a.steadyField !== b.steadyField ||
    a.steadyFieldAt !== b.steadyFieldAt ||
    a.calmSteady !== b.calmSteady ||
    a.calmSteadyAt !== b.calmSteadyAt ||
    a.oneThumb !== b.oneThumb ||
    a.oneThumbAt !== b.oneThumbAt ||
    a.premiumPity !== b.premiumPity ||
    a.premiumPityAt !== b.premiumPityAt ||
    a.onboarded !== b.onboarded ||
    a.onboardedAt !== b.onboardedAt ||
    (a.tabSessions ?? 0) !== (b.tabSessions ?? 0) ||
    (a.tabSaveNoticeSeen === true) !== (b.tabSaveNoticeSeen === true) ||
    !sameNewSeen(a.newSeen ?? {}, b.newSeen ?? {}) ||
    a.badgeMigration !== b.badgeMigration ||
    (a.badgeAchBackfill ?? 0) !== (b.badgeAchBackfill ?? 0) ||
    (a.badgeWave3Backfill ?? 0) !== (b.badgeWave3Backfill ?? 0) ||
    (a.badgeWave4Backfill ?? 0) !== (b.badgeWave4Backfill ?? 0) ||
    !sameBadges(a.badges, b.badges) ||
    !sameBadgePaid(a.badgePaid, b.badgePaid) ||
    !sameAchPaid(a.achPaid ?? {}, b.achPaid ?? {}) ||
    !sameStats(a.stats, b.stats) ||
    !sameSeason(a.season, b.season) ||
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

export type StorageIssue = 'none' | 'recovered' | 'unreadable' | 'blocked' | 'newer';

const MAX_BADGE_COUNTER = 1_000_000_000;

function calmModeOn(options: CalmRunFlags | undefined): boolean {
  return options?.calmMode === true || options?.calm === true || options?.calmPlay === true;
}

const calmOn = calmModeOn;

function addCalmRun(s: SaveState, options: CalmRunFlags | undefined): boolean {
  if (!calmModeOn(options)) return false;
  s.stats.calmRunsDone = Math.min(MAX_BADGE_COUNTER, (s.stats.calmRunsDone ?? 0) + 1);
  return true;
}

function runDurationMs(options: RunProgressOptions): number | null {
  if (typeof options.durationMs === 'number' && Number.isFinite(options.durationMs)) {
    return Math.max(0, Math.min(MAX_SAVE_BALANCE, Math.round(options.durationMs)));
  }
  if (typeof options.durationSeconds === 'number' && Number.isFinite(options.durationSeconds)) {
    return Math.max(0, Math.min(MAX_SAVE_BALANCE, Math.round(options.durationSeconds * 1000)));
  }
  return null;
}

function addInfiniteBestMs(s: SaveState, options: RunProgressOptions): boolean {
  const ms = runDurationMs(options);
  if (ms === null || ms <= (s.stats.infBestMs ?? 0)) return false;
  s.stats.infBestMs = ms;
  return true;
}

/**
 * Wave-4 crate counters: only newly claimed unique skins from a crate open count.
 * cratesTouched counts crates whose first crate-claimed skin just arrived; the always-owned
 * starter is not treated as a crate claim. fullCrateCount counts crates that just became full.
 */
function applyCrateOwnedDelta(s: SaveState, beforeOwned: readonly string[], afterOwned: readonly string[]): boolean {
  const before = new Set(beforeOwned);
  const after = new Set(afterOwned);
  const newIds: string[] = [];
  for (const id of after) {
    if (!before.has(id) && isSkinId(id)) newIds.push(id);
  }
  if (newIds.length === 0) return false;
  let epicPlus = 0;
  for (const id of newIds) {
    const tier = getSkin(id).collectionTier;
    if (tier === 'epic' || tier === 'legendary' || tier === 'secret') epicPlus++;
  }
  s.stats.skinsOwned = Math.min(MAX_BADGE_COUNTER, (s.stats.skinsOwned ?? 0) + newIds.length);
  s.stats.epicPlusOwned = Math.min(MAX_BADGE_COUNTER, (s.stats.epicPlusOwned ?? 0) + epicPlus);
  let touchedDelta = 0;
  let fullDelta = 0;
  for (const entries of Object.values(CRATE_LOOT_CATALOGUES)) {
    if (!entries || entries.length === 0) continue;
    let beforeClaimed = 0;
    let afterClaimed = 0;
    let beforeOwnedCount = 0;
    let afterOwnedCount = 0;
    for (const entry of entries) {
      if (before.has(entry.id)) {
        beforeOwnedCount++;
        if (entry.id !== STARTER_SKIN_ID) beforeClaimed++;
      }
      if (after.has(entry.id)) {
        afterOwnedCount++;
        if (entry.id !== STARTER_SKIN_ID) afterClaimed++;
      }
    }
    if (beforeClaimed === 0 && afterClaimed > 0) touchedDelta++;
    if (beforeOwnedCount < entries.length && afterOwnedCount === entries.length) fullDelta++;
  }
  s.stats.cratesTouched = Math.min(MAX_BADGE_COUNTER, (s.stats.cratesTouched ?? 0) + touchedDelta);
  s.stats.fullCrateCount = Math.min(MAX_BADGE_COUNTER, (s.stats.fullCrateCount ?? 0) + fullDelta);
  return true;
}

type BossFlagKey = 'boss1Cleared' | 'boss2Cleared' | 'boss3Cleared' | 'boss4Cleared';

function bossFlagKey(bossRaw: number): BossFlagKey | null {
  const boss = Math.trunc(Number(bossRaw));
  if (boss === 1) return 'boss1Cleared';
  if (boss === 2) return 'boss2Cleared';
  if (boss === 3) return 'boss3Cleared';
  if (boss === 4) return 'boss4Cleared';
  return null;
}

function bossOrdinalForLevel(level: number): number {
  if (!Number.isFinite(level) || level <= 0) return 0;
  const index = bossLevelIds().indexOf(Math.trunc(level));
  return index >= 0 && index < 4 ? index + 1 : 0;
}

function markBossCleared(s: SaveState, bossRaw: number): boolean {
  const key = bossFlagKey(bossRaw);
  if (!key || s.stats[key] === true) return false;
  s.stats[key] = true;
  return true;
}

function highestClearedLevel(campaign: CampaignState | null): number {
  if (!campaign || !campaign.levels) return 0;
  let best = 0;
  for (const [key, prog] of Object.entries(campaign.levels)) {
    const level = Number(key);
    if (!Number.isInteger(level) || level < 1 || level > 100) continue;
    if (prog?.cleared === true && level > best) best = level;
  }
  return best;
}

export class SaveStore {
  private state: SaveState = defaultSave();
  /** True when the stored save could not be read and no usable backup exists: nothing is written. */
  private loadFailed = false;
  private recoveredFromBackup = false;
  private blocked = false;
  /** Set when a newer-version save is present: keep it untouched and tell the player to update. */
  private newerSaveVersion: number | null = null;
  /** True when the last persist wrote the main save slot. */
  private lastWriteOk = false;
  /** False for a legacy save with no total-earned counter: sparksEarned starts at 0. */
  private localSparksCanSum = true;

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
    const mainInfo = inspectSaveRaw(mainRaw);
    const backupInfo = inspectSaveRaw(backupRaw);
    const newerVersion = Math.max(
      mainInfo.kind === 'newer' ? (mainInfo.version ?? SAVE_VERSION + 1) : 0,
      backupInfo.kind === 'newer' ? (backupInfo.version ?? SAVE_VERSION + 1) : 0,
    );
    if (newerVersion > SAVE_VERSION) {
      // Never downgrade or overwrite a save from a newer build. Keep every raw byte in place.
      this.newerSaveVersion = newerVersion;
      this.state = this.readStored();
      return;
    }
    const main = mainInfo.kind === 'ok' ? parseSaveSlot(mainRaw, backupRaw) : null;
    const backup = backupInfo.kind === 'ok' ? parseSaveSlot(backupRaw, null) : null;
    const mainPresent = mainRaw !== null && mainRaw !== '';
    const backupPresent = backupRaw !== null && backupRaw !== '';
    const mainBroken = mainPresent && main === null;
    const backupBroken = backupPresent && backup === null;
    const needsSkinCleanup = saveNeedsSkinCleanup(mainRaw) || saveNeedsSkinCleanup(backupRaw);
    const needsCalmMigration = saveNeedsCalmMigration(mainRaw) || saveNeedsCalmMigration(backupRaw);
    const needsDupMigration = saveNeedsDupMigration(mainRaw) || saveNeedsDupMigration(backupRaw);
    const needsSoundMigration =
      saveNeedsSoundMigration(mainRaw) ||
      saveNeedsSoundMigration(backupRaw) ||
      safeGet(SOUND_KEYS.volSfx) === null ||
      safeGet(SOUND_KEYS.volMusic) === null ||
      safeGet(SOUND_KEYS.muted) === null;
    const sparkSourceRaw = main ? mainRaw : backup ? backupRaw : null;
    this.localSparksCanSum =
      sparkSourceRaw !== null && sparkSourceRaw !== '' ? rawSaveHasSparksTotal(sparkSourceRaw) : !hadLegacy;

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

    if (main && backup && mainInfo.incomplete && !backupInfo.incomplete) {
      // The complete backup beats a half-written main.
      this.state = this.readStored();
      this.recoveredFromBackup = true;
      this.persist(this.state);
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
      this.state = this.readStored();
      this.persist(this.state);
      return;
    }

    // Main save is readable. Migrate legacy keys, seed or repair the backup slot,
    // and quietly clean retired skin ids out of both slots.
    this.state = this.readStored();
    if (hadLegacy || backup === null || needsSkinCleanup || needsCalmMigration || needsDupMigration || needsSoundMigration) this.persist(this.state);
    else {
      this.persistBestMirror(this.state.best);
      this.persistCalmMirrors(this.state);
    }
  }

  /**
   * Open the Season Track for one timestamp: initialize old/no-season saves,
   * reset on the first open of a new season, keep the previous claim map through
   * its grace window, and remove it after grace. Never auto-pays tiers.
   */
  openSeason(now: number = Date.now()): SeasonOpenOutcome {
    const s = this.base();
    const sparksBefore = s.stats.sparksEarned;
    const opened = this.applySeasonOpen(s, now);
    if (opened.changed) {
      s.updatedAt = nextStamp(s.updatedAt);
      this.persist(s, { statsSparksDelta: Math.max(0, s.stats.sparksEarned - sparksBefore) });
    } else {
      this.state = s;
    }
    return {
      season: s.season,
      rolled: opened.rolled,
      initialized: opened.initialized,
      paid: 0,
      paidSeason: 0,
      changed: opened.changed,
    };
  }

  /** Add season points from real play to the current season (with rollover first). */
  addSeasonPlay(pointsRaw: number, now: number = Date.now()): SeasonPlayOutcome {
    const s = this.base();
    const sparksBefore = s.stats.sparksEarned;
    const play = this.addSeasonScore(s, pointsRaw, now);
    if (play.changed) {
      s.updatedAt = nextStamp(s.updatedAt);
      this.persist(s, { statsSparksDelta: Math.max(0, s.stats.sparksEarned - sparksBefore) });
    } else {
      this.state = s;
    }
    return {
      added: play.added,
      points: s.season.points,
      best: s.season.best,
      rolloverPaid: play.paid,
      rolled: play.rolled,
    };
  }

  /**
   * Claim one reached season tier (read-merge-write). The saved claimed[] array
   * and the season claim map are the guard: a second tap, reload or second tab
   * returns `already` and pays 0 SPARKS. Grace-season claims pass their season id
   * explicitly; without one the active season is preferred, then the grace season.
   */
  claimSeasonTier(tierRaw: number, now: number = Date.now(), seasonIdRaw?: number): SeasonClaimResult {
    const s = this.base();
    const sparksBefore = s.stats.sparksEarned;
    const opened = this.applySeasonOpen(s, now);
    const tier = SEASON_TIERS.find((item) => item.points === tierRaw);
    const activeInfo = seasonInfo(now);
    const storedId = s.season.id;
    const map = this.loadFailed ? {} : readSeasonClaimsMap();
    const baseResult = (ok: boolean, points: number, sparks: number, reason: SeasonClaimResult['reason'], seasonId: number): SeasonClaimResult => ({
      ok,
      tier: points,
      sparks,
      reason,
      balance: s.sparks,
      rolloverPaid: 0,
      rolled: opened.rolled,
      seasonId,
    });
    if (!tier) {
      const result = baseResult(false, 0, 0, 'invalid', 0);
      if (opened.changed) {
        s.updatedAt = nextStamp(s.updatedAt);
        this.persist(s);
      }
      return result;
    }

    let targetId = 0;
    if (seasonIdRaw !== undefined) {
      if (seasonDefInfo(seasonIdRaw, now)) targetId = seasonIdRaw;
    } else {
      const storedClaimed = s.season.claimed.includes(tier.points);
      const storedReached = s.season.points >= tier.points;
      if (storedClaimed || storedReached) targetId = storedId;
      else {
        for (const def of SEASON_SEASONS) {
          const entry = map[String(def.id)];
          if (!entry || def.id === storedId) continue;
          if (entry.claimed.includes(tier.points) || entry.points >= tier.points) {
            targetId = def.id;
            break;
          }
        }
        if (targetId === 0) targetId = storedId;
      }
    }

    if (targetId === 0) {
      const result = baseResult(false, tier.points, 0, 'invalid', 0);
      if (opened.changed) {
        s.updatedAt = nextStamp(s.updatedAt);
        this.persist(s);
      }
      return result;
    }

    const targetDef = seasonDefInfo(targetId, now);
    const targetEntry = map[String(targetId)];
    const isStored = targetId === storedId;
    const targetPoints = isStored ? s.season.points : (targetEntry?.points ?? 0);
    const targetClaimed = isStored ? s.season.claimed : (targetEntry?.claimed ?? []);

    let phase = seasonDefInfo(targetId, now)?.phase ?? 'closed';
    if (isStored) {
      if (storedId > activeInfo.id && storedId <= SEASON_LAST_ID) phase = 'active';
      else if (storedId === activeInfo.id) phase = activeInfo.phase;
      else phase = seasonDefInfo(storedId, now)?.phase ?? 'closed';
    }
    let refusal: SeasonClaimResult['reason'] | null = null;
    let failTier = tier.points;
    if (targetDef && phase === 'closed') refusal = 'closed';
    else if (!targetDef) refusal = 'invalid';
    else if (!isStored && !targetEntry) refusal = targetDef.phase === 'closed' || now >= targetDef.graceEndMs ? 'closed' : 'not_ready';
    else if (targetClaimed.includes(tier.points)) refusal = 'already';
    else if (phase === 'upcoming') refusal = 'not_ready';
    else if (phase === 'grace' && targetDef && now >= targetDef.graceEndMs) refusal = 'closed';
    else if (targetPoints < tier.points) refusal = 'not_ready';

    let result: SeasonClaimResult;
    if (refusal) {
      result = baseResult(false, failTier, 0, refusal, targetId);
    } else {
      const claimed = [...targetClaimed, tier.points].sort((a, b) => a - b);
      const pointsForMap = isStored ? s.season.points : targetPoints;
      // Claim guard and claim map are written before SPARKS are added.
      if (isStored) s.season = { ...s.season, claimed };
      if (!this.loadFailed) recordSeasonClaimInMap(targetId, pointsForMap, claimed, activeInfo.id);
      s.sparks = Math.min(MAX_SAVE_BALANCE, s.sparks + tier.sparks);
      s.stats.sparksEarned = Math.min(MAX_SAVE_BALANCE, s.stats.sparksEarned + tier.sparks);
      s.stats.seasonClaims = Math.min(MAX_SAVE_BALANCE, Math.max(0, Math.trunc(s.stats.seasonClaims ?? 0)) + 1);
      s.sparksAt = nextStamp(s.sparksAt);
      // Season 2 tier 6 gives one free cosmetic badge (0 SPARKS, no crate value).
      const badge = targetDef?.badge && targetDef.badge.tier === tier.points ? targetDef.badge : null;
      if (badge && !s.badges.some((record) => record.id === badge.id)) {
        s.badges.push({ id: badge.id as BadgeId, at: Math.max(1, Math.trunc(now)), date: dateKey(new Date(now)) });
        s.badges = sortBadges(s.badges);
        s.badgePaid[badge.id] = true;
      }
      result = baseResult(true, tier.points, tier.sparks, undefined, targetId);
    }
    if (opened.changed || result.ok) {
      s.updatedAt = nextStamp(s.updatedAt);
      this.persist(s, { statsSparksDelta: Math.max(0, s.stats.sparksEarned - sparksBefore) });
    } else {
      this.state = s;
    }
    result.balance = s.sparks;
    return result;
  }

  /** Apply a rollover/open to a merged save copy, reset history for a new season, and clean grace maps. */
  private applySeasonOpen(s: SaveState, now: number): SeasonOpenResult {
    const ended = sanitizeSeason(s.season);
    const opened = openSeasonState(ended, now);
    s.season = opened.season;
    if (!this.loadFailed) {
      const badgeIds = s.badges.map((record) => record.id);
      if (opened.rolled) {
        if (ended.id > SEASON_LAST_ID) {
          // Old season numbering from an earlier build: start the new season clean.
          resetHistoryForNewSeason(emptySeasonState(opened.season.id), opened.season.id, now, undefined, badgeIds);
        } else if (ended.id >= 1) {
          resetHistoryForNewSeason(ended, opened.season.id, now, undefined, badgeIds);
        } else {
          resetHistoryForNewSeason(emptySeasonState(opened.season.id), opened.season.id, now, undefined, badgeIds);
        }
      } else if (!opened.initialized) {
        cleanupExpiredSeasonClaims(opened.season.id, now, undefined, badgeIds);
      }
    }
    return { ...opened, paid: 0, paidSeason: 0 };
  }

  /** Normalize the season for now, then add real-play points only while the season is active. */
  private addSeasonScore(
    s: SaveState,
    scoreRaw: number,
    now: number,
    bestRaw: number = scoreRaw,
  ): SeasonOpenResult & { added: number } {
    const opened = this.applySeasonOpen(s, now);
    const info = seasonInfo(now);
    const clockBehind = s.season.id > info.id && s.season.id <= SEASON_LAST_ID;
    const counting = !clockBehind && s.season.id === info.id && info.phase === 'active';
    if (!counting) {
      return { ...opened, added: 0, changed: opened.changed };
    }
    const points = clampInt(scoreRaw, 0, MAX_SAVE_BALANCE, 0);
    if (points <= 0) return { ...opened, added: 0, changed: opened.changed };
    const bestCandidate = clampInt(bestRaw, 0, MAX_SAVE_BALANCE, points);
    let next = addSeasonPoints(s.season, points);
    if (bestCandidate > next.best) next = { ...next, best: bestCandidate };
    const changedPlay = !sameSeason(next, s.season);
    if (changedPlay) s.season = next;
    return { ...opened, added: points, changed: opened.changed || changedPlay };
  }

  /** Streak rollover at a screen open, app-visible wake or claim start. No SPARKS move. */
  dailyRollover(
    today: string,
    now: number = Date.now(),
    weekKey?: string,
  ): DailyRolloverResult {
    const s = this.base();
    const key = weekKey && isHubDateKey(weekKey) ? weekKey : mondayWeekKeyAt(now);
    const res = rolloverDailyHub(s.dailyHub, today, key);
    if (!res.changed) {
      this.state = s;
      return res;
    }
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
    return res;
  }

  get current(): SaveState {
    return this.state;
  }

  /** What happened to storage on load or on the last write. Never throws. */
  get storageIssue(): StorageIssue {
    if (this.newerSaveVersion !== null) return 'newer';
    if (this.blocked) return 'blocked';
    if (this.loadFailed) return 'unreadable';
    if (this.recoveredFromBackup) return 'recovered';
    return 'none';
  }

  /** True when the load fell back to the backup slot. */
  get recovered(): boolean {
    return this.recoveredFromBackup;
  }

  /** Version of the newer save found on this device, or null. */
  get newerVersion(): number | null {
    return this.newerSaveVersion;
  }

  /** True when the player must update the game before progress can be saved. */
  get requiresUpdate(): boolean {
    return this.newerSaveVersion !== null;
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
    // the legacy layer (a hand-written save without timestamps is still read). A partial main
    // keeps its good fields and fills bad or missing ones from the backup. When both slots are
    // complete, the newest complete write wins; a half write or a newer-version save never wins.
    const mainRaw = safeGet(STORAGE_KEYS.save);
    const backupRaw = safeGet(STORAGE_KEYS.saveBackup);
    const mainInfo = inspectSaveRaw(mainRaw);
    const backupInfo = inspectSaveRaw(backupRaw);
    const main = mainInfo.kind === 'ok' ? parseSaveSlot(mainRaw, backupRaw) : null;
    const backup = backupInfo.kind === 'ok' ? parseSaveSlot(backupRaw, null) : null;
    let chosenState: SaveState | null = null;
    let chosenRaw: string | null = null;
    if (main && backup) {
      if (mainInfo.incomplete && !backupInfo.incomplete) {
        chosenState = backup;
        chosenRaw = backupRaw;
      } else {
        chosenState = main;
        chosenRaw = mainRaw;
      }
    } else if (main) {
      chosenState = main;
      chosenRaw = mainRaw;
    } else if (backup) {
      chosenState = backup;
      chosenRaw = backupRaw;
    }
    if (chosenState) out = mergeSaves(chosenState, out);

    // Calm Play plain-key mirrors (nd.*): only fill fields that the stored save object
    // does not have yet, so complete saves ignore the mirrors and never move timestamps.
    const boolKey = (raw: string | null): boolean | null => {
      if (raw === null) return null;
      const v = raw.trim().toLowerCase();
      if (v === 'true' || v === '1' || v === 'on') return true;
      if (v === 'false' || v === '0' || v === 'off') return false;
      return null;
    };
    const sourceRaw = chosenRaw;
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

    // Pass F keys (nd.set.volSfx, nd.set.volMusic, nd.set.muted) win over old fields.
    // First load after the update copies the old single volume key (nd.volume) once.
    const parseVolKey = (raw: string | null): number | null => {
      if (raw === null) return null;
      const text = raw.trim();
      if (text === '') return null;
      const value = Number(text);
      return Number.isFinite(value) ? clampInt(value, 0, 100, VOLUME_DEFAULT) : null;
    };
    const rawSfx = safeGet(SOUND_KEYS.volSfx);
    const rawMusic = safeGet(SOUND_KEYS.volMusic);
    const rawMuted = safeGet(SOUND_KEYS.muted);
    const sfxKeyValue = parseVolKey(rawSfx);
    const musicKeyValue = parseVolKey(rawMusic);
    const mutedKeyValue = boolKey(rawMuted);
    if (rawSfx === null && rawMusic === null) {
      const oldVolume = parseVolKey(safeGet(CALM_MIRROR_KEYS.volume));
      const migrated = oldVolume !== null ? oldVolume : clampInt(out.volume, 0, 100, VOLUME_DEFAULT);
      out.volSfx = migrated;
      out.volMusic = migrated;
      out.volSfxAt = out.volSfxAt || out.volumeAt;
      out.volMusicAt = out.volMusicAt || out.volumeAt;
    } else {
      if (sfxKeyValue !== null) out.volSfx = sfxKeyValue;
      if (musicKeyValue !== null) out.volMusic = musicKeyValue;
    }
    if (mutedKeyValue !== null) out.muted = mutedKeyValue;
    const rawOneThumb = safeGet(ONE_THUMB_KEY);
    const oneThumbKeyValue = boolKey(rawOneThumb);
    if (oneThumbKeyValue !== null) out.oneThumb = oneThumbKeyValue;
    out.volume = out.volSfx;
    out.mute = out.muted;
    // Persist the new keys once when missing or out of range, so later loads read them.
    const writeSfx = rawSfx === null || sfxKeyValue === null || sfxKeyValue !== Number(rawSfx);
    const writeMusic = rawMusic === null || musicKeyValue === null || musicKeyValue !== Number(rawMusic);
    const writeMuted = rawMuted === null || mutedKeyValue === null;
    const writeOneThumb = rawOneThumb === null || oneThumbKeyValue === null;
    if (this.newerSaveVersion === null && (writeSfx || writeMusic || writeMuted || writeOneThumb)) {
      try {
        if (writeSfx) window.localStorage.setItem(SOUND_KEYS.volSfx, String(out.volSfx));
        if (writeMusic) window.localStorage.setItem(SOUND_KEYS.volMusic, String(out.volMusic));
        if (writeMuted) window.localStorage.setItem(SOUND_KEYS.muted, String(out.muted));
        if (writeOneThumb) window.localStorage.setItem(ONE_THUMB_KEY, String(out.oneThumb));
      } catch {
        /* Storage blocked: the save object still holds the values. */
      }
    }
    // Pass F item 9 display keys: nd.set.* win when present. Unknown text size = "m".
    out.textSize = readStoredTextSize(out.textSize);
    out.contrast = readStoredContrast(out.contrast);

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

  /** Write the six nd.* plain mirrors plus the two display keys. Never throws. */
  private persistCalmMirrors(state: SaveState): void {
    try {
      window.localStorage.setItem(CALM_MIRROR_KEYS.calmPlay, String(state.calmPlay));
      window.localStorage.setItem(CALM_MIRROR_KEYS.softerFx, String(state.softerFx));
      window.localStorage.setItem(CALM_MIRROR_KEYS.stillBg, String(state.stillBg));
      window.localStorage.setItem(CALM_MIRROR_KEYS.steadyField, String(state.steadyField));
      window.localStorage.setItem(CALM_MIRROR_KEYS.volume, String(state.volSfx));
      window.localStorage.setItem(CALM_MIRROR_KEYS.mute, String(state.muted));
    } catch {
      /* Storage full or blocked: the save object still holds the values. */
    }
    try {
      window.localStorage.setItem(DISPLAY_KEYS.textSize, normalizeTextSize(state.textSize));
      window.localStorage.setItem(DISPLAY_KEYS.contrast, String(Boolean(state.contrast)));
    } catch {
      /* Display keys are best-effort mirrors; the save object still holds the values. */
    }
  }

  /** Write the three Pass F sound keys. Never throws. */
  private persistSoundKeys(state: SaveState): void {
    try {
      window.localStorage.setItem(SOUND_KEYS.volSfx, String(state.volSfx));
      window.localStorage.setItem(SOUND_KEYS.volMusic, String(state.volMusic));
      window.localStorage.setItem(SOUND_KEYS.muted, String(state.muted));
    } catch {
      /* Storage full or blocked: the save object still holds the values. */
    }
  }

  private localStatsSeed(state: SaveState, campaignBestLevel = 0) {
    return {
      bestScore: Math.max(state.best, state.stats.bestScore ?? 0),
      bestLevel: Math.max(state.stats.levelBestCleared ?? 0, campaignBestLevel, readStoredCampaignBestLevel()),
      sparksEarned: state.stats.sparksEarned ?? 0,
      canSumSparks: this.localSparksCanSum,
    };
  }

  /** Values for the Stats page; missing nd.stats shows the seeded preview without writing it. */
  localStatsDisplay(campaignBestLevel = 0): LocalStatsDisplay {
    return readLocalStatsDisplay(this.localStatsSeed(this.state, campaignBestLevel));
  }

  private localDay(options: { statsDay?: string }, now: number): string {
    return isHubDateKey(options.statsDay) ? options.statsDay : hubDateKey(now);
  }

  private recordLocalStats(
    state: SaveState,
    local: {
      finishedRun?: boolean;
      day?: string;
      statsSparksDelta?: number;
      extraSparks?: number;
      touchBest?: boolean;
      bestLevel?: number;
    },
  ): void {
    applyLocalStatsWrite({
      finishedRun: local.finishedRun === true,
      day: local.day,
      statsSparksDelta: local.statsSparksDelta ?? 0,
      extraSparks: local.extraSparks ?? 0,
      touchBest: local.touchBest === true,
      seed: this.localStatsSeed(state, local.bestLevel ?? 0),
    });
  }

  /** Write the PASS H one-thumb key. Never throws. */
  private persistOneThumbKey(state: SaveState): void {
    try {
      window.localStorage.setItem(ONE_THUMB_KEY, String(state.oneThumb));
    } catch {
      /* Storage full or blocked: the save object still holds the values. */
    }
  }

  private persist(
    state: SaveState,
    local?: {
      finishedRun?: boolean;
      day?: string;
      statsSparksDelta?: number;
      extraSparks?: number;
      touchBest?: boolean;
      bestLevel?: number;
    },
  ): SaveState {
    this.state = state;
    // A load failure must never be replaced by defaults (or any new in-memory state).
    if (this.loadFailed) {
      this.lastWriteOk = false;
      return state;
    }
    // A newer-version save stays exactly as stored until the game is updated.
    if (this.newerSaveVersion !== null) {
      this.lastWriteOk = false;
      return state;
    }
    const json = JSON.stringify(state);
    let mainOk = false;
    let backupOk = false;
    try {
      window.localStorage.setItem(STORAGE_KEYS.save, json);
      // Confirm the new save by reading it back before the backup copy is touched.
      mainOk = window.localStorage.getItem(STORAGE_KEYS.save) === json;
    } catch {
      /* Storage full or blocked: the game keeps running with the in-memory save. */
    }
    if (mainOk) {
      // Refresh the backup only after the main write is confirmed, so the backup is always a
      // valid last-good copy and never newer than the main slot.
      try {
        window.localStorage.setItem(STORAGE_KEYS.saveBackup, json);
        backupOk = window.localStorage.getItem(STORAGE_KEYS.saveBackup) === json;
      } catch {
        /* The previous backup is still usable. */
      }
      this.persistBestMirror(state.best);
      this.persistCalmMirrors(state);
      this.persistSoundKeys(state);
      this.persistOneThumbKey(state);
      for (const key of LEGACY_KEYS) {
        try {
          window.localStorage.removeItem(key);
        } catch {
          /* Ignore. */
        }
      }
      if (local) this.recordLocalStats(state, local);
    }
    this.blocked = !mainOk || !backupOk;
    this.lastWriteOk = mainOk;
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
    // Old single-volume/mute callers still work: mirror them into the new fields.
    if (patch.volume !== undefined) {
      if (patch.volSfx === undefined) patch.volSfx = patch.volume;
      if (patch.volMusic === undefined) patch.volMusic = patch.volume;
    }
    if (patch.mute !== undefined && patch.muted === undefined) patch.muted = patch.mute;
    // A patched field without an explicit timestamp counts as the newest write; pass an old
    // timestamp (for example 0) to simulate a stale snapshot that must not win.
    if (patch.sparks !== undefined && patch.sparksAt === undefined) patch.sparksAt = nextStamp(stored.sparksAt);
    if (patch.skin !== undefined && patch.skinAt === undefined) patch.skinAt = nextStamp(stored.skinAt);
    if (patch.theme !== undefined && patch.themeAt === undefined) patch.themeAt = nextStamp(stored.themeAt);
    if (patch.sound !== undefined && patch.soundAt === undefined) patch.soundAt = nextStamp(stored.soundAt);
    if (patch.music !== undefined && patch.musicAt === undefined) patch.musicAt = nextStamp(stored.musicAt);
    if (patch.volume !== undefined && patch.volumeAt === undefined) patch.volumeAt = nextStamp(stored.volumeAt);
    if (patch.volSfx !== undefined && patch.volSfxAt === undefined) patch.volSfxAt = nextStamp(stored.volSfxAt);
    if (patch.volMusic !== undefined && patch.volMusicAt === undefined) patch.volMusicAt = nextStamp(stored.volMusicAt);
    if (patch.lang !== undefined && patch.langAt === undefined) patch.langAt = nextStamp(stored.langAt);
    if (patch.mute !== undefined && patch.muteAt === undefined) patch.muteAt = nextStamp(stored.muteAt);
    if (patch.muted !== undefined && patch.mutedAt === undefined) patch.mutedAt = nextStamp(stored.mutedAt);
    if (patch.textSize !== undefined && patch.textSizeAt === undefined) patch.textSizeAt = nextStamp(stored.textSizeAt);
    if (patch.contrast !== undefined && patch.contrastAt === undefined) patch.contrastAt = nextStamp(stored.contrastAt);
    if (patch.calmPlay !== undefined && patch.calmPlayAt === undefined) patch.calmPlayAt = nextStamp(stored.calmPlayAt);
    if (patch.calmSofter !== undefined && patch.calmSofterAt === undefined) patch.calmSofterAt = nextStamp(stored.calmSofterAt);
    if (patch.calmNoBg !== undefined && patch.calmNoBgAt === undefined) patch.calmNoBgAt = nextStamp(stored.calmNoBgAt);
    if (patch.calmSteady !== undefined && patch.calmSteadyAt === undefined) patch.calmSteadyAt = nextStamp(stored.calmSteadyAt);
    if (patch.oneThumb !== undefined && patch.oneThumbAt === undefined) patch.oneThumbAt = nextStamp(stored.oneThumbAt);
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
    // Re-read the health flags from storage: a confirmed backup restore makes the save clean
    // and writable, while a DEV change on an unreadable or newer save keeps it protected.
    const mainRead = readRaw(STORAGE_KEYS.save);
    const backupRead = readRaw(STORAGE_KEYS.saveBackup);
    if (!mainRead.ok || !backupRead.ok) {
      this.loadFailed = true;
      this.blocked = true;
      this.recoveredFromBackup = false;
      this.newerSaveVersion = null;
      return changed;
    }
    const mainInfo = inspectSaveRaw(mainRead.value);
    const backupInfo = inspectSaveRaw(backupRead.value);
    const newerVersion = Math.max(
      mainInfo.kind === 'newer' ? (mainInfo.version ?? SAVE_VERSION + 1) : 0,
      backupInfo.kind === 'newer' ? (backupInfo.version ?? SAVE_VERSION + 1) : 0,
    );
    this.newerSaveVersion = newerVersion > SAVE_VERSION ? newerVersion : null;
    this.blocked = false;
    const mainPresent = mainRead.value !== null && mainRead.value !== '';
    const backupPresent = backupRead.value !== null && backupRead.value !== '';
    const mainBroken = mainPresent && mainInfo.kind !== 'ok' && mainInfo.kind !== 'newer';
    const backupGood = backupInfo.kind === 'ok';
    const backupBroken = backupPresent && backupInfo.kind !== 'ok' && backupInfo.kind !== 'newer';
    this.recoveredFromBackup =
      this.newerSaveVersion === null && ((mainBroken && backupGood) || (!mainPresent && backupGood));
    this.loadFailed =
      this.newerSaveVersion === null && ((mainBroken && !backupGood) || (!mainPresent && backupBroken));
    return changed;
  }

  /**
   * Commit a finished run: best, sparks, the daily bonus and its breakdown.
   * Compared against the merged best from storage, so a stale tab never takes
   * a false record bonus.
   */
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

  private runOptions(options: RunProgressOptions | number | boolean | undefined): RunProgressOptions {
    if (typeof options === 'boolean') return { steady: options };
    return typeof options === 'number' ? { now: options } : (options ?? {});
  }

  commitRun(
    scoreRaw: number,
    smashesRaw: number,
    today: string,
    optionsInput?: RunProgressOptions | number | boolean,
  ): RunCommitResult {
    const options = this.runOptions(optionsInput);
    const steady = options.steady === true;
    const now = options.now ?? Date.now();
    const date = isDateKey(today) ? today : dateKey(new Date(now));
    const score = clampInt(scoreRaw, 0, MAX_SAVE_BALANCE, 0);
    const smashes = clampInt(smashesRaw, 0, 1_000_000, 0);
    const s = this.base();
    const sparksBefore = s.stats.sparksEarned;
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

    // Season Track: this real run adds its real score to the current season once.
    this.addSeasonScore(s, score, now);
    if (isRecord) {
      if (steady) s.bestSteady = score;
      else s.best = score;
    }
    s.sparks = Math.min(MAX_SAVE_BALANCE, s.sparks + earned);
    s.stats.sparksEarned = Math.min(MAX_SAVE_BALANCE, s.stats.sparksEarned + earned);
    s.stats.bestScore = Math.max(s.stats.bestScore, score);
    if (options.durationSeconds !== undefined && Number.isFinite(options.durationSeconds)) {
      const duration = clampInt(options.durationSeconds, 0, MAX_SAVE_BALANCE, 0);
      s.stats.infiniteBestTime = Math.max(s.stats.infiniteBestTime, duration);
      if (options.ticketRun) s.stats.ticketInfiniteBestTime = Math.max(s.stats.ticketInfiniteBestTime, duration);
    }
    if (options.ticketRun) s.stats.ticketRuns = Math.min(1_000_000_000, s.stats.ticketRuns + 1);
    addInfiniteBestMs(s, options);
    const calmCounted = addCalmRun(s, options);
    this.addRunProgress(s, options);
    this.bumpRunStats(s, date);
    const award = this.applyAchievementRules(s, options.campaign ?? null, date, now, false);
    s.sparksAt = nextStamp(s.sparksAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s, {
      finishedRun: true,
      day: this.localDay(options, now),
      statsSparksDelta: Math.max(0, s.stats.sparksEarned - sparksBefore),
      extraSparks: award.sparks,
      bestLevel: options.campaign ? highestClearedLevel(options.campaign) : 0,
    });
    return {
      score,
      best: steady ? s.bestSteady : s.best,
      isRecord,
      overBest: isRecord ? score - previousBest : 0,
      sparks: earned,
      breakdown,
      newly: award.newly,
      badgeSparks: award.sparks,
      ...(calmCounted ? { calmCounted: true } : {}),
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
    optionsInput?: RunProgressOptions | number | boolean,
  ): RunCommitResult {
    const options = this.runOptions(optionsInput);
    const steady = options.steady === true;
    const now = options.now ?? Date.now();
    const date = isDateKey(today) ? today : dateKey(new Date(now));
    const score = clampInt(scoreRaw, 0, MAX_SAVE_BALANCE, 0);
    const smashes = clampInt(smashesRaw, 0, 1_000_000, 0);
    const s = this.base();
    const sparksBefore = s.stats.sparksEarned;
    const originalBest = previous.isRecord
      ? Math.max(0, previous.best - previous.overBest)
      : previous.best;
    const currentBest = Math.max(steady ? s.bestSteady : s.best, previous.best);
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
    const bestChanged = score > (steady ? s.bestSteady : s.best);
    if (bestChanged) {
      if (steady) s.bestSteady = score;
      else s.best = score;
    }
    let changed = extra > 0 || bestChanged;
    if (extra > 0) {
      s.sparks = Math.min(MAX_SAVE_BALANCE, s.sparks + extra);
      s.stats.sparksEarned = Math.min(MAX_SAVE_BALANCE, s.stats.sparksEarned + extra);
      s.sparksAt = nextStamp(s.sparksAt);
    }
    const seasonPlay = this.addSeasonScore(s, Math.max(0, score - previous.score), now, score);
    if (seasonPlay.changed) changed = true;
    if (score > s.stats.bestScore) {
      s.stats.bestScore = score;
      changed = true;
    }
    if (options.durationSeconds !== undefined && Number.isFinite(options.durationSeconds)) {
      const seconds = clampInt(options.durationSeconds, 0, MAX_SAVE_BALANCE, 0);
      if (seconds > s.stats.infiniteBestTime) {
        s.stats.infiniteBestTime = seconds;
        changed = true;
      }
      if (options.ticketRun && seconds > s.stats.ticketInfiniteBestTime) {
        s.stats.ticketInfiniteBestTime = seconds;
        changed = true;
      }
    }
    if (addInfiniteBestMs(s, options)) changed = true;
    const calmAlready = previous.calmCounted === true;
    let calmCounted = calmAlready;
    if (!calmAlready && calmOn(options)) {
      addCalmRun(s, options);
      calmCounted = true;
      changed = true;
    }
    if (this.addRunProgress(s, options)) changed = true;
    const award = this.applyAchievementRules(s, options.campaign ?? null, date, now, false);
    if (award.dirty) changed = true;
    if (changed) {
      s.updatedAt = nextStamp(s.updatedAt);
      this.persist(s, {
        statsSparksDelta: Math.max(0, s.stats.sparksEarned - sparksBefore),
        extraSparks: award.sparks,
        touchBest: true,
        bestLevel: options.campaign ? highestClearedLevel(options.campaign) : 0,
      });
    } else {
      this.state = s;
    }

    return {
      score,
      best: steady ? s.bestSteady : s.best,
      isRecord,
      overBest: isRecord ? Math.max(0, score - originalBest) : 0,
      sparks: total,
      breakdown,
      newly: award.newly,
      badgeSparks: award.sparks,
      ...(calmCounted ? { calmCounted: true } : {}),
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
    const award = this.applyAchievementRules(s, null, dateKey(), Date.now(), false);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s, { extraSparks: award.sparks });
    return true;
  }

  /**
   * Open one crate (1x or 10x) from the selected themed crate.
   * One read-merge-write: the cost is charged once, every result is applied in
   * order, and duplicate refunds are added back.
   */
  openCrateBox(crateId: CrateId, count: 1 | 10, seed: number, hubToday?: string): LootOpenResult {
    return this.grantCrateOpen(crateId, count, seed, hubToday, false);
  }

  /**
   * PASS H item 10: open a Sparks-only bundle of 3, 10 or 25 crates from the
   * selected crate. One read-merge-write charges the full price once, grants
   * every result at once (refunds included) and settles any newly completed
   * crate milestone once in `nd.st.cratePaid` (40 SPARKS each). Bundle state
   * is memory only; no new save key is written.
   */
  openCrateBundle(crateId: CrateId, count: CrateBundleCount, seed: number, hubToday?: string): LootOpenResult {
    return this.grantCrateOpen(crateId, count, seed, hubToday, true);
  }

  private grantCrateOpen(
    crateId: CrateId,
    count: LootOpenCount,
    seed: number,
    hubToday: string | undefined,
    settleBundleMilestones: boolean,
  ): LootOpenResult {
    if (!isCrateId(crateId)) return { ok: false, reason: 'insufficient' };
    const s = this.base();
    const snapshot: SaveState = JSON.parse(JSON.stringify(s)) as SaveState;
    const ownedBefore = s.owned.slice();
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
    const duplicates = result.results.reduce((sum, item) => sum + (item.duplicate ? 1 : 0), 0);
    s.sparks = result.balanceAfter;
    s.sparksAt = nextStamp(s.sparksAt);
    s.dupRefundTotal = Math.min(MAX_SAVE_BALANCE, s.dupRefundTotal + result.refund);
    s.dupCount = Math.min(MAX_SAVE_BALANCE, s.dupCount + duplicates);
    s.owned = result.ownedAfter.filter(isSkinId);
    // Wave 3: paid crate opens only (bundle counts add 3/10/25 at grant); free Daily Hub boxes never count.
    s.stats.cratesOpened = Math.min(1_000_000_000, s.stats.cratesOpened + count);
    // Wave 4: unique new skins claimed from this crate open drive the crate counters.
    applyCrateOwnedDelta(s, ownedBefore, s.owned);
    let completedCrates: string[] = [];
    let milestoneSparks = 0;
    let paidAfter: CrateId[] | null = null;
    if (settleBundleMilestones) {
      const before = new Set(ownedBefore);
      const beforeComplete = new Set(completedCrateIds(before));
      const paid = readCratePaid();
      for (const id of completedCrateIds(new Set(s.owned))) {
        if (beforeComplete.has(id) || paid.has(id)) continue;
        paid.add(id);
        completedCrates.push(id);
        milestoneSparks += CRATE_MILESTONE_SPARKS;
      }
      if (completedCrates.length > 0) {
        s.sparks = Math.min(MAX_SAVE_BALANCE, s.sparks + milestoneSparks);
        paidAfter = Array.from(paid);
      }
    }
    if (hubToday) markDailyActivity(s, 'crate', hubToday);
    // Clear the crate NEW pill in the same save write as the first paid open.
    s.newSeen = { ...(s.newSeen ?? {}), [crateId]: true };
    const award = this.applyAchievementRules(s, null, dateKey(), Date.now(), false);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s, { extraSparks: award.sparks });
    // A failed save write rolls back the whole open: no free skin and no refund.
    if (!this.lastWriteOk) {
      this.state = snapshot;
      return { ok: false, reason: 'save' };
    }
    if (paidAfter) writeCratePaid(paidAfter);
    return {
      ...result,
      balanceAfter: s.sparks,
      newly: award.newly,
      badgeSparks: award.sparks,
      ...(settleBundleMilestones ? { completedCrates, milestoneSparks } : {}),
    };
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
    const award = this.applyAchievementRules(s, null, dateKey(), Date.now(), false);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s, { extraSparks: award.sparks });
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
    return this.grantSkins([id]).changed;
  }

  /** Batch-grant owned skins and run one achievement check with a single save. */
  grantSkins(
    ids: readonly string[],
    campaign: CampaignState | null = null,
    today: string = dateKey(),
    now: number = Date.now(),
    checkAchievements = true,
  ): BadgeAwardResult {
    const s = this.base();
    let added = false;
    for (const id of ids) {
      if (!isSkinId(id) || s.owned.includes(id)) continue;
      s.owned.push(id);
      added = true;
    }
    if (!added) {
      this.state = s;
      return { newly: [], sparks: 0, changed: false };
    }
    s.owned = s.owned.filter(isSkinId);
    const award = checkAchievements
      ? this.applyAchievementRules(s, campaign, today, now, false)
      : { newly: [] as BadgeId[], sparks: 0, dirty: false };
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s, { extraSparks: award.sparks });
    return { newly: award.newly, sparks: award.sparks, changed: true };
  }

  /**
   * Claim one Daily Hub reward (read-merge-write, idempotent per id and UTC+8 date).
   * Two tabs, a double tap or a reload can never pay the same claim twice.
   */
  dailyClaim(
    id: DailyHubClaimId,
    today: string,
    seed: number,
    now: number = Date.now(),
    weekKeyOrCampaign?: string | CampaignState | null,
    campaignArg: CampaignState | null = null,
  ): DailyClaimStoreOutcome {
    const weekKey = typeof weekKeyOrCampaign === 'string' ? weekKeyOrCampaign : undefined;
    const campaign =
      typeof weekKeyOrCampaign === 'string' ? campaignArg : (weekKeyOrCampaign ?? null);
    const s = this.base();
    const sparksBefore = s.stats.sparksEarned;
    // Rollover runs at the start of every claim, before any claim check or payout.
    const key = weekKey && isHubDateKey(weekKey) ? weekKey : mondayWeekKeyAt(now);
    const rollover = rolloverDailyHub(s.dailyHub, today, key);
    const ownedBefore = s.owned.slice();
    const outcome = claimDailyHub(s, id, today, now, seed);
    if (!outcome.ok) {
      if (rollover.changed) {
        s.updatedAt = nextStamp(s.updatedAt);
        this.persist(s);
      } else {
        this.state = s;
      }
      return outcome;
    }
    if (DAILY_HUB_QUEST_IDS.includes(id)) {
      s.stats.dailyQuestsDone = Math.min(MAX_BADGE_COUNTER, (s.stats.dailyQuestsDone ?? 0) + 1);
    }
    // A free box is a real crate open; only its new unique skins update the crate counters.
    if (outcome.freeBox && outcome.freeBox.duplicate === false) {
      applyCrateOwnedDelta(s, ownedBefore, s.owned);
    }
    // Daily Hub rewards count as lifetime earned SPARKS; duplicate free-box refunds do not.
    if (id !== 'free_box' && outcome.sparks > 0) {
      s.stats.sparksEarned = Math.min(MAX_SAVE_BALANCE, s.stats.sparksEarned + outcome.sparks);
    }
    if (isDateKey(today) && s.stats.lastDailyClaimDay !== today) {
      s.stats.dailyDaysClaimed = Math.min(1_000_000_000, s.stats.dailyDaysClaimed + 1);
      s.stats.lastDailyClaimDay = today;
    }
    s.stats.streakBest = Math.max(s.stats.streakBest, s.dailyHub.streak);
    const award = this.applyAchievementRules(s, campaign, today, now, false);
    if (id === 'free_box' && outcome.freeBox?.duplicate) {
      s.dupRefundTotal = Math.min(MAX_SAVE_BALANCE, s.dupRefundTotal + outcome.freeBox.refund);
      s.dupCount = Math.min(MAX_SAVE_BALANCE, s.dupCount + 1);
    }
    s.sparksAt = nextStamp(s.sparksAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s, {
      statsSparksDelta: Math.max(0, s.stats.sparksEarned - sparksBefore),
      extraSparks: award.sparks,
    });
    return { ...outcome, newly: award.newly, badgeSparks: award.sparks };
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

  /** Add SPARKS from a crate milestone claim without counting as lifetime earned. */
  grantCrateMilestoneSparks(amountRaw: number): number {
    const amount = clampInt(amountRaw, 0, MAX_SAVE_BALANCE, 0);
    const s = this.base();
    if (amount <= 0) {
      this.state = s;
      return s.sparks;
    }
    s.sparks = Math.min(MAX_SAVE_BALANCE, s.sparks + amount);
    s.sparksAt = nextStamp(s.sparksAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s, { extraSparks: amount });
    return s.sparks;
  }

  /** Add shards (sparks) from a campaign clear, on top of the merged balance. */
  earnSparks(amountRaw: number): number {
    const amount = clampInt(amountRaw, 0, MAX_SAVE_BALANCE, 0);
    const s = this.base();
    if (amount <= 0) {
      this.state = s;
      return s.sparks;
    }
    const sparksBefore = s.stats.sparksEarned;
    s.sparks = Math.min(MAX_SAVE_BALANCE, s.sparks + amount);
    s.stats.sparksEarned = Math.min(MAX_SAVE_BALANCE, s.stats.sparksEarned + amount);
    s.sparksAt = nextStamp(s.sparksAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s, { statsSparksDelta: Math.max(0, s.stats.sparksEarned - sparksBefore) });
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

  /**
   * One finished run of any mode: bump the run count and day streak, then run one badge
   * check and persist stats, badges, badgePaid and SPARKS in a single save.
   */
  noteRun(
    today: string,
    campaignOrSeasonScore: CampaignState | number | null = null,
    now: number = Date.now(),
    options: CalmRunFlags & { score?: number; ticketRun?: boolean; durationSeconds?: number; durationMs?: number; seasonScore?: number; statsDay?: string } = {},
  ): BadgeAwardResult {
    const s = this.base();
    const sparksBefore = s.stats.sparksEarned;
    const date = isDateKey(today) ? today : dateKey(new Date(now));
    const campaign = typeof campaignOrSeasonScore === 'number' ? null : campaignOrSeasonScore;
    const seasonScore =
      typeof campaignOrSeasonScore === 'number' ? campaignOrSeasonScore : (options.seasonScore ?? 0);
    this.bumpRunStats(s, date);
    if (seasonScore > 0) this.addSeasonScore(s, seasonScore, now);
    if (options.ticketRun) s.stats.ticketRuns = Math.min(1_000_000_000, s.stats.ticketRuns + 1);
    if (options.score !== undefined && Number.isFinite(options.score)) {
      s.stats.bestScore = Math.max(s.stats.bestScore, clampInt(options.score, 0, MAX_SAVE_BALANCE, 0));
    }
    addInfiniteBestMs(s, options as RunProgressOptions);
    addCalmRun(s, options);
    const award = this.applyAchievementRules(s, campaign, date, now, false);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s, {
      finishedRun: true,
      day: this.localDay(options, now),
      statsSparksDelta: Math.max(0, s.stats.sparksEarned - sparksBefore),
      extraSparks: award.sparks,
      bestLevel: campaign ? highestClearedLevel(campaign) : 0,
    });
    return { newly: award.newly, sparks: award.sparks, changed: true };
  }

  /** One finished 1v1 match (Quick Match or Duel challenge): counts as a run and a match. */
  noteMatch(
    win: boolean,
    today: string,
    campaignOrSeasonScore: CampaignState | number | null = null,
    now: number = Date.now(),
    options: CalmRunFlags & {
      score?: number;
      ticketRun?: boolean;
      hubToday?: string;
      statsDay?: string;
      duel?: boolean;
      seasonScore?: number;
      /** Wave 4: true when a Quick Match round ended (default true for non-duel calls). */
      quickRound?: boolean;
    } = {},
  ): BadgeAwardResult {
    const s = this.base();
    const sparksBefore = s.stats.sparksEarned;
    const date = isDateKey(today) ? today : dateKey(new Date(now));
    const campaign = typeof campaignOrSeasonScore === 'number' ? null : campaignOrSeasonScore;
    const seasonScore =
      typeof campaignOrSeasonScore === 'number' ? campaignOrSeasonScore : (options.seasonScore ?? 0);
    this.bumpRunStats(s, date);
    s.stats.matches = Math.min(1_000_000_000, s.stats.matches + 1);
    if (win) s.stats.wins = Math.min(s.stats.matches, s.stats.wins + 1);
    if (seasonScore > 0) this.addSeasonScore(s, seasonScore, now);
    s.stats.quickWins = Math.max(s.stats.quickWins, s.stats.wins);
    // Wave 3: only duels that end normally with both players set duel=true.
    if (options.duel) s.stats.duelsFinished = Math.min(1_000_000_000, s.stats.duelsFinished + 1);
    // Wave 4: Quick Match rounds count when the round ends; Duel challenge runs do not.
    const isQuickRound = options.quickRound !== undefined ? options.quickRound === true : !options.duel;
    if (isQuickRound) s.stats.quickRoundsDone = Math.min(MAX_BADGE_COUNTER, (s.stats.quickRoundsDone ?? 0) + 1);
    addCalmRun(s, options);
    if (options.score !== undefined && Number.isFinite(options.score)) {
      s.stats.bestScore = Math.max(s.stats.bestScore, clampInt(options.score, 0, MAX_SAVE_BALANCE, 0));
    }
    if (options.ticketRun) s.stats.ticketRuns = Math.min(1_000_000_000, s.stats.ticketRuns + 1);
    if (options.hubToday) markDailyActivity(s, 'quick', options.hubToday);
    const award = this.applyAchievementRules(s, campaign, date, now, false);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s, {
      finishedRun: true,
      day: this.localDay(options, now),
      statsSparksDelta: Math.max(0, s.stats.sparksEarned - sparksBefore),
      extraSparks: award.sparks,
      bestLevel: campaign ? highestClearedLevel(campaign) : 0,
    });
    return { newly: award.newly, sparks: award.sparks, changed: true };
  }

  /** One bought-and-used revive: increments revivesUsed and checks badges once. */
  noteReviveUsed(
    campaign: CampaignState | null = null,
    today: string = dateKey(),
    now: number = Date.now(),
  ): BadgeAwardResult {
    const s = this.base();
    const date = isDateKey(today) ? today : dateKey(new Date(now));
    s.stats.revivesUsed = Math.min(1_000_000_000, s.stats.revivesUsed + 1);
    const award = this.applyAchievementRules(s, campaign, date, now, false);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s, { extraSparks: award.sparks });
    return { newly: award.newly, sparks: award.sparks, changed: true };
  }

  /** Best Infinite survival time in whole seconds; max only, and no save when it does not grow. */
  noteInfiniteTime(
    secondsRaw: number,
    campaign: CampaignState | null = null,
    today: string = dateKey(),
    now: number = Date.now(),
  ): BadgeAwardResult {
    const s = this.base();
    const seconds = clampInt(secondsRaw, 0, MAX_SAVE_BALANCE, 0);
    if (seconds <= s.stats.infiniteBestTime) {
      this.state = s;
      return { newly: [], sparks: 0, changed: false };
    }
    const date = isDateKey(today) ? today : dateKey(new Date(now));
    s.stats.infiniteBestTime = seconds;
    const award = this.applyAchievementRules(s, campaign, date, now, false);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s, { extraSparks: award.sparks });
    return { newly: award.newly, sparks: award.sparks, changed: true };
  }

  /** Wave-4: best Infinite run length at run end in milliseconds (max only). */
  noteInfiniteMs(
    msRaw: number,
    campaign: CampaignState | null = null,
    today: string = dateKey(),
    now: number = Date.now(),
  ): BadgeAwardResult {
    const s = this.base();
    const ms = clampInt(msRaw, 0, MAX_SAVE_BALANCE, 0);
    if (ms <= (s.stats.infBestMs ?? 0)) {
      this.state = s;
      return { newly: [], sparks: 0, changed: false };
    }
    const date = isDateKey(today) ? today : dateKey(new Date(now));
    s.stats.infBestMs = ms;
    const award = this.applyAchievementRules(s, campaign, date, now, false);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s, { extraSparks: award.sparks });
    return { newly: award.newly, sparks: award.sparks, changed: true };
  }

  /** Wave-4/5a: one finished saved run with Calm Mode on at run start. */
  noteCalmRun(
    campaign: CampaignState | null = null,
    today: string = dateKey(),
    now: number = Date.now(),
  ): BadgeAwardResult {
    const s = this.base();
    const date = isDateKey(today) ? today : dateKey(new Date(now));
    s.stats.calmRunsDone = Math.min(MAX_BADGE_COUNTER, (s.stats.calmRunsDone ?? 0) + 1);
    s.stats.calmRuns = Math.min(MAX_SAVE_BALANCE, (s.stats.calmRuns ?? 0) + 1);
    const award = this.applyAchievementRules(s, campaign, date, now, false);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s, { extraSparks: award.sparks });
    return { newly: award.newly, sparks: award.sparks, changed: true };
  }

  /** Wave-4: real boss defeat (boss 1..4). No debug path creates this call. */
  noteBossDefeated(
    bossRaw: number,
    campaign: CampaignState | null = null,
    today: string = dateKey(),
    now: number = Date.now(),
  ): BadgeAwardResult {
    const s = this.base();
    const date = isDateKey(today) ? today : dateKey(new Date(now));
    if (!markBossCleared(s, bossRaw)) {
      this.state = s;
      return { newly: [], sparks: 0, changed: false };
    }
    const award = this.applyAchievementRules(s, campaign, date, now, false);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s, { extraSparks: award.sparks });
    return { newly: award.newly, sparks: award.sparks, changed: true };
  }

  /** Wave-4: one duel power-up effect started (select / cancel never call this). */
  noteDuelPowerupUsed(
    campaign: CampaignState | null = null,
    today: string = dateKey(),
    now: number = Date.now(),
  ): BadgeAwardResult {
    const s = this.base();
    const date = isDateKey(today) ? today : dateKey(new Date(now));
    s.stats.duelPowerupsUsed = Math.min(MAX_BADGE_COUNTER, (s.stats.duelPowerupsUsed ?? 0) + 1);
    const award = this.applyAchievementRules(s, campaign, date, now, false);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s, { extraSparks: award.sparks });
    return { newly: award.newly, sparks: award.sparks, changed: true };
  }

  /** Alias for the duel power-up hook name used by callers. */
  noteDuelPowerup(...args: Parameters<SaveStore['noteDuelPowerupUsed']>): BadgeAwardResult {
    return this.noteDuelPowerupUsed(...args);
  }

  /** One run-ticket run that reached its result screen. */
  noteTicketRun(
    campaign: CampaignState | null = null,
    today: string = dateKey(),
    now: number = Date.now(),
  ): BadgeAwardResult {
    const s = this.base();
    const date = isDateKey(today) ? today : dateKey(new Date(now));
    s.stats.ticketRuns = Math.min(1_000_000_000, s.stats.ticketRuns + 1);
    const award = this.applyAchievementRules(s, campaign, date, now, false);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s, { extraSparks: award.sparks });
    return { newly: award.newly, sparks: award.sparks, changed: true };
  }

  /** Campaign clear: one save for daily mark, rewards, run stats, best score and badges. */
  completeCampaignClear(
    campaign: CampaignState | null,
    options: {
      shards?: number;
      dailyShards?: number;
      score?: number;
      flawless?: boolean;
      hubToday?: string;
      countRun?: boolean;
      grantSkinIds?: readonly string[];
      ticketRun?: boolean;
      /** Wave 3: the run had a verified ticket at any point (survives a revive). */
      ticketVerified?: boolean;
      /** Wave 3: cleared level number, for the verified ticket level record. */
      level?: number;
      /** Wave 4: real boss number defeated by this clear (1..4), when the level names one. */
      boss?: number;
      bossId?: number;
      dodges?: number;
      maxCombo?: number;
      today?: string;
      now?: number;
      statsDay?: string;
    } & CalmRunFlags = {},
  ): BadgeAwardResult {
    const now = options.now ?? Date.now();
    const date = isDateKey(options.today) ? options.today : dateKey(new Date(now));
    const s = this.base();
    const sparksBefore = s.stats.sparksEarned;
    const paid = clampInt((options.shards ?? 0) + (options.dailyShards ?? 0), 0, MAX_SAVE_BALANCE, 0);
    if (paid > 0) {
      s.sparks = Math.min(MAX_SAVE_BALANCE, s.sparks + paid);
      s.stats.sparksEarned = Math.min(MAX_SAVE_BALANCE, s.stats.sparksEarned + paid);
      s.sparksAt = nextStamp(s.sparksAt);
    }
    if (options.hubToday) markDailyActivity(s, 'level', options.hubToday);
    if (options.countRun !== false) {
      this.bumpRunStats(s, date);
      addCalmRun(s, options);
    }
    if (options.ticketRun) s.stats.ticketRuns = Math.min(1_000_000_000, s.stats.ticketRuns + 1);
    if (options.score !== undefined && Number.isFinite(options.score)) {
      s.stats.bestScore = Math.max(s.stats.bestScore, clampInt(options.score, 0, MAX_SAVE_BALANCE, 0));
    }
    if (options.flawless) s.stats.flawlessClears = Math.min(1_000_000_000, s.stats.flawlessClears + 1);
    this.addRunProgress(s, options);
    let clearedLevel = 0;
    if (options.level !== undefined && Number.isFinite(options.level)) {
      clearedLevel = clampInt(options.level, 0, 100, 0);
    }
    if ((options.ticketRun || options.ticketVerified) && clearedLevel > 0) {
      if (clearedLevel > s.stats.ticketBestLevel) s.stats.ticketBestLevel = clearedLevel;
    }
    // Wave 4: highest campaign level cleared, from the real clear event / cleared campaign.
    const bestCleared = Math.max(clearedLevel, highestClearedLevel(campaign));
    if (bestCleared > (s.stats.levelBestCleared ?? 0)) s.stats.levelBestCleared = bestCleared;
    // Wave 4: a real boss clear sets its bool flag (boss 01..04).
    const explicitBoss = options.boss ?? options.bossId;
    if (explicitBoss !== undefined && Number.isFinite(explicitBoss)) {
      markBossCleared(s, explicitBoss);
    } else if (clearedLevel > 0) {
      markBossCleared(s, bossOrdinalForLevel(clearedLevel));
    }
    if (options.grantSkinIds) {
      for (const id of options.grantSkinIds) {
        if (isSkinId(id) && !s.owned.includes(id)) s.owned.push(id);
      }
      s.owned = s.owned.filter(isSkinId);
    }
    const award = this.applyAchievementRules(s, campaign, date, now, false);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s, {
      finishedRun: options.countRun !== false,
      day: this.localDay(options, now),
      statsSparksDelta: Math.max(0, s.stats.sparksEarned - sparksBefore),
      extraSparks: award.sparks,
      bestLevel: Math.max(options.level ?? 0, highestClearedLevel(campaign)),
    });
    return { newly: award.newly, sparks: award.sparks, changed: true };
  }

  /** Campaign fail: one save for fail stats, daily shards and badges. */
  completeCampaignFail(
    campaign: CampaignState | null,
    options: {
      dailyShards?: number;
      score?: number;
      countRun?: boolean;
      ticketRun?: boolean;
      dodges?: number;
      maxCombo?: number;
      today?: string;
      now?: number;
      statsDay?: string;
    } & CalmRunFlags = {},
  ): BadgeAwardResult {
    const now = options.now ?? Date.now();
    const date = isDateKey(options.today) ? options.today : dateKey(new Date(now));
    const s = this.base();
    const sparksBefore = s.stats.sparksEarned;
    const daily = clampInt(options.dailyShards ?? 0, 0, MAX_SAVE_BALANCE, 0);
    if (daily > 0) {
      s.sparks = Math.min(MAX_SAVE_BALANCE, s.sparks + daily);
      s.stats.sparksEarned = Math.min(MAX_SAVE_BALANCE, s.stats.sparksEarned + daily);
      s.sparksAt = nextStamp(s.sparksAt);
    }
    if (options.countRun !== false) {
      this.bumpRunStats(s, date);
      addCalmRun(s, options);
    }
    if (options.ticketRun) s.stats.ticketRuns = Math.min(1_000_000_000, s.stats.ticketRuns + 1);
    if (options.score !== undefined && Number.isFinite(options.score)) {
      s.stats.bestScore = Math.max(s.stats.bestScore, clampInt(options.score, 0, MAX_SAVE_BALANCE, 0));
    }
    this.addRunProgress(s, options);
    const award = this.applyAchievementRules(s, campaign, date, now, false);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s, {
      finishedRun: options.countRun !== false,
      day: this.localDay(options, now),
      statsSparksDelta: Math.max(0, s.stats.sparksEarned - sparksBefore),
      extraSparks: award.sparks,
      bestLevel: highestClearedLevel(campaign),
    });
    return { newly: award.newly, sparks: award.sparks, changed: true };
  }

  /**
   * Wave-3 hooks for features that live on their own branch: the caller passes only real
   * play values (season points from real runs, server weekly rank from verified runs).
   * Both are max-only (weekly rank keeps the lowest number) and never pay twice.
   */
  noteSeasonPoints(
    pointsRaw: number,
    campaign: CampaignState | null = null,
    today: string = dateKey(),
    now: number = Date.now(),
  ): BadgeAwardResult {
    const s = this.base();
    const points = clampInt(pointsRaw, 0, MAX_SAVE_BALANCE, 0);
    if (points <= s.stats.seasonBestPoints) {
      this.state = s;
      return { newly: [], sparks: 0, changed: false };
    }
    const date = isDateKey(today) ? today : dateKey(new Date(now));
    s.stats.seasonBestPoints = points;
    s.stats.seasonTierCount = SEASON_TRACK_TIER_COUNT;
    s.stats.seasonBestTier = Math.max(s.stats.seasonBestTier ?? 0, seasonTierForPoints(points));
    const award = this.applyAchievementRules(s, campaign, date, now, false);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s, { extraSparks: award.sparks });
    return { newly: award.newly, sparks: award.sparks, changed: true };
  }

  noteWeeklyRank(
    rankRaw: number,
    campaign: CampaignState | null = null,
    today: string = dateKey(),
    now: number = Date.now(),
    options: { settled?: boolean; pending?: boolean; open?: boolean } = {},
  ): BadgeAwardResult {
    const s = this.base();
    const rank = clampInt(rankRaw, 0, MAX_SAVE_BALANCE, 0);
    const settled = options.settled !== false && options.pending !== true && options.open !== true;
    // Open, pending or missing ranks never count or change the best rank.
    if (!settled || rank < 1) {
      this.state = s;
      return { newly: [], sparks: 0, changed: false };
    }
    const improves = s.stats.weeklyBestRank === 0 || rank < s.stats.weeklyBestRank;
    const top10Delta = rank <= 10 ? 1 : 0;
    const top1Delta = rank === 1 ? 1 : 0;
    if (!improves && top10Delta === 0) {
      this.state = s;
      return { newly: [], sparks: 0, changed: false };
    }
    const date = isDateKey(today) ? today : dateKey(new Date(now));
    if (improves) s.stats.weeklyBestRank = rank;
    if (top10Delta > 0) s.stats.weeklyTop10Count = Math.min(MAX_BADGE_COUNTER, (s.stats.weeklyTop10Count ?? 0) + top10Delta);
    if (top1Delta > 0) s.stats.weeklyTop1Count = Math.min(MAX_BADGE_COUNTER, (s.stats.weeklyTop1Count ?? 0) + top1Delta);
    const award = this.applyAchievementRules(s, campaign, date, now, false);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s, { extraSparks: award.sparks });
    return { newly: award.newly, sparks: award.sparks, changed: true };
  }

  /** Wave-4 alias: count only a settled weekly board result (rank from the live board). */
  noteWeeklySettled(
    rankRaw: number,
    campaign: CampaignState | null = null,
    today: string = dateKey(),
    now: number = Date.now(),
  ): BadgeAwardResult {
    return this.noteWeeklyRank(rankRaw, campaign, today, now, { settled: true });
  }

  /** Wave 3: add hazards dodged (delta) and keep the best combo of the run. */
  private addRunProgress(s: SaveState, options: { dodges?: number; maxCombo?: number }): boolean {
    let changed = false;
    const dodges = clampInt(options.dodges ?? 0, 0, MAX_SAVE_BALANCE, 0);
    if (dodges > 0) {
      s.stats.hazardsDodged = Math.min(MAX_SAVE_BALANCE, s.stats.hazardsDodged + dodges);
      changed = true;
    }
    const combo = clampInt(options.maxCombo ?? 0, 0, 1_000_000, 0);
    if (combo > s.stats.bestCombo) {
      s.stats.bestCombo = combo;
      changed = true;
    }
    return changed;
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
   * Fixed-order achievement engine. Existing earned badges are treated as paid with no
   * SPARKS. A badge pays only when its rule is true, it is not earned and badgePaid is not
   * set; badge, badgePaid and reward SPARKS are all applied to the same save object.
   */
  private applyAchievementRules(
    s: SaveState,
    campaign: CampaignState | null,
    today: string,
    now: number,
    provableOnly: boolean,
    wave3Only = false,
    wave4Only = false,
  ): { newly: BadgeId[]; sparks: number; dirty: boolean } {
    if (!s.badgePaid) s.badgePaid = {};
    if (!s.achPaid) s.achPaid = emptyAchPaid();
    let dirty = false;
    for (const id of WAVE4_BADGE_IDS) {
      if (typeof s.achPaid[id] !== 'boolean') {
        s.achPaid[id] = false;
        dirty = true;
      }
    }
    for (const record of s.badges) {
      if (!s.badgePaid[record.id]) {
        s.badgePaid[record.id] = true;
        dirty = true;
      }
      if ((isWave4BadgeId(record.id) || isWave5BadgeId(record.id)) && s.achPaid[record.id] !== true) {
        s.achPaid[record.id] = true;
        dirty = true;
      }
    }
    const have = new Set<string>(s.badges.map((b) => b.id));
    const safeNow = Number.isFinite(now) && now > 0 ? Math.trunc(now) : Date.now();
    const date = isDateKey(today) ? today : dateKey(new Date(safeNow));
    const newly: BadgeId[] = [];
    let sparks = 0;
    for (const def of BADGES) {
      if (def.claimTap) continue;
      const isW4 = isWave4BadgeId(def.id);
      if (wave3Only) {
        if (!WAVE3_BADGE_IDS.includes(def.id)) continue;
      } else if (wave4Only) {
        if (!isW4) continue;
      } else if (provableOnly && (!def.id.startsWith('ach_') || !BACKFILL_GROUPS.includes(def.group))) continue;
      if (have.has(def.id)) continue;
      if (isW4 ? s.achPaid[def.id] === true : Boolean(s.badgePaid[def.id])) continue;
      if (!badgeRuleMet(def.id, s, campaign)) continue;
      s.badges.push({ id: def.id, at: safeNow, date });
      s.badgePaid[def.id] = true;
      if (isW4) s.achPaid[def.id] = true;
      have.add(def.id);
      newly.push(def.id);
      sparks += def.reward ?? 0;
      dirty = true;
    }
    if (newly.length > 0) s.badges = sortBadges(s.badges);
    if (sparks > 0) {
      s.sparks = Math.min(MAX_SAVE_BALANCE, s.sparks + sparks);
      s.sparksAt = nextStamp(s.sparksAt);
    }
    return { newly, sparks, dirty };
  }

  /**
   * Check every badge in fixed order and pay the ones whose rule became true. One save
   * writes badges, badgePaid and SPARKS together. No rule met means no write.
   */
  checkAchievements(
    campaign: CampaignState | null = null,
    today: string = dateKey(),
    now: number = Date.now(),
  ): BadgeAwardResult {
    const s = this.base();
    const date = isDateKey(today) ? today : dateKey(new Date(now));
    const award = this.applyAchievementRules(s, campaign, date, now, false);
    if (!award.dirty) {
      this.state = s;
      return { newly: [], sparks: 0, changed: false };
    }
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s, { extraSparks: award.sparks });
    return { newly: award.newly, sparks: award.sparks, changed: true };
  }

  /**
   * Badge load hook: one-time old-save badge backfill plus the one-time wave-2 backfill from
   * provable data (owned skins, cleared levels, star sum, bestScore) only. Other wave-2
   * stats start at 0. Rewards are guarded by badgePaid in the same save.
   */
  syncBadges(
    campaign: CampaignState | null,
    today: string,
    now: number = Date.now(),
  ): { newly: BadgeId[]; sparks?: number; changed: boolean; backfill?: { count: number; sparks: number } } {
    const s = this.base();
    const date = isDateKey(today) ? today : dateKey(new Date(now));
    // A successful DEV code sets a guard key: later loads never backfill badges from
    // cheated data, and DEV codes themselves never call checkAchievements or pay SPARKS.
    let devGuarded = false;
    try {
      devGuarded = window.localStorage.getItem('neonDodge.devGuard') === '1';
    } catch {
      devGuarded = false;
    }
    if (devGuarded) {
      s.badgeMigration = 1;
      s.badgeAchBackfill = 1;
      s.badgeWave3Backfill = 1;
      s.badgeWave4Backfill = 1;
      this.state = s;
      return { newly: [], changed: false };
    }
    const newly: BadgeId[] = [];
    let sparks = 0;
    let changed = false;
    let wave4BackfillSummary: { count: number; sparks: number } | null = null;
    if (s.badgeMigration < 1) {
      const oldNew = backfillBadges(s, campaign, date, now);
      s.badgeMigration = 1;
      newly.push(...oldNew);
      changed = true;
    }
    // Wave-2 backfill: once on the first load after the update, only from provable
    // data (owned skins, cleared levels, star sum, bestScore). Other stats stay at 0.
    if ((s.badgeAchBackfill ?? 0) < 1) {
      const allAch = BADGES.filter((def) => def.id.startsWith('ach_')).every((def) =>
        s.badges.some((record) => record.id === def.id),
      );
      if (!allAch) {
        const prov = this.applyAchievementRules(s, campaign, date, now, true);
        newly.push(...prov.newly);
        sparks += prov.sparks;
      }
      s.badgeAchBackfill = 1;
      changed = true;
    }
    // Wave-3 backfill: once on the first load after the update, from stored counters only.
    // New counters are 0 / missing in old saves and never pay; owned, campaign stars,
    // streakBest, revivesUsed, infiniteBestTime and stored Daily Hub claims can prove
    // the counters that already existed in the save.
    if ((s.badgeWave3Backfill ?? 0) < 1) {
      const prov3 = this.applyAchievementRules(s, campaign, date, now, false, true);
      newly.push(...prov3.newly);
      sparks += prov3.sparks;
      s.badgeWave3Backfill = 1;
      changed = true;
    }
    // Wave-4 backfill: once on the first load after the update, from stored counters only
    // (never rebuilt from play history, owned skins or campaign data). Each met badge pays
    // once via achPaid; one summary toast is returned when any badge paid.
    if ((s.badgeWave4Backfill ?? 0) < 1) {
      const prov4 = this.applyAchievementRules(s, campaign, date, now, false, false, true);
      newly.push(...prov4.newly);
      sparks += prov4.sparks;
      if (prov4.newly.length > 0) {
        wave4BackfillSummary = { count: prov4.newly.length, sparks: prov4.sparks };
      }
      s.badgeWave4Backfill = 1;
      changed = true;
    }
    // Later loads never auto-award from stored data; only real events or checkAchievements() do.
    if (!changed) {
      this.state = s;
      return { newly: [], changed: false };
    }
    if (!s.badgePaid) s.badgePaid = {};
    if (!s.achPaid) s.achPaid = emptyAchPaid();
    for (const record of s.badges) {
      s.badgePaid[record.id] = true;
      if (isWave4BadgeId(record.id) || isWave5BadgeId(record.id)) s.achPaid[record.id] = true;
    }
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s, { extraSparks: sparks });
    if (sparks > 0) {
      return wave4BackfillSummary
        ? { newly, sparks, changed: true, backfill: wave4BackfillSummary }
        : { newly, sparks, changed: true };
    }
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
    const value = clampInt(percentRaw, 0, 100, VOLUME_DEFAULT);
    s.volume = value;
    s.volumeAt = nextStamp(s.volumeAt);
    s.volSfx = value;
    s.volSfxAt = nextStamp(s.volSfxAt);
    s.volMusic = value;
    s.volMusicAt = nextStamp(s.volMusicAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
  }

  /** Save the Sound effects slider (0..100) at once; Mute keeps this value. */
  setVolSfx(percentRaw: number): void {
    const s = this.base();
    const value = clampInt(percentRaw, 0, 100, VOLUME_DEFAULT);
    s.volSfx = value;
    s.volSfxAt = nextStamp(s.volSfxAt);
    s.volume = value;
    s.volumeAt = nextStamp(s.volumeAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
  }

  /** Save the Music slider (0..100) at once; Mute keeps this value. */
  setVolMusic(percentRaw: number): void {
    const s = this.base();
    const value = clampInt(percentRaw, 0, 100, VOLUME_DEFAULT);
    s.volMusic = value;
    s.volMusicAt = nextStamp(s.volMusicAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
  }

  /** Mute audio output without changing either slider value. */
  setMuted(on: boolean): void {
    const s = this.base();
    s.muted = Boolean(on);
    s.mutedAt = nextStamp(s.mutedAt);
    s.mute = s.muted;
    s.muteAt = nextStamp(s.muteAt);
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

  /** Settings page language. Unknown values keep the current language. */
  setLang(lang: SettingsLang): void {
    if (!(SETTINGS_LANGS as readonly string[]).includes(lang)) return;
    const s = this.base();
    s.lang = lang;
    s.langAt = nextStamp(s.langAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
  }

  setMute(on: boolean): void {
    const s = this.base();
    s.muted = Boolean(on);
    s.mutedAt = nextStamp(s.mutedAt);
    s.mute = s.muted;
    s.muteAt = nextStamp(s.muteAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
  }

  /** Display text size. Unknown values become Medium ("m"). A write failure keeps the old value. */
  setTextSize(value: TextSize): void {
    const next = normalizeTextSize(value);
    if (!writeStoredTextSize(next)) {
      this.state = this.base();
      return;
    }
    const s = this.base();
    s.textSize = next;
    s.textSizeAt = nextStamp(s.textSizeAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
  }

  /** Higher contrast switch. A write failure keeps the old value. */
  setContrast(on: boolean): void {
    const next = Boolean(on);
    if (!writeStoredContrast(next)) {
      this.state = this.base();
      return;
    }
    const s = this.base();
    s.contrast = next;
    s.contrastAt = nextStamp(s.contrastAt);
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

  setCalmSofter(on: boolean): void {
    const s = this.base();
    s.calmSofter = Boolean(on);
    s.calmSofterAt = nextStamp(s.calmSofterAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
  }

  setCalmNoBg(on: boolean): void {
    const s = this.base();
    s.calmNoBg = Boolean(on);
    s.calmNoBgAt = nextStamp(s.calmNoBgAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
  }

  setCalmSteady(on: boolean): void {
    const s = this.base();
    s.calmSteady = Boolean(on);
    s.calmSteadyAt = nextStamp(s.calmSteadyAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s);
  }

  /** PASS H one-thumb layout switch. Saves at once and mirrors nd.set.oneThumb. */
  setOneThumb(on: boolean): void {
    const s = this.base();
    s.oneThumb = Boolean(on);
    s.oneThumbAt = nextStamp(s.oneThumbAt);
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

  /**
   * Wave 5a claim tap: pay one badge once through the achPaid guard. Locked badges pay 0.
   * No load, run or sync path calls this; only an explicit claim action pays.
   */
  claimBadge(
    id: string,
    campaign: CampaignState | null = null,
    today: string = dateKey(),
    now: number = Date.now(),
  ): BadgeClaimResult {
    const def = getBadge(id);
    const s = this.base();
    const blocked = (reason: BadgeClaimResult['reason']): BadgeClaimResult => {
      this.state = s;
      return { ok: false, id, paid: 0, sparks: 0, reward: 0, changed: false, reason };
    };
    if (!def || !isWave5BadgeId(id)) return blocked('unknown');
    const alreadyPaid = s.achPaid?.[id] === true || s.badges.some((record) => record.id === id);
    if (alreadyPaid) {
      if (s.achPaid?.[id] !== true) s.achPaid = { ...(s.achPaid ?? emptyAchPaid()), [id]: true };
      return blocked('paid');
    }
    if (!badgeRuleMet(def.id, s, campaign)) return blocked('locked');
    const reward = Math.max(0, Math.trunc(def.reward ?? 0));
    const safeNow = Number.isFinite(now) && now > 0 ? Math.trunc(now) : Date.now();
    const date = isDateKey(today) ? today : dateKey(new Date(safeNow));
    s.badges.push({ id: def.id, at: safeNow, date });
    s.badges = sortBadges(s.badges);
    s.achPaid = { ...emptyAchPaid(), ...(s.achPaid ?? {}), [id]: true };
    s.sparks = Math.min(MAX_SAVE_BALANCE, s.sparks + reward);
    if (reward > 0) s.sparksAt = nextStamp(s.sparksAt);
    s.updatedAt = nextStamp(s.updatedAt);
    this.persist(s, { extraSparks: reward });
    return { ok: true, id, paid: reward, sparks: reward, reward, changed: true, reason: 'claimed' };
  }

  /** Alias for callers that name the claim by its wave. */
  claimWave5Badge(
    id: string,
    campaign: CampaignState | null = null,
    today: string = dateKey(),
    now: number = Date.now(),
  ): BadgeClaimResult {
    return this.claimBadge(id, campaign, today, now);
  }

  private bumpStat(counter: 'calmRuns' | 'weeklyPosts' | 'seasonClaims' | 'guideDone', amount = 1): SaveState {
    const s = this.base();
    const add = Math.max(0, Math.trunc(Number.isFinite(amount) ? amount : 0));
    const next = Math.min(MAX_SAVE_BALANCE, Math.max(0, Math.trunc(s.stats[counter] ?? 0)) + add);
    const value = counter === 'guideDone' ? Math.min(1, next) : next;
    if (value === s.stats[counter]) {
      this.state = s;
      return s;
    }
    s.stats[counter] = value;
    s.updatedAt = nextStamp(s.updatedAt);
    return this.persist(s);
  }

  /** Wave 5a: count one score posted to the weekly board (never auto-pays a badge). */
  noteWeeklyPost(): SaveState {
    return this.bumpStat('weeklyPosts', 1);
  }

  /** Wave 5a: count one season reward claim (never auto-pays a badge). */
  noteSeasonClaim(): SaveState {
    return this.bumpStat('seasonClaims', 1);
  }

  /** Wave 5a: mark the first-run guide done (also run by setOnboarded). */
  noteGuideDone(): SaveState {
    return this.bumpStat('guideDone', 1);
  }

  /** Wave 5a: record the highest level reached in level select (max only). */
  noteLevelSelectReach(levelRaw: number): SaveState {
    const s = this.base();
    const level = Number.isFinite(levelRaw) ? Math.max(0, Math.min(MAX_SAVE_BALANCE, Math.trunc(levelRaw))) : 0;
    if (level <= (s.stats.levelSelectReach ?? 0)) {
      this.state = s;
      return s;
    }
    s.stats.levelSelectReach = level;
    s.updatedAt = nextStamp(s.updatedAt);
    return this.persist(s);
  }

  /** Mark the first-run onboarding as complete (also called when skipped). One-way. */
  setOnboarded(): SaveState {
    const s = this.base();
    const needGuide = (s.stats.guideDone ?? 0) < 1;
    if (s.onboarded && s.onboardedAt > 0 && !needGuide) {
      this.state = s;
      return s;
    }
    if (!s.onboarded || s.onboardedAt <= 0) {
      s.onboarded = true;
      s.onboardedAt = nextStamp(s.onboardedAt);
    }
    if (needGuide) s.stats.guideDone = 1;
    s.updatedAt = nextStamp(s.updatedAt);
    return this.persist(s);
  }

  /** Count one browser-tab launch in the save. Standalone launches never call this. */
  noteTabSession(): number {
    const s = this.base();
    const next = Math.min(MAX_SAVE_BALANCE, Math.max(0, Math.trunc(s.tabSessions ?? 0)) + 1);
    s.tabSessions = next;
    s.updatedAt = nextStamp(s.updatedAt);
    const out = this.persist(s);
    return out.tabSessions ?? next;
  }

  /** Mind the one-time browser-tab week-save notice as shown. One-way. */
  markTabSaveNoticeSeen(): SaveState {
    const s = this.base();
    if (s.tabSaveNoticeSeen) {
      this.state = s;
      return s;
    }
    s.tabSaveNoticeSeen = true;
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
    // An explicit reset never replaces a save from a newer version: keep it for the update.
    if (this.newerSaveVersion !== null) return this.state;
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
      volSfx: cur.volSfx,
      volSfxAt: cur.volSfxAt,
      volMusic: cur.volMusic,
      volMusicAt: cur.volMusicAt,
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
      lang: cur.lang,
      langAt: cur.langAt,
      mute: cur.mute,
      muteAt: cur.muteAt,
      muted: cur.muted,
      mutedAt: cur.mutedAt,
      textSize: cur.textSize,
      textSizeAt: cur.textSizeAt,
      contrast: cur.contrast,
      contrastAt: cur.contrastAt,
      calmPlay: cur.calmPlay,
      calmPlayAt: cur.calmPlayAt,
      calmSofter: cur.calmSofter,
      calmSofterAt: cur.calmSofterAt,
      calmNoBg: cur.calmNoBg,
      calmNoBgAt: cur.calmNoBgAt,
      calmSteady: cur.calmSteady,
      calmSteadyAt: cur.calmSteadyAt,
      softerFx: cur.softerFx,
      softerFxAt: cur.softerFxAt,
      stillBg: cur.stillBg,
      stillBgAt: cur.stillBgAt,
      steadyField: cur.steadyField,
      steadyFieldAt: cur.steadyFieldAt,
      oneThumb: cur.oneThumb,
      oneThumbAt: cur.oneThumbAt,
      // Resetting progress never brings the first-run onboarding back.
      onboarded: true,
      onboardedAt: nextStamp(cur.onboardedAt),
      tabSessions: cur.tabSessions,
      tabSaveNoticeSeen: cur.tabSaveNoticeSeen,
      best: 0,
      updatedAt: nextStamp(cur.updatedAt),
    };
    if (full) {
      // Full reset clears SPARKS, badges, badgePaid and stats together, never a partial reset.
      s.sparks = 0;
      s.sparksAt = nextStamp(cur.sparksAt);
      s.owned = def.owned.slice();
      s.skin = def.skin;
      s.skinAt = nextStamp(cur.skinAt);
      s.theme = def.theme;
      s.themeAt = nextStamp(cur.themeAt);
    } else {
      // KEEP reset keeps SPARKS, owned skins, badges AND the append-only badgePaid guard.
      s.sparks = cur.sparks;
      s.sparksAt = cur.sparksAt;
      s.badges = cur.badges.map((record) => ({ ...record }));
      s.badgePaid = { ...cur.badgePaid };
      s.achPaid = sanitizeAchPaid(cur.achPaid);
      s.badgeMigration = 1;
      s.badgeAchBackfill = 1;
      // A partial reset keeps cleared NEW flags; only the full reset clears them.
      s.newSeen = { ...(cur.newSeen ?? {}) };
      s.badgeWave3Backfill = 1;
      s.badgeWave4Backfill = 1;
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
