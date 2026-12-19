import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { LootUI } from '../src/ui/loot';
import { setLang } from '../src/i18n';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS = readFileSync(path.join(ROOT, 'src', 'style.css'), 'utf8');
const LOOT_MARKUP = HTML.match(/<section id="screen-loot"[\s\S]*?<\/section>/)?.[0] ?? '';
const CJK = /[\u3400-\u9fff]/;

let ui: LootUI | null = null;

function viewState() {
  return {
    balance: 5000,
    owned: new Set<string>(),
    reduceMotion: false,
    calm: false,
    crate: 'spaceship' as const,
  };
}

function mockCanvas(): void {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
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
      clearRect: noop,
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
}

function rowButton(id: string): HTMLButtonElement {
  const btn = document.getElementById(id) as HTMLButtonElement | null;
  expect(btn, `${id} exists`).not.toBeNull();
  return btn!;
}

function panelNumbers(): Array<[string, string]> {
  return Array.from(document.querySelectorAll('#loot-odds-body .loot-odds-row')).map((row) => [
    row.querySelector('.loot-odds-row__name')?.textContent ?? '',
    row.querySelector('.loot-odds-row__pct')?.textContent ?? '',
  ]);
}

const LIVE_ODDS: Array<[string, string]> = [
  ['Common', '49.9%'],
  ['Uncommon', '30%'],
  ['Rare', '15%'],
  ['Epic', '5%'],
  ['Secret', '0.1%'],
];

beforeEach(() => {
  window.localStorage.clear();
  setLang('en');
  document.body.innerHTML = LOOT_MARKUP;
  mockCanvas();
  ui = new LootUI({
    onClose: vi.fn(),
    onOpen: vi.fn(),
    onCrate: vi.fn(),
    onCollection: vi.fn(),
    onSound: vi.fn(),
    onHaptic: vi.fn(),
  });
  ui.open(viewState());
});

afterEach(() => {
  ui?.close();
  ui = null;
  setLang('en');
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('visible crate odds entry', () => {
  it('places one REAL ODDS row on the picker and one in the crate sheet', () => {
    const picker = rowButton('btn-loot-odds-picker');
    const sheet = rowButton('btn-loot-odds-sheet');
    expect(picker.closest('#loot-view-open')).not.toBeNull();
    expect(picker.closest('#shop-sheet')).toBeNull();
    expect(sheet.closest('#shop-sheet')).not.toBeNull();
    expect(picker.textContent?.trim()).toBe('REAL ODDS');
    expect(sheet.textContent?.trim()).toBe('REAL ODDS');
    expect(picker.getAttribute('aria-label')).toBe('REAL ODDS');
    expect(sheet.getAttribute('aria-label')).toBe('REAL ODDS');
  });

  it('opens the existing odds panel from the picker with the five live numbers', () => {
    const picker = rowButton('btn-loot-odds-picker');
    picker.click();
    expect(document.getElementById('loot-view-odds')!.hidden).toBe(false);
    expect(document.getElementById('loot-view-open')!.hidden).toBe(true);
    expect(document.querySelector('#loot-view-odds .eyebrow')?.textContent).toBe('REAL ODDS');
    expect(panelNumbers()).toEqual(LIVE_ODDS);
  });

  it('opens the existing odds panel from the crate sheet and returns to the sheet', () => {
    const tile = document.querySelector<HTMLButtonElement>('.shop-tile');
    expect(tile).not.toBeNull();
    tile!.click();
    expect(document.getElementById('shop-sheet')!.hidden).toBe(false);

    const sheet = rowButton('btn-loot-odds-sheet');
    sheet.click();
    expect(document.getElementById('loot-view-odds')!.hidden).toBe(false);
    expect(panelNumbers()).toEqual(LIVE_ODDS);

    document.getElementById('btn-loot-odds-close')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(document.getElementById('loot-view-odds')!.hidden).toBe(true);
    expect(document.getElementById('loot-view-open')!.hidden).toBe(false);
    expect(document.getElementById('shop-sheet')!.hidden).toBe(false);
  });

  it('shows REAL ODDS with no Chinese in English mode, and 真实概率 in Chinese mode', () => {
    for (const id of ['btn-loot-odds-picker', 'btn-loot-odds-sheet']) {
      const btn = rowButton(id);
      expect(btn.textContent).not.toMatch(CJK);
      expect(btn.getAttribute('aria-label')).not.toMatch(CJK);
      expect(btn.textContent?.trim()).toBe('REAL ODDS');
      expect(btn.getAttribute('aria-label')).toBe('REAL ODDS');
    }

    setLang('zh');
    for (const id of ['btn-loot-odds-picker', 'btn-loot-odds-sheet']) {
      const btn = rowButton(id);
      expect(btn.textContent?.trim()).toBe('真实概率');
      expect(btn.getAttribute('aria-label')).toBe('真实概率');
      expect(btn.getAttribute('aria-label')).not.toContain('REAL ODDS');
    }

    setLang('en');
    for (const id of ['btn-loot-odds-picker', 'btn-loot-odds-sheet']) {
      const btn = rowButton(id);
      expect(btn.textContent?.trim()).toBe('REAL ODDS');
      expect(btn.getAttribute('aria-label')).toBe('REAL ODDS');
      expect(btn.textContent).not.toMatch(CJK);
    }
  });

  it('keeps the row static for Calm Play and Reduce Motion without moving existing Open buttons', () => {
    expect(CSS).toMatch(/\.odds-entry\s*\{[^}]*min-height:\s*44px/s);
    expect(CSS).toMatch(/\.odds-entry\s*\{[^}]*animation:\s*none !important/s);
    expect(CSS).toMatch(/\.odds-entry\s*\{[^}]*transition:\s*none !important/s);
    expect(CSS).toMatch(/#app\[data-calm='true'\] \.odds-entry[\s\S]*?transition:\s*none !important/);
    expect(CSS).toMatch(/#app\[data-reduce-motion='true'\] \.odds-entry[\s\S]*?transition:\s*none !important/);
    expect(CSS).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.odds-entry\s*\{[^}]*transition:\s*none !important/s);
    expect(CSS).toMatch(/\.shop-sheet--bundles \.shop-open-row\s*\{[^}]*top:\s*548px/s);
    expect(CSS).toMatch(/\.odds-entry--sheet\s*\{[^}]*top:\s*612px/s);
  });
});
