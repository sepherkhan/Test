import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  BADGES,
  BADGE_GROUPS,
  BADGE_REWARD_TOTAL,
  WAVE5A_BADGE_IDS,
  WAVE5A_REWARD_TOTAL,
  WAVE5B_BADGE_IDS,
  WAVE5B_COUNTERS,
  WAVE5B_REWARD_TOTAL,
  WAVE5B_TIER_TOTALS,
  WAVE5_BADGE_COUNT,
  WAVE5_REWARD_TOTAL,
  badgeCounterValue,
  badgeProgress,
  badgeRuleMet,
  emptyAchPaid,
  emptyStats,
  getBadge,
  isWave5ABadgeId,
  isWave5BBadgeId,
  isWave5BadgeId,
  mergeAchPaid,
  sanitizeAchPaid,
  sameAchPaid,
} from '../src/game/badges';
import {
  WAVE5B_LEAD_COUNTER_KEYS,
  readWave5bBadgeCounter,
  readWave5bLeadCounters,
} from '../src/game/wave5bLeadCounters';
import { t } from '../src/game/strings';
import { defaultSave, mergeSaves, SaveStore, sanitizeSave } from '../src/game/save';

const ROOT = path.resolve(__dirname, '..');
const CSS = readFileSync(path.join(ROOT, 'src/style.css'), 'utf8');
const UI_SOURCE = readFileSync(path.join(ROOT, 'src/ui/ui.ts'), 'utf8');
const GAME_SOURCE = readFileSync(path.join(ROOT, 'src/game/game.ts'), 'utf8');
const NOW = Date.UTC(2026, 11, 17, 10, 0, 0);
const TODAY = '2026-12-17';

const TABLE = [
  ['w5_q1', 'Quest Day', '任务一天', 'nd.st.qDays', 1, 'bronze', 30],
  ['w5_q7', 'Quest Week', '任务一周', 'nd.st.qBest', 7, 'silver', 60],
  ['w5_q30', 'Quest Month', '任务一月', 'nd.st.qBest', 30, 'gold', 120],
  ['w5_p1', 'Practice One', '练习一次', 'nd.st.pracRuns', 1, 'bronze', 30],
  ['w5_p5', 'Practice Five', '练习五王', 'nd.st.pracBosses', 5, 'gold', 100],
  ['w5_sh1', 'First Share', '初次分享', 'nd.st.shares', 1, 'bronze', 30],
  ['w5_sh10', 'Share Ten', '分享十次', 'nd.st.shares', 10, 'silver', 60],
  ['w5_lv10', 'Replay Ten', '重玩十次', 'nd.st.lvReplay', 10, 'silver', 60],
  ['w5_inf1', 'Modded Run', '改装一局', 'nd.st.modRuns', 1, 'bronze', 30],
  ['w5_inf10', 'Modded Ten', '改装十局', 'nd.st.modRuns', 10, 'gold', 80],
  ['w5_s2', 'Season Two', '两个赛季', 'nd.st.seasons', 2, 'silver', 60],
] as const;

function fresh(): SaveStore {
  window.localStorage.clear();
  return new SaveStore();
}

function writeKey(key: string, value: string | number): void {
  window.localStorage.setItem(key, String(value));
}

