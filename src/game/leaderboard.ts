/**
 * Leaderboard module: shared top-20 scores with one interface and two providers.
 *
 * - Remote provider: same-origin Freebuff Sites Worker API (`/api/scores`) backed
 *   by D1. Enabled whenever the browser is online; any network error, timeout
 *   (2.5 s) or bad payload falls back silently to the local board.
 * - Local provider: keeps the top 50 in localStorage (`neonDodge.leaderboard`).
 *   Used when offline, when the API fails or times out, or in local previews.
 *
 * Nothing here throws to the caller: every failure falls back silently.
 */

import {
  NAME_MAX,
  PUBLIC_MODES,
  SCORE_MAX,
  WEEK_EPOCH_MS,
  WEEK_MS,
  foldName,
  normalizeUsername,
  safeDisplayName,
  usernameError,
  validateName,
  validateScore,
  weekWindow,
  type BoardMode,
} from '../../hosting/leaderboard-rules.js';
import { resolveApiBase } from '../config/api';
import { STORAGE_KEYS } from './config';
import { readNumber, writeNumber } from './storage';

export { normalizeUsername, usernameError, weekWindow, WEEK_EPOCH_MS, WEEK_MS };
export type { BoardMode };

export type BoardFilter = 'week' | 'today' | 'all' | 'steady';
/** The board opens on the current week by default. */
export const DEFAULT_BOARD_FILTER: BoardFilter = 'week';
export type BoardSource = 'remote' | 'local';

export interface BoardRow {
  id: string;
  username: string;
  score: number;
  level: number;
  /** Milliseconds since the epoch. */
  createdAt: number;
  /** Shared-board mode (remote rows only). */
  mode?: BoardMode;
  /** Server-provided rank (remote rows only). */
  rank?: number;
  /** True for a Steady field run. */
  steady?: boolean;
}

export interface BoardMe {
  name: string;
  score: number;
  rank: number;
  /** Next rank to climb to and how many points it takes (1 to pass it). */
  next: { rank: number; gap: number } | null;
  /** Mode of the player's best row when the server provides it. */
  mode?: BoardMode;
  /** Milliseconds since the epoch of the player's best row. */
  createdAt?: number;
}

export interface BoardSnapshot {
  filter: BoardFilter;
  source: BoardSource;
  /** Top 20 rows for the filter. */
  rows: BoardRow[];
  /** Remote total rows for the filter, or local filtered rows before top-20 trim. */
  poolSize: number;
  me: BoardMe | null;
  /** True when the requesting player's own name is hidden from the board. */
  hidden?: boolean;
  /** True when the remote board was requested and failed; rows are only the local fallback. */
  failed?: boolean;
}

export interface SubmitOutcome {
  ok: boolean;
  reason?: 'rate' | 'invalid' | 'duplicate';
  source?: BoardSource;
  entry?: BoardRow;
  rank?: number;
  best?: number;
  next?: { rank: number; gap: number } | null;
  /** True when the server says this player's own name is hidden. */
  hidden?: boolean;
  /** Server-provided current-season score, when the server supports seasons. */
  seasonId?: number;
  seasonScore?: number;
}

export const BOARD = {
  usernameMax: NAME_MAX,
  topRows: 20,
  localLimit: 50,
  /** Client-side guard between submits (the server also limits per IP). */
  rateLimitMs: 20_000,
  timeoutMs: 10_000,
  maxScore: SCORE_MAX,
  maxLevel: 6,
} as const;

export function clampScore(value: unknown): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : 0;
  return Math.max(0, Math.min(BOARD.maxScore, n));
}

export function clampLevel(value: unknown): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : 1;
  return Math.max(1, Math.min(BOARD.maxLevel, n));
}

function sortRows(rows: BoardRow[]): BoardRow[] {
  return rows
    .slice()
    .sort((a, b) => b.score - a.score || a.createdAt - b.createdAt || a.username.localeCompare(b.username));
}

