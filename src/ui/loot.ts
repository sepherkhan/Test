/**
 * LOOT BOX screen controller.
 *
 * The result is decided by the pure loot module before this class runs. This
 * class only presents that result: a CS2-style strip, quick 10x reveals, the
 * reveal card, the summary grid and the odds panel. It never changes a balance
 * or an owned-skin list.
 */

import { BOX_SKINS, drawOrbArt, getSkin } from '../game/skins';
import {
  LOOT_COST,
  LOOT_ODDS,
  LOOT_TEN_COST,
  LOOT_TIERS,
  type LootOpenResult,
  type LootResult,
  type LootTier,
} from '../game/loot';

export interface LootUIHandlers {
  onClose: () => void;
  onOpen: (count: 1 | 10) => void;
  onCollection: () => void;
  onSound: (name: 'tick' | 'unlock' | 'bonus' | 'record' | 'click') => void;
}

export interface LootViewState {
  balance: number;
  owned: ReadonlySet<string>;
  reduceMotion: boolean;
}

type LootSuccess = Extract<LootOpenResult, { ok: true }>;
type ViewName = 'open' | 'spin' | 'reveal' | 'ten' | 'summary' | 'odds';

const STRIP_TILES = 39;
const WINNER_INDEX = 30;
const SPIN_MS = 4000;
const QUICK_REVEAL_MS = 350;

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`LOOT UI: missing element #${id}`);
  return el as T;
}

function formatNumber(value: number): string {
  return Math.max(0, Math.floor(value)).toLocaleString('en-US');
}

function tierLabel(tier: LootTier): string {
  return tier.toUpperCase();
}

function formatPercent(weight: number): string {
  const pct = weight / 10_000;
  if (Number.isInteger(pct)) return `${pct}%`;
  return `${pct.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')}%`;
}

function paletteFor(skinId: string): readonly string[] {
  const skin = getSkin(skinId);
  return skin.box?.palette ?? skin.body;
}

export class LootUI {
  private readonly handlers: LootUIHandlers;

  private readonly screen: HTMLElement;
  private readonly balance: HTMLElement;
  private readonly viewOpen: HTMLElement;
  private readonly viewSpin: HTMLElement;
  private readonly viewReveal: HTMLElement;
  private readonly viewTen: HTMLElement;
  private readonly viewSummary: HTMLElement;
  private readonly viewOdds: HTMLElement;

  private readonly confirm: HTMLElement;
  private readonly confirmText: HTMLElement;
  private readonly status: HTMLElement;

  private readonly strip: HTMLElement;
  private readonly stripWindow: HTMLElement;
  private readonly skip: HTMLButtonElement;
  private readonly spinLabel: HTMLElement;

  private readonly revealCanvas: HTMLCanvasElement;
  private readonly revealTier: HTMLElement;
  private readonly revealName: HTMLElement;
  private readonly revealNote: HTMLElement;

  private readonly tenGrid: HTMLElement;
  private readonly tenLabel: HTMLElement;
  private readonly summaryGrid: HTMLElement;
  private readonly summaryRefund: HTMLElement;
  private readonly summarySpent: HTMLElement;

  private readonly oddsBody: HTMLElement;

  private state: LootViewState = { balance: 0, owned: new Set<string>(), reduceMotion: false };
  private readonly timers = new Set<number>();
  private confirmCallback: (() => void) | null = null;
  private currentResult: LootSuccess | null = null;
  private currentCount: 1 | 10 = 1;

  private spinDone: (() => void) | null = null;
  private spinTarget = 0;
  private skipAction: (() => void) | null = null;

