/**
 * Pure DUEL RESULT model. No DOM and no timers.
 *
 * The server match object is the only source of accepted scores and winner.
 * Local run scores, optimistic values and client edits never enter this model.
 * Before a finished server match arrives, the model is the pending state.
 */

import { t, type Locale } from '../game/strings';
import type { QuickMatchJson } from '../net/quickClient';
import type { QuickState } from './quickState';

export type DuelResultOutcome = 'win' | 'lose' | 'tie';

export interface DuelResultRow {
  key: 'you' | 'opponent';
  name: string;
  score: number;
  bot: boolean;
}

export type DuelRematchRole = 'none' | 'owner' | 'guest';

export interface DuelResultRematchOptions {
  starting?: boolean;
  closed?: boolean;
}

export type DuelResultModel =
  | { status: 'pending' }
  | {
      status: 'result';
      outcome: DuelResultOutcome;
      word: string;
      rows: [DuelResultRow, DuelResultRow];
      rematchClosed: boolean;
      rematchWaiting: boolean;
      rematchRole: DuelRematchRole;
      rematchStarting: boolean;
    };

const EMPTY_SCORE = 0;

/** Server scores are whole, non-negative integers; anything else displays as 0. */
export function duelResultScore(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return EMPTY_SCORE;
  return Math.floor(n);
}

/** True for a real two-player friend room (never Quick Match and never a bot seat). */
export function isDuelFriendRoomMatch(match: QuickMatchJson | null | undefined): boolean {
  if (!match || !match.room) return false;
  if (match.roomBot) return false;
  return !isDuelComputerName(match.opponent?.name);
}

/** Owner sees REMATCH, guest sees WAITING, Quick Match and bot rooms see no rematch control. */
export function duelRematchRoleForMatch(match: QuickMatchJson | null | undefined): DuelRematchRole {
  if (!isDuelFriendRoomMatch(match)) return 'none';
  if (match?.you?.side === 'a') return 'owner';
  if (match?.you?.side === 'b') return 'guest';
  return 'none';
}

/** Live countdown text (3, 2, 1) from the server startAt; null once the round can start. */
export function duelRematchCountdownLabel(
  startAt: number | null | undefined,
  now: number,
  matchMs = 3_000,
): string | null {
  if (typeof startAt !== 'number' || !Number.isFinite(startAt) || !Number.isFinite(now)) return null;
  const left = startAt - now;
  if (left <= 0) return null;
  const step = Math.max(1, Math.floor(matchMs / 3));
  const sec = Math.min(3, Math.max(1, Math.ceil(left / step)));
  return String(sec);
}

/** True when the server labels the opponent as a computer player. */
export function isDuelComputerName(name: string | null | undefined): boolean {
  const clean = String(name ?? '').trim().toLowerCase();
  return clean === 'computer' || clean === 'computer 电脑玩家';
}

export function duelResultWordKey(outcome: DuelResultOutcome): 'duel.win' | 'duel.lose' | 'duel.tie' {
  if (outcome === 'win') return 'duel.win';
  if (outcome === 'lose') return 'duel.lose';
  return 'duel.tie';
}

export function duelResultWord(outcome: DuelResultOutcome, locale: Locale = 'en'): string {
  return t(duelResultWordKey(outcome), locale);
}

/**
 * Equal accepted scores are always a TIE: no coin flip, sudden death or tiebreak.
 * When scores differ, the server winner picks win or lose for this seat.
 */
export function duelResultOutcome(
  winner: QuickMatchJson['winner'],
  youSide: QuickMatchJson['you']['side'],
  youScore: number,
  opponentScore: number,
): DuelResultOutcome {
  if (youScore === opponentScore) return 'tie';
  if (winner === 'draw') return 'tie';
  if (winner === 'a' || winner === 'b') return winner === youSide ? 'win' : 'lose';
  return youScore > opponentScore ? 'win' : 'lose';
}

/** Fixed labels: You / 你 for this seat, real name for a person, Computer / 电脑玩家 for a bot. */
export function duelResultOpponentName(name: string | null | undefined, locale: Locale = 'en'): string {
  if (isDuelComputerName(name)) return t('duel.stationComputer', locale);
  const clean = String(name ?? '').trim();
  return clean || t('first.name.default', locale);
}

/** Build the result card model from a server match object. */
export function duelResultFromMatch(
  match: QuickMatchJson | null | undefined,
  locale: Locale = 'en',
  rematchOptions: DuelResultRematchOptions = {},
): DuelResultModel {
  if (!match || match.status !== 'finished') return { status: 'pending' };
  const youScore = duelResultScore(match.you?.score);
  const opponentScore = duelResultScore(match.opponent?.score);
  const outcome = duelResultOutcome(match.winner, match.you.side, youScore, opponentScore);
  const bot = isDuelComputerName(match.opponent?.name) || Boolean(match.roomBot);
  const rematchRole = duelRematchRoleForMatch(match);
  const rematchClosed = Boolean(match.rematchClosed) || rematchOptions.closed === true;
  return {
    status: 'result',
    outcome,
    word: duelResultWord(outcome, locale),
    rows: [
      {
        key: 'you',
        name: t('duel.you', locale),
        score: youScore,
        bot: false,
      },
      {
        key: 'opponent',
        name: duelResultOpponentName(match.opponent?.name, locale),
        score: opponentScore,
        bot,
      },
    ],
    rematchClosed,
    rematchWaiting: match.you?.rematch === true,
    rematchRole,
    rematchStarting: rematchRole === 'owner' && rematchOptions.starting === true && !rematchClosed,
  };
}

/**
 * Resolve the current quick/duel state to the result card model.
 * A live match is pending until the server returns status 'finished'.
 * A local computer-player race has no server match, so its locked bot finish is used.
 */
export function duelResultFromQuickState(
  state: QuickState,
  locale: Locale = 'en',
  rematchOptions: DuelResultRematchOptions = {},
): DuelResultModel {
  if (state.match) return duelResultFromMatch(state.match, locale, rematchOptions);
  if (state.view === 'result' && state.bot) {
    const youScore = duelResultScore(state.localScore);
    const opponentScore = duelResultScore(state.bot.botFinalScore);
    const outcome: DuelResultOutcome =
      youScore === opponentScore
        ? 'tie'
        : state.outcome === 'win'
          ? 'win'
          : state.outcome === 'lose'
            ? 'lose'
            : youScore > opponentScore
              ? 'win'
              : 'lose';
    return {
      status: 'result',
      outcome,
      word: duelResultWord(outcome, locale),
      rows: [
        {
          key: 'you',
          name: t('duel.you', locale),
          score: youScore,
          bot: false,
        },
        {
          key: 'opponent',
          name: t('duel.stationComputer', locale),
          score: opponentScore,
          bot: true,
        },
      ],
      rematchClosed: false,
      rematchWaiting: false,
      rematchRole: 'none',
      rematchStarting: false,
    };
  }
  return { status: 'pending' };
}
