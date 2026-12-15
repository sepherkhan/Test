/**
 * Settings screen: sound + volume, ball speed, controls + handedness, screen shake,
 * reduce motion, haptics and the two-step reset-progress flow.
 */

import type { ControlsMode, ShakeMode } from '../game/save';

export interface SettingsView {
  sound: boolean;
  volume: number;
  ballSpeed: number;
  controls: ControlsMode;
  leftHanded: boolean;
  shake: ShakeMode;
  /** Effective reduce-motion state (explicit choice or the system setting). */
  reduceMotion: boolean;
  /** True while the setting follows the system (no explicit choice yet). */
  reduceMotionAuto: boolean;
  haptics: boolean;
  hapticsSupported: boolean;
}

export interface SettingsHandlers {
  onBack: () => void;
  onSound: (on: boolean) => void;
  onVolume: (value: number) => void;
  onBallSpeed: (value: number) => void;
  onControls: (mode: ControlsMode) => void;
  onLeftHanded: (on: boolean) => void;
  onShake: (mode: ShakeMode) => void;
  onReduceMotion: (on: boolean) => void;
  onHaptics: (on: boolean) => void;
  /** Two-step reset: false = keep bought cosmetics, true = full reset. */
  onReset: (full: boolean) => void;
}

const CONTROL_HINTS: Record<ControlsMode, string> = {
  drag: 'Drag anywhere. Pads also show on touch; keyboard always works.',
  pads: 'Use the two on-screen pads. Field dragging is off; keyboard always works.',
  keys: 'Keyboard only (arrows or A / D). Touch pads and field dragging are off.',
};

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`NEON DODGE: missing element #${id}`);
  return el as T;
}

export class SettingsUI {
  private readonly abort = new AbortController();
  private readonly handlers: SettingsHandlers;

  private readonly inputSound: HTMLInputElement;
  private readonly soundState: HTMLElement;
  private readonly inputVolume: HTMLInputElement;
  private readonly outputVolume: HTMLOutputElement;
  private readonly inputBallSpeed: HTMLInputElement;
  private readonly outputBallSpeed: HTMLOutputElement;
  private readonly controlInputs: Record<ControlsMode, HTMLInputElement>;
  private readonly controlsHint: HTMLElement;
  private readonly inputLeftHanded: HTMLInputElement;
  private readonly shakeInputs: Record<ShakeMode, HTMLInputElement>;
  private readonly inputReduceMotion: HTMLInputElement;
  private readonly motionHint: HTMLElement;
  private readonly inputHaptics: HTMLInputElement;
  private readonly hapticsHint: HTMLElement;
  private readonly btnReset: HTMLButtonElement;
  private readonly resetConfirm: HTMLElement;
  private readonly resetTitle: HTMLElement;
  private readonly btnResetKeep: HTMLButtonElement;
  private readonly btnResetFull: HTMLButtonElement;
  private readonly btnResetCancel: HTMLButtonElement;
  private readonly status: HTMLElement;
  private readonly btnClose: HTMLButtonElement;
  /** Confirm-input guard: time the confirm opened and the latest pointerdown before it. */
  private resetOpenedAt = 0;
  private lastPointerDownAt = 0;
  private resetGuardTimer = 0;

