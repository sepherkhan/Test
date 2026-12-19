/**
 * Settings screen: one page with ten groups in fixed order (Display, Language, Sound, Calm play,
 * Names and leaderboard, Backup, Legal, About, Danger zone, and the last local Error log section).
 * Every control saves at once.
 * Backup export/import and the hidden DEV panel (7 taps on the version line while
 * DEV_TOOLS_ENABLED is true) live behind their own rows.
 */

import {
  confirmBackupRestore,
  encodeSaveCode,
  importSaveCode,
  previewBackupCode,
  type BackupPreviewCounts,
  type BackupRestorePlan,
} from '../backupCode';
import { applyCheatCode, CHEAT_CODES } from '../cheats';
import { PRIVACY_POLICY_URL, SUPPORT_URL, TERMS_URL } from '../config/appLinks';
import { DEV_TOOLS_ENABLED } from '../config/flags';
import type { SettingsLang } from '../game/save';
import { normalizeDragScale, type DragScale } from '../game/dragTuning';
import { formatString, t as translate } from '../game/strings';
import { normalizeTextSize, type TextSize } from '../game/displayOptions';
import { formatNextDailyChallengeTime } from '../game/dailyReminder';
import { isBgThemeId, normalizeBgTheme, type BgThemeId } from '../game/backgroundThemes';
import {
  clearErrorLog,
  ERROR_LOG_EVENT,
  formatErrorLog,
  formatErrorLogTime,
  readErrorLog,
  type ErrorLogEntry,
} from '../game/errorLog';
import { readBlockedNames, unblockName } from '../moderation';
import { HelpUI } from './help';
import {
  clearRunHistory,
  formatRunDate,
  formatRunMode,
  formatRunScore,
  readRunHistory,
  type RunHistoryEntry,
} from '../game/runHistory';
import { announce, focusElement } from './a11y';
import { isEndSummaryEnabled, setEndSummaryEnabled } from './endSummary';

export interface SettingsStatsView {
  runs: number;
  bestScore: number;
  bestLevel: number;
  sparksEarned: number;
  dayCount: number;
  sinceUpdate: boolean;
}

export interface SettingsView {
  /** True after one audio resume timeout (kept for debug / state). */
  audioDead?: boolean;
  volSfx: number;
  volMusic: number;
  muted: boolean;
  lang: SettingsLang;
  calmPlay: boolean;
  calmSofter: boolean;
  calmNoBg: boolean;
  calmSteady: boolean;
  /** PASS H one-thumb layout switch. */
  oneThumb?: boolean;
  /** PASS K drag sensitivity (0.8 Slow, 1.0 Normal, 1.25 Fast). */
  dragScale?: DragScale;
  /** True while the OS/browser Reduce Motion setting is on. */
  systemReducedMotion: boolean;
  /** Quiet Daily Hub switch (nd.set.quietHub, default false). */
  quietHub?: boolean;
  /** PASS L item 2: daily reminder switch (nd.set.remind, default false). */
  reminder?: boolean;
  name: string;
  stats?: SettingsStatsView;
  /** Pass F item 9: display text size and higher contrast. Missing values mean medium / off. */
  textSize?: TextSize;
  contrast?: boolean;
  /** PASS K item 6: low-end visual effects switch. Missing means off. */
  lowFx?: boolean;
  /** PASS H item 9: selected playfield background and live unlocked theme ids. */
  bgTheme?: BgThemeId;
  bgUnlocked?: BgThemeId[];
}

export interface SettingsHandlers {
  onBack: () => void;
  onVolSfx: (value: number) => void;
  onVolMusic: (value: number) => void;
  onMute: (on: boolean) => void;
  onLang: (lang: SettingsLang) => void;
  onCalmPlay: (on: boolean) => void;
  onCalmSofter: (on: boolean) => void;
  onCalmNoBg: (on: boolean) => void;
  onCalmSteady: (on: boolean) => void;
  /** Pass F item 9: display text size (Small / Medium / Large) and higher contrast. */
  onTextSize?: (size: TextSize) => void;
  onContrast?: (on: boolean) => void;
  /** PASS K item 6: low-end visual effects switch (writes only nd.set.lowFx). */
  onLowFx?: (on: boolean) => void;
  /** Quiet Daily Hub switch; writes only nd.set.quietHub. */
  onQuietHub?: (on: boolean) => void;
  /** PASS L item 2: daily reminder switch; writes only nd.set.remind. */
  onReminder?: (on: boolean) => void;
  onOneThumb?: (on: boolean) => void;
  /** PASS K drag sensitivity; saves nd.set.dragScale and applies to the next drag move. */
  onDragScale?: (scale: DragScale) => void;
  /** PASS H item 9: select an unlocked background; returns false when locked or unwritable. */
  onBgTheme?: (id: BgThemeId) => boolean | void;
  /** Returns a short error key ('empty' | 'long' | 'chars' | 'blocked'), or '' on success. */
  onName: (raw: string) => string;
  /** Reset progress. Settings never call this with true from the page. */
  onReset: (full: boolean) => void;
  /** A DEV cheat or a backup import changed saved data in storage; refresh live state. */
  onDataChanged: () => void;
  /** Pass F: export or import code succeeded; hide the Home backup reminder forever. */
  onBackupDone?: () => void;
  /** PASS J item 8: the preview committed a full backup replace; reload live state without writes. */
  onBackupRestored?: () => void;
}

interface CheatListEntry {
  code: string;
  description: string;
}

/** Taps on the version row needed to reveal the DEV panel. */
const DEV_TAPS = 7;

type DevMessageState = '' | 'ok' | 'error' | 'warn';

function patternText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value instanceof RegExp) return value.source.replace(/^\^/, '').replace(/\$$/, '');
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

/** Read CHEAT_CODES without assuming one exact shape. */
function collectCheatCodes(raw: unknown): CheatListEntry[] {
  const source: unknown[] = [];
  if (Array.isArray(raw)) {
    source.push(...raw);
  } else if (raw && typeof raw === 'object') {
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof value === 'string') source.push({ code: key, description: value });
      else if (value && typeof value === 'object') {
        const rec = value as Record<string, unknown>;
        source.push({ ...rec, id: rec.id ?? key });
      }
    }
  }

  const out: CheatListEntry[] = [];
  const seen = new Set<string>();
  for (const item of source) {
    if (typeof item === 'string') {
      const code = item.trim();
      const key = code.toLowerCase();
      if (code && !seen.has(key)) {
        seen.add(key);
        out.push({ code, description: '' });
      }
      continue;
    }
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const codeRaw =
      rec.code ?? rec.example ?? rec.pattern ?? rec.match ?? rec.trigger ?? rec.input ?? rec.value ?? rec.label ?? rec.name ?? rec.id;
    const descRaw = rec.description ?? rec.desc ?? rec.text ?? rec.hint ?? rec.effect ?? rec.blurb ?? rec.note ?? rec.label ?? rec.name ?? '';
    const code = patternText(codeRaw).trim();
    const description = typeof descRaw === 'string' ? descRaw.trim() : patternText(descRaw).trim();
    const key = code.toLowerCase();
    if (!code || seen.has(key)) continue;
    seen.add(key);
    out.push({ code, description });
  }
  return out;
}

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`NEON DODGE: missing element #${id}`);
  return el as T;
}

export class SettingsUI {
  private readonly abort = new AbortController();
  private readonly handlers: SettingsHandlers;

  private readonly screen: HTMLElement;
  private readonly body: HTMLElement;
  private readonly btnClose: HTMLButtonElement;

  private readonly inputVolSfx: HTMLInputElement;
  private readonly outputVolSfx: HTMLOutputElement;
  private readonly inputVolMusic: HTMLInputElement;
  private readonly outputVolMusic: HTMLOutputElement;
  private readonly btnMute: HTMLButtonElement;
  private readonly inputEndSummary: HTMLInputElement;

  private readonly inputCalmPlay: HTMLInputElement;
  private readonly inputCalmSofter: HTMLInputElement;
  private readonly inputCalmNoBg: HTMLInputElement;
  private readonly inputCalmSteady: HTMLInputElement;
  private readonly inputQuietHub: HTMLInputElement | null;
  private readonly inputReminder: HTMLInputElement | null;
  private readonly reminderNext: HTMLElement | null;
  private reminder = false;
  private readonly inputOneThumb: HTMLInputElement;
  private readonly rmNote: HTMLElement;

  private readonly textSizeBtns: HTMLButtonElement[];
  private readonly dragScaleBtns: HTMLButtonElement[];
  private readonly inputContrast: HTMLInputElement;
  private readonly bgBtn: HTMLButtonElement;
  private readonly bgValue: HTMLElement;
  private readonly bgSheet: HTMLElement;
  private readonly bgClose: HTMLButtonElement;
  private readonly bgOptions: HTMLButtonElement[];
  private readonly bgToast: HTMLElement;
  private readonly contrastState: HTMLElement;
  private readonly inputLowFx: HTMLInputElement;
  private readonly lowFxState: HTMLElement;
  private textSize: TextSize = 'm';
  private dragScale: DragScale = 1;
  private contrast = false;
  private lowFx = false;

  private readonly langBtn: HTMLButtonElement;
  private readonly langValue: HTMLElement;
  private readonly langPanel: HTMLElement;
  private readonly langEn: HTMLButtonElement;
  private readonly langZh: HTMLButtonElement;
  private readonly langCancel: HTMLButtonElement;

  private readonly nameBtn: HTMLButtonElement;
  private readonly nameValue: HTMLElement;
  private readonly namePanel: HTMLElement;
  private readonly nameForm: HTMLFormElement;
  private readonly nameInput: HTMLInputElement;
  private readonly nameError: HTMLElement;
  private readonly nameCancel: HTMLButtonElement;

