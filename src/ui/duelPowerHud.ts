/**
 * DUEL POWER-UP HUD DOM (pass E).
 *
 * Shows only server snapshot values: no local countdown, no fake timer.
 * On 1,000 ms without a server update the strip shows WAITING and freezes
 * numbers. Calm Play keeps cues static; Reduce Motion steps the bar in 1 s
 * steps and never scales the trigger. No sound calls and no new save keys.
 */

import { t, type Locale } from '../game/strings';
import type {
  DuelPowerEffectJson,
  DuelPowerKindJson,
  DuelPowerStateJson,
} from '../net/duelPowerState';

export interface DuelPowerHudHandlers {
  onUse: () => void;
}

export interface DuelPowerRenderOptions {
  stale?: boolean;
  locale?: Locale;
}

export type DuelPowerLocale = Locale;

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`NEON DODGE: missing element #${id}`);
  return el as T;
}

/** Fill template variables in a power-up string. */
export function formatDuelPowerTemplate(template: string, vars: Record<string, string | number> = {}): string {
  let out = template;
  for (const [key, value] of Object.entries(vars)) {
    out = out.split(`{${key}}`).join(String(value));
  }
  return out;
}

/** Localized power-up name: SHIELD / 护盾, etc. */
export function duelPowerLabel(kind: string, locale: Locale = 'en'): string {
  return t(`pu.${kind}`, locale);
}

/** Localized cooldown/number label: `{n}s` / `{n}秒`. */
export function duelPowerSeconds(n: number, locale: Locale = 'en'): string {
  const safe = Math.max(0, Math.ceil(Number.isFinite(n) ? n : 0));
  return formatDuelPowerTemplate(t('pu.cooldown', locale), { n: safe });
}

/** Localized opponent cue label with the active power-up name. */
export function duelPowerFoeLabel(kind: string, locale: Locale = 'en'): string {
  return formatDuelPowerTemplate(t('pu.foeActive', locale), { name: duelPowerLabel(kind, locale) });
}

/** Localized next-slot countdown: NEXT IN {n}s / 下一个 {n}秒. */
export function duelPowerNextInLabel(seconds: number, locale: Locale = 'en'): string {
  const safe = Math.max(0, Math.ceil(Number.isFinite(seconds) ? seconds : 0));
  return formatDuelPowerTemplate(t('pu.nextIn', locale), { n: safe });
}

/** Reduce Motion bar: jump in whole 1 s steps instead of sweeping. */
export function duelPowerBarFraction(effect: DuelPowerEffectJson | null, reduceMotion: boolean): number {
  if (!effect) return 0;
  const raw = Math.max(0, Math.min(1, Number.isFinite(effect.fraction) ? effect.fraction : 0));
  if (!reduceMotion) return raw;
  const totalSec = Math.max(1, Math.ceil(effect.durationMs / 1000));
  const leftSec = Math.max(0, Math.ceil(effect.remainingMs / 1000));
  return Math.max(0, Math.min(1, leftSec / totalSec));
}

export class DuelPowerHudUI {
  private readonly abort = new AbortController();
  private readonly handlers: DuelPowerHudHandlers;

  private readonly root: HTMLElement;
  private readonly nameEl: HTMLElement;
  private readonly statusEl: HTMLElement;
  private readonly hintEl: HTMLElement;
  private readonly nextEl: HTMLElement;
  private readonly nextLabel: HTMLElement;
  private readonly nextName: HTMLElement;
  private readonly nextTime: HTMLElement;
  private readonly foeEl: HTMLElement;
  private readonly foeDot: HTMLElement;
  private readonly foeLabel: HTMLElement;
  private readonly foeTime: HTMLElement;
  private readonly activeBar: HTMLElement;
  private readonly trigger: HTMLButtonElement;
  private readonly triggerFill: HTMLElement;
  private readonly triggerLabel: HTMLElement;
  private readonly triggerTime: HTMLElement;
  private readonly edge: HTMLElement;

  private state: DuelPowerStateJson | null = null;
  private stale = false;
  private visible = false;
  private locale: Locale = 'en';
  private disabled = true;

