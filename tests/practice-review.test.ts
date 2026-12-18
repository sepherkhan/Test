import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Game } from '../src/game/game';
import { CHAIN_COUNTDOWN_MS } from '../src/game/bossChain';
import { SAVE_VERSION } from '../src/game/save';
import { STRINGS, t } from '../src/game/strings';
import {
  PRACTICE_REVIEW_KEY,
  PRACTICE_REVIEW_MAX_BYTES,
  PRACTICE_REVIEW_MAX_HITS,
  PRACTICE_REVIEW_MAX_MS,
  PRACTICE_REVIEW_MAX_PATH,
  PracticeReviewRecorder,
  buildPracticeReviewSr,
  clearPracticeReview,
  downsamplePathToOneSecond,
  formatReviewClock,
  formatReviewSpokenTime,
  hasPracticeReview,
  levelAtTime,
  readPracticeReview,
  sanitizePracticeReview,
  savePracticeReview,
  serializePracticeReview,
  type PracticeReviewRun,
} from '../src/game/practiceReview';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS = readFileSync(path.join(ROOT, 'src/style.css'), 'utf8');
const UI_SOURCE = readFileSync(path.join(ROOT, 'src/ui/ui.ts'), 'utf8');
const REVIEW_SOURCE = readFileSync(path.join(ROOT, 'src/game/practiceReview.ts'), 'utf8');
const BODY = HTML.match(/<body[^>]*>([\s\S]*?)<\/body>/)?.[1] ?? '';
const MARKUP = BODY.replace(/<script[\s\S]*?<\/script>/g, '');
const REVIEW_CSS_RAW = CSS.slice(
  CSS.indexOf('PASS L ITEM 6: PRACTICE REPLAY REVIEW'),
  CSS.indexOf('SHOP SCREEN (21-CRATE GRID + SHEET)'),
);
const REVIEW_CSS = REVIEW_CSS_RAW.slice(REVIEW_CSS_RAW.indexOf('*/') + 2).replace(/\/\*[\s\S]*?\*\//g, '');

const NATIVE_SET_ITEM = Storage.prototype.setItem;
let game: Game | null = null;
let frameClock = 0;
let fetchCalls = 0;
const fetchSpy = vi.fn(() => {
  fetchCalls += 1;
  throw new Error('network is not allowed in Practice Replay Review');
});

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
}

function click(id: string): void {
  byId(id).click();
}

function dispose(): void {
  if (game) {
    try {
      game.destroy();
    } catch {
      /* ignore */
    }
    game = null;
  }
  document.body.innerHTML = '';
}

function freshMenu(): Game {
  window.localStorage.clear();
  document.body.innerHTML = MARKUP;
  game = new Game();
  click('btn-launch-start');
  expect(game.debugState().screen).toBe('menu');
  return game;
}

function stepFrames(g: Game, count: number, dtMs = 16): void {
  const frame = (g as unknown as { frame: (now: number) => void }).frame.bind(g);
  for (let i = 0; i < count; i++) {
    frameClock = Math.max(frameClock + dtMs, performance.now() + dtMs);
    frame(frameClock);
  }
}

function seedCleared(g: Game, levels: number[]): void {
  g.debugMergeCampaign({
    levels: Object.fromEntries(levels.map((level) => [String(level), { cleared: true, stars: 3, best: 1 }])),
    lateUnlocked: false,
  });
}

function storageSnapshot(): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (let i = 0; i < window.localStorage.length; i += 1) {
    const key = window.localStorage.key(i);
    if (key) out[key] = window.localStorage.getItem(key);
  }
  return out;
}

function advanceCountdown(): void {
  vi.advanceTimersByTime(CHAIN_COUNTDOWN_MS);
}

