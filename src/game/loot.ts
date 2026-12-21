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

/**
 * PASS H item 10: SPARKS-only crate bundles. Every crate costs the same 50
 * SPARKS as a single open; there is no discount, no better odds and no
 * real-money path.
 */
export const CRATE_BUNDLES = Object.freeze([
  Object.freeze({ count: 3, price: 150 }),
  Object.freeze({ count: 10, price: 500 }),
  Object.freeze({ count: 25, price: 1250 }),
] as const);
export type CrateBundleCount = (typeof CRATE_BUNDLES)[number]['count'];
export type LootOpenCount = 1 | CrateBundleCount;
export const BUNDLE_REVEAL_GAP_MS = 1200;

/** Price in SPARKS for a supported open count, or null for an unknown count. */
export function lootCostFor(count: number): number | null {
  if (count === 1) return LOOT_COST;
  const bundle = CRATE_BUNDLES.find((entry) => entry.count === count);
  return bundle ? bundle.price : null;
}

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

/**
 * SPEC A: crate spin feel. A horizontal strip of 88 px cards with an 8 px gap
 * (96 px pitch) moves past a fixed centre marker. The result is always rolled
 * first; every result uses the same 2,970 ms timeline so motion never encodes
 * the odds. Reduce Motion gets a short glide for the same outcome.
 */
export const SPIN_FEEL = Object.freeze({
  cycle: 12,
  secretSlot: 3,
  cardWidth: 88,
  gap: 8,
  pitch: 96,
  lanePhone: 319,
  lanePad: 560,
  marker: Object.freeze({ width: 4, height: 48, color: '#FFD36B', slowFrom: '#F4F1FF' }),
  trail: Object.freeze({ width: 2, color: '#35F2FF' }),
  openButton: Object.freeze({ from: '#35F2FF', to: '#A9A3C9', ms: 120 }),
  stages: Object.freeze({
    open: Object.freeze({ startMs: 0, endMs: 120 }),
    launch: Object.freeze({ startMs: 120, endMs: 520, speedFrom: 0, speedTo: 1400, distancePx: 280 }),
    cruise: Object.freeze({ startMs: 520, endMs: 1720, speed: 1400, distancePx: 1680 }),
    slow: Object.freeze({ startMs: 1720, endMs: 2520, speedFrom: 1400, speedTo: 90, distancePx: 900, markerColorAt: 0.4 }),
    settle: Object.freeze({ startMs: 2520, endMs: 2770, speedFrom: 90, speedTo: 0, distancePx: 40, overshootPx: 6, returnMs: 120 }),
    hold: Object.freeze({ startMs: 2770, endMs: 2970, scale: 1.04 }),
  }),
  durationMs: 2970,
  reduceMs: 300,
  normalSecretPitches: 2,
  mythicSecretPitches: 1,
  secretEdgeGapPx: 8,
  glowMaxAlpha: 0.25,
  maxAdditiveDraws: 6,
});

export type SpinStageName = 'open' | 'launch' | 'cruise' | 'slow' | 'settle' | 'hold' | 'done';

export interface SpinStageFrame {
  stage: SpinStageName;
  /** Distance traveled from the strip's start position, 0..2900 px. */
  distancePx: number;
  /** 0 = marker #F4F1FF, 1 = marker #FFD36B. */
  markerMix: number;
  /** Winner card scale during Hold (1 .. 1.04 .. 1). */
  winnerScale: number;
  /** True during stages where the 2 px cyan trail is drawn on card edges. */
  trail: boolean;
}

function easeOutCubic(u: number): number {
  const x = Math.max(0, Math.min(1, u));
  return 1 - Math.pow(1 - x, 3);
}

function slowDistance(u: number): number {
  const x = Math.max(0, Math.min(1, u));
  const x2 = x * x;
  const x3 = x2 * x;
  const h00 = 2 * x3 - 3 * x2 + 1;
  const h10 = x3 - 2 * x2 + x;
  const h01 = -2 * x3 + 3 * x2;
  const h11 = x3 - x2;
  // Cubic Hermite curve: p(0)=0, p(1)=900, p'(0)=1400*0.8, p'(1)=90*0.8.
  return h00 * 0 + h10 * (1400 * 0.8) + h01 * 900 + h11 * (90 * 0.8);
}

