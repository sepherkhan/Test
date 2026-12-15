/** DOM user interface: screens, HUD, animated numbers, countdown and confetti. */

import { SHIELD } from '../game/config';
import { clamp } from '../game/math';
import type { GameScreen, RunResult } from '../game/types';

export interface UIHandlers {
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onRestart: () => void;
  onMenu: () => void;
  onSoundToggle: () => void;
}

const CONFETTI_COLORS = ['#22d3ee', '#3b82f6', '#8b5cf6', '#f472b6', '#ffc53d', '#fff3c4', '#ff2d55'];

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`NEON DODGE: missing element #${id}`);
  return el as T;
}

function formatScore(value: number): string {
  return Math.floor(value).toLocaleString('en-US');
}

export function formatTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export class UI {
  private readonly abort = new AbortController();
  private readonly handlers: UIHandlers;

  private readonly app: HTMLElement;
  private readonly screenMenu: HTMLElement;
  private readonly screenPause: HTMLElement;
  private readonly screenOver: HTMLElement;
  private readonly overCard: HTMLElement;
  private readonly confettiBox: HTMLElement;
  private readonly countdown: HTMLElement;

  private readonly hudScore: HTMLElement;
  private readonly hudTime: HTMLElement;
  private readonly shieldPill: HTMLElement;
  private readonly shieldTime: HTMLElement;
  private readonly shieldBar: HTMLElement;

  private readonly menuBest: HTMLElement;
  private readonly finalScore: HTMLElement;
  private readonly finalBest: HTMLElement;
  private readonly finalTime: HTMLElement;
  private readonly btnSound: HTMLButtonElement;

  private hudScoreText = '';
  private hudTimeText = '';
  private shieldText = '';
  private shieldOn = false;
  private pillExpiring = false;
  private countdownText: string | null = null;
  private counterRaf = 0;
  private confettiTimer = 0;
  private readonly reducedMotion: boolean;

  constructor(handlers: UIHandlers) {
    this.handlers = handlers;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.app = byId('app');
    this.screenMenu = byId('screen-menu');
    this.screenPause = byId('screen-pause');
    this.screenOver = byId('screen-over');
    this.overCard = byId('over-card');
    this.confettiBox = byId('confetti');
    this.countdown = byId('countdown');

    this.hudScore = byId('hud-score');
    this.hudTime = byId('hud-time');
    this.shieldPill = byId('shield-pill');
    this.shieldTime = byId('shield-time');
    this.shieldBar = byId('shield-bar');

    this.menuBest = byId('menu-best');
    this.finalScore = byId('final-score');
    this.finalBest = byId('final-best');
    this.finalTime = byId('final-time');
    this.btnSound = byId<HTMLButtonElement>('btn-sound');

    this.bind();
  }

  private bind(): void {
    const { signal } = this.abort;
    const wire = (id: string, fn: () => void) => {
      const btn = byId<HTMLButtonElement>(id);
      btn.addEventListener(
        'click',
        (e) => {
          e.preventDefault();
          // Drop focus so Space/Enter never re-trigger a clicked button.
          btn.blur();
          fn();
        },
        { signal },
      );
    };

    wire('btn-start', () => this.handlers.onStart());
    wire('btn-pause', () => this.handlers.onPause());
    wire('btn-resume', () => this.handlers.onResume());
    wire('btn-restart-pause', () => this.handlers.onRestart());
    wire('btn-menu-pause', () => this.handlers.onMenu());
    wire('btn-restart', () => this.handlers.onRestart());
    wire('btn-menu', () => this.handlers.onMenu());
    wire('btn-sound', () => this.handlers.onSoundToggle());
  }

  destroy(): void {
    this.abort.abort();
    cancelAnimationFrame(this.counterRaf);
    window.clearTimeout(this.confettiTimer);
  }

  /** Show exactly one screen (or none, during gameplay). */
  setState(state: GameScreen): void {
    this.app.dataset.state = state;
    this.screenMenu.classList.toggle('show', state === 'menu');
    this.screenPause.classList.toggle('show', state === 'paused');
    this.screenOver.classList.toggle('show', state === 'gameover');
    if (state !== 'playing') this.setCountdown(null);
  }

  setBest(best: number): void {
    this.menuBest.textContent = formatScore(best);
  }

  setSound(on: boolean): void {
    this.btnSound.setAttribute('aria-pressed', String(on));
    const label = on ? 'Mute sound' : 'Turn sound on';
    this.btnSound.setAttribute('aria-label', label);
    this.btnSound.title = label;
  }

  /** Refresh the in-game HUD. Writes to the DOM only when a value actually changed. */
  updateHud(score: number, time: number, shieldTime: number): void {
    const scoreText = formatScore(score);
    if (scoreText !== this.hudScoreText) {
      this.hudScoreText = scoreText;
      this.hudScore.textContent = scoreText;
    }
    const timeText = formatTime(time);
    if (timeText !== this.hudTimeText) {
      this.hudTimeText = timeText;
      this.hudTime.textContent = timeText;
    }

    const active = shieldTime > 0;
    if (active !== this.shieldOn) {
      this.shieldOn = active;
      this.shieldPill.classList.toggle('is-on', active);
    }
    if (active) {
      const label = `${Math.min(shieldTime, SHIELD.duration).toFixed(1)}s`;
      if (label !== this.shieldText) {
        this.shieldText = label;
        this.shieldTime.textContent = label;
      }
      this.shieldBar.style.transform = `scaleX(${clamp(shieldTime / SHIELD.duration, 0, 1).toFixed(3)})`;
      const expiring = shieldTime < SHIELD.expireWarn;
      if (expiring !== this.pillExpiring) {
        this.pillExpiring = expiring;
        this.shieldPill.classList.toggle('is-expiring', expiring);
      }
    } else if (this.pillExpiring) {
      this.pillExpiring = false;
      this.shieldPill.classList.remove('is-expiring');
    }
  }

  /** Little scale "bump" on the HUD score (used when a bonus is collected). */
  bumpScore(): void {
    const el = this.hudScore;
    el.classList.remove('is-bump');
    // Force a reflow so the animation restarts even on rapid pickups.
    void el.offsetWidth;
    el.classList.add('is-bump');
  }

  setCountdown(text: string | null): void {
    if (text === null) {
      if (this.countdownText !== null) {
        this.countdownText = null;
        this.countdown.classList.remove('is-on', 'pop');
        this.countdown.textContent = '';
      }
      return;
    }
    if (text === this.countdownText) return;
    this.countdownText = text;
    this.countdown.textContent = text;
    this.countdown.classList.add('is-on');
    this.countdown.classList.remove('pop');
    void this.countdown.offsetWidth;
    this.countdown.classList.add('pop');
  }

  showGameOver(result: RunResult): void {
    this.clearConfetti();
    cancelAnimationFrame(this.counterRaf);
    this.overCard.classList.toggle('is-record', result.isRecord);
    this.finalBest.textContent = formatScore(result.best);
    this.finalTime.textContent = formatTime(result.time);

    if (this.reducedMotion) {
      this.finalScore.textContent = formatScore(result.score);
    } else {
      const start = performance.now();
      const target = result.score;
      const tick = (now: number) => {
        const p = clamp((now - start) / 950, 0, 1);
        const eased = 1 - Math.pow(1 - p, 3);
        this.finalScore.textContent = formatScore(target * eased);
        if (p < 1) this.counterRaf = requestAnimationFrame(tick);
      };
      this.finalScore.textContent = '0';
      this.counterRaf = requestAnimationFrame(tick);
    }
  }

  clearGameOver(): void {
    cancelAnimationFrame(this.counterRaf);
    this.clearConfetti();
    this.overCard.classList.remove('is-record');
    this.finalScore.textContent = '0';
  }

  /** Gold confetti shower for a new record. */
  confetti(): void {
    this.clearConfetti();
    if (this.reducedMotion) return;
    const frag = document.createDocumentFragment();
    const count = 34;
    for (let i = 0; i < count; i++) {
      const piece = document.createElement('i');
      const color = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
      const w = 5 + Math.random() * 6;
      piece.style.setProperty('--x', `${(Math.random() * 100).toFixed(1)}%`);
      piece.style.setProperty('--w', `${w.toFixed(1)}px`);
      piece.style.setProperty('--h', `${(w * (1.2 + Math.random() * 1.4)).toFixed(1)}px`);
      piece.style.setProperty('--c', color);
      piece.style.setProperty('--dx', `${(Math.random() * 2 - 1) * 16}vw`);
      piece.style.setProperty('--r', `${Math.round((Math.random() * 2 - 1) * 900)}deg`);
      piece.style.setProperty('--d', `${(Math.random() * 0.7).toFixed(2)}s`);
      piece.style.setProperty('--t', `${(1.9 + Math.random() * 1.5).toFixed(2)}s`);
      if (Math.random() < 0.3) piece.style.borderRadius = '50%';
      frag.appendChild(piece);
    }
    this.confettiBox.appendChild(frag);
    this.confettiTimer = window.setTimeout(() => this.clearConfetti(), 4600);
  }

  private clearConfetti(): void {
    window.clearTimeout(this.confettiTimer);
    this.confettiBox.replaceChildren();
  }
}
