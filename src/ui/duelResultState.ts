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

export type DuelResultModel =
  | { status: 'pending' }
  | {
      status: 'result';
      outcome: DuelResultOutcome;
      word: string;
      rows: [DuelResultRow, DuelResultRow];
      rematchClosed: boolean;
      rematchWaiting: boolean;
    };

const EMPTY_SCORE = 0;

/** Server scores are whole, non-negative integers; anything else displays as 0. */
export function duelResultScore(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return EMPTY_SCORE;
  return Math.floor(n);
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

/** Fixed labels: You for this seat, real name for a person, Computer 电脑玩家 for a bot. */
export function duelResultOpponentName(name: string | null | undefined, locale: Locale = 'en'): string {
  if (isDuelComputerName(name)) return t('duel.stationComputer', 'en');
  const clean = String(name ?? '').trim();
  return clean || t('duel.opponent', locale);
}

/** Build the result card model from a server match object. */
export function duelResultFromMatch(
  match: QuickMatchJson | null | undefined,
  locale: Locale = 'en',
): DuelResultModel {
  if (!match || match.status !== 'finished') return { status: 'pending' };
  const youScore = duelResultScore(match.you?.score);
  const opponentScore = duelResultScore(match.opponent?.score);
  const outcome = duelResultOutcome(match.winner, match.you.side, youScore, opponentScore);
  const bot = isDuelComputerName(match.opponent?.name);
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
    rematchClosed: Boolean(match.rematchClosed),
    rematchWaiting: match.you?.rematch === true,
  };
}

/**
 * Resolve the current quick/duel state to the result card model.
 * A live match is pending until the server returns status 'finished'.
 * A local computer-player race has no server match, so its locked bot finish is used.
 */
export function duelResultFromQuickState(state: QuickState, locale: Locale = 'en'): DuelResultModel {
  if (state.match) return duelResultFromMatch(state.match, locale);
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
          name: t('duel.stationComputer', 'en'),
          score: opponentScore,
          bot: true,
        },
      ],
      rematchClosed: false,
      rematchWaiting: false,
    };
  }
  return { status: 'pending' };
}
