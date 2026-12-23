/**
 * CRATE WAVE 2 crate screen controller.
 *
 * Ten themed crates in a card picker (2 columns on phone, 3 columns on iPad).
 * Each card shows a badge, name, one-line description, 10-pip progress with a
 * gold Secret seal and an OPEN button. The selected crate roster stays below.
 * Odds, costs, duplicate refunds and the calm SECRET reveal are unchanged.
 */

import {
  BUNDLE_REVEAL_GAP_MS,
  CRATE_BUNDLES,
  DUPLICATE_REFUND,
  LOOT_COST,
  LOOT_TEN_COST,
  LOOT_TIERS,
  SECRET_REVEAL_TIMING,
  SPIN_FEEL,
  crateLootOdds,
  spinStageFrameAt,
  WHEEL_NEAR_MISS,
  planSpinStrip,
  planWheelLanding,
  summarizeLootBundle,
  type CrateBundleCount,
  type LootOpenResult,
  type LootResult,
  type LootTier,
} from '../game/loot';
import { CRATE_TIER_COLORS, CRATES, getCrate, type CrateDef, type CrateId } from '../game/crates';
import { playCrateCue, type SoundName } from '../game/cues';
import { CRATE_SECRET_IDS } from '../game/crates';
import { CRATE_LOOT_CATALOGUES, crateSkins, drawOrbArt, getSkin, isSkinId, type SkinDef } from '../game/skins';
import { TapGuard } from '../game/tapGuard';
import { openCratesLabel, t } from '../game/strings';
import { TIER_LABEL_KEYS, tierBucketLabel } from '../game/tierLabels';
import { announce, focusElement, getLastOpener } from './a11y';
import { getLang } from '../i18n';
import { startWave3Reveal, stopWave3Reveal } from './crateWave3Reveal';

export interface LootUIHandlers {
  onClose: () => void;
  onOpen: (count: 1 | 10, crate: CrateId) => void;
  onOpenBundle?: (count: CrateBundleCount, crate: CrateId) => void;
  onCrate: (crate: CrateId) => void;
  onCollection: () => void;
  onSound: (name: SoundName) => void;
  onHaptic?: (ms: number) => void;
}

export interface LootViewState {
  balance: number;
  owned: ReadonlySet<string>;
  reduceMotion: boolean;
  /** Calm Play master: crate opening is a 100 ms fade to the result, no spin burst. */
  calm?: boolean;
  /** Softer effects: reveal uses a 100 ms fade. */
  softerFx?: boolean;
  crate: CrateId;
  newSeen?: Readonly<Record<string, boolean>>;
}

type DisplayTier = LootTier | 'uncommon';

type LootSuccess = Extract<LootOpenResult, { ok: true }>;
type ViewName = 'open' | 'spin' | 'reveal' | 'ten' | 'summary' | 'odds' | 'bundle-reveal' | 'bundle-summary';

interface SecretPending {
  result: LootResult;
  count: 1 | 10;
  after: 'reveal' | 'summary';
}

const REVEAL_STEP_MS = 380;
const AFTER_REVEAL_MS = 700;
const NEAR_MISS_HOLD_MS = 180;

const TIER_COLOR: Record<DisplayTier, string> = CRATE_TIER_COLORS;

const TIER_LABEL = Object.fromEntries(
  TIER_LABEL_KEYS.map((tier) => [tier, tierBucketLabel(tier, 'en').toUpperCase()]),
) as Record<DisplayTier, string>;

/** Crate sheet tier names, shared by every odds view. */
const ODDS_TIER_LABEL = Object.fromEntries(
  LOOT_TIERS.map((tier) => [tier, tierBucketLabel(tier, 'en')]),
) as Record<LootTier, string>;

const ODDS_TIER_LABEL_ZH = Object.fromEntries(
  LOOT_TIERS.map((tier) => [tier, tierBucketLabel(tier, 'zh')]),
) as Record<LootTier, string>;


/** Shrink a crate name on one line until it fits (min 10 phone / 13 iPad). */
function fitTileName(el: HTMLElement, text: string, width: number, base: number, min: number): void {
  let size = base;
  el.style.fontSize = `${size}px`;
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (ctx) {
      while (size > min) {
        ctx.font = `700 ${size}px Avenir, "Segoe UI", Arial, sans-serif`;
        const measured = ctx.measureText(text).width;
        if (!Number.isFinite(measured) || measured <= width) break;
        size -= 0.5;
      }
      el.style.fontSize = `${Math.max(min, size)}px`;
    }
  } catch {
    /* Keep base size when measurement is unavailable. */
  }
}

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`CRATE UI: missing element #${id}`);
  return el as T;
}

function formatNumber(value: number): string {
  return Math.max(0, Math.floor(value)).toLocaleString('en-US');
}

function dupText(key: 'loot.dupPill' | 'loot.dupSummary' | 'loot.dupNote', amount: number): string {
  return t(key, getLang()).replace('{n}', formatNumber(amount));
}

function tierLabel(tier: DisplayTier | string): string {
  return TIER_LABEL[tier as DisplayTier] ?? tier.toUpperCase();
}

function sealFor(crateId: CrateId): SkinDef | null {
  const pool = crateSkins(crateId);
  return pool.find((skin) => skin.id === CRATE_SECRET_IDS[crateId]) ?? pool.find((skin) => skin.character?.tier === 'secret') ?? null;
}

function formatPercent(weight: number): string {
  const pct = weight / 10_000;
  if (Number.isInteger(pct)) return `${pct}%`;
  return `${pct.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')}%`;
}

/** Exact odds for the selected crate, shared by every odds view. */
function crateOddsFor(crateId: CrateId): Readonly<Record<LootTier, number>> {
  return crateLootOdds(CRATE_LOOT_CATALOGUES[crateId] ?? []);
}

function noSecretText(): string {
  return t('loot.noSecret', 'en');
}

/** Exact 1-in figure from the data weight, never a rounded-down integer. */
function formatOneIn(weight: number): string {
  const value = 1_000_000 / weight;
  if (Number.isInteger(value)) return formatNumber(value);
  return value.toLocaleString('en-US', { maximumFractionDigits: 3, minimumFractionDigits: 0 });
}

