/** DOM user interface: screens, HUD, animated numbers, countdown, glows and confetti. */

import { JUICE, SHIELD } from '../game/config';
import { clamp } from '../game/math';
import type { GameScreen, RunResult } from '../game/types';

export interface UIHandlers {
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onRestart: () => void;
  onMenu: () => void;
  onSoundToggle: () => void;
  onShop: () => void;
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
  private readonly screenShop: HTMLElement;
  private readonly overCard: HTMLElement;
  private readonly confettiBox: HTMLElement;
  private readonly countdown: HTMLElement;
  private readonly edgeGlow: HTMLElement;
  private readonly feverGlow: HTMLElement;

  private readonly hudScore: HTMLElement;
  private readonly hudTime: HTMLElement;
  private readonly shieldPill: HTMLElement;
  private readonly shieldTime: HTMLElement;
  private readonly shieldBar: HTMLElement;
  private readonly feverPill: HTMLElement;
  private readonly feverTime: HTMLElement;
  private readonly feverBar: HTMLElement;

  private readonly menuBest: HTMLElement;
  private readonly menuCoins: HTMLElement;
  private readonly shopCoins: HTMLElement;
  private readonly finalScore: HTMLElement;
  private readonly finalBest: HTMLElement;
  private readonly finalTime: HTMLElement;
  private readonly finalSparks: HTMLElement;
  private readonly finalSparksDetail: HTMLElement;
  private readonly finalBalance: HTMLElement;
  private readonly btnSound: HTMLButtonElement;

  private hudScoreText = '';
  private hudTimeText = '';
  private shieldText = '';
  private shieldOn = false;
  private pillExpiring = false;
  private feverText = '';
  private feverOn = false;
  private coinsText = '';
  private edgeValue = -1;
  private countdownText: string | null = null;
  private counterRaf = 0;
  private confettiTimer = 0;
  private bumpUntil = 0;
  private padsDimmed = false;
  private readonly reducedMotion: boolean;

  constructor(handlers: UIHandlers) {
    this.handlers = handlers;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.app = byId('app');
    this.screenMenu = byId('screen-menu');
    this.screenPause = byId('screen-pause');
    this.screenOver = byId('screen-over');
    this.screenShop = byId('screen-shop');
    this.overCard = byId('over-card');
    this.confettiBox = byId('confetti');
    this.countdown = byId('countdown');
    this.edgeGlow = byId('edge-glow');
    this.feverGlow = byId('fever-glow');

    this.hudScore = byId('hud-score');
    this.hudTime = byId('hud-time');
    this.shieldPill = byId('shield-pill');
    this.shieldTime = byId('shield-time');
    this.shieldBar = byId('shield-bar');
    this.feverPill = byId('fever-pill');
    this.feverTime = byId('fever-time');
    this.feverBar = byId('fever-bar');

    this.menuBest = byId('menu-best');
    this.menuCoins = byId('menu-coins');
    this.shopCoins = byId('shop-coins');
    this.finalScore = byId('final-score');
    this.finalBest = byId('final-best');
    this.finalTime = byId('final-time');
    this.finalSparks = byId('final-sparks');
    this.finalSparksDetail = byId('final-sparks-detail');
    this.finalBalance = byId('final-balance');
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
    wire('btn-shop', () => this.handlers.onShop());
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
    this.screenShop.classList.toggle('show', state === 'shop');
    if (state !== 'playing') {
      this.setCountdown(null);
      this.setEdgeGlow(0);
      this.setPadsDimmed(false);
      this.updateFever(0, 1);
    }
  }

  setBest(best: number): void {
    this.menuBest.textContent = formatScore(best);
  }

  /** Update the spark balance on the start screen and in the shop. */
  setCoins(coins: number): void {
    const safe = Number.isFinite(coins) ? Math.max(0, Math.floor(coins)) : 0;
    const text = formatScore(safe);
    if (text === this.coinsText) return;
    this.coinsText = text;
    this.menuCoins.textContent = text;
    this.shopCoins.textContent = text;
    this.finalBalance.textContent = text;
  }

