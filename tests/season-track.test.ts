import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SEASON_CONFIG,
  SEASON_DAY_MS,
  SEASON_EPOCH_MS,
  SEASON_LENGTH_DAYS,
  SEASON_LENGTH_MS,
  SEASON_MAX_POINTS,
  SEASON_MAX_SPARKS,
  SEASON_TIER_POINTS,
  SEASON_TIER_SPARKS,
  SEASON_TIERS,
  SEASON_UTC8_OFFSET_MS,
  addSeasonPoints,
  emptySeasonState,
  mergeSeason,
  openSeasonState,
  sameSeason,
  sanitizeSeason,
  seasonInfo,
  seasonInfoForId,
  seasonPercent,
  seasonView,
  unclaimedReachedSparks,
  unclaimedReachedTiers,
} from '../src/game/season';
import { SeasonUI } from '../src/ui/season';
import { setLang } from '../src/i18n';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS = readFileSync(path.join(ROOT, 'src/style.css'), 'utf8');
const UI_SOURCE = readFileSync(path.join(ROOT, 'src/ui/season.ts'), 'utf8');
const SEASON_SOURCE = readFileSync(path.join(ROOT, 'src/game/season.ts'), 'utf8');

const START = Date.parse('2027-01-05T00:00:00+08:00');
const MID_S1 = Date.parse('2027-01-20T12:00:00+08:00');
const S1_END = Date.parse('2027-02-02T00:00:00+08:00');
const S1_GRACE_END = Date.parse('2027-02-09T00:00:00+08:00');
const MID_S2 = Date.parse('2027-02-20T12:00:00+08:00');
const S2_END = Date.parse('2027-03-02T00:00:00+08:00');
const S2_GRACE_END = Date.parse('2027-03-09T00:00:00+08:00');

beforeEach(() => {
  window.localStorage.clear();
  document.body.innerHTML = '';
});
afterEach(() => {
  document.body.innerHTML = '';
});

