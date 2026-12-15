/**
 * Shared run wrapper around the deterministic 60 Hz duelSim, used by QUICK MATCH
 * and DUEL A FRIEND.
 *
 * Both players run the same seed. The sim owns the seeded power-up schedule and
 * mechanic timeline for this player's field. QUICK MATCH also accumulates points with
 * the real Infinite survival scoring rules (SCORING constants + level/stage
 * multipliers from spawner.ts), multiplied by 2 while Double Points is active.
 * DUEL A FRIEND uses only the deterministic sim state and survival centiseconds.
 * MAX_SCORE_PER_SEC in hosting/leaderboard-rules.js is measured from the same curve.
 */

import { SCORING } from './config';
import { DUEL, createQuickDuelState, stepDuel, type DuelInput, type DuelSimState } from './duelSim';
import { quickPowerScoreMultiplier } from './quickPowerups';
import { infiniteMultiplierFor, levelFor } from './spawner';

export type QuickRunMode = 'running' | 'dead' | 'max';

export interface QuickRun {
  sim: DuelSimState;
  /** Floating survival score, accumulated with the real scoring rules. */
  score: number;
  finished: boolean;
  reason: QuickRunMode;
}

/** One-second survival scoring rate at timeSec, matching GameEngine.scoreMultiplier. */
export function quickScoreRateAt(timeSec: number): number {
  const t = Math.max(0, Math.min(DUEL.maxSteps / DUEL.stepHz, timeSec));
  const level = levelFor(t);
  const levelMultiplier = infiniteMultiplierFor(t);
  return (SCORING.baseRate + SCORING.ratePerLevel * (level - 1)) * levelMultiplier;
}

/** Deterministic score after exactly ms milliseconds of survival (used by the local bot). */
export function quickScoreForTime(ms: number): number {
  const steps = Math.max(0, Math.min(DUEL.maxSteps, Math.floor((ms / 1000) * DUEL.stepHz + 1e-9)));
  let score = 0;
  for (let i = 1; i <= steps; i++) {
    const t = i / DUEL.stepHz;
    score += quickScoreRateAt(t) / DUEL.stepHz;
  }
  return Math.max(0, Math.floor(score));
}

export function createQuickRun(seed: number): QuickRun {
  return { sim: createQuickDuelState(seed), score: 0, finished: false, reason: 'running' };
}

/** Step one fixed 60 Hz step and add survival score with the real scoring rules. */
export function stepQuickRun(run: QuickRun, input: DuelInput): QuickRun {
  if (run.finished || run.sim.mode !== 'running') {
    run.finished = true;
    run.reason = run.sim.mode === 'max' ? 'max' : 'dead';
    return run;
  }
  if (run.sim.step >= DUEL.maxSteps) {
    run.sim.mode = 'max';
    run.finished = true;
    run.reason = 'max';
    return run;
  }
  stepDuel(run.sim, input);
  const t = Math.min(DUEL.maxSteps / DUEL.stepHz, run.sim.step / DUEL.stepHz);
  const multiplier = run.sim.quick ? quickPowerScoreMultiplier(run.sim.quick.powerups) : 1;
  run.score += (quickScoreRateAt(t) * multiplier) / DUEL.stepHz;
  if (run.sim.mode !== 'running') {
    run.finished = true;
    run.reason = run.sim.mode === 'max' ? 'max' : 'dead';
  } else if (run.sim.step >= DUEL.maxSteps) {
    // The 300 s cap is reached on this step; no further score is added.
    run.sim.mode = 'max';
    run.finished = true;
    run.reason = 'max';
  }
  return run;
}

/**
 * Deterministic catch-up after a background pause, reconnect or poll resync.
 * Shared by QUICK MATCH and DUEL A FRIEND. Replays fixed steps from the current
 * step to `targetSteps`, so scheduled power-up, mechanic and stage waves are never
 * skipped. Bad targets are safe.
 */
export function resyncQuickRun(
  run: QuickRun,
  targetSteps: number,
  input: DuelInput,
  maxStepsPerCall = 7200,
): QuickRun {
  const target = Number.isFinite(targetSteps) ? Math.max(0, Math.min(DUEL.maxSteps, Math.floor(targetSteps))) : run.sim.step;
  if (target <= run.sim.step) return run;
  const stepInput: DuelInput = {
    axis: Number.isFinite(input.axis) ? input.axis : 0,
    dragTargetX: input.dragTargetX,
    snap: Boolean(input.snap),
    speedScale: input.speedScale,
  };
  const limit = Number.isFinite(maxStepsPerCall) ? Math.max(1, Math.floor(maxStepsPerCall)) : 7200;
  let done = 0;
  while (!run.finished && run.sim.step < target && done < limit) {
    stepQuickRun(run, stepInput);
    stepInput.snap = false;
    done += 1;
  }
  return run;
}

/** Whole simulated race time in ms (10 ms per centisecond), capped at 300000. */
export function quickRunTMs(run: QuickRun): number {
  return Math.max(0, Math.min(300_000, Math.floor(run.sim.centis) * 10));
}

/** Whole point score (same floor used for progress and final results). */
export function quickRunScore(run: QuickRun): number {
  return Math.max(0, Math.floor(run.score));
}

export function quickRunSnapshot(run: QuickRun): {
  seed: number;
  seedRaw: number;
  centis: number;
  tMs: number;
  time: number;
  score: number;
  mode: QuickRunMode;
  finished: boolean;
  step: number;
} {
  return {
    seed: run.sim.seed,
    seedRaw: run.sim.seed,
    centis: run.sim.centis,
    tMs: quickRunTMs(run),
    time: run.sim.time,
    score: quickRunScore(run),
    mode: run.finished ? run.reason : 'running',
    finished: run.finished,
    step: run.sim.step,
  };
}
