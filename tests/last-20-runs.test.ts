import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Game } from '../src/game/game';
import { SAVE_VERSION, defaultSave } from '../src/game/save';
import { DEV_TOOLS_ENABLED } from '../src/config/flags';
import { STORAGE_KEYS } from '../src/game/config';
import { t } from '../src/game/strings';
import {
  RUN_HISTORY_KEY,
  RUN_HISTORY_LIMIT,
  appendRunHistory,
  clearRunHistory,
  formatRunDate,
  formatRunMode,
  formatRunScore,
  localRunDateKey,
  readRunHistory,
  sanitizeRunHistory,
  type RunHistoryEntry,
} from '../src/game/runHistory';
import { SettingsUI, type SettingsHandlers, type SettingsView } from '../src/ui/settings';

// This file mounts the full Game UI against the real index.html markup. The
// a11y helpers scan the whole document on every screen change; they are not
// under test here, so stub the scans to keep the run-history tests fast.
vi.mock('../src/ui/a11y', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/ui/a11y')>();
  return {
    ...actual,
    initA11y: () => {},
    refreshA11yDialogs: () => {},
    refreshA11yLabels: () => {},
    consolidateLiveRegions: () => {},
    installA11yRuntime: () => {},
  };
});

// This file mounts the full game in a happy-dom document. Keep an explicit limit
// for slow CI machines; the timers and clocks below are fixed, so it is stable.
vi.setConfig({ testTimeout: 30_000 });

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS = readFileSync(path.join(ROOT, 'src', 'settings.css'), 'utf8');
const RUN_HISTORY_SRC = readFileSync(path.join(ROOT, 'src', 'game', 'runHistory.ts'), 'utf8');
const SETTINGS_SRC = readFileSync(path.join(ROOT, 'src', 'ui', 'settings.ts'), 'utf8');
const BODY = HTML.match(/<body[^>]*>([\s\S]*?)<\/body>/)?.[1] ?? '';
const MARKUP = BODY.replace(/<script[\s\S]*?<\/script>/g, '');