  private readonly blockedBtn: HTMLButtonElement;
  private readonly blockedValue: HTMLElement;
  private readonly blockedPanel: HTMLElement;
  private readonly blockedList: HTMLElement;
  private readonly blockedEmpty: HTMLElement;
  private readonly blockedClose: HTMLButtonElement;

  private readonly exportBtn: HTMLButtonElement;
  private readonly exportPanel: HTMLElement;
  private readonly exportCode: HTMLTextAreaElement;
  private readonly exportCopy: HTMLButtonElement;
  private readonly exportClose: HTMLButtonElement;
  private readonly exportStatus: HTMLElement;

  private readonly importBtn: HTMLButtonElement;
  private readonly importPanel: HTMLElement;
  private readonly importInput: HTMLTextAreaElement;
  private readonly importSubmit: HTMLButtonElement;
  private readonly importClose: HTMLButtonElement;
  private readonly importStatus: HTMLElement;
  private readonly backupLoaded: HTMLElement;

  private readonly previewEl: HTMLElement;
  private readonly previewBackdrop: HTMLElement;
  private readonly previewSheet: HTMLElement;
  private readonly previewTitle: HTMLElement;
  private readonly previewNoProgress: HTMLElement;
  private readonly previewError: HTMLElement;
  private readonly previewReplace: HTMLButtonElement;
  private readonly previewCancel: HTMLButtonElement;
  private readonly previewLabels: Record<'version' | 'sparks' | 'crates' | 'skins' | 'badges', HTMLElement>;
  private readonly previewValues: Record<'version' | 'sparks' | 'crates' | 'skins' | 'badges', HTMLElement>;
  private pendingBackup: BackupRestorePlan | null = null;
  private previewCounts: BackupPreviewCounts | null = null;
  private backupLoadedShown = false;

  private readonly versionRow: HTMLElement;

  private readonly btnReset: HTMLButtonElement;
  private readonly helpUI: HelpUI;
  private readonly resetRow: HTMLElement;
  private readonly resetStep1: HTMLElement;
  private readonly resetStep2: HTMLElement;
  private readonly btnResetCancel1: HTMLButtonElement;
  private readonly btnResetContinue: HTMLButtonElement;
  private readonly btnResetCancel2: HTMLButtonElement;
  private readonly btnResetConfirm: HTMLButtonElement;
  private readonly resetStatus: HTMLElement;

  // Local Error log (this device only; last section below Help).
  private readonly errorLogList: HTMLUListElement;
  private readonly errorLogEmpty: HTMLElement;
  private readonly errorLogActions: HTMLElement;
  private readonly errorLogConfirm: HTMLElement;
  private readonly errorLogCopy: HTMLButtonElement;
  private readonly errorLogClear: HTMLButtonElement;
  private readonly errorLogClearConfirm: HTMLButtonElement;
  private readonly errorLogClearCancel: HTMLButtonElement;
  private errorLogEntries: ErrorLogEntry[] = [];

  // Stats page (local numbers only).
  private readonly statsPage: HTMLElement;
  private readonly statsBtn: HTMLButtonElement;
  private readonly statsClose: HTMLButtonElement;
  private readonly statsBestScore: HTMLElement;
  private readonly statsBestLevel: HTMLElement;
  private readonly statsTotalRuns: HTMLElement;
  private readonly statsSparksEarned: HTMLElement;
  private readonly statsPlayDays: HTMLElement;
  private readonly statsSinceUpdate: HTMLElement;
  private readonly statsRunsList: HTMLElement;
  private readonly statsRunsEmpty: HTMLElement;
  private readonly statsRunsCleared: HTMLElement;
  private readonly statsRunsClearRow: HTMLElement;
  private readonly statsRunsClear: HTMLButtonElement;
  private readonly statsRunsConfirm: HTMLElement;
  private readonly statsRunsConfirmClear: HTMLButtonElement;
  private readonly statsRunsConfirmCancel: HTMLButtonElement;
  private runsEntries: RunHistoryEntry[] = [];
  private runsConfirmOpen = false;
  private runsClearedShown = false;
  private statsOpenState = false;
  private statsValues: SettingsStatsView = {
    runs: 0,
    bestScore: 0,
    bestLevel: 0,
    sparksEarned: 0,
    dayCount: 0,
    sinceUpdate: false,
  };

  // Hidden DEV panel.
  private readonly devPanel: HTMLElement;
  private readonly btnDevClose: HTMLButtonElement;
  private readonly devCheatInput: HTMLInputElement;
  private readonly btnDevApply: HTMLButtonElement;
  private readonly devCheatMsg: HTMLElement;
  private readonly devCodeList: HTMLElement;
  private readonly btnDevExport: HTMLButtonElement;
  private readonly devExportWrap: HTMLElement;
  private readonly devExportCode: HTMLTextAreaElement;
  private readonly btnDevCopy: HTMLButtonElement;
  private readonly devCopyMsg: HTMLElement;
  private readonly devImportInput: HTMLTextAreaElement;
  private readonly btnDevImport: HTMLButtonElement;
  private readonly devImportMsg: HTMLElement;

  private readonly panels: HTMLElement[];
  private readonly triggers: HTMLButtonElement[];

  private lang: SettingsLang = 'en';
  private audioDead = false;
  private sfxValue = 70;
  private musicValue = 70;
  private mutedValue = false;
  private currentName = '';
  private nameErrorKey = '';
  private exportStatusKey = '';
  private exportStatusState: DevMessageState = '';
  private importStatusKey = '';
  private importStatusState: DevMessageState = '';
  private resetStatusKey = '';
  private bgTheme: BgThemeId = 'default';
  private bgUnlocked: BgThemeId[] = ['default'];
  private versionTaps = 0;
  private layoutRaf = 0;
  private rowObserver: ResizeObserver | null = null;

