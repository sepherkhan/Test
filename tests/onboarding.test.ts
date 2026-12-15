import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  ONBOARDING_BEATS,
  ONBOARDING_COPY,
  onboardingNextLabel,
  shouldShowOnboarding,
} from '../src/game/onboarding';
import { defaultSave, SaveStore, sameSave, sanitizeSave } from '../src/game/save';
import { OnboardingUI } from '../src/ui/onboarding';
import { STORAGE_KEYS } from '../src/game/config';
import { applyCheatCode } from '../src/cheats';

const MARKUP = `
<section id="onboarding" aria-label="Welcome to Neon Dodge" data-phase="closed" hidden>
  <button id="btn-onboarding-start" type="button"></button>
  <div id="onboarding-tutorial" hidden>
    <span id="onboarding-step">1 / 3</span>
    <div id="onboarding-dots" aria-hidden="true"><i></i><i></i><i></i></div>
    <p id="onboarding-line"></p>
    <button id="btn-onboarding-next" type="button">NEXT</button>
  </div>
  <button id="btn-onboarding-skip" type="button">SKIP</button>
</section>`;

let active: OnboardingUI | null = null;

beforeEach(() => {
  window.localStorage.clear();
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

/** Mimic the Game glue: cover -> level 1 tutorial -> complete/skip saves the flag. */
function boot(save: SaveStore) {
  const calls = { start: 0, complete: 0, skip: 0 };
  const ui = new OnboardingUI({
    onStart: () => {
      calls.start++;
      ui.openTutorial(0);
    },
    onComplete: () => {
      calls.complete++;
      save.setOnboarded();
      ui.close();
    },
    onSkip: () => {
      calls.skip++;
      save.setOnboarded();
      ui.close();
    },
  });
  active = ui;
  if (shouldShowOnboarding(save.current)) ui.openCover();
  return { ui, calls };
}

function click(id: string): void {
  el<HTMLButtonElement>(id).click();
}

describe('first-run onboarding', () => {
  it('shows the whole-screen tap-to-start cover and picks drag controls on a fresh save', () => {
    const save = new SaveStore();
    expect(save.current.onboarded).toBe(false);
    expect(save.current.controls).toBe('drag');
    expect(defaultSave().controls).toBe('drag');
    expect(shouldShowOnboarding(save.current)).toBe(true);

    const { ui } = boot(save);
    expect(ui.currentPhase).toBe('cover');
    const root = el('onboarding');
    const cover = el('btn-onboarding-start');
    expect(root.hidden).toBe(false);
    expect(root.dataset.phase).toBe('cover');
    expect(cover.hidden).toBe(false);
    expect(el('onboarding-tutorial').hidden).toBe(true);
    expect(cover.textContent).toContain(ONBOARDING_COPY.title);
    expect(cover.textContent).toContain('TAP TO START');
    expect(cover.textContent).toContain('Learn to play in 10 seconds.');
    expect(el('btn-onboarding-skip').hidden).toBe(false);
  });

  it('shows three calm beats in level 1 context and saves completion on PLAY', () => {
    const save = new SaveStore();
    const { ui, calls } = boot(save);
    click('btn-onboarding-start');
    expect(calls.start).toBe(1);
    expect(ui.currentPhase).toBe('tutorial');
    expect(ui.currentBeat).toBe(0);
    expect(el('onboarding-step').textContent).toBe('1 / 3');
    expect(el('onboarding-line').textContent).toMatch(/thumb/i);
    expect(el('onboarding-line').textContent).toMatch(/left or right/i);
    expect(el('btn-onboarding-next').textContent).toBe('NEXT');

    click('btn-onboarding-next');
    expect(ui.currentBeat).toBe(1);
    expect(el('onboarding-step').textContent).toBe('2 / 3');
    expect(el('onboarding-line').textContent).toMatch(/red blocks/i);
    expect(el('onboarding-line').textContent).toMatch(/gap/i);
    expect(el('btn-onboarding-next').textContent).toBe('NEXT');

    click('btn-onboarding-next');
    expect(ui.currentBeat).toBe(2);
    expect(el('onboarding-step').textContent).toBe('3 / 3');
    expect(el('onboarding-line').textContent).toMatch(/glowing pickups/i);
    expect(el('onboarding-line').textContent).toMatch(/gold stars/i);
    expect(el('btn-onboarding-next').textContent).toBe('PLAY');
    expect(calls.complete).toBe(0);

    click('btn-onboarding-next');
    expect(calls.complete).toBe(1);
    expect(ui.isOpen).toBe(false);
    expect(el('onboarding').hidden).toBe(true);

    // Completion is saved in the main save and its backup.
    expect(save.current.onboarded).toBe(true);
    expect(save.current.onboardedAt).toBeGreaterThan(0);
    const raw = JSON.parse(window.localStorage.getItem(STORAGE_KEYS.save) as string);
    expect(raw.onboarded).toBe(true);
    expect(raw.onboardedAt).toBe(save.current.onboardedAt);
    const reloaded = new SaveStore();
    expect(reloaded.current.onboarded).toBe(true);
    expect(shouldShowOnboarding(reloaded.current)).toBe(false);
  });

  it('a single SKIP tap skips all remaining beats and saves completion', () => {
    const save = new SaveStore();
    const { ui, calls } = boot(save);
    click('btn-onboarding-start');
    click('btn-onboarding-next');
    expect(ui.currentBeat).toBe(1);
    click('btn-onboarding-skip');
    expect(calls.skip).toBe(1);
    expect(calls.complete).toBe(0);
    expect(ui.isOpen).toBe(false);
    expect(el('onboarding').hidden).toBe(true);
    expect(save.current.onboarded).toBe(true);
    expect(new SaveStore().current.onboarded).toBe(true);
  });

  it('SKIP on the cover skips the whole tutorial too', () => {
    const save = new SaveStore();
    const { ui, calls } = boot(save);
    click('btn-onboarding-skip');
    expect(calls.skip).toBe(1);
    expect(calls.start).toBe(0);
    expect(ui.isOpen).toBe(false);
    expect(save.current.onboarded).toBe(true);
  });

  it('a returning player does not see the onboarding', () => {
    const completed = new SaveStore();
    completed.setOnboarded();

    // Reload after completion: no cover.
    const reloaded = new SaveStore();
    expect(shouldShowOnboarding(reloaded.current)).toBe(false);
    const { ui } = boot(reloaded);
    expect(ui.isOpen).toBe(false);
    expect(el('onboarding').hidden).toBe(true);

    // An older save with no onboarded field is also a returning player.
    const oldSave = {
      v: 1,
      best: 4200,
      sparks: 120,
      owned: ['classic'],
      skin: 'classic',
      theme: 'midnight',
      sound: true,
      controls: 'drag',
      updatedAt: 10,
    };
    window.localStorage.clear();
    window.localStorage.setItem(STORAGE_KEYS.save, JSON.stringify(oldSave));
    const migrated = new SaveStore();
    expect(migrated.current.onboarded).toBe(true);
    expect(shouldShowOnboarding(migrated.current)).toBe(false);
    expect(sanitizeSave(oldSave).onboarded).toBe(true);
    document.body.innerHTML = MARKUP;
    const oldBoot = boot(migrated);
    expect(oldBoot.ui.isOpen).toBe(false);
  });

  it('a fresh save after clearing storage shows the onboarding again', () => {
    const first = new SaveStore();
    first.setOnboarded();
    expect(shouldShowOnboarding(new SaveStore().current)).toBe(false);

    window.localStorage.clear();
    const fresh = new SaveStore();
    expect(fresh.current.onboarded).toBe(false);
    expect(fresh.current.onboardedAt).toBe(0);
    expect(shouldShowOnboarding(fresh.current)).toBe(true);

    document.body.innerHTML = MARKUP;
    const { ui } = boot(fresh);
    expect(ui.currentPhase).toBe('cover');
    expect(el('onboarding').hidden).toBe(false);
  });

  it('DEV RESETPROGRESS and resetProgress do not re-trigger onboarding', () => {
    const save = new SaveStore();
    save.setOnboarded();
    expect(applyCheatCode('RESETPROGRESS').ok).toBe(true);

    const afterReset = new SaveStore().current;
    expect(afterReset.best).toBe(0);
    expect(afterReset.onboarded).toBe(true);
    expect(shouldShowOnboarding(afterReset)).toBe(false);
    const raw = JSON.parse(window.localStorage.getItem(STORAGE_KEYS.save) as string);
    expect(raw.onboarded).toBe(true);

    // Even a full reset (or reset from an unseen flag) leaves a returning player past onboarding.
    const full = save.resetProgress(true);
    expect(full.onboarded).toBe(true);
    expect(shouldShowOnboarding(full)).toBe(false);

    window.localStorage.clear();
    const unseen = new SaveStore();
    expect(unseen.current.onboarded).toBe(false);
    expect(unseen.resetProgress(false).onboarded).toBe(true);
    expect(shouldShowOnboarding(new SaveStore().current)).toBe(false);
  });

  it('merges onboarding one-way so a stale tab cannot bring the tutorial back', () => {
    const first = new SaveStore();
    const stale = new SaveStore();
    first.setOnboarded();
    const completedAt = first.current.onboardedAt;
    expect(completedAt).toBeGreaterThan(0);

    // Stale tab writes an unrelated setting after completion.
    stale.setSound(false);
    const raw = JSON.parse(window.localStorage.getItem(STORAGE_KEYS.save) as string);
    expect(raw.onboarded).toBe(true);
    expect(raw.onboardedAt).toBeGreaterThanOrEqual(completedAt);
    expect(raw.sound).toBe(false);

    // A merge with an explicit false cannot undo completion.
    const merged = first.mergeWrite({ onboarded: false, onboardedAt: 0 });
    expect(merged.onboarded).toBe(true);
    expect(sameSave(merged, new SaveStore().current)).toBe(true);
  });

  it('keeps the copy short, calm and bilingual-ready', () => {
    expect(ONBOARDING_BEATS.map((b) => b.id)).toEqual(['move', 'dodge', 'collect']);
    expect(ONBOARDING_BEATS).toHaveLength(3);
    for (const beat of ONBOARDING_BEATS) {
      expect(beat.line.length).toBeLessThanOrEqual(80);
      expect(beat.line.includes('!')).toBe(false);
      expect(beat.line.endsWith('.')).toBe(true);
    }
    expect(onboardingNextLabel(0)).toBe('NEXT');
    expect(onboardingNextLabel(1)).toBe('NEXT');
    expect(onboardingNextLabel(2)).toBe('PLAY');
    expect(ONBOARDING_COPY.start).toBe('TAP TO START');
  });

  it('ships accessible markup and large, phone-friendly CSS', () => {
    const root = path.resolve(process.cwd());
    const html = readFileSync(path.join(root, 'index.html'), 'utf8');
    for (const id of [
      'id="onboarding"',
      'id="btn-onboarding-start"',
      'id="onboarding-tutorial"',
      'id="onboarding-line"',
      'id="onboarding-dots"',
      'id="btn-onboarding-next"',
      'id="btn-onboarding-skip"',
    ]) {
      expect(html).toContain(id);
    }
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('>SKIP<');
    const css = readFileSync(path.join(root, 'src/onboarding.css'), 'utf8');
    expect(css).toMatch(/\.onboarding__line[\s\S]*font-size:\s*clamp\(19px/);
    expect(css).toMatch(/\.onboarding__next[\s\S]*min-height:\s*56px/);
    expect(css).toContain('prefers-reduced-motion: reduce');
    expect(css).toContain("[data-reduce-motion='true']");
    const main = readFileSync(path.join(root, 'src/main.ts'), 'utf8');
    expect(main).toContain("import './onboarding.css';");
  });
});
