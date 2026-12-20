import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { DAILY_HUB_CLAIM_IDS, emptyDailyHub, freeBoxCrateFor, type DailyHubClaimId } from '../src/game/daily';
import { getCrate } from '../src/game/crates';
import { SaveStore } from '../src/game/save';
import { DailyUI } from '../src/ui/daily';
import { setLang } from '../src/i18n';
import { dailyFlagSvg, dailyIconSvg } from '../src/ui/dailyArt';

const HTML = readFileSync(path.resolve('index.html'), 'utf8');
const CSS = readFileSync(path.resolve('src/style.css'), 'utf8');
const DAY1 = '2026-12-15';
const DAY2 = '2026-12-16';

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
});

function mount(save: SaveStore) {
  const onClaim = vi.fn();
  const onGo = vi.fn();
  const onBack = vi.fn();
  const ui = new DailyUI({ onClaim, onGo, onBack });
  active = ui;
  ui.render(save.current.dailyHub, DAY1);
  return { ui, save, onClaim, onGo, onBack };
}

function rows(): HTMLLIElement[] {
  return Array.from(document.querySelectorAll<HTMLLIElement>('#daily-list .daily-row'));
}

function row(id: DailyHubClaimId): HTMLLIElement {
  const found = rows().find((el) => el.dataset.row === id);
  if (!found) throw new Error(`missing row ${id}`);
  return found;
}

function button(id: DailyHubClaimId): HTMLButtonElement {
  const el = row(id).querySelector<HTMLButtonElement>('button.daily-btn');
  if (!el) throw new Error(`missing button ${id}`);
  return el;
}

describe('Daily Hub markup and styles', () => {
  it('adds a DAILY button to the home menu and one calm screen, never a launch popup', () => {
    const menu = HTML.slice(HTML.indexOf('id="screen-menu"'), HTML.indexOf('id="screen-duel"'));
    const bottomStart = menu.indexOf('class="menu-bottom"');
    expect(bottomStart).toBeGreaterThan(0);
    const bottom = menu.slice(bottomStart);
    expect(bottom).toContain('id="btn-daily"');
    expect(bottom).toContain('menu-shop--daily');
    expect(bottom.indexOf('id="btn-daily"')).toBeLessThan(bottom.indexOf('id="btn-levels"'));
    expect(menu).toContain('DAILY');

    expect(HTML).toContain('id="screen-daily"');
    expect(HTML).toContain('id="daily-list"');
    expect(HTML).toContain('id="daily-scroll"');
    expect(HTML).toContain('class="screen screen--overlay screen--daily"');
    // The screen is a normal hidden section until opened from home.
    expect(HTML).not.toMatch(/id="screen-daily"[^>]*class="[^"]*show/);
    // Plain-text date only: "Today", no clock and no countdown.
    const daily = HTML.slice(HTML.indexOf('id="screen-daily"'), HTML.indexOf('id="screen-shop"'));
    expect(daily).toContain('id="daily-today"');
    expect(daily).toContain('Today');
    expect(daily).toContain('今天');
    expect(daily).not.toMatch(/countdown|timer|tick|clock/i);
    expect(daily).not.toMatch(/setInterval/);
    // Quiet bilingual foot line.
    expect(daily).toContain('New items tomorrow. No rush.');
    expect(daily).toContain('明天更新，不用着急。');
    // Screen reader live region for claim results.
    expect(daily).toContain('id="daily-status"');
    expect(daily).toContain('role="status"');
    expect(daily).toContain('aria-live="polite"');
    expect(daily).toContain('lang="zh-CN"');
  });

  it('keeps the calm CSS rules: static rows, one small flag, no keyframes, Reduce Motion safe', () => {
    const marker = CSS.indexOf('DAILY HUB (feature/daily-hub)');
    const block = CSS.slice(CSS.lastIndexOf('/*', marker));
    const rules = block.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(block.length).toBeGreaterThan(1000);
    expect(block).toContain('.screen--daily.show .card');
    expect(block).toContain('animation: none;');
    expect(block).toContain('.daily-flag');
    expect(block).toContain('overflow-wrap: anywhere');
    expect(block).toContain('overflow-y: auto');
    expect(block).toContain('@media (prefers-reduced-motion: reduce)');
    expect(block).toContain("#app[data-reduce-motion='true'] .screen--daily");
    expect(block).toContain('grid-template-columns: repeat(6, minmax(0, 1fr))');
    expect(block).toContain('grid-template-columns: repeat(3, minmax(0, 1fr))');
    // No keyframes and no non-none animation/transition inside the Daily Hub block.
    expect(block).not.toContain('@keyframes');
    const stripped = rules
      .replace(/animation:\s*none(?:\s*!important)?\s*;?/g, '')
      .replace(/transition:\s*none(?:\s*!important)?\s*;?/g, '');
    expect(stripped).not.toMatch(/\banimation\s*:/);
    expect(stripped).not.toMatch(/\btransition\s*:/);
    // No pulsing, blinking, ticking or red-dot styling in the rules (comments excluded).
    expect(rules).not.toMatch(/infinite|pulse|blink|shake|glow-dot|red-dot/i);
    // Every button is statically styled (the moving primary sheen is never used here).
    expect(rules).not.toContain('.btn--primary');
  });
});

