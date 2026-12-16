/**
 * CRATE WAVE 2 crate screen controller.
 *
 * Ten themed crates in a card picker (2 columns on phone, 3 columns on iPad).
 * Each card shows a badge, name, one-line description, 10-pip progress with a
 * gold Secret seal and an OPEN button. The selected crate roster stays below.
 * Odds, costs, duplicate refunds and the calm SECRET reveal are unchanged.
 */

import {
  DUPLICATE_REFUND,
  LOOT_COST,
  LOOT_ODDS,
  LOOT_TEN_COST,
  LOOT_TIERS,
  SECRET_REVEAL_TIMING,
  SPIN_FEEL,
  spinStageFrameAt,
  WHEEL_NEAR_MISS,
  planSpinStrip,
  planWheelLanding,
  type LootOpenResult,
  type LootResult,
  type LootTier,
} from '../game/loot';
import { CRATES, getCrate, type CrateDef, type CrateId } from '../game/crates';
import { crateCardStatus, featuredCrateFor, FEATURED_TEXT, SECRET_LEFT_TEXT } from '../game/retention';
import { playCrateCue, wheelTierFor, type SoundName } from '../game/cues';
import { crateSkins, drawOrbArt, getSkin, type SkinDef } from '../game/skins';
import { TapGuard } from '../game/tapGuard';
import { t } from '../game/strings';
import { startWave3Reveal, stopWave3Reveal } from './crateWave3Reveal';

export interface LootUIHandlers {
  onClose: () => void;
  onOpen: (count: 1 | 10, crate: CrateId) => void;
  onCrate: (crate: CrateId) => void;
  onCollection: () => void;
  onSound: (name: SoundName) => void;
  onHaptic?: (ms: number) => void;
}

export interface LootViewState {
  balance: number;
  owned: ReadonlySet<string>;
  reduceMotion: boolean;
  crate: CrateId;
}

type LootSuccess = Extract<LootOpenResult, { ok: true }>;
type ViewName = 'open' | 'spin' | 'reveal' | 'ten' | 'summary' | 'odds';

interface SecretPending {
  result: LootResult;
  count: 1 | 10;
  after: 'reveal' | 'summary';
}

const REVEAL_STEP_MS = 380;
const AFTER_REVEAL_MS = 700;
const NEAR_MISS_HOLD_MS = 180;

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

