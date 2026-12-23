import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  DAILY_REMINDER_KEY,
  DAILY_REMINDER_READ_KEYS,
  DAILY_REMINDER_SEEN_KEY,
  formatNextDailyChallengeTime,
  isDailyChallengeReady,
  isDailyReminderDue,
  markDailyReminderSeen,
  nextDailyChallengeReset,
  parseDailyChallengeDayKey,
  readDailyChallengeDayKey,
  readDailyReminder,
  readDailyReminderSeen,
  reminderLocalDateKey,
  writeDailyReminder,
} from '../src/game/dailyReminder';
import { formatString, t } from '../src/game/strings';
import { SettingsUI, type SettingsHandlers, type SettingsView } from '../src/ui/settings';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS = readFileSync(path.join(ROOT, 'src', 'settings.css'), 'utf8');
const STYLE_CSS = readFileSync(path.join(ROOT, 'src', 'style.css'), 'utf8');
const TODAY = '2026-12-17';
const TOMORROW = '2026-12-18';
const YESTERDAY = '2026-12-16';

function readonlyDcSnapshot(): string | null {
  return window.localStorage.getItem(DAILY_REMINDER_READ_KEYS.dailyChallengeDay);
}

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  window.localStorage.clear();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('honest come-back reminder: storage and readiness', () => {
  it('uses the real keys, defaults off, persists the toggle and reads malformed values safely', () => {
    expect(DAILY_REMINDER_KEY).toBe('nd.set.remind');
    expect(DAILY_REMINDER_READ_KEYS.dailyChallengeDay).toBe('nd.dcday');
    expect(readDailyReminder()).toBe(false);
    expect(window.localStorage.getItem(DAILY_REMINDER_KEY)).toBeNull();

    window.localStorage.setItem('nd.dcday', `${YESTERDAY}|2`);
    expect(readDailyChallengeDayKey()).toBe(YESTERDAY);
    const before = readonlyDcSnapshot();

    expect(writeDailyReminder(true)).toBe(true);
    expect(window.localStorage.getItem(DAILY_REMINDER_KEY)).toBe('true');
    expect(readDailyReminder()).toBe(true);
    expect(readonlyDcSnapshot()).toBe(before);
    expect(window.localStorage.getItem('neonDodge.save')).toBeNull();

    expect(writeDailyReminder(false)).toBe(false);
    expect(window.localStorage.getItem(DAILY_REMINDER_KEY)).toBe('false');
    expect(readDailyReminder()).toBe(false);
    expect(readonlyDcSnapshot()).toBe(before);

    window.localStorage.setItem(DAILY_REMINDER_KEY, 'nonsense');
    expect(readDailyReminder()).toBe(false);
    window.localStorage.setItem(DAILY_REMINDER_KEY, '1');
    expect(readDailyReminder()).toBe(true);
    window.localStorage.setItem(DAILY_REMINDER_KEY, 'on');
    expect(readDailyReminder()).toBe(true);
  });

  it('parses the real nd.dcday day key and never writes it', () => {
    expect(parseDailyChallengeDayKey(`${TODAY}|1`)).toBe(TODAY);
    expect(parseDailyChallengeDayKey(`${TODAY}|0`)).toBe(TODAY);
    expect(parseDailyChallengeDayKey('')).toBe('');
    expect(parseDailyChallengeDayKey(null)).toBe('');
    expect(parseDailyChallengeDayKey('not-a-date|1')).toBe('');
    expect(parseDailyChallengeDayKey('2026-02-30|1')).toBe('');

    window.localStorage.setItem('nd.dcday', `${YESTERDAY}|1`);
    const before = readonlyDcSnapshot();
    expect(readDailyChallengeDayKey()).toBe(YESTERDAY);
    expect(isDailyChallengeReady(TODAY)).toBe(true);
    expect(readonlyDcSnapshot()).toBe(before);

    window.localStorage.setItem('nd.dcday', `${TODAY}|1`);
    expect(isDailyChallengeReady(TODAY)).toBe(false);
    window.localStorage.setItem('nd.dcday', `${TOMORROW}|1`);
    expect(isDailyChallengeReady(TODAY)).toBe(false);
    window.localStorage.removeItem('nd.dcday');
    expect(isDailyChallengeReady(TODAY)).toBe(true);
    expect(isDailyChallengeReady('bad')).toBe(false);
  });

  it('shows the note only when on, ready and not yet shown today, then once per day', () => {
    window.localStorage.setItem('nd.dcday', `${YESTERDAY}|1`);
    writeDailyReminder(false);
    expect(isDailyReminderDue(TODAY)).toBe(false);

    writeDailyReminder(true);
    expect(isDailyReminderDue(TODAY)).toBe(true);
    expect(readDailyReminderSeen()).toBe('');
    expect(markDailyReminderSeen(TODAY)).toBe(true);
    expect(window.localStorage.getItem(DAILY_REMINDER_SEEN_KEY)).toBe(TODAY);
    expect(readDailyReminderSeen()).toBe(TODAY);
    expect(isDailyReminderDue(TODAY)).toBe(false);
    // Next local day, with nd.dcday still old, a fresh note is due once.
    expect(isDailyReminderDue(TOMORROW)).toBe(true);
    markDailyReminderSeen(TOMORROW);
    expect(isDailyReminderDue(TOMORROW)).toBe(false);

    // Same-day challenge already synced: never ready.
    window.localStorage.setItem('nd.dcday', `${TOMORROW}|1`);
    expect(isDailyReminderDue('2026-12-19')).toBe(true);
    expect(isDailyChallengeReady(TOMORROW)).toBe(false);
  });

  it('builds the next-time line from the real local-midnight reset time', () => {
    const now = new Date(2026, 11, 17, 10, 30, 0).getTime();
    const reset = new Date(nextDailyChallengeReset(now));
    expect(reset.getFullYear()).toBe(2026);
    expect(reset.getMonth()).toBe(11);
    expect(reset.getDate()).toBe(18);
    expect(reset.getHours()).toBe(0);
    expect(reset.getMinutes()).toBe(0);
    expect(reminderLocalDateKey(now)).toBe(TODAY);
    expect(formatNextDailyChallengeTime(now)).toBe('00:00');
    expect(formatNextDailyChallengeTime(new Date(2026, 11, 17, 23, 59, 59).getTime())).toBe('00:00');

    const en = formatString(t('set.remind.next', 'en'), { time: formatNextDailyChallengeTime(now) });
    const zh = formatString(t('set.remind.next', 'zh'), { time: formatNextDailyChallengeTime(now) });
    expect(en).toBe('Next Daily Challenge: 00:00');
    expect(zh).toBe('下一次每日挑战：00:00');
  });

  it('matches the exact EN and zh copy', () => {
    expect(t('set.remind', 'en')).toBe('Daily Challenge reminder');
    expect(t('set.remind', 'zh')).toBe('每日挑战提醒');
    expect(t('set.remind.desc', 'en')).toBe(
      'Shows the next Daily Challenge time and a note when a new one is ready.',
    );
    expect(t('set.remind.desc', 'zh')).toBe('显示下一次每日挑战的时间，并在新的挑战准备好时显示提示。');
    expect(t('set.remind.note', 'en')).toBe('Shows in the app only. The app does not send alerts when it is closed.');
    expect(t('set.remind.note', 'zh')).toBe('仅在游戏内显示。游戏关闭时不会发送提醒。');
    expect(t('set.remind.ready', 'en')).toBe('A new Daily Challenge is ready.');
    expect(t('set.remind.ready', 'zh')).toBe('新的每日挑战已准备好。');
    expect(t('set.remind.open', 'en')).toBe('Open Daily Challenge');
    expect(t('set.remind.open', 'zh')).toBe('打开每日挑战');
    expect(t('set.remind.notNow', 'en')).toBe('Not now');
    expect(t('set.remind.notNow', 'zh')).toBe('暂不');
  });
});

