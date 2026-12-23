import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Game } from '../src/game/game';
import {
  countSession,
  ensureInstallHint,
  hasOldSave,
  ND_KEYS,
  parseNdInt,
  readInstallHint,
  readSeenIntro,
  writeInstallHint,
  writeSeenIntro,
} from '../src/game/meta';
import { SaveStore } from '../src/game/save';
import { CRATE_LOOT_CATALOGUES } from '../src/game/skins';
import type { LootOpenResult, LootResult, LootTier } from '../src/game/loot';
import { BoardUI } from '../src/ui/board';
import { QuickMatchUI } from '../src/ui/quickMatch';
import { LootUI } from '../src/ui/loot';
import { setLang } from '../src/i18n';

// This file mounts the full game many times and takes about 19 s alone. Give it
// its own 30 s limit so a busy parallel run does not fail a deterministic test.
vi.setConfig({ testTimeout: 30_000 });

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const POLISH_CSS = readFileSync(path.join(ROOT, 'src/polish.css'), 'utf8');
const BODY = HTML.match(/<body[^>]*>([\s\S]*?)<\/body>/)?.[1] ?? '';
const MARKUP = BODY.replace(/<script[\s\S]*?<\/script>/g, '');

const NATIVE_SET_ITEM = Storage.prototype.setItem;
let game: Game | null = null;
let frameClock = 0;
let writes: Array<{ key: string; value: string }> = [];
let recordingSetItem: ((this: Storage, key: string, value: string) => void) | null = null;

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
}

function click(id: string): void {
  byId(id).click();
}

