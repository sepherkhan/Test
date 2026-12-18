import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  CALM_TOUR_CARD_COUNT,
  CALM_TOUR_CARDS,
  CALM_TOUR_KEY,
  CALM_TOUR_KEYS,
  calmTourButtonCopy,
  calmTourCardCopy,
  isCalmTourDone,
  markCalmTourDone,
  shouldShowCalmTour,
  type CalmTourFinishReason,
} from '../src/game/calmTour';
import { CalmTourUI } from '../src/ui/calmTour';
import { setLang } from '../src/i18n';
import { t } from '../src/game/strings';
import { SAVE_VERSION, defaultSave } from '../src/game/save';
import { DEV_TOOLS_ENABLED } from '../src/config/flags';

const ROOT = path.resolve(__dirname, '..');

const MARKUP = `
<div id="app">
  <section id="calm-tour" class="calm-tour" hidden>
    <div id="calm-tour-card" class="calm-tour__card" role="dialog" aria-modal="true" aria-labelledby="calm-tour-title" aria-describedby="calm-tour-body">
      <button id="btn-calm-tour-skip" class="calm-tour__skip" type="button">Skip</button>
      <h2 id="calm-tour-title" class="calm-tour__title"></h2>
      <div id="calm-tour-body" class="calm-tour__body" aria-live="polite"><p id="calm-tour-text" class="calm-tour__text"></p></div>
      <div class="calm-tour__actions"><button id="btn-calm-tour-next" class="calm-tour__next" type="button">Next</button></div>
    </div>
  </section>
</div>`;

const EN_CARDS = [
  ['Move', 'Hold left or right to move.'],
  ['Dodge', 'Stay clear of the glow blocks.'],
  ['Pause', 'Tap pause to stop the run at any time.'],
  ['Calm Play', 'Turn on Calm Play in Settings for still, quiet play.'],
];

const ZH_CARDS = [
  ['移动', '按住左或右移动。'],
  ['躲避', '避开发光方块。'],
  ['暂停', '点暂停可随时停止本局。'],
  ['平静模式', '在设置中开启平静模式，获得安静画面。'],
];

let active: CalmTourUI | null = null;

function el<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.lang = 'en';
  document.body.innerHTML = MARKUP;
  setLang('en');
  window.localStorage.clear();
});

afterEach(() => {
  active?.destroy();
  active = null;
  document.body.innerHTML = '';
  setLang('en');
});

function makeUI(onFinish: (reason: CalmTourFinishReason) => void = () => {}): CalmTourUI {
  active = new CalmTourUI({ onFinish });
  return active;
}

describe('first-run calm tour state, keys and strings', () => {
  it('uses only nd.tour.done and writes exactly 1', () => {
    expect(CALM_TOUR_KEY).toBe('nd.tour.done');
    expect(CALM_TOUR_KEYS).toEqual({ done: 'nd.tour.done' });
    expect(CALM_TOUR_CARD_COUNT).toBe(4);
    expect(window.localStorage.getItem(CALM_TOUR_KEY)).toBeNull();
    expect(isCalmTourDone()).toBe(false);
    expect(markCalmTourDone()).toBe(true);
    expect(window.localStorage.getItem(CALM_TOUR_KEY)).toBe('1');
    expect(isCalmTourDone()).toBe(true);
  });

  it('shows only when there is no save data and no done key', () => {
    expect(shouldShowCalmTour(false)).toBe(true);
    expect(shouldShowCalmTour(true)).toBe(false);
    markCalmTourDone();
    expect(shouldShowCalmTour(false)).toBe(false);
    expect(shouldShowCalmTour(true)).toBe(false);
  });

  it('never shows for any existing save, even without nd.tour.done', () => {
    window.localStorage.setItem('neonDodge.save', JSON.stringify({ best: 10 }));
    expect(isCalmTourDone()).toBe(false);
    expect(shouldShowCalmTour(true)).toBe(false);
    expect(window.localStorage.getItem(CALM_TOUR_KEY)).toBeNull();
  });

  it('does not crash when storage throws', () => {
    const blocked = {
      getItem() {
        throw new Error('blocked');
      },
      setItem() {
        throw new Error('blocked');
      },
    };
    expect(isCalmTourDone(blocked)).toBe(false);
    expect(markCalmTourDone(blocked)).toBe(false);
    expect(shouldShowCalmTour(false, blocked)).toBe(true);
  });

  it('has the exact four cards in order in English', () => {
    expect(CALM_TOUR_CARDS.map((c) => c.id)).toEqual(['move', 'dodge', 'pause', 'calm']);
    for (let i = 0; i < 4; i++) {
      const copy = calmTourCardCopy(i, 'en');
      expect([copy.title, copy.body]).toEqual(EN_CARDS[i]);
    }
    expect(calmTourButtonCopy('en')).toEqual({ next: 'Next', skip: 'Skip' });
  });

  it('has the exact four cards in order in Chinese', () => {
    for (let i = 0; i < 4; i++) {
      const copy = calmTourCardCopy(i, 'zh');
      expect([copy.title, copy.body]).toEqual(ZH_CARDS[i]);
    }
    expect(calmTourButtonCopy('zh')).toEqual({ next: '下一步', skip: '跳过' });
    expect(t('tour.skip', 'en')).toBe('Skip');
    expect(t('tour.next', 'zh')).toBe('下一步');
  });

  it('keeps save version 3, DEV tools and Calm Play fields', () => {
    expect(SAVE_VERSION).toBe(3);
    expect(defaultSave().v).toBe(3);
    expect(defaultSave().calmPlay).toBe(false);
    expect(DEV_TOOLS_ENABLED).toBe(true);
  });
});