describe('honest come-back reminder: Settings row and Home card markup/styles', () => {
  it('adds one switch row in Calm play after Quiet Daily Hub with the description and honest note', () => {
    const doc = new DOMParser().parseFromString(HTML, 'text/html');
    const calm = doc.getElementById('settings-calm')!;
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
    const row = calm.querySelector<HTMLElement>('#set-remind-row')!;
    const input = row.querySelector<HTMLInputElement>('#set-remind')!;
    expect(input.type).toBe('checkbox');
    expect(input.checked).toBe(false);
    expect(input.getAttribute('data-i18n-aria')).toBe('set.remind');
    expect(row.querySelector('label[for="set-remind"]')?.textContent).toBe('Daily Challenge reminder');
    expect(row.querySelector('label[for="set-remind"]')?.getAttribute('data-i18n')).toBe('set.remind');
    const texts = Array.from(row.querySelectorAll('.set-row__desc')).map((el) => el.textContent);
    expect(texts).toEqual([
      'Shows the next Daily Challenge time and a note when a new one is ready.',
      'Shows in the app only. The app does not send alerts when it is closed.',
    ]);
    const next = row.querySelector<HTMLElement>('#set-remind-next')!;
    expect(next.hidden).toBe(true);
    expect(row.querySelector('.set-switch')).not.toBeNull();
    expect(CSS).toMatch(/\.set-row--remind\s*\{[^}]*min-height:\s*48px;/);
    expect(CSS).toMatch(/\.set-row--remind \.set-remind__next\[hidden\]\s*\{[^}]*display:\s*none(?:\s*!important)?;/);
  });

  it('adds a static no-red Home reminder card with the ready note and two buttons, hidden by default', () => {
    const doc = new DOMParser().parseFromString(HTML, 'text/html');
    const card = doc.getElementById('daily-reminder')!;
    expect(card).not.toBeNull();
    expect(card.hasAttribute('hidden')).toBe(true);
    expect(doc.getElementById('daily-reminder-next')?.textContent).toBe('Next Daily Challenge: 00:00');
    const ready = doc.getElementById('daily-reminder-ready')!;
    expect(ready.textContent).toBe('A new Daily Challenge is ready.');
    expect(ready.hasAttribute('hidden')).toBe(true);
    expect(doc.getElementById('btn-daily-reminder-open')?.textContent).toBe('Open Daily Challenge');
    expect(doc.getElementById('btn-daily-reminder-notnow')?.textContent).toBe('Not now');
    const actions = doc.getElementById('daily-reminder-actions')!;
    expect(actions.hasAttribute('hidden')).toBe(true);

    const start = STYLE_CSS.indexOf('PASS L item 2 HONEST COME-BACK REMINDER');
    const end = STYLE_CSS.indexOf('/* HALFWAY PRACTICE', start);
    const block = STYLE_CSS.slice(start, end);
    expect(block).toContain('animation: none !important;');
    expect(block).toContain('transition: none !important;');
    expect(block).not.toMatch(/#(?:f00|ff0000|e11d48|ef4444|dc2626)\b/i);
    expect(block).not.toMatch(/@keyframes|animation-name/);
  });

  it('has no push, service worker, notification permission or network code in the feature module', () => {
    const source = readFileSync(path.join(ROOT, 'src', 'game', 'dailyReminder.ts'), 'utf8');
    expect(source).not.toMatch(/Notification|pushManager|serviceWorker|fetch\(|sendBeacon|mailto|WebSocket/);
    expect(source).not.toMatch(/nd\.dcday['"]\s*,\s*[^)]*setItem/);
  });
});

describe('honest come-back reminder: SettingsUI wiring', () => {
  it('toggles through onReminder, reflects setView, shows next time and localizes in zh', () => {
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
      onOneThumb: make(),
      onQuietHub: make(),
      onReminder: make(),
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
      reminder: false,
      systemReducedMotion: false,
      name: '',
      ...overrides,
    });
    ui.open(baseView());
    const input = document.getElementById('set-remind') as HTMLInputElement;
    const next = document.getElementById('set-remind-next')!;
    expect(input.checked).toBe(false);
    expect(next.hidden).toBe(true);
    input.click();
    expect(handlers.onReminder).toHaveBeenCalledWith(true);
    ui.setView(baseView({ reminder: true }));
    expect(input.checked).toBe(true);
    expect(next.hidden).toBe(false);
    expect(next.textContent).toBe('Next Daily Challenge: 00:00');

    ui.setView(baseView({ lang: 'zh', reminder: true }));
    expect(document.querySelector('label[for="set-remind"]')?.textContent).toBe('每日挑战提醒');
    expect(document.querySelector('#set-remind-row .set-row__desc')?.textContent).toBe(
      '显示下一次每日挑战的时间，并在新的挑战准备好时显示提示。',
    );
    expect(document.getElementById('set-remind-note')?.textContent).toBe(
      '仅在游戏内显示。游戏关闭时不会发送提醒。',
    );
    expect(next.textContent).toBe('下一次每日挑战：00:00');
    expect(next.hidden).toBe(false);
    expect(input.getAttribute('aria-label')).toBe('每日挑战提醒，开');

    ui.setView(baseView({ lang: 'zh', reminder: false }));
    expect(input.checked).toBe(false);
    expect(next.hidden).toBe(true);
    expect(input.getAttribute('aria-label')).toBe('每日挑战提醒，关');
    ui.destroy();
  });
});