function paletteFor(skin: SkinDef): readonly string[] {
  return skin.character?.palette ?? skin.box?.palette ?? skin.body;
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
  private readonly viewBundleReveal: HTMLElement;
  private readonly viewBundleSummary: HTMLElement;
  private readonly bundleConfirm: HTMLElement;
  private readonly bundleConfirmTitle: HTMLElement;
  private readonly bundleConfirmCrate: HTMLElement;
  private readonly bundleConfirmTotal: HTMLElement;
  private readonly bundleConfirmLeft: HTMLElement;
  private readonly bundleConfirmCurrent: HTMLElement;
  private readonly bundleConfirmOdds: HTMLElement;
  private readonly bundleConfirmShort: HTMLElement;
  private readonly bundleConfirmBtn: HTMLButtonElement;
  private readonly bundleRevealTitle: HTMLElement;
  private readonly bundleRevealList: HTMLElement;
  private readonly bundleSummary: HTMLElement;
  private readonly bundleSummaryTotal: HTMLElement;
  private readonly bundleSummaryRarities: HTMLElement;
  private readonly bundleSummaryRefund: HTMLElement;
  private readonly bundleSummaryBalance: HTMLElement;

  private readonly confirm: HTMLElement;
  private readonly confirmText: HTMLElement;
  private readonly status: HTMLElement;

  private readonly shopBalanceLine: HTMLElement;
  private readonly shopConfirmLine: HTMLElement;
  private readonly shopGridScroll: HTMLElement;
  private readonly shopGrid: HTMLElement;
  private readonly shopEmpty: HTMLElement;
  private readonly shopBackdrop: HTMLElement;
  private readonly shopSheet: HTMLElement;
  private readonly shopSheetTitle: HTMLElement;
  private readonly shopSheetClose: HTMLButtonElement;
  private readonly shopChipGrid: HTMLElement;
  private readonly shopPreview: HTMLElement;
  private readonly shopPreviewIcon: HTMLCanvasElement;
  private readonly shopPreviewName: HTMLElement;
  private readonly shopPreviewRarity: HTMLElement;
  private readonly shopPreviewClose: HTMLButtonElement;
  private readonly shopOddsBody: HTMLElement;
  private readonly shopOddsSecret: HTMLElement;
  private readonly shopOpenOneBtn: HTMLButtonElement;
  private readonly shopOpenTenBtn: HTMLButtonElement;
  private readonly shopFilterBtns: HTMLButtonElement[];
  private sheetOpener: HTMLElement | null = null;
  private oddsOpener: HTMLButtonElement | null = null;
  private confirmOpener: HTMLElement | null = null;

  private readonly wheels: HTMLElement;
  private readonly singleWheel: HTMLElement;
  private readonly skip: HTMLButtonElement;
  private readonly closeBtn: HTMLButtonElement;
  private readonly spinLabel: HTMLElement;
  private readonly nearMissLine: HTMLElement;

  private readonly revealCard: HTMLElement;
  private readonly revealActions: HTMLElement;
  private readonly revealCanvas: HTMLCanvasElement;
  private readonly revealTier: HTMLElement;
  private readonly revealName: HTMLElement;
  private readonly revealNote: HTMLElement;
  private readonly revealDup: HTMLElement;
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

  private state: LootViewState = {
    balance: 0,
    owned: new Set<string>(),
    reduceMotion: false,
    calm: false,
    softerFx: false,
    crate: 'spaceship',
    newSeen: {},
  };
  private readonly openGuard = new TapGuard();
  private readonly timers = new Set<number>();
  private confirmCallback: (() => void) | null = null;
  private currentResult: LootSuccess | null = null;
  private currentCount: 1 | 10 = 1;
  private currentCrate: CrateId = 'spaceship';
  private bundleOffer: CrateBundleCount | null = null;
  private bundleCrate: CrateId | null = null;
  private bundleResult: LootSuccess | null = null;
  private bundleStatic = false;
  private bundleConfirmLocked = false;

  private filter: 'all' | 'owned' | 'not-owned' | 'new' = 'all';
  private sheetCrate: CrateId | null = null;
  private previewSkinId: string | null = null;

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
    this.viewBundleReveal = byId('loot-view-bundle-reveal');
    this.viewBundleSummary = byId('loot-view-bundle-summary');
    this.bundleConfirm = byId('loot-bundle-confirm');
    this.bundleConfirmTitle = byId('loot-bundle-confirm-title');
    this.bundleConfirmCrate = byId('loot-bundle-confirm-crate');
    this.bundleConfirmTotal = byId('loot-bundle-confirm-total');
    this.bundleConfirmLeft = byId('loot-bundle-confirm-left');
    this.bundleConfirmCurrent = byId('loot-bundle-confirm-current');
    this.bundleConfirmOdds = byId('loot-bundle-confirm-odds');
    this.bundleConfirmShort = byId('loot-bundle-confirm-short');
    this.bundleConfirmBtn = byId<HTMLButtonElement>('btn-loot-bundle-open');
    this.bundleRevealTitle = byId('loot-bundle-reveal-title');
    this.bundleRevealList = byId('loot-bundle-reveal-list');
    this.bundleSummary = byId('loot-bundle-summary');
    this.bundleSummaryTotal = byId('loot-bundle-summary-total');
    this.bundleSummaryRarities = byId('loot-bundle-summary-rarities');
    this.bundleSummaryRefund = byId('loot-bundle-summary-refund');
    this.bundleSummaryBalance = byId('loot-bundle-summary-balance');

    this.confirm = byId('loot-confirm');
    this.confirmText = byId('loot-confirm-text');
    this.status = byId('loot-status');

    this.shopBalanceLine = byId('shop-balance');
    this.shopConfirmLine = byId('shop-confirm-line');
    this.shopGridScroll = byId('shop-grid-scroll');
    this.shopGrid = byId('shop-grid');
    this.shopEmpty = byId('shop-empty');
    this.shopBackdrop = byId('shop-sheet-backdrop');
    this.shopSheet = byId('shop-sheet');
    this.shopSheetTitle = byId('shop-sheet-title');
    this.shopSheetClose = byId<HTMLButtonElement>('btn-shop-sheet-close');
    this.shopChipGrid = byId('shop-chip-grid');
    this.shopPreview = byId('shop-preview');
    this.shopPreviewIcon = byId<HTMLCanvasElement>('shop-preview-icon');
    this.shopPreviewName = byId('shop-preview-name');
    this.shopPreviewRarity = byId('shop-preview-rarity');
    this.shopPreviewClose = byId<HTMLButtonElement>('btn-shop-preview-close');
    this.shopOddsBody = byId('shop-odds-body');
    this.shopOddsSecret = byId('shop-odds-secret');
    this.shopOpenOneBtn = byId<HTMLButtonElement>('btn-loot-open-one');
    this.shopOpenTenBtn = byId<HTMLButtonElement>('btn-loot-open-ten');
    this.shopFilterBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('#shop-filters .shop-filter'));

    this.wheels = byId('loot-wheels');
    this.singleWheel = byId('loot-single-wheel');
    this.skip = byId<HTMLButtonElement>('btn-loot-skip');
    this.closeBtn = byId<HTMLButtonElement>('btn-loot-close');
    this.spinLabel = byId('loot-spin-label');
    this.nearMissLine = byId('loot-near-miss');

    this.revealCard = byId('loot-reveal-card');
    this.revealActions = byId('loot-reveal-actions');
    this.revealCanvas = byId<HTMLCanvasElement>('loot-reveal-canvas');
    this.revealTier = byId('loot-reveal-tier');
    this.revealName = byId('loot-reveal-name');
    this.revealNote = byId('loot-reveal-note');
    this.revealDup = byId('loot-reveal-dup');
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
    this.shopOpenOneBtn.addEventListener('click', () => this.openFromSheet(1));
    this.shopOpenTenBtn.addEventListener('click', () => this.openBundleConfirm(10));
    for (const btn of Array.from(document.querySelectorAll<HTMLButtonElement>('[data-bundle-open]'))) {
      btn.addEventListener('click', () => {
        const count = Number(btn.dataset.bundleOpen);
        if (count === 3 || count === 10 || count === 25) this.openBundleConfirm(count);
      });
    }
    this.bundleConfirmBtn.addEventListener('click', () => this.confirmBundle());
    byId('btn-loot-bundle-cancel').addEventListener('click', () => this.cancelBundleConfirm());
    this.bundleConfirm.addEventListener('click', (event) => {
      if (event.target === this.bundleConfirm) this.cancelBundleConfirm();
    });
    byId('btn-loot-bundle-close').addEventListener('click', () => this.returnToShop());
    this.shopSheetClose.addEventListener('click', () => this.closeSheet());
    this.shopPreviewClose.addEventListener('click', () => this.showChips());
    this.shopBackdrop.addEventListener('click', () => this.closeSheet());
    this.shopSheet.addEventListener('click', (event) => event.stopPropagation());
    for (const btn of this.shopFilterBtns) {
      btn.addEventListener('click', () =>
        this.setFilter(btn.dataset.filter as 'all' | 'owned' | 'not-owned' | 'new'),
      );
    }
    byId('btn-loot-reveal-collection').addEventListener('click', () => this.handlers.onCollection());
    byId('btn-loot-summary-collection').addEventListener('click', () => this.handlers.onCollection());
    byId('btn-loot-again-one').addEventListener('click', () => this.openSelected(1));
    byId('btn-loot-again-ten').addEventListener('click', () => this.openSelected(10));
    byId('btn-loot-summary-again').addEventListener('click', () => this.openSelected(10));
    byId('btn-loot-reveal-done').addEventListener('click', () => this.returnToShop());
    byId('btn-loot-summary-done').addEventListener('click', () => this.returnToShop());
    byId('btn-loot-skip').addEventListener('click', () => this.skipAction?.());
    for (const btn of Array.from(document.querySelectorAll<HTMLButtonElement>('.odds-entry'))) {
      btn.addEventListener('click', () => {
        this.oddsOpener = btn;
        this.showOddsPanel();
      });
    }
    byId('btn-loot-odds-close').addEventListener('click', () => {
      this.showView('open');
      const opener = this.oddsOpener;
      this.oddsOpener = null;
      if (opener && opener.isConnected) focusElement(opener);
    });
    byId('btn-loot-confirm').addEventListener('click', () => {
      const callback = this.confirmCallback;
      this.confirmCallback = null;
      this.confirm.hidden = true;
      if (callback) callback();
    });
    byId('btn-loot-cancel').addEventListener('click', () => {
      this.confirmCallback = null;
      this.confirm.hidden = true;
      focusElement(this.confirmOpener);
    });
    // Tapping the secret reveal skips to the final state.
    this.viewReveal.addEventListener('click', (event) => {
      if (!this.secretPending) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('button')) return;
      this.finishSecretReveal('skip');
    });
  }

  private openSelected(count: 1 | 10): void {
    if (!this.openGuard.allow()) return;
    if (this.state.balance < (count === 10 ? LOOT_TEN_COST : LOOT_COST)) return;
    // Stage 1 of the spin: the tapped OPEN button fades #35F2FF -> #A9A3C9 in 120 ms.
    // Reduce Motion and Calm Play keep the button static and open without the fade.
    if (!this.state.reduceMotion && !this.state.calm) {
      const btn = count === 10 ? this.shopOpenTenBtn : this.shopOpenOneBtn;
      btn.classList.remove('is-arming');
      void btn.offsetWidth;
      btn.classList.add('is-arming');
      window.setTimeout(() => btn.classList.remove('is-arming'), SPIN_FEEL.openButton.ms + 10);
    }
    this.handlers.onOpen(count, this.state.crate);
  }

  // ---------------------------------------------------------------------
  // Crate shop grid, filters, sheet and inline preview
  // ---------------------------------------------------------------------

  private crateOwned(crateId: CrateId): number {
    return crateSkins(crateId).filter((skin) => this.state.owned.has(skin.id)).length;
  }

  private hasNewMark(crateId: CrateId): boolean {
    return !this.state.newSeen?.[crateId];
  }

  private matchesFilter(crate: CrateDef): boolean {
    const owned = this.crateOwned(crate.id);
    if (this.filter === 'owned') return owned > 0;
    if (this.filter === 'not-owned') return owned === 0;
    if (this.filter === 'new') return this.hasNewMark(crate.id);
    return true;
  }

  private setFilter(filter: 'all' | 'owned' | 'not-owned' | 'new'): void {
    if (!['all', 'owned', 'not-owned', 'new'].includes(filter)) return;
    this.filter = filter;
    for (const btn of this.shopFilterBtns) {
      const on = btn.dataset.filter === filter;
      btn.classList.toggle('is-selected', on);
      btn.setAttribute('aria-pressed', String(on));
    }
    this.renderShopGrid();
    this.shopGridScroll.scrollTop = 0;
  }

  private renderShopGrid(): void {
    const oldScroll = this.shopGridScroll.scrollTop;
    const split = Math.max(0, CRATES.length - 10);
    const newest = CRATES.slice(split);
    const live = CRATES.slice(0, split);
    const fragment = document.createDocumentFragment();
    let shown = 0;
    const addGroup = (title: string, crates: readonly CrateDef[]): void => {
      const visible = crates.filter((crate) => this.matchesFilter(crate));
      if (visible.length === 0) return;
      const head = document.createElement('div');
      head.className = 'shop-group-header';
      head.setAttribute('role', 'presentation');
      head.textContent = title;
      head.dataset.zh = title === 'NEW THIS WAVE' ? '本波新宝箱' : '其他盲盒';
      fragment.appendChild(head);
      for (const crate of visible) {
        fragment.appendChild(this.makeCrateTile(crate));
        shown++;
      }
    };
    addGroup('NEW THIS WAVE', newest);
    addGroup('LIVE CRATES', live);
    this.shopGrid.replaceChildren(fragment);
    this.shopGrid.hidden = shown === 0;
    this.shopEmpty.hidden = shown !== 0;
    this.shopGridScroll.scrollTop = oldScroll;
  }

  private makeCrateTile(crate: CrateDef): HTMLButtonElement {
    const owned = this.crateOwned(crate.id);
    const total = crateSkins(crate.id).length;
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'shop-tile';
    tile.dataset.crate = crate.id;
    tile.setAttribute('role', 'listitem');
    tile.setAttribute('aria-label', `${crate.name}, ${owned}/${total} owned`);
    tile.style.setProperty('--crate-color', crate.color);

    const band = document.createElement('span');
    band.className = 'shop-tile__band';
    band.setAttribute('aria-hidden', 'true');

    const name = document.createElement('span');
    name.className = 'shop-tile__name';
    name.textContent = crate.name;

    const ownedEl = document.createElement('span');
    ownedEl.className = `shop-tile__owned${owned === 0 ? ' is-zero' : ''}`;
    ownedEl.textContent = `${owned}/${total}`;

    const divider = document.createElement('span');
    divider.className = 'shop-tile__divider';
    divider.setAttribute('aria-hidden', 'true');

    const price = document.createElement('span');
    price.className = 'shop-tile__price';
    const dot = document.createElement('i');
    dot.className = 'shop-tile__spark';
    dot.setAttribute('aria-hidden', 'true');
    const priceText = document.createElement('span');
    priceText.textContent = String(LOOT_COST);
    price.append(dot, priceText);

    const isNew = this.hasNewMark(crate.id);
    const pill = document.createElement('span');
    pill.className = 'shop-tile__new';
    pill.textContent = 'NEW';
    pill.dataset.zh = '新';
    pill.hidden = !isNew;

    tile.append(band, name, ownedEl, divider, price, pill);
    tile.addEventListener('click', () => this.openSheet(crate.id));
    // Auto-shrink one-line name to tile width - 8 (4 px side inset, 10/13 min).
    window.requestAnimationFrame(() => {
      const width = tile.clientWidth || (window.innerWidth >= 600 ? 128 : 101);
      fitTileName(name, crate.name, width - 8, window.innerWidth >= 600 ? 16 : 14, window.innerWidth >= 600 ? 13 : 10);
    });
    return tile;
  }

  private orderedCrateSkins(crateId: CrateId): SkinDef[] {
    const list = crateSkins(crateId);
    const seal = sealFor(crateId);
    return [...list.filter((skin) => skin.id !== seal?.id), ...(seal ? [seal] : [])];
  }

  private renderShopOdds(): void {
    const crateId = this.sheetCrate ?? this.state.crate;
    const odds = crateOddsFor(crateId);
    this.shopOddsBody.replaceChildren();
    for (const tier of LOOT_TIERS) {
      if (tier === 'secret') continue;
      const weight = odds[tier];
      const el = document.createElement('div');
      el.className = 'shop-odds-row';
      el.dataset.tier = tier;
      el.title = ODDS_TIER_LABEL[tier];
      const label = document.createElement('span');
      label.textContent = ODDS_TIER_LABEL[tier];
      label.dataset.zh = ODDS_TIER_LABEL_ZH[tier];
      const value = document.createElement('span');
      value.textContent = formatPercent(weight);
      el.append(label, value);
      this.shopOddsBody.appendChild(el);
    }
    if (odds.secret > 0) {
      const secretLabel = document.createElement('span');
      secretLabel.textContent = ODDS_TIER_LABEL.secret;
      secretLabel.dataset.zh = ODDS_TIER_LABEL_ZH.secret;
      const secretValue = document.createElement('b');
      secretValue.textContent = formatPercent(odds.secret);
      this.shopOddsSecret.dataset.noSecret = 'false';
      this.shopOddsSecret.replaceChildren(secretLabel, secretValue);
    } else {
      const note = document.createElement('p');
      note.className = 'shop-odds__no-secret';
      note.dataset.noSecret = 'true';
      note.textContent = noSecretText();
      note.dataset.zh = t('loot.noSecret', 'zh');
      this.shopOddsSecret.dataset.noSecret = 'true';
      this.shopOddsSecret.replaceChildren(note);
    }
  }

  private renderSheet(): void {
    const crateId = this.sheetCrate;
    if (!crateId) return;
    const crate = getCrate(crateId);
    this.shopSheet.style.setProperty('--sheet-crate-color', crate.color);
    this.shopSheet.style.setProperty('--crate-color', crate.color);
    this.shopSheetTitle.textContent = crate.name;
    this.shopSheetTitle.dataset.zh = t(`crate.${crateId}.name`, 'zh');
    this.renderShopOdds();

    const fragment = document.createDocumentFragment();
    for (const skin of this.orderedCrateSkins(crateId)) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'shop-chip';
      chip.dataset.skin = skin.id;
      chip.setAttribute('aria-label', skin.name);
      const canvas = document.createElement('canvas');
      canvas.width = 120;
      canvas.height = 120;
      canvas.setAttribute('aria-hidden', 'true');
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.translate(60, 60);
        drawOrbArt(ctx, skin, 0.4, 30, 0, 0, { reducedMotion: true });
        ctx.restore();
      }
      chip.appendChild(canvas);
      chip.addEventListener('click', () => this.showPreview(skin.id));
      fragment.appendChild(chip);
    }
    this.shopChipGrid.replaceChildren(fragment);
    this.showChips();
    this.shopConfirmLine.classList.remove('is-error');
    this.shopConfirmLine.textContent = 'Tap Open to spend SPARKS now.';
    this.updateSheetState();
  }

  private updateSheetState(): void {
    const balance = this.state.balance;
    this.balance.textContent = formatNumber(balance);
    this.shopBalanceLine.textContent = `SPARKS ${formatNumber(balance)}`;
    this.shopOpenOneBtn.classList.toggle('is-short', balance < LOOT_COST);
    for (const btn of Array.from(document.querySelectorAll<HTMLButtonElement>('[data-bundle-open]'))) {
      const offer = CRATE_BUNDLES.find((entry) => entry.count === Number(btn.dataset.bundleOpen));
      btn.classList.toggle('is-short', Boolean(offer && balance < offer.price));
    }
    if (!this.bundleConfirm.hidden) this.refreshBundleConfirm();
    if (this.previewSkinId) {
      const skin = getSkin(this.previewSkinId);
      const tier = (skin.character?.tier ?? 'common') as DisplayTier;
      this.shopPreviewRarity.style.setProperty('--tier-color', TIER_COLOR[tier]);
    }
  }

  private openSheet(crateId: CrateId): void {
    if (!CRATES.some((crate) => crate.id === crateId)) return;
    this.sheetOpener = getLastOpener();
    this.sheetCrate = crateId;
    this.previewSkinId = null;
    this.state = { ...this.state, crate: crateId };
    this.handlers.onCrate(crateId);
    this.renderSheet();
    this.shopBackdrop.hidden = false;
    this.shopSheet.hidden = false;
    this.shopGridScroll.classList.add('is-locked');
    this.applyVoiceoverLabels();
    focusElement(this.shopSheetTitle);
  }

  private closeSheet(): void {
    const wasOpen = !this.shopSheet.hidden;
    this.sheetCrate = null;
    this.previewSkinId = null;
    this.shopSheet.hidden = true;
    this.shopBackdrop.hidden = true;
    this.shopPreview.hidden = true;
    this.shopChipGrid.hidden = false;
    this.shopGridScroll.classList.remove('is-locked');
    this.shopConfirmLine.classList.remove('is-error');
    this.shopConfirmLine.textContent = 'Tap Open to spend SPARKS now.';
    if (wasOpen) focusElement(this.sheetOpener);
  }

  private showChips(): void {
    this.previewSkinId = null;
    this.shopPreview.hidden = true;
    this.shopChipGrid.hidden = false;
  }

  private showPreview(skinId: string): void {
    if (!isSkinId(skinId)) return;
    const skin = getSkin(skinId);
    const tier = (skin.character?.tier ?? 'common') as DisplayTier;
    this.previewSkinId = skinId;
    this.shopChipGrid.hidden = true;
    this.shopPreview.hidden = false;
    this.shopPreviewName.textContent = skin.name;
    this.shopPreviewName.dataset.zh = t(`skin.${skin.id}.name`, 'zh');
    this.shopPreviewRarity.textContent = tierLabel(tier);
    this.shopPreviewRarity.dataset.zh = tierBucketLabel(tier, 'zh');
    this.shopPreviewRarity.style.setProperty('--tier-color', TIER_COLOR[tier]);
    const ctx = this.shopPreviewIcon.getContext('2d');
    if (ctx) {
      ctx.save();
      ctx.clearRect(0, 0, this.shopPreviewIcon.width, this.shopPreviewIcon.height);
      ctx.translate(this.shopPreviewIcon.width / 2, this.shopPreviewIcon.height / 2);
      drawOrbArt(ctx, skin, 0.4, 56, 0, 0, { reducedMotion: true });
      ctx.restore();
    }
  }

  private openFromSheet(count: 1 | 10): void {
    const crateId = this.sheetCrate;
    if (!crateId) return;
    const cost = count === 10 ? LOOT_TEN_COST : LOOT_COST;
    if (this.state.balance < cost) {
      const short = cost - this.state.balance;
      this.shopConfirmLine.classList.add('is-error');
      this.shopConfirmLine.textContent = `Not enough SPARKS. Need ${formatNumber(short)} more.`;
      (count === 10 ? this.shopOpenTenBtn : this.shopOpenOneBtn).classList.add('is-short');
      return;
    }
    if (!this.openGuard.allow()) return;
    this.clearTimers();
    this.secretPending = null;
    this.closeSheet();
    this.handlers.onOpen(count, crateId);
  }

  private returnToShop(): void {
    this.clearTimers();
    this.currentResult = null;
    this.bundleResult = null;
    this.bundleOffer = null;
    this.bundleCrate = null;
    this.bundleStatic = false;
    this.bundleConfirmLocked = false;
    this.bundleConfirm.hidden = true;
    this.bundleRevealList.replaceChildren();
    this.bundleSummaryRarities.replaceChildren();
    this.showView('open');
    this.closeSheet();
    this.updateSheetState();
    const active = document.activeElement as HTMLElement | null;
    const lost = !active || active === document.body || active.closest('[hidden]') !== null;
    if (lost) {
      const opener = this.sheetOpener;
      const target =
        opener && opener.isConnected && opener.offsetParent !== null ? opener : this.closeBtn;
      focusElement(target);
    }
  }

  /** Show the opening screen and reset every transient view. */
  open(state: LootViewState): void {
    this.clearTimers();
    this.secretPending = null;
    this.viewReveal.classList.remove('is-secret-pending', 'is-secret-complete');
    this.viewReveal.removeAttribute('data-secret-stage');
    this.revealCard.classList.remove('is-secret');
    this.revealDup.hidden = true;
    this.revealDup.textContent = '';
    this.revealDup.classList.remove('is-in');
    this.revealActions.hidden = false;
    this.state = { ...state, newSeen: state.newSeen ?? {} };
    if (!CRATES.some((crate) => crate.id === this.state.crate)) this.state.crate = 'spaceship';
    this.currentResult = null;
    this.currentCount = 1;
    this.currentCrate = this.state.crate;
    this.bundleOffer = null;
    this.bundleCrate = null;
    this.bundleResult = null;
    this.bundleStatic = false;
    this.bundleConfirmLocked = false;
    this.bundleConfirm.hidden = true;
    this.bundleRevealList.replaceChildren();
    this.bundleSummaryRarities.replaceChildren();
    this.confirmCallback = null;
    this.confirm.hidden = true;
    this.status.hidden = true;
    this.applyVoiceoverLabels();
    this.wheels.replaceChildren();
    this.singleWheel.replaceChildren();
    this.singleWheel.hidden = true;
    this.wheels.hidden = false;
    this.nearMissLine.hidden = true;
    this.revealNear.hidden = true;
    this.tenGrid.replaceChildren();
    this.summaryGrid.replaceChildren();
    this.filter = 'all';
    for (const btn of this.shopFilterBtns) {
      const on = btn.dataset.filter === 'all';
      btn.classList.toggle('is-selected', on);
      btn.setAttribute('aria-pressed', String(on));
    }
    this.closeSheet();
    this.renderShopGrid();
    this.shopGridScroll.scrollTop = 0;
    this.updateSheetState();
    this.balance.textContent = formatNumber(state.balance);
    this.screen.classList.add('show');
    this.showView('open');
  }

  /** Clear every timer and hide the screen. The game owns the screen state. */
  close(): void {
    this.clearTimers();
    this.secretPending = null;
    this.confirmCallback = null;
    this.currentResult = null;
    this.bundleOffer = null;
    this.bundleCrate = null;
    this.bundleResult = null;
    this.bundleStatic = false;
    this.bundleConfirmLocked = false;
    this.bundleConfirm.hidden = true;
    this.bundleRevealList.replaceChildren();
    this.confirm.hidden = true;
    this.status.hidden = true;
    this.closeSheet();
    this.wheels.replaceChildren();
    this.singleWheel.replaceChildren();
    this.nearMissLine.hidden = true;
    this.revealNear.hidden = true;
    this.skip.hidden = true;
    this.closeBtn.hidden = false;
    this.screen.querySelector('.card--loot')?.classList.remove('is-skipping');
    this.revealDup.hidden = true;
    this.revealDup.textContent = '';
    this.revealDup.classList.remove('is-in');
    this.screen.classList.remove('show');
  }

  update(state: LootViewState): void {
    this.state = { ...state, newSeen: state.newSeen ?? {} };
    if (!CRATES.some((crate) => crate.id === this.state.crate)) this.state.crate = 'spaceship';
    this.renderShopGrid();
    this.updateSheetState();
    if (!this.bundleConfirm.hidden) this.refreshBundleConfirm();
  }

  setReducedMotion(value: boolean): void {
    this.state = { ...this.state, reduceMotion: value };
    if (value && this.skipAction) this.skipAction();
  }

  /** Ask before an open that would leave fewer than 100 SPARKS. */
  /** PASS I: crate/odds control names from the exact EN/zh label table. */
  private applyVoiceoverLabels(): void {
    const lang = getLang();
    const openLabel = (n: number): string => openCratesLabel(n, lang);
    this.shopOpenOneBtn.setAttribute('aria-label', openLabel(1));
    this.shopOpenTenBtn.setAttribute('aria-label', openLabel(10));
    const odds = t('vo.odds', lang);
    for (const id of ['shop-odds-panel', 'loot-view-odds', 'loot-spin-odds', 'loot-odds-title']) {
      const el = document.getElementById(id);
      if (el) el.setAttribute('aria-label', odds);
    }
  }

  confirmOpen(count: 1 | 10, balanceAfter: number, onConfirm: () => void, crate: CrateId = this.state.crate): void {
    this.confirmOpener = getLastOpener();
    this.currentCount = count;
    this.currentCrate = crate;
    const cost = count === 10 ? LOOT_TEN_COST : LOOT_COST;
    const crateName = getCrate(crate).name;
    this.showView('open');
    this.confirmText.textContent = `OPEN ${count} ${crateName} CRATE${count === 10 ? 'S' : ''} FOR ${formatNumber(cost)} SPARKS?\nBALANCE AFTER: ${formatNumber(balanceAfter)} SPARKS`;
    this.confirmCallback = onConfirm;
    this.confirm.hidden = false;
    const lang = getLang();
    const confirmBtn = document.getElementById('btn-loot-confirm');
    if (confirmBtn) confirmBtn.setAttribute('aria-label', openCratesLabel(count, lang));
    focusElement(document.getElementById('loot-confirm-title'));
  }

  /** Present an already-decided result. */
  play(result: LootOpenResult, state: LootViewState): void {
    this.clearTimers();
    this.secretPending = null;
    this.state = {
      balance: result.ok ? result.balanceAfter : state.balance,
      owned: result.ok ? new Set(result.ownedAfter) : state.owned,
      reduceMotion: state.reduceMotion,
      calm: state.calm,
      softerFx: state.softerFx,
      crate: state.crate,
      newSeen: state.newSeen ?? this.state.newSeen ?? {},
    };
    this.screen.classList.remove('is-calm-open');
    this.closeSheet();
    this.balance.textContent = formatNumber(this.state.balance);
    this.shopBalanceLine.textContent = `SPARKS ${formatNumber(this.state.balance)}`;
    this.renderShopGrid();

    if (!result.ok) {
      this.currentResult = null;
      if (result.reason === 'save') {
        this.showView('open');
        this.status.textContent = 'COULD NOT SAVE · NOTHING CHANGED';
        this.status.hidden = false;
        announce(this.status.textContent);
        return;
      }
      this.showInsufficient(this.currentCount === 10 ? LOOT_TEN_COST : LOOT_COST);
      return;
    }

    this.currentResult = result;
    this.currentCount = result.results.length === 10 ? 10 : 1;
    this.currentCrate = state.crate;

    if (state.calm || state.reduceMotion) {
      // Calm Play and Reduce Motion: short staged reveal for every tier. No spin,
      // glide, burst or wheel ticks. Single and OPEN 10 paths stay equal per tier.
      this.screen.classList.add('is-calm-open');
      const featured = this.featuredResult(result.results);
      this.showStagedReveal(featured, this.currentCount === 10 ? 10 : 1, this.currentCount === 10 ? 'summary' : 'reveal');
      return;
    }

    this.startWheels(result.results, this.currentCount === 1, false);
  }

  // ---------------------------------------------------------------------
  // PASS H item 10: Sparks-only crate bundles
  // ---------------------------------------------------------------------

  private tpl(key: string, vars: Record<string, string> = {}): string {
    let out = t(key, getLang());
    for (const [name, value] of Object.entries(vars)) out = out.replace(`{${name}}`, value);
    return out;
  }

  /** Open the confirm sheet for one bundle of the crate chosen in the crate sheet. */
  private openBundleConfirm(count: CrateBundleCount): void {
    const crateId = this.sheetCrate;
    if (!crateId) return;
    if (!CRATE_BUNDLES.some((entry) => entry.count === count)) return;
    if (!this.bundleConfirm.hidden) return;
    this.bundleOffer = count;
    this.bundleCrate = crateId;
    this.currentCrate = crateId;
    this.bundleConfirmLocked = false;
    this.refreshBundleConfirm();
    this.bundleConfirm.hidden = false;
    this.bundleConfirm.scrollTop = 0;
  }

  private refreshBundleConfirm(): void {
    const count = this.bundleOffer;
    const crateId = this.bundleCrate ?? this.sheetCrate;
    const offer = count === null ? null : CRATE_BUNDLES.find((entry) => entry.count === count) ?? null;
    if (!offer || !crateId) return;
    const lang = getLang();
    const balance = this.state.balance;
    const affordable = balance >= offer.price;
    const crate = getCrate(crateId);
    const crateKey = `crate.${crateId}.name`;
    const crateLabel = t(crateKey, lang);
    this.bundleConfirmTitle.textContent = this.tpl(`loot.bundle.${offer.count}`);
    this.bundleConfirmCrate.textContent = this.tpl('loot.bundle.crate', {
      name: crateLabel === crateKey ? crate.name : crateLabel,
    });
    this.bundleConfirmTotal.textContent = this.tpl('loot.bundle.total', { n: formatNumber(offer.price) });
    this.bundleConfirmLeft.textContent = this.tpl('loot.bundle.left', {
      n: formatNumber(affordable ? balance - offer.price : balance),
    });
    this.bundleConfirmCurrent.textContent = this.tpl('loot.bundle.current', { n: formatNumber(balance) });
    this.bundleConfirmShort.textContent = this.tpl('loot.bundle.short', {
      n: formatNumber(Math.max(0, offer.price - balance)),
    });
    this.bundleConfirmShort.hidden = affordable;
    this.bundleConfirmBtn.textContent = this.tpl('loot.bundle.openN', { n: String(offer.count) });
    this.bundleConfirmBtn.disabled = !affordable || this.bundleConfirmLocked;
    const odds = crateOddsFor(crateId);
    this.bundleConfirmOdds.replaceChildren();
    for (const tier of LOOT_TIERS) {
      const row = document.createElement('div');
      row.className = 'loot-bundle-confirm__odds-row';
      row.dataset.tier = tier;
      const label = document.createElement('span');
      label.textContent = this.tpl(`loot.bundle.tier.${tier}`);
      const value = document.createElement('b');
      value.textContent = formatPercent(odds[tier]);
      row.append(label, value);
      this.bundleConfirmOdds.appendChild(row);
    }
    if (odds.secret <= 0) {
      const note = document.createElement('p');
      note.className = 'loot-odds-no-secret';
      note.dataset.noSecret = 'true';
      note.textContent = noSecretText();
      note.dataset.zh = t('loot.noSecret', 'zh');
      this.bundleConfirmOdds.appendChild(note);
    }
  }

  private cancelBundleConfirm(): void {
    if (this.bundleConfirmLocked) return;
    this.bundleOffer = null;
    this.bundleCrate = null;
    this.bundleConfirm.hidden = true;
  }

  /** Confirm once: lock the button before the save runs so a double tap charges once. */
  private confirmBundle(): void {
    if (this.bundleConfirmLocked) return;
    const count = this.bundleOffer;
    const crateId = this.bundleCrate;
    if (count === null || !crateId) return;
    const offer = CRATE_BUNDLES.find((entry) => entry.count === count);
    if (!offer) return;
    if (this.state.balance < offer.price) {
      this.refreshBundleConfirm();
      return;
    }
    this.bundleConfirmLocked = true;
    this.bundleConfirmBtn.disabled = true;
    this.bundleOffer = null;
    this.bundleCrate = null;
    this.bundleConfirm.hidden = true;
    this.closeSheet();
    this.handlers.onOpenBundle?.(count, crateId);
  }

  private makeBundleRow(item: LootResult, index: number): HTMLLIElement {
    const lang = getLang();
    const skin = getSkin(item.skinId);
    const row = document.createElement('li');
    row.className = 'loot-bundle-row';
    row.dataset.index = String(index);
    row.dataset.skin = item.skinId;
    row.dataset.tier = item.tier;
    row.dataset.duplicate = String(item.duplicate);
    row.dataset.refund = String(item.refund);

    const canvas = document.createElement('canvas');
    canvas.className = 'loot-bundle-row__swatch';
    canvas.width = 72;
    canvas.height = 72;
    canvas.setAttribute('aria-hidden', 'true');
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.save();
      ctx.translate(36, 36);
      drawOrbArt(ctx, skin, 0.4, 18, 0, 0, { reducedMotion: true });
      ctx.restore();
    }

    const body = document.createElement('span');
    body.className = 'loot-bundle-row__body';
    const name = document.createElement('b');
    name.className = 'loot-bundle-row__name';
    const skinKey = `skin.${skin.id}.name`;
    const localized = t(skinKey, lang);
    name.textContent = localized === skinKey ? skin.name : localized;

    const meta = document.createElement('span');
    meta.className = 'loot-bundle-row__meta';
    const tier = document.createElement('span');
    tier.className = 'loot-bundle-row__tier';
    const tierKey = `loot.bundle.tier.${item.tier}`;
    const tierText = t(tierKey, lang);
    tier.textContent = tierText === tierKey ? tierLabel(item.tier) : tierText;
    meta.appendChild(tier);
    if (item.duplicate) {
      const refund = document.createElement('span');
      refund.className = 'loot-bundle-row__refund';
      refund.textContent = this.tpl('loot.bundle.refund', { n: formatNumber(item.refund) });
      meta.appendChild(refund);
    }
    body.append(name, meta);
    row.append(canvas, body);
    return row;
  }

  private appendBundleRow(index: number): void {
    const result = this.bundleResult;
    if (!result || index < 0 || index >= result.results.length) return;
    this.bundleRevealList.appendChild(this.makeBundleRow(result.results[index], index));
  }

  private scheduleBundleReveal(nextIndex: number): void {
    const result = this.bundleResult;
    if (!result) return;
    if (nextIndex >= result.results.length) {
      this.later(() => {
        if (this.bundleResult === result) this.showBundleSummary();
      }, BUNDLE_REVEAL_GAP_MS);
      return;
    }
    this.later(() => {
      if (this.bundleResult !== result) return;
      this.appendBundleRow(nextIndex);
      this.scheduleBundleReveal(nextIndex + 1);
    }, BUNDLE_REVEAL_GAP_MS);
  }

  /**
   * Present an already-saved bundle result. The save happened before this
   * call, so closing the app or skipping the reveal never changes ownership.
   */
  playBundle(result: LootOpenResult, state: LootViewState): void {
    this.clearTimers();
    this.secretPending = null;
    this.bundleConfirmLocked = false;
    this.bundleConfirm.hidden = true;
    this.currentResult = result.ok ? result : null;
    this.state = {
      balance: result.ok ? result.balanceAfter : state.balance,
      owned: result.ok ? new Set(result.ownedAfter) : state.owned,
      reduceMotion: state.reduceMotion,
      calm: state.calm,
      softerFx: state.softerFx,
      crate: state.crate,
      newSeen: state.newSeen ?? this.state.newSeen ?? {},
    };
    this.screen.classList.remove('is-calm-open');
    this.closeSheet();
    this.balance.textContent = formatNumber(this.state.balance);
    this.shopBalanceLine.textContent = `SPARKS ${formatNumber(this.state.balance)}`;
    this.renderShopGrid();
    if (!result.ok) {
      this.bundleResult = null;
      this.showView('open');
      this.status.textContent =
        result.reason === 'save' ? 'COULD NOT SAVE · NOTHING CHANGED' : 'NOT ENOUGH SPARKS';
      this.status.hidden = false;
      return;
    }
    this.bundleResult = result;
    this.currentCrate = state.crate;
    this.bundleStatic = Boolean(state.reduceMotion || state.calm || state.softerFx);
    const count = result.results.length as CrateBundleCount;
    const labelKey = `loot.bundle.${count}`;
    const label = t(labelKey, getLang());
    this.bundleRevealTitle.textContent = label === labelKey ? this.tpl('loot.bundle.title') : label;
    this.bundleRevealList.classList.toggle('is-static', this.bundleStatic);
    this.bundleRevealList.dataset.gapMs = String(BUNDLE_REVEAL_GAP_MS);
    this.bundleRevealList.replaceChildren();
    this.skipAction = () => this.showBundleSummary();
    this.showView('bundle-reveal');
    this.balance.textContent = formatNumber(this.state.balance);
    if (this.bundleStatic) {
      for (let i = 0; i < result.results.length; i++) this.appendBundleRow(i);
    } else {
      this.appendBundleRow(0);
      this.scheduleBundleReveal(1);
    }
  }

  /** Summary is display only: totals, rarity counts, refunds and one Close. No timers. */
  private showBundleSummary(): void {
    const result = this.bundleResult;
    if (!result) return;
    this.clearTimers();
    this.secretPending = null;
    this.bundleStatic = false;
    this.skipAction = null;
    this.showView('bundle-summary');
    this.closeBtn.hidden = true;
    const lang = getLang();
    const summary = summarizeLootBundle(result.results, result.spent);
    this.bundleSummaryTotal.textContent = this.tpl('loot.bundle.summaryTotal', {
      n: String(summary.total),
      p: formatNumber(summary.spent),
    });
    this.bundleSummaryRarities.replaceChildren();
    for (const tier of LOOT_TIERS) {
      const row = document.createElement('div');
      row.className = 'loot-bundle-summary__rarity';
      row.dataset.tier = tier;
      const label = document.createElement('span');
      const tierKey = `loot.bundle.tier.${tier}`;
      const tierText = t(tierKey, lang);
      label.textContent = tierText === tierKey ? tierLabel(tier) : tierText;
      const value = document.createElement('b');
      value.textContent = String(summary.rarityCounts[tier]);
      row.append(label, value);
      this.bundleSummaryRarities.appendChild(row);
    }
    this.bundleSummaryRefund.textContent = this.tpl('loot.bundle.refund', { n: formatNumber(summary.refunds) });
    this.bundleSummaryBalance.textContent = this.tpl('loot.bundle.left', { n: formatNumber(this.state.balance) });
    this.bundleSummaryBalance.hidden = false;
    this.bundleRevealList.replaceChildren();
    this.bundleSummary.dataset.total = String(summary.total);
    this.bundleSummary.dataset.refunds = String(summary.refunds);
    const active = document.activeElement as HTMLElement | null;
    const inSummary = Boolean(active && this.viewBundleSummary.contains(active));
    if (!inSummary) focusElement(byId<HTMLButtonElement>('btn-loot-bundle-close'));
  }

  showInsufficient(cost: number): void {
    this.showView('open');
    this.status.textContent = `NOT ENOUGH SPARKS · NEED ${formatNumber(cost)}`;
    this.status.hidden = false;
    announce(this.status.textContent);
    if (this.sheetCrate) {
      const short = Math.max(0, cost - this.state.balance);
      this.shopConfirmLine.classList.add('is-error');
      this.shopConfirmLine.textContent = `Not enough SPARKS. Need ${formatNumber(short)} more.`;
    }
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
    this.viewBundleReveal.hidden = name !== 'bundle-reveal';
    this.viewBundleSummary.hidden = name !== 'bundle-summary';
    const showSkip =
      name === 'spin' || (name === 'reveal' && this.secretPending !== null) || name === 'bundle-reveal';
    const skipWasHidden = this.skip.hidden;
    this.skip.hidden = !showSkip;
    this.closeBtn.hidden = showSkip || name === 'bundle-summary';
    this.screen.querySelector('.card--loot')?.classList.toggle('is-skipping', showSkip);
    if (name !== 'spin') this.nearMissLine.hidden = true;
    this.confirm.hidden = true;
    this.bundleConfirm.hidden = true;
    this.status.hidden = true;
    // The button that started the spin is now hidden. Keep focus on Skip so
    // keyboard users can stop the animation and never drop back to the page body.
    if (showSkip && !this.skip.hidden) {
      const active = document.activeElement as HTMLElement | null;
      const lost = !active || active === document.body || active.closest('[hidden]') !== null;
      if (skipWasHidden || lost || active === this.skip) focusElement(this.skip);
    }
  }

  /** Public so the collection's odds link can open the odds panel. */
  showOddsPanel(): void {
    this.showOdds();
  }

  private showOdds(): void {
    this.showView('odds');
    this.renderOdds();
    focusElement(document.getElementById('loot-odds-title'));
  }

  private renderOdds(): void {
    const crate = getCrate(this.state.crate);
    const odds = crateOddsFor(this.state.crate);
    this.oddsCrate.textContent = `${crate.name} CRATE · LIVE ODDS`;
    this.oddsBody.replaceChildren();
    for (const tier of LOOT_TIERS) {
      const weight = odds[tier];
      const cells: Array<{ text: string; cls: string }> = [
        { text: ODDS_TIER_LABEL[tier], cls: 'loot-odds-row__name' },
        { text: formatPercent(weight), cls: 'loot-odds-row__pct' },
        { text: weight > 0 ? `1 in ${formatOneIn(weight)}` : '—', cls: 'loot-odds-row__count' },
        { text: weight > 0 ? `DUPLICATE +${formatNumber(DUPLICATE_REFUND[tier])}` : '—', cls: 'loot-odds-row__dup' },
      ];
      const row = document.createElement('div');
      row.className = 'loot-odds-row';
      row.dataset.tier = tier;
      for (const entry of cells) {
        const cell = document.createElement('span');
        cell.className = entry.cls;
        cell.textContent = entry.text;
        row.append(cell);
      }
      this.oddsBody.append(row);
    }
    if (odds.secret <= 0) {
      const note = document.createElement('p');
      note.className = 'loot-odds-no-secret';
      note.dataset.noSecret = 'true';
      note.textContent = noSecretText();
      note.dataset.zh = t('loot.noSecret', 'zh');
      this.oddsBody.append(note);
    }
    this.oddsRefunds.textContent = `DUPLICATE REFUNDS: ${ODDS_TIER_LABEL.common.toUpperCase()} +${DUPLICATE_REFUND.common} · ${ODDS_TIER_LABEL.rare.toUpperCase()} +${DUPLICATE_REFUND.rare} · ${ODDS_TIER_LABEL.epic.toUpperCase()} +${DUPLICATE_REFUND.epic} · ${ODDS_TIER_LABEL.legendary.toUpperCase()} +${DUPLICATE_REFUND.legendary} · ${ODDS_TIER_LABEL.secret.toUpperCase()} +${formatNumber(DUPLICATE_REFUND.secret)} SPARKS`;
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
        // Every tier holds the landed wheel for the same calm beat, then enters
        // the one shared reveal path.
        this.settleSingleWheel(results[0]);
        if (results[0].tier !== 'secret') this.showNearMissLine();
        this.later(() => this.showStagedReveal(results[0], 1, 'reveal'), NEAR_MISS_HOLD_MS);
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
    const secretSkin = sealFor(crateId);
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

    const pool = cratePool.filter((entry) => entry.id !== secretSkin?.id);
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
      near.textContent = t('loot.nearMiss', getLang());
      meta.appendChild(near);
    }

    const pulse = document.createElement('span');
    pulse.className = 'loot-wheel__pulse';
    pulse.setAttribute('aria-hidden', 'true');

    const particleCount = 8;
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
    const secretSkin = sealFor(crateId);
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
      near.textContent = t('loot.nearMiss', getLang());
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

  private featuredResult(results: LootResult[]): LootResult {
    const rank: Record<LootTier, number> = { common: 0, rare: 1, epic: 2, legendary: 3, secret: 4 };
    return results.reduce((best, result) => (rank[result.tier] > rank[best.tier] ? result : best), results[0]);
  }

  private revealNext(results: LootResult[], index: number): void {
    if (index >= results.length) {
      this.skipAction = () => this.finishWheelsNow();
      this.spinLabel.textContent = '10 / 10 REVEALED';
      const featured = this.featuredResult(results);
      this.later(() => this.showStagedReveal(featured, 10, 'summary'), AFTER_REVEAL_MS);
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
      this.settleSingleWheel(result);
      if (result.tier !== 'secret') this.showNearMissLine();
      this.later(() => this.showStagedReveal(result, 1, 'reveal'), NEAR_MISS_HOLD_MS);
      return;
    }
    for (let i = 0; i < this.wheelEls.length; i++) this.revealWheel(this.wheelEls[i], results[i]);
    this.wheelRevealed = results.length;
    this.spinLabel.textContent = '10 / 10 REVEALED';
    this.showNearMissLine();
    const featured = this.featuredResult(results);
    this.later(() => this.showStagedReveal(featured, 10, 'summary'), NEAR_MISS_HOLD_MS);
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
      this.settleSingleWheel(results[0]);
      this.showStagedReveal(results[0], 1, 'reveal');
      this.finishSecretReveal('skip');
      return;
    }
    for (let i = 0; i < this.wheelEls.length; i++) this.revealWheel(this.wheelEls[i], results[i]);
    playCrateCue(this.cueSink(), { type: 'ten-open-land' });
    this.wheelRevealed = results.length;
    this.showStagedReveal(this.featuredResult(results), 10, 'summary');
    this.finishSecretReveal('skip');
  }

  private showSummary(): void {
    const result = this.currentResult;
    if (!result) return;
    this.clearTimers();
    this.secretPending = null;
    this.skip.hidden = true;
    this.closeBtn.hidden = false;
    this.screen.querySelector('.card--loot')?.classList.remove('is-skipping');
    this.nearMissLine.hidden = true;
    this.revealNear.hidden = true;
    this.revealCard.classList.remove('is-secret', 'is-revealing');
    this.viewReveal.classList.remove('is-secret-pending', 'is-secret-complete');
    this.viewReveal.removeAttribute('data-secret-stage');
    this.revealActions.hidden = false;
    this.showView('summary');
    this.summaryGrid.replaceChildren(...result.results.map((item) => this.makeCard(item, 'loot-summary-card')));
    const hasRefund = result.refund > 0;
    this.summaryRefund.textContent = hasRefund ? dupText('loot.dupSummary', result.refund) : '';
    this.summaryRefund.hidden = !hasRefund;
    this.summarySpent.textContent = `SPENT: ${formatNumber(result.spent)} SPARKS`;
    this.balance.textContent = formatNumber(this.state.balance);
    this.handlers.onSound(hasRefund ? 'bonus' : 'click');
    const active = document.activeElement as HTMLElement | null;
    const inSummary = Boolean(active && this.viewSummary.contains(active));
    if (!inSummary) focusElement(byId<HTMLButtonElement>('btn-loot-summary-done'));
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
      ? dupText('loot.dupNote', result.refund)
      : result.tier === 'secret'
        ? 'NEW SECRET SKIN!'
        : 'NEW SKIN';
    this.revealNote.classList.toggle('is-duplicate', result.duplicate);
    this.revealNote.classList.toggle('is-new', !result.duplicate);
    this.revealCard.style.setProperty('--tier-color', TIER_COLOR[result.tier]);
    this.revealDup.hidden = !result.duplicate;
    if (result.duplicate) {
      this.revealDup.textContent = dupText('loot.dupPill', result.refund);
      this.revealDup.classList.remove('is-in');
      void this.revealDup.offsetWidth;
      this.revealDup.classList.add('is-in');
    } else {
      this.revealDup.textContent = '';
      this.revealDup.classList.remove('is-in');
    }
    this.revealNear.hidden = result.tier === 'secret';
    this.drawReveal(result.skinId);
  }

  /**
   * One shared staged reveal for every tier and every crate. Timing, cues,
   * haptic, glow and action delay are identical; only colour and name differ.
   * Single 5,100 ms, OPEN 10 5,400 ms. Tap skips.
   * Calm Play and Reduce Motion share the short 1,350 / 1,550 ms path.
   */
  private showStagedReveal(result: LootResult, count: 1 | 10, after: 'reveal' | 'summary'): void {
    this.clearTimers();
    this.secretPending = { result, count, after };
    this.showView('reveal');
    this.skipAction = () => this.finishSecretReveal('skip');
    this.revealCard.classList.add('is-revealing');
    this.revealCard.classList.toggle('is-secret', result.tier === 'secret');
    this.viewReveal.classList.add('is-secret-pending');
    this.viewReveal.classList.remove('is-secret-complete');
    this.revealActions.hidden = true;
    this.setRevealCard(result);

    const short = Boolean(this.state.reduceMotion || this.state.calm);
    const total = short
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

    if (short) {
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
    this.skipAction = null;
    for (const id of this.timers) window.clearTimeout(id);
    this.timers.clear();
    this.skip.hidden = true;
    this.closeBtn.hidden = false;
    const cue = (name: 'secret_close' | 'secret_skip'): void => {
      playCrateCue(this.cueSink(), { type: name });
    };
    this.viewReveal.dataset.secretStage = 'complete';
    this.viewReveal.classList.remove('is-secret-pending');
    this.viewReveal.classList.add('is-secret-complete');
    this.screen.querySelector('.card--loot')?.classList.remove('is-skipping');
    this.revealActions.hidden = false;
    this.revealName.style.transition = '';
    this.revealName.style.opacity = '';
    stopWave3Reveal();
    if (reason === 'skip') cue('secret_skip');
    else cue('secret_close');
    this.balance.textContent = formatNumber(this.state.balance);
    if (pending.after === 'summary') {
      this.showSummary();
    } else {
      this.playResultSound(pending.result);
      const active = document.activeElement as HTMLElement | null;
      const inActions = Boolean(active && this.revealActions.contains(active));
      if (!inActions) focusElement(byId<HTMLButtonElement>('btn-loot-reveal-done'));
    }
  }

  private drawReveal(skinId: string): void {
    const short = Boolean(this.state.reduceMotion || this.state.calm);
    if (this.secretPending && startWave3Reveal(this.revealCanvas, skinId, this.revealName, short)) {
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
      duplicate.className = 'loot-card__duplicate loot-dup-pill is-in';
      duplicate.textContent = dupText('loot.dupPill', result.refund);
      card.append(duplicate);
    } else {
      const fresh = document.createElement('small');
      fresh.className = 'loot-card__new';
      fresh.textContent = 'NEW';
      card.append(fresh);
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

  private playResultSound(_result: LootResult): void {
    playCrateCue(this.cueSink(), { type: 'secret-swell' });
  }

  /** Debug snapshot of the picker and secret timing for automated checks. */
  // DEV_TOOLS_START
  debugInfo(): Record<string, unknown> {
    return {
      crate: this.state.crate,
      filter: this.filter,
      sheetCrate: this.sheetCrate,
      previewSkin: this.previewSkinId,
      newSeen: { ...(this.state.newSeen ?? {}) },
      crates: CRATES.map((crate: CrateDef) => ({
        id: crate.id,
        name: crate.name,
        owned: crateSkins(crate.id).filter((skin) => this.state.owned.has(skin.id)).length,
        total: crateSkins(crate.id).length,
      })),
      needSparks: this.state.balance < LOOT_COST,
      secretTiming: { ...SECRET_REVEAL_TIMING },
      secretPending: Boolean(this.secretPending),
      skipVisible: !this.skip.hidden,
      bundle: {
        confirmOpen: !this.bundleConfirm.hidden,
        offer: this.bundleOffer ?? this.bundleCrate,
        revealVisible: !this.viewBundleReveal.hidden,
        summaryVisible: !this.viewBundleSummary.hidden,
        rows: this.bundleRevealList.children.length,
        static: this.bundleStatic,
        gapMs: BUNDLE_REVEAL_GAP_MS,
        summaryTotal: this.bundleSummary.dataset.total ?? '',
        summaryRefunds: this.bundleSummary.dataset.refunds ?? '',
      },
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
  // DEV_TOOLS_END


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
