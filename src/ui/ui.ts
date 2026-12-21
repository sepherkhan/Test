/** DOM user interface: screens, HUD, animated numbers, countdown, glows and confetti. */

import { FEEL, JUICE, POWER, SHIELD, STORAGE_KEYS, comboTier } from '../game/config';
import { clamp } from '../game/math';
import { readString, writeString } from '../game/storage';
import type { AchievementDef } from '../game/achievements';
import type { BadgeDef } from '../game/badges';
import type { CampaignState, CampaignSummary, ClearOutcome } from '../game/campaignSave';
import { CAMPAIGN_SCORING, getLevel, MAX_LEVEL, type LevelDef } from '../game/levels';
import { runEndModel } from '../game/runEnd';
import { renderRunBreakdown } from './runBreakdown';
import {
  bossPracticeEntry,
  formatPracticeSeconds,
  medalCount,
  medalThresholds,
  type PracticeMedal,
} from '../game/bossPractice';
import { bossChainPool, type ChainBoss } from '../game/bossChain';
import {
  buildPracticeReviewSr,
  formatReviewClock,
  hasPracticeReview,
  levelAtTime,
  type PracticeReviewRun,
} from '../game/practiceReview';
import type { GameScreen, PowerKind, PowerSlot, RunResult } from '../game/types';
import type { RetentionLine } from '../game/retention';
import { formatString, openCratesLabel, t } from '../game/strings';
import type { DailyChallengeResultView } from '../game/dailyChallenge';
import { setUpdateHold, setUpdatePromptScreen } from '../pwa/updatePrompt';
import { TAB_SAVE_NOTICE_COPY, TAB_SAVE_NOTICE_HELP_ID } from '../pwa/tabSaveNotice';
import { setRetentionLine } from './retention';
import { controlLine, getLang, type ControlMode } from '../game/firstRun';
import { isBossLevelDef, lvString } from '../game/levelSelect';
import { LevelSelectUI } from './levelSelect';
import { a11yText, announceA11yStatus, consolidateLiveRegions, focusElement, getLastOpener, hideVisualCue, installA11yRuntime, refreshA11yDialogs, restoreScopedLiveRegions, showVisualCue } from './a11y';
import { cardHasNewBestMarker, clearEndSummary, presentEndSummary } from './endSummary';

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
  aegis: 'AEGIS · adds a second shield charge',
  bomb: 'BOMB · clears every hazard on screen',
};

export interface UIHandlers {
  onLaunchStart: () => void;
  onInstallAdd: () => void;
  onInstallLater: () => void;
  onInstallNoteDismiss: () => void;
  onTabSaveNoticeLink: () => void;
  onStart: () => void;
  onHomePlay: () => void;
  /** PASS G item 1: open the last mode or level setup, never start a run. */
  onHomeContinue: () => void;
  onInfiniteStart: () => void;
  onInfiniteBack: () => void;
  onLangToggle: () => void;
  onPause: () => void;
  onResume: () => void;
  onRestart: () => void;
  /** Pause-menu Restart after the confirm sheet is accepted. */
  onRestartPause?: () => void;
  onMenu: () => void;
  /** Pause panel QUIT: one tap returns to the level screen. */
  onQuit?: () => void;
  onSoundToggle: () => void;
  onShop: () => void;
  onBoard: (from: 'menu' | 'gameover') => void;
  /** Save the name typed on the game-over card. Returns an error message, or '' on success. */
  onNameSave: (raw: string) => string;
  onNameSkip: () => void;
  // Campaign.
  onCampaign: () => void;
  onDuel: () => void;
  onQuick: () => void;
  onLevels: () => void;
  onSettings: () => void;
  onAchievements: () => void;
  onBadges: () => void;
  onDaily: () => void;
  onSeason: (from: 'menu' | 'daily') => void;
  onLevelPick: (level: number) => void;
  onHalfwayPick: (level: number) => void;
  onPracticePick: (level: number) => void;
  onPracticeRetry: () => void;
  onPracticeBack: () => void;
  /** PASS L item 6: open the static practice review from a result card or entry. */
  onPracticeReview: (from: 'practice-result' | 'chain-result' | 'intro' | 'levels') => void;
  onPracticeReviewBack: () => void;
  onPracticeReviewClear: () => void;
  onChainStart: () => void;
  onChainRetry: () => void;
  onChainBack: () => void;
  onIntroPlay: () => void;
  onIntroBack: () => void;
  onClearNext: () => void;
  onClearReplay: () => void;
  onClearLevels: () => void;
  onFailRetry: () => void;
  onFailLevels: () => void;
  onRevive: (where: 'over' | 'fail') => void;
  onReviveCancel: (where: 'over' | 'fail') => void;
  /** Daily Challenge Run result card: next try or back to the Daily Hub. */
  onDailyResultPlay?: () => void;
  onDailyResultBack?: () => void;
}

const CONFETTI_COLORS = ['#22d3ee', '#3b82f6', '#8b5cf6', '#f472b6', '#ffc53d', '#fff3c4', '#ff2d55'];
const FX_COLORS = ['#FFD34D', '#35F2FF', '#FF3EA5', '#B388FF', '#FF9F43', '#FFF3C4'];
const POWER_ICONS: Record<PowerKind, string> = {
  slow: '<circle cx="12" cy="13" r="7.5"/><path d="M12 9.2V13l2.6 1.7M9.5 2.5h5M12 2.5V5"/>',
  ghost: '<path d="M5 19v-8a7 7 0 0 1 14 0v8l-2.3-2-2.3 2-2.4-2-2.4 2-2.3-2Z"/><circle cx="9.3" cy="11" r="1"/><circle cx="14.7" cy="11" r="1"/>',
  magnet: '<path d="M5 4v8a7 7 0 0 0 14 0V4h-4v8a3 3 0 0 1-6 0V4Z"/>',
  double: '<path d="m6 18 5-9 2 3 3-5 2 11Z"/>',
  aegis:
    '<path d="M12 2.8 19 5.5V11c0 4.2-2.8 7.5-7 9.4C7.8 18.5 5 15.2 5 11V5.5L12 2.8Z"/><path d="M12 8v6M9 11h6"/>',
  bomb: '<circle cx="12" cy="14" r="6.5"/><path d="M15.5 6.5 19 3m-2 0h3v3"/>',
};

export interface ChainResultView {
  defeated: number;
  total: number;
  cleared: boolean;
  failedAt: string;
  failedLevel?: number;
}

