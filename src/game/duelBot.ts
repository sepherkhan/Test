/**
 * Deterministic computer player for duels.
 *
 * The bot plays the same seeded field through the exact same sim and input path
 * as a human: createQuickRun(seed) + stepQuickRun(run, { axis, dragTargetX,
 * snap, speedScale }). It never moves the orb, changes hazard speed or spawns
 * anything. Inputs are only left/right turns (axis) and an optional slow scale.
 *
 * Per-gate decisions come from two dedicated seeded streams, separate from the
 * hazard RNG and from every display setting (Calm Play / Reduce Motion):
 *   - reaction draw at gate spawn from the tier band
 *   - one miss roll at gate spawn with the tier miss chance
 * A miss means the bot does not turn for that gate; the live crash rule decides.
 *
 * Power-ups: the shared server schedule (20, 42, 64, 86 s, then every 22 s)
 * offers the four live power-ups in order (SHIELD, BLINK, SLOW TIME, SURGE).
 * Each trigger rolls once against the tier chance for that power-up. A failed
 * roll skips the trigger. SHIELD lasts 8 s. There are no hidden or early uses.
 */

import { PLAYER } from './config';
import { DUEL, type DuelHazard, type DuelInput } from './duelSim';
import { createQuickRun, quickRunScore, quickRunTMs, stepQuickRun, type QuickRun } from './quickRun';
import { QUICK, duelPowerupTimes } from '../../hosting/leaderboard-rules.js';

export type BotTier = 'none' | 'easy' | 'normal';
export type ActiveBotTier = Exclude<BotTier, 'none'>;
export type BotPowerUpKind = 'shield' | 'blink' | 'slow' | 'surge';

/** Fixed order of the four live power-ups. */
export const BOT_POWERUP_ORDER: readonly BotPowerUpKind[] = Object.freeze([
  'shield',
  'blink',
  'slow',
  'surge',
]);

/** SHIELD runs 8 s for the bot (duel power-up live value). */
export const DUEL_BOT_SHIELD_MS = 8_000;

export interface BotTierConfig {
  readonly reactionMinMs: number;
  readonly reactionMaxMs: number;
  readonly missChance: number;
  readonly powerUpChances: Readonly<Record<BotPowerUpKind, number>>;
}

/** Tier bands from the duel bot spec. Tier is fixed for the whole match. */
export const BOT_TIER_CONFIG: Readonly<Record<BotTier, BotTierConfig>> = Object.freeze({
  none: Object.freeze({
    reactionMinMs: 0,
    reactionMaxMs: 0,
    missChance: 0,
    powerUpChances: Object.freeze({ shield: 0, blink: 0, slow: 0, surge: 0 }),
  }),
  easy: Object.freeze({
    reactionMinMs: 260,
    reactionMaxMs: 340,
    missChance: 0.22,
    powerUpChances: Object.freeze({ shield: 0.4, blink: 0.2, slow: 0.3, surge: 0.15 }),
  }),
  normal: Object.freeze({
    reactionMinMs: 180,
    reactionMaxMs: 260,
    missChance: 0.1,
    powerUpChances: Object.freeze({ shield: 0.6, blink: 0.35, slow: 0.55, surge: 0.35 }),
  }),
});

export function isBotTier(value: unknown): value is BotTier {
  return value === 'none' || value === 'easy' || value === 'normal';
}

/** Turn any unknown server/tier value into a safe tier; unknown defaults to normal. */
export function normalizeBotTier(value: unknown): BotTier {
  return value === 'none' || value === 'easy' || value === 'normal' ? value : 'normal';
}

export interface BotGateDraw {
  /** Gate index in spawn order. */
  index: number;
  /** Spawn step in the shared 60 Hz sim. */
  spawnStep: number;
  /** Spawn time in match milliseconds. */
  spawnMs: number;
  /** Reaction delay drawn once at spawn from the tier band. */
  reactionMs: number;
  /** Miss roll drawn once at spawn. */
  missRoll: number;
  /** True when the miss roll is under the tier miss chance. */
  miss: boolean;
  /** First step where the bot applies steering for this gate (or hold on miss). */
  respondedStep: number | null;
  /** Hazard ids spawned together for this gate. */
  hazardIds: number[];
}

