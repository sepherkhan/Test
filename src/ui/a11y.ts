/**
 * PASS I: shared screen-reader helpers.
 * One polite live region; focus trap for open sheets; opener memory; labels.
 * No storage keys, no network, no timers that change gameplay.
 */
import { formatString, t, type Locale } from '../game/strings';

export const LIVE_REGION_ID = 'sr-live';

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
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Tab') return;
      const modal = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]'))
        .filter((el) => isVisible(el))
        .pop();
      if (!modal) return;
      trapFocus(modal, e);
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
