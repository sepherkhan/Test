/**
 * Pure CRATE rules. No DOM, storage or timers.
 *
 * PASS D: five themed crates share one odds table. The tier is decided first
 * by a seedable roller. The wheel reveal only shows that result. Costs are
 * charged once, before any result is applied, and a duplicate inside the same
 * 10x batch refunds in order.
 */

export type LootTier = 'common' | 'rare' | 'epic' | 'legendary' | 'secret';

/** Ordered from most to least common. Weights are whole numbers out of 1,000,000. */
export const LOOT_TIERS: readonly LootTier[] = ['common', 'rare', 'epic', 'legendary', 'secret'];

/** 49.9% common, 30% rare, 15% epic, 5% legendary, 0.1% secret. */
export const LOOT_ODDS: Readonly<Record<LootTier, number>> = Object.freeze({
  common: 499_000,
  rare: 300_000,
  epic: 150_000,
  legendary: 50_000,
  secret: 1_000,
});

export const LOOT_ODDS_TOTAL = 1_000_000;
export const LOOT_COST = 50;
export const LOOT_TEN_COST = 500;

/** Secret reveal timeline in milliseconds (calm, tap to skip, fade-only under Reduce Motion). */
export const SECRET_REVEAL_TIMING = Object.freeze({
  singleMs: 5100,
  tenMs: 5400,
  reduceSingleMs: 1350,
  reduceTenMs: 1550,
});

/**
 * Near-miss wheel plan. The outcome is always decided first; the wheel only
 * chooses how it lands. A non-secret result puts the Secret tile one cell
 * after the winner (index 15, winner 14) and stops with that Secret tile
 * peeking next to the result. A real Secret result lands on the Secret tile
 * itself and never gets a near-miss. Odds are not touched.
 */
export const WHEEL_NEAR_MISS = Object.freeze({
  cells: 16,
  winnerCell: 14,
  secretCell: 15,
  peekRatio: 0.26,
  singleFrameHeight: 150,
  tenFrameHeight: 92,
  singleMs: 1400,
  tenMs: 1400,
  reduceMs: 300,
});

export interface WheelLandingPlan {
  cells: number;
  frameHeight: number;
  cellHeight: number;
  winnerCell: number;
  secretCell: number | null;
  nearMiss: boolean;
  peekPx: number;
  offsetPx: number;
  durationMs: number;
}

/** Pure wheel layout for one already-decided result. Never changes the tier. */
export function planWheelLanding(
  tier: LootTier,
  frameHeight: number,
  options: { single?: boolean; reducedMotion?: boolean } = {},
): WheelLandingPlan {
  const frame = Math.max(1, Math.round(Number.isFinite(frameHeight) ? frameHeight : WHEEL_NEAR_MISS.tenFrameHeight));
  const single = options.single !== false;
  const durationMs = options.reducedMotion
    ? WHEEL_NEAR_MISS.reduceMs
    : single
      ? WHEEL_NEAR_MISS.singleMs
      : WHEEL_NEAR_MISS.tenMs;
  const nearMiss = tier !== 'secret';
  const peekPx = nearMiss ? Math.max(8, Math.round(frame * WHEEL_NEAR_MISS.peekRatio)) : 0;
  const cellHeight = frame - peekPx;
  const winnerCell = WHEEL_NEAR_MISS.winnerCell;
  const secretCell = nearMiss ? WHEEL_NEAR_MISS.secretCell : null;
  return {
    cells: WHEEL_NEAR_MISS.cells,
    frameHeight: frame,
    cellHeight,
    winnerCell,
    secretCell,
    nearMiss,
    peekPx,
    offsetPx: -(winnerCell * cellHeight),
    durationMs,
  };
}

/** Duplicate refunds in SPARKS. A duplicate secret pays a big 2,000 SPARKS back. */
export const DUPLICATE_REFUND: Readonly<Record<LootTier, number>> = Object.freeze({
  common: 10,
  rare: 25,
  epic: 60,
  legendary: 150,
  secret: 2_000,
});

export interface LootCatalogueEntry {
  id: string;
  tier: LootTier;
}

export interface LootResult {
  skinId: string;
  tier: LootTier;
  duplicate: boolean;
  refund: number;
}

