/**
 * Campaign save (`neonDodge.campaign`), in its own key and with the same
 * read-merge-write rules as the main save:
 *   1. read the campaign save from storage,
 *   2. merge it with the in-memory copy (highest stars and best per level,
 *      cleared stays cleared, union of unlocked rewards and daily dates),
 *   3. apply the operation (record a clear) on top of the merged values,
 *   4. write the result back.
 * Two open tabs can never wipe each other's levels, stars or rewards.
 */

import { ACHIEVEMENT_IDS, getAchievement, isAchievementId, type AchievementId } from './achievements';
import { STORAGE_KEYS } from './config';
import { LEVEL_REWARDS, MAX_LEVEL, CAMPAIGN_SCORING, themeRewardKey } from './levels';
import type { StorageIssue } from './save';

export const CAMPAIGN_VERSION = 1;
export const CAMPAIGN_DAILY_KEEP = 14;
export const MAX_CAMPAIGN_SCORE = 1_000_000_000;

export interface LevelProgress {
  cleared: boolean;
  /** Best stars earned: 1..3. */
  stars: number;
  /** Best score for the level. */
  best: number;
}

export interface AchievementRecord {
  /** Unlock time (ms since epoch). */
  at: number;
  /** Local YYYY-MM-DD date of the unlock. */
  date: string;
  /** Per-write claim token so two tabs can verify which write won before paying sparks. */
  claim?: string;
}

export interface CampaignState {
  version: number;
  /** Keyed by level number as a string ("1".."30"). */
  levels: Record<string, LevelProgress>;
  /** Level-only rewards already granted: "theme:neonvoid", "skin:volt", ... */
  unlockedCosmetics: string[];
  /** Unlocked achievements keyed by id, with the unlock time and date. */
  achievements: Record<string, AchievementRecord>;
  /** Dates (YYYY-MM-DD) that already paid the daily +25 campaign bonus. */
  daily: string[];
  /** True after L60 is cleared in this version; old saves stay intact with L61-100 locked. */
  lateUnlocked?: boolean;
}

export interface CampaignSummary {
  cleared: number;
  stars: number;
  /** 0..100 whole percent of total stars (stars / 90). */
  percent: number;
}

export interface ClearOutcome {
  level: number;
  score: number;
  stars: number;
  firstClear: boolean;
  previousStars: number;
  previousBest: number;
  newBest: boolean;
  newStars: number;
  /** Sparks earned by this clear: +20 first clear, +10 per new star, 0 replay. */
  shards: number;
  dailyShards: number;
  /** Level-only reward granted by this clear, or null. */
  reward: { kind: 'theme'; id: string; label: string } | null;
  rewardNew: boolean;
}

export interface FailOutcome {
  level: number;
  score: number;
  best: number;
  previousBest: number;
  newBest: boolean;
  /** Daily +25 paid on this fail, or 0 when already paid today or score below 5,000. */
  dailyShards: number;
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

/** True when a parsed value has the shape of a campaign object. */
function looksLikeCampaign(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const r = value as Record<string, unknown>;
  return 'levels' in r || 'unlockedCosmetics' in r || 'achievements' in r || 'daily' in r;
}

type CampaignRawKind = 'none' | 'ok' | 'bad' | 'newer';

interface CampaignRawInfo {
  kind: CampaignRawKind;
  version: number | null;
  state: CampaignState | null;
}

/** Classify stored campaign text before any value is used. Never throws. */
function inspectCampaignRaw(raw: string | null): CampaignRawInfo {
  if (raw === null || raw === '') return { kind: 'none', version: null, state: null };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { kind: 'bad', version: null, state: null };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { kind: 'bad', version: null, state: null };
  }
  const r = parsed as Record<string, unknown>;
  let version: number | null = null;
  if (r.version !== undefined && r.version !== null) {
    const v = r.version;
    if (typeof v !== 'number' || !Number.isFinite(v) || !Number.isInteger(v) || v < 1) {
      return { kind: 'bad', version: null, state: null };
    }
    version = v;
  }
  if (version !== null && version > CAMPAIGN_VERSION) {
    return { kind: 'newer', version, state: null };
  }
  if (!looksLikeCampaign(parsed)) return { kind: 'bad', version, state: null };
  return { kind: 'ok', version, state: sanitizeCampaign(parsed) };
}

