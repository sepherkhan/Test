import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { DEV_TOOLS_ENABLED } from '../src/config/flags';
import { SAVE_VERSION, SaveStore } from '../src/game/save';
import { ALL_SKINS, STARTER_SKIN_ID } from '../src/game/skins';
import { STRINGS, t } from '../src/game/strings';
import {
  COLLECTION_STORAGE_KEYS,
  COLLECTION_WISHLIST_MAX,
  CollectionUI,
  loadFavoriteIds,
  loadWishlistIds,
  type CollectionUIHandlers,
  type CollectionViewState,
} from '../src/ui/collection';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS = readFileSync(path.join(ROOT, 'src/style.css'), 'utf8');
const SOURCE = readFileSync(path.join(ROOT, 'src/ui/collection.ts'), 'utf8');
const SECTION = HTML.slice(HTML.indexOf('<!-- SKIN COLLECTION -->'), HTML.indexOf('<!-- Leaderboard -->'));
const CSS_BLOCK = CSS.slice(
  CSS.indexOf('SKIN COLLECTION SCREEN (feature/collection-screen)'),
  CSS.indexOf('DAILY HUB (feature/daily-hub)'),
);

const OWNED_A = 'ship-red-comet';
const OWNED_B = 'ship-lunar-scout';
const LOCKED_A = 'ship-astro-blaze';
const LOCKED_B = 'car-neon-drift';
const LOCKED_POOL = ALL_SKINS.filter(
  (skin) =>
    skin.id !== STARTER_SKIN_ID &&
    skin.id !== OWNED_A &&
    skin.id !== OWNED_B &&
    skin.collectionTier !== 'secret',
).map((skin) => skin.id);

const WISHLIST_COPY = [
  ['col.wishlist.filter', 'Wishlist', '心愿单'],
  ['col.wishlist.add', 'Add to wishlist', '加入心愿单'],
  ['col.wishlist.in', 'In wishlist', '已在心愿单'],
  ['col.wishlist.remove', 'Remove from wishlist', '从心愿单移除'],
  ['col.wishlist.cap', 'You can track up to 12 skins. Remove one first.', '最多追踪 12 个皮肤。请先移除一个。'],
  [
    'col.wishlist.empty',
    'No skins in your wishlist yet. Open a skin and tap Add to wishlist.',
    '心愿单还是空的。打开皮肤，点“加入心愿单”。',
  ],
  ['col.wishlist.clear', 'Clear wishlist', '清空心愿单'],
  ['col.wishlist.clearConfirm', 'Clear all wishlisted skins?', '清空全部心愿单皮肤？'],
  ['col.wishlist.srFilter', 'Wishlist, {n} skins', '心愿单，{n} 个皮肤'],
  ['col.wishlist.buttonRemove', 'Remove from wishlist, {name}', '从心愿单移除，{name}'],
] as const;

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
    onSound: vi.fn(),
  };
  ui = new CollectionUI(handlers);
  return ui;
}

function tileFor(skinId: string): HTMLElement {
  const found = el('collection-grid').querySelector<HTMLElement>(`.col-tile[data-skin="${skinId}"]`);
  if (!found) throw new Error(`missing tile ${skinId}`);
  return found;
}

function openDetail(skinId: string): void {
  tileFor(skinId).click();
}

function wishButton(): HTMLButtonElement {
  return el<HTMLButtonElement>('btn-collection-wishlist');
}

function wishFilter(): HTMLButtonElement {
  return el<HTMLButtonElement>('collection-wishlist-filter');
}

function wishClear(): HTMLButtonElement {
  return el<HTMLButtonElement>('btn-collection-wishlist-clear');
}

function wishKey(): string | null {
  return window.localStorage.getItem(COLLECTION_STORAGE_KEYS.wish);
}

