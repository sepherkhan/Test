import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { emptyDailyHub } from '../src/game/daily';
import { GameEngine } from '../src/game/engine';
import {
  QUEST_GOALS,
  QUEST_IDS,
  QUEST_REWARDS,
  QUEST_STORAGE_KEYS,
  QUEST_TOTAL_DAILY,
  addQuestDodge,
  claimQuest,
  emptyQuestState,
  isQuestDateKey,
  msToNextQuestDay,
  peekQuestState,
  peekQuestStreak,
  peekQuestView,
  questDateKey,
  questHubView,
  reconcileQuestDay,
  recordQuestDayPaid,
  recordQuestRunEnd,
  resetQuestState,
  sanitizeQuestState,
  syncQuests,
  type QuestId,
} from '../src/game/quests';
import { STRINGS } from '../src/game/strings';
import { DailyUI } from '../src/ui/daily';
import { setLang } from '../src/i18n';

const CSS = readFileSync(path.resolve('src/style.css'), 'utf8');
const DAY1 = '2026-12-15';
const DAY2 = '2026-12-16';
const DAY3 = '2026-12-17';

const MARKUP = `
<ul id="daily-list" aria-label="Daily rewards · 每日奖励"></ul>
<p id="daily-status" role="status" aria-live="polite"></p>
<button id="btn-daily-close" type="button"></button>
<button id="btn-daily-back" type="button"></button>`;

let active: DailyUI | null = null;

beforeEach(() => {
  window.localStorage.clear();
  document.body.innerHTML = MARKUP;
});

afterEach(() => {
  active?.destroy();
  active = null;
  document.body.innerHTML = '';
  window.localStorage.clear();
});

function seed(day: string, prog: Partial<Record<QuestId, number>> = {}, claims: QuestId[] = [], hi?: string): void {
  window.localStorage.setItem(QUEST_STORAGE_KEYS.day, day);
  window.localStorage.setItem(QUEST_STORAGE_KEYS.hi, hi ?? day);
  window.localStorage.setItem(
    QUEST_STORAGE_KEYS.prog,
    JSON.stringify({ run: prog.run ?? 0, dodge: prog.dodge ?? 0, level: prog.level ?? 0 }),
  );
  window.localStorage.setItem(QUEST_STORAGE_KEYS.claim, JSON.stringify(claims));
}

function storedProg(): { run: number; dodge: number; level: number } {
  return JSON.parse(window.localStorage.getItem(QUEST_STORAGE_KEYS.prog) ?? '{}');
}