function mountGame(): Game {
  game = new Game();
  return game;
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

function remountGame(): Game {
  disposeGame();
  document.body.innerHTML = MARKUP;
  return mountGame();
}

function freshMenu(): Game {
  window.localStorage.clear();
  // Play-path tests exercise returning players: skip the first-run calm tour.
  window.localStorage.setItem('nd.tour.done', '1');
  const g = mountGame();
  click('btn-launch-start');
  expect(g.debugState().screen).toBe('menu');
  return g;
}

function stepFrames(g: Game, count: number, dtMs = 16): void {
  const frame = (g as unknown as { frame: (now: number) => void }).frame.bind(g);
  for (let i = 0; i < count; i++) {
    frameClock = Math.max(frameClock + dtMs, performance.now() + dtMs);
    frame(frameClock);
  }
}

function killToScreen(g: Game, score: number, expected: 'gameover' | 'fail'): void {
  g.debugKill(score);
  for (let i = 0; i < 120 && g.debugState().screen !== expected; i++) stepFrames(g, 1, 16);
  expect(g.debugState().screen).toBe(expected);
}

function gainTexts(): string[] {
  return Array.from(document.querySelectorAll<HTMLElement>('[data-spark-gain]')).map((el) => el.textContent ?? '');
}

function activeGainText(): string {
  return gainTexts().find((text) => text.trim().length > 0) ?? '';
}

function quickMatchJson(): Parameters<QuickMatchUI['showReady']>[0] {
  return {
    matchId: 'm1',
    status: 'ready',
    you: { id: 'p1', name: 'You', ready: false, score: 0, tMs: 0 },
    opponent: { id: 'p2', name: 'Rival', ready: false, score: 0, tMs: 0 },
  } as unknown as Parameters<QuickMatchUI['showReady']>[0];
}

function lootState(balance = 5000, owned: string[] = [], reduceMotion = false) {
  return { balance, owned: new Set(owned), reduceMotion, crate: 'spaceship' as const };
}

function summarySnapshot(): Array<Record<string, unknown>> {
  return Array.from(document.querySelectorAll<HTMLElement>('#loot-summary-grid .loot-summary-card')).map((card) => ({
    skin: card.dataset.skin,
    tier: card.dataset.tier,
    newMark: card.querySelector('.loot-card__new')?.textContent ?? '',
    duplicate: card.querySelector('.loot-card__duplicate')?.textContent ?? '',
    text: card.textContent ?? '',
  }));
}

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  document.body.innerHTML = MARKUP;
  writes = [];
  frameClock = 0;
  recordingSetItem = function (this: Storage, key: string, value: string) {
    // Wave 5b tracking counters have their own read-only keys and are not game-save writes.
    if (!key.startsWith('nd.st.')) writes.push({ key, value: String(value) });
    return NATIVE_SET_ITEM.call(this, key, value);
  };
  Object.defineProperty(window.localStorage, 'setItem', {
    configurable: true,
    writable: true,
    value: recordingSetItem,
  });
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
  Object.defineProperty(window.localStorage, 'setItem', {
    configurable: true,
    writable: true,
    value: NATIVE_SET_ITEM,
  });
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('P1 first launch card', () => {
  it('shows once with exact copy, saves seenIntro and opens the menu even if the save write fails', () => {
    const g = mountGame();
    expect(g.debugState().screen).toBe('launch');
    expect(byId('screen-launch').classList.contains('show')).toBe(true);
    const card = document.querySelector('.launch-card')!;
    expect(card.textContent).toContain('Drag on the field to move, or use the pads on the left and right.');
    expect(card.textContent).toContain('在场上拖动来移动，或使用左右两侧的按键。');
    expect(card.textContent).toContain('No timers. No rush.');
    expect(card.textContent).toContain('没有倒计时，不用着急。');
    const start = byId<HTMLButtonElement>('btn-launch-start');
    expect(start.textContent).toContain('Start');
    expect(start.textContent).toContain('开始');
    expect(window.localStorage.getItem(ND_KEYS.seenIntro)).toBeNull();
    click('btn-launch-start');
    expect(window.localStorage.getItem(ND_KEYS.seenIntro)).toBe('true');
    const saved = JSON.parse(window.localStorage.getItem('neonDodge.save') ?? '{}') as { onboarded?: boolean };
    expect(saved.onboarded).toBe(true);
    expect(g.debugState().screen).toBe('menu');
    expect(byId('screen-launch').classList.contains('show')).toBe(false);

    const second = remountGame();
    expect(second.debugState().screen).toBe('menu');
    expect(byId('screen-launch').classList.contains('show')).toBe(false);

    // Start must still open the menu when localStorage refuses every write.
    disposeGame();
    window.localStorage.clear();
    document.body.innerHTML = MARKUP;
    Object.defineProperty(window.localStorage, 'setItem', {
      configurable: true,
      writable: true,
      value: () => {
        throw new Error('blocked');
      },
    });
    try {
      const blocked = mountGame();
      expect(blocked.debugState().screen).toBe('launch');
      click('btn-launch-start');
      expect(blocked.debugState().screen).toBe('menu');
      expect(byId('screen-launch').classList.contains('show')).toBe(false);
    } finally {
      Object.defineProperty(window.localStorage, 'setItem', {
        configurable: true,
        writable: true,
        value: recordingSetItem,
      });
    }
  });

  it('migrates past the card for an old save and keeps missing metadata defaults at 0', () => {
    const oldSave = {
      best: 4321,
      sparks: 120,
      skin: 'neon',
      owned: ['neon'],
      daily: [],
      stats: { runs: 3, sparksEarned: 120 },
      updatedAt: Date.now(),
    };
    window.localStorage.setItem('neonDodge.save', JSON.stringify(oldSave));
    expect(hasOldSave()).toBe(true);
    expect(readSeenIntro(false)).toBe(false);
    expect(readSeenIntro(true)).toBe(true);
    expect(window.localStorage.getItem(ND_KEYS.seenIntro)).toBe('true');

    window.localStorage.removeItem(ND_KEYS.seenIntro);
    window.localStorage.setItem('neonDodge.save', JSON.stringify(oldSave));
    const g = mountGame();
    expect(g.debugState().screen).toBe('menu');
    expect(window.localStorage.getItem(ND_KEYS.seenIntro)).toBe('true');
    expect(window.localStorage.getItem(ND_KEYS.sessions)).toBe('1');
    expect(window.localStorage.getItem(ND_KEYS.installHint)).toBe('0');
    expect(readInstallHint()).toBe(0);
    expect(activeGainText()).toBe('');

    expect(parseNdInt(null)).toBe(0);
    expect(parseNdInt('')).toBe(0);
    expect(parseNdInt('oops')).toBe(0);
    expect(parseNdInt('-5')).toBe(0);
    expect(parseNdInt('7')).toBe(7);
    window.localStorage.removeItem(ND_KEYS.installHint);
    expect(ensureInstallHint()).toBe(0);
    expect(window.localStorage.getItem(ND_KEYS.installHint)).toBe('0');
    writeInstallHint(2);
    expect(readInstallHint()).toBe(2);
    window.localStorage.setItem(ND_KEYS.sessions, '');
    expect(countSession()).toBe(1);
    writeSeenIntro();
    expect(window.localStorage.getItem(ND_KEYS.seenIntro)).toBe('true');
  });
});

describe('P2 game over retry', () => {
  it('saves the run once, ignores taps for 150 ms, restarts instantly and never double-saves', () => {
    const g = freshMenu();
    const commitSpy = vi.spyOn(SaveStore.prototype, 'commitRun');
    click('btn-start');
    expect(g.debugState().screen).toBe('playing');
    g.debugSetScore(250);
    stepFrames(g, 4);
    killToScreen(g, 250, 'gameover');
    expect(commitSpy).toHaveBeenCalledTimes(1);
    const writesAtOver = writes.length;

    expect(byId('btn-restart').textContent).toContain('Retry');
    expect(byId('btn-restart').textContent).not.toContain('重试');
    expect(byId('btn-menu').textContent).toContain('Menu');
    expect(byId('btn-menu').textContent).toContain('菜单');
    expect(byId('btn-restart').classList.contains('result-btn--gold')).toBe(true);

    click('btn-restart');
    expect(g.debugState().screen).toBe('gameover');
    expect(writes.length).toBe(writesAtOver);

    vi.advanceTimersByTime(200);
    click('btn-restart');
    expect(g.debugState().screen).toBe('playing');
    expect(g.debugState().ready).toBe(0);
    expect(byId('countdown').textContent).toBe('');
    expect(byId('countdown').classList.contains('is-on')).toBe(false);
    expect(commitSpy).toHaveBeenCalledTimes(1);
    expect(writes.length).toBe(writesAtOver);
  });

  it('restarts the same campaign level from the fail card with Levels copy', () => {
    const g = freshMenu();
    g.debugStartLevel(2);
    expect(g.debugState().screen).toBe('playing');
    stepFrames(g, 3);
    killToScreen(g, 80, 'fail');
    expect(byId('btn-fail-retry').textContent).toContain('Retry');
    expect(byId('btn-fail-levels').textContent).toContain('Levels');
    expect(byId('btn-fail-levels').textContent).toContain('关卡');
    const writesAtFail = writes.length;
    click('btn-fail-retry');
    expect(g.debugState().screen).toBe('fail');
    expect(writes.length).toBe(writesAtFail);
    vi.advanceTimersByTime(200);
    click('btn-fail-retry');
    expect(g.debugState().screen).toBe('playing');
    expect(g.debugState().activeLevel).toBe(2);
    expect(g.debugState().ready).toBe(0);
    expect(byId('countdown').textContent).toBe('');
    expect(writes.length).toBe(writesAtFail);
  });
});

describe('P3 pause', () => {
  it('freezes time and score at once and resumes with one tap from the same frame', () => {
    const g = freshMenu();
    click('btn-start');
    g.debugSetScore(321);
    stepFrames(g, 8);
    const before = g.debugState();
    expect(before.time).toBeGreaterThan(0);
    expect(before.score).toBeGreaterThan(320);
    const writesBeforePause = writes.length;

    click('btn-pause');
    expect(g.debugState().screen).toBe('paused');
    expect(byId('screen-pause').classList.contains('show')).toBe(true);
    expect(byId('btn-resume').textContent).toContain('Resume');
    expect(byId('btn-resume').textContent).toContain('继续');
    expect(byId('btn-restart-pause').textContent).toContain('Restart');
    expect(byId('btn-menu-pause').textContent).toContain('Quit');
    const frozen = g.debugState();
    stepFrames(g, 40);
    expect(g.debugState().time).toBe(frozen.time);
    expect(g.debugState().score).toBe(frozen.score);
    expect(writes.length).toBe(writesBeforePause);

    click('btn-resume');
    expect(g.debugState().screen).toBe('playing');
    expect(g.debugState().ready).toBe(0);
    expect(byId('countdown').textContent).toBe('');
    stepFrames(g, 5);
    expect(g.debugState().time).toBeGreaterThan(frozen.time);
    expect(writes.length).toBe(writesBeforePause);
  });

  it('pauses when the page is hidden, and restart or quit never saves', () => {
    const g = freshMenu();
    click('btn-start');
    stepFrames(g, 6);
    const descriptor = Object.getOwnPropertyDescriptor(Document.prototype, 'hidden');
    const prop = Object.getOwnPropertyDescriptor(document, 'hidden');
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    try {
      document.dispatchEvent(new Event('visibilitychange'));
    } finally {
      if (prop) Object.defineProperty(document, 'hidden', prop);
      else if (descriptor) Object.defineProperty(document, 'hidden', descriptor);
      else delete (document as unknown as { hidden?: boolean }).hidden;
    }
    expect(g.debugState().screen).toBe('paused');

    const writesBefore = writes.length;
    click('btn-restart-pause');
    expect(g.debugState().screen).toBe('paused');
    expect(byId('pause-confirm').hidden).toBe(false);
    click('btn-restart-confirm');
    expect(g.debugState().screen).toBe('playing');
    expect(writes.length).toBe(writesBefore);
    click('btn-pause');
    expect(g.debugState().screen).toBe('paused');
    click('btn-menu-pause');
    expect(g.debugState().screen).toBe('levels');
    expect(writes.length).toBe(writesBefore);
  });
});

describe('P4 crate reveal skip', () => {
  it('shows Skip from the first reveal frame, opens the same result as a full reveal and hides Skip once Done appears', () => {
    // Stub rAF so the wheel spin state is applied synchronously.
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    });
    const handlers = {
      onClose: vi.fn(),
      onOpen: vi.fn(),
      onCrate: vi.fn(),
      onCollection: vi.fn(),
      onSound: vi.fn(),
      onHaptic: vi.fn(),
    };
    window.localStorage.clear();
    const saveA = new SaveStore();
    saveA.mergeWrite({ sparks: 5000 });
    const beforeOpenWrites = writes.filter((w) => w.key === 'neonDodge.save').length;
    const result = saveA.openCrateBox('spaceship', 10, 123456);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected open result');
    const afterOpenWrites = writes.filter((w) => w.key === 'neonDodge.save').length;
    expect(afterOpenWrites).toBe(beforeOpenWrites + 1);
    const ownedAfter = [...saveA.current.owned];
    const sparksAfter = saveA.current.sparks;

    const ui = new LootUI(handlers);
    try {
      const state = lootState(5000);
      ui.open(state);
      ui.play(result, state);
      expect(byId('loot-view-spin').hidden).toBe(false);
      const skip = byId<HTMLButtonElement>('btn-loot-skip');
      expect(skip.hidden).toBe(false);
      expect(skip.textContent).toContain('Skip');
      expect(skip.textContent).toContain('跳过');
      expect(document.querySelector('.card--loot')?.classList.contains('is-skipping')).toBe(true);

      click('btn-loot-skip');
      expect(byId('loot-view-summary').hidden).toBe(false);
      expect(skip.hidden).toBe(true);
      expect(byId('btn-loot-summary-done').hidden).toBe(false);
      expect(byId('btn-loot-summary-done').textContent).toContain('Done');
      expect(byId('btn-loot-summary-done').textContent).toContain('完成');
      expect(document.querySelector('.card--loot')?.classList.contains('is-skipping')).toBe(false);
      expect(handlers.onOpen).not.toHaveBeenCalled();
      expect(summarySnapshot()).toHaveLength(10);
      expect(document.querySelectorAll('#loot-summary-grid .loot-card__new')).toHaveLength(
        result.results.filter((item) => !item.duplicate).length,
      );
      expect(byId('loot-summary-refund').textContent).toBe(`Duplicates returned ${result.refund.toLocaleString('en-US')} SPARKS.`);
      expect(saveA.current.sparks).toBe(sparksAfter);
      expect([...saveA.current.owned]).toEqual(ownedAfter);
      expect(writes.filter((w) => w.key === 'neonDodge.save').length).toBe(afterOpenWrites);
      const skipSummary = summarySnapshot();

      // Full reveal of the exact same save result ends in the exact same cards.
      ui.close();
      ui.open(state);
      ui.play(result, state);
      vi.advanceTimersByTime(30000);
      expect(byId('loot-view-summary').hidden).toBe(false);
      expect(skip.hidden).toBe(true);
      expect(summarySnapshot()).toEqual(skipSummary);
      expect(byId('loot-summary-refund').textContent).toBe(`Duplicates returned ${result.refund.toLocaleString('en-US')} SPARKS.`);
      expect(writes.filter((w) => w.key === 'neonDodge.save').length).toBe(afterOpenWrites);

      // Secret shortcut also jumps straight to the 10-card summary.
      const secretEntry = CRATE_LOOT_CATALOGUES.spaceship.find((entry) => entry.tier === 'secret')!;
      const secretResults: LootResult[] = [
        ...result.results.slice(0, 9).map((item): LootResult => ({ ...item })),
        { skinId: secretEntry.id, tier: 'secret' as LootTier, duplicate: false, refund: 0 },
      ];
      const secretOpen: LootOpenResult = {
        ok: true,
        spent: 500,
        refund: 75,
        balanceAfter: 4500,
        ownedAfter: [...saveA.current.owned, secretEntry.id],
        results: secretResults,
      };
      ui.close();
      ui.open(state);
      ui.play(secretOpen, state);
      expect(skip.hidden).toBe(false);
      click('btn-loot-skip');
      expect(byId('loot-view-summary').hidden).toBe(false);
      expect(document.querySelectorAll('#loot-summary-grid .loot-summary-card')).toHaveLength(10);
      expect(document.querySelector('#loot-summary-grid .loot-card__new')).not.toBeNull();
      expect(byId('loot-summary-refund').textContent).toBe('Duplicates returned 75 SPARKS.');
    } finally {
      ui.close();
    }
  });
});

