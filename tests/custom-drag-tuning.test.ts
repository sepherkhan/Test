import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_DRAG_SCALE,
  DRAG_SCALE_FAST,
  DRAG_SCALE_KEY,
  DRAG_SCALE_NORMAL,
  DRAG_SCALE_OPTIONS,
  DRAG_SCALE_SLOW,
  normalizeDragScale,
  parseDragScale,
  readDragScale,
  writeDragScale,
  type DragScale,
} from '../src/game/dragTuning';
import { SAVE_VERSION, defaultSave } from '../src/game/save';
import { DEV_TOOLS_ENABLED } from '../src/config/flags';
import { t } from '../src/game/strings';
import { InputController } from '../src/game/input';
import { SettingsUI, type SettingsHandlers, type SettingsView } from '../src/ui/settings';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const SETTINGS_CSS = readFileSync(path.join(ROOT, 'src/settings.css'), 'utf8');
const INPUT_SOURCE = readFileSync(path.join(ROOT, 'src/game/input.ts'), 'utf8');
const GAME_SOURCE = readFileSync(path.join(ROOT, 'src/game/game.ts'), 'utf8');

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

function makeInput(opts: { width?: number; worldWidth?: number; minX?: number; maxX?: number } = {}) {
  const width = opts.width ?? 400;
  const worldWidth = opts.worldWidth ?? width;
  const canvas = document.createElement('canvas');
  const left = document.createElement('button');
  const right = document.createElement('button');
  document.body.append(canvas, left, right);
  canvas.getBoundingClientRect = () =>
    ({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: width,
      bottom: 640,
      width,
      height: 640,
      toJSON() {
        return {};
      },
    }) as DOMRect;
  const handlers = {
    onPauseToggle: vi.fn(),
    onSpaceToggle: vi.fn(),
    onConfirm: vi.fn(),
    onGesture: vi.fn(),
    onTouchDetected: vi.fn(),
  };
  const input = new InputController(canvas, left, right, handlers);
  input.setField(0, width, width);
  input.setBounds(opts.minX ?? 38, opts.maxX ?? worldWidth - 38, worldWidth);
  input.reset(worldWidth / 2);
  input.setEnabled(true);

  const pointer = (type: string, clientX: number, clientY = 400, time = performance.now(), id = 1) => {
    const ev = new Event(type, { bubbles: true, cancelable: true });
    const set = (key: string, value: unknown) => Object.defineProperty(ev, key, { configurable: true, value });
    set('pointerId', id);
    set('pointerType', 'touch');
    set('isPrimary', true);
    set('button', 0);
    set('clientX', clientX);
    set('clientY', clientY);
    set('timeStamp', time);
    canvas.dispatchEvent(ev);
  };
  return { input, pointer, canvas };
}

function settingsView(overrides: Partial<SettingsView> = {}): SettingsView {
  return {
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
    ...overrides,
  };
}

function mountSettings() {
  const doc = new DOMParser().parseFromString(HTML, 'text/html');
  doc.querySelectorAll('script').forEach((script) => script.remove());
  document.body.innerHTML = doc.body.innerHTML;
  const onDragScale = vi.fn();
  const handlers: SettingsHandlers = {
    onBack: vi.fn(),
    onVolSfx: vi.fn(),
    onVolMusic: vi.fn(),
    onMute: vi.fn(),
    onLang: vi.fn(),
    onCalmPlay: vi.fn(),
    onCalmSofter: vi.fn(),
    onCalmNoBg: vi.fn(),
    onCalmSteady: vi.fn(),
    onOneThumb: vi.fn(),
    onDragScale,
    onName: vi.fn(() => ''),
    onReset: vi.fn(),
    onDataChanged: vi.fn(),
  };
  const ui = new SettingsUI(handlers);
  return { ui, onDragScale };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.localStorage.clear();
  document.body.innerHTML = '';
});