describe('daily quest rules and strings', () => {
  it('pays 10 + 15 + 25 = 50 SPARKS with no all-three bonus', () => {
    expect(QUEST_IDS).toEqual(['run', 'dodge', 'level']);
    expect(QUEST_GOALS).toEqual({ run: 2, dodge: 60, level: 1 });
    expect(QUEST_REWARDS).toEqual({ run: 10, dodge: 15, level: 25 });
    expect(QUEST_REWARDS.run + QUEST_REWARDS.dodge + QUEST_REWARDS.level).toBe(50);
    expect(QUEST_TOTAL_DAILY).toBe(50);
  });

  it('has every Daily Quests string in EN and zh-Hans with the brief text', () => {
    const expected: Record<string, [string, string]> = {
      'quest.title': ['Daily quests', '每日任务'],
      'quest.q1': ['Finish 2 runs', '完成 2 局'],
      'quest.q2': ['Dodge 60 hazards', '躲避 60 个障碍'],
      'quest.q3': ['Clear 1 level', '通关 1 个关卡'],
      'quest.q1.note': ['Any mode. A finished run counts.', '任意模式，完成后计数。'],
      'quest.q2.note': ['In any run. Paused time does not count.', '任意对局，暂停时间不计。'],
      'quest.q3.note': ['Replay a cleared level.', '可重玩已通关的关卡。'],
      'quest.prog': ['{a}/{b}', '{a}/{b}'],
      'quest.claim': ['Claim', '领取'],
      'quest.claimed': ['Claimed', '已领取'],
      'quest.alldone': ['All quests done.', '今日任务已全部完成。'],
    };
    for (const [key, [en, zh]] of Object.entries(expected)) {
      expect(STRINGS.en[key], `EN ${key}`).toBe(en);
      expect(STRINGS.zh[key], `zh ${key}`).toBe(zh);
    }
  });

  it('uses a local date key and measures time to the next local midnight', () => {
    expect(isQuestDateKey('2026-12-15')).toBe(true);
    expect(isQuestDateKey('2026-02-30')).toBe(false);
    expect(isQuestDateKey('today')).toBe(false);
    const beforeMidnight = new Date(2026, 11, 15, 23, 59, 59, 0).getTime();
    const atMidnight = new Date(2026, 11, 16, 0, 0, 0, 0).getTime();
    expect(questDateKey(beforeMidnight)).toBe('2026-12-15');
    expect(questDateKey(atMidnight)).toBe('2026-12-16');
    expect(msToNextQuestDay(beforeMidnight)).toBe(1000);
    expect(msToNextQuestDay(atMidnight)).toBe(86_400_000);
  });

  it('sanitizes broken storage back to a clean day', () => {
    expect(sanitizeQuestState(null, DAY1)).toEqual(emptyQuestState(DAY1));
    expect(sanitizeQuestState({ day: 'bad', prog: { run: 9 } }, DAY1)).toEqual(emptyQuestState(DAY1));
    const clean = sanitizeQuestState(
      { day: DAY1, hi: DAY2, prog: { run: '2', dodge: -5, level: 99 }, claims: ['dodge', 'dodge', 'x'] },
      DAY1,
    );
    expect(clean.prog).toEqual({ run: 2, dodge: 0, level: 99 });
    expect(clean.claims).toEqual(['dodge']);
    expect(clean.hi).toBe(DAY2);
  });
});

describe('run-id and live hazard counting', () => {
  it('counts one finished run once per run id, even after another read', () => {
    const first = recordQuestRunEnd('run-a', false, DAY1);
    expect(first.counted).toBe(true);
    expect(first.state.prog).toEqual({ run: 1, dodge: 0, level: 0 });
    expect(storedProg()).toEqual({ run: 1, dodge: 0, level: 0 });

    const again = recordQuestRunEnd('run-a', false, DAY1);
    expect(again.counted).toBe(false);
    expect(again.state.prog.run).toBe(1);
    expect(storedProg().run).toBe(1);

    // A fresh read (the reload path) still blocks the same run id.
    expect(peekQuestState(DAY1).prog.run).toBe(1);
    recordQuestRunEnd('run-a', false, DAY1);
    expect(peekQuestState(DAY1).prog.run).toBe(1);

    recordQuestRunEnd('run-b', false, DAY1);
    expect(peekQuestState(DAY1).prog.run).toBe(2);
    expect(questHubView(peekQuestState(DAY1)).rows.find((r) => r.id === 'run')?.state).toBe('claimable');
  });

  it('a level clear counts for Q1 and Q3 once, and level clears can be replayed', () => {
    const clear = recordQuestRunEnd('clear-1', true, DAY1);
    expect(clear.state.prog).toEqual({ run: 1, dodge: 0, level: 1 });
    const replay = recordQuestRunEnd('replay-1', true, DAY1);
    expect(replay.state.prog).toEqual({ run: 2, dodge: 0, level: 2 });
    expect(replay.state.prog.run).toBe(2);
    expect(replay.state.prog.level).toBe(2);
  });

  it('counts a dodged hazard from the live engine loop, not while dying', () => {
    const events: string[] = [];
    const engine = new GameEngine({ onEvent: (event) => events.push(event.type), reducedMotion: true });
    engine.reset({ width: 1000, height: 1000, bottomOffset: 150 }, getLevelLike());
    engine.obstacles.push({ id: 77, kind: 'block', x: 500, y: 950, w: 60, h: 40, vx: 0, vy: 1000, phase: 0 });
    engine.update(0.2, { axis: 0, dragTargetX: null, snap: false });
    expect(engine.dodges).toBe(1);
    expect(events).toContain('dodge');

    engine.mode = 'dying';
    engine.obstacles.push({ id: 78, kind: 'block', x: 500, y: 950, w: 60, h: 40, vx: 0, vy: 1000, phase: 0 });
    engine.update(0.2, { axis: 0, dragTargetX: null, snap: false });
    expect(engine.dodges).toBe(1);
  });

  it('adds dodge counts live and caps the displayed progress at the goal', () => {
    addQuestDodge(59, DAY1);
    let view = peekQuestView(DAY1);
    expect(view.rows.find((r) => r.id === 'dodge')).toMatchObject({ raw: 59, progress: 59, state: 'progress' });
    addQuestDodge(4, DAY1);
    view = peekQuestView(DAY1);
    expect(view.rows.find((r) => r.id === 'dodge')).toMatchObject({
      raw: 63,
      progress: 60,
      state: 'claimable',
      progressLabel: '60/60',
    });
  });
});

