import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { GameEngine } from '../src/game/engine';
import type { Obstacle } from '../src/game/types';
import { ParticleSystem } from '../src/game/particles';
import { Renderer } from '../src/game/renderer';
import { TUNING } from '../src/game/config';
import {
  LOW_FX_DEFAULT,
  LOW_FX_KEY,
  LOW_FX_LIMITS,
  lowFxAmbientLimit,
  lowFxParticleLimit,
  lowFxTrailLimit,
  parseLowFx,
  readStoredLowFx,
  writeStoredLowFx,
} from '../src/game/lowFx';
import { STORAGE_KEYS } from '../src/game/config';
import { SAVE_VERSION, defaultSave, sanitizeSave } from '../src/game/save';
import { DEV_TOOLS_ENABLED } from '../src/config/flags';
import { t } from '../src/game/strings';
import { SettingsUI, type SettingsHandlers, type SettingsView } from '../src/ui/settings';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const LOW_FX_SOURCE = readFileSync(path.join(ROOT, 'src', 'game', 'lowFx.ts'), 'utf8');
const GAME_SOURCE = readFileSync(path.join(ROOT, 'src', 'game', 'game.ts'), 'utf8');
const RENDERER_SOURCE = readFileSync(path.join(ROOT, 'src', 'game', 'renderer.ts'), 'utf8');
const ENGINE_SOURCE = readFileSync(path.join(ROOT, 'src', 'game', 'engine.ts'), 'utf8');
const SETTINGS_SOURCE = readFileSync(path.join(ROOT, 'src', 'ui', 'settings.ts'), 'utf8');
const SETTINGS_CSS = readFileSync(path.join(ROOT, 'src', 'settings.css'), 'utf8');

const DRAW_METHODS = new Set([
  'fill',
  'stroke',
  'fillRect',
  'strokeRect',
  'fillText',
  'strokeText',
  'drawImage',
  'putImageData',
]);

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? (map.get(key) as string) : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

function fakeContext() {
  const state: Record<string, unknown> = {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineJoin: 'miter',
    lineCap: 'butt',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    font: '10px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    lineDashOffset: 0,
  };
  const counts = { total: 0, methods: {} as Record<string, number> };
  const gradient = () => ({ addColorStop: () => {} });
  const target = new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop in state) return state[prop];
        if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return gradient;
        if (prop === 'measureText') return () => ({ width: 10 });
        if (prop === 'getLineDash') return () => [];
        if (prop === 'createPattern') return () => null;
        if (typeof prop === 'string' && DRAW_METHODS.has(prop)) {
          return () => {
            counts.total++;
            counts.methods[prop] = (counts.methods[prop] ?? 0) + 1;
          };
        }
        return () => {};
      },
      set(_t, prop, value) {
        state[prop as string] = value;
        return true;
      },
    },
  ) as unknown as CanvasRenderingContext2D;
  return { ctx: target, counts };
}

function makeRenderer(): { renderer: Renderer; counts: { total: number; methods: Record<string, number> } } {
  const main = fakeContext();
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => main.ctx,
  } as unknown as HTMLCanvasElement;
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => fakeContext().ctx);
  const renderer = new Renderer(canvas, false);
  renderer.resize(343, 720, 1);
  return { renderer, counts: main.counts };
}

// Same deterministic Daily seed trace recorded on baseline d4e31b3 before PASS J.
const BASELINE_SEED = 20261218;
const BASELINE_TRACE_HASH = 2314094901;
const BASELINE_HIT_FRAMES = 145;