/** Simple code-drawn badge glyphs (no image files). */
const CRATE_ICONS: Record<CrateId, string> = {
  spaceship: '<path d="M12 3c3 2 4.5 5 4.5 9l2.5 3-3 .4-1.8 2.6h-4.4L8 15.4 5 15l2.5-3C7.5 8 9 5 12 3Z"/><circle cx="12" cy="9" r="1.6"/>',
  animal: '<circle cx="12" cy="12" r="7"/><circle cx="7.5" cy="7" r="2"/><circle cx="16.5" cy="7" r="2"/><circle cx="12" cy="12.5" r="1.2"/>',
  alien: '<ellipse cx="12" cy="10" rx="6.5" ry="5"/><path d="M9 9.5 7.5 14M15 9.5 16.5 14"/><circle cx="10" cy="9" r="1"/><circle cx="14" cy="9" r="1"/>',
  car: '<path d="M4 14 6 9h9l3 3h2v3H4Z"/><circle cx="8" cy="17" r="2"/><circle cx="16" cy="17" r="2"/>',
  christmas: '<path d="M5 9h14v10H5Z"/><path d="M12 9v10M5 13h14"/><path d="M8 9c0-4 8-4 8 0"/>',
  sports: '<circle cx="12" cy="12" r="7"/><path d="M5.5 9c2 2 3 3.2 3 6M18.5 9c-2 2-3 3.2-3 6"/>',
  food: '<path d="M5 10h14a7 7 0 0 1-14 0Z"/><path d="M7 10c1-4 9-4 10 0"/>',
  music: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M17 5v5"/>',
  fantasy: '<path d="m12 3 2.4 5.4 5.6.6-4.2 3.9 1.2 5.6L12 15.8 7 18.5l1.2-5.6L4 9l5.6-.6Z"/>',
  robot: '<circle cx="12" cy="12" r="5.5"/><path d="M12 4v2.5M12 17.5V20M4 12h2.5M17.5 12H20M6.5 6.5 8 8M16 16l1.5 1.5M17.5 6.5 16 8M8 16l-1.5 1.5"/>',
  ocean: '<path d="M5.5 15.5c1.6-4 4.2-6 7-4.6 1.8 1 2 3.4.4 4.4-1.5.9-3.3-.2-3-1.9" stroke="#ffffff"/><circle cx="17.5" cy="7" r="1.6" fill="#ffffff" stroke="none"/><circle cx="8" cy="8" r="1" fill="#ffffff" stroke="none"/>',
  dinosaur: '<path d="M12 4.2c3.4 0 5.8 3.2 5.8 7.2S15.4 19.6 12 19.6 6.2 15.4 6.2 11.4 8.6 4.2 12 4.2Z" stroke="#ffffff"/><circle cx="10" cy="9" r="1.1" fill="#ffffff" stroke="none"/><circle cx="14.2" cy="11.5" r="1.1" fill="#ffffff" stroke="none"/><circle cx="10.6" cy="14.5" r="1.1" fill="#ffffff" stroke="none"/><path d="M15.8 5.2c1.6-1.6 3.4-1.8 4-1.4-.2.9-.8 2.5-2.6 3.2" stroke="#ffffff"/>',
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

function isIPhone(): boolean {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent || '';
  return /iPhone|iPod/i.test(ua);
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
  private readonly needSparks: HTMLElement;

  private readonly crateTabs: HTMLElement;
  private readonly crateName: HTMLElement;
  private readonly crateTagline: HTMLElement;
  private readonly crateCount: HTMLElement;
  private readonly crateRoster: HTMLElement;
  private readonly lead: HTMLElement;
  private readonly openOneBtn: HTMLButtonElement;
  private readonly openTenBtn: HTMLButtonElement;

  private readonly wheels: HTMLElement;
  private readonly singleWheel: HTMLElement;
  private readonly skip: HTMLButtonElement;
  private readonly spinLabel: HTMLElement;
  private readonly nearMissLine: HTMLElement;

  private readonly revealCard: HTMLElement;
  private readonly revealActions: HTMLElement;
  private readonly revealCanvas: HTMLCanvasElement;
  private readonly revealTier: HTMLElement;
  private readonly revealName: HTMLElement;
  private readonly revealNote: HTMLElement;
  private readonly revealNear: HTMLElement;

  private readonly tenGrid: HTMLElement;
  private readonly summaryGrid: HTMLElement;
  private readonly summaryRefund: HTMLElement;
  private readonly summarySpent: HTMLElement;

  private readonly oddsCrate: HTMLElement;
  private readonly oddsBody: HTMLElement;
  private readonly oddsRefunds: HTMLElement;
  private readonly spinOddsBody: HTMLElement;
  private readonly spinOddsRefunds: HTMLElement;

  private readonly crateCards = new Map<
    CrateId,
    {
      card: HTMLElement;
      open: HTMLButtonElement;
      pips: HTMLElement;
      progress: HTMLElement;
      featured: HTMLElement;
      secretLeft: HTMLElement;
    }
  >();

  private state: LootViewState = { balance: 0, owned: new Set<string>(), reduceMotion: false, crate: 'spaceship' };
  private readonly openGuard = new TapGuard();
  private readonly timers = new Set<number>();
  private confirmCallback: (() => void) | null = null;
  private currentResult: LootSuccess | null = null;
  private currentCount: 1 | 10 = 1;
  private currentCrate: CrateId = 'spaceship';

  private skipAction: (() => void) | null = null;
  private settleCleanup: (() => void) | null = null;
  private wheelEls: HTMLElement[] = [];
  private wheelRevealed = 0;
  private wheelSingle = false;
  private secretPending: SecretPending | null = null;
  private stripRuns: Array<{
    wheel: HTMLElement;
    reel: HTMLElement;
    marker: HTMLElement;
    winner: HTMLElement | null;
    plan: ReturnType<typeof planSpinStrip>;
  }> = [];
  private stripRaf = 0;
  private stripStartAt = 0;
  private stripScheduling = false;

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
    this.needSparks = byId('loot-need-sparks');

    this.crateTabs = byId('loot-crate-tabs');
    this.crateName = byId('loot-crate-name');
    this.crateTagline = byId('loot-crate-tagline');
    this.crateCount = byId('loot-crate-count');
    this.crateRoster = byId('loot-crate-roster');
    this.lead = byId('loot-lead');
    this.openOneBtn = byId<HTMLButtonElement>('btn-loot-open-one');
    this.openTenBtn = byId<HTMLButtonElement>('btn-loot-open-ten');

    this.wheels = byId('loot-wheels');
    this.singleWheel = byId('loot-single-wheel');
    this.skip = byId<HTMLButtonElement>('btn-loot-skip');
    this.spinLabel = byId('loot-spin-label');
    this.nearMissLine = byId('loot-near-miss');

    this.revealCard = byId('loot-reveal-card');
    this.revealActions = byId('loot-reveal-actions');
    this.revealCanvas = byId<HTMLCanvasElement>('loot-reveal-canvas');
    this.revealTier = byId('loot-reveal-tier');
    this.revealName = byId('loot-reveal-name');
    this.revealNote = byId('loot-reveal-note');
    this.revealNear = byId('loot-reveal-near');

    this.tenGrid = byId('loot-ten-grid');
    this.summaryGrid = byId('loot-summary-grid');
    this.summaryRefund = byId('loot-summary-refund');
    this.summarySpent = byId('loot-summary-spent');

    this.oddsCrate = byId('loot-odds-crate');
    this.oddsBody = byId('loot-odds-body');
    this.oddsRefunds = byId('loot-odds-refunds');
    this.spinOddsBody = byId('loot-spin-odds-body');
    this.spinOddsRefunds = byId('loot-spin-odds-refunds');

    byId('btn-loot-close').addEventListener('click', () => this.handlers.onClose());
    this.openOneBtn.addEventListener('click', () => this.openSelected(1));
    this.openTenBtn.addEventListener('click', () => this.openSelected(10));
    byId('btn-loot-odds').addEventListener('click', () => this.showOdds());
    byId('btn-loot-collection').addEventListener('click', () => this.handlers.onCollection());
    byId('btn-loot-reveal-collection').addEventListener('click', () => this.handlers.onCollection());
    byId('btn-loot-summary-collection').addEventListener('click', () => this.handlers.onCollection());
    byId('btn-loot-again-one').addEventListener('click', () => this.openSelected(1));
    byId('btn-loot-again-ten').addEventListener('click', () => this.openSelected(10));
    byId('btn-loot-summary-again').addEventListener('click', () => this.openSelected(10));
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
    // Tapping the secret reveal skips to the final state.
    this.viewReveal.addEventListener('click', (event) => {
      if (!this.secretPending) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('button')) return;
      this.finishSecretReveal('skip');
    });

    this.buildCrateCards();
  }

  private openSelected(count: 1 | 10): void {
    if (!this.openGuard.allow()) return;
    if (this.state.balance < (count === 10 ? LOOT_TEN_COST : LOOT_COST)) return;
    // Stage 1 of the spin: the tapped OPEN button fades #35F2FF -> #A9A3C9 in 120 ms.
    // Reduce Motion keeps the button static and opens without the fade.
    if (!this.state.reduceMotion) {
      const btn = count === 10 ? this.openTenBtn : this.openOneBtn;
      btn.classList.remove('is-arming');
      void btn.offsetWidth;
      btn.classList.add('is-arming');
      window.setTimeout(() => btn.classList.remove('is-arming'), SPIN_FEEL.openButton.ms + 10);
    }
    this.handlers.onOpen(count, this.state.crate);
  }

  private buildCrateCards(): void {
    const fragment = document.createDocumentFragment();
    for (const crate of CRATES) {
      const card = document.createElement('article');
      card.className = 'loot-crate-card';
      card.dataset.lootCrate = crate.id;
      card.style.setProperty('--crate-accent', crate.color);
      card.style.setProperty('--crate-border', crate.border);
      card.tabIndex = 0;
      card.setAttribute('role', 'button');
      card.setAttribute('aria-label', `${crate.name} crate`);

      const featured = document.createElement('span');
      featured.className = 'loot-crate-card__featured';
      featured.hidden = true;
      const featuredEn = document.createElement('b');
      featuredEn.textContent = FEATURED_TEXT.en;
      const featuredZh = document.createElement('span');
      featuredZh.lang = 'zh-CN';
      featuredZh.textContent = FEATURED_TEXT.zh;
      featured.append(featuredEn, featuredZh);

      const badge = document.createElement('span');
      badge.className = 'loot-crate-card__badge';
      badge.setAttribute('aria-hidden', 'true');
      badge.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${CRATE_ICONS[crate.id]}</svg>`;

      const name = document.createElement('b');
      name.className = 'loot-crate-card__name';
      name.textContent = crate.name;

      const desc = document.createElement('p');
      desc.className = 'loot-crate-card__desc';
      desc.textContent = crate.desc;

      const pips = document.createElement('span');
      pips.className = 'loot-crate-card__pips';
      pips.setAttribute('aria-label', `0 / 10 found`);
      for (let i = 0; i < 10; i++) {
        const pip = document.createElement('i');
        if (i === 9) pip.className = 'loot-pip loot-pip--seal';
        else pip.className = 'loot-pip';
        pips.appendChild(pip);
      }

      const progress = document.createElement('span');
      progress.className = 'loot-crate-card__progress';
      progress.textContent = '0/10';

      const secretLeft = document.createElement('span');
      secretLeft.className = 'loot-crate-card__secret-left';
      secretLeft.hidden = true;
      const secretLeftEn = document.createElement('b');
      secretLeftEn.textContent = SECRET_LEFT_TEXT.en;
      const secretLeftZh = document.createElement('span');
      secretLeftZh.lang = 'zh-CN';
      secretLeftZh.textContent = SECRET_LEFT_TEXT.zh;
      secretLeft.append(secretLeftEn, secretLeftZh);

      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'btn btn--primary loot-crate-card__open';
      open.dataset.crateOpen = crate.id;
      open.textContent = 'OPEN · 50';
      open.addEventListener('click', (event) => {
        event.stopPropagation();
        this.selectCrate(crate.id);
        if (!this.openGuard.allow()) return;
        if (this.state.balance < LOOT_COST) return;
        this.handlers.onOpen(1, crate.id);
      });

      const row = document.createElement('div');
      row.className = 'loot-crate-card__row';
      row.append(progress, open);

      card.append(featured, badge, name, desc, pips, secretLeft, row);
      card.addEventListener('click', () => {
        this.selectCrate(crate.id);
      });
      card.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          this.selectCrate(crate.id);
        }
      });
      this.crateCards.set(crate.id, { card, open, pips, progress, featured, secretLeft });
      fragment.appendChild(card);
    }
    this.crateTabs.replaceChildren(fragment);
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
    const orderedSkins = [...skins.filter((skin) => skin.character?.tier !== 'secret'), ...skins.filter((skin) => skin.character?.tier === 'secret')];
    const owned = skins.filter((skin) => this.state.owned.has(skin.id)).length;
    const secret = skins.find((skin) => skin.character?.tier === 'secret');
    const canOpenOne = this.state.balance >= LOOT_COST;
    const canOpenTen = this.state.balance >= LOOT_TEN_COST;
    const featuredId = featuredCrateFor().crate.id;

    for (const c of CRATES) {
      const refs = this.crateCards.get(c.id);
      if (!refs) continue;
      const list = crateSkins(c.id);
      const nonSecret = list.filter((skin) => skin.character?.tier !== 'secret');
      const secretSkin = list.find((skin) => skin.character?.tier === 'secret');
      const found = list.filter((skin) => this.state.owned.has(skin.id)).length;
      const status = crateCardStatus(c.id, this.state.owned);
      const active = c.id === this.state.crate;
      const featured = c.id === featuredId;
      refs.card.classList.toggle('is-active', active);
      refs.card.classList.toggle('is-featured', featured);
      refs.card.classList.toggle('is-near-secret', status.nearSecret);
      refs.card.setAttribute('aria-pressed', active ? 'true' : 'false');
      refs.card.setAttribute(
        'aria-label',
        `${crate.name} crate${featured ? ` (${FEATURED_TEXT.en} today)` : ''}, ${status.progress} owned`,
      );
      refs.featured.hidden = !featured;
      refs.secretLeft.hidden = !status.nearSecret;
      refs.open.disabled = !canOpenOne;
      refs.open.setAttribute('aria-disabled', String(!canOpenOne));
      refs.progress.textContent = status.progress;
      const pips = Array.from(refs.pips.querySelectorAll<HTMLElement>('.loot-pip'));
      nonSecret.forEach((skin, index) => {
        const pip = pips[index];
        if (!pip) return;
        pip.classList.toggle('is-on', this.state.owned.has(skin.id));
        pip.dataset.skin = skin.id;
      });
      const seal = pips[9];
      if (seal) {
        const hasSecret = Boolean(secretSkin && this.state.owned.has(secretSkin.id));
        seal.classList.toggle('is-on', hasSecret);
        seal.classList.toggle('is-gold', hasSecret);
        seal.classList.toggle('is-near-secret', status.nearSecret);
        seal.dataset.secret = secretSkin?.id ?? '';
        seal.setAttribute('title', secretSkin ? `Secret: ${secretSkin.name}` : 'Secret');
      }
      refs.pips.setAttribute('aria-label', `${found} / ${list.length} found · Secret ${secretSkin && this.state.owned.has(secretSkin.id) ? 'owned' : 'not owned'}`);
    }

    this.crateName.textContent = `${crate.name} CRATE`;
    this.crateName.style.color = crate.color;
    this.crateTagline.textContent = crate.desc.toUpperCase();
    this.crateCount.textContent = `${owned} / ${skins.length} FOUND · SECRET: ${secret?.name ?? '???'}`;
    this.lead.textContent = `ONE OPEN 50 SPARKS · TEN OPEN 500 SPARKS · ${crate.name} CRATE`;
    this.screen.style.setProperty('--crate-accent', crate.color);

    this.openOneBtn.disabled = !canOpenOne;
    this.openTenBtn.disabled = !canOpenTen;
    this.openOneBtn.setAttribute('aria-disabled', String(!canOpenOne));
    this.openTenBtn.setAttribute('aria-disabled', String(!canOpenTen));
    this.needSparks.textContent = canOpenOne ? '' : 'Need 50 SPARKS';
    this.needSparks.hidden = canOpenOne;

    const fragment = document.createDocumentFragment();
    for (const skin of orderedSkins) {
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
    this.secretPending = null;
    this.viewReveal.classList.remove('is-secret-pending', 'is-secret-complete');
    this.viewReveal.removeAttribute('data-secret-stage');
    this.revealCard.classList.remove('is-secret');
    this.revealActions.hidden = false;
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
    this.nearMissLine.hidden = true;
    this.revealNear.hidden = true;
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
    this.secretPending = null;
    this.confirmCallback = null;
    this.currentResult = null;
    this.confirm.hidden = true;
    this.status.hidden = true;
    this.wheels.replaceChildren();
    this.singleWheel.replaceChildren();
    this.nearMissLine.hidden = true;
    this.revealNear.hidden = true;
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
    this.secretPending = null;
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

    const secretResult = result.results.find((item) => item.tier === 'secret') ?? null;
    if (state.reduceMotion) {
      // A real Secret win shows as today. Non-secret spins get a short, simple glide
      // that settles next to the Secret tile before the result appears.
      if (secretResult) {
        if (this.currentCount === 10) this.showSecretReveal(secretResult, 10, 'summary');
        else this.showSecretReveal(secretResult, 1, 'reveal');
        return;
      }
      this.startWheels(result.results, this.currentCount === 1, true);
      return;
    }

    this.startWheels(result.results, this.currentCount === 1, false);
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
    if (name !== 'spin') this.nearMissLine.hidden = true;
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
    // SPEC A: the real odds panel stays visible on screen during every spin.
    this.spinOddsBody.replaceChildren(...Array.from(this.oddsBody.children).map((child) => child.cloneNode(true)));
    this.spinOddsRefunds.textContent = this.oddsRefunds.textContent;
  }

  // ---------------------------------------------------------------------
  // Spin wheels
  // ---------------------------------------------------------------------

  private startWheels(results: LootResult[], single: boolean, reduced: boolean): void {
    this.clearTimers();
    this.renderOdds();
    // Stage 1 (0-120 ms): the tapped OPEN button fades on the open view while the
    // strip stays still. The spin view appears as Launch starts at 120 ms.
    const deferSpinView = single && !reduced;
    if (!deferSpinView) this.showView('spin');
    this.nearMissLine.hidden = true;
    this.wheelSingle = single;
    this.wheelEls = [];
    this.wheelRevealed = 0;
    this.stripRuns = [];
    if (this.stripRaf) {
      cancelAnimationFrame(this.stripRaf);
      this.stripRaf = 0;
    }
    this.wheels.replaceChildren();
    this.singleWheel.replaceChildren();
    this.wheels.hidden = single;
    this.singleWheel.hidden = !single;
    const crateName = getCrate(this.currentCrate).name;
    this.spinLabel.textContent = single ? `OPENING ONE ${crateName} WHEEL…` : `OPENING 10 ${crateName} WHEELS…`;

    const host = single ? this.singleWheel : this.wheels;
    results.forEach((result, index) => {
      const wheel = this.makeWheel(result, index, single, reduced);
      host.appendChild(wheel);
      this.wheelEls.push(wheel);
    });

    const spinMs = reduced
      ? single
        ? SPIN_FEEL.reduceMs
        : WHEEL_NEAR_MISS.reduceMs
      : single
        ? SPIN_FEEL.durationMs
        : WHEEL_NEAR_MISS.tenMs;
    this.skipAction = () => this.finishWheelsNow();

    playCrateCue(this.cueSink(), { type: single ? 'wheel-tick' : 'ten-open-start' });
    if (!reduced) this.spinTicks(spinMs - 180);
    if (single && !reduced) this.startStripAnimation();
    if (deferSpinView) this.later(() => this.showView('spin'), SPIN_FEEL.stages.open.endMs);

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        for (const wheel of this.wheelEls) wheel.classList.add('is-spinning');
      });
    });

    if (reduced) {
      // Reduce Motion keeps the 300 ms per-wheel glide. Wait for every reel's
      // transitionend so the reveal and summary never run ahead of the landing.
      this.waitForGlidesToSettle(results, single);
      return;
    }

    this.later(() => {
      this.skipAction = () => this.finishWheelsNow();
      if (single) {
        this.skipAction = null;
        if (results[0].tier === 'secret') {
          this.showSecretReveal(results[0], 1, 'reveal');
          return;
        }
        // Hold the landed near-miss for a calm beat so the Secret tile next to the
        // result is readable before the result card appears.
        this.settleSingleWheel(results[0]);
        this.showNearMissLine();
        this.later(() => this.showReveal(results[0]), NEAR_MISS_HOLD_MS);
        return;
      }
      this.later(() => {
        playCrateCue(this.cueSink(), { type: 'ten-open-land' });
        this.revealNext(results, 0);
      }, NEAR_MISS_HOLD_MS);
    }, spinMs);
  }

  private showNearMissLine(): void {
    this.nearMissLine.hidden = false;
  }

  private makeWheel(result: LootResult, index: number, single: boolean, reduced: boolean): HTMLElement {
    if (single) return this.makeStripWheel(result, index, reduced);
    const skin = getSkin(result.skinId);
    const crateId = skin.crate ?? this.currentCrate;
    const cratePool = crateSkins(crateId);
    const secretSkin = cratePool.find((entry) => entry.character?.tier === 'secret') ?? null;
    const frameHeight = single ? WHEEL_NEAR_MISS.singleFrameHeight : WHEEL_NEAR_MISS.tenFrameHeight;
    const plan = planWheelLanding(result.tier, frameHeight, { single, reducedMotion: reduced });
    const wheel = document.createElement('div');
    wheel.className = `loot-wheel loot-wheel--${result.tier}${single ? ' loot-wheel--single' : ''}${plan.nearMiss ? ' loot-wheel--near-miss' : ''}${reduced ? ' is-gliding' : ''}`;
    wheel.dataset.index = String(index);
    wheel.dataset.skin = result.skinId;
    wheel.dataset.tier = result.tier;
    wheel.dataset.nearMiss = plan.nearMiss ? 'true' : 'false';
    wheel.dataset.winnerCell = String(plan.winnerCell);
    wheel.dataset.secretCell = plan.secretCell === null ? '' : String(plan.secretCell);
    wheel.style.setProperty('--tier-color', TIER_COLOR[result.tier]);
    wheel.style.setProperty('--near-peek', `${plan.peekPx}px`);
    wheel.style.setProperty('--near-ms', `${plan.durationMs}ms`);

    const glow = document.createElement('span');
    glow.className = 'loot-wheel__glow';
    glow.setAttribute('aria-hidden', 'true');

    const frame = document.createElement('span');
    frame.className = 'loot-wheel__frame';
    const reel = document.createElement('span');
    reel.className = 'loot-wheel__reel';
    reel.style.setProperty('--cell-h', `${plan.cellHeight}px`);

    const pool = cratePool.filter((entry) => entry.character?.tier !== 'secret');
    const fillPool = pool.length > 0 ? pool : cratePool;
    const startSkin = (index * 37 + 11) % Math.max(1, fillPool.length);
    for (let cell = 0; cell < plan.cells; cell++) {
      const el = document.createElement('span');
      el.className = 'loot-wheel__cell';
      el.dataset.cell = String(cell);
      if (cell === plan.winnerCell) {
        const winner = paletteFor(skin);
        el.style.background = `linear-gradient(145deg, ${winner[0]}, ${winner[1]} 58%, ${winner[3] ?? winner[1]})`;
        el.classList.add('is-winner');
        el.dataset.winner = 'true';
        if (result.tier === 'secret') el.classList.add('is-secret-winner');
      } else if (plan.secretCell !== null && cell === plan.secretCell) {
        const secretPalette = secretSkin ? paletteFor(secretSkin) : ['#ff5cf4', '#ffd166', '#ff8af5'];
        el.classList.add('is-secret-tile');
        el.dataset.secretTile = 'true';
        el.style.background = `linear-gradient(145deg, ${secretPalette[0]}, ${secretPalette[1]} 58%, ${secretPalette[3] ?? secretPalette[1]})`;
        const tag = document.createElement('span');
        tag.className = 'loot-wheel__secret-tag';
        tag.textContent = 'SECRET';
        el.appendChild(tag);
      } else {
        const fill = fillPool[(startSkin + cell * 3) % Math.max(1, fillPool.length)] ?? skin;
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
    if (plan.nearMiss) {
      const near = document.createElement('span');
      near.className = 'loot-wheel__near';
      near.textContent = single ? `${t('loot.nearMiss', 'en')} · ${t('loot.nearMiss', 'zh')}` : t('loot.nearMiss', 'en');
      meta.appendChild(near);
    }

    const pulse = document.createElement('span');
    pulse.className = 'loot-wheel__pulse';
    pulse.setAttribute('aria-hidden', 'true');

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

    const durationMs = plan.durationMs;
    const ease = reduced ? 'cubic-bezier(0.22, 0.61, 0.36, 1)' : 'cubic-bezier(0.12, 0.78, 0.16, 1)';
    this.later(() => {
      reel.style.transition = `transform ${durationMs}ms ${ease}`;
      reel.style.transform = `translateY(${plan.offsetPx}px)`;
    }, 30 + index * 12);

    return wheel;
  }

  /**
   * SPEC A horizontal strip for a single open. The result tier is already fixed;
   * every tier gets the same 12-item cycle, fixed Secret cell and timeline.
   */
  private makeStripWheel(result: LootResult, index: number, reduced: boolean): HTMLElement {
    const skin = getSkin(result.skinId);
    const crateId = skin.crate ?? this.currentCrate;
    const cratePool = crateSkins(crateId);
    const secretSkin = cratePool.find((entry) => entry.character?.tier === 'secret') ?? null;
    // Match the lane that CSS will render (319 px phone, 560 px iPad).
    const hostWidth = this.singleWheel.getBoundingClientRect().width;
    const phoneLane = Math.max(0, Math.min(SPIN_FEEL.lanePhone, window.innerWidth - 24));
    const laneWidth = hostWidth >= 480 ? SPIN_FEEL.lanePad : phoneLane > 0 ? phoneLane : SPIN_FEEL.lanePhone;
    const plan = planSpinStrip(result.tier, laneWidth, { reducedMotion: reduced });
    const wheel = document.createElement('div');
    wheel.className = `loot-wheel loot-wheel--${result.tier} loot-wheel--single loot-wheel--strip${plan.isSecretWin ? '' : ' loot-wheel--near-miss'}${reduced ? ' is-gliding' : ''}`;
    wheel.dataset.index = String(index);
    wheel.dataset.skin = result.skinId;
    wheel.dataset.tier = result.tier;
    wheel.dataset.nearMiss = plan.isSecretWin ? 'false' : 'true';
    wheel.dataset.winnerCell = String(plan.winnerCell);
    wheel.dataset.secretCell = String(plan.secretCell);
    wheel.dataset.secretDistancePx = String(plan.secretDistancePx);
    wheel.dataset.secretEdgeGapPx = String(plan.secretEdgeGapPx);
    wheel.dataset.durationMs = String(plan.durationMs);
    wheel.dataset.pitch = String(plan.pitch);
    wheel.dataset.cardWidth = String(plan.cardWidth);
    wheel.style.setProperty('--tier-color', TIER_COLOR[result.tier]);
    wheel.style.setProperty('--lane-w', `${plan.laneWidth}px`);
    wheel.style.setProperty('--card-w', `${plan.cardWidth}px`);
    wheel.style.setProperty('--pitch', `${plan.pitch}px`);
    wheel.style.setProperty('--near-ms', `${plan.durationMs}ms`);
    wheel.style.setProperty('--marker-color', reduced ? SPIN_FEEL.marker.color : SPIN_FEEL.marker.slowFrom);

    const glow = document.createElement('span');
    glow.className = 'loot-wheel__glow';
    glow.setAttribute('aria-hidden', 'true');

    const frame = document.createElement('span');
    frame.className = 'loot-wheel__frame loot-wheel__lane';
    const reel = document.createElement('span');
    reel.className = 'loot-wheel__reel loot-wheel__reel--h';
    reel.style.transform = `translate3d(${(reduced ? plan.finalOffsetPx + plan.pitch : plan.startOffsetPx).toFixed(2)}px, 0, 0)`;

    const pool = cratePool.filter((entry) => entry.character?.tier !== 'secret');
    const fillPool = pool.length > 0 ? pool : cratePool;
    const startSkin = (index * 37 + 11) % Math.max(1, fillPool.length);
    for (let cell = 0; cell < plan.cells; cell++) {
      const el = document.createElement('span');
      el.className = 'loot-wheel__cell';
      el.dataset.cell = String(cell);
      const fixedSecretSlot = cell % plan.cycle === plan.secretSlot;
      if (cell === plan.winnerCell) {
        const winner = paletteFor(skin);
        el.style.background = `linear-gradient(145deg, ${winner[0]}, ${winner[1]} 58%, ${winner[3] ?? winner[1]})`;
        el.classList.add('is-winner');
        el.dataset.winner = 'true';
        if (result.tier === 'secret') {
          el.classList.add('is-secret-winner', 'is-secret-tile');
          el.dataset.secretTile = 'true';
        }
      } else if (fixedSecretSlot) {
        const secretPalette = secretSkin ? paletteFor(secretSkin) : ['#ff5cf4', '#ffd166', '#ff8af5'];
        el.classList.add('is-secret-tile');
        el.dataset.secretTile = 'true';
        el.style.background = `linear-gradient(145deg, ${secretPalette[0]}, ${secretPalette[1]} 58%, ${secretPalette[3] ?? secretPalette[1]})`;
        const tag = document.createElement('span');
        tag.className = 'loot-wheel__secret-tag';
        tag.textContent = 'SECRET';
        el.appendChild(tag);
      } else {
        const fill = fillPool[(startSkin + cell * 3) % Math.max(1, fillPool.length)] ?? skin;
        const p = paletteFor(fill);
        el.style.background = `linear-gradient(145deg, ${p[0]}, ${p[1]})`;
      }
      reel.appendChild(el);
    }
    frame.appendChild(reel);

    const marker = document.createElement('span');
    marker.className = 'loot-wheel__marker';
    marker.setAttribute('aria-hidden', 'true');
    marker.style.backgroundColor = reduced ? SPIN_FEEL.marker.color : SPIN_FEEL.marker.slowFrom;
    frame.appendChild(marker);

    const art = document.createElement('canvas');
    art.className = 'loot-wheel__art';
    art.width = 160;
    art.height = 160;
    art.setAttribute('aria-hidden', 'true');

    const pulse = document.createElement('span');
    pulse.className = 'loot-wheel__pulse';
    pulse.setAttribute('aria-hidden', 'true');

    frame.append(art, pulse);
    // No particles on the strip: only one soft glow (alpha <= 25%), zero additive particles.
    wheel.append(glow, frame);

    const meta = document.createElement('div');
    meta.className = 'loot-wheel__meta';
    const name = document.createElement('b');
    name.className = 'loot-wheel__name';
    name.textContent = skin.name;
    const tier = document.createElement('small');
    tier.className = 'loot-wheel__tier';
    tier.textContent = `${tierLabel(result.tier)}${skin.crate ? ` · ${getCrate(skin.crate).name}` : ''}`;
    meta.append(name, tier);
    if (!plan.isSecretWin) {
      const near = document.createElement('span');
      near.className = 'loot-wheel__near';
      near.textContent = `${t('loot.nearMiss', 'en')} · ${t('loot.nearMiss', 'zh')}`;
      meta.appendChild(near);
    }
    wheel.appendChild(meta);

    const winnerCell = reel.querySelector<HTMLElement>('.loot-wheel__cell.is-winner');
    if (winnerCell) winnerCell.style.transformOrigin = 'center center';

    if (reduced) {
      wheel.dataset.reduceMotion = 'true';
      wheel.dataset.stage = 'glide';
      this.later(() => {
        reel.style.transition = `transform ${plan.reduceMs}ms cubic-bezier(0.22, 0.61, 0.36, 1)`;
        reel.style.transform = `translate3d(${plan.finalOffsetPx.toFixed(2)}px, 0, 0)`;
      }, 30 + index * 12);
    } else {
      this.stripRuns.push({ wheel, reel, marker, winner: winnerCell, plan });
    }
    return wheel;
  }

  private startStripAnimation(): void {
    if (this.stripRuns.length === 0) return;
    this.stripStartAt = performance.now();
    this.stripScheduling = false;
    const durationMs = SPIN_FEEL.durationMs;
    const markerFrom = [244, 241, 255] as const;
    const markerTo = [255, 211, 107] as const;
    const tick = (now: number) => {
      if (this.stripRuns.length === 0 || this.stripScheduling) return;
      const frame = spinStageFrameAt(now - this.stripStartAt);
      const rgb = markerFrom.map((v, i) => Math.round(v + (markerTo[i] - v) * frame.markerMix));
      const markerColor = `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
      for (const run of this.stripRuns) {
        run.reel.style.transform = `translate3d(${(run.plan.startOffsetPx - frame.distancePx).toFixed(2)}px, 0, 0)`;
        run.marker.style.backgroundColor = markerColor;
        run.wheel.classList.toggle('is-launching', frame.trail);
        run.wheel.dataset.stage = frame.stage;
        if (run.winner) run.winner.style.transform = `scale(${frame.winnerScale.toFixed(4)})`;
      }
      if (now - this.stripStartAt < durationMs) {
        // Guard against test polyfills that invoke the callback synchronously.
        this.stripScheduling = true;
        this.stripRaf = requestAnimationFrame(tick);
        this.stripScheduling = false;
      } else {
        this.stripRaf = 0;
        this.finishStripMotion();
      }
    };
    this.stripScheduling = true;
    this.stripRaf = requestAnimationFrame(tick);
    this.stripScheduling = false;
  }

  private finishStripMotion(): void {
    this.stripScheduling = false;
    if (this.stripRaf) {
      cancelAnimationFrame(this.stripRaf);
      this.stripRaf = 0;
    }
    for (const run of this.stripRuns) {
      run.reel.style.transform = `translate3d(${run.plan.finalOffsetPx.toFixed(2)}px, 0, 0)`;
      run.marker.style.backgroundColor = SPIN_FEEL.marker.color;
      run.wheel.classList.remove('is-launching');
      run.wheel.dataset.stage = 'done';
      if (run.winner) run.winner.style.transform = 'scale(1)';
    }
    this.stripRuns = [];
  }

  private revealNext(results: LootResult[], index: number): void {
    if (index >= results.length) {
      this.skipAction = null;
      this.spinLabel.textContent = '10 / 10 REVEALED';
      const secret = results.find((item) => item.tier === 'secret');
      this.later(() => {
        if (secret) this.showSecretReveal(secret, 10, 'summary');
        else this.showSummary();
      }, AFTER_REVEAL_MS);
      return;
    }
    const wheel = this.wheelEls[index];
    const result = results[index];
    if (wheel) {
      this.revealWheel(wheel, result);
      if (result.tier !== 'secret') this.showNearMissLine();
    }
    this.wheelRevealed = index + 1;
    this.spinLabel.textContent = `REVEALING ${this.wheelRevealed}/10`;
    this.playResultSound(result);
    this.skipAction = () => this.finishWheelsNow();
    this.later(() => this.revealNext(results, index + 1), REVEAL_STEP_MS);
  }

  private revealWheel(wheel: HTMLElement, result: LootResult): void {
    wheel.classList.add('is-revealed');
    wheel.classList.remove('is-spinning');
    this.drawWheelArt(wheel, result);
    if (result.tier === 'secret') wheel.classList.add('is-secret');
  }

  /** OPEN 1 ends in the same revealed wheel state as one wheel in OPEN 10. */
  private settleSingleWheel(result: LootResult): void {
    this.finishStripMotion();
    const wheel = this.wheelEls[0];
    if (wheel) this.revealWheel(wheel, result);
    this.wheelRevealed = 1;
    this.spinLabel.textContent = '1 / 1 REVEALED';
  }

  /** Wait for the last reduced-motion reel transition instead of a fixed timer. */
  private waitForGlidesToSettle(results: LootResult[], single: boolean): void {
    const reels = this.wheelEls.map((wheel) => wheel.querySelector<HTMLElement>('.loot-wheel__reel'));
    const pending = new Set<HTMLElement>(reels.filter((reel): reel is HTMLElement => reel !== null));
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      this.cleanupGlideListeners();
      this.onGlidesSettled(results, single);
    };
    if (pending.size === 0) {
      finish();
      return;
    }
    const removers: Array<() => void> = [];
    for (const reel of pending) {
      const onEnd = (event: Event) => {
        if (event.target !== reel) return;
        const transition = event as TransitionEvent;
        if (transition.propertyName && transition.propertyName !== 'transform') return;
        // Chromium can emit a zero-time transitionend at the start of a changed
        // transition; only the completed glide counts as settled.
        if (typeof transition.elapsedTime === 'number' && transition.elapsedTime <= 0) return;
        pending.delete(reel);
        if (pending.size === 0) finish();
      };
      reel.addEventListener('transitionend', onEnd);
      removers.push(() => reel.removeEventListener('transitionend', onEnd));
    }
    this.settleCleanup = () => {
      for (const remove of removers) remove();
    };
  }

  private cleanupGlideListeners(): void {
    if (!this.settleCleanup) return;
    const cleanup = this.settleCleanup;
    this.settleCleanup = null;
    cleanup();
  }

  private onGlidesSettled(results: LootResult[], single: boolean): void {
    this.skipAction = null;
    if (single) {
      const result = results[0];
      if (result.tier === 'secret') {
        this.showSecretReveal(result, 1, 'reveal');
        return;
      }
      this.settleSingleWheel(result);
      this.showNearMissLine();
      this.later(() => this.showReveal(result), NEAR_MISS_HOLD_MS);
      return;
    }
    for (let i = 0; i < this.wheelEls.length; i++) this.revealWheel(this.wheelEls[i], results[i]);
    this.wheelRevealed = results.length;
    this.spinLabel.textContent = '10 / 10 REVEALED';
    this.showNearMissLine();
    this.later(() => {
      const secret = results.find((item) => item.tier === 'secret');
      if (secret) this.showSecretReveal(secret, 10, 'summary');
      else this.showSummary();
    }, NEAR_MISS_HOLD_MS);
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
    this.finishStripMotion();
    this.clearTimers();
    this.skipAction = null;
    const results = this.currentResult.results;
    if (this.wheelSingle) {
      if (results[0].tier === 'secret') this.showSecretReveal(results[0], 1, 'reveal');
      else {
        this.settleSingleWheel(results[0]);
        this.showReveal(results[0]);
      }
      return;
    }
    for (let i = 0; i < this.wheelEls.length; i++) this.revealWheel(this.wheelEls[i], results[i]);
    playCrateCue(this.cueSink(), { type: 'ten-open-land' });
    this.wheelRevealed = results.length;
    const secret = results.find((item) => item.tier === 'secret');
    if (secret) this.showSecretReveal(secret, 10, 'summary');
    else this.showSummary();
  }

  private showSummary(): void {
    const result = this.currentResult;
    if (!result) return;
    this.clearTimers();
    this.secretPending = null;
    this.nearMissLine.hidden = true;
    this.revealNear.hidden = true;
    this.revealCard.classList.remove('is-secret');
    this.viewReveal.classList.remove('is-secret-pending', 'is-secret-complete');
    this.viewReveal.removeAttribute('data-secret-stage');
    this.revealActions.hidden = false;
    this.showView('summary');
    this.summaryGrid.replaceChildren(...result.results.map((item) => this.makeCard(item, 'loot-summary-card')));
    this.summaryRefund.textContent = `DUPLICATE REFUND: +${formatNumber(result.refund)} SPARKS`;
    this.summarySpent.textContent = `SPENT: ${formatNumber(result.spent)} SPARKS`;
    this.handlers.onSound(result.refund > 0 ? 'bonus' : 'click');
  }

  // ---------------------------------------------------------------------
  // Reveal card and calm SECRET sequence
  // ---------------------------------------------------------------------

  private setRevealCard(result: LootResult): void {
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
    this.revealNear.hidden = result.tier === 'secret';
    this.drawReveal(result.skinId);
  }

  private showReveal(result: LootResult): void {
    this.clearTimers();
    this.secretPending = null;
    this.revealCard.classList.remove('is-secret');
    this.viewReveal.classList.remove('is-secret-pending', 'is-secret-complete');
    this.viewReveal.removeAttribute('data-secret-stage');
    this.revealActions.hidden = false;
    this.showView('reveal');
    this.setRevealCard(result);
    this.playResultSound(result);
  }

  /**
   * SECRET reveal: calm staged build with the live secret cues.
   * Single 5,100 ms, OPEN 10 with a secret 5,400 ms. Tap skips.
   * Reduce Motion is fade-only: 1,350 ms single / 1,550 ms OPEN 10.
   */
  private showSecretReveal(result: LootResult, count: 1 | 10, after: 'reveal' | 'summary'): void {
    this.clearTimers();
    this.secretPending = { result, count, after };
    this.showView('reveal');
    this.revealCard.classList.add('is-secret');
    this.viewReveal.classList.add('is-secret-pending');
    this.viewReveal.classList.remove('is-secret-complete');
    this.revealActions.hidden = true;
    this.setRevealCard(result);

    const reduced = this.state.reduceMotion;
    const total = reduced
      ? count === 10
        ? SECRET_REVEAL_TIMING.reduceTenMs
        : SECRET_REVEAL_TIMING.reduceSingleMs
      : count === 10
        ? SECRET_REVEAL_TIMING.tenMs
        : SECRET_REVEAL_TIMING.singleMs;
    const stage = (name: string): void => {
      this.viewReveal.dataset.secretStage = name;
    };
    const cue = (type: 'secret_tell' | 'secret_hush' | 'secret_land' | 'secret_reveal' | 'secret_badge' | 'secret_idle_loop' | 'secret_close' | 'secret_skip' | 'secret_tile_sparkle'): void => {
      playCrateCue(this.cueSink(), { type });
    };

    if (reduced) {
      stage('reveal');
      cue('secret_tell');
      this.later(() => cue('secret_reveal'), Math.round(total * 0.18));
      this.doubleHaptic(total * 0.2);
      this.later(() => cue('secret_badge'), Math.round(total * 0.62));
      this.later(() => {
        if (this.secretPending) this.finishSecretReveal('complete');
      }, total);
      return;
    }

    stage('tell');
    cue('secret_tell');
    this.later(() => {
      if (!this.secretPending) return;
      stage('hush');
      cue('secret_hush');
    }, Math.round(total * 0.16));
    this.later(() => {
      if (!this.secretPending) return;
      stage('land');
      cue('secret_land');
      this.doubleHaptic(total * 0.34);
    }, Math.round(total * 0.34));
    this.later(() => {
      if (!this.secretPending) return;
      stage('reveal');
      cue('secret_reveal');
    }, Math.round(total * 0.56));
    this.later(() => {
      if (!this.secretPending) return;
      stage('badge');
      cue('secret_badge');
      cue('secret_tile_sparkle');
    }, Math.round(total * 0.76));
    this.later(() => {
      if (!this.secretPending) return;
      stage('idle');
      cue('secret_idle_loop');
    }, Math.round(total * 0.88));
    this.later(() => {
      if (this.secretPending) this.finishSecretReveal('complete');
    }, total);
  }

  private doubleHaptic(delayMs: number): void {
    if (!isIPhone() || !this.handlers.onHaptic) return;
    const fire = (): void => this.handlers.onHaptic?.(10);
    this.later(fire, Math.max(0, Math.round(delayMs)));
    this.later(() => this.handlers.onHaptic?.(8), Math.max(0, Math.round(delayMs + 150)));
  }

  private finishSecretReveal(reason: 'complete' | 'skip'): void {
    const pending = this.secretPending;
    if (!pending) return;
    this.secretPending = null;
    for (const id of this.timers) window.clearTimeout(id);
    this.timers.clear();
    const cue = (name: 'secret_close' | 'secret_skip'): void => {
      playCrateCue(this.cueSink(), { type: name });
    };
    this.viewReveal.dataset.secretStage = 'complete';
    this.viewReveal.classList.remove('is-secret-pending');
    this.viewReveal.classList.add('is-secret-complete');
    this.revealActions.hidden = false;
    this.revealName.style.transition = '';
    this.revealName.style.opacity = '';
    stopWave3Reveal();
    if (reason === 'skip') cue('secret_skip');
    else cue('secret_close');
    if (pending.after === 'summary') {
      this.showSummary();
    } else {
      this.playResultSound(pending.result);
    }
  }

  private drawReveal(skinId: string): void {
    if (this.secretPending && startWave3Reveal(this.revealCanvas, skinId, this.revealName, this.state.reduceMotion)) {
      return;
    }
    stopWave3Reveal();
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
    if (result.tier === 'secret') playCrateCue(this.cueSink(), { type: 'secret-swell' });
    else playCrateCue(this.cueSink(), { type: 'wheel-land', tier: wheelTierFor(result.tier) });
    if (result.tier === 'secret' || result.tier === 'legendary') this.handlers.onSound('record');
    else if (result.duplicate) this.handlers.onSound('bonus');
    else this.handlers.onSound('unlock');
  }

  /** Debug snapshot of the picker and secret timing for automated checks. */
  debugInfo(): Record<string, unknown> {
    return {
      crate: this.state.crate,
      crates: CRATES.map((crate: CrateDef) => ({
        id: crate.id,
        name: crate.name,
        owned: crateSkins(crate.id).filter((skin) => this.state.owned.has(skin.id)).length,
        total: crateSkins(crate.id).length,
      })),
      needSparks: this.state.balance < LOOT_COST,
      secretTiming: { ...SECRET_REVEAL_TIMING },
      secretPending: Boolean(this.secretPending),
      nearMiss: {
        ...WHEEL_NEAR_MISS,
        lineShown: !this.nearMissLine.hidden,
        wheels: this.wheelEls.map((wheel, index) => ({
          index,
          tier: wheel.dataset.tier ?? '',
          nearMiss: wheel.dataset.nearMiss === 'true',
          winnerCell: Number(wheel.dataset.winnerCell ?? '-1'),
          secretCell: wheel.dataset.secretCell ? Number(wheel.dataset.secretCell) : null,
          revealed: wheel.classList.contains('is-revealed'),
        })),
      },
    };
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
    if (this.stripRaf) {
      cancelAnimationFrame(this.stripRaf);
      this.stripRaf = 0;
    }
    this.stripRuns = [];
    this.cleanupGlideListeners();
    this.skipAction = null;
    stopWave3Reveal();
  }
}