/** Pure timeline sample for SPEC A. Used by the wheel animation and tests. */
export function spinStageFrameAt(elapsedMsRaw: number): SpinStageFrame {
  const t = Math.max(0, Math.min(SPIN_FEEL.durationMs, Number.isFinite(elapsedMsRaw) ? elapsedMsRaw : 0));
  const S = SPIN_FEEL.stages;
  if (t < S.open.endMs) {
    return { stage: 'open', distancePx: 0, markerMix: 0, winnerScale: 1, trail: false };
  }
  if (t < S.launch.endMs) {
    const u = (t - S.launch.startMs) / (S.launch.endMs - S.launch.startMs);
    return { stage: 'launch', distancePx: S.launch.distancePx * u * u, markerMix: 0, winnerScale: 1, trail: true };
  }
  if (t < S.cruise.endMs) {
    const u = (t - S.cruise.startMs) / (S.cruise.endMs - S.cruise.startMs);
    return { stage: 'cruise', distancePx: 280 + 1680 * u, markerMix: 0, winnerScale: 1, trail: false };
  }
  if (t < S.slow.endMs) {
    const u = (t - S.slow.startMs) / (S.slow.endMs - S.slow.startMs);
    const mix = Math.max(0, Math.min(1, u / S.slow.markerColorAt));
    return { stage: 'slow', distancePx: 280 + 1680 + slowDistance(u), markerMix: mix, winnerScale: 1, trail: false };
  }
  if (t < S.settle.endMs) {
    const elapsed = t - S.settle.startMs;
    const total = S.settle.endMs - S.settle.startMs - S.settle.returnMs;
    let d: number;
    if (elapsed <= total) {
      d = 46 * easeOutCubic(elapsed / Math.max(1, total));
    } else {
      const ru = (elapsed - total) / S.settle.returnMs;
      d = 46 - S.settle.overshootPx * ru;
    }
    return { stage: 'settle', distancePx: 280 + 1680 + 900 + d, markerMix: 1, winnerScale: 1, trail: false };
  }
  if (t < S.hold.endMs) {
    const u = (t - S.hold.startMs) / (S.hold.endMs - S.hold.startMs);
    const peak = u <= 0.5 ? u * 2 : (1 - u) * 2;
    return { stage: 'hold', distancePx: 2900, markerMix: 1, winnerScale: 1 + 0.04 * Math.max(0, peak), trail: false };
  }
  return { stage: 'done', distancePx: 2900, markerMix: 1, winnerScale: 1, trail: false };
}

export interface SpinStripPlan {
  cells: number;
  cycle: number;
  secretSlot: number;
  cardWidth: number;
  gap: number;
  pitch: number;
  laneWidth: number;
  winnerCell: number;
  /** Nearest Secret cell to the marker at rest (the winner itself for a real Secret). */
  secretCell: number;
  isSecretWin: boolean;
  /** Distance from the marker to the nearest Secret cell at rest, in px. */
  secretDistancePx: number;
  /** Gap between the winner card edge and the nearest Secret card edge at rest. */
  secretEdgeGapPx: number;
  startOffsetPx: number;
  finalOffsetPx: number;
  travelPx: number;
  durationMs: number;
  reduceMs: number;
}

/** Pure horizontal strip layout for one already-decided result. Never changes the tier. */
export function planSpinStrip(
  tier: LootTier,
  laneWidthRaw: number = SPIN_FEEL.lanePhone,
  options: { reducedMotion?: boolean } = {},
): SpinStripPlan {
  const laneWidth = Number.isFinite(laneWidthRaw) && laneWidthRaw > 0 ? laneWidthRaw : SPIN_FEEL.lanePhone;
  const cycle = SPIN_FEEL.cycle;
  const cycles = 6;
  const cells = cycle * cycles;
  const isSecretWin = tier === 'secret';
  const mythic = tier === 'legendary';
  const slot = isSecretWin ? SPIN_FEEL.secretSlot : mythic ? SPIN_FEEL.secretSlot - 1 : SPIN_FEEL.secretSlot - 2;
  const winnerCell = cycle * 4 + slot;
  const secretCell = isSecretWin ? winnerCell : winnerCell + (mythic ? SPIN_FEEL.mythicSecretPitches : SPIN_FEEL.normalSecretPitches);
  const finalOffsetPx = laneWidth / 2 - SPIN_FEEL.cardWidth / 2 - winnerCell * SPIN_FEEL.pitch;
  const travelPx = 2900;
  const secretDistancePx = Math.abs(secretCell - winnerCell) * SPIN_FEEL.pitch;
  const secretEdgeGapPx = isSecretWin ? 0 : secretDistancePx - SPIN_FEEL.cardWidth;
  return {
    cells,
    cycle,
    secretSlot: SPIN_FEEL.secretSlot,
    cardWidth: SPIN_FEEL.cardWidth,
    gap: SPIN_FEEL.gap,
    pitch: SPIN_FEEL.pitch,
    laneWidth,
    winnerCell,
    secretCell,
    isSecretWin,
    secretDistancePx,
    secretEdgeGapPx,
    startOffsetPx: finalOffsetPx + travelPx,
    finalOffsetPx,
    travelPx,
    durationMs: options.reducedMotion ? SPIN_FEEL.reduceMs : SPIN_FEEL.durationMs,
    reduceMs: SPIN_FEEL.reduceMs,
  };
}