  constructor(handlers: LootUIHandlers) {
    this.handlers = handlers;

    this.screen = byId('screen-loot');
    this.balance = byId('loot-balance');
    this.viewOpen = byId('loot-view-open');
    this.viewSpin = byId('loot-view-spin');
    this.viewReveal = byId('loot-view-reveal');
    this.viewTen = byId('loot-view-ten');
    this.viewSummary = byId('loot-view-summary');
    this.viewOdds = byId('loot-view-odds');

    this.confirm = byId('loot-confirm');
    this.confirmText = byId('loot-confirm-text');
    this.status = byId('loot-status');

    this.strip = byId('loot-strip');
    this.stripWindow = byId('loot-strip-window');
    this.skip = byId<HTMLButtonElement>('btn-loot-skip');
    this.spinLabel = byId('loot-spin-label');

    this.revealCanvas = byId<HTMLCanvasElement>('loot-reveal-canvas');
    this.revealTier = byId('loot-reveal-tier');
    this.revealName = byId('loot-reveal-name');
    this.revealNote = byId('loot-reveal-note');

    this.tenGrid = byId('loot-ten-grid');
    this.tenLabel = byId('loot-ten-label');
    this.summaryGrid = byId('loot-summary-grid');
    this.summaryRefund = byId('loot-summary-refund');
    this.summarySpent = byId('loot-summary-spent');

    this.oddsBody = byId('loot-odds-body');

    byId('btn-loot-close').addEventListener('click', () => this.handlers.onClose());
    byId('btn-loot-open-one').addEventListener('click', () => this.handlers.onOpen(1));
    byId('btn-loot-open-ten').addEventListener('click', () => this.handlers.onOpen(10));
    byId('btn-loot-odds').addEventListener('click', () => this.showOdds());
    byId('btn-loot-collection').addEventListener('click', () => this.handlers.onCollection());

    byId('btn-loot-confirm').addEventListener('click', () => {
      const callback = this.confirmCallback;
      this.confirmCallback = null;
      this.confirm.hidden = true;
      if (callback) callback();
    });
    byId('btn-loot-cancel').addEventListener('click', () => {
      this.confirmCallback = null;
      this.confirm.hidden = true;
    });

    this.skip.addEventListener('click', () => {
      const action = this.skipAction;
      if (action) action();
    });

    byId('btn-loot-again-one').addEventListener('click', () => this.handlers.onOpen(1));
    byId('btn-loot-again-ten').addEventListener('click', () => this.handlers.onOpen(10));
    byId('btn-loot-reveal-collection').addEventListener('click', () => this.handlers.onCollection());
    byId('btn-loot-reveal-done').addEventListener('click', () => this.handlers.onClose());

    byId('btn-loot-summary-again').addEventListener('click', () => this.handlers.onOpen(10));
    byId('btn-loot-summary-collection').addEventListener('click', () => this.handlers.onCollection());
    byId('btn-loot-summary-done').addEventListener('click', () => this.handlers.onClose());

    byId('btn-loot-odds-close').addEventListener('click', () => this.showView('open'));
  }

  /** Show the opening screen and reset every transient view. */
  open(state: LootViewState): void {
    this.clearTimers();
    this.state = { balance: state.balance, owned: state.owned, reduceMotion: state.reduceMotion };
    this.currentResult = null;
    this.currentCount = 1;
    this.spinDone = null;
    this.confirmCallback = null;
    this.confirm.hidden = true;
    this.status.hidden = true;
    this.strip.replaceChildren();
    this.tenGrid.replaceChildren();
    this.summaryGrid.replaceChildren();
    this.balance.textContent = formatNumber(state.balance);
    this.screen.classList.add('show');
    this.showView('open');
  }

  /** Clear every timer and hide the screen. The game owns the screen state. */
  close(): void {
    this.clearTimers();
    this.spinDone = null;
    this.confirmCallback = null;
    this.currentResult = null;
    this.confirm.hidden = true;
    this.status.hidden = true;
    this.strip.replaceChildren();
    this.screen.classList.remove('show');
  }

  update(state: LootViewState): void {
    this.state = { balance: state.balance, owned: state.owned, reduceMotion: state.reduceMotion };
    this.balance.textContent = formatNumber(state.balance);
  }

  setReducedMotion(value: boolean): void {
    this.state = { ...this.state, reduceMotion: value };
    // Turning Reduce Motion on during a spin or quick reveal jumps to the result.
    if (value && this.skipAction) this.skipAction();
  }

