import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { CRATES } from '../src/game/crates';
import { LOOT_COST } from '../src/game/loot';
import { STORAGE_KEYS } from '../src/game/config';
import { STRINGS, t } from '../src/game/strings';
import { STARTER_SKIN_ID } from '../src/game/skins';
import {
  NEXT_CRATE_COST,
  NEXT_CRATE_SAVE_KEY,
  NEXT_CRATE_TOTAL,
  nextCrateGap,
  nextCrateLine,
  readNextCrateInputs,
  readNextCrateLine,
  type ReadOnlyStorage,
} from '../src/game/nextCrateHelper';
import {
  COLLECTION_STORAGE_KEYS,
  CollectionUI,
  type CollectionUIHandlers,
  type CollectionViewState,
} from '../src/ui/collection';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS = readFileSync(path.join(ROOT, 'src/style.css'), 'utf8');
const HELPER_SOURCE = readFileSync(path.join(ROOT, 'src/game/nextCrateHelper.ts'), 'utf8');
const COLLECTION_SOURCE = readFileSync(path.join(ROOT, 'src/ui/collection.ts'), 'utf8');
const SECTION = HTML.slice(HTML.indexOf('<!-- SKIN COLLECTION -->'), HTML.indexOf('<!-- Leaderboard -->'));
const CSS_BLOCK = CSS.slice(
  CSS.indexOf('SKIN COLLECTION SCREEN (feature/collection-screen)'),
  CSS.indexOf('DAILY HUB (feature/daily-hub)'),
);
const NEXT_CSS = CSS_BLOCK.slice(CSS_BLOCK.indexOf('PASS K item 2: next-crate helper'), CSS_BLOCK.indexOf('.col-filters', CSS_BLOCK.indexOf('PASS K item 2: next-crate helper')));

function fakeStorage(raw: string | null): ReadOnlyStorage & { keys: string[] } {
  const keys: string[] = [];
  return {
    keys,
    getItem(key: string) {
      keys.push(key);
      return key === NEXT_CRATE_SAVE_KEY ? raw : null;
    },
  };
}

function seedSave(sparks: unknown, cratesOpened: unknown, extraStats: Record<string, unknown> = {}): string {
  return JSON.stringify({ v: 3, sparks, stats: { cratesOpened, ...extraStats } });
}

let ui: CollectionUI | null = null;
let handlers: CollectionUIHandlers;

function el<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`missing #${id}`);
  return found as T;
}

function state(overrides: Partial<CollectionViewState> = {}): CollectionViewState {
  return {
    owned: new Set([STARTER_SKIN_ID]),
    selected: STARTER_SKIN_ID,
    reduceMotion: false,
    calmPlay: false,
    locale: 'en',
    ...overrides,
  };
}

function mount(): CollectionUI {
  handlers = {
    onClose: vi.fn(),
    onEquip: vi.fn(),
    onOpenCollection: vi.fn(),
    onSound: vi.fn(),
  };
  ui = new CollectionUI(handlers);
  return ui;
}

function isRedHex(token: string): boolean {
  const hex = /^#([0-9a-f]{6})$/i.exec(token);
  if (!hex) return false;
  const h = hex[1];
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return r > 180 && g < 100 && b < 120;
}

beforeEach(() => {
  window.localStorage.clear();
  document.body.innerHTML = SECTION;
});

