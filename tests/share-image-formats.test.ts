import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  RESULT_CARD_COPY,
  RESULT_CARD_TEXT,
  RESULT_IMAGE_FORMATS,
  RESULT_IMAGE_FORMAT_LABELS,
  RESULT_IMAGE_SAFE_BOXES,
  RESULT_SAVE_COPY,
  RESULT_SHEET_COPY,
  canShareResultFile,
  formatLocalResultDate,
  renderResultImage,
  resolveResultImageData,
  saveResultImage,
  truncateResultPlayerName,
} from '../src/share/resultImage';
import { ResultSaveUI, type ResultSaveId } from '../src/share/resultSaveUI';
import { STARTER_SKIN_ID } from '../src/game/skins';

const ROOT = process.cwd();
const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=';

interface MockText {
  text: string;
  x: number;
  y: number;
  size: number;
  width: number;
  align: string;
  color: string;
}

interface MockCtx {
  fillTexts: MockText[];
  fills: Array<{ x: number; y: number; w: number; h: number; color: string }>;
  ops: string[];
  state: Record<string, unknown>;
}

function createMockContext(): MockCtx {
  const fillTexts: MockText[] = [];
  const fills: MockCtx['fills'] = [];
  const ops: string[] = [];
  const state: Record<string, unknown> = {
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    textAlign: 'start',
    textBaseline: 'alphabetic',
  };
  let pathX = 0;
  let pathY = 0;
  let pathW = 0;
  let pathH = 0;
  let curX = 0;
  let curY = 0;
  const widthFor = (text: string, font: string): number => {
    const m = /(\d+)px/.exec(String(font));
    const size = m ? Number(m[1]) : 12;
    let units = 0;
    for (const ch of Array.from(String(text))) {
      const code = ch.codePointAt(0) ?? 0;
      units += code > 0x2e80 ? 0.95 : ch === ' ' ? 0.3 : 0.6;
    }
    return units * size;
  };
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
    quadraticCurveTo: (cx: number, cy: number, x: number, y: number) => {
      pathX = Math.min(pathX || curX, cx, x);
      pathY = Math.min(pathY || curY, cy, y);
      pathW = Math.max(pathW, Math.abs(x - pathX));
      pathH = Math.max(pathH, Math.abs(y - pathY));
      curX = x;
      curY = y;
      ops.push('quadraticCurveTo');
    },
    arc: () => ops.push('arc'),
    fillRect: (x: number, y: number, w: number, h: number) => {
      ops.push('fillRect');
      fills.push({
        x,
        y,
        w,
        h,
        color: typeof state.fillStyle === 'string' ? state.fillStyle : '',
      });
    },
    fill: () => {
      ops.push('fill');
      fills.push({
        x: pathX,
        y: pathY,
        w: pathW,
        h: pathH,
        color: typeof state.fillStyle === 'string' ? state.fillStyle : '',
      });
    },
    stroke: () => ops.push('stroke'),
    measureText: (text: string) => ({ width: widthFor(String(text), String(state.font)) }),
    fillText: (text: string, x: number, y: number) => {
      ops.push('fillText');
      const match = /(\d+)px/.exec(String(state.font));
      const size = match ? Number(match[1]) : 0;
      fillTexts.push({
        text: String(text),
        x,
        y,
        size,
        width: widthFor(String(text), String(state.font)),
        align: String(state.textAlign || 'start'),
        color: typeof state.fillStyle === 'string' ? state.fillStyle : '',
      });
    },
    createLinearGradient: () => ({ addColorStop: () => {} }),
    createRadialGradient: () => ({ addColorStop: () => {} }),
  };
  for (const key of Object.keys(state)) {
    Object.defineProperty(ctx, key, {
      get: () => state[key],
      set: (value: unknown) => {
        state[key] = value;
      },
      enumerable: true,
      configurable: true,
    });
  }
  Object.assign(ctx, { fillTexts, fills, ops, state });
  return ctx as unknown as MockCtx;
}

