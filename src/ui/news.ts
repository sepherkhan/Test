/**
 * Pass D "What's new" card.
 *
 * A calm modal over Home: exact patch-notes text, one dismiss button, backdrop
 * tap and Esc. Normal and Calm Play fade in/out in 160 ms (no slide or scale);
 * Reduce Motion shows and hides instantly and wins when both are on.
 * The card never starts a run, opens anything behind it, plays a sound, or
 * dismisses itself on a timer.
 */

import { newsFadeMs } from '../game/news';
import { NEWS_COPY, type Locale, type NewsLocaleCopy } from '../game/strings';

export interface NewsUIHandlers {
  /** Called once when the player dismisses the card (button, backdrop or Esc). */
  onDismiss: () => void;
}

export interface NewsUIOptions {
  /** Element that receives the layer. Defaults to #app, then body. */
  host?: HTMLElement | null;
}

function isCalmValue(value: string | null | undefined): boolean {
  return value === 'true' || value === '1';
}

/** Read Calm Play from either the Calm Play branch app flag or its plain nd.calmPlay key. */
export function readCalmPlayMode(app: HTMLElement | null = document.getElementById('app')): boolean {
  if (app?.dataset.calm === 'true') return true;
  try {
    return isCalmValue(window.localStorage.getItem('nd.calmPlay'));
  } catch {
    return false;
  }
}

/** Locale for the card: explicit option, nd.lang, or html lang; English by default. */
export function readNewsLocale(): Locale {
  try {
    const stored = window.localStorage.getItem('nd.lang');
    if (stored === 'zh') return 'zh';
    if (stored === 'en') return 'en';
  } catch {
    /* Storage blocked: fall through to the document language. */
  }
  if (typeof document !== 'undefined' && document.documentElement.lang.toLowerCase().startsWith('zh')) {
    return 'zh';
  }
  return 'en';
}

export class NewsUI {
  private readonly handlers: NewsUIHandlers;
  private readonly abort = new AbortController();
  private readonly root: HTMLElement;
  private readonly card: HTMLElement;
  private readonly title: HTMLElement;
  private readonly headlines: HTMLUListElement;
  private readonly body: HTMLUListElement;
  private readonly closing: HTMLElement;
  private readonly okBtn: HTMLButtonElement;
  private readonly host: HTMLElement;

  private calm = false;
  private reducedMotion = false;
  private visible = false;
  private dismissing = false;
  private hideTimer = 0;

  constructor(handlers: NewsUIHandlers, options: NewsUIOptions = {}) {
    this.handlers = handlers;
    this.host = options.host ?? document.getElementById('app') ?? document.body;

    const root = document.createElement('div');
    root.id = 'news-layer';
    root.className = 'news-layer';
    root.hidden = true;
    root.setAttribute('role', 'presentation');

    const backdrop = document.createElement('div');
    backdrop.className = 'news-backdrop';
    backdrop.setAttribute('aria-hidden', 'true');

    const card = document.createElement('div');
    card.id = 'news-card';
    card.className = 'news-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-labelledby', 'news-title');

    const title = document.createElement('h2');
    title.id = 'news-title';
    title.className = 'news-card__title';

    const headlines = document.createElement('ul');
    headlines.id = 'news-headlines';
    headlines.className = 'news-card__headlines';

    const body = document.createElement('ul');
    body.id = 'news-body';
    body.className = 'news-card__body';

    const closing = document.createElement('p');
    closing.id = 'news-closing';
    closing.className = 'news-card__closing';

    const actions = document.createElement('div');
    actions.className = 'news-card__actions';

    const okBtn = document.createElement('button');
    okBtn.id = 'news-ok';
    okBtn.type = 'button';
    okBtn.className = 'news-card__ok';

    actions.append(okBtn);
    card.append(title, headlines, body, closing, actions);
    root.append(backdrop, card);
    this.host.appendChild(root);

    this.root = root;
    this.card = card;
    this.title = title;
    this.headlines = headlines;
    this.body = body;
    this.closing = closing;
    this.okBtn = okBtn;

    const { signal } = this.abort;

