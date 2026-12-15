/** DOM user interface: screens, HUD, animated numbers, countdown, glows and confetti. */

import { JUICE, POWER, SHIELD, STORAGE_KEYS } from '../game/config';
import { clamp } from '../game/math';
import { readString, writeString } from '../game/storage';
import type { AchievementDef } from '../game/achievements';
import type { CampaignState, CampaignSummary, ClearOutcome } from '../game/campaignSave';
import { CAMPAIGN_SCORING, getLevel, isLevelOpen, LEVELS_TABLE, MAX_LEVEL, type LevelDef } from '../game/levels';
import type { GameScreen, PowerKind, PowerSlot, RunResult } from '../game/types';

const POWER_SLOTS: readonly PowerSlot[] = ['slow', 'ghost', 'magnet', 'double'];
const POWER_DURATIONS: Record<PowerSlot, number> = {
  slow: POWER.slowDuration,
  ghost: POWER.ghostDuration,
  magnet: POWER.magnetDuration,
  double: POWER.doubleDuration,
};
const POWER_HINTS: Record<PowerKind, string> = {
  slow: 'SLOW-MO · hazards fall 40% slower for 5 s',
  ghost: 'GHOST · nothing can hit you for 4 s',
  magnet: 'MAGNET · nearby stars fly to you for 6 s',
  double: 'DOUBLE POINTS · all points x2 for 8 s',
  bomb: 'BOMB · clears every hazard on screen',
};

export interface UIHandlers {
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onRestart: () => void;
  onMenu: () => void;
  onSoundToggle: () => void;
  onShop: () => void;
  onBoard: (from: 'menu' | 'gameover') => void;
  /** Save the name typed on the game-over card. Returns an error message, or '' on success. */
  onNameSave: (raw: string) => string;
  onNameSkip: () => void;
  // Campaign.
  onCampaign: () => void;
  onLevels: () => void;
  onSettings: () => void;
  onAchievements: () => void;
  onLevelPick: (level: number) => void;
  onIntroPlay: () => void;
  onIntroBack: () => void;
  onClearNext: () => void;
  onClearReplay: () => void;
  onClearLevels: () => void;
  onFailRetry: () => void;
  onFailLevels: () => void;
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
  private readonly screenBoard: HTMLElement;
  private readonly overCard: HTMLElement;
  private readonly confettiBox: HTMLElement;
  private readonly countdown: HTMLElement;
  private readonly edgeGlow: HTMLElement;
  private readonly feverGlow: HTMLElement;

  private readonly hudScore: HTMLElement;
  private readonly hudBest: HTMLElement;
  private readonly hudTime: HTMLElement;
  private readonly shieldPill: HTMLElement;
  private readonly shieldTime: HTMLElement;
  private readonly shieldBar: HTMLElement;
  private readonly feverPill: HTMLElement;
  private readonly feverTime: HTMLElement;
  private readonly feverBar: HTMLElement;
  private readonly levelLine: HTMLElement;
  private readonly speedBar: HTMLElement;
  private readonly comboChip: HTMLElement;
  private readonly powerHint: HTMLElement;
  private readonly finalLevel: HTMLElement;
  private readonly overRank: HTMLElement;
  private readonly overNameForm: HTMLFormElement;
  private readonly overNameInput: HTMLInputElement;
  private readonly overNameError: HTMLElement;
  private readonly powerPills: Record<PowerSlot, { pill: HTMLElement; bar: HTMLElement }>;

  private readonly menuBest: HTMLElement;
  private readonly menuCoins: HTMLElement;
  private readonly shopCoins: HTMLElement;
  private readonly finalScore: HTMLElement;
  private readonly finalBest: HTMLElement;
  private readonly finalTime: HTMLElement;
  private readonly finalSparks: HTMLElement;
  private readonly finalSparksDetail: HTMLElement;
  private readonly finalBalance: HTMLElement;
  private readonly recordOver: HTMLElement;
  private readonly pauseScore: HTMLElement;
  private readonly pauseTime: HTMLElement;
  private readonly pauseBest: HTMLElement;
  private readonly dragHint: HTMLElement;
  private readonly btnSound: HTMLButtonElement;
  private readonly btnSoundHud: HTMLButtonElement;
  private readonly btnSoundPause: HTMLButtonElement;

