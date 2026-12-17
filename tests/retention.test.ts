import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getAchievement } from '../src/game/achievements';
import { CRATES } from '../src/game/crates';
import { LOOT_COST } from '../src/game/loot';
import {
  CRATE_SKIN_ROWS,
} from '../src/game/crates';
import {
  FEATURED_TEXT,
  NEAR_STAR3_MARGIN,
  NEXT_UNLOCK_LIMITS,
  SECRET_LEFT_TEXT,
  crateCardStatus,
  featuredCrateForKey,
  featuredCrateFor,
  nearStar3,
  nearStar3Line,
  nextUnlockLine,
  retentionDateKey,
} from '../src/game/retention';
import { showNearStar3Line, updateHomeNextUnlock } from '../src/ui/retention';
import {
  STAR_GOAL_SHARE_END,
  STAR_GOAL_SHARE_START,
  goldFor,
  perfectRunFor,
  silverFor,
} from '../src/game/levels';

const read = (...parts: string[]): string => readFileSync(resolve(process.cwd(), ...parts), 'utf8');
const html = read('index.html');
const css = read('src/style.css');

const ownedCrate = (crateId: string, count: number, includeSecret = false): Set<string> => {
  const rows = CRATE_SKIN_ROWS.filter((row) => row.crate === crateId);
  const nonSecret = rows.filter((row) => row.tier !== 'secret');
  const secret = rows.filter((row) => row.tier === 'secret');
  const picked = includeSecret ? [...secret, ...nonSecret.slice(0, Math.max(0, count - secret.length))] : nonSecret.slice(0, count);
  return new Set(picked.map((row) => row.id));
};

const levelRow = (stars: number, best: number, cleared = true) => ({ cleared, stars, best });

describe('near-win margin against the 3-star goal', () => {
  it('uses the existing star-3 curve (0.80 at L1 to 0.88 at L60)', () => {
    expect(goldFor(1)).toBe(Math.round(perfectRunFor(1) * STAR_GOAL_SHARE_START));
    expect(goldFor(60)).toBe(Math.round(perfectRunFor(60) * STAR_GOAL_SHARE_END));
    expect(nearStar3(1, 0).goal).toBe(goldFor(1));
    expect(nearStar3(60, 0).goal).toBe(goldFor(60));
  });

  it('is true only inside the small margin and below the goal', () => {
    for (const level of [1, 7, 25, 60]) {
      const goal = goldFor(level);
      const margin = Math.ceil(goal * NEAR_STAR3_MARGIN);
      const inside = nearStar3(level, goal - margin);
      expect(inside.near).toBe(true);
      expect(inside.gap).toBe(margin);
      expect(inside.margin).toBe(margin);
      // One point further away is not close.
      expect(nearStar3(level, goal - margin - 1).near).toBe(false);
      // At the goal (3 stars) there is nothing missing.
      const atGoal = nearStar3(level, goal);
      expect(atGoal.gap).toBe(0);
      expect(atGoal.near).toBe(false);
      expect(nearStar3(level, goal + 500).near).toBe(false);
      // A low score is never close.
      expect(nearStar3(level, 0).near).toBe(false);
    }
  });

  it('shows the exact missing points with SO CLOSE! and 就差一点！', () => {
    const goal = goldFor(5);
    const gap = 137;
    const line = nearStar3Line(5, goal - gap);
    expect(line).not.toBeNull();
    expect(line?.en).toBe(`SO CLOSE! ${gap} points from 3 stars`);
    expect(line?.zh).toBe(`就差一点！还差 ${gap} 分到三星`);
    expect(line?.en).toContain('SO CLOSE!');
    expect(line?.zh).toContain('就差一点！');
    // The number is the real gap between the score and goldFor(5).
    expect(line?.en).toContain(String(goal - (goal - gap)));
    expect(nearStar3Line(5, goal - 1)?.en).toContain('1 point from 3 stars');
    expect(nearStar3Line(5, goal)).toBeNull();
    expect(nearStar3Line(5, 100)).toBeNull();
    expect(nearStar3Line(5, NaN)).toBeNull();
  });
});