function writeAllThresholds(): void {
  writeKey(WAVE5B_LEAD_COUNTER_KEYS.qDays, 1);
  writeKey(WAVE5B_LEAD_COUNTER_KEYS.qBest, 30);
  writeKey(WAVE5B_LEAD_COUNTER_KEYS.pracRuns, 1);
  writeKey(WAVE5B_LEAD_COUNTER_KEYS.pracBosses, 5);
  writeKey(WAVE5B_LEAD_COUNTER_KEYS.shares, 10);
  writeKey(WAVE5B_LEAD_COUNTER_KEYS.lvReplay, 10);
  writeKey(WAVE5B_LEAD_COUNTER_KEYS.modRuns, 10);
  writeKey(WAVE5B_LEAD_COUNTER_KEYS.seasons, 2);
}

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('wave 5b catalogue', () => {
  it('has the exact 11 ids, EN/zh names, tiers and SPARKS with totals 660 and tier totals', () => {
    expect(WAVE5B_BADGE_IDS).toEqual(TABLE.map((row) => row[0]));
    expect(TABLE.reduce((sum, row) => sum + row[6], 0)).toBe(660);
    expect(WAVE5B_REWARD_TOTAL).toBe(660);
    const byTier = { bronze: 0, silver: 0, gold: 0 };
    for (const [id, name, nameZh, counter, threshold, tier, reward] of TABLE) {
      const def = getBadge(id)!;
      expect(def, id).toBeTruthy();
      expect(def.name).toBe(name);
      expect(def.nameZh).toBe(nameZh);
      expect(def.tier).toBe(tier);
      expect(def.reward).toBe(reward);
      expect(def.claimTap).toBe(true);
      expect(def.rule.length).toBeGreaterThan(3);
      expect(def.ruleZh).toMatch(/[\u4e00-\u9fff]/);
      expect(t(`badge.${id}.name`)).toBe(name);
      expect(t(`badge.${id}.name`, 'zh')).toBe(nameZh);
      expect(t(`badge.${id}.rule`)).toBe(def.rule);
      expect(t(`badge.${id}.rule`, 'zh')).toBe(def.ruleZh);
      expect(WAVE5B_COUNTERS[id]).toEqual({ counter, threshold });
      expect(isWave5BBadgeId(id)).toBe(true);
      expect(isWave5BadgeId(id)).toBe(true);
      expect(isWave5ABadgeId(id)).toBe(false);
      byTier[tier] += reward;
    }
    expect(byTier).toEqual(WAVE5B_TIER_TOTALS);
    expect(WAVE5B_TIER_TOTALS).toEqual({ bronze: 120, silver: 240, gold: 300 });
    expect(BADGES).toHaveLength(116);
    expect(BADGES.filter((def) => def.claimTap).map((def) => def.id)).toEqual([...WAVE5A_BADGE_IDS, ...WAVE5B_BADGE_IDS]);
  });

  it('has one exact id per badge and zero overlap with old or wave 5a ids', () => {
    const oldIds = BADGES.filter((def) => !def.claimTap).map((def) => def.id);
    expect(new Set(WAVE5B_BADGE_IDS).size).toBe(11);
    expect(oldIds).toHaveLength(91);
    for (const id of WAVE5B_BADGE_IDS) {
      expect(oldIds).not.toContain(id);
      expect(WAVE5A_BADGE_IDS).not.toContain(id);
      expect(id.startsWith('w5_')).toBe(true);
      expect(id.startsWith('w4_')).toBe(false);
      expect(id.startsWith('ach_')).toBe(false);
    }
    expect(BADGES.filter((def) => def.claimTap).every((def) => String(def.id).startsWith('w5_'))).toBe(true);
    for (const group of BADGE_GROUPS) expect(BADGES.some((def) => def.group === group.id)).toBe(true);
  });

  it('stacks wave 5a + 5b to 25 badges and 1,400 SPARKS, and the full stack to 115 / 4,995', () => {
    expect(WAVE5_BADGE_COUNT).toBe(25);
    expect(WAVE5A_BADGE_IDS.length + WAVE5B_BADGE_IDS.length).toBe(25);
    expect(WAVE5A_REWARD_TOTAL + WAVE5B_REWARD_TOTAL).toBe(1400);
    expect(WAVE5_REWARD_TOTAL).toBe(1400);
    expect(BADGE_REWARD_TOTAL).toBe(4995);
    // Waves 2-4 on pass-d-integration: 90 badges / 3,595 SPARKS.
    expect(91 + WAVE5_BADGE_COUNT).toBe(116);
    expect(3595 + WAVE5_REWARD_TOTAL).toBe(4995);
  });
});

