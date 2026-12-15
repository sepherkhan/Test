/**
 * LOOT BOX collection screen: 306 box skins, tier filters and a detail sheet.
 *
 * The grid uses palette swatches instead of 306 canvases so it opens fast. Only
 * the detail sheet draws the real orb, with the same shared draw function as
 * gameplay. No animation loop and no shadowBlur.
 */

import { BOX_SKINS, drawOrbArt, getSkin, type SkinDef } from '../game/skins';
import type { SkinTier } from '../game/boxSkins';

export interface CollectionUIHandlers {
  onClose: () => void;
  onEquip: (skinId: string) => void;
  onSound: (name: 'click' | 'unlock') => void;
}

export interface CollectionViewState {
  owned: ReadonlySet<string>;
  selected: string;
  reduceMotion: boolean;
  /** Optional so existing callers can omit it; shown when supplied. */
  balance?: number;
}

interface BoxMeta {
  tier: SkinTier;
  shape: string;
  trail: string;
  palette: readonly string[];
}

type BoxSkin = SkinDef & { box?: BoxMeta };

const FILTERS: readonly { tier: 'all' | SkinTier; label: string }[] = [
  { tier: 'all', label: 'ALL' },
  { tier: 'common', label: 'COMMON' },
  { tier: 'uncommon', label: 'UNCOMMON' },
  { tier: 'rare', label: 'RARE' },
  { tier: 'epic', label: 'EPIC' },
  { tier: 'red', label: 'RED' },
  { tier: 'mythic', label: 'MYTHIC' },
];

const TIER_LABEL: Record<SkinTier, string> = {
  common: 'COMMON',
  uncommon: 'UNCOMMON',
  rare: 'RARE',
  epic: 'EPIC',
  red: 'RED',
  mythic: 'MYTHIC',
};

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`NEON DODGE: missing element #${id}`);
  return el as T;
}

function metaOf(skin: BoxSkin): BoxMeta {
  const box = skin.box;
  return {
    tier: box?.tier ?? 'common',
    shape: box?.shape ?? 'circle',
    trail: box?.trail ?? 'none',
    palette: box?.palette ?? [skin.body[0], skin.body[2], skin.body[4]],
  };
}

function formatNumber(value: number): string {
  return Math.max(0, Math.floor(value)).toLocaleString('en-US');
}

export class CollectionUI {
  private readonly handlers: CollectionUIHandlers;
  private readonly balance: HTMLElement;
  private readonly count: HTMLElement;
  private readonly filters: HTMLElement;
  private readonly grid: HTMLElement;
  private readonly detail: HTMLElement;
  private readonly detailCanvas: HTMLCanvasElement;
  private readonly detailTier: HTMLElement;
  private readonly detailName: HTMLElement;
  private readonly detailShape: HTMLElement;
  private readonly detailTrail: HTMLElement;
  private readonly detailPalette: HTMLElement;
  private readonly detailOwned: HTMLElement;
  private readonly equipButton: HTMLButtonElement;
  private readonly detailClose: HTMLButtonElement;
  private readonly burst: HTMLElement;

  private readonly skins: readonly BoxSkin[] = BOX_SKINS as readonly BoxSkin[];
  private readonly tiles = new Map<string, HTMLButtonElement>();
  private state: CollectionViewState = {
    owned: new Set<string>(),
    selected: '',
    reduceMotion: false,
  };
  private filter: 'all' | SkinTier = 'all';
  private detailId: string | null = null;
  private burstTimer = 0;

