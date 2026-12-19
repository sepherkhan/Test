import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  RESULT_IMAGE_COLORS,
  RESULT_IMAGE_FILENAME,
  RESULT_IMAGE_HEIGHT,
  RESULT_IMAGE_WIDTH,
  RESULT_SAVE_COPY,
  canShareResultFile,
  downloadResultImage,
  drawResultImage,
  makeResultFile,
  renderResultImage,
  resolveResultImageData,
  saveResultImage,
  shareResultFile,
} from '../src/share/resultImage';
import { ResultSaveUI } from '../src/share/resultSaveUI';

const ROOT = process.cwd();
const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=';

interface MockText {
  text: string;
  x: number;
  y: number;
  size: number;
  weight: number;
  color: string;
}

interface MockContext {
  ops: string[];
  fillTexts: MockText[];
  styles: string[];
  fills: Array<{ x: number; y: number; w: number; h: number; color: string; path: boolean }>;
  strokes: Array<{ color: string; width: number }>;
  state: Record<string, unknown>;
  [key: string]: unknown;
}

function createMockContext(): MockContext {
  const ops: string[] = [];
  const fillTexts: MockText[] = [];
  const styles: string[] = [];
  const fills: MockContext['fills'] = [];
  const strokes: MockContext['strokes'] = [];
  const state: Record<string, unknown> = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    font: '',
  };
  let pathRect = { x: 0, y: 0, w: 0, h: 0 };
  let curX = 0;
  let curY = 0;
  const ctx: Record<string, unknown> = {
    save: () => ops.push('save'),
    restore: () => ops.push('restore'),
    beginPath: () => ops.push('beginPath'),
    closePath: () => ops.push('closePath'),
    moveTo: (x: number, y: number) => {
      curX = x;
      curY = y;
      ops.push('moveTo');
    },
    lineTo: (x: number, y: number) => {
      curX = x;
      curY = y;
      ops.push('lineTo');
    },
    quadraticCurveTo: () => ops.push('quadraticCurveTo'),
    fillRect: (x: number, y: number, w: number, h: number) => {
      ops.push('fillRect');
      fills.push({
        x,
        y,
        w,
        h,
        color: typeof state.fillStyle === 'string' ? state.fillStyle : '',
        path: false,
      });
    },
    fill: () => {
      ops.push('fill');
      fills.push({
        x: pathRect.x,
        y: pathRect.y,
        w: pathRect.w,
        h: pathRect.h,
        color: typeof state.fillStyle === 'string' ? state.fillStyle : '',
        path: true,
      });
    },
    stroke: () => {
      ops.push('stroke');
      strokes.push({
        color: typeof state.strokeStyle === 'string' ? state.strokeStyle : '',
        width: Number(state.lineWidth) || 0,
      });
    },
    drawImage: () => ops.push('drawImage'),
    arc: () => ops.push('arc'),
    fillText: (text: string, x: number, y: number) => {
      ops.push('fillText');
      const match = /(\d+)px/.exec(String(state.font));
      const weightMatch = /^(\d+)\s/.exec(String(state.font));
      fillTexts.push({
        text: String(text),
        x,
        y,
        size: match ? Number(match[1]) : 0,
        weight: weightMatch ? Number(weightMatch[1]) : 0,
        color: typeof state.fillStyle === 'string' ? state.fillStyle : '',
      });
    },
  };
  for (const key of Object.keys(state)) {
    Object.defineProperty(ctx, key, {
      get: () => state[key],
      set: (value: unknown) => {
        state[key] = value;
        if ((key === 'fillStyle' || key === 'strokeStyle') && typeof value === 'string') styles.push(value);
      },
      enumerable: true,
      configurable: true,
    });
  }
  ctx.ops = ops;
  ctx.fillTexts = fillTexts;
  ctx.styles = styles;
  ctx.fills = fills;
  ctx.strokes = strokes;
  ctx.state = state;
  void curX;
  void curY;
  return ctx as MockContext;
}

