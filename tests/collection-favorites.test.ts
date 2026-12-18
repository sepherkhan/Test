import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { DEV_TOOLS_ENABLED } from '../src/config/flags';
import { SAVE_VERSION, SaveStore } from '../src/game/save';
import { ALL_SKINS, STARTER_SKIN_ID } from '../src/game/skins';
import { STRINGS, t } from '../src/game/strings';
import {
  COLLECTION_FAVORITES_MAX,
  COLLECTION_FILTERS,
  COLLECTION_STORAGE_KEYS,
  CollectionUI,
  loadFavoriteIds,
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

const OWNED_A = ALL_SKINS.find((skin) => skin.id === 'ship-red-comet')!.id;
const OWNED_B = ALL_SKINS.find((skin) => skin.id === 'ship-lunar-scout')!.id;
const OWNED_C = ALL_SKINS.find((skin) => skin.id === 'animal-tabby-cat')!.id;
const LOCKED = ALL_SKINS.find((skin) => skin.id === 'ship-astro-blaze')!.id;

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

function tiles(): HTMLElement[] {
  return Array.from(el('collection-grid').querySelectorAll<HTMLElement>('.col-tile'));
}

function visibleTiles(): HTMLElement[] {
  return tiles().filter((tile) => !tile.hidden);
}

function tileFor(skinId: string): HTMLElement {
  const found = el('collection-grid').querySelector<HTMLElement>(`.col-tile[data-skin="${skinId}"]`);
  if (!found) throw new Error(`missing tile ${skinId}`);
  return found;
}

function starFor(skinId: string): HTMLButtonElement | null {
  return tileFor(skinId).querySelector<HTMLButtonElement>('.col-tile__star');
}

function filterButton(filter: string): HTMLButtonElement {
  const button = el('collection-filters').querySelector<HTMLButtonElement>(`[data-filter="${filter}"]`);
  if (!button) throw new Error(`missing filter ${filter}`);
  return button;
}

function favKey(): string | null {
  return window.localStorage.getItem(COLLECTION_STORAGE_KEYS.fav);
}

function favIds(): string[] {
  try {
    const parsed: unknown = JSON.parse(favKey() ?? 'null');
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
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
});

describe('Skin Favorites: storage, strings and edge cleaning', () => {
  it('uses nd.col.fav, max 410, exact strings and unchanged save version', () => {
    expect(COLLECTION_STORAGE_KEYS.fav).toBe('nd.col.fav');
    expect(COLLECTION_FAVORITES_MAX).toBe(410);
    expect(ALL_SKINS).toHaveLength(410);
    expect(COLLECTION_FILTERS).toEqual(['all', 'fav', 'own', 'miss']);
    expect(SAVE_VERSION).toBe(3);
    expect(DEV_TOOLS_ENABLED).toBe(true);
    const pairs: [string, string, string, number, number][] = [
      ['col.f.fav', 'Favorites', '收藏', 12, 4],
      ['col.starred', 'Starred', '已收藏', 12, 4],
    ];
    for (const [key, en, zh, enMax, zhMax] of pairs) {
      expect(STRINGS.en[key]).toBe(en);
      expect(STRINGS.zh[key]).toBe(zh);
      expect(en.length).toBeLessThanOrEqual(enMax);
      expect(zh.length).toBeLessThanOrEqual(zhMax);
    }
    for (const key of ['all', 'fav', 'own', 'miss'] as const) {
      expect((STRINGS.en[`col.f.${key}`] ?? '').length, `${key} en`).toBeLessThanOrEqual(12);
      expect((STRINGS.zh[`col.f.${key}`] ?? '').length, `${key} zh`).toBeLessThanOrEqual(4);
    }
  });

  it('ignores unknown ids, removes duplicates, caps at 410 and cleans the saved list on load', () => {
    const allIds = ALL_SKINS.map((skin) => skin.id);
    window.localStorage.setItem(COLLECTION_STORAGE_KEYS.fav, JSON.stringify([...allIds, ...allIds]));
    expect(loadFavoriteIds()).toHaveLength(410);
    expect(JSON.parse(favKey()!)).toHaveLength(410);

    window.localStorage.setItem(
      COLLECTION_STORAGE_KEYS.fav,
      JSON.stringify([OWNED_A, LOCKED, 'not-a-skin', OWNED_A, 42, null, '']),
    );
    expect(loadFavoriteIds()).toEqual([OWNED_A, LOCKED]);
    expect(JSON.parse(favKey()!)).toEqual([OWNED_A, LOCKED]);

    window.localStorage.setItem(COLLECTION_STORAGE_KEYS.fav, 'not-json');
    expect(loadFavoriteIds()).toEqual([]);
    expect(favKey()).toBe('[]');

    window.localStorage.removeItem(COLLECTION_STORAGE_KEYS.fav);
    expect(loadFavoriteIds()).toEqual([]);
    expect(favKey()).toBeNull();
  });

  it('keeps nd.col.fav outside the save and leaves save version at 3', () => {
    const store = new SaveStore();
    const rawBefore = JSON.stringify(store.current);
    mount().open(state({ owned: new Set([STARTER_SKIN_ID, OWNED_A]) }));
    starFor(OWNED_A)!.click();
    expect(favIds()).toEqual([OWNED_A]);
    expect(JSON.stringify(store.current)).toBe(rawBefore);
    expect(SAVE_VERSION).toBe(3);
  });
});

describe('Skin Favorites: star mark, tap and locked tiles', () => {
  it('only owned tiles get a star with a 48 px tap area, 32 px mark and 4 px inset', () => {
    mount().open(state({ owned: new Set([STARTER_SKIN_ID, OWNED_A, OWNED_B, OWNED_C]) }));
    expect(tiles()).toHaveLength(410);
    expect(visibleTiles()).toHaveLength(410);
    expect(tiles().filter((tile) => tile.querySelector('.col-tile__star'))).toHaveLength(4);
    expect(starFor(STARTER_SKIN_ID)).not.toBeNull();
    expect(starFor(OWNED_A)).not.toBeNull();
    expect(starFor(LOCKED)).toBeNull();
    expect(tileFor(LOCKED).querySelector('.col-tile__star')).toBeNull();

    const star = starFor(OWNED_A)!;
    expect(star.tagName).toBe('BUTTON');
    expect(star.getAttribute('aria-pressed')).toBe('false');
    expect(star.getAttribute('aria-label')).toBe('Favorites');
    expect(star.title).toBe('Favorites');
    expect(star.querySelector('.col-tile__star-mark')).not.toBeNull();
    expect(star.querySelector('.col-tile__star-label')?.textContent).toBe('Favorites');

    const cssStar = CSS_BLOCK.slice(CSS_BLOCK.indexOf('.col-tile__star {'));
    expect(cssStar).toContain('top: 4px;');
    expect(cssStar).toContain('right: 4px;');
    expect(cssStar).toContain('width: 48px;');
    expect(cssStar).toContain('height: 48px;');
    expect(cssStar).toContain('width: 32px;');
    expect(cssStar).toContain('height: 32px;');
    expect(cssStar).toContain('animation: none;');
    expect(cssStar).toContain('transition: none;');
    expect(CSS_BLOCK).not.toContain('@keyframes');
    expect(SOURCE).not.toContain('requestAnimationFrame');
    expect(SOURCE).not.toContain('setInterval');
  });

  it('locked tile has no star and tapping it does not favorite it', () => {
    mount().open(state({ owned: new Set([STARTER_SKIN_ID, OWNED_A]) }));
    expect(starFor(LOCKED)).toBeNull();
    expect(favKey()).toBeNull();
    tileFor(LOCKED).querySelector<HTMLButtonElement>('.col-tile__open')!.click();
    expect(starFor(LOCKED)).toBeNull();
    expect(favKey()).toBeNull();
    expect(window.localStorage.getItem('nd.colLast')).toBe(LOCKED);
    expect(el('collection-detail').classList.contains('is-open')).toBe(true);
    el('btn-collection-detail-close').click();
    expect(favKey()).toBeNull();
  });

  it('tap toggles the star at once, writes nd.col.fav, and does not open the detail sheet', () => {
    mount().open(state({ owned: new Set([STARTER_SKIN_ID, OWNED_A, OWNED_B]) }));
    const star = starFor(OWNED_A)!;
    star.click();
    expect(star.getAttribute('aria-pressed')).toBe('true');
    expect(star.getAttribute('aria-label')).toBe('Starred');
    expect(star.title).toBe('Starred');
    expect(star.classList.contains('is-starred')).toBe(true);
    expect(star.dataset.starred).toBe('true');
    expect(star.querySelector('.col-tile__star-label')?.textContent).toBe('Starred');
    expect(favKey()).toBe(JSON.stringify([OWNED_A]));
    expect(el('collection-detail').classList.contains('is-open')).toBe(false);

    star.click();
    expect(star.getAttribute('aria-pressed')).toBe('false');
    expect(star.getAttribute('aria-label')).toBe('Favorites');
    expect(star.classList.contains('is-starred')).toBe(false);
    expect(favKey()).toBe('[]');
    expect(el('collection-detail').classList.contains('is-open')).toBe(false);
  });

  it('shows zh labels on the filter chip and star state', () => {
    mount().open(state({ owned: new Set([STARTER_SKIN_ID, OWNED_A]), locale: 'zh' }));
    expect(filterButton('fav').querySelector('.col-filter__pill')?.textContent).toBe('收藏');
    expect(filterButton('fav').getAttribute('aria-label')).toBe('收藏');
    expect(starFor(OWNED_A)!.getAttribute('aria-label')).toBe('收藏');
    starFor(OWNED_A)!.click();
    expect(starFor(OWNED_A)!.getAttribute('aria-label')).toBe('已收藏');
    expect(starFor(OWNED_A)!.querySelector('.col-tile__star-label')?.textContent).toBe('已收藏');
    expect(starFor(OWNED_A)!.title).toBe('已收藏');
  });

  it('switches labels live when the locale updates', () => {
    const screen = mount();
    screen.open(state({ owned: new Set([STARTER_SKIN_ID, OWNED_A]) }));
    starFor(OWNED_A)!.click();
    screen.update(state({ owned: new Set([STARTER_SKIN_ID, OWNED_A]), locale: 'zh' }));
    expect(filterButton('fav').querySelector('.col-filter__pill')?.textContent).toBe('收藏');
    expect(starFor(OWNED_A)!.getAttribute('aria-label')).toBe('已收藏');
    screen.update(state({ owned: new Set([STARTER_SKIN_ID, OWNED_A]), locale: 'en' }));
    expect(filterButton('fav').querySelector('.col-filter__pill')?.textContent).toBe('Favorites');
    expect(starFor(OWNED_A)!.getAttribute('aria-label')).toBe('Starred');
  });
});

describe('Skin Favorites: filter, edge cases and reload', () => {
  it('places All, Favorites, then the existing chips, and the 44 px Favorites chip filters only starred owned skins', () => {
    mount().open(state({ owned: new Set([STARTER_SKIN_ID, OWNED_A, OWNED_B]) }));
    const filters = Array.from(el('collection-filters').querySelectorAll<HTMLButtonElement>('[data-filter]'));
    expect(filters.map((b) => b.dataset.filter)).toEqual(['all', 'fav', 'own', 'miss']);
    expect(filters.map((b) => b.querySelector('.col-filter__pill')?.textContent)).toEqual([
      'All', 'Favorites', 'Owned', 'Missing',
    ]);
    expect(CSS_BLOCK).toContain('height: 44px;');
    expect(CSS_BLOCK).not.toContain('height: 40px;');

    starFor(OWNED_A)!.click();
    starFor(OWNED_B)!.click();
    filterButton('fav').click();
    expect(filterButton('fav').getAttribute('aria-pressed')).toBe('true');
    expect(window.localStorage.getItem('nd.colFilter')).toBe('fav');
    expect(visibleTiles().map((tile) => tile.dataset.skin)).toEqual([OWNED_A, OWNED_B]);
    expect(tileFor(LOCKED).hidden).toBe(true);

    // Unstar while Favorites is active: the tile hides at once.
    starFor(OWNED_A)!.click();
    expect(visibleTiles().map((tile) => tile.dataset.skin)).toEqual([OWNED_B]);
    expect(favIds()).toEqual([OWNED_B]);

    // Unstar the last one: empty state appears.
    starFor(OWNED_B)!.click();
    expect(visibleTiles()).toHaveLength(0);
    expect(el('collection-empty').hidden).toBe(false);
    expect(el('collection-empty').textContent).toBe('Nothing here yet.');
    expect(favIds()).toEqual([]);

    filterButton('all').click();
    expect(visibleTiles()).toHaveLength(410);
  });

  it('ignores unknown ids, removes duplicates and hides a starred skin that is locked', () => {
    window.localStorage.setItem(
      COLLECTION_STORAGE_KEYS.fav,
      JSON.stringify([OWNED_A, LOCKED, 'unknown-skin-id', OWNED_A]),
    );
    mount().open(state({ owned: new Set([STARTER_SKIN_ID, OWNED_A]) }));
    expect(JSON.parse(favKey()!)).toEqual([OWNED_A, LOCKED]);
    expect(starFor(OWNED_A)!.getAttribute('aria-pressed')).toBe('true');
    expect(starFor(LOCKED)).toBeNull();
    expect(starFor(STARTER_SKIN_ID)!.getAttribute('aria-pressed')).toBe('false');

    filterButton('fav').click();
    expect(visibleTiles().map((tile) => tile.dataset.skin)).toEqual([OWNED_A]);
    expect(tileFor(LOCKED).hidden).toBe(true);
    expect(starFor(LOCKED)).toBeNull();
  });

  it('hides a starred skin if ownership is removed later, and shows it again only when owned', () => {
    const screen = mount();
    screen.open(state({ owned: new Set([STARTER_SKIN_ID, OWNED_A]) }));
    starFor(OWNED_A)!.click();
    filterButton('fav').click();
    expect(visibleTiles().map((tile) => tile.dataset.skin)).toEqual([OWNED_A]);

    screen.update(state({ owned: new Set([STARTER_SKIN_ID]) }));
    expect(starFor(OWNED_A)).toBeNull();
    expect(visibleTiles()).toHaveLength(0);
    expect(favIds()).toEqual([OWNED_A]);

    screen.update(state({ owned: new Set([STARTER_SKIN_ID, OWNED_A]) }));
    expect(starFor(OWNED_A)!.getAttribute('aria-pressed')).toBe('true');
    expect(visibleTiles().map((tile) => tile.dataset.skin)).toEqual([OWNED_A]);
  });

  it('reload keeps stars, labels and the Favorites filter', () => {
    const owned = new Set([STARTER_SKIN_ID, OWNED_A, OWNED_B]);
    mount().open(state({ owned }));
    starFor(OWNED_A)!.click();
    starFor(OWNED_B)!.click();
    filterButton('fav').click();
    expect(visibleTiles().map((tile) => tile.dataset.skin)).toEqual([OWNED_A, OWNED_B]);
    ui!.close();
    ui = null;
    document.body.innerHTML = SECTION;

    mount().open(state({ owned }));
    expect(starFor(OWNED_A)!.getAttribute('aria-pressed')).toBe('true');
    expect(starFor(OWNED_B)!.getAttribute('aria-label')).toBe('Starred');
    expect(filterButton('fav').getAttribute('aria-pressed')).toBe('true');
    expect(visibleTiles().map((tile) => tile.dataset.skin)).toEqual([OWNED_A, OWNED_B]);
    expect(JSON.parse(favKey()!)).toEqual([OWNED_A, OWNED_B]);
  });

  it('works in Calm Play and Reduce Motion with no star sound and no animation', () => {
    const screen = mount();
    screen.open(state({ owned: new Set([STARTER_SKIN_ID, OWNED_A]), calmPlay: true, reduceMotion: true }));
    expect(el('screen-collection').classList.contains('is-calm-play')).toBe(true);
    expect(el('screen-collection').classList.contains('is-reduce-motion')).toBe(true);
    starFor(OWNED_A)!.click();
    expect(handlers.onSound).not.toHaveBeenCalled();
    expect(starFor(OWNED_A)!.classList.contains('is-starred')).toBe(true);
    expect(favIds()).toEqual([OWNED_A]);
    expect(el('collection-detail').classList.contains('is-open')).toBe(false);
    expect(t('col.f.fav', 'zh')).toBe('收藏');
    expect(t('col.starred', 'zh')).toBe('已收藏');
  });
});
