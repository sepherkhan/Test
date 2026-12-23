/**
 * PASS H accessibility helpers.
 *
 * One small module owns:
 * - the canvas / HUD accessible labels and hidden controls paragraph,
 * - dialog semantics, focus trap, focus restore and Escape routing for every sheet,
 * - the single polite status node used for pause and sheet state only,
 * - persistent error alerts (raised by save / score post failures) with tap or Esc close,
 * - a plain visible cue line that twins key audio cues for muted play.
 *
 * No new save keys, no timers, no automatic dismissal and no red.
 */

import { getLang } from '../i18n';
import { DEV_TOOLS_ENABLED } from '../config/flags';
import { formatString, t, type Locale } from '../game/strings';

export const LIVE_REGION_ID = 'sr-live';
const STATUS_ID = LIVE_REGION_ID;
const VISUAL_CUE_ID = 'a11y-visual';
const ERROR_ALERT_ID = 'a11y-error-alert';
const ERROR_TEXT_ID = 'a11y-error-text';

interface DialogEntry {
  el: HTMLElement;
  opener: HTMLElement | null;
  title: string;
}

let initialized = false;
let dialogStack: DialogEntry[] = [];
let scanScheduled = false;
let frameScan = 0;
let observer: MutationObserver | null = null;
let focusTrail: HTMLElement[] = [];
let lifecycle: AbortController | null = null;

export function a11yLang(): 'en' | 'zh' {
  return getLang() === 'zh' ? 'zh' : 'en';
}

export function a11yText(en: string, zh: string): string {
  return a11yLang() === 'zh' ? zh : en;
}

function ensureStatusNode(): HTMLElement {
  let el = document.getElementById(STATUS_ID);
  if (!el) {
    el = document.createElement('p');
    el.id = STATUS_ID;
    el.className = 'sr-only';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.setAttribute('aria-atomic', 'true');
    const host = document.getElementById('app') || document.body;
    host.appendChild(el);
  } else {
    el.classList.add('sr-only');
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.setAttribute('aria-atomic', 'true');
  }
  return el;
}

/** Announce pause or sheet state only. Never call this for the live score. */
export function announceA11yStatus(text: string): void {
  const el = ensureStatusNode();
  if (el.textContent === text) {
    // Force a fresh announcement for repeated identical states.
    el.textContent = '';
  }
  el.textContent = text;
}

export function announcePausedState(paused: boolean): void {
  if (paused) announceA11yStatus(a11yText('Paused', '已暂停'));
}

function ensureVisualCue(): HTMLElement {
  let el = document.getElementById(VISUAL_CUE_ID);
  if (!el) {
    el = document.createElement('p');
    el.id = VISUAL_CUE_ID;
    el.className = 'a11y-visual';
    el.setAttribute('aria-hidden', 'true');
    el.hidden = true;
    (document.getElementById('app') || document.body).appendChild(el);
  }
  return el;
}

/** Visible twin for an audio cue (score / quest / boss warn / crate / error). */
export function showVisualCue(kind: string, en: string, zh: string): void {
  if (typeof document === 'undefined') return;
  const el = ensureVisualCue();
  el.dataset.kind = kind;
  const lineEn = document.createElement('span');
  lineEn.className = 'i18n-en';
  lineEn.textContent = en;
  const lineZh = document.createElement('span');
  lineZh.lang = 'zh-CN';
  lineZh.textContent = zh;
  el.replaceChildren(lineEn, document.createTextNode(' '), lineZh);
  el.hidden = false;
}

/** Clear a visible cue when its screen context ends (for example, a run cue after the run). */
export function hideVisualCue(kinds?: string[]): void {
  if (typeof document === 'undefined') return;
  const el = document.getElementById(VISUAL_CUE_ID);
  if (!el) return;
  if (kinds && el.dataset.kind && !kinds.includes(el.dataset.kind)) return;
  el.hidden = true;
  el.replaceChildren();
  delete el.dataset.kind;
}

