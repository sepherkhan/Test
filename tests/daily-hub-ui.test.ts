import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { DAILY_HUB_CLAIM_IDS, emptyDailyHub, freeBoxCrateFor, type DailyHubClaimId } from '../src/game/daily';
import { getCrate } from '../src/game/crates';
import { loginTrackView, readLoginTrack } from '../src/game/loginTrack';
import { SaveStore } from '../src/game/save';
import { DailyUI } from '../src/ui/daily';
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
  const onLoginClaim = vi.fn();
  const onGo = vi.fn();
  const onBack = vi.fn();
  const ui = new DailyUI({ onClaim, onLoginClaim, onGo, onBack });
  active = ui;
  ui.render(save.current.dailyHub, DAY1, undefined, undefined, loginTrackView(readLoginTrack(), DAY1));
  return { ui, save, onClaim, onLoginClaim, onGo, onBack };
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
    const loginMarker = CSS.indexOf('7-DAY LOGIN TRACK (Pass E retention)');
    const block = CSS.slice(CSS.lastIndexOf('/*', marker), loginMarker);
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
  it('draws six flat SVG icons and one static flag in code', () => {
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
    expect(rows().map((el) => el.dataset.row)).toEqual(['login_track', 'free_box', 'challenge']);
    for (const el of rows().filter((item) => item.dataset.row !== 'login_track')) {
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
    expect(row('free_box').textContent).toContain('免费箱');
    // Login track first card: 7-day title, week total and day 1 active.
    expect(rows()[0].textContent).toContain('7-DAY LOGIN');
    expect(rows()[0].textContent).toContain('THIS WEEK: 600 SPARKS');
    expect(rows()[0].querySelector('.login-tile[data-login-day="1"]')?.getAttribute('data-state')).toBe('today');
    // Challenge row starts with GO.
    expect(button('challenge').textContent).toContain('GO');
    expect(button('challenge').textContent).toContain('开始');
    expect(button('challenge').dataset.dailyAction).toBe('go');
    expect(button('challenge').getAttribute('aria-label')).toContain('每日挑战');
    // Only the three real daily quests render; legacy quest rows are gone.
    expect(document.querySelectorAll('#daily-quests .dq-row')).toHaveLength(3);
    for (const id of ['quest_level', 'quest_crate', 'quest_quick', 'quest_bonus']) {
      expect(document.querySelector(`#daily-list .daily-row--${id}`)).toBeNull();
    }
    expect(document.getElementById('daily-status')?.textContent).toBe('');
    ui.clearStatus();
  });

  it('routes claims, login track claim and GO through the handlers, ignoring disabled buttons', () => {
    const save = new SaveStore();
    const { onClaim, onLoginClaim, onGo } = mount(save);
    button('free_box').click();
    expect(onClaim).toHaveBeenCalledWith('free_box');
    document.querySelector<HTMLButtonElement>('.login-tile[data-login-day="1"]')!.click();
    document.getElementById('btn-login-track-claim')?.click();
    expect(onLoginClaim).toHaveBeenCalledTimes(2);
    document.querySelector<HTMLButtonElement>('.login-tile[data-login-day="2"]')!.click();
    expect(onLoginClaim).toHaveBeenCalledTimes(2);
    button('challenge').click();
    expect(onGo).toHaveBeenCalledTimes(1);
    expect(document.querySelector('#daily-quest-level button')).toBeNull();
    expect(onClaim).toHaveBeenCalledTimes(1); // locked quest: no button, no handler call
  });

  it('switches buttons to Claimed and announces the payout after a claim', () => {
    const save = new SaveStore();
    const { ui } = mount(save);
    save.dailyMark('level', DAY1);
    const out = save.dailyClaim('challenge', DAY1, 1, 1000);
    ui.render(save.current.dailyHub, DAY1, undefined, undefined, loginTrackView(readLoginTrack(), DAY1));
    ui.announce(out);
    expect(button('challenge').disabled).toBe(true);
    expect(button('challenge').textContent).toContain('Claimed');
    expect(button('challenge').textContent).toContain('已领取');
    expect(row('challenge').textContent).toContain('Cleared today');
    expect(document.getElementById('daily-status')?.textContent).toContain('+100 SPARKS');
    expect(document.getElementById('daily-status')?.textContent).toContain('已领取');
    // Free box claimed: flag disappears and the result stays visible after a reload render.
    const fb = save.dailyClaim('free_box', DAY1, 4, 1001);
    ui.render(save.current.dailyHub, DAY1, undefined, undefined, loginTrackView(readLoginTrack(), DAY1));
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
    for (const id of ['free_box', 'challenge'] as DailyHubClaimId[]) {
      const out = save.dailyClaim(id, DAY1, 9, 1000);
      expect(out.ok).toBe(true);
    }
    expect(save.claimLoginTrack(DAY1, 1000).ok).toBe(true);
    ui.render(save.current.dailyHub, DAY1, undefined, undefined, loginTrackView(readLoginTrack(), DAY1));
    for (const el of rows().filter((item) => item.dataset.row !== 'login_track')) {
      expect((el.querySelector('button') as HTMLButtonElement).disabled).toBe(true);
    }
    expect(document.getElementById('btn-login-track-claim')?.hasAttribute('disabled')).toBe(true);
    expect(document.querySelectorAll('#daily-list .daily-flag')).toHaveLength(0);

    // Same stored hub, new UTC+8 day: the free box/challenge list is fresh again.
    const nextTrack = loginTrackView(readLoginTrack(), DAY2);
    expect(nextTrack).toMatchObject({ status: 'ready', day: 2 });
    ui.render(save.current.dailyHub, DAY2, undefined, undefined, nextTrack);
    expect(button('free_box').disabled).toBe(false);
    expect(document.querySelectorAll('#daily-list .daily-flag')).toHaveLength(1);
    expect(document.querySelector('.login-tile[data-login-day="2"]')?.getAttribute('data-state')).toBe('today');
    expect(button('challenge').dataset.dailyAction).toBe('go');
    expect(button('challenge').disabled).toBe(false);
    expect(document.querySelectorAll('#daily-quests .dq-row')).toHaveLength(3);
    for (const id of ['quest_level', 'quest_crate', 'quest_quick', 'quest_bonus']) {
      expect(document.querySelector(`#daily-list .daily-row--${id}`)).toBeNull();
    }
    // And the next login track claim on the new day pays once (day 2 = 60).
    const before = save.current.sparks;
    const paid = save.claimLoginTrack(DAY2, 2000);
    expect(paid.ok).toBe(true);
    expect(paid.reward).toBe(60);
    expect(save.current.sparks).toBe(before + 60);
    ui.render(save.current.dailyHub, DAY2, undefined, undefined, loginTrackView(readLoginTrack(), DAY2));
    expect(document.getElementById('btn-login-track-claim')?.hasAttribute('disabled')).toBe(true);
  });

  it('back and close call the back handler; empty hub renders the same as a fresh save', () => {
    const save = new SaveStore();
    const { onBack, ui } = mount(save);
    document.getElementById('btn-daily-back')?.click();
    document.getElementById('btn-daily-close')?.click();
    expect(onBack).toHaveBeenCalledTimes(2);
    // Empty hub (migration shape) needs no special case.
    const view = ui.render(emptyDailyHub(), DAY1, undefined, undefined, loginTrackView(readLoginTrack(), DAY1));
    expect(view.freeBox.claimed).toBe(false);
    expect(view.bonus.unlocked).toBe(false);
    expect(document.getElementById('login-track-card')).not.toBeNull();
  });
});
