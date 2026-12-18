import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Game } from '../src/game/game';
import { bossChainPool, bossChainRoster, CHAIN_COUNTDOWN_MS } from '../src/game/bossChain';
import { bossPracticeEntries } from '../src/game/bossPractice';
import { getLevel } from '../src/game/levels';
import { STRINGS, t } from '../src/game/strings';
import { WAVE5B_COUNTER_KEYS } from '../src/game/wave5bCounters';
import { PRACTICE_REVIEW_KEY } from '../src/game/practiceReview';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS = readFileSync(path.join(ROOT, 'src/style.css'), 'utf8');
const CHAIN_SOURCE = readFileSync(path.join(ROOT, 'src/game/bossChain.ts'), 'utf8');
const BODY = HTML.match(/<body[^>]*>([\s\S]*?)<\/body>/)?.[1] ?? '';
const MARKUP = BODY.replace(/<script[\s\S]*?<\/script>/g, '');
const CHAIN_CSS_RAW = CSS.slice(
  CSS.indexOf('BOSS CHAIN PRACTICE (feature/boss-chain-practice)'),
  CSS.indexOf('PASS L ITEM 6: PRACTICE REPLAY REVIEW'),
);
const CHAIN_CSS = CHAIN_CSS_RAW.slice(CHAIN_CSS_RAW.indexOf('*/') + 2).replace(/\/\*[\s\S]*?\*\//g, '');

const NATIVE_SET_ITEM = Storage.prototype.setItem;
let game: Game | null = null;
let frameClock = 0;
let allWrites: Array<{ key: string; value: string }> = [];
let fetchCalls = 0;
const fetchSpy = vi.fn(() => {
  fetchCalls += 1;
  throw new Error('network is not allowed in Boss Chain');
});

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
}

function click(id: string): void {
  byId(id).click();
}

function dispose(): void {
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
  click('btn-launch-start');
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

function seedCleared(g: Game, levels: number[]): void {
  g.debugMergeCampaign({
    levels: Object.fromEntries(levels.map((level) => [String(level), { cleared: true, stars: 3, best: 1 }])),
    lateUnlocked: false,
  });
}

function rawCounter(key: string): number | null {
  const raw = window.localStorage.getItem(key);
  return raw === null ? null : Number(raw);
}

function storageSnapshot(): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (let i = 0; i < window.localStorage.length; i += 1) {
    const key = window.localStorage.key(i);
    if (key) out[key] = window.localStorage.getItem(key);
  }
  return out;
}

function advanceCountdown(): void {
  vi.advanceTimersByTime(CHAIN_COUNTDOWN_MS);
}