export interface BotPowerUpAttempt {
  index: number;
  atMs: number;
  kind: BotPowerUpKind;
  roll: number;
  chance: number;
  used: boolean;
  /** True when the same power-up is still inside its cooldown window. */
  coolingDown: boolean;
}

export interface BotPowerUpEvent {
  index: number;
  atMs: number;
  kind: BotPowerUpKind;
  /** SHIELD ends at atMs + 8 s; other power-ups use their live values. */
  endsAtMs: number | null;
}

export interface DuelBotOptions {
  /** Shared match length in ms. */
  matchMs?: number;
  /**
   * Server power-up schedule entries (numbers are match offsets in ms, objects
   * use offsetMs). When omitted, the shared server schedule for the match is used.
   */
  powerUps?: ReadonlyArray<number | { offsetMs?: number; at?: number; index?: number }> | null;
}

export interface DuelBotRun {
  readonly tier: ActiveBotTier;
  readonly seed: number;
  readonly matchMs: number;
  readonly run: QuickRun;
  /** Dedicated seeded streams: gate draws and power-up rolls never share the hazard RNG. */
  gateRng: number;
  powerRng: number;
  gates: BotGateDraw[];
  seenHazardIds: Set<number>;
  /** Latest gate waiting for its reaction delay, if any. */
  pendingGate: BotGateDraw | null;
  /** True after a missed gate: the bot stops turning for that gate. */
  holding: boolean;
  targetX: number;
  /** Server-scheduled power-up attempts, one per trigger. */
  powerUpAttempts: BotPowerUpAttempt[];
  /** Fired power-up events (only successful rolls at scheduled triggers). */
  powerUpEvents: BotPowerUpEvent[];
  /** Fired events that already count at the current sim time. */
  firedCount: number;
  lastInput: DuelInput;
  inputChanges: number;
}

/** Small deterministic PRNG (mulberry32), independent per stream. */
function nextUnit(state: { value: number }): number {
  state.value = (state.value + 0x6d2b79f5) | 0;
  let t = state.value;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function seedStream(seed: number, salt: number): number {
  let x = ((Math.floor(seed) & 0xffff) ^ salt) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b) >>> 0;
  return (x ^ (x >>> 16)) >>> 0 || 0x9e3779b9;
}

function scheduleOffsets(options: DuelBotOptions): number[] {
  const matchMs = Number.isFinite(options.matchMs)
    ? Math.max(0, Number(options.matchMs))
    : QUICK.MATCH_MS;
  let raw: number[];
  if (Array.isArray(options.powerUps)) {
    raw = options.powerUps
      .map((entry) => {
        if (typeof entry === 'number') return entry;
        if (entry && typeof entry === 'object') {
          if (typeof entry.offsetMs === 'number' && Number.isFinite(entry.offsetMs)) return entry.offsetMs;
          if (typeof entry.at === 'number' && Number.isFinite(entry.at)) return entry.at;
        }
        return NaN;
      })
      .filter((t) => Number.isFinite(t));
  } else {
    raw = duelPowerupTimes(0, matchMs);
  }
  const clean = Array.from(new Set(raw.map((t) => Math.max(0, Math.floor(t)))))
    .filter((t) => t < matchMs)
    .sort((a, b) => a - b);
  return clean;
}

function cooldownMsFor(kind: BotPowerUpKind): number {
  return kind === 'shield' ? DUEL_BOT_SHIELD_MS : 0;
}

/** Plan all trigger rolls once, before the run starts. */
function planPowerUps(
  tier: ActiveBotTier,
  offsets: readonly number[],
  powerRng: { value: number },
): BotPowerUpAttempt[] {
  const config = BOT_TIER_CONFIG[tier];
  const attempts: BotPowerUpAttempt[] = [];
  const readyAt: Record<BotPowerUpKind, number> = { shield: 0, blink: 0, slow: 0, surge: 0 };
  for (let i = 0; i < offsets.length; i++) {
    const atMs = offsets[i];
    const kind = BOT_POWERUP_ORDER[i % BOT_POWERUP_ORDER.length];
    const roll = nextUnit(powerRng);
    const chance = config.powerUpChances[kind];
    const coolingDown = atMs < readyAt[kind];
    const used = !coolingDown && roll < chance;
    if (used) readyAt[kind] = atMs + cooldownMsFor(kind);
    attempts.push({ index: i, atMs, kind, roll, chance, used, coolingDown });
  }
  return attempts;
}

