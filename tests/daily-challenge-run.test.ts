import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  DAILY_CHALLENGE_BEST_KEY,
  DAILY_CHALLENGE_DAY_KEY,
  resetWeeklyGoalRunCreditsForTests,
  type DailyChallengeCardView,
} from '../src/game/dailyChallenge';
import { SaveStore } from '../src/game/save';
import { t } from '../src/game/strings';
import { Game } from '../src/game/game';
import { DailyUI } from '../src/ui/daily';
import { setLang } from '../src/i18n';

// This file runs several long fake-timer game flows. Give it its own 30 s limit
// so a busy parallel run does not fail a deterministic test.
vi.setConfig({ testTimeout: 30_000 });

const HTML = readFileSync(path.resolve('index.html'), 'utf8');
const CSS = readFileSync(path.resolve('src/style.css'), 'utf8');
const BODY = HTML.match(/<body[^>]*>([\s\S]*?)<\/body>/)?.[1] ?? '';
const MARKUP = BODY.replace(/<script[\s\S]*?<\/script>/g, '');
const DAY = '2026-12-17';
const NEXT = '2026-12-18';

const LIST_MARKUP = `
<ul id="daily-list" aria-label="Daily rewards · 每日奖励"></ul>
<p id="daily-status" role="status" aria-live="polite"></p>
<button id="btn-daily-close" type="button"></button>
<button id="btn-daily-back" type="button"></button>`;

let activeUI: DailyUI | null = null;
let game: Game | null = null;
let frameClock = 0;

function click(id: string): void {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id}`);
  (el as HTMLElement).click();
}

function cardView(overrides: Partial<DailyChallengeCardView> = {}): DailyChallengeCardView {
  return { dateKey: DAY, triesUsed: 0, triesLeft: 3, best: 0, done: false, ...overrides };
}

function mountDailyUI(daily: DailyChallengeCardView, onStart = vi.fn(), save = new SaveStore()) {
  document.body.innerHTML = LIST_MARKUP;
  const onClaim = vi.fn();
  const onGo = vi.fn();
  const onBack = vi.fn();
  const ui = new DailyUI({
    onClaim,
    onGo,
    onBack,
    onDailyChallengeStart: onStart,
  });
  activeUI = ui;
  ui.render(save.current.dailyHub, DAY, undefined, undefined, daily);
  return { ui, onClaim, onGo, onBack, onStart, save };
}

function mountGame(): Game {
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

function waitForScreen(g: Game, expected: string, max = 160): void {
  for (let i = 0; i < max && g.debugState().screen !== expected; i++) stepFrames(g, 1, 16);
  expect(g.debugState().screen).toBe(expected);
}

function cardButton(): HTMLButtonElement {
  const btn = document.querySelector<HTMLButtonElement>('#daily-challenge-run button.dc-start');
  if (!btn) throw new Error('missing daily challenge start button');
  return btn;
}

function cardEn(selector: string): string {
  return document.querySelector(`#daily-challenge-run ${selector} .dc-en`)?.textContent ?? '';
}

function stubCanvasAndDom(): void {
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
}

function mountFreshGame(): Game {
  document.body.innerHTML = MARKUP;
  stubCanvasAndDom();
  return mountGame();
}

beforeEach(() => {
  resetWeeklyGoalRunCreditsForTests();
  window.localStorage.clear();
  frameClock = performance.now();
});

afterEach(() => {
  activeUI?.destroy();
  activeUI = null;
  if (game) {
    try {
      game.destroy();
    } catch {
      /* ignore */
    }
    game = null;
  }
  document.body.innerHTML = '';
});

describe('Daily Challenge Run strings', () => {
  it('has the exact EN and zh-Hans copy', () => {
    expect(t('dc.title', 'en')).toBe('DAILY CHALLENGE');
    expect(t('dc.play', 'en')).toBe('START RUN');
    expect(t('dc.best', 'en')).toBe('BEST TODAY {n}');
    expect(t('dc.tries', 'en')).toBe('TRIES LEFT {n}');
    expect(t('dc.done', 'en')).toBe('TRIES DONE');
    expect(t('dc.note', 'en')).toBe('ONE FIXED RUN TODAY');
    expect(t('dc.title', 'zh')).toBe('每日挑战');
    expect(t('dc.play', 'zh')).toBe('开始');
    expect(t('dc.best', 'zh')).toBe('今日最佳 {n}');
    expect(t('dc.tries', 'zh')).toBe('剩余次数 {n}');
    expect(t('dc.done', 'zh')).toBe('次数用完');
    expect(t('dc.note', 'zh')).toBe('今日固定路线');
  });
});

