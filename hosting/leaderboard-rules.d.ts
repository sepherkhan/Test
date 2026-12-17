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

export const ROOM_CODE_ALPHABET: string;
export const ROOM_CODE_LENGTH: number;
export const ROOM_CODE_RE: RegExp;
export const ROOM_BOT_WAIT_MS: number;
export const ROOM_BOT_TIERS: readonly ('none' | 'easy' | 'normal')[];
export const ROOM_DEFAULT_BOT_TIER: 'normal';
export function normalizeRoomBotTier(raw: unknown): 'none' | 'easy' | 'normal';
export const ROOM_TTL_MS: number;
export const ROOM_CLOSED_TTL_MS: number;
export const DUEL_SCHEDULE: {
  readonly firstTimesMs: readonly number[];
  readonly intervalMs: number;
  readonly slowTimeLagMs: number;
  readonly slowTimeDurationMs: number;
  readonly startDelayMs: number;
  readonly matchMs: number;
  readonly graceMs: number;
};
export const DUEL_POWERUP_TIMES_MS: readonly number[];
export const DUEL_POWERUP_INTERVAL_MS: number;
export const DUEL_SLOW_TIME_LAG_MS: number;
export const DUEL_SLOW_TIME_DURATION_MS: number;
export const DUEL_START_DELAY_MS: number;
export function normalizeRoomCodeInput(raw: unknown): string;
export function isValidRoomCode(raw: unknown): boolean;
export function generateRoomCode(cryptoImpl?: { getRandomValues?: (bytes: Uint8Array) => void } | null): string;
export function duelPowerupTimes(startAtMs: number, matchMs?: number): number[];
export function duelPowerupSchedule(startAtMs: number, matchMs?: number): Array<{ index: number; at: number; offsetMs: number; kind: string; color: string; durationMs: number; cooldownMs: number }>;
export const DUEL_POWERUP_FIRST_TIMES_MS: readonly number[];
export const DUEL_POWERUP_FIRST_MS: number;
export const DUEL_POWERUP_GAP_MS: number;
export const DUEL_POWERUP_EARLY_MS: number;
export const DUEL_POWERUP_WAITING_MS: number;
export const DUEL_POWERUP_MATCH_MS: number;
export const DUEL_POWERUP_HUD_HEIGHT_PX: number;
export const DUEL_POWERUP_ORDER: readonly ['shield', 'blink', 'slow', 'surge'];
export const DUEL_POWERUPS: Readonly<Record<string, {
  kind: string;
  key: string;
  color: string;
  rgb: string;
  durationMs: number;
  cooldownMs: number;
  maxHazards: number;
  hazardSpeed: number;
  scoreFactor: number;
  startLagMs: number;
  onePerSlot: boolean;
}>>;
export function duelPowerForSlot(index: number): string;
export function duelSlotAt(startAtMs: number, index: number): number;
export function duelSlotCountdownSec(startAtMs: number, index: number, serverNowMs: number): number;
export function duelHudTiming(startAtMs: number, serverNowMs: number, matchMs?: number): Record<string, any>;
export function duelPowerEffectWindow(kind: string, confirmAtMs: number): { startsAt: number; endsAt: number };
export function duelCooldownRemainingMs(kind: string, lastUsedAtMs: number | null, serverNowMs: number): number;
export function duelActiveEffect(uses: unknown[], serverNowMs: number): Record<string, any> | null;
export function evaluateDuelPowerUse(input: Record<string, any>): Record<string, any>;
export function duelSeatPowerState(input: Record<string, any>): Record<string, any>;
export function buildDuelPowerState(input: Record<string, any>): Record<string, any>;
export function duelBaseScoreForTime(ms: number): number;
export function duelAcceptedScore(tMs: number, startAtMs: number | null, uses: unknown[]): number;
export function duelBlinkEndsNow(kind: string, hazardsSkipped: number): boolean;