/** Duplicate refunds in SPARKS, set by the live 5-bucket rarity that won. */
export const DUPLICATE_REFUND: Readonly<Record<LootTier, number>> = Object.freeze({
  common: 5,
  rare: 10,
  epic: 20,
  legendary: 40,
  secret: 50,
});

export type LootCatalogueTier = LootTier | 'uncommon';

export interface LootCatalogueEntry {
  id: string;
  tier: LootCatalogueTier;
}

/**
 * Wave 4 crates use 4 commons, 3 uncommons, 2 rares and 1 epic seal. The live
 * odds table is unchanged; each roll bucket maps to the closest crate tier.
 */
const FOUR_TIER_BUCKET: Readonly<Record<LootTier, LootCatalogueTier>> = Object.freeze({
  common: 'common',
  rare: 'uncommon',
  epic: 'rare',
  legendary: 'epic',
  secret: 'epic',
});

/** True for the 9 Wave 4 crates that use uncommon and no raw secret row. */
function isFourTierCatalogue(catalogue: readonly LootCatalogueEntry[]): boolean {
  return catalogue.some((entry) => entry.tier === 'uncommon') && !catalogue.some((entry) => entry.tier === 'secret');
}

/** Map a skin's live catalogue tier to the five player-facing rarity buckets. */
export function liveLootTier(tier: LootCatalogueTier): LootTier {
  if (tier === 'uncommon') return 'rare';
  if (tier === 'rare') return 'rare';
  if (tier === 'epic') return 'epic';
  if (tier === 'legendary') return 'legendary';
  if (tier === 'secret') return 'secret';
  return 'common';
}

/** Refund by the skin's own live rarity, never by the rolled bucket. */
export function duplicateRefundFor(skinTier: LootCatalogueTier): number {
  return DUPLICATE_REFUND[liveLootTier(skinTier)];
}

/** The raw catalogue tier a rolled bucket lands on for this crate. */
function targetCatalogueTier(
  tier: LootTier,
  catalogue: readonly LootCatalogueEntry[],
): LootCatalogueTier | null {
  if (isFourTierCatalogue(catalogue)) return FOUR_TIER_BUCKET[tier];
  if (catalogue.some((entry) => entry.tier === tier)) return tier;
  const targetIndex = LOOT_TIERS.indexOf(tier);
  for (let distance = 1; distance < LOOT_TIERS.length; distance++) {
    for (const index of [targetIndex - distance, targetIndex + distance]) {
      if (index < 0 || index >= LOOT_TIERS.length) continue;
      const candidate = LOOT_TIERS[index];
      if (catalogue.some((entry) => entry.tier === candidate)) return candidate;
    }
  }
  return null;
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
      /** Badge ids earned by this crate open (wave 2 collector milestones). */
      newly?: string[];
      /** SPARKS paid by those badges. */
      badgeSparks?: number;
      /** Crates completed by a bundle grant and settled once at grant. */
      completedCrates?: string[];
      /** One-time crate milestone SPARKS included in balanceAfter at grant. */
      milestoneSparks?: number;
    }
  | { ok: false; reason: 'insufficient' | 'save' };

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
 * first. Four-tier crates (with uncommon, no secret) map the Secret bucket to
 * their single Epic seal and keep the rolled result bucket for the reveal.
 */