describe('wave 5b guarded counter reads and progress', () => {
  it('fresh save shows 0 progress for every wave 5b badge and pays nothing on sync', () => {
    const save = fresh();
    const res = save.syncBadges(null, TODAY, NOW);
    expect(res).toEqual({ newly: [], changed: true });
    expect(save.current.badges).toEqual([]);
    expect(save.current.sparks).toBe(0);
    expect(save.current.achPaid).toEqual(emptyAchPaid());
    expect(Object.keys(window.localStorage).filter((key) => key.startsWith('nd.st.'))).toEqual([]);
    for (const [id, , , , threshold] of TABLE) {
      expect(badgeCounterValue(id, save.current, null), id).toBe(0);
      expect(badgeProgress(id, save.current, null), id).toEqual({ value: 0, target: threshold });
      expect(badgeRuleMet(id, save.current, null), id).toBe(false);
      const claim = save.claimBadge(id, null, TODAY, NOW);
      expect(claim.ok, id).toBe(false);
      expect(claim.paid, id).toBe(0);
      expect(claim.reason, id).toBe('locked');
    }
    expect(save.current.sparks).toBe(0);
    expect(Object.values(save.current.achPaid).filter(Boolean)).toHaveLength(0);
    expect(Object.keys(window.localStorage).filter((key) => key.startsWith('nd.st.'))).toEqual([]);
  });

  it('reads every counter key directly and fires each threshold exactly', () => {
    const save = fresh();
    const check = (id: string, met: boolean, value: number, target: number) => {
      expect(badgeRuleMet(id as never, save.current, null), id).toBe(met);
      expect(badgeProgress(id as never, save.current, null), id).toEqual({ value, target });
    };

    writeKey('nd.st.qDays', 1);
    check('w5_q1', true, 1, 1);
    writeKey('nd.st.qBest', 6);
    check('w5_q7', false, 6, 7);
    writeKey('nd.st.qBest', 7);
    check('w5_q7', true, 7, 7);
    check('w5_q30', false, 7, 30);
    writeKey('nd.st.qBest', 30);
    check('w5_q30', true, 30, 30);

    writeKey('nd.st.pracRuns', 1);
    check('w5_p1', true, 1, 1);
    writeKey('nd.st.pracBosses', 4);
    check('w5_p5', false, 4, 5);
    writeKey('nd.st.pracBosses', 5);
    check('w5_p5', true, 5, 5);

    writeKey('nd.st.shares', 9);
    check('w5_sh1', true, 1, 1);
    check('w5_sh10', false, 9, 10);
    writeKey('nd.st.shares', 10);
    check('w5_sh10', true, 10, 10);

    writeKey('nd.st.lvReplay', 9);
    check('w5_lv10', false, 9, 10);
    writeKey('nd.st.lvReplay', 10);
    check('w5_lv10', true, 10, 10);

    writeKey('nd.st.modRuns', 1);
    check('w5_inf1', true, 1, 1);
    writeKey('nd.st.modRuns', 10);
    check('w5_inf10', true, 10, 10);

    writeKey('nd.st.seasons', 1);
    check('w5_s2', false, 1, 2);
    writeKey('nd.st.seasons', 2);
    check('w5_s2', true, 2, 2);
  });

  it('guards missing, malformed, negative and blocked storage as 0 without writing keys', () => {
    window.localStorage.clear();
    expect(readWave5bLeadCounters()).toEqual({
      qDays: 0,
      qBest: 0,
      seasons: 0,
      seasonClaims: 0,
      seasonBest: 0,
      lvReplay: 0,
      shares: 0,
      pracRuns: 0,
      pracBosses: 0,
      modRuns: 0,
    });
    expect(window.localStorage.length).toBe(0);

    writeKey('nd.st.qDays', 'abc');
    writeKey('nd.st.qBest', -7);
    writeKey('nd.st.seasons', 'Infinity');
    writeKey('nd.st.shares', '');
    writeKey('nd.st.lvReplay', '12.9');
    expect(readWave5bLeadCounters()).toMatchObject({
      qDays: 0,
      qBest: 0,
      seasons: 0,
      shares: 0,
      lvReplay: 12,
    });

    const blocked = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(readWave5bBadgeCounter('nd.st.qDays')).toBe(0);
    expect(readWave5bLeadCounters().pracBosses).toBe(0);
    blocked.mockRestore();
  });

  it('reads nd.st.pracBosses, with the finish record only as a guarded fallback', () => {
    window.localStorage.clear();
    writeKey('nd.st.pracBossRecord', JSON.stringify([1, 2, 3, 4, 5, 5, 0, -2, 'x']));
    const save = fresh();
    // fresh() clears storage; seed after it.
    writeKey('nd.st.pracBossRecord', JSON.stringify([1, 2, 3, 4, 5, 5, 0, -2, 'x']));
    expect(badgeRuleMet('w5_p5', save.current, null)).toBe(true);
    expect(badgeProgress('w5_p5', save.current, null)).toEqual({ value: 5, target: 5 });
    // A present nd.st.pracBosses value is authoritative.
    writeKey('nd.st.pracBosses', 2);
    expect(badgeRuleMet('w5_p5', save.current, null)).toBe(false);
    expect(badgeProgress('w5_p5', save.current, null)).toEqual({ value: 2, target: 5 });
  });

  it('calm and reduce motion use the same counters and badge outcomes', () => {
    const save = fresh();
    document.body.innerHTML = '<div id="app" data-calm="true" data-reduce-motion="true"></div>';
    writeAllThresholds();
    for (const [id] of TABLE) expect(badgeRuleMet(id, save.current, null), id).toBe(true);
    const claim = save.claimBadge('w5_q1', null, TODAY, NOW);
    expect(claim.ok).toBe(true);
    expect(claim.paid).toBe(30);
    document.body.innerHTML = '';
  });
});

