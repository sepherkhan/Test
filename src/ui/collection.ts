/**
 * SKIN COLLECTION screen.
 *
 * Live catalogue only: total counts, crate chips and ownership all come from
 * the live crate data and the live save. The screen is calm by design: tiles
 * and the detail preview are static code-drawn stills, with no loops, no
 * pulsing, no particles and no flashing. Calm Play and Reduce Motion change
 * only the sheet transition and tap sound.
 */

import {
  COLLECTION_SKINS,
  drawOrbArt,
  isSkinId,
  type CollectionTier,
  type CrateId,
  type SkinDef,
} from '../game/skins';
import { CRATES, getCrate } from '../game/crates';
import { announce, focusElement } from './a11y';
import {
  CRATE_MILESTONE_SKINS,
  crateMilestoneProgress,
  milestonesCompletedCount,
  readCratePaid,
} from '../game/crateMilestones';
import type { SoundName } from '../game/cues';
import { t, type Locale } from '../game/strings';
import { tierBucketLabel } from '../game/tierLabels';
import { collectionLeft, collectionTotalLeftLine } from '../game/retention';
import { setRetentionLine } from './retention';

export interface CollectionUIHandlers {
  onClose: () => void;
  onEquip: (skinId: string) => void;
  onClaimCrate?: (crateId: CrateId) => void;
  onSound: (name: SoundName) => void;
}

export interface CollectionViewState {
  owned: ReadonlySet<string>;
  selected: string;
  reduceMotion: boolean;
  /** Calm Play switch. When omitted, read from `nd.calmPlay` / the live save. */
  calmPlay?: boolean;
  locale?: Locale;
  /** Kept for older callers; ownership still comes from `owned` only. */
  haptics?: boolean;
  balance?: number;
  clearedLevels?: ReadonlySet<number>;
  /** Paid crate milestone ids. When omitted, read from `nd.st.cratePaid`. */
  cratePaid?: ReadonlySet<CrateId>;
}

export type CollectionFilter = 'all' | 'fav' | 'own' | 'miss';
export type CollectionCrateFilter = 'all' | CrateId;
export type CollectionRarityFilter = 'all' | 'common' | 'rare' | 'epic' | 'legendary' | 'secret';
export type CollectionOwnedFilter = 'all' | 'not-owned';

export interface CollectionQueryState {
  search: string;
  crate: CollectionCrateFilter;
  rarity: CollectionRarityFilter;
  owned: CollectionOwnedFilter;
  wishlist: boolean;
}

/** Cards shown per page; the list loads the next 24 when the player scrolls down. */
export const COLLECTION_PAGE_SIZE = 24;
export const COLLECTION_RARITIES: readonly CollectionRarityFilter[] = [
  'all',
  'common',
  'rare',
  'epic',
  'legendary',
  'secret',
];
export const COLLECTION_OWNED_FILTERS: readonly CollectionOwnedFilter[] = ['all', 'not-owned'];

export const COLLECTION_STORAGE_KEYS = Object.freeze({
  filter: 'nd.colFilter',
  crate: 'nd.colCrate',
  last: 'nd.colLast',
  fav: 'nd.col.fav',
  wish: 'nd.col.wish',
});

/** Kept for older imports; the live filter row uses rarity + owned + crate + search. */
export const COLLECTION_FILTERS: readonly CollectionFilter[] = ['all', 'fav', 'own', 'miss'];
/** Maximum number of saved favorite skin ids (one per live skin). */
export const COLLECTION_FAVORITES_MAX = COLLECTION_SKINS.length;
/** Maximum number of skins in the local wishlist, newest first. */
export const COLLECTION_WISHLIST_MAX = 12;

type TierName = CollectionTier | 'uncommon' | 'mythic';

interface CollectionItem {
  skin: SkinDef;
  tier: CollectionTier;
  crateId: CrateId | null;
}

const DEFAULT_QUERY: CollectionQueryState = Object.freeze({
  search: '',
  crate: 'all',
  rarity: 'all',
  owned: 'all',
  wishlist: false,
});

/** The five live rarity chips. Uncommon shares the Common bucket so the counts sum to 410. */
const RARITY_TIERS: Readonly<Record<Exclude<CollectionRarityFilter, 'all'>, readonly CollectionTier[]>> = Object.freeze({
  common: ['common', 'uncommon'],
  rare: ['rare'],
  epic: ['epic'],
  legendary: ['legendary'],
  secret: ['secret'],
});

interface CrateTileEls {
  root: HTMLElement;
  name: HTMLElement;
  progress: HTMLElement;
  claim: HTMLButtonElement;
}

/** Tier colours fixed by the collection spec. Secret shares the pink top tier. */
export const COLLECTION_TIER_COLORS: Readonly<Record<TierName, string>> = Object.freeze({
  common: '#A9A3C9',
  uncommon: '#38E07B',
  rare: '#35F2FF',
  epic: '#8A5CFF',
  legendary: '#FFD36B',
  mythic: '#FF3EA5',
  secret: '#FF3EA5',
});

const LIVE_CRATES: readonly CrateId[] = CRATES.map((crate) => crate.id);

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`NEON DODGE: missing element #${id}`);
  return el as T;
}

function format(template: string, vars: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : whole,
  );
}

function readKey(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeKey(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* Storage may be blocked; the screen still works for this session. */
  }
}

function sanitizeFavoriteIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of value) {
    if (typeof raw !== 'string' || seen.has(raw) || !isSkinId(raw)) continue;
    seen.add(raw);
    out.push(raw);
    if (out.length >= COLLECTION_FAVORITES_MAX) break;
  }
  return out;
}

/** Read `nd.col.fav`, drop unknown/duplicate ids and clean the stored list on load. */
export function loadFavoriteIds(): string[] {
  const raw = readKey(COLLECTION_STORAGE_KEYS.fav);
  if (raw === null) return [];
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }
  const clean = sanitizeFavoriteIds(parsed);
  const serialized = JSON.stringify(clean);
  if (serialized !== raw) writeKey(COLLECTION_STORAGE_KEYS.fav, serialized);
  return clean;
}

function sanitizeWishlistIds(value: unknown, owned?: ReadonlySet<string>): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of value) {
    if (typeof raw !== 'string' || seen.has(raw) || !isSkinId(raw) || (owned && owned.has(raw))) continue;
    seen.add(raw);
    out.push(raw);
    if (out.length >= COLLECTION_WISHLIST_MAX) break;
  }
  return out;
}

/** Read `nd.col.wish`, drop unknown/duplicate/owned ids, cap at 12 and clean on load. */
export function loadWishlistIds(owned?: ReadonlySet<string>): string[] {
  const raw = readKey(COLLECTION_STORAGE_KEYS.wish);
  if (raw === null) return [];
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }
  const clean = sanitizeWishlistIds(parsed, owned);
  const serialized = JSON.stringify(clean);
  if (serialized !== raw) writeKey(COLLECTION_STORAGE_KEYS.wish, serialized);
  return clean;
}

function isCrateFilter(value: unknown): value is CollectionCrateFilter {
  return value === 'all' || (typeof value === 'string' && LIVE_CRATES.includes(value as CrateId));
}

function isRarityFilter(value: unknown): value is CollectionRarityFilter {
  return value === 'all' || RARITY_TIERS[value as Exclude<CollectionRarityFilter, 'all'>] !== undefined;
}

function isOwnedFilter(value: unknown): value is CollectionOwnedFilter {
  return value === 'all' || value === 'not-owned';
}

function tierMatchesRarity(tier: CollectionTier, rarity: CollectionRarityFilter): boolean {
  return rarity === 'all' || RARITY_TIERS[rarity].includes(tier);
}

function loadLastSkinId(): string | null {
  return readKey(COLLECTION_STORAGE_KEYS.last);
}

