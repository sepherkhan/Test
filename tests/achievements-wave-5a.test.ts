import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  BADGES,
  BADGE_GROUPS,
  WAVE5A_BADGE_IDS,
  WAVE5B_BADGE_IDS,
  WAVE5A_COUNTERS,
  WAVE5A_REWARD_TOTAL,
  WAVE5A_TIER_TOTALS,
  badgeProgress,
  badgeRuleMet,
  emptyAchPaid,
  emptyStats,
  getBadge,
  isWave5BadgeId,
  mergeAchPaid,
  sanitizeAchPaid,
} from '../src/game/badges';
import { t } from '../src/game/strings';
import { STORAGE_KEYS } from '../src/game/config';
import { defaultSave, mergeSaves, SaveStore, sanitizeSave } from '../src/game/save';
import { ALL_SKINS, CRATE_LOOT_CATALOGUES, STARTER_SKIN_ID } from '../src/game/skins';
import { BADGES_TEXT, BadgesUI } from '../src/ui/badges';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS = readFileSync(path.join(ROOT, 'src/style.css'), 'utf8');
const NOW = Date.UTC(2026, 11, 17, 10, 0, 0);
const TODAY = '2026-12-17';

const TABLE = [
  ['w5_col1', 'First Find', '初次收藏', 1, 'bronze', 30],
  ['w5_col110', 'Big Shelf', '收藏大户', 110, 'gold', 80],
  ['w5_colcrate', 'Full Crate', '整箱收齐', 1, 'silver', 50],
  ['w5_dup1', 'First Repeat', '首次重复', 1, 'bronze', 20],
  ['w5_dup50', 'Repeat Master', '重复达人', 50, 'gold', 80],
  ['w5_wk1', 'On the Board', '首次上榜', 1, 'bronze', 30],
  ['w5_wk8', 'Board Regular', '周周上榜', 8, 'gold', 80],
  ['w5_s1', 'First Tier', '首个档位', 1, 'bronze', 30],
  ['w5_s6', 'Season Climber', '赛季攀登', 6, 'gold', 100],
  ['w5_c1', 'Calm Start', '初次平静', 1, 'bronze', 30],
  ['w5_c10', 'Calm Ten', '平静十次', 10, 'silver', 60],
  ['w5_c50', 'Calm Fifty', '平静五十', 50, 'gold', 90],
  ['w5_g1', 'Guide Done', '完成引导', 1, 'bronze', 30],
  ['w5_lv70', 'Level 70', '关卡七十', 70, 'bronze', 30],
] as const;

function fresh(): SaveStore {
  window.localStorage.clear();
  return new SaveStore();
}

function makeEligible(save: SaveStore): void {
  const skins = ALL_SKINS.slice(0, 110).map((skin) => skin.id);
  const crate = CRATE_LOOT_CATALOGUES.spaceship.map((entry) => entry.id);
  save.mergeWrite({
    owned: [STARTER_SKIN_ID, ...new Set([...skins, ...crate])],
    dupCount: 50,
    stats: {
      ...emptyStats(),
      weeklyPosts: 8,
      seasonClaims: 6,
      calmRuns: 50,
      guideDone: 1,
      levelSelectReach: 70,
    },
  });
}

const MARKUP = `
<section id="screen-badges">
  <b id="badges-count">0/35</b>
  <button id="btn-badges-close" type="button"></button>
  <button id="btn-badges-back" type="button"></button>
  <div id="badges-scroll"></div>
  <div id="badge-detail" hidden>
    <div class="badge-detail__card">
      <button id="btn-badge-detail-close" type="button"></button>
      <div id="badge-detail-icon"></div>
      <p id="badge-detail-group"></p>
      <h3 id="badge-detail-name"></h3>
      <p id="badge-detail-name-zh"></p>
      <p id="badge-detail-rule"></p>
      <p id="badge-detail-rule-zh"></p>
      <div id="badge-detail-progress" hidden>
        <span id="badge-detail-progress-label"></span>
        <b id="badge-detail-progress-text"></b>
        <div id="badge-detail-track"><i id="badge-detail-fill"></i></div>
      </div>
      <p id="badge-detail-state"></p>
      <button id="btn-badge-claim" type="button" hidden></button>
    </div>
  </div>
</section>`;

let ui: BadgesUI | null = null;

beforeEach(() => {
  document.body.innerHTML = MARKUP;
});