function eventForAttempt(attempt: BotPowerUpAttempt): BotPowerUpEvent {
  return {
    index: attempt.index,
    atMs: attempt.atMs,
    kind: attempt.kind,
    endsAtMs: attempt.kind === 'shield' ? attempt.atMs + DUEL_BOT_SHIELD_MS : null,
  };
}

/** Plan the once-per-trigger power-up rolls for a seed and tier (no gameplay needed). */
export function planBotPowerUps(
  seed: number,
  tier: Exclude<BotTier, 'none'> = 'normal',
  options: DuelBotOptions = {},
): BotPowerUpAttempt[] {
  if (tier !== 'easy' && tier !== 'normal') throw new Error('invalid_bot_tier');
  const safeSeed = (Number.isFinite(seed) ? Math.floor(seed) : 0) & 0xffff;
  const matchMs = Number.isFinite(options.matchMs)
    ? Math.max(0, Number(options.matchMs))
    : QUICK.MATCH_MS;
  const powerRng = { value: seedStream(safeSeed, 0x51f15e5d) };
  return planPowerUps(tier, scheduleOffsets({ ...options, matchMs }), powerRng);
}

/** Create a bot run on the same shared seed and match schedule as the player. */
export function createDuelBotRun(
  seed: number,
  tier: BotTier = 'normal',
  options: DuelBotOptions = {},
): DuelBotRun {
  if (tier === 'none') throw new Error('bot_disabled');
  if (tier !== 'easy' && tier !== 'normal') throw new Error('invalid_bot_tier');
  const safeSeed = (Number.isFinite(seed) ? Math.floor(seed) : 0) & 0xffff;
  const matchMs = Number.isFinite(options.matchMs)
    ? Math.max(0, Number(options.matchMs))
    : QUICK.MATCH_MS;
  const attempts = planBotPowerUps(seed, tier, { ...options, matchMs });
  const startupX = DUEL.worldW / 2;
  const initialInput: DuelInput = { axis: 0, dragTargetX: null, snap: false, speedScale: 1 };
  const bot: DuelBotRun = {
    tier,
    seed: safeSeed,
    matchMs,
    run: createQuickRun(safeSeed),
    gateRng: seedStream(safeSeed, 0x2f6e2b1),
    powerRng: seedStream(safeSeed, 0x51f15e5d),
    gates: [],
    seenHazardIds: new Set<number>(),
    pendingGate: null,
    holding: false,
    targetX: startupX,
    powerUpAttempts: attempts,
    powerUpEvents: [],
    firedCount: 0,
    lastInput: initialInput,
    inputChanges: 0,
  };
  return bot;
}

function predictHazardX(hazard: DuelHazard, dt: number): number {
  if (hazard.vx === 0 || dt <= 0) return hazard.x;
  let x = hazard.x + hazard.vx * dt;
  if (hazard.bounce === false) return x;
  const half = hazard.w / 2;
  const min = -8 + half;
  const max = DUEL.worldW + 8 - half;
  if (max <= min) return hazard.x;
  // Reflect within [min, max] for the short lookahead window.
  let span = max - min;
  let pos = x - min;
  const period = span * 2;
  if (period <= 0) return hazard.x;
  pos = ((pos % period) + period) % period;
  x = pos <= span ? min + pos : max - (pos - span);
  return x;
}

/**
 * Pick a safe horizontal target for the current field. Uses the same world
 * bounds as a player and only output steering: no teleport, no snap.
 */