export interface SeqInfo {
  kind: 'clear' | 'gameover';
  durationMs: number;
  dimMs: number;
  ringR0: number;
  ringR1: number;
  staticRing: boolean;
  calm?: boolean;
  startedAt: number;
  stars?: number;
  confetti?: number;
  pings?: number;
  chord?: boolean;
  isRecord?: boolean;
  shards?: number;
  freezeMs?: number;
  shake?: number;
  scoreRoll?: boolean;
  panelFade?: boolean;
  active?: boolean;
  cleaned?: boolean;
  cancelled?: boolean;
}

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
  private readonly screenLaunch: HTMLElement;
  private readonly screenMenu: HTMLElement;
  private readonly installBanner: HTMLElement;
  private readonly installBannerLine: HTMLElement;
  private readonly installSaveNote: HTMLElement;
  private readonly tabSaveNotice: HTMLElement;
  private readonly screenPause: HTMLElement;
  private readonly screenOver: HTMLElement;
  private readonly screenShop: HTMLElement;
  private readonly screenLoot: HTMLElement;
  private readonly screenCollection: HTMLElement;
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
  private readonly shieldCharge: HTMLElement;
  private readonly shieldTime: HTMLElement;
  private readonly shieldBar: HTMLElement;
  private readonly feverPill: HTMLElement;
  private readonly feverTime: HTMLElement;
  private readonly feverBar: HTMLElement;
  private readonly levelLine: HTMLElement;
  private readonly speedBar: HTMLElement;
  private readonly comboChip: HTMLElement;
  private readonly powerHint: HTMLElement;
  private readonly powerPop: HTMLElement;
  private readonly hudNewBest: HTMLElement;
  private readonly fxLayer: HTMLElement;
  private readonly clearCard: HTMLElement;
  private readonly finalLevel: HTMLElement;
  private readonly overRank: HTMLElement;
  private readonly overRival: HTMLElement;
  private readonly overNameForm: HTMLFormElement;
  private readonly overNameInput: HTMLInputElement;
  private readonly overNameError: HTMLElement;
  private readonly powerPills: Record<PowerSlot, { pill: HTMLElement; bar: HTMLElement }>;

  private readonly menuBest: HTMLElement;
  private readonly menuCoins: HTMLElement;
  private readonly dailyCoins: HTMLElement;
  private readonly shopCoins: HTMLElement;
  private readonly finalScore: HTMLElement;
  private readonly finalBest: HTMLElement;
  private readonly finalTime: HTMLElement;
  private readonly finalSparks: HTMLElement;
  private readonly finalSparksDetail: HTMLElement;
  private readonly finalBalance: HTMLElement;
  private readonly recordOver: HTMLElement;
  private readonly dragHint: HTMLElement;
  private readonly btnSound: HTMLButtonElement;
  private readonly btnSoundHud: HTMLButtonElement;
  private readonly btnSoundPause: HTMLButtonElement;
  private readonly btnRestartPause: HTMLButtonElement;
  private readonly pauseConfirm: HTMLElement;
  private pauseConfirmOpen = false;
  private readonly pauseScore: HTMLElement;
  private readonly pauseTime: HTMLElement;
  private readonly pauseBest: HTMLElement;
  private sparksGainTimer = 0;

  // Campaign elements.
  private readonly screenLevels: HTMLElement;
  private readonly screenInfinite: HTMLElement;
  private readonly screenIntro: HTMLElement;
  private readonly screenClear: HTMLElement;
  private readonly btnHomePlay: HTMLButtonElement;
  private readonly btnHomeContinue: HTMLButtonElement;
  private readonly homeContinueTitle: HTMLElement;
  private readonly homeContinueSub: HTMLElement;
  private readonly btnLang: HTMLButtonElement;
  private readonly homeControlLine: HTMLElement;
  private readonly pauseControlLine: HTMLElement;
  private readonly overNamePublic: HTMLElement;
  private readonly clearFirstTag: HTMLElement;
  private readonly clearCloseBtn: HTMLElement;
  private readonly btnClearReplay: HTMLButtonElement;
  private readonly btnClearShare: HTMLButtonElement;
  private readonly btnClearLevels: HTMLButtonElement;
  private controlMode: ControlMode = 'touch';
  private readonly screenFail: HTMLElement;
  private readonly screenSettings: HTMLElement;
  private readonly screenAchievements: HTMLElement;
  private readonly screenBadges: HTMLElement;
  private readonly menuBadgesCount: HTMLElement;
  private readonly screenDaily: HTMLElement;
  private readonly screenDailyResult: HTMLElement;
  private readonly dailyResultScore: HTMLElement;
  private readonly dailyResultBest: HTMLElement;
  private readonly dailyResultTries: HTMLElement;
  private readonly btnDailyResultPlay: HTMLButtonElement;
  private dailyResultRaf = 0;
  private readonly screenSeason: HTMLElement;
  private readonly screenDuel: HTMLElement;
  private readonly screenQuick: HTMLElement;
  private readonly achToasts: HTMLElement;
  private readonly achToastTimers = new Set<number>();
  private readonly achToastQueue: Array<{ id: string; name: string; shards: number; summary?: boolean }> = [];
  private currentState: GameScreen = 'menu';
  private readonly levelGrid: HTMLElement;
  private readonly levelsSummary: HTMLElement;
  private readonly levelsToast: HTMLElement;
  private readonly chainEntry: HTMLElement;
  private readonly chainEntryTitle: HTMLElement;
  private readonly chainEntryCount: HTMLElement;
  private readonly chainEntryIntro: HTMLElement;
  private readonly btnChainStart: HTMLButtonElement;
  private readonly screenChainCountdown: HTMLElement;
  private readonly screenChainResult: HTMLElement;
  private readonly chainCountdownProgress: HTMLElement;
  private readonly chainCountdownNext: HTMLElement;
  private readonly chainCountdownName: HTMLElement;
  private readonly chainCountdownNote: HTMLElement;
  private readonly chainResultEyebrow: HTMLElement;
  private readonly chainResultTitle: HTMLElement;
  private readonly chainResultStatus: HTMLElement;
  private readonly chainResultNote: HTMLElement;
  private readonly btnChainRetry: HTMLButtonElement;
  private readonly btnChainBack: HTMLButtonElement;
  private readonly levelSelect: LevelSelectUI;
  private readonly saveWarning: HTMLElement;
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
  private readonly introBoss: HTMLElement;
  private readonly introBossLabel: HTMLElement;
  private readonly introBossSub: HTMLElement;
  private readonly introBossTip: HTMLElement;
  private readonly introGauntlet: HTMLElement;
  private readonly introStars: HTMLElement;
  private readonly introPracticeLine: HTMLElement;
  private readonly introMedals: HTMLElement;
  private readonly introMedalSlots: HTMLElement[];
  private readonly introPracticeTargets: HTMLElement;
  private readonly introBest: HTMLElement;
  private readonly btnIntroPlay: HTMLButtonElement;
  private readonly screenPracticeResult: HTMLElement;
  private readonly practiceResultTitle: HTMLElement;
  private readonly practiceResultTime: HTMLElement;
  private readonly practiceResultBest: HTMLElement;
  private readonly practiceResultMedalsLabel: HTMLElement;
  private readonly practiceResultMedalSlots: HTMLElement[];
  private readonly practiceResultMedalLine: HTMLElement;
  private readonly practiceResultTimeout: HTMLElement;
  private readonly practiceResultNoSparks: HTMLElement;
  private readonly practiceResultNoStars: HTMLElement;
  private readonly practiceHint: HTMLElement;
  private readonly btnPracticeRetry: HTMLButtonElement;
  private readonly btnPracticeBack: HTMLButtonElement;
  private readonly screenPracticeReview: HTMLElement;
  private readonly practiceReviewTitle: HTMLElement;
  private readonly practiceReviewBody: HTMLElement;
  private readonly practiceReviewCanvas: HTMLCanvasElement;
  private readonly practiceReviewLegendPath: HTMLElement;
  private readonly practiceReviewLegendHit: HTMLElement;
  private readonly practiceReviewTime: HTMLElement;
  private readonly practiceReviewHits: HTMLElement;
  private readonly practiceReviewBest: HTMLElement;
  private readonly practiceReviewCut: HTMLElement;
  private readonly practiceReviewHitList: HTMLElement;
  private readonly practiceReviewSr: HTMLElement;
  private readonly practiceReviewEmpty: HTMLElement;
  private readonly practiceReviewActions: HTMLElement;
  private readonly practiceReviewConfirm: HTMLElement;
  private readonly practiceReviewConfirmText: HTMLElement;
  private readonly btnPracticeReviewClear: HTMLButtonElement;
  private readonly btnPracticeReviewBack: HTMLButtonElement;
  private readonly btnPracticeReviewClearConfirm: HTMLButtonElement;
  private readonly btnPracticeReviewClearCancel: HTMLButtonElement;
  private readonly btnPracticeReview: HTMLButtonElement;
  private readonly btnChainReview: HTMLButtonElement;
  private readonly levelsPracticeReview: HTMLElement;
  private readonly btnLevelsPracticeReview: HTMLButtonElement;
  private readonly practiceReviewRow: HTMLElement;
  private readonly btnPracticeReviewIntro: HTMLButtonElement;
  private practiceReviewAvailable = false;
  private practiceIntroActive = false;
  private practiceClearArmed = false;
  private readonly practiceChip: HTMLElement;
  private readonly practiceBadge: HTMLElement;
  private practiceHalfwayActive = false;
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
  private readonly bossHud: HTMLElement;
  private readonly bossName: HTMLElement;
  private readonly bossPhase: HTMLElement;
  private readonly bossBar: HTMLElement;
  private readonly bossCore: HTMLElement;
  private readonly bossFinLeft: HTMLElement;
  private readonly bossFinRight: HTMLElement;
  private readonly bossPips: HTMLElement[];
  private bossPipCount = -1;
  private bossPhaseIndex = 0;
  private bossPhaseShown = 0;
  private bossPipTimer = 0;
  private bossCoreTimer = 0;
  private bossFlashTimes: number[] = [];
  private bannerTimer = 0;
  private levelsToastTimer = 0;
  private campaignHudKey = '';
  private practiceActive = false;

  private hudScoreText = '';
  private lastScreenOpener: HTMLElement | null = null;
  private badgesText = '';
  private hudBestText = '';
  private hudTimeText = '';
  private shieldText = '';
  private shieldOn = false;
  private shieldChargeOn = false;
  private shieldChargeText = '';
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
  private powerPopTimer = 0;
  private comboValue = 0;
  private comboTierValue = 0;
  private newBestOn = false;
  private seqTimer = 0;
  private seqToken = 0;
  private seqKind: 'clear' | 'gameover' | null = null;
  private seqInfo: SeqInfo | null = null;
  private lastSeq: SeqInfo | null = null;
  private reducedMotion: boolean;
  private calm = false;
  private softer = false;

  constructor(handlers: UIHandlers) {
    this.handlers = handlers;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.app = byId('app');
    this.app.dataset.reduceMotion = String(this.reducedMotion);
    let calmFromStorage = false;
    try {
      calmFromStorage = window.localStorage.getItem('nd.calmPlay') === 'true';
    } catch {
      calmFromStorage = false;
    }
    this.app.dataset.calm = String(calmFromStorage);
    this.screenLaunch = byId('screen-launch');
    this.screenMenu = byId('screen-menu');
    this.installBanner = byId('install-banner');
    this.installBannerLine = byId('install-banner-line');
    this.installSaveNote = byId('install-save-note');
    this.tabSaveNotice = byId('tab-save-notice');
    this.fillTabSaveNoticeCopy();
    this.screenPause = byId('screen-pause');
    this.screenOver = byId('screen-over');
    this.screenShop = byId('screen-shop');
    this.screenLoot = byId('screen-loot');
    this.screenCollection = byId('screen-collection');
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
    this.shieldCharge = byId('shield-charge');
    this.shieldTime = byId('shield-time');
    this.shieldBar = byId('shield-bar');
    this.feverPill = byId('fever-pill');
    this.feverTime = byId('fever-time');
    this.feverBar = byId('fever-bar');
    this.levelLine = byId('level-line');
    this.speedBar = byId('speed-bar');
    this.comboChip = byId('combo-chip');
    this.powerHint = byId('power-hint');
    this.powerPop = byId('power-pop');
    this.hudNewBest = byId('hud-newbest');
    this.fxLayer = byId('fx-layer');
    this.finalLevel = byId('final-level');
    this.overRank = byId('over-rank');
    this.overRival = byId('over-rival');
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
    this.dailyCoins = byId('daily-coins');
    this.saveWarning = byId('save-warning');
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
    this.btnRestartPause = byId<HTMLButtonElement>('btn-restart-pause');
    this.pauseConfirm = byId('pause-confirm');

    this.screenLevels = byId('screen-levels');
    this.screenInfinite = byId('screen-infinite');
    this.screenIntro = byId('screen-intro');
    this.screenClear = byId('screen-clear');
    this.clearCard = this.screenClear.querySelector('.card') as HTMLElement;
    this.btnHomePlay = byId<HTMLButtonElement>('btn-home-play');
    this.btnHomeContinue = byId<HTMLButtonElement>('btn-home-continue');
    this.homeContinueTitle = byId('home-continue-title');
    this.homeContinueSub = byId('home-continue-sub');
    this.btnLang = byId<HTMLButtonElement>('btn-lang');
    this.homeControlLine = byId('home-control-line');
    this.pauseControlLine = byId('pause-control-line');
    this.overNamePublic = byId('over-name-public');
    this.clearFirstTag = byId('clear-first-tag');
    this.clearCloseBtn = byId('btn-clear-close');
    this.btnClearReplay = byId<HTMLButtonElement>('btn-clear-replay');
    this.btnClearShare = byId<HTMLButtonElement>('btn-clear-share');
    this.btnClearLevels = byId<HTMLButtonElement>('btn-clear-levels');
    this.screenFail = byId('screen-fail');
    this.screenSettings = byId('screen-settings');
    this.screenAchievements = byId('screen-achievements');
    this.screenBadges = byId('screen-badges');
    this.menuBadgesCount = byId('menu-badges-count');
    this.screenDaily = byId('screen-daily');
    this.screenDailyResult = byId('screen-daily-result');
    this.dailyResultScore = byId('daily-result-score');
    this.dailyResultBest = byId('daily-result-best');
    this.dailyResultTries = byId('daily-result-tries');
    this.btnDailyResultPlay = byId<HTMLButtonElement>('btn-daily-result-play');
    this.screenSeason = byId('screen-season');
    this.screenDuel = byId('screen-duel');
    this.screenQuick = byId('screen-quick');
    this.achToasts = byId('achievement-toasts');
    this.levelGrid = byId('level-grid');
    this.levelsSummary = byId('levels-summary');
    this.levelsToast = byId('levels-toast');
    this.chainEntry = byId('boss-chain-entry');
    this.chainEntryTitle = byId('chain-entry-title');
    this.chainEntryCount = byId('chain-entry-count');
    this.chainEntryIntro = byId('chain-entry-intro');
    this.btnChainStart = byId<HTMLButtonElement>('btn-chain-start');
    this.screenChainCountdown = byId('screen-chain-countdown');
    this.screenChainResult = byId('screen-chain-result');
    this.chainCountdownProgress = byId('chain-countdown-progress');
    this.chainCountdownNext = byId('chain-countdown-next');
    this.chainCountdownName = byId('chain-countdown-name');
    this.chainCountdownNote = byId('chain-countdown-note');
    this.chainResultEyebrow = byId('chain-result-eyebrow');
    this.chainResultTitle = byId('chain-result-title');
    this.chainResultStatus = byId('chain-result-status');
    this.chainResultNote = byId('chain-result-note');
    this.btnChainRetry = byId<HTMLButtonElement>('btn-chain-retry');
    this.btnChainBack = byId<HTMLButtonElement>('btn-chain-back');
    this.levelSelect = new LevelSelectUI(
      {
        scroll: byId('levels-scroll'),
        grid: this.levelGrid,
        allClear: byId('levels-allclear'),
        summary: this.levelsSummary,
        mastery: {
          card: byId<HTMLButtonElement>('level-mastery-card'),
          cardTitle: byId('level-mastery-card-title'),
          clearedLine: byId('level-mastery-cleared'),
          starsLine: byId('level-mastery-stars'),
          masteredLine: byId('level-mastery-mastered'),
          sheet: byId('level-mastery-sheet'),
          title: byId('level-mastery-title'),
          close: byId<HTMLButtonElement>('btn-level-mastery-close'),
          empty: byId('level-mastery-empty'),
          all: byId('level-mastery-all'),
          list: byId('level-mastery-list'),
        },
      },
      {
        onPick: (level) => this.handlers.onLevelPick(level),
        onHalfway: (level) => this.handlers.onHalfwayPick(level),
        onPractice: (level) => this.handlers.onPracticePick(level),
      },
      { isReducedMotion: () => this.reducedMotion },
    );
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
    this.introBoss = byId('intro-boss');
    this.introBossLabel = byId('intro-boss-label');
    this.introBossSub = byId('intro-boss-sub');
    this.introBossTip = byId('intro-boss-tip');
    this.introGauntlet = byId('intro-gauntlet');
    this.introStars = byId('intro-stars');
    this.introPracticeLine = byId('intro-practice-line');
    this.introMedals = byId('intro-medals');
    this.introMedalSlots = Array.from(this.introMedals.querySelectorAll<HTMLElement>('.medal-slot'));
    this.introPracticeTargets = byId('intro-practice-targets');
    this.introBest = byId('intro-best');
    this.btnIntroPlay = byId<HTMLButtonElement>('btn-intro-play');
    this.screenPracticeResult = byId('screen-practice-result');
    this.practiceResultTitle = byId('practice-result-title');
    this.practiceResultTime = byId('practice-result-time');
    this.practiceResultBest = byId('practice-result-best');
    this.practiceResultMedalsLabel = byId('practice-result-medals-label');
    this.practiceResultMedalSlots = Array.from(
      byId('practice-result-medals').querySelectorAll<HTMLElement>('.medal-slot'),
    );
    this.practiceResultMedalLine = byId('practice-result-medal-line');
    this.practiceResultTimeout = byId('practice-result-timeout');
    this.practiceResultNoSparks = byId('practice-result-no-sparks');
    this.practiceResultNoStars = byId('practice-result-no-stars');
    this.practiceHint = byId('screen-practice-result').querySelector<HTMLElement>('.practice-hint') as HTMLElement;
    this.btnPracticeRetry = byId<HTMLButtonElement>('btn-practice-retry');
    this.btnPracticeBack = byId<HTMLButtonElement>('btn-practice-back');
    this.screenPracticeReview = byId('screen-practice-review');
    this.practiceReviewTitle = byId('practice-review-title');
    this.practiceReviewBody = byId('practice-review-body');
    this.practiceReviewCanvas = byId<HTMLCanvasElement>('practice-review-canvas');
    this.practiceReviewLegendPath = byId('practice-review-legend-path');
    this.practiceReviewLegendHit = byId('practice-review-legend-hit');
    this.practiceReviewTime = byId('practice-review-time');
    this.practiceReviewHits = byId('practice-review-hits');
    this.practiceReviewBest = byId('practice-review-best');
    this.practiceReviewCut = byId('practice-review-cut');
    this.practiceReviewHitList = byId('practice-review-hit-list');
    this.practiceReviewSr = byId('practice-review-sr');
    this.practiceReviewEmpty = byId('practice-review-empty');
    this.practiceReviewActions = byId('practice-review-actions');
    this.practiceReviewConfirm = byId('practice-review-confirm');
    this.practiceReviewConfirmText = byId('practice-review-confirm-text');
    this.btnPracticeReviewClear = byId<HTMLButtonElement>('btn-practice-review-clear');
    this.btnPracticeReviewBack = byId<HTMLButtonElement>('btn-practice-review-back');
    this.btnPracticeReviewClearConfirm = byId<HTMLButtonElement>('btn-practice-review-clear-confirm');
    this.btnPracticeReviewClearCancel = byId<HTMLButtonElement>('btn-practice-review-clear-cancel');
    this.btnPracticeReview = byId<HTMLButtonElement>('btn-practice-review');
    this.btnChainReview = byId<HTMLButtonElement>('btn-chain-review');
    this.levelsPracticeReview = byId('levels-practice-review');
    this.btnLevelsPracticeReview = byId<HTMLButtonElement>('btn-levels-practice-review');
    this.practiceReviewRow = byId('practice-review-row');
    this.btnPracticeReviewIntro = byId<HTMLButtonElement>('btn-practice-review-intro');
    this.practiceReviewAvailable = hasPracticeReview();
    this.updatePracticeReviewButtons();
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
    this.practiceChip = byId('practice-chip');
    this.practiceBadge = byId('practice-badge');
    this.campaignBanner = byId('campaign-banner');
    this.bossHud = byId('boss-hud');
    this.bossName = byId('boss-name');
    this.bossPhase = byId('boss-phase');
    this.bossBar = byId('boss-bar');
    this.bossCore = byId('boss-core');
    this.bossFinLeft = byId('boss-fin-left');
    this.bossFinRight = byId('boss-fin-right');
    this.bossPips = Array.from(byId('boss-bar').querySelectorAll<HTMLElement>('.boss-hud__group i'));

    this.setupReviveLabels();
    // Keep any Home Continue button inside the shared action block when present.
    const homeActions = document.getElementById('home-actions');
    const homeContinue = document.getElementById('btn-home-continue');
    if (homeActions && homeContinue) {
      if (homeContinue.parentElement !== homeActions) homeActions.appendChild(homeContinue);
      // PASS I focus order: Continue is the first Home action, then Play/modes.
      if (this.btnHomePlay && homeContinue.compareDocumentPosition(this.btnHomePlay) & Node.DOCUMENT_POSITION_PRECEDING) {
        homeActions.insertBefore(homeContinue, this.btnHomePlay);
      }
    }
    // PASS I focus order: top utility toggles are positioned; keep them last in Tab order after the main Home flow.
    const menuScreen = document.getElementById('screen-menu');
    if (menuScreen) {
      for (const id of ['btn-sound', 'btn-lang']) {
        const utility = document.getElementById(id);
        if (utility && utility.parentElement === menuScreen) menuScreen.appendChild(utility);
      }
    }
    installA11yRuntime();
    this.bind();
    this.refreshFirstRunCopy();
    this.refreshVoiceoverLabels();
    window.addEventListener(
      'nd-langchange',
      () => {
        this.refreshFirstRunCopy();
        this.refreshVoiceoverLabels();
        this.setupReviveLabels();
        if (this.practiceHalfwayActive) this.practiceBadge.textContent = t('practice.noRewards', getLang());
      },
      { signal: this.abort.signal },
    );
  }

  /** Text and control hint for first-run Home, pause and name fields. */
  setControlMode(mode: ControlMode): void {
    this.controlMode = mode === 'keys' ? 'keys' : 'touch';
    this.refreshFirstRunCopy();
  }

  refreshFirstRunCopy(): void {
    const lang = getLang();
    this.btnHomePlay.textContent = t('home.play', lang);
    this.homeControlLine.textContent = controlLine(this.controlMode, lang);
    this.pauseControlLine.textContent = controlLine(this.controlMode, lang);
    this.overNamePublic.textContent = t('name.public', lang);
    this.clearFirstTag.textContent = t('first.clear.tag', lang);
    const zh = lang === 'zh';
    this.btnLang.textContent = zh ? '中文' : 'EN';
    this.btnLang.setAttribute('aria-label', zh ? '切换语言' : 'Language switch');
  }

  /** PASS I: translated screen-reader names that are not visible text. */
  refreshVoiceoverLabels(): void {
    const lang = getLang();
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('[data-i18n-aria]'))) {
      if (el.id === 'btn-home-continue') continue;
      const key = el.dataset.i18nAria;
      if (!key || !key.startsWith('vo.')) continue;
      let label = t(key, lang);
      if (key === 'vo.openCrates') {
        const n = Number(el.dataset.voCrates || '1') || 1;
        label = openCratesLabel(n, lang);
      }
      el.setAttribute('aria-label', label);
    }
    const today = document.getElementById('btn-daily');
    if (today) today.setAttribute('aria-label', t('vo.today', lang));
  }

  /** PASS I: focus the title when a screen opens; restore Continue/opener on Home return. */
  private applyA11yFocus(prev: GameScreen | '', state: GameScreen): void {
    if (state === 'menu') {
      const returning = Boolean(prev && prev !== 'launch' && prev !== 'menu');
      if (returning) {
        const cont = this.btnHomeContinue;
        if (!cont.hidden) {
          focusElement(cont);
          return;
        }
        const opener = this.lastScreenOpener ?? getLastOpener();
        if (opener && opener.isConnected && !opener.closest('[hidden]') && opener.offsetParent !== null) {
          focusElement(opener);
          return;
        }
        focusElement(this.btnHomePlay);
        return;
      }
      const logo = this.screenMenu.querySelector<HTMLElement>('.logo');
      if (logo) {
        if (!logo.hasAttribute('tabindex')) logo.setAttribute('tabindex', '-1');
        focusElement(logo);
      }
      return;
    }
    if (state === 'paused') {
      if (prev === 'settings' && this.lastScreenOpener && this.lastScreenOpener.isConnected) {
        focusElement(this.lastScreenOpener);
      } else {
        focusElement(document.getElementById('pause-title'));
      }
      return;
    }
    if (state === 'gameover') {
      const title = document.getElementById('over-title');
      if (title) {
        if (!title.hasAttribute('tabindex')) title.setAttribute('tabindex', '-1');
        focusElement(title);
      } else {
        const menu = document.getElementById('btn-menu');
        const visibleMenu = menu && menu.getClientRects().length > 0 ? menu : null;
        focusElement(visibleMenu ?? document.getElementById('btn-over-close'));
      }
      return;
    }
    if (state === 'playing' || state === 'launch') return;
    const screen = document.querySelector<HTMLElement>(`#app .screen.show`);
    if (!screen) return;
    const title = screen.querySelector<HTMLElement>('h1, h2');
    if (title) {
      if (!title.hasAttribute('tabindex')) title.setAttribute('tabindex', '-1');
      focusElement(title);
    }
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

    const wireNewRun = (id: string, fn: () => void) => {
      const btn = byId<HTMLButtonElement>(id);
      btn.addEventListener(
        'click',
        (e) => {
          e.preventDefault();
          btn.blur();
          fn();
          clearEndSummary();
        },
        { signal },
      );
    };

    wire('btn-launch-start', () => this.handlers.onLaunchStart());
    wire('btn-install-add', () => this.handlers.onInstallAdd());
    wire('btn-install-later', () => this.handlers.onInstallLater());
    wire('btn-install-note-dismiss', () => this.handlers.onInstallNoteDismiss());
    for (const link of Array.from(document.querySelectorAll<HTMLAnchorElement>('.tab-save-notice__link'))) {
      link.setAttribute('href', `#${TAB_SAVE_NOTICE_HELP_ID}`);
      link.addEventListener(
        'click',
        (e) => {
          e.preventDefault();
          link.blur();
          this.handlers.onTabSaveNoticeLink();
        },
        { signal },
      );
    }
    wire('btn-start', () => this.handlers.onStart());
    wire('btn-home-play', () => this.handlers.onHomePlay());
    wire('btn-home-continue', () => this.handlers.onHomeContinue());
    wire('btn-infinite-start', () => this.handlers.onInfiniteStart());
    wire('btn-infinite-back', () => this.handlers.onInfiniteBack());
    wire('btn-infinite-close', () => this.handlers.onInfiniteBack());
    wire('btn-lang', () => this.handlers.onLangToggle());
    wire('btn-shop', () => this.handlers.onShop());
    wire('btn-shop-over', () => this.handlers.onShop());
    wire('btn-shop-pause', () => this.handlers.onShop());
    // Pause button: one tap pauses at once; a long press (>= 350 ms) does the same.
    const pauseBtn = byId<HTMLButtonElement>('btn-pause');
    let pauseHoldTimer = 0;
    let pauseHoldFired = false;
    const clearPauseHold = () => {
      if (pauseHoldTimer) window.clearTimeout(pauseHoldTimer);
      pauseHoldTimer = 0;
    };
    pauseBtn.addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        pauseHoldFired = false;
        clearPauseHold();
        pauseHoldTimer = window.setTimeout(() => {
          pauseHoldTimer = 0;
          if (pauseHoldFired) return;
          pauseHoldFired = true;
          this.handlers.onPause();
        }, 350);
      },
      { signal },
    );
    pauseBtn.addEventListener('pointerup', clearPauseHold, { signal });
    pauseBtn.addEventListener('pointercancel', clearPauseHold, { signal });
    pauseBtn.addEventListener('pointerleave', clearPauseHold, { signal });
    pauseBtn.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        clearPauseHold();
        pauseBtn.blur();
        if (pauseHoldFired) {
          pauseHoldFired = false;
          return;
        }
        this.handlers.onPause();
      },
      { signal },
    );
    wire('btn-resume', () => {
      this.closePauseRestartConfirm();
      this.handlers.onResume();
    });
    wire('btn-pause-close', () => {
      this.closePauseRestartConfirm();
      this.handlers.onResume();
    });
    wire('btn-restart-pause', () => this.openPauseRestartConfirm());
    wire('btn-restart-cancel', () => this.closePauseRestartConfirm());
    wire('pause-confirm-backdrop', () => this.closePauseRestartConfirm());
    wireNewRun('btn-restart-confirm', () => this.confirmPauseRestart());
    wire('btn-menu-pause', () => (this.handlers.onQuit ? this.handlers.onQuit() : this.handlers.onMenu()));
    wire('btn-settings-pause', () => this.handlers.onSettings());
    wire('btn-sound-pause', () => this.handlers.onSoundToggle());
    wireNewRun('btn-restart', () => this.handlers.onRestart());
    wire('btn-menu', () => this.handlers.onMenu());
    wireNewRun('btn-fail-retry', () => this.handlers.onFailRetry());
    wire('btn-fail-levels', () => this.handlers.onFailLevels());
    wire('btn-sound', () => this.handlers.onSoundToggle());
    wire('btn-sound-hud', () => this.handlers.onSoundToggle());
    wire('btn-save-warning-close', () => {
      this.saveWarning.hidden = true;
    });
    this.saveWarning.addEventListener('click', () => {
      this.saveWarning.hidden = true;
    }, { signal });
    wire('btn-board', () => this.handlers.onBoard('menu'));
    wire('btn-over-board', () => this.handlers.onBoard('gameover'));

    // Campaign controls.
    wire('btn-campaign', () => this.handlers.onCampaign());
    wire('btn-duel', () => this.handlers.onDuel());
    wire('btn-quick', () => this.handlers.onQuick());
    wire('btn-levels', () => this.handlers.onLevels());
    wire('btn-settings', () => this.handlers.onSettings());
    wire('btn-settings-over', () => this.handlers.onSettings());
    wire('btn-achievements', () => this.handlers.onAchievements());
    wire('btn-badges', () => this.handlers.onBadges());
    wire('btn-daily', () => this.handlers.onDaily());
    wire('btn-season', () => this.handlers.onSeason('menu'));
    wire('btn-season-hub', () => this.handlers.onSeason('daily'));
    wire('btn-levels-close', () => this.handlers.onLevels());
    wire('btn-intro-play', () => this.handlers.onIntroPlay());
    wire('btn-intro-back', () => this.handlers.onIntroBack());
    wire('btn-intro-close', () => this.handlers.onIntroBack());
    wireNewRun('btn-practice-retry', () => this.handlers.onPracticeRetry());
    wire('btn-practice-back', () => this.handlers.onPracticeBack());
    wire('btn-practice-review', () => this.handlers.onPracticeReview('practice-result'));
    wire('btn-chain-review', () => this.handlers.onPracticeReview('chain-result'));
    wire('btn-levels-practice-review', () => this.handlers.onPracticeReview('levels'));
    wire('btn-practice-review-intro', () => this.handlers.onPracticeReview('intro'));
    wire('btn-practice-review-back', () => this.handlers.onPracticeReviewBack());
    wire('btn-practice-review-clear', () => this.armPracticeReviewClear());
    wire('btn-practice-review-clear-cancel', () => this.resetPracticeReviewClear());
    wire('btn-practice-review-clear-confirm', () => {
      this.resetPracticeReviewClear();
      this.handlers.onPracticeReviewClear();
    });
    wire('btn-chain-start', () => this.handlers.onChainStart());
    wire('btn-chain-retry', () => this.handlers.onChainRetry());
    wire('btn-chain-back', () => this.handlers.onChainBack());
    wireNewRun('btn-clear-next', () => this.handlers.onClearNext());
    wireNewRun('btn-clear-replay', () => this.handlers.onClearReplay());
    wire('btn-clear-levels', () => this.handlers.onClearLevels());
    wire('btn-clear-close', () => this.handlers.onClearLevels());
    wire('btn-fail-close', () => this.handlers.onFailLevels());
    wire('btn-revive-over', () => this.handlers.onRevive('over'));
    wire('btn-revive-fail', () => this.handlers.onRevive('fail'));
    wire('btn-revive-cancel-over', () => this.handlers.onReviveCancel('over'));
    wire('btn-revive-cancel-fail', () => this.handlers.onReviveCancel('fail'));
    wire('btn-over-close', () => this.handlers.onMenu());
    wireNewRun('btn-daily-result-play', () => this.handlers.onDailyResultPlay?.());
    wire('btn-daily-result-back', () => this.handlers.onDailyResultBack?.());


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
    this.levelSelect.destroy();
    this.abort.abort();
    cancelAnimationFrame(this.counterRaf);
    if (this.dailyResultRaf) cancelAnimationFrame(this.dailyResultRaf);
    this.dailyResultRaf = 0;
    window.clearTimeout(this.confettiTimer);
    window.clearTimeout(this.hintTimer);
    window.clearTimeout(this.bestPulseTimer);
    window.clearTimeout(this.sparksGainTimer);
    window.clearTimeout(this.comboTimer);
    window.clearTimeout(this.powerHintTimer);
    window.clearTimeout(this.powerPopTimer);
    window.clearTimeout(this.seqTimer);
    this.fxLayer.replaceChildren();
    window.clearTimeout(this.bannerTimer);
    window.clearTimeout(this.levelsToastTimer);
    this.clearAchievementToasts();
    this.achToastQueue.length = 0;
  }

  /** Reduce Motion from the user setting (or the system setting when it is on auto). */
  setReducedMotion(value: boolean): void {
    this.reducedMotion = value;
    this.app.dataset.reduceMotion = String(value);
    // Turning Reduce Motion on mid-celebration removes the moving pieces at once.
    if (value) {
      this.fxLayer.querySelectorAll('.fx-bit, .fx-shard').forEach((el) => el.remove());
    }
  }

  /** Calm Play master and softer effects: no pulses, bursts or moving overlays. */
  setCalm(calm: boolean, softer: boolean): void {
    this.calm = Boolean(calm);
    this.softer = Boolean(softer);
    this.app.dataset.calm = String(this.calm);
    this.app.dataset.softer = String(this.softer);
    if (this.calm || this.reducedMotion) {
      this.fxLayer.replaceChildren();
      this.confettiBox.replaceChildren();
    }
  }

  /**
   * Queue a newly unlocked achievement toast. Toasts draw only on the menu or in gameplay;
   * while a card is open they are held and shown when the player returns to the menu or play.
   * Stays static under Reduce Motion and shows for 3.2 s.
   */
  showAchievementToast(def: AchievementDef): void {
    if (this.hasAchievementToast(def.id)) return;
    this.achToastQueue.push({ id: def.id, name: def.name, shards: def.shards });
    if (this.currentState === 'menu' || this.currentState === 'playing') this.flushAchievementToasts();
  }

  /**
   * Queue a wave-2 badge toast. Reuses the existing earned toast and its single static
   * "+n SPARKS" line. The game plays the existing unlock chime once per save event.
   */
  showBadgeToast(def: BadgeDef, reward: number = def.reward ?? 0): void {
    const id = `badge:${def.id}`;
    if (this.hasAchievementToast(id)) return;
    this.achToastQueue.push({ id, name: def.name, shards: Math.max(0, Math.floor(reward)) });
    if (this.currentState === 'menu' || this.currentState === 'playing') this.flushAchievementToasts();
  }

  /**
   * Wave-4 backfill summary: exactly one calm static toast for the first load after the
   * update. Uses the same queue and static Reduce Motion display as other achievement toasts.
   */
  showBadgeBackfillSummary(count: number, sparks: number): void {
    const k = Math.max(0, Math.floor(Number.isFinite(count) ? count : 0));
    const n = Math.max(0, Math.floor(Number.isFinite(sparks) ? sparks : 0));
    if (k <= 0) return;
    const id = `badge-backfill:${k}:${n}`;
    if (this.hasAchievementToast(id)) return;
    const text = t('ach.backfillSummary').replace('{k}', String(k)).replace('{n}', String(n));
    this.achToastQueue.push({ id, name: text, shards: n, summary: true });
    if (this.currentState === 'menu' || this.currentState === 'playing') this.flushAchievementToasts();
  }

  private hasAchievementToast(id: string): boolean {
    if (this.achToastQueue.some((def) => def.id === id)) return true;
    return Array.from(this.achToasts.children).some((el) => (el as HTMLElement).dataset.ach === id);
  }

  private flushAchievementToasts(): void {
    if (this.currentState !== 'menu' && this.currentState !== 'playing') return;
    while (this.achToastQueue.length > 0 && this.achToasts.children.length < 3) {
      const def = this.achToastQueue.shift();
      if (def) this.renderAchievementToast(def);
    }
  }

  private clearAchievementToasts(): void {
    for (const timer of this.achToastTimers) window.clearTimeout(timer);
    this.achToastTimers.clear();
    this.achToasts.replaceChildren();
    this.syncAchToastClass();
  }

  /** Reserves the top band on the menu while toasts are shown, so they never cover the logo. */
  private syncAchToastClass(): void {
    this.app.classList.toggle('has-ach-toasts', this.achToasts.children.length > 0);
  }

  private renderAchievementToast(item: { id: string; name: string; shards: number; summary?: boolean }): void {
    const el = document.createElement('div');
    el.className = 'ach-toast';
    el.dataset.ach = item.id;

    const badge = document.createElement('span');
    badge.className = 'ach-toast__badge';
    badge.setAttribute('aria-hidden', 'true');
    badge.innerHTML =
      '<svg viewBox="0 0 24 24"><path d="m12 2.8 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.7l-5.8 3 1.1-6.5L2.6 9.6l6.5-.9L12 2.8Z"/></svg>';

    const body = document.createElement('span');
    body.className = 'ach-toast__body';
    const eyebrow = document.createElement('span');
    eyebrow.className = 'ach-toast__eyebrow';
    eyebrow.textContent = item.summary ? (getLang() === 'zh' ? '徽章' : 'BADGES') : 'ACHIEVEMENT UNLOCKED';
    const line = document.createElement('span');
    line.className = 'ach-toast__line';
    if (item.summary) {
      const summary = document.createElement('span');
      summary.className = 'ach-toast__name ach-toast__summary';
      summary.textContent = item.name;
      line.append(summary);
      el.classList.add('ach-toast--summary');
    } else {
      const name = document.createElement('b');
      name.className = 'ach-toast__name';
      name.textContent = item.name;
      const shards = document.createElement('span');
      shards.className = 'ach-toast__shards';
      shards.textContent = `+${item.shards} SPARKS`;
      line.append(name, shards);
    }
    body.append(eyebrow, line);
    el.append(badge, body);
    this.achToasts.appendChild(el);
    this.syncAchToastClass();
    void el.offsetWidth;
    el.classList.add('is-on');

    const hide = window.setTimeout(() => {
      el.classList.remove('is-on');
      this.achToastTimers.delete(hide);
      const remove = window.setTimeout(() => {
        el.remove();
        this.achToastTimers.delete(remove);
        this.syncAchToastClass();
        this.flushAchievementToasts();
      }, 320);
      this.achToastTimers.add(remove);
    }, 3200);
    this.achToastTimers.add(hide);
  }

  /** Show exactly one screen (or none, during gameplay). */
  setState(state: GameScreen): void {
    const prevState = this.currentState;
    const changed = prevState !== state;
    if (
      changed &&
      (prevState === 'settings' ||
        (state !== 'gameover' &&
          state !== 'fail' &&
          state !== 'clear' &&
          state !== 'practice-result' &&
          state !== 'daily-result'))
    ) {
      clearEndSummary();
    }
    if (changed && (prevState === 'menu' || prevState === 'paused' || prevState === 'gameover')) {
      const op = getLastOpener();
      if (op) this.lastScreenOpener = op;
    }
    this.currentState = state;
    setUpdatePromptScreen(state);
    if (state !== 'paused') {
      this.closePauseRestartConfirm();
      this.btnRestartPause.hidden = true;
    }
    // Leaving a celebration screen ends its sequence cleanly (no timers or FX left behind).
    if (state !== 'clear' && state !== 'gameover') this.cancelSequences();
    // In-run visual cues must not stay over the result card or later screens.
    if (changed && prevState === 'playing' && state !== 'playing') hideVisualCue(['score', 'boss']);
    this.app.dataset.state = state;
    for (const id of ['hud', 'touch-controls']) {
      const layer = document.getElementById(id);
      if (layer) layer.inert = state !== 'playing';
    }
    this.screenLaunch.classList.toggle('show', state === 'launch');
    this.screenMenu.classList.toggle('show', state === 'menu');
    this.screenPause.classList.toggle('show', state === 'paused');
    this.screenOver.classList.toggle('show', state === 'gameover');
    this.screenShop.classList.toggle('show', state === 'shop');
    this.screenLoot.classList.toggle('show', state === 'loot');
    this.screenCollection.classList.toggle('show', state === 'collection');
    this.screenBoard.classList.toggle('show', state === 'leaderboard');
    this.screenLevels.classList.toggle('show', state === 'levels');
    this.screenInfinite.classList.toggle('show', state === 'infinite');
    this.screenIntro.classList.toggle('show', state === 'intro');
    this.screenClear.classList.toggle('show', state === 'clear');
    this.screenFail.classList.toggle('show', state === 'fail');
    this.screenPracticeResult.classList.toggle('show', state === 'practice-result');
    this.screenPracticeReview.classList.toggle('show', state === 'practice-review');
    this.screenChainCountdown.classList.toggle('show', state === 'chain-countdown');
    this.screenChainResult.classList.toggle('show', state === 'chain-result');
    this.screenSettings.classList.toggle('show', state === 'settings');
    this.screenAchievements.classList.toggle('show', state === 'achievements');
    this.screenBadges.classList.toggle('show', state === 'badges');
    this.screenDaily.classList.toggle('show', state === 'daily');
    this.screenDailyResult.classList.toggle('show', state === 'daily-result');
    if (state !== 'daily-result') this.cancelDailyResultRoll();
    this.screenSeason.classList.toggle('show', state === 'season');
    this.screenDuel.classList.toggle('show', state.startsWith('duel'));
    this.screenQuick.classList.toggle('show', state === 'quick');
    consolidateLiveRegions();
    if (state === 'settings') restoreScopedLiveRegions();
    // Hidden screens stay out of the Tab order even while their fade-out transition runs.
    for (const screen of Array.from(document.querySelectorAll<HTMLElement>('.screen'))) {
      screen.inert = !screen.classList.contains('show');
    }
    if (state !== 'levels') {
      this.levelsToast.textContent = '';
      this.levelSelect.closeMastery();
    }
    if (state !== 'playing') {
      this.setCountdown(null);
      this.setEdgeGlow(0);
      this.setPadsDimmed(false);
      this.updateFever(0, 1);
      this.setCombo(0);
      this.setHudNewBest(false);
      this.hidePowerPop();
    }
    // Toasts must never draw over a card: hold them while any card is open and flush on menu/play.
    if (state === 'menu' || state === 'playing') this.flushAchievementToasts();
    else this.clearAchievementToasts();
    if (state === 'paused' || state === 'duel-paused') announceA11yStatus(a11yText('Paused', '已暂停'));
    refreshA11yDialogs();
    if (changed) this.applyA11yFocus(prevState, state);
  }

  setBest(best: number): void {
    this.menuBest.textContent = formatScore(best);
  }

  /** PASS G item 1: show or hide the Home Continue button and refresh its copy. */
  setHomeContinue(view: { title: string; sub: string; ariaLabel: string } | null): void {
    if (!view) {
      this.btnHomeContinue.hidden = true;
      return;
    }
    this.homeContinueTitle.textContent = view.title;
    this.homeContinueSub.textContent = view.sub;
    this.btnHomeContinue.setAttribute('aria-label', view.ariaLabel);
    this.btnHomeContinue.hidden = false;
  }

  /** Practice must not write any storage key (including first-time power hints). */
  setPracticeActive(active: boolean): void {
    this.practiceActive = active;
  }

  /** Fixed "Practice, no rewards" badge shown at the top of a half-way practice run. */
  setPracticeHalfway(active: boolean): void {
    this.practiceHalfwayActive = active;
    this.practiceBadge.hidden = !active;
    this.practiceBadge.textContent = active ? t('practice.noRewards', getLang()) : '';
    this.app.classList.toggle('is-practice-halfway', active);
  }

  /** Badges earned / total on the home badge chip. */
  setBadges(earned: number, total: number): void {
    const text = `${Math.max(0, Math.floor(earned))} / ${Math.max(0, Math.floor(total))}`;
    if (text === this.badgesText) return;
    this.badgesText = text;
    this.menuBadgesCount.textContent = text;
  }

  /** Show a persistent menu notice when progress cannot be saved or the old save is unreadable. */
  setSaveWarning(issue: string): void {
    const text =
      issue === 'newer'
        ? 'SAVE FROM A NEWER VERSION · Update the game to keep your progress. Your save is kept.'
        : issue === 'blocked'
          ? 'PROGRESS NOT SAVED · Storage is blocked or this is a private tab.'
          : issue === 'unreadable'
            ? 'SAVE UNREADABLE · Your old save is kept. Progress is not saved this session.'
            : '';
    if (this.saveWarning.dataset.issue === issue) return;
    this.saveWarning.dataset.issue = issue;
    const textEl = document.getElementById('save-warning-text') || this.saveWarning;
    textEl.textContent = text;
    this.saveWarning.hidden = text === '';
    if (text) {
      if (issue === 'newer') showVisualCue('error', 'Update needed', '请更新游戏');
      else showVisualCue('error', 'Progress not saved', '进度未保存');
    }
  }

  /** Update the spark balance on the start screen and in the shop. */
  setCoins(coins: number): void {
    // Whole number, clamped to the same 0..1,000,000,000 range as the save.
    const safe = Number.isFinite(coins) ? Math.max(0, Math.min(1_000_000_000, Math.floor(coins))) : 0;
    const text = formatScore(safe);
    if (text === this.coinsText) return;
    this.coinsText = text;
    this.menuCoins.textContent = text;
    this.dailyCoins.textContent = text;
    this.shopCoins.textContent = text;
    this.finalBalance.textContent = text;
  }

  /** Static +N SPARKS line beside every visible balance for 1.6 s. */
  showSparksGain(amount: number): void {
    const safe = Math.max(0, Math.floor(Number.isFinite(amount) ? amount : 0));
    if (safe <= 0) return;
    const n = formatScore(safe);
    const els = Array.from(document.querySelectorAll<HTMLElement>('[data-spark-gain]'));
    for (const el of els) {
      el.innerHTML = `<span class="spark-gain__en i18n-en">+${n} SPARKS</span> <span class="spark-gain__zh" lang="zh-CN">+${n} 火花</span>`;
      el.classList.add('is-on');
    }
    window.clearTimeout(this.sparksGainTimer);
    this.sparksGainTimer = window.setTimeout(() => {
      this.sparksGainTimer = 0;
      this.clearSparksGain();
    }, 1600);
  }

  clearSparksGain(): void {
    window.clearTimeout(this.sparksGainTimer);
    this.sparksGainTimer = 0;
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('[data-spark-gain]'))) {
      el.classList.remove('is-on');
      el.textContent = '';
    }
  }

  /** One-time home install banner. */
  showInstallBanner(): void {
    this.installBanner.hidden = false;
    this.installBannerLine.hidden = true;
  }

  showInstallBannerLine(): void {
    this.installBanner.hidden = false;
    this.installBannerLine.hidden = false;
  }

  hideInstallBanner(): void {
    this.installBanner.hidden = true;
  }

  /** Q15: calm one-line note for a fresh standalone Home Screen launch. */
  showInstallSaveNote(): void {
    this.installSaveNote.hidden = false;
    this.installSaveNote.classList.add('is-show');
  }

  hideInstallSaveNote(): void {
    this.installSaveNote.classList.remove('is-show');
    this.installSaveNote.hidden = true;
  }

  /** One calm browser-tab line after the third session. Static; no motion, no sound. */
  showTabSaveNotice(): void {
    this.tabSaveNotice.hidden = false;
  }

  private fillTabSaveNoticeCopy(): void {
    const set = (id: string, text: string): void => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    set('tab-save-notice-lead-en', TAB_SAVE_NOTICE_COPY.en.lead);
    set('tab-save-notice-step-en', TAB_SAVE_NOTICE_COPY.en.step);
    set('tab-save-notice-lead-zh', TAB_SAVE_NOTICE_COPY.zh.lead);
    set('tab-save-notice-step-zh', TAB_SAVE_NOTICE_COPY.zh.step);
  }

  /** Fade the steering pads out while a finger drags close to the orb. */
  setPadsDimmed(value: boolean): void {
    if (value === this.padsDimmed) return;
    this.padsDimmed = value;
    this.app.classList.toggle('pads-dim', value);
  }

  /** Menu, HUD and pause sound toggles share one state. */
  setSound(on: boolean): void {
    const label = a11yText('Sound', '声音');
    for (const btn of [this.btnSound, this.btnSoundHud, this.btnSoundPause]) {
      btn.setAttribute('aria-pressed', String(on));
      btn.setAttribute('aria-label', label);
      btn.title = label;
    }
    this.btnSoundPause.textContent = on ? 'SOUND: ON' : 'SOUND: OFF';
  }

  /** Visible twin for a muted audio cue (score / quest / boss / crate). */
  showA11yVisual(kind: string, en: string, zh: string): void {
    showVisualCue(kind, en, zh);
  }

  /** Pause card summary: score, run time and best. */
  setPauseStats(score: number, time: number, best: number): void {
    this.pauseScore.textContent = formatScore(score);
    this.pauseTime.textContent = formatTime(time);
    this.pauseBest.textContent = formatScore(best);
  }

  /** Show the pause-menu Restart action only for campaign and Infinite runs. */
  setPauseRestartVisible(visible: boolean): void {
    this.btnRestartPause.hidden = !visible;
    if (!visible) this.closePauseRestartConfirm();
  }

  /** Restart opens a confirm sheet; double taps while it is open do nothing. */
  private openPauseRestartConfirm(): void {
    if (this.currentState !== 'paused') return;
    if (this.btnRestartPause.hidden) return;
    if (this.pauseConfirmOpen) return;
    this.pauseConfirmOpen = true;
    this.pauseConfirm.hidden = false;
    this.screenPause.classList.add('is-confirming');
  }

  private closePauseRestartConfirm(): void {
    const wasOpen = this.pauseConfirmOpen || !this.pauseConfirm.hidden;
    this.pauseConfirmOpen = false;
    this.pauseConfirm.hidden = true;
    this.screenPause.classList.remove('is-confirming');
    return void wasOpen;
  }

  /** One accepted confirm starts the restart; later taps are ignored until the next pause. */
  private confirmPauseRestart(): void {
    if (!this.pauseConfirmOpen) return;
    this.closePauseRestartConfirm();
    if (this.btnRestartPause.hidden) return;
    const run = this.handlers.onRestartPause ?? this.handlers.onRestart;
    run();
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
    if (this.reducedMotion || this.calm) return;
    const el = this.hudBest;
    el.classList.remove('is-pulse');
    void el.offsetWidth;
    el.classList.add('is-pulse');
    window.clearTimeout(this.bestPulseTimer);
    this.bestPulseTimer = window.setTimeout(() => el.classList.remove('is-pulse'), 240);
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
  updateHud(
    score: number,
    time: number,
    shieldTime: number,
    campaignTime?: string | null,
    shieldCharges = 0,
  ): void {
    const scoreText = formatScore(score);
    if (scoreText !== this.hudScoreText) {
      this.hudScoreText = scoreText;
      this.hudScore.textContent = scoreText;
      this.hudScore.setAttribute('aria-label', formatString(t('vo.score', getLang()), { n: scoreText }));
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
    const extra = active && shieldCharges > 0;
    if (extra !== this.shieldChargeOn) {
      this.shieldChargeOn = extra;
      this.shieldCharge.classList.toggle('is-on', extra);
    }
    if (extra) {
      const text = `+${shieldCharges}`;
      if (text !== this.shieldChargeText) {
        this.shieldChargeText = text;
        this.shieldCharge.textContent = text;
      }
    } else if (this.shieldChargeText) {
      this.shieldChargeText = '';
      this.shieldCharge.textContent = '+1';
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

  /** Combo chip: number, five pips and tier colour. No trail or scale pop with Reduce Motion. */
  setCombo(combo: number): void {
    const n = Number.isFinite(combo) ? Math.max(0, Math.floor(combo)) : 0;
    if (n <= 0) {
      if (this.comboValue !== 0 || this.comboChip.classList.contains('is-on')) {
        this.comboValue = 0;
        this.comboTierValue = 0;
        this.comboChip.classList.remove('is-on');
        this.comboChip.dataset.tier = '0';
        this.syncComboDom(0, 0);
      }
      return;
    }
    if (!this.comboChip.querySelector('.combo-chip__label')) {
      this.comboChip.innerHTML =
        '<span class="combo-chip__label"></span><span class="combo-chip__pips" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>';
    }
    const tier = comboTier(n);
    // Keep counting from 1, but only show the chip from combo 2 upward.
    const visible = n >= 2;
    if (this.comboValue === n && this.comboChip.classList.contains('is-on') === visible && this.comboTierValue === tier) return;
    this.comboValue = n;
    this.comboTierValue = tier;
    this.comboChip.classList.toggle('is-on', visible);
    this.comboChip.dataset.tier = String(tier);
    this.syncComboDom(n, tier);
  }

  private syncComboDom(n: number, tier: number): void {
    const label = this.comboChip.querySelector('.combo-chip__label');
    if (label) label.textContent = `COMBO x${n}`;
    const pips = this.comboChip.querySelectorAll<HTMLElement>('.combo-chip__pips i');
    pips.forEach((pip, i) => pip.classList.toggle('is-on', i < tier));
  }

  /** Gold NEW BEST! chip beside the score during play. Text cue stays with Reduce Motion. */
  setHudNewBest(on: boolean): void {
    if (on === this.newBestOn) return;
    this.newBestOn = on;
    this.hudNewBest.classList.toggle('is-on', on);
  }

  /** Power-up icon cue. Reduce Motion keeps the icon (no scale pop, just a fade). */
  showPowerPickup(kind: PowerKind): void {
    this.powerPop.dataset.kind = kind;
    const svg = this.powerPop.querySelector('svg');
    if (svg) svg.innerHTML = POWER_ICONS[kind];
    this.powerPop.classList.remove('is-on');
    void this.powerPop.offsetWidth;
    this.powerPop.classList.add('is-on');
    window.clearTimeout(this.powerPopTimer);
    this.powerPopTimer = window.setTimeout(() => this.hidePowerPop(), 520);
  }

  hidePowerPop(): void {
    window.clearTimeout(this.powerPopTimer);
    this.powerPop.classList.remove('is-on');
    this.powerPop.dataset.kind = '';
  }

  /** Say what a power does, once per kind. */
  showPowerHint(kind: PowerKind): void {
    const seen = readString(STORAGE_KEYS.powerHints, '')
      .split(',')
      .filter(Boolean);
    if (seen.includes(kind)) return;
    // Practice is read-only on storage: show the hint without recording it.
    if (!this.practiceActive) writeString(STORAGE_KEYS.powerHints, [...seen, kind].join(','));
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
    if (this.calm || this.reducedMotion) return;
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
    // One metric for the number, the fill and the orb marker: stars / (MAX_LEVEL * 3).
    const starPercent = (summary.stars / (MAX_LEVEL * 3)) * 100;
    this.menuCampaignPct.textContent = `CAMPAIGN ${summary.percent}%`;
    this.menuCampaignPct.title = `${summary.percent}% of all ${MAX_LEVEL * 3} stars`;
    this.menuCampaignFill.style.width = `${starPercent}%`;
    this.menuCampaignOrb.style.left = `${starPercent}%`;
    this.menuCampaignLabel.textContent = `${summary.cleared}/${MAX_LEVEL} LEVELS · ${summary.stars}/${MAX_LEVEL * 3} ★`;
    this.menuNextChip.textContent = done ? 'ALL LEVELS CLEAR' : `NEXT: LEVEL ${nextLevel}`;
    this.menuCampaignSub.textContent = done ? `ALL ${MAX_LEVEL} LEVELS CLEARED` : `LEVEL ${next.id} · ${next.name}`;
  }

  /** Boss Chain entry: hidden at 0 cleared bosses, otherwise shows the cleared count and START. */
  private updateChainEntry(state: CampaignState): void {
    const lang = getLang();
    const count = bossChainPool(state).length;
    const show = count > 0;
    this.chainEntry.hidden = !show;
    this.chainEntryTitle.textContent = t('chain.entry', lang);
    this.chainEntryCount.textContent = formatString(t('chain.count', lang), { n: count });
    this.chainEntryIntro.textContent = t('chain.intro', lang);
    this.btnChainStart.textContent = t('chain.start', lang);
    this.btnChainStart.setAttribute('aria-label', `${t('chain.start', lang)} · ${formatString(t('chain.count', lang), { n: count })}`);
  }

  /** Build the level select chapters: locked, current, cleared, pegs and boss marks. */
  renderLevels(state: CampaignState): void {
    this.updateChainEntry(state);
    this.levelSelect.render(state);
  }

  /** Open the level list: render, then restore the saved offset or focus the newest unlocked tile. */
  enterLevels(mode: 'restore' | 'run', state: CampaignState): void {
    this.updateChainEntry(state);
    this.levelSelect.render(state, { preserveScroll: false });
    this.levelSelect.focusOnOpen(mode);
  }

  /** Live boss name in the current UI language (English name fallback). */
  private chainBossName(level: number, fallback: string): string {
    if (getLang() !== 'zh') return fallback;
    return getLevel(level).nameZh ?? fallback;
  }

  /** Static between-boss countdown card with the next boss name. */
  showChainCountdown(boss: ChainBoss, position: number, total: number): void {
    const lang = getLang();
    const name = this.chainBossName(boss.level, boss.name);
    this.chainCountdownProgress.textContent = formatString(t('chain.result', lang), { a: position, b: total });
    this.chainCountdownNext.textContent = formatString(t('chain.next', lang), { name });
    this.chainCountdownName.textContent = name;
    this.chainCountdownNote.textContent = t('chain.intro', lang);
  }

  /** Static end card: CHAIN a OF b plus FAILED AT name or ALL CLEARED. No count-up. */
  showChainResult(result: ChainResultView): void {
    const lang = getLang();
    this.practiceIntroActive = false;
    this.setPracticeReviewAvailable(hasPracticeReview());
    const failedName =
      result.failedLevel && result.failedLevel > 0
        ? this.chainBossName(result.failedLevel, result.failedAt)
        : result.failedAt;
    this.chainResultEyebrow.textContent = t('chain.intro', lang);
    this.chainResultTitle.textContent = formatString(t('chain.result', lang), { a: result.defeated, b: result.total });
    this.chainResultTitle.classList.toggle('is-cleared', result.cleared);
    this.chainResultStatus.textContent = result.cleared
      ? t('chain.done', lang)
      : formatString(t('chain.failed', lang), { name: failedName });
    this.chainResultStatus.classList.toggle('is-cleared', result.cleared);
    this.chainResultStatus.classList.toggle('is-failed', !result.cleared);
    this.chainResultNote.textContent = t('chain.noReward', lang);
    this.btnChainRetry.textContent = t('chain.retry', lang);
    this.btnChainBack.textContent = t('chain.back', lang);
  }

  /** Save nd.lvScroll when leaving the level list. */
  saveLevelScroll(): void {
    this.levelSelect.savePlace();
  }

  // DEV_TOOLS_START
  levelSelectDebug(): Record<string, unknown> {
    return this.levelSelect.debugInfo();
  }
  // DEV_TOOLS_END

  showLevelsToast(text: string): void {
    this.levelsToast.textContent = text;
    window.clearTimeout(this.levelsToastTimer);
    this.levelsToastTimer = window.setTimeout(() => {
      this.levelsToast.textContent = '';
    }, 2600);
  }

  /** Fill the intro card for a level. Boss levels use the live boss map name and pip line. */
  showIntro(def: LevelDef, best: number, boss?: { first: boolean; bestPips: number }): void {
    const isBoss5 = Boolean(def.boss5);
    const isBoss4 = Boolean(def.boss4);
    const isBoss3 = Boolean(def.boss3);
    const bossLabel = def.bossSlot?.name ?? '';
    const screenIntro = this.screenIntro;
    screenIntro.classList.toggle('is-boss5', isBoss5);
    screenIntro.classList.toggle('is-boss4', isBoss4);
    screenIntro.classList.toggle('is-boss3', isBoss3);
    if (isBoss5) {
      this.introEyebrow.textContent = `BOSS · LEVEL ${def.id}`;
      this.introTitle.textContent = bossLabel || def.name;
      const first = boss?.first === true;
      this.introBoss.hidden = !first;
      this.introBossLabel.hidden = true;
      this.introNew.hidden = true;
      this.introBossSub.hidden = !first;
      this.introBossSub.textContent = first ? t('boss5.introSub') : '';
      this.introBossTip.hidden = !first;
      this.introBossTip.textContent = first ? t('boss5.tip') : '';
      this.introGauntlet.hidden = true;
      this.introStars.hidden = true;
      this.introGoal.hidden = true;
      this.introGoal.textContent = '';
      this.introPracticeLine.hidden = true;
      this.introMedals.hidden = true;
      this.introPracticeTargets.hidden = true;
      const bestPips = boss?.bestPips ?? 0;
      this.introBest.hidden = bestPips <= 0;
      this.introBest.textContent = bestPips > 0 ? t('boss5.best').replace('{n}', String(bestPips)) : '';
      this.btnIntroPlay.textContent = 'PLAY';
      return;
    }
    if (isBoss4) {
      this.introEyebrow.textContent = `LEVEL ${def.id} · BOSS 04`;
      this.introTitle.textContent = bossLabel || t('boss4.name');
      this.introGoal.hidden = false;
      this.introGoal.textContent = t('boss4.intro');
      this.introBoss.hidden = true;
      this.introBossLabel.hidden = true;
      this.introBossSub.hidden = true;
      this.introBossSub.textContent = '';
      this.introBossTip.hidden = true;
      this.introBossTip.textContent = '';
      this.introNew.hidden = true;
      this.introGauntlet.hidden = true;
      this.introStars.hidden = false;
      this.introStars.textContent = `1 CLEAR · 2 ${formatScore(def.silver)} · 3 ${formatScore(def.gold)}${
        def.star3Time !== undefined ? ` · ★★★ ${def.star3Time.toFixed(1)} s` : ''
      }`;
      this.introPracticeLine.hidden = true;
      this.introMedals.hidden = true;
      this.introPracticeTargets.hidden = true;
      const bestPips = boss?.bestPips ?? 0;
      this.introBest.hidden = false;
      this.introBest.textContent =
        boss && bestPips > 0
          ? `BOSS BEST ${bestPips}/45`
          : boss?.first
            ? t('boss4.intro')
            : `BEST ${formatScore(best)}`;
      this.btnIntroPlay.textContent = 'PLAY';
      return;
    }
    if (isBoss3) {
      this.introEyebrow.textContent = `LEVEL ${def.id} · BOSS 03`;
      this.introTitle.textContent = bossLabel || t('boss3.name');
      this.introGoal.hidden = false;
      this.introGoal.textContent = t('boss3.intro');
      this.introBoss.hidden = true;
      this.introBossLabel.hidden = true;
      this.introBossLabel.textContent = '';
      this.introBossSub.hidden = true;
      this.introBossSub.textContent = '';
      this.introBossTip.hidden = true;
      this.introBossTip.textContent = '';
      this.introNew.hidden = true;
      this.introGauntlet.hidden = true;
      this.introStars.hidden = false;
      this.introStars.textContent = `1 CLEAR · 2 ${formatScore(def.silver)} · 3 ${formatScore(def.gold)}${
        def.star3Time !== undefined ? ` · ★★★ ${def.star3Time.toFixed(1)} s` : ''
      }`;
      this.introPracticeLine.hidden = true;
      this.introMedals.hidden = true;
      this.introPracticeTargets.hidden = true;
      const bestPips = boss?.bestPips ?? 0;
      this.introBest.hidden = false;
      this.introBest.textContent =
        boss && bestPips > 0
          ? `BOSS BEST ${bestPips}/36`
          : boss?.first
            ? t('boss3.intro')
            : `BEST ${formatScore(best)}`;
      this.btnIntroPlay.textContent = 'PLAY';
      return;
    }
    this.introEyebrow.textContent = `LEVEL ${def.id}`;
    this.introTitle.textContent = bossLabel || def.name;
    const bossFlag = isBossLevelDef(def);
    this.introGoal.hidden = false;
    this.introGoal.textContent = `SURVIVE ${def.target} s`;
    this.introBoss.hidden = !bossFlag;
    this.introBossLabel.hidden = !bossFlag;
    this.introBossLabel.textContent = bossFlag ? lvString('lv.boss') : '';
    this.introBossSub.hidden = true;
    this.introBossSub.textContent = '';
    this.introBossTip.hidden = true;
    this.introBossTip.textContent = '';
    this.introStars.hidden = false;
    this.introBest.hidden = false;
    if (def.intro) {
      this.introNew.hidden = false;
      this.introNewTitle.textContent = def.intro.title;
      this.introNewLine.textContent = def.intro.line;
    } else {
      this.introNew.hidden = true;
    }
    this.introGauntlet.hidden = !def.gauntlet || Boolean(def.boss4) || Boolean(def.boss3);
    this.introGauntlet.textContent = def.gauntlet?.boss
      ? 'ENDS WITH A BOSS · LONG TELEGRAPHS'
      : 'ENDS WITH A GAUNTLET · 3 WAVES';
    this.introStars.textContent = `1 CLEAR · 2 ${formatScore(def.silver)} · 3 ${formatScore(def.gold)}${
      def.star3Time !== undefined ? ` · ★★★ ${def.star3Time.toFixed(1)} s` : ''
    }`;
    this.introPracticeLine.hidden = true;
    this.introMedals.hidden = true;
    this.introPracticeTargets.hidden = true;
    this.introBest.textContent = `BEST ${formatScore(best)}`;
    this.btnIntroPlay.textContent = 'PLAY';
    this.practiceIntroActive = false;
    this.setPracticeReviewAvailable(hasPracticeReview());
  }

  /** Fill the intro card for a boss practice replay. */
  showPracticeIntro(def: LevelDef, bestMs: number | null): void {
    const limits = medalThresholds(Math.round(def.target * 1000));
    const sec = t('practice.seconds', getLang());
    const bossName = bossPracticeEntry(def.id)?.name ?? def.bossSlot?.name ?? def.gauntlet?.boss ?? def.name;
    this.introEyebrow.textContent = t('practice.mode');
    this.introTitle.textContent = bossName;
    this.introGoal.textContent = `CAP ${def.target} s`;
    this.introNew.hidden = true;
    this.introBoss.hidden = true;
    this.introBossLabel.hidden = true;
    this.introBossSub.hidden = true;
    this.introBossTip.hidden = true;
    this.introGauntlet.hidden = true;
    this.introStars.hidden = true;
    this.introPracticeLine.hidden = false;
    this.introPracticeLine.textContent = t('practice.introLine');
    this.introMedals.hidden = false;
    this.introMedals.setAttribute('aria-label', t('practice.medals'));
    const labels = [t('medal.clear'), t('medal.fast'), t('medal.ace')];
    const times = [limits.clearMs, limits.fastMs, limits.aceMs];
    for (let i = 0; i < this.introMedalSlots.length; i++) {
      const slot = this.introMedalSlots[i];
      const label = slot.querySelector<HTMLElement>('.medal-slot__label');
      const time = slot.querySelector<HTMLElement>('.medal-slot__time');
      if (label) label.textContent = labels[i] ?? '';
      if (time) time.textContent = `${formatPracticeSeconds(times[i] ?? 0)} ${sec}`;
    }
    this.introPracticeTargets.hidden = false;
    this.introPracticeTargets.textContent = t('practice.targets')
      .replace('{fast}', String(Math.round(limits.fastMs / 1000)))
      .replace('{ace}', String(Math.round(limits.aceMs / 1000)));
    this.introBest.textContent =
      bestMs === null
        ? t('practice.noBest', getLang())
        : `${t('practice.best', getLang())} ${formatPracticeSeconds(bestMs)} ${sec}`;
    this.btnIntroPlay.textContent = t('practice.start');
    this.practiceIntroActive = true;
    this.setPracticeReviewAvailable(hasPracticeReview());
  }

  /** Fill the practice result card: time, live best, 3 medals and zero rewards. */
  showPracticeResult(
    def: LevelDef,
    timeMs: number,
    bestMs: number | null,
    medals: readonly PracticeMedal[],
    timeout: boolean,
    runId = '',
    score = 0,
    best = 0,
  ): void {
    this.cancelSequences();
    const sec = t('practice.seconds', getLang());
    const bossName = bossPracticeEntry(def.id)?.name ?? def.bossSlot?.name ?? def.gauntlet?.boss ?? def.name;
    this.practiceResultTitle.textContent = bossName;
    this.practiceResultTime.textContent = `${t('practice.time', getLang())} ${formatPracticeSeconds(timeMs)} ${sec}`;
    this.practiceResultBest.textContent =
      bestMs === null
        ? t('practice.noBest', getLang())
        : `${t('practice.best', getLang())} ${formatPracticeSeconds(bestMs)} ${sec}`;
    this.practiceResultMedalsLabel.textContent = t('practice.resultMedals');
    for (let i = 0; i < this.practiceResultMedalSlots.length; i++) {
      const slot = this.practiceResultMedalSlots[i];
      const medal = medals[i];
      slot.classList.toggle('is-on', Boolean(medal?.reached));
      const label = slot.querySelector<HTMLElement>('.medal-slot__label');
      if (label) label.textContent = i === 0 ? t('medal.clear') : i === 1 ? t('medal.fast') : t('medal.ace');
    }
    const reached = medalCount(medals);
    this.practiceResultMedalLine.textContent = reached === 0 ? t('practice.noMedal') : `${reached}/3`;
    this.practiceResultTimeout.hidden = !timeout;
    this.practiceResultTimeout.textContent = t('practice.timeout');
    this.practiceResultNoSparks.textContent = t('practice.noSparks');
    this.practiceResultNoStars.textContent = t('practice.noStars');
    this.practiceHint.textContent = t('practice.hint');
    this.btnPracticeRetry.textContent = t('practice.retry');
    this.btnPracticeBack.textContent = t('practice.back');
    this.practiceIntroActive = false;
    this.setPracticeReviewAvailable(hasPracticeReview());
    presentEndSummary({
      runId: runId || `practice:${def.id}:${formatPracticeSeconds(timeMs)}`,
      mode: 'practice',
      level: null,
      score,
      best,
      newBest: false,
      locale: getLang(),
    });
  }

  /** PASS L item 6: show/hide every Review last run entry from the stored run. */
  setPracticeReviewAvailable(available: boolean): void {
    this.practiceReviewAvailable = available;
    this.updatePracticeReviewButtons();
  }

  private updatePracticeReviewButtons(): void {
    const lang = getLang();
    const label = t('practice.review.button', lang);
    for (const btn of [
      this.btnPracticeReview,
      this.btnChainReview,
      this.btnLevelsPracticeReview,
      this.btnPracticeReviewIntro,
    ]) {
      btn.textContent = label;
    }
    this.btnPracticeReview.hidden = !this.practiceReviewAvailable;
    this.btnChainReview.hidden = !this.practiceReviewAvailable;
    this.levelsPracticeReview.hidden = !this.practiceReviewAvailable;
    this.btnLevelsPracticeReview.hidden = !this.practiceReviewAvailable;
    this.practiceReviewRow.hidden = !(this.practiceReviewAvailable && this.practiceIntroActive);
    this.btnPracticeReviewIntro.hidden = !(this.practiceReviewAvailable && this.practiceIntroActive);
  }

  private armPracticeReviewClear(): void {
    if (!this.practiceReviewAvailable || this.practiceClearArmed) return;
    this.practiceClearArmed = true;
    this.practiceReviewConfirmText.textContent = t('practice.review.confirm', getLang());
    this.practiceReviewConfirm.hidden = false;
    this.practiceReviewActions.hidden = true;
  }

  private resetPracticeReviewClear(): void {
    this.practiceClearArmed = false;
    this.practiceReviewConfirm.hidden = true;
    this.practiceReviewActions.hidden = false;
  }

  /** Static drawing at open only: no autoplay, no moving trail, no rAF loop. */
  private drawPracticeReviewCanvas(run: PracticeReviewRun | null): void {
    const canvas = this.practiceReviewCanvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';
    ctx.fillStyle = '#0B0F1A';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#1A2233';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i += 1) {
      const gx = Math.round((w * i) / 4) + 0.5;
      const gy = Math.round((h * i) / 4) + 0.5;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }
    if (!run) return;
    const pad = 26;
    const sx = (w - pad * 2) / 1000;
    const sy = (h - pad * 2) / 1000;
    const px = (x: number) => pad + x * sx;
    const py = (y: number) => pad + y * sy;
    const path = run.path;
    if (path.length > 0) {
      ctx.strokeStyle = '#2EE6D6';
      ctx.lineWidth = 4;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px(path[0][1]), py(path[0][2]));
      for (let i = 1; i < path.length; i += 1) {
        ctx.lineTo(px(path[i][1]), py(path[i][2]));
      }
      ctx.stroke();
      ctx.fillStyle = '#2EE6D6';
      ctx.beginPath();
      ctx.arc(px(path[0][1]), py(path[0][2]), 5, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const hit of run.hits) {
      const hx = px(hit.x);
      const hy = py(hit.y);
      ctx.fillStyle = '#FFD166';
      ctx.strokeStyle = '#0B0F1A';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(hx, hy, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#FFD166';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(hx - 4, hy);
      ctx.lineTo(hx + 4, hy);
      ctx.moveTo(hx, hy - 4);
      ctx.lineTo(hx, hy + 4);
      ctx.stroke();
    }
  }

  /** Fill the static practice review screen. Null shows the empty state. */
  showPracticeReview(run: PracticeReviewRun | null): void {
    const lang = getLang();
    this.resetPracticeReviewClear();
    this.setPracticeReviewAvailable(run !== null);
    this.screenPracticeReview.setAttribute('aria-label', t('practice.review.title', lang));
    this.practiceReviewTitle.textContent = t('practice.review.title', lang);
    this.practiceReviewLegendPath.textContent = t('practice.review.legendPath', lang);
    this.practiceReviewLegendHit.textContent = t('practice.review.legendHit', lang);
    this.btnPracticeReviewBack.textContent = t('practice.back', lang);
    this.btnPracticeReviewClear.textContent = t('practice.review.clear', lang);
    this.btnPracticeReviewClearConfirm.textContent = t('practice.review.clear', lang);
    this.btnPracticeReviewClearCancel.textContent = t('common.cancel', lang);
    this.practiceReviewConfirmText.textContent = t('practice.review.confirm', lang);
    this.practiceReviewEmpty.textContent = t('practice.review.empty', lang);
    this.practiceReviewCut.textContent = t('practice.review.cut', lang);
    this.practiceReviewHitList.replaceChildren();
    if (!run) {
      this.practiceReviewBody.hidden = true;
      this.practiceReviewEmpty.hidden = false;
      this.btnPracticeReviewClear.hidden = true;
      this.practiceReviewSr.textContent = t('practice.review.empty', lang);
      return;
    }
    this.practiceReviewBody.hidden = false;
    this.practiceReviewEmpty.hidden = true;
    this.btnPracticeReviewClear.hidden = false;
    this.practiceReviewTime.textContent = formatString(t('practice.review.time', lang), {
      time: formatReviewClock(run.timeMs),
    });
    this.practiceReviewHits.textContent = formatString(t('practice.review.hits', lang), {
      n: String(run.hits.length),
    });
    this.practiceReviewBest.textContent = formatString(t('practice.review.bestReach', lang), {
      n: String(run.bestReach),
    });
    this.practiceReviewCut.hidden = !run.cut;
    run.hits.forEach((hit, idx) => {
      const li = document.createElement('li');
      li.className = 'practice-review-hit';
      li.textContent = formatString(t('practice.review.hitAt', lang), {
        i: String(idx + 1),
        time: formatReviewClock(hit.t),
      });
      li.dataset.level = String(levelAtTime(run.segments, hit.t));
      this.practiceReviewHitList.appendChild(li);
    });
    this.practiceReviewSr.textContent = buildPracticeReviewSr(run, lang);
    this.drawPracticeReviewCanvas(run);
  }

  /** Fill the clear card and its run-end breakdown. The first clear of level 1 keeps one Next level button. */
  showClear(def: LevelDef, outcome: ClearOutcome, nextDef: LevelDef | null, timeSec = 0, runId = ''): void {
    this.cancelSequences();
    const lang = getLang();
    const firstRunClear = def.id === 1 && outcome.firstClear;
    this.screenClear.classList.toggle('is-first-clear', firstRunClear);
    this.clearFirstTag.hidden = !firstRunClear;
    this.clearFirstTag.textContent = t('first.clear.tag', lang);
    const bossLabel = def.bossSlot?.name ?? '';
    const clearSuffix = def.boss5
      ? ` · ${t('boss5.clear')}`
      : def.boss4
        ? ` · ${t('boss4.clear')}`
        : def.boss3
          ? ` · ${t('boss3.clear')}`
          : '';
    this.clearLevel.textContent = clearSuffix
      ? `LEVEL ${def.id} · ${bossLabel || def.name}${clearSuffix}`
      : `LEVEL ${def.id} · ${def.name}`;
    for (let i = 0; i < this.clearStars.length; i++) {
      this.clearStars[i].classList.toggle('is-on', i < outcome.stars);
    }
    this.clearScore.textContent = `SCORE ${formatScore(outcome.score)} · BEST ${formatScore(Math.max(outcome.previousBest, outcome.score))}${
      outcome.newBest ? ' · NEW BEST' : ''
    }`;
    this.clearUnlock.textContent = nextDef
      ? `UNLOCKED — NEXT LEVEL: ${nextDef.name}`
      : `ALL ${MAX_LEVEL} LEVELS CLEARED`;
    this.clearReward.textContent =
      outcome.rewardNew && outcome.reward ? `UNLOCKED — ${outcome.reward.label}` : '';
    const total = outcome.shards + outcome.dailyShards;
    this.clearShards.textContent = `+${formatScore(total)} SPARKS${
      outcome.dailyShards > 0 ? ` (includes daily +${outcome.dailyShards})` : ''
    }${total === 0 ? ' · NO NEW STARS' : ''}`;
    this.btnClearNext.hidden = !nextDef;
    this.btnClearNext.textContent = firstRunClear ? t('first.clear.next', lang) : 'NEXT LEVEL';
    this.clearCloseBtn.hidden = firstRunClear;
    this.btnClearReplay.hidden = firstRunClear;
    this.btnClearShare.hidden = firstRunClear;
    this.btnClearLevels.hidden = firstRunClear;
    if (firstRunClear) {
      this.clearReward.textContent = '';
      this.clearUnlock.textContent = '';
      this.clearScore.textContent = '';
      this.clearShards.textContent = `+${formatScore(total)} SPARKS`;
      this.clearStars.forEach((star) => star.classList.remove('is-on'));
    }
    if (!firstRunClear && outcome.rewardNew) this.audioCue();
    const clearCard = document.querySelector<HTMLElement>('.card--clear');
    const host = document.getElementById('run-end-clear');
    if (clearCard && host) {
      const model = runEndModel({
        mode: 'campaign',
        score: outcome.score,
        best: Math.max(outcome.previousBest, outcome.score),
        level: def.id,
        timeSec,
        isNewBest: outcome.newBest,
        stars: outcome.stars,
        sparks: outcome.shards + outcome.dailyShards,
      });
      renderRunBreakdown(host, model);
      clearCard.classList.add('has-run-end');
      this.btnClearNext.classList.remove('run-end__button');
      this.btnClearLevels.classList.remove('run-end__button');
      if (nextDef) {
        this.btnClearNext.hidden = false;
        this.btnClearNext.textContent = lang === 'zh' ? model.buttonLabelZh : model.buttonLabel;
        this.btnClearNext.classList.add('run-end__button');
      } else {
        this.btnClearNext.hidden = true;
        this.btnClearLevels.hidden = false;
        this.btnClearLevels.classList.add('run-end__button');
      }
    }
    presentEndSummary({
      runId: runId || `clear:${def.id}:${outcome.score}:${outcome.newBest ? '1' : '0'}`,
      mode: 'campaign',
      level: def.id,
      score: outcome.score,
      best: Math.max(outcome.previousBest, outcome.score),
      newBest: Boolean(outcome.newBest) && cardHasNewBestMarker(clearCard),
      locale: lang,
    });
  }

  private audioCue(): void {
    this.clearReward.classList.remove('is-pop');
    void this.clearReward.offsetWidth;
    this.clearReward.classList.add('is-pop');
  }

  /** Fill the fail card: time, score, saved best, daily sparks, gold shortfall and one tip. */
  showFail(
    def: LevelDef,
    time: number,
    score: number,
    best: number,
    dailyShards = 0,
    isNewBest = false,
    bossPips?: number,
    runId = '',
  ): void {
    this.cancelSequences();
    const summaryRunId = runId || `fail:${def.id}:${score}:${best}:${isNewBest ? '1' : '0'}`;
    const finishSummary = (): void => {
      presentEndSummary({
        runId: summaryRunId,
        mode: 'campaign',
        level: def.id,
        score,
        best,
        newBest: Boolean(isNewBest) && cardHasNewBestMarker(document.querySelector('.card--fail')),
        locale: getLang(),
      });
    };
    if (def.boss3) {
      const pips = Math.max(0, Math.min(36, Math.floor(bossPips ?? 0)));
      this.failLevel.textContent = `LEVEL ${def.id} · ${def.bossSlot?.name ?? t('boss3.name')} · ${pips}/36`;
      this.failScore.textContent = `SCORE ${formatScore(score)} · BEST ${formatScore(best)}`;
      this.failShards.textContent =
        dailyShards > 0 ? `+${formatScore(dailyShards)} SPARKS · DAILY BONUS` : '';
      this.failShort.textContent = '';
      this.failTip.textContent = t('boss3.crash');
      finishSummary();
      return;
    }
    if (def.boss5) {
      this.failLevel.textContent = `LEVEL ${def.id} · ${def.bossSlot?.name ?? t('boss5.name')} · ${bossPips ?? 0}/48`;
      this.failScore.textContent = `SCORE ${formatScore(score)} · BEST ${formatScore(best)}`;
      this.failShards.textContent =
        dailyShards > 0 ? `+${formatScore(dailyShards)} SPARKS · DAILY BONUS` : '';
      this.failShort.textContent = '';
      this.failTip.textContent = t('boss5.crash');
      finishSummary();
      return;
    }
    if (def.boss4) {
      const pips = Math.max(0, Math.min(45, Math.floor(bossPips ?? 0)));
      this.failLevel.textContent = `LEVEL ${def.id} · ${def.bossSlot?.name ?? t('boss4.name')} · ${pips}/45`;
      this.failScore.textContent = `SCORE ${formatScore(score)} · BEST ${formatScore(best)}`;
      this.failShards.textContent =
        dailyShards > 0 ? `+${formatScore(dailyShards)} SPARKS · DAILY BONUS` : '';
      this.failShort.textContent = '';
      this.failTip.textContent = t('boss4.crash');
      finishSummary();
      return;
    }
    const shown = Math.min(def.target, Math.max(0, Math.floor(time)));
    const bossLabel = def.bossSlot?.name ?? '';
    this.failLevel.textContent = bossLabel
      ? `LEVEL ${def.id} · ${bossLabel} · ${shown} s / ${def.target} s`
      : `LEVEL ${def.id} · ${shown} s / ${def.target} s`;
    this.failScore.textContent = `SCORE ${formatScore(score)} · BEST ${formatScore(best)}`;
    this.failShards.textContent =
      dailyShards > 0 ? `+${formatScore(dailyShards)} SPARKS · DAILY BONUS` : '';
    const short = Math.max(0, def.gold - score);
    this.failShort.textContent = short > 0 ? `${formatScore(short)} SHORT OF THE GOLD GOAL` : '';
    this.failTip.textContent = def.tip;
    const failCard = document.querySelector<HTMLElement>('.card--fail');
    const host = document.getElementById('run-end-fail');
    const retry = document.getElementById('btn-fail-retry') as HTMLButtonElement | null;
    if (failCard && host) {
      const model = runEndModel({
        mode: 'campaign',
        score,
        best,
        level: def.id,
        timeSec: time,
        isNewBest,
        stars: 0,
        sparks: dailyShards,
      });
      renderRunBreakdown(host, model);
      failCard.classList.add('has-run-end');
      if (retry) {
        retry.textContent = t('run.retry', getLang());
        retry.classList.add('run-end__button');
      }
    }
    finishSummary();
  }

  /** Show/hide the campaign progress HUD (or the live boss HUD). */
  setCampaignHud(active: boolean, def?: LevelDef | null, mode: 'campaign' | 'practice' = 'campaign'): void {
    const practice = mode === 'practice';
    const boss3 = Boolean(active && def?.boss3);
    const boss4 = Boolean(active && def?.boss4);
    const boss5 = Boolean(active && def?.boss5);
    const bossLabel = def?.bossSlot?.name ?? '';
    this.app.classList.toggle('is-boss3', boss3);
    this.app.classList.toggle('is-boss4', boss4);
    this.app.classList.toggle('is-boss5', boss5);
    if (boss3 && def) {
      this.campaignHudKey = '';
      this.campaignHud.hidden = true;
      this.campaignPips.hidden = true;
      this.campaignGauntletTag.hidden = true;
      this.campaignFill.style.width = '0%';
      this.campaignOrb.style.left = '0%';
      this.bossHud.hidden = false;
      this.bossName.textContent = bossLabel || t('boss3.name');
      this.bossPipCount = -1;
      this.bossPhaseShown = 0;
      this.bossBar.setAttribute('aria-valuemax', '36');
      this.bossBar.setAttribute('aria-valuenow', '36');
      this.bossPhase.textContent = `${t('boss3.phase').replace('{n}', '1')} · ${t('boss3.p1')}`;
      for (const pip of this.bossPips) pip.classList.remove('is-lost', 'is-earn');
      this.practiceChip.hidden = !practice;
      this.practiceChip.textContent = practice ? t('practice.tag') : '';
      return;
    }
    if (boss4 && def) {
      this.campaignHudKey = '';
      this.campaignHud.hidden = true;
      this.campaignPips.hidden = true;
      this.campaignGauntletTag.hidden = true;
      this.campaignFill.style.width = '0%';
      this.campaignOrb.style.left = '0%';
      this.bossHud.hidden = false;
      this.bossName.textContent = bossLabel || t('boss4.name');
      this.bossPipCount = -1;
      this.bossPhaseShown = 0;
      this.bossBar.setAttribute('aria-valuemax', '45');
      this.bossBar.setAttribute('aria-valuenow', '45');
      this.bossPhase.textContent = `${t('boss4.phase').replace('{n}', '1')} · ${t('boss4.p1')}`;
      for (const pip of this.bossPips) pip.classList.remove('is-lost', 'is-earn');
      this.practiceChip.hidden = !practice;
      this.practiceChip.textContent = practice ? t('practice.tag') : '';
      return;
    }
    if (boss5 && def) {
      if (this.campaignHudKey !== '') {
        this.campaignHudKey = '';
        this.campaignHud.hidden = true;
        this.campaignPips.hidden = true;
        this.campaignGauntletTag.hidden = true;
        this.campaignFill.style.width = '0%';
        this.campaignOrb.style.left = '0%';
      }
      this.resetBossHud();
      this.bossHud.hidden = false;
      this.bossName.textContent = bossLabel || t('boss5.name');
      this.practiceChip.hidden = !practice;
      this.practiceChip.textContent = practice ? t('practice.tag') : '';
      return;
    }
    this.bossHud.hidden = true;
    if (!active || !def) {
      if (this.campaignHudKey !== '') {
        this.campaignHudKey = '';
        this.campaignHud.hidden = true;
        this.campaignPips.hidden = true;
        this.campaignGauntletTag.hidden = true;
        this.practiceChip.hidden = true;
        this.campaignFill.style.width = '0%';
        this.campaignOrb.style.left = '0%';
      }
      return;
    }
    const key = `${mode}:${def.id}`;
    if (key === this.campaignHudKey) return;
    this.campaignHudKey = key;
    this.campaignHud.hidden = false;
    this.campaignLevelLabel.textContent = practice
      ? `${t('practice.tag')} · ${bossPracticeEntry(def.id)?.name ?? def.name}`
      : `LEVEL ${def.id} · ${def.name}`;
    const danger =
      def.id === MAX_LEVEL ? CAMPAIGN_SCORING.dangerSecondsFinal : CAMPAIGN_SCORING.dangerSeconds;
    this.campaignDanger.style.width = `${(clamp(danger / def.target, 0, 1) * 100).toFixed(2)}%`;
    this.campaignPips.hidden = practice || !def.gauntlet;
    this.practiceChip.hidden = !practice;
    this.practiceChip.textContent = practice ? t('practice.tag') : '';
    this.campaignGauntletTag.hidden = true;
    for (const pip of this.campaignPipEls) pip.classList.remove('is-on');
  }

  /** Reset the BOSS 05 HUD to a fresh 48-pip bar: 3 groups of 16 remaining pips. */
  private resetBossHud(): void {
    window.clearTimeout(this.bossPipTimer);
    window.clearTimeout(this.bossCoreTimer);
    this.bossPipCount = -1;
    this.bossPhaseIndex = 0;
    this.bossPhaseShown = 0;
    this.bossBar.setAttribute('aria-valuemax', '48');
    this.bossBar.setAttribute('aria-valuenow', '48');
    this.bossPhase.textContent = t('boss5.phase1');
    this.bossFinLeft.classList.remove('is-lit');
    this.bossFinRight.classList.remove('is-lit');
    this.bossCore.classList.remove('is-hit');
    for (const pip of this.bossPips) pip.classList.remove('is-lost', 'is-earn');
  }

  /** Update the boss HUD from the live engine snapshot (BOSS 05 48 pips or BOSS 04 45 pips). */
  updateBossHud(info: {
    active?: boolean;
    pips: number;
    phase: number;
    phasePips?: number;
    totalPips: number;
    finSide?: 'left' | 'right' | null;
  } | null): void {
    if (!info) return;
    if (this.app.classList.contains('is-boss3')) {
      const pips = Math.max(0, Math.min(36, Math.floor(info.pips)));
      if (pips !== this.bossPipCount) {
        this.bossPipCount = pips;
        for (let i = 0; i < this.bossPips.length; i++) {
          this.bossPips[i].classList.toggle('is-lost', i < pips);
        }
        this.bossBar.setAttribute('aria-valuemax', '36');
        this.bossBar.setAttribute('aria-valuenow', String(36 - pips));
      }
      const phase = Math.max(1, Math.min(3, Math.floor(info.phase) || 1));
      if (phase !== this.bossPhaseShown) {
        this.bossPhaseShown = phase;
        this.bossPhase.textContent = `${t('boss3.phase').replace('{n}', String(phase))} · ${t(`boss3.p${phase}`)}`;
      }
      return;
    }
    if (this.app.classList.contains('is-boss4')) {
      const pips = Math.max(0, Math.min(45, Math.floor(info.pips)));
      if (pips !== this.bossPipCount) {
        this.bossPipCount = pips;
        for (let i = 0; i < this.bossPips.length; i++) {
          this.bossPips[i].classList.toggle('is-lost', i < pips);
        }
        this.bossBar.setAttribute('aria-valuemax', '45');
        this.bossBar.setAttribute('aria-valuenow', String(45 - pips));
      }
      const phase = Math.max(1, Math.min(3, Math.floor(info.phase) || 1));
      if (phase !== this.bossPhaseShown) {
        this.bossPhaseShown = phase;
        this.bossPhase.textContent = `${t('boss4.phase').replace('{n}', String(phase))} · ${t(`boss4.p${phase}`)}`;
      }
      return;
    }
    if (info.active === false) return;
    const phase = clamp(info.phase, 0, 2);
    for (let i = 0; i < this.bossPips.length; i++) {
      this.bossPips[i].classList.toggle('is-lost', i < info.pips);
    }
    this.bossBar.setAttribute('aria-valuenow', String(Math.max(0, info.totalPips - info.pips)));
    if (phase !== this.bossPhaseIndex || this.bossPipCount < 0) {
      this.bossPhaseIndex = phase;
      this.bossPhase.textContent = t(`boss5.phase${phase + 1}`);
    }
    this.bossFinLeft.classList.toggle('is-lit', info.finSide === 'left');
    this.bossFinRight.classList.toggle('is-lit', info.finSide === 'right');
    if (info.pips > this.bossPipCount) {
      const earned = this.bossPipCount >= 0;
      this.bossPipCount = info.pips;
      if (earned) this.bossPipEarned(info.pips);
    }
  }

  /** Cap boss hit flashes at 3 per rolling second. */
  private allowBossFlash(): boolean {
    const now = performance.now();
    this.bossFlashTimes = this.bossFlashTimes.filter((t) => now - t < 1000);
    if (this.bossFlashTimes.length >= 3) return false;
    this.bossFlashTimes.push(now);
    return true;
  }

  /** One pip earned: 120 ms top-edge marker + core hit reaction (calm / Reduce Motion: none). */
  bossPipEarned(pips: number): void {
    const idx = Math.max(0, Math.min(this.bossPips.length - 1, pips - 1));
    if (this.reducedMotion || this.app.dataset.calm === 'true') return;
    if (!this.allowBossFlash()) return;
    window.clearTimeout(this.bossPipTimer);
    window.clearTimeout(this.bossCoreTimer);
    this.bossPips.forEach((p) => p.classList.remove('is-earn'));
    const pip = this.bossPips[idx];
    pip.classList.add('is-earn');
    this.bossPipTimer = window.setTimeout(() => pip.classList.remove('is-earn'), 120);
    this.bossCore.classList.remove('is-hit');
    void this.bossCore.offsetWidth;
    this.bossCore.classList.add('is-hit');
    this.bossCoreTimer = window.setTimeout(() => this.bossCore.classList.remove('is-hit'), 120);
  }

  /** BOSS 05 phase banner: 1.0 s with a 160 ms fade (Reduce Motion: instant). */
  showBossPhaseBanner(phase: number): void {
    const idx = clamp(phase, 1, 3);
    const el = this.campaignBanner;
    el.textContent = t(`boss5.phase${idx}`);
    el.classList.add('banner--boss');
    el.classList.remove('is-on');
    void el.offsetWidth;
    el.classList.add('is-on');
    window.clearTimeout(this.bannerTimer);
    this.bannerTimer = window.setTimeout(() => {
      el.classList.remove('is-on');
    }, 1000);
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

  /** Short center banner (LASER INCOMING, FAN INCOMING, MIRROR, SPEED ZONE, COLLAPSING GAP). */
  showBanner(text: string): void {
    if (!text) return;
    const el = this.campaignBanner;
    el.classList.remove('banner--boss');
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
    this.campaignBanner.classList.remove('is-on', 'banner--boss');
  }

  private setupReviveLabels(): void {
    const lang = getLang();
    for (const where of ['over', 'fail'] as const) {
      byId(`revive-${where}-title`).textContent = t('revive.title', lang);
      byId(`revive-${where}-cost`).textContent = t('revive.cost', lang);
      byId(`revive-${where}-label`).textContent = t('revive.reviving', lang);
      byId(`revive-${where}-cancel`).textContent = t('revive.cancel', lang);
    }
  }

  /** Show the paid revive button beside PLAY AGAIN / TRY AGAIN. */
  showReviveOffer(where: 'over' | 'fail'): void {
    const btn = byId<HTMLButtonElement>(`btn-revive-${where}`);
    btn.hidden = false;
    btn.disabled = false;
    byId(`revive-${where}-count`).hidden = true;
    byId(`revive-${where}-status`).hidden = true;
    const actions = btn.closest('.card__actions');
    actions?.classList.add('has-revive');
    actions?.classList.add('is-revive-visible');
  }

  /** Hide the offer and any countdown/status for this card. */
  hideRevive(where: 'over' | 'fail'): void {
    const btn = byId<HTMLButtonElement>(`btn-revive-${where}`);
    btn.hidden = true;
    btn.disabled = false;
    byId(`revive-${where}-count`).hidden = true;
    byId(`revive-${where}-status`).hidden = true;
    const actions = btn.closest('.card__actions');
    actions?.classList.remove('has-revive');
    actions?.classList.remove('is-revive-visible');
  }

  /** Plain countdown number plus a shrinking bar. Reduce Motion keeps a static bar. */
  showReviveCountdown(where: 'over' | 'fail', secondsLeft: number, progress: number, reducedMotion: boolean): void {
    const btn = byId<HTMLButtonElement>(`btn-revive-${where}`);
    btn.hidden = true;
    const actions = btn.closest('.card__actions');
    actions?.classList.remove('has-revive');
    actions?.classList.add('is-revive-visible');
    byId(`revive-${where}-count`).hidden = false;
    byId(`revive-${where}-status`).hidden = true;
    byId(`revive-${where}-num`).textContent = String(Math.max(1, Math.ceil(secondsLeft)));
    const fill = byId(`revive-${where}-fill`);
    fill.style.transition = reducedMotion ? 'none' : '';
    fill.style.transform = `scaleX(${reducedMotion ? 1 : Math.max(0, Math.min(1, progress))})`;
    byId(`revive-${where}-bar`).setAttribute('aria-valuenow', String(Math.max(1, Math.ceil(secondsLeft))));
  }

  /** Short status line, for example when the balance changed before the tap. */
  showReviveStatus(where: 'over' | 'fail', text: string): void {
    const status = byId(`revive-${where}-status`);
    status.textContent = text;
    status.hidden = text.length === 0;
    const actions = status.closest('.card__actions');
    if (actions) actions.classList.toggle('is-revive-visible', text.length > 0);
  }

  showGameOver(result: RunResult, runId = ''): void {
    this.cancelSequences();
    this.clearConfetti();
    cancelAnimationFrame(this.counterRaf);
    this.overCard.classList.toggle('is-record', result.isRecord);
    this.finalBest.textContent = formatScore(result.best);
    this.finalTime.textContent = formatTime(result.time);
    this.finalLevel.textContent = String(result.level);
    // SPEC B: static lines 1-5, never a count-up or fake gain.
    this.finalScore.textContent = formatScore(result.score);
    this.finalSparks.textContent = `+${formatScore(result.sparks)} SPARKS`;
    this.recordOver.textContent = '';
    this.finalSparksDetail.textContent = '';
    const host = document.getElementById('run-end-over');
    if (host) {
      const model = runEndModel({
        mode: 'infinite',
        score: result.score,
        best: result.best,
        level: result.level,
        timeSec: result.time,
        isNewBest: result.isRecord,
        sparks: result.sparks,
      });
      renderRunBreakdown(host, model);
      this.overCard.classList.add('has-run-end');
      const restart = document.getElementById('btn-restart');
      if (restart) {
        restart.textContent = getLang() === 'zh' ? model.buttonLabelZh : model.buttonLabel;
        restart.classList.add('run-end__button');
      }
    }
    presentEndSummary({
      runId: runId || `infinite:${result.score}:${result.best}:${result.isRecord ? '1' : '0'}`,
      mode: 'infinite',
      level: null,
      score: result.score,
      best: result.best,
      newBest: Boolean(result.isRecord) && cardHasNewBestMarker(this.overCard),
      locale: getLang(),
    });
  }

  /** Daily Challenge result: best today only; static in Reduce Motion and Calm Play. */
  showDailyResult(result: DailyChallengeResultView, runId = ''): void {
    this.cancelDailyResultRoll();
    const score = Math.max(0, Math.floor(result.score));
    this.dailyResultScore.dataset.final = String(score);
    const line = (host: HTMLElement, en: string, zh: string): void => {
      const enEl = document.createElement('span');
      enEl.className = 'i18n-en';
      enEl.textContent = en;
      const zhEl = document.createElement('span');
      zhEl.lang = 'zh-CN';
      zhEl.textContent = zh;
      host.replaceChildren(enEl, ' ', zhEl);
    };
    line(
      this.dailyResultBest,
      formatString(t('dc.best', 'en'), { n: result.best }),
      formatString(t('dc.best', 'zh'), { n: result.best }),
    );
    const triesEn = result.triesLeft > 0 ? formatString(t('dc.tries', 'en'), { n: result.triesLeft }) : t('dc.done', 'en');
    const triesZh = result.triesLeft > 0 ? formatString(t('dc.tries', 'zh'), { n: result.triesLeft }) : t('dc.done', 'zh');
    line(this.dailyResultTries, triesEn, triesZh);
    presentEndSummary({
      runId: runId || `daily:${score}:${result.best}:${result.triesLeft}`,
      mode: 'daily',
      level: null,
      score,
      best: result.best,
      newBest: false,
      locale: getLang(),
    });
    const playEn = result.triesLeft > 0 ? t('dc.play', 'en') : t('dc.done', 'en');
    const playZh = result.triesLeft > 0 ? t('dc.play', 'zh') : t('dc.done', 'zh');
    this.btnDailyResultPlay.disabled = result.triesLeft <= 0;
    const playEnEl = document.createElement('span');
    playEnEl.className = 'i18n-en';
    playEnEl.textContent = playEn;
    const playZhEl = document.createElement('span');
    playZhEl.lang = 'zh-CN';
    playZhEl.textContent = playZh;
    this.btnDailyResultPlay.replaceChildren(playEnEl, ' ', playZhEl);
    this.btnDailyResultPlay.setAttribute('aria-label', t('dc.play', getLang()));
    const still = this.reducedMotion || this.calm;
    if (still || score <= 0 || typeof requestAnimationFrame !== 'function') {
      this.dailyResultScore.textContent = formatScore(score);
      return;
    }
    this.dailyResultScore.textContent = formatScore(0);
    const start = performance.now();
    const duration = 550;
    const tick = (now: number): void => {
      const p = clamp((now - start) / duration, 0, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      this.dailyResultScore.textContent = formatScore(Math.round(score * eased));
      if (p < 1) {
        this.dailyResultRaf = requestAnimationFrame(tick);
      } else {
        this.dailyResultScore.textContent = formatScore(score);
        this.dailyResultRaf = 0;
      }
    };
    this.dailyResultRaf = requestAnimationFrame(tick);
  }

  private cancelDailyResultRoll(): void {
    if (this.dailyResultRaf) cancelAnimationFrame(this.dailyResultRaf);
    this.dailyResultRaf = 0;
  }

  clearGameOver(): void {
    cancelAnimationFrame(this.counterRaf);
    this.clearConfetti();
    this.overCard.classList.remove('is-record', 'has-run-end');
    this.finalScore.textContent = '0';
    this.finalSparks.textContent = '+0 SPARKS';
    this.finalSparksDetail.textContent = '';
    this.recordOver.textContent = '';
    this.finalLevel.textContent = '1';
    this.hideNamePrompt();
    this.overRank.textContent = '';
    this.overRank.hidden = true;
    setRetentionLine(this.overRival, null);
  }

  /** Inline name prompt on the game-over card (first score submit with an untyped name). */
  showNamePrompt(prefill = ''): void {
    this.overRank.hidden = true;
    this.overRank.textContent = '';
    setRetentionLine(this.overRival, null);
    this.overNameError.textContent = '';
    this.overNamePublic.textContent = t('name.public', getLang());
    this.overNameInput.value = prefill;
    this.overNameForm.hidden = false;
    setUpdateHold('name', true);
  }

  hideNamePrompt(): void {
    if (document.activeElement === this.overNameInput) this.overNameInput.blur();
    this.overNameForm.hidden = true;
    this.overNameError.textContent = '';
    setUpdateHold('name', false);
  }

  /** "RANK 12 · 340 TO TOP 10" line in the game-over slot. Empty hides it. */
  setOverRank(text: string): void {
    this.overRank.textContent = text;
    this.overRank.hidden = text.length === 0;
  }

  /** Bilingual rival line under the result rank; null hides it. */
  setOverRival(line: RetentionLine | null): void {
    setRetentionLine(this.overRival, line);
  }

  /** Cancel any running celebration cleanly: timers, classes and overlay nodes. */
  cancelSequences(): void {
    this.seqToken++;
    if (this.seqTimer) {
      window.clearTimeout(this.seqTimer);
      this.seqTimer = 0;
    }
    if (this.seqKind !== null && this.seqInfo) {
      this.lastSeq = { ...this.seqInfo, active: false, cleaned: true, cancelled: true };
    }
    this.seqKind = null;
    this.seqInfo = null;
    this.screenClear.classList.remove('is-seq');
    this.screenOver.classList.remove('is-seq');
    this.clearCard.classList.remove('is-seq');
    this.overCard.classList.remove('is-seq');
    this.fxLayer.replaceChildren();
  }

  private finishSequence(token: number): void {
    if (token !== this.seqToken || !this.seqInfo) return;
    this.lastSeq = { ...this.seqInfo, active: false, cleaned: true, cancelled: false };
    this.seqKind = null;
    this.seqInfo = null;
    this.seqTimer = 0;
    this.screenClear.classList.remove('is-seq');
    this.screenOver.classList.remove('is-seq');
    this.clearCard.classList.remove('is-seq');
    this.overCard.classList.remove('is-seq');
    this.fxLayer.replaceChildren();
  }

  private spawnFxRing(r0: number, r1: number, color: string, ms: number, isStatic: boolean): void {
    const el = document.createElement('i');
    el.className = 'fx-ring' + (isStatic ? ' is-static' : '');
    el.dataset.r0 = String(r0);
    el.dataset.r1 = String(r1);
    el.dataset.color = color;
    el.style.setProperty('--r1', `${r1}px`);
    el.style.setProperty('--s0', (r0 / Math.max(1, r1)).toFixed(4));
    el.style.setProperty('--c', color);
    el.style.setProperty('--ms', `${isStatic ? Math.min(240, ms) : ms}ms`);
    this.fxLayer.appendChild(el);
  }

  private spawnFxConfetti(count: number): void {
    const frag = document.createDocumentFragment();
    for (let i = 0; i < count; i++) {
      const el = document.createElement('i');
      el.className = 'fx-bit';
      const c = FX_COLORS[i % FX_COLORS.length];
      const w = 5 + Math.random() * 5;
      const angle = (i / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.5;
      const dist = 90 + Math.random() * 170;
      el.style.setProperty('--w', `${w.toFixed(1)}px`);
      el.style.setProperty('--h', `${(w * (0.6 + Math.random() * 0.8)).toFixed(1)}px`);
      el.style.setProperty('--c', c);
      el.style.setProperty('--dx', `${(Math.cos(angle) * dist).toFixed(1)}px`);
      el.style.setProperty('--dy', `${(Math.sin(angle) * dist * 0.82).toFixed(1)}px`);
      el.style.setProperty('--rot', `${Math.round((Math.random() * 2 - 1) * 480)}deg`);
      el.style.setProperty('--t', `${(0.28 + Math.random() * 0.10).toFixed(2)}s`);
      frag.appendChild(el);
    }
    this.fxLayer.appendChild(frag);
  }

  /** Clear sequence: 1250 ms (1500 ms for 3 stars), 250 ms dim, gold ring 36 -> 160, confetti. */
  playClearSequence(stars: number): void {
    this.cancelSequences();
    const still = this.reducedMotion || this.calm;
    const three = stars >= 3;
    const durationMs = three ? FEEL.clear.ms3 : FEEL.clear.ms;
    const small = Math.min(window.innerWidth, window.innerHeight) <= 480;
    const confetti = three
      ? small
        ? FEEL.clear.confetti3Mobile
        : FEEL.clear.confetti3Desktop
      : small
        ? FEEL.clear.confettiMobile
        : FEEL.clear.confettiDesktop;
    const token = ++this.seqToken;
    this.seqKind = 'clear';
    this.seqInfo = {
      kind: 'clear',
      durationMs,
      dimMs: FEEL.clear.dimMs,
      ringR0: FEEL.clear.ringR0,
      ringR1: FEEL.clear.ringR1,
      staticRing: still,
      stars,
      calm: this.calm,
      confetti: still ? 0 : confetti,
      pings: three ? 3 : 0,
      chord: three,
      startedAt: performance.now(),
      active: true,
    };
    this.screenClear.classList.add('is-seq');
    this.clearCard.classList.add('is-seq');
    this.spawnFxRing(
      FEEL.clear.ringR0,
      FEEL.clear.ringR1,
      '#FFD34D',
      still ? FEEL.clear.rmRingMs : FEEL.clear.ringMs,
      still,
    );
    if (!still) this.spawnFxConfetti(confetti);
    this.seqTimer = window.setTimeout(() => this.finishSequence(token), durationMs);
  }

  /** Game-over sequence: 1100 ms, 250 ms dim, panel fade, score roll, NEW BEST! badge. */
  playGameOverSequence(isRecord: boolean): void {
    this.cancelSequences();
    const still = this.reducedMotion || this.calm;
    const token = ++this.seqToken;
    this.seqKind = 'gameover';
    this.seqInfo = {
      kind: 'gameover',
      durationMs: FEEL.gameover.ms,
      dimMs: FEEL.gameover.dimMs,
      ringR0: FEEL.gameover.ringR0,
      ringR1: FEEL.gameover.ringR1,
      staticRing: still,
      calm: this.calm,
      isRecord,
      shards: this.calm ? 0 : FEEL.gameover.shards,
      freezeMs: this.calm ? 0 : FEEL.gameover.freezeMs,
      shake: this.calm ? 0 : FEEL.gameover.shake,
      scoreRoll: !still,
      panelFade: true,
      startedAt: performance.now(),
      active: true,
    };
    this.screenOver.classList.add('is-seq');
    this.overCard.classList.add('is-seq');
    this.seqTimer = window.setTimeout(() => this.finishSequence(token), FEEL.gameover.ms);
  }

  /** Debug snapshot of the feel layer UI state (sequences, FX layer, chip, icon). */
  juiceState(): Record<string, unknown> {
    const chip = this.comboChip;
    const label = chip.querySelector('.combo-chip__label');
    const pips = Array.from(chip.querySelectorAll<HTMLElement>('.combo-chip__pips i'));
    const rect = chip.getBoundingClientRect();
    return {
      seqKind: this.seqKind,
      seqActive: this.seqKind !== null,
      seq: this.seqInfo ? { ...this.seqInfo } : null,
      lastSeq: this.lastSeq ? { ...this.lastSeq } : null,
      clearSeqClass: this.screenClear.classList.contains('is-seq'),
      clearCardSeqClass: this.clearCard.classList.contains('is-seq'),
      overSeqClass: this.screenOver.classList.contains('is-seq'),
      overCardSeqClass: this.overCard.classList.contains('is-seq'),
      clearDimClass: this.screenClear.classList.contains('is-seq'),
      overDimClass: this.screenOver.classList.contains('is-seq'),
      fxChildren: this.fxLayer.children.length,
      fxRings: Array.from(this.fxLayer.querySelectorAll<HTMLElement>('.fx-ring')).map((el) => ({
        r0: Number(el.dataset.r0),
        r1: Number(el.dataset.r1),
        color: el.dataset.color,
        isStatic: el.classList.contains('is-static'),
      })),
      fxBits: this.fxLayer.querySelectorAll('.fx-bit').length,
      fxShards: this.fxLayer.querySelectorAll('.fx-shard').length,
      combo: {
        value: this.comboValue,
        tier: this.comboTierValue,
        on: chip.classList.contains('is-on'),
        label: label ? label.textContent ?? '' : '',
        pips: pips.length,
        pipsLit: pips.filter((i) => i.classList.contains('is-on')).length,
        width: Math.round(rect.width * 100) / 100,
        height: Math.round(rect.height * 100) / 100,
        parent: chip.parentElement ? chip.parentElement.className : '',
        tierAttr: chip.dataset.tier ?? '',
      },
      hudNewBest: this.hudNewBest.classList.contains('is-on'),
      powerPop: { on: this.powerPop.classList.contains('is-on'), kind: this.powerPop.dataset.kind ?? '', hasIcon: Boolean(this.powerPop.querySelector('svg path, svg circle')) },
      recordBadgeVisible: this.getComputedStyleVisible('record-badge'),
    };
  }

  private getComputedStyleVisible(id: string): boolean {
    const el = document.getElementById(id);
    if (!el) return false;
    const cs = window.getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && el.getBoundingClientRect().height > 0;
  }

  /** Confetti burst of 40 coloured pieces for a new record (legacy helper, unused by the new sequences). */
  confetti(): void {
    this.clearConfetti();
    if (this.reducedMotion || this.calm) return;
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
    this.confettiTimer = window.setTimeout(() => this.clearConfetti(), 400);
  }

  private clearConfetti(): void {
    window.clearTimeout(this.confettiTimer);
    this.confettiBox.replaceChildren();
  }
}
