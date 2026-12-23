/**
 * Duel UI: screens, HUD, action bar and pause card for 1v1 WITH A FRIEND.
 * All buttons live in the HUD strip or the bottom action bar (off the playfield).
 * The action bar is inert during a live run and locked for 0.4 s after a run ends.
 */

import { DUEL_TARGET_MAX, duelSeconds } from '../game/duelCode';
import { clamp } from '../game/math';
import type { DuelRole } from '../game/duelSim';
import { focusElement } from './a11y';

export type DuelViewName =
  | 'start'
  | 'challenge'
  | 'setter-result'
  | 'run'
  | 'paused'
  | 'win'
  | 'loss'
  | 'draw'
  | 'bad';

export interface DuelUIHandlers {
  onBack: () => void;
  onStartMine: () => void;
  onOpenCode: (text: string) => void;
  onCopyLink: () => void;
  onShare: () => void;
  onTryOnIpad: () => void;
  onNewField: () => void;
  onChallengeStart: () => void;
  onMyOwnDuel: () => void;
  onSendBack: () => void;
  onCopyResult: () => void;
  onPlaySolo: () => void;
  onRetry: () => void;
  onBadBack: () => void;
  onPause: () => void;
  onResume: () => void;
  onGiveUp: () => void;
}

export interface DuelSetterView {
  centis: number;
  code: string | null;
  link: string;
  shareAvailable: boolean;
  maxReached: boolean;
}

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`NEON DODGE: missing element #${id}`);
  return el as T;
}

export class DuelUI {
  private readonly abort = new AbortController();
  private readonly handlers: DuelUIHandlers;

  private readonly screen: HTMLElement;
  private readonly hud: HTMLElement;
  private readonly hudTag: HTMLElement;
  private readonly hudScoreline: HTMLElement;
  private readonly hudYou: HTMLElement;
  private readonly hudTarget: HTMLElement;
  private readonly hudMax: HTMLElement;
  private readonly hudBar: HTMLElement;
  private readonly hudFill: HTMLElement;
  private readonly btnMenu: HTMLButtonElement;
  private readonly btnPause: HTMLButtonElement;
  private readonly playfield: HTMLElement;
  private readonly actionbar: HTMLElement;

  private readonly panelStart: HTMLElement;
  private readonly panelChallenge: HTMLElement;
  private readonly panelSetter: HTMLElement;
  private readonly panelWin: HTMLElement;
  private readonly panelLoss: HTMLElement;
  private readonly panelDraw: HTMLElement;
  private readonly panelBad: HTMLElement;

  private readonly challengeLine: HTMLElement;
  private readonly challengeTarget: HTMLElement;
  private readonly setterTitle: HTMLElement;
  private readonly setterSub: HTMLElement;
  private readonly codeBox: HTMLElement;
  private readonly codeValue: HTMLElement;
  private readonly linkValue: HTMLElement;
  private readonly shortMsg: HTMLElement;
  private readonly maxMsg: HTMLElement;
  private readonly winLine: HTMLElement;
  private readonly lossLine: HTMLElement;
  private readonly drawLine: HTMLElement;
  private readonly badMsg: HTMLElement;

  private readonly beaten: HTMLElement;
  private readonly countdown: HTMLElement;
  private readonly pauseCard: HTMLElement;
  private readonly copyStatus: HTMLElement;

  private readonly codeForm: HTMLFormElement;
  private readonly codeInput: HTMLInputElement;
  private readonly actionsStart: HTMLElement;
  private readonly actionsSetter: HTMLElement;
  private readonly actionsChallenge: HTMLElement;
  private readonly actionsWin: HTMLElement;
  private readonly actionsEnd: HTMLElement;
  private readonly actionsBad: HTMLElement;
  private readonly btnCopyLink: HTMLButtonElement;
  private readonly btnShare: HTMLButtonElement;
  private readonly btnIpad: HTMLButtonElement;
  private readonly btnShortRetry: HTMLButtonElement;
  private readonly btnNewField: HTMLButtonElement;
  private readonly actionButtons: HTMLButtonElement[];

  private view: DuelViewName = 'start';
  private countdownLabel: string | null = null;
  private lockActive = false;
  private countRaf = 0;
  private copyStatusText = '';