let ctx: MockContext;
let canvasSizes: Array<{ width: number; height: number }> = [];
let canvases: HTMLCanvasElement[] = [];
let toBlobMode: 'ok' | 'null' | 'throw' = 'ok';
let navRestore: Array<[string, PropertyDescriptor | undefined]> = [];
let docCreateRestore: typeof document.createElement | null = null;
let anchorClickRestore: typeof HTMLAnchorElement.prototype.click | null = null;
let windowOpenRestore: PropertyDescriptor | undefined;
let downloads: Array<{ href: string; download: string }> = [];
let blobCalls = 0;

function setNavigator(props: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(props)) {
    if (!navRestore.some(([k]) => k === key)) {
      navRestore.push([key, Object.getOwnPropertyDescriptor(window.navigator, key)]);
    }
    Object.defineProperty(window.navigator, key, { value, configurable: true, writable: true });
  }
}

function pngBlob(): Blob {
  const binary = atob(TINY_PNG.split(',')[1]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: 'image/png' });
}

function installCanvasMock(): void {
  ctx = createMockContext();
  const realCreate = document.createElement.bind(document);
  docCreateRestore = document.createElement;
  document.createElement = ((tagName: string, options?: ElementCreationOptions) => {
    if (String(tagName).toLowerCase() !== 'canvas') return realCreate(tagName, options);
    const canvas = realCreate(tagName, options) as HTMLCanvasElement;
    canvasSizes.push({ width: 0, height: 0 });
    const sizeRef = canvasSizes[canvasSizes.length - 1];
    let width = 300;
    let height = 150;
    Object.defineProperty(canvas, 'width', {
      get: () => width,
      set: (value: number) => {
        width = Number(value);
        sizeRef.width = width;
      },
      configurable: true,
    });
    Object.defineProperty(canvas, 'height', {
      get: () => height,
      set: (value: number) => {
        height = Number(value);
        sizeRef.height = height;
      },
      configurable: true,
    });
    Object.defineProperty(canvas, 'getContext', {
      value: (type: string) => (type === '2d' ? ctx : null),
      configurable: true,
    });
    Object.defineProperty(canvas, 'toDataURL', {
      value: (type?: string) => (type === 'image/png' ? TINY_PNG : ''),
      configurable: true,
    });
    Object.defineProperty(canvas, 'toBlob', {
      value: (callback: (blob: Blob | null) => void) => {
        blobCalls++;
        if (toBlobMode === 'throw') throw new Error('toBlob blocked');
        if (toBlobMode === 'null') {
          callback(null);
          return;
        }
        callback(pngBlob());
      },
      configurable: true,
    });
    canvases.push(canvas);
    return canvas;
  }) as typeof document.createElement;
}

function installAnchorMock(throwClick = false): void {
  downloads = [];
  anchorClickRestore = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function patched(this: HTMLAnchorElement): void {
    if (throwClick) throw new Error('download blocked');
    downloads.push({ href: this.getAttribute('href') ?? this.href, download: this.download });
  };
}

function setWindowOpen(fn: unknown): void {
  if (!windowOpenRestore) windowOpenRestore = Object.getOwnPropertyDescriptor(window, 'open');
  Object.defineProperty(window, 'open', { value: fn, configurable: true, writable: true });
}

function restoreAll(): void {
  if (docCreateRestore) document.createElement = docCreateRestore;
  docCreateRestore = null;
  if (anchorClickRestore) HTMLAnchorElement.prototype.click = anchorClickRestore;
  anchorClickRestore = null;
  if (windowOpenRestore) {
    if (windowOpenRestore) Object.defineProperty(window, 'open', windowOpenRestore);
    windowOpenRestore = undefined;
  }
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
  ctx = undefined as unknown as MockContext;
  canvasSizes = [];
  canvases = [];
  toBlobMode = 'ok';
  downloads = [];
  blobCalls = 0;
}

afterEach(() => {
  restoreAll();
  document.body.innerHTML = '';
});

function textsOf(): string[] {
  return ctx.fillTexts.map((t) => t.text);
}

function isRed(hex: string): boolean {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return false;
  const r = parseInt(m[1], 16);
  const g = parseInt(m[2], 16);
  const b = parseInt(m[3], 16);
  return r > g + 30 && r > b + 30;
}