describe('claim and reset payouts', () => {
  it('claims a reached quest once, pays once, and blocks a second tap', () => {
    recordQuestRunEnd('a', false, DAY1);
    recordQuestRunEnd('b', false, DAY1);
    const first = claimQuest('run', DAY1);
    expect(first).toMatchObject({ ok: true, reward: 10 });
    expect(first.state.claims).toEqual(['run']);
    expect(JSON.parse(window.localStorage.getItem(QUEST_STORAGE_KEYS.claim) ?? '[]')).toEqual(['run']);
    const second = claimQuest('run', DAY1);
    expect(second).toMatchObject({ ok: false, reward: 0, reason: 'already' });
    expect(second.state.claims).toEqual(['run']);
  });

  it('refuses a quest that has not reached its goal', () => {
    const out = claimQuest('dodge', DAY1);
    expect(out).toMatchObject({ ok: false, reward: 0, reason: 'not_ready' });
    expect(out.state.claims).toEqual([]);
  });

  it('marks all three done only after all three are claimed', () => {
    recordQuestRunEnd('r1', true, DAY1);
    recordQuestRunEnd('r2', false, DAY1);
    addQuestDodge(60, DAY1);
    claimQuest('run', DAY1);
    claimQuest('dodge', DAY1);
    expect(peekQuestView(DAY1).allDone).toBe(false);
    const last = claimQuest('level', DAY1);
    expect(last.ok).toBe(true);
    expect(last.reward).toBe(25);
    expect(last.view.allDone).toBe(true);
    expect(last.view.rows.map((r) => r.state)).toEqual(['claimed', 'claimed', 'claimed']);
  });

  it('pays reached unclaimed quests at reset and pays unreached quests nothing', () => {
    seed(DAY1, { run: 2, dodge: 59, level: 1 });
    const reset = syncQuests(DAY2);
    expect(reset.reset).toBe(true);
    expect(reset.paid).toEqual(['run', 'level']);
    expect(reset.payout).toBe(35); // 10 + 25; dodge 59 is not reached
    expect(reset.state.day).toBe(DAY2);
    expect(reset.state.hi).toBe(DAY2);
    expect(reset.state.prog).toEqual({ run: 0, dodge: 0, level: 0 });
    expect(reset.state.claims).toEqual([]);
    expect(storedProg()).toEqual({ run: 0, dodge: 0, level: 0 });

    // The reset only pays once.
    const again = syncQuests(DAY2);
    expect(again.reset).toBe(false);
    expect(again.payout).toBe(0);
    expect(again.paid).toEqual([]);
  });

  it('does not pay an unclaimed quest that already paid', () => {
    seed(DAY1, { run: 2, dodge: 60, level: 1 }, ['run', 'dodge', 'level']);
    const reset = syncQuests(DAY2);
    expect(reset.reset).toBe(true);
    expect(reset.payout).toBe(0);
    expect(reset.paid).toEqual([]);
  });
});

