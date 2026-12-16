/**
 * PASS C merged collection screen.
 *
 * Every tile draws its real skin with drawOrbArt (the same function as the
 * run), owned and locked. Tiles animate gently (spin/bob/pulse/orbit particles
 * come from drawOrbArt) with a hard cap of 6 animated tiles visible at once.
 * Animation pauses off-screen, while scrolling, while the detail sheet is open
 * and under Reduce Motion.
 */

import {
  COLLECTION_SKINS,
  drawOrbArt,
  getSkin,
  type CollectionTier,
  type CrateId,
  type SkinDef,
} from '../game/skins';
import { CRATES, getCrate } from '../game/crates';
import type { SoundName } from '../game/cues';
import { collectionLeft, collectionTotalLeftLine, crateLeftLine } from '../game/retention';
import { setRetentionLine } from './retention';

export interface CollectionUIHandlers {
  onClose: () => void;
  onEquip: (skinId: string) => void;
  onSound: (name: SoundName) => void;
  onOdds?: (crate?: CrateId) => void;
}

export interface CollectionViewState {
  owned: ReadonlySet<string>;
  selected: string;
  reduceMotion: boolean;
  /** Cleared campaign levels; level skins unlock from these without changing saves. */
  clearedLevels?: ReadonlySet<number>;
  /** iPhone-only haptic feedback switch. */
  haptics?: boolean;
  /** Optional so existing callers can omit it; shown when supplied. */
  balance?: number;
}

type SortMode = 'owned' | 'tier' | 'name' | 'newest';

interface CollectionItem {
  skin: SkinDef;
  crateLabel: string;
  tier: CollectionTier;
}

type CrateFilter = 'all' | CrateId;

interface CollectionPrefs {
  ownedOnly: boolean;
  crate: CrateFilter;
  tier: 'all' | CollectionTier;
  sort: SortMode;
}

const PREFS_KEY = 'neonDodge.collection.v1';
const ANIMATED_CAP = 6;
const SCROLL_PAUSE_MS = 180;

const TIER_LABEL: Record<CollectionTier, string> = {
  common: 'COMMON',
  uncommon: 'UNCOMMON',
  rare: 'RARE',
  epic: 'EPIC',
  legendary: 'LEGENDARY',
  secret: 'SECRET',
};

const TIER_ORDER: Record<CollectionTier, number> = {
  common: 0,
  uncommon: 1,
  rare: 2,
  epic: 3,
  legendary: 4,
  secret: 5,
};

const TIERS: readonly ('all' | CollectionTier)[] = ['all', 'common', 'uncommon', 'rare', 'epic', 'legendary', 'secret'];
const CRATE_ORDER: readonly CrateFilter[] = ['all', ...CRATES.map((crate) => crate.id)];
const SORTS: readonly SortMode[] = ['owned', 'tier', 'name', 'newest'];

const DEFAULT_PREFS: CollectionPrefs = { ownedOnly: false, crate: 'all', tier: 'all', sort: 'owned' };

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`NEON DODGE: missing element #${id}`);
  return el as T;
}

function formatNumber(value: number): string {
  return Math.max(0, Math.floor(value)).toLocaleString('en-US');
}

function buildItems(): CollectionItem[] {
  return COLLECTION_SKINS.map((skin) => {
    const crateLabel = skin.crate ? getCrate(skin.crate).name : 'CRATE';
    const tier = skin.collectionTier ?? 'common';
    return { skin, crateLabel, tier };
  });
}

