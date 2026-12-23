/**
 * QUICK MATCH DOM overlay: searching, ready, race HUD, waiting, result and
 * rematch screens. Short strings, big touch targets, Reduce Motion friendly.
 */

import type { QuickMatchJson } from '../net/quickClient';
import { safeDisplayName, QUICK } from '../../hosting/leaderboard-rules.js';
import { isBlockedName } from '../moderation';
import type { NameActionTarget } from './nameActions';
import { runEndModel } from '../game/runEnd';
import { renderRunBreakdown } from './runBreakdown';
import { t } from '../game/strings';
import { getLang } from '../i18n';
import { quickBarFraction, quickBarScale, type QuickOutcome, type QuickView } from './quickState';
import { clearEndSummary, presentEndSummary } from './endSummary';

export interface QuickMatchUIHandlers {
  onCancel: () => void;
  onBot: () => void;
  onRetry: () => void;
  onBack: () => void;
  onReady: () => void;
  onLeaveWait: () => void;
  onRematch: () => void;
  onResultMenu: () => void;
  onRematchMenu: () => void;
  onMenu: (target: NameActionTarget) => void;
}

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`NEON DODGE: missing element #${id}`);
  return el as T;
}

export function formatQuickScore(value: number): string {
  const n = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
  return n.toLocaleString('en-US');
}

export function formatQuickTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export interface QuickHudInfo {
  tag: string;
  youScore: number;
  rivalScore: number;
  timeLeftMs: number;
  rivalLabel?: string;
}

export interface QuickResultView {
  outcome: QuickOutcome | null;
  youName: string;
  rivalName: string;
  youScore: number;
  rivalScore: number;
  rematchClosed: boolean;
  rematchWaiting: boolean;
  bot: boolean;
}

export class QuickMatchUI {
  private readonly abort = new AbortController();
  private readonly handlers: QuickMatchUIHandlers;

  private readonly screen: HTMLElement;
  private readonly hudTag: HTMLElement;
  private readonly hudYou: HTMLElement;
  private readonly hudTimer: HTMLElement;
  private readonly hudRival: HTMLElement;
  private readonly barYou: HTMLElement;
  private readonly barRival: HTMLElement;
  private readonly playfield: HTMLElement;
  private readonly countdown: HTMLElement;

  private readonly panelSearch: HTMLElement;
  private readonly panelOffline: HTMLElement;
  private readonly offlineHeading: HTMLElement | null;
  private readonly offlineBody: HTMLElement | null;
  private readonly offlineNote: HTMLElement | null;
  private readonly panelReady: HTMLElement;
  private readonly panelWaiting: HTMLElement;
  private readonly panelResult: HTMLElement;

  private readonly searchElapsed: HTMLElement;
  private readonly searchAgain: HTMLElement;
  private readonly searchWait: HTMLElement;
  private readonly searchLoadingLine: HTMLElement;
  private readonly searchSlowLine: HTMLElement;
  private readonly searchSlowRetry: HTMLButtonElement;
  private waitShowTimer = 0;
  private waitSlowTimer = 0;
  private readonly searchBot: HTMLButtonElement;
  private readonly searchBotNote: HTMLElement;
  private readonly readyYou: HTMLElement;
  private readonly readyRival: HTMLElement;
  private readonly readyStatus: HTMLElement;
  private readonly waitScore: HTMLElement;
  private readonly resultTitle: HTMLElement;
  private readonly resultLine: HTMLElement;
  private readonly resultYouScore: HTMLElement;
  private readonly resultOppRow: HTMLElement;
  private readonly resultOppName: HTMLElement;
  private readonly resultOppScore: HTMLElement;
  private readonly resultNote: HTMLElement;
  private readonly readyRivalWrap: HTMLElement;
  private readonly readyMenu: HTMLButtonElement;
  private readonly oppMenu: HTMLButtonElement;
  private readonly runEnd: HTMLElement;
  private readonly botOut: HTMLElement;