/** Rank of a score against a pool of rows, plus the gap to the next rank. */
export function rankFor(
  pool: readonly BoardRow[],
  score: number,
): { rank: number; next: { rank: number; gap: number } | null } {
  const rows = sortRows(pool.slice());
  const rank = 1 + rows.filter((r) => r.score > score).length;
  if (rank <= 1) return { rank: 1, next: null };
  if (rank > 10) {
    const tenth = rows[9];
    if (!tenth) return { rank, next: null };
    return { rank, next: { rank: 10, gap: Math.max(1, tenth.score - score) } };
  }
  const above = rows[rank - 2];
  if (!above) return { rank, next: null };
  return { rank, next: { rank: rank - 1, gap: Math.max(1, above.score - score) } };
}

/** Next-rank info for a score at `rank`, using the fresh top 20 rows. */
export function nextRankFromRows(
  rows: readonly BoardRow[],
  rank: number,
  score: number,
): { rank: number; gap: number } | null {
  if (rank <= 1) return null;
  if (rank > 10) {
    const tenth = rows[9];
    if (!tenth) return null;
    return { rank: 10, gap: Math.max(1, tenth.score - score) };
  }
  const above = rows[rank - 2];
  if (!above) return null;
  return { rank: rank - 1, gap: Math.max(1, above.score - score) };
}

/** "RANK 12 · 340 TO TOP 10", "RANK 4 · 120 TO RANK 3", "RANK 1 · TOP OF THE BOARD". */
export function rankLine(rank: number, next: { rank: number; gap: number } | null): string {
  if (!next) return `RANK ${rank} · TOP OF THE BOARD`;
  const target = next.rank === 10 ? 'TOP 10' : `RANK ${next.rank}`;
  return `RANK ${rank} · ${next.gap.toLocaleString('en-US')} TO ${target}`;
}

