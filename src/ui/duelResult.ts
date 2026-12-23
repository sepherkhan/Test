/**
 * DUEL RESULT DOM card. Static result word, two read-only score rows and
 * Back. A friend-room owner also gets REMATCH (160x48, accent border); the
 * guest sees WAITING FOR START; Quick Match shows no rematch control.
 * No timers, no auto-close, no sounds, no reward row.
 */

import { t } from '../game/strings';
import { getLang } from '../i18n';
import { focusElement } from './a11y';
import { clearEndSummary, presentEndSummary } from './endSummary';
import type { DuelRematchRole, DuelResultModel } from './duelResultState';

export interface DuelResultUIHandlers {
  onRematch: () => void;
  onBack: () => void;
}

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`NEON DODGE: missing element #${id}`);
  return el as T;
}

function optionalById<T extends HTMLElement>(id: string): T | null {
  return (document.getElementById(id) as T | null) ?? null;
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
  private readonly rematchStatus: HTMLElement | null;
  private readonly btnBack: HTMLButtonElement;

  private mode: 'hidden' | 'pending' | 'result' = 'hidden';
  private model: DuelResultModel = { status: 'pending' };
  private rematchRole: DuelRematchRole = 'none';
  private rematchClosed = false;
  private rematchStarting = false;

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
    this.rematchStatus = optionalById('duel-result-rematch-status');
    this.btnBack = byId<HTMLButtonElement>('btn-duel-result-back');

    this.setLabel('rematch.button');
    this.btnRematch.dataset.state = 'hidden';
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
          if (btn.disabled) return;
          btn.blur();
          fn();
        },
        { signal },
      );
    };
    wire(this.btnRematch, () => {
      if (this.rematchRole !== 'owner' || this.rematchClosed || this.rematchStarting) return;
      this.handlers.onRematch();
    });
    wire(this.btnBack, () => this.handlers.onBack());
  }

  private setLabel(key: string): void {
    this.btnRematch.textContent = t(key, 'en');
    this.btnRematch.dataset.i18n = key;
  }

  private setStatus(key: string): void {
    if (!this.rematchStatus) return;
    this.rematchStatus.textContent = t(key, 'en');
    this.rematchStatus.dataset.i18n = key;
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

  private hideRematchControls(): void {
    this.btnRematch.hidden = true;
    this.btnRematch.disabled = true;
    this.btnRematch.setAttribute('aria-disabled', 'true');
    this.btnRematch.dataset.state = 'hidden';
    if (this.rematchStatus) {
      this.rematchStatus.hidden = true;
      this.rematchStatus.textContent = '';
      this.rematchStatus.dataset.i18n = '';
      this.rematchStatus.dataset.state = '';
    }
  }

  private renderRematchControls(): void {
    if (this.rematchRole === 'none') {
      this.hideRematchControls();
      return;
    }
    if (this.rematchClosed) {
      // Room gone: hide Rematch and show only the calm plain-text note.
      this.btnRematch.hidden = true;
      this.btnRematch.disabled = true;
      this.btnRematch.setAttribute('aria-disabled', 'true');
      this.btnRematch.dataset.state = 'hidden';
      if (this.rematchStatus) {
        this.rematchStatus.hidden = false;
        this.rematchStatus.dataset.state = 'closed';
        this.setStatus('rematch.closed');
      }
      return;
    }
    if (this.rematchRole === 'owner') {
      const key = this.rematchStarting ? 'rematch.starting' : 'rematch.button';
      this.btnRematch.hidden = false;
      this.btnRematch.disabled = this.rematchStarting;
      this.btnRematch.dataset.state = this.rematchStarting ? 'starting' : 'ready';
      this.setLabel(key);
      if (this.rematchStarting) this.btnRematch.setAttribute('aria-disabled', 'true');
      else this.btnRematch.removeAttribute('aria-disabled');
      if (this.rematchStatus) {
        this.rematchStatus.hidden = true;
        this.rematchStatus.textContent = '';
        this.rematchStatus.dataset.i18n = '';
        this.rematchStatus.dataset.state = '';
      }
      return;
    }
    this.btnRematch.hidden = true;
    this.btnRematch.disabled = true;
    this.btnRematch.dataset.state = 'hidden';
    this.btnRematch.setAttribute('aria-disabled', 'true');
    if (this.rematchStatus) {
      this.rematchStatus.hidden = false;
      this.rematchStatus.dataset.state = 'waiting';
      this.setStatus('rematch.waiting');
    }
  }

  showPending(): void {
    this.showRoot();
    clearEndSummary();
    this.mode = 'pending';
    this.model = { status: 'pending' };
    this.card.dataset.state = 'pending';
    this.clearContent();
    this.pending.hidden = false;
    this.word.hidden = true;
    this.rows.hidden = true;
    this.actions.hidden = true;
    this.hideRematchControls();
  }

  showResult(model: Extract<DuelResultModel, { status: 'result' }>, runId = ''): void {
    if (model.status !== 'result') {
      this.showPending();
      return;
    }
    const fresh = this.mode !== 'result';
    this.showRoot();
    this.mode = 'result';
    this.model = model;
    this.rematchRole = model.rematchRole ?? 'none';
    this.rematchClosed = Boolean(model.rematchClosed);
    this.rematchStarting = Boolean(model.rematchStarting);
    this.card.dataset.state = 'result';
    this.card.dataset.rematch = this.rematchRole;
    this.pending.hidden = true;
    this.word.hidden = false;
    this.rows.hidden = false;
    this.actions.hidden = false;
    this.word.textContent = model.word;
    this.word.dataset.outcome = model.outcome;
    const [you, opponent] = model.rows;
    const placeholder = t('first.name.default', getLang());
    this.nameYou.textContent = String(you.name ?? '').trim() || placeholder;
    this.scoreYou.textContent = String(you.score);
    this.nameOpponent.textContent = String(opponent.name ?? '').trim() || placeholder;
    this.scoreOpponent.textContent = String(opponent.score);
    this.nameOpponent.dataset.bot = opponent.bot ? 'true' : 'false';
    this.btnBack.hidden = false;
    this.btnBack.disabled = false;
    this.btnBack.removeAttribute('aria-disabled');
    this.renderRematchControls();
    if (fresh) {
      if (!this.word.hasAttribute('tabindex')) this.word.setAttribute('tabindex', '-1');
      focusElement(this.word);
    }
    const youScore = Math.max(0, Number(you.score) || 0);
    presentEndSummary({
      runId: runId || `duel:${model.outcome}:${model.rows[0].score}:${model.rows[1].score}:${model.word}`,
      mode: 'duel',
      level: null,
      score: youScore,
      best: youScore,
      newBest: false,
      locale: getLang(),
    });
  }

  /** Owner tap: disable at once and show STARTING… until the poll answers. */
  setRematchStarting(): void {
    if (this.mode !== 'result' || this.rematchRole !== 'owner' || this.rematchClosed) return;
    this.rematchStarting = true;
    if (this.model.status === 'result') {
      this.model = { ...this.model, rematchStarting: true, rematchClosed: false };
    }
    this.renderRematchControls();
  }

  /** Result window closed or room gone: hide Rematch and show the calm Room ended note. */
  setRematchClosed(): void {
    if (this.mode !== 'result' || this.rematchRole === 'none') return;
    this.rematchClosed = true;
    this.rematchStarting = false;
    if (this.model.status === 'result') {
      this.model = { ...this.model, rematchClosed: true, rematchStarting: false };
    }
    this.renderRematchControls();
  }

  hide(): void {
    clearEndSummary();
    if (this.mode === 'hidden' && this.root.hidden) return;
    this.mode = 'hidden';
    this.model = { status: 'pending' };
    this.rematchRole = 'none';
    this.rematchClosed = false;
    this.rematchStarting = false;
    this.root.hidden = true;
    this.screen.classList.remove('is-duel-result');
    this.card.classList.remove('is-open');
    this.card.dataset.rematch = '';
    this.clearContent();
    this.hideRematchControls();
  }

  // DEV_TOOLS_START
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
        visible: vis(this.btnRematch),
        role: this.rematchRole,
        text: this.btnRematch.textContent ?? '',
        disabled: this.btnRematch.disabled,
        state: this.btnRematch.dataset.state ?? '',
        starting: this.rematchStarting,
        closed: this.rematchClosed,
      },
      rematchStatus: {
        visible: this.rematchStatus ? vis(this.rematchStatus) : false,
        text: this.rematchStatus?.textContent ?? '',
        state: this.rematchStatus?.dataset.state ?? '',
      },
      back: {
        text: this.btnBack.textContent ?? '',
        disabled: this.btnBack.disabled,
      },
      status: this.model.status,
      result: this.model.status === 'result' ? this.model.outcome : null,
    };
  }
  // DEV_TOOLS_END


  destroy(): void {
    this.abort.abort();
  }
}