describe('Daily Hub drawing', () => {
  it('draws seven flat SVG icons and one static flag in code', () => {
    const seen = new Set<string>();
    for (const id of DAILY_HUB_CLAIM_IDS) {
      const svg = dailyIconSvg(id);
      expect(svg.startsWith('<svg ')).toBe(true);
      expect(svg).toContain('viewBox="0 0 24 24"');
      expect(svg).toContain('aria-hidden="true"');
      expect(svg).not.toMatch(/<img|href=|url\(|animate|@keyframes/i);
      seen.add(svg);
    }
    expect(seen.size).toBe(DAILY_HUB_CLAIM_IDS.length);
    const flag = dailyFlagSvg();
    expect(flag).toContain('class="daily-flag"');
    expect(flag).toContain('aria-hidden="true"');
    expect(flag).not.toMatch(/animate|<img/);
  });
});

describe('Daily Hub screen', () => {
  it('shows three hub rows plus the three daily quests, with no legacy quest rows', () => {
    const save = new SaveStore();
    const { ui } = mount(save);
    expect(rows()).toHaveLength(3);
    expect(rows().map((el) => el.dataset.row)).toEqual(['free_box', 'sparks', 'challenge']);
    for (const el of rows()) {
      const buttons = el.querySelectorAll('button');
      expect(buttons).toHaveLength(1);
      const btn = buttons[0] as HTMLButtonElement;
      expect(btn.type).toBe('button');
      expect(btn.getAttribute('aria-label')).toBeTruthy();
      expect(el.querySelector('.daily-row__icon svg')).not.toBeNull();
      expect(el.querySelector('.daily-row__en')?.textContent).toBeTruthy();
      expect(el.querySelector('.daily-row__zh')?.getAttribute('lang')).toBe('zh-CN');
      expect(el.querySelector('.daily-row__rule-zh')?.getAttribute('lang')).toBe('zh-CN');
    }
    // The small static flag marks only the unclaimed free box.
    const flags = document.querySelectorAll('#daily-list .daily-flag');
    expect(flags).toHaveLength(1);
    expect(flags[0].closest('.daily-row')?.getAttribute('data-row')).toBe('free_box');
    // Free box row: CLAIM, free crate name, no cost.
    expect(button('free_box').textContent).toContain('Claim');
    expect(button('free_box').textContent).toContain('领取');
    expect(button('free_box').disabled).toBe(false);
    expect(row('free_box').textContent).toContain(getCrate(freeBoxCrateFor(DAY1)).name);
    expect(row('free_box').textContent).toContain('免费宝箱');
    // SPARKS row: streak 0 and day 1 pays +10.
    expect(row('sparks').textContent).toContain('Streak 0');
    expect(row('sparks').textContent).toContain('+10 SPARKS');
    expect(row('sparks').textContent).toContain('连续 0 天');
    // Challenge row starts with GO.
    expect(button('challenge').textContent).toContain('GO');
    expect(button('challenge').textContent).toContain('开始');
    expect(button('challenge').dataset.dailyAction).toBe('go');
    expect(button('challenge').getAttribute('aria-label')).toBe('Go to Daily Challenge');
    expect(button('challenge').getAttribute('aria-label')).not.toContain('每日挑战');
    // Only the three real daily quests render; legacy quest rows are gone.
    expect(document.querySelectorAll('#daily-quests .dq-row')).toHaveLength(3);
    for (const id of ['quest_level', 'quest_crate', 'quest_quick', 'quest_bonus']) {
      expect(document.querySelector(`#daily-list .daily-row--${id}`)).toBeNull();
    }
    expect(document.getElementById('daily-status')?.textContent).toBe('');
    ui.clearStatus();
  });

  it('routes claims and GO through the handlers, ignoring disabled buttons', () => {
    const save = new SaveStore();
    const { onClaim, onGo } = mount(save);
    button('free_box').click();
    expect(onClaim).toHaveBeenCalledWith('free_box');
    button('sparks').click();
    expect(onClaim).toHaveBeenCalledWith('sparks');
    button('sparks').click();
    expect(onClaim).toHaveBeenCalledTimes(3); // a second tap still routes; the save store dedupes the payout
    button('challenge').click();
    expect(onGo).toHaveBeenCalledTimes(1);
    expect(document.querySelector('#daily-quest-level button')).toBeNull();
    expect(onClaim).toHaveBeenCalledTimes(3); // locked quest: no button, no handler call
  });

  it('labels and announces in Chinese only when the active language is Chinese', () => {
    setLang('zh');
    try {
      const save = new SaveStore();
      const { ui } = mount(save);
      expect(button('challenge').getAttribute('aria-label')).toBe('开始每日挑战');
      expect(button('challenge').getAttribute('aria-label')).not.toContain('Go to');
      const out = save.dailyClaim('sparks', DAY1, 1, 1000);
      ui.render(save.current.dailyHub, DAY1);
      ui.announce(out);
      const status = document.getElementById('daily-status')?.textContent ?? '';
      expect(status).toContain('已领取');
      expect(status).not.toContain('SPARKS claimed');
    } finally {
      setLang('en');
    }
  });

  it('switches buttons to Claimed and announces the payout after a claim', () => {
    const save = new SaveStore();
    const { ui } = mount(save);
    const out = save.dailyClaim('sparks', DAY1, 1, 1000);
    ui.render(save.current.dailyHub, DAY1);
    ui.announce(out);
    expect(button('sparks').disabled).toBe(true);
    expect(button('sparks').textContent).toContain('Claimed');
    expect(button('sparks').textContent).toContain('已领取');
    expect(row('sparks').textContent).toContain('Streak 1 day');
    expect(row('sparks').textContent).toContain('+10 SPARKS');
    expect(document.getElementById('daily-status')?.textContent).toContain('+10 SPARKS');
    expect(document.getElementById('daily-status')?.textContent).not.toContain('已领取');
    // Free box claimed: flag disappears and the result stays visible after a reload render.
    const fb = save.dailyClaim('free_box', DAY1, 4, 1001);
    ui.render(save.current.dailyHub, DAY1);
    ui.announce(fb);
    expect(document.querySelectorAll('#daily-list .daily-flag')).toHaveLength(0);
    expect(button('free_box').disabled).toBe(true);
    expect(button('free_box').textContent).toContain('Claimed');
    expect(row('free_box').textContent).toMatch(/Claimed:|Duplicate/);
    // No legacy quest rows appear after the free box claim.
    expect(document.querySelectorAll('#daily-quests .dq-row')).toHaveLength(3);
    expect(document.querySelector('#daily-list .daily-row--quest_crate')).toBeNull();
    expect(document.querySelector('#daily-list .daily-row--quest_bonus')).toBeNull();
    // Already-claimed announcement is quiet and makes no payout claim.
    const again = save.dailyClaim('free_box', DAY1, 4, 1002);
    ui.announce(again);
    expect(document.getElementById('daily-status')?.textContent).toContain('Already claimed');
  });

  it('day change while the screen is open resets rows before the next claim', () => {
    const save = new SaveStore();
    const { ui } = mount(save);
    save.dailyMark('level', DAY1);
    save.dailyMark('quick', DAY1);
    for (const id of ['free_box', 'sparks', 'challenge'] as DailyHubClaimId[]) {
      const out = save.dailyClaim(id, DAY1, 9, 1000);
      expect(out.ok).toBe(true);
    }
    ui.render(save.current.dailyHub, DAY1);
    for (const el of rows()) expect((el.querySelector('button') as HTMLButtonElement).disabled).toBe(true);
    expect(document.querySelectorAll('#daily-list .daily-flag')).toHaveLength(0);

    // Same stored hub, new UTC+8 day: the list is fresh again.
    ui.render(save.current.dailyHub, DAY2);
    expect(button('free_box').disabled).toBe(false);
    expect(document.querySelectorAll('#daily-list .daily-flag')).toHaveLength(1);
    expect(button('sparks').disabled).toBe(false);
    expect(row('sparks').textContent).toContain('Streak 1 day');
    expect(row('sparks').textContent).toContain('+20 SPARKS');
    expect(button('challenge').dataset.dailyAction).toBe('go');
    expect(button('challenge').disabled).toBe(false);
    expect(document.querySelectorAll('#daily-quests .dq-row')).toHaveLength(3);
    for (const id of ['quest_level', 'quest_crate', 'quest_quick', 'quest_bonus']) {
      expect(document.querySelector(`#daily-list .daily-row--${id}`)).toBeNull();
    }
    // And the next claim on the new day pays once.
    const before = save.current.sparks;
    const paid = save.dailyClaim('sparks', DAY2, 1, 2000);
    expect(paid.ok).toBe(true);
    expect(paid.sparks).toBe(20);
    expect(save.current.sparks).toBe(before + 20);
    ui.render(save.current.dailyHub, DAY2);
    expect(button('sparks').disabled).toBe(true);
  });

  it('shows the day 8 bonus copy, wraps to day 8 after day 14 and keeps claimed copy', () => {
    const save = new SaveStore();
    save.mergeWrite({
      dailyHub: {
        ...save.current.dailyHub,
        streak: 7,
        lastStreakDate: DAY1,
        date: DAY1,
      },
    });
    const { ui } = mount(save);
    ui.render(save.current.dailyHub, DAY2);
    expect(row('sparks').dataset.streakDay).toBe('8');
    expect(row('sparks').textContent).toContain('Streak 7 days');
    expect(row('sparks').textContent).toContain('+20 SPARKS');
    expect(button('sparks').textContent).toContain('Claim 20 SPARKS');
    expect(button('sparks').textContent).toContain('领取 20 火花');
    const out = save.dailyClaim('sparks', DAY2, 1, 2000);
    expect(out).toMatchObject({ ok: true, sparks: 20, streak: 8 });
    ui.render(save.current.dailyHub, DAY2);
    expect(button('sparks').disabled).toBe(true);
    expect(button('sparks').textContent).toContain('Claimed');
    expect(button('sparks').textContent).toContain('已领取');
    expect(row('sparks').textContent).toContain("Today's reward is claimed.");
    expect(row('sparks').textContent).toContain('今日奖励已领取。');

    window.localStorage.clear();
    const wrapSave = new SaveStore();
    wrapSave.mergeWrite({
      dailyHub: {
        ...emptyDailyHub(),
        streak: 14,
        lastStreakDate: DAY1,
        date: DAY1,
        claims: [],
      },
    });
    ui.render(wrapSave.current.dailyHub, DAY2);
    expect(row('sparks').dataset.streakDay).toBe('8');
    expect(row('sparks').textContent).toContain('Streak 14 days');
    const wrapped = wrapSave.dailyClaim('sparks', DAY2, 1, 3000);
    expect(wrapped).toMatchObject({ ok: true, sparks: 20, streak: 8 });
  });

  it('back and close call the back handler; empty hub renders the same as a fresh save', () => {
    const save = new SaveStore();
    const { onBack, ui } = mount(save);
    document.getElementById('btn-daily-back')?.click();
    document.getElementById('btn-daily-close')?.click();
    expect(onBack).toHaveBeenCalledTimes(2);
    // Empty hub (migration shape) needs no special case.
    const view = ui.render(emptyDailyHub(), DAY1);
    expect(view.freeBox.claimed).toBe(false);
    expect(view.sparks.amount).toBe(10);
    expect(view.bonus.unlocked).toBe(false);
  });
});
