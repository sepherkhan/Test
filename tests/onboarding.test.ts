import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_NAME,
  DEFAULT_NAME_ZH,
  FIRST_RUN_KEYS,
  HOME_READY_MS,
  RUN_END_TAP_GUARD_MS,
  SPLASH_FADE_MS,
  SPLASH_FILL,
  SPLASH_WORDMARK_COLOR,
  SPLASH_WORDMARK_SIZE,
  TUTORIAL_BEATS,
  TUTORIAL_PANEL,
  controlLine,
  defaultName,
  initFirstRunKeys,
  isTutorialDone,
  markTutorialDone,
  readTutorialBeat,
  saveTutorialBeat,
  setLang,
  tutorialLine,
} from '../src/game/firstRun';
import { shouldShowOnboarding } from '../src/game/onboarding';
import { defaultSave, SaveStore } from '../src/game/save';
import { OnboardingUI } from '../src/ui/onboarding';
import { STORAGE_KEYS } from '../src/game/config';
import { normalizeUsername, usernameError } from '../src/game/leaderboard';
import { STRINGS, t } from '../src/game/strings';

const MARKUP = `
<section id="onboarding" aria-label="How to play" data-phase="closed" hidden>
  <div id="onboarding-tutorial" hidden>
    <div id="onboarding-panel"><span id="onboarding-glyph"></span><p id="onboarding-line"></p></div>
  </div>
  <button id="btn-onboarding-skip" type="button">Skip</button>
</section>`;

let active: OnboardingUI | null = null;

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.lang = 'en';
  document.body.innerHTML = MARKUP;
});

afterEach(() => {
  active?.destroy();
  active = null;
  document.body.innerHTML = '';
});

function el<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