/** True when Calm Play is on in the plain mirror or in the live save. */
export function readCalmPlayEnabled(): boolean {
  const mirror = readKey('nd.calmPlay');
  if (mirror === 'true') return true;
  if (mirror === 'false') return false;
  const raw = readKey('neonDodge.save');
  if (!raw) return false;
  try {
    const parsed: unknown = JSON.parse(raw);
    return Boolean(parsed && typeof parsed === 'object' && (parsed as { calmPlay?: unknown }).calmPlay === true);
  } catch {
    return false;
  }
}

function buildItems(): CollectionItem[] {
  return COLLECTION_SKINS.map((skin) => ({
    skin,
    tier: skin.collectionTier ?? skin.character?.tier ?? 'common',
    crateId: skin.crate ?? null,
  }));
}

function tierColor(tier: CollectionTier): string {
  return COLLECTION_TIER_COLORS[tier as TierName] ?? COLLECTION_TIER_COLORS.common;
}

function crateLabel(crateId: CrateId | null, locale: Locale): string {
  if (!crateId) return '';
  if (locale === 'zh') {
    const key = `crate.${crateId}.name`;
    const localized = t(key, 'zh');
    if (localized !== key) return localized;
  }
  return getCrate(crateId).name;
}

function skinLabel(skin: SkinDef, locale: Locale): string {
  if (locale === 'zh') {
    const key = `skin.${skin.id}.name`;
    const localized = t(key, 'zh');
    if (localized !== key) return localized;
  }
  return skin.name;
}

// Single-word skin names that need a sensible break point when Large text wraps them.
// The <wbr> is invisible while the name fits or wraps at a space; normal text stays nowrap.
const TILE_NAME_BREAKS: Record<string, readonly [string, string]> = {
  GINGERBREAD: ['GINGER', 'BREAD'],
};

// Names with a natural space that can wrap at normal text on 360 px and narrower phones.
// At wider sizes they stay on one line, so 390/1024 normal text is unchanged.
const NARROW_TILE_NAME_WRAP = new Set(['Moss Mushroom', 'SOLAR PHOENIX']);

function setTileName(el: HTMLElement, text: string): void {
  el.classList.toggle('col-tile__name--wrap', NARROW_TILE_NAME_WRAP.has(text));
  const parts = TILE_NAME_BREAKS[text];
  if (!parts) {
    el.textContent = text;
    return;
  }
  el.replaceChildren(document.createTextNode(parts[0]), document.createElement('wbr'), document.createTextNode(parts[1]));
}

function tierLabel(tier: CollectionTier, locale: Locale): string {
  return tierBucketLabel(tier, locale);
}

function isSecretTier(tier: CollectionTier): boolean {
  return tier === 'secret';
}

export class CollectionUI {
  private readonly handlers: CollectionUIHandlers;
  private readonly screen: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly totalEl: HTMLElement;
  private readonly progressFill: HTMLElement;
  private readonly progressBar: HTMLElement;
  private readonly milestonesEl: HTMLElement;
  private readonly searchInput: HTMLInputElement;
  private readonly clearButton: HTMLButtonElement;
  private readonly crateButton: HTMLButtonElement;
  private readonly crateButtonLabel: HTMLElement;
  private readonly rarityRow: HTMLElement;
  private readonly ownedRow: HTMLElement;
  private readonly showingEl: HTMLElement;
  private readonly crateTilesEl: HTMLElement;
  private readonly crateProgress: HTMLElement;
  private readonly empty: HTMLElement;
  private readonly grid: HTMLElement;
  private readonly gridWrap: HTMLElement;
  private readonly crateSheetWrap: HTMLElement;
  private readonly crateSheetTitle: HTMLElement;
  private readonly crateSheetClose: HTMLButtonElement;
  private readonly crateBackdrop: HTMLButtonElement;
  private readonly crateList: HTMLElement;
  private readonly detail: HTMLElement;
  private readonly sheet: HTMLElement;
  private readonly detailBackdrop: HTMLButtonElement;
  private readonly detailCanvas: HTMLCanvasElement;
  private readonly detailName: HTMLElement;
  private readonly detailTier: HTMLElement;
  private readonly detailCrate: HTMLElement;
  private readonly detailStatus: HTMLElement;
  private readonly equipButton: HTMLButtonElement;
  private readonly detailClose: HTMLButtonElement;
  private readonly backButton: HTMLButtonElement;
  private readonly leftLine: HTMLElement;

  private readonly items: readonly CollectionItem[] = buildItems();
  private readonly itemById = new Map<string, CollectionItem>();
  private readonly tiles = new Map<string, HTMLElement>();
  private readonly tileStars = new Map<string, HTMLButtonElement>();
  private readonly tileCanvases = new Map<string, HTMLCanvasElement>();
  private readonly tileNames = new Map<string, HTMLElement>();
  private readonly tileTierLines = new Map<string, HTMLElement>();
  private readonly tileStates = new Map<string, HTMLElement>();
  private readonly tileEquipped = new Map<string, HTMLElement>();
  private readonly rarityButtons = new Map<CollectionRarityFilter, HTMLButtonElement>();
  private readonly ownedButtons = new Map<CollectionOwnedFilter, HTMLButtonElement>();
  private readonly wishlistChip: HTMLButtonElement;
  private readonly wishlistClear: HTMLButtonElement;
  private readonly wishlistState: HTMLElement;
  private readonly wishlistButton: HTMLButtonElement;
  private readonly wishlistNote: HTMLElement;
  private readonly crateRows = new Map<CollectionCrateFilter, HTMLButtonElement>();
  private readonly crateTiles = new Map<CrateId, CrateTileEls>();

  private state: CollectionViewState = {
    owned: new Set<string>(),
    selected: '',
    reduceMotion: false,
  };
  private query: CollectionQueryState = { ...DEFAULT_QUERY };
  private visiblePage = 1;
  private matchedCount = 0;
  private shownCount = 0;
  private crateSheetOpen = false;
  private crateSheetOpener: HTMLElement | null = null;
  private favorites = new Set<string>();
  private wishlist: string[] = [];
  private wishlistConfirm = false;
  private wishlistCapBlocked = false;
  private detailId: string | null = null;
  private lastOpenedId: string | null = loadLastSkinId();
  private isOpen = false;
  private calmPlay = false;
  private locale: Locale = 'en';
  private drawnTiles = 0;
  private drawCalls = 0;
  private dragStartY: number | null = null;
  private dragDy = 0;

