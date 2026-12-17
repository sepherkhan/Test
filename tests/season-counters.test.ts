import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEYS } from '../src/game/config';
import { SEASON_LENGTH_MS, SEASON_UTC8_OFFSET_MS } from '../src/game/season';
import {
  SEASON_HISTORY_KEYS,
  claimSeasonHistory,
  readSeasonHistory,
  rolloverSeasonHistory,
} from '../src/game/seasonHistory';
import { defaultSave, SaveStore, type SaveState } from '../src/game/save';
import { SeasonUI } from '../src/ui/season';

const START = Date.parse('2026-01-05T00:00:00+08:00');
const ONE_DAY = 86_400_000;
const S1 = START + 10 * ONE_DAY;
const S2 = START + SEASON_LENGTH_MS + 10 * ONE_DAY;
const S3 = START + 2 * SEASON_LENGTH_MS + 10 * ONE_DAY;

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS = readFileSync(path.join(ROOT, 'src/style.css'), 'utf8');
const HISTORY_SOURCE = readFileSync(path.join(ROOT, 'src/game/seasonHistory.ts'), 'utf8');
const SEASON_UI_SOURCE = readFileSync(path.join(ROOT, 'src/ui/season.ts'), 'utf8');
const GAME_SOURCE = readFileSync(path.join(ROOT, 'src/game/game.ts'), 'utf8');

function seedSave(overrides: Partial<SaveState>): void {
  window.localStorage.setItem(STORAGE_KEYS.save, JSON.stringify({ ...defaultSave(), ...overrides }));
}

function historyKeys(): Record<string, string | null> {
  return {
    seasons: window.localStorage.getItem(SEASON_HISTORY_KEYS.seasons),
    seasonClaims: window.localStorage.getItem(SEASON_HISTORY_KEYS.seasonClaims),
    seasonBest: window.localStorage.getItem(SEASON_HISTORY_KEYS.seasonBest),
  };
}

beforeEach(() => {
  window.localStorage.clear();
  document.body.innerHTML = '';
});

afterEach(() => {
  document.body.innerHTML = '';
});

describe('season history counters: fresh save and no backfill', () => {
  it('uses the exact nd.st.* key names and never writes them on a fresh save', () => {
    expect(SEASON_HISTORY_KEYS).toEqual({
      seasons: 'nd.st.seasons',
      seasonClaims: 'nd.st.seasonClaims',
      seasonBest: 'nd.st.seasonBest',
    });
    const store = new SaveStore();
    expect(historyKeys()).toEqual({ seasons: null, seasonClaims: null, seasonBest: null });
    const out = store.openSeason(S1);
    expect(out.rolled).toBe(false);
    expect(out.initialized).toBe(true);
    expect(historyKeys()).toEqual({ seasons: null, seasonClaims: null, seasonBest: null });
    expect(readSeasonHistory()).toEqual({ seasons: 0, seasonClaims: 0, seasonBest: 0 });
  });

  it('does not backfill counters from an existing save with season points or claims', () => {
    seedSave({ season: { id: 1, points: 300, best: 300, claimed: [50, 150, 300], rollover: null } });
    const store = new SaveStore();
    expect(historyKeys()).toEqual({ seasons: null, seasonClaims: null, seasonBest: null });
    expect(store.current.season.claimed).toEqual([50, 150, 300]);
    const out = store.openSeason(S1);
    expect(out.rolled).toBe(false);
    expect(historyKeys()).toEqual({ seasons: null, seasonClaims: null, seasonBest: null });
  });
});

