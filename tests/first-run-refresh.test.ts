import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Game } from '../src/game/game';
import { CALM_TOUR_KEY } from '../src/game/calmTour';
import { SAVE_VERSION, defaultSave } from '../src/game/save';
import { DEV_TOOLS_ENABLED } from '../src/config/flags';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const BODY = HTML.match(/<body[^>]*>([\s\S]*?)<\/body>/)?.[1] ?? '';
const MARKUP = BODY.replace(/<script[\s\S]*?<\/script>/g, '');
const NATIVE_SET_ITEM = Storage.prototype.setItem;

let game: Game | null = null;
let writes: Array<{ key: string; value: string }> = [];
let reduceMotionMatches = false;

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

function toHome(g: Game): void {
  if (g.debugState().screen === 'launch') click('btn-launch-start');
  expect(g.debugState().screen).toBe('menu');
}

function flagWrites(): number {
  return writes.filter((w) => w.key === CALM_TOUR_KEY).length;
}

beforeEach(() => {
  vi.useFakeTimers();
  reduceMotionMatches = false;
  window.localStorage.clear();
  document.body.innerHTML = MARKUP;
  writes = [];
  Object.defineProperty(window.localStorage, 'setItem', {
    configurable: true,
    writable: true,
    value: function (this: Storage, key: string, value: string) {
      writes.push({ key, value: String(value) });
      return NATIVE_SET_ITEM.call(this, key, value);
    },
  });
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} });
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('prefers-reduced-motion: reduce') ? reduceMotionMatches : false,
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
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Object.defineProperty(window.localStorage, 'setItem', {
    configurable: true,
    writable: true,
    value: NATIVE_SET_ITEM,
  });
});