function chooseTargetX(sim: QuickRun['sim'], currentX: number): number {
  const minX = PLAYER.radius + PLAYER.sidePadding;
  const maxX = DUEL.worldW - PLAYER.radius - PLAYER.sidePadding;
  const orbY = DUEL.orbY;
  const hitR = PLAYER.hitRadius;
  const inset = PLAYER.hazardInset;
  const hazards = sim.hazards;
  if (hazards.length === 0) return currentX;

  interface Threat {
    xAtOrb: number;
    clearWidth: number;
    drift: number;
    timeToOrb: number;
    timeAvail: number;
  }
  const threats: Threat[] = [];
  let minTimeAvail = Infinity;
  for (const o of hazards) {
    if (!(o.vy > 0)) continue;
    const halfWindow = (o.h / 2 + hitR - inset) / o.vy;
    const tc = (orbY - o.y) / o.vy;
    if (tc + halfWindow < 0) continue;
    if (tc - halfWindow > 4) continue;
    const tEval = Math.max(0, tc);
    const xAtOrb = predictHazardX(o, tEval);
    const clearWidth = o.w / 2 - inset + hitR;
    const drift = Math.abs(o.vx) * Math.min(Math.max(tc, 0), halfWindow + 0.15);
    const timeAvail = Math.max(0, tc - halfWindow);
    if (timeAvail < minTimeAvail) minTimeAvail = timeAvail;
    threats.push({ xAtOrb, clearWidth, drift, timeToOrb: Math.max(0, tc), timeAvail });
  }
  if (threats.length === 0) return currentX;

  let bestX = currentX;
  let bestScore = -Infinity;
  const consider = (cand: number) => {
    if (cand < minX - 1e-6 || cand > maxX + 1e-6) return;
    let minClear = Infinity;
    for (const t of threats) {
      const clear = Math.abs(cand - t.xAtOrb) - t.clearWidth - t.drift;
      if (clear < minClear) minClear = clear;
    }
    const dx = Math.abs(cand - currentX);
    // Prefer a safe clearance, then stay near the current position.
    const score = Math.min(minClear, 80) - 0.055 * dx;
    // Do not plan a target the bot cannot reach before the nearest hazard arrives.
    const travel = PLAYER.padSpeed * Math.max(0, minTimeAvail - 0.02) + 8;
    const reachable = dx <= travel;
    const finalScore = score - (reachable ? 0 : 1000);
    if (finalScore > bestScore + 1e-9) {
      bestScore = finalScore;
      bestX = cand;
    }
  };
  for (let x = minX; x <= maxX; x += 6) consider(x);
  consider(maxX);
  consider(currentX);
  return Math.max(minX, Math.min(maxX, bestX));
}

function detectGate(bot: DuelBotRun, config: BotTierConfig): void {
  if (bot.run.sim.hazards.length === 0) return;
  const newIds: number[] = [];
  for (const h of bot.run.sim.hazards) {
    if (!bot.seenHazardIds.has(h.id)) {
      bot.seenHazardIds.add(h.id);
      newIds.push(h.id);
    }
  }
  if (newIds.length === 0) return;
  const rng = { value: bot.gateRng };
  const reactionMs = config.reactionMinMs + nextUnit(rng) * (config.reactionMaxMs - config.reactionMinMs);
  const missRoll = nextUnit(rng);
  bot.gateRng = rng.value;
  const gate: BotGateDraw = {
    index: bot.gates.length,
    spawnStep: bot.run.sim.step,
    spawnMs: (bot.run.sim.step * 1000) / DUEL.stepHz,
    reactionMs,
    missRoll,
    miss: missRoll < config.missChance,
    respondedStep: null,
    hazardIds: newIds,
  };
  bot.gates.push(gate);
  bot.pendingGate = gate;
  bot.holding = false;
}

function updatePendingGate(bot: DuelBotRun, config: BotTierConfig): void {
  const gate = bot.pendingGate;
  if (!gate) return;
  const nowMs = (bot.run.sim.step * 1000) / DUEL.stepHz;
  // Wait until the full drawn reaction delay has passed (step boundary is >= draw).
  if (nowMs + 1e-9 < gate.spawnMs + gate.reactionMs) return;
  gate.respondedStep = bot.run.sim.step;
  bot.pendingGate = null;
  if (gate.miss) {
    // Miss: no turn for this gap. The live crash rule decides the outcome.
    bot.holding = true;
    return;
  }
  bot.holding = false;
  bot.targetX = chooseTargetX(bot.run.sim, bot.run.sim.player.x);
  void config;
}

