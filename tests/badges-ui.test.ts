import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { BADGES, BADGE_GROUPS, WAVE5A_BADGE_IDS, WAVE5B_BADGE_IDS, getBadge } from '../src/game/badges';
import { defaultSave, type SaveState } from '../src/game/save';
import { ALL_SKINS, CRATE_LOOT_CATALOGUES, STARTER_SKIN_ID } from '../src/game/skins';
import { LOCKED_BADGE_COLORS, badgeIconSvg, iconSvgForBadge } from '../src/ui/badgeArt';
import { BADGES_TEXT, BadgesUI } from '../src/ui/badges';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS = readFileSync(path.join(ROOT, 'src/style.css'), 'utf8');

const MARKUP = `
<button id="btn-badges" type="button"><b id="menu-badges-count">0 / 116</b></button>
<section id="screen-badges" class="screen screen--overlay screen--badges">
  <div class="card card--badges">
    <b id="badges-count">0 / 116</b>
    <button id="btn-badges-close" type="button"></button>
    <div id="badges-scroll" class="badges-scroll"></div>
    <button id="btn-badges-back" type="button"></button>
  </div>
  <div id="badge-detail" class="badge-detail" role="dialog" aria-modal="true" hidden>
    <div class="badge-detail__card">
      <button id="btn-badge-detail-close" type="button"></button>
      <div id="badge-detail-icon"></div>
      <p id="badge-detail-group"></p>
      <h3 id="badge-detail-name"></h3>
      <p id="badge-detail-name-zh" lang="zh-CN"></p>
      <p id="badge-detail-rule"></p>
      <p id="badge-detail-rule-zh" lang="zh-CN"></p>
      <div id="badge-detail-progress" hidden>
        <span id="badge-detail-progress-label"></span>
        <b id="badge-detail-progress-text"></b>
        <div id="badge-detail-track"><i id="badge-detail-fill"></i></div>
      </div>
      <p id="badge-detail-state"></p>
    </div>
  </div>
</section>`;

let ui: BadgesUI | null = null;
let backCalls = 0;

function el<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

function state(overrides: Partial<SaveState> = {}): SaveState {
  return {
    ...defaultSave(),
    badgeMigration: 1,
    ...overrides,
  };
}

function tile(id: string): HTMLButtonElement {
  return el('badges-scroll').querySelector<HTMLButtonElement>(`.badge-tile[data-badge="${id}"]`) as HTMLButtonElement;
}

beforeEach(() => {
  window.localStorage.clear();
  document.body.innerHTML = MARKUP;
  backCalls = 0;
  ui = new BadgesUI(() => {
    backCalls++;
  });
});

afterEach(() => {
  ui?.destroy();
  ui = null;
  document.body.innerHTML = '';
});