  constructor(handlers: DuelPowerHudHandlers) {
    this.handlers = handlers;
    this.root = byId('duel-pu-hud');
    this.nameEl = byId('duel-pu-name');
    this.statusEl = byId('duel-pu-status');
    this.hintEl = byId('duel-pu-hint');
    this.nextEl = byId('duel-pu-next');
    this.nextLabel = byId('duel-pu-next-label');
    this.nextName = byId('duel-pu-next-name');
    this.nextTime = byId('duel-pu-next-time');
    this.foeEl = byId('duel-pu-foe');
    this.foeDot = byId('duel-pu-foe-dot');
    this.foeLabel = byId('duel-pu-foe-label');
    this.foeTime = byId('duel-pu-foe-time');
    this.activeBar = byId('duel-pu-activebar');
    this.trigger = byId<HTMLButtonElement>('btn-duel-pu');
    this.triggerFill = byId('btn-duel-pu-fill');
    this.triggerLabel = byId('btn-duel-pu-label');
    this.triggerTime = byId('btn-duel-pu-time');
    this.edge = byId('duel-pu-edge');
    this.trigger.addEventListener(
      'click',
      (event) => {
        event.preventDefault();
        this.trigger.blur();
        if (this.disabled) return;
        this.handlers.onUse();
      },
      { signal: this.abort.signal },
    );
  }

  destroy(): void {
    this.abort.abort();
  }

  setLocale(locale: Locale): void {
    this.locale = locale;
    if (this.state) this.render(this.state, { stale: this.stale, locale });
  }

  show(): void {
    this.visible = true;
    this.root.hidden = false;
    this.trigger.hidden = false;
    if (!this.state) {
      this.root.dataset.power = 'shield';
      this.trigger.dataset.power = 'shield';
      this.nameEl.textContent = duelPowerLabel('shield', this.locale);
      this.statusEl.textContent = t('pu.waiting', this.locale);
      this.hintEl.textContent = '';
      this.triggerLabel.textContent = duelPowerLabel('shield', this.locale);
      this.triggerTime.textContent = '';
      this.setDisabled(true);
    }
  }

  hide(): void {
    this.visible = false;
    this.state = null;
    this.stale = false;
    this.root.hidden = true;
    this.trigger.hidden = true;
    this.activeBar.hidden = true;
    this.foeEl.hidden = true;
    this.edge.hidden = true;
    this.setDisabled(true);
  }

  isVisible(): boolean {
    return this.visible;
  }