  // Palm / second-finger guard for the pause button.
  private readonly activeTouches = new Set<number>();
  private suppressPauseClick = false;
  private suppressTimer = 0;

  constructor(handlers: DuelUIHandlers) {
    this.handlers = handlers;

    this.screen = byId('screen-duel');
    this.hud = byId('duel-hud');
    this.hudTag = byId('duel-hud-tag');
    this.hudScoreline = byId('duel-hud-scoreline');
    this.hudYou = byId('duel-hud-you');
    this.hudTarget = byId('duel-hud-target');
    this.hudMax = byId('duel-hud-max');
    this.hudBar = byId('duel-hud-bar');
    this.hudFill = byId('duel-hud-fill');
    this.btnMenu = byId<HTMLButtonElement>('btn-duel-menu');
    this.btnPause = byId<HTMLButtonElement>('btn-duel-pause');
    this.playfield = byId('duel-playfield');
    this.actionbar = byId('duel-actionbar');

    this.panelStart = byId('duel-panel-start');
    this.panelChallenge = byId('duel-panel-challenge');
    this.panelSetter = byId('duel-panel-setter');
    this.panelWin = byId('duel-panel-win');
    this.panelLoss = byId('duel-panel-loss');
    this.panelDraw = byId('duel-panel-draw');
    this.panelBad = byId('duel-panel-bad');

    this.challengeLine = byId('duel-challenge-line');
    this.challengeTarget = byId('duel-challenge-target');
    this.setterTitle = byId('duel-setter-title');
    this.setterSub = byId('duel-setter-sub');
    this.codeBox = byId('duel-code-box');
    this.codeValue = byId('duel-code');
    this.linkValue = byId('duel-link');
    this.shortMsg = byId('duel-short-msg');
    this.maxMsg = byId('duel-max-msg');
    this.winLine = byId('duel-win-line');
    this.lossLine = byId('duel-loss-line');
    this.drawLine = byId('duel-draw-line');
    this.badMsg = byId('duel-bad-msg');

    this.beaten = byId('duel-beaten');
    this.countdown = byId('duel-countdown');
    this.pauseCard = byId('duel-pause-card');
    this.copyStatus = byId('duel-copy-status');

    this.codeForm = byId<HTMLFormElement>('duel-code-form');
    this.codeInput = byId<HTMLInputElement>('duel-code-input');
    this.actionsStart = byId('duel-actions-start');
    this.actionsSetter = byId('duel-actions-setter');
    this.actionsChallenge = byId('duel-actions-challenge');
    this.actionsWin = byId('duel-actions-win');
    this.actionsEnd = byId('duel-actions-end');
    this.actionsBad = byId('duel-actions-bad');
    this.btnCopyLink = byId<HTMLButtonElement>('btn-duel-copy-link');
    this.btnShare = byId<HTMLButtonElement>('btn-duel-share');
    this.btnIpad = byId<HTMLButtonElement>('btn-duel-ipad');
    this.btnShortRetry = byId<HTMLButtonElement>('btn-duel-short-retry');
    this.btnNewField = byId<HTMLButtonElement>('btn-duel-newfield');
    this.actionButtons = Array.from(this.actionbar.querySelectorAll<HTMLButtonElement>('button'));

    this.bind();
  }