describe('P5 sparks gain line', () => {
  it('shows one merged line for 1.6 s on real gains, but never for load, merges, DEV codes or spend', () => {
    window.localStorage.setItem('neonDodge.save', JSON.stringify({ best: 10, sparks: 700, onboarded: true }));
    window.localStorage.setItem(ND_KEYS.seenIntro, 'true');
    const g = mountGame();
    expect(g.debugState().screen).toBe('menu');
    expect(activeGainText()).toBe('');

    // DEV merge / external patch is not a gain.
    g.debugMergeSave({ sparks: 1100 });
    vi.advanceTimersByTime(120);
    expect(activeGainText()).toBe('');

    // Daily SPARKS claim: one line, exact copy, clears after 1.6 s.
    click('btn-daily');
    expect(g.debugState().screen).toBe('daily');
    const claim = document.querySelector<HTMLButtonElement>('#daily-list [data-row="sparks"] button');
    expect(claim).not.toBeNull();
    claim!.click();
    // Daily SPARKS +10 plus the First Daily badge +20 are one merged gain line.
    expect(activeGainText()).toContain('+30 SPARKS');
    expect(activeGainText()).toContain('+30 火花');
    const dailyGain = byId('daily-coins').parentElement!.querySelector<HTMLElement>('[data-spark-gain]')!;
    expect(dailyGain.textContent).toBe('+30 SPARKS +30 火花');
    vi.advanceTimersByTime(1599);
    expect(activeGainText()).not.toBe('');
    vi.advanceTimersByTime(1);
    expect(activeGainText()).toBe('');

    // Two gains in one save are one summed line, not two lines.
    const save = g.debugState().save;
    (g as unknown as { applySave: (s: typeof save) => void }).applySave({ ...save, sparks: save.sparks + 45 });
    expect(activeGainText()).toBe('+45 SPARKS +45 火花');
    const dailyScreenGains = document.querySelectorAll('#screen-daily [data-spark-gain]');
    expect(dailyScreenGains).toHaveLength(1);
    expect(dailyScreenGains[0].textContent).toBe('+45 SPARKS +45 火花');
    vi.advanceTimersByTime(1600);
    expect(activeGainText()).toBe('');

    // Spending never shows a gain line.
    const store = (g as unknown as { save: SaveStore }).save;
    store.spendSparks(25);
    (g as unknown as { applySave: (s: typeof save) => void }).applySave(store.current);
    expect(activeGainText()).toBe('');
  });
});