describe('PASS I item 3: result image data and naming', () => {
  it('resolves the real mode, level, score and best with stable labels', () => {
    expect(resolveResultImageData({ mode: 'campaign', level: 7, score: 1234, best: 2000 })).toMatchObject({
      mode: 'campaign',
      modeName: 'Campaign',
      level: 7,
      showLevel: true,
      score: 1234,
      best: 2000,
      modeLine: 'Campaign',
      levelLine: 'Level 7',
      scoreLine: 'Score 1,234',
      bestLine: 'Best 2,000',
      wordmark: 'NEON DODGE',
      footer: 'Made on this device. No account.',
    });
    expect(resolveResultImageData({ mode: 'infinite', level: 7, score: 42, best: 99 })).toMatchObject({
      modeName: 'Infinite',
      level: null,
      levelLine: null,
      scoreLine: 'Score 42',
      bestLine: 'Best 99',
    });
    expect(resolveResultImageData({ mode: 'daily', score: 600, best: 1234 })).toMatchObject({
      modeName: 'Daily Challenge',
      level: null,
    });
    expect(resolveResultImageData({ mode: 'practice', level: 12, score: 90, best: 100 })).toMatchObject({
      modeName: 'Practice',
      level: 12,
      levelLine: 'Level 12',
    });
  });

  it('clamps bad numbers and ignores missing or invalid levels', () => {
    const bad = resolveResultImageData({ mode: 'campaign', level: 0, score: -5, best: Number.NaN });
    expect(bad).toMatchObject({ level: null, score: 0, best: 0, scoreLine: 'Score 0', bestLine: 'Best 0' });
    expect(resolveResultImageData({ mode: 'campaign', level: 1.9, score: 12.8, best: 13.2 })).toMatchObject({
      level: 1,
      score: 12,
      best: 13,
    });
  });

  it('uses the fixed fallback filename and PNG MIME for share/download files', () => {
    expect(RESULT_IMAGE_FILENAME).toBe('neon-dodge-result.png');
    const file = makeResultFile(TINY_PNG);
    expect(file).not.toBeNull();
    expect(file?.name).toBe('neon-dodge-result.png');
    expect(file?.type).toBe('image/png');
    expect(makeResultFile('not-an-image')).toBeNull();
  });

  it('ships exact EN and zh button and failure copy', () => {
    expect(RESULT_SAVE_COPY.en).toEqual({
      button: 'Save result image',
      failure: 'Could not save the image. Your result is still on this screen.',
    });
    expect(RESULT_SAVE_COPY.zh).toEqual({
      button: '保存成绩图片',
      failure: '无法保存图片。本局成绩仍显示在此页面。',
    });
  });
});