  constructor(handlers: CollectionUIHandlers) {
    this.handlers = handlers;
    this.balance = byId('collection-balance');
    this.count = byId('collection-count');
    this.filters = byId('collection-filters');
    this.grid = byId('collection-grid');
    this.detail = byId('collection-detail');
    this.detailCanvas = byId<HTMLCanvasElement>('collection-detail-canvas');
    this.detailTier = byId('collection-detail-tier');
    this.detailName = byId('collection-detail-name');
    this.detailShape = byId('collection-detail-shape');
    this.detailTrail = byId('collection-detail-trail');
    this.detailPalette = byId('collection-detail-palette');
    this.detailOwned = byId('collection-detail-owned');
    this.equipButton = byId<HTMLButtonElement>('btn-collection-equip');
    this.detailClose = byId<HTMLButtonElement>('btn-collection-detail-close');
    this.burst = byId('collection-detail-burst');

    this.buildFilters();
    this.buildTiles();
    this.bind();
  }

  open(state: CollectionViewState): void {
    this.state = state;
    this.filter = 'all';
    this.detailId = null;
    this.detail.classList.remove('is-open');
    this.clearBurst();
    this.syncFilters();
    this.applyFilter();
    this.renderTileState();
    this.updateBalance();
    this.updateCount();
  }

  close(): void {
    this.detail.classList.remove('is-open');
    this.detailId = null;
    this.clearBurst();
  }

  update(state: CollectionViewState): void {
    this.state = state;
    this.renderTileState();
    this.updateBalance();
    this.updateCount();
    if (this.detailId) this.renderDetail(this.detailId);
  }

  setReducedMotion(value: boolean): void {
    this.state = { ...this.state, reduceMotion: value };
    if (value) this.clearBurst();
  }

  /** Red-tier equip burst: one short CSS ring, never under Reduce Motion. */
  showEquipBurst(): void {
    if (this.state.reduceMotion) return;
    this.clearBurst();
    this.burst.classList.remove('is-burst');
    // Force a reflow so the same class can replay.
    void this.burst.offsetWidth;
    this.burst.classList.add('is-burst');
    this.burstTimer = window.setTimeout(() => {
      this.burst.classList.remove('is-burst');
      this.burstTimer = 0;
    }, 700);
  }