describe('P6 install hint', () => {
  it('appears only from session 2, shows the inline line on Add, and never returns after Later', () => {
    const first = mountGame();
    expect(first.debugState().screen).toBe('launch');
    click('btn-launch-start');
    expect(window.localStorage.getItem(ND_KEYS.sessions)).toBe('1');
    expect(byId('install-banner').hidden).toBe(true);

    const second = remountGame();
    expect(second.debugState().screen).toBe('menu');
    expect(window.localStorage.getItem(ND_KEYS.sessions)).toBe('2');
    const banner = byId('install-banner');
    expect(banner.hidden).toBe(false);
    expect(banner.textContent).toContain('Add to Home Screen for full screen play.');
    expect(banner.textContent).toContain('添加到主屏幕，全屏游玩。');
    expect(byId('btn-install-add').textContent).toContain('Add');
    expect(byId('btn-install-add').textContent).toContain('添加');
    expect(byId('btn-install-later').textContent).toContain('Later');
    expect(byId('btn-install-later').textContent).toContain('稍后');
    const sparksBefore = second.debugState().save.sparks;

    click('btn-install-add');
    expect(byId('install-banner-line').hidden).toBe(false);
    expect(byId('install-banner-line').textContent).toContain('Use Share → Add to Home Screen.');
    expect(byId('install-banner-line').textContent).toContain('点击分享 → 添加到主屏幕。');
    expect(window.localStorage.getItem(ND_KEYS.installHint)).toBe('1');
    expect(second.debugState().save.sparks).toBe(sparksBefore);

    click('btn-install-later');
    expect(window.localStorage.getItem(ND_KEYS.installHint)).toBe('2');
    expect(banner.hidden).toBe(true);

    const third = remountGame();
    expect(third.debugState().screen).toBe('menu');
    expect(window.localStorage.getItem(ND_KEYS.sessions)).toBe('3');
    expect(window.localStorage.getItem(ND_KEYS.installHint)).toBe('2');
    expect(byId('install-banner').hidden).toBe(true);
    expect(third.debugState().save.sparks).toBe(sparksBefore);
  });

  it('stays hidden in standalone display mode and does not cover the Daily button', () => {
    window.localStorage.setItem(ND_KEYS.seenIntro, 'true');
    window.localStorage.setItem(ND_KEYS.sessions, '1');
    window.localStorage.setItem(ND_KEYS.installHint, '0');
    const seed = new SaveStore();
    seed.setOnboarded();
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('standalone'),
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }));
    const g = mountGame();
    expect(g.debugState().screen).toBe('menu');
    expect(window.localStorage.getItem(ND_KEYS.sessions)).toBe('2');
    expect(byId('install-banner').hidden).toBe(true);
    // In flow on the home screen rather than fixed/absolute over the buttons.
    const bannerBlocks = Array.from(POLISH_CSS.matchAll(/\.install-banner\s*\{([^}]*)\}/g)).map((m) => m[1]);
    const bannerRule = bannerBlocks.find((block) => block.includes('max-width: 360px')) ?? '';
    expect(bannerRule).not.toMatch(/position:\s*(fixed|absolute)/);
    expect(bannerRule).toContain('width: 100%');
  });
});

