import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { emptyDailyHub } from '../src/game/daily';
import { DailyUI } from '../src/ui/daily';
import { setLang } from '../src/i18n';
import {
  WEEKLY_GOAL_STORAGE_KEYS,
  claimWeeklyGoal,
  peekWeeklyGoal,
  type WeeklyGoalView,
} from '../src/game/weeklyGoal';

const CSS = readFileSync(path.resolve('src/style.css'), 'utf8');
const W1 = '2026-12-14';
const W2 = '2026-12-21';
const TODAY = '2026-12-17';

const MARKUP = `
<ul id="daily-list" aria-label="Daily rewards · 每日奖励"></ul>
<p id="daily-status" role="status" aria-live="polite"></p>
<button id="btn-daily-close" type="button"></button>
<button id="btn-daily-back" type="button"></button>`;

const start = CSS.indexOf('WEEKLY PERSONAL GOAL (Pass E)');
const WGOAL_CSS = CSS.slice(
  CSS.lastIndexOf('/*', start),
  CSS.lastIndexOf('/*', CSS.indexOf('Badges wall', start)),
);
const RULES = WGOAL_CSS.replace(/\/\*[\s\S]*?\*\//g, '');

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

function seed(
  week: string,
  prog: { runs: number; boss: number; qdays: number },
  claim: string | null = null,
): void {
  window.localStorage.setItem(WEEKLY_GOAL_STORAGE_KEYS.week, week);
  window.localStorage.setItem(WEEKLY_GOAL_STORAGE_KEYS.prog, JSON.stringify(prog));
  if (claim === null) window.localStorage.removeItem(WEEKLY_GOAL_STORAGE_KEYS.claim);
  else window.localStorage.setItem(WEEKLY_GOAL_STORAGE_KEYS.claim, claim);
}

function mount(weekly?: WeeklyGoalView) {
  const onWeeklyClaim = vi.fn();
  const onClaim = vi.fn();
  const onQuestClaim = vi.fn();
  const onGo = vi.fn();
  const onBack = vi.fn();
  const ui = new DailyUI({ onClaim, onQuestClaim, onWeeklyClaim, onGo, onBack });
  active = ui;
  ui.render(emptyDailyHub(), TODAY, W1, undefined, weekly ?? peekWeeklyGoal(W1));
  return { ui, onWeeklyClaim, onClaim, onQuestClaim, onGo, onBack };
}

function card(): HTMLLIElement {
  const el = document.getElementById('weekly-goal');
  if (!el) throw new Error('missing weekly goal card');
  return el as HTMLLIElement;
}

function claimButton(): HTMLButtonElement {
  const el = document.getElementById('btn-weekly-goal-claim');
  if (!el) throw new Error('missing weekly claim button');
  return el as HTMLButtonElement;
}

function rows(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('#weekly-goal .wgoal-row'));
}

function ruleBlock(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = RULES.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  return match?.[1] ?? '';
}