  /** Confirm an open that would leave fewer than 100 SPARKS. */
  confirmOpen(count: 1 | 10, balanceAfter: number, onConfirm: () => void): void {
    this.currentCount = count;
    const cost = count === 10 ? LOOT_TEN_COST : LOOT_COST;
    this.showView('open');
    this.confirmText.textContent = `OPEN ${count} FOR ${formatNumber(cost)} SPARKS?\nBALANCE AFTER: ${formatNumber(balanceAfter)} SPARKS`;
    this.confirmCallback = onConfirm;
    this.confirm.hidden = false;
  }

  /** Present an already-decided result. */
  play(result: LootOpenResult, state: LootViewState): void {
    this.clearTimers();
    this.state = {
      balance: result.ok ? result.balanceAfter : state.balance,
      owned: result.ok ? new Set(result.ownedAfter) : state.owned,
      reduceMotion: state.reduceMotion,
    };
    this.balance.textContent = formatNumber(this.state.balance);

    if (!result.ok) {
      this.currentResult = null;
      this.showInsufficient(this.currentCount === 10 ? LOOT_TEN_COST : LOOT_COST);
      return;
    }

    this.currentResult = result;
    this.currentCount = result.results.length === 10 ? 10 : 1;

    if (state.reduceMotion) {
      if (this.currentCount === 10) this.showSummary();
      else this.showReveal(result.results[0]);
      return;
    }

    if (this.currentCount === 10) {
      this.showQuickReveals(result.results.slice(0, 9), () => {
        this.showSpin(result.results[9], () => this.showSummary(), 'OPENING 10/10');
      });
    } else {
      this.showSpin(result.results[0], () => this.showReveal(result.results[0]), 'OPENING...');
    }
  }

  showInsufficient(cost: number): void {
    this.showView('open');
    this.status.textContent = `NOT ENOUGH SPARKS · NEED ${formatNumber(cost)}`;
    this.status.hidden = false;
  }

  // ---------------------------------------------------------------------
  // Views
  // ---------------------------------------------------------------------

  private showView(name: ViewName): void {
    this.viewOpen.hidden = name !== 'open';
    this.viewSpin.hidden = name !== 'spin';
    this.viewReveal.hidden = name !== 'reveal';
    this.viewTen.hidden = name !== 'ten';
    this.viewSummary.hidden = name !== 'summary';
    this.viewOdds.hidden = name !== 'odds';
    this.skip.hidden = name !== 'spin' && name !== 'ten';
    this.confirm.hidden = true;
    this.status.hidden = true;
  }

  private showOdds(): void {
    this.showView('odds');
    this.oddsBody.replaceChildren();
    const isTable = this.oddsBody.tagName === 'TBODY';
    for (const tier of LOOT_TIERS) {
      const weight = LOOT_ODDS[tier];
      const cells = [tierLabel(tier), formatPercent(weight), `1 in ${formatNumber(1_000_000 / weight)}`];
      if (isTable) {
        const row = document.createElement('tr');
        row.dataset.tier = tier;
        for (const text of cells) {
          const cell = document.createElement('td');
          cell.textContent = text;
          row.append(cell);
        }
        this.oddsBody.append(row);
      } else {
        const row = document.createElement('div');
        row.className = 'loot-odds-row';
        row.dataset.tier = tier;
        for (const text of cells) {
          const cell = document.createElement('span');
          cell.textContent = text;
          row.append(cell);
        }
        this.oddsBody.append(row);
      }
    }
  }

  // ---------------------------------------------------------------------
  // 1x strip
  // ---------------------------------------------------------------------

