/**
 * Skins shop overlay: animated swatch tiles, a large live preview, the
 * BUY / EQUIP action and the background theme picker. DOM plus small canvases.
 */

import { SHIELD } from '../game/config';
import { clamp } from '../game/math';
import { themeRewardKey } from '../game/levels';
import { drawOrbArt, drawShieldArt, getSkin, isSkinId, type SkinDef, SKINS } from '../game/skins';
import { TapGuard } from '../game/tapGuard';
import { THEMES, type ThemeDef } from '../game/themes';
import { getLang } from '../i18n';

export interface ShopState {
  coins: number;
  owned: ReadonlySet<string>;
  selected: string;
  theme: string;
  /** Campaign levels cleared so far (level-locked cosmetics open after the previous level is cleared). */
  cleared: ReadonlySet<number>;
  /** Level-only rewards granted by campaign clears ("skin:volt", "theme:neonvoid", ...). */
  unlockedCosmetics: ReadonlySet<string>;
}

export interface ShopHandlers {
  onClose: () => void;
  onPreview: (skinId: string) => void;
  onBuy: (skinId: string) => void;
  onEquip: (skinId: string) => void;
  onTheme: (themeId: string) => void;
}

interface Swatch {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
  skin: SkinDef;
  phase: number;
}

interface TileRefs {
  button: HTMLButtonElement;
  price: HTMLElement;
  /** "120 more" line under the price of a locked tile. */
  more: HTMLElement;
  state?: HTMLElement;
}

interface ThemeRefs {
  button: HTMLButtonElement;
  need: HTMLElement;
  state?: HTMLElement;
}

function stateIcon(kind: 'locked' | 'owned' | 'selected'): string {
  if (kind === 'locked') {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="9.5" rx="2" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></svg>';
  }
  if (kind === 'selected') {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="2.4" fill="currentColor" stroke="none" /></svg>';
  }
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.2 4.4 4.3L19 7" /></svg>';
}

function stateLabel(kind: 'locked' | 'owned' | 'selected'): string {
  const zh = getLang() === 'zh';
  if (kind === 'selected') return zh ? '已选中' : 'Selected';
  if (kind === 'owned') return zh ? '已拥有' : 'Owned';
  return zh ? '未解锁' : 'Locked';
}

function themeIsOpen(theme: ThemeDef, state: ShopState): boolean {
  if (theme.unlockLevel <= 0) return true;
  return state.unlockedCosmetics.has(themeRewardKey(theme.id));
}

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`NEON DODGE: missing element #${id}`);
  return el as T;
}

const INITIAL_STATE: ShopState = {
  coins: 0,
  owned: new Set<string>([SKINS[0].id]),
  selected: SKINS[0].id,
  theme: THEMES[0].id,
  cleared: new Set<number>(),
  unlockedCosmetics: new Set<string>(),
};

export class ShopUI {
  private readonly abort = new AbortController();
  private readonly handlers: ShopHandlers;
  private readonly grid: HTMLElement;
  private readonly gridWrap: HTMLElement;
  private readonly themeGrid: HTMLElement;
  private readonly previewCanvas: HTMLCanvasElement;
  private readonly previewCtx: CanvasRenderingContext2D | null;
  private readonly previewName: HTMLElement;
  private readonly previewBlurb: HTMLElement;
  private readonly previewNeed: HTMLElement;
  private readonly actionBtn: HTMLButtonElement;
  private readonly backLabel: HTMLElement | null;
  private readonly tiles = new Map<string, TileRefs>();
  private readonly themeButtons = new Map<string, ThemeRefs>();
  private readonly swatches: Swatch[] = [];
  private readonly actionGuard = new TapGuard();
  private readonly reducedMotion: boolean;

  private state: ShopState = INITIAL_STATE;
  private previewId: string = SKINS[0].id;
  private visible = false;
  private time = 0.9;
  private lastNow = 0;
  private raf = 0;
  /** Seconds since the last swatch redraw (the small tiles run at about 30 fps). */
  private swatchAccum = 0;

  constructor(handlers: ShopHandlers) {
    this.handlers = handlers;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.grid = byId('shop-skin-grid');
    this.gridWrap = this.grid.parentElement as HTMLElement;
    this.themeGrid = byId('theme-grid');
    this.previewCanvas = byId<HTMLCanvasElement>('shop-skin-preview');
    this.previewCtx = this.previewCanvas.getContext('2d');
    this.previewName = byId('shop-skin-name');
    this.previewBlurb = byId('shop-skin-blurb');
    this.previewNeed = byId('shop-skin-need');
    this.actionBtn = byId<HTMLButtonElement>('btn-shop-action');
    this.backLabel = byId('btn-shop-back').querySelector('span');

    this.buildTiles();
    this.buildThemes();
    this.bind();
  }