describe('Weekly goal Daily Hub card', () => {
  it('sits after the daily challenge row and above the daily quests card', () => {
    mount();
    const list = document.getElementById('daily-list')!;
    const children = Array.from(list.children);
    expect(children).toHaveLength(6);
    expect(children.slice(0, 3).every((el) => el.classList.contains('daily-row'))).toBe(true);
    expect(children[3]).toBe(card());
    expect(children[4]?.id).toBe('weekly-missions');
    expect(children[5]?.id).toBe('daily-quests');
    expect(card().tagName).toBe('LI');
    expect(card().previousElementSibling?.classList.contains('daily-row--challenge')).toBe(true);
    expect(card().nextElementSibling?.id).toBe('weekly-missions');
    expect(document.querySelectorAll('#daily-list .daily-row')).toHaveLength(3);
    expect(document.querySelectorAll('#daily-list .daily-flag')).toHaveLength(1);
  });

  it('shows title, week line, three a/b rows, claim and all-done text in EN and zh-Hans', () => {
    mount();
    const el = card();
    expect(el.dataset.week).toBe(W1);
    expect(el.dataset.state).toBe('progress');
    expect(el.dataset.complete).toBe('false');
    expect(el.dataset.claimed).toBe('false');
    expect(el.dataset.clockBack).toBe('false');
    expect(el.getAttribute('aria-label')).toContain('WEEKLY GOALS');
    expect(el.getAttribute('aria-label')).not.toContain('每周目标');

    const title = document.getElementById('weekly-goal-title')!;
    expect(title.querySelector('.i18n-en')?.textContent).toBe('WEEKLY GOALS');
    expect(title.querySelector('[lang="zh-CN"]')?.textContent).toBe('每周目标');
    expect(el.textContent).toContain('THIS WEEK');
    expect(el.textContent).toContain('本周');
    expect(el.textContent).toContain('PLAY 3 RUNS');
    expect(el.textContent).toContain('完成 3 局');
    expect(el.textContent).toContain('CLEAR 1 BOSS');
    expect(el.textContent).toContain('击败 1 个首领');
    expect(el.textContent).toContain('3 QUEST DAYS');
    expect(el.textContent).toContain('完成 3 天任务');
    expect(el.textContent).toContain('CLAIM 30 SPARKS');
    expect(el.textContent).toContain('领取 30 火花');
    expect(el.textContent).toContain('ALL DONE');
    expect(el.textContent).toContain('全部完成');
    expect(document.getElementById('weekly-goal-done')?.hidden).toBe(true);
    expect(el.querySelectorAll('[lang="zh-CN"]').length).toBeGreaterThanOrEqual(6);
    expect(el.querySelectorAll('.i18n-en').length).toBeGreaterThanOrEqual(6);

    const goalRows = rows();
    expect(goalRows.map((row) => row.dataset.goal)).toEqual(['runs', 'boss', 'qdays']);
    expect(goalRows.map((row) => row.querySelector('.wgoal-row__progress')?.textContent)).toEqual([
      '0/3',
      '0/1',
      '0/3',
    ]);
    for (const row of goalRows) {
      expect(row.dataset.state).toBe('progress');
      expect(row.querySelector('.wgoal-row__mark')?.hidden).toBe(true);
      expect(row.querySelector('.wgoal-row__label .i18n-en')).not.toBeNull();
      expect(row.querySelector('.wgoal-row__label [lang="zh-CN"]')).not.toBeNull();
    }
    expect(claimButton().disabled).toBe(true);
    expect(claimButton().dataset.state).toBe('locked');
    expect(claimButton().textContent).toContain('CLAIM 30 SPARKS');
    expect(claimButton().textContent).toContain('领取 30 火花');

    // No countdown, ends-in, loss/expiry/reset warning, or real-money text in the card.
    expect(el.textContent).not.toMatch(
      /countdown|timer|ends in|ends|expire|expiry|lost|loss|reset|real money|usd|\$|倒计时|剩余|结束|过期|失效|重置|充值|元/i,
    );
  });

  it('does not route claim taps before all three goals are done', () => {
    const { onWeeklyClaim, onClaim, onQuestClaim } = mount();
    expect(claimButton().disabled).toBe(true);
    claimButton().click();
    expect(onWeeklyClaim).not.toHaveBeenCalled();
    expect(onClaim).not.toHaveBeenCalled();
    expect(onQuestClaim).not.toHaveBeenCalled();
  });

  it('shows ALL DONE, marks and an enabled CLAIM when complete and unclaimed, then routes one tap', () => {
    seed(W1, { runs: 3, boss: 1, qdays: 3 }, null);
    const { onWeeklyClaim, onClaim } = mount();
    const el = card();
    expect(el.dataset.state).toBe('claimable');
    expect(el.dataset.complete).toBe('true');
    expect(el.dataset.claimed).toBe('false');
    expect(document.getElementById('weekly-goal-done')?.hidden).toBe(false);
    for (const row of rows()) {
      expect(row.dataset.state).toBe('done');
      expect(row.classList.contains('is-done')).toBe(true);
      expect(row.querySelector('.wgoal-row__mark')?.hidden).toBe(false);
    }
    expect(rows().map((row) => row.querySelector('.wgoal-row__progress')?.textContent)).toEqual([
      '3/3',
      '1/1',
      '3/3',
    ]);
    const btn = claimButton();
    expect(btn.disabled).toBe(false);
    expect(btn.dataset.state).toBe('claimable');
    expect(btn.dataset.week).toBe(W1);
    expect(btn.textContent).toContain('CLAIM 30 SPARKS');
    expect(btn.textContent).toContain('领取 30 火花');
    btn.click();
    expect(onWeeklyClaim).toHaveBeenCalledTimes(1);
    expect(onClaim).not.toHaveBeenCalled();
  });

  it('shows CLAIMED with a disabled button after the week is paid, and same numbers', () => {
    seed(W1, { runs: 3, boss: 1, qdays: 3 }, W1);
    const { onWeeklyClaim } = mount();
    const el = card();
    expect(el.dataset.state).toBe('claimed');
    expect(el.dataset.claimed).toBe('true');
    expect(document.getElementById('weekly-goal-done')?.hidden).toBe(false);
    expect(rows().map((row) => row.querySelector('.wgoal-row__progress')?.textContent)).toEqual([
      '3/3',
      '1/1',
      '3/3',
    ]);
    const btn = claimButton();
    expect(btn.disabled).toBe(true);
    expect(btn.dataset.state).toBe('claimed');
    expect(btn.textContent).toContain('CLAIMED');
    expect(btn.textContent).toContain('已领取');
    expect(btn.textContent).not.toContain('CLAIM 30 SPARKS');
    btn.click();
    expect(onWeeklyClaim).not.toHaveBeenCalled();
  });

  it('keeps the stored week with a disabled claim when the device clock moved back', () => {
    seed(W2, { runs: 3, boss: 1, qdays: 3 }, null);
    const view = peekWeeklyGoal(W1);
    expect(view.clockBack).toBe(true);
    const { onWeeklyClaim } = mount(view);
    const el = card();
    expect(el.dataset.week).toBe(W2);
    expect(el.dataset.clockBack).toBe('true');
    expect(el.dataset.state).toBe('done');
    expect(claimButton().disabled).toBe(true);
    expect(claimButton().textContent).toContain('CLAIM 30 SPARKS');
    expect(el.textContent).not.toMatch(/countdown|ends in|expire|expiry|lost|loss|reset|倒计时|过期|失效|重置/i);
    claimButton().click();
    expect(onWeeklyClaim).not.toHaveBeenCalled();
  });

  it('announces a paid claim and an already-claimed state in the live status', () => {
    seed(W1, { runs: 3, boss: 1, qdays: 3 }, null);
    const { ui } = mount();
    const outcome = claimWeeklyGoal(W1);
    expect(outcome.ok).toBe(true);
    ui.announceWeeklyGoal(outcome);
    const status = document.getElementById('daily-status')!;
    expect(status.textContent).toBe('Weekly goals: +30 SPARKS claimed');
    expect(status.textContent).not.toContain('已领取');
    const again = claimWeeklyGoal(W1);
    ui.announceWeeklyGoal(again);
    expect(status.textContent).toBe('Weekly goals already claimed');
    expect(status.textContent).not.toContain('已领取');
    setLang('zh');
    try {
      ui.announceWeeklyGoal(outcome);
      expect(status.textContent).toBe('每周目标：已领取 +30 火花');
      ui.announceWeeklyGoal(again);
      expect(status.textContent).toBe('每周目标已领取');
      expect(status.textContent).not.toContain('Weekly goals');
    } finally {
      setLang('en');
    }
  });
});

