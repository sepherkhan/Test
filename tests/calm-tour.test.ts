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
  calmTourProgress,
  calmTourVisualWord,
  isCalmTourDone,
  markCalmTourDone,
  shouldShowCalmTour,
  type CalmTourFinishReason,
} from '../src/game/calmTour';
import { CalmTourUI } from '../src/ui/calmTour';
import { setLang } from '../src/i18n';
import { STRINGS, t } from '../src/game/strings';
import { SAVE_VERSION, defaultSave } from '../src/game/save';
import { DEV_TOOLS_ENABLED } from '../src/config/flags';

const ROOT = path.resolve(__dirname, '..');

const MARKUP = `
<div id="app">
  <section id="calm-tour" class="calm-tour" hidden>
    <div id="calm-tour-card" class="calm-tour__card" role="dialog" aria-modal="true" aria-labelledby="calm-tour-title" aria-describedby="calm-tour-body" data-card="move" data-step="1">
      <h2 id="calm-tour-title" class="calm-tour__title" tabindex="-1">Move</h2>
      <div class="calm-tour__visual" aria-hidden="true">
        <div id="calm-tour-visual-move" class="calm-tour__art">
          <svg viewBox="0 0 260 150" focusable="false" aria-hidden="true"><rect width="260" height="150" fill="#0B0A1F" /></svg>
          <span id="calm-tour-visual-word" class="calm-tour__word">Drag</span>
        </div>
        <div id="calm-tour-visual-calm" class="calm-tour__art" hidden>
          <svg viewBox="0 0 260 150" focusable="false" aria-hidden="true"><rect width="260" height="150" fill="#0B0A1F" /></svg>
        </div>
        <div id="calm-tour-visual-thumb" class="calm-tour__art" hidden>
          <svg viewBox="0 0 260 150" focusable="false" aria-hidden="true"><rect width="260" height="150" fill="#0B0A1F" /></svg>
        </div>
      </div>
      <div id="calm-tour-body" class="calm-tour__body" tabindex="0">
        <p id="calm-tour-text" class="calm-tour__text"></p>
      </div>
      <p id="calm-tour-progress" class="calm-tour__progress">1 of 3</p>
      <div class="calm-tour__actions">
        <button id="btn-calm-tour-next" class="calm-tour__next" type="button">Next</button>
        <button id="btn-calm-tour-skip" class="calm-tour__skip" type="button">Skip</button>
      </div>
    </div>
  </section>
</div>`;

const EN_CARDS = [
  ['Move', 'Drag anywhere to move your ship. Dodge the shapes. Hard parts slow down first, so you can read them.'],
  ['Calm Play', 'Calm Play keeps the screen still. Turn it on any time in Settings. The game never starts by itself.'],
  ['One-thumb', 'All buttons sit near the bottom of the screen. You can play with one thumb.'],
];

const ZH_CARDS = [
  ['移动', '在屏幕上拖动来移动飞船。躲开障碍。难点会先慢下来，让你看清再通过。'],
  ['平静模式', '平静模式让画面保持静止。随时可以在设置中开启。游戏不会自己开始。'],
  ['单手玩', '所有按钮都在屏幕下方。用一只手的大拇指就能玩。'],
];

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const state = { blocked: false, writes: 0 };
  return {
    state,
    data,
    getItem(key: string) {
      if (state.blocked) throw new Error('blocked');
      return data.has(key) ? (data.get(key) as string) : null;
    },
    setItem(key: string, value: string) {
      if (state.blocked) throw new Error('blocked');
      state.writes++;
      data.set(key, String(value));
    },
  };
}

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

function makeUI(handlers: { onStart?: () => void; onSkip?: () => void } = {}): CalmTourUI {
  active = new CalmTourUI({
    onStart: handlers.onStart ?? (() => undefined),
    onSkip: handlers.onSkip ?? (() => undefined),
  });
  return active;
}

function visibleVisuals(): string[] {
  return ['move', 'calm', 'thumb'].filter((id) => !el(`calm-tour-visual-${id}`).hidden);
}