  constructor(handlers: SettingsHandlers) {
    this.handlers = handlers;
    this.inputSound = byId<HTMLInputElement>('set-sound');
    this.soundState = byId('settings-sound-state');
    this.inputVolume = byId<HTMLInputElement>('set-volume');
    this.outputVolume = byId<HTMLOutputElement>('set-volume-value');
    this.inputBallSpeed = byId<HTMLInputElement>('set-ball-speed');
    this.outputBallSpeed = byId<HTMLOutputElement>('set-ball-speed-value');
    this.controlInputs = {
      drag: byId<HTMLInputElement>('set-controls-drag'),
      pads: byId<HTMLInputElement>('set-controls-pads'),
      keys: byId<HTMLInputElement>('set-controls-keys'),
    };
    this.controlsHint = byId('settings-controls-hint');
    this.inputLeftHanded = byId<HTMLInputElement>('set-left-handed');
    this.shakeInputs = {
      off: byId<HTMLInputElement>('set-shake-off'),
      low: byId<HTMLInputElement>('set-shake-low'),
      full: byId<HTMLInputElement>('set-shake-full'),
    };
    this.inputReduceMotion = byId<HTMLInputElement>('set-reduce-motion');
    this.motionHint = byId('settings-motion-hint');
    this.inputHaptics = byId<HTMLInputElement>('set-haptics');
    this.hapticsHint = byId('settings-haptics-hint');
    this.btnReset = byId<HTMLButtonElement>('btn-reset-progress');
    this.resetConfirm = byId('reset-confirm');
    this.resetTitle = byId('reset-confirm-title');
    this.btnResetKeep = byId<HTMLButtonElement>('btn-reset-keep');
    this.btnResetFull = byId<HTMLButtonElement>('btn-reset-full');
    this.btnResetCancel = byId<HTMLButtonElement>('btn-reset-cancel');
    this.status = byId('settings-status');
    this.btnClose = byId<HTMLButtonElement>('btn-settings-close');
    this.bind();
  }