function toInt(value: unknown, fallback = 0): number {
  const n =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.trunc(n);
}

function clampInt(value: unknown, min: number, max: number, fallback = 0): number {
  return Math.max(min, Math.min(max, toInt(value, fallback)));
}

export function emptyCampaign(): CampaignState {
  return { version: CAMPAIGN_VERSION, levels: {}, unlockedCosmetics: [], achievements: {}, daily: [] };
}

export function sanitizeLevelProgress(raw: unknown): LevelProgress | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const cleared = r.cleared === true;
  const stars = clampInt(r.stars, 0, 3, 0);
  const best = clampInt(r.best, 0, MAX_CAMPAIGN_SCORE, 0);
  if (!cleared && stars === 0 && best === 0) return null;
  return { cleared, stars, best };
}

export function sanitizeCampaign(raw: unknown): CampaignState {
  const base = emptyCampaign();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Record<string, unknown>;

  if (r.levels && typeof r.levels === 'object' && !Array.isArray(r.levels)) {
    for (const [key, value] of Object.entries(r.levels as Record<string, unknown>)) {
      const id = Number(key);
      if (!Number.isInteger(id) || id < 1 || id > MAX_LEVEL) continue;
      const prog = sanitizeLevelProgress(value);
      if (prog) {
        base.levels[String(id)] = prog;
        if (id > 60) base.lateUnlocked = true;
      }
    }
  }
  if (r.lateUnlocked === true) base.lateUnlocked = true;

  if (Array.isArray(r.unlockedCosmetics)) {
    for (const item of r.unlockedCosmetics) {
      if (typeof item === 'string' && item.length > 0 && item.length <= 48 && !base.unlockedCosmetics.includes(item)) {
        base.unlockedCosmetics.push(item);
      }
    }
  }

  if (r.achievements && typeof r.achievements === 'object' && !Array.isArray(r.achievements)) {
    for (const [id, value] of Object.entries(r.achievements as Record<string, unknown>)) {
      if (!isAchievementId(id)) continue;
      if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
      const rec = value as Record<string, unknown>;
      const at = clampInt(rec.at, 0, 8_640_000_000_000_000, 0);
      const date = typeof rec.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rec.date) ? rec.date : '';
      if (at <= 0 && date === '') continue;
      const claim =
        typeof rec.claim === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(rec.claim) ? rec.claim : undefined;
      base.achievements[id] = claim
        ? { at, date: date || dateFromStamp(at), claim }
        : { at, date: date || dateFromStamp(at) };
    }
  }

  if (Array.isArray(r.daily)) {
    for (const d of r.daily) {
      if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !base.daily.includes(d)) base.daily.push(d);
    }
  }
  while (base.daily.length > CAMPAIGN_DAILY_KEEP) base.daily.shift();

  return base;
}

