/**
 * CRATE WAVE 6 name and ID gate (build blocker + unit test).
 *
 * Compares the 100 new skin names and ids with the 120 live names and ids:
 *   - EN names: trim, lowercase, collapse spaces, max 14 code points.
 *   - ZH names: trim, remove spaces and punctuation, max 6 code points.
 *   - ID: exact match.
 * Fails on any EN/EN match, ZH/ZH match, ID/ID match, or repeat among the new
 * skins.
 */

import { checkCrateWave3Names, type GateReport, type GateSkin } from './cratesWave3Gate';

export { normalizeEnName, normalizeZhName } from './cratesWave3Gate';

export const WAVE6_MAX_EN_LENGTH = 14;
export const WAVE6_MAX_ZH_LENGTH = 6;

export function checkCrateWave6Names(
  live: readonly GateSkin[],
  added: readonly GateSkin[],
): GateReport {
  return checkCrateWave3Names(live, added, {
    requireLiveCount: 120,
    requireAddedCount: 100,
    maxEnLength: WAVE6_MAX_EN_LENGTH,
    maxZhLength: WAVE6_MAX_ZH_LENGTH,
  });
}

/** Throw when the gate fails, so build and tests stop. */
export function assertCrateWave6Names(
  live: readonly GateSkin[],
  added: readonly GateSkin[],
): GateReport {
  const report = checkCrateWave6Names(live, added);
  if (!report.ok) {
    throw new Error(`CRATE WAVE 6 name gate failed:\n- ${report.violations.join('\n- ')}`);
  }
  return report;
}
