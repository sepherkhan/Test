/**
 * Game controller: owns the screen state machine, the animation loop, input wiring,
 * audio, persistence (best score, sound, sparks, skins, theme) and the UI.
 * Simulation lives in GameEngine, drawing in Renderer.
 */

import { AchievementsUI } from '../ui/achievements';
import { BoardUI } from '../ui/board';
import { SettingsUI, type SettingsView } from '../ui/settings';
import { ShopUI, type ShopState } from '../ui/shop';
import { UI } from '../ui/ui';
import { getAchievement, type AchievementDef, type AchievementId } from './achievements';
import { AudioEngine, type AudioDebugStats } from './audio';
import { DIFFICULTY, JUICE, PLAYER, STORAGE_KEYS, TUNING, WORLD_HEIGHT } from './config';
import { GameEngine, type EngineJuiceSnapshot } from './engine';
import { InputController } from './input';
import {
  createLeaderboard,
  normalizeUsername,
  rankLine,
  usernameError,
  type BoardFilter,
  type BoardSnapshot,
  type BoardSource,
  type SubmitOutcome,
} from './leaderboard';
import { clamp, smoothFactor } from './math';
import { Renderer } from './renderer';
import { getSkin, isSkinId, SKINS, type SkinDef } from './skins';
import {
  dateKey,
  isSaveStorageKey,
  SaveStore,
  type ControlsMode,
  type RunCommitResult,
  type SaveState,
  type ShakeMode,
} from './save';
import { infiniteMultiplierFor, intervalFor, levelInfo, speedFor } from './spawner';
import { readBool, readString, writeBool, writeString } from './storage';
import { getTheme, isThemeId } from './themes';
import {
  CampaignStore,
  clearedLevelSet,
  summarizeCampaign,
  type CampaignState,
  type CampaignSummary,
  type ClearOutcome,
} from './campaignSave';
import {
  CAMPAIGN_SCORING,
  COPY,
  getLevel,
  isLevelOpen,
  LEVELS_TABLE,
  MAX_LEVEL,
  nextLevelFor,
  skinRewardKey,
  starsForScore,
  themeRewardKey,
  type LevelDef,
} from './levels';
import type { GameEvent, GameScreen, PowerKind, PowerSlot, SparksBreakdown } from './types';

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
  // Upgrade state (shop + juice).
  coins: number;
  ownedSkins: string[];
  selectedSkin: string;
  previewSkin: string;
  theme: string;
  feverTime: number;
  nextMilestone: number;
  smashes: number;
  nearMisses: number;
  milestones: number;
  fevers: number;
  lastSparks: number;
  lastBreakdown: SparksBreakdown;
  graceTime: number;
  mercyTime: number;
  recentNearMisses: number;
  dailyKey: string;
  particles: number;
  shake: number;
  flash: number;
  levelName: string;
  multiplier: number;
  speed: number;
  interval: number;
  powers: Record<PowerSlot, number>;
  protectLock: number;
  powerTokens: Array<{ id: number; kind: string; x: number; y: number }>;
  combo: number;
  hazardCount: number;
  maxHazards: number;
  // Leaderboard state.
  username: string;
  boardOpen: boolean;
  boardFilter: BoardFilter;
  boardSource: BoardSource | 'none';
  boardRows: Array<{ rank: number; username: string; score: number; level: number }>;
  boardPool: number;
  boardMe: { rank: number; score: number; next: { rank: number; gap: number } | null } | null;
  boardHasRemote: boolean;
  boardRateRemainingMs: number;
  boardLastSubmit: { ok: boolean; reason?: string; source?: string; score?: number } | null;
  overRank: string;
  // Save state and run commit.
  save: SaveState;
  saveStored: SaveState;
  runCommitted: boolean;
  runResult: RunCommitResult | null;
  today: string;
  shopReturn: string;
  // Campaign state.
  campaign: CampaignState;
  campaignStored: CampaignState;
  campaignSummary: CampaignSummary;
  nextLevel: number | null;
  activeLevel: number;
  fixedField: boolean;
  fieldRect: { x: number; y: number; w: number; h: number };
  fieldScale: number;
  levelDef: {
    id: number;
    name: string;
    target: number;
    speed: number;
    interval: number;
    multiplier: number;
    difficulty: number;
    silver: number;
    gold: number;
    mgGap: number;
    wallGap: number;
    allowed: string[];
    mechanics: string[];
    patterns: string[];
    gauntlet: { window: number; calm: number; speed: number; start: number; entries: number; lastSpawn: number; clearBy: number } | null;
  } | null;
  gauntlet: { start: number; window: number; calm: number; wave: number; active: boolean; done: boolean; cleared: boolean; fired: number; entries: number } | null;
  mechs: unknown;
  banner: string;
  blackout: { state: string; intensity: number };
  lastOutcome: ClearOutcome | null;
  onLevelClearHook: boolean;
  reducedMotion: boolean;
  systemReducedMotion: boolean;
  shakeScale: number;
  moveSpeed: number;
  audioVolume: number;
  runStars: number;
  ghostPasses: number;
  shieldUsedThisRun: boolean;
  settingsReturn: GameScreen;
  juice: EngineJuiceSnapshot;
  juiceUi: Record<string, unknown>;
  audio: AudioDebugStats;
}

export class Game {
  private screen: GameScreen = 'menu';
  private readonly app: HTMLElement;
  private readonly engine: GameEngine;
  private readonly renderer: Renderer;
  private readonly ui: UI;
  private readonly shop: ShopUI;
  private readonly board = createLeaderboard();
  private readonly boardUI: BoardUI;
  private readonly settingsUI: SettingsUI;
  private readonly achievementsUI: AchievementsUI;
  private readonly input: InputController;
  private readonly audio = new AudioEngine();
  private readonly abort = new AbortController();

  private best = 0;
  private soundOn = true;
  private reducedMotion = false;
  private systemReducedMotion = false;
  private readonly motionQuery: MediaQueryList;
  private hapticsOn = true;
  private settingsReturn: 'menu' | 'paused' | 'gameover' = 'menu';
  // Achievement tracking for the current run.
  private runStars = 0;
  private shieldUsedThisRun = false;
  private redlineChecked = false;
  private marathonChecked = false;
  private checkingShardSaver = false;
  /** True while a progress reset writes the cleared save, so 500+ kept shards do not instantly re-unlock. */
  private suppressShardCheck = false;
  /** Pending read-back timers for achievement unlocks before paying/toasting. */
  private readonly achievementTimers = new Set<number>();

  private coins = 0;
  private owned: Set<string> = new Set<string>([SKINS[0].id]);
  private selectedSkinId: string = SKINS[0].id;
  private themeId: string = getTheme(null).id;
  private lastSparks = 0;
  private lastBreakdown: SparksBreakdown = { score: 0, smash: 0, best: 0, daily: 0 };
  /** True once the live score has passed the stored best in this run. */
  private bestPassed = false;
  /** Short READY / GO cue: seconds left and its stage (0 = READY, 1 = GO, 2 = done). */
  private cueTimer = 0;
  private cueStage = 2;

  private displayScore = 0;
  private deathTimer = 0;
  private readyTimer = 0;
  private readyIndex = -1;
  private goFlash = 0;
  private bottomOffset: number = PLAYER.restOffset;

  // Leaderboard state.
  private username = '';
  private boardFilter: BoardFilter = 'all';
  private boardReturn: 'menu' | 'gameover' = 'menu';
  private boardSeq = 0;
  private boardSnapshot: BoardSnapshot | null = null;
  /** One submit per run: set on the first submit attempt for the current run. */
  private runSubmitted = false;
  private lastRun: { score: number; level: number } | null = null;
  private overRankText = '';
  private lastSubmitOutcome: SubmitOutcome | null = null;

  // Save and run commit.
  private readonly save = new SaveStore();
  private readonly campaignStore = new CampaignStore();
  private shopReturn: 'menu' | 'paused' | 'gameover' = 'menu';
  // Campaign run state.
  private activeLevel: LevelDef | null = null;
  private pendingLevel = 1;
  private fieldFixed = false;
  private campaignBest = 0;
  /** Public hook for the next pass: called after a campaign level is cleared and saved. */
  onLevelClear: ((level: number, stars: number) => void) | null = null;
  private lastOutcome: ClearOutcome | null = null;
  /** True once the current run's best, sparks, daily and submit are committed (at death). */
  private runCommitted = false;
  private runResult: RunCommitResult | null = null;
  /** Debug only: overrides the date key used for the daily bonus. */
  private todayOverride: string | null = null;

