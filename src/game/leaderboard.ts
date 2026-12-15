/**
 * Leaderboard module: shared top-20 scores with one interface and two providers.
 *
 * - Remote provider: Supabase REST (`/rest/v1/scores`), enabled when
 *   VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are set at build time.
 * - Local provider: keeps the top 50 in localStorage (`neonDodge.leaderboard`).
 *   Used when the env vars are missing, when the browser is offline, or when a
 *   request fails or takes longer than 2.5 s.
 *
 * Nothing here throws to the caller: every failure falls back silently.
 */

import { STORAGE_KEYS } from './config';
import { readNumber, writeNumber } from './storage';

export type BoardFilter = 'all' | 'today';
export type BoardSource = 'remote' | 'local';

export interface BoardRow {
  id: string;
  username: string;
  score: number;
  level: number;
  /** Milliseconds since the epoch. */
  createdAt: number;
}

export interface BoardMe {
  name: string;
  score: number;
  rank: number;
  /** Next rank to climb to and how many points it takes (1 to pass it). */
  next: { rank: number; gap: number } | null;
}

export interface BoardSnapshot {
  filter: BoardFilter;
  source: BoardSource;
  /** Top 20 rows for the filter. */
  rows: BoardRow[];
  /** How many valid rows were available for this filter. */
  poolSize: number;
  me: BoardMe | null;
}

export interface SubmitOutcome {
  ok: boolean;
  reason?: 'rate' | 'invalid' | 'duplicate';
  source?: BoardSource;
  entry?: BoardRow;
}

export const BOARD = {
  usernameMax: 12,
  topRows: 20,
  localLimit: 50,
  /** Rows fetched from the remote board so a rank can be found outside the top 20. */
  remotePool: 200,
  rateLimitMs: 20_000,
  timeoutMs: 2_500,
  maxScore: 9_999_999,
  maxLevel: 6,
} as const;

const USERNAME_RE = /^[A-Za-z0-9_]+$/;

/** Tiny word list. Compared against whole underscore-separated tokens only. */
const BLOCKED_WORDS = [
  'arse',
  'ass',
  'asshole',
  'bastard',
  'bitch',
  'bollocks',
  'cock',
  'cunt',
  'dick',
  'fag',
  'faggot',
  'fuck',
  'fucker',
  'fucking',
  'nigga',
  'nigger',
  'penis',
  'piss',
  'prick',
  'pussy',
  'rape',
  'shit',
  'slut',
  'tit',
  'tits',
  'twat',
  'vagina',
  'wank',
  'whore',
];

const LEET: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  '$': 's',
  '!': 'i',
};

function unleet(text: string): string {
  let out = '';
  for (const ch of text) out += LEET[ch] ?? ch;
  return out;
}

/** True when a name contains a blocked word as a whole token (or the whole name). */
export function isBlockedName(name: string): boolean {
  const lower = name.toLowerCase();
  const tokens = lower.split('_').filter(Boolean);
  for (const token of tokens) {
    const raw = token.replace(/[^a-z]/g, '');
    const plain = unleet(token).replace(/[^a-z]/g, '');
    if (BLOCKED_WORDS.includes(raw) || BLOCKED_WORDS.includes(plain)) return true;
  }
  const whole = lower.replace(/_/g, '');
  const wholeRaw = whole.replace(/[^a-z]/g, '');
  const wholeLeet = unleet(whole).replace(/[^a-z]/g, '');
  return BLOCKED_WORDS.includes(wholeRaw) || BLOCKED_WORDS.includes(wholeLeet);
}

/** Trim and validate a username. Returns the clean name or null. */
export function normalizeUsername(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > BOARD.usernameMax) return null;
  if (!USERNAME_RE.test(trimmed)) return null;
  if (isBlockedName(trimmed)) return null;
  return trimmed;
}

/** User-facing error for a name field. Empty string means the name is fine. */
export function usernameError(raw: unknown): string {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (text.length === 0) return 'Type a name first.';
  if (text.length > BOARD.usernameMax) return 'Max 12 characters.';
  if (!USERNAME_RE.test(text)) return 'Letters, numbers and _ only.';
  if (isBlockedName(text)) return 'Pick another name.';
  return '';
}