  private buildFilters(): void {
    if (this.filters.children.length === 0) {
      for (const item of FILTERS) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'collection-filter';
        button.dataset.tier = item.tier;
        button.textContent = item.label;
        this.filters.appendChild(button);
      }
    }
    this.syncFilters();
  }

  private buildTiles(): void {
    const fragment = document.createDocumentFragment();
    for (const skin of this.skins) {
      const meta = metaOf(skin);
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'collection-tile';
      tile.dataset.skin = skin.id;
      tile.dataset.tier = meta.tier;
      tile.setAttribute('role', 'listitem');
      tile.setAttribute('aria-label', `${skin.name}, ${TIER_LABEL[meta.tier]}`);

      const swatch = document.createElement('span');
      swatch.className = 'collection-tile__swatch';
      swatch.setAttribute('aria-hidden', 'true');
      const palette = meta.palette;
      swatch.style.setProperty('--c1', palette[0] ?? '#ffffff');
      swatch.style.setProperty('--c2', palette[1] ?? palette[0] ?? '#ffffff');
      swatch.style.setProperty('--c3', palette[2] ?? palette[1] ?? '#ffffff');
      swatch.style.setProperty('--c4', palette[3] ?? palette[2] ?? '#000000');

      const name = document.createElement('span');
      name.className = 'collection-tile__name';
      name.textContent = skin.name;

      const tier = document.createElement('span');
      tier.className = 'collection-tile__tier';
      tier.textContent = TIER_LABEL[meta.tier];

      tile.append(swatch, name, tier);
      fragment.appendChild(tile);
      this.tiles.set(skin.id, tile);
    }
    this.grid.replaceChildren(fragment);
  }

  private bind(): void {
    this.filters.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null;
      const button = target?.closest<HTMLButtonElement>('[data-tier]');
      if (!button || !this.filters.contains(button)) return;
      const tier = button.dataset.tier;
      if (!tier) return;
      this.filter = tier === 'all' ? 'all' : (tier as SkinTier);
      this.syncFilters();
      this.applyFilter();
      this.updateCount();
      this.handlers.onSound('click');
    });

    this.grid.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null;
      const tile = target?.closest<HTMLButtonElement>('.collection-tile');
      if (!tile || !this.grid.contains(tile)) return;
      const id = tile.dataset.skin;
      if (!id) return;
      this.openDetail(id);
    });

    this.detailClose.addEventListener('click', () => {
      this.detail.classList.remove('is-open');
      this.detailId = null;
      this.handlers.onSound('click');
    });

    this.equipButton.addEventListener('click', () => {
      if (!this.detailId || this.equipButton.disabled) return;
      this.handlers.onSound('click');
      this.handlers.onEquip(this.detailId);
    });

    byId<HTMLButtonElement>('btn-collection-close').addEventListener('click', () => {
      this.handlers.onSound('click');
      this.handlers.onClose();
    });
  }

  private syncFilters(): void {
    for (const button of Array.from(this.filters.querySelectorAll<HTMLButtonElement>('[data-tier]'))) {
      const on = button.dataset.tier === this.filter;
      button.classList.toggle('is-on', on);
      button.setAttribute('aria-pressed', String(on));
    }
  }

  private applyFilter(): void {
    for (const [id, tile] of this.tiles) {
      const skin = this.skins.find((entry) => entry.id === id);
      const tier = skin ? metaOf(skin).tier : 'common';
      tile.hidden = this.filter !== 'all' && tier !== this.filter;
    }
  }

  private renderTileState(): void {
    for (const [id, tile] of this.tiles) {
      tile.classList.toggle('is-owned', this.state.owned.has(id));
      tile.classList.toggle('is-equipped', this.state.selected === id);
    }
  }

  private updateBalance(): void {
    if (typeof this.state.balance === 'number') {
      this.balance.textContent = formatNumber(this.state.balance);
    }
  }

  private updateCount(): void {
    const owned = this.skins.filter((skin) => this.state.owned.has(skin.id)).length;
    let visible = 0;
    for (const tile of this.tiles.values()) if (!tile.hidden) visible++;
    this.count.textContent = `${owned} / ${this.skins.length} OWNED · ${visible} SHOWN`;
  }

  private openDetail(id: string): void {
    this.detailId = id;
    this.detail.classList.add('is-open');
    this.renderDetail(id);
    this.handlers.onSound('click');
  }

  private renderDetail(id: string): void {
    const skin = getSkin(id) as BoxSkin;
    const meta = metaOf(skin);
    const owned = this.state.owned.has(id);
    const selected = this.state.selected === id;

    this.detailTier.textContent = TIER_LABEL[meta.tier];
    this.detailTier.dataset.tier = meta.tier;
    this.detailName.textContent = skin.name;
    this.detailShape.textContent = meta.shape.toUpperCase();
    this.detailTrail.textContent = meta.trail.toUpperCase();
    this.detailOwned.textContent = selected ? 'EQUIPPED' : owned ? 'OWNED' : 'LOCKED · OPEN BOXES';

    this.detailPalette.replaceChildren(
      ...meta.palette.map((hex) => {
        const swatch = document.createElement('span');
        swatch.className = 'collection-swatch';
        swatch.style.background = hex;
        swatch.title = hex;
        swatch.setAttribute('aria-label', hex);
        return swatch;
      }),
    );

    this.equipButton.disabled = !owned || selected;
    this.equipButton.textContent = selected ? 'EQUIPPED' : owned ? 'EQUIP' : 'LOCKED · OPEN BOXES';

    this.drawDetail(skin);
  }

  private drawDetail(skin: SkinDef): void {
    const canvas = this.detailCanvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const size = 220;
    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.translate(size / 2, size / 2);
    drawOrbArt(ctx, skin, 0.8, 74, 0, 0, { reducedMotion: true });
    ctx.restore();
  }

  private clearBurst(): void {
    if (this.burstTimer) {
      window.clearTimeout(this.burstTimer);
      this.burstTimer = 0;
    }
    this.burst.classList.remove('is-burst');
  }
}
