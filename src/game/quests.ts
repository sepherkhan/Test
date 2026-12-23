/**
 * DAILY QUESTS: three calm daily goals paying 50 SPARKS in total.
 *
 * Storage is separate from the main save object and uses the brief's keys:
 *   nd.qprog  JSON counts only: { run, dodge, level }
 *   nd.qday   current quest day key (local YYYY-MM-DD)
 *   nd.qhi    highest day key ever seen (only moves forward)
 *   nd.qclaim JSON list of quest ids claimed for the current day
 *   nd.qrun   JSON list of recently counted run ids (double-count guard) plus
 *             one internal streak entry st:<current>:<YYYY-MM-DD>
 *
 * Day rule: local midnight on the device. A forward date jump resets once and
 * pays any reached but unclaimed quests from the old day. A backward date jump
 * never resets and never moves the key back. No ticking timer.
 */

export type QuestId = 'run' | 'dodge' | 'level';

export const QUEST_IDS: readonly QuestId[] = ['run', 'dodge', 'level'];

export const QUEST_GOALS: Readonly<Record<QuestId, number>> = Object.freeze({
  run: 2,
  dodge: 60,
  level: 1,
});

export const QUEST_REWARDS: Readonly<Record<QuestId, number>> = Object.freeze({
  run: 10,
  dodge: 15,
  level: 25,
});

/** 10 + 15 + 25 = 50 SPARKS per day. There is no all-three bonus. */
export const QUEST_TOTAL_DAILY = 50;

export const QUEST_STORAGE_KEYS = Object.freeze({
  prog: 'nd.qprog',
  day: 'nd.qday',
  hi: 'nd.qhi',
  claim: 'nd.qclaim',
  runs: 'nd.qrun',
  /** Read-only day count and best streak for achievements wave 5b. */
  qDays: 'nd.st.qDays',
  qBest: 'nd.st.qBest',
});

export interface QuestProgress {
  run: number;
  dodge: number;
  level: number;
}

export interface QuestDayState {
  day: string;
  hi: string;
  prog: QuestProgress;
  claims: QuestId[];
  /** Recent run ids that already added progress; never saved in nd.qprog. */
  runIds: string[];
}

export type QuestRowState = 'locked' | 'progress' | 'claimable' | 'claimed';

export interface QuestRowView {
  id: QuestId;
  goal: number;
  reward: number;
  /** Displayed progress, capped at the goal. */
  progress: number;
  /** Raw stored count, for tests and debug checks. */
  raw: number;
  state: QuestRowState;
  progressLabel: string;
}

export interface QuestStreakView {
  /** Total days where all 3 quests reached paid state. */
  days: number;
  /** Best-ever streak of paid days. */
  best: number;
  /** Current streak as of the requested local day (0 after a missed day). */
  current: number;
}

export interface QuestHubView {
  day: string;
  allDone: boolean;
  rows: QuestRowView[];
  streak: QuestStreakView;
}

export interface QuestSyncResult {
  state: QuestDayState;
  view: QuestHubView;
  payout: number;
  paid: QuestId[];
  reset: boolean;
}

export interface QuestRunResult extends QuestSyncResult {
  counted: boolean;
}

export interface QuestClaimOutcome extends QuestSyncResult {
  ok: boolean;
  id: QuestId;
  reward: number;
  reason?: 'already' | 'not_ready' | 'unknown';
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_COUNT = 1_000_000_000;
const MAX_RUN_IDS = 64;
const STREAK_META_PREFIX = 'st:';

function safeGet(key: string): string | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(key, value);
  } catch {
    /* Storage blocked: the in-memory view still works. */
  }
}

function pad2(value: number): string {
  return `${value}`.padStart(2, '0');
}

/** Local device date key as YYYY-MM-DD. */
export function questDateKey(nowMs: number = Date.now()): string {
  const safe = Number.isFinite(nowMs) ? nowMs : Date.now();
  const d = new Date(safe);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** True for a real calendar date key. */
export function isQuestDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Milliseconds until the next local midnight (always in (0, one day]). */
export function msToNextQuestDay(nowMs: number = Date.now()): number {
  const safe = Number.isFinite(nowMs) ? nowMs : Date.now();
  const d = new Date(safe);
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0, 0);
  return Math.max(1, next.getTime() - safe);
}

export function isQuestId(value: unknown): value is QuestId {
  return typeof value === 'string' && (QUEST_IDS as readonly string[]).includes(value);
}