describe('wave 5b claim guard and persistence', () => {
  it('pays once on a claim tap, sets 11 achPaid entries for 660 total, and a second tap pays 0', () => {
    const save = fresh();
    writeAllThresholds();
    const before = save.current.sparks;
    let total = 0;
    for (const id of WAVE5B_BADGE_IDS) {
      const claim = save.claimBadge(id, null, TODAY, NOW);
      expect(claim.ok, id).toBe(true);
      expect(claim.paid, id).toBe(getBadge(id)!.reward);
      total += claim.paid;
    }
    expect(total).toBe(660);
    expect(save.current.sparks).toBe(before + 660);
    expect(Object.values(save.current.achPaid).filter(Boolean)).toHaveLength(11);
    expect(save.current.badges.filter((record) => isWave5BBadgeId(record.id))).toHaveLength(11);
    for (const id of WAVE5B_BADGE_IDS) expect(save.current.achPaid[id], id).toBe(true);

    const afterFirst = save.current.sparks;
    for (const id of WAVE5B_BADGE_IDS) {
      const again = save.claimBadge(id, null, TODAY, NOW + 100);
      expect(again.ok, id).toBe(false);
      expect(again.paid, id).toBe(0);
      expect(again.reason, id).toBe('paid');
    }
    expect(save.current.sparks).toBe(afterFirst);

    const reloaded = new SaveStore();
    expect(Object.values(reloaded.current.achPaid).filter(Boolean)).toHaveLength(11);
    expect(reloaded.current.sparks).toBe(afterFirst);
    expect(reloaded.claimBadge('w5_q1', null, TODAY, NOW + 200).paid).toBe(0);
  });

  it('never auto-pays on load or sync even when every wave 5b counter is met', () => {
    const save = fresh();
    writeAllThresholds();
    const before = save.current.sparks;
    const res = save.syncBadges(null, TODAY, NOW);
    expect(res.newly.filter((id) => isWave5BBadgeId(id))).toEqual([]);
    expect(save.current.badges.filter((record) => isWave5BBadgeId(record.id))).toEqual([]);
    expect(save.current.sparks).toBe(before);
    expect(Object.values(save.current.achPaid).filter(Boolean)).toHaveLength(0);
    for (const [id] of TABLE) expect(badgeRuleMet(id, save.current, null), id).toBe(true);

    const reloaded = new SaveStore();
    reloaded.syncBadges(null, TODAY, NOW + 1000);
    expect(reloaded.current.sparks).toBe(before);
    expect(reloaded.current.badges.filter((record) => isWave5BBadgeId(record.id))).toEqual([]);
  });

  it('does not pay a locked badge, and merge/sanitize keep wave 5b achPaid once', () => {
    const save = fresh();
    const locked = save.claimBadge('w5_inf10', null, TODAY, NOW);
    expect(locked).toMatchObject({ ok: false, paid: 0, sparks: 0, reward: 0, reason: 'locked' });

    const old = { ...defaultSave() } as Record<string, unknown>;
    delete old.achPaid;
    delete old.stats;
    const sanitized = sanitizeSave(old);
    expect(sanitized.achPaid).toEqual(emptyAchPaid());
    expect(sanitized.stats).toEqual(emptyStats());

    const a = { ...defaultSave(), achPaid: { ...emptyAchPaid(), w5_q1: true } };
    const b = { ...defaultSave(), achPaid: { ...emptyAchPaid(), w5_p5: true } };
    const merged = mergeSaves(a, b);
    expect(merged.achPaid.w5_q1).toBe(true);
    expect(merged.achPaid.w5_p5).toBe(true);
    expect(merged.achPaid.w5_s2).toBeUndefined();
    expect(mergeAchPaid(a.achPaid, b.achPaid)).toEqual(merged.achPaid);
    expect(sameAchPaid(merged.achPaid, { w5_q1: true, w5_p5: true })).toBe(true);
    expect(sanitizeAchPaid({ w5_q1: true, w5_p5: 'yes', rogue: true })).toEqual({ ...emptyAchPaid(), w5_q1: true });

    // A saved earned wave 5b record marks the guard paid so it cannot pay twice.
    const earnedRecord = sanitizeSave({
      ...defaultSave(),
      badges: [{ id: 'w5_sh10', at: NOW, date: TODAY }],
    });
    expect(earnedRecord.achPaid.w5_sh10).toBe(true);
  });
});