  private reduceMotion(): boolean {
    const app = typeof document !== 'undefined' ? document.getElementById('app') : null;
    if (app && app.dataset.reduceMotion === 'true') return true;
    try {
      if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      }
    } catch {
      /* ignore */
    }
    return false;
  }

  private setDisabled(disabled: boolean): void {
    this.disabled = disabled;
    this.trigger.disabled = disabled;
    this.trigger.classList.toggle('is-disabled', disabled);
    this.trigger.setAttribute('aria-disabled', disabled ? 'true' : 'false');
  }

  private setPower(el: HTMLElement, kind: DuelPowerKindJson | string): void {
    if (el.dataset.power !== kind) el.dataset.power = kind;
  }

  /** Render one server snapshot. When stale, numbers stay at the frozen server state. */
  render(state: DuelPowerStateJson, options: DuelPowerRenderOptions = {}): void {
    if (!this.visible) this.show();
    this.state = state;
    const locale = options.locale ?? this.locale;
    this.locale = locale;
    this.stale = Boolean(options.stale);

    const current = state.currentSlot;
    const next = state.nextSlot;
    const own = state.own;
    const foe = state.opponent;
    const currentKind = (current?.kind ?? 'shield') as DuelPowerKindJson;
    this.setPower(this.root, currentKind);
    this.setPower(this.trigger, currentKind);

    const status = this.stale
      ? t('pu.waiting', locale)
      : own.effect
        ? t('pu.active', locale)
        : own.status === 'ready' || own.canUse
          ? t('pu.ready', locale)
          : own.status === 'cooldown' || own.cooldownMs > 0
            ? duelPowerSeconds(own.cooldownSec || own.cooldownMs / 1000, locale)
            : own.status === 'pending'
              ? duelPowerSeconds(own.slotCountdownSec, locale)
              : t('pu.tapUse', locale);

    this.nameEl.textContent = duelPowerLabel(currentKind, locale);
    this.statusEl.textContent = status;
    this.hintEl.textContent = this.stale ? '' : own.effect ? '' : t('pu.tapUse', locale);
    this.hintEl.hidden = this.hintEl.textContent === '';

    // Next slot block uses only server snapshot numbers (frozen while WAITING).
    if (next) {
      this.nextEl.hidden = false;
      this.nextLabel.textContent = t('pu.next', locale);
      this.nextName.textContent = duelPowerLabel(next.kind, locale);
      const nextSec = next.countdownSec ?? state.nextCountdownSec ?? 0;
      this.nextTime.textContent = duelPowerNextInLabel(nextSec, locale);
    } else {
      this.nextEl.hidden = true;
      this.nextTime.textContent = '';
    }

    // Own active bar: solid 4 px bar under the strip, length = time left / duration.
    if (own.effect) {
      this.activeBar.hidden = false;
      this.setPower(this.activeBar, own.effect.kind);
      const fraction = duelPowerBarFraction(own.effect, this.reduceMotion());
      this.activeBar.style.setProperty('--pu-bar', fraction.toFixed(4));
    } else {
      this.activeBar.hidden = true;
      this.activeBar.style.setProperty('--pu-bar', '0');
    }

    // Trigger button: colour border, 2 px active ring, bottom-up cooldown fill.
    const effect = own.effect;
    if (effect) {
      this.trigger.classList.add('is-active');
      this.trigger.style.setProperty('--pu-effect-color', effect.color);
    } else {
      this.trigger.classList.remove('is-active');
      this.trigger.style.removeProperty('--pu-effect-color');
    }
    this.triggerLabel.textContent = duelPowerLabel(currentKind, locale);
    this.trigger.setAttribute('aria-label', `${t('pu.tapUse', locale)} ${duelPowerLabel(currentKind, locale)}`);

    let fill = 0;
    let timeText = '';
    let stateName = 'ready';
    if (own.effect) {
      stateName = 'active';
      fill = duelPowerBarFraction(own.effect, this.reduceMotion());
    } else if (own.cooldownMs > 0) {
      stateName = 'cooldown';
      // Fill rises from the bottom to the top as the cooldown recovers.
      fill = Math.max(0, Math.min(1, Number.isFinite(own.cooldownFraction) ? own.cooldownFraction : 0));
      timeText = duelPowerSeconds(own.cooldownSec || own.cooldownMs / 1000, locale);
    } else if (own.status === 'pending' && own.slotTimeLeftMs > 0) {
      stateName = 'pending';
      fill = 0;
      timeText = duelPowerSeconds(own.slotCountdownSec, locale);
    } else if (own.usedThisSlot && !own.effect) {
      stateName = 'used';
      fill = 0;
    }
    if (this.stale) stateName = 'waiting';
    this.trigger.dataset.state = stateName;
    this.trigger.style.setProperty('--pu-fill', fill.toFixed(4));
    this.triggerFill.style.height = `${fill * 100}%`;
    // Frozen numbers stay visible in WAITING; only the status changes.
    this.triggerTime.textContent = timeText;
    this.setDisabled(this.stale || !own.canUse);

    // Enemy cue: 28 px dot, label and server-time left, plus a 2 px edge bar.
    const foeEffect = foe?.effect ?? null;
    if (foeEffect) {
      this.foeEl.hidden = false;
      this.setPower(this.foeEl, foeEffect.kind);
      this.setPower(this.foeDot, foeEffect.kind);
      this.foeLabel.textContent = duelPowerFoeLabel(foeEffect.kind, locale);
      this.foeTime.textContent = duelPowerSeconds(foeEffect.remainingMs / 1000, locale);
      this.edge.hidden = false;
      this.setPower(this.edge, foeEffect.kind);
    } else {
      this.foeEl.hidden = true;
      this.foeLabel.textContent = '';
      this.foeTime.textContent = '';
      this.edge.hidden = true;
    }
  }

  // DEV_TOOLS_START
  debugInfo(): Record<string, unknown> {
    return {
      visible: this.visible && !this.root.hidden,
      stale: this.stale,
      disabled: this.disabled,
      power: this.root.dataset.power ?? '',
      name: this.nameEl.textContent ?? '',
      status: this.statusEl.textContent ?? '',
      hint: this.hintEl.textContent ?? '',
      nextLabel: this.nextLabel.textContent ?? '',
      nextName: this.nextName.textContent ?? '',
      nextTime: this.nextTime.textContent ?? '',
      triggerState: this.trigger.dataset.state ?? '',
      triggerLabel: this.triggerLabel.textContent ?? '',
      triggerTime: this.triggerTime.textContent ?? '',
      triggerFill: this.trigger.dataset.state === 'cooldown' ? this.trigger.style.getPropertyValue('--pu-fill') : '',
      activeVisible: !this.activeBar.hidden,
      activeFraction: this.activeBar.style.getPropertyValue('--pu-bar'),
      foeVisible: !this.foeEl.hidden,
      foeLabel: this.foeLabel.textContent ?? '',
      foeTime: this.foeTime.textContent ?? '',
      foePower: this.foeEl.dataset.power ?? '',
      edgeVisible: !this.edge.hidden,
      edgePower: this.edge.dataset.power ?? '',
      serverNow: this.state?.serverNow ?? null,
      canUse: this.state?.own.canUse ?? false,
    };
  }
  // DEV_TOOLS_END

}
