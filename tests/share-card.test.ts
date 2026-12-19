import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  cleanShareUsername,
  drawShareCard,
  renderShareCard,
  resolveShareCard,
  shareChallengeText,
  shareRankForScore,
  shareRowsFor,
  SHARE_LAYOUT,
  SHARE_SIZES,
} from '../src/share/shareCard';
import type { ShareCardData } from '../src/share/shareCard';
import {
  formatShareScore,
  resolveShareLocale,
  shareLine,
  SHARE_STRING_MAX,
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
import { goldFor, nextStarRuleText, silverFor, getLevel } from '../src/game/levels';
import { Game } from '../src/game/game';
import { CRATE_TIER_COLORS } from '../src/game/crates';
import { MODE_NAMES } from '../src/game/modes';

const ROOT = process.cwd();
const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=';

interface MockText {
  text: string;
  x: number;
  y: number;
  fontSize: number;
  color: string;
}

interface MockContext {
  ops: string[];
  fillTexts: MockText[];
  fills: string[];
  strokes: Array<{ color: string; lineWidth: number }>;
}

function createMockContext(): MockContext & Record<string, unknown> {
  const ops: string[] = [];
  const fillTexts: MockText[] = [];
  const fills: string[] = [];
  const strokes: Array<{ color: string; lineWidth: number }> = [];
  const state: Record<string, unknown> = {
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'round',
    lineJoin: 'round',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    lineDashOffset: 0,
    textAlign: 'start',
    textBaseline: 'alphabetic',
  };
  const gradient = () => ({ addColorStop: () => {} });
  const noop = () => {
    ops.push('noop');
  };
  const ctx: Record<string, unknown> = {
    ops,
    fillTexts,
    fills,
    strokes,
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
    fill: () => {
      ops.push('fill');
      fills.push(typeof state.fillStyle === 'string' ? state.fillStyle : 'gradient');
    },
    stroke: () => {
      ops.push('stroke');
      strokes.push({
        color: typeof state.strokeStyle === 'string' ? state.strokeStyle : 'gradient',
        lineWidth: Number(state.lineWidth) || 0,
      });
    },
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
      const match = /(\d+)px/.exec(String(state.font));
      fillTexts.push({
        text: String(text),
        x,
        y,
        fontSize: match ? Number(match[1]) : 0,
        color: typeof state.fillStyle === 'string' ? state.fillStyle : 'gradient',
      });
    },
    strokeText: () => ops.push('strokeText'),
    roundRect: noop,
    isPointInPath: () => false,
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
  return ctx as MockContext & Record<string, unknown>;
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

function seedSave(overrides: Record<string, unknown> = {}): void {
  const save = {
    v: 1,
    best: 12345,
    sparks: 500,
    owned: ['ship-starhopper'],
    skin: 'ship-starhopper',
    ...overrides,
  };
  window.localStorage.setItem('neonDodge.save', JSON.stringify(save));
}

function textsOf(): string[] {
  return ctx.fillTexts.map((entry) => entry.text);
}

function textAt(text: string): MockText | undefined {
  return ctx.fillTexts.find((entry) => entry.text === text);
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
  window.localStorage.clear();
  restoreOverrides();
  vi.restoreAllMocks();
});

describe('share strings V2', () => {
  it('ships the exact EN and zh table and keeps labels within the max lengths', () => {
    const exact: Array<[string, string, string]> = [
      ['share.button', 'SHARE CARD', '分享卡片'],
      ['share.score', 'SCORE', '分数'],
      ['share.best', 'BEST', '最佳'],
      ['share.newBest', 'NEW BEST', '新纪录'],
      ['share.mode', 'MODE', '模式'],
      ['share.level', 'LEVEL', '关卡'],
      ['share.stars', 'STARS', '星星'],
      ['share.challenge.cta', 'Try this level', '试试这一关'],
      ['share.challenge.level', 'Level {level}', '第 {level} 关'],
      ['share.noLinkNote', 'The picture has no link or QR code.', '图片不含链接或二维码。'],
      ['share.nextStar', 'NEXT STAR: {rule}', '下一颗星：{rule}'],
      ['share.rankRule', 'RANK BY SCORE ONLY', '评级只看分数'],
      ['share.rankLine', '{rank} · RANK BY SCORE ONLY', '{rank} · 评级只看分数'],
      ['share.hideName', 'HIDE NAME', '隐藏名字'],
      ['share.square', 'SQUARE', '方形'],
      ['share.story', 'STORY', '竖版'],
      ['share.save', 'SAVE IMAGE', '保存图片'],
      ['share.hint', 'PRESS AND HOLD TO SAVE', '长按保存图片'],
      ['share.close', 'CLOSE', '关闭'],
      ['share.noBest', 'NO BEST YET', '暂无最佳'],
    ];
    for (const [key, en, zh] of exact) {
      expect(SHARE_STRINGS.en[key as keyof typeof SHARE_STRINGS.en]).toBe(en);
      expect(SHARE_STRINGS.zh[key as keyof typeof SHARE_STRINGS.zh]).toBe(zh);
      const max = SHARE_STRING_MAX[key];
      expect(max).toBeTruthy();
      if (!en.includes('{') && !zh.includes('{')) {
        expect(en.length).toBeLessThanOrEqual(max[0]);
        expect(zh.length).toBeLessThanOrEqual(max[1]);
      }
    }
    expect(shareT('share.nextStar', 'en', { rule: 'CLEAR 40 s' })).toBe('NEXT STAR: CLEAR 40 s');
    expect(shareT('share.nextStar', 'zh', { rule: '通关 40 秒' })).toBe('下一颗星：通关 40 秒');
    expect(shareT('share.rankLine', 'en', { rank: 'ACE' })).toBe('ACE · RANK BY SCORE ONLY');
    expect(shareT('share.rankLine', 'zh', { rank: 'ACE' })).toBe('ACE · 评级只看分数');
    expect(shareLine(12345, 'en')).toBe('My best score: 12,345');
    expect(shareLine(12345, 'zh')).toBe('我的最高分：12,345');
    expect(formatShareScore(1234)).toBe('1,234');
    expect(resolveShareLocale('zh-CN')).toBe('zh');
    expect(resolveShareLocale('zh-Hans')).toBe('zh');
    expect(resolveShareLocale('en-US')).toBe('en');
    expect(resolveShareLocale('fr-FR')).toBe('en');
  });
});

describe('share card V2 renderer: size, budget and layout', () => {
  it('renders 1080x1080 square and 1080x1920 story as default and story formats', () => {
    seedSave({ skin: 'animal-red-panda', owned: ['ship-starhopper', 'animal-red-panda'] });
    const square = renderShareCard(
      { mode: 'campaign', score: 4321, best: 5000, level: 4, stars: 1, username: 'ACE_PILOT' },
      'square',
    );
    expect(square.format).toBe('square');
    expect(square.width).toBe(1080);
    expect(square.height).toBe(1080);
    expect(square.canvas.width).toBe(1080);
    expect(square.canvas.height).toBe(1080);
    expect(SHARE_SIZES).toEqual({
      square: { width: 1080, height: 1080 },
      story: { width: 1080, height: 1920 },
    });
    expect('landscape' in SHARE_SIZES).toBe(false);
    expect(square.dataUrl.startsWith('data:image/png')).toBe(true);
    expect(square.skinId).toBe('animal-red-panda');
    expect(square.rarityColor).toBe(CRATE_TIER_COLORS.rare);
    expect(square.rank).toBe('DODGER');
    expect(square.newBest).toBe(false);

    // Default format is square and HIDE NAME is ON, so the name is not drawn.
    const texts = textsOf();
    expect(texts).toContain(SHARE_TITLE);
    expect(texts).toContain('SCORE');
    expect(texts).toContain('4,321');
    expect(texts).toContain('BEST');
    expect(texts).toContain('5,000');
    expect(texts).toContain('MODE');
    expect(texts).toContain(MODE_NAMES.campaign.en);
    expect(texts).toContain('LEVEL');
    expect(texts).toContain('4');
    expect(texts).toContain('STARS');
    expect(texts).toContain('1/3');
    expect(texts).toContain('DODGER · RANK BY SCORE ONLY');
    expect(texts).toContain(SHARE_SITE);
    expect(texts).not.toContain('ACE_PILOT');
    expect(texts).toContain(`NEXT STAR: SCORE ${silverFor(4).toLocaleString('en-US')}`);

    // Exact geometry from the V2 brief.
    expect(textAt('BEST')?.y).toBe(SHARE_LAYOUT.square.rowsY);
    expect(textAt(MODE_NAMES.campaign.en)?.y).toBe(SHARE_LAYOUT.square.rowsY + 60);
    expect(textAt('LEVEL')?.y).toBe(SHARE_LAYOUT.square.rowsY + 120);
    expect(textAt('STARS')?.y).toBe(SHARE_LAYOUT.square.rowsY + 180);
    expect(textAt(`NEXT STAR: SCORE ${silverFor(4).toLocaleString('en-US')}`)?.y).toBe(740);
    expect(textAt(`NEXT STAR: SCORE ${silverFor(4).toLocaleString('en-US')}`)?.color).toBe('#2EE6D6');
    expect(SHARE_LAYOUT.square.badge).toMatchObject({ x: 872, y: 64, size: 144, radius: 16, border: 3 });
    expect(SHARE_LAYOUT.story.badge).toMatchObject({ x: 808, y: 260, size: 176, radius: 16, border: 3 });

    // Every text obeys the pass D text floor (48 px square).
    for (const entry of ctx.fillTexts) expect(entry.fontSize).toBeGreaterThanOrEqual(48);

    // Badge frame uses the live rarity colour, BG fill and 3 px border.
    expect(ctx.fills).toContain('#0B0F1A');
    expect(ctx.strokes.some((s) => s.color === CRATE_TIER_COLORS.rare && s.lineWidth === 3)).toBe(true);
    // Live skin art ran (many fills) and no additive/shadow layer was used.
    expect(ctx.ops.filter((op) => op === 'fill').length).toBeGreaterThan(30);

    // Switch to story: rows and name return at the exact story positions.
    ctx.fillTexts.length = 0;
    const story = renderShareCard(
      {
        mode: 'campaign',
        score: 4321,
        best: 5000,
        level: 4,
        stars: 1,
        username: 'ACE_PILOT',
        hideName: false,
      },
      'story',
    );
    expect(story.format).toBe('story');
    expect(story.width).toBe(1080);
    expect(story.height).toBe(1920);
    expect(story.canvas.width).toBe(1080);
    expect(story.canvas.height).toBe(1920);
    expect(story.username).toBe('ACE_PILOT');
    expect(textAt('BEST')?.y).toBe(920);
    expect(textAt(MODE_NAMES.campaign.en)?.y).toBe(1008);
    expect(textAt('LEVEL')?.y).toBe(1096);
    expect(textAt('STARS')?.y).toBe(1184);
    expect(textAt('ACE_PILOT')?.y).toBe(1320);
    expect(textAt(`NEXT STAR: SCORE ${silverFor(4).toLocaleString('en-US')}`)?.y).toBe(1196);
    for (const entry of ctx.fillTexts) {
      expect(entry.fontSize).toBeGreaterThanOrEqual(56);
      expect(entry.y).toBeGreaterThanOrEqual(250);
      expect(entry.y).toBeLessThanOrEqual(1670);
    }
  });

  it('keeps the additive and shadow budget empty and has no image files or timers', () => {
    const cardSrc = readFileSync(path.join(ROOT, 'src/share/shareCard.ts'), 'utf8');
    const previewSrc = readFileSync(path.join(ROOT, 'src/share/sharePreview.ts'), 'utf8');
    expect(cardSrc).not.toMatch(/shadowBlur|shadowColor|\blighter\b|drawImage|new Image|requestAnimationFrame|setInterval|setTimeout/);
    expect(cardSrc).not.toMatch(/@font-face|fonts\.googleapis|\.(png|jpe?g|webp|gif|svg)['"`]/);
    expect(cardSrc).toContain('reducedMotion: true');
    expect(cardSrc).toContain('drawOrbArt');
    expect(previewSrc).not.toMatch(/requestAnimationFrame|setInterval/);

    // Monitor every composite/blur write while drawing the live skin badge.
    const composite: string[] = [];
    const shadowWrites: string[] = [];
    const target = createMockContext();
    const monitored = new Proxy(target, {
      get(t, prop) {
        const value = Reflect.get(t, prop, t);
        if (typeof value === 'function') return value.bind(t);
        return value;
      },
      set(t, prop, value) {
        if (prop === 'globalCompositeOperation') composite.push(String(value));
        if (prop === 'shadowBlur' || prop === 'shadowColor') shadowWrites.push(String(prop));
        (t as Record<string, unknown>)[prop as string] = value;
        return true;
      },
    });
    const resolved = resolveShareCard({
      mode: 'campaign',
      skinId: 'animal-red-panda',
      ownedSkinIds: ['ship-starhopper', 'animal-red-panda'],
      score: 100,
      level: 2,
      stars: 1,
    });
    drawShareCard(monitored as unknown as CanvasRenderingContext2D, resolved, 'square');
    expect(composite.filter((value) => value !== 'source-over')).toHaveLength(0);
    expect(shadowWrites).toHaveLength(0);
    // Every glow stop in our card code stays at or below 12% alpha.
    const alphaMatches = Array.from(cardSrc.matchAll(/rgba\([^)]*?,\s*([0-9.]+)\)/g)).map((m) => Number(m[1]));
    expect(alphaMatches.length).toBeGreaterThan(0);
    expect(Math.max(...alphaMatches)).toBeLessThanOrEqual(0.12);
  });

  it('uses run score only for rank and marks NEW BEST only from real data', () => {
    expect(shareRankForScore(0)).toBe('ROOKIE');
    expect(shareRankForScore(999)).toBe('ROOKIE');
    expect(shareRankForScore(1000)).toBe('RUNNER');
    expect(shareRankForScore(3000)).toBe('DODGER');
    expect(shareRankForScore(6000)).toBe('ACE');
    expect(shareRankForScore(10000)).toBe('LEGEND');
    // A huge best never lifts a low run score.
    const low = resolveShareCard({ score: 50, best: 99999, mode: 'infinite' });
    expect(low.rank).toBe('ROOKIE');
    expect(low.rankLine).toBe('ROOKIE · RANK BY SCORE ONLY');
    expect(low.newBest).toBe(false);

    ctx.fillTexts.length = 0;
    renderShareCard({ mode: 'campaign', score: 3500, best: 100, previousBest: 100, level: 2, stars: 1 }, 'square');
    expect(textsOf()).toContain('NEW BEST');
    expect(textsOf()).toContain('DODGER · RANK BY SCORE ONLY');

    ctx.fillTexts.length = 0;
    const named = renderShareCard(
      { skinId: 'ship-starhopper', score: 42, level: 2, username: '  ACE_PILOT  ', hideName: false },
      'story',
    );
    expect(named.username).toBe('ACE_PILOT');
    expect(ctx.fillTexts.map((entry) => entry.text)).toContain('ACE_PILOT');
    expect(cleanShareUsername('ABCDEFGHIJKLMNOP')).toBe('ABCDEFGHIJKL');
    expect(cleanShareUsername('fuck')).toBe('Player');
    expect(cleanShareUsername('bad\u0000name')).toBe('badname');

    renderShareCard({ mode: 'infinite', score: 0, best: 0 }, 'square');
    expect(textsOf()).toContain('NO BEST YET');
    expect(textsOf()).not.toContain('NEW BEST');
  });

  it('closes the gap for hidden rows and hides LEVEL off campaign', () => {
    ctx.fillTexts.length = 0;
    renderShareCard({ mode: 'infinite', score: 500, best: 500 }, 'square');
    let texts = textsOf();
    expect(textAt('BEST')?.y).toBe(500);
    expect(textAt(MODE_NAMES.infinite.en)?.y).toBe(560);
    expect(texts).not.toContain('LEVEL');
    expect(texts).not.toContain('STARS');
    expect(texts.join(' ')).not.toContain('NEXT STAR');

    ctx.fillTexts.length = 0;
    renderShareCard({ mode: 'campaign', score: 500, best: 500, level: 6, stars: 0 }, 'square');
    texts = textsOf();
    expect(textAt('BEST')?.y).toBe(500);
    expect(textAt('MODE')?.y).toBe(560);
    expect(textAt('LEVEL')?.y).toBe(620);
    expect(texts).not.toContain('STARS');
    expect(texts).toContain(`NEXT STAR: CLEAR ${getLevel(6).target} s`);
  });

  it('supports English and simplified Chinese card labels, modes and star rules', () => {
    ctx.fillTexts.length = 0;
    renderShareCard(
      { mode: 'campaign', score: 7, best: 7, level: 4, stars: 2, locale: 'zh', newBest: true },
      'square',
    );
    const texts = textsOf();
    expect(texts).toContain('分数');
    expect(texts).toContain('最佳');
    expect(texts).toContain('新纪录');
    expect(texts).toContain('模式');
    expect(texts).toContain(MODE_NAMES.campaign.zh);
    expect(texts).toContain('关卡');
    expect(texts).toContain('星星');
    expect(texts).toContain('2/3');
    expect(texts).toContain('ROOKIE · 评级只看分数');
    expect(texts).toContain(`下一颗星：得分 ${goldFor(4).toLocaleString('en-US')}`);
    expect(texts).toContain(SHARE_TITLE);
    expect(texts).toContain(SHARE_SITE);
  });
});

describe('share card V2 skin badge and next-star', () => {
  it('draws the equipped owned skin, falls back to the starter, and never shows a locked skin', () => {
    seedSave({ skin: 'ship-astro-blaze', owned: ['ship-starhopper', 'ship-astro-blaze'] });
    const equipped = renderShareCard({ mode: 'infinite', score: 10 }, 'square');
    expect(equipped.skinId).toBe('ship-astro-blaze');
    expect(equipped.rarityColor).toBe(CRATE_TIER_COLORS.rare);

    // Empty save key -> starter.
    window.localStorage.clear();
    const empty = renderShareCard({ mode: 'infinite', score: 10 }, 'square');
    expect(empty.skinId).toBe('ship-starhopper');
    expect(empty.rarityColor).toBe(CRATE_TIER_COLORS.common);

    // Equipped but not owned -> starter.
    seedSave({ skin: 'ship-void-star', owned: ['ship-starhopper'] });
    const locked = renderShareCard({ mode: 'infinite', score: 10 }, 'square');
    expect(locked.skinId).toBe('ship-starhopper');

    // Explicit locked skin id is rejected too.
    seedSave({ skin: 'ship-starhopper', owned: ['ship-starhopper'] });
    const explicitLocked = resolveShareCard({ skinId: 'ship-void-star', ownedSkinIds: ['ship-starhopper'] });
    expect(explicitLocked.skinId).toBe('ship-starhopper');

    // The equipped key is never written by rendering.
    const before = window.localStorage.getItem('neonDodge.save');
    renderShareCard({ mode: 'campaign', score: 100, level: 1, stars: 1 }, 'story');
    expect(window.localStorage.getItem('neonDodge.save')).toBe(before);

    // Badge data is identical in every mode.
    const badges = (['infinite', 'campaign', 'duel', 'quick'] as const).map((mode) =>
      resolveShareCard({ mode, score: 100, level: 3, stars: 1 }),
    );
    for (const badge of badges) {
      expect(badge.skinId).toBe('ship-starhopper');
      expect(badge.rarityColor).toBe(CRATE_TIER_COLORS.common);
    }
  });

  it('shows the live next-star rule for 0, 1 and 2 stars, and hides it at 3 stars / non-campaign / missing rule', () => {
    const cases: Array<[number, string]> = [
      [0, `NEXT STAR: CLEAR ${getLevel(5).target} s`],
      [1, `NEXT STAR: SCORE ${silverFor(5).toLocaleString('en-US')}`],
      [2, `NEXT STAR: SCORE ${goldFor(5).toLocaleString('en-US')}`],
    ];
    for (const [stars, expected] of cases) {
      ctx.fillTexts.length = 0;
      renderShareCard({ mode: 'campaign', score: 100, level: 5, stars }, 'square');
      expect(textsOf()).toContain(expected);
      expect(expected).toBe(`NEXT STAR: ${nextStarRuleText(5, stars, 'en')}`);
      expect(textAt(expected)?.y).toBe(740);
      expect(textAt(expected)?.color).toBe('#2EE6D6');
    }

    for (const mode of ['infinite', 'duel', 'quick'] as const) {
      ctx.fillTexts.length = 0;
      renderShareCard({ mode, score: 100, level: 5, stars: 2 }, 'square');
      expect(textsOf().join(' ')).not.toContain('NEXT STAR');
    }

    ctx.fillTexts.length = 0;
    renderShareCard({ mode: 'campaign', score: 5000, best: 5000, level: 5, stars: 3 }, 'square');
    expect(textsOf().join(' ')).not.toContain('NEXT STAR');

    for (const missing of ['', '   ', null] as const) {
      ctx.fillTexts.length = 0;
      renderShareCard({ mode: 'campaign', score: 100, level: 5, stars: 1, nextStarRule: missing }, 'square');
      expect(textsOf().join(' ')).not.toContain('NEXT STAR');
    }
  });
});

describe('share card PASS L item 8 challenge hook', () => {
  it('draws a hook-only strip on a cleared level 23 run; the card keeps its level row', () => {
    ctx.fillTexts.length = 0;
    renderShareCard(
      { mode: 'campaign', cleared: true, score: 1200, best: 1200, level: 23, stars: 1, locale: 'en' },
      'square',
    );
    const en = textAt('Try this level');
    expect(en).toBeTruthy();
    expect(en?.x).toBe(540);
    expect(en?.y).toBe(SHARE_LAYOUT.square.challenge.y + SHARE_LAYOUT.square.challenge.height / 2);
    expect(en?.fontSize).toBeGreaterThanOrEqual(48);
    expect(en?.color).toBe('#35F2FF');
    expect(ctx.fills).toContain('#14102E');
    expect(ctx.strokes.some((s) => s.color === '#35F2FF' && s.lineWidth === SHARE_LAYOUT.square.challenge.stroke)).toBe(true);
    // The main block already draws LEVEL 23, so the strip does not repeat the label.
    expect(textAt('LEVEL')).toBeTruthy();
    expect(ctx.fillTexts.filter((t) => t.text === '23')).toHaveLength(1);
    expect(textsOf()).not.toContain('Level 23');

    ctx.fillTexts.length = 0;
    renderShareCard(
      { mode: 'campaign', cleared: true, score: 1200, best: 1200, level: 23, stars: 1, locale: 'zh' },
      'story',
    );
    const zh = textAt('试试这一关');
    expect(zh).toBeTruthy();
    expect(zh?.x).toBe(540);
    expect(zh?.y).toBe(SHARE_LAYOUT.story.challenge.y + SHARE_LAYOUT.story.challenge.height / 2);
    expect(zh?.fontSize).toBeGreaterThanOrEqual(56);
    expect(textAt('关卡')).toBeTruthy();
    expect(ctx.fillTexts.filter((t) => t.text === '23')).toHaveLength(1);
    expect(textsOf()).not.toContain('第 23 关');

    // Exact brief copy in both locales.
    expect(shareT('share.challenge.cta', 'en')).toBe('Try this level');
    expect(shareT('share.challenge.cta', 'zh')).toBe('试试这一关');
    expect(shareT('share.challenge.level', 'en', { level: 23 })).toBe('Level 23');
    expect(shareT('share.challenge.level', 'zh', { level: 23 })).toBe('第 23 关');
    expect(shareChallengeText(23, 'en', true)).toBe('Try this level · Level 23');
    expect(shareChallengeText(23, 'zh', true)).toBe('试试这一关 · 第 23 关');
    expect(shareT('share.noLinkNote', 'en')).toBe('The picture has no link or QR code.');
    expect(shareT('share.noLinkNote', 'zh')).toBe('图片不含链接或二维码。');
  });

  it('hides the strip for Daily Challenge, Duel, uncleared runs, other modes and missing or invalid levels', () => {
    const hidden: ShareCardData[] = [
      { mode: 'infinite', cleared: true, level: 23, stars: 1 },
      { mode: 'daily' as ShareCardData['mode'], cleared: true, level: 23, stars: 1 },
      { mode: 'duel', cleared: true, level: 23, stars: 1 },
      { mode: 'practice' as ShareCardData['mode'], cleared: true, level: 23, stars: 1 },
      { mode: 'quick', cleared: true, level: 23, stars: 1 },
      { mode: 'campaign', cleared: false, level: 23, stars: 0 },
      { mode: 'campaign', cleared: true, stars: 0 },
      { mode: 'campaign', cleared: true, level: 0, stars: 0 },
      { mode: 'campaign', cleared: true, level: 101, stars: 0 },
      { mode: 'campaign', cleared: true, level: Number.NaN, stars: 0 },
    ];
    for (const data of hidden) {
      ctx.fillTexts.length = 0;
      ctx.fills.length = 0;
      ctx.strokes.length = 0;
      renderShareCard(data, 'square');
      const joined = textsOf().join(' ');
      expect(joined).not.toContain('Try this level');
      expect(joined).not.toContain('试试这一关');
      expect(resolveShareCard(data).showChallenge).toBe(false);
      expect(resolveShareCard(data).challengeLine).toBeNull();
      expect(ctx.fills).not.toContain('#14102E');
      expect(ctx.strokes.some((s) => s.color === '#35F2FF')).toBe(false);
    }
  });

  it('fits level 100 and draws boss level 15 as a plain level number on one line', () => {
    (ctx as Record<string, unknown>).measureText = (text: string) => {
      const match = /(\d+)px/.exec(String(ctx.font));
      const size = match ? Number(match[1]) : 48;
      return { width: Array.from(String(text)).length * 0.58 * size } as TextMetrics;
    };
    for (const locale of ['en', 'zh'] as const) {
      for (const format of ['square', 'story'] as const) {
        ctx.fillTexts.length = 0;
        renderShareCard(
          { mode: 'campaign', cleared: true, score: 1200, best: 1500, level: 100, stars: 1, locale },
          format,
        );
        const box = SHARE_LAYOUT[format].challenge;
        expect(box.x).toBeGreaterThanOrEqual(72);
        expect(box.x + box.width).toBeLessThanOrEqual(1008);
        const hookText = locale === 'en' ? 'Try this level' : '试试这一关';
        const hook = textAt(hookText);
        expect(hook).toBeTruthy();
        expect(hook?.x).toBe(540);
        expect(hook?.y).toBe(box.y + box.height / 2);
        expect(hook?.fontSize).toBeGreaterThanOrEqual(box.minFont);
        expect(Array.from(hookText).length * 0.58 * Number(hook?.fontSize)).toBeLessThanOrEqual(box.width - 64 + 0.5);
        // Level 100 stays in the main card's level row on one line.
        const levelTexts = ctx.fillTexts.filter((t) => t.text === '100');
        expect(levelTexts).toHaveLength(1);
        expect(levelTexts[0].x).toBe(1008);
        expect(levelTexts[0].fontSize).toBeGreaterThanOrEqual(format === 'square' ? 48 : 56);
        expect(3 * 0.58 * levelTexts[0].fontSize).toBeLessThanOrEqual(680 + 0.5);
        expect(ctx.fillTexts.filter((t) => t.text === '1,200')).toHaveLength(1);
        for (const t of ctx.fillTexts) {
          expect(t.text).not.toContain('\n');
          expect(t.text).not.toMatch(/https?:\/\/|www\.|:\/\/|\bQR\b|qr code|二维码/i);
        }
      }
    }

    ctx.fillTexts.length = 0;
    renderShareCard(
      { mode: 'campaign', cleared: true, score: 900, best: 900, level: 15, stars: 1, locale: 'en' },
      'square',
    );
    expect(textAt('Try this level')).toBeTruthy();
    expect(ctx.fillTexts.filter((t) => t.text === '15')).toHaveLength(1);
    expect(textsOf().join(' ')).not.toMatch(/boss/i);
    expect(textsOf()).not.toContain('Level 15');
  });

  it('keeps the strip static under Reduce Motion/Calm and adds no URL, QR, key, reward or network call', () => {
    const base = { mode: 'campaign' as const, cleared: true, score: 1200, best: 1200, level: 23, stars: 1, hideName: true };
    for (const format of ['square', 'story'] as const) {
      ctx.fillTexts.length = 0;
      ctx.ops.length = 0;
      renderShareCard({ ...base, reducedMotion: false, calmPlay: false }, format);
      const normalTexts = ctx.fillTexts.map((t) => `${t.text}:${t.x}:${t.y}:${t.fontSize}:${t.color}`).join('|');
      const normalOps = ctx.ops.slice();
      ctx.fillTexts.length = 0;
      ctx.ops.length = 0;
      renderShareCard({ ...base, reducedMotion: true, calmPlay: true }, format);
      expect(ctx.fillTexts.map((t) => `${t.text}:${t.x}:${t.y}:${t.fontSize}:${t.color}`).join('|')).toBe(normalTexts);
      expect(ctx.ops).toEqual(normalOps);
    }

    ctx.fillTexts.length = 0;
    seedSave({ sparks: 500 });
    const saveBefore = window.localStorage.getItem('neonDodge.save');
    const keysBefore = Object.keys(window.localStorage).sort();
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    try {
      renderShareCard({ ...base, locale: 'en' }, 'square');
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
    expect(window.localStorage.getItem('neonDodge.save')).toBe(saveBefore);
    expect(Object.keys(window.localStorage).sort()).toEqual(keysBefore);

    const texts = textsOf();
    expect(texts).toContain('Try this level');
    expect(texts.join(' ')).not.toMatch(/https?:\/\/|www\.|:\/\/|\bQR\b|qr code|二维码/i);

    const gameSrc = readFileSync(path.join(ROOT, 'src/game/game.ts'), 'utf8');
    expect(gameSrc).toMatch(
      /openShareFromClear[\s\S]*?const normalClear = !this\.practiceMode && !this\.chainMode;[\s\S]*?const validLevel =[\s\S]*?Number\.isFinite\(runLevel\)[\s\S]*?Number\.isInteger\(runLevel\)[\s\S]*?runLevel >= 1[\s\S]*?runLevel <= MAX_LEVEL;[\s\S]*?cleared: normalClear && validLevel/,
    );
    expect(gameSrc).toMatch(/openShareFromClear[\s\S]*?level: runLevel \?\? 1,/);
    expect(gameSrc).toMatch(/openShareFromFail[\s\S]*?cleared: false/);
    expect(gameSrc).toMatch(/openShareFromGameOver[\s\S]*?cleared: false/);
    expect(gameSrc).toMatch(/openShareFromPreview[\s\S]*?cleared: false/);
    const cardSrc = readFileSync(path.join(ROOT, 'src/share/shareCard.ts'), 'utf8');
    expect(cardSrc).not.toMatch(/earnSparks|addSparks|localStorage\.setItem|qrcode|qrCode/i);
    expect(cardSrc).not.toMatch(/fetch\(|XMLHttpRequest|sendBeacon/);
  });

  it('wires the strip to a normal campaign clear only; practice and boss chain clears hide it', () => {
    type FakeClearGame = {
      screen: string;
      activeLevel: { id: number } | null;
      lastOutcome: { level: number; score: number; previousBest: number; newBest: boolean; stars: number } | null;
      practiceMode: boolean;
      chainMode: boolean;
      openShareCard(data: ShareCardData): void;
    };
    const callClear = (overrides: Partial<FakeClearGame> = {}): ShareCardData | null => {
      let opened: ShareCardData | null = null;
      const self: FakeClearGame = {
        screen: 'clear',
        activeLevel: { id: 23 },
        lastOutcome: { level: 23, score: 1200, previousBest: 1000, newBest: true, stars: 2 },
        practiceMode: false,
        chainMode: false,
        ...overrides,
        openShareCard(data) {
          opened = data;
        },
      };
      const method = (Game.prototype as unknown as { openShareFromClear: (this: FakeClearGame) => void }).openShareFromClear;
      method.call(self);
      return opened;
    };

    const normal = callClear();
    expect(normal).toMatchObject({ mode: 'campaign', level: 23, cleared: true });
    expect(resolveShareCard(normal).showChallenge).toBe(true);
    expect(resolveShareCard(normal).challengeLine).toBe('Try this level');

    for (const overrides of [{ practiceMode: true }, { chainMode: true }]) {
      const blocked = callClear(overrides);
      expect(blocked).toMatchObject({ mode: 'campaign', level: 23, cleared: false });
      expect(resolveShareCard(blocked).showChallenge).toBe(false);
      expect(resolveShareCard(blocked).challengeLine).toBeNull();
      ctx.fillTexts.length = 0;
      renderShareCard(blocked, 'square');
      expect(textsOf()).not.toContain('Try this level');
      expect(ctx.fills).not.toContain('#14102E');
    }

    const invalid = callClear({
      activeLevel: { id: 101 },
      lastOutcome: { level: 101, score: 1200, previousBest: 1000, newBest: false, stars: 2 },
    });
    expect(invalid).toMatchObject({ mode: 'campaign', level: 101, cleared: false });
    expect(resolveShareCard(invalid).showChallenge).toBe(false);
  });

  it('passes the same cleared rule to the result image path on clear, fail, practice and daily', () => {
    type FakeResultSaveGame = {
      screen: string;
      activeLevel: { id: number } | null;
      lastOutcome: { level: number; score: number; previousBest: number; newBest: boolean; stars: number } | null;
      lastFail: { level: number; score: number; best: number } | null;
      dailyChallengeResult: { score: number; best: number } | null;
      practiceMode: boolean;
      chainMode: boolean;
      username: string;
      save: { current: { skin: string; owned: string[] } };
      engine: { score: number };
      practiceLast: { level: number };
      pendingLevel: number;
      best: number;
    };
    const base: FakeResultSaveGame = {
      screen: 'clear',
      activeLevel: { id: 23 },
      lastOutcome: { level: 23, score: 1200, previousBest: 1000, newBest: true, stars: 2 },
      lastFail: null,
      dailyChallengeResult: null,
      practiceMode: false,
      chainMode: false,
      username: '',
      save: { current: { skin: 'ship-starhopper', owned: ['ship-starhopper'] } },
      engine: { score: 1200 },
      practiceLast: { level: 23 },
      pendingLevel: 23,
      best: 1000,
    };
    const callResult = (id: 'clear' | 'fail' | 'practice' | 'daily' | 'over', overrides: Partial<FakeResultSaveGame> = {}) => {
      const self = { ...base, ...overrides };
      const method = (
        Game.prototype as unknown as {
          resultSaveData: (this: FakeResultSaveGame, id: string) => Record<string, unknown> | null;
        }
      ).resultSaveData;
      return method.call(self, id);
    };

    expect(callResult('clear')).toMatchObject({ mode: 'campaign', level: 23, cleared: true });
    expect(callResult('clear', { practiceMode: true })).toMatchObject({ cleared: false });
    expect(callResult('clear', { chainMode: true })).toMatchObject({ cleared: false });
    expect(
      callResult('clear', {
        activeLevel: { id: 101 },
        lastOutcome: { level: 101, score: 1200, previousBest: 1000, newBest: false, stars: 2 },
      }),
    ).toMatchObject({ level: 101, cleared: false });
    expect(callResult('clear', { activeLevel: null, lastOutcome: { level: 0, score: 10, previousBest: 0, newBest: true, stars: 1 } })).toMatchObject({
      level: 0,
      cleared: false,
    });

    expect(
      callResult('fail', {
        screen: 'fail',
        lastFail: { level: 23, score: 100, best: 100 },
      }),
    ).toMatchObject({ mode: 'campaign', cleared: false });
    expect(
      callResult('practice', {
        screen: 'practice-result',
        practiceMode: true,
      }),
    ).toMatchObject({ mode: 'practice', cleared: false });
    expect(
      callResult('daily', {
        screen: 'daily-result',
        dailyChallengeResult: { score: 500, best: 600 },
      }),
    ).toMatchObject({ mode: 'daily', cleared: false });
    expect(
      callResult('over', {
        screen: 'gameover',
      }),
    ).toMatchObject({ mode: 'infinite', cleared: false });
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

    setNavigator({ clipboard: undefined });
    setDocumentProp('execCommand', undefined);
    await expect(copyShareLink()).resolves.toBe(false);
  });

  it('decodes PNG data URLs into files and guards Web Share feature detection', () => {
    const file = makeShareFile({
      dataUrl: TINY_PNG,
      width: 1080,
      height: 1080,
      skinId: 'ship-starhopper',
    });
    expect(file).not.toBeNull();
    expect(file?.type).toBe('image/png');
    expect(file?.name).toBe('neon-dodge-ship-starhopper-1080x1080.png');
    expect(dataUrlToBlob(TINY_PNG).type).toBe('image/png');
    expect(() => dataUrlToBlob('not-a-data-url')).toThrow();

    setNavigator({ share: undefined, canShare: undefined });
    expect(canShareFile(file)).toBe(false);
    setNavigator({ share: vi.fn(), canShare: undefined });
    expect(canShareFile(file)).toBe(false);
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
    const file = makeShareFile({ dataUrl: TINY_PNG, width: 1080, height: 1080, skinId: 'x' })!;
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

describe('share preview UI V2', () => {
  it('opens default square, persists format/hide-name, and reopens with the last format', () => {
    setNavigator({ share: undefined, canShare: undefined });
    const ui = openUI({
      mode: 'campaign',
      score: 1234,
      best: 2000,
      level: 4,
      stars: 1,
      username: 'ACE_PILOT',
      locale: 'en',
    });
    const root = byId('share-card');
    expect(root.hidden).toBe(false);
    expect(root.classList.contains('is-open')).toBe(true);
    expect(byId('share-title').textContent).toBe('SHARE CARD');
    expect(byId<HTMLButtonElement>('share-save').textContent).toBe('SAVE IMAGE');
    expect(byId<HTMLButtonElement>('share-copy').textContent).toBe('COPY LINK');
    expect(byId<HTMLButtonElement>('share-close').textContent).toBe('CLOSE');
    expect(byId('share-hint').textContent).toBe('PRESS AND HOLD TO SAVE');
    expect(byId('share-url').textContent).toBe(SHARE_SITE);
    expect(byId('share-note').textContent).toBe('The picture has no link or QR code.');
    expect(byId('share-note').hidden).toBe(false);
    expect(byId<HTMLButtonElement>('share-format-square').getAttribute('aria-pressed')).toBe('true');
    expect(byId<HTMLButtonElement>('share-format-story').getAttribute('aria-pressed')).toBe('false');
    expect(byId<HTMLButtonElement>('share-hide-name').textContent).toBe('HIDE NAME');
    expect(byId<HTMLButtonElement>('share-hide-name').getAttribute('aria-pressed')).toBe('true');
    expect(ui.currentFormat).toBe('square');
    expect(ui.hideNameState).toBe(true);
    // HIDE NAME defaults ON: the name is omitted from the preview image alt too.
    expect(byId<HTMLImageElement>('share-image').alt).not.toContain('ACE_PILOT');
    expect(canvasSizes[0]).toEqual({ width: 1080, height: 1080 });

    // Hiding is the default; toggling off shows the name and writes nd.shareHideName only.
    byId<HTMLButtonElement>('share-hide-name').click();
    expect(byId<HTMLButtonElement>('share-hide-name').getAttribute('aria-pressed')).toBe('false');
    expect(window.localStorage.getItem('nd.shareHideName')).toBe('false');
    expect(canvasSizes[canvasSizes.length - 1]).toEqual({ width: 1080, height: 1080 });

    // Story selection writes nd.shareFormat and renders 1080x1920.
    byId<HTMLButtonElement>('share-format-story').click();
    expect(window.localStorage.getItem('nd.shareFormat')).toBe('story');
    expect(byId<HTMLButtonElement>('share-format-story').getAttribute('aria-pressed')).toBe('true');
    expect(canvasSizes[canvasSizes.length - 1]).toEqual({ width: 1080, height: 1920 });

    // Only the two named preference keys are written; no new save key, no SPARKS change.
    const keys = Object.keys(window.localStorage).sort();
    expect(keys).toEqual(['nd.shareFormat', 'nd.shareHideName']);

    // Opening again uses the last format (story).
    ui.close();
    expect(byId('share-note').hidden).toBe(true);
    const before = canvasSizes.length;
    ui.open({ mode: 'infinite', score: 50, best: 50, locale: 'en' });
    expect(canvasSizes.length).toBe(before + 1);
    expect(canvasSizes[canvasSizes.length - 1]).toEqual({ width: 1080, height: 1920 });
    expect(byId<HTMLButtonElement>('share-format-story').getAttribute('aria-pressed')).toBe('true');
  });

  it('shows simplified Chinese controls and strings when the locale is zh', () => {
    setNavigator({ share: undefined, canShare: undefined });
    openUI({ mode: 'campaign', score: 88, level: 2, stars: 1, locale: 'zh' });
    expect(byId('share-title').textContent).toBe('分享卡片');
    expect(byId<HTMLButtonElement>('share-save').textContent).toBe('保存图片');
    expect(byId<HTMLButtonElement>('share-share').textContent).toBe('分享');
    expect(byId<HTMLButtonElement>('share-copy').textContent).toBe('复制链接');
    expect(byId<HTMLButtonElement>('share-close').textContent).toBe('关闭');
    expect(byId('share-hint').textContent).toBe('长按保存图片');
    expect(byId('share-note').textContent).toBe('图片不含链接或二维码。');
    expect(byId('share-note').hidden).toBe(false);
    expect(byId<HTMLButtonElement>('share-format-square').textContent).toBe('方形');
    expect(byId<HTMLButtonElement>('share-format-story').textContent).toBe('竖版');
    expect(byId<HTMLButtonElement>('share-hide-name').textContent).toBe('隐藏名字');
    expect(byId('share-line').textContent).toBe('我的最高分：88');
  });

  it('keeps the same card pixels for Reduce Motion and Calm Play, with instant CSS and no press scale', () => {
    seedSave({ skin: 'ship-starhopper', owned: ['ship-starhopper'] });
    const base = { mode: 'campaign' as const, score: 900, best: 900, level: 3, stars: 1, hideName: true };
    ctx.fillTexts.length = 0;
    renderShareCard({ ...base, reducedMotion: false, calmPlay: false }, 'square');
    const normalTexts = ctx.fillTexts.map((t) => `${t.text}:${t.x}:${t.y}:${t.fontSize}:${t.color}`).join('|');
    const normalOps = ctx.ops.slice();

    ctx.fillTexts.length = 0;
    ctx.ops.length = 0;
    renderShareCard({ ...base, reducedMotion: true, calmPlay: true }, 'square');
    const calmTexts = ctx.fillTexts.map((t) => `${t.text}:${t.x}:${t.y}:${t.fontSize}:${t.color}`).join('|');
    expect(calmTexts).toBe(normalTexts);
    expect(ctx.ops).toEqual(normalOps);

    const css = readFileSync(path.join(ROOT, 'src/share.css'), 'utf8');
    expect(css).toContain('transition: opacity 160ms ease');
    expect(css).toContain('prefers-reduced-motion: reduce');
    expect(css).toContain('transition: none !important');
    expect(css).toContain('transform: none !important');
    expect(css).not.toMatch(/@keyframes|animation-name|animation-duration/);

    const ui = openUI({ ...base, reducedMotion: true });
    expect(byId('share-card').classList.contains('share--reduce')).toBe(true);
    expect(byId('share-card').classList.contains('is-open')).toBe(true);
    ui.setCalmMode(true);
    expect(byId('share-card').classList.contains('share--calm')).toBe(true);
  });

  it('SAVE IMAGE makes no network call and Save/Close always work', () => {
    setNavigator({ share: undefined, canShare: undefined });
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    openUI({ mode: 'infinite', score: 500, best: 500, locale: 'en' });
    byId<HTMLButtonElement>('share-save').click();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(byId('share-status').textContent).toBe('Download started. If nothing happens, long-press the image.');
    byId<HTMLButtonElement>('share-close').click();
    expect(byId('share-card').hidden).toBe(true);
    vi.unstubAllGlobals();
  });

  it('copies the link from COPY LINK and shows visible copied / failed status', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setNavigator({ share: undefined, canShare: undefined, clipboard: { writeText } });
    openUI({ mode: 'infinite', score: 500, locale: 'en' });
    byId<HTMLButtonElement>('share-copy').click();
    await flushAsync();
    expect(writeText).toHaveBeenCalledWith(SHARE_URL);
    expect(byId('share-status').textContent).toBe('Link copied.');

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
    openUI({ mode: 'campaign', score: 4321, best: 5000, level: 5, stars: 1, locale: 'en' });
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
    expect(payload.files[0].name).toBe('neon-dodge-ship-starhopper-1080x1080.png');
    expect(byId('share-status').textContent).toBe('Shared.');

    setNavigator({
      share: vi.fn().mockRejectedValue(Object.assign(new Error('cancel'), { name: 'AbortError' })),
      canShare: () => true,
    });
    byId<HTMLButtonElement>('share-share').click();
    await flushAsync();
    expect(byId('share-status').textContent).toBe('Share cancelled. The image is still here to save.');
    expect(byId<HTMLImageElement>('share-image').hidden).toBe(false);
    expect(byId<HTMLButtonElement>('share-copy').hidden).toBe(false);

    setNavigator({
      share: vi.fn().mockRejectedValue(new Error('no sheet')),
      canShare: () => true,
    });
    byId<HTMLButtonElement>('share-share').click();
    await flushAsync();
    expect(byId('share-status').textContent).toBe('Sharing failed. Save the image or copy the link below.');
    expect(byId<HTMLButtonElement>('share-copy').hidden).toBe(false);
  });

  it('shows a visible error and keeps COPY LINK when card rendering fails', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const writeText = vi.fn().mockResolvedValue(undefined);
    setNavigator({ clipboard: { writeText } });
    openUI({ mode: 'infinite', score: 1, locale: 'en' });
    expect(byId('share-status').textContent).toBe('Could not draw the card on this device. You can still copy the link.');
    expect(byId<HTMLImageElement>('share-image').hidden).toBe(true);
    expect(byId('share-note').hidden).toBe(true);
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
    const ui = openUI({ mode: 'infinite', score: 1, locale: 'en' });
    expect(byId('share-card').hidden).toBe(false);
    expect(document.activeElement).toBe(byId('share-close-top'));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(byId('share-card').hidden).toBe(true);
    expect(document.activeElement).toBe(trigger);

    ui.open({ mode: 'infinite', score: 1, locale: 'en' });
    byId<HTMLButtonElement>('share-close').click();
    expect(byId('share-card').hidden).toBe(true);

    ui.open({ mode: 'infinite', score: 1, locale: 'en' });
    byId('share-card').click();
    expect(byId('share-card').hidden).toBe(true);
  });
});

describe('share card V2 result buttons and save keys', () => {
  it('places one 280x72 SHARE CARD button at the bottom of every result card', () => {
    const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const css = readFileSync(path.join(ROOT, 'src/share.css'), 'utf8');
    const game = readFileSync(path.join(ROOT, 'src/game/game.ts'), 'utf8');
    for (const id of ['btn-clear-share', 'btn-fail-share', 'btn-over-share']) {
      expect(html).toContain(`id="${id}"`);
      expect(html).toMatch(new RegExp(`id="${id}"[^>]*>SHARE CARD<`));
    }
    // Each result card has its button after its card__actions block.
    for (const screenId of ['screen-clear', 'screen-fail', 'screen-over']) {
      const start = html.indexOf(`id="${screenId}"`);
      expect(start).toBeGreaterThan(-1);
      const next = html.indexOf('<section', start + 10);
      const section = html.slice(start, next === -1 ? undefined : next);
      expect(section).toContain('card__actions');
      expect(section.indexOf('card__actions')).toBeLessThan(section.indexOf('share-result'));
      expect(section).toMatch(/<button id="btn-(clear|fail|over)-share" class="btn share-result"/);
    }
    expect(css).toMatch(/\.share-result\s*\{[^}]*width:\s*280px/);
    expect(css).toMatch(/\.share-result\s*\{[^}]*height:\s*72px/);
    expect(css).toMatch(/\.share-result\s*\{[^}]*border-radius:\s*16px/);
    expect(css).toMatch(/\.share-result\s*\{[^}]*border:\s*2px solid #2EE6D6/);
    expect(css).toMatch(/\.share-result\s*\{[^}]*background:\s*#0B0F1A/);
    expect(css).toMatch(/\.share-result\s*\{[^}]*font-size:\s*20px/);
    expect(game).toContain("wireShare('btn-fail-share'");
    expect(game).not.toMatch(/earnSparks\([^)]*share|share[^)]*earnSparks/i);
  });

  it('reads only the allowed preference and live skin keys, with no saveVersion change', () => {
    const cardSrc = readFileSync(path.join(ROOT, 'src/share/shareCard.ts'), 'utf8');
    const bitsSrc = readFileSync(path.join(ROOT, 'src/share/shareBits.ts'), 'utf8');
    const previewSrc = readFileSync(path.join(ROOT, 'src/share/sharePreview.ts'), 'utf8');
    const saveSrc = readFileSync(path.join(ROOT, 'src/game/save.ts'), 'utf8');
    expect(bitsSrc).toContain('nd.shareHideName');
    expect(bitsSrc).toContain('nd.shareFormat');
    expect(cardSrc).toContain('STORAGE_KEYS.save');
    expect(cardSrc).not.toMatch(/localStorage\.setItem|writeShareFormat|writeShareHideName/);
    expect(previewSrc).not.toMatch(/localStorage\.setItem|neonDodge\.(save|best|campaign|username)/);
    expect(saveSrc).toContain('export const SAVE_VERSION = 3;');
    expect(saveSrc).not.toContain('nd.shareHideName');
    expect(saveSrc).not.toContain('nd.shareFormat');
    expect(cardSrc).toContain('resolveShareCard');
    // Mode names and next-star rules come from live modules, not hard-coded copies in the renderer.
    expect(cardSrc).toContain("from '../game/modes'");
    expect(cardSrc).toContain("from '../game/levels'");
    expect(cardSrc).not.toContain('DUEL A FRIEND');
    expect(cardSrc).not.toContain('SCORE ${');
  });

  it('hides the name by default and truncates player names to 12 chars', () => {
    expect(cleanShareUsername('  ACE_PILOT  ')).toBe('ACE_PILOT');
    expect(cleanShareUsername('ABCDEFGHIJKLMNOP')).toBe('ABCDEFGHIJKL');
    expect(cleanShareUsername('bad\u0000name')).toBe('badname');
    const hiddenByDefault = resolveShareCard({ username: 'ACE_PILOT' });
    expect(hiddenByDefault.hideName).toBe(true);
    expect(hiddenByDefault.username).toBe('');
    expect(hiddenByDefault.showName).toBe(false);
    const shown = resolveShareCard({ username: 'ACE_PILOT', hideName: false });
    expect(shown.username).toBe('ACE_PILOT');
    expect(shown.showName).toBe(true);
    const missingEn = resolveShareCard({ username: '', hideName: false, locale: 'en' });
    expect(missingEn.showName).toBe(true);
    expect(missingEn.username).toBe('Player');
    const hiddenZh = resolveShareCard({ username: null, hideName: false, locale: 'zh' });
    expect(hiddenZh.showName).toBe(true);
    expect(hiddenZh.username).toBe('玩家');
    ctx.fillTexts.length = 0;
    const placeholderCard = renderShareCard(
      { mode: 'infinite', score: 42, username: '', hideName: false, locale: 'zh' },
      'story',
    );
    expect(placeholderCard.username).toBe('玩家');
    expect(textsOf()).toContain('玩家');
    expect(shareRowsFor(resolveShareCard({ mode: 'campaign', score: 10, level: 2, stars: 1 })).map((r) => r.key)).toEqual([
      'best',
      'mode',
      'level',
      'stars',
    ]);
  });
});

describe('moderation hidden own name in share and result image data', () => {
  it('passes no username to the share card or result image when the board marks the name hidden', () => {
    type HiddenFakeGame = {
      screen: string;
      activeLevel: { id: number } | null;
      lastOutcome: { level: number; score: number; previousBest: number; newBest: boolean; stars: number } | null;
      practiceMode: boolean;
      chainMode: boolean;
      username: string;
      lastFail: null;
      dailyChallengeResult: null;
      save: { current: { skin: string; owned: string[] } };
      engine: { score: number };
      practiceLast: { level: number };
      pendingLevel: number;
      best: number;
      board: { isNameHidden: (name: string) => boolean };
      openShareCard(data: ShareCardData): void;
    };
    const base: HiddenFakeGame = {
      screen: 'clear',
      activeLevel: { id: 23 },
      lastOutcome: { level: 23, score: 1200, previousBest: 1000, newBest: true, stars: 2 },
      practiceMode: false,
      chainMode: false,
      username: 'BADNAME',
      lastFail: null,
      dailyChallengeResult: null,
      save: { current: { skin: 'ship-starhopper', owned: ['ship-starhopper'] } },
      engine: { score: 1200 },
      practiceLast: { level: 23 },
      pendingLevel: 23,
      best: 1000,
      board: { isNameHidden: () => true },
      openShareCard(data) {
        opened = data;
      },
    };
    let opened: ShareCardData | null = null;
    const self = { ...base };
    const clearMethod = (
      Game.prototype as unknown as { openShareFromClear: (this: HiddenFakeGame) => void }
    ).openShareFromClear;
    clearMethod.call(self);
    expect(opened).not.toBeNull();
    expect(opened!.username).toBeUndefined();

    const dataMethod = (
      Game.prototype as unknown as {
        resultSaveData: (this: HiddenFakeGame, id: string) => Record<string, unknown> | null;
      }
    ).resultSaveData;
    const hiddenResult = dataMethod.call(self, 'clear');
    expect(hiddenResult).toMatchObject({ username: null });
    const visible = dataMethod.call({ ...self, board: { isNameHidden: () => false } }, 'clear');
    expect(visible).toMatchObject({ username: 'BADNAME' });
  });
});