describe('wave 5b static unlock toast and styles', () => {
  it('queues one static claim toast from the claim tap with no new timer', () => {
    expect(GAME_SOURCE).toContain('this.ui.showBadgeToast(def, result.paid)');
    expect(UI_SOURCE).toContain('showBadgeToast(def: BadgeDef, reward: number = def.reward ?? 0)');
    const start = UI_SOURCE.indexOf('showBadgeToast(');
    const end = UI_SOURCE.indexOf('private hasAchievementToast', start);
    const block = UI_SOURCE.slice(start, end);
    expect(block).not.toMatch(/setTimeout|setInterval|requestAnimationFrame/);
    expect(block).toContain('this.achToastQueue.push');
  });

  it('reuses the wave 5a static claim styles with calm and reduce motion intact', () => {
    expect(CSS).toContain('Wave 5b claim badges reuse these rules');
    const block = CSS.slice(CSS.indexOf('Wave 5a claim badges'), CSS.indexOf('/* RETENTION QUICK-WINS'));
    expect(block).not.toContain('@keyframes');
    expect(block).not.toContain('animation-name');
    expect(block).toContain('transition-duration: 160ms');
    expect(block).toContain("#app[data-calm='true']");
    expect(block).toContain("#app[data-reduce-motion='true']");
    expect(block).toContain('prefers-reduced-motion: reduce');
  });
});
