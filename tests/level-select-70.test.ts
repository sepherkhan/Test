import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { LEVELS_TABLE, MAX_LEVEL, silverFor } from '../src/game/levels';
import {
  LV_FLING,
  bossLevelIds,
  buildLevelChapters,
  chapterRangeLabel,
  clampFlingSpeed,
  clampScrollTop,
  flingIsActive,
  isLevelSelectTap,
  levelSelectProgress,
  levelTileModel,
  lvString,
  maxFlingSpeed,
  parseLevelScroll,
  runReturnScrollTop,
  serializeLevelScroll,
  softSnapDelta,
  stepFling,
  type LevelSelectDef,
  type LevelSelectSaveState,
} from '../src/game/levelSelect';
import { LevelSelectUI } from '../src/ui/levelSelect';
import { STORAGE_KEYS } from '../src/game/config';
import { t } from '../src/game/strings';

const CSS = readFileSync(path.resolve('src/style.css'), 'utf8');
const HTML = readFileSync(path.resolve('index.html'), 'utf8');

let active: LevelSelectUI | null = null;

beforeEach(() => {
  window.localStorage.clear();
  document.body.innerHTML = `
    <div id="app" data-reduce-motion="false">
      <div id="levels-summary"></div>
      <div id="levels-scroll">
        <div id="level-grid"></div>
        <p id="levels-allclear" hidden></p>
      </div>
    </div>`;
});

afterEach(() => {
  active?.destroy();
  active = null;
  document.body.innerHTML = '';
  window.localStorage.clear();
});

function mount(
  defs?: readonly LevelSelectDef[],
  options: {
    reducedMotion?: boolean;
    lang?: 'en' | 'zh';
    onPick?: (level: number) => void;
  } = {},
) {
  if (options.lang) window.localStorage.setItem('nd.lang', options.lang);
  const onPick = options.onPick ?? vi.fn();
  const ui = new LevelSelectUI(
    {
      scroll: document.getElementById('levels-scroll') as HTMLElement,
      grid: document.getElementById('level-grid') as HTMLElement,
      allClear: document.getElementById('levels-allclear') as HTMLElement,
      summary: document.getElementById('levels-summary') as HTMLElement,
    },
    { onPick },
    { defs, isReducedMotion: () => Boolean(options.reducedMotion) },
  );
  active = ui;
  return { ui, onPick };
}

function clearedState(through: number, extra?: Partial<LevelSelectSaveState>): LevelSelectSaveState {
  const levels: Record<string, { cleared: boolean; stars: number; best: number }> = {};
  for (let i = 1; i <= through; i++) {
    levels[String(i)] = { cleared: true, stars: i % 3 === 0 ? 3 : 2, best: 1000 + i * 10 };
  }
  return { levels, lateUnlocked: through >= 60, ...extra };
}

