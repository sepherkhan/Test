import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { DEFAULT_BOARD_FILTER, type BoardRow, type BoardSnapshot } from '../src/game/leaderboard';
import { STRINGS } from '../src/game/strings';
import { BoardUI } from '../src/ui/board';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');

const MARKUP = `
<section id="screen-board">
  <button id="btn-board-close" type="button"></button>
  <button id="btn-board-rename" type="button"></button>
  <div class="board-tabs" role="tablist">
    <button id="board-tab-week" class="board-tab is-active" type="button" role="tab" aria-selected="true">THIS WEEK</button>
    <button id="board-tab-today" class="board-tab" type="button" role="tab" aria-selected="false">TODAY</button>
    <button id="board-tab-all" class="board-tab" type="button" role="tab" aria-selected="false">ALL TIME</button>
    <button id="board-tab-steady" class="board-tab" type="button" role="tab" aria-selected="false">Steady field</button>
  </div>
  <span id="board-offline" class="board-offline" hidden></span>
  <div class="board-cols" aria-hidden="true">
    <span>#</span><span>PLAYER</span><span>SCORE</span><span></span>
  </div>
  <div class="board-list-wrap">
    <ol id="board-list" class="board-list"></ol>
    <div id="board-loading" hidden>
      <p id="board-loading-line"></p>
      <p id="board-slow-line" hidden></p>
      <button id="btn-board-slow-retry" type="button" hidden></button>
    </div>
    <div id="board-error" hidden>
      <button id="btn-board-retry" type="button"></button>
      <div id="board-best-row" hidden><b id="board-best-score">0</b></div>
    </div>
    <p id="board-empty" class="board-empty" hidden></p>
  </div>
  <div class="board-foot">
    <p id="board-me" class="board-me" role="status"></p>
    <p id="board-hidden" class="board-hidden" role="status" hidden></p>
    <p id="board-rival" class="retention-line board-rival" hidden></p>
    <div class="board-who">
      <span id="board-username" class="board-who__name"></span>
      <p id="board-name-public" class="name-public"></p>
    </div>
  </div>
</section>`;

let ui: BoardUI | null = null;
const filters: string[] = [];

function el<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

function row(rank: number, username: string, score: number, mode: BoardRow['mode'] = 'infinite'): BoardRow {
  return {
    id: `r${rank}`,
    username,
    score,
    level: 1,
    createdAt: 1700000000000 + rank,
    mode,
    rank,
  };
}

function snap(overrides: Partial<BoardSnapshot> = {}): BoardSnapshot {
  return {
    filter: 'week',
    source: 'remote',
    rows: [],
    poolSize: 0,
    me: null,
    ...overrides,
  };
}

beforeEach(() => {
  document.body.innerHTML = MARKUP;
  filters.length = 0;
  ui = new BoardUI({
    onClose: () => undefined,
    onFilter: (filter) => filters.push(filter),
    onRetry: () => undefined,
    onMenu: () => undefined,
    onRename: () => undefined,
  });
});

afterEach(() => {
  ui?.destroy();
  ui = null;
  document.body.innerHTML = '';
});

describe('weekly board strings and default markup', () => {
  it('has English and Simplified Chinese board strings for every key', () => {
    const keys = Object.keys(STRINGS.en).filter((key) => key.startsWith('board.'));
    expect(keys.length).toBeGreaterThanOrEqual(12);
    for (const key of keys) {
      expect(STRINGS.en[key], `${key} en`).toBeTruthy();
      expect(STRINGS.zh[key], `${key} zh`).toBeTruthy();
      expect(STRINGS.zh[key], `${key} zh differs from en`).not.toBe(STRINGS.en[key]);
    }
    const zhKeys = Object.keys(STRINGS.zh).filter((key) => key.startsWith('board.'));
    expect(zhKeys.sort()).toEqual(keys.slice().sort());
    expect(STRINGS.en['board.tab.week']).toBe('THIS WEEK');
    expect(STRINGS.zh['board.tab.week']).toBe('本周');
    expect(STRINGS.en['board.me.week']).toBe('NO RUN FROM YOU THIS WEEK YET');
    expect(STRINGS.zh['board.me.week']).toBe('你本周还没有成绩');
  });

  it('index.html opens on the This week tab and has no filler rows in markup', () => {
    expect(DEFAULT_BOARD_FILTER).toBe('week');
    const weekTab = HTML.match(/<button id="board-tab-week"[^>]*>/)?.[0] ?? '';
    expect(weekTab).toContain('is-active');
    expect(weekTab).toContain('aria-selected="true"');
    expect(HTML).toContain('>THIS WEEK</button>');
    const todayTab = HTML.match(/<button id="board-tab-today"[^>]*>/)?.[0] ?? '';
    const allTab = HTML.match(/<button id="board-tab-all"[^>]*>/)?.[0] ?? '';
    expect(todayTab).not.toContain('is-active');
    expect(allTab).not.toContain('is-active');
    expect(HTML.indexOf('id="board-tab-week"')).toBeLessThan(HTML.indexOf('id="board-tab-today"'));
    expect(HTML.indexOf('id="board-tab-today"')).toBeLessThan(HTML.indexOf('id="board-tab-all"'));
    expect(HTML).toContain('<ol id="board-list" class="board-list" aria-label="Top scores"></ol>');
  });

  it('opens on This week and passes each tab filter to the game', () => {
    ui!.open(DEFAULT_BOARD_FILTER, 'ME');
    expect(el('board-tab-week').classList.contains('is-active')).toBe(true);
    expect(el('board-tab-week').getAttribute('aria-selected')).toBe('true');
    expect(el('board-tab-today').classList.contains('is-active')).toBe(false);
    expect(el('board-tab-all').classList.contains('is-active')).toBe(false);

    el<HTMLButtonElement>('board-tab-today').click();
    el<HTMLButtonElement>('board-tab-all').click();
    el<HTMLButtonElement>('board-tab-week').click();
    expect(filters).toEqual(['today', 'all', 'week']);
    expect(el('board-tab-week').classList.contains('is-active')).toBe(true);
  });
});

