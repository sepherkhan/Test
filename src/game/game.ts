/**
 * Game controller: owns the screen state machine, the animation loop, input wiring,
 * audio, persistence and the UI. Simulation lives in GameEngine, drawing in Renderer.
 */

import { UI } from '../ui/ui';
import { AudioEngine } from './audio';
import { PLAYER, STORAGE_KEYS, TUNING, WORLD_HEIGHT } from './config';
import { GameEngine } from './engine';
import { InputController } from './input';
import { clamp, smoothFactor } from './math';
import { Renderer } from './renderer';
import { readBool, readNumber, writeBool, writeNumber } from './storage';
import type { GameEvent, GameScreen } from './types';

const COUNTDOWN_STEP = TUNING.resumeCountdown / 3;
/** Index 2 = 3 steps left, index 1 = 2 steps left, index 0 = 1 step left. */
const COUNTDOWN_LABELS = ['1', '2', '3'];

export interface DebugState {
  screen: GameScreen;
  mode: string;
  time: number;
  score: number;
  best: number;
  level: number;
  shieldTime: number;
  ready: number;
  worldW: number;
  playerX: number;
  playerY: number;
  playerR: number;
  targetX: number;
  bottomOffset: number;
  obstacles: Array<{ id: number; x: number; y: number; w: number; h: number; kind: string; vx: number; vy: number }>;
  pickups: Array<{ id: number; x: number; y: number; kind: string }>;
}

export class Game {
  private screen: GameScreen = 'menu';
  private readonly app: HTMLElement;
  private readonly engine: GameEngine;
  private readonly renderer: Renderer;
  private readonly ui: UI;
  private readonly input: InputController;
  private readonly audio = new AudioEngine();
  private readonly abort = new AbortController();

  private best = 0;
  private soundOn = true;
  private reducedMotion = false;

  private displayScore = 0;
  private deathTimer = 0;
  private readyTimer = 0;
  private readyIndex = -1;
  private goFlash = 0;
  private bottomOffset: number = PLAYER.restOffset;

  private raf = 0;
  private lastNow = 0;
  private destroyed = false;
  private layoutQueued = false;

  constructor() {
    const app = document.getElementById('app');
    const canvas = document.getElementById('game') as HTMLCanvasElement | null;
    const leftBtn = document.getElementById('btn-left') as HTMLButtonElement | null;
    const rightBtn = document.getElementById('btn-right') as HTMLButtonElement | null;
    const safeProbe = document.getElementById('safe-probe');
    if (!app || !canvas || !leftBtn || !rightBtn || !safeProbe) {
      throw new Error('NEON DODGE: page markup is incomplete.');
    }
    this.app = app;
    this.safeProbe = safeProbe;

    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.renderer = new Renderer(canvas, this.reducedMotion);
    this.engine = new GameEngine({
      onEvent: (event) => this.handleEvent(event),
      reducedMotion: this.reducedMotion,
    });

    this.showTouchPadsIfNeeded();

    this.input = new InputController(canvas, leftBtn, rightBtn, {
      onPauseToggle: () => this.togglePause(),
      onConfirm: () => this.confirm(),
      onGesture: () => this.audio.unlock(),
      onTouchDetected: () => this.enableTouchPads(),
    });

    this.ui = new UI({
      onStart: () => this.startRun(),
      onPause: () => this.pause(),
      onResume: () => this.resume(),
      onRestart: () => this.startRun(),
      onMenu: () => this.goToMenu(),
      onSoundToggle: () => this.toggleSound(),
    });

    this.best = Math.max(0, Math.floor(readNumber(STORAGE_KEYS.best, 0)));
    this.soundOn = readBool(STORAGE_KEYS.sound, true);
    this.audio.setEnabled(this.soundOn);
    this.ui.setSound(this.soundOn);
    this.ui.setBest(this.best);

    this.layout();
    this.screen = 'menu';
    this.ui.setState('menu');
    this.attachEvents();
  }

  private readonly safeProbe: HTMLElement;

  // ------------------------------------------------------------------------
  // Lifecycle
  // ------------------------------------------------------------------------

  start(): void {
    if (this.raf !== 0 || this.destroyed) return;
    this.lastNow = 0;
    this.raf = requestAnimationFrame(this.frame);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.abort.abort();
    this.observer?.disconnect();
    this.input.destroy();
    this.ui.destroy();
    this.renderer.destroy();
  }

  private observer: ResizeObserver | null = null;

