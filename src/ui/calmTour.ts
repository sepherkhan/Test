/**
 * Pass F item 3: FIRST-RUN CALM TOUR overlay.
 *
 * Four static cards (no timers, no motion). Next advances or finishes card 4;
 * Skip is available on card 1 only. The Game controller owns the done key.
 */

import { CALM_TOUR_CARDS, calmTourButtonCopy, calmTourCardCopy } from '../game/calmTour';
import { getLang } from '../i18n';

export type CalmTourFinishReason = 'skip' | 'complete';

export interface CalmTourHandlers {
  onFinish: (reason: CalmTourFinishReason) => void;
}

function byId<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing #${id}`);
  return node as T;
}

export class CalmTourUI {
  private readonly root: HTMLElement;
  private readonly card: HTMLElement;
  private readonly title: HTMLElement;
  private readonly text: HTMLElement;
  private readonly skipBtn: HTMLButtonElement;
  private readonly nextBtn: HTMLButtonElement;
  private readonly host: HTMLElement | null;
  private readonly handlers: CalmTourHandlers;
  private readonly abort = new AbortController();
  private isOpenFlag = false;
  private index = 0;

  constructor(handlers: CalmTourHandlers) {
    this.handlers = handlers;
    this.root = byId<HTMLElement>('calm-tour');
    this.card = byId<HTMLElement>('calm-tour-card');
    this.title = byId<HTMLElement>('calm-tour-title');
    this.text = byId<HTMLElement>('calm-tour-text');
    this.skipBtn = byId<HTMLButtonElement>('btn-calm-tour-skip');
    this.nextBtn = byId<HTMLButtonElement>('btn-calm-tour-next');
    this.host = document.getElementById('app');

    const options = { signal: this.abort.signal };
    this.nextBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.next();
    }, options);
    this.skipBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      this.skip();
    }, options);
    window.addEventListener('nd-langchange', () => this.refreshLanguage(), options);
  }

  get isOpen(): boolean {
    return this.isOpenFlag;
  }

  get currentCard(): number {
    return this.index;
  }

  open(): void {
    this.index = 0;
    this.isOpenFlag = true;
    this.root.hidden = false;
    this.host?.setAttribute('data-calm-tour', 'open');
    this.render();
    this.focusNext();
  }

  close(): void {
    this.isOpenFlag = false;
    this.root.hidden = true;
    this.host?.removeAttribute('data-calm-tour');
  }

  refreshLanguage(): void {
    if (!this.isOpenFlag) return;
    this.render();
  }

  destroy(): void {
    this.close();
    this.abort.abort();
  }

  private render(): void {
    const locale = getLang();
    const card = CALM_TOUR_CARDS[this.index] ?? CALM_TOUR_CARDS[0];
    const copy = calmTourCardCopy(this.index, locale);
    const buttons = calmTourButtonCopy(locale);
    const step = String(this.index + 1);
    this.title.textContent = copy.title;
    this.text.textContent = copy.body;
    this.nextBtn.textContent = buttons.next;
    this.skipBtn.textContent = buttons.skip;
    this.skipBtn.hidden = this.index !== 0;
    this.card.dataset.card = card.id;
    this.card.dataset.step = step;
    this.root.dataset.card = card.id;
    this.root.dataset.step = step;
  }

  private focusNext(): void {
    try {
      this.nextBtn.focus({ preventScroll: true });
    } catch {
      /* Focus is an enhancement only. */
    }
  }

  private next(): void {
    if (!this.isOpenFlag) return;
    if (this.index >= CALM_TOUR_CARDS.length - 1) {
      this.close();
      this.handlers.onFinish('complete');
      return;
    }
    this.index++;
    this.render();
    this.focusNext();
  }

  private skip(): void {
    if (!this.isOpenFlag || this.index !== 0) return;
    this.close();
    this.handlers.onFinish('skip');
  }
}
