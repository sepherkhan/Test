import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEYS } from '../src/game/config';
import { emptySeasonState } from '../src/game/season';
import {
  SEASON_HISTORY_KEYS,
  claimSeasonHistory,
  cleanupExpiredSeasonClaims,
  readSeasonClaimEntry,
  readSeasonClaimsMap,
  readSeasonHistory,
  resetHistoryForNewSeason,
  rolloverSeasonHistory,
  writeSeasonClaimsMap,
} from '../src/game/seasonHistory';
import { defaultSave, SaveStore, type SaveState } from '../src/game/save';
import { SeasonUI } from '../src/ui/season';

const S1_START = Date.parse('2027-01-05T00:00:00+08:00');
const MID_S1 = Date.parse('2027-01-20T12:00:00+08:00');
const S2_START = Date.parse('2027-02-02T00:00:00+08:00');
const S1_GRACE_END = Date.parse('2027-02-09T00:00:00+08:00');
const MID_S2 = Date.parse('2027-02-20T12:00:00+08:00');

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
    archive: window.localStorage.getItem(SEASON_HISTORY_KEYS.archive),
  };
}

beforeEach(() => {
  window.localStorage.clear();
  document.body.innerHTML = '';
});

afterEach(() => {
  document.body.innerHTML = '';
});

describe('season history + claim map keys', () => {
  it('uses the exact nd.st.* key names and never writes them on a fresh save', () => {
    expect(SEASON_HISTORY_KEYS).toEqual({
      seasons: 'nd.st.seasons',
      seasonClaims: 'nd.st.seasonClaims',
      seasonBest: 'nd.st.seasonBest',
      archive: 'nd.st.archive',
    });
    const store = new SaveStore();
    expect(historyKeys()).toEqual({ seasons: null, seasonClaims: null, seasonBest: null, archive: null });
    const out = store.openSeason(MID_S1);
    expect(out).toMatchObject({ rolled: false, initialized: true });
    expect(historyKeys()).toEqual({ seasons: null, seasonClaims: null, seasonBest: null, archive: null });
    expect(readSeasonHistory()).toEqual({ seasons: 0, seasonClaims: 0, seasonBest: 0 });
    expect(readSeasonClaimsMap()).toEqual({});
  });

  it('reads old numeric season keys safely without rewriting them', () => {
    window.localStorage.setItem(SEASON_HISTORY_KEYS.seasons, '2');
    window.localStorage.setItem(SEASON_HISTORY_KEYS.seasonBest, '5');
    window.localStorage.setItem(SEASON_HISTORY_KEYS.seasonClaims, '7');
    expect(readSeasonHistory()).toEqual({ seasons: 2, seasonClaims: 7, seasonBest: 5 });
    expect(readSeasonClaimsMap()).toEqual({});
    expect(window.localStorage.getItem(SEASON_HISTORY_KEYS.seasonClaims)).toBe('7');

    window.localStorage.setItem(SEASON_HISTORY_KEYS.seasonClaims, 'not-json');
    expect(readSeasonHistory().seasonClaims).toBe(0);
    expect(readSeasonClaimsMap()).toEqual({});
  });

  it('writes and reads the seasonClaims map in season-id order and drops invalid tiers', () => {
    writeSeasonClaimsMap({
      '2': { points: 600, claimed: [600, 50, 50] },
      '1': { points: 1600, claimed: [1600, 300, 999 as number] },
    });
    const raw = window.localStorage.getItem(SEASON_HISTORY_KEYS.seasonClaims) || '';
    expect(JSON.parse(raw)).toEqual({
      '1': { points: 1600, claimed: [300, 1600] },
      '2': { points: 600, claimed: [50, 600] },
    });
    expect(readSeasonClaimEntry(1)).toEqual({ points: 1600, claimed: [300, 1600] });
    expect(readSeasonHistory().seasonClaims).toBe(4);
  });

  it('resets seasons and seasonBest fresh for S2 and starts a new S2 claim map', () => {
    seedSave({
      season: { id: 1, points: 700, best: 500, claimed: [50, 150], rollover: null },
    });
    window.localStorage.setItem(SEASON_HISTORY_KEYS.seasons, '1');
    window.localStorage.setItem(SEASON_HISTORY_KEYS.seasonBest, '4');
    const store = new SaveStore();
    expect(store.openSeason(S2_START)).toMatchObject({ rolled: true, paid: 0 });
    expect(window.localStorage.getItem(SEASON_HISTORY_KEYS.seasons)).toBe('0');
    expect(window.localStorage.getItem(SEASON_HISTORY_KEYS.seasonBest)).toBe('0');
    expect(readSeasonClaimsMap()).toEqual({
      '1': { points: 700, claimed: [50, 150] },
      '2': { points: 0, claimed: [] },
    });
    expect(store.current.season).toEqual(emptySeasonState(2));

    // S1 map entry stays through grace, then is removed at grace expiry.
    expect(store.openSeason(S1_GRACE_END - 1)).toMatchObject({ rolled: false, changed: false });
    expect(readSeasonClaimsMap()['1']).toEqual({ points: 700, claimed: [50, 150] });
    expect(store.openSeason(S1_GRACE_END)).toMatchObject({ rolled: false, changed: false });
    expect(readSeasonClaimsMap()['1']).toBeUndefined();
    expect(readSeasonClaimsMap()['2']).toEqual({ points: 0, claimed: [] });
  });

  it('keeps a claimed S1 entry and blocks a second claim during grace, updates fresh S2 best on S2 claims', () => {
    seedSave({ season: { id: 1, points: 1600, best: 1600, claimed: [], rollover: null } });
    const store = new SaveStore();
    store.openSeason(MID_S1);
    expect(store.claimSeasonTier(1600, MID_S1)).toMatchObject({ ok: true, sparks: 330 });
    expect(readSeasonClaimEntry(1)).toEqual({ points: 1600, claimed: [1600] });
    expect(window.localStorage.getItem(SEASON_HISTORY_KEYS.seasonBest)).toBe('1');

    expect(store.openSeason(S2_START)).toMatchObject({ rolled: true });
    expect(window.localStorage.getItem(SEASON_HISTORY_KEYS.seasonBest)).toBe('0');
    expect(store.claimSeasonTier(1600, S2_START + 1000, 1)).toMatchObject({ ok: false, reason: 'already', sparks: 0 });
    expect(readSeasonClaimEntry(1)?.claimed).toEqual([1600]);

    store.addSeasonPlay(320, MID_S2);
    expect(store.claimSeasonTier(50, MID_S2)).toMatchObject({ ok: true, sparks: 40 });
    expect(store.claimSeasonTier(150, MID_S2)).toMatchObject({ ok: true, sparks: 60 });
    expect(readSeasonClaimEntry(2)).toEqual({ points: 320, claimed: [50, 150] });
    expect(window.localStorage.getItem(SEASON_HISTORY_KEYS.seasonBest)).toBe('2');
    expect(window.localStorage.getItem(SEASON_HISTORY_KEYS.seasons)).toBe('0');
  });

  it('pure reset helper keeps grace entries only before grace end and clears others', () => {
    writeSeasonClaimsMap({ '6': { points: 10, claimed: [] } });
    resetHistoryForNewSeason(
      { id: 1, points: 300, best: 300, claimed: [50, 150, 300], rollover: null },
      2,
      S2_START,
    );
    expect(readSeasonClaimsMap()).toEqual({
      '1': { points: 300, claimed: [50, 150, 300] },
      '2': { points: 0, claimed: [] },
    });
    expect(cleanupExpiredSeasonClaims(2, S2_START + 1000)).toBe(false);
    expect(cleanupExpiredSeasonClaims(2, S1_GRACE_END)).toBe(true);
    expect(readSeasonClaimsMap()).toEqual({ '2': { points: 0, claimed: [] } });
  });

  it('pure legacy helpers stay readable', () => {
    const base = { seasons: 2, seasonClaims: 7, seasonBest: 5 };
    expect(rolloverSeasonHistory(base, emptySeasonState())).toEqual(base);
    expect(
      rolloverSeasonHistory(base, { id: 1, points: 350, best: 350, claimed: [50, 150, 300], rollover: null }),
    ).toEqual({ seasons: 3, seasonClaims: 7, seasonBest: 5 });
    expect(claimSeasonHistory(base)).toEqual({ seasons: 2, seasonClaims: 8, seasonBest: 5 });
  });
});