describe('day key and clock guard', () => {
  it('clock back: no reset, progress stays, and the day key does not go back', () => {
    seed(DAY2, { run: 1, dodge: 30, level: 0 }, ['run']);
    const back = syncQuests(DAY1);
    expect(back.reset).toBe(false);
    expect(back.payout).toBe(0);
    expect(back.state.day).toBe(DAY2);
    expect(back.state.hi).toBe(DAY2);
    expect(back.state.prog).toEqual({ run: 1, dodge: 30, level: 0 });
    expect(back.state.claims).toEqual(['run']);
    expect(window.localStorage.getItem(QUEST_STORAGE_KEYS.day)).toBe(DAY2);
    expect(window.localStorage.getItem(QUEST_STORAGE_KEYS.hi)).toBe(DAY2);
    // A later play while the clock is still back adds to the same day key.
    addQuestDodge(1, DAY1);
    expect(peekQuestState(DAY2).prog.dodge).toBe(31);
    expect(peekQuestState(DAY1).day).toBe(DAY2);
  });

  it('clock forward: one reset only, skipped days give no extra quests or retro pay', () => {
    seed(DAY1, { run: 2, dodge: 60, level: 1 });
    const jump = syncQuests('2026-12-20');
    expect(jump.reset).toBe(true);
    expect(jump.paid).toEqual(['run', 'dodge', 'level']);
    expect(jump.payout).toBe(50);
    expect(jump.state.day).toBe('2026-12-20');
    expect(jump.state.hi).toBe('2026-12-20');
    expect(jump.state.prog).toEqual({ run: 0, dodge: 0, level: 0 });

    // Two days later is a normal next-day reset, with no payout for the skipped days.
    const next = syncQuests('2026-12-22');
    expect(next.reset).toBe(true);
    expect(next.payout).toBe(0);
    expect(next.state.day).toBe('2026-12-22');
    const noRetro = syncQuests('2026-12-25');
    expect(noRetro.payout).toBe(0);
    expect(noRetro.state.day).toBe('2026-12-25');
  });

  it('nd.qhi only moves forward and the clock-back state survives a reload read', () => {
    seed(DAY2, { dodge: 12 });
    const r1 = syncQuests(DAY3);
    expect(r1.state.hi).toBe(DAY3);
    expect(window.localStorage.getItem(QUEST_STORAGE_KEYS.hi)).toBe(DAY3);
    const back = syncQuests(DAY2);
    expect(back.state.day).toBe(DAY3);
    expect(back.state.hi).toBe(DAY3);
    expect(window.localStorage.getItem(QUEST_STORAGE_KEYS.hi)).toBe(DAY3);
    // A run-end on the day key still works, and a fresh read at the back clock keeps it.
    addQuestDodge(12, DAY2);
    expect(peekQuestState(DAY2).prog.dodge).toBe(12);
    expect(peekQuestState(DAY2).day).toBe(DAY3);
    expect(peekQuestState(DAY2).hi).toBe(DAY3);
  });

  it('reconcile is pure and does not change its input state', () => {
    const original = {
      day: DAY1,
      hi: DAY1,
      prog: { run: 2, dodge: 60, level: 1 },
      claims: [] as QuestId[],
      runIds: [],
    };
    const copy = JSON.parse(JSON.stringify(original));
    const rec = reconcileQuestDay(original, DAY2);
    expect(rec.payout).toBe(50);
    expect(original).toEqual(copy);
    expect(rec.state.prog).toEqual({ run: 0, dodge: 0, level: 0 });
  });

  it('resetQuestState clears progress and claims', () => {
    seed(DAY1, { run: 2, dodge: 60, level: 1 }, ['run']);
    const view = resetQuestState(DAY1);
    expect(view.rows.map((r) => r.state)).toEqual(['locked', 'locked', 'locked']);
    expect(view.allDone).toBe(false);
    expect(storedProg()).toEqual({ run: 0, dodge: 0, level: 0 });
    expect(JSON.parse(window.localStorage.getItem(QUEST_STORAGE_KEYS.claim) ?? '[]')).toEqual([]);
  });
});