describe('Weekly goal layout and Calm / Reduce Motion contracts', () => {
  it('uses the exact 343 px measures, 1024 px measures, palette and no red', () => {
    const cardRule = ruleBlock('.wgoal-card');
    expect(cardRule).toMatch(/width:\s*311px;/);
    expect(cardRule).toMatch(/padding:\s*12px;/);
    expect(cardRule).toMatch(/border-radius:\s*16px;/);
    expect(cardRule).toMatch(/background:\s*#0B0F1A;/);
    expect(cardRule).toMatch(/color:\s*#F5F7FF;/);

    const rowRule = ruleBlock('.wgoal-row');
    expect(rowRule).toMatch(/height:\s*44px;/);
    expect(rowRule).toMatch(/font-size:\s*14px;/);
    expect(rowRule).toMatch(/display:\s*flex;/);
    expect(ruleBlock('.wgoal-row__label')).toMatch(/font-size:\s*14px;/);
    expect(ruleBlock('.wgoal-row__progress')).toMatch(/font-size:\s*14px;/);

    const claimRule = ruleBlock('.wgoal-claim');
    expect(claimRule).toMatch(/width:\s*280px;/);
    expect(claimRule).toMatch(/height:\s*56px;/);
    expect(RULES).toContain('#2EE6D6');

    // 1024 px wide layout: card max 956, three equal chips in one line, claim 160 x 48 on the right.
    expect(RULES).toMatch(/@media\s*\(min-width:\s*641px\)[\s\S]*?\.wgoal-card\s*\{[^}]*max-width:\s*956px/);
    expect(RULES).toMatch(/@media\s*\(min-width:\s*900px\)[\s\S]*?\.wgoal-card\s*\{[^}]*display:\s*grid;[^}]*grid-template-columns:\s*auto minmax\(0, 1fr\) 160px/);
    expect(RULES).toMatch(/@media\s*\(min-width:\s*900px\)[\s\S]*?\.wgoal-goals\s*\{[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/);
    expect(RULES).toMatch(/@media\s*\(min-width:\s*900px\)[\s\S]*?\.wgoal-claim\s*\{[^}]*width:\s*160px;[^}]*height:\s*48px;/);

    // No red color values anywhere in the weekly goal rules.
    expect(RULES).not.toMatch(/\bred\b|#ff0000|#f00\b|rgb\(\s*255,\s*0,\s*0\s*\)/i);
  });

  it('has no motion, no progress sweep, and static Calm / Reduce Motion rules', () => {
    expect(WGOAL_CSS).not.toContain('@keyframes');
    expect(RULES).not.toMatch(/infinite|pulse|blink|shake|sweep|translate|scale\(/i);
    const stripped = RULES
      .replace(/animation:\s*none(?:\s*!important)?\s*;?/g, '')
      .replace(/transition:\s*none(?:\s*!important)?\s*;?/g, '');
    expect(stripped).not.toMatch(/\banimation\s*:/);
    expect(stripped).not.toMatch(/\btransition\s*:/);
    expect(RULES).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.wgoal-card[\s\S]*?animation:\s*none\s*!important/);
    expect(RULES).toContain("#app[data-reduce-motion='true'] .wgoal-card");
    expect(RULES).toContain("#app[data-calm='true'] .wgoal-card");
    expect(ruleBlock('.wgoal-claim:active')).toMatch(/transform:\s*none/);
    expect(RULES).not.toContain('.btn--primary');
  });
});