function ensureErrorAlert(): { root: HTMLElement; text: HTMLElement; close: HTMLButtonElement } {
  let root = document.getElementById(ERROR_ALERT_ID);
  if (!root) {
    root = document.createElement('div');
    root.id = ERROR_ALERT_ID;
    root.className = 'a11y-alert';
    root.hidden = true;
    (document.getElementById('app') || document.body).appendChild(root);
  }
  root.setAttribute('role', 'group');
  let text = document.getElementById(ERROR_TEXT_ID) as HTMLElement | null;
  if (!text) {
    text = document.createElement('p');
    text.id = ERROR_TEXT_ID;
    text.className = 'a11y-alert__text';
    root.appendChild(text);
  }
  let close = document.getElementById('btn-a11y-error-close') as HTMLButtonElement | null;
  if (!close) {
    close = document.createElement('button');
    close.id = 'btn-a11y-error-close';
    close.className = 'btn btn--ghost btn--sm a11y-alert__close';
    close.type = 'button';
    root.appendChild(close);
  }
  if (root.dataset.a11yBound !== '1') {
    root.dataset.a11yBound = '1';
    root.addEventListener('click', () => dismissErrorAlert());
    close.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      dismissErrorAlert();
    });
  }
  return { root, text, close };
}

/** Persistent error alert: role=alert, waits for a tap or Escape, never auto-closes. */
export function showA11yErrorAlert(en: string, zh: string): void {
  if (typeof document === 'undefined') return;
  const { root, text, close } = ensureErrorAlert();
  const message = a11yText(en, zh);
  text.textContent = message;
  close.textContent = a11yText('Dismiss', '关闭');
  close.setAttribute('aria-label', a11yText('Dismiss error', '关闭错误提示'));
  root.hidden = false;
  announce(message);
  showVisualCue('error', en, zh);
}

export function dismissErrorAlert(): void {
  if (typeof document === 'undefined') return;
  const root = document.getElementById(ERROR_ALERT_ID);
  if (root) root.hidden = true;
}

function isElementVisible(el: HTMLElement): boolean {
  if (!el.isConnected || el.hidden) return false;
  if (el.closest('[hidden]')) return false;
  // Screens and the collection detail sheet fade out with a visibility transition;
  // treat them as closed as soon as their open class is removed so focus restores at once.
  if (el.classList.contains('screen') && !el.classList.contains('show')) return false;
  const colDetail = el.closest('.col-detail');
  if (colDetail && !colDetail.classList.contains('is-open')) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  return el.getClientRects().length > 0;
}

function dialogTitle(el: HTMLElement): string {
  const id = el.getAttribute('aria-labelledby');
  if (!id) return '';
  const title = document.getElementById(id.split(/\s+/)[0] || '');
  return title ? title.textContent?.replace(/\s+/g, ' ').trim() || '' : '';
}

function setupDialog(el: HTMLElement | null, titleSelector: string, role: 'dialog' | 'alertdialog' = 'dialog'): void {
  if (!el) return;
  let title = el.querySelector<HTMLElement>(titleSelector);
  if (!title) {
    title = el.querySelector<HTMLElement>('h1, h2, h3, [data-a11y-title]');
  }
  if (!title) return;
  if (!title.id) {
    const base = el.id || 'a11y';
    title.id = `${base}-a11y-title`;
  }
  if (!title.hasAttribute('tabindex')) title.setAttribute('tabindex', '-1');
  if (role === 'dialog') el.setAttribute('role', 'dialog');
  else el.setAttribute('role', 'alertdialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-labelledby', title.id);
  el.removeAttribute('aria-label');
}