/** Previous local calendar date key, safe across month ends, leap years and DST. */
export function previousQuestDay(day: string): string {
  if (!isQuestDateKey(day)) return '';
  const [y, m, d] = day.split('-').map(Number);
  const ms = Date.UTC(y, m - 1, d) - 86_400_000;
  const dt = new Date(ms);
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

interface QuestStreakRaw {
  days: number;
  best: number;
  current: number;
  last: string;
}

interface QuestStreakMeta {
  current: number;
  last: string;
}

function parseStreakMetaEntry(entry: string): QuestStreakMeta | null {
  if (!entry.startsWith(STREAK_META_PREFIX)) return null;
  const rest = entry.slice(STREAK_META_PREFIX.length);
  const sep = rest.lastIndexOf(':');
  if (sep <= 0) return null;
  const current = toCount(rest.slice(0, sep));
  const last = rest.slice(sep + 1);
  if (!isQuestDateKey(last)) return null;
  return { current, last };
}

function formatStreakMetaEntry(meta: QuestStreakMeta): string {
  const current = Math.max(0, Math.min(MAX_COUNT, Math.trunc(meta.current)));
  return `${STREAK_META_PREFIX}${current}:${meta.last}`;
}

function parseRunStore(raw: string | null): { runIds: string[]; meta: QuestStreakMeta | null } {
  if (!raw) return { runIds: [], meta: null };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return { runIds: [], meta: null };
    const runIds: string[] = [];
    let meta: QuestStreakMeta | null = null;
    for (const item of parsed) {
      if (typeof item !== 'string') continue;
      const id = item.trim();
      if (!id || id.length > 96) continue;
      const parsedMeta = parseStreakMetaEntry(id);
      if (parsedMeta) {
        meta = parsedMeta;
        continue;
      }
      if (!runIds.includes(id)) runIds.push(id);
    }
    return { runIds: runIds.slice(-MAX_RUN_IDS), meta };
  } catch {
    return { runIds: [], meta: null };
  }
}

function readRunStore(): { runIds: string[]; meta: QuestStreakMeta | null } {
  return parseRunStore(safeGet(QUEST_STORAGE_KEYS.runs));
}

function writeRunStore(runIds: string[], meta: QuestStreakMeta | null): void {
  const out = runIds.slice(-MAX_RUN_IDS);
  if (meta && isQuestDateKey(meta.last)) out.push(formatStreakMetaEntry(meta));
  safeSet(QUEST_STORAGE_KEYS.runs, JSON.stringify(out));
}

function readQuestStreakRaw(): QuestStreakRaw {
  const days = toCount(safeGet(QUEST_STORAGE_KEYS.qDays));
  const best = toCount(safeGet(QUEST_STORAGE_KEYS.qBest));
  const meta = readRunStore().meta;
  return { days, best, current: meta ? meta.current : 0, last: meta ? meta.last : '' };
}

function writeQuestStreakRaw(stats: QuestStreakRaw): void {
  safeSet(QUEST_STORAGE_KEYS.qDays, String(Math.max(0, Math.min(MAX_COUNT, Math.trunc(stats.days)))));
  safeSet(QUEST_STORAGE_KEYS.qBest, String(Math.max(0, Math.min(MAX_COUNT, Math.trunc(stats.best)))));
  const meta = stats.last && isQuestDateKey(stats.last) ? { current: stats.current, last: stats.last } : null;
  writeRunStore(readRunStore().runIds, meta);
}

/** Display view for the saved streak counters, with a missed day resetting only the current streak. */
export function questStreakView(raw: QuestStreakRaw, today: string): QuestStreakView {
  const key = isQuestDateKey(today) ? today : questDateKey();
  let current = raw.last ? raw.current : 0;
  if (raw.last && raw.last < key && raw.last !== previousQuestDay(key)) current = 0;
  return {
    days: Math.max(0, raw.days),
    best: Math.max(0, raw.best),
    current: Math.max(0, current),
  };
}

/** Read-only view of the streak counters for the given local day. Never writes. */
export function peekQuestStreak(today: string = questDateKey()): QuestStreakView {
  return questStreakView(readQuestStreakRaw(), isQuestDateKey(today) ? today : questDateKey());
}

/**
 * Count one local day whose three quests all reached paid state (claim tap or
 * auto-pay). A repeat call on the same day changes nothing. Counters only go up.
 */
