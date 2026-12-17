/**
 * Pure QUICK MATCH reducer. No DOM and no timers: every transition is a
 * function of the previous state and one action, so routing can be unit tested.
 */

import { QUICK } from '../../hosting/leaderboard-rules.js';
import type { QuickMatchJson, QuickResponse } from '../net/quickClient';

export type QuickView =
  | 'menu'
  | 'searching'
  | 'ready'
  | 'racing'
  | 'waiting_rival'
  | 'result'
  | 'rematch_wait'
  | 'bot_race';

export type QuickOutcome = 'win' | 'lose' | 'draw';

export interface QuickBotState {
  seed: number;
  botScore: number;
  botFinalScore: number;
  startedAt: number;
  /** Fixed tier for this match (Quick Match always uses normal). */
  tier?: 'easy' | 'normal';
  /** True after the bot dies; its score is frozen from then on. */
  out?: boolean;
}

export interface QuickState {
  view: QuickView;
  match: QuickMatchJson | null;
  searchingSince: number;
  lookingAgain: boolean;
  timedOut: boolean;
  localScore: number;
  localTMs: number;
  submitted: boolean;
  outcome: QuickOutcome | null;
  rematchClosed: boolean;
  bot: QuickBotState | null;
  error: string;
}

export type QuickAction =
  | { type: 'menu' }
  | { type: 'start_search'; now: number; lookingAgain?: boolean }
  | { type: 'response'; now: number; response: QuickResponse }
  | { type: 'tick'; now: number }
  | { type: 'local_progress'; score: number; tMs: number }
  | { type: 'local_finished'; score: number; tMs: number }
  | { type: 'rematch_wait'; match: QuickMatchJson }
  | { type: 'bot_start'; now: number; seed: number; botFinalScore: number; tier?: 'easy' | 'normal' }
  | { type: 'bot_progress'; score: number; tMs: number; botScore: number; botOut?: boolean }
  | { type: 'bot_finish'; score: number; tMs: number; botScore: number; botOut?: boolean }
  | { type: 'error'; message: string };

export const initialQuickState: QuickState = {
  view: 'menu',
  match: null,
  searchingSince: 0,
  lookingAgain: false,
  timedOut: false,
  localScore: 0,
  localTMs: 0,
  submitted: false,
  outcome: null,
  rematchClosed: false,
  bot: null,
  error: '',
};

export function quickOutcomeFor(match: QuickMatchJson): QuickOutcome | null {
  if (match.winner === 'draw') return 'draw';
  if (match.winner === 'a' || match.winner === 'b') return match.winner === match.you.side ? 'win' : 'lose';
  return null;
}

/** Bar scale: max(1000, ceil(peak / 1000) * 1000). */
export function quickBarScale(youScore: number, rivalScore: number): number {
  const peak = Math.max(0, Number.isFinite(youScore) ? youScore : 0, Number.isFinite(rivalScore) ? rivalScore : 0);
  return Math.max(1000, Math.ceil(peak / 1000) * 1000);
}

export function quickBarFraction(score: number, scale: number): number {
  if (!(scale > 0) || !Number.isFinite(score)) return 0;
  return Math.max(0, Math.min(1, score / scale));
}

function searchingState(state: QuickState, now: number, lookingAgain: boolean, timedOut = false): QuickState {
  return {
    ...initialQuickState,
    view: 'searching',
    match: null,
    searchingSince: lookingAgain ? now : state.view === 'searching' && !state.timedOut ? state.searchingSince : now,
    lookingAgain,
    timedOut,
    error: state.error,
  };
}

/** Route a match object (from join, poll, ready, result or rematch) to a view. */
export function routeQuickMatch(state: QuickState, now: number, match: QuickMatchJson): QuickState {
  // Room matches never show a ready step or countdown. Poll responses from the
  // legacy match endpoint do not carry the room marker, so keep it for the same match.
  if (!match.room && state.match && state.match.matchId === match.matchId && state.match.room) {
    match = {
      ...match,
      room: true,
      noCountdown: true,
      roomCode: state.match.roomCode,
      roundNo: state.match.roundNo,
      rematchCountdown: state.match.rematchCountdown,
      roomOwnerSide: state.match.roomOwnerSide,
      powerUps: state.match.powerUps ?? null,
    };
  }
  if (match.status === 'ready') {
    return {
      ...state,
      view: 'ready',
      match,
      lookingAgain: false,
      timedOut: false,
      localScore: 0,
      localTMs: 0,
      submitted: false,
      outcome: null,
      rematchClosed: false,
      bot: null,
      error: '',
    };
  }

  if (match.status === 'racing') {
    const startsInFuture = !match.noCountdown && match.startAt !== null && now < match.startAt;
    if (startsInFuture) {
      return {
        ...state,
        view: 'ready',
        match,
        lookingAgain: false,
        timedOut: false,
        outcome: null,
        rematchClosed: false,
        bot: null,
        error: '',
      };
    }
    // Only the same match keeps waiting_rival; a friend-room rematch arrives as a
    // brand-new racing match while the old result state still has submitted=true.
    const sameMatch = Boolean(state.match && state.match.matchId === match.matchId);
    if (sameMatch && (state.view === 'waiting_rival' || state.submitted || match.you.finished === 1 || match.you.final === 1)) {
      return {
        ...state,
        view: 'waiting_rival',
        match,
        submitted: true,
        localScore: Math.max(state.localScore, match.you.score),
        localTMs: Math.max(state.localTMs, match.you.tMs),
        outcome: null,
        rematchClosed: false,
        error: '',
      };
    }
    return {
      ...state,
      view: 'racing',
      match,
      lookingAgain: false,
      timedOut: false,
      submitted: sameMatch ? state.submitted : false,
      localScore: sameMatch ? state.localScore : 0,
      localTMs: sameMatch ? state.localTMs : 0,
      outcome: null,
      rematchClosed: false,
      bot: null,
      error: '',
    };
  }

  if (match.status === 'finished') {
    const outcome = quickOutcomeFor(match);
    const rematchClosed = Boolean(match.rematchClosed);
    if (rematchClosed) {
      return {
        ...state,
        view: 'result',
        match,
        outcome,
        submitted: true,
        rematchClosed: true,
        localScore: match.you.score,
        localTMs: match.you.tMs,
        bot: null,
        error: '',
      };
    }
    if (state.view === 'rematch_wait' || match.you.rematch) {
      return {
        ...state,
        view: 'rematch_wait',
        match,
        outcome,
        submitted: true,
        rematchClosed: false,
        localScore: match.you.score,
        localTMs: match.you.tMs,
        bot: null,
        error: '',
      };
    }
    return {
      ...state,
      view: 'result',
      match,
      outcome,
      submitted: true,
      rematchClosed: false,
      localScore: match.you.score,
      localTMs: match.you.tMs,
      bot: null,
      error: '',
    };
  }

  // Abandoned: the survivor is usually requeued by the server and reported as
  // match: null + searching: true; without that, show the offline/retry screen.
  return searchingState(state, now, false, true);
}