/** Build the top-20 view for a filter from a pool of rows. */
export function buildSnapshot(
  pool: readonly BoardRow[],
  filter: BoardFilter,
  source: BoardSource,
  myName: string,
): BoardSnapshot {
  const dayStart = new Date();
  dayStart.setHours(0, 0, 0, 0);
  const dayMs = dayStart.getTime();
  const week = filter === 'week' ? weekWindow(Date.now()) : null;
  const weekStart = week ? week.start : 0;
  const weekEnd = week ? week.end : 0;
  let rows = sortRows(
    pool.filter((r) => {
      if (filter === 'all') return true;
      if (filter === 'steady') return r.steady === true;
      if (filter === 'today') return r.createdAt >= dayMs;
      return r.createdAt >= weekStart && r.createdAt < weekEnd;
    }),
  );
  if (filter === 'week') {
    // One best row per player, matching the server's weekly board.
    const seen = new Set<string>();
    rows = rows.filter((r) => {
      const key = foldName(r.username);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  const name = foldName(myName.trim());
  const mine = name ? rows.find((r) => foldName(r.username) === name) : undefined;
  let me: BoardMe | null = null;
  if (mine) {
    const info = rankFor(rows, mine.score);
    me = {
      name: mine.username,
      score: mine.score,
      rank: info.rank,
      next: info.next,
      createdAt: mine.createdAt,
      ...(mine.mode ? { mode: mine.mode } : {}),
    };
  }
  return { filter, source, rows: rows.slice(0, BOARD.topRows), poolSize: rows.length, me };
}

/** Build a remote snapshot from the API's already-sorted top 20, total and optional own row. */
function buildRemoteSnapshot(
  rows: BoardRow[],
  total: number,
  filter: BoardFilter,
  myName: string,
  remoteMe?: { username: string; score: number; rank: number; createdAt: number; mode?: BoardMode } | null,
  hidden = false,
): BoardSnapshot {
  const name = foldName(myName.trim());
  let me: BoardMe | null = null;
  if (remoteMe !== undefined) {
    if (remoteMe) {
      me = {
        name: remoteMe.username,
        score: remoteMe.score,
        rank: remoteMe.rank,
        next: nextRankFromRows(rows, remoteMe.rank, remoteMe.score),
        createdAt: remoteMe.createdAt,
        ...(remoteMe.mode ? { mode: remoteMe.mode } : {}),
      };
    }
  } else {
    const index = name ? rows.findIndex((r) => foldName(r.username) === name) : -1;
    if (index >= 0) {
      const mine = rows[index];
      const rank = mine.rank ?? index + 1;
      me = {
        name: mine.username,
        score: mine.score,
        rank,
        next: nextRankFromRows(rows, rank, mine.score),
        createdAt: mine.createdAt,
        ...(mine.mode ? { mode: mine.mode } : {}),
      };
    }
  }
  return {
    filter,
    source: 'remote',
    rows: rows.slice(0, BOARD.topRows),
    poolSize: total,
    me,
    ...(hidden ? { hidden: true } : {}),
  };
}

// ---------------------------------------------------------------------------
// Local provider
// ---------------------------------------------------------------------------

class LocalBoardStore {
  read(): BoardRow[] {
    let out: BoardRow[] = [];
    try {
      const raw = window.localStorage.getItem(STORAGE_KEYS.leaderboard);
      if (!raw) return [];
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      for (const item of parsed) {
        if (!item || typeof item !== 'object') continue;
        const r = item as Record<string, unknown>;
        const name = safeDisplayName(r.username);
        const created = typeof r.createdAt === 'number' && Number.isFinite(r.createdAt) ? r.createdAt : 0;
        const id = typeof r.id === 'string' && r.id.length > 0 ? r.id : `l${created}`;
        const steady = r.steady === true || r.steady === 1;
        const mode = (PUBLIC_MODES as readonly string[]).includes(String(r.mode ?? '')) ? (r.mode as BoardMode) : undefined;
        out.push({ id, username: name, score: clampScore(r.score), level: clampLevel(r.level), createdAt: created, ...(steady ? { steady: true, mode: 'campaign' as const } : {}), ...(mode ? { mode } : {}) });
      }
    } catch {
      out = [];
    }
    return sortRows(out).slice(0, BOARD.localLimit);
  }

  add(entry: BoardRow): void {
    const rows = this.read();
    rows.push(entry);
    const kept = sortRows(rows).slice(0, BOARD.localLimit);
    try {
      window.localStorage.setItem(STORAGE_KEYS.leaderboard, JSON.stringify(kept));
    } catch {
      /* Storage full or blocked: the score just is not kept. */
    }
  }

  /** Remove every local row with this player name (folded compare). */
  removeByName(nameRaw: string): boolean {
    const target = foldName(nameRaw.trim());
    if (!target) return false;
    const rows = this.read();
    const kept = rows.filter((r) => foldName(r.username) !== target);
    if (kept.length === rows.length) return false;
    try {
      window.localStorage.setItem(STORAGE_KEYS.leaderboard, JSON.stringify(kept));
    } catch {
      /* Ignore. */
    }
    return true;
  }

  clear(): void {
    try {
      window.localStorage.setItem(STORAGE_KEYS.leaderboard, '[]');
    } catch {
      /* Ignore. */
    }
  }
}

// ---------------------------------------------------------------------------
// Remote provider (Freebuff Sites Worker + D1, same-origin /api/scores)
// ---------------------------------------------------------------------------

interface ApiRow {
  rank?: unknown;
  name?: unknown;
  score?: unknown;
  mode?: unknown;
  when?: unknown;
  steady?: unknown;
}

interface ApiMeRow {
  username: string;
  score: number;
  rank: number;
  createdAt: number;
  mode?: BoardMode;
}

interface ApiBoard {
  rows: BoardRow[];
  total: number;
  /** Present only when the server returns the player's own weekly row. */
  me?: ApiMeRow | null;
  /** Present only when the requesting player's own name is hidden. */
  hidden?: boolean;
}

interface ApiSubmitResult extends ApiBoard {
  rank: number;
  best: number;
  seasonId?: number;
  seasonScore?: number;
}

interface RunTicket {
  id: string;
  seed: number;
  simVersion: number;
}

class ApiProvider {
  constructor(
    private readonly baseUrl: string,
    private readonly timeoutMs: number,
  ) {}

  private endpoint(): string {
    const base = this.baseUrl.replace(/\/+$/, '');
    return `${base}/api/scores`;
  }

  private startEndpoint(): string {
    const base = this.baseUrl.replace(/\/+$/, '');
    return `${base}/api/runs/start`;
  }

  /** Request one run ticket. Returns null on any failure; callers never wait for it. */
  async startRun(): Promise<RunTicket | null> {
    try {
      const res = await this.request(this.startEndpoint(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: '{}',
      });
      if (!res.ok) return null;
      const data: unknown = await res.json();
      if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
      const raw = data as Record<string, unknown>;
      if (raw.ok === false) return null;
      const value = typeof raw.runId === 'string' ? raw.runId : typeof raw.id === 'string' ? raw.id : '';
      const id = value.trim();
      if (id.length === 0 || id.length > 128) return null;
      const seed = raw.seed;
      const simVersion = raw.simVersion !== undefined ? raw.simVersion : raw.sim_version;
      if (typeof seed !== 'number' || !Number.isInteger(seed)) return null;
      if (typeof simVersion !== 'number' || !Number.isInteger(simVersion)) return null;
      return { id, seed, simVersion };
    } catch {
      return null;
    }
  }

  private async request(url: string, init: RequestInit): Promise<Response> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('offline');
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } finally {
      window.clearTimeout(timer);
    }
  }

  /** Map only the public API fields; reject bad payloads so the caller falls back. */
  private parseBoard(data: unknown): ApiBoard {
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error('leaderboard: bad payload');
    }
    const raw = data as Record<string, unknown>;
    if (!Array.isArray(raw.rows)) throw new Error('leaderboard: bad payload');
    const rows: BoardRow[] = [];
    let index = 0;
    for (const item of raw.rows) {
      index++;
      if (!item || typeof item !== 'object') continue;
      const r = item as ApiRow;
      const name = safeDisplayName(r.name);
      if (typeof r.mode !== 'string' || !(PUBLIC_MODES as readonly string[]).includes(r.mode)) continue;
      const score = validateScore(r.score);
      if (score === null) continue;
      const when = typeof r.when === 'number' && Number.isFinite(r.when) ? Math.trunc(r.when) : 0;
      const rank =
        typeof r.rank === 'number' && Number.isFinite(r.rank) && r.rank > 0 ? Math.trunc(r.rank) : index;
      rows.push({
        id: `r${rank}-${when}-${name}`,
        username: name,
        score,
        level: 1,
        createdAt: when,
        mode: r.mode as BoardMode,
        rank,
        steady: r.steady === true || r.steady === 1 || r.steady === '1' || r.steady === 'true',
      });
    }
    const total =
      typeof raw.total === 'number' && Number.isFinite(raw.total) && raw.total >= 0
        ? Math.trunc(raw.total)
        : rows.length;
    const me = this.parseMe(raw.me);
    return { rows, total, ...(me !== undefined ? { me } : {}), ...(raw.hidden === true ? { hidden: true } : {}) };
  }

  /** Map the player's own weekly row; undefined means the API did not send one. */
  private parseMe(data: unknown): ApiMeRow | null | undefined {
    if (data === undefined) return undefined;
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    const r = data as Record<string, unknown>;
    const username = normalizeUsername(r.name);
    if (!username) return null;
    const score = validateScore(r.score);
    if (score === null) return null;
    const rank =
      typeof r.rank === 'number' && Number.isFinite(r.rank) && r.rank > 0 ? Math.trunc(r.rank) : 0;
    if (rank <= 0) return null;
    const when = typeof r.when === 'number' && Number.isFinite(r.when) ? Math.trunc(r.when) : 0;
    const mode =
      typeof r.mode === 'string' && (PUBLIC_MODES as readonly string[]).includes(r.mode)
        ? (r.mode as BoardMode)
        : undefined;
    return { username, score, rank, createdAt: when, ...(mode ? { mode } : {}) };
  }

  async fetchBoard(filter: BoardFilter, myName = ''): Promise<ApiBoard> {
    const period =
      filter === 'week' ? 'week' : filter === 'today' ? 'today' : filter === 'steady' ? 'steady' : 'all';
    const params = new URLSearchParams({ period });
    const cleanName = normalizeUsername(myName);
    if (cleanName) params.set('name', cleanName);
    const res = await this.request(`${this.endpoint()}?${params.toString()}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`leaderboard GET ${res.status}`);
    return this.parseBoard(await res.json());
  }

  async insert(payload: {
    name: string;
    score: number;
    mode: BoardMode;
    durationMs: number;
    runId?: string;
    seed?: number;
    simVersion?: number;
    steady?: boolean;
  }): Promise<ApiSubmitResult> {
    const body: Record<string, unknown> = {
      name: payload.name,
      score: payload.score,
      mode: payload.mode,
      durationMs: payload.durationMs,
    };
    if (payload.runId) body.runId = payload.runId;
    if (typeof payload.seed === 'number') body.seed = payload.seed;
    if (typeof payload.simVersion === 'number') body.simVersion = payload.simVersion;
    if (payload.steady === true) body.steady = true;
    const res = await this.request(this.endpoint(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`leaderboard POST ${res.status}`);
    const data: unknown = await res.json();
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error('leaderboard: bad submit payload');
    }
    const raw = data as Record<string, unknown>;
    if (raw.ok !== true) throw new Error('leaderboard: submit rejected');
    const board = this.parseBoard(raw);
    const rank =
      typeof raw.rank === 'number' && Number.isFinite(raw.rank) && raw.rank > 0 ? Math.trunc(raw.rank) : 0;
    const best =
      typeof raw.best === 'number' && Number.isFinite(raw.best) && raw.best >= 0
        ? Math.trunc(raw.best)
        : payload.score;
    let seasonId: number | undefined;
    let seasonScore: number | undefined;
    const nested = raw.season ?? raw.currentSeason;
    const nestedObj =
      nested && typeof nested === 'object' && !Array.isArray(nested) ? (nested as Record<string, unknown>) : null;
    const rawId = nestedObj?.id ?? raw.seasonId;
    const rawScore = nestedObj?.score ?? nestedObj?.pts ?? raw.seasonScore;
    if (
      typeof rawId === 'number' &&
      Number.isFinite(rawId) &&
      typeof rawScore === 'number' &&
      Number.isFinite(rawScore) &&
      rawScore >= 0
    ) {
      seasonId = Math.trunc(rawId);
      seasonScore = Math.floor(rawScore);
    }
    return {
      rank,
      best,
      rows: board.rows,
      total: board.total,
      ...(board.hidden === true ? { hidden: true } : {}),
      ...(seasonId !== undefined && seasonScore !== undefined ? { seasonId, seasonScore } : {}),
    };
  }
}

// ---------------------------------------------------------------------------
// Service: one interface over both providers
// ---------------------------------------------------------------------------

export class LeaderboardService {
  private readonly local = new LocalBoardStore();
  private api: ApiProvider | null;
  private lastSubmitAt = 0;
  private lastSubmitKey = '';
  private runTicket: RunTicket | null = null;
  private runSeq = 0;
  private readonly usedRunIds = new Set<string>();
  private readonly runTicketMeta = new Map<string, { seed: number; simVersion: number }>();
  /** Folded names the server marked hidden for this player; filtered from the local fallback too. */
  private readonly hiddenNames = new Set<string>();

  private noteHidden(nameRaw: string, hidden: boolean): void {
    const key = foldName(String(nameRaw ?? '').trim());
    if (!key) return;
    if (hidden) this.hiddenNames.add(key);
    else this.hiddenNames.delete(key);
  }

  /** True when the server has marked this name hidden. */
  isNameHidden(nameRaw: string): boolean {
    const key = foldName(String(nameRaw ?? '').trim());
    return key.length > 0 && this.hiddenNames.has(key);
  }

  private visibleLocalRows(rows: BoardRow[]): BoardRow[] {
    return rows.filter((r) => !this.isNameHidden(r.username));
  }

  constructor(baseUrl = '') {
    this.api = new ApiProvider(baseUrl, BOARD.timeoutMs);
    const saved = readNumber(STORAGE_KEYS.lastSubmit, 0);
    this.lastSubmitAt = Number.isFinite(saved) && saved > 0 ? saved : 0;
  }

  get hasRemote(): boolean {
    return this.api !== null;
  }

  get online(): boolean {
    return typeof navigator === 'undefined' || navigator.onLine !== false;
  }

  /** Point the API client at another base URL at runtime (debugging / tests). null turns it off. */
  setApiBase(baseUrl: string | null): void {
    this.api = baseUrl === null ? null : new ApiProvider(baseUrl.trim(), BOARD.timeoutMs);
  }

  /** Request one run ticket for the current run. Never blocks the run and never retries. */
  startRunTicket(): Promise<string | null> {
    const seq = ++this.runSeq;
    this.runTicket = null;
    if (!this.api || !this.online) return Promise.resolve(null);
    const api = this.api;
    return api
      .startRun()
      .then((ticket) => {
        if (seq === this.runSeq && ticket) this.runTicket = ticket;
        return ticket ? ticket.id : null;
      })
      .catch(() => null);
  }

  /** Take the current run ticket once. Returns undefined when start failed, is slow or already used. */
  takeRunTicket(): string | undefined {
    const ticket = this.runTicket;
    this.runTicket = null;
    this.runSeq++;
    if (!ticket) return undefined;
    this.runTicketMeta.set(ticket.id, { seed: ticket.seed, simVersion: ticket.simVersion });
    if (this.runTicketMeta.size > 8) {
      const oldest = this.runTicketMeta.keys().next().value;
      if (oldest !== undefined) this.runTicketMeta.delete(oldest);
    }
    return ticket.id;
  }

  /** Drop any ticket for the current run (leaving the run, reload, debug reset). */
  clearRunTicket(): void {
    this.runSeq++;
    this.runTicket = null;
  }

  /** Milliseconds until another submit is allowed (0 when ready). */
  rateRemainingMs(now = Date.now()): number {
    const last = Math.max(this.lastSubmitAt, readNumber(STORAGE_KEYS.lastSubmit, 0));
    return Math.max(0, BOARD.rateLimitMs - (now - last));
  }

  resetRateLimit(): void {
    this.lastSubmitAt = 0;
    this.lastSubmitKey = '';
    writeNumber(STORAGE_KEYS.lastSubmit, 0);
  }

  /** Clear the local mirror (debug only). */
  clearLocal(): void {
    this.local.clear();
  }

  /** Remove local rows for one player name. Never touches remote rows. */
  removeLocalByName(name: string): boolean {
    return this.local.removeByName(name);
  }

  private async pool(
    filter: BoardFilter,
    myName = '',
  ): Promise<{
    rows: BoardRow[];
    total: number;
    source: BoardSource;
    failed: boolean;
    me?: ApiMeRow | null;
    hidden?: boolean;
  }> {
    if (this.api) {
      if (this.online) {
        try {
          const result = await this.api.fetchBoard(filter, myName);
          if (myName.trim()) this.noteHidden(myName, result.hidden === true);
          const hidden = result.hidden === true;
          const rows = this.visibleLocalRows(result.rows);
          const me =
            !hidden && result.me && !this.isNameHidden(result.me.username) ? result.me : undefined;
          return {
            rows,
            total: result.total,
            source: 'remote',
            failed: false,
            ...(me !== undefined ? { me } : {}),
            ...(hidden ? { hidden: true } : {}),
          };
        } catch {
          /* Timeout, offline drop or bad payload: fall back to the local board. */
        }
      }
      const rows = this.visibleLocalRows(this.local.read());
      const hidden = this.isNameHidden(myName);
      return { rows, total: rows.length, source: 'local', failed: true, ...(hidden ? { hidden: true } : {}) };
    }
    const rows = this.visibleLocalRows(this.local.read());
    const hidden = this.isNameHidden(myName);
    return { rows, total: rows.length, source: 'local', failed: false, ...(hidden ? { hidden: true } : {}) };
  }

  /** Rows for the board screen. Never rejects. */
  async board(filter: BoardFilter, myName: string): Promise<BoardSnapshot> {
    try {
      const { rows, total, source, failed, me, hidden } = await this.pool(filter, myName);
      const snap =
        source === 'remote'
          ? buildRemoteSnapshot(rows, total, filter, myName, me, hidden === true)
          : buildSnapshot(rows, filter, source, myName);
      if (hidden === true && source === 'local') {
        snap.hidden = true;
        snap.me = null;
      }
      if (failed) snap.failed = true;
      return snap;
    } catch {
      const hidden = this.isNameHidden(myName);
      const snap = buildSnapshot(this.visibleLocalRows(this.local.read()), filter, 'local', myName);
      if (hidden) {
        snap.hidden = true;
        snap.me = null;
      }
      if (this.api) snap.failed = true;
      return snap;
    }
  }

  /** All-time rank of a score. Never rejects. */
  async rankForScore(score: number): Promise<{ rank: number; next: { rank: number; gap: number } | null } | null> {
    const clean = clampScore(score);
    try {
      if (this.api && this.online) {
        try {
          const { rows, total } = await this.api.fetchBoard('all');
          if (total > rows.length && rows.length > 0 && clean <= rows[rows.length - 1].score) {
            // Rank is below the top 20; the API only returns the top 20, so do not guess.
            return null;
          }
          return rankFor(rows, clean);
        } catch {
          /* Fall through to local. */
        }
      }
      return rankFor(this.visibleLocalRows(this.local.read()), clean);
    } catch {
      return null;
    }
  }

  /** Submit one run. One submit per 20 s. Never rejects. */
  async submit(input: {
    username: string;
    score: number;
    level: number;
    mode?: BoardMode;
    createdAt?: number;
    /** Time played in milliseconds. The server caps score by this value. */
    durationMs?: number;
    /** Server run ticket. Used once; omitted when missing or already consumed. */
    runId?: string;
    /** Steady field campaign run. */
    steady?: boolean;
  }): Promise<SubmitOutcome> {
    const nameResult = validateName(input.username);
    if (!nameResult.ok) return { ok: false, reason: 'invalid' };
    const name = nameResult.cleaned;
    const score = clampScore(input.score);
    const level = clampLevel(input.level);
    const now = Date.now();
    const createdAt =
      typeof input.createdAt === 'number' && Number.isFinite(input.createdAt) ? input.createdAt : now;
    const key = `${foldName(name)}|${score}|${level}|${createdAt}`;
    if (key === this.lastSubmitKey) return { ok: false, reason: 'duplicate' };
    if (this.rateRemainingMs(now) > 0) return { ok: false, reason: 'rate' };
    this.lastSubmitAt = now;
    this.lastSubmitKey = key;
    writeNumber(STORAGE_KEYS.lastSubmit, now);

    const mode: BoardMode =
      input.mode && (PUBLIC_MODES as readonly string[]).includes(input.mode) ? input.mode : 'infinite';
    const durationMs =
      typeof input.durationMs === 'number' && Number.isFinite(input.durationMs)
        ? Math.max(0, Math.round(input.durationMs))
        : 0;
    const steady = input.steady === true;
    const localEntry: BoardRow = {
      id: `l${createdAt}-${Math.random().toString(36).slice(2, 8)}`,
      username: name,
      score,
      level,
      createdAt,
      ...(steady ? { steady: true, mode: 'campaign' as const } : {}),
    };
    const rawRunId = typeof input.runId === 'string' ? input.runId.trim() : '';
    const ticketMeta =
      rawRunId.length > 0 && rawRunId.length <= 128 && !this.usedRunIds.has(rawRunId)
        ? this.runTicketMeta.get(rawRunId)
        : undefined;
    const runId = ticketMeta ? rawRunId : undefined;
    if (runId) {
      this.usedRunIds.add(runId);
      this.runTicketMeta.delete(runId);
    }

    if (this.api && this.online) {
      try {
        const result = await this.api.insert({
          name,
          score,
          mode,
          durationMs,
          ...(runId && ticketMeta ? { runId, seed: ticketMeta.seed, simVersion: ticketMeta.simVersion } : {}),
          ...(steady ? { steady: true } : {}),
        });
        this.local.add(localEntry);
        this.noteHidden(name, result.hidden === true);
        const rank = result.rank > 0 ? result.rank : undefined;
        const entry: BoardRow = { ...localEntry, mode, rank };
        const next = rank ? nextRankFromRows(result.rows, rank, score) : null;
        return {
          ok: true,
          source: 'remote',
          entry,
          rank,
          best: result.best,
          next,
          ...(result.hidden === true ? { hidden: true } : {}),
          ...(result.seasonId !== undefined && result.seasonScore !== undefined
            ? { seasonId: result.seasonId, seasonScore: result.seasonScore }
            : {}),
        };
      } catch {
        /* Timeout, offline drop or rejected write: fall back to the local board. */
      }
    }
    // Keep a local copy too, so the board still fills offline or on the fallback.
    this.local.add(localEntry);
    return { ok: true, source: 'local', entry: localEntry };
  }
}

/** Build the service. Default is the same-origin /api/scores route; see config/api.ts. */
export function createLeaderboard(): LeaderboardService {
  return new LeaderboardService(resolveApiBase());
}