function setupStaticDialogs(): void {
  const screens: Array<[string, string]> = [
    ['screen-levels', '.levels-title'],
    ['screen-intro', '#intro-title'],
    ['screen-clear', '#clear-level'],
    ['screen-fail', '.card__title'],
    ['screen-practice-result', '#practice-result-title'],
    ['screen-chain-countdown', '#chain-countdown-name'],
    ['screen-chain-result', '#chain-result-title'],
    ['screen-settings', '.set-title'],
    ['screen-achievements', '.ach-title'],
    ['screen-badges', '.badges-title'],
    ['screen-daily', '.daily-title'],
    ['screen-season', '.season-title'],
    ['screen-shop', '.shop-title'],
    ['screen-loot', '.loot-title'],
    ['screen-collection', '#collection-title'],
    ['screen-board', '.board-title'],
    ['screen-pause', '.pause-title'],
    ['screen-daily-result', '.dc-result-title'],
    ['screen-over', '.card__title'],
    ['screen-duel', '#duel-lobby-title'],
    ['screen-quick', '.quick-heading'],
  ];
  for (const [id, titleSel] of screens) setupDialog(document.getElementById(id), titleSel);

  setupDialog(document.getElementById('level-mastery-sheet'), '#level-mastery-title');
  setupDialog(document.getElementById('help-sheet'), '#help-title');
  setupDialog(document.getElementById('shop-sheet'), '#shop-sheet-title');
  setupDialog(document.getElementById('badge-detail'), '#badge-detail-name');
  setupDialog(document.getElementById('collection-detail-sheet'), '#collection-detail-name');
  setupDialog(document.querySelector<HTMLElement>('.name-dialog'), '#name-dialog-title');
  setupDialog(document.querySelector<HTMLElement>('.name-sheet'), '#name-menu-title');
  setupDialog(document.querySelector<HTMLElement>('.report-confirm'), '#report-confirm-text', 'alertdialog');
  setupDialog(document.querySelector<HTMLElement>('.blocked-dialog'), '#blocked-dialog-title');
  setupDialog(document.getElementById('pause-confirm-sheet'), '#pause-confirm-title', 'alertdialog');
  const pauseSheet = document.querySelector<HTMLElement>('#pause-confirm .pause-confirm__sheet');
  setupDialog(pauseSheet, '#pause-confirm-title', 'alertdialog');
  const lootConfirm = document.getElementById('loot-confirm');
  if (lootConfirm) {
    const text = document.getElementById('loot-confirm-text');
    if (text && !text.hasAttribute('tabindex')) text.setAttribute('tabindex', '-1');
    lootConfirm.setAttribute('role', 'alertdialog');
    lootConfirm.setAttribute('aria-modal', 'true');
    lootConfirm.setAttribute('aria-labelledby', 'loot-confirm-text');
  }
  const sharing = document.getElementById('share-card');
  if (sharing) {
    sharing.setAttribute('role', 'dialog');
    sharing.setAttribute('aria-modal', 'true');
    if (!sharing.getAttribute('aria-labelledby')) sharing.setAttribute('aria-labelledby', 'share-title');
  }
  const calmCard = document.getElementById('calm-tour-card');
  if (calmCard) {
    calmCard.setAttribute('role', 'dialog');
    calmCard.setAttribute('aria-modal', 'true');
    calmCard.setAttribute('aria-labelledby', 'calm-tour-title');
  }
  const duelResult = document.getElementById('duel-result-card');
  if (duelResult) {
    duelResult.setAttribute('role', 'dialog');
    duelResult.setAttribute('aria-modal', 'true');
    duelResult.setAttribute('aria-labelledby', 'duel-result-word');
    duelResult.removeAttribute('aria-label');
  }
  if (DEV_TOOLS_ENABLED) setupDialog(document.getElementById('dev-panel'), '.dev-head b');
}

