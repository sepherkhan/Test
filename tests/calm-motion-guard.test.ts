import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ACHIEVEMENTS } from '../src/game/achievements';
import { BOSS3 } from '../src/game/boss3';
import { BOSS4 } from '../src/game/boss4';
import { BOSS5 } from '../src/game/boss5';
import { GameEngine } from '../src/game/engine';
import { getLevel } from '../src/game/levels';
import type { LevelSelectSaveState } from '../src/game/levelSelect';
import type { LootOpenResult, LootResult, LootTier } from '../src/game/loot';
import { Renderer } from '../src/game/renderer';
import { CRATE_LOOT_CATALOGUES } from '../src/game/skins';
import type { RunResult } from '../src/game/types';
import { LevelSelectUI } from '../src/ui/levelSelect';
import { LootUI } from '../src/ui/loot';
import { UI, type UIHandlers } from '../src/ui/ui';
import { calmLootState, turnOnCalmMotion } from './helpers/calmMotion';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS = readFileSync(path.join(ROOT, 'src/style.css'), 'utf8');
const BODY = HTML.match(/<body[^>]*>([\s\S]*?)<\/body>/)?.[1] ?? '';
const MARKUP = BODY.replace(/<script[\s\S]*?<\/script>/g, '');
const LOOT_MARKUP = HTML.match(/<section id="screen-loot"[\s\S]*?<\/section>/)?.[0] ?? '';
const NON_SECRET_POOL = CRATE_LOOT_CATALOGUES.spaceship.filter((entry) => entry.tier !== 'secret');
const LAYOUT = { width: 1000, height: 1000, bottomOffset: 150 };

type CssRule = { media: string; selectors: string[]; body: string };

function parseCss(css: string): CssRule[] {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules: CssRule[] = [];

  const walk = (start: number, end: number, media: string): void => {
    let i = start;
    while (i < end) {
      while (i < end && /\s/.test(clean[i])) i++;
      if (i >= end) break;
      let j = i;
      let quote = '';
      while (j < end) {
        const ch = clean[j];
        if (quote) {
          if (ch === '\\') {
            j += 2;
            continue;
          }
          if (ch === quote) quote = '';
          j++;
          continue;
        }
        if (ch === '"' || ch === "'") {
          quote = ch;
          j++;
          continue;
        }
        if (ch === '{' || ch === ';') break;
        j++;
      }
      if (j >= end) break;
      if (clean[j] === ';') {
        i = j + 1;
        continue;
      }
      const prelude = clean.slice(i, j).trim();
      let k = j + 1;
      let depth = 1;
      quote = '';
      while (k < end && depth > 0) {
        const ch = clean[k];
        if (quote) {
          if (ch === '\\') {
            k += 2;
            continue;
          }
          if (ch === quote) quote = '';
          k++;
          continue;
        }
        if (ch === '"' || ch === "'") {
          quote = ch;
          k++;
          continue;
        }
        if (ch === '{') depth++;
        else if (ch === '}') depth--;
        k++;
      }
      const bodyStart = j + 1;
      const bodyEnd = k - 1;
      if (prelude.startsWith('@media')) {
        walk(bodyStart, bodyEnd, prelude);
      } else if (prelude.startsWith('@supports') || prelude.startsWith('@layer')) {
        walk(bodyStart, bodyEnd, media);
      } else if (!prelude.startsWith('@')) {
        rules.push({
          media,
          selectors: prelude
            .split(',')
            .map((selector) => selector.trim().replace(/\s+/g, ' '))
            .filter(Boolean),
          body: clean.slice(bodyStart, bodyEnd),
        });
      }
      i = k;
    }
  };

  walk(0, clean.length, '');
  return rules;
}

const RULES = parseCss(CSS);
const STATIC_VALUE = /^(none|0s)(\s*!important)?$/;