function loadPrefs(): CollectionPrefs {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<CollectionPrefs>;
    return {
      ownedOnly: parsed.ownedOnly === true,
      crate: CRATE_ORDER.includes(parsed.crate as CrateFilter) ? (parsed.crate as CrateFilter) : 'all',
      tier: TIERS.includes(parsed.tier as 'all' | CollectionTier) ? (parsed.tier as 'all' | CollectionTier) : 'all',
      sort: SORTS.includes(parsed.sort as SortMode) ? (parsed.sort as SortMode) : 'owned',
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function savePrefs(prefs: CollectionPrefs): void {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* Storage may be blocked; the screen still works for this session. */
  }
}

function paletteOf(skin: SkinDef): readonly string[] {
  return skin.character?.palette ?? [skin.body[0], skin.body[2], skin.body[4]];
}

function isIPhone(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPhone|iPod/.test(ua) && !/iPad/.test(ua);
}

export class CollectionUI {
  private readonly handlers: CollectionUIHandlers;
  private readonly balance: HTMLElement;
  private readonly count: HTMLElement;
  private readonly left: HTMLElement;
  private readonly filters: HTMLElement;
  private readonly crateFilters: HTMLElement;
  private readonly ownedToggle: HTMLButtonElement;
  private readonly sortSelect: HTMLSelectElement;
  private readonly empty: HTMLElement;
  private readonly grid: HTMLElement;
  private readonly detail: HTMLElement;
  private readonly detailCanvas: HTMLCanvasElement;
  private readonly detailPlay: HTMLCanvasElement;
  private readonly detailTier: HTMLElement;
  private readonly detailSource: HTMLElement;
  private readonly detailName: HTMLElement;
  private readonly detailShape: HTMLElement;
  private readonly detailTrail: HTMLElement;
  private readonly detailPalette: HTMLElement;
  private readonly detailOwned: HTMLElement;
  private readonly detailHint: HTMLElement;
  private readonly oddsButton: HTMLButtonElement;
  private readonly equipButton: HTMLButtonElement;
  private readonly detailClose: HTMLButtonElement;
  private readonly burst: HTMLElement;
  private readonly burstParticles = new Map<string, number>();

  private readonly items: readonly CollectionItem[] = buildItems();
  private readonly itemById = new Map<string, CollectionItem>();
  private readonly tiles = new Map<string, HTMLButtonElement>();
  private readonly tileCanvases = new Map<string, HTMLCanvasElement>();
  private readonly tileDrawCounts = new Map<string, number>();
  private readonly inView = new Set<string>();

  private state: CollectionViewState = {
    owned: new Set<string>(),
    selected: '',
    reduceMotion: false,
  };
  private prefs: CollectionPrefs = loadPrefs();
  private detailId: string | null = null;
  private isOpen = false;
  private burstTimer = 0;
  private observer: IntersectionObserver | null = null;
  private gridRaf = 0;
  private detailRaf = 0;
  private animStart = 0;
  private scrollPausedUntil = 0;
  private scrollPauseTimer = 0;
  private visibleAnimated = 0;
  private lastVisibleCount = 0;
  private lastDrawTotal = 0;

  constructor(handlers: CollectionUIHandlers) {
    this.handlers = handlers;
    this.balance = byId('collection-balance');
    this.count = byId('collection-count');
    this.left = byId('collection-left');
    this.filters = byId('collection-filters');
    this.crateFilters = byId('collection-crate-filters');
    this.ownedToggle = byId<HTMLButtonElement>('collection-owned-toggle');
    this.sortSelect = byId<HTMLSelectElement>('collection-sort');
    this.empty = byId('collection-empty');
    this.grid = byId('collection-grid');
    this.detail = byId('collection-detail');
    this.detailCanvas = byId<HTMLCanvasElement>('collection-detail-canvas');
    this.detailPlay = byId<HTMLCanvasElement>('collection-detail-play');
    this.detailTier = byId('collection-detail-tier');
    this.detailSource = byId('collection-detail-source');
    this.detailName = byId('collection-detail-name');
    this.detailShape = byId('collection-detail-shape');
    this.detailTrail = byId('collection-detail-trail');
    this.detailPalette = byId('collection-detail-palette');
    this.detailOwned = byId('collection-detail-owned');
    this.detailHint = byId('collection-detail-hint');
    this.oddsButton = byId<HTMLButtonElement>('btn-collection-odds');
    this.equipButton = byId<HTMLButtonElement>('btn-collection-equip');
    this.detailClose = byId<HTMLButtonElement>('btn-collection-detail-close');
    this.burst = byId('collection-detail-burst');

    for (const button of Array.from(this.crateFilters.querySelectorAll<HTMLButtonElement>('[data-crate]'))) {
      const left = document.createElement('span');
      left.className = 'retention-line collection-filter__left';
      left.hidden = true;
      button.appendChild(left);
    }
    for (const item of this.items) this.itemById.set(item.skin.id, item);
    this.buildTiles();
    this.bind();
    this.setupObserver();
    this.syncControls();
  }

  /** Skin currently open in the chosen-skin detail preview, or null when closed. */
  get detailSkinId(): string | null {
    return this.detailId;
  }

  open(state: CollectionViewState): void {
    this.state = state;
    this.isOpen = true;
    this.detailId = null;
    this.detail.classList.remove('is-open');
    this.clearBurst();
    this.syncControls();
    this.updateLeft();
    this.applyFilters();
    this.renderTileState();
    this.updateBalance();
    this.startGridLoop();
  }

  close(): void {
    this.isOpen = false;
    this.stopGridLoop();
    this.stopDetailLoop();
    this.detail.classList.remove('is-open');
    this.detailId = null;
    this.clearBurst();
  }

  update(state: CollectionViewState): void {
    this.state = state;
    this.updateLeft();
    this.applyFilters();
    this.renderTileState();
    this.updateBalance();
    if (this.detailId) this.renderDetail(this.detailId);
  }

  setReducedMotion(value: boolean): void {
    this.state = { ...this.state, reduceMotion: value };
    if (value) {
      this.stopGridLoop();
      this.stopDetailLoop();
      this.clearBurst();
      this.drawAllStill();
      if (this.detailId) this.drawDetailStill(this.detailId);
    } else if (this.isOpen) {
      if (this.detailId) this.startDetailLoop();
      else this.startGridLoop();
    }
  }

  /** Magnet feel on tap/equip: scale ring, cue, iPhone-only haptic and particle burst. */
  showEquipBurst(): void {
    this.tapHaptic(10);
    if (this.state.reduceMotion) return;
    this.clearBurst();
    const colors = this.detailId ? paletteOf(getSkin(this.detailId)) : ['#8df2ff', '#ffd166', '#ff62e8'];
    for (let i = 0; i < 12; i++) {
      const dot = document.createElement('span');
      dot.className = 'collection-detail__particle';
      const angle = (i / 12) * Math.PI * 2;
      const dist = 54 + (i % 3) * 18;
      dot.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
      dot.style.setProperty('--dy', `${Math.sin(angle) * dist}px`);
      dot.style.setProperty('--pc', colors[i % colors.length] ?? '#ffffff');
      this.burst.appendChild(dot);
    }
    this.burst.classList.remove('is-burst');
    void this.burst.offsetWidth;
    this.burst.classList.add('is-burst');
    this.burstTimer = window.setTimeout(() => {
      this.clearBurst();
    }, 760);
  }

  /** Tile tap ring feedback. */
  private showTapRing(tile: HTMLElement): void {
    this.tapHaptic(6);
    if (this.state.reduceMotion) return;
    tile.classList.remove('is-tap');
    void tile.offsetWidth;
    tile.classList.add('is-tap');
    window.setTimeout(() => tile.classList.remove('is-tap'), 360);
  }

  private tapHaptic(ms: number): void {
    if (!this.state.haptics || !isIPhone()) return;
    try {
      if (typeof navigator.vibrate === 'function') navigator.vibrate(ms);
    } catch {
      /* Skip quietly on devices without haptics. */
    }
  }

  private clearBurst(): void {
    if (this.burstTimer) window.clearTimeout(this.burstTimer);
    this.burstTimer = 0;
    this.burst.classList.remove('is-burst');
    for (const el of Array.from(this.burst.querySelectorAll('.collection-detail__particle'))) el.remove();
    this.burstParticles.clear();
  }

  /** True when the crate character is in the player's save. */
  private isOwned(item: CollectionItem): boolean {
    return this.state.owned.has(item.skin.id);
  }

  private buildTiles(): void {
    const fragment = document.createDocumentFragment();
    for (const item of this.items) {
      const { skin, crateLabel, tier } = item;
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'collection-tile';
      tile.dataset.skin = skin.id;
      tile.dataset.tier = tier;
      if (skin.crate) tile.dataset.crate = skin.crate;
      tile.setAttribute('role', 'listitem');
      tile.setAttribute('aria-label', `${skin.name}, ${crateLabel} crate skin, ${TIER_LABEL[tier]}`);

      const art = document.createElement('span');
      art.className = 'collection-tile__art';
      art.setAttribute('aria-hidden', 'true');
      const canvas = document.createElement('canvas');
      canvas.className = 'collection-tile__canvas';
      canvas.width = 128;
      canvas.height = 128;
      art.appendChild(canvas);

      const name = document.createElement('span');
      name.className = 'collection-tile__name';
      name.textContent = skin.name;

      const meta = document.createElement('span');
      meta.className = 'collection-tile__meta';
      const sourceTag = document.createElement('span');
      sourceTag.className = 'collection-tile__source collection-tile__source--crate';
      sourceTag.textContent = crateLabel;
      const tierTag = document.createElement('span');
      tierTag.className = 'collection-tile__tier';
      tierTag.textContent = TIER_LABEL[tier];
      meta.append(sourceTag, tierTag);

      const lock = document.createElement('span');
      lock.className = 'collection-tile__lock';
      lock.setAttribute('aria-hidden', 'true');
      lock.textContent = 'LOCKED';

      tile.append(art, name, meta, lock);
      fragment.appendChild(tile);
      this.tiles.set(skin.id, tile);
      this.tileCanvases.set(skin.id, canvas);
      this.tileDrawCounts.set(skin.id, 0);
    }
    this.grid.replaceChildren(fragment);
    this.drawAllStill();
  }

  private setupObserver(): void {
    if (typeof IntersectionObserver === 'undefined') return;
    this.observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.skin;
          if (!id) continue;
          if (entry.isIntersecting) this.inView.add(id);
          else this.inView.delete(id);
        }
      },
      { root: null, threshold: 0.05 },
    );
    for (const tile of this.tiles.values()) this.observer.observe(tile);
  }

  private bind(): void {
    this.filters.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null;
      const button = target?.closest<HTMLButtonElement>('[data-tier]');
      if (!button || !this.filters.contains(button)) return;
      const tier = button.dataset.tier;
      if (!tier) return;
      this.prefs = { ...this.prefs, tier: tier === 'all' ? 'all' : (tier as CollectionTier) };
      this.persistPrefs();
      this.syncControls();
      this.applyFilters();
      this.renderTileState();
      this.handlers.onSound('click');
    });

    this.crateFilters.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null;
      const button = target?.closest<HTMLButtonElement>('[data-crate]');
      if (!button || !this.crateFilters.contains(button)) return;
      const crate = button.dataset.crate as CrateFilter | undefined;
      if (!crate || !CRATE_ORDER.includes(crate)) return;
      this.prefs = { ...this.prefs, crate };
      this.persistPrefs();
      this.syncControls();
      this.applyFilters();
      this.renderTileState();
      this.handlers.onSound('click');
    });

    this.ownedToggle.addEventListener('click', () => {
      this.prefs = { ...this.prefs, ownedOnly: !this.prefs.ownedOnly };
      this.persistPrefs();
      this.syncControls();
      this.applyFilters();
      this.renderTileState();
      this.handlers.onSound('owned-filter');
    });

    this.sortSelect.addEventListener('change', () => {
      const sort = this.sortSelect.value as SortMode;
      this.prefs = { ...this.prefs, sort: SORTS.includes(sort) ? sort : 'owned' };
      this.persistPrefs();
      this.applyFilters();
      this.renderTileState();
      this.handlers.onSound('click');
    });

    this.grid.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null;
      const tile = target?.closest<HTMLButtonElement>('.collection-tile');
      if (!tile || !this.grid.contains(tile)) return;
      const id = tile.dataset.skin;
      if (!id) return;
      this.showTapRing(tile);
      this.openDetail(id);
    });

    const onScroll = (): void => {
      this.scrollPausedUntil = performance.now() + SCROLL_PAUSE_MS;
      if (this.scrollPauseTimer) window.clearTimeout(this.scrollPauseTimer);
      this.scrollPauseTimer = window.setTimeout(() => {
        this.scrollPauseTimer = 0;
        this.scrollPausedUntil = 0;
      }, SCROLL_PAUSE_MS + 20);
    };
    window.addEventListener('scroll', onScroll, { passive: true, capture: true });
    this.grid.addEventListener('scroll', onScroll, { passive: true });

    this.detailClose.addEventListener('click', () => {
      this.closeDetail();
      this.handlers.onSound('click');
    });

    this.equipButton.addEventListener('click', () => {
      if (!this.detailId || this.equipButton.disabled) return;
      this.handlers.onSound('click');
      this.tapHaptic(10);
      this.handlers.onEquip(this.detailId);
    });

    this.oddsButton.addEventListener('click', () => {
      if (!this.detailId) return;
      const crate = getSkin(this.detailId).crate;
      this.handlers.onSound('click');
      this.closeDetail();
      this.handlers.onOdds?.(crate);
    });

    byId('btn-collection-close').addEventListener('click', () => {
      this.handlers.onSound('click');
      this.handlers.onClose();
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.stopGridLoop();
        this.stopDetailLoop();
      } else if (this.isOpen && !this.state.reduceMotion) {
        if (this.detailId) this.startDetailLoop();
        else this.startGridLoop();
      }
    });
  }

  private persistPrefs(): void {
    savePrefs(this.prefs);
  }

  private syncControls(): void {
    for (const button of Array.from(this.filters.querySelectorAll<HTMLButtonElement>('[data-tier]'))) {
      const on = button.dataset.tier === this.prefs.tier;
      button.classList.toggle('is-on', on);
      button.setAttribute('aria-pressed', String(on));
    }
    for (const button of Array.from(this.crateFilters.querySelectorAll<HTMLButtonElement>('[data-crate]'))) {
      const on = button.dataset.crate === this.prefs.crate;
      button.classList.toggle('is-on', on);
      button.setAttribute('aria-pressed', String(on));
    }
    this.ownedToggle.classList.toggle('is-on', this.prefs.ownedOnly);
    this.ownedToggle.setAttribute('aria-pressed', String(this.prefs.ownedOnly));
    this.sortSelect.value = this.prefs.sort;
  }

  private sortedVisible(): CollectionItem[] {
    const { ownedOnly, crate, tier, sort } = this.prefs;
    const list = this.items.filter((item) => {
      if (crate !== 'all' && item.skin.crate !== crate) return false;
      if (tier !== 'all' && item.tier !== tier) return false;
      if (ownedOnly && !this.isOwned(item)) return false;
      return true;
    });
    const ownedFirst = (a: CollectionItem, b: CollectionItem): number => {
      const ao = this.isOwned(a) ? 0 : 1;
      const bo = this.isOwned(b) ? 0 : 1;
      return ao - bo;
    };
    list.sort((a, b) => {
      if (sort === 'owned') {
        const of = ownedFirst(a, b);
        if (of !== 0) return of;
        const td = TIER_ORDER[b.tier] - TIER_ORDER[a.tier];
        if (td !== 0) return td;
        return (b.skin.newestRank ?? 0) - (a.skin.newestRank ?? 0) || a.skin.name.localeCompare(b.skin.name);
      }
      if (sort === 'tier') {
        const td = TIER_ORDER[b.tier] - TIER_ORDER[a.tier];
        if (td !== 0) return td;
        return a.skin.name.localeCompare(b.skin.name);
      }
      if (sort === 'name') return a.skin.name.localeCompare(b.skin.name);
      return (b.skin.newestRank ?? 0) - (a.skin.newestRank ?? 0) || a.skin.name.localeCompare(b.skin.name);
    });
    return list;
  }

  private applyFilters(): void {
    const visible = this.sortedVisible();
    const visibleIds = new Set(visible.map((item) => item.skin.id));
    const fragment = document.createDocumentFragment();
    for (const item of visible) {
      const tile = this.tiles.get(item.skin.id);
      if (tile) {
        tile.hidden = false;
        fragment.appendChild(tile);
      }
    }
    // Keep hidden tiles out of layout; append them after the visible order.
    for (const item of this.items) {
      if (visibleIds.has(item.skin.id)) continue;
      const tile = this.tiles.get(item.skin.id);
      if (tile) tile.hidden = true;
    }
    this.grid.appendChild(fragment);
    this.lastVisibleCount = visible.length;
    this.empty.hidden = visible.length > 0;
    this.updateCount(visible);
  }

  private renderTileState(): void {
    for (const item of this.items) {
      const tile = this.tiles.get(item.skin.id);
      if (!tile) continue;
      const owned = this.isOwned(item);
      tile.classList.toggle('is-owned', owned);
      tile.classList.toggle('is-locked', !owned);
      tile.classList.toggle('is-equipped', this.state.selected === item.skin.id);
    }
  }

  private updateBalance(): void {
    if (typeof this.state.balance === 'number') {
      this.balance.textContent = formatNumber(this.state.balance);
    }
  }

  /** Static "left to finish" counts, refreshed when the collection opens or changes. */
  private updateLeft(): void {
    const counts = collectionLeft(this.state.owned);
    setRetentionLine(this.left, collectionTotalLeftLine(counts.left));
    for (const button of Array.from(this.crateFilters.querySelectorAll<HTMLButtonElement>('[data-crate]'))) {
      const id = button.dataset.crate;
      const left = button.querySelector<HTMLElement>('.collection-filter__left');
      if (!left) continue;
      if (!id || id === 'all') {
        setRetentionLine(left, null);
        continue;
      }
      const crate = counts.crates.find((entry) => entry.id === id);
      setRetentionLine(left, crate ? crateLeftLine(crate.left) : null);
    }
  }

  private updateCount(visible = this.sortedVisible()): void {
    const base = this.items.filter((item) => {
      if (this.prefs.crate !== 'all' && item.skin.crate !== this.prefs.crate) return false;
      if (this.prefs.tier !== 'all' && item.tier !== this.prefs.tier) return false;
      return true;
    });
    const ownedInBase = base.filter((item) => this.isOwned(item)).length;
    this.count.textContent = `${ownedInBase} / ${base.length} OWNED · ${visible.length} SHOWN`;
  }

  private openDetail(id: string): void {
    this.detailId = id;
    this.detail.classList.add('is-open');
    this.renderDetail(id);
    this.stopGridLoop();
    this.startDetailLoop();
    this.handlers.onSound('click');
  }

  private closeDetail(): void {
    this.stopDetailLoop();
    this.detail.classList.remove('is-open');
    this.detailId = null;
    this.drawAllStill();
    if (this.isOpen && !this.state.reduceMotion) this.startGridLoop();
  }

  private renderDetail(id: string): void {
    const item = this.itemById.get(id);
    if (!item) return;
    const { skin } = item;
    const palette = paletteOf(skin);
    const owned = this.isOwned(item);
    const selected = this.state.selected === id;

    this.detailTier.textContent = TIER_LABEL[item.tier];
    this.detailTier.dataset.tier = item.tier;
    this.detailSource.textContent = `${item.crateLabel} CRATE SKIN`;
    this.detailSource.dataset.source = 'crate';
    if (skin.crate) this.detailSource.dataset.crate = skin.crate;
    this.detailName.textContent = skin.name;
    this.detailShape.textContent = `FORM · ${(skin.character?.form ?? 'ORB').toUpperCase()}`;
    this.detailTrail.textContent = `CRATE · ${item.crateLabel}`;
    this.detailPalette.replaceChildren(
      ...palette.map((color) => {
        const swatch = document.createElement('i');
        swatch.className = 'collection-swatch';
        swatch.style.background = color;
        return swatch;
      }),
    );

    const crateName = item.crateLabel;
    const hint = owned
      ? `${crateName} CRATE CHARACTER.`
      : `FOUND IN THE ${crateName} CRATE FOR 50 SPARKS.`;
    this.detailHint.textContent = hint;
    this.oddsButton.hidden = false;
    this.detailOwned.textContent = owned ? (selected ? 'EQUIPPED' : 'OWNED') : 'LOCKED';
    this.detailOwned.classList.toggle('is-owned', owned);
    this.equipButton.textContent = !owned ? 'LOCKED' : selected ? 'EQUIPPED' : 'EQUIP';
    this.equipButton.disabled = !owned || selected;

    if (this.state.reduceMotion) this.drawDetailStill(id);
    else this.drawDetailFrame(id, performance.now());
  }

  // ---------------------------------------------------------------------
  // Drawing
  // ---------------------------------------------------------------------

  private drawTile(item: CollectionItem, time: number, reducedMotion: boolean): void {
    const canvas = this.tileCanvases.get(item.skin.id);
    if (!canvas) return;
    const size = 128;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.translate(size / 2, size / 2 + (reducedMotion ? 0 : Math.sin(time * 1.8 + this.phaseOf(item.skin.id)) * 1.2));
    ctx.globalAlpha = this.isOwned(item) ? 1 : 0.82;
    drawOrbArt(ctx, item.skin, time, 32, 0, 0, { reducedMotion });
    ctx.restore();
    this.tileDrawCounts.set(item.skin.id, (this.tileDrawCounts.get(item.skin.id) ?? 0) + 1);
  }

  private phaseOf(id: string): number {
    let hash = 0;
    for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) % 1000;
    return (hash / 1000) * Math.PI * 2;
  }

  private drawAllStill(): void {
    for (const item of this.items) this.drawTile(item, 0.4, true);
  }

  private drawDetailStill(id: string): void {
    this.drawDetailFrame(id, 0.4, true);
    this.drawPlayFrame(id, 0.4, true);
  }

  private drawDetailFrame(id: string, time: number, reducedMotion = false): void {
    const skin = getSkin(id);
    const ctx = this.detailCanvas.getContext('2d');
    if (!ctx) return;
    const box = this.detailCanvas.getBoundingClientRect();
    const size = Math.max(180, Math.min(320, Math.round(box.width || 240)));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const px = Math.round(size * dpr);
    if (this.detailCanvas.width !== px || this.detailCanvas.height !== px) {
      this.detailCanvas.width = px;
      this.detailCanvas.height = px;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.translate(size / 2, size / 2);
    drawOrbArt(ctx, skin, time, size * 0.3, 0, 0, { reducedMotion });
    ctx.restore();
  }

  private drawPlayFrame(id: string, time: number, reducedMotion = false): void {
    const skin = getSkin(id);
    const ctx = this.detailPlay.getContext('2d');
    if (!ctx) return;
    const w = 156;
    const h = 92;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const px = Math.round(w * dpr);
    if (this.detailPlay.width !== px || this.detailPlay.height !== Math.round(h * dpr)) {
      this.detailPlay.width = px;
      this.detailPlay.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    // Simple dark play field background.
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, 'rgba(10,16,32,0.96)');
    bg.addColorStop(1, 'rgba(4,8,18,0.96)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    const shimmer = reducedMotion ? 0 : (time * 0.12) % 1;
    ctx.strokeStyle = 'rgba(90,160,255,0.22)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      const x = 14 + ((i + shimmer) % 1) * (w - 28);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    ctx.save();
    const y = h * 0.5 + (reducedMotion ? 0 : Math.sin(time * 2.1) * 4);
    const x = w * 0.54;
    // Trail dots behind the moving orb, using the skin trail colours.
    const trailColors = skin.trail.length ? skin.trail : [skin.glow];
    for (let i = 0; i < 4; i++) {
      const dotX = x - (i + 1) * (reducedMotion ? 9 : 8 + 2 * Math.sin(time * 2 + i));
      ctx.fillStyle = `rgba(${trailColors[i % trailColors.length]},${0.42 - i * 0.09})`;
      ctx.beginPath();
      ctx.arc(dotX, y + (reducedMotion ? 0 : Math.sin(time * 2.4 + i) * 3), 5 - i * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.translate(x, y);
    drawOrbArt(ctx, skin, time, 23, 0, 0, { reducedMotion });
    ctx.restore();
  }

  private startGridLoop(): void {
    if (this.state.reduceMotion || !this.isOpen || this.detailId || document.hidden) return;
    if (this.gridRaf) return;
    this.animStart = performance.now();
    const tick = (now: number): void => {
      this.gridRaf = 0;
      if (!this.isOpen || this.state.reduceMotion || this.detailId || document.hidden) return;
      const paused = now < this.scrollPausedUntil;
      if (!paused) {
        const visible: CollectionItem[] = [];
        for (const tile of Array.from(this.grid.querySelectorAll<HTMLButtonElement>('.collection-tile'))) {
          if (tile.hidden) continue;
          const id = tile.dataset.skin;
          if (!id) continue;
          if (this.inView.size === 0 || this.inView.has(id)) {
            const item = this.itemById.get(id);
            if (item) visible.push(item);
          }
          if (visible.length >= ANIMATED_CAP) break;
        }
        const time = (now - this.animStart) / 1000;
        this.visibleAnimated = visible.length;
        for (const item of visible) this.drawTile(item, time, false);
        this.lastDrawTotal = Array.from(this.tileDrawCounts.values()).reduce((a, b) => a + b, 0);
      }
      this.gridRaf = requestAnimationFrame(tick);
    };
    this.gridRaf = requestAnimationFrame(tick);
  }

  private stopGridLoop(): void {
    if (this.gridRaf) cancelAnimationFrame(this.gridRaf);
    this.gridRaf = 0;
    this.visibleAnimated = 0;
  }

  private startDetailLoop(): void {
    if (this.state.reduceMotion || !this.detailId || document.hidden) return;
    if (this.detailRaf) return;
    const id = this.detailId;
    const tick = (now: number): void => {
      this.detailRaf = 0;
      if (!this.detailId || this.detailId !== id || this.state.reduceMotion || document.hidden) return;
      const time = now / 1000;
      this.drawDetailFrame(id, time, false);
      this.drawPlayFrame(id, time, false);
      this.detailRaf = requestAnimationFrame(tick);
    };
    this.detailRaf = requestAnimationFrame(tick);
  }

  private stopDetailLoop(): void {
    if (this.detailRaf) cancelAnimationFrame(this.detailRaf);
    this.detailRaf = 0;
  }

  /** Debug snapshot used by tests and debugState(). */
  debugInfo(): {
    tiles: number;
    drawnTiles: number;
    drawCalls: number;
    liveAnimated: number;
    visibleTiles: number;
    scrollPaused: boolean;
    reduceMotion: boolean;
    crate: CrateFilter;
    tier: 'all' | CollectionTier;
    ownedOnly: boolean;
    sort: SortMode;
    visibleCount: number;
    detailOpen: boolean;
    detailAnimated: boolean;
  } {
    let drawnTiles = 0;
    let drawCalls = 0;
    for (const n of this.tileDrawCounts.values()) {
      if (n > 0) drawnTiles++;
      drawCalls += n;
    }
    return {
      tiles: this.items.length,
      drawnTiles,
      drawCalls: Math.max(drawCalls, this.lastDrawTotal),
      liveAnimated: this.visibleAnimated,
      visibleTiles: this.lastVisibleCount,
      scrollPaused: performance.now() < this.scrollPausedUntil,
      reduceMotion: this.state.reduceMotion,
      crate: this.prefs.crate,
      tier: this.prefs.tier,
      ownedOnly: this.prefs.ownedOnly,
      sort: this.prefs.sort,
      visibleCount: this.lastVisibleCount,
      detailOpen: Boolean(this.detailId),
      detailAnimated: this.detailRaf !== 0,
    };
  }
}

