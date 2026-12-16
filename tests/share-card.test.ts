import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  cleanShareUsername,
  renderShareCard,
  resolveShareCard,
  SHARE_SIZES,
} from '../src/share/shareCard';
import {
  resolveShareLocale,
  shareLine,
  SHARE_STRINGS,
  shareT,
} from '../src/share/shareStrings';
import { SHARE_SITE, SHARE_URL, SHARE_TITLE } from '../src/share/shareConfig';
import {
  canShareFile,
  copyShareLink,
  dataUrlToBlob,
  makeShareFile,
  shareImageFile,
} from '../src/share/shareActions';
import { SharePreviewUI } from '../src/share/sharePreview';

const ROOT = process.cwd();
const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=';

interface MockContext {
  ops: string[];
  fillTexts: Array<{ text: string; x: number; y: number }>;
}

function createMockContext(): MockContext & Record<string, unknown> {
  const ops: string[] = [];
  const fillTexts: Array<{ text: string; x: number; y: number }> = [];
  const gradient = () => ({ addColorStop: () => {} });
  const noop = () => {
    ops.push('noop');
  };
  const ctx: MockContext & Record<string, unknown> = {
    ops,
    fillTexts,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'round',
    lineJoin: 'round',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    lineDashOffset: 0,
    font: '',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    shadowColor: '',
    shadowBlur: 0,
    save: () => ops.push('save'),
    restore: () => ops.push('restore'),
    translate: (...args: unknown[]) => ops.push(`translate:${args.length}`),
    rotate: () => ops.push('rotate'),
    scale: () => ops.push('scale'),
    beginPath: () => ops.push('beginPath'),
    closePath: () => ops.push('closePath'),
    moveTo: () => ops.push('moveTo'),
    lineTo: () => ops.push('lineTo'),
    arc: () => ops.push('arc'),
    arcTo: () => ops.push('arcTo'),
    ellipse: () => ops.push('ellipse'),
    quadraticCurveTo: () => ops.push('quadraticCurveTo'),
    bezierCurveTo: () => ops.push('bezierCurveTo'),
    rect: () => ops.push('rect'),
    fill: () => ops.push('fill'),
    stroke: () => ops.push('stroke'),
    fillRect: () => ops.push('fillRect'),
    strokeRect: () => ops.push('strokeRect'),
    clearRect: () => ops.push('clearRect'),
    clip: () => ops.push('clip'),
    drawImage: () => ops.push('drawImage'),
    createLinearGradient: gradient,
    createRadialGradient: gradient,
    createPattern: () => null,
    setLineDash: () => {},
    getLineDash: () => [],
    setTransform: () => {},
    resetTransform: () => {},
    measureText: (text: string) => ({ width: Array.from(String(text)).length * 12 }),
    fillText: (text: string, x: number, y: number) => {
      ops.push('fillText');
      fillTexts.push({ text: String(text), x, y });
    },
    strokeText: () => ops.push('strokeText'),
    roundRect: noop,
    isPointInPath: () => false,
  };
  return ctx;
}

let ctx: MockContext & Record<string, unknown>;
let canvasSizes: Array<{ width: number; height: number }> = [];
let activeUI: SharePreviewUI | null = null;
let navRestore: Array<[string, PropertyDescriptor | undefined]> = [];
let docRestore: Array<[string, PropertyDescriptor | undefined]> = [];

function setNavigator(props: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(props)) {
    if (!navRestore.some(([k]) => k === key)) {
      navRestore.push([key, Object.getOwnPropertyDescriptor(window.navigator, key)]);
    }
    Object.defineProperty(window.navigator, key, { value, configurable: true, writable: true });
  }
}

function setDocumentProp(key: string, value: unknown): void {
  if (!docRestore.some(([k]) => k === key)) {
    docRestore.push([key, Object.getOwnPropertyDescriptor(document, key)]);
  }
  Object.defineProperty(document, key, { value, configurable: true, writable: true });
}

