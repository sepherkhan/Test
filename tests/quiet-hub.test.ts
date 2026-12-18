import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { DEV_TOOLS_ENABLED } from '../src/config/flags';
import {
  QUIET_HUB_KEY,
  QUIET_HUB_READ_KEYS,
  quietHubVisibility,
  readQuietHub,
  readQuietHubDots,
  writeQuietHub,
} from '../src/game/quietHub';
import { SAVE_VERSION } from '../src/game/save';
import { t } from '../src/game/strings';
import { SettingsUI, type SettingsHandlers, type SettingsView } from '../src/ui/settings';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const SETTINGS_CSS = readFileSync(path.join(ROOT, 'src', 'settings.css'), 'utf8');
const STYLE_CSS = readFileSync(path.join(ROOT, 'src', 'style.css'), 'utf8');
const TODAY = '2026-12-17';
const TOMORROW = '2026-12-18';
const YESTERDAY = '2026-12-16';

function seedReady(): void {
  window.localStorage.setItem(QUIET_HUB_READ_KEYS.questDay, TODAY);
  window.localStorage.setItem(QUIET_HUB_READ_KEYS.questProgress, JSON.stringify({ run: 2, dodge: 0, level: 0 }));
  window.localStorage.setItem(QUIET_HUB_READ_KEYS.questClaims, '[]');
  window.localStorage.setItem(QUIET_HUB_READ_KEYS.loginDay, '2');
  window.localStorage.setItem(QUIET_HUB_READ_KEYS.loginLastClaim, YESTERDAY);
}

function readonlySnapshot(): Record<string, string | null> {
  return {
    qday: window.localStorage.getItem(QUIET_HUB_READ_KEYS.questDay),
    qprog: window.localStorage.getItem(QUIET_HUB_READ_KEYS.questProgress),
    qclaim: window.localStorage.getItem(QUIET_HUB_READ_KEYS.questClaims),
    loginDay: window.localStorage.getItem(QUIET_HUB_READ_KEYS.loginDay),
    loginLastClaim: window.localStorage.getItem(QUIET_HUB_READ_KEYS.loginLastClaim),
  };
}

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  window.localStorage.clear();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('quiet daily hub: storage and read-only rule', () => {
  it('defaults off, writes only nd.set.quietHub on toggle, and tolerates bad values', () => {
    expect(QUIET_HUB_KEY).toBe('nd.set.quietHub');
    expect(readQuietHub()).toBe(false);
    expect(window.localStorage.getItem(QUIET_HUB_KEY)).toBeNull();

    seedReady();
    const before = readonlySnapshot();
    expect(writeQuietHub(true)).toBe(true);
    expect(window.localStorage.getItem(QUIET_HUB_KEY)).toBe('true');
    expect(readQuietHub()).toBe(true);
    expect(readonlySnapshot()).toEqual(before);

    expect(writeQuietHub(false)).toBe(false);
    expect(window.localStorage.getItem(QUIET_HUB_KEY)).toBe('false');
    expect(readQuietHub()).toBe(false);
    expect(readonlySnapshot()).toEqual(before);

    window.localStorage.setItem(QUIET_HUB_KEY, 'nonsense');
    expect(readQuietHub()).toBe(false);
    window.localStorage.setItem(QUIET_HUB_KEY, '1');
    expect(readQuietHub()).toBe(true);
  });

  it('reads normal daily quest and login-track dot rules without writing', () => {
    seedReady();
    expect(readQuietHubDots(TODAY)).toEqual({ quest: true, login: true });

    // Claimed quest does not show the quest dot.
    window.localStorage.setItem(QUIET_HUB_READ_KEYS.questClaims, JSON.stringify(['run']));
    expect(readQuietHubDots(TODAY)).toEqual({ quest: false, login: true });

    // A new local day resets the quest dot; the login reward is still ready.
    expect(readQuietHubDots(TOMORROW)).toEqual({ quest: false, login: true });

    // Login claimed today: no login dot. Future claim date (clock block): no dot.
    window.localStorage.setItem(QUIET_HUB_READ_KEYS.loginLastClaim, TODAY);
    expect(readQuietHubDots(TODAY).login).toBe(false);
    window.localStorage.setItem(QUIET_HUB_READ_KEYS.loginLastClaim, TOMORROW);
    expect(readQuietHubDots(TODAY).login).toBe(false);
    window.localStorage.setItem(QUIET_HUB_READ_KEYS.loginLastClaim, '');
    expect(readQuietHubDots(TODAY).login).toBe(true);
    const beforeReads = readonlySnapshot();
    readQuietHubDots(TODAY);
    readQuietHubDots(TOMORROW);
    quietHubVisibility(true, false, TODAY);
    expect(readonlySnapshot()).toEqual(beforeReads);
  });

  it('hides both dots while quiet is on before Daily Hub opens, then follows normal rules for the launch', () => {
    seedReady();
    const before = readonlySnapshot();
    const hidden = quietHubVisibility(true, false, TODAY);
    expect(hidden).toMatchObject({ quest: false, login: false, hiddenByQuiet: true });
    expect(hidden.normal).toEqual({ quest: true, login: true });

    const revealed = quietHubVisibility(true, true, TODAY);
    expect(revealed).toMatchObject({ quest: true, login: true, hiddenByQuiet: false });

    const off = quietHubVisibility(false, false, TODAY);
    expect(off).toMatchObject({ quest: true, login: true, hiddenByQuiet: false });
    expect(readonlySnapshot()).toEqual(before);
  });

  it('edge: reward ready to claim stays ready and the dot returns after Daily Hub opens', () => {
    seedReady();
    writeQuietHub(true);
    const before = readonlySnapshot();
    expect(quietHubVisibility(readQuietHub(), false, TODAY)).toMatchObject({ quest: false, login: false, hiddenByQuiet: true });
    // Opening only reveals dots; it must not clear the ready reward state.
    const revealed = quietHubVisibility(readQuietHub(), true, TODAY);
    expect(revealed).toMatchObject({ quest: true, login: true, hiddenByQuiet: false });
    expect(readonlySnapshot()).toEqual(before);
  });

  it('edge: a new day while quiet is on keeps dots hidden until Daily Hub opens', () => {
    seedReady();
    writeQuietHub(true);
    const before = readonlySnapshot();
    const newDayHidden = quietHubVisibility(readQuietHub(), false, TOMORROW);
    expect(newDayHidden).toMatchObject({ quest: false, login: false, hiddenByQuiet: true });
    const newDayRevealed = quietHubVisibility(readQuietHub(), true, TOMORROW);
    expect(newDayRevealed).toMatchObject({ quest: false, login: true, hiddenByQuiet: false });
    expect(readonlySnapshot()).toEqual(before);
  });
});