function declaration(rule: CssRule, prop: string): string | null {
  let found: string | null = null;
  for (const part of rule.body.split(';')) {
    const colon = part.indexOf(':');
    if (colon < 0) continue;
    if (part.slice(0, colon).trim().toLowerCase() === prop) found = part.slice(colon + 1).trim();
  }
  return found;
}

function hasRule(selector: string, prop: string, value: RegExp, media: 'base' | 'reduce'): boolean {
  return RULES.some((rule) => {
    const mediaOk =
      media === 'base' ? rule.media === '' : /prefers-reduced-motion\s*:\s*reduce/.test(rule.media);
    if (!mediaOk || !rule.selectors.includes(selector)) return false;
    const text = declaration(rule, prop);
    return text !== null && value.test(text);
  });
}

function expectBaseMotion(selector: string, prop: string, value: RegExp, label: string): void {
  expect(
    hasRule(selector, prop, value, 'base'),
    `${label}: base rule ${selector} { ${prop} } should have motion`,
  ).toBe(true);
}

function expectAttrStatic(selector: string, prop: string, label: string): void {
  const reduceSelector = `#app[data-reduce-motion='true'] ${selector}`;
  expect(
    hasRule(reduceSelector, prop, STATIC_VALUE, 'base'),
    `${label}: missing Reduce Motion override for ${reduceSelector} { ${prop}: none }`,
  ).toBe(true);
}

function expectCalmAttrStatic(selector: string, prop: string, label: string): void {
  const calmSelector = `#app[data-calm='true'] ${selector}`;
  expect(
    hasRule(calmSelector, prop, STATIC_VALUE, 'base'),
    `${label}: missing Calm Play override for ${calmSelector} { ${prop}: none }`,
  ).toBe(true);
}

function expectMediaStatic(selector: string, prop: string, label: string): void {
  expect(
    hasRule(selector, prop, STATIC_VALUE, 'reduce'),
    `${label}: missing system Reduce Motion override for ${selector} { ${prop}: none }`,
  ).toBe(true);
}

function ruleOrder(selector: string, prop: string, value: RegExp): number {
  return RULES.findIndex(
    (rule) => rule.media === '' && rule.selectors.includes(selector) && value.test(declaration(rule, prop) ?? ''),
  );
}

