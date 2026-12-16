/**
 * PASS D crate screen controller.
 *
 * Five themed crates: SPACESHIP, ANIMAL, ALIEN, CAR and CHRISTMAS. Each open
 * shows the selected crate roster and the same real odds. Ten-bound open: ten
 * wheels spin side by side, with rising glow, particles and one tier pulse per
 * wheel. Results reveal one by one. A single open uses one bigger wheel.
 * Reduce Motion skips the spin and still reveals every result calmly.
 */

import {
  DUPLICATE_REFUND,
  LOOT_COST,
  LOOT_ODDS,
  LOOT_TEN_COST,
  LOOT_TIERS,
  type LootOpenResult,
  type LootResult,
  type LootTier,
} from '../game/loot';
import { CRATES, getCrate, type CrateId } from '../game/crates';
import { playCrateCue, wheelTierFor, type SoundName } from '../game/cues';
import { crateSkins, drawOrbArt, getSkin, type SkinDef } from '../game/skins';

export interface LootUIHandlers {
  onClose: () => void;
  onOpen: (count: 1 | 10, crate: CrateId) => void;
  onCrate: (crate: CrateId) => void;
  onCollection: () => void;
  onSound: (name: SoundName) => void;
}

export interface LootViewState {
  balance: number;
  owned: ReadonlySet<string>;
  reduceMotion: boolean;
  crate: CrateId;
}

type LootSuccess = Extract<LootOpenResult, { ok: true }>;
type ViewName = 'open' | 'spin' | 'reveal' | 'ten' | 'summary' | 'odds';

const REEL_CELLS = 16;
const WINNER_CELL = 14;
const WHEEL_10_SPIN_MS = 2500;
const WHEEL_1_SPIN_MS = 3000;
const REVEAL_STEP_MS = 380;
const AFTER_REVEAL_MS = 700;

const TIER_COLOR: Record<LootTier, string> = {
  common: '#94a3b8',
  rare: '#38bdf8',
  epic: '#c084fc',
  legendary: '#ffd166',
  secret: '#ff5cf4',
};

const TIER_LABEL: Record<LootTier, string> = {
  common: 'COMMON',
  rare: 'RARE',
  epic: 'EPIC',
  legendary: 'LEGENDARY',
  secret: 'SECRET',
};

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`CRATE UI: missing element #${id}`);
  return el as T;
}

function formatNumber(value: number): string {
  return Math.max(0, Math.floor(value)).toLocaleString('en-US');
}

function tierLabel(tier: LootTier): string {
  return TIER_LABEL[tier] ?? tier.toUpperCase();
}

function formatPercent(weight: number): string {
  const pct = weight / 10_000;
  if (Number.isInteger(pct)) return `${pct}%`;
  return `${pct.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')}%`;
}

function paletteFor(skin: SkinDef): readonly string[] {
  return skin.character?.palette ?? skin.box?.palette ?? skin.body;
}

