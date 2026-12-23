/**
 * Small, calm "Add to Home Screen" hint for Safari on iPhone and iPad.
 *
 * Shown once on the first visit to the menu, then remembered in localStorage.
 * Never shown when the game already runs from the home screen (standalone).
 */

import { getLang } from '../i18n';

export const INSTALL_HINT_KEY = 'neonDodge.installHint.v1';

export interface InstallHintNavigator {
  userAgent: string;
  maxTouchPoints?: number;
  platform?: string;
  standalone?: boolean;
}

export interface InstallHintWindow {
  navigator: InstallHintNavigator;
  localStorage?: Pick<Storage, 'getItem' | 'setItem'>;
  matchMedia?: (query: string) => { matches: boolean };
  setTimeout?: (handler: () => void, timeout?: number) => unknown;
}

/** iOS device check, including iPadOS which reports a desktop Mac user agent. */
function isIOSDevice(ua: string, platform: string, maxTouchPoints: number): boolean {
  if (/iPad|iPhone|iPod/i.test(ua)) return true;
  return platform === 'MacIntel' && maxTouchPoints > 1;
}

/** Safari on iOS only. Chrome, Firefox, Edge, Opera and in-app browsers are excluded. */
export function isIOSSafari(
  ua: string,
  maxTouchPoints = 0,
  platform = '',
): boolean {
  if (!isIOSDevice(ua, platform, maxTouchPoints)) return false;
  if (!/Safari\//.test(ua)) return false;
  return !/(CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|GSA|YaBrowser|MicroMessenger|FBAN|FBAV|Instagram|Line\/)/i.test(
    ua,
  );
}

export function isStandaloneMode(win: Pick<InstallHintWindow, 'navigator' | 'matchMedia'> = window): boolean {
  try {
    if (win.navigator.standalone === true) return true;
    if (typeof win.matchMedia === 'function') {
      if (win.matchMedia('(display-mode: standalone)').matches) return true;
      if (win.matchMedia('(display-mode: fullscreen)').matches) return true;
    }
  } catch {
    /* ignore and treat as browser mode */
  }
  return false;
}

function hintSeen(win: InstallHintWindow): boolean {
  try {
    return win.localStorage?.getItem(INSTALL_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

function markHintSeen(win: InstallHintWindow): void {
  try {
    win.localStorage?.setItem(INSTALL_HINT_KEY, '1');
  } catch {
    /* storage blocked: the hint may show once per visit, never break the game */
  }
}

export function shouldShowInstallHint(win: InstallHintWindow = window): boolean {
  const nav = win.navigator;
  if (!isIOSSafari(nav.userAgent, nav.maxTouchPoints ?? 0, nav.platform ?? '')) return false;
  if (isStandaloneMode(win)) return false;
  return !hintSeen(win);
}

export interface InitInstallHintOptions {
  doc?: Document;
  win?: Window;
  /** Delay before the hint fades in, in ms. 0 shows immediately. */
  delayMs?: number;
}

/**
 * Show the hint on the first iOS Safari visit and remember it.
 * The hint is also hidden as soon as the menu is left, so it never covers play.
 */
export function initInstallHint(options: InitInstallHintOptions = {}): void {
  const doc = options.doc ?? document;
  const win = (options.win ?? window) as unknown as InstallHintWindow & Window;
  if (!shouldShowInstallHint(win)) return;
  if (doc.getElementById('install-hint')) return;

  markHintSeen(win);

  const el = doc.createElement('div');
  el.id = 'install-hint';
  el.className = 'install-hint';
  el.setAttribute('role', 'note');
  el.setAttribute('aria-label', 'Add to Home Screen');
  el.hidden = true;
  el.innerHTML = `
    <span class="install-hint__icon" aria-hidden="true">
      <svg viewBox="0 0 24 24"><path d="M12 15V4m0 0L8 8m4-4 4 4M6 12v6a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-6" /></svg>
    </span>
    <span class="install-hint__copy">
      <b class="install-hint__title"><span class="install-hint__en">Add to Home Screen</span> · <span class="install-hint__zh" lang="zh-CN">添加到主屏幕</span></b>
      <span class="install-hint__line install-hint__line--en">Tap Share, then Add to Home Screen.</span>
      <span class="install-hint__line install-hint__line--zh" lang="zh-CN">点“分享”，再点“添加到主屏幕”。</span>
    </span>
    <button id="install-hint-close" class="install-hint__close" type="button" aria-label="Dismiss">
      <span aria-hidden="true">×</span>
    </button>
  `;

  const hide = () => {
    el.classList.remove('is-show');
    el.hidden = true;
  };

  const close = el.querySelector<HTMLButtonElement>('#install-hint-close');
  const applyLanguage = () => {
    const zh = getLang() === 'zh';
    el.setAttribute('aria-label', zh ? '添加到主屏幕' : 'Add to Home Screen');
    close?.setAttribute('aria-label', zh ? '关闭' : 'Dismiss');
  };
  applyLanguage();
  const events = win as unknown as Pick<Window, 'addEventListener'>;
  if (typeof events.addEventListener === 'function') events.addEventListener('nd-langchange', applyLanguage);
  close?.addEventListener('click', () => {
    hide();
    markHintSeen(win);
  });

  doc.body.appendChild(el);

  const show = () => {
    const app = doc.getElementById('app');
    if (app && app.getAttribute('data-state') !== 'menu') return;
    el.hidden = false;
    // Next frame: let the muted fade-in start calmly.
    const reveal = () => el.classList.add('is-show');
    if (typeof win.requestAnimationFrame === 'function') win.requestAnimationFrame(reveal);
    else reveal();
  };

  const delay = options.delayMs ?? 700;
  if (delay <= 0) show();
  else if (typeof win.setTimeout === 'function') win.setTimeout(show, delay);
  else show();

  const app = doc.getElementById('app');
  if (app && typeof MutationObserver !== 'undefined') {
    const observer = new MutationObserver(() => {
      if (app.getAttribute('data-state') !== 'menu') hide();
    });
    observer.observe(app, { attributes: true, attributeFilter: ['data-state'] });
  }
}