function runSeedTrace(frames: number, god: boolean, setup?: (e: GameEngine) => void) {
  const e = new GameEngine();
  if (setup) setup(e);
  e.setDailyChallengeSeed(BASELINE_SEED);
  e.reset({ width: 1000, height: 1000, bottomOffset: 150 });
  if (god) e.debugGod();
  let hash = 2166136261 >>> 0;
  const mix = (v: number) => {
    const n = Math.round(v * 1000) | 0;
    hash ^= n & 0xffff;
    hash = Math.imul(hash, 16777619) >>> 0;
    hash ^= (n >>> 16) & 0xffff;
    hash = Math.imul(hash, 16777619) >>> 0;
  };
  const control = { axis: 0, dragTargetX: null, snap: false };
  let hitFrame = -1;
  for (let f = 0; f < frames; f++) {
    if (e.mode !== 'running') {
      if (hitFrame < 0) hitFrame = f;
      break;
    }
    e.update(1 / 60, control);
    e.freezeTime = 0;
    if (god) {
      for (const o of e.obstacles) {
        mix(o.x);
        mix(o.y);
        mix(o.w);
        mix(o.h);
      }
      if (f % 600 === 599) mix(e.time);
    }
  }
  return { e, hash, hitFrame };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
  window.localStorage.clear();
});