function sampleRun(overrides: Partial<PracticeReviewRun> = {}): PracticeReviewRun {
  return {
    v: 1,
    timeMs: 72_000,
    cut: false,
    bestReach: 3,
    segments: [[0, 3]],
    path: [
      [0, 480, 850],
      [500, 500, 850],
      [1000, 540, 840],
    ],
    hits: [{ t: 14_000, x: 520, y: 840 }],
    ...overrides,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  frameClock = 0;
  fetchCalls = 0;
  window.localStorage.clear();
  document.body.innerHTML = '';
  const spy = function (this: Storage, key: string, value: string) {
    return NATIVE_SET_ITEM.call(this, key, value);
  };
  Object.defineProperty(window.localStorage, 'setItem', { configurable: true, writable: true, value: spy });
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal('fetch', fetchSpy);
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} });
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
    const noop = () => {};
    const gradient = () => ({ addColorStop: noop });
    return new Proxy(
      {
        measureText: (text: string) => ({ width: text.length * 8 }),
        createLinearGradient: gradient,
        createRadialGradient: gradient,
        createPattern: () => null,
        getLineDash: () => [],
      },
      { get: (target, prop) => (prop in target ? target[prop as keyof typeof target] : noop), set: () => true },
    ) as unknown as CanvasRenderingContext2D;
  });
});