export function recordQuestDayPaid(day: string, today: string = day): QuestStreakView {
  const key = isQuestDateKey(today) ? today : questDateKey();
  const raw = readQuestStreakRaw();
  if (!isQuestDateKey(day)) return questStreakView(raw, key);
  if (raw.last === day) return questStreakView(raw, key);
  // Live quests never move the day key back; ignore a backward re-count.
  if (raw.last && raw.last > day) return questStreakView(raw, key);
  const prev = previousQuestDay(day);
  const current = raw.last && raw.last === prev ? Math.max(1, raw.current) + 1 : 1;
  const next: QuestStreakRaw = {
    days: Math.min(MAX_COUNT, raw.days + 1),
    best: Math.max(raw.best, current),
    current,
    last: day,
  };
  writeQuestStreakRaw(next);
  return questStreakView(next, key);
}

function toCount(value: unknown): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(MAX_COUNT, Math.trunc(n)));
}

function uniqueQuestIds(values: readonly unknown[]): QuestId[] {
  const out: QuestId[] = [];
  for (const value of values) {
    if (isQuestId(value) && !out.includes(value)) out.push(value);
  }
  return out.sort((a, b) => QUEST_IDS.indexOf(a) - QUEST_IDS.indexOf(b));
}

function cloneState(state: QuestDayState): QuestDayState {
  return {
    day: state.day,
    hi: state.hi,
    prog: { run: state.prog.run, dodge: state.prog.dodge, level: state.prog.level },
    claims: state.claims.slice(),
    runIds: state.runIds.slice(),
  };
}

function normalizeDateText(raw: string | null): string {
  if (raw === null) return '';
  const trimmed = raw.trim();
  if (trimmed === '') return '';
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (typeof parsed === 'string') return parsed.trim();
  } catch {
    /* Plain string fallback. */
  }
  return trimmed.replace(/^"|"$/g, '');
}

function parseProgress(raw: string | null): QuestProgress {
  if (!raw) return { run: 0, dodge: 0, level: 0 };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { run: 0, dodge: 0, level: 0 };
    const r = parsed as Record<string, unknown>;
    return { run: toCount(r.run), dodge: toCount(r.dodge), level: toCount(r.level) };
  } catch {
    return { run: 0, dodge: 0, level: 0 };
  }
}

function parseClaims(raw: string | null): QuestId[] {
  if (!raw) return [];
  const trimmed = raw.trim();
  if (!trimmed) return [];
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (Array.isArray(parsed)) return uniqueQuestIds(parsed);
    if (typeof parsed === 'string') return uniqueQuestIds(parsed.split(/[,\s]+/));
    if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      if (Array.isArray(obj.claimed)) return uniqueQuestIds(obj.claimed);
      return uniqueQuestIds(Object.keys(obj).filter((key) => Boolean(obj[key])));
    }
  } catch {
    /* Plain comma text fallback. */
  }
  return uniqueQuestIds(trimmed.split(/[,\s]+/));
}

function parseRunIds(raw: string | null): string[] {
  return parseRunStore(raw).runIds;
}

export function emptyQuestState(day: string): QuestDayState {
  const key = isQuestDateKey(day) ? day : questDateKey();
  return { day: key, hi: key, prog: { run: 0, dodge: 0, level: 0 }, claims: [], runIds: [] };
}

/** Validate stored quest data. A missing or broken day key starts a clean day. */
export function sanitizeQuestState(raw: unknown, today: string): QuestDayState {
  const fallbackDay = isQuestDateKey(today) ? today : questDateKey();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return emptyQuestState(fallbackDay);
  const r = raw as Record<string, unknown>;
  if (!isQuestDateKey(r.day)) return emptyQuestState(fallbackDay);
  const day = r.day;
  const hi = isQuestDateKey(r.hi) && r.hi >= day ? r.hi : day;
  const progRaw = r.prog && typeof r.prog === 'object' && !Array.isArray(r.prog) ? (r.prog as Record<string, unknown>) : {};
  return {
    day,
    hi,
    prog: { run: toCount(progRaw.run), dodge: toCount(progRaw.dodge), level: toCount(progRaw.level) },
    claims: Array.isArray(r.claims) ? uniqueQuestIds(r.claims) : [],
    runIds: Array.isArray(r.runIds) ? parseRunIds(JSON.stringify(r.runIds)) : [],
  };
}

/**
 * Apply the local-day and clock-jump guard to a state.
 * - Forward jump: pay reached unclaimed quests from the old day, then reset once.
 * - Same day: no change.
 * - Backward jump: no reset and the day key does not move back.
 */
