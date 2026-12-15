/** Revive button and 3 second countdown on the game-over card. */

import './revive.css';
import type { ReviveStatus } from '../game/revive';

export interface ReviveUIHandlers {
  onRevive: () => void;
}

export class ReviveUI {
  private readonly panel: HTMLElement;
  private readonly button: HTMLButtonElement;
  private readonly reason: HTMLElement;
  private readonly overlay: HTMLElement;
  private readonly overlayText: HTMLElement;
  private readonly abort = new AbortController();

  constructor(handlers: ReviveUIHandlers) {
    const over = document.getElementById('screen-over');
    const card = document.getElementById('over-card');
    if (!over || !card) throw new Error('NEON DODGE: game-over card is incomplete.');

    this.panel = document.createElement('div');
    this.panel.id = 'over-revive';
    this.panel.className = 'revive';
    this.panel.hidden = true;

    this.button = document.createElement('button');
    this.button.id = 'btn-revive';
    this.button.type = 'button';
    this.button.className = 'btn btn--primary btn--lg revive-btn';
    this.button.textContent = 'REVIVE · 250 SPARKS';

    this.reason = document.createElement('p');
    this.reason.id = 'revive-reason';
    this.reason.className = 'revive-reason';
    this.reason.setAttribute('role', 'status');
    this.reason.hidden = true;

    this.panel.append(this.button, this.reason);
    const actions = card.querySelector('.card__actions');
    if (actions) actions.before(this.panel);
    else card.append(this.panel);

    this.overlay = document.createElement('div');
    this.overlay.id = 'revive-overlay';
    this.overlay.className = 'revive-overlay';
    this.overlay.setAttribute('role', 'status');
    this.overlay.setAttribute('aria-live', 'assertive');
    this.overlay.hidden = true;

    this.overlayText = document.createElement('p');
    this.overlayText.id = 'revive-countdown';
    this.overlayText.className = 'revive-countdown';
    this.overlay.append(this.overlayText);
    over.append(this.overlay);

    this.button.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        this.button.blur();
        handlers.onRevive();
      },
      { signal: this.abort.signal },
    );
  }

  /** Update the revive control. Countdown states also show the resume overlay. */
  show(status: ReviveStatus): void {
    const counting = status.reasonCode === 'countdown';
    this.panel.hidden = false;
    this.overlay.hidden = !counting;
    this.button.disabled = !status.enabled;
    this.button.textContent = counting ? `REVIVING · ${status.countdownSeconds}` : status.label;
    this.button.setAttribute('aria-disabled', String(!status.enabled));
    this.button.title = counting ? '' : status.reason;
    this.reason.hidden = counting || status.reason.length === 0;
    this.reason.textContent = counting ? '' : status.reason;
    this.overlayText.textContent = counting ? `REVIVING IN ${status.countdownSeconds}…` : '';
  }

  /** Hide the revive panel and countdown overlay (new run, menu, or after resume). */
  clear(): void {
    this.panel.hidden = true;
    this.overlay.hidden = true;
    this.button.disabled = true;
    this.button.title = '';
    this.reason.hidden = true;
    this.reason.textContent = '';
    this.overlayText.textContent = '';
  }

  destroy(): void {
    this.abort.abort();
    this.panel.remove();
    this.overlay.remove();
  }
}