  // Campaign elements.
  private readonly screenLevels: HTMLElement;
  private readonly screenIntro: HTMLElement;
  private readonly screenClear: HTMLElement;
  private readonly screenFail: HTMLElement;
  private readonly screenSettings: HTMLElement;
  private readonly screenAchievements: HTMLElement;
  private readonly achToasts: HTMLElement;
  private readonly achToastTimers = new Set<number>();
  private readonly levelGrid: HTMLElement;
  private readonly levelsSummary: HTMLElement;
  private readonly levelsToast: HTMLElement;
  private readonly menuCampaignPct: HTMLElement;
  private readonly menuCampaignFill: HTMLElement;
  private readonly menuCampaignOrb: HTMLElement;
  private readonly menuCampaignLabel: HTMLElement;
  private readonly menuNextChip: HTMLElement;
  private readonly menuCampaignSub: HTMLElement;
  private readonly introEyebrow: HTMLElement;
  private readonly introTitle: HTMLElement;
  private readonly introGoal: HTMLElement;
  private readonly introNew: HTMLElement;
  private readonly introNewTitle: HTMLElement;
  private readonly introNewLine: HTMLElement;
  private readonly introGauntlet: HTMLElement;
  private readonly introStars: HTMLElement;
  private readonly introBest: HTMLElement;
  private readonly clearLevel: HTMLElement;
  private readonly clearStars: HTMLElement[];
  private readonly clearScore: HTMLElement;
  private readonly clearUnlock: HTMLElement;
  private readonly clearReward: HTMLElement;
  private readonly clearShards: HTMLElement;
  private readonly btnClearNext: HTMLButtonElement;
  private readonly failLevel: HTMLElement;
  private readonly failScore: HTMLElement;
  private readonly failShards: HTMLElement;
  private readonly failShort: HTMLElement;
  private readonly failTip: HTMLElement;
  private readonly campaignHud: HTMLElement;
  private readonly campaignFill: HTMLElement;
  private readonly campaignDanger: HTMLElement;
  private readonly campaignOrb: HTMLElement;
  private readonly campaignLevelLabel: HTMLElement;
  private readonly campaignPips: HTMLElement;
  private readonly campaignPipEls: HTMLElement[];
  private readonly campaignGauntletTag: HTMLElement;
  private readonly campaignBanner: HTMLElement;
  private bannerTimer = 0;
  private levelsToastTimer = 0;
  private campaignHudKey = '';

  private hudScoreText = '';
  private hudBestText = '';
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
  private hintTimer = 0;
  private bestPulseTimer = 0;
  private levelText = '';
  private speedPct = -1;
  private comboTimer = 0;
  private powerHintTimer = 0;
  private reducedMotion: boolean;

