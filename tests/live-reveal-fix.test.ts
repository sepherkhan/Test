import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { LootOpenResult, LootResult, LootTier } from '../src/game/loot';
import { CRATE_LOOT_CATALOGUES } from '../src/game/skins';
import { LootUI } from '../src/ui/loot';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS = readFileSync(path.join(ROOT, 'src/style.css'), 'utf8');
const LOOT_MARKUP = HTML.match(/<section id="screen-loot"[\s\S]*?<\/section>/)?.[0] ?? '';

const NON_SECRET_POOL = CRATE_LOOT_CATALOGUES.spaceship.filter((entry) => entry.tier !== 'secret');

let ui: LootUI | null = null;
let drawn: WeakMap<HTMLCanvasElement, number>;

function nonSecretResult(index = 0): LootResult {
  const entry = NON_SECRET_POOL[index % NON_SECRET_POOL.length];
  return { skinId: entry.id, tier: entry.tier as LootTier, duplicate: false, refund: 0 };
}

function openResult(results: LootResult[]): LootOpenResult {
  const spent = results.length === 1 ? 50 : 500;
  return {
    ok: true,
    spent,
    refund: 0,
    balanceAfter: 100_000 - spent,
    ownedAfter: results.map((result) => result.skinId),
    results,
  };
}

function viewState(reduceMotion: boolean) {
  return { balance: 100_000, owned: new Set<string>(), reduceMotion, crate: 'spaceship' as const };
}

function transitionEnd(el: HTMLElement, elapsedTime = 0.3, propertyName = 'transform'): void {
  const event = new Event('transitionend', { bubbles: true });
  Object.defineProperty(event, 'propertyName', { value: propertyName });
  Object.defineProperty(event, 'elapsedTime', { value: elapsedTime });
  el.dispatchEvent(event);
}

function mediaBlock(source: string, query: string): string {
  const start = source.indexOf(query);
  if (start < 0) return '';
  const open = source.indexOf('{', start);
  if (open < 0) return '';
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}') {
      depth--;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  return '';
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {});
  drawn = new WeakMap();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    const noop = () => {};
    const gradient = () => ({ addColorStop: () => {} });
    const base: Record<PropertyKey, unknown> = {
      save: noop,
      restore: noop,
      translate: noop,
      rotate: noop,
      scale: noop,
      beginPath: noop,
      closePath: noop,
      moveTo: noop,
      lineTo: noop,
      arc: noop,
      arcTo: noop,
      ellipse: noop,
      quadraticCurveTo: noop,
      bezierCurveTo: noop,
      rect: noop,
      fill: noop,
      stroke: noop,
      fillRect: noop,
      strokeRect: noop,
      clip: noop,
      drawImage: noop,
      setTransform: noop,
      setLineDash: noop,
      getLineDash: () => [],
      measureText: (text: string) => ({ width: text.length * 8 }),
      createLinearGradient: gradient,
      createRadialGradient: gradient,
      createPattern: () => null,
      clearRect: () => {
        drawn.set(this, (drawn.get(this) ?? 0) + 1);
      },
    };
    return new Proxy(base, {
      get(target, prop) {
        if (prop in target) return target[prop];
        return noop;
      },
      set(target, prop, value) {
        target[prop] = value;
        return true;
      },
    }) as unknown as CanvasRenderingContext2D;
  } as unknown as typeof HTMLCanvasElement.prototype.getContext);
  document.body.innerHTML = LOOT_MARKUP;
  ui = new LootUI({
    onClose: vi.fn(),
    onOpen: vi.fn(),
    onCrate: vi.fn(),
    onCollection: vi.fn(),
    onSound: vi.fn(),
    onHaptic: vi.fn(),
  });
});

