import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Game } from '../src/game/game';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const STYLE = readFileSync(path.join(ROOT, 'src/style.css'), 'utf8');
const FIRST_RUN_STYLE = readFileSync(path.join(ROOT, 'src/firstRun.css'), 'utf8');
const BODY = HTML.match(/<body[^>]*>([\s\S]*?)<\/body>/)?.[1] ?? '';
const MARKUP = BODY.replace(/<script[\s\S]*?<\/script>/g, '');
const DAY = '2026-12-19';

let game: Game | null = null;
let frameClock = 0;

interface Posted {
  name: string;
  score: number;
  mode: string;
  durationMs: number;
}

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
}

function click(id: string): void {
  byId(id).click();
}

function disposeGame(): void {
  if (game) {
    try {
      game.destroy();
    } catch {
      /* ignore */
    }
    game = null;
  }
  document.body.innerHTML = '';
}

function freshMenu(): Game {
  window.localStorage.clear();
  document.body.innerHTML = MARKUP;
  game = new Game();
  if (game.debugState().screen === 'launch') click('btn-launch-start');
  expect(game.debugState().screen).toBe('menu');
  return game;
}

function stepFrames(g: Game, count: number, dtMs = 16): void {
  const frame = (g as unknown as { frame: (now: number) => void }).frame.bind(g);
  for (let i = 0; i < count; i++) {
    frameClock = Math.max(frameClock + dtMs, performance.now() + dtMs);
    frame(frameClock);
  }
}

function waitForScreen(g: Game, expected: string, max = 240): void {
  for (let i = 0; i < max && g.debugState().screen !== expected; i++) stepFrames(g, 1, 16);
  expect(g.debugState().screen).toBe(expected);
}

async function flush(): Promise<void> {
  for (let i = 0; i < 24; i++) await Promise.resolve();
}

function makeFetch(posts: Posted[], boardName: () => string) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const method = (init?.method ?? 'GET').toUpperCase();
    if (url.includes('/api/runs/start') && method === 'POST') {
      return new Response(JSON.stringify({ ok: true, runId: 'run_test', id: 'run_test', seed: 11, simVersion: 1 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (url.includes('/api/scores') && method === 'POST') {
      const body = JSON.parse(String(init?.body ?? '{}')) as Posted;
      posts.push(body);
      const rows = [
        { rank: 1, name: 'Adong', score: 5231, mode: 'infinite', when: 1_700_000_000_000 },
        { rank: 2, name: body.name, score: body.score, mode: body.mode, when: 1_700_000_001_000 },
      ];
      return new Response(JSON.stringify({ ok: true, rank: 2, best: body.score, rows, total: rows.length }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (url.includes('/api/scores') && method === 'GET') {
      const name = boardName();
      const rows = [
        { rank: 1, name: 'Adong', score: 5231, mode: 'infinite', when: 1_700_000_000_000 },
        ...(posts.length > 0
          ? [{ rank: 2, name: posts[0].name, score: posts[0].score, mode: posts[0].mode, when: 1_700_000_001_000 }]
          : []),
      ];
      const me = name && posts.length > 0 ? { rank: 2, name: posts[0].name, score: posts[0].score, mode: posts[0].mode, when: 1_700_000_001_000 } : null;
      return new Response(JSON.stringify({ ok: true, rows, total: rows.length, me }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ ok: false, error: 'not_found' }), {
      status: 404,
      headers: { 'content-type': 'application/json' },
    });
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  document.body.innerHTML = MARKUP;
  frameClock = 0;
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
  disposeGame();
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Game Over name prompt', () => {
  it('keeps #over-extra visible on the run-end card without changing the hide rule', () => {
    expect(STYLE).toContain('.card.has-run-end > :not(.run-end):not(.card__actions) {\n  display: none !important;\n}');
    expect(STYLE).toMatch(/#screen-over \.card--over\.has-run-end > #over-extra\s*\{\s*display:\s*flex !important;/);
    const overCard = HTML.slice(HTML.indexOf('id="over-card"'), HTML.indexOf('</section>', HTML.indexOf('id="over-card"')));
    expect(overCard.indexOf('id="run-end-over"')).toBeLessThan(overCard.indexOf('id="over-extra"'));
    expect(overCard.indexOf('id="over-extra"')).toBeLessThan(overCard.indexOf('class="card__actions"'));
  });

  it('shows the name field visible on Game Over, posts the score and renders the own row', async () => {
    const posts: Posted[] = [];
    let currentName = '';
    vi.stubGlobal('fetch', makeFetch(posts, () => currentName));
    const g = freshMenu();
    g.debugSetToday(DAY);
    click('btn-start');
    expect(g.debugState().screen).toBe('playing');
    await flush();
    stepFrames(g, 12);
    g.debugKill(300);
    waitForScreen(g, 'gameover');
    await flush();

    const style = document.createElement('style');
    style.textContent = STYLE + '\n' + FIRST_RUN_STYLE;
    document.head.appendChild(style);

    const extra = byId('over-extra');
    const form = byId<HTMLFormElement>('over-name');
    const input = byId<HTMLInputElement>('over-name-input');
    const card = byId('over-card');
    expect(card.classList.contains('has-run-end')).toBe(true);
    expect(form.hidden).toBe(false);
    expect(input.hidden).toBe(false);
    expect(getComputedStyle(extra).display).not.toBe('none');
    expect(getComputedStyle(form).display).not.toBe('none');
    expect(getComputedStyle(input).display).not.toBe('none');
    expect(posts).toHaveLength(0);

    currentName = 'ProofName';
    input.value = 'ProofName';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await flush();
    await flush();

    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ name: 'ProofName', score: 300, mode: 'infinite' });
    expect(form.hidden).toBe(true);
    expect(byId('over-rank').hidden).toBe(false);
    expect(byId('over-rank').textContent).toContain('RANK 2');
    expect(getComputedStyle(extra).display).not.toBe('none');

    vi.advanceTimersByTime(300);
    click('btn-over-close');
    expect(g.debugState().screen).toBe('menu');
    click('btn-board');
    expect(g.debugState().screen).toBe('leaderboard');
    await flush();
    await flush();

    const own = document.querySelector<HTMLElement>('#board-list .board-row.is-me');
    expect(own).not.toBeNull();
    expect(own?.querySelector('.board-row__name-text')?.textContent).toBe('ProofName');
    expect(own?.querySelector('.board-row__score')?.textContent).toBe('300');
  });
});