describe('PASS K custom drag tuning: storage and copy', () => {
  it('uses nd.set.dragScale with exact values and default Normal 1.0, without a save-version change', () => {
    expect(DRAG_SCALE_KEY).toBe('nd.set.dragScale');
    expect(DRAG_SCALE_SLOW).toBe(0.8);
    expect(DRAG_SCALE_NORMAL).toBe(1);
    expect(DRAG_SCALE_FAST).toBe(1.25);
    expect(DEFAULT_DRAG_SCALE).toBe(1);
    expect(DRAG_SCALE_OPTIONS.map((o) => [o.id, o.scale])).toEqual([
      ['slow', 0.8],
      ['normal', 1],
      ['fast', 1.25],
    ]);
    expect(SAVE_VERSION).toBe(3);
    expect(DEV_TOOLS_ENABLED).toBe(true);
    expect(defaultSave().v).toBe(3);
    expect('dragScale' in defaultSave()).toBe(false);
  });

  it('normalizes missing, valid and invalid values to Slow/Normal/Fast or Normal fallback', () => {
    expect(normalizeDragScale(0.8)).toBe(0.8);
    expect(normalizeDragScale(1)).toBe(1);
    expect(normalizeDragScale(1.25)).toBe(1.25);
    expect(parseDragScale('0.8')).toBe(0.8);
    expect(parseDragScale('1.0')).toBe(1);
    expect(parseDragScale('1.25')).toBe(1.25);
    for (const bad of [null, undefined, '', '  ', 'slow', '2', 0, NaN, Infinity, {}, []]) {
      expect(parseDragScale(bad), String(bad)).toBeNull();
      expect(normalizeDragScale(bad), String(bad)).toBe(1);
    }
  });

  it('reads and writes only nd.set.dragScale, survives reload and keeps old value on write failure', () => {
    const storage = memoryStorage({ 'neonDodge.save': '{"v":3}' });
    expect(readDragScale(storage)).toBe(1);
    expect(writeDragScale(0.8, storage)).toBe(true);
    expect(storage.getItem('nd.set.dragScale')).toBe('0.8');
    expect(readDragScale(storage)).toBe(0.8);
    expect(writeDragScale(1, storage)).toBe(true);
    expect(storage.getItem('nd.set.dragScale')).toBe('1');
    expect(readDragScale(storage)).toBe(1);
    expect(writeDragScale(1.25, storage)).toBe(true);
    expect(storage.getItem('nd.set.dragScale')).toBe('1.25');
    expect(readDragScale(storage)).toBe(1.25);
    expect(storage.getItem('neonDodge.save')).toBe('{"v":3}');
    expect(writeDragScale(2, storage)).toBe(false);
    expect(storage.getItem('nd.set.dragScale')).toBe('1.25');
    storage.setItem('nd.set.dragScale', 'huge');
    expect(readDragScale(storage)).toBe(1);
    storage.setItem('nd.set.dragScale', '1.0');
    expect(readDragScale(storage)).toBe(1);

    const failing = memoryStorage({ 'nd.set.dragScale': '0.8' });
    failing.setItem = () => {
      throw new Error('quota');
    };
    expect(writeDragScale(1.25, failing)).toBe(false);
    expect(readDragScale(failing)).toBe(0.8);
    expect(writeDragScale(1.25, null)).toBe(false);
  });

  it('ships exact EN and zh labels, note, options and screen-reader strings', () => {
    expect(t('set.group.controls', 'en')).toBe('Controls');
    expect(t('set.group.controls', 'zh')).toBe('操作');
    expect(t('set.dragSensitivity', 'en')).toBe('Drag sensitivity');
    expect(t('set.dragSensitivity', 'zh')).toBe('拖动灵敏度');
    expect(t('set.dragSensitivity.desc', 'en')).toBe('Changes how far your drag moves the player.');
    expect(t('set.dragSensitivity.desc', 'zh')).toBe('调整拖动时玩家移动的距离。');
    expect([t('set.dragSensitivity.slow', 'en'), t('set.dragSensitivity.normal', 'en'), t('set.dragSensitivity.fast', 'en')]).toEqual([
      'Slow',
      'Normal',
      'Fast',
    ]);
    expect([t('set.dragSensitivity.slow', 'zh'), t('set.dragSensitivity.normal', 'zh'), t('set.dragSensitivity.fast', 'zh')]).toEqual([
      '慢',
      '标准',
      '快',
    ]);
    expect([
      t('set.dragSensitivity.sr.slow', 'en'),
      t('set.dragSensitivity.sr.normal', 'en'),
      t('set.dragSensitivity.sr.fast', 'en'),
    ]).toEqual(['Drag sensitivity, Slow', 'Drag sensitivity, Normal', 'Drag sensitivity, Fast']);
    expect([
      t('set.dragSensitivity.sr.slow', 'zh'),
      t('set.dragSensitivity.sr.normal', 'zh'),
      t('set.dragSensitivity.sr.fast', 'zh'),
    ]).toEqual(['拖动灵敏度，慢', '拖动灵敏度，标准', '拖动灵敏度，快']);
  });

  it('adds the Controls group markup with three 44 px segments and no red', () => {
    const doc = new DOMParser().parseFromString(HTML, 'text/html');
    const screen = doc.getElementById('screen-settings')!;
    const controls = screen.querySelector<HTMLElement>('.set-group[data-group="controls"]')!;
    expect(controls).not.toBeNull();
    expect(controls.id).toBe('settings-controls');
    expect(controls.querySelector('.set-group__title')?.textContent?.trim()).toBe('Controls');
    const label = controls.querySelector('#set-drag-sensitivity-label')!;
    expect(label.textContent).toBe('Drag sensitivity');
    expect(controls.querySelector('.set-row__desc')?.textContent).toBe('Changes how far your drag moves the player.');
    const btns = Array.from(controls.querySelectorAll<HTMLButtonElement>('.set-dragscale__btn'));
    expect(btns.map((b) => b.id)).toEqual(['set-drag-slow', 'set-drag-normal', 'set-drag-fast']);
    expect(btns.map((b) => b.dataset.dragScale)).toEqual(['0.8', '1', '1.25']);
    expect(btns.map((b) => b.textContent?.trim())).toEqual(['Slow', 'Normal', 'Fast']);
    expect(btns.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
    expect(btns.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Drag sensitivity, Slow',
      'Drag sensitivity, Normal',
      'Drag sensitivity, Fast',
    ]);
    expect(SETTINGS_CSS).toMatch(/\.set-row--dragscale \.set-row__control\.set-textsize[\s\S]*?grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/);
    expect(SETTINGS_CSS).toMatch(/\.set-textsize__btn\s*\{[^}]*height:\s*44px;[^}]*min-height:\s*44px;/s);
    expect(controls.innerHTML).not.toMatch(/#ff|red/i);
  });
});