function restoreOverrides(): void {
  for (const [key, desc] of navRestore) {
    if (desc) Object.defineProperty(window.navigator, key, desc);
    else {
      try {
        delete (window.navigator as unknown as Record<string, unknown>)[key];
      } catch {
        /* ignore */
      }
    }
  }
  navRestore = [];
  for (const [key, desc] of docRestore) {
    if (desc) Object.defineProperty(document, key, desc);
    else {
      try {
        delete (document as unknown as Record<string, unknown>)[key];
      } catch {
        /* ignore */
      }
    }
  }
  docRestore = [];
}

async function flushAsync(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

function openUI(data: Parameters<SharePreviewUI['open']>[0]): SharePreviewUI {
  activeUI = new SharePreviewUI();
  activeUI.open(data);
  return activeUI;
}

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id}`);
  return el as T;
}

beforeEach(() => {
  document.body.innerHTML = '';
  window.localStorage.clear();
  ctx = createMockContext();
  canvasSizes = [];
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    canvasSizes.push({ width: this.width, height: this.height });
    return ctx as unknown as CanvasRenderingContext2D;
  } as unknown as typeof HTMLCanvasElement.prototype.getContext);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(TINY_PNG);
});

afterEach(() => {
  activeUI?.destroy();
  activeUI = null;
  document.body.innerHTML = '';
  restoreOverrides();
  vi.restoreAllMocks();
});

describe('share strings', () => {
  it('ships EN and simplified Chinese strings for every required key', () => {
    expect(SHARE_STRINGS.en['share.line']).toBe('My best score: {score}');
    expect(SHARE_STRINGS.zh['share.line']).toBe('我的最高分：{score}');
    const keys = [
      'share.title',
      'share.save',
      'share.share',
      'share.copyLink',
      'share.close',
      'share.line',
    ] as const;
    for (const locale of ['en', 'zh'] as const) {
      for (const key of keys) expect(SHARE_STRINGS[locale][key]).toBeTruthy();
    }
    expect(shareT('share.line', 'en', { score: 1234 })).toBe('My best score: 1234');
    expect(shareT('share.line', 'zh', { score: 1234 })).toBe('我的最高分：1234');
    expect(shareLine(12345, 'en')).toBe('My best score: 12,345');
    expect(shareLine(12345, 'zh')).toBe('我的最高分：12,345');
    expect(resolveShareLocale('zh-CN')).toBe('zh');
    expect(resolveShareLocale('zh-Hans')).toBe('zh');
    expect(resolveShareLocale('en-US')).toBe('en');
    expect(resolveShareLocale('fr-FR')).toBe('en');
  });
});

describe('share card renderer', () => {
  it('returns a PNG at 1080x1920 story size and 1200x630 chat size', () => {
    const story = renderShareCard({ skinId: 'ship-starhopper', score: 12345, level: 7 }, 'story');
    expect(story.format).toBe('story');
    expect(story.width).toBe(1080);
    expect(story.height).toBe(1920);
    expect(story.canvas.width).toBe(1080);
    expect(story.canvas.height).toBe(1920);
    expect(SHARE_SIZES.story).toEqual({ width: 1080, height: 1920 });
    expect(story.dataUrl).toBe(TINY_PNG);
    expect(story.dataUrl.startsWith('data:image/png')).toBe(true);
    expect(story.skinId).toBe('ship-starhopper');
    expect(story.username).toBe('');
    const storyTexts = ctx.fillTexts.map((entry) => entry.text);
    expect(storyTexts).toContain(SHARE_TITLE);
    expect(storyTexts).toContain('12,345');
    expect(storyTexts).toContain('LEVEL 7');
    expect(storyTexts).toContain(SHARE_SITE);
    expect(storyTexts).toContain('BEST SCORE');
    // Only title, best label, score, level badge and site URL are drawn.
    expect(storyTexts).toHaveLength(5);
    // The existing character drawing code ran on the offscreen canvas.
    expect(ctx.ops.filter((op) => op === 'fill').length).toBeGreaterThan(10);
    expect(ctx.ops).toContain('arc');

    ctx.fillTexts.length = 0;
    const chat = renderShareCard({ skinId: 'ship-starhopper', score: 999, level: 3 }, 'landscape');
    expect(chat.format).toBe('landscape');
    expect(chat.width).toBe(1200);
    expect(chat.height).toBe(630);
    expect(chat.canvas.width).toBe(1200);
    expect(chat.canvas.height).toBe(630);
    expect(SHARE_SIZES.landscape).toEqual({ width: 1200, height: 630 });
    expect(chat.dataUrl).toBe(TINY_PNG);
    expect(chat.skinId).toBe('ship-starhopper');
    const chatTexts = ctx.fillTexts.map((entry) => entry.text);
    expect(chatTexts).toContain(SHARE_TITLE);
    expect(chatTexts).toContain('999');
    expect(chatTexts).toContain('LEVEL 3');
    expect(chatTexts).toContain(SHARE_SITE);
    expect(canvasSizes).toEqual([
      { width: 1080, height: 1920 },
      { width: 1200, height: 630 },
    ]);
  });

  it('falls back to the starter skin when the skin id is missing or unknown', () => {
    const missing = renderShareCard({ score: 10, level: 2 }, 'story');
    expect(missing.skinId).toBe('ship-starhopper');
    expect(missing.dataUrl.startsWith('data:image/png')).toBe(true);

    const nullSkin = renderShareCard({ skinId: null, score: 10, level: 2 }, 'landscape');
    expect(nullSkin.skinId).toBe('ship-starhopper');

    const unknown = renderShareCard({ skinId: 'not-a-real-skin', score: 10, level: 2 }, 'landscape');
    expect(unknown.skinId).toBe('ship-starhopper');
    expect(resolveShareCard({ skinId: 'not-a-real-skin' }).skinId).toBe('ship-starhopper');
    expect(resolveShareCard(null).skinId).toBe('ship-starhopper');
  });

  it('draws the player name only when one is set and keeps card data sanitized', () => {
    const anon = renderShareCard(
      { skinId: 'ship-starhopper', score: -50, level: 0, username: '   ' },
      'story',
    );
    expect(anon.username).toBe('');
    expect(anon.score).toBe(0);
    expect(anon.level).toBe(1);
    const anonTexts = ctx.fillTexts.map((entry) => entry.text);
    expect(anonTexts).not.toContain('PLAYER');

    ctx.fillTexts.length = 0;
    const named = renderShareCard(
      { skinId: 'ship-starhopper', score: 42, level: 2, username: '  ACE_PILOT  ' },
      'story',
    );
    expect(named.username).toBe('ACE_PILOT');
    expect(ctx.fillTexts.map((entry) => entry.text)).toContain('ACE_PILOT');
    expect(cleanShareUsername('ABCDEFGHIJKLMNOP')).toBe('Player');
    expect(cleanShareUsername('fuck')).toBe('Player');
    expect(cleanShareUsername('bad\u0000name')).toBe('badname');
  });

  it('supports English and Chinese card labels', () => {
    renderShareCard({ skinId: 'ship-starhopper', score: 7, level: 4, locale: 'zh' }, 'story');
    const texts = ctx.fillTexts.map((entry) => entry.text);
    expect(texts).toContain('最高分');
    expect(texts).toContain('关卡 4');
    expect(texts).toContain(SHARE_TITLE);
    expect(texts).toContain(SHARE_SITE);
  });

  it('is calm: fixed reduced-motion art, no timers or animation loops in card/UI/CSS', () => {
    const cardSrc = readFileSync(path.join(ROOT, 'src/share/shareCard.ts'), 'utf8');
    const previewSrc = readFileSync(path.join(ROOT, 'src/share/sharePreview.ts'), 'utf8');
    const css = readFileSync(path.join(ROOT, 'src/share.css'), 'utf8');
    expect(cardSrc).toContain('reducedMotion: true');
    expect(cardSrc).not.toMatch(/requestAnimationFrame|setInterval|setTimeout/);
    expect(previewSrc).not.toMatch(/requestAnimationFrame|setInterval/);
    expect(cardSrc).not.toMatch(/@font-face|fonts\.googleapis|\.(png|jpe?g|webp|gif|svg)['"`]/);
    expect(css).not.toMatch(/@keyframes|animation-name|animation-duration|animation-iteration-count/);
    expect(css).toContain('prefers-reduced-motion: reduce');
    expect(css).toContain('-webkit-touch-callout: default');
    expect(css).toContain('max-width: 360px');
  });
});