describe('SEASON_CONFIG and season math', () => {
  it('reads every date and reward from one config object', () => {
    expect(SEASON_CONFIG.seasons.map((s) => s.id)).toEqual([1, 2]);
    expect(SEASON_LENGTH_DAYS).toBe(28);
    expect(SEASON_LENGTH_MS).toBe(28 * SEASON_DAY_MS);
    expect(SEASON_DAY_MS).toBe(86_400_000);
    expect(SEASON_UTC8_OFFSET_MS).toBe(8 * 60 * 60 * 1000);
    expect(SEASON_EPOCH_MS).toBe(START);
    expect(SEASON_TIER_POINTS).toEqual([50, 150, 300, 600, 1000, 1600]);
    expect(SEASON_TIER_SPARKS).toEqual([40, 60, 100, 150, 220, 330]);
    expect(SEASON_TIER_SPARKS.reduce((a, b) => a + b, 0)).toBe(900);
    expect(SEASON_MAX_POINTS).toBe(1600);
    expect(SEASON_MAX_SPARKS).toBe(900);
    expect(SEASON_TIERS).toHaveLength(6);
    // No copied season dates outside SEASON_CONFIG in season.ts.
    expect(SEASON_SOURCE.match(/2027-0[123]-0[259]/g)?.length).toBe(4);
  });

  it('maps S1 and S2 boundaries in UTC+8 with grace dates', () => {
    expect(seasonInfo(START)).toMatchObject({
      id: 1,
      titleEn: 'First Light',
      titleZh: '霓虹初光',
      day: 1,
      dayIndex: 0,
      daysLeft: 28,
      phase: 'active',
      startDate: '2027-01-05',
      endDate: '2027-02-02',
      graceEndDate: '2027-02-09',
    });
    expect(seasonInfo(START + SEASON_LENGTH_MS - 1)).toMatchObject({
      id: 1,
      day: 28,
      daysLeft: 1,
      endDate: '2027-02-02',
      lastDate: '2027-02-01',
    });
    expect(seasonInfo(S1_END)).toMatchObject({
      id: 2,
      titleEn: 'Deep Tide',
      titleZh: '霓虹潮汐',
      day: 1,
      daysLeft: 28,
      phase: 'active',
      startDate: '2027-02-02',
      endDate: '2027-03-02',
      graceEndDate: '2027-03-09',
    });
    expect(seasonInfo(S2_END)).toMatchObject({ id: 2, phase: 'grace', daysLeft: 0 });
    expect(seasonInfo(S1_GRACE_END)).toMatchObject({ id: 2, phase: 'active' });
    expect(seasonInfo(S2_GRACE_END)).toMatchObject({ id: 2, phase: 'closed', daysLeft: 0 });
    expect(seasonInfo(Date.parse('2027-01-04T23:59:59+08:00'))).toMatchObject({
      id: 1,
      phase: 'upcoming',
      day: 1,
      daysLeft: 28,
    });
    // Wrong clock before Season 1 clamps cleanly.
    expect(seasonInfo(Date.parse('2020-01-01T12:00:00+08:00'))).toMatchObject({
      id: 1,
      phase: 'upcoming',
      startDate: '2027-01-05',
    });
    expect(seasonInfoForId(2, Date.parse('2020-01-01T00:00:00Z'))).toMatchObject({
      id: 2,
      day: 1,
      daysLeft: 28,
      startDate: '2027-02-02',
    });
    expect(seasonInfo(Number.NaN).daysLeft).toBeGreaterThanOrEqual(1);
  });

  it('maps points to the bar percentage and clamped bounds', () => {
    expect(seasonPercent(0)).toBe(0);
    expect(seasonPercent(800)).toBe(50);
    expect(seasonPercent(1600)).toBe(100);
    expect(seasonPercent(99999)).toBe(100);
    expect(seasonPercent(-20)).toBe(0);
  });
});

describe('bar, six tiers and true next-tier line', () => {
  it('starts at 0 points with 50 points needed for the first tier', () => {
    const view = seasonView({ ...emptySeasonState(1) }, MID_S1);
    expect(view).toMatchObject({ points: 0, best: 0, percent: 0, next: { points: 50, sparks: 40, remaining: 50 }, rollover: null });
    expect(view.tiers).toHaveLength(6);
    expect(view.tiers.every((t) => !t.reached && !t.claimed && !t.claimable)).toBe(true);
  });

  it('builds the next tier only from real stored points and claimed[]', () => {
    const state = { id: 1, points: 620, best: 420, claimed: [50, 150], rollover: null };
    const view = seasonView(state, MID_S1);
    expect(view.percent).toBeCloseTo((620 / 1600) * 100, 8);
    expect(view.next).toEqual({ points: 1000, sparks: 220, remaining: 380 });
    expect(view.tiers.map((t) => [t.points, t.reached, t.claimed, t.claimable])).toEqual([
      [50, true, true, false],
      [150, true, true, false],
      [300, true, false, true],
      [600, true, false, true],
      [1000, false, false, false],
      [1600, false, false, false],
    ]);
  });

  it('shows no next tier and a 100% bar after all six tiers are reached', () => {
    const view = seasonView({ id: 1, points: 1700, best: 900, claimed: [], rollover: null }, MID_S1);
    expect(view.percent).toBe(100);
    expect(view.next).toBeNull();
    expect(view.tiers.every((t) => t.reached)).toBe(true);
    expect(seasonView({ id: 1, points: 1600, best: 1600, claimed: [], rollover: null }, MID_S1).next).toBeNull();
  });

  it('treats reached tiers as claimable only until claimed[] marks them', () => {
    const state = { id: 1, points: 150, best: 150, claimed: [50], rollover: null };
    const view = seasonView(state, MID_S1);
    expect(view.tiers[0]).toMatchObject({ reached: true, claimed: true, claimable: false });
    expect(view.tiers[1]).toMatchObject({ reached: true, claimed: false, claimable: true });
    expect(view.next).toEqual({ points: 300, sparks: 100, remaining: 150 });
  });

  it('stops earning and hides claimability after end and after grace', () => {
    const state = { id: 2, points: 700, best: 500, claimed: [50], rollover: null };
    const grace = seasonView(state, S2_END + 1000);
    expect(grace.ended).toBe(true);
    expect(grace.closed).toBe(false);
    expect(grace.tiers.find((t) => t.points === 150)?.claimable).toBe(true);
    expect(grace.next).toBeNull();
    const closed = seasonView(state, S2_GRACE_END);
    expect(closed.closed).toBe(true);
    expect(closed.tiers.every((t) => !t.claimable)).toBe(true);
  });

  it('shows the previous season grace and closed copy while S2 is active', () => {
    const state = emptySeasonState(2);
    const claims = { '1': { points: 700, claimed: [50] }, '2': { points: 0, claimed: [] } };
    const grace = seasonView(state, S1_END + 1000, claims);
    expect(grace.info).toMatchObject({ id: 2, titleEn: 'Deep Tide' });
    expect(grace.grace).toMatchObject({ seasonId: 1, status: 'grace', points: 700, claimed: [50] });
    expect(grace.grace?.info).toMatchObject({ endDate: '2027-02-02', graceEndDate: '2027-02-09' });
    const closed = seasonView(state, S1_GRACE_END, claims);
    expect(closed.grace).toMatchObject({ seasonId: 1, status: 'closed' });
    expect(closed.grace?.tiers.every((t) => !t.claimable)).toBe(true);
  });
});