describe('PASS K item 6: low-end setting storage', () => {
  it('defaults off, parses booleans, writes only nd.set.lowFx and survives reload', () => {
    expect(LOW_FX_DEFAULT).toBe(false);
    expect(LOW_FX_KEY).toBe('nd.set.lowFx');
    expect(STORAGE_KEYS.lowFx).toBe('nd.set.lowFx');
    expect(LOW_FX_LIMITS).toEqual({ particles: 60, trail: 8, ambient: 12, drawCalls: 40 });
    expect(parseLowFx(true)).toBe(true);
    expect(parseLowFx('true')).toBe(true);
    expect(parseLowFx('1')).toBe(true);
    expect(parseLowFx('on')).toBe(true);
    expect(parseLowFx('false')).toBe(false);
    expect(parseLowFx('bogus')).toBe(false);
    expect(parseLowFx(null)).toBe(false);

    const storage = memoryStorage();
    vi.stubGlobal('window', { localStorage: storage });
    expect(readStoredLowFx()).toBe(false);
    expect(writeStoredLowFx(true)).toBe(true);
    expect(storage.length).toBe(1);
    expect(storage.getItem('nd.set.lowFx')).toBe('true');
    expect(readStoredLowFx()).toBe(true);

    // Simulated reload: a fresh read sees the stored value.
    expect(readStoredLowFx(false, storage)).toBe(true);
    storage.setItem('nd.set.lowFx', 'nope');
    expect(readStoredLowFx(false, storage)).toBe(false);
    expect(writeStoredLowFx(false, storage)).toBe(true);
    expect(storage.getItem('nd.set.lowFx')).toBe('false');
    expect(readStoredLowFx(false, storage)).toBe(false);

    // Missing/blocked storage reads default and never writes.
    expect(readStoredLowFx(false, null)).toBe(false);
    expect(writeStoredLowFx(true, null)).toBe(false);
  });

  it('keeps the old value and reports failure when the localStorage write fails', () => {
    const storage = memoryStorage({ 'nd.set.lowFx': 'false' });
    storage.setItem = () => {
      throw new Error('quota');
    };
    expect(writeStoredLowFx(true, storage)).toBe(false);
    expect(readStoredLowFx(false, storage)).toBe(false);
  });

  it('writes no save key and keeps save version 3 and dev tools enabled', () => {
    expect(SAVE_VERSION).toBe(3);
    expect(DEV_TOOLS_ENABLED).toBe(true);
    const fresh = defaultSave();
    expect('lowFx' in fresh).toBe(false);
    expect('lowFx' in sanitizeSave({ lowFx: true } as never)).toBe(false);
    expect(LOW_FX_SOURCE).not.toMatch(/setTimeout|setInterval|requestAnimationFrame/);
    expect(LOW_FX_SOURCE).not.toMatch(/save\.ts|SaveStore|SAVE_VERSION/);
    // Game wiring writes only via the lowFx storage helper and does not save.
    const start = GAME_SOURCE.indexOf('private changeLowFx(');
    expect(start).toBeGreaterThanOrEqual(0);
    const end = GAME_SOURCE.indexOf('private changeContrast(', start);
    const body = GAME_SOURCE.slice(start, end);
    expect(body).toContain('writeStoredLowFx');
    expect(body).toContain('this.applySettings()');
    expect(body).not.toMatch(/this\.save\.|applySave\(/);
    expect(GAME_SOURCE).not.toMatch(/localStorage\.setItem\(\s*['"]nd\.set\.lowFx/);
    expect(SETTINGS_SOURCE).not.toMatch(/from '.*lowFx'/);
    expect(SETTINGS_SOURCE).toContain('this.handlers.onLowFx?.(this.lowFx);');
  });

  it('has exact EN/zh copy and the Display options row with switch and screen-reader text', () => {
    expect(t('set.lowFx', 'en')).toBe('Low-end mode');
    expect(t('set.lowFx.desc', 'en')).toBe('Fewer effects for older devices.');
    expect(t('set.lowFx.sr', 'en')).toBe('Low-end mode. Fewer effects.');
    expect(t('set.lowFx', 'zh')).toBe('低特效模式');
    expect(t('set.lowFx.desc', 'zh')).toBe('适合较旧设备，减少特效。');
    expect(t('set.lowFx.sr', 'zh')).toBe('低特效模式。减少特效。');

    const row = HTML.indexOf('id="set-low-fx-row"');
    expect(row).toBeGreaterThan(0);
    const display = HTML.slice(HTML.indexOf('id="settings-display"'), HTML.indexOf('id="settings-sound"'));
    expect(display).toContain('id="set-low-fx-row"');
    expect(display).toContain('id="set-low-fx"');
    expect(display).toContain('id="settings-low-fx-state"');
    expect(HTML).toContain('data-i18n="set.lowFx"');
    expect(HTML).toContain('data-i18n="set.lowFx.desc"');
    expect(HTML).toContain('data-i18n-aria="set.lowFx.sr"');
    expect(SETTINGS_CSS).toMatch(/#set-low-fx-row\s*\{[^}]*border-top:/s);
    expect(SETTINGS_CSS).not.toMatch(/#ff0000|#ff[0-3][0-9a-f]{3}\b/i);
  });

  it('SettingsUI toggles lowFx, updates state text and translated labels', () => {
    window.localStorage.clear();
    document.body.innerHTML = '';
    const doc = new DOMParser().parseFromString(HTML, 'text/html');
    document.body.innerHTML = doc.getElementById('screen-settings')!.outerHTML;
    let viewState: SettingsView = {
      volSfx: 70,
      volMusic: 70,
      muted: false,
      lang: 'en',
      calmPlay: false,
      calmSofter: false,
      calmNoBg: false,
      calmSteady: false,
      systemReducedMotion: false,
      name: '',
      textSize: 'm',
      contrast: false,
      lowFx: false,
      bgTheme: 'default',
      bgUnlocked: ['default'],
    };
    const onLowFx = vi.fn((on: boolean) => {
      viewState = { ...viewState, lowFx: on };
      ui?.setView(viewState);
    });
    const make = () => vi.fn();
    const handlers: SettingsHandlers = {
      onBack: make(),
      onVolSfx: make(),
      onVolMusic: make(),
      onMute: make(),
      onLang: make(),
      onCalmPlay: make(),
      onCalmSofter: make(),
      onCalmNoBg: make(),
      onCalmSteady: make(),
      onTextSize: make(),
      onContrast: make(),
      onLowFx,
      onBgTheme: vi.fn(() => false),
      onName: vi.fn(() => ''),
      onReset: make(),
      onDataChanged: make(),
    };
    let ui: SettingsUI | null = new SettingsUI(handlers);
    ui.open(viewState);
    const input = document.getElementById('set-low-fx') as HTMLInputElement;
    const state = document.getElementById('settings-low-fx-state')!;
    const label = document.querySelector('label[for="set-low-fx"]')!;
    expect(input).toBeTruthy();
    expect(input.checked).toBe(false);
    expect(state.textContent).toBe('Off');
    expect(label.textContent).toBe('Low-end mode');

    input.checked = true;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    expect(onLowFx).toHaveBeenCalledWith(true);
    expect(state.textContent).toBe('On');
    expect(input.checked).toBe(true);

    ui.setView({ ...viewState, lowFx: true, lang: 'zh' });
    expect(label.textContent).toBe('低特效模式');
    expect(document.querySelector('[data-i18n="set.lowFx.desc"]')!.textContent).toBe('适合较旧设备，减少特效。');
    expect(input.getAttribute('aria-label')).toBe('低特效模式。减少特效。，开');
    expect(state.textContent).toBe('开');

    ui.setView({ ...viewState, lowFx: false, lang: 'en' });
    expect(input.checked).toBe(false);
    expect(state.textContent).toBe('Off');
    ui.destroy();
    ui = null;
  });
});

describe('PASS K item 6: simulation stays identical', () => {
  it('60 Hz Daily trace matches baseline hash, hit frames and score with lowFx off and on', () => {
    const offFull = runSeedTrace(3600, true);
    const onFull = runSeedTrace(3600, true, (e) => e.setLowFx(true));
    expect(offFull.e.mode).toBe('running');
    expect(offFull.e.time).toBeCloseTo(60, 5);
    expect(offFull.hash).toBe(BASELINE_TRACE_HASH);
    expect(onFull.hash).toBe(offFull.hash);
    expect(onFull.e.time).toBeCloseTo(offFull.e.time, 6);
    expect(onFull.e.score).toBeCloseTo(offFull.e.score, 6);
    expect(Math.round(offFull.e.score)).toBe(882);

    const offHit = runSeedTrace(3600, false);
    const onHit = runSeedTrace(3600, false, (e) => e.setLowFx(true));
    expect(offHit.e.mode).toBe('dying');
    expect(offHit.hitFrame).toBe(BASELINE_HIT_FRAMES);
    expect(onHit.hitFrame).toBe(BASELINE_HIT_FRAMES);
    expect(onHit.hitFrame).toBe(offHit.hitFrame);
    expect(onHit.e.time).toBeCloseTo(offHit.e.time, 6);
    expect(onHit.e.score).toBeCloseTo(offHit.e.score, 6);
    expect(Math.round(offHit.e.score)).toBe(29);

    // Calm Play and Reduce Motion with lowFx on keep the same full trace and hit frame.
    const calmLowFull = runSeedTrace(3600, true, (e) => {
      e.setLowFx(true);
      e.setCalm(true, true);
      e.setReducedMotion(true);
    });
    expect(calmLowFull.e.mode).toBe('running');
    expect(calmLowFull.e.time).toBeCloseTo(60, 5);
    expect(calmLowFull.hash).toBe(BASELINE_TRACE_HASH);
    expect(Math.round(calmLowFull.e.score)).toBe(882);
    const calmLowHit = runSeedTrace(3600, false, (e) => {
      e.setLowFx(true);
      e.setCalm(true, true);
      e.setReducedMotion(true);
    });
    expect(calmLowHit.e.mode).toBe('dying');
    expect(calmLowHit.hitFrame).toBe(BASELINE_HIT_FRAMES);
    expect(calmLowHit.e.time).toBeCloseTo(BASELINE_HIT_FRAMES / 60, 5);
    expect(Math.round(calmLowHit.e.score)).toBe(29);

    // Calm Play and Reduce Motion still keep the same simulation.
    const calm = runSeedTrace(600, true, (e) => {
      e.setLowFx(true);
      e.setCalm(true, true);
    });
    const plain = runSeedTrace(600, true);
    expect(calm.hash).toBe(plain.hash);
    expect(calm.e.score).toBeCloseTo(plain.e.score, 6);
    const rm = runSeedTrace(600, true, (e) => {
      e.setLowFx(true);
      e.setReducedMotion(true);
    });
    expect(rm.hash).toBe(plain.hash);
    expect(rm.e.score).toBeCloseTo(plain.e.score, 6);
  });

  it('lowFx renderer draws hazard marks and keeps type, boss, warm, contrast and lowFx cache distinctions', () => {
    const { renderer } = makeRenderer();
    const view = renderer as unknown as {
      obstacleSprite: (o: Obstacle, level?: number, markType?: string, boss?: boolean) => HTMLCanvasElement;
      drawHazardMarks: (...args: unknown[]) => void;
      prewarmLowFxSprites: () => void;
    };
    view.prewarmLowFxSprites = () => {};
    const calls: Array<{ typeId: string; boss: boolean }> = [];
    const original = view.drawHazardMarks.bind(renderer);
    view.drawHazardMarks = (...args: unknown[]) => {
      calls.push({ typeId: String(args[5]), boss: Boolean(args[7]) });
      original(...args);
    };
    const o: Obstacle = { id: 1, kind: 'block', x: 0, y: 0, w: 80, h: 60, vx: 0, vy: 0, phase: 0 };

    renderer.setLowFx(true);
    expect(renderer.lowFxActive).toBe(true);
    view.obstacleSprite(o, 1, 'block', false);
    expect(calls).toEqual([{ typeId: 'block', boss: false }]);
    view.obstacleSprite(o, 1, 'block', false);
    expect(calls.length).toBe(1);

    renderer.setContrast(true);
    view.obstacleSprite(o, 1, 'block', false);
    expect(calls.length).toBe(2);
    expect(renderer.contrastMarkState).toBe(true);

    renderer.setContrast(false);
    renderer.setLowFx(false);
    view.obstacleSprite(o, 1, 'block', false);
    expect(calls.length).toBe(3);
    expect(renderer.lowFxActive).toBe(false);

    renderer.setLowFx(true);
    view.obstacleSprite(o, 1, 'block', false);
    view.obstacleSprite(o, 2, 'block', false);
    view.obstacleSprite(o, 2, 'bouncer', false);
    view.obstacleSprite(o, 2, 'bouncer', true);
    expect(calls.slice(-4)).toEqual([
      { typeId: 'block', boss: false },
      { typeId: 'block', boss: false },
      { typeId: 'bouncer', boss: false },
      { typeId: 'bouncer', boss: true },
    ]);
    expect(calls.length).toBe(7);
    expect(RENDERER_SOURCE).not.toContain('lowFxObstacleSprite');
    expect(RENDERER_SOURCE).toMatch(/paintObstacleSprite[\s\S]*this\.drawHazardMarks\(/);
  });

  it('lowFx does not change player speed, hazard speed, spawn interval or scoring constants', () => {
    const a = runSeedTrace(300, true);
    const b = runSeedTrace(300, true, (e) => e.setLowFx(true));
    expect(b.e.player.x).toBeCloseTo(a.e.player.x, 6);
    expect(b.e.player.y).toBeCloseTo(a.e.player.y, 6);
    expect(b.e.spawnTimer).toBeCloseTo(a.e.spawnTimer, 6);
    expect(b.e.obstacles.map((o) => [o.x, o.y, o.vx, o.vy])).toEqual(a.e.obstacles.map((o) => [o.x, o.y, o.vx, o.vy]));
  });
});

describe('PASS K item 6: visual caps and precedence', () => {
  it('caps particles at 60, keeps a lower current count, and Calm Play still clears bursts', () => {
    const ps = new ParticleSystem();
    const opts = {
      count: 500,
      x: 0,
      y: 0,
      speedMin: 10,
      speedMax: 20,
      lifeMin: 1,
      lifeMax: 2,
      sizeMin: 1,
      sizeMax: 2,
      colors: ['53, 242, 255'],
    };
    const baseLimit = Math.round(TUNING.maxParticles * 1);
    expect(baseLimit).toBeGreaterThan(LOW_FX_LIMITS.particles);
    ps.emit(opts);
    expect(ps.items.length).toBe(baseLimit);

    ps.setLowFx(true);
    expect(ps.maxActive).toBe(LOW_FX_LIMITS.particles);
    expect(ps.items.length).toBe(LOW_FX_LIMITS.particles);
    ps.emit(opts);
    expect(ps.items.length).toBeLessThanOrEqual(60);
    expect(ps.items.length).toBe(60);

    const lower = new ParticleSystem();
    lower.setLowFx(true);
    lower.emit({ ...opts, count: 20 });
    expect(lower.items.length).toBe(20);
    expect(lower.maxActive).toBe(60);

    lower.setCalm(true);
    expect(lower.items.length).toBe(0);
    lower.emit({ ...opts, count: 100 });
    expect(lower.items.length).toBe(0);
    lower.setCalm(false);
    lower.setLowFx(false);
    lower.emit({ ...opts, count: 100 });
    expect(lower.items.length).toBe(100);

    // Lower density limit stays lower than 60 even with lowFx.
    const lowDensity = new ParticleSystem();
    lowDensity.setDensity(0.35);
    lowDensity.setLowFx(true);
    lowDensity.emit(opts);
    expect(lowDensity.maxActive).toBeLessThanOrEqual(60);
    expect(lowDensity.items.length).toBe(lowDensity.maxActive);
    expect(lowFxParticleLimit(40, true)).toBe(40);
    expect(lowFxParticleLimit(500, true)).toBe(60);
    expect(lowFxParticleLimit(500, false)).toBe(500);
  });

  it('turns glow and combo trail off under lowFx, and trail/ambient helpers cap at 8 and 12', () => {
    expect(lowFxTrailLimit(6, true)).toBe(6);
    expect(lowFxTrailLimit(50, true)).toBe(8);
    expect(lowFxTrailLimit(50, false)).toBe(50);
    expect(lowFxAmbientLimit(130, true)).toBe(12);
    expect(lowFxAmbientLimit(5, true)).toBe(5);
    expect(lowFxAmbientLimit(130, false)).toBe(130);

    const e = new GameEngine();
    e.reset({ width: 1000, height: 1000, bottomOffset: 150 });
    e.debugGod();
    e.debugSetCombo(20);
    const control = { axis: 1, dragTargetX: null, snap: false };
    for (let i = 0; i < 30; i++) {
      e.update(1 / 60, control);
      e.freezeTime = 0;
    }
    expect(e.comboTrail.length).toBeGreaterThan(0);
    // Trigger a glow through the real helper path while lowFx is off.
    (e as unknown as { addGlow: (...args: unknown[]) => void }).addGlow(
      'local',
      0,
      0,
      '53, 242, 255',
      0.2,
      100,
      100,
    );
    expect(e.glows.length).toBeGreaterThan(0);
    e.setLowFx(true);
    expect(e.lowFxActive).toBe(true);
    expect(e.glows.length).toBe(0);
    expect(e.comboTrail.length).toBe(0);
    expect(e.particles.maxActive).toBe(60);
    for (let i = 0; i < 30; i++) {
      e.update(1 / 60, control);
      e.freezeTime = 0;
    }
    expect(e.glows.length).toBe(0);
    expect(e.comboTrail.length).toBe(0);
    expect(e.particles.items.length).toBeLessThanOrEqual(60);
    (e as unknown as { addGlow: (...args: unknown[]) => void }).addGlow(
      'local',
      0,
      0,
      '53, 242, 255',
      0.2,
      100,
      100,
    );
    expect(e.glows.length).toBe(0);

    // Calm Play and Reduce Motion still win after lowFx is turned on.
    e.setCalm(true, true);
    expect(e.calmActive).toBe(true);
    e.setReducedMotion(true);
    expect(e.particles.items.length).toBe(0);
    e.setLowFx(false);
    expect(e.calmActive).toBe(true);
    expect(e.lowFxActive).toBe(false);

    expect(ENGINE_SOURCE).toMatch(/if \(this\.reducedMotion \|\| this\.calm \|\| this\.lowFx\) return;/);
    expect(RENDERER_SOURCE).toMatch(/if \(this\.motionOff \|\| this\.lowFx \|\| engine\.comboTrail\.length === 0\) return;/);
    expect(RENDERER_SOURCE).toMatch(/if \(this\.motionOff \|\| this\.lowFx \|\| engine\.glows\.length === 0\) return;/);
  });

  it('renderer lowFx: at most 12 static ambient dots, frozen theme offset, and <= 40 draw calls under stress', () => {
    const e = new GameEngine();
    e.reset({ width: 750, height: 1000, bottomOffset: 150 });
    e.debugGod();
    e.debugSetCombo(20);
    const control = { axis: 1, dragTargetX: null, snap: false };
    for (let i = 0; i < 240; i++) {
      e.update(1 / 60, control);
      e.freezeTime = 0;
    }
    e.setLowFx(true);
    e.particles.emit({
      count: 400,
      x: 300,
      y: 300,
      speedMin: 10,
      speedMax: 60,
      lifeMin: 1,
      lifeMax: 2,
      sizeMin: 2,
      sizeMax: 5,
      colors: ['53, 242, 255', '138, 92, 255'],
    });

    const { renderer, counts } = makeRenderer();
    renderer.setLowFx(true);
    renderer.setBgTheme('first_light');
    renderer.setCalm(false, false, false);
    renderer.setReducedMotion(false);
    const drawCtx = (renderer as unknown as { ctx: CanvasRenderingContext2D }).ctx;
    expect(renderer.lowFxActive).toBe(true);
    expect(renderer.lowFxAmbientCount).toBeLessThanOrEqual(12);
    expect(e.particles.items.length).toBeLessThanOrEqual(60);

    // Warm up sprite caches, then reset the counter and render one stressed frame.
    renderer.render(1 / 60, 'playing', e);
    counts.total = 0;
    for (const k of Object.keys(counts.methods)) delete counts.methods[k];
    renderer.render(1 / 60, 'playing', e);
    expect(renderer.lowFxFrameDrawCalls).toBeLessThanOrEqual(40);
    expect(counts.total).toBeLessThanOrEqual(40);

    // Static theme backdrop: the offset stays frozen while lowFx is on.
    for (let i = 0; i < 120; i++) renderer.render(1 / 60, 'playing', e);
    expect(renderer.currentBgThemeOffset()).toBe(0);
    expect(renderer.currentBgThemeId()).toBe('first_light');
    for (const id of ['default', 'first_light', 'aurora', 'echo_field'] as const) {
      renderer.setBgTheme(id);
      renderer.render(1 / 60, 'playing', e);
      expect(renderer.currentBgThemeId()).toBe(id);
      expect(renderer.currentBgThemeOffset()).toBe(0);
    }

    // The static ambient batch is one fill, uses cyan and does not move with time.
    counts.total = 0;
    for (const k of Object.keys(counts.methods)) delete counts.methods[k];
    renderer.setBgTheme('default');
    renderer.render(1 / 60, 'playing', e);
    expect(counts.total).toBeLessThanOrEqual(40);
    // Menu path uses the same budget.
    renderer.render(1 / 60, 'menu', e);
    renderer.render(1 / 60, 'menu', e);
    expect(renderer.lowFxFrameDrawCalls).toBeLessThanOrEqual(40);

    // Calm Play / Reduce Motion still apply while lowFx is on.
    renderer.setCalm(true, true, true);
    expect(renderer.calmActive).toBe(true);
    renderer.setReducedMotion(true);
    expect(renderer.shakeScale).toBe(0);
    renderer.render(1 / 60, 'playing', e);
    expect(renderer.lowFxFrameDrawCalls).toBeLessThanOrEqual(40);
    expect(renderer.currentBgThemeOffset()).toBe(0);
    // Turning lowFx off restores the normal path; no error.
    renderer.setLowFx(false);
    expect(renderer.lowFxActive).toBe(false);
    expect(renderer.render(1 / 60, 'playing', e)).toBeUndefined();
    expect(drawCtx).toBeTruthy();
  });

  it('source guards: lowFx gates glow, trail, background and ambient, and has no red colour', () => {
    expect(RENDERER_SOURCE).toContain("return this.reducedMotion || this.calm || this.stillBg || this.noMovingBackground || this.lowFx;");
    expect(RENDERER_SOURCE).toContain("ctx.fillStyle = '#35F2FF';");
    expect(RENDERER_SOURCE).toContain('const count = this.lowFx ? lowFxAmbientLimit(baseCount, true) : baseCount;');
    expect(RENDERER_SOURCE).not.toMatch(/lowFx[\s\S]{0,120}#ff0000/i);
    expect(LOW_FX_SOURCE).toContain('particles: 60');
    expect(LOW_FX_SOURCE).toContain('trail: 8');
    expect(LOW_FX_SOURCE).toContain('ambient: 12');
    expect(LOW_FX_SOURCE).toContain('drawCalls: 40');
  });
});

beforeEach(() => {
  window.localStorage.clear();
});