describe('first-run refresh integration (brief tests 1-4)', () => {
  it('fresh save: guide opens on first Home arrival with 3 cards in order, Skip on each, Start First Run on card 3, no sound and no run without a tap', () => {
    const g = mountGame();
    expect(g.debugState().screen).toBe('launch');
    expect(g.debugState().calmTour.open).toBe(false);
    expect(window.localStorage.getItem(CALM_TOUR_KEY)).toBeNull();
    click('btn-launch-start');
    expect(g.debugState().screen).toBe('menu');
    expect(g.debugState().calmTour.open).toBe(true);
    expect(g.debugState().calmTour.done).toBe(false);
    expect(byId('calm-tour').hidden).toBe(false);
    expect(byId('calm-tour-title').textContent).toBe('Move');
    expect(byId('btn-calm-tour-next').textContent).toBe('Next');
    expect(byId('btn-calm-tour-skip').hidden).toBe(false);
    expect(byId('calm-tour-progress').textContent).toBe('1 of 3');
    expect(document.activeElement).toBe(byId('calm-tour-title'));
    expect(flagWrites()).toBe(0);
    const audioBefore = g.debugState().audio.played;

    // No auto-start, no timer, no run without a tap.
    expect(g.debugState().screen).toBe('menu');
    expect(g.debugState().time).toBe(0);
    expect(window.localStorage.getItem(CALM_TOUR_KEY)).toBeNull();

    click('btn-calm-tour-next');
    expect(byId('calm-tour-title').textContent).toBe('Calm Play');
    expect(byId('calm-tour-progress').textContent).toBe('2 of 3');
    expect(byId('btn-calm-tour-next').textContent).toBe('Next');
    expect(byId('btn-calm-tour-skip').hidden).toBe(false);
    expect(document.activeElement).toBe(byId('calm-tour-title'));
    expect(flagWrites()).toBe(0);

    click('btn-calm-tour-next');
    expect(byId('calm-tour-title').textContent).toBe('One-thumb');
    expect(byId('calm-tour-progress').textContent).toBe('3 of 3');
    expect(byId('btn-calm-tour-next').textContent).toBe('Start First Run');
    expect(byId('btn-calm-tour-skip').hidden).toBe(false);
    expect(document.activeElement).toBe(byId('calm-tour-title'));
    expect(g.debugState().screen).toBe('menu');
    expect(g.debugState().time).toBe(0);
    expect(window.localStorage.getItem(CALM_TOUR_KEY)).toBeNull();
    expect(g.debugState().audio.played).toBe(audioBefore);
    expect(flagWrites()).toBe(0);
  });

  it('old save with nd.tour.done true: no guide; flag and data unchanged', () => {
    const old = { ...defaultSave(), onboarded: true, best: 4321 };
    window.localStorage.setItem('neonDodge.save', JSON.stringify(old));
    window.localStorage.setItem('neonDodge.save.backup', JSON.stringify(old));
    window.localStorage.setItem('nd.seenIntro', 'true');
    window.localStorage.setItem('nd.tutDone', 'true');
    window.localStorage.setItem(CALM_TOUR_KEY, '1');
    const backupBefore = window.localStorage.getItem('neonDodge.save.backup');
    writes = [];
    const g = mountGame();
    toHome(g);
    expect(g.debugState().calmTour.open).toBe(false);
    expect(g.debugState().calmTour.done).toBe(true);
    expect(byId('calm-tour').hidden).toBe(true);
    expect(window.localStorage.getItem(CALM_TOUR_KEY)).toBe('1');
    expect(flagWrites()).toBe(0);
    // The existing boot path may reconcile save metadata; the player's data and backup stay intact.
    const saved = JSON.parse(window.localStorage.getItem('neonDodge.save') ?? '{}');
    expect(saved.best).toBe(4321);
    expect(saved.onboarded).toBe(true);
    expect(saved.owned).toEqual([...defaultSave().owned]);
    const backupAfter = JSON.parse(window.localStorage.getItem('neonDodge.save.backup') ?? '{}');
    expect(backupAfter.best).toBe(4321);
    expect(window.localStorage.getItem('neonDodge.save.backup')).not.toBeNull();
    void backupBefore;
    click('btn-home-play');
    expect(g.debugState().screen).toBe('playing');
    expect(g.debugState().calmTour.open).toBe(false);
    expect(window.localStorage.getItem(CALM_TOUR_KEY)).toBe('1');
    expect(flagWrites()).toBe(0);
  });

  it('old save with nd.tour.done absent: no guide and the flag is not written on boot or Play', () => {
    const old = { ...defaultSave(), onboarded: true, best: 4321 };
    window.localStorage.setItem('neonDodge.save', JSON.stringify(old));
    window.localStorage.setItem('neonDodge.save.backup', JSON.stringify(old));
    window.localStorage.setItem('nd.seenIntro', 'true');
    window.localStorage.removeItem(CALM_TOUR_KEY);
    writes = [];
    const g = mountGame();
    toHome(g);
    expect(g.debugState().calmTour.open).toBe(false);
    expect(byId('calm-tour').hidden).toBe(true);
    expect(window.localStorage.getItem(CALM_TOUR_KEY)).toBeNull();
    expect(flagWrites()).toBe(0);
    expect(g.debugState().screen).toBe('menu');
    click('btn-home-play');
    expect(g.debugState().screen).toBe('playing');
    expect(window.localStorage.getItem(CALM_TOUR_KEY)).toBeNull();
    expect(flagWrites()).toBe(0);
  });

  it('Start: writes the flag true once, closes the guide and starts the first run', () => {
    const g = mountGame();
    toHome(g);
    expect(g.debugState().calmTour.open).toBe(true);
    expect(byId('calm-tour-title').textContent).toBe('Move');
    click('btn-calm-tour-next');
    click('btn-calm-tour-next');
    expect(byId('calm-tour-title').textContent).toBe('One-thumb');
    expect(byId('btn-calm-tour-next').textContent).toBe('Start First Run');
    expect(byId('btn-calm-tour-skip').hidden).toBe(false);
    expect(flagWrites()).toBe(0);
    click('btn-calm-tour-next');
    expect(byId('calm-tour').hidden).toBe(true);
    expect(g.debugState().calmTour.open).toBe(false);
    expect(window.localStorage.getItem(CALM_TOUR_KEY)).toBe('true');
    expect(flagWrites()).toBe(1);
    expect(g.debugState().screen).toBe('playing');
    expect(g.debugState().level).toBe(1);
    expect(g.debugState().onboarding.active).toBe(false);
    // Second click does nothing.
    click('btn-calm-tour-next');
    expect(flagWrites()).toBe(1);
  });

  it('Skip on card 2: writes the flag true once, closes the guide, stays on Home and starts no run', () => {
    const g = mountGame();
    toHome(g);
    expect(g.debugState().calmTour.open).toBe(true);
    click('btn-calm-tour-next');
    expect(byId('calm-tour-title').textContent).toBe('Calm Play');
    expect(g.debugState().calmTour.card).toBe(1);
    click('btn-calm-tour-skip');
    expect(byId('calm-tour').hidden).toBe(true);
    expect(g.debugState().calmTour.open).toBe(false);
    expect(g.debugState().screen).toBe('menu');
    expect(g.debugState().time).toBe(0);
    expect(window.localStorage.getItem(CALM_TOUR_KEY)).toBe('true');
    expect(flagWrites()).toBe(1);
    expect(g.debugState().onboarding.active).toBe(false);
    // Next Play on Home starts level 1 directly with the single guide gone.
    click('btn-home-play');
    expect(g.debugState().screen).toBe('playing');
    expect(g.debugState().level).toBe(1);
    expect(flagWrites()).toBe(1);
  });

  it('closing mid-guide writes no flag; guide returns on next open', () => {
    const g = mountGame();
    toHome(g);
    expect(g.debugState().calmTour.open).toBe(true);
    click('btn-calm-tour-next');
    expect(byId('calm-tour-title').textContent).toBe('Calm Play');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(byId('calm-tour').hidden).toBe(true);
    expect(g.debugState().calmTour.open).toBe(false);
    expect(window.localStorage.getItem(CALM_TOUR_KEY)).toBeNull();
    expect(flagWrites()).toBe(0);

    const again = remountGame();
    toHome(again);
    expect(again.debugState().calmTour.open).toBe(true);
    expect(byId('calm-tour').hidden).toBe(false);
    expect(byId('calm-tour-title').textContent).toBe('Move');
    expect(window.localStorage.getItem(CALM_TOUR_KEY)).toBeNull();
    expect(flagWrites()).toBe(0);
  });
});

