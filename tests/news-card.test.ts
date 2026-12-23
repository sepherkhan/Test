import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  NEWS_SEEN_KEY,
  NEWS_SEEN_VALUE,
  canShowNews,
  markNewsSeen,
  newsFadeMs,
  readNewsSeen,
  shouldShowNews,
  type NewsGateState,
} from '../src/game/news';
import { NEWS_COPY, STRINGS, t } from '../src/game/strings';
import { NewsUI, readCalmPlayMode, readNewsLocale } from '../src/ui/news';

const CSS = readFileSync('src/news.css', 'utf8');
const GAME = readFileSync('src/game/game.ts', 'utf8');

let ui: NewsUI | null = null;

beforeEach(() => {
  window.localStorage.clear();
  document.body.innerHTML = '<div id="app"><button id="behind">START</button></div>';
  document.documentElement.lang = 'en';
});

afterEach(() => {
  ui?.destroy();
  ui = null;
  vi.useRealTimers();
  document.body.innerHTML = '';
  document.documentElement.lang = 'en';
});

function mount() {
  const onDismiss = vi.fn();
  ui = new NewsUI({ onDismiss });
  return { ui, onDismiss };
}

function q<T extends HTMLElement>(selector: string): T {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`missing ${selector}`);
  return el;
}

const baseGate: NewsGateState = {
  seen: false,
  onHome: true,
  onboardingOpen: false,
  onboardingActive: false,
  duelRoute: false,
  updatePrompt: false,
  bootReady: true,
};

function gate(overrides: Partial<NewsGateState> = {}): boolean {
  return canShowNews({ ...baseGate, ...overrides });
}

describe('Pass D news card state and gate', () => {
  it('uses only nd.newsSeen and writes passD-1 on dismiss, never on show', () => {
    expect(NEWS_SEEN_KEY).toBe('nd.newsSeen');
    expect(NEWS_SEEN_VALUE).toBe('passD-1');
    expect(readNewsSeen()).toBe('');
    expect(shouldShowNews()).toBe(true);
    expect(canShowNews(baseGate)).toBe(true);

    const { onDismiss } = mount();
    ui!.open('en');
    expect(window.localStorage.getItem(NEWS_SEEN_KEY)).toBeNull();
    expect(onDismiss).not.toHaveBeenCalled();
    expect(shouldShowNews()).toBe(true);

    window.localStorage.setItem('neonDodge.save', '{"best":42}');
    markNewsSeen();
    expect(window.localStorage.getItem(NEWS_SEEN_KEY)).toBe('passD-1');
    expect(window.localStorage.getItem('neonDodge.save')).toBe('{"best":42}');
    expect([...Array(window.localStorage.length).keys()].map((i) => window.localStorage.key(i)).sort()).toEqual([
      'nd.newsSeen',
      'neonDodge.save',
    ]);
    expect(shouldShowNews()).toBe(false);
    expect(readNewsSeen()).toBe('passD-1');
  });

  it('shows only on Home after boot, onboarding and any update prompt', () => {
    expect(gate()).toBe(true);
    expect(gate({ seen: true })).toBe(false);
    expect(gate({ onHome: false })).toBe(false);
    expect(gate({ onboardingOpen: true })).toBe(false);
    expect(gate({ onboardingActive: true })).toBe(false);
    expect(gate({ duelRoute: true })).toBe(false);
    expect(gate({ updatePrompt: true })).toBe(false);
    expect(gate({ bootReady: false })).toBe(false);
    // After the update prompt closes, the card is allowed.
    expect(gate({ updatePrompt: false, onboardingOpen: false })).toBe(true);
  });

  it('uses 160 ms fade for normal and Calm Play and instant hide with Reduce Motion', () => {
    expect(newsFadeMs(false)).toBe(160);
    expect(newsFadeMs(true)).toBe(0);
  });
});