describe('season state helpers, sanitize and merge', () => {
  it('lists reached unclaimed tiers and sparks from points only', () => {
    expect(unclaimedReachedTiers(0, []).map((t) => t.points)).toEqual([]);
    expect(unclaimedReachedTiers(650, [50, 150]).map((t) => t.points)).toEqual([300, 600]);
    expect(unclaimedReachedSparks(650, [50, 150])).toBe(250);
    expect(unclaimedReachedSparks(1600, [])).toBe(900);
    expect(unclaimedReachedSparks(1600, SEASON_TIER_POINTS)).toBe(0);
    expect(unclaimedReachedTiers(9999, [...SEASON_TIER_POINTS])).toEqual([]);
  });

  it('sanitizes broken season data without touching other fields', () => {
    const clean = sanitizeSeason({
      id: 2,
      points: -10,
      best: 'not-a-number',
      claimed: [1600, 300, 300, 999, '50', null],
      rollover: { season: 1, sparks: 9999 },
    });
    expect(clean).toEqual({
      id: 2,
      points: 0,
      best: 0,
      claimed: [300, 1600],
      rollover: { season: 1, sparks: 900 },
    });
    expect(sanitizeSeason(null)).toEqual(emptySeasonState());
    expect(sanitizeSeason({ id: 1, points: 50, claimed: [50], rollover: { season: 0, sparks: 5 } }).rollover).toBeNull();
  });

  it('adds real-play points without lowering points or best', () => {
    const before = { id: 2, points: 100, best: 90, claimed: [50], rollover: null };
    expect(addSeasonPoints(before, 25)).toEqual({ ...before, points: 125, best: 90 });
    expect(addSeasonPoints(before, 150)).toEqual({ ...before, points: 250, best: 150 });
    expect(addSeasonPoints(before, 0)).toEqual(before);
  });

  it('merges same-season progress with max points/best and claimed union', () => {
    const a = { id: 2, points: 300, best: 200, claimed: [50, 150], rollover: null };
    const b = { id: 2, points: 500, best: 400, claimed: [300], rollover: { season: 1, sparks: 250 } };
    const merged = mergeSeason(a, b);
    expect(merged).toEqual({ id: 2, points: 500, best: 400, claimed: [50, 150, 300], rollover: { season: 1, sparks: 250 } });
    expect(sameSeason(merged, mergeSeason(b, a))).toBe(true);
    const old = { id: 1, points: 1600, best: 1600, claimed: [50], rollover: null };
    expect(mergeSeason(merged, old)).toEqual(merged);
    expect(mergeSeason(old, merged)).toEqual(merged);
    expect(mergeSeason(emptySeasonState(), merged)).toEqual(merged);
    expect(mergeSeason(merged, emptySeasonState())).toEqual(merged);
  });

  it('openSeasonState initializes, resets past seasons, never auto-pays and guards clock-back', () => {
    const current = { id: 2, points: 120, best: 100, claimed: [50], rollover: null };
    const same = openSeasonState(current, MID_S2);
    expect(same).toMatchObject({ rolled: false, initialized: false, paid: 0, changed: false });
    expect(sameSeason(same.season, current)).toBe(true);
    const init = openSeasonState(emptySeasonState(), MID_S1);
    expect(init).toMatchObject({ initialized: true, rolled: false, paid: 0, changed: true });
    expect(init.season).toEqual(emptySeasonState(1));
    const past = openSeasonState({ id: 1, points: 650, best: 500, claimed: [50], rollover: null }, MID_S2);
    expect(past).toMatchObject({ rolled: true, paid: 0, paidSeason: 0 });
    expect(past.season).toEqual(emptySeasonState(2));
    const ahead = openSeasonState({ id: 2, points: 90, best: 90, claimed: [], rollover: null }, MID_S1);
    expect(ahead).toMatchObject({ rolled: false, paid: 0, changed: false });
    expect(ahead.season.id).toBe(2);
    const legacy = openSeasonState({ id: 13, points: 500, best: 500, claimed: [], rollover: null }, MID_S1);
    expect(legacy).toMatchObject({ rolled: true, paid: 0 });
    expect(legacy.season).toEqual(emptySeasonState(1));
  });
});