  private readonly actionsSearch: HTMLElement;
  private readonly actionsOffline: HTMLElement;
  private readonly actionsReady: HTMLElement;
  private readonly actionsWait: HTMLElement;
  private readonly actionsResult: HTMLElement;
  private readonly actionsRematchWait: HTMLElement;
  private readonly btnReady: HTMLButtonElement;
  private readonly btnRematch: HTMLButtonElement;

  private view: QuickView = 'menu';
  private countdownLabel: string | null = null;
  private opponentName = '';
  private lastResult: QuickResultView | null = null;

  constructor(handlers: QuickMatchUIHandlers) {
    this.handlers = handlers;
    this.screen = byId('screen-quick');
    this.hudTag = byId('quick-hud-tag');
    this.hudYou = byId('quick-hud-you');
    this.hudTimer = byId('quick-hud-timer');
    this.hudRival = byId('quick-hud-rival');
    this.barYou = byId('quick-bar-you');
    this.barRival = byId('quick-bar-rival');
    this.playfield = byId('quick-playfield');
    this.countdown = byId('quick-countdown');

    this.panelSearch = byId('quick-panel-search');
    this.panelOffline = byId('quick-panel-offline');
    this.offlineHeading = document.getElementById('quick-offline-heading');
    this.offlineBody = document.getElementById('quick-offline-body');
    this.offlineNote = document.getElementById('quick-offline-note');
    this.panelReady = byId('quick-panel-ready');
    this.panelWaiting = byId('quick-panel-waiting');
    this.panelResult = byId('quick-panel-result');

    this.searchElapsed = byId('quick-search-elapsed');
    this.searchAgain = byId('quick-search-again');
    this.searchWait = byId('quick-search-wait');
    this.searchLoadingLine = byId('quick-loading-line');
    this.searchSlowLine = byId('quick-slow-line');
    this.searchSlowRetry = byId<HTMLButtonElement>('btn-quick-slow-retry');
    this.searchBot = byId<HTMLButtonElement>('btn-quick-search-bot');
    this.searchBotNote = byId('quick-search-bot-note');
    this.readyYou = byId('quick-ready-you');
    this.readyRival = byId('quick-ready-rival');
    this.readyStatus = byId('quick-ready-status');
    this.waitScore = byId('quick-wait-score');
    this.resultTitle = byId('quick-result-title');
    this.resultLine = byId('quick-result-line');
    this.resultYouScore = byId('quick-result-you-score');
    this.resultOppRow = byId('quick-result-opp-row');
    this.resultOppName = byId('quick-result-opp-name');
    this.resultOppScore = byId('quick-result-opp-score');
    this.resultNote = byId('quick-result-note');
    this.readyRivalWrap = byId('quick-ready-rival').parentElement as HTMLElement;
    this.readyMenu = byId<HTMLButtonElement>('btn-quick-ready-menu');
    this.oppMenu = byId<HTMLButtonElement>('btn-quick-opp-menu');
    this.runEnd = byId('run-end-quick');
    this.botOut = byId('quick-bot-out');
    this.botOut.textContent = t('duel.botOut', 'en');
    this.botOut.dataset.i18n = 'duel.botOut';

    this.actionsSearch = byId('quick-actions-search');
    this.actionsOffline = byId('quick-actions-offline');
    this.actionsReady = byId('quick-actions-ready');
    this.actionsWait = byId('quick-actions-wait');
    this.actionsResult = byId('quick-actions-result');
    this.actionsRematchWait = byId('quick-actions-rematch');
    this.btnReady = byId<HTMLButtonElement>('btn-quick-ready');
    this.btnRematch = byId<HTMLButtonElement>('btn-quick-rematch');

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
          btn.blur();
          fn();
        },
        { signal },
      );
    };
    wire('btn-quick-cancel', () => this.handlers.onCancel());
    wire('btn-quick-bot', () => this.handlers.onBot());
    wire('btn-quick-search-bot', () => this.handlers.onBot());
    byId<HTMLButtonElement>('btn-quick-bot').textContent = t('duel.botBtn', 'en');
    this.searchBot.textContent = t('duel.botBtn', 'en');
    this.searchBotNote.textContent = t('duel.botNote', 'en');
    wire('btn-quick-retry', () => this.handlers.onRetry());
    wire('btn-quick-back', () => this.handlers.onBack());
    wire('btn-quick-ready', () => this.handlers.onReady());
    wire('btn-quick-wait-menu', () => this.handlers.onLeaveWait());
    wire('btn-quick-rematch', () => this.handlers.onRematch());
    wire('btn-quick-menu', () => this.handlers.onResultMenu());
    wire('btn-quick-menu-wait', () => this.handlers.onRematchMenu());
    wire('btn-quick-slow-retry', () => this.handlers.onRetry());
    this.readyMenu.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        const name = this.opponentName;
        if (!name) return;
        this.handlers.onMenu({ name: safeDisplayName(name), mode: 'quick', source: 'quick' });
      },
      { signal },
    );
    this.oppMenu.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        const name = this.lastResult?.rivalName || this.opponentName;
        if (!name) return;
        this.handlers.onMenu({ name: safeDisplayName(name), mode: 'quick', source: 'quick' });
      },
      { signal },
    );
  }

  /** Update opponent names and row visibility; hiding blocked opponents on this device only. */
  refreshOpponentLabels(): void {
    const lang = getLang();
    const placeholder = t('first.name.default', lang);
    const readyRaw = this.opponentName.trim();
    const readyBlocked = readyRaw.length > 0 && isBlockedName(this.opponentName);
    const hasReadyOpponent = readyRaw.length > 0;
    this.readyRivalWrap.hidden = readyBlocked;
    this.readyRival.textContent = hasReadyOpponent ? safeDisplayName(this.opponentName) : placeholder;
    this.readyMenu.hidden = !hasReadyOpponent || readyBlocked;

    const info = this.lastResult;
    if (!info) return;
    const rivalRaw = info.bot ? t('duel.stationComputer', lang) : info.rivalName || this.opponentName;
    const resultBlocked = !info.bot && rivalRaw.trim().length > 0 && isBlockedName(rivalRaw);
    const hasResultOpponent = rivalRaw.trim().length > 0;
    const rivalName = info.bot
      ? t('duel.stationComputer', lang)
      : resultBlocked
        ? placeholder
        : hasResultOpponent
          ? safeDisplayName(rivalRaw)
          : placeholder;
    this.resultYouScore.textContent = formatQuickScore(info.youScore);
    this.resultOppScore.textContent = formatQuickScore(info.rivalScore);
    this.resultOppName.textContent = rivalName;
    this.resultOppRow.hidden = resultBlocked;
    this.oppMenu.hidden = info.bot || !hasResultOpponent || resultBlocked;
    this.resultLine.textContent = `${t('duel.stationYou', lang)} ${formatQuickScore(info.youScore)} · ${resultBlocked ? '' : rivalName} ${formatQuickScore(info.rivalScore)}`.trim();
  }

  destroy(): void {
    this.cancelWaitTimers();
    this.abort.abort();
  }

  /** Cancel both slow-network timers (answer, error, close or Cancel). */
  cancelWaitTimers(): void {
    if (this.waitShowTimer) {
      window.clearTimeout(this.waitShowTimer);
      this.waitShowTimer = 0;
    }
    if (this.waitSlowTimer) {
      window.clearTimeout(this.waitSlowTimer);
      this.waitSlowTimer = 0;
    }
    this.searchWait.hidden = true;
    this.searchWait.classList.remove('is-slow');
    this.searchLoadingLine.hidden = false;
    this.searchSlowLine.hidden = true;
    this.searchSlowRetry.hidden = true;
  }

  usesScreen(el: HTMLElement): boolean {
    return this.screen === el;
  }

  fieldRect(): { x: number; y: number; w: number; h: number } {
    const r = this.playfield.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  }

  private hidePanels(): void {
    this.panelSearch.hidden = true;
    this.panelOffline.hidden = true;
    this.panelReady.hidden = true;
    this.panelWaiting.hidden = true;
    this.panelResult.hidden = true;
  }

  private hideActions(): void {
    this.actionsSearch.hidden = true;
    this.actionsOffline.hidden = true;
    this.actionsReady.hidden = true;
    this.actionsWait.hidden = true;
    this.actionsResult.hidden = true;
    this.actionsRematchWait.hidden = true;
  }

  private setView(view: QuickView): void {
    if (view !== 'result' && view !== 'rematch_wait') clearEndSummary();
    this.view = view;
    this.screen.classList.toggle('is-race', view === 'racing' || view === 'waiting_rival' || view === 'bot_race');
    this.screen.classList.toggle('has-run-end', view === 'result' || view === 'rematch_wait');
  }

  setCountdown(text: string | null): void {
    if (text === null) {
      if (this.countdownLabel !== null) {
        this.countdownLabel = null;
        this.countdown.textContent = '';
        this.countdown.classList.remove('is-on', 'pop');
      }
      return;
    }
    if (text === this.countdownLabel) return;
    this.countdownLabel = text;
    this.countdown.textContent = text;
    this.countdown.classList.add('is-on');
    this.countdown.classList.remove('pop');
    void this.countdown.offsetWidth;
    this.countdown.classList.add('pop');
  }

  /** The tap-only computer player button appears after the 10 s wait, never automatically. */
  setSearchBotVisible(visible: boolean): void {
    const show = Boolean(visible) && !this.panelSearch.hidden;
    this.searchBot.hidden = !show;
    this.searchBotNote.hidden = !show;
  }

  showSearching(opts: { elapsedMs: number; timedOut: boolean; lookingAgain: boolean; offline?: boolean }): void {
    this.setView('searching');
    this.setBotOut(false);
    this.setCountdown(null);
    this.hidePanels();
    this.hideActions();
    this.cancelWaitTimers();
    this.searchBot.hidden = true;
    this.searchBotNote.hidden = true;
    if (opts.timedOut) {
      const offline = Boolean(opts.offline);
      this.panelOffline.hidden = false;
      this.actionsOffline.hidden = false;
      if (this.offlineHeading) this.offlineHeading.hidden = offline;
      if (this.offlineBody) this.offlineBody.hidden = offline;
      if (this.offlineNote) this.offlineNote.hidden = !offline;
    } else {
      this.panelSearch.hidden = false;
      this.actionsSearch.hidden = false;
      this.searchAgain.hidden = !opts.lookingAgain;
      this.searchElapsed.textContent = formatQuickTime(opts.elapsedMs);
      const showAfter = Math.max(0, 300 - opts.elapsedMs);
      const slowAfter = Math.max(0, 8000 - opts.elapsedMs);
      const revealWait = () => {
        this.searchWait.hidden = false;
        this.searchWait.classList.remove('is-slow');
        this.searchLoadingLine.hidden = false;
        this.searchSlowLine.hidden = true;
        this.searchSlowRetry.hidden = true;
      };
      const revealSlow = () => {
        this.searchWait.hidden = false;
        this.searchWait.classList.add('is-slow');
        this.searchLoadingLine.hidden = true;
        this.searchSlowLine.hidden = false;
        this.searchSlowRetry.hidden = false;
      };
      if (opts.elapsedMs >= 8000) {
        revealSlow();
      } else {
        if (opts.elapsedMs >= 300) revealWait();
        else {
          this.waitShowTimer = window.setTimeout(() => {
            this.waitShowTimer = 0;
            if (this.view === 'searching' && !this.panelSearch.hidden) revealWait();
          }, showAfter);
        }
        this.waitSlowTimer = window.setTimeout(() => {
          this.waitSlowTimer = 0;
          if (this.view === 'searching' && !this.panelSearch.hidden) revealSlow();
        }, slowAfter);
      }
    }
  }

  updateSearchElapsed(_elapsedMs: number): void {
    /* Static waiting panel: no ticking elapsed timer or animated dots. */
  }

  /** One static line shown while a bot is out; never a timer or moving text. */
  setBotOut(visible: boolean): void {
    const show = Boolean(visible);
    if (this.botOut.hidden === !show) return;
    this.botOut.hidden = !show;
    if (show) {
      this.botOut.textContent = t('duel.botOut', 'en');
      this.botOut.dataset.i18n = 'duel.botOut';
    }
  }

  showReady(match: QuickMatchJson, _youReady: boolean): void {
    this.cancelWaitTimers();
    this.setView('ready');
    this.setBotOut(false);
    this.hidePanels();
    this.hideActions();
    this.panelReady.hidden = false;
    this.actionsReady.hidden = false;
    const owner = match.you.side === 'a';
    const lang = getLang();
    const youLabel = t('duel.stationYou', lang);
    const youName = match.you.name || youLabel;
    this.opponentName = match.opponent.name || '';
    this.readyYou.textContent = `${youLabel} ${safeDisplayName(youName)}`;
    this.refreshOpponentLabels();
    if (this.opponentName === 'Computer') this.readyRival.textContent = t('duel.stationComputer', lang);
    const status = owner ? t('duel.start', lang) : t('duel.ownerOnly', lang);
    this.readyStatus.textContent = status;
    this.btnReady.textContent = status;
    this.btnReady.disabled = !owner;
    this.btnReady.setAttribute('aria-disabled', owner ? 'false' : 'true');
    this.btnReady.hidden = !owner;
  }

  showRacing(): void {
    this.cancelWaitTimers();
    this.setView('racing');
    this.hidePanels();
    this.hideActions();
    this.btnReady.disabled = false;
  }

  showWaiting(score: number): void {
    this.cancelWaitTimers();
    this.setView('waiting_rival');
    this.setBotOut(false);
    this.setCountdown(null);
    this.hidePanels();
    this.hideActions();
    this.panelWaiting.hidden = false;
    this.actionsWait.hidden = false;
    this.waitScore.textContent = `${t('duel.stationYou', getLang())} ${formatQuickScore(score)}`;
  }

  showResult(info: QuickResultView, runId = ''): void {
    const fresh = this.view !== 'result' && this.view !== 'rematch_wait';
    this.cancelWaitTimers();
    this.setView(info.rematchWaiting ? 'rematch_wait' : 'result');
    this.setBotOut(false);
    this.setCountdown(null);
    this.hidePanels();
    this.hideActions();
    this.panelResult.hidden = false;
    const lang = getLang();
    let title = lang === 'zh' ? '平局' : 'DRAW';
    if (info.outcome === 'win') title = t('duel.win', lang);
    else if (info.outcome === 'lose') title = t('duel.lose', lang);
    this.resultTitle.textContent = title;
    this.lastResult = info;
    if (!info.bot) this.opponentName = info.rivalName || this.opponentName;
    this.refreshOpponentLabels();
    const quickModel = runEndModel({
      mode: 'quick',
      score: info.youScore,
      best: info.youScore,
      timeSec: QUICK.MATCH_MS / 1000,
      isNewBest: false,
      sparks: 0,
    });
    renderRunBreakdown(this.runEnd, quickModel);
    this.panelResult.classList.add('has-run-end');
    const menuLabel = lang === 'zh' ? quickModel.buttonLabelZh : quickModel.buttonLabel;
    byId<HTMLButtonElement>('btn-quick-menu').textContent = menuLabel;
    byId<HTMLButtonElement>('btn-quick-menu-wait').textContent = menuLabel;
    let note = '';
    if (info.rematchClosed) note = lang === 'zh' ? '对手已离开。' : 'Opponent left.';
    else if (info.rematchWaiting) note = lang === 'zh' ? '正在等待对手。' : 'Waiting for opponent.';
    this.resultNote.textContent = note;
    this.resultNote.hidden = note === '';
    this.resultNote.classList.toggle('is-closed', info.rematchClosed);

    if (info.rematchWaiting && !info.rematchClosed) {
      this.actionsRematchWait.hidden = false;
    } else {
      this.actionsResult.hidden = false;
      this.btnRematch.disabled = info.rematchClosed;
      this.btnRematch.hidden = false;
      this.btnRematch.textContent = lang === 'zh' ? '再来一局' : 'REMATCH';
      this.btnRematch.setAttribute('aria-disabled', info.rematchClosed ? 'true' : 'false');
    }
    if (fresh) {
      if (!this.resultTitle.hasAttribute('tabindex')) this.resultTitle.setAttribute('tabindex', '-1');
      this.resultTitle.focus({ preventScroll: true });
    }
    presentEndSummary({
      runId: runId || `quick:${info.outcome ?? 'none'}:${info.youScore}:${info.rivalScore}`,
      mode: 'quick',
      level: null,
      score: info.youScore,
      best: info.youScore,
      newBest: false,
      locale: lang,
    });
  }

  updateHud(info: QuickHudInfo): void {
    const tag = info.tag;
    if (this.hudTag.textContent !== tag) this.hudTag.textContent = tag;
    const lang = getLang();
    const youText = `${t('duel.stationYou', lang)} ${formatQuickScore(info.youScore)}`;
    if (this.hudYou.textContent !== youText) this.hudYou.textContent = youText;
    const rivalLabel = info.rivalLabel ?? t('duel.stationOpponent', lang);
    const rivalText = `${rivalLabel} ${formatQuickScore(info.rivalScore)}`;
    if (this.hudRival.textContent !== rivalText) this.hudRival.textContent = rivalText;
    const timeText = formatQuickTime(info.timeLeftMs);
    if (this.hudTimer.textContent !== timeText) this.hudTimer.textContent = timeText;
    const scale = quickBarScale(info.youScore, info.rivalScore);
    this.barYou.style.transform = `scaleX(${quickBarFraction(info.youScore, scale).toFixed(3)})`;
    this.barRival.style.transform = `scaleX(${quickBarFraction(info.rivalScore, scale).toFixed(3)})`;
  }

  // DEV_TOOLS_START
  debugInfo(): Record<string, unknown> {
    const vis = (el: HTMLElement) => !el.hidden;
    return {
      view: this.view,
      hudTag: this.hudTag.textContent ?? '',
      you: this.hudYou.textContent ?? '',
      rival: this.hudRival.textContent ?? '',
      timer: this.hudTimer.textContent ?? '',
      barYou: this.barYou.style.transform,
      barRival: this.barRival.style.transform,
      countdown: this.countdownLabel,
      searchElapsed: this.searchElapsed.textContent ?? '',
      searchWaitVisible: vis(this.searchWait),
      searchLoadingVisible: vis(this.searchLoadingLine),
      searchSlowVisible: vis(this.searchSlowLine),
      searchSlowRetryVisible: vis(this.searchSlowRetry),
      lookingAgain: vis(this.searchAgain),
      searchBotVisible: vis(this.searchBot),
      readyYou: this.readyYou.textContent ?? '',
      readyRival: this.readyRival.textContent ?? '',
      readyStatus: this.readyStatus.textContent ?? '',
      readyDisabled: this.btnReady.disabled,
      waitScore: this.waitScore.textContent ?? '',
      botOutVisible: vis(this.botOut),
      botOut: this.botOut.textContent ?? '',
      resultTitle: this.resultTitle.textContent ?? '',
      resultLine: this.resultLine.textContent ?? '',
      resultNote: this.resultNote.textContent ?? '',
      noteVisible: vis(this.resultNote),
      panels: {
        search: vis(this.panelSearch),
        offline: vis(this.panelOffline),
        offlineNote: this.offlineNote ? vis(this.offlineNote) : false,
        ready: vis(this.panelReady),
        waiting: vis(this.panelWaiting),
        result: vis(this.panelResult),
      },
      actions: {
        search: vis(this.actionsSearch),
        offline: vis(this.actionsOffline),
        ready: vis(this.actionsReady),
        wait: vis(this.actionsWait),
        result: vis(this.actionsResult),
        rematchWait: vis(this.actionsRematchWait),
      },
      rematchDisabled: this.btnRematch.disabled,
      raceMode: this.screen.classList.contains('is-race'),
      screenVisible: this.screen.classList.contains('show'),
    };
  }
  // DEV_TOOLS_END

}
