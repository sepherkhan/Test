import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEYS } from '../src/game/config';
import { SAVE_VERSION, defaultSave, SaveStore, type SaveState } from '../src/game/save';
import {
  SEASON_HISTORY_KEYS,
  readSeasonArchive,
  readSeasonClaimsMap,
  writeSeasonArchiveMap,
} from '../src/game/seasonHistory';
import { SeasonUI } from '../src/ui/season';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS = readFileSync(path.join(ROOT, 'src/style.css'), 'utf8');
const HISTORY_SOURCE = readFileSync(path.join(ROOT, 'src/game/seasonHistory.ts'), 'utf8');
const UI_SOURCE = readFileSync(path.join(ROOT, 'src/ui/season.ts'), 'utf8');

const TZ = '+08:00';
const MID_S1 = Date.parse(`2027-01-20T12:00:00${TZ}`);
const S2_START = Date.parse(`2027-02-02T00:00:00${TZ}`);
const S1_GRACE_END = Date.parse(`2027-02-09T00:00:00${TZ}`);
const MID_S2 = Date.parse(`2027-02-20T12:00:00${TZ}`);

const EARNED_EN = 'Season 1: First Light · Badge earned';
const EARNED_ZH = '第 1 赛季：霓虹初光 · 已获得徽章';
const NONE_EN = 'Season 1: First Light · No badge';
const NONE_ZH = '第 1 赛季：霓虹初光 · 未获得徽章';

let activeUI: SeasonUI | null = null;

function seedSave(overrides: Partial<SaveState>): void {
  window.localStorage.setItem(STORAGE_KEYS.save, JSON.stringify({ ...defaultSave(), ...overrides }));
}

function seasonMarkup(): string {
  return HTML.slice(HTML.indexOf('<section id="screen-season"'), HTML.indexOf('<!-- Skins shop -->'));
}

function mountSeasonUI(): SeasonUI {
  document.body.innerHTML = seasonMarkup();
  activeUI = new SeasonUI({ onClaim: vi.fn(), onBack: vi.fn() });
  return activeUI;
}

function archiveRowTexts(): Array<{ en: string; zh: string }> {
  return Array.from(document.querySelectorAll('#season-archive-list .season-archive__row')).map((li) => ({
    en: (li.querySelector('.season-archive__en')?.textContent || '').trim(),
    zh: (li.querySelector('.season-archive__zh')?.textContent || '').trim(),
  }));
}

beforeEach(() => {
  window.localStorage.clear();
  document.body.innerHTML = '';
  activeUI = null;
});

afterEach(() => {
  activeUI?.destroy();
  activeUI = null;
  document.body.innerHTML = '';
});