describe('Q15 Home Screen save note', () => {
  function stubStandalone(): void {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('standalone'),
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }));
  }

  it('shows one honest note on first standalone launch with no save, then remembers dismissal', () => {
    stubStandalone();
    const g = mountGame();
    expect(g.debugState().screen).toBe('launch');
    expect(byId('install-save-note').hidden).toBe(true);
    click('btn-launch-start');
    expect(g.debugState().screen).toBe('menu');
    const note = byId('install-save-note');
    expect(note.hidden).toBe(false);
    expect(note.textContent).toContain(
      'Progress from Safari does not move into the Home Screen app. Use Export code / Import code in Settings to bring it over.',
    );
    expect(note.textContent).toContain(
      '浏览器里的进度不会进入主屏幕应用。请在设置里用导出码 / 导入码把进度带过来。',
    );
    expect(note.textContent).not.toMatch(/lost|丢失|失去/i);
    expect(byId('set-export-label').textContent).toContain('Export backup code');
    expect(byId('set-import-label').textContent).toContain('Import backup code');
    expect(byId('install-banner').hidden).toBe(true);
    expect(window.localStorage.getItem(ND_KEYS.installNote)).toBeNull();

    click('btn-install-note-dismiss');
    expect(note.hidden).toBe(true);
    expect(window.localStorage.getItem(ND_KEYS.installNote)).toBe('1');

    // A fresh standalone launch with no save still remembers the dismissal.
    window.localStorage.clear();
    window.localStorage.setItem(ND_KEYS.installNote, '1');
    const second = remountGame();
    click('btn-launch-start');
    expect(second.debugState().screen).toBe('menu');
    expect(byId('install-save-note').hidden).toBe(true);
  });

  it('never shows the note in a Safari tab', () => {
    const g = mountGame();
    click('btn-launch-start');
    expect(g.debugState().screen).toBe('menu');
    expect(byId('install-save-note').hidden).toBe(true);
    expect(window.localStorage.getItem(ND_KEYS.installNote)).toBeNull();
  });

  it('shows nothing when a save is already present in standalone', () => {
    const seed = new SaveStore();
    seed.setOnboarded();
    stubStandalone();
    const g = mountGame();
    expect(g.debugState().screen).toBe('menu');
    expect(byId('install-save-note').hidden).toBe(true);
    expect(window.localStorage.getItem(ND_KEYS.installNote)).toBeNull();
  });

  it('keeps the note static with a 160 ms fade and instant Reduce Motion', () => {
    const noteRule = POLISH_CSS.match(/\.install-save-note\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(noteRule).not.toMatch(/transform|translate/);
    expect(POLISH_CSS).toContain('install-save-note-fade 160ms');
    expect(POLISH_CSS).toContain('#screen-menu .menu > .install-save-note.is-show');
    expect(POLISH_CSS).toMatch(/prefers-reduced-motion: reduce[\s\S]*#screen-menu \.menu > \.install-save-note\.is-show/);
    expect(POLISH_CSS).toMatch(/#app\[data-reduce-motion='true'\] #screen-menu \.menu > \.install-save-note\.is-show/);
  });
});

describe('P7 slow network', () => {
  it('Board waits 300 ms for 3 static placeholder rows, changes at 8 s to Retry, and cancels timers', () => {
    const g = freshMenu();
    g.debugMergeSave({ best: 1234 });
    g.debugSetApiBase('https://api.example.test');
    const fetchMock = vi.fn(() => new Promise<Response>(() => {}));
    vi.stubGlobal('fetch', fetchMock);
    click('btn-board');
    expect(g.debugState().screen).toBe('leaderboard');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(byId('board-loading').hidden).toBe(true);
    vi.advanceTimersByTime(299);
    expect(byId('board-loading').hidden).toBe(true);
    vi.advanceTimersByTime(1);
    expect(byId('board-loading').hidden).toBe(false);
    const rows = Array.from(document.querySelectorAll<HTMLElement>('#board-loading .load-row'));
    expect(rows).toHaveLength(3);
    expect(rows.every((row) => row.textContent === '')).toBe(true);
    expect(byId('board-loading-line').hidden).toBe(false);
    expect(byId('board-loading-line').textContent).toMatch(/Loading…\s*正在加载…/);
    expect(byId('board-slow-line').hidden).toBe(true);
    expect(byId('btn-board-slow-retry').hidden).toBe(true);
    expect(byId('board-list').hidden).toBe(true);
    expect(byId('board-empty').hidden).toBe(true);

    vi.advanceTimersByTime(7700);
    expect(byId('board-loading-line').hidden).toBe(true);
    expect(byId('board-slow-line').hidden).toBe(false);
    expect(byId('board-slow-line').textContent).toContain('Still loading. Check your connection.');
    expect(byId('board-slow-line').textContent).toContain('仍在加载，请检查网络。');
    expect(byId('btn-board-slow-retry').hidden).toBe(false);
    expect(byId('btn-board-slow-retry').textContent).toContain('Retry');
    expect(byId('btn-board-slow-retry').textContent).toContain('重试');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Retry sends one request and restarts both timers.
    click('btn-board-slow-retry');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(byId('board-loading').hidden).toBe(true);
    expect(byId('board-slow-line').hidden).toBe(true);
    vi.advanceTimersByTime(300);
    expect(byId('board-loading').hidden).toBe(false);
    expect(byId('board-loading-line').hidden).toBe(false);
    vi.advanceTimersByTime(7700);
    expect(byId('board-slow-line').hidden).toBe(false);

    // Close cancels both timers.
    click('btn-board-close');
    expect(g.debugState().screen).toBe('menu');
    expect(byId('board-loading').hidden).toBe(true);
    expect(byId('board-slow-line').hidden).toBe(true);
    vi.advanceTimersByTime(10000);
    expect(byId('board-loading').hidden).toBe(true);
    expect(byId('board-slow-line').hidden).toBe(true);
  });

  it('Quick Match wait panel uses static placeholders at 300 ms and the slow line at 8 s with Retry 120x44', () => {
    const fetchMock = vi.fn(() => new Promise<Response>(() => {}));
    vi.stubGlobal('fetch', fetchMock);
    const g = freshMenu();
    click('btn-quick');
    expect(g.debugState().screen).toBe('quick');
    expect(g.debugState().quick.view).toBe('searching');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(299);
    expect(byId('quick-search-wait').hidden).toBe(true);
    vi.advanceTimersByTime(1);
    expect(byId('quick-search-wait').hidden).toBe(false);
    const rows = Array.from(document.querySelectorAll<HTMLElement>('#quick-search-wait .load-row'));
    expect(rows).toHaveLength(3);
    expect(rows.every((row) => row.textContent === '')).toBe(true);
    expect(byId('quick-loading-line').hidden).toBe(false);
    expect(byId('quick-loading-line').textContent).toMatch(/Loading…\s*正在加载…/);
    expect(byId('quick-slow-line').hidden).toBe(true);
    expect(byId('btn-quick-slow-retry').hidden).toBe(true);
    const waitText = byId('quick-search-wait').textContent ?? '';
    expect(waitText).not.toMatch(/\d{2,}/);
    expect(waitText).not.toContain('YOU');
    expect(waitText).not.toContain('RIVAL');

    vi.advanceTimersByTime(7700);
    expect(byId('quick-loading-line').hidden).toBe(true);
    expect(byId('quick-slow-line').hidden).toBe(false);
    expect(byId('quick-slow-line').textContent).toContain('Still loading. Check your connection.');
    expect(byId('quick-slow-line').textContent).toContain('仍在加载，请检查网络。');
    expect(byId('btn-quick-slow-retry').hidden).toBe(false);
    expect(byId('btn-quick-slow-retry').textContent).toContain('Retry');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    click('btn-quick-slow-retry');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(byId('quick-search-wait').hidden).toBe(true);
    expect(byId('quick-slow-line').hidden).toBe(true);
    vi.advanceTimersByTime(300);
    expect(byId('quick-search-wait').hidden).toBe(false);
    expect(byId('quick-loading-line').hidden).toBe(false);

    click('btn-quick-cancel');
    expect(byId('quick-search-wait').hidden).toBe(true);
    vi.advanceTimersByTime(10000);
    expect(byId('quick-search-wait').hidden).toBe(true);
    expect(byId('quick-slow-line').hidden).toBe(true);
  });

  it('cancels both wait timers on answer, early error, close and Cancel in the UI layer', () => {
    const boardHandlers = { onClose: vi.fn(), onFilter: vi.fn(), onName: vi.fn(), onRetry: vi.fn() };
    const board = new BoardUI(boardHandlers);
    try {
      board.open('all', '');
      board.setLoading(true);
      vi.advanceTimersByTime(400);
      expect(byId('board-loading').hidden).toBe(false);
      // Answer cancels the 8 s timer.
      board.render({ source: 'local', filter: 'all', rows: [], me: null });
      expect(byId('board-loading').hidden).toBe(true);
      vi.advanceTimersByTime(9000);
      expect(byId('board-loading').hidden).toBe(true);
      expect(byId('board-slow-line').hidden).toBe(true);
      expect(boardHandlers.onRetry).not.toHaveBeenCalled();

      // Error before 8 s shows P8, not the slow line.
      board.setLoading(true);
      vi.advanceTimersByTime(400);
      board.showError(77);
      expect(byId('board-error').hidden).toBe(false);
      expect(byId('board-loading').hidden).toBe(true);
      expect(byId('board-slow-line').hidden).toBe(true);
      vi.advanceTimersByTime(9000);
      expect(byId('board-slow-line').hidden).toBe(true);

      // Close cancels timers.
      board.setLoading(true);
      vi.advanceTimersByTime(400);
      board.close();
      vi.advanceTimersByTime(9000);
      expect(byId('board-loading').hidden).toBe(true);
      expect(byId('board-slow-line').hidden).toBe(true);
    } finally {
      board.destroy();
    }

    const quickHandlers = {
      onCancel: vi.fn(),
      onBot: vi.fn(),
      onRetry: vi.fn(),
      onBack: vi.fn(),
      onReady: vi.fn(),
      onLeaveWait: vi.fn(),
      onRematch: vi.fn(),
      onResultMenu: vi.fn(),
      onRematchMenu: vi.fn(),
    };
    const quick = new QuickMatchUI(quickHandlers);
    try {
      quick.showSearching({ elapsedMs: 0, timedOut: false, lookingAgain: false });
      vi.advanceTimersByTime(300);
      expect(byId('quick-search-wait').hidden).toBe(false);
      quick.showReady(quickMatchJson(), false);
      expect(byId('quick-search-wait').hidden).toBe(true);
      vi.advanceTimersByTime(9000);
      expect(byId('quick-search-wait').hidden).toBe(true);
      expect(quickHandlers.onRetry).not.toHaveBeenCalled();

      quick.showSearching({ elapsedMs: 0, timedOut: false, lookingAgain: false });
      vi.advanceTimersByTime(100);
      quick.showSearching({ elapsedMs: 8100, timedOut: true, lookingAgain: false });
      expect(byId('quick-search-wait').hidden).toBe(true);
      vi.advanceTimersByTime(9000);
      expect(byId('quick-search-wait').hidden).toBe(true);

      quick.showSearching({ elapsedMs: 0, timedOut: false, lookingAgain: false });
      vi.advanceTimersByTime(300);
      expect(byId('quick-search-wait').hidden).toBe(false);
      vi.advanceTimersByTime(7700);
      expect(byId('quick-slow-line').hidden).toBe(false);
      click('btn-quick-slow-retry');
      expect(quickHandlers.onRetry).toHaveBeenCalledTimes(1);
      quick.destroy();
      expect(byId('quick-search-wait').hidden).toBe(true);
    } finally {
      quick.destroy();
    }
  });
});

describe('moderation hidden names in Quick Match UI', () => {
  it('shows Player / 玩家 instead of empty opponent names in ready and result rows', () => {
    const quick = new QuickMatchUI({
      onCancel: vi.fn(),
      onBot: vi.fn(),
      onRetry: vi.fn(),
      onBack: vi.fn(),
      onReady: vi.fn(),
      onLeaveWait: vi.fn(),
      onRematch: vi.fn(),
      onResultMenu: vi.fn(),
      onRematchMenu: vi.fn(),
      onMenu: vi.fn(),
    });
    try {
      const hidden = quickMatchJson();
      hidden.opponent.name = '';
      quick.showReady(hidden, false);
      expect(byId('quick-ready-rival').textContent).toBe('Player');
      expect(byId('quick-ready-rival').parentElement!.hidden).toBe(false);
      quick.showResult({
        outcome: 'win',
        youName: 'You',
        rivalName: '',
        youScore: 10,
        rivalScore: 5,
        rematchClosed: false,
        rematchWaiting: false,
        bot: false,
      });
      expect(byId('quick-result-opp-name').textContent).toBe('Player');
      expect(byId('quick-result-opp-row').hidden).toBe(false);
      expect(byId('quick-result-line').textContent).toContain('Player');

      setLang('zh');
      quick.showReady(hidden, false);
      expect(byId('quick-ready-rival').textContent).toBe('玩家');
      quick.showResult({
        outcome: 'win',
        youName: '你',
        rivalName: '',
        youScore: 10,
        rivalScore: 5,
        rematchClosed: false,
        rematchWaiting: false,
        bot: false,
      });
      expect(byId('quick-result-opp-name').textContent).toBe('玩家');
      expect(byId('quick-result-line').textContent).toContain('玩家');
    } finally {
      setLang('en');
      quick.destroy();
    }
  });
});

describe('P8 board error card', () => {
  it('shows the static error card with the local best row, one request per Retry and no auto-retry loop', async () => {
    const g = freshMenu();
    g.debugMergeSave({ best: 1234 });
    g.debugSetApiBase('https://api.example.test');
    const fetchMock = vi.fn(() => Promise.reject(new Error('offline')));
    vi.stubGlobal('fetch', fetchMock);
    click('btn-board');
    await flushMicrotasks();
    expect(byId('board-error').hidden).toBe(false);
    expect(byId('board-loading').hidden).toBe(true);
    expect(byId('board-slow-line').hidden).toBe(true);
    expect(byId('board-list').hidden).toBe(true);
    expect(byId('board-list').children).toHaveLength(0);
    expect(byId('board-error').textContent).toContain("Can't load the board.");
    expect(byId('board-error').textContent).toContain('无法加载排行榜。');
    expect(byId('board-error').textContent).toContain('Check your connection and try again.');
    expect(byId('board-error').textContent).toContain('请检查网络后重试。');
    expect(byId('btn-board-retry').textContent).toContain('Retry');
    expect(byId('btn-board-retry').textContent).toContain('重试');
    expect(byId('board-best-row').hidden).toBe(false);
    expect(byId('board-best-row').textContent).toContain('Your best');
    expect(byId('board-best-row').textContent).toContain('你的最佳');
    expect(byId('board-best-score').textContent).toBe('1,234');
    expect(byId('board-error').textContent).not.toMatch(/error\s*\d|code|ERR_/i);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    click('btn-board-retry');
    await flushMicrotasks();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(byId('board-error').hidden).toBe(false);
    // No automatic retry loop while the error card stays open.
    vi.advanceTimersByTime(30000);
    await flushMicrotasks();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('hides the local best row when no local best exists and keeps the normal empty state for empty lists', async () => {
    const g = freshMenu();
    g.debugSetApiBase('https://api.example.test');
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))));
    click('btn-board');
    await flushMicrotasks();
    expect(byId('board-error').hidden).toBe(false);
    expect(byId('board-best-row').hidden).toBe(true);
    expect(byId('board-best-score').textContent).toBe('');

    click('btn-board-close');
    expect(g.debugState().screen).toBe('menu');
    g.debugSetApiBase(null);
    click('btn-board');
    await flushMicrotasks();
    expect(byId('board-error').hidden).toBe(true);
    expect(byId('board-empty').hidden).toBe(false);
    expect(byId('board-empty').textContent).toContain('No scores yet this week.');
    expect(document.querySelectorAll('#board-list .board-row')).toHaveLength(0);

    // No local best: showError(null) and a zero best both hide the own row.
    const ui = new BoardUI({ onClose: vi.fn(), onFilter: vi.fn(), onName: vi.fn(), onRetry: vi.fn() });
    try {
      ui.showError(null);
      expect(byId('board-best-row').hidden).toBe(true);
      ui.showError(0);
      expect(byId('board-best-row').hidden).toBe(true);
      ui.showError(999);
      expect(byId('board-best-row').hidden).toBe(false);
      expect(byId('board-best-score').textContent).toBe('999');
    } finally {
      ui.destroy();
    }
  });
});

