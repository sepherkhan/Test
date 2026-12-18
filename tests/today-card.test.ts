import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { DEV_TOOLS_ENABLED } from '../src/config/flags';
import { SAVE_VERSION } from '../src/game/save';
import { Game } from '../src/game/game';
import { setLang } from '../src/i18n';
import { t } from '../src/game/strings';
import {
  TODAY_CARD_READ_KEYS,
  readTodayCard,
  todayCardCopy,
  type TodayCardStorage,
} from '../src/game/todayCard';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS = readFileSync(path.join(ROOT, 'src/style.css'), 'utf8');
const TODAY_CARD_SOURCE = readFileSync(path.join(ROOT, 'src/game/todayCard.ts'), 'utf8');
const BODY = HTML.match(/<body[^>]*>([\s\S]*?)<\/body>/)?.[1] ?? '';
const MARKUP = BODY.replace(/<script[\s\S]*?<\/script>/g, '');
const TODAY = '2026-12-18';
const YESTERDAY = '2026-12-17';
const TOMORROW = '2026-12-19';

const CSS_START = CSS.indexOf('PASS K item 3: TODAY CARD');
const CARD_CSS = CSS.slice(CSS_START);

class MemoryStorage implements TodayCardStorage {
  readonly map = new Map<string, string>();
  readonly reads: string[] = [];
  writes = 0;
  getItem(key: string): string | null {
    this.reads.push(key);
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.writes++;
    this.map.set(key, String(value));
  }
}

function make(entries: Record<string, string> = {}): MemoryStorage {
  const storage = new MemoryStorage();
  for (const [key, value] of Object.entries(entries)) storage.setItem(key, value);
  storage.writes = 0;
  return storage;
}

function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

let game: Game | null = null;

function click(id: string): void {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  (el as HTMLElement).click();
}

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
}

function card(): HTMLElement {
  return byId('today-card');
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
  document.body.innerHTML = MARKUP;
  game = new Game();
  if (game.debugState().screen === 'launch') click('btn-launch-start');
  expect(game.debugState().screen).toBe('menu');
  return game;
}

function snapStorage(): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i);
    if (key !== null) out[key] = window.localStorage.getItem(key) ?? '';
  }
  return out;
}

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  document.body.innerHTML = '';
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
      },
      { get: (target, prop) => (prop in target ? target[prop as keyof typeof target] : noop), set: () => true },
    ) as unknown as CanvasRenderingContext2D;
  });
});

