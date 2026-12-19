/**
 * Calm SHARE CARD V2 preview overlay.
 *
 * One tap opens the last format (square by default; story is the other option).
 * Shows a static PNG preview (<img>, long-press friendly), SQUARE/STORY format
 * buttons, a HIDE NAME toggle (on by default), SAVE IMAGE, optional SHARE
 * (only with file-capable Web Share), COPY LINK and CLOSE.
 * No animation loops, no flashing, no sound, no confetti and no network call
 * on save. Reduce Motion appears instantly; normal opens use a 160 ms fade.
 */

import {
  renderShareCard,
  type ShareCardData,
  type ShareCardFormat,
  type ShareCardImage,
} from './shareCard';
import { SHARE_SITE, SHARE_TITLE, SHARE_URL } from './shareConfig';
import {
  canShareFile,
  copyShareLink,
  downloadImage,
  makeShareFile,
  shareImageFile,
} from './shareActions';
import {
  readShareFormat,
  readShareHideName,
  writeShareFormat,
  writeShareHideName,
} from './shareBits';
import { recordShareCompleted } from '../game/wave5bCounters';
import {
  formatShareScore,
  resolveShareLocale,
  shareLine,
  shareT,
  type ShareLocale,
  type ShareStringKey,
} from './shareStrings';

type StatusVars = Readonly<Record<string, string | number>>;

function makeButton(id: string, className: string, type = 'button'): HTMLButtonElement {
  const el = document.createElement('button');
  el.id = id;
  el.className = className;
  el.type = type as 'button';
  return el;
}

function systemReducedMotion(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false;
  } catch {
    return false;
  }
}

export class SharePreviewUI {
  private readonly abort = new AbortController();
  private readonly root: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly closeTop: HTMLButtonElement;
  private readonly formatsEl: HTMLElement;
  private readonly formatSquare: HTMLButtonElement;
  private readonly formatStory: HTMLButtonElement;
  private readonly hideNameBtn: HTMLButtonElement;
  private readonly image: HTMLImageElement;
  private readonly fallback: HTMLElement;
  private readonly noteEl: HTMLElement;
  private readonly lineEl: HTMLElement;
  private readonly statusEl: HTMLElement;
  private readonly urlEl: HTMLElement;
  private readonly saveBtn: HTMLButtonElement;
  private readonly shareBtn: HTMLButtonElement;
  private readonly copyBtn: HTMLButtonElement;
  private readonly closeBtn: HTMLButtonElement;
  private readonly hintEl: HTMLElement;

  private data: ShareCardData = {};
  private locale: ShareLocale = 'en';
  private format: ShareCardFormat = 'square';
  private hideName = true;
  private reducedMotion = false;
  private calmPlay = false;
  private readonly images = new Map<ShareCardFormat, ShareCardImage>();
  private currentImage: ShareCardImage | null = null;
  private currentFile: File | null = null;
  private isOpen = false;
  private sharing = false;
  private lastFocus: HTMLElement | null = null;

