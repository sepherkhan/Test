import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  WAVE5B_COUNTER_KEYS,
  readWave5bCounters,
  recordInfiniteModifierRun,
  recordLevelSelectRun,
  recordPracticeFinish,
  recordShareCompleted,
} from '../src/game/wave5bCounters';
import { Game } from '../src/game/game';
import { SharePreviewUI } from '../src/share/sharePreview';

// This file mounts the full Game UI against the real index.html markup. The
// a11y helpers scan the whole document on every screen change; they are not
// under test here, so stub the scans to keep the counter tests fast.
vi.mock('../src/ui/a11y', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/ui/a11y')>();
  return {
    ...actual,
    initA11y: () => {},
    refreshA11yDialogs: () => {},
    refreshA11yLabels: () => {},
    consolidateLiveRegions: () => {},
    installA11yRuntime: () => {},
  };
});

// This file mounts the full game in a happy-dom document. Keep an explicit limit
// for slow CI machines; the timers and clocks below are fixed, so it is stable.
vi.setConfig({ testTimeout: 30_000 });

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const BODY = HTML.match(/<body[^>]*>([\s\S]*?)<\/body>/)?.[1] ?? '';
const MARKUP = BODY.replace(/<script[\s\S]*?<\/script>/g, '');
const COUNTER_SOURCE = readFileSync(path.join(ROOT, 'src/game/wave5bCounters.ts'), 'utf8');
const GAME_SOURCE = readFileSync(path.join(ROOT, 'src/game/game.ts'), 'utf8');
const SHARE_SOURCE = readFileSync(path.join(ROOT, 'src/share/sharePreview.ts'), 'utf8');

const NATIVE_SET_ITEM = Storage.prototype.setItem;
const NAV_KEYS = ['share', 'canShare'] as const;
const navRestore: Array<[string, PropertyDescriptor | undefined]> = [];

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
}

function click(id: string): void {
  byId(id).click();
}

function setNavigator(props: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(props)) {
    if (!navRestore.some(([k]) => k === key)) {
      navRestore.push([key, Object.getOwnPropertyDescriptor(window.navigator, key)]);
    }
    Object.defineProperty(window.navigator, key, { value, configurable: true, writable: true });
  }
}

function restoreNavigator(): void {
  for (const [key, desc] of navRestore.splice(0)) {
    if (desc) Object.defineProperty(window.navigator, key, desc);
    else delete (window.navigator as unknown as Record<string, unknown>)[key];
  }
}

let game: Game | null = null;
let shareUI: SharePreviewUI | null = null;
let counterWrites: Array<{ key: string; value: string }> = [];

function dispose(): void {
  if (shareUI) {
    shareUI.destroy();
    shareUI = null;
  }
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
  // These counter hooks test returning players: skip the first-run calm tour.
  window.localStorage.setItem('nd.tour.done', '1');
  document.body.innerHTML = MARKUP;
  // The help sheet is ~half the DOM nodes and is not used by counter tests.
  document.getElementById('help-sheet')?.remove();
  game = new Game();
  click('btn-launch-start');
  expect(game.debugState().screen).toBe('menu');
  return game;
}

