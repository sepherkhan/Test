import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Game } from '../src/game/game';
import { STRINGS } from '../src/game/strings';
import { BLOCKED_NAMES_KEY, blockName } from '../src/moderation';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const BODY = HTML.match(/<body[^>]*>([\s\S]*?)<\/body>/)?.[1] ?? '';
const MARKUP = BODY.replace(/<script[\s\S]*?<\/script>/g, '');

let game: Game | null = null;

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
}

function click(id: string): void {
  byId(id).click();
}

function boardNames(): string[] {
  return Array.from(document.querySelectorAll<HTMLElement>('#board-list .board-row')).map(
    (li) => li.querySelector('.board-row__name-text')?.textContent ?? '',
  );
}

function freshMenu(): Game {
  window.localStorage.clear();
  window.localStorage.setItem('nd.tour.done', '1');
  game = new Game();
  if (game.debugState().screen === 'launch') click('btn-launch-start');
  expect(game.debugState().screen).toBe('menu');
  return game;
}

function setOnline(online: boolean): void {
  Object.defineProperty(window.navigator, 'onLine', { value: online, configurable: true });
}

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

function stubFetch(handler: () => Response | Promise<Response>) {
  const fn = vi.fn(async () => handler());
  vi.stubGlobal('fetch', fn);
  return fn;
}

async function flush(): Promise<void> {
  for (let i = 0; i < 24; i++) await Promise.resolve();
}

function remoteRow(rank: number, name: string, score: number, when: number) {
  return { rank, name, score, mode: 'infinite', when };
}

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  document.body.innerHTML = MARKUP;
  setOnline(true);
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} });
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
    const noop = () => {};
    const gradient = () => ({ addColorStop: noop });
    return new Proxy(
      {
        measureText: (t: string) => ({ width: t.length * 8 }),
        createLinearGradient: gradient,
        createRadialGradient: gradient,
        createPattern: () => null,
        getLineDash: () => [],
        setTransform: noop,
        clearRect: noop,
        save: noop,
        restore: noop,
        translate: noop,
        rotate: noop,
        scale: noop,
        beginPath: noop,
        closePath: noop,
        moveTo: noop,
        lineTo: noop,
        arc: noop,
        arcTo: noop,
        ellipse: noop,
        quadraticCurveTo: noop,
        bezierCurveTo: noop,
        rect: noop,
        fill: noop,
        stroke: noop,
        fillRect: noop,
        strokeRect: noop,
        clip: noop,
        drawImage: noop,
        setLineDash: noop,
      },
      { get: (target, prop) => (prop in target ? target[prop as keyof typeof target] : noop), set: () => true },
    ) as unknown as CanvasRenderingContext2D;
  });
});