describe('first-run guide state, keys and copy', () => {
  it('uses only nd.tour.done, three cards, and writes true once', () => {
    expect(CALM_TOUR_KEY).toBe('nd.tour.done');
    expect(CALM_TOUR_KEYS).toEqual({ done: 'nd.tour.done' });
    expect(CALM_TOUR_CARD_COUNT).toBe(3);
    expect(CALM_TOUR_CARDS.map((c) => c.id)).toEqual(['move', 'calm', 'thumb']);
    const storage = memoryStorage();
    expect(isCalmTourDone(storage)).toBe(false);
    expect(markCalmTourDone(storage)).toBe(true);
    expect(storage.data.get('nd.tour.done')).toBe('true');
    expect(storage.state.writes).toBe(1);
    expect(isCalmTourDone(storage)).toBe(true);
    // A second mark does not rewrite an already-done flag.
    expect(markCalmTourDone(storage)).toBe(true);
    expect(storage.state.writes).toBe(1);
    expect([...storage.data.keys()]).toEqual(['nd.tour.done']);
  });

  it('accepts old true markers and ignores malformed values or blocked storage', () => {
    for (const raw of ['true', '1', 'yes']) expect(isCalmTourDone(memoryStorage({ 'nd.tour.done': raw }))).toBe(true);
    for (const raw of ['', 'false', '0', 'no', 'later']) {
      expect(isCalmTourDone(memoryStorage({ 'nd.tour.done': raw }))).toBe(false);
    }
    const blocked = memoryStorage();
    blocked.state.blocked = true;
    expect(isCalmTourDone(blocked)).toBe(false);
    expect(markCalmTourDone(blocked)).toBe(false);
    expect(shouldShowCalmTour(true, blocked)).toBe(true);
  });

  it('shows only for a fresh save without the done flag; old saves never see it and keep the flag untouched', () => {
    const fresh = memoryStorage();
    expect(shouldShowCalmTour(true, fresh)).toBe(true);
    expect(isCalmTourDone(fresh)).toBe(false);
    expect(fresh.state.writes).toBe(0);
    expect(shouldShowCalmTour(false, fresh)).toBe(false);
    expect(fresh.state.writes).toBe(0);

    const done = memoryStorage({ 'nd.tour.done': 'true' });
    expect(shouldShowCalmTour(true, done)).toBe(false);
    expect(shouldShowCalmTour(false, done)).toBe(false);
    expect(done.state.writes).toBe(0);
    expect(done.data.get('nd.tour.done')).toBe('true');

    const oldAbsent = memoryStorage({ 'neonDodge.save': '{"v":3}' });
    expect(shouldShowCalmTour(false, oldAbsent)).toBe(false);
    expect(oldAbsent.data.has('nd.tour.done')).toBe(false);
    expect(oldAbsent.state.writes).toBe(0);
  });

  it('has the exact three cards, buttons, progress and Drag word in English', () => {
    for (let i = 0; i < 3; i++) {
      const copy = calmTourCardCopy(i, 'en');
      expect([copy.title, copy.body]).toEqual(EN_CARDS[i]);
      expect(copy.body.length).toBeLessThan(140);
    }
    expect(calmTourButtonCopy('en')).toEqual({ next: 'Next', start: 'Start First Run', skip: 'Skip' });
    expect([0, 1, 2].map((i) => calmTourProgress(i, 'en'))).toEqual(['1 of 3', '2 of 3', '3 of 3']);
    expect(calmTourVisualWord('en')).toBe('Drag');
    expect(t('tour.next', 'en')).toBe('Next');
    expect(t('tour.start', 'en')).toBe('Start First Run');
    expect(t('tour.skip', 'en')).toBe('Skip');
    expect(t('tour.drag', 'en')).toBe('Drag');
  });

  it('has the exact three cards, buttons, progress and Drag word in Chinese', () => {
    for (let i = 0; i < 3; i++) {
      const copy = calmTourCardCopy(i, 'zh');
      expect([copy.title, copy.body]).toEqual(ZH_CARDS[i]);
      expect(copy.body.length).toBeLessThan(140);
    }
    expect(calmTourButtonCopy('zh')).toEqual({ next: '下一步', start: '开始第一局', skip: '跳过' });
    expect([0, 1, 2].map((i) => calmTourProgress(i, 'zh'))).toEqual(['1/3', '2/3', '3/3']);
    expect(calmTourVisualWord('zh')).toBe('拖动');
    expect(t('tour.next', 'zh')).toBe('下一步');
    expect(t('tour.start', 'zh')).toBe('开始第一局');
    expect(t('tour.skip', 'zh')).toBe('跳过');
    expect(t('tour.drag', 'zh')).toBe('拖动');
  });

  it('keeps old string keys present instead of deleting them', () => {
    for (const key of ['tour.move.title', 'tour.move.body', 'tour.dodge.title', 'tour.dodge.body', 'tour.pause.title', 'tour.pause.body', 'tour.calm.title', 'tour.calm.body', 'tour.thumb.title', 'tour.thumb.body', 'tour.next', 'tour.start', 'tour.skip', 'tour.drag']) {
      expect(typeof STRINGS.en[key]).toBe('string');
      expect(typeof STRINGS.zh[key]).toBe('string');
    }
  });

  it('keeps SAVE_VERSION 3, DEV tools and no new save fields', () => {
    expect(SAVE_VERSION).toBe(3);
    expect(defaultSave().v).toBe(3);
    expect(DEV_TOOLS_ENABLED).toBe(true);
  });
});