  constructor(handlers: CollectionUIHandlers) {
    this.handlers = handlers;
    this.screen = byId('screen-collection');
    this.titleEl = byId('collection-title');
    this.totalEl = byId('collection-count');
    this.progressFill = byId('collection-progress-fill');
    this.progressBar = byId('collection-progress');
    this.milestonesEl = byId('collection-milestones');
    this.searchInput = byId<HTMLInputElement>('collection-search');
    this.clearButton = byId<HTMLButtonElement>('btn-collection-search-clear');
    this.crateButton = byId<HTMLButtonElement>('collection-crate-button');
    this.crateButtonLabel = byId('collection-crate-button-label');
    this.rarityRow = byId('collection-rarity-filters');
    this.ownedRow = byId('collection-owned-filters');
    this.wishlistChip = byId<HTMLButtonElement>('collection-wishlist-filter');
    this.wishlistClear = byId<HTMLButtonElement>('btn-collection-wishlist-clear');
    this.wishlistState = byId('collection-wishlist-state');
    this.wishlistButton = byId<HTMLButtonElement>('btn-collection-wishlist');
    this.wishlistNote = byId('collection-wishlist-note');
    this.showingEl = byId('collection-showing');
    this.crateTilesEl = byId('collection-crate-tiles');
    this.crateProgress = byId('collection-crate-progress');
    this.empty = byId('collection-empty');
    this.grid = byId('collection-grid');
    this.gridWrap = byId('collection-grid-wrap');
    this.crateSheetWrap = byId('collection-crate-sheet-wrap');
    this.crateSheetTitle = byId('collection-crate-sheet-title');
    this.crateSheetClose = byId<HTMLButtonElement>('btn-collection-crate-close');
    this.crateBackdrop = byId<HTMLButtonElement>('collection-crate-backdrop');
    this.crateList = byId('collection-crate-list');
    this.detail = byId('collection-detail');
    this.sheet = byId('collection-detail-sheet');
    this.detailBackdrop = byId<HTMLButtonElement>('collection-detail-backdrop');
    this.detailCanvas = byId<HTMLCanvasElement>('collection-detail-canvas');
    this.detailName = byId('collection-detail-name');
    this.detailTier = byId('collection-detail-tier');
    this.detailCrate = byId('collection-detail-crate');
    this.detailStatus = byId('collection-detail-status');
    this.equipButton = byId<HTMLButtonElement>('btn-collection-equip');
    this.detailClose = byId<HTMLButtonElement>('btn-collection-detail-close');
    this.backButton = byId<HTMLButtonElement>('btn-collection-back');
    this.leftLine = byId('collection-left');

    for (const item of this.items) this.itemById.set(item.skin.id, item);
    this.calmPlay = readCalmPlayEnabled();
    this.favorites = new Set(loadFavoriteIds());
    this.buildTiles();
    this.buildRarityChips();
    this.buildOwnedChips();
    this.buildCrateRows();
    this.buildCrateTiles();
    this.bind();
    this.applyMode();
    this.resetQuery();
    this.syncLabels();
    this.syncControls();
    this.applyFilters(true);
    this.renderHeader();
    this.updateLeft();
  }

  /** Skin currently open in the detail sheet, or null when closed. */
  get detailSkinId(): string | null {
    return this.detailId;
  }

  /** True when Calm Play is active for this screen. */
  get calmPlayActive(): boolean {
    return this.calmPlay;
  }

  open(state: CollectionViewState): void {
    this.state = state;
    this.locale = state.locale ?? 'en';
    this.calmPlay = state.calmPlay ?? readCalmPlayEnabled();
        this.isOpen = true;
    this.favorites = new Set(loadFavoriteIds());
    this.wishlist = loadWishlistIds(state.owned);
    this.wishlistConfirm = false;
    this.wishlistCapBlocked = false;
    this.lastOpenedId = loadLastSkinId();
    this.detailId = null;
    this.detail.classList.remove('is-open');
    this.detail.setAttribute('aria-hidden', 'true');
    this.sheet.style.transform = '';
    this.dragStartY = null;
    this.dragDy = 0;
    this.closeCrateSheet(false);
    this.resetQuery();
    this.applyMode();
    this.syncLabels();
    this.syncControls();
    this.applyFilters(true);
    this.renderHeader();
    this.renderTileState();
    this.updateLeft();
    this.restoreScroll();
  }

  close(): void {
    this.isOpen = false;
    this.detailId = null;
    this.detail.classList.remove('is-open');
    this.detail.setAttribute('aria-hidden', 'true');
    this.sheet.style.transform = '';
    this.dragStartY = null;
    this.dragDy = 0;
    this.closeCrateSheet(false);
    this.resetQuery();
    this.syncControls();
    this.applyFilters(true);
  }

  update(state: CollectionViewState): void {
    this.state = state;
    this.locale = state.locale ?? this.locale;
    this.calmPlay = state.calmPlay ?? readCalmPlayEnabled();
    const wishBefore = this.wishlist.length;
    this.wishlist = this.wishlist.filter((id) => !this.state.owned.has(id));
    if (this.wishlist.length !== wishBefore) {
      this.persistWishlist();
      this.wishlistConfirm = false;
      this.wishlistCapBlocked = false;
    }
    this.applyMode();
    this.syncLabels();
    this.applyFilters();
    this.renderHeader();
    this.renderTileState();
    this.updateLeft();
    if (this.detailId) this.renderDetail(this.detailId);
  }

  setReducedMotion(value: boolean): void {
    this.state = { ...this.state, reduceMotion: value };
    this.applyMode();
  }

  setCalmPlay(value: boolean): void {
    this.calmPlay = Boolean(value);
    this.applyMode();
  }

  /** Debug snapshot used by tests and debugState(). */
  // DEV_TOOLS_START
  debugInfo(): {
    tiles: number;
    total: number;
    owned: number;
    drawnTiles: number;
    drawCalls: number;
    liveAnimated: number;
    visibleTiles: number;
    scrollPaused: boolean;
    reduceMotion: boolean;
    calmPlay: boolean;
    crate: CollectionCrateFilter;
    filter: CollectionFilter;
    search: string;
    rarity: CollectionRarityFilter;
    ownedFilter: CollectionOwnedFilter;
    matched: number;
    showing: number;
    page: number;
    pageSize: number;
    crateSheetOpen: boolean;
    favoriteIds: string[];
    favorites: number;
    wishlistIds: string[];
    wishlist: number;
    wishlistConfirm: boolean;
    last: string | null;
    tier: 'all';
    ownedOnly: boolean;
    sort: 'live';
    visibleCount: number;
    detailOpen: boolean;
    detailSkin: string | null;
    detailAnimated: boolean;
    milestones: number;
    milestonePaid: number;
    crateTiles: number;
  } {
    const owned = this.ownedCount();
    return {
      tiles: this.items.length,
      total: this.items.length,
      owned,
      drawnTiles: this.drawnTiles,
      drawCalls: this.drawCalls,
      liveAnimated: 0,
      visibleTiles: this.shownCount,
      scrollPaused: false,
      reduceMotion: this.state.reduceMotion,
      calmPlay: this.calmPlay,
      crate: this.query.crate,
      filter: 'all',
      search: this.query.search,
      rarity: this.query.rarity,
      ownedFilter: this.query.owned,
      matched: this.matchedCount,
      showing: this.shownCount,
      page: this.visiblePage,
      pageSize: COLLECTION_PAGE_SIZE,
      crateSheetOpen: this.crateSheetOpen,
      favoriteIds: this.sortedFavoriteIds(),
      favorites: this.favorites.size,
      wishlistIds: [...this.wishlist],
      wishlist: this.wishlist.length,
      wishlistConfirm: this.wishlistConfirm,
      last: this.lastOpenedId,
      tier: 'all',
      ownedOnly: false,
      sort: 'live',
      visibleCount: this.matchedCount,
      detailOpen: Boolean(this.detailId),
      detailSkin: this.detailId,
      detailAnimated: false,
      milestones: milestonesCompletedCount(this.state.owned),
      milestonePaid: this.currentPaidSet().size,
      crateTiles: this.crateTiles.size,
    };
  }
  // DEV_TOOLS_END


  // ------------------------------------------------------------------
  // Build and bind
  // ------------------------------------------------------------------

  private buildTiles(): void {
    const fragment = document.createDocumentFragment();
    for (const item of this.items) {
      const { skin } = item;
      const tile = document.createElement('div');
      tile.className = 'col-tile';
      tile.dataset.skin = skin.id;
      tile.dataset.tier = item.tier;
      if (item.crateId) tile.dataset.crate = item.crateId;
      tile.setAttribute('role', 'listitem');
      tile.style.setProperty('--tier-color', tierColor(item.tier));

      // The tile open control is a real button; the star sits beside it, so no button nests inside a button.
      const openButton = document.createElement('button');
      openButton.type = 'button';
      openButton.className = 'col-tile__open';

      const box = document.createElement('span');
      box.className = 'col-tile__box';
      box.setAttribute('aria-hidden', 'true');
      const canvas = document.createElement('canvas');
      canvas.className = 'col-tile__canvas';
      canvas.width = 96;
      canvas.height = 96;
      box.appendChild(canvas);

      const name = document.createElement('span');
      name.className = 'col-tile__name';
      setTileName(name, skin.name);

      const tierLine = document.createElement('span');
      tierLine.className = 'col-tile__tierline';
      tierLine.hidden = true;

      openButton.append(box, name, tierLine);
      tile.append(openButton);
      fragment.appendChild(tile);
      this.tiles.set(skin.id, tile);
      this.tileCanvases.set(skin.id, canvas);
      this.tileNames.set(skin.id, name);
      this.tileTierLines.set(skin.id, tierLine);
    }
    this.grid.replaceChildren(fragment);
  }