let ctx: MockCtx;
let canvasSizes: Array<{ width: number; height: number }> = [];
let activeUI: ResultSaveUI | null = null;
let navRestore: Array<[string, PropertyDescriptor | undefined]> = [];
let anchorRestore: typeof HTMLAnchorElement.prototype.click | null = null;
let downloads: Array<{ download: string; href: string }> = [];

function setNavigator(props: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(props)) {
    if (!navRestore.some(([k]) => k === key)) {
      navRestore.push([key, Object.getOwnPropertyDescriptor(window.navigator, key)]);
    }
    Object.defineProperty(window.navigator, key, { value, configurable: true, writable: true });
  }
}

function restoreNav(): void {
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
}

function installAnchorMock(): void {
  downloads = [];
  anchorRestore = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function patched(this: HTMLAnchorElement): void {
    downloads.push({ download: this.download, href: this.getAttribute('href') ?? this.href });
  };
}

function restoreAnchor(): void {
  if (anchorRestore) HTMLAnchorElement.prototype.click = anchorRestore;
  anchorRestore = null;
}

async function flush(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id}`);
  return el as T;
}

function openSheetUI(options: {
  locale?: 'en' | 'zh';
  data?: Parameters<ResultSaveUI['open']>[0] extends never ? never : Record<string, unknown>;
  save?: (data: unknown, format?: string) => Promise<'shared' | 'cancelled' | 'saved' | 'failed'>;
} = {}): ResultSaveUI {
  document.body.innerHTML = `
    <button id="btn-clear-save-result" type="button" aria-label="Save result image">Save result image</button>
    <p id="btn-clear-save-result-status" class="result-save-status" hidden></p>`;
  const data = options.data ?? {
    mode: 'campaign',
    level: 23,
    score: 1234,
    best: 2000,
    cleared: true,
    username: 'ACE_PILOT',
    hideName: false,
    skinId: STARTER_SKIN_ID,
    ownedSkinIds: [STARTER_SKIN_ID],
    date: new Date(2026, 11, 18, 12, 0, 0),
  };
  activeUI = new ResultSaveUI({
    getLocale: () => options.locale ?? 'en',
    getResult: (id) => (id === 'clear' ? (data as never) : null),
    save: options.save as never,
  });
  return activeUI;
}

function texts(): string[] {
  return ctx.fillTexts.map((entry) => entry.text);
}

function assertInsideSafeBox(format: 'square' | 'story'): void {
  const safe = RESULT_IMAGE_SAFE_BOXES[format]!;
  for (const entry of ctx.fillTexts) {
    const left = entry.align === 'center' ? entry.x - entry.width / 2 : entry.x;
    const right = entry.align === 'center' ? entry.x + entry.width / 2 : entry.x + entry.width;
    const top = entry.y - entry.size / 2;
    const bottom = entry.y + entry.size / 2;
    expect(left, `${format} left for "${entry.text}"`).toBeGreaterThanOrEqual(safe.x);
    expect(right, `${format} right for "${entry.text}"`).toBeLessThanOrEqual(safe.x + safe.width);
    expect(top, `${format} top for "${entry.text}"`).toBeGreaterThanOrEqual(safe.y);
    expect(bottom, `${format} bottom for "${entry.text}"`).toBeLessThanOrEqual(safe.y + safe.height);
    expect(entry.text).not.toMatch(/[\r\n]/);
  }
}

beforeEach(() => {
  document.body.innerHTML = '';
  window.localStorage.clear();
  ctx = createMockContext();
  canvasSizes = [];
  downloads = [];
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    canvasSizes.push({ width: this.width, height: this.height });
    return ctx as unknown as CanvasRenderingContext2D;
  } as unknown as typeof HTMLCanvasElement.prototype.getContext);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(TINY_PNG);
});

afterEach(() => {
  activeUI?.destroy();
  activeUI = null;
  restoreNav();
  restoreAnchor();
  document.body.innerHTML = '';
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe('PASS L item 12: exact sizes, labels and shared copy', () => {
  it('keeps classic 1080 x 1350 and adds exact square 1080 x 1080 and story 1080 x 1920', () => {
    expect(RESULT_IMAGE_FORMATS).toEqual({
      classic: { width: 1080, height: 1350 },
      square: { width: 1080, height: 1080 },
      story: { width: 1080, height: 1920 },
    });
    expect(RESULT_IMAGE_SAFE_BOXES.square).toEqual({ x: 90, y: 90, width: 900, height: 900 });
    expect(RESULT_IMAGE_SAFE_BOXES.story).toEqual({ x: 90, y: 250, width: 900, height: 1200 });

    const classic = renderResultImage({ mode: 'campaign', level: 4, score: 1234, best: 2000 });
    expect(classic.format).toBe('classic');
    expect(classic.width).toBe(1080);
    expect(classic.height).toBe(1350);
    expect(classic.filename).toBe('neon-dodge-result.png');
    expect(canvasSizes[0]).toEqual({ width: 1080, height: 1350 });
    expect(texts()).toEqual([
      'NEON DODGE',
      'Campaign',
      'Level 4',
      'Score 1,234',
      'Best 2,000',
      'Made on this device. No account.',
    ]);

    ctx.fillTexts.length = 0;
    const square = renderResultImage(
      { mode: 'campaign', level: 4, score: 1234, best: 2000 },
      'square',
    );
    expect(square.format).toBe('square');
    expect(square.width).toBe(1080);
    expect(square.height).toBe(1080);
    expect(square.filename).toBe('neon-dodge-result-square.png');
    expect(canvasSizes[1]).toEqual({ width: 1080, height: 1080 });

    ctx.fillTexts.length = 0;
    const story = renderResultImage(
      { mode: 'campaign', level: 4, score: 1234, best: 2000 },
      'story',
    );
    expect(story.format).toBe('story');
    expect(story.width).toBe(1080);
    expect(story.height).toBe(1920);
    expect(story.filename).toBe('neon-dodge-result-story.png');
    expect(canvasSizes[2]).toEqual({ width: 1080, height: 1920 });
  });

  it('uses exact EN and zh format, sheet, card and save strings', () => {
    expect(RESULT_IMAGE_FORMAT_LABELS.en).toEqual({ square: 'Square', story: 'Story' });
    expect(RESULT_IMAGE_FORMAT_LABELS.zh).toEqual({ square: '方形', story: '故事' });
    expect(RESULT_CARD_TEXT).toEqual({ gameNameEn: 'NEON DODGE', gameNameZh: '霓虹闪避' });
    expect(RESULT_CARD_COPY.en.score).toBe('Score');
    expect(RESULT_CARD_COPY.en.level(23)).toBe('Level 23');
    expect(RESULT_CARD_COPY.en.challenge).toBe('Try this level');
    expect(RESULT_CARD_COPY.zh.score).toBe('分数');
    expect(RESULT_CARD_COPY.zh.level(23)).toBe('第 23 关');
    expect(RESULT_CARD_COPY.zh.challenge).toBe('试试这一关');
    expect(RESULT_SHEET_COPY.en.title).toBe('Share result');
    expect(RESULT_SHEET_COPY.zh.title).toBe('分享成绩');
    expect(RESULT_SHEET_COPY.en.steps).toBe(
      'Tap Share result, then Share. Or touch and hold the picture to save it to Photos.',
    );
    expect(RESULT_SHEET_COPY.zh.steps).toBe('点“分享成绩”，再点“分享”。也可以长按图片，存到相册。');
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

describe('PASS L item 12: safe boxes and card text', () => {
  it('keeps every square text inside the 900 x 900 safe box, shrinks 3-digit levels and never wraps the score', () => {
    const img = renderResultImage(
      {
        mode: 'campaign',
        level: 999,
        score: 987654321,
        best: 987654321,
        username: 'A_VERY_LONG_PLAYER_NAME_123',
        hideName: false,
        cleared: true,
        locale: 'en',
        date: new Date(2026, 11, 18),
      },
      'square',
    );
    expect(img.width).toBe(1080);
    expect(img.height).toBe(1080);
    const textsNow = texts();
    expect(textsNow).toContain('NEON DODGE');
    expect(textsNow).toContain('霓虹闪避');
    expect(textsNow).toContain('Score');
    expect(textsNow).toContain('Level 999');
    expect(textsNow).toContain('2026-12-18');
    expect(textsNow).toContain('Try this level');
    expect(textsNow.filter((text) => text === 'Level 999')).toHaveLength(2);
    assertInsideSafeBox('square');
    for (const entry of ctx.fillTexts) expect(entry.size).toBeGreaterThanOrEqual(22);
    // Score is one text call and the three-digit level fits in its column.
    expect(ctx.fillTexts.filter((entry) => entry.text === '987,654,321')).toHaveLength(1);
    const levelEntries = ctx.fillTexts.filter((entry) => entry.text === 'Level 999');
    expect(levelEntries.every((entry) => entry.width <= 520)).toBe(true);
  });

  it('keeps every story text inside x 90..990, y 250..1450 and below the top 250 px', () => {
    const img = renderResultImage(
      {
        mode: 'campaign',
        level: 23,
        score: 4321,
        best: 5000,
        username: 'CHINESE玩家名字很长很长很长',
        hideName: false,
        cleared: true,
        locale: 'zh',
        date: new Date(2026, 11, 18),
      },
      'story',
    );
    expect(img.width).toBe(1080);
    expect(img.height).toBe(1920);
    expect(texts()).toContain('NEON DODGE');
    expect(texts()).toContain('霓虹闪避');
    expect(texts()).toContain('分数');
    expect(texts()).toContain('4,321');
    expect(texts()).toContain('第 23 关');
    expect(texts()).toContain('试试这一关');
    expect(texts()).toContain('2026-12-18');
    assertInsideSafeBox('story');
    for (const entry of ctx.fillTexts) {
      expect(entry.y - entry.size / 2).toBeGreaterThanOrEqual(250);
      expect(entry.y + entry.size / 2).toBeLessThanOrEqual(1450);
    }
  });

  it('truncates a long player name to 16 chars with an ellipsis and honors hideName', () => {
    expect(truncateResultPlayerName('ABCDEFGHIJKLMNOP')).toBe('ABCDEFGHIJKLMNOP');
    const truncated = truncateResultPlayerName('ABCDEFGHIJKLMNOPQRSTUVWXYZ');
    expect(Array.from(truncated)).toHaveLength(16);
    expect(truncated.endsWith('…')).toBe(true);
    expect(truncated).not.toContain('Q');

    ctx.fillTexts.length = 0;
    renderResultImage(
      {
        mode: 'campaign',
        level: 2,
        score: 50,
        best: 60,
        username: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
        hideName: false,
        date: new Date(2026, 11, 18),
      },
      'square',
    );
    expect(texts()).toContain(truncated);
    expect(texts().join(' ')).not.toContain('ABCDEFGHIJKLMNOPQRSTUVWXYZ');
    assertInsideSafeBox('square');

    ctx.fillTexts.length = 0;
    renderResultImage(
      {
        mode: 'campaign',
        level: 2,
        score: 50,
        best: 60,
        username: 'ACE_PILOT',
        hideName: true,
        date: new Date(2026, 11, 18),
      },
      'story',
    );
    expect(texts()).not.toContain('ACE_PILOT');
  });

  it('uses Player / 玩家 for a hidden or missing result name, never an empty field', () => {
    const en = resolveResultImageData({
      mode: 'campaign',
      level: 2,
      score: 50,
      best: 60,
      username: '',
      hideName: false,
      locale: 'en',
    });
    expect(en.playerName).toBe('Player');
    const zh = resolveResultImageData({
      mode: 'campaign',
      level: 2,
      score: 50,
      best: 60,
      username: null,
      hideName: false,
      locale: 'zh',
    });
    expect(zh.playerName).toBe('玩家');
    const hidden = resolveResultImageData({ mode: 'campaign', level: 2, score: 50, best: 60, hideName: true });
    expect(hidden.playerName).toBe('');
    ctx.fillTexts.length = 0;
    renderResultImage(
      { mode: 'infinite', score: 1, best: 2, username: '', hideName: false, locale: 'zh', date: new Date(2026, 11, 18) },
      'square',
    );
    expect(texts()).toContain('玩家');
  });

  it('has no URL, QR, domain or browser line in any rendered card text', () => {
    for (const format of ['square', 'story'] as const) {
      for (const locale of ['en', 'zh'] as const) {
        ctx.fillTexts.length = 0;
        renderResultImage(
          {
            mode: 'campaign',
            level: 23,
            score: 1234,
            best: 2000,
            username: 'ACE_PILOT',
            hideName: false,
            cleared: true,
            locale,
            date: new Date(2026, 11, 18),
          },
          format,
        );
        const all = texts().join(' ');
        expect(all).not.toMatch(/https?:\/\/|www\.|\.site|\.com|neon-dodge|qr|二维码|扫码|浏览器|browser/i);
      }
    }
  });
});

describe('PASS L item 12: date, skin, challenge strip and network', () => {
  it('uses the local calendar date, not UTC', () => {
    expect(formatLocalResultDate(new Date(2026, 11, 18, 0, 1, 0))).toBe('2026-12-18');
    expect(formatLocalResultDate(new Date(2026, 11, 18, 23, 59, 0))).toBe('2026-12-18');
    expect(formatLocalResultDate(new Date(2026, 0, 2, 12, 0, 0))).toBe('2026-01-02');
    expect(
      resolveResultImageData({ mode: 'daily', score: 1, best: 2, date: new Date(2026, 11, 18) }).date,
    ).toBe('2026-12-18');
  });

  it('uses the current skin silhouette and falls back to the default for an unrevealed Secret', () => {
    const secretId = 'ship-void-star';
    const hidden = resolveResultImageData({ mode: 'campaign', level: 3, skinId: secretId });
    expect(hidden.skinId).toBe(STARTER_SKIN_ID);
    expect(hidden.silhouetteSkinId).toBe(STARTER_SKIN_ID);
    expect(hidden.skinFallback).toBe(true);

    const revealed = resolveResultImageData({
      mode: 'campaign',
      level: 3,
      skinId: secretId,
      ownedSkinIds: [STARTER_SKIN_ID, secretId],
    });
    expect(revealed.skinId).toBe(secretId);
    expect(revealed.skinFallback).toBe(false);

    const normal = resolveResultImageData({
      mode: 'campaign',
      level: 3,
      skinId: 'animal-red-panda',
      ownedSkinIds: [STARTER_SKIN_ID],
    });
    expect(normal.skinId).toBe(STARTER_SKIN_ID);
    expect(normal.skinFallback).toBe(true);

    const chosen = resolveResultImageData({
      mode: 'campaign',
      level: 3,
      skinId: 'animal-red-panda',
      ownedSkinIds: [STARTER_SKIN_ID, 'animal-red-panda'],
    });
    expect(chosen.skinId).toBe('animal-red-panda');
    expect(chosen.skinFallback).toBe(false);
  });

  it('shows the challenge strip only on cleared level runs and uses exact EN and zh copy', () => {
    const cleared = resolveResultImageData({
      mode: 'campaign',
      level: 23,
      score: 100,
      best: 100,
      cleared: true,
      locale: 'en',
    });
    expect(cleared.showChallengeStrip).toBe(true);
    expect(cleared.challengeLabel).toBe('Try this level');
    expect(cleared.challengeLevelLabel).toBe('Level 23');

    const clearedZh = resolveResultImageData({
      mode: 'campaign',
      level: 23,
      score: 100,
      best: 100,
      cleared: true,
      locale: 'zh',
    });
    expect(clearedZh.showChallengeStrip).toBe(true);
    expect(clearedZh.challengeLabel).toBe('试试这一关');
    expect(clearedZh.challengeLevelLabel).toBe('第 23 关');

    expect(
      resolveResultImageData({ mode: 'campaign', level: 23, cleared: false }).showChallengeStrip,
    ).toBe(false);
    expect(resolveResultImageData({ mode: 'campaign', level: 23 }).showChallengeStrip).toBe(false);
    expect(
      resolveResultImageData({ mode: 'campaign', level: 23, cleared: false, challengeStrip: true })
        .showChallengeStrip,
    ).toBe(false);
    // Defensive item 8 flag is accepted only when the level rule applies.
    expect(
      resolveResultImageData({ mode: 'campaign', level: 23, challengeStrip: true })
        .showChallengeStrip,
    ).toBe(true);
    expect(
      resolveResultImageData({ mode: 'infinite', level: 23, cleared: true, challengeStrip: true })
        .showChallengeStrip,
    ).toBe(false);
    expect(
      resolveResultImageData({ mode: 'daily', level: 23, cleared: true, challengeStrip: true })
        .showChallengeStrip,
    ).toBe(false);
    expect(
      resolveResultImageData({ mode: 'campaign', level: 23, cleared: true, challengeStrip: false })
        .showChallengeStrip,
    ).toBe(false);

    ctx.fillTexts.length = 0;
    renderResultImage(
      { mode: 'campaign', level: 23, score: 100, best: 100, cleared: false, date: new Date(2026, 11, 18) },
      'square',
    );
    expect(texts()).not.toContain('Try this level');
    ctx.fillTexts.length = 0;
    renderResultImage(
      { mode: 'campaign', level: 23, score: 100, best: 100, cleared: true, date: new Date(2026, 11, 18) },
      'story',
    );
    expect(texts()).toContain('Try this level');
    expect(texts()).toContain('Level 23');
  });

  it('builds locally with no network call and returns fallback on export failure', async () => {
    const fetchSpy = vi.fn();
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchSpy as unknown as typeof fetch;
    try {
      renderResultImage({ mode: 'campaign', level: 2, score: 50, best: 60, cleared: true }, 'square');
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = originalFetch;
    }
    const imgSource = readFileSync(path.join(ROOT, 'src/share/resultImage.ts'), 'utf8');
    const uiSource = readFileSync(path.join(ROOT, 'src/share/resultSaveUI.ts'), 'utf8');
    for (const src of [imgSource, uiSource]) {
      expect(src).not.toMatch(/fetch\(|XMLHttpRequest|sendBeacon|WebSocket/);
    }

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    expect(() => renderResultImage({ mode: 'infinite', score: 1, best: 2 }, 'square')).toThrow();
    await expect(saveResultImage({ mode: 'infinite', score: 1, best: 2 }, 'story')).resolves.toBe(
      'failed',
    );

    const ui = openSheetUI();
    byId<HTMLButtonElement>('btn-clear-save-result').click();
    const fallback = byId('result-save-fallback');
    expect(fallback.hidden).toBe(false);
    expect(fallback.textContent).toBe(RESULT_SAVE_COPY.en.failure);
    expect(byId('result-save-summary').textContent).toContain('1,234');
    expect(byId<HTMLImageElement>('result-save-image').hidden).toBe(true);
    expect(byId<HTMLButtonElement>('result-save-share').hidden).toBe(true);
    ui.destroy();
    activeUI = null;
  });
});

describe('PASS L item 12: calm Square/Story sheet', () => {
  it('opens from the end-card button with Square/Story labels, renders both sizes, and uses zh copy', () => {
    const ui = openSheetUI();
    byId<HTMLButtonElement>('btn-clear-save-result').click();
    expect(ui.openState).toBe(true);
    expect(byId('result-save-sheet').hidden).toBe(false);
    expect(byId('result-save-title').textContent).toBe('Share result');
    expect(byId('result-save-format-square').textContent).toBe('Square');
    expect(byId('result-save-format-story').textContent).toBe('Story');
    expect(byId('result-save-format-square').getAttribute('aria-pressed')).toBe('true');
    expect(byId('result-save-steps').textContent).toBe(RESULT_SHEET_COPY.en.steps);
    expect(byId<HTMLImageElement>('result-save-image').src).toBe(TINY_PNG);
    expect(canvasSizes[canvasSizes.length - 1]).toEqual({ width: 1080, height: 1080 });

    byId<HTMLButtonElement>('result-save-format-story').click();
    expect(ui.currentFormat).toBe('story');
    expect(byId('result-save-format-story').getAttribute('aria-pressed')).toBe('true');
    expect(canvasSizes[canvasSizes.length - 1]).toEqual({ width: 1080, height: 1920 });

    ui.setLocale('zh');
    expect(byId('result-save-title').textContent).toBe('分享成绩');
    expect(byId('result-save-format-square').textContent).toBe('方形');
    expect(byId('result-save-format-story').textContent).toBe('故事');
    expect(byId('result-save-steps').textContent).toBe(RESULT_SHEET_COPY.zh.steps);
    expect(canvasSizes[canvasSizes.length - 1]).toEqual({ width: 1080, height: 1920 });
    expect(texts()).toContain('试试这一关');

    byId<HTMLButtonElement>('result-save-close').click();
    expect(ui.openState).toBe(false);
    expect(byId('result-save-sheet').hidden).toBe(true);
    ui.destroy();
    activeUI = null;
  });

  it('uses native file share with the chosen format and keeps a long-press friendly image when unsupported', async () => {
    const calls: Array<{ title?: string; names?: string[]; types?: string[] }> = [];
    setNavigator({
      canShare: vi.fn((data: { files?: File[] }) => Array.isArray(data?.files) && data.files[0] instanceof File),
      share: vi.fn(async (data: { files: File[]; title: string }) => {
        calls.push({
          title: data.title,
          names: data.files.map((file) => file.name),
          types: data.files.map((file) => file.type),
        });
      }),
    });
    const ui = openSheetUI();
    byId<HTMLButtonElement>('btn-clear-save-result').click();
    expect(byId<HTMLButtonElement>('result-save-share').hidden).toBe(false);
    byId<HTMLButtonElement>('result-save-format-story').click();
    byId<HTMLButtonElement>('result-save-share').click();
    await flush();
    expect(calls.length).toBe(1);
    expect(calls[0].title).toBe('NEON DODGE');
    expect(calls[0].names).toEqual(['neon-dodge-result-story.png']);
    expect(calls[0].types).toEqual(['image/png']);
    expect(byId('result-save-status').textContent).toBe('Shared.');
    expect(downloads).toEqual([]);

    ui.close();
    setNavigator({ canShare: undefined, share: undefined });
    ui.open('clear');
    expect(byId<HTMLButtonElement>('result-save-share').hidden).toBe(true);
    const image = byId<HTMLImageElement>('result-save-image');
    expect(image.hidden).toBe(false);
    expect(image.getAttribute('src')).toBe(TINY_PNG);
    expect(byId('result-save-steps').hidden).toBe(false);
    const css = readFileSync(path.join(ROOT, 'src/share.css'), 'utf8');
    expect(css).toMatch(/\.result-sheet__image\s*\{[^}]*user-select:\s*auto/s);
    expect(css).toMatch(/\.result-sheet__image\s*\{[^}]*-webkit-touch-callout:\s*default/s);
    expect(css).toMatch(/#result-save-sheet\s*\{[^}]*animation:\s*none/s);
    expect(css).not.toMatch(/@keyframes/);
    ui.destroy();
    activeUI = null;
  });

  it('downloads the chosen format as fallback and writes no storage', async () => {
    installAnchorMock();
    setNavigator({ canShare: undefined, share: undefined });
    const before = Object.keys(window.localStorage).sort();
    const ui = openSheetUI();
    byId<HTMLButtonElement>('btn-clear-save-result').click();
    byId<HTMLButtonElement>('result-save-format-story').click();
    byId<HTMLButtonElement>('result-save-download').click();
    await flush();
    expect(downloads.length).toBe(1);
    expect(downloads[0].download).toBe('neon-dodge-result-story.png');
    expect(downloads[0].href.length).toBeGreaterThan(0);
    expect(Object.keys(window.localStorage).sort()).toEqual(before);
    expect(byId('result-save-status').textContent).toBe('');
    ui.destroy();
    activeUI = null;
  });

  it('passes the chosen format through the save test seam and calls no network', async () => {
    const save = vi.fn(async (_data: unknown, format?: string) =>
      format === 'story' ? ('saved' as const) : ('failed' as const),
    );
    const ui = openSheetUI({ save });
    byId<HTMLButtonElement>('btn-clear-save-result').click();
    byId<HTMLButtonElement>('result-save-format-story').click();
    byId<HTMLButtonElement>('result-save-download').click();
    await flush();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][1]).toBe('story');
    expect(byId('result-save-status').textContent).toBe('');
    ui.destroy();
    activeUI = null;
  });
});