describe('first-run state and strings', () => {
  it('uses the exact nd.* keys and defaults from the brief', () => {
    expect(FIRST_RUN_KEYS).toEqual({
      name: 'nd.name',
      seenIntro: 'nd.seenIntro',
      tutDone: 'nd.tutDone',
      tutBeat: 'nd.tutBeat',
      controlMode: 'nd.controlMode',
      lang: 'nd.lang',
    });
    expect(DEFAULT_NAME).toBe('Player');
    expect(DEFAULT_NAME_ZH).toBe('玩家');
    expect(defaultName('en')).toBe('Player');
    expect(defaultName('zh')).toBe('玩家');
    expect(SPLASH_FILL.toLowerCase()).toBe('#0b0a1f');
    expect(SPLASH_WORDMARK_COLOR.toLowerCase()).toBe('#35f2ff');
    expect(SPLASH_WORDMARK_SIZE).toBe(34);
    expect(SPLASH_FADE_MS).toBe(120);
    expect(HOME_READY_MS).toBe(400);
    expect(RUN_END_TAP_GUARD_MS).toBe(300);
    expect(TUTORIAL_PANEL).toMatchObject({
      width: 311,
      fill: '#171233',
      fillAlpha: 0.8,
      radius: 16,
      textColor: '#F4F1FF',
      fontSize: 18,
      bottomGap: 40,
      glyphSize: 28,
      glyphColor: '#35F2FF',
      skipHit: 44,
    });
  });

  it('has every first-run string in English and Chinese', () => {
    const expected = {
      'home.play': ['Play', '开始'],
      'first.name.default': ['Player', '玩家'],
      'name.public': [
        'Your name and score show on the public leaderboard.',
        '昵称和分数会显示在公开排行榜上。',
      ],
      'tut.skip': ['Skip', '跳过'],
      'tut.turn': ['Drag on the field to move.', '在场上拖动来移动。'],
      'tut.slow': ['Hold the field to slow.', '在场上按住来减速。'],
      'tut.dodge': ['Dodge the hazards.', '躲开障碍。'],
      'ctrl.line.touch': ['Drag on the field to move, or use the pads on the left and right.', '在场上拖动来移动，或使用左右两侧的按键。'],
      'ctrl.line.keys': ['Arrow keys to steer. Hold Down to slow.', '方向键转向，按住下键减速。'],
      'first.clear.tag': ['First clear', '首次通关'],
      'first.clear.next': ['Next level', '下一关'],
    } as const;
    for (const [key, [en, zh]] of Object.entries(expected)) {
      expect(STRINGS.en[key]).toBe(en);
      expect(STRINGS.zh[key]).toBe(zh);
      expect(t(key, 'en')).toBe(en);
      expect(t(key, 'zh')).toBe(zh);
    }
    expect(TUTORIAL_BEATS.map((b) => b.id)).toEqual(['turn', 'slow', 'dodge']);
    expect(TUTORIAL_BEATS.map((b) => tutorialLine(TUTORIAL_BEATS.indexOf(b), 'en'))).toEqual([
      'Drag on the field to move.',
      'Hold the field to slow.',
      'Dodge the hazards.',
    ]);
    expect(tutorialLine(0, 'zh')).toBe('在场上拖动来移动。');
    expect(tutorialLine(2, 'zh')).toBe('躲开障碍。');
    expect(controlLine('touch', 'en')).toBe('Drag on the field to move, or use the pads on the left and right.');
    expect(controlLine('keys', 'zh')).toBe('方向键转向，按住下键减速。');
  });

  it('treats the default name as valid for the board and saves it to nd.name', () => {
    expect(normalizeUsername('Player')).toBe('Player');
    expect(normalizeUsername('玩家')).toBe('玩家');
    expect(usernameError('Player')).toBe('');
    expect(usernameError('玩家')).toBe('');
    const fresh = new SaveStore();
    expect(fresh.current.onboarded).toBe(false);
    expect(shouldShowOnboarding(fresh.current)).toBe(true);
    initFirstRunKeys(fresh.current, 'touch', 'Player');
    expect(window.localStorage.getItem('nd.name')).toBe('Player');
    expect(window.localStorage.getItem('nd.tutDone')).toBe('false');
    expect(window.localStorage.getItem('nd.tutBeat')).toBe('0');
    expect(window.localStorage.getItem('nd.controlMode')).toBe('touch');
    expect(window.localStorage.getItem('nd.seenIntro')).toBe('false');
  });

  it('persists tutorial progress and makes old saves skip the tutorial', () => {
    saveTutorialBeat(1);
    expect(readTutorialBeat()).toBe(1);
    expect(window.localStorage.getItem('nd.seenIntro')).toBe('true');
    saveTutorialBeat(99);
    expect(window.localStorage.getItem('nd.tutBeat')).toBe('2');
    markTutorialDone();
    expect(window.localStorage.getItem('nd.tutDone')).toBe('true');
    expect(window.localStorage.getItem('nd.tutBeat')).toBe('0');
    expect(isTutorialDone({ onboarded: false })).toBe(true);

    window.localStorage.clear();
    // An old save (missing onboarded) sanitises to onboarded: true and skips the tutorial.
    const oldSave = { v: 1, best: 4200, sparks: 120, owned: ['classic'], controls: 'drag', updatedAt: 10 };
    window.localStorage.setItem(STORAGE_KEYS.save, JSON.stringify(oldSave));
    const migrated = new SaveStore();
    expect(migrated.current.onboarded).toBe(true);
    expect(isTutorialDone(migrated.current)).toBe(true);
    expect(shouldShowOnboarding(migrated.current)).toBe(false);

    // Even an explicit old save with onboarded: true skips a missing nd.tutDone.
    window.localStorage.clear();
    window.localStorage.setItem(
      STORAGE_KEYS.save,
      JSON.stringify({ ...defaultSave(), onboarded: true, onboardedAt: 5 }),
    );
    const returning = new SaveStore();
    expect(isTutorialDone(returning.current)).toBe(true);
    expect(shouldShowOnboarding(returning.current)).toBe(false);
  });

  it('setLang stores nd.lang and updates the document language', () => {
    setLang('zh');
    expect(window.localStorage.getItem('nd.lang')).toBe('zh');
    expect(document.documentElement.lang).toBe('zh-CN');
    expect(t('tut.skip', 'zh')).toBe('跳过');
    setLang('en');
    expect(document.documentElement.lang).toBe('en');
  });
});

describe('first-run tutorial UI', () => {
  it('opens directly at a beat with a calm bottom panel and Skip', () => {
    const calls = { skip: 0 };
    const ui = new OnboardingUI({ onSkip: () => calls.skip++ });
    active = ui;
    expect(ui.currentPhase).toBe('closed');
    expect(el('onboarding').hidden).toBe(true);

    ui.openTutorial(0);
    expect(ui.currentPhase).toBe('tutorial');
    expect(ui.currentBeat).toBe(0);
    expect(el('onboarding').hidden).toBe(false);
    expect(el('onboarding').dataset.phase).toBe('tutorial');
    expect(el('onboarding-line').textContent).toBe('Drag on the field to move.');
    expect(el('btn-onboarding-skip').textContent).toBe('Skip');
    expect(el('btn-onboarding-skip').hidden).toBe(false);
    expect(el('onboarding-glyph').querySelector('svg')).not.toBeNull();

    ui.setBeat(1);
    expect(el('onboarding-line').textContent).toBe('Hold the field to slow.');
    expect(el('onboarding').dataset.beat).toBe('1');
    ui.setBeat(2);
    expect(el('onboarding-line').textContent).toBe('Dodge the hazards.');

    el<HTMLButtonElement>('btn-onboarding-skip').click();
    expect(calls.skip).toBe(1);
    // Extra taps on the Skip while closed do nothing.
    ui.close();
    el<HTMLButtonElement>('btn-onboarding-skip').click();
    expect(calls.skip).toBe(1);
    expect(ui.isOpen).toBe(false);
    expect(el('onboarding').hidden).toBe(true);
  });

  it('updates the panel and Skip label when the language changes', () => {
    const ui = new OnboardingUI({ onSkip: () => undefined });
    active = ui;
    ui.openTutorial(1);
    expect(el('onboarding-line').textContent).toBe('Hold the field to slow.');
    setLang('zh');
    expect(el('onboarding-line').textContent).toBe('在场上按住来减速。');
    expect(el('btn-onboarding-skip').textContent).toBe('跳过');
    ui.setBeat(2);
    expect(el('onboarding-line').textContent).toBe('躲开障碍。');
    setLang('en');
  });
});