  constructor() {
    this.root = document.createElement('section');
    this.root.id = 'share-card';
    this.root.className = 'share';
    this.root.hidden = true;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-labelledby', 'share-title');
    this.root.setAttribute('aria-describedby', 'share-line');

    const panel = document.createElement('div');
    panel.className = 'share__panel';

    const head = document.createElement('div');
    head.className = 'share__head';
    this.titleEl = document.createElement('h2');
    this.titleEl.id = 'share-title';
    this.titleEl.className = 'share__title';
    this.closeTop = makeButton('share-close-top', 'share__close icon-btn');
    const closeGlyph = document.createElement('span');
    closeGlyph.setAttribute('aria-hidden', 'true');
    closeGlyph.textContent = '\u00d7';
    this.closeTop.appendChild(closeGlyph);
    head.append(this.titleEl, this.closeTop);

    this.formatsEl = document.createElement('div');
    this.formatsEl.className = 'share__formats';
    this.formatsEl.setAttribute('role', 'group');
    this.formatSquare = makeButton('share-format-square', 'share__format is-on');
    this.formatSquare.setAttribute('aria-pressed', 'true');
    this.formatStory = makeButton('share-format-story', 'share__format');
    this.formatStory.setAttribute('aria-pressed', 'false');
    this.formatsEl.append(this.formatSquare, this.formatStory);

    this.hideNameBtn = makeButton('share-hide-name', 'share__toggle');
    this.hideNameBtn.setAttribute('aria-pressed', 'true');

    const preview = document.createElement('div');
    preview.className = 'share__preview';
    this.image = document.createElement('img');
    this.image.id = 'share-image';
    this.image.className = 'share__image';
    this.image.alt = '';
    this.image.hidden = true;
    this.fallback = document.createElement('p');
    this.fallback.id = 'share-fallback';
    this.fallback.className = 'share__fallback';
    this.fallback.hidden = true;
    preview.append(this.image, this.fallback);

    this.noteEl = document.createElement('p');
    this.noteEl.id = 'share-note';
    this.noteEl.className = 'share__note';
    this.noteEl.hidden = true;

    this.lineEl = document.createElement('p');
    this.lineEl.id = 'share-line';
    this.lineEl.className = 'share__line';

    this.statusEl = document.createElement('p');
    this.statusEl.id = 'share-status';
    this.statusEl.className = 'share__status';

    this.urlEl = document.createElement('p');
    this.urlEl.id = 'share-url';
    this.urlEl.className = 'share__url';

    const actions = document.createElement('div');
    actions.className = 'share__actions';
    this.saveBtn = makeButton('share-save', 'btn btn--primary share__action');
    this.shareBtn = makeButton('share-share', 'btn btn--ghost share__action');
    this.shareBtn.hidden = true;
    this.copyBtn = makeButton('share-copy', 'btn btn--ghost share__action');
    this.closeBtn = makeButton('share-close', 'btn btn--text share__action');
    actions.append(this.saveBtn, this.shareBtn, this.copyBtn, this.closeBtn);

    this.hintEl = document.createElement('p');
    this.hintEl.id = 'share-hint';
    this.hintEl.className = 'share__hint';

    panel.append(
      head,
      this.formatsEl,
      this.hideNameBtn,
      preview,
      this.noteEl,
      this.lineEl,
      this.statusEl,
      this.urlEl,
      actions,
      this.hintEl,
    );
    this.root.appendChild(panel);
    document.body.appendChild(this.root);

    const { signal } = this.abort;
    this.root.addEventListener(
      'click',
      (event) => {
        if (event.target === this.root) this.close();
      },
      { signal },
    );
    this.closeTop.addEventListener('click', () => this.close(), { signal });
    this.closeBtn.addEventListener('click', () => this.close(), { signal });
    this.formatSquare.addEventListener('click', () => this.setFormat('square', true), { signal });
    this.formatStory.addEventListener('click', () => this.setFormat('story', true), { signal });
    this.hideNameBtn.addEventListener('click', () => this.toggleHideName(), { signal });
    this.saveBtn.addEventListener('click', () => this.save(), { signal });
    this.copyBtn.addEventListener('click', () => void this.copyLink(), { signal });
    this.shareBtn.addEventListener('click', () => void this.share(), { signal });
    window.addEventListener('keydown', (event) => this.onKeyDown(event), { capture: true, signal });
  }

  get openState(): boolean {
    return this.isOpen;
  }

  get currentFormat(): ShareCardFormat {
    return this.format;
  }

  get hideNameState(): boolean {
    return this.hideName;
  }