afterEach(() => {
  dispose();
  Object.defineProperty(window.localStorage, 'setItem', {
    configurable: true,
    writable: true,
    value: NATIVE_SET_ITEM,
  });
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('practice review pure caps and storage', () => {
  it('uses the exact key, caps and save version', () => {
    expect(PRACTICE_REVIEW_KEY).toBe('nd.st.pracLast');
    expect(PRACTICE_REVIEW_MAX_PATH).toBe(360);
    expect(PRACTICE_REVIEW_MAX_HITS).toBe(20);
    expect(PRACTICE_REVIEW_MAX_MS).toBe(180_000);
    expect(PRACTICE_REVIEW_MAX_BYTES).toBe(6 * 1024);
    expect(SAVE_VERSION).toBe(3);
  });

  it('records 2/s up to 360 path points, caps hits at 20 and cuts at 180 s', () => {
    const rec = new PracticeReviewRecorder();
    rec.startSegment(0, 15);
    for (let ms = 0; ms <= 200_000; ms += 500) rec.sample(ms, 500, 850);
    for (let i = 0; i < 25; i += 1) rec.addHit(1000 + i * 3000, 400 + i, 700);
    rec.addHit(190_000, 1, 2);
    const run = rec.finish(200_000);
    expect(run.path).toHaveLength(360);
    expect(run.path[0][0]).toBe(0);
    expect(run.path[359][0]).toBe(179_500);
    expect(run.path.every((p) => p[0] <= 180_000)).toBe(true);
    expect(run.hits).toHaveLength(20);
    expect(run.hits.every((hit) => Object.keys(hit).sort().join(',') === 't,x,y')).toBe(true);
    expect(run.hits.every((hit) => hit.t <= 180_000)).toBe(true);
    expect(run.timeMs).toBe(180_000);
    expect(run.cut).toBe(true);
    expect(run.bestReach).toBe(15);
  });

  it('does not flag cut at exactly 180 s and keeps hits at their level via segments', () => {
    const rec = new PracticeReviewRecorder();
    rec.startSegment(0, 15);
    rec.startSegment(60_000, 30);
    rec.sample(0, 500, 850);
    rec.sample(500, 520, 840);
    rec.addHit(72_000, 520, 840);
    const run = rec.finish(180_000);
    expect(run.timeMs).toBe(180_000);
    expect(run.cut).toBe(false);
    expect(run.bestReach).toBe(30);
    expect(levelAtTime(run.segments, 14_000)).toBe(15);
    expect(levelAtTime(run.segments, 72_000)).toBe(30);
  });

  it('enforces the 6 KB cap by downsampling path to 1/s and keeping all hits', () => {
    const path: PracticeReviewRun['path'] = [];
    for (let i = 1; i <= 360; i += 1) path.push([i * 500, 1000, 1000]);
    const hits = Array.from({ length: 20 }, (_, i) => ({ t: 1000 + i * 1000, x: 1000, y: 1000 }));
    const run = sampleRun({ path, hits, timeMs: 180_000, cut: false });
    const rawBytes = new TextEncoder().encode(JSON.stringify(run)).length;
    expect(rawBytes).toBeGreaterThan(PRACTICE_REVIEW_MAX_BYTES);

    const text = serializePracticeReview(run);
    expect(new TextEncoder().encode(text).length).toBeLessThanOrEqual(PRACTICE_REVIEW_MAX_BYTES);
    const parsed = JSON.parse(text) as PracticeReviewRun;
    expect(parsed.path.length).toBe(180);
    expect(parsed.path[0][0]).toBe(500);
    expect(parsed.path[179][0]).toBe(179_000);
    expect(parsed.hits).toHaveLength(20);
    expect(downsamplePathToOneSecond(path)).toHaveLength(180);
  });

  it('drops the path first and still keeps hits when a tiny cap is still over', () => {
    const path = Array.from({ length: 360 }, (_, i) => [(i + 1) * 500, 1000, 1000] as [number, number, number]);
    const hits = Array.from({ length: 4 }, (_, i) => ({ t: i * 1000, x: 900, y: 900 }));
    const run = sampleRun({ path, hits });
    expect(new TextEncoder().encode(JSON.stringify(run)).length).toBeGreaterThan(2000);
    const text = serializePracticeReview(run, 2000);
    expect(new TextEncoder().encode(text).length).toBeLessThanOrEqual(2000);
    const parsed = JSON.parse(text) as PracticeReviewRun;
    expect(parsed.path).toEqual([]);
    expect(parsed.hits).toHaveLength(4);
  });

  it('sanitizes bad data, saves one run and clears only nd.st.pracLast', () => {
    expect(sanitizePracticeReview(null)).toBeNull();
    expect(sanitizePracticeReview('{')).toBeNull();
    expect(sanitizePracticeReview('{}')).toBeNull();
    expect(sanitizePracticeReview('[]')).toBeNull();
    expect(hasPracticeReview()).toBe(false);

    window.localStorage.setItem('keep.me', '1');
    const run = sampleRun();
    const saved = savePracticeReview(run);
    expect(saved).not.toBeNull();
    expect(window.localStorage.getItem(PRACTICE_REVIEW_KEY)).toBe(saved);
    expect(hasPracticeReview()).toBe(true);
    expect(readPracticeReview()).toMatchObject({ timeMs: 72_000, bestReach: 3 });
    expect(readPracticeReview()?.hits).toEqual([{ t: 14_000, x: 520, y: 840 }]);

    clearPracticeReview();
    expect(window.localStorage.getItem(PRACTICE_REVIEW_KEY)).toBeNull();
    expect(window.localStorage.getItem('keep.me')).toBe('1');
    expect(hasPracticeReview()).toBe(false);
    expect(readPracticeReview()).toBeNull();
  });
});

describe('practice review exact copy and static markup', () => {
  it('has the exact EN and zh strings and key parity', () => {
    const expected: Array<[string, string, string]> = [
      ['practice.review.button', 'Review last run', '回顾上一局'],
      ['practice.review.title', 'Practice review', '练习回顾'],
      ['practice.review.legendPath', 'Your path', '你的路线'],
      ['practice.review.legendHit', 'Hit here', '受击位置'],
      ['practice.review.time', 'Run time: {time}', '用时：{time}'],
      ['practice.review.hits', 'Hits: {n}', '受击：{n} 次'],
      ['practice.review.bestReach', 'Best reach: {n}', '最远到达：{n}'],
      ['practice.review.hitAt', 'Hit {i} at {time}', '第 {i} 次受击 {time}'],
      ['practice.review.empty', 'No practice run to review yet.', '还没有可回顾的练习对局。'],
      ['practice.review.clear', 'Clear review', '清除记录'],
      ['practice.review.confirm', 'Clear this practice review?', '清除这份练习回顾？'],
      ['practice.review.cut', 'Replay cut at 3:00.', '回顾在 3:00 处截断。'],
    ];
    for (const [key, en, zh] of expected) {
      expect(t(key, 'en')).toBe(en);
      expect(t(key, 'zh')).toBe(zh);
    }
    expect(Object.keys(STRINGS.en).filter((key) => key.startsWith('practice.') || key.startsWith('medal.'))).toEqual(
      Object.keys(STRINGS.zh).filter((key) => key.startsWith('practice.') || key.startsWith('medal.')),
    );
  });

  it('formats clocks, spoken time and the SR block exactly (EN + zh)', () => {
    expect(formatReviewClock(72_000)).toBe('01:12');
    expect(formatReviewClock(14_000)).toBe('00:14');
    expect(formatReviewClock(180_000)).toBe('03:00');
    expect(formatReviewSpokenTime(72_000, 'en')).toBe('1 minute 12 seconds');
    expect(formatReviewSpokenTime(14_000, 'en')).toBe('0 minutes 14 seconds');
    expect(formatReviewSpokenTime(72_000, 'zh')).toBe('1 分 12 秒');
    expect(formatReviewSpokenTime(14_000, 'zh')).toBe('0 分 14 秒');

    const run = sampleRun({
      timeMs: 72_000,
      segments: [[0, 3]],
      hits: [
        { t: 14_000, x: 1, y: 2 },
        { t: 20_000, x: 3, y: 4 },
        { t: 30_000, x: 5, y: 6 },
        { t: 40_000, x: 7, y: 8 },
      ],
    });
    expect(buildPracticeReviewSr(run, 'en')).toBe(
      'Practice review. Run time 1 minute 12 seconds. Hits 4. Hit at 0 minutes 14 seconds, level 3. Hit at 0 minutes 20 seconds, level 3. Hit at 0 minutes 30 seconds, level 3. Hit at 0 minutes 40 seconds, level 3.',
    );
    expect(buildPracticeReviewSr(run, 'zh')).toBe(
      '练习回顾。用时 1 分 12 秒。受击 4 次。受击于 0 分 14 秒，第 3 关。受击于 0 分 20 秒，第 3 关。受击于 0 分 30 秒，第 3 关。受击于 0 分 40 秒，第 3 关。',
    );
    const cut = sampleRun({ timeMs: 180_000, cut: true, hits: [] });
    expect(buildPracticeReviewSr(cut, 'en')).toContain('Replay cut at 3:00.');
    expect(buildPracticeReviewSr(cut, 'zh')).toContain('回顾在 3:00 处截断。');
  });

  it('has static canvas hidden from SR, text alternative and no review rAF/animation', () => {
    expect(HTML).toContain('id="screen-practice-review"');
    expect(HTML).toMatch(/<canvas[^>]*id="practice-review-canvas"[^>]*aria-hidden="true"[^>]*role="presentation"/);
    expect(HTML).toContain('id="practice-review-sr" class="sr-only"');
    expect(HTML).toContain('id="btn-practice-review"');
    expect(HTML).toContain('id="btn-chain-review"');
    expect(HTML).toContain('id="btn-levels-practice-review"');
    expect(HTML).toContain('id="btn-practice-review-intro"');
    expect(REVIEW_CSS).toContain('transition: none !important;');
    expect(REVIEW_CSS).toContain('animation: none !important;');
    expect(REVIEW_CSS).toContain("data-reduce-motion='true'");
    expect(REVIEW_CSS).toContain("data-calm='true'");
    expect(REVIEW_CSS).not.toMatch(/@keyframes/i);
    for (const match of REVIEW_CSS.matchAll(/\btransition\s*:\s*([^;]+);/gi)) {
      expect(match[1].trim().startsWith('none')).toBe(true);
    }
    for (const match of REVIEW_CSS.matchAll(/\banimation\s*:\s*([^;]+);/gi)) {
      expect(match[1].trim().startsWith('none')).toBe(true);
    }
    for (const match of REVIEW_CSS.matchAll(/#([0-9a-f]{6})\b/gi)) {
      const hex = match[1];
      const [r, g, b] = [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
      expect(!(r >= 160 && r > g * 1.45 && r > b * 1.45), `reddish color #${hex}`).toBe(true);
    }
    expect(REVIEW_CSS).not.toMatch(/\bred\b/i);

    expect(REVIEW_SOURCE).not.toMatch(/requestAnimationFrame|setInterval|setTimeout|fetch\(|XMLHttpRequest|WebSocket|sendBeacon/);
    const drawStart = UI_SOURCE.indexOf('private drawPracticeReviewCanvas');
    const showEnd = UI_SOURCE.indexOf('/** Fill the clear card', UI_SOURCE.indexOf('showPracticeReview(run'));
    const reviewUiCode = UI_SOURCE.slice(drawStart, showEnd);
    expect(drawStart).toBeGreaterThan(-1);
    expect(showEnd).toBeGreaterThan(drawStart);
    expect(reviewUiCode).not.toMatch(/requestAnimationFrame|setInterval|setTimeout/);
  });
});

describe('practice review real game flow', () => {
  it('saves a finished practice run, shows the review and keeps SPARKS/save version/network untouched', () => {
    const g = freshMenu();
    seedCleared(g, [15]);
    const beforeSparks = g.debugState().save.sparks;
    const saveBefore = JSON.stringify(g.debugState().save);
    fetchSpy.mockClear();
    fetchCalls = 0;

    expect(byId('btn-practice-review').hidden).toBe(true);
    expect(byId('levels-practice-review').hidden).toBe(true);
    expect(byId('btn-levels-practice-review').textContent).toBe('Review last run');

    expect(g.debugStartPractice(15)).toBe(true);
    expect(window.localStorage.getItem(PRACTICE_REVIEW_KEY)).toBeNull();
    g.debugSetTime(14);
    g.debugKill(0);
    g.debugPracticeFinish(72_000, true);
    expect(g.debugState().screen).toBe('practice-result');

    const raw = window.localStorage.getItem(PRACTICE_REVIEW_KEY);
    expect(raw).not.toBeNull();
    expect(new TextEncoder().encode(raw!).length).toBeLessThanOrEqual(PRACTICE_REVIEW_MAX_BYTES);
    const stored = JSON.parse(raw!) as PracticeReviewRun;
    expect(stored.timeMs).toBe(72_000);
    expect(stored.cut).toBe(false);
    expect(stored.bestReach).toBe(15);
    expect(stored.segments).toEqual([[0, 15]]);
    expect(stored.hits).toHaveLength(1);
    expect(stored.hits[0]).toMatchObject({ t: 14_000 });
    expect(stored.path.length).toBeGreaterThan(0);
    expect(stored.path.length).toBeLessThanOrEqual(360);

    expect(byId('btn-practice-review').hidden).toBe(false);
    expect(byId('btn-practice-review').textContent).toBe('Review last run');
    expect(g.debugState().save.sparks).toBe(beforeSparks);
    expect(JSON.stringify(g.debugState().save)).toBe(saveBefore);
    expect(g.debugState().save.v).toBe(3);
    expect(SAVE_VERSION).toBe(3);
    expect(fetchCalls).toBe(0);
    expect(fetchSpy).not.toHaveBeenCalled();

    click('btn-practice-review');
    expect(g.debugState().screen).toBe('practice-review');
    expect(byId('practice-review-title').textContent).toBe('Practice review');
    expect(byId('practice-review-legend-path').textContent).toBe('Your path');
    expect(byId('practice-review-legend-hit').textContent).toBe('Hit here');
    expect(byId('practice-review-time').textContent).toBe('Run time: 01:12');
    expect(byId('practice-review-hits').textContent).toBe('Hits: 1');
    expect(byId('practice-review-best').textContent).toBe('Best reach: 15');
    expect(byId('practice-review-cut').hidden).toBe(true);
    expect(byId('practice-review-hit-list').textContent).toBe('Hit 1 at 00:14');
    expect(byId('practice-review-sr').textContent).toBe(
      'Practice review. Run time 1 minute 12 seconds. Hits 1. Hit at 0 minutes 14 seconds, level 15.',
    );
    expect(byId('practice-review-canvas').getAttribute('aria-hidden')).toBe('true');
    expect(byId('practice-review-canvas').getAttribute('role')).toBe('presentation');
    expect(fetchCalls).toBe(0);

    click('btn-practice-review-back');
    expect(g.debugState().screen).toBe('practice-result');
    click('btn-practice-back');
    expect(g.debugState().screen).toBe('levels');
    expect(byId('levels-practice-review').hidden).toBe(false);
    expect(byId('btn-levels-practice-review').textContent).toBe('Review last run');
  });

  it('shows the empty state and clears with two taps, removing only nd.st.pracLast', () => {
    const g = freshMenu();
    seedCleared(g, [15]);
    expect(g.debugStartPractice(15)).toBe(true);
    expect(g.debugPracticeFinish(30_000, true)).toBe(true);
    const before = storageSnapshot();
    expect(before[PRACTICE_REVIEW_KEY]).toBeTruthy();

    click('btn-practice-review');
    expect(g.debugState().screen).toBe('practice-review');
    expect(byId('practice-review-actions').hidden).toBe(false);
    expect(byId('practice-review-confirm').hidden).toBe(true);
    expect(byId('practice-review-empty').hidden).toBe(true);

    click('btn-practice-review-clear');
    expect(byId('practice-review-confirm').hidden).toBe(false);
    expect(byId('practice-review-confirm-text').textContent).toBe('Clear this practice review?');
    expect(byId('practice-review-actions').hidden).toBe(true);
    expect(window.localStorage.getItem(PRACTICE_REVIEW_KEY)).toBe(before[PRACTICE_REVIEW_KEY]);
    expect(byId('practice-review-hit-list').textContent).toBe('');

    click('btn-practice-review-clear-cancel');
    expect(byId('practice-review-confirm').hidden).toBe(true);
    expect(byId('practice-review-actions').hidden).toBe(false);
    expect(window.localStorage.getItem(PRACTICE_REVIEW_KEY)).toBe(before[PRACTICE_REVIEW_KEY]);

    click('btn-practice-review-clear');
    click('btn-practice-review-clear-confirm');
    const after = storageSnapshot();
    expect(window.localStorage.getItem(PRACTICE_REVIEW_KEY)).toBeNull();
    for (const key of Object.keys(before)) {
      if (key === PRACTICE_REVIEW_KEY) continue;
      expect(after[key], `key ${key}`).toBe(before[key]);
    }
    expect(Object.keys(after)).not.toContain(PRACTICE_REVIEW_KEY);
    expect(g.debugState().screen).toBe('practice-review');
    expect(byId('practice-review-empty').hidden).toBe(false);
    expect(byId('practice-review-empty').textContent).toBe('No practice run to review yet.');
    expect(byId('practice-review-body').hidden).toBe(true);
    expect(byId('btn-practice-review-clear').hidden).toBe(true);
    expect(byId('practice-review-confirm').hidden).toBe(true);
    expect(g.debugState().practiceReview.available).toBe(false);
    expect(fetchCalls).toBe(0);

    click('btn-practice-review-back');
    expect(g.debugState().screen).toBe('practice-result');
    expect(byId('btn-practice-review').hidden).toBe(true);
  });

  it('hides the new-player button, shows empty copy only on the review screen and shows zero hits with the hit legend', () => {
    const g = freshMenu();
    expect(byId('btn-practice-review').hidden).toBe(true);
    expect(byId('btn-chain-review').hidden).toBe(true);
    expect(byId('levels-practice-review').hidden).toBe(true);
    expect(byId('practice-review-row').hidden).toBe(true);

    expect(g.debugOpenPracticeReview()).toBe(true);
    expect(g.debugState().screen).toBe('practice-review');
    expect(byId('practice-review-empty').hidden).toBe(false);
    expect(byId('practice-review-body').hidden).toBe(true);
    expect(byId('practice-review-legend-hit').textContent).toBe('Hit here');
    expect(byId('btn-practice-review-clear').hidden).toBe(true);
    click('btn-practice-review-back');
    expect(g.debugState().screen).toBe('levels');
    expect(byId('practice-review-empty').textContent).toBe('No practice run to review yet.');

    const run = sampleRun({ hits: [] });
    savePracticeReview(run);
    expect(g.debugOpenPracticeReview()).toBe(true);
    expect(byId('practice-review-hits').textContent).toBe('Hits: 0');
    expect(byId('practice-review-legend-hit').textContent).toBe('Hit here');
    expect(byId('practice-review-hit-list').children).toHaveLength(0);
    expect(byId('practice-review-canvas').getAttribute('aria-hidden')).toBe('true');
    expect(byId('practice-review-sr').textContent).toBe(
      'Practice review. Run time 1 minute 12 seconds. Hits 0.',
    );
  });

  it('shows the cut note and sample EN/zh screen copy for a saved 180 s run', () => {
    const g = freshMenu();
    const run = sampleRun({ timeMs: 180_000, cut: true, bestReach: 12 });
    savePracticeReview(run);
    expect(g.debugOpenPracticeReview()).toBe(true);
    expect(byId('practice-review-cut').hidden).toBe(false);
    expect(byId('practice-review-cut').textContent).toBe('Replay cut at 3:00.');
    expect(byId('practice-review-time').textContent).toBe('Run time: 03:00');
    expect(byId('practice-review-best').textContent).toBe('Best reach: 12');
    expect(byId('practice-review-sr').textContent).toContain('Replay cut at 3:00.');
  });

  it('abort or quit mid-run discards the active run and keeps the previous saved review', () => {
    const g = freshMenu();
    seedCleared(g, [15, 30]);
    expect(g.debugStartPractice(15)).toBe(true);
    expect(g.debugPracticeFinish(30_000, true)).toBe(true);
    const saved = window.localStorage.getItem(PRACTICE_REVIEW_KEY);
    expect(saved).toBeTruthy();

    click('btn-practice-retry');
    expect(g.debugState().screen).toBe('playing');
    stepFrames(g, 4, 100);
    g.debugSetTime(10);
    click('btn-pause');
    click('btn-menu-pause');
    expect(g.debugState().screen).toBe('levels');
    expect(window.localStorage.getItem(PRACTICE_REVIEW_KEY)).toBe(saved);

    // Starting another run and never finishing it saves nothing new.
    expect(g.debugStartPractice(30)).toBe(true);
    stepFrames(g, 4, 100);
    expect(window.localStorage.getItem(PRACTICE_REVIEW_KEY)).toBe(saved);
    click('btn-pause');
    click('btn-menu-pause');
    expect(g.debugState().screen).toBe('levels');
    expect(window.localStorage.getItem(PRACTICE_REVIEW_KEY)).toBe(saved);

    // Boss Chain quit is also discarded; the previous review stays.
    expect(g.debugStartChain()).toBe(true);
    g.debugWin(100, 1000);
    advanceCountdown();
    click('btn-pause');
    click('btn-menu-pause');
    expect(g.debugState().screen).toBe('chain-result');
    expect(g.debugState().chain.result).toMatchObject({ reason: 'quit' });
    expect(window.localStorage.getItem(PRACTICE_REVIEW_KEY)).toBe(saved);
  });

  it('never writes a review for halfway practice', () => {
    const g = freshMenu();
    seedCleared(g, [1, 45]);
    expect(g.debugStartHalfwayPractice(45)).toBe(true);
    stepFrames(g, 6, 100);
    expect(g.debugPracticeFinish(38_000, true)).toBe(true);
    expect(g.debugState().screen).toBe('practice-result');
    expect(window.localStorage.getItem(PRACTICE_REVIEW_KEY)).toBeNull();
    expect(g.debugState().practiceReview.available).toBe(false);
    expect(byId('btn-practice-review').hidden).toBe(true);
  });

  it('Boss Chain Practice saves a review on finish with total fight time, hits and best reach', () => {
    const g = freshMenu();
    seedCleared(g, [15, 30]);
    click('btn-levels');
    const sparksBefore = g.debugState().save.sparks;
    const versionBefore = g.debugState().save.v;
    expect(g.debugStartChain()).toBe(true);
    expect(window.localStorage.getItem(PRACTICE_REVIEW_KEY)).toBeNull();
    g.debugWin(100, 1000);
    expect(g.debugState().screen).toBe('chain-countdown');
    expect(window.localStorage.getItem(PRACTICE_REVIEW_KEY)).toBeNull();
    advanceCountdown();
    expect(g.debugState().screen).toBe('playing');
    expect(g.debugState().activeLevel).toBe(30);
    g.debugSetTime(2.5);
    stepFrames(g, 2, 100);
    g.debugKill(0);
    expect(g.debugState().screen).toBe('chain-result');

    const stored = JSON.parse(window.localStorage.getItem(PRACTICE_REVIEW_KEY)!) as PracticeReviewRun;
    expect(stored.timeMs).toBeGreaterThanOrEqual(3300);
    expect(stored.timeMs).toBeLessThan(5000);
    expect(stored.bestReach).toBe(30);
    expect(stored.segments.map((seg) => seg[1])).toEqual([15, 30]);
    expect(stored.hits).toHaveLength(1);
    expect(stored.hits[0].t).toBeGreaterThanOrEqual(1000);
    expect(stored.hits[0].t).toBeLessThanOrEqual(stored.timeMs);
    expect(levelAtTime(stored.segments, stored.hits[0].t)).toBe(30);
    expect(stored.cut).toBe(false);
    expect(g.debugState().save.sparks).toBe(sparksBefore);
    expect(g.debugState().save.v).toBe(versionBefore);
    expect(byId('btn-chain-review').hidden).toBe(false);
    expect(byId('btn-chain-review').textContent).toBe('Review last run');

    click('btn-chain-review');
    expect(g.debugState().screen).toBe('practice-review');
    expect(byId('practice-review-best').textContent).toBe('Best reach: 30');
    expect(byId('practice-review-sr').textContent).toContain('Hits 1.');
    expect(fetchCalls).toBe(0);
  });
});