afterEach(() => {
  ui?.destroy();
  ui = null;
  document.body.innerHTML = '';
});

describe('wave 5a catalogue', () => {
  it('has the exact 14 ids, EN/zh names, tiers and SPARKS with totals 740 and tier totals', () => {
    expect(WAVE5A_BADGE_IDS).toEqual(TABLE.map((row) => row[0]));
    expect(TABLE.reduce((sum, row) => sum + row[5], 0)).toBe(740);
    expect(WAVE5A_REWARD_TOTAL).toBe(740);
    const byTier = { bronze: 0, silver: 0, gold: 0 };
    for (const [id, name, nameZh, threshold, tier, reward] of TABLE) {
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
      expect(WAVE5A_COUNTERS[id].threshold).toBe(threshold);
      expect(isWave5BadgeId(id)).toBe(true);
      byTier[tier] += reward;
    }
    expect(byTier).toEqual(WAVE5A_TIER_TOTALS);
    expect(BADGES).toHaveLength(116);
    expect(BADGES.filter((def) => def.claimTap).map((def) => def.id)).toEqual([...WAVE5A_BADGE_IDS, ...WAVE5B_BADGE_IDS]);
  });

  it('has one exact id per badge and zero overlap with the old live badge ids', () => {
    const oldIds = BADGES.filter((def) => !def.claimTap).map((def) => def.id);
    expect(new Set(WAVE5A_BADGE_IDS).size).toBe(14);
    expect(oldIds).toHaveLength(91);
    for (const id of WAVE5A_BADGE_IDS) expect(oldIds).not.toContain(id);
    expect(BADGES.filter((def) => def.claimTap).every((def) => String(def.id).startsWith('w5_'))).toBe(true);
    for (const group of BADGE_GROUPS) expect(BADGES.some((def) => def.group === group.id)).toBe(true);
  });
});