  /** Sync the game's Reduce Motion setting; the card pixels stay identical. */
  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = Boolean(reduced);
    this.root.classList.toggle('share--reduce', this.reducedMotion);
    if (this.isOpen && this.reducedMotion) this.root.classList.add('is-open');
  }

  /** Calm Play uses no sound, pulse or confetti; the same static card stays. */
  setCalmMode(calm: boolean): void {
    this.calmPlay = Boolean(calm);
    this.root.classList.toggle('share--calm', this.calmPlay);
  }

  /** One-tap entry: open the preview with the last format and render immediately. */
  open(data: ShareCardData): void {
    if (!this.isOpen) {
      this.lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
    this.data = { ...data };
    this.locale = data.locale === 'zh' || data.locale === 'en' ? data.locale : resolveShareLocale();
    this.reducedMotion = typeof data.reducedMotion === 'boolean' ? data.reducedMotion : systemReducedMotion();
    this.calmPlay = Boolean(data.calmPlay) || this.root.classList.contains('share--calm');
    this.root.classList.toggle('share--reduce', this.reducedMotion);
    this.root.classList.toggle('share--calm', this.calmPlay);
    this.hideName = typeof data.hideName === 'boolean' ? data.hideName : readShareHideName();
    this.images.clear();
    this.currentImage = null;
    this.currentFile = null;
    this.isOpen = true;
    this.root.hidden = false;
    this.root.classList.remove('is-open');
    this.applyStrings();
    this.setFormat(readShareFormat(), false);
    if (!this.reducedMotion) {
      // Restart the calm opacity fade from 0; no slide, scale or stamp.
      void this.root.offsetWidth;
    }
    this.root.classList.add('is-open');
    try {
      this.closeTop.focus();
    } catch {
      /* Focus is best effort. */
    }
  }

  /** Follow the app language while the preview is open, including the card image. */
  setLocale(locale: ShareLocale): void {
    if (!this.isOpen || this.locale === locale) return;
    this.locale = locale;
    this.images.clear();
    this.currentImage = null;
    this.currentFile = null;
    this.applyStrings();
    this.renderCurrent();
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.root.classList.remove('is-open');
    this.root.hidden = true;
    this.noteEl.hidden = true;
    this.statusEl.textContent = '';
    this.currentImage = null;
    this.currentFile = null;
    this.images.clear();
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

  destroy(): void {
    this.isOpen = false;
    this.abort.abort();
    this.root.remove();
  }

  private t(key: ShareStringKey, vars?: StatusVars): string {
    return shareT(key, this.locale, vars);
  }

  private setStatus(text: string): void {
    this.statusEl.textContent = text;
  }

  private applyStrings(): void {
    this.titleEl.textContent = this.t('share.title');
    this.saveBtn.textContent = this.t('share.save');
    this.shareBtn.textContent = this.t('share.share');
    this.copyBtn.textContent = this.t('share.copyLink');
    this.closeBtn.textContent = this.t('share.close');
    this.closeTop.setAttribute('aria-label', this.t('share.closeLabel'));
    this.formatsEl.setAttribute('aria-label', this.t('share.formatsLabel'));
    this.formatSquare.textContent = this.t('share.square');
    this.formatStory.textContent = this.t('share.story');
    this.applyHideNameState();
    this.hintEl.textContent = this.t('share.hint');
    this.urlEl.textContent = this.t('share.url');
    this.urlEl.setAttribute('aria-label', this.t('share.linkLabel'));
    this.noteEl.textContent = this.t('share.noLinkNote');
    this.lineEl.textContent = shareLine(this.data.score ?? 0, this.locale);
  }

  private applyHideNameState(): void {
    this.hideNameBtn.textContent = this.t('share.hideName');
    this.hideNameBtn.setAttribute('aria-label', this.t('share.hideNameLabel'));
    this.hideNameBtn.setAttribute('aria-pressed', String(this.hideName));
    this.hideNameBtn.classList.toggle('is-on', this.hideName);
  }

  private toggleHideName(): void {
    this.hideName = !this.hideName;
    writeShareHideName(this.hideName);
    this.applyHideNameState();
    this.images.clear();
    this.setStatus('');
    this.renderCurrent();
  }

  private setFormat(format: ShareCardFormat, persist: boolean): void {
    this.format = format === 'story' ? 'story' : 'square';
    if (persist) writeShareFormat(this.format);
    const square = this.format === 'square';
    this.formatSquare.classList.toggle('is-on', square);
    this.formatSquare.setAttribute('aria-pressed', String(square));
    this.formatStory.classList.toggle('is-on', !square);
    this.formatStory.setAttribute('aria-pressed', String(!square));
    this.renderCurrent();
  }

  private renderCurrent(): void {
    this.setStatus('');
    this.fallback.hidden = true;
    let image: ShareCardImage | null = this.images.get(this.format) ?? null;
    if (!image) {
      try {
        image = renderShareCard(
          {
            ...this.data,
            locale: this.locale,
            hideName: this.hideName,
            reducedMotion: this.reducedMotion,
            calmPlay: this.calmPlay,
          },
          this.format,
        );
        this.images.set(this.format, image);
      } catch {
        image = null;
      }
    }
    this.currentImage = image;
    if (!image) {
      this.currentFile = null;
      this.image.hidden = true;
      this.image.removeAttribute('src');
      this.image.alt = '';
      this.fallback.hidden = false;
      this.fallback.textContent = this.t('share.renderFailed');
      this.noteEl.hidden = true;
      this.shareBtn.hidden = true;
      this.setStatus(this.t('share.renderFailed'));
      return;
    }

    this.currentFile = makeShareFile(image);
    this.image.src = image.dataUrl;
    this.image.hidden = false;
    this.noteEl.hidden = false;
    this.image.alt = this.t('share.imageAlt', {
      skin: image.skinName,
      score: formatShareScore(image.score),
      level: image.level,
    });
    this.shareBtn.hidden = !canShareFile(this.currentFile);
  }

  private save(): void {
    const image = this.currentImage;
    if (!image) {
      this.setStatus(this.t('share.renderFailed'));
      return;
    }
    const filename = `neon-dodge-${image.skinId}-${image.width}x${image.height}.png`;
    const ok = downloadImage(image.dataUrl, filename);
    this.setStatus(this.t(ok ? 'share.saved' : 'share.saveFailed'));
  }

  private async copyLink(): Promise<void> {
    this.setStatus('');
    const ok = await copyShareLink(SHARE_URL);
    if (!this.isOpen) return;
    this.setStatus(this.t(ok ? 'share.copied' : 'share.copyFailed'));
  }

  private async share(): Promise<void> {
    if (this.sharing) return;
    const file = this.currentFile;
    if (!file) {
      this.shareBtn.hidden = true;
      this.setStatus(this.t('share.shareUnavailable'));
      return;
    }
    this.sharing = true;
    try {
      this.setStatus('');
      const outcome = await shareImageFile(file, shareLine(this.data.score ?? 0, this.locale), SHARE_TITLE);
      // Wave 5b: completed shares only, even if the preview closed mid-sheet.
      if (outcome === 'shared') recordShareCompleted();
      if (!this.isOpen) return;
      if (outcome === 'shared') {
        this.setStatus(this.t('share.shared'));
      } else if (outcome === 'cancelled') {
        this.setStatus(this.t('share.shareCancelled'));
      } else if (outcome === 'unsupported') {
        this.shareBtn.hidden = true;
        this.setStatus(this.t('share.shareUnavailable'));
      } else {
        this.setStatus(this.t('share.shareFailed'));
      }
    } finally {
      this.sharing = false;
    }
  }

  private onKeyDown(event: KeyboardEvent): void {
    if (!this.isOpen) return;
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
    // Stop game keys reaching the playfield/InputController while the preview is open.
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
      this.root.querySelectorAll<HTMLElement>('button:not([hidden]):not([disabled])'),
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

/** Exported for tests and for callers that need the exact site/url constants. */
export { SHARE_SITE, SHARE_URL, SHARE_TITLE };