  constructor(handlers: UIHandlers) {
    this.handlers = handlers;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.app = byId('app');
    this.app.dataset.reduceMotion = String(this.reducedMotion);
    this.screenMenu = byId('screen-menu');
    this.screenPause = byId('screen-pause');
    this.screenOver = byId('screen-over');
    this.screenShop = byId('screen-shop');
    this.screenBoard = byId('screen-board');
    this.overCard = byId('over-card');
    this.confettiBox = byId('confetti');
    this.countdown = byId('countdown');
    this.edgeGlow = byId('edge-glow');
    this.feverGlow = byId('fever-glow');

    this.hudScore = byId('hud-score');
    this.hudBest = byId('hud-best');
    this.hudTime = byId('hud-time');
    this.shieldPill = byId('shield-pill');
    this.shieldTime = byId('shield-time');
    this.shieldBar = byId('shield-bar');
    this.feverPill = byId('fever-pill');
    this.feverTime = byId('fever-time');
    this.feverBar = byId('fever-bar');
    this.levelLine = byId('level-line');
    this.speedBar = byId('speed-bar');
    this.comboChip = byId('combo-chip');
    this.powerHint = byId('power-hint');
    this.finalLevel = byId('final-level');
    this.overRank = byId('over-rank');
    this.overNameForm = byId<HTMLFormElement>('over-name');
    this.overNameInput = byId<HTMLInputElement>('over-name-input');
    this.overNameError = byId('over-name-error');
    this.powerPills = {
      slow: { pill: byId('power-slow'), bar: byId('power-slow').querySelector('i') as HTMLElement },
      ghost: { pill: byId('power-ghost'), bar: byId('power-ghost').querySelector('i') as HTMLElement },
      magnet: { pill: byId('power-magnet'), bar: byId('power-magnet').querySelector('i') as HTMLElement },
      double: { pill: byId('power-double'), bar: byId('power-double').querySelector('i') as HTMLElement },
    };

    this.menuBest = byId('menu-best');
    this.menuCoins = byId('menu-coins');
    this.shopCoins = byId('shop-coins');
    this.finalScore = byId('final-score');
    this.finalBest = byId('final-best');
    this.finalTime = byId('final-time');
    this.finalSparks = byId('final-sparks');
    this.finalSparksDetail = byId('final-sparks-detail');
    this.finalBalance = byId('final-balance');
    this.recordOver = byId('record-over');
    this.pauseScore = byId('pause-score');
    this.pauseTime = byId('pause-time');
    this.pauseBest = byId('pause-best');
    this.dragHint = byId('drag-hint');
    this.btnSound = byId<HTMLButtonElement>('btn-sound');
    this.btnSoundHud = byId<HTMLButtonElement>('btn-sound-hud');
    this.btnSoundPause = byId<HTMLButtonElement>('btn-sound-pause');

    this.screenLevels = byId('screen-levels');
    this.screenIntro = byId('screen-intro');
    this.screenClear = byId('screen-clear');
    this.screenFail = byId('screen-fail');
    this.screenSettings = byId('screen-settings');
    this.screenAchievements = byId('screen-achievements');
    this.achToasts = byId('achievement-toasts');
    this.levelGrid = byId('level-grid');
    this.levelsSummary = byId('levels-summary');
    this.levelsToast = byId('levels-toast');
    this.menuCampaignPct = byId('menu-campaign-pct');
    this.menuCampaignFill = byId('menu-campaign-fill');
    this.menuCampaignOrb = byId('menu-campaign-orb');
    this.menuCampaignLabel = byId('menu-campaign-label');
    this.menuNextChip = byId('menu-next-chip');
    this.menuCampaignSub = byId('menu-campaign-sub');
    this.introEyebrow = byId('intro-eyebrow');
    this.introTitle = byId('intro-title');
    this.introGoal = byId('intro-goal');
    this.introNew = byId('intro-new');
    this.introNewTitle = byId('intro-new-title');
    this.introNewLine = byId('intro-new-line');
    this.introGauntlet = byId('intro-gauntlet');
    this.introStars = byId('intro-stars');
    this.introBest = byId('intro-best');
    this.clearLevel = byId('clear-level');
    this.clearStars = Array.from(byId('clear-stars').querySelectorAll<HTMLElement>('.clear-star'));
    this.clearScore = byId('clear-score');
    this.clearUnlock = byId('clear-unlock');
    this.clearReward = byId('clear-reward');
    this.clearShards = byId('clear-shards');
    this.btnClearNext = byId<HTMLButtonElement>('btn-clear-next');
    this.failLevel = byId('fail-level');
    this.failScore = byId('fail-score');
    this.failShards = byId('fail-shards');
    this.failShort = byId('fail-short');
    this.failTip = byId('fail-tip');
    this.campaignHud = byId('campaign-hud');
    this.campaignFill = byId('campaign-fill');
    this.campaignDanger = byId('campaign-danger');
    this.campaignOrb = byId('campaign-orb');
    this.campaignLevelLabel = byId('campaign-level-label');
    this.campaignPips = byId('campaign-pips');
    this.campaignPipEls = Array.from(byId('campaign-pips').querySelectorAll<HTMLElement>('i'));
    this.campaignGauntletTag = byId('campaign-gauntlet-tag');
    this.campaignBanner = byId('campaign-banner');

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
    wire('btn-shop-pause', () => this.handlers.onShop());
    wire('btn-shop-over', () => this.handlers.onShop());
    wire('btn-pause', () => this.handlers.onPause());
    wire('btn-resume', () => this.handlers.onResume());
    wire('btn-restart-pause', () => this.handlers.onRestart());
    wire('btn-menu-pause', () => this.handlers.onMenu());
    wire('btn-restart', () => this.handlers.onRestart());
    wire('btn-menu', () => this.handlers.onMenu());
    wire('btn-sound', () => this.handlers.onSoundToggle());
    wire('btn-sound-hud', () => this.handlers.onSoundToggle());
    wire('btn-sound-pause', () => this.handlers.onSoundToggle());
    wire('btn-board', () => this.handlers.onBoard('menu'));
    wire('btn-over-board', () => this.handlers.onBoard('gameover'));

    // Campaign controls.
    wire('btn-campaign', () => this.handlers.onCampaign());
    wire('btn-levels', () => this.handlers.onLevels());
    wire('btn-settings', () => this.handlers.onSettings());
    wire('btn-settings-pause', () => this.handlers.onSettings());
    wire('btn-settings-over', () => this.handlers.onSettings());
    wire('btn-achievements', () => this.handlers.onAchievements());
    wire('btn-levels-close', () => this.handlers.onLevels());
    wire('btn-intro-play', () => this.handlers.onIntroPlay());
    wire('btn-intro-back', () => this.handlers.onIntroBack());
    wire('btn-intro-close', () => this.handlers.onIntroBack());
    wire('btn-clear-next', () => this.handlers.onClearNext());
    wire('btn-clear-replay', () => this.handlers.onClearReplay());
    wire('btn-clear-levels', () => this.handlers.onClearLevels());
    wire('btn-clear-close', () => this.handlers.onClearLevels());
    wire('btn-fail-retry', () => this.handlers.onFailRetry());
    wire('btn-fail-levels', () => this.handlers.onFailLevels());
    wire('btn-fail-close', () => this.handlers.onFailLevels());
    wire('btn-pause-close', () => this.handlers.onResume());
    wire('btn-over-close', () => this.handlers.onMenu());
    this.levelGrid.addEventListener(
      'click',
      (e) => {
        const target = e.target as HTMLElement | null;
        const tile = target && typeof target.closest === 'function' ? target.closest<HTMLElement>('.level-tile') : null;
        if (!tile) return;
        const level = Number(tile.dataset.level);
        if (Number.isInteger(level) && level >= 1 && level <= MAX_LEVEL) this.handlers.onLevelPick(level);
      },
      { signal },
    );

    // Inline name prompt on the game-over card. It never blocks the card buttons.
    this.overNameForm.addEventListener(
      'submit',
      (e) => {
        e.preventDefault();
        const error = this.handlers.onNameSave(this.overNameInput.value);
        this.overNameError.textContent = error;
      },
      { signal },
    );
    this.overNameInput.addEventListener(
      'input',
      () => {
        this.overNameError.textContent = '';
      },
      { signal },
    );
    const skip = byId<HTMLButtonElement>('over-name-skip');
    skip.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        this.handlers.onNameSkip();
      },
      { signal },
    );
  }

  destroy(): void {
    this.abort.abort();
    cancelAnimationFrame(this.counterRaf);
    window.clearTimeout(this.confettiTimer);
    window.clearTimeout(this.hintTimer);
    window.clearTimeout(this.bestPulseTimer);
    window.clearTimeout(this.comboTimer);
    window.clearTimeout(this.powerHintTimer);
    window.clearTimeout(this.bannerTimer);
    window.clearTimeout(this.levelsToastTimer);
    for (const timer of this.achToastTimers) window.clearTimeout(timer);
    this.achToastTimers.clear();
  }

  /** Reduce Motion from the user setting (or the system setting when it is on auto). */
  setReducedMotion(value: boolean): void {
    this.reducedMotion = value;
    this.app.dataset.reduceMotion = String(value);
  }

  /** Small top-of-playfield toast for a newly unlocked achievement. Fades only under Reduce Motion. */
  showAchievementToast(def: AchievementDef): void {
    while (this.achToasts.children.length >= 3) this.achToasts.firstElementChild?.remove();
    const el = document.createElement('div');
    el.className = 'ach-toast';
    el.dataset.ach = def.id;
    el.setAttribute('role', 'status');

    const badge = document.createElement('span');
    badge.className = 'ach-toast__badge';
    badge.setAttribute('aria-hidden', 'true');
    badge.innerHTML =
      '<svg viewBox="0 0 24 24"><path d="m12 2.8 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.7l-5.8 3 1.1-6.5L2.6 9.6l6.5-.9L12 2.8Z"/></svg>';

    const body = document.createElement('span');
    body.className = 'ach-toast__body';
    const eyebrow = document.createElement('span');
    eyebrow.className = 'ach-toast__eyebrow';
    eyebrow.textContent = 'ACHIEVEMENT UNLOCKED';
    const line = document.createElement('span');
    line.className = 'ach-toast__line';
    const name = document.createElement('b');
    name.className = 'ach-toast__name';
    name.textContent = def.name;
    const shards = document.createElement('span');
    shards.className = 'ach-toast__shards';
    shards.textContent = `+${def.shards} SPARKS`;
    line.append(name, shards);
    body.append(eyebrow, line);
    el.append(badge, body);
    this.achToasts.appendChild(el);
    void el.offsetWidth;
    el.classList.add('is-on');

    const hide = window.setTimeout(() => {
      el.classList.remove('is-on');
      this.achToastTimers.delete(hide);
      const remove = window.setTimeout(() => {
        el.remove();
        this.achToastTimers.delete(remove);
      }, 320);
      this.achToastTimers.add(remove);
    }, 3200);
    this.achToastTimers.add(hide);
  }

  /** Show exactly one screen (or none, during gameplay). */
  setState(state: GameScreen): void {
    this.app.dataset.state = state;
    this.screenMenu.classList.toggle('show', state === 'menu');
    this.screenPause.classList.toggle('show', state === 'paused');
    this.screenOver.classList.toggle('show', state === 'gameover');
    this.screenShop.classList.toggle('show', state === 'shop');
    this.screenBoard.classList.toggle('show', state === 'leaderboard');
    this.screenLevels.classList.toggle('show', state === 'levels');
    this.screenIntro.classList.toggle('show', state === 'intro');
    this.screenClear.classList.toggle('show', state === 'clear');
    this.screenFail.classList.toggle('show', state === 'fail');
    this.screenSettings.classList.toggle('show', state === 'settings');
    this.screenAchievements.classList.toggle('show', state === 'achievements');
    if (state !== 'levels') this.levelsToast.textContent = '';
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
    // Whole number, clamped to the same 0..1,000,000,000 range as the save.
    const safe = Number.isFinite(coins) ? Math.max(0, Math.min(1_000_000_000, Math.floor(coins))) : 0;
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

  /** All sound toggles (menu, HUD, pause card) share one state. */
  setSound(on: boolean): void {
    const label = on ? 'Mute sound' : 'Turn sound on';
    for (const btn of [this.btnSound, this.btnSoundHud, this.btnSoundPause]) {
      btn.setAttribute('aria-pressed', String(on));
      btn.setAttribute('aria-label', label);
      btn.title = label;
    }
    this.btnSoundPause.textContent = on ? 'SOUND: ON' : 'SOUND: OFF';
  }

  /** Small BEST chip under the HUD score. */
  setHudBest(best: number): void {
    const text = `BEST ${formatScore(best)}`;
    if (text === this.hudBestText) return;
    this.hudBestText = text;
    this.hudBest.textContent = text;
  }

  /** One 200 ms pulse when the live score first passes the stored best. */
  pulseHudBest(): void {
    if (this.reducedMotion) return;
    const el = this.hudBest;
    el.classList.remove('is-pulse');
    void el.offsetWidth;
    el.classList.add('is-pulse');
    window.clearTimeout(this.bestPulseTimer);
    this.bestPulseTimer = window.setTimeout(() => el.classList.remove('is-pulse'), 240);
  }

  /** Pause card summary: score, run time and best. */
  setPauseStats(score: number, time: number, best: number): void {
    this.pauseScore.textContent = formatScore(score);
    this.pauseTime.textContent = formatTime(time);
    this.pauseBest.textContent = formatScore(best);
  }

  /** First-run drag hint near the orb: about 2 s, then it fades away. */
  showDragHint(): void {
    const el = this.dragHint;
    el.classList.remove('is-on');
    void el.offsetWidth;
    el.classList.add('is-on');
    window.clearTimeout(this.hintTimer);
    this.hintTimer = window.setTimeout(() => el.classList.remove('is-on'), 2100);
  }

  /** Refresh the in-game HUD. Writes to the DOM only when a value actually changed. */
  updateHud(score: number, time: number, shieldTime: number, campaignTime?: string | null): void {
    const scoreText = formatScore(score);
    if (scoreText !== this.hudScoreText) {
      this.hudScoreText = scoreText;
      this.hudScore.textContent = scoreText;
    }
    const timeText = campaignTime ?? formatTime(time);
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

  /** Bottom-left chip: level, heat name and score multiplier, plus the speed meter. */
  setLevel(level: number, name: string, multiplier: number, speed: number): void {
    const text = `LVL ${level} · ${name} · x${multiplier.toFixed(1)}`;
    if (text !== this.levelText) {
      this.levelText = text;
      this.levelLine.textContent = text;
    }
    const pct = Math.round(clamp((speed - 320) / (1040 - 320), 0, 1) * 100);
    if (pct !== this.speedPct) {
      this.speedPct = pct;
      this.speedBar.style.transform = `scaleX(${(pct / 100).toFixed(3)})`;
    }
  }

  /** One pill per active power, with a shrinking bar and a blink in the last 1.5 s. */
  setPowers(powers: Record<PowerSlot, number>): void {
    for (const kind of POWER_SLOTS) {
      const refs = this.powerPills[kind];
      const time = powers[kind];
      const active = time > 0;
      refs.pill.classList.toggle('is-on', active);
      if (!active) {
        refs.pill.classList.remove('is-warn');
        continue;
      }
      refs.bar.style.transform = `scaleX(${clamp(time / POWER_DURATIONS[kind], 0, 1).toFixed(3)})`;
      refs.pill.classList.toggle('is-warn', time <= POWER.warnSeconds);
    }
  }

  /** Short combo counter for near misses in a row. Hides after 4 s. */
  setCombo(combo: number): void {
    if (combo < 2) return;
    this.comboChip.textContent = `COMBO x${combo}`;
    this.comboChip.classList.add('is-on');
    window.clearTimeout(this.comboTimer);
    this.comboTimer = window.setTimeout(() => this.comboChip.classList.remove('is-on'), 4000);
  }

  /** Say what a power does, once per kind. */
  showPowerHint(kind: PowerKind): void {
    const seen = readString(STORAGE_KEYS.powerHints, '')
      .split(',')
      .filter(Boolean);
    if (seen.includes(kind)) return;
    writeString(STORAGE_KEYS.powerHints, [...seen, kind].join(','));
    this.powerHint.textContent = POWER_HINTS[kind];
    this.powerHint.classList.add('is-on');
    window.clearTimeout(this.powerHintTimer);
    this.powerHintTimer = window.setTimeout(() => this.powerHint.classList.remove('is-on'), 1900);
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

  // ------------------------------------------------------------------------
  // Campaign UI
  // ------------------------------------------------------------------------

  /** Menu progress bar, next-level chip and campaign mode card subtitle. */
  setCampaignSummary(summary: CampaignSummary, nextLevel: number | null): void {
    const done = summary.cleared >= MAX_LEVEL || nextLevel === null;
    const next = getLevel(nextLevel ?? MAX_LEVEL);
    // One metric for the number, the fill and the orb marker: stars / 90.
    const starPercent = (summary.stars / (MAX_LEVEL * 3)) * 100;
    this.menuCampaignPct.textContent = `CAMPAIGN ${summary.percent}%`;
    this.menuCampaignPct.title = `${summary.percent}% of all ${MAX_LEVEL * 3} stars`;
    this.menuCampaignFill.style.width = `${starPercent}%`;
    this.menuCampaignOrb.style.left = `${starPercent}%`;
    this.menuCampaignLabel.textContent = `${summary.cleared}/${MAX_LEVEL} LEVELS · ${summary.stars}/${MAX_LEVEL * 3} ★`;
    this.menuNextChip.textContent = done ? 'ALL LEVELS CLEAR' : `NEXT: LEVEL ${nextLevel}`;
    this.menuCampaignSub.textContent = done ? 'ALL 30 LEVELS CLEARED' : `LEVEL ${next.id} · ${next.name}`;
  }

  /** Build the 30-tile level select grid: locked, current (with NEXT tag) and cleared (with stars and best). */
  renderLevels(state: CampaignState): void {
    const cleared = new Set<number>();
    for (let i = 1; i <= MAX_LEVEL; i++) if (state.levels[String(i)]?.cleared) cleared.add(i);
    let current: number | null = null;
    for (let i = 1; i <= MAX_LEVEL; i++) {
      if (!cleared.has(i)) {
        current = i;
        break;
      }
    }
    const clearedCount = cleared.size;
    let starsTotal = 0;
    for (let i = 1; i <= MAX_LEVEL; i++) starsTotal += state.levels[String(i)]?.stars ?? 0;
    const percent = Math.round((starsTotal / (MAX_LEVEL * 3)) * 100);
    this.levelsSummary.textContent = `${clearedCount}/${MAX_LEVEL} CLEARED · ${starsTotal}/${MAX_LEVEL * 3} ★ · ${percent}%`;

    const frag = document.createDocumentFragment();
    for (const def of LEVELS_TABLE) {
      const prog = state.levels[String(def.id)];
      const isCleared = cleared.has(def.id);
      const open = isLevelOpen(def.id, cleared);
      const isCurrent = current !== null && def.id === current && open && !isCleared;
      const stars = Math.max(0, Math.min(3, prog?.stars ?? 0));
      const best = prog?.best ?? 0;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'level-tile' + (isCleared ? ' is-cleared' : isCurrent ? ' is-current' : open ? '' : ' is-locked');
      btn.dataset.level = String(def.id);
      btn.dataset.state = isCleared ? 'cleared' : isCurrent ? 'current' : open ? 'open' : 'locked';
      btn.setAttribute('role', 'listitem');
      btn.setAttribute(
        'aria-label',
        `Level ${def.id}, ${def.name}, ${!open ? 'locked' : isCleared ? `cleared, ${stars} stars, best ${formatScore(best)}` : 'next level'}`,
      );

      const top = document.createElement('span');
      top.className = 'level-tile__top';
      const num = document.createElement('span');
      num.className = 'level-tile__num';
      num.textContent = String(def.id).padStart(2, '0');
      top.appendChild(num);
      if (isCurrent) {
        const tag = document.createElement('span');
        tag.className = 'level-tile__tag';
        tag.textContent = 'NEXT';
        top.appendChild(tag);
      } else if (!open) {
        const lock = document.createElement('span');
        lock.className = 'level-tile__tag level-tile__tag--lock';
        lock.textContent = 'LOCKED';
        top.appendChild(lock);
      }

      const name = document.createElement('span');
      name.className = 'level-tile__name';
      name.textContent = def.name;

      const starRow = document.createElement('span');
      starRow.className = 'level-tile__stars';
      starRow.setAttribute('aria-hidden', 'true');
      for (let s = 0; s < 3; s++) {
        const star = document.createElement('span');
        star.className = 'level-tile__star' + (s < stars ? ' is-on' : '');
        star.textContent = '★';
        starRow.appendChild(star);
      }

      const stateLine = document.createElement('span');
      stateLine.className = 'level-tile__state';
      // A best saved on a failed attempt is shown on the tile, so the fail card never
      // shows a BEST that the level select does not also show.
      if (isCleared || best > 0) stateLine.textContent = `BEST ${formatScore(best)}`;
      else if (!open) stateLine.textContent = `CLEAR LEVEL ${def.id - 1}`;
      else stateLine.textContent = `SURVIVE ${def.target} s`;

      btn.append(top, name, starRow, stateLine);
      frag.appendChild(btn);
    }
    this.levelGrid.replaceChildren(frag);
  }

  showLevelsToast(text: string): void {
    this.levelsToast.textContent = text;
    window.clearTimeout(this.levelsToastTimer);
    this.levelsToastTimer = window.setTimeout(() => {
      this.levelsToast.textContent = '';
    }, 2600);
  }

  /** Fill the intro card for a level. */
  showIntro(def: LevelDef, best: number): void {
    this.introEyebrow.textContent = `LEVEL ${def.id}`;
    this.introTitle.textContent = def.name;
    this.introGoal.textContent = `SURVIVE ${def.target} s`;
    if (def.intro) {
      this.introNew.hidden = false;
      this.introNewTitle.textContent = def.intro.title;
      this.introNewLine.textContent = def.intro.line;
    } else {
      this.introNew.hidden = true;
    }
    this.introGauntlet.hidden = !def.gauntlet;
    this.introGauntlet.textContent = 'ENDS WITH A GAUNTLET · 3 WAVES';
    this.introStars.textContent = `1 CLEAR · 2 ${formatScore(def.silver)} · 3 ${formatScore(def.gold)}`;
    this.introBest.textContent = `BEST ${formatScore(best)}`;
  }

  /** Fill the 3-star clear card. */
  showClear(def: LevelDef, outcome: ClearOutcome, nextDef: LevelDef | null): void {
    this.clearLevel.textContent = `LEVEL ${def.id} · ${def.name}`;
    for (let i = 0; i < this.clearStars.length; i++) {
      this.clearStars[i].classList.toggle('is-on', i < outcome.stars);
    }
    this.clearScore.textContent = `SCORE ${formatScore(outcome.score)} · BEST ${formatScore(Math.max(outcome.previousBest, outcome.score))}${
      outcome.newBest ? ' · NEW BEST' : ''
    }`;
    this.clearUnlock.textContent = nextDef
      ? `UNLOCKED — NEXT LEVEL: ${nextDef.name}`
      : 'ALL 30 LEVELS CLEARED';
    this.clearReward.textContent =
      outcome.rewardNew && outcome.reward ? `UNLOCKED — ${outcome.reward.label}` : '';
    const total = outcome.shards + outcome.dailyShards;
    this.clearShards.textContent = `+${formatScore(total)} SPARKS${
      outcome.dailyShards > 0 ? ` · DAILY +${outcome.dailyShards}` : ''
    }${total === 0 ? ' · NO NEW STARS' : ''}`;
    this.btnClearNext.hidden = !nextDef;
    this.btnClearNext.textContent = 'NEXT LEVEL';
    if (outcome.rewardNew) this.audioCue();
  }

  private audioCue(): void {
    this.clearReward.classList.remove('is-pop');
    void this.clearReward.offsetWidth;
    this.clearReward.classList.add('is-pop');
  }

  /** Fill the fail card: time, score, saved best, daily sparks, gold shortfall and one tip. */
  showFail(def: LevelDef, time: number, score: number, best: number, dailyShards = 0): void {
    const shown = Math.min(def.target, Math.max(0, Math.floor(time)));
    this.failLevel.textContent = `LEVEL ${def.id} · ${shown} s / ${def.target} s`;
    this.failScore.textContent = `SCORE ${formatScore(score)} · BEST ${formatScore(best)}`;
    this.failShards.textContent =
      dailyShards > 0 ? `+${formatScore(dailyShards)} SPARKS · DAILY BONUS` : '';
    const short = Math.max(0, def.gold - score);
    this.failShort.textContent = short > 0 ? `${formatScore(short)} SHORT OF THE GOLD GOAL` : '';
    this.failTip.textContent = def.tip;
  }

  /** Show/hide the campaign progress HUD (progress bar, danger hatch, level label, gauntlet pips). */
  setCampaignHud(active: boolean, def?: LevelDef | null): void {
    if (!active || !def) {
      if (this.campaignHudKey !== '') {
        this.campaignHudKey = '';
        this.campaignHud.hidden = true;
        this.campaignPips.hidden = true;
        this.campaignGauntletTag.hidden = true;
        this.campaignFill.style.width = '0%';
        this.campaignOrb.style.left = '0%';
      }
      return;
    }
    const key = String(def.id);
    if (key === this.campaignHudKey) return;
    this.campaignHudKey = key;
    this.campaignHud.hidden = false;
    this.campaignLevelLabel.textContent = `LEVEL ${def.id} · ${def.name}`;
    const danger =
      def.id === MAX_LEVEL ? CAMPAIGN_SCORING.dangerSecondsFinal : CAMPAIGN_SCORING.dangerSeconds;
    this.campaignDanger.style.width = `${(clamp(danger / def.target, 0, 1) * 100).toFixed(2)}%`;
    this.campaignPips.hidden = !def.gauntlet;
    this.campaignGauntletTag.hidden = true;
    for (const pip of this.campaignPipEls) pip.classList.remove('is-on');
  }

  /** Progress bar fill, time label, gauntlet pips and the GAUNTLET n/3 tag during a campaign run. */
  updateCampaignHud(time: number, target: number, gauntletWave: number | null, gauntletTag: string | null = null): void {
    const pct = clamp(time / Math.max(1, target), 0, 1) * 100;
    this.campaignFill.style.width = `${pct.toFixed(2)}%`;
    this.campaignOrb.style.left = `${pct.toFixed(2)}%`;
    if (gauntletWave !== null) {
      for (let i = 0; i < this.campaignPipEls.length; i++) {
        this.campaignPipEls[i].classList.toggle('is-on', i < gauntletWave);
      }
      if (gauntletTag) {
        this.campaignGauntletTag.hidden = false;
        this.campaignGauntletTag.textContent = gauntletTag;
      } else {
        this.campaignGauntletTag.hidden = true;
      }
    }
  }

  /** Short center banner (LASER INCOMING, LIGHTS OUT, FAN INCOMING, MIRROR, SPEED ZONE, COLLAPSING GAP). */
  showBanner(text: string): void {
    if (!text) return;
    const el = this.campaignBanner;
    el.textContent = text;
    el.classList.remove('is-on');
    void el.offsetWidth;
    el.classList.add('is-on');
    window.clearTimeout(this.bannerTimer);
    this.bannerTimer = window.setTimeout(() => {
      el.classList.remove('is-on');
    }, 1500);
  }

  hideBanner(): void {
    window.clearTimeout(this.bannerTimer);
    this.campaignBanner.classList.remove('is-on');
  }

  showGameOver(result: RunResult): void {
    this.clearConfetti();
    cancelAnimationFrame(this.counterRaf);
    this.overCard.classList.toggle('is-record', result.isRecord);
    this.finalBest.textContent = formatScore(result.best);
    this.finalTime.textContent = formatTime(result.time);
    this.finalLevel.textContent = String(result.level);
    this.finalSparks.textContent = `+${formatScore(result.sparks)} sparks`;
    this.recordOver.textContent =
      result.isRecord && result.overBest > 0 ? `+${formatScore(result.overBest)} over your best` : '';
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
    this.recordOver.textContent = '';
    this.finalLevel.textContent = '1';
    this.hideNamePrompt();
    this.overRank.textContent = '';
    this.overRank.hidden = true;
  }

  /** Inline name prompt on the game-over card (first run without a saved name). */
  showNamePrompt(): void {
    this.overRank.hidden = true;
    this.overRank.textContent = '';
    this.overNameError.textContent = '';
    this.overNameInput.value = '';
    this.overNameForm.hidden = false;
  }

  hideNamePrompt(): void {
    this.overNameForm.hidden = true;
    this.overNameError.textContent = '';
  }

  /** "RANK 12 · 340 TO TOP 10" line in the game-over slot. Empty hides it. */
  setOverRank(text: string): void {
    this.overRank.textContent = text;
    this.overRank.hidden = text.length === 0;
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