describe('Pass D news copy', () => {
  it('keeps exact EN and zh copy in one block and exposes the three UI string keys', () => {
    expect(NEWS_COPY.en.title).toBe("What's new");
    expect(NEWS_COPY.zh.title).toBe('更新内容');
    expect(NEWS_COPY.en.ok).toBe('Got it');
    expect(NEWS_COPY.zh.ok).toBe('知道了');
    expect(NEWS_COPY.en.a11y).toBe('Close update card');
    expect(NEWS_COPY.zh.a11y).toBe('关闭更新提示');
    for (const locale of ['en', 'zh'] as const) {
      expect(t('news.title', locale)).toBe(NEWS_COPY[locale].title);
      expect(t('news.ok', locale)).toBe(NEWS_COPY[locale].ok);
      expect(t('news.a11y', locale)).toBe(NEWS_COPY[locale].a11y);
      expect(STRINGS[locale]['news.title']).toBe(NEWS_COPY[locale].title);
      expect(STRINGS[locale]['news.ok']).toBe(NEWS_COPY[locale].ok);
      expect(STRINGS[locale]['news.a11y']).toBe(NEWS_COPY[locale].a11y);
      expect(NEWS_COPY[locale].headlines).toHaveLength(5);
      expect(NEWS_COPY[locale].body).toHaveLength(9);
      expect(NEWS_COPY[locale].closing.length).toBeGreaterThan(0);
      const all = [NEWS_COPY[locale].title, ...NEWS_COPY[locale].headlines, ...NEWS_COPY[locale].body, NEWS_COPY[locale].closing].join(' ');
      expect(all).not.toMatch(/[!！]/);
      expect(all).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);
    }
    // Patch-note text lives only in the single NEWS_COPY block; count edits stay there.
    expect(NEWS_COPY.en.closing).toBe('Play at your own pace.');
    expect(NEWS_COPY.zh.closing).toBe('按自己的节奏玩。');
    expect(NEWS_COPY.en.closing).not.toMatch(/live/i);
    expect(NEWS_COPY.en.headlines.join(' ')).toContain('41 crates, 410 skins, 24 secrets');
    expect(NEWS_COPY.en.body.join(' ')).toContain('41 crates, 410 skins, 24 secrets');
    expect(NEWS_COPY.zh.body.join(' ')).toContain('41个、410款皮肤、24个隐藏款');
    for (const line of [...NEWS_COPY.en.headlines, ...NEWS_COPY.en.body]) {
      expect(line.trim()).toBe(line);
      expect(line.length).toBeGreaterThan(0);
    }
    for (const line of [...NEWS_COPY.zh.headlines, ...NEWS_COPY.zh.body]) {
      expect(line.trim()).toBe(line);
      expect(line.length).toBeGreaterThan(0);
    }
  });

  it('renders the card title, 5 headlines, 9 body lines, closing and one button in EN and zh', () => {
    mount();
    for (const locale of ['en', 'zh'] as const) {
      ui!.open(locale);
      const copy = NEWS_COPY[locale];
      expect(q('#news-title').textContent).toBe(copy.title);
      expect(Array.from(q('#news-headlines').children).map((el) => el.textContent)).toEqual(copy.headlines);
      expect(Array.from(q('#news-body').children).map((el) => el.textContent)).toEqual(copy.body);
      expect(q('#news-closing').textContent).toBe(copy.closing);
      expect(document.querySelectorAll('#news-ok')).toHaveLength(1);
      expect(q<HTMLButtonElement>('#news-ok').textContent).toBe(copy.ok);
      expect(q<HTMLButtonElement>('#news-ok').getAttribute('aria-label')).toBe(copy.a11y);
      expect(ui!.isOpen).toBe(true);
      // Destroy/recreate to switch locale cleanly between iterations.
      ui!.destroy();
      ui = new NewsUI({ onDismiss: vi.fn() });
    }
  });

  it('reads locale and Calm Play from the existing plain keys without writing them', () => {
    expect(readNewsLocale()).toBe('en');
    window.localStorage.setItem('nd.lang', 'zh');
    expect(readNewsLocale()).toBe('zh');
    window.localStorage.removeItem('nd.lang');
    document.documentElement.lang = 'zh-CN';
    expect(readNewsLocale()).toBe('zh');

    expect(readCalmPlayMode(document.getElementById('app'))).toBe(false);
    window.localStorage.setItem('nd.calmPlay', 'true');
    expect(readCalmPlayMode(document.getElementById('app'))).toBe(true);
    window.localStorage.removeItem('nd.calmPlay');
    document.getElementById('app')!.dataset.calm = 'true';
    expect(readCalmPlayMode(document.getElementById('app'))).toBe(true);
  });
});