// ---------------------------------------------------------------------------
// Season Track UI and markup / CSS
// ---------------------------------------------------------------------------

let activeSeasonUI: { destroy(): void } | null = null;

afterEach(() => {
  activeSeasonUI?.destroy();
  activeSeasonUI = null;
});

function seasonMarkup(): string {
  return HTML.slice(HTML.indexOf('<section id="screen-season"'), HTML.indexOf('<!-- Skins shop -->'));
}

function mountSeasonUI(onClaim = vi.fn(), onBack = vi.fn()) {
  document.body.innerHTML = seasonMarkup();
  const ui = new SeasonUI({ onClaim, onBack });
  activeSeasonUI = ui;
  return { ui, onClaim, onBack };
}

function tierRow(points: number, list = '#season-list'): HTMLLIElement {
  const li = document.querySelector<HTMLLIElement>(`${list} .season-tier[data-tier="${points}"]`);
  if (!li) throw new Error(`missing tier ${points}`);
  return li;
}

function tierButton(points: number, list = '#season-list'): HTMLButtonElement {
  const btn = tierRow(points, list).querySelector<HTMLButtonElement>('button.season-claim');
  if (!btn) throw new Error(`missing claim button ${points}`);
  return btn;
}

describe('Season Track markup, labels and CSS', () => {
  it('adds one Home row and one Daily Hub row with the same English/Chinese label', () => {
    const menu = HTML.slice(HTML.indexOf('id="screen-menu"'), HTML.indexOf('id="screen-duel"'));
    expect(menu).toContain('id="btn-season"');
    expect(menu).toContain('menu-shop--season');
    expect(menu).toContain('<span class="i18n-en">SEASON</span> <span class="menu-season-zh" lang="zh-CN">赛季</span>');
    const daily = HTML.slice(HTML.indexOf('id="screen-daily"'), HTML.indexOf('id="screen-season"'));
    expect(daily).toContain('id="btn-season-hub"');
    expect(daily).toContain('<span class="i18n-en">SEASON</span> <span lang="zh-CN">赛季</span>');
    // Both entries show the same two words in the same order.
    const strip = (s: string) => s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    const home = strip(menu.slice(menu.indexOf('<button id="btn-season"'), menu.indexOf('<button id="btn-levels"')));
    const hub = strip(daily.slice(daily.indexOf('<button id="btn-season-hub"'), daily.indexOf('id="daily-status"')));
    expect(home).toBe('SEASON 赛季');
    expect(hub).toContain('SEASON 赛季');
    expect(HTML).toContain('id="screen-season"');
    expect(HTML).not.toMatch(/id="screen-season"[^>]*class="[^"]*show/);
    expect(HTML).toContain('class="screen screen--overlay screen--season"');
    expect(daily).toContain('lang="zh-CN"');
  });

  it('keeps the fixed tiers, rewards, six bar marks and grace/closed markup', () => {
    const seasonHtml = HTML.slice(HTML.indexOf('id="screen-season"'), HTML.indexOf('id="screen-shop"'));
    expect(seasonHtml).not.toContain('<img');
    expect(seasonHtml).toContain('<svg');
    expect(seasonHtml).not.toMatch(/countdown|timer|tick|clock|setInterval|setTimeout/i);
    for (const value of SEASON_TIER_POINTS) {
      expect(seasonHtml.match(new RegExp(`data-points="${value}"`, 'g'))?.length).toBe(1);
    }
    expect(seasonHtml.match(/class="season-bar__mark"/g)).toHaveLength(6);
    expect(seasonHtml).toContain('SEASON TRACK');
    expect(seasonHtml).toContain('赛季进度');
    expect(seasonHtml).toContain('Up to 900 SPARKS per season.');
    expect(seasonHtml).toContain('每赛季最多 900 火花。');
    expect(seasonHtml).toContain('id="season-ended"');
    expect(seasonHtml).toContain('id="season-closed"');
    expect(seasonHtml).toContain('id="season-grace-list"');
    expect(seasonHtml).toContain('The claim window is closed.');
    expect(seasonHtml).toContain('领取时间已结束。');
    expect(seasonHtml).toContain('lang="zh-CN"');
    expect(UI_SOURCE).toContain('`Season ${view.info.id} · ${view.info.titleEn}`');
    expect(UI_SOURCE).not.toMatch(/setInterval|setTimeout/);
  });

  it('keeps the calm CSS: wraps at 200% text, 343 px/740 px, Chinese and Reduce Motion', () => {
    const marker = CSS.indexOf('SEASON TRACK (calm static screen');
    expect(marker).toBeGreaterThan(0);
    const block = CSS.slice(CSS.lastIndexOf('/*', marker));
    expect(block).not.toContain('@keyframes');
    const stripped = block
      .replace(/animation:\s*none\s*!important;/g, '')
      .replace(/transition:\s*none\s*!important;/g, '');
    expect(stripped).not.toContain('animation:');
    expect(stripped).not.toContain('transition:');
    expect(block).toContain('overflow-wrap: anywhere');
    expect(block).toContain('flex-wrap: wrap');
    expect(block).toContain('min-width: 0');
    expect(block).toContain('overflow-y: auto');
    expect(block).toContain('overflow-x: hidden');
    expect(block).toContain('@media (max-width: 640px)');
    expect(block).toContain('@media (min-width: 760px)');
    expect(block).toContain('grid-template-columns: repeat(8, minmax(0, 1fr))');
    expect(block).toContain('min-height: 44px');
    expect(block).toContain('@media (prefers-reduced-motion: reduce)');
    expect(block).toContain("#app[data-reduce-motion='true'] .screen--season");
    expect(block).toContain('animation: none !important;');
    expect(block).toContain('transition: none !important;');
    const tierCss = block.slice(block.indexOf('.season-tier {'));
    expect(tierCss).toContain('flex-wrap: wrap');
    expect(tierCss).toContain('overflow-wrap: anywhere');
    expect(tierCss.slice(0, tierCss.indexOf('.season-claim {'))).not.toContain('white-space: nowrap');
    expect(HTML).toContain('lang="zh-CN"');
  });
});