describe('first-run guide UI', () => {
  it('opens on card 1 with exact copy, one visible visual, title focus, raw focus order and Skip visible', () => {
    const ui = makeUI();
    ui.open();
    expect(ui.isOpen).toBe(true);
    expect(el('calm-tour').hidden).toBe(false);
    expect(el('calm-tour-title').textContent).toBe('Move');
    expect(el('calm-tour-text').textContent).toBe(EN_CARDS[0][1]);
    expect(el('calm-tour-progress').textContent).toBe('1 of 3');
    expect(el('btn-calm-tour-next').textContent).toBe('Next');
    expect(el('btn-calm-tour-skip').textContent).toBe('Skip');
    expect(el('btn-calm-tour-skip').hidden).toBe(false);
    expect(el('calm-tour-visual-word').textContent).toBe('Drag');
    expect(visibleVisuals()).toEqual(['move']);
    expect(el('calm-tour-card').dataset.step).toBe('1');
    expect(el('calm-tour-card').dataset.card).toBe('move');
    expect(document.activeElement).toBe(el('calm-tour-title'));
    expect(el('calm-tour-title').getAttribute('tabindex')).toBe('-1');
    expect(el('calm-tour-body').getAttribute('tabindex')).toBe('0');
    // DOM/focus order: title, body, primary, Skip. Visuals are hidden from tab order.
    const order = Array.from(el('calm-tour-card').querySelectorAll<HTMLElement>('h2, #calm-tour-body, .calm-tour__actions button')).map((n) => n.id);
    expect(order).toEqual(['calm-tour-title', 'calm-tour-body', 'btn-calm-tour-next', 'btn-calm-tour-skip']);
    expect(el('calm-tour-card').querySelector('.calm-tour__visual')?.getAttribute('aria-hidden')).toBe('true');
    expect(el('calm-tour-card').querySelector('.calm-tour__visual')?.querySelectorAll('[tabindex]').length).toBe(0);
    expect(el('calm-tour-card').querySelector('[aria-live]')).toBeNull();
  });

  it('advances in order, moves focus to the title each card, and card 3 primary Starts First Run', () => {
    const onStart = vi.fn();
    const onSkip = vi.fn();
    const ui = makeUI({ onStart, onSkip });
    ui.open();

    el('btn-calm-tour-next').click();
    expect(ui.currentCard).toBe(1);
    expect(el('calm-tour-title').textContent).toBe('Calm Play');
    expect(el('calm-tour-text').textContent).toBe(EN_CARDS[1][1]);
    expect(el('calm-tour-progress').textContent).toBe('2 of 3');
    expect(el('btn-calm-tour-next').textContent).toBe('Next');
    expect(el('btn-calm-tour-skip').hidden).toBe(false);
    expect(visibleVisuals()).toEqual(['calm']);
    expect(el('calm-tour-visual-word').textContent).toBe('Drag');
    expect(document.activeElement).toBe(el('calm-tour-title'));
    expect(onStart).not.toHaveBeenCalled();

    el('btn-calm-tour-next').click();
    expect(ui.currentCard).toBe(2);
    expect(el('calm-tour-title').textContent).toBe('One-thumb');
    expect(el('calm-tour-text').textContent).toBe(EN_CARDS[2][1]);
    expect(el('calm-tour-progress').textContent).toBe('3 of 3');
    expect(el('btn-calm-tour-next').textContent).toBe('Start First Run');
    expect(el('btn-calm-tour-skip').hidden).toBe(false);
    expect(visibleVisuals()).toEqual(['thumb']);
    expect(document.activeElement).toBe(el('calm-tour-title'));
    expect(onStart).not.toHaveBeenCalled();
    expect(Object.keys(window.localStorage)).toEqual([]);

    el('btn-calm-tour-next').click();
    expect(ui.isOpen).toBe(false);
    expect(el('calm-tour').hidden).toBe(true);
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onSkip).not.toHaveBeenCalled();
    // The static UI writes nothing; the Game controller writes nd.tour.done.
    expect(Object.keys(window.localStorage)).toEqual([]);
  });

  it('Skip works from every card, closes the guide and writes no storage itself', () => {
    for (let step = 0; step < 3; step++) {
      const onStart = vi.fn();
      const onSkip = vi.fn();
      active?.destroy();
      active = new CalmTourUI({ onStart, onSkip });
      active.open();
      for (let i = 0; i < step; i++) el('btn-calm-tour-next').click();
      expect(el('btn-calm-tour-skip').hidden).toBe(false);
      el('btn-calm-tour-skip').click();
      expect(active.isOpen).toBe(false);
      expect(el('calm-tour').hidden).toBe(true);
      expect(onSkip).toHaveBeenCalledTimes(1);
      expect(onStart).not.toHaveBeenCalled();
      expect(Object.keys(window.localStorage)).toEqual([]);
    }
  });

  it('renders Chinese copy, progress, buttons and word, and updates an open card on language change', () => {
    const ui = makeUI();
    setLang('zh');
    ui.open();
    expect(el('calm-tour-title').textContent).toBe('移动');
    expect(el('calm-tour-text').textContent).toBe(ZH_CARDS[0][1]);
    expect(el('calm-tour-progress').textContent).toBe('1/3');
    expect(el('btn-calm-tour-next').textContent).toBe('下一步');
    expect(el('btn-calm-tour-skip').textContent).toBe('跳过');
    expect(el('calm-tour-visual-word').textContent).toBe('拖动');

    el('btn-calm-tour-next').click();
    el('btn-calm-tour-next').click();
    expect(el('calm-tour-title').textContent).toBe('单手玩');
    expect(el('calm-tour-text').textContent).toBe(ZH_CARDS[2][1]);
    expect(el('calm-tour-progress').textContent).toBe('3/3');
    expect(el('btn-calm-tour-next').textContent).toBe('开始第一局');

    setLang('en');
    expect(el('calm-tour-title').textContent).toBe('One-thumb');
    expect(el('calm-tour-text').textContent).toBe(EN_CARDS[2][1]);
    expect(el('calm-tour-progress').textContent).toBe('3 of 3');
    expect(el('btn-calm-tour-next').textContent).toBe('Start First Run');
    expect(el('calm-tour-visual-word').textContent).toBe('Drag');
  });

  it('Escape closes mid-guide without writing a flag or calling Start/Skip', () => {
    const onStart = vi.fn();
    const onSkip = vi.fn();
    const ui = makeUI({ onStart, onSkip });
    ui.open();
    el('btn-calm-tour-next').click();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(ui.isOpen).toBe(false);
    expect(el('calm-tour').hidden).toBe(true);
    expect(onStart).not.toHaveBeenCalled();
    expect(onSkip).not.toHaveBeenCalled();
    expect(Object.keys(window.localStorage)).toEqual([]);
  });
});

