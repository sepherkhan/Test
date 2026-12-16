/**
 * Shared Report/Block bottom sheet and report confirm dialog for every name
 * row (leaderboard and Quick Match). Block is local only and immediate.
 */

import { foldName, safeDisplayName } from '../../hosting/leaderboard-rules.js';
import { blockName, reportDayKey, reportLeaderboardName } from '../moderation';
import type { UgcStringKey } from '../ugcNames';
import { showUgcStatus } from './ugcStatus';

export interface NameActionTarget {
  name: string;
  mode?: string;
  source?: 'leaderboard' | 'quick' | 'other';
}

export interface NameActionsHandlers {
  /** Called after a successful block so rows can be refreshed at once. */
  onBlocked?: () => void;
  /** Called after a successful report. */
  onReported?: () => void;
  /** Current own saved name (never blockable). */
  ownName?: () => string;
}

const DOTS_SVG =
  '<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">' +
  '<circle cx="3" cy="9" r="1.6" fill="#A9A3C9" />' +
  '<circle cx="9" cy="9" r="1.6" fill="#A9A3C9" />' +
  '<circle cx="15" cy="9" r="1.6" fill="#A9A3C9" />' +
  '</svg>';

/** Code-drawn static three-dot menu button (18 px icon, 44 x 44 px hit box). */
export function createRowMenuButton(label = 'Name options'): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'row-menu-btn';
  btn.setAttribute('aria-label', label);
  btn.innerHTML = DOTS_SVG;
  return btn;
}

function reduceMotionOn(): boolean {
  const app = document.getElementById('app');
  if (app?.dataset.reduceMotion === 'true') return true;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export class NameActions {
  private readonly handlers: NameActionsHandlers;
  private readonly menu: HTMLElement;
  private readonly confirm: HTMLElement;
  private readonly reportBtn: HTMLButtonElement;
  private readonly blockBtn: HTMLButtonElement;
  private readonly confirmBtn: HTMLButtonElement;
  private readonly confirmCancel: HTMLButtonElement;
  private readonly menuCancel: HTMLButtonElement;
  private readonly menuReport: HTMLButtonElement;
  private readonly menuBlock: HTMLButtonElement;
  private target: NameActionTarget | null = null;
  private confirmTarget: NameActionTarget | null = null;
  private menuHideTimer = 0;
  private reportBusy = false;

  constructor(handlers: NameActionsHandlers = {}) {
    this.handlers = handlers;
    this.menu = byId('name-menu');
    this.confirm = byId('report-confirm');
    this.reportBtn = byId<HTMLButtonElement>('btn-name-menu-report');
    this.blockBtn = byId<HTMLButtonElement>('btn-name-menu-block');
    this.confirmBtn = byId<HTMLButtonElement>('btn-report-confirm');
    this.confirmCancel = byId<HTMLButtonElement>('btn-report-cancel');
    this.menuCancel = byId<HTMLButtonElement>('btn-name-menu-cancel');
    this.menuReport = this.reportBtn;
    this.menuBlock = this.blockBtn;
    this.bind();
  }

  private bind(): void {
    this.menuReport.addEventListener('click', (e) => {
      e.preventDefault();
      this.openConfirm();
    });
    this.menuBlock.addEventListener('click', (e) => {
      e.preventDefault();
      this.doBlock();
    });
    this.menuCancel.addEventListener('click', (e) => {
      e.preventDefault();
      this.closeMenu();
    });
    this.menu.addEventListener('click', (e) => {
      if (e.target === this.menu) this.closeMenu();
    });
    this.confirmBtn.addEventListener('click', (e) => {
      e.preventDefault();
      void this.doReport();
    });
    this.confirmCancel.addEventListener('click', (e) => {
      e.preventDefault();
      this.closeConfirm();
    });
    this.confirm.addEventListener('click', (e) => {
      if (e.target === this.confirm) this.closeConfirm();
    });
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (!this.confirm.hidden) this.closeConfirm();
      else if (!this.menu.hidden) this.closeMenu();
    });
  }

  private showOverlay(el: HTMLElement): void {
    if (el === this.menu) window.clearTimeout(this.menuHideTimer);
    el.hidden = false;
    el.classList.add('is-open');
    if (el === this.menu && !reduceMotionOn() && typeof el.animate === 'function') {
      el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: 'linear' });
    }
  }

  private hideOverlay(el: HTMLElement, after?: () => void): void {
    el.classList.remove('is-open');
    if (reduceMotionOn()) {
      el.hidden = true;
      after?.();
      return;
    }
    if (el === this.menu && typeof el.animate === 'function') {
      el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: 'linear' });
      window.clearTimeout(this.menuHideTimer);
      this.menuHideTimer = window.setTimeout(() => {
        el.hidden = true;
        after?.();
      }, 120);
      return;
    }
    el.hidden = true;
    after?.();
  }

  /** Open the bottom sheet for one displayed name row. */
  openMenu(target: NameActionTarget): void {
    const name = safeDisplayName(target.name);
    this.target = {
      name,
      mode: target.mode || 'infinite',
      source: target.source || 'leaderboard',
    };
    const own = this.handlers.ownName?.() ?? '';
    const ownFolded = foldName(own);
    const isOwn = ownFolded.length > 0 && ownFolded === foldName(name);
    this.blockBtn.hidden = isOwn;
    this.blockBtn.disabled = isOwn;
    this.reportBtn.disabled = false;
    this.showOverlay(this.menu);
  }

  closeMenu(): void {
    if (this.menu.hidden) return;
    this.hideOverlay(this.menu, () => {
      this.target = null;
    });
  }

  private openConfirm(): void {
    const target = this.target;
    this.closeMenu();
    if (!target) return;
    this.confirmTarget = target;
    this.confirmBtn.disabled = false;
    this.showOverlay(this.confirm);
  }

  closeConfirm(): void {
    if (this.confirm.hidden) return;
    this.hideOverlay(this.confirm);
    this.confirmTarget = null;
  }

  private async doReport(): Promise<void> {
    const target = this.confirmTarget;
    if (!target || this.reportBusy) return;
    this.reportBusy = true;
    this.confirmBtn.disabled = true;
    const res = await reportLeaderboardName({
      name: safeDisplayName(target.name),
      mode: target.mode || 'infinite',
      day: reportDayKey(),
    });
    this.reportBusy = false;
    this.confirmBtn.disabled = false;
    this.closeConfirm();
    const key: UgcStringKey = res.ok ? 'board.report.sent' : 'board.report.failed';
    showUgcStatus(key);
    if (res.ok) this.handlers.onReported?.();
  }

  private doBlock(): void {
    const target = this.target;
    this.closeMenu();
    if (!target) return;
    const own = this.handlers.ownName?.() ?? '';
    const name = safeDisplayName(target.name);
    if (own && foldName(own) === foldName(name)) return;
    blockName(name, undefined, own);
    showUgcStatus('board.block.done');
    this.handlers.onBlocked?.();
  }
}

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`NEON DODGE: missing element #${id}`);
  return el as T;
}
