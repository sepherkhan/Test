import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { LootUI } from '../src/ui/loot';
import type { CrateId } from '../src/game/crates';
import { setLang } from '../src/i18n';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS = readFileSync(path.join(ROOT, 'src', 'style.css'), 'utf8');
const LOOT_MARKUP = HTML.match(/<section id="screen-loot"[\s\S]*?<\/section>/)?.[0] ?? '';
const CJK = /[\u3400-\u9fff]/;

let ui: LootUI | null = null;

function viewState(crate: CrateId = 'spaceship') {
  return {
    balance: 5000,
    owned: new Set<string>(),
    reduceMotion: false,
    calm: false,
    crate,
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

const LIVE_ODDS_ZH: Array<[string, string]> = [
  ['普通', '49.9%'],
  ['精良', '30%'],
  ['稀有', '15%'],
  ['史诗', '5%'],
  ['隐藏', '0.1%'],
];

const EN_TITLE = 'Crate odds';
const EN_LINE =
  'These odds are fixed. They are the same for every player, and they show before every crate you open.';
const ZH_TITLE = '宝箱概率';
const ZH_LINE = '这些概率是固定的。对所有玩家都一样，每次开箱前都会显示。';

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
  it('places one Crate odds row on the picker and one in the crate sheet', () => {
    const picker = rowButton('btn-loot-odds-picker');
    const sheet = rowButton('btn-loot-odds-sheet');
    expect(picker.closest('#loot-view-open')).not.toBeNull();
    expect(picker.closest('#shop-sheet')).toBeNull();
    expect(sheet.closest('#shop-sheet')).not.toBeNull();
    expect(picker.textContent?.trim()).toBe(EN_TITLE);
    expect(sheet.textContent?.trim()).toBe(EN_TITLE);
    expect(picker.getAttribute('aria-label')).toBe(EN_TITLE);
    expect(sheet.getAttribute('aria-label')).toBe(EN_TITLE);
  });

  it('opens the existing odds panel from the picker with the five live numbers', () => {
    const picker = rowButton('btn-loot-odds-picker');
    picker.click();
    expect(document.getElementById('loot-view-odds')!.hidden).toBe(false);
    expect(document.getElementById('loot-view-open')!.hidden).toBe(true);
    expect(document.getElementById('loot-odds-title')?.textContent).toBe(EN_TITLE);
    expect(document.getElementById('loot-odds-line')?.textContent).toBe(EN_LINE);
    expect(panelNumbers()).toEqual(LIVE_ODDS);
  });

  it('opens the existing odds panel from the crate sheet and returns to the sheet', () => {
    const tile = document.querySelector<HTMLButtonElement>('.shop-tile[data-crate="spaceship"]');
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

  it('shows Crate odds with no Chinese in English mode, and 宝箱概率 in Chinese mode', async () => {
    for (const id of ['btn-loot-odds-picker', 'btn-loot-odds-sheet']) {
      const btn = rowButton(id);
      expect(btn.textContent).not.toMatch(CJK);
      expect(btn.getAttribute('aria-label')).not.toMatch(CJK);
      expect(btn.textContent?.trim()).toBe(EN_TITLE);
      expect(btn.getAttribute('aria-label')).toBe(EN_TITLE);
    }

    setLang('zh');
    for (const id of ['btn-loot-odds-picker', 'btn-loot-odds-sheet']) {
      const btn = rowButton(id);
      expect(btn.textContent?.trim()).toBe(ZH_TITLE);
      expect(btn.getAttribute('aria-label')).toBe(ZH_TITLE);
      expect(btn.getAttribute('aria-label')).not.toContain('REAL ODDS');
    }
    expect(document.getElementById('loot-odds-title')?.textContent).toBe(ZH_TITLE);
    expect(document.getElementById('loot-odds-line')?.textContent).toBe(ZH_LINE);
    rowButton('btn-loot-odds-picker').click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.getElementById('loot-odds-title')?.textContent).toBe(ZH_TITLE);
    expect(document.getElementById('loot-odds-line')?.textContent).toBe(ZH_LINE);
    expect(panelNumbers()).toEqual(LIVE_ODDS_ZH);

    setLang('en');
    for (const id of ['btn-loot-odds-picker', 'btn-loot-odds-sheet']) {
      const btn = rowButton(id);
      expect(btn.textContent?.trim()).toBe(EN_TITLE);
      expect(btn.getAttribute('aria-label')).toBe(EN_TITLE);
      expect(btn.textContent).not.toMatch(CJK);
    }
    expect(panelNumbers()).toEqual(LIVE_ODDS);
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

  it('shows each crate the odds it really rolls and says plainly when there is no Secret', async () => {
    ui!.close();
    ui!.open(viewState('volcano'));
    rowButton('btn-loot-odds-picker').click();
    expect(panelNumbers()).toEqual([
      ['Common', '49.9%'],
      ['Uncommon', '30%'],
      ['Rare', '15%'],
      ['Epic', '5.1%'],
      ['Secret', '0%'],
    ]);
    expect(document.querySelector('#loot-odds-body .loot-odds-no-secret')?.textContent).toBe(
      'No Secret skin in this crate',
    );

    ui!.close();
    ui!.open(viewState('frost'));
    rowButton('btn-loot-odds-picker').click();
    expect(panelNumbers()).toEqual([
      ['Common', '49.9%'],
      ['Uncommon', '30%'],
      ['Rare', '20.1%'],
      ['Epic', '0%'],
      ['Secret', '0%'],
    ]);
    expect(document.querySelector('#loot-odds-body .loot-odds-no-secret')?.textContent).toBe(
      'No Secret skin in this crate',
    );

    ui!.close();
    ui!.open(viewState('spellbook'));
    rowButton('btn-loot-odds-picker').click();
    expect(panelNumbers()).toEqual([
      ['Common', '49.9%'],
      ['Uncommon', '30%'],
      ['Rare', '20%'],
      ['Epic', '0%'],
      ['Secret', '0.1%'],
    ]);
    expect(document.querySelector('#loot-odds-body .loot-odds-no-secret')).toBeNull();

    setLang('zh');
    ui!.close();
    ui!.open(viewState('volcano'));
    rowButton('btn-loot-odds-picker').click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(panelNumbers()).toEqual([
      ['普通', '49.9%'],
      ['精良', '30%'],
      ['稀有', '15%'],
      ['史诗', '5.1%'],
      ['隐藏', '0%'],
    ]);
    expect(document.querySelector('#loot-odds-body .loot-odds-no-secret')?.textContent).toBe(
      '这个宝箱没有隐藏皮肤',
    );

    setLang('en');
    ui!.close();
    ui!.open(viewState('volcano'));
    document.querySelector<HTMLButtonElement>('.shop-tile[data-crate="volcano"]')!.click();
    expect(document.querySelector('#shop-odds-secret')?.textContent).toBe('No Secret skin in this crate');
    expect(
      Array.from(document.querySelectorAll('#shop-odds-body .shop-odds-row')).map((row) => [
        row.querySelector('span')?.textContent,
        row.querySelectorAll('span')[1]?.textContent,
      ]),
    ).toEqual([
      ['Common', '49.9%'],
      ['Uncommon', '30%'],
      ['Rare', '15%'],
      ['Epic', '5.1%'],
    ]);
    rowButton('btn-loot-open-ten').click();
    expect(
      Array.from(document.querySelectorAll('#loot-bundle-confirm-odds .loot-bundle-confirm__odds-row')).map(
        (row) => [row.querySelector('b')?.textContent, row.dataset.tier],
      ),
    ).toEqual([
      ['49.9%', 'common'],
      ['30%', 'rare'],
      ['15%', 'epic'],
      ['5.1%', 'legendary'],
      ['0%', 'secret'],
    ]);
    expect(document.querySelector('#loot-bundle-confirm-odds .loot-odds-no-secret')?.textContent).toBe(
      'No Secret skin in this crate',
    );
  });
});