beforeEach(() => {
  vi.useFakeTimers();
  frameClock = 0;
  fetchCalls = 0;
  frameClock = 0;
  allWrites = [];
  window.localStorage.clear();
  document.body.innerHTML = '';
  const spy = function (this: Storage, key: string, value: string) {
    allWrites.push({ key, value: String(value) });
    return NATIVE_SET_ITEM.call(this, key, value);
  };
  Object.defineProperty(window.localStorage, 'setItem', { configurable: true, writable: true, value: spy });
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal('fetch', fetchSpy);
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
        measureText: (text: string) => ({ width: text.length * 8 }),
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
  Object.defineProperty(window.localStorage, 'setItem', {
    configurable: true,
    writable: true,
    value: NATIVE_SET_ITEM,
  });
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('boss chain strings, markup and layout contract', () => {
  it('uses the audit-fixed EN and zh strings', () => {
    const en = STRINGS.en;
    const zh = STRINGS.zh;
    expect(en['chain.entry']).toBe('Boss Chain');
    expect(zh['chain.entry']).toBe('首领连战');
    expect(en['chain.count']).toBe('{n} BOSSES');
    expect(zh['chain.count']).toBe('{n} 个首领');
    expect(en['chain.empty']).toBe('CLEAR A BOSS FIRST');
    expect(zh['chain.empty']).toBe('先击败一个首领');
    expect(en['chain.intro']).toBe('CHAIN PRACTICE · NO REWARDS');
    expect(zh['chain.intro']).toBe('连战练习 · 无奖励');
    expect(en['chain.next']).toBe('NEXT: {name}');
    expect(zh['chain.next']).toBe('下一个：{name}');
    expect(en['chain.start']).toBe('START CHAIN');
    expect(zh['chain.start']).toBe('开始连战');
    expect(en['chain.result']).toBe('CHAIN {a} OF {b}');
    expect(zh['chain.result']).toBe('连战 {a}/{b}');
    expect(en['chain.failed']).toBe('FAILED AT {name}');
    expect(zh['chain.failed']).toBe('失败于 {name}');
    expect(en['chain.done']).toBe('ALL CLEARED');
    expect(zh['chain.done']).toBe('全部通过');
    expect(en['chain.noReward']).toBe('NO SPARKS · NO STARS');
    expect(zh['chain.noReward']).toBe('无火花 · 无星星');
    expect(en['chain.retry']).toBe('RETRY CHAIN');
    expect(zh['chain.retry']).toBe('重试连战');
    expect(en['chain.back']).toBe('BACK');
    expect(zh['chain.back']).toBe('返回');
  });

  it('has the layout sizes, colors, static cards and no red in the chain CSS', () => {
    expect(HTML).toContain('id="boss-chain-entry"');
    expect(HTML).toContain('id="btn-chain-start"');
    expect(HTML).toContain('id="screen-chain-countdown"');
    expect(HTML).toContain('id="screen-chain-result"');
    expect(HTML).toContain('id="btn-chain-retry"');
    expect(HTML).toContain('id="btn-chain-back"');
    expect(CHAIN_CSS).toContain('width: calc(100% - 32px);');
    expect(CHAIN_CSS).toContain('height: 72px;');
    expect(CHAIN_CSS).toContain('border-radius: 16px;');
    expect(CHAIN_CSS).toContain('font-size: 16px;');
    expect(CHAIN_CSS).toContain('font-size: 14px;');
    expect(CHAIN_CSS).toContain('width: 112px;');
    expect(CHAIN_CSS).toContain('height: 48px;');
    expect(CHAIN_CSS).toContain('max-width: 956px;');
    expect(CHAIN_CSS).toContain('height: 80px;');
    expect(CHAIN_CSS).toContain('width: 160px;');
    expect(CHAIN_CSS).toContain('#0B0F1A');
    expect(CHAIN_CSS).toContain('#F5F7FF');
    expect(CHAIN_CSS).toContain('#2EE6D6');
    expect(CHAIN_CSS).toContain('animation: none !important;');
    expect(CHAIN_CSS).toContain('transition: none !important;');
    expect(CHAIN_CSS).toContain("data-reduce-motion='true'");
    expect(CHAIN_CSS).not.toMatch(/#(?:ff[0-9a-f]{4}|f00|e[0-9a-f]{5})/i);
    expect(CHAIN_CSS).not.toMatch(/\bred\b/i);
  });

  it('pure roster and pool use the live boss roster in fixed order', () => {
    expect(bossChainRoster().map((boss) => boss.level)).toEqual([15, 30, 45, 60, 75]);
    expect(bossChainRoster().map((boss) => boss.name)).toEqual([
      'PULSE WARDEN',
      'TWIN TIDE',
      'LOCK CORE',
      'ECHO CORE',
      'BOUNCE CORE',
    ]);
    const live = bossPracticeEntries();
    bossChainRoster().forEach((boss) => {
      const entry = live.find((item) => item.level === boss.level);
      expect(entry?.name).toBe(boss.name);
      expect(entry?.capMs).toBe(boss.capMs);
    });
    expect(CHAIN_COUNTDOWN_MS).toBe(3000);
    expect(
      bossChainPool({
        levels: {
          '75': { cleared: true },
          '15': { cleared: true },
          '45': { cleared: true },
          '30': { cleared: false },
          '60': { cleared: false },
        },
      } as never).map((boss) => boss.level),
    ).toEqual([15, 45, 75]);
    const chainCode = CHAIN_SOURCE.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(chainCode).not.toMatch(/fetch\(|XMLHttpRequest|WebSocket|sendBeacon|pracBossRecord/i);
  });
});

describe('boss chain real game flow', () => {
  it('hides the entry at 0 cleared and shows the count once bosses are cleared', () => {
    const g = freshMenu();
    click('btn-levels');
    expect(g.debugState().screen).toBe('levels');
    expect(byId('boss-chain-entry').hidden).toBe(true);
    expect(byId('btn-chain-start').closest('#boss-chain-entry')?.hasAttribute('hidden')).toBe(true);
    expect(g.debugStartChain()).toBe(false);
    expect(rawCounter(WAVE5B_COUNTER_KEYS.pracRuns)).toBeNull();

    seedCleared(g, [15, 45]);
    expect(g.debugState().screen).toBe('levels');
    expect(byId('boss-chain-entry').hidden).toBe(false);
    expect(byId('chain-entry-title').textContent).toBe('Boss Chain');
    expect(byId('chain-entry-count').textContent).toBe('2 BOSSES');
    expect(byId('btn-chain-start').textContent).toBe('START CHAIN');
    expect(byId('chain-entry-intro').textContent).toBe('CHAIN PRACTICE · NO REWARDS');
    expect(t('chain.entry', 'zh')).toBe('首领连战');
    expect(t('chain.count', 'zh').replace('{n}', '2')).toBe('2 个首领');

    click('btn-chain-start');
    expect(g.debugState().screen).toBe('playing');
    expect(g.debugState().activeLevel).toBe(15);
    expect(g.debugState().chain.pool.map((boss) => boss.level)).toEqual([15, 45]);
    expect(g.debugState().chain.active).toBe(true);
  });

  it('full clear: static countdown 3,000 ms between bosses, ALL CLEARED, counters only and no network', () => {
    const g = freshMenu();
    seedCleared(g, [15, 30, 45, 60, 75]);
    click('btn-levels');
    const saveBefore = JSON.stringify(g.debugState().save);
    const campaignBefore = JSON.stringify(g.debugState().campaign);
    const savedBefore = storageSnapshot();
    allWrites = [];
    fetchSpy.mockClear();

    click('btn-chain-start');
    expect(g.debugState().screen).toBe('playing');
    expect(g.debugState().activeLevel).toBe(15);
    expect(g.debugState().chain.pool.map((boss) => boss.level)).toEqual([15, 30, 45, 60, 75]);
    expect(rawCounter(WAVE5B_COUNTER_KEYS.pracRuns)).toBeNull();
    expect(rawCounter(WAVE5B_COUNTER_KEYS.pracBosses)).toBeNull();
    expect(allWrites).toEqual([]);

    const names = ['PULSE WARDEN', 'TWIN TIDE', 'LOCK CORE', 'ECHO CORE', 'BOUNCE CORE'];
    for (let i = 0; i < 5; i += 1) {
      expect(g.debugState().screen).toBe('playing');
      expect(g.debugState().activeLevel).toBe([15, 30, 45, 60, 75][i]);
      expect(g.debugState().chain.defeated).toBe(i);
      g.debugWin(1000, 1000);
      if (i < 4) {
        expect(g.debugState().screen).toBe('chain-countdown');
        expect(byId('screen-chain-countdown').classList.contains('show')).toBe(true);
        expect(byId('chain-countdown-name').textContent).toBe(names[i + 1]);
        expect(byId('chain-countdown-next').textContent).toBe(`NEXT: ${names[i + 1]}`);
        expect(byId('chain-countdown-progress').textContent).toBe(`CHAIN ${i + 2} OF 5`);
        // No counter writes until the chain ends.
        expect(rawCounter(WAVE5B_COUNTER_KEYS.pracRuns)).toBeNull();
        expect(rawCounter(WAVE5B_COUNTER_KEYS.pracBosses)).toBeNull();
        vi.advanceTimersByTime(CHAIN_COUNTDOWN_MS - 1);
        expect(g.debugState().screen).toBe('chain-countdown');
        vi.advanceTimersByTime(1);
        expect(g.debugState().screen).toBe('playing');
      }
    }

    expect(g.debugState().screen).toBe('chain-result');
    expect(byId('chain-result-title').textContent).toBe('CHAIN 5 OF 5');
    expect(byId('chain-result-status').textContent).toBe('ALL CLEARED');
    expect(byId('chain-result-note').textContent).toBe('NO SPARKS · NO STARS');
    expect(byId('btn-chain-retry').textContent).toBe('RETRY CHAIN');
    expect(byId('btn-chain-back').textContent).toBe('BACK');
    expect(g.debugState().chain.active).toBe(false);
    expect(g.debugState().chain.result).toMatchObject({ defeated: 5, total: 5, cleared: true, failedAt: '' });
    expect(rawCounter(WAVE5B_COUNTER_KEYS.pracRuns)).toBe(1);
    expect(rawCounter(WAVE5B_COUNTER_KEYS.pracBosses)).toBe(5);
    expect(window.localStorage.getItem(WAVE5B_COUNTER_KEYS.pracBossRecord)).toBeNull();
    expect(JSON.stringify(g.debugState().save)).toBe(saveBefore);
    expect(JSON.stringify(g.debugState().campaign)).toBe(campaignBefore);
    expect(g.debugState().save.saveVersion).toBe(JSON.parse(saveBefore).saveVersion);
    const after = storageSnapshot();
    const changedKeys = Object.keys({ ...savedBefore, ...after }).filter((key) => savedBefore[key] !== after[key]);
    expect(changedKeys.sort()).toEqual([WAVE5B_COUNTER_KEYS.pracBosses, WAVE5B_COUNTER_KEYS.pracRuns, PRACTICE_REVIEW_KEY].sort());
    expect(new Set(allWrites.map((write) => write.key))).toEqual(
      new Set([WAVE5B_COUNTER_KEYS.pracRuns, WAVE5B_COUNTER_KEYS.pracBosses, PRACTICE_REVIEW_KEY]),
    );
    expect(fetchCalls).toBe(0);
    expect(fetchSpy).not.toHaveBeenCalled();

    // BACK returns to the boss list and the entry stays visible.
    click('btn-chain-back');
    expect(g.debugState().screen).toBe('levels');
    expect(byId('boss-chain-entry').hidden).toBe(false);
    expect(byId('chain-entry-count').textContent).toBe('5 BOSSES');
  });

  it('hit fail ends the chain at once, RETRY restarts at the first boss, BACK returns to levels', () => {
    const g = freshMenu();
    seedCleared(g, [15, 30, 45, 60, 75]);
    click('btn-levels');
    const savedBefore = storageSnapshot();
    allWrites = [];
    click('btn-chain-start');
    g.debugWin(500, 1000);
    expect(g.debugState().screen).toBe('chain-countdown');
    advanceCountdown();
    expect(g.debugState().screen).toBe('playing');
    expect(g.debugState().activeLevel).toBe(30);
    expect(g.debugState().chain.defeated).toBe(1);

    g.debugKill(0);
    // Death ends the chain right away, without the death animation delay.
    expect(g.debugState().screen).toBe('chain-result');
    expect(byId('chain-result-title').textContent).toBe('CHAIN 1 OF 5');
    expect(byId('chain-result-status').textContent).toBe('FAILED AT TWIN TIDE');
    expect(g.debugState().chain.result).toMatchObject({
      defeated: 1,
      total: 5,
      cleared: false,
      failedAt: 'TWIN TIDE',
      failedLevel: 30,
      reason: 'hit',
    });
    expect(rawCounter(WAVE5B_COUNTER_KEYS.pracRuns)).toBe(1);
    expect(rawCounter(WAVE5B_COUNTER_KEYS.pracBosses)).toBe(1);
    expect(window.localStorage.getItem(WAVE5B_COUNTER_KEYS.pracBossRecord)).toBeNull();
    const changedAfterFail = Object.keys({ ...savedBefore, ...storageSnapshot() }).filter(
      (key) => savedBefore[key] !== storageSnapshot()[key],
    );
    expect(changedAfterFail.sort()).toEqual([WAVE5B_COUNTER_KEYS.pracBosses, WAVE5B_COUNTER_KEYS.pracRuns, PRACTICE_REVIEW_KEY].sort());
    expect(new Set(allWrites.map((write) => write.key))).toEqual(
      new Set([WAVE5B_COUNTER_KEYS.pracRuns, WAVE5B_COUNTER_KEYS.pracBosses, PRACTICE_REVIEW_KEY]),
    );
    vi.advanceTimersByTime(10000);
    expect(g.debugState().screen).toBe('chain-result');

    // RETRY CHAIN restarts at the first boss; the counters wait for the next chain end.
    click('btn-chain-retry');
    expect(g.debugState().screen).toBe('playing');
    expect(g.debugState().activeLevel).toBe(15);
    expect(g.debugState().chain.index).toBe(0);
    expect(g.debugState().chain.defeated).toBe(0);
    expect(rawCounter(WAVE5B_COUNTER_KEYS.pracRuns)).toBe(1);
    expect(rawCounter(WAVE5B_COUNTER_KEYS.pracBosses)).toBe(1);

    g.debugKill(0);
    expect(g.debugState().screen).toBe('chain-result');
    expect(byId('chain-result-title').textContent).toBe('CHAIN 0 OF 5');
    expect(byId('chain-result-status').textContent).toBe('FAILED AT PULSE WARDEN');
    expect(rawCounter(WAVE5B_COUNTER_KEYS.pracRuns)).toBe(2);
    expect(rawCounter(WAVE5B_COUNTER_KEYS.pracBosses)).toBe(1);

    click('btn-chain-back');
    expect(g.debugState().screen).toBe('levels');
    expect(g.debugState().chain.active).toBe(false);
    expect(g.debugState().chain.result).toBeNull();
    expect(fetchCalls).toBe(0);
  });

  it('timeout at the live cap ends the chain as a fail', () => {
    const g = freshMenu();
    seedCleared(g, [15, 30, 45]);
    click('btn-levels');
    click('btn-chain-start');
    g.debugWin(1000, 1000);
    advanceCountdown();
    g.debugWin(1000, 1000);
    advanceCountdown();
    expect(g.debugState().screen).toBe('playing');
    expect(g.debugState().activeLevel).toBe(45);
    expect(g.debugState().chain.defeated).toBe(2);
    g.debugSetTime(getLevel(45).target + 1);
    stepFrames(g, 1, 16);
    expect(g.debugState().screen).toBe('chain-result');
    expect(byId('chain-result-title').textContent).toBe('CHAIN 2 OF 3');
    expect(byId('chain-result-status').textContent).toBe('FAILED AT LOCK CORE');
    expect(g.debugState().chain.result).toMatchObject({ reason: 'timeout', defeated: 2, total: 3 });
    expect(rawCounter(WAVE5B_COUNTER_KEYS.pracRuns)).toBe(1);
    expect(rawCounter(WAVE5B_COUNTER_KEYS.pracBosses)).toBe(2);
  });

  it('pause is allowed and QUIT ends the chain as a fail', () => {
    const g = freshMenu();
    seedCleared(g, [15, 30]);
    click('btn-levels');
    click('btn-chain-start');
    g.debugWin(1000, 1000);
    advanceCountdown();
    expect(g.debugState().activeLevel).toBe(30);
    click('btn-pause');
    expect(g.debugState().screen).toBe('paused');
    click('btn-resume');
    expect(g.debugState().screen).toBe('playing');
    expect(g.debugState().activeLevel).toBe(30);
    click('btn-pause');
    click('btn-menu-pause');
    expect(g.debugState().screen).toBe('chain-result');
    expect(byId('chain-result-title').textContent).toBe('CHAIN 1 OF 2');
    expect(byId('chain-result-status').textContent).toBe('FAILED AT TWIN TIDE');
    expect(g.debugState().chain.result).toMatchObject({ reason: 'quit', defeated: 1, total: 2 });
    expect(rawCounter(WAVE5B_COUNTER_KEYS.pracRuns)).toBe(1);
    expect(rawCounter(WAVE5B_COUNTER_KEYS.pracBosses)).toBe(1);
    expect(window.localStorage.getItem(WAVE5B_COUNTER_KEYS.pracBossRecord)).toBeNull();
  });

  it('Calm Play silences all chain audio without touching saved sound settings', () => {
    const g = freshMenu();
    seedCleared(g, [15, 30]);
    g.debugMergeSave({
      calmPlay: true,
      calmSofter: true,
      calmNoBg: true,
      calmSteady: true,
      softerFx: true,
      stillBg: true,
      steadyField: true,
    });
    expect(g.debugState().calmPlay).toBe(true);
    const volumeBefore = g.debugState().audio.volume;
    const soundBefore = g.debugState().audio.soundEnabled;
    click('btn-levels');
    const playedBefore = g.debugState().audio.played;
    click('btn-chain-start');
    expect(g.debugState().screen).toBe('playing');
    expect(g.debugState().chain.audioSuppressed).toBe(true);
    expect(g.debugState().audio.suppressed).toBe(true);
    expect(g.debugState().audio.played).toBe(playedBefore);
    g.debugWin(500, 1000);
    expect(g.debugState().screen).toBe('chain-countdown');
    expect(g.debugState().chain.audioSuppressed).toBe(true);
    expect(g.debugState().audio.played).toBe(playedBefore);
    advanceCountdown();
    g.debugKill(0);
    expect(g.debugState().screen).toBe('chain-result');
    expect(g.debugState().chain.audioSuppressed).toBe(true);
    expect(g.debugState().audio.played).toBe(playedBefore);
    expect(g.debugState().audio.volume).toBe(volumeBefore);
    expect(g.debugState().audio.soundEnabled).toBe(soundBefore);
    click('btn-chain-back');
    expect(g.debugState().screen).toBe('levels');
    expect(g.debugState().chain.audioSuppressed).toBe(false);
  });

  it('Reduce Motion keeps the countdown static and shows the result at once with no count-up', () => {
    const g = freshMenu();
    seedCleared(g, [15, 30]);
    g.debugMergeSave({ reduceMotion: true });
    expect(g.debugState().reducedMotion).toBe(true);
    click('btn-levels');
    click('btn-chain-start');
    g.debugWin(500, 1000);
    expect(g.debugState().screen).toBe('chain-countdown');
    expect(byId('chain-countdown-name').textContent).toBe('TWIN TIDE');
    expect(byId('screen-chain-countdown').classList.contains('show')).toBe(true);
    advanceCountdown();
    expect(g.debugState().screen).toBe('playing');
    g.debugKill(0);
    expect(g.debugState().screen).toBe('chain-result');
    // The final values are in the DOM immediately (no count-up timer).
    expect(byId('chain-result-title').textContent).toBe('CHAIN 1 OF 2');
    expect(byId('chain-result-status').textContent).toBe('FAILED AT TWIN TIDE');
    expect(byId('chain-result-note').textContent).toBe('NO SPARKS · NO STARS');
    expect(g.debugState().reducedMotion).toBe(true);
  });
});
