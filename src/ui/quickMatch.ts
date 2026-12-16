/**
 * QUICK MATCH DOM overlay: searching, ready, race HUD, waiting, result and
 * rematch screens. Short strings, big touch targets, Reduce Motion friendly.
 */

import type { QuickMatchJson } from '../net/quickClient';
import { blockName, isBlockedName, reportPlayer } from '../moderation';
import { quickBarFraction, quickBarScale, type QuickOutcome, type QuickView } from './quickState';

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
  private readonly readyYou: HTMLElement;
  private readonly readyRival: HTMLElement;
  private readonly readyStatus: HTMLElement;
  private readonly waitScore: HTMLElement;
  private readonly resultTitle: HTMLElement;
  private readonly resultLine: HTMLElement;
  private readonly resultNote: HTMLElement;

  private readonly actionsSearch: HTMLElement;
  private readonly actionsOffline: HTMLElement;
  private readonly actionsReady: HTMLElement;
  private readonly actionsWait: HTMLElement;
  private readonly actionsResult: HTMLElement;
  private readonly actionsRematchWait: HTMLElement;
  private readonly btnReady: HTMLButtonElement;
  private readonly btnRematch: HTMLButtonElement;
  private readonly btnReportReady: HTMLButtonElement;
  private readonly btnBlockReady: HTMLButtonElement;
  private readonly btnReport: HTMLButtonElement;
  private readonly btnBlock: HTMLButtonElement;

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
    this.panelReady = byId('quick-panel-ready');
    this.panelWaiting = byId('quick-panel-waiting');
    this.panelResult = byId('quick-panel-result');

    this.searchElapsed = byId('quick-search-elapsed');
    this.searchAgain = byId('quick-search-again');
    this.searchWait = byId('quick-search-wait');
    this.searchLoadingLine = byId('quick-loading-line');
    this.searchSlowLine = byId('quick-slow-line');
    this.searchSlowRetry = byId<HTMLButtonElement>('btn-quick-slow-retry');
    this.readyYou = byId('quick-ready-you');
    this.readyRival = byId('quick-ready-rival');
    this.readyStatus = byId('quick-ready-status');
    this.waitScore = byId('quick-wait-score');
    this.resultTitle = byId('quick-result-title');
    this.resultLine = byId('quick-result-line');
    this.resultNote = byId('quick-result-note');

    this.actionsSearch = byId('quick-actions-search');
    this.actionsOffline = byId('quick-actions-offline');
    this.actionsReady = byId('quick-actions-ready');
    this.actionsWait = byId('quick-actions-wait');
    this.actionsResult = byId('quick-actions-result');
    this.actionsRematchWait = byId('quick-actions-rematch');
    this.btnReady = byId<HTMLButtonElement>('btn-quick-ready');
    this.btnRematch = byId<HTMLButtonElement>('btn-quick-rematch');
    this.btnReportReady = byId<HTMLButtonElement>('btn-quick-report-ready');
    this.btnBlockReady = byId<HTMLButtonElement>('btn-quick-block-ready');
    this.btnReport = byId<HTMLButtonElement>('btn-quick-report');
    this.btnBlock = byId<HTMLButtonElement>('btn-quick-block');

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
    wire('btn-quick-retry', () => this.handlers.onRetry());
    wire('btn-quick-back', () => this.handlers.onBack());
    wire('btn-quick-ready', () => this.handlers.onReady());
    wire('btn-quick-wait-menu', () => this.handlers.onLeaveWait());
    wire('btn-quick-rematch', () => this.handlers.onRematch());
    wire('btn-quick-menu', () => this.handlers.onResultMenu());
    wire('btn-quick-menu-wait', () => this.handlers.onRematchMenu());
    wire('btn-quick-slow-retry', () => this.handlers.onRetry());
    this.bindModeration(this.btnReportReady, this.btnBlockReady);
    this.bindModeration(this.btnReport, this.btnBlock);
  }

  private bindModeration(reportBtn: HTMLButtonElement, blockBtn: HTMLButtonElement): void {
    const { signal } = this.abort;
    reportBtn.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        reportBtn.blur();
        void this.reportOpponent(reportBtn);
      },
      { signal },
    );
    blockBtn.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        blockBtn.blur();
        this.blockOpponent();
      },
      { signal },
    );
  }

  private opponentLabel(name: string): string {
    if (!name) return 'RIVAL';
    return isBlockedName(name) ? 'BLOCKED PLAYER' : name;
  }

  private refreshOpponentLabels(): void {
    this.readyRival.textContent = this.opponentLabel(this.opponentName);
    this.renderResultLine();
  }

  private renderResultLine(): void {
    const info = this.lastResult;
    if (!info) return;
    const rival = info.bot ? info.rivalName || 'RIVAL' : this.opponentLabel(info.rivalName || this.opponentName);
    this.resultLine.textContent = `YOU ${formatQuickScore(info.youScore)} · ${rival} ${formatQuickScore(info.rivalScore)}`;
  }

  private setModButtons(reportBtn: HTMLButtonElement, blockBtn: HTMLButtonElement, visible: boolean): void {
    reportBtn.hidden = !visible;
    blockBtn.hidden = !visible;
    reportBtn.disabled = false;
    reportBtn.textContent = 'REPORT';
    blockBtn.disabled = false;
    blockBtn.textContent = isBlockedName(this.opponentName) ? 'BLOCKED' : 'BLOCK';
  }

  private async reportOpponent(reportBtn: HTMLButtonElement): Promise<void> {
    const name = this.opponentName;
    if (!name || reportBtn.disabled) return;
    reportBtn.disabled = true;
    reportBtn.textContent = '...';
    const res = await reportPlayer({ name, source: 'quick' });
    reportBtn.textContent = res.ok ? 'REPORTED' : 'REPORT';
    reportBtn.disabled = res.ok;
  }

  private blockOpponent(): void {
    if (!this.opponentName) return;
    blockName(this.opponentName);
    this.refreshOpponentLabels();
    const readyVisible = this.view === 'ready' && this.opponentName.trim().length > 0;
    const resultVisible =
      (this.view === 'result' || this.view === 'rematch_wait') &&
      !!this.lastResult &&
      !this.lastResult.bot &&
      (this.lastResult.rivalName ?? '').trim().length > 0;
    this.setModButtons(this.btnReportReady, this.btnBlockReady, readyVisible);
    this.setModButtons(this.btnReport, this.btnBlock, resultVisible);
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

  sharesScreen(el: HTMLElement): boolean {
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
    this.view = view;
    this.screen.classList.toggle('is-race', view === 'racing' || view === 'waiting_rival' || view === 'bot_race');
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

  showSearching(opts: { elapsedMs: number; timedOut: boolean; lookingAgain: boolean }): void {
    this.setView('searching');
    this.setCountdown(null);
    this.hidePanels();
    this.hideActions();
    this.cancelWaitTimers();
    if (opts.timedOut) {
      this.panelOffline.hidden = false;
      this.actionsOffline.hidden = false;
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

  updateSearchElapsed(elapsedMs: number): void {
    if (this.view !== 'searching' || this.panelSearch.hidden) return;
    const text = formatQuickTime(elapsedMs);
    if (this.searchElapsed.textContent !== text) this.searchElapsed.textContent = text;
  }

  showReady(match: QuickMatchJson, youReady: boolean): void {
    this.cancelWaitTimers();
    this.setView('ready');
    this.hidePanels();
    this.hideActions();
    this.panelReady.hidden = false;
    this.actionsReady.hidden = false;
    const youName = match.you.name || 'YOU';
    this.opponentName = match.opponent.name || '';
    this.readyYou.textContent = youName;
    this.readyRival.textContent = this.opponentLabel(this.opponentName);
    this.setModButtons(this.btnReportReady, this.btnBlockReady, this.opponentName.trim().length > 0);
    const status = youReady ? 'WAITING FOR RIVAL' : 'GET READY';
    this.readyStatus.textContent = status;
    this.btnReady.textContent = status;
    this.btnReady.disabled = youReady;
    this.btnReady.setAttribute('aria-disabled', youReady ? 'true' : 'false');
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
    this.setCountdown(null);
    this.hidePanels();
    this.hideActions();
    this.panelWaiting.hidden = false;
    this.actionsWait.hidden = false;
    this.waitScore.textContent = `YOU ${formatQuickScore(score)}`;
  }

  showResult(info: QuickResultView): void {
    this.cancelWaitTimers();
    this.setView(info.rematchWaiting ? 'rematch_wait' : 'result');
    this.setCountdown(null);
    this.hidePanels();
    this.hideActions();
    this.panelResult.hidden = false;
    let title = 'DRAW';
    if (info.outcome === 'win') title = 'WIN';
    else if (info.outcome === 'lose') title = 'LOSE';
    this.resultTitle.textContent = title;
    this.lastResult = info;
    if (!info.bot) this.opponentName = info.rivalName || this.opponentName;
    this.renderResultLine();
    this.setModButtons(this.btnReport, this.btnBlock, !info.bot && (info.rivalName ?? '').trim().length > 0);
    let note = '';
    if (info.rematchClosed) note = 'RIVAL LEFT';
    else if (info.rematchWaiting) note = 'WAITING FOR RIVAL';
    this.resultNote.textContent = note;
    this.resultNote.hidden = note === '';
    this.resultNote.classList.toggle('is-closed', info.rematchClosed);

    if (info.rematchWaiting && !info.rematchClosed) {
      this.actionsRematchWait.hidden = false;
    } else {
      this.actionsResult.hidden = false;
      this.btnRematch.disabled = info.rematchClosed;
      this.btnRematch.hidden = false;
      this.btnRematch.textContent = info.bot ? 'REMATCH' : 'REMATCH';
      this.btnRematch.setAttribute('aria-disabled', info.rematchClosed ? 'true' : 'false');
    }
  }

  updateHud(info: QuickHudInfo): void {
    const tag = info.tag;
    if (this.hudTag.textContent !== tag) this.hudTag.textContent = tag;
    const youText = `YOU ${formatQuickScore(info.youScore)}`;
    if (this.hudYou.textContent !== youText) this.hudYou.textContent = youText;
    const rivalText = `RIVAL ${formatQuickScore(info.rivalScore)}`;
    if (this.hudRival.textContent !== rivalText) this.hudRival.textContent = rivalText;
    const timeText = formatQuickTime(info.timeLeftMs);
    if (this.hudTimer.textContent !== timeText) this.hudTimer.textContent = timeText;
    const scale = quickBarScale(info.youScore, info.rivalScore);
    this.barYou.style.transform = `scaleX(${quickBarFraction(info.youScore, scale).toFixed(3)})`;
    this.barRival.style.transform = `scaleX(${quickBarFraction(info.rivalScore, scale).toFixed(3)})`;
  }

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
      readyYou: this.readyYou.textContent ?? '',
      readyRival: this.readyRival.textContent ?? '',
      readyStatus: this.readyStatus.textContent ?? '',
      readyDisabled: this.btnReady.disabled,
      waitScore: this.waitScore.textContent ?? '',
      resultTitle: this.resultTitle.textContent ?? '',
      resultLine: this.resultLine.textContent ?? '',
      resultNote: this.resultNote.textContent ?? '',
      noteVisible: vis(this.resultNote),
      panels: {
        search: vis(this.panelSearch),
        offline: vis(this.panelOffline),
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
}