export function reconcileQuestDay(
  state: QuestDayState,
  today: string,
): { state: QuestDayState; payout: number; paid: QuestId[]; reset: boolean } {
  const next = cloneState(state);
  const key = isQuestDateKey(today) ? today : next.day;
  if (!isQuestDateKey(next.day)) {
    return { state: emptyQuestState(key), payout: 0, paid: [], reset: false };
  }
  if (key > next.day) {
    const paid: QuestId[] = [];
    let payout = 0;
    for (const id of QUEST_IDS) {
      if (next.claims.includes(id)) continue;
      if (next.prog[id] < QUEST_GOALS[id]) continue;
      paid.push(id);
      payout += QUEST_REWARDS[id];
    }
    const reset: QuestDayState = {
      day: key,
      hi: next.hi > key ? next.hi : key,
      prog: { run: 0, dodge: 0, level: 0 },
      claims: [],
      runIds: next.runIds.slice(),
    };
    return { state: reset, payout, paid, reset: true };
  }
  if (key < next.day) {
    // Clock moved back: keep progress, claims and the later day key.
    return { state: next, payout: 0, paid: [], reset: false };
  }
  if (next.hi < next.day) next.hi = next.day;
  return { state: next, payout: 0, paid: [], reset: false };
}

/** Everything the Daily Hub section needs from one state. Pure except reading the saved streak view. */
export function questHubView(state: QuestDayState, today: string = state.day): QuestHubView {
  const rows: QuestRowView[] = QUEST_IDS.map((id) => {
    const raw = toCount(state.prog[id]);
    const goal = QUEST_GOALS[id];
    const reward = QUEST_REWARDS[id];
    const claimed = state.claims.includes(id);
    const capped = Math.min(raw, goal);
    let rowState: QuestRowState;
    if (claimed) rowState = 'claimed';
    else if (raw >= goal) rowState = 'claimable';
    else if (raw <= 0) rowState = 'locked';
    else rowState = 'progress';
    return {
      id,
      goal,
      reward,
      progress: capped,
      raw,
      state: rowState,
      progressLabel: `${capped}/${goal}`,
    };
  });
  return {
    day: state.day,
    allDone: QUEST_IDS.every((id) => state.claims.includes(id)),
    rows,
    streak: peekQuestStreak(today),
  };
}

function readStoredQuestState(today: string): QuestDayState {
  const rawDay = normalizeDateText(safeGet(QUEST_STORAGE_KEYS.day));
  if (!isQuestDateKey(rawDay)) return emptyQuestState(today);
  const rawHi = normalizeDateText(safeGet(QUEST_STORAGE_KEYS.hi));
  return sanitizeQuestState(
    {
      day: rawDay,
      hi: rawHi,
      prog: parseProgress(safeGet(QUEST_STORAGE_KEYS.prog)),
      claims: parseClaims(safeGet(QUEST_STORAGE_KEYS.claim)),
      runIds: readRunStore().runIds,
    },
    today,
  );
}

function writeStoredQuestState(state: QuestDayState): void {
  safeSet(
    QUEST_STORAGE_KEYS.prog,
    JSON.stringify({ run: state.prog.run, dodge: state.prog.dodge, level: state.prog.level }),
  );
  safeSet(QUEST_STORAGE_KEYS.day, state.day);
  safeSet(QUEST_STORAGE_KEYS.hi, state.hi >= state.day ? state.hi : state.day);
  safeSet(QUEST_STORAGE_KEYS.claim, JSON.stringify(state.claims));
  writeRunStore(state.runIds, readRunStore().meta);
}

function syncInternal(today: string): QuestSyncResult {
  const key = isQuestDateKey(today) ? today : questDateKey();
  const current = readStoredQuestState(key);
  const rec = reconcileQuestDay(current, key);
  // Auto-pay that completes all three quests on the old local day counts that
  // day once. A day that was already fully claimed is never backfilled.
  if (
    rec.reset &&
    rec.paid.length > 0 &&
    QUEST_IDS.every((id) => current.claims.includes(id) || rec.paid.includes(id))
  ) {
    recordQuestDayPaid(current.day, key);
  }
  writeStoredQuestState(rec.state);
  return {
    state: rec.state,
    view: questHubView(rec.state, key),
    payout: rec.payout,
    paid: rec.paid,
    reset: rec.reset,
  };
}