export function clampScore(value: unknown): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : 0;
  return Math.max(0, Math.min(BOARD.maxScore, n));
}

export function clampLevel(value: unknown): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : 1;
  return Math.max(1, Math.min(BOARD.maxLevel, n));
}

/** Local midnight of today as an ISO string (for the "Today" filter). */
export function startOfTodayIso(now = Date.now()): string {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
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
  const rows = sortRows(pool.filter((r) => filter === 'all' || r.createdAt >= dayMs));
  const name = myName.trim().toLowerCase();
  const mine = name ? rows.find((r) => r.username.toLowerCase() === name) : undefined;
  let me: BoardMe | null = null;
  if (mine) {
    const info = rankFor(rows, mine.score);
    me = { name: mine.username, score: mine.score, rank: info.rank, next: info.next };
  }
  return { filter, source, rows: rows.slice(0, BOARD.topRows), poolSize: rows.length, me };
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
        const name = normalizeUsername(r.username);
        if (!name) continue;
        const created = typeof r.createdAt === 'number' && Number.isFinite(r.createdAt) ? r.createdAt : 0;
        const id = typeof r.id === 'string' && r.id.length > 0 ? r.id : `l${created}`;
        out.push({ id, username: name, score: clampScore(r.score), level: clampLevel(r.level), createdAt: created });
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

  /** Remove every local row with this player name (case-insensitive). */
  removeByName(nameRaw: string): boolean {
    const target = nameRaw.trim().toLowerCase();
    if (!target) return false;
    const rows = this.read();
    const kept = rows.filter((r) => r.username.toLowerCase() !== target);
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
// Remote provider (Supabase REST)
// ---------------------------------------------------------------------------

interface RemoteRow {
  id?: unknown;
  username?: unknown;
  score?: unknown;
  level?: unknown;
  created_at?: unknown;
}

class RemoteProvider {
  constructor(
    private readonly baseUrl: string,
    private readonly anonKey: string,
    private readonly timeoutMs: number,
  ) {}

  private endpoint(path: string): string {
    return `${this.baseUrl.replace(/\/+$/, '')}/rest/v1/${path}`;
  }

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    return {
      apikey: this.anonKey,
      Authorization: `Bearer ${this.anonKey}`,
      Accept: 'application/json',
      ...extra,
    };
  }

  private async request(url: string, init: RequestInit): Promise<Response> {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } finally {
      window.clearTimeout(timer);
    }
  }

  async fetchRows(filter: BoardFilter): Promise<BoardRow[]> {
    const params = new URLSearchParams();
    params.set('select', 'id,username,score,level,created_at');
    params.set('order', 'score.desc,created_at.asc');
    params.set('limit', String(BOARD.remotePool));
    if (filter === 'today') params.set('created_at', `gte.${startOfTodayIso()}`);
    const res = await this.request(this.endpoint(`scores?${params.toString()}`), {
      method: 'GET',
      headers: this.headers(),
    });
    if (!res.ok) throw new Error(`leaderboard GET ${res.status}`);
    const data: unknown = await res.json();
    if (!Array.isArray(data)) throw new Error('leaderboard: bad payload');
    const rows: BoardRow[] = [];
    for (const item of data) {
      const r = (item ?? {}) as RemoteRow;
      const name = normalizeUsername(r.username);
      if (!name) continue;
      const created = typeof r.created_at === 'string' ? Date.parse(r.created_at) : NaN;
      rows.push({
        id: String(r.id ?? ''),
        username: name,
        score: clampScore(r.score),
        level: clampLevel(r.level),
        createdAt: Number.isFinite(created) ? created : 0,
      });
    }
    return sortRows(rows);
  }

  async insert(entry: BoardRow): Promise<void> {
    const res = await this.request(this.endpoint('scores'), {
      method: 'POST',
      headers: this.headers({ 'Content-Type': 'application/json', Prefer: 'return=minimal' }),
      body: JSON.stringify({ username: entry.username, score: entry.score, level: entry.level }),
    });
    if (!res.ok) throw new Error(`leaderboard POST ${res.status}`);
  }
}