  private showSpin(result: LootResult, done: () => void, label: string): void {
    this.clearTimers();
    this.showView('spin');
    this.spinLabel.textContent = label;
    this.buildStrip(result);
    this.spinDone = done;
    this.skipAction = () => this.finishSpin();

    const winner = this.strip.children[WINNER_INDEX] as HTMLElement | undefined;
    if (!winner) {
      this.finishSpin();
      return;
    }

    const tileWidth = winner.offsetWidth || 84;
    const gapRaw = getComputedStyle(this.strip).columnGap;
    const gap = Number.parseFloat(gapRaw) || 0;
    const step = tileWidth + gap;
    const winnerLeft = winner.offsetLeft || WINNER_INDEX * step;
    const fraction = 0.1 + Math.random() * 0.8;
    const windowWidth = this.stripWindow.clientWidth || 320;
    this.spinTarget = windowWidth / 2 - (winnerLeft + tileWidth * fraction);

    this.strip.style.transition = 'none';
    this.strip.style.transform = 'translateX(0px)';
    // Force a layout read so the browser starts from 0 before the transition.
    void this.strip.offsetWidth;
    this.strip.style.transition = `transform ${SPIN_MS}ms cubic-bezier(0.075,0.82,0.165,1)`;
    this.strip.style.transform = `translateX(${this.spinTarget}px)`;

    this.later(() => this.finishSpin(), SPIN_MS);

    // Ticks start fast and thin out as the strip slows. No rAF loop.
    const started = Date.now();
    const tick = (): void => {
      if (!this.spinDone) return;
      const elapsed = Date.now() - started;
      if (elapsed >= SPIN_MS) return;
      this.handlers.onSound('tick');
      const t = Math.min(1, elapsed / SPIN_MS);
      this.later(tick, 55 + 205 * t * t);
    };
    this.later(tick, 55);
  }

  private finishSpin(): void {
    const done = this.spinDone;
    if (!done) return;
    this.spinDone = null;
    this.skipAction = null;
    this.clearTimers();
    this.strip.style.transition = 'none';
    this.strip.style.transform = `translateX(${this.spinTarget}px)`;
    done();
  }

  private buildStrip(winner: LootResult): void {
    const decorativePool = BOX_SKINS.filter((skin) => {
      const tier = skin.box?.tier;
      return tier === 'common' || tier === 'uncommon' || tier === 'rare';
    });
    const pool = decorativePool.length > 0 ? decorativePool : BOX_SKINS;
    const tiles: HTMLElement[] = [];
    for (let i = 0; i < STRIP_TILES; i++) {
      if (i === WINNER_INDEX) {
        tiles.push(this.makeStripTile(getSkin(winner.skinId).id, winner.tier, true));
      } else {
        const skin = pool[Math.floor(Math.random() * pool.length)] ?? BOX_SKINS[0];
        tiles.push(this.makeStripTile(skin.id, (skin.box?.tier ?? 'common') as LootTier, false));
      }
    }
    this.strip.replaceChildren(...tiles);
  }

  private makeStripTile(skinId: string, tier: LootTier, winner: boolean): HTMLElement {
    const skin = getSkin(skinId);
    const palette = paletteFor(skinId);
    const tile = document.createElement('div');
    tile.className = `loot-tile loot-tile--${tier}${winner ? ' is-winner' : ''}`;
    tile.dataset.tier = tier;
    tile.setAttribute('aria-hidden', 'true');

    const swatch = document.createElement('i');
    swatch.className = 'loot-tile__swatch';
    swatch.style.background = `linear-gradient(135deg, ${palette[0]}, ${palette[1]}, ${palette[2]})`;

    const name = document.createElement('b');
    name.className = 'loot-tile__name';
    name.textContent = skin.name;

    const label = document.createElement('small');
    label.className = 'loot-tile__tier';
    label.textContent = tierLabel(tier);

    tile.append(swatch, name, label);
    return tile;
  }

  // ---------------------------------------------------------------------
  // 10x quick reveals and summary
  // ---------------------------------------------------------------------

  private showQuickReveals(results: LootResult[], done: () => void): void {
    this.clearTimers();
    this.showView('ten');
    this.tenGrid.replaceChildren();
    this.tenLabel.textContent = 'REVEALING 0/9';

    const cards = results.map((result) => {
      const card = this.makeCard(result, 'loot-ten-card');
      card.classList.add('is-pending');
      this.tenGrid.append(card);
      return card;
    });

    let index = 0;
    const revealNext = (): void => {
      if (index >= cards.length) {
        this.skipAction = null;
        done();
        return;
      }
      const card = cards[index];
      card.classList.remove('is-pending');
      card.classList.add('is-on');
      this.playResultSound(results[index]);
      index++;
      this.tenLabel.textContent = `REVEALING ${index}/9`;
      this.later(revealNext, QUICK_REVEAL_MS);
    };

    this.skipAction = () => {
      this.clearTimers();
      for (const card of cards) {
        card.classList.remove('is-pending');
        card.classList.add('is-on');
      }
      this.tenLabel.textContent = '9/9';
      this.showSummary();
    };

    this.later(revealNext, QUICK_REVEAL_MS);
  }

