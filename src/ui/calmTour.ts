/**
 * PASS J item 5: FIRST-RUN GUIDE REFRESH overlay.
 *
 * Three static cards (no timers, no motion, no sound). The primary button is
 * Next on cards 1-2 and Start First Run on card 3. Skip stays in the same place
 * on every card. Focus moves to the title on each card change. The Game
 * controller owns the done key; this view writes no storage.
 */

import {
  CALM_TOUR_CARDS,
  calmTourButtonCopy,
  calmTourCardCopy,
  calmTourProgress,
  calmTourVisualWord,
} from '../game/calmTour';
import { getLang } from '../i18n';

export type CalmTourFinishReason = 'start' | 'skip';

export interface CalmTourHandlers {
  onStart: () => void;
  onSkip: () => void;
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
  private readonly progress: HTMLElement;
  private readonly word: HTMLElement;
  private readonly visuals: Record<string, HTMLElement>;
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
    this.progress = byId<HTMLElement>('calm-tour-progress');
    this.word = byId<HTMLElement>('calm-tour-visual-word');
    this.visuals = {
      move: byId<HTMLElement>('calm-tour-visual-move'),
      calm: byId<HTMLElement>('calm-tour-visual-calm'),
      thumb: byId<HTMLElement>('calm-tour-visual-thumb'),
    };
    this.skipBtn = byId<HTMLButtonElement>('btn-calm-tour-skip');
    this.nextBtn = byId<HTMLButtonElement>('btn-calm-tour-next');
    this.host = document.getElementById('app');

    const options = { signal: this.abort.signal };
    this.nextBtn.addEventListener(
      'click',
      (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.primary();
      },
      options,
    );
    this.skipBtn.addEventListener(
      'click',
      (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.skip();
      },
      options,
    );
    window.addEventListener(
      'keydown',
      (event) => {
        if (!this.isOpenFlag) return;
        if (event.key !== 'Escape' && event.key !== 'Esc') return;
        event.preventDefault();
        event.stopPropagation();
        this.close();
      },
      options,
    );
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
    this.focusTitle();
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
    const isLast = this.index >= CALM_TOUR_CARDS.length - 1;
    const step = String(this.index + 1);
    this.title.textContent = copy.title;
    this.text.textContent = copy.body;
    this.progress.textContent = calmTourProgress(this.index, locale);
    this.word.textContent = calmTourVisualWord(locale);
    this.nextBtn.textContent = isLast ? buttons.start : buttons.next;
    this.skipBtn.textContent = buttons.skip;
    this.skipBtn.hidden = false;
    for (const [id, visual] of Object.entries(this.visuals)) {
      visual.hidden = id !== card.id;
    }
    this.card.dataset.card = card.id;
    this.card.dataset.step = step;
    this.root.dataset.card = card.id;
    this.root.dataset.step = step;
  }

  private focusTitle(): void {
    try {
      this.title.focus({ preventScroll: true });
    } catch {
      /* Focus is an enhancement only. */
    }
  }

  private primary(): void {
    if (!this.isOpenFlag) return;
    if (this.index >= CALM_TOUR_CARDS.length - 1) {
      this.close();
      this.handlers.onStart();
      return;
    }
    this.index++;
    this.render();
    this.focusTitle();
  }

  private skip(): void {
    if (!this.isOpenFlag) return;
    this.close();
    this.handlers.onSkip();
  }
}
