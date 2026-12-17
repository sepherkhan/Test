/**
 * CRATE WAVE 5 name and ID gate (build blocker + unit test).
 *
 * Compares the 90 new skin names and ids with the 220 existing names and ids:
 *   - EN names: trim, lowercase, collapse spaces, max 14 code points.
 *   - ZH names: trim, remove spaces and punctuation, max 6 code points.
 *   - ID: exact match.
 * Fails on any EN/EN match, ZH/ZH match, ID/ID match, or repeat among the new
 * skins.
 */

import { checkCrateWave3Names, type GateReport, type GateSkin } from './cratesWave3Gate';

export const WAVE5_MAX_EN_LENGTH = 14;
export const WAVE5_MAX_ZH_LENGTH = 6;

export function checkCrateWave5Names(
  live: readonly GateSkin[],
  added: readonly GateSkin[],
): GateReport {
  return checkCrateWave3Names(live, added, {
    requireLiveCount: 220,
    requireAddedCount: 90,
    maxEnLength: WAVE5_MAX_EN_LENGTH,
    maxZhLength: WAVE5_MAX_ZH_LENGTH,
  });
}

/** Throw when the gate fails, so build and tests stop. */
export function assertCrateWave5Names(
  live: readonly GateSkin[],
  added: readonly GateSkin[],
): GateReport {
  const report = checkCrateWave5Names(live, added);
  if (!report.ok) {
    throw new Error(`CRATE WAVE 5 name gate failed:\n- ${report.violations.join('\n- ')}`);
  }
  return report;
}