// ---------------------------------------------------------------------------
// Service: one interface over both providers
// ---------------------------------------------------------------------------

export class LeaderboardService {
  private readonly local = new LocalBoardStore();
  private remote: RemoteProvider | null;
  private lastSubmitAt = 0;
  private lastSubmitKey = '';

  constructor(url = '', anonKey = '') {
    this.remote = url && anonKey ? new RemoteProvider(url, anonKey, BOARD.timeoutMs) : null;
    const saved = readNumber(STORAGE_KEYS.lastSubmit, 0);
    this.lastSubmitAt = Number.isFinite(saved) && saved > 0 ? saved : 0;
  }

  get hasRemote(): boolean {
    return this.remote !== null;
  }

  get online(): boolean {
    return typeof navigator === 'undefined' || navigator.onLine !== false;
  }

  /** Point at a remote backend at runtime (debugging / tests). Empty strings turn it off. */
  setRemote(url: string, anonKey: string): void {
    const u = url.trim();
    const k = anonKey.trim();
    this.remote = u && k ? new RemoteProvider(u, k, BOARD.timeoutMs) : null;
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

  private async pool(filter: BoardFilter): Promise<{ rows: BoardRow[]; source: BoardSource }> {
    if (this.remote && this.online) {
      try {
        const rows = await this.remote.fetchRows(filter);
        return { rows, source: 'remote' };
      } catch {
        /* Timeout, offline drop or bad payload: fall back to the local board. */
      }
    }
    return { rows: this.local.read(), source: 'local' };
  }

  /** Rows for the board screen. Never rejects. */
  async board(filter: BoardFilter, myName: string): Promise<BoardSnapshot> {
    try {
      const { rows, source } = await this.pool(filter);
      return buildSnapshot(rows, filter, source, myName);
    } catch {
      return buildSnapshot([], filter, 'local', myName);
    }
  }

  /** All-time rank of a score. Never rejects. */
  async rankForScore(score: number): Promise<{ rank: number; next: { rank: number; gap: number } | null } | null> {
    try {
      const { rows } = await this.pool('all');
      return rankFor(rows, clampScore(score));
    } catch {
      return null;
    }
  }

  /** Submit one run. One submit per 20 s. Never rejects. */
  async submit(input: { username: string; score: number; level: number; createdAt?: number }): Promise<SubmitOutcome> {
    const name = normalizeUsername(input.username);
    if (!name) return { ok: false, reason: 'invalid' };
    const score = clampScore(input.score);
    const level = clampLevel(input.level);
    const now = Date.now();
    const createdAt =
      typeof input.createdAt === 'number' && Number.isFinite(input.createdAt) ? input.createdAt : now;
    const key = `${name.toLowerCase()}|${score}|${level}|${createdAt}`;
    if (key === this.lastSubmitKey) return { ok: false, reason: 'duplicate' };
    if (this.rateRemainingMs(now) > 0) return { ok: false, reason: 'rate' };
    this.lastSubmitAt = now;
    this.lastSubmitKey = key;
    writeNumber(STORAGE_KEYS.lastSubmit, now);

    const entry: BoardRow = {
      id: `l${createdAt}-${Math.random().toString(36).slice(2, 8)}`,
      username: name,
      score,
      level,
      createdAt,
    };

    let source: BoardSource = 'local';
    if (this.remote && this.online) {
      try {
        await this.remote.insert(entry);
        source = 'remote';
      } catch {
        source = 'local';
      }
    }
    // Keep a local copy too, so the board still fills when offline or on the fallback.
    this.local.add(entry);
    return { ok: true, source, entry };
  }
}

/** Build the service from the Vite env vars. Empty or missing values = local board. */
export function createLeaderboard(): LeaderboardService {
  const url = typeof import.meta.env.VITE_SUPABASE_URL === 'string' ? import.meta.env.VITE_SUPABASE_URL.trim() : '';
  const key =
    typeof import.meta.env.VITE_SUPABASE_ANON_KEY === 'string' ? import.meta.env.VITE_SUPABASE_ANON_KEY.trim() : '';
  return new LeaderboardService(url, key);
}
