import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { emptyDailyHub } from '../src/game/daily';
import { STRINGS, t } from '../src/game/strings';
import { Game } from '../src/game/game';
import { AudioEngine } from '../src/game/audio';
import {
  WEEKLY_MISSION_IDS,
  WEEKLY_MISSION_REWARD,
  WEEKLY_MISSION_STORAGE_KEYS,
  WEEKLY_MISSION_TARGETS,
  WEEKLY_MISSION_TOTAL_REWARD,
  claimWeeklyMission,
  claimWeeklyMissionAndPay,
  isWeeklyMissionWeekKey,
  peekWeeklyMissions,
  recordWeeklyMissionClear,
  recordWeeklyMissionDailyChallenge,
  recordWeeklyMissionProgress,
  recordWeeklyMissionStars,
  syncWeeklyMissions,
  weeklyMissionWeekKey,
} from '../src/game/weeklyMissions';
import { weeklyGoalWeekKey } from '../src/game/weeklyGoal';
import { DailyUI } from '../src/ui/daily';

const HTML = readFileSync(path.resolve('index.html'), 'utf8');
const CSS = readFileSync(path.resolve('src/style.css'), 'utf8');
const BODY = HTML.match(/<body[^>]*>([\s\S]*?)<\/body>/)?.[1] ?? '';
const MARKUP = BODY.replace(/<script[\s\S]*?<\/script>/g, '');

const W0 = '2026-12-07';
const W1 = '2026-12-14';
const W2 = '2026-12-21';
const W3 = '2026-12-28';
const TODAY = '2026-12-17';

const LIST_MARKUP = `
<ul id="daily-list" aria-label="Daily rewards · 每日奖励"></ul>
<p id="daily-status" role="status" aria-live="polite"></p>
<button id="btn-daily-close" type="button"></button>
<button id="btn-daily-back" type="button"></button>`;

let activeUI: DailyUI | null = null;
let game: Game | null = null;
let frameClock = 0;

function seed(
  week: string | null,
  prog: Partial<{ clear5: number; star15: number; dc3: number }> | null = null,
  claims: string[] | null = null,
): void {
  if (week === null) window.localStorage.removeItem(WEEKLY_MISSION_STORAGE_KEYS.week);
  else window.localStorage.setItem(WEEKLY_MISSION_STORAGE_KEYS.week, week);
  if (prog === null) {
    window.localStorage.removeItem(WEEKLY_MISSION_STORAGE_KEYS.prog);
  } else {
    window.localStorage.setItem(
      WEEKLY_MISSION_STORAGE_KEYS.prog,
      JSON.stringify({
        clear5: prog.clear5 ?? 0,
        star15: prog.star15 ?? 0,
        dc3: prog.dc3 ?? 0,
      }),
    );
  }
  if (claims === null) window.localStorage.removeItem(WEEKLY_MISSION_STORAGE_KEYS.claim);
  else window.localStorage.setItem(WEEKLY_MISSION_STORAGE_KEYS.claim, JSON.stringify(claims));
}

function storedProg(): { clear5: number; star15: number; dc3: number } {
  return JSON.parse(window.localStorage.getItem(WEEKLY_MISSION_STORAGE_KEYS.prog) ?? '{}');
}

