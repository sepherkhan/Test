/**
 * Static rename dialog. Runs validateName on Save; on failure the error line
 * shows and the dialog stays open. Pass saves the local nickname. One free
 * change per UTC+8 week (Monday key) when replacing a valid saved name.
 */

import { foldName, safeDisplayName, validateName, type NameValidation } from '../../hosting/leaderboard-rules.js';
import {
  clearNamePromptMark,
  isNameChangeUsed,
  markNameChangeWeek,
  validationErrorKey,
} from '../ugcNames';
import { renderBilingual, showUgcStatus } from './ugcStatus';

export interface NameDialogHandlers {
  /** Save a validated cleaned name. isChange is true when a valid name changed. */
  onSave: (clean: string, info: { isChange: boolean }) => void;
  onClose?: () => void;
}

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`NEON DODGE: missing element #${id}`);
  return el as T;
}

export class NameDialog {
  private readonly handlers: NameDialogHandlers;
  private readonly overlay: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly preview: HTMLElement;
  private readonly error: HTMLElement;
  private readonly used: HTMLElement;
  private readonly btnSave: HTMLButtonElement;
  private readonly btnCancel: HTMLButtonElement;
  private currentRaw = '';
  private currentResult: NameValidation = validateName('');
  private weekUsed = false;

  constructor(handlers: NameDialogHandlers) {
    this.handlers = handlers;
    this.overlay = byId('name-dialog');
    this.input = byId<HTMLInputElement>('name-dialog-input');
    this.preview = byId('name-dialog-preview');
    this.error = byId('name-dialog-error');
    this.used = byId('name-dialog-used');
    this.btnSave = byId<HTMLButtonElement>('btn-name-save');
    this.btnCancel = byId<HTMLButtonElement>('btn-name-cancel');
    this.bind();
  }

  private bind(): void {
    this.input.addEventListener('input', () => {
      this.error.replaceChildren();
      this.updatePreview();
    });
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.save();
      }
    });
    this.btnSave.addEventListener('click', (e) => {
      e.preventDefault();
      this.save();
    });
    this.btnCancel.addEventListener('click', (e) => {
      e.preventDefault();
      this.close();
      this.handlers.onClose?.();
    });
    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) {
        this.close();
        this.handlers.onClose?.();
      }
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !this.overlay.hidden) {
        this.close();
        this.handlers.onClose?.();
      }
    });
  }

  get isOpen(): boolean {
    return !this.overlay.hidden;
  }

  open(currentRaw: string): void {
    this.currentRaw = typeof currentRaw === 'string' ? currentRaw : '';
    this.currentResult = validateName(this.currentRaw);
    this.input.value = this.currentResult.ok ? this.currentResult.cleaned : '';
    this.error.replaceChildren();
    this.refreshWeekState();
    this.updatePreview();
    this.overlay.hidden = false;
    try {
      this.input.focus();
      this.input.select();
    } catch {
      /* Ignore focus failures. */
    }
  }

  close(): void {
    this.input.blur();
    this.overlay.hidden = true;
    this.error.replaceChildren();
  }

  private refreshWeekState(): void {
    this.weekUsed = isNameChangeUsed(this.currentRaw);
    this.used.hidden = !this.weekUsed;
    this.btnSave.disabled = this.weekUsed;
  }

  private updatePreview(): void {
    const display = safeDisplayName(this.input.value);
    renderBilingual(this.preview, 'name.preview', { '{name}': display });
  }

  private showError(validation: NameValidation): void {
    const key = validationErrorKey(validation.code);
    if (!key) {
      this.error.replaceChildren();
      return;
    }
    renderBilingual(this.error, key);
  }

  private save(): void {
    if (this.weekUsed) return;
    const result = validateName(this.input.value);
    if (!result.ok) {
      this.showError(result);
      return;
    }
    const isChange =
      this.currentResult.ok &&
      foldName(this.currentResult.cleaned) !== foldName(result.cleaned);
    if (this.currentResult.ok && result.cleaned !== this.currentResult.cleaned && !isChange) {
      // Case/punctuation style change that folds the same: allow without spending the week.
    }
    if (isChange && isNameChangeUsed(this.currentRaw)) {
      this.weekUsed = true;
      this.used.hidden = false;
      this.btnSave.disabled = true;
      return;
    }
    this.handlers.onSave(result.cleaned, { isChange });
    if (isChange) markNameChangeWeek();
    clearNamePromptMark();
    showUgcStatus('name.saved');
    this.close();
  }
}