  private bind(): void {
    const { signal } = this.abort;

    this.btnClose.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        this.btnClose.blur();
        this.handlers.onBack();
      },
      { signal },
    );
    byId<HTMLButtonElement>('btn-settings-back').addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        this.handlers.onBack();
      },
      { signal },
    );

    this.inputSound.addEventListener('change', () => this.handlers.onSound(this.inputSound.checked), { signal });
    this.inputVolume.addEventListener(
      'input',
      () => {
        const value = Number(this.inputVolume.value);
        this.outputVolume.textContent = String(value);
        this.handlers.onVolume(value);
      },
      { signal },
    );
    this.inputBallSpeed.addEventListener(
      'input',
      () => {
        const value = Number(this.inputBallSpeed.value);
        this.outputBallSpeed.textContent = `${value}%`;
        this.handlers.onBallSpeed(value);
      },
      { signal },
    );
    (Object.keys(this.controlInputs) as ControlsMode[]).forEach((mode) => {
      this.controlInputs[mode].addEventListener('change', () => {
        if (this.controlInputs[mode].checked) this.handlers.onControls(mode);
      }, { signal });
    });
    this.inputLeftHanded.addEventListener('change', () => this.handlers.onLeftHanded(this.inputLeftHanded.checked), { signal });
    (Object.keys(this.shakeInputs) as ShakeMode[]).forEach((mode) => {
      this.shakeInputs[mode].addEventListener('change', () => {
        if (this.shakeInputs[mode].checked) this.handlers.onShake(mode);
      }, { signal });
    });
    this.inputReduceMotion.addEventListener(
      'change',
      () => this.handlers.onReduceMotion(this.inputReduceMotion.checked),
      { signal },
    );
    this.inputHaptics.addEventListener('change', () => this.handlers.onHaptics(this.inputHaptics.checked), { signal });

    // Remember when the latest pointer press started so a click whose pointerdown predates the
    // confirm opening can never activate a reset choice.
    window.addEventListener(
      'pointerdown',
      () => {
        this.lastPointerDownAt = performance.now();
      },
      { capture: true, signal },
    );
    window.addEventListener(
      'pointercancel',
      () => {
        this.lastPointerDownAt = 0;
      },
      { capture: true, signal },
    );

    // While the 350 ms guard is active, ignore every pointer event inside the confirm.
    const blockGuardedPointer = (e: Event) => {
      if (this.resetConfirm.hidden) return;
      if (performance.now() - this.resetOpenedAt < 350) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
      }
    };
    for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click']) {
      this.resetConfirm.addEventListener(type, blockGuardedPointer, { capture: true, signal });
    }

    this.btnReset.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        this.btnReset.blur();
        this.openResetConfirm();
      },
      { signal },
    );
    this.btnResetKeep.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        if (!this.canConfirmReset(e)) return;
        this.btnResetKeep.blur();
        this.handlers.onReset(false);
      },
      { signal },
    );
    this.btnResetFull.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        if (!this.canConfirmReset(e)) return;
        this.btnResetFull.blur();
        this.handlers.onReset(true);
      },
      { signal },
    );
    this.btnResetCancel.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        if (!this.canConfirmReset(e)) return;
        this.closeResetConfirm();
        this.btnReset.focus();
      },
      { signal },
    );
  }

  destroy(): void {
    this.abort.abort();
  }

  /** Fresh open: hide any previous confirm/status and show current values. */
  open(view: SettingsView): void {
    this.closeResetConfirm();
    this.status.textContent = '';
    this.setView(view);
  }

  /** Update every control from the saved state (no events fire). */
  setView(view: SettingsView): void {
    this.inputSound.checked = view.sound;
    this.soundState.textContent = view.sound ? 'ON' : 'OFF';
    this.inputVolume.value = String(view.volume);
    this.outputVolume.textContent = String(view.volume);
    this.inputBallSpeed.value = String(view.ballSpeed);
    this.outputBallSpeed.textContent = `${view.ballSpeed}%`;
    for (const mode of Object.keys(this.controlInputs) as ControlsMode[]) {
      this.controlInputs[mode].checked = view.controls === mode;
    }
    this.controlsHint.textContent = CONTROL_HINTS[view.controls];
    this.inputLeftHanded.checked = view.leftHanded;
    for (const mode of Object.keys(this.shakeInputs) as ShakeMode[]) {
      this.shakeInputs[mode].checked = view.shake === mode;
    }
    this.inputReduceMotion.checked = view.reduceMotion;
    this.motionHint.textContent = view.reduceMotionAuto
      ? `Follows your device setting (currently ${view.reduceMotion ? 'ON' : 'OFF'}).`
      : view.reduceMotion
        ? 'Custom: ON (fades only, no shake or zoom).'
        : 'Custom: OFF (full motion; shake follows SCREEN SHAKE)';
    this.inputHaptics.disabled = !view.hapticsSupported;
    this.inputHaptics.checked = view.hapticsSupported ? view.haptics : false;
    this.hapticsHint.textContent = view.hapticsSupported
      ? view.haptics
        ? 'Small vibrations on hits.'
        : 'Vibrations are off.'
      : 'Not supported on this device.';
  }

  /** Ignore the new confirm buttons for 350 ms and any click pressed before it opened. */
  private canConfirmReset(event: MouseEvent): boolean {
    if (this.resetConfirm.hidden) return false;
    const now = performance.now();
    if (now - this.resetOpenedAt < 350) return false;
    if (event.detail > 0 && this.lastPointerDownAt > 0 && this.lastPointerDownAt < this.resetOpenedAt) return false;
    return true;
  }

  /** Two-step reset: the first tap only reveals the confirm choices. */
  private openResetConfirm(): void {
    this.resetOpenedAt = performance.now();
    this.resetConfirm.hidden = false;
    this.btnReset.hidden = true;
    this.resetConfirm.classList.add('is-guarded');
    window.clearTimeout(this.resetGuardTimer);
    this.resetGuardTimer = window.setTimeout(() => {
      this.resetGuardTimer = 0;
      this.resetConfirm.classList.remove('is-guarded');
    }, 350);
    this.status.textContent = '';
    this.resetTitle.focus();
    // Bring the two reset choices fully into view inside the scrolling settings body.
    this.resetConfirm.scrollIntoView({ block: 'nearest' });
  }

  closeResetConfirm(): void {
    window.clearTimeout(this.resetGuardTimer);
    this.resetGuardTimer = 0;
    this.resetConfirm.classList.remove('is-guarded');
    this.resetConfirm.hidden = true;
    this.btnReset.hidden = false;
  }

  /** Show the result after a reset and collapse the confirm. */
  showResetDone(full: boolean): void {
    this.closeResetConfirm();
    this.status.textContent = full
      ? 'Full reset complete. All progress and cosmetics cleared. Settings kept.'
      : 'Progress reset. Campaign, name, achievements and level-reward cosmetics cleared; sparks and bought skins kept. Settings kept.';
  }

  /** Accessible focus target when the confirm opens. */
  get confirmOpen(): boolean {
    return !this.resetConfirm.hidden;
  }
}
