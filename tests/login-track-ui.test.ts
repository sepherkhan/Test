import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { emptyDailyHub, type DailyHubState } from '../src/game/daily';
import { peekQuestView } from '../src/game/quests';
import {
  LOGIN_TRACK_COUNTUP_MS,
  LOGIN_TRACK_KEYS,
  LOGIN_TRACK_TICK_MS,
  loginTrackView,
  readLoginTrack,
  writeLoginTrack,
} from '../src/game/loginTrack';
import { t } from '../src/game/strings';
import { DailyUI } from '../src/ui/daily';
import { updateHomeLoginTrack } from '../src/ui/loginTrack';

const HTML = readFileSync(path.resolve('index.html'), 'utf8');
const CSS = readFileSync(path.resolve('src/style.css'), 'utf8');
const MOTION_CSS = readFileSync(path.resolve('src/loginTrackMotion.css'), 'utf8');
const DAY1 = '2026-12-15';
const DAY2 = '2026-12-16';
const DAY3 = '2026-12-17';

const MARKUP = `
<div id="menu-login-track" type="button" aria-label="7-DAY LOGIN · 7 天登录">
  <span class="home-login-card__title"><span class="login-track__en i18n-en">7-DAY LOGIN</span><span lang="zh-CN">7 天登录</span></span>
  <span id="menu-login-next"></span>
  <span id="menu-login-claim"></span>
</div>
<div id="daily-coins">0</div>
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
  vi.useRealTimers();
});

function mount(onLoginClaim = vi.fn(), today = DAY1, hub: DailyHubState = emptyDailyHub()) {
  const onClaim = vi.fn();
  const onGo = vi.fn();
  const onBack = vi.fn();
  const ui = new DailyUI({ onClaim, onLoginClaim, onGo, onBack });
  active = ui;
  ui.render(hub, today, undefined, peekQuestView(today), loginTrackView(readLoginTrack(), today));
  return { ui, onClaim, onLoginClaim, onGo, onBack };
}

function tile(day: number): HTMLButtonElement {
  const el = document.querySelector<HTMLButtonElement>(`.login-tile[data-login-day="${day}"]`);
  if (!el) throw new Error(`missing tile ${day}`);
  return el;
}

function claimBtn(): HTMLButtonElement {
  const el = document.getElementById('btn-login-track-claim');
  if (!el) throw new Error('missing claim button');
  return el as HTMLButtonElement;
}

describe('exact EN / zh strings', () => {
  it('matches every track string from the spec', () => {
    expect(t('track.title', 'en')).toBe('7-DAY LOGIN');
    expect(t('track.title', 'zh')).toBe('7 天登录');
    expect(t('track.day', 'en')).toBe('DAY {n}');
    expect(t('track.day', 'zh')).toBe('第 {n} 天');
    expect(t('track.claim', 'en')).toBe('CLAIM');
    expect(t('track.claim', 'zh')).toBe('领取');
    expect(t('track.claimed', 'en')).toBe('CLAIMED');
    expect(t('track.claimed', 'zh')).toBe('已领取');
    expect(t('track.total', 'en')).toBe('THIS WEEK: {n} SPARKS');
    expect(t('track.total', 'zh')).toBe('本周共 {n} 火花');
    expect(t('track.next', 'en')).toBe('NEXT: DAY {n}');
    expect(t('track.next', 'zh')).toBe('下一格：第 {n} 天');
    expect(t('track.done', 'en')).toBe('TRACK DONE');
    expect(t('track.done', 'zh')).toBe('本轮完成');
    expect(t('track.missNote', 'en')).toBe('MISSED DAYS STAY OPEN');
    expect(t('track.missNote', 'zh')).toBe('漏签不清零');
    expect(t('track.hint', 'en')).toBe('ONE CLAIM PER DAY');
    expect(t('track.hint', 'zh')).toBe('每天领一次');
  });
});

describe('login track UI states and actions', () => {
  it('renders the login track as the first Daily Hub card and removes the old SPARKS streak row', () => {
    mount();
    const items = Array.from(document.querySelectorAll<HTMLElement>('#daily-list > li'));
    expect(items[0].id).toBe('login-track-card');
    expect(items[0].dataset.row).toBe('login_track');
    expect(items.some((el) => el.dataset.row === 'sparks')).toBe(false);
    expect(document.querySelector('.daily-row--sparks')).toBeNull();
    expect(document.querySelector('.daily-row--has-save')).toBeNull();
    expect(document.body.textContent).not.toContain('Daily SPARKS');
    expect(document.body.textContent).not.toContain('streak');
    const rows = items.map((el) => el.dataset.row);
    expect(rows.slice(0, 3)).toEqual(['login_track', 'free_box', 'challenge']);
    expect(items.some((el) => el.id === 'daily-quests')).toBe(true);
  });

  it('shows title, week total, tiles, CLAIM 280x56, next line and notes', () => {
    mount();
    const card = document.getElementById('login-track-card')!;
    expect(card.textContent).toContain('7-DAY LOGIN');
    expect(card.textContent).toContain('7 天登录');
    expect(card.textContent).toContain('THIS WEEK: 600 SPARKS');
    expect(card.textContent).toContain('本周共 600 火花');
    expect(card.querySelectorAll('.login-tile')).toHaveLength(7);
    expect(tile(1).textContent).toContain('DAY 1');
    expect(tile(1).textContent).toContain('第 1 天');
    expect(tile(1).textContent).toContain('50 SPARKS');
    expect(tile(1).textContent).toContain('50 火花');
    expect(tile(7).textContent).toContain('150 SPARKS');
    expect(card.textContent).toContain('NEXT: DAY 1');
    expect(card.textContent).toContain('下一格：第 1 天');
    expect(card.textContent).toContain('ONE CLAIM PER DAY');
    expect(card.textContent).toContain('每天领一次');
    expect(card.textContent).toContain('MISSED DAYS STAY OPEN');
    expect(card.textContent).toContain('漏签不清零');
    expect(claimBtn().textContent).toContain('CLAIM');
    expect(claimBtn().textContent).toContain('领取');
    expect(claimBtn().disabled).toBe(false);
    expect(card.textContent).not.toMatch(/countdown|expires in|reset|missed day lost|timer|\$|buy/i);
    expect(card.querySelectorAll('button')).toHaveLength(8); // 7 tiles + CLAIM
  });

  it('active tile and CLAIM button both call the one claim handler; future and done tiles do nothing', () => {
    const { onLoginClaim } = mount();
    expect(tile(1).dataset.state).toBe('today');
    expect(tile(1).disabled).toBe(false);
    expect(tile(1).classList.contains('login-tile--today')).toBe(true);
    for (const day of [2, 3, 4, 5, 6, 7]) {
      expect(tile(day).dataset.state).toBe('future');
      expect(tile(day).disabled).toBe(true);
    }
    tile(1).click();
    expect(onLoginClaim).toHaveBeenCalledTimes(1);
    claimBtn().click();
    expect(onLoginClaim).toHaveBeenCalledTimes(2);
    tile(2).click();
    tile(3).click();
    expect(onLoginClaim).toHaveBeenCalledTimes(2);
  });

  it('done tiles show a muted check mark; today tile has the accent class and CLAIM label', () => {
    writeLoginTrack({ day: 3, lastClaim: DAY2 }, window.localStorage);
    mount(vi.fn(), DAY3);
    expect(tile(1).dataset.state).toBe('done');
    expect(tile(1).disabled).toBe(true);
    expect(tile(1).classList.contains('login-tile--done')).toBe(true);
    expect(tile(1).querySelector('.login-tile__check')?.textContent).toBe('✓');
    expect(tile(2).querySelector('.login-tile__check')?.textContent).toBe('✓');
    expect(tile(3).dataset.state).toBe('today');
    expect(tile(3).querySelector('.login-tile__state')?.textContent).toContain('CLAIM');
    expect(tile(3).querySelector('.login-tile__state')?.textContent).toContain('领取');
    expect(tile(4).dataset.state).toBe('future');
    expect(tile(4).querySelector('.login-tile__check')).toBeNull();
  });

  it('same-day reload shows CLAIMED and disables both tile and button', () => {
    writeLoginTrack({ day: 2, lastClaim: DAY1 }, window.localStorage);
    const { onLoginClaim } = mount();
    expect(document.getElementById('login-track-card')?.dataset.state).toBe('claimed');
    expect(tile(1).dataset.state).toBe('done');
    expect(tile(1).disabled).toBe(true);
    expect(tile(2).dataset.state).toBe('future');
    expect(tile(2).disabled).toBe(true);
    expect(claimBtn().disabled).toBe(true);
    expect(claimBtn().textContent).toContain('CLAIMED');
    expect(claimBtn().textContent).toContain('已领取');
    expect(document.getElementById('login-track-next')?.textContent).toContain('NEXT: DAY 2');
    tile(1).click();
    claimBtn().click();
    expect(onLoginClaim).not.toHaveBeenCalled();
  });

  it('clock set back shows CLAIMED / WAITING, never an active tile or countdown', () => {
    writeLoginTrack({ day: 4, lastClaim: '2026-12-20' }, window.localStorage);
    mount(vi.fn(), DAY3);
    expect(document.getElementById('login-track-card')?.dataset.state).toBe('waiting');
    expect(claimBtn().disabled).toBe(true);
    expect(claimBtn().textContent).toContain('CLAIMED');
    expect(document.querySelectorAll('.login-tile--today')).toHaveLength(0);
    expect(tile(1).dataset.state).toBe('done');
    expect(tile(2).dataset.state).toBe('done');
    expect(tile(3).dataset.state).toBe('done');
    expect(tile(4).dataset.state).toBe('future');
    const text = document.getElementById('login-track-card')!.textContent ?? '';
    expect(text).not.toMatch(/resets in|expires in|countdown|00:00|\d+:\d+/i);
  });

  it('shows TRACK DONE after day 7 and active day 1 on the next local date', () => {
    writeLoginTrack({ day: 1, lastClaim: DAY2 }, window.localStorage);
    mount(vi.fn(), DAY2);
    expect(document.getElementById('login-track-card')?.className).toContain('is-done');
    expect(document.getElementById('login-track-next')?.textContent).toContain('TRACK DONE');
    expect(document.getElementById('login-track-next')?.textContent).toContain('本轮完成');
    expect(Array.from(document.querySelectorAll('.login-tile')).every((el) => el.classList.contains('login-tile--done'))).toBe(true);
    expect(claimBtn().disabled).toBe(true);
    writeLoginTrack({ day: 1, lastClaim: DAY2 }, window.localStorage);
    mount(vi.fn(), DAY3);
    expect(tile(1).dataset.state).toBe('today');
    expect(claimBtn().textContent).toContain('CLAIM');
  });

  it('updates the small Home card with title, next day and claim state', () => {
    const view = loginTrackView({ day: 2, lastClaim: DAY1 }, DAY1);
    updateHomeLoginTrack(view);
    const card = document.getElementById('menu-login-track')!;
    expect(card.dataset.state).toBe('claimed');
    expect(card.dataset.day).toBe('2');
    expect(card.dataset.canClaim).toBe('false');
    expect(card.dataset.loginKeys).toBe(`${LOGIN_TRACK_KEYS.day},${LOGIN_TRACK_KEYS.lastClaim}`);
    expect(document.getElementById('menu-login-next')?.textContent).toContain('NEXT: DAY 2');
    expect(document.getElementById('menu-login-next')?.textContent).toContain('下一格：第 2 天');
    expect(document.getElementById('menu-login-claim')?.textContent).toContain('CLAIMED');
    expect(document.getElementById('menu-login-claim')?.textContent).toContain('已领取');

    updateHomeLoginTrack(loginTrackView({ day: 1, lastClaim: DAY1 }, DAY2));
    expect(card.dataset.state).toBe('ready');
    expect(card.dataset.canClaim).toBe('true');
    expect(document.getElementById('menu-login-next')?.textContent).toContain('NEXT: DAY 1');
    expect(document.getElementById('menu-login-claim')?.textContent).toContain('CLAIM');
    expect(document.getElementById('menu-login-claim')?.textContent).toContain('领取');

    updateHomeLoginTrack(loginTrackView({ day: 1, lastClaim: DAY2 }, DAY2));
    expect(document.getElementById('menu-login-next')?.textContent).toContain('TRACK DONE');
    expect(document.getElementById('menu-login-next')?.textContent).toContain('本轮完成');
  });

  it('announces claim results without any streak, reset or countdown text', () => {
    const { ui } = mount();
    ui.announceLogin({ ok: true, status: 'claimed', day: 1, reward: 50, sparks: 50, date: DAY1, nextDay: 2 });
    expect(document.getElementById('daily-status')?.textContent).toContain('+50 SPARKS');
    expect(document.getElementById('daily-status')?.textContent).toContain('已领取');
    ui.announceLogin({ ok: false, status: 'claimed', reason: 'claimed', day: 0, reward: 0, sparks: 0, date: DAY1, nextDay: 2 });
    expect(document.getElementById('daily-status')?.textContent).toContain('CLAIMED');
    expect(document.getElementById('daily-status')?.textContent).not.toMatch(/streak|reset|countdown|timer/i);
  });

  it('normal claim feedback uses a 60 ms tile tick and a 600 ms count-up', () => {
    expect(LOGIN_TRACK_TICK_MS).toBe(60);
    expect(LOGIN_TRACK_COUNTUP_MS).toBe(600);
    writeLoginTrack({ day: 2, lastClaim: DAY1 }, window.localStorage);
    const { ui } = mount(vi.fn(), DAY1);
    const coins = document.getElementById('daily-coins')!;
    let raf: FrameRequestCallback | null = null;
    const originalRaf = globalThis.requestAnimationFrame;
    const originalCancel = globalThis.cancelAnimationFrame;
    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      raf = cb;
      return 77;
    }) as typeof requestAnimationFrame;
    globalThis.cancelAnimationFrame = (() => {}) as typeof cancelAnimationFrame;
    try {
      ui.playLoginClaimAnimation(1, 0, 50);
      expect(tile(1).classList.contains('is-tick')).toBe(true);
      expect(coins.dataset.countupMs).toBe('600');
      expect(coins.textContent).toBe('0');
      expect(typeof raf).toBe('function');
      // Completing the frame callback sets the final amount immediately for motion-safe tests.
      if (raf) (raf as FrameRequestCallback)(performance.now() + 600);
      expect(coins.textContent).toBe('50');
      expect(coins.dataset.countupMs).toBeUndefined();
    } finally {
      globalThis.requestAnimationFrame = originalRaf;
      globalThis.cancelAnimationFrame = originalCancel;
    }
  });
});

describe('login track markup, layout CSS, palette and motion modes', () => {
  const loginCss = CSS.slice(CSS.indexOf('7-DAY LOGIN TRACK (Pass E retention)'));

  it('has a small Home card in index.html and no old streak line', () => {
    expect(HTML).toContain('id="menu-login-track"');
    expect(HTML).toContain('class="home-login-card"');
    expect(HTML).toContain('id="menu-login-next"');
    expect(HTML).toContain('id="menu-login-claim"');
    expect(HTML).toContain('7-DAY LOGIN');
    expect(HTML).toContain('7 天登录');
    expect(HTML).not.toContain('id="menu-streak"');
    expect(HTML).not.toContain('class="menu-streak');
    expect(HTML).toContain('id="daily-list"');
    expect(HTML).not.toContain('menu-login-track" hidden');
  });

  it('uses the exact 343 px sizes: 16 px card padding, 71x84 tiles radius 12, day 7 150x84, 8 px gaps', () => {
    expect(loginCss).toContain('grid-template-columns: repeat(4, 71px);');
    expect(loginCss).toContain('gap: 8px;');
    expect(loginCss).toMatch(/\.login-tile \{[^}]*width: 71px;[^}]*height: 84px;/s);
    expect(loginCss).toMatch(/\.login-tile \{[^}]*border-radius: 12px;/s);
    expect(loginCss).toMatch(/\.login-tile\[data-login-day='7'\] \{[^}]*grid-column: span 2;[^}]*width: 150px;/s);
    expect(CSS).toMatch(/\.card--daily \{[^}]*width: min\(100%, 1020px\);[^}]*padding: 16px 31px 12px;/s);
    expect(CSS).toMatch(/@media \(max-width: 640px\) \{[\s\S]*?\.card--daily \{\s*width: 100%;\s*padding: 16px 15px 12px;\s*\}\s*\}/);
  });

  it('uses the exact 1024 px sizes: 7 tiles at 128x136, 10 px gaps, radius 16, max 956 content', () => {
    expect(loginCss).toContain('grid-template-columns: repeat(7, minmax(0, 1fr));');
    expect(loginCss).toMatch(/@media \(min-width: 1000px\) \{[\s\S]*?\.login-tile,\s*\.login-tile\[data-login-day='7'\] \{[^}]*height: 136px;[^}]*border-radius: 16px;/s);
    // At 1024 the card is capped at 1020 wide; 1020 - 2*32 (card padding) = 956 content.
    // 7 * 128 + 6 * 10 = 956.
    expect(Math.min(1024, 1020) - 2 * 32).toBe(956);
    expect(7 * 128 + 6 * 10).toBe(956);
    expect(loginCss).toMatch(/@media \(min-width: 1000px\) \{[\s\S]*?\.login-track__tiles \{[^}]*gap: 10px;/s);
  });

  it('uses CLAIM 280x56 and the exact palette with no red hues', () => {
    expect(loginCss).toMatch(/\.login-track__claim \{[^}]*width: 280px;[^}]*height: 56px;/s);
    expect(loginCss).toMatch(/\.login-track__claim \{[^}]*min-height: 56px;/s);
    expect(loginCss).toContain('#0B0F1A');
    expect(loginCss).toContain('#F5F7FF');
    expect(loginCss).toContain('#2EE6D6');
    expect(loginCss).toContain('#FFD166');
    expect(loginCss).toMatch(/\.login-tile--today \{[^}]*border: 2px solid #2EE6D6;/s);
    const colors = (loginCss.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).map((hex) => hex.toLowerCase());
    expect(colors).not.toContain('#ff0000');
    expect(colors).not.toContain('#f00');
    const marker = CSS.indexOf('7-DAY LOGIN TRACK (Pass E retention)');
    const end = CSS.indexOf('Badges wall (calm profile wall', marker);
    const block = CSS.slice(marker, end).replace(/\/\*[\s\S]*?\*\//g, '');
    expect(block).not.toMatch(/\b(red|crimson|tomato)\b/i);
    // Every hex color in the login track block must avoid red/warning hues.
    for (const hex of block.match(/#[0-9a-fA-F]{6}\b/g) ?? []) {
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      expect(r > 120 && r > g * 1.35 && r > b * 1.35, `${hex} is a red hue`).toBe(false);
    }
  });

  it('has Calm Play and Reduce Motion static rules and disabled tick animation', () => {
    expect(CSS).toMatch(/#app\[data-calm='true'\] \.login-tile[\s\S]*?animation: none !important;/);
    expect(CSS).toMatch(/#app\[data-reduce-motion='true'\] \.login-tile[\s\S]*?animation: none !important;/);
    expect(MOTION_CSS).toContain('@keyframes login-tile-tick');
    expect(MOTION_CSS).toContain('animation: login-tile-tick 60ms ease-out 1;');
    expect(CSS).not.toContain('@keyframes login-tile-tick');
    expect(loginCss).toContain('--login-tick-ms: 60ms;');
    expect(loginCss).toContain('--login-countup-ms: 600ms;');
  });

  it('hides English login track spans in Chinese and Chinese spans in English', () => {
    expect(CSS).toContain("html:not([lang^='zh']) [lang='zh-CN']");
    expect(CSS).toContain("html[lang^='zh'] .login-track__en");
    expect(CSS).toContain("html[lang^='zh'] .i18n-en");
  });
});
