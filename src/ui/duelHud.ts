/**
 * Duel presentation helpers and the shared power-up HUD controller.
 *
 * Pure helpers (formatEffectTimer, effectItemStates, scoreChipsState,
 * mechanicTagState) hold all formatting and icon-state logic so they can be
 * tested without a DOM. DuelPowerHud reuses pre-built DOM nodes and writes only
 * when a value changes, so the frame loop stays cheap.
 */

import { POWER, SHIELD } from '../game/config';
import { clamp } from '../game/math';
import type { QuickMechState } from '../game/quickMechanics';
import type { PowerKind, PowerSlot } from '../game/types';

export const POWER_SLOTS: readonly PowerSlot[] = ['slow', 'ghost', 'magnet', 'double', 'freeze'];
export const EFFECT_ORDER: readonly (PowerSlot | 'aegis')[] = ['slow', 'ghost', 'magnet', 'double', 'freeze', 'aegis'];

export const POWER_ICONS: Record<PowerKind, string> = {
  slow: '<circle cx="12" cy="13" r="7.5"/><path d="M12 9.2V13l2.6 1.7M9.5 2.5h5M12 2.5V5"/>',
  ghost:
    '<path d="M5 19v-8a7 7 0 0 1 14 0v8l-2.3-2-2.3 2-2.4-2-2.4 2-2.3-2Z"/><circle cx="9.3" cy="11" r="1"/><circle cx="14.7" cy="11" r="1"/>',
  magnet: '<path d="M5 4v8a7 7 0 0 0 14 0V4h-4v8a3 3 0 0 1-6 0V4Z"/>',
  double: '<path d="m6 18 5-9 2 3 3-5 2 11Z"/>',
  freeze:
    '<path d="M12 2.5v19M3.8 7.2l16.4 9.6M20.2 7.2 3.8 16.8M12 5.6 9.6 4M12 5.6 14.4 4M12 18.4 9.6 20M12 18.4l2.4 1.6M5 10.5 3.2 9.4M5 10.5l-.2-2.2M19 13.5l1.8 1.1M19 13.5l.2 2.2"/>',
  aegis:
    '<path d="M12 2.8 19 5.5V11c0 4.2-2.8 7.5-7 9.4C7.8 18.5 5 15.2 5 11V5.5L12 2.8Z"/><path d="M12 8v6M9 11h6"/>',
  bomb: '<circle cx="12" cy="14" r="6.5"/><path d="M15.5 6.5 19 3m-2 0h3v3"/>',
};

export const POWER_LABELS: Record<PowerKind, string> = {
  slow: 'SLOW-MO',
  ghost: 'GHOST',
  magnet: 'MAGNET',
  double: 'DOUBLE',
  freeze: 'FREEZE',
  aegis: 'AEGIS',
  bomb: 'BOMB',
};

export const POWER_DURATIONS: Record<PowerSlot, number> = {
  slow: POWER.slowDuration,
  ghost: POWER.ghostDuration,
  magnet: POWER.magnetDuration,
  double: POWER.doubleDuration,
  freeze: POWER.freezeDuration,
};

export interface EffectSource {
  powers: Record<PowerSlot, number>;
  shieldTime?: number;
  shieldCharges?: number;
}

export interface EffectItem {
  kind: PowerKind;
  active: boolean;
  remaining: number;
  duration: number;
  fraction: number;
  expiring: boolean;
  charge: number;
  icon: string;
  label: string;
}

/** Timer label: one decimal, rounded up so an active effect never reads 0.0s. */
export function formatEffectTimer(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  if (safe <= 0) return '0.0s';
  return `${(Math.ceil(safe * 10 - 1e-6) / 10).toFixed(1)}s`;
}

/** Active-state rows for the five timed effects plus the Aegis shield. */
export function effectItemStates(source: EffectSource | null | undefined): EffectItem[] {
  const powers = source?.powers;
  const shieldTime = source?.shieldTime && source.shieldTime > 0 ? source.shieldTime : 0;
  const charges = source?.shieldCharges && source.shieldCharges > 0 ? Math.floor(source.shieldCharges) : 0;
  const out: EffectItem[] = [];
  for (const kind of EFFECT_ORDER) {
    if (kind === 'aegis') {
      const duration = SHIELD.duration;
      out.push({
        kind,
        active: shieldTime > 0,
        remaining: shieldTime,
        duration,
        fraction: shieldTime > 0 ? clamp(shieldTime / duration, 0, 1) : 0,
        expiring: shieldTime > 0 && shieldTime <= POWER.warnSeconds,
        charge: shieldTime > 0 ? charges : 0,
        icon: POWER_ICONS[kind],
        label: POWER_LABELS[kind],
      });
      continue;
    }
    const slot = kind as PowerSlot;
    const duration = POWER_DURATIONS[slot];
    const remaining = powers && Number.isFinite(powers[slot]) ? Math.max(0, powers[slot]) : 0;
    out.push({
      kind,
      active: remaining > 0,
      remaining,
      duration,
      fraction: remaining > 0 ? clamp(remaining / duration, 0, 1) : 0,
      expiring: remaining > 0 && remaining <= POWER.warnSeconds,
      charge: 0,
      icon: POWER_ICONS[kind],
      label: POWER_LABELS[kind],
    });
  }
  return out;
}

