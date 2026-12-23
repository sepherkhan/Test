import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Game } from '../src/game/game';
import { AudioEngine } from '../src/game/audio';
import { SaveStore } from '../src/game/save';
import { QUEST_STORAGE_KEYS, type QuestId } from '../src/game/quests';
import { WEEKLY_GOAL_STORAGE_KEYS } from '../src/game/weeklyGoal';

const HTML = readFileSync(path.resolve('index.html'), 'utf8');
const BODY = HTML.match(/<body[^>]*>([\s\S]*?)<\/body>/)?.[1] ?? '';
const MARKUP = BODY.replace(/<script[\s\S]*?<\/script>/g, '');
const W1 = '2026-12-14';
const DAY1 = '2026-12-17';
const DAY2 = '2026-12-18';
const DAY3 = '2026-12-19';

let game: Game | null = null;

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
  game = new Game();
  const g = game;
  if (g.debugState().screen === 'launch') click('btn-launch-start');
  expect(g.debugState().screen).toBe('menu');
  return g;
}

function openDaily(g: Game): void {
  click('btn-daily');
  expect(g.debugState().screen).toBe('daily');
}

function goBack(g: Game): void {
  click('btn-daily-back');
  expect(g.debugState().screen).toBe('menu');
}

function seedWeekly(
  week: string,
  prog: { runs: number; boss: number; qdays: number },
  claim: string | null = null,
): void {
  window.localStorage.setItem(WEEKLY_GOAL_STORAGE_KEYS.week, week);
  window.localStorage.setItem(WEEKLY_GOAL_STORAGE_KEYS.prog, JSON.stringify(prog));
  if (claim === null) window.localStorage.removeItem(WEEKLY_GOAL_STORAGE_KEYS.claim);
  else window.localStorage.setItem(WEEKLY_GOAL_STORAGE_KEYS.claim, claim);
}

function storedProg(): { runs: number; boss: number; qdays: number } {
  return JSON.parse(window.localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.prog) ?? '{}');
}

function setQuestDay(day: string, prog: Partial<Record<QuestId, number>>, claims: QuestId[] = []): void {
  window.localStorage.setItem(QUEST_STORAGE_KEYS.day, day);
  window.localStorage.setItem(QUEST_STORAGE_KEYS.hi, day);
  window.localStorage.setItem(
    QUEST_STORAGE_KEYS.prog,
    JSON.stringify({ run: prog.run ?? 0, dodge: prog.dodge ?? 0, level: prog.level ?? 0 }),
  );
  window.localStorage.setItem(QUEST_STORAGE_KEYS.claim, JSON.stringify(claims));
}

function claimQuestButton(quest: QuestId): HTMLButtonElement {
  const el = document.querySelector<HTMLButtonElement>(`#daily-quest-${quest} .dq-claim`);
  if (!el) throw new Error(`Missing claim button for ${quest}`);
  return el;
}