describe('quiet daily hub: settings row, strings and styles', () => {
  it('uses the exact EN and zh label and helper within the max lengths', () => {
    expect(t('set.quietHub', 'en')).toBe('Quiet Daily Hub');
    expect(t('set.quietHub', 'zh')).toBe('每日中心免打扰');
    expect(t('set.quietHub.desc', 'en')).toBe('Rewards still count while dots are hidden.');
    expect(t('set.quietHub.desc', 'zh')).toBe('隐藏提示时，奖励仍会累计。');
    expect(t('set.quietHub', 'en').length).toBeLessThanOrEqual(18);
    expect(t('set.quietHub', 'zh').length).toBeLessThanOrEqual(7);
    expect(t('set.quietHub.desc', 'en').length).toBeLessThanOrEqual(48);
    expect(t('set.quietHub.desc', 'zh').length).toBeLessThanOrEqual(16);
  });

  it('adds a switch row in Calm play after the existing calm rows without moving them', () => {
    const doc = new DOMParser().parseFromString(HTML, 'text/html');
    const calm = doc.querySelector('#settings-calm')!;
    const rows = Array.from(calm.querySelectorAll<HTMLElement>('.set-row'));
    expect(rows.map((r) => r.id || r.querySelector('input')?.id)).toEqual([
      'set-calm-play',
      'set-calm-softer',
      'set-calm-nobg',
      'set-calm-steady',
      'set-one-thumb',
      'set-quiet-hub-row',
      'set-remind-row',
    ]);
    const row = calm.querySelector<HTMLElement>('#set-quiet-hub-row')!;
    const input = row.querySelector<HTMLInputElement>('#set-quiet-hub')!;
    expect(input.type).toBe('checkbox');
    expect(input.checked).toBe(false);
    expect(row.querySelector('label[for="set-quiet-hub"]')?.textContent).toBe('Quiet Daily Hub');
    const text = row.querySelector('.set-row__text')!;
    const label = text.querySelector('.set-row__label')!;
    const desc = text.querySelector('.set-row__desc')!;
    expect(label.nextElementSibling).toBe(desc);
    expect(desc.getAttribute('data-i18n')).toBe('set.quietHub.desc');
    expect(row.querySelector('.set-switch')).not.toBeNull();
    expect(SETTINGS_CSS).toMatch(/\.set-row--quiet-hub\s*\{[^}]*min-height:\s*48px;/);
    // Calm play, Reduce Motion note and the existing calm controls stay in order.
    expect(calm.querySelector('#set-calm-play')).not.toBeNull();
    expect(calm.querySelector('#settings-rm-note')).not.toBeNull();
  });

  it('adds two quiet static no-red dots to the Home Daily Hub card, hidden by default', () => {
    const doc = new DOMParser().parseFromString(HTML, 'text/html');
    const card = doc.querySelector('#btn-daily')!;
    const dots = Array.from(card.querySelectorAll<HTMLElement>('.daily-dot'));
    expect(dots.map((d) => d.id)).toEqual(['daily-quest-dot', 'daily-login-dot']);
    expect(dots.map((d) => d.dataset.dailyDot)).toEqual(['quest', 'login']);
    expect(dots.every((d) => d.hidden)).toBe(true);
    expect(dots.every((d) => d.getAttribute('aria-hidden') === 'true')).toBe(true);

    const start = STYLE_CSS.indexOf('QUIET DAILY HUB (feature/quiet-hub)');
    const end = STYLE_CSS.indexOf('/* Campaign in-play HUD. */', start);
    const block = STYLE_CSS.slice(start, end);
    expect(block).toContain('.daily-dot[hidden]');
    expect(block).toContain('transition: none;');
    expect(block).toContain('animation: none;');
    expect(block).toContain("data-reduce-motion='true'");
    expect(block).not.toMatch(/#(?:f00|ff0000|e11d48|ef4444|dc2626)\b/i);
    expect(block).not.toMatch(/@keyframes|animation-name|setInterval|countdown|timer/i);
  });

  it('keeps SAVE_VERSION 3 and DEV_TOOLS_ENABLED true', () => {
    expect(SAVE_VERSION).toBe(3);
    expect(DEV_TOOLS_ENABLED).toBe(true);
  });
});

describe('quiet daily hub: SettingsUI wiring', () => {
  it('toggles through onQuietHub, reflects setView and localizes in zh', () => {
    const doc = new DOMParser().parseFromString(HTML, 'text/html');
    document.body.innerHTML = doc.getElementById('screen-settings')!.outerHTML;
    HTMLElement.prototype.scrollIntoView = vi.fn() as unknown as typeof HTMLElement.prototype.scrollIntoView;
    const make = () => vi.fn();
    const handlers: SettingsHandlers = {
      onBack: make(),
      onVolSfx: make(),
      onVolMusic: make(),
      onMute: make(),
      onLang: make(),
      onCalmPlay: make(),
      onCalmSofter: make(),
      onCalmNoBg: make(),
      onCalmSteady: make(),
      onQuietHub: make(),
      onName: vi.fn(() => ''),
      onReset: make(),
      onDataChanged: make(),
    };
    const ui = new SettingsUI(handlers);
    const baseView = (overrides: Partial<SettingsView> = {}): SettingsView => ({
      volSfx: 70,
      volMusic: 70,
      muted: false,
      lang: 'en',
      calmPlay: false,
      calmSofter: false,
      calmNoBg: false,
      calmSteady: false,
      quietHub: false,
      systemReducedMotion: false,
      name: '',
      ...overrides,
    });
    ui.open(baseView());
    const input = document.getElementById('set-quiet-hub') as HTMLInputElement;
    expect(input.checked).toBe(false);
    input.click();
    expect(handlers.onQuietHub).toHaveBeenCalledWith(true);
    ui.setView(baseView({ quietHub: true }));
    expect(input.checked).toBe(true);

    ui.setView(baseView({ lang: 'zh', quietHub: true }));
    expect(document.querySelector('label[for="set-quiet-hub"]')?.textContent).toBe('每日中心免打扰');
    expect(document.getElementById('set-quiet-hub-row')?.querySelector('.set-row__desc')?.textContent).toBe('隐藏提示时，奖励仍会累计。');
    expect(input.getAttribute('aria-label')).toBe('每日中心免打扰');
    ui.destroy();
  });
});