export interface ScoreChipsState {
  double: boolean;
  multiplier: number;
  shield: boolean;
  shieldTime: number;
  shieldFraction: number;
  charge: number;
}

/** Compact score-area chips for Double Points and the Aegis shield. */
export function scoreChipsState(source: EffectSource | null | undefined): ScoreChipsState {
  const double = Boolean(source && source.powers && source.powers.double > 0);
  const shieldTime = source?.shieldTime && source.shieldTime > 0 ? source.shieldTime : 0;
  const charge = source?.shieldCharges && source.shieldCharges > 0 ? Math.floor(source.shieldCharges) : 0;
  return {
    double,
    multiplier: double ? POWER.doubleMultiplier : 1,
    shield: shieldTime > 0,
    shieldTime,
    shieldFraction: shieldTime > 0 ? clamp(shieldTime / SHIELD.duration, 0, 1) : 0,
    charge: shieldTime > 0 ? charge : 0,
  };
}

export interface MechanicTagState {
  visible: boolean;
  text: string;
  phase: 'warning' | 'active' | 'idle';
  urgent: boolean;
  progress: number;
  warnRemaining: number;
}

/** Short warning/tag for the current duel stage mechanic (campaign names). */
export function mechanicTagState(mech: QuickMechState | null | undefined): MechanicTagState {
  const event = mech?.event;
  if (!event || (mech.phase !== 'warning' && mech.phase !== 'active')) {
    return { visible: false, text: '', phase: 'idle', urgent: false, progress: 0, warnRemaining: 0 };
  }
  const phase = mech.phase;
  return {
    visible: true,
    text: event.banner,
    phase,
    urgent: phase === 'warning',
    progress: clamp(mech.progress, 0, 1),
    warnRemaining: Math.max(0, mech.warnRemaining),
  };
}

export interface DuelPowerHudRefs {
  row: HTMLElement;
  x2: HTMLElement;
  shield: HTMLElement;
  shieldTime: HTMLElement;
  shieldCharge: HTMLElement;
  shieldBar: HTMLElement;
  mechTag: HTMLElement;
  mechText: HTMLElement;
  mechBar: HTMLElement;
}

interface RowRefs {
  root: HTMLElement;
  time: HTMLElement;
  charge: HTMLElement;
  bar: HTMLElement;
}

/** DOM controller shared by DUEL A FRIEND and QUICK MATCH. */
export class DuelPowerHud {
  private readonly row: HTMLElement;
  private readonly x2: HTMLElement;
  private readonly shield: HTMLElement;
  private readonly shieldTimeEl: HTMLElement;
  private readonly shieldChargeEl: HTMLElement;
  private readonly shieldBarEl: HTMLElement;
  private readonly mechTag: HTMLElement;
  private readonly mechText: HTMLElement;
  private readonly mechBar: HTMLElement;
  private readonly items: Partial<Record<PowerKind, RowRefs>> = {};
  private readonly itemTimeTenths: Partial<Record<PowerKind, number>> = {};
  private readonly itemFracMilli: Partial<Record<PowerKind, number>> = {};
  private readonly itemOn: Partial<Record<PowerKind, boolean>> = {};
  private readonly itemWarn: Partial<Record<PowerKind, boolean>> = {};
  private readonly itemCharge: Partial<Record<PowerKind, number>> = {};
  private x2On = false;
  private shieldOn = false;
  private shieldWarn = false;
  private shieldTimeText = '';
  private shieldTimeTenths = -1;
  private shieldChargeText = '';
  private shieldCharge = -1;
  private shieldFracMilli = -1;
  private mechVisible = false;
  private mechPhase = '';
  private mechLabel = '';
  private mechBarPct = -1;

  constructor(refs: DuelPowerHudRefs) {
    this.row = refs.row;
    this.x2 = refs.x2;
    this.shield = refs.shield;
    this.shieldTimeEl = refs.shieldTime;
    this.shieldChargeEl = refs.shieldCharge;
    this.shieldBarEl = refs.shieldBar;
    this.mechTag = refs.mechTag;
    this.mechText = refs.mechText;
    this.mechBar = refs.mechBar;
    this.build();
  }