function currentInput(bot: DuelBotRun): DuelInput {
  if (bot.holding || !Number.isFinite(bot.targetX)) {
    return { axis: 0, dragTargetX: null, snap: false, speedScale: 1 };
  }
  const dx = bot.targetX - bot.run.sim.player.x;
  const axis = Math.abs(dx) < 4 ? 0 : Math.max(-1, Math.min(1, dx));
  return { axis, dragTargetX: null, snap: false, speedScale: 1 };
}

/** Step the bot exactly one fixed 60 Hz step through the live run input path. */
export function stepDuelBotStep(bot: DuelBotRun): DuelBotRun {
  if (bot.run.finished) return bot;
  const config = BOT_TIER_CONFIG[bot.tier];
  const nowMs = (bot.run.sim.step * 1000) / DUEL.stepHz;
  // Fire any scheduled power-up trigger reached by this step.
  while (bot.firedCount < bot.powerUpAttempts.length) {
    const attempt = bot.powerUpAttempts[bot.firedCount];
    if (attempt.atMs > nowMs + 1e-9) break;
    if (attempt.used) bot.powerUpEvents.push(eventForAttempt(attempt));
    bot.firedCount += 1;
  }
  updatePendingGate(bot, config);
  const input = currentInput(bot);
  if (
    input.axis !== bot.lastInput.axis ||
    input.dragTargetX !== bot.lastInput.dragTargetX ||
    input.snap !== bot.lastInput.snap ||
    input.speedScale !== bot.lastInput.speedScale
  ) {
    bot.inputChanges += 1;
    bot.lastInput = input;
  }
  stepQuickRun(bot.run, input);
  detectGate(bot, config);
  return bot;
}

/** Step the bot until its run reaches `targetStep` or ends. */
export function advanceDuelBotToStep(bot: DuelBotRun, targetStep: number): DuelBotRun {
  const target = Math.max(0, Math.min(DUEL.maxSteps, Math.floor(targetStep)));
  while (!bot.run.finished && bot.run.sim.step < target) stepDuelBotStep(bot);
  return bot;
}

/** Step the bot one fixed step (alias used by game code and checks). */
export const stepDuelBot = stepDuelBotStep;

export interface BotSimulationResult {
  seed: number;
  tier: ActiveBotTier;
  score: number;
  tMs: number;
  steps: number;
  reason: QuickRun['reason'];
  gates: BotGateDraw[];
  powerUpAttempts: BotPowerUpAttempt[];
  powerUpEvents: BotPowerUpEvent[];
  inputChanges: number;
}

/** Run a bot solo on the shared seed to its natural end (death or match cap). */
export function simulateBotRun(
  seed: number,
  tier: ActiveBotTier = 'normal',
  options: DuelBotOptions = {},
): BotSimulationResult {
  const bot = createDuelBotRun(seed, tier, options);
  let guard = 0;
  while (!bot.run.finished && guard < DUEL.maxSteps + 2) {
    stepDuelBotStep(bot);
    guard += 1;
  }
  return {
    seed: bot.seed,
    tier: bot.tier,
    score: quickRunScore(bot.run),
    tMs: quickRunTMs(bot.run),
    steps: bot.run.sim.step,
    reason: bot.run.reason,
    gates: bot.gates,
    powerUpAttempts: bot.powerUpAttempts,
    powerUpEvents: bot.powerUpEvents,
    inputChanges: bot.inputChanges,
  };
}

/** True while a fired SHIELD covers the given match time. */
export function botShieldActiveAt(bot: DuelBotRun, atMs: number): boolean {
  return bot.powerUpEvents.some(
    (e) => e.kind === 'shield' && e.endsAtMs !== null && atMs >= e.atMs && atMs < e.endsAtMs,
  );
}

/** Frozen bot summary used by HUD/result code (never invents a score). */
export function botRunSummary(bot: DuelBotRun): {
  score: number;
  tMs: number;
  finished: boolean;
  dead: boolean;
  out: boolean;
  tier: ActiveBotTier;
} {
  const finished = bot.run.finished;
  const dead = finished && bot.run.reason === 'dead';
  return {
    score: quickRunScore(bot.run),
    tMs: quickRunTMs(bot.run),
    finished,
    dead,
    out: dead,
    tier: bot.tier,
  };
}