afterEach(() => {
  disposeGame();
  setLang('en');
  window.localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Today card: read-only state', () => {
  it('reads only the six named keys and never writes on read', () => {
    expect(TODAY_CARD_READ_KEYS).toEqual({
      dailyDay: 'nd.dcday',
      dailyBest: 'nd.dcbest',
      loginDay: 'nd.st.loginDay',
      loginLastClaim: 'nd.st.loginLastClaim',
      quietHub: 'nd.set.quietHub',
      tourDone: 'nd.tour.done',
    });
    const storage = make({
      'nd.tour.done': '1',
      'nd.set.quietHub': 'false',
      'nd.dcday': `${TODAY}|2`,
      'nd.dcbest': '1234',
      'nd.st.loginDay': '3',
      'nd.st.loginLastClaim': YESTERDAY,
      'nd.wgoal': '{"runs":2}',
    });
    const view = readTodayCard(TODAY, storage);
    expect(storage.writes, 'reading writes no key').toBe(0);
    expect(storage.reads.slice().sort()).toEqual(Object.values(TODAY_CARD_READ_KEYS).sort());
    expect(storage.reads).not.toContain('nd.wgoal');
    expect(view).toMatchObject({ visible: true, daily: { kind: 'best', best: 1234 }, login: { kind: 'day', day: 3 } });
  });

  it('hide rules: quietHub true hides, tour.done not true hides; all quiet/tour combinations', () => {
    const base = { 'nd.dcday': `${TODAY}|0` };
    for (const tour of ['1', 'true', 'yes']) {
      expect(readTodayCard(TODAY, make({ ...base, 'nd.tour.done': tour, 'nd.set.quietHub': 'false' })).visible).toBe(true);
    }
    for (const tour of [undefined, '', '0', 'no', 'done', ' TRUE ']) {
      const entries: Record<string, string> = { ...base };
      if (tour !== undefined) entries['nd.tour.done'] = tour;
      expect(readTodayCard(TODAY, make(entries)).visible, `tour=${tour}`).toBe(false);
    }
    for (const quiet of ['true', '1', 'on', ' TRUE ']) {
      expect(
        readTodayCard(TODAY, make({ ...base, 'nd.tour.done': '1', 'nd.set.quietHub': quiet })).visible,
        `quiet=${quiet}`,
      ).toBe(false);
    }
    for (const quiet of [undefined, 'false', '0', 'off', 'no']) {
      const entries: Record<string, string> = { ...base, 'nd.tour.done': '1' };
      if (quiet !== undefined) entries['nd.set.quietHub'] = quiet;
      expect(readTodayCard(TODAY, make(entries)).visible, `quiet=${quiet}`).toBe(true);
    }
  });

  it('Daily state: not played, real best, tries done and calm default for missing/bad data', () => {
    const withDay = (day?: string, best?: string) => {
      const entries: Record<string, string> = { 'nd.tour.done': '1' };
      if (day !== undefined) entries['nd.dcday'] = day;
      if (best !== undefined) entries['nd.dcbest'] = best;
      return readTodayCard(TODAY, make(entries)).daily;
    };

    expect(withDay(undefined, undefined)).toEqual({ kind: 'default', best: null, triesUsed: 0, done: false });
    expect(withDay('bad', '100')).toEqual({ kind: 'default', best: null, triesUsed: 0, done: false });
    expect(withDay('2026-02-30|1', '100')).toEqual({ kind: 'default', best: null, triesUsed: 0, done: false });
    expect(withDay(`${TODAY}|4`, '100')).toEqual({ kind: 'default', best: null, triesUsed: 0, done: false });
    expect(withDay(`${TODAY}|0`)).toEqual({ kind: 'not-played', best: null, triesUsed: 0, done: false });
    expect(withDay(`${YESTERDAY}|2`, '900')).toEqual({ kind: 'not-played', best: null, triesUsed: 0, done: false });
    expect(withDay(`${TOMORROW}|2`, '900')).toEqual({ kind: 'not-played', best: null, triesUsed: 0, done: false });
    expect(withDay(`${TODAY}|1`, '0')).toEqual({ kind: 'best', best: 0, triesUsed: 1, done: false });
    expect(withDay(`${TODAY}|2`, '1234')).toEqual({ kind: 'best', best: 1234, triesUsed: 2, done: false });
    expect(withDay(`${TODAY}|3`, '900')).toEqual({ kind: 'best', best: 900, triesUsed: 3, done: true });
    // Played today but the best key is missing or malformed: calm default, not a fake 0.
    expect(withDay(`${TODAY}|1`, undefined)).toEqual({ kind: 'default', best: null, triesUsed: 1, done: false });
    expect(withDay(`${TODAY}|1`, 'nope')).toEqual({ kind: 'default', best: null, triesUsed: 1, done: false });
  });

  it('7-Day Login state: real day, claimed today, calm default; no streak or countdown data', () => {
    const withLogin = (day?: string, claim?: string) => {
      const entries: Record<string, string> = { 'nd.tour.done': '1' };
      if (day !== undefined) entries['nd.st.loginDay'] = day;
      if (claim !== undefined) entries['nd.st.loginLastClaim'] = claim;
      return readTodayCard(TODAY, make(entries)).login;
    };

    expect(withLogin(undefined, undefined)).toEqual({ kind: 'default', day: null });
    expect(withLogin('0', YESTERDAY)).toEqual({ kind: 'default', day: null });
    expect(withLogin('8', YESTERDAY)).toEqual({ kind: 'default', day: null });
    expect(withLogin('abc', YESTERDAY)).toEqual({ kind: 'default', day: null });
    expect(withLogin('', YESTERDAY)).toEqual({ kind: 'default', day: null });
    expect(withLogin('1', YESTERDAY)).toEqual({ kind: 'day', day: 1 });
    expect(withLogin('7', '')).toEqual({ kind: 'day', day: 7 });
    expect(withLogin('3', TODAY)).toEqual({ kind: 'claimed', day: 3 });
    expect(withLogin('3', ` ${TODAY} `)).toEqual({ kind: 'claimed', day: 3 });
    expect(withLogin(undefined, TODAY)).toEqual({ kind: 'claimed', day: null });
    expect(withLogin('4', TOMORROW)).toEqual({ kind: 'day', day: 4 });

    const view = readTodayCard(TODAY, make({ 'nd.tour.done': '1', 'nd.st.loginDay': '2', 'nd.st.loginLastClaim': YESTERDAY }));
    expect(Object.keys(view.login).sort()).toEqual(['day', 'kind']);
    expect(JSON.stringify(view)).not.toMatch(/streak|countdown|reset|timer/i);
  });
});

