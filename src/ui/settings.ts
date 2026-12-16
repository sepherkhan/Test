/**
 * Settings screen: sound effects + volume, music, ball speed, controls + handedness, screen shake,
 * reduce motion, haptics, the two-step reset-progress flow and the hidden DEV panel
 * (cheat codes, backup export and import) opened by tapping the version number 7 times.
 */

import { version as APP_VERSION } from '../../package.json';
import { encodeSaveCode, importSaveCode } from '../backupCode';
import { applyCheatCode, CHEAT_CODES } from '../cheats';
import { PRIVACY_POLICY_URL, TERMS_URL } from '../config/appLinks';
import { DEV_TOOLS_ENABLED } from '../config/flags';
import type { ControlsMode, ShakeMode } from '../game/save';
import { readBlockedNames, unblockName } from '../moderation';
import { t } from '../game/strings';

export interface SettingsView {
  sound: boolean;
  music: boolean;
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
  mute: boolean;
  calmPlay: boolean;
  softerFx: boolean;
  stillBg: boolean;
  steadyField: boolean;
  /** Show the Campaign-only note on Steady field (Infinite / outside a campaign level). */
  steadyNote: boolean;
}

export interface SettingsHandlers {
  onBack: () => void;
  onSound: (on: boolean) => void;
  onMusic: (on: boolean) => void;
  onVolume: (value: number) => void;
  onBallSpeed: (value: number) => void;
  onControls: (mode: ControlsMode) => void;
  onLeftHanded: (on: boolean) => void;
  onShake: (mode: ShakeMode) => void;
  onReduceMotion: (on: boolean) => void;
  onHaptics: (on: boolean) => void;
  onMute: (on: boolean) => void;
  onCalmPlay: (on: boolean) => void;
  onSofterFx: (on: boolean) => void;
  onStillBg: (on: boolean) => void;
  onSteadyField: (on: boolean) => void;
  /** Two-step reset: false = keep bought cosmetics, true = full reset. */
  onReset: (full: boolean) => void;
  /** A DEV cheat or a backup import changed saved data in storage; refresh live state. */
  onDataChanged: () => void;
}

interface CheatListEntry {
  code: string;
  description: string;
}

const CONTROL_HINTS: Record<ControlsMode, string> = {
  drag: 'Drag anywhere. Pads also show on touch; keyboard always works.',
  pads: 'Use the two on-screen pads. Field dragging is off; keyboard always works.',
  keys: 'Keyboard only (arrows or A / D). Touch pads and field dragging are off.',
};

/** Taps on the version number needed to reveal the DEV panel. */
const DEV_TAPS = 7;

type DevMessageState = '' | 'ok' | 'error' | 'warn';

function patternText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value instanceof RegExp) return value.source.replace(/^\^/, '').replace(/\$$/, '');
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

/**
 * Read CHEAT_CODES without assuming one exact shape: an array of entries, an array of
 * strings or a map of code -> description. Each entry may name its code/pattern field
 * code, example, pattern, match, trigger, input, value, label, name or id.
 */