  private bind(): void {
    const { signal } = this.abort;
    const wire = (id: string, fn: () => void) => {
      const btn = byId<HTMLButtonElement>(id);
      btn.addEventListener(
        'click',
        (e) => {
          e.preventDefault();
          btn.blur();
          if (this.lockActive) return;
          fn();
        },
        { signal },
      );
    };

    this.codeForm.addEventListener(
      'submit',
      (e) => {
        e.preventDefault();
        if (this.lockActive) return;
        this.handlers.onOpenCode(this.codeInput.value);
      },
      { signal },
    );
    this.codeInput.addEventListener(
      'input',
      () => {
        this.copyStatus.textContent = '';
        this.copyStatusText = '';
      },
      { signal },
    );

    // HUD buttons are not part of the 0.4 s action-bar lock.
    this.btnMenu.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        this.btnMenu.blur();
        this.handlers.onBack();
      },
      { signal },
    );
    this.btnPause.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        this.btnPause.blur();
        if (this.suppressPauseClick) {
          this.suppressPauseClick = false;
          return;
        }
        this.handlers.onPause();
      },
      { signal },
    );
    // A second finger or palm on the pause button while another touch is active is ignored.
    this.btnPause.addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType !== 'touch') return;
        if (this.activeTouches.size > 1) {
          this.suppressPauseClick = true;
          window.clearTimeout(this.suppressTimer);
          this.suppressTimer = window.setTimeout(() => {
            this.suppressPauseClick = false;
          }, 700);
        }
      },
      { signal },
    );
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType === 'touch') this.activeTouches.add(e.pointerId);
      },
      { signal, capture: true, passive: true },
    );
    const dropTouch = (e: PointerEvent) => {
      this.activeTouches.delete(e.pointerId);
    };
    window.addEventListener('pointerup', dropTouch, { signal, capture: true, passive: true });
    window.addEventListener('pointercancel', dropTouch, { signal, capture: true, passive: true });

    wire('btn-duel-start', () => this.handlers.onStartMine());
    wire('btn-duel-copy-link', () => this.handlers.onCopyLink());
    wire('btn-duel-share', () => this.handlers.onShare());
    wire('btn-duel-ipad', () => this.handlers.onTryOnIpad());
    wire('btn-duel-newfield', () => this.handlers.onNewField());
    wire('btn-duel-short-retry', () => this.handlers.onRetry());
    wire('btn-duel-challenge-start', () => this.handlers.onChallengeStart());
    wire('btn-duel-challenge-own', () => this.handlers.onMyOwnDuel());
    wire('btn-duel-sendback', () => this.handlers.onSendBack());
    wire('btn-duel-copy-result-win', () => this.handlers.onCopyResult());
    wire('btn-duel-play-solo', () => this.handlers.onPlaySolo());
    wire('btn-duel-retry', () => this.handlers.onRetry());
    wire('btn-duel-copy-result-end', () => this.handlers.onCopyResult());
    wire('btn-duel-bad-back', () => this.handlers.onBadBack());
    wire('btn-duel-resume', () => this.handlers.onResume());
    wire('btn-duel-giveup', () => this.handlers.onGiveUp());

    // Ignore any direct action-bar activation during the 0.4 s lock.
    this.actionbar.addEventListener(
      'click',
      (e) => {
        if (this.lockActive) {
          e.preventDefault();
          e.stopPropagation();
        }
      },
      { signal, capture: true },
    );
  }

  destroy(): void {
    this.abort.abort();
    cancelAnimationFrame(this.countRaf);
    window.clearTimeout(this.suppressTimer);
  }

  shareSupported(): boolean {
    return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  }

  /** Playfield band rect in CSS pixels (for layout checks and canvas mapping). */
  fieldRect(): { x: number; y: number; w: number; h: number } {
    const r = this.playfield.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  }

  clearCodeInput(): void {
    this.codeInput.value = '';
  }

  setCopiedStatus(text: string): void {
    this.copyStatusText = text;
    this.copyStatus.textContent = text;
  }

  /** Action bar touch lock: all action-bar buttons are disabled for 0.4 s after a run ends. */
  setActionLock(locked: boolean): void {
    this.lockActive = locked;
    this.actionbar.classList.toggle('is-locked', locked);
    for (const btn of this.actionButtons) {
      btn.disabled = locked;
      if (locked) btn.setAttribute('aria-disabled', 'true');
      else btn.removeAttribute('aria-disabled');
    }
  }

  private setHudTag(text: string, visible = true): void {
    this.hudTag.textContent = text;
    this.hudTag.hidden = !visible;
  }

  private hidePanels(): void {
    this.panelStart.hidden = true;
    this.panelChallenge.hidden = true;
    this.panelSetter.hidden = true;
    this.panelWin.hidden = true;
    this.panelLoss.hidden = true;
    this.panelDraw.hidden = true;
    this.panelBad.hidden = true;
  }

  private hideActions(): void {
    this.codeForm.hidden = true;
    this.actionsStart.hidden = true;
    this.actionsSetter.hidden = true;
    this.actionsChallenge.hidden = true;
    this.actionsWin.hidden = true;
    this.actionsEnd.hidden = true;
    this.actionsBad.hidden = true;
  }

  private resetTransient(): void {
    this.cancelCountUp();
    this.showBeaten(false);
    this.setCountdown(null);
    this.pauseCard.hidden = true;
    this.hudMax.hidden = true;
    this.copyStatus.textContent = '';
    this.copyStatusText = '';
    this.screen.classList.remove('is-result');
    this.actionbar.classList.remove('is-inert');
    this.actionbar.inert = false;
  }

  private showOnlyAction(group: HTMLElement): void {
    this.hideActions();
    group.hidden = false;
  }

  /** Move focus to the visible panel heading after a result/panel replaces the run. */
  private focusPanelHeading(panel: HTMLElement): void {
    const heading = panel.querySelector<HTMLElement>('h2');
    if (!heading) return;
    if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
    focusElement(heading);
  }

  showStart(): void {
    this.resetTransient();
    this.view = 'start';
    this.hidePanels();
    this.panelStart.hidden = false;
    this.setHudTag('DUEL A FRIEND');
    this.hudScoreline.hidden = true;
    this.hudTarget.hidden = true;
    this.hudYou.hidden = true;
    this.hudBar.hidden = true;
    this.btnMenu.hidden = false;
    this.btnPause.hidden = true;
    this.showOnlyAction(this.actionsStart);
    this.codeForm.hidden = false;
    this.actionbar.inert = false;
    this.focusPanelHeading(this.panelStart);
  }

  showChallenge(seed: number, targetCs: number): void {
    void seed;
    this.resetTransient();
    this.view = 'challenge';
    this.hidePanels();
    this.panelChallenge.hidden = false;
    const t = duelSeconds(targetCs);
    this.challengeLine.textContent = `A friend scored ${t} s.`;
    this.challengeTarget.textContent = `${t} s`;
    this.setHudTag('CHALLENGE');
    this.hudScoreline.hidden = true;
    this.hudTarget.hidden = true;
    this.hudYou.hidden = true;
    this.hudBar.hidden = true;
    this.btnMenu.hidden = false;
    this.btnPause.hidden = true;
    this.showOnlyAction(this.actionsChallenge);
    this.actionbar.inert = false;
    this.clearCodeInput();
    this.focusPanelHeading(this.panelChallenge);
  }

  showSetterResult(opts: DuelSetterView): void {
    this.resetTransient();
    this.view = 'setter-result';
    this.screen.classList.add('is-result');
    this.hidePanels();
    this.panelSetter.hidden = false;
    this.setHudTag('DUEL A FRIEND');
    this.hudScoreline.hidden = true;
    this.hudTarget.hidden = true;
    this.hudYou.hidden = true;
    this.hudBar.hidden = true;
    this.btnMenu.hidden = false;
    this.btnPause.hidden = true;
    this.shortMsg.hidden = Boolean(opts.code);
    this.codeBox.hidden = !opts.code;
    this.setterSub.hidden = !opts.code;
    this.maxMsg.hidden = !opts.maxReached;
    if (opts.code) {
      this.codeValue.textContent = opts.code;
      this.linkValue.textContent = opts.link;
      this.btnCopyLink.hidden = false;
      this.btnShare.hidden = !opts.shareAvailable;
      this.btnIpad.hidden = false;
      this.btnShortRetry.hidden = true;
    } else {
      this.codeValue.textContent = '';
      this.linkValue.textContent = '';
      this.btnCopyLink.hidden = true;
      this.btnShare.hidden = true;
      this.btnIpad.hidden = true;
      this.btnShortRetry.hidden = false;
    }
    this.btnNewField.hidden = false;
    this.showOnlyAction(this.actionsSetter);
    this.actionbar.inert = false;
    this.startCountUp(this.setterTitle, opts.centis, (cs) => `Your score — ${duelSeconds(cs)} s`);
    this.focusPanelHeading(this.panelSetter);
  }

  showWin(myCentis: number, targetCs: number): void {
    this.resetTransient();
    this.view = 'win';
    this.screen.classList.add('is-result');
    this.hidePanels();
    this.panelWin.hidden = false;
    this.setHudTag('DUEL RESULT');
    this.hudScoreline.hidden = true;
    this.hudTarget.hidden = true;
    this.hudYou.hidden = true;
    this.hudBar.hidden = true;
    this.btnMenu.hidden = false;
    this.btnPause.hidden = true;
    this.showOnlyAction(this.actionsWin);
    this.actionbar.inert = false;
    this.startCountUp(this.winLine, myCentis, (cs) => `${duelSeconds(cs)} s beats ${duelSeconds(targetCs)} s.`);
    this.focusPanelHeading(this.panelWin);
  }

  showLoss(myCentis: number, targetCs: number): void {
    this.resetTransient();
    this.view = 'loss';
    this.screen.classList.add('is-result');
    this.hidePanels();
    this.panelLoss.hidden = false;
    this.setHudTag('DUEL RESULT');
    this.hudScoreline.hidden = true;
    this.hudTarget.hidden = true;
    this.hudYou.hidden = true;
    this.hudBar.hidden = true;
    this.btnMenu.hidden = false;
    this.btnPause.hidden = true;
    this.showOnlyAction(this.actionsEnd);
    this.actionbar.inert = false;
    this.startCountUp(this.lossLine, myCentis, (cs) => `${duelSeconds(cs)} s vs ${duelSeconds(targetCs)} s.`);
    this.focusPanelHeading(this.panelLoss);
  }

  showDraw(myCentis: number, targetCs: number): void {
    this.resetTransient();
    this.view = 'draw';
    this.screen.classList.add('is-result');
    this.hidePanels();
    this.panelDraw.hidden = false;
    this.setHudTag('DUEL RESULT');
    this.hudScoreline.hidden = true;
    this.hudTarget.hidden = true;
    this.hudYou.hidden = true;
    this.hudBar.hidden = true;
    this.btnMenu.hidden = false;
    this.btnPause.hidden = true;
    this.showOnlyAction(this.actionsEnd);
    this.actionbar.inert = false;
    const fixed = targetCs === myCentis ? targetCs : myCentis;
    this.startCountUp(this.drawLine, fixed, (cs) => `${duelSeconds(cs)} s each.`);
    this.focusPanelHeading(this.panelDraw);
  }

  showBad(message: string): void {
    this.resetTransient();
    this.view = 'bad';
    this.hidePanels();
    this.panelBad.hidden = false;
    this.badMsg.textContent = message;
    this.setHudTag('DUEL A FRIEND');
    this.hudScoreline.hidden = true;
    this.hudTarget.hidden = true;
    this.hudYou.hidden = true;
    this.hudBar.hidden = true;
    this.btnMenu.hidden = false;
    this.btnPause.hidden = true;
    this.showOnlyAction(this.actionsBad);
    this.actionbar.inert = false;
    this.focusPanelHeading(this.panelBad);
  }

  /** Live run: HUD tag and opponent/target strip; action bar is inert and empty. */
  showRun(role: DuelRole, targetCs: number | null, centralCentis = 0): void {
    this.resetTransient();
    this.view = 'run';
    this.hidePanels();
    this.setHudTag(role === 'setter' ? 'SETTING THE SCORE' : 'CHASING');
    this.hudScoreline.hidden = false;
    this.hudYou.hidden = false;
    this.hudYou.textContent = `YOU ${duelSeconds(centralCentis)} s`;
    if (role === 'chaser' && targetCs !== null) {
      this.hudTarget.hidden = false;
      this.hudTarget.textContent = `TARGET ${duelSeconds(targetCs)} s`;
      this.hudTarget.classList.remove('is-beaten');
      this.hudBar.hidden = false;
      this.hudFill.style.transform = 'scaleX(0)';
    } else {
      this.hudTarget.hidden = true;
      this.hudBar.hidden = true;
    }
    this.btnMenu.hidden = true;
    this.btnPause.hidden = false;
    this.hideActions();
    this.actionbar.inert = true;
    this.actionbar.classList.add('is-inert');
    this.pauseCard.hidden = true;
  }

  /** Update the live HUD (two decimals, fill bar, beaten chip, max indicator). */
  updateRun(role: DuelRole, centis: number, targetCs: number | null): void {
    if (this.view !== 'run' && this.view !== 'paused') return;
    const you = `YOU ${duelSeconds(centis)} s`;
    if (this.hudYou.textContent !== you) this.hudYou.textContent = you;
    if (role === 'chaser' && targetCs !== null && targetCs > 0) {
      const target = `TARGET ${duelSeconds(targetCs)} s`;
      if (this.hudTarget.textContent !== target) this.hudTarget.textContent = target;
      const frac = clamp(centis / targetCs, 0, 1);
      this.hudFill.style.transform = `scaleX(${frac.toFixed(3)})`;
      this.hudTarget.classList.toggle('is-beaten', centis > targetCs);
    }
    this.hudMax.hidden = centis < DUEL_TARGET_MAX;
  }

  showBeaten(on: boolean): void {
    this.beaten.classList.toggle('is-on', on);
  }

  setCountdown(text: string | null): void {
    if (text === null) {
      if (this.countdownLabel !== null) {
        this.countdownLabel = null;
        this.countdown.classList.remove('is-on', 'pop');
        this.countdown.textContent = '';
      }
      return;
    }
    if (text === this.countdownLabel) return;
    this.countdownLabel = text;
    this.countdown.textContent = text;
    this.countdown.classList.add('is-on');
    this.countdown.classList.remove('pop');
    void this.countdown.offsetWidth;
    this.countdown.classList.add('pop');
  }

  /** Pause overlay: Resume / Give up. The action bar stays inert. */
  setPaused(paused: boolean): void {
    this.pauseCard.hidden = !paused;
    this.btnPause.hidden = paused;
    if (paused) {
      this.view = 'paused';
      this.beaten.classList.remove('is-on');
    } else if (this.view === 'paused') {
      this.view = 'run';
    }
  }

  private cancelCountUp(): void {
    cancelAnimationFrame(this.countRaf);
    this.countRaf = 0;
  }

  /** Result score counts up over 0.5 s (instant with Reduce Motion). */
  private startCountUp(el: HTMLElement, endCs: number, format: (cs: number) => string): void {
    this.cancelCountUp();
    const end = Math.max(0, Math.min(DUEL_TARGET_MAX, Math.round(endCs)));
    const reduce = this.screen.closest('#app')?.getAttribute('data-reduce-motion') === 'true';
    if (reduce || end <= 0) {
      el.textContent = format(end);
      return;
    }
    const start = performance.now();
    const duration = 500;
    el.textContent = format(0);
    const tick = (now: number) => {
      const p = clamp((now - start) / duration, 0, 1);
      const cs = Math.round(end * (1 - Math.pow(1 - p, 3)));
      el.textContent = format(cs);
      if (p < 1) {
        this.countRaf = requestAnimationFrame(tick);
      } else {
        el.textContent = format(end);
        this.countRaf = 0;
      }
    };
    this.countRaf = requestAnimationFrame(tick);
  }

  // DEV_TOOLS_START
  debugInfo(): Record<string, unknown> {
    const vis = (el: HTMLElement) => !el.hidden;
    return {
      view: this.view,
      hudTag: this.hudTag.textContent ?? '',
      you: this.hudYou.textContent ?? '',
      target: this.hudTarget.textContent ?? '',
      targetBeaten: this.hudTarget.classList.contains('is-beaten'),
      beatenOn: this.beaten.classList.contains('is-on'),
      countdown: this.countdownLabel,
      lockActive: this.lockActive,
      lockDisabled: this.actionButtons.every((b) => b.disabled),
      actionbarInert: this.actionbar.inert,
      pauseCardVisible: vis(this.pauseCard),
      pauseButtonVisible: vis(this.btnPause),
      menuButtonVisible: vis(this.btnMenu),
      copyStatus: this.copyStatusText,
      shareButtonVisible: vis(this.btnShare),
      shareSupported: this.shareSupported(),
      panels: {
        start: vis(this.panelStart),
        challenge: vis(this.panelChallenge),
        setter: vis(this.panelSetter),
        win: vis(this.panelWin),
        loss: vis(this.panelLoss),
        draw: vis(this.panelDraw),
        bad: vis(this.panelBad),
      },
      actions: {
        codeForm: vis(this.codeForm),
        start: vis(this.actionsStart),
        setter: vis(this.actionsSetter),
        challenge: vis(this.actionsChallenge),
        win: vis(this.actionsWin),
        end: vis(this.actionsEnd),
        bad: vis(this.actionsBad),
      },
      code: this.codeValue.textContent ?? '',
      link: this.linkValue.textContent ?? '',
      shortMsgVisible: vis(this.shortMsg),
      maxMsgVisible: vis(this.maxMsg),
      hudVisible: vis(this.hud),
    };
  }
  // DEV_TOOLS_END

}
