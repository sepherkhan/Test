import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  INSTALL_HINT_KEY,
  initInstallHint,
  isIOSSafari,
  isStandaloneMode,
  shouldShowInstallHint,
} from '../src/pwa/installHint';
import { setLang } from '../src/i18n';

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPAD_SAFARI =
  'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPADOS_DESKTOP_SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';
const DESKTOP_SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';
const CHROME_IOS =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.108 Mobile/15E148 Safari/604.1';
const FIREFOX_IOS =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/127.0 Mobile/15E148 Safari/605.1.15';
const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';

function setNavigator(props: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(props)) {
    Object.defineProperty(window.navigator, key, { value, configurable: true });
  }
}

function mockMatchMedia(matches: Record<string, boolean> = {}): void {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches: Boolean(matches[query]),
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );
}

function setSafariIPhone(): void {
  setNavigator({
    userAgent: IPHONE_SAFARI,
    platform: 'iPhone',
    maxTouchPoints: 5,
    standalone: false,
  });
  mockMatchMedia();
}

describe('iOS install hint detection', () => {
  it('matches Safari on iPhone and iPad only', () => {
    expect(isIOSSafari(IPHONE_SAFARI)).toBe(true);
    expect(isIOSSafari(IPAD_SAFARI)).toBe(true);
    // iPadOS 13+ can report a desktop Mac user agent with touch points.
    expect(isIOSSafari(IPADOS_DESKTOP_SAFARI, 5, 'MacIntel')).toBe(true);
    expect(isIOSSafari(DESKTOP_SAFARI, 0, 'MacIntel')).toBe(false);
    expect(isIOSSafari(CHROME_IOS)).toBe(false);
    expect(isIOSSafari(FIREFOX_IOS)).toBe(false);
    expect(isIOSSafari(ANDROID_CHROME, 5, 'Linux armv81')).toBe(false);
    expect(isIOSSafari(IPHONE_SAFARI.replace('Safari/604.1', 'Instagram 300.0'))).toBe(false);
  });

  it('recognises standalone mode from iOS navigator or display-mode', () => {
    expect(
      isStandaloneMode({ navigator: { userAgent: IPHONE_SAFARI, standalone: true } }),
    ).toBe(true);
    expect(
      isStandaloneMode({
        navigator: { userAgent: IPHONE_SAFARI, standalone: false },
        matchMedia: (query) => ({ matches: query === '(display-mode: standalone)' }),
      }),
    ).toBe(true);
    expect(
      isStandaloneMode({
        navigator: { userAgent: IPHONE_SAFARI, standalone: false },
        matchMedia: () => ({ matches: false }),
      }),
    ).toBe(false);
  });
});

describe('iOS install hint behavior', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="app" data-state="menu"></div>';
    window.localStorage.clear();
    setSafariIPhone();
  });

  afterEach(() => {
    document.body.innerHTML = '';
    window.localStorage.clear();
  });

  it('shows once on first iPhone Safari visit, in English and Chinese, then remembers', () => {
    expect(shouldShowInstallHint()).toBe(true);

    initInstallHint({ delayMs: 0 });
    const hint = document.getElementById('install-hint');
    expect(hint).not.toBeNull();
    expect(hint?.hidden).toBe(false);
    expect(hint?.textContent).toContain('Add to Home Screen');
    expect(hint?.textContent).toContain('添加到主屏幕');
    expect(hint?.textContent).toContain('Tap Share, then Add to Home Screen.');
    expect(hint?.textContent).toContain('分享');
    expect(window.localStorage.getItem(INSTALL_HINT_KEY)).toBe('1');

    const close = document.getElementById('install-hint-close') as HTMLButtonElement;
    expect(close.getAttribute('aria-label')).toBe('Dismiss');
    expect(close.getAttribute('aria-label')).not.toContain('关闭');
    setLang('zh');
    try {
      expect(hint?.getAttribute('aria-label')).toBe('添加到主屏幕');
      expect(close.getAttribute('aria-label')).toBe('关闭');
      expect(close.getAttribute('aria-label')).not.toContain('Dismiss');
    } finally {
      setLang('en');
    }
    close.click();
    expect(hint?.hidden).toBe(true);

    // A later visit removes the old DOM (like a reload) and must not show again.
    document.body.innerHTML = '<div id="app" data-state="menu"></div>';
    initInstallHint({ delayMs: 0 });
    expect(document.getElementById('install-hint')).toBeNull();
    expect(shouldShowInstallHint()).toBe(false);
  });

  it('does not show in standalone mode, on desktop, or in other browser engines', () => {
    setNavigator({ standalone: true });
    initInstallHint({ delayMs: 0 });
    expect(document.getElementById('install-hint')).toBeNull();

    setSafariIPhone();
    mockMatchMedia({ '(display-mode: standalone)': true });
    initInstallHint({ delayMs: 0 });
    expect(document.getElementById('install-hint')).toBeNull();

    mockMatchMedia();
    setNavigator({ userAgent: DESKTOP_SAFARI, platform: 'MacIntel', maxTouchPoints: 0 });
    initInstallHint({ delayMs: 0 });
    expect(document.getElementById('install-hint')).toBeNull();

    setNavigator({ userAgent: CHROME_IOS, platform: 'iPhone', maxTouchPoints: 5 });
    initInstallHint({ delayMs: 0 });
    expect(document.getElementById('install-hint')).toBeNull();
  });

  it('hides itself if the player leaves the menu before dismissing', async () => {
    initInstallHint({ delayMs: 0 });
    const hint = document.getElementById('install-hint');
    expect(hint?.hidden).toBe(false);
    const app = document.getElementById('app')!;
    app.setAttribute('data-state', 'playing');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(hint?.hidden).toBe(true);
  });
});