describe('wave 5a progress and claim guard', () => {
  it('fresh save shows 0 progress for every wave 5a badge and pays nothing on sync', () => {
    const save = fresh();
    const res = save.syncBadges(null, TODAY, NOW);
    expect(res).toEqual({ newly: [], changed: true });
    expect(save.current.badges).toEqual([]);
    expect(save.current.sparks).toBe(0);
    expect(save.current.achPaid).toEqual(emptyAchPaid());
    for (const id of WAVE5A_BADGE_IDS) {
      expect(badgeProgress(id, save.current, null)?.value, id).toBe(0);
      expect(badgeRuleMet(id, save.current, null), id).toBe(false);
      const claim = save.claimBadge(id, null, TODAY, NOW);
      expect(claim.ok, id).toBe(false);
      expect(claim.paid, id).toBe(0);
      expect(claim.reason, id).toBe('locked');
    }
    expect(save.current.sparks).toBe(0);
    expect(Object.values(save.current.achPaid).filter(Boolean)).toHaveLength(0);
  });

  it('tracks every counter threshold through live data and note methods', () => {
    const save = fresh();
    expect(badgeRuleMet('w5_colcrate', save.current, null)).toBe(false);
    save.mergeWrite({ owned: [STARTER_SKIN_ID, ALL_SKINS[1].id] });
    expect(badgeRuleMet('w5_col1', save.current, null)).toBe(true);
    expect(badgeRuleMet('w5_col110', save.current, null)).toBe(false);

    save.mergeWrite({ owned: ALL_SKINS.slice(0, 110).map((skin) => skin.id) });
    expect(badgeProgress('w5_col110', save.current, null)).toEqual({ value: 110, target: 110 });
    expect(badgeRuleMet('w5_col110', save.current, null)).toBe(true);
    expect(badgeRuleMet('w5_colcrate', save.current, null)).toBe(true);

    expect(badgeRuleMet('w5_dup1', save.current, null)).toBe(false);
    save.mergeWrite({ dupCount: 1 });
    expect(badgeRuleMet('w5_dup1', save.current, null)).toBe(true);
    expect(badgeRuleMet('w5_dup50', save.current, null)).toBe(false);
    save.mergeWrite({ dupCount: 50 });
    expect(badgeRuleMet('w5_dup50', save.current, null)).toBe(true);

    for (let i = 0; i < 8; i++) save.noteWeeklyPost();
    expect(badgeRuleMet('w5_wk1', save.current, null)).toBe(true);
    expect(badgeRuleMet('w5_wk8', save.current, null)).toBe(true);

    for (let i = 0; i < 6; i++) save.noteSeasonClaim();
    expect(badgeRuleMet('w5_s1', save.current, null)).toBe(true);
    expect(badgeRuleMet('w5_s6', save.current, null)).toBe(true);

    for (let i = 0; i < 50; i++) save.noteCalmRun();
    expect(badgeRuleMet('w5_c1', save.current, null)).toBe(true);
    expect(badgeRuleMet('w5_c10', save.current, null)).toBe(true);
    expect(badgeRuleMet('w5_c50', save.current, null)).toBe(true);

    expect(badgeRuleMet('w5_g1', save.current, null)).toBe(false);
    save.setOnboarded();
    expect(save.current.stats.guideDone).toBe(1);
    expect(badgeRuleMet('w5_g1', save.current, null)).toBe(true);

    expect(badgeRuleMet('w5_lv70', save.current, null)).toBe(false);
    save.noteLevelSelectReach(70);
    expect(badgeProgress('w5_lv70', save.current, null)).toEqual({ value: 70, target: 70 });
    expect(badgeRuleMet('w5_lv70', save.current, null)).toBe(true);
  });

  it('never auto-pays on load or sync even when every rule is met', () => {
    const save = fresh();
    save.syncBadges(null, TODAY, NOW);
    makeEligible(save);
    const before = save.current.sparks;
    const res = save.syncBadges(null, TODAY, NOW);
    expect(res.newly.filter((id) => isWave5BadgeId(id))).toEqual([]);
    expect(save.current.badges.filter((record) => isWave5BadgeId(record.id))).toEqual([]);
    expect(save.current.sparks).toBe(before);
    expect(Object.values(save.current.achPaid).filter(Boolean)).toHaveLength(0);
    for (const id of WAVE5A_BADGE_IDS) expect(badgeRuleMet(id, save.current, null), id).toBe(true);

    // A reload from storage also pays nothing.
    const reloaded = new SaveStore();
    reloaded.syncBadges(null, TODAY, NOW + 1000);
    expect(reloaded.current.sparks).toBe(before);
    expect(reloaded.current.badges.filter((record) => isWave5BadgeId(record.id))).toEqual([]);
  });

  it('pays once on a claim tap, sets 14 achPaid entries for 740 total, and a second tap pays 0', () => {
    const save = fresh();
    makeEligible(save);
    const before = save.current.sparks;
    let total = 0;
    for (const id of WAVE5A_BADGE_IDS) {
      const claim = save.claimBadge(id, null, TODAY, NOW);
      expect(claim.ok, id).toBe(true);
      expect(claim.paid, id).toBe(getBadge(id)!.reward);
      total += claim.paid;
    }
    expect(total).toBe(740);
    expect(save.current.sparks).toBe(before + 740);
    expect(Object.values(save.current.achPaid).filter(Boolean)).toHaveLength(14);
    expect(save.current.badges.filter((record) => isWave5BadgeId(record.id))).toHaveLength(14);
    for (const id of WAVE5A_BADGE_IDS) expect(save.current.achPaid[id], id).toBe(true);

    const afterFirst = save.current.sparks;
    for (const id of WAVE5A_BADGE_IDS) {
      const again = save.claimBadge(id, null, TODAY, NOW + 100);
      expect(again.ok, id).toBe(false);
      expect(again.paid, id).toBe(0);
      expect(again.reason, id).toBe('paid');
    }
    expect(save.current.sparks).toBe(afterFirst);

    const reloaded = new SaveStore();
    expect(Object.values(reloaded.current.achPaid).filter(Boolean)).toHaveLength(14);
    expect(reloaded.current.sparks).toBe(afterFirst);
    expect(reloaded.claimBadge('w5_col1', null, TODAY, NOW + 200).paid).toBe(0);
  });

  it('does not pay a locked badge, and merge/sanitize keep achPaid paid once across tabs and old saves', () => {
    const save = fresh();
    const locked = save.claimBadge('w5_lv70', null, TODAY, NOW);
    expect(locked).toMatchObject({ ok: false, paid: 0, sparks: 0, reward: 0, reason: 'locked' });

    const old = { ...defaultSave() } as Record<string, unknown>;
    delete old.achPaid;
    delete old.stats;
    const sanitized = sanitizeSave(old);
    expect(sanitized.achPaid).toEqual(emptyAchPaid());
    expect(sanitized.stats).toEqual(emptyStats());

    const a = { ...defaultSave(), achPaid: { ...emptyAchPaid(), w5_col1: true } };
    const b = { ...defaultSave(), achPaid: { ...emptyAchPaid(), w5_dup50: true } };
    const merged = mergeSaves(a, b);
    expect(merged.achPaid.w5_col1).toBe(true);
    expect(merged.achPaid.w5_dup50).toBe(true);
    expect(merged.achPaid.w5_c50).toBeUndefined();
    expect(sanitizeAchPaid({ w5_col1: true, w5_dup50: 'yes', rogue: true })).toEqual({ ...emptyAchPaid(), w5_col1: true });
    expect(mergeAchPaid(a.achPaid, b.achPaid)).toEqual(merged.achPaid);

    // A saved earned wave 5a badge marks the guard paid so it cannot pay twice after reload.
    const earnedRecord = sanitizeSave({
      ...defaultSave(),
      badges: [{ id: 'w5_col1', at: NOW, date: TODAY }],
    });
    expect(earnedRecord.achPaid.w5_col1).toBe(true);
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEYS.save) ?? '{}')).toBeTruthy();
  });
});