describe('next-unlock line picker', () => {
  it('returns nothing when nothing is close', () => {
    expect(nextUnlockLine({ levels: {}, achievements: {}, sparks: 0 })).toBeNull();
    expect(nextUnlockLine({ levels: {}, achievements: {}, sparks: LOOT_COST - NEXT_UNLOCK_LIMITS.sparks - 1 })).toBeNull();
    const far = nextUnlockLine({
      levels: { '1': levelRow(1, Math.floor(silverFor(1) / 2)) },
      achievements: {},
      sparks: 0,
    });
    expect(far).toBeNull();
  });

  it('picks the next level star when a best score is close to the next goal', () => {
    const goal = silverFor(3);
    const gap = Math.ceil(goal * 0.05);
    const line = nextUnlockLine({
      levels: { '3': levelRow(1, goal - gap) },
      achievements: {},
      sparks: 0,
    });
    expect(line).not.toBeNull();
    expect(line?.en).toContain('Level 3');
    expect(line?.en).toContain(`${gap} points to 2 stars`);
    expect(line?.zh).toContain('第 3 关');
    expect(line?.zh).toContain('2 星');

    // 2 stars close to 3 stars uses the real goldFor goal.
    const gold = goldFor(2);
    const gap3 = 80;
    const line3 = nextUnlockLine({
      levels: { '2': levelRow(2, gold - gap3) },
      achievements: {},
      sparks: 0,
    });
    expect(line3?.en).toContain('Level 2');
    expect(line3?.en).toContain(`${gap3} points to 3 stars`);
  });

  it('picks the closest next badge from the achievement table', () => {
    // 8 levels cleared with 3 stars each: 2 levels to the L10 badge.
    const levels: Record<string, ReturnType<typeof levelRow>> = {};
    for (let i = 1; i <= 8; i++) levels[String(i)] = levelRow(3, goldFor(i));
    const line = nextUnlockLine({ levels, achievements: {}, sparks: 0 });
    expect(line).not.toBeNull();
    expect(line?.en).toContain('Gauntlet Breaker');
    expect(line?.en).toContain('2 more levels');
    expect(line?.zh).toContain('破关者');
    expect(line?.zh).toContain('还差 2 关');
  });

  it('picks the next star badge when level badges are already unlocked', () => {
    const levels: Record<string, ReturnType<typeof levelRow>> = {};
    for (let i = 1; i <= 9; i++) levels[String(i)] = levelRow(3, goldFor(i)); // 27 stars
    const line = nextUnlockLine({
      levels,
      achievements: { campaign_10: { at: 1 }, perfect_10: { at: 1 } },
      sparks: 0,
    });
    expect(line?.en).toContain('Star Collector');
    expect(line?.en).toContain('3 more stars');
    expect(line?.zh).toContain('星之收藏家');
  });

  it('falls back to the next crate open when no star or badge is close', () => {
    const ready = nextUnlockLine({ levels: {}, achievements: {}, sparks: LOOT_COST });
    expect(ready?.en).toBe('Crate open ready');
    expect(ready?.zh).toBe('可开 1 个箱子');
    const close = nextUnlockLine({ levels: {}, achievements: {}, sparks: LOOT_COST - 6 });
    expect(close?.en).toBe('6 SPARKS to open a crate');
    expect(close?.zh).toBe('还差 6 SPARKS 开箱');
  });

  it('prefers a close level star over badges and the crate', () => {
    const levels: Record<string, ReturnType<typeof levelRow>> = {};
    for (let i = 1; i <= 8; i++) levels[String(i)] = levelRow(3, goldFor(i));
    levels['9'] = levelRow(3, goldFor(9));
    levels['3'] = levelRow(1, silverFor(3) - 5);
    const line = nextUnlockLine({ levels, achievements: {}, sparks: 200 });
    expect(line?.en).toContain('Level 3');
  });

  it('only names badges that exist in the real achievement table', () => {
    expect(getAchievement('campaign_10')?.name).toBe('Gauntlet Breaker');
    expect(getAchievement('stars_30')?.name).toBe('Star Collector');
  });
});

