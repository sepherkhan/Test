import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { CRATES, getCrate } from '../src/game/crates';
import { ALL_SKINS, STARTER_SKIN_ID, crateSkins } from '../src/game/skins';
import { SAVE_VERSION } from '../src/game/save';
import { DEV_TOOLS_ENABLED } from '../src/config/flags';
import { STRINGS, t } from '../src/game/strings';
import {
  COLLECTION_OWNED_FILTERS,
  COLLECTION_PAGE_SIZE,
  COLLECTION_RARITIES,
  CollectionUI,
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

function tiles(): HTMLButtonElement[] {
  return Array.from(el('collection-grid').querySelectorAll<HTMLButtonElement>('.col-tile'));
}

function visibleTiles(): HTMLButtonElement[] {
  return tiles().filter((tile) => !tile.hidden);
}

function matched(): number {
  return Number(el('collection-showing').dataset.matched);
}

function showingText(locale: 'en' | 'zh' = 'en'): string {
  const n = matched();
  return (locale === 'zh' ? '显示 {n} / {total}' : 'Showing {n} of {total}')
    .replace('{n}', String(n))
    .replace('{total}', String(ALL_SKINS.length));
}

function setSearch(value: string): void {
  const input = el<HTMLInputElement>('collection-search');
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function clickRarity(rarity: string): void {
  const button = el('collection-rarity-filters').querySelector<HTMLButtonElement>(`[data-rarity="${rarity}"]`);
  if (!button) throw new Error(`missing rarity chip ${rarity}`);
  button.click();
}

function clickOwned(owned: string): void {
  const button = el('collection-owned-filters').querySelector<HTMLButtonElement>(`[data-owned="${owned}"]`);
  if (!button) throw new Error(`missing owned chip ${owned}`);
  button.click();
}

function chooseCrate(crateId: string): void {
  (el('collection-crate-button') as HTMLButtonElement).click();
  const row = el('collection-crate-list').querySelector<HTMLButtonElement>(`.col-crate-row[data-crate="${crateId}"]`);
  if (!row) throw new Error(`missing crate row ${crateId}`);
  row.click();
}

function zhName(skinId: string): string {
  return t(`skin.${skinId}.name`, 'zh');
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

describe('collection filter and search: layout, labels and counts', () => {
  it('uses 24 per page, exact EN/zh labels, 6 rarity chips, 2 owned chips and 42 crate rows', () => {
    mount().open(state({ locale: 'en' }));
    expect(COLLECTION_PAGE_SIZE).toBe(24);
    expect(visibleTiles()).toHaveLength(24);
    expect(tiles()).toHaveLength(410);
    expect(ALL_SKINS).toHaveLength(410);
    expect(CRATES).toHaveLength(41);
    expect(el('collection-showing').textContent).toBe('Showing 410 of 410');

    const search = el<HTMLInputElement>('collection-search');
    expect(search.placeholder).toBe('Search skins');
    expect(search.getAttribute('aria-label')).toBe('Search skins');
    expect(el('btn-collection-search-clear').textContent).toBe('Clear');
    expect(el('btn-collection-search-clear').getAttribute('aria-label')).toBe('Clear');
    expect(el('collection-crate-label').textContent).toBe('Crate');
    expect(el('collection-rarity-label').textContent).toBe('Rarity');
    expect(el('collection-owned-label').textContent).toBe('Owned');
    expect(el('collection-crate-button-label').textContent).toBe('All crates');

    expect(COLLECTION_RARITIES).toEqual(['all', 'common', 'rare', 'epic', 'legendary', 'secret']);
    const rarityChips = Array.from(el('collection-rarity-chips').querySelectorAll<HTMLButtonElement>('.col-chip'));
    expect(rarityChips.map((chip) => chip.textContent)).toEqual(['All', 'Common', 'Uncommon', 'Rare', 'Epic', 'Secret']);
    expect(rarityChips.every((chip) => chip.getAttribute('aria-pressed') !== null)).toBe(true);
    expect(rarityChips[0].getAttribute('aria-pressed')).toBe('true');

    expect(COLLECTION_OWNED_FILTERS).toEqual(['all', 'not-owned']);
    const ownedChips = Array.from(el('collection-owned-chips').querySelectorAll<HTMLButtonElement>('.col-chip'));
    expect(ownedChips.map((chip) => chip.textContent)).toEqual(['All', 'Not owned']);
    expect(ownedChips[0].getAttribute('aria-pressed')).toBe('true');

    // Crate opens a sheet: All crates + 41 crate rows.
    (el('collection-crate-button') as HTMLButtonElement).click();
    expect(el('collection-crate-sheet-wrap').hidden).toBe(false);
    expect(el('collection-crate-button').getAttribute('aria-expanded')).toBe('true');
    const rows = Array.from(el('collection-crate-list').querySelectorAll<HTMLButtonElement>('.col-crate-row'));
    expect(rows).toHaveLength(42);
    expect(rows[0].textContent).toBe('All crates');
    expect(rows.filter((row) => row.dataset.crate !== 'all')).toHaveLength(41);
    for (const crate of CRATES) expect(rows.some((row) => row.dataset.crate === crate.id)).toBe(true);

    // Selected chip colours and static motion rules are present in CSS.
    expect(CSS_BLOCK).toContain("border-color: #35F2FF;");
    expect(CSS_BLOCK).toContain('background: #171233;');
    expect(CSS_BLOCK).toContain('color: #F4F1FF;');
    expect(CSS_BLOCK).toContain('min-height: 48px;');
    expect(CSS_BLOCK).not.toContain('@keyframes');
    expect(SOURCE).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|WebSocket/);

    // zh labels.
    ui!.update(state({ locale: 'zh' }));
    expect(search.placeholder).toBe('搜索皮肤');
    expect(el('btn-collection-search-clear').textContent).toBe('清除');
    expect(el('collection-crate-label').textContent).toBe('宝箱');
    expect(el('collection-rarity-label').textContent).toBe('稀有度');
    expect(el('collection-owned-label').textContent).toBe('拥有');
    expect(el('collection-crate-button-label').textContent).toBe('全部宝箱');
    expect(
      Array.from(el('collection-rarity-chips').querySelectorAll<HTMLButtonElement>('.col-chip')).map((chip) => chip.textContent),
    ).toEqual(['全部', '普通', '精良', '稀有', '史诗', '隐藏']);
    expect(
      Array.from(el('collection-owned-chips').querySelectorAll<HTMLButtonElement>('.col-chip')).map((chip) => chip.textContent),
    ).toEqual(['全部', '未拥有']);
    expect(el('collection-showing').textContent).toBe('显示 410 / 410');
  });

  it('counts add up: rarity sum is 410, each crate row equals its skins, and 24 cards per page loads more', () => {
    mount().open(state());
    expect(matched()).toBe(410);
    expect(visibleTiles()).toHaveLength(24);

    // Rarity buckets: Common includes uncommon so the 5 buckets sum to 410.
    const rarityTotals: number[] = [];
    for (const rarity of COLLECTION_RARITIES.filter((r) => r !== 'all')) {
      clickRarity(rarity);
      rarityTotals.push(matched());
      const chip = el('collection-rarity-filters').querySelector<HTMLButtonElement>(`[data-rarity="${rarity}"]`)!;
      expect(chip.getAttribute('aria-pressed')).toBe('true');
      expect(chip.classList.contains('is-selected')).toBe(true);
    }
    expect(rarityTotals.reduce((sum, n) => sum + n, 0)).toBe(410);
    expect(rarityTotals).toEqual([197, 101, 62, 35, 15]);
    clickRarity('all');
    expect(matched()).toBe(410);

    // Every crate row count equals the skins in that crate; the 41 counts sum to 410.
    let crateSum = 0;
    for (const crate of CRATES) {
      chooseCrate(crate.id);
      expect(el('collection-crate-sheet-wrap').hidden).toBe(true);
      expect(matched(), crate.id).toBe(crateSkins(crate.id).length);
      expect(matched(), crate.id).toBeGreaterThan(0);
      crateSum += matched();
      // Clear the crate with the All crates row so the next crate starts clean.
      chooseCrate('all');
    }
    expect(crateSum).toBe(410);
    const animal = getCrate('animal');
    chooseCrate('animal');
    expect(matched()).toBe(10);
    expect(visibleTiles()).toHaveLength(10);
    expect(el('collection-crate-button-label').textContent).toBe(animal.name);
    chooseCrate('all');
    expect(matched()).toBe(410);

    // Scrolling to the bottom loads the next 24 cards, so all 410 can be reached.
    const wrap = el('collection-grid-wrap');
    Object.defineProperty(wrap, 'clientHeight', { configurable: true, value: 400 });
    Object.defineProperty(wrap, 'scrollHeight', { configurable: true, value: 1000 });
    Object.defineProperty(wrap, 'scrollTop', { configurable: true, writable: true, value: 700 });
    wrap.dispatchEvent(new Event('scroll'));
    expect(visibleTiles()).toHaveLength(48);
  });

  it('Owned and Not owned add up to 410 and owned rises after one crate open', () => {
    mount().open(state({ owned: new Set() }));
    expect(el('collection-count').textContent).toBe('Collected 0 of 410');
    expect(matched()).toBe(410);
    clickOwned('not-owned');
    expect(matched()).toBe(410);
    clickOwned('all');
    expect(matched()).toBe(410);

    // With the starter owned: owned 1 + not owned 409 = 410.
    ui!.update(state({ owned: new Set([STARTER_SKIN_ID]) }));
    clickOwned('not-owned');
    expect(matched()).toBe(409);
    expect(el('collection-count').textContent).toBe('Collected 1 of 410');
    clickOwned('all');
    expect(matched()).toBe(410);

    // Simulate one crate open adding its 10 skins: owned rises, not owned falls, sum stays 410.
    const opened = new Set([STARTER_SKIN_ID, ...crateSkins('spaceship').map((skin) => skin.id)]);
    ui!.update(state({ owned: opened }));
    clickOwned('not-owned');
    expect(matched()).toBe(400);
    expect(el('collection-count').textContent).toBe('Collected 10 of 410');
    clickOwned('all');
    expect(matched()).toBe(410);
    expect(400 + 10).toBe(410);
  });
});

describe('collection filter and search: search rules', () => {
  it('trims spaces, ignores Latin case, matches EN and zh names with one query, and Clear clears text only', () => {
    mount().open(state({ owned: new Set([STARTER_SKIN_ID, OWNED_A]) }));
    const neon = ALL_SKINS.filter((skin) => skin.name.toLowerCase().includes('neon'));
    expect(neon.some((skin) => skin.id === 'car-neon-drift')).toBe(true);

    setSearch('  NEON ');
    expect(el<HTMLInputElement>('collection-search').value).toBe('  NEON ');
    expect(matched()).toBe(neon.length);
    expect(el('collection-showing').textContent).toBe(showingText('en'));

    // zh name match with EN locale, and EN name match with zh locale: one query checks both.
    const zhQuery = zhName(STARTER_SKIN_ID).slice(0, 2);
    const zhExpected = ALL_SKINS.filter(
      (skin) => skin.name.toLowerCase().includes(zhQuery.toLowerCase()) || zhName(skin.id).toLowerCase().includes(zhQuery.toLowerCase()),
    );
    setSearch(zhQuery);
    expect(matched()).toBe(zhExpected.length);
    expect(matched()).toBeGreaterThan(0);
    expect(visibleTiles().some((tile) => tile.dataset.skin === STARTER_SKIN_ID)).toBe(true);

    ui!.update(state({ owned: new Set([STARTER_SKIN_ID, OWNED_A]), locale: 'zh' }));
    setSearch('  neon drift ');
    expect(matched()).toBe(
      ALL_SKINS.filter(
        (skin) =>
          skin.name.toLowerCase().includes('neon drift') || zhName(skin.id).toLowerCase().includes('neon drift'),
      ).length,
    );
    expect(matched()).toBe(1);

    // Filters combine with search (AND).
    ui!.update(state({ owned: new Set([STARTER_SKIN_ID, OWNED_A]), locale: 'en' }));
    setSearch('');
    chooseCrate('spaceship');
    clickRarity('rare');
    expect(matched()).toBe(2);
    setSearch('  ASTRO ');
    expect(matched()).toBe(1);
    expect(visibleTiles()).toHaveLength(1);
    expect(visibleTiles()[0].dataset.skin).toBe('ship-astro-blaze');
    clickOwned('not-owned');
    expect(matched()).toBe(1);
    clickOwned('all');
    expect(matched()).toBe(1);

    // Clear sits inside the field and clears text only; crate, rarity and owned stay active.
    const clear = el('btn-collection-search-clear') as HTMLButtonElement;
    expect(clear.closest('.col-search')).toBe(el('collection-search-field'));
    clear.click();
    expect(el<HTMLInputElement>('collection-search').value).toBe('');
    expect(el('collection-crate-button-label').textContent).toBe(getCrate('spaceship').name);
    expect(el('collection-rarity-filters').querySelector('[data-rarity="rare"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(matched()).toBe(2);
    clickRarity('all');
    chooseCrate('all');
    expect(matched()).toBe(410);
    expect(el('collection-showing').textContent).toBe('Showing 410 of 410');
  });

  it('matches any part of EN and zh names with no match cap and handles empty search as no filter', () => {
    mount().open(state({ owned: new Set([STARTER_SKIN_ID, OWNED_A]) }));
    setSearch('   ');
    expect(matched()).toBe(410);
    expect(matched()).toBe(ALL_SKINS.length);

    // A common substring across many names returns every match, and all can be browsed in pages of 24.
    const common = ALL_SKINS.filter((skin) => skin.name.toLowerCase().includes('a')).length;
    setSearch('A');
    const expected = ALL_SKINS.filter(
      (skin) => skin.name.toLowerCase().includes('a') || zhName(skin.id).toLowerCase().includes('a'),
    ).length;
    expect(matched()).toBe(expected);
    expect(matched()).toBeGreaterThanOrEqual(common);

    // Single-character zh part matches any skin with it in either name.
    const zhChar = '宝';
    const zhExpected = ALL_SKINS.filter(
      (skin) => skin.name.includes(zhChar) || zhName(skin.id).includes(zhChar),
    ).length;
    setSearch(zhChar);
    expect(matched()).toBe(zhExpected);
  });
});

describe('collection filter and search: empty state and filters', () => {
  it('shows the exact EN/zh no-match line in the grid area, keeps controls live and never crashes', () => {
    const screen = mount();
    screen.open(state({ owned: new Set([STARTER_SKIN_ID, OWNED_A]) }));
    setSearch('NO SUCH SKIN ZZ');
    expect(matched()).toBe(0);
    expect(el('collection-showing').textContent).toBe('Showing 0 of 410');
    expect(el('collection-empty').hidden).toBe(false);
    expect(el('collection-empty').textContent).toBe(
      'No skins match these filters. Try another filter or clear search.',
    );
    expect(el('collection-empty').closest('.col-grid-wrap')).not.toBeNull();
    expect(el('collection-grid').hidden).toBe(true);
    expect(visibleTiles()).toHaveLength(0);

    // Controls stay usable while empty.
    clickRarity('secret');
    expect(matched()).toBe(0);
    expect(el('collection-empty').hidden).toBe(false);
    chooseCrate('animal');
    expect(matched()).toBe(0);
    clickOwned('not-owned');
    expect(matched()).toBe(0);
    setSearch('AURORA');
    expect(matched()).toBe(1);
    expect(el('collection-empty').hidden).toBe(true);
    expect(el('collection-grid').hidden).toBe(false);

    // zh empty state.
    screen.update(state({ owned: new Set([STARTER_SKIN_ID, OWNED_A]), locale: 'zh' }));
    setSearch('NO SUCH SKIN ZZ');
    expect(el('collection-empty').hidden).toBe(false);
    expect(el('collection-empty').textContent).toBe('没有符合条件的皮肤。换个筛选，或清除搜索。');
    expect(el('collection-showing').textContent).toBe('显示 0 / 410');

    // Clear clears text only: crate animal + rarity secret + owned not-owned remain, so one secret remains.
    (el('btn-collection-search-clear') as HTMLButtonElement).click();
    expect(el<HTMLInputElement>('collection-search').value).toBe('');
    expect(matched()).toBe(1);
    expect(el('collection-crate-button-label').textContent).toBe(t('crate.animal.name', 'zh'));
    expect(el('collection-rarity-filters').querySelector('[data-rarity="secret"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(el('collection-owned-filters').querySelector('[data-owned="not-owned"]')?.getAttribute('aria-pressed')).toBe('true');
    clickRarity('all');
    expect(matched()).toBe(10);
    clickOwned('all');
    expect(matched()).toBe(10);
    chooseCrate('all');
    expect(matched()).toBe(410);
  });
});

describe('collection filter and search: state, favourites, equipped and calm mode', () => {
  it('resets filters on reopen, keeps favourites/equipped, writes no filter key and has no network', () => {
    const owned = new Set([STARTER_SKIN_ID, OWNED_A, OWNED_B]);
    window.localStorage.setItem('nd.col.fav', JSON.stringify([OWNED_A]));
    const keysBefore = Object.keys(window.localStorage).sort();

    const screen = mount();
    screen.open(state({ owned, selected: OWNED_A }));
    expect(tiles().find((tile) => tile.dataset.skin === OWNED_A)?.dataset.equipped).toBe('true');
    expect(tiles().find((tile) => tile.dataset.skin === OWNED_A)?.querySelector('.col-tile__equipped')?.textContent).toBe(
      '✓ Equipped',
    );

    setSearch('TABBY');
    clickRarity('common');
    clickOwned('not-owned');
    chooseCrate('animal');
    expect(matched()).toBe(1);
    expect(window.localStorage.getItem('nd.col.fav')).toBe(JSON.stringify([OWNED_A]));
    expect(window.localStorage.getItem('nd.colFilter')).toBeNull();
    expect(window.localStorage.getItem('nd.colCrate')).toBeNull();
    expect(window.localStorage.getItem('nd.colSearch')).toBeNull();
    expect(Object.keys(window.localStorage).sort()).toEqual(keysBefore);

    // The equipped A is hidden by these filters, then returns with its equipped mark after Clear/reopen.
    screen.close();
    expect(el<HTMLInputElement>('collection-search').value).toBe('');
    screen.open(state({ owned, selected: OWNED_A }));
    expect(matched()).toBe(410);
    expect(el<HTMLInputElement>('collection-search').value).toBe('');
    expect(el('collection-showing').textContent).toBe('Showing 410 of 410');
    expect(el('collection-rarity-filters').querySelector('[data-rarity="all"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(el('collection-owned-filters').querySelector('[data-owned="all"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(el('collection-crate-button-label').textContent).toBe('All crates');
    expect(window.localStorage.getItem('nd.col.fav')).toBe(JSON.stringify([OWNED_A]));
    expect(Object.keys(window.localStorage).sort()).toEqual(keysBefore);
    const equippedTile = tiles().find((tile) => tile.dataset.skin === OWNED_A)!;
    expect(equippedTile.hidden).toBe(false);
    expect(equippedTile.dataset.equipped).toBe('true');
    expect(equippedTile.querySelector('.col-tile__equipped')?.hidden).toBe(false);

    // Equipped follows the live selected skin and shows when visible in a filtered view.
    chooseCrate('spaceship');
    expect(equippedTile.hidden).toBe(false);
    expect(equippedTile.classList.contains('is-equipped')).toBe(true);
    screen.update(state({ owned, selected: OWNED_B }));
    expect(equippedTile.dataset.equipped).toBe('false');
    const equippedB = tiles().find((tile) => tile.dataset.skin === OWNED_B)!;
    expect(equippedB.dataset.equipped).toBe('true');
    expect(Object.keys(window.localStorage).sort()).toEqual(keysBefore);
  });

  it('keeps the Selected and Equipped labels on separate tile edges', () => {
    const stateBlock = CSS.match(/\.col-tile__state,\s*\.skin-tile__state,\s*\.theme-tile__state\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(stateBlock).toContain('top: 2px;');
    expect(stateBlock).toContain('left: 2px;');
    const equippedBlocks = Array.from(CSS_BLOCK.matchAll(/\.col-tile__equipped\s*\{([^}]*)\}/g)).map((m) => m[1]);
    const equippedBlock = equippedBlocks.find((block) => block.includes('left: 4px;')) ?? '';
    expect(equippedBlock).toContain('bottom: calc(100% - var(--col-tile-box-size) + 4px);');
    expect(equippedBlock).toContain('left: 4px;');
    expect(equippedBlock).not.toContain('top:');
  });

  it('wraps Large-text skin names inside the tile at word boundaries', () => {
    const rule = CSS.match(/html\[data-text-size='l'\] \.col-tile__name\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(rule).toContain('white-space: normal;');
    expect(rule).toContain('overflow-wrap: break-word;');
    const base = CSS_BLOCK.match(/\.col-tile__name\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(base).toContain('white-space: nowrap;');

    // The one long single word breaks at a sensible compound point, not before one letter.
    const screen = mount();
    screen.open(state());
    const name = tiles().find((tile) => tile.dataset.skin === 'xmas-gingerbread')?.querySelector('.col-tile__name');
    expect(name?.textContent).toBe('GINGERBREAD');
    const wbr = name?.querySelector('wbr');
    expect(wbr?.previousSibling?.textContent).toBe('GINGER');
    expect(wbr?.nextSibling?.textContent).toBe('BREAD');

    // Narrow 343 px phones: only the two names that clip on the card edge get narrow wrap.
    const narrow = CSS.match(/@media \(max-width: 360px\) \{\s*\.col-tile__name--wrap\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(narrow).toContain('white-space: normal;');
    expect(narrow).toContain('overflow-wrap: break-word;');
    for (const [skin, label] of [['garden_mushroom', 'Moss Mushroom'], ['ship-solar-phoenix', 'SOLAR PHOENIX']]) {
      const el = tiles().find((tile) => tile.dataset.skin === skin)?.querySelector('.col-tile__name');
      expect(el?.textContent).toBe(label);
      expect(el?.classList.contains('col-tile__name--wrap')).toBe(true);
      expect(el?.querySelector('wbr')).toBeNull();
    }
    expect(name?.classList.contains('col-tile__name--wrap')).toBe(false);
  });

  it('is static under Calm Play and Reduce Motion, works offline and keeps save version 3 and dev tools on', () => {
    expect(CSS_BLOCK).toContain('transition: none !important;');
    expect(CSS_BLOCK).toContain("animation: none !important;");
    expect(CSS_BLOCK).not.toContain('@keyframes');
    expect(SOURCE).not.toContain('requestAnimationFrame');
    expect(SOURCE).not.toContain('setInterval');
    expect(SOURCE).not.toContain('setTimeout');
    expect(SOURCE).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|WebSocket/);

    const screen = mount();
    screen.open(state({ owned: new Set([STARTER_SKIN_ID, OWNED_A]), reduceMotion: true, calmPlay: true }));
    expect(el('screen-collection').classList.contains('is-reduce-motion')).toBe(true);
    expect(el('screen-collection').classList.contains('is-calm-play')).toBe(true);
    setSearch('neon');
    expect(matched()).toBe(
      ALL_SKINS.filter(
        (skin) => skin.name.toLowerCase().includes('neon') || zhName(skin.id).toLowerCase().includes('neon'),
      ).length,
    );
    chooseCrate('car');
    expect(matched()).toBe(1);
    expect(handlers.onSound).not.toHaveBeenCalled();
    expect(el('collection-crate-sheet-wrap').hidden).toBe(true);

    // Save guards stay untouched by this feature.
    expect(SAVE_VERSION).toBe(3);
    expect(DEV_TOOLS_ENABLED).toBe(true);
    expect(STRINGS.en['col.search.placeholder']).toBe('Search skins');
    expect(STRINGS.zh['col.filter.owned']).toBe('拥有');
  });
});
