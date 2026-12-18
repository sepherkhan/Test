/**
 * PASS I item 3: wires the end-card "Save result image" buttons.
 *
 * The button is static. On tap it draws the local PNG once and opens the save
 * path (file Web Share, or download fallback). No storage read/write, no
 * timer, no auto-save, no live-region toast. Failure is one calm line under
 * the button. Cancel is quiet.
 */

import {
  RESULT_SAVE_COPY,
  saveResultImage,
  type ResultImageInput,
  type ResultSaveLocale,
  type ResultSaveOutcome,
} from './resultImage';

export type ResultSaveId = 'clear' | 'fail' | 'over' | 'practice' | 'daily';

export const RESULT_SAVE_IDS: readonly ResultSaveId[] = Object.freeze([
  'clear',
  'fail',
  'over',
  'practice',
  'daily',
]);

export interface ResultSaveUIHandlers {
  /** Real end-card data for a button, or null when that end card is not active. */
  getResult: (id: ResultSaveId) => ResultImageInput | null;
  getLocale?: () => ResultSaveLocale;
  /** Test seam; defaults to the real save path. */
  save?: (data: ResultImageInput) => Promise<ResultSaveOutcome>;
}

export function resultSaveButtonId(id: ResultSaveId): string {
  return `btn-${id}-save-result`;
}

export function resultSaveStatusId(id: ResultSaveId): string {
  return `btn-${id}-save-result-status`;
}

export class ResultSaveUI {
  private readonly abort = new AbortController();
  private readonly handlers: ResultSaveUIHandlers;
  private readonly buttons = new Map<ResultSaveId, HTMLButtonElement>();
  private readonly statuses = new Map<ResultSaveId, HTMLElement>();
  private readonly busy = new Set<ResultSaveId>();
  private readonly failed = new Set<ResultSaveId>();
  private readonly save: (data: ResultImageInput) => Promise<ResultSaveOutcome>;
  private locale: ResultSaveLocale;

  constructor(handlers: ResultSaveUIHandlers) {
    this.handlers = handlers;
    this.locale = handlers.getLocale?.() === 'zh' ? 'zh' : 'en';
    this.save = handlers.save ?? saveResultImage;
    const { signal } = this.abort;
    for (const id of RESULT_SAVE_IDS) {
      const button = document.getElementById(resultSaveButtonId(id));
      if (!(button instanceof HTMLButtonElement)) continue;
      const status = document.getElementById(resultSaveStatusId(id));
      this.buttons.set(id, button);
      if (status) this.statuses.set(id, status);
      button.addEventListener(
        'click',
        (event) => {
          event.preventDefault();
          void this.run(id);
        },
        { signal },
      );
    }
    this.applyLocale();
  }

  /** Follow the app language, including a visible failure line. */
  setLocale(locale: ResultSaveLocale): void {
    const next: ResultSaveLocale = locale === 'zh' ? 'zh' : 'en';
    if (next === this.locale) return;
    this.locale = next;
    this.applyLocale();
  }

  /** Clear a failure line (for example after the end card is shown again). */
  clearStatus(id: ResultSaveId): void {
    const status = this.statuses.get(id);
    this.failed.delete(id);
    if (!status) return;
    status.textContent = '';
    status.hidden = true;
    status.dataset.state = '';
    status.removeAttribute('data-state');
  }

  clearAll(): void {
    for (const id of RESULT_SAVE_IDS) this.clearStatus(id);
  }

  hasButton(id: ResultSaveId): boolean {
    return this.buttons.has(id);
  }

  hasFailure(id: ResultSaveId): boolean {
    return this.failed.has(id);
  }

  /** Run the save path for one button. Public for deterministic tests. */
  async run(id: ResultSaveId): Promise<ResultSaveOutcome> {
    if (this.busy.has(id)) return 'failed';
    const button = this.buttons.get(id);
    if (!button) return 'failed';
    this.clearStatus(id);
    const data = this.handlers.getResult(id);
    if (!data) {
      this.showFailure(id);
      return 'failed';
    }
    this.busy.add(id);
    let outcome: ResultSaveOutcome = 'failed';
    try {
      outcome = await this.save(data);
    } catch {
      outcome = 'failed';
    } finally {
      this.busy.delete(id);
      button.disabled = false;
    }
    if (outcome === 'failed') this.showFailure(id);
    else this.clearStatus(id);
    return outcome;
  }

  destroy(): void {
    this.abort.abort();
    this.buttons.clear();
    this.statuses.clear();
    this.busy.clear();
    this.failed.clear();
  }

  private copy(): { button: string; failure: string } {
    return RESULT_SAVE_COPY[this.locale];
  }

  private applyLocale(): void {
    const copy = this.copy();
    for (const button of this.buttons.values()) {
      button.textContent = copy.button;
      button.setAttribute('aria-label', copy.button);
    }
    for (const id of this.failed) {
      const status = this.statuses.get(id);
      if (status) status.textContent = copy.failure;
    }
  }

  private showFailure(id: ResultSaveId): void {
    const status = this.statuses.get(id);
    const copy = this.copy();
    this.failed.add(id);
    if (!status) return;
    status.textContent = copy.failure;
    status.hidden = false;
    status.dataset.state = 'failed';
  }
}