describe('share actions', () => {
  it('copies the live game link with the clipboard API', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setNavigator({ clipboard: { writeText } });
    await expect(copyShareLink()).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith(SHARE_URL);
    expect(SHARE_URL).toContain(SHARE_SITE);
  });

  it('falls back to execCommand when the async clipboard is missing or rejects', async () => {
    setNavigator({ clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } });
    const execCommand = vi.fn().mockReturnValue(true);
    setDocumentProp('execCommand', execCommand);
    await expect(copyShareLink()).resolves.toBe(true);
    expect(execCommand).toHaveBeenCalledWith('copy');

    // No fallback available: reports false instead of throwing.
    setNavigator({ clipboard: undefined });
    setDocumentProp('execCommand', undefined);
    await expect(copyShareLink()).resolves.toBe(false);
  });

  it('decodes PNG data URLs into files and guards Web Share feature detection', () => {
    const file = makeShareFile({
      dataUrl: TINY_PNG,
      width: 1080,
      height: 1920,
      skinId: 'ship-starhopper',
    });
    expect(file).not.toBeNull();
    expect(file?.type).toBe('image/png');
    expect(file?.name).toBe('neon-dodge-ship-starhopper-1080x1920.png');
    expect(dataUrlToBlob(TINY_PNG).type).toBe('image/png');
    expect(() => dataUrlToBlob('not-a-data-url')).toThrow();

    setNavigator({ share: undefined, canShare: undefined });
    expect(canShareFile(file)).toBe(false);

    // Browsers without canShare cannot share files even if share() exists.
    setNavigator({ share: vi.fn(), canShare: undefined });
    expect(canShareFile(file)).toBe(false);

    // A throwing canShare must be treated as unavailable, never thrown.
    setNavigator({
      share: vi.fn(),
      canShare: () => {
        throw new Error('blocked');
      },
    });
    expect(canShareFile(file)).toBe(false);

    setNavigator({
      share: vi.fn().mockResolvedValue(undefined),
      canShare: vi.fn().mockReturnValue(true),
    });
    expect(canShareFile(file)).toBe(true);
  });

  it('reports shared, cancelled, failed and unsupported outcomes without throwing', async () => {
    const file = makeShareFile({ dataUrl: TINY_PNG, width: 1080, height: 1920, skinId: 'x' })!;
    setNavigator({ share: vi.fn().mockResolvedValue(undefined), canShare: () => true });
    await expect(shareImageFile(file, 'My best score: 1')).resolves.toBe('shared');

    setNavigator({
      share: vi.fn().mockRejectedValue(Object.assign(new Error('cancel'), { name: 'AbortError' })),
      canShare: () => true,
    });
    await expect(shareImageFile(file, 'My best score: 1')).resolves.toBe('cancelled');

    setNavigator({
      share: vi.fn().mockRejectedValue(new Error('nope')),
      canShare: () => true,
    });
    await expect(shareImageFile(file, 'My best score: 1')).resolves.toBe('failed');

    setNavigator({ share: undefined, canShare: undefined });
    await expect(shareImageFile(file, 'My best score: 1')).resolves.toBe('unsupported');
  });
});