  constructor(handlers: SettingsHandlers) {
    this.handlers = handlers;
    this.screen = byId('screen-settings');
    this.body = byId('set-body');
    this.btnClose = byId<HTMLButtonElement>('btn-settings-close');
    this.helpUI = new HelpUI();

    this.statsPage = byId('stats-page');
    this.statsBtn = byId<HTMLButtonElement>('set-stats-btn');
    this.statsClose = byId<HTMLButtonElement>('btn-stats-close');
    this.statsBestScore = byId('stats-best-score');
    this.statsBestLevel = byId('stats-best-level');
    this.statsTotalRuns = byId('stats-total-runs');
    this.statsSparksEarned = byId('stats-sparks-earned');
    this.statsPlayDays = byId('stats-play-days');
    this.statsSinceUpdate = byId('stats-since-update');
    this.statsRunsList = byId('stats-runs-list');
    this.statsRunsEmpty = byId('stats-runs-empty');
    this.statsRunsCleared = byId('stats-runs-cleared');
    this.statsRunsClearRow = byId('stats-runs-clear-row');
    this.statsRunsClear = byId<HTMLButtonElement>('btn-runs-clear');
    this.statsRunsConfirm = byId('runs-clear-confirm');
    this.statsRunsConfirmClear = byId<HTMLButtonElement>('btn-runs-clear-confirm');
    this.statsRunsConfirmCancel = byId<HTMLButtonElement>('btn-runs-clear-cancel');

    this.inputVolSfx = byId<HTMLInputElement>('set-vol-sfx');
    this.outputVolSfx = byId<HTMLOutputElement>('set-vol-sfx-value');
    this.inputVolMusic = byId<HTMLInputElement>('set-vol-music');
    this.outputVolMusic = byId<HTMLOutputElement>('set-vol-music-value');
    this.btnMute = byId<HTMLButtonElement>('set-mute');
    this.inputEndSummary = byId<HTMLInputElement>('set-end-summary');

    this.inputCalmPlay = byId<HTMLInputElement>('set-calm-play');
    this.inputCalmSofter = byId<HTMLInputElement>('set-calm-softer');
    this.inputCalmNoBg = byId<HTMLInputElement>('set-calm-nobg');
    this.inputCalmSteady = byId<HTMLInputElement>('set-calm-steady');
    this.inputQuietHub = document.getElementById('set-quiet-hub') as HTMLInputElement | null;
    this.inputReminder = document.getElementById('set-remind') as HTMLInputElement | null;
    this.reminderNext = document.getElementById('set-remind-next');
    this.inputOneThumb = byId<HTMLInputElement>('set-one-thumb');
    this.rmNote = byId('settings-rm-note');

    this.textSizeBtns = [
      byId<HTMLButtonElement>('set-text-s'),
      byId<HTMLButtonElement>('set-text-m'),
      byId<HTMLButtonElement>('set-text-l'),
    ];
    this.dragScaleBtns = [
      byId<HTMLButtonElement>('set-drag-slow'),
      byId<HTMLButtonElement>('set-drag-normal'),
      byId<HTMLButtonElement>('set-drag-fast'),
    ];
    this.inputContrast = byId<HTMLInputElement>('set-contrast');
    this.contrastState = byId('settings-contrast-state');
    this.inputLowFx = byId<HTMLInputElement>('set-low-fx');
    this.lowFxState = byId('settings-low-fx-state');

    this.bgBtn = byId<HTMLButtonElement>('set-bg-btn');
    this.bgValue = byId('set-bg-value');
    this.bgSheet = byId('bg-sheet');
    this.bgClose = byId<HTMLButtonElement>('btn-bg-close');
    this.bgOptions = Array.from(this.screen.querySelectorAll<HTMLButtonElement>('.bg-option'));
    this.bgToast = byId('bg-toast');

    this.langBtn = byId<HTMLButtonElement>('set-lang-btn');
    this.langValue = byId('set-lang-value');
    this.langPanel = byId('set-lang-panel');
    this.langEn = byId<HTMLButtonElement>('set-lang-en');
    this.langZh = byId<HTMLButtonElement>('set-lang-zh');
    this.langCancel = byId<HTMLButtonElement>('set-lang-cancel');

    this.nameBtn = byId<HTMLButtonElement>('set-name-btn');
    this.nameValue = byId('set-name-value');
    this.namePanel = byId('set-name-panel');
    this.nameForm = byId<HTMLFormElement>('set-name-form');
    this.nameInput = byId<HTMLInputElement>('set-name-input');
    this.nameError = byId('set-name-error');
    this.nameCancel = byId<HTMLButtonElement>('set-name-cancel');

    this.blockedBtn = byId<HTMLButtonElement>('set-blocked-btn');
    this.blockedValue = byId('set-blocked-value');
    this.blockedPanel = byId('set-blocked-panel');
    this.blockedList = byId('set-blocked-list');
    this.blockedEmpty = byId('set-blocked-empty');
    this.blockedClose = byId<HTMLButtonElement>('set-blocked-close');

    this.exportBtn = byId<HTMLButtonElement>('set-export-btn');
    this.exportPanel = byId('set-export-panel');
    this.exportCode = byId<HTMLTextAreaElement>('set-export-code');
    this.exportCopy = byId<HTMLButtonElement>('btn-set-export-copy');
    this.exportClose = byId<HTMLButtonElement>('btn-set-export-close');
    this.exportStatus = byId('set-export-status');

    this.importBtn = byId<HTMLButtonElement>('set-import-btn');
    this.importPanel = byId('set-import-panel');
    this.importInput = byId<HTMLTextAreaElement>('set-import-code');
    this.importSubmit = byId<HTMLButtonElement>('btn-set-import');
    this.importClose = byId<HTMLButtonElement>('btn-set-import-close');
    this.importStatus = byId('set-import-status');
    this.backupLoaded = byId('set-backup-loaded');

    this.previewEl = byId('backup-preview');
    this.previewBackdrop = byId('backup-preview-backdrop');
    this.previewSheet = byId('backup-preview-sheet');
    this.previewTitle = byId('backup-preview-title');
    this.previewNoProgress = byId('backup-preview-no-progress');
    this.previewError = byId('backup-preview-error');
    this.previewReplace = byId<HTMLButtonElement>('btn-backup-preview-replace');
    this.previewCancel = byId<HTMLButtonElement>('btn-backup-preview-cancel');
    this.previewLabels = {
      version: byId('backup-preview-version-label'),
      sparks: byId('backup-preview-sparks-label'),
      crates: byId('backup-preview-crates-label'),
      skins: byId('backup-preview-skins-label'),
      badges: byId('backup-preview-badges-label'),
    };
    this.previewValues = {
      version: byId('backup-preview-version-value'),
      sparks: byId('backup-preview-sparks-value'),
      crates: byId('backup-preview-crates-value'),
      skins: byId('backup-preview-skins-value'),
      badges: byId('backup-preview-badges-value'),
    };

    this.versionRow = byId('set-version-row');

    this.btnReset = byId<HTMLButtonElement>('btn-reset-progress');
    this.resetRow = byId('set-reset-row');
    this.resetStep1 = byId('reset-step-1');
    this.resetStep2 = byId('reset-step-2');
    this.btnResetCancel1 = byId<HTMLButtonElement>('btn-reset-cancel-1');
    this.btnResetContinue = byId<HTMLButtonElement>('btn-reset-continue');
    this.btnResetCancel2 = byId<HTMLButtonElement>('btn-reset-cancel-2');
    this.btnResetConfirm = byId<HTMLButtonElement>('btn-reset-confirm');
    this.resetStatus = byId('settings-status');

    this.errorLogList = byId<HTMLUListElement>('error-log-list');
    this.errorLogEmpty = byId('error-log-empty');
    this.errorLogActions = byId('error-log-actions');
    this.errorLogConfirm = byId('error-log-confirm');
    this.errorLogCopy = byId<HTMLButtonElement>('btn-error-log-copy');
    this.errorLogClear = byId<HTMLButtonElement>('btn-error-log-clear');
    this.errorLogClearConfirm = byId<HTMLButtonElement>('btn-error-log-clear-confirm');
    this.errorLogClearCancel = byId<HTMLButtonElement>('btn-error-log-clear-cancel');

    this.devPanel = byId('dev-panel');
    this.btnDevClose = byId<HTMLButtonElement>('btn-dev-close');
    this.devCheatInput = byId<HTMLInputElement>('dev-cheat-input');
    this.btnDevApply = byId<HTMLButtonElement>('btn-dev-apply');
    this.devCheatMsg = byId('dev-cheat-msg');
    this.devCodeList = byId('dev-code-list');
    this.btnDevExport = byId<HTMLButtonElement>('btn-dev-export');
    this.devExportWrap = byId('dev-export-wrap');
    this.devExportCode = byId<HTMLTextAreaElement>('dev-export-code');
    this.btnDevCopy = byId<HTMLButtonElement>('btn-dev-copy');
    this.devCopyMsg = byId('dev-copy-msg');
    this.devImportInput = byId<HTMLTextAreaElement>('dev-import-input');
    this.btnDevImport = byId<HTMLButtonElement>('btn-dev-import');
    this.devImportMsg = byId('dev-import-msg');

    this.panels = [this.langPanel, this.namePanel, this.blockedPanel, this.exportPanel, this.importPanel];
    this.triggers = [this.langBtn, this.nameBtn, this.blockedBtn, this.exportBtn, this.importBtn];

    const linkPrivacy = byId<HTMLAnchorElement>('link-privacy');
    const linkTerms = byId<HTMLAnchorElement>('link-terms');
    const linkSupport = byId<HTMLAnchorElement>('link-support');
    linkPrivacy.href = PRIVACY_POLICY_URL;
    linkTerms.href = TERMS_URL;
    linkSupport.href = SUPPORT_URL;

    this.devPanel.hidden = true;
    this.renderCodeList();
    this.bind();
    this.applyLanguage();
    if (typeof ResizeObserver !== 'undefined') {
      this.rowObserver = new ResizeObserver(() => this.scheduleLayout());
      this.body.querySelectorAll<HTMLElement>('.set-row__text').forEach((el) => this.rowObserver?.observe(el));
    }
  }

  private t(key: string): string {
    return translate(key, this.lang);
  }