export function mergeCampaign(a: CampaignState, b: CampaignState): CampaignState {
  const out = emptyCampaign();
  const keys = new Set<string>([...Object.keys(a.levels), ...Object.keys(b.levels)]);
  for (const key of keys) {
    const la = a.levels[key];
    const lb = b.levels[key];
    if (!la && !lb) continue;
    const pa = la ?? { cleared: false, stars: 0, best: 0 };
    const pb = lb ?? { cleared: false, stars: 0, best: 0 };
    out.levels[key] = {
      cleared: pa.cleared || pb.cleared,
      stars: Math.max(pa.stars, pb.stars),
      best: Math.max(pa.best, pb.best),
    };
  }
  if (a.lateUnlocked === true || b.lateUnlocked === true) out.lateUnlocked = true;
  const seen = new Set<string>();
  for (const item of [...a.unlockedCosmetics, ...b.unlockedCosmetics]) {
    if (!seen.has(item)) {
      seen.add(item);
      out.unlockedCosmetics.push(item);
    }
  }
  // A cleared level always grants its level-only reward (heals old or partial saves).
  for (let level = 1; level <= MAX_LEVEL; level++) {
    const prog = out.levels[String(level)];
    const reward = LEVEL_REWARDS[level];
    if (prog && prog.cleared && reward) {
      const key = themeRewardKey(reward.id);
      if (!seen.has(key)) {
        seen.add(key);
        out.unlockedCosmetics.push(key);
      }
    }
  }
  // Union of achievements: an unlock is kept forever and the earliest unlock wins.
  const achIds = new Set<string>([...Object.keys(a.achievements), ...Object.keys(b.achievements)]);
  for (const id of ACHIEVEMENT_IDS) {
    if (!achIds.has(id)) continue;
    const ra = a.achievements[id];
    const rb = b.achievements[id];
    if (!ra && !rb) continue;
    if (!ra) out.achievements[id] = { ...rb };
    else if (!rb) out.achievements[id] = { ...ra };
    else {
      const aWins =
        ra.at < rb.at || (ra.at === rb.at && (ra.claim ?? '') <= (rb.claim ?? ''));
      out.achievements[id] = aWins ? { ...ra } : { ...rb };
    }
  }
  for (const d of [...a.daily, ...b.daily]) if (!out.daily.includes(d)) out.daily.push(d);
  while (out.daily.length > CAMPAIGN_DAILY_KEEP) out.daily.shift();
  return out;
}

export function sameCampaign(a: CampaignState, b: CampaignState): boolean {
  if ((a.lateUnlocked === true) !== (b.lateUnlocked === true)) return false;
  const keys = new Set<string>([...Object.keys(a.levels), ...Object.keys(b.levels)]);
  for (const key of keys) {
    const la = a.levels[key];
    const lb = b.levels[key];
    if (!la || !lb) return false;
    if (la.cleared !== lb.cleared || la.stars !== lb.stars || la.best !== lb.best) return false;
  }
  if (a.unlockedCosmetics.length !== b.unlockedCosmetics.length) return false;
  const ca = a.unlockedCosmetics.slice().sort();
  const cb = b.unlockedCosmetics.slice().sort();
  if (ca.some((v, i) => v !== cb[i])) return false;
  if (a.daily.length !== b.daily.length || a.daily.some((v, i) => v !== b.daily[i])) return false;
  const ka = Object.keys(a.achievements).sort();
  const kb = Object.keys(b.achievements).sort();
  if (ka.length !== kb.length || ka.some((k, i) => k !== kb[i])) return false;
  for (const k of ka) {
    const ra = a.achievements[k];
    const rb = b.achievements[k];
    if (!ra || !rb || ra.at !== rb.at || ra.date !== rb.date) return false;
  }
  return true;
}

function dateFromStamp(at: number): string {
  const d = new Date(at);
  if (!Number.isFinite(d.getTime())) return '';
  const month = `${d.getMonth() + 1}`.padStart(2, '0');
  const day = `${d.getDate()}`.padStart(2, '0');
  return `${d.getFullYear()}-${month}-${day}`;
}

export function summarizeCampaign(state: CampaignState): CampaignSummary {
  let cleared = 0;
  let stars = 0;
  for (let i = 1; i <= MAX_LEVEL; i++) {
    const p = state.levels[String(i)];
    if (!p) continue;
    if (p.cleared) cleared++;
    stars += Math.max(0, Math.min(3, p.stars));
  }
  return { cleared, stars, percent: Math.round((stars / (MAX_LEVEL * 3)) * 100) };
}

export function clearedLevelSet(state: CampaignState): Set<number> {
  const out = new Set<number>();
  for (let i = 1; i <= MAX_LEVEL; i++) if (state.levels[String(i)]?.cleared) out.add(i);
  return out;
}