/** Read the quest state for display and apply the guard in memory only (no payout, no write). */
export function peekQuestState(today: string = questDateKey()): QuestDayState {
  const key = isQuestDateKey(today) ? today : questDateKey();
  const current = readStoredQuestState(key);
  return reconcileQuestDay(current, key).state;
}

export function peekQuestView(today: string = questDateKey()): QuestHubView {
  const key = isQuestDateKey(today) ? today : questDateKey();
  return questHubView(peekQuestState(key), key);
}

/**
 * Sync the stored quest day. Returns any automatic payout from a reset day so
 * the caller can add it to the real SPARKS balance. Persisted once.
 */
export function syncQuests(today: string = questDateKey()): QuestSyncResult {
  return syncInternal(today);
}

/** Add dodged hazards from the live hazard loop. Paused time never calls this. */
export function addQuestDodge(count: number = 1, today: string = questDateKey()): QuestSyncResult {
  const synced = syncInternal(today);
  const next = cloneState(synced.state);
  const amount = Math.max(0, Math.min(1_000_000, Math.trunc(Number.isFinite(count) ? count : 0)));
  next.prog.dodge = Math.min(MAX_COUNT, next.prog.dodge + amount);
  if (amount > 0) writeStoredQuestState(next);
  return {
    state: next,
    view: questHubView(next, isQuestDateKey(today) ? today : questDateKey()),
    payout: synced.payout,
    paid: synced.paid,
    reset: synced.reset,
  };
}

/**
 * Count one finished solo run at the run-end screen. The run id guard makes
 * this idempotent across retries, revives, double calls and reloads.
 */
export function recordQuestRunEnd(
  runId: string,
  levelCleared: boolean,
  today: string = questDateKey(),
): QuestRunResult {
  const synced = syncInternal(today);
  const next = cloneState(synced.state);
  const id = typeof runId === 'string' ? runId.trim().slice(0, 96) : '';
  let counted = false;
  if (id && !next.runIds.includes(id)) {
    counted = true;
    next.prog.run = Math.min(MAX_COUNT, next.prog.run + 1);
    if (levelCleared) next.prog.level = Math.min(MAX_COUNT, next.prog.level + 1);
    next.runIds.push(id);
    if (next.runIds.length > MAX_RUN_IDS) next.runIds.splice(0, next.runIds.length - MAX_RUN_IDS);
    writeStoredQuestState(next);
  }
  return {
    state: next,
    view: questHubView(next, isQuestDateKey(today) ? today : questDateKey()),
    payout: synced.payout,
    paid: synced.paid,
    reset: synced.reset,
    counted,
  };
}

/** Claim one reached quest. A second claim returns `already` and pays 0. */
export function claimQuest(id: QuestId, today: string = questDateKey()): QuestClaimOutcome {
  const key = isQuestDateKey(today) ? today : questDateKey();
  const synced = syncInternal(key);
  const next = cloneState(synced.state);
  const base = {
    state: next,
    payout: synced.payout,
    paid: synced.paid,
    reset: synced.reset,
  };
  if (!isQuestId(id)) return { ...base, view: questHubView(next, key), ok: false, id, reward: 0, reason: 'unknown' };
  if (next.claims.includes(id)) return { ...base, view: questHubView(next, key), ok: false, id, reward: 0, reason: 'already' };
  if (next.prog[id] < QUEST_GOALS[id]) return { ...base, view: questHubView(next, key), ok: false, id, reward: 0, reason: 'not_ready' };
  next.claims = uniqueQuestIds([...next.claims, id]);
  writeStoredQuestState(next);
  if (QUEST_IDS.every((quest) => next.claims.includes(quest))) {
    recordQuestDayPaid(next.day, key);
  }
  return {
    ok: true,
    id,
    reward: QUEST_REWARDS[id],
    state: next,
    view: questHubView(next, key),
    payout: synced.payout,
    paid: synced.paid,
    reset: synced.reset,
  };
}

/** Clear quest progress and claims (settings reset). Keeps nd.qhi moving forward only. */
export function resetQuestState(today: string = questDateKey()): QuestHubView {
  const key = isQuestDateKey(today) ? today : questDateKey();
  const current = readStoredQuestState(key);
  const hi = current.hi > key ? current.hi : key;
  const state: QuestDayState = {
    day: key,
    hi,
    prog: { run: 0, dodge: 0, level: 0 },
    claims: [],
    runIds: [],
  };
  writeStoredQuestState(state);
  return questHubView(state, key);
}