  private bind(): void {
    const { signal } = this.abort;

    this.btnClose.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        this.btnClose.blur();
        this.handlers.onBack();
      },
      { signal },
    );

    this.statsBtn.addEventListener('click', (e) => {
      e.preventDefault();
      this.statsBtn.blur();
      this.openStats();
    }, { signal });
    this.statsClose.addEventListener('click', (e) => {
      e.preventDefault();
      this.statsClose.blur();
      this.closeStatsIfOpen();
    }, { signal });
    // Recent runs: inline two-tap clear. First tap asks; only the confirm tap clears.
    this.statsRunsClear.addEventListener('click', (e) => {
      e.preventDefault();
      if (this.runsEntries.length === 0) return;
      this.runsConfirmOpen = true;
      this.runsClearedShown = false;
      this.renderRunHistory();
      try {
        this.statsRunsConfirmClear.focus();
      } catch {
        /* Focus is best effort only. */
      }
    }, { signal });
    this.statsRunsConfirmClear.addEventListener('click', (e) => {
      e.preventDefault();
      const ok = clearRunHistory();
      this.runsConfirmOpen = false;
      if (ok) {
        this.runsEntries = [];
        this.runsClearedShown = true;
      }
      this.renderRunHistory();
      if (ok) {
        announce(this.t('vo.recentCleared'));
        focusElement(this.statsRunsEmpty);
      }
    }, { signal });
    this.statsRunsConfirmCancel.addEventListener('click', (e) => {
      e.preventDefault();
      this.runsConfirmOpen = false;
      this.renderRunHistory();
      try {
        this.statsRunsClear.focus();
      } catch {
        /* Focus is best effort only. */
      }
    }, { signal });

    // Sound group: both sliders and the Mute button save at once.
    const commitSfx = (): void => {
      const value = this.clampPercent(Number(this.inputVolSfx.value));
      this.outputVolSfx.textContent = String(value);
      const changed = value !== this.sfxValue;
      this.sfxValue = value;
      this.applySliderLabels();
      if (changed) this.handlers.onVolSfx(value);
    };
    this.inputVolSfx.addEventListener('input', commitSfx, { signal });
    this.inputVolSfx.addEventListener('change', commitSfx, { signal });
    const commitMusic = (): void => {
      const value = this.clampPercent(Number(this.inputVolMusic.value));
      this.outputVolMusic.textContent = String(value);
      const changed = value !== this.musicValue;
      this.musicValue = value;
      this.applySliderLabels();
      if (changed) this.handlers.onVolMusic(value);
    };
    this.inputVolMusic.addEventListener('input', commitMusic, { signal });
    this.inputVolMusic.addEventListener('change', commitMusic, { signal });
    this.btnMute.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        this.mutedValue = !this.mutedValue;
        this.handlers.onMute(this.mutedValue);
        this.applySoundState();
      },
      { signal },
    );
    this.inputEndSummary.addEventListener(
      'change',
      () => {
        setEndSummaryEnabled(this.inputEndSummary.checked);
        this.renderToggleLabels();
        announce(this.inputEndSummary.getAttribute('aria-label') ?? '');
      },
      { signal },
    );

    // Display group: text size segments and higher contrast save at once.
    for (const btn of this.textSizeBtns) {
      btn.addEventListener(
        'click',
        (e) => {
          e.preventDefault();
          const size = normalizeTextSize(btn.dataset.size);
          this.setTextSizeState(size);
          this.handlers.onTextSize?.(size);
          this.scheduleLayout();
          announce(btn.getAttribute('aria-label') ?? '');
        },
        { signal },
      );
    }
    this.inputContrast.addEventListener(
      'change',
      () => {
        this.contrast = this.inputContrast.checked;
        this.renderContrastState();
        this.renderToggleLabels();
        this.handlers.onContrast?.(this.contrast);
        announce(this.inputContrast.getAttribute('aria-label') ?? '');
      },
      { signal },
    );
    this.inputLowFx.addEventListener(
      'change',
      () => {
        this.lowFx = this.inputLowFx.checked;
        this.renderLowFxState();
        this.handlers.onLowFx?.(this.lowFx);
      },
      { signal },
    );

    // Controls group: drag sensitivity segments save at once.
    for (const btn of this.dragScaleBtns) {
      btn.addEventListener(
        'click',
        (e) => {
          e.preventDefault();
          const scale = normalizeDragScale(btn.dataset.dragScale);
          this.setDragScaleState(scale);
          this.handlers.onDragScale?.(scale);
          this.scheduleLayout();
        },
        { signal },
      );
    }

    // Appearance group: background picker sheet.
    this.bgBtn.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        this.bgBtn.blur();
        this.openBgPicker();
      },
      { signal },
    );
    this.bgClose.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        this.bgClose.blur();
        this.closeBgPicker();
      },
      { signal },
    );
    this.bgSheet.addEventListener(
      'click',
      (e) => {
        if (e.target === this.bgSheet) this.closeBgPicker();
      },
      { signal },
    );
    this.bgSheet.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          this.closeBgPicker();
        }
      },
      { signal },
    );
    for (const option of this.bgOptions) {
      option.addEventListener(
        'click',
        (e) => {
          e.preventDefault();
          this.chooseBgTheme(option.dataset.bgTheme);
        },
        { signal },
      );
    }

    // Calm play group.
    this.inputCalmPlay.addEventListener(
      'change',
      () => {
        this.handlers.onCalmPlay(this.inputCalmPlay.checked);
        this.renderToggleLabels();
        announce(this.inputCalmPlay.getAttribute('aria-label') ?? '');
      },
      { signal },
    );
    this.inputCalmSofter.addEventListener(
      'change',
      () => {
        this.handlers.onCalmSofter(this.inputCalmSofter.checked);
        this.renderToggleLabels();
        announce(this.inputCalmSofter.getAttribute('aria-label') ?? '');
      },
      { signal },
    );
    this.inputCalmNoBg.addEventListener(
      'change',
      () => {
        this.handlers.onCalmNoBg(this.inputCalmNoBg.checked);
        this.renderToggleLabels();
        announce(this.inputCalmNoBg.getAttribute('aria-label') ?? '');
      },
      { signal },
    );
    this.inputCalmSteady.addEventListener(
      'change',
      () => {
        this.handlers.onCalmSteady(this.inputCalmSteady.checked);
        this.renderToggleLabels();
        announce(this.inputCalmSteady.getAttribute('aria-label') ?? '');
      },
      { signal },
    );
    this.inputQuietHub?.addEventListener(
      'change',
      () => {
        if (this.inputQuietHub) this.handlers.onQuietHub?.(this.inputQuietHub.checked);
        this.renderToggleLabels();
        if (this.inputQuietHub) announce(this.inputQuietHub.getAttribute('aria-label') ?? '');
      },
      { signal },
    );
    this.inputReminder?.addEventListener(
      'change',
      () => {
        if (this.inputReminder) this.handlers.onReminder?.(this.inputReminder.checked);
        this.renderToggleLabels();
        if (this.inputReminder) announce(this.inputReminder.getAttribute('aria-label') ?? '');
      },
      { signal },
    );
    this.inputOneThumb.addEventListener(
      'change',
      () => {
        this.handlers.onOneThumb?.(this.inputOneThumb.checked);
        this.renderToggleLabels();
        announce(this.inputOneThumb.getAttribute('aria-label') ?? '');
      },
      { signal },
    );

    // Language picker.
    this.langBtn.addEventListener('click', (e) => {
      e.preventDefault();
      this.togglePanel(this.langPanel, this.langBtn);
    }, { signal });
    this.langEn.addEventListener('click', (e) => {
      e.preventDefault();
      this.chooseLang('en');
    }, { signal });
    this.langZh.addEventListener('click', (e) => {
      e.preventDefault();
      this.chooseLang('zh');
    }, { signal });
    this.langCancel.addEventListener('click', (e) => {
      e.preventDefault();
      this.closePanel(this.langPanel, this.langBtn);
    }, { signal });

    // Name editor.
    this.nameBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const opening = this.namePanel.hidden;
      this.togglePanel(this.namePanel, this.nameBtn);
      if (opening) {
        this.nameInput.value = this.currentName;
        this.setNameError('');
        this.scheduleLayout();
        try {
          this.nameInput.focus();
          this.nameInput.select();
        } catch {
          /* Focus is best effort only. */
        }
      }
    }, { signal });
    this.nameInput.addEventListener('input', () => this.setNameError(''), { signal });
    this.nameForm.addEventListener('submit', (e) => {
      e.preventDefault();
      this.saveName();
    }, { signal });
    this.nameCancel.addEventListener('click', (e) => {
      e.preventDefault();
      this.closePanel(this.namePanel, this.nameBtn);
      this.setNameError('');
      this.nameBtn.focus();
    }, { signal });

    // Blocked names list.
    this.blockedBtn.addEventListener('click', (e) => {
      e.preventDefault();
      this.togglePanel(this.blockedPanel, this.blockedBtn);
      this.renderBlocked();
      this.scheduleLayout();
    }, { signal });
    this.blockedClose.addEventListener('click', (e) => {
      e.preventDefault();
      this.closePanel(this.blockedPanel, this.blockedBtn);
    }, { signal });

    // Backup export.
    this.exportBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const opening = this.exportPanel.hidden;
      this.togglePanel(this.exportPanel, this.exportBtn);
      if (opening) this.doExportCode();
      this.scheduleLayout();
    }, { signal });
    this.exportCopy.addEventListener('click', (e) => {
      e.preventDefault();
      void this.copyExportCode();
    }, { signal });
    this.exportClose.addEventListener('click', (e) => {
      e.preventDefault();
      this.closePanel(this.exportPanel, this.exportBtn);
    }, { signal });

    // Backup import.
    this.importBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const opening = this.importPanel.hidden;
      this.togglePanel(this.importPanel, this.importBtn);
      if (opening) {
        this.setImportStatus('');
        this.importInput.value = '';
        try {
          this.importInput.focus();
        } catch {
          /* Ignore focus failures. */
        }
      }
      this.scheduleLayout();
    }, { signal });
    this.importInput.addEventListener('input', () => this.setImportStatus(''), { signal });
    this.importSubmit.addEventListener('click', (e) => {
      e.preventDefault();
      this.doImportPreview();
    }, { signal });
    this.importClose.addEventListener('click', (e) => {
      e.preventDefault();
      this.closePanel(this.importPanel, this.importBtn);
    }, { signal });

    // PASS J item 8: backup restore preview. Cancel or tap outside writes nothing.
    this.previewCancel.addEventListener('click', (e) => {
      e.preventDefault();
      this.closePreview(true);
    }, { signal });
    this.previewReplace.addEventListener('click', (e) => {
      e.preventDefault();
      this.doReplaceBackup();
    }, { signal });
    this.previewEl.addEventListener('click', (e) => {
      const target = e.target as Node | null;
      if (target === this.previewEl || target === this.previewBackdrop) this.closePreview(true);
    }, { signal });
    this.previewEl.addEventListener('keydown', (e) => {
      if (e.defaultPrevented) return;
      if (e.key === 'Escape' || e.key === 'Esc') {
        e.preventDefault();
        this.closePreview(true);
        return;
      }
      if (e.key !== 'Tab') return;
      const focusables = [this.previewReplace, this.previewCancel];
      const index = focusables.indexOf(document.activeElement as HTMLButtonElement);
      e.preventDefault();
      if (e.shiftKey) {
        const next = index <= 0 ? focusables.length - 1 : index - 1;
        focusables[next].focus();
      } else {
        const next = index === -1 || index === focusables.length - 1 ? 0 : index + 1;
        focusables[next].focus();
      }
    }, { signal });

    // Version row: static in release. While DEV_TOOLS_ENABLED, 7 taps open the DEV panel.
    if (DEV_TOOLS_ENABLED) {
      this.versionRow.addEventListener('click', () => this.tapVersion(), { signal });
      this.devPanel.hidden = true;
      this.btnDevClose.addEventListener('click', (e) => {
        e.preventDefault();
        this.closeDev();
      }, { signal });
      this.devCheatInput.addEventListener('input', () => this.setDevMessage(this.devCheatMsg, '', ''), { signal });
      this.devCheatInput.addEventListener(
        'keydown',
        (e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          this.applyCheat();
        },
        { signal },
      );
      this.btnDevApply.addEventListener('click', (e) => {
        e.preventDefault();
        this.applyCheat();
      }, { signal });
      this.btnDevExport.addEventListener('click', (e) => {
        e.preventDefault();
        this.exportDevCode();
      }, { signal });
      this.btnDevCopy.addEventListener('click', (e) => {
        e.preventDefault();
        void this.copyDevCode();
      }, { signal });
      this.devImportInput.addEventListener('input', () => this.setDevMessage(this.devImportMsg, '', ''), { signal });
      this.btnDevImport.addEventListener('click', (e) => {
        e.preventDefault();
        this.importDevCode();
      }, { signal });
    }

    // Danger zone: two-step reset. Step 1 only explains. Step 2 is the only confirm.
    this.btnReset.addEventListener('click', (e) => {
      e.preventDefault();
      this.btnReset.blur();
      this.openResetConfirm();
    }, { signal });
    this.btnResetCancel1.addEventListener('click', (e) => {
      e.preventDefault();
      this.closeResetConfirm();
      this.btnReset.focus();
    }, { signal });
    this.btnResetContinue.addEventListener('click', (e) => {
      e.preventDefault();
      this.openResetStep2();
    }, { signal });
    this.btnResetCancel2.addEventListener('click', (e) => {
      e.preventDefault();
      this.closeResetConfirm();
      this.btnReset.focus();
    }, { signal });
    this.btnResetConfirm.addEventListener('click', (e) => {
      e.preventDefault();
      this.btnResetConfirm.blur();
      this.handlers.onReset(false);
    }, { signal });

    // Error log: local only. Clear asks first; Copy writes plain text only (no network).
    this.errorLogCopy.addEventListener('click', (e) => {
      e.preventDefault();
      this.errorLogCopy.blur();
      void this.copyErrorLog();
    }, { signal });
    this.errorLogClear.addEventListener('click', (e) => {
      e.preventDefault();
      this.errorLogClear.blur();
      this.openErrorLogConfirm();
    }, { signal });
    this.errorLogClearCancel.addEventListener('click', (e) => {
      e.preventDefault();
      this.errorLogClearCancel.blur();
      this.closeErrorLogConfirm();
      this.errorLogClear.focus();
    }, { signal });
    this.errorLogClearConfirm.addEventListener('click', (e) => {
      e.preventDefault();
      this.errorLogClearConfirm.blur();
      clearErrorLog();
      this.closeErrorLogConfirm();
      this.renderErrorLog();
      this.errorLogClear.focus();
    }, { signal });
    window.addEventListener(ERROR_LOG_EVENT, () => this.renderErrorLog(), { signal });

    window.addEventListener('resize', () => this.scheduleLayout(), { signal });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', () => this.scheduleLayout(), { signal });
    }
  }

  destroy(): void {
    this.helpUI.destroy();
    this.abort.abort();
    this.rowObserver?.disconnect();
    this.rowObserver = null;
    if (this.layoutRaf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this.layoutRaf);
    this.layoutRaf = 0;
  }

  // ------------------------------------------------------------------------
  // Rendering and localization
  // ------------------------------------------------------------------------

  private applyLanguage(): void {
    this.screen.dataset.lang = this.lang;
    this.screen.lang = this.lang === 'zh' ? 'zh-CN' : 'en';
    this.screen.setAttribute('aria-label', this.t('set.title'));
    this.screen.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
      const key = el.dataset.i18n;
      if (key) el.textContent = this.t(key);
    });
    this.screen.querySelectorAll<HTMLElement>('[data-i18n-aria]').forEach((el) => {
      const key = el.dataset.i18nAria;
      if (key) el.setAttribute('aria-label', this.t(key));
    });
    this.screen.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-i18n-ph]').forEach((el) => {
      const key = el.dataset.i18nPh;
      if (key) el.placeholder = this.t(key);
    });
    this.langValue.textContent = this.lang === 'en' ? this.t('set.lang.en') : this.t('set.lang.zh');
    this.langEn.classList.toggle('is-selected', this.lang === 'en');
    this.langZh.classList.toggle('is-selected', this.lang === 'zh');
    this.langEn.setAttribute('aria-pressed', String(this.lang === 'en'));
    this.langZh.setAttribute('aria-pressed', String(this.lang === 'zh'));
    this.renderContrastState();
    this.renderLowFxState();
    this.applySoundState();
    this.renderToggleLabels();
    this.renderReminderState();
    this.applySliderLabels();
    this.renderName();
    this.renderBlocked();
    this.renderNameError();
    this.renderExportStatus();
    this.renderImportStatus();
    this.renderPreviewChrome();
    this.renderBackupLoaded();
    this.renderStats();
    this.renderBg();
    this.renderErrorLog();
    this.resetStatus.textContent = this.resetStatusKey ? this.t(this.resetStatusKey) : '';
  }

  private clampPercent(value: number): number {
    if (!Number.isFinite(value)) return 70;
    return Math.max(0, Math.min(100, Math.round(value)));
  }

  private setTextSizeState(size: TextSize): void {
    this.textSize = normalizeTextSize(size);
    const names: Record<string, string> = { s: 'set.textSize.small', m: 'set.textSize.medium', l: 'set.textSize.large' };
    for (const btn of this.textSizeBtns) {
      const on = btn.dataset.size === this.textSize;
      btn.classList.toggle('is-selected', on);
      btn.setAttribute('aria-pressed', String(on));
      const sizeName = this.t(names[btn.dataset.size || 'm'] || 'set.textSize.medium');
      btn.setAttribute('aria-label', this.t('vo.textSize').replace('{size}', sizeName));
    }
  }

  /** PASS I: toggles read "Name, on/off" (exact Calm Play copy from the brief). */
  private renderToggleLabels(): void {
    const inputs = this.screen.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    for (const input of inputs) {
      if (input.getAttribute('aria-hidden') === 'true' || input.tabIndex < 0) continue;
      if (input.id === 'set-calm-play') {
        input.setAttribute('aria-label', this.t(input.checked ? 'vo.calmOn' : 'vo.calmOff'));
        continue;
      }
      // Existing Quiet Daily Hub test keeps its exact base name; state stays in aria-checked.
      if (input.id === 'set-quiet-hub') {
        input.setAttribute('aria-label', this.t('set.quietHub'));
        continue;
      }
      const key = input.dataset.i18nAria;
      const base = key ? this.t(key) : (input.getAttribute('aria-label') ?? '').replace(/(, (on|off)|，(开|关))$/, '');
      const state = this.lang === 'zh' ? (input.checked ? '开' : '关') : input.checked ? 'on' : 'off';
      const sep = this.lang === 'zh' ? '，' : ', ';
      input.setAttribute('aria-label', `${base}${sep}${state}`);
    }
  }

  /** PASS I: sliders read the exact "SFX {n}%" / "Music {n}%" name and value. */
  private applySliderLabels(): void {
    const sfx = Math.max(0, Math.min(100, Math.round(this.sfxValue)));
    const music = Math.max(0, Math.min(100, Math.round(this.musicValue)));
    this.inputVolSfx.setAttribute('aria-label', this.t('vo.sfx').replace('{n}', String(sfx)));
    this.inputVolSfx.setAttribute('aria-valuetext', `${sfx}%`);
    this.inputVolMusic.setAttribute('aria-label', this.t('vo.music').replace('{n}', String(music)));
    this.inputVolMusic.setAttribute('aria-valuetext', `${music}%`);
  }

  private setDragScaleState(scale: DragScale): void {
    this.dragScale = normalizeDragScale(scale);
    for (const btn of this.dragScaleBtns) {
      const on = normalizeDragScale(btn.dataset.dragScale) === this.dragScale;
      btn.classList.toggle('is-selected', on);
      btn.setAttribute('aria-pressed', String(on));
    }
  }

  private renderContrastState(): void {
    this.contrastState.textContent = this.contrast ? this.t('common.on') : this.t('common.off');
  }

  private renderLowFxState(): void {
    this.lowFxState.textContent = this.lowFx ? this.t('common.on') : this.t('common.off');
  }

  /** PASS L item 2: show the real next reset time only while the switch is on. */
  private renderReminderState(): void {
    if (!this.reminderNext) return;
    this.reminderNext.textContent = formatString(this.t('set.remind.next'), {
      time: formatNextDailyChallengeTime(),
    });
    this.reminderNext.hidden = !this.reminder;
  }

  private bgThemeName(id: BgThemeId): string {
    return this.t(`bgTheme.${normalizeBgTheme(id)}`);
  }

  private renderBg(): void {
    const current = normalizeBgTheme(this.bgTheme);
    this.bgValue.textContent = this.bgThemeName(current);
    const unlocked = new Set<BgThemeId>(this.bgUnlocked.filter(isBgThemeId));
    unlocked.add('default');
    for (const option of this.bgOptions) {
      const id = normalizeBgTheme(option.dataset.bgTheme);
      const open = unlocked.has(id);
      const selected = id === current;
      option.classList.toggle('is-selected', selected);
      option.classList.toggle('is-locked', !open);
      option.setAttribute('aria-pressed', String(selected));
      option.setAttribute('aria-disabled', String(!open));
      option.dataset.locked = String(!open);
      option.dataset.unlocked = String(open);
      const hint = option.querySelector<HTMLElement>('.bg-option__hint');
      if (hint) hint.hidden = open;
      const lock = option.querySelector<HTMLElement>('.bg-option__lock');
      if (lock) lock.hidden = open;
      const check = option.querySelector<HTMLElement>('.bg-option__check');
      if (check) check.hidden = !selected;
    }
  }

  openBgPicker(): void {
    if (!this.bgSheet.hidden) return;
    this.closeHelp();
    this.closeStats();
    for (let i = 0; i < this.panels.length; i++) this.closePanel(this.panels[i], this.triggers[i]);
    this.closeResetConfirm();
    this.bgToast.hidden = true;
    this.bgToast.textContent = '';
    this.bgSheet.hidden = false;
    this.bgBtn.setAttribute('aria-expanded', 'true');
    this.renderBg();
  }

  closeBgPicker(): void {
    if (this.bgSheet.hidden) return;
    this.bgSheet.hidden = true;
    this.bgBtn.setAttribute('aria-expanded', 'false');
  }

  get bgPickerOpen(): boolean {
    return !this.bgSheet.hidden;
  }

  private showBgToast(id: BgThemeId): void {
    const text = this.t('bgTheme.toast').replace('{name}', this.bgThemeName(id));
    this.bgToast.textContent = text;
    this.bgToast.hidden = false;
  }

  private chooseBgTheme(raw: unknown): void {
    if (!isBgThemeId(raw)) return;
    const id = raw;
    const unlocked = new Set<BgThemeId>(this.bgUnlocked.filter(isBgThemeId));
    unlocked.add('default');
    if (!unlocked.has(id)) return;
    const result = this.handlers.onBgTheme?.(id);
    if (result === false) return;
    this.bgTheme = id;
    this.renderBg();
    this.closeBgPicker();
    this.showBgToast(id);
  }

  private renderErrorLog(): void {
    const entries = readErrorLog();
    this.errorLogEntries = entries;
    this.errorLogList.replaceChildren();
    for (const entry of entries) {
      const row = document.createElement('li');
      row.className = 'errorlog-row';
      row.setAttribute('role', 'listitem');
      const meta = document.createElement('div');
      meta.className = 'errorlog-row__meta';
      const time = document.createElement('span');
      time.className = 'errorlog-row__time';
      time.textContent = formatErrorLogTime(entry.t);
      const screen = document.createElement('span');
      screen.className = 'errorlog-row__screen';
      screen.textContent = entry.screen;
      meta.append(time, screen);
      const msg = document.createElement('span');
      msg.className = 'errorlog-row__msg';
      msg.textContent = entry.msg;
      row.append(meta, msg);
      this.errorLogList.appendChild(row);
    }
    this.errorLogList.hidden = entries.length === 0;
    this.errorLogEmpty.hidden = entries.length > 0;
  }

  private openErrorLogConfirm(): void {
    if (!this.errorLogConfirm.hidden) return;
    this.errorLogConfirm.hidden = false;
    this.errorLogActions.hidden = true;
    this.scheduleLayout();
  }

  private closeErrorLogConfirm(): void {
    if (this.errorLogConfirm.hidden) return;
    this.errorLogConfirm.hidden = true;
    this.errorLogActions.hidden = false;
    this.scheduleLayout();
  }

  /** Plain-text copy for a bug report. Clipboard only: no network calls. */
  private async copyErrorLog(): Promise<boolean> {
    const text = formatErrorLog(this.errorLogEntries.length ? this.errorLogEntries : readErrorLog());
    let copied = false;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      try {
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.setAttribute('aria-hidden', 'true');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.focus();
        area.select();
        area.setSelectionRange(0, text.length);
        copied = typeof document.execCommand === 'function' && document.execCommand('copy');
        area.remove();
      } catch {
        copied = false;
      }
    }
    return copied;
  }

  private applySoundState(): void {
    // Mute never changes the slider values; it only marks the output as muted.
    this.btnMute.setAttribute('aria-pressed', String(this.mutedValue));
    this.btnMute.classList.toggle('is-active', this.mutedValue);
    this.screen.dataset.muted = String(this.mutedValue);
    this.screen.dataset.audioDead = String(this.audioDead);
  }

  private renderName(): void {
    this.nameValue.textContent = this.currentName || this.t('name.unset');
  }

  private renderBlocked(): void {
    const names = readBlockedNames();
    this.blockedValue.textContent = String(names.length);
    this.blockedList.replaceChildren();
    this.blockedEmpty.hidden = names.length > 0;
    for (const name of names) {
      const li = document.createElement('li');
      li.className = 'set-blocked__item';
      const label = document.createElement('span');
      label.className = 'set-blocked__name';
      label.textContent = name;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn--ghost btn--sm set-blocked__btn';
      btn.textContent = this.t('set.blocked.unblock');
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        unblockName(name);
        this.renderBlocked();
        this.scheduleLayout();
      });
      li.append(label, btn);
      this.blockedList.appendChild(li);
    }
  }

  private renderNameError(): void {
    this.nameError.textContent = this.nameErrorKey ? this.t(this.nameErrorKey) : '';
    this.nameError.hidden = !this.nameErrorKey;
  }

  private setNameError(key: string): void {
    this.nameErrorKey = key;
    this.renderNameError();
  }

  private renderExportStatus(): void {
    this.exportStatus.textContent = this.exportStatusKey ? this.t(this.exportStatusKey) : '';
    if (this.exportStatusState) this.exportStatus.dataset.state = this.exportStatusState;
    else delete this.exportStatus.dataset.state;
    this.exportStatus.setAttribute('role', this.exportStatusState === 'error' ? 'alert' : 'status');
  }

  private setExportStatus(key: string, state: DevMessageState = ''): void {
    this.exportStatusKey = key;
    this.exportStatusState = state;
    this.renderExportStatus();
  }

  private renderImportStatus(): void {
    this.importStatus.textContent = this.importStatusKey ? this.t(this.importStatusKey) : '';
    if (this.importStatusState) this.importStatus.dataset.state = this.importStatusState;
    else delete this.importStatus.dataset.state;
    this.importStatus.setAttribute('role', 'status');
    this.importStatus.setAttribute('aria-live', 'polite');
  }

  private setImportStatus(key: string, state: DevMessageState = ''): void {
    this.importStatusKey = key;
    this.importStatusState = state;
    this.renderImportStatus();
  }

  /** Fresh open: collapse every subpanel, clear transient messages and show current values. */
  open(view: SettingsView): void {
    this.closeBgPicker();
    this.bgToast.hidden = true;
    this.bgToast.textContent = '';
    this.helpUI.close();
    this.closeStats();
    this.closePreview(false);
    this.backupLoadedShown = false;
    this.backupLoaded.textContent = '';
    this.backupLoaded.hidden = true;
    this.body.scrollTop = 0;
    for (let i = 0; i < this.panels.length; i++) this.closePanel(this.panels[i], this.triggers[i]);
    this.closeResetConfirm();
    this.closeErrorLogConfirm();
    this.resetStatusKey = '';
    this.resetStatus.textContent = '';
    this.setNameError('');
    this.setExportStatus('');
    this.setImportStatus('');
    this.exportCode.value = '';
    this.importInput.value = '';
    this.resetDev();
    this.setView(view);
    this.renderBlocked();
    this.renderToggleLabels();
    this.applySliderLabels();
    this.scheduleLayout();
    focusElement(document.getElementById('set-title'));
  }

  /** Pass F: open the backup export panel from the Home reminder card and create the code. */
  openBackupExport(): void {
    for (let i = 0; i < this.panels.length; i++) {
      if (this.panels[i] !== this.exportPanel) this.closePanel(this.panels[i], this.triggers[i]);
    }
    this.exportPanel.hidden = false;
    this.exportBtn.setAttribute('aria-expanded', 'true');
    this.doExportCode();
    try {
      this.exportPanel.scrollIntoView({ block: 'nearest' });
    } catch {
      /* Scroll is best effort only. */
    }
    this.scheduleLayout();
  }

  /** Update every control from the saved state (no change events fire). */
  setView(view: SettingsView): void {
    this.lang = view.lang;
    this.audioDead = Boolean(view.audioDead);
    this.currentName = view.name;
    this.reminder = view.reminder === true;
    if (this.inputReminder) this.inputReminder.checked = this.reminder;
    this.applyLanguage();
    const sfx = this.clampPercent(view.volSfx);
    const music = this.clampPercent(view.volMusic);
    this.sfxValue = sfx;
    this.musicValue = music;
    this.mutedValue = Boolean(view.muted);
    this.inputVolSfx.value = String(sfx);
    this.outputVolSfx.textContent = String(sfx);
    this.inputVolSfx.setAttribute('aria-valuetext', `${sfx}%`);
    this.inputVolMusic.value = String(music);
    this.outputVolMusic.textContent = String(music);
    this.inputVolMusic.setAttribute('aria-valuetext', `${music}%`);
    this.inputEndSummary.checked = isEndSummaryEnabled();
    this.inputCalmPlay.checked = view.calmPlay;
    this.inputCalmSofter.checked = view.calmSofter;
    this.inputCalmNoBg.checked = view.calmNoBg;
    this.inputCalmSteady.checked = view.calmSteady;
    if (this.inputQuietHub) this.inputQuietHub.checked = Boolean(view.quietHub);
    if (this.inputReminder) this.inputReminder.checked = this.reminder;
    this.inputOneThumb.checked = view.oneThumb === true;
    this.rmNote.hidden = !view.systemReducedMotion;
    const stats = view.stats;
    this.statsValues = stats
      ? {
          runs: stats.runs,
          bestScore: stats.bestScore,
          bestLevel: stats.bestLevel,
          sparksEarned: stats.sparksEarned,
          dayCount: stats.dayCount,
          sinceUpdate: stats.sinceUpdate === true,
        }
      : { runs: 0, bestScore: 0, bestLevel: 0, sparksEarned: 0, dayCount: 0, sinceUpdate: false };
    this.renderStats();
    this.setTextSizeState(normalizeTextSize(view.textSize));
    this.setDragScaleState(normalizeDragScale(view.dragScale));
    this.contrast = Boolean(view.contrast);
    this.inputContrast.checked = this.contrast;
    this.renderContrastState();
    this.lowFx = Boolean(view.lowFx);
    this.inputLowFx.checked = this.lowFx;
    this.renderLowFxState();
    this.bgTheme = normalizeBgTheme(view.bgTheme);
    this.bgUnlocked = Array.isArray(view.bgUnlocked) ? view.bgUnlocked.filter(isBgThemeId) : ['default'];
    this.renderBg();
    this.applySoundState();
    this.renderName();
    this.scheduleLayout();
  }

  private chooseLang(lang: SettingsLang): void {
    this.closePanel(this.langPanel, this.langBtn);
    if (lang !== this.lang) this.handlers.onLang(lang);
    else this.setView({ ...this.currentView(), lang });
  }

  private currentView(): SettingsView {
    return {
      audioDead: this.audioDead,
      volSfx: this.sfxValue,
      volMusic: this.musicValue,
      muted: this.mutedValue,
      lang: this.lang,
      calmPlay: this.inputCalmPlay.checked,
      calmSofter: this.inputCalmSofter.checked,
      calmNoBg: this.inputCalmNoBg.checked,
      calmSteady: this.inputCalmSteady.checked,
      quietHub: Boolean(this.inputQuietHub?.checked),
      reminder: Boolean(this.inputReminder?.checked),
      oneThumb: this.inputOneThumb.checked,
      systemReducedMotion: !this.rmNote.hidden,
      name: this.currentName,
      stats: { ...this.statsValues },
      textSize: this.textSize,
      dragScale: this.dragScale,
      contrast: this.contrast,
      lowFx: this.lowFx,
      bgTheme: this.bgTheme,
      bgUnlocked: [...this.bgUnlocked],
    };
  }

  private togglePanel(panel: HTMLElement, trigger: HTMLButtonElement): void {
    const opening = panel.hidden;
    if (opening) {
      for (let i = 0; i < this.panels.length; i++) {
        if (this.panels[i] !== panel) this.closePanel(this.panels[i], this.triggers[i]);
      }
    }
    panel.hidden = !opening;
    trigger.setAttribute('aria-expanded', String(opening));
  }

  private closePanel(panel: HTMLElement, trigger: HTMLButtonElement): void {
    panel.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
  }

  // ------------------------------------------------------------------------
  // Names, backup rows and legal links
  // ------------------------------------------------------------------------

  private saveName(): void {
    const key = this.handlers.onName(this.nameInput.value);
    if (key) {
      this.setNameError(`set.name.error.${key}`);
      return;
    }
    const clean = this.nameInput.value.trim();
    this.currentName = clean;
    this.renderName();
    this.setNameError('');
    this.closePanel(this.namePanel, this.nameBtn);
    this.scheduleLayout();
  }

  private doExportCode(): void {
    let code = '';
    try {
      code = encodeSaveCode();
    } catch {
      code = '';
    }
    if (!code) {
      this.exportCode.value = '';
      this.exportCopy.disabled = true;
      this.setExportStatus('set.backup.createFailed', 'error');
      return;
    }
    this.exportCode.value = code;
    this.exportCopy.disabled = false;
    this.setExportStatus('set.backup.ready', 'ok');
    this.handlers.onBackupDone?.();
    this.scheduleLayout();
  }

  private async copyExportCode(): Promise<void> {
    const code = this.exportCode.value;
    if (!code) {
      this.setExportStatus('set.backup.createFailed', 'error');
      return;
    }
    const copied = await this.copyCode(code, this.exportCode);
    this.setExportStatus(copied ? 'set.backup.copied' : 'set.backup.copyFailed', copied ? 'ok' : 'warn');
  }

  private async copyCode(code: string, textarea: HTMLTextAreaElement): Promise<boolean> {
    let copied = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(code);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      try {
        textarea.focus();
        textarea.select();
        textarea.setSelectionRange(0, code.length);
        copied = typeof document.execCommand === 'function' && document.execCommand('copy');
      } catch {
        copied = false;
      }
    }
    if (!copied) {
      try {
        textarea.focus();
        textarea.select();
        textarea.setSelectionRange(0, code.length);
      } catch {
        /* Selection is best effort only. */
      }
    }
    return copied;
  }

  /** Parse the whole backup in memory first. Error: calm line, no write, focus back to the field. */
  private doImportPreview(): void {
    const raw = this.importInput.value;
    let result: ReturnType<typeof previewBackupCode>;
    try {
      result = previewBackupCode(raw);
    } catch {
      result = {
        ok: false,
        reason: 'invalid',
        message: 'This backup code is not valid. Your save was not changed.',
      };
    }
    if (!result.ok) {
      this.pendingBackup = null;
      const key =
        result.reason === 'empty'
          ? 'set.backup.importEmpty'
          : result.reason === 'newer'
            ? 'set.backup.newer'
            : 'set.backup.invalid';
      this.setImportStatus(key, 'error');
      try {
        this.importInput.focus({ preventScroll: true });
      } catch {
        /* Focus is best effort. */
      }
      return;
    }
    this.setImportStatus('');
    this.openPreview(result.plan);
  }

  private openPreview(plan: BackupRestorePlan): void {
    this.pendingBackup = plan;
    this.previewCounts = plan.preview;
    this.previewError.textContent = '';
    this.previewError.hidden = true;
    this.renderPreviewChrome();
    this.renderPreviewCounts(plan.preview);
    this.previewSheet.scrollTop = 0;
    this.previewEl.hidden = false;
    try {
      this.previewTitle.focus({ preventScroll: true });
    } catch {
      /* Focus is best effort. */
    }
  }

  private closePreview(returnFocus: boolean): void {
    this.previewEl.hidden = true;
    this.pendingBackup = null;
    this.previewCounts = null;
    this.previewError.textContent = '';
    this.previewError.hidden = true;
    if (returnFocus) {
      try {
        this.importSubmit.focus({ preventScroll: true });
      } catch {
        /* Focus is best effort. */
      }
    }
  }

  private renderPreviewChrome(): void {
    const templates = {
      version: 'set.backup.preview.version',
      sparks: 'set.backup.preview.sparks',
      crates: 'set.backup.preview.crates',
      skins: 'set.backup.preview.skins',
      badges: 'set.backup.preview.badges',
    } as const;
    for (const key of Object.keys(templates) as Array<keyof typeof templates>) {
      const template = this.t(templates[key]);
      const label = template.split('{n}')[0]?.trim() ?? template.trim();
      this.previewLabels[key].textContent = label;
    }
    if (this.previewCounts) this.renderPreviewCounts(this.previewCounts);
  }

  private renderPreviewCounts(counts: BackupPreviewCounts): void {
    const fmt = (value: number): string => {
      const safe = Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
      return safe.toLocaleString('en-US');
    };
    this.previewValues.version.textContent = fmt(counts.version);
    this.previewValues.sparks.textContent = fmt(counts.sparks);
    this.previewValues.crates.textContent = fmt(counts.cratesOpened);
    this.previewValues.skins.textContent = fmt(counts.skinsOwned);
    this.previewValues.badges.textContent = fmt(counts.badges);
    this.previewNoProgress.hidden = !counts.noProgress;
  }

  private renderBackupLoaded(): void {
    if (!this.backupLoadedShown) {
      this.backupLoaded.textContent = '';
      this.backupLoaded.hidden = true;
      return;
    }
    this.backupLoaded.textContent = this.t('set.backup.loaded');
    this.backupLoaded.hidden = false;
  }

  private showBackupLoaded(): void {
    this.backupLoadedShown = true;
    this.backupLoaded.textContent = this.t('set.backup.loaded');
    this.backupLoaded.hidden = false;
  }

  private doReplaceBackup(): void {
    const plan = this.pendingBackup;
    if (!plan) return;
    let result: ReturnType<typeof confirmBackupRestore>;
    try {
      result = confirmBackupRestore(plan);
    } catch {
      result = { ok: false, message: 'Could not restore the save on this device.' };
    }
    if (!result.ok) {
      this.previewError.textContent = this.t('set.backup.importFailed');
      this.previewError.hidden = false;
      return;
    }
    this.closePreview(false);
    this.importInput.value = '';
    this.setImportStatus('');
    this.handlers.onBackupRestored?.();
    this.showBackupLoaded();
    try {
      this.importSubmit.focus({ preventScroll: true });
    } catch {
      /* Focus is best effort. */
    }
  }

  // ------------------------------------------------------------------------
  // Danger zone: two-step reset
  // ------------------------------------------------------------------------

  private openResetConfirm(): void {
    this.resetStatusKey = '';
    this.resetStatus.textContent = '';
    this.resetStep2.hidden = true;
    this.resetStep1.hidden = false;
    this.resetRow.hidden = true;
    this.btnReset.setAttribute('aria-expanded', 'true');
    this.resetStep1.scrollIntoView({ block: 'nearest' });
    this.scheduleLayout();
  }

  private openResetStep2(): void {
    this.resetStep1.hidden = true;
    this.resetStep2.hidden = false;
    this.btnResetContinue.blur();
    this.btnResetConfirm.focus();
    this.resetStep2.scrollIntoView({ block: 'nearest' });
    this.scheduleLayout();
  }

  /** Close the Help sheet (if open) without closing Settings. */
  closeHelpIfOpen(): boolean {
    if (!this.bgSheet.hidden) {
      this.closeBgPicker();
      return true;
    }
    return this.helpUI.closeIfOpen();
  }

  closeHelp(): void {
    this.closeBgPicker();
    this.helpUI.close();
  }

  get helpOpen(): boolean {
    return this.helpUI.isOpen;
  }

  get statsOpen(): boolean {
    return this.statsOpenState;
  }

  private openStats(): void {
    if (this.statsOpenState) return;
    this.closeHelp();
    for (let i = 0; i < this.panels.length; i++) this.closePanel(this.panels[i], this.triggers[i]);
    this.closeResetConfirm();
    this.runsConfirmOpen = false;
    this.runsClearedShown = false;
    this.statsOpenState = true;
    this.renderStats();
    this.statsPage.hidden = false;
    focusElement(document.getElementById('stats-title'));
  }

  closeStats(): void {
    this.statsOpenState = false;
    this.statsPage.hidden = true;
    // Leaving Stats cancels a pending clear and ends the one-visit done note.
    this.runsConfirmOpen = false;
    this.runsClearedShown = false;
    this.renderRunHistory();
  }

  /** Close Stats (if open) without closing Settings. */
  closeStatsIfOpen(): boolean {
    if (!this.statsOpenState) return false;
    this.closeStats();
    try {
      this.statsBtn.focus();
    } catch {
      /* Focus is best effort only. */
    }
    return true;
  }

  private renderStats(): void {
    const v = this.statsValues;
    const count = (value: number): string => String(Math.max(0, Math.trunc(Number.isFinite(value) ? value : 0)));
    this.statsBestScore.textContent = count(v.bestScore);
    this.statsBestLevel.textContent = count(v.bestLevel);
    this.statsTotalRuns.textContent = count(v.runs);
    this.statsSparksEarned.textContent = count(v.sparksEarned);
    this.statsPlayDays.textContent = count(v.dayCount);
    this.statsSinceUpdate.hidden = v.sinceUpdate !== true;
    this.renderRunHistory();
  }

  /** Recent runs list (newest first), empty state, inline confirm and one-visit done note. */
  private renderRunHistory(): void {
    const entries = readRunHistory();
    this.runsEntries = entries;
    const hasRuns = entries.length > 0;
    this.statsRunsList.replaceChildren();
    this.statsRunsList.hidden = !hasRuns;
    this.statsRunsEmpty.hidden = hasRuns;
    for (const entry of entries) {
      const row = document.createElement('div');
      row.className = 'run-row';
      row.setAttribute('role', 'listitem');
      row.dataset.mode = entry.mode;
      row.dataset.date = entry.date;
      const top = document.createElement('div');
      top.className = 'run-row__top';
      const mode = document.createElement('span');
      mode.className = 'run-row__mode';
      mode.textContent = formatRunMode(entry, this.lang);
      const score = document.createElement('span');
      score.className = 'run-row__score';
      score.textContent = formatRunScore(entry.score);
      top.append(mode, score);
      const bottom = document.createElement('div');
      bottom.className = 'run-row__bottom';
      const date = document.createElement('span');
      date.className = 'run-row__date';
      date.textContent = formatRunDate(entry.date);
      bottom.append(date);
      row.append(top, bottom);
      this.statsRunsList.append(row);
    }
    this.statsRunsClearRow.hidden = !hasRuns || this.runsConfirmOpen;
    this.statsRunsClear.hidden = !hasRuns || this.runsConfirmOpen;
    this.statsRunsConfirm.hidden = !hasRuns || !this.runsConfirmOpen;
    this.statsRunsCleared.hidden = !this.runsClearedShown;
  }

  closeResetConfirm(): void {
    this.resetStep1.hidden = true;
    this.resetStep2.hidden = true;
    this.resetRow.hidden = false;
    this.btnReset.setAttribute('aria-expanded', 'false');
  }

  showResetDone(full: boolean): void {
    this.closeResetConfirm();
    this.resetStatusKey = 'set.reset.done';
    this.resetStatus.textContent = this.t(this.resetStatusKey);
    void full;
    this.scheduleLayout();
  }

  get confirmOpen(): boolean {
    return !this.resetStep1.hidden || !this.resetStep2.hidden;
  }

  // ------------------------------------------------------------------------
  // Compact layout: move the control below wrapped text at large text sizes
  // ------------------------------------------------------------------------

  private scheduleLayout(): void {
    if (this.layoutRaf) return;
    if (typeof requestAnimationFrame === 'function') {
      this.layoutRaf = requestAnimationFrame(() => {
        this.layoutRaf = 0;
        this.layoutRows();
      });
    } else {
      this.layoutRows();
    }
  }

  private layoutRows(): void {
    const rows = this.body.querySelectorAll<HTMLElement>('.set-row:not(.set-row--static)');
    const rootFont = Number.parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16;
    const largeText = rootFont >= 24;
    rows.forEach((row) => {
      const label = row.querySelector<HTMLElement>('.set-row__label');
      if (!label) return;
      // Measure the inline layout every time, so a row that gained width after moving its
      // control below cannot flip back and forth between the two layouts.
      row.classList.remove('is-tall');
      const cs = window.getComputedStyle(label);
      const fontSize = Number.parseFloat(cs.fontSize) || 15;
      const lineHeight = Number.parseFloat(cs.lineHeight) || fontSize * 1.25;
      const height = label.getBoundingClientRect().height;
      const tall = largeText || height > lineHeight * 1.45;
      row.classList.toggle('is-tall', tall);
    });
  }

  // ------------------------------------------------------------------------
  // Hidden DEV panel (DEV_TOOLS_ENABLED only)
  // ------------------------------------------------------------------------

  private tapVersion(): void {
    if (!DEV_TOOLS_ENABLED) return;
    if (!this.devPanel.hidden) return;
    this.versionTaps += 1;
    if (this.versionTaps < DEV_TAPS) return;
    this.versionTaps = 0;
    this.devPanel.hidden = false;
    this.devCheatInput.value = '';
    this.setDevMessage(this.devCheatMsg, '', '');
    try {
      this.devCheatInput.focus();
    } catch {
      /* Ignore focus failures. */
    }
  }

  private closeDev(): void {
    this.devPanel.hidden = true;
    this.versionTaps = 0;
  }

  private resetDev(): void {
    this.closeDev();
    this.devCheatInput.value = '';
    this.devImportInput.value = '';
    this.devExportCode.value = '';
    this.devExportWrap.hidden = true;
    this.setDevMessage(this.devCheatMsg, '', '');
    this.setDevMessage(this.devCopyMsg, '', '');
    this.setDevMessage(this.devImportMsg, '', '');
  }

  private setDevMessage(el: HTMLElement, text: string, state: DevMessageState): void {
    el.textContent = text;
    if (state) el.dataset.state = state;
    else delete el.dataset.state;
  }

  private renderCodeList(): void {
    const entries = collectCheatCodes(CHEAT_CODES);
    this.devCodeList.textContent = '';
    if (entries.length === 0) {
      const li = document.createElement('li');
      li.className = 'dev-code dev-code--empty';
      li.textContent = 'No codes available.';
      this.devCodeList.appendChild(li);
      return;
    }
    for (const entry of entries) {
      const li = document.createElement('li');
      li.className = 'dev-code';
      const code = document.createElement('code');
      code.className = 'dev-code__code';
      code.textContent = entry.code;
      li.appendChild(code);
      if (entry.description) {
        const desc = document.createElement('span');
        desc.className = 'dev-code__desc';
        desc.textContent = entry.description;
        li.appendChild(desc);
      }
      this.devCodeList.appendChild(li);
    }
  }

  private applyCheat(): void {
    const raw = this.devCheatInput.value;
    let result: { ok: boolean; message: string };
    try {
      result = applyCheatCode(raw);
    } catch {
      result = { ok: false, message: 'Cheat code failed. Try again.' };
    }
    const ok = Boolean(result && result.ok);
    const message = String(result?.message ?? '').trim() || (ok ? 'Cheat applied.' : 'Code not recognized.');
    this.setDevMessage(this.devCheatMsg, message, ok ? 'ok' : 'error');
    if (ok) {
      this.devCheatInput.value = '';
      this.handlers.onDataChanged();
    }
  }

  private exportDevCode(): void {
    let code = '';
    try {
      code = encodeSaveCode();
    } catch {
      code = '';
    }
    if (!code) {
      this.devExportWrap.hidden = true;
      this.setDevMessage(this.devCopyMsg, 'Could not create a backup code.', 'error');
      return;
    }
    this.devExportCode.value = code;
    this.devExportWrap.hidden = false;
    this.setDevMessage(this.devCopyMsg, 'Backup code ready. Copy it and keep it safe.', 'ok');
    this.handlers.onBackupDone?.();
    this.devExportWrap.scrollIntoView({ block: 'nearest' });
  }

  private async copyDevCode(): Promise<void> {
    const code = this.devExportCode.value;
    if (!code) {
      this.setDevMessage(this.devCopyMsg, 'Export a backup code first.', 'error');
      return;
    }
    const copied = await this.copyCode(code, this.devExportCode);
    this.setDevMessage(
      this.devCopyMsg,
      copied ? 'Code copied to clipboard.' : 'Clipboard unavailable. The code is selected — copy it manually.',
      copied ? 'ok' : 'warn',
    );
  }

  private importDevCode(): void {
    const raw = this.devImportInput.value;
    let result: { ok: boolean; message: string };
    try {
      result = importSaveCode(raw);
    } catch {
      result = { ok: false, message: 'Import failed. Check the code and try again.' };
    }
    const ok = Boolean(result && result.ok);
    const message = String(result?.message ?? '').trim() || (ok ? 'Save imported.' : 'Import failed.');
    this.setDevMessage(this.devImportMsg, message, ok ? 'ok' : 'error');
    if (ok) {
      this.devImportInput.value = '';
      this.handlers.onBackupDone?.();
      this.handlers.onDataChanged();
    }
  }
}