  private build(): void {
    const frag = document.createDocumentFragment();
    for (const kind of EFFECT_ORDER) {
      const el = document.createElement('span');
      el.className = `fx-pill fx-pill--${kind}`;
      el.dataset.kind = kind;
      el.setAttribute('aria-hidden', 'true');
      const icon = document.createElement('span');
      icon.className = 'fx-pill__icon';
      icon.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${POWER_ICONS[kind]}</svg>`;
      const time = document.createElement('span');
      time.className = 'fx-pill__time';
      const charge = document.createElement('span');
      charge.className = 'fx-pill__charge';
      const bar = document.createElement('span');
      bar.className = 'fx-pill__bar';
      const fill = document.createElement('i');
      bar.appendChild(fill);
      el.append(icon, time, charge, bar);
      frag.appendChild(el);
      this.items[kind] = { root: el, time, charge, bar: fill };
      this.itemTimeTenths[kind] = -1;
      this.itemFracMilli[kind] = -1;
      this.itemOn[kind] = false;
      this.itemWarn[kind] = false;
      this.itemCharge[kind] = -1;
    }
    this.row.replaceChildren(frag);
  }

  /**
   * Update all effect rows, score chips and the mechanic tag.
   * Allocation-free per frame: reads values directly and writes only on change.
   */
  update(source: EffectSource | null | undefined, mech: QuickMechState | null | undefined): void {
    const powers = source?.powers;
    const shieldTime = source?.shieldTime && source.shieldTime > 0 ? source.shieldTime : 0;
    const shieldCharges = source?.shieldCharges && source.shieldCharges > 0 ? Math.floor(source.shieldCharges) : 0;

    for (let i = 0; i < EFFECT_ORDER.length; i++) {
      const kind = EFFECT_ORDER[i];
      const refs = this.items[kind];
      if (!refs) continue;
      let remaining: number;
      let duration: number;
      let active: boolean;
      let charge = 0;
      if (kind === 'aegis') {
        duration = SHIELD.duration;
        remaining = shieldTime;
        active = shieldTime > 0;
        charge = active ? shieldCharges : 0;
      } else {
        duration = POWER_DURATIONS[kind];
        const raw = powers ? powers[kind] : 0;
        remaining = raw && Number.isFinite(raw) && raw > 0 ? raw : 0;
        active = remaining > 0;
      }
      if (this.itemOn[kind] !== active) {
        this.itemOn[kind] = active;
        refs.root.classList.toggle('is-on', active);
      }
      if (!active) {
        if (this.itemWarn[kind]) {
          this.itemWarn[kind] = false;
          refs.root.classList.remove('is-warn');
        }
        if (this.itemCharge[kind] !== 0) {
          this.itemCharge[kind] = 0;
          refs.charge.textContent = '';
        }
        continue;
      }
      const tenths = Math.ceil(remaining * 10 - 1e-6);
      if (this.itemTimeTenths[kind] !== tenths) {
        this.itemTimeTenths[kind] = tenths;
        refs.time.textContent = formatEffectTimer(remaining);
      }
      const frac = clamp(remaining / duration, 0, 1);
      const milli = Math.round(frac * 1000);
      if (this.itemFracMilli[kind] !== milli) {
        this.itemFracMilli[kind] = milli;
        refs.bar.style.transform = `scaleX(${(milli / 1000).toFixed(3)})`;
      }
      const expiring = remaining <= POWER.warnSeconds;
      if (this.itemWarn[kind] !== expiring) {
        this.itemWarn[kind] = expiring;
        refs.root.classList.toggle('is-warn', expiring);
      }
      const nextCharge = kind === 'aegis' ? charge : 0;
      if (this.itemCharge[kind] !== nextCharge) {
        this.itemCharge[kind] = nextCharge;
        refs.charge.textContent = nextCharge > 0 ? `+${nextCharge}` : '';
      }
    }

    const double = Boolean(powers && powers.double > 0);
    if (this.x2On !== double) {
      this.x2On = double;
      this.x2.hidden = !double;
      this.x2.classList.toggle('is-on', double);
    }
    const shield = shieldTime > 0;
    if (this.shieldOn !== shield) {
      this.shieldOn = shield;
      this.shield.hidden = !shield;
      this.shield.classList.toggle('is-on', shield);
      if (!shield) {
        this.shieldWarn = false;
        this.shield.classList.remove('is-warn');
      }
    }
    if (shield) {
      const tenths = Math.ceil(shieldTime * 10 - 1e-6);
      if (this.shieldTimeTenths !== tenths) {
        this.shieldTimeTenths = tenths;
        this.shieldTimeText = formatEffectTimer(shieldTime);
        this.shieldTimeEl.textContent = this.shieldTimeText;
      }
      const charge = shieldCharges;
      if (this.shieldCharge !== charge) {
        this.shieldCharge = charge;
        this.shieldChargeText = charge > 0 ? `+${charge}` : '';
        this.shieldChargeEl.textContent = this.shieldChargeText;
        this.shieldChargeEl.classList.toggle('is-on', charge > 0);
      }
      const milli = Math.round(clamp(shieldTime / SHIELD.duration, 0, 1) * 1000);
      if (this.shieldFracMilli !== milli) {
        this.shieldFracMilli = milli;
        this.shieldBarEl.style.transform = `scaleX(${(milli / 1000).toFixed(3)})`;
      }
      const warn = shieldTime <= POWER.warnSeconds;
      if (this.shieldWarn !== warn) {
        this.shieldWarn = warn;
        this.shield.classList.toggle('is-warn', warn);
      }
    }

    const event = mech?.event;
    const mechPhase = mech?.phase;
    const tagVisible = Boolean(event && (mechPhase === 'warning' || mechPhase === 'active'));
    if (this.mechVisible !== tagVisible) {
      this.mechVisible = tagVisible;
      this.mechTag.hidden = !tagVisible;
      this.mechTag.classList.toggle('is-on', tagVisible);
    }
    if (tagVisible && event && mech) {
      const phase = mechPhase === 'warning' ? 'warning' : 'active';
      if (this.mechPhase !== phase) {
        this.mechPhase = phase;
        this.mechTag.classList.toggle('is-warning', phase === 'warning');
        this.mechTag.classList.toggle('is-active', phase === 'active');
      }
      if (this.mechLabel !== event.banner) {
        this.mechLabel = event.banner;
        this.mechText.textContent = event.banner;
      }
      const pct = Math.round(clamp(mech.progress, 0, 1) * 100);
      if (this.mechBarPct !== pct) {
        this.mechBarPct = pct;
        this.mechBar.style.transform = `scaleX(${(pct / 100).toFixed(2)})`;
      }
    }
  }

  reset(): void {
    for (const kind of EFFECT_ORDER) {
      const refs = this.items[kind];
      if (!refs) continue;
      if (this.itemOn[kind]) {
        this.itemOn[kind] = false;
        refs.root.classList.remove('is-on');
      }
      if (this.itemWarn[kind]) {
        this.itemWarn[kind] = false;
        refs.root.classList.remove('is-warn');
      }
      if (this.itemTimeTenths[kind] !== -1) {
        this.itemTimeTenths[kind] = -1;
        refs.time.textContent = '';
      }
      if (this.itemFracMilli[kind] !== -1) {
        this.itemFracMilli[kind] = -1;
        refs.bar.style.transform = 'scaleX(0)';
      }
      if (this.itemCharge[kind] !== -1 && this.itemCharge[kind] !== 0) {
        this.itemCharge[kind] = 0;
        refs.charge.textContent = '';
      }
    }
    if (this.x2On) {
      this.x2On = false;
      this.x2.hidden = true;
      this.x2.classList.remove('is-on');
    }
    if (this.shieldOn) {
      this.shieldOn = false;
      this.shield.hidden = true;
      this.shield.classList.remove('is-on', 'is-warn');
      this.shieldWarn = false;
    }
    this.shieldTimeText = '';
    this.shieldTimeTenths = -1;
    this.shieldChargeText = '';
    this.shieldCharge = -1;
    this.shieldFracMilli = -1;
    this.shieldBarEl.style.transform = 'scaleX(0)';
    if (this.mechVisible) {
      this.mechVisible = false;
      this.mechTag.hidden = true;
      this.mechTag.classList.remove('is-on', 'is-warning', 'is-active');
      this.mechPhase = '';
      this.mechLabel = '';
      this.mechBarPct = -1;
      this.mechBar.style.transform = 'scaleX(0)';
    }
  }

  debugInfo(): Record<string, unknown> {
    const on: string[] = [];
    for (const kind of EFFECT_ORDER) if (this.itemOn[kind]) on.push(kind);
    return {
      effectsOn: on,
      x2: this.x2On,
      shield: this.shieldOn,
      shieldText: this.shieldTimeText,
      shieldCharge: this.shieldChargeText,
      mechVisible: this.mechVisible,
      mechLabel: this.mechLabel,
      mechPhase: this.mechPhase,
    };
  }
}