export type LootOpenResult =
  | {
      ok: true;
      spent: number;
      refund: number;
      balanceAfter: number;
      ownedAfter: string[];
      results: LootResult[];
    }
  | { ok: false; reason: 'insufficient' };

/** Deterministic mulberry32 PRNG. Same seed gives the same sequence. */
export function createLootRng(seed: number): () => number {
  let state = (Number.isFinite(seed) ? Math.floor(seed) : 0) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** Roll one tier from the exact cumulative weights. */
export function rollLootTier(rng: () => number, odds: Readonly<Record<LootTier, number>> = LOOT_ODDS): LootTier {
  const roll = Math.max(0, Math.min(0.999999999999, rng())) * LOOT_ODDS_TOTAL;
  let cumulative = 0;
  for (const tier of LOOT_TIERS) {
    cumulative += odds[tier];
    if (roll < cumulative) return tier;
  }
  return 'secret';
}

/**
 * Pick one skin uniformly from the supplied catalogue entries of that tier.
 * When a crate has no skin in the rolled tier (some themed crates have no
 * legendary or secret row), fall back to the nearest tier it does have, lower
 * first. Odds and refunds stay unchanged; the returned skin's real tier is used
 * for the reveal and refund.
 */
export function pickLootSkin<T extends LootCatalogueEntry>(
  tier: LootTier,
  rng: () => number,
  catalogue: readonly T[],
): T {
  const targetIndex = LOOT_TIERS.indexOf(tier);
  for (let distance = 0; distance < LOOT_TIERS.length; distance++) {
    const indices = distance === 0 ? [targetIndex] : [targetIndex - distance, targetIndex + distance];
    for (const index of indices) {
      if (index < 0 || index >= LOOT_TIERS.length) continue;
      const pool = catalogue.filter((entry) => entry.tier === LOOT_TIERS[index]);
      if (pool.length > 0) {
        const pick = Math.min(pool.length - 1, Math.floor(Math.max(0, Math.min(0.999999999999, rng())) * pool.length));
        return pool[pick];
      }
    }
  }
  throw new Error(`CRATE: no skins for tier ${tier}`);
}

/**
 * Resolve one open (1x or 10x) without touching storage or the DOM.
 * The full cost is charged first. If the balance is too low, nothing changes.
 */
export function resolveLootOpen(input: {
  balance: number;
  owned: readonly string[];
  count: 1 | 10;
  seed: number;
  catalogue: readonly LootCatalogueEntry[];
}): LootOpenResult {
  const count = input.count === 10 ? 10 : 1;
  const cost = count === 10 ? LOOT_TEN_COST : LOOT_COST;
  const balance = Number.isFinite(input.balance) ? Math.max(0, Math.floor(input.balance)) : 0;
  if (balance < cost) return { ok: false, reason: 'insufficient' };

  const rng = createLootRng(input.seed);
  const owned = new Set(input.owned);
  let balanceAfter = balance - cost;
  let refund = 0;
  const results: LootResult[] = [];

  for (let i = 0; i < count; i++) {
    const rolledTier = rollLootTier(rng);
    const skin = pickLootSkin(rolledTier, rng, input.catalogue);
    const tier = skin.tier;
    const duplicate = owned.has(skin.id);
    const skinRefund = duplicate ? DUPLICATE_REFUND[tier] : 0;
    if (duplicate) {
      refund += skinRefund;
      balanceAfter += skinRefund;
    } else {
      owned.add(skin.id);
    }
    results.push({ skinId: skin.id, tier, duplicate, refund: skinRefund });
  }

  return {
    ok: true,
    spent: cost,
    refund,
    balanceAfter,
    ownedAfter: Array.from(owned),
    results,
  };
}

/** Aggregate tier counts for tests and balance checks. */
export function simulateLoot(
  seed: number,
  opens: number,
  catalogue: readonly LootCatalogueEntry[],
): { total: number; counts: Record<LootTier, number> } {
  const counts: Record<LootTier, number> = {
    common: 0,
    rare: 0,
    epic: 0,
    legendary: 0,
    secret: 0,
  };
  const total = Math.max(0, Math.floor(opens));
  for (let i = 0; i < total; i++) {
    const rng = createLootRng(seed + i);
    const tier = rollLootTier(rng);
    const skin = pickLootSkin(tier, rng, catalogue);
    counts[skin.tier]++;
  }
  return { total, counts };
}