describe('badge icons are drawn in code', () => {
  it('every badge has a code-drawn SVG in its own two colors, and no image files are used', () => {
    for (const def of BADGES) {
      const earned = iconSvgForBadge(def, true);
      expect(earned.startsWith('<svg')).toBe(true);
      expect(earned).toContain(def.colors[0]);
      expect(earned).toContain(def.colors[1]);
      expect(earned).not.toMatch(/<img|url\(|href=|\.png|\.svg"|base64/i);
      const locked = iconSvgForBadge(def, false);
      expect(locked).toContain(LOCKED_BADGE_COLORS[0]);
      expect(locked).toContain(LOCKED_BADGE_COLORS[1]);
      expect(locked).not.toContain(def.colors[0]);
      expect(locked).not.toContain(def.colors[1]);
      // Same shape for earned and locked: only the colors differ.
      const strip = (svg: string) => svg.replace(/#[0-9a-f]{6}/gi, '#');
      expect(strip(locked)).toBe(strip(earned));
    }
    expect(badgeIconSvg('star', ['#111111', '#222222'], true)).toContain('#111111');
  });
});

describe('badges wall render', () => {
  it('shows the earned count, nine groups, all 115 tiles and the plain rule on every locked tile', () => {
    const ship = CRATE_LOOT_CATALOGUES.spaceship.map((e) => e.id);
    const base = state();
    const save = state({
      owned: [STARTER_SKIN_ID, ...ship],
      badges: [
        { id: 'first_run', at: 1000, date: '2026-12-10' },
        { id: 'level_10', at: 2000, date: '2026-12-11' },
        { id: 'first_skin', at: 3000, date: '2026-12-12' },
      ],
      stats: { ...base.stats, runs: 4, streak: 2, bestStreak: 2, lastPlayDate: '2026-12-12', sparksEarned: 500 },
    });
    ui!.render(save, null);

    expect(el('badges-count').textContent).toBe('3 / 116');
    const groups = Array.from(el('badges-scroll').querySelectorAll<HTMLElement>('.badges-group'));
    expect(groups.map((g) => g.dataset.group)).toEqual(BADGE_GROUPS.map((g) => g.id));
    const tiles = Array.from(el('badges-scroll').querySelectorAll<HTMLButtonElement>('.badge-tile'));
    expect(tiles).toHaveLength(116);

    // Every tile shows its rule in English and simplified Chinese, locked or not.
    for (const def of BADGES) {
      const t = tile(def.id);
      expect(t.tagName).toBe('BUTTON');
      expect(t.textContent).toContain(def.name);
      expect(t.textContent).toContain(def.nameZh);
      expect(t.textContent).toContain(def.rule);
      expect(t.textContent).toContain(def.ruleZh);
      expect(t.getAttribute('aria-label')).toContain(def.rule);
    }

    const earned = tile('first_run');
    expect(earned.classList.contains('is-earned')).toBe(true);
    expect(earned.dataset.earned).toBe('true');
    const locked = tile('level_60');
    expect(locked.classList.contains('is-locked')).toBe(true);
    expect(locked.dataset.earned).toBe('false');
    expect(locked.textContent).toContain('Clear Level 60.');
    expect(locked.textContent).toContain('通关第 60 关。');

    // Earned and locked tiles use different icon palettes.
    const firstRun = getBadge('first_run')!;
    expect(earned.querySelector('.badge-tile__icon')!.innerHTML).toContain(firstRun.colors[0]);
    const lockDef = getBadge('level_60')!;
    expect(locked.querySelector('.badge-tile__icon')!.innerHTML).toContain(LOCKED_BADGE_COLORS[0]);
    expect(locked.querySelector('.badge-tile__icon')!.innerHTML).not.toContain(lockDef.colors[0]);

    // Group tally: first three progress badges earned here are first_run and level_10.
    expect(groups[0].querySelector('.badges-group__count')!.textContent).toBe('2/18');
    expect(groups[1].querySelector('.badges-group__count')!.textContent).toBe('1/10');
    expect(groups[2].querySelector('.badges-group__count')!.textContent).toBe('0/12');
    expect(groups[3].querySelector('.badges-group__count')!.textContent).toBe('0/7');
    expect(groups[4].querySelector('.badges-group__count')!.textContent).toBe('0/13');
    expect(groups[5].querySelector('.badges-group__count')!.textContent).toBe('0/16');
    expect(groups[6].querySelector('.badges-group__count')!.textContent).toBe('0/13');
    expect(groups[7].querySelector('.badges-group__count')!.textContent).toBe('0/11');
    expect(groups[8].querySelector('.badges-group__count')!.textContent).toBe('0/16');
    // One code-drawn static 48 px icon per group, in the group colour.
    for (let i = 0; i < BADGE_GROUPS.length; i++) {
      const icon = groups[i].querySelector('.badges-group__icon svg');
      expect(icon, `group ${BADGE_GROUPS[i].id} icon`).toBeTruthy();
      expect(icon!.getAttribute('width')).toBe('48');
      expect(icon!.getAttribute('height')).toBe('48');
      if (BADGE_GROUPS[i].color) {
        expect(groups[i].querySelector('.badges-group__icon')!.innerHTML.toLowerCase()).toContain(BADGE_GROUPS[i].color!.toLowerCase());
      }
    }
    // Group headings are bilingual.
    expect(groups[0].querySelector('.badges-group__title')!.textContent).toContain('PROGRESS');
    expect(groups[0].querySelector('.badges-group__title')!.textContent).toContain('进度');
    expect(groups[0].querySelector('.badge-tile__name-zh')!.getAttribute('lang')).toBe('zh-CN');
  });

  it('shows a progress bar only for countable badges, capped at the target', () => {
    const all = ALL_SKINS.map((s) => s.id);
    const base = state();
    const save = state({
      owned: [STARTER_SKIN_ID, ...all],
      stats: {
        ...base.stats,
        runs: 150,
        streak: 3,
        bestStreak: 12,
        lastPlayDate: '2026-12-16',
        matches: 4,
        wins: 3,
        quickWins: 3,
        sparksEarned: 12_345,
      },
    });
    ui!.render(save, null);

    const countable = [
      'boss_clears', 'crate_complete', 'three_secrets', 'all_crates',
      'streak_3', 'streak_7', 'streak_30', 'runs_10', 'runs_100', 'wins_10', 'sparks_10k',
      'ach_col_25', 'ach_col_50', 'ach_col_75', 'ach_col_100', 'ach_col_120',
      'ach_camp_20', 'ach_camp_40', 'ach_camp_60', 'ach_stars_90', 'ach_stars_180',
      'ach_daily_7', 'ach_daily_30', 'ach_streak_30',
      'ach_score_1k', 'ach_score_5k', 'ach_score_10k', 'ach_score_25k',
      'ach_clean_10', 'ach_revive_10', 'ach_quick_10', 'ach_inf_300', 'ach_ticket_5',
      // Wave 3 counters with target > 1; ach_revive1 and ach_questall target 1 have no tile bar.
      'ach_glow800', 'ach_run3min', 'ach_star15', 'ach_combo50', 'ach_crate5',
      'ach_streak7', 'ach_duel5', 'ach_lvl65', 'ach_skins30', 'ach_season5',
      'ach_week100', 'ach_lvl70', 'ach_skins60', 'ach_glow10000', 'ach_streak28',
      'ach_run10min', 'ach_star210', 'ach_lvl100', 'ach_allquest30',
      // Wave 4 counters with target > 1; boss flags, weekly counts, full crate and top tier checks use target 1 / flags.
      'w4_skins_25', 'w4_skins_75', 'w4_crates_20', 'w4_epic_10',
      'w4_daily_25', 'w4_daily_100', 'w4_season_10', 'w4_season_top',
      'w4_calm_10', 'w4_calm_50', 'w4_level_65', 'w4_level_70',
      'w4_inf_60', 'w4_inf_150', 'w4_quick_5', 'w4_quick_25',
      'w4_duel_power_10', 'w4_duel_power_50',
      ...WAVE5A_BADGE_IDS,
      ...WAVE5B_BADGE_IDS,
    ];
    for (const def of BADGES) {
      const t = tile(def.id);
      const bar = t.querySelector<HTMLElement>('.badge-tile__bar');
      if (countable.includes(def.id)) {
        expect(bar, `${def.id} should have a progress bar`).toBeTruthy();
        const text = t.querySelector('.badge-tile__progress')!.textContent ?? '';
        expect(text, `${def.id} progress line`).toMatch(/^(Best )?\d+ \/ \d+/);
      } else {
        expect(bar, `${def.id} should not have a progress bar`).toBeFalsy();
      }
    }
    expect(tile('runs_100').querySelector('.badge-tile__progress')!.textContent).toBe('100 / 100');
    expect(tile('runs_10').querySelector('.badge-tile__progress')!.textContent).toBe('10 / 10');
    expect(tile('streak_3').querySelector('.badge-tile__progress')!.textContent).toBe('3 / 3 days');
    expect(tile('streak_30').querySelector('.badge-tile__progress')!.textContent).toBe('12 / 30 days');
    expect(tile('sparks_10k').querySelector('.badge-tile__progress')!.textContent).toBe('10000 / 10000');
    expect(tile('wins_10').querySelector('.badge-tile__progress')!.textContent).toBe('3 / 10');
    expect(tile('ach_daily_1').querySelector('.badge-tile__bar')).toBeFalsy();
    expect(tile('ach_revive1').querySelector('.badge-tile__bar')).toBeFalsy();
    expect(tile('ach_questall').querySelector('.badge-tile__bar')).toBeFalsy();
    expect(tile('ach_col_25').querySelector('.badge-tile__progress')!.textContent).toBe('25 / 25');
    expect(tile('ach_glow800').querySelector('.badge-tile__progress')!.textContent).toBe('0 / 800');
    expect(tile('ach_skins60').querySelector('.badge-tile__progress')!.textContent).toBe('Best 60 / 60');
    expect(tile('ach_week100').querySelector('.badge-tile__progress')!.textContent).toBe('0 / 100');
    // 12/30 days = 40% fill.
    expect((tile('streak_30').querySelector('.badge-tile__bar i') as HTMLElement).style.width).toBe('40%');
  });

  it('re-rendering updates the count and closes an open popup', () => {
    ui!.render(state(), null);
    expect(el('badges-count').textContent).toBe('0 / 116');
    tile('first_run').click();
    expect(el('badge-detail').hidden).toBe(false);

    const base = state();
    const save = state({
      badges: [{ id: 'first_run', at: 1000, date: '2026-12-10' }],
      stats: { ...base.stats, runs: 1, streak: 1, bestStreak: 1, lastPlayDate: '2026-12-10' },
    });
    ui!.render(save, null);
    expect(el('badges-count').textContent).toBe('1 / 116');
    expect(el('badge-detail').hidden).toBe(true);
  });
});

describe('badge detail popup', () => {
  it('opens for a locked badge and still shows its plain rule in both languages', () => {
    ui!.render(state(), null);
    const def = getBadge('wins_10')!;
    tile('wins_10').click();

    const popup = el('badge-detail');
    expect(popup.hidden).toBe(false);
    expect(el('badge-detail-name').textContent).toBe(def.name);
    expect(el('badge-detail-name-zh').textContent).toBe(def.nameZh);
    expect(el('badge-detail-rule').textContent).toBe(def.rule);
    expect(el('badge-detail-rule-zh').textContent).toBe(def.ruleZh);
    expect(el('badge-detail-group').textContent).toContain('ONLINE & SPARKS');
    expect(el('badge-detail-group').textContent).toContain('对战与火花');
    expect(el('badge-detail-state').textContent).toContain('LOCKED');
    expect(el('badge-detail-state').textContent).toContain('未获得');
    expect(el('badge-detail-state').dataset.state).toBe('locked');
    // Countable badge: bar visible, 0/10.
    expect(el('badge-detail-progress').hidden).toBe(false);
    expect(el('badge-detail-progress-text').textContent).toBe('0 / 10');
    expect((el('badge-detail-fill') as HTMLElement).style.width).toBe('0%');
    // Locked icon uses the muted palette.
    expect(el('badge-detail-icon').innerHTML).toContain(LOCKED_BADGE_COLORS[0]);
    expect(el('badge-detail-icon').innerHTML).not.toContain(def.colors[0]);
    // Close button has focus.
    expect(document.activeElement).toBe(el('btn-badge-detail-close'));
  });

  it('shows earned date, progress fill and both names for countable earned badges', () => {
    const base = state();
    const save = state({
      badges: [{ id: 'sparks_10k', at: 5000, date: '2026-12-14' }],
      stats: { ...base.stats, runs: 3, streak: 3, bestStreak: 3, lastPlayDate: '2026-12-14', sparksEarned: 10_000 },
    });
    ui!.render(save, null);
    const def = getBadge('sparks_10k')!;
    tile('sparks_10k').click();
    expect(el('badge-detail-state').textContent).toBe('EARNED 2026-12-14 · 已获得');
    expect(el('badge-detail-state').dataset.state).toBe('earned');
    expect(el('badge-detail-progress').hidden).toBe(false);
    expect(el('badge-detail-progress-text').textContent).toBe('10000 / 10000');
    expect((el('badge-detail-fill') as HTMLElement).style.width).toBe('100%');
    expect(el('badge-detail-icon').innerHTML).toContain(def.colors[0]);
    expect(el('badge-detail-icon').innerHTML).toContain(def.colors[1]);
    expect(el('badge-detail-progress-label').textContent).toContain('PROGRESS');
    expect(el('badge-detail-progress-label').textContent).toContain('进度');
  });

  it('hides the bar for yes/no badges and closes via button, backdrop or back', () => {
    ui!.render(state({ badges: [{ id: 'first_run', at: 1000, date: '2026-12-10' }] }), null);
    tile('first_run').click();
    expect(el('badge-detail').hidden).toBe(false);
    expect(el('badge-detail-progress').hidden).toBe(true);
    expect(el('badge-detail-state').textContent).toBe('EARNED 2026-12-10 · 已获得');

    // Close button returns focus to the tile.
    el<HTMLButtonElement>('btn-badge-detail-close').click();
    expect(el('badge-detail').hidden).toBe(true);
    expect(document.activeElement).toBe(tile('first_run'));
    expect(backCalls).toBe(0);

    // Click inside the card keeps it open; a click on the backdrop closes it.
    tile('first_run').click();
    el('badge-detail-name').click();
    expect(el('badge-detail').hidden).toBe(false);
    el('badge-detail').click();
    expect(el('badge-detail').hidden).toBe(true);

    // Back with the popup open closes the popup only; the next Back leaves the wall.
    tile('first_run').click();
    el<HTMLButtonElement>('btn-badges-back').click();
    expect(el('badge-detail').hidden).toBe(true);
    expect(backCalls).toBe(1);
    el<HTMLButtonElement>('btn-badges-back').click();
    expect(backCalls).toBe(2);
    expect(ui!.closeDetail()).toBe(false);
  });

  it('ignores clicks on non-badge content and unknown badge ids', () => {
    ui!.render(state(), null);
    const ghost = document.createElement('button');
    ghost.className = 'badge-tile';
    ghost.dataset.badge = 'not_a_badge';
    el('badges-scroll').appendChild(ghost);
    ghost.click();
    expect(el('badge-detail').hidden).toBe(true);
    el('badges-scroll').click();
    expect(el('badge-detail').hidden).toBe(true);
  });
});

describe('badges wall markup and calm styling', () => {
  it('index.html has the home chip and the wall popup with bilingual strings', () => {
    expect(HTML).toContain('id="menu-badges-count"');
    expect(HTML).toContain('menu-shop--badges');
    expect(HTML).toContain('id="screen-badges"');
    expect(HTML).toContain('id="badges-scroll"');
    expect(HTML).toContain('id="badge-detail"');
    expect(HTML).toContain('<b id="badges-count">0 / 116</b>');
    expect(HTML).toContain('lang="zh-CN"');
    expect(HTML).toContain('aria-label="Badge wall"');
    expect(HTML).toContain('aria-label="Close badges"');
    expect(BADGES_TEXT.closeWallZh).toBe('关闭徽章墙');
    expect(BADGES_TEXT.backZh).toBe('返回');
    // The home entry is the sixth bottom menu button, placed in the first row on phones.
    const menu = HTML.slice(HTML.indexOf('id="screen-menu"'), HTML.indexOf('id="screen-duel"'));
    const bottomStart = menu.indexOf('class="menu-bottom"');
    expect(bottomStart).toBeGreaterThan(0);
    const bottom = menu.slice(bottomStart);
    expect(bottom).toContain('id="btn-badges"');
    expect(bottom.indexOf('id="btn-badges"')).toBeGreaterThan(bottom.indexOf('id="btn-shop"'));
    expect(bottom.indexOf('id="btn-badges"')).toBeLessThan(bottom.indexOf('id="btn-board"'));
    expect(bottom.indexOf('id="btn-badges"')).toBeLessThan(bottom.indexOf('id="btn-settings"'));
    expect(menu).toContain('BADGES');
    expect(menu).toContain('lang="zh-CN"');
    // No image files or inline icons: the SVG is a drawn star path.
    const section = HTML.slice(HTML.indexOf('id="screen-badges"'), HTML.indexOf('<!-- Skins shop -->'));
    expect(section).not.toContain('<img');
    expect(section).toContain('<svg');
  });

  it('style.css keeps the wall calm: no keyframes or animations in the badges block, 2 columns on phones', () => {
    const start = CSS.indexOf('Badges wall (calm profile wall');
    expect(start).toBeGreaterThan(0);
    const block = CSS.slice(start);
    expect(block).not.toContain('@keyframes');
    // Only the Reduce Motion overrides may set `animation: none` / `transition: none`.
    const stripped = block
      .replace(/animation:\s*none\s*!important;/g, '')
      .replace(/transition:\s*none\s*!important;/g, '')
      .replace(/transition:\s*opacity 160ms[^;]*;/g, '');
    expect(stripped).not.toContain('animation:');
    expect(stripped).not.toContain('transition:');
    expect(block).toContain('grid-template-columns: repeat(2, minmax(0, 1fr))');
    expect(block).toContain('@media (min-width: 640px)');
    expect(block).toContain('grid-template-columns: repeat(4, minmax(0, 1fr))');
    // Home entry uses the 6th cell of the existing bottom grid (no extra menu height on phones).
    expect(block).toContain('.menu-bottom .btn.menu-shop--badges');
    expect(block).toContain('grid-template-columns: repeat(6, minmax(0, 1fr))');
    expect(block).toContain('grid-template-columns: repeat(3, minmax(0, 1fr))');
    expect(block).toContain("#app[data-reduce-motion='true']");
    expect(block).toContain('@media (prefers-reduced-motion: reduce)');
    // Long names and rules wrap instead of overflowing a 343 px screen.
    expect(block).toContain('overflow-wrap: anywhere');
    expect(block).toContain('min-width: 0');
    expect(block).toContain('.badge-detail[hidden]');
    // The wall card has a scroll area, so the 115 tiles never push the Back button off screen.
    expect(block).toContain('overflow-y: auto');
    // Wave 5a claim badges keep a static 160 ms fade in calm and reduce motion.
    expect(CSS).toContain('transition-duration: 160ms');
    expect(CSS).toContain("#app[data-calm='true']");
    expect(CSS).toContain('.badge-tile__claim');
    // Group icons are static 48 px code-drawn SVGs in the group colour.
    expect(block).toContain('.badges-group__icon');
    expect(block).toContain('width: 48px');
    expect(block).toContain('height: 48px');
    // All UI chrome strings exist in English and simplified Chinese.
    for (const value of Object.values(BADGES_TEXT)) {
      expect(value.length).toBeGreaterThan(0);
    }
    expect(BADGES_TEXT.lockedZh).toBe('未获得');
    expect(BADGES_TEXT.earnedZh).toBe('已获得');
  });
});