/** Refresh localized labels for the canvas, HUD icon buttons and hidden help text. */
export function refreshA11yLabels(): void {
  if (typeof document === 'undefined') return;
  const canvas = document.getElementById('game') as HTMLCanvasElement | null;
  if (canvas) {
    canvas.setAttribute('aria-hidden', 'true');
    canvas.setAttribute('role', 'presentation');
    canvas.removeAttribute('aria-label');
    canvas.removeAttribute('aria-describedby');
    canvas.removeAttribute('tabindex');
  }
  let help = document.getElementById('game-help');
  if (!help) {
    help = document.createElement('p');
    help.id = 'game-help';
    help.className = 'sr-only';
    const host = document.getElementById('app') || document.body;
    const canvasHost = canvas?.parentElement || host;
    canvasHost.appendChild(help);
  }
  help.className = 'sr-only';
  help.innerHTML =
    '<span class="i18n-en">Play area. Use arrow keys or drag to move. Arrow keys move, Space pauses, Enter activates the focused button, Esc closes the top sheet.</span> ' +
    '<span lang="zh-CN">游戏区域。用方向键或拖动来移动。方向键移动，空格键暂停，Enter 激活当前按钮，Esc 关闭最上层页面。</span>';

  const pauseLabel = a11yText('Pause', '暂停');
  for (const id of ['btn-pause', 'btn-duel-pause']) {
    const btn = document.getElementById(id);
    if (btn) {
      btn.setAttribute('aria-label', pauseLabel);
      btn.setAttribute('title', pauseLabel);
    }
  }
  const soundLabel = a11yText('Sound', '声音');
  for (const id of ['btn-sound', 'btn-sound-hud', 'btn-sound-pause']) {
    const btn = document.getElementById(id);
    if (btn) {
      btn.setAttribute('aria-label', soundLabel);
      btn.setAttribute('title', soundLabel);
    }
  }
  const shareLabel = a11yText('Share', '分享');
  for (const btn of Array.from(document.querySelectorAll<HTMLButtonElement>('button[id*="share"]'))) {
    btn.setAttribute('aria-label', shareLabel);
    btn.setAttribute('title', shareLabel);
  }
  const dismissLabel = a11yText('Dismiss', '关闭');
  for (const id of ['btn-save-warning-close', 'btn-a11y-error-close']) {
    const btn = document.getElementById(id);
    if (btn) btn.setAttribute('aria-label', id === 'btn-a11y-error-close' ? a11yText('Dismiss error', '关闭错误提示') : dismissLabel);
  }

  const status = ensureStatusNode();
  status.classList.add('sr-only');
}

function focusableIn(root: HTMLElement): HTMLElement[] {
  const selector =
    'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
  return Array.from(root.querySelectorAll<HTMLElement>(selector)).filter((el) => {
    if (el.closest('[hidden]')) return false;
    if (el.getAttribute('aria-hidden') === 'true') return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    if (el.tabIndex < 0) return false;
    return el.getClientRects().length > 0;
  });
}

function closeButtonIn(root: HTMLElement): HTMLElement | null {
  const all = Array.from(
    root.querySelectorAll<HTMLElement>(
      '[data-a11y-close], .panel-close, .settings-close, .set-close, .col-sheet__close, .badge-detail__close, .shop-sheet__close, .help-close, [id$="-close"]',
    ),
  );
  // getClientRects() still returns boxes for visibility:hidden descendants
  // (for example a closed skin-detail sheet inside the collection screen).
  return all.find((el) => isElementVisible(el)) || null;
}