afterEach(() => {
  ui?.close();
  ui = null;
  document.body.innerHTML = '';
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe('PASS K next-crate helper: data and exact text', () => {
  it('uses the live totals: 41 crates, 50 SPARKS per crate, existing save key only', () => {
    expect(CRATES.length).toBe(41);
    expect(NEXT_CRATE_TOTAL).toBe(41);
    expect(LOOT_COST).toBe(50);
    expect(NEXT_CRATE_COST).toBe(50);
    expect(NEXT_CRATE_SAVE_KEY).toBe('neonDodge.save');
    expect(NEXT_CRATE_SAVE_KEY).toBe(STORAGE_KEYS.save);
    expect(COLLECTION_STORAGE_KEYS).toEqual({
      filter: 'nd.colFilter',
      crate: 'nd.colCrate',
      last: 'nd.colLast',
      fav: 'nd.col.fav',
    });
    // No new save key names for the helper.
    expect(Object.keys(STORAGE_KEYS).filter((k) => /next|helper/i.test(k))).toEqual([]);
    expect(HELPER_SOURCE).not.toMatch(/nd\.st\.next|nextCrate.*STORAGE|SAVE_VERSION/);
    expect(HELPER_SOURCE).toContain("STORAGE_KEYS.save");
    expect(HELPER_SOURCE).not.toMatch(/setItem|removeItem|localStorage\.clear/);
  });

  it('50 SPARKS or more shows the next crate number and Ready to open (EN)', () => {
    for (const [opened, sparks, next] of [
      [0, 50, 1],
      [4, 50, 5],
      [4, 75, 5],
      [40, 5000, 41],
    ] as const) {
      const line = nextCrateLine({ sparks, cratesOpened: opened }, 'en');
      expect(line, `${opened}/${sparks}`).not.toBeNull();
      expect(line!.ready).toBe(true);
      expect(line!.gap).toBe(0);
      expect(line!.next).toBe(next);
      expect(line!.text).toBe(`Next crate: ${next} of 41 · Ready to open`);
      expect(line!.label).toBe('Open Collection');
    }
  });

  it('under 50 SPARKS shows the exact gap; gap clamps to 0 and never goes negative', () => {
    const cases: Array<[number, number, number, string]> = [
      [0, 0, 50, 'Next crate: 1 of 41 · 50 SPARKS to go'],
      [4, 37, 13, 'Next crate: 5 of 41 · 13 SPARKS to go'],
      [40, 49, 1, 'Next crate: 41 of 41 · 1 SPARKS to go'],
    ];
    for (const [opened, sparks, gap, text] of cases) {
      const line = nextCrateLine({ sparks, cratesOpened: opened }, 'en');
      expect(line).not.toBeNull();
      expect(line!.ready).toBe(false);
      expect(line!.gap).toBe(gap);
      expect(line!.text).toBe(text);
    }
    // Clamp at 0 (never negative), and at the 50 cap for invalid/negative input.
    for (const sparks of [50, 51, 500, 1_000_000]) expect(nextCrateGap(sparks)).toBe(0);
    expect(nextCrateGap(-20)).toBe(50);
    expect(nextCrateGap(Number.NaN)).toBe(50);
    expect(nextCrateGap(Number.POSITIVE_INFINITY)).toBe(50);
    const negative = nextCrateLine({ sparks: -20, cratesOpened: 4 }, 'en');
    expect(negative).not.toBeNull();
    expect(negative!.gap).toBe(50);
    expect(negative!.text).toBe('Next crate: 5 of 41 · 50 SPARKS to go');
    expect(negative!.text).not.toMatch(/-\d/);
  });

  it('zh exact strings: ready, gap, and screen reader label', () => {
    const ready = nextCrateLine({ sparks: 50, cratesOpened: 4 }, 'zh');
    expect(ready).not.toBeNull();
    expect(ready!.text).toBe('下一个宝箱：第 5 个，共 41 个 · 可以开启');
    expect(ready!.label).toBe('打开图鉴');

    const gap = nextCrateLine({ sparks: 37, cratesOpened: 4 }, 'zh');
    expect(gap).not.toBeNull();
    expect(gap!.text).toBe('下一个宝箱：第 5 个，共 41 个 · 还差 13 火花');
    expect(gap!.label).toBe('打开图鉴');
    expect(STRINGS.en['col.next.label']).toBe('Open Collection');
    expect(STRINGS.zh['col.next.label']).toBe('打开图鉴');
    expect(t('col.next.ready', 'en')).toBe(' · Ready to open');
    expect(t('col.next.ready', 'zh')).toBe(' · 可以开启');
  });

  it('hides on missing or non-number inputs and hides when all 41 are opened', () => {
    for (const cratesOpened of [undefined, null, '', '4', Number.NaN, Number.POSITIVE_INFINITY, 2.5, -1, 41, 42]) {
      expect(nextCrateLine({ sparks: 50, cratesOpened }, 'en'), String(cratesOpened)).toBeNull();
    }
    for (const sparks of [undefined, null, '50', Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(nextCrateLine({ sparks, cratesOpened: 4 }, 'en'), String(sparks)).toBeNull();
    }
    // 40 opened is the last visible crate; 41 opened hides.
    expect(nextCrateLine({ sparks: 50, cratesOpened: 40 }, 'en')?.text).toBe('Next crate: 41 of 41 · Ready to open');
    expect(nextCrateLine({ sparks: 50, cratesOpened: 41 }, 'en')).toBeNull();
  });

  it('reads the existing save key read-only and handles missing/broken storage', () => {
    const store = fakeStorage(seedSave(37, 4));
    expect(readNextCrateInputs(store)).toEqual({ sparks: 37, cratesOpened: 4 });
    expect(store.keys).toEqual(['neonDodge.save']);
    expect(readNextCrateLine('en', store)?.text).toBe('Next crate: 5 of 41 · 13 SPARKS to go');
    expect(readNextCrateLine('zh', store)?.text).toBe('下一个宝箱：第 5 个，共 41 个 · 还差 13 火花');

    for (const raw of [null, '', '{bad', 'null', '[]', '{}', JSON.stringify({ sparks: 50 }), JSON.stringify({ sparks: 50, stats: [] })]) {
      const s = fakeStorage(raw);
      expect(readNextCrateLine('en', s), String(raw)).toBeNull();
      expect(s.keys).toEqual(['neonDodge.save']);
    }
    // Malformed values in a real save hide instead of faking a number.
    expect(readNextCrateLine('en', fakeStorage(JSON.stringify({ sparks: '50', stats: { cratesOpened: 4 } })))).toBeNull();
    expect(readNextCrateLine('en', fakeStorage(JSON.stringify({ sparks: 50, stats: { cratesOpened: '4' } })))).toBeNull();
    expect(readNextCrateLine('en', fakeStorage(JSON.stringify({ sparks: 50, stats: { cratesOpened: 41 } })))).toBeNull();
    expect(readNextCrateInputs()).toEqual({ sparks: undefined, cratesOpened: undefined });
  });
});

describe('PASS K next-crate helper: Collection header UI, tap, Calm/RM and colours', () => {
  it('is one line in the Collection header and shows the exact EN line', () => {
    const header = document.querySelector('#screen-collection .col-head')!;
    expect(header.querySelector('#collection-next-crate')).not.toBeNull();
    expect(header.querySelectorAll('#collection-next-crate').length).toBe(1);
    expect(SECTION).toContain('id="collection-next-crate"');
    expect(SECTION).toContain('class="col-next"');

    window.localStorage.setItem(
      'neonDodge.save',
      seedSave(37, 4, { runs: 10, sparksEarned: 500, cratesOpened: 4 }),
    );
    mount().open(state({ locale: 'en' }));
    const btn = el<HTMLButtonElement>('collection-next-crate');
    expect(btn.hidden).toBe(false);
    expect(btn.textContent).toBe('Next crate: 5 of 41 · 13 SPARKS to go');
    expect(btn.getAttribute('aria-label')).toBe('Open Collection');
    expect(btn.dataset.next).toBe('5');
    expect(btn.dataset.gap).toBe('13');
    expect(btn.dataset.ready).toBe('false');
    expect(ui!.debugInfo()).toMatchObject({
      nextCrateVisible: true,
      nextCrateNext: 5,
      nextCrateGap: 13,
      nextCrateReady: false,
      nextCrateText: 'Next crate: 5 of 41 · 13 SPARKS to go',
      nextCrateLabel: 'Open Collection',
    });
    // No percentage, progress bar, countdown or timer in the line.
    expect(btn.textContent).not.toMatch(/%|progress|timer|countdown|\d+:\d+/i);
    expect(btn.querySelector('progress, [role="progressbar"]')).toBeNull();
  });

  it('ready, under 50, zh, all 41 opened and missing save states', () => {
    window.localStorage.setItem('neonDodge.save', seedSave(50, 4));
    mount().open(state({ locale: 'en' }));
    let btn = el<HTMLButtonElement>('collection-next-crate');
    expect(btn.hidden).toBe(false);
    expect(btn.textContent).toBe('Next crate: 5 of 41 · Ready to open');
    expect(btn.dataset.ready).toBe('true');

    ui!.update(state({ locale: 'zh' }));
    expect(btn.textContent).toBe('下一个宝箱：第 5 个，共 41 个 · 可以开启');
    expect(btn.getAttribute('aria-label')).toBe('打开图鉴');

    window.localStorage.setItem('neonDodge.save', seedSave(37, 4));
    ui!.openExistingView();
    expect(btn.textContent).toBe('下一个宝箱：第 5 个，共 41 个 · 还差 13 火花');
    expect(btn.getAttribute('aria-label')).toBe('打开图鉴');

    ui!.update(state({ locale: 'en' }));
    expect(btn.textContent).toBe('Next crate: 5 of 41 · 13 SPARKS to go');

    window.localStorage.setItem('neonDodge.save', seedSave(500, 41));
    ui!.openExistingView();
    expect(btn.hidden).toBe(true);
    expect(btn.textContent).toBe('');
    expect(ui!.debugInfo().nextCrateVisible).toBe(false);

    window.localStorage.setItem('neonDodge.save', seedSave(37, '4'));
    ui!.openExistingView();
    expect(btn.hidden).toBe(true);

    window.localStorage.removeItem('neonDodge.save');
    ui!.openExistingView();
    expect(btn.hidden).toBe(true);
    expect(ui!.debugInfo().nextCrateVisible).toBe(false);
  });

  it('tap opens the existing Collection view only: no sound, no spend, no crate open, no storage write', () => {
    window.localStorage.setItem('neonDodge.save', seedSave(37, 4));
    mount().open(state({ locale: 'en' }));
    const before = window.localStorage.getItem('neonDodge.save');
    const spySet = vi.spyOn(Storage.prototype, 'setItem');
    const btn = el<HTMLButtonElement>('collection-next-crate');
    btn.click();
    expect(handlers.onOpenCollection).toHaveBeenCalledTimes(1);
    expect(handlers.onSound).not.toHaveBeenCalled();
    expect(ui!.detailSkinId).toBeNull();
    expect(el('collection-detail').classList.contains('is-open')).toBe(false);
    expect(window.localStorage.getItem('neonDodge.save')).toBe(before);
    expect(JSON.parse(before!)).toEqual({ v: 3, sparks: 37, stats: { cratesOpened: 4 } });
    expect(spySet).not.toHaveBeenCalled();

    // The real handler path: Game calls openExistingView; no crate opens and balance stays.
    ui!.openExistingView();
    expect(btn.hidden).toBe(false);
    expect(btn.textContent).toBe('Next crate: 5 of 41 · 13 SPARKS to go');
    expect(window.localStorage.getItem('neonDodge.save')).toBe(before);
    expect(spySet).not.toHaveBeenCalled();
  });

  it('Calm Play and Reduce Motion keep the line static with no animation, pulse, fade or timer', () => {
    window.localStorage.setItem('neonDodge.save', seedSave(50, 4));
    const screen = mount();
    screen.open(state({ reduceMotion: true, calmPlay: true, locale: 'en' }));
    const btn = el<HTMLButtonElement>('collection-next-crate');
    expect(btn.hidden).toBe(false);
    expect(btn.textContent).toBe('Next crate: 5 of 41 · Ready to open');
    expect(el('screen-collection').classList.contains('is-reduce-motion')).toBe(true);
    expect(el('screen-collection').classList.contains('is-calm-play')).toBe(true);
    // Same line in every mode; no mode-dependent mark or animation class.
    expect(btn.className).toBe('col-next');
    expect(btn.dataset.next).toBe('5');
    expect(btn.dataset.ready).toBe('true');
    const before = btn.outerHTML;
    screen.setReducedMotion(false);
    screen.setCalmPlay(false);
    screen.openExistingView();
    expect(btn.outerHTML).toBe(before);
  });

  it('uses only the fixed palette accents and no red; no motion or timers in source/CSS', () => {
    expect(NEXT_CSS).toContain('.col-next');
    expect(NEXT_CSS).toContain('color: #F4F1FF;');
    expect(NEXT_CSS).toContain('color: #A9A3C9;');
    expect(NEXT_CSS).toContain('background: #35F2FF;');
    expect(NEXT_CSS).toContain('outline: 2px solid #35F2FF;');
    // All colour tokens in the new rule are the three allowed values.
    const tokens = Array.from(new Set(NEXT_CSS.match(/#[0-9a-fA-F]{3,8}\b/g) ?? [])).map((s) => s.toUpperCase());
    expect(tokens.sort()).toEqual(['#35F2FF', '#A9A3C9', '#F4F1FF']);
    expect(tokens.some(isRedHex)).toBe(false);
    expect(NEXT_CSS).not.toMatch(/\bred\b|rgba?\(\s*(2[0-5]\d|1[89]\d)\s*,\s*([0-9]|[1-7]\d)\s*,\s*([0-9]|[1-9]\d)\s*[,)]/i);
    // No animation/keyframes/pulse in the new rule (only explicit none overrides).
    const stripped = NEXT_CSS.replace(/animation:\s*none\s*!important;/g, '').replace(/animation:\s*none;/g, '');
    expect(stripped).not.toMatch(/@keyframes|animation:|animation-name|infinite|pulse|blink|flash|countdown/i);
    expect(HELPER_SOURCE).not.toMatch(/requestAnimationFrame|setInterval|setTimeout|Date\.now|performance\.now|setItem/);
    expect(HELPER_SOURCE).not.toMatch(/reducedMotion|calmPlay|softerFx/);
    expect(COLLECTION_SOURCE).not.toMatch(/nextCrate.*(?:setInterval|setTimeout|requestAnimationFrame)/s);
    expect(COLLECTION_SOURCE).not.toMatch(/nextCrateBtn\.classList\.(?:add|toggle)\('(?:pulse|blink|flash)/);
  });
});