function stubCanvasContext(): void {
  const noop = (): void => undefined;
  const gradient = { addColorStop: noop };
  const base: Record<string, unknown> = {
    canvas: null,
    setTransform: noop,
    clearRect: noop,
    save: noop,
    restore: noop,
    translate: noop,
    measureText: (text: string) => ({ width: text.length * 8 }),
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    createPattern: () => null,
    getLineDash: () => [],
  };
  const ctx = new Proxy(base, {
    get(target, prop) {
      if (prop in target) return target[prop];
      return noop;
    },
    set(target, prop, value) {
      target[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    (() => ctx) as unknown as typeof HTMLCanvasElement.prototype.getContext,
  );
}

function nonSecretResult(index = 0): LootResult {
  const entry = NON_SECRET_POOL[index % NON_SECRET_POOL.length];
  return { skinId: entry.id, tier: entry.tier as LootTier, duplicate: false, refund: 0 };
}

function secretResult(skinId: string): LootResult {
  return { skinId, tier: 'secret', duplicate: false, refund: 0 };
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

function lootViewState() {
  return calmLootState({
    balance: 100_000,
    owned: new Set<string>(),
    reduceMotion: true,
    crate: 'spaceship' as const,
  });
}

function makeCalmEngine(level: ReturnType<typeof getLevel> | null = null): GameEngine {
  const engine = new GameEngine({ onEvent: () => undefined, reducedMotion: false });
  engine.reset(LAYOUT, level);
  engine.mercyTime = 0;
  engine.graceTime = 0;
  turnOnCalmMotion({ engine });
  return engine;
}

let lootUI: LootUI | null = null;
let lootHandlers: ConstructorParameters<typeof LootUI>[0] | null = null;
let ui: UI | null = null;

function mountLootUI(): LootUI {
  stubCanvasContext();
  document.body.innerHTML = LOOT_MARKUP;
  lootHandlers = {
    onClose: vi.fn(),
    onOpen: vi.fn(),
    onOpenBundle: vi.fn(),
    onCrate: vi.fn(),
    onCollection: vi.fn(),
    onSound: vi.fn(),
    onHaptic: vi.fn(),
  };
  lootUI = new LootUI(lootHandlers);
  turnOnCalmMotion({ loot: lootUI });
  return lootUI;
}

function mountCalmUI(): UI {
  document.body.innerHTML = MARKUP;
  const stub = vi.fn(() => '');
  const handlers = new Proxy({} as UIHandlers, { get: () => stub });
  ui = new UI(handlers);
  turnOnCalmMotion({ ui });
  return ui;
}

function selectState(): LevelSelectSaveState {
  const levels: Record<string, { cleared: boolean; stars: number; best: number }> = {};
  for (let level = 1; level <= 4; level++) levels[String(level)] = { cleared: true, stars: 2, best: 1000 + level * 10 };
  return { levels };
}

beforeEach(() => {
  window.localStorage.clear();
  vi.useRealTimers();
});

afterEach(() => {
  ui?.destroy();
  ui = null;
  lootUI?.close();
  lootUI = null;
  lootHandlers = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe('crate reveal under Reduce Motion and Calm Play', () => {
  it('uses no animation frame loop and shows the static result at once', () => {
    vi.useFakeTimers();
    const pending: FrameRequestCallback[] = [];
    let nextId = 1;
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((callback: FrameRequestCallback) => {
        pending.push(callback);
        return nextId++;
      }),
    );
    // Shop tile name fitting queues one-shot frames. A reveal loop would queue another frame.
    const expectNoLoop = (label: string): void => {
      const batch = pending.splice(0);
      for (const callback of batch) callback(16);
      expect(pending, label).toHaveLength(0);
    };
    const loot = mountLootUI();
    const state = lootViewState();

    loot.open(state);
    loot.play(openResult([nonSecretResult(0)]), state);
    expect(document.getElementById('screen-loot')!.classList.contains('is-calm-open')).toBe(true);
    expect(document.getElementById('loot-view-reveal')!.hidden).toBe(false);
    expect(document.getElementById('loot-view-ten')!.hidden).toBe(true);
    expect(document.querySelectorAll('.loot-wheel')).toHaveLength(0);
    expectNoLoop('single reveal must not schedule another frame');

    for (const skinId of ['ocean_kraken', 'pickleball_dinklegend']) {
      loot.open(state);
      loot.play(openResult([secretResult(skinId)]), state);
      const name = document.getElementById('loot-reveal-name')!;
      expect(document.getElementById('loot-reveal-card')!.classList.contains('is-secret')).toBe(true);
      expect(name.style.transition).toBe('');
      expect(name.style.transitionDelay).toBe('');
      expect(name.style.opacity).toBe('');
      expectNoLoop(`secret reveal ${skinId} must not schedule another frame`);
    }

    vi.advanceTimersByTime(2000);
    expect(pending).toHaveLength(0);
  });

  it('has static CSS overrides for reveal, wheel and name motion', () => {
    expectBaseMotion('.loot-reveal-card.is-secret', 'animation', /secret-reveal-aura/, 'crate reveal');
    expectBaseMotion('.loot-reveal__name', 'transition', /opacity/, 'crate reveal');
    expectAttrStatic('.loot-reveal-card', 'animation', 'crate reveal');
    expectAttrStatic('.loot-reveal-card', 'transition', 'crate reveal');
    expectAttrStatic('.loot-reveal-card.is-secret', 'animation', 'crate reveal');
    expectAttrStatic('.loot-reveal-card.is-secret', 'transition', 'crate reveal');
    expectAttrStatic('#loot-view-reveal .loot-reveal__name', 'transition', 'crate reveal');
    expectAttrStatic('#loot-view-reveal .loot-reveal__tier', 'transition', 'crate reveal');
    expectAttrStatic('#loot-view-reveal .loot-reveal__note', 'transition', 'crate reveal');
    expectAttrStatic('.loot-dup-pill.is-in', 'animation', 'crate reveal');
    expectAttrStatic('.loot-wheel__reel', 'animation', 'crate reveal');
    expectAttrStatic('.loot-wheel__reel', 'transition', 'crate reveal');
    expectMediaStatic('.loot-reveal-card.is-secret', 'animation', 'crate reveal');
    expectMediaStatic('.loot-reveal__name', 'transition', 'crate reveal');
    expectMediaStatic('.loot-dup-pill.is-in', 'animation', 'crate reveal');
    expectMediaStatic('.loot-wheel__reel', 'transition', 'crate reveal');
    expect(CSS).not.toContain('loot-reveal-name-fade');

    const calmOpenRule = ruleOrder('#screen-loot.is-calm-open .loot-reveal-card', 'animation', /calm-fade-in/);
    const reduceRule = ruleOrder(
      "#app[data-reduce-motion='true'] .loot-reveal-card",
      'animation',
      /^none/,
    );
    expect(calmOpenRule).toBeGreaterThanOrEqual(0);
    expect(reduceRule).toBeGreaterThan(calmOpenRule);
  });
});

describe('level up under Reduce Motion and Calm Play', () => {
  it('keeps the label still with no rise, pop, fade or ring burst', () => {
    const engine = makeCalmEngine(getLevel(1));
    const internal = engine as unknown as {
      levelFx(name: string, multiplier: number): void;
      updateFloaters(dt: number): void;
    };
    internal.levelFx('FIRST LIGHT', 1);
    expect(engine.floaters).toHaveLength(1);
    const floater = engine.floaters[0];
    expect(floater.vy).toBe(0);
    const startY = floater.y;
    internal.updateFloaters(0.12);
    expect(engine.floaters[0]?.y).toBe(startY);
    expect(engine.floaters[0]?.vy).toBe(0);
    const juice = engine.juiceState;
    expect(juice.rings).toHaveLength(0);
    expect(juice.particles).toBe(0);
    expect(juice.starPops).toHaveLength(0);

    const drawFloaters = (
      Renderer.prototype as unknown as {
        drawFloaters(ctx: unknown, source: unknown): void;
      }
    ).drawFloaters;
    const calls: Array<{ text: string; x: number; y: number; font: string; alpha: number }> = [];
    let alpha = 0;
    const ctx = {
      save() {},
      restore() {},
      textAlign: '',
      textBaseline: '',
      globalCompositeOperation: '',
      fillStyle: '',
      font: '',
      get globalAlpha() {
        return alpha;
      },
      set globalAlpha(value: number) {
        alpha = value;
      },
      fillText(this: { font: string }, text: string, x: number, y: number) {
        calls.push({ text, x, y, font: this.font, alpha });
      },
    };
    const rendererLike = {
      motionOff: true,
      rgbFill: () => '#ffffff',
      fontFor: (size: number) => `${size}px sans-serif`,
    };
    drawFloaters.call(rendererLike, ctx, engine);
    expect(calls).toHaveLength(1);
    expect(calls[0].alpha).toBe(1);
    expect(calls[0].font).toBe(`${floater.size}px sans-serif`);
    expect(calls[0].y).toBe(startY);
    expect(calls[0].text).toBe(floater.text);
  });
});

describe('game over under Reduce Motion and Calm Play', () => {
  it('shows the final score at once, with no count-up, panel fade, shards or shake', () => {
    vi.useFakeTimers();
    const calmUi = mountCalmUI();
    const frames: FrameRequestCallback[] = [];
    const raf = vi.fn((callback: FrameRequestCallback) => {
      frames.push(callback);
      return frames.length;
    });
    vi.stubGlobal('requestAnimationFrame', raf);
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    calmUi.setState('gameover');
    const result = {
      score: 1234,
      best: 1500,
      time: 42,
      level: 7,
      isRecord: true,
      sparks: 20,
    } as unknown as RunResult;
    calmUi.showGameOver(result, 'calm-motion-guard-gameover');
    expect(document.getElementById('final-score')!.textContent).toBe('1,234');
    expect(document.getElementById('final-sparks')!.textContent).toBe('+20 SPARKS');
    for (let i = 0; i < 10 && frames.length > 0; i++) frames.shift()!(16);
    expect(frames).toHaveLength(0);
    expect(document.getElementById('final-score')!.textContent).toBe('1,234');

    const beforeSeq = raf.mock.calls.length;
    calmUi.playGameOverSequence(true);
    const juice = calmUi.juiceState();
    const seq = juice.seq as Record<string, unknown>;
    expect(seq.scoreRoll).toBe(false);
    expect(seq.staticRing).toBe(true);
    expect(seq.shards).toBe(0);
    expect(seq.freezeMs).toBe(0);
    expect(seq.shake).toBe(0);
    expect(juice.fxChildren).toBe(0);
    expect(juice.fxBits).toBe(0);
    expect(juice.fxShards).toBe(0);
    expect(raf.mock.calls.length).toBe(beforeSeq);
  });

  it('has static CSS overrides for game-over dim and card motion', () => {
    expectBaseMotion('.screen.show .card', 'animation', /card-in/, 'game over');
    expectBaseMotion('.card--over.is-seq', 'animation', /over-panel-fade/, 'game over');
    expectBaseMotion('.seq-dim', 'transition', /opacity/, 'game over');
    expectAttrStatic('.screen.show .card', 'animation', 'game over');
    expectAttrStatic('.seq-dim', 'transition', 'game over');
    expectCalmAttrStatic('.card--over.is-seq', 'animation', 'game over');
    expectMediaStatic('.screen.show .card', 'animation', 'game over');
    expectMediaStatic('.seq-dim', 'transition', 'game over');
  });
});

describe('boss death under Reduce Motion and Calm Play', () => {
  it('cuts BOSS 03 and BOSS 04 cores at fade start and wins with no burst or hit stop', () => {
    for (const [levelId, boss, key, tick] of [
      [45, BOSS3, 'boss3Run', 'updateBoss3Tick'],
      [60, BOSS4, 'boss4Run', 'updateBoss4Tick'],
    ] as const) {
      const engine = makeCalmEngine(getLevel(levelId));
      const internal = engine as unknown as Record<string, unknown>;
      const run = internal[key] as {
        clearing: boolean;
        clearStart: number;
        coreAlpha: number;
        fadeLogged: boolean;
        active: boolean;
        finished: boolean;
      };
      expect(run).toBeTruthy();
      run.clearing = true;
      run.fadeLogged = true;
      run.coreAlpha = 1;
      run.clearStart = engine.time - boss.safePause - 0.05;
      (internal[tick] as (dt: number) => void).call(engine, 1 / 60);
      expect(run.coreAlpha, `level ${levelId} core alpha at fade start`).toBe(0);

      run.clearStart = engine.time - boss.safePause - boss.fadeSeconds;
      (internal[tick] as (dt: number) => void).call(engine, 1 / 60);
      expect(engine.mode, `level ${levelId} mode`).toBe('won');
      const juice = engine.juiceState;
      expect(juice.flash).toBe(0);
      expect(juice.confetti).toBe(0);
      expect(juice.lastConfetti).toBeNull();
      expect(juice.shake).toBe(0);
      expect(juice.lastShake).toBeNull();
      expect(juice.freezeMs).toBe(0);
      expect(juice.lastHitStop).toBeNull();
      expect(juice.particles).toBe(0);
    }
  });

  it('clears BOSS 05 with no shake, hit stop, or confetti burst', () => {
    const engine = makeCalmEngine(getLevel(75));
    const internal = engine as unknown as {
      boss5: {
        phase: number;
        phasePips: number;
        pips: number;
        activeKind: string | null;
        activeClean: boolean;
        activeSpawnAt: number;
        activeWallId: number;
        beat: number;
        attempt: number;
      } | null;
      finishBossBeat(exitTime: number, missing: boolean): void;
    };
    expect(internal.boss5).not.toBeNull();
    Object.assign(internal.boss5!, {
      phase: BOSS5.phases - 1,
      phasePips: BOSS5.pipsPerPhase - 1,
      pips: BOSS5.totalPips - 1,
      activeKind: 'wall',
      activeClean: true,
      activeSpawnAt: 0,
      activeWallId: 99999,
      beat: 0,
      attempt: 1,
    });
    internal.finishBossBeat(1.25, false);
    expect(engine.mode).toBe('won');
    const juice = engine.juiceState;
    expect(juice.freezeMs).toBe(0);
    expect(juice.lastHitStop).toBeNull();
    expect(juice.lastFreeze).toBeNull();
    expect(juice.shake).toBe(0);
    expect(juice.lastShake).toBeNull();
    expect(juice.flash).toBe(0);
    expect(juice.confetti).toBe(0);
    expect(juice.lastConfetti).toBeNull();
    expect(juice.particles).toBe(0);
  });
});

describe('hits, shakes and flashes under Reduce Motion and Calm Play', () => {
  it('gates shake, hit stop, shards and confetti bursts', () => {
    const engine = makeCalmEngine();
    engine.shakeWith(18, 200);
    engine.hitStop('death');
    engine.confettiBurst('record');
    const before = engine.juiceState;
    expect(before.shake).toBe(0);
    expect(before.shakePeak).toBe(0);
    expect(before.lastShake).toBeNull();
    expect(before.freezeMs).toBe(0);
    expect(before.lastFreeze).toBeNull();
    expect(before.lastHitStop).toBeNull();
    expect(before.confetti).toBe(0);
    expect(before.lastConfetti).toBeNull();
    expect(before.particles).toBe(0);

    engine.debugKill(100);
    const after = engine.juiceState;
    expect(after.shake).toBe(0);
    expect(after.lastShake).toBeNull();
    expect(after.freezeMs).toBe(0);
    expect(after.lastHitStop).toBeNull();
    expect(after.shards).toBe(0);
    expect(after.sparks).toBe(0);
    expect(after.confetti).toBe(0);
    expect(after.lastSparks).toBeNull();
    expect(after.flash).toBe(0);
    expect(after.rings.every((ring) => ring.grow === 0)).toBe(true);
  });

  it('caps hit and edge flashes at one per rolling second', () => {
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const engine = makeCalmEngine();
    const internal = engine as unknown as {
      flashEdge(): void;
      smashFx(obstacle: { x: number; y: number; w: number; h: number }): void;
    };

    for (let i = 0; i < 6; i++) internal.flashEdge();
    expect(engine.a11yFlashSnapshot().edgeLastSecond).toBe(1);
    expect(engine.a11yFlashSnapshot().stillFlash).toBeGreaterThan(0);

    for (let i = 0; i < 6; i++) internal.smashFx({ x: 500, y: 500, w: 40, h: 40 });
    expect(engine.a11yFlashSnapshot().hitLastSecond).toBe(1);

    now += 400;
    internal.flashEdge();
    internal.smashFx({ x: 500, y: 500, w: 40, h: 40 });
    expect(engine.a11yFlashSnapshot().edgeLastSecond).toBe(1);
    expect(engine.a11yFlashSnapshot().hitLastSecond).toBe(1);

    now += 601;
    internal.flashEdge();
    expect(engine.a11yFlashSnapshot().edgeLastSecond).toBe(1);
    now += 400;
    internal.flashEdge();
    expect(engine.a11yFlashSnapshot().edgeLastSecond).toBe(1);
  });
});

describe('achievement toast under Reduce Motion and Calm Play', () => {
  it('appears static at once with no frame loop and static CSS', () => {
    vi.useFakeTimers();
    const raf = vi.fn(() => 1);
    vi.stubGlobal('requestAnimationFrame', raf);
    const calmUi = mountCalmUI();
    calmUi.setState('menu');
    calmUi.showAchievementToast(ACHIEVEMENTS[0]);
    const toast = document.querySelector<HTMLElement>('.ach-toast');
    expect(toast).not.toBeNull();
    expect(toast!.classList.contains('is-on')).toBe(true);
    expect(toast!.style.transition).toBe('');
    expect(toast!.style.animation).toBe('');
    expect(toast!.style.transform).toBe('');
    expect(raf).not.toHaveBeenCalled();

    expectBaseMotion('.ach-toast', 'transition', /opacity/, 'achievement toast');
    expectAttrStatic('.ach-toast', 'transform', 'achievement toast');
    expectAttrStatic('.ach-toast', 'transition', 'achievement toast');
    expectAttrStatic('.ach-toast', 'animation', 'achievement toast');
    expectMediaStatic('.ach-toast', 'transform', 'achievement toast');
    expectMediaStatic('.ach-toast', 'transition', 'achievement toast');
    expectMediaStatic('.ach-toast', 'animation', 'achievement toast');
  });
});

describe('press states under Reduce Motion and Calm Play', () => {
  it('does not arm the crate open button fade under Reduce Motion', () => {
    vi.useFakeTimers();
    const loot = mountLootUI();
    const state = lootViewState();
    loot.open(state);
    loot.play(openResult([nonSecretResult(0)]), state);
    const button = document.getElementById('btn-loot-open-one') as HTMLButtonElement;
    const again = document.getElementById('btn-loot-again-one') as HTMLButtonElement;
    again.click();
    expect(lootHandlers!.onOpen).toHaveBeenCalledWith(1, 'spaceship');
    expect(button.classList.contains('is-arming')).toBe(false);
    expect(again.classList.contains('is-arming')).toBe(false);
    vi.advanceTimersByTime(500);
    expect(button.classList.contains('is-arming')).toBe(false);
    expect(again.classList.contains('is-arming')).toBe(false);
  });

  it('keeps shop press states static with no press translate', () => {
    expectBaseMotion('.shop-open-btn:active', 'transform', /translateY/, 'shop press');
    expectAttrStatic('.shop-open-btn', 'transition', 'shop press');
    expectAttrStatic('.shop-open-btn:active', 'transform', 'shop press');
    expectAttrStatic('.shop-tile', 'transition', 'shop press');
    expectAttrStatic('.btn:active', 'transform', 'shop press');
    expectMediaStatic('.shop-open-btn', 'transition', 'shop press');
    expectMediaStatic('.shop-open-btn:active', 'transform', 'shop press');
    expectMediaStatic('.shop-tile', 'transition', 'shop press');
    expectMediaStatic('.btn:active', 'transform', 'shop press');
  });

  it('keeps crate picker press states static with no press scale', () => {
    expectBaseMotion('.loot-crate-card:active', 'transform', /scale/, 'crate picker press');
    expectBaseMotion('.loot-crate-tab:active', 'transform', /scale/, 'crate picker press');
    expectAttrStatic('.loot-crate-card', 'transition', 'crate picker press');
    expectAttrStatic('.loot-crate-card:active', 'transform', 'crate picker press');
    expectAttrStatic('.loot-crate-tab', 'transition', 'crate picker press');
    expectAttrStatic('.loot-crate-tab:active', 'transform', 'crate picker press');
    expectMediaStatic('.loot-crate-card', 'transition', 'crate picker press');
    expectMediaStatic('.loot-crate-card:active', 'transform', 'crate picker press');
    expectMediaStatic('.loot-crate-tab', 'transition', 'crate picker press');
    expectMediaStatic('.loot-crate-tab:active', 'transform', 'crate picker press');
  });
});

describe('duel countdown under Reduce Motion and Calm Play', () => {
  it('has static CSS overrides for countdown pop and beaten banner', () => {
    expectBaseMotion('.countdown.pop', 'animation', /count-pop/, 'duel countdown');
    expectBaseMotion('.duel-beaten', 'transition', /opacity/, 'duel countdown');
    expectAttrStatic('.duel-countdown.pop', 'animation', 'duel countdown');
    expectCalmAttrStatic('.duel-countdown.pop', 'animation', 'duel countdown');
    expectAttrStatic('.duel-beaten', 'transition', 'duel countdown');
    expectCalmAttrStatic('.duel-beaten', 'transition', 'duel countdown');
    expectMediaStatic('.duel-countdown.pop', 'animation', 'duel countdown');
    expectMediaStatic('.duel-beaten', 'transition', 'duel countdown');
  });
});

describe('level-select cards under Reduce Motion and Calm Play', () => {
  it('has static CSS overrides for card entrance and tile press', () => {
    expectBaseMotion('.screen.show .card', 'animation', /card-in/, 'level-select cards');
    expectBaseMotion('.level-tile:active', 'transform', /scale/, 'level-select cards');
    expectAttrStatic('.screen.show .card', 'animation', 'level-select cards');
    expectAttrStatic('.screen--levels.show .card--levels', 'animation', 'level-select cards');
    expectAttrStatic('.screen--levels.show .card--levels', 'transition', 'level-select cards');
    expectAttrStatic('.screen--levels .level-tile', 'animation', 'level-select cards');
    expectAttrStatic('.screen--levels .level-tile', 'transition', 'level-select cards');
    expectAttrStatic('.level-tile', 'transition', 'level-select cards');
    expectAttrStatic('.level-tile:active', 'transform', 'level-select cards');
    expectMediaStatic('.screen--levels.show .card--levels', 'animation', 'level-select cards');
    expectMediaStatic('.screen--levels.show .card--levels', 'transition', 'level-select cards');
    expectMediaStatic('.screen--levels .level-tile', 'animation', 'level-select cards');
    expectMediaStatic('.screen--levels .level-tile', 'transition', 'level-select cards');
    expectMediaStatic('.level-tile:active', 'transform', 'level-select cards');
  });

  it('opens level select with instant offsets and no fling or snap frame loop', () => {
    document.body.innerHTML = `
      <div id="app"><div id="levels-summary"></div><div id="levels-scroll"><div id="level-grid"></div><p id="levels-allclear" hidden></p></div></div>`;
    turnOnCalmMotion();
    const raf = vi.fn(() => 1);
    vi.stubGlobal('requestAnimationFrame', raf);
    const scroll = document.getElementById('levels-scroll') as HTMLElement;
    Object.defineProperty(scroll, 'scrollHeight', { value: 4000, configurable: true });
    Object.defineProperty(scroll, 'clientHeight', { value: 600, configurable: true });
    const select = new LevelSelectUI(
      {
        scroll,
        grid: document.getElementById('level-grid') as HTMLElement,
        allClear: document.getElementById('levels-allclear') as HTMLElement,
        summary: document.getElementById('levels-summary') as HTMLElement,
      },
      { onPick: vi.fn() },
    );
    try {
      select.render(selectState());
      scroll.scrollTop = 0;
      select.focusOnOpen('run');
      expect(select.debugInfo()).toMatchObject({ reducedMotion: true, flinging: false, snapping: false });
      expect(raf).not.toHaveBeenCalled();
      expect(document.querySelectorAll('.level-tile')).toHaveLength(100);
    } finally {
      select.destroy();
    }
  });
});