function focusDialog(entry: DialogEntry): void {
  if (!isElementVisible(entry.el)) return;
  const id = entry.el.getAttribute('aria-labelledby');
  let target: HTMLElement | null = id ? document.getElementById(id.split(/\s+/)[0] || '') : null;
  if (target && !isElementVisible(target)) target = null;
  if (!target) target = closeButtonIn(entry.el);
  if (!target || !isElementVisible(target)) {
    // The clear screen's run-end layout hides its title and close button;
    // focus the first visible control (Next level) instead.
    const first = focusableIn(entry.el)[0] || null;
    target = first;
  }
  if (!target) return;
  if (!target.hasAttribute('tabindex') && !/^(BUTTON|A|INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) {
    target.setAttribute('tabindex', '-1');
  }
  try {
    target.focus({ preventScroll: true });
  } catch {
    /* focus is best effort */
  }
}

function topDialogEntry(): DialogEntry | null {
  for (let i = dialogStack.length - 1; i >= 0; i--) {
    if (isElementVisible(dialogStack[i].el)) return dialogStack[i];
  }
  return null;
}

function restoreOpener(entry: DialogEntry | null): void {
  if (!entry || !entry.opener) return;
  const opener = entry.opener;
  if (!opener.isConnected || !isElementVisible(opener)) return;
  try {
    opener.focus({ preventScroll: true });
  } catch {
    /* focus is best effort */
  }
}

function runningDialog(): HTMLElement | null {
  const entry = topDialogEntry();
  if (entry) return entry.el;
  if (typeof document === 'undefined') return null;
  const all = Array.from(
    document.querySelectorAll<HTMLElement>('[role="dialog"], [role="alertdialog"]'),
  ).filter(isElementVisible);
  return all.length > 0 ? all[all.length - 1] : null;
}

function scanA11yDialogs(): void {
  if (typeof document === 'undefined') return;
  if (!initialized) return;
  const candidates = Array.from(
    document.querySelectorAll<HTMLElement>('[role="dialog"], [role="alertdialog"]'),
  );
  const nowVisible = candidates.filter(isElementVisible);
  const visibleSet = new Set(nowVisible);
  const previously = new Set(dialogStack.map((entry) => entry.el));

  const removed: DialogEntry[] = [];
  dialogStack = dialogStack.filter((entry) => {
    const keep = visibleSet.has(entry.el) && isElementVisible(entry.el);
    if (!keep) removed.push(entry);
    return keep;
  });

  const newlyVisible = nowVisible.filter((el) => !previously.has(el));
  if (newlyVisible.length > 0) {
    const active = document.activeElement instanceof HTMLElement && document.activeElement !== document.body
      ? document.activeElement
      : null;
    for (const el of newlyVisible) {
      let opener = active && !el.contains(active) && isElementVisible(active) ? active : null;
      if (!opener) {
        for (let i = focusTrail.length - 1; i >= 0; i--) {
          const candidate = focusTrail[i];
          if (!el.contains(candidate) && isElementVisible(candidate)) {
            opener = candidate;
            break;
          }
        }
      }
      const entry: DialogEntry = { el, opener, title: dialogTitle(el) };
      dialogStack.push(entry);
    }
    const top = dialogStack[dialogStack.length - 1];
    if (top) {
      focusDialog(top);
    }
    return;
  }

  if (removed.length > 0) {
    const lastRemoved = removed[removed.length - 1] || null;
    const current = topDialogEntry();
    if (current) {
      // Nested sheet closed: return focus to the control that opened it,
      // then fall back to the parent dialog if that opener is gone.
      restoreOpener(lastRemoved);
      if (!current.el.contains(document.activeElement)) focusDialog(current);
    } else {
      restoreOpener(lastRemoved);
    }
  }
}

function scheduleScan(): void {
  if (scanScheduled) return;
  scanScheduled = true;
  queueMicrotask(() => {
    scanScheduled = false;
    scanA11yDialogs();
  });
}

/** Force a dialog/focus sync (called after screen changes). */
export function refreshA11yDialogs(): void {
  if (!initialized) return;
  scanA11yDialogs();
  // A screen that just gained .show can still report visibility:hidden until the
  // next style frame because .screen transitions visibility. Scan once more.
  if (!frameScan) {
    const run = (): void => {
      frameScan = 0;
      if (initialized) scanA11yDialogs();
    };
    if (typeof window.requestAnimationFrame === 'function') {
      frameScan = window.requestAnimationFrame(run);
    } else {
      frameScan = window.setTimeout(run, 0);
    }
  }
}

function dismissSaveWarning(): void {
  const warning = document.getElementById('save-warning');
  if (warning && !warning.hidden) warning.hidden = true;
}

function escapeCloseTarget(el: HTMLElement): HTMLElement | null {
  const byId = (id: string): HTMLElement | null => document.getElementById(id);
  if (el.closest('#pause-confirm')) return byId('btn-restart-cancel');
  if (el.id === 'loot-confirm') return byId('btn-loot-cancel');
  if (el.id === 'shop-sheet') return byId('btn-shop-sheet-close');
  if (el.classList.contains('name-sheet') || el.id === 'name-menu' || el.closest('#name-menu')) {
    return byId('btn-name-menu-cancel');
  }
  if (el.closest('#name-dialog')) return byId('btn-name-dialog-cancel');
  if (el.closest('#report-confirm')) return byId('btn-report-cancel');
  if (el.classList.contains('blocked-dialog')) return byId('btn-blocked-close');
  if (el.id === 'help-sheet') return byId('btn-help-close');
  if (el.id === 'level-mastery-sheet') return byId('btn-level-mastery-close');
  if (el.closest('#collection-detail-sheet')) return byId('btn-collection-detail-close');
  if (el.id === 'badge-detail') return byId('btn-badge-detail-close');
  if (el.id === 'share-card') return byId('share-close-top') || byId('share-close');
  if (el.id === 'calm-tour-card') return null;
  if (el.id === 'backup-preview-sheet') return byId('btn-backup-preview-cancel');
  const screenMap: Record<string, string> = {
    'screen-settings': 'btn-settings-close',
    'screen-board': 'btn-board-close',
    'screen-collection': 'btn-collection-back',
    'screen-shop': 'btn-shop-close',
    'screen-loot': 'btn-loot-close',
    'screen-levels': 'btn-levels-close',
    'screen-achievements': 'btn-achievements-close',
    'screen-badges': 'btn-badges-close',
    'screen-daily': 'btn-daily-close',
    'screen-season': 'btn-season-close',
    'screen-pause': 'btn-pause-close',
    'screen-over': 'btn-over-close',
    'screen-clear': 'btn-clear-close',
    'screen-fail': 'btn-fail-close',
    'screen-intro': 'btn-intro-close',
    'screen-practice-result': 'btn-practice-back',
    'screen-chain-result': 'btn-chain-back',
    'screen-daily-result': 'btn-daily-result-back',
    'screen-duel': 'btn-duel-lobby-back',
    'screen-quick': 'btn-quick-back',
  };
  const mapped = screenMap[el.id];
  if (mapped) return byId(mapped);
  if (el.id === 'duel-result-card') return byId('btn-duel-result-back');
  return closeButtonIn(el);
}

function onGlobalKeyDown(event: KeyboardEvent): void {
  if (!initialized) return;
  if (event.defaultPrevented) return;

  if (event.key === 'Escape' || event.key === 'Esc') {
    const errorAlert = document.getElementById(ERROR_ALERT_ID);
    if (errorAlert && !errorAlert.hidden) {
      event.preventDefault();
      event.stopPropagation();
      dismissErrorAlert();
      return;
    }
    const dialog = runningDialog();
    if (dialog) {
      const target = escapeCloseTarget(dialog);
      if (target && isElementVisible(target)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        target.click();
        return;
      }
      // Calm tour and other own-handled cards keep their own Escape behavior.
    } else {
      const warning = document.getElementById('save-warning');
      if (warning && !warning.hidden && isElementVisible(warning)) {
        event.preventDefault();
        dismissSaveWarning();
      }
    }
    return;
  }

  if (event.key !== 'Tab') return;
  const dialog = runningDialog();
  if (!dialog) return;
  const focusables = focusableIn(dialog);
  if (focusables.length === 0) {
    event.preventDefault();
    return;
  }
  const active = document.activeElement as HTMLElement | null;
  const index = active ? focusables.indexOf(active) : -1;
  if (index === -1) {
    // Focus is on a heading, a browser-focusable scroll container (for example
    // a scrollable Duel panel) or outside the dialog. Move to the next control
    // in DOM order from that position; wrap only when there is none.
    if (!active || !dialog.contains(active)) {
      event.preventDefault();
      (event.shiftKey ? focusables[focusables.length - 1] : focusables[0]).focus();
      return;
    }
    let target: HTMLElement | null = null;
    if (event.shiftKey) {
      for (let i = focusables.length - 1; i >= 0; i--) {
        const f = focusables[i];
        if (active.compareDocumentPosition(f) & Node.DOCUMENT_POSITION_PRECEDING) {
          target = f;
          break;
        }
      }
      target ??= focusables[focusables.length - 1];
    } else {
      for (const f of focusables) {
        if (active.compareDocumentPosition(f) & Node.DOCUMENT_POSITION_FOLLOWING) {
          target = f;
          break;
        }
      }
      target ??= focusables[0];
    }
    event.preventDefault();
    target.focus();
    return;
  }
  if (event.shiftKey) {
    if (index === 0) {
      event.preventDefault();
      focusables[focusables.length - 1].focus();
    }
  } else if (index === focusables.length - 1) {
    event.preventDefault();
    focusables[0].focus();
  }
}

/** Set up labels, dialog roles, focus management, trap and error dismissal. Idempotent. */
export function initA11y(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (initialized) {
    refreshA11yLabels();
    scheduleScan();
    return;
  }
  initialized = true;
  refreshA11yLabels();
  setupStaticDialogs();
  ensureStatusNode();
  ensureVisualCue();
  ensureErrorAlert();

  lifecycle = new AbortController();
  const { signal } = lifecycle;
  const warning = document.getElementById('save-warning');
  if (warning) {
    warning.addEventListener('click', () => dismissSaveWarning(), { signal });
  }
  window.addEventListener('nd-langchange', () => refreshA11yLabels(), { signal });
  window.addEventListener('keydown', onGlobalKeyDown, { capture: true, signal });
  document.addEventListener(
    'focusin',
    (event) => {
      const target = event.target;
      if (!(target instanceof HTMLElement) || target === document.body) return;
      if (focusTrail[focusTrail.length - 1] === target) return;
      focusTrail.push(target);
      if (focusTrail.length > 12) focusTrail.shift();
    },
    { capture: true, signal },
  );

  if (typeof MutationObserver !== 'undefined') {
    observer = new MutationObserver(() => scheduleScan());
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['class', 'hidden', 'aria-hidden'],
    });
  }
  scheduleScan();
}