export class CampaignStore {
  private state: CampaignState = emptyCampaign();
  private readonly tabClaim = Math.random().toString(36).slice(2, 10) || 'tab';
  private claimSeq = 0;
  /** True when the stored campaign could not be read and no usable backup exists. */
  private loadFailed = false;
  private recoveredFromBackup = false;
  private blocked = false;
  private newerSaveVersion: number | null = null;

  constructor() {
    const mainRead = readRaw(STORAGE_KEYS.campaign);
    const backupRead = readRaw(STORAGE_KEYS.campaignBackup);
    if (!mainRead.ok || !backupRead.ok) {
      // Storage threw on read (blocked, private tab): keep the in-memory campaign and never
      // write empty progress over a save that may still be in storage.
      this.loadFailed = true;
      this.blocked = true;
      this.state = this.readStored();
      return;
    }
    const mainRaw = mainRead.value;
    const backupRaw = backupRead.value;
    const mainInfo = inspectCampaignRaw(mainRaw);
    const backupInfo = inspectCampaignRaw(backupRaw);
    const newerVersion = Math.max(
      mainInfo.kind === 'newer' ? (mainInfo.version ?? CAMPAIGN_VERSION + 1) : 0,
      backupInfo.kind === 'newer' ? (backupInfo.version ?? CAMPAIGN_VERSION + 1) : 0,
    );
    if (newerVersion > CAMPAIGN_VERSION) {
      // Never downgrade or overwrite campaign progress from a newer build.
      this.newerSaveVersion = newerVersion;
      this.state = this.readStored();
      return;
    }
    const main = mainInfo.state;
    const backup = backupInfo.state;
    const mainPresent = mainRaw !== null && mainRaw !== '';
    const backupPresent = backupRaw !== null && backupRaw !== '';
    const mainBroken = mainPresent && main === null;
    const backupBroken = backupPresent && backup === null;

    // Keep the raw text of an unreadable campaign save before anything else.
    const mainRawKept = mainBroken ? this.preserveRaw(mainRaw as string) : true;
    if (backupBroken && !mainBroken) this.preserveRaw(backupRaw as string);

    if (mainBroken) {
      if (backup && mainRawKept) {
        this.state = this.readStored();
        this.recoveredFromBackup = true;
        this.persist(this.state);
      } else {
        this.state = this.readStored();
        this.loadFailed = true;
        if (backup) this.recoveredFromBackup = true;
      }
      return;
    }

    if (main === null) {
      if (backup) {
        this.state = this.readStored();
        this.recoveredFromBackup = true;
        this.persist(this.state);
        return;
      }
      if (backupBroken) {
        this.state = this.readStored();
        this.loadFailed = true;
        return;
      }
      // Fresh device: write the empty campaign and its backup once.
      this.state = this.readStored();
      this.persist(this.state);
      return;
    }

    // Main campaign is readable: seed or repair the backup slot.
    this.state = this.readStored();
    if (backup === null) this.persist(this.state);
  }