  private attachEvents(): void {
    const { signal } = this.abort;
    const relayout = () => this.scheduleLayout();
    window.addEventListener('resize', relayout, { signal });
    window.addEventListener('orientationchange', relayout, { signal });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', relayout, { signal });
    }
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(relayout);
      this.observer.observe(this.app);
    }

    // Block long-press menus, double-tap zoom and pinch gestures on the game surface.
    document.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
    document.addEventListener('dblclick', (e) => e.preventDefault(), { signal });
    const addLoose = document.addEventListener.bind(document) as (
      type: string,
      listener: EventListener,
      options?: AddEventListenerOptions,
    ) => void;
    addLoose('gesturestart', (e) => e.preventDefault(), { signal, passive: false });
    addLoose('gesturechange', (e) => e.preventDefault(), { signal, passive: false });

    const unlock = () => this.audio.unlock();
    window.addEventListener('pointerdown', unlock, { signal, passive: true });
    window.addEventListener('keydown', unlock, { signal, passive: true });

    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) {
          this.pause(true);
        } else {
          this.lastNow = 0;
        }
      },
      { signal },
    );

    window.addEventListener(
      'pagehide',
      (event) => {
        if (!event.persisted) this.destroy();
      },
      { signal },
    );

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMotionChange = (event: MediaQueryListEvent) => {
      this.reducedMotion = event.matches;
      this.engine.setReducedMotion(event.matches);
      this.renderer.setReducedMotion(event.matches);
    };
    if (typeof motionQuery.addEventListener === 'function') {
      motionQuery.addEventListener('change', onMotionChange, { signal });
    }
  }

  // ------------------------------------------------------------------------
  // Layout
  // ------------------------------------------------------------------------

  private showTouchPadsIfNeeded(): void {
    const coarse = window.matchMedia('(any-pointer: coarse)').matches;
    const touchEvents = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    if (coarse || touchEvents) this.app.classList.add('has-touch');
  }

  private enableTouchPads(): void {
    if (this.app.classList.contains('has-touch')) return;
    this.app.classList.add('has-touch');
    this.layout();
  }

  private readInsets(): { top: number; right: number; bottom: number; left: number } {
    const cs = window.getComputedStyle(this.safeProbe);
    return {
      top: parseFloat(cs.paddingTop) || 0,
      right: parseFloat(cs.paddingRight) || 0,
      bottom: parseFloat(cs.paddingBottom) || 0,
      left: parseFloat(cs.paddingLeft) || 0,
    };
  }

  private scheduleLayout(): void {
    if (this.layoutQueued || this.destroyed) return;
    this.layoutQueued = true;
    requestAnimationFrame(() => {
      this.layoutQueued = false;
      if (!this.destroyed) this.layout();
    });
  }

  private layout(): void {
    const cssW = Math.max(1, this.app.clientWidth);
    const cssH = Math.max(1, this.app.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.resize(cssW, cssH, dpr);
    const worldW = this.renderer.worldW;
    const scale = cssH / WORLD_HEIGHT;

    const insets = this.readInsets();
    const hasPads = this.app.classList.contains('has-touch');
    const padReserve = hasPads ? insets.bottom + 10 + 68 + 10 : insets.bottom;
    const needed = (padReserve + (PLAYER.radius + 12) * scale) / scale;
    this.bottomOffset = clamp(Math.max(PLAYER.restOffset, needed), PLAYER.restOffset, 240);

    this.engine.resize(worldW, WORLD_HEIGHT, this.bottomOffset);

    const minX = PLAYER.radius + PLAYER.sidePadding;
    const maxX = worldW - PLAYER.radius - PLAYER.sidePadding;
    this.input.setBounds(minX, maxX, worldW);
    this.input.setTargetX(this.engine.player.x);
  }

  // ------------------------------------------------------------------------
  // Main loop
  // ------------------------------------------------------------------------

  private readonly frame = (now: number): void => {
    if (this.destroyed) return;
    this.raf = requestAnimationFrame(this.frame);
    if (this.lastNow === 0) this.lastNow = now;
    let dt = (now - this.lastNow) / 1000;
    this.lastNow = now;
    if (!(dt > 0)) dt = 0;
    // Clamp long frames (tab switches, hitches) so the simulation never jumps.
    if (dt > 0.05) dt = 0.05;
    this.update(dt);
    this.renderer.render(dt, this.screen, this.engine);
  };

  private update(dt: number): void {
    if (this.screen !== 'playing') return;

    if (this.readyTimer > 0) {
      this.readyTimer -= dt;
      if (this.readyTimer <= 0) {
        this.readyTimer = 0;
        this.readyIndex = -1;
        this.ui.setCountdown('GO!');
        this.goFlash = 0.5;
        this.audio.play('go');
      } else {
        const idx = clamp(Math.ceil(this.readyTimer / COUNTDOWN_STEP) - 1, 0, 2);
        if (idx !== this.readyIndex) {
          this.readyIndex = idx;
          this.ui.setCountdown(COUNTDOWN_LABELS[idx]);
          this.audio.play('tick');
        }
      }
      return;
    }

    if (this.goFlash > 0) {
      this.goFlash -= dt;
      if (this.goFlash <= 0) this.ui.setCountdown(null);
    }

    const control = this.input.getState();
    this.engine.update(dt, control);
    if (control.axis !== 0) this.input.setTargetX(this.engine.player.x);

    if (this.engine.mode === 'dying') {
      this.deathTimer -= dt;
      if (this.deathTimer <= 0) this.finishRun();
    }

    // Animated HUD counter eases toward the true score.
    const score = this.engine.score;
    this.displayScore += (score - this.displayScore) * smoothFactor(14, dt);
    if (Math.abs(score - this.displayScore) < 0.5) this.displayScore = score;
    this.ui.updateHud(this.displayScore, this.engine.time, this.engine.shieldTime);
  }

  // ------------------------------------------------------------------------
  // State transitions
  // ------------------------------------------------------------------------

  private startRun(): void {
    this.audio.play('start');
    this.ui.clearGameOver();
    this.screen = 'playing';
    this.ui.setState('playing');

    this.engine.reset({ width: this.renderer.worldW, height: WORLD_HEIGHT, bottomOffset: this.bottomOffset });
    this.displayScore = 0;
    this.deathTimer = 0;
    this.readyTimer = 0;
    this.readyIndex = -1;
    this.goFlash = 0;
    this.ui.setCountdown(null);
    this.ui.updateHud(0, 0, 0);
    this.input.reset(this.engine.player.x);
    this.input.setEnabled(true);
  }

  private pause(silent = false): void {
    if (this.screen !== 'playing' || this.engine.mode === 'dying') return;
    this.screen = 'paused';
    this.input.setEnabled(false);
    this.input.releaseAll();
    this.ui.setState('paused');
    if (!silent) this.audio.play('click');
  }

  private resume(): void {
    if (this.screen !== 'paused') return;
    this.screen = 'playing';
    this.ui.setState('playing');
    this.input.reset(this.engine.player.x);
    this.input.setEnabled(true);
    this.readyTimer = TUNING.resumeCountdown;
    this.readyIndex = -1;
    this.goFlash = 0;
    this.lastNow = performance.now();
    this.audio.play('click');
  }

  private finishRun(): void {
    const score = Math.floor(this.engine.score);
    const isRecord = score > this.best;
    if (isRecord) {
      this.best = score;
      writeNumber(STORAGE_KEYS.best, score);
    }
    this.screen = 'gameover';
    this.input.setEnabled(false);
    this.input.releaseAll();
    this.input.reset(this.engine.player.x);
    this.ui.setBest(this.best);
    this.ui.showGameOver({ score, best: this.best, time: this.engine.time, isRecord });
    this.ui.setState('gameover');
    if (isRecord) {
      this.ui.confetti();
      this.audio.play('record');
    }
  }

  private goToMenu(): void {
    this.screen = 'menu';
    this.input.setEnabled(false);
    this.input.releaseAll();
    this.ui.clearGameOver();
    this.ui.setBest(this.best);
    this.ui.setState('menu');
    this.audio.play('click');
  }

  private togglePause(): void {
    if (this.screen === 'playing') this.pause();
    else if (this.screen === 'paused') this.resume();
  }

  private confirm(): void {
    if (this.screen === 'menu' || this.screen === 'gameover') this.startRun();
    else if (this.screen === 'paused') this.resume();
  }

  private toggleSound(): void {
    this.soundOn = !this.soundOn;
    writeBool(STORAGE_KEYS.sound, this.soundOn);
    this.audio.setEnabled(this.soundOn);
    this.ui.setSound(this.soundOn);
    this.audio.play('click');
  }

  private handleEvent(event: GameEvent): void {
    switch (event.type) {
      case 'pickup':
        if (event.kind === 'shield') {
          this.audio.play('shield');
        } else {
          this.audio.play('bonus');
          this.ui.bumpScore();
        }
        break;
      case 'smash':
        this.audio.play('smash');
        break;
      case 'shield-end':
        this.audio.play('shield-end');
        break;
      case 'levelup':
        this.audio.play('levelup');
        break;
      case 'death':
        this.audio.play('death');
        this.deathTimer = TUNING.deathDuration;
        this.ui.setCountdown(null);
        break;
    }
  }

  /** Read-only snapshot used by automated checks (available with ?debug in the URL). */
  debugState(): DebugState {
    const e = this.engine;
    return {
      screen: this.screen,
      mode: e.mode,
      time: e.time,
      score: e.score,
      best: this.best,
      level: e.level,
      shieldTime: e.shieldTime,
      ready: this.readyTimer,
      worldW: e.world.width,
      playerX: e.player.x,
      playerY: e.player.y,
      playerR: e.player.radius,
      targetX: this.input.worldX,
      bottomOffset: this.bottomOffset,
      obstacles: e.obstacles.map((o) => ({ id: o.id, x: o.x, y: o.y, w: o.w, h: o.h, kind: o.kind, vx: o.vx, vy: o.vy })),
      pickups: e.pickups.map((q) => ({ id: q.id, x: q.x, y: q.y, kind: q.kind })),
    };
  }
}