describe('featured crate of the day in UTC+8', () => {
  it('is the same all day and changes at midnight UTC+8', () => {
    // 2026-01-01 23:59:59 in UTC+8 is 15:59:59 UTC.
    const before = Date.UTC(2026, 0, 1, 15, 59, 59);
    // One second later is 2026-01-02 00:00:00 in UTC+8.
    const after = before + 1000;
    expect(retentionDateKey(before)).toBe('2026-01-01');
    expect(retentionDateKey(after)).toBe('2026-01-02');
    const a = featuredCrateFor(before);
    const b = featuredCrateFor(after);
    expect(a.dateKey).toBe('2026-01-01');
    expect(b.dateKey).toBe('2026-01-02');
    expect(a.crate.id).not.toBe(b.crate.id);
    const indexA = CRATES.findIndex((c) => c.id === a.crate.id);
    const indexB = CRATES.findIndex((c) => c.id === b.crate.id);
    expect(indexB).toBe((indexA + 1) % CRATES.length);
  });

  it('does not change at UTC midnight or local time (fixed +8 offset)', () => {
    // 2026-03-10 23:30 UTC is already 2026-03-11 07:30 in UTC+8.
    const lateUtc = Date.UTC(2026, 2, 10, 23, 30, 0);
    const earlyUtcSameDay = Date.UTC(2026, 2, 10, 0, 30, 0);
    expect(retentionDateKey(lateUtc)).toBe('2026-03-11');
    expect(retentionDateKey(earlyUtcSameDay)).toBe('2026-03-10');
    // 15:59 UTC stays on 2026-03-10 in UTC+8; 16:00 UTC flips to 2026-03-11.
    expect(retentionDateKey(Date.UTC(2026, 2, 10, 15, 59, 59))).toBe('2026-03-10');
    expect(featuredCrateFor(Date.UTC(2026, 2, 10, 15, 59, 59)).crate.id).toBe(
      featuredCrateFor(Date.UTC(2026, 2, 10, 0, 0, 0)).crate.id,
    );
    expect(featuredCrateFor(Date.UTC(2026, 2, 10, 16, 0, 0)).crate.id).toBe(
      featuredCrateFor(Date.UTC(2026, 2, 11, 0, 0, 0)).crate.id,
    );
  });

  it('is deterministic by date and cycles through all 12 crates in 12 days', () => {
    const start = Date.UTC(2026, 0, 1, 4, 0, 0);
    const seen = new Set<string>();
    for (let d = 0; d < CRATES.length; d++) {
      const ms = start + d * 24 * 60 * 60 * 1000;
      const first = featuredCrateFor(ms);
      const second = featuredCrateFor(ms + 5 * 60 * 60 * 1000); // same UTC+8 day
      expect(second.crate.id).toBe(first.crate.id);
      expect(featuredCrateForKey(first.dateKey).id).toBe(first.crate.id);
      seen.add(first.crate.id);
    }
    expect(seen.size).toBe(CRATES.length);
    // Twelve days later the rotation comes back to the same crate.
    expect(featuredCrateFor(start).crate.id).toBe(featuredCrateFor(start + CRATES.length * 24 * 60 * 60 * 1000 + 3600_000).crate.id);
  });

  it('has calm EN and zh labels and no discount or odds change', () => {
    expect(FEATURED_TEXT.en).toBe('FEATURED');
    expect(FEATURED_TEXT.zh).toBe('今日精选');
    // The retention module never reads or changes odds, costs or refunds.
    const src = read('src/game/retention.ts');
    expect(src).not.toContain('LOOT_ODDS');
    expect(src).not.toContain('DUPLICATE_REFUND');
    expect(src).not.toContain('LOOT_TEN_COST');
    expect(src).toContain('LOOT_COST');
  });
});

describe('crate card owned count and 9/10 Secret glow condition', () => {
  it('shows x/10 for each crate card', () => {
    for (const crate of CRATES) {
      const rows = CRATE_SKIN_ROWS.filter((row) => row.crate === crate.id);
      expect(rows.length).toBe(10);
      const none = crateCardStatus(crate.id, new Set());
      expect(none.progress).toBe('0/10');
      expect(none.total).toBe(10);
      expect(none.nearSecret).toBe(false);
      const five = crateCardStatus(crate.id, ownedCrate(crate.id, 5));
      expect(five.progress).toBe('5/10');
      expect(five.owned).toBe(5);
      expect(five.nearSecret).toBe(false);
      const hasSecret = rows.some((row) => row.tier === 'secret');
      const full = crateCardStatus(crate.id, ownedCrate(crate.id, 10, true));
      expect(full.progress).toBe('10/10');
      expect(full.secretOwned).toBe(hasSecret);
      expect(full.nearSecret).toBe(false);
      // Crates without a secret row never glow for a missing secret.
      if (!hasSecret) {
        const nine = crateCardStatus(crate.id, ownedCrate(crate.id, 9, false));
        expect(nine.nearSecret).toBe(false);
        expect(crateCardStatus(crate.id, ownedCrate(crate.id, 10, false)).secretOwned).toBe(false);
      }
    }
  });

  it('glows only when 9 of 10 are owned and the Secret is the missing skin', () => {
    const crate = CRATES[0].id;
    const nine = crateCardStatus(crate, ownedCrate(crate, 9, false));
    expect(nine.progress).toBe('9/10');
    expect(nine.secretOwned).toBe(false);
    expect(nine.nearSecret).toBe(true);
    // 9 owned including the Secret (8 normal + Secret) is not "Secret left".
    const nineWithSecret = crateCardStatus(crate, ownedCrate(crate, 9, true));
    expect(nineWithSecret.progress).toBe('9/10');
    expect(nineWithSecret.secretOwned).toBe(true);
    expect(nineWithSecret.nearSecret).toBe(false);
    // 8 owned is not close enough.
    expect(crateCardStatus(crate, ownedCrate(crate, 8, false)).nearSecret).toBe(false);
  });

  it('has the exact 1 Secret left string in EN and zh', () => {
    expect(SECRET_LEFT_TEXT.en).toBe('1 Secret left');
    expect(SECRET_LEFT_TEXT.zh).toBe('还剩 1 个隐藏皮肤');
  });
});

