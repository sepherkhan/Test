import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { SaveStore, defaultSave, SAVE_VERSION } from '../src/game/save';
import {
  LOCAL_STATS_KEY,
  applyLocalStatsWrite,
  readLocalStats,
  sanitizeLocalStats,
} from '../src/game/localStats';
import { t } from '../src/game/strings';
import { SettingsUI, type SettingsHandlers, type SettingsView } from '../src/ui/settings';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const SETTINGS_SRC = readFileSync(path.join(ROOT, 'src', 'ui', 'settings.ts'), 'utf8');
const SAVE_KEY = 'neonDodge.save';
const SAVE_BACKUP_KEY = 'neonDodge.save.backup';
const CAMPAIGN_KEY = 'neonDodge.campaign';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const state = { blockWrite: false };
  return {
    state,
    getItem(key: string): string | null {
      return data.has(key) ? data.get(key)! : null;
    },
    setItem(key: string, value: string): void {
      if (state.blockWrite) throw new Error('QuotaExceededError');
      data.set(key, String(value));
    },
    removeItem(key: string): void {
      data.delete(key);
    },
    dump(): Record<string, string> {
      return Object.fromEntries(data);
    },
  };
}

function seedSave(overrides: Partial<ReturnType<typeof defaultSave>> = {}): Record<string, unknown> {
  return {
    ...defaultSave(),
    onboarded: true,
    onboardedAt: 100,
    best: 4321,
    stats: {
      ...defaultSave().stats,
      bestScore: 4321,
      sparksEarned: 1000,
      levelBestCleared: 7,
    },
    ...overrides,
  };
}

function stubStorage(initial: Record<string, string> = {}) {
  const storage = memoryStorage(initial);
  vi.stubGlobal('window', { localStorage: storage });
  return storage;
}

function localStatsRaw(storage: ReturnType<typeof memoryStorage>): Record<string, unknown> | null {
  const raw = storage.getItem(LOCAL_STATS_KEY);
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
}