describe('share preview UI', () => {
  it('opens from one tap with the image, score line, save, copy-link and no share button when unsupported', () => {
    setNavigator({ share: undefined, canShare: undefined });
    openUI({ skinId: 'ship-starhopper', score: 1234, level: 4, locale: 'en' });

    const root = byId('share-card');
    expect(root.hidden).toBe(false);
    expect(byId('share-title').textContent).toBe('SHARE CARD');
    expect(byId<HTMLButtonElement>('share-save').textContent).toBe('SAVE IMAGE');
    expect(byId<HTMLButtonElement>('share-copy').textContent).toBe('COPY LINK');
    expect(byId<HTMLButtonElement>('share-close').textContent).toBe('CLOSE');
    expect(byId('share-line').textContent).toBe('My best score: 1,234');
    expect(byId('share-url').textContent).toBe(SHARE_SITE);
    const image = byId<HTMLImageElement>('share-image');
    expect(image.hidden).toBe(false);
    expect(image.src).toBe(TINY_PNG);
    expect(image.alt).toContain('1,234');
    expect(byId<HTMLButtonElement>('share-share').hidden).toBe(true);
    expect(byId<HTMLButtonElement>('share-copy').hidden).toBe(false);

    // Story renders first; switching to chat renders the 1200x630 card.
    expect(canvasSizes).toEqual([{ width: 1080, height: 1920 }]);
    byId<HTMLButtonElement>('share-format-chat').click();
    expect(byId<HTMLButtonElement>('share-format-chat').getAttribute('aria-pressed')).toBe('true');
    expect(byId<HTMLButtonElement>('share-format-story').getAttribute('aria-pressed')).toBe('false');
    expect(canvasSizes).toContainEqual({ width: 1200, height: 630 });
    expect(image.src).toBe(TINY_PNG);
  });

  it('shows simplified Chinese strings when the locale is zh', () => {
    setNavigator({ share: undefined, canShare: undefined });
    openUI({ skinId: 'ship-starhopper', score: 88, level: 2, locale: 'zh' });
    expect(byId('share-title').textContent).toBe('分享卡片');
    expect(byId<HTMLButtonElement>('share-save').textContent).toBe('保存图片');
    expect(byId<HTMLButtonElement>('share-share').textContent).toBe('分享');
    expect(byId<HTMLButtonElement>('share-copy').textContent).toBe('复制链接');
    expect(byId<HTMLButtonElement>('share-close').textContent).toBe('关闭');
    expect(byId('share-line').textContent).toBe('我的最高分：88');
    expect(byId('share-format-story').textContent).toBe('竖版 9:16');
    expect(byId('share-format-chat').textContent).toBe('聊天 16:9');
  });

  it('copies the link from COPY LINK and shows visible copied / failed status', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setNavigator({ share: undefined, canShare: undefined, clipboard: { writeText } });
    openUI({ skinId: 'ship-starhopper', score: 500, level: 3, locale: 'en' });
    byId<HTMLButtonElement>('share-copy').click();
    await flushAsync();
    expect(writeText).toHaveBeenCalledWith(SHARE_URL);
    expect(byId('share-status').textContent).toBe('Link copied.');

    // Failure must be visible, with the URL still on screen to copy manually.
    setNavigator({ clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } });
    setDocumentProp('execCommand', () => false);
    byId<HTMLButtonElement>('share-copy').click();
    await flushAsync();
    expect(byId('share-status').textContent).toBe('Could not copy automatically. Copy the link shown below.');
    expect(byId('share-url').textContent).toBe(SHARE_SITE);
  });

  it('offers SHARE only with file-capable Web Share and reports every outcome', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const canShare = vi.fn().mockReturnValue(true);
    setNavigator({ share, canShare });
    openUI({ skinId: 'ship-starhopper', score: 4321, level: 5, locale: 'en' });
    const shareBtn = byId<HTMLButtonElement>('share-share');
    expect(shareBtn.hidden).toBe(false);
    shareBtn.click();
    await flushAsync();
    expect(share).toHaveBeenCalledTimes(1);
    const payload = share.mock.calls[0][0] as { files: File[]; title: string; text: string };
    expect(payload.title).toBe(SHARE_TITLE);
    expect(payload.text).toBe('My best score: 4,321');
    expect(payload.files).toHaveLength(1);
    expect(payload.files[0]).toBeInstanceOf(File);
    expect(payload.files[0].type).toBe('image/png');
    expect(payload.files[0].name).toBe('neon-dodge-ship-starhopper-1080x1920.png');
    expect(byId('share-status').textContent).toBe('Shared.');

    // Cancel is handled visibly and leaves the image + copy-link in place.
    setNavigator({
      share: vi.fn().mockRejectedValue(Object.assign(new Error('cancel'), { name: 'AbortError' })),
      canShare: () => true,
    });
    byId<HTMLButtonElement>('share-share').click();
    await flushAsync();
    expect(byId('share-status').textContent).toBe('Share cancelled. The image is still here to save.');
    expect(byId<HTMLImageElement>('share-image').hidden).toBe(false);
    expect(byId<HTMLButtonElement>('share-copy').hidden).toBe(false);

    // Other failures never escape and show a visible message.
    setNavigator({
      share: vi.fn().mockRejectedValue(new Error('no sheet')),
      canShare: () => true,
    });
    byId<HTMLButtonElement>('share-share').click();
    await flushAsync();
    expect(byId('share-status').textContent).toBe('Sharing failed. Save the image or copy the link below.');
    expect(byId<HTMLButtonElement>('share-copy').hidden).toBe(false);
  });

  it('hides SHARE when canShare throws and keeps saving/copying available', () => {
    setNavigator({
      share: vi.fn(),
      canShare: () => {
        throw new Error('unsupported');
      },
    });
    openUI({ skinId: 'ship-starhopper', score: 10, level: 1, locale: 'en' });
    expect(byId<HTMLButtonElement>('share-share').hidden).toBe(true);
    expect(byId<HTMLButtonElement>('share-copy').hidden).toBe(false);
    expect(byId<HTMLImageElement>('share-image').hidden).toBe(false);
  });

  it('shows a visible error and keeps COPY LINK when card rendering fails', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const writeText = vi.fn().mockResolvedValue(undefined);
    setNavigator({ clipboard: { writeText } });
    openUI({ skinId: 'ship-starhopper', score: 1, level: 1, locale: 'en' });
    expect(byId('share-status').textContent).toBe('Could not draw the card on this device. You can still copy the link.');
    expect(byId<HTMLImageElement>('share-image').hidden).toBe(true);
    expect(byId<HTMLButtonElement>('share-share').hidden).toBe(true);
    expect(byId<HTMLButtonElement>('share-copy').hidden).toBe(false);
    byId<HTMLButtonElement>('share-copy').click();
    await flushAsync();
    expect(writeText).toHaveBeenCalledWith(SHARE_URL);
    expect(byId('share-status').textContent).toBe('Link copied.');
  });

  it('closes on Escape/CLOSE/backdrop and restores focus', () => {
    setNavigator({ share: undefined, canShare: undefined });
    const trigger = document.createElement('button');
    trigger.id = 'trigger';
    document.body.appendChild(trigger);
    trigger.focus();
    const ui = openUI({ skinId: 'ship-starhopper', score: 1, level: 1, locale: 'en' });
    expect(byId('share-card').hidden).toBe(false);
    expect(document.activeElement).toBe(byId('share-close-top'));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    // The capture listener is on window; dispatch there as a real key press bubbles.
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(byId('share-card').hidden).toBe(true);
    expect(document.activeElement).toBe(trigger);

    ui.open({ skinId: 'ship-starhopper', score: 1, level: 1, locale: 'en' });
    byId<HTMLButtonElement>('share-close').click();
    expect(byId('share-card').hidden).toBe(true);

    ui.open({ skinId: 'ship-starhopper', score: 1, level: 1, locale: 'en' });
    byId('share-card').click();
    expect(byId('share-card').hidden).toBe(true);
  });
});