describe('retention DOM helpers', () => {
  const state = (levels: Record<string, { cleared: boolean; stars: number; best: number }> = {}) => ({
    version: 1,
    levels,
    unlockedCosmetics: [],
    achievements: {},
    daily: [],
  });

  it('shows the home next-unlock line from save data and hides it when nothing is close', () => {
    document.body.innerHTML = '<p id="menu-next-unlock" hidden></p><p id="clear-near" hidden></p><p id="fail-near" hidden></p>';
    const el = document.getElementById('menu-next-unlock') as HTMLElement;
    updateHomeNextUnlock(state(), 0);
    expect(el.hidden).toBe(true);
    expect(el.textContent).toBe('');

    updateHomeNextUnlock(state({ '1': { cleared: true, stars: 1, best: silverFor(1) - 4 } }), 0);
    expect(el.hidden).toBe(false);
    expect(el.querySelector('.retention-line__en')?.textContent).toContain('Level 1');
    expect(el.querySelector('.retention-line__zh')?.textContent).toContain('第 1 关');
    expect(el.querySelector('.retention-line__zh')?.getAttribute('lang')).toBe('zh-CN');

    updateHomeNextUnlock(state(), LOOT_COST);
    expect(el.hidden).toBe(false);
    expect(el.textContent).toContain('Crate open ready');
    expect(el.textContent).toContain('可开 1 个箱子');
  });

  it('shows the near-win line on the right end card only when the run was close', () => {
    document.body.innerHTML = '<p id="clear-near" hidden></p><p id="fail-near" hidden></p>';
    const clear = document.getElementById('clear-near') as HTMLElement;
    const fail = document.getElementById('fail-near') as HTMLElement;
    const gap = 50;
    showNearStar3Line('clear-near', 1, goldFor(1) - gap);
    expect(clear.hidden).toBe(false);
    expect(clear.textContent).toContain('SO CLOSE!');
    expect(clear.textContent).toContain('就差一点！');
    expect(clear.textContent).toContain(String(gap));
    expect(fail.hidden).toBe(true);

    showNearStar3Line('fail-near', 1, 100);
    expect(fail.hidden).toBe(true);
    showNearStar3Line('clear-near', 1, goldFor(1));
    expect(clear.hidden).toBe(true);
    expect(clear.textContent).toBe('');
  });
});

describe('retention markup and calm CSS', () => {
  it('has the home next-unlock line and both end-card near-win lines in the page', () => {
    expect(html).toContain('id="menu-next-unlock"');
    expect(html).toContain('id="clear-near"');
    expect(html).toContain('id="fail-near"');
    expect(html).toMatch(/id="menu-next-unlock"[^>]*hidden/);
    expect(html).toMatch(/id="clear-near"[^>]*hidden/);
    expect(html).toMatch(/id="fail-near"[^>]*hidden/);
    const menuIdx = html.indexOf('id="menu-next-unlock"');
    expect(menuIdx).toBeGreaterThan(html.indexOf('id="menu-campaign-label"'));
    expect(menuIdx).toBeLessThan(html.indexOf('class="mode-cards"'));
    expect(menuIdx).toBeLessThan(html.indexOf('id="screen-duel"'));
  });

  it('keeps the Secret glow static: steady glow, no pulsing, Reduce Motion safe', () => {
    const start = css.indexOf('RETENTION QUICK-WINS');
    expect(start).toBeGreaterThan(-1);
    const block = css.slice(start);
    expect(block).toContain('.loot-crate-card.is-near-secret');
    expect(block).toContain('.loot-pip--seal.is-near-secret');
    expect(block).toContain('.loot-crate-card__secret-left');
    expect(block).toContain('.loot-crate-card__featured');
    expect(block).toContain("data-reduce-motion='true'");
    expect(block).toContain('prefers-reduced-motion: reduce');
    // No moving parts: no keyframes and no infinite animation in the retention block.
    expect(block).not.toContain('@keyframes');
    expect(block).not.toMatch(/animation:[^;]*infinite/);
  });
});