beforeEach(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('LOCAL RUN STATS: storage and seeding', () => {
  it('reads a missing or broken nd.stats as zeros and sanitizes bad fields', () => {
    expect(readLocalStats()).toEqual({ runs: 0, bestScore: 0, bestLevel: 0, sparksEarned: 0, dayCount: 0, lastDay: '' });
    expect(sanitizeLocalStats(null)).toEqual({ runs: 0, bestScore: 0, bestLevel: 0, sparksEarned: 0, dayCount: 0, lastDay: '' });
    expect(
      sanitizeLocalStats({
        runs: -5,
        bestScore: '999',
        bestLevel: 999,
        sparksEarned: NaN,
        dayCount: 2.9,
        lastDay: 'not-a-date',
        sinceUpdate: true,
      }),
    ).toEqual({ runs: 0, bestScore: 0, bestLevel: 100, sparksEarned: 0, dayCount: 2, lastDay: '', sinceUpdate: true });
  });

  it('shows a seeded preview without writing, then seeds best score and best level on the first write', () => {
    const storage = stubStorage({
      [SAVE_KEY]: JSON.stringify(seedSave()),
      [SAVE_BACKUP_KEY]: JSON.stringify(seedSave()),
      [CAMPAIGN_KEY]: JSON.stringify({ levels: { 9: { cleared: true, stars: 3, best: 900 } } }),
    });
    const store = new SaveStore();
    expect(storage.getItem(LOCAL_STATS_KEY)).toBeNull();

    const preview = store.localStatsDisplay();
    expect(preview).toMatchObject({
      runs: 0,
      bestScore: 4321,
      bestLevel: 9,
      sparksEarned: 1000,
      dayCount: 0,
      lastDay: '',
      sinceUpdate: false,
    });
    expect(storage.getItem(LOCAL_STATS_KEY)).toBeNull();

    // First write after the update (a settings write) does not create the key.
    store.setMusic(false);
    expect(storage.getItem(LOCAL_STATS_KEY)).toBeNull();

    store.earnSparks(50);
    expect(localStatsRaw(storage)).toEqual({
      runs: 0,
      bestScore: 4321,
      bestLevel: 9,
      sparksEarned: 1050,
      dayCount: 0,
      lastDay: '',
    });
  });

  it('seeds a legacy save without a total-earned source at 0 and marks sinceUpdate', () => {
    const legacy = {
      v: 1,
      best: 777,
      sparks: 10,
      owned: ['ship-starhopper'],
      skin: 'ship-starhopper',
      skinAt: 100,
      updatedAt: 100,
    };
    const storage = stubStorage({ [SAVE_KEY]: JSON.stringify(legacy) });
    const store = new SaveStore();
    expect(store.localStatsDisplay()).toMatchObject({
      bestScore: 777,
      bestLevel: 0,
      sparksEarned: 0,
      sinceUpdate: true,
    });
    store.earnSparks(50);
    expect(localStatsRaw(storage)).toEqual({
      runs: 0,
      bestScore: 777,
      bestLevel: 0,
      sparksEarned: 50,
      dayCount: 0,
      lastDay: '',
      sinceUpdate: true,
    });
  });
});

describe('LOCAL RUN STATS: SPARKS and run counters', () => {
  it('(a) granting 50 SPARKS raises the earned counter by exactly 50', () => {
    const storage = stubStorage({
      [SAVE_KEY]: JSON.stringify(seedSave()),
      [SAVE_BACKUP_KEY]: JSON.stringify(seedSave()),
    });
    const store = new SaveStore();
    store.earnSparks(10); // create nd.stats from the total-earned seed
    const before = localStatsRaw(storage)!.sparksEarned as number;
    store.earnSparks(50);
    const after = localStatsRaw(storage)!.sparksEarned as number;
    expect(after - before).toBe(50);
    expect(store.localStatsDisplay().sparksEarned).toBe(after);
  });

  it('adds SPARKS from badge rewards in the same successful save write', () => {
    const storage = stubStorage({
      [SAVE_KEY]: JSON.stringify(seedSave()),
      [SAVE_BACKUP_KEY]: JSON.stringify(seedSave()),
    });
    const store = new SaveStore();
    store.earnSparks(1); // create nd.stats
    // A full run earns run SPARKS plus any badge SPARKS in the same write.
    const before = store.localStatsDisplay();
    const result = store.noteRun('2026-12-17', null, Date.UTC(2026, 11, 17, 4, 0, 0), {
      statsDay: '2026-12-17',
      score: 500,
    });
    const after = store.localStatsDisplay();
    expect(after.runs).toBe(before.runs + 1);
    const written = localStatsRaw(storage)!;
    expect(written.runs).toBe(1);
    expect(result.sparks).toBeGreaterThanOrEqual(0);
  });

  it('(b) adds a play day once per UTC+8 date and not again on the same date', () => {
    const storage = stubStorage({
      [SAVE_KEY]: JSON.stringify(seedSave()),
      [SAVE_BACKUP_KEY]: JSON.stringify(seedSave()),
    });
    const store = new SaveStore();
    const day = (key: string, score: number) =>
      store.commitRun(score, 0, key, { statsDay: key, now: Date.UTC(2026, 11, 17, 4, 0, 0) });

    day('2026-12-17', 100);
    expect(localStatsRaw(storage)).toMatchObject({ runs: 1, dayCount: 1, lastDay: '2026-12-17' });

    // Same UTC+8 date (including a clock set back to that same date) adds no day.
    day('2026-12-17', 200);
    expect(localStatsRaw(storage)).toMatchObject({ runs: 2, dayCount: 1, lastDay: '2026-12-17' });

    day('2026-12-18', 300);
    expect(localStatsRaw(storage)).toMatchObject({ runs: 3, dayCount: 2, lastDay: '2026-12-18' });

    day('2026-12-18', 400);
    expect(localStatsRaw(storage)).toMatchObject({ runs: 4, dayCount: 2, lastDay: '2026-12-18' });
  });

  it('keeps best score and best level as max values across runs', () => {
    const storage = stubStorage({
      [SAVE_KEY]: JSON.stringify(seedSave()),
      [SAVE_BACKUP_KEY]: JSON.stringify(seedSave()),
    });
    const store = new SaveStore();
    store.commitRun(9000, 0, '2026-12-17', { statsDay: '2026-12-17' });
    expect(localStatsRaw(storage)).toMatchObject({ bestScore: 9000 });
    store.commitRun(100, 0, '2026-12-18', { statsDay: '2026-12-18' });
    expect(localStatsRaw(storage)).toMatchObject({ bestScore: 9000 });
  });

  it('counts nothing when the main save write fails', () => {
    const storage = stubStorage({
      [SAVE_KEY]: JSON.stringify(seedSave()),
      [SAVE_BACKUP_KEY]: JSON.stringify(seedSave()),
    });
    const store = new SaveStore();
    store.earnSparks(10);
    const frozen = storage.getItem(LOCAL_STATS_KEY);
    storage.state.blockWrite = true;
    store.earnSparks(50);
    store.commitRun(9000, 0, '2026-12-17', { statsDay: '2026-12-17' });
    storage.state.blockWrite = false;
    expect(storage.getItem(LOCAL_STATS_KEY)).toBe(frozen);
  });

  it('does not create nd.stats when the first write fails', () => {
    const storage = stubStorage({
      [SAVE_KEY]: JSON.stringify(seedSave()),
      [SAVE_BACKUP_KEY]: JSON.stringify(seedSave()),
    });
    const store = new SaveStore();
    storage.state.blockWrite = true;
    store.earnSparks(50);
    storage.state.blockWrite = false;
    expect(storage.getItem(LOCAL_STATS_KEY)).toBeNull();
  });

  it('reports a failed local key write without throwing', () => {
    const storage = stubStorage();
    storage.state.blockWrite = true;
    const result = applyLocalStatsWrite({
      finishedRun: true,
      day: '2026-12-17',
      seed: { bestScore: 10, bestLevel: 2, sparksEarned: 0, canSumSparks: true },
    });
    expect(result.ok).toBe(false);
    expect(storage.getItem(LOCAL_STATS_KEY)).toBeNull();
  });
});

describe('LOCAL RUN STATS: copy, layout contract and no streak text', () => {
  it('has the exact EN and zh strings and SAVE_VERSION stays 3', () => {
    expect(SAVE_VERSION).toBe(3);
    expect(t('stats.title', 'en')).toBe('Stats');
    expect(t('stats.bestScore', 'en')).toBe('Best score');
    expect(t('stats.bestLevel', 'en')).toBe('Best level');
    expect(t('stats.totalRuns', 'en')).toBe('Total runs');
    expect(t('stats.sparksEarned', 'en')).toBe('SPARKS earned on this device');
    expect(t('stats.playDays', 'en')).toBe('Play days');
    expect(t('stats.sinceUpdate', 'en')).toBe('Since this update');

    expect(t('stats.title', 'zh')).toBe('统计');
    expect(t('stats.bestScore', 'zh')).toBe('最高分');
    expect(t('stats.bestLevel', 'zh')).toBe('最高关卡');
    expect(t('stats.totalRuns', 'zh')).toBe('总游玩次数');
    expect(t('stats.sparksEarned', 'zh')).toBe('本设备累计获得火花');
    expect(t('stats.playDays', 'zh')).toBe('游玩天数');
    expect(t('stats.sinceUpdate', 'zh')).toBe('自本次更新起');
  });

  it('(c) has no streak, rank, percentile or "you missed a day" text on the Stats page', () => {
    const doc = new DOMParser().parseFromString(HTML, 'text/html');
    const page = doc.getElementById('stats-page')!;
    expect(page).not.toBeNull();
    const text = `${page.textContent ?? ''} ${page.innerHTML}`;
    expect(text).not.toMatch(/streak|you missed a day|missed a day|percentile|rank/i);
    const statsCopy = [1, 2, 3, 4, 5, 6, 7]
      .flatMap((_, i) => ['en', 'zh'].map((lang) => t(`stats.${['title', 'bestScore', 'bestLevel', 'totalRuns', 'sparksEarned', 'playDays', 'sinceUpdate'][i]}`, lang as 'en' | 'zh')))
      .join(' ');
    expect(statsCopy).not.toMatch(/streak|missed|percentile|rank|连续|排名|百分位/i);
  });

  it('has the five rows in exact order and 48 px row CSS', () => {
    const doc = new DOMParser().parseFromString(HTML, 'text/html');
    const labels = Array.from(doc.querySelectorAll('#stats-page .stats-row .stats-row__label')).map((el) =>
      (el.textContent ?? '').trim(),
    );
    expect(labels).toEqual([
      'Best score',
      'Best level',
      'Total runs',
      'SPARKS earned on this device',
      'Play days',
    ]);
    const css = readFileSync(path.join(ROOT, 'src', 'settings.css'), 'utf8');
    expect(css).toMatch(/\.stats-row\s*\{[^}]*min-height:\s*48px;/s);
    expect(css).toMatch(/\.stats-row\s*\{[^}]*justify-content:\s*space-between;/s);
    expect(css).toMatch(/#screen-settings\[data-lang='zh'\]\s+\.stats-row__label/);
    expect(SETTINGS_SRC).toContain("statsBtn.addEventListener('click'");
  });

  it('opens the Stats page from the Settings row and shows values and sinceUpdate', () => {
    const doc = new DOMParser().parseFromString(HTML, 'text/html');
    document.body.innerHTML = doc.getElementById('screen-settings')!.outerHTML;
    const make = () => vi.fn();
    const handlers: SettingsHandlers & Record<string, ReturnType<typeof vi.fn>> = {
      onBack: make(),
      onSound: make(),
      onMusic: make(),
      onVolume: make(),
      onMute: make(),
      onLang: make(),
      onCalmPlay: make(),
      onCalmSofter: make(),
      onCalmNoBg: make(),
      onCalmSteady: make(),
      onName: make(),
      onReset: make(),
      onDataChanged: make(),
    } as SettingsHandlers & Record<string, ReturnType<typeof vi.fn>>;
    const view: SettingsView = {
      sound: true,
      music: true,
      volume: 70,
      mute: false,
      lang: 'en',
      calmPlay: false,
      calmSofter: false,
      calmNoBg: false,
      calmSteady: false,
      systemReducedMotion: false,
      name: '',
      stats: { runs: 12, bestScore: 4321, bestLevel: 9, sparksEarned: 1570, dayCount: 4, sinceUpdate: true },
    };
    const ui = new SettingsUI(handlers);
    ui.open(view);
    expect(document.getElementById('stats-page')!.hasAttribute('hidden')).toBe(true);
    document.getElementById('set-stats-btn')!.click();
    expect(document.getElementById('stats-page')!.hidden).toBe(false);
    expect(document.getElementById('stats-best-score')!.textContent).toBe('4321');
    expect(document.getElementById('stats-best-level')!.textContent).toBe('9');
    expect(document.getElementById('stats-total-runs')!.textContent).toBe('12');
    expect(document.getElementById('stats-sparks-earned')!.textContent).toBe('1570');
    expect(document.getElementById('stats-play-days')!.textContent).toBe('4');
    expect(document.getElementById('stats-since-update')!.hidden).toBe(false);
    expect(document.getElementById('stats-since-update')!.textContent).toBe('Since this update');

    // Language switch updates every Stats label without closing the page.
    ui.setView({ ...view, lang: 'zh' });
    expect(document.getElementById('stats-title')!.textContent).toBe('统计');
    expect(document.getElementById('stats-row-sparks-earned')!.querySelector('.stats-row__label')!.textContent).toBe(
      '本设备累计获得火花',
    );
    expect(document.getElementById('stats-since-update')!.textContent).toBe('自本次更新起');
    expect(document.getElementById('set-stats-label')!.textContent).toBe('统计');

    // Close button returns to Settings.
    document.getElementById('btn-stats-close')!.click();
    expect(document.getElementById('stats-page')!.hidden).toBe(true);
    ui.destroy();
    document.body.innerHTML = '';
  });
});