/** Apply any quick API response to the reducer state. */
export function applyQuickResponse(state: QuickState, now: number, response: QuickResponse): QuickState {
  if (response.match) return routeQuickMatch(state, now, response.match);
  if (response.searching) return searchingState(state, now, Boolean(response.requeued));
  return searchingState(state, now, false, true);
}

export function quickReducer(state: QuickState, action: QuickAction): QuickState {
  switch (action.type) {
    case 'menu':
      return { ...initialQuickState };
    case 'start_search':
      return searchingState(
        { ...initialQuickState, error: state.error },
        action.now,
        Boolean(action.lookingAgain),
      );
    case 'response':
      return applyQuickResponse(state, action.now, action.response);
    case 'tick': {
      if (state.view !== 'searching' || state.timedOut) return state;
      if (action.now - state.searchingSince >= QUICK.OFFLINE_MS) {
        return { ...state, timedOut: true };
      }
      return state;
    }
    case 'local_progress': {
      if (state.view !== 'racing' && state.view !== 'ready') return state;
      const tMs = Math.max(state.localTMs, Math.max(0, Math.floor(action.tMs)));
      const score = Math.max(state.localScore, Math.max(0, Math.floor(action.score)));
      return { ...state, localScore: score, localTMs: tMs };
    }
    case 'local_finished': {
      if (state.view !== 'racing' && state.view !== 'waiting_rival') return state;
      const tMs = Math.max(state.localTMs, Math.max(0, Math.floor(action.tMs)));
      const score = Math.max(state.localScore, Math.max(0, Math.floor(action.score)));
      return { ...state, view: 'waiting_rival', submitted: true, localScore: score, localTMs: tMs };
    }
    case 'rematch_wait': {
      if (action.match.status !== 'finished') return routeQuickMatch(state, 0, action.match);
      return {
        ...state,
        view: action.match.rematchClosed ? 'result' : 'rematch_wait',
        match: action.match,
        rematchClosed: Boolean(action.match.rematchClosed),
        outcome: quickOutcomeFor(action.match),
        submitted: true,
        localScore: action.match.you.score,
        localTMs: action.match.you.tMs,
        bot: null,
        error: '',
      };
    }
    case 'bot_start': {
      return {
        ...initialQuickState,
        view: 'bot_race',
        bot: {
          seed: action.seed,
          botScore: 0,
          botFinalScore: Math.max(0, Math.floor(action.botFinalScore)),
          startedAt: action.now,
          tier: action.tier === 'easy' ? 'easy' : 'normal',
          out: false,
        },
        error: state.error,
      };
    }
    case 'bot_progress': {
      if (state.view !== 'bot_race' || !state.bot) return state;
      const wasOut = Boolean(state.bot.out);
      const frozen = Math.max(0, Math.floor(state.bot.botScore));
      const nextBotScore = wasOut ? frozen : Math.max(0, Math.floor(action.botScore));
      return {
        ...state,
        localScore: Math.max(0, Math.floor(action.score)),
        localTMs: Math.max(0, Math.floor(action.tMs)),
        bot: {
          ...state.bot,
          botScore: nextBotScore,
          botFinalScore: state.bot.botFinalScore,
          out: wasOut || Boolean(action.botOut),
        },
      };
    }
    case 'bot_finish': {
      if (state.view !== 'bot_race' || !state.bot) return state;
      const my = Math.max(0, Math.floor(action.score));
      const frozen = Math.max(0, Math.floor(state.bot.botScore));
      // A bot that is out keeps the score it had at death; no late score changes.
      const rival = state.bot.out ? frozen : Math.max(0, Math.floor(action.botScore));
      const outcome: QuickOutcome = my > rival ? 'win' : my < rival ? 'lose' : 'draw';
      return {
        ...state,
        view: 'result',
        outcome,
        submitted: true,
        localScore: my,
        localTMs: Math.max(0, Math.floor(action.tMs)),
        bot: {
          ...state.bot,
          botScore: rival,
          botFinalScore: rival,
          out: Boolean(state.bot.out || action.botOut),
        },
        rematchClosed: false,
      };
    }
    case 'error':
      return { ...state, error: action.message };
    default:
      return state;
  }
}