  private raf = 0;
  private lastNow = 0;
  private destroyed = false;
  private layoutQueued = false;

  private readonly safeProbe: HTMLElement;
  private observer: ResizeObserver | null = null;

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

    this.motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.systemReducedMotion = this.motionQuery.matches;
    this.reducedMotion = this.systemReducedMotion;
    this.renderer = new Renderer(canvas, this.reducedMotion);
    this.engine = new GameEngine({
      onEvent: (event) => this.handleEvent(event),
      reducedMotion: this.reducedMotion,
    });

    this.showTouchPadsIfNeeded();

    this.input = new InputController(canvas, leftBtn, rightBtn, {
      onPauseToggle: () => this.handlePauseKey(),
      onConfirm: () => this.confirm(),
      onGesture: () => this.audio.unlock(),
      onTouchDetected: () => this.enableTouchPads(),
    });

    this.ui = new UI({
      onStart: () => this.startRun(),
      onPause: () => this.pause(),
      onResume: () => this.resume(),
      onRestart: () => this.restartFromCard(),
      onMenu: () => this.goToMenu(),
      onSoundToggle: () => this.toggleSound(),
      onShop: () => this.openShop(),
      onBoard: (from) => this.openBoard(from),
      onNameSave: (raw) => this.saveNameFromOver(raw),
      onNameSkip: () => this.skipName(),
      onCampaign: () => this.openCampaign(),
      onLevels: () => this.levelButton(),
      onSettings: () => this.openSettings(),
      onAchievements: () => this.openAchievements(),
      onLevelPick: (level) => this.pickLevel(level),
      onIntroPlay: () => this.startCampaignLevel(this.pendingLevel),
      onIntroBack: () => this.openLevels(),
      onClearNext: () => this.nextFromClear(),
      onClearReplay: () => this.replayLevel(),
      onClearLevels: () => this.openLevels(),
      onFailRetry: () => this.replayLevel(),
      onFailLevels: () => this.openLevels(),
    });

    this.shop = new ShopUI({
      onClose: () => this.closeShop(),
      onPreview: (skinId) => this.previewSkin(skinId),
      onBuy: (skinId) => this.buySkin(skinId),
      onEquip: (skinId) => this.equipSkin(skinId),
      onTheme: (themeId) => this.selectTheme(themeId),
    });

    this.boardUI = new BoardUI({
      onClose: () => this.closeBoard(),
      onFilter: (filter) => this.setBoardFilter(filter),
      onName: (name) => this.saveBoardName(name),
    });

    this.settingsUI = new SettingsUI({
      onBack: () => this.closeSettings(),
      onSound: (on) => this.changeSound(on),
      onVolume: (value) => this.changeVolume(value),
      onBallSpeed: (value) => this.changeBallSpeed(value),
      onControls: (mode) => this.changeControls(mode),
      onLeftHanded: (on) => this.changeLeftHanded(on),
      onShake: (mode) => this.changeShake(mode),
      onReduceMotion: (on) => this.changeReduceMotion(on),
      onHaptics: (on) => this.changeHaptics(on),
      onReset: (full) => this.resetProgress(full),
      onDataChanged: () => this.refreshAfterDevAction(),
    });
    this.achievementsUI = new AchievementsUI(() => this.closeAchievements());
    this.username = normalizeUsername(readString(STORAGE_KEYS.username, '')) ?? '';
    this.boardUI.setUsername(this.username);

    // One versioned save object (migrates the old individual keys on first load).
    this.applySave(this.save.current, true);
    this.applyCampaignRewards();
    this.refreshCampaignUI();

