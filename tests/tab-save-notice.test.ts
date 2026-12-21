import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Game } from '../src/game/game';
import { SaveStore, mergeSaves, defaultSave } from '../src/game/save';
import { ND_KEYS } from '../src/game/meta';
import {
  TAB_SAVE_NOTICE_COPY,
  TAB_SAVE_NOTICE_HELP_ID,
  TAB_SAVE_NOTICE_SESSION,
} from '../src/pwa/tabSaveNotice';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const PWA_CSS = readFileSync(path.join(ROOT, 'src', 'pwa.css'), 'utf8');
const NOTICE_SRC = readFileSync(path.join(ROOT, 'src', 'pwa', 'tabSaveNotice.ts'), 'utf8');
const BODY = HTML.match(/<body[^>]*>([\s\S]*?)<\/body>/)?.[1] ?? '';
const MARKUP = BODY.replace(/<script[\s\S]*?<\/script>/g, '');

let game: Game | null = null;

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
}

function stubMatchMedia(options: { standalone?: boolean; reduceMotion?: boolean } = {}): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches:
      (options.standalone === true && /display-mode:\s*standalone/.test(query)) ||
      (options.reduceMotion === true && /prefers-reduced-motion:\s*reduce/.test(query)),
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent() {
      return false;
    },
  }));
}

function stubEnvironment(): void {
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
    unobserve() {}
  });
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

/** Mount one browser-tab session. The tour is marked done so the menu is immediate. */
function mountTabSession(options: { standalone?: boolean; reduceMotion?: boolean } = {}): Game {
  disposeGame();
  stubMatchMedia({ standalone: options.standalone, reduceMotion: options.reduceMotion });
  document.body.innerHTML = MARKUP;
  window.localStorage.setItem(ND_KEYS.seenIntro, 'true');
  window.localStorage.setItem('nd.tour.done', '1');
  game = new Game();
  return game;
}

function seedFirstTwoTabSessions(): void {
  window.localStorage.clear();
  mountTabSession();
  mountTabSession();
  expect(game!.debugState().screen).toBe('menu');
  expect(byId('tab-save-notice').hidden).toBe(true);
  expect(JSON.parse(window.localStorage.getItem('neonDodge.save') ?? '{}').tabSessions).toBe(2);
}

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  document.body.innerHTML = '';
  stubEnvironment();
});