describe('season history counters: real rollover and claims', () => {
  it('rollover test: points in season 1, none in season 2 -> seasons = 1 after rollover 2', () => {
    seedSave({ season: { id: 1, points: 120, best: 120, claimed: [50], rollover: null } });
    const store = new SaveStore();
    const r2 = store.openSeason(S2);
    expect(r2.rolled).toBe(true);
    expect(readSeasonHistory().seasons).toBe(1);
    expect(window.localStorage.getItem(SEASON_HISTORY_KEYS.seasons)).toBe('1');
    // Season 2 has no points. Opening Season 3 rolls it over but adds nothing.
    const r3 = store.openSeason(S3);
    expect(r3.rolled).toBe(true);
    expect(readSeasonHistory().seasons).toBe(1);
  });

  it('claim test: 3 tiers in season 1 and 5 in season 2 -> seasonClaims = 8, seasonBest = 5', () => {
    seedSave({ season: { id: 1, points: 300, best: 300, claimed: [], rollover: null } });
    const store = new SaveStore();
    store.openSeason(S1);
    for (const tier of [50, 150, 300]) {
      expect(store.claimSeasonTier(tier, S1).ok).toBe(true);
    }
    expect(readSeasonHistory().seasonClaims).toBe(3);
    expect(readSeasonHistory().seasonBest).toBe(0);

    // Rollover 1 -> 2: season 1 was played in, with 3 tiers claimed.
    expect(store.openSeason(S2).rolled).toBe(true);
    expect(readSeasonHistory()).toEqual({ seasons: 1, seasonClaims: 3, seasonBest: 3 });

    // Season 2: earn 1000 points and claim 5 tiers.
    store.addSeasonPlay(1000, S2);
    for (const tier of [50, 150, 300, 600, 1000]) {
      expect(store.claimSeasonTier(tier, S2).ok).toBe(true);
    }
    expect(readSeasonHistory().seasonClaims).toBe(8);

    // Rollover 2 -> 3: best becomes 5, never goes down.
    expect(store.openSeason(S3).rolled).toBe(true);
    const history = readSeasonHistory();
    expect(history.seasonClaims).toBe(8);
    expect(history.seasonBest).toBe(5);
    expect(history.seasons).toBe(2);
    expect(window.localStorage.getItem(SEASON_HISTORY_KEYS.seasonClaims)).toBe('8');
    expect(window.localStorage.getItem(SEASON_HISTORY_KEYS.seasonBest)).toBe('5');
  });

  it('counts only successful claims and never counts duplicate or invalid tries', () => {
    seedSave({ season: { id: 1, points: 300, best: 300, claimed: [], rollover: null } });
    const store = new SaveStore();
    store.openSeason(S1);
    expect(store.claimSeasonTier(50, S1).ok).toBe(true);
    expect(readSeasonHistory().seasonClaims).toBe(1);
    expect(store.claimSeasonTier(50, S1)).toMatchObject({ ok: false, reason: 'already' });
    expect(store.claimSeasonTier(600, S1)).toMatchObject({ ok: false, reason: 'not_ready' });
    expect(store.claimSeasonTier(999, S1)).toMatchObject({ ok: false, reason: 'invalid' });
    expect(readSeasonHistory().seasonClaims).toBe(1);
    const reloaded = new SaveStore();
    expect(reloaded.claimSeasonTier(50, S1)).toMatchObject({ ok: false, reason: 'already' });
    expect(readSeasonHistory().seasonClaims).toBe(1);
    expect(reloaded.claimSeasonTier(150, S1).ok).toBe(true);
    expect(readSeasonHistory().seasonClaims).toBe(2);
  });

  it('rollover counts auto-claimed tiers already paid, without double counting manual claims', () => {
    seedSave({ season: { id: 1, points: 700, best: 700, claimed: [50], rollover: null } });
    const store = new SaveStore();
    // 700 points reaches 4 tiers (50/150/300/600). Only 50 was claimed manually.
    // The rollover auto-claims the other 3 and pays them once.
    expect(store.openSeason(S2)).toMatchObject({ rolled: true, paid: 310 });
    const history = readSeasonHistory();
    expect(history.seasons).toBe(1);
    expect(history.seasonClaims).toBe(3);
    expect(history.seasonBest).toBe(4);
    // A second open and a reload are idempotent.
    store.openSeason(S2);
    new SaveStore().openSeason(S2);
    expect(readSeasonHistory()).toEqual({ seasons: 1, seasonClaims: 3, seasonBest: 4 });
  });

  it('pure helpers keep seasonBest max and handle a missing/zero stored season', () => {
    const base = { seasons: 2, seasonClaims: 7, seasonBest: 5 };
    expect(rolloverSeasonHistory(base, { id: 0, points: 0, best: 0, claimed: [], rollover: null })).toEqual(base);
    expect(
      rolloverSeasonHistory(base, { id: 1, points: 0, best: 0, claimed: [], rollover: null }),
    ).toEqual(base);
    expect(
      rolloverSeasonHistory(base, { id: 1, points: 350, best: 350, claimed: [50, 150, 300], rollover: null }),
    ).toEqual({ seasons: 3, seasonClaims: 7, seasonBest: 5 });
    expect(claimSeasonHistory(base)).toEqual({ seasons: 2, seasonClaims: 8, seasonBest: 5 });
  });
});

