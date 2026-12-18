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
import { readNextCrateLine, type NextCrateLine } from '../game/nextCrateHelper';
import {
  CRATE_MILESTONE_SKINS,
  crateMilestoneProgress,
  milestonesCompletedCount,
  readCratePaid,
} from '../game/crateMilestones';
import type { SoundName } from '../game/cues';
import { t, type Locale } from '../game/strings';
import { collectionLeft, collectionTotalLeftLine } from '../game/retention';
import { setRetentionLine } from './retention';

export interface CollectionUIHandlers {
  onClose: () => void;
  onEquip: (skinId: string) => void;
  onClaimCrate?: (crateId: CrateId) => void;
  onOpenCollection?: () => void;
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

export const COLLECTION_STORAGE_KEYS = Object.freeze({
  filter: 'nd.colFilter',
  crate: 'nd.colCrate',
  last: 'nd.colLast',
  fav: 'nd.col.fav',
});

export const COLLECTION_FILTERS: readonly CollectionFilter[] = ['all', 'fav', 'own', 'miss'];
/** Maximum number of saved favorite skin ids (one per live skin). */
export const COLLECTION_FAVORITES_MAX = COLLECTION_SKINS.length;

type TierName = CollectionTier | 'uncommon' | 'mythic';

interface CollectionItem {
  skin: SkinDef;
  tier: CollectionTier;
  crateId: CrateId | null;
}

interface CollectionPrefs {
  filter: CollectionFilter;
  crate: CollectionCrateFilter;
}

interface CrateTileEls {
  root: HTMLElement;
  name: HTMLElement;
  progress: HTMLElement;
  claim: HTMLButtonElement;
}

const DEFAULT_PREFS: CollectionPrefs = { filter: 'all', crate: 'all' };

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

function isFilter(value: unknown): value is CollectionFilter {
  return value === 'all' || value === 'fav' || value === 'own' || value === 'miss';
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

function isCrateFilter(value: unknown): value is CollectionCrateFilter {
  return value === 'all' || (typeof value === 'string' && LIVE_CRATES.includes(value as CrateId));
}

function loadPrefs(): CollectionPrefs {
  const filter = readKey(COLLECTION_STORAGE_KEYS.filter);
  const crate = readKey(COLLECTION_STORAGE_KEYS.crate);
  return {
    filter: isFilter(filter) ? filter : DEFAULT_PREFS.filter,
    crate: isCrateFilter(crate) ? crate : DEFAULT_PREFS.crate,
  };
}

function savePrefs(prefs: CollectionPrefs): void {
  writeKey(COLLECTION_STORAGE_KEYS.filter, prefs.filter);
  writeKey(COLLECTION_STORAGE_KEYS.crate, prefs.crate);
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

function tierLabel(tier: CollectionTier, locale: Locale): string {
  return t(`col.tier.${tier}`, locale);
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
  private readonly filters: HTMLElement;
  private readonly crates: HTMLElement;
  private readonly crateTilesEl: HTMLElement;
  private readonly crateProgress: HTMLElement;
  private readonly empty: HTMLElement;
  private readonly grid: HTMLElement;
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
  private readonly nextCrateBtn: HTMLButtonElement;
  private readonly nextCrateMain: HTMLElement;
  private readonly nextCrateTail: HTMLElement;
  private nextCrateInfo: NextCrateLine | null = null;

  private readonly items: readonly CollectionItem[] = buildItems();
  private readonly itemById = new Map<string, CollectionItem>();
  private readonly tiles = new Map<string, HTMLElement>();
  private readonly tileStars = new Map<string, HTMLButtonElement>();
  private readonly tileCanvases = new Map<string, HTMLCanvasElement>();
  private readonly tileNames = new Map<string, HTMLElement>();
  private readonly tileTierLines = new Map<string, HTMLElement>();
  private readonly tileStates = new Map<string, HTMLElement>();
  private readonly filterButtons: HTMLButtonElement[] = [];
  private readonly crateButtons = new Map<CollectionCrateFilter, HTMLButtonElement>();
  private readonly crateTiles = new Map<CrateId, CrateTileEls>();

  private state: CollectionViewState = {
    owned: new Set<string>(),
    selected: '',
    reduceMotion: false,
  };
  private prefs: CollectionPrefs = loadPrefs();
  private favorites = new Set<string>();
  private detailId: string | null = null;
  private lastOpenedId: string | null = loadLastSkinId();
  private isOpen = false;
  private calmPlay = false;
  private locale: Locale = 'en';
  private lastVisibleCount = 0;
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
    this.filters = byId('collection-filters');
    this.crates = byId('collection-crate-filters');
    this.crateTilesEl = byId('collection-crate-tiles');
    this.crateProgress = byId('collection-crate-progress');
    this.empty = byId('collection-empty');
    this.grid = byId('collection-grid');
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
    this.nextCrateBtn = byId<HTMLButtonElement>('collection-next-crate');
    this.nextCrateMain = byId('collection-next-crate-main');
    this.nextCrateTail = byId('collection-next-crate-tail');

    for (const item of this.items) this.itemById.set(item.skin.id, item);
    this.calmPlay = readCalmPlayEnabled();
    this.favorites = new Set(loadFavoriteIds());
    this.buildTiles();
    this.buildFilterButtons();
    this.buildCrateChips();
    this.buildCrateTiles();
    this.bind();
    this.applyMode();
    this.syncControls();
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
    this.prefs = loadPrefs();
    this.favorites = new Set(loadFavoriteIds());
    this.lastOpenedId = loadLastSkinId();
    this.detailId = null;
    this.detail.classList.remove('is-open');
    this.detail.setAttribute('aria-hidden', 'true');
    this.sheet.style.transform = '';
    this.dragStartY = null;
    this.dragDy = 0;
    this.applyMode();
    this.syncControls();
    this.applyFilters();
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
  }

  /** Re-open the existing Collection view in place; used by the next-crate helper tap. */
  openExistingView(): void {
    if (!this.isOpen) return;
    this.detailId = null;
    this.detail.classList.remove('is-open');
    this.detail.setAttribute('aria-hidden', 'true');
    this.sheet.style.transform = '';
    this.dragStartY = null;
    this.dragDy = 0;
    this.applyMode();
    this.syncControls();
    this.applyFilters();
    this.renderHeader();
    this.renderTileState();
    this.updateLeft();
    this.restoreScroll();
  }

  update(state: CollectionViewState): void {
    this.state = state;
    this.locale = state.locale ?? this.locale;
    this.calmPlay = state.calmPlay ?? readCalmPlayEnabled();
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
    favoriteIds: string[];
    favorites: number;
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
    nextCrateVisible: boolean;
    nextCrateNext: number;
    nextCrateGap: number;
    nextCrateReady: boolean;
    nextCrateText: string;
    nextCrateLabel: string;
  } {
    const owned = this.ownedCount();
    return {
      tiles: this.items.length,
      total: this.items.length,
      owned,
      drawnTiles: this.drawnTiles,
      drawCalls: this.drawCalls,
      liveAnimated: 0,
      visibleTiles: this.lastVisibleCount,
      scrollPaused: false,
      reduceMotion: this.state.reduceMotion,
      calmPlay: this.calmPlay,
      crate: this.prefs.crate,
      filter: this.prefs.filter,
      favoriteIds: this.sortedFavoriteIds(),
      favorites: this.favorites.size,
      last: this.lastOpenedId,
      tier: 'all',
      ownedOnly: false,
      sort: 'live',
      visibleCount: this.lastVisibleCount,
      detailOpen: Boolean(this.detailId),
      detailSkin: this.detailId,
      detailAnimated: false,
      milestones: milestonesCompletedCount(this.state.owned),
      milestonePaid: this.currentPaidSet().size,
      crateTiles: this.crateTiles.size,
      nextCrateVisible: this.nextCrateInfo !== null,
      nextCrateNext: this.nextCrateInfo?.next ?? 0,
      nextCrateGap: this.nextCrateInfo?.gap ?? 0,
      nextCrateReady: this.nextCrateInfo?.ready ?? false,
      nextCrateText: this.nextCrateInfo?.text ?? '',
      nextCrateLabel: this.nextCrateInfo?.label ?? '',
    };
  }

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
      name.textContent = skin.name;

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

  private buildFilterButtons(): void {
    const buttons = Array.from(this.filters.querySelectorAll<HTMLButtonElement>('[data-filter]'));
    this.filterButtons.push(...buttons);
  }

  private buildCrateChips(): void {
    const fragment = document.createDocumentFragment();
    const addChip = (id: CollectionCrateFilter, label: string): void => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'col-crate-chip';
      chip.dataset.crate = id;
      chip.textContent = label;
      chip.setAttribute('aria-pressed', 'false');
      fragment.appendChild(chip);
      this.crateButtons.set(id, chip);
    };
    addChip('all', t('col.crate.all', this.locale));
    for (const crate of CRATES) {
      addChip(crate.id, crateLabel(crate.id, this.locale));
    }
    this.crates.replaceChildren(fragment);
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
    this.filters.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null;
      const button = target?.closest<HTMLButtonElement>('[data-filter]');
      if (!button || !this.filters.contains(button)) return;
      const filter = button.dataset.filter;
      if (!isFilter(filter)) return;
      this.prefs = { ...this.prefs, filter };
      savePrefs(this.prefs);
      this.syncControls();
      this.applyFilters();
      this.renderTileStateHead();
      this.playUiClick();
    });