  private buildRarityChips(): void {
    const holder = byId('collection-rarity-chips');
    const fragment = document.createDocumentFragment();
    for (const rarity of COLLECTION_RARITIES) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'col-chip';
      chip.dataset.rarity = rarity;
      chip.setAttribute('aria-pressed', String(rarity === 'all'));
      fragment.appendChild(chip);
      this.rarityButtons.set(rarity, chip);
    }
    holder.replaceChildren(fragment);
  }

  private buildOwnedChips(): void {
    const holder = byId('collection-owned-chips');
    const fragment = document.createDocumentFragment();
    for (const owned of COLLECTION_OWNED_FILTERS) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'col-chip';
      chip.dataset.owned = owned;
      chip.setAttribute('aria-pressed', String(owned === 'all'));
      fragment.appendChild(chip);
      this.ownedButtons.set(owned, chip);
    }
    holder.replaceChildren(fragment);
  }

  private buildCrateRows(): void {
    const fragment = document.createDocumentFragment();
    const addRow = (id: CollectionCrateFilter, label: string): void => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'col-crate-row';
      row.dataset.crate = id;
      row.setAttribute('aria-pressed', 'false');
      const text = document.createElement('span');
      text.className = 'col-crate-row__label';
      text.textContent = label;
      row.appendChild(text);
      fragment.appendChild(row);
      this.crateRows.set(id, row);
    };
    addRow('all', t('col.crate.all', this.locale));
    for (const crate of CRATES) {
      addRow(crate.id, crateLabel(crate.id, this.locale));
    }
    this.crateList.replaceChildren(fragment);
  }

  private buildCrateTiles(): void {
    const fragment = document.createDocumentFragment();
    for (const crate of CRATES) {
      const root = document.createElement('div');
      root.className = 'col-crate-tile';
      root.dataset.crate = crate.id;
      root.setAttribute('role', 'listitem');

      const head = document.createElement('div');
      head.className = 'col-crate-tile__head';
      const name = document.createElement('span');
      name.className = 'col-crate-tile__name';
      name.textContent = crate.name;
      const progress = document.createElement('span');
      progress.className = 'col-crate-tile__progress';
      progress.textContent = `0/${CRATE_MILESTONE_SKINS}`;
      head.append(name, progress);

      const claim = document.createElement('button');
      claim.type = 'button';
      claim.className = 'col-crate-claim';
      claim.dataset.claimCrate = crate.id;
      claim.hidden = true;

      root.append(head, claim);
      fragment.appendChild(root);
      this.crateTiles.set(crate.id, { root, name, progress, claim });
    }
    this.crateTilesEl.replaceChildren(fragment);
  }

  private currentPaidSet(): ReadonlySet<CrateId> {
    return this.state.cratePaid ?? readCratePaid();
  }

  private bind(): void {
    this.searchInput.addEventListener('input', () => {
      this.query = { ...this.query, search: this.searchInput.value };
      this.applyFilters(true);
    });
    this.searchInput.addEventListener('search', () => {
      this.query = { ...this.query, search: this.searchInput.value };
      this.applyFilters(true);
    });
    this.clearButton.addEventListener('click', () => {
      this.searchInput.value = '';
      this.query = { ...this.query, search: '' };
      this.applyFilters(true);
      this.playUiClick();
    });
    this.rarityRow.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null;
      const button = target?.closest<HTMLButtonElement>('[data-rarity]');
      if (!button || !this.rarityRow.contains(button)) return;
      const rarity = button.dataset.rarity;
      if (!isRarityFilter(rarity)) return;
      this.query = { ...this.query, rarity };
      this.applyFilters(true);
      this.playUiClick();
    });
    this.ownedRow.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null;
      const button = target?.closest<HTMLButtonElement>('[data-owned]');
      if (!button || !this.ownedRow.contains(button)) return;
      const owned = button.dataset.owned;
      if (!isOwnedFilter(owned)) return;
      this.query = { ...this.query, owned };
      this.applyFilters(true);
      this.playUiClick();
    });
    this.wishlistChip.addEventListener('click', () => {
      this.query = { ...this.query, wishlist: !this.query.wishlist };
      this.wishlistConfirm = false;
      this.applyFilters(true);
      if (this.query.wishlist && !this.empty.hidden) announce(this.empty.textContent ?? '');
      this.playUiClick();
    });
    this.wishlistClear.addEventListener('click', () => this.onWishlistClearClick());
    this.crateButton.addEventListener('click', () => this.openCrateSheet());
    byId('collection-crate-label').addEventListener('click', () => this.openCrateSheet());
    this.crateSheetClose.addEventListener('click', () => this.closeCrateSheet(true));
    this.crateBackdrop.addEventListener('click', () => this.closeCrateSheet(true));
    this.crateList.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null;
      const row = target?.closest<HTMLButtonElement>('.col-crate-row');
      if (!row || !this.crateList.contains(row)) return;
      const crate = row.dataset.crate;
      if (!isCrateFilter(crate)) return;
      this.query = { ...this.query, crate };
      this.closeCrateSheet(true);
      this.applyFilters(true);
      this.playUiClick();
    });
    this.gridWrap.addEventListener('scroll', () => this.maybeLoadNextPage(), { passive: true });

    this.crateTilesEl.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null;
      const button = target?.closest<HTMLButtonElement>('[data-claim-crate]');
      if (!button || !this.crateTilesEl.contains(button) || button.disabled) return;
      const crate = button.dataset.claimCrate;
      if (!crate || !isCrateFilter(crate) || crate === 'all') return;
      const progress = crateMilestoneProgress(crate, this.state.owned);
      if (!progress.complete || this.currentPaidSet().has(crate)) return;
      this.playUiClick();
      this.handlers.onClaimCrate?.(crate);
    });

    this.grid.addEventListener('click', (event) => {
      const target = event.target as Element | null;
      const star = target?.closest<HTMLButtonElement>('.col-tile__star');
      if (star && this.grid.contains(star)) {
        if (!star.disabled && star.dataset.skin) this.toggleFavorite(star.dataset.skin);
        return;
      }
      const tile = target?.closest<HTMLElement>('.col-tile');
      if (!tile || !this.grid.contains(tile)) return;
      const id = tile.dataset.skin;
      if (!id) return;
      this.openDetail(id);
    });

    this.backButton.addEventListener('click', () => {
      this.handlers.onClose();
    });

    this.equipButton.addEventListener('click', () => {
      const id = this.detailId;
      if (!id || this.equipButton.disabled) return;
      const item = this.itemById.get(id);
      if (!item || !this.state.owned.has(id) || this.state.selected === id) return;
      this.playUiClick();
      this.handlers.onEquip(id);
    });

    this.wishlistButton.addEventListener('click', () => {
      const id = this.detailId;
      if (!id || this.wishlistButton.disabled) return;
      this.toggleWishlist(id);
    });

    this.detailClose.addEventListener('click', () => this.closeDetail());
    this.detailBackdrop.addEventListener('click', () => this.closeDetail());

    this.sheet.addEventListener('pointerdown', (event) => this.startDrag(event.clientY, event.target));
    this.sheet.addEventListener('pointermove', (event) => this.moveDrag(event.clientY));
    this.sheet.addEventListener('pointerup', () => this.endDrag());
    this.sheet.addEventListener('pointercancel', () => this.cancelDrag());

    this.sheet.addEventListener(
      'touchstart',
      (event) => {
        const touch = event.touches[0];
        if (touch) this.startDrag(touch.clientY, event.target);
      },
      { passive: true },
    );
    this.sheet.addEventListener(
      'touchmove',
      (event) => {
        const touch = event.touches[0];
        if (touch) this.moveDrag(touch.clientY);
      },
      { passive: true },
    );
    this.sheet.addEventListener('touchend', () => this.endDrag(), { passive: true });
    this.sheet.addEventListener('touchcancel', () => this.cancelDrag(), { passive: true });

    document.addEventListener('keydown', (event) => {
      if (!this.isOpen) return;
      if (event.key === 'Escape') {
        if (this.detailId) this.closeDetail();
        else if (this.crateSheetOpen) {
          event.preventDefault();
          this.closeCrateSheet(true);
        }
        return;
      }
      if (event.key === 'Tab' && this.crateSheetOpen) this.trapCrateSheetFocus(event);
    });
  }

  // ------------------------------------------------------------------
  // State, filters and header
  // ------------------------------------------------------------------

  private playUiClick(): void {
    if (this.calmPlay || this.state.reduceMotion) return;
    this.handlers.onSound('click');
  }

  private applyMode(): void {
    const reduce = Boolean(this.state.reduceMotion);
    this.screen.classList.toggle('is-reduce-motion', reduce);
    this.screen.classList.toggle('is-calm-play', this.calmPlay);
    this.screen.dataset.reduceMotion = String(reduce);
    this.screen.dataset.calmPlay = String(this.calmPlay);
  }

  private ownedCount(): number {
    let count = 0;
    for (const item of this.items) if (this.state.owned.has(item.skin.id)) count += 1;
    return count;
  }

  private syncLabels(): void {
    this.titleEl.textContent = t('col.title', this.locale);
    const searchLabel = t('col.search.placeholder', this.locale);
    this.searchInput.placeholder = searchLabel;
    this.searchInput.setAttribute('aria-label', searchLabel);
    const clearLabel = t('col.search.clear', this.locale);
    this.clearButton.textContent = clearLabel;
    this.clearButton.setAttribute('aria-label', clearLabel);
    byId('collection-crate-label').textContent = t('col.filter.crate', this.locale);
    byId('collection-rarity-label').textContent = t('col.filter.rarity', this.locale);
    byId('collection-owned-label').textContent = t('col.filter.owned', this.locale);
    this.crateSheetTitle.textContent = t('col.filter.crate', this.locale);
    const closeCrateLabel = t('col.crate.close', this.locale);
    this.crateSheetClose.setAttribute('aria-label', closeCrateLabel);
    this.crateBackdrop.setAttribute('aria-label', closeCrateLabel);
    this.crateList.setAttribute('aria-label', t('col.filter.crate', this.locale));
    for (const [rarity, chip] of this.rarityButtons) {
      const label = rarity === 'all' ? t('col.filter.all', this.locale) : tierBucketLabel(rarity, this.locale);
      chip.textContent = label;
      chip.setAttribute('aria-label', label);
    }
    for (const [owned, chip] of this.ownedButtons) {
      const label =
        owned === 'all' ? t('col.filter.owned.all', this.locale) : t('col.filter.owned.notOwned', this.locale);
      chip.textContent = label;
      chip.setAttribute('aria-label', label);
    }
    for (const [id, row] of this.crateRows) {
      const label = id === 'all' ? t('col.crate.all', this.locale) : crateLabel(id, this.locale);
      const span = row.querySelector<HTMLElement>('.col-crate-row__label');
      if (span) span.textContent = label;
      else row.textContent = label;
    }
    const wishlistFilter = t('col.wishlist.filter', this.locale);
    this.wishlistChip.textContent = wishlistFilter;
    byId('collection-wishlist-filters').setAttribute('aria-label', wishlistFilter);
    this.syncCrateTiles();
  }

  private syncCrateTiles(): void {
    const paid = this.currentPaidSet();
    for (const crate of CRATES) {
      const els = this.crateTiles.get(crate.id);
      if (!els) continue;
      const progress = crateMilestoneProgress(crate.id, this.state.owned);
      const isPaid = paid.has(crate.id);
      const complete = progress.complete;
      const label = crateLabel(crate.id, this.locale);
      els.name.textContent = label;
      els.progress.textContent = `${progress.owned}/${CRATE_MILESTONE_SKINS}`;
      els.root.dataset.progress = `${progress.owned}/${CRATE_MILESTONE_SKINS}`;
      els.root.dataset.complete = String(complete);
      els.root.dataset.paid = String(isPaid);
      els.root.classList.toggle('is-ready', complete && !isPaid);
      els.root.classList.toggle('is-claimed', complete && isPaid);
      els.claim.hidden = !complete;
      // Claimed stays tappable as a harmless +0 guard instead of a dead disabled control.
      els.claim.disabled = false;
      els.claim.removeAttribute('aria-disabled');
      els.claim.textContent = complete ? (isPaid ? t('col.claimed', this.locale) : t('col.claim', this.locale)) : '';
      if (complete) els.claim.setAttribute('aria-label', `${label} ${els.claim.textContent}`);
      else els.claim.removeAttribute('aria-label');
    }
  }

  private syncControls(): void {
    this.syncLabels();
    for (const [rarity, chip] of this.rarityButtons) {
      const on = rarity === this.query.rarity;
      chip.classList.toggle('is-on', on);
      chip.classList.toggle('is-selected', on);
      chip.setAttribute('aria-pressed', String(on));
    }
    for (const [owned, chip] of this.ownedButtons) {
      const on = owned === this.query.owned;
      chip.classList.toggle('is-on', on);
      chip.classList.toggle('is-selected', on);
      chip.setAttribute('aria-pressed', String(on));
    }
    const wishlistCountLabel = format(t('col.wishlist.srFilter', this.locale), { n: this.wishlist.length });
    this.wishlistChip.setAttribute('aria-label', wishlistCountLabel);
    const wishlistOn = this.query.wishlist;
    this.wishlistChip.classList.toggle('is-on', wishlistOn);
    this.wishlistChip.classList.toggle('is-selected', wishlistOn);
    this.wishlistChip.setAttribute('aria-pressed', String(wishlistOn));
    if (this.wishlist.length === 0) this.wishlistConfirm = false;
    const clearLabel = this.wishlistConfirm
      ? t('col.wishlist.clearConfirm', this.locale)
      : t('col.wishlist.clear', this.locale);
    this.wishlistClear.hidden = this.wishlist.length === 0;
    this.wishlistClear.textContent = clearLabel;
    this.wishlistClear.setAttribute('aria-label', clearLabel);
    this.wishlistClear.classList.toggle('is-confirming', this.wishlistConfirm);
    this.wishlistClear.dataset.confirming = String(this.wishlistConfirm);
    const crateName =
      this.query.crate === 'all' ? t('col.crate.all', this.locale) : crateLabel(this.query.crate, this.locale);
    this.crateButtonLabel.textContent = crateName;
    this.crateButton.classList.add('is-selected');
    this.crateButton.dataset.crate = this.query.crate;
    this.crateButton.setAttribute('aria-expanded', String(this.crateSheetOpen));
    for (const [id, row] of this.crateRows) {
      const on = id === this.query.crate;
      row.classList.toggle('is-selected', on);
      row.setAttribute('aria-pressed', String(on));
    }
    this.crateProgress.hidden = true;
    this.crateProgress.textContent = '';
  }

  private resetQuery(): void {
    this.query = { ...DEFAULT_QUERY };
    this.visiblePage = 1;
    this.searchInput.value = '';
    this.wishlistConfirm = false;
    this.wishlistCapBlocked = false;
  }

  private queryActive(): boolean {
    return (
      this.query.crate !== 'all' ||
      this.query.rarity !== 'all' ||
      this.query.owned !== 'all' ||
      this.query.wishlist ||
      this.query.search.trim() !== ''
    );
  }

  private openCrateSheet(): void {
    if (this.crateSheetOpen) return;
    this.crateSheetOpener = this.crateButton;
    this.crateSheetOpen = true;
    this.crateSheetWrap.hidden = false;
    this.crateSheetWrap.setAttribute('aria-hidden', 'false');
    this.crateSheetWrap.classList.add('is-open');
    this.syncControls();
    try {
      this.crateSheetClose.focus();
    } catch {
      /* Focus is optional in non-browser DOMs. */
    }
    this.playUiClick();
  }

  private closeCrateSheet(restoreFocus: boolean): void {
    const wasOpen = this.crateSheetOpen;
    this.crateSheetOpen = false;
    this.crateSheetWrap.hidden = true;
    this.crateSheetWrap.setAttribute('aria-hidden', 'true');
    this.crateSheetWrap.classList.remove('is-open');
    this.crateButton.setAttribute('aria-expanded', 'false');
    const opener = this.crateSheetOpener;
    this.crateSheetOpener = null;
    if (restoreFocus && wasOpen) {
      const target = opener && opener.isConnected ? opener : this.crateButton;
      try {
        target.focus();
      } catch {
        /* Focus is optional in non-browser DOMs. */
      }
    }
  }

  private trapCrateSheetFocus(event: KeyboardEvent): void {
    const focusables = Array.from(
      this.crateSheetWrap.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((el) => !el.hidden);
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement as HTMLElement | null;
    if (event.shiftKey) {
      if (!active || active === first || !this.crateSheetWrap.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (!active || active === last || !this.crateSheetWrap.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  }

  private maybeLoadNextPage(): void {
    if (!this.isOpen) return;
    const el = this.gridWrap;
    if (el.clientHeight <= 0 || el.scrollHeight <= el.clientHeight) return;
    if (el.scrollTop + el.clientHeight < el.scrollHeight - 120) return;
    const maxPages = Math.max(1, Math.ceil(this.matchedCount / COLLECTION_PAGE_SIZE));
    if (this.visiblePage >= maxPages) return;
    this.visiblePage += 1;
    this.applyFilters();
  }

  /** Live total-left line for the whole collection (retention wave 2). */
  private updateLeft(): void {
    const counts = collectionLeft(this.state.owned);
    setRetentionLine(this.leftLine, collectionTotalLeftLine(counts.left));
  }

  private renderHeader(): void {
    const owned = this.ownedCount();
    const total = this.items.length;
    this.totalEl.textContent = format(t('col.total.full', this.locale), { n: owned, total });
    const pct = total > 0 ? Math.max(0, Math.min(100, (owned / total) * 100)) : 0;
    this.progressFill.style.width = `${pct}%`;
    this.progressBar.setAttribute('aria-valuemin', '0');
    this.progressBar.setAttribute('aria-valuemax', String(total));
    this.progressBar.setAttribute('aria-valuenow', String(owned));
    this.milestonesEl.textContent = format(t('col.milestones', this.locale), {
      n: milestonesCompletedCount(this.state.owned),
    });
  }

  private sortedFavoriteIds(): string[] {
    return this.items
      .filter((item) => this.favorites.has(item.skin.id))
      .map((item) => item.skin.id)
      .slice(0, COLLECTION_FAVORITES_MAX);
  }

  private persistFavorites(): void {
    writeKey(COLLECTION_STORAGE_KEYS.fav, JSON.stringify(this.sortedFavoriteIds()));
  }

  private visibleItems(): CollectionItem[] {
    const { crate, rarity, owned: ownedFilter } = this.query;
    const q = this.query.search.trim().toLowerCase();
    return this.items.filter((item) => {
      if (crate !== 'all' && item.crateId !== crate) return false;
      if (!tierMatchesRarity(item.tier, rarity)) return false;
      if (this.query.wishlist && !this.wishlist.includes(item.skin.id)) return false;
      const owned = this.state.owned.has(item.skin.id);
      if (ownedFilter === 'not-owned' && owned) return false;
      if (q) {
        const en = item.skin.name.toLowerCase();
        const zh = t(`skin.${item.skin.id}.name`, 'zh').toLowerCase();
        if (!en.includes(q) && !zh.includes(q)) return false;
      }
      return true;
    });
  }

  private persistWishlist(): void {
    writeKey(COLLECTION_STORAGE_KEYS.wish, JSON.stringify(this.wishlist));
  }

  /** Add or remove one skin on the detail card; cap at 12, newest first. */
  private toggleWishlist(skinId: string): void {
    const item = this.itemById.get(skinId);
    if (!item || this.state.owned.has(skinId)) return;
    const index = this.wishlist.indexOf(skinId);
    if (index >= 0) {
      this.wishlist.splice(index, 1);
      this.wishlistCapBlocked = false;
      this.wishlistConfirm = false;
      this.persistWishlist();
    } else {
      if (this.wishlist.length >= COLLECTION_WISHLIST_MAX) {
        this.wishlistCapBlocked = true;
        this.wishlistConfirm = false;
        this.renderDetail(skinId);
        announce(t('col.wishlist.cap', this.locale));
        this.playUiClick();
        return;
      }
      this.wishlist.unshift(skinId);
      this.wishlistCapBlocked = false;
      this.wishlistConfirm = false;
      this.persistWishlist();
    }
    this.applyFilters();
    if (this.detailId === skinId) this.renderDetail(skinId);
    this.playUiClick();
  }

  /** Two taps: first asks, second clears only nd.col.wish. */
  private onWishlistClearClick(): void {
    if (this.wishlist.length === 0) return;
    if (!this.wishlistConfirm) {
      this.wishlistConfirm = true;
      this.wishlistCapBlocked = false;
      this.syncControls();
      this.playUiClick();
      return;
    }
    this.wishlist = [];
    this.wishlistConfirm = false;
    this.wishlistCapBlocked = false;
    this.persistWishlist();
    this.applyFilters();
    if (this.detailId) this.renderDetail(this.detailId);
    this.playUiClick();
  }

  /** Toggle one owned skin's local favorite state without animation. */
  private toggleFavorite(skinId: string): void {
    const item = this.itemById.get(skinId);
    if (!item || !this.state.owned.has(skinId)) return;
    if (this.favorites.has(skinId)) this.favorites.delete(skinId);
    else this.favorites.add(skinId);
    this.persistFavorites();
    this.syncTileStar(item, true);
    this.applyTileLabel(item, true, false);
    this.applyFilters();
    this.playUiClick();
  }

  /** PASS I: keep the tile and its open button label in sync with owned/equipped/favourite state. */
  private applyTileLabel(item: CollectionItem, owned: boolean, secretMissing: boolean): void {
    const tile = this.tiles.get(item.skin.id);
    if (!tile) return;
    if (secretMissing) {
      tile.setAttribute('aria-label', `${t('col.secret', this.locale)}, ${t('col.secret.tag', this.locale)}`);
      return;
    }
    const parts: string[] = [owned ? t('vo.owned', this.locale) : t('vo.notOwned', this.locale)];
    if (owned && this.state.selected === item.skin.id) parts.push(t('vo.equipped', this.locale));
    if (owned && this.favorites.has(item.skin.id)) parts.push(t('vo.favourite', this.locale));
    const sep = this.locale === 'zh' ? '，' : ', ';
    const name = skinLabel(item.skin, this.locale);
    const label = t('vo.skinState', this.locale).replace('{name}', name).replace('{states}', parts.join(sep));
    tile.setAttribute('aria-label', label);
    const openBtn = tile.querySelector<HTMLButtonElement>('.col-tile__open');
    if (openBtn) openBtn.setAttribute('aria-label', label);
  }

  private syncTileStar(item: CollectionItem, owned: boolean): void {
    const tile = this.tiles.get(item.skin.id);
    if (!tile) return;
    let star = this.tileStars.get(item.skin.id);
    if (!owned) {
      if (star) {
        star.remove();
        this.tileStars.delete(item.skin.id);
      }
      return;
    }
    if (!star) {
      star = document.createElement('button');
      star.type = 'button';
      star.className = 'col-tile__star';
      star.dataset.skin = item.skin.id;
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('class', 'col-tile__star-mark');
      svg.setAttribute('aria-hidden', 'true');
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', 'M12 2.5l2.94 6.36 6.96.67-5.27 4.63 1.57 6.82L12 17.4l-6.2 3.58 1.57-6.82L2.1 9.53l6.96-.67L12 2.5z');
      svg.appendChild(path);
      const label = document.createElement('span');
      label.className = 'col-tile__star-label';
      star.append(svg, label);
      tile.appendChild(star);
      this.tileStars.set(item.skin.id, star);
    }
    const starred = this.favorites.has(item.skin.id);
    const text = starred ? t('col.starred', this.locale) : t('col.f.fav', this.locale);
    star.hidden = false;
    star.disabled = false;
    star.classList.toggle('is-starred', starred);
    star.dataset.starred = String(starred);
    star.setAttribute('aria-pressed', String(starred));
    star.setAttribute('aria-label', text);
    star.title = text;
    const labelEl = star.querySelector<HTMLElement>('.col-tile__star-label');
    if (labelEl) labelEl.textContent = text;
  }

  private applyFilters(resetPage = false): void {
    if (resetPage) {
      this.visiblePage = 1;
      try {
        this.gridWrap.scrollTop = 0;
      } catch {
        /* Scroll reset is optional in non-browser DOMs. */
      }
    }
    const visible = this.visibleItems();
    const matched = visible.length;
    const page = Math.max(1, this.visiblePage);
    const shown = visible.slice(0, page * COLLECTION_PAGE_SIZE);
    const visibleIds = new Set(shown.map((item) => item.skin.id));
    for (const [id, tile] of this.tiles) {
      tile.hidden = !visibleIds.has(id);
    }
    this.visiblePage = page;
    this.matchedCount = matched;
    this.shownCount = shown.length;
    this.showingEl.textContent = format(t('col.showing', this.locale), {
      n: matched,
      total: this.items.length,
    });
    this.showingEl.dataset.matched = String(matched);
    this.showingEl.dataset.total = String(this.items.length);
    this.showingEl.dataset.showing = String(shown.length);
    const wishlistEmpty = this.query.wishlist && this.wishlist.length === 0;
    const emptyCopy = t(wishlistEmpty ? 'col.wishlist.empty' : 'col.empty.filter', this.locale);
    if (this.empty.textContent !== emptyCopy) this.empty.textContent = emptyCopy;
    this.empty.hidden = matched > 0;
    this.grid.hidden = matched === 0;
    this.crateTilesEl.hidden = this.queryActive() || matched === 0;
    this.syncControls();
  }

  private stateIcon(kind: 'locked' | 'owned' | 'selected'): string {
    if (kind === 'locked') {
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="9.5" rx="2" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></svg>';
    }
    if (kind === 'selected') {
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="2.4" fill="currentColor" stroke="none" /></svg>';
    }
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.2 4.4 4.3L19 7" /></svg>';
  }

  private renderTileState(): void {
    let drawn = 0;
    let calls = 0;
    for (const item of this.items) {
      const tile = this.tiles.get(item.skin.id);
      if (!tile) continue;
      const owned = this.state.owned.has(item.skin.id);
      const selected = this.state.selected === item.skin.id;
      const stateKind: 'locked' | 'owned' | 'selected' = selected ? 'selected' : owned ? 'owned' : 'locked';
      const stateText = t(`col.state.${stateKind}`, this.locale);
      const secret = isSecretTier(item.tier);
      const secretMissing = secret && !owned;
      tile.classList.toggle('is-owned', owned);
      tile.classList.toggle('is-selected', selected);
      tile.classList.toggle('is-missing', !owned);
      tile.classList.toggle('is-secret', secret);
      tile.classList.toggle('is-secret-missing', secretMissing);
      tile.dataset.owned = String(owned);
      tile.dataset.state = stateKind;
      tile.style.setProperty('--tier-color', tierColor(item.tier));
      const openButton = tile.querySelector<HTMLButtonElement>('.col-tile__open');
      if (openButton) openButton.setAttribute('aria-pressed', String(selected));
      let stateBadge = this.tileStates.get(item.skin.id);
      if (!stateBadge) {
        stateBadge = document.createElement('span');
        stateBadge.className = 'col-tile__state';
        openButton?.appendChild(stateBadge);
        this.tileStates.set(item.skin.id, stateBadge);
      }
      stateBadge.dataset.kind = stateKind;
      stateBadge.innerHTML = `${this.stateIcon(stateKind)}<span class="col-tile__state-text">${stateText}</span>`;
      this.syncTileStar(item, owned);

      const equipped = owned && this.state.selected === item.skin.id;
      tile.classList.toggle('is-equipped', equipped);
      tile.dataset.equipped = String(equipped);
      // The equipped mark exists only for the selected skin so the other 409 tiles stay light.
      if (equipped) {
        let equippedMark = this.tileEquipped.get(item.skin.id);
        if (!equippedMark) {
          equippedMark = document.createElement('span');
          equippedMark.className = 'col-tile__equipped';
          tile.appendChild(equippedMark);
          this.tileEquipped.set(item.skin.id, equippedMark);
        }
        equippedMark.hidden = false;
        equippedMark.textContent = `✓ ${t('col.equipped', this.locale)}`;
      } else {
        const equippedMark = this.tileEquipped.get(item.skin.id);
        if (equippedMark) {
          equippedMark.remove();
          this.tileEquipped.delete(item.skin.id);
        }
      }

      const nameEl = this.tileNames.get(item.skin.id);
      const tierLine = this.tileTierLines.get(item.skin.id);
      if (nameEl) setTileName(nameEl, secretMissing ? t('col.secret', this.locale) : skinLabel(item.skin, this.locale));
      if (tierLine) {
        tierLine.hidden = !secretMissing;
        tierLine.textContent = secretMissing ? t('col.secret.tag', this.locale) : '';
      }
      this.applyTileLabel(item, owned, secretMissing);

      const canvas = this.tileCanvases.get(item.skin.id);
      if (canvas) {
        this.drawIcon(canvas, item, owned ? 'full' : secretMissing ? 'unknown' : 'silhouette', 48);
        drawn += 1;
        calls += 1;
      }
    }
    this.drawnTiles = drawn;
    this.drawCalls = calls;
  }

  private restoreScroll(): void {
    const last = this.lastOpenedId;
    if (!last) return;
    const tile = this.tiles.get(last);
    if (!tile || tile.hidden) return;
    try {
      if (typeof tile.scrollIntoView === 'function') {
        tile.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    } catch {
      /* Scroll restore is optional. */
    }
  }

  // ------------------------------------------------------------------
  // Detail sheet
  // ------------------------------------------------------------------

  private openDetail(id: string): void {
    const item = this.itemById.get(id);
    if (!item) return;
    this.detailId = id;
    this.lastOpenedId = id;
    this.wishlistConfirm = false;
    this.wishlistCapBlocked = false;
    this.syncControls();
    writeKey(COLLECTION_STORAGE_KEYS.last, id);
    this.renderDetail(id);
    this.sheet.style.transform = '';
    this.dragStartY = null;
    this.dragDy = 0;
    this.detail.classList.add('is-open');
    this.detail.setAttribute('aria-hidden', 'false');
    focusElement(this.detailName);
    if (!this.calmPlay && !this.state.reduceMotion) this.handlers.onSound('click');
  }

  private closeDetail(): void {
    if (!this.detailId) return;
    const closedId = this.detailId;
    this.detailId = null;
    this.wishlistCapBlocked = false;
    this.detail.classList.remove('is-open');
    this.detail.setAttribute('aria-hidden', 'true');
    this.sheet.style.transform = '';
    this.dragStartY = null;
    this.dragDy = 0;
    const tile = this.tiles.get(closedId);
    const openBtn = tile?.querySelector<HTMLButtonElement>('.col-tile__open');
    if (tile && !tile.hidden && openBtn) focusElement(openBtn);
    this.playUiClick();
  }

  private renderDetail(id: string): void {
    const item = this.itemById.get(id);
    if (!item) return;
    const owned = this.state.owned.has(id);
    const selected = this.state.selected === id;
    const secret = isSecretTier(item.tier);
    const secretMissing = secret && !owned;

    this.detail.dataset.skin = id;
    this.detail.dataset.secretHidden = String(secretMissing);
    this.detailName.textContent = secretMissing ? t('col.secret', this.locale) : skinLabel(item.skin, this.locale);

    this.detailTier.hidden = secretMissing;
    this.detailCrate.hidden = secretMissing;
    if (!secretMissing) {
      this.detailTier.textContent = tierLabel(item.tier, this.locale);
      this.detailTier.style.color = tierColor(item.tier);
      this.detailTier.dataset.tier = item.tier;
      const crate = item.crateId ? crateLabel(item.crateId, this.locale) : '';
      this.detailCrate.textContent = format(t('col.detail.crate', this.locale), { crate });
    } else {
      this.detailTier.textContent = '';
      this.detailTier.removeAttribute('data-tier');
      this.detailCrate.textContent = '';
    }

    if (secretMissing) {
      this.detailStatus.textContent = t('col.detail.secret', this.locale);
    } else {
      this.detailStatus.textContent = owned ? t('col.detail.owned', this.locale) : t('col.detail.missing', this.locale);
    }

    this.equipButton.hidden = !owned;
    if (owned) {
      const equipped = selected;
      this.equipButton.textContent = equipped ? t('col.equipped', this.locale) : t('col.equip', this.locale);
      this.equipButton.disabled = equipped;
      this.equipButton.classList.toggle('is-equipped', equipped);
    } else {
      this.equipButton.textContent = '';
      this.equipButton.disabled = true;
      this.equipButton.classList.remove('is-equipped');
    }

    const inWishlist = !owned && this.wishlist.includes(id);
    this.wishlistButton.hidden = owned;
    this.wishlistButton.disabled = owned;
    this.wishlistState.hidden = owned || !inWishlist;
    if (owned) {
      this.wishlistState.textContent = '';
      this.wishlistButton.textContent = '';
      this.wishlistButton.classList.remove('is-on');
      this.wishlistButton.setAttribute('aria-pressed', 'false');
      this.wishlistButton.removeAttribute('aria-label');
      this.wishlistButton.removeAttribute('title');
      this.wishlistNote.hidden = true;
      this.wishlistNote.textContent = '';
    } else {
      const addLabel = t('col.wishlist.add', this.locale);
      const removeLabel = t('col.wishlist.remove', this.locale);
      this.wishlistState.textContent = inWishlist ? t('col.wishlist.in', this.locale) : '';
      this.wishlistButton.textContent = inWishlist ? removeLabel : addLabel;
      this.wishlistButton.classList.toggle('is-on', inWishlist);
      this.wishlistButton.setAttribute('aria-pressed', String(inWishlist));
      const shownName = secretMissing ? t('col.secret', this.locale) : skinLabel(item.skin, this.locale);
      const buttonLabel = inWishlist
        ? format(t('col.wishlist.buttonRemove', this.locale), { name: shownName })
        : addLabel;
      this.wishlistButton.setAttribute('aria-label', buttonLabel);
      this.wishlistButton.title = inWishlist ? removeLabel : addLabel;
      this.wishlistNote.hidden = !this.wishlistCapBlocked;
      this.wishlistNote.textContent = this.wishlistCapBlocked ? t('col.wishlist.cap', this.locale) : '';
    }

    const previewMode: 'full' | 'silhouette' | 'unknown' = owned ? 'full' : secretMissing ? 'unknown' : 'silhouette';
    const previewSize = this.isWideLayout() ? 300 : 180;
    this.drawPreview(this.detailCanvas, item, previewMode, previewSize);
  }

  private isWideLayout(): boolean {
    try {
      return window.matchMedia('(min-width: 740px)').matches;
    } catch {
      return false;
    }
  }

  // ------------------------------------------------------------------
  // Swipe-to-close
  // ------------------------------------------------------------------

  private startDrag(clientY: number, target: EventTarget | null): void {
    if (!this.detailId) return;
    if (target instanceof HTMLElement && target.closest('button')) return;
    this.dragStartY = clientY;
    this.dragDy = 0;
  }

  private moveDrag(clientY: number): void {
    if (this.dragStartY === null) return;
    this.dragDy = Math.max(0, clientY - this.dragStartY);
    if (!this.state.reduceMotion) {
      this.sheet.style.transform = `translateY(${this.dragDy}px)`;
    }
  }

  private endDrag(): void {
    if (this.dragStartY === null) return;
    const dy = this.dragDy;
    this.dragStartY = null;
    this.dragDy = 0;
    this.sheet.style.transform = '';
    if (dy >= 56) this.closeDetail();
  }

  private cancelDrag(): void {
    this.dragStartY = null;
    this.dragDy = 0;
    this.sheet.style.transform = '';
  }

  // ------------------------------------------------------------------
  // Code-drawn art: static only
  // ------------------------------------------------------------------

  private drawIcon(canvas: HTMLCanvasElement, item: CollectionItem, mode: 'full' | 'silhouette' | 'unknown', cssSize: number): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const px = Math.round(cssSize * dpr);
    if (canvas.width !== px || canvas.height !== px) {
      canvas.width = px;
      canvas.height = px;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, px, px);

    if (mode === 'unknown') {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = '#A9A3C9';
      ctx.beginPath();
      ctx.arc(cssSize / 2, cssSize / 2, cssSize * 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      return;
    }

    if (mode === 'silhouette') {
      this.drawSilhouette(canvas, ctx, item.skin, cssSize, dpr);
      return;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.save();
    ctx.translate(cssSize / 2, cssSize / 2);
    drawOrbArt(ctx, item.skin, 0.4, cssSize * 0.3, 0, 0, { reducedMotion: true });
    ctx.restore();
  }

  private drawPreview(canvas: HTMLCanvasElement, item: CollectionItem, mode: 'full' | 'silhouette' | 'unknown', cssSize: number): void {
    this.drawIcon(canvas, item, mode, cssSize);
  }

  private drawSilhouette(
    canvas: HTMLCanvasElement,
    ctx: CanvasRenderingContext2D,
    skin: SkinDef,
    cssSize: number,
    dpr: number,
  ): void {
    const temp = document.createElement('canvas');
    temp.width = canvas.width;
    temp.height = canvas.height;
    const tctx = temp.getContext('2d');
    if (!tctx) return;
    tctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    tctx.save();
    tctx.translate(cssSize / 2, cssSize / 2);
    drawOrbArt(tctx, skin, 0.4, cssSize * 0.3, 0, 0, { reducedMotion: true });
    tctx.restore();
    tctx.setTransform(1, 0, 0, 1, 0, 0);
    tctx.globalCompositeOperation = 'source-in';
    tctx.fillStyle = '#A9A3C9';
    tctx.fillRect(0, 0, temp.width, temp.height);
    tctx.globalCompositeOperation = 'source-over';

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 0.25;
    ctx.drawImage(temp, 0, 0);
    ctx.globalAlpha = 1;
  }
}
