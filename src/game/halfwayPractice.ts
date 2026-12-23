import { MAX_LEVEL, targetFor } from './levels';

/** Half-way practice start time: floor(T(L) / 2), where T(L) = 30 + L seconds. */
export function halfwayTimeSeconds(level: number): number {
  const id = Number.isFinite(level) ? Math.max(1, Math.min(MAX_LEVEL, Math.round(level))) : 1;
  return Math.floor(targetFor(id) / 2);
}

/** True only when the level is in the cleared-level list. */
export function halfwayPracticeAvailable(
  cleared: { has(value: number): boolean },
  level: number,
): boolean {
  if (!Number.isFinite(level)) return false;
  const id = Math.round(level);
  return id >= 1 && id <= MAX_LEVEL && cleared.has(id);
}

/**
 * Boss spawn time for a half-way practice start.
 * The boss keeps its normal spawn time when that time is still ahead;
 * if the normal time is already past, it appears after 1 s.
 */
export function halfwayBossSpawnTime(startTime: number, normalSpawnTime: number): number {
  if (!Number.isFinite(startTime) || startTime <= 0) return normalSpawnTime;
  return normalSpawnTime < startTime ? startTime + 1 : normalSpawnTime;
}
