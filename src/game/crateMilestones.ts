/**
 * CRATE MILESTONES (Pass E): pure rules and storage for the one-time
 * 40 SPARKS reward when a crate reaches 10/10 skins.
 *
 * Paid crate ids live in `nd.st.cratePaid` as a JSON array (a legacy object
 * map is also accepted on read). No save-schema fields are added.
 */

import { CRATES, type CrateId } from './crates';
import { crateSkins, type SkinDef } from './skins';

export const CRATE_MILESTONE_SPARKS = 40;
export const CRATE_MILESTONE_SKINS = 10;
export const CRATE_MILESTONE_COUNT = CRATES.length;
export const CRATE_MILESTONE_MAX_SPARKS = CRATE_MILESTONE_COUNT * CRATE_MILESTONE_SPARKS;
export const CRATE_PAID_STORAGE_KEY = 'nd.st.cratePaid';
/** One-time migration marker: old saves full on first load are paid at +0. */
export const CRATE_PAID_MIGRATED_KEY = 'nd.st.cratePaidMigrated';

const CRATE_IDS: ReadonlySet<string> = new Set(CRATES.map((crate) => crate.id));
const CRATE_ORDER: ReadonlyMap<string, number> = new Map(CRATES.map((crate, index) => [crate.id, index]));

export type CrateClaimReason = 'claimed' | 'paid' | 'locked' | 'unknown';

export interface CrateMilestoneProgress {
  owned: number;
  required: number;
  complete: boolean;
}

export interface CrateClaimResult {
  ok: boolean;
  crateId: CrateId | null;
  paid: number;
  sparks: number;
  reason: CrateClaimReason;
  paidSet: Set<CrateId>;
}

export interface CrateMigrationResult {
  paid: Set<CrateId>;
  migrated: CrateId[];
  changed: boolean;
}

function isLiveCrateId(value: unknown): value is CrateId {
  return typeof value === 'string' && CRATE_IDS.has(value);
}

/**
 * The skins that count toward this crate's 10-skin milestone. A secret skin
 * never fills a regular slot when the crate has 10 regular skins; because the
 * live catalogue has 10 skins per crate, a crate whose tenth skin is its own
 * Secret seal still uses its 10-skin roster. Secrets from other crates never
 * count here because only this crate's roster is considered.
 */
export function crateMilestoneRoster(crateId: CrateId): readonly SkinDef[] {
  const all = crateSkins(crateId);
  const regular = all.filter((skin) => (skin.collectionTier ?? skin.character?.tier) !== 'secret');
  const roster = regular.length >= CRATE_MILESTONE_SKINS ? regular : all;
  return roster.slice(0, CRATE_MILESTONE_SKINS);
}

export function crateMilestoneProgress(crateId: CrateId, owned: ReadonlySet<string>): CrateMilestoneProgress {
  const roster = crateMilestoneRoster(crateId);
  let count = 0;
  for (const skin of roster) if (owned.has(skin.id)) count += 1;
  const capped = Math.min(CRATE_MILESTONE_SKINS, count);
  return {
    owned: capped,
    required: CRATE_MILESTONE_SKINS,
    complete: count >= CRATE_MILESTONE_SKINS,
  };
}

export function completedCrateIds(owned: ReadonlySet<string>): CrateId[] {
  const completed: CrateId[] = [];
  for (const crate of CRATES) {
    if (crateMilestoneProgress(crate.id, owned).complete) completed.push(crate.id);
  }
  return completed;
}

/** Number shown in the Collection header: Milestones x/41. */
export function milestonesCompletedCount(owned: ReadonlySet<string>): number {
  return completedCrateIds(owned).length;
}

/** Parse the stored paid set: array of crate ids or an object map of crate id -> truthy. */
export function sanitizeCratePaid(raw: unknown): Set<CrateId> {
  const paid = new Set<CrateId>();
  if (Array.isArray(raw)) {
    for (const item of raw) if (isLiveCrateId(item)) paid.add(item);
  } else if (raw && typeof raw === 'object') {
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      if (isLiveCrateId(key) && (value === true || (typeof value === 'number' && value > 0))) paid.add(key);
    }
  }
  return paid;
}

export function readCratePaid(): Set<CrateId> {
  try {
    if (typeof window === 'undefined') return new Set();
    const raw = window.localStorage.getItem(CRATE_PAID_STORAGE_KEY);
    if (!raw) return new Set();
    return sanitizeCratePaid(JSON.parse(raw) as unknown);
  } catch {
    return new Set();
  }
}

export function writeCratePaid(paid: Iterable<CrateId>): CrateId[] {
  const clean = sanitizeCratePaid(Array.from(paid));
  const ordered = Array.from(clean).sort(
    (a, b) => (CRATE_ORDER.get(a) ?? Number.MAX_SAFE_INTEGER) - (CRATE_ORDER.get(b) ?? Number.MAX_SAFE_INTEGER),
  );
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(CRATE_PAID_STORAGE_KEY, JSON.stringify(ordered));
  } catch {
    /* Storage blocked: the in-memory paid set still prevents a second payment this session. */
  }
  return ordered;
}

export function isCrateMilestoneMigrationDone(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(CRATE_PAID_MIGRATED_KEY) === '1';
  } catch {
    return false;
  }
}

export function markCrateMilestoneMigrationDone(): void {
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(CRATE_PAID_MIGRATED_KEY, '1');
  } catch {
    /* Storage blocked: the in-memory paid set still protects this session. */
  }
}

/** Pure migration: every already-full crate is marked paid with no SPARKS. */
export function migrateCratePaid(owned: ReadonlySet<string>, paid: ReadonlySet<CrateId>): CrateMigrationResult {
  const next = new Set<CrateId>(paid);
  const migrated: CrateId[] = [];
  for (const crateId of completedCrateIds(owned)) {
    if (!next.has(crateId)) {
      next.add(crateId);
      migrated.push(crateId);
    }
  }
  return { paid: next, migrated, changed: migrated.length > 0 };
}

/**
 * Boot-time load: old saves (before the migration marker exists) mark every
 * already-full crate paid at +0 SPARKS. Later loads keep ready claims unclaimed.
 */
export function loadCrateMilestones(owned: ReadonlySet<string>): Set<CrateId> {
  const paid = readCratePaid();
  if (isCrateMilestoneMigrationDone()) return paid;
  const result = migrateCratePaid(owned, paid);
  if (result.changed) writeCratePaid(result.paid);
  markCrateMilestoneMigrationDone();
  return result.paid;
}

/** Pure claim rule: full crate, not paid before -> +40 SPARKS once. */
export function claimCrateMilestone(
  crateId: string,
  owned: ReadonlySet<string>,
  paid: ReadonlySet<CrateId>,
): CrateClaimResult {
  const next = new Set<CrateId>(paid);
  if (!isLiveCrateId(crateId)) {
    return { ok: false, crateId: null, paid: 0, sparks: 0, reason: 'unknown', paidSet: next };
  }
  if (next.has(crateId)) {
    return { ok: false, crateId, paid: 0, sparks: 0, reason: 'paid', paidSet: next };
  }
  if (!crateMilestoneProgress(crateId, owned).complete) {
    return { ok: false, crateId, paid: 0, sparks: 0, reason: 'locked', paidSet: next };
  }
  next.add(crateId);
  return {
    ok: true,
    crateId,
    paid: CRATE_MILESTONE_SPARKS,
    sparks: CRATE_MILESTONE_SPARKS,
    reason: 'claimed',
    paidSet: next,
  };
}