describe('season history UI and guards', () => {
  const MARKUP = `
    <button id="season-name-en"></button><button id="season-name-zh"></button>
    <p id="season-day-en"></p><p id="season-day-zh"></p>
    <b id="season-points-en"></b><span id="season-points-zh"></span>
    <span id="season-best-en"></span><span id="season-best-zh"></span>
    <div id="season-rollover" hidden><span id="season-rollover-en"></span><span id="season-rollover-zh"></span></div>
    <span id="season-next-en"></span><span id="season-next-zh"></span>
    <div id="season-bar" role="progressbar"><i id="season-bar-fill"></i></div>
    <ul id="season-list"></ul>
    <span id="season-history-seasons-en"></span><span id="season-history-seasons-zh"></span>
    <span id="season-history-claims-en"></span><span id="season-history-claims-zh"></span>
    <span id="season-history-best-en"></span><span id="season-history-best-zh"></span>
    <span id="season-history-local-en"></span><span id="season-history-local-zh"></span>
    <p id="season-status" role="status" aria-live="polite"></p>
    <button id="btn-season-close" type="button"></button>
    <button id="btn-season-back" type="button"></button>`;

  it('renders the four exact EN + zh strings from the counters', () => {
    document.body.innerHTML = MARKUP;
    const ui = new SeasonUI({ onClaim: vi.fn(), onBack: vi.fn() });
    ui.render(
      { id: 2, points: 0, best: 0, claimed: [], rollover: null },
      S2,
      { seasons: 2, seasonClaims: 8, seasonBest: 5 },
    );
    expect(document.getElementById('season-history-seasons-en')?.textContent).toBe('Seasons played 2');
    expect(document.getElementById('season-history-seasons-zh')?.textContent).toBe('已参与赛季 2');
    expect(document.getElementById('season-history-claims-en')?.textContent).toBe('Tiers claimed 8');
    expect(document.getElementById('season-history-claims-zh')?.textContent).toBe('已领取等级 8');
    expect(document.getElementById('season-history-best-en')?.textContent).toBe('Best season 5 tiers');
    expect(document.getElementById('season-history-best-zh')?.textContent).toBe('最佳赛季 5 档');
    expect(document.getElementById('season-history-local-en')?.textContent).toBe('Season history is saved on this device');
    expect(document.getElementById('season-history-local-zh')?.textContent).toBe('赛季记录只保存在本设备');
    // UI reads only: local storage remains untouched by rendering.
    expect(historyKeys()).toEqual({ seasons: null, seasonClaims: null, seasonBest: null });
    ui.destroy();
  });

  it('adds the history lines to the Season screen markup with static calm CSS', () => {
    const seasonHtml = HTML.slice(HTML.indexOf('id="screen-season"'), HTML.indexOf('id="screen-shop"'));
    expect(seasonHtml).toContain('Seasons played 0');
    expect(seasonHtml).toContain('已参与赛季 0');
    expect(seasonHtml).toContain('Tiers claimed 0');
    expect(seasonHtml).toContain('已领取等级 0');
    expect(seasonHtml).toContain('Best season 0 tiers');
    expect(seasonHtml).toContain('最佳赛季 0 档');
    expect(seasonHtml).toContain('Season history is saved on this device');
    expect(seasonHtml).toContain('赛季记录只保存在本设备');
    expect(seasonHtml).not.toMatch(/countdown|timer|tick|clock|setInterval|setTimeout/i);
    const marker = CSS.indexOf('SEASON TRACK (calm static screen');
    const block = CSS.slice(CSS.lastIndexOf('/*', marker));
    expect(block).toContain('.season-history');
    expect(block).toContain('overflow-wrap: anywhere');
    expect(block).toContain('flex-wrap: wrap');
    expect(block).not.toContain('@keyframes');
  });

  it('has no new clock, push call or reward tied to the counter keys', () => {
    expect(HISTORY_SOURCE).not.toMatch(/setInterval|setTimeout|Date\.now|requestAnimationFrame/);
    expect(HISTORY_SOURCE).not.toMatch(/Notification|serviceWorker|\.push\(/i);
    expect(HISTORY_SOURCE).not.toMatch(/sparks|payout|credit|reward/i);
    // UI only reads; it never writes the three keys.
    expect(SEASON_UI_SOURCE).not.toContain('recordSeason');
    expect(SEASON_UI_SOURCE).not.toContain('nd.st.');
    expect(SEASON_UI_SOURCE).not.toMatch(/localStorage\.setItem|localStorage\.removeItem/);
    // The game passes a read-only snapshot to the Season screen.
    expect(GAME_SOURCE).toContain('readSeasonHistory()');
  });
});
