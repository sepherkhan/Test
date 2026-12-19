/**
 * PASS I item 3 + PASS L item 12: wires the end-card result image buttons and
 * the calm share sheet for the China-friendly Square and Story formats.
 *
 * The end-card buttons and sheet are static. A tap opens the local preview; the
 * sheet draws the selected format in memory. Native file Web Share opens where
 * supported. Otherwise the image stays visible with clear save steps and a
 * long-press friendly <img>. Failure is one calm line and keeps the result
 * summary on screen. No storage read/write, no timer, no auto-save, no sound.
 */

import {
  RESULT_IMAGE_FORMAT_LABELS,
  RESULT_SAVE_COPY,
  RESULT_SHEET_COPY,
  canShareResultFile,
  downloadResultImage,
  makeResultFile,
  renderResultImage,
  resolveResultImageData,
  saveResultImage,
  shareResultFile,
  type ResultImageCanvas,
  type ResultImageFormat,
  type ResultImageInput,
  type ResultSaveLocale,
  type ResultSaveOutcome,
  type ResultSheetCopy,
} from './resultImage';

export type ResultSaveId = 'clear' | 'fail' | 'over' | 'practice' | 'daily';
export type ResultSaveSheetFormat = 'square' | 'story';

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
  /** Test seam for the legacy direct run and sheet actions. */
  save?: (data: ResultImageInput, format?: ResultImageFormat) => Promise<ResultSaveOutcome>;
}

export function resultSaveButtonId(id: ResultSaveId): string {
  return `btn-${id}-save-result`;
}

export function resultSaveStatusId(id: ResultSaveId): string {
  return `btn-${id}-save-result-status`;
}

function makeButton(id: string, className: string, type = 'button'): HTMLButtonElement {
  const el = document.createElement('button');
  el.id = id;
  el.className = className;
  el.type = type as 'button';
  return el;
}

export class ResultSaveUI {
  private readonly abort = new AbortController();
  private readonly handlers: ResultSaveUIHandlers;
  private readonly buttons = new Map<ResultSaveId, HTMLButtonElement>();
  private readonly statuses = new Map<ResultSaveId, HTMLElement>();
  private readonly busy = new Set<ResultSaveId>();
  private readonly failed = new Set<ResultSaveId>();
  private readonly saveLegacy: (data: ResultImageInput) => Promise<ResultSaveOutcome>;
  private locale: ResultSaveLocale;

  private readonly sheet: HTMLElement;
  private readonly sheetTitle: HTMLElement;
  private readonly closeTop: HTMLButtonElement;
  private readonly formatsEl: HTMLElement;
  private readonly formatSquare: HTMLButtonElement;
  private readonly formatStory: HTMLButtonElement;
  private readonly image: HTMLImageElement;
  private readonly fallback: HTMLElement;
  private readonly summary: HTMLElement;
  private readonly stepsEl: HTMLElement;
  private readonly statusEl: HTMLElement;
  private readonly shareBtn: HTMLButtonElement;
  private readonly downloadBtn: HTMLButtonElement;
  private readonly closeBtn: HTMLButtonElement;

  private sheetOpen = false;
  private sheetFormat: ResultSaveSheetFormat = 'square';
  private sheetData: ResultImageInput | null = null;
  private sheetImage: ResultImageCanvas | null = null;
  private sheetFailed = false;
  private sharing = false;
  private lastFocus: HTMLElement | null = null;