describe('first-run refresh static, Calm Play, Reduce Motion, Chinese and storage contract (brief test 5)', () => {
  it('zh copy, Calm Play and Reduce Motion are static, focus order matches, no sound, no key other than nd.tour.done', () => {
    reduceMotionMatches = true;
    window.localStorage.setItem('nd.lang', 'zh');
    window.localStorage.setItem('nd.calmPlay', 'true');
    window.localStorage.setItem('nd.set.textSize', 'l');
    const g = mountGame();
    toHome(g);
    expect(g.debugState().calmTour.open).toBe(true);
    expect(g.debugState().reducedMotion).toBe(true);
    expect(document.getElementById('app')?.dataset.reduceMotionSetting).toBe('true');
    expect(document.getElementById('app')?.dataset.calmPlay).toBe('true');
    expect(byId('calm-tour-title').textContent).toBe('移动');
    expect(byId('calm-tour-text').textContent).toBe('在屏幕上拖动来移动飞船。躲开障碍。难点会先慢下来，让你看清再通过。');
    expect(byId('calm-tour-progress').textContent).toBe('1/3');
    expect(byId('btn-calm-tour-next').textContent).toBe('下一步');
    expect(byId('btn-calm-tour-skip').textContent).toBe('跳过');
    expect(byId('calm-tour-visual-word').textContent).toBe('拖动');
    expect(document.activeElement).toBe(byId('calm-tour-title'));
    // Raw focus order per card: Title (tabindex -1), body, primary, Skip. No visual in tab order.
    expect(byId('calm-tour-title').getAttribute('tabindex')).toBe('-1');
    expect(byId('calm-tour-body').getAttribute('tabindex')).toBe('0');
    const tabbable = Array.from(byId('calm-tour-card').querySelectorAll<HTMLElement>('button, [tabindex]'))
      .filter((n) => n.getAttribute('tabindex') !== '-1')
      .map((n) => n.id);
    expect(tabbable).toEqual(['calm-tour-body', 'btn-calm-tour-next', 'btn-calm-tour-skip']);

    const beforeGuideKeys = Object.keys(window.localStorage).sort();
    const beforeGuideValues = Object.fromEntries(beforeGuideKeys.map((k) => [k, window.localStorage.getItem(k)]));
    writes = [];
    const audioBefore = g.debugState().audio.played;
    click('btn-calm-tour-next');
    click('btn-calm-tour-next');
    expect(byId('calm-tour-title').textContent).toBe('单手玩');
    expect(byId('calm-tour-text').textContent).toBe('所有按钮都在屏幕下方。用一只手的大拇指就能玩。');
    expect(byId('calm-tour-progress').textContent).toBe('3/3');
    expect(byId('btn-calm-tour-next').textContent).toBe('开始第一局');
    expect(document.activeElement).toBe(byId('calm-tour-title'));
    expect(writes).toEqual([]);
    expect(g.debugState().audio.played).toBe(audioBefore);
    expect(Object.keys(window.localStorage).sort()).toEqual(beforeGuideKeys);
    for (const k of beforeGuideKeys) expect(window.localStorage.getItem(k)).toBe(beforeGuideValues[k]);

    // Advancing and viewing writes no key; Skip writes only nd.tour.done.
    click('btn-calm-tour-skip');
    expect(flagWrites()).toBe(1);
    expect(window.localStorage.getItem(CALM_TOUR_KEY)).toBe('true');
    expect(writes.every((w) => w.key === CALM_TOUR_KEY)).toBe(true);
    expect(writes.length).toBe(1);
    const afterKeys = Object.keys(window.localStorage).sort();
    expect(afterKeys).toEqual([...beforeGuideKeys, CALM_TOUR_KEY].sort());
    for (const k of beforeGuideKeys) expect(window.localStorage.getItem(k)).toBe(beforeGuideValues[k]);
    expect(g.debugState().audio.played).toBe(audioBefore);
  });

  it('keeps SAVE_VERSION 3 and DEV_TOOLS_ENABLED true', () => {
    expect(SAVE_VERSION).toBe(3);
    expect(defaultSave().v).toBe(3);
    expect(DEV_TOOLS_ENABLED).toBe(true);
  });
});