describe('Today card: exact copy, markup and styles', () => {
  const kinds = {
    notPlayed: readTodayCard(TODAY, make({ 'nd.tour.done': '1', 'nd.dcday': `${TODAY}|0`, 'nd.st.loginDay': '3' })),
    best: readTodayCard(TODAY, make({ 'nd.tour.done': '1', 'nd.dcday': `${TODAY}|1`, 'nd.dcbest': '420', 'nd.st.loginDay': '3', 'nd.st.loginLastClaim': TODAY })),
    calm: readTodayCard(TODAY, make({ 'nd.tour.done': '1' })),
  };

  it('uses the exact EN and zh copy from the brief', () => {
    expect(todayCardCopy(kinds.notPlayed, 'en')).toEqual({
      title: 'Today',
      daily: 'Daily Challenge: not played yet',
      login: '7-Day Login: day 3',
      play: 'Play Daily Challenge',
      ariaLabel: 'Today card',
    });
    expect(todayCardCopy(kinds.notPlayed, 'zh')).toEqual({
      title: '今日',
      daily: '每日挑战：今日未玩',
      login: '7 日登录：第 3 天',
      play: '开始每日挑战',
      ariaLabel: '今日卡片',
    });
    expect(todayCardCopy(kinds.best, 'en')).toMatchObject({
      daily: 'Daily Challenge: best 420',
      login: '7-Day Login: claimed today',
    });
    expect(todayCardCopy(kinds.best, 'zh')).toMatchObject({
      daily: '每日挑战：最佳 420',
      login: '7 日登录：今日已领取',
    });
    expect(todayCardCopy(kinds.calm, 'en')).toMatchObject({
      daily: 'Daily Challenge: ready when you are',
      login: '7-Day Login: open Daily Hub to check',
    });
    expect(todayCardCopy(kinds.calm, 'zh')).toMatchObject({
      daily: '每日挑战：随时可玩',
      login: '7 日登录：打开每日中心查看',
    });
    for (const copy of [todayCardCopy(kinds.notPlayed, 'en'), todayCardCopy(kinds.notPlayed, 'zh')]) {
      expect(JSON.stringify(copy)).not.toMatch(/weekly|周目标|30/i);
    }
  });

  it('sits after the backup reminder and mode cards, keeps mode cards first, and has one button', () => {
    const doc = new DOMParser().parseFromString(HTML, 'text/html');
    const menu = doc.querySelector('#screen-menu .menu')!;
    const children = Array.from(menu.children);
    const backupIndex = children.findIndex((el) => el.id === 'backup-reminder');
    const modeIndex = children.findIndex((el) => el.classList.contains('mode-cards'));
    const todayIndex = children.findIndex((el) => el.id === 'today-card');
    const bottomIndex = children.findIndex((el) => el.classList.contains('menu-bottom'));
    expect(backupIndex).toBeGreaterThanOrEqual(0);
    expect(modeIndex).toBeGreaterThan(backupIndex);
    expect(todayIndex).toBeGreaterThan(modeIndex);
    expect(bottomIndex).toBeGreaterThan(todayIndex);
    // Existing cards were not removed or reordered.
    expect(children[backupIndex].id).toBe('backup-reminder');
    expect(children[modeIndex].querySelectorAll('.mode-card, .mode-card-quick')).toHaveLength(4);
    expect(children[backupIndex].hidden).toBe(true);

    const el = doc.querySelector('#today-card')!;
    expect(el.hidden).toBe(true);
    expect(el.getAttribute('aria-label')).toBe('Today card');
    expect(el.querySelectorAll('button')).toHaveLength(1);
    expect(el.querySelectorAll('a, svg, img, picture')).toHaveLength(0);
    expect(el.querySelector('#today-card-title')?.textContent).toBe('Today');
    expect(el.querySelector('#btn-today-play')?.textContent).toBe('Play Daily Challenge');
    expect(el.textContent).not.toMatch(/Weekly|周目标|SPARKS|claim/i);
    expect(doc.querySelectorAll('#today-card #btn-today-play')).toHaveLength(1);
  });

  it('CSS: static, palette only, full width 343 / 720 cap, 16 px padding, 48 px target, wraps large text', () => {
    expect(CSS_START).toBeGreaterThan(0);
    expect(CARD_CSS).toContain('#today-card[hidden]');
    expect(CARD_CSS).toMatch(/#today-card\s*\{[\s\S]*?width:\s*min\(100%, 720px, calc\(100vw - 32px\)\);/);
    expect(CARD_CSS).toMatch(/#today-card\s*\{[\s\S]*?max-width:\s*720px;/);
    expect(CARD_CSS).toMatch(/#today-card\s*\{[\s\S]*?margin:\s*0 auto;/);
    expect(CARD_CSS).toMatch(/#today-card\s*\{[\s\S]*?padding:\s*16px 16px calc\(16px \+ env\(safe-area-inset-bottom, 0px\)\);/);
    expect(CARD_CSS).toMatch(/#today-card\s*\{[\s\S]*?flex-direction:\s*column;/);
    expect(CARD_CSS).toMatch(/#today-card \.today-card__play\s*\{[\s\S]*?min-height:\s*48px;/);
    expect(CARD_CSS).toMatch(/#today-card \.today-card__play\s*\{[\s\S]*?height:\s*auto;/);
    expect(CARD_CSS).toMatch(/#today-card \.today-card__line\s*\{[\s\S]*?white-space:\s*normal;/);
    expect(CARD_CSS).toMatch(/#today-card \.today-card__line\s*\{[\s\S]*?overflow-wrap:\s*anywhere;/);
    expect(CARD_CSS).not.toMatch(/line-clamp|text-overflow:\s*ellipsis/);
    expect(CARD_CSS).not.toMatch(/height:\s*\d+px;[\s\S]{0,30}today-card__line/);
    expect(CARD_CSS).toContain('animation: none !important;');
    expect(CARD_CSS).toContain('transition: none !important;');
    expect(CARD_CSS).toContain("data-calm='true'");
    expect(CARD_CSS).toContain("data-reduce-motion='true'");
    expect(CARD_CSS).toContain('@media (prefers-reduced-motion: reduce)');
    expect(CARD_CSS).not.toMatch(/@keyframes|animation-name|animation-delay|setInterval|setTimeout|requestAnimationFrame|countdown/i);

    const colors = new Set((CARD_CSS.match(/#[0-9a-f]{3,8}\b/gi) ?? []).map((c) => c.toUpperCase()));
    expect(colors).toEqual(new Set(['#14102E', '#F4F1FF', '#A9A3C9', '#35F2FF']));
    expect(CARD_CSS).not.toMatch(/\b(red|crimson|tomato|salmon)\b/i);
    expect(CARD_CSS).not.toMatch(/\brgba?\(\s*2[0-5]\d\s*,\s*(?:[0-9]{1,2})\s*,/i);
    expect(TODAY_CARD_SOURCE).not.toMatch(/setItem|removeItem|setInterval|setTimeout|requestAnimationFrame/);
  });

  it('keeps SAVE_VERSION 3 and DEV_TOOLS_ENABLED true', () => {
    expect(SAVE_VERSION).toBe(3);
    expect(DEV_TOOLS_ENABLED).toBe(true);
  });
});

describe('Today card: Game and Home wiring', () => {
  it('shows real Daily and Login state, switches EN/zh, and stays read-only on refresh', () => {
    const day = localToday();
    window.localStorage.setItem('nd.tour.done', '1');
    window.localStorage.setItem('nd.set.quietHub', 'false');
    window.localStorage.setItem('nd.dcday', `${day}|2`);
    window.localStorage.setItem('nd.dcbest', '4321');
    window.localStorage.setItem('nd.st.loginDay', '4');
    window.localStorage.setItem('nd.st.loginLastClaim', YESTERDAY);
    const g = bootMenu();

    expect(card().hidden).toBe(false);
    expect(byId('today-card-title').textContent).toBe('Today');
    expect(byId('today-daily').textContent).toBe('Daily Challenge: best 4321');
    expect(byId('today-login').textContent).toBe('7-Day Login: day 4');
    expect(byId('btn-today-play').textContent).toBe('Play Daily Challenge');
    expect(card().getAttribute('aria-label')).toBe('Today card');
    expect((byId('btn-today-play') as HTMLButtonElement).disabled).toBe(false);

    const before = snapStorage();
    const timerCount = vi.getTimerCount();
    const setSpy = vi.spyOn(Storage.prototype, 'setItem');
    (g as unknown as { refreshTodayCard(): void }).refreshTodayCard();
    expect(setSpy).not.toHaveBeenCalled();
    expect(snapStorage()).toEqual(before);
    expect(vi.getTimerCount()).toBe(timerCount);

    click('btn-lang');
    expect(byId('today-card-title').textContent).toBe('今日');
    expect(byId('today-daily').textContent).toBe('每日挑战：最佳 4321');
    expect(byId('today-login').textContent).toBe('7 日登录：第 4 天');
    expect(byId('btn-today-play').textContent).toBe('开始每日挑战');
    expect(card().getAttribute('aria-label')).toBe('今日卡片');

    click('btn-lang');
    expect(byId('today-daily').textContent).toBe('Daily Challenge: best 4321');
    expect(card().getAttribute('aria-label')).toBe('Today card');
  });

  it('renders not-played and calm default states from real keys', () => {
    const day = localToday();
    window.localStorage.setItem('nd.tour.done', '1');
    window.localStorage.setItem('nd.dcday', `${day}|0`);
    window.localStorage.setItem('nd.st.loginDay', '2');
    window.localStorage.setItem('nd.st.loginLastClaim', TODAY);
    bootMenu();
    expect(byId('today-daily').textContent).toBe('Daily Challenge: not played yet');
    expect(byId('today-login').textContent).toBe('7-Day Login: claimed today');

    disposeGame();
    window.localStorage.clear();
    window.localStorage.setItem('nd.tour.done', '1');
    bootMenu();
    expect(byId('today-daily').textContent).toBe('Daily Challenge: ready when you are');
    expect(byId('today-login').textContent).toBe('7-Day Login: open Daily Hub to check');
  });

  it('hides when quietHub is on or tour.done is not true; appears after the tour finishes and toggling quiet', () => {
    window.localStorage.setItem('nd.tour.done', '1');
    window.localStorage.setItem('nd.set.quietHub', 'true');
    bootMenu();
    expect(card().hidden).toBe(true);

    // QuietHub toggle in Settings refreshes the card on return to Home.
    click('btn-settings');
    click('set-quiet-hub');
    expect(window.localStorage.getItem('nd.set.quietHub')).toBe('false');
    click('btn-settings-close');
    expect(card().hidden).toBe(false);

    click('btn-settings');
    click('set-quiet-hub');
    expect(window.localStorage.getItem('nd.set.quietHub')).toBe('true');
    click('btn-settings-close');
    expect(card().hidden).toBe(true);

    disposeGame();
    window.localStorage.clear();
    bootMenu();
    expect(window.localStorage.getItem('nd.tour.done')).toBeNull();
    expect(card().hidden).toBe(true);
    (game as unknown as { finishCalmTour(): void }).finishCalmTour();
    expect(window.localStorage.getItem('nd.tour.done')).toBe('1');
    expect(card().hidden).toBe(false);
  });

  it('Play starts today\'s Daily Challenge only: no claim, no SPARKS change, no Today-card storage writes', () => {
    const day = localToday();
    window.localStorage.setItem('nd.tour.done', '1');
    window.localStorage.setItem('nd.dcday', `${day}|1`);
    window.localStorage.setItem('nd.dcbest', '420');
    window.localStorage.setItem('nd.st.loginDay', '3');
    window.localStorage.setItem('nd.st.loginLastClaim', YESTERDAY);
    const g = bootMenu();
    const before = snapStorage();
    const stateBefore = g.debugState();
    const sparksBefore = stateBefore.coins;
    const claimsBefore = JSON.stringify(stateBefore.save.dailyHub.claims);

    click('btn-today-play');

    const stateAfter = g.debugState();
    expect(stateAfter.screen).toBe('playing');
    expect(stateAfter.dailyChallenge.active).toBe(true);
    expect(stateAfter.dailyChallenge.dateKey).toBe(day);
    expect(stateAfter.coins).toBe(sparksBefore);
    expect(JSON.stringify(stateAfter.save.dailyHub.claims)).toBe(claimsBefore);
    expect(window.localStorage.getItem('nd.st.loginDay')).toBe('3');
    expect(window.localStorage.getItem('nd.st.loginLastClaim')).toBe(YESTERDAY);
    expect(window.localStorage.getItem('nd.dcday')).toBe(`${day}|2`);
    expect(window.localStorage.getItem('nd.dcbest')).toBe('420');
    expect(window.localStorage.getItem('nd.st.last')).toBe('daily');
    // Existing Daily Challenge start path only: try key and the existing mode-continue key.
    const after = snapStorage();
    const changedKeys = Object.keys(after).filter((key) => after[key] !== before[key]);
    expect(changedKeys.sort()).toEqual(['nd.dcday', 'nd.st.last']);
    expect(Object.keys(after).filter((key) => !(key in before))).toEqual(['nd.st.last']);
    expect(Object.keys(after).some((key) => /today/i.test(key))).toBe(false);
    expect(card().hidden).toBe(true);
  });

  it('disables Play when all 3 Daily tries are used', () => {
    const day = localToday();
    window.localStorage.setItem('nd.tour.done', '1');
    window.localStorage.setItem('nd.dcday', `${day}|3`);
    window.localStorage.setItem('nd.dcbest', '900');
    const g = bootMenu();
    expect(byId('today-daily').textContent).toBe('Daily Challenge: best 900');
    expect((byId('btn-today-play') as HTMLButtonElement).disabled).toBe(true);
    click('btn-today-play');
    expect(g.debugState().screen).toBe('menu');
  });
});