function canvasFor(skin: SkinDef, time: number, radius: number, reducedMotion: boolean): HTMLCanvasElement {
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.save();
    ctx.translate(size / 2, size / 2);
    drawOrbArt(ctx, skin, time, skin.character ? radius * 1.7 : radius, 0, 0, { reducedMotion });
    ctx.restore();
  }
  return canvas;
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

  private readonly crateTabs: HTMLElement;
  private readonly crateName: HTMLElement;
  private readonly crateTagline: HTMLElement;
  private readonly crateCount: HTMLElement;
  private readonly crateRoster: HTMLElement;
  private readonly lead: HTMLElement;

  private readonly wheels: HTMLElement;
  private readonly singleWheel: HTMLElement;
  private readonly skip: HTMLButtonElement;
  private readonly spinLabel: HTMLElement;

  private readonly revealCanvas: HTMLCanvasElement;
  private readonly revealTier: HTMLElement;
  private readonly revealName: HTMLElement;
  private readonly revealNote: HTMLElement;

  private readonly tenGrid: HTMLElement;
  private readonly summaryGrid: HTMLElement;
  private readonly summaryRefund: HTMLElement;
  private readonly summarySpent: HTMLElement;

  private readonly oddsCrate: HTMLElement;
  private readonly oddsBody: HTMLElement;
  private readonly oddsRefunds: HTMLElement;

  private state: LootViewState = { balance: 0, owned: new Set<string>(), reduceMotion: false, crate: 'spaceship' };
  private readonly timers = new Set<number>();
  private confirmCallback: (() => void) | null = null;
  private currentResult: LootSuccess | null = null;
  private currentCount: 1 | 10 = 1;
  private currentCrate: CrateId = 'spaceship';

  private skipAction: (() => void) | null = null;
  private wheelEls: HTMLElement[] = [];
  private wheelRevealed = 0;
  private wheelSingle = false;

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

    this.crateTabs = byId('loot-crate-tabs');
    this.crateName = byId('loot-crate-name');
    this.crateTagline = byId('loot-crate-tagline');
    this.crateCount = byId('loot-crate-count');
    this.crateRoster = byId('loot-crate-roster');
    this.lead = byId('loot-lead');

    this.wheels = byId('loot-wheels');
    this.singleWheel = byId('loot-single-wheel');
    this.skip = byId<HTMLButtonElement>('btn-loot-skip');
    this.spinLabel = byId('loot-spin-label');

    this.revealCanvas = byId<HTMLCanvasElement>('loot-reveal-canvas');
    this.revealTier = byId('loot-reveal-tier');
    this.revealName = byId('loot-reveal-name');
    this.revealNote = byId('loot-reveal-note');

    this.tenGrid = byId('loot-ten-grid');
    this.summaryGrid = byId('loot-summary-grid');
    this.summaryRefund = byId('loot-summary-refund');
    this.summarySpent = byId('loot-summary-spent');

    this.oddsCrate = byId('loot-odds-crate');
    this.oddsBody = byId('loot-odds-body');
    this.oddsRefunds = byId('loot-odds-refunds');

    byId('btn-loot-close').addEventListener('click', () => this.handlers.onClose());
    byId('btn-loot-open-one').addEventListener('click', () => this.handlers.onOpen(1, this.state.crate));
    byId('btn-loot-open-ten').addEventListener('click', () => this.handlers.onOpen(10, this.state.crate));
    byId('btn-loot-odds').addEventListener('click', () => this.showOdds());
    byId('btn-loot-collection').addEventListener('click', () => this.handlers.onCollection());
    byId('btn-loot-reveal-collection').addEventListener('click', () => this.handlers.onCollection());
    byId('btn-loot-summary-collection').addEventListener('click', () => this.handlers.onCollection());
    byId('btn-loot-again-one').addEventListener('click', () => this.handlers.onOpen(1, this.state.crate));
    byId('btn-loot-again-ten').addEventListener('click', () => this.handlers.onOpen(10, this.state.crate));
    byId('btn-loot-summary-again').addEventListener('click', () => this.handlers.onOpen(10, this.state.crate));
    byId('btn-loot-reveal-done').addEventListener('click', () => this.handlers.onClose());
    byId('btn-loot-summary-done').addEventListener('click', () => this.handlers.onClose());
    byId('btn-loot-skip').addEventListener('click', () => this.skipAction?.());
    byId('btn-loot-odds-close').addEventListener('click', () => this.showView('open'));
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

    // Crate tabs: one button per themed crate.
    for (const crate of CRATES) {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'loot-crate-tab';
      tab.dataset.lootCrate = crate.id;
      tab.setAttribute('role', 'tab');
      tab.style.setProperty('--crate-accent', crate.color);
      const dot = document.createElement('span');
      dot.className = 'loot-crate-tab__dot';
      const label = document.createElement('span');
      label.className = 'loot-crate-tab__name';
      label.textContent = crate.name;
      const count = document.createElement('span');
      count.className = 'loot-crate-tab__count';
      count.dataset.crateCount = crate.id;
      tab.append(dot, label, count);
      tab.addEventListener('click', () => this.selectCrate(crate.id));
      this.crateTabs.appendChild(tab);
    }
  }

  private selectCrate(crate: CrateId): void {
    if (this.state.crate === crate) return;
    this.state = { ...this.state, crate };
    this.handlers.onCrate(crate);
    this.handlers.onSound('click');
    this.renderCratePicker();
    if (!this.viewOdds.hidden) this.renderOdds();
  }

  private renderCratePicker(): void {
    const crate = getCrate(this.state.crate);
    const skins = crateSkins(crate.id);
    const owned = skins.filter((skin) => this.state.owned.has(skin.id)).length;
    const secret = skins.find((skin) => skin.character?.tier === 'secret');

    for (const tab of Array.from(this.crateTabs.querySelectorAll<HTMLButtonElement>('.loot-crate-tab'))) {
      const id = tab.dataset.lootCrate;
      const active = id === this.state.crate;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
      const count = tab.querySelector<HTMLElement>('.loot-crate-tab__count');
      if (count && id) {
        const list = crateSkins(id as CrateId);
        count.textContent = `${list.filter((skin) => this.state.owned.has(skin.id)).length}/${list.length}`;
      }
    }

    this.crateName.textContent = `${crate.name} CRATE`;
    this.crateName.style.color = crate.color;
    this.crateTagline.textContent = crate.tagline.toUpperCase();
    this.crateCount.textContent = `${owned} / ${skins.length} FOUND · SECRET: ${secret?.name ?? '???'}`;
    this.lead.textContent = `ONE OPEN 50 SPARKS · TEN OPEN 500 SPARKS · ${crate.name} CRATE`;
    this.screen.style.setProperty('--crate-accent', crate.color);

    const fragment = document.createDocumentFragment();
    for (const skin of skins) {
      const tier = skin.character?.tier ?? 'common';
      const card = document.createElement('div');
      card.className = `loot-roster-card loot-roster-card--${tier}`;
      card.dataset.skin = skin.id;
      card.dataset.tier = tier;
      card.style.setProperty('--tier-color', TIER_COLOR[tier]);

      const art = canvasFor(skin, 0.4, 14, true);
      art.className = 'loot-roster-card__art';
      art.setAttribute('aria-hidden', 'true');

      const name = document.createElement('b');
      name.className = 'loot-roster-card__name';
      name.textContent = skin.name;

      const tag = document.createElement('small');
      tag.className = 'loot-roster-card__tier';
      tag.textContent = tierLabel(tier);

      card.append(art, name, tag);
      if (this.state.owned.has(skin.id)) {
        const ownedTag = document.createElement('span');
        ownedTag.className = 'loot-roster-card__owned';
        ownedTag.textContent = 'OWNED';
        card.append(ownedTag);
      }
      fragment.appendChild(card);
    }
    this.crateRoster.replaceChildren(fragment);
  }

  /** Show the opening screen and reset every transient view. */
  open(state: LootViewState): void {
    this.clearTimers();
    this.state = { ...state };
    if (!CRATES.some((crate) => crate.id === this.state.crate)) this.state.crate = 'spaceship';
    this.currentResult = null;
    this.currentCount = 1;
    this.currentCrate = this.state.crate;
    this.confirmCallback = null;
    this.confirm.hidden = true;
    this.status.hidden = true;
    this.wheels.replaceChildren();
    this.singleWheel.replaceChildren();
    this.singleWheel.hidden = true;
    this.wheels.hidden = false;
    this.tenGrid.replaceChildren();
    this.summaryGrid.replaceChildren();
    this.balance.textContent = formatNumber(state.balance);
    this.renderCratePicker();
    this.screen.classList.add('show');
    this.showView('open');
  }

  /** Clear every timer and hide the screen. The game owns the screen state. */
  close(): void {
    this.clearTimers();
    this.confirmCallback = null;
    this.currentResult = null;
    this.confirm.hidden = true;
    this.status.hidden = true;
    this.wheels.replaceChildren();
    this.singleWheel.replaceChildren();
    this.screen.classList.remove('show');
  }

  update(state: LootViewState): void {
    this.state = { ...state };
    if (!CRATES.some((crate) => crate.id === this.state.crate)) this.state.crate = 'spaceship';
    this.balance.textContent = formatNumber(state.balance);
    this.renderCratePicker();
    if (!this.viewOdds.hidden) this.renderOdds();
  }

  setReducedMotion(value: boolean): void {
    this.state = { ...this.state, reduceMotion: value };
    if (value && this.skipAction) this.skipAction();
  }

  /** Ask before an open that would leave fewer than 100 SPARKS. */
  confirmOpen(count: 1 | 10, balanceAfter: number, onConfirm: () => void, crate: CrateId = this.state.crate): void {
    this.currentCount = count;
    this.currentCrate = crate;
    const cost = count === 10 ? LOOT_TEN_COST : LOOT_COST;
    const crateName = getCrate(crate).name;
    this.showView('open');
    this.confirmText.textContent = `OPEN ${count} ${crateName} CRATE${count === 10 ? 'S' : ''} FOR ${formatNumber(cost)} SPARKS?\nBALANCE AFTER: ${formatNumber(balanceAfter)} SPARKS`;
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
      crate: state.crate,
    };
    this.balance.textContent = formatNumber(this.state.balance);
    this.renderCratePicker();

    if (!result.ok) {
      this.currentResult = null;
      this.showInsufficient(this.currentCount === 10 ? LOOT_TEN_COST : LOOT_COST);
      return;
    }

    this.currentResult = result;
    this.currentCount = result.results.length === 10 ? 10 : 1;
    this.currentCrate = state.crate;

    if (state.reduceMotion) {
      if (this.currentCount === 10) this.showSummary();
      else this.showReveal(result.results[0]);
      return;
    }

    if (this.currentCount === 10) this.startWheels(result.results, false);
    else this.startWheels(result.results, true);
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
    this.skip.hidden = name !== 'spin';
    this.confirm.hidden = true;
    this.status.hidden = true;
  }

  /** Public so the collection's odds link can open the odds panel. */
  showOddsPanel(): void {
    this.showOdds();
  }

  private showOdds(): void {
    this.showView('odds');
    this.renderOdds();
  }

  private renderOdds(): void {
    const crate = getCrate(this.state.crate);
    this.oddsCrate.textContent = `${crate.name} CRATE · SAME ODDS IN EVERY CRATE`;
    this.oddsBody.replaceChildren();
    for (const tier of LOOT_TIERS) {
      const weight = LOOT_ODDS[tier];
      const cells = [
        tierLabel(tier),
        formatPercent(weight),
        `1 in ${formatNumber(1_000_000 / weight)}`,
        `DUPLICATE +${formatNumber(DUPLICATE_REFUND[tier])}`,
      ];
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
    this.oddsRefunds.textContent = `DUPLICATE REFUNDS: COMMON +${DUPLICATE_REFUND.common} · RARE +${DUPLICATE_REFUND.rare} · EPIC +${DUPLICATE_REFUND.epic} · LEGENDARY +${DUPLICATE_REFUND.legendary} · SECRET +${formatNumber(DUPLICATE_REFUND.secret)} SPARKS`;
  }

  // ---------------------------------------------------------------------
  // Spin wheels
  // ---------------------------------------------------------------------

  private startWheels(results: LootResult[], single: boolean): void {
    this.clearTimers();
    this.showView('spin');
    this.wheelSingle = single;
    this.wheelEls = [];
    this.wheelRevealed = 0;
    this.wheels.replaceChildren();
    this.singleWheel.replaceChildren();
    this.wheels.hidden = single;
    this.singleWheel.hidden = !single;
    const crateName = getCrate(this.currentCrate).name;
    this.spinLabel.textContent = single ? `OPENING ONE ${crateName} WHEEL…` : `OPENING 10 ${crateName} WHEELS…`;

    const host = single ? this.singleWheel : this.wheels;
    results.forEach((result, index) => {
      const wheel = this.makeWheel(result, index, single);
      host.appendChild(wheel);
      this.wheelEls.push(wheel);
    });

    const spinMs = single ? WHEEL_1_SPIN_MS : WHEEL_10_SPIN_MS;
    this.skipAction = () => this.finishWheelsNow();

    // Sound-polish crate hook: one tick for a single wheel, a soft start chord for 10 wheels.
    playCrateCue(this.cueSink(), { type: single ? 'wheel-tick' : 'ten-open-start' });
    this.spinTicks(spinMs - 180);

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        for (const wheel of this.wheelEls) wheel.classList.add('is-spinning');
      });
    });

    this.later(() => {
      this.skipAction = () => this.finishWheelsNow();
      if (single) {
        this.skipAction = null;
        this.showReveal(results[0]);
        return;
      }
      playCrateCue(this.cueSink(), { type: 'ten-open-land' });
      this.revealNext(results, 0);
    }, spinMs);
  }

  private makeWheel(result: LootResult, index: number, single: boolean): HTMLElement {
    const skin = getSkin(result.skinId);
    const cratePool = crateSkins(skin.crate ?? this.currentCrate);
    const wheel = document.createElement('div');
    wheel.className = `loot-wheel loot-wheel--${result.tier}${single ? ' loot-wheel--single' : ''}`;
    wheel.dataset.index = String(index);
    wheel.dataset.skin = result.skinId;
    wheel.dataset.tier = result.tier;
    wheel.style.setProperty('--tier-color', TIER_COLOR[result.tier]);

    const glow = document.createElement('span');
    glow.className = 'loot-wheel__glow';
    glow.setAttribute('aria-hidden', 'true');

    const frame = document.createElement('span');
    frame.className = 'loot-wheel__frame';
    const reel = document.createElement('span');
    reel.className = 'loot-wheel__reel';

    const startSkin = (index * 37 + 11) % Math.max(1, cratePool.length);
    for (let cell = 0; cell < REEL_CELLS; cell++) {
      const el = document.createElement('span');
      el.className = 'loot-wheel__cell';
      if (cell === WINNER_CELL) {
        const winner = paletteFor(skin);
        el.style.background = `linear-gradient(145deg, ${winner[0]}, ${winner[1]} 58%, ${winner[3] ?? winner[1]})`;
        el.classList.add('is-winner');
      } else {
        const fill = cratePool[(startSkin + cell * 3) % Math.max(1, cratePool.length)] ?? skin;
        const p = paletteFor(fill);
        el.style.background = `linear-gradient(145deg, ${p[0]}, ${p[1]})`;
      }
      reel.appendChild(el);
    }
    frame.appendChild(reel);

    const art = document.createElement('canvas');
    art.className = 'loot-wheel__art';
    art.width = single ? 160 : 112;
    art.height = single ? 160 : 112;
    art.setAttribute('aria-hidden', 'true');

    const meta = document.createElement('div');
    meta.className = 'loot-wheel__meta';
    const name = document.createElement('b');
    name.className = 'loot-wheel__name';
    name.textContent = skin.name;
    const tier = document.createElement('small');
    tier.className = 'loot-wheel__tier';
    tier.textContent = `${tierLabel(result.tier)}${skin.crate ? ` · ${getCrate(skin.crate).name}` : ''}`;
    meta.append(name, tier);

    const pulse = document.createElement('span');
    pulse.className = 'loot-wheel__pulse';
    pulse.setAttribute('aria-hidden', 'true');

    // Fixed particles per wheel: calm rise, never strobing. Secret gets more.
    const particleCount = result.tier === 'secret' ? 12 : result.tier === 'legendary' ? 9 : 7;
    for (let p = 0; p < particleCount; p++) {
      const dot = document.createElement('span');
      dot.className = 'loot-wheel__particle';
      dot.style.setProperty('--px', `${(p - particleCount / 2) * 9 + (((index * 5 + p * 7) % 9) - 4)}px`);
      dot.style.setProperty('--pd', `${0.4 + ((index + p) % 5) * 0.22}s`);
      dot.style.setProperty('--ps', `${3 + ((index + p * 2) % 3)}px`);
      dot.style.background = TIER_COLOR[result.tier];
      glow.appendChild(dot);
    }

    frame.append(art, pulse);
    wheel.append(glow, frame, meta);

    const cellH = single ? 150 : 92;
    const target = -(WINNER_CELL * cellH);
    window.setTimeout(() => {
      reel.style.transition = `transform ${single ? WHEEL_1_SPIN_MS : WHEEL_10_SPIN_MS}ms cubic-bezier(0.12, 0.78, 0.16, 1)`;
      reel.style.transform = `translateY(${target}px)`;
    }, 30 + index * 12);

    return wheel;
  }

  private revealNext(results: LootResult[], index: number): void {
    if (index >= results.length) {
      this.skipAction = null;
      this.spinLabel.textContent = '10 / 10 REVEALED';
      this.later(() => this.showSummary(), AFTER_REVEAL_MS);
      return;
    }
    const wheel = this.wheelEls[index];
    const result = results[index];
    if (wheel) {
      wheel.classList.add('is-revealed');
      wheel.classList.remove('is-spinning');
      this.drawWheelArt(wheel, result);
      if (result.tier === 'secret') wheel.classList.add('is-secret');
    }
    this.wheelRevealed = index + 1;
    this.spinLabel.textContent = `REVEALING ${this.wheelRevealed}/10`;
    this.playResultSound(result);
    this.skipAction = () => this.finishWheelsNow();
    this.later(() => this.revealNext(results, index + 1), REVEAL_STEP_MS);
  }

  private drawWheelArt(wheel: HTMLElement, result: LootResult): void {
    const canvas = wheel.querySelector<HTMLCanvasElement>('.loot-wheel__art');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const size = canvas.width;
    const skin = getSkin(result.skinId);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.translate(size / 2, size / 2);
    drawOrbArt(ctx, skin, 0.4, size * (skin.character ? 0.31 : 0.24), 0, 0, { reducedMotion: true });
    ctx.restore();
  }

  /** Skip / Reduce Motion: show every result at once, then the result view. */
  private finishWheelsNow(): void {
    if (!this.currentResult) return;
    this.clearTimers();
    this.skipAction = null;
    const results = this.currentResult.results;
    if (this.wheelSingle) {
      this.showReveal(results[0]);
      return;
    }
    for (let i = 0; i < this.wheelEls.length; i++) {
      const wheel = this.wheelEls[i];
      wheel.classList.add('is-revealed');
      wheel.classList.remove('is-spinning');
      if (results[i].tier === 'secret') wheel.classList.add('is-secret');
      this.drawWheelArt(wheel, results[i]);
    }
    playCrateCue(this.cueSink(), { type: 'ten-open-land' });
    this.wheelRevealed = results.length;
    this.showSummary();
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
    this.revealTier.textContent = `${tierLabel(result.tier)}${skin.crate ? ` · ${getCrate(skin.crate).name} CRATE` : ''}`;
    this.revealName.textContent = skin.name;
    this.revealNote.textContent = result.duplicate
      ? `DUPLICATE · +${formatNumber(result.refund)} SPARKS`
      : result.tier === 'secret'
        ? 'NEW SECRET SKIN!'
        : 'NEW SKIN';
    this.revealNote.classList.toggle('is-duplicate', result.duplicate);
    this.revealNote.classList.toggle('is-new', !result.duplicate);
    this.drawReveal(result.skinId);
    this.playResultSound(result);
  }

  private drawReveal(skinId: string): void {
    const ctx = this.revealCanvas.getContext('2d');
    if (!ctx) return;
    const box = this.revealCanvas.getBoundingClientRect();
    const size = Math.max(140, Math.min(280, Math.round(box.width || 220)));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const px = Math.round(size * dpr);
    if (this.revealCanvas.width !== px || this.revealCanvas.height !== px) {
      this.revealCanvas.width = px;
      this.revealCanvas.height = px;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.translate(size / 2, size / 2);
    const skin = getSkin(skinId);
    drawOrbArt(ctx, skin, 0.4, size * (skin.character ? 0.28 : 0.24), 0, 0, { reducedMotion: true });
    ctx.restore();
  }

  private makeCard(result: LootResult, className: string): HTMLElement {
    const skin = getSkin(result.skinId);
    const palette = paletteFor(skin);
    const card = document.createElement('div');
    card.className = `${className} loot-card loot-card--${result.tier}`;
    card.dataset.skin = result.skinId;
    card.dataset.tier = result.tier;
    card.style.setProperty('--tier-color', TIER_COLOR[result.tier]);

    const swatch = document.createElement('i');
    swatch.className = 'loot-card__swatch';
    swatch.style.background = `linear-gradient(135deg, ${palette[0]}, ${palette[1]}, ${palette[2]})`;

    const art = document.createElement('canvas');
    art.className = 'loot-card__canvas';
    art.width = 96;
    art.height = 96;
    art.setAttribute('aria-hidden', 'true');
    const ctx = art.getContext('2d');
    if (ctx) {
      ctx.translate(48, 48);
      drawOrbArt(ctx, skin, 0.4, skin.character ? 21 : 10.5, 0, 0, { reducedMotion: true });
    }
    swatch.appendChild(art);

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

  private cueSink(): { play: (name: SoundName) => void } {
    return { play: (name) => this.handlers.onSound(name) };
  }

  /** Soft ticks while the wheels spin; the cue gate keeps the gap at 70 ms or more. */
  private spinTicks(remainingMs: number): void {
    if (remainingMs <= 0) return;
    this.later(() => {
      playCrateCue(this.cueSink(), { type: 'wheel-tick' });
      this.spinTicks(remainingMs - 150);
    }, 150);
  }

  private playResultSound(result: LootResult): void {
    // Wheel landing cue by tier; a secret gets the longer secret swell.
    if (result.tier === 'secret') playCrateCue(this.cueSink(), { type: 'secret-swell' });
    else playCrateCue(this.cueSink(), { type: 'wheel-land', tier: wheelTierFor(result.tier) });
    if (result.tier === 'secret' || result.tier === 'legendary') this.handlers.onSound('record');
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