export function destroyA11yForTests(): void {
  if (frameScan) {
    if (typeof window.cancelAnimationFrame === 'function') window.cancelAnimationFrame(frameScan);
    window.clearTimeout(frameScan);
    frameScan = 0;
  }
  observer?.disconnect();
  observer = null;
  lifecycle?.abort();
  lifecycle = null;
  dialogStack = [];
  focusTrail = [];
  scanScheduled = false;
  initialized = false;
}

export function readA11yLang(): Locale {
  try {
    const v = window.localStorage.getItem('nd.lang');
    if (v === 'zh') return 'zh';
    if (v === 'en') return 'en';
  } catch {
    /* Storage blocked: use document language. */
  }
  if (typeof document !== 'undefined' && document.documentElement.lang.toLowerCase().startsWith('zh')) return 'zh';
  return 'en';
}

export function vo(key: string, vars: Readonly<Record<string, string | number>> = {}, locale: Locale = readA11yLang()): string {
  return formatString(t(key, locale), vars);
}

function liveEl(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  return document.getElementById(LIVE_REGION_ID);
}

/** Replace the one polite live message. Never append. Same text is re-written to re-announce. */
export function announce(message: string): void {
  const el = liveEl();
  if (!el || !message) return;
  const next = String(message);
  if (el.textContent === next) el.textContent = '';
  el.textContent = next;
}