function storedClaims(): string[] {
  return JSON.parse(window.localStorage.getItem(WEEKLY_MISSION_STORAGE_KEYS.claim) ?? '[]');
}

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id}`);
  return el as T;
}

function click(id: string): void {
  byId(id).click();
}

function mountDailyUI(missions?: ReturnType<typeof peekWeeklyMissions>) {
  document.body.innerHTML = LIST_MARKUP;
  const onClaim = vi.fn();
  const onQuestClaim = vi.fn();
  const onWeeklyClaim = vi.fn();
  const onWeeklyMissionClaim = vi.fn();
  const onGo = vi.fn();
  const onBack = vi.fn();
  const ui = new DailyUI({
    onClaim,
    onQuestClaim,
    onWeeklyClaim,
    onWeeklyMissionClaim,
    onGo,
    onBack,
  });
  activeUI = ui;
  ui.render(
    emptyDailyHub(),
    TODAY,
    W1,
    undefined,
    undefined,
    undefined,
    false,
    missions ?? peekWeeklyMissions(W1),
  );
  return { ui, onWeeklyMissionClaim, onClaim, onQuestClaim, onWeeklyClaim, onGo, onBack };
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

function mountGame(): Game {
  document.body.innerHTML = MARKUP;
  stubCanvasAndDom();
  game = new Game();
  if (game.debugState().screen === 'launch') click('btn-launch-start');
  expect(game.debugState().screen).toBe('menu');
  // Boot syncs the real UTC+8 device week before the debug date is set.
  // Reset the weekly mission keys to the W1 test week with zero progress.
  window.localStorage.setItem(WEEKLY_MISSION_STORAGE_KEYS.week, W1);
  window.localStorage.setItem(
    WEEKLY_MISSION_STORAGE_KEYS.prog,
    JSON.stringify({ clear5: 0, star15: 0, dc3: 0 }),
  );
  window.localStorage.removeItem(WEEKLY_MISSION_STORAGE_KEYS.claim);
  return game;
}

function openDaily(g: Game): void {
  click('btn-daily');
  expect(g.debugState().screen).toBe('daily');
}

function stepFrames(g: Game, count: number, dtMs = 16): void {
  const frame = (g as unknown as { frame: (now: number) => void }).frame.bind(g);
  for (let i = 0; i < count; i++) {
    frameClock = Math.max(frameClock + dtMs, performance.now() + dtMs);
    frame(frameClock);
  }
}

function waitForScreen(g: Game, expected: string, max = 200): void {
  for (let i = 0; i < max && g.debugState().screen !== expected; i++) stepFrames(g, 1, 16);
  expect(g.debugState().screen).toBe(expected);
}

function dispose(): void {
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
  window.localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
}

beforeEach(() => {
  window.localStorage.clear();
  document.body.innerHTML = '';
  frameClock = performance.now();
});

afterEach(() => {
  dispose();
});

describe('weekly mission week key and storage', () => {
  it('uses the UTC+8 Monday 00:00 boundary and the same week key as the weekly board/goal', () => {
    const stamps = [
      Date.UTC(2026, 11, 13, 15, 59, 59),
      Date.UTC(2026, 11, 13, 16, 0, 0),
      Date.UTC(2026, 11, 17, 10, 0, 0),
      Date.UTC(2026, 11, 20, 15, 59, 59),
      Date.UTC(2026, 11, 20, 16, 0, 0),
      Date.UTC(2026, 11, 27, 16, 0, 0),
    ];
    expect(stamps.map((ms) => weeklyMissionWeekKey(ms))).toEqual([W0, W1, W1, W1, W2, W3]);
    for (const ms of stamps) expect(weeklyMissionWeekKey(ms)).toBe(weeklyGoalWeekKey(ms));
    expect(isWeeklyMissionWeekKey(W1)).toBe(true);
    expect(isWeeklyMissionWeekKey(W2)).toBe(true);
    expect(isWeeklyMissionWeekKey(TODAY)).toBe(false);
    expect(isWeeklyMissionWeekKey('')).toBe(false);
  });

  it('keeps old saves at zero with no keys written on peek; fresh sync writes only week and progress', () => {
    const peek = peekWeeklyMissions(W1);
    expect(peek.week).toBe(W1);
    expect(peek.rows.map((row) => [row.id, row.progressLabel, row.done, row.claimed, row.claimable])).toEqual([
      ['clear5', '0/5', false, false, false],
      ['star15', '0/15', false, false, false],
      ['dc3', '0/3', false, false, false],
    ]);
    expect(peek.reward).toBe(20);
    expect(peek.totalReward).toBe(60);
    expect(peek.allClaimed).toBe(false);
    expect(window.localStorage.length).toBe(0);

    const synced = syncWeeklyMissions(W1);
    expect(synced.reset).toBe(false);
    expect(synced.clockBack).toBe(false);
    expect(synced.changed).toBe(true);
    expect(synced.state).toEqual({ week: W1, prog: { clear5: 0, star15: 0, dc3: 0 }, claims: [] });
    expect(window.localStorage.getItem(WEEKLY_MISSION_STORAGE_KEYS.week)).toBe(W1);
    expect(storedProg()).toEqual({ clear5: 0, star15: 0, dc3: 0 });
    expect(window.localStorage.getItem(WEEKLY_MISSION_STORAGE_KEYS.claim)).toBeNull();
    expect(Object.keys(WEEKLY_MISSION_STORAGE_KEYS).sort()).toEqual(['claim', 'prog', 'week']);
    expect(WEEKLY_MISSION_STORAGE_KEYS).toEqual({ week: 'nd.wmweek', prog: 'nd.wmprog', claim: 'nd.wmclaim' });
  });

  it('sanitizes broken and inflated stored progress without adding fake progress', () => {
    window.localStorage.setItem(WEEKLY_MISSION_STORAGE_KEYS.week, W1);
    window.localStorage.setItem(
      WEEKLY_MISSION_STORAGE_KEYS.prog,
      JSON.stringify({ clear5: 99, star15: -4, dc3: 'oops' }),
    );
    expect(peekWeeklyMissions(W1).rows.map((row) => row.progress)).toEqual([5, 0, 0]);
    window.localStorage.setItem(WEEKLY_MISSION_STORAGE_KEYS.prog, '{bad json');
    expect(peekWeeklyMissions(W1).rows.map((row) => row.progress)).toEqual([0, 0, 0]);
    window.localStorage.setItem(WEEKLY_MISSION_STORAGE_KEYS.week, '2026-12-15');
    const reset = syncWeeklyMissions(W1);
    expect(reset.state.week).toBe(W1);
    expect(reset.state.prog).toEqual({ clear5: 0, star15: 0, dc3: 0 });
  });
});

describe('weekly mission progress and caps', () => {
  it('counts each mission from real events and caps at its target', () => {
    for (let i = 0; i < 7; i++) recordWeeklyMissionClear(1, W1);
    expect(storedProg().clear5).toBe(5);
    expect(storedProg().star15).toBe(0);
    expect(storedProg().dc3).toBe(0);

    recordWeeklyMissionStars(4, W1);
    expect(storedProg().star15).toBe(4);
    recordWeeklyMissionStars(6, W1);
    expect(storedProg().star15).toBe(10);
    recordWeeklyMissionStars(9, W1);
    expect(storedProg().star15).toBe(15);

    for (let i = 0; i < 5; i++) recordWeeklyMissionDailyChallenge(W1);
    expect(storedProg()).toEqual({ clear5: 5, star15: 15, dc3: 3 });
    expect(Object.keys(storedProg())).toEqual(['clear5', 'star15', 'dc3']);
    expect(window.localStorage.getItem(WEEKLY_MISSION_STORAGE_KEYS.claim)).toBeNull();
    const view = peekWeeklyMissions(W1);
    expect(view.rows.map((row) => row.done)).toEqual([true, true, true]);
    expect(view.rows.map((row) => row.claimable)).toEqual([true, true, true]);
  });

  it('ignores zero, negative and non-finite event amounts and keeps tight targets', () => {
    recordWeeklyMissionProgress('clear5', 0, W1);
    recordWeeklyMissionProgress('star15', -5, W1);
    recordWeeklyMissionProgress('dc3', Number.NaN, W1);
    recordWeeklyMissionStars(0, W1);
    expect(storedProg()).toEqual({ clear5: 0, star15: 0, dc3: 0 });
    expect(WEEKLY_MISSION_TARGETS).toEqual({ clear5: 5, star15: 15, dc3: 3 });
    expect(WEEKLY_MISSION_IDS).toEqual(['clear5', 'star15', 'dc3']);
    expect(WEEKLY_MISSION_REWARD).toBe(20);
    expect(WEEKLY_MISSION_TOTAL_REWARD).toBe(60);
  });

  it('resets progress and expires unclaimed missions on a new week without auto-paying', () => {
    seed(W1, { clear5: 5, star15: 15, dc3: 3 }, ['clear5']);
    const synced = syncWeeklyMissions(W2);
    expect(synced.reset).toBe(true);
    expect(synced.clockBack).toBe(false);
    expect(synced.state.week).toBe(W2);
    expect(storedProg()).toEqual({ clear5: 0, star15: 0, dc3: 0 });
    expect(storedClaims()).toEqual([]);
    expect(window.localStorage.getItem(WEEKLY_MISSION_STORAGE_KEYS.week)).toBe(W2);
    expect(synced.view.rows.every((row) => row.progress === 0 && !row.claimable && !row.claimed)).toBe(true);

    // Old week mission cannot be claimed after the week ends, even if it was ready.
    seed(W1, { clear5: 5, star15: 15, dc3: 3 }, []);
    localStorage.setItem('unrelated.key', 'keep');
    syncWeeklyMissions(W2);
    const old = claimWeeklyMission('clear5', W2);
    expect(old.ok).toBe(false);
    expect(old.reason).toBe('not_ready');
    expect(old.reward).toBe(0);
    expect(storedClaims()).toEqual([]);
    expect(localStorage.getItem('unrelated.key')).toBe('keep');

    // A forward jump over missed weeks also resets and never pays the skipped week.
    seed(W1, { clear5: 5, star15: 15, dc3: 3 }, []);
    const jumped = syncWeeklyMissions(W3);
    expect(jumped.reset).toBe(true);
    expect(jumped.state.week).toBe(W3);
    expect(storedProg()).toEqual({ clear5: 0, star15: 0, dc3: 0 });
    expect(claimWeeklyMission('star15', W3).reason).toBe('not_ready');
  });

  it('keeps the stored week and blocks claims when the device clock moves back', () => {
    seed(W2, { clear5: 5, star15: 15, dc3: 3 }, ['clear5']);
    const beforeWeek = localStorage.getItem(WEEKLY_MISSION_STORAGE_KEYS.week);
    const beforeProg = localStorage.getItem(WEEKLY_MISSION_STORAGE_KEYS.prog);
    const beforeClaim = localStorage.getItem(WEEKLY_MISSION_STORAGE_KEYS.claim);

    const back = syncWeeklyMissions(W1);
    expect(back.clockBack).toBe(true);
    expect(back.reset).toBe(false);
    expect(back.state.week).toBe(W2);
    expect(back.state.prog).toEqual({ clear5: 5, star15: 15, dc3: 3 });
    expect(localStorage.getItem(WEEKLY_MISSION_STORAGE_KEYS.week)).toBe(beforeWeek);
    expect(localStorage.getItem(WEEKLY_MISSION_STORAGE_KEYS.prog)).toBe(beforeProg);
    expect(localStorage.getItem(WEEKLY_MISSION_STORAGE_KEYS.claim)).toBe(beforeClaim);

    const view = peekWeeklyMissions(W1);
    expect(view.clockBack).toBe(true);
    expect(view.rows.every((row) => !row.claimable)).toBe(true);

    const out = claimWeeklyMission('star15', W1);
    expect(out.ok).toBe(false);
    expect(out.reason).toBe('clock_back');
    expect(out.reward).toBe(0);
    expect(localStorage.getItem(WEEKLY_MISSION_STORAGE_KEYS.claim)).toBe(beforeClaim);
  });
});

describe('weekly mission pay once and strings', () => {
  it('pays 20 SPARKS once per mission, writes nd.wmclaim before payout, and pays 60 total', () => {
    seed(W1, { clear5: 5, star15: 15, dc3: 3 }, []);
    let paidTotal = 0;
    let payCalls = 0;
    let claimSeenDuringPay: string | null = null;
    const first = claimWeeklyMissionAndPay('clear5', W1, (amount) => {
      payCalls += 1;
      paidTotal += amount;
      claimSeenDuringPay = localStorage.getItem(WEEKLY_MISSION_STORAGE_KEYS.claim);
    });
    expect(first.ok).toBe(true);
    expect(first.reward).toBe(20);
    expect(payCalls).toBe(1);
    expect(paidTotal).toBe(20);
    expect(claimSeenDuringPay).toBe('["clear5"]');
    expect(storedClaims()).toEqual(['clear5']);

    let repeatPaid = 0;
    const repeated = claimWeeklyMissionAndPay('clear5', W1, (amount) => {
      repeatPaid += amount;
    });
    expect(repeated.ok).toBe(false);
    expect(repeated.reason).toBe('already');
    expect(repeated.reward).toBe(0);
    expect(repeatPaid).toBe(0);

    const second = claimWeeklyMissionAndPay('star15', W1, (amount) => {
      paidTotal += amount;
    });
    const third = claimWeeklyMissionAndPay('dc3', W1, (amount) => {
      paidTotal += amount;
    });
    expect(second.ok && third.ok).toBe(true);
    expect(paidTotal).toBe(60);
    expect(storedClaims()).toEqual(['clear5', 'star15', 'dc3']);
    expect(peekWeeklyMissions(W1).allClaimed).toBe(true);
  });

  it('does not pay an incomplete mission and does not pay when the claim write fails', () => {
    seed(W1, { clear5: 4, star15: 15, dc3: 3 }, null);
    let paid = 0;
    const partial = claimWeeklyMissionAndPay('clear5', W1, (amount) => {
      paid += amount;
    });
    expect(partial.ok).toBe(false);
    expect(partial.reason).toBe('not_ready');
    expect(partial.reward).toBe(0);
    expect(paid).toBe(0);
    expect(window.localStorage.getItem(WEEKLY_MISSION_STORAGE_KEYS.claim)).toBeNull();

    window.localStorage.setItem(
      WEEKLY_MISSION_STORAGE_KEYS.prog,
      JSON.stringify({ clear5: 5, star15: 15, dc3: 3 }),
    );
    const nativeSet = window.localStorage.setItem;
    Object.defineProperty(window.localStorage, 'setItem', {
      configurable: true,
      writable: true,
      value: function (this: Storage, key: string, value: string) {
        if (key === WEEKLY_MISSION_STORAGE_KEYS.claim) throw new Error('blocked');
        return nativeSet.call(this, key, value);
      },
    });
    try {
      const blocked = claimWeeklyMissionAndPay('clear5', W1, (amount) => {
        paid += amount;
      });
      expect(blocked.ok).toBe(false);
      expect(blocked.reason).toBe('storage');
      expect(blocked.reward).toBe(0);
      expect(paid).toBe(0);
    } finally {
      Object.defineProperty(window.localStorage, 'setItem', {
        configurable: true,
        writable: true,
        value: nativeSet,
      });
    }
  });

  it('has exact EN and zh strings and matching key parity', () => {
    const expected: Record<string, [string, string]> = {
      'wmission.title': ['Weekly Missions', '每周任务'],
      'wmission.clear5': ['Clear 5 levels this week.', '本周通关 5 个关卡'],
      'wmission.star15': ['Earn 15 stars this week.', '本周获得 15 颗星星'],
      'wmission.dc3': ['Play 3 Daily Challenge runs this week.', '本周游玩 3 次每日挑战'],
      'wmission.claim': ['Claim 20 SPARKS', '领取 20 火花'],
      'wmission.claimed': ['Claimed', '已领取'],
    };
    for (const [key, [en, zh]] of Object.entries(expected)) {
      expect(STRINGS.en[key], `EN ${key}`).toBe(en);
      expect(STRINGS.zh[key], `zh ${key}`).toBe(zh);
      expect(t(key, 'en')).toBe(en);
      expect(t(key, 'zh')).toBe(zh);
      expect(key in STRINGS.en).toBe(key in STRINGS.zh);
    }
    expect(STRINGS.en['wmission.claim']).toContain(String(WEEKLY_MISSION_REWARD));
    expect(STRINGS.zh['wmission.claim']).toContain(String(WEEKLY_MISSION_REWARD));
  });
});

describe('weekly mission Daily Hub card', () => {
  it('sits after the weekly goal card and above daily quests, with three missions and buttons', () => {
    seed(W1, { clear5: 2, star15: 15, dc3: 0 }, ['star15']);
    const { onWeeklyMissionClaim, onWeeklyClaim, onClaim, onQuestClaim } = mountDailyUI();
    const list = document.getElementById('daily-list')!;
    const children = Array.from(list.children);
    expect(children).toHaveLength(6);
    expect(children[0].classList.contains('daily-row')).toBe(true);
    expect(children[1].classList.contains('daily-row')).toBe(true);
    expect(children[2].classList.contains('daily-row')).toBe(true);
    expect(children[3].id).toBe('weekly-goal');
    expect(children[4].id).toBe('weekly-missions');
    expect(children[5].id).toBe('daily-quests');

    const card = document.getElementById('weekly-missions')!;
    expect(card.tagName).toBe('LI');
    expect(card.dataset.week).toBe(W1);
    expect(card.dataset.state).toBe('progress');
    expect(card.getAttribute('aria-label')).toContain('Weekly Missions');
    expect(card.getAttribute('aria-label')).not.toContain('每周任务');
    const title = document.getElementById('weekly-missions-title')!;
    expect(title.querySelector('.i18n-en')?.textContent).toBe('Weekly Missions');
    expect(title.querySelector('[lang="zh-CN"]')?.textContent).toBe('每周任务');

    const rows = Array.from(document.querySelectorAll<HTMLElement>('#weekly-missions .wmission-row'));
    expect(rows.map((row) => row.dataset.mission)).toEqual(['clear5', 'star15', 'dc3']);
    expect(rows.map((row) => row.dataset.progress)).toEqual(['2', '15', '0']);
    expect(rows.map((row) => row.dataset.target)).toEqual(['5', '15', '3']);
    expect(rows[0].textContent).toContain('Clear 5 levels this week.');
    expect(rows[0].textContent).toContain('本周通关 5 个关卡');
    expect(rows[1].textContent).toContain('Earn 15 stars this week.');
    expect(rows[1].textContent).toContain('本周获得 15 颗星星');
    expect(rows[2].textContent).toContain('Play 3 Daily Challenge runs this week.');
    expect(rows[2].textContent).toContain('本周游玩 3 次每日挑战');
    expect(rows.map((row) => row.querySelector('.wmission-row__progress')?.textContent)).toEqual([
      '2/5',
      '15/15',
      '0/3',
    ]);

    const bClear = byId<HTMLButtonElement>('btn-wmission-clear5');
    const bStar = byId<HTMLButtonElement>('btn-wmission-star15');
    const bDc = byId<HTMLButtonElement>('btn-wmission-dc3');
    expect(bClear.disabled).toBe(true);
    expect(bClear.dataset.state).toBe('locked');
    expect(bClear.textContent).toContain('Claim 20 SPARKS');
    expect(bClear.textContent).toContain('领取 20 火花');
    expect(bStar.disabled).toBe(true);
    expect(bStar.dataset.state).toBe('claimed');
    expect(bStar.textContent).toContain('Claimed');
    expect(bStar.textContent).toContain('已领取');
    expect(bDc.disabled).toBe(true);

    bClear.click();
    bStar.click();
    bDc.click();
    expect(onWeeklyMissionClaim).not.toHaveBeenCalled();
    expect(onWeeklyClaim).not.toHaveBeenCalled();
    expect(onClaim).not.toHaveBeenCalled();
    expect(onQuestClaim).not.toHaveBeenCalled();

    seed(W1, { clear5: 5, star15: 15, dc3: 3 }, []);
    const { onWeeklyMissionClaim: onClaimTap } = (() => {
      activeUI?.destroy();
      activeUI = null;
      return mountDailyUI();
    })();
    for (const id of ['clear5', 'star15', 'dc3']) {
      const btn = byId<HTMLButtonElement>(`btn-wmission-${id}`);
      expect(btn.disabled).toBe(false);
      expect(btn.dataset.state).toBe('claimable');
      expect(btn.textContent).toContain('Claim 20 SPARKS');
      expect(btn.textContent).toContain('领取 20 火花');
      expect(btn.dataset.week).toBe(W1);
    }
    byId<HTMLButtonElement>('btn-wmission-clear5').click();
    expect(onClaimTap).toHaveBeenCalledTimes(1);
    expect(onClaimTap).toHaveBeenCalledWith('clear5');

    // No guilt copy, timers or fake urgency in the mission card.
    expect(card.textContent).not.toMatch(
      /countdown|timer|ends in|ends|expire|expiry|lost|loss|reset|real money|usd|\$|倒计时|剩余|结束|过期|失效|重置|充值|元/i,
    );
  });

  it('shows a disabled claim state when the clock moved back', () => {
    seed(W2, { clear5: 5, star15: 15, dc3: 3 }, []);
    const { onWeeklyMissionClaim } = mountDailyUI(peekWeeklyMissions(W1));
    const card = document.getElementById('weekly-missions')!;
    expect(card.dataset.week).toBe(W2);
    expect(card.dataset.clockBack).toBe('true');
    for (const id of ['clear5', 'star15', 'dc3']) {
      const btn = byId<HTMLButtonElement>(`btn-wmission-${id}`);
      expect(btn.disabled).toBe(true);
      expect(btn.dataset.state).toBe('locked');
    }
    byId<HTMLButtonElement>('btn-wmission-clear5').click();
    expect(onWeeklyMissionClaim).not.toHaveBeenCalled();
  });

  it('uses the 343 px card, 720 px centred iPad card, 48 px targets and static CSS', () => {
    const marker = CSS.indexOf('PASS L ITEM 5: WEEKLY MISSION CHAIN');
    expect(marker).toBeGreaterThan(0);
    const start = CSS.lastIndexOf('/*', marker);
    const end = CSS.indexOf('WEEKLY PERSONAL GOAL (Pass E)', start);
    const block = CSS.slice(start, CSS.lastIndexOf('/*', end));
    const rules = block.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(rules).toMatch(/\.wmission-card\s*\{[^}]*width:\s*311px;/);
    expect(rules).toMatch(/\.wmission-card\s*\{[^}]*background:\s*#0B0F1A;/);
    expect(rules).toMatch(/\.wmission-card\s*\{[^}]*color:\s*#F5F7FF;/);
    expect(rules).toMatch(/\.wmission-claim\s*\{[^}]*min-height:\s*48px;/);
    expect(rules).toMatch(/\.wmission-claim\s*\{[^}]*height:\s*48px;/);
    expect(rules).toMatch(/@media\s*\(min-width:\s*641px\)[\s\S]*?\.wmission-card\s*\{[^}]*max-width:\s*720px;[^}]*margin-left:\s*auto;[^}]*margin-right:\s*auto;/);
    expect(rules).toMatch(/@media\s*\(min-width:\s*641px\)[\s\S]*?\.wmission-list\s*\{[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/);
    expect(rules).not.toMatch(/#ff2d55|#ff6b81|#ff0000|rgb\(\s*255,\s*0,\s*0\s*\)|\bred\b/i);
    expect(block).not.toContain('@keyframes');
    expect(block).not.toContain('.btn--primary');
    expect(rules).not.toMatch(/infinite|pulse|blink|shake|sweep|translate|scale\(/i);
    expect(rules).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.wmission-card[\s\S]*?animation:\s*none\s*!important/);
    expect(rules).toContain("#app[data-reduce-motion='true'] .wmission-card");
    expect(rules).toContain("#app[data-calm='true'] .wmission-card");
    expect(rules).toMatch(/\.wmission-claim:active\s*\{[^}]*transform:\s*none/);
  });
});

describe('weekly mission real game events and claim taps', () => {
  it('counts real campaign clears and newly earned stars; practice does not count', () => {
    const g = mountGame();
    g.debugSetToday(TODAY);
    const week = W1;
    const beforeSparks = g.debugState().save.sparks;

    // A boss practice clear never counts toward weekly missions.
    g.debugMergeCampaign({ levels: { '15': { cleared: true, stars: 0, best: 0 } } });
    const started = g.debugStartPractice(15);
    expect(started).toBe(true);
    expect(g.debugPracticeFinish(5000, true)).toBe(true);
    expect(storedProg()).toEqual({ clear5: 0, star15: 0, dc3: 0 });

    g.debugStartLevel(1);
    expect(g.debugState().screen).toBe('playing');
    g.debugWin(100000, 1000);
    expect(g.debugState().screen).toBe('clear');
    expect(storedProg()).toEqual({ clear5: 1, star15: 3, dc3: 0 });

    // Replaying the same level at the same stars earns no new stars.
    g.debugStartLevel(1);
    g.debugWin(100000, 1000);
    expect(storedProg()).toEqual({ clear5: 2, star15: 3, dc3: 0 });

    // Three more campaign clears reach 5 clears and 15 new stars across levels.
    for (const level of [2, 3, 4]) {
      g.debugStartLevel(level);
      g.debugWin(100000, 1000);
      expect(g.debugState().screen).toBe('clear');
    }
    expect(storedProg()).toEqual({ clear5: 5, star15: 12, dc3: 0 });
    g.debugStartLevel(5);
    g.debugWin(100000, 1000);
    expect(storedProg()).toEqual({ clear5: 5, star15: 15, dc3: 0 });
    expect(g.debugState().save.v).toBe(3);
    expect(window.localStorage.getItem(WEEKLY_MISSION_STORAGE_KEYS.week)).toBe(week);
    expect(g.debugState().save.sparks).toBeGreaterThanOrEqual(beforeSparks);
  });

  it('counts finished Daily Challenge tries (hit/cap), not quit', () => {
    const g = mountGame();
    g.debugSetToday(TODAY);
    openDaily(g);
    expect(g.debugDailyStart()).toBe(true);
    stepFrames(g, 90, 16);
    g.debugKill(1234);
    waitForScreen(g, 'daily-result');
    expect(storedProg().dc3).toBe(1);

    expect(g.debugDailyLeaveResult()).toBe(true);
    expect(g.debugDailyStart()).toBe(true);
    stepFrames(g, 5, 16);
    expect(g.debugDailyQuit()).toBe(true);
    expect(storedProg().dc3).toBe(1);

    expect(g.debugDailyStart()).toBe(true);
    stepFrames(g, 90, 16);
    g.debugKill(4321);
    waitForScreen(g, 'daily-result');
    expect(storedProg().dc3).toBe(2);
  });

  it('pays 20 SPARKS only on one claim tap, double tap pays once, save version stays 3', () => {
    const g = mountGame();
    g.debugSetToday(TODAY);
    seed(W1, { clear5: 5, star15: 15, dc3: 3 }, []);
    openDaily(g);
    const before = g.debugState().save.sparks;
    const btn = byId<HTMLButtonElement>('btn-wmission-clear5');
    expect(btn.disabled).toBe(false);
    expect(btn.dataset.state).toBe('claimable');

    const playSpy = vi.spyOn(AudioEngine.prototype, 'play');
    btn.click();
    expect(g.debugState().save.sparks).toBe(before + 20);
    expect(storedClaims()).toEqual(['clear5']);
    expect(g.debugState().save.v).toBe(3);
    expect(playSpy.mock.calls.filter(([name]) => name === 'bonus')).toHaveLength(1);

    const after = byId<HTMLButtonElement>('btn-wmission-clear5');
    expect(after).not.toBe(btn);
    expect(after.disabled).toBe(true);
    expect(after.dataset.state).toBe('claimed');
    expect(after.textContent).toContain('Claimed');
    expect(after.textContent).toContain('已领取');
    after.click();
    expect(g.debugState().save.sparks).toBe(before + 20);
    expect(storedClaims()).toEqual(['clear5']);

    byId<HTMLButtonElement>('btn-wmission-star15').click();
    byId<HTMLButtonElement>('btn-wmission-dc3').click();
    expect(g.debugState().save.sparks).toBe(before + 60);
    expect(storedClaims()).toEqual(['clear5', 'star15', 'dc3']);
    expect(g.debugState().save.v).toBe(3);
  });

  it('plays no sound in Calm when a mission is claimed, with the same payout and paid state', () => {
    const g = mountGame();
    g.debugSetToday(TODAY);
    seed(W1, { clear5: 5, star15: 15, dc3: 3 }, []);
    const store = (g as unknown as { save: { setCalmPlay: (v: boolean) => void } }).save;
    store.setCalmPlay(true);
    openDaily(g);
    const before = g.debugState().save.sparks;
    const playSpy = vi.spyOn(AudioEngine.prototype, 'play');
    const btn = byId<HTMLButtonElement>('btn-wmission-dc3');
    expect(btn.disabled).toBe(false);
    btn.click();
    expect(g.debugState().save.sparks).toBe(before + 20);
    expect(playSpy).not.toHaveBeenCalled();
    expect(byId<HTMLButtonElement>('btn-wmission-dc3').dataset.state).toBe('claimed');
  });
});