afterEach(() => {
  ui?.close();
  ui = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('OPEN 1 single near-miss reveal', () => {
  it('marks the single wheel revealed with the same finished state as OPEN 10', () => {
    const result = nonSecretResult(0);
    ui!.open(viewState(false));
    ui!.play(openResult([result]), viewState(false));
    // SPEC A single strip timeline is 2,970 ms for every tier.
    vi.advanceTimersByTime(2970);

    const wheel = document.querySelector<HTMLElement>('#loot-single-wheel .loot-wheel');
    expect(wheel).not.toBeNull();
    expect(wheel!.classList.contains('is-revealed')).toBe(true);
    expect(wheel!.classList.contains('is-spinning')).toBe(false);
    expect(wheel!.classList.contains('is-secret')).toBe(false);

    const art = wheel!.querySelector<HTMLCanvasElement>('.loot-wheel__art')!;
    expect(drawn.get(art) ?? 0).toBeGreaterThan(0);
    expect(wheel!.querySelector('.loot-wheel__tier')?.textContent).toContain(result.tier.toUpperCase());
    expect(wheel!.querySelector('.loot-wheel__near')?.textContent).toContain('So close!');
    expect(document.getElementById('loot-near-miss')!.hidden).toBe(false);
    expect(document.getElementById('loot-spin-label')!.textContent).toBe('1 / 1 REVEALED');

    // The is-revealed class drives the same full-opacity art, meta and near line as OPEN 10.
    expect(CSS).toMatch(/\.loot-wheel\.is-revealed \.loot-wheel__art\s*\{[^}]*opacity:\s*1/);
    expect(CSS).toMatch(/\.loot-wheel\.is-revealed \.loot-wheel__meta\s*\{[^}]*opacity:\s*1/);
    expect(CSS).toMatch(/\.loot-wheel--near-miss\.is-revealed \.loot-wheel__near\s*\{[^}]*opacity:\s*1/);
    expect(CSS).toMatch(/\.loot-wheel--single\.is-revealed \.loot-wheel__art,[\s\S]*?\.loot-wheel--single\.is-revealed \.loot-wheel__meta,[\s\S]*?\.loot-wheel--single\.is-revealed \.loot-wheel__near\s*\{[^}]*transition:\s*none/);

    expect(document.getElementById('loot-view-reveal')!.hidden).toBe(true);
    vi.advanceTimersByTime(180);
    expect(document.getElementById('loot-view-reveal')!.hidden).toBe(false);
    expect(document.getElementById('loot-reveal-name')!.textContent?.length).toBeGreaterThan(0);
    expect(document.getElementById('loot-reveal-near')!.hidden).toBe(false);
    expect(wheel!.classList.contains('is-revealed')).toBe(true);
  });
});

describe('Reduce Motion wheel timing', () => {
  it('waits for every OPEN 10 reel transition before revealing wheels and showing the summary', () => {
    const results = Array.from({ length: 10 }, (_, index) => nonSecretResult(index));
    ui!.open(viewState(true));
    ui!.play(openResult(results), viewState(true));

    // Longer than the old fixed 300/480 ms timers: only transitionend may settle the wheels.
    vi.advanceTimersByTime(5000);
    const wheels = [...document.querySelectorAll<HTMLElement>('#loot-wheels .loot-wheel')];
    expect(wheels).toHaveLength(10);
    expect(wheels.every((wheel) => !wheel.classList.contains('is-revealed'))).toBe(true);
    expect(document.getElementById('loot-near-miss')!.hidden).toBe(true);
    expect(document.getElementById('loot-view-summary')!.hidden).toBe(true);

    const reels = wheels.map((wheel) => wheel.querySelector<HTMLElement>('.loot-wheel__reel')!);
    for (const reel of reels) {
      expect(reel.style.transition).toContain('300ms');
      expect(reel.style.transform).toBe('translateY(-952px)');
    }
    for (const wheel of wheels) {
      expect(wheel.querySelector('.loot-wheel__cell.is-secret-tile .loot-wheel__secret-tag')?.textContent).toBe('SECRET');
      expect(wheel.dataset.secretCell).toBe('15');
    }

    // A zero-time transitionend at the start of a glide must not settle the wheel.
    transitionEnd(reels[reels.length - 1], 0);
    expect(wheels.every((wheel) => !wheel.classList.contains('is-revealed'))).toBe(true);
    expect(document.getElementById('loot-view-summary')!.hidden).toBe(true);

    for (const reel of reels.slice(0, -1)) transitionEnd(reel);
    expect(wheels.every((wheel) => !wheel.classList.contains('is-revealed'))).toBe(true);
    expect(document.getElementById('loot-near-miss')!.hidden).toBe(true);
    expect(document.getElementById('loot-view-summary')!.hidden).toBe(true);

    transitionEnd(reels[reels.length - 1]);
    expect(wheels.every((wheel) => wheel.classList.contains('is-revealed'))).toBe(true);
    expect(wheels.every((wheel) => !wheel.classList.contains('is-spinning'))).toBe(true);
    expect(document.getElementById('loot-near-miss')!.hidden).toBe(false);
    expect(document.getElementById('loot-spin-label')!.textContent).toBe('10 / 10 REVEALED');
    expect(document.getElementById('loot-view-summary')!.hidden).toBe(true);

    vi.advanceTimersByTime(179);
    expect(document.getElementById('loot-view-summary')!.hidden).toBe(true);
    vi.advanceTimersByTime(1);
    expect(document.getElementById('loot-view-summary')!.hidden).toBe(false);
    expect(document.querySelectorAll('#loot-summary-grid .loot-card')).toHaveLength(10);
  });

  it('waits for the OPEN 1 reel transition before revealing the wheel and result card', () => {
    const result = nonSecretResult(0);
    ui!.open(viewState(true));
    ui!.play(openResult([result]), viewState(true));

    vi.advanceTimersByTime(5000);
    const wheel = document.querySelector<HTMLElement>('#loot-single-wheel .loot-wheel')!;
    expect(wheel.classList.contains('is-revealed')).toBe(false);
    expect(document.getElementById('loot-near-miss')!.hidden).toBe(true);
    expect(document.getElementById('loot-view-reveal')!.hidden).toBe(true);

    const reel = wheel.querySelector<HTMLElement>('.loot-wheel__reel')!;
    expect(wheel.classList.contains('loot-wheel--strip')).toBe(true);
    expect(reel.style.transition).toContain('300ms');
    // Horizontal 319 px lane, 88 px card, 96 px pitch: winner card centred on the marker.
    expect(reel.style.transform).toBe('translate3d(-4588.50px, 0, 0)');
    transitionEnd(reel, 0);
    expect(wheel.classList.contains('is-revealed')).toBe(false);
    expect(document.getElementById('loot-view-reveal')!.hidden).toBe(true);
    transitionEnd(reel);

    expect(wheel.classList.contains('is-revealed')).toBe(true);
    expect(wheel.classList.contains('is-spinning')).toBe(false);
    expect(document.getElementById('loot-near-miss')!.hidden).toBe(false);
    expect(document.getElementById('loot-spin-label')!.textContent).toBe('1 / 1 REVEALED');
    expect(document.getElementById('loot-view-reveal')!.hidden).toBe(true);

    vi.advanceTimersByTime(179);
    expect(document.getElementById('loot-view-reveal')!.hidden).toBe(true);
    vi.advanceTimersByTime(1);
    expect(document.getElementById('loot-view-reveal')!.hidden).toBe(false);
  });
});

describe('Badges heading at 343 px', () => {
  it('keeps BADGES and the count box fitting side by side on narrow phones', () => {
    const start = CSS.indexOf('Badges wall (calm profile wall');
    expect(start).toBeGreaterThan(0);
    const mobile = mediaBlock(CSS.slice(start), '@media (max-width: 420px)');
    expect(mobile).not.toBe('');

    expect(mobile).toMatch(/\.screen--badges\s*\{[^}]*padding-left:\s*calc\(env\(safe-area-inset-left, 0px\) \+ 12px\)/);
    expect(mobile).toMatch(/\.screen--badges\s*\{[^}]*padding-right:\s*calc\(env\(safe-area-inset-right, 0px\) \+ 12px\)/);
    expect(mobile).toMatch(/\.card--badges\s*\{[^}]*padding:\s*18px 12px 14px/);
    expect(mobile).toMatch(/\.badges-head\s*\{[^}]*gap:\s*8px/);
    expect(mobile).toMatch(/\.badges-title\s*\{[^}]*font-size:\s*26px[^}]*letter-spacing:\s*0\.03em/);
    expect(mobile).toMatch(/\.badges-head__right\s*\{[^}]*gap:\s*6px/);
    expect(mobile).toMatch(/\.badges-head__right \.panel-close\s*\{[^}]*width:\s*44px[^}]*height:\s*44px/);
    expect(mobile).toMatch(/\.badges-count\s*\{[^}]*padding:\s*6px 8px/);

    expect(HTML).toContain('<h2 class="card__title card__title--cyan badges-title">BADGES</h2>');
    expect(HTML).toContain('<b id="badges-count">0 / 104</b>');
    expect(HTML).toContain('<div class="badges-head__right">');
  });
});