describe('season history UI and guards', () => {
  function markup(): string {
    return HTML.slice(HTML.indexOf('<section id="screen-season"'), HTML.indexOf('<!-- Skins shop -->'));
  }

  it('renders the four exact EN + zh history lines and reads only', () => {
    document.body.innerHTML = markup();
    const ui = new SeasonUI({ onClaim: vi.fn(), onBack: vi.fn() });
    ui.render(
      { id: 2, points: 0, best: 0, claimed: [], rollover: null },
      MID_S2,
      { seasons: 0, seasonClaims: 8, seasonBest: 5 },
      { '2': { points: 0, claimed: [] } },
    );
    expect(document.getElementById('season-history-seasons-en')?.textContent).toBe('Seasons played 0');
    expect(document.getElementById('season-history-seasons-zh')?.textContent).toBe('已参与赛季 0');
    expect(document.getElementById('season-history-claims-en')?.textContent).toBe('Tiers claimed 8');
    expect(document.getElementById('season-history-claims-zh')?.textContent).toBe('已领取等级 8');
    expect(document.getElementById('season-history-best-en')?.textContent).toBe('Best season 5 tiers');
    expect(document.getElementById('season-history-best-zh')?.textContent).toBe('最佳赛季 5 档');
    expect(document.getElementById('season-history-local-en')?.textContent).toBe('Season history is saved on this device');
    expect(document.getElementById('season-history-local-zh')?.textContent).toBe('赛季记录只保存在本设备');
    expect(historyKeys()).toEqual({ seasons: null, seasonClaims: null, seasonBest: null, archive: null });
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

  it('has no new clock, push call or automatic tier payment tied to the map keys', () => {
    expect(HISTORY_SOURCE).not.toMatch(/setInterval|setTimeout|Date\.now|requestAnimationFrame/);
    expect(HISTORY_SOURCE).not.toMatch(/Notification|serviceWorker|\.push\(/i);
    expect(HISTORY_SOURCE).not.toMatch(/sparks|payout|credit|reward/i);
    expect(SEASON_UI_SOURCE).not.toMatch(/localStorage\.setItem|localStorage\.removeItem/);
    expect(SEASON_UI_SOURCE).toContain('readSeasonClaimsMap');
    expect(GAME_SOURCE).toContain('readSeasonHistory()');
  });
});