describe('first-run markup and CSS', () => {
  const root = path.resolve(process.cwd());
  const html = readFileSync(path.join(root, 'index.html'), 'utf8');
  const css = readFileSync(path.join(root, 'src/style.css'), 'utf8') + '\n' + readFileSync(path.join(root, 'src/firstRun.css'), 'utf8');
  const onboardingCss = readFileSync(path.join(root, 'src/onboarding.css'), 'utf8');

  it('ships splash, Home Play, SPARKS/Daily, language switch and public name lines', () => {
    for (const marker of [
      'id="splash"',
      'NEON DODGE',
      'id="btn-home-play"',
      'id="home-control-line"',
      'id="btn-lang"',
      'id="btn-daily"',
      'SPARKS',
      'id="over-name-public"',
      'id="board-name-public"',
      'id="pause-control-line"',
      'id="clear-first-tag"',
    ]) {
      expect(html).toContain(marker);
    }
    expect(html).toContain('Your name and score show on the public leaderboard.');
    expect(html).not.toContain('btn-onboarding-start');
    expect(html).not.toContain('onboarding__cover');
    expect(html).not.toContain('btn-onboarding-next');
    expect(html).toContain('400');
  });

  it('matches the splash, panel, Skip and reduced-motion numbers', () => {
    expect(css).toMatch(/#splash\s*\{[\s\S]*background:\s*#0b0a1f/i);
    expect(css).toMatch(/\.splash__wordmark\s*\{[\s\S]*font-size:\s*34px/);
    expect(css).toMatch(/\.splash__wordmark\s*\{[\s\S]*color:\s*#35f2ff/i);
    expect(css).toMatch(/animation:\s*first-run-splash-fade\s+120ms/);
    expect(css).toContain('120ms');
    expect(css).toMatch(/\.btn\.home-play\s*\{[\s\S]*min-height:\s*56px/);
    expect(css).toMatch(/\.lang-btn\s*\{/);
    expect(css).toContain('prefers-reduced-motion: reduce');
    expect(css).toContain("[data-reduce-motion='true']");

    expect(onboardingCss).toMatch(/\.onboarding__panel\s*\{[\s\S]*width:\s*311px/);
    expect(onboardingCss).toMatch(/\.onboarding__panel\s*\{[\s\S]*background:\s*rgba\(23,\s*18,\s*51,\s*0\.8\)/);
    expect(onboardingCss).toMatch(/\.onboarding__panel\s*\{[\s\S]*border-radius:\s*16px/);
    expect(onboardingCss).toMatch(/\.onboarding__panel\s*\{[\s\S]*color:\s*#f4f1ff/i);
    expect(onboardingCss).toMatch(/\.onboarding__panel\s*\{[\s\S]*font-size:\s*18px/);
    expect(onboardingCss).toMatch(/\.onboarding__tutorial\s*\{[\s\S]*var\(--safe-bottom\)\s*\+\s*40px\)/);
    expect(onboardingCss).toMatch(/\.onboarding__glyph\s*\{[\s\S]*width:\s*28px/);
    expect(onboardingCss).toMatch(/\.onboarding__glyph\s*\{[\s\S]*color:\s*#35f2ff/i);
    expect(onboardingCss).toMatch(/\.onboarding__skip\s*\{[\s\S]*width:\s*44px/);
    expect(onboardingCss).toMatch(/\.onboarding__skip\s*\{[\s\S]*height:\s*44px/);
    expect(onboardingCss).not.toMatch(/glyph[\s\S]*animation:\s*(pulse|blink|flash)/i);
    expect(onboardingCss).toContain('prefers-reduced-motion: reduce');
    expect(onboardingCss).toContain("[data-reduce-motion='true']");
    expect(css).toMatch(/touch-action:\s*none/);
  });
});