  /** Open the shop on the given state; preview starts on the equipped skin. */
  openWith(state: ShopState): void {
    this.state = state;
    this.previewId = state.selected;
    this.sync();
    this.visible = true;
    this.lastNow = 0;
    this.updateScrollFade();
    requestAnimationFrame(() => this.updateScrollFade());
    if (this.reducedMotion) {
      this.draw();
    } else if (this.raf === 0) {
      this.raf = requestAnimationFrame(this.tick);
    }
  }

  close(): void {
    this.visible = false;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  /** Skin currently shown in the chosen-skin preview pane. */
  get previewSkinId(): string {
    return this.previewId;
  }

  /** Text on the back button: the shop can open from the menu, pause card or game-over card. */
  setBackLabel(label: string): void {
    const el = this.backLabel;
    if (el) el.textContent = label;
  }

  /** Refresh tile states, preview info and the action button after a purchase or selection. */
  update(state: ShopState): void {
    this.state = state;
    if (!isSkinId(this.previewId)) this.previewId = state.selected;
    this.sync();
    this.updateScrollFade();
    if (this.visible && this.reducedMotion) this.draw();
  }

  destroy(): void {
    this.abort.abort();
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  // ------------------------------------------------------------------------
  // Build
  // ------------------------------------------------------------------------

  private buildTiles(): void {
    const { signal } = this.abort;
    for (const skin of SKINS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'skin-tile';
      btn.dataset.skin = skin.id;
      btn.id = `skin-tile-${skin.id}`;
      btn.setAttribute('role', 'option');
      // Roving tabindex: only the previewed tile is in the tab order.
      btn.tabIndex = -1;
      btn.addEventListener(
        'click',
        () => {
          this.previewId = skin.id;
          this.handlers.onPreview(skin.id);
          this.sync();
          if (this.visible && this.reducedMotion) this.draw();
        },
        { signal },
      );
      btn.addEventListener('keydown', (e) => this.onTileKey(e, skin.id), { signal });

      const art = document.createElement('span');
      art.className = 'skin-tile__art';
      const canvas = document.createElement('canvas');
      canvas.className = 'skin-tile__canvas';
      canvas.setAttribute('aria-hidden', 'true');
      art.appendChild(canvas);

      const name = document.createElement('span');
      name.className = 'skin-tile__name';
      name.textContent = skin.name;

      const price = document.createElement('span');
      price.className = 'skin-tile__price';

      const more = document.createElement('span');
      more.className = 'skin-tile__more';

      btn.append(art, name, price, more);
      this.grid.appendChild(btn);
      this.tiles.set(skin.id, { button: btn, price, more });
      this.swatches.push({
        canvas,
        ctx: canvas.getContext('2d'),
        skin,
        phase: this.swatches.length * 0.7,
      });
    }
  }

  private buildThemes(): void {
    const { signal } = this.abort;
    for (const theme of THEMES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'theme-tile';
      btn.dataset.themeId = theme.id;
      btn.setAttribute('role', 'radio');
      btn.tabIndex = -1;
      btn.addEventListener(
        'click',
        () => {
          if (!themeIsOpen(theme, this.state)) return;
          this.handlers.onTheme(theme.id);
        },
        { signal },
      );
      btn.addEventListener(
        'keydown',
        (e) => {
          if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') {
            return;
          }
          e.preventDefault();
          const dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
          const index = THEMES.findIndex((t) => t.id === theme.id);
          // Skip level-locked themes when moving with the keyboard.
          let cursor = index;
          for (let step = 0; step < THEMES.length; step++) {
            cursor = (cursor + dir + THEMES.length) % THEMES.length;
            if (themeIsOpen(THEMES[cursor], this.state)) break;
          }
          const next = THEMES[cursor];
          this.handlers.onTheme(next.id);
          this.themeButtons.get(next.id)?.button.focus();
        },
        { signal },
      );

      const swatch = document.createElement('span');
      swatch.className = 'theme-tile__swatch';
      swatch.setAttribute('aria-hidden', 'true');

      const name = document.createElement('span');
      name.className = 'theme-tile__name';
      name.textContent = theme.name;

      const need = document.createElement('span');
      need.className = 'theme-tile__need';

      btn.append(swatch, name, need);
      this.themeGrid.appendChild(btn);
      this.themeButtons.set(theme.id, { button: btn, need });
    }
  }

  private bind(): void {
    const { signal } = this.abort;
    for (const id of ['btn-shop-close', 'btn-shop-back']) {
      const btn = byId<HTMLButtonElement>(id);
      btn.addEventListener(
        'click',
        (e) => {
          e.preventDefault();
          btn.blur();
          this.handlers.onClose();
        },
        { signal },
      );
    }

    this.actionBtn.addEventListener('click', () => this.activate(this.previewId), { signal });
    this.gridWrap.addEventListener('scroll', () => this.updateScrollFade(), { signal, passive: true });

    const redraw = () => {
      this.updateScrollFade();
      if (this.visible && this.reducedMotion) this.draw();
    };
    window.addEventListener('resize', redraw, { signal });
    window.addEventListener('orientationchange', redraw, { signal });
  }

  /** Arrow keys move across the grid; Enter or Space equips or buys the previewed skin. */
  private onTileKey(e: KeyboardEvent, id: string): void {
    const index = SKINS.findIndex((s) => s.id === id);
    if (index < 0) return;
    const cols = 5;
    let next = -1;
    switch (e.key) {
      case 'ArrowRight':
        next = index + 1;
        break;
      case 'ArrowLeft':
        next = index - 1;
        break;
      case 'ArrowDown':
        next = index + cols;
        break;
      case 'ArrowUp':
        next = index - cols;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = SKINS.length - 1;
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        this.activate(id);
        return;
      default:
        return;
    }
    e.preventDefault();
    this.focusTile(clamp(next, 0, SKINS.length - 1));
  }

  /** Move the roving tabindex and preview to a tile, then focus it. */
  private focusTile(index: number): void {
    const skin = SKINS[index];
    if (!skin) return;
    this.previewId = skin.id;
    this.handlers.onPreview(skin.id);
    this.sync();
    if (this.visible && this.reducedMotion) this.draw();
    this.tiles.get(skin.id)?.button.focus();
  }

  /** Equip an owned crate character. Locked characters can only be won from crates. */
  private activate(id: string): void {
    if (!this.actionGuard.allow()) return;
    const skin = getSkin(id);
    if (skin.source === 'crate') {
      if (this.state.owned.has(skin.id) && skin.id !== this.state.selected) this.handlers.onEquip(skin.id);
    }
  }

  // ------------------------------------------------------------------------
  // State -> DOM
  // ------------------------------------------------------------------------

  private sync(): void {
    const state = this.state;
    const preview = getSkin(this.previewId);

    for (const skin of SKINS) {
      const refs = this.tiles.get(skin.id);
      if (!refs) continue;
      const owned = state.owned.has(skin.id);
      const selected = state.selected === skin.id;
      refs.button.classList.toggle('is-owned', owned);
      refs.button.classList.toggle('is-selected', selected);
      refs.button.classList.toggle('is-preview', skin.id === preview.id);
      refs.button.dataset.locked = String(!owned);
      refs.button.dataset.levelLocked = 'false';
      refs.button.dataset.levelOnly = 'false';
      refs.button.setAttribute('aria-selected', String(selected));
      refs.button.setAttribute(
        'aria-label',
        owned ? `${skin.name}${selected ? ', equipped' : ', owned'}` : `${skin.name}, locked. Open crates to unlock.`,
      );
      refs.button.tabIndex = skin.id === preview.id ? 0 : -1;
      refs.price.classList.toggle('is-owned', owned);
      refs.price.textContent = owned ? (selected ? 'EQUIPPED' : 'OWNED') : 'CRATE SKIN';
      refs.more.textContent = '';
      refs.more.classList.add('is-hidden');
      const skinState: 'locked' | 'owned' | 'selected' = selected ? 'selected' : owned ? 'owned' : 'locked';
      refs.button.dataset.state = skinState;
      if (!refs.state) {
        refs.state = document.createElement('span');
        refs.state.className = 'skin-tile__state';
        refs.button.appendChild(refs.state);
      }
      refs.state.dataset.kind = skinState;
      refs.state.innerHTML = `${stateIcon(skinState)}<span class="state-text">${stateLabel(skinState)}</span>`;
    }

    this.grid.setAttribute('aria-activedescendant', `skin-tile-${preview.id}`);
    this.previewName.textContent = preview.name;
    this.previewBlurb.textContent = preview.blurb;

    const owned = state.owned.has(preview.id);
    const selected = state.selected === preview.id;

    this.actionBtn.dataset.skin = preview.id;
    if (selected) {
      this.actionBtn.className = 'btn btn--ghost shop-action is-equipped';
      this.actionBtn.textContent = 'EQUIPPED';
      this.actionBtn.disabled = true;
    } else if (owned) {
      this.actionBtn.className = 'btn btn--primary shop-action';
      this.actionBtn.textContent = 'EQUIP';
      this.actionBtn.disabled = false;
    } else {
      this.actionBtn.className = 'btn btn--ghost shop-action is-locked';
      this.actionBtn.textContent = 'FROM CRATES';
      this.actionBtn.disabled = true;
    }
    this.previewNeed.textContent = owned ? '' : 'Open crates to unlock this character.';

    for (const theme of THEMES) {
      const refs = this.themeButtons.get(theme.id);
      if (!refs) continue;
      const active = theme.id === state.theme;
      const themeOpen = themeIsOpen(theme, state);
      refs.button.classList.toggle('is-selected', active);
      refs.button.classList.toggle('is-locked', !themeOpen);
      refs.button.dataset.levelLocked = String(!themeOpen);
      refs.button.setAttribute('aria-checked', String(active));
      refs.need.textContent = themeOpen ? '' : `CLEAR LEVEL ${theme.unlockLevel}`;
      const themeState: 'locked' | 'owned' | 'selected' = active ? 'selected' : themeOpen ? 'owned' : 'locked';
      refs.button.dataset.state = themeState;
      if (!refs.state) {
        refs.state = document.createElement('span');
        refs.state.className = 'theme-tile__state';
        refs.button.appendChild(refs.state);
      }
      refs.state.dataset.kind = themeState;
      refs.state.innerHTML = `${stateIcon(themeState)}<span class="state-text">${stateLabel(themeState)}</span>`;
      refs.button.tabIndex = active ? 0 : -1;
    }
    this.updateScrollFade();
  }

  /** Bottom fade hint while more skin rows sit below the fold; removed at the end. */
  private updateScrollFade(): void {
    const wrap = this.gridWrap;
    const more = wrap.scrollHeight - wrap.clientHeight - wrap.scrollTop > 2;
    wrap.classList.toggle('has-fade', wrap.scrollHeight > wrap.clientHeight + 1 && more);
  }

  // ------------------------------------------------------------------------
  // Canvas drawing (only while the shop is open)
  // ------------------------------------------------------------------------

  private readonly tick = (now: number): void => {
    this.raf = 0;
    if (!this.visible) return;
    const dt = this.lastNow === 0 ? 0 : Math.min(Math.max(0, (now - this.lastNow) / 1000), 0.05);
    this.lastNow = now;
    this.time += dt;
    // The large preview runs at full rate; the small swatches at about 30 fps.
    this.drawPreview();
    this.swatchAccum += dt;
    if (this.swatchAccum >= 1 / 30) {
      this.swatchAccum = 0;
      this.drawSwatches();
    }
    this.raf = requestAnimationFrame(this.tick);
  };

  private draw(): void {
    this.drawPreview();
    this.drawSwatches();
  }

  private prepare(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D): { w: number; h: number } | null {
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    if (cw <= 0 || ch <= 0) return null;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pw = Math.round(cw * dpr);
    const ph = Math.round(ch * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    return { w: cw, h: ch };
  }

  private drawPreview(): void {
    const ctx = this.previewCtx;
    if (!ctx) return;
    const size = this.prepare(this.previewCanvas, ctx);
    if (!size) return;
    const skin = getSkin(this.previewId);
    const r = Math.min(size.w, size.h) * 0.2;
    ctx.save();
    ctx.translate(size.w / 2, size.h / 2);
    drawOrbArt(ctx, skin, this.time, r, 0.5 * Math.sin(this.time * 1.4), 0, {
      runTime: this.time,
      reducedMotion: this.reducedMotion,
    });
    // Show the skin's shield ring tint around the preview orb.
    drawShieldArt(ctx, skin, SHIELD.duration, this.time, r, true);
    ctx.restore();
  }

  private drawSwatches(): void {
    for (const sw of this.swatches) {
      const ctx = sw.ctx;
      if (!ctx) continue;
      const size = this.prepare(sw.canvas, ctx);
      if (!size) continue;
      const r = Math.min(size.w, size.h) * 0.19;
      ctx.save();
      ctx.translate(size.w / 2, size.h / 2);
      drawOrbArt(ctx, sw.skin, this.time + sw.phase, r, 0.55 * Math.sin(this.time * 0.9 + sw.phase), 0, {
        runTime: this.time + sw.phase,
        reducedMotion: this.reducedMotion,
      });
      ctx.restore();
    }
  }
}