describe('SeasonUI render, strings and claim taps', () => {
  const state = { id: 1, points: 700, best: 420, claimed: [50], rollover: null };

  it('shows Season 1 title, new-season line, points, tiers and exact strings', () => {
    const { ui } = mountSeasonUI();
    const view = ui.render(state, MID_S1);
    expect(view.info.id).toBe(1);
    expect(document.getElementById('season-name-en')?.textContent).toBe('Season 1 · First Light');
    expect(document.getElementById('season-name-zh')?.textContent).toBe('第 1 赛季 · 霓虹初光');
    expect(document.getElementById('season-new-en')?.textContent).toBe('First Light is here. Play to earn season rewards.');
    expect(document.getElementById('season-new-zh')?.textContent).toBe('霓虹初光 已开始。游玩即可获得赛季奖励。');
    const dayEn = document.getElementById('season-day-en')?.textContent || '';
    const dayZh = document.getElementById('season-day-zh')?.textContent || '';
    expect(dayEn).toContain('Day 16 of 28');
    expect(dayEn).toContain('Ends 2027-02-02 (UTC+8)');
    expect(dayZh).toContain('结束日期 2027-02-02（UTC+8）');
    expect(document.getElementById('season-points-en')?.textContent).toBe('Season points: 700');
    expect(document.getElementById('season-points-zh')?.textContent).toBe('赛季积分：700');
    expect(document.getElementById('season-best-en')?.textContent).toBe('Best this season: 420 pts');
    expect(document.getElementById('season-best-zh')?.textContent).toBe('本赛季最佳：420 分');
    expect(document.getElementById('season-rollover')?.hidden).toBe(true);
    expect(document.getElementById('season-next-en')?.textContent).toBe('Next tier: 300 more points for +220 SPARKS');
    expect(document.getElementById('season-next-zh')?.textContent).toBe('下一档：还差 300 分，可领 +220 火花');
    expect((document.getElementById('season-bar-fill') as HTMLElement).style.width).toBe('43.750%');
    expect(document.querySelectorAll('#season-list .season-tier')).toHaveLength(6);
    expect(Array.from(document.querySelectorAll<HTMLLIElement>('#season-list .season-tier')).map((el) => el.dataset.tier)).toEqual([
      '50', '150', '300', '600', '1000', '1600',
    ]);
    expect(tierButton(50).disabled).toBe(true);
    expect(tierButton(50).textContent).toContain('Claimed');
    for (const p of [150, 300, 600]) {
      expect(tierButton(p).disabled).toBe(false);
      expect(tierButton(p).textContent).toContain('Claim');
    }
    for (const p of [1000, 1600]) {
      expect(tierButton(p).disabled).toBe(true);
      expect(tierButton(p).textContent).toContain('Locked');
    }
    expect(tierRow(150).textContent).toContain('+60 SPARKS');
    expect(tierRow(150).textContent).toContain('+60 火花');
    expect(tierButton(150).getAttribute('aria-label')).toBe('Claim 150 points tier');
    expect(tierButton(150).getAttribute('aria-label')).not.toContain('领取 150 分档位');
  });

  it('shows Season 2 title and the new-season line when S2 opens', () => {
    const { ui } = mountSeasonUI();
    const view = ui.render({ id: 2, points: 0, best: 0, claimed: [], rollover: null }, MID_S2);
    expect(view.info.titleEn).toBe('Deep Tide');
    expect(document.getElementById('season-name-en')?.textContent).toBe('Season 2 · Deep Tide');
    expect(document.getElementById('season-name-zh')?.textContent).toBe('第 2 赛季 · 霓虹潮汐');
    expect(document.getElementById('season-new-en')?.textContent).toBe('Deep Tide is here. Play to earn season rewards.');
    expect(document.getElementById('season-new-zh')?.textContent).toBe('霓虹潮汐 已开始。游玩即可获得赛季奖励。');
    // Right after S1 ends, the S1 grace block shows the ended + grace copy.
    const { ui: ui2 } = mountSeasonUI();
    const grace = ui2.render(
      { id: 2, points: 0, best: 0, claimed: [], rollover: null },
      S1_END + 1000,
      { seasons: 0, seasonClaims: 1, seasonBest: 0 },
      { '1': { points: 700, claimed: [50] }, '2': { points: 0, claimed: [] } },
    );
    expect(grace.grace).toMatchObject({ seasonId: 1, status: 'grace' });
    expect(document.getElementById('season-ended')?.hidden).toBe(false);
    expect(document.getElementById('season-ended-en')?.textContent).toBe('Season ended on 2027-02-02. Claim your earned rewards.');
    expect(document.getElementById('season-ended-zh')?.textContent).toBe('赛季已于 2027-02-02 结束。请领取已获得的奖励。');
    expect(document.getElementById('season-grace-line-en')?.textContent).toBe('Unclaimed rewards can be claimed until 2027-02-09.');
    expect(document.getElementById('season-grace-line-zh')?.textContent).toBe('未领取的奖励可在 2027-02-09 前领取。');
    expect(document.getElementById('season-grace')?.hidden).toBe(false);
    expect(document.querySelectorAll('#season-grace-list .season-tier')).toHaveLength(4);
    expect(tierButton(150, '#season-grace-list').disabled).toBe(false);
    expect(tierButton(50, '#season-grace-list').disabled).toBe(true);
    expect(document.getElementById('season-closed')?.hidden).toBe(true);
  });

  it('shows closed copy and removes grace rows at grace expiry', () => {
    const { ui } = mountSeasonUI();
    const view = ui.render(
      { id: 2, points: 0, best: 0, claimed: [], rollover: null },
      S1_GRACE_END,
      { seasons: 0, seasonClaims: 0, seasonBest: 0 },
      { '2': { points: 0, claimed: [] } },
    );
    expect(view.grace).toMatchObject({ seasonId: 1, status: 'closed' });
    expect(document.getElementById('season-ended')?.hidden).toBe(true);
    expect(document.getElementById('season-grace')?.hidden).toBe(true);
    expect(document.getElementById('season-closed')?.hidden).toBe(false);
    expect(document.getElementById('season-closed-en')?.textContent).toBe('The claim window is closed.');
    expect(document.getElementById('season-closed-zh')?.textContent).toBe('领取时间已结束。');
    expect(document.querySelectorAll('#season-grace-list .season-tier')).toHaveLength(0);
    expect(view.grace?.tiers.every((t) => !t.claimable)).toBe(true);
  });

  it('shows ended + grace copy for the ended S2 track, then closed copy after grace', () => {
    const { ui } = mountSeasonUI();
    const ended = ui.render({ id: 2, points: 700, best: 500, claimed: [50], rollover: null }, S2_END + 1000);
    expect(ended.ended).toBe(true);
    expect(document.getElementById('season-ended-en')?.textContent).toBe('Season ended on 2027-03-02. Claim your earned rewards.');
    expect(document.getElementById('season-grace-line-en')?.textContent).toBe('Unclaimed rewards can be claimed until 2027-03-09.');
    expect(document.getElementById('season-new-en')?.textContent).toBe('');
    expect(document.getElementById('season-closed')?.hidden).toBe(true);
    expect(tierButton(150).disabled).toBe(false);

    const { ui: ui2 } = mountSeasonUI();
    ui2.render({ id: 2, points: 700, best: 500, claimed: [50], rollover: null }, S2_GRACE_END);
    expect(document.getElementById('season-ended')?.hidden).toBe(true);
    expect(document.getElementById('season-closed')?.hidden).toBe(false);
    expect(document.getElementById('season-closed-en')?.textContent).toBe('The claim window is closed.');
    expect(tierButton(150).disabled).toBe(true);
  });

  it('routes one claim tap per tier and passes the season id only for grace rows', () => {
    const onClaim = vi.fn();
    const { ui } = mountSeasonUI(onClaim);
    ui.render(state, MID_S1);
    tierButton(150).click();
    expect(onClaim).toHaveBeenCalledTimes(1);
    expect(onClaim).toHaveBeenCalledWith(150);
    tierButton(300).click();
    expect(onClaim).toHaveBeenLastCalledWith(300);
    expect(onClaim).toHaveBeenCalledTimes(2);
    tierButton(50).click();
    tierButton(1000).click();
    expect(onClaim).toHaveBeenCalledTimes(2);

    const onClaim2 = vi.fn();
    const { ui: ui2 } = mountSeasonUI(onClaim2, vi.fn());
    ui2.render(
      { id: 2, points: 0, best: 0, claimed: [], rollover: null },
      S1_END + 1000,
      { seasons: 0, seasonClaims: 1, seasonBest: 0 },
      { '1': { points: 700, claimed: [50] }, '2': { points: 0, claimed: [] } },
    );
    tierButton(150, '#season-grace-list').click();
    expect(onClaim2).toHaveBeenCalledTimes(1);
    expect(onClaim2).toHaveBeenCalledWith(150, 1);
  });

  it('announces claim outcomes in the active language in the live region', () => {
    const { ui } = mountSeasonUI();
    ui.render(state, MID_S1);
    const status = document.getElementById('season-status') as HTMLElement;
    ui.announce({ ok: true, tier: 150, sparks: 60 });
    expect(status.textContent).toBe('+60 SPARKS claimed');
    ui.announce({ ok: false, tier: 150, sparks: 0, reason: 'already' });
    expect(status.textContent).toBe('Already claimed this season');
    ui.announce({ ok: false, tier: 150, sparks: 0, reason: 'closed' });
    expect(status.textContent).toBe('The claim window is closed.');
    ui.announce({ ok: false, tier: 1000, sparks: 0, reason: 'not_ready' });
    expect(status.textContent).toBe('Reach 1000 points first');
    setLang('zh');
    try {
      ui.announce({ ok: true, tier: 150, sparks: 60 });
      expect(status.textContent).toBe('已领取 +60 火花');
      ui.announce({ ok: false, tier: 150, sparks: 0, reason: 'already' });
      expect(status.textContent).toBe('本赛季已领取');
      ui.announce({ ok: false, tier: 150, sparks: 0, reason: 'closed' });
      expect(status.textContent).toBe('领取时间已结束。');
      ui.announce({ ok: false, tier: 1000, sparks: 0, reason: 'not_ready' });
      expect(status.textContent).toBe('请先达到 1000 分');
      for (const text of ['+60', 'claimed', 'Already', 'closed', 'Reach']) expect(status.textContent).not.toContain(text);
    } finally {
      setLang('en');
    }
  });

  it('back and close buttons route onBack and never add a claim', () => {
    const onClaim = vi.fn();
    const onBack = vi.fn();
    const { ui } = mountSeasonUI(onClaim, onBack);
    ui.render(state, MID_S1);
    (document.getElementById('btn-season-back') as HTMLButtonElement).click();
    (document.getElementById('btn-season-close') as HTMLButtonElement).click();
    expect(onBack).toHaveBeenCalledTimes(2);
    expect(onClaim).not.toHaveBeenCalled();
  });
});