export function pickLootSkin<T extends LootCatalogueEntry>(
  tier: LootTier,
  rng: () => number,
  catalogue: readonly T[],
): T {
  const target = targetCatalogueTier(tier, catalogue);
  const pool = target ? catalogue.filter((entry) => entry.tier === target) : [];
  if (pool.length === 0) throw new Error(`CRATE: no skins for tier ${tier}`);
  const index = Math.min(pool.length - 1, Math.floor(Math.max(0, Math.min(0.999999999999, rng())) * pool.length));
  return pool[index];
}

/**
 * Exact odds this crate really rolls, in result-tier weights out of 1,000,000.
 * Missing tiers fold down exactly as `pickLootSkin` does. A crate with no
 * reachable Secret therefore shows 0 in the Secret row, with the 0.1% moved
 * into the tier that actually receives it.
 */
export function crateLootOdds(catalogue: readonly LootCatalogueEntry[]): Readonly<Record<LootTier, number>> {
  const odds: Record<LootTier, number> = { common: 0, rare: 0, epic: 0, legendary: 0, secret: 0 };
  if (catalogue.length === 0) return odds;
  const fourTier = isFourTierCatalogue(catalogue);
  for (const rolledTier of LOOT_TIERS) {
    let resultTier: LootTier = rolledTier;
    if (!fourTier) {
      const target = targetCatalogueTier(rolledTier, catalogue);
      if (!target) continue;
      resultTier = liveLootTier(target);
    }
    odds[resultTier] += LOOT_ODDS[rolledTier];
  }
  return odds;
}

/** True when at least one real roll gives this crate a Secret result. */
export function crateHasReachableSecret(catalogue: readonly LootCatalogueEntry[]): boolean {
  return crateLootOdds(catalogue).secret > 0;
}

/**
 * Resolve one open (1x or 10x) without touching storage or the DOM.
 * The full cost is charged first. If the balance is too low, nothing changes.
 */
export function resolveLootOpen(input: {
  balance: number;
  owned: readonly string[];
  count: LootOpenCount;
  seed: number;
  catalogue: readonly LootCatalogueEntry[];
}): LootOpenResult {
  const cost = lootCostFor(input.count);
  if (cost === null) return { ok: false, reason: 'insufficient' };
  const count = input.count;
  const balance = Number.isFinite(input.balance) ? Math.max(0, Math.floor(input.balance)) : 0;
  if (balance < cost) return { ok: false, reason: 'insufficient' };

  const rng = createLootRng(input.seed);
  const owned = new Set(input.owned);
  let balanceAfter = balance - cost;
  let refund = 0;
  const results: LootResult[] = [];

  const fourTier = isFourTierCatalogue(input.catalogue);
  for (let i = 0; i < count; i++) {
    const rolledTier = rollLootTier(rng);
    const skin = pickLootSkin(rolledTier, rng, input.catalogue);
    // Four-tier crates keep the rolled result bucket so their Secret seal is a
    // real Secret result. Refunds always use the skin's own live rarity.
    const tier: LootTier = fourTier ? rolledTier : liveLootTier(skin.tier);
    const duplicate = owned.has(skin.id);
    const skinRefund = duplicate ? duplicateRefundFor(skin.tier) : 0;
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
  const fourTier = isFourTierCatalogue(catalogue);
  for (let i = 0; i < total; i++) {
    const rng = createLootRng(seed + i);
    const rolledTier = rollLootTier(rng);
    const skin = pickLootSkin(rolledTier, rng, catalogue);
    const tier: LootTier = fourTier ? rolledTier : liveLootTier(skin.tier);
    counts[tier]++;
  }
  return { total, counts };
}


export interface LootBundleSummary {
  total: number;
  spent: number;
  refunds: number;
  duplicates: number;
  rarityCounts: Record<LootTier, number>;
}

/** Totals for the bundle summary. Works for any result list, including all Secret. */
export function summarizeLootBundle(results: readonly LootResult[], spent: number): LootBundleSummary {
  const rarityCounts: Record<LootTier, number> = {
    common: 0,
    rare: 0,
    epic: 0,
    legendary: 0,
    secret: 0,
  };
  let refunds = 0;
  let duplicates = 0;
  for (const item of results) {
    if (item.tier in rarityCounts) rarityCounts[item.tier] += 1;
    refunds += item.refund;
    if (item.duplicate) duplicates += 1;
  }
  return {
    total: results.length,
    spent: Math.max(0, Math.floor(spent)),
    refunds,
    duplicates,
    rarityCounts,
  };
}