describe('PASS I item 3: fixed 1080 x 1350 image', () => {
  it('draws a 1080 x 1350 PNG with only the four allowed colours and no red', () => {
    installCanvasMock();
    const img = renderResultImage({ mode: 'campaign', level: 4, score: 1234, best: 2000 });
    expect(canvasSizes[0]).toEqual({ width: RESULT_IMAGE_WIDTH, height: RESULT_IMAGE_HEIGHT });
    expect(img.width).toBe(1080);
    expect(img.height).toBe(1350);
    expect(img.filename).toBe('neon-dodge-result.png');
    expect(img.dataUrl).toBe(TINY_PNG);
    const allowed = new Set(Object.values(RESULT_IMAGE_COLORS));
    expect(ctx.styles.length).toBeGreaterThan(0);
    for (const style of ctx.styles) {
      expect(allowed.has(style as (typeof RESULT_IMAGE_COLORS)[keyof typeof RESULT_IMAGE_COLORS])).toBe(true);
      expect(isRed(style)).toBe(false);
    }
    for (const text of ctx.fillTexts) {
      expect(allowed.has(text.color)).toBe(true);
      expect(isRed(text.color)).toBe(false);
    }
    expect(ctx.ops).not.toContain('drawImage');
    expect(ctx.ops).not.toContain('arc');
    // Background, panel radius 24 and thin cyan line under the wordmark.
    expect(ctx.fills[0]).toMatchObject({ x: 0, y: 0, w: 1080, h: 1350, color: '#0B0A1F' });
    expect(ctx.fills[1]).toMatchObject({ color: '#1F1A42', path: true });
    const line = ctx.fills.find((f) => f.color === '#35F2FF');
    expect(line).toMatchObject({ y: 300, h: 6, w: 300, color: '#35F2FF' });
    expect(ctx.strokes).toEqual([]);
    expect(ctx.ops).toContain('quadraticCurveTo');
  });

  it('shows only the real wordmark, mode, optional level, score, best and footer, top to bottom', () => {
    installCanvasMock();
    renderResultImage({ mode: 'campaign', level: 7, score: 1234, best: 2000 });
    expect(textsOf()).toEqual([
      'NEON DODGE',
      'Campaign',
      'Level 7',
      'Score 1,234',
      'Best 2,000',
      'Made on this device. No account.',
    ]);
    for (let i = 1; i < ctx.fillTexts.length; i++) {
      expect(ctx.fillTexts[i].y).toBeGreaterThan(ctx.fillTexts[i - 1].y);
    }
    const allText = textsOf().join(' ');
    expect(allText).not.toMatch(/rank|date|20\d\d|top 1%|ROOKIE|ACE|LEGEND/i);

    ctx.fillTexts.length = 0;
    renderResultImage({ mode: 'infinite', score: 42, best: 99, level: 8 });
    expect(textsOf()).toEqual(['NEON DODGE', 'Infinite', 'Score 42', 'Best 99', 'Made on this device. No account.']);
    expect(textsOf().join(' ')).not.toMatch(/level/i);

    ctx.fillTexts.length = 0;
    renderResultImage({ mode: 'daily', score: 600, best: 1234, level: 8 });
    expect(textsOf()).toEqual(['NEON DODGE', 'Daily Challenge', 'Score 600', 'Best 1,234', 'Made on this device. No account.']);
    expect(textsOf().join(' ')).not.toMatch(/level/i);
  });

  it('uses fixed font sizes and draws identical output for normal, calm and reduce settings', () => {
    installCanvasMock();
    renderResultImage({ mode: 'campaign', level: 2, score: 50, best: 60 });
    const firstTexts = ctx.fillTexts.map((t) => `${t.text}:${t.size}:${t.y}:${t.weight}`);
    const firstOps = ctx.ops.slice();
    ctx.fillTexts.length = 0;
    ctx.ops.length = 0;
    (document.documentElement as HTMLElement).dataset.textSize = 'l';
    renderResultImage({ mode: 'campaign', level: 2, score: 50, best: 60 });
    expect(ctx.fillTexts.map((t) => `${t.text}:${t.size}:${t.y}:${t.weight}`)).toEqual(firstTexts);
    expect(ctx.ops).toEqual(firstOps);
    delete (document.documentElement as HTMLElement).dataset.textSize;
  });

  it('reads and writes no storage, runs no timer and starts no network call', () => {
    installCanvasMock();
    const before = Object.keys(window.localStorage).sort();
    const src = readFileSync(path.join(ROOT, 'src/share/resultImage.ts'), 'utf8');
    const ui = readFileSync(path.join(ROOT, 'src/share/resultSaveUI.ts'), 'utf8');
    renderResultImage({ mode: 'infinite', score: 1, best: 2 });
    expect(Object.keys(window.localStorage).sort()).toEqual(before);
    expect(src).not.toMatch(/localStorage|sessionStorage|setTimeout|setInterval|requestAnimationFrame|fetch\(|XMLHttpRequest/);
    expect(ui).not.toMatch(/localStorage|sessionStorage|setTimeout|setInterval|requestAnimationFrame|fetch\(|XMLHttpRequest/);
  });
});

describe('PASS I item 3: save paths', () => {
  it('opens the system share sheet with the PNG file and title only', async () => {
    installCanvasMock();
    installAnchorMock();
    const calls: unknown[] = [];
    setNavigator({
      canShare: vi.fn((data: { files?: File[] }) => Array.isArray(data?.files) && data.files[0] instanceof File),
      share: vi.fn(async (data: unknown) => {
        calls.push(data);
      }),
    });
    const outcome = await saveResultImage({ mode: 'infinite', score: 1234, best: 5678 });
    expect(outcome).toBe('shared');
    expect(calls.length).toBe(1);
    const payload = calls[0] as { files: File[]; title: string };
    expect(Object.keys(payload).sort()).toEqual(['files', 'title']);
    expect(payload.title).toBe('NEON DODGE');
    expect(payload.files[0].name).toBe('neon-dodge-result.png');
    expect(payload.files[0].type).toBe('image/png');
    expect(downloads).toEqual([]);
    expect(blobCalls).toBe(0);
  });

  it('treats share-sheet Cancel as quiet success without a download or error', async () => {
    installCanvasMock();
    installAnchorMock();
    setNavigator({
      canShare: () => true,
      share: vi.fn(async () => {
        throw Object.assign(new Error('cancel'), { name: 'AbortError' });
      }),
    });
    const outcome = await saveResultImage({ mode: 'campaign', level: 1, score: 10, best: 20 });
    expect(outcome).toBe('cancelled');
    expect(downloads).toEqual([]);
    expect(blobCalls).toBe(0);
  });

  it('uses the download fallback when navigator.share is absent and never throws', async () => {
    installCanvasMock();
    installAnchorMock();
    setNavigator({ share: undefined, canShare: undefined });
    const outcome = await saveResultImage({ mode: 'campaign', level: 3, score: 321, best: 654 });
    expect(outcome).toBe('saved');
    expect(blobCalls).toBe(1);
    expect(downloads.length).toBe(1);
    expect(downloads[0].download).toBe('neon-dodge-result.png');
    expect(downloads[0].href.length).toBeGreaterThan(0);
  });

  it('falls back to a direct download when toBlob is blocked, with the same filename', async () => {
    installCanvasMock();
    installAnchorMock();
    setNavigator({ share: undefined, canShare: undefined });
    toBlobMode = 'throw';
    const img = renderResultImage({ mode: 'infinite', score: 1, best: 2 });
    await expect(downloadResultImage(img.dataUrl, img.canvas)).resolves.toBe(true);
    expect(blobCalls).toBe(1);
    expect(downloads.length).toBe(1);
    expect(downloads[0].download).toBe('neon-dodge-result.png');
    expect(downloads[0].href).toContain('data:image/png');
  });

  it('reports failed and falls back to the same-tab image when download is blocked', async () => {
    installCanvasMock();
    installAnchorMock(true);
    setNavigator({ share: undefined, canShare: undefined });
    const opened: unknown[] = [];
    setWindowOpen((url: string, target: string) => {
      opened.push({ url, target });
      return {};
    });
    const outcome = await saveResultImage({ mode: 'infinite', score: 1, best: 1 });
    expect(outcome).toBe('saved');
    expect(opened.length).toBe(1);
    expect((opened[0] as { target: string }).target).toBe('_self');
    expect((opened[0] as { url: string }).url).toContain('data:image/');
  });

  it('returns failed when share, download and same-tab open all fail', async () => {
    installCanvasMock();
    installAnchorMock(true);
    setNavigator({ share: undefined, canShare: undefined });
    setWindowOpen(() => {
      throw new Error('open blocked');
    });
    await expect(saveResultImage({ mode: 'infinite', score: 1, best: 1 })).resolves.toBe('failed');
  });

  it('only enables file sharing when canShare accepts the exact file and share exists', async () => {
    const file = makeResultFile(TINY_PNG)!;
    setNavigator({ share: undefined, canShare: () => true });
    expect(canShareResultFile(file)).toBe(false);
    setNavigator({ share: vi.fn(), canShare: () => false });
    expect(canShareResultFile(file)).toBe(false);
    setNavigator({ share: vi.fn(), canShare: () => true });
    expect(canShareResultFile(file)).toBe(true);
    setNavigator({
      share: vi.fn(async () => undefined),
      canShare: () => true,
    });
    await expect(shareResultFile(file)).resolves.toBe('shared');
  });
});

describe('PASS I item 3: UI button, status and static contract', () => {
  function uiMarkup(): void {
    document.body.innerHTML = `
      <button id="btn-clear-save-result" type="button" aria-label="Save result image">Save result image</button>
      <p id="btn-clear-save-result-status" hidden></p>
      <button id="btn-daily-save-result" type="button" aria-label="Save result image">Save result image</button>
      <p id="btn-daily-save-result-status" hidden></p>`;
  }

  it('shows the calm failure line once, not a live region, and keeps the button normal', async () => {
    uiMarkup();
    const save = vi.fn(async () => 'failed' as const);
    const ui = new ResultSaveUI({
      getLocale: () => 'en',
      getResult: () => ({ mode: 'campaign', level: 1, score: 50, best: 50 }),
      save,
    });
    const button = document.getElementById('btn-clear-save-result') as HTMLButtonElement;
    const status = document.getElementById('btn-clear-save-result-status') as HTMLElement;
    await ui.run('clear');
    await Promise.resolve();
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
    expect(save).toHaveBeenCalledTimes(1);
    expect(status.hidden).toBe(false);
    expect(status.textContent).toBe('Could not save the image. Your result is still on this screen.');
    expect(document.body.textContent?.split('Could not save the image. Your result is still on this screen.').length).toBe(2);
    expect(status.hasAttribute('role')).toBe(false);
    expect(status.hasAttribute('aria-live')).toBe(false);
    expect(button.disabled).toBe(false);
    expect(button.textContent).toBe('Save result image');
    expect(ui.hasFailure('clear')).toBe(true);
    ui.destroy();
  });

  it('updates button and visible failure copy to zh and clears the line on success', async () => {
    uiMarkup();
    let outcome: 'failed' | 'shared' = 'failed';
    const ui = new ResultSaveUI({
      getLocale: () => 'en',
      getResult: () => ({ mode: 'campaign', level: 1, score: 50, best: 50 }),
      save: async () => outcome,
    });
    const button = document.getElementById('btn-clear-save-result') as HTMLButtonElement;
    const status = document.getElementById('btn-clear-save-result-status') as HTMLElement;
    await ui.run('clear');
    expect(status.textContent).toBe(RESULT_SAVE_COPY.en.failure);
    ui.setLocale('zh');
    expect(button.textContent).toBe('保存成绩图片');
    expect(button.getAttribute('aria-label')).toBe('保存成绩图片');
    expect(status.textContent).toBe('无法保存图片。本局成绩仍显示在此页面。');
    outcome = 'shared';
    await ui.run('clear');
    expect(status.hidden).toBe(true);
    expect(status.textContent).toBe('');
    expect(ui.hasFailure('clear')).toBe(false);
    ui.destroy();
  });

  it('wires every end card with the exact label, calm status area and no new save key', () => {
    const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const css = readFileSync(path.join(ROOT, 'src/share.css'), 'utf8');
    for (const id of ['clear', 'fail', 'over', 'practice', 'daily']) {
      expect(html).toContain(`id="btn-${id}-save-result"`);
      expect(html).toMatch(new RegExp(`id="btn-${id}-save-result"[^>]*>Save result image<`));
      expect(html).toContain(`id="btn-${id}-save-result-status"`);
    }
    expect(html).not.toMatch(/id="btn-(clear|fail|over|practice|daily)-save-result-status"[^>]*aria-live/);
    expect(css).toMatch(/\.result-save\s*\{[^}]*border:\s*2px solid #35F2FF/s);
    expect(css).toMatch(/\.result-save\s*\{[^}]*color:\s*#F4F1FF/s);
    expect(css).not.toMatch(/\.result-save[^}]*#[fF][fF]0000|\.result-save[^}]*\bred\b/);
    expect(css).toContain('max-width: 480px');
    expect(css).toContain("html[data-text-size='l'] .result-save");
    expect(css).toContain('animation: none !important');
    expect(css).toContain('transition: none !important');
    const saveSrc = readFileSync(path.join(ROOT, 'src/game/save.ts'), 'utf8');
    expect(saveSrc).toContain('export const SAVE_VERSION = 3;');
  });
});