beforeEach(() => {
  vi.useFakeTimers();
  // Pin the clock inside the W1 test week (Thursday 2026-12-17, UTC+8) so the
  // boot weekly sync does not depend on the real device week.
  vi.setSystemTime(new Date(Date.UTC(2026, 11, 17, 10, 0, 0)));
  window.localStorage.clear();
  document.body.innerHTML = MARKUP;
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
  window.localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Weekly goal game hooks', () => {
  it('counts one quest day per local day with >=1 claimed daily quest, capped at 3', () => {
    const g = freshMenu();
    g.debugSetToday(DAY1);
    setQuestDay(DAY1, { run: 2, dodge: 60, level: 1 });
    openDaily(g);
    expect(window.localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.week)).toBe(W1);
    expect(storedProg().qdays).toBe(0);

    claimQuestButton('run').click();
    expect(storedProg().qdays).toBe(1);
    // A second daily quest on the same local day must not add another quest day.
    claimQuestButton('dodge').click();
    expect(storedProg().qdays).toBe(1);

    // Day 2: first claimed quest adds one quest day, second claim on that day does not.
    goBack(g);
    g.debugSetToday(DAY2);
    setQuestDay(DAY2, { run: 2, dodge: 60, level: 1 });
    openDaily(g);
    claimQuestButton('run').click();
    expect(storedProg().qdays).toBe(2);
    claimQuestButton('level').click();
    expect(storedProg().qdays).toBe(2);

    // Day 3 reaches the goal; day 4 cannot exceed the cap.
    goBack(g);
    g.debugSetToday(DAY3);
    setQuestDay(DAY3, { run: 2 }, []);
    openDaily(g);
    claimQuestButton('run').click();
    expect(storedProg().qdays).toBe(3);

    goBack(g);
    g.debugSetToday('2026-12-20');
    setQuestDay('2026-12-20', { run: 2 }, []);
    openDaily(g);
    claimQuestButton('run').click();
    expect(storedProg().qdays).toBe(3);
  });

  it('counts campaign runs and boss clears, never boss chain practice', () => {
    const g = freshMenu();
    g.debugSetToday(DAY1);
    seedWeekly(W1, { runs: 0, boss: 0, qdays: 0 }, null);

    for (let i = 0; i < 3; i++) {
      g.debugStartLevel(1);
      expect(g.debugState().screen).toBe('playing');
      g.debugWin(250);
      expect(g.debugState().screen).toBe('clear');
    }
    expect(storedProg()).toEqual({ runs: 3, boss: 0, qdays: 0 });

    // Clearing a campaign boss level counts the boss; the run count stays capped at 3.
    g.debugStartLevel(15);
    expect(g.debugState().screen).toBe('playing');
    g.debugWin(100000);
    expect(g.debugState().screen).toBe('clear');
    expect(storedProg()).toEqual({ runs: 3, boss: 1, qdays: 0 });

    // Boss chain practice after that clear must not change either counter.
    const before = storedProg();
    const started = g.debugStartPractice(15);
    expect(started).toBe(true);
    expect(g.debugState().screen).toBe('playing');
    expect(g.debugPracticeFinish(5000, true)).toBe(true);
    expect(storedProg()).toEqual(before);
    expect(g.debugState().screen).toBe('practice-result');
  });

  it('claims 30 SPARKS once, writes nd.wgclaim before paying, and repeat taps pay 0', () => {
    const g = freshMenu();
    g.debugSetToday(DAY1);
    seedWeekly(W1, { runs: 3, boss: 1, qdays: 3 }, null);
    openDaily(g);
    const before = g.debugState().save.sparks;
    const btn = byId<HTMLButtonElement>('btn-weekly-goal-claim');
    expect(btn.disabled).toBe(false);
    expect(btn.dataset.state).toBe('claimable');
    expect(btn.textContent).toContain('CLAIM 30 SPARKS');
    expect(btn.textContent).toContain('领取 30 火花');

    const playSpy = vi.spyOn(AudioEngine.prototype, 'play');
    btn.click();
    expect(window.localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.claim)).toBe(W1);
    expect(g.debugState().save.sparks).toBe(before + 30);
    expect(playSpy.mock.calls.filter(([name]) => name === 'bonus')).toHaveLength(1);

    const after = byId<HTMLButtonElement>('btn-weekly-goal-claim');
    expect(after).not.toBe(btn);
    expect(after.disabled).toBe(true);
    expect(after.dataset.state).toBe('claimed');
    expect(after.textContent).toContain('CLAIMED');
    expect(after.textContent).toContain('已领取');
    after.click();
    expect(g.debugState().save.sparks).toBe(before + 30);
    expect(window.localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.claim)).toBe(W1);
    expect(playSpy.mock.calls.filter(([name]) => name === 'bonus')).toHaveLength(1);
  });

  it('does not pay an incomplete week and does not auto-pay on a forward week change', () => {
    const g = freshMenu();
    g.debugSetToday(DAY1);
    seedWeekly(W1, { runs: 3, boss: 1, qdays: 2 }, null);
    openDaily(g);
    const before = g.debugState().save.sparks;
    const btn = byId<HTMLButtonElement>('btn-weekly-goal-claim');
    expect(btn.disabled).toBe(true);
    btn.click();
    expect(g.debugState().save.sparks).toBe(before);
    expect(window.localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.claim)).toBeNull();

    // Complete the stored week, then move the debug date into the next UTC+8 week.
    goBack(g);
    seedWeekly(W1, { runs: 3, boss: 1, qdays: 3 }, null);
    g.debugSetToday('2026-12-24');
    openDaily(g);
    expect(window.localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.week)).toBe('2026-12-21');
    expect(storedProg()).toEqual({ runs: 0, boss: 0, qdays: 0 });
    expect(window.localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.claim)).toBeNull();
    expect(g.debugState().save.sparks).toBe(before);
    expect(byId<HTMLButtonElement>('btn-weekly-goal-claim').disabled).toBe(true);
  });

  it('plays no sound in Calm when the weekly reward is claimed, with the same payout and paid state', () => {
    const g = freshMenu();
    g.debugSetToday(DAY1);
    seedWeekly(W1, { runs: 3, boss: 1, qdays: 3 }, null);
    const store = (g as unknown as { save: SaveStore }).save;
    store.setCalmPlay(true);
    openDaily(g);
    // The card shows the same claimable numbers/state in Calm.
    expect(byId<HTMLButtonElement>('btn-weekly-goal-claim').disabled).toBe(false);
    expect(byId('weekly-goal')?.textContent).toContain('3/3');
    const before = g.debugState().save.sparks;
    const playSpy = vi.spyOn(AudioEngine.prototype, 'play');
    byId<HTMLButtonElement>('btn-weekly-goal-claim').click();
    expect(window.localStorage.getItem(WEEKLY_GOAL_STORAGE_KEYS.claim)).toBe(W1);
    expect(g.debugState().save.sparks).toBe(before + 30);
    expect(playSpy).not.toHaveBeenCalled();
    const after = byId<HTMLButtonElement>('btn-weekly-goal-claim');
    expect(after.disabled).toBe(true);
    expect(after.textContent).toContain('CLAIMED');
    expect(after.textContent).toContain('已领取');
  });
});