  /** Fade the steering pads out while a finger drags close to the orb. */
  setPadsDimmed(value: boolean): void {
    if (value === this.padsDimmed) return;
    this.padsDimmed = value;
    this.app.classList.toggle('pads-dim', value);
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

  /** Fever status pill: visible while the pickup boost is running. */
  updateFever(feverTime: number, duration: number): void {
    const active = feverTime > 0;
    if (active !== this.feverOn) {
      this.feverOn = active;
      this.feverPill.classList.toggle('is-on', active);
      // Steady pink edge glow while the window is open. No flash, no burst.
      this.feverGlow.classList.toggle('is-on', active);
    }
    if (!active) return;
    const label = `${Math.min(feverTime, duration).toFixed(1)}s`;
    if (label !== this.feverText) {
      this.feverText = label;
      this.feverTime.textContent = label;
    }
    this.feverBar.style.transform = `scaleX(${clamp(feverTime / Math.max(0.001, duration), 0, 1).toFixed(3)})`;
  }

  /** Soft edge glow that grows slightly with the difficulty level. 0 hides it. */
  setEdgeGlow(value: number): void {
    const v = clamp(Number.isFinite(value) ? value : 0, 0, 1);
    if (Math.abs(v - this.edgeValue) < 0.004) return;
    this.edgeValue = v;
    this.edgeGlow.style.opacity = v.toFixed(3);
  }

  /** Little scale "bump" on the HUD score (bonus, smash, near miss, milestone). */
  bumpScore(): void {
    const now = performance.now();
    // One pop at a time: ignore events that arrive while the 180 ms pop is running.
    if (now < this.bumpUntil) return;
    this.bumpUntil = now + JUICE.scorePopMs;
    const el = this.hudScore;
    el.classList.remove('is-bump');
    // Force a reflow so the animation restarts even on rapid events.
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
    this.finalSparks.textContent = `+${formatScore(result.sparks)} sparks`;
    const b = result.breakdown;
    this.finalSparksDetail.textContent =
      result.sparks > 0
        ? `score ${formatScore(b.score)} · smash ${formatScore(b.smash)} · best ${formatScore(b.best)}${
            b.daily > 0 ? ` · daily ${formatScore(b.daily)}` : ''
          }`
        : 'Score 100 or more to earn sparks';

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
    this.finalSparks.textContent = '+0 sparks';
    this.finalSparksDetail.textContent = '';
  }

  /** Confetti burst of 40 coloured pieces for a new record (each piece under 400 ms). */
  confetti(): void {
    this.clearConfetti();
    if (this.reducedMotion) return;
    const frag = document.createDocumentFragment();
    const count = JUICE.confettiCount;
    for (let i = 0; i < count; i++) {
      const piece = document.createElement('i');
      const color = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
      const w = 5 + Math.random() * 6;
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.6;
      const dist = 110 + Math.random() * 150;
      piece.style.setProperty('--w', `${w.toFixed(1)}px`);
      piece.style.setProperty('--h', `${(w * (0.6 + Math.random() * 0.9)).toFixed(1)}px`);
      piece.style.setProperty('--c', color);
      piece.style.setProperty('--dx', `${(Math.cos(angle) * dist).toFixed(1)}px`);
      piece.style.setProperty('--dy', `${(Math.sin(angle) * dist * 0.85).toFixed(1)}px`);
      piece.style.setProperty('--rot', `${Math.round((Math.random() * 2 - 1) * 520)}deg`);
      piece.style.setProperty('--t', `${(0.3 + Math.random() * 0.08).toFixed(2)}s`);
      if (i % 3 === 0) piece.style.borderRadius = '50%';
      frag.appendChild(piece);
    }
    this.confettiBox.appendChild(frag);
    this.confettiTimer = window.setTimeout(() => this.clearConfetti(), 620);
  }

  private clearConfetti(): void {
    window.clearTimeout(this.confettiTimer);
    this.confettiBox.replaceChildren();
  }
}