afterEach(() => {
  disposeGame();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('browser-tab week-save notice', () => {
  it('shows only on the third tab session, once, and keeps the flag in the save', () => {
    seedFirstTwoTabSessions();

    const third = mountTabSession();
    expect(third.debugState().screen).toBe('menu');
    const notice = byId('tab-save-notice');
    expect(notice.hidden).toBe(false);
    expect(notice.textContent).toContain(TAB_SAVE_NOTICE_COPY.en.lead);
    expect(notice.textContent).toContain(TAB_SAVE_NOTICE_COPY.en.step);
    expect(notice.textContent).toContain(TAB_SAVE_NOTICE_COPY.zh.lead);
    expect(notice.textContent).toContain(TAB_SAVE_NOTICE_COPY.zh.step);
    const link = notice.querySelector<HTMLAnchorElement>('.tab-save-notice__link');
    expect(link?.getAttribute('href')).toBe(`#${TAB_SAVE_NOTICE_HELP_ID}`);
    expect(third.debugState().save.tabSessions).toBe(TAB_SAVE_NOTICE_SESSION);
    expect(third.debugState().save.tabSaveNoticeSeen).toBe(true);
    const stored = JSON.parse(window.localStorage.getItem('neonDodge.save') ?? '{}') as {
      tabSaveNoticeSeen?: boolean;
    };
    const backup = JSON.parse(window.localStorage.getItem('neonDodge.save.backup') ?? '{}') as {
      tabSaveNoticeSeen?: boolean;
    };
    expect(stored.tabSaveNoticeSeen).toBe(true);
    expect(backup.tabSaveNoticeSeen).toBe(true);

    // Reload: the flag survives in the save and the notice never returns.
    const fourth = mountTabSession();
    expect(fourth.debugState().screen).toBe('menu');
    expect(fourth.debugState().save.tabSaveNoticeSeen).toBe(true);
    expect(byId('tab-save-notice').hidden).toBe(true);
  }, 30000);

  it('never shows in standalone, from navigator.standalone or display-mode standalone', () => {
    seedFirstTwoTabSessions();

    const displayMode = mountTabSession({ standalone: true });
    expect(byId('tab-save-notice').hidden).toBe(true);
    expect(displayMode.debugState().save.tabSaveNoticeSeen).toBe(false);
    expect(displayMode.debugState().save.tabSessions).toBe(2);

    Object.defineProperty(window.navigator, 'standalone', { value: true, configurable: true });
    try {
      const navigatorStandalone = mountTabSession();
      expect(byId('tab-save-notice').hidden).toBe(true);
      expect(navigatorStandalone.debugState().save.tabSaveNoticeSeen).toBe(false);
      expect(navigatorStandalone.debugState().save.tabSessions).toBe(2);
    } finally {
      Object.defineProperty(window.navigator, 'standalone', { value: false, configurable: true });
    }

    // The next real tab session is the third tab session and shows the notice once.
    const thirdTab = mountTabSession();
    expect(byId('tab-save-notice').hidden).toBe(false);
    expect(thirdTab.debugState().save.tabSaveNoticeSeen).toBe(true);
  }, 30000);

  it('links the line to the add-to-home-screen text in the existing Help page', () => {
    seedFirstTwoTabSessions();
    const third = mountTabSession();
    const notice = byId('tab-save-notice');
    expect(notice.hidden).toBe(false);
    const helpText = byId('help-add-to-home');
    expect(helpText.textContent).toContain('Tap Share, then Add to Home Screen.');
    expect(helpText.textContent).toContain('点“分享”，再点“添加到主屏幕”。');

    const link = notice.querySelector<HTMLAnchorElement>('.tab-save-notice__link');
    expect(link).not.toBeNull();
    link!.click();
    expect(third.debugState().screen).toBe('settings');
    expect(byId('help-sheet').hidden).toBe(false);
    expect(byId('help-sheet').classList.contains('is-open')).toBe(true);
    expect(document.activeElement?.id).toBe(TAB_SAVE_NOTICE_HELP_ID);
    expect(byId('btn-help-back-topics').hidden).toBe(false);
  });

  it('keeps the line quiet with Reduce Motion and Calm Play on, and carries placeholder approval copy', () => {
    window.localStorage.clear();
    mountTabSession();
    mountTabSession();
    const seed = new SaveStore();
    seed.mergeWrite({ reduceMotion: true, calmPlay: true });
    window.localStorage.setItem('nd.calmPlay', 'true');

    const third = mountTabSession({ reduceMotion: true });
    expect(byId('tab-save-notice').hidden).toBe(false);
    expect(third.debugState().save.reduceMotion).toBe(true);
    expect(third.debugState().save.calmPlay).toBe(true);
    expect(byId('app').dataset.reduceMotion).toBe('true');
    expect(byId('app').dataset.calm).toBe('true');

    // Static by default and in both calm paths, so nothing moves when Reduce Motion is on.
    const baseRule = PWA_CSS.match(/\.tab-save-notice\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(baseRule).toMatch(/animation:\s*none !important/);
    expect(baseRule).toMatch(/transition:\s*none !important/);
    expect(PWA_CSS).toMatch(/@media \(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.tab-save-notice[\s\S]*?animation:\s*none !important/);
    expect(PWA_CSS).toMatch(/#app\[data-reduce-motion='true'\] \.tab-save-notice/);
    expect(PWA_CSS).toMatch(/#app\[data-calm='true'\] \.tab-save-notice/);
    expect(PWA_CSS).toMatch(/html:not\(\[lang\^='zh'\]\) \.tab-save-notice__zh/);
    expect(PWA_CSS).toMatch(/html\[lang\^='zh'\] \.tab-save-notice__en/);

    // The EN and ZH words are clearly marked as placeholders that RIGBY must approve.
    expect(NOTICE_SRC).toMatch(/PLACEHOLDER WORDS:/);
    expect(NOTICE_SRC).toMatch(/RIGBY must approve the final English and Chinese wording/);
    expect(TAB_SAVE_NOTICE_COPY.en.lead).toBe('Progress can be lost if the game is not opened for a week.');
    expect(TAB_SAVE_NOTICE_COPY.zh.lead).toBe('如果一周不打开游戏，进度可能会丢失。');
  });

  it('merges the saved notice flag one-way and keeps it through a reset', () => {
    const seen = { ...defaultSave(), tabSaveNoticeSeen: true, tabSessions: 5 };
    const fresh = defaultSave();
    expect(mergeSaves(seen, fresh).tabSaveNoticeSeen).toBe(true);
    expect(mergeSaves(fresh, seen).tabSaveNoticeSeen).toBe(true);
    expect(mergeSaves(fresh, seen).tabSessions).toBe(5);
    expect(mergeSaves(seen, fresh).tabSaveNoticeSeen).toBe(true);
  });
});