    this.layout();
    this.screen = 'menu';
    this.ui.setState('menu');
    this.attachEvents();
  }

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
    for (const timer of this.achievementTimers) window.clearTimeout(timer);
    this.achievementTimers.clear();
    this.observer?.disconnect();
    this.input.destroy();
    this.ui.destroy();
    this.shop.destroy();
    this.boardUI.destroy();
    this.settingsUI.destroy();
    this.achievementsUI.destroy();
    this.renderer.destroy();
  }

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

    // Another tab wrote the save: refresh best, sparks, skins, theme and sound from storage.
    window.addEventListener(
      'storage',
      (event) => {
        if (event.key === STORAGE_KEYS.campaign || event.key === null) this.onCampaignStorageChange();
        if (isSaveStorageKey(event.key)) this.onStorageChange();
      },
      { signal },
    );

    const onMotionChange = (event: MediaQueryListEvent) => {
      this.systemReducedMotion = event.matches;
      // Only follow the system when the player has not picked an explicit setting.
      if (this.save.current.reduceMotion === null) this.applySettings();
      else this.settingsUI.setView(this.settingsView());
    };
    if (typeof this.motionQuery.addEventListener === 'function') {
      this.motionQuery.addEventListener('change', onMotionChange, { signal });
    }
  }

  // ------------------------------------------------------------------------
  // Persistence: one versioned save object
  // ------------------------------------------------------------------------

  /** Copy the save into memory and refresh every place that shows it. */
  private applySave(state: SaveState, initial = false, allowShardCheck = true): void {
    this.best = state.best;
    this.coins = state.sparks;
    this.owned = new Set<string>(state.owned);
    this.selectedSkinId = isSkinId(state.skin) && this.owned.has(state.skin) ? state.skin : SKINS[0].id;
    this.themeId = this.themeAllowed(state.theme) ? getTheme(state.theme).id : getTheme(null).id;
    this.soundOn = state.sound;
    this.audio.setEnabled(this.soundOn);
    this.ui.setSound(this.soundOn);
    this.applySettings();
    this.ui.setBest(this.best);
    this.ui.setCoins(this.coins);
    this.applyTheme();
    this.applySkin();
    if (!initial && this.screen === 'shop') this.shop.update(this.shopState());
    // Reaching 500 sparks through a local spark change unlocks Shard Saver. Storage merges and
    // cosmetic-only reward grants skip this, so a mirrored save never credits or toasts twice.
    if (allowShardCheck) this.checkShardSaver();
  }

  /** Apply every saved preference live: audio, input, shake, motion, haptics and layout flags. */
  private applySettings(): void {
    const state = this.save.current;
    this.audio.setVolume(state.volume);
    this.input.setSpeedScale(state.ballSpeed / 100);
    this.input.setControlsMode(state.controls);
    this.app.dataset.controls = state.controls;
    this.app.classList.toggle('left-handed', state.leftHanded);
    this.renderer.setShakeMode(state.shake);
    this.hapticsOn = state.haptics;
    this.reducedMotion = state.reduceMotion === null ? this.systemReducedMotion : state.reduceMotion;
    this.engine.setReducedMotion(this.reducedMotion);
    this.renderer.setReducedMotion(this.reducedMotion);
    this.ui.setReducedMotion(this.reducedMotion);
    this.settingsUI.setView(this.settingsView());
  }

  private hapticsSupported(): boolean {
    return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
  }

  private settingsView(): SettingsView {
    const state = this.save.current;
    return {
      sound: state.sound,
      volume: state.volume,
      ballSpeed: state.ballSpeed,
      controls: state.controls,
      leftHanded: state.leftHanded,
      shake: state.shake,
      reduceMotion: state.reduceMotion === null ? this.systemReducedMotion : state.reduceMotion,
      reduceMotionAuto: state.reduceMotion === null,
      haptics: state.haptics,
      hapticsSupported: this.hapticsSupported(),
    };
  }

  /** Best-effort haptic tap; ignored when the device has no vibrate or haptics are off. */
  private haptic(ms: number): void {
    if (!this.hapticsOn || !this.hapticsSupported()) return;
    try {
      navigator.vibrate(ms);
    } catch {
      /* Haptics must never break the game. */
    }
  }

  // Settings handlers: save through the safe layer, then apply live.
  private changeSound(on: boolean): void {
    this.save.setSound(on);
    this.applySave(this.save.current);
    this.audio.play('click');
  }

  private changeVolume(value: number): void {
    this.save.setVolume(value);
    this.applySave(this.save.current);
  }

  private changeBallSpeed(value: number): void {
    this.save.setBallSpeed(value);
    this.applySave(this.save.current);
  }

  private changeControls(mode: ControlsMode): void {
    this.save.setControls(mode);
    this.applySave(this.save.current);
    this.audio.play('click');
  }

  private changeLeftHanded(on: boolean): void {
    this.save.setLeftHanded(on);
    this.applySave(this.save.current);
  }

  private changeShake(mode: ShakeMode): void {
    this.save.setShake(mode);
    this.applySave(this.save.current);
    this.audio.play('click');
  }

  private changeReduceMotion(on: boolean): void {
    this.save.setReduceMotion(on);
    this.applySave(this.save.current);
  }

  private changeHaptics(on: boolean): void {
    this.save.setHaptics(on);
    this.applySave(this.save.current);
    if (on) this.haptic(10);
  }

  /** Two-step reset: clears campaign, best, leaderboard name, achievements and the local rows for that name. Preferences stay. */
  private resetProgress(full: boolean): void {
    const clearedName = this.username;
    this.campaignStore.reset();
    this.suppressShardCheck = true;
    try {
      this.applySave(this.save.resetProgress(full));
    } finally {
      this.suppressShardCheck = false;
    }
    // Leaderboard name is always cleared.
    this.setUsername('');
    this.ui.clearGameOver();
    if (full) {
      this.board.clearLocal();
      this.board.resetRateLimit();
      this.boardSnapshot = null;
      this.lastSubmitOutcome = null;
      this.overRankText = '';
      this.runSubmitted = false;
      this.lastRun = null;
      this.ui.setOverRank('');
    } else {
      // KEEP clears the name, so remove this player's local board rows too. Remote rows are untouched.
      this.board.removeLocalByName(clearedName);
      this.boardSnapshot = null;
    }
    this.boardSeq++;
    this.refreshCampaignUI();
    this.achievementsUI.render(this.campaignStore.current);
    // A reset opened from the game-over card returns to the menu (the card is now stale).
    if (this.settingsReturn === 'gameover') this.settingsReturn = 'menu';
    this.settingsUI.showResetDone(full);
    this.settingsUI.setView(this.settingsView());
    this.audio.play('click');
  }

  /**
   * DEV panel: a cheat or backup import rewrote storage directly, so storage is the new live
   * state. Reload instead of merging: a reset must not bring old memory values back.
   */
  private refreshAfterDevAction(): void {
    this.save.reloadFromStorage();
    this.campaignStore.reloadFromStorage();
    // Level-only rewards from a restored or cheated campaign can grant skins into the save.
    this.applyCampaignRewards();
    // A reset or import can clear or restore the leaderboard name.
    const storedName = normalizeUsername(readString(STORAGE_KEYS.username, '')) ?? '';
    if (storedName !== this.username) {
      this.username = storedName;
      this.boardUI.setUsername(storedName);
    }
    this.boardSnapshot = null;
    this.applySave(this.save.current, false, false);
    this.refreshCampaignUI();
    if (this.screen === 'levels') this.ui.renderLevels(this.campaignStore.current);
    this.achievementsUI.render(this.campaignStore.current);
    this.settingsUI.setView(this.settingsView());
  }

  /** Storage event from another tab: merge in memory, then refresh the interface. */
  private onStorageChange(): void {
    const changed = this.save.syncFromStorage();
    if (!changed) return;
    this.applySave(this.save.current, false, true);
    if (this.screen === 'playing') {
      this.ui.setHudBest(this.best);
      if (this.engine.score > this.best) this.bestPassed = true;
    }
  }

  /** Campaign key changed in another tab: merge, grant any level-only skins, redraw campaign UI. */
  private onCampaignStorageChange(): void {
    const changed = this.campaignStore.syncFromStorage();
    const granted = this.applyCampaignRewards();
    if (changed || granted) this.refreshCampaignUI();
    if (changed && this.screen === 'levels') this.ui.renderLevels(this.campaignStore.current);
  }

  /** Copy granted level-only skins into the main save's owned list (read-merge-write). */
  private applyCampaignRewards(): boolean {
    let changed = false;
    const state = this.campaignStore.current;
    for (const key of state.unlockedCosmetics) {
      if (!key.startsWith('skin:')) continue;
      const id = key.slice(5);
      if (!isSkinId(id)) continue;
      if (this.save.current.owned.includes(id)) continue;
      if (this.save.grantSkin(id)) changed = true;
    }
    if (changed) {
      this.applySave(this.save.current, false, false);
    }
    return changed;
  }

  /** Menu progress bar, level select, campaign HUD off and shop gating. */
  private refreshCampaignUI(): void {
    const state = this.campaignStore.current;
    const summary = summarizeCampaign(state);
    const next = nextLevelFor(clearedLevelSet(state));
    this.ui.setCampaignSummary(summary, next);
    if (this.screen === 'levels') this.ui.renderLevels(state);
    if (this.screen === 'shop') this.shop.update(this.shopState());
  }

  private applySkin(): void {
    const skin = getSkin(this.selectedSkinId);
    this.engine.setSkin(skin);
    this.renderer.setSkin(skin);
  }

  private applyTheme(): void {
    const theme = getTheme(this.themeId);
    this.app.dataset.theme = theme.id;
    this.renderer.setTheme(theme);
  }

  private shopState(): ShopState {
    const c = this.campaignStore.current;
    return {
      coins: this.coins,
      owned: this.owned,
      selected: this.selectedSkinId,
      theme: this.themeId,
      cleared: clearedLevelSet(c),
      unlockedCosmetics: new Set(c.unlockedCosmetics),
    };
  }

  /** A theme is selectable when it is free or its level-only reward was granted. */
  private themeAllowed(id: string): boolean {
    if (!isThemeId(id)) return false;
    const theme = getTheme(id);
    return theme.unlockLevel <= 0 || this.campaignStore.hasCosmetic(themeRewardKey(theme.id));
  }

  // ------------------------------------------------------------------------
  // Shop actions
  // ------------------------------------------------------------------------

  /** Open the shop from the menu, the pause card or the game-over card; it returns to that card. */
  private openShop(): void {
    if (this.screen !== 'menu' && this.screen !== 'paused' && this.screen !== 'gameover') return;
    this.audio.play('click');
    this.shopReturn = this.screen;
    this.screen = 'shop';
    this.ui.setState('shop');
    this.renderer.setSkin(getSkin(this.selectedSkinId));
    this.shop.setBackLabel(
      this.shopReturn === 'menu'
        ? 'BACK TO MENU'
        : this.shopReturn === 'paused'
          ? 'BACK TO PAUSE'
          : 'BACK TO GAME OVER',
    );
    this.shop.openWith(this.shopState());
  }

  private closeShop(): void {
    if (this.screen !== 'shop') return;
    this.shop.close();
    this.screen = this.shopReturn;
    this.renderer.setSkin(getSkin(this.selectedSkinId));
    this.ui.setState(this.shopReturn);
    this.audio.play('click');
  }

  /** Tap a tile: show the skin in the shop preview and on the menu orb behind it. */
  private previewSkin(id: string): void {
    if (this.screen !== 'shop' || !isSkinId(id)) return;
    this.renderer.setSkin(getSkin(id));
    this.audio.play('click');
  }

  /** Level gate: a level-only skin needs its campaign reward; a shop skin needs the level before it cleared. */
  private skinUnlocked(skin: SkinDef): boolean {
    if (skin.levelOnly) {
      return this.owned.has(skin.id) || this.campaignStore.hasCosmetic(skinRewardKey(skin.id));
    }
    if (skin.unlockLevel <= 1) return true;
    return clearedLevelSet(this.campaignStore.current).has(skin.unlockLevel);
  }

  /** Buy an open skin with sparks. Validates id, level gate, price and balance. */
  private buySkin(id: string): void {
    if (this.screen !== 'shop' || !isSkinId(id)) return;
    const skin = getSkin(id);
    if (!this.skinUnlocked(skin)) return;
    if (this.owned.has(skin.id)) {
      this.equipSkin(skin.id);
      return;
    }
    if (skin.levelOnly) return;
    // Read-merge-write: merge storage first, then subtract the price from the merged balance.
    const bought = this.save.buySkin(skin.id, Math.max(0, Math.floor(skin.price)));
    this.applySave(this.save.current);
    if (bought) this.audio.play('bonus');
    this.shop.update(this.shopState());
  }

  /** Equip an owned skin. */
  private equipSkin(id: string): void {
    if (this.screen !== 'shop' || !isSkinId(id) || !this.owned.has(id)) return;
    const changed = this.save.equipSkin(id);
    this.applySave(this.save.current);
    if (changed) this.audio.play('click');
    this.shop.update(this.shopState());
  }

  /** Pick an open background theme; applies at once and persists. */
  private selectTheme(id: string): void {
    if (this.screen !== 'shop' || !isThemeId(id) || !this.themeAllowed(id)) return;
    const changed = this.save.setTheme(id);
    this.applySave(this.save.current);
    if (changed) this.audio.play('click');
    this.shop.update(this.shopState());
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

  /** Switch between the full-bleed Infinite field and the fixed 1000 x 1000 campaign field. */
  private setFieldMode(fixed: boolean): void {
    if (this.fieldFixed === fixed) return;
    this.fieldFixed = fixed;
    this.renderer.setFixedField(fixed);
    this.app.classList.toggle('is-campaign', fixed);
    this.layout();
  }

  private layout(): void {
    const cssW = Math.max(1, this.app.clientWidth);
    const cssH = Math.max(1, this.app.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.resize(cssW, cssH, dpr);
    const worldW = this.renderer.worldW;

    if (this.fieldFixed) {
      // Campaign: fixed 1000 x 1000 field centered in the canvas; orb at y=850 (bottomOffset 150).
      this.bottomOffset = 150;
      const rect = this.renderer.fieldRect;
      this.engine.resize(1000, 1000, 150);
      const minX = PLAYER.radius + PLAYER.sidePadding;
      const maxX = 1000 - PLAYER.radius - PLAYER.sidePadding;
      this.input.setField(rect.x, rect.w, cssW);
      this.input.setBounds(minX, maxX, 1000);
      this.input.setTargetX(this.engine.player.x);
      return;
    }

    this.input.setField(0, cssW, cssW);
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
    const mode = this.screen === 'playing' ? 'playing' : this.screen === 'paused' ? 'paused' : 'menu';
    this.renderer.render(dt, mode, this.engine);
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

    // READY (450 ms) then GO! (450 ms). The simulation runs the whole time.
    if (this.cueTimer > 0) {
      this.cueTimer -= dt;
      if (this.cueStage === 0 && this.cueTimer <= 0.45) {
        this.cueStage = 1;
        this.ui.setCountdown('GO!');
      }
      if (this.cueTimer <= 0) {
        this.cueTimer = 0;
        this.cueStage = 2;
        this.ui.setCountdown(null);
      }
    }

    const control = this.input.getState();
    this.engine.update(dt, control);
    // A campaign win switches to the clear card inside the event handler.
    if (this.screen !== 'playing') return;
    this.ui.setCombo(this.engine.combo);
    if (control.axis !== 0) this.input.setTargetX(this.engine.player.x);
    this.updatePadFade();

    if (!this.activeLevel) this.checkInfiniteAchievements();
    const level = this.activeLevel;
    // BEST chip (Infinite): pulse once when the live score first passes the stored best.
    if (!level && this.best > 0 && this.engine.score > this.best) {
      if (!this.bestPassed) {
        this.bestPassed = true;
        this.ui.pulseHudBest();
      }
      this.ui.setHudBest(Math.floor(this.engine.score));
    } else if (level && this.engine.score > this.campaignBest) {
      if (!this.bestPassed) {
        this.bestPassed = true;
        this.ui.pulseHudBest();
      }
      this.ui.setHudBest(Math.floor(this.engine.score));
    }

    this.ui.setHudNewBest(this.bestPassed && this.engine.mode !== 'dying' && this.engine.score > 0);

    if (this.engine.mode === 'dying') {
      this.deathTimer -= dt;
      if (this.deathTimer <= 0) {
        if (level) this.finishCampaignFail(level);
        else this.finishRun();
        return;
      }
    }

    // Animated HUD counter eases toward the true score.
    const score = this.engine.score;
    this.displayScore += (score - this.displayScore) * smoothFactor(14, dt);
    if (Math.abs(score - this.displayScore) < 0.5) this.displayScore = score;
    if (level) {
      const left = Math.max(0, Math.ceil(level.target - this.engine.time));
      this.ui.updateHud(this.displayScore, this.engine.time, this.engine.shieldTime, `${left} s`);
      const g = this.engine.gauntletInfo;
      const pips = level.gauntlet ? (g ? (g.active ? Math.max(1, g.wave) : g.done ? 3 : 0) : 0) : null;
      const tag = level.gauntlet && g && (g.active || g.done) ? `GAUNTLET ${Math.min(3, Math.max(1, g.wave))}/3` : null;
      this.ui.updateCampaignHud(this.engine.time, level.target, pips, tag);
    } else {
      this.ui.updateHud(this.displayScore, this.engine.time, this.engine.shieldTime);
    }
    this.ui.updateFever(this.engine.feverTime, JUICE.feverDuration);
    if (!level) {
      const info = levelInfo(this.engine.level);
      this.ui.setLevel(this.engine.level, info.name, infiniteMultiplierFor(this.engine.time), speedFor(this.engine.time));
    }
    this.ui.setPowers(this.engine.powers);
  }

  // ------------------------------------------------------------------------
  // State transitions
  // ------------------------------------------------------------------------

  private edgeGlowForLevel(level: number): number {
    return clamp(JUICE.edgeGlowPerLevel * Math.max(0, level - 1), 0, JUICE.edgeGlowMax);
  }

  private restartFromCard(): void {
    if (this.screen === 'paused' && this.activeLevel) {
      this.startCampaignLevel(this.activeLevel.id);
      return;
    }
    this.startRun();
  }

  private startRun(): void {
    this.setFieldMode(false);
    this.activeLevel = null;
    this.ui.cancelSequences();
    this.ui.setHudNewBest(false);
    this.ui.setCombo(0);
    this.ui.setCampaignHud(false);
    this.ui.hideBanner();
    this.audio.stopAll();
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
    this.lastSparks = 0;
    this.lastBreakdown = { score: 0, smash: 0, best: 0, daily: 0 };
    this.bestPassed = false;
    this.runStars = 0;
    this.shieldUsedThisRun = false;
    this.redlineChecked = false;
    this.marathonChecked = false;
    // New run: allow one commit, one leaderboard submit, and ignore any older rank result.
    this.boardSeq++;
    this.runCommitted = false;
    this.runResult = null;
    this.runSubmitted = false;
    this.lastRun = null;
    this.overRankText = '';
    this.lastSubmitOutcome = null;
    this.ui.setPadsDimmed(false);
    this.ui.setEdgeGlow(0);
    this.ui.setHudBest(this.best);
    this.ui.updateHud(0, 0, 0);
    // Short READY / GO cue. It never blocks play: the run starts on the first frame.
    if (this.reducedMotion) {
      this.cueTimer = 0;
      this.cueStage = 2;
      this.ui.setCountdown(null);
    } else {
      this.cueTimer = 0.9;
      this.cueStage = 0;
      this.ui.setCountdown('READY');
    }
    this.showHintIfNeeded();
    this.input.reset(this.engine.player.x);
    this.input.setEnabled(true);
  }

  // ------------------------------------------------------------------------
  // Campaign transitions
  // ------------------------------------------------------------------------

  private openCampaign(): void {
    this.openLevels();
  }

  /** LEVELS button: from the level select it returns to the menu, otherwise it opens the level select. */
  private levelButton(): void {
    if (this.screen === 'levels') {
      this.goToMenu();
      return;
    }
    this.openLevels();
  }

  private openLevels(): void {
    if (this.screen === 'playing' || this.screen === 'paused') return;
    this.setFieldMode(false);
    this.activeLevel = null;
    this.audio.stopAll();
    this.audio.play('click');
    this.screen = 'levels';
    this.ui.setCampaignHud(false);
    this.ui.hideBanner();
    this.ui.renderLevels(this.campaignStore.current);
    this.ui.setState('levels');
  }

  private pickLevel(level: number): void {
    if (this.screen !== 'levels') return;
    const id = Math.max(1, Math.min(MAX_LEVEL, Math.round(level)));
    const cleared = clearedLevelSet(this.campaignStore.current);
    if (!isLevelOpen(id, cleared)) {
      this.audio.play('click');
      this.ui.showLevelsToast(`${COPY.lockedTitle} — ${COPY.lockedBody(id - 1)}`);
      return;
    }
    this.audio.play('click');
    this.openIntro(id);
  }

  private openIntro(level: number): void {
    const def = getLevel(level);
    this.pendingLevel = def.id;
    this.setFieldMode(false);
    this.screen = 'intro';
    this.ui.showIntro(def, this.campaignStore.current.levels[String(def.id)]?.best ?? 0);
    this.ui.setState('intro');
  }

  /** Settings is reachable from the menu, the pause card and the game-over card. */
  private openSettings(): void {
    if (this.screen === 'menu' || this.screen === 'paused' || this.screen === 'gameover') {
      this.settingsReturn = this.screen;
    } else if (this.screen !== 'settings') {
      return;
    }
    this.audio.play('click');
    this.screen = 'settings';
    this.ui.setState('settings');
    this.settingsUI.open(this.settingsView());
  }

  private closeSettings(): void {
    if (this.screen !== 'settings') return;
    this.settingsUI.closeResetConfirm();
    this.screen = this.settingsReturn;
    this.ui.setState(this.screen);
    this.audio.play('click');
  }

  private openAchievements(): void {
    if (this.screen !== 'menu') return;
    this.audio.play('click');
    this.achievementsUI.render(this.campaignStore.current);
    this.screen = 'achievements';
    this.ui.setState('achievements');
  }

  private closeAchievements(): void {
    if (this.screen !== 'achievements') return;
    this.screen = 'menu';
    this.ui.setState('menu');
    this.audio.play('click');
  }

  private startCampaignLevel(level: number): void {
    const def = getLevel(level);
    this.pendingLevel = def.id;
    this.activeLevel = def;
    this.setFieldMode(true);
    this.ui.cancelSequences();
    this.ui.setHudNewBest(false);
    this.ui.setCombo(0);
    this.audio.stopAll();
    this.audio.play('start');
    this.ui.clearGameOver();
    this.screen = 'playing';
    this.ui.setState('playing');

    this.engine.reset({ width: 1000, height: 1000, bottomOffset: 150 }, def);
    this.displayScore = 0;
    this.deathTimer = 0;
    this.readyTimer = 0;
    this.readyIndex = -1;
    this.goFlash = 0;
    this.lastSparks = 0;
    this.lastBreakdown = { score: 0, smash: 0, best: 0, daily: 0 };
    this.bestPassed = false;
    this.runStars = 0;
    this.shieldUsedThisRun = false;
    this.redlineChecked = false;
    this.marathonChecked = false;
    this.runCommitted = false;
    this.runResult = null;
    this.runSubmitted = false;
    this.lastRun = null;
    this.overRankText = '';
    this.lastSubmitOutcome = null;
    this.lastOutcome = null;
    this.boardSeq++;
    this.ui.setPadsDimmed(false);
    this.ui.setEdgeGlow(0);
    this.campaignBest = this.campaignStore.current.levels[String(def.id)]?.best ?? 0;
    this.ui.setHudBest(this.campaignBest);
    this.ui.setPowers({ slow: 0, ghost: 0, magnet: 0, double: 0 });
    this.ui.setCampaignHud(true, def);
    this.ui.updateCampaignHud(0, def.target, def.gauntlet ? 0 : null);
    this.ui.hideBanner();
    this.ui.updateHud(0, 0, 0, `${def.target} s`);
    if (this.reducedMotion) {
      this.cueTimer = 0;
      this.cueStage = 2;
      this.ui.setCountdown(null);
    } else {
      this.cueTimer = 0.9;
      this.cueStage = 0;
      this.ui.setCountdown('READY');
    }
    this.input.reset(this.engine.player.x);
    this.input.setEnabled(true);
  }

  private replayLevel(): void {
    const id = this.activeLevel?.id ?? this.pendingLevel;
    this.startCampaignLevel(id);
  }

  private nextFromClear(): void {
    const id = this.activeLevel?.id ?? this.pendingLevel;
    if (id >= MAX_LEVEL) return;
    this.audio.stopAll();
    this.audio.play('click');
    this.openIntro(id + 1);
  }

  /** Campaign win: record the clear, pay sparks and rewards, then show the 3-star clear card. */
  private finishCampaignClear(): void {
    const def = this.activeLevel;
    if (!def || this.screen !== 'playing') return;
    this.engine.cancelFreeze();
    const score = Math.max(0, Math.floor(this.engine.score));
    const stars = starsForScore(def.id, score);
    const outcome = this.campaignStore.recordClear(def.id, score, stars, this.todayKey());
    this.lastOutcome = outcome;
    if (outcome.reward && outcome.reward.kind === 'skin' && isSkinId(outcome.reward.id)) {
      this.save.grantSkin(outcome.reward.id);
    }
    const paid = outcome.shards + outcome.dailyShards;
    if (paid > 0) this.save.earnSparks(paid);
    this.applySave(this.save.current);
    this.applyCampaignRewards();
    this.screen = 'clear';
    this.input.setEnabled(false);
    this.input.releaseAll();
    this.input.reset(this.engine.player.x);
    this.ui.setPadsDimmed(false);
    this.ui.setCampaignHud(false);
    this.ui.hideBanner();
    this.ui.setCountdown(null);
    this.ui.setEdgeGlow(0);
    const nextDef = def.id < MAX_LEVEL ? getLevel(def.id + 1) : null;
    this.ui.showClear(def, outcome, nextDef);
    this.ui.setState('clear');
    this.ui.setBest(this.best);
    this.refreshCampaignUI();
    this.evaluateClearAchievements(def, outcome);
    this.audio.stopAll();
    this.audio.play(outcome.stars >= 3 ? 'clear3' : 'clear');
    this.ui.playClearSequence(outcome.stars);
    if (typeof this.onLevelClear === 'function') {
      try {
        this.onLevelClear(def.id, outcome.stars);
      } catch {
        /* The hook must never break the game. */
      }
    }
  }

  /** Campaign fail: save the level best (no clear, no stars), pay the daily bonus if due, then show the fail card. Never touches Infinite best/board. */
  private finishCampaignFail(def: LevelDef): void {
    this.engine.cancelFreeze();
    const score = Math.max(0, Math.floor(this.engine.score));
    const outcome = this.campaignStore.recordFail(def.id, score, this.todayKey());
    if (outcome.dailyShards > 0) {
      this.save.earnSparks(outcome.dailyShards);
      this.applySave(this.save.current);
    }
    this.screen = 'fail';
    this.input.setEnabled(false);
    this.input.releaseAll();
    this.input.reset(this.engine.player.x);
    this.ui.setPadsDimmed(false);
    this.ui.setCampaignHud(false);
    this.ui.hideBanner();
    this.ui.setCountdown(null);
    this.ui.setEdgeGlow(0);
    this.ui.showFail(def, this.engine.time, score, outcome.best, outcome.dailyShards);
    this.ui.setState('fail');
    this.refreshCampaignUI();
    this.audio.stopAll();
    this.audio.play('fail');
  }

  /** First run only: a short fading drag hint near the orb. */
  private showHintIfNeeded(): void {
    if (this.reducedMotion) return;
    if (readBool(STORAGE_KEYS.hintShown, false)) return;
    writeBool(STORAGE_KEYS.hintShown, true);
    this.ui.showDragHint();
  }

  private pause(silent = false): void {
    if (this.screen !== 'playing' || this.engine.mode === 'dying') return;
    this.engine.cancelFreeze();
    this.screen = 'paused';
    this.input.setEnabled(false);
    this.input.releaseAll();
    this.ui.setPauseStats(this.engine.score, this.engine.time, this.activeLevel ? this.campaignBest : this.best);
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
    // Mercy on resume: the first 0.25 s after GO cannot be fatal.
    this.engine.grantMercy();
    this.lastNow = performance.now();
    this.ui.setEdgeGlow(this.activeLevel ? 0 : this.edgeGlowForLevel(this.engine.level));
    this.ui.updateFever(this.engine.feverTime, JUICE.feverDuration);
    this.audio.play('click');
  }

  /**
   * Commit the run at the moment of death: best, sparks, the daily bonus and the
   * leaderboard submit. A reload or close during the death animation keeps them.
   * Guarded so it commits once only.
   */
  private commitRunAtDeath(): void {
    if (this.runCommitted) return;
    this.runCommitted = true;
    const score = Math.max(0, Math.floor(this.engine.score));
    const level = this.engine.level;
    // Read-merge-write against storage, so a stale tab never takes a false record bonus.
    const result = this.save.commitRun(score, this.engine.smashes, this.todayKey());
    this.runResult = result;
    this.lastSparks = result.sparks;
    this.lastBreakdown = result.breakdown;
    this.overRankText = '';
    this.ui.setOverRank('');
    this.applySave(this.save.current);

    // Leaderboard: one submit per run, started at death. Without a name the card asks inline.
    this.lastRun = { score, level };
    this.runSubmitted = false;
    if (this.username) void this.submitRun(score, level);
  }

  private finishRun(): void {
    if (!this.runResult) this.commitRunAtDeath();
    const result = this.runResult;
    if (!result) return;
    this.engine.cancelFreeze();

    this.screen = 'gameover';
    this.input.setEnabled(false);
    this.input.releaseAll();
    this.input.reset(this.engine.player.x);
    this.ui.setPadsDimmed(false);
    this.ui.setBest(this.best);
    this.ui.showGameOver({
      score: result.score,
      best: result.best,
      time: this.engine.time,
      isRecord: result.isRecord,
      level: this.engine.level,
      sparks: result.sparks,
      breakdown: result.breakdown,
      overBest: result.overBest,
    });
    this.ui.setState('gameover');
    // A rank computed during the death animation is shown now; a later one updates the card.
    if (this.overRankText) this.ui.setOverRank(this.overRankText);
    this.ui.playGameOverSequence(result.isRecord);
    if (result.isRecord) {
      this.audio.play('record');
    }

    if (!this.username) {
      this.ui.showNamePrompt();
    } else if (!this.runSubmitted) {
      void this.submitRun(result.score, this.engine.level);
    }
  }

  /** Local date as YYYY-MM-DD, used for the daily bonus. */
  private todayKey(): string {
    if (this.todayOverride) return this.todayOverride;
    return dateKey();
  }

  /** Fade the pads out while a finger drags close to the orb. */
  private updatePadFade(): void {
    const near =
      this.input.dragging && Math.abs(this.input.worldX - this.engine.player.x) < PLAYER.padFadeDistance;
    this.ui.setPadsDimmed(near);
  }

  private goToMenu(): void {
    this.boardSeq++;
    this.setFieldMode(false);
    this.activeLevel = null;
    this.engine.cancelFreeze();
    this.ui.cancelSequences();
    this.ui.setHudNewBest(false);
    this.ui.setCombo(0);
    this.audio.stopAll();
    this.screen = 'menu';
    this.input.setEnabled(false);
    this.input.releaseAll();
    this.ui.clearGameOver();
    this.ui.setCampaignHud(false);
    this.ui.hideBanner();
    this.ui.setBest(this.best);
    this.refreshCampaignUI();
    this.ui.setState('menu');
    this.audio.play('click');
  }

  private handlePauseKey(): void {
    if (this.screen === 'shop') this.closeShop();
    else if (this.screen === 'leaderboard') this.closeBoard();
    else if (this.screen === 'settings') this.closeSettings();
    else if (this.screen === 'achievements') this.closeAchievements();
    else if (this.screen === 'levels') this.goToMenu();
    else if (this.screen === 'intro') this.openLevels();
    else if (this.screen === 'clear' || this.screen === 'fail') this.openLevels();
    else this.togglePause();
  }

  private togglePause(): void {
    if (this.screen === 'playing') this.pause();
    else if (this.screen === 'paused') this.resume();
  }

  private confirm(): void {
    if (this.screen === 'menu' || this.screen === 'gameover') this.startRun();
    else if (this.screen === 'paused') this.resume();
    else if (this.screen === 'intro') this.startCampaignLevel(this.pendingLevel);
  }

  private toggleSound(): void {
    this.save.setSound(!this.soundOn);
    this.applySave(this.save.current);
    this.audio.play('click');
  }

  /**
   * Unlock each achievement once (read-merge-write in the campaign save). The write is read back
   * before sparks are paid or toasts are shown, and once more after a short settle so two tabs
   * racing on the same unlock credit and toast only the winning write.
   */
  private unlockAchievements(ids: AchievementId[]): void {
    const pending: Array<{ id: AchievementId; def: AchievementDef; claim: string }> = [];
    const date = this.todayKey();
    const now = Date.now();
    for (const id of ids) {
      const def = getAchievement(id);
      if (!def) continue;
      const claim = this.campaignStore.unlockAchievement(id, date, now);
      if (claim) pending.push({ id, def, claim });
    }
    if (pending.length === 0) return;
    const timer = window.setTimeout(() => {
      this.achievementTimers.delete(timer);
      this.finalizeAchievementClaims(pending);
    }, 50);
    this.achievementTimers.add(timer);
  }

  /** Read the save back after the settle delay, then pay/toast only claims still stored as winner. */
  private finalizeAchievementClaims(pending: Array<{ id: AchievementId; def: AchievementDef; claim: string }>): void {
    let paid = 0;
    const unlocked: AchievementDef[] = [];
    for (const item of pending) {
      if (!this.campaignStore.verifyAchievementClaim(item.id, item.claim)) continue;
      paid += item.def.shards;
      unlocked.push(item.def);
    }
    if (unlocked.length === 0) {
      this.refreshCampaignUI();
      if (this.screen === 'achievements') this.achievementsUI.render(this.campaignStore.current);
      return;
    }
    this.save.earnSparks(paid);
    for (const def of unlocked) this.ui.showAchievementToast(def);
    // A clear/fail card already plays its own clear/fail cue right away; match the old behaviour
    // where the unlock cue was stopped by that card cue, not replayed after the settle delay.
    if (this.screen !== 'clear' && this.screen !== 'fail') {
      this.audio.play('unlock');
      this.haptic(12);
    }
    this.applySave(this.save.current);
    if (this.screen === 'achievements') this.achievementsUI.render(this.campaignStore.current);
  }

  /** Clear-based rules, evaluated from the real recorded clear outcome. */
  private evaluateClearAchievements(def: LevelDef, outcome: ClearOutcome): void {
    const ids: AchievementId[] = [];
    if (def.id === 1) ids.push('first_light');
    if (def.id === 10) ids.push('campaign_10');
    if (def.id === 15) ids.push('halfway');
    if (def.id === 20) ids.push('gauntlet_runner');
    if (def.id === 30) ids.push('redline');
    if (outcome.stars >= 3) ids.push('clean_exit');
    if (!this.shieldUsedThisRun) ids.push('no_shield');
    const state = this.campaignStore.current;
    const summary = summarizeCampaign(state);
    if (summary.stars >= 30) ids.push('stars_30');
    if (summary.stars >= 60) ids.push('stars_60');
    let perfect = 0;
    for (let i = 1; i <= MAX_LEVEL; i++) {
      const p = state.levels[String(i)];
      if (p && p.cleared && p.stars >= 3) perfect++;
    }
    if (perfect >= 10) ids.push('perfect_10');
    this.unlockAchievements(ids);
  }

  /** Shard Saver: holding 500 shards, checked whenever the balance is refreshed after shard changes. */
  private checkShardSaver(): void {
    if (this.checkingShardSaver || this.suppressShardCheck) return;
    if (this.coins < 500) return;
    if (this.campaignStore.hasAchievement('shard_saver')) return;
    this.checkingShardSaver = true;
    try {
      this.unlockAchievements(['shard_saver']);
    } finally {
      this.checkingShardSaver = false;
    }
  }

  /** Infinite-only run-length and REDLINE rules, checked from the live run clock. */
  private checkInfiniteAchievements(): void {
    if (!this.redlineChecked && (this.engine.level >= 6 || this.engine.time >= 210)) {
      this.redlineChecked = true;
      this.unlockAchievements(['redline_diver']);
    }
    if (!this.marathonChecked && this.engine.time >= 240) {
      this.marathonChecked = true;
      this.unlockAchievements(['marathon']);
    }
  }

  private handleEvent(event: GameEvent): void {
    switch (event.type) {
      case 'pickup':
        if (event.kind === 'shield') {
          this.shieldUsedThisRun = true;
          this.audio.play('shield');
          this.haptic(5);
        } else {
          this.audio.play('star');
          this.ui.bumpScore();
          this.runStars++;
          if (this.runStars === 25) this.unlockAchievements(['star_hunter']);
        }
        break;
      case 'smash':
        this.audio.play('shield-hit');
        this.ui.bumpScore();
        this.haptic(6);
        break;
      case 'ghost-pass':
        if (event.count === 10) this.unlockAchievements(['ghost_walker']);
        break;
      case 'shield-end':
        this.audio.play('shield-end');
        break;
      case 'levelup':
        this.audio.play('levelup');
        this.ui.setEdgeGlow(this.edgeGlowForLevel(event.level));
        this.ui.bumpScore();
        break;
      case 'milestone':
        this.audio.play('milestone');
        this.ui.bumpScore();
        break;
      case 'near-miss':
        this.ui.bumpScore();
        this.audio.play('near-miss');
        break;
      case 'power':
        this.audio.play(`power-${event.kind}` as 'power-slow' | 'power-ghost' | 'power-magnet' | 'power-double');
        this.ui.showPowerHint(event.kind);
        this.ui.showPowerPickup(event.kind);
        break;
      case 'power-end':
        break;
      case 'bomb':
        if (this.reducedMotion) {
          // Reduce Motion bomb: one static ring and one smash sound, no icon pop.
          this.audio.play('bomb');
        } else {
          this.audio.play('power-bomb');
          this.audio.play('bomb');
          this.ui.showPowerPickup('bomb');
        }
        this.ui.bumpScore();
        this.ui.showPowerHint('bomb');
        if (event.cleared >= 5) this.unlockAchievements(['bombardier']);
        break;
      case 'fever':
        this.audio.play('fever');
        break;
      case 'death':
        this.audio.play('death');
        this.haptic(24);
        this.deathTimer = TUNING.deathDuration;
        this.ui.setCountdown(null);
        this.ui.setEdgeGlow(0);
        // Campaign deaths never touch the Infinite best, sparks breakdown or leaderboard.
        if (!this.activeLevel) this.commitRunAtDeath();
        break;
      case 'banner':
        this.ui.showBanner(event.text);
        break;
      case 'gauntlet':
        this.audio.play('gauntlet');
        break;
      case 'win':
        this.finishCampaignClear();
        break;
    }
  }

  // ------------------------------------------------------------------------
  // Leaderboard
  // ------------------------------------------------------------------------

  private setUsername(name: string): void {
    this.username = name;
    writeString(STORAGE_KEYS.username, name);
    this.boardUI.setUsername(name);
  }

  /** Save the name typed on the game-over card. Returns an error message, or '' on success. */
  private saveNameFromOver(raw: string): string {
    const error = usernameError(raw);
    if (error) return error;
    const clean = normalizeUsername(raw);
    if (!clean) return 'Pick another name.';
    this.setUsername(clean);
    this.ui.hideNamePrompt();
    this.audio.play('bonus');
    if (this.lastRun && !this.runSubmitted) void this.submitRun(this.lastRun.score, this.lastRun.level);
    return '';
  }

  /** Player skipped the name prompt: scores still save locally, nothing is sent. */
  private skipName(): void {
    this.ui.hideNamePrompt();
    this.audio.play('click');
  }

  /** Change the name from the leaderboard screen. */
  private saveBoardName(name: string): void {
    const clean = normalizeUsername(name);
    if (!clean) return;
    this.setUsername(clean);
    this.audio.play('click');
    void this.refreshBoard();
  }

  private openBoard(from: 'menu' | 'gameover'): void {
    if (this.screen !== 'menu' && this.screen !== 'gameover') return;
    this.audio.play('click');
    this.boardReturn = from;
    this.screen = 'leaderboard';
    this.boardFilter = 'all';
    this.boardSnapshot = null;
    this.ui.setState('leaderboard');
    this.boardUI.open(this.boardFilter, this.username);
    void this.refreshBoard();
  }

  private closeBoard(): void {
    if (this.screen !== 'leaderboard') return;
    this.boardSeq++;
    this.boardUI.close();
    this.screen = this.boardReturn;
    this.ui.setState(this.boardReturn);
    this.audio.play('click');
  }

  private setBoardFilter(filter: BoardFilter): void {
    if (this.screen !== 'leaderboard') return;
    if (filter !== 'all' && filter !== 'today') return;
    this.boardFilter = filter;
    void this.refreshBoard();
  }

  private async refreshBoard(): Promise<void> {
    const seq = ++this.boardSeq;
    const filter = this.boardFilter;
    const name = this.username;
    this.boardUI.setLoading(true);
    let snap: BoardSnapshot | null = null;
    try {
      snap = await this.board.board(filter, name);
    } catch {
      snap = null;
    }
    if (seq !== this.boardSeq || this.screen !== 'leaderboard') return;
    this.boardUI.setLoading(false);
    this.boardSnapshot = snap;
    if (snap) this.boardUI.render(snap);
  }

  /** One submit per run. Never throws; a failed remote write falls back to the local board. */
  private async submitRun(score: number, level: number): Promise<void> {
    if (this.runSubmitted) return;
    this.runSubmitted = true;
    const name = this.username;
    if (!name) return;
    const seq = this.boardSeq;
    let outcome: SubmitOutcome;
    try {
      outcome = await this.board.submit({ username: name, score, level, createdAt: Date.now() });
    } catch {
      outcome = { ok: false };
    }
    this.lastSubmitOutcome = { ...outcome };
    // Rank line: all-time placement of this run's score (shown even if the write was rate limited).
    let text = '';
    try {
      const info = await this.board.rankForScore(score);
      if (info) text = rankLine(info.rank, info.next);
    } catch {
      text = '';
    }
    if (!text) return;
    this.overRankText = text;
    if (this.screen === 'gameover' && seq === this.boardSeq) this.ui.setOverRank(text);
  }

  // ------------------------------------------------------------------------
  // Debug hooks (?debug only)
  // ------------------------------------------------------------------------

  /** Debug only (?debug): force the current run score, used by automated checks. */
  debugSetScore(value: number): void {
    if (!Number.isFinite(value)) return;
    this.engine.score = Math.max(0, value);
  }

  /** Debug only (?debug): jump the run clock to check the difficulty curve. */
  debugSetTime(value: number): void {
    if (!Number.isFinite(value)) return;
    this.engine.time = Math.max(0, value);
  }

  /** Debug only (?debug): add base points through the score multiplier. */
  debugAddPoints(base: number): void {
    if (!Number.isFinite(base)) return;
    this.engine.debugGain(base);
  }

  /** Debug only (?debug): toggle a test shield. */
  debugGod(): void {
    this.engine.debugGod();
  }

  /** Debug only (?debug): drop a star at an offset from the orb. */
  debugStar(dx: number, dy: number): void {
    this.engine.debugStar(dx, dy);
  }

  /** Debug only: clear transient particles and FX logs. */
  debugClearFx(): void {
    this.engine.debugClearFx();
  }

  /** Debug only: set the combo presentation count. */
  debugSetCombo(value: number): void {
    this.engine.debugSetCombo(value);
    this.ui.setCombo(this.engine.combo);
  }

  /** Debug only: play one sound cue through the normal limiter and rate gate. */
  debugPlaySound(name: string): void {
    this.audio.play(name as Parameters<AudioEngine['play']>[0]);
  }

  /** Debug only: reset the audio rate window and counters. */
  debugResetAudio(): void {
    this.audio.debugResetStats();
  }

  /** Debug only: cancel all running celebration timers and FX. */
  debugCancelSequences(): void {
    this.ui.cancelSequences();
    this.audio.stopAll();
  }

  /** Debug only (?debug): drop a block right on the orb. */
  debugBlockOnOrb(): void {
    this.engine.debugBlockOnOrb();
  }

  /** Debug only (?debug): send a block past the orb for a near miss. */
  debugNearMiss(): void {
    this.engine.debugNearMiss();
  }

  /** Debug only (?debug): drop a power token onto the orb. */
  debugSpawnPower(kind: PowerKind): void {
    const p = this.engine.player;
    this.engine.powerTokens.push({ id: 9999, kind, x: p.x, y: p.y - 30, vy: 0, radius: 24, phase: 0 });
  }

  /** Debug only (?debug): set or clear the stored username. */
  debugSetUsername(name: string | null): void {
    if (name === null) {
      this.username = '';
      writeString(STORAGE_KEYS.username, '');
      this.boardUI.setUsername('');
      return;
    }
    const clean = normalizeUsername(name);
    if (clean) this.setUsername(clean);
  }

  /** Debug only (?debug): clear the local board, the rate limit and the leaderboard state. */
  debugResetBoard(): void {
    this.board.clearLocal();
    this.board.resetRateLimit();
    this.boardSnapshot = null;
    this.lastSubmitOutcome = null;
    this.overRankText = '';
    this.runSubmitted = false;
    this.lastRun = null;
    this.ui.setOverRank('');
  }

  /** Debug only (?debug): point the board at a remote base URL and key ('' turns it off). */
  debugSetRemote(url: string, anonKey: string): void {
    this.board.setRemote(url, anonKey);
  }

  /** Debug only (?debug): freeze the score and end the run now (tests the death-time commit). */
  debugKill(score: number): void {
    if (this.screen !== 'playing') return;
    this.engine.debugKill(score);
  }

  /** Debug only (?debug): write a (possibly stale) save snapshot through read-merge-write. */
  debugMergeSave(patch: Partial<SaveState>): SaveState {
    const next = this.save.mergeWrite(patch);
    this.applySave(this.save.current);
    return next;
  }

  /** Debug only (?debug): refresh from storage the way a storage event does. */
  debugSyncSave(): SaveState {
    this.onStorageChange();
    return this.save.current;
  }

  /** Debug only (?debug): override the date used for the daily bonus (null = real date). */
  debugSetToday(key: string | null): void {
    this.todayOverride = key && /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : null;
  }

  // ------------------------------------------------------------------------
  // Campaign debug hooks (?debug only)
  // ------------------------------------------------------------------------

  /** Debug only: start any campaign level directly, bypassing the level gate. */
  debugStartLevel(level: number): void {
    this.startCampaignLevel(Math.max(1, Math.min(MAX_LEVEL, Math.round(level))));
  }

  /** Debug only: force the active campaign level to end now with a score and show the clear card. */
  debugWin(score?: number): void {
    if (this.screen !== 'playing' || !this.activeLevel) return;
    if (typeof score === 'number' && Number.isFinite(score)) this.engine.score = Math.max(0, score);
    this.engine.mode = 'won';
    this.finishCampaignClear();
  }

  /** Debug only: force one mechanic to spawn now. */
  debugForceMech(code: string): boolean {
    return this.engine.debugForceMech(code);
  }

  /** Debug only: merge a campaign patch through read-merge-write. */
  debugMergeCampaign(patch: Partial<CampaignState>): CampaignState {
    const next = this.campaignStore.mergeWrite(patch);
    this.applyCampaignRewards();
    this.refreshCampaignUI();
    return next;
  }

  /** Debug only: refresh the campaign from storage the way a storage event does. */
  debugSyncCampaign(): CampaignState {
    this.campaignStore.syncFromStorage();
    this.applyCampaignRewards();
    this.refreshCampaignUI();
    return this.campaignStore.current;
  }

  /** Debug only: wipe the campaign save (levels, stars, rewards, daily). */
  debugResetCampaign(): CampaignState {
    const next = this.campaignStore.reset();
    this.refreshCampaignUI();
    return next;
  }

  /** Debug only: plain data for one level from the typed table. */
  debugLevelInfo(level: number): DebugState['levelDef'] {
    return this.campaignLevelInfo(getLevel(level));
  }

  /** Debug only: full typed level table + scoring constants. */
  debugCatalog(): { levels: Array<NonNullable<DebugState['levelDef']>>; scoring: typeof CAMPAIGN_SCORING } {
    return {
      levels: LEVELS_TABLE.map((d) => this.campaignLevelInfo(d)).filter(
        (d): d is NonNullable<DebugState['levelDef']> => d !== null,
      ),
      scoring: CAMPAIGN_SCORING,
    };
  }

  /** Debug only: star rating for a level and score. */
  debugStars(level: number, score: number): number {
    return starsForScore(level, score);
  }

  private campaignLevelInfo(def: LevelDef): DebugState['levelDef'] {
    return {
      id: def.id,
      name: def.name,
      target: def.target,
      speed: def.speed,
      interval: def.interval,
      multiplier: def.multiplier,
      difficulty: def.difficulty,
      silver: def.silver,
      gold: def.gold,
      mgGap: def.mgGap,
      wallGap: def.wallGap,
      allowed: [...def.allowed],
      mechanics: [...def.mechanics],
      patterns: [...def.patterns],
      gauntlet: def.gauntlet
        ? {
            window: def.gauntlet.window,
            calm: def.gauntlet.calm,
            speed: def.gauntlet.speed,
            start: def.gauntlet.start(def.target),
            entries: def.gauntlet.entries.length,
            lastSpawn: def.gauntlet.lastSpawn,
            clearBy: def.gauntlet.clearBy,
          }
        : null,
    };
  }

  private debugMechSnapshot(): unknown {
    const m = this.engine.mechs;
    const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as unknown;
    return {
      walls: json(m.walls),
      bouncers: json(m.bouncers),
      lasers: json(m.lasers),
      splitters: json(m.splitters),
      homings: json(m.homings),
      wells: json(m.wells),
      fans: json(m.fans),
      zones: json(m.zones),
      blackout: json(m.blackout),
      blackoutIntensity: m.blackoutIntensity(),
    };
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
      coins: this.coins,
      ownedSkins: Array.from(this.owned),
      selectedSkin: this.selectedSkinId,
      previewSkin: this.renderer.currentSkinId(),
      theme: this.themeId,
      feverTime: e.feverTime,
      nextMilestone: e.nextMilestone,
      smashes: e.smashes,
      nearMisses: e.nearMisses,
      milestones: e.milestones,
      fevers: e.fevers,
      lastSparks: this.lastSparks,
      lastBreakdown: this.lastBreakdown,
      graceTime: e.graceTime,
      mercyTime: e.mercyTime,
      recentNearMisses: e.recentNearMissCount,
      dailyKey: this.save.current.daily[this.save.current.daily.length - 1] ?? '',
      particles: e.particles.items.length,
      shake: e.shake,
      flash: e.flash,
      levelName: levelInfo(e.level).name,
      multiplier: e.campaign ? e.campaign.multiplier : infiniteMultiplierFor(e.time),
      speed: speedFor(e.time),
      interval: intervalFor(e.time),
      powers: { ...e.powers },
      protectLock: e.protectLock,
      powerTokens: e.powerTokens.map((t) => ({ id: t.id, kind: t.kind, x: t.x, y: t.y })),
      combo: e.combo,
      hazardCount: e.obstacles.length,
      maxHazards: DIFFICULTY.maxHazards,
      username: this.username,
      boardOpen: this.screen === 'leaderboard',
      boardFilter: this.boardFilter,
      boardSource: this.boardSnapshot ? this.boardSnapshot.source : 'none',
      boardRows: this.boardSnapshot
        ? this.boardSnapshot.rows.map((r, i) => ({ rank: i + 1, username: r.username, score: r.score, level: r.level }))
        : [],
      boardPool: this.boardSnapshot ? this.boardSnapshot.poolSize : 0,
      boardMe:
        this.boardSnapshot && this.boardSnapshot.me
          ? {
              rank: this.boardSnapshot.me.rank,
              score: this.boardSnapshot.me.score,
              next: this.boardSnapshot.me.next,
            }
          : null,
      boardHasRemote: this.board.hasRemote,
      boardRateRemainingMs: Math.round(this.board.rateRemainingMs()),
      boardLastSubmit: this.lastSubmitOutcome
        ? {
            ok: this.lastSubmitOutcome.ok,
            reason: this.lastSubmitOutcome.reason,
            source: this.lastSubmitOutcome.source,
            score: this.lastSubmitOutcome.entry?.score,
          }
        : null,
      overRank: this.overRankText,
      save: this.save.current,
      saveStored: this.save.readStored(),
      runCommitted: this.runCommitted,
      runResult: this.runResult,
      today: this.todayKey(),
      shopReturn: this.shopReturn,
      campaign: this.campaignStore.current,
      campaignStored: this.campaignStore.readStored(),
      campaignSummary: summarizeCampaign(this.campaignStore.current),
      nextLevel: nextLevelFor(clearedLevelSet(this.campaignStore.current)),
      activeLevel: this.activeLevel ? this.activeLevel.id : 0,
      fixedField: this.fieldFixed,
      fieldRect: this.renderer.fieldRect,
      fieldScale: this.renderer.scaleFactor,
      levelDef: this.activeLevel ? this.campaignLevelInfo(this.activeLevel) : null,
      gauntlet: this.engine.gauntletInfo,
      mechs: this.debugMechSnapshot(),
      banner: this.engine.banner,
      blackout: {
        state: this.engine.mechs.blackout.state,
        intensity: this.engine.mechs.blackoutIntensity(),
      },
      lastOutcome: this.lastOutcome,
      onLevelClearHook: typeof this.onLevelClear === 'function',
      reducedMotion: this.reducedMotion,
      systemReducedMotion: this.systemReducedMotion,
      shakeScale: this.renderer.shakeScale,
      moveSpeed: PLAYER.padSpeed * (this.save.current.ballSpeed / 100),
      audioVolume: this.audio.getVolume(),
      runStars: this.runStars,
      ghostPasses: e.ghostPasses,
      shieldUsedThisRun: this.shieldUsedThisRun,
      settingsReturn: this.settingsReturn,
      juice: this.engine.juiceState,
      juiceUi: this.ui.juiceState(),
      audio: this.audio.debugStats(),
    };
  }
}