    this.crates.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null;
      const button = target?.closest<HTMLButtonElement>('[data-crate]');
      if (!button || !this.crates.contains(button)) return;
      const crate = button.dataset.crate;
      if (!isCrateFilter(crate)) return;
      this.prefs = { ...this.prefs, crate };
      savePrefs(this.prefs);
      this.syncControls();
      this.applyFilters();
      this.renderTileStateHead();
      this.playUiClick();
    });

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

    this.nextCrateBtn.addEventListener('click', () => {
      if (this.nextCrateBtn.hidden) return;
      // No sound and no auto-open: only reopen the existing Collection view.
      this.handlers.onOpenCollection?.();
    });

    this.equipButton.addEventListener('click', () => {
      const id = this.detailId;
      if (!id || this.equipButton.disabled) return;
      const item = this.itemById.get(id);
      if (!item || !this.state.owned.has(id) || this.state.selected === id) return;
      this.playUiClick();
      this.handlers.onEquip(id);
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
      if (event.key === 'Escape' && this.isOpen && this.detailId) this.closeDetail();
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

  private ownedInCrate(crate: CrateId): number {
    let count = 0;
    for (const item of this.items) {
      if (item.crateId === crate && this.state.owned.has(item.skin.id)) count += 1;
    }
    return count;
  }

  private crateTotal(crate: CrateId): number {
    let count = 0;
    for (const item of this.items) if (item.crateId === crate) count += 1;
    return count;
  }

  private syncLabels(): void {
    this.titleEl.textContent = t('col.title', this.locale);
    for (const button of this.filterButtons) {
      const filter = button.dataset.filter;
      const pill = button.querySelector<HTMLElement>('.col-filter__pill');
      if (!isFilter(filter)) continue;
      const label = t(`col.f.${filter}`, this.locale);
      if (pill) pill.textContent = label;
      else button.textContent = label;
      button.setAttribute('aria-label', label);
    }
    const allChip = this.crateButtons.get('all');
    if (allChip) allChip.textContent = t('col.crate.all', this.locale);
    for (const crate of CRATES) {
      const chip = this.crateButtons.get(crate.id);
      if (chip) chip.textContent = crateLabel(crate.id, this.locale);
    }
    this.empty.textContent = t('col.empty', this.locale);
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
    for (const button of this.filterButtons) {
      const on = button.dataset.filter === this.prefs.filter;
      button.classList.toggle('is-on', on);
      button.classList.toggle('is-selected', on);
      button.setAttribute('aria-pressed', String(on));
    }
    for (const [id, chip] of this.crateButtons) {
      const on = id === this.prefs.crate;
      chip.classList.toggle('is-on', on);
      chip.classList.toggle('is-selected', on);
      chip.setAttribute('aria-pressed', String(on));
    }
    if (this.prefs.crate === 'all') {
      this.crateProgress.hidden = true;
      this.crateProgress.textContent = '';
    } else {
      const crate = this.prefs.crate;
      const total = this.crateTotal(crate);
      const owned = this.ownedInCrate(crate);
      const template = t('col.crate.prog', this.locale).replace('{n}/10', `{n}/${total}`);
      this.crateProgress.hidden = false;
      this.crateProgress.textContent = format(template, {
        crate: crateLabel(crate, this.locale),
        n: owned,
      });
    }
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
    this.renderNextCrate();
  }

  /** PASS K item 2: read-only next-crate line from the existing save key. */
  private renderNextCrate(): void {
    const line = readNextCrateLine(this.locale);
    this.nextCrateInfo = line;
    if (!line) {
      this.nextCrateBtn.hidden = true;
      this.nextCrateBtn.removeAttribute('aria-label');
      this.nextCrateBtn.removeAttribute('data-next');
      this.nextCrateBtn.removeAttribute('data-gap');
      this.nextCrateBtn.removeAttribute('data-ready');
      this.nextCrateMain.textContent = '';
      this.nextCrateTail.textContent = '';
      return;
    }
    this.nextCrateBtn.hidden = false;
    this.nextCrateMain.textContent = line.main;
    this.nextCrateTail.textContent = line.tail;
    this.nextCrateBtn.setAttribute('aria-label', line.label);
    this.nextCrateBtn.dataset.next = String(line.next);
    this.nextCrateBtn.dataset.total = String(line.total);
    this.nextCrateBtn.dataset.gap = String(line.gap);
    this.nextCrateBtn.dataset.ready = String(line.ready);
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
    const { filter, crate } = this.prefs;
    return this.items.filter((item) => {
      const owned = this.state.owned.has(item.skin.id);
      if (filter === 'fav' && (!owned || !this.favorites.has(item.skin.id))) return false;
      if (filter === 'own' && !owned) return false;
      if (filter === 'miss' && owned) return false;
      if (crate !== 'all' && item.crateId !== crate) return false;
      return true;
    });
  }

  /** Toggle one owned skin's local favorite state without animation. */
  private toggleFavorite(skinId: string): void {
    const item = this.itemById.get(skinId);
    if (!item || !this.state.owned.has(skinId)) return;
    if (this.favorites.has(skinId)) this.favorites.delete(skinId);
    else this.favorites.add(skinId);
    this.persistFavorites();
    this.syncTileStar(item, true);
    this.applyFilters();
    this.playUiClick();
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

  private applyFilters(): void {
    const visible = this.visibleItems();
    const visibleIds = new Set(visible.map((item) => item.skin.id));
    for (const [id, tile] of this.tiles) {
      tile.hidden = !visibleIds.has(id);
    }
    this.lastVisibleCount = visible.length;
    this.empty.hidden = visible.length > 0;
    this.grid.hidden = visible.length === 0;
    this.syncControls();
  }

  private renderTileStateHead(): void {
    // Ownership does not change on filter taps, so only the header/crate line needs a refresh.
    this.renderHeader();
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

      const nameEl = this.tileNames.get(item.skin.id);
      const tierLine = this.tileTierLines.get(item.skin.id);
      if (nameEl) nameEl.textContent = secretMissing ? t('col.secret', this.locale) : skinLabel(item.skin, this.locale);
      if (tierLine) {
        tierLine.hidden = !secretMissing;
        tierLine.textContent = secretMissing ? t('col.secret.tag', this.locale) : '';
      }
      if (secretMissing) {
        tile.setAttribute('aria-label', `${t('col.secret', this.locale)}, ${t('col.secret.tag', this.locale)}, ${stateText}`);
      } else {
        tile.setAttribute('aria-label', `${skinLabel(item.skin, this.locale)}, ${tierLabel(item.tier, this.locale)}, ${stateText}`);
      }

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
    writeKey(COLLECTION_STORAGE_KEYS.last, id);
    this.renderDetail(id);
    this.sheet.style.transform = '';
    this.dragStartY = null;
    this.dragDy = 0;
    this.detail.classList.add('is-open');
    this.detail.setAttribute('aria-hidden', 'false');
    if (!this.calmPlay && !this.state.reduceMotion) this.handlers.onSound('click');
  }

  private closeDetail(): void {
    if (!this.detailId) return;
    this.detailId = null;
    this.detail.classList.remove('is-open');
    this.detail.setAttribute('aria-hidden', 'true');
    this.sheet.style.transform = '';
    this.dragStartY = null;
    this.dragDy = 0;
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