describe('PASS K custom drag tuning: Settings UI and persistence', () => {
  it('renders all options, calls onDragScale and switches selection in EN and zh', () => {
    const { ui, onDragScale } = mountSettings();
    try {
      ui.open(settingsView({ lang: 'en', dragScale: 1 }));
      const slow = document.getElementById('set-drag-slow') as HTMLButtonElement;
      const normal = document.getElementById('set-drag-normal') as HTMLButtonElement;
      const fast = document.getElementById('set-drag-fast') as HTMLButtonElement;
      expect([slow, normal, fast].map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
      slow.click();
      expect(onDragScale).toHaveBeenCalledWith(0.8);
      expect([slow, normal, fast].map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
      fast.click();
      expect(onDragScale).toHaveBeenCalledWith(1.25);
      expect([slow, normal, fast].map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true']);
      normal.click();
      expect(onDragScale).toHaveBeenCalledWith(1);

      ui.setView(settingsView({ lang: 'zh', dragScale: 0.8 }));
      expect(document.getElementById('set-g-controls')?.textContent).toBe('操作');
      expect(document.getElementById('set-drag-sensitivity-label')?.textContent).toBe('拖动灵敏度');
      expect(document.querySelector('.set-row--dragscale .set-row__desc')?.textContent).toBe('调整拖动时玩家移动的距离。');
      expect([slow, normal, fast].map((b) => b.textContent?.trim())).toEqual(['慢', '标准', '快']);
      expect([slow, normal, fast].map((b) => b.getAttribute('aria-label'))).toEqual([
        '拖动灵敏度，慢',
        '拖动灵敏度，标准',
        '拖动灵敏度，快',
      ]);
      expect([slow, normal, fast].map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
    } finally {
      ui.destroy();
    }
  });

  it('wires Game storage apply and change without restarting the run', () => {
    expect(GAME_SOURCE).toContain("onDragScale: (scale) => this.changeDragScale(scale)");
    expect(GAME_SOURCE).toContain('this.input.setDragScale(dragScale)');
    expect(GAME_SOURCE).toContain('writeDragScale(next)');
    expect(GAME_SOURCE).toContain('this.input.setDragScale(scale)');
    expect(GAME_SOURCE).toContain("event.key === DRAG_SCALE_KEY || event.key === null");
    // Change path must not restart or apply a new run.
    const start = GAME_SOURCE.indexOf('private changeDragScale');
    const end = GAME_SOURCE.indexOf('private onDragScaleStorageChange', start);
    const block = GAME_SOURCE.slice(start, end);
    expect(block).not.toMatch(/startRun|startCampaign|engine\.reset|input\.reset|setEnabled|setState/);
  });
});

describe('PASS K custom drag tuning: input mapping', () => {
  const scales: DragScale[] = [0.8, 1, 1.25];

  it('scales drag delta, not the touch start point, for each value', () => {
    for (const scale of scales) {
      const { input, pointer } = makeInput({ worldWidth: 400, minX: 38, maxX: 362 });
      input.setDragScale(scale);
      expect(input.getDragScale()).toBe(scale);
      const t0 = performance.now();
      pointer('pointerdown', 220, 400, t0);
      // Touch start point is unscaled at every value.
      expect(input.getState().dragTargetX).toBeCloseTo(220, 5);
      pointer('pointermove', 260, 400, t0 + 200);
      expect(input.getState().dragTargetX).toBeCloseTo(220 + 40 * scale, 5);
      pointer('pointermove', 300, 400, t0 + 400);
      expect(input.getState().dragTargetX).toBeCloseTo(220 + 80 * scale, 5);
      pointer('pointerup', 300, 400, t0 + 420);
      input.destroy();
      document.body.innerHTML = '';
    }
  });

  it('matches today at Normal (target mapping and snap conditions across moves)', () => {
    const { input, pointer } = makeInput({ worldWidth: 400, minX: 38, maxX: 362 });
    input.setDragScale(1);
    const t0 = performance.now();
    pointer('pointerdown', 180, 400, t0);
    expect(input.worldX).toBeCloseTo(180, 5);
    expect(input.getState().snap).toBe(true); // grab snap latched once
    const seq: Array<[number, number, boolean]> = [
      [190, 300, false], // 10 world, slow -> below deadzone? 10 >= 4, updates
      [260, 600, false], // 70 world, slow
      [320, 620, true], // 60 world in 20 ms -> 3000 > 2500 snap
      [600, 700, true], // 280 world > 180 snap + clamped to 362
      [100, 900, true], // back below min -> clamped at 38
    ];
    for (const [clientX, dtMs, expectSnap] of seq) {
      const prev = input.worldX;
      pointer('pointermove', clientX, 400, t0 + dtMs);
      const state = input.getState();
      expect(state.snap, `snap at ${clientX}`).toBe(expectSnap);
      expect(state.dragTargetX, `target at ${clientX}`).toBeCloseTo(Math.max(38, Math.min(362, clientX)), 5);
      if (Math.abs(Math.max(38, Math.min(362, clientX)) - prev) < 4) {
        expect(state.dragTargetX).toBeCloseTo(prev, 5);
      }
    }
    input.destroy();
  });

  it('clamps to the playfield on all four drag directions at each scale', () => {
    for (const scale of scales) {
      const { input, pointer } = makeInput({ worldWidth: 400, minX: 38, maxX: 362 });
      input.setDragScale(scale);
      const t0 = performance.now();
      pointer('pointerdown', 200, 300, t0);
      pointer('pointermove', 5000, 300, t0 + 300);
      expect(input.getState().dragTargetX).toBe(362);
      pointer('pointermove', -5000, 300, t0 + 600);
      expect(input.getState().dragTargetX).toBe(38);
      pointer('pointerup', 200, 300, t0 + 650);
      // Up and down drags never leave the playfield or change x.
      pointer('pointerdown', 200, 300, t0 + 700);
      pointer('pointermove', 200, -2000, t0 + 900);
      expect(input.getState().dragTargetX).toBe(200);
      pointer('pointermove', 200, 5000, t0 + 1100);
      expect(input.getState().dragTargetX).toBe(200);
      expect(input.worldX).toBeGreaterThanOrEqual(38);
      expect(input.worldX).toBeLessThanOrEqual(362);
      input.destroy();
      document.body.innerHTML = '';
    }
  });

  it('keeps the relative iPad/letterboxed anchor and touch offset at Normal', () => {
    const { input, pointer } = makeInput({ width: 800, worldWidth: 1000, minX: 38, maxX: 962 });
    input.setField(200, 400, 800);
    input.setDragScale(1);
    const t0 = performance.now();
    // Canvas 800 px, playfield offset 200 px and 400 px wide, world 1000.
    pointer('pointerdown', 300, 640, t0);
    expect(input.getState().dragTargetX).toBeCloseTo(250, 5); // (300-200)/400*1000
    pointer('pointermove', 350, 10, t0 + 300);
    expect(input.getState().dragTargetX).toBeCloseTo(375, 5); // +50 px -> +125 world
    pointer('pointermove', 300, 900, t0 + 600);
    expect(input.getState().dragTargetX).toBeCloseTo(250, 5); // returns to anchor
    input.destroy();
  });

  it('resets the anchor on pause/resume and carries no drag across the pause', () => {
    for (const scale of scales) {
      const { input, pointer } = makeInput({ worldWidth: 400, minX: 38, maxX: 362 });
      input.setDragScale(scale);
      const t0 = performance.now();
      pointer('pointerdown', 200, 400, t0);
      pointer('pointermove', 260, 400, t0 + 300);
      expect(input.getState().dragTargetX).toBeCloseTo(200 + 60 * scale, 5);
      // Pause: disable, release all, reset at the orb.
      input.setEnabled(false);
      input.releaseAll();
      expect(input.dragging).toBe(false);
      input.reset(150);
      expect(input.getState().dragTargetX).toBeNull();
      // Stale moves during pause do nothing.
      pointer('pointermove', 300, 400, t0 + 500);
      expect(input.worldX).toBe(150);
      expect(input.getState().dragTargetX).toBeNull();
      // Resume: no carried drag until a fresh touch down.
      input.setEnabled(true);
      pointer('pointermove', 320, 400, t0 + 700);
      expect(input.getState().dragTargetX).toBeNull();
      expect(input.worldX).toBe(150);
      pointer('pointerdown', 220, 400, t0 + 900);
      expect(input.getState().dragTargetX).toBeCloseTo(220, 5);
      pointer('pointermove', 250, 400, t0 + 1200);
      expect(input.getState().dragTargetX).toBeCloseTo(220 + 30 * scale, 5);
      input.destroy();
      document.body.innerHTML = '';
    }
  });

  it('applies a new scale on the next drag move without restarting or auto-moving', () => {
    const { input, pointer } = makeInput({ worldWidth: 400, minX: 38, maxX: 362 });
    input.setDragScale(1);
    const t0 = performance.now();
    pointer('pointerdown', 200, 400, t0);
    pointer('pointermove', 220, 400, t0 + 300);
    expect(input.getState().dragTargetX).toBe(220);
    // Change mid-drag: target stays put (no auto-move), anchor remains.
    input.setDragScale(1.25);
    expect(input.getState().dragTargetX).toBe(220);
    pointer('pointermove', 240, 400, t0 + 600);
    expect(input.getState().dragTargetX).toBeCloseTo(220 + 20 * 1.25, 5);
    input.setDragScale(0.8);
    expect(input.getState().dragTargetX).toBeCloseTo(245, 5);
    pointer('pointermove', 260, 400, t0 + 900);
    expect(input.getState().dragTargetX).toBeCloseTo(245 + 20 * 0.8, 5);
    input.destroy();
  });

  it('has no movement without input, no auto-move and no aim-assist path', () => {
    const { input, pointer } = makeInput({ worldWidth: 400, minX: 38, maxX: 362 });
    input.reset(200);
    input.setDragScale(1.25);
    for (let i = 0; i < 10; i++) {
      const state = input.getState();
      expect(state.axis).toBe(0);
      expect(state.dragTargetX).toBeNull();
      expect(state.snap).toBe(false);
    }
    expect(input.worldX).toBe(200);
    // A move before any pointerdown is ignored.
    pointer('pointermove', 340, 400, performance.now() + 200);
    expect(input.getState().dragTargetX).toBeNull();
    expect(input.worldX).toBe(200);
    // Input mapping is independent of Calm / Reduce Motion / one-thumb layout.
    expect(INPUT_SOURCE).not.toMatch(/calm|reduceMotion|oneThumb|aim|auto[- ]?move/i);
    expect(INPUT_SOURCE).toContain('dxWorld * this.dragScale');
    expect(INPUT_SOURCE).not.toMatch(/PLAYER\.hitRadius|spawn|speedFor|\bRNG\b/i);
    input.destroy();
  });

  it('works with one-thumb layout enabled for each drag value', () => {
    for (const scale of scales) {
      const { ui, onDragScale } = mountSettings();
      try {
        ui.open(settingsView({ oneThumb: true, dragScale: scale }));
        expect(document.getElementById('app')?.dataset.oneThumb ?? '').toBe('');
        const scaleBtn =
          scale === 0.8 ? 'set-drag-slow' : scale === 1 ? 'set-drag-normal' : 'set-drag-fast';
        expect(document.getElementById(scaleBtn)?.getAttribute('aria-pressed')).toBe('true');
        const { input, pointer } = makeInput({ worldWidth: 400, minX: 38, maxX: 362 });
        input.setDragScale(scale);
        const t0 = performance.now();
        pointer('pointerdown', 200, 400, t0);
        pointer('pointermove', 240, 400, t0 + 300);
        expect(input.getState().dragTargetX).toBeCloseTo(200 + 40 * scale, 5);
        input.destroy();
        expect(onDragScale).not.toHaveBeenCalled();
      } finally {
        ui.destroy();
        document.body.innerHTML = '';
      }
    }
  });
});
