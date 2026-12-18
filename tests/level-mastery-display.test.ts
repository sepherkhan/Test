import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { buildLevelMastery, MASTERY_STARS_PER_LEVEL } from '../src/game/levelMastery';
import { LEVELS_TABLE, MAX_LEVEL, MAX_STARS } from '../src/game/levels';
import { t } from '../src/game/strings';
import { SAVE_VERSION } from '../src/game/save';
import { STORAGE_KEYS } from '../src/game/config';
import { LevelSelectUI } from '../src/ui/levelSelect';
import type { CampaignState } from '../src/game/campaignSave';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS = readFileSync(path.join(ROOT, 'src', 'style.css'), 'utf8');
const MODEL_SRC = readFileSync(path.join(ROOT, 'src', 'game', 'levelMastery.ts'), 'utf8');
const UI_SRC = readFileSync(path.join(ROOT, 'src', 'ui', 'levelMastery.ts'), 'utf8');
const LEVEL_SELECT_UI_SRC = readFileSync(path.join(ROOT, 'src', 'ui', 'levelSelect.ts'), 'utf8');

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

function campaignWith(levels: Record<string, { cleared?: boolean; stars?: number; best?: number }>): CampaignState {
  return {
    version: 1,
    levels: Object.fromEntries(
      Object.entries(levels).map(([id, p]) => [
        id,
        { cleared: p.cleared === true, stars: p.stars ?? 0, best: p.best ?? 0 },
      ]),
    ),
    unlockedCosmetics: [],
    achievements: {},
    daily: [],
  };
}

function expectMasteryMarkup(): void {
  const card = HTML.indexOf('id="level-mastery-card"');
  const grid = HTML.indexOf('id="level-grid"');
  const summary = HTML.indexOf('id="levels-summary"');
  const scroll = HTML.indexOf('id="levels-scroll"');
  expect(card).toBeGreaterThan(summary);
  expect(card).toBeLessThan(scroll);
  expect(card).toBeLessThan(grid);
  expect(HTML).toContain('id="level-mastery-sheet"');
  expect(HTML).toContain('id="btn-level-mastery-close"');
  expect(HTML).toContain('id="level-mastery-empty"');
  expect(HTML).toContain('id="level-mastery-all"');
  expect(HTML).toContain('id="level-mastery-list"');
  expect(HTML).toContain('role="dialog"');
}

function mount(levels: Record<string, { cleared?: boolean; stars?: number; best?: number }>, lang: 'en' | 'zh' = 'en') {
  window.localStorage.clear();
  if (lang === 'zh') window.localStorage.setItem('nd.lang', 'zh');
  document.body.innerHTML = `
    <div id="app" data-reduce-motion="false">
      <section id="screen-levels" class="screen screen--levels">
        <div class="card card--levels">
          <p id="levels-summary"></p>
          <button id="level-mastery-card" type="button" aria-label="Level mastery" aria-expanded="false" aria-controls="level-mastery-sheet">
            <span id="level-mastery-card-title" class="level-mastery-card__title"></span>
            <span class="level-mastery-card__lines">
              <span id="level-mastery-cleared" class="level-mastery-card__line"></span>
              <span id="level-mastery-stars" class="level-mastery-card__line"></span>
              <span id="level-mastery-mastered" class="level-mastery-card__line"></span>
            </span>
          </button>
          <div id="levels-scroll">
            <div id="level-grid"></div>
            <p id="levels-allclear" hidden></p>
          </div>
          <div id="level-mastery-sheet" class="level-mastery-sheet" role="dialog" aria-modal="true" aria-labelledby="level-mastery-title" hidden>
            <div class="level-mastery-sheet__panel">
              <div class="level-mastery-sheet__head">
                <h2 id="level-mastery-title" class="level-mastery-title"></h2>
                <button id="btn-level-mastery-close" class="level-mastery-close" type="button"></button>
              </div>
              <div class="level-mastery-sheet__scroll">
                <p id="level-mastery-empty" class="level-mastery-empty" hidden></p>
                <p id="level-mastery-all" class="level-mastery-all" role="status" hidden></p>
                <ul id="level-mastery-list" class="level-mastery-list"></ul>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>`;
  const q = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const ui = new LevelSelectUI(
    {
      scroll: q('levels-scroll'),
      grid: q('level-grid'),
      allClear: q('levels-allclear'),
      summary: q('levels-summary'),
      mastery: {
        card: q<HTMLButtonElement>('level-mastery-card'),
        cardTitle: q('level-mastery-card-title'),
        clearedLine: q('level-mastery-cleared'),
        starsLine: q('level-mastery-stars'),
        masteredLine: q('level-mastery-mastered'),
        sheet: q('level-mastery-sheet'),
        title: q('level-mastery-title'),
        close: q<HTMLButtonElement>('btn-level-mastery-close'),
        empty: q('level-mastery-empty'),
        all: q('level-mastery-all'),
        list: q('level-mastery-list'),
      },
    },
    { onPick: vi.fn(), onHalfway: vi.fn(), onPractice: vi.fn() },
  );
  ui.render(campaignWith(levels), { preserveScroll: false });
  return ui;
}

