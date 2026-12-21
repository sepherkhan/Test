/**
 * Game controller: owns the screen state machine, the animation loop, input wiring,
 * audio, persistence (best score, sound, sparks, skins, theme) and the UI.
 * Simulation lives in GameEngine, drawing in Renderer.
 */

import { haptic as fireHaptic } from '../haptics';
import { installAudioUnlock } from './audioUnlock';
import { initTapHaptics, type TapHapticsController } from '../ui/tapHaptics';
import { getLang, initLang, reloadLang, setLang, type Locale } from '../i18n';
import { AchievementsUI } from '../ui/achievements';
import { BadgesUI } from '../ui/badges';
import { DailyUI } from '../ui/daily';
import { SeasonUI } from '../ui/season';
import { readSeasonHistory } from './seasonHistory';
import {
  claimSeasonMissionBadge,
  recordSeasonMissionCampaignClear,
  seasonMissionView,
  syncSeasonMissions,
} from './seasonMissions';
import { BoardUI } from '../ui/board';
import { DuelUI } from '../ui/duel';
import { DuelLobbyUI } from '../ui/duelLobby';
import { DuelResultUI } from '../ui/duelResult';
import { duelRematchCountdownLabel, duelResultFromQuickState } from '../ui/duelResultState';
import { DuelPowerHudUI } from '../ui/duelPowerHud';
import { QuickMatchUI } from '../ui/quickMatch';
import { LootUI } from '../ui/loot';
import { CollectionUI, readCalmPlayEnabled } from '../ui/collection';
import { QuickApiError, QuickClient, QuickPoller, type QuickMatchJson, type QuickResponse } from '../net/quickClient';
import { RoomApiError, RoomClient, roomErrorKey, type RoomBotTier, type RoomJson } from '../net/roomClient';
import {
  isRecentRoomLookupValid,
  readRecentRooms,
  rememberRecentRoomEntry,
  setRecentRoomName,
} from './recentRooms';
import type { DuelPowerStateJson } from '../net/duelPowerState';
import { LobbyRequestLock, ROOM_BOT_WAIT_MS } from '../ui/duelLobbyState';
import { initialQuickState, quickReducer, type QuickState } from '../ui/quickState';
import { QUICK, duelPowerupSchedule, normalizeUsername, validateName } from '../../hosting/leaderboard-rules.js';
import {
  advanceDuelBotToStep,
  botRunSummary,
  createDuelBotRun,
  normalizeBotTier,
  type DuelBotRun,
} from './duelBot';
import { OnboardingUI } from '../ui/onboarding';
import { CalmTourUI, type CalmTourFinishReason } from '../ui/calmTour';
import { isCalmTourDone, markCalmTourDone, shouldShowCalmTour } from './calmTour';
import { NameActions } from '../ui/nameActions';
import { NameDialog } from '../ui/nameDialog';
import { installNameInputKeyboard } from '../ui/keyboardInset';
import {
  clearNamePromptMark,
  consumeInvalidNamePrompt,
  ugcText,
  validationErrorKey,
} from '../ugcNames';
import { NewsUI, readCalmPlayMode, readNewsLocale } from '../ui/news';
import { SettingsUI, type SettingsView } from '../ui/settings';
import { ShopUI, type ShopState } from '../ui/shop';
import { UI } from '../ui/ui';
import { setUpdateHold } from '../pwa/updatePrompt';
import { announce, clearAnnouncement, destroyA11yForTests, focusElement, initA11y, refreshA11yLabels, showA11yErrorAlert } from '../ui/a11y';
import { setRetentionLine, showNearWinLine, updateHomeNextUnlock, updateHomeStreak } from '../ui/retention';
import { getAchievement, type AchievementDef, type AchievementId } from './achievements';
import { AudioEngine, type AudioDebugStats } from './audio';
import { BADGES, getBadge, isWave4BadgeId, type BadgeId } from './badges';
import { markBoss3IntroSeen, readBoss3Best, readBoss3IntroSeen, recordBoss3Best } from './boss3';
import { markBoss4IntroSeen, readBoss4Best, readBoss4IntroSeen, recordBoss4Best } from './boss4';
import {
  bossPracticeEntry,
  isPracticeBoss,
  medalThresholds,
  medalsForTime,
  readBossBestMs,
  type PracticeMedal,
} from './bossPractice';
import {
  bossChainPool,
  CHAIN_COUNTDOWN_MS,
  recordChainCounters,
  type ChainBoss,
} from './bossChain';
import {
  clearPracticeReview,
  hasPracticeReview,
  PracticeReviewRecorder,
  readPracticeReview,
  savePracticeReview,
  type PracticeReviewRun,
} from './practiceReview';
import { DIFFICULTY, JUICE, PLAYER, STORAGE_KEYS, TUNING, WORLD_HEIGHT } from './config';
import {
  applyDisplayOptions,
  normalizeTextSize,
  writeStoredContrast,
  writeStoredTextSize,
  type TextSize,
} from './displayOptions';
import { LOW_FX_KEY, LOW_FX_LIMITS, readStoredLowFx, writeStoredLowFx } from './lowFx';
import { CanvasHealthWatchdog, releaseCanvas } from './canvasRecovery';
import { glowCache } from './glowCache';
import { recordError } from './errorLog';
import { DRAG_SCALE_KEY, normalizeDragScale, readDragScale, writeDragScale, type DragScale } from './dragTuning';
import { hubDateKey, mondayWeekKey, mondayWeekKeyAt, msToNextHubDay, type DailyHubClaimId } from './daily';
import {
  canShowBackupReminder,
  dismissBackupReminder,
  markBackupReminderDone,
  markBackupReminderShown,
  readBackupReminder,
  recordBackupCrateOpened,
  recordBackupFinishedRunDay as recordBackupRunDay,
  type BackupReminderState,
} from './backupReminder';
import { QUIET_HUB_KEY, QUIET_HUB_READ_KEYS, quietHubVisibility, readQuietHub, writeQuietHub } from './quietHub';
import { readWeeklyRecap, weeklyRecapText } from './weeklyRecap';
import { seasonInfo } from './season';
import { readSeasonClaimsMap } from './seasonHistory';
import {
  addQuestDodge,
  claimQuest,
  msToNextQuestDay,
  peekQuestState,
  peekQuestView,
  questHubView,
  recordQuestRunEnd,
  resetQuestState,
  syncQuests,
  type QuestId,
} from './quests';
import {
  claimWeeklyGoalAndPay,
  recordWeeklyBoss,
  recordWeeklyQuestDay,
  recordWeeklyRun,
  syncWeeklyGoal,
  weeklyGoalWeekKey,
} from './weeklyGoal';
import {
  claimWeeklyMissionAndPay,
  recordWeeklyMissionClear,
  recordWeeklyMissionDailyChallenge,
  recordWeeklyMissionStars,
  syncWeeklyMissions,
  weeklyMissionWeekKey,
  type WeeklyMissionId,
} from './weeklyMissions';
import {
  DUEL_TARGET_MAX,
  DUEL_TARGET_MIN,
  buildDuelLink,
  decodeDuelCode,
  duelSeconds,
  encodeDuelCode,
  encodeDuelRaw,
} from './duelCode';
import {
  DUEL,
  createDuelState,
  duelSnapshot,
  duelView,
  simulateDuelCap,
  simulateDuelOffline,
  stepDuel,
  type DuelInput,
  type DuelPowerStep,
  type DuelRole,
  type DuelSimState,
} from './duelSim';
import { GameEngine, type EngineJuiceSnapshot } from './engine';
import { InputController } from './input';
import {
  DEFAULT_BOARD_FILTER,
  createLeaderboard,
  rankLine,
  type BoardFilter,
  type BoardSnapshot,
  type BoardSource,
  type SubmitOutcome,
} from './leaderboard';
import { clamp, smoothFactor } from './math';
import {
  countSession,
  ensureInstallHint,
  hasOldSave,
  readInstallNote,
  readSeenIntro,
  writeInstallHint,
  writeInstallNote,
  writeSeenIntro,
} from './meta';
import { isStandaloneMode } from '../pwa/installHint';
import { TAB_SAVE_NOTICE_HELP_ID, TAB_SAVE_NOTICE_SESSION } from '../pwa/tabSaveNotice';
import {
  FIRST_RUN_KEYS,
  ONBOARDING_LEVEL,
  RUN_END_TAP_GUARD_MS,
  TUTORIAL_BEATS,
  TUTORIAL_HOLD_MS,
  defaultName,
  detectControlMode,
  hasSeenIntro,
  initFirstRunKeys,
  isDefaultName,
  isTutorialActive,
  isTutorialDone,
  markTutorialActive,
  markTutorialDone,
  readControlMode,
  readTutorialBeat,
  saveStoredName,
  saveTutorialBeat,
  type ControlMode,
} from './firstRun';
import { NEWS_SEEN_VALUE, canShowNews, markNewsSeen, readNewsSeen } from './news';
import { Renderer } from './renderer';
import type { ObstacleKind } from './types';
import { PerfProbe } from './perfProbe';
import { clearUnlockLine, rivalLine, sparkChimeApplies, type RetentionLine } from './retention';
import {
  createQuickRun,
  quickRunScore,
  quickRunTMs,
  stepQuickRun,
  type QuickRun,
} from './quickRun';
import { CRATE_SKINS, COLLECTION_SOURCE_COUNTS, COLLECTION_SKINS, crateSkins, getSkin, isSkinId, SKINS, type CrateId } from './skins';
import { CRATES, CRATE_SECRET_IDS, isCrateId } from './crates';
import { claimCrateMilestone, loadCrateMilestones, writeCratePaid } from './crateMilestones';
import { SharePreviewUI } from '../share/sharePreview';
import type { ShareCardData } from '../share/shareCard';
import { ResultSaveUI, type ResultSaveId } from '../share/resultSaveUI';
import type { ResultImageInput } from '../share/resultImage';
import { readShareHideName } from '../share/shareBits';
import { CRATE_BUNDLES, DUPLICATE_REFUND, LOOT_COST, LOOT_ODDS, LOOT_TEN_COST, type CrateBundleCount, type LootOpenResult } from './loot';
import { dateKey, isSaveStorageKey, SaveStore, type RunCommitResult, type SaveState } from './save';
import { infiniteMultiplierFor, infiniteSpeedFor, intervalFor, levelInfo, speedFor } from './spawner';
import { allowedPatternsAtTime, modifierForTime, stepFactorForTime, stepForTime } from './infinitePatterns';
import {
  DAILY_CHALLENGE_CAP_MS,
  buildDailyPatternPlan,
  consumeDailyChallengeTry,
  creditWeeklyGoalRun,
  dailyChallengeCardView,
  dailyChallengeResultView,
  dailyChallengeSeed,
  dailyChallengeSpeedFor,
  getWeeklyGoalRunCredits,
  loadDailyChallenge,
  localDateKey,
  persistDailyChallenge,
  recordDailyChallengeBest,
  type DailyChallengeCardView,
  type DailyChallengeEnd,
  type DailyChallengeResultView,
  type DailyChallengeState,
} from './dailyChallenge';
import {
  formatNextDailyChallengeTime,
  isDailyChallengeReady,
  isDailyReminderDue,
  markDailyReminderSeen,
  readDailyReminder,
  readDailyReminderSeen,
  writeDailyReminder,
} from './dailyReminder';
import { readBool, readString, writeBool, writeString } from './storage';
import {
  homeContinueSub,
  homeContinueTitle,
  readHomeContinueRaw,
  resolveHomeContinue,
  writeCampaignContinue,
  writeModeContinue,
} from './homeContinue';
import { markBoss5IntroSeen, readBoss5Best, readBoss5IntroSeen, recordBoss5Best } from './boss5';
import { TapGuard } from './tapGuard';
import { canOfferRevive, ReviveFlow, REVIVE_COST } from './revive';
import { appendRunHistory, type RunHistoryMode } from './runHistory';
import { formatString, t } from './strings';
import {
  recordInfiniteModifierRun,
  recordLevelSelectRun,
  recordPracticeFinish,
} from './wave5bCounters';
import { getTheme, isThemeId } from './themes';
import {
  readBgTheme,
  unlockedBgThemes,
  writeBgTheme,
  type BgThemeId,
} from './backgroundThemes';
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
  starsForScore,
  themeRewardKey,
  type LevelDef,
} from './levels';
import { halfwayPracticeAvailable, halfwayTimeSeconds } from './halfwayPractice';
import type { GameEvent, GameScreen, PowerKind, PowerSlot, SparksBreakdown } from './types';

const COUNTDOWN_STEP = TUNING.resumeCountdown / 3;
/** Index 2 = 3 steps left, index 1 = 2 steps left, index 0 = 1 step left. */
const COUNTDOWN_LABELS = ['1', '2', '3'];

export interface DebugState {
  screen: GameScreen;
  onboarding: { phase: string; beat: number; active: boolean };
  calmTour: { open: boolean; card: number; done: boolean };
  mode: string;
  time: number;
  score: number;
  best: number;
  level: number;
  shieldTime: number;
  shieldCharges: number;
  ready: number;
  worldW: number;
  playerX: number;
  playerY: number;
  playerR: number;
  targetX: number;
  dragScale: number;
  dragging: boolean;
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
  dodges: number;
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
  patternStep: number;
  patternStepFactor: number;
  patternModifier: string;
  patternAllowed: Array<'slowTide' | 'softStep' | 'drift' | 'twinGap' | 'softEcho'>;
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
  boardRows: Array<{ rank: number; username: string; score: number; level: number; steady: boolean }>;
  boardPool: number;
  boardMe: { rank: number; score: number; next: { rank: number; gap: number } | null } | null;
  boardHasRemote: boolean;
  boardRateRemainingMs: number;
  boardLastSubmit: { ok: boolean; reason?: string; source?: string; score?: number; rank?: number; best?: number } | null;
  overRank: string;
  // Save state and run commit.
        save: SaveState;
  saveStored: SaveState;
  dailyChallenge: {
    active: boolean;
    dateKey: string;
    seed: number;
    triesUsed: number;
    triesLeft: number;
    best: number;
    done: boolean;
    capMs: number;
    run: {
      dateKey: string;
      seed: number;
      tryNumber: number;
      bestAtStart: number;
      ended: boolean;
      score: number;
      reason: DailyChallengeEnd | null;
    } | null;
    result: DailyChallengeResultView | null;
    weeklyGoalRuns: number;
    planPreview: Array<{ atMs: number; patternId: string; partIndex: number; gap: number; speed: number }>;
    engineDailyMode: boolean;
    engineSeed: number | null;
  };
  saveHealth: {
    issue: string;
    campaignIssue: string;
    recoveredFromBackup: boolean;
    campaignRecoveredFromBackup: boolean;
    newerVersion: number | null;
    campaignNewerVersion: number | null;
  };
  runCommitted: boolean;
  runResult: RunCommitResult | null;
  revive: { phase: string; used: boolean; where: 'over' | 'fail' | null };
  today: string;
  backupReminder: BackupReminderState & { visible: boolean };
  dailyReminder: {
    enabled: boolean;
    ready: boolean;
    due: boolean;
    seen: string;
    nextTime: string;
    visible: boolean;
    noteVisible: boolean;
  };
  quests: {
    day: string;
    hi: string;
    prog: { run: number; dodge: number; level: number };
    claims: string[];
    runId: string;
    qDays: number;
    qBest: number;
    streak: { current: number; best: number; days: number };
    view: ReturnType<typeof questHubView>;
  };
  shopReturn: string;
  loot: {
    odds: Record<string, number>;
    refunds: Record<string, number>;
    cost: number;
    tenCost: number;
    bundles: Array<{ count: number; price: number }>;
    balance: number;
    owned: number;
    total: number;
    crate: string;
    lastCrate: string | null;
    crates: Array<{ id: string; name: string; owned: number; total: number; secret: string }>;
    lastSpent: number;
    lastRefund: number;
    lastBadgeSparks: number;
    lastMilestoneSparks: number;
    lastResults: Array<{ skinId: string; crate: string | null; tier: string; duplicate: boolean; refund: number }>;
  };
  collection: {
    tiles: number;
    drawnTiles: number;
    drawCalls: number;
    liveAnimated: number;
    visibleTiles: number;
    scrollPaused: boolean;
    reduceMotion: boolean;
    tier: string;
    ownedOnly: boolean;
    sort: string;
    visibleCount: number;
    search: string;
    crate: string;
    filter: string;
    rarity: string;
    ownedFilter: string;
    matched: number;
    showing: number;
    page: number;
    pageSize: number;
    crateSheetOpen: boolean;
    detailOpen: boolean;
    detailAnimated: boolean;
    milestones: number;
    milestonePaid: number;
    crateTiles: number;
    sources: Record<string, number>;
  };
  // Campaign state.
  campaign: CampaignState;
  levelSelect: Record<string, unknown>;
  campaignStored: CampaignState;
  campaignSummary: CampaignSummary;
  nextLevel: number | null;
  activeLevel: number;
  practice: {
    active: boolean;
    halfway: boolean;
    halfwaySeconds: number;
    level: number;
    capMs: number;
    bestMs: number | null;
    medals: number;
    timeout: boolean;
    lastMs: number;
  };
  practiceReview: {
    available: boolean;
    stored: PracticeReviewRun | null;
  };
  chain: {
    active: boolean;
    countdown: boolean;
    pool: Array<{ level: number; name: string }>;
    index: number;
    defeated: number;
    total: number;
    currentLevel: number;
    countdownMs: number;
    audioSuppressed: boolean;
    result: { defeated: number; total: number; cleared: boolean; failedAt: string; failedLevel: number; reason: string } | null;
  };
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
    boss3: boolean;
    boss4: boolean;
    boss5: boolean;
    bossSlot: string | null;
    gauntlet: { window: number; calm: number; speed: number; start: number; entries: number; lastSpawn: number; clearBy: number; boss: string | null } | null;
  } | null;
  gauntlet: { start: number; window: number; calm: number; wave: number; active: boolean; done: boolean; cleared: boolean; fired: number; entries: number; boss: string | null } | null;
  mechs: unknown;
  banner: string;
  lastOutcome: ClearOutcome | null;
  onLevelClearHook: boolean;
  reducedMotion: boolean;
  calm: boolean;
  systemReducedMotion: boolean;
  calmPlay: boolean;
  softerFx: boolean;
  stillBg: boolean;
  stillBgEffective: boolean;
  steadyField: boolean;
  mute: boolean;
  runSteady: boolean;
  run: { steady: boolean };
  holdSlow: boolean;
  shakeScale: number;
  moveSpeed: number;
  audioVolume: number;
  runStars: number;
  lowFx: boolean;
  lowFxInfo: {
    enabled: boolean;
    engine: boolean;
    renderer: boolean;
    particleCap: number;
    particleCount: number;
    particleHardCap: number;
    trailCap: number;
    ambientCap: number;
    ambientCount: number;
    maxDrawCalls: number;
    frameDrawCalls: number;
  };
  bgTheme: BgThemeId;
  bgThemeApplied: BgThemeId;
  bgThemeOffset: number;
  bgThemesUnlocked: BgThemeId[];
  ghostPasses: number;
  shieldUsedThisRun: boolean;
  settingsReturn: GameScreen;
  juice: EngineJuiceSnapshot;
  juiceUi: Record<string, unknown>;
  audio: AudioDebugStats;
  duel: {
    active: boolean;
    view: string;
    role: DuelRole | null;
    seed: number;
    targetCs: number | null;
    code: string | null;
    link: string;
    linkLength: number;
    centis: number;
    time: number;
    mode: string;
    step: number;
    countdownRemainingMs: number;
    running: boolean;
    actionLockRemainingMs: number;
    lastCopied: string;
    shareCalls: number;
    shareSupported: boolean;
    outcome: string | null;
    myCs: number;
    lastTargetCs: number;
    maxReached: boolean;
    playerX: number;
    playerY: number;
    hazards: Array<{ id: number; kind: string; x: number; y: number; w: number; h: number; vx: number; vy: number }>;
    field: { x: number; y: number; w: number; h: number; band: { x: number; y: number; w: number; h: number } };
    ui: Record<string, unknown>;
  };
  seasonIndex: number;
  seasonDaysLeft: number;
  seasonResetNotice: boolean;
  seasonId: number;
  seasonPhase: string;
  seasonTitleEn: string;
  seasonTitleZh: string;
  seasonPoints: number;
  lobby: Record<string, unknown>;
  quick: {
    active: boolean;
    view: string;
    matchId: string | null;
    status: string | null;
    seed: number;
    tMs: number;
    score: number;
    localScore: number;
    localTMs: number;
    rivalScore: number;
    searchingElapsedMs: number;
    timedOut: boolean;
    lookingAgain: boolean;
    outcome: string | null;
    rematchClosed: boolean;
    countdown: string | null;
    playerId: string;
    clockOffsetMs: number;
    poller: Record<string, unknown>;
    bot: boolean;
    runFinished: boolean;
    runMode: string;
    field: { x: number; y: number; w: number; h: number; band: { x: number; y: number; w: number; h: number } };
    ui: Record<string, unknown>;
  };
}

export class Game {
  private screen: GameScreen = 'menu';
  private endRunId = '';
  private endRunSeq = 0;
  private readonly app: HTMLElement;
  private readonly engine: GameEngine;
  private readonly renderer: Renderer;
  private readonly canvasWatchdog: CanvasHealthWatchdog;
  private screenReloadedChip: HTMLElement | null = null;
  private screenReloadedTimer = 0;
  private canvasDrawErrorLogged = false;
  private readonly ui: UI;
  private readonly onboardingUI: OnboardingUI;
  private readonly calmTourUI: CalmTourUI;
  private firstRunGuideShown = false;
  private onboardingActive = false;
  private controlMode: ControlMode = 'touch';
  private usernameExplicit = false;
  private tutorialBeat = 0;
  private tutorialHold = 0;
  private tutorialBeatStartX = 0;
  private runEndedAt = 0;
  private readonly newsUI: NewsUI;
  private newsSeen = '';
  private newsBootReady = true;
  private readonly shop: ShopUI;
  private readonly board = createLeaderboard();
  private readonly boardUI: BoardUI;
  private readonly settingsUI: SettingsUI;
  private readonly achievementsUI: AchievementsUI;
  private readonly badgesUI: BadgesUI;
  private readonly dailyUI: DailyUI;
  private readonly seasonUI: SeasonUI;
  private seasonReturn: 'menu' | 'daily' = 'menu';
  private readonly duelUI: DuelUI;
  private readonly duelLobbyUI: DuelLobbyUI;
  private readonly roomClient: RoomClient;
  private readonly quickUI: QuickMatchUI;
  private readonly duelResultUI: DuelResultUI;
  private readonly duelPowerUI: DuelPowerHudUI;
  private readonly quickClient: QuickClient;
  private readonly quickPoller: QuickPoller;
  private readonly input: InputController;
  private readonly audio = new AudioEngine();
  private stopAudioUnlock: (() => void) | null = null;
  private readonly abort = new AbortController();
  private readonly perf = new PerfProbe();

  private best = 0;
  private reducedMotion = false;
  private calm = false;
  private systemReducedMotion = false;
  private calmPlay = false;
  private softerFx = false;
  private stillBg = false;
  private steadyField = false;
  private mute = false;
  private runSteady = false;
  private readonly motionQuery: MediaQueryList;
  private hapticsOn = true;
  private tapHaptics: TapHapticsController | null = null;
  private settingsReturn: 'menu' | 'paused' | 'gameover' = 'menu';
  // Achievement tracking for the current run.
  private runStars = 0;
  private shieldUsedThisRun = false;
  private redlineChecked = false;
  private marathonChecked = false;
  private checkingShardSaver = false;
  /** True while a progress reset writes the cleared save, so 500+ kept sparks do not instantly re-unlock. */
  private suppressShardCheck = false;
  /** Pending read-back timers for achievement unlocks before paying/toasting. */
  private readonly achievementTimers = new Set<number>();

  private coins = 0;
  private owned: Set<string> = new Set<string>([SKINS[0].id]);
  private selectedSkinId: string = SKINS[0].id;
  private themeId: string = getTheme(null).id;
  private bgThemeId: BgThemeId = 'default';
  private bgThemeApplied: BgThemeId = 'default';
  /** PASS K item 6: low-end visual effects; stored only in nd.set.lowFx. */
  private lowFx = false;
  private lastSparks = 0;
  private lastBreakdown: SparksBreakdown = { score: 0, smash: 0, best: 0, daily: 0 };
  /** True once the live score has passed the stored best in this run. */
  private bestPassed = false;
  private newBestFxShown = false;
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
  /** Effective valid name used for submits and highlights ('' while invalid). */
  private username = '';
  /** Raw saved nickname; invalid old names stay stored and are only shown as Player. */
  private usernameRaw = '';
  private readonly nameActions: NameActions;
  private readonly nameDialog: NameDialog;
  private boardFilter: BoardFilter = DEFAULT_BOARD_FILTER;
  private boardReturn: 'menu' | 'gameover' = 'menu';
  private boardSeq = 0;
  private boardSnapshot: BoardSnapshot | null = null;
  /** One submit per run: set on the first submit attempt for the current run. */
  private runSubmitted = false;
  private lastRun: { score: number; level: number; durationMs: number; steady?: boolean } | null = null;
  private overRankText = '';
  private rivalLine: RetentionLine | null = null;
  private lastSubmitOutcome: SubmitOutcome | null = null;

  // Save and run commit.
  private readonly save: SaveStore;
  private readonly campaignStore: CampaignStore;
  /** First-launch card and install hint metadata. */
  private launchPending = false;
  private sessionCount = 0;
  private tabSessionCount = 0;
  private installHintState = 0;
  /** True when the player already had save data before this launch. */
  private readonly hadSaveAtLaunch: boolean;
  /** True after the standalone Home Screen save note is dismissed once. */
  private installNoteSeen = false;
  /** Paid crate milestone ids, mirrored in localStorage `nd.st.cratePaid`. */
  private cratePaid: Set<CrateId> = new Set();
  /** Suppress the +SPARKS line for resets, DEV cheats and external merges. */
  private suppressSparksGain = false;
  /** Hard suppression also mutes achievement rewards scheduled during load/reset/DEV. */
  private hardSuppressSparksGain = false;
  /** Result-screen buttons ignore taps for the first 150 ms. */
  private resultGuardUntil = 0;
  private readonly lootTapGuard = new TapGuard();
  private readonly buyTapGuard = new TapGuard();
  private readonly equipTapGuard = new TapGuard();
  private readonly reviveTapGuard = new TapGuard();
  private readonly reviveFlow = new ReviveFlow();
  private reviveWhere: 'over' | 'fail' | null = null;
  private reviveRaf = 0;
  private shopReturn: 'menu' | 'paused' | 'gameover' = 'menu';
  private readonly lootUI: LootUI;
  private readonly collectionUI: CollectionUI;
  private readonly shareUI: SharePreviewUI;
  private readonly resultSaveUI: ResultSaveUI;
  private collectionReturn: 'menu' | 'shop' | 'loot' = 'shop';
  private lastLoot: LootOpenResult | null = null;
  private lootCrate: CrateId = 'spaceship';
  private lastLootCrate: CrateId | null = null;
  // Campaign run state.
  private activeLevel: LevelDef | null = null;
  private pendingLevel = 1;
  private practiceMode = false;
  private practiceHalfway = false;
  private introFromLevelSelect = false;
  private practiceLast = { level: 0, timeMs: 0, medals: [] as PracticeMedal[], timeout: false };
  // PASS L item 6: in-memory recorder for the active practice run (never saved on abort/quit).
  private practiceReviewRecorder: PracticeReviewRecorder | null = null;
  private practiceReviewReturn: 'practice-result' | 'chain-result' | 'intro' | 'levels' = 'levels';
  private chainElapsedMs = 0;
  // Boss Chain Practice state (client-only, no rewards).
  private chainMode = false;
  private chainPool: ChainBoss[] = [];
  private chainIndex = 0;
  private chainDefeated = 0;
  private chainTimer = 0;
  private chainResult: { defeated: number; total: number; cleared: boolean; failedAt: string; failedLevel: number; reason: string } | null = null;
  private fieldFixed = false;
  private campaignBest = 0;
  /** Public hook for the next pass: called after a campaign level is cleared and saved. */
  onLevelClear: ((level: number, stars: number) => void) | null = null;
  private lastOutcome: ClearOutcome | null = null;
  /** Real campaign fail result for the result-card SHARE CARD button. */
  private lastFail: { level: number; score: number; best: number; newBest: boolean } | null = null;
  /** True once the current run's best, sparks, daily and submit are committed (at death). */
  private runCommitted = false;
  private runResult: RunCommitResult | null = null;
  /** First-death commit, kept so a revived run can commit its final score once. */
  private revivePreviousResult: RunCommitResult | null = null;
  private reviveFinalCommitted = false;
  /** One run-count/badge note per run, even after a revive. */
  private runNoted = false;
  /** One local run-history entry per finished run. */
  private runHistoryAdded = false;
  /** True once the current campaign run took a hit (shield smash or death); 0-hit clears only. */
  private runTookHit = false;
  /** Next live Infinite survival-time stat checkpoint (every 30 s alive). */
  private infiniteTimeNext = 30;
  /** True while a run started with board.startRunTicket() is waiting for its result screen. */
  private ticketRunPending = false;
  private ticketArmSeq = 0;
  /** Wave 3: hazards dodged already sent to the save in this run (so commits send a delta). */
  private runDodgesReported = 0;
  /** Wave 3: this run used a run ticket at any point (survives a revive). */
  private runTicketUsed = false;
  /** Debug only: overrides the date key used for the daily bonus. */
  private todayOverride: string | null = null;
  private dailyReminderOpenForDay = '';
  /** Pass E Daily Challenge Run: active flag and the current try record. */
  private dailyChallengeMode = false;
  private dailyChallengeRun: {
    dateKey: string;
    seed: number;
    tryNumber: number;
    bestAtStart: number;
    ended: boolean;
    score: number;
    reason: DailyChallengeEnd | null;
  } | null = null;
  private dailyChallengeResult: DailyChallengeResultView | null = null;
  private seasonNowOverride: number | null = null;
  /** Daily Hub: one quiet wake-up at the next UTC+8 or local midnight while the screen is open. */
  private dailyBoundaryTimer = 0;
  /** Quiet Daily Hub: true after Daily Hub opens once in this launch. */
  private quietHubRevealed = false;
  /** Daily quests: id of the current solo run, used to block double counting. */
  private questRunId = '';
  private questRunSeq = 0;

  private raf = 0;
  private lastNow = 0;
  private destroyed = false;
  private layoutQueued = false;
  private autoResumeAfterHide = false;
  private autoResumeDuelAfterHide = false;

  // 1v1 duel state (link challenge; never touches save, best, sparks, board or campaign).
  private duelSim: DuelSimState | null = null;
  private duelRole: DuelRole | null = null;
  private duelSeed = 0;
  private duelTargetCs: number | null = null;
  private duelCode: string | null = null;
  private duelLink = '';
  private duelAccumulator = 0;
  private duelCountdownLeftMs = 0;
  private duelCountdownIndex = -1;
  private duelGoLeft = 0;
  private duelRunning = false;
  private duelActionLockUntil = 0;
  private duelLockTimer = 0;
  private duelBeatenShown = false;
  private duelBeatenUntil = 0;
  private duelLastOutcome: 'setter' | 'win' | 'loss' | 'draw' | null = null;
  private duelLastMyCs = 0;
  private duelLastTargetCs = 0;
  private duelLastCopied = '';
  private duelNextSeed: number | null = null;
  private duelShareCalls = 0;
  private duelField = {
    x: 0,
    y: 0,
    w: 1000,
    h: 1000,
    band: { x: 0, y: 0, w: 1000, h: 1000 },
  };
  private lastCssW = 0;
  private lastCssH = 0;

  // QUICK MATCH state (live 1v1; never touches save, best, sparks, board or campaign).
  private quickState: QuickState = { ...initialQuickState };
  private quickRun: QuickRun | null = null;
  private quickField = {
    x: 0,
    y: 0,
    w: 1000,
    h: 1000,
    band: { x: 0, y: 0, w: 1000, h: 1000 },
  };
  private quickJoining = false;
  private quickJoinSeq = 0;
  private quickGoLeft = 0;
  private quickProgressAt = 0;
  private quickLastProgressTMs = 0;
  private quickProgressInFlight = false;
  private quickResultSending = false;
  private quickResultSubmitted = false;
  private quickResultRetryTimer = 0;
  private quickResultSoundKey = '';
  private quickBotRun: DuelBotRun | null = null;
  private quickBotStarted = false;
  private quickRoomBot = false;
  private quickBotOut = false;
  private quickRoomBotResultPending: { score: number; tMs: number } | null = null;
  private quickRoomBotResultSending = false;
  private quickRoomBotResultSubmitted = false;
  private quickRoomCode = '';
  private quickRoomRematchStarting = false;
  private quickRoomRematchClosed = false;
  private readonly roomRematchLock = new LobbyRequestLock();
  private quickCountdownActive = false;
  private quickCountdownLabel = '';
  private quickTimedOutCancelSeq = 0;

  // DUEL POWER-UP state (live room duel only; server timestamps, no local timer).
  private duelPowerMatchId = '';
  private duelPowerState: DuelPowerStateJson | null = null;
  private duelPowerPollTimer = 0;
  private duelPowerWaitTimer = 0;
  private duelPowerPollSeq = 0;
  private duelPowerPolling = false;
  private duelPowerUsing = false;
  private duelPowerUseSeq = 0;
  private duelPowerBlinkLocal: Record<number, number> = {};

  // DUEL LOBBY state (live 4-character room; never saved to history).
  private duelLobbyRoom: RoomJson | null = null;
  private duelLobbyCode = '';
  private duelInviteName = '';
  private duelLobbyPollTimer = 0;
  private duelLobbyPollSeq = 0;
  private duelLobbyPolling = false;
  private duelLobbyEnteringRace = false;
  private readonly lobbyOpLock = new LobbyRequestLock();
  private readonly lobbyBotLock = new LobbyRequestLock();
  private readonly lobbyTierLock = new LobbyRequestLock();
  private readonly lobbyStartLock = new LobbyRequestLock();
  private readonly lobbyLeaveLock = new LobbyRequestLock();

  private readonly safeProbe: HTMLElement;
  private observer: ResizeObserver | null = null;

  constructor(options: { waitForUpdateCheck?: boolean } = {}) {
    // Apply the saved language before any screen text is written.
    initLang();
    const hadOldSave = hasOldSave();
    this.hadSaveAtLaunch = hadOldSave;
    this.save = new SaveStore();
    const bootLang = getLang();
    if (this.save.current.lang !== bootLang) this.save.setLang(bootLang);
    this.campaignStore = new CampaignStore();
    this.sessionCount = countSession();
    // Count browser-tab sessions in the save only. The installed app is exempt from the 7-day cap.
    this.tabSessionCount = isStandaloneMode() ? this.save.current.tabSessions : this.save.noteTabSession();
    this.installHintState = ensureInstallHint();
    this.installNoteSeen = readInstallNote();
    this.launchPending = !readSeenIntro(hadOldSave);
    this.newsBootReady = !options.waitForUpdateCheck;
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
    initA11y();

    this.motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.systemReducedMotion = this.motionQuery.matches;
    this.reducedMotion = this.systemReducedMotion;
    this.renderer = new Renderer(canvas, this.reducedMotion);
    this.lowFx = readStoredLowFx();
    this.bgThemeId = readBgTheme();
    const bootUnlocked = unlockedBgThemes(this.save.current, this.campaignStore.current);
    this.bgThemeApplied = bootUnlocked.includes(this.bgThemeId) ? this.bgThemeId : 'default';
    this.renderer.setBgTheme(this.bgThemeApplied);
    this.app.dataset.bgTheme = this.bgThemeId;
    this.app.dataset.bgThemeActive = this.bgThemeApplied;
    this.engine = new GameEngine({
      onEvent: (event) => this.handleEvent(event),
      reducedMotion: this.reducedMotion,
    });

    this.showTouchPadsIfNeeded();

    this.input = new InputController(canvas, leftBtn, rightBtn, {
      onPauseToggle: () => this.handlePauseKey(),
      onSpaceToggle: () => this.handleSpaceKey(),
      onConfirm: () => this.confirm(),
      onGesture: () => this.audio.unlock(),
      onTouchDetected: () => this.enableTouchPads(),
    });

    this.canvasWatchdog = new CanvasHealthWatchdog({
      onRecover: () => this.recoverGameCanvas(),
      log: (message) => this.logCanvasRecovery(message),
    });
    this.screenReloadedChip = document.getElementById('screen-reloaded-chip');

    this.ui = new UI({
      onLaunchStart: () => this.finishLaunch(),
      onInstallAdd: () => this.installAdd(),
      onInstallLater: () => this.installLater(),
      onInstallNoteDismiss: () => this.installNoteDismiss(),
      onTabSaveNoticeLink: () => this.openTabSaveNoticeHelp(),
      onStart: () => this.startRun(),
      onHomePlay: () => this.startHomePlay(),
      onHomeContinue: () => this.openHomeContinue(),
      onInfiniteStart: () => this.startInfiniteFromSetup(),
      onInfiniteBack: () => this.closeInfiniteSetup(),
      onLangToggle: () => this.toggleLanguage(),
      onPause: () => this.pause(),
      onResume: () => this.resume(),
      onRestart: () => this.restartFromCard(),
      onRestartPause: () => this.restartFromPause(),
      onMenu: () => this.goToMenu(),
      onQuit: () => this.quitFromPause(),
      onSoundToggle: () => this.toggleSound(),
      onShop: () => this.openShop(),
      onBoard: (from) => this.openBoard(from),
      onNameSave: (raw) => this.saveNameFromOver(raw),
      onNameSkip: () => this.skipName(),
      onCampaign: () => this.openCampaign(),
      onDuel: () => this.onDuelMenu(),
      onQuick: () => this.onQuickMenu(),
      onLevels: () => this.levelButton(),
      onSettings: () => this.openSettings(),
      onAchievements: () => this.openAchievements(),
      onBadges: () => this.openBadges(),
      onDaily: () => this.openDailyHub(),
      onSeason: (from) => this.openSeason(from),
      onLevelPick: (level) => this.pickLevel(level),
      onHalfwayPick: (level) => this.pickHalfwayPractice(level),
      onPracticePick: (level) => this.pickPractice(level),
      onPracticeRetry: () => this.retryPractice(),
      onPracticeBack: () => this.openLevels(),
      onPracticeReview: (from) => this.openPracticeReview(from),
      onPracticeReviewBack: () => this.closePracticeReview(),
      onPracticeReviewClear: () => this.clearPracticeReviewFromScreen(),
      onChainStart: () => this.startBossChain(),
      onChainRetry: () => this.retryBossChain(),
      onChainBack: () => this.chainBackToLevels(),
      onIntroPlay: () => {
        if (this.practiceMode) this.startPracticeLevel(this.pendingLevel);
        else this.startFromIntro();
      },
      onIntroBack: () => this.openLevels('restore'),
      onClearNext: () => this.nextFromClear(),
      onClearReplay: () => this.replayLevel(),
      onClearLevels: () => this.openLevels('run'),
      onFailRetry: () => this.replayLevel(),
      onFailLevels: () => this.openLevels('run'),
      onRevive: (where) => this.startRevive(where),
      onReviveCancel: () => this.cancelRevive('cancel'),
      onDailyResultPlay: () => this.retryDailyChallenge(),
      onDailyResultBack: () => this.leaveDailyResult(),
    });

    this.onboardingUI = new OnboardingUI({
      onSkip: () => this.skipOnboarding(),
    });

    this.calmTourUI = new CalmTourUI({
      onStart: () => this.finishCalmTour('start'),
      onSkip: () => this.finishCalmTour('skip'),
    });

    this.newsUI = new NewsUI({
      onDismiss: () => this.dismissNewsCard(),
    });
    this.newsSeen = readNewsSeen();

    this.shop = new ShopUI({
      onClose: () => this.closeShop(),
      onPreview: (skinId) => this.previewSkin(skinId),
      onBuy: (skinId) => this.buySkin(skinId),
      onEquip: (skinId) => this.equipSkin(skinId),
      onTheme: (themeId) => this.selectTheme(themeId),
    });

    this.lootUI = new LootUI({
      onClose: () => this.closeLoot(),
      onOpen: (count, crate) => this.openLootBox(crate, count),
      onOpenBundle: (count, crate) => this.openLootBundle(crate, count),
      onCrate: (crate) => this.selectLootCrate(crate),
      onCollection: () => this.openCollection('loot'),
      onSound: (name) => this.audio.play(name),
      onHaptic: (ms) => this.haptic(ms),
    });
    this.collectionUI = new CollectionUI({
      onClose: () => this.closeCollection(),
      onEquip: (skinId) => this.equipBoxSkin(skinId),
      onClaimCrate: (crateId) => this.claimCrateMilestone(crateId),
      onSound: (name) => this.audio.play(name),
    });
    document.getElementById('btn-shop-loot')?.addEventListener('click', () => this.openLoot());
    document.getElementById('btn-shop-collection')?.addEventListener('click', () => this.openCollection('shop'));
    document.getElementById('btn-collection')?.addEventListener('click', () => this.openCollection('menu'));
    document.getElementById('btn-daily-reminder-open')?.addEventListener('click', () => this.onDailyReminderOpen());
    document.getElementById('btn-daily-reminder-notnow')?.addEventListener('click', () => this.onDailyReminderNotNow());
    document.getElementById('btn-bk-got')?.addEventListener('click', () => this.onBackupReminderAction('got'));
    document.getElementById('btn-bk-later')?.addEventListener('click', () => this.onBackupReminderAction('later'));
    document.getElementById('btn-bk-never')?.addEventListener('click', () => this.onBackupReminderAction('never'));
    document.getElementById('btn-bk-export')?.addEventListener('click', () => this.openBackupExportFromReminder());
    this.shareUI = new SharePreviewUI();
    this.resultSaveUI = new ResultSaveUI({
      getLocale: () => getLang(),
      getResult: (id) => this.resultSaveData(id),
    });
    const wireShare = (id: string, open: () => void): void => {
      document.getElementById(id)?.addEventListener('click', (event) => {
        event.preventDefault();
        open();
      });
    };
    wireShare('btn-clear-share', () => this.openShareFromClear());
    wireShare('btn-fail-share', () => this.openShareFromFail());
    wireShare('btn-over-share', () => this.openShareFromGameOver());
    wireShare('btn-shop-share', () => this.openShareFromPreview(this.shop.previewSkinId));
    wireShare('btn-loot-share', () => this.openShareFromPreview(this.selectedSkinId));
    wireShare('btn-collection-share', () => this.openShareFromPreview(this.collectionUI.detailSkinId));

    this.nameActions = new NameActions({
      ownName: () => this.username,
      onBlocked: () => {
        this.boardUI.refreshBlocked();
        this.quickUI.refreshOpponentLabels();
      },
    });
    this.nameDialog = new NameDialog({
      onSave: (name) => this.saveRenamedName(name),
    });
    this.boardUI = new BoardUI({
      onClose: () => this.closeBoard(),
      onFilter: (filter) => this.setBoardFilter(filter),
      onRetry: () => {
        if (this.screen === 'leaderboard') void this.refreshBoard();
      },
      onMenu: (target) => this.nameActions.openMenu(target),
      onRename: () => this.openNameDialog(),
    });

    this.settingsUI = new SettingsUI({
      onBack: () => this.closeSettings(),
      onVolSfx: (value) => this.changeVolSfx(value),
      onVolMusic: (value) => this.changeVolMusic(value),
      onMute: (on) => this.changeMute(on),
      onLang: (lang) => this.changeLang(lang),
      onCalmPlay: (on) => this.changeCalmPlay(on),
      onCalmSofter: (on) => this.changeCalmPart('softer', on),
      onCalmNoBg: (on) => this.changeCalmPart('nobg', on),
      onCalmSteady: (on) => this.changeCalmPart('steady', on),
      onTextSize: (size) => this.changeTextSize(size),
      onContrast: (on) => this.changeContrast(on),
      onLowFx: (on) => this.changeLowFx(on),
      onQuietHub: (on) => this.changeQuietHub(on),
      onReminder: (on) => this.changeReminder(on),
      onOneThumb: (on) => this.changeOneThumb(on),
      onDragScale: (scale) => this.changeDragScale(scale),
      onBgTheme: (id) => this.changeBgTheme(id),
      onName: (raw) => this.saveNameFromSettings(raw),
      onReset: (full) => this.resetProgress(full),
      onDataChanged: () => this.refreshAfterDevAction(),
      onBackupDone: () => this.backupReminderDone(),
      onBackupRestored: () => this.applyRestoredBackup(),
    });
    this.audio.setOnAudioDead(() => this.applySettings());
    this.achievementsUI = new AchievementsUI(() => this.closeAchievements());
    this.badgesUI = new BadgesUI(
      () => this.closeBadges(),
      (id) => this.claimWave5Badge(id),
    );
    this.dailyUI = new DailyUI({
      onClaim: (id) => this.claimDaily(id),
      onQuestClaim: (id) => this.claimDailyQuest(id),
      onWeeklyClaim: () => this.claimWeeklyGoal(),
      onWeeklyMissionClaim: (id) => this.claimWeeklyMission(id),
      onGo: () => this.startDailyChallenge(),
      onBack: () => this.closeDailyHub(),
      onDailyChallengeStart: () => this.startDailyChallengeRun(),
    });
    this.seasonUI = new SeasonUI({
      onClaim: (tier, seasonId) => this.claimSeasonTier(tier, seasonId),
      onBack: () => this.closeSeason(),
      onClaimMission: (seasonId) => this.claimSeasonMission(seasonId),
    });
    this.quickUI = new QuickMatchUI({
      onCancel: () => this.quickOnCancel(),
      onBot: () => this.quickStartBotRun(),
      onRetry: () => this.quickRetrySearch(),
      onBack: () => this.quickBackToMenu(),
      onReady: () => this.quickOnReady(),
      onLeaveWait: () => this.quickLeaveWait(),
      onRematch: () => this.quickOnRematch(),
      onResultMenu: () => this.quickResultMenu(),
      onRematchMenu: () => this.quickResultMenu(),
      onMenu: (target) => this.nameActions.openMenu(target),
    });
    this.duelResultUI = new DuelResultUI({
      onRematch: () => this.duelResultRematch(),
      onBack: () => this.quickResultMenu(),
    });
    this.duelPowerUI = new DuelPowerHudUI({
      onUse: () => void this.duelPowerUse(),
    });
    this.quickClient = new QuickClient();
    this.quickPoller = new QuickPoller({
      client: this.quickClient,
      onResult: (res) => this.handleQuickResponse(res),
      onError: (err) => this.handleQuickPollError(err),
    });
    this.roomClient = new RoomClient();
    this.duelLobbyUI = new DuelLobbyUI({
      onBack: () => this.duelToMenu(),
      onCreate: () => void this.lobbyCreate(),
      onJoin: (code) => void this.lobbyJoin(code),
      onEdit: () => undefined,
      onLeave: () => this.lobbyLeave(),
      onBot: () => void this.lobbyAddBot(),
      onTier: (tier) => void this.lobbySetTier(tier),
      onStart: () => void this.lobbyStart(),
      onLookupRecent: (code) => this.lookupRecentRoom(code),
      onNewRoom: (name) => {
        this.duelInviteName = name.trim();
      },
    });
    this.duelUI = new DuelUI({
      onBack: () => this.duelToMenu(),
      onStartMine: () => this.startDuelRun('setter', this.freshDuelSeed()),
      onOpenCode: (text) => this.openDuelCode(text),
      onCopyLink: () => this.copyDuelLink(),
      onShare: () => this.shareDuel(),
      onTryOnIpad: () => this.tryDuelOnIpad(),
      onNewField: () => this.startDuelRun('setter', this.freshDuelSeed()),
      onChallengeStart: () => this.startDuelChallenge(),
      onMyOwnDuel: () => {
        this.audio.play('click');
        this.openDuelStart(true);
      },
      onSendBack: () => this.sendDuelBack(),
      onCopyResult: () => this.copyDuelResult(),
      onPlaySolo: () => this.playSoloFromDuel(),
      onRetry: () => this.retryDuel(),
      onBadBack: () => this.duelToMenu(),
      onPause: () => this.pauseDuel(),
      onResume: () => this.resumeDuel(),
      onGiveUp: () => this.giveUpDuel(),
    });
    this.usernameRaw = readString(STORAGE_KEYS.username, '');
    this.initFirstRunState();
    this.setNameRequiredBanner(consumeInvalidNamePrompt(this.usernameRaw));
    const requiredBtn = document.getElementById('btn-name-required');
    requiredBtn?.addEventListener('click', (event) => {
      event.preventDefault();
      this.openNameDialog();
    });

    // OSS Q7: light ticks for primary buttons. Uses the existing haptics + mute
    // preference (no new setting); platforms without support stay untouched.
    this.tapHaptics = initTapHaptics({ enabled: this.hapticsOn && !this.mute });

    // One versioned save object (migrates the old individual keys on first load).
    this.suppressSparksGain = true;
    this.hardSuppressSparksGain = true;
    let badgeLoad;
    try {
      // Season Track: initialize old saves, reset on the first open of a new season.
      this.save.openSeason(this.seasonNow());
      this.applySave(this.save.current, true);
      this.applyCampaignRewards();
      // Seasonal mission chain: reconcile the current season baseline (no SPARKS paid).
      this.syncSeasonMissionsNow();
      // Daily quests: reset on a new local day and pay reached unclaimed quests once.
      const questBoot = syncQuests(this.todayKey());
      if (questBoot.payout > 0) {
        this.save.earnSparks(questBoot.payout);
        this.applySave(this.save.current, true);
      }
      // Crate Milestones: old saves with a full crate are marked paid at +0 SPARKS.
      this.cratePaid = loadCrateMilestones(this.owned);
      // Weekly personal goal: reconcile the UTC+8 week key quietly, no payout on boot.
      syncWeeklyGoal(this.weeklyGoalKeyNow());
      // Weekly missions: same UTC+8 week key; old progress resets quietly, no payout.
      syncWeeklyMissions(this.weeklyMissionKeyNow());
      // Badges: one-time old-save + provable wave-2 backfill. No SPARKS at migration for old badges.
      badgeLoad = this.save.syncBadges(this.campaignStore.current, this.todayKey());
      this.applySave(this.save.current, true, false);
    } finally {
      this.suppressSparksGain = false;
      this.hardSuppressSparksGain = false;
    }
    if (badgeLoad.backfill) {
      // Wave-4 backfill: one calm summary toast instead of one toast per backfilled badge.
      const eventNewly = badgeLoad.newly.filter((id) => !isWave4BadgeId(id));
      this.reportBadgeAwards(eventNewly);
      this.ui.showBadgeBackfillSummary(badgeLoad.backfill.count, badgeLoad.backfill.sparks);
    } else {
      this.reportBadgeAwards(badgeLoad.newly);
    }
    this.ui.clearSparksGain();
    this.refreshCampaignUI();

    this.layout();
    this.screen = 'menu';
    const deepDuel = typeof window !== 'undefined' && window.location.hash.startsWith('#d/');
    const showLaunch = this.launchPending && !deepDuel;
    if (showLaunch) this.screen = 'launch';
    this.ui.setState(this.screen);
    this.ui.setControlMode(this.controlMode);
    this.attachEvents();
    this.handleDuelBootRoute();
    if (showLaunch && this.screen === 'launch') {
      return;
    }
    this.openCalmTourIfNeeded();
    this.resumeTutorialIfNeeded();
    this.maybeShowInstallBanner();
    this.maybeShowNews();
    this.maybeShowBackupReminder();
    this.maybeShowTabSaveNotice();
  }

  /** First launch Start: remember it, save, and open the menu even when storage fails. */
  private finishLaunch(): void {
    if (this.screen !== 'launch') return;
    writeSeenIntro();
    try {
      this.save.setOnboarded();
      this.applySave(this.save.current);
    } catch {
      /* A blocked save must never keep the player on the launch card. */
    }
    this.screen = 'menu';
    this.ui.setState('menu');
    this.openCalmTourIfNeeded();
    this.maybeShowInstallBanner();
    this.maybeShowNews();
    this.maybeShowBackupReminder();
    this.maybeShowTabSaveNotice();
  }

  /** P6: one-time home banner after the second launch, never in standalone mode. */
  private maybeShowInstallBanner(): void {
    if (this.screen !== 'menu') return;
    if (isStandaloneMode()) {
      // Q15: honest note on first launch inside the installed app with no save yet.
      if (!this.hadSaveAtLaunch && !this.installNoteSeen) this.ui.showInstallSaveNote();
      return;
    }
    if (this.sessionCount < 2) return;
    if (this.installHintState !== 0) return;
    this.ui.showInstallBanner();
  }

  private installNoteDismiss(): void {
    if (this.screen !== 'menu') return;
    this.installNoteSeen = true;
    writeInstallNote();
    this.ui.hideInstallSaveNote();
  }

  /**
   * One calm browser-tab notice after the third tab session. Never shown in standalone.
   * No deletion detection: it only counts sessions and remembers one flag in the save.
   */
  private maybeShowTabSaveNotice(): void {
    if (this.screen !== 'menu') return;
    if (isStandaloneMode()) return;
    if (this.save.current.tabSaveNoticeSeen) return;
    if (this.tabSessionCount < TAB_SAVE_NOTICE_SESSION) return;
    this.tabSessionCount = Math.max(this.tabSessionCount, TAB_SAVE_NOTICE_SESSION);
    this.save.markTabSaveNoticeSeen();
    this.ui.showTabSaveNotice();
  }

  /** Open the existing Help page at the add-to-home-screen text. */
  private openTabSaveNoticeHelp(): void {
    if (this.screen !== 'menu') return;
    this.openSettings(true);
    this.settingsUI.openHelpTopic(TAB_SAVE_NOTICE_HELP_ID);
  }

  // ------------------------------------------------------------------------
  // Pass F Backup Reminder (Home card, local only)
  // ------------------------------------------------------------------------

  /** Hide the Home reminder cards without touching their keys. */
  private hideBackupReminderCard(): void {
    const el = document.getElementById('backup-reminder');
    if (el) el.hidden = true;
    this.hideDailyReminderCard();
  }

  /** PASS L item 2: update in-app reminder card copy for the current language. */
  private updateDailyReminderCardCopy(): void {
    const lang = getLang();
    const card = document.getElementById('daily-reminder');
    if (card) card.setAttribute('aria-label', t('set.remind', lang));
    const next = document.getElementById('daily-reminder-next');
    if (next) {
      next.textContent = formatString(t('set.remind.next', lang), { time: formatNextDailyChallengeTime() });
    }
    const ready = document.getElementById('daily-reminder-ready');
    if (ready) ready.textContent = t('set.remind.ready', lang);
    const open = document.getElementById('btn-daily-reminder-open');
    if (open) open.textContent = t('set.remind.open', lang);
    const notNow = document.getElementById('btn-daily-reminder-notnow');
    if (notNow) notNow.textContent = t('set.remind.notNow', lang);
  }

  private hideDailyReminderNote(): void {
    const ready = document.getElementById('daily-reminder-ready');
    if (ready) ready.hidden = true;
    const actions = document.getElementById('daily-reminder-actions');
    if (actions) actions.hidden = true;
    this.dailyReminderOpenForDay = '';
  }

  private hideDailyReminderCard(): void {
    const el = document.getElementById('daily-reminder');
    if (el) el.hidden = true;
    this.hideDailyReminderNote();
  }

  /**
   * Show the static Home reminder only when the switch is on. The ready note is
   * shown at most once per local day, decided by nd.dcday and nd.set.remindSeen.
   */
  private maybeShowDailyReminderCard(): void {
    const el = document.getElementById('daily-reminder');
    if (!el) return;
    this.updateDailyReminderCardCopy();
    if (!readDailyReminder() || this.screen !== 'menu' || this.newsUI.isOpen) {
      this.hideDailyReminderCard();
      return;
    }
    el.hidden = false;
    const today = this.dailyLocalToday();
    const due = isDailyReminderDue(today) || this.dailyReminderOpenForDay === today;
    const ready = document.getElementById('daily-reminder-ready');
    const actions = document.getElementById('daily-reminder-actions');
    if (ready) ready.hidden = !due;
    if (actions) actions.hidden = !due;
    if (due && this.dailyReminderOpenForDay !== today) {
      this.dailyReminderOpenForDay = today;
      markDailyReminderSeen(today);
    }
    if (!due) this.dailyReminderOpenForDay = '';
  }

  /** Not now: hide the note for today without changing Daily Challenge state. */
  private onDailyReminderNotNow(): void {
    if (this.screen !== 'menu') return;
    markDailyReminderSeen(this.dailyLocalToday());
    this.hideDailyReminderNote();
  }

  /** Open Daily Challenge: mark handled today, hide the card, open Daily Hub. */
  private onDailyReminderOpen(): void {
    if (this.screen !== 'menu') return;
    markDailyReminderSeen(this.dailyLocalToday());
    this.hideDailyReminderCard();
    this.openDailyHub();
  }

  /** Export or import code succeeded: hide the reminder forever. */
  private backupReminderDone(): void {
    markBackupReminderDone();
    this.hideBackupReminderCard();
  }

  /** Show the card on Home when allowed, and record nd.bk.last at the moment it appears. */
  private maybeShowBackupReminder(): void {
    this.maybeShowDailyReminderCard();
    const el = document.getElementById('backup-reminder');
    if (!el) return;
    if (this.screen !== 'menu' || this.newsUI.isOpen || this.calmTourUI.isOpen || this.onboardingUI.isOpen) {
      el.hidden = true;
      return;
    }
    if (!el.hidden) return;
    const now = Date.now();
    if (!canShowBackupReminder(readBackupReminder(), now)) {
      el.hidden = true;
      return;
    }
    markBackupReminderShown(now);
    el.hidden = false;
  }

  /** Got it (X), Later, Stop reminders: apply at once, no sound and no motion. */
  private onBackupReminderAction(action: 'got' | 'later' | 'never'): void {
    if (this.screen !== 'menu') return;
    dismissBackupReminder(action);
    this.hideBackupReminderCard();
  }

  /** Home card Export code: open Settings on the Backup export row and create the code. */
  private openBackupExportFromReminder(): void {
    if (this.screen !== 'menu') return;
    this.hideBackupReminderCard();
    this.openSettings(true);
    this.settingsUI.openBackupExport();
  }

  private recordBackupRunFinishedDay(): void {
    recordBackupRunDay(this.todayHubKey());
  }

  private installAdd(): void {
    if (this.screen !== 'menu') return;
    const next = this.installHintState === 0 ? 1 : this.installHintState;
    this.installHintState = next;
    writeInstallHint(next);
    this.ui.showInstallBannerLine();
  }

  private installLater(): void {
    if (this.screen !== 'menu') return;
    this.installHintState = 2;
    writeInstallHint(2);
    this.ui.hideInstallBanner();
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
    if (this.reviveFlow.isCountingDown) this.cancelRevive('hide');
    this.destroyed = true;
    if (this.screenReloadedTimer) {
      window.clearTimeout(this.screenReloadedTimer);
      this.screenReloadedTimer = 0;
    }
    this.canvasWatchdog.dispose();
    destroyA11yForTests();
    cancelAnimationFrame(this.raf);
    if (this.reviveRaf) cancelAnimationFrame(this.reviveRaf);
    this.reviveRaf = 0;
    this.raf = 0;
    this.stopAudioUnlock?.();
    this.stopAudioUnlock = null;
    this.abort.abort();
    for (const timer of this.achievementTimers) window.clearTimeout(timer);
    this.achievementTimers.clear();
    this.clearChainTimer();
    this.observer?.disconnect();
    this.input.destroy();
    this.onboardingUI.destroy();
    this.calmTourUI.destroy();
    this.newsUI.destroy();
    this.audio.destroy();
    this.ui.destroy();
    this.shop.destroy();
    this.lootUI.close();
    this.collectionUI.close();
    this.boardUI.destroy();
    this.settingsUI.destroy();
    this.achievementsUI.destroy();
    this.badgesUI.destroy();
    this.dailyUI.destroy();
    this.seasonUI.destroy();
    window.clearTimeout(this.duelLockTimer);
    window.clearTimeout(this.quickResultRetryTimer);
    this.quickPoller.stop();
    this.endDuelPowerSession();
    this.duelPowerUI.destroy();
    this.quickUI.destroy();
    this.duelResultUI.destroy();
    // A reload or tab close keeps the server seat for the 60 s grace; do not send leave.
    this.endDuelLobby(false);
    this.duelLobbyUI.destroy();
    this.duelUI.destroy();
    this.renderer.destroy();
  }

  private attachEvents(): void {
    const { signal } = this.abort;
    installNameInputKeyboard(signal);
    const relayout = () => this.scheduleLayout();
    window.addEventListener('resize', relayout, { signal });
    window.addEventListener(
      'orientationchange',
      () => {
        if (this.screen === 'duel-run') this.pauseDuel(true);
        else if (this.screen === 'playing') this.pause(true);
        this.lastNow = 0;
        this.scheduleLayout();
      },
      { signal },
    );
    window.addEventListener(
      'hashchange',
      () => {
        if (window.location.hash.startsWith('#d/')) this.routeDuelHash(window.location.hash);
      },
      { signal },
    );
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', relayout, { signal });
      // The iOS address bar also moves the visual viewport without a window resize.
      window.visualViewport.addEventListener('scroll', relayout, { signal });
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

    // Q19: iOS Safari does not grant audio activation from a touch pointerdown
    // or touchstart. Listen on pointerup, touchend, click, keydown and mouse
    // pointerdown too, and keep the listeners until the context is running.
    // Canvas pointerdown still unlocks through InputController onGesture.
    this.stopAudioUnlock = installAudioUnlock(this.audio, window, signal);

    document.addEventListener(
      'visibilitychange',
      () => {
        this.audio.setMusicPaused(document.hidden);
        if (document.hidden) {
          if (this.screen === 'levels') this.ui.saveLevelScroll();
          if (this.reviveFlow.isCountingDown) this.cancelRevive('hide');
          if (this.screen === 'duel-lobby') this.backgroundDuelLobby();
          else if (this.screen === 'duel-run') {
            this.pauseDuel(true);
            if ((this.screen as GameScreen) === 'duel-paused') this.autoResumeDuelAfterHide = true;
          } else if (this.screen === 'playing') {
            this.pause(true);
            if ((this.screen as GameScreen) === 'paused') this.autoResumeAfterHide = true;
          } else if (this.onboardingActive) {
            this.input.releaseAll();
            this.input.setEnabled(false);
          }
          this.lastNow = 0;
        } else {
          this.lastNow = 0;
          this.onAppVisible();
          this.resumeAfterInterruption();
        }
      },
      { signal },
    );

    // Focus loss (window blur) pauses the run and drops accumulated frame delta; return resumes only auto-paused runs.
    window.addEventListener('blur', () => this.handleFocusLoss(), { signal });
    window.addEventListener(
      'focus',
      () => {
        if (!document.hidden) {
          this.lastNow = 0;
          this.resumeAfterInterruption();
        }
      },
      { signal },
    );
    window.addEventListener(
      'pageshow',
      () => {
        if (!document.hidden) {
          this.lastNow = 0;
          this.resumeAfterInterruption();
        }
      },
      { signal },
    );

    // Run-end screens ignore taps for 300 ms (death/finish tap cannot skip or restart).
    const guardRunEndTap = (event: Event): void => {
      if (this.screen !== 'gameover' && this.screen !== 'clear' && this.screen !== 'fail') return;
      // P2 keeps a 150 ms guard on over/fail; first clear keeps the full 300 ms first-run guard.
      const guardMs = this.screen === 'clear' ? RUN_END_TAP_GUARD_MS : Math.min(RUN_END_TAP_GUARD_MS, 150);
      if (performance.now() - this.runEndedAt >= guardMs) return;
      event.preventDefault();
      event.stopPropagation();
    };
    document.addEventListener('pointerdown', guardRunEndTap, { capture: true, signal });
    document.addEventListener('click', guardRunEndTap, { capture: true, signal });

    window.addEventListener(
      'pagehide',
      (event) => {
        if (this.screen === 'levels') this.ui.saveLevelScroll();
        if (this.reviveFlow.isCountingDown) this.cancelRevive('hide');
        if (!event.persisted) this.destroy();
      },
      { signal },
    );

    // Another tab wrote the save: refresh best, sparks, skins, theme and sound from storage.
    window.addEventListener(
      'storage',
      (event) => {
        if (event.key === STORAGE_KEYS.campaign || event.key === STORAGE_KEYS.campaignBackup || event.key === null) this.onCampaignStorageChange();
        const quietKeys = [QUIET_HUB_KEY, ...Object.values(QUIET_HUB_READ_KEYS)].filter((key) => key !== QUIET_HUB_READ_KEYS.questClaims);
        if (event.key === STORAGE_KEYS.bgTheme || event.key === null) this.onBgThemeStorageChange();
        if (event.key === LOW_FX_KEY || event.key === null) this.onLowFxStorageChange();
        if (event.key === DRAG_SCALE_KEY || event.key === null) this.onDragScaleStorageChange();
        if (isSaveStorageKey(event.key) || event.key === null || (event.key !== null && quietKeys.includes(event.key))) this.onStorageChange();
      },
      { signal },
    );

    window.addEventListener('online', () => this.refreshConnectivityUi(), { signal });
    window.addEventListener('offline', () => this.refreshConnectivityUi(), { signal });
    this.refreshConnectivityUi();

    const onMotionChange = (event: MediaQueryListEvent) => {
      this.systemReducedMotion = event.matches;
      this.applySettings();
    };
    if (typeof this.motionQuery.addEventListener === 'function') {
      this.motionQuery.addEventListener('change', onMotionChange, { signal });
    }
  }

  /** True unless the browser clearly reports no connection. */
  private isOnline(): boolean {
    return typeof navigator === 'undefined' || navigator.onLine !== false;
  }

  /** Static offline chip and calm notes; never starts a run or changes save data. */
  private refreshConnectivityUi(): void {
    const online = this.isOnline();
    this.app.dataset.offline = online ? 'false' : 'true';
    const chip = document.getElementById('offline-chip');
    if (chip) chip.hidden = online;
    if (this.screen === 'leaderboard') {
      this.boardUI.setOffline(!online);
      void this.refreshBoard();
    }
    if (this.screen === 'daily') this.refreshDailyHub();
    if (this.screen === 'duel-lobby') this.duelLobbyUI.setOffline(!online);
    if (this.screen === 'quick' && !online && this.quickState.view === 'searching') {
      this.quickJoining = false;
      this.quickPoller.stop();
      this.applyQuickState({ ...this.quickState, view: 'searching', timedOut: true, error: 'offline' }, true);
    }
  }

  // ------------------------------------------------------------------------
  // Persistence: one versioned save object
  // ------------------------------------------------------------------------

  /** Copy the save into memory and refresh every place that shows it. */
  private applySave(state: SaveState, initial = false, allowShardCheck = true): void {
    // Keep in-season SPARKS and tier progress current so they freeze at season end.
    this.syncSeasonMissionsNow(state);
    const previousCoins = this.coins;
    this.best = state.best;
    this.coins = state.sparks;
    this.owned = new Set<string>(state.owned);
    this.selectedSkinId = isSkinId(state.skin) && this.owned.has(state.skin) ? state.skin : SKINS[0].id;
    this.themeId = this.themeAllowed(state.theme) ? getTheme(state.theme).id : getTheme(null).id;
    this.applySettings();
    this.ui.setBest(this.best);
    this.ui.setCoins(this.coins);
    this.applyTheme();
    this.applySkin();
    this.updateShopLootEntry();
    if (!initial) {
      if (this.screen === 'shop') this.shop.update(this.shopState());
      if (this.screen === 'loot') this.lootUI.update(this.lootViewState());
      if (this.screen === 'collection') this.collectionUI.update(this.collectionViewState());
      if (this.screen === 'daily') this.refreshDailyHub();
      if (this.screen === 'season') this.refreshSeason();
    }
    this.ui.setBadges(state.badges.length, BADGES.length);
    if (this.screen === 'badges') this.badgesUI.render(state, this.campaignStore.current);
    // Reaching 500 sparks through a local spark change unlocks Spark Saver. Storage merges and
    // cosmetic-only reward grants skip this, so a mirrored save never credits or toasts twice.
    if (allowShardCheck) this.checkShardSaver();
    updateHomeNextUnlock(this.campaignStore.current, this.coins);
    updateHomeStreak(state.dailyHub.streak);
    this.refreshHomeContinue();
    this.refreshQuietHubDots();
    this.updateSaveWarning();
    if (!initial && !this.suppressSparksGain) {
      const gain = state.sparks - previousCoins;
      if (gain > 0) this.ui.showSparksGain(gain);
    }
  }

  /** Play the soft SPARKS chime only after a real save with a positive earned delta. */
  private maybePlaySparkChime(previousBalance: number): boolean {
    if (!sparkChimeApplies(previousBalance, this.coins, 'earn')) return false;
    this.audio.play('spark-chime');
    return true;
  }

  /** Show a notice when progress cannot be saved on this device or the old save was unreadable. */
  private updateSaveWarning(): void {
    const issues = [this.save.storageIssue, this.campaignStore.storageIssue];
    const issue = issues.includes('newer')
      ? 'newer'
      : issues.includes('unreadable')
        ? 'unreadable'
        : issues.includes('blocked')
          ? 'blocked'
          : 'none';
    this.ui.setSaveWarning(issue);
  }

  /** Apply every saved preference live: audio, input, calm play, motion, haptics and layout flags. */
  private applySettings(): void {
    const state = this.save.current;
    const audioDead = this.audio.isAudioDead();
    const muted = state.muted;
    const sfxAudible = state.sound && !muted && !audioDead && state.volSfx > 0;
    const musicAudible = state.music && !muted && !audioDead && state.volMusic > 0;
    this.audio.setEnabled(sfxAudible);
    this.ui.setSound(sfxAudible);
    this.audio.setMusicEnabled(musicAudible);
    this.audio.setSfxVolume(state.volSfx);
    this.audio.setMusicVolume(state.volMusic);
    this.input.setSpeedScale(state.ballSpeed / 100);
    this.input.setControlsMode(state.controls);
    const dragScale = readDragScale();
    this.input.setDragScale(dragScale);
    this.app.dataset.dragScale = String(dragScale);
    this.app.dataset.controls = state.controls;
    this.app.classList.toggle('left-handed', state.leftHanded);
    this.hapticsOn = state.haptics;
    this.tapHaptics?.setEnabled(state.haptics && !muted);
    // OS Reduce Motion always keeps motion calm. Calm play adds the same full calm mode,
    // and each calm row can be turned on by itself.
    const baseReduced = state.reduceMotion === true || this.systemReducedMotion;
    const calmMaster = state.calmPlay || readBool('nd.calmPlay', false);
    this.calm = calmMaster;
    this.calmPlay = calmMaster;
    this.softerFx = state.softerFx;
    this.stillBg = state.stillBg;
    this.steadyField = state.steadyField;
    this.mute = muted;
    const softer = calmMaster || state.calmSofter || state.softerFx || this.systemReducedMotion;
    const noBg = calmMaster || state.calmNoBg || state.stillBg || this.systemReducedMotion;
    const steady = calmMaster || state.calmSteady || this.systemReducedMotion;
    this.reducedMotion = baseReduced || calmMaster;
    // Actual Reduce Motion source (user setting or OS); Calm Play alone keeps the 160 ms Help fade.
    this.app.dataset.reduceMotionSetting = String(baseReduced);
    this.renderer.setShakeMode(steady ? 'off' : state.shake);
    this.engine.setSofterEffects(softer);
    this.renderer.setSofterEffects(softer);
    this.renderer.setNoMovingBackground(noBg);
    this.app.dataset.calm = String(calmMaster);
    this.audio.setReducedMotion(this.reducedMotion);
    this.audio.setMuted(this.mute);
    // Reduce Motion never changes audio. Calm Play master selects the calm sound forms.
    this.audio.setCalm(this.calmPlay);
    this.engine.setReducedMotion(this.reducedMotion);
    const effectiveSofter = this.calmPlay || this.softerFx || state.calmSofter || this.systemReducedMotion || softer;
    const effectiveStill = this.reducedMotion || this.calmPlay || this.stillBg || state.calmNoBg || noBg;
    this.engine.setCalm(this.calmPlay, effectiveSofter);
    this.renderer.setReducedMotion(this.reducedMotion);
    this.renderer.setCalm(this.calmPlay, effectiveSofter, effectiveStill);
    // Lower-effects mode adds caps only. Calm Play and Reduce Motion keep their rules.
    this.engine.setLowFx(this.lowFx);
    this.renderer.setLowFx(this.lowFx);
    this.ui.setReducedMotion(this.reducedMotion);
    this.ui.setCalm(this.calmPlay, effectiveSofter);
    this.lootUI.setReducedMotion(this.reducedMotion);
    this.collectionUI.setReducedMotion(this.reducedMotion);
    this.app.dataset.lang = state.lang;
    this.app.dataset.calmPlay = String(calmMaster);
    this.app.dataset.softerEffects = String(softer);
    this.app.dataset.noMovingBackground = String(noBg);
    this.app.dataset.steadyField = String(steady);
    this.app.dataset.calm = String(this.calmPlay);
    this.app.dataset.softer = String(effectiveSofter);
    this.app.dataset.stillBg = String(effectiveStill);
    this.app.dataset.lowFx = String(this.lowFx);
    this.app.dataset.mute = String(this.mute);
    this.bgThemeId = readBgTheme();
    this.app.dataset.bgTheme = this.bgThemeId;
    // Pass F item 9: display text size and higher contrast change CSS flags only.
    // No engine, timer or hitbox values read these options. The renderer reads
    // contrast only for the hazard mark cut-out colour and stroke width.
    applyDisplayOptions(
      { textSize: normalizeTextSize(state.textSize), contrast: Boolean(state.contrast) },
      typeof document !== 'undefined' ? document.documentElement : null,
      this.app,
    );
    this.renderer.setContrast(Boolean(state.contrast));
    this.app.dataset.oneThumb = String(state.oneThumb === true);
    this.collectionUI.setCalmPlay(this.calmPlayOn());
    this.shareUI.setReducedMotion(this.reducedMotion);
    this.resultSaveUI.setLocale(getLang());
    this.newsUI.setMotion(readCalmPlayMode(this.app), this.reducedMotion);
    this.settingsUI.setView(this.settingsView());
    this.syncChainAudio();
  }

  private settingsView(): SettingsView {
    const state = this.save.current;
    return {
      audioDead: this.audio.isAudioDead(),
      volSfx: state.volSfx,
      volMusic: state.volMusic,
      muted: state.muted,
      lang: state.lang,
      calmPlay: state.calmPlay,
      calmSofter: state.calmSofter,
      calmNoBg: state.calmNoBg,
      calmSteady: state.calmSteady,
      oneThumb: state.oneThumb === true,
      dragScale: readDragScale(),
      systemReducedMotion: this.systemReducedMotion,
      quietHub: readQuietHub(),
      reminder: readDailyReminder(),
      name: this.username,
      stats: this.save.localStatsDisplay(),
      textSize: normalizeTextSize(state.textSize),
      contrast: Boolean(state.contrast),
      lowFx: this.lowFx,
      bgTheme: readBgTheme(),
      bgUnlocked: unlockedBgThemes(state, this.campaignStore.current),
    };
  }

  /** Language switch: persists in nd.lang and applies everywhere with no reload. */
  private changeLanguage(lang: Locale): void {
    setLang(lang);
    this.app.dataset.lang = lang;
    refreshA11yLabels();
    this.settingsUI.setView(this.settingsView());
    this.shareUI.setLocale(getLang());
    this.resultSaveUI.setLocale(getLang());
    if (this.screen === 'levels') this.ui.renderLevels(this.campaignStore.current);
    if (this.screen === 'daily') this.refreshDailyHub();
    if (this.screen === 'badges') this.badgesUI.render(this.save.current, this.campaignStore.current);
    if (this.screen === 'achievements') this.achievementsUI.render(this.campaignStore.current);
    if (this.screen === 'shop') this.shop.update(this.shopState());
    if (this.screen === 'collection') this.collectionUI.update(this.collectionViewState());
    this.onboardingUI.refreshLanguage();
    this.refreshHomeContinue();
    this.refreshWeeklyRecap();
    this.updateDailyReminderCardCopy();
  }

  /** Best-effort haptic tap; ignored when haptics are off or no plugin exists. */
  private haptic(ms: number): void {
    if (!this.hapticsOn) return;
    fireHaptic(ms, true);
  }

  // Settings handlers: save through the safe layer, then apply live.
  private changeVolSfx(value: number): void {
    this.save.setVolSfx(value);
    this.applySave(this.save.current);
  }

  private changeVolMusic(value: number): void {
    this.save.setVolMusic(value);
    this.applySave(this.save.current);
  }

  private changeMute(on: boolean): void {
    this.save.setMuted(on);
    this.applySave(this.save.current);
  }

  /** Display text size. A storage write failure keeps the old value and view. */
  private changeTextSize(size: TextSize): void {
    const next = normalizeTextSize(size);
    if (next === normalizeTextSize(this.save.current.textSize)) {
      this.settingsUI.setView(this.settingsView());
      return;
    }
    if (!writeStoredTextSize(next)) {
      this.settingsUI.setView(this.settingsView());
      return;
    }
    this.save.setTextSize(next);
    this.applySave(this.save.current, false, false);
    this.settingsUI.setView(this.settingsView());
  }

  /** Low-end visual effects: writes only nd.set.lowFx and applies live. */
  private changeLowFx(on: boolean): void {
    const next = Boolean(on);
    if (next === this.lowFx) {
      this.settingsUI.setView(this.settingsView());
      return;
    }
    if (!writeStoredLowFx(next)) {
      this.settingsUI.setView(this.settingsView());
      return;
    }
    this.lowFx = next;
    this.applySettings();
  }

  /** Another tab changed nd.set.lowFx: apply live without touching the save. */
  private onLowFxStorageChange(): void {
    const next = readStoredLowFx();
    if (next === this.lowFx) {
      this.settingsUI.setView(this.settingsView());
      return;
    }
    this.lowFx = next;
    this.applySettings();
  }

  /** Higher contrast. A storage write failure keeps the old value and view. */
  private changeContrast(on: boolean): void {
    const next = Boolean(on);
    if (next === Boolean(this.save.current.contrast)) {
      this.settingsUI.setView(this.settingsView());
      return;
    }
    if (!writeStoredContrast(next)) {
      this.settingsUI.setView(this.settingsView());
      return;
    }
    this.save.setContrast(next);
    this.applySave(this.save.current, false, false);
    this.settingsUI.setView(this.settingsView());
  }

  /** PASS K drag sensitivity: stores only nd.set.dragScale, applies to the next drag move. */
  private changeDragScale(scale: DragScale): void {
    const next = normalizeDragScale(scale);
    if (next === readDragScale()) {
      this.input.setDragScale(next);
      this.app.dataset.dragScale = String(next);
      this.settingsUI.setView(this.settingsView());
      return;
    }
    if (!writeDragScale(next)) {
      this.settingsUI.setView(this.settingsView());
      return;
    }
    // Input mapping only: never restart, pause or reset the active run.
    this.input.setDragScale(next);
    this.app.dataset.dragScale = String(next);
    this.settingsUI.setView(this.settingsView());
  }

  /** Another tab changed nd.set.dragScale: apply to the next drag move, no restart. */
  private onDragScaleStorageChange(): void {
    const scale = readDragScale();
    this.input.setDragScale(scale);
    this.app.dataset.dragScale = String(scale);
    this.settingsUI.setView(this.settingsView());
  }

  /** Free background selection: stores only nd.set.bgTheme. Locked taps do nothing. */
  private changeBgTheme(id: BgThemeId): boolean {
    const unlocked = unlockedBgThemes(this.save.current, this.campaignStore.current);
    if (!unlocked.includes(id)) return false;
    if (!writeBgTheme(id)) {
      this.settingsUI.setView(this.settingsView());
      return false;
    }
    this.bgThemeId = id;
    this.app.dataset.bgTheme = id;
    this.settingsUI.setView(this.settingsView());
    return true;
  }

  /** Apply the stored background at run start only; mid-run picks wait for the next run. */
  private applyBgThemeForRun(): void {
    const selected = readBgTheme();
    this.bgThemeId = selected;
    this.app.dataset.bgTheme = selected;
    const unlocked = unlockedBgThemes(this.save.current, this.campaignStore.current);
    const applied = unlocked.includes(selected) ? selected : 'default';
    this.bgThemeApplied = applied;
    this.renderer.setBgTheme(applied);
    this.app.dataset.bgThemeActive = applied;
  }

  /** Another tab changed nd.set.bgTheme: refresh the picker and selection, not the current run. */
  private onBgThemeStorageChange(): void {
    this.bgThemeId = readBgTheme();
    this.app.dataset.bgTheme = this.bgThemeId;
    this.settingsUI.setView(this.settingsView());
  }

  private changeLang(lang: 'en' | 'zh'): void {
    this.save.setLang(lang);
    this.changeLanguage(lang);
    this.applySave(this.save.current, false, false);
    this.settingsUI.setView(this.settingsView());
  }

  /** Calm play master: turning it on or off sets the three calm parts together. */
  private changeCalmPlay(on: boolean): void {
    this.save.setCalmPlay(on);
    this.save.setCalmSofter(on);
    this.save.setCalmNoBg(on);
    this.save.setCalmSteady(on);
    this.save.setSofterFx(on);
    this.save.setStillBg(on);
    this.save.setSteadyField(on);
    this.applySave(this.save.current, false, false);
  }

  /** PASS H one-thumb layout: save at once and apply live with no motion. */
  private changeOneThumb(on: boolean): void {
    this.save.setOneThumb(on);
    this.applySave(this.save.current, false, false);
    this.settingsUI.setView(this.settingsView());
  }

  /** A calm part changed: the master stays on only while all three parts are on. */
  private changeCalmPart(part: 'softer' | 'nobg' | 'steady', on: boolean): void {
    if (part === 'softer') {
      this.save.setCalmSofter(on);
      this.save.setSofterFx(on);
    } else if (part === 'nobg') {
      this.save.setCalmNoBg(on);
      this.save.setStillBg(on);
    } else {
      this.save.setCalmSteady(on);
      this.save.setSteadyField(on);
    }
    const state = this.save.current;
    const allOn = state.calmSofter && state.calmNoBg && state.calmSteady;
    if (state.calmPlay !== allOn) this.save.setCalmPlay(allOn);
    this.applySave(this.save.current, false, false);
  }

  /** PASS L item 2: writes only nd.set.remind; no push or network work. */
  private changeReminder(on: boolean): void {
    writeDailyReminder(on);
    if (!on) this.dailyReminderOpenForDay = '';
    this.settingsUI.setView(this.settingsView());
  }

  /** Quiet Daily Hub: writes only nd.set.quietHub; progress and claim keys stay untouched. */
  private changeQuietHub(on: boolean): void {
    const enabled = writeQuietHub(on);
    if (enabled) this.quietHubRevealed = false;
    this.refreshQuietHubDots();
    this.settingsUI.setView(this.settingsView());
  }

  /** Refresh the two static Home badge dots from read-only storage keys. */
  private refreshQuietHubDots(): void {
    const quietOn = readQuietHub();
    this.app.dataset.quietHub = String(quietOn);
    const visibility = quietHubVisibility(quietOn, this.quietHubRevealed, this.todayKey());
    const card = document.getElementById('btn-daily');
    if (card) {
      card.dataset.quietHub = String(quietOn);
      card.dataset.quietHubHidden = String(visibility.hiddenByQuiet);
      card.dataset.questDot = String(visibility.quest);
      card.dataset.loginDot = String(visibility.login);
    }
    this.setQuietHubDot('daily-quest-dot', visibility.quest);
    this.setQuietHubDot('daily-login-dot', visibility.login);
    this.refreshWeeklyRecap();
  }

  /** PASS L item 10: static Quiet Hub weekly recap. Reads only; writes nothing. */
  private refreshWeeklyRecap(): void {
    const card = document.getElementById('quiet-recap');
    if (!card) return;
    const quietOn = readQuietHub();
    card.hidden = !quietOn;
    if (!quietOn) return;
    const data = readWeeklyRecap(this.weeklyGoalKeyNow());
    const text = weeklyRecapText(data, getLang());
    const setText = (id: string, value: string): void => {
      const el = document.getElementById(id);
      if (el) el.textContent = value;
    };
    setText('quiet-recap-title', text.heading);
    setText('quiet-recap-runs', data.empty ? '' : text.runs);
    setText('quiet-recap-best', data.empty ? '' : text.best);
    setText('quiet-recap-empty', data.empty ? text.empty : '');
    const emptyEl = document.getElementById('quiet-recap-empty');
    const rowsEl = document.getElementById('quiet-recap-rows');
    const cratesEl = document.getElementById('quiet-recap-crates');
    const srEl = document.getElementById('quiet-recap-sr');
    if (emptyEl) emptyEl.hidden = !data.empty;
    if (rowsEl) rowsEl.hidden = data.empty;
    if (cratesEl) {
      cratesEl.hidden = data.empty || text.crates === null;
      cratesEl.textContent = data.empty || text.crates === null ? '' : text.crates;
    }
    if (srEl) srEl.textContent = text.sr;
  }

  private setQuietHubDot(id: string, visible: boolean): void {
    const dot = document.getElementById(id);
    if (!dot) return;
    dot.hidden = !visible;
    dot.dataset.visible = String(visible);
    dot.classList.toggle('is-visible', visible);
    dot.classList.toggle('is-hidden', !visible);
  }

  /** Change name from Settings. Returns an error key, or '' on success. */
  private saveNameFromSettings(raw: string): string {
    const result = validateName(raw);
    if (!result.ok) {
      if (result.code === 'empty') return 'empty';
      if (result.code === 'too_long') return 'long';
      if (result.code === 'bad_char') return 'chars';
      return 'blocked';
    }
    this.setUsername(result.cleaned);
    this.boardSnapshot = null;
    this.applySave(this.save.current, false, false);
    this.audio.play('click');
    return '';
  }

  /** Two-step reset: clears campaign, best, leaderboard name, achievements and the local rows for that name. Preferences stay. */
  private resetProgress(full: boolean): void {
    const clearedName = this.username;
    // KEEP leaves 500+ sparks in place, so keep Spark Saver claimed to stop a reload re-award.
    this.campaignStore.reset({ keepShardSaver: !full });
    resetQuestState(this.todayKey());
    this.questRunId = '';
    this.suppressShardCheck = true;
    this.suppressSparksGain = true;
    this.hardSuppressSparksGain = true;
    try {
      this.applySave(this.save.resetProgress(full));
      // Badges follow the reset: cleared, then only what the kept save still proves is restored.
      this.save.syncBadges(this.campaignStore.current, this.todayKey());
      this.applySave(this.save.current, false, false);
    } finally {
      this.suppressShardCheck = false;
      this.suppressSparksGain = false;
      this.hardSuppressSparksGain = false;
    }
    this.ui.clearSparksGain();
    // Leaderboard name is always cleared.
    this.setUsername('');
    this.ui.clearGameOver();
    this.rivalLine = null;
    this.ui.setOverRival(null);
    this.boardUI.setRival(null);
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
    this.refreshDailyHub();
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
    // A backup import can carry a different language choice in nd.lang.
    reloadLang();
    this.shareUI.setLocale(getLang());
    this.resultSaveUI.setLocale(getLang());
    this.onboardingUI.refreshLanguage();
    this.suppressSparksGain = true;
    this.hardSuppressSparksGain = true;
    try {
      this.save.reloadFromStorage();
      this.save.openSeason(this.seasonNow());
      this.campaignStore.reloadFromStorage();
      // Level-only rewards from a restored or cheated campaign can grant skins into the save.
      this.applyCampaignRewards();
      this.syncSeasonMissionsNow();
      // A reset or import can clear or restore the leaderboard name.
      const storedRaw = readString(STORAGE_KEYS.username, '');
      const storedResult = storedRaw ? validateName(storedRaw) : null;
      const storedName = storedResult?.ok ? storedResult.cleaned : '';
      const prevRaw = this.usernameRaw;
      this.usernameRaw = storedRaw;
      if (storedResult && !storedResult.ok) {
        this.username = '';
        this.usernameExplicit = false;
        this.boardUI.setUsername('', storedRaw);
      } else {
        const nextName = storedName || defaultName(getLang());
        this.username = nextName;
        this.usernameExplicit = storedName !== '';
        this.usernameRaw = storedName;
        saveStoredName(nextName);
        this.boardUI.setUsername(nextName, storedName || nextName);
        this.setNameRequiredBanner(false);
      }
      if (storedRaw !== prevRaw) this.boardUI.refreshCopy();
      this.boardSnapshot = null;
      this.save.syncBadges(this.campaignStore.current, this.todayKey());
      this.applySave(this.save.current, false, false);
    } finally {
      this.suppressSparksGain = false;
      this.hardSuppressSparksGain = false;
    }
    this.ui.clearSparksGain();
    this.bgThemeId = readBgTheme();
    this.app.dataset.bgTheme = this.bgThemeId;
    if (this.screen !== 'playing') {
      const unlocked = unlockedBgThemes(this.save.current, this.campaignStore.current);
      this.bgThemeApplied = unlocked.includes(this.bgThemeId) ? this.bgThemeId : 'default';
      this.renderer.setBgTheme(this.bgThemeApplied);
      this.app.dataset.bgThemeActive = this.bgThemeApplied;
    }
    this.refreshCampaignUI();
    if (this.screen === 'levels') this.ui.renderLevels(this.campaignStore.current);
    this.achievementsUI.render(this.campaignStore.current);
    this.refreshDailyHub();
    this.settingsUI.setView(this.settingsView());
    this.onboardingUI.refreshLanguage();
  }

  /**
   * PASS J item 8: a confirmed backup restore already wrote storage once. Reload the live
   * stores from storage and refresh the interface without any extra write (no badge backfill,
   * no season push, no campaign reward grant, no language change).
   */
  private applyRestoredBackup(): void {
    this.hideBackupReminderCard();
    this.suppressSparksGain = true;
    this.hardSuppressSparksGain = true;
    try {
      this.save.reloadFromStorage();
      this.campaignStore.reloadFromStorage();
      this.boardSnapshot = null;
      this.applySave(this.save.current, false, false);
    } finally {
      this.suppressSparksGain = false;
      this.hardSuppressSparksGain = false;
    }
    this.ui.clearSparksGain();
    this.refreshCampaignUI();
    if (this.screen === 'levels') this.ui.renderLevels(this.campaignStore.current);
    this.achievementsUI.render(this.campaignStore.current);
    this.settingsUI.setView(this.settingsView());
    this.onboardingUI.refreshLanguage();
    this.refreshHomeContinue();
  }

  /** Storage event from another tab: merge in memory, then refresh the interface. */
  private onStorageChange(): void {
    const changed = this.save.syncFromStorage();
    this.refreshQuietHubDots();
    this.settingsUI.setView(this.settingsView());
    if (!changed) return;
    this.suppressSparksGain = true;
    this.hardSuppressSparksGain = true;
    try {
      this.applySave(this.save.current, false, true);
    } finally {
      this.suppressSparksGain = false;
      this.hardSuppressSparksGain = false;
    }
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
    if (changed || granted) this.settingsUI.setView(this.settingsView());
  }

  /** Copy granted level-only skins into the main save's owned list (one batch, no badge payout). */
  private applyCampaignRewards(): boolean {
    const state = this.campaignStore.current;
    const ids: string[] = [];
    for (const key of state.unlockedCosmetics) {
      if (!key.startsWith('skin:')) continue;
      const id = key.slice(5);
      if (!isSkinId(id)) continue;
      if (this.save.current.owned.includes(id)) continue;
      ids.push(id);
    }
    if (ids.length === 0) return false;
    // Grants from campaign storage sync / DEV panel never run achievement checks or pay SPARKS;
    // real campaign clears pass their grants into completeCampaignClear (single save).
    const res = this.save.grantSkins(ids, state, this.todayKey(), Date.now(), false);
    if (res.changed) this.applySave(this.save.current, false, false);
    return res.changed;
  }

  /** Menu progress bar, level select, campaign HUD off and shop gating. */
  private refreshCampaignUI(): void {
    const state = this.campaignStore.current;
    const summary = summarizeCampaign(state);
    const next = nextLevelFor(clearedLevelSet(state), state.lateUnlocked === true);
    this.ui.setCampaignSummary(summary, next);
    updateHomeNextUnlock(state, this.coins);
    this.refreshHomeContinue();
    if (this.screen === 'levels') this.ui.renderLevels(state);
    if (this.screen === 'shop') this.shop.update(this.shopState());
    this.updateSaveWarning();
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

  /** Open the crate shop from the menu, the pause card or the game-over card; it returns to that card. */
  private openShop(): void {
    if (this.screen !== 'menu' && this.screen !== 'paused' && this.screen !== 'gameover') return;
    this.audio.play('click');
    this.shopReturn = this.screen;
    this.enterCrateShop();
  }

  private enterCrateShop(): void {
    this.hideBackupReminderCard();
    this.screen = 'loot';
    this.ui.setState('loot');
    this.lootUI.open(this.lootViewState());
  }

  private closeShop(): void {
    if (this.screen !== 'shop') return;
    this.shop.close();
    this.screen = this.shopReturn;
    this.renderer.setSkin(getSkin(this.selectedSkinId));
    this.ui.setState(this.shopReturn);
    if (this.shopReturn === 'menu') this.maybeShowBackupReminder();
    this.audio.play('click');
  }

  /** Tap a tile: show the skin in the shop preview and on the menu orb behind it. */
  private previewSkin(id: string): void {
    if (this.screen !== 'shop' || !isSkinId(id)) return;
    this.renderer.setSkin(getSkin(id));
    this.audio.play('click');
  }

  /** Crate characters are unlocked from crates only; shop taps only equip an owned skin. */
  private buySkin(id: string): void {
    if (this.screen !== 'shop' || !isSkinId(id)) return;
    if (!this.buyTapGuard.allow()) return;
    if (this.owned.has(id)) this.equipSkin(id);
  }

  /** Equip an owned skin. */
  private equipSkin(id: string): void {
    if (this.screen !== 'shop' || !isSkinId(id) || !this.owned.has(id)) return;
    if (!this.equipTapGuard.allow()) return;
    const changed = this.save.equipSkin(id);
    this.applySave(this.save.current);
    if (changed) this.audio.play('equip');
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
  // Loot box and collection
  // ------------------------------------------------------------------------

  private updateShopLootEntry(): void {
    const owned = COLLECTION_SKINS.reduce((count, skin) => count + (this.owned.has(skin.id) ? 1 : 0), 0);
    const total = COLLECTION_SKINS.length;
    const el = document.getElementById('shop-loot-count');
    if (el) el.textContent = `${owned} / ${total} CRATE SKINS OWNED`;
    const rowCount = document.getElementById('shop-collection-count');
    if (rowCount) rowCount.textContent = `${owned}/${total}`;
  }

  /** Calm Play switch, read from the live save when that branch is present or its nd.calmPlay mirror. */
  private calmPlayOn(): boolean {
    const live = this.save.current as unknown as { calmPlay?: unknown };
    if (live.calmPlay === true) return true;
    if (live.calmPlay === false) return false;
    return readCalmPlayEnabled();
  }

  private selectLootCrate(crate: CrateId): void {
    if (!isCrateId(crate)) return;
    this.lootCrate = crate;
  }

  private lootViewState(): {
    balance: number;
    owned: ReadonlySet<string>;
    reduceMotion: boolean;
    calm?: boolean;
    softerFx?: boolean;
    crate: CrateId;
    newSeen: Readonly<Record<string, boolean>>;
  } {
    return {
      balance: this.coins,
      owned: this.owned,
      reduceMotion: this.reducedMotion,
      calm: this.calmPlay,
      softerFx: this.calmPlay || this.softerFx,
      crate: this.lootCrate,
      newSeen: this.save.current.newSeen,
    };
  }

  private collectionViewState(): {
    owned: ReadonlySet<string>;
    selected: string;
    reduceMotion: boolean;
    calmPlay: boolean;
    balance: number;
    clearedLevels: ReadonlySet<number>;
    haptics: boolean;
    cratePaid: ReadonlySet<CrateId>;
    locale: Locale;
  } {
    return {
      owned: this.owned,
      selected: this.selectedSkinId,
      reduceMotion: this.reducedMotion,
      calmPlay: this.calmPlayOn(),
      balance: this.coins,
      clearedLevels: clearedLevelSet(this.campaignStore.current),
      haptics: this.save.current.haptics,
      cratePaid: this.cratePaid,
      locale: getLang(),
    };
  }

  private openLoot(): void {
    if (this.screen === 'shop') {
      this.audio.play('click');
      this.shop.close();
    } else if (this.screen === 'menu' || this.screen === 'paused' || this.screen === 'gameover') {
      this.shopReturn = this.screen;
      this.audio.play('click');
    } else {
      return;
    }
    this.enterCrateShop();
  }

  private closeLoot(): void {
    if (this.screen !== 'loot') return;
    this.lootUI.close();
    this.screen = this.shopReturn;
    this.ui.setState(this.shopReturn);
    if (this.shopReturn === 'menu') this.maybeShowBackupReminder();
    this.audio.play('click');
  }

  private openCollection(from: 'menu' | 'shop' | 'loot'): void {
    if (from === 'menu' && this.screen !== 'menu') return;
    if (from === 'shop' && this.screen !== 'shop') return;
    if (from === 'loot' && this.screen !== 'loot') return;
    this.hideBackupReminderCard();
    if (!this.calmPlayOn() && !this.reducedMotion) this.audio.play('click');
    this.collectionReturn = from;
    if (from === 'shop') this.shop.close();
    else if (from === 'loot') this.lootUI.close();
    this.screen = 'collection';
    this.ui.setState('collection');
    this.collectionUI.open(this.collectionViewState());
  }

  private closeCollection(): void {
    if (this.screen !== 'collection') return;
    this.collectionUI.close();
    if (this.collectionReturn === 'loot') {
      this.screen = 'loot';
      this.ui.setState('loot');
      this.lootUI.open(this.lootViewState());
    } else if (this.collectionReturn === 'menu') {
      this.screen = 'menu';
      this.ui.setState('menu');
      this.maybeShowBackupReminder();
    } else {
      this.screen = 'shop';
      this.ui.setState('shop');
      this.shop.openWith(this.shopState());
    }
    if (!this.calmPlayOn() && !this.reducedMotion) this.audio.play('click');
  }

  private lootSeed(): number {
    try {
      const values = new Uint32Array(1);
      crypto.getRandomValues(values);
      return values[0] >>> 0;
    } catch {
      return Math.floor(Math.random() * 0x1_0000_0000) >>> 0;
    }
  }

  /** Charge and resolve an open for the selected crate. Below 100 SPARKS left, ask first. */
  private openLootBox(crate: CrateId, count: 1 | 10): void {
    if (this.screen !== 'loot') return;
    if (!isCrateId(crate)) return;
    if (!this.lootTapGuard.allow()) return;
    this.lootCrate = crate;
    const cost = count === 10 ? LOOT_TEN_COST : LOOT_COST;
    if (this.coins < cost) {
      this.lootUI.showInsufficient(cost);
      return;
    }
    this.performLootOpen(crate, count);
  }

  private performLootOpen(crate: CrateId, count: 1 | 10): void {
    if (this.screen !== 'loot') return;
    const result = this.save.openCrateBox(crate, count, this.lootSeed(), this.todayHubKey());
    if (result.ok) {
      this.reportBadgeAwards(result.newly);
      // Pass F: any successful crate open (paid or free) marks the reminder as needed.
      recordBackupCrateOpened();
    }
    this.applySave(this.save.current);
    // A milestone badge can add SPARKS right after the spend; show the real balance.
    const shown =
      result.ok && this.coins !== result.balanceAfter ? { ...result, balanceAfter: this.coins } : result;
    this.lastLoot = shown;
    this.lastLootCrate = crate;
    if (shown.ok) this.ui.showA11yVisual('crate', 'Crate opened', '宝箱已开启');
    this.lootUI.play(shown, this.lootViewState());
  }

  /**
   * PASS H item 10: confirm one Sparks-only bundle. The full price is charged
   * once at start, all results are granted and saved before the reveal starts,
   * and the bundle state itself lives only in memory. Double taps are blocked
   * by the UI confirm lock and the shared risky-tap guard.
   */
  private openLootBundle(crate: CrateId, count: CrateBundleCount): void {
    if (this.screen !== 'loot') return;
    if (!isCrateId(crate)) return;
    const offer = CRATE_BUNDLES.find((entry) => entry.count === count);
    if (!offer) return;
    if (this.coins < offer.price) return;
    if (!this.lootTapGuard.allow()) return;
    this.lootCrate = crate;
    const result = this.save.openCrateBundle(crate, count, this.lootSeed(), this.todayHubKey());
    if (result.ok) {
      this.reportBadgeAwards(result.newly);
      // Pass F: a successful bundle open marks the backup reminder as needed.
      recordBackupCrateOpened();
      if (result.completedCrates && result.completedCrates.length > 0) {
        const paid = new Set(this.cratePaid);
        for (const id of result.completedCrates) {
          if (isCrateId(id)) paid.add(id);
        }
        this.cratePaid = paid;
      }
    }
    this.applySave(this.save.current);
    // Badge or one-time milestone SPARKS can raise the saved balance after the spend.
    const shown =
      result.ok && this.coins !== result.balanceAfter ? { ...result, balanceAfter: this.coins } : result;
    this.lastLoot = shown;
    this.lastLootCrate = crate;
    this.lootUI.playBundle(shown, this.lootViewState());
  }

  /** Claim a full crate's one-time 40 SPARKS milestone; repeats pay 0. */
  private claimCrateMilestone(crateId: CrateId): void {
    if (this.screen !== 'collection' || !isCrateId(crateId)) return;
    const result = claimCrateMilestone(crateId, this.owned, this.cratePaid);
    if (!result.ok) {
      if (result.paidSet.size !== this.cratePaid.size) {
        this.cratePaid = result.paidSet;
        writeCratePaid(this.cratePaid);
        this.collectionUI.update(this.collectionViewState());
      }
      return;
    }
    this.cratePaid = result.paidSet;
    writeCratePaid(this.cratePaid);
    this.save.grantCrateMilestoneSparks(result.sparks);
    const suppressed = this.suppressSparksGain;
    this.suppressSparksGain = true;
    try {
      this.applySave(this.save.current, false, false);
    } finally {
      this.suppressSparksGain = suppressed;
    }
    this.collectionUI.update(this.collectionViewState());
  }

  /** Equip an owned collection skin once and refresh the open sheet. */
  private equipBoxSkin(id: string): void {
    if (this.screen !== 'collection' || !isSkinId(id)) return;
    if (!this.owned.has(id)) return;
    const changed = this.save.equipSkin(id);
    this.applySave(this.save.current);
    this.collectionUI.update(this.collectionViewState());
    if (changed && !this.calmPlayOn() && !this.reducedMotion) this.audio.play('equip');
  }

  // ------------------------------------------------------------------------
  // Share card
  // ------------------------------------------------------------------------

  /** The last-equipped owned skin. Locked or missing keys never reach the card badge. */
  private equippedShareSkinId(): string {
    return isSkinId(this.selectedSkinId) && this.owned.has(this.selectedSkinId)
      ? this.selectedSkinId
      : SKINS[0].id;
  }

  private openShareCard(data: ShareCardData): void {
    this.audio.play('click');
    this.shareUI.open({
      ...data,
      skinId: this.equippedShareSkinId(),
      ownedSkinIds: Array.from(this.owned),
      username:
        this.board?.isNameHidden?.(this.username) === true || this.boardSnapshot?.hidden === true
          ? undefined
          : this.username || undefined,
      locale: getLang(),
      reducedMotion: this.reducedMotion,
    });
  }

  private openShareFromClear(): void {
    if (this.screen !== 'clear') return;
    const def = this.activeLevel;
    const outcome = this.lastOutcome;
    const runLevel = def?.id ?? outcome?.level;
    const score = outcome?.score ?? 0;
    const best = outcome ? Math.max(outcome.previousBest, outcome.score) : 0;
    // PASS L item 8: only a cleared normal campaign run with a valid level shows the strip.
    const normalClear = !this.practiceMode && !this.chainMode;
    const validLevel =
      typeof runLevel === 'number' &&
      Number.isFinite(runLevel) &&
      Number.isInteger(runLevel) &&
      runLevel >= 1 &&
      runLevel <= MAX_LEVEL;
    this.openShareCard({
      mode: 'campaign',
      cleared: normalClear && validLevel,
      score,
      best,
      newBest: outcome?.newBest ?? false,
      level: runLevel ?? 1,
      stars: outcome?.stars ?? 0,
    });
  }

  private openShareFromFail(): void {
    if (this.screen !== 'fail') return;
    const fail = this.lastFail;
    const level = fail?.level ?? this.activeLevel?.id ?? this.pendingLevel;
    const score = fail?.score ?? Math.max(0, Math.floor(this.engine.score));
    const best = Math.max(fail?.best ?? 0, score);
    this.openShareCard({
      mode: 'campaign',
      cleared: false,
      score,
      best,
      newBest: fail?.newBest ?? false,
      level,
      stars: 0,
    });
  }

  private openShareFromGameOver(): void {
    if (this.screen !== 'gameover') return;
    const score = this.lastRun?.score ?? Math.max(0, Math.floor(this.engine.score));
    const best = Math.max(this.runResult?.best ?? this.best, score);
    this.openShareCard({
      mode: 'infinite',
      cleared: false,
      score,
      best,
      newBest: this.runResult?.isRecord ?? false,
    });
  }

  /** Shop/collection preview: share the equipped owned skin, never the previewed locked skin. */
  private openShareFromPreview(skinId: string | null): void {
    void skinId;
    this.openShareCard({
      mode: 'infinite',
      cleared: false,
      score: this.best,
      best: this.best,
      newBest: false,
    });
  }

  /** PASS I item 3 + PASS L item 12: real end-card values for the local result image. */
  private resultSaveData(id: ResultSaveId): ResultImageInput | null {
    const shared = {
      username:
        this.board?.isNameHidden?.(this.username) === true || this.boardSnapshot?.hidden === true
          ? null
          : this.username || null,
      hideName: readShareHideName(),
      skinId: this.save.current.skin,
      ownedSkinIds: this.save.current.owned,
    };
    if (id === 'clear') {
      if (this.screen !== 'clear') return null;
      const outcome = this.lastOutcome;
      const def = this.activeLevel;
      if (!outcome && !def) return null;
      const runLevel = def?.id ?? outcome?.level;
      const score = outcome?.score ?? Math.max(0, Math.floor(this.engine.score));
      const best = outcome ? Math.max(outcome.previousBest, outcome.score) : score;
      // PASS L item 8: only a cleared normal campaign run with a valid level shows the strip.
      const normalClear = !this.practiceMode && !this.chainMode;
      const validLevel =
        typeof runLevel === 'number' &&
        Number.isFinite(runLevel) &&
        Number.isInteger(runLevel) &&
        runLevel >= 1 &&
        runLevel <= MAX_LEVEL;
      return {
        ...shared,
        mode: 'campaign',
        level: runLevel ?? 1,
        score,
        best,
        cleared: normalClear && validLevel,
      };
    }
    if (id === 'fail') {
      if (this.screen !== 'fail' || !this.lastFail) return null;
      const fail = this.lastFail;
      return { ...shared, mode: 'campaign', level: fail.level, score: fail.score, best: fail.best, cleared: false };
    }
    if (id === 'over') {
      if (this.screen !== 'gameover') return null;
      const score = this.lastRun?.score ?? Math.max(0, Math.floor(this.engine.score));
      const best = Math.max(this.runResult?.best ?? this.best, score);
      return { ...shared, mode: 'infinite', score, best, cleared: false };
    }
    if (id === 'practice') {
      if (this.screen !== 'practice-result') return null;
      const level = this.activeLevel?.id ?? this.practiceLast.level ?? this.pendingLevel;
      const score = Math.max(0, Math.floor(this.engine.score));
      const best = Math.max(score, Math.max(0, Math.floor(this.best)));
      return { ...shared, mode: 'practice', level, score, best, cleared: false };
    }
    if (id === 'daily') {
      if (this.screen !== 'daily-result' || !this.dailyChallengeResult) return null;
      const result = this.dailyChallengeResult;
      return { ...shared, mode: 'daily', score: result.score, best: result.best, cleared: false };
    }
    return null;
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
    const sizeChanged = this.lastCssW !== cssW || this.lastCssH !== cssH;
    this.lastCssW = cssW;
    this.lastCssH = cssH;
    // Rotate or resize during a live duel pauses the run; the duel sim is never resized,
    // so the orb does not move when the bands change.
    if (sizeChanged && this.screen === 'duel-run') this.pauseDuel(true);

    this.renderer.resize(cssW, cssH, dpr);
    const worldW = this.renderer.worldW;

    // Keep the solo/campaign field state current so leaving a duel never needs a resize.
    if (this.fieldFixed) {
      this.bottomOffset = 150;
      this.engine.resize(1000, 1000, 150);
    } else {
      const scale = cssH / WORLD_HEIGHT;
      const insets = this.readInsets();
      const hasPads = this.app.classList.contains('has-touch');
      const padReserve = hasPads ? insets.bottom + 10 + 68 + 10 : insets.bottom;
      const needed = (padReserve + (PLAYER.radius + 12) * scale) / scale;
      this.bottomOffset = clamp(Math.max(PLAYER.restOffset, needed), PLAYER.restOffset, 240);
      this.engine.resize(worldW, WORLD_HEIGHT, this.bottomOffset);
    }

    if (this.isDuelScreen()) {
      this.layoutDuel(cssW);
      return;
    }

    if (this.isQuickScreen()) {
      this.layoutQuick(cssW);
      return;
    }

    this.input.setDragBand(-Infinity, Infinity);
    if (this.fieldFixed) {
      // Campaign: fixed 1000 x 1000 field centered in the canvas; orb at y=850 (bottomOffset 150).
      const rect = this.renderer.fieldRect;
      const minX = PLAYER.radius + PLAYER.sidePadding;
      const maxX = 1000 - PLAYER.radius - PLAYER.sidePadding;
      this.input.setField(rect.x, rect.w, cssW);
      this.input.setBounds(minX, maxX, 1000);
      this.input.setTargetX(this.engine.player.x);
      return;
    }

    this.input.setField(0, cssW, cssW);
    const minX = PLAYER.radius + PLAYER.sidePadding;
    const maxX = worldW - PLAYER.radius - PLAYER.sidePadding;
    this.input.setBounds(minX, maxX, worldW);
    this.input.setTargetX(this.engine.player.x);
  }

  /** Duel: fixed 1000 x 1000 world letterboxed in the playfield band between HUD and action bar. */
  private layoutDuel(cssW: number): void {
    const band = this.duelUI.fieldRect();
    const size = Math.max(1, Math.min(band.w, band.h));
    const scale = size / DUEL.worldW;
    const fieldW = DUEL.worldW * scale;
    const fieldH = DUEL.worldH * scale;
    const fieldX = band.x + (band.w - fieldW) / 2;
    const fieldY = band.y + (band.h - fieldH) / 2;
    this.duelField = {
      x: fieldX,
      y: fieldY,
      w: fieldW,
      h: fieldH,
      band: { x: band.x, y: band.y, w: band.w, h: band.h },
    };
    this.input.setField(fieldX, fieldW, cssW);
    this.input.setBounds(
      PLAYER.radius + PLAYER.sidePadding,
      DUEL.worldW - PLAYER.radius - PLAYER.sidePadding,
      DUEL.worldW,
    );
    this.input.setDragBand(band.y, band.y + band.h);
    if (this.duelSim) this.input.setTargetX(this.duelSim.player.x);
  }

  /** Quick match: fixed 1000 x 1000 world letterboxed in the playfield band. */
  private layoutQuick(cssW: number): void {
    const band = this.quickUI.fieldRect();
    const size = Math.max(1, Math.min(band.w, band.h));
    const scale = size / DUEL.worldW;
    const fieldW = DUEL.worldW * scale;
    const fieldH = DUEL.worldH * scale;
    const fieldX = band.x + (band.w - fieldW) / 2;
    const fieldY = band.y + (band.h - fieldH) / 2;
    this.quickField = {
      x: fieldX,
      y: fieldY,
      w: fieldW,
      h: fieldH,
      band: { x: band.x, y: band.y, w: band.w, h: band.h },
    };
    this.input.setField(fieldX, fieldW, cssW);
    this.input.setBounds(
      PLAYER.radius + PLAYER.sidePadding,
      DUEL.worldW - PLAYER.radius - PLAYER.sidePadding,
      DUEL.worldW,
    );
    this.input.setDragBand(band.y, band.y + band.h);
    if (this.quickRun) this.input.setTargetX(this.quickRun.sim.player.x);
  }

  // ------------------------------------------------------------------------
  // Main loop
  // ------------------------------------------------------------------------

  private readonly frame = (now: number): void => {
    if (this.destroyed) return;
    const frameStart = this.perf.enabled ? performance.now() : 0;
    const inRun =
      this.screen === 'playing' ||
      this.screen === 'paused' ||
      this.screen === 'duel-run' ||
      this.screen === 'duel-paused' ||
      this.screen === 'quick';
    this.canvasWatchdog.setLive(inRun);
    this.canvasWatchdog.tick(now);
    this.audio.setMusicMode(inRun ? 'run' : 'menu');
    if (this.screen === 'menu') this.updateNewsGate();
    this.raf = requestAnimationFrame(this.frame);
    if (this.lastNow === 0) this.lastNow = now;
    const rawDt = Math.max(0, (now - this.lastNow) / 1000);
    this.lastNow = now;
    // Clamp long frames (tab switches, hitches) so the simulation never jumps.
    const dt = Math.min(rawDt, 0.05);
    if (this.isDuelScreen()) {
      this.updateDuel(Math.min(rawDt, 0.25));
      this.safeCanvasDraw(() => this.renderDuelFrame(dt));
      this.perf.endFrame(rawDt, performance.now() - frameStart, this.engine);
      return;
    }
    if (this.isQuickScreen()) {
      this.updateQuick(Math.min(rawDt, 0.25));
      this.safeCanvasDraw(() => this.renderQuickFrame(dt));
      this.perf.endFrame(rawDt, performance.now() - frameStart, this.engine);
      return;
    }
    // Loot and collection are DOM overlays; skip the canvas render underneath them.
    if (this.screen === 'loot' || this.screen === 'collection') {
      this.perf.endFrame(rawDt, performance.now() - frameStart, this.engine);
      return;
    }
    this.update(dt);
    // Keep Q1 canvas confetti and edge flash moving on result / menu screens without touching paused gameplay.
    if (this.screen !== 'playing' && this.screen !== 'paused') this.engine.updateOverlay(dt);
    const mode = this.screen === 'playing' ? 'playing' : this.screen === 'paused' ? 'paused' : 'menu';
    this.safeCanvasDraw(() => this.renderer.render(dt, mode, this.engine));
    this.perf.endFrame(rawDt, performance.now() - frameStart, this.engine);
  };

  /** Draw errors must not break the frame loop while the probe waits to recover. */
  private safeCanvasDraw(draw: () => void): void {
    try {
      draw();
    } catch (error) {
      if (this.canvasDrawErrorLogged) return;
      this.canvasDrawErrorLogged = true;
      try {
        console.warn('[NEON DODGE] Canvas draw failed; waiting for canvas recovery.', error);
      } catch {
        /* Logging must never break the loop. */
      }
    }
  }

  private logCanvasRecovery(message: string, error?: unknown): void {
    const detail = error === undefined ? '' : error instanceof Error ? ` ${error.message || error.name}` : ` ${String(error)}`;
    const line = `${message}${detail}`.trim();
    try {
      console.warn(`[NEON DODGE] ${line}`);
    } catch {
      /* Ignore console failures. */
    }
    try {
      recordError(this.screen, line);
    } catch {
      /* Logging must never break the app. */
    }
  }

  /**
   * Rebuild the main canvas and its 2D contexts once after three failed probes.
   * Keeps engine, input field and screen state; drops baked sprites to rebuild on demand.
   */
  private recoverGameCanvas(): void {
    const oldCanvas = document.getElementById('game') as HTMLCanvasElement | null;
    if (!oldCanvas || !oldCanvas.parentElement) {
      this.logCanvasRecovery('Canvas recovery failed: the game canvas is missing.');
      return;
    }
    let nextCanvas: HTMLCanvasElement;
    try {
      nextCanvas = document.createElement('canvas');
      for (const attr of Array.from(oldCanvas.attributes)) {
        if (attr.name === 'width' || attr.name === 'height') continue;
        nextCanvas.setAttribute(attr.name, attr.value);
      }
      if (nextCanvas.id !== 'game') nextCanvas.id = 'game';
    } catch (error) {
      this.logCanvasRecovery('Canvas recovery failed: could not create the new canvas.', error);
      return;
    }
    if (!this.renderer.adoptCanvas(nextCanvas)) {
      releaseCanvas(nextCanvas);
      this.logCanvasRecovery('Canvas recovery failed: the new 2D context is not available.');
      return;
    }
    try {
      oldCanvas.replaceWith(nextCanvas);
    } catch (error) {
      // Restore the renderer's old canvas when the DOM swap fails.
      this.renderer.adoptCanvas(oldCanvas);
      releaseCanvas(nextCanvas);
      this.logCanvasRecovery('Canvas recovery failed: could not replace the canvas.', error);
      return;
    }
    releaseCanvas(oldCanvas);
    try {
      this.input.rebindCanvas(nextCanvas);
    } catch (error) {
      this.logCanvasRecovery('Canvas recovery warning: input did not rebind.', error);
    }
    try {
      glowCache.clear();
    } catch {
      /* Cache clear is best effort. */
    }
    try {
      this.layout();
    } catch (error) {
      this.logCanvasRecovery('Canvas recovery warning: layout failed.', error);
    }
    this.canvasDrawErrorLogged = false;
    this.showScreenReloadedChip();
    this.logCanvasRecovery('Canvas context recovered; screen reloaded. Run state kept.');
  }

  private showScreenReloadedChip(): void {
    const chip = document.getElementById('screen-reloaded-chip');
    if (!chip) return;
    this.screenReloadedChip = chip;
    if (this.screenReloadedTimer) window.clearTimeout(this.screenReloadedTimer);
    chip.hidden = false;
    announce(getLang() === 'zh' ? '画面已重新载入' : 'Screen reloaded');
    this.screenReloadedTimer = window.setTimeout(() => {
      this.screenReloadedTimer = 0;
      if (this.screenReloadedChip) this.screenReloadedChip.hidden = true;
    }, 4000);
  }

  private renderDuelFrame(dt: number): void {
    const s = this.screen;
    const frozenResult =
      s === 'duel-setter-result' || s === 'duel-win' || s === 'duel-loss' || s === 'duel-draw';
    if ((s === 'duel-run' || s === 'duel-paused' || frozenResult) && this.duelSim) {
      const alpha = s === 'duel-run' ? clamp(this.duelAccumulator / DUEL.stepDt, 0, 1) : 1;
      this.renderer.renderDuel(dt, duelView(this.duelSim, alpha), this.duelField.band);
    } else {
      this.renderer.render(dt, 'menu', this.engine);
    }
  }

  private renderQuickFrame(dt: number): void {
    const view = this.quickState.view;
    const showRun =
      this.quickRun !== null &&
      (view === 'ready' || view === 'racing' || view === 'waiting_rival' || view === 'result' || view === 'rematch_wait' || view === 'bot_race');
    if (showRun && this.quickRun) {
      this.renderer.renderDuel(dt, duelView(this.quickRun.sim, 1), this.quickField.band, this.duelPowerRenderCue());
    } else {
      this.renderer.render(dt, 'menu', this.engine);
    }
  }

  /** Q1: one canvas confetti burst per run when the live score first passes the stored best. */
  private triggerNewBestFx(): void {
    if (this.newBestFxShown) return;
    this.newBestFxShown = true;
    this.engine.confettiBurst('newBest');
  }

  private update(dt: number): void {
    if (this.screen !== 'playing') return;
    if (this.onboardingActive) {
      this.updateTutorial(dt);
      this.ui.setCountdown(null);
      return;
    }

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

    if (
      this.dailyChallengeMode &&
      this.engine.mode === 'running' &&
      this.engine.time >= DAILY_CHALLENGE_CAP_MS / 1000 - 1e-9
    ) {
      this.finishDailyChallenge('cap');
      return;
    }
    const control = this.input.getState();
    this.engine.update(dt, control);
    // A campaign win switches to the clear card inside the event handler.
    if (this.screen !== 'playing') return;
    if (this.practiceMode && !this.practiceHalfway) {
      this.recordPracticeReviewAt(this.practiceReviewElapsedMs());
    }
    // Boss Chain: a live fight that runs past its live practice cap fails at once.
    if (this.chainMode && this.activeLevel && this.engine.mode === 'running') {
      const capMs = bossPracticeEntry(this.activeLevel.id)?.capMs ?? Math.round(this.activeLevel.target * 1000);
      if (this.engine.time * 1000 > capMs) {
        this.finishChainFail('timeout');
        return;
      }
    }
    if (
      this.dailyChallengeMode &&
      this.engine.mode === 'running' &&
      this.engine.time >= DAILY_CHALLENGE_CAP_MS / 1000
    ) {
      this.finishDailyChallenge('cap');
      return;
    }
    // Infinite survival time stat checkpoint every 30 s alive (never paused, never on quit).
    if (
      !this.activeLevel &&
      !this.dailyChallengeMode &&
      this.engine.mode !== 'dying' &&
      this.engine.time >= this.infiniteTimeNext
    ) {
      const seconds = Math.floor(this.engine.time);
      const award = this.save.noteInfiniteTime(seconds, this.campaignStore.current, this.todayKey());
      if (award.changed) {
        this.reportBadgeAwards(award.newly);
        this.applySave(this.save.current, false, false);
      }
      this.infiniteTimeNext = Math.floor(this.engine.time / 30) * 30 + 30;
    }
    this.ui.setCombo(this.engine.combo);
    if (control.axis !== 0) this.input.setTargetX(this.engine.player.x);
    this.updatePadFade();

    if (!this.activeLevel && !this.dailyChallengeMode) this.checkInfiniteAchievements();
    const level = this.activeLevel;
    // BEST chip (Infinite): pulse once when the live score first passes the stored best.
    if (!level && !this.dailyChallengeMode && this.best > 0 && this.engine.score > this.best) {
      if (!this.bestPassed) {
        this.bestPassed = true;
        this.ui.pulseHudBest();
        this.audio.play('new-best');
        this.triggerNewBestFx();
      }
      this.ui.setHudBest(Math.floor(this.engine.score));
    } else if (!this.practiceMode && level && this.engine.score > this.campaignBest) {
      if (!this.bestPassed) {
        this.bestPassed = true;
        this.ui.pulseHudBest();
        this.audio.play('new-best');
        this.triggerNewBestFx();
      }
      this.ui.setHudBest(Math.floor(this.engine.score));
    }

    this.ui.setHudNewBest(this.bestPassed && this.engine.mode !== 'dying' && this.engine.score > 0);

    if (this.engine.mode === 'dying') {
      this.deathTimer -= dt;
      if (this.deathTimer <= 0) {
        if (this.dailyChallengeMode) this.finishDailyChallenge('hit');
        else if (level) this.finishCampaignFail(level);
        else this.finishRun();
        return;
      }
    }

    // Animated HUD counter eases toward the true score.
    const score = this.engine.score;
    this.displayScore += (score - this.displayScore) * smoothFactor(14, dt);
    if (Math.abs(score - this.displayScore) < 0.5) this.displayScore = score;
    if (level) {
      if (level.boss3) {
        this.ui.updateHud(this.displayScore, this.engine.time, this.engine.shieldTime, '', this.engine.shieldCharges);
        this.ui.updateBossHud(this.engine.boss3Info);
      } else if (level.boss5) {
        this.ui.updateHud(this.displayScore, this.engine.time, this.engine.shieldTime, '', this.engine.shieldCharges);
        this.ui.updateBossHud(this.engine.boss5Info);
      } else if (level.boss4) {
        this.ui.updateHud(this.displayScore, this.engine.time, this.engine.shieldTime, '', this.engine.shieldCharges);
        this.ui.updateBossHud(this.engine.boss4Info);
      } else {
        const left = Math.max(0, Math.ceil(level.target - this.engine.time));
        this.ui.updateHud(this.displayScore, this.engine.time, this.engine.shieldTime, `${left} s`, this.engine.shieldCharges);
        const g = this.engine.gauntletInfo;
        const pips = this.practiceMode
          ? null
          : level.gauntlet
            ? g
              ? g.active
                ? Math.max(1, g.wave)
                : g.done
                  ? 3
                  : 0
              : 0
            : null;
        const tagName = level.gauntlet?.boss ? 'BOSS' : 'GAUNTLET';
        const tag =
          !this.practiceMode && level.gauntlet && g && (g.active || g.done)
            ? `${tagName} ${Math.min(3, Math.max(1, g.wave))}/3`
            : null;
        this.ui.updateCampaignHud(this.engine.time, level.target, pips, tag);
      }
    } else {
      this.ui.updateHud(this.displayScore, this.engine.time, this.engine.shieldTime, null, this.engine.shieldCharges);
    }
    this.ui.updateFever(this.engine.feverTime, JUICE.feverDuration);
    if (!level) {
      const info = levelInfo(this.engine.level);
      this.ui.setLevel(
        this.engine.level,
        info.name,
        infiniteMultiplierFor(this.engine.time),
        this.dailyChallengeMode ? dailyChallengeSpeedFor(this.engine.time) : infiniteSpeedFor(this.engine.time),
      );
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
    if (this.screen === 'daily-result') {
      this.retryDailyChallenge();
      return;
    }
    if (this.dailyChallengeMode) {
      this.quitDailyChallenge();
      return;
    }
    if (this.screen === 'gameover' && performance.now() < this.resultGuardUntil) return;
    if (this.screen === 'paused' && this.chainMode) {
      this.finishChainFail('quit');
      return;
    }
    if (this.screen === 'paused' && this.activeLevel) {
      if (this.practiceMode && this.practiceHalfway) this.startHalfwayPractice(this.activeLevel.id);
      else if (this.practiceMode) this.startPracticeLevel(this.activeLevel.id);
      else this.startCampaignLevel(this.activeLevel.id, false, false, true);
      return;
    }
    this.startRun(true);
  }

  private nextEndRunId(kind: string): string {
    this.endRunSeq += 1;
    this.endRunId = `${kind}:${this.endRunSeq}`;
    return this.endRunId;
  }

  private startRun(instant = false): void {
    this.nextEndRunId('infinite');
    this.applyBgThemeForRun();
    writeModeContinue('inf');
    this.clearDailyRunState();
    this.hideBackupReminderCard();
    this.closeOnboardingView();
    this.runEndedAt = 0;
    if (this.isDuelScreen()) this.endDuelSession(true);
    this.setFieldMode(false);
    this.chainMode = false;
    this.clearChainTimer();
    this.practiceMode = false;
    this.ui.setPracticeActive(false);
    this.practiceHalfway = false;
    this.ui.setPracticeHalfway(false);
    this.activeLevel = null;
    this.ui.cancelSequences();
    this.ui.setHudNewBest(false);
    this.ui.setCombo(0);
    this.ui.setCampaignHud(false);
    this.ui.hideBanner();
    this.audio.stopAll();
    if (!instant) this.audio.play('start');
    this.ui.clearGameOver();
    this.screen = 'playing';
    this.syncChainAudio();
    this.ui.setState('playing');
    announce(t('vo.runStartInfinite', getLang()));

    this.runSteady = false;
    this.engine.reset({ width: this.renderer.worldW, height: WORLD_HEIGHT, bottomOffset: this.bottomOffset });
    // Wave 5b: an Infinite run starts with the first modifier on.
    if (modifierForTime(0)) recordInfiniteModifierRun();
    this.displayScore = 0;
    this.deathTimer = 0;
    this.readyTimer = 0;
    this.readyIndex = -1;
    this.goFlash = 0;
    this.lastSparks = 0;
    this.lastBreakdown = { score: 0, smash: 0, best: 0, daily: 0 };
    this.bestPassed = false;
    this.newBestFxShown = false;
    this.runStars = 0;
    this.shieldUsedThisRun = false;
    this.redlineChecked = false;
    this.marathonChecked = false;
    // New run: allow one commit, one leaderboard submit, and ignore any older rank result.
    this.boardSeq++;
    this.questRunId = this.nextQuestRunId();
    this.runCommitted = false;
    this.runResult = null;
    this.runSubmitted = false;
    this.runNoted = false;
    this.runHistoryAdded = false;
    this.runTookHit = false;
    this.infiniteTimeNext = 30;
    this.resetReviveState();
    this.lastRun = null;
    this.lastFail = null;
    this.overRankText = '';
    this.rivalLine = null;
    this.ui.setOverRival(null);
    this.boardUI.setRival(null);
    this.lastSubmitOutcome = null;
    this.armRunTicket();
    this.ui.setPadsDimmed(false);
    this.ui.setEdgeGlow(0);
    this.ui.setHudBest(this.best);
    this.ui.updateHud(0, 0, 0);
    // Short READY / GO cue. It never blocks play: the run starts on the first frame.
    if (instant || this.reducedMotion) {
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
  // Pass D "What's new" card (Home only, after onboarding and update prompt)
  // ------------------------------------------------------------------------

  /** Called by main after the service worker update-prompt check has settled. */
  releaseNewsAfterUpdateCheck(): void {
    this.newsBootReady = true;
    this.maybeShowNews();
  }

  /** Dismiss/close the card and remember it. Only the card's own close paths write the flag. */
  private dismissNewsCard(): void {
    markNewsSeen();
    this.newsSeen = NEWS_SEEN_VALUE;
    this.maybeShowBackupReminder();
  }

  /** Keep the card behind onboarding and any update prompt, and never mid-run or in a modal. */
  private updateNewsGate(): void {
    const updatePrompt = document.getElementById('sw-update');
    if (this.newsBootReady && this.newsUI.isOpen && updatePrompt && !updatePrompt.hidden) {
      // An update prompt arrived first: hide without marking seen and wait for it to close.
      this.newsUI.suspend();
    }
    if (!this.newsUI.isOpen && this.newsSeen !== NEWS_SEEN_VALUE) this.maybeShowNews();
  }

  private maybeShowNews(): void {
    if (this.destroyed || this.newsUI.isOpen) return;
    const updatePrompt = document.getElementById('sw-update');
    const show = canShowNews({
      seen: this.newsSeen === NEWS_SEEN_VALUE,
      onHome: this.screen === 'menu',
      onboardingOpen: this.onboardingUI.isOpen || this.calmTourUI.isOpen,
      onboardingActive: this.onboardingActive,
      duelRoute: window.location.hash.startsWith('#d/'),
      updatePrompt: updatePrompt !== null && !updatePrompt.hidden,
      bootReady: this.newsBootReady,
    });
    if (!show) return;
    this.hideBackupReminderCard();
    this.newsUI.setMotion(readCalmPlayMode(this.app), this.reducedMotion);
    this.newsUI.open(readNewsLocale());
  }

  // ------------------------------------------------------------------------
  // First-run onboarding
  // ------------------------------------------------------------------------

  /** Load nd.* first-run state: default name, auto control mode, saved beat. */
  private initFirstRunState(): void {
    const lang = getLang();
    if (typeof document !== 'undefined') document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    const done = isTutorialDone(this.save.current);
    const storedLegacyRaw = this.usernameRaw;
    const legacyResult = storedLegacyRaw ? validateName(storedLegacyRaw) : null;
    const storedLegacy = legacyResult?.ok ? legacyResult.cleaned : '';
    const storedNdRaw = readString(FIRST_RUN_KEYS.name, '');
    const ndResult = storedNdRaw ? validateName(storedNdRaw) : null;
    const storedNd = ndResult?.ok ? ndResult.cleaned : '';
    if (legacyResult && !legacyResult.ok) {
      // UGC: keep an invalid saved name untouched for the rename banner/dialog.
      this.username = '';
      this.usernameExplicit = false;
      this.usernameRaw = storedLegacyRaw;
    } else if (storedLegacy) {
      this.username = storedLegacy;
      this.usernameExplicit = !isDefaultName(storedLegacy);
      this.usernameRaw = storedLegacyRaw;
    } else if (storedNd) {
      this.username = storedNd;
      this.usernameExplicit = !isDefaultName(storedNd);
      this.usernameRaw = this.usernameExplicit ? storedNd : '';
    } else {
      this.username = defaultName(lang);
      this.usernameExplicit = false;
      this.usernameRaw = '';
    }
    if (!this.usernameExplicit && this.username) this.username = defaultName(lang);
    const storedMode = readControlMode();
    this.controlMode = storedMode ?? (done && this.save.current.controls === 'keys' ? 'keys' : detectControlMode());
    // Fresh save: make the selected auto control mode the live controls mode.
    if (!done && this.save.current.onboarded === false) {
      if (this.controlMode === 'keys' && this.save.current.controls !== 'keys') this.save.setControls('keys');
      if (this.controlMode === 'touch' && this.save.current.controls === 'keys') this.save.setControls('drag');
    }
    initFirstRunKeys(this.save.current, this.controlMode, this.username || defaultName(lang));
    // P1 launch card owns nd.seenIntro until Start; do not mark the tutorial as seen on boot.
    const deepDuel = typeof window !== 'undefined' && window.location.hash.startsWith('#d/');
    if (this.launchPending && !deepDuel) {
      try {
        window.localStorage.removeItem(FIRST_RUN_KEYS.seenIntro);
      } catch {
        /* Storage blocked: the in-memory launch card still shows once. */
      }
    }
    this.tutorialBeat = done ? 0 : readTutorialBeat();
    this.boardUI.setUsername(this.username, this.usernameRaw || this.username);
    this.boardUI.refreshCopy();
    this.ui.setControlMode(this.controlMode);
  }

  /** Reload mid-tutorial: resume the saved beat behind the splash. Fresh saves stay on Home. */
  private resumeTutorialIfNeeded(): void {
    if (this.calmTourUI.isOpen) return;
    if (window.location.hash.startsWith('#d/')) return;
    if (isTutorialDone(this.save.current)) return;
    if (!hasSeenIntro()) return;
    if (!isTutorialActive() && readTutorialBeat() === 0) return;
    if (this.screen !== 'menu') return;
    this.startTutorial(this.tutorialBeat, true);
  }

  /** First-run guide gate: only a fresh save without nd.tour.done sees it, on first Home arrival. */
  private openCalmTourIfNeeded(): boolean {
    if (this.calmTourUI.isOpen) return true;
    if (this.firstRunGuideShown) return false;
    if (this.screen !== 'menu') return false;
    if (this.overlayDialogOpen() || this.newsUI.isOpen || this.shareUI.openState) return false;
    const freshSave = !isTutorialDone(this.save.current);
    if (!shouldShowCalmTour(freshSave)) return false;
    this.firstRunGuideShown = true;
    this.calmTourUI.open();
    return true;
  }

  /** Start writes the flag once, closes the guide and starts the first run; Skip writes it once and stays on Home. */
  private finishCalmTour(reason: CalmTourFinishReason): void {
    this.calmTourUI.close();
    this.firstRunGuideShown = true;
    markCalmTourDone();
    if (reason === 'start') {
      this.startCampaignLevel(ONBOARDING_LEVEL);
    }
  }

  /** Home Play: the guide is the single first-run entry; Home Play starts level 1 directly. */
  private startHomePlay(): void {
    if (this.screen !== 'menu' || this.calmTourUI.isOpen) return;
    if (this.openCalmTourIfNeeded()) return;
    this.audio.play('click');
    this.startCampaignLevel(ONBOARDING_LEVEL);
  }

  /** PASS G item 1: refresh the Home Continue button from nd.st.last and current unlocks. */
  private refreshHomeContinue(): void {
    const target = resolveHomeContinue(readHomeContinueRaw(), this.campaignStore.current);
    if (!target) {
      this.ui.setHomeContinue(null);
      return;
    }
    const lang = getLang();
    const title = homeContinueTitle(lang);
    const sub = homeContinueSub(target, lang);
    const contLang = getLang();
    this.ui.setHomeContinue({
      title,
      sub,
      ariaLabel: formatString(t('vo.continue', contLang), { mode: sub }),
    });
  }

  /** Home Continue: open the stored mode or level setup screen, never start a run. */
  private openHomeContinue(): void {
    if (this.screen !== 'menu') return;
    const target = resolveHomeContinue(readHomeContinueRaw(), this.campaignStore.current);
    if (!target) {
      this.refreshHomeContinue();
      return;
    }
    if (target.kind === 'camp') {
      if (!this.calm) this.audio.play('click');
      this.openIntro(target.level, false);
      return;
    }
    if (target.kind === 'inf') {
      if (!this.calm) this.audio.play('click');
      this.openInfiniteSetup();
      return;
    }
    if (target.kind === 'daily') {
      this.openDailyHub();
      return;
    }
    if (!this.calm) this.audio.play('click');
    this.openDuelLobby();
  }

  /** Infinite setup opened from Continue: shows the mode card without starting a run. */
  private openInfiniteSetup(): void {
    if (this.screen !== 'menu') return;
    this.setFieldMode(false);
    this.activeLevel = null;
    this.audio.stopAll();
    this.screen = 'infinite';
    this.ui.setState('infinite');
    this.layout();
  }

  private startInfiniteFromSetup(): void {
    if (this.screen !== 'infinite') return;
    this.startRun();
  }

  private closeInfiniteSetup(): void {
    if (this.screen !== 'infinite') return;
    this.screen = 'menu';
    this.ui.setState('menu');
    this.refreshHomeContinue();
    if (!this.calm) this.audio.play('click');
  }

  /** Load level 1 behind the tutorial and show the saved beat. No cover, no intro card. */
  private startTutorial(beat = 0, quiet = false): void {
    this.startCampaignLevel(ONBOARDING_LEVEL, true, quiet);
    this.onboardingActive = true;
    this.tutorialBeat = Math.max(0, Math.min(TUTORIAL_BEATS.length - 1, Math.trunc(beat)));
    this.tutorialHold = 0;
    this.tutorialBeatStartX = this.engine.player.x;
    this.input.reset(this.engine.player.x);
    this.input.setEnabled(true);
    saveTutorialBeat(this.tutorialBeat);
    markTutorialActive();
    this.onboardingUI.openTutorial(this.tutorialBeat);
    this.app.dataset.onboarding = 'tutorial';
    this.app.dataset.tutorialBeat = String(this.tutorialBeat);
  }

  /** Tutorial frame: hazards and timer stay frozen; only the orb moves. */
  private updateTutorial(dt: number): void {
    if (!this.onboardingActive) return;
    const control = this.input.getState();
    this.updateTutorialOrb(dt, control);
    const beat = TUTORIAL_BEATS[this.tutorialBeat];
    const p = this.engine.player;
    if (beat.id === 'turn') {
      // First tap or arrow key turns the orb and advances from beat 1 to beat 2.
      if (Math.abs(p.x - this.tutorialBeatStartX) > 20 || control.axis !== 0) this.advanceTutorial();
    } else if (beat.id === 'slow') {
      // Quick taps never advance beat 2: the player must hold for the slow beat.
      if (this.input.isSlowHeld()) this.tutorialHold += dt;
      else this.tutorialHold = 0;
      if (this.tutorialHold * 1000 >= TUTORIAL_HOLD_MS) this.advanceTutorial();
    } else {
      // Frozen hazards: one more turn/dodge movement completes the tutorial.
      if (Math.abs(p.x - this.tutorialBeatStartX) > 40 || control.axis !== 0) this.finishOnboarding();
    }
  }

  private advanceTutorial(): void {
    if (!this.onboardingActive) return;
    if (this.tutorialBeat >= TUTORIAL_BEATS.length - 1) {
      this.finishOnboarding();
      return;
    }
    this.tutorialBeat++;
    this.tutorialHold = 0;
    this.tutorialBeatStartX = this.engine.player.x;
    saveTutorialBeat(this.tutorialBeat);
    this.onboardingUI.setBeat(this.tutorialBeat);
    this.app.dataset.tutorialBeat = String(this.tutorialBeat);
  }

  /** Gentle orb movement during the tutorial: no hazards, no score, no timer. */
  private updateTutorialOrb(dt: number, control = this.input.getState()): void {
    const p = this.engine.player;
    const worldW = this.fieldFixed ? 1000 : this.renderer.worldW;
    const minX = p.radius + PLAYER.sidePadding;
    const maxX = worldW - p.radius - PLAYER.sidePadding;
    const prevX = p.x;
    const speedScale =
      typeof control.speedScale === 'number' && Number.isFinite(control.speedScale)
        ? clamp(control.speedScale, 0.5, 1.5)
        : 1;
    if (control.dragTargetX !== null) {
      const target = clamp(control.dragTargetX, minX, maxX);
      if (control.snap) p.x = target;
      else p.x += (target - p.x) * (1 - Math.exp(-PLAYER.dragFollow * speedScale * dt));
    } else if (control.axis !== 0) {
      p.x += control.axis * PLAYER.padSpeed * speedScale * dt;
    }
    p.x = clamp(p.x, minX, maxX);
    const vx = (p.x - prevX) / Math.max(dt, 0.0001);
    p.vx += (vx - p.vx) * smoothFactor(14, dt);
    p.tilt = clamp(p.vx / 950, -1, 1);
  }

  /** Tutorial done: remember it and start the live level 1 run at time 0. */
  private finishOnboarding(): void {
    if (!this.onboardingActive) return;
    this.onboardingActive = false;
    this.onboardingUI.close();
    delete this.app.dataset.onboarding;
    delete this.app.dataset.tutorialBeat;
    this.markOnboardingDone();
    // The tutorial held level 1 at time 0: start the real run with a calm READY cue.
    if (this.reducedMotion) {
      this.cueTimer = 0;
      this.cueStage = 2;
      this.ui.setCountdown(null);
    } else {
      this.cueTimer = 0.9;
      this.cueStage = 0;
      this.ui.setCountdown('READY');
    }
    this.engine.grantMercy();
    this.input.reset(this.engine.player.x);
    this.input.setEnabled(true);
    this.audio.play('start');
  }

  /** One Skip tap on the 44 px target skips the remaining beats and starts level 1. */
  private skipOnboarding(): void {
    if (!this.onboardingActive) return;
    this.finishOnboarding();
  }

  private markOnboardingDone(): void {
    markTutorialDone();
    this.save.setOnboarded();
    this.applySave(this.save.current);
    // The tutorial replaces the old first-run drag hint.
    writeBool(STORAGE_KEYS.hintShown, true);
  }

  private closeOnboardingView(): void {
    this.onboardingActive = false;
    this.onboardingUI.close();
    delete this.app.dataset.onboarding;
    delete this.app.dataset.tutorialBeat;
  }

  /** EN / 中文 switch on Home. Default untyped names follow the active language. */
  private toggleLanguage(): void {
    const next = getLang() === 'en' ? 'zh' : 'en';
    this.save.setLang(next);
    this.changeLanguage(next);
    this.refreshHomeContinue();
    if (!this.usernameExplicit && isDefaultName(this.username)) {
      this.username = defaultName(next);
      saveStoredName(this.username);
      this.boardUI.setUsername(this.username);
    }
    this.ui.setControlMode(this.controlMode);
    this.boardUI.refreshCopy();
    this.audio.play('click');
  }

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

  private openLevels(mode: 'restore' | 'run' = 'restore'): void {
    if (this.screen === 'playing' || this.screen === 'paused') return;
    this.hideBackupReminderCard();
    this.setFieldMode(false);
    this.practiceReviewRecorder = null;
    this.chainElapsedMs = 0;
    this.practiceMode = false;
    this.ui.setPracticeActive(false);
    this.practiceHalfway = false;
    this.ui.setPracticeHalfway(false);
    this.activeLevel = null;
    this.chainMode = false;
    this.clearChainTimer();
    this.chainResult = null;
    this.chainPool = [];
    this.chainIndex = 0;
    this.chainDefeated = 0;
    this.audio.stopAll();
    this.screen = 'levels';
    this.syncChainAudio();
    this.audio.play('click');
    this.ui.setCampaignHud(false);
    this.ui.hideBanner();
    this.ui.setState('levels');
    this.ui.enterLevels(mode, this.campaignStore.current);
  }

  private pickLevel(level: number): void {
    if (this.screen !== 'levels') return;
    const id = Math.max(1, Math.min(MAX_LEVEL, Math.round(level)));
    const cleared = clearedLevelSet(this.campaignStore.current);
    if (!isLevelOpen(id, cleared, this.campaignStore.current.lateUnlocked === true)) {
      this.audio.play('click');
      this.ui.showLevelsToast(`${COPY.lockedTitle} — ${COPY.lockedBody(id - 1)}`);
      return;
    }
    this.ui.saveLevelScroll();
    this.audio.play('click');
    this.openIntro(id, true);
  }

  private startFromIntro(): void {
    const fromSelect = this.introFromLevelSelect;
    this.introFromLevelSelect = false;
    if (fromSelect) recordLevelSelectRun();
    this.startCampaignLevel(this.pendingLevel);
  }

  private openIntro(level: number, fromLevelSelect = false): void {
    const def = getLevel(level);
    this.introFromLevelSelect = fromLevelSelect;
    this.practiceMode = false;
    this.ui.setPracticeActive(false);
    this.practiceHalfway = false;
    this.ui.setPracticeHalfway(false);
    this.pendingLevel = def.id;
    this.setFieldMode(false);
    this.screen = 'intro';
    const storeBest = this.campaignStore.current.levels[String(def.id)]?.best ?? 0;
    if (def.boss3) {
      const first = !readBoss3IntroSeen();
      this.ui.showIntro(def, storeBest, { first, bestPips: readBoss3Best() });
      if (first) markBoss3IntroSeen();
    } else if (def.boss5) {
      const first = !readBoss5IntroSeen();
      const bestPips = readBoss5Best();
      this.ui.showIntro(def, storeBest, { first, bestPips });
      if (first) markBoss5IntroSeen();
    } else if (def.boss4) {
      const first = !readBoss4IntroSeen();
      this.ui.showIntro(def, storeBest, { first, bestPips: readBoss4Best() });
      if (first) markBoss4IntroSeen();
    } else {
      this.ui.showIntro(def, storeBest);
    }
    this.ui.setState('intro');
  }

  /** Half-way practice entry: any level in the cleared-level list. */
  private halfwayOpen(level: number): boolean {
    return halfwayPracticeAvailable(clearedLevelSet(this.campaignStore.current), level);
  }

  private pickHalfwayPractice(level: number): void {
    if (this.screen !== 'levels') return;
    const id = Math.max(1, Math.min(MAX_LEVEL, Math.round(level)));
    if (!this.halfwayOpen(id)) {
      this.audio.play('click');
      this.ui.showLevelsToast(`${t('practice.halfway', getLang())} — ${COPY.lockedTitle}`);
      return;
    }
    this.audio.play('click');
    this.startHalfwayPractice(id);
  }

  private startHalfwayPractice(level: number): void {
    const id = Math.max(1, Math.min(MAX_LEVEL, Math.round(level)));
    if (!this.halfwayOpen(id)) return;
    this.pendingLevel = id;
    // Halfway practice stays read-only: never records a replay review.
    this.practiceReviewRecorder = null;
    this.chainElapsedMs = 0;
    this.startCampaignLevel(id, false, false, true, true, false, true);
  }

  /** Practice entry: cleared live boss levels only. */
  private practiceOpen(level: number): boolean {
    const def = getLevel(level);
    if (!isPracticeBoss(def)) return false;
    return clearedLevelSet(this.campaignStore.current).has(def.id);
  }

  private pickPractice(level: number): void {
    if (this.screen !== 'levels') return;
    const id = Math.max(1, Math.min(MAX_LEVEL, Math.round(level)));
    if (!this.practiceOpen(id)) {
      this.audio.play('click');
      this.ui.showLevelsToast(`${t('practice.tag')} — ${COPY.lockedTitle}`);
      return;
    }
    this.audio.play('click');
    const def = getLevel(id);
    this.introFromLevelSelect = false;
    this.practiceMode = true;
    this.practiceHalfway = false;
    this.ui.setPracticeHalfway(false);
    this.pendingLevel = def.id;
    this.setFieldMode(false);
    this.screen = 'intro';
    this.ui.showPracticeIntro(def, readBossBestMs(def.id));
    this.ui.setState('intro');
  }

  private startPracticeLevel(level: number): void {
    const id = Math.max(1, Math.min(MAX_LEVEL, Math.round(level)));
    if (!this.practiceOpen(id)) return;
    this.pendingLevel = id;
    this.chainElapsedMs = 0;
    this.practiceReviewRecorder = new PracticeReviewRecorder();
    this.practiceReviewRecorder.startSegment(0, id);
    this.startCampaignLevel(id, false, false, false, true);
  }

  private retryPractice(): void {
    if (this.screen !== 'practice-result') return;
    this.audio.play('click');
    const id = this.activeLevel?.id ?? this.pendingLevel;
    if (this.practiceHalfway) this.startHalfwayPractice(id);
    else this.startPracticeLevel(id);
  }

  /** Settings is reachable from the menu, the pause card and the game-over card. */
  private openSettings(quiet = false): void {
    if (this.screen === 'menu' || this.screen === 'paused' || this.screen === 'gameover') {
      this.settingsReturn = this.screen;
    } else if (this.screen !== 'settings') {
      return;
    }
    this.hideBackupReminderCard();
    if (!quiet) this.audio.play('click');
    this.screen = 'settings';
    this.ui.setState('settings');
    this.settingsUI.open(this.settingsView());
  }

  private closeSettings(): void {
    if (this.screen !== 'settings') return;
    this.settingsUI.closeStats();
    this.settingsUI.closeHelp();
    this.settingsUI.closeResetConfirm();
    this.screen = this.settingsReturn;
    this.ui.setState(this.screen);
    if (this.screen === 'menu') {
      this.refreshWeeklyRecap();
      this.maybeShowBackupReminder();
    }
    this.audio.play('click');
  }

  private openAchievements(): void {
    if (this.screen !== 'menu') return;
    this.hideBackupReminderCard();
    this.audio.play('click');
    this.achievementsUI.render(this.campaignStore.current);
    this.screen = 'achievements';
    this.ui.setState('achievements');
  }

  private closeAchievements(): void {
    if (this.screen !== 'achievements') return;
    this.screen = 'menu';
    this.ui.setState('menu');
    this.maybeShowBackupReminder();
    this.audio.play('click');
  }

  private openBadges(): void {
    if (this.screen !== 'menu') return;
    this.hideBackupReminderCard();
    this.audio.play('click');
    this.badgesUI.render(this.save.current, this.campaignStore.current);
    this.screen = 'badges';
    this.ui.setState('badges');
  }

  /** Wave 5a: an explicit claim tap pays one badge once through nd.achPaid. */
  private claimWave5Badge(id: BadgeId): void {
    if (this.screen !== 'badges') return;
    const result = this.save.claimBadge(id, this.campaignStore.current, this.todayKey());
    if (!result.ok) {
      this.audio.play('click');
      return;
    }
    this.audio.play('bonus');
    this.applySave(this.save.current, false, false);
    this.badgesUI.render(this.save.current, this.campaignStore.current, id);
    const def = getBadge(id);
    if (def) this.ui.showBadgeToast(def, result.paid);
  }

  private closeBadges(): void {
    if (this.screen !== 'badges') return;
    this.badgesUI.closeDetail();
    this.screen = 'menu';
    this.ui.setState('menu');
    this.maybeShowBackupReminder();
    this.audio.play('click');
  }

  // ------------------------------------------------------------------------
  // Daily Hub (UTC+8 day rule, opened from home, never a popup)
  // ------------------------------------------------------------------------

  /** Today's Daily Hub date key: UTC+8, or the debug date override when one is set. */
  private todayHubKey(): string {
    return this.todayOverride ?? hubDateKey();
  }

  /** Monday 00:00 local day key for this week (uses the debug date override when set). */
  private dailyWeekKey(): string {
    if (this.todayOverride) return mondayWeekKey(this.todayOverride);
    return mondayWeekKeyAt(Date.now());
  }

  /** Monday date key for the UTC+8 device week (uses the debug date override when set). */
  private weeklyGoalKeyNow(): string {
    if (this.todayOverride) return mondayWeekKey(this.todayHubKey());
    return weeklyGoalWeekKey();
  }

  /** Monday date key for the UTC+8 device week, same rule as the weekly board and weekly goal. */
  private weeklyMissionKeyNow(): string {
    if (this.todayOverride) return mondayWeekKey(this.todayHubKey());
    return weeklyMissionWeekKey();
  }

  /** Auto-resume a run paused by tab hide, app switch or window blur. Manual pause stays paused. */
  private resumeAfterInterruption(): void {
    if (this.destroyed || document.hidden) return;
    if (this.autoResumeDuelAfterHide) {
      this.autoResumeDuelAfterHide = false;
      if (this.screen === 'duel-paused' && !this.overlayDialogOpen()) this.resumeDuel();
    }
    if (!this.autoResumeAfterHide) return;
    this.autoResumeAfterHide = false;
    if (this.screen === 'paused' && !this.overlayDialogOpen()) this.resume();
  }

  /** App became visible: rollover, season recompute and redraw, with no timers. */
  private onAppVisible(): void {
    const rolled = this.save.dailyRollover(this.todayHubKey(), Date.now(), this.dailyWeekKey());
    const seasonOpened = this.save.openSeason(this.seasonNow());
    if (rolled.changed || seasonOpened.changed) this.applySave(this.save.current, false, false);
    this.syncSeasonMissionsNow();
    this.syncDailyQuests();
    syncWeeklyGoal(this.weeklyGoalKeyNow());
    syncWeeklyMissions(this.weeklyMissionKeyNow());
    if (this.screen === 'daily') this.refreshDailyHub();
    else if (this.screen === 'season') this.refreshSeason();
    else if (this.screen === 'menu') {
      updateHomeStreak(this.save.current.dailyHub.streak);
      this.maybeShowDailyReminderCard();
    }
    if (this.screen === 'duel-lobby' && this.duelLobbyCode) {
      this.duelLobbyUI.setOffline(!this.isOnline());
      if (this.isOnline()) this.scheduleDuelLobbyPoll(0);
    }
    if (
      this.screen === 'quick' &&
      this.quickState.match &&
      (this.quickState.view === 'racing' || this.quickState.view === 'ready')
    ) {
      this.quickPoller.configure('match', this.quickState.match.matchId, true);
    }
    this.refreshQuietHubDots();
  }

  /** Cancel the open Daily Hub midnight wake-up timer. */
  private clearDailyBoundary(): void {
    if (this.dailyBoundaryTimer !== 0) {
      window.clearTimeout(this.dailyBoundaryTimer);
      this.dailyBoundaryTimer = 0;
    }
  }

  /** One wake-up at the next UTC+8 or local midnight so an open screen resets quietly. */
  private scheduleDailyBoundary(): void {
    this.clearDailyBoundary();
    if (this.screen !== 'daily' || this.destroyed) return;
    const wait = Math.min(msToNextHubDay() + 250, msToNextQuestDay() + 250, 2_147_483_647);
    this.dailyBoundaryTimer = window.setTimeout(() => {
      this.dailyBoundaryTimer = 0;
      if (this.destroyed || this.screen !== 'daily') return;
      this.syncDailyQuests();
      syncWeeklyGoal(this.weeklyGoalKeyNow());
      syncWeeklyMissions(this.weeklyMissionKeyNow());
      this.refreshDailyHub();
      this.scheduleDailyBoundary();
    }, wait);
  }

  /** Reset on a new local day and pay reached unclaimed quest rewards quietly, once. */
  private syncDailyQuests(): void {
    const res = syncQuests(this.todayKey());
    if (res.payout > 0) this.awardQuestSparks(res.payout);
  }

  private awardQuestSparks(amount: number): void {
    if (!(amount > 0)) return;
    this.save.earnSparks(amount);
    this.refreshBadges();
    // Visual twin for the quest chime, including muted play.
    this.ui.showA11yVisual('quest', `Quest done · +${amount} SPARKS`, `任务完成 · +${amount} 火花`);
  }

  private refreshDailyHub(): void {
    if (this.screen !== 'daily') return;
    const dailyChallenge = this.dailyChallengeCardState();
    const weekly = syncWeeklyGoal(this.weeklyGoalKeyNow()).view;
    const missions = syncWeeklyMissions(this.weeklyMissionKeyNow()).view;
    this.dailyUI.render(
      this.save.current.dailyHub,
      this.todayHubKey(),
      this.dailyWeekKey(),
      peekQuestView(this.todayKey()),
      dailyChallenge,
      weekly,
      !this.isOnline(),
      missions,
    );
  }

  private openDailyHub(): void {
    if (this.screen !== 'menu') return;
    this.hideBackupReminderCard();
    if (readDailyReminder()) markDailyReminderSeen(this.dailyLocalToday());
    if (!this.calm) this.audio.play('click');
    this.save.dailyRollover(this.todayHubKey(), Date.now(), this.dailyWeekKey());
    this.syncDailyQuests();
    this.syncDailyChallenge();
    syncWeeklyMissions(this.weeklyMissionKeyNow());
    this.quietHubRevealed = true;
    this.screen = 'daily';
    this.ui.setState('daily');
    this.dailyUI.clearStatus();
    this.dailyUI.clearFocus();
    this.applySave(this.save.current, false, false);
    this.refreshDailyHub();
    this.scheduleDailyBoundary();
  }

  /** Claim one daily quest: instant pay, soft chime, no popup. Double taps pay once. */
  private claimDailyQuest(id: QuestId): void {
    if (this.screen !== 'daily') return;
    if (!this.isOnline()) {
      // Quest rewards wait for a connection; the hub shows the calm note.
      this.refreshDailyHub();
      return;
    }
    const outcome = claimQuest(id, this.todayKey());
    // A local day counts toward 3 QUEST DAYS on its first claimed daily quest.
    if (outcome.ok && outcome.state.claims.length === 1) {
      recordWeeklyQuestDay(this.weeklyGoalKeyNow());
    }
    const sparks = outcome.payout + (outcome.ok ? outcome.reward : 0);
    if (sparks > 0) this.awardQuestSparks(sparks);
    this.audio.play('click');
    this.refreshDailyHub();
  }

  /** Claim the weekly personal goal once: nd.wgclaim is written before paying SPARKS. No sound in Calm. */
  private claimWeeklyGoal(): void {
    if (this.screen !== 'daily') return;
    if (!this.isOnline()) {
      this.refreshDailyHub();
      return;
    }
    const outcome = claimWeeklyGoalAndPay(this.weeklyGoalKeyNow(), (amount) => {
      this.awardQuestSparks(amount);
    });
    if (!this.calmPlayOn()) this.audio.play(outcome.ok ? 'bonus' : 'click');
    this.refreshDailyHub();
    this.dailyUI.announceWeeklyGoal(outcome);
  }

  /** Claim one weekly mission once: nd.wmclaim is written before paying 20 SPARKS. No sound in Calm. */
  private claimWeeklyMission(id: WeeklyMissionId): void {
    if (this.screen !== 'daily') return;
    if (!this.isOnline()) {
      this.refreshDailyHub();
      return;
    }
    const outcome = claimWeeklyMissionAndPay(id, this.weeklyMissionKeyNow(), (amount) => {
      this.awardWeeklyMissionSparks(amount);
    });
    if (!this.calmPlayOn()) this.audio.play(outcome.ok ? 'bonus' : 'click');
    this.refreshDailyHub();
    this.dailyUI.announceWeeklyMission(outcome);
  }

  private awardWeeklyMissionSparks(amount: number): void {
    if (!(amount > 0)) return;
    this.save.earnSparks(amount);
    this.refreshBadges();
  }

  private closeDailyHub(): void {
    if (this.screen !== 'daily') return;
    this.clearDailyBoundary();
    this.dailyUI.clearStatus();
    this.screen = 'menu';
    this.ui.setState('menu');
    this.maybeShowBackupReminder();
    updateHomeStreak(this.save.current.dailyHub.streak);
    this.refreshHomeContinue();
    this.refreshQuietHubDots();
    if (!this.calm) this.audio.play('click');
  }

  // Season Track (UTC+8 28-day seasons; opened from Home or the Daily Hub; never a popup)

  private seasonNow(): number {
    return this.seasonNowOverride ?? Date.now();
  }

  private openSeason(from: 'menu' | 'daily'): void {
    if (this.screen !== 'menu' && this.screen !== 'daily') return;
    if (from === 'daily' && this.screen !== 'daily') return;
    this.hideBackupReminderCard();
    this.audio.play('click');
    this.seasonReturn = from;
    if (from === 'daily') {
      this.dailyUI.clearStatus();
    }
    const res = this.save.openSeason(this.seasonNow());
    if (res.changed) this.applySave(this.save.current);
    this.screen = 'season';
    this.ui.setState('season');
    this.seasonUI.clearStatus();
    this.seasonUI.clearFocus();

    this.refreshSeason();
  }

  private closeSeason(): void {
    if (this.screen !== 'season') return;
    this.seasonUI.clearStatus();
    this.audio.play('click');
    if (this.seasonReturn === 'daily') {
      this.screen = 'daily';
      this.ui.setState('daily');
      this.refreshDailyHub();
      } else {
      this.screen = 'menu';
      this.ui.setState('menu');
      this.maybeShowBackupReminder();
    }
  }

  private syncSeasonMissionsNow(state: SaveState = this.save.current): void {
    const now = this.seasonNow();
    const info = seasonInfo(now);
    const seasonPoints = state.season.id === info.id ? state.season.points : 0;
    syncSeasonMissions(now, state.stats.sparksEarned, undefined, seasonPoints);
  }

  private refreshSeason(): void {
    if (this.screen !== 'season') return;
    const now = this.seasonNow();
    const save = this.save.current;
    const info = seasonInfo(now);
    const seasonPoints = save.season.id === info.id ? save.season.points : 0;
    const missions = syncSeasonMissions(now, save.stats.sparksEarned, undefined, seasonPoints).state;
    const missionView = seasonMissionView(
      missions,
      {
        sparksEarned: save.stats.sparksEarned,
        seasonPoints: save.season.id === missions.seasonId ? save.season.points : 0,
      },
      now,
    );
    this.seasonUI.render(
      save.season,
      now,
      readSeasonHistory(),
      readSeasonClaimsMap(),
      undefined,
      missionView,
    );
  }

  /** Claim a season mission badge once (current season or past-season grace). Badge only: 0 SPARKS, no sound. */
  private claimSeasonMission(seasonId?: number): void {
    if (this.screen !== 'season') return;
    const save = this.save.current;
    const now = this.seasonNow();
    const info = seasonInfo(now);
    const seasonPoints = save.season.id === info.id ? save.season.points : 0;
    syncSeasonMissions(now, save.stats.sparksEarned, undefined, seasonPoints);
    const outcome = claimSeasonMissionBadge(
      now,
      {
        sparksEarned: save.stats.sparksEarned,
        seasonPoints,
      },
      undefined,
      seasonId,
    );
    this.refreshSeason();
    this.seasonUI.announceMission(outcome);
  }

  /** Claim one reached season tier. Claimed[] and the claim map guard against a second pay. */
  private claimSeasonTier(tier: number, seasonId?: number): void {
    if (this.screen !== 'season') return;
    const outcome = this.save.claimSeasonTier(tier, this.seasonNow(), seasonId);
    this.applySave(this.save.current);
    this.audio.play(outcome.ok ? 'bonus' : 'click');
    this.seasonUI.announce(outcome);
  }

  /** Show earned-badge toasts and play the existing unlock chime once per save event. */
  private reportBadgeAwards(newly: readonly string[] | undefined): void {
    if (!newly || newly.length === 0) return;
    let any = false;
    for (const raw of newly) {
      const def = getBadge(raw);
      if (!def) continue;
      const reward = def.reward ?? 0;
      if (reward <= 0) continue;
      this.ui.showBadgeToast(def, reward);
      any = true;
    }
    if (any) {
      this.audio.play('unlock');
      this.haptic(12);
    }
  }

  /** Request one board run ticket and remember that this run may count as a ticket run. */
  private armRunTicket(): void {
    this.ticketRunPending = true;
    const seq = ++this.ticketArmSeq;
    void this.board
      .startRunTicket()
      .then((id) => {
        if (seq === this.ticketArmSeq && !id) this.ticketRunPending = false;
      })
      .catch(() => {
        if (seq === this.ticketArmSeq) this.ticketRunPending = false;
      });
  }

  /** Consume the ticket-run flag once, when the run reaches its result screen. */
  private consumeTicketRun(): boolean {
    const had = this.ticketRunPending;
    this.ticketRunPending = false;
    if (had) this.runTicketUsed = true;
    return had;
  }

  private clearTicketRun(): void {
    this.ticketRunPending = false;
    this.runTicketUsed = false;
    this.ticketArmSeq++;
  }

  /** Wave 3: run counter payload for a save commit; each dodged hazard is sent once. */
  private runProgressPayload(): { dodges: number; maxCombo: number } {
    const total = Math.max(0, Math.floor(this.engine.hazardsDodged));
    const delta = Math.max(0, total - this.runDodgesReported);
    this.runDodgesReported += delta;
    return { dodges: delta, maxCombo: Math.max(0, Math.floor(this.engine.maxCombo)) };
  }

  /** Count one finished run and award any badges it unlocked. */
  private noteRunFinished(options: { score?: number; ticketRun?: boolean; seasonScore?: number } = {}): void {
    // These hooks are idempotent per UTC+8 date, so they also run when commitRunAtDeath already set runNoted.
    this.recordBackupRunFinishedDay();
    if (this.runNoted) return;
    this.runNoted = true;
    const award = this.save.noteRun(this.todayKey(), this.campaignStore.current, Date.now(), { ...options, statsDay: this.todayHubKey() });
    this.reportBadgeAwards(award.newly);
    this.refreshBadges();
  }

  /** Save one finished solo run in nd.st.history (newest first, max 20). Never called for duels or aborted runs. */
  private recordRunHistory(mode: RunHistoryMode, level: number, score: number): void {
    if (this.runHistoryAdded) return;
    this.runHistoryAdded = true;
    appendRunHistory({ mode, level, score });
  }

  /** Count one finished solo run at the run-end screen. A run id blocks double counts. */
  private noteQuestRunEnd(levelCleared: boolean): void {
    if (!this.questRunId) return;
    const res = recordQuestRunEnd(this.questRunId, levelCleared, this.todayKey());
    if (res.counted) recordWeeklyRun(this.weeklyGoalKeyNow());
    if (res.payout > 0) this.awardQuestSparks(res.payout);
  }

  /** One dodged hazard from the live hazard loop. Never called while paused. */
  private noteQuestDodge(): void {
    if (this.chainMode || this.practiceMode) return;
    const res = addQuestDodge(1, this.todayKey());
    if (res.payout > 0) this.awardQuestSparks(res.payout);
  }

  private nextQuestRunId(): string {
    this.questRunSeq += 1;
    const rand = Math.floor(Math.random() * 0xffffff).toString(36);
    return `qr-${Date.now().toString(36)}-${this.questRunSeq.toString(36)}-${rand}`;
  }

  /** Count one finished 1v1 match (also a finished run) and award any badges it unlocked. */
  private noteMatchFinished(
    win: boolean,
    options: { score?: number; ticketRun?: boolean; hubToday?: string; duel?: boolean; seasonScore?: number; quickRound?: boolean } = {},
  ): void {
    const award = this.save.noteMatch(win, this.todayKey(), this.campaignStore.current, Date.now(), { ...options, statsDay: this.todayHubKey() });
    this.recordBackupRunFinishedDay();
    this.reportBadgeAwards(award.newly);

    this.refreshBadges();
  }

  private refreshBadges(): void {
    this.applySave(this.save.current, false, false);
  }

  /** Claim one Daily Hub row. The save store makes this idempotent per id and UTC+8 day. */
  private claimDaily(id: DailyHubClaimId): void {
    if (this.screen !== 'daily') return;
    const sparksBefore = this.coins;
    const today = this.todayHubKey();
    // Rollover runs at the start of every claim, before the claim check.
    this.save.dailyRollover(today, Date.now(), this.dailyWeekKey());
    const outcome = this.save.dailyClaim(
      id,
      today,
      this.lootSeed(),
      Date.now(),
      this.dailyWeekKey(),
      this.campaignStore.current,
    );
    if (!outcome.ok) {
      this.applySave(this.save.current, false, false);
      this.audio.play('click');
      this.refreshDailyHub();
      this.dailyUI.announce(outcome);
      return;
    }
    if (id === 'free_box' && outcome.ok) recordBackupCrateOpened();
    this.reportBadgeAwards(outcome.newly);
    this.applySave(this.save.current);
    this.maybePlaySparkChime(sparksBefore);
    this.audio.play(outcome.id === 'free_box' && outcome.freeBox && !outcome.freeBox.duplicate ? 'equip' : 'bonus');
    this.dailyUI.announce(outcome);
  }

  /** GO on the Daily Challenge row: play the next unlocked campaign level (any clear counts). */
  private startDailyChallenge(): void {
    if (this.screen !== 'daily') return;
    const today = this.todayHubKey();
    if (this.save.current.dailyHub.claims.some((claim) => claim.id === 'challenge' && claim.date === today)) return;
    const next = nextLevelFor(clearedLevelSet(this.campaignStore.current), this.campaignStore.current.lateUnlocked === true);
    const level = next ?? MAX_LEVEL;
    this.audio.play('click');
    this.startCampaignLevel(level);
  }

  // ------------------------------------------------------------------------
  // Pass E DAILY CHALLENGE RUN (fixed date-seeded run, 3 tries, 0 SPARKS)
  // ------------------------------------------------------------------------

  /** Local calendar date, with the existing debug override for clock tests. */
  private dailyLocalToday(): string {
    return this.todayOverride ?? localDateKey();
  }

  /** Read + apply the local-day rule; writes a reset once on a new/forward date. */
  private syncDailyChallenge(): DailyChallengeState {
    const loaded = loadDailyChallenge(this.dailyLocalToday());
    const state: DailyChallengeState = {
      dateKey: loaded.dateKey,
      triesUsed: loaded.triesUsed,
      best: loaded.best,
    };
    if (loaded.needsPersist) persistDailyChallenge(state);
    return state;
  }

  private dailyChallengeCardState(): DailyChallengeCardView {
    return dailyChallengeCardView(this.syncDailyChallenge());
  }

  private clearDailyRunState(): void {
    this.dailyChallengeMode = false;
    this.dailyChallengeRun = null;
    this.engine.setDailyChallengeSeed(null);
  }

  /** Start one try from the Daily Hub card (or from the result card retry button). */
  private startDailyChallengeRun(): void {
    this.nextEndRunId('daily');
    if (this.screen !== 'daily' && this.screen !== 'daily-result') return;
    const attempt = consumeDailyChallengeTry(this.dailyLocalToday());
    if (!attempt.ok) {
      if (!this.calm) this.audio.play('click');
      if (this.screen === 'daily-result') this.leaveDailyResult();
      else this.refreshDailyHub();
      return;
    }
    const state = attempt.state;
    const seed = dailyChallengeSeed(state.dateKey);
    this.applyBgThemeForRun();
    writeModeContinue('daily');
    this.clearDailyBoundary();
    this.closeOnboardingView();
    this.runEndedAt = 0;
    if (this.isDuelScreen()) this.endDuelSession(true);
    this.setFieldMode(false);
    this.practiceMode = false;
    this.ui.setPracticeActive(false);
    this.practiceHalfway = false;
    this.ui.setPracticeHalfway(false);
    this.activeLevel = null;
    this.ui.cancelSequences();
    this.ui.setHudNewBest(false);
    this.ui.setCombo(0);
    this.ui.setCampaignHud(false);
    this.ui.hideBanner();
    this.audio.stopAll();
    if (!this.calm) this.audio.play('start');
    this.ui.clearGameOver();
    this.screen = 'playing';
    this.ui.setState('playing');
    announce(t('vo.runStartDaily', getLang()));

    this.dailyChallengeMode = true;
    this.dailyChallengeRun = {
      dateKey: state.dateKey,
      seed,
      tryNumber: state.triesUsed,
      bestAtStart: state.best,
      ended: false,
      score: 0,
      reason: null,
    };
    this.dailyChallengeResult = null;
    this.runSteady = false;
    this.engine.setDailyChallengeSeed(seed);
    this.engine.reset({ width: this.renderer.worldW, height: WORLD_HEIGHT, bottomOffset: this.bottomOffset });

    this.displayScore = 0;
    this.deathTimer = 0;
    this.readyTimer = 0;
    this.readyIndex = -1;
    this.goFlash = 0;
    this.lastSparks = 0;
    this.lastBreakdown = { score: 0, smash: 0, best: 0, daily: 0 };
    this.bestPassed = false;
    this.newBestFxShown = false;
    this.runStars = 0;
    this.shieldUsedThisRun = false;
    this.redlineChecked = false;
    this.marathonChecked = false;
    this.boardSeq++;
    this.clearTicketRun();
    this.questRunId = '';
    this.runCommitted = false;
    this.runResult = null;
    this.runSubmitted = false;
    this.runNoted = false;
    this.runHistoryAdded = false;
    this.runTookHit = false;
    this.infiniteTimeNext = 30;
    this.resetReviveState();
    this.lastRun = null;
    this.lastFail = null;
    this.overRankText = '';
    this.rivalLine = null;
    this.ui.setOverRival(null);
    this.boardUI.setRival(null);
    this.lastSubmitOutcome = null;
    this.lastOutcome = null;

    this.ui.setPadsDimmed(false);
    this.ui.setEdgeGlow(0);
    this.ui.setHudBest(state.best);
    this.ui.setPowers({ slow: 0, ghost: 0, magnet: 0, double: 0 });
    this.ui.updateHud(0, 0, 0);
    const stillStart = this.reducedMotion || this.calmPlay || this.calm;
    if (stillStart) {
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

  /** Hit or 60 s cap: score counts once, best today updates, 0 SPARKS and no board. */
  private finishDailyChallenge(ended: 'hit' | 'cap'): void {
    if (!this.dailyChallengeMode || !this.dailyChallengeRun || this.dailyChallengeRun.ended) return;
    const run = this.dailyChallengeRun;
    run.ended = true;
    run.reason = ended;
    if (ended === 'cap') this.engine.time = Math.min(this.engine.time, DAILY_CHALLENGE_CAP_MS / 1000);
    const score = Math.max(0, Math.floor(this.engine.score));
    run.score = score;
    const timeMs = Math.min(DAILY_CHALLENGE_CAP_MS, Math.max(0, Math.round(this.engine.time * 1000)));
    const state = recordDailyChallengeBest(run.dateKey, run.tryNumber, score);
    const newBest = score > run.bestAtStart;
    creditWeeklyGoalRun({ dateKey: run.dateKey, score, timeMs, ended });
    // Weekly mission dc3 uses the same real finished-try event (hit or cap).
    recordWeeklyMissionDailyChallenge(this.weeklyMissionKeyNow());
    const result = dailyChallengeResultView(state, score, ended, newBest);
    this.dailyChallengeResult = result;
    this.recordRunHistory('daily', 0, score);
    this.dailyChallengeMode = false;
    this.engine.setDailyChallengeSeed(null);
    this.engine.cancelFreeze();
    this.resultSaveUI.clearStatus('daily');
    this.screen = 'daily-result';
    this.input.setEnabled(false);
    this.input.releaseAll();
    this.input.reset(this.engine.player.x);
    this.ui.setPadsDimmed(false);
    this.ui.setCountdown(null);
    this.ui.setEdgeGlow(0);
    this.ui.hideBanner();
    this.ui.setHudNewBest(false);
    this.audio.stopAll();
    this.ui.showDailyResult(result, this.endRunId);
    this.ui.setState('daily-result');
    this.runEndedAt = performance.now();
  }

  /** Pause QUIT or pause Restart during a daily run: one try used, score 0, back to Daily Hub. */
  private quitDailyChallenge(): void {
    if (!this.dailyChallengeMode) return;
    const run = this.dailyChallengeRun;
    if (run && !run.ended) {
      run.ended = true;
      run.reason = 'quit';
      run.score = 0;
    }
    this.cleanupDailyRun();
    this.dailyChallengeMode = false;
    this.engine.setDailyChallengeSeed(null);
    const state = this.syncDailyChallenge();
    this.dailyChallengeResult = dailyChallengeResultView(state, 0, 'quit', false);
    this.screen = 'daily';
    this.ui.setState('daily');
    this.dailyUI.clearStatus();
    this.dailyUI.clearFocus();
    this.refreshDailyHub();
    this.scheduleDailyBoundary();
  }

  private cleanupDailyRun(): void {
    this.engine.cancelFreeze();
    this.input.setEnabled(false);
    this.input.releaseAll();
    this.input.reset(this.engine.player.x);
    this.ui.cancelSequences();
    this.ui.setCampaignHud(false);
    this.ui.hideBanner();
    this.ui.setCountdown(null);
    this.ui.setEdgeGlow(0);
    this.ui.setPadsDimmed(false);
    this.ui.setHudNewBest(false);
    this.audio.stopAll();
    this.activeLevel = null;
    this.runSteady = false;
    this.setFieldMode(false);
  }

  /** Result card BACK: return to the Daily Hub and refresh the card. */
  private leaveDailyResult(): void {
    if (this.screen !== 'daily-result') return;
    this.dailyChallengeMode = false;
    this.engine.setDailyChallengeSeed(null);
    this.screen = 'daily';
    this.ui.setState('daily');
    this.dailyUI.clearStatus();
    this.dailyUI.clearFocus();
    this.syncDailyChallenge();
    this.refreshDailyHub();
    this.scheduleDailyBoundary();
    if (!this.calm) this.audio.play('click');
  }

  private retryDailyChallenge(): void {
    if (this.screen !== 'daily-result') return;
    this.startDailyChallengeRun();
  }

  private dailyChallengeDebug(): DebugState['dailyChallenge'] {
    const loaded = loadDailyChallenge(this.dailyLocalToday());
    const card = dailyChallengeCardView(loaded);
    return {
      active: this.dailyChallengeMode,
      dateKey: card.dateKey,
      seed: dailyChallengeSeed(card.dateKey),
      triesUsed: card.triesUsed,
      triesLeft: card.triesLeft,
      best: card.best,
      done: card.done,
      capMs: DAILY_CHALLENGE_CAP_MS,
      run: this.dailyChallengeRun ? { ...this.dailyChallengeRun } : null,
      result: this.dailyChallengeResult ? { ...this.dailyChallengeResult } : null,
      weeklyGoalRuns: getWeeklyGoalRunCredits(),
      planPreview: this.dailyChallengeMode
        ? buildDailyPatternPlan(card.dateKey, DAILY_CHALLENGE_CAP_MS).map((e) => ({ ...e }))
        : [],
      engineDailyMode: this.engine.isDailyChallenge,
      engineSeed: this.dailyChallengeRun?.seed ?? null,
    };
  }

  private startCampaignLevel(
    level: number,
    tutorial = false,
    quietStart = false,
    instant = false,
    practice = false,
    inChain = false,
    halfwayPractice = false,
  ): void {
    this.applyBgThemeForRun();
    this.nextEndRunId(practice || inChain ? 'practice' : 'campaign');
    this.clearDailyRunState();
    this.hideBackupReminderCard();
    if (!inChain && this.screen === 'levels') this.ui.saveLevelScroll();
    const def = getLevel(level);
    if (!tutorial && !practice && !inChain) writeCampaignContinue(def.id);
    if (!inChain) {
      this.chainMode = false;
      this.clearChainTimer();
    }
    if (!inChain && !practice) {
      this.practiceReviewRecorder = null;
      this.chainElapsedMs = 0;
    }
    // Wave 5a: remember the highest level reached in the level select (never in Boss Chain or practice).
    if (!inChain && !practice) this.save.noteLevelSelectReach(def.id);
    if (!tutorial) this.closeOnboardingView();
    this.practiceMode = practice || inChain;
    this.practiceHalfway = this.practiceMode && halfwayPractice && !inChain;
    this.ui.setPracticeActive(this.practiceMode);
    this.runEndedAt = 0;
    this.pendingLevel = def.id;
    this.activeLevel = def;
    this.questRunId = inChain || practice ? '' : this.nextQuestRunId();
    this.setFieldMode(true);
    this.ui.cancelSequences();
    this.ui.setHudNewBest(false);
    this.ui.setCombo(0);
    this.audio.stopAll();
    if (!tutorial && !quietStart) this.audio.play('start');
    this.ui.clearGameOver();
    this.screen = 'playing';
    this.syncChainAudio();
    this.ui.setState('playing');
    announce(
      formatString(t(this.practiceMode ? 'vo.runStartInfinite' : 'vo.runStartCampaign', getLang()), { n: def.id }),
    );

    this.runSteady = this.save.current.steadyField;
    const startSec = this.practiceHalfway ? halfwayTimeSeconds(def.id) : 0;
    this.engine.reset({ width: 1000, height: 1000, bottomOffset: 150 }, def, this.runSteady, startSec);
    this.ui.setPracticeHalfway(this.practiceHalfway);
    this.displayScore = 0;
    this.deathTimer = 0;
    this.readyTimer = 0;
    this.readyIndex = -1;
    this.goFlash = 0;
    this.lastSparks = 0;
    this.lastBreakdown = { score: 0, smash: 0, best: 0, daily: 0 };
    this.bestPassed = false;
    this.newBestFxShown = false;
    this.runStars = 0;
    this.shieldUsedThisRun = false;
    this.redlineChecked = false;
    this.marathonChecked = false;
    this.runCommitted = false;
    this.runResult = null;
    this.runSubmitted = false;
    this.runNoted = false;
    this.runHistoryAdded = false;
    this.runTookHit = false;
    this.infiniteTimeNext = 30;
    this.resetReviveState();
    this.lastRun = null;
    this.lastFail = null;
    this.overRankText = '';
    this.lastSubmitOutcome = null;
    this.lastOutcome = null;
    if (tutorial || practice) this.clearTicketRun();
    else this.armRunTicket();
    this.boardSeq++;
    this.ui.setPadsDimmed(false);
    this.ui.setEdgeGlow(0);
    this.campaignBest = this.campaignStore.current.levels[String(def.id)]?.best ?? 0;
    this.ui.setHudBest(practice ? 0 : this.campaignBest);
    this.ui.setPowers({ slow: 0, ghost: 0, magnet: 0, double: 0 });
    this.ui.setCampaignHud(true, def, practice ? 'practice' : 'campaign');
    if (def.boss3) {
      this.ui.updateBossHud(this.engine.boss3Info);
    } else if (def.boss5) {
      this.ui.updateBossHud(this.engine.boss5Info);
    } else if (def.boss4) {
      this.ui.updateBossHud(this.engine.boss4Info);
    } else {
      this.ui.updateCampaignHud(startSec, def.target, practice ? null : def.gauntlet ? 0 : null);
    }
    this.ui.hideBanner();
    this.ui.updateHud(
      0,
      startSec,
      0,
      def.boss3 || def.boss5 || def.boss4 ? '' : `${Math.max(0, Math.ceil(def.target - startSec))} s`,
    );
    if (tutorial || instant || this.reducedMotion || def.boss4 || def.boss3) {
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
    if (this.screen === 'fail' && performance.now() < this.resultGuardUntil) return;
    const id = this.activeLevel?.id ?? this.pendingLevel;
    this.startCampaignLevel(id, false, false, true);
  }

  private nextFromClear(): void {
    if (this.screen !== 'clear') return;
    const id = this.activeLevel?.id ?? this.pendingLevel;
    if (id >= MAX_LEVEL) return;
    const firstRunClear = id === 1 && Boolean(this.lastOutcome?.firstClear);
    this.audio.stopAll();
    this.audio.play('click');
    if (firstRunClear) {
      // First clear: one button opens level 2 directly.
      this.startCampaignLevel(id + 1);
      return;
    }
    this.openIntro(id + 1);
  }

  /** Campaign win: record the clear, pay sparks and rewards, then show the 3-star clear card. */
  private finishCampaignClear(): void {
    const def = this.activeLevel;
    if (!def || this.screen !== 'playing') return;
    if (this.chainMode) {
      this.finishChainBossClear();
      return;
    }
    if (this.practiceMode) {
      this.finishPracticeResult(true);
      return;
    }
    this.engine.cancelFreeze();
    const score = Math.max(0, Math.floor(this.engine.score));
    // BOSS 03/04/05: save the highest pip count at fight end.
    if (def.boss3) recordBoss3Best(this.engine.boss3Pips);
    if (def.boss5) recordBoss5Best(this.engine.boss5Pips);
    if (def.boss4) recordBoss4Best(this.engine.boss4Pips);
    const stars = starsForScore(def.id, score);
    const outcome = this.campaignStore.recordClear(def.id, score, stars, this.todayKey());
    this.lastOutcome = outcome;
    if (outcome.newBest) this.triggerNewBestFx();
    // One save: Daily Hub level activity, rewards, run stats, best score, flawless clear,
    // campaign skin grants and badge checks all land together.
    const sparksBefore = this.coins;
    const seasonSparksBefore = this.save.current.stats.sparksEarned;
    const flawless = !this.runTookHit && this.engine.smashes === 0 && !this.reviveFlow.usedThisRun;
    const grantSkinIds = this.campaignStore.current.unlockedCosmetics
      .filter((key) => key.startsWith('skin:'))
      .map((key) => key.slice(5));
    const countRun = !this.runNoted;
    this.runNoted = true;
    const ticketRun = this.consumeTicketRun();
    const award = this.save.completeCampaignClear(this.campaignStore.current, {
      shards: outcome.shards,
      dailyShards: outcome.dailyShards,
      score,
      flawless,
      hubToday: this.todayHubKey(),
      countRun,
      grantSkinIds,
      ticketRun,
      ticketVerified: this.runTicketUsed,
      level: def.id,
      bossId: def.boss4 ? 4 : undefined,
      ...this.runProgressPayload(),
      today: this.todayKey(),
      statsDay: this.todayHubKey(),
    });
    this.reportBadgeAwards(award.newly);
    this.applySave(this.save.current);
    recordSeasonMissionCampaignClear(this.seasonNow(), {
      clears: 1,
      stars: outcome.newStars,
      sparksEarned: this.save.current.stats.sparksEarned,
      sparksBefore: seasonSparksBefore,
    });
    const sparkChime = sparkChimeApplies(sparksBefore, this.coins, 'earn');
    if (this.runSteady) {
      this.save.recordSteadyCampaignBest(score);
      this.applySave(this.save.current);
    }
    const campaignDurationMs = Math.max(0, Math.round(this.engine.time * 1000));
    if (this.runSteady) {
      this.lastRun = { score, level: def.id, durationMs: campaignDurationMs, steady: true };
      this.runSubmitted = false;
      if (this.username) void this.submitRun(score, def.id, campaignDurationMs, true);
    }
    this.applyCampaignRewards();
    this.resultSaveUI.clearStatus('clear');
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
    const firstRunClear = def.id === 1 && outcome.firstClear;
    this.ui.showClear(def, outcome, nextDef, this.engine.time, this.endRunId);
    showNearWinLine('clear-near', {
      level: def.id,
      stars: outcome.stars,
      score,
      time: def.target,
      target: def.target,
    });
    setRetentionLine(document.getElementById('clear-crate-unlock'), clearUnlockLine(def.id, outcome.firstClear));
    this.ui.setState('clear');
    this.runEndedAt = performance.now();
    this.ui.setBest(this.best);
    this.refreshCampaignUI();
    this.noteQuestRunEnd(true);
    // Weekly missions: real campaign clear event, real newly earned stars only.
    const missionWeek = this.weeklyMissionKeyNow();
    recordWeeklyMissionClear(1, missionWeek);
    if (outcome.newStars > 0) recordWeeklyMissionStars(outcome.newStars, missionWeek);
    if (isPracticeBoss(def)) recordWeeklyBoss(this.weeklyGoalKeyNow());
    this.recordRunHistory('campaign', def.id, score);
    this.noteRunFinished({ seasonScore: score });
    this.evaluateClearAchievements(def, outcome);
    this.audio.stopAll();
    this.audio.play(outcome.stars >= 3 ? 'clear3' : 'clear');
    if (sparkChime) this.audio.play('spark-chime');
    if (!firstRunClear) this.ui.playClearSequence(outcome.stars);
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
    if (this.chainMode) {
      this.finishChainFail('hit');
      return;
    }
    if (this.practiceMode) {
      this.finishPracticeResult(false);
      return;
    }
    this.engine.cancelFreeze();
    const score = Math.max(0, Math.floor(this.engine.score));
    const runPips = this.engine.boss5Pips;
    const bossPips = def.boss3 ? this.engine.boss3Pips : def.boss4 ? this.engine.boss4Pips : 0;
    if (def.boss3) recordBoss3Best(bossPips);
    if (def.boss5) recordBoss5Best(runPips);
    if (def.boss4) recordBoss4Best(bossPips);
    const outcome = this.campaignStore.recordFail(def.id, score, this.todayKey());
    if (outcome.newBest) this.triggerNewBestFx();
    const sparksBefore = this.coins;
    const countRun = !this.runNoted;
    this.runNoted = true;
    const award = this.save.completeCampaignFail(this.campaignStore.current, {
      dailyShards: outcome.dailyShards,
      score,
      countRun,
      ticketRun: this.consumeTicketRun(),
      ...this.runProgressPayload(),
      today: this.todayKey(),
      statsDay: this.todayHubKey(),
    });
    this.reportBadgeAwards(award.newly);
    this.applySave(this.save.current);
    const sparkChime = sparkChimeApplies(sparksBefore, this.coins, 'earn');
    if (this.runSteady) {
      this.save.recordSteadyCampaignBest(score);
      this.applySave(this.save.current);
    }
    const campaignDurationMs = Math.max(0, Math.round(this.engine.time * 1000));
    if (this.runSteady) {
      this.lastRun = { score, level: def.id, durationMs: campaignDurationMs, steady: true };
      this.runSubmitted = false;
      if (this.username) void this.submitRun(score, def.id, campaignDurationMs, true);
    }
    this.lastFail = { level: def.id, score, best: Math.max(outcome.best, score), newBest: outcome.newBest };
    this.resultSaveUI.clearStatus('fail');
    this.screen = 'fail';
    this.input.setEnabled(false);
    this.input.releaseAll();
    this.input.reset(this.engine.player.x);
    this.ui.setPadsDimmed(false);
    this.ui.setCampaignHud(false);
    this.ui.hideBanner();
    this.ui.setCountdown(null);
    this.ui.setEdgeGlow(0);
    this.ui.showFail(def, this.engine.time, score, outcome.best, outcome.dailyShards, outcome.newBest, def.boss5 ? runPips : def.boss3 || def.boss4 ? bossPips : undefined, this.endRunId);
    showNearWinLine('fail-near', {
      level: def.id,
      stars: 0,
      score,
      time: this.engine.time,
      target: def.target,
    });
    setRetentionLine(document.getElementById('clear-crate-unlock'), null);
    this.ui.setState('fail');
    this.resultGuardUntil = performance.now() + 150;
    this.runEndedAt = performance.now();
    this.offerRevive('fail', 'campaign', score, Boolean(def.gauntlet));
    this.refreshCampaignUI();
    this.noteQuestRunEnd(false);
    this.recordRunHistory('campaign', def.id, score);
    this.noteRunFinished({ seasonScore: score });
    this.audio.stopAll();
    this.audio.play('fail');
    if (sparkChime) this.audio.play('spark-chime');
  }

  /**
   * Practice finish: show the time-medal result only. Never writes save keys,
   * campaign best, stars, sparks, achievements or network state.
   */
  private finishPracticeResult(finished: boolean): void {
    const def = this.activeLevel;
    if (!def || !this.practiceMode || this.screen !== 'playing') return;
    this.engine.cancelFreeze();
    // Halfway practice stays read-only; normal finished practice counts with its level.
    if (!this.practiceHalfway) this.recordRunHistory('practice', def.id, Math.max(0, Math.floor(this.engine.score)));
    const elapsedMs = Math.max(0, Math.round(this.engine.time * 1000));
    if (!this.practiceHalfway && this.practiceReviewRecorder) {
      this.recordPracticeReviewAt(elapsedMs);
      savePracticeReview(this.practiceReviewRecorder.finish(elapsedMs));
    }
    this.practiceReviewRecorder = null;
    this.chainElapsedMs = 0;
    this.ui.setPracticeReviewAvailable(hasPracticeReview());
    const entry = bossPracticeEntry(def.id);
    const capMs = entry ? entry.capMs : Math.round(def.target * 1000);
    const timeMs = Math.max(0, Math.round(this.engine.time * 1000));
    const limits = medalThresholds(capMs);
    const timeout = timeMs > limits.clearMs;
    const medals: PracticeMedal[] = finished
      ? medalsForTime(capMs, timeMs)
      : medalsForTime(capMs, Infinity);
    const bestMs = readBossBestMs(def.id);
    // Wave 5b: one finished practice run for this live boss (any result). Half-way practice writes nothing.
    if (entry && !this.practiceHalfway) recordPracticeFinish(entry.bossId);
    this.practiceLast = { level: def.id, timeMs, medals, timeout };
    this.resultSaveUI.clearStatus('practice');
    this.screen = 'practice-result';
    this.input.setEnabled(false);
    this.input.releaseAll();
    this.input.reset(this.engine.player.x);
    this.ui.setPadsDimmed(false);
    this.ui.setCampaignHud(false);
    this.ui.setPracticeHalfway(false);
    this.ui.hideBanner();
    this.ui.setCountdown(null);
    this.ui.setEdgeGlow(0);
    const practiceScore = Math.max(0, Math.floor(this.engine.score));
    const practiceBest = Math.max(this.campaignStore.current.levels[String(def.id)]?.best ?? 0, practiceScore);
    this.ui.showPracticeResult(def, timeMs, bestMs, medals, timeout, this.endRunId, practiceScore, practiceBest);
    this.ui.setState('practice-result');
    this.audio.stopAll();
  }

  // ------------------------------------------------------------------------
  // Boss Chain Practice (client-only, no rewards)
  // ------------------------------------------------------------------------

  /** Calm Play Boss Chain is silent on the live fights, countdown card, result card and review. */
  private syncChainAudio(): void {
    const inChain =
      this.chainMode ||
      this.screen === 'chain-countdown' ||
      this.screen === 'chain-result' ||
      this.screen === 'practice-review';
    this.audio.setSuppressed(inChain && this.calmPlayOn());
  }

  private clearChainTimer(): void {
    if (!this.chainTimer) return;
    window.clearTimeout(this.chainTimer);
    this.chainTimer = 0;
  }

  /** START on the Boss Chain entry: only cleared live bosses, first fight starts at once. */
  private startBossChain(): boolean {
    if (this.screen === 'playing' || this.screen === 'paused') return false;
    const pool = bossChainPool(this.campaignStore.current);
    if (pool.length === 0) return false;
    this.setFieldMode(false);
    this.chainMode = true;
    this.chainElapsedMs = 0;
    this.practiceReviewRecorder = new PracticeReviewRecorder();
    this.practiceReviewRecorder.startSegment(0, pool[0].level);
    this.chainPool = pool;
    this.chainIndex = 0;
    this.chainDefeated = 0;
    this.chainResult = null;
    this.clearChainTimer();
    this.syncChainAudio();
    this.audio.play('click');
    return this.startChainBoss(0);
  }

  /** Start one chain boss as a normal live fight with practice rules (no rewards). */
  private startChainBoss(index: number): boolean {
    const boss = this.chainPool[index];
    if (!boss) return false;
    this.chainIndex = index;
    this.pendingLevel = boss.level;
    this.practiceReviewRecorder?.startSegment(this.chainElapsedMs, boss.level);
    this.startCampaignLevel(boss.level, false, false, true, true, true);
    return this.chainMode && this.screen === 'playing' && this.activeLevel?.id === boss.level;
  }

  /** RETRY CHAIN: restart at the first boss in the current cleared pool. */
  private retryBossChain(): void {
    if (this.screen !== 'chain-result') return;
    if (!this.startBossChain()) this.openLevels('restore');
  }

  /** BACK on the chain result card: return to the boss list. */
  private chainBackToLevels(): void {
    if (this.screen !== 'chain-result') return;
    this.openLevels('restore');
  }

  /** A boss was cleared in the chain: advance or show ALL CLEARED. */
  private finishChainBossClear(): void {
    if (!this.chainMode) return;
    this.chainElapsedMs += Math.max(0, Math.round(this.engine.time * 1000));
    this.chainDefeated = Math.min(this.chainPool.length, this.chainDefeated + 1);
    const nextIndex = this.chainIndex + 1;
    const nextBoss = this.chainPool[nextIndex];
    if (!nextBoss) {
      this.finishChainResult(true, 'cleared');
      return;
    }
    this.engine.cancelFreeze();
    this.input.setEnabled(false);
    this.input.releaseAll();
    this.input.reset(this.engine.player.x);
    this.ui.setPadsDimmed(false);
    this.ui.setCampaignHud(false);
    this.ui.hideBanner();
    this.ui.setCountdown(null);
    this.ui.setEdgeGlow(0);
    this.ui.setHudNewBest(false);
    this.ui.setCombo(0);
    this.screen = 'chain-countdown';
    this.ui.showChainCountdown(nextBoss, nextIndex + 1, this.chainPool.length);
    this.ui.setState('chain-countdown');
    this.syncChainAudio();
    this.clearChainTimer();
    this.chainTimer = window.setTimeout(() => {
      this.chainTimer = 0;
      if (this.screen === 'chain-countdown' && this.chainMode) this.startChainBoss(nextIndex);
    }, CHAIN_COUNTDOWN_MS);
  }

  /** Any fail (hit, timeout, quit) ends the chain at once. */
  private finishChainFail(reason: 'hit' | 'timeout' | 'quit'): void {
    if (!this.chainMode) return;
    if (this.screen !== 'playing' && this.screen !== 'paused') return;
    this.finishChainResult(false, reason);
  }

  /** Show the static chain result, write counters and save the practice review (never on quit). */
  private finishChainResult(cleared: boolean, reason: string): void {
    if (!this.chainMode) return;
    const total = this.chainPool.length;
    const def = this.activeLevel;
    const failedAt = cleared ? '' : def ? bossPracticeEntry(def.id)?.name ?? def.name : '';
    const failedLevel = cleared ? 0 : def?.id ?? 0;
    const defeated = cleared ? total : this.chainDefeated;
    this.chainResult = { defeated, total, cleared, failedAt, failedLevel, reason };
    this.clearChainTimer();
    this.chainMode = false;
    this.engine.cancelFreeze();
    recordChainCounters(defeated);
    // Abort or quit mid-run discards the active recorder; an earlier saved review stays.
    if (reason !== 'quit' && this.practiceReviewRecorder) {
      const elapsed = cleared ? this.chainElapsedMs : this.chainElapsedMs + Math.max(0, Math.round(this.engine.time * 1000));
      this.recordPracticeReviewAt(elapsed);
      savePracticeReview(this.practiceReviewRecorder.finish(elapsed));
    }
    this.practiceReviewRecorder = null;
    this.chainElapsedMs = 0;
    this.ui.setPracticeReviewAvailable(hasPracticeReview());
    this.input.setEnabled(false);
    this.input.releaseAll();
    this.input.reset(this.engine.player.x);
    this.ui.setPadsDimmed(false);
    this.ui.setCampaignHud(false);
    this.ui.hideBanner();
    this.ui.setCountdown(null);
    this.ui.setEdgeGlow(0);
    this.ui.setHudNewBest(false);
    this.ui.setCombo(0);
    this.activeLevel = null;
    this.runSteady = false;
    this.setFieldMode(false);
    this.audio.stopAll();
    this.screen = 'chain-result';
    this.ui.showChainResult({ defeated, total, cleared, failedAt, failedLevel });
    this.ui.setState('chain-result');
    this.syncChainAudio();
  }

  /** Absolute practice-run time in ms: chain sums boss fight time, never countdown time. */
  private practiceReviewElapsedMs(): number {
    const engineMs = Math.max(0, Math.round(this.engine.time * 1000));
    return this.chainMode ? this.chainElapsedMs + engineMs : engineMs;
  }

  private recordPracticeReviewAt(tMs: number): void {
    if (!this.practiceReviewRecorder || !this.practiceMode || this.practiceHalfway) return;
    this.practiceReviewRecorder.sample(tMs, this.engine.player.x, this.engine.player.y);
  }

  private recordPracticeReviewHit(): void {
    if (!this.practiceReviewRecorder || !this.practiceMode || this.practiceHalfway) return;
    this.practiceReviewRecorder.addHit(this.practiceReviewElapsedMs(), this.engine.player.x, this.engine.player.y);
  }

  /** Open the static review from a result card or practice entry. Never calls the network. */
  private openPracticeReview(from: 'practice-result' | 'chain-result' | 'intro' | 'levels'): void {
    if (this.screen === 'playing' || this.screen === 'paused') return;
    this.practiceReviewReturn = from;
    this.audio.play('click');
    this.screen = 'practice-review';
    this.syncChainAudio();
    this.ui.showPracticeReview(readPracticeReview());
    this.ui.setState('practice-review');
  }

  /** Back from the static review to the card or entry that opened it. */
  private closePracticeReview(): void {
    if (this.screen !== 'practice-review') return;
    const target = this.practiceReviewReturn;
    this.audio.play('click');
    this.screen = target;
    this.syncChainAudio();
    this.ui.setState(target);
  }

  /** Clear removes only nd.st.pracLast and leaves the empty review screen open. */
  private clearPracticeReviewFromScreen(): void {
    if (this.screen !== 'practice-review') return;
    clearPracticeReview();
    this.ui.showPracticeReview(null);
    this.ui.setPracticeReviewAvailable(false);
    this.audio.play('click');
  }

  private practiceBestMs(level: number): number {
    return readBossBestMs(level) ?? 0;
  }

  /** First run only: a short fading drag hint near the orb. */
  private showHintIfNeeded(): void {
    if (this.practiceMode) return;
    if (this.reducedMotion) return;
    if (readBool(STORAGE_KEYS.hintShown, false)) return;
    writeBool(STORAGE_KEYS.hintShown, true);
    this.ui.showDragHint();
  }

  /** Campaign (not practice/chain/daily/tutorial) and Infinite only; never during a revive. */
  private canPauseRestart(): boolean {
    if (this.practiceMode || this.chainMode || this.dailyChallengeMode || this.onboardingActive) return false;
    const revivePhase = this.reviveFlow.currentPhase;
    if (revivePhase === 'offered' || revivePhase === 'countdown' || this.reviveWhere !== null) return false;
    return true;
  }

  /** Confirm sheet accepted: abandon the old run ticket, then start a clean run with no countdown. */
  private restartFromPause(): void {
    if (this.screen !== 'paused') return;
    if (!this.canPauseRestart()) return;
    this.board.clearRunTicket();
    this.clearTicketRun();
    if (this.activeLevel) this.startCampaignLevel(this.activeLevel.id, false, false, true);
    else this.startRun(true);
  }

  private pause(silent = false): void {
    if (this.screen !== 'playing' || this.engine.mode === 'dying') return;
    this.autoResumeAfterHide = false;
    this.autoResumeDuelAfterHide = false;
    this.engine.cancelFreeze();
    this.screen = 'paused';
    this.input.setEnabled(false);
    this.input.releaseAll();
    this.lastNow = 0;
    this.ui.setPauseStats(
      this.engine.score,
      this.engine.time,
      this.dailyChallengeMode
        ? this.dailyChallengeCardState().best
        : this.activeLevel
          ? this.practiceMode
            ? this.practiceBestMs(this.activeLevel.id)
            : this.campaignBest
          : this.best,
    );
    this.ui.setPauseRestartVisible(this.canPauseRestart());
    this.ui.setState('paused');
    announce(
      formatString(t('vo.score', getLang()), {
        n: Math.max(0, Math.floor(this.displayScore)).toLocaleString('en-US'),
      }),
    );
    if (!silent && !(this.dailyChallengeMode && this.calm)) this.audio.play('click');
  }

  /** One tap from the same frame: no 3-2-1 and no queued simulation catch-up. */
  /** Pause panel QUIT: one tap leaves the run and returns to the level screen. Never auto-restarts. */
  private quitFromPause(): void {
    if (this.screen !== 'paused') return;
    if (this.chainMode) {
      this.finishChainFail('quit');
      return;
    }
    if (this.dailyChallengeMode) {
      this.quitDailyChallenge();
      return;
    }
    this.engine.cancelFreeze();
    // QUIT mid-run discards the active practice replay recorder.
    this.practiceReviewRecorder = null;
    this.chainElapsedMs = 0;
    this.input.setEnabled(false);
    this.input.releaseAll();
    this.input.reset(this.engine.player.x);
    this.ui.cancelSequences();
    this.ui.setCampaignHud(false);
    this.ui.hideBanner();
    this.ui.setCountdown(null);
    this.ui.setEdgeGlow(0);
    this.ui.setPadsDimmed(false);
    this.audio.stopAll();
    this.activeLevel = null;
    this.runSteady = false;
    this.setFieldMode(false);
    this.screen = 'menu';
    this.openLevels();
  }

  private resume(): void {
    if (this.screen !== 'paused') return;
    this.autoResumeAfterHide = false;
    this.autoResumeDuelAfterHide = false;
    this.screen = 'playing';
    clearAnnouncement();
    this.ui.setState('playing');
    focusElement(document.getElementById('btn-pause'));
    if (this.onboardingActive) {
        this.input.reset(this.engine.player.x);
      this.input.setEnabled(true);
      this.lastNow = performance.now();
      this.audio.play('click');
      return;
    }
    this.input.reset(this.engine.player.x);
    this.input.setEnabled(true);
    this.readyTimer = 0;
    this.readyIndex = -1;
    this.goFlash = 0;
    this.cueTimer = 0;
    this.cueStage = 2;
    this.ui.setCountdown(null);
    // Mercy on resume: the first 0.25 s cannot be fatal.
    this.engine.grantMercy();
    this.lastNow = performance.now();
    this.ui.setEdgeGlow(this.activeLevel ? 0 : this.edgeGlowForLevel(this.engine.level));
    this.ui.updateFever(this.engine.feverTime, JUICE.feverDuration);
    if (!(this.dailyChallengeMode && this.calm)) this.audio.play('click');
  }

  /**
   * Commit the run at the moment of death: best, sparks, the daily bonus and the
   * leaderboard submit. A reload or close during the death animation keeps them.
   * Guarded so it commits once only.
   */
  private commitRunAtDeath(): void {
    const score = Math.max(0, Math.floor(this.engine.score));
    const level = this.engine.level;
    if (this.runCommitted) {
      if (
        this.reviveFlow.usedThisRun &&
        this.revivePreviousResult &&
        !this.reviveFinalCommitted
      ) {
        const sparksBefore = this.coins;
        const result = this.save.commitRevivedRun(
          this.revivePreviousResult,
          score,
          this.engine.smashes,
          this.todayKey(),
          {
            durationSeconds: this.engine.time,
            campaign: this.campaignStore.current,
            ticketRun: this.runTicketUsed,
            ...this.runProgressPayload(),
            now: Date.now(),
            statsDay: this.todayHubKey(),
          },
        );
        this.runResult = result;
        this.reviveFinalCommitted = true;
        this.lastSparks = result.sparks;
        this.lastBreakdown = result.breakdown;
        this.overRankText = '';
        this.ui.setOverRank('');
        this.rivalLine = null;
        this.ui.setOverRival(null);
        this.boardUI.setRival(null);
        this.reportBadgeAwards(result.newly);
        this.suppressSparksGain = true;
        try {
          this.applySave(this.save.current);
        } finally {
          this.suppressSparksGain = false;
        }
        this.maybePlaySparkChime(sparksBefore);
        this.lastRun = {
          score: result.score,
          level,
          durationMs: Math.max(0, Math.round(this.engine.time * 1000)),
        };
      }
      return;
    }
    this.runCommitted = true;
    this.runNoted = true;
    // Read-merge-write against storage, so a stale tab never takes a false record bonus.
    const sparksBefore = this.coins;
    // One save: run stats, best score, Infinite time, ticket count and badge checks.
    const ticketRun = this.consumeTicketRun();
    const result = this.save.commitRun(score, this.engine.smashes, this.todayKey(), {
      durationSeconds: this.engine.time,
      campaign: this.campaignStore.current,
      ticketRun,
      ...this.runProgressPayload(),
      now: Date.now(),
      statsDay: this.todayHubKey(),
    });
    this.runResult = result;
    this.lastSparks = result.sparks;
    this.lastBreakdown = result.breakdown;
    this.overRankText = '';
    this.ui.setOverRank('');
    this.rivalLine = null;
    this.ui.setOverRival(null);
    this.boardUI.setRival(null);
    this.reportBadgeAwards(result.newly);
    this.suppressSparksGain = true;
    try {
      this.applySave(this.save.current);
    } finally {
      this.suppressSparksGain = false;
    }
    this.maybePlaySparkChime(sparksBefore);
    this.noteRunFinished();

    // Leaderboard: one submit per run, started at death. First submit with an untyped
    // default name shows the inline name field (with its public line) before sending.
    const durationMs = Math.max(0, Math.round(this.engine.time * 1000));
    this.lastRun = { score, level, durationMs };
    this.runSubmitted = false;
    if (this.username && this.usernameExplicit) void this.submitRun(score, level, durationMs);
  }

  private finishRun(): void {
    if (!this.runResult) this.commitRunAtDeath();
    const result = this.runResult;
    if (!result) return;
    if (result.isRecord) this.triggerNewBestFx();
    this.engine.cancelFreeze();

    this.resultSaveUI.clearStatus('over');
    this.screen = 'gameover';
    this.noteQuestRunEnd(false);
    this.input.setEnabled(false);
    this.input.releaseAll();
    this.input.reset(this.engine.player.x);
    this.ui.setPadsDimmed(false);
    this.ui.setBest(this.best);
    const finalScore = Math.max(0, Math.floor(this.engine.score));
    this.ui.showGameOver({
      score: finalScore,
      best: result.best,
      time: this.engine.time,
      level: this.engine.level,
      isRecord: result.isRecord,
      sparks: result.sparks,
      breakdown: result.breakdown,
      overBest: result.overBest,
    }, this.endRunId);
    // Hold the update prompt before the result screen becomes eligible: the SAVE/SKIP
    // choice is about to open and is not a safe reload point.
    if (!this.usernameExplicit) setUpdateHold('name', true);
    this.ui.setState('gameover');
    this.recordRunHistory('infinite', 0, finalScore);
    this.resultGuardUntil = performance.now() + 150;
    this.runEndedAt = performance.now();
    if (result.sparks > 0) this.ui.showSparksGain(result.sparks);
    this.offerRevive('over', 'infinite', finalScore, false);
    // A rank computed during the death animation is shown now; a later one updates the card.
    if (this.overRankText) this.ui.setOverRank(this.overRankText);
    this.ui.playGameOverSequence(result.isRecord);
    if (result.isRecord) {
      this.audio.play('new-best');
    }

    if (!this.usernameExplicit) {
      this.ui.showNamePrompt(this.usernameRaw || this.username);
    } else if (!this.runSubmitted) {
      void this.submitRun(result.score, this.engine.level, Math.max(0, Math.round(this.engine.time * 1000)), this.lastRun?.steady === true);
    }
  }

  /** Show one revive offer on the card when the run and balance allow it. */
  private offerRevive(where: 'over' | 'fail', mode: 'infinite' | 'campaign', score: number, gauntlet: boolean): void {
    this.ui.hideRevive('over');
    this.ui.hideRevive('fail');
    this.reviveWhere = null;
    const eligible = canOfferRevive({
      mode,
      balance: this.coins,
      used: this.reviveFlow.usedThisRun,
      score,
      gauntlet,
    });
    this.reviveFlow.offer(eligible);
    if (!eligible) return;
    this.reviveWhere = where;
    this.ui.showReviveOffer(where);
  }

  /** Charge once, then run the calm 3 s countdown. */
  private startRevive(where: 'over' | 'fail'): void {
    if (this.reviveWhere !== where) return;
    if (!this.reviveTapGuard.allow()) return;
    const started = this.reviveFlow.begin(performance.now(), () => this.save.spendSparks(REVIVE_COST));
    if (!started) {
      this.ui.showReviveStatus(where, t('revive.short', getLang()));
      return;
    }
    this.revivePreviousResult = this.runResult;
    this.reviveFinalCommitted = false;
    this.applySave(this.save.current);
    this.ui.showReviveCountdown(where, 3, 1, this.reducedMotion);
    this.audio.play('revive-tick');
    this.reviveRaf = requestAnimationFrame(this.tickRevive);
  }

  private readonly tickRevive = (now: number): void => {
    const where = this.reviveWhere;
    if (!where) return;
    const state = this.reviveFlow.update(now);
    if (state.success) {
      this.finishRevive();
      return;
    }
    this.ui.showReviveCountdown(where, state.secondsLeft, state.progress, this.reducedMotion);
    if (state.tick) this.audio.play('revive-tick');
    this.reviveRaf = requestAnimationFrame(this.tickRevive);
  };

  /** Countdown finished: resume the same run from the death point. */
  private finishRevive(): void {
    const where = this.reviveWhere;
    this.reviveWhere = null;
    if (this.reviveRaf) cancelAnimationFrame(this.reviveRaf);
    this.reviveRaf = 0;
    if (where) this.ui.hideRevive(where);
    if (!this.engine.revive()) {
      this.save.refundSparks(REVIVE_COST);
      this.applySave(this.save.current);
      if (where) this.ui.showReviveStatus(where, t('revive.short', getLang()));
      return;
    }
    // A revive was bought and is now used: count it and check badges in one save.
    const reviveAward = this.save.noteReviveUsed(this.campaignStore.current, this.todayKey(), Date.now());
    this.reportBadgeAwards(reviveAward.newly);
    this.applySave(this.save.current, false, false);
    this.audio.play('revive-success');
    this.screen = 'playing';
    this.ui.setState('playing');
    this.ui.setPadsDimmed(false);
    this.ui.setHudNewBest(false);
    this.ui.setCombo(0);
    this.ui.setCountdown(null);
    this.ui.setEdgeGlow(this.activeLevel ? 0 : this.edgeGlowForLevel(this.engine.level));
    this.ui.setHudBest(
      this.activeLevel ? (this.practiceMode ? this.practiceBestMs(this.activeLevel.id) : this.campaignBest) : this.best,
    );
    this.ui.setPowers(this.engine.powers);
    if (this.activeLevel) {
      this.ui.setCampaignHud(true, this.activeLevel, this.practiceMode ? 'practice' : 'campaign');
      if (this.activeLevel.boss3) this.ui.updateBossHud(this.engine.boss3Info);
      else if (this.activeLevel.boss5) this.ui.updateBossHud(this.engine.boss5Info);
      else if (this.activeLevel.boss4) this.ui.updateBossHud(this.engine.boss4Info);
      else {
        this.ui.updateCampaignHud(
          this.engine.time,
          this.activeLevel.target,
          this.practiceMode ? null : this.activeLevel.gauntlet ? 0 : null,
        );
      }
    } else {
      this.ui.setCampaignHud(false);
    }
    this.ui.updateHud(
      this.engine.score,
      this.engine.time,
      this.engine.shieldTime,
      this.activeLevel
        ? this.activeLevel.boss3 || this.activeLevel.boss5 || this.activeLevel.boss4
          ? ''
          : `${Math.max(0, Math.ceil(this.activeLevel.target - this.engine.time))} s`
        : null,
      this.engine.shieldCharges,
    );
    this.input.reset(this.engine.player.x);
    this.input.setEnabled(true);
    this.readyTimer = 0;
    this.readyIndex = -1;
    this.goFlash = 0;
    this.cueTimer = 0;
    this.cueStage = 2;
    this.deathTimer = 0;
    this.lastNow = performance.now();
    this.audio.setMusicMode('run');
  }

  /** Cancel or page hide: refund exactly once and end the run. */
  private cancelRevive(reason: 'cancel' | 'hide' | 'menu'): void {
    if (!this.reviveFlow.isCountingDown) return;
    const where = this.reviveWhere;
    const refunded = this.reviveFlow.cancel(() => this.save.refundSparks(REVIVE_COST));
    if (refunded) {
      this.applySave(this.save.current);
      if (reason === 'cancel') this.audio.play('click');
    }
    if (this.reviveRaf) cancelAnimationFrame(this.reviveRaf);
    this.reviveRaf = 0;
    if (where) this.ui.hideRevive(where);
    this.reviveWhere = null;
  }

  /** New run / menu: clear the one-per-run flag and any old countdown. */
  private resetReviveState(): void {
    if (this.reviveRaf) cancelAnimationFrame(this.reviveRaf);
    this.reviveRaf = 0;
    this.reviveFlow.reset();
    this.reviveWhere = null;
    this.revivePreviousResult = null;
    this.reviveFinalCommitted = false;
    this.runDodgesReported = 0;
    this.runTicketUsed = false;
    this.reviveTapGuard.reset();
    this.ui.hideRevive('over');
    this.ui.hideRevive('fail');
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
    if (this.screen === 'levels') this.ui.saveLevelScroll();
    this.practiceReviewRecorder = null;
    this.chainElapsedMs = 0;
    this.chainMode = false;
    this.clearChainTimer();
    this.chainResult = null;
    this.chainPool = [];
    this.chainIndex = 0;
    this.chainDefeated = 0;
    if (this.reviveFlow.isCountingDown) this.cancelRevive('menu');
    this.resetReviveState();
    this.closeOnboardingView();
    if (this.screen === 'duel-lobby') this.endDuelLobby(true);
    if (this.isDuelScreen()) this.endDuelSession(true);
    if (this.screen === 'quick') this.endQuickSession();
    this.quickUI.cancelWaitTimers();
    this.boardSeq++;
    this.board.clearRunTicket();
    this.questRunId = '';
    this.dailyChallengeMode = false;
    this.dailyChallengeRun = null;
    this.engine.setDailyChallengeSeed(null);
    this.setFieldMode(false);
    this.practiceMode = false;
    this.ui.setPracticeActive(false);
    this.practiceHalfway = false;
    this.ui.setPracticeHalfway(false);
    this.activeLevel = null;
    this.engine.cancelFreeze();
    this.ui.cancelSequences();
    this.ui.setHudNewBest(false);
    this.ui.setCombo(0);
    this.audio.stopAll();
    this.screen = 'menu';
    this.syncChainAudio();
    this.input.setEnabled(false);
    this.input.releaseAll();
    this.clearTicketRun();
    this.ui.clearGameOver();
    this.ui.setCampaignHud(false);
    this.ui.hideBanner();
    this.ui.setBest(this.best);
    this.refreshCampaignUI();
    this.ui.setState('menu');
    this.refreshWeeklyRecap();
    this.maybeShowBackupReminder();
    this.audio.play('click');
  }

  private handlePauseKey(): void {
    if (this.newsUI.isOpen) return;
    if (this.calmTourUI.isOpen) return;
    if (this.onboardingActive) return;
    if (this.overlayDialogOpen()) return;
    if (this.screen === 'shop') this.closeShop();
    else if (this.screen === 'loot') this.closeLoot();
    else if (this.screen === 'leaderboard') this.closeBoard();
    else if (this.screen === 'settings') {
      if (!this.settingsUI.closeStatsIfOpen() && !this.settingsUI.closeHelpIfOpen()) this.closeSettings();
    }
    else if (this.screen === 'achievements') this.closeAchievements();
    else if (this.screen === 'badges') {
      if (!this.badgesUI.closeDetail()) this.closeBadges();
    } else if (this.screen === 'season') this.closeSeason();
    else if (this.screen === 'daily') this.closeDailyHub();
    else if (this.screen === 'daily-result') this.leaveDailyResult();
    else if (this.screen === 'levels') this.goToMenu();
    else if (this.screen === 'infinite') this.closeInfiniteSetup();
    else if (this.screen === 'intro') this.openLevels('restore');
    else if (this.screen === 'clear' || this.screen === 'fail') this.openLevels('run');
    else if (this.screen === 'practice-result') this.openLevels('restore');
    else if (this.screen === 'practice-review') this.closePracticeReview();
    else if (this.screen === 'chain-result') this.chainBackToLevels();
    else if (this.screen === 'chain-countdown') return;
    else if (this.screen === 'duel-run') this.pauseDuel();
    else if (this.screen === 'duel-paused') this.resumeDuel();
    else if (this.isDuelScreen()) this.duelToMenu();
    else if (this.screen === 'quick') this.handleQuickBackKey();
    else this.togglePause();
  }

  private togglePause(): void {
    if (this.screen === 'playing') this.pause();
    else if (this.screen === 'paused') this.resume();
  }

  /** Space pauses/resumes only; it never confirms a sheet or starts a run. */
  private handleSpaceKey(): void {
    if (this.newsUI.isOpen || this.onboardingUI.isOpen || this.calmTourUI.isOpen || this.shareUI.openState) return;
    if (this.overlayDialogOpen()) return;
    if (this.screen === 'playing') this.pause();
    else if (this.screen === 'paused') this.resume();
    else if (this.screen === 'duel-run') this.pauseDuel();
    else if (this.screen === 'duel-paused') this.resumeDuel();
  }

  /** Window blur: pause the active run, drop accumulated delta and resume when focus returns. */
  private handleFocusLoss(): void {
    if (this.destroyed) return;
    if (this.reviveFlow.isCountingDown) this.cancelRevive('hide');
    if (this.screen === 'duel-run') {
      this.pauseDuel(true);
      if ((this.screen as GameScreen) === 'duel-paused') this.autoResumeDuelAfterHide = true;
      this.lastNow = 0;
      return;
    }
    if (this.screen === 'playing') {
      this.pause(true);
      if ((this.screen as GameScreen) === 'paused') this.autoResumeAfterHide = true;
    }
    this.lastNow = 0;
  }

  /** True while a modal sheet or confirm card sits above the current screen. */
  private overlayDialogOpen(): boolean {
    const selectors = [
      '#pause-confirm',
      '#loot-confirm',
      '#shop-sheet',
      '.name-dialog',
      '.name-sheet',
      '.report-confirm',
      '.blocked-dialog',
      '#share-card',
      '#help-sheet',
      '#collection-detail-sheet',
      '#badge-detail',
    ];
    for (const selector of selectors) {
      const el = document.querySelector<HTMLElement>(selector);
      if (!el || el.hidden || el.closest('[hidden]')) continue;
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      if (el.getClientRects().length === 0) continue;
      if (selector === '#collection-detail-sheet') {
        const detail = el.closest('.col-detail');
        if (detail && !detail.classList.contains('is-open')) continue;
      }
      return true;
    }
    return false;
  }

  private confirm(): void {
    if (this.newsUI.isOpen) return;
    if (this.onboardingUI.isOpen) return;
    if (this.calmTourUI.isOpen) return;
    if (this.overlayDialogOpen()) return;
    if (this.screen === 'menu' && !isTutorialDone(this.save.current)) this.startHomePlay();
    else if (this.screen === 'menu' || this.screen === 'gameover') this.startRun();
    else if (this.screen === 'daily-result') this.retryDailyChallenge();
    else if (this.screen === 'paused') this.resume();
    else if (this.screen === 'intro') {
      if (this.practiceMode) this.startPracticeLevel(this.pendingLevel);
      else this.startFromIntro();
    }
  }

  private toggleSound(): void {
    if (this.save.current.muted) {
      this.save.setMuted(false);
      this.save.setSound(true);
    } else {
      this.save.setSound(!this.save.current.sound);
    }
    this.applySave(this.save.current);
    this.audio.play('click');
  }

  /**
   * Unlock each achievement once (read-merge-write in the campaign save). The write is read back
   * before sparks are paid or toasts are shown, and once more after a short settle so two tabs
   * racing on the same unlock credit and toast only the winning write.
   */
  private unlockAchievements(ids: AchievementId[]): void {
    // Practice is read-only: no achievement counters, unlocks, toasts or sparks.
    if (this.practiceMode) return;
    const pending: Array<{ id: AchievementId; def: AchievementDef; claim: string; hardSuppress: boolean }> = [];
    const date = this.todayKey();
    const now = Date.now();
    for (const id of ids) {
      const def = getAchievement(id);
      if (!def) continue;
      const claim = this.campaignStore.unlockAchievement(id, date, now);
      if (claim) pending.push({ id, def, claim, hardSuppress: this.hardSuppressSparksGain });
    }
    if (pending.length === 0) return;
    const timer = window.setTimeout(() => {
      this.achievementTimers.delete(timer);
      this.finalizeAchievementClaims(pending);
    }, 50);
    this.achievementTimers.add(timer);
  }

  /** Read the save back after the settle delay, then pay/toast only claims still stored as winner. */
  private finalizeAchievementClaims(
    pending: Array<{ id: AchievementId; def: AchievementDef; claim: string; hardSuppress: boolean }>,
  ): void {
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
    this.engine.confettiBurst('achievement');
    const sparksBefore = this.coins;
    const hardSuppress = pending.some((item) => item.hardSuppress);
    const wasSuppressed = this.suppressSparksGain;
    if (hardSuppress) {
      this.suppressSparksGain = true;
      this.hardSuppressSparksGain = true;
    }
    try {
      this.save.earnSparks(paid);
      for (const def of unlocked) this.ui.showAchievementToast(def);
      // A clear/fail card already plays its own clear/fail cue right away; match the old behaviour
      // where the unlock cue was stopped by that card cue, not replayed after the settle delay.
      if (this.screen !== 'clear' && this.screen !== 'fail') {
        this.audio.play('unlock');
        this.haptic(12);
      }
      this.applySave(this.save.current);
    } finally {
      if (hardSuppress) {
        this.suppressSparksGain = wasSuppressed;
        this.hardSuppressSparksGain = false;
      }
    }
    this.maybePlaySparkChime(sparksBefore);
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

  /** Spark Saver: holding 500 sparks, checked whenever the balance is refreshed after spark changes. */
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

  private showScoreCue(): void {
    const value = Math.max(0, Math.floor(this.engine.score));
    this.ui.showA11yVisual('score', `Score ${value}`, `得分 ${value}`);
  }

  private handleEvent(event: GameEvent): void {
    const silentDaily = this.dailyChallengeMode && this.calm;
    const sfx = (name: Parameters<AudioEngine['play']>[0]): void => {
      if (!silentDaily) this.audio.play(name);
    };
    switch (event.type) {
      case 'pickup':
        if (event.kind === 'shield') {
          this.shieldUsedThisRun = true;
          sfx('shield');
          this.haptic(5);
        } else {
          sfx('star');
          this.ui.bumpScore();
          this.showScoreCue();
          this.runStars++;
          if (this.runStars === 25 && !this.dailyChallengeMode) this.unlockAchievements(['star_hunter']);
        }
        break;
      case 'smash':
        // A shield smash counts as a hit; a campaign clear with 0 hits needs none.
        this.runTookHit = true;
        if (this.practiceMode && !this.practiceHalfway) this.recordPracticeReviewHit();
        sfx('shield-hit');
        this.ui.bumpScore();
        this.showScoreCue();
        this.haptic(6);
        break;
      case 'ghost-pass':
        if (event.count === 10 && !this.dailyChallengeMode) this.unlockAchievements(['ghost_walker']);
        break;
      case 'shield-end':
        sfx('shield-end');
        break;
      case 'levelup':
        sfx('levelup');
        this.ui.setEdgeGlow(this.dailyChallengeMode ? 0 : this.edgeGlowForLevel(event.level));
        this.ui.bumpScore();
        this.showScoreCue();
        break;
      case 'milestone':
        sfx('milestone');
        this.ui.bumpScore();
        this.showScoreCue();
        break;
      case 'near-miss':
        this.ui.bumpScore();
        this.showScoreCue();
        sfx('near-miss');
        break;
      case 'dodge':
        if (!this.dailyChallengeMode) this.noteQuestDodge();
        break;
      case 'power':
        sfx(
          `power-${event.kind}` as
            | 'power-slow'
            | 'power-ghost'
            | 'power-magnet'
            | 'power-double'
            | 'power-aegis',
        );
        if (event.kind === 'aegis') this.shieldUsedThisRun = true;
        this.ui.showPowerHint(event.kind);
        this.ui.showPowerPickup(event.kind);
        break;
      case 'power-end':
        break;
      case 'bomb':
        if (this.reducedMotion) {
          // Reduce Motion bomb: one static ring and one smash sound, no icon pop.
          sfx('bomb');
        } else {
          sfx('power-bomb');
          sfx('bomb');
          this.ui.showPowerPickup('bomb');
        }
        this.ui.bumpScore();
        this.showScoreCue();
        this.ui.showPowerHint('bomb');
        if (event.cleared >= 5 && !this.dailyChallengeMode) this.unlockAchievements(['bombardier']);
        break;
      case 'fever':
        sfx('fever');
        break;
      case 'death':
        this.runTookHit = true;
        if (this.practiceMode && !this.practiceHalfway) this.recordPracticeReviewHit();
        if (this.chainMode) {
          // Boss Chain: any hit ends the chain at once (no death animation delay).
          this.finishChainFail('hit');
          break;
        }
        if (this.dailyChallengeMode && this.calm) {
          // Calm Play during Daily Challenge: no sound at all.
        } else if (this.calm && (this.activeLevel?.boss4 || this.activeLevel?.boss3)) {
          // Calm Play: crash sound capped at UI click level, no haptic punch.
          this.audio.play('click');
        } else {
          sfx('death');
          this.haptic(24);
        }
        this.deathTimer = TUNING.deathDuration;
        this.ui.setCountdown(null);
        this.ui.setEdgeGlow(0);
        // Campaign deaths never touch the Infinite best, sparks breakdown or leaderboard.
        // Daily Challenge deaths are finished by finishDailyChallenge after the hit pause.
        if (!this.activeLevel && !this.dailyChallengeMode) this.commitRunAtDeath();
        break;
      case 'banner':
        this.ui.showBanner(event.text);
        if (event.text === 'BOSS INCOMING') {
          this.audio.play('boss-warning');
          this.ui.showA11yVisual('boss', 'Boss incoming', '首领即将出现');
        }
        break;
      case 'gauntlet':
        this.audio.play('gauntlet');
        break;
      case 'boss-pip':
        // HUD sync handles the 120 ms marker and core reaction; no new sound cue.
        this.ui.updateBossHud(this.engine.boss5Info);
        break;
      case 'boss-phase':
        this.ui.showBossPhaseBanner(event.phase);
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
    const result = validateName(name);
    const clean = result.ok ? result.cleaned : '';
    if (!name || !clean) {
      // UGC clear/reset path: the leaderboard name is cleared.
      this.username = '';
      this.usernameRaw = '';
      this.usernameExplicit = false;
      writeString(STORAGE_KEYS.username, '');
      saveStoredName(defaultName(getLang()));
      this.boardUI.setUsername('', '');
      this.setNameRequiredBanner(false);
      return;
    }
    // First-run default names are valid but stay non-explicit so the UI follows nd.lang.
    this.username = clean;
    this.usernameRaw = clean;
    this.usernameExplicit = !isDefaultName(clean);
    writeString(STORAGE_KEYS.username, clean);
    saveStoredName(clean);
    this.boardUI.setUsername(clean, clean);
    this.setNameRequiredBanner(false);
  }

  private setNameRequiredBanner(show: boolean): void {
    const banner = document.getElementById('name-required');
    if (banner) banner.hidden = !show;
  }

  /** Open the shared static rename dialog with the raw saved name. */
  private openNameDialog(): void {
    this.nameDialog.open(this.usernameRaw);
  }

  /** Save a validated new name locally; old leaderboard rows keep their old name. */
  private saveRenamedName(name: string): void {
    const result = validateName(name);
    if (!result.ok) return;
    this.setUsername(result.cleaned);
    clearNamePromptMark();
    this.ui.hideNamePrompt();
    this.audio.play('click');
    if (this.screen === 'leaderboard') void this.refreshBoard();
  }

  /** Save the name typed on the game-over card. Returns an error message, or '' on success. */
  private saveNameFromOver(raw: string): string {
    const result = validateName(raw);
    if (!result.ok) {
      const key = validationErrorKey(result.code);
      return key ? ugcText(key, 'both') : 'Please choose another name.';
    }
    this.setUsername(result.cleaned);
    clearNamePromptMark();
    this.ui.hideNamePrompt();
    this.audio.play('bonus');
    if (this.lastRun && !this.runSubmitted) {
      void this.submitRun(this.lastRun.score, this.lastRun.level, this.lastRun.durationMs, this.lastRun.steady === true);
    }
    return '';
  }

  /** Player skipped the name prompt: scores still save locally, nothing is sent. */
  private skipName(): void {
    this.ui.hideNamePrompt();
    this.audio.play('click');
  }

  private openBoard(from: 'menu' | 'gameover'): void {
    if (this.screen !== 'menu' && this.screen !== 'gameover') return;
    this.hideBackupReminderCard();
    this.audio.play('click');
    this.boardReturn = from;
    this.screen = 'leaderboard';
    this.boardFilter = DEFAULT_BOARD_FILTER;
    this.boardSnapshot = null;
    this.ui.setState('leaderboard');
    this.boardUI.open(this.boardFilter, this.username, this.usernameRaw || this.username);
    this.boardUI.setRival(this.rivalLine);
    this.boardUI.setOffline(!this.isOnline());
    void this.refreshBoard();
  }

  private closeBoard(): void {
    if (this.screen !== 'leaderboard') return;
    this.boardSeq++;
    this.boardUI.close();
    this.screen = this.boardReturn;
    this.ui.setState(this.boardReturn);
    if (this.boardReturn === 'menu') this.maybeShowBackupReminder();
    this.audio.play('click');
  }

  private setBoardFilter(filter: BoardFilter): void {
    if (this.screen !== 'leaderboard') return;
    if (filter !== 'all' && filter !== 'today' && filter !== 'steady' && filter !== 'week') return;
    this.boardFilter = filter;
    void this.refreshBoard();
  }

  private async refreshBoard(): Promise<void> {
    const seq = ++this.boardSeq;
    const filter = this.boardFilter;
    const name = this.username;
    const offline = !this.isOnline();
    this.boardUI.setOffline(offline);
    if (!offline) this.boardUI.setLoading(true);
    let snap: BoardSnapshot | null = null;
    try {
      snap = await this.board.board(filter, name);
    } catch {
      snap = null;
    }
    if (seq !== this.boardSeq || this.screen !== 'leaderboard') return;
    if (!snap || (snap.failed && !offline)) {
      this.boardUI.setLoading(false);
      if (this.boardSnapshot) {
        // Keep the last good list on screen; never clear it into a blank list.
        this.boardFilter = this.boardSnapshot.filter;
        this.boardUI.render(this.boardSnapshot);
        return;
      }
      if (offline) {
        this.boardUI.setOffline(true);
        return;
      }
      const best = Math.max(this.best, snap?.me?.score ?? 0);
      this.boardUI.showError(best > 0 ? best : null);
      return;
    }
    this.boardUI.setLoading(false);
    this.boardSnapshot = snap;
    this.boardUI.setOffline(offline);
    this.boardUI.render(snap);
  }

  /** One submit per run. Never throws; a failed remote write falls back to the local board. */
  private async submitRun(score: number, level: number, durationMs: number, steady = false): Promise<void> {
    if (this.runSubmitted) return;
    this.runSubmitted = true;
    const name = this.username;
    if (!name) return;
    // An update reload must not abort the score POST (or spend the 20 s submit guard).
    setUpdateHold('submit', true);
    try {
      await this.postRunScore(score, level, durationMs, steady, name);
    } finally {
      setUpdateHold('submit', false);
    }
  }

  private async postRunScore(score: number, level: number, durationMs: number, steady: boolean, name: string): Promise<void> {
    const runId = this.board.takeRunTicket();
    const seq = this.boardSeq;
    // Previous all-time snapshot, captured before this score is submitted.
    let previousSnap: BoardSnapshot | null = null;
    if (this.board.online) {
      try {
        previousSnap = await this.board.board('all', name);
      } catch {
        previousSnap = null;
      }
    }
    let outcome: SubmitOutcome;
    try {
      outcome = await this.board.submit({
        username: name,
        score,
        level,
        createdAt: Date.now(),
        durationMs,
        runId,
        ...(steady ? { steady: true, mode: 'campaign' as const } : {}),
      });
    } catch {
      outcome = { ok: false };
    }
    this.lastSubmitOutcome = { ...outcome };
    const postFailed = !outcome.ok || (outcome.source === 'local' && this.board.hasRemote && this.board.online);
    if (postFailed) {
      showA11yErrorAlert('Score not posted. Saved on this device.', '成绩未上传。已保存在本机。');
    }
    // Wave 5a: one accepted board post counts toward the weekly post badges (no auto-pay).
    if (outcome.ok) {
      this.save.noteWeeklyPost();
      this.applySave(this.save.current, false, false);
    }
    // Rival line: previous and new remote snapshots only; local/offline failure shows nothing.
    let rival: RetentionLine | null = null;
    if (outcome.ok && outcome.source === 'remote') {
      let nextSnap: BoardSnapshot | null = null;
      try {
        nextSnap = await this.board.board('all', name);
      } catch {
        nextSnap = null;
      }
      rival = rivalLine(previousSnap, nextSnap);
    } else {
      rival = rivalLine(previousSnap, null, true);
    }
    if (seq === this.boardSeq) {
      this.rivalLine = rival;
      this.ui.setOverRival(rival);
      this.boardUI.setRival(rival);
    }
    // Rank line: the POST returns the fresh all-time rank; local fallback uses the local pool.
    let text = '';
    if (outcome.ok && typeof outcome.rank === 'number' && outcome.rank > 0) {
      text = rankLine(outcome.rank, outcome.next ?? null);
    } else {
      try {
        const info = await this.board.rankForScore(score);
        if (info) text = rankLine(info.rank, info.next);
      } catch {
        text = '';
      }
    }
    if (!text) return;
    this.overRankText = text;
    if (this.screen === 'gameover' && seq === this.boardSeq) this.ui.setOverRank(text);
  }

  // ------------------------------------------------------------------------
  // 1v1 WITH A FRIEND (link challenge)
  // ------------------------------------------------------------------------

  private isDuelScreen(): boolean {
    return this.screen.startsWith('duel');
  }

  private freshDuelSeed(): number {
    if (this.duelNextSeed !== null) {
      const seed = this.duelNextSeed & 0xffff;
      this.duelNextSeed = null;
      return seed;
    }
    try {
      const buf = new Uint16Array(1);
      window.crypto.getRandomValues(buf);
      return buf[0] & 0xffff;
    } catch {
      return Math.floor(Math.random() * 65536) & 0xffff;
    }
  }

  private clearDuelHash(): void {
    if (typeof window === 'undefined') return;
    if (!window.location.hash.startsWith('#d/')) return;
    try {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    } catch {
      /* ignore */
    }
  }

  private stopDuelLoop(): void {
    window.clearTimeout(this.duelLockTimer);
    this.duelLockTimer = 0;
    this.duelActionLockUntil = 0;
    this.duelUI.setActionLock(false);
    this.duelRunning = false;
    this.duelAccumulator = 0;
    this.duelCountdownLeftMs = 0;
    this.duelCountdownIndex = -1;
    this.duelGoLeft = 0;
    this.duelBeatenShown = false;
  }

  private endDuelSession(clearHash: boolean): void {
    this.endDuelLobby(false);
    this.stopDuelLoop();
    this.duelUI.showBeaten(false);
    this.duelSim = null;
    this.duelRole = null;
    this.duelTargetCs = null;
    this.duelCode = null;
    this.duelLink = '';
    this.input.setDragBand(-Infinity, Infinity);
    this.input.setEnabled(false);
    this.input.releaseAll();
    if (clearHash) this.clearDuelHash();
  }

  private prepareDuelScreen(): void {
    this.setFieldMode(false);
    this.activeLevel = null;
    this.engine.cancelFreeze();
    this.ui.cancelSequences();
    this.ui.setHudNewBest(false);
    this.ui.setCombo(0);
    this.ui.setCampaignHud(false);
    this.ui.hideBanner();
    this.audio.stopAll();
    this.input.setEnabled(false);
    this.input.releaseAll();
  }

  private enterDuelScreen(state: GameScreen): void {
    this.screen = state;
    this.ui.setState(state);
  }

  // ------------------------------------------------------------------------
  // DUEL LOBBY (server-issued code, owner start, tap-only computer player)
  // ------------------------------------------------------------------------

  private lobbyDisplayName(): string {
    let ndName = '';
    try {
      ndName = window.localStorage.getItem('nd.name') ?? '';
    } catch {
      ndName = '';
    }
    return (
      normalizeUsername(ndName) ||
      normalizeUsername(this.username) ||
      normalizeUsername(readString(STORAGE_KEYS.username, '')) ||
      'PLAYER'
    );
  }

  private stopDuelLobbyPoll(): void {
    this.duelLobbyPollSeq++;
    if (this.duelLobbyPollTimer) {
      window.clearTimeout(this.duelLobbyPollTimer);
      this.duelLobbyPollTimer = 0;
    }
    this.duelLobbyPolling = false;
  }

  private endDuelLobby(leaveServer: boolean): void {
    const code = this.duelLobbyCode;
    this.stopDuelLobbyPoll();
    if (leaveServer && code) {
      void this.roomClient.leaveRoom(code).catch(() => undefined);
    }
    this.duelLobbyRoom = null;
    this.duelLobbyCode = '';
    this.duelInviteName = '';
    this.duelLobbyEnteringRace = false;
    this.lobbyOpLock.release();
    this.lobbyBotLock.release();
    this.lobbyTierLock.release();
    this.lobbyStartLock.release();
    this.lobbyLeaveLock.release();
    this.duelLobbyUI.setCreateBusy(false);
    this.duelLobbyUI.setJoinBusy(false);
    this.duelLobbyUI.setBotBusy(false);
    this.duelLobbyUI.setTierBusy(false);
    this.duelLobbyUI.setStartBusy(false);
    this.duelLobbyUI.setLeaveBusy(false);
    if (this.screen !== 'duel-lobby') this.duelLobbyUI.hide();
  }

  private backgroundDuelLobby(): void {
    if (this.screen !== 'duel-lobby') return;
    // Phone lock or app switch pauses polling only. The server holds the seat for 60 s.
    this.duelLobbyUI.suspend();
    this.stopDuelLobbyPoll();
  }

  private scheduleDuelLobbyPoll(delayMs = 500): void {
    this.stopDuelLobbyPollTimerOnly();
    const seq = this.duelLobbyPollSeq;
    this.duelLobbyPollTimer = window.setTimeout(() => {
      this.duelLobbyPollTimer = 0;
      void this.pollDuelLobby(seq);
    }, Math.max(50, delayMs));
  }

  private stopDuelLobbyPollTimerOnly(): void {
    if (this.duelLobbyPollTimer) {
      window.clearTimeout(this.duelLobbyPollTimer);
      this.duelLobbyPollTimer = 0;
    }
  }

  private async pollDuelLobby(seq: number): Promise<void> {
    if (seq !== this.duelLobbyPollSeq || this.screen !== 'duel-lobby' || !this.duelLobbyCode) return;
    if (!this.isOnline()) {
      this.stopDuelLobbyPoll();
      this.duelLobbyUI.setOffline(true);
      return;
    }
    if (this.duelLobbyPolling) return;
    const code = this.duelLobbyCode;
    this.duelLobbyPolling = true;
    try {
      const res = await this.roomClient.pollRoom(code);
      if (seq !== this.duelLobbyPollSeq || this.screen !== 'duel-lobby' || this.duelLobbyCode !== code) return;
      this.duelLobbyPolling = false;
      if (res.closed || res.ended || !res.room) {
        this.stopDuelLobbyPoll();
        this.duelLobbyRoom = null;
        this.duelLobbyCode = '';
        this.duelLobbyUI.showStart({ errorKey: 'duel.closed' });
        return;
      }
      const room = res.room;
      if (room.status === 'closed') {
        this.stopDuelLobbyPoll();
        this.duelLobbyRoom = null;
        this.duelLobbyCode = '';
        this.duelLobbyUI.showStart({ errorKey: 'duel.closed' });
        return;
      }
      this.duelLobbyRoom = room;
      this.rememberRoomOpponent(room);
      if (room.status === 'racing' && room.match) {
        this.enterDuelLobbyRace(room);
        return;
      }
      this.duelLobbyUI.showWaiting(room);
      this.scheduleDuelLobbyPoll(500);
    } catch (err) {
      if (seq !== this.duelLobbyPollSeq || this.screen !== 'duel-lobby' || this.duelLobbyCode !== code) return;
      this.duelLobbyPolling = false;
      const key = err instanceof RoomApiError && err.code === 'not_member' ? 'duel.closed' : 'duel.errNet';
      if (key === 'duel.closed') {
        this.stopDuelLobbyPoll();
        this.duelLobbyRoom = null;
        this.duelLobbyCode = '';
        this.duelLobbyUI.showStart({ errorKey: key });
        return;
      }
      if (!this.isOnline()) {
        // Offline drop: show the calm note and stop polling until back online.
        this.stopDuelLobbyPoll();
        this.duelLobbyUI.setOffline(true);
        return;
      }
      // Network drop: keep the room code on screen and retry quietly.
      this.duelLobbyUI.showWaitErrorKey('duel.errNet');
      this.scheduleDuelLobbyPoll(1200);
    }
  }

  /** Past friend opponent name for a room, taken from this player's point of view. */
  private lobbyOpponentName(room: RoomJson): string {
    if (room.bot || room.opponent?.kind === 'bot' || room.opponent?.bot) return '';
    const raw = room.you.isOwner
      ? room.guestName || (room.opponent && room.opponent.kind === 'player' ? room.opponent.name : '')
      : room.owner?.name ||
        room.hostName ||
        (room.opponent && room.opponent.kind === 'player' ? room.opponent.name : '');
    return typeof raw === 'string' ? raw.trim() : '';
  }

  private rememberRoomOpponent(room: RoomJson): void {
    const name = this.lobbyOpponentName(room);
    if (name) setRecentRoomName(room.code, name);
  }

  /** Existing read-only room lookup for recent rows. Expired or gone codes are not valid. */
  private async lookupRecentRoom(code: string): Promise<boolean> {
    if (!/^[A-Z0-9]{4}$/.test(code)) return false;
    try {
      const res = await this.roomClient.pollRoom(code);
      return isRecentRoomLookupValid(res);
    } catch (err) {
      if (err instanceof RoomApiError) {
        const expired = ['not_found', 'ended', 'expired', 'closed', 'ROOM_CLOSED', 'WINDOW_CLOSED'];
        if (expired.includes(err.code)) return false;
      }
      // Existing room that needs membership, or a network drop: keep Copy code useful.
      return true;
    }
  }

  private applyLobbyRoom(room: RoomJson): void {
    this.duelLobbyRoom = room;
    this.duelLobbyCode = room.code;
    this.rememberRoomOpponent(room);
    this.duelLobbyUI.showWaiting(room);
    if (room.status === 'racing' && room.match) {
      this.enterDuelLobbyRace(room);
      return;
    }
    this.scheduleDuelLobbyPoll(500);
  }

  private async lobbyCreate(): Promise<void> {
    if (this.screen !== 'duel-lobby') return;
    if (!this.isOnline()) {
      this.duelLobbyUI.setOffline(true);
      return;
    }
    const token = this.lobbyOpLock.acquire();
    if (token === null) return;
    this.duelLobbyUI.clearError();
    this.duelLobbyUI.setCreateBusy(true);
    const inviteName = this.duelInviteName;
    try {
      const res = await this.roomClient.createRoom(this.lobbyDisplayName());
      if (!this.lobbyOpLock.isCurrent(token)) return;
      this.lobbyOpLock.release(token);
      if (this.screen !== 'duel-lobby') return;
      this.duelLobbyUI.setCreateBusy(false);
      if (!res.room) {
        this.duelLobbyUI.showErrorKey('duel.errNet');
        return;
      }
      // Save the real code only after the server created the room.
      rememberRecentRoomEntry(res.room.code, inviteName);
      this.applyLobbyRoom(res.room);
    } catch {
      if (!this.lobbyOpLock.isCurrent(token)) return;
      this.lobbyOpLock.release(token);
      if (this.screen !== 'duel-lobby') return;
      this.duelLobbyUI.setCreateBusy(false);
      if (!this.isOnline()) {
        this.duelLobbyUI.setOffline(true);
        return;
      }
      // Never show a fake code on failure.
      this.duelLobbyUI.showErrorKey('duel.errNet');
    }
  }

  private async lobbyJoin(code: string): Promise<void> {
    if (this.screen !== 'duel-lobby') return;
    if (!this.isOnline()) {
      this.duelLobbyUI.setOffline(true);
      return;
    }
    const token = this.lobbyOpLock.acquire();
    if (token === null) return;
    this.duelLobbyUI.clearError();
    this.duelLobbyUI.setJoinBusy(true);
    try {
      const res = await this.roomClient.joinRoom(code, this.lobbyDisplayName());
      if (!this.lobbyOpLock.isCurrent(token)) return;
      this.lobbyOpLock.release(token);
      if (this.screen !== 'duel-lobby') return;
      this.duelLobbyUI.setJoinBusy(false);
      if (!res.room) {
        this.duelLobbyUI.showErrorKey('duel.errNet');
        return;
      }
      // Save the real code only after the server accepted the join.
      rememberRecentRoomEntry(res.room.code, this.lobbyOpponentName(res.room));
      this.applyLobbyRoom(res.room);
    } catch (err) {
      if (!this.lobbyOpLock.isCurrent(token)) return;
      this.lobbyOpLock.release(token);
      if (this.screen !== 'duel-lobby') return;
      this.duelLobbyUI.setJoinBusy(false);
      if (!this.isOnline()) {
        this.duelLobbyUI.setOffline(true);
        return;
      }
      this.duelLobbyUI.showErrorKey(roomErrorKey(err));
    }
  }

  private lobbyLeave(): void {
    if (this.screen !== 'duel-lobby') return;
    if (!this.isOnline()) {
      this.stopDuelLobbyPoll();
      this.duelLobbyRoom = null;
      this.duelLobbyCode = '';
      this.duelLobbyUI.showStart();
      this.duelLobbyUI.setOffline(true);
      return;
    }
    const token = this.lobbyLeaveLock.acquire();
    if (token === null) return;
    const code = this.duelLobbyCode;
    this.duelLobbyUI.setLeaveBusy(true);
    this.stopDuelLobbyPoll();
    if (code) void this.roomClient.leaveRoom(code).catch(() => undefined);
    this.duelLobbyRoom = null;
    this.duelLobbyCode = '';
    this.duelInviteName = '';
    this.lobbyLeaveLock.release(token);
    this.duelLobbyUI.setLeaveBusy(false);
    // Return to the lobby start at once; host close is confirmed by the server request above.
    this.duelLobbyUI.showStart();
  }

  private async lobbyAddBot(): Promise<void> {
    if (this.screen !== 'duel-lobby' || !this.duelLobbyRoom || !this.duelLobbyCode) return;
    if (!this.isOnline()) {
      this.duelLobbyUI.setOffline(true);
      return;
    }
    if (this.duelLobbyRoom.bot) return;
    if (!this.duelLobbyRoom.you.isOwner) return;
    if (this.duelLobbyRoom.botTier === 'none') return;
    const token = this.lobbyBotLock.acquire();
    if (token === null) return;
    const code = this.duelLobbyCode;
    this.duelLobbyUI.setBotBusy(true);
    this.duelLobbyUI.clearWaitError();
    try {
      const res = await this.roomClient.addBot(code);
      if (!this.lobbyBotLock.isCurrent(token)) return;
      this.lobbyBotLock.release(token);
      if (this.screen !== 'duel-lobby' || this.duelLobbyCode !== code) return;
      this.duelLobbyUI.setBotBusy(false);
      if (res.room && res.room.code === code) {
        this.duelLobbyRoom = res.room;
        this.duelLobbyUI.showWaiting(res.room);
      }
    } catch (err) {
      if (!this.lobbyBotLock.isCurrent(token)) return;
      this.lobbyBotLock.release(token);
      if (this.screen !== 'duel-lobby' || this.duelLobbyCode !== code) return;
      this.duelLobbyUI.setBotBusy(false);
      if (!this.isOnline()) {
        this.duelLobbyUI.setOffline(true);
        return;
      }
      this.duelLobbyUI.showWaitErrorKey(roomErrorKey(err));
    }
  }

  private async lobbySetTier(tier: RoomBotTier): Promise<void> {
    if (this.screen !== 'duel-lobby' || !this.duelLobbyRoom || !this.duelLobbyCode) return;
    if (!this.isOnline()) {
      this.duelLobbyUI.setOffline(true);
      return;
    }
    if (!this.duelLobbyRoom.you.isOwner) return;
    if (this.duelLobbyRoom.status !== 'open') return;
    const token = this.lobbyTierLock.acquire();
    if (token === null) return;
    const code = this.duelLobbyCode;
    this.duelLobbyUI.setTierBusy(true);
    this.duelLobbyUI.clearWaitError();
    try {
      const res = await this.roomClient.setBotTier(code, tier);
      if (!this.lobbyTierLock.isCurrent(token)) return;
      this.lobbyTierLock.release(token);
      if (this.screen !== 'duel-lobby' || this.duelLobbyCode !== code) return;
      this.duelLobbyUI.setTierBusy(false);
      if (res.room && res.room.code === code) {
        this.duelLobbyRoom = res.room;
        this.duelLobbyUI.showWaiting(res.room);
      }
    } catch (err) {
      if (!this.lobbyTierLock.isCurrent(token)) return;
      this.lobbyTierLock.release(token);
      if (this.screen !== 'duel-lobby' || this.duelLobbyCode !== code) return;
      this.duelLobbyUI.setTierBusy(false);
      if (!this.isOnline()) {
        this.duelLobbyUI.setOffline(true);
        return;
      }
      this.duelLobbyUI.showWaitErrorKey(roomErrorKey(err));
    }
  }

  private async lobbyStart(): Promise<void> {
    if (this.screen !== 'duel-lobby' || !this.duelLobbyRoom || !this.duelLobbyCode) return;
    if (!this.isOnline()) {
      this.duelLobbyUI.setOffline(true);
      return;
    }
    if (!this.duelLobbyRoom.you.isOwner) {
      this.duelLobbyUI.showWaitErrorKey('duel.ownerOnly');
      return;
    }
    const token = this.lobbyStartLock.acquire();
    if (token === null) return;
    const code = this.duelLobbyCode;
    this.duelLobbyUI.setStartBusy(true);
    this.duelLobbyUI.clearWaitError();
    try {
      const res = await this.roomClient.startRoom(code);
      if (!this.lobbyStartLock.isCurrent(token)) return;
      this.lobbyStartLock.release(token);
      if (this.screen !== 'duel-lobby' || this.duelLobbyCode !== code) return;
      this.duelLobbyUI.setStartBusy(false);
      if (!res.room) {
        this.duelLobbyUI.showWaitErrorKey('duel.errNet');
        return;
      }
      this.applyLobbyRoom(res.room);
    } catch (err) {
      if (!this.lobbyStartLock.isCurrent(token)) return;
      this.lobbyStartLock.release(token);
      if (this.screen !== 'duel-lobby' || this.duelLobbyCode !== code) return;
      this.duelLobbyUI.setStartBusy(false);
      if (!this.isOnline()) {
        this.duelLobbyUI.setOffline(true);
        return;
      }
      this.duelLobbyUI.showWaitErrorKey(roomErrorKey(err));
    }
  }

  private clearQuickBotState(): void {
    this.quickBotRun = null;
    this.quickBotStarted = false;
    this.quickRoomBot = false;
    this.quickBotOut = false;
    this.quickRoomBotResultPending = null;
    this.quickRoomBotResultSending = false;
    this.quickRoomBotResultSubmitted = false;
    this.quickUI.setBotOut(false);
  }

  private isBotMatch(m: QuickMatchJson | null): boolean {
    return Boolean(m && (m.roomBot || m.opponent?.name === 'Computer' || m.opponent?.name === 'Computer 电脑玩家'));
  }

  private roomBotLabel(): string {
    return t('duel.stationComputer', getLang());
  }

  private queueRoomBotResult(): Promise<void> {
    if (!this.quickRoomBot || !this.quickBotRun || !this.quickState.match) return Promise.resolve();
    if (this.quickRoomBotResultSubmitted) return Promise.resolve();
    const summary = botRunSummary(this.quickBotRun);
    this.quickRoomBotResultPending = { score: summary.score, tMs: summary.tMs };
    return this.sendRoomBotResult();
  }

  private async sendRoomBotResult(): Promise<void> {
    const pending = this.quickRoomBotResultPending;
    const m = this.quickState.match;
    if (!pending || !m || this.quickRoomBotResultSending || this.quickRoomBotResultSubmitted) return;
    const id = m.matchId;
    this.quickRoomBotResultSending = true;
    try {
      const res = await this.quickClient.botResult(id, pending.score, pending.tMs);
      this.quickRoomBotResultSending = false;
      this.quickRoomBotResultSubmitted = true;
      this.quickRoomBotResultPending = null;
      if (this.screen === 'quick' && this.quickState.match?.matchId === id) this.handleQuickResponse(res);
    } catch (err) {
      this.quickRoomBotResultSending = false;
      if (this.screen !== 'quick') return;
      if (err instanceof QuickApiError && err.code === 'already_submitted') {
        this.quickRoomBotResultSubmitted = true;
        this.quickRoomBotResultPending = null;
        try {
          const res = await this.quickClient.poll(id);
          if (this.screen === 'quick') this.handleQuickResponse(res);
        } catch {
          /* Poller will resync. */
        }
      }
    }
  }

  private enterDuelLobbyRace(room: RoomJson): void {
    if (this.screen !== 'duel-lobby' || this.duelLobbyEnteringRace) return;
    const match = room.match;
    if (!match) return;
    this.duelLobbyEnteringRace = true;
    this.stopDuelLobbyPoll();
    this.duelLobbyUI.hide();
    this.duelLobbyRoom = null;
    this.duelLobbyCode = '';
    this.prepareQuickScreen();
    this.screen = 'quick';
    this.ui.setState('quick');
    this.layout();
    this.quickJoining = false;
    window.clearTimeout(this.quickResultRetryTimer);
    this.quickResultRetryTimer = 0;
    this.quickRun = createQuickRun(match.seed);
    this.quickProgressAt = 0;
    this.quickLastProgressTMs = 0;
    this.quickProgressInFlight = false;
    this.quickResultSending = false;
    this.quickResultSubmitted = false;
    this.quickGoLeft = 0;
    this.duelInviteName = '';
    this.quickRoomCode = room.code;
    this.quickRoomRematchStarting = false;
    this.quickRoomRematchClosed = false;
    this.roomRematchLock.release();
    this.quickCountdownActive = false;
    this.quickCountdownLabel = '';
    this.quickUI.setCountdown(null);
    this.clearQuickBotState();
    this.duelResultUI.hide();
    const roomMatch: QuickMatchJson = {
      ...match,
      room: true,
      noCountdown: true,
      roomCode: room.code,
      roundNo: room.roundNo ?? match.roundNo ?? 1,
      rematchCountdown: (room.roundNo ?? match.roundNo ?? 1) > 1,
      roomOwnerSide: 'a',
    };
    const botMatch = this.isBotMatch(roomMatch) || Boolean(room.bot);
    if (botMatch) {
      roomMatch.roomBot = true;
      roomMatch.botTier = normalizeBotTier(match.botTier ?? room.botTier);
      this.quickRoomBot = true;
      const schedule = match.powerUps ?? duelPowerupSchedule(match.startAt ?? this.quickClient.clock.estNow(), QUICK.MATCH_MS);
      this.quickBotRun = createDuelBotRun(match.seed, roomMatch.botTier === 'easy' ? 'easy' : 'normal', {
        matchMs: QUICK.MATCH_MS,
        powerUps: schedule,
      });
    }
    if (!botMatch) {
      const oppName = roomMatch.opponent?.name || this.lobbyOpponentName(room);
      if (oppName) setRecentRoomName(room.code, oppName);
    }
    this.quickState = { ...initialQuickState };
    this.applyQuickState({ ...initialQuickState, view: 'racing', match: roomMatch }, true);
    this.quickUI.showRacing();
    this.quickUI.setBotOut(false);
    this.quickUI.setCountdown(null);
    this.quickPoller.configure('match', match.matchId, false);
    this.startDuelPowerSession(match.matchId);
    this.duelLobbyEnteringRace = false;
  }

  /** Menu mode card: DUEL A FRIEND. */
  private openDuelLobby(): void {
    this.endDuelSession(true);
    this.prepareDuelScreen();
    this.duelLobbyRoom = null;
    this.duelLobbyCode = '';
    this.duelInviteName = '';
    this.duelLobbyEnteringRace = false;
    this.enterDuelScreen('duel-lobby');
    this.duelLobbyUI.showStart();
    this.duelLobbyUI.setOffline(!this.isOnline());
    this.layout();
  }

  private openDuelStart(clearHash = true): void {
    this.endDuelSession(clearHash);
    this.prepareDuelScreen();
    this.enterDuelScreen('duel-start');
    this.duelUI.showStart();
    this.duelUI.setActionLock(false);
    this.layout();
  }

  private onDuelMenu(): void {
    if (this.screen !== 'menu') return;
    this.hideBackupReminderCard();
    this.openDuelLobby();
  }

  private openDuelFromPayload(seed: number, targetCs: number): void {
    this.endDuelSession(false);
    this.prepareDuelScreen();
    this.duelSeed = seed & 0xffff;
    this.duelTargetCs = targetCs;
    this.duelCode = encodeDuelCode(this.duelSeed, targetCs);
    this.duelLink = buildDuelLink(this.duelSeed, targetCs);
    this.enterDuelScreen('duel-challenge');
    this.duelUI.showChallenge(this.duelSeed, targetCs);
    this.duelUI.setActionLock(false);
    this.layout();
  }

  private showDuelBad(message: string): void {
    this.endDuelSession(false);
    this.prepareDuelScreen();
    this.enterDuelScreen('duel-bad');
    this.duelUI.showBad(message);
    this.duelUI.setActionLock(false);
    this.layout();
  }

  private openDuelCode(text: string): void {
    const result = decodeDuelCode(text);
    if (result.ok) {
      this.audio.play('click');
      this.openDuelFromPayload(result.payload.seed, result.payload.target);
    } else {
      this.audio.play('fail');
      this.showDuelBad(result.message);
    }
  }

  private routeDuelHash(hash: string): void {
    const result = decodeDuelCode(hash);
    if (result.ok) this.openDuelFromPayload(result.payload.seed, result.payload.target);
    else this.showDuelBad(result.message);
  }

  private handleDuelBootRoute(): void {
    if (typeof window === 'undefined') return;
    if (window.location.hash.startsWith('#d/')) this.routeDuelHash(window.location.hash);
  }

  private duelToMenu(): void {
    if (this.screen === 'duel-lobby') this.endDuelLobby(true);
    this.endDuelSession(true);
    this.goToMenu();
    this.layout();
  }

  private startDuelChallenge(): void {
    if (this.screen !== 'duel-challenge' || this.duelTargetCs === null) return;
    this.audio.play('click');
    this.startDuelRun('chaser', this.duelSeed, this.duelTargetCs);
  }

  private startDuelRun(role: DuelRole, seed: number, targetCs: number | null = null): void {
    this.applyBgThemeForRun();
    writeModeContinue('duel');
    window.clearTimeout(this.duelLockTimer);
    this.duelLockTimer = 0;
    this.duelActionLockUntil = 0;
    this.duelUI.setActionLock(false);
    this.prepareDuelScreen();
    this.duelSeed = seed & 0xffff;
    this.duelRole = role;
    this.duelTargetCs = role === 'chaser' ? targetCs : null;
    this.duelSim = createDuelState(this.duelSeed);
    this.runNoted = false;
    this.runHistoryAdded = false;
    this.armRunTicket();
    this.duelAccumulator = 0;
    this.duelCountdownLeftMs = DUEL.countdownSteps * DUEL.countdownStepMs;
    this.duelCountdownIndex = 0;
    this.duelGoLeft = 0;
    this.duelRunning = false;
    this.duelBeatenShown = false;
    this.duelBeatenUntil = 0;
    this.duelLastOutcome = null;
    this.duelCode = null;
    this.duelLink = '';
    if (role === 'chaser' && targetCs !== null) {
      this.duelCode = encodeDuelCode(this.duelSeed, targetCs);
      this.duelLink = buildDuelLink(this.duelSeed, targetCs);
    }
    this.enterDuelScreen('duel-run');
    this.duelUI.showRun(role, this.duelTargetCs, 0);
    this.duelUI.setCountdown(String(DUEL.countdownSteps));
    this.duelUI.setActionLock(false);
    this.layout();
    this.audio.play('tick');
  }

  private beginDuelSimulation(): void {
    if (!this.duelSim) return;
    this.duelRunning = true;
    this.duelAccumulator = 0;
    this.duelCountdownIndex = -1;
    this.duelGoLeft = DUEL.goMs / 1000;
    this.duelUI.setCountdown('GO!');
    this.audio.play('go');
    this.input.reset(this.duelSim.player.x);
    this.input.setEnabled(true);
  }

  private updateDuel(dt: number): void {
    const sim = this.duelSim;
    const role = this.duelRole;
    if (!sim || !role) return;
    if (this.screen !== 'duel-run') return;

    if (this.duelCountdownLeftMs > 0) {
      this.duelCountdownLeftMs = Math.max(0, this.duelCountdownLeftMs - dt * 1000);
      if (this.duelCountdownLeftMs <= 0) {
        this.beginDuelSimulation();
      } else {
        const elapsed = DUEL.countdownSteps * DUEL.countdownStepMs - this.duelCountdownLeftMs;
        const idx = Math.min(DUEL.countdownSteps - 1, Math.floor(elapsed / DUEL.countdownStepMs));
        if (idx !== this.duelCountdownIndex) {
          this.duelCountdownIndex = idx;
          this.duelUI.setCountdown(String(DUEL.countdownSteps - idx));
          this.audio.play('tick');
        }
      }
      return;
    }

    if (this.duelGoLeft > 0) {
      this.duelGoLeft -= dt;
      if (this.duelGoLeft <= 0) {
        this.duelGoLeft = 0;
        this.duelUI.setCountdown(null);
      }
    }

    if (!this.duelRunning) return;
    if (sim.mode !== 'running') {
      this.finishDuelRun(false);
      return;
    }

    this.duelAccumulator += dt;
    const control = this.input.getState();
    const duelInput: DuelInput = {
      axis: control.axis,
      dragTargetX: control.dragTargetX,
      snap: control.snap,
      speedScale: control.speedScale,
    };
    let steps = 0;
    while (this.duelAccumulator >= DUEL.stepDt && steps < DUEL.maxStepsPerFrame) {
      stepDuel(sim, duelInput);
      duelInput.snap = false;
      this.duelAccumulator -= DUEL.stepDt;
      steps++;
      if (sim.mode !== 'running') break;
    }
    if (steps >= DUEL.maxStepsPerFrame) this.duelAccumulator = 0;
    if (steps > 0) {
      if (control.axis !== 0) this.input.setTargetX(sim.player.x);
      this.duelUI.updateRun(role, sim.centis, this.duelTargetCs);
      if (
        role === 'chaser' &&
        this.duelTargetCs !== null &&
        sim.centis > this.duelTargetCs &&
        !this.duelBeatenShown
      ) {
        this.duelBeatenShown = true;
        this.duelBeatenUntil = performance.now() + 1000;
        this.duelUI.showBeaten(true);
      }
    }
    if (this.duelBeatenShown && this.duelBeatenUntil > 0 && performance.now() >= this.duelBeatenUntil) {
      // Hide the banner once; duelBeatenShown stays true so it never re-fires in this run.
      this.duelBeatenUntil = 0;
      this.duelUI.showBeaten(false);
    }
    if (sim.mode !== 'running') this.finishDuelRun(false);
  }

  private finishDuelRun(giveUp: boolean): void {
    if ((this.screen !== 'duel-run' && this.screen !== 'duel-paused') || !this.duelSim || !this.duelRole) return;
    const sim = this.duelSim;
    const role = this.duelRole;
    if (giveUp) {
      if (sim.mode === 'running') sim.mode = 'dead';
      sim.player.alive = false;
    }
    this.duelRunning = false;
    this.duelGoLeft = 0;
    this.duelCountdownLeftMs = 0;
    this.duelUI.setPaused(false);
    this.duelUI.setCountdown(null);
    this.duelUI.showBeaten(false);
    this.duelBeatenShown = false;
    this.input.setEnabled(false);
    this.input.releaseAll();
    const myCs = Math.max(0, Math.min(DUEL_TARGET_MAX, sim.centis));
    const maxReached = sim.mode === 'max' || myCs >= DUEL_TARGET_MAX;
    this.duelLastMyCs = myCs;
    if (role === 'setter') {
      this.duelLastOutcome = 'setter';
      this.duelLastTargetCs = myCs;
      this.duelTargetCs = myCs;
      if (myCs >= DUEL.minCentisForCode) {
        this.duelCode = encodeDuelCode(this.duelSeed, myCs);
        this.duelLink = buildDuelLink(this.duelSeed, myCs);
        this.enterDuelScreen('duel-setter-result');
        this.duelUI.showSetterResult({
          centis: myCs,
          code: this.duelCode,
          link: this.duelLink,
          shareAvailable: this.duelUI.shareSupported(),
          maxReached,
        });
      } else {
        this.duelCode = null;
        this.duelLink = '';
        this.duelTargetCs = null;
        this.enterDuelScreen('duel-setter-result');
        this.duelUI.showSetterResult({
          centis: myCs,
          code: null,
          link: '',
          shareAvailable: false,
          maxReached,
        });
      }
      if (!giveUp && sim.mode === 'dead') this.audio.play('death');
      else if (!giveUp) this.audio.play('record');
    } else {
      const target = Math.max(DUEL_TARGET_MIN, Math.min(DUEL_TARGET_MAX, this.duelTargetCs ?? DUEL_TARGET_MIN));
      this.duelTargetCs = target;
      this.duelLastTargetCs = target;
      this.duelCode = encodeDuelCode(this.duelSeed, target);
      this.duelLink = buildDuelLink(this.duelSeed, target);
      let outcome: 'win' | 'loss' | 'draw';
      if (myCs > target) outcome = 'win';
      else if (myCs < target) outcome = 'loss';
      else outcome = 'draw';
      this.duelLastOutcome = outcome;
      if (outcome === 'win') {
        this.enterDuelScreen('duel-win');
        this.duelUI.showWin(myCs, target);
        this.audio.play('record');
      } else if (outcome === 'loss') {
        this.enterDuelScreen('duel-loss');
        this.duelUI.showLoss(myCs, target);
        this.audio.play(giveUp || sim.mode === 'dead' ? 'death' : 'fail');
      } else {
        this.enterDuelScreen('duel-draw');
        this.duelUI.showDraw(myCs, target);
        this.audio.play('click');
      }
    }
    const duelOutcome = this.duelLastOutcome;
    const duelTicket = this.consumeTicketRun();
    // Duel adds real-play season points at 1 point per 0.1 s of survival time.
    const duelSeasonPoints = Math.max(0, Math.floor(myCs / 10));
    if (role !== 'setter' && (duelOutcome === 'win' || duelOutcome === 'loss' || duelOutcome === 'draw')) {
      // Wave 3: a link duel that reached a normal win/loss/draw result counts as a finished duel.
      this.noteMatchFinished(duelOutcome === 'win', { score: myCs, ticketRun: duelTicket, seasonScore: duelSeasonPoints, duel: true });
    } else {
      this.noteRunFinished({ score: myCs, ticketRun: duelTicket, seasonScore: duelSeasonPoints });

    }
    // 0.4 s input lock on the action bar after a run ends.
    this.duelActionLockUntil = performance.now() + DUEL.inputLockMs;
    this.duelUI.setActionLock(true);
    window.clearTimeout(this.duelLockTimer);
    this.duelLockTimer = window.setTimeout(() => {
      this.duelLockTimer = 0;
      this.duelActionLockUntil = 0;
      this.duelUI.setActionLock(false);
    }, DUEL.inputLockMs);
  }

  private pauseDuel(silent = false): void {
    if (this.screen !== 'duel-run') return;
    this.autoResumeAfterHide = false;
    this.autoResumeDuelAfterHide = false;
    this.screen = 'duel-paused';
    this.input.setEnabled(false);
    this.input.releaseAll();
    this.duelAccumulator = 0;
    this.lastNow = 0;
    this.ui.setState('duel-paused');
    this.duelUI.setPaused(true);
    this.duelUI.showBeaten(false);
    if (!silent) this.audio.play('click');
  }

  private resumeDuel(): void {
    if (this.screen !== 'duel-paused' || !this.duelSim) return;
    this.autoResumeAfterHide = false;
    this.autoResumeDuelAfterHide = false;
    this.screen = 'duel-run';
    this.ui.setState('duel-run');
    this.duelUI.setPaused(false);
    this.duelAccumulator = 0;
    this.lastNow = performance.now();
    if (this.duelCountdownLeftMs > 0) {
      const elapsed = DUEL.countdownSteps * DUEL.countdownStepMs - this.duelCountdownLeftMs;
      const idx = Math.min(DUEL.countdownSteps - 1, Math.floor(elapsed / DUEL.countdownStepMs));
      this.duelCountdownIndex = idx;
      this.duelUI.setCountdown(String(DUEL.countdownSteps - idx));
      this.input.setEnabled(false);
    } else {
      this.input.reset(this.duelSim.player.x);
      this.input.setEnabled(true);
    }
    this.audio.play('click');
  }

  private giveUpDuel(): void {
    if (this.screen !== 'duel-paused' || !this.duelSim) return;
    this.finishDuelRun(true);
  }

  private retryDuel(): void {
    if (this.screen === 'duel-loss' || this.screen === 'duel-draw') {
      const target = this.duelLastTargetCs ?? this.duelTargetCs;
      if (target !== null && target >= DUEL_TARGET_MIN) {
        this.audio.play('click');
        this.startDuelRun('chaser', this.duelSeed, target);
      }
      return;
    }
    if (this.screen === 'duel-setter-result' && this.duelRole === 'setter') {
      this.audio.play('click');
      this.startDuelRun('setter', this.duelSeed);
    }
  }

  private sendDuelBack(): void {
    if (this.screen !== 'duel-win' || this.duelLastOutcome !== 'win') return;
    const winnerCs = this.duelLastMyCs;
    if (winnerCs < DUEL_TARGET_MIN || winnerCs > DUEL_TARGET_MAX) return;
    this.audio.play('click');
    const seed = this.duelSeed;
    const code = encodeDuelCode(seed, winnerCs);
    const link = buildDuelLink(seed, winnerCs);
    this.duelRole = 'setter';
    this.duelTargetCs = winnerCs;
    this.duelLastTargetCs = winnerCs;
    this.duelLastOutcome = 'setter';
    this.duelCode = code;
    this.duelLink = link;
    window.clearTimeout(this.duelLockTimer);
    this.duelLockTimer = 0;
    this.duelActionLockUntil = 0;
    this.duelUI.setActionLock(false);
    this.duelUI.setCountdown(null);
    this.enterDuelScreen('duel-setter-result');
    this.duelUI.showSetterResult({
      centis: winnerCs,
      code,
      link,
      shareAvailable: this.duelUI.shareSupported(),
      maxReached: winnerCs >= DUEL_TARGET_MAX,
    });
  }

  private tryDuelOnIpad(): void {
    if (this.screen !== 'duel-setter-result' || !this.duelCode) return;
    const target = this.duelLastTargetCs || this.duelTargetCs;
    if (target === null || target < DUEL_TARGET_MIN) return;
    this.audio.play('click');
    this.startDuelRun('chaser', this.duelSeed, target);
  }

  private playSoloFromDuel(): void {
    this.endDuelSession(true);
    this.startRun();
    this.layout();
  }

  private fallbackCopy(text: string): boolean {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }

  private writeClipboard(text: string): void {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        void navigator.clipboard.writeText(text).catch(() => this.fallbackCopy(text));
        return;
      }
    } catch {
      /* fall through */
    }
    this.fallbackCopy(text);
  }

  private copyDuelLink(): void {
    if (this.screen !== 'duel-setter-result' || !this.duelCode) return;
    this.duelLastCopied = this.duelLink;
    this.duelUI.setCopiedStatus('Link copied');
    this.audio.play('click');
    this.writeClipboard(this.duelLink);
  }

  private shareDuel(): void {
    if (this.screen !== 'duel-setter-result' || !this.duelCode) return;
    const share = (navigator as Navigator & { share?: (data: ShareData) => Promise<void> }).share;
    if (typeof share !== 'function') return;
    this.duelShareCalls++;
    this.audio.play('click');
    try {
      const targetCs = this.duelLastTargetCs || this.duelTargetCs || DUEL_TARGET_MIN;
      void Promise.resolve(
        share.call(navigator, {
          title: 'NEON DODGE — Duel a friend',
          text: `I scored ${duelSeconds(targetCs)} s. Beat it on the same field.`,
          url: this.duelLink,
        }),
      ).catch(() => undefined);
    } catch {
      /* ignore */
    }
  }

  private copyDuelResult(): void {
    const outcome = this.duelLastOutcome;
    if (this.screen !== 'duel-win' && this.screen !== 'duel-loss' && this.screen !== 'duel-draw') return;
    if (!outcome || outcome === 'setter') return;
    if (!this.duelLink) this.duelLink = buildDuelLink(this.duelSeed, this.duelLastTargetCs);
    const my = duelSeconds(this.duelLastMyCs);
    const target = duelSeconds(this.duelLastTargetCs);
    let text: string;
    if (outcome === 'win') text = `NEON DODGE duel — I won! ${my} s beats ${target} s. ${this.duelLink}`;
    else if (outcome === 'loss') text = `NEON DODGE duel — ${my} s vs ${target} s. ${this.duelLink}`;
    else text = `NEON DODGE duel — ${target} s each. ${this.duelLink}`;
    this.duelLastCopied = text;
    this.duelUI.setCopiedStatus('Result copied');
    this.audio.play('click');
    this.writeClipboard(text);
  }

  // ------------------------------------------------------------------------
  // QUICK MATCH (live 1v1)
  // ------------------------------------------------------------------------

  private isQuickScreen(): boolean {
    return this.screen === 'quick';
  }

  private prepareQuickScreen(): void {
    this.duelResultUI.hide();
    this.setFieldMode(false);
    this.activeLevel = null;
    this.engine.cancelFreeze();
    this.ui.cancelSequences();
    this.ui.setHudNewBest(false);
    this.ui.setCombo(0);
    this.ui.setCampaignHud(false);
    this.ui.hideBanner();
    this.audio.stopAll();
    this.input.setEnabled(false);
    this.input.releaseAll();
  }

  private endDuelPowerSession(): void {
    this.duelPowerPollSeq++;
    this.duelPowerUseSeq++;
    if (this.duelPowerPollTimer) {
      window.clearTimeout(this.duelPowerPollTimer);
      this.duelPowerPollTimer = 0;
    }
    if (this.duelPowerWaitTimer) {
      window.clearTimeout(this.duelPowerWaitTimer);
      this.duelPowerWaitTimer = 0;
    }
    this.duelPowerPolling = false;
    this.duelPowerUsing = false;
    this.duelPowerMatchId = '';
    this.duelPowerState = null;
    this.duelPowerBlinkLocal = {};
    this.duelPowerUI.hide();
  }

  private startDuelPowerSession(matchId: string): void {
    this.endDuelPowerSession();
    this.duelPowerMatchId = matchId;
    this.duelPowerPollSeq++;
    this.duelPowerUI.show();
    this.scheduleDuelPowerPoll(0);
  }

  private scheduleDuelPowerPoll(delayMs = 250): void {
    if (!this.duelPowerMatchId) return;
    if (this.duelPowerPollTimer) window.clearTimeout(this.duelPowerPollTimer);
    const seq = this.duelPowerPollSeq;
    this.duelPowerPollTimer = window.setTimeout(() => {
      this.duelPowerPollTimer = 0;
      void this.pollDuelPower(seq);
    }, Math.max(0, delayMs));
  }

  private async pollDuelPower(seq: number): Promise<void> {
    if (seq !== this.duelPowerPollSeq || !this.duelPowerMatchId) return;
    if (this.screen !== 'quick' || this.quickState.view !== 'racing') return;
    if (this.duelPowerPolling) return;
    const matchId = this.duelPowerMatchId;
    this.duelPowerPolling = true;
    try {
      const res = await this.roomClient.duelPowerState(matchId);
      if (seq !== this.duelPowerPollSeq || this.duelPowerMatchId !== matchId) return;
      this.duelPowerPolling = false;
      if (res.duel) this.applyDuelPowerState(res.duel);
      this.scheduleDuelPowerPoll(250);
    } catch {
      if (seq !== this.duelPowerPollSeq || this.duelPowerMatchId !== matchId) return;
      this.duelPowerPolling = false;
      // Keep the wait timer running: after 1 s with no update the strip shows WAITING.
      this.scheduleDuelPowerPoll(250);
    }
  }

  private applyDuelPowerState(state: DuelPowerStateJson): void {
    if (!this.duelPowerMatchId) return;
    this.duelPowerState = state;
    this.duelPowerUI.render(state, { stale: false });
    if (this.duelPowerWaitTimer) window.clearTimeout(this.duelPowerWaitTimer);
    const seq = this.duelPowerPollSeq;
    this.duelPowerWaitTimer = window.setTimeout(() => {
      this.duelPowerWaitTimer = 0;
      if (seq !== this.duelPowerPollSeq || !this.duelPowerMatchId || !this.duelPowerState) return;
      if (this.screen !== 'quick' || this.quickState.view !== 'racing') return;
      // Freeze every number at the last server snapshot and show WAITING.
      this.duelPowerUI.render(this.duelPowerState, { stale: true });
    }, 1000);
  }

  private async duelPowerUse(): Promise<void> {
    if (this.screen !== 'quick' || this.quickState.view !== 'racing') return;
    if (!this.duelPowerMatchId || !this.duelPowerState || this.duelPowerUsing) return;
    const own = this.duelPowerState.own;
    if (!own.canUse) return;
    const matchId = this.duelPowerMatchId;
    const slotIndex = this.duelPowerState.currentSlot?.index ?? this.duelPowerState.currentIndex;
    const useSeq = ++this.duelPowerUseSeq;
    this.duelPowerUsing = true;
    try {
      const res = await this.roomClient.useDuelPower(matchId, slotIndex);
      if (useSeq !== this.duelPowerUseSeq || this.duelPowerMatchId !== matchId) return;
      this.duelPowerUsing = false;
      if (res.duel) this.applyDuelPowerState(res.duel);
      this.scheduleDuelPowerPoll(0);
    } catch {
      if (useSeq !== this.duelPowerUseSeq || this.duelPowerMatchId !== matchId) return;
      this.duelPowerUsing = false;
      // Early, cooldown and double taps do nothing: no effect, no error flash, no sound.
      this.scheduleDuelPowerPoll(0);
    }
  }

  private duelPowerStepAt(matchTimeMs: number): DuelPowerStep | null {
    const state = this.duelPowerState;
    if (!this.duelPowerMatchId || !state || state.startAt === null) return null;
    const effect = state.own.effect;
    if (!effect) return null;
    const from = effect.startsAt - state.startAt;
    const to = effect.endsAt - state.startAt;
    if (matchTimeMs < from || matchTimeMs >= to) return null;
    if (effect.kind === 'shield') return { shield: true };
    if (effect.kind === 'slow') return { hazardSpeed: 0.75 };
    if (effect.kind === 'surge') return { scoreMultiplier: 1.5 };
    if (effect.kind === 'blink') {
      const local = this.duelPowerBlinkLocal[effect.slotIndex] ?? 0;
      const skipped = Math.max(effect.hazardsSkipped ?? 0, local);
      const remaining = Math.max(0, 2 - skipped);
      if (remaining <= 0) return null;
      const matchId = this.duelPowerMatchId;
      return {
        blinkSkipsRemaining: remaining,
        onBlinkSkip: () => {
          const nextLocal = Math.min(2, (this.duelPowerBlinkLocal[effect.slotIndex] ?? 0) + 1);
          this.duelPowerBlinkLocal[effect.slotIndex] = nextLocal;
          if (nextLocal >= 2) {
            effect.endsAt = Math.min(effect.endsAt, this.quickClient.clock.estNow());
          }
          void this.roomClient
            .skipDuelPowerHazard(matchId, effect.slotIndex)
            .then((res) => {
              if (this.duelPowerMatchId !== matchId) return;
              if (res.duel) this.applyDuelPowerState(res.duel);
            })
            .catch(() => undefined);
        },
      };
    }
    return null;
  }

  private duelPowerRenderCue(): { kind: string; color: string; alpha: number } | null {
    const effect = this.duelPowerState?.own.effect;
    if (!effect || !this.duelPowerMatchId) return null;
    const app = typeof document !== 'undefined' ? document.getElementById('app') : null;
    let reduce = app?.dataset.reduceMotion === 'true';
    if (!reduce && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      try {
        reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      } catch {
        reduce = false;
      }
    }
    const calm = app?.dataset.calm === 'true';
    const alpha = reduce || calm ? 0.1 : 0.22;
    return { kind: effect.kind, color: effect.color, alpha };
  }

  private endQuickSession(): void {
    this.quickJoinSeq++;
    this.endDuelPowerSession();
    this.quickPoller.stop();
    window.clearTimeout(this.quickResultRetryTimer);
    this.quickResultRetryTimer = 0;
    this.quickTimedOutCancelSeq++;
    this.quickRun = null;
    this.quickJoining = false;
    this.quickRoomCode = '';
    this.quickRoomRematchStarting = false;
    this.quickRoomRematchClosed = false;
    this.roomRematchLock.release();
    this.quickCountdownActive = false;
    this.quickCountdownLabel = '';
    this.quickGoLeft = 0;
    this.quickProgressAt = 0;
    this.quickLastProgressTMs = 0;
    this.quickProgressInFlight = false;
    this.quickResultSending = false;
    this.quickResultSubmitted = false;
    this.quickResultSoundKey = '';
    this.clearQuickBotState();
    this.duelResultUI.hide();
    this.quickState = quickReducer(this.quickState, { type: 'menu' });
    this.quickUI.setCountdown(null);
    this.input.setDragBand(-Infinity, Infinity);
    this.input.setEnabled(false);
    this.input.releaseAll();
  }

  private onQuickMenu(): void {
    if (this.screen !== 'menu') return;
    this.hideBackupReminderCard();
    this.prepareQuickScreen();
    this.screen = 'quick';
    this.ui.setState('quick');
    this.layout();
    this.startQuickSearch(false);
  }

  private startQuickSearch(lookingAgain: boolean): void {
    window.clearTimeout(this.quickResultRetryTimer);
    this.quickResultRetryTimer = 0;
    this.quickResultSubmitted = false;
    this.quickResultSending = false;
    this.quickRun = null;
    this.quickProgressAt = 0;
    this.quickLastProgressTMs = 0;
    this.quickProgressInFlight = false;
    this.quickGoLeft = 0;
    this.clearQuickBotState();
    this.quickJoining = true;
    this.quickPoller.stop();
    this.input.setEnabled(false);
    this.input.releaseAll();
    const now = this.quickClient.clock.estNow();
    const next = quickReducer(this.quickState, { type: 'start_search', now, lookingAgain });
    if (!this.isOnline()) {
      this.quickJoining = false;
      this.quickPoller.stop();
      this.applyQuickState({ ...next, view: 'searching', timedOut: true, error: 'offline' }, true);
      return;
    }
    this.applyQuickState(next, true);
    void this.joinQuick(++this.quickJoinSeq);
  }

  private async joinQuick(seq: number): Promise<void> {
    const name = this.username || 'PLAYER';
    if (!this.isOnline()) {
      this.quickJoining = false;
      if (seq !== this.quickJoinSeq) return;
      if (this.screen !== 'quick') return;
      this.quickPoller.stop();
      this.applyQuickState({ ...this.quickState, view: 'searching', timedOut: true, error: 'offline' }, true);
      return;
    }
    try {
      const res = await this.quickClient.join(name);
      if (seq !== this.quickJoinSeq) return;
      this.quickJoining = false;
      if (this.screen !== 'quick') return;
      this.handleQuickResponse(res);
      if (this.quickState.view === 'searching' && !this.quickState.timedOut) {
        this.quickPoller.configure('searching', null, false);
      }
    } catch {
      if (seq !== this.quickJoinSeq) return;
      this.quickJoining = false;
      if (this.screen !== 'quick') return;
      this.quickPoller.stop();
      const offline = !this.isOnline();
      this.applyQuickState({ ...this.quickState, view: 'searching', timedOut: true, error: offline ? 'offline' : 'connect' }, true);
      if (!offline) this.audio.play('fail');
    }
  }

  private applyQuickState(next: QuickState, forceTransition = false): void {
    const prev = this.quickState;
    this.quickState = next;
    if (this.screen !== 'quick') return;
    this.handleQuickTransition(prev, next, forceTransition);
    this.renderQuickView();
  }

  private handleQuickTransition(prev: QuickState, next: QuickState, force = false): void {
    const prevId = prev.match?.matchId ?? null;
    const nextId = next.match?.matchId ?? null;
    const viewChanged = next.view !== prev.view || force;
    const matchChanged = nextId !== prevId;

    if (next.view === 'searching') {
      if (next.timedOut) this.quickPoller.stop();
      this.quickRun = null;
      this.quickGoLeft = 0;
      this.input.setEnabled(false);
      this.input.releaseAll();
      this.quickUI.setCountdown(null);
      if (!next.timedOut && !this.quickJoining && viewChanged) {
        this.quickPoller.configure('searching', null, false);
      }
      return;
    }
    if (next.view === 'menu') {
      this.quickPoller.stop();
      this.input.setEnabled(false);
      this.input.releaseAll();
      return;
    }
    if (next.view === 'bot_race') {
      this.quickPoller.stop();
      this.quickProgressAt = 0;
      this.quickLastProgressTMs = 0;
      this.quickResultSubmitted = false;
      this.quickResultSending = false;
      this.quickGoLeft = 0;
      this.input.setEnabled(false);
      this.input.releaseAll();
      this.quickUI.setCountdown(null);
      return;
    }

    if (nextId) {
      if (matchChanged || prev.view === 'bot_race') {
        this.quickPoller.configure('match', nextId, false);
      }
    }
    {
      const m = next.match;
      const code = m?.roomCode || this.quickRoomCode;
      const oppName = m && m.room && !m.roomBot && !this.isBotMatch(m) ? m.opponent?.name ?? '' : '';
      if (code && oppName) setRecentRoomName(code, oppName);
    }
    if (matchChanged) {
      this.quickRun = next.match ? createQuickRun(next.match.seed) : null;
      if (!this.quickRoomBot) this.clearQuickBotState();
      this.quickProgressAt = 0;
      this.quickLastProgressTMs = 0;
      this.quickProgressInFlight = false;
      this.quickResultSending = false;
      this.quickResultSubmitted = false;
      this.quickGoLeft = 0;
      this.quickCountdownActive = false;
      this.quickCountdownLabel = '';
      if (next.match?.room) {
        this.quickRoomCode = next.match.roomCode ?? this.quickRoomCode;
        this.quickRoomRematchStarting = false;
        this.quickRoomRematchClosed = false;
        this.roomRematchLock.release();
      }
      window.clearTimeout(this.quickResultRetryTimer);
      this.quickResultRetryTimer = 0;
    }
    if (next.view === 'ready') {
      if (!this.quickRun && next.match) {
        this.quickRun = createQuickRun(next.match.seed);
      }
      this.input.setEnabled(false);
      this.input.releaseAll();
      if (next.match?.status === 'ready') this.quickUI.setCountdown(null);
      return;
    }
    if (next.view === 'racing') {
      if (!this.quickRun && next.match) {
        this.quickRun = createQuickRun(next.match.seed);
      }
      const now = this.quickClient.clock.estNow();
      const rm = next.match;
      const roomCountdown = Boolean(
        rm && rm.room && rm.rematchCountdown && rm.startAt !== null && now < rm.startAt,
      );
      if (rm && rm.room && matchChanged && this.duelPowerMatchId !== rm.matchId) {
        this.startDuelPowerSession(rm.matchId);
      }
      if (viewChanged || matchChanged) {
        this.armRunTicket();
        this.quickProgressAt = now;
        this.input.reset(this.quickRun ? this.quickRun.sim.player.x : DUEL.worldW / 2);
      }
      if (roomCountdown) {
        this.quickCountdownActive = true;
        this.input.setEnabled(false);
        this.input.releaseAll();
        this.setRoomCountdown(rm?.startAt as number, now);
        return;
      }
      if (now >= (rm?.startAt ?? 0) && !this.quickCountdownActive) this.input.setEnabled(true);
      else if (!rm?.room || !rm.rematchCountdown) this.input.setEnabled(true);
      return;
    }
    if (next.view === 'waiting_rival') {
      if (this.duelPowerMatchId) this.endDuelPowerSession();
      this.input.setEnabled(false);
      this.input.releaseAll();
      this.quickUI.setCountdown(null);
      return;
    }
    if (next.view === 'result' || next.view === 'rematch_wait') {
      if (this.duelPowerMatchId) this.endDuelPowerSession();
      // Duel results are server-confirmed only: pay no SPARKS, no badges, no
      // quest credit, no weekly board entry, and play no result sound.
      this.input.setEnabled(false);
      this.input.releaseAll();
      this.quickUI.setCountdown(null);
      if (next.view === 'result' && !next.match?.room) {
        const key = next.match
          ? `${next.match.matchId}:${next.match.winner ?? ''}:${next.outcome ?? ''}:${next.match.you.score}:${next.match.opponent.score}`
          : `bot:${next.bot?.seed ?? 0}:${next.outcome ?? ''}:${next.localScore}:${next.bot?.botFinalScore ?? 0}`;
        if (key !== this.quickResultSoundKey) {
          this.quickResultSoundKey = key;
          const quickScore = next.match ? next.match.you.score : next.localScore;
          // One save: match/run stats, Quick wins, best score, ticket count, Daily Hub quick
          // activity, season points and badge checks together.
          // Wave 3: an online Quick Match counts as a finished duel only when both players
          // finished inside the match; bot races, abandons and deadlines do not count.
          const finishedDuel =
            next.match !== null &&
            next.match.status === 'finished' &&
            next.match.reason === 'finished' &&
            next.match.you.finished === 1 &&
            next.match.opponent.finished === 1;
          this.noteMatchFinished(next.outcome === 'win', {
            score: quickScore,
            ticketRun: this.consumeTicketRun(),
            hubToday: this.todayHubKey(),
            seasonScore: Math.max(0, Math.floor(quickScore)),
            duel: finishedDuel,
            quickRound: true,
          });

          if (next.outcome === 'win') this.audio.play('win');
          else if (next.outcome === 'lose') this.audio.play('fail');
          else this.audio.play('click');
        }
      }
    }
  }

  private renderQuickView(): void {
    const st = this.quickState;
    const now = this.quickClient.clock.estNow();
    switch (st.view) {
      case 'searching': {
        this.duelResultUI.hide();
        this.quickUI.showSearching({
          elapsedMs: Math.max(0, now - st.searchingSince),
          timedOut: st.timedOut,
          lookingAgain: st.lookingAgain,
          offline: st.error === 'offline' || !this.isOnline(),
        });
        break;
      }
      case 'ready': {
        this.duelResultUI.hide();
        const m = st.match;
        if (m) {
          this.quickUI.showReady(m, m.you.ready);
          this.quickUI.updateHud({
            tag: t('duel.stationQuickMatch', getLang()),
            youScore: 0,
            rivalScore: 0,
            rivalLabel: this.isBotMatch(m) ? this.roomBotLabel() : t('duel.stationOpponent', getLang()),
            timeLeftMs: m.endsAt ? Math.max(0, m.endsAt - now) : QUICK.MATCH_MS,
          });
        }
        break;
      }
      case 'racing':
      case 'bot_race': {
        this.duelResultUI.hide();
        this.quickUI.showRacing();
        this.quickUI.setBotOut(st.view === 'bot_race' ? Boolean(st.bot?.out) : this.quickBotOut);
        break;
      }
      case 'waiting_rival': {
        // Before the finished server match arrives, show only the static
        // checking line. Never show a local or guessed score.
        this.duelResultUI.showPending();
        break;
      }
      case 'result':
      case 'rematch_wait': {
        const model = duelResultFromQuickState(st, 'en', {
          starting: this.quickRoomRematchStarting,
          closed: this.quickRoomRematchClosed,
        });
        if (model.status === 'result') {
          const quickKey = st.match?.matchId
            ? `quick:${st.match.matchId}`
            : `quick:bot:${st.bot?.seed ?? 0}:${st.outcome ?? 'none'}:${st.localScore}`;
          this.duelResultUI.showResult(model, quickKey);
        }
        else this.duelResultUI.showPending();
        break;
      }
      default:
        break;
    }
  }

  private updateQuick(_dt: number): void {
    const st = this.quickState;
    const now = this.quickClient.clock.estNow();

    if (st.view === 'searching') {
      const elapsed = Math.max(0, now - st.searchingSince);
      const next = quickReducer(st, { type: 'tick', now });
      if (!st.timedOut && next.timedOut) {
        this.applyQuickState(next);
        this.quickPoller.stop();
        const seq = ++this.quickTimedOutCancelSeq;
        void this.quickClient
          .cancel()
          .then((res) => {
            if (seq !== this.quickTimedOutCancelSeq || this.screen !== 'quick') return;
            if (this.quickState.view === 'searching' && this.quickState.timedOut && res.match) {
              this.handleQuickResponse(res);
            }
          })
          .catch(() => undefined);
      } else {
        this.quickUI.updateSearchElapsed(elapsed);
        this.quickUI.setSearchBotVisible(elapsed >= ROOM_BOT_WAIT_MS);
      }
      return;
    }

    if (st.view === 'ready') {
      const m = st.match;
      if (!m) return;
      this.quickUI.setCountdown(null);
      if (m.status === 'racing' && m.startAt !== null) {
        if (now < m.startAt) {
          this.quickUI.updateHud({
            tag: t('duel.stationQuickMatch', getLang()),
            youScore: 0,
            rivalScore: 0,
            timeLeftMs: m.endsAt ? Math.max(0, m.endsAt - now) : QUICK.MATCH_MS,
          });
        } else {
              this.applyQuickState(
            quickReducer(st, {
              type: 'response',
              now,
              response: { ok: true, match: m, serverTime: now },
            }),
          );
          this.quickUI.setCountdown(null);
          this.quickGoLeft = 0;
        }
      }
      return;
    }

    if (st.view === 'racing') {
      const m = st.match;
      const run = this.quickRun;
      if (!m || !run || m.startAt === null) return;
      if (this.quickGoLeft > 0) {
        this.quickGoLeft = 0;
        this.quickUI.setCountdown(null);
      }
      const matchMs = m.endsAt !== null && m.endsAt > m.startAt ? m.endsAt - m.startAt : QUICK.MATCH_MS;
      if (m.room && m.rematchCountdown) {
        if (now < m.startAt) {
          this.input.setEnabled(false);
          this.input.releaseAll();
          this.setRoomCountdown(m.startAt, now);
          this.quickUI.updateHud({
            tag: getLang() === 'zh' ? '对战' : 'Duel',
            youScore: 0,
            rivalScore: 0,
            rivalLabel: t('duel.stationOpponent', getLang()),
            timeLeftMs: matchMs,
          });
          return;
        }
        if (this.quickCountdownActive) {
          this.quickCountdownActive = false;
          this.quickCountdownLabel = '';
          this.quickUI.setCountdown(null);
          this.input.reset(run.sim.player.x);
          this.input.setEnabled(true);
        }
      }
      // Never simulate before the server-owned startAt.
      if (now < m.startAt) return;
      const elapsedMs = Math.max(0, Math.min(matchMs, now - m.startAt));
      const targetSteps = Math.min(DUEL.maxSteps, Math.floor((elapsedMs / 1000) * DUEL.stepHz + 1e-6));
      if (!run.finished && run.sim.step < targetSteps) {
        const control = this.input.getState();
        const duelInput: DuelInput = {
          axis: control.axis,
          dragTargetX: control.dragTargetX,
          snap: control.snap,
          speedScale: control.speedScale,
        };
        let steps = 0;
        while (run.sim.step < targetSteps && !run.finished && steps < 7200) {
          const powerStep = this.duelPowerMatchId
            ? this.duelPowerStepAt(((run.sim.step + 1) * 1000) / DUEL.stepHz)
            : null;
          stepQuickRun(run, duelInput, powerStep);
          duelInput.snap = false;
          steps++;
        }
        if (control.axis !== 0) this.input.setTargetX(run.sim.player.x);
      }
      // Friend-room computer: same shared seed and fixed server power-up schedule.
      const botRun = this.quickRoomBot ? this.quickBotRun : null;
      if (botRun) {
        const botTarget = run.finished ? Math.min(targetSteps, run.sim.step) : targetSteps;
        advanceDuelBotToStep(botRun, botTarget);
        const bsum = botRunSummary(botRun);
        if (bsum.out && !this.quickBotOut) {
          this.quickBotOut = true;
          this.quickUI.setBotOut(true);
          void this.queueRoomBotResult();
        }
      }
      if (!run.finished && elapsedMs >= matchMs) {
        run.sim.mode = 'max';
        run.finished = true;
        run.reason = 'max';
      }
      const score = quickRunScore(run);
      const tMs = quickRunTMs(run);
      if (score !== st.localScore || tMs !== st.localTMs) {
        this.quickState = { ...this.quickState, localScore: score, localTMs: tMs };
      }
      const botSummary = botRun ? botRunSummary(botRun) : null;
      const rivalScore = botSummary ? botSummary.score : (this.quickState.match?.opponent.score ?? m.opponent.score);
      this.quickUI.updateHud({
        tag: m.room ? (getLang() === 'zh' ? '对战' : 'Duel') : t('duel.stationQuickMatch', getLang()),
        youScore: score,
        rivalScore,
        rivalLabel: this.isBotMatch(m) ? this.roomBotLabel() : t('duel.stationOpponent', getLang()),
        timeLeftMs: Math.max(0, (m.endsAt ?? m.startAt + matchMs) - now),
      });
      if (!run.finished && now - this.quickProgressAt >= QUICK.PROGRESS_INTERVAL_MS) {
        this.quickProgressAt = now;
        const sendTMs = Math.max(tMs, this.quickLastProgressTMs);
        this.quickLastProgressTMs = sendTMs;
        void this.sendQuickProgress(score, sendTMs);
      }
      if (run.finished) {
        const finalTMs = Math.max(tMs, this.quickLastProgressTMs);
        this.quickLastProgressTMs = finalTMs;
        this.finishQuickRun(score, finalTMs);
      }
      return;
    }

    if (st.view === 'waiting_rival') {
      const m = st.match;
      this.quickUI.updateHud({
        tag: 'RUN OVER',
        youScore: st.localScore,
        rivalScore: this.quickBotRun ? botRunSummary(this.quickBotRun).score : (m?.opponent.score ?? 0),
        rivalLabel: this.isBotMatch(m) ? this.roomBotLabel() : t('duel.stationOpponent', getLang()),
        timeLeftMs: 0,
      });
      return;
    }

    if (st.view === 'bot_race') {
      const bot = st.bot;
      const run = this.quickRun;
      if (!bot || !run) return;
      const startAt = bot.startedAt;
      if (now < startAt) {
        this.quickUI.setCountdown(null);
        this.quickUI.updateHud({
          tag: t('duel.stationComputer', getLang()),
          youScore: 0,
          rivalScore: 0,
          rivalLabel: t('duel.stationComputer', getLang()),
          timeLeftMs: QUICK.MATCH_MS,
        });
        return;
      }
      if (!this.quickBotStarted) {
        this.quickBotStarted = true;
          this.quickUI.setCountdown(null);
        this.quickGoLeft = 0;
        this.input.reset(run.sim.player.x);
        this.input.setEnabled(true);
      }
      if (this.quickGoLeft > 0) {
        this.quickGoLeft = 0;
        this.quickUI.setCountdown(null);
      }
      const elapsedMs = Math.max(0, Math.min(QUICK.MATCH_MS, now - startAt));
      const targetSteps = Math.min(DUEL.maxSteps, Math.floor((elapsedMs / 1000) * DUEL.stepHz + 1e-6));
      if (!run.finished) {
        if (run.sim.step < targetSteps) {
          const control = this.input.getState();
          const duelInput: DuelInput = {
            axis: control.axis,
            dragTargetX: control.dragTargetX,
            snap: control.snap,
            speedScale: control.speedScale,
          };
          let steps = 0;
          while (run.sim.step < targetSteps && !run.finished && steps < 7200) {
            stepQuickRun(run, duelInput);
            duelInput.snap = false;
            steps++;
          }
          if (control.axis !== 0) this.input.setTargetX(run.sim.player.x);
        }
      }
      const botRun = this.quickBotRun;
      if (!botRun) return;
      const botTarget = run.finished ? Math.min(targetSteps, run.sim.step) : targetSteps;
      advanceDuelBotToStep(botRun, botTarget);
      const bsum = botRunSummary(botRun);
      const score = quickRunScore(run);
      const tMs = quickRunTMs(run);
      const botScore = bsum.score;
      const curBot = this.quickState.bot;
      if (
        curBot &&
        (score !== this.quickState.localScore ||
          tMs !== this.quickState.localTMs ||
          botScore !== curBot.botScore ||
          Boolean(curBot.out) !== bsum.out)
      ) {
        this.quickState = quickReducer(this.quickState, {
          type: 'bot_progress',
          score,
          tMs,
          botScore,
          botOut: bsum.out,
        });
      }
      this.quickUI.setBotOut(Boolean(this.quickState.bot?.out));
      this.quickUI.updateHud({
        tag: t('duel.stationComputer', getLang()),
        youScore: score,
        rivalScore: botScore,
        rivalLabel: t('duel.stationComputer', getLang()),
        timeLeftMs: Math.max(0, QUICK.MATCH_MS - elapsedMs),
      });
      if (run.finished) {
        this.input.setEnabled(false);
        this.input.releaseAll();
        const finalTMs = Math.max(tMs, this.quickLastProgressTMs);
        this.quickLastProgressTMs = finalTMs;
        this.applyQuickState(
          quickReducer(this.quickState, {
            type: 'bot_finish',
            score,
            tMs: finalTMs,
            botScore,
            botOut: bsum.out,
          }),
        );
      }
      return;
    }
  }

  private handleQuickResponse(res: QuickResponse): void {
    if (this.screen !== 'quick') return;
    const now = this.quickClient.clock.estNow();
    const next = quickReducer(this.quickState, { type: 'response', now, response: res });
    this.applyQuickState(next);
  }

  private async sendQuickProgress(score: number, tMs: number): Promise<void> {
    if (this.quickProgressInFlight || this.quickResultSending || this.quickResultSubmitted) return;
    const m = this.quickState.match;
    if (!m || m.status !== 'racing') return;
    const id = m.matchId;
    this.quickProgressInFlight = true;
    try {
      const res = await this.quickClient.progress(id, score, tMs);
      if (this.screen !== 'quick') return;
      const cur = this.quickState;
      if (!res.match || cur.view !== 'racing' || cur.match?.matchId !== id) return;
      const next = quickReducer(cur, { type: 'response', now: this.quickClient.clock.estNow(), response: res });
      this.quickState = {
        ...next,
        localScore: Math.max(cur.localScore, next.localScore),
        localTMs: Math.max(cur.localTMs, next.localTMs),
      };
    } catch (err) {
      if (
        err instanceof QuickApiError &&
        (err.code === 'late' || err.code === 'already_submitted' || err.code === 'not_racing')
      ) {
        try {
          const res = await this.quickClient.poll(id);
          if (this.screen === 'quick') this.handleQuickResponse(res);
        } catch {
          /* Poller will resync. */
        }
      }
    } finally {
      this.quickProgressInFlight = false;
    }
  }

  private finishQuickRun(score: number, tMs: number): void {
    if (this.quickResultSubmitted || this.quickResultSending) return;
    const m = this.quickState.match;
    if (!m || m.status !== 'racing') return;
    this.applyQuickState(quickReducer(this.quickState, { type: 'local_finished', score, tMs }));
    this.input.setEnabled(false);
    this.input.releaseAll();
    if (this.quickRun?.reason === 'dead') this.audio.play('death');
    if (this.quickRoomBot) {
      // Send the frozen real bot result first so both final rows finalize in one order.
      void this.queueRoomBotResult().then(() => {
        if (this.screen === 'quick' && this.quickState.match?.matchId === m.matchId) {
          void this.submitQuickResult(score, tMs);
        }
      });
      return;
    }
    void this.submitQuickResult(score, tMs);
  }

  private scheduleQuickResultRetry(score: number, tMs: number): void {
    window.clearTimeout(this.quickResultRetryTimer);
    this.quickResultRetryTimer = window.setTimeout(() => {
      this.quickResultRetryTimer = 0;
      if (this.screen !== 'quick' || this.quickState.view !== 'waiting_rival' || this.quickResultSubmitted) return;
      const m = this.quickState.match;
      if (!m || m.status !== 'racing') return;
      if (this.quickRoomBotResultPending && !this.quickRoomBotResultSubmitted) void this.sendRoomBotResult();
      void this.submitQuickResult(score, tMs);
    }, 1500);
  }

  private async submitQuickResult(score: number, tMs: number): Promise<void> {
    if (this.quickResultSubmitted || this.quickResultSending) return;
    const m = this.quickState.match;
    if (!m) return;
    const id = m.matchId;
    this.quickResultSending = true;
    try {
      const res = await this.quickClient.result(id, score, tMs);
      this.quickResultSending = false;
      this.quickResultSubmitted = true;
      if (this.screen === 'quick') this.handleQuickResponse(res);
    } catch (err) {
      this.quickResultSending = false;
      if (err instanceof QuickApiError && err.status >= 400 && err.status < 500 && err.status !== 429) {
        if (err.code === 'late' || err.code === 'already_submitted' || err.code === 'not_racing') {
          this.quickResultSubmitted = true;
          try {
            const res = await this.quickClient.poll(id);
            if (this.screen === 'quick') this.handleQuickResponse(res);
          } catch {
            this.scheduleQuickResultRetry(score, tMs);
          }
          return;
        }
        this.quickResultSubmitted = true;
        try {
          const res = await this.quickClient.poll(id);
          if (this.screen === 'quick') this.handleQuickResponse(res);
        } catch {
          /* Poller will resync. */
        }
        return;
      }
      this.scheduleQuickResultRetry(score, tMs);
    }
  }

  private quickOnReady(): void {
    if (this.screen !== 'quick' || this.quickState.view !== 'ready') return;
    const m = this.quickState.match;
    if (!m || m.status !== 'ready') return;
    if (m.you.side !== 'a') return;
    this.quickUI.showReady(m, false);
    void (async () => {
      try {
        const res = await this.quickClient.startMatch(m.matchId);
        if (this.screen === 'quick' && this.quickState.match?.matchId === m.matchId) this.handleQuickResponse(res);
      } catch {
        try {
          const res = await this.quickClient.poll(m.matchId);
          if (this.screen === 'quick') this.handleQuickResponse(res);
        } catch {
          /* Poller will resync. */
        }
      }
    })();
  }

  private quickOnCancel(): void {
    if (this.screen !== 'quick' || this.quickState.view !== 'searching') return;
    this.audio.play('click');
    this.quickUI.cancelWaitTimers();
    this.quickJoinSeq++;
    this.quickPoller.stop();
    this.quickJoining = false;
    const seq = this.quickTimedOutCancelSeq;
    void (async () => {
      try {
        const res = await this.quickClient.cancel();
        if (this.screen !== 'quick' || seq !== this.quickTimedOutCancelSeq) return;
        if (res.match && !res.cancelled) {
          this.handleQuickResponse(res);
          return;
        }
      } catch {
        /* Go back to the menu even if cancel failed. */
      }
      if (this.screen === 'quick' && this.quickState.view === 'searching') this.quickBackToMenu();
    })();
  }

  private quickRetrySearch(): void {
    if (this.screen !== 'quick' || this.quickState.view !== 'searching') return;
    this.audio.play('click');
    this.startQuickSearch(false);
  }

  private quickLeaveWait(): void {
    if (this.screen !== 'quick' || this.quickState.view !== 'waiting_rival') return;
    this.quickBackToMenu();
  }

  private quickResultMenu(): void {
    if (this.screen !== 'quick') return;
    if (this.quickState.view !== 'result' && this.quickState.view !== 'rematch_wait') return;
    this.quickBackToMenu();
  }

  private quickBackToMenu(): void {
    if (this.screen !== 'quick') return;
    const view = this.quickState.view;
    const match = this.quickState.match;
    const matchId = match?.matchId ?? null;
    this.quickPoller.stop();
    this.quickTimedOutCancelSeq++;
    window.clearTimeout(this.quickResultRetryTimer);
    this.quickResultRetryTimer = 0;
    if (view === 'searching') {
      void this.quickClient.cancel().catch(() => undefined);
    } else if (view !== 'menu' && view !== 'bot_race' && matchId) {
      if (match?.room && (match.roomCode || this.quickRoomCode)) {
        void this.roomClient.leaveRoom(match.roomCode || this.quickRoomCode).catch(() => undefined);
      } else {
        void this.quickClient.leave(matchId).catch(() => undefined);
      }
    }
    this.goToMenu();
  }

  private setRoomCountdown(startAt: number, now: number): void {
    const label = duelRematchCountdownLabel(startAt, now);
    if (!label) {
      this.quickUI.setCountdown(null);
      return;
    }
    if (label !== this.quickCountdownLabel) {
      this.quickCountdownLabel = label;
      this.quickUI.setCountdown(label);
      // Calm Play is silent; normal play gets one tick per count change.
      if (!this.calm && !this.calmPlay && !this.calmPlayOn()) this.audio.play('tick');
    }
  }

  private handleQuickPollError(err: unknown): void {
    if (this.screen !== 'quick') return;
    const code =
      err instanceof QuickApiError
        ? err.code
        : err && typeof err === 'object' && typeof (err as { code?: unknown }).code === 'string'
          ? String((err as { code: string }).code)
          : '';
    if (code !== 'ROOM_CLOSED') return;
    this.roomRematchLock.release();
    this.quickRoomRematchStarting = false;
    this.quickRoomRematchClosed = true;
    if (this.quickState.view === 'result' || this.quickState.view === 'rematch_wait') {
      this.duelResultUI.setRematchClosed();
    }
    this.quickPoller.stop();
  }

  private async pollQuickAfterRematch(matchId: string): Promise<void> {
    try {
      const res = await this.quickClient.poll(matchId);
      if (this.screen !== 'quick') return;
      this.handleQuickResponse(res);
    } catch (err) {
      this.handleQuickPollError(err);
    }
  }

  /** Friend-room owner REMATCH: one request, same room code, wait for the poll. */
  private duelResultRematch(): void {
    if (this.screen !== 'quick' || this.quickState.view !== 'result') return;
    const m = this.quickState.match;
    if (!m || m.status !== 'finished' || !m.room || m.roomBot || this.isBotMatch(m)) return;
    if (m.you.side !== 'a') return;
    if (this.quickRoomRematchClosed) {
      this.duelResultUI.setRematchClosed();
      return;
    }
    const code = m.roomCode || this.quickRoomCode;
    if (!code) {
      this.quickRoomRematchClosed = true;
      this.duelResultUI.setRematchClosed();
      return;
    }
    const token = this.roomRematchLock.acquire();
    if (token === null) return;
    this.quickRoomRematchStarting = true;
    this.duelResultUI.setRematchStarting();
    const matchId = m.matchId;
    void (async () => {
      try {
        await this.roomClient.rematch(code);
        if (!this.roomRematchLock.isCurrent(token) || this.screen !== 'quick') return;
        // Stay STARTING… until the next poll returns the new round or closes the room.
        void this.pollQuickAfterRematch(matchId);
      } catch (err) {
        if (!this.roomRematchLock.isCurrent(token)) return;
        this.roomRematchLock.release(token);
        this.quickRoomRematchStarting = false;
        if (this.screen !== 'quick') return;
        const cur = this.quickState;
        if (cur.view !== 'result' || cur.match?.matchId !== matchId) return;
        if (
          err instanceof RoomApiError &&
          (err.code === 'WINDOW_CLOSED' || err.code === 'ROOM_CLOSED' || err.code === 'NOT_OWNER' || err.code === 'NOT_READY')
        ) {
          this.quickRoomRematchClosed = true;
          this.duelResultUI.setRematchClosed();
        } else {
          this.renderQuickView();
        }
      }
    })();
  }

  private quickOnRematch(): void {
    if (this.screen !== 'quick' || this.quickState.view !== 'result') return;
    if (this.quickState.bot) {
      this.quickStartBotRun();
      return;
    }
    const m = this.quickState.match;
    if (!m || m.rematchClosed || m.status !== 'finished') return;
    const optimistic: QuickMatchJson = { ...m, you: { ...m.you, rematch: true } };
    this.applyQuickState(quickReducer(this.quickState, { type: 'rematch_wait', match: optimistic }));
    void (async () => {
      try {
        const res = await this.quickClient.rematch(m.matchId);
        if (this.screen === 'quick') this.handleQuickResponse(res);
      } catch {
        try {
          const res = await this.quickClient.poll(m.matchId);
          if (this.screen === 'quick') this.handleQuickResponse(res);
        } catch {
          /* Poller will resync. */
        }
      }
    })();
  }

  private quickStartBotRun(): void {
    if (this.screen !== 'quick') return;
    if (this.quickState.view === 'bot_race') return;
    this.applyBgThemeForRun();
    if (this.quickState.view === 'searching') {
      void this.quickClient.cancel().catch(() => undefined);
    }
    this.quickUI.setSearchBotVisible(false);
    this.quickPoller.stop();
    this.quickTimedOutCancelSeq++;
    this.quickUI.setCountdown(null);
    this.quickGoLeft = 0;
    this.quickBotStarted = false;
    this.quickProgressAt = 0;
    this.quickLastProgressTMs = 0;
    this.quickResultSubmitted = false;
    this.quickResultSending = false;
    this.clearQuickBotState();
    const seed = Math.floor(Math.random() * 65536) & 0xffff;
    const now = this.quickClient.clock.estNow();
    // Quick Match always uses the normal tier, fixed for the match.
    const schedule = duelPowerupSchedule(now, QUICK.MATCH_MS);
    this.quickBotRun = createDuelBotRun(seed, 'normal', {
      matchMs: QUICK.MATCH_MS,
      powerUps: schedule,
    });
    void this.board.startRunTicket();
    this.quickRun = createQuickRun(seed);
    this.applyQuickState(
      quickReducer(this.quickState, {
        type: 'bot_start',
        now,
        seed,
        botFinalScore: 0,
        tier: 'normal',
      }),
      true,
    );
  }

  private handleQuickBackKey(): void {
    if (this.screen !== 'quick') return;
    const view = this.quickState.view;
    if (view === 'searching') {
      if (this.quickState.timedOut) this.quickBackToMenu();
      else this.quickOnCancel();
    } else if (view === 'result' || view === 'rematch_wait') this.quickResultMenu();
    else if (view === 'waiting_rival') this.quickLeaveWait();
    else if (view === 'bot_race') this.quickBackToMenu();
  }

  // DEV_TOOLS_START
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

  /** Debug only (?debug): frame-time, draw-call and live-effect snapshot since the last reset. */
  debugPerf(): ReturnType<PerfProbe['snapshot']> {
    return this.perf.snapshot();
  }

  /** Debug only (?debug): restart the frame probe window. */
  debugPerfReset(): void {
    this.perf.reset();
  }

  /** Debug only (?debug): stop the loop and draw one deterministic still frame. */
  debugFreeze(clock = 0): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.lastNow = 0;
    this.renderer.debugResetVisual(clock);
    const mode = this.screen === 'playing' ? 'playing' : this.screen === 'paused' ? 'paused' : 'menu';
    this.safeCanvasDraw(() => this.renderer.render(0, mode, this.engine));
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

  /** Debug only (?debug): add one static obstacle for hazard marker checks. */
  debugAddObstacle(kind: ObstacleKind, x: number, y: number, w: number, h: number): void {
    if (kind !== 'block' && kind !== 'pillar' && kind !== 'slab' && kind !== 'drifter') return;
    if (![x, y, w, h].every((n) => Number.isFinite(n))) return;
    this.engine.obstacles.push({
      id: 9_000_000 + this.engine.obstacles.length,
      kind,
      x,
      y,
      w: Math.max(1, w),
      h: Math.max(1, h),
      vx: 0,
      vy: 0,
      phase: 0,
    });
  }

  /** Debug only (?debug): send a block past the orb for a near miss. */
  debugNearMiss(): void {
    this.engine.debugNearMiss();
  }

  /** Debug only (?debug): drop a power token onto the orb. */
  debugSpawnPower(kind: PowerKind): void {
    if (!['slow', 'ghost', 'magnet', 'double', 'aegis', 'bomb'].includes(kind)) return;
    const p = this.engine.player;
    this.engine.powerTokens.push({ id: 9999, kind, x: p.x, y: p.y - 30, vy: 0, radius: 24, phase: 0 });
  }

  /** Debug only (?debug): set or clear the stored username. */
  debugSetUsername(name: string | null): void {
    if (name === null) {
      this.setUsername('');
      return;
    }
    const result = validateName(name);
    if (result.ok) this.setUsername(result.cleaned);
  }

  /** Debug only (?debug): clear the local board, the rate limit and the leaderboard state. */
  debugResetBoard(): void {
    this.board.clearLocal();
    this.board.resetRateLimit();
    this.board.clearRunTicket();
    this.boardSnapshot = null;
    this.lastSubmitOutcome = null;
    this.overRankText = '';
    this.rivalLine = null;
    this.runSubmitted = false;
    this.lastRun = null;
    this.ui.setOverRank('');
    this.ui.setOverRival(null);
    this.boardUI.setRival(null);
  }

  /** Debug only (?debug): point the board API at another base URL (null turns it off). */
  debugSetApiBase(baseUrl: string | null): void {
    this.board.setApiBase(baseUrl);
  }

  /** Debug only (?debug): freeze the score and end the run now (tests the death-time commit). */
  debugKill(score: number): void {
    if (this.screen !== 'playing') return;
    this.engine.debugKill(score);
  }

  /** Debug only (?debug): write a (possibly stale) save snapshot through read-merge-write. */
  debugMergeSave(patch: Partial<SaveState>): SaveState {
    const next = this.save.mergeWrite(patch);
    this.suppressSparksGain = true;
    this.hardSuppressSparksGain = true;
    try {
      this.applySave(this.save.current);
    } finally {
      this.suppressSparksGain = false;
      this.hardSuppressSparksGain = false;
    }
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
    this.refreshQuietHubDots();
    if (this.screen === 'menu') this.maybeShowDailyReminderCard();
  }

  /** Debug only (?debug): grant SPARKS through the normal earned counter. */
  debugGrantSparks(amount: number): number {
    const balance = this.save.earnSparks(amount);
    this.applySave(this.save.current, false, false);
    if (this.screen === 'settings') this.settingsUI.setView(this.settingsView());
    return balance;
  }

  /** Debug only (?debug): open the Daily Hub from the menu. */
  debugOpenDaily(): boolean {
    if (this.screen === 'menu') this.openDailyHub();
    return this.screen === 'daily';
  }

  /** Debug only (?debug): start one Daily Challenge try from the Daily Hub/result card. */
  debugDailyStart(): boolean {
    this.startDailyChallengeRun();
    return this.dailyChallengeMode && this.screen === 'playing';
  }

  /** Debug only (?debug): end the active daily try immediately like pause QUIT. */
  debugDailyQuit(): boolean {
    if (!this.dailyChallengeMode) return false;
    this.quitDailyChallenge();
    return this.screen === 'daily';
  }

  /** Debug only (?debug): return from the result card to the Daily Hub. */
  debugDailyLeaveResult(): boolean {
    this.leaveDailyResult();
    return this.screen === 'daily';
  }

  /** Debug only (?debug): override the season clock with a timestamp or ISO date (null = real time). */
  debugSetNow(value: number | string | null): void {
    const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Date.parse(value) : Number.NaN;
    this.seasonNowOverride = Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : null;
    const res = this.save.openSeason(this.seasonNow());
    if (res.changed) this.applySave(this.save.current, false, false);
    this.syncSeasonMissionsNow();
    if (this.screen === 'season') this.refreshSeason();
  }

  // ------------------------------------------------------------------------
  // Duel debug hooks (?debug only)
  // ------------------------------------------------------------------------

  /** Debug only: encode a duel code (or null if the seed/target is out of range). */
  debugDuelEncode(seed: number, target: number): string | null {
    try {
      return encodeDuelCode(seed, target);
    } catch {
      return null;
    }
  }

  /** Debug only: encode any 5-byte payload with an explicit version (reject-case tests). */
  debugDuelRaw(v: number, seed: number, target: number): string {
    return encodeDuelRaw(v, seed, target);
  }

  /** Debug only: decode a bare code or full link. */
  debugDuelDecode(text: string): ReturnType<typeof decodeDuelCode> {
    return decodeDuelCode(text);
  }

  /** Debug only: build a link from location.origin + location.pathname. */
  debugDuelLink(seed: number, target: number): { code: string; link: string; length: number; max: number } {
    const code = encodeDuelCode(seed, target);
    const link = buildDuelLink(seed, target);
    return { code, link, length: link.length, max: 64 };
  }

  /** Debug only: force the seed used by the next fresh duel field (null = random). */
  debugDuelSetSeed(seed: number | null): void {
    this.duelNextSeed = seed === null || !Number.isFinite(seed) ? null : Math.floor(seed) & 0xffff;
  }

  /** Debug only: open a code or link the way the Have a code? form does. */
  debugDuelOpen(text: string): void {
    this.openDuelCode(text);
  }

  /** Debug only: start a duel run directly (setter with optional target for chaser). */
  debugDuelStart(role: DuelRole, seed: number, targetCs?: number | null): boolean {
    if (role === 'chaser') {
      if (targetCs === undefined || targetCs === null || !Number.isFinite(targetCs)) return false;
      if (targetCs < DUEL_TARGET_MIN || targetCs > DUEL_TARGET_MAX) return false;
      this.startDuelRun('chaser', seed, Math.round(targetCs));
      return true;
    }
    this.startDuelRun('setter', seed);
    return true;
  }

  /** Debug only: end the 3-2-1 countdown now and start the fixed-step simulation. */
  debugDuelSkipCountdown(): boolean {
    if (this.screen !== 'duel-run' || !this.duelSim || this.duelCountdownLeftMs <= 0) return false;
    this.duelCountdownLeftMs = 0;
    this.beginDuelSimulation();
    return true;
  }

  /** Debug only: step the live duel simulation without real time. */
  debugDuelStep(count: number, input?: Partial<DuelInput>): ReturnType<typeof duelSnapshot> | null {
    const sim = this.duelSim;
    if (!sim) return null;
    const n = Math.max(1, Math.min(DUEL.maxSteps, Math.round(Number.isFinite(count) ? count : 1)));
    const duelInput: DuelInput = {
      axis: typeof input?.axis === 'number' && Number.isFinite(input.axis) ? clamp(input.axis, -1, 1) : 0,
      dragTargetX:
        typeof input?.dragTargetX === 'number' && Number.isFinite(input.dragTargetX) ? input.dragTargetX : null,
      snap: Boolean(input?.snap),
      speedScale: typeof input?.speedScale === 'number' && Number.isFinite(input.speedScale) ? input.speedScale : undefined,
    };
    for (let i = 0; i < n && sim.mode === 'running'; i++) {
      stepDuel(sim, duelInput);
      duelInput.snap = false;
    }
    if (sim.mode !== 'running' && this.duelRunning && this.duelCountdownLeftMs <= 0) {
      if (this.screen === 'duel-run' || this.screen === 'duel-paused') this.finishDuelRun(false);
    }
    if (this.duelRole) {
      this.duelUI.updateRun(this.duelRole, sim.centis, this.duelTargetCs);
    }
    return duelSnapshot(sim);
  }

  /** Debug only: run a seeded duel offline with no rendering and optional fake frames. */
  debugDuelOffline(
    seed: number,
    input: Partial<DuelInput>,
    maxSteps?: number,
    frameDt?: number | null,
  ): ReturnType<typeof simulateDuelOffline> {
    return simulateDuelOffline(
      seed,
      {
        axis: typeof input.axis === 'number' ? input.axis : 0,
        dragTargetX: typeof input.dragTargetX === 'number' ? input.dragTargetX : null,
        snap: Boolean(input.snap),
        speedScale: input.speedScale,
      },
      typeof maxSteps === 'number' && Number.isFinite(maxSteps) ? Math.max(1, Math.round(maxSteps)) : DUEL.maxSteps,
      frameDt === undefined || frameDt === null || !(frameDt > 0) ? null : frameDt,
    );
  }

  /** Debug only: check the 300.00 s cap without hazards. */
  debugDuelCap(seed: number): ReturnType<typeof simulateDuelCap> {
    return simulateDuelCap(seed);
  }

  /** Debug only: end the live duel run now, optionally at an exact centisecond score. */
  debugDuelEndRun(overrideCentis?: number): ReturnType<typeof duelSnapshot> | null {
    if ((this.screen !== 'duel-run' && this.screen !== 'duel-paused') || !this.duelSim) return null;
    const sim = this.duelSim;
    if (typeof overrideCentis === 'number' && Number.isFinite(overrideCentis)) {
      const cs = Math.max(0, Math.min(DUEL_TARGET_MAX, Math.round(overrideCentis)));
      sim.centis = cs;
      const steps = Math.min(DUEL.maxSteps, Math.round((cs * DUEL.stepHz) / 100));
      sim.step = steps;
      sim.time = steps / DUEL.stepHz;
      sim.mode = cs >= DUEL_TARGET_MAX ? 'max' : 'dead';
      sim.player.alive = false;
    } else if (sim.mode === 'running') {
      sim.mode = 'dead';
      sim.player.alive = false;
    }
    this.finishDuelRun(false);
    return duelSnapshot(sim);
  }

  // ------------------------------------------------------------------------
  // Campaign debug hooks (?debug only)
  // ------------------------------------------------------------------------

  /** Debug only: start any campaign level directly, bypassing the level gate. */
  debugStartLevel(level: number): void {
    this.startCampaignLevel(Math.max(1, Math.min(MAX_LEVEL, Math.round(level))));
  }

  /** Debug only: open the practice intro for a cleared live boss level. */
  debugOpenPractice(level: number): boolean {
    const id = Math.max(1, Math.min(MAX_LEVEL, Math.round(level)));
    if (!this.practiceOpen(id)) return false;
    const def = getLevel(id);
    this.practiceMode = true;
    this.pendingLevel = id;
    this.setFieldMode(false);
    this.screen = 'intro';
    this.ui.showPracticeIntro(def, readBossBestMs(id));
    this.ui.setState('intro');
    return true;
  }

  /** Debug only: start a practice replay for a cleared live boss level. */
  debugStartPractice(level: number): boolean {
    const id = Math.max(1, Math.min(MAX_LEVEL, Math.round(level)));
    if (!this.practiceOpen(id)) return false;
    this.startPracticeLevel(id);
    return this.practiceMode && this.screen === 'playing';
  }

  /** Debug only: start half-way practice for any cleared level. */
  debugStartHalfwayPractice(level: number): boolean {
    const id = Math.max(1, Math.min(MAX_LEVEL, Math.round(level)));
    if (!this.halfwayOpen(id)) return false;
    this.startHalfwayPractice(id);
    return this.practiceHalfway && this.screen === 'playing';
  }

  /** Debug only: start a Boss Chain from the current cleared live bosses. */
  debugStartChain(): boolean {
    return this.startBossChain();
  }

  /** Debug only: open the static practice review (empty state when nothing is stored). */
  debugOpenPracticeReview(): boolean {
    this.practiceReviewReturn = 'levels';
    this.screen = 'practice-review';
    this.syncChainAudio();
    this.ui.showPracticeReview(readPracticeReview());
    this.ui.setState('practice-review');
    return true;
  }

  /** Debug only: skip the rest of the 3,000 ms between-boss countdown card. */
  debugSkipChainCountdown(): boolean {
    if (this.screen !== 'chain-countdown' || !this.chainMode) return false;
    const nextIndex = this.chainIndex + 1;
    if (!this.chainPool[nextIndex]) return false;
    this.clearChainTimer();
    return this.startChainBoss(nextIndex);
  }

  /** Debug only: finish the active practice run at an exact time in ms. */
  debugPracticeFinish(timeMs: number, finished = true): boolean {
    if (this.screen !== 'playing' || !this.activeLevel || !this.practiceMode || this.chainMode) return false;
    if (Number.isFinite(timeMs)) this.engine.time = Math.max(0, timeMs / 1000);
    this.engine.mode = 'won';
    this.finishPracticeResult(finished);
    return (this.screen as GameScreen) === 'practice-result';
  }

  /** Debug only: force the active campaign level to end now with a score and show the clear card. */
  debugWin(score?: number, timeMs?: number): void {
    if (this.screen !== 'playing' || !this.activeLevel) return;
    if (typeof score === 'number' && Number.isFinite(score)) this.engine.score = Math.max(0, score);
    if (typeof timeMs === 'number' && Number.isFinite(timeMs)) this.engine.time = Math.max(0, timeMs / 1000);
    this.engine.mode = 'won';
    const wasChain = this.chainMode;
    if (wasChain) this.finishChainBossClear();
    else if (this.practiceMode) this.finishPracticeResult(true);
    else this.finishCampaignClear();
    if (!wasChain) this.engine.levelClearFx();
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
    this.settingsUI.setView(this.settingsView());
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
      boss3: Boolean(def.boss3),
      boss4: Boolean(def.boss4),
      boss5: Boolean(def.boss5),
      bossSlot: def.bossSlot?.name ?? null,
      gauntlet: def.gauntlet
        ? {
            window: def.gauntlet.window,
            calm: def.gauntlet.calm,
            speed: def.gauntlet.speed,
            start: def.gauntlet.start(def.target),
            entries: def.gauntlet.entries.length,
            lastSpawn: def.gauntlet.lastSpawn,
            clearBy: def.gauntlet.clearBy,
            boss: def.gauntlet.boss ?? null,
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
      fans: json(m.fans),
      zones: json(m.zones),
    };
  }

  /** Read-only accessibility snapshot for browser checks. */
  debugA11y(): {
    flashes: ReturnType<GameEngine['a11yFlashSnapshot']>;
    pausedScreen: boolean;
    status: string;
    activeElement: string;
  } {
    return {
      flashes: this.engine.a11yFlashSnapshot(),
      pausedScreen: this.screen === 'paused' || this.screen === 'duel-paused',
      status: document.getElementById('sr-live')?.textContent ?? '',
      activeElement:
        document.activeElement instanceof HTMLElement
          ? `${document.activeElement.tagName.toLowerCase()}${document.activeElement.id ? `#${document.activeElement.id}` : ''}`
          : '',
    };
  }

  /** Local error log context: current screen plus private values that must be redacted. */
  errorLogContext(): { screen: string; privateTerms: string[] } {
    const terms: string[] = [];
    const push = (value: unknown): void => {
      if (typeof value === 'string' && value.trim()) terms.push(value.trim());
    };
    push(this.username);
    push(this.usernameRaw);
    push(this.duelCode);
    push(this.duelLink);
    push(this.quickRoomCode);
    const match = this.quickState.match;
    if (match) {
      push(match.matchId);
      push(match.roomCode);
      push(match.you?.name);
      push(match.opponent?.name);
    }
    try {
      for (const code of readRecentRooms()) push(code);
    } catch {
      /* Private term collection is best effort only. */
    }
    return { screen: this.screen, privateTerms: terms };
  }

  /** Read-only snapshot used by automated checks (available with ?debug in the URL). */
  debugState(): DebugState {
    const e = this.engine;
    const season = seasonInfo(this.seasonNow());
    return {
      screen: this.screen,
      onboarding: {
        phase: this.onboardingUI.currentPhase,
        beat: this.onboardingUI.currentBeat,
        active: this.onboardingActive,
      },
      calmTour: {
        open: this.calmTourUI.isOpen,
        card: this.calmTourUI.currentCard,
        done: isCalmTourDone(),
      },
      mode: e.mode,
      time: e.time,
      score: e.score,
      best: this.best,
      level: e.level,
      shieldTime: e.shieldTime,
      shieldCharges: e.shieldCharges,
      ready: this.readyTimer,
      worldW: e.world.width,
      playerX: e.player.x,
      playerY: e.player.y,
      playerR: e.player.radius,
      targetX: this.input.worldX,
      dragScale: this.input.getDragScale(),
      dragging: this.input.dragging,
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
      dodges: e.dodges,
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
      speed: e.campaign
        ? speedFor(e.time)
        : this.dailyChallengeMode
          ? dailyChallengeSpeedFor(e.time)
          : infiniteSpeedFor(e.time),
      interval: intervalFor(e.time),
      patternStep: stepForTime(e.time),
      patternStepFactor: stepFactorForTime(e.time),
      patternModifier: this.dailyChallengeMode ? 'none' : modifierForTime(e.time).id,
      patternAllowed: allowedPatternsAtTime(e.time),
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
        ? this.boardSnapshot.rows.map((r, i) => ({ rank: i + 1, username: r.username, score: r.score, level: r.level, steady: r.steady === true }))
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
            rank: this.lastSubmitOutcome.rank,
            best: this.lastSubmitOutcome.best,
          }
        : null,
      overRank: this.overRankText,
      seasonIndex: season.index,
      seasonDaysLeft: season.daysLeft,
      seasonResetNotice: false,
      seasonId: season.id,
      seasonPhase: season.phase,
      seasonTitleEn: season.titleEn,
      seasonTitleZh: season.titleZh,
      seasonPoints: this.save.current.season.points,
      save: this.save.current,
      saveStored: this.save.readStored(),
      dailyChallenge: this.dailyChallengeDebug(),
      saveHealth: {
        issue: this.save.storageIssue,
        campaignIssue: this.campaignStore.storageIssue,
        recoveredFromBackup: this.save.recovered,
        campaignRecoveredFromBackup: this.campaignStore.recovered,
        newerVersion: this.save.newerVersion,
        campaignNewerVersion: this.campaignStore.newerVersion,
      },
      runCommitted: this.runCommitted,
      runResult: this.runResult,
      revive: { phase: this.reviveFlow.currentPhase, used: this.reviveFlow.usedThisRun, where: this.reviveWhere },
      today: this.todayKey(),
      backupReminder: {
        ...readBackupReminder(),
        visible: this.screen === 'menu' && document.getElementById('backup-reminder')?.hidden === false,
      },
      dailyReminder: {
        enabled: readDailyReminder(),
        ready: isDailyChallengeReady(this.dailyLocalToday()),
        due: isDailyReminderDue(this.dailyLocalToday()),
        seen: readDailyReminderSeen(),
        nextTime: formatNextDailyChallengeTime(),
        visible: this.screen === 'menu' && document.getElementById('daily-reminder')?.hidden === false,
        noteVisible:
          this.screen === 'menu' &&
          document.getElementById('daily-reminder-ready')?.hidden === false &&
          document.getElementById('daily-reminder-actions')?.hidden === false,
      },
      quests: (() => {
        const today = this.todayKey();
        const state = peekQuestState(today);
        const view = questHubView(state, today);
        return {
          day: state.day,
          hi: state.hi,
          prog: { ...state.prog },
          claims: state.claims.slice(),
          runId: this.questRunId,
          qDays: view.streak.days,
          qBest: view.streak.best,
          streak: { ...view.streak },
          view,
        };
      })(),
      shopReturn: this.shopReturn,
      loot: {
        ...this.lootUI.debugInfo(),
        odds: { ...LOOT_ODDS },
        refunds: { ...DUPLICATE_REFUND },
        cost: LOOT_COST,
        tenCost: LOOT_TEN_COST,
        bundles: CRATE_BUNDLES.map((entry) => ({ ...entry })),
        balance: this.coins,
        owned: CRATE_SKINS.reduce((count, skin) => count + (this.owned.has(skin.id) ? 1 : 0), 0),
        total: CRATE_SKINS.length,
        crate: this.lootCrate,
        lastCrate: this.lastLootCrate,
        crates: CRATES.map((crate) => ({
          id: crate.id,
          name: crate.name,
          owned: crateSkins(crate.id).reduce((count, skin) => count + (this.owned.has(skin.id) ? 1 : 0), 0),
          total: crateSkins(crate.id).length,
          secret: getSkin(CRATE_SECRET_IDS[crate.id]).name,
        })),
        lastSpent: this.lastLoot?.ok ? this.lastLoot.spent : 0,
        lastRefund: this.lastLoot?.ok ? this.lastLoot.refund : 0,
        lastBadgeSparks: this.lastLoot?.ok ? (this.lastLoot.badgeSparks ?? 0) : 0,
        lastMilestoneSparks: this.lastLoot?.ok ? (this.lastLoot.milestoneSparks ?? 0) : 0,
        lastResults: this.lastLoot?.ok
          ? this.lastLoot.results.map((item) => ({
              skinId: item.skinId,
              crate: getSkin(item.skinId).crate ?? null,
              tier: item.tier,
              duplicate: item.duplicate,
              refund: item.refund,
            }))
          : [],
      },
      collection: {
        ...this.collectionUI.debugInfo(),
        sources: { ...COLLECTION_SOURCE_COUNTS, total: COLLECTION_SKINS.length },
      },
      campaign: this.campaignStore.current,
      levelSelect: this.ui.levelSelectDebug(),
      campaignStored: this.campaignStore.readStored(),
      campaignSummary: summarizeCampaign(this.campaignStore.current),
      nextLevel: nextLevelFor(clearedLevelSet(this.campaignStore.current), this.campaignStore.current.lateUnlocked === true),
      activeLevel: this.activeLevel ? this.activeLevel.id : 0,
      practice: {
        active: this.practiceMode,
        halfway: this.practiceHalfway,
        halfwaySeconds: this.practiceHalfway && this.activeLevel ? halfwayTimeSeconds(this.activeLevel.id) : 0,
        level: this.practiceMode && this.activeLevel ? this.activeLevel.id : this.practiceLast.level,
        capMs: this.activeLevel ? Math.round(this.activeLevel.target * 1000) : 0,
        bestMs: this.activeLevel ? readBossBestMs(this.activeLevel.id) : null,
        medals: this.practiceLast.medals.filter((medal) => medal.reached).length,
        timeout: this.practiceLast.timeout,
        lastMs: this.practiceLast.timeMs,
      },
      practiceReview: {
        available: hasPracticeReview(),
        stored: readPracticeReview(),
      },
      chain: {
        active: this.chainMode,
        countdown: this.screen === 'chain-countdown',
        pool: this.chainPool.map((boss) => ({ level: boss.level, name: boss.name })),
        index: this.chainIndex,
        defeated: this.chainDefeated,
        total: this.chainPool.length,
        currentLevel: this.chainMode && this.activeLevel ? this.activeLevel.id : 0,
        countdownMs: CHAIN_COUNTDOWN_MS,
        audioSuppressed: this.audio.isSuppressed(),
        result: this.chainResult ? { ...this.chainResult } : null,
      },
      fixedField: this.fieldFixed,
      fieldRect: this.renderer.fieldRect,
      fieldScale: this.renderer.scaleFactor,
      levelDef: this.activeLevel ? this.campaignLevelInfo(this.activeLevel) : null,
      gauntlet: this.engine.gauntletInfo,
      mechs: this.debugMechSnapshot(),
      banner: this.engine.banner,
      lastOutcome: this.lastOutcome,
      onLevelClearHook: typeof this.onLevelClear === 'function',
      reducedMotion: this.reducedMotion,
      calm: this.calm,
      systemReducedMotion: this.systemReducedMotion,
      calmPlay: this.calmPlay,
      softerFx: this.softerFx,
      stillBg: this.stillBg,
      stillBgEffective: this.reducedMotion || this.calmPlay || this.stillBg,
      steadyField: this.steadyField,
      mute: this.mute,
      runSteady: this.runSteady,
      run: { steady: this.runSteady },
      holdSlow: this.input.holdSlow,
      shakeScale: this.renderer.shakeScale,
      moveSpeed: PLAYER.padSpeed * (this.save.current.ballSpeed / 100),
      audioVolume: this.audio.getVolume(),
      runStars: this.runStars,
      lowFx: this.lowFx,
      lowFxInfo: {
        enabled: this.lowFx,
        engine: e.lowFxActive,
        renderer: this.renderer.lowFxActive,
        particleCap: e.particles.maxActive,
        particleCount: e.particles.items.length,
        particleHardCap: LOW_FX_LIMITS.particles,
        trailCap: LOW_FX_LIMITS.trail,
        ambientCap: LOW_FX_LIMITS.ambient,
        ambientCount: this.renderer.lowFxAmbientCount,
        maxDrawCalls: LOW_FX_LIMITS.drawCalls,
        frameDrawCalls: this.renderer.lowFxFrameDrawCalls,
      },
      bgTheme: this.bgThemeId,
      bgThemeApplied: this.bgThemeApplied,
      bgThemeOffset: this.renderer.currentBgThemeOffset(),
      bgThemesUnlocked: unlockedBgThemes(this.save.current, this.campaignStore.current),
      ghostPasses: e.ghostPasses,
      shieldUsedThisRun: this.shieldUsedThisRun,
      settingsReturn: this.settingsReturn,
      juice: this.engine.juiceState,
      juiceUi: this.ui.juiceState(),
      audio: this.audio.debugStats(),
      duel: {
        active: this.isDuelScreen(),
        view: this.isDuelScreen() ? String(this.duelUI.debugInfo().view) : 'none',
        role: this.duelRole,
        seed: this.duelSeed,
        targetCs: this.duelTargetCs,
        code: this.duelCode,
        link: this.duelLink,
        linkLength: this.duelLink.length,
        centis: this.duelSim ? this.duelSim.centis : 0,
        time: this.duelSim ? this.duelSim.time : 0,
        mode: this.duelSim ? this.duelSim.mode : 'none',
        step: this.duelSim ? this.duelSim.step : 0,
        countdownRemainingMs: Math.round(this.duelCountdownLeftMs),
        running: this.duelRunning,
        actionLockRemainingMs: Math.max(0, Math.round(this.duelActionLockUntil - performance.now())),
        lastCopied: this.duelLastCopied,
        shareCalls: this.duelShareCalls,
        shareSupported: this.duelUI.shareSupported(),
        outcome: this.duelLastOutcome,
        myCs: this.duelLastMyCs,
        lastTargetCs: this.duelLastTargetCs,
        maxReached: this.duelSim
          ? this.duelSim.mode === 'max' || this.duelSim.centis >= DUEL_TARGET_MAX
          : false,
        playerX: this.duelSim ? this.duelSim.player.x : 0,
        playerY: this.duelSim ? this.duelSim.player.y : 0,
        hazards: this.duelSim ? duelSnapshot(this.duelSim).hazards : [],
        field: {
          x: this.duelField.x,
          y: this.duelField.y,
          w: this.duelField.w,
          h: this.duelField.h,
          band: { ...this.duelField.band },
        },
        ui: this.duelUI.debugInfo(),
      },
      lobby: {
        active: this.screen === 'duel-lobby',
        code: this.duelLobbyCode,
        room: this.duelLobbyRoom
          ? {
              code: this.duelLobbyRoom.code,
              status: this.duelLobbyRoom.status,
              isOwner: this.duelLobbyRoom.you.isOwner,
              guestName: this.duelLobbyRoom.guestName,
              bot: this.duelLobbyRoom.bot,
              botTier: this.duelLobbyRoom.botTier,
              waitingMs: this.duelLobbyRoom.waitingMs,
              startAt: this.duelLobbyRoom.startAt,
              matchId: this.duelLobbyRoom.matchId,
            }
          : null,
        pollScheduled: this.duelLobbyPollTimer !== 0,
        polling: this.duelLobbyPolling,
        requestLocked: this.lobbyOpLock.locked,
        client: this.roomClient.debugInfo(),
        ui: this.duelLobbyUI.debugInfo(),
      },
      quick: (() => {
        const st = this.quickState;
        const m = st.match;
        const now = this.quickClient.clock.estNow();
        return {
          active: this.isQuickScreen(),
          view: st.view,
          matchId: m ? m.matchId : null,
          status: m ? m.status : null,
          seed: m ? m.seed : (st.bot ? st.bot.seed : 0),
          tMs: this.quickRun ? quickRunTMs(this.quickRun) : st.localTMs,
          score: this.quickRun ? quickRunScore(this.quickRun) : st.localScore,
          localScore: st.localScore,
          localTMs: st.localTMs,
          rivalScore: this.quickBotRun
            ? botRunSummary(this.quickBotRun).score
            : m
              ? m.opponent.score
              : st.bot
                ? st.bot.botScore
                : 0,
          searchingElapsedMs: st.view === 'searching' ? Math.max(0, now - st.searchingSince) : 0,
          timedOut: st.timedOut,
          lookingAgain: st.lookingAgain,
          outcome: st.outcome,
          rematchClosed: st.rematchClosed,
          roomCode: m?.roomCode ?? this.quickRoomCode,
          roundNo: m?.roundNo ?? null,
          roomRematchStarting: this.quickRoomRematchStarting,
          roomRematchClosed: this.quickRoomRematchClosed,
          countdown: this.quickUI.debugInfo().countdown as string | null,
          countdownActive: this.quickCountdownActive,
          inputEnabled: this.input.enabled,
          playerId: this.quickClient.playerId,
          clockOffsetMs: Math.round(this.quickClient.clock.offsetMs),
          poller: this.quickPoller.debugInfo(),
          duelPower: {
            matchId: this.duelPowerMatchId,
            state: this.duelPowerState,
            ui: this.duelPowerUI.debugInfo(),
          },
          bot: Boolean(st.bot) || this.isBotMatch(m),
          botTier: this.quickBotRun ? this.quickBotRun.tier : this.isBotMatch(m) ? (m?.botTier ?? 'normal') : null,
          botOut: Boolean(st.bot?.out) || this.quickBotOut,
          botGates: this.quickBotRun ? this.quickBotRun.gates.length : 0,
          botReactions: this.quickBotRun ? this.quickBotRun.gates.map((g) => g.reactionMs) : [],
          botMisses: this.quickBotRun ? this.quickBotRun.gates.filter((g) => g.miss).length : 0,
          botPowerUps: this.quickBotRun ? this.quickBotRun.powerUpEvents.map((e) => e.kind) : [],
          botPowerUpAttempts: this.quickBotRun
            ? this.quickBotRun.powerUpAttempts.map((a) => ({ atMs: a.atMs, kind: a.kind, used: a.used, coolingDown: a.coolingDown }))
            : [],
          runFinished: this.quickRun ? this.quickRun.finished : false,
          runMode: this.quickRun ? this.quickRun.sim.mode : 'none',
          field: {
            x: this.quickField.x,
            y: this.quickField.y,
            w: this.quickField.w,
            h: this.quickField.h,
            band: { ...this.quickField.band },
          },
          ui: this.quickUI.debugInfo(),
          result: this.duelResultUI.debugInfo(),
        };
      })(),
    };
  }
  // DEV_TOOLS_END
}