describe('first-run guide layout, visuals and static contract', () => {
  const css = readFileSync(path.join(ROOT, 'src/calmTour.css'), 'utf8');
  const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const uiSrc = readFileSync(path.join(ROOT, 'src/ui/calmTour.ts'), 'utf8');
  const stateSrc = readFileSync(path.join(ROOT, 'src/game/calmTour.ts'), 'utf8');
  const section = html.match(/<section id="calm-tour"[\s\S]*?<\/section>/)?.[0] ?? '';

  function rule(selector: string): string {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = css.match(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`));
    return match ? match[1] : '';
  }

  it('uses one full-screen fixed static scrim, 343 px 16 px padding, 1024 max 720 px and scrolling card', () => {
    const scrim = rule('.calm-tour');
    expect(scrim).toContain('position: fixed');
    expect(scrim).toContain('inset: 0');
    expect(scrim).toContain('padding: 16px');
    expect(scrim).toContain('background: rgba');
    const card = rule('.calm-tour__card');
    expect(card).toContain('width: 311px');
    expect(card).toContain('min(720px');
    expect(card).toContain('padding: 16px');
    expect(card).toContain('max-height: calc(100dvh - 32px)');
    expect(card).toContain('display: flex');
    expect(card).toContain('flex-direction: column');
    expect(card).toContain('overflow-y: auto');
  });

  it('stacks primary then Skip below it, 48 px touch targets, title/body focus and 3 px cyan ring', () => {
    const actions = rule('.calm-tour__actions');
    expect(actions).toContain('flex-direction: column');
    const next = rule('.calm-tour__next');
    expect(next).toContain('min-height: 48px');
    expect(next).toContain('background: #35f2ff');
    expect(next).toContain('color: #0b0a1f');
    const skip = rule('.calm-tour__skip');
    expect(skip).toContain('min-height: 48px');
    const ring = css.match(/:focus-visible\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(ring).toContain('outline: 3px solid #35f2ff');
    const title = rule('.calm-tour__title');
    expect(title).toContain('font-size: 24px');
    const text = rule('.calm-tour__text');
    expect(text).toContain('font-size: 16px');
  });

  it('has no motion, timers, sound or storage writes in the guide UI', () => {
    expect(css).not.toMatch(/@keyframes|animation-name|animation-duration|transition-property|transition-duration/);
    expect(css).not.toContain('prefers-reduced-motion');
    expect(uiSrc).not.toMatch(/setTimeout|setInterval|requestAnimationFrame|Date\\.now|performance\\.now/);
    expect(uiSrc).not.toMatch(/localStorage|sessionStorage/);
    expect(uiSrc).not.toMatch(/audio\\.play|AudioEngine/);
    expect(stateSrc).not.toMatch(/setTimeout|setInterval|requestAnimationFrame/);
    expect(stateSrc).not.toMatch(/removeItem/);
  });

  it('draws three static code visuals with exact colors, aria-hidden and no images or red', () => {
    expect(section).toContain('id="calm-tour-title"');
    expect(section).toContain('tabindex="-1"');
    expect(section).toContain('id="calm-tour-visual-move"');
    expect(section).toContain('id="calm-tour-visual-calm"');
    expect(section).toContain('id="calm-tour-visual-thumb"');
    expect(section).toContain('id="calm-tour-progress"');
    expect(section).toContain('id="btn-calm-tour-skip"');
    expect(section).toContain('id="btn-calm-tour-next"');
    expect(section).not.toContain('<img');
    expect(section).not.toMatch(/aria-live/);
    expect(section).not.toMatch(/tabindex="[1-9]/);
    const visualMarkup = section.match(/<div class="calm-tour__visual"[\s\S]*?<div id="calm-tour-body"/)?.[0] ?? '';
    expect(visualMarkup).toContain('aria-hidden="true"');
    expect(visualMarkup).toContain('#0B0A1F');
    expect(visualMarkup).toContain('#1F1A42');
    expect(visualMarkup).toContain('#35F2FF');
    expect(visualMarkup).toContain('#F4F1FF');
    expect(visualMarkup.toLowerCase()).not.toMatch(/#ff[0-9a-f]{4}|#f00|red\b/);
    expect(readFileSync(path.join(ROOT, 'src/main.ts'), 'utf8')).toContain("import './calmTour.css';");
  });

  it('keeps the old keys, SAVE_VERSION 3 and the DEV_TOOLS_ENABLED build switch', () => {
    const saveSrc = readFileSync(path.join(ROOT, 'src/game/save.ts'), 'utf8');
    const flagsSrc = readFileSync(path.join(ROOT, 'src/config/flags.ts'), 'utf8');
    expect(saveSrc).toMatch(/export const SAVE_VERSION = 3;/);
    expect(flagsSrc).toMatch(/export const DEV_TOOLS_ENABLED = devToolsSetting === undefined \|\| devToolsSetting === '1';/);
    expect(stateSrc).toContain("export const CALM_TOUR_KEY = 'nd.tour.done';");
  });
});