describe('first-run calm tour UI', () => {
  it('starts on card 1 with Skip, then advances in order without timers', () => {
    const onFinish = vi.fn();
    const ui = makeUI(onFinish);
    ui.open();
    expect(ui.isOpen).toBe(true);
    expect(el('calm-tour').hidden).toBe(false);
    expect(el('calm-tour-title').textContent).toBe('Move');
    expect(el('calm-tour-text').textContent).toBe('Hold left or right to move.');
    expect(el('btn-calm-tour-skip').textContent).toBe('Skip');
    expect(el('btn-calm-tour-skip').hidden).toBe(false);
    expect(el('btn-calm-tour-next').textContent).toBe('Next');
    expect(el('calm-tour-card').dataset.step).toBe('1');

    el('btn-calm-tour-next').click();
    expect(el('calm-tour-title').textContent).toBe('Dodge');
    expect(el('calm-tour-text').textContent).toBe('Stay clear of the glow blocks.');
    expect(el('btn-calm-tour-skip').hidden).toBe(true);
    expect(onFinish).not.toHaveBeenCalled();

    el('btn-calm-tour-next').click();
    expect(el('calm-tour-title').textContent).toBe('Pause');
    expect(el('calm-tour-text').textContent).toBe('Tap pause to stop the run at any time.');
    expect(el('btn-calm-tour-skip').hidden).toBe(true);

    el('btn-calm-tour-next').click();
    expect(el('calm-tour-title').textContent).toBe('Calm Play');
    expect(el('calm-tour-text').textContent).toBe('Turn on Calm Play in Settings for still, quiet play.');
    expect(el('btn-calm-tour-skip').hidden).toBe(true);
    expect(onFinish).not.toHaveBeenCalled();

    el('btn-calm-tour-next').click();
    expect(ui.isOpen).toBe(false);
    expect(el('calm-tour').hidden).toBe(true);
    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(onFinish).toHaveBeenCalledWith('complete');
    expect(window.localStorage.getItem(CALM_TOUR_KEY)).toBeNull();
  });

  it('lets Skip finish on card 1 only', () => {
    const onFinish = vi.fn();
    const ui = makeUI(onFinish);
    ui.open();
    el('btn-calm-tour-next').click();
    expect(el('btn-calm-tour-skip').hidden).toBe(true);
    el('btn-calm-tour-skip').click();
    expect(onFinish).not.toHaveBeenCalled();
    expect(ui.isOpen).toBe(true);

    ui.destroy();
    active = makeUI(onFinish);
    active.open();
    el('btn-calm-tour-skip').click();
    expect(active.isOpen).toBe(false);
    expect(el('calm-tour').hidden).toBe(true);
    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(onFinish).toHaveBeenCalledWith('skip');
    // The Game controller writes nd.tour.done on finish; the static UI writes nothing else.
    expect(Object.keys(window.localStorage)).toEqual([]);
  });

  it('renders Chinese copy and updates an open card on language change', () => {
    const ui = makeUI();
    setLang('zh');
    ui.open();
    expect(el('calm-tour-title').textContent).toBe('移动');
    expect(el('calm-tour-text').textContent).toBe('按住左或右移动。');
    expect(el('btn-calm-tour-next').textContent).toBe('下一步');
    expect(el('btn-calm-tour-skip').textContent).toBe('跳过');

    el('btn-calm-tour-next').click();
    el('btn-calm-tour-next').click();
    expect(el('calm-tour-title').textContent).toBe('暂停');
    expect(el('calm-tour-text').textContent).toBe('点暂停可随时停止本局。');

    setLang('en');
    expect(el('calm-tour-title').textContent).toBe('Pause');
    expect(el('calm-tour-text').textContent).toBe('Tap pause to stop the run at any time.');
    expect(el('btn-calm-tour-next').textContent).toBe('Next');
  });
});