describe('weekly board render', () => {
  it('adds the player real rank row below the top 20 with no filler entries', () => {
    ui!.open('week', 'ME');
    ui!.render(
      snap({
        rows: [row(1, 'ACE', 9000), row(2, 'BETA', 8000, 'campaign'), row(3, 'GAMMA', 7000)],
        poolSize: 42,
        me: { name: 'ME', score: 555, rank: 25, next: { rank: 10, gap: 445 }, createdAt: 1700000009999, mode: 'campaign' },
      }),
    );

    const listRows = Array.from(el('board-list').querySelectorAll<HTMLElement>('.board-row'));
    expect(listRows).toHaveLength(4);
    expect(listRows.map((li) => li.querySelector('.board-row__rank')?.textContent)).toEqual(['1', '2', '3', '25']);
    const own = listRows[3];
    expect(own.classList.contains('is-me')).toBe(true);
    expect(own.classList.contains('board-row--me-extra')).toBe(true);
    expect(own.querySelector('.board-row__name-text')?.textContent).toBe('ME');
    expect(own.querySelector('.board-row__you')?.textContent).toBe('YOU');
    expect(own.querySelector('.board-row__score')?.textContent).toBe('555');
    expect(own.querySelector('.board-row__actions')).toBeNull();
    expect(own.querySelector('.row-menu-btn')).toBeNull();
    expect(el('board-empty').hidden).toBe(true);
    expect(el('board-me').textContent).toBe('YOUR BEST · RANK 25 · 555 PTS · ME');
  });

  it('does not duplicate the own row when the player is already in the top 20', () => {
    ui!.open('week', 'ME');
    ui!.render(
      snap({
        rows: [row(1, 'ACE', 9000), row(2, 'ME', 8000), row(3, 'GAMMA', 7000)],
        poolSize: 3,
        me: { name: 'ME', score: 8000, rank: 2, next: { rank: 1, gap: 1000 }, createdAt: 1700000000002, mode: 'infinite' },
      }),
    );
    const listRows = Array.from(el('board-list').querySelectorAll<HTMLElement>('.board-row'));
    expect(listRows).toHaveLength(3);
    expect(listRows.filter((li) => li.classList.contains('is-me'))).toHaveLength(1);
    expect(listRows.some((li) => li.classList.contains('board-row--me-extra'))).toBe(false);
  });

  it('shows an empty week with the week message and no rows', () => {
    ui!.open('week', 'ME');
    ui!.render(snap());
    expect(el('board-list').children).toHaveLength(0);
    expect(el('board-empty').hidden).toBe(false);
    expect(el('board-empty').textContent).toBe(STRINGS.en['board.empty.week']);
    expect(el('board-me').textContent).toBe(STRINGS.en['board.me.week']);
  });

  it('shows the hidden-name line with the Support link label when the own name is hidden', () => {
    ui!.open('week', 'ME');
    ui!.render(snap({ hidden: true }));
    const line = el('board-hidden');
    expect(line.hidden).toBe(false);
    const en = line.querySelector('.board-hidden__en');
    const zh = line.querySelector('.board-hidden__zh');
    expect(en?.textContent).toBe(
      'Your name is hidden from the leaderboard. Your scores are kept. To ask about this, open the Support page.',
    );
    expect(zh?.textContent).toBe(
      '你的名字目前不会显示在排行榜上。成绩仍然保留。如有疑问，请打开支持页面。',
    );
    const enLink = en?.querySelector('a');
    const zhLink = zh?.querySelector('a');
    expect(enLink?.textContent).toBe('Support');
    expect(zhLink?.textContent).toBe('支持');
    expect(enLink?.getAttribute('href')).toBe('https://neon-dodge-2xp8rz.freebuff.site/support.html');
    expect(zhLink?.getAttribute('href')).toBe('https://neon-dodge-2xp8rz.freebuff.site/support.html');

    ui!.render(snap());
    expect(line.hidden).toBe(true);
    expect(line.textContent).toBe('');
  });

  it('shows the local own row with its real rank when offline', () => {
    ui!.open('week', 'ME');
    ui!.render(
      snap({
        source: 'local',
        rows: [row(1, 'ACE', 9000)],
        poolSize: 21,
        me: { name: 'ME', score: 123, rank: 21, next: { rank: 10, gap: 500 }, createdAt: 1700000000500 },
      }),
    );
    const listRows = Array.from(el('board-list').querySelectorAll<HTMLElement>('.board-row'));
    expect(listRows).toHaveLength(2);
    expect(listRows[1].querySelector('.board-row__rank')?.textContent).toBe('21');
    expect(listRows[1].querySelector('.board-row__name-text')?.textContent).toBe('ME');
    expect(el('board-offline').hidden).toBe(false);
  });
});