let active: LevelSelectUI | null = null;
function mountTracked(
  levels: Record<string, { cleared?: boolean; stars?: number; best?: number }>,
  lang: 'en' | 'zh' = 'en',
): LevelSelectUI {
  active = mount(levels, lang);
  return active;
}

afterEach(() => {
  active?.destroy();
  active = null;
  document.body.innerHTML = '';
  window.localStorage.clear();
});

describe('Level mastery copy', () => {
  it('uses the exact EN and zh strings and placeholders', () => {
    expect(t('mastery.title', 'en')).toBe('Level mastery');
    expect(t('mastery.title', 'zh')).toBe('关卡掌握');
    expect(t('mastery.cleared', 'en')).toBe('Levels cleared: {n} of {m}');
    expect(t('mastery.cleared', 'zh')).toBe('已通关：{n} / {m}');
    expect(t('mastery.stars', 'en')).toBe('Stars: {n} of {m}');
    expect(t('mastery.stars', 'zh')).toBe('星星：{n} / {m}');
    expect(t('mastery.mastered', 'en')).toBe('Mastered: {n}');
    expect(t('mastery.mastered', 'zh')).toBe('已精通：{n}');
    expect(t('mastery.row', 'en')).toBe('Level {n}');
    expect(t('mastery.row', 'zh')).toBe('第 {n} 关');
    expect(t('mastery.row.stars', 'en')).toBe('{n} of 3 stars');
    expect(t('mastery.row.stars', 'zh')).toBe('{n} / 3 颗星');
    expect(t('mastery.row.cleared', 'en')).toBe('Cleared');
    expect(t('mastery.row.cleared', 'zh')).toBe('已通关');
    expect(t('mastery.row.notCleared', 'en')).toBe('Not cleared yet');
    expect(t('mastery.row.notCleared', 'zh')).toBe('尚未通关');
    expect(t('mastery.masteredTag', 'en')).toBe('Mastered');
    expect(t('mastery.masteredTag', 'zh')).toBe('已精通');
    expect(t('mastery.empty', 'en')).toBe('Play a level to start your mastery list.');
    expect(t('mastery.empty', 'zh')).toBe('玩一个关卡，开始你的掌握记录。');
    expect(t('mastery.allMastered', 'en')).toBe('All levels mastered.');
    expect(t('mastery.allMastered', 'zh')).toBe('全部关卡已精通。');
    expect(t('mastery.sr.card', 'en')).toBe(
      'Level mastery. Levels cleared {c} of {m}. Stars {s} of {sm}. Mastered {k}.',
    );
    expect(t('mastery.sr.card', 'zh')).toBe('关卡掌握。已通关 {c} / {m}。星星 {s} / {sm}。已精通 {k}。');
    expect(t('mastery.sr.row', 'en')).toBe('Level {n}, {s} of 3 stars, cleared.');
    expect(t('mastery.sr.row', 'zh')).toBe('第 {n} 关，{s} / 3 颗星，已通关。');
    expect(t('mastery.sr.mastered', 'en')).toBe('Mastered.');
    expect(t('mastery.sr.mastered', 'zh')).toBe('已精通。');
  });

  it('uses the repo level count constant, not a hardcoded copy count', () => {
    expect(MAX_LEVEL).toBe(100);
    expect(MASTERY_STARS_PER_LEVEL * MAX_LEVEL).toBe(MAX_STARS);
    expect(LEVELS_TABLE).toHaveLength(MAX_LEVEL);
    const model = buildLevelMastery({ levels: {} }, 'en');
    expect(model.total).toBe(MAX_LEVEL);
    expect(model.maxStars).toBe(MAX_STARS);
    expect(model.rows).toHaveLength(MAX_LEVEL);
    expect(MODEL_SRC).not.toMatch(/\b(?:100|300)\b/);
  });
});