describe('wave 5a UI, calm and reduce motion', () => {
  it('claims only on the explicit claim button tap, keeps the popup open, and hides the button after payment', () => {
    const save = fresh();
    save.mergeWrite({ owned: [STARTER_SKIN_ID, ALL_SKINS[1].id], sparks: 100 });
    const claims: string[] = [];
    ui = new BadgesUI(
      () => {},
      (id) => {
        claims.push(id);
        const result = save.claimBadge(id, null, TODAY, NOW);
        ui!.render(save.current, null, id);
      },
    );
    ui.render(save.current, null);
    const tile = document.getElementById('badges-scroll')!.querySelector<HTMLButtonElement>('.badge-tile[data-badge="w5_col1"]')!;
    expect(tile.classList.contains('is-claimable')).toBe(true);
    expect(tile.textContent).toContain('CLAIM +30 SPARKS');
    expect(tile.textContent).not.toContain('领取');

    // Opening the detail never pays; only the claim tap does.
    tile.click();
    expect(claims).toEqual([]);
    const btn = document.getElementById('btn-badge-claim') as HTMLButtonElement;
    expect(btn.hidden).toBe(false);
    expect(btn.textContent).toContain('+30 SPARKS');
    expect(document.getElementById('badge-detail-state')!.dataset.state).toBe('ready');
    btn.click();
    expect(claims).toEqual(['w5_col1']);
    expect(save.current.sparks).toBe(130);
    expect(document.getElementById('badge-detail')!.hidden).toBe(false);
    expect(document.getElementById('badge-detail-state')!.dataset.state).toBe('earned');
    expect(btn.hidden).toBe(true);
    expect(BADGES_TEXT.claimZh).toBe('领取');
    expect(BADGES_TEXT.readyZh).toBe('可领取');
  });

  it('shows 0 progress for fresh wave 5a badges and marks eligible tiles without pulsing markup', () => {
    const save = fresh();
    ui = new BadgesUI(() => {});
    ui.render(save.current, null);
    const scroll = document.getElementById('badges-scroll')!;
    for (const id of WAVE5A_BADGE_IDS) {
      const tile = scroll.querySelector<HTMLButtonElement>(`.badge-tile[data-badge="${id}"]`)!;
      expect(tile.dataset.claimable).toBe('false');
      expect(tile.querySelector('.badge-tile__progress')?.textContent ?? '').toMatch(/^0 \/ \d+/);
      expect(tile.textContent).toContain(getBadge(id)!.nameZh);
    }
    // Wave 5a styles are static: no keyframes, and calm/RM keep a 160 ms fade.
    const block = CSS.slice(CSS.indexOf('Wave 5a claim badges'), CSS.indexOf('/* RETENTION QUICK-WINS'));
    expect(block).not.toContain('@keyframes');
    expect(block).toContain('transition-duration: 160ms');
    expect(block).toContain("#app[data-calm='true']");
    expect(block).toContain("#app[data-reduce-motion='true']");
    expect(block).toContain('prefers-reduced-motion: reduce');
    expect(block).not.toContain('animation-name');
    expect(HTML).toContain('id="btn-badge-claim"');
    expect(HTML).toContain('<b id="badges-count">0 / 116</b>');
  });
});