describe('Daily Challenge Run card', () => {
  it('is the third card, plain text, with the exact values and active-language aria text', () => {
    const { onStart } = mountDailyUI(cardView({ triesUsed: 1, triesLeft: 2, best: 420 }));
    const list = document.getElementById('daily-list')!;
    const children = Array.from(list.children);
    expect(children[0].classList.contains('daily-row')).toBe(true);
    expect(children[1].classList.contains('daily-row')).toBe(true);
    expect(children[2].id).toBe('daily-challenge-run');
    expect(children[2].classList.contains('dc-card')).toBe(true);
    expect(document.querySelectorAll('#daily-list > .daily-row')).toHaveLength(3);
    expect(document.querySelectorAll('#daily-quests .dq-row')).toHaveLength(3);

    expect(cardEn('.dc-card__title')).toBe('DAILY CHALLENGE');
    expect(document.querySelector('#daily-challenge-run .dc-card__title .dc-zh')?.textContent).toBe('每日挑战');
    expect(document.querySelector('#daily-challenge-run .dc-card__title .dc-zh')?.getAttribute('lang')).toBe('zh-CN');
    expect(cardEn('.dc-card__note')).toBe('ONE FIXED RUN TODAY');
    expect(document.querySelector('#daily-challenge-run .dc-card__note .dc-zh')?.textContent).toBe('今日固定路线');
    expect(cardEn('.dc-card__best')).toBe('BEST TODAY 420');
    expect(document.querySelector('#daily-challenge-run .dc-card__best .dc-zh')?.textContent).toBe('今日最佳 420');
    expect(cardEn('.dc-card__tries')).toBe('TRIES LEFT 2');
    expect(document.querySelector('#daily-challenge-run .dc-card__tries .dc-zh')?.textContent).toBe('剩余次数 2');
    expect(cardEn('.dc-start')).toBe('START RUN');
    expect(document.querySelector('#daily-challenge-run .dc-start .dc-zh')?.textContent).toBe('开始');
    expect(cardButton().disabled).toBe(false);
    expect(cardButton().getAttribute('aria-label')).toBe('Daily Challenge, 2 tries left');
    expect(cardButton().getAttribute('aria-label')).not.toContain('每日挑战');

    const card = document.getElementById('daily-challenge-run')!;
    expect(card.querySelector('img, svg, picture')).toBeNull();
    expect(card.textContent).not.toMatch(/SPARKS|reward|chest|\bstars?\b|badge|leaderboard|\brank\b|percent|%|countdown|midnight|ends in|all-time/i);

    cardButton().click();
    expect(onStart).toHaveBeenCalledTimes(1);

    setLang('zh');
    try {
      mountDailyUI(cardView({ triesUsed: 1, triesLeft: 2, best: 420 }));
      expect(cardButton().getAttribute('aria-label')).toContain('每日挑战');
      expect(cardButton().getAttribute('aria-label')).not.toContain('Daily Challenge');
    } finally {
      setLang('en');
    }
  });

  it('shows TRIES DONE and disables the button after 3 tries', () => {
    const { onStart } = mountDailyUI(cardView({ triesUsed: 3, triesLeft: 0, best: 900, done: true }));
    expect(cardEn('.dc-card__best')).toBe('BEST TODAY 900');
    expect(cardEn('.dc-card__tries')).toBe('TRIES LEFT 0');
    expect(cardEn('.dc-start')).toBe('TRIES DONE');
    expect(document.querySelector('#daily-challenge-run .dc-start .dc-zh')?.textContent).toBe('次数用完');
    expect(cardButton().disabled).toBe(true);
    cardButton().click();
    expect(onStart).not.toHaveBeenCalled();
    expect(document.getElementById('daily-challenge-run')?.getAttribute('data-dc-state')).toBe('done');
  });

  it('uses the fixed palette, 343/1024 sizes and no red or motion in the new CSS', () => {
    const marker = CSS.indexOf('DAILY CHALLENGE RUN (Pass E)');
    expect(marker).toBeGreaterThan(0);
    const start = CSS.lastIndexOf('/*', marker);
    const block = CSS.slice(start);
    const rules = block.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(rules).toContain('background: #0B0F1A;');
    expect(rules).toContain('color: #F5F7FF;');
    expect(rules).toContain('#2EE6D6');
    expect(rules).toContain('border-radius: 16px;');
    expect(rules).toContain('padding: 12px;');
    expect(rules).toContain('font-size: 16px;');
    expect(rules).toContain('font-size: 14px;');
    expect(rules).toContain('width: 280px;');
    expect(rules).toContain('height: 48px;');
    expect(rules).toContain('min-height: 48px;');
    expect(rules).toContain('width: 160px;');
    expect(rules).toContain('width: min(100%, 956px);');
    expect(rules).toContain('grid-template-columns: minmax(0, 1fr) auto auto;');
    expect(rules).not.toMatch(/#ff2d55|#ff6b81|#ff0000|rgb\(255,\s*0,\s*0\)|\bred\b/i);
    expect(rules).not.toContain('@keyframes');
    expect(rules).not.toContain('.btn--primary');
    expect(rules).toContain("screen--daily-result");
    expect(rules).toContain("data-reduce-motion='true'");
    expect(rules).toContain('prefers-reduced-motion: reduce');
    // 343: 16 px screen gutter, card content 311; 1024: 956 max card with 16 px gutter.
    expect(rules).toMatch(/\.screen--daily\s*\{[^}]*padding-left:\s*calc\(var\(--safe-left\) \+ 16px\)/s);
    expect(rules).toMatch(/\.screen--daily\s*\{[^}]*padding-right:\s*calc\(var\(--safe-right\) \+ 16px\)/s);
    expect(rules).toMatch(/\.daily-list\s*\{[^}]*width:\s*min\(100%,\s*956px\)/s);
    expect(rules).toMatch(/@media \(min-width: 760px\)\s*\{[\s\S]*?\.dc-start\s*\{[^}]*width:\s*160px/s);
  });

  it('result screen markup has score/best/tries only: no rewards, rank, revive or share', () => {
    expect(HTML).toContain('id="screen-daily-result"');
    expect(HTML).not.toMatch(/id="screen-daily-result"[^>]*class="[^"]*show/);
    const start = HTML.indexOf('id="screen-daily-result"');
    const end = HTML.indexOf('id="screen-over"', start);
    const section = HTML.slice(start, end);
    expect(section).toContain('id="daily-result-score"');
    expect(section).toContain('id="daily-result-best"');
    expect(section).toContain('id="daily-result-tries"');
    expect(section).toContain('id="btn-daily-result-play"');
    expect(section).toContain('id="btn-daily-result-back"');
    expect(section).toContain('DAILY CHALLENGE');
    expect(section).toContain('每日挑战');
    expect(section).not.toMatch(/SPARKS|leaderboard|rank|revive|share|countdown|midnight|NEW BEST|reward/i);
  });
});

describe('Daily Challenge Run game flow', () => {
  it('consumes 3 tries, counts only best today, credits the weekly hook, and resets on date rules', () => {
    const g = mountFreshGame();
    g.debugSetToday(DAY);
    expect(g.debugOpenDaily()).toBe(true);
    expect(window.localStorage.getItem(DAILY_CHALLENGE_DAY_KEY)).toBe(`${DAY}|0`);
    expect(window.localStorage.getItem(DAILY_CHALLENGE_BEST_KEY)).toBe('0');
    expect(cardEn('.dc-card__best')).toBe('BEST TODAY 0');
    expect(cardEn('.dc-card__tries')).toBe('TRIES LEFT 3');

    const saveBefore = JSON.stringify(g.debugState().save);
    const questsBefore = JSON.stringify(g.debugState().quests.view);
    const campaignBefore = window.localStorage.getItem('neonDodge.campaign');
    const keysBefore = Object.keys(window.localStorage).sort();

    const btnStart = cardButton();
    btnStart.click();
    expect(g.debugState().screen).toBe('playing');
    expect(g.debugState().dailyChallenge.active).toBe(true);
    expect(g.debugState().dailyChallenge.triesUsed).toBe(1);
    expect(g.debugState().dailyChallenge.best).toBe(0);
    expect(g.debugState().patternModifier).toBe('none');
    expect(g.debugState().dailyChallenge.engineDailyMode).toBe(true);
    expect(g.debugState().dailyChallenge.planPreview.length).toBeGreaterThan(0);
    expect(window.localStorage.getItem(DAILY_CHALLENGE_DAY_KEY)).toBe(`${DAY}|1`);

    // The run uses seeded slabs only; speed stays inside the live floor/cap.
    stepFrames(g, 90, 16);
    const mid = g.debugState();
    expect(mid.obstacles.length).toBeGreaterThan(0);
    expect(mid.obstacles.every((o) => o.kind === 'slab')).toBe(true);
    expect(mid.obstacles.every((o) => o.vy >= 320 && o.vy <= 1400)).toBe(true);
    expect(mid.speed).toBeLessThanOrEqual(1400);
    expect(mid.speed).toBeGreaterThanOrEqual(320);

    g.debugKill(1234);
    waitForScreen(g, 'daily-result');
    let st = g.debugState();
    expect(st.dailyChallenge.result?.score).toBe(1234);
    expect(st.dailyChallenge.result?.best).toBe(1234);
    expect(st.dailyChallenge.result?.triesLeft).toBe(2);
    expect(st.dailyChallenge.weeklyGoalRuns).toBe(1);
    expect(window.localStorage.getItem(DAILY_CHALLENGE_BEST_KEY)).toBe('1234');
    expect(st.save.sparks).toBe(JSON.parse(saveBefore).sparks);
    expect(st.save.best).toBe(JSON.parse(saveBefore).best);
    expect(JSON.stringify(st.save)).toBe(saveBefore);
    expect(JSON.stringify(st.quests.view)).toBe(questsBefore);
    expect(window.localStorage.getItem('neonDodge.campaign')).toBe(campaignBefore);
    expect(JSON.stringify(st.boardLastSubmit)).toBe('null');
    // PASS G item 1 + PASS I item 5: a finished daily run records nd.st.last and the local history entry.
    expect(Object.keys(window.localStorage).sort()).toEqual([...keysBefore, 'nd.st.last', 'nd.st.history'].sort());
    expect(JSON.parse(window.localStorage.getItem('nd.st.history') ?? '[]')).toMatchObject([
      { mode: 'daily', level: 0, score: 1234 },
    ]);
    expect(window.localStorage.getItem('nd.st.last')).toBe('daily');
    expect(st.dailyChallenge.weeklyGoalRuns).toBe(1);
    expect(document.getElementById('daily-result-score')?.getAttribute('data-final')).toBe('1234');
    const resultText = document.getElementById('screen-daily-result')?.textContent ?? '';
    expect(resultText).not.toMatch(/SPARKS|reward|badge|leaderboard|rank|%|countdown|midnight|all-time/i);

    click('btn-daily-result-back');
    expect(g.debugState().screen).toBe('daily');
    expect(cardEn('.dc-card__best')).toBe('BEST TODAY 1234');
    expect(cardEn('.dc-card__tries')).toBe('TRIES LEFT 2');

    // Second try: lower score never replaces best today.
    cardButton().click();
    expect(g.debugState().screen).toBe('playing');
    g.debugKill(600);
    waitForScreen(g, 'daily-result');
    st = g.debugState();
    expect(st.dailyChallenge.result?.score).toBe(600);
    expect(st.dailyChallenge.result?.best).toBe(1234);
    expect(st.dailyChallenge.result?.triesLeft).toBe(1);
    expect(st.dailyChallenge.weeklyGoalRuns).toBe(2);
    expect(window.localStorage.getItem(DAILY_CHALLENGE_BEST_KEY)).toBe('1234');
    click('btn-daily-result-back');
    expect(g.debugState().screen).toBe('daily');

    // Third try: pause + QUIT uses the try, scores 0, no weekly credit.
    cardButton().click();
    expect(g.debugState().screen).toBe('playing');
    click('btn-pause');
    expect(g.debugState().screen).toBe('paused');
    expect(document.getElementById('pause-best')?.textContent).toContain('1,234');
    const saveBeforeQuit = JSON.stringify(g.debugState().save);
    click('btn-menu-pause');
    expect(g.debugState().screen).toBe('daily');
    st = g.debugState();
    expect(st.dailyChallenge.triesUsed).toBe(3);
    expect(st.dailyChallenge.triesLeft).toBe(0);
    expect(st.dailyChallenge.best).toBe(1234);
    expect(st.dailyChallenge.weeklyGoalRuns).toBe(2);
    expect(st.dailyChallenge.result?.ended).toBe('quit');
    expect(st.dailyChallenge.result?.score).toBe(0);
    expect(window.localStorage.getItem(DAILY_CHALLENGE_DAY_KEY)).toBe(`${DAY}|3`);
    expect(window.localStorage.getItem(DAILY_CHALLENGE_BEST_KEY)).toBe('1234');
    expect(JSON.stringify(st.save)).toBe(saveBeforeQuit);
    expect(cardEn('.dc-card__best')).toBe('BEST TODAY 1234');
    expect(cardEn('.dc-card__tries')).toBe('TRIES LEFT 0');
    expect(cardEn('.dc-start')).toBe('TRIES DONE');
    expect(cardButton().disabled).toBe(true);
    expect(g.debugDailyStart()).toBe(false);
    expect(g.debugState().screen).toBe('daily');

    // Forward jump: one reset for the new local date.
    click('btn-daily-back');
    expect(g.debugState().screen).toBe('menu');
    g.debugSetToday(NEXT);
    expect(g.debugOpenDaily()).toBe(true);
    st = g.debugState();
    expect(st.dailyChallenge.dateKey).toBe(NEXT);
    expect(st.dailyChallenge.triesUsed).toBe(0);
    expect(st.dailyChallenge.triesLeft).toBe(3);
    expect(st.dailyChallenge.best).toBe(0);
    expect(window.localStorage.getItem(DAILY_CHALLENGE_DAY_KEY)).toBe(`${NEXT}|0`);
    expect(window.localStorage.getItem(DAILY_CHALLENGE_BEST_KEY)).toBe('0');
    expect(cardEn('.dc-card__best')).toBe('BEST TODAY 0');
    expect(cardEn('.dc-start')).toBe('START RUN');
    expect(cardButton().disabled).toBe(false);

    // Clock back: keep stored date/tries/best, no extra try and no rewrite.
    click('btn-daily-back');
    window.localStorage.setItem(DAILY_CHALLENGE_DAY_KEY, '2026-12-20|2');
    window.localStorage.setItem(DAILY_CHALLENGE_BEST_KEY, '777');
    g.debugSetToday(DAY);
    expect(g.debugOpenDaily()).toBe(true);
    st = g.debugState();
    expect(st.dailyChallenge.dateKey).toBe('2026-12-20');
    expect(st.dailyChallenge.triesUsed).toBe(2);
    expect(st.dailyChallenge.triesLeft).toBe(1);
    expect(st.dailyChallenge.best).toBe(777);
    expect(st.dailyChallenge.seed).not.toBe(0);
    expect(window.localStorage.getItem(DAILY_CHALLENGE_DAY_KEY)).toBe('2026-12-20|2');
    expect(window.localStorage.getItem(DAILY_CHALLENGE_BEST_KEY)).toBe('777');
    expect(cardEn('.dc-card__best')).toBe('BEST TODAY 777');
    expect(cardEn('.dc-card__tries')).toBe('TRIES LEFT 1');
  });

  it('caps at 60 s and ends the run with score counted', () => {
    const g = mountFreshGame();
    g.debugSetToday(DAY);
    expect(g.debugOpenDaily()).toBe(true);
    cardButton().click();
    expect(g.debugState().screen).toBe('playing');
    g.debugSetScore(2500);
    g.debugSetTime(60);
    stepFrames(g, 1, 16);
    expect(g.debugState().screen).toBe('daily-result');
    const st = g.debugState();
    expect(st.dailyChallenge.result?.ended).toBe('cap');
    expect(st.dailyChallenge.result?.score).toBeGreaterThanOrEqual(2500);
    expect(st.dailyChallenge.weeklyGoalRuns).toBe(1);
    expect(st.dailyChallenge.result?.triesLeft).toBe(2);
    expect(window.localStorage.getItem(DAILY_CHALLENGE_DAY_KEY)).toBe(`${DAY}|1`);
  });

  it('Reduce Motion shows the result score immediately with no count-up', () => {
    const g = mountFreshGame();
    g.debugMergeSave({ reduceMotion: true });
    g.debugSetToday(DAY);
    expect(g.debugOpenDaily()).toBe(true);
    cardButton().click();
    g.debugKill(4321);
    waitForScreen(g, 'daily-result');
    const scoreEl = document.getElementById('daily-result-score')!;
    expect(scoreEl.getAttribute('data-final')).toBe('4321');
    expect(scoreEl.textContent?.replace(/,/g, '')).toBe('4321');
    expect(document.getElementById('daily-result-best')?.textContent).toContain('BEST TODAY 4321');
    expect(document.getElementById('daily-result-tries')?.textContent).toContain('TRIES LEFT 2');
    expect(document.getElementById('btn-daily-result-play')?.textContent).toContain('START RUN');
  });
});
