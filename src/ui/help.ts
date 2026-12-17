/**
 * Settings > Help sheet: static reference cards, scroll and Close only.
 * Reads nothing, writes nothing, makes no network calls and plays no sounds.
 */

import { t } from '../game/strings';

export class HelpUI {
  private readonly abort = new AbortController();
  private readonly sheet: HTMLElement | null;
  private readonly btnOpen: HTMLButtonElement | null;
  private readonly btnClose: HTMLButtonElement | null;
  private readonly scroll: HTMLElement | null;
  private openState = false;
  private previousFocus: HTMLElement | null = null;

  constructor() {
    this.sheet = document.getElementById('help-sheet');
    this.btnOpen = document.getElementById('btn-help') as HTMLButtonElement | null;
    this.btnClose = document.getElementById('btn-help-close') as HTMLButtonElement | null;
    this.scroll = document.getElementById('help-scroll');
    this.applyLabels();

    const { signal } = this.abort;
    this.btnOpen?.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        this.btnOpen?.blur();
        this.open();
      },
      { signal },
    );
    this.btnClose?.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        this.btnClose?.blur();
        this.close();
      },
      { signal },
    );

    // Back (Escape) closes the sheet before Settings. Capture so the game's
    // pause/back key does not also close Settings in the same key press.
    window.addEventListener(
      'keydown',
      (e) => {
        if (!this.openState) return;
        if (e.key !== 'Escape' && e.key !== 'Esc') return;
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        this.close();
      },
      { capture: true, signal },
    );
  }

  get isOpen(): boolean {
    return this.openState;
  }

  private applyLabels(): void {
    const titleEn = t('help.title', 'en');
    const titleZh = t('help.title', 'zh');
    const closeEn = t('help.close', 'en');
    const closeZh = t('help.close', 'zh');
    for (const el of document.querySelectorAll<HTMLElement>('.help-label-en, .help-title-en')) {
      el.textContent = titleEn;
    }
    for (const el of document.querySelectorAll<HTMLElement>('.help-label-zh, .help-title-zh')) {
      el.textContent = titleZh;
    }
    for (const el of document.querySelectorAll<HTMLElement>('.help-close-en')) {
      el.textContent = closeEn;
    }
    for (const el of document.querySelectorAll<HTMLElement>('.help-close-zh')) {
      el.textContent = closeZh;
    }
    this.btnOpen?.setAttribute('aria-label', `${titleEn} / ${titleZh}`);
    this.btnClose?.setAttribute('aria-label', `${closeEn} / ${closeZh}`);
  }

  /** Open the Help sheet over Settings. Static content; no save or network work. */
  open(): void {
    if (!this.sheet || this.openState) return;
    this.applyLabels();
    const active = document.activeElement;
    this.previousFocus = active instanceof HTMLElement && active !== document.body ? active : this.btnOpen;
    this.openState = true;
    this.sheet.hidden = false;
    this.sheet.removeAttribute('aria-hidden');
    this.sheet.classList.add('is-open');
    if (this.scroll) this.scroll.scrollTop = 0;
    try {
      this.btnClose?.focus({ preventScroll: true });
    } catch {
      /* Focus is best effort only. */
    }
  }

  /** Close the Help sheet and return focus to the Help row. */
  close(): void {
    if (!this.sheet || !this.openState) return;
    this.openState = false;
    this.sheet.hidden = true;
    this.sheet.setAttribute('aria-hidden', 'true');
    this.sheet.classList.remove('is-open');
    const target = this.previousFocus;
    this.previousFocus = null;
    if (target && target.isConnected && typeof target.focus === 'function') {
      try {
        target.focus({ preventScroll: true });
      } catch {
        /* Focus is best effort only. */
      }
    }
  }

  /** Back closes Help same as Close. Returns false when Help is not open. */
  closeIfOpen(): boolean {
    if (!this.openState) return false;
    this.close();
    return true;
  }

  destroy(): void {
    this.abort.abort();
    this.openState = false;
    if (this.sheet) {
      this.sheet.hidden = true;
      this.sheet.setAttribute('aria-hidden', 'true');
      this.sheet.classList.remove('is-open');
    }
    this.previousFocus = null;
  }
}
