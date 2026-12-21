/**
 * Settings > Help sheet: static reference cards, scroll and Close only.
 * Reads nothing, writes nothing, makes no network calls and plays no sounds.
 */

import { formatString, t } from '../game/strings';
import { focusElement, readA11yLang } from './a11y';

export class HelpUI {
  private readonly abort = new AbortController();
  private readonly sheet: HTMLElement | null;
  private readonly btnOpen: HTMLButtonElement | null;
  private readonly btnClose: HTMLButtonElement | null;
  private readonly scroll: HTMLElement | null;
  private readonly backTopicsBtn: HTMLButtonElement | null;
  private openState = false;
  private previousFocus: HTMLElement | null = null;

  constructor() {
    this.sheet = document.getElementById('help-sheet');
    this.btnOpen = document.getElementById('btn-help') as HTMLButtonElement | null;
    this.btnClose = document.getElementById('btn-help-close') as HTMLButtonElement | null;
    this.scroll = document.getElementById('help-scroll');
    this.backTopicsBtn = document.getElementById('btn-help-back-topics') as HTMLButtonElement | null;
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

    // PASS I: open topic focuses its title; Back to Topics returns to the index.
    for (const link of Array.from(document.querySelectorAll<HTMLAnchorElement>('.help-index__link'))) {
      link.addEventListener(
        'click',
        (e) => {
          const href = link.getAttribute('href') ?? '';
          if (!href.startsWith('#')) return;
          e.preventDefault();
          this.focusTopic(href.slice(1));
        },
        { signal },
      );
    }
    this.backTopicsBtn?.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        const index = document.getElementById('help-index-title');
        if (index) index.scrollIntoView({ block: 'start' });
        focusElement(index);
        if (this.backTopicsBtn) this.backTopicsBtn.hidden = true;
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
    const lang = readA11yLang();
    const titleEn = t('help.title', 'en');
    const titleZh = t('help.title', 'zh');
    const topicsEn = t('vo.topics', 'en');
    const topicsZh = t('vo.topics', 'zh');
    const closeEn = t('help.close', 'en');
    const closeZh = t('help.close', 'zh');
    for (const el of document.querySelectorAll<HTMLElement>('.help-label-en, .help-title-en')) el.textContent = titleEn;
    for (const el of document.querySelectorAll<HTMLElement>('.help-label-zh, .help-title-zh')) el.textContent = titleZh;
    for (const el of document.querySelectorAll<HTMLElement>('.help-index-title-en')) el.textContent = topicsEn;
    for (const el of document.querySelectorAll<HTMLElement>('.help-index-title-zh')) el.textContent = topicsZh;
    for (const el of document.querySelectorAll<HTMLElement>('.help-close-en')) el.textContent = closeEn;
    for (const el of document.querySelectorAll<HTMLElement>('.help-close-zh')) el.textContent = closeZh;
    this.btnOpen?.setAttribute('aria-label', t('help.title', lang));
    this.btnClose?.setAttribute('aria-label', t('vo.close', lang));
    const index = document.getElementById('help-index-title');
    if (index) index.setAttribute('aria-label', t('vo.topics', lang));
    for (const link of Array.from(document.querySelectorAll<HTMLAnchorElement>('.help-index__link'))) {
      const nameEl = link.querySelector<HTMLElement>(lang === 'zh' ? '.help-index-link-zh' : '.help-index-link-en');
      const name = (nameEl?.textContent ?? link.textContent ?? '').trim();
      link.setAttribute('aria-label', formatString(t('vo.openTopic', lang), { name }));
    }
    if (this.backTopicsBtn) {
      const text = t('vo.backTopics', lang);
      this.backTopicsBtn.textContent = text;
      this.backTopicsBtn.setAttribute('aria-label', text);
    }
  }

  /** Focus one topic card or help text block and show Back to Topics. */
  private focusTopic(topicId: string): void {
    const target = document.getElementById(topicId);
    if (!target) return;
    try {
      target.scrollIntoView({ block: 'start' });
    } catch {
      /* Scroll is best effort only. */
    }
    const heading = target.querySelector<HTMLElement>('.help-question') ?? target;
    if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
    focusElement(heading);
    if (this.backTopicsBtn) this.backTopicsBtn.hidden = false;
  }

  /** Open the Help sheet over Settings, optionally at one topic or text block. */
  open(topicId?: string): void {
    if (!this.sheet || this.openState) return;
    this.applyLabels();
    const active = document.activeElement;
    this.previousFocus = active instanceof HTMLElement && active !== document.body ? active : this.btnOpen;
    this.openState = true;
    this.sheet.hidden = false;
    this.sheet.removeAttribute('aria-hidden');
    this.sheet.classList.add('is-open');
    if (this.scroll) this.scroll.scrollTop = 0;
    if (this.backTopicsBtn) this.backTopicsBtn.hidden = true;
    if (topicId && document.getElementById(topicId)) this.focusTopic(topicId);
    else focusElement(document.getElementById('help-title'));
  }

  /** Close the Help sheet and return focus to the Help row. */
  close(): void {
    if (!this.sheet || !this.openState) return;
    this.openState = false;
    this.sheet.hidden = true;
    this.sheet.setAttribute('aria-hidden', 'true');
    this.sheet.classList.remove('is-open');
    if (this.backTopicsBtn) this.backTopicsBtn.hidden = true;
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
