import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Game } from '../src/game/game';
import { SaveStore } from '../src/game/save';
import { STORAGE_KEYS } from '../src/game/config';
import {
  UPDATE_SHOWN_KEY,
  getUpdateNotice,
  resetUpdateNoticeForTests,
} from '../src/pwa/updatePrompt';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const BODY = HTML.match(/<body[^>]*>([\s\S]*?)<\/body>/)?.[1] ?? '';
const MARKUP = BODY.replace(/<script[\s\S]*?<\/script>/g, '');
const DAY = '2026-12-20';

let game: Game | null = null;
let frameClock = 0;

interface Posted {
  name: string;
  score: number;
  mode: string;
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

function bootMenu(): Game {
  resetUpdateNoticeForTests();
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

async function flush(rounds = 30): Promise<void> {
  for (let i = 0; i < rounds; i++) await Promise.resolve();
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function saveSnapshot() {
  return {
    save: window.localStorage.getItem(STORAGE_KEYS.save),
    saveBackup: window.localStorage.getItem(STORAGE_KEYS.saveBackup),
    campaign: window.localStorage.getItem(STORAGE_KEYS.campaign),
    campaignBackup: window.localStorage.getItem(STORAGE_KEYS.campaignBackup),
    unreadable: window.localStorage.getItem(STORAGE_KEYS.saveUnreadable),
    lastSubmit: window.localStorage.getItem(STORAGE_KEYS.lastSubmit),
  };
}

function fakeWorker() {
  return { state: 'installed', postMessage: vi.fn() };
}

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  window.localStorage.setItem('nd.tour.done', '1');
  document.body.innerHTML = MARKUP;
  frameClock = 0;
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} });
  vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ ok: false, error: 'offline' }, 503)));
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
  resetUpdateNoticeForTests();
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('PWA update safety', () => {
  it('holds the update prompt in a run and while SAVE or SKIP is pending, then shows it on a safe result', () => {
    const g = bootMenu();
    const notice = getUpdateNotice();
    const line = byId<HTMLButtonElement>('sw-update');
    const worker = fakeWorker();

    click('btn-start');
    expect(g.debugState().screen).toBe('playing');
    expect(notice.announce(worker, 'build-next')).toBe(false);
    expect(line.hidden).toBe(true);
    expect(window.localStorage.getItem(UPDATE_SHOWN_KEY)).toBeNull();

    stepFrames(g, 12);
    g.debugKill(300);
    waitForScreen(g, 'gameover');
    expect(byId('over-name').hidden).toBe(false);
    expect(line.hidden).toBe(true);
    expect(window.localStorage.getItem(UPDATE_SHOWN_KEY)).toBeNull();

    vi.advanceTimersByTime(300);
    click('over-name-skip');
    expect(byId('over-name').hidden).toBe(true);
    expect(line.hidden).toBe(false);
    expect(window.localStorage.getItem(UPDATE_SHOWN_KEY)).toBe('build-next');
  });

  it('holds the update prompt during an in-flight score post; a reload while posting keeps the full save and backup', async () => {
    const posts: Posted[] = [];
    let scorePostStarted = false;
    let releasePost!: () => void;
    const postGate = new Promise<void>((resolve) => {
      releasePost = resolve;
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        const method = (init?.method ?? 'GET').toUpperCase();
        if (url.includes('/api/runs/start') && method === 'POST') {
          return jsonResponse({ ok: true, runId: 'run_test', id: 'run_test', seed: 7, simVersion: 1 });
        }
        if (url.includes('/api/scores') && method === 'POST') {
          const body = JSON.parse(String(init?.body ?? '{}')) as Posted;
          posts.push(body);
          scorePostStarted = true;
          await postGate;
          return jsonResponse({
            ok: true,
            rank: 1,
            best: body.score,
            rows: [{ rank: 1, name: body.name, score: body.score, mode: body.mode, when: 1 }],
            total: 1,
          });
        }
        if (url.includes('/api/scores') && method === 'GET') {
          return jsonResponse({
            ok: true,
            rows: posts.map((post, index) => ({
              rank: index + 1,
              name: post.name,
              score: post.score,
              mode: post.mode,
              when: 1,
            })),
            total: posts.length,
            me: null,
          });
        }
        return jsonResponse({ ok: false, error: 'not_found' }, 404);
      }),
    );

    const g = bootMenu();
    const notice = getUpdateNotice();
    const line = byId<HTMLButtonElement>('sw-update');
    const worker = fakeWorker();
    g.debugSetToday(DAY);
    g.debugSetUsername('TESTER');

    click('btn-start');
    expect(g.debugState().screen).toBe('playing');
    expect(notice.announce(worker, 'build-next')).toBe(false);
    expect(line.hidden).toBe(true);

    stepFrames(g, 12);
    g.debugKill(4321);
    waitForScreen(g, 'gameover');
    await flush();
    expect(byId('over-name').hidden).toBe(true);
    expect(scorePostStarted).toBe(true);
    expect(posts[0]).toMatchObject({ name: 'TESTER', score: 4321, mode: 'infinite' });

    // The result screen is not a safe point while the score POST is still open.
    expect(line.hidden).toBe(true);
    expect(window.localStorage.getItem(UPDATE_SHOWN_KEY)).toBeNull();

    // Death committed the whole run: main and last-good backup hold the same full score.
    const mainRaw = window.localStorage.getItem(STORAGE_KEYS.save);
    const backupRaw = window.localStorage.getItem(STORAGE_KEYS.saveBackup);
    expect(mainRaw).not.toBeNull();
    expect(JSON.parse(mainRaw ?? '{}').best).toBe(4321);
    expect(backupRaw).toBe(mainRaw);
    expect(window.localStorage.getItem(STORAGE_KEYS.saveUnreadable)).toBeNull();

    // A forced reload while posting reads the complete committed save, never a half score.
    const reloaded = new SaveStore();
    expect(reloaded.recovered).toBe(false);
    expect(reloaded.storageIssue).toBe('none');
    expect(reloaded.current.best).toBe(4321);
    expect(window.localStorage.getItem(STORAGE_KEYS.saveBackup)).toBe(mainRaw);

    // Returning Home while the post is open still keeps the update prompt held.
    vi.advanceTimersByTime(300);
    click('btn-over-close');
    expect(g.debugState().screen).toBe('menu');
    expect(line.hidden).toBe(true);

    releasePost();
    await flush(60);
    expect(line.hidden).toBe(false);
    expect(window.localStorage.getItem(UPDATE_SHOWN_KEY)).toBe('build-next');
  });

  it('a reload during a live run leaves the save, campaign and last-good backups unchanged', () => {
    const g = bootMenu();
    g.debugSetToday(DAY);
    g.debugMergeSave({ best: 5400, sparks: 800, onboarded: true });
    g.debugMergeCampaign({ levels: { '1': { cleared: true, stars: 2, best: 4000 } } });
    const seeded = saveSnapshot();
    expect(seeded.save).not.toBeNull();
    expect(seeded.saveBackup).toBe(seeded.save);
    expect(seeded.campaign).not.toBeNull();
    expect(seeded.campaignBackup).toBe(seeded.campaign);

    click('btn-start');
    expect(g.debugState().screen).toBe('playing');
    g.debugSetScore(2500);
    stepFrames(g, 20);
    expect(g.debugState().score).toBeGreaterThan(2500);
    expect(saveSnapshot()).toEqual(seeded);

    // Forced reload mid-run: the old page is dropped before the run ends or commits.
    disposeGame();
    expect(saveSnapshot()).toEqual(seeded);

    document.body.innerHTML = MARKUP;
    resetUpdateNoticeForTests();
    const reloaded = new Game();
    game = reloaded;
    const save = reloaded.debugState().save;
    expect(save.best).toBe(5400);
    expect(save.sparks).toBe(800);
    expect(save.stats.runs).toBe(0);
    expect(reloaded.debugState().campaign.levels['1']).toMatchObject({ cleared: true, stars: 2 });
    const afterReload = saveSnapshot();
    const seededSave = JSON.parse(seeded.save ?? '{}') as Record<string, unknown>;
    const reloadedSave = JSON.parse(afterReload.save ?? '{}') as Record<string, unknown>;
    expect(reloadedSave.tabSessions).toBe((seededSave.tabSessions as number) + 1);
    expect({ ...reloadedSave, tabSessions: 0, updatedAt: 0 }).toEqual({ ...seededSave, tabSessions: 0, updatedAt: 0 });
    expect(afterReload.saveBackup).toBe(afterReload.save);
    expect(afterReload.campaign).toBe(seeded.campaign);
    expect(afterReload.campaignBackup).toBe(seeded.campaignBackup);
  });

  it('a forced reload after a half-written main save restores the last-good backup', () => {
    const store = new SaveStore();
    store.mergeWrite({ best: 5400, sparks: 800, onboarded: true });
    const goodRaw = window.localStorage.getItem(STORAGE_KEYS.save) ?? '';
    const backupRaw = window.localStorage.getItem(STORAGE_KEYS.saveBackup) ?? '';
    expect(backupRaw).toBe(goodRaw);

    // Simulate a reload tearing the main slot in the middle of a save write.
    const half = JSON.stringify({ ...JSON.parse(goodRaw), best: 99999, sparks: 1 }).slice(0, 96);
    window.localStorage.setItem(STORAGE_KEYS.save, half);

    const reloaded = new SaveStore();
    expect(reloaded.recovered).toBe(true);
    expect(reloaded.storageIssue).toBe('recovered');
    expect(reloaded.current.best).toBe(5400);
    expect(reloaded.current.sparks).toBe(800);
    expect(window.localStorage.getItem(STORAGE_KEYS.saveUnreadable)).toBe(half);
    expect(window.localStorage.getItem(STORAGE_KEYS.saveBackup)).toBe(backupRaw);
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEYS.save) ?? '{}')).toMatchObject({
      best: 5400,
      sparks: 800,
    });
    expect(new SaveStore().current.best).toBe(5400);
  });

  it('campaign progress and its backup survive a reload during a live campaign run', () => {
    const g = bootMenu();
    g.debugSetToday(DAY);
    g.debugMergeCampaign({ levels: { '2': { cleared: true, stars: 3, best: 7000 } } });
    const campaignBefore = window.localStorage.getItem(STORAGE_KEYS.campaign);
    const campaignBackupBefore = window.localStorage.getItem(STORAGE_KEYS.campaignBackup);
    expect(campaignBefore).not.toBeNull();
    expect(campaignBackupBefore).toBe(campaignBefore);

    g.debugStartLevel(1);
    expect(g.debugState().screen).toBe('playing');
    stepFrames(g, 12);
    expect(window.localStorage.getItem(STORAGE_KEYS.campaign)).toBe(campaignBefore);
    expect(window.localStorage.getItem(STORAGE_KEYS.campaignBackup)).toBe(campaignBackupBefore);

    disposeGame();
    document.body.innerHTML = MARKUP;
    resetUpdateNoticeForTests();
    const reloaded = new Game();
    game = reloaded;
    expect(reloaded.debugState().campaign.levels['2']).toMatchObject({ cleared: true, stars: 3 });
    expect(window.localStorage.getItem(STORAGE_KEYS.campaign)).toBe(campaignBefore);
    expect(window.localStorage.getItem(STORAGE_KEYS.campaignBackup)).toBe(campaignBackupBefore);
  });
});
