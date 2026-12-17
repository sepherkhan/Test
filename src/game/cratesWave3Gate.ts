/**
 * CRATE WAVE 3 name and ID gate (build blocker + unit test).
 *
 * Compares the 20 new OCEAN and DINOSAUR skins with the live 100 names and ids:
 *   - EN names: trim, lowercase, collapse spaces.
 *   - ZH names: trim, remove spaces and punctuation.
 *   - ID: exact match.
 * Fails on any EN/EN match, ZH/ZH match, ID/ID match, or repeat among the new
 * skins. Also checks Array.from(name).length <= 14 for both languages.
 */

export interface GateSkin {
  id: string;
  name: string;
  zhName: string;
}

export interface GateReport {
  ok: boolean;
  violations: string[];
  checkedLive: number;
  checkedNew: number;
}

export const WAVE3_MAX_NAME_LENGTH = 14;

/** EN rule: trim, lowercase, collapse internal spaces. */
export function normalizeEnName(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

/** ZH rule: trim, remove spaces and punctuation (Unicode P* categories). */
export function normalizeZhName(value: unknown): string {
  return String(value ?? '')
    .trim()
    .replace(/[\s\p{P}]/gu, '');
}

export interface GateOptions {
  /** When set, the live list must have exactly this many skins (100). */
  requireLiveCount?: number;
  /** When set, the added list must have exactly this many skins (20). */
  requireAddedCount?: number;
  /** Max EN name length in code points. Defaults to 14. */
  maxEnLength?: number;
  /** Max ZH name length in code points. Defaults to 14 (Wave 5 and Wave 6 pass 6). */
  maxZhLength?: number;
}

export function checkCrateWave3Names(
  live: readonly GateSkin[],
  added: readonly GateSkin[],
  options: GateOptions = {},
): GateReport {
  const violations: string[] = [];
  const maxEnLength = options.maxEnLength ?? WAVE3_MAX_NAME_LENGTH;
  const maxZhLength = options.maxZhLength ?? WAVE3_MAX_NAME_LENGTH;
  if (options.requireLiveCount !== undefined && live.length !== options.requireLiveCount) {
    violations.push(`live skin count is ${live.length}, expected ${options.requireLiveCount}`);
  }
  if (options.requireAddedCount !== undefined && added.length !== options.requireAddedCount) {
    violations.push(`new skin count is ${added.length}, expected ${options.requireAddedCount}`);
  }

  const liveIds = new Set<string>();
  const liveEn = new Map<string, string>();
  const liveZh = new Map<string, string>();
  for (const row of live) {
    liveIds.add(row.id);
    const en = normalizeEnName(row.name);
    const zh = normalizeZhName(row.zhName);
    if (!liveEn.has(en)) liveEn.set(en, row.id);
    if (!liveZh.has(zh)) liveZh.set(zh, row.id);
  }

  const newIds = new Map<string, string>();
  const newEn = new Map<string, string>();
  const newZh = new Map<string, string>();

  for (const row of added) {
    const id = String(row.id ?? '');
    const rawEn = String(row.name ?? '');
    const rawZh = String(row.zhName ?? '');
    const en = normalizeEnName(rawEn);
    const zh = normalizeZhName(rawZh);

    if (!id) violations.push(`empty id for ${rawEn || rawZh || 'skin'}`);
    if (liveIds.has(id)) violations.push(`ID collision with live: ${id}`);
    if (newIds.has(id)) violations.push(`ID repeat in added set: ${id} (${newIds.get(id)} and ${rawEn})`);
    else newIds.set(id, rawEn);

    if (!en) violations.push(`empty EN name for ${id}`);
    if (!zh) violations.push(`empty ZH name for ${id}`);
    if (Array.from(rawEn).length > maxEnLength) {
      violations.push(`EN name over ${maxEnLength} chars (${Array.from(rawEn).length}): ${rawEn}`);
    }
    if (Array.from(rawZh).length > maxZhLength) {
      violations.push(`ZH name over ${maxZhLength} chars (${Array.from(rawZh).length}): ${rawZh}`);
    }

    if (liveEn.has(en)) violations.push(`EN collision with live: "${rawEn}" matches ${liveEn.get(en)} (${en})`);
    if (newEn.has(en)) violations.push(`EN repeat in added set: "${rawEn}" repeats "${newEn.get(en)}" (${en})`);
    else newEn.set(en, rawEn);

    if (liveZh.has(zh)) violations.push(`ZH collision with live: "${rawZh}" matches ${liveZh.get(zh)} (${zh})`);
    if (newZh.has(zh)) violations.push(`ZH repeat in added set: "${rawZh}" repeats "${newZh.get(zh)}" (${zh})`);
    else newZh.set(zh, rawZh);
  }

  return {
    ok: violations.length === 0,
    violations,
    checkedLive: live.length,
    checkedNew: added.length,
  };
}

/** Throw when the gate fails, so build and tests stop. */
export function assertCrateWave3Names(
  live: readonly GateSkin[],
  added: readonly GateSkin[],
  options: GateOptions = {},
): GateReport {
  const report = checkCrateWave3Names(live, added, options);
  if (!report.ok) {
    throw new Error(`CRATE WAVE 3 name gate failed:\n- ${report.violations.join('\n- ')}`);
  }
  return report;
}
