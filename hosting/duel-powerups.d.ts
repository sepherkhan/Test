export const DUEL_POWERUP_ORDER: readonly ['shield', 'blink', 'slow', 'surge'];
export const DUEL_POWERUP_FIRST_TIMES_MS: readonly number[];
export const DUEL_POWERUP_FIRST_MS: number;
export const DUEL_POWERUP_GAP_MS: number;
export const DUEL_POWERUP_EARLY_MS: number;
export const DUEL_POWERUP_WAITING_MS: number;
export const DUEL_POWERUP_MATCH_MS: number;
export const DUEL_POWERUP_HUD_HEIGHT_PX: number;
export const DUEL_POWERUPS: Readonly<
  Record<
    string,
    {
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
    }
  >
>;
export function duelPowerupSchedule(startAtMs: number, matchMs?: number): Array<Record<string, any>>;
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