describe('SEASON ARCHIVE storage and lifecycle', () => {
  it('keeps SAVE_VERSION at 3 and loads a v2 save (with backup compat) without losing progress', () => {
    expect(SAVE_VERSION).toBe(3);
    const legacy = { ...defaultSave(), v: 2, sparks: 4321, best: 9876, owned: ['ship-starhopper'] };
    window.localStorage.setItem(STORAGE_KEYS.save, JSON.stringify(legacy));
    window.localStorage.setItem(STORAGE_KEYS.saveBackup, JSON.stringify(legacy));
    const store = new SaveStore();
    expect(store.current.v).toBe(3);
    expect(store.current.sparks).toBe(4321);
    expect(store.current.best).toBe(9876);
    expect(store.current.owned).toContain('ship-starhopper');
  });

  it('writes no archive before grace ends: no nd.st.archive key and no archive row', () => {
    seedSave({ season: { id: 1, points: 1600, best: 1600, claimed: [50, 150, 300, 600, 1000, 1600], rollover: null } });
    const store = new SaveStore();
    expect(store.openSeason(S2_START)).toMatchObject({ rolled: true });
    expect(window.localStorage.getItem(SEASON_HISTORY_KEYS.archive)).toBeNull();
    expect(readSeasonClaimsMap()['1']).toMatchObject({ points: 1600 });
    expect(store.openSeason(S1_GRACE_END - 1)).toMatchObject({ rolled: false, changed: false });
    expect(window.localStorage.getItem(SEASON_HISTORY_KEYS.archive)).toBeNull();
    expect(readSeasonArchive()).toEqual({});

    const ui = mountSeasonUI();
    ui.render(store.current.season, S1_GRACE_END - 1);
    expect(document.getElementById('season-archive')?.hidden).toBe(true);
    expect(archiveRowTexts()).toHaveLength(0);
  });

  it('after grace ends with badge earned: earned row shows, old claim map drops, SPARKS and progress stay intact', () => {
    seedSave({
      sparks: 1234,
      sparksAt: 50,
      best: 12345,
      owned: ['ship-starhopper', 'animal-tabby-cat'],
      skin: 'animal-tabby-cat',
      skinAt: 40,
      theme: 'midnight',
      themeAt: 40,
      season: { id: 1, points: 1700, best: 900, claimed: [50, 150, 300, 600, 1000, 1600], rollover: null },
    });
    const store = new SaveStore();
    expect(store.openSeason(S2_START)).toMatchObject({ rolled: true });
    const keysBefore = new Set(Array.from({ length: window.localStorage.length }, (_, i) => window.localStorage.key(i) || ''));
    expect(store.openSeason(S1_GRACE_END)).toMatchObject({ rolled: false });
    const keysAfter = Array.from({ length: window.localStorage.length }, (_, i) => window.localStorage.key(i) || '');
    const addedKeys = keysAfter.filter((key) => !keysBefore.has(key));
    expect(addedKeys).toEqual([SEASON_HISTORY_KEYS.archive]);
    expect(SEASON_HISTORY_KEYS.archive).toBe('nd.st.archive');

    const raw = window.localStorage.getItem(SEASON_HISTORY_KEYS.archive);
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw || '{}');
    expect(parsed['1']).toMatchObject({
      id: 1,
      titleEn: 'First Light',
      titleZh: '霓虹初光',
      points: 1700,
      badge: true,
      badgeEarned: true,
    });
    expect(parsed['1'].claimed).toEqual([50, 150, 300, 600, 1000, 1600]);
    expect(readSeasonClaimsMap()['1']).toBeUndefined();
    expect(readSeasonClaimsMap()['2']).toEqual({ points: 0, claimed: [] });

    const save = store.current;
    expect(save.sparks).toBe(1234);
    expect(save.best).toBe(12345);
    expect(save.owned).toEqual(expect.arrayContaining(['ship-starhopper', 'animal-tabby-cat']));
    expect(save.skin).toBe('animal-tabby-cat');
    expect(save.theme).toBe('midnight');
    expect(save.season.id).toBe(2);
    expect(save.season.points).toBe(0);

    const ui = mountSeasonUI();
    ui.render(store.current.season, S1_GRACE_END);
    const wrap = document.getElementById('season-archive') as HTMLElement;
    expect(wrap.hidden).toBe(false);
    expect(archiveRowTexts()).toEqual([{ en: EARNED_EN, zh: EARNED_ZH }]);
    expect(wrap.querySelectorAll('button').length).toBe(0);
    expect(wrap.textContent).not.toMatch(/countdown|timer|expires|days left|remaining/i);
    expect(document.querySelectorAll('#season-archive-list .season-archive__row')).toHaveLength(1);
  });

  it('archives directly on a clock jump past grace and drops the old claim map', () => {
    seedSave({ season: { id: 1, points: 1600, best: 1600, claimed: [50, 150, 300, 600, 1000, 1600], rollover: null } });
    const store = new SaveStore();
    expect(store.openSeason(S1_GRACE_END + 1000)).toMatchObject({ rolled: true });
    expect(readSeasonArchive()['1']).toMatchObject({ id: 1, badgeEarned: true });
    expect(readSeasonClaimsMap()['1']).toBeUndefined();
    expect(readSeasonClaimsMap()['2']).toEqual({ points: 0, claimed: [] });
    expect(store.current.sparks).toBe(defaultSave().sparks);
  });

  it('after grace ends without badge: not-earned row shows', () => {
    seedSave({
      sparks: 500,
      season: { id: 1, points: 700, best: 300, claimed: [50, 150], rollover: null },
    });
    const store = new SaveStore();
    expect(store.openSeason(S2_START)).toMatchObject({ rolled: true });
    expect(readSeasonArchive()).toEqual({});
    expect(store.openSeason(S1_GRACE_END)).toMatchObject({ rolled: false });
    expect(readSeasonClaimsMap()['1']).toBeUndefined();
    expect(readSeasonArchive()['1']).toMatchObject({
      id: 1,
      points: 700,
      badge: false,
      badgeEarned: false,
    });
    const ui = mountSeasonUI();
    ui.render(store.current.season, S1_GRACE_END);
    expect(document.getElementById('season-archive')?.hidden).toBe(false);
    expect(archiveRowTexts()).toEqual([{ en: NONE_EN, zh: NONE_ZH }]);
  });

  it('archive survives reload: fresh store and fresh UI read the same saved rows', () => {
    seedSave({
      sparks: 900,
      season: { id: 1, points: 1700, best: 900, claimed: [50, 150, 300, 600, 1000, 1600], rollover: null },
    });
    const first = new SaveStore();
    first.openSeason(S2_START);
    first.openSeason(S1_GRACE_END);
    expect(readSeasonArchive()['1']?.badgeEarned).toBe(true);

    // Simulate a reload: new store, new UI, archive read only from localStorage.
    const reloaded = new SaveStore();
    expect(reloaded.openSeason(MID_S2)).toMatchObject({ rolled: false });
    expect(reloaded.current.sparks).toBe(900);
    const ui = mountSeasonUI();
    ui.render(reloaded.current.season, MID_S2);
    expect(document.getElementById('season-archive')?.hidden).toBe(false);
    expect(archiveRowTexts()).toEqual([{ en: EARNED_EN, zh: EARNED_ZH }]);
    expect(window.localStorage.getItem(SEASON_HISTORY_KEYS.archive)).not.toBeNull();
  });

  it('empty archive hides the section on a fresh save and creates no archive key', () => {
    seedSave({ season: { id: 1, points: 250, best: 250, claimed: [50, 150], rollover: null } });
    const store = new SaveStore();
    store.openSeason(MID_S1);
    const ui = mountSeasonUI();
    ui.render(store.current.season, MID_S1);
    const wrap = document.getElementById('season-archive') as HTMLElement;
    expect(wrap.hidden).toBe(true);
    expect(archiveRowTexts()).toHaveLength(0);
    expect(window.localStorage.getItem(SEASON_HISTORY_KEYS.archive)).toBeNull();
    expect(readSeasonArchive()).toEqual({});
  });

  it('shows one plain-text row per finished season, newest first', () => {
    seedSave({ season: { id: 1, points: 1700, best: 900, claimed: [50, 150, 300, 600, 1000, 1600], rollover: null } });
    const store = new SaveStore();
    store.openSeason(S2_START);
    store.openSeason(S1_GRACE_END);
    writeSeasonArchiveMap({
      ...readSeasonArchive(),
      '1': { ...readSeasonArchive()['1'], id: 1 },
    });
    window.localStorage.setItem(
      SEASON_HISTORY_KEYS.archive,
      JSON.stringify({
        '1': {
          id: 1,
          titleEn: 'First Light',
          titleZh: '霓虹初光',
          points: 1700,
          best: 1700,
          claimed: [50, 150, 300, 600, 1000, 1600],
          badge: true,
          badgeEarned: true,
        },
        '2': {
          id: 2,
          titleEn: 'Deep Tide',
          titleZh: '霓虹潮汐',
          points: 620,
          best: 620,
          claimed: [50, 150],
          badge: false,
          badgeEarned: false,
        },
      }),
    );
    const ui = mountSeasonUI();
    ui.render(store.current.season, MID_S2);
    const ids = Array.from(document.querySelectorAll<HTMLLIElement>('#season-archive-list .season-archive__row')).map(
      (li) => li.dataset.seasonId,
    );
    expect(ids).toEqual(['2', '1']);
    expect(archiveRowTexts()).toEqual([
      { en: 'Season 2: Deep Tide · No badge', zh: '第 2 赛季：霓虹潮汐 · 未获得徽章' },
      { en: EARNED_EN, zh: EARNED_ZH },
    ]);
  });

  it('archive markup and CSS stay plain, wrap at Large text, and carry no buttons, red or timer copy', () => {
    const start = HTML.indexOf('<section id="season-archive"');
    const archiveHtml = HTML.slice(start, HTML.indexOf('</section>', start) + '</section>'.length);
    expect(archiveHtml.length).toBeGreaterThan(50);
    expect(archiveHtml).not.toContain('<button');
    expect(archiveHtml).not.toMatch(/countdown|timer|tick|clock|setInterval|setTimeout/i);
    expect(HTML.indexOf('id="season-archive"')).toBeGreaterThan(HTML.indexOf('id="season-list"'));
    expect(HTML.indexOf('id="season-archive"')).toBeLessThan(HTML.indexOf('class="season-history"'));

    const marker = CSS.indexOf('SEASON TRACK (calm static screen');
    const block = CSS.slice(CSS.lastIndexOf('/*', marker));
    const archiveCss = block.slice(block.indexOf('.season-archive {'), block.indexOf('.season-history {'));
    expect(archiveCss).toContain('overflow-wrap: anywhere');
    expect(archiveCss).toContain('flex-wrap: wrap');
    expect(archiveCss).toContain('min-width: 0');
    expect(archiveCss).not.toMatch(/#(?:f[0-9a-f]{2}|e[0-9a-f]{2})[0-9a-f]{4}\b/i);
    expect(archiveCss).not.toMatch(/\bred\b|#(?:ff0000|f00)\b/i);
    expect(archiveCss).not.toMatch(/\b(?:animation|transition)\s*:/);
    expect(HISTORY_SOURCE).not.toMatch(/setInterval|setTimeout|Date\.now|requestAnimationFrame/);
    expect(HISTORY_SOURCE).not.toMatch(/Notification|serviceWorker|\.push\(/i);
    expect(UI_SOURCE).not.toMatch(/localStorage\.setItem|localStorage\.removeItem/);
    expect(UI_SOURCE).toContain('Badge earned');
    expect(UI_SOURCE).toContain('已获得徽章');
    expect(UI_SOURCE).toContain('No badge');
    expect(UI_SOURCE).toContain('未获得徽章');
  });
});