afterEach(() => {
  if (game) {
    try {
      game.destroy();
    } catch {
      /* ignore */
    }
    game = null;
  }
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('leaderboard states under bad network', () => {
  it('state good: a good response renders rows and marks the own row', async () => {
    const g = freshMenu();
    g.debugSetUsername('ME');
    g.debugSetApiBase('https://api.example.test');
    const when = Date.now();
    stubFetch(() =>
      json({
        rows: [remoteRow(1, 'ACE', 9000, when), remoteRow(2, 'ME', 500, when)],
        total: 2,
        me: { rank: 2, name: 'ME', score: 500, mode: 'infinite', when },
      }),
    );
    click('btn-board');
    expect(game!.debugState().screen).toBe('leaderboard');
    await flush();
    expect(byId('board-loading').hidden).toBe(true);
    expect(byId('board-error').hidden).toBe(true);
    expect(byId('board-empty').hidden).toBe(true);
    expect(byId('board-offline').hidden).toBe(true);
    expect(boardNames()).toEqual(['ACE', 'ME']);
    const own = document.querySelector<HTMLElement>('#board-list .board-row.is-me');
    expect(own?.querySelector('.board-row__name-text')?.textContent).toBe('ME');
  });

  it('state loading / slow response: waits 300 ms, shows the 8 s slow line, then renders the answer', async () => {
    const g = freshMenu();
    g.debugSetUsername('ME');
    g.debugSetApiBase('https://api.example.test');
    let resolveFetch!: (response: Response) => void;
    stubFetch(() => new Promise<Response>((resolve) => { resolveFetch = resolve; }));
    click('btn-board');
    expect(byId('board-list').hidden).toBe(true);
    expect(byId('board-loading').hidden).toBe(true);
    vi.advanceTimersByTime(299);
    expect(byId('board-loading').hidden).toBe(true);
    vi.advanceTimersByTime(1);
    expect(byId('board-loading').hidden).toBe(false);
    expect(byId('board-loading-line').hidden).toBe(false);
    expect(byId('board-slow-line').hidden).toBe(true);
    vi.advanceTimersByTime(7700);
    expect(byId('board-slow-line').hidden).toBe(false);
    expect(byId('btn-board-slow-retry').hidden).toBe(false);
    expect(byId('board-loading-line').hidden).toBe(true);
    resolveFetch(
      json({
        rows: [remoteRow(1, 'ME', 500, Date.now())],
        total: 1,
        me: { rank: 1, name: 'ME', score: 500, mode: 'infinite', when: Date.now() },
      }),
    );
    await flush();
    expect(byId('board-loading').hidden).toBe(true);
    expect(byId('board-slow-line').hidden).toBe(true);
    expect(boardNames()).toEqual(['ME']);
  });

  it('state empty: an empty response uses the existing empty-state line', async () => {
    freshMenu().debugSetApiBase('https://api.example.test');
    stubFetch(() => json({ rows: [], total: 0 }));
    click('btn-board');
    await flush();
    expect(byId('board-list').children).toHaveLength(0);
    expect(byId('board-empty').hidden).toBe(false);
    expect(byId('board-empty').textContent).toBe(STRINGS.en['board.empty.week']);
    expect(STRINGS.en['board.empty.week']).toBe('No scores yet this week. Be the first on the board.');
    expect(byId('board-error').hidden).toBe(true);
  });

  it('state offline: the browser offline state skips fetch and shows local rows with the existing offline note', async () => {
    const g = freshMenu();
    g.debugSetUsername('ME');
    window.localStorage.setItem(
      'neonDodge.leaderboard',
      JSON.stringify([{ id: 'l1', username: 'ME', score: 700, level: 2, createdAt: Date.now() }]),
    );
    setOnline(false);
    const fetchMock = stubFetch(() => json({ rows: [], total: 0 }));
    click('btn-board');
    await flush();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(byId('board-error').hidden).toBe(true);
    expect(byId('board-offline').hidden).toBe(false);
    expect(byId('board-offline-note').hidden).toBe(false);
    expect(byId('board-offline-note').textContent).toContain('Leaderboard needs a connection.');
    expect(boardNames()).toEqual(['ME']);
    expect(g.debugState().screen).toBe('leaderboard');
  });

  it('state offline fetch throw: a thrown fetch shows the existing error card and local best', async () => {
    const g = freshMenu();
    g.debugMergeSave({ best: 1234 });
    g.debugSetApiBase('https://api.example.test');
    const fetchMock = stubFetch(() => {
      throw new Error('network down');
    });
    click('btn-board');
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(byId('board-error').hidden).toBe(false);
    expect(byId('board-list').hidden).toBe(true);
    expect(byId('board-empty').hidden).toBe(true);
    expect(byId('board-error').textContent).toContain("Can't load the board.");
    expect(byId('board-error').textContent).toContain('无法加载排行榜。');
    expect(byId('board-error').textContent).toContain('Check your connection and try again.');
    expect(byId('board-error').textContent).toContain('请检查网络后重试。');
    expect(byId('btn-board-retry').textContent).toContain('Retry');
    expect(byId('board-best-score').textContent).toBe('1,234');
    vi.advanceTimersByTime(30000);
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('state server error: a 500 shows the existing error card and Retry sends one new request', async () => {
    freshMenu().debugSetApiBase('https://api.example.test');
    const fetchMock = stubFetch(() => json({ ok: false }, 500));
    click('btn-board');
    await flush();
    expect(byId('board-error').hidden).toBe(false);
    expect(byId('board-list').hidden).toBe(true);
    expect(byId('board-error').textContent).toContain("Can't load the board.");
    expect(byId('board-error').textContent).toContain('Check your connection and try again.');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    click('btn-board-retry');
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(byId('board-error').hidden).toBe(false);
    vi.advanceTimersByTime(30000);
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('state rate limited: a 429 GET shows the existing error card once, then Retry recovers', async () => {
    const g = freshMenu();
    g.debugSetUsername('ME');
    g.debugSetApiBase('https://api.example.test');
    let limited = true;
    const when = Date.now();
    const fetchMock = stubFetch(() =>
      limited
        ? json({ ok: false, error: 'rate_limited' }, 429)
        : json({
            rows: [remoteRow(1, 'ME', 500, when)],
            total: 1,
            me: { rank: 1, name: 'ME', score: 500, mode: 'infinite', when },
          }),
    );
    click('btn-board');
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(byId('board-error').hidden).toBe(false);
    expect(byId('board-error').textContent).toContain("Can't load the board.");
    expect(byId('btn-board-retry').hidden).toBe(false);
    vi.advanceTimersByTime(30000);
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    limited = false;
    click('btn-board-retry');
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(byId('board-error').hidden).toBe(true);
    expect(boardNames()).toEqual(['ME']);
  });

  it('state bad shape: a malformed response uses the existing error card, never a new line', async () => {
    const g = freshMenu();
    g.debugMergeSave({ best: 500 });
    g.debugSetApiBase('https://api.example.test');
    stubFetch(() => json({ rows: 'nope', total: 1 }));
    click('btn-board');
    await flush();
    expect(byId('board-error').hidden).toBe(false);
    expect(byId('board-list').hidden).toBe(true);
    expect(byId('board-empty').hidden).toBe(true);
    expect(byId('board-error').textContent).toContain("Can't load the board.");
    expect(byId('board-error').textContent).toContain('Check your connection and try again.');
    expect(byId('board-empty').textContent).toContain('No scores yet');
  });

  it('state hidden name: a hidden name never appears in any list and shows the existing hidden line', async () => {
    const g = freshMenu();
    g.debugSetUsername('BADNAME');
    g.debugSetApiBase('https://api.example.test');
    const when = Date.now();
    const fetchMock = stubFetch(() =>
      json({
        rows: [remoteRow(1, 'BADNAME', 9000, when), remoteRow(2, 'GOOD', 100, when)],
        total: 2,
        me: { rank: 1, name: 'BADNAME', score: 9000, mode: 'infinite', when },
        hidden: true,
      }),
    );
    click('btn-board');
    await flush();
    for (const tab of ['board-tab-week', 'board-tab-today', 'board-tab-all', 'board-tab-steady']) {
      if (tab !== 'board-tab-week') {
        click(tab);
        await flush();
      }
      expect(boardNames(), tab).toEqual(['GOOD']);
      expect(boardNames(), tab).not.toContain('BADNAME');
      expect(document.querySelector('#board-list .board-row.is-me')).toBeNull();
      expect(byId('board-hidden').hidden).toBe(false);
      expect(byId('board-hidden').textContent).toContain('Your name is hidden from the leaderboard.');
      expect(byId('board-hidden').querySelector('a')?.textContent).toBeTruthy();
    }
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(g.debugState().screen).toBe('leaderboard');
  });

  it('state blocked name: a blocked name never appears in any list while the own row still shows', async () => {
    const g = freshMenu();
    g.debugSetUsername('ME');
    g.debugSetApiBase('https://api.example.test');
    blockName('BADNAME');
    window.localStorage.setItem(BLOCKED_NAMES_KEY, JSON.stringify(['badname', 'me']));
    const when = Date.now();
    stubFetch(() =>
      json({
        rows: [remoteRow(1, 'BADNAME', 9000, when), remoteRow(2, 'GOOD', 800, when)],
        total: 2,
        me: { rank: 25, name: 'ME', score: 500, mode: 'infinite', when },
      }),
    );
    click('btn-board');
    await flush();
    for (const tab of ['board-tab-week', 'board-tab-today', 'board-tab-all', 'board-tab-steady']) {
      if (tab !== 'board-tab-week') {
        click(tab);
        await flush();
      }
      expect(boardNames(), tab).toEqual(['GOOD', 'ME']);
      expect(boardNames(), tab).not.toContain('BADNAME');
      const own = document.querySelector<HTMLElement>('#board-list .board-row.is-me');
      expect(own?.querySelector('.board-row__name-text')?.textContent, tab).toBe('ME');
      expect(own?.classList.contains('board-row--me-extra'), tab).toBe(true);
      expect(byId('board-empty').hidden, tab).toBe(true);
    }
  });

  it('failed refresh: keeps the last good list on screen and never leaves a blank list', async () => {
    const g = freshMenu();
    g.debugSetUsername('ME');
    g.debugSetApiBase('https://api.example.test');
    let fail = false;
    const when = Date.now();
    stubFetch(() =>
      fail
        ? json({ ok: false }, 500)
        : json({
            rows: [remoteRow(1, 'ME', 500, when), remoteRow(2, 'ACE', 400, when)],
            total: 2,
            me: { rank: 1, name: 'ME', score: 500, mode: 'infinite', when },
          }),
    );
    click('btn-board');
    await flush();
    expect(boardNames()).toEqual(['ME', 'ACE']);
    expect(byId('board-list').hidden).toBe(false);

    fail = true;
    click('board-tab-all');
    await flush();
    expect(boardNames()).toEqual(['ME', 'ACE']);
    expect(byId('board-list').hidden).toBe(false);
    expect(byId('board-error').hidden).toBe(true);
    expect(byId('board-empty').hidden).toBe(true);
    expect(byId('board-tab-week').classList.contains('is-active')).toBe(true);

    click('board-tab-week');
    await flush();
    expect(boardNames()).toEqual(['ME', 'ACE']);
    expect(byId('board-list').hidden).toBe(false);
    expect(byId('board-error').hidden).toBe(true);
  });
});