describe('Level mastery model', () => {
  it('empty state has zero totals, empty copy, all rows unplayed and no mastered', () => {
    const model = buildLevelMastery({ levels: {} }, 'en');
    expect(model).toMatchObject({
      cleared: 0,
      stars: 0,
      mastered: 0,
      empty: true,
      allMastered: false,
    });
    expect(model.clearedText).toBe('Levels cleared: 0 of 100');
    expect(model.starsLine).toBe('Stars: 0 of 300');
    expect(model.masteredLine).toBe('Mastered: 0');
    expect(model.srCard).toBe('Level mastery. Levels cleared 0 of 100. Stars 0 of 300. Mastered 0.');
    expect(model.emptyText).toBe('Play a level to start your mastery list.');
    expect(model.allMasteredText).toBe('All levels mastered.');
    expect(model.rows.every((r) => !r.cleared && r.stars === 0 && !r.mastered)).toBe(true);
    expect(model.rows[11].label).toBe('Level 12');
    expect(model.rows[11].starsText).toBe('0 of 3 stars');
    expect(model.rows[11].statusText).toBe('Not cleared yet');
    expect(model.rows[11].tagText).toBeNull();
    expect(model.rows[11].srText).toBe('Level 12, 0 of 3 stars, not cleared yet.');
  });

  it('mixed data totals match the row sum; mastered count and tag use 3 of 3 stars', () => {
    const model = buildLevelMastery(
      {
        levels: {
          '1': { cleared: true, stars: 3 },
          '2': { cleared: true, stars: 2 },
          '5': { cleared: true, stars: 1 },
          '12': { cleared: true, stars: 3 },
          '60': { cleared: true, stars: 0 },
          '999': { cleared: true, stars: 3 },
          '0': { cleared: true, stars: 3 },
          abc: { cleared: true, stars: 3 },
        },
      },
      'en',
    );
    expect(model.total).toBe(100);
    expect(model.cleared).toBe(5);
    expect(model.stars).toBe(9);
    expect(model.mastered).toBe(2);
    expect(model.cleared).toBe(model.rows.filter((r) => r.cleared).length);
    expect(model.stars).toBe(model.rows.reduce((sum, r) => sum + r.stars, 0));
    expect(model.mastered).toBe(model.rows.filter((r) => r.mastered).length);
    expect(model.clearedText).toBe('Levels cleared: 5 of 100');
    expect(model.starsLine).toBe('Stars: 9 of 300');
    expect(model.masteredLine).toBe('Mastered: 2');
    expect(model.srCard).toBe('Level mastery. Levels cleared 5 of 100. Stars 9 of 300. Mastered 2.');
    const row2 = model.rows.find((r) => r.id === 2)!;
    expect(row2).toMatchObject({
      cleared: true,
      stars: 2,
      mastered: false,
      label: 'Level 2',
      starsText: '2 of 3 stars',
      statusText: 'Cleared',
      tagText: null,
      srText: 'Level 2, 2 of 3 stars, cleared.',
    });
    const row12 = model.rows.find((r) => r.id === 12)!;
    expect(row12).toMatchObject({
      cleared: true,
      stars: 3,
      mastered: true,
      starsText: '3 of 3 stars',
      tagText: 'Mastered',
      srText: 'Level 12, 3 of 3 stars, cleared. Mastered.',
    });
    const row5 = model.rows.find((r) => r.id === 5)!;
    expect(row5).toMatchObject({ stars: 1, mastered: false, tagText: null });
    const row60 = model.rows.find((r) => r.id === 60)!;
    expect(row60).toMatchObject({ cleared: true, stars: 0, mastered: false });
    expect(model.rows.some((r) => r.id === 999 || r.id === 0)).toBe(false);
  });

  it('ignores stars on uncleared rows and clamps bad stars to 0..3', () => {
    const model = buildLevelMastery(
      {
        levels: {
          '3': { cleared: false, stars: 3 },
          '4': { cleared: true, stars: 99 },
          '6': { cleared: true, stars: -2 },
        },
      },
      'en',
    );
    const row3 = model.rows.find((r) => r.id === 3)!;
    expect(row3).toMatchObject({ cleared: false, stars: 0, mastered: false, statusText: 'Not cleared yet' });
    expect(model.rows.find((r) => r.id === 4)!.stars).toBe(3);
    expect(model.rows.find((r) => r.id === 6)!.stars).toBe(0);
    expect(model.stars).toBe(3);
  });

  it('zh copy and per-row mastered SR copy match exact punctuation', () => {
    const model = buildLevelMastery(
      { levels: { '2': { cleared: true, stars: 2 }, '12': { cleared: true, stars: 3 } } },
      'zh',
    );
    expect(model.title).toBe('关卡掌握');
    expect(model.clearedText).toBe('已通关：2 / 100');
    expect(model.starsLine).toBe('星星：5 / 300');
    expect(model.masteredLine).toBe('已精通：1');
    expect(model.srCard).toBe('关卡掌握。已通关 2 / 100。星星 5 / 300。已精通 1。');
    const row2 = model.rows.find((r) => r.id === 2)!;
    expect(row2).toMatchObject({
      label: '第 2 关',
      starsText: '2 / 3 颗星',
      statusText: '已通关',
      tagText: null,
      srText: '第 2 关，2 / 3 颗星，已通关。',
    });
    const row12 = model.rows.find((r) => r.id === 12)!;
    expect(row12).toMatchObject({
      tagText: '已精通',
      srText: '第 12 关，3 / 3 颗星，已通关。已精通。',
    });
    const unplayed = model.rows.find((r) => r.id === 1)!;
    expect(unplayed).toMatchObject({
      label: '第 1 关',
      starsText: '0 / 3 颗星',
      statusText: '尚未通关',
      srText: '第 1 关，0 / 3 颗星，尚未通关。',
    });
  });

  it('all mastered state shows the all mastered copy and marks every level', () => {
    const levels: Record<string, { cleared: true; stars: number }> = {};
    for (let i = 1; i <= MAX_LEVEL; i++) levels[String(i)] = { cleared: true, stars: 3 };
    const model = buildLevelMastery({ levels }, 'en');
    expect(model.cleared).toBe(100);
    expect(model.stars).toBe(300);
    expect(model.mastered).toBe(100);
    expect(model.empty).toBe(false);
    expect(model.allMastered).toBe(true);
    expect(model.allMasteredText).toBe('All levels mastered.');
    expect(model.rows.every((r) => r.mastered && r.tagText === 'Mastered')).toBe(true);
  });

  it('empty and all mastered zh copy matches', () => {
    const empty = buildLevelMastery({}, 'zh');
    expect(empty.emptyText).toBe('玩一个关卡，开始你的掌握记录。');
    expect(empty.allMasteredText).toBe('全部关卡已精通。');
    const levels: Record<string, { cleared: true; stars: number }> = {};
    for (let i = 1; i <= MAX_LEVEL; i++) levels[String(i)] = { cleared: true, stars: 3 };
    const all = buildLevelMastery({ levels }, 'zh');
    expect(all.allMastered).toBe(true);
    expect(all.allMasteredText).toBe('全部关卡已精通。');
  });
});