describe('Daily Hub quest rows', () => {
  function mount(today = DAY1) {
    const onClaim = vi.fn();
    const onQuestClaim = vi.fn();
    const onGo = vi.fn();
    const onBack = vi.fn();
    const ui = new DailyUI({ onClaim, onQuestClaim, onGo, onBack });
    active = ui;
    ui.render(emptyDailyHub(), today);
    return { ui, onClaim, onQuestClaim };
  }

  it('renders the section directly under the daily challenge row with three rows at gap 8', () => {
    mount(DAY1);
    const list = document.getElementById('daily-list')!;
    const challenge = list.querySelector('.daily-row--challenge')!;
    const section = document.getElementById('daily-quests')!;
    expect(section.tagName).toBe('LI');
    const weekly = document.getElementById('weekly-goal')!;
    expect(weekly.tagName).toBe('LI');
    const missions = document.getElementById('weekly-missions')!;
    expect(missions.tagName).toBe('LI');
    expect(challenge.nextElementSibling).toBe(weekly);
    expect(weekly.nextElementSibling).toBe(missions);
    expect(missions.nextElementSibling).toBe(section);
    const rows = Array.from(section.querySelectorAll<HTMLElement>('.dq-row'));
    expect(rows.map((el) => el.dataset.quest)).toEqual(['run', 'dodge', 'level']);
    expect(section.querySelector('#daily-quests-title')?.textContent).toContain('Daily quests');
    expect(section.querySelector('#daily-quests-title')?.textContent).toContain('每日任务');
    for (const row of rows) {
      expect(row.textContent).toContain(['Finish 2 runs', 'Dodge 60 hazards', 'Clear 1 level'][rows.indexOf(row)] ?? '');
    }
    expect(CSS).toContain("background: #14102E;");
    expect(CSS).toContain("border: 1px solid #2B2456;");
    expect(CSS).toContain('border-radius: 14px;');
    expect(CSS).toContain('height: 72px;');
    expect(CSS).toContain('gap: 8px;');
  });

  it('shows the four row states: locked, progress, claimable and claimed', () => {
    // run: progress (1 of 2), dodge: claimable, level: locked.
    seed(DAY1, { run: 1, dodge: 60, level: 0 });
    mount(DAY1);
    const runRow = document.getElementById('daily-quest-run')!;
    const dodgeRow = document.getElementById('daily-quest-dodge')!;
    const levelRow = document.getElementById('daily-quest-level')!;

    expect(runRow.dataset.state).toBe('progress');
    expect(runRow.querySelector('.dq-prog')?.textContent).toBe('1/2');
    expect(runRow.querySelector('.dq-claim')).toBeNull();
    expect(runRow.querySelector<HTMLElement>('.dq-bar i')?.style.width).toBe('50%');

    expect(dodgeRow.dataset.state).toBe('claimable');
    expect(dodgeRow.querySelector('.dq-prog')?.textContent).toBe('60/60');
    const claimBtn = dodgeRow.querySelector<HTMLButtonElement>('button.dq-claim')!;
    expect(claimBtn).not.toBeNull();
    expect(claimBtn.textContent).toContain('Claim');
    expect(claimBtn.textContent).toContain('领取');
    expect(claimBtn.dataset.questId).toBe('dodge');

    expect(levelRow.dataset.state).toBe('locked');
    expect(levelRow.querySelector('.dq-prog')?.hidden).toBe(true);
    expect(levelRow.querySelector('.dq-claim')).toBeNull();

    // Claimed state: no pill, Claimed / 已领取 text present.
    seed(DAY1, { run: 2, dodge: 60, level: 1 }, ['run', 'dodge', 'level']);
    active!.render(emptyDailyHub(), DAY1);
    for (const id of ['run', 'dodge', 'level'] as QuestId[]) {
      const row = document.getElementById(`daily-quest-${id}`)!;
      expect(row.dataset.state).toBe('claimed');
      expect(row.querySelector('.dq-claim')).toBeNull();
      expect(row.querySelector('.dq-claimed')?.textContent).toContain('Claimed');
      expect(row.querySelector('.dq-claimed')?.textContent).toContain('已领取');
    }
    const title = document.getElementById('daily-quests-title')!;
    expect(title.classList.contains('is-done')).toBe(true);
    expect(title.textContent).toContain('All quests done.');
    expect(title.textContent).toContain('今日任务已全部完成。');
    expect(CSS).toMatch(/\.dq-row\[data-state='claimed'\]\s*\{[^}]*opacity:\s*0\.6/);
    expect(CSS).toMatch(/\.dq-row\[data-state='claimed'\] \.dq-bar\s*\{[^}]*opacity:\s*0\.6/);
    expect(CSS).toMatch(/\.daily-quests__title\.is-done,[\s\S]*?color:\s*#38E07B/);
  });

  it('routes a claim tap once and ignores locked or claimed rows', () => {
    seed(DAY1, { run: 1, dodge: 60, level: 0 });
    const { onQuestClaim, onClaim } = mount(DAY1);
    const claimBtn = document.querySelector<HTMLButtonElement>('#daily-quest-dodge button.dq-claim')!;
    claimBtn.click();
    expect(onQuestClaim).toHaveBeenCalledTimes(1);
    expect(onQuestClaim).toHaveBeenCalledWith('dodge');
    expect(onClaim).not.toHaveBeenCalled();
    // Locked row has no button to tap.
    expect(document.querySelector('#daily-quest-level button')).toBeNull();
    // The section style block has no moving parts and is Reduce Motion safe.
    const rule = CSS.match(/\.dq-claim\s*\{[^}]*\}/)?.[0] ?? '';
    expect(rule).toContain('width: 72px;');
    expect(rule).toContain('height: 44px;');
    expect(rule).toContain('background: #38E07B;');
    expect(rule).toContain('color: #0B0A1F;');
    expect(rule).toContain('font-size: 15px;');
    expect(rule).toContain('font-weight: 700;');
    expect(rule).toContain('transition: none;');
    expect(rule).toContain('animation: none;');
  });

  it('shows the all-done title in green and keeps rows visible as claimed', () => {
    seed(DAY1, { run: 2, dodge: 60, level: 1 }, ['run', 'dodge', 'level']);
    mount(DAY1);
    const section = document.getElementById('daily-quests')!;
    expect(section.querySelectorAll('.dq-row')).toHaveLength(3);
    expect(section.textContent).toContain('All quests done.');
    expect(section.textContent).toContain('今日任务已全部完成。');
    expect(section.textContent).not.toContain('Time left');
    expect(section.textContent).not.toContain('ends in');
  });

  it('renders only three hub rows and three quest rows, with no legacy quest rows', () => {
    mount(DAY1);
    expect(document.querySelectorAll('#daily-list > .daily-row')).toHaveLength(3);
    expect(document.querySelectorAll('#daily-quests .dq-row')).toHaveLength(3);
    for (const id of ['quest_level', 'quest_crate', 'quest_quick', 'quest_bonus']) {
      expect(document.querySelector(`#daily-list .daily-row--${id}`)).toBeNull();
    }
  });

  it('shows Streak N only at 2+ and adds it to the aria-label', () => {
    recordQuestDayPaid(DAY1, DAY1);
    mount(DAY1);
    let row = document.getElementById('daily-quest-streak')!;
    expect(row.textContent).toContain('Quests done 1');
    expect(row.textContent).toContain('Best streak 1');
    expect(row.querySelector('.dq-streak__current')).toBeNull();
    expect(row.getAttribute('aria-label')).not.toContain('Streak 1');

    recordQuestDayPaid(DAY2, DAY2);
    mount(DAY2);
    row = document.getElementById('daily-quest-streak')!;
    expect(row.querySelector('.dq-streak__current')?.textContent).toContain('Streak 2');
    expect(row.querySelector('.dq-streak__current')?.textContent).toContain('连续 2 天');
    expect(row.getAttribute('aria-label')).toContain('Streak 2');
    expect(row.getAttribute('aria-label')).not.toContain('连续 2 天');

    setLang('zh');
    try {
      mount(DAY2);
      row = document.getElementById('daily-quest-streak')!;
      expect(row.getAttribute('aria-label')).toContain('连续 2 天');
      expect(row.getAttribute('aria-label')).not.toContain('Streak 2');
    } finally {
      setLang('en');
    }
    mount(DAY2);
    row = document.getElementById('daily-quest-streak')!;

    // A missed day hides the current streak and its aria text.
    mount('2026-12-18');
    row = document.getElementById('daily-quest-streak')!;
    expect(row.querySelector('.dq-streak__current')).toBeNull();
    expect(row.getAttribute('aria-label')).not.toContain('Streak');
    expect(row.textContent).not.toMatch(/lost|loss|lose|broke/i);
  });

  it('keeps current streak state in nd.qrun and writes no nd.st.qMeta key', () => {
    window.localStorage.setItem(QUEST_STORAGE_KEYS.runs, JSON.stringify(['run-a']));
    window.localStorage.setItem(QUEST_STORAGE_KEYS.prog, JSON.stringify({ run: 1, dodge: 2, level: 3 }));
    window.localStorage.setItem(QUEST_STORAGE_KEYS.day, DAY1);
    window.localStorage.setItem(QUEST_STORAGE_KEYS.hi, DAY1);
    window.localStorage.setItem(QUEST_STORAGE_KEYS.claim, JSON.stringify(['run']));

    recordQuestDayPaid(DAY1, DAY1);
    expect(window.localStorage.getItem('nd.st.qDays')).toBe('1');
    expect(window.localStorage.getItem('nd.st.qBest')).toBe('1');
    expect(window.localStorage.getItem('nd.st.qMeta')).toBeNull();
    expect(JSON.parse(window.localStorage.getItem(QUEST_STORAGE_KEYS.runs) ?? '[]')).toEqual([
      'run-a',
      'st:1:2026-12-15',
    ]);
    // Existing quest keys are not changed by the counter write.
    expect(window.localStorage.getItem(QUEST_STORAGE_KEYS.prog)).toBe(JSON.stringify({ run: 1, dodge: 2, level: 3 }));
    expect(window.localStorage.getItem(QUEST_STORAGE_KEYS.day)).toBe(DAY1);
    expect(window.localStorage.getItem(QUEST_STORAGE_KEYS.hi)).toBe(DAY1);
    expect(window.localStorage.getItem(QUEST_STORAGE_KEYS.claim)).toBe(JSON.stringify(['run']));

    // A repeat call on the same day writes nothing.
    const before = JSON.stringify(Object.fromEntries(Object.keys(window.localStorage).sort().map((k) => [k, window.localStorage.getItem(k)])));
    recordQuestDayPaid(DAY1, DAY1);
    const after = JSON.stringify(Object.fromEntries(Object.keys(window.localStorage).sort().map((k) => [k, window.localStorage.getItem(k)])));
    expect(after).toBe(before);

    // Run-id double-count guard still works alongside the streak entry.
    expect(recordQuestRunEnd('run-a', false, DAY1).counted).toBe(false);
    expect(recordQuestRunEnd('run-b', false, DAY1).counted).toBe(true);
    expect(JSON.parse(window.localStorage.getItem(QUEST_STORAGE_KEYS.runs) ?? '[]')).toEqual([
      'run-a',
      'run-b',
      'st:1:2026-12-15',
    ]);
    expect(peekQuestStreak(DAY1)).toEqual({ days: 1, best: 1, current: 1 });

    recordQuestDayPaid(DAY2, DAY2);
    expect(JSON.parse(window.localStorage.getItem(QUEST_STORAGE_KEYS.runs) ?? '[]')).toEqual([
      'run-a',
      'run-b',
      'st:2:2026-12-16',
    ]);
    expect(window.localStorage.getItem('nd.st.qMeta')).toBeNull();
  });
});

function getLevelLike() {
  return {
    id: 1,
    name: 'FIRST LIGHT',
    target: 40,
    speed: 320,
    interval: 1.1,
    multiplier: 1,
    difficulty: 1,
    silver: 100,
    gold: 200,
    mgGap: 0,
    wallGap: 0,
    allowed: [],
    mechanics: [],
    patterns: [],
    gauntlet: null,
  };
}
