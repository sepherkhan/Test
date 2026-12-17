export type BoardMode = 'infinite' | 'campaign' | 'duel';

export const NAME_MAX: number;
export const NAME_MIN: number;
export const DEFAULT_NAME: string;
export const LEET: Readonly<Record<string, string>>;
export const RESERVED: readonly string[];
export const BLOCKED: readonly string[];
export const SCORE_MAX: number;
export type NameCode = 'ok' | 'empty' | 'too_long' | 'bad_char' | 'blocked';
export interface NameValidation {
  ok: boolean;
  cleaned: string;
  code: NameCode;
}
export function stripBadChars(raw: unknown): string;
export function countCodePoints(s: unknown): number;
export function foldName(s: unknown): string;
export function validateName(raw: unknown): NameValidation;
export function isValidName(raw: unknown): boolean;
export function safeDisplayName(raw: unknown): string;
export const SERVER_RATE_LIMIT_MS: number;
export const WEEK_MS: number;
export const WEEK_EPOCH_MS: number;
export function weekWindow(ms: number): { start: number; end: number } | null;
export const LEADERBOARD_MAX_SCORE_PER_SEC: number;
export const LEADERBOARD_SCORE_BUFFER: number;
export const LEADERBOARD_MAX_DURATION_MS: number;
export const RUN_CAP: number;
export function maxLeaderboardScoreAt(durationMs: number): number;
export function validateDuration(raw: unknown): number | null;
export const MAX_SCORE_PER_SEC: number;
export const QUICK_SCORE_BUFFER: number;
export const QUICK: {
  readonly PLAYER_ID_RE: RegExp;
  readonly MATCH_ID_RE: RegExp;
  readonly QUEUE_TTL_MS: number;
  readonly QUEUE_TOUCH_MS: number;
  readonly READY_TIMEOUT_MS: number;
  readonly COUNTDOWN_MS: number;
  readonly MATCH_MS: number;
  readonly GRACE_MS: number;
  readonly OFFLINE_MS: number;
  readonly PROGRESS_INTERVAL_MS: number;
  readonly PROGRESS_MIN_GAP_MS: number;
  readonly TIME_SLACK_MS: number;
  readonly MAX_TIME_MS: number;
  readonly MAX_SCORE_PER_SEC: number;
  readonly SCORE_BUFFER: number;
};
export function normalizePlayerId(raw: unknown): string | null;
export function normalizeMatchId(raw: unknown): string | null;
export function maxScoreAt(tMs: number): number;
export const KNOWN_MODES: readonly BoardMode[];
export const PUBLIC_MODES: readonly BoardMode[];

export function isBlockedName(name: string): boolean;
export function normalizeUsername(raw: unknown): string | null;
export function usernameError(raw: unknown): string;
export function validateScore(raw: unknown): number | null;
export function validateMode(raw: unknown): BoardMode | null;
export function validateSubmission(
  input: unknown,
):
  | { ok: true; value: { name: string; score: number; mode: BoardMode; durationMs: number } }
  | { ok: false; field: 'body' | 'name' | 'score' | 'mode' | 'duration'; code?: string };