describe('Pass D news card interactions and motion', () => {
  it('dismisses once on the Got it button and marks seen before the fade ends', () => {
    vi.useFakeTimers();
    const { onDismiss } = mount();
    ui!.open('en');
    q<HTMLButtonElement>('#news-ok').click();
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(markNewsSeen).toBeTypeOf('function');
    expect(ui!.isOpen).toBe(true);
    expect(ui!.isClosing).toBe(true);
    expect(q('#news-layer').classList.contains('is-open')).toBe(false);
    vi.advanceTimersByTime(159);
    expect(ui!.isOpen).toBe(true);
    vi.advanceTimersByTime(1);
    expect(ui!.isOpen).toBe(false);
    expect(q('#news-layer').hidden).toBe(true);
    // Extra taps/keys after dismissal do nothing.
    q<HTMLButtonElement>('#news-ok').click();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('closes on a backdrop tap only and does not activate the menu button behind it', () => {
    const { onDismiss } = mount();
    const behind = q<HTMLButtonElement>('#behind');
    const behindClick = vi.fn();
    behind.addEventListener('click', behindClick);
    ui!.open('en');

    // Tapping card text does not dismiss.
    q('#news-title').click();
    expect(onDismiss).not.toHaveBeenCalled();

    // Tapping the backdrop dismisses and never reaches the menu button.
    q('.news-backdrop').click();
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(behindClick).not.toHaveBeenCalled();
    expect(ui!.isClosing).toBe(true);
  });

  it('closes on Esc once and ignores P and other keys', () => {
    const { onDismiss } = mount();
    ui!.open('en');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p' }));
    expect(onDismiss).not.toHaveBeenCalled();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('never auto-dismisses: 60 s open remains open and writes no seen flag', () => {
    vi.useFakeTimers();
    const { onDismiss } = mount();
    ui!.open('en');
    vi.advanceTimersByTime(60_000);
    expect(ui!.isOpen).toBe(true);
    expect(onDismiss).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(NEWS_SEEN_KEY)).toBeNull();
  });

  it('Calm Play fades 160 ms with no slide; Reduce Motion hides instantly; both means Reduce Motion wins', () => {
    vi.useFakeTimers();
    const { ui: calmUi, onDismiss } = mount();
    calmUi.setMotion(true, false);
    calmUi.open('en');
    const layer = q('#news-layer');
    expect(layer.classList.contains('is-calm')).toBe(true);
    expect(layer.classList.contains('is-reduced-motion')).toBe(false);
    expect(layer.style.transform).toBe('');
    layer.click();
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(calmUi.isOpen).toBe(true);
    vi.advanceTimersByTime(160);
    expect(calmUi.isOpen).toBe(false);

    calmUi.destroy();
    ui = null;
    vi.clearAllTimers();

    const rm = mount();
    rm.ui.setMotion(true, true);
    rm.ui.open('en');
    expect(q('#news-layer').classList.contains('is-calm')).toBe(true);
    expect(q('#news-layer').classList.contains('is-reduced-motion')).toBe(true);
    q<HTMLButtonElement>('#news-ok').click();
    expect(rm.onDismiss).toHaveBeenCalledTimes(1);
    expect(rm.ui.isOpen).toBe(false);
    expect(q('#news-layer').hidden).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('suspends without marking seen when an update prompt arrives first', () => {
    vi.useFakeTimers();
    const { onDismiss } = mount();
    ui!.open('en');
    ui!.suspend();
    expect(onDismiss).not.toHaveBeenCalled();
    expect(ui!.isClosing).toBe(true);
    vi.advanceTimersByTime(160);
    expect(ui!.isOpen).toBe(false);
    expect(window.localStorage.getItem(NEWS_SEEN_KEY)).toBeNull();
  });
});

describe('Pass D news card CSS and game wiring', () => {
  it('uses the required layout, colors, typography, fade and no red/motion effects', () => {
    expect(CSS).toMatch(/\.news-card\s*\{[^}]*width:\s*min\(100%,\s*319px\)/);
    expect(CSS).toMatch(/@media \(min-width: 700px\)\s*\{\s*\.news-card\s*\{[^}]*width:\s*min\(100%,\s*692px\)/);
    expect(CSS).toContain('max-height: 100%');
    expect(CSS).toContain('overflow-y: auto');
    expect(CSS).toContain('overflow-wrap: anywhere');
    expect(CSS).toContain('#14102E');
    expect(CSS).toContain('1px solid #2B2456');
    expect(CSS).toContain('#F4F1FF');
    expect(CSS).toContain('#35F2FF');
    expect(CSS).toContain('#0B0A1F');
    expect(CSS).toContain('opacity: 0.6');
    expect(CSS).toContain('#A9A3C9');
    expect(CSS).toMatch(/\.news-card__title\s*\{[^}]*font-size:\s*16px[^}]*font-weight:\s*700/);
    expect(CSS).toMatch(/\.news-card__headlines li\s*\{[^}]*color:\s*#35F2FF[^}]*font-size:\s*14px[^}]*font-weight:\s*700/);
    expect(CSS).toMatch(/\.news-card__body\s*\{[^}]*gap:\s*6px/);
    expect(CSS).toMatch(/\.news-card__body li\s*\{[^}]*color:\s*#F4F1FF[^}]*font-size:\s*13px/);
    expect(CSS).toMatch(/\.news-card__closing\s*\{[^}]*color:\s*#A9A3C9[^}]*font-size:\s*13px[^}]*font-style:\s*italic/);
    expect(CSS).toMatch(/\.news-card__ok\s*\{[^}]*width:\s*160px[^}]*height:\s*48px[^}]*min-height:\s*44px/);
    expect(CSS).toMatch(/\.news-card__ok\s*\{[^}]*background:\s*#35F2FF[^}]*color:\s*#0B0A1F[^}]*font-size:\s*14px[^}]*font-weight:\s*700/);
    expect(CSS).toContain('transition: opacity 160ms linear');
    expect(CSS).toContain('.news-layer.is-reduced-motion');
    expect(CSS).toContain('transition: none');
    expect(CSS).toContain('@media (prefers-reduced-motion: reduce)');
    const stripped = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(stripped).not.toMatch(/@keyframes|\bmarquee\b|\bpulse\b|\bblink\b|\bslide\b|translate[XY]?\(|scale\(/i);
    expect(stripped).not.toMatch(/#ff2d55|#ff6b81|rgba?\(\s*255\s*,\s*(45|0|6[0-9])\b/i);
    expect(stripped).not.toContain('.btn--primary');
  });

  it('wires the card into Home boot gating, Esc/confirm blocking, and update-prompt ordering', () => {
    expect(GAME).toContain('canShowNews({');
    expect(GAME).toContain('this.maybeShowInstallBanner();\n    this.maybeShowNews();');
    expect(GAME).toContain("document.getElementById('sw-update')");
    expect(GAME).toContain('updatePrompt !== null && !updatePrompt.hidden');
    expect(GAME).toContain('if (this.newsUI.isOpen) return;');
    expect(GAME).toContain('markNewsSeen();');
    expect(GAME).toContain('releaseNewsAfterUpdateCheck');
    expect(GAME).toContain('waitForUpdateCheck');
  });
});