  constructor(handlers: ResultSaveUIHandlers) {
    this.handlers = handlers;
    this.locale = handlers.getLocale?.() === 'zh' ? 'zh' : 'en';
    this.saveLegacy = handlers.save ?? ((data) => saveResultImage(data));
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
          this.open(id);
        },
        { signal },
      );
    }

    this.sheet = document.createElement('section');
    this.sheet.id = 'result-save-sheet';
    this.sheet.className = 'result-sheet';
    this.sheet.hidden = true;
    this.sheet.setAttribute('role', 'dialog');
    this.sheet.setAttribute('aria-modal', 'true');
    this.sheet.setAttribute('aria-labelledby', 'result-save-title');
    this.sheet.setAttribute('aria-describedby', 'result-save-steps');

    const panel = document.createElement('div');
    panel.className = 'result-sheet__panel';

    const head = document.createElement('div');
    head.className = 'result-sheet__head';
    this.sheetTitle = document.createElement('h2');
    this.sheetTitle.id = 'result-save-title';
    this.sheetTitle.className = 'result-sheet__title';
    this.closeTop = makeButton('result-save-close-top', 'result-sheet__close icon-btn');
    const closeGlyph = document.createElement('span');
    closeGlyph.setAttribute('aria-hidden', 'true');
    closeGlyph.textContent = '\u00d7';
    this.closeTop.appendChild(closeGlyph);
    head.append(this.sheetTitle, this.closeTop);

    this.formatsEl = document.createElement('div');
    this.formatsEl.id = 'result-save-formats';
    this.formatsEl.className = 'result-sheet__formats';
    this.formatsEl.setAttribute('role', 'group');
    this.formatSquare = makeButton('result-save-format-square', 'result-sheet__format is-on');
    this.formatSquare.setAttribute('aria-pressed', 'true');
    this.formatStory = makeButton('result-save-format-story', 'result-sheet__format');
    this.formatStory.setAttribute('aria-pressed', 'false');
    this.formatsEl.append(this.formatSquare, this.formatStory);

    const preview = document.createElement('div');
    preview.className = 'result-sheet__preview';
    this.image = document.createElement('img');
    this.image.id = 'result-save-image';
    this.image.className = 'result-sheet__image';
    this.image.alt = '';
    this.image.hidden = true;
    this.fallback = document.createElement('p');
    this.fallback.id = 'result-save-fallback';
    this.fallback.className = 'result-sheet__fallback';
    this.fallback.hidden = true;
    preview.append(this.image, this.fallback);

    this.summary = document.createElement('p');
    this.summary.id = 'result-save-summary';
    this.summary.className = 'result-sheet__summary';

    this.stepsEl = document.createElement('p');
    this.stepsEl.id = 'result-save-steps';
    this.stepsEl.className = 'result-sheet__steps';

    this.statusEl = document.createElement('p');
    this.statusEl.id = 'result-save-status';
    this.statusEl.className = 'result-sheet__status';

    const actions = document.createElement('div');
    actions.className = 'result-sheet__actions';
    this.shareBtn = makeButton('result-save-share', 'btn btn--primary result-sheet__action');
    this.downloadBtn = makeButton('result-save-download', 'btn btn--ghost result-sheet__action');
    this.closeBtn = makeButton('result-save-close', 'btn btn--text result-sheet__action');
    actions.append(this.shareBtn, this.downloadBtn, this.closeBtn);

    panel.append(
      head,
      this.formatsEl,
      preview,
      this.summary,
      this.stepsEl,
      this.statusEl,
      actions,
    );
    this.sheet.appendChild(panel);
    document.body.appendChild(this.sheet);

    this.sheet.addEventListener(
      'click',
      (event) => {
        if (event.target === this.sheet) this.close();
      },
      { signal },
    );
    this.closeTop.addEventListener('click', () => this.close(), { signal });
    this.closeBtn.addEventListener('click', () => this.close(), { signal });
    this.formatSquare.addEventListener('click', () => this.setFormat('square'), { signal });
    this.formatStory.addEventListener('click', () => this.setFormat('story'), { signal });
    this.shareBtn.addEventListener('click', () => void this.share(), { signal });
    this.downloadBtn.addEventListener('click', () => void this.download(), { signal });
    window.addEventListener('keydown', (event) => this.onKeyDown(event), { capture: true, signal });

    this.applyLocale();
  }

  get openState(): boolean {
    return this.sheetOpen;
  }

  get currentFormat(): ResultSaveSheetFormat {
    return this.sheetFormat;
  }

  /** Follow the app language, including a visible failure line and the open sheet. */
  setLocale(locale: ResultSaveLocale): void {
    const next: ResultSaveLocale = locale === 'zh' ? 'zh' : 'en';
    if (next === this.locale) return;
    this.locale = next;
    this.applyLocale();
    if (this.sheetOpen) this.renderSheet();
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

  /** Open the format sheet with Square selected and show the live preview. */
  open(id: ResultSaveId): boolean {
    const button = this.buttons.get(id);
    if (!button) return false;
    this.clearStatus(id);
    const data = this.handlers.getResult(id);
    if (!data) {
      this.showFailure(id);
      return false;
    }
    if (!this.sheetOpen) {
      this.lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
    this.sheetData = { ...data };
    this.sheetFormat = 'square';
    this.sheetImage = null;
    this.sheetFailed = false;
    this.sharing = false;
    this.sheetOpen = true;
    this.sheet.hidden = false;
    this.applyFormatState();
    this.renderSheet();
    try {
      this.closeTop.focus();
    } catch {
      /* Focus is best effort. */
    }
    return true;
  }

  close(): void {
    if (!this.sheetOpen) return;
    this.sheetOpen = false;
    this.sheet.hidden = true;
    this.sheetData = null;
    this.sheetImage = null;
    this.sheetFailed = false;
    this.statusEl.textContent = '';
    this.statusEl.removeAttribute('data-state');
    this.fallback.hidden = true;
    this.image.hidden = true;
    this.image.removeAttribute('src');
    const focus = this.lastFocus;
    this.lastFocus = null;
    if (focus && document.contains(focus)) {
      try {
        focus.focus();
      } catch {
        /* Focus is best effort. */
      }
    }
  }

  /** Pick a format in the open sheet. Persists only for this preview. */
  setFormat(format: ResultSaveSheetFormat): void {
    this.sheetFormat = format === 'story' ? 'story' : 'square';
    this.applyFormatState();
    if (this.sheetOpen) this.renderSheet();
  }

  /**
   * Legacy direct path kept for callers and deterministic tests. The end-card
   * button now opens the sheet, where the player chooses Square or Story.
   */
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
      outcome = await this.saveLegacy(data);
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
    this.sheet.remove();
  }

  private copy(): { button: string; failure: string } {
    return RESULT_SAVE_COPY[this.locale];
  }

  private sheetCopy(): ResultSheetCopy {
    return RESULT_SHEET_COPY[this.locale];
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
    this.applySheetCopy();
  }

  private applySheetCopy(): void {
    const copy = this.sheetCopy();
    const formats = RESULT_IMAGE_FORMAT_LABELS[this.locale];
    this.sheetTitle.textContent = copy.title;
    this.closeTop.setAttribute('aria-label', copy.closeLabel);
    this.formatsEl.setAttribute('aria-label', copy.formatsLabel);
    this.formatSquare.textContent = formats.square;
    this.formatStory.textContent = formats.story;
    this.stepsEl.textContent = copy.steps;
    this.shareBtn.textContent = copy.share;
    this.downloadBtn.textContent = copy.save;
    this.closeBtn.textContent = copy.close;
    this.image.alt = copy.imageAlt;
    if (this.sheetFailed) {
      this.fallback.textContent = this.copy().failure;
      if (this.statusEl.dataset.state === 'failed') this.statusEl.textContent = this.copy().failure;
    }
    this.updateSummary();
  }

  private applyFormatState(): void {
    const square = this.sheetFormat === 'square';
    this.formatSquare.classList.toggle('is-on', square);
    this.formatSquare.setAttribute('aria-pressed', String(square));
    this.formatStory.classList.toggle('is-on', !square);
    this.formatStory.setAttribute('aria-pressed', String(!square));
  }

  private updateSummary(): void {
    if (!this.sheetData) {
      this.summary.textContent = '';
      return;
    }
    const data = resolveResultImageData(
      { ...this.sheetData, locale: this.locale },
      this.sheetFormat,
    );
    const template = this.sheetCopy().summary;
    this.summary.textContent = template
      .replace('{mode}', data.modeName)
      .replace('{score}', data.scoreValue)
      .replace('{best}', data.best.toLocaleString('en-US'));
  }

  private renderSheet(): void {
    if (!this.sheetData) return;
    this.applySheetCopy();
    this.statusEl.textContent = '';
    this.statusEl.removeAttribute('data-state');
    this.sheetFailed = false;
    let image: ResultImageCanvas | null = null;
    try {
      image = renderResultImage(
        { ...this.sheetData, locale: this.locale },
        this.sheetFormat,
      );
    } catch {
      image = null;
    }
    this.sheetImage = image;
    if (!image) {
      this.sheetFailed = true;
      this.image.hidden = true;
      this.image.removeAttribute('src');
      this.fallback.hidden = false;
      this.fallback.textContent = this.copy().failure;
      this.shareBtn.hidden = true;
      this.downloadBtn.hidden = true;
      this.updateSummary();
      return;
    }
    const file = makeResultFile(image.dataUrl, this.sheetFormat);
    this.image.src = image.dataUrl;
    this.image.hidden = false;
    this.fallback.hidden = true;
    this.fallback.textContent = '';
    this.shareBtn.hidden = !(canShareResultFile(file) || Boolean(this.handlers.save));
    this.downloadBtn.hidden = false;
    this.updateSummary();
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

  private showSheetFailure(): void {
    const copy = this.copy();
    this.sheetFailed = true;
    this.statusEl.textContent = copy.failure;
    this.statusEl.dataset.state = 'failed';
  }

  private async share(): Promise<void> {
    if (this.sharing || !this.sheetOpen || !this.sheetImage || !this.sheetData) return;
    const image = this.sheetImage;
    const data = this.sheetData;
    const format = this.sheetFormat;
    this.sharing = true;
    try {
      this.statusEl.textContent = '';
      this.statusEl.removeAttribute('data-state');
      let outcome: ResultSaveOutcome;
      if (this.handlers.save) {
        try {
          outcome = await this.handlers.save({ ...data, locale: this.locale }, format);
        } catch {
          outcome = 'failed';
        }
      } else {
        const file = makeResultFile(image.dataUrl, format);
        if (!file || !canShareResultFile(file)) {
          this.shareBtn.hidden = true;
          outcome = 'failed';
        } else {
          const shareOutcome = await shareResultFile(file);
          if (shareOutcome === 'unsupported') {
            this.shareBtn.hidden = true;
            outcome = 'failed';
          } else {
            outcome = shareOutcome;
          }
        }
      }
      if (!this.sheetOpen) return;
      if (outcome === 'shared') {
        this.statusEl.textContent = this.sheetCopy().shared;
      } else if (outcome === 'cancelled') {
        this.statusEl.textContent = '';
      } else if (outcome === 'saved') {
        this.statusEl.textContent = '';
      } else {
        this.showSheetFailure();
      }
    } finally {
      this.sharing = false;
    }
  }

  private async download(): Promise<void> {
    if (!this.sheetOpen || !this.sheetImage || !this.sheetData) {
      if (this.sheetOpen) this.showSheetFailure();
      return;
    }
    const image = this.sheetImage;
    const data = this.sheetData;
    const format = this.sheetFormat;
    this.statusEl.textContent = '';
    this.statusEl.removeAttribute('data-state');
    let ok = false;
    if (this.handlers.save) {
      try {
        const outcome = await this.handlers.save({ ...data, locale: this.locale }, format);
        ok = outcome === 'saved' || outcome === 'shared';
      } catch {
        ok = false;
      }
    } else {
      ok = await downloadResultImage(image.dataUrl, image.canvas, format);
    }
    if (!this.sheetOpen) return;
    if (!ok) this.showSheetFailure();
  }

  private onKeyDown(event: KeyboardEvent): void {
    if (!this.sheetOpen) return;
    const key = event.key || '';
    const lower = key.toLowerCase();
    if (key === 'Escape' || lower === 'p') {
      event.preventDefault();
      event.stopImmediatePropagation();
      this.close();
      return;
    }
    if (key === 'Tab') {
      this.trapFocus(event);
      return;
    }
    if (lower === 'a' || lower === 'd' || key === 'ArrowLeft' || key === 'ArrowRight') {
      event.stopImmediatePropagation();
      return;
    }
    const target = event.target as HTMLElement | null;
    const onButton = Boolean(target && typeof target.closest === 'function' && target.closest('button'));
    if ((key === ' ' || key === 'Enter') && !onButton) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }

  private trapFocus(event: KeyboardEvent): void {
    const focusables = Array.from(
      this.sheet.querySelectorAll<HTMLElement>('button:not([hidden]):not([disabled])'),
    );
    if (focusables.length === 0) {
      event.preventDefault();
      return;
    }
    const active = document.activeElement;
    const index = active ? focusables.indexOf(active as HTMLElement) : -1;
    if (event.shiftKey) {
      if (index <= 0) {
        event.preventDefault();
        focusables[focusables.length - 1].focus();
      }
    } else if (index === -1 || index === focusables.length - 1) {
      event.preventDefault();
      focusables[0].focus();
    }
  }
}