  private showSummary(): void {
    const result = this.currentResult;
    if (!result) return;
    this.clearTimers();
    this.showView('summary');
    this.summaryGrid.replaceChildren(...result.results.map((item) => this.makeCard(item, 'loot-summary-card')));
    this.summaryRefund.textContent = `DUPLICATE REFUND: +${formatNumber(result.refund)} SPARKS`;
    this.summarySpent.textContent = `SPENT: ${formatNumber(result.spent)} SPARKS`;
    this.handlers.onSound(result.refund > 0 ? 'bonus' : 'click');
  }

  // ---------------------------------------------------------------------
  // Reveal card
  // ---------------------------------------------------------------------

  private showReveal(result: LootResult): void {
    this.clearTimers();
    this.showView('reveal');
    const skin = getSkin(result.skinId);
    this.revealTier.className = `loot-tier loot-tier--${result.tier}`;
    this.revealTier.textContent = tierLabel(result.tier);
    this.revealName.textContent = skin.name;
    this.revealNote.textContent = result.duplicate
      ? `DUPLICATE · +${formatNumber(result.refund)} SPARKS`
      : 'NEW SKIN';
    this.revealNote.classList.toggle('is-duplicate', result.duplicate);
    this.revealNote.classList.toggle('is-new', !result.duplicate);
    this.drawReveal(result.skinId);
    this.playResultSound(result);
  }

  private drawReveal(skinId: string): void {
    const ctx = this.revealCanvas.getContext('2d');
    if (!ctx) return;
    const size = Math.max(140, Math.min(260, this.revealCanvas.clientWidth || 220));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.revealCanvas.width = Math.round(size * dpr);
    this.revealCanvas.height = Math.round(size * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.translate(size / 2, size / 2);
    drawOrbArt(ctx, getSkin(skinId), 0, size * 0.27, 0, 0, { reducedMotion: true });
    ctx.restore();
  }

  private makeCard(result: LootResult, className: string): HTMLElement {
    const skin = getSkin(result.skinId);
    const palette = paletteFor(result.skinId);
    const card = document.createElement('div');
    card.className = `${className} loot-card loot-card--${result.tier}`;
    card.dataset.skin = result.skinId;
    card.dataset.tier = result.tier;

    const swatch = document.createElement('i');
    swatch.className = 'loot-card__swatch';
    swatch.style.background = `linear-gradient(135deg, ${palette[0]}, ${palette[1]}, ${palette[2]})`;

    const name = document.createElement('b');
    name.className = 'loot-card__name';
    name.textContent = skin.name;

    const tier = document.createElement('small');
    tier.className = 'loot-card__tier';
    tier.textContent = tierLabel(result.tier);

    card.append(swatch, name, tier);

    if (result.duplicate) {
      const duplicate = document.createElement('small');
      duplicate.className = 'loot-card__duplicate';
      duplicate.textContent = `DUPLICATE +${formatNumber(result.refund)}`;
      card.append(duplicate);
    }
    return card;
  }

  private playResultSound(result: LootResult): void {
    if (result.tier === 'red' || result.tier === 'mythic') this.handlers.onSound('record');
    else if (result.duplicate) this.handlers.onSound('bonus');
    else this.handlers.onSound('unlock');
  }

  // ---------------------------------------------------------------------
  // Timers
  // ---------------------------------------------------------------------

  private later(fn: () => void, ms: number): number {
    const id = window.setTimeout(() => {
      this.timers.delete(id);
      fn();
    }, ms);
    this.timers.add(id);
    return id;
  }

  private clearTimers(): void {
    for (const id of this.timers) window.clearTimeout(id);
    this.timers.clear();
    this.skipAction = null;
  }
}