function wishIds(): string[] {
  try {
    const parsed: unknown = JSON.parse(wishKey() ?? 'null');
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function visibleTiles(): HTMLElement[] {
  return Array.from(el('collection-grid').querySelectorAll<HTMLElement>('.col-tile')).filter((tile) => !tile.hidden);
}

function matched(): number {
  return Number(el('collection-showing').dataset.matched);
}

function liveText(): string {
  return el('sr-live').textContent ?? '';
}

beforeEach(() => {
  window.localStorage.clear();
  document.body.innerHTML = `${SECTION}<div id="sr-live" class="sr-only" role="status" aria-live="polite" aria-atomic="true"></div>`;
});

afterEach(() => {
  ui?.close();
  ui = null;
  document.body.innerHTML = '';
  window.localStorage.clear();
});

describe('Collection Wishlist: keys, copy and static guards', () => {
  it('uses nd.col.wish, cap 12, exact EN/zh copy, no em dash, and leaves guards alone', () => {
    expect(COLLECTION_STORAGE_KEYS.wish).toBe('nd.col.wish');
    expect(COLLECTION_STORAGE_KEYS.fav).toBe('nd.col.fav');
    expect(COLLECTION_WISHLIST_MAX).toBe(12);
    expect(SAVE_VERSION).toBe(3);
    expect(DEV_TOOLS_ENABLED).toBe(true);

    for (const [key, en, zh] of WISHLIST_COPY) {
      expect(STRINGS.en[key], key).toBe(en);
      expect(STRINGS.zh[key], key).toBe(zh);
      expect(en, `${key} en em dash`).not.toContain('\u2014');
      expect(zh, `${key} zh em dash`).not.toContain('\u2014');
    }
    expect(t('col.wishlist.srFilter', 'en')).toBe('Wishlist, {n} skins');
    expect(t('col.wishlist.buttonRemove', 'zh')).toBe('从心愿单移除，{name}');

    // Wishlist filter is the last filter row, after rarity filters.
    expect(SECTION.indexOf('id="collection-rarity-filters"')).toBeGreaterThan(-1);
    expect(SECTION.indexOf('id="collection-wishlist-filters"')).toBeGreaterThan(
      SECTION.indexOf('id="collection-rarity-filters"'),
    );
    expect(SECTION.indexOf('id="collection-wishlist-filters"')).toBeGreaterThan(
      SECTION.indexOf('id="collection-owned-filters"'),
    );
    expect(SECTION.indexOf('id="collection-showing"')).toBeGreaterThan(
      SECTION.indexOf('id="collection-wishlist-filters"'),
    );

    // Static controls and no network/timers in the collection source.
    expect(CSS_BLOCK).toContain('.col-wishlist-toggle');
    expect(CSS_BLOCK).toContain('.col-wishlist-clear');
    expect(CSS_BLOCK).toContain('transition: none !important;');
    expect(CSS_BLOCK).toContain('animation: none !important;');
    expect(CSS_BLOCK).not.toContain('@keyframes');
    expect(SOURCE).not.toContain('requestAnimationFrame');
    expect(SOURCE).not.toContain('setInterval');
    expect(SOURCE).not.toContain('setTimeout');
    expect(SOURCE).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|WebSocket/);
  });
});

describe('Collection Wishlist: load cleaning and old save data', () => {
  it('drops unknown and duplicate ids, caps at 12 newest first, and cleans only nd.col.wish', () => {
    window.localStorage.setItem(COLLECTION_STORAGE_KEYS.fav, JSON.stringify([OWNED_A, LOCKED_A]));
    expect(loadWishlistIds()).toEqual([]);
    expect(wishKey()).toBeNull();
    expect(window.localStorage.getItem(COLLECTION_STORAGE_KEYS.fav)).toBe(
      JSON.stringify([OWNED_A, LOCKED_A]),
    );

    window.localStorage.setItem(COLLECTION_STORAGE_KEYS.wish, 'not-json');
    expect(loadWishlistIds()).toEqual([]);
    expect(wishKey()).toBe('[]');

    window.localStorage.setItem(
      COLLECTION_STORAGE_KEYS.wish,
      JSON.stringify([LOCKED_B, 'not-a-skin', LOCKED_A, LOCKED_B, 42, null, '', OWNED_A]),
    );
    expect(loadWishlistIds(new Set([STARTER_SKIN_ID, OWNED_A]))).toEqual([LOCKED_B, LOCKED_A]);
    expect(wishIds()).toEqual([LOCKED_B, LOCKED_A]);
    expect(window.localStorage.getItem(COLLECTION_STORAGE_KEYS.fav)).toBe(
      JSON.stringify([OWNED_A, LOCKED_A]),
    );

    const fourteen = LOCKED_POOL.slice(0, 14);
    window.localStorage.setItem(COLLECTION_STORAGE_KEYS.wish, JSON.stringify(fourteen));
    expect(loadWishlistIds()).toEqual(fourteen.slice(0, 12));
    expect(wishIds()).toEqual(fourteen.slice(0, 12));
    expect(JSON.parse(wishKey()!).length).toBe(12);
  });

  it('keeps old nd.col.fav readable and untouched during wishlist add, remove and clear', () => {
    window.localStorage.setItem(COLLECTION_STORAGE_KEYS.fav, JSON.stringify([OWNED_A]));
    expect(loadFavoriteIds()).toEqual([OWNED_A]);
    expect(window.localStorage.getItem(COLLECTION_STORAGE_KEYS.fav)).toBe(JSON.stringify([OWNED_A]));

    const screen = mount();
    screen.open(state({ owned: new Set([STARTER_SKIN_ID, OWNED_A]) }));
    expect(loadFavoriteIds()).toEqual([OWNED_A]);
    expect(tileFor(OWNED_A).querySelector('.col-tile__star')?.getAttribute('aria-pressed')).toBe('true');

    openDetail(LOCKED_A);
    const keysAfterOpen = Object.keys(window.localStorage).sort();
    expect(keysAfterOpen).toContain(COLLECTION_STORAGE_KEYS.fav);
    expect(window.localStorage.getItem(COLLECTION_STORAGE_KEYS.fav)).toBe(JSON.stringify([OWNED_A]));
    wishButton().click();
    expect(wishIds()).toEqual([LOCKED_A]);
    expect(window.localStorage.getItem(COLLECTION_STORAGE_KEYS.fav)).toBe(JSON.stringify([OWNED_A]));
    el('btn-collection-detail-close').click();
    screen.close();
    screen.open(state({ owned: new Set([STARTER_SKIN_ID, OWNED_A]) }));
    expect(tileFor(OWNED_A).querySelector('.col-tile__star')?.getAttribute('aria-pressed')).toBe('true');
    expect(window.localStorage.getItem(COLLECTION_STORAGE_KEYS.fav)).toBe(JSON.stringify([OWNED_A]));
    wishFilter().click();
    expect(matched()).toBe(1);
    wishClear().click();
    wishClear().click();
    expect(wishIds()).toEqual([]);
    expect(window.localStorage.getItem(COLLECTION_STORAGE_KEYS.fav)).toBe(JSON.stringify([OWNED_A]));
    expect(loadFavoriteIds()).toEqual([OWNED_A]);
  });
});

describe('Collection Wishlist: filter, empty state and screen reader labels', () => {
  it('shows the filter for a new player, empty state exact copy, SR label, and reads it once when opened', () => {
    const screen = mount();
    screen.open(state({ owned: new Set([STARTER_SKIN_ID]) }));

    expect(wishFilter().hidden).toBe(false);
    expect(wishFilter().textContent).toBe('Wishlist');
    expect(wishFilter().getAttribute('aria-label')).toBe('Wishlist, 0 skins');
    expect(wishFilter().getAttribute('aria-pressed')).toBe('false');
    expect(wishClear().hidden).toBe(true);
    const rows = Array.from(el('collection-controls').querySelectorAll<HTMLElement>('.col-chip-row'));
    expect(rows[rows.length - 1].id).toBe('collection-wishlist-filters');

    wishFilter().click();
    expect(wishFilter().getAttribute('aria-pressed')).toBe('true');
    expect(wishFilter().classList.contains('is-selected')).toBe(true);
    expect(matched()).toBe(0);
    expect(visibleTiles()).toHaveLength(0);
    expect(el('collection-empty').hidden).toBe(false);
    expect(el('collection-empty').textContent).toBe(
      'No skins in your wishlist yet. Open a skin and tap Add to wishlist.',
    );
    expect(el('collection-grid').hidden).toBe(true);
    expect(liveText()).toBe('No skins in your wishlist yet. Open a skin and tap Add to wishlist.');

    // Updating or changing search while the filter stays open does not read the empty state again.
    el('sr-live').textContent = '';
    screen.update(state({ owned: new Set([STARTER_SKIN_ID]) }));
    const search = el<HTMLInputElement>('collection-search');
    search.value = 'NO SUCH';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    expect(liveText()).toBe('');
    expect(el('collection-empty').textContent).toBe(
      'No skins in your wishlist yet. Open a skin and tap Add to wishlist.',
    );
    search.value = '';
    search.dispatchEvent(new Event('input', { bubbles: true }));

    // zh copy and SR label.
    screen.update(state({ owned: new Set([STARTER_SKIN_ID]), locale: 'zh' }));
    expect(wishFilter().textContent).toBe('心愿单');
    expect(wishFilter().getAttribute('aria-label')).toBe('心愿单，0 个皮肤');
    expect(el('collection-empty').textContent).toBe('心愿单还是空的。打开皮肤，点“加入心愿单”。');
    expect(wishFilter().getAttribute('aria-pressed')).toBe('true');

    wishFilter().click();
    expect(wishFilter().getAttribute('aria-pressed')).toBe('false');
    expect(matched()).toBe(410);
    expect(el('collection-empty').hidden).toBe(true);
    expect(el('collection-grid').hidden).toBe(false);
  });

  it('filters to wishlisted skins, combines with other filters, and resets on reopen', () => {
    window.localStorage.setItem(COLLECTION_STORAGE_KEYS.wish, JSON.stringify([LOCKED_A, LOCKED_B]));
    const screen = mount();
    screen.open(state({ owned: new Set([STARTER_SKIN_ID]) }));
    expect(wishFilter().getAttribute('aria-label')).toBe('Wishlist, 2 skins');

    wishFilter().click();
    expect(matched()).toBe(2);
    expect(visibleTiles().map((tile) => tile.dataset.skin).sort()).toEqual([LOCKED_A, LOCKED_B].sort());
    expect(el('collection-showing').textContent).toBe('Showing 2 of 410');

    const search = el<HTMLInputElement>('collection-search');
    search.value = 'TABBY';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    expect(matched()).toBe(0);
    expect(el('collection-empty').textContent).toBe(
      'No skins match these filters. Try another filter or clear search.',
    );
    search.value = '';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    expect(matched()).toBe(2);

    wishFilter().click();
    expect(matched()).toBe(410);
    wishFilter().click();
    expect(matched()).toBe(2);

    screen.close();
    screen.open(state({ owned: new Set([STARTER_SKIN_ID]) }));
    expect(wishFilter().getAttribute('aria-pressed')).toBe('false');
    expect(matched()).toBe(410);
    expect(wishIds()).toEqual([LOCKED_A, LOCKED_B]);
  });
});

describe('Collection Wishlist: detail toggle, owned auto-remove and cap', () => {
  it('adds and removes from the detail card, newest first, with exact EN/zh labels', () => {
    const screen = mount();
    screen.open(state({ owned: new Set([STARTER_SKIN_ID, OWNED_A]) }));
    const keysBefore = Object.keys(window.localStorage).sort();

    openDetail(LOCKED_A);
    expect(wishButton().hidden).toBe(false);
    expect(wishButton().disabled).toBe(false);
    expect(wishButton().textContent).toBe('Add to wishlist');
    expect(wishButton().getAttribute('aria-label')).toBe('Add to wishlist');
    expect(wishButton().getAttribute('aria-pressed')).toBe('false');
    expect(el('collection-wishlist-state').hidden).toBe(true);

    const afterDetailOpen = Object.keys(window.localStorage).sort();
    expect(afterDetailOpen).toEqual([...keysBefore, 'nd.colLast'].sort());
    wishButton().click();
    expect(wishIds()).toEqual([LOCKED_A]);
    expect(el('collection-wishlist-state').hidden).toBe(false);
    expect(el('collection-wishlist-state').textContent).toBe('In wishlist');
    expect(wishButton().textContent).toBe('Remove from wishlist');
    expect(wishButton().getAttribute('aria-label')).toBe(
      `Remove from wishlist, ${ALL_SKINS.find((s) => s.id === LOCKED_A)!.name}`,
    );
    expect(wishButton().getAttribute('aria-pressed')).toBe('true');
    expect(window.localStorage.getItem('nd.colFilter')).toBeNull();
    expect(window.localStorage.getItem('nd.col.fav')).toBeNull();

    el('btn-collection-detail-close').click();
    openDetail(LOCKED_B);
    wishButton().click();
    expect(wishIds()).toEqual([LOCKED_B, LOCKED_A]);
    expect(wishFilter().getAttribute('aria-label')).toBe('Wishlist, 2 skins');
    expect(wishClear().hidden).toBe(false);

    screen.update(state({ owned: new Set([STARTER_SKIN_ID, OWNED_A]), locale: 'zh' }));
    expect(el('collection-wishlist-state').textContent).toBe('已在心愿单');
    expect(wishButton().textContent).toBe('从心愿单移除');
    expect(wishButton().getAttribute('aria-label')).toBe(
      `从心愿单移除，${t(`skin.${LOCKED_B}.name`, 'zh')}`,
    );
    expect(wishFilter().textContent).toBe('心愿单');
    expect(wishFilter().getAttribute('aria-label')).toBe('心愿单，2 个皮肤');
    expect(wishClear().textContent).toBe('清空心愿单');

    wishButton().click();
    expect(wishIds()).toEqual([LOCKED_A]);
    expect(el('collection-wishlist-state').hidden).toBe(true);
    expect(wishButton().textContent).toBe('加入心愿单');
    expect(wishButton().getAttribute('aria-label')).toBe('加入心愿单');

    screen.update(state({ owned: new Set([STARTER_SKIN_ID, OWNED_A]), locale: 'en' }));
    wishButton().click();
    expect(wishIds()).toEqual([LOCKED_B, LOCKED_A]);
  });

  it('auto-removes owned skins on load and update and hides the toggle for owned skins', () => {
    window.localStorage.setItem(
      COLLECTION_STORAGE_KEYS.wish,
      JSON.stringify([OWNED_A, LOCKED_A, LOCKED_B]),
    );
    const screen = mount();
    screen.open(state({ owned: new Set([STARTER_SKIN_ID, OWNED_A]) }));
    expect(wishIds()).toEqual([LOCKED_A, LOCKED_B]);
    expect(wishFilter().getAttribute('aria-label')).toBe('Wishlist, 2 skins');

    openDetail(OWNED_A);
    expect(wishButton().hidden).toBe(true);
    expect(wishButton().disabled).toBe(true);
    wishButton().click();
    expect(wishIds()).toEqual([LOCKED_A, LOCKED_B]);
    el('btn-collection-detail-close').click();

    openDetail(LOCKED_A);
    expect(el('collection-wishlist-state').textContent).toBe('In wishlist');
    screen.update(state({ owned: new Set([STARTER_SKIN_ID, OWNED_A, LOCKED_A]) }));
    expect(wishIds()).toEqual([LOCKED_B]);
    expect(wishButton().hidden).toBe(true);
    expect(wishButton().disabled).toBe(true);
    expect(el('collection-wishlist-state').hidden).toBe(true);
    expect(wishFilter().getAttribute('aria-label')).toBe('Wishlist, 1 skins');

    wishFilter().click();
    expect(matched()).toBe(1);
    expect(visibleTiles().map((tile) => tile.dataset.skin)).toEqual([LOCKED_B]);
  });

  it('blocks a 13th add with the exact message and keeps all 12 saved', () => {
    const twelve = LOCKED_POOL.slice(0, 12);
    const thirteenth = LOCKED_POOL[12];
    const screen = mount();
    screen.open(state({ owned: new Set([STARTER_SKIN_ID]) }));

    for (const id of twelve) {
      openDetail(id);
      wishButton().click();
      el('btn-collection-detail-close').click();
    }
    expect(wishIds()).toEqual([...twelve].reverse());
    expect(wishFilter().getAttribute('aria-label')).toBe('Wishlist, 12 skins');

    openDetail(thirteenth);
    expect(wishButton().textContent).toBe('Add to wishlist');
    wishButton().click();
    expect(wishKey()).toBe(JSON.stringify([...twelve].reverse()));
    expect(wishIds()).toHaveLength(12);
    expect(wishButton().textContent).toBe('Add to wishlist');
    expect(el('collection-wishlist-note').hidden).toBe(false);
    expect(el('collection-wishlist-note').textContent).toBe(
      'You can track up to 12 skins. Remove one first.',
    );
    expect(liveText()).toBe('You can track up to 12 skins. Remove one first.');

    screen.update(state({ owned: new Set([STARTER_SKIN_ID]), locale: 'zh' }));
    expect(el('collection-wishlist-note').textContent).toBe('最多追踪 12 个皮肤。请先移除一个。');

    screen.update(state({ owned: new Set([STARTER_SKIN_ID]), locale: 'en' }));
    el('btn-collection-detail-close').click();
    openDetail(twelve[0]);
    wishButton().click();
    expect(wishIds()).toHaveLength(11);
    el('btn-collection-detail-close').click();

    openDetail(thirteenth);
    wishButton().click();
    expect(wishIds()).toHaveLength(12);
    expect(wishIds()[0]).toBe(thirteenth);
    expect(el('collection-wishlist-note').hidden).toBe(true);
  });
});

describe('Collection Wishlist: two-tap clear, save guards and Calm/RM', () => {
  it('clears only nd.col.wish after two taps, with exact confirm copy and no undo prompt', () => {
    const saveStore = new SaveStore();
    const saveRawBefore = JSON.stringify(saveStore.current);
    window.localStorage.setItem('neonDodge.save', saveRawBefore);
    window.localStorage.setItem(COLLECTION_STORAGE_KEYS.fav, JSON.stringify([OWNED_A]));
    window.localStorage.setItem(COLLECTION_STORAGE_KEYS.wish, JSON.stringify([LOCKED_A, LOCKED_B]));
    window.localStorage.setItem('unrelated.key', 'keep-me');

    const screen = mount();
    screen.open(state({ owned: new Set([STARTER_SKIN_ID, OWNED_A]) }));
    wishFilter().click();
    expect(matched()).toBe(2);
    expect(wishClear().hidden).toBe(false);
    expect(wishClear().textContent).toBe('Clear wishlist');

    const before = {
      wish: wishKey(),
      fav: window.localStorage.getItem(COLLECTION_STORAGE_KEYS.fav),
      save: window.localStorage.getItem('neonDodge.save'),
      unrelated: window.localStorage.getItem('unrelated.key'),
      last: window.localStorage.getItem('nd.colLast'),
    };
    wishClear().click();
    expect(wishClear().textContent).toBe('Clear all wishlisted skins?');
    expect(wishClear().dataset.confirming).toBe('true');
    expect(wishKey()).toBe(before.wish);
    expect(matched()).toBe(2);

    screen.update(state({ owned: new Set([STARTER_SKIN_ID, OWNED_A]), locale: 'zh' }));
    expect(wishClear().textContent).toBe('清空全部心愿单皮肤？');
    screen.update(state({ owned: new Set([STARTER_SKIN_ID, OWNED_A]), locale: 'en' }));

    wishClear().click();
    expect(wishIds()).toEqual([]);
    expect(wishKey()).toBe('[]');
    expect(wishClear().hidden).toBe(true);
    expect(matched()).toBe(0);
    expect(el('collection-empty').hidden).toBe(false);
    expect(el('collection-empty').textContent).toBe(
      'No skins in your wishlist yet. Open a skin and tap Add to wishlist.',
    );
    expect(window.localStorage.getItem(COLLECTION_STORAGE_KEYS.fav)).toBe(before.fav);
    expect(window.localStorage.getItem('neonDodge.save')).toBe(before.save);
    expect(window.localStorage.getItem('unrelated.key')).toBe(before.unrelated);
    expect(window.localStorage.getItem('nd.colLast')).toBe(before.last ?? null);
    expect(JSON.stringify(saveStore.current)).toBe(saveRawBefore);
    expect(SAVE_VERSION).toBe(3);
    expect(DEV_TOOLS_ENABLED).toBe(true);
  });

  it('is static under Calm Play and Reduce Motion, with no sound, timers or network', () => {
    expect(CSS_BLOCK).toContain('.col-screen.is-calm-play .col-wishlist-toggle');
    expect(CSS_BLOCK).toContain('.col-screen.is-reduce-motion .col-wishlist-clear');
    expect(CSS_BLOCK).toContain('@media (prefers-reduced-motion: reduce)');
    expect(CSS_BLOCK).not.toContain('@keyframes');

    const screen = mount();
    screen.open(
      state({
        owned: new Set([STARTER_SKIN_ID, OWNED_A]),
        calmPlay: true,
        reduceMotion: true,
      }),
    );
    expect(el('screen-collection').classList.contains('is-calm-play')).toBe(true);
    expect(el('screen-collection').classList.contains('is-reduce-motion')).toBe(true);

    wishFilter().click();
    expect(liveText()).toBe('No skins in your wishlist yet. Open a skin and tap Add to wishlist.');
    wishFilter().click();
    openDetail(LOCKED_A);
    wishButton().click();
    expect(wishIds()).toEqual([LOCKED_A]);
    expect(el('collection-wishlist-state').textContent).toBe('In wishlist');
    wishButton().click();
    expect(wishIds()).toEqual([]);
    el('btn-collection-detail-close').click();
    openDetail(LOCKED_B);
    wishButton().click();
    el('btn-collection-detail-close').click();
    wishClear().click();
    wishClear().click();
    expect(wishIds()).toEqual([]);
    expect(handlers.onSound).not.toHaveBeenCalled();
    expect(handlers.onEquip).not.toHaveBeenCalled();
  });
});
