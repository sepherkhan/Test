/**
 * First-run tutorial overlay: three calm beats inside level 1.
 * The bottom panel has one static glyph and one line. Skip is a fixed 44 x 44
 * target at the top-right, left of the pause button, and moves above the panel
 * if large text makes them overlap.
 */

import {
  TUTORIAL_BEATS,
  tutorialLine,
  getLang,
  type OnboardingPhase,
} from '../game/firstRun';
import { t } from '../game/strings';

export interface OnboardingHandlers {
  /** The player pressed Skip once, at any point. */
  onSkip: () => void;
}

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`NEON DODGE: missing onboarding element #${id}`);
  return el as T;
}

const GLYPHS: Readonly<Record<string, string>> = {
  turn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4"/></svg>',
  slow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v14M8 14l4 4 4-4M5 21h14"/></svg>',
  dodge:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 22 20H2L12 3Z"/><path d="M12 9v5M12 17h.01"/></svg>',
};

export class OnboardingUI {
  private readonly handlers: OnboardingHandlers;
  private readonly abort = new AbortController();
  private readonly root: HTMLElement;
  private readonly tutorial: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly glyph: HTMLElement;
  private readonly line: HTMLElement;
  private readonly skipBtn: HTMLButtonElement;
  private phase: OnboardingPhase = 'closed';
  private beatIndex = 0;
  private resizeObserver: ResizeObserver | null = null;

  constructor(handlers: OnboardingHandlers) {
    this.handlers = handlers;
    this.root = byId('onboarding');
    this.tutorial = byId('onboarding-tutorial');
    this.panel = byId('onboarding-panel');
    this.glyph = byId('onboarding-glyph');
    this.line = byId('onboarding-line');
    this.skipBtn = byId<HTMLButtonElement>('btn-onboarding-skip');
    const { signal } = this.abort;

    this.skipBtn.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (this.phase === 'closed') return;
        this.skipBtn.blur();
        this.handlers.onSkip();
      },
      { signal },
    );

    const updateCopy = (): void => this.refreshText();
    window.addEventListener('nd-langchange', updateCopy, { signal });
    window.addEventListener('resize', () => this.positionSkip(), { signal });
    window.addEventListener('orientationchange', () => this.positionSkip(), { signal });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', () => this.positionSkip(), { signal });
    }
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.positionSkip());
      this.resizeObserver.observe(this.panel);
    }
    this.refreshText();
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
    return this.phase === 'tutorial';
  }

  /** Show the tutorial over the level 1 playfield at a given beat. */
  openTutorial(beat = 0): void {
    this.phase = 'tutorial';
    this.root.hidden = false;
    this.root.dataset.phase = 'tutorial';
    this.tutorial.hidden = false;
    this.skipBtn.hidden = false;
    this.renderBeat(beat);
    window.requestAnimationFrame(() => this.positionSkip());
  }

  /** Change the active beat and keep saved progress in sync through Game. */
  setBeat(beat: number): void {
    if (this.phase !== 'tutorial') return;
    this.renderBeat(beat);
  }

  close(): void {
    this.phase = 'closed';
    this.root.hidden = true;
    this.root.dataset.phase = 'closed';
    delete this.root.dataset.beat;
    this.tutorial.hidden = true;
    this.skipBtn.hidden = true;
    this.skipBtn.style.top = '';
  }

  destroy(): void {
    this.abort.abort();
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
  }

  /** Refresh the line and Skip label for the active language. */
  refreshText(): void {
    const lang = getLang();
    const skip = t('tut.skip', lang);
    this.skipBtn.textContent = skip;
    this.skipBtn.setAttribute('aria-label', skip);
    if (this.phase === 'tutorial') {
      const safe = Math.max(0, Math.min(TUTORIAL_BEATS.length - 1, this.beatIndex));
      this.line.textContent = tutorialLine(safe, lang);
      window.requestAnimationFrame(() => this.positionSkip());
    }
  }

  private renderBeat(index: number): void {
    const max = TUTORIAL_BEATS.length - 1;
    const safe = Math.max(0, Math.min(max, Math.trunc(index)));
    this.beatIndex = safe;
    const beat = TUTORIAL_BEATS[safe];
    const lang = getLang();
    this.line.textContent = tutorialLine(safe, lang);
    this.glyph.innerHTML = GLYPHS[beat.glyph] ?? GLYPHS.turn;
    this.root.dataset.beat = String(safe);
    this.root.setAttribute('aria-label', `How to play, step ${safe + 1} of ${TUTORIAL_BEATS.length}`);
    window.requestAnimationFrame(() => this.positionSkip());
  }

  /** Keep Skip at 44 px and move it above the panel if large text overlaps them. */
  private positionSkip(): void {
    if (this.phase === 'closed' || this.root.hidden) return;
    this.skipBtn.style.top = '';
    const panelRect = this.panel.getBoundingClientRect();
    const skipRect = this.skipBtn.getBoundingClientRect();
    if (skipRect.bottom + 8 > panelRect.top) {
      const top = Math.max(8, panelRect.top - skipRect.height - 8);
      this.skipBtn.style.top = `${Math.round(top)}px`;
    }
  }
}