describe('Polish pass 1 static layout contracts', () => {
  it('keeps the specified sizes, colors, static placeholders and Reduce Motion rules', () => {
    expect(POLISH_CSS).toMatch(/#btn-launch-start\s*\{[^}]*width:\s*180px[^}]*height:\s*44px/s);
    expect(POLISH_CSS).toMatch(/#screen-over \.result-row \.result-btn,[\s\S]*?#screen-fail \.result-row \.result-btn\s*\{[^}]*width:\s*150px[^}]*height:\s*48px/);
    expect(POLISH_CSS).toContain('#ffd36b');
    expect(POLISH_CSS).toMatch(/@media \(min-width: 700px\)\s*\{\s*\.result-row\s*\{[^}]*flex-direction:\s*column/);
    expect(POLISH_CSS).toMatch(/\.icon-btn\.pause-control\s*\{[^}]*width:\s*44px[^}]*height:\s*44px/);
    expect(POLISH_CSS).toMatch(/\.icon-btn\.pause-control svg\s*\{[^}]*width:\s*18px[^}]*height:\s*18px/);
    expect(POLISH_CSS).toMatch(/\.pause-card\s*\{[^}]*width:\s*min\(280px, 100%\)[^}]*min-width:\s*min\(280px, 100%\)[^}]*height:\s*260px/s);
    expect(POLISH_CSS).toMatch(/@media \(min-width: 700px\)\s*\{\s*\.pause-card\s*\{[^}]*width:\s*320px[^}]*height:\s*280px/s);
    expect(POLISH_CSS).toMatch(/#screen-pause\.screen--pause\s*\{[^}]*background:\s*rgba\(11, 10, 31, 0\.8\)[^}]*transition:\s*opacity 120ms linear/s);
    expect(POLISH_CSS).toMatch(/\.card--loot \.btn\.loot-skip\s*\{[^}]*top:\s*calc\(var\(--safe-top\) \+ 16px\)[^}]*right:\s*calc\(var\(--safe-right\) \+ 16px\)[^}]*width:\s*100px[^}]*height:\s*44px/s);
    expect(POLISH_CSS).toMatch(/\.spark-gain\s*\{[^}]*width:\s*102px[^}]*font-size:\s*14px[^}]*color:\s*#ffd36b/s);
    expect(POLISH_CSS).toMatch(/\.load-row\s*\{[^}]*height:\s*56px[^}]*opacity:\s*0\.7[^}]*animation:\s*none/s);
    expect(POLISH_CSS).toMatch(/\.btn\.load-retry\s*\{[^}]*width:\s*120px[^}]*height:\s*44px/s);
    expect(POLISH_CSS).toMatch(/\.btn\.board-retry\s*\{[^}]*width:\s*140px[^}]*height:\s*44px[^}]*background-color:\s*#ffd36b/s);
    expect(POLISH_CSS).toContain('text-transform: none');
    expect(POLISH_CSS).toContain("@media (prefers-reduced-motion: reduce)");
  });
});

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 12; i++) await Promise.resolve();
}
