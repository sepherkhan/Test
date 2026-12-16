/**
 * First-run onboarding overlay: a friendly cover and three tutorial beats.
 * Calm by design: no flashing, no timers and no sounds of its own.
 */

import { ONBOARDING_BEATS, ONBOARDING_COPY, type OnboardingPhase } from '../game/onboarding';
import { tr, uiText } from '../i18n';

export interface OnboardingHandlers {
  /** The player tapped the cover. */
  onStart: () => void;
  /** The player pressed PLAY on the last beat. */
  onComplete: () => void;
  /** The player pressed SKIP once, at any point. */
  onSkip: () => void;
}

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`NEON DODGE: missing onboarding element #${id}`);
  return el as T;
}

export class OnboardingUI {
  private readonly handlers: OnboardingHandlers;
  private readonly abort = new AbortController();
  private readonly root: HTMLElement;
  private readonly cover: HTMLButtonElement;
  private readonly tutorial: HTMLElement;
  private readonly line: HTMLElement;
  private readonly step: HTMLElement;
  private readonly dots: HTMLElement[];
  private readonly nextBtn: HTMLButtonElement;
  private readonly skipBtn: HTMLButtonElement;
  private phase: OnboardingPhase = 'closed';
  private beatIndex = 0;

  constructor(handlers: OnboardingHandlers) {
    this.handlers = handlers;
    this.root = byId('onboarding');
    this.cover = byId<HTMLButtonElement>('btn-onboarding-start');
    this.tutorial = byId('onboarding-tutorial');
    this.line = byId('onboarding-line');
    this.step = byId('onboarding-step');
    this.dots = Array.from(byId('onboarding-dots').querySelectorAll<HTMLElement>('i'));
    this.nextBtn = byId<HTMLButtonElement>('btn-onboarding-next');
    this.skipBtn = byId<HTMLButtonElement>('btn-onboarding-skip');
    const { signal } = this.abort;

    this.cover.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        if (this.phase !== 'cover') return;
        this.cover.blur();
        this.handlers.onStart();
      },
      { signal },
    );
    this.nextBtn.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        if (this.phase !== 'tutorial') return;
        this.nextBtn.blur();
        if (this.beatIndex >= ONBOARDING_BEATS.length - 1) {
          this.handlers.onComplete();
          return;
        }
        this.renderBeat(this.beatIndex + 1);
      },
      { signal },
    );
    this.skipBtn.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        if (this.phase === 'closed') return;
        this.skipBtn.blur();
        this.handlers.onSkip();
      },
      { signal },
    );

    this.cover.textContent = '';
    const eyebrow = document.createElement('span');
    eyebrow.className = 'onboarding__eyebrow';
    eyebrow.textContent = ONBOARDING_COPY.eyebrow;
    const title = document.createElement('span');
    title.className = 'onboarding__logo';
    title.textContent = ONBOARDING_COPY.title;
    const lead = document.createElement('span');
    lead.className = 'onboarding__lead';
    lead.textContent = ONBOARDING_COPY.lead;
    const start = document.createElement('span');
    start.className = 'onboarding__start';
    start.textContent = ONBOARDING_COPY.start;
    const sub = document.createElement('span');
    sub.className = 'onboarding__sub';
    sub.textContent = ONBOARDING_COPY.sub;
    this.cover.append(eyebrow, title, lead, start, sub);
    this.skipBtn.textContent = ONBOARDING_COPY.skip;
  }

  /** Re-render visible copy in the current language while the overlay stays open. */
  refreshLanguage(): void {
    if (this.phase === 'closed') return;
    this.renderBeat(this.beatIndex);
  }

  get currentPhase(): OnboardingPhase {
    return this.phase;
  }

  get currentBeat(): number {
    return this.beatIndex;
  }

  get isOpen(): boolean {
    return this.phase !== 'closed';
  }

  /** Whole-screen friendly welcome cover. */
  openCover(): void {
    this.phase = 'cover';
    this.beatIndex = 0;
    this.root.hidden = false;
    this.root.dataset.phase = 'cover';
    delete this.root.dataset.beat;
    this.cover.hidden = false;
    this.tutorial.hidden = true;
    this.skipBtn.hidden = false;
    this.renderBeat(0);
  }

  /** Show the tutorial over the level 1 playfield at a given beat. */
  openTutorial(beat = 0): void {
    this.phase = 'tutorial';
    this.root.hidden = false;
    this.root.dataset.phase = 'tutorial';
    this.cover.hidden = true;
    this.tutorial.hidden = false;
    this.skipBtn.hidden = false;
    this.renderBeat(beat);
  }

  close(): void {
    this.phase = 'closed';
    this.root.hidden = true;
    this.root.dataset.phase = 'closed';
    delete this.root.dataset.beat;
    this.tutorial.hidden = true;
    this.skipBtn.hidden = true;
  }

  destroy(): void {
    this.abort.abort();
  }

  private renderBeat(index: number): void {
    const max = ONBOARDING_BEATS.length - 1;
    const safe = Math.max(0, Math.min(max, Math.trunc(index)));
    this.beatIndex = safe;
    const beat = ONBOARDING_BEATS[safe];
    this.line.textContent = tr(`onboarding.beat.${beat.id}`);
    this.step.textContent = `${safe + 1} / ${ONBOARDING_BEATS.length}`;
    this.nextBtn.textContent = tr(safe === max ? 'onboarding.copy.play' : 'onboarding.copy.next');
    this.nextBtn.setAttribute('aria-label', uiText(safe === max ? 'onboarding.startAria' : 'onboarding.nextAria'));
    this.dots.forEach((dot, i) => {
      dot.classList.toggle('is-on', i <= safe);
      dot.classList.toggle('is-current', i === safe);
    });
    if (this.phase === 'tutorial') this.root.dataset.beat = String(safe);
    // The first beat names the section for screen readers.
    this.root.setAttribute(
      'aria-label',
      this.phase === 'cover'
        ? tr('onboarding.welcome')
        : uiText('onboarding.stepAria', { n: safe + 1, total: ONBOARDING_BEATS.length }),
    );
  }
}