describe('first-run calm tour layout and static contract', () => {
  const css = readFileSync(path.join(ROOT, 'src/calmTour.css'), 'utf8');
  const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const uiSrc = readFileSync(path.join(ROOT, 'src/ui/calmTour.ts'), 'utf8');
  const stateSrc = readFileSync(path.join(ROOT, 'src/game/calmTour.ts'), 'utf8');

  function rule(selector: string): string {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = css.match(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`));
    return match ? match[1] : '';
  }

  it('uses a full-screen fixed static scrim and a 311 px / 720 px card', () => {
    const scrim = rule('.calm-tour');
    expect(scrim).toContain('position: fixed');
    expect(scrim).toContain('inset: 0');
    expect(scrim).toContain('background: rgba');
    const card = rule('.calm-tour__card');
    expect(card).toContain('width: 311px');
    expect(card).toContain('min(720px');
    expect(card).toContain('min-height: 320px');
    expect(card).toContain('max-height: calc(100dvh - 32px)');
    expect(card).toContain('display: flex');
    expect(card).toContain('flex-direction: column');
    expect(card).toContain('overflow: hidden');
  });

  it('sets 24 px title, 16 px body, scrollable body, 48 px buttons and corners', () => {
    const title = rule('.calm-tour__title');
    expect(title).toContain('font-size: 24px');
    expect(title).toContain('font-size: 1.5rem');
    const text = rule('.calm-tour__text');
    expect(text).toContain('font-size: 16px');
    expect(text).toContain('font-size: 1rem');
    const body = rule('.calm-tour__body');
    expect(body).toContain('overflow-y: auto');
    expect(body).toContain('min-height: 0');
    const skip = rule('.calm-tour__skip');
    expect(skip).toContain('position: absolute');
    expect(skip).toContain('top: 16px');
    expect(skip).toContain('right: 16px');
    expect(skip).toContain('width: 48px');
    expect(skip).toContain('height: 48px');
    const next = rule('.calm-tour__next');
    expect(next).toContain('min-width: 48px');
    expect(next).toContain('min-height: 48px');
    expect(next).toContain('height: 48px');
    const actions = rule('.calm-tour__actions');
    expect(actions).toContain('justify-content: flex-end');
  });

  it('has no motion, timers or Reduce Motion branch', () => {
    expect(css).not.toMatch(/@keyframes|animation-name|animation-duration|transition-property|transition-duration/);
    expect(css).not.toContain('prefers-reduced-motion');
    expect(uiSrc).not.toMatch(/setTimeout|setInterval|requestAnimationFrame|Date\.now|performance\.now/);
    expect(stateSrc).not.toMatch(/setTimeout|setInterval|requestAnimationFrame/);
    expect(html).toContain('id="calm-tour"');
    expect(html).toContain('id="calm-tour-card"');
    expect(html).toContain('id="calm-tour-title"');
    expect(html).toContain('id="calm-tour-body"');
    expect(html).toContain('id="btn-calm-tour-skip"');
    expect(html).toContain('id="btn-calm-tour-next"');
    expect(readFileSync(path.join(ROOT, 'src/main.ts'), 'utf8')).toContain("import './calmTour.css';");
  });
});
