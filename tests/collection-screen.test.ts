import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { CRATES, getCrate } from '../src/game/crates';
import { SaveStore } from '../src/game/save';
import { ALL_SKINS, STARTER_SKIN_ID } from '../src/game/skins';
import { STRINGS, t } from '../src/game/strings';
import {
  COLLECTION_STORAGE_KEYS,
  COLLECTION_TIER_COLORS,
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

const SECRET = ALL_SKINS.find((skin) => skin.collectionTier === 'secret')!;
const COMMON = ALL_SKINS.find((skin) => skin.collectionTier === 'common')!;
const OWNED_NON_STARTER = ALL_SKINS.find(
  (skin) => skin.collectionTier === 'common' && skin.id !== STARTER_SKIN_ID,
)!;
const MISSING_NON_SECRET = ALL_SKINS.find(
  (skin) => skin.collectionTier !== 'secret' && skin.id !== STARTER_SKIN_ID && skin.id !== OWNED_NON_STARTER.id,
)!;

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

function visibleTiles(): HTMLButtonElement[] {
  return Array.from(el('collection-grid').querySelectorAll<HTMLButtonElement>('.col-tile')).filter((tile) => !tile.hidden);
}

function tileFor(skinId: string): HTMLButtonElement {
  const found = el('collection-grid').querySelector<HTMLButtonElement>(`.col-tile[data-skin="${skinId}"]`);
  if (!found) throw new Error(`missing tile ${skinId}`);
  return found;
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

describe('collection screen: grid math and fixed layout', () => {
  it('uses 3 columns at 319 (97/14) and 5 at 692 (128/13), with 14-char names', () => {
    expect(CSS_BLOCK).toContain('grid-template-columns: repeat(3, 97px);');
    expect(CSS_BLOCK).toContain('gap: 14px;');
    expect(CSS_BLOCK).toContain('max-width: 319px;');
    expect(CSS_BLOCK).toContain('grid-template-columns: repeat(5, 128px);');
    expect(CSS_BLOCK).toContain('gap: 13px;');
    expect(CSS_BLOCK).toContain('max-width: 692px;');
    // 3 * 97 + 2 * 14 = 319 and 5 * 128 + 4 * 13 = 692.
    expect(3 * 97 + 2 * 14).toBe(319);
    expect(5 * 128 + 4 * 13).toBe(692);
    expect(CSS_BLOCK).toContain('width: 97px;');
    expect(CSS_BLOCK).toContain('height: 97px;');
    expect(CSS_BLOCK).toContain('width: 128px;');
    expect(CSS_BLOCK).toContain('height: 128px;');
    // The live names never exceed the 14-character one-line limit.
    for (const skin of ALL_SKINS) expect(skin.name.length, skin.id).toBeLessThanOrEqual(14);
    expect(CSS_BLOCK).toContain('font-size: 11px;');
    expect(CSS_BLOCK).toContain('white-space: nowrap;');
    // Entry points: 96x96 home tile, 44 px shop row, 48x48 back button with 12 px inset.
    expect(HTML).toContain('id="btn-collection"');
    expect(HTML).toContain('Collection');
    expect(HTML).toContain('图鉴');
    expect(HTML).toContain('id="btn-shop-collection"');
    expect(HTML).toContain('id="collection-detail-backdrop"');
    expect(CSS_BLOCK).toContain('width: 96px;');
    expect(CSS_BLOCK).toContain('height: 96px;');
    expect(CSS_BLOCK).toContain('height: 44px;');
    expect(CSS_BLOCK).toContain('width: 48px;');
    expect(CSS_BLOCK).toContain('height: 48px;');
    expect(CSS_BLOCK).toContain('top: calc(var(--safe-top) + 12px);');
    expect(CSS_BLOCK).toContain('left: calc(var(--safe-left) + 12px);');
    // Filter chips are 44 px high.
    expect(CSS_BLOCK).toContain('height: 44px;');
    expect(CSS_BLOCK).toContain('min-height: 44px;');
    // ID overrides keep the detail preview square and the Equip button full width / 48 high.
    expect(CSS_BLOCK).toContain('#collection-detail-canvas');
    expect(CSS_BLOCK).toContain('#btn-collection-equip');
    expect(CSS_BLOCK).toContain('height: 48px;');
  });

  it('has exact EN / zh strings and within their max lengths', () => {
    const pairs: [string, string, string, number, number][] = [
      ['col.title', 'Collection', '图鉴', 10, 2],
      ['col.total', '{n}/{total}', '{n}/{total}', 5, 5],
      ['col.f.all', 'All', '全部', 3, 2],
      ['col.f.fav', 'Favorites', '收藏', 12, 4],
      ['col.starred', 'Starred', '已收藏', 12, 4],
      ['col.f.own', 'Owned', '已拥有', 5, 3],
      ['col.f.miss', 'Missing', '未拥有', 7, 3],
      ['col.crate.all', 'All crates', '全部宝箱', 10, 4],
      ['col.crate.prog', '{crate} · {n}/10', '{crate} · {n}/10', 24, 24],
      ['col.secret', '???', '???', 3, 3],
      ['col.secret.tag', 'Secret', '隐藏', 6, 2],
      ['col.empty', 'Nothing here yet.', '这里还没有内容。', 18, 8],
      ['col.detail.crate', 'From {crate}', '来自 {crate}', 24, 14],
      ['col.detail.owned', 'Owned', '已拥有', 5, 3],
      ['col.detail.missing', 'Not owned yet', '尚未拥有', 14, 5],
      ['col.detail.secret', 'Secret skin', '隐藏皮肤', 11, 4],
      ['col.equip', 'Equip', '装备', 5, 2],
      ['col.equipped', 'Equipped', '已装备', 8, 3],
    ];
    for (const [key, en, zh, enMax, zhMax] of pairs) {
      expect(STRINGS.en[key]).toBe(en);
      expect(STRINGS.zh[key]).toBe(zh);
      // Template keys are measured on their rendered values below, not on their braces.
      if (!en.includes('{')) expect((STRINGS.en[key] ?? '').length, `${key} en max`).toBeLessThanOrEqual(enMax);
      if (!zh.includes('{')) expect((STRINGS.zh[key] ?? '').length, `${key} zh max`).toBeLessThanOrEqual(zhMax);
    }
    expect('1/120'.length).toBeLessThanOrEqual(5);
    expect('Collected 1 of 120'.length).toBeLessThanOrEqual(20);
    expect('已收集 1/120'.length).toBeLessThanOrEqual(10);
    expect(t('col.total.full', 'en')).toBe('Collected {n} of {total}');
    expect(t('col.total.full', 'zh')).toBe('已收集 {n}/{total}');
    expect(t('col.total.full', 'en').replace('{n}', '1').replace('{total}', '120').length).toBeLessThanOrEqual(20);
    expect(t('col.total.full', 'zh').replace('{n}', '1').replace('{total}', '120').length).toBeLessThanOrEqual(10);
    expect(STRINGS.en['col.tier.uncommon']).toBe('Uncommon');
    expect(STRINGS.zh['col.tier.mythic']).toBe('神话');
    expect(COLLECTION_STORAGE_KEYS).toEqual({ filter: 'nd.colFilter', crate: 'nd.colCrate', last: 'nd.colLast', fav: 'nd.col.fav', wish: 'nd.col.wish' });
  });
});

describe('collection screen: live ownership and secret hiding', () => {
  it('shows the shared crate bucket names for a legendary skin in EN and zh', () => {
    const legendary = ALL_SKINS.find((skin) => skin.collectionTier === 'legendary')!;
    const owned = new Set([STARTER_SKIN_ID, legendary.id]);
    const screen = mount();
    screen.open(state({ owned }));
    tileFor(legendary.id).click();
    expect(el('collection-detail-tier').textContent).toBe('Epic');
    screen.update(state({ owned, locale: 'zh' }));
    expect(el('collection-detail-tier').textContent).toBe('史诗');
    expect(el('collection-detail-tier').textContent).not.toContain('传说');
  });

  it('reads ownership from the live save only and never counts unknown ids', () => {
    const fresh = new SaveStore();
    const owned = new Set([...fresh.current.owned, 'not-a-live-skin']);
    mount().open(state({ owned, selected: fresh.current.skin }));
    expect(el('collection-count').textContent).toBe(`Collected 1 of ${ALL_SKINS.length}`);
    expect(visibleTiles()).toHaveLength(24);
    expect(el('collection-showing').textContent).toBe('Showing 410 of 410');
    expect(tileFor(STARTER_SKIN_ID).classList.contains('is-owned')).toBe(true);
    expect(tileFor(MISSING_NON_SECRET.id).classList.contains('is-missing')).toBe(true);
    expect(tileFor(STARTER_SKIN_ID).style.getPropertyValue('--tier-color')).toBe(COLLECTION_TIER_COLORS.common);
    expect(el('collection-progress-fill').style.width).toBe(`${(1 / ALL_SKINS.length) * 100}%`);
  });

  it('hides every secret detail while missing and shows it only when owned', () => {
    const owned = new Set([STARTER_SKIN_ID, OWNED_NON_STARTER.id]);
    const screen = mount();
    screen.open(state({ owned }));

    const secretTile = tileFor(SECRET.id);
    expect(secretTile.classList.contains('is-secret-missing')).toBe(true);
    expect(secretTile.querySelector('.col-tile__name')?.textContent).toBe('???');
    expect(secretTile.querySelector('.col-tile__tierline')?.textContent).toBe('Secret');
    expect(secretTile.getAttribute('aria-label')).not.toContain(SECRET.name);
    expect(secretTile.textContent).not.toContain(SECRET.name);
    expect(secretTile.textContent).not.toContain(getCrate(SECRET.crate!).name);
    expect(secretTile.textContent).not.toMatch(/odds|%|spark/i);

    secretTile.click();
    expect(el('collection-detail').classList.contains('is-open')).toBe(true);
    expect(el('collection-detail-name').textContent).toBe('???');
    expect(el('collection-detail-status').textContent).toBe('Secret skin');
    expect((el('collection-detail-tier') as HTMLParagraphElement).hidden).toBe(true);
    expect((el('collection-detail-crate') as HTMLParagraphElement).hidden).toBe(true);
    expect((el('btn-collection-equip') as HTMLButtonElement).hidden).toBe(true);
    expect(el('collection-detail').textContent).not.toContain(SECRET.name);
    expect(el('collection-detail').textContent).not.toContain(getCrate(SECRET.crate!).name);
    expect(el('collection-detail').textContent).not.toMatch(/odds|%|get it|spark|equip/i);

    // A missing normal skin still shows its name and tier, but cannot be equipped.
    el('btn-collection-detail-close').click();
    tileFor(MISSING_NON_SECRET.id).click();
    expect(el('collection-detail-name').textContent).toBe(MISSING_NON_SECRET.name);
    expect(el('collection-detail-status').textContent).toBe('Not owned yet');
    expect((el('collection-detail-tier') as HTMLParagraphElement).hidden).toBe(false);
    expect((el('collection-detail-crate') as HTMLParagraphElement).hidden).toBe(false);
    expect((el('btn-collection-equip') as HTMLButtonElement).hidden).toBe(true);
    expect(el('collection-detail').textContent).not.toMatch(/odds|%|get it|spark|equip/i);

    // Once the live save owns the secret, the real name, tier and equip button appear.
    screen.update(state({ owned: new Set([...owned, SECRET.id]) }));
    tileFor(SECRET.id).click();
    expect(el('collection-detail-name').textContent).toBe(SECRET.name);
    expect(el('collection-detail-status').textContent).toBe('Owned');
    expect((el('collection-detail-tier') as HTMLParagraphElement).hidden).toBe(false);
    expect((el('collection-detail-tier') as HTMLParagraphElement).textContent).toBe('Secret');
    expect((el('btn-collection-equip') as HTMLButtonElement).hidden).toBe(false);
    expect(tileFor(SECRET.id).querySelector('.col-tile__name')?.textContent).toBe(SECRET.name);
  });
});

describe('collection screen: filters, crate sheet, empty state and reset', () => {
  it('opens with 24 cards per page, filters in memory and resets on reopen', () => {
    mount().open(state());
    expect(visibleTiles()).toHaveLength(24);
    expect(el('collection-showing').textContent).toBe('Showing 410 of 410');
    expect((el('collection-crate-progress') as HTMLParagraphElement).hidden).toBe(true);

    const ownedChips = Array.from(el('collection-owned-filters').querySelectorAll<HTMLButtonElement>('.col-chip'));
    expect(ownedChips.map((chip) => chip.textContent)).toEqual(['All', 'Not owned']);
    (ownedChips[1] as HTMLButtonElement).click();
    expect(el('collection-showing').textContent).toBe('Showing 409 of 410');
    expect(window.localStorage.getItem('nd.colFilter')).toBeNull();
    expect(window.localStorage.getItem('nd.colCrate')).toBeNull();

    // Crate opens a sheet with All crates + 41 live crate rows.
    (el('collection-crate-button') as HTMLButtonElement).click();
    const rows = Array.from(el('collection-crate-list').querySelectorAll<HTMLButtonElement>('.col-crate-row'));
    expect(rows[0].textContent).toBe('All crates');
    expect(rows).toHaveLength(CRATES.length + 1);
    for (const crate of CRATES) expect(rows.some((row) => row.dataset.crate === crate.id)).toBe(true);

    (el('collection-crate-list').querySelector('[data-crate="animal"]') as HTMLButtonElement).click();
    expect(visibleTiles()).toHaveLength(10);
    expect(el('collection-showing').textContent).toBe('Showing 10 of 410');
    expect(window.localStorage.getItem('nd.colCrate')).toBeNull();

    // Close and reopen: filters reset; ownership still comes from the live save only.
    const ownedBefore = new Set([STARTER_SKIN_ID, OWNED_NON_STARTER.id]);
    ui!.close();
    ui!.open(state({ owned: ownedBefore }));
    expect(el('collection-showing').textContent).toBe('Showing 410 of 410');
    expect(el('collection-owned-filters').querySelector('[data-owned="not-owned"]')?.getAttribute('aria-pressed')).toBe('false');
    expect(el('collection-crate-button-label').textContent).toBe('All crates');
    expect(visibleTiles()).toHaveLength(24);

    const animal = getCrate('animal');
    expect(animal).toBeTruthy();
    expect(CRATES).toHaveLength(41);
  });

  it('records the last opened skin id for scroll restore only', () => {
    mount().open(state());
    tileFor(COMMON.id).click();
    expect(window.localStorage.getItem('nd.colLast')).toBe(COMMON.id);
    expect(window.localStorage.getItem('nd.colFilter')).toBeNull();
    expect(window.localStorage.getItem('nd.colCrate')).toBeNull();
  });
});

describe('collection screen: equip only owned skins once', () => {
  it('equips an owned skin once and never equips a missing skin', () => {
    const save = new SaveStore();
    expect(save.equipSkin(OWNED_NON_STARTER.id)).toBe(false);
    save.mergeWrite({ owned: [STARTER_SKIN_ID, OWNED_NON_STARTER.id] });
    expect(save.equipSkin(OWNED_NON_STARTER.id)).toBe(true);
    expect(save.current.skin).toBe(OWNED_NON_STARTER.id);
    expect(save.equipSkin(OWNED_NON_STARTER.id)).toBe(false);

    const owned = new Set(save.current.owned);
    mount().open(state({ owned, selected: STARTER_SKIN_ID }));
    tileFor(OWNED_NON_STARTER.id).click();
    const equip = el('btn-collection-equip') as HTMLButtonElement;
    expect(equip.hidden).toBe(false);
    expect(equip.disabled).toBe(false);
    expect(equip.textContent).toBe('Equip');
    equip.click();
    expect(handlers.onEquip).toHaveBeenCalledTimes(1);
    expect(handlers.onEquip).toHaveBeenCalledWith(OWNED_NON_STARTER.id);

    // The game applies the save and refreshes: the button becomes Equipped and disabled.
    ui!.update(state({ owned: new Set([...owned, OWNED_NON_STARTER.id]), selected: OWNED_NON_STARTER.id }));
    expect(equip.textContent).toBe('Equipped');
    expect(equip.disabled).toBe(true);
    equip.click();
    expect(handlers.onEquip).toHaveBeenCalledTimes(1);

    // Missing skin: no button and no handler call.
    el('btn-collection-detail-close').click();
    tileFor(MISSING_NON_SECRET.id).click();
    expect((el('btn-collection-equip') as HTMLButtonElement).hidden).toBe(true);
    expect((el('btn-collection-equip') as HTMLButtonElement).disabled).toBe(true);
    (el('btn-collection-equip') as HTMLButtonElement).click();
    expect(handlers.onEquip).toHaveBeenCalledTimes(1);
  });
});

describe('collection screen: Calm Play and Reduce Motion', () => {
  it('both ON: cut transition, no sound on tile tap, no particles, no pulse', () => {
    window.localStorage.setItem('nd.calmPlay', 'true');
    const screen = mount();
    screen.open(state({ reduceMotion: true, calmPlay: true }));
    expect(el('screen-collection').classList.contains('is-reduce-motion')).toBe(true);
    expect(el('screen-collection').classList.contains('is-calm-play')).toBe(true);
    expect(el('screen-collection').dataset.calmPlay).toBe('true');

    tileFor(STARTER_SKIN_ID).click();
    expect(handlers.onSound).not.toHaveBeenCalled();
    expect(el('collection-detail').classList.contains('is-open')).toBe(true);
    el('btn-collection-detail-close').click();
    expect(handlers.onSound).not.toHaveBeenCalled();

    // CSS: cuts under Reduce Motion, 160 ms fade under Calm Play, no keyframes or animation.
    expect(CSS_BLOCK).toContain('transition: none !important;');
    expect(CSS_BLOCK).toContain('.col-screen.is-reduce-motion .col-sheet');
    expect(CSS_BLOCK).toContain('transition: opacity 160ms ease;');
    expect(CSS_BLOCK).not.toContain('@keyframes');
    const cssWithoutNone = CSS_BLOCK.replace(/animation:\s*none\s*!important;/g, '').replace(/animation:\s*none;/g, '');
    expect(cssWithoutNone).not.toMatch(/infinite|animation-name|animation:/);
    expect(SOURCE).not.toContain('requestAnimationFrame');
    expect(SOURCE).not.toContain('setInterval');
    expect(SOURCE).not.toContain('collection-detail__particle');
    expect(HTML.slice(HTML.indexOf('id="screen-collection"'), HTML.indexOf('<!-- Leaderboard -->'))).not.toContain('<img');
  });

  it('Calm Play alone: fades 160 ms and suppresses the tile tap sound; normal mode clicks once', () => {
    const screen = mount();
    screen.open(state({ reduceMotion: false, calmPlay: true }));
    expect(el('screen-collection').classList.contains('is-calm-play')).toBe(true);
    expect(el('screen-collection').classList.contains('is-reduce-motion')).toBe(false);
    tileFor(STARTER_SKIN_ID).click();
    expect(handlers.onSound).not.toHaveBeenCalled();

    ui!.close();
    ui!.setCalmPlay(false);
    ui!.open(state({ reduceMotion: false }));
    expect(el('screen-collection').classList.contains('is-calm-play')).toBe(false);
    expect(el('screen-collection').classList.contains('is-reduce-motion')).toBe(false);
    tileFor(STARTER_SKIN_ID).click();
    expect(handlers.onSound).toHaveBeenCalledTimes(1);
  });

  it('closes the sheet by outside tap, X button and downward swipe', () => {
    const screen = mount();
    screen.open(state({ reduceMotion: true, calmPlay: true }));
    const detail = el('collection-detail');

    tileFor(STARTER_SKIN_ID).click();
    expect(detail.classList.contains('is-open')).toBe(true);
    el('collection-detail-backdrop').click();
    expect(detail.classList.contains('is-open')).toBe(false);

    tileFor(STARTER_SKIN_ID).click();
    el('btn-collection-detail-close').click();
    expect(detail.classList.contains('is-open')).toBe(false);

    tileFor(STARTER_SKIN_ID).click();
    const sheet = el('collection-detail-sheet');
    sheet.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    sheet.dispatchEvent(new Event('pointerup', { bubbles: true }));
    expect(detail.classList.contains('is-open')).toBe(true);
    const down = new Event('touchstart', { bubbles: true }) as TouchEvent;
    Object.defineProperty(down, 'touches', { value: [{ clientY: 100 }] });
    const move = new Event('touchmove', { bubbles: true }) as TouchEvent;
    Object.defineProperty(move, 'touches', { value: [{ clientY: 190 }] });
    sheet.dispatchEvent(down);
    sheet.dispatchEvent(move);
    sheet.dispatchEvent(new Event('touchend', { bubbles: true }));
    expect(detail.classList.contains('is-open')).toBe(false);
  });
});