describe('Level mastery UI', () => {
  it('places the summary card above the level grid with exact lines and SR label', () => {
    expectMasteryMarkup();
    mountTracked({ '1': { cleared: true, stars: 3 }, '2': { cleared: true, stars: 2 } });
    const card = document.getElementById('level-mastery-card') as HTMLButtonElement;
    expect(document.getElementById('level-mastery-card-title')!.textContent).toBe('Level mastery');
    expect(document.getElementById('level-mastery-cleared')!.textContent).toBe('Levels cleared: 2 of 100');
    expect(document.getElementById('level-mastery-stars')!.textContent).toBe('Stars: 5 of 300');
    expect(document.getElementById('level-mastery-mastered')!.textContent).toBe('Mastered: 1');
    expect(card.getAttribute('aria-label')).toBe(
      'Level mastery. Levels cleared 2 of 100. Stars 5 of 300. Mastered 1.',
    );
    expect(card.getAttribute('aria-haspopup')).toBe('dialog');
    expect(card.getAttribute('aria-expanded')).toBe('false');
    expect(card.getAttribute('aria-controls')).toBe('level-mastery-sheet');
    expect(card.getAttribute('role')).toBeNull();
    const before = card.compareDocumentPosition(document.getElementById('level-grid')!);
    expect(before & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('opens one read-only list of all levels with stars shape and text count', () => {
    mountTracked({ '1': { cleared: true, stars: 3 }, '2': { cleared: true, stars: 2 }, '5': { cleared: true, stars: 1 } });
    const card = document.getElementById('level-mastery-card') as HTMLButtonElement;
    const sheet = document.getElementById('level-mastery-sheet') as HTMLElement;
    const list = document.getElementById('level-mastery-list') as HTMLElement;
    expect(sheet.hidden).toBe(true);
    card.click();
    expect(sheet.hidden).toBe(false);
    expect(card.getAttribute('aria-expanded')).toBe('true');
    expect(document.getElementById('level-mastery-title')!.textContent).toBe('Level mastery');
    expect(list.hidden).toBe(false);
    expect(list.children).toHaveLength(100);
    expect(list.querySelectorAll('button, a, input, [role="button"]')).toHaveLength(0);

    const row12 = list.querySelector<HTMLElement>('.level-mastery-row[data-level="12"]')!;
    expect(row12.getAttribute('aria-label')).toBe('Level 12, 0 of 3 stars, not cleared yet.');
    expect(row12.querySelector('.level-mastery-row__label')!.textContent).toBe('Level 12');
    expect(row12.querySelector('.level-mastery-row__stars-text')!.textContent).toBe('0 of 3 stars');
    expect(row12.querySelector('.level-mastery-row__status')!.textContent).toBe('Not cleared yet');
    expect(row12.querySelector('.level-mastery-row__tag')).toBeNull();

    const row2 = list.querySelector<HTMLElement>('.level-mastery-row[data-level="2"]')!;
    expect(row2.getAttribute('aria-label')).toBe('Level 2, 2 of 3 stars, cleared.');
    expect(row2.querySelector('.level-mastery-row__stars-text')!.textContent).toBe('2 of 3 stars');
    expect(row2.querySelector('.level-mastery-row__status')!.textContent).toBe('Cleared');
    const stars2 = [...row2.querySelectorAll<HTMLElement>('.level-mastery-row__star')];
    expect(stars2).toHaveLength(3);
    expect(stars2.map((s) => s.dataset.on)).toEqual(['true', 'true', 'false']);
    // Filled vs hollow path is a shape difference, not colour alone; text count is always present.
    expect(stars2[0].querySelector('path')!.getAttribute('fill')).toBe('#FFD36B');
    expect(stars2[2].querySelector('path')!.getAttribute('fill')).toBe('none');
    expect(stars2[2].querySelector('path')!.getAttribute('stroke')).toBe('#A9A3C9');
    expect(row2.textContent).toContain('2 of 3 stars');

    const row1 = list.querySelector<HTMLElement>('.level-mastery-row[data-level="1"]')!;
    expect(row1.querySelector('.level-mastery-row__tag')!.textContent).toBe('Mastered');
    expect(row1.getAttribute('aria-label')).toBe('Level 1, 3 of 3 stars, cleared. Mastered.');
    expect(row1.dataset.mastered).toBe('true');
    expect(row1.dataset.cleared).toBe('true');
  });

  it('empty state shows the empty text and no zero rows', () => {
    mountTracked({});
    const card = document.getElementById('level-mastery-card') as HTMLButtonElement;
    card.click();
    const empty = document.getElementById('level-mastery-empty') as HTMLElement;
    const list = document.getElementById('level-mastery-list') as HTMLElement;
    const all = document.getElementById('level-mastery-all') as HTMLElement;
    expect(empty.hidden).toBe(false);
    expect(empty.textContent).toBe('Play a level to start your mastery list.');
    expect(list.hidden).toBe(true);
    expect(list.children).toHaveLength(0);
    expect(all.hidden).toBe(true);
    expect(document.querySelectorAll('.level-mastery-row')).toHaveLength(0);
  });

  it('all mastered state shows All levels mastered without changing totals', () => {
    const levels: Record<string, { cleared: true; stars: number }> = {};
    for (let i = 1; i <= MAX_LEVEL; i++) levels[String(i)] = { cleared: true, stars: 3 };
    mountTracked(levels);
    const card = document.getElementById('level-mastery-card') as HTMLButtonElement;
    card.click();
    const all = document.getElementById('level-mastery-all') as HTMLElement;
    const empty = document.getElementById('level-mastery-empty') as HTMLElement;
    const list = document.getElementById('level-mastery-list') as HTMLElement;
    expect(empty.hidden).toBe(true);
    expect(all.hidden).toBe(false);
    expect(all.textContent).toBe('All levels mastered.');
    expect(list.hidden).toBe(false);
    expect(list.children).toHaveLength(100);
    expect(document.querySelectorAll('.level-mastery-row__tag')).toHaveLength(100);
    expect(document.getElementById('level-mastery-cleared')!.textContent).toBe('Levels cleared: 100 of 100');
    expect(document.getElementById('level-mastery-stars')!.textContent).toBe('Stars: 300 of 300');
    expect(document.getElementById('level-mastery-mastered')!.textContent).toBe('Mastered: 100');
  });

  it('zh UI copy and rows render exact Chinese text', () => {
    mountTracked({ '2': { cleared: true, stars: 2 }, '12': { cleared: true, stars: 3 } }, 'zh');
    expect(document.getElementById('level-mastery-card-title')!.textContent).toBe('关卡掌握');
    expect(document.getElementById('level-mastery-cleared')!.textContent).toBe('已通关：2 / 100');
    expect(document.getElementById('level-mastery-stars')!.textContent).toBe('星星：5 / 300');
    expect(document.getElementById('level-mastery-mastered')!.textContent).toBe('已精通：1');
    expect(document.getElementById('btn-level-mastery-close')!.textContent).toBe('关闭');
    const card = document.getElementById('level-mastery-card') as HTMLButtonElement;
    expect(card.getAttribute('aria-label')).toBe('关卡掌握。已通关 2 / 100。星星 5 / 300。已精通 1。');
    card.click();
    const list = document.getElementById('level-mastery-list') as HTMLElement;
    const row12 = list.querySelector<HTMLElement>('.level-mastery-row[data-level="12"]')!;
    expect(row12.querySelector('.level-mastery-row__label')!.textContent).toBe('第 12 关');
    expect(row12.querySelector('.level-mastery-row__stars-text')!.textContent).toBe('3 / 3 颗星');
    expect(row12.querySelector('.level-mastery-row__status')!.textContent).toBe('已通关');
    expect(row12.querySelector('.level-mastery-row__tag')!.textContent).toBe('已精通');
    expect(row12.getAttribute('aria-label')).toBe('第 12 关，3 / 3 颗星，已通关。已精通。');
  });

  it('close button, Escape and closeMastery close the sheet; leaving levels closes it', () => {
    const ui = mountTracked({ '1': { cleared: true, stars: 1 } });
    const card = document.getElementById('level-mastery-card') as HTMLButtonElement;
    const sheet = document.getElementById('level-mastery-sheet') as HTMLElement;
    const close = document.getElementById('btn-level-mastery-close') as HTMLButtonElement;
    card.click();
    expect(sheet.hidden).toBe(false);
    close.click();
    expect(sheet.hidden).toBe(true);
    expect(card.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(card);

    card.click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(sheet.hidden).toBe(true);

    card.click();
    ui.closeMastery();
    expect(sheet.hidden).toBe(true);
  });

  it('unknown level ids are ignored in rendered totals and rows', () => {
    mountTracked({
      '999': { cleared: true, stars: 3 },
      '0': { cleared: true, stars: 2 },
      abc: { cleared: true, stars: 3 },
      '1': { cleared: true, stars: 1 },
    });
    expect(document.getElementById('level-mastery-cleared')!.textContent).toBe('Levels cleared: 1 of 100');
    expect(document.getElementById('level-mastery-stars')!.textContent).toBe('Stars: 1 of 300');
    expect(document.getElementById('level-mastery-mastered')!.textContent).toBe('Mastered: 0');
    (document.getElementById('level-mastery-card') as HTMLButtonElement).click();
    expect(document.querySelectorAll('.level-mastery-row')).toHaveLength(100);
    expect(document.querySelector('.level-mastery-row[data-level="999"]')).toBeNull();
    expect(document.querySelector('.level-mastery-row[data-level="0"]')).toBeNull();
  });

  it('is static and has no animation classes or animation work in the new UI', () => {
    const ui = mountTracked({ '1': { cleared: true, stars: 3 } });
    const card = document.getElementById('level-mastery-card') as HTMLButtonElement;
    card.click();
    const animateClasses: string[] = [];
    for (const node of document.querySelectorAll<HTMLElement>('[class*="level-mastery"]')) {
      for (const cls of node.classList) {
        if (/anim|fade|slide|pulse|bounce|pop|show|transition/i.test(cls)) animateClasses.push(cls);
      }
    }
    expect(animateClasses).toEqual([]);
    expect(document.querySelector('[class*="level-mastery"] [class*="anim"]')).toBeNull();
    expect(UI_SRC).not.toMatch(/requestAnimationFrame|setTimeout|setInterval|animate\(/);
    expect(MODEL_SRC).not.toMatch(/requestAnimationFrame|setTimeout|setInterval/);
    expect(CSS).toMatch(/\.screen--levels \.level-mastery-card[\s\S]*?animation: none !important;[\s\S]*?transition: none !important;/);
    expect(CSS).toMatch(/\.screen--levels \.level-mastery-sheet \{[\s\S]*?animation: none !important;[\s\S]*?transition: none !important;/);
    expect(CSS).toMatch(/\.screen--levels \.level-mastery-sheet \* \{\s*animation: none !important;\s*transition: none !important;/);
    expect(ui.debugInfo()).not.toHaveProperty('mastery');
    expect(document.getElementById('level-mastery-sheet')!.hidden).toBe(false);
    expect(document.querySelectorAll('.level-mastery-row')).toHaveLength(100);
  });

  it('does not write storage, SPARKS, save keys or network data on render/open/close', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const removeItem = vi.spyOn(Storage.prototype, 'removeItem');
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    try {
      const ui = mountTracked({ '12': { cleared: true, stars: 2 } });
      const card = document.getElementById('level-mastery-card') as HTMLButtonElement;
      card.click();
      ui.closeMastery();
      expect(setItem).not.toHaveBeenCalled();
      expect(removeItem).not.toHaveBeenCalled();
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      setItem.mockRestore();
      removeItem.mockRestore();
      vi.unstubAllGlobals();
    }
    expect(SAVE_VERSION).toBe(3);
    const keys = Object.keys(STORAGE_KEYS);
    expect(keys.filter((k) => /mastery/i.test(k))).toEqual([]);
    expect(stripComments(MODEL_SRC)).not.toMatch(/localStorage|sessionStorage|writeString|SAVE_VERSION|STORAGE_KEYS|fetch|sparks/i);
    expect(stripComments(UI_SRC)).not.toMatch(/localStorage|sessionStorage|writeString|SAVE_VERSION|STORAGE_KEYS|fetch|sparks/i);
    expect(LEVEL_SELECT_UI_SRC).not.toMatch(/mastery[^\n]*sparks/i);
  });
});