  get current(): CampaignState {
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

  /** Version of the newer campaign save found on this device, or null. */
  get newerVersion(): number | null {
    return this.newerSaveVersion;
  }

  readStored(): CampaignState {
    // The backup is only used when the main slot is unreadable, missing or from a newer
    // version (it is never merged over a good main, so a stale backup cannot override it).
    const mainInfo = inspectCampaignRaw(safeGet(STORAGE_KEYS.campaign));
    if (mainInfo.kind === 'ok' && mainInfo.state) return mainInfo.state;
    const backupInfo = inspectCampaignRaw(safeGet(STORAGE_KEYS.campaignBackup));
    if (backupInfo.kind === 'ok' && backupInfo.state) return backupInfo.state;
    return emptyCampaign();
  }

  private preserveRaw(raw: string): boolean {
    try {
      window.localStorage.setItem(STORAGE_KEYS.campaignUnreadable, raw);
      return true;
    } catch {
      return false;
    }
  }

  private persist(state: CampaignState): CampaignState {
    this.state = state;
    // A load failure must never be replaced by empty progress (or any new in-memory state).
    if (this.loadFailed) return state;
    // Keep a newer-version campaign save untouched until the game is updated.
    if (this.newerSaveVersion !== null) return state;
    const json = JSON.stringify(state);
    let mainOk = false;
    let backupOk = false;
    try {
      window.localStorage.setItem(STORAGE_KEYS.campaign, json);
      mainOk = window.localStorage.getItem(STORAGE_KEYS.campaign) === json;
    } catch {
      /* Storage full or blocked: the campaign keeps running in memory. */
    }
    if (mainOk) {
      // Refresh the backup only after the main write is confirmed, so the backup is always a
      // valid last-good copy and never newer than the main slot.
      try {
        window.localStorage.setItem(STORAGE_KEYS.campaignBackup, json);
        backupOk = window.localStorage.getItem(STORAGE_KEYS.campaignBackup) === json;
      } catch {
        /* The previous backup is still usable. */
      }
    }
    this.blocked = !mainOk || !backupOk;
    return state;
  }

  private base(): CampaignState {
    return mergeCampaign(this.readStored(), this.state);
  }

  /** Refresh from storage after another tab wrote. Returns true when something changed. */
  syncFromStorage(): boolean {
    const merged = mergeCampaign(this.readStored(), this.state);
    const changed = !sameCampaign(merged, this.state);
    this.state = merged;
    return changed;
  }

  /**
   * Take storage as the source of truth without merging with memory. Used after the DEV
   * panel resets progress, where old memory progress must not come back.
   */
  reloadFromStorage(): boolean {
    const stored = this.readStored();
    const changed = !sameCampaign(stored, this.state);
    this.state = stored;
    // Re-read the health flags from storage: a confirmed backup restore makes the campaign
    // clean and writable, while a DEV change on an unreadable or newer save keeps it protected.
    const mainRead = readRaw(STORAGE_KEYS.campaign);
    const backupRead = readRaw(STORAGE_KEYS.campaignBackup);
    if (!mainRead.ok || !backupRead.ok) {
      this.loadFailed = true;
      this.blocked = true;
      this.recoveredFromBackup = false;
      this.newerSaveVersion = null;
      return changed;
    }
    const mainInfo = inspectCampaignRaw(mainRead.value);
    const backupInfo = inspectCampaignRaw(backupRead.value);
    const newerVersion = Math.max(
      mainInfo.kind === 'newer' ? (mainInfo.version ?? CAMPAIGN_VERSION + 1) : 0,
      backupInfo.kind === 'newer' ? (backupInfo.version ?? CAMPAIGN_VERSION + 1) : 0,
    );
    this.newerSaveVersion = newerVersion > CAMPAIGN_VERSION ? newerVersion : null;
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

  /** Read-merge-write an external (possibly stale) snapshot. Never lowers stored progress. */
  mergeWrite(patch: Partial<CampaignState>): CampaignState {
    const stored = this.readStored();
    const incoming = sanitizeCampaign({ ...emptyCampaign(), ...patch });
    const merged = mergeCampaign(mergeCampaign(stored, this.state), incoming);
    return this.persist(merged);
  }

  /** Write a small progress patch for one level through read-merge-write (debug + helpers). */
  setLevel(level: number, progress: Partial<LevelProgress>): CampaignState {
    const id = Math.max(1, Math.min(MAX_LEVEL, Math.round(level)));
    const merged = this.base();
    const prev = merged.levels[String(id)] ?? { cleared: false, stars: 0, best: 0 };
    const next = sanitizeLevelProgress({
      cleared: progress.cleared ?? prev.cleared,
      stars: Math.max(prev.stars, progress.stars ?? 0),
      best: Math.max(prev.best, progress.best ?? 0),
    });
    if (next) merged.levels[String(id)] = next;
    else delete merged.levels[String(id)];
    const withRewards = mergeCampaign(merged, emptyCampaign());
    return this.persist(withRewards);
  }

  /**
   * Record a completed level (win). Applies the operation on top of the merged state:
   * cleared stays true, stars and best never go down, first clear pays +20 shards and
   * each new star pays +10. The daily +25 is paid once per date when the score is 5,000+.
   */
  recordClear(level: number, scoreRaw: number, starsRaw: number, today: string | null): ClearOutcome {
    const id = Math.max(1, Math.min(MAX_LEVEL, Math.round(level)));
    const score = clampInt(scoreRaw, 0, MAX_CAMPAIGN_SCORE, 0);
    const stars = clampInt(starsRaw, 1, 3, 1);
    const s = this.base();
    const key = String(id);
    const prev = s.levels[key] ?? { cleared: false, stars: 0, best: 0 };
    const firstClear = !prev.cleared;
    const previousStars = prev.stars;
    const previousBest = prev.best;
    const best = Math.max(prev.best, score);
    const bestStars = Math.max(prev.stars, stars);
    s.levels[key] = { cleared: true, stars: bestStars, best };
    // Clearing L60 in the new version opens the late 61-100 set. Old saves keep their
    // stars and stay locked until L60 is cleared again.
    if (id >= 60) s.lateUnlocked = true;

    const newStars = Math.max(0, bestStars - previousStars);
    let shards = 0;
    if (firstClear) shards += CAMPAIGN_SCORING.shardsFirstClear;
    shards += newStars * CAMPAIGN_SCORING.shardsPerNewStar;

    let dailyShards = 0;
    if (
      today &&
      /^\d{4}-\d{2}-\d{2}$/.test(today) &&
      score >= CAMPAIGN_SCORING.dailyScore &&
      !s.daily.includes(today)
    ) {
      dailyShards = CAMPAIGN_SCORING.dailyShards;
      s.daily.push(today);
      while (s.daily.length > CAMPAIGN_DAILY_KEEP) s.daily.shift();
    }

    let rewardNew = false;
    let reward: ClearOutcome['reward'] = null;
    const def = LEVEL_REWARDS[id];
    if (def) {
      const rewardKey = themeRewardKey(def.id);
      reward = { kind: def.kind, id: def.id, label: def.label };
      if (!s.unlockedCosmetics.includes(rewardKey)) {
        s.unlockedCosmetics.push(rewardKey);
        rewardNew = true;
      }
    }

    this.persist(s);
    return {
      level: id,
      score,
      stars: bestStars,
      firstClear,
      previousStars,
      previousBest,
      newBest: score > previousBest,
      newStars,
      shards,
      dailyShards,
      reward,
      rewardNew,
    };
  }

  /**
   * Record a failed campaign run: saves the level best only (no clear, no stars, no clear
   * rewards) and pays the daily +25 once per date when the score is 5,000+.
   */
  recordFail(level: number, scoreRaw: number, today: string | null): FailOutcome {
    const id = Math.max(1, Math.min(MAX_LEVEL, Math.round(level)));
    const score = clampInt(scoreRaw, 0, MAX_CAMPAIGN_SCORE, 0);
    const s = this.base();
    const key = String(id);
    const prev = s.levels[key] ?? { cleared: false, stars: 0, best: 0 };
    const previousBest = prev.best;
    const best = Math.max(prev.best, score);
    if (prev.cleared || prev.stars > 0 || best > 0) {
      s.levels[key] = { cleared: prev.cleared, stars: prev.stars, best };
    } else {
      delete s.levels[key];
    }

    let dailyShards = 0;
    if (
      today &&
      /^\d{4}-\d{2}-\d{2}$/.test(today) &&
      score >= CAMPAIGN_SCORING.dailyScore &&
      !s.daily.includes(today)
    ) {
      dailyShards = CAMPAIGN_SCORING.dailyShards;
      s.daily.push(today);
      while (s.daily.length > CAMPAIGN_DAILY_KEEP) s.daily.shift();
    }

    this.persist(s);
    return { level: id, score, best, previousBest, newBest: score > previousBest, dailyShards };
  }

  /** Pay the daily +25 after a failed campaign run with score >= 5,000 (once per date). */
  recordDaily(today: string | null, scoreRaw: number): number {
    if (!today || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return 0;
    if (clampInt(scoreRaw, 0, MAX_CAMPAIGN_SCORE, 0) < CAMPAIGN_SCORING.dailyScore) return 0;
    const s = this.base();
    if (s.daily.includes(today)) {
      this.state = s;
      return 0;
    }
    s.daily.push(today);
    while (s.daily.length > CAMPAIGN_DAILY_KEEP) s.daily.shift();
    this.persist(s);
    return CAMPAIGN_SCORING.dailyShards;
  }

  /** True when a level-only cosmetic key has been granted. */
  hasCosmetic(key: string): boolean {
    return this.state.unlockedCosmetics.includes(key);
  }

  /** True when the achievement is already unlocked in the merged save. */
  hasAchievement(id: string): boolean {
    return isAchievementId(id) && Boolean(this.base().achievements[id]);
  }

  /**
   * Unlock an achievement once. Read-merge-write against storage, then read the save back
   * and return the unique write claim only if this tab's write is the stored record. A
   * concurrent tab sees the winning record instead and gets null (no credit, no toast).
   */
  unlockAchievement(id: AchievementId, date: string, at: number = Date.now()): string | null {
    if (!isAchievementId(id) || !getAchievement(id)) return null;
    const s = this.base();
    if (s.achievements[id]) {
      this.state = s;
      return null;
    }
    const safeAt = Number.isFinite(at) && at > 0 ? Math.trunc(at) : Date.now();
    const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : dateFromStamp(safeAt);
    const claim = `${this.tabClaim}-${++this.claimSeq}`;
    s.achievements[id] = { at: safeAt, date: safeDate, claim };
    this.persist(mergeCampaign(this.readStored(), s));
    const stored = this.readStored();
    const rec = stored.achievements[id];
    if (!rec || rec.claim !== claim || rec.at !== safeAt || rec.date !== safeDate) {
      this.syncStoredAchievement(stored, id);
      return null;
    }
    return claim;
  }

  /** Read the save back again and confirm this tab's claim is still the stored unlock. */
  verifyAchievementClaim(id: AchievementId, claim: string): boolean {
    const stored = this.readStored();
    const rec = stored.achievements[id];
    const ok = rec?.claim === claim;
    this.syncStoredAchievement(stored, id);
    return ok;
  }

  /** Merge storage into memory, keeping the stored record for this id as the final word. */
  private syncStoredAchievement(stored: CampaignState, id: AchievementId): void {
    const merged = mergeCampaign(stored, this.state);
    const rec = stored.achievements[id];
    if (rec) merged.achievements[id] = { ...rec };
    this.state = merged;
  }

  /**
   * Debug/helper: wipe the campaign save in memory and storage (levels, stars, rewards,
   * achievements, daily). KEEP resets pass keepShardSaver so the one-time Spark Saver
   * claim survives while its 500+ SPARKS balance is kept and cannot pay again.
   */
  reset(options: { keepShardSaver?: boolean } = {}): CampaignState {
    if (this.newerSaveVersion !== null) return this.state;
    const fresh = emptyCampaign();
    if (options.keepShardSaver) {
      const shardSaver = this.base().achievements.shard_saver;
      if (shardSaver) fresh.achievements.shard_saver = { ...shardSaver };
    }
    this.loadFailed = false;
    this.blocked = false;
    this.recoveredFromBackup = false;
    try {
      window.localStorage.removeItem(STORAGE_KEYS.campaignUnreadable);
    } catch {
      /* Ignore blocked storage. */
    }
    return this.persist(fresh);
  }
}