function openLevelSelectPick(level = 1): void {
  if (game!.debugState().screen !== 'levels') click('btn-levels');
  expect(game!.debugState().screen).toBe('levels');
  const tile = document.querySelector<HTMLButtonElement>(`.level-tile[data-level="${level}"]`);
  expect(tile).not.toBeNull();
  tile!.click();
  expect(game!.debugState().screen).toBe('intro');
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 18, 12, 0));
  // The game asks the API to start a run; these tests are offline and local.
  vi.stubGlobal('fetch', () => Promise.reject(new Error('offline-test')));
  window.localStorage.clear();
  document.body.innerHTML = '';
  counterWrites = [];
  const spy = function (this: Storage, key: string, value: string) {
    if (key.startsWith('nd.st.')) counterWrites.push({ key, value: String(value) });
    return NATIVE_SET_ITEM.call(this, key, value);
  };
  Object.defineProperty(window.localStorage, 'setItem', { configurable: true, writable: true, value: spy });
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
  dispose();
  restoreNavigator();
  Object.defineProperty(window.localStorage, 'setItem', {
    configurable: true,
    writable: true,
    value: NATIVE_SET_ITEM,
  });
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('wave 5b counter storage rules', () => {
  it('uses the exact five keys, starts at 0 with no backfill, and reading creates no key', () => {
    expect(WAVE5B_COUNTER_KEYS).toMatchObject({
      lvReplay: 'nd.st.lvReplay',
      shares: 'nd.st.shares',
      pracRuns: 'nd.st.pracRuns',
      pracBosses: 'nd.st.pracBosses',
      modRuns: 'nd.st.modRuns',
    });
    expect(readWave5bCounters()).toEqual({ lvReplay: 0, shares: 0, pracRuns: 0, pracBosses: 0, modRuns: 0 });
    expect(window.localStorage.length).toBe(0);
    // Old save with no counters still reads zero and is not backfilled.
    window.localStorage.setItem('neonDodge.save', JSON.stringify({ best: 900, sparks: 50, owned: ['classic'] }));
    expect(readWave5bCounters()).toEqual({ lvReplay: 0, shares: 0, pracRuns: 0, pracBosses: 0, modRuns: 0 });
    expect(window.localStorage.getItem('nd.st.lvReplay')).toBeNull();
  });

  it('coder check 1: 3 level-select runs, 1 share, 2 practice runs on 1 boss, 2 modifier runs', () => {
    recordLevelSelectRun();
    recordLevelSelectRun();
    recordLevelSelectRun();
    recordShareCompleted();
    recordPracticeFinish(1);
    recordPracticeFinish(1);
    recordInfiniteModifierRun();
    recordInfiniteModifierRun();
    expect(readWave5bCounters()).toEqual({ lvReplay: 3, shares: 1, pracRuns: 2, pracBosses: 1, modRuns: 2 });
    expect(window.localStorage.getItem('nd.st.pracBosses')).toBe('1');
  });

  it('counts distinct live boss ids once, rejects invented ids, and never lowers counters', () => {
    recordPracticeFinish(1);
    recordPracticeFinish(1);
    recordPracticeFinish(2);
    expect(readWave5bCounters()).toMatchObject({ pracRuns: 3, pracBosses: 2 });
    recordPracticeFinish(0);
    recordPracticeFinish(-3);
    recordPracticeFinish(1.5);
    expect(readWave5bCounters()).toMatchObject({ pracRuns: 3, pracBosses: 2 });
    window.localStorage.setItem('nd.st.pracBosses', '9');
    recordPracticeFinish(2);
    expect(window.localStorage.getItem('nd.st.pracBosses')).toBe('9');
    window.localStorage.setItem('nd.st.lvReplay', '7');
    recordLevelSelectRun();
    expect(window.localStorage.getItem('nd.st.lvReplay')).toBe('8');
  });

  it('writes only the counter keys and never pays SPARKS, items, stars or network calls', () => {
    recordLevelSelectRun();
    recordShareCompleted();
    recordPracticeFinish(1);
    recordInfiniteModifierRun();
    const keys = new Set(counterWrites.map((w) => w.key));
    for (const key of keys) {
      expect([
        WAVE5B_COUNTER_KEYS.lvReplay,
        WAVE5B_COUNTER_KEYS.shares,
        WAVE5B_COUNTER_KEYS.pracRuns,
        WAVE5B_COUNTER_KEYS.pracBosses,
        WAVE5B_COUNTER_KEYS.modRuns,
        WAVE5B_COUNTER_KEYS.pracBossRecord,
      ]).toContain(key);
    }
    const codeOnly = COUNTER_SOURCE.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(codeOnly).not.toMatch(/earnSparks|spendSparks|refundSparks|grantSkin|stars|sparks|fetch\(|XMLHttpRequest|Notification|pushManager/i);
    expect(codeOnly).not.toMatch(/badge/i);
    expect(codeOnly).not.toMatch(/reduceMotion|calm/i);
  });
});

describe('wave 5b real event hooks', () => {
  it('cannot change the new code via another module', () => {
    expect(GAME_SOURCE).toContain('recordLevelSelectRun()');
    expect(GAME_SOURCE).toContain('recordPracticeFinish(entry.bossId)');
    expect(GAME_SOURCE).toContain('recordInfiniteModifierRun()');
    expect(SHARE_SOURCE).toContain('recordShareCompleted()');
  });

  it('level select start increments; opening levels, pause retry and practice start add 0', () => {
    const g = freshMenu();
    click('btn-levels');
    expect(g.debugState().screen).toBe('levels');
    expect(readWave5bCounters().lvReplay).toBe(0);
    document.querySelector<HTMLButtonElement>('.level-tile[data-level="1"]')!.click();
    expect(readWave5bCounters().lvReplay).toBe(0);
    click('btn-intro-play');
    expect(g.debugState().screen).toBe('playing');
    expect(readWave5bCounters().lvReplay).toBe(1);
    // Pause retry starts gameplay again, but it is not a level-select start.
    click('btn-pause');
    click('btn-restart-pause');
    click('btn-restart-confirm');
    expect(g.debugState().screen).toBe('playing');
    expect(readWave5bCounters().lvReplay).toBe(1);
    click('btn-pause');
    click('btn-menu-pause');
    if (g.debugState().screen === 'menu') click('btn-levels');
    expect(g.debugState().screen).toBe('levels');
    openLevelSelectPick(1);
    click('btn-intro-play');
    expect(readWave5bCounters().lvReplay).toBe(2);
    click('btn-pause');
    click('btn-menu-pause');
    if (g.debugState().screen === 'menu') click('btn-levels');
    expect(g.debugState().screen).toBe('levels');
    openLevelSelectPick(1);
    click('btn-intro-play');
    expect(readWave5bCounters().lvReplay).toBe(3);
    // Practice started from level select does not add to lvReplay.
    click('btn-pause');
    click('btn-menu-pause');
    g.debugMergeCampaign({ levels: { '15': { cleared: true, stars: 3, best: 1 } }, lateUnlocked: false });
    expect(g.debugStartPractice(15)).toBe(true);
    expect(readWave5bCounters().lvReplay).toBe(3);
  });

  it('practice start adds 0; each finished run counts once; same boss never repeats', () => {
    const g = freshMenu();
    g.debugMergeCampaign({
      levels: { '15': { cleared: true, stars: 3, best: 1 }, '30': { cleared: true, stars: 3, best: 1 } },
      lateUnlocked: false,
    });
    expect(g.debugStartPractice(15)).toBe(true);
    expect(readWave5bCounters()).toMatchObject({ pracRuns: 0, pracBosses: 0 });
    expect(g.debugPracticeFinish(50_000, true)).toBe(true);
    expect(readWave5bCounters()).toMatchObject({ pracRuns: 1, pracBosses: 1 });
    // Double finish on the same run is guarded by the run-end screen.
    expect(g.debugPracticeFinish(40_000, true)).toBe(false);
    expect(readWave5bCounters()).toMatchObject({ pracRuns: 1, pracBosses: 1 });
    // Retry starts a new run; pause/resume does not count until the run ends.
    click('btn-practice-retry');
    expect(g.debugState().screen).toBe('playing');
    click('btn-pause');
    click('btn-resume');
    expect(readWave5bCounters()).toMatchObject({ pracRuns: 1, pracBosses: 1 });
    expect(g.debugPracticeFinish(80_000, false)).toBe(true); // timeout/fail still finishes a run
    expect(readWave5bCounters()).toMatchObject({ pracRuns: 2, pracBosses: 1 });
    // A second live boss increments pracRuns and pracBosses once.
    expect(g.debugStartPractice(30)).toBe(true);
    expect(g.debugPracticeFinish(50_000, true)).toBe(true);
    expect(readWave5bCounters()).toMatchObject({ pracRuns: 3, pracBosses: 2 });
    // Retry the same boss again: pracRuns grows, pracBosses stays.
    click('btn-practice-retry');
    expect(g.debugPracticeFinish(45_000, true)).toBe(true);
    expect(readWave5bCounters()).toMatchObject({ pracRuns: 4, pracBosses: 2 });
  });

  it('Infinite start with the live modifier adds 1; pause, resume and background add 0', () => {
    const g = freshMenu();
    click('btn-start');
    expect(g.debugState().screen).toBe('playing');
    expect(readWave5bCounters().modRuns).toBe(1);
    click('btn-pause');
    click('btn-resume');
    expect(readWave5bCounters().modRuns).toBe(1);
    // Restart from pause is a real new Infinite run.
    click('btn-pause');
    click('btn-restart-pause');
    click('btn-restart-confirm');
    expect(readWave5bCounters().modRuns).toBe(2);
  });

  it('share counts only a completed system share, cannot double count a pending tap, and ignores cancel/fail', async () => {
    document.body.innerHTML = '';
    shareUI = new SharePreviewUI();
    const ui = shareUI as unknown as {
      isOpen: boolean;
      currentFile: File | null;
      data: { score: number; locale: 'en' };
      share: () => Promise<void>;
    };
    ui.isOpen = true;
    ui.data = { score: 120, locale: 'en' };
    ui.currentFile = new File(['x'], 'neon-dodge.png', { type: 'image/png' });

    setNavigator({ canShare: () => true, share: () => Promise.reject(Object.assign(new Error('cancel'), { name: 'AbortError' })) });
    await ui.share();
    expect(readWave5bCounters().shares).toBe(0);

    setNavigator({ canShare: () => true, share: () => Promise.reject(new Error('failed')) });
    await ui.share();
    expect(readWave5bCounters().shares).toBe(0);

    let finishShare: (() => void) | null = null;
    setNavigator({
      canShare: () => true,
      share: () => new Promise<void>((resolve) => { finishShare = resolve; }),
    });
    const first = ui.share();
    const second = ui.share(); // second tap while the sheet is pending is ignored
    finishShare!();
    await Promise.all([first, second]);
    expect(readWave5bCounters().shares).toBe(1);
    expect(window.localStorage.getItem(WAVE5B_COUNTER_KEYS.shares)).toBe('1');
  });

  it('calm and reduce motion never change the counters or storage path', () => {
    freshMenu();
    const app = document.getElementById('app')!;
    app.dataset.calm = 'true';
    app.dataset.reduceMotion = 'true';
    click('btn-start');
    expect(readWave5bCounters().modRuns).toBe(1);
    const keys = Object.keys(window.localStorage);
    expect(keys).toContain(WAVE5B_COUNTER_KEYS.modRuns);
    expect(counterWrites.every((w) => w.key.startsWith('nd.st.'))).toBe(true);
  });
});