function setScrollBox(scroll: HTMLElement, contentHeight: number, viewportHeight: number): void {
  Object.defineProperty(scroll, 'scrollHeight', { value: contentHeight, configurable: true });
  Object.defineProperty(scroll, 'clientHeight', { value: viewportHeight, configurable: true });
  Object.defineProperty(scroll, 'clientWidth', { value: 343, configurable: true });
  scroll.getBoundingClientRect = () =>
    ({
      top: 0,
      left: 0,
      right: 343,
      bottom: viewportHeight,
      width: 343,
      height: viewportHeight,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;
}

function tile(level: number): HTMLElement {
  return document.querySelector<HTMLElement>(`.level-tile[data-level="${level}"]`) as HTMLElement;
}

describe('level select data and strings', () => {
  it('builds groups of 10 for 60, 70, 100 and 110 level data with no hardcoded group count', () => {
    const sixty = LEVELS_TABLE.slice(0, 60);
    const seventy = LEVELS_TABLE.slice(0, 70);
    const hundred = LEVELS_TABLE;
    const hundredTen: LevelSelectDef[] = [
      ...LEVELS_TABLE,
      ...Array.from({ length: 10 }, (_, i) => ({
        id: 101 + i,
        name: `EXTRA ${101 + i}`,
        gauntlet: i === 9 ? { boss: 'FINAL EXTRA' } : null,
      })),
    ];
    const c60 = buildLevelChapters(sixty);
    const c70 = buildLevelChapters(seventy);
    const c100 = buildLevelChapters(hundred);
    const c110 = buildLevelChapters(hundredTen);
    expect(c60.map((c) => [c.start, c.end])).toHaveLength(6);
    expect(c60[0]).toMatchObject({ start: 1, end: 10 });
    expect(c60[5]).toMatchObject({ start: 51, end: 60 });
    expect(c70.map((c) => [c.start, c.end])).toHaveLength(7);
    expect(c70[6]).toMatchObject({ start: 61, end: 70 });
    expect(c70[6].levels.map((d) => d.name)).toEqual([
      'TWIN GATES',
      'LANE SWAP',
      'STAIRCASE',
      'CROSS SWEEP',
      'NARROW HALL',
      'ECHO',
      'SWITCHBACK',
      'GATE WARDEN',
      'WEAVE',
      'FINAL GATE',
    ]);
    expect(c100.map((c) => [c.start, c.end])).toHaveLength(10);
    expect(c100[9]).toMatchObject({ start: 91, end: 100 });
    expect(c110.map((c) => [c.start, c.end])).toHaveLength(11);
    expect(c110[10]).toMatchObject({ start: 101, end: 110 });
    expect(MAX_LEVEL).toBe(100);
  });

  it('has the exact bilingual lv.* strings and placeholders', () => {
    expect(t('lv.group.range', 'en')).toBe('Levels {a}-{b}');
    expect(t('lv.group.range', 'zh')).toBe('第 {a}-{b} 关');
    expect(chapterRangeLabel(1, 10, 'en')).toBe('Levels 1-10');
    expect(chapterRangeLabel(61, 70, 'zh')).toBe('第 61-70 关');
    expect(t('lv.best', 'en')).toBe('Best {n}');
    expect(t('lv.best', 'zh')).toBe('最佳 {n}');
    expect(t('lv.nextstar.short', 'en')).toBe('{n} more');
    expect(t('lv.nextstar.short', 'zh')).toBe('差 {n} 分');
    expect(t('lv.current', 'en')).toBe('Next level');
    expect(t('lv.current', 'zh')).toBe('下一关');
    expect(t('lv.locked', 'en')).toBe('Locked');
    expect(t('lv.locked', 'zh')).toBe('未解锁');
    expect(t('lv.allclear', 'en')).toBe('All levels cleared');
    expect(t('lv.allclear', 'zh')).toBe('全部关卡已通关');
    expect(t('lv.boss', 'en')).toBe('Boss');
    expect(t('lv.boss', 'zh')).toBe('首领');
    expect(lvString('lv.best', 'en', { n: '1,234' })).toBe('Best 1,234');
    expect(lvString('lv.nextstar.short', 'zh', { n: 25 })).toBe('差 25 分');
  });

  it('derives boss ids from the single live boss map (5 in current data)', () => {
    expect(bossLevelIds()).toEqual([15, 30, 45, 60, 75]);
    expect(bossLevelIds(LEVELS_TABLE)).toEqual(
      LEVELS_TABLE.filter((d) => d.bossSlot).map((d) => d.id),
    );
    const eighty: LevelSelectDef[] = [
      ...LEVELS_TABLE.slice(0, 60),
      { id: 61, name: 'A' },
      { id: 62, name: 'B', bossSlot: { name: 'B62' } },
      { id: 63, name: 'C' },
      { id: 70, name: 'D', bossSlot: { name: 'B70' } },
    ];
    expect(bossLevelIds(eighty)).toEqual([15, 30, 45, 60, 62, 70]);
  });

  it('marks current, newest unlocked and highest cleared pegs from progress', () => {
    const state = clearedState(4);
    const p = levelSelectProgress(LEVELS_TABLE, state);
    expect(p.currentId).toBe(5);
    expect(p.newestUnlockedId).toBe(5);
    expect(p.highestClearedId).toBe(4);
    expect(p.allClear).toBe(false);
    const current = levelTileModel(LEVELS_TABLE[4], state, p, 'en');
    expect(current.current).toBe(true);
    expect(current.newestUnlocked).toBe(true);
    expect(current.highestCleared).toBe(false);
    const cleared = levelTileModel(LEVELS_TABLE[3], state, p, 'en');
    expect(cleared.highestCleared).toBe(true);
    expect(cleared.current).toBe(false);
    expect(cleared.cleared).toBe(true);
  });

  it('handles all-clear for 60, 70, 100 and 110 level data', () => {
    const states = [
      { defs: LEVELS_TABLE.slice(0, 60), cleared: 60, late: false, chapters: 6 },
      { defs: LEVELS_TABLE.slice(0, 70), cleared: 70, late: true, chapters: 7 },
      { defs: LEVELS_TABLE, cleared: 100, late: true, chapters: 10 },
      { defs: [...LEVELS_TABLE, ...Array.from({ length: 10 }, (_, i) => ({ id: 101 + i, name: `X${101 + i}` }))], cleared: 110, late: true, chapters: 11 },
    ];
    for (const item of states) {
      const state = clearedState(item.cleared, { lateUnlocked: item.late });
      const p = levelSelectProgress(item.defs, state);
      expect(p.allClear).toBe(true);
      expect(p.currentId).toBeNull();
      expect(p.highestClearedId).toBe(item.cleared);
      expect(p.newestUnlockedId).toBe(item.cleared);
      expect(buildLevelChapters(item.defs)).toHaveLength(item.chapters);
    }
  });
});

describe('level select tiles and DOM', () => {
  it('renders chapter headers, 10 chapters for 100 levels and correct tile grid data', () => {
    const { ui } = mount();
    ui.render(clearedState(4));
    const headers = Array.from(document.querySelectorAll<HTMLElement>('.lv-chapter__header'));
    expect(headers).toHaveLength(10);
    expect(headers[0].textContent).toBe('Levels 1-10');
    expect(headers[6].textContent).toBe('Levels 61-70');
    expect(headers[9].textContent).toBe('Levels 91-100');
    expect(document.querySelectorAll('.level-tile')).toHaveLength(100);
    expect(document.querySelectorAll('.level-tile[data-state="locked"]')).toHaveLength(95);
    expect(tile(4).dataset.state).toBe('cleared');
    expect(tile(5).dataset.state).toBe('current');
    expect(tile(4).querySelector('[data-peg="cleared"]')).not.toBeNull();
    expect(tile(5).querySelector('[data-peg="current"]')).not.toBeNull();
    expect(tile(5).querySelector('[data-peg="unlocked"]')).not.toBeNull();
    expect(tile(4).getAttribute('aria-label')).toContain('Best 1,040');
    expect(tile(5).getAttribute('aria-label')).toContain('Next level');
  });

  it('locked tiles show no name, stars, score, next-star line or boss mark', () => {
    const { ui } = mount();
    ui.render(clearedState(4));
    for (const level of [5, 6, 15, 30, 40, 45, 50, 60, 61, 70, 75]) {
      if (level === 5) continue;
      const locked = tile(level);
      expect(locked.dataset.state).toBe('locked');
      expect(locked.classList.contains('is-locked')).toBe(true);
      expect(locked.classList.contains('is-boss')).toBe(false);
      expect(locked.querySelector('.level-tile__lock')).not.toBeNull();
      expect(locked.querySelector('.level-tile__name')).toBeNull();
      expect(locked.querySelector('.level-tile__stars')).toBeNull();
      expect(locked.querySelector('.level-tile__best')).toBeNull();
      expect(locked.querySelector('.level-tile__next')).toBeNull();
      expect(locked.querySelector('.level-tile__boss-bar')).toBeNull();
      expect(locked.querySelector('.level-tile__boss-burst')).toBeNull();
      if ([15, 30, 45, 60, 75].includes(level)) {
        expect(locked.textContent).not.toMatch(/PULSE WARDEN|TWIN TIDE|LOCK CORE|ECHO CORE|BOUNCE CORE/);
        expect(locked.getAttribute('aria-label')).not.toMatch(/PULSE WARDEN|TWIN TIDE|LOCK CORE|ECHO CORE|BOUNCE CORE/);
        expect(locked.getAttribute('aria-label')).toContain('Locked');
      }
      expect(locked.querySelectorAll('.level-tile__star')).toHaveLength(0);
    }
  });

  it('shows boss marks only on live boss levels after unlock and keeps them on cleared boss tiles', () => {
    const { ui } = mount();
    ui.render(clearedState(14));
    for (const level of [15, 30, 45, 60, 75]) {
      if (level !== 15) continue;
      expect(tile(level).classList.contains('is-boss')).toBe(true);
      expect(tile(level).querySelector('.level-tile__boss-bar')).not.toBeNull();
      expect(tile(level).querySelector('.level-tile__boss-burst')).not.toBeNull();
      expect(tile(level).getAttribute('aria-label')).toContain('Boss');
    }
    expect(tile(16).classList.contains('is-boss')).toBe(false);
    expect(tile(16).querySelector('.level-tile__boss-bar')).toBeNull();

    ui.render(clearedState(74));
    expect(tile(75).classList.contains('is-boss')).toBe(true);
    expect(tile(75).querySelector('.level-tile__boss-bar')).not.toBeNull();
    expect(tile(75).getAttribute('aria-label')).toContain('Boss');
    expect(tile(40).classList.contains('is-boss')).toBe(false);
    expect(tile(40).querySelector('.level-tile__boss-bar')).toBeNull();
    expect(tile(50).classList.contains('is-boss')).toBe(false);

    ui.render(clearedState(15));
    expect(tile(15).dataset.state).toBe('cleared');
    expect(tile(15).classList.contains('is-boss')).toBe(true);
    expect(tile(15).querySelector('.level-tile__boss-bar')).not.toBeNull();
    expect(tile(15).querySelector('.level-tile__boss-burst')).not.toBeNull();
  });

  it('renders exact Chinese strings and labels under ?lang=zh or nd.lang=zh', () => {
    const { ui } = mount(undefined, { lang: 'zh' });
    const state = clearedState(4);
    state.levels['4'].best = silverFor(4) - 301;
    ui.render(state);
    const headers = Array.from(document.querySelectorAll<HTMLElement>('.lv-chapter__header'));
    expect(headers[0].textContent).toBe('第 1-10 关');
    expect(headers[5].textContent).toBe('第 51-60 关');
    expect(tile(4).querySelector('.level-tile__best')?.textContent).toMatch(/^最佳 /);
    expect(tile(4).querySelector('.level-tile__next-star--zh')?.textContent).toMatch(/^再得 .* 分可拿 2 星$/);
    expect(tile(5).getAttribute('aria-label')).toContain('下一关');
    expect(tile(6).getAttribute('aria-label')).toContain('未解锁');
    ui.render(clearedState(30));
    expect(tile(30).getAttribute('aria-label')).toContain('首领');
  });

  it('shows the SPEC C next-star line only within 500 points, rounded up to 10', () => {
    const { ui } = mount(undefined, { lang: 'en' });
    const state = clearedState(4);
    state.levels['4'].best = silverFor(4) - 1;
    ui.render(state);
    const line = tile(4).querySelector<HTMLElement>('.level-tile__next-star');
    expect(line?.dataset.stars).toBe('2');
    expect(line?.dataset.gap).toBe('1');
    expect(line?.querySelector('.level-tile__next-star--en')?.textContent).toBe('10 more for 2 stars');
    expect(tile(5).querySelector('.level-tile__next-star')).toBeNull();
    const far = clearedState(4);
    ui.render(far);
    expect(tile(4).querySelector('.level-tile__next-star')).toBeNull();
  });

  it('shows all-clear line only when every level is cleared', () => {
    const { ui } = mount();
    ui.render(clearedState(99));
    expect(document.getElementById('levels-allclear')?.hidden).toBe(true);
    ui.render(clearedState(100));
    const line = document.getElementById('levels-allclear') as HTMLElement;
    expect(line.hidden).toBe(false);
    expect(line.textContent).toBe('All levels cleared');
  });

  it('renders 110-level custom data through the same view', () => {
    const hundredTen: LevelSelectDef[] = [
      ...LEVELS_TABLE,
      ...Array.from({ length: 10 }, (_, i) => ({ id: 101 + i, name: `EXTRA ${101 + i}` })),
    ];
    const { ui } = mount(hundredTen);
    ui.render(clearedState(100));
    expect(document.querySelectorAll('.lv-chapter__header')).toHaveLength(11);
    expect(document.querySelectorAll('.level-tile')).toHaveLength(110);
    expect(tile(101).dataset.state).toBe('current');
    expect(tile(110).dataset.state).toBe('locked');
  });

  it('preserves the 3/5 column, tile, color and no-motion CSS rules', () => {
    expect(CSS).toContain('repeat(3, minmax(0, 1fr))');
    expect(CSS).toContain('repeat(5, minmax(0, 1fr))');
    expect(CSS).toContain('height: 104px;');
    expect(CSS).toContain('border-radius: 14px;');
    expect(CSS).toContain('border-radius: 16px;');
    expect(CSS).toContain('height: 36px;');
    expect(CSS).toContain('font-size: 15px;');
    expect(CSS).toContain('font-weight: 600;');
    expect(CSS).toContain('#A9A3C9');
    expect(CSS).toContain('#2B2456');
    expect(CSS).toContain('#1F1A42');
    expect(CSS).toContain('#35F2FF');
    expect(CSS).toContain('#FFD36B');
    expect(CSS).toContain('#14102E');
    expect(CSS).toContain('#F4F1FF');
    expect(CSS).toContain('.screen--levels .level-tile.is-cleared .level-tile__num');
    expect(CSS).toContain('#FF3EA5');
    expect(CSS).toContain('width: 14px;');
    expect(CSS).toContain('prefers-reduced-motion: reduce');
    expect(CSS).toContain('touch-action: none;');
    expect(CSS).toContain('gap: 20px;');
    expect(CSS).toContain('gap: 24px;');
    expect(HTML).toContain('id="levels-scroll"');
    expect(HTML).toContain('id="levels-allclear"');
    expect(HTML).toContain('id="intro-boss"');
    expect(HTML).not.toMatch(/new levels|ending soon|chapter countdown/i);
  });

  it('never offers a shuffle, reorder or hidden reward on locked tiles', () => {
    const { ui } = mount();
    ui.render(clearedState(4));
    const ids = Array.from(document.querySelectorAll<HTMLElement>('.level-tile')).map((el) => Number(el.dataset.level));
    expect(ids).toEqual(Array.from({ length: 100 }, (_, i) => i + 1));
    for (const locked of Array.from(document.querySelectorAll<HTMLElement>('.level-tile[data-state="locked"]'))) {
      expect(locked.textContent).not.toMatch(/Best|更多|more|★|star|score|reward/i);
    }
  });
});

describe('level select scroll, fling, snap and save', () => {
  it('uses the exact tap, fling speed, decay and stop numbers', () => {
    expect(isLevelSelectTap(10, 10, 18, 10)).toBe(true);
    expect(isLevelSelectTap(10, 10, 18.1, 10)).toBe(false);
    expect(maxFlingSpeed(false)).toBe(2400);
    expect(maxFlingSpeed(true)).toBe(3000);
    expect(clampFlingSpeed(9999, false)).toBe(2400);
    expect(clampFlingSpeed(-9999, true)).toBe(-3000);
    expect(stepFling(1000)).toEqual({ velocity: 940, delta: 16 });
    expect(LV_FLING.decay).toBe(0.94);
    expect(LV_FLING.frameMs).toBe(16);
    expect(LV_FLING.stopSpeed).toBe(40);
    expect(flingIsActive(40)).toBe(true);
    expect(flingIsActive(39.9)).toBe(false);
    expect(softSnapDelta([20, 30, -24])).toBe(20);
    expect(softSnapDelta([24.1, -24.1])).toBeNull();
    expect(softSnapDelta([30, -10])).toBe(-10);
    expect(clampScrollTop(-5, 1000, 500)).toBe(0);
    expect(clampScrollTop(900, 1000, 500)).toBe(500);
    expect(runReturnScrollTop(700, 600)).toBe(500);
  });

  it('saves nd.lvScroll = offset + current level id and restores the offset on plain return', () => {
    const { ui } = mount();
    const state = clearedState(4);
    const scroll = document.getElementById('levels-scroll') as HTMLElement;
    setScrollBox(scroll, 2400, 600);
    ui.render(state);
    scroll.scrollTop = 240;
    ui.savePlace();
    const raw = window.localStorage.getItem(STORAGE_KEYS.lvScroll);
    expect(STORAGE_KEYS.lvScroll).toBe('nd.lvScroll');
    expect(parseLevelScroll(raw)).toEqual({ offset: 240, level: 5 });
    expect(parseLevelScroll(serializeLevelScroll(240, 5))).toEqual({ offset: 240, level: 5 });
    expect(parseLevelScroll('240:5')).toEqual({ offset: 240, level: 5 });
    expect(parseLevelScroll('bad')).toBeNull();
    expect(Object.keys(window.localStorage)).toEqual(['nd.lvScroll']);

    scroll.scrollTop = 0;
    ui.focusOnOpen('restore');
    expect(scroll.scrollTop).toBe(240);
  });

  it('focuses newest unlocked tile one third from top on run return including level 61 after 60', () => {
    const { ui } = mount();
    const scroll = document.getElementById('levels-scroll') as HTMLElement;
    setScrollBox(scroll, 4000, 600);
    const state = clearedState(60);
    ui.render(state);
    const target = tile(61);
    target.getBoundingClientRect = () =>
      ({
        top: 1600,
        left: 0,
        right: 97,
        bottom: 1704,
        width: 97,
        height: 104,
        x: 0,
        y: 1600,
        toJSON: () => ({}),
      }) as DOMRect;
    ui.focusOnOpen('run');
    // Tile top content = 1600 + 0, target scroll = 1600 - 600/3 = 1400.
    expect(scroll.scrollTop).toBe(1400);
    expect(ui.debugInfo().newestUnlockedId).toBe(61);
    expect(ui.debugInfo().currentId).toBe(61);
  });

  it('all clear scrolls to the bottom and shows the line', () => {
    const { ui } = mount();
    const scroll = document.getElementById('levels-scroll') as HTMLElement;
    setScrollBox(scroll, 4000, 600);
    ui.render(clearedState(100));
    ui.focusOnOpen('run');
    expect(scroll.scrollTop).toBe(3400);
    expect((document.getElementById('levels-allclear') as HTMLElement).hidden).toBe(false);
  });

  it('Reduce Motion uses instant offsets and reports no fling or snap', () => {
    const { ui } = mount(undefined, { reducedMotion: true });
    const scroll = document.getElementById('levels-scroll') as HTMLElement;
    setScrollBox(scroll, 4000, 600);
    ui.render(clearedState(4));
    scroll.scrollTop = 1200;
    ui.savePlace();
    scroll.scrollTop = 0;
    ui.focusOnOpen('restore');
    expect(scroll.scrollTop).toBe(1200);
    ui.render(clearedState(60));
    scroll.scrollTop = 0;
    const level61 = tile(61);
    level61.getBoundingClientRect = () =>
      ({
        top: 1000,
        left: 0,
        right: 97,
        bottom: 1104,
        width: 97,
        height: 104,
        x: 0,
        y: 1000,
        toJSON: () => ({}),
      }) as DOMRect;
    ui.focusOnOpen('run');
    expect(scroll.scrollTop).toBe(800);
    expect(ui.debugInfo()).toMatchObject({ reducedMotion: true, flinging: false, snapping: false });
  });

  it('keeps locked tap handling in Game (tile click forwards level id)', () => {
    const onPick = vi.fn();
    const { ui } = mount(undefined, { onPick });
    ui.render(clearedState(4));
    tile(5).click();
    expect(onPick).toHaveBeenCalledWith(5);
  });
});
