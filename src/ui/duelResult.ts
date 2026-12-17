/**
 * DUEL RESULT DOM card. Static result word, two read-only score rows and
 * Rematch/Back. No timers, no auto-close, no sounds, no reward row.
 */

import { t } from '../game/strings';
import type { DuelResultModel } from './duelResultState';

export interface DuelResultUIHandlers {
  onRematch: () => void;
  onBack: () => void;
}

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`NEON DODGE: missing element #${id}`);
  return el as T;
}

export class DuelResultUI {
  private readonly abort = new AbortController();
  private readonly handlers: DuelResultUIHandlers;

  private readonly screen: HTMLElement;
  private readonly root: HTMLElement;
  private readonly card: HTMLElement;
  private readonly pending: HTMLElement;
  private readonly word: HTMLElement;
  private readonly rows: HTMLElement;
  private readonly scoreLabel: HTMLElement;
  private readonly nameYou: HTMLElement;
  private readonly scoreYou: HTMLElement;
  private readonly nameOpponent: HTMLElement;
  private readonly scoreOpponent: HTMLElement;
  private readonly actions: HTMLElement;
  private readonly btnRematch: HTMLButtonElement;
  private readonly btnBack: HTMLButtonElement;

  private mode: 'hidden' | 'pending' | 'result' = 'hidden';
  private model: DuelResultModel = { status: 'pending' };

  constructor(handlers: DuelResultUIHandlers) {
    this.handlers = handlers;
    this.screen = byId('screen-quick');
    this.root = byId('duel-result');
    this.card = byId('duel-result-card');
    this.pending = byId('duel-result-pending');
    this.word = byId('duel-result-word');
    this.rows = byId('duel-result-rows');
    this.scoreLabel = byId('duel-result-score-label');
    this.nameYou = byId('duel-result-name-you');
    this.scoreYou = byId('duel-result-score-you');
    this.nameOpponent = byId('duel-result-name-opponent');
    this.scoreOpponent = byId('duel-result-score-opponent');
    this.actions = byId('duel-result-actions');
    this.btnRematch = byId<HTMLButtonElement>('btn-duel-result-rematch');
    this.btnBack = byId<HTMLButtonElement>('btn-duel-result-back');

    this.btnRematch.textContent = t('duel.rematch', 'en');
    this.btnRematch.dataset.i18n = 'duel.rematch';
    this.btnBack.textContent = t('duel.back', 'en');
    this.btnBack.dataset.i18n = 'duel.back';
    this.pending.textContent = t('duel.check', 'en');
    this.pending.dataset.i18n = 'duel.check';
    this.scoreLabel.textContent = t('duel.score', 'en');
    this.scoreLabel.dataset.i18n = 'duel.score';

    const { signal } = this.abort;
    const wire = (btn: HTMLButtonElement, fn: () => void) => {
      btn.addEventListener(
        'click',
        (e) => {
          e.preventDefault();
          btn.blur();
          fn();
        },
        { signal },
      );
    };
    wire(this.btnRematch, () => this.handlers.onRematch());
    wire(this.btnBack, () => this.handlers.onBack());
  }

  private showRoot(): void {
    if (this.mode === 'hidden') {
      this.root.hidden = false;
      this.screen.classList.add('is-duel-result');
      // Restart the card open animation only when the card opens fresh.
      this.card.classList.remove('is-open');
      void this.card.offsetWidth;
      this.card.classList.add('is-open');
    }
  }

  private clearContent(): void {
    this.word.textContent = '';
    this.word.dataset.outcome = '';
    this.nameYou.textContent = '';
    this.scoreYou.textContent = '';
    this.nameOpponent.textContent = '';
    this.scoreOpponent.textContent = '';
  }

  showPending(): void {
    this.showRoot();
    this.mode = 'pending';
    this.model = { status: 'pending' };
    this.card.dataset.state = 'pending';
    this.clearContent();
    this.pending.hidden = false;
    this.word.hidden = true;
    this.rows.hidden = true;
    this.actions.hidden = true;
  }

  showResult(model: Extract<DuelResultModel, { status: 'result' }>): void {
    if (model.status !== 'result') {
      this.showPending();
      return;
    }
    this.showRoot();
    this.mode = 'result';
    this.model = model;
    this.card.dataset.state = 'result';
    this.pending.hidden = true;
    this.word.hidden = false;
    this.rows.hidden = false;
    this.actions.hidden = false;
    this.word.textContent = model.word;
    this.word.dataset.outcome = model.outcome;
    const [you, opponent] = model.rows;
    this.nameYou.textContent = you.name;
    this.scoreYou.textContent = String(you.score);
    this.nameOpponent.textContent = opponent.name;
    this.scoreOpponent.textContent = String(opponent.score);
    this.nameOpponent.dataset.bot = opponent.bot ? 'true' : 'false';
    const rematchOff = model.rematchClosed || model.rematchWaiting;
    this.btnRematch.disabled = rematchOff;
    if (rematchOff) this.btnRematch.setAttribute('aria-disabled', 'true');
    else this.btnRematch.removeAttribute('aria-disabled');
    this.btnBack.disabled = false;
  }

  hide(): void {
    if (this.mode === 'hidden' && this.root.hidden) return;
    this.mode = 'hidden';
    this.model = { status: 'pending' };
    this.root.hidden = true;
    this.screen.classList.remove('is-duel-result');
    this.card.classList.remove('is-open');
    this.clearContent();
  }

  debugInfo(): Record<string, unknown> {
    const vis = (el: HTMLElement) => !el.hidden;
    return {
      mode: this.mode,
      state: this.card.dataset.state ?? '',
      pendingVisible: vis(this.pending),
      pending: this.pending.textContent ?? '',
      wordVisible: vis(this.word),
      word: this.word.textContent ?? '',
      outcome: this.word.dataset.outcome ?? '',
      rowsVisible: vis(this.rows),
      scoreLabel: this.scoreLabel.textContent ?? '',
      rows: [
        { name: this.nameYou.textContent ?? '', score: this.scoreYou.textContent ?? '' },
        { name: this.nameOpponent.textContent ?? '', score: this.scoreOpponent.textContent ?? '' },
      ],
      actionsVisible: vis(this.actions),
      rematch: {
        text: this.btnRematch.textContent ?? '',
        disabled: this.btnRematch.disabled,
      },
      back: {
        text: this.btnBack.textContent ?? '',
        disabled: this.btnBack.disabled,
      },
      status: this.model.status,
      result: this.model.status === 'result' ? this.model.outcome : null,
    };
  }

  destroy(): void {
    this.abort.abort();
  }
}