export function clearAnnouncement(): void {
  const el = liveEl();
  if (el) el.textContent = '';
}

/** Keep exactly one polite live region: disable every other live/status/alert element. */
export function consolidateLiveRegions(): void {
  if (typeof document === 'undefined') return;
  const all = Array.from(document.querySelectorAll<HTMLElement>('[aria-live], [role="status"], [role="alert"]'));
  for (const el of all) {
    if (el.id === LIVE_REGION_ID) continue;
    if (el.getAttribute('aria-live') === 'off') continue;
    el.setAttribute('aria-live', 'off');
    if (el.getAttribute('role') === 'status' || el.getAttribute('role') === 'alert') el.removeAttribute('role');
  }
}

export function focusElement(el: HTMLElement | null | undefined): void {
  if (!el || !el.isConnected || typeof el.focus !== 'function') return;
  try {
    el.focus({ preventScroll: true });
  } catch {
    /* Focus is best effort. */
  }
}

export function isVisible(el: HTMLElement): boolean {
  return !el.hidden && el.getAttribute('aria-hidden') !== 'true' && !el.closest('[hidden]') && !el.closest('[aria-hidden="true"]');
}

export function getFocusable(root: HTMLElement): HTMLElement[] {
  const sel =
    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  return Array.from(root.querySelectorAll<HTMLElement>(sel)).filter(
    (el) =>
      isVisible(el) &&
      el.getAttribute('aria-hidden') !== 'true' &&
      el.tabIndex >= 0 &&
      !el.closest('[aria-hidden="true"]') &&
      (el.offsetParent !== null || el.getClientRects().length > 0),
  );
}