    // Button: one tap dismisses.
    okBtn.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.dismiss();
      },
      { signal },
    );

    // Backdrop tap closes the card only; the menu underneath never receives it.
    root.addEventListener(
      'click',
      (e) => {
        if (e.target !== root && e.target !== backdrop) return;
        e.preventDefault();
        e.stopPropagation();
        this.dismiss();
      },
      { signal },
    );
    backdrop.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.dismiss();
      },
      { signal },
    );

    // Esc closes only the card. Capture phase keeps it ahead of the game's pause key.
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Escape' || !this.visible || this.dismissing) return;
        e.preventDefault();
        e.stopPropagation();
        this.dismiss();
      },
      { signal, capture: true },
    );

    // Swallow taps on the card body so they never reach a control behind it.
    card.addEventListener(
      'click',
      (e) => {
        e.stopPropagation();
      },
      { signal },
    );

    this.render('en');
  }

  get isOpen(): boolean {
    return this.visible;
  }

  get isClosing(): boolean {
    return this.dismissing;
  }

  /** Update motion mode. Reduce Motion wins when both Calm Play and Reduce Motion are on. */
  setMotion(calm: boolean, reducedMotion: boolean): void {
    this.calm = Boolean(calm);
    this.reducedMotion = Boolean(reducedMotion);
    this.applyMotionClass();
    // If Reduce Motion turns on during the 160 ms fade-out, finish at once.
    if (this.reducedMotion && this.dismissing && this.hideTimer !== 0) {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = 0;
      this.finishHide();
    }
  }

  /** Render one locale's exact copy and show the layer, fading in over 160 ms (instant in RM). */
  open(locale: Locale = readNewsLocale()): void {
    if (this.visible) return;
    if (this.hideTimer !== 0) {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = 0;
    }
    this.dismissing = false;
    this.render(locale);
    this.applyMotionClass();
    this.root.hidden = false;
    // Start from opacity 0 so the 160 ms fade-in runs; Reduce Motion skips it.
    void this.root.offsetWidth;
    this.root.classList.add('is-open');
    this.visible = true;
    try {
      this.okBtn.focus({ preventScroll: true });
    } catch {
      /* Focus is an enhancement; the card still dismisses by tap or Esc. */
    }
  }

  /**
   * Hide without dismissing or writing the seen flag (for example, if an update
   * prompt arrives first). The card can show again later.
   */
  suspend(): void {
    if (!this.visible || this.dismissing) return;
    this.hide(true);
  }

  /** Remove the layer without marking the card seen. Used on game teardown. */
  destroy(): void {
    if (this.hideTimer !== 0) {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = 0;
    }
    this.abort.abort();
    this.root.remove();
    this.visible = false;
    this.dismissing = false;
  }

  private dismiss(): void {
    if (!this.visible || this.dismissing) return;
    this.dismissing = true;
    // Persist the seen flag immediately, before the fade completes.
    this.handlers.onDismiss();
    this.hide(false);
  }

  private hide(fromSuspend: boolean): void {
    const fade = newsFadeMs(this.reducedMotion);
    if (fade === 0) {
      this.finishHide();
      return;
    }
    this.root.classList.remove('is-open');
    this.hideTimer = window.setTimeout(() => {
      this.hideTimer = 0;
      this.finishHide();
    }, fade);
    if (fromSuspend) this.dismissing = true;
  }

  private finishHide(): void {
    this.root.classList.remove('is-open');
    this.root.hidden = true;
    this.visible = false;
    this.dismissing = false;
  }

  private applyMotionClass(): void {
    this.root.classList.toggle('is-calm', this.calm);
    this.root.classList.toggle('is-reduced-motion', this.reducedMotion);
  }

  private render(locale: Locale): void {
    const id: Locale = locale === 'zh' ? 'zh' : 'en';
    const copy: NewsLocaleCopy = NEWS_COPY[id];
    this.title.textContent = copy.title;
    this.headlines.replaceChildren(
      ...copy.headlines.map((line) => {
        const li = document.createElement('li');
        li.textContent = line;
        return li;
      }),
    );
    this.body.replaceChildren(
      ...copy.body.map((line) => {
        const li = document.createElement('li');
        li.textContent = line;
        return li;
      }),
    );
    this.closing.textContent = copy.closing;
    this.okBtn.textContent = copy.ok;
    this.okBtn.setAttribute('aria-label', copy.a11y);
    this.card.lang = id === 'zh' ? 'zh-CN' : 'en';
  }
}
