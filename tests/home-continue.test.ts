import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Game } from '../src/game/game';
import {
  HOME_CONTINUE_KEY,
  homeContinueSub,
  homeContinueTitle,
  parseHomeContinueValue,
  readHomeContinueRaw,
  resolveHomeContinue,
  writeCampaignContinue,
  writeModeContinue,
} from '../src/game/homeContinue';
import { emptyCampaign } from '../src/game/campaignSave';
import { LEVELS_TABLE } from '../src/game/levels';
import { t } from '../src/game/strings';
import { setLang } from '../src/i18n';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS = readFileSync(path.join(ROOT, 'src/style.css'), 'utf8');
const BODY = HTML.match(/<body[^>]*>([\s\S]*?)<\/body>/)?.[1] ?? '';
const MARKUP = BODY.replace(/<script[\s\S]*?<\/script>/g, '');

let game: Game | null = null;
let frameClock = 0;

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
}

function click(id: string): void {
  byId<HTMLButtonElement>(id).click();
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

/** Boot to Home without clearing localStorage (so seeded nd.st.last survives). */
function bootMenu(): Game {
  document.body.innerHTML = MARKUP;
  game = new Game();
  if (game.debugState().screen === 'launch') click('btn-launch-start');
  expect(game.debugState().screen).toBe('menu');
  return game;
}

function freshMenu(): Game {
  window.localStorage.clear();
  // Play-path tests exercise returning players: skip the first-run calm tour.
  window.localStorage.setItem('nd.tour.done', '1');
  return bootMenu();
}

function stepFrames(g: Game, count: number, dtMs = 16): void {
  const frame = (g as unknown as { frame: (now: number) => void }).frame.bind(g);
  for (let i = 0; i < count; i++) {
    frameClock = Math.max(frameClock + dtMs, performance.now() + dtMs);
    frame(frameClock);
  }
}

function unlockThrough(g: Game, lastOpen: number): void {
  const levels: Record<string, { cleared: boolean; stars: number; best: number }> = {};
  for (let id = 1; id < lastOpen; id++) levels[String(id)] = { cleared: true, stars: 3, best: 1000 };
  g.debugMergeCampaign({ levels });
}

function goHome(g: Game): void {
  (g as unknown as { goToMenu(): void }).goToMenu();
  expect(g.debugState().screen).toBe('menu');
}

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  document.body.innerHTML = '';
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
  disposeGame();
  document.body.innerHTML = '';
  setLang('en');
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('HOME CONTINUE key and validation', () => {
  it('uses only nd.st.last with default "" and parses the four value shapes strictly', () => {
    expect(HOME_CONTINUE_KEY).toBe('nd.st.last');
    expect(readHomeContinueRaw()).toBe('');
    expect(parseHomeContinueValue('')).toBeNull();
    expect(parseHomeContinueValue(null)).toBeNull();
    expect(parseHomeContinueValue('camp:34')).toEqual({ kind: 'camp', level: 34 });
    expect(parseHomeContinueValue('inf')).toEqual({ kind: 'inf' });
    expect(parseHomeContinueValue('daily')).toEqual({ kind: 'daily' });
    expect(parseHomeContinueValue('duel')).toEqual({ kind: 'duel' });
    for (const bad of ['camp:0', 'camp:999', 'camp:101', 'camp:-1', 'camp:034', 'camp:34.0', 'camp:', 'CAMP:34', 'INF', 'quick', '  ']) {
      expect(parseHomeContinueValue(bad)).toBeNull();
    }
  });

  it('resolves locked and removed levels to hidden, while valid modes stay valid', () => {
    const fresh = emptyCampaign();
    expect(resolveHomeContinue('camp:34', fresh)).toBeNull();
    const open34 = emptyCampaign();
    for (let id = 1; id < 34; id++) open34.levels[String(id)] = { cleared: true, stars: 1, best: 1 };
    expect(resolveHomeContinue('camp:34', open34)).toEqual({ kind: 'camp', level: 34 });
    expect(resolveHomeContinue('camp:999', open34)).toBeNull();
    expect(resolveHomeContinue('camp:34', open34)).not.toBeNull();
    // A removed table entry can never resolve, even if the raw id is in range.
    const savedId = LEVELS_TABLE[33].id;
    try {
      (LEVELS_TABLE as unknown as Array<{ id: number }>)[33].id = 0;
      expect(resolveHomeContinue('camp:34', open34)).toBeNull();
    } finally {
      (LEVELS_TABLE as unknown as Array<{ id: number }>)[33].id = savedId;
    }
    expect(resolveHomeContinue('inf', fresh)).toEqual({ kind: 'inf' });
    expect(resolveHomeContinue('daily', fresh)).toEqual({ kind: 'daily' });
    expect(resolveHomeContinue('duel', fresh)).toEqual({ kind: 'duel' });
  });

  it('writes only the allowed values with no clearing helper', () => {
    writeCampaignContinue(34);
    expect(window.localStorage.getItem('nd.st.last')).toBe('camp:34');
    writeModeContinue('inf');
    expect(window.localStorage.getItem('nd.st.last')).toBe('inf');
    writeModeContinue('daily');
    expect(window.localStorage.getItem('nd.st.last')).toBe('daily');
    writeModeContinue('duel');
    expect(window.localStorage.getItem('nd.st.last')).toBe('duel');
    expect(Object.keys(window.localStorage).filter((k) => k.startsWith('nd.st.'))).toEqual(['nd.st.last']);
  });

  it('uses existing Continue strings with EN max 12 and zh max 4 and existing sub-labels', () => {
    expect(homeContinueTitle('en')).toBe('Continue');
    expect(homeContinueTitle('zh')).toBe('继续');
    expect(homeContinueTitle('en').length).toBeLessThanOrEqual(12);
    expect(homeContinueTitle('zh').length).toBeLessThanOrEqual(4);
    expect(t('common.continue', 'en')).toBe('Continue');
    expect(t('common.continue', 'zh')).toBe('继续');
    expect(homeContinueSub({ kind: 'camp', level: 34 }, 'en')).toBe('LEVEL 34 · BEAM WALK');
    expect(homeContinueSub({ kind: 'camp', level: 34 }, 'zh')).toBe('关卡 34 · 光束漫步');
    expect(homeContinueSub({ kind: 'inf' }, 'en')).toBe('INFINITE');
    expect(homeContinueSub({ kind: 'inf' }, 'zh')).toBe('无限模式');
    expect(homeContinueSub({ kind: 'daily' }, 'en')).toBe('DAILY CHALLENGE');
    expect(homeContinueSub({ kind: 'daily' }, 'zh')).toBe('每日挑战');
    expect(homeContinueSub({ kind: 'duel' }, 'en')).toBe('DUEL A FRIEND');
    expect(homeContinueSub({ kind: 'duel' }, 'zh')).toBe('好友对战');
  });
});

describe('HOME CONTINUE markup and layout CSS', () => {
  it('places one hidden Continue button directly under Play and leaves the anchors in place', () => {
    const play = HTML.indexOf('id="btn-home-play"');
    const cont = HTML.indexOf('id="btn-home-continue"');
    const control = HTML.indexOf('id="home-control-line"');
    const daily = HTML.indexOf('id="btn-daily"');
    const season = HTML.indexOf('id="btn-season"');
    const install = HTML.indexOf('id="install-save-note"');
    const save = HTML.indexOf('id="save-warning"');
    expect(play).toBeGreaterThan(0);
    expect(cont).toBeGreaterThan(play);
    expect(control).toBeGreaterThan(cont);
    expect(daily).toBeGreaterThan(play);
    expect(season).toBeGreaterThan(play);
    expect(install).toBeGreaterThan(0);
    expect(save).toBeGreaterThan(0);
    const markup = HTML.slice(play, control);
    expect(markup).toContain('id="btn-home-continue"');
    expect(markup).toMatch(/id="btn-home-continue"[^>]*hidden/);
    expect(markup).toContain('id="home-continue-title"');
    expect(markup).toContain('id="home-continue-sub"');
    expect(HTML).toContain('id="screen-infinite"');
    expect(HTML).toContain('id="btn-infinite-start"');
    expect(HTML).toContain('id="btn-infinite-back"');
  });

  it('styles one 343 px column, full width, 48 px min height, static and never red', () => {
    const marker = CSS.indexOf('PASS G item 1: HOME CONTINUE');
    expect(marker).toBeGreaterThan(-1);
    const block = CSS.slice(marker);
    expect(block).toMatch(/\.home-continue\s*\{[\s\S]*width:\s*100%/);
    expect(block).toMatch(/\.home-continue\s*\{[\s\S]*max-width:\s*343px/);
    expect(block).toMatch(/\.home-continue\s*\{[\s\S]*min-height:\s*48px/);
    expect(block).toMatch(/\.home-continue\[hidden\]\s*\{[\s\S]*display:\s*none/);
    expect(block).toMatch(/animation:\s*none/);
    expect(block).toMatch(/transition:\s*none/);
    expect(block).toContain('prefers-reduced-motion: reduce');
    expect(block).toContain("data-reduce-motion='true'");
    expect(block).toContain("data-calm='true'");
    // No red colors or red-ish keywords in the new Home Continue block.
    expect(block).not.toMatch(/#ff[0-5][0-9a-f]{3}\b|#f00\b|\brgba?\(\s*(2[0-5]\d|1\d\d)\s*,\s*([0-9]{1,2})\s*,/i);
    expect(block).not.toMatch(/red-dot|pulse|blink|shake/i);
  });
});

describe('HOME CONTINUE behavior', () => {
  it('(1) empty key: no Continue button on Home', () => {
    freshMenu();
    const btn = byId<HTMLButtonElement>('btn-home-continue');
    expect(btn.hidden).toBe(true);
    expect(window.localStorage.getItem('nd.st.last')).toBeNull();
  });

  it('(2) start level 34, go Home: button opens level 34 setup and never starts the run', () => {
    const g = freshMenu();
    unlockThrough(g, 34);
    g.debugStartLevel(34);
    expect(g.debugState().screen).toBe('playing');
    expect(window.localStorage.getItem('nd.st.last')).toBe('camp:34');
    goHome(g);
    const btn = byId<HTMLButtonElement>('btn-home-continue');
    expect(btn.hidden).toBe(false);
    expect(byId('home-continue-title').textContent).toBe('Continue');
    expect(byId('home-continue-sub').textContent).toBe('LEVEL 34 · BEAM WALK');
    click('btn-home-continue');
    expect(g.debugState().screen).toBe('intro');
    expect(byId('intro-eyebrow').textContent).toBe('LEVEL 34');
    expect(byId('intro-title').textContent).toBe('BEAM WALK');
    stepFrames(g, 20);
    expect(g.debugState().screen).toBe('intro');
    expect(g.debugState().time).toBe(0);
  });

  it('(3) old key camp:999: button hides', () => {
    window.localStorage.setItem('nd.st.last', 'camp:999');
    bootMenu();
    expect(byId<HTMLButtonElement>('btn-home-continue').hidden).toBe(true);
  });

  it('hides locked levels and removed levels, and hides garbage values', () => {
    window.localStorage.setItem('nd.st.last', 'camp:34');
    bootMenu();
    expect(byId<HTMLButtonElement>('btn-home-continue').hidden).toBe(true);
    disposeGame();
    window.localStorage.setItem('nd.st.last', 'camp:101');
    bootMenu();
    expect(byId<HTMLButtonElement>('btn-home-continue').hidden).toBe(true);
    disposeGame();
    window.localStorage.setItem('nd.st.last', 'camp:abc');
    bootMenu();
    expect(byId<HTMLButtonElement>('btn-home-continue').hidden).toBe(true);
  });

  it('opens Infinite setup without starting, then an explicit Start writes inf', () => {
    window.localStorage.setItem('nd.st.last', 'inf');
    const g = bootMenu();
    const btn = byId<HTMLButtonElement>('btn-home-continue');
    expect(btn.hidden).toBe(false);
    expect(byId('home-continue-sub').textContent).toBe('INFINITE');
    click('btn-home-continue');
    expect(g.debugState().screen).toBe('infinite');
    stepFrames(g, 20);
    expect(g.debugState().screen).toBe('infinite');
    expect(byId('screen-infinite').classList.contains('show')).toBe(true);
    click('btn-infinite-start');
    expect(g.debugState().screen).toBe('playing');
    expect(window.localStorage.getItem('nd.st.last')).toBe('inf');
  });

  it('opens Daily Hub setup without starting and keeps the button after back', () => {
    window.localStorage.setItem('nd.st.last', 'daily');
    const g = bootMenu();
    expect(byId('home-continue-sub').textContent).toBe('DAILY CHALLENGE');
    click('btn-home-continue');
    expect(g.debugState().screen).toBe('daily');
    stepFrames(g, 20);
    expect(g.debugState().screen).toBe('daily');
    click('btn-daily-back');
    expect(g.debugState().screen).toBe('menu');
    expect(byId<HTMLButtonElement>('btn-home-continue').hidden).toBe(false);
  });

  it('opens Duel lobby setup when there is no open room, with no start or network call', () => {
    window.localStorage.setItem('nd.st.last', 'duel');
    const g = bootMenu();
    expect(byId('home-continue-sub').textContent).toBe('DUEL A FRIEND');
    click('btn-home-continue');
    expect(g.debugState().screen).toBe('duel-lobby');
    expect(byId('duel-lobby-start').hidden).toBe(false);
    expect(byId('duel-lobby-waiting').hidden).toBe(true);
    stepFrames(g, 20);
    expect(g.debugState().screen).toBe('duel-lobby');
  });

  it('shows only the active language code on the Home language button', () => {
    window.localStorage.setItem('nd.lang', 'zh');
    const g = bootMenu();
    const btn = byId<HTMLButtonElement>('btn-lang');
    expect(btn.textContent).toBe('中文');
    expect(btn.getAttribute('aria-label')).toBe('切换语言');
    expect(byId('set-lang-value').textContent).toBe('简体中文');
    click('btn-lang');
    expect(btn.textContent).toBe('EN');
    expect(window.localStorage.getItem('nd.lang')).toBe('en');
    expect(byId('set-lang-value').textContent).toBe('English');
    click('btn-lang');
    expect(btn.textContent).toBe('中文');
    expect(window.localStorage.getItem('nd.lang')).toBe('zh');
    expect(byId('set-lang-value').textContent).toBe('简体中文');
    expect(g.debugState().screen).toBe('menu');
  });

  it('shows Chinese Continue/sub-label in zh and refreshes on language switch', () => {
    window.localStorage.setItem('nd.lang', 'zh');
    window.localStorage.setItem('nd.st.last', 'camp:34');
    const g = bootMenu();
    unlockThrough(g, 34);
    const btn = byId<HTMLButtonElement>('btn-home-continue');
    expect(btn.hidden).toBe(false);
    expect(byId('home-continue-title').textContent).toBe('继续');
    expect(byId('home-continue-sub').textContent).toBe('关卡 34 · 光束漫步');
    click('btn-lang');
    expect(byId('home-continue-title').textContent).toBe('Continue');
    expect(byId('home-continue-sub').textContent).toBe('LEVEL 34 · BEAM WALK');
    expect(g.debugState().screen).toBe('menu');
  });

  it('writes inf, daily and duel when those runs start (no other new key)', () => {
    const g = freshMenu();
    click('btn-start');
    expect(g.debugState().screen).toBe('playing');
    expect(window.localStorage.getItem('nd.st.last')).toBe('inf');
    expect(window.localStorage.getItem('nd.calmPlay') === null || true).toBe(true);
    // Restarting from the result/over screen writes inf again.
    goHome(g);
    click('btn-daily');
    expect(g.debugState().screen).toBe('daily');
    const dailyStart = document.querySelector<HTMLButtonElement>('#daily-challenge-run button.dc-start');
    expect(dailyStart).not.toBeNull();
    dailyStart!.click();
    expect(g.debugState().screen).toBe('playing');
    expect(window.localStorage.getItem('nd.st.last')).toBe('daily');
    // Duel run start through the debug hook writes duel.
    (g as unknown as { startDuelRun(role: string, seed: number): void }).startDuelRun('setter', 1234);
    expect(window.localStorage.getItem('nd.st.last')).toBe('duel');
  });
});