function click(id: string): void {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id}`);
  (el as HTMLElement).click();
}

function localDate(now = new Date()): string {
  return localRunDateKey(now);
}

function entry(overrides: Partial<RunHistoryEntry> = {}): RunHistoryEntry {
  return { mode: 'campaign', level: 3, score: 1200, date: '2026-12-18', ...overrides };
}

function seedHistory(entries: unknown[]): void {
  window.localStorage.setItem(RUN_HISTORY_KEY, JSON.stringify(entries));
}

function statsView(overrides: Partial<SettingsView> = {}): SettingsView {
  return {
    volSfx: 70,
    volMusic: 70,
    muted: false,
    lang: 'en',
    calmPlay: false,
    calmSofter: false,
    calmNoBg: false,
    calmSteady: false,
    systemReducedMotion: false,
    name: '',
    stats: { runs: 12, bestScore: 4321, bestLevel: 9, sparksEarned: 1570, dayCount: 4, sinceUpdate: true },
    ...overrides,
  };
}

function handlers(): SettingsHandlers {
  const f = vi.fn();
  return {
    onBack: f,
    onVolSfx: f,
    onVolMusic: f,
    onMute: f,
    onLang: f,
    onCalmPlay: f,
    onCalmSofter: f,
    onCalmNoBg: f,
    onCalmSteady: f,
    onName: f,
    onReset: f,
    onDataChanged: f,
  } as unknown as SettingsHandlers;
}

function mountSettingsView(overrides: Partial<SettingsView> = {}) {
  const doc = new DOMParser().parseFromString(HTML, 'text/html');
  document.body.innerHTML = doc.getElementById('screen-settings')!.outerHTML;
  const ui = new SettingsUI(handlers());
  ui.open(statsView(overrides));
  click('set-stats-btn');
  return ui;
}

describe('MY LAST 20 RUNS module: cap, default, dates and formats', () => {
  beforeEach(() => window.localStorage.clear());

  it('keeps SAVE_VERSION at 3, DEV tools true, and uses nd.st.history', () => {
    expect(SAVE_VERSION).toBe(3);
    expect(DEV_TOOLS_ENABLED).toBe(true);
    expect(STORAGE_KEYS.runHistory).toBe('nd.st.history');
    expect(RUN_HISTORY_KEY).toBe('nd.st.history');
    expect(RUN_HISTORY_LIMIT).toBe(20);
  });

  it('old save without the key reads empty and does not write until the first run', () => {
    window.localStorage.setItem('neonDodge.save', JSON.stringify(defaultSave()));
    expect(readRunHistory()).toEqual([]);
    expect(window.localStorage.getItem(RUN_HISTORY_KEY)).toBeNull();
    const out = appendRunHistory(
      { mode: 'infinite', score: 55 },
      new Date(2026, 11, 18, 23, 59),
    );
    expect(out.ok).toBe(true);
    expect(JSON.parse(window.localStorage.getItem(RUN_HISTORY_KEY)!).length).toBe(1);
    expect(readRunHistory()[0]).toEqual({ mode: 'infinite', level: 0, score: 55, date: '2026-12-18' });
  });

  it('push to front: 25 runs leave 20 rows, newest first, oldest 5 gone', () => {
    const now = new Date(2026, 11, 18, 12, 0);
    for (let i = 1; i <= 25; i++) {
      appendRunHistory({ mode: 'campaign', level: (i % 100) + 1, score: i * 10 }, now);
    }
    const rows = readRunHistory();
    expect(rows).toHaveLength(20);
    expect(rows[0].score).toBe(250);
    expect(rows[19].score).toBe(60);
    expect(rows.some((r) => r.score <= 50)).toBe(false);
    expect(rows.map((r) => r.score)).toEqual(Array.from({ length: 20 }, (_, i) => 250 - i * 10));
  });

  it('storage failure keeps the old list, no crash', () => {
    seedHistory([entry({ mode: 'infinite', level: 0, score: 10 })]);
    const before = window.localStorage.getItem(RUN_HISTORY_KEY);
    const original = window.localStorage.setItem;
    Object.defineProperty(window.localStorage, 'setItem', {
      configurable: true,
      writable: true,
      value: () => {
        throw new Error('QuotaExceededError');
      },
    });
    try {
      const out = appendRunHistory({ mode: 'daily', score: 99 }, new Date(2026, 11, 18, 12, 0));
      expect(out.ok).toBe(false);
      expect(out.entries.map((r) => r.score)).toEqual([10]);
      expect(window.localStorage.getItem(RUN_HISTORY_KEY)).toBe(before);
      expect(clearRunHistory()).toBe(false);
      expect(window.localStorage.getItem(RUN_HISTORY_KEY)).toBe(before);
    } finally {
      Object.defineProperty(window.localStorage, 'setItem', {
        configurable: true,
        writable: true,
        value: original,
      });
    }
  });

  it('sanitizer drops bad rows and caps at 20', () => {
    const raw = Array.from({ length: 23 }, (_, i) => entry({ mode: 'infinite', level: 0, score: i }));
    raw.push({ mode: 'duel', level: 0, score: 1, date: '2026-12-18' } as unknown as RunHistoryEntry);
    raw.push({ mode: 'daily', level: 0, score: 1, date: '2026-99-99' } as unknown as RunHistoryEntry);
    const clean = sanitizeRunHistory(raw);
    expect(clean).toHaveLength(20);
    expect(clean[0].score).toBe(0);
    expect(sanitizeRunHistory('nope')).toEqual([]);
  });

  it('formats score with commas, exact mode labels in EN and zh, and local dates', () => {
    expect(formatRunScore(0)).toBe('0');
    expect(formatRunScore(1234567)).toBe('1,234,567');
    expect(formatRunMode({ mode: 'campaign', level: 7 }, 'en')).toBe('Level 7');
    expect(formatRunMode({ mode: 'campaign', level: 7 }, 'zh')).toBe('第 7 关');
    expect(formatRunMode({ mode: 'infinite', level: 0 }, 'en')).toBe('Infinite');
    expect(formatRunMode({ mode: 'infinite', level: 0 }, 'zh')).toBe('无限模式');
    expect(formatRunMode({ mode: 'practice', level: 15 }, 'en')).toBe('Practice · Level 15');
    expect(formatRunMode({ mode: 'practice', level: 15 }, 'zh')).toBe('练习 · 第 15 关');
    expect(formatRunMode({ mode: 'daily', level: 0 }, 'en')).toBe('Daily Challenge');
    expect(formatRunMode({ mode: 'daily', level: 0 }, 'zh')).toBe('每日挑战');
    expect(localRunDateKey(new Date(2026, 0, 1, 23, 59))).toBe('2026-01-01');
    expect(formatRunDate('2026-03-05', new Date(2026, 5, 1))).toBe('03-05');
    expect(formatRunDate('2025-12-31', new Date(2026, 0, 1))).toBe('2025-12-31');
  });

  it('uses the exact EN and zh copy', () => {
    expect(t('stats.recentRuns', 'en')).toBe('Recent runs');
    expect(t('stats.recentRuns', 'zh')).toBe('最近记录');
    expect(t('stats.recentRunsSub', 'en')).toBe('Last 20 finished runs on this device.');
    expect(t('stats.recentRunsSub', 'zh')).toBe('此设备上最近 20 局已完成的记录。');
    expect(t('stats.recentRunsEmpty', 'en')).toBe('No runs yet. Finish a run to see it here.');
    expect(t('stats.recentRunsEmpty', 'zh')).toBe('还没有记录。完成一局后会显示在这里。');
    expect(t('stats.clearRuns', 'en')).toBe('Clear runs');
    expect(t('stats.clearRuns', 'zh')).toBe('清除记录');
    expect(t('stats.clearRunsConfirm', 'en')).toBe('Clear all runs?');
    expect(t('stats.clearRunsConfirm', 'zh')).toBe('清除全部记录？');
    expect(t('stats.clear', 'en')).toBe('Clear');
    expect(t('stats.clear', 'zh')).toBe('清除');
    expect(t('common.cancel', 'en')).toBe('Cancel');
    expect(t('common.cancel', 'zh')).toBe('取消');
    expect(t('stats.runsCleared', 'en')).toBe('Runs cleared.');
    expect(t('stats.runsCleared', 'zh')).toBe('记录已清除。');
  });
});

describe('MY LAST 20 RUNS UI: list, empty state, clear confirm and layout contract', () => {
  let ui: SettingsUI | null = null;

  beforeEach(() => window.localStorage.clear());
  afterEach(() => {
    ui?.destroy();
    ui = null;
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('old save shows the empty state, hides Clear, and opening Stats writes no key', () => {
    window.localStorage.setItem('neonDodge.save', JSON.stringify(defaultSave()));
    ui = mountSettingsView();
    expect(window.localStorage.getItem(RUN_HISTORY_KEY)).toBeNull();
    const stats = document.getElementById('stats-page')!;
    expect(stats.hidden).toBe(false);
    expect(document.getElementById('stats-runs-empty')!.hidden).toBe(false);
    expect(document.getElementById('stats-runs-empty')!.textContent).toBe('No runs yet. Finish a run to see it here.');
    expect(document.getElementById('stats-runs-list')!.hidden).toBe(true);
    expect(document.getElementById('stats-runs-clear-row')!.hidden).toBe(true);
    expect(document.getElementById('btn-runs-clear')!.hidden).toBe(true);
    expect(document.getElementById('stats-runs-cleared')!.hidden).toBe(true);
    expect(window.localStorage.getItem(RUN_HISTORY_KEY)).toBeNull();
  });

  it('renders newest first with mode, comma score and short date, in EN and zh', () => {
    const year = new Date().getFullYear();
    seedHistory([
      entry({ mode: 'daily', level: 0, score: 1234567, date: `${year}-12-18` }),
      entry({ mode: 'practice', level: 15, score: 900, date: `${year}-12-17` }),
      entry({ mode: 'infinite', level: 0, score: 42, date: `${year - 1}-12-16` }),
      entry({ mode: 'campaign', level: 4, score: 100, date: `${year}-01-02` }),
    ]);
    ui = mountSettingsView();
    const rows = Array.from(document.querySelectorAll('#stats-runs-list .run-row'));
    expect(rows).toHaveLength(4);
    expect(Array.from(rows[0].querySelectorAll('.run-row__mode,.run-row__score,.run-row__date')).map((n) => n.textContent)).toEqual([
      'Daily Challenge',
      '1,234,567',
      '12-18',
    ]);
    expect(rows[1].querySelector('.run-row__mode')!.textContent).toBe('Practice · Level 15');
    expect(rows[1].querySelector('.run-row__date')!.textContent).toBe('12-17');
    expect(rows[2].querySelector('.run-row__mode')!.textContent).toBe('Infinite');
    expect(rows[2].querySelector('.run-row__score')!.textContent).toBe('42');
    expect(rows[2].querySelector('.run-row__date')!.textContent).toBe(`${year - 1}-12-16`);
    expect(rows[3].querySelector('.run-row__mode')!.textContent).toBe('Level 4');
    expect(document.getElementById('stats-runs-empty')!.hidden).toBe(true);
    expect(document.getElementById('stats-runs-list')!.hidden).toBe(false);
    expect(document.getElementById('stats-runs-clear-row')!.hidden).toBe(false);

    ui.setView(statsView({ lang: 'zh' }));
    const zhRows = Array.from(document.querySelectorAll('#stats-runs-list .run-row'));
    expect(zhRows[0].querySelector('.run-row__mode')!.textContent).toBe('每日挑战');
    expect(zhRows[1].querySelector('.run-row__mode')!.textContent).toBe('练习 · 第 15 关');
    expect(zhRows[2].querySelector('.run-row__mode')!.textContent).toBe('无限模式');
    expect(zhRows[3].querySelector('.run-row__mode')!.textContent).toBe('第 4 关');
    expect(document.getElementById('stats-recent-title')!.textContent).toBe('最近记录');
    expect(document.getElementById('stats-runs-empty')!.textContent).toBe('还没有记录。完成一局后会显示在这里。');
    expect(document.getElementById('btn-runs-clear')!.textContent).toBe('清除记录');
  });

  it('clear: first tap asks, Cancel keeps rows, second tap clears only nd.st.history and shows done once', () => {
    const statsBefore = JSON.stringify({ runs: 12, bestScore: 4321 });
    window.localStorage.setItem('nd.stats', statsBefore);
    window.localStorage.setItem(
      'neonDodge.save',
      JSON.stringify({ ...defaultSave(), sparks: 1234, badges: [{ id: 'w5_q1' }], owned: ['ship-starhopper'] }),
    );
    const saveBefore = window.localStorage.getItem('neonDodge.save');
    const rowsSeed = [entry({ mode: 'campaign', level: 2, score: 500, date: `${new Date().getFullYear()}-12-18` })];
    seedHistory(rowsSeed);
    ui = mountSettingsView();
    expect(document.getElementById('stats-best-score')!.textContent).toBe('4321');
    expect(document.getElementById('stats-runs-list')!.children).toHaveLength(1);

    click('btn-runs-clear');
    expect(document.getElementById('runs-clear-confirm')!.hidden).toBe(false);
    expect(document.getElementById('stats-runs-clear-row')!.hidden).toBe(true);
    expect(document.querySelector('.runs-confirm__prompt')!.textContent).toBe('Clear all runs?');
    expect(document.getElementById('btn-runs-clear-confirm')!.textContent).toBe('Clear');
    expect(document.getElementById('btn-runs-clear-cancel')!.textContent).toBe('Cancel');
    expect(JSON.parse(window.localStorage.getItem(RUN_HISTORY_KEY)!)).toHaveLength(1);
    expect(document.getElementById('stats-runs-cleared')!.hidden).toBe(true);

    click('btn-runs-clear-cancel');
    expect(document.getElementById('runs-clear-confirm')!.hidden).toBe(true);
    expect(document.getElementById('stats-runs-clear-row')!.hidden).toBe(false);
    expect(document.getElementById('stats-runs-list')!.children).toHaveLength(1);

    click('btn-runs-clear');
    click('btn-runs-clear-confirm');
    expect(window.localStorage.getItem(RUN_HISTORY_KEY)).toBe('[]');
    expect(readRunHistory()).toEqual([]);
    expect(window.localStorage.getItem('nd.stats')).toBe(statsBefore);
    expect(window.localStorage.getItem('neonDodge.save')).toBe(saveBefore);
    expect(document.getElementById('stats-best-score')!.textContent).toBe('4321');
    expect(document.getElementById('stats-runs-list')!.hidden).toBe(true);
    expect(document.getElementById('stats-runs-empty')!.hidden).toBe(false);
    expect(document.getElementById('stats-runs-clear-row')!.hidden).toBe(true);
    expect(document.getElementById('runs-clear-confirm')!.hidden).toBe(true);
    expect(document.getElementById('stats-runs-cleared')!.hidden).toBe(false);
    expect(document.getElementById('stats-runs-cleared')!.textContent).toBe('Runs cleared.');

    // Done text lasts one visit; leaving Stats cancels state and reopening starts clean.
    click('btn-stats-close');
    click('set-stats-btn');
    expect(document.getElementById('stats-runs-cleared')!.hidden).toBe(true);
    expect(document.getElementById('stats-runs-empty')!.hidden).toBe(false);
    expect(document.getElementById('stats-runs-clear-row')!.hidden).toBe(true);
  });

  it('leaving Stats cancels a pending clear confirm', () => {
    seedHistory([entry({ date: `${new Date().getFullYear()}-12-18` })]);
    ui = mountSettingsView();
    click('btn-runs-clear');
    expect(document.getElementById('runs-clear-confirm')!.hidden).toBe(false);
    click('btn-stats-close');
    expect(JSON.parse(window.localStorage.getItem(RUN_HISTORY_KEY)!)).toHaveLength(1);
    click('set-stats-btn');
    expect(document.getElementById('runs-clear-confirm')!.hidden).toBe(true);
    expect(document.getElementById('stats-runs-clear-row')!.hidden).toBe(false);
    expect(document.getElementById('stats-runs-list')!.children).toHaveLength(1);
  });

  it('has the layout and static contract, no network code and no red colors', () => {
    expect(CSS).toMatch(/\.run-row\s*\{[^}]*min-height:\s*48px;/s);
    expect(CSS).toMatch(/\.run-row\s*\{[^}]*background:\s*#1F1A42;/s);
    expect(CSS).toMatch(/\.run-row \+ \.run-row\s*\{[^}]*border-top:\s*1px solid #2B2456;/s);
    expect(CSS).toMatch(/\.run-row__date\s*\{[^}]*color:\s*#A9A3C9;/s);
    expect(CSS).toMatch(/\.runs-clear-btn\s*\{[^}]*width:\s*100%;[^}]*min-height:\s*48px !important;/s);
    expect(CSS).toMatch(/\.stats-recent\s*\{[^}]*max-width:\s*720px;[^}]*margin:\s*16px auto 0;/s);
    expect(CSS).toMatch(/html\[data-text-size='l'\] #screen-settings \.run-row__score\s*\{[^}]*text-align:\s*right;/s);
    expect(CSS).toMatch(/#app\[data-reduce-motion='true'\][^{]*\.run-row[\s\S]*animation:\s*none !important;[\s\S]*transition:\s*none !important;/);
    const recentCss = CSS.slice(CSS.indexOf('/* PASS I item 5'), CSS.indexOf('/* Toggles:'));
    expect(recentCss).not.toMatch(/#(?:ff|f[0-9a-f])[0-2][0-9a-f][0-2][0-9a-f]\b/i);
    expect(recentCss).not.toMatch(/rgb\(\s*2[0-5][0-9]\s*,\s*[0-9]{1,2}\s*,/i);
    expect(RUN_HISTORY_SRC).not.toMatch(/fetch\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource/);
    expect(SETTINGS_SRC).not.toMatch(/nd\.st\.history/);
    expect(SETTINGS_SRC).toContain("byId('stats-runs-list')");
  });
});

describe('MY LAST 20 RUNS entry rules: Campaign, Infinite, Practice, Daily; Duel and restart do not count', () => {
  let game: Game | null = null;
  let frameClock = 0;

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

  function stepFrames(g: Game, count: number, dtMs = 16): void {
    const frame = (g as unknown as { frame: (now: number) => void }).frame.bind(g);
    for (let i = 0; i < count; i++) {
      // Drive the game frame and the fake timers together; never read the real clock.
      vi.advanceTimersByTime(dtMs);
      frameClock += dtMs;
      frame(frameClock);
    }
  }

  function waitForScreen(g: Game, expected: string, max = 200): void {
    for (let i = 0; i < max && g.debugState().screen !== expected; i++) stepFrames(g, 1, 16);
    expect(g.debugState().screen).toBe(expected);
  }

  function freshMenu(): Game {
    document.body.innerHTML = MARKUP;
    // The help sheet is ~half the DOM nodes and is not used by run-history tests.
    document.getElementById('help-sheet')?.remove();
    stubCanvasAndDom();
    game = new Game();
    if (game.debugState().screen === 'launch') click('btn-launch-start');
    expect(game.debugState().screen).toBe('menu');
    return game;
  }

  function goToMenu(g: Game): void {
    (g as unknown as { goToMenu(): void }).goToMenu();
    expect(g.debugState().screen).toBe('menu');
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 18, 12, 0));
    // The game asks the API to start a run; these tests are offline and local.
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline-test')));
    window.localStorage.clear();
    window.localStorage.setItem('nd.tour.done', '1');
    frameClock = 0;
  });

  afterEach(() => {
    if (game) {
      try {
        game.destroy();
      } catch {
        /* ignore */
      }
      game = null;
    }
    document.body.innerHTML = '';
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('finish Campaign, Infinite, Practice, Daily -> 4 rows newest first; Duel adds none; restart adds none', () => {
    expect(SAVE_VERSION).toBe(3);
    const g = freshMenu();
    expect(window.localStorage.getItem(RUN_HISTORY_KEY)).toBeNull();
    const today = localDate();

    g.debugStartLevel(1);
    g.debugSetScore(321);
    g.debugWin(321, 1000);
    expect(g.debugState().screen).toBe('clear');
    expect(readRunHistory()).toEqual([{ mode: 'campaign', level: 1, score: 321, date: today }]);

    goToMenu(g);
    click('btn-start');
    expect(g.debugState().screen).toBe('playing');
    g.debugSetScore(654);
    g.debugKill(654);
    waitForScreen(g, 'gameover');
    expect(readRunHistory()[0]).toEqual({ mode: 'infinite', level: 0, score: 654, date: today });

    goToMenu(g);
    g.debugMergeCampaign({ levels: { '15': { cleared: true, stars: 3, best: 1 } }, lateUnlocked: false });
    expect(g.debugStartPractice(15)).toBe(true);
    g.debugSetScore(77);
    expect(g.debugPracticeFinish(30_000, true)).toBe(true);
    expect(g.debugState().screen).toBe('practice-result');
    expect(readRunHistory()[0]).toEqual({ mode: 'practice', level: 15, score: 77, date: today });

    goToMenu(g);
    expect(g.debugOpenDaily()).toBe(true);
    expect(g.debugDailyStart()).toBe(true);
    g.debugSetScore(44);
    g.debugKill(44);
    waitForScreen(g, 'daily-result');
    expect(readRunHistory()[0]).toEqual({ mode: 'daily', level: 0, score: 44, date: today });
    expect(readRunHistory()).toHaveLength(4);
    expect(readRunHistory().map((r) => r.mode)).toEqual(['daily', 'practice', 'infinite', 'campaign']);
    expect(readRunHistory().map((r) => r.score)).toEqual([44, 77, 654, 321]);

    // Duel result is shared-room data; it adds no local history row.
    goToMenu(g);
    expect(g.debugDuelStart('chaser', 4321, 500)).toBe(true);
    g.debugDuelEndRun(600);
    expect(readRunHistory()).toHaveLength(4);

    // Restart before end does not count; old abandoned run adds no row.
    goToMenu(g);
    g.debugStartLevel(2);
    g.debugSetScore(999);
    click('btn-pause');
    expect(g.debugState().screen).toBe('paused');
    click('btn-restart-pause');
    click('btn-restart-confirm');
    expect(g.debugState().screen).toBe('playing');
    expect(readRunHistory()).toHaveLength(4);
    expect(JSON.parse(window.localStorage.getItem(RUN_HISTORY_KEY)!)).toHaveLength(4);
    expect(g.debugState().save.v).toBe(3);
  });
});