function collectCheatCodes(raw: unknown): CheatListEntry[] {
  const source: unknown[] = [];
  if (Array.isArray(raw)) {
    source.push(...raw);
  } else if (raw && typeof raw === 'object') {
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof value === 'string') source.push({ code: key, description: value });
      else if (value && typeof value === 'object') {
        const rec = value as Record<string, unknown>;
        source.push({ ...rec, id: rec.id ?? key });
      }
    }
  }

  const out: CheatListEntry[] = [];
  const seen = new Set<string>();
  for (const item of source) {
    if (typeof item === 'string') {
      const code = item.trim();
      const key = code.toLowerCase();
      if (code && !seen.has(key)) {
        seen.add(key);
        out.push({ code, description: '' });
      }
      continue;
    }
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const codeRaw =
      rec.code ?? rec.example ?? rec.pattern ?? rec.match ?? rec.trigger ?? rec.input ?? rec.value ?? rec.label ?? rec.name ?? rec.id;
    const descRaw = rec.description ?? rec.desc ?? rec.text ?? rec.hint ?? rec.effect ?? rec.blurb ?? rec.note ?? rec.label ?? rec.name ?? '';
    const code = patternText(codeRaw).trim();
    const description = typeof descRaw === 'string' ? descRaw.trim() : patternText(descRaw).trim();
    const key = code.toLowerCase();
    if (!code || seen.has(key)) continue;
    seen.add(key);
    out.push({ code, description });
  }
  return out;
}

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
  private readonly inputMusic: HTMLInputElement;
  private readonly musicState: HTMLElement;
  private readonly inputVolume: HTMLInputElement;
  private readonly outputVolume: HTMLOutputElement;
  private readonly volumeWrap: HTMLElement;
  private readonly inputMute: HTMLInputElement;
  private readonly muteState: HTMLElement;
  private readonly inputCalmPlay: HTMLInputElement;
  private readonly calmState: HTMLElement;
  private readonly inputSofterFx: HTMLInputElement;
  private readonly softerState: HTMLElement;
  private readonly inputStillBg: HTMLInputElement;
  private readonly stillBgState: HTMLElement;
  private readonly inputSteadyField: HTMLInputElement;
  private readonly steadyState: HTMLElement;
  private readonly steadyNote: HTMLElement;
  private readonly calmRmNote: HTMLElement;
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

  // Hidden DEV panel.
  private readonly btnVersion: HTMLButtonElement;
  private readonly devPanel: HTMLElement;
  private readonly btnDevClose: HTMLButtonElement;
  private readonly devCheatInput: HTMLInputElement;
  private readonly btnDevApply: HTMLButtonElement;
  private readonly devCheatMsg: HTMLElement;
  private readonly devCodeList: HTMLElement;
  private readonly btnDevExport: HTMLButtonElement;
  private readonly devExportWrap: HTMLElement;
  private readonly devExportCode: HTMLTextAreaElement;
  private readonly btnDevCopy: HTMLButtonElement;
  private readonly devCopyMsg: HTMLElement;
  private readonly devImportInput: HTMLTextAreaElement;
  private readonly btnDevImport: HTMLButtonElement;
  private readonly devImportMsg: HTMLElement;
  private readonly linkPrivacy: HTMLAnchorElement;
  private readonly linkTerms: HTMLAnchorElement;
  private readonly blockedList: HTMLElement;
  private readonly blockedHint: HTMLElement;
  private versionTaps = 0;

  /** Confirm-input guard: time the confirm opened and the latest pointerdown before it. */
  private resetOpenedAt = 0;
  private lastPointerDownAt = 0;
  private resetGuardTimer = 0;

  constructor(handlers: SettingsHandlers) {
    this.handlers = handlers;
    this.inputSound = byId<HTMLInputElement>('set-sound');
    this.soundState = byId('settings-sound-state');
    this.inputMusic = byId<HTMLInputElement>('set-music');
    this.musicState = byId('settings-music-state');
    this.inputVolume = byId<HTMLInputElement>('set-volume');
    this.outputVolume = byId<HTMLOutputElement>('set-volume-value');
    this.volumeWrap = byId('settings-volume-wrap');
    this.inputMute = byId<HTMLInputElement>('set-mute');
    this.muteState = byId('settings-mute-state');
    this.inputCalmPlay = byId<HTMLInputElement>('set-calm-play');
    this.calmState = byId('settings-calm-state');
    this.inputSofterFx = byId<HTMLInputElement>('set-softer-fx');
    this.softerState = byId('settings-calm-softer-state');
    this.inputStillBg = byId<HTMLInputElement>('set-still-bg');
    this.stillBgState = byId('settings-calm-stillbg-state');
    this.inputSteadyField = byId<HTMLInputElement>('set-steady-field');
    this.steadyState = byId('settings-calm-steady-state');
    this.steadyNote = byId('settings-calm-steady-note');
    this.calmRmNote = byId('settings-calm-rm-note');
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

    this.btnVersion = byId<HTMLButtonElement>('btn-settings-version');
    this.devPanel = byId('dev-panel');
    this.btnDevClose = byId<HTMLButtonElement>('btn-dev-close');
    this.devCheatInput = byId<HTMLInputElement>('dev-cheat-input');
    this.btnDevApply = byId<HTMLButtonElement>('btn-dev-apply');
    this.devCheatMsg = byId('dev-cheat-msg');
    this.devCodeList = byId('dev-code-list');
    this.btnDevExport = byId<HTMLButtonElement>('btn-dev-export');
    this.devExportWrap = byId('dev-export-wrap');
    this.devExportCode = byId<HTMLTextAreaElement>('dev-export-code');
    this.btnDevCopy = byId<HTMLButtonElement>('btn-dev-copy');
    this.devCopyMsg = byId('dev-copy-msg');
    this.devImportInput = byId<HTMLTextAreaElement>('dev-import-input');
    this.btnDevImport = byId<HTMLButtonElement>('btn-dev-import');
    this.devImportMsg = byId('dev-import-msg');
    this.linkPrivacy = byId<HTMLAnchorElement>('link-privacy');
    this.linkTerms = byId<HTMLAnchorElement>('link-terms');
    this.blockedList = byId('blocked-list');
    this.blockedHint = byId('settings-blocked-hint');

    this.btnVersion.textContent = `v${APP_VERSION}`;
    this.btnVersion.setAttribute('aria-label', `Version ${APP_VERSION}`);
    this.linkPrivacy.href = PRIVACY_POLICY_URL;
    this.linkTerms.href = TERMS_URL;
    if (!DEV_TOOLS_ENABLED) this.devPanel.hidden = true;
    this.renderCodeList();
    this.renderBlocked();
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
    this.inputMusic.addEventListener('change', () => this.handlers.onMusic(this.inputMusic.checked), { signal });
    this.inputVolume.addEventListener(
      'input',
      () => {
        const value = Number(this.inputVolume.value);
        this.outputVolume.textContent = String(value);
        this.inputVolume.style.setProperty('--fill', `${value}%`);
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
    this.inputMute.addEventListener('change', () => this.handlers.onMute(this.inputMute.checked), { signal });
    this.inputCalmPlay.addEventListener('change', () => this.handlers.onCalmPlay(this.inputCalmPlay.checked), { signal });
    this.inputSofterFx.addEventListener('change', () => this.handlers.onSofterFx(this.inputSofterFx.checked), { signal });
    this.inputStillBg.addEventListener('change', () => this.handlers.onStillBg(this.inputStillBg.checked), { signal });
    this.inputSteadyField.addEventListener('change', () => this.handlers.onSteadyField(this.inputSteadyField.checked), { signal });

    // Hidden entry: 7 taps on the version number open the DEV panel.
    this.btnVersion.addEventListener('click', () => this.tapVersion(), { signal });
    this.btnDevClose.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        this.closeDev();
      },
      { signal },
    );

    // Cheat code.
    this.devCheatInput.addEventListener(
      'input',
      () => this.setDevMessage(this.devCheatMsg, '', ''),
      { signal },
    );
    this.devCheatInput.addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        this.applyCheat();
      },
      { signal },
    );
    this.btnDevApply.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        this.applyCheat();
      },
      { signal },
    );

    // Backup export, copy and import.
    this.btnDevExport.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        this.exportCode();
      },
      { signal },
    );
    this.btnDevCopy.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        void this.copyExportCode();
      },
      { signal },
    );
    this.devImportInput.addEventListener(
      'input',
      () => this.setDevMessage(this.devImportMsg, '', ''),
      { signal },
    );
    this.btnDevImport.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        this.importCode();
      },
      { signal },
    );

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

  /** Fresh open: hide any previous confirm/status/DEV panel and show current values. */
  open(view: SettingsView): void {
    this.closeResetConfirm();
    this.status.textContent = '';
    this.resetDev();
    this.setView(view);
    this.renderBlocked();
  }

  /** Update every control from the saved state (no events fire). */
  setView(view: SettingsView): void {
    this.inputSound.checked = view.sound;
    this.soundState.textContent = view.sound ? 'ON' : 'OFF';
    this.inputMusic.checked = view.music;
    this.musicState.textContent = view.music ? 'ON' : 'OFF';
    this.inputVolume.value = String(view.volume);
    this.inputVolume.style.setProperty('--fill', `${view.volume}%`);
    this.outputVolume.textContent = String(view.volume);
    this.inputBallSpeed.value = String(view.ballSpeed);
    this.outputBallSpeed.textContent = `${view.ballSpeed}%`;
    this.inputBallSpeed.setAttribute('aria-valuetext', `${view.ballSpeed}%`);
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
    const onText = t('common.on');
    const offText = t('common.off');
    this.inputMute.checked = view.mute;
    this.muteState.textContent = view.mute ? onText : offText;
    this.volumeWrap.classList.toggle('is-muted', view.mute);
    this.volumeWrap.setAttribute('aria-disabled', String(view.mute));
    this.inputCalmPlay.checked = view.calmPlay;
    this.calmState.textContent = view.calmPlay ? onText : offText;
    this.inputSofterFx.checked = view.softerFx;
    this.softerState.textContent = view.softerFx ? onText : offText;
    this.inputStillBg.checked = view.stillBg;
    this.stillBgState.textContent = view.stillBg ? onText : offText;
    this.inputSteadyField.checked = view.steadyField;
    this.steadyState.textContent = view.steadyField ? onText : offText;
    this.steadyNote.hidden = !view.steadyNote;
    this.calmRmNote.hidden = !view.reduceMotion;
    this.calmRmNote.textContent = `${t('calm.rm_note')} ${t('calm.rm_note', 'zh')}`;
  }

  // ------------------------------------------------------------------------
  // Hidden DEV panel
  // ------------------------------------------------------------------------

  private tapVersion(): void {
    if (!DEV_TOOLS_ENABLED) return;
    if (!this.devPanel.hidden) return;
    this.versionTaps += 1;
    if (this.versionTaps < DEV_TAPS) return;
    this.versionTaps = 0;
    this.devPanel.hidden = false;
    this.devCheatInput.value = '';
    this.setDevMessage(this.devCheatMsg, '', '');
    this.devPanel.scrollIntoView({ block: 'nearest' });
  }

  private closeDev(): void {
    this.devPanel.hidden = true;
    this.versionTaps = 0;
  }

  /** Fresh settings open: both the DEV panel and its fields start clean. */
  private resetDev(): void {
    this.closeDev();
    this.devCheatInput.value = '';
    this.devImportInput.value = '';
    this.devExportCode.value = '';
    this.devExportWrap.hidden = true;
    this.setDevMessage(this.devCheatMsg, '', '');
    this.setDevMessage(this.devCopyMsg, '', '');
    this.setDevMessage(this.devImportMsg, '', '');
  }

  private setDevMessage(el: HTMLElement, text: string, state: DevMessageState): void {
    el.textContent = text;
    if (state) el.dataset.state = state;
    else delete el.dataset.state;
  }

  /** Local block list with an UNBLOCK button per name. */
  private renderBlocked(): void {
    const names = readBlockedNames();
    this.blockedList.replaceChildren();
    this.blockedHint.textContent = names.length
      ? 'Blocked names are hidden from the leaderboard and Quick Match.'
      : 'No blocked players. Use BLOCK on a leaderboard row or Quick Match result.';
    for (const name of names) {
      const li = document.createElement('li');
      li.className = 'blocked-item';
      const label = document.createElement('span');
      label.className = 'blocked-item__name';
      label.textContent = name;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn--ghost btn--sm blocked-item__btn';
      btn.textContent = 'UNBLOCK';
      btn.addEventListener(
        'click',
        (e) => {
          e.preventDefault();
          unblockName(name);
          this.renderBlocked();
        },
        { signal: this.abort.signal },
      );
      li.append(label, btn);
      this.blockedList.appendChild(li);
    }
  }

  /** Show the available cheat codes from CHEAT_CODES so the owner can remember them. */
  private renderCodeList(): void {
    const entries = collectCheatCodes(CHEAT_CODES);
    this.devCodeList.textContent = '';
    if (entries.length === 0) {
      const li = document.createElement('li');
      li.className = 'dev-code dev-code--empty';
      li.textContent = 'No codes available.';
      this.devCodeList.appendChild(li);
      return;
    }
    for (const entry of entries) {
      const li = document.createElement('li');
      li.className = 'dev-code';
      const code = document.createElement('code');
      code.className = 'dev-code__code';
      code.textContent = entry.code;
      li.appendChild(code);
      if (entry.description) {
        const desc = document.createElement('span');
        desc.className = 'dev-code__desc';
        desc.textContent = entry.description;
        li.appendChild(desc);
      }
      this.devCodeList.appendChild(li);
    }
  }

  private applyCheat(): void {
    const raw = this.devCheatInput.value;
    let result: { ok: boolean; message: string };
    try {
      result = applyCheatCode(raw);
    } catch {
      result = { ok: false, message: 'Cheat code failed. Try again.' };
    }
    const ok = Boolean(result && result.ok);
    const message = String(result?.message ?? '').trim() || (ok ? 'Cheat applied.' : 'Code not recognized.');
    this.setDevMessage(this.devCheatMsg, message, ok ? 'ok' : 'error');
    if (ok) {
      this.devCheatInput.value = '';
      this.handlers.onDataChanged();
    }
  }

  private exportCode(): void {
    let code = '';
    try {
      code = encodeSaveCode();
    } catch {
      code = '';
    }
    if (!code) {
      this.devExportWrap.hidden = true;
      this.setDevMessage(this.devCopyMsg, 'Could not create a backup code.', 'error');
      return;
    }
    this.devExportCode.value = code;
    this.devExportWrap.hidden = false;
    this.setDevMessage(this.devCopyMsg, 'Backup code ready. Copy it and keep it safe.', 'ok');
    this.devExportWrap.scrollIntoView({ block: 'nearest' });
  }

  private async copyExportCode(): Promise<void> {
    const code = this.devExportCode.value;
    if (!code) {
      this.setDevMessage(this.devCopyMsg, 'Export a backup code first.', 'error');
      return;
    }
    let copied = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(code);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      // Clipboard API missing or blocked: copy through the selection fallback.
      try {
        this.devExportCode.focus();
        this.devExportCode.select();
        this.devExportCode.setSelectionRange(0, code.length);
        copied = typeof document.execCommand === 'function' && document.execCommand('copy');
      } catch {
        copied = false;
      }
    }
    if (copied) {
      this.setDevMessage(this.devCopyMsg, 'Code copied to clipboard.', 'ok');
    } else {
      // Last resort: select the code so the owner can copy it by hand.
      try {
        this.devExportCode.focus();
        this.devExportCode.select();
        this.devExportCode.setSelectionRange(0, code.length);
      } catch {
        /* Selection is best effort only. */
      }
      this.setDevMessage(
        this.devCopyMsg,
        'Clipboard unavailable. The code is selected — copy it manually.',
        'warn',
      );
    }
  }

  private importCode(): void {
    const raw = this.devImportInput.value;
    let result: { ok: boolean; message: string };
    try {
      result = importSaveCode(raw);
    } catch {
      result = { ok: false, message: 'Import failed. Check the code and try again.' };
    }
    const ok = Boolean(result && result.ok);
    const message = String(result?.message ?? '').trim() || (ok ? 'Save imported.' : 'Import failed.');
    this.setDevMessage(this.devImportMsg, message, ok ? 'ok' : 'error');
    if (ok) {
      this.devImportInput.value = '';
      this.handlers.onDataChanged();
    }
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
      : 'Progress reset. Campaign, name, achievements and badge progress cleared; sparks and bought skins kept. Settings kept.';
  }

  /** Accessible focus target when the confirm opens. */
  get confirmOpen(): boolean {
    return !this.resetConfirm.hidden;
  }
}