/** Trap Tab inside one visible sheet. */
export function trapFocus(container: HTMLElement, e: KeyboardEvent): void {
  if (e.key !== 'Tab') return;
  const items = getFocusable(container);
  if (items.length === 0) {
    e.preventDefault();
    return;
  }
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement as HTMLElement | null;
  if (e.shiftKey) {
    if (!active || active === first || !container.contains(active) || active === container) {
      e.preventDefault();
      last.focus();
    }
  } else if (!active || active === last || !container.contains(active) || active === container) {
    e.preventDefault();
    first.focus();
  }
}

let lastOpener: HTMLElement | null = null;
let installed = false;

export function getLastOpener(): HTMLElement | null {
  return lastOpener && lastOpener.isConnected ? lastOpener : null;
}

/** Capture the control that opened a sheet/screen, before click handlers blur it. */
/** PASS J: scoped Backup status lines keep their own polite live region while Settings is open. */
export function restoreScopedLiveRegions(): void {
  if (typeof document === 'undefined') return;
  for (const id of ['set-import-status', 'backup-preview-error', 'set-backup-loaded']) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.setAttribute('aria-atomic', 'true');
  }
}

export function installA11yRuntime(): void {
  if (typeof document === 'undefined' || installed) return;
  installed = true;
  consolidateLiveRegions();
  document.addEventListener(
    'click',
    (e) => {
      const target = e.target as Element | null;
      const control = target?.closest<HTMLElement>('button, a[href], [role="button"], input');
      if (control && !control.closest('#sr-live')) lastOpener = control;
    },
    { capture: true },
  );
  document.addEventListener(
    'pointerdown',
    (e) => {
      const target = e.target as Element | null;
      const control = target?.closest<HTMLElement>('button, a[href], [role="button"], input');
      if (control) lastOpener = control;
    },
    { capture: true },
  );
}

/** ARIA-disabled controls stay focusable for screen readers and ignore activation. */
export function setDisabled(el: HTMLElement, disabled: boolean): void {
  if (disabled) {
    el.setAttribute('aria-disabled', 'true');
    el.setAttribute('data-a11y-disabled', 'true');
  } else {
    el.removeAttribute('aria-disabled');
    el.removeAttribute('data-a11y-disabled');
  }
  if (el instanceof HTMLButtonElement) el.disabled = false;
}

export function isAriaDisabled(el: Element | null): boolean {
  return Boolean(el && el.closest('[aria-disabled="true"]'));
}
