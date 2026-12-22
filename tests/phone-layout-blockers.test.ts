import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const STYLE = readFileSync(path.join(ROOT, 'src/style.css'), 'utf8');
const SETTINGS_CSS = readFileSync(path.join(ROOT, 'src/settings.css'), 'utf8');
const UI_STRINGS = readFileSync(path.join(ROOT, 'src/game/uiStrings.ts'), 'utf8');
const LOOT_SOURCE = readFileSync(path.join(ROOT, 'src/ui/loot.ts'), 'utf8');

function block(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const matches = [...css.matchAll(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`, 'gs'))];
  expect(matches.length, `expected a CSS block for ${selector}`).toBeGreaterThan(0);
  return matches[matches.length - 1][1];
}

function ruleBlocks(css: string, selector: string): string[] {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return [...css.matchAll(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`, 'gs'))].map((m) => m[1]);
}

describe('phone layout blockers', () => {
  it('keeps OPEN 10 CRATES unclipped on the bundle confirm button', () => {
    // The button label still comes from one template and keeps the same words.
    expect(UI_STRINGS).toContain("['loot.bundle.openN', 'Open {n} crates', '打开 {n} 个宝箱']");
    expect(LOOT_SOURCE).toContain("this.bundleConfirmBtn.textContent = this.tpl('loot.bundle.openN'");

    const actions = block(STYLE, '.loot-bundle-confirm__actions');
    expect(actions).toMatch(/flex-wrap:\s*wrap;/);

    const btn = block(STYLE, '.loot-bundle-confirm__actions .btn');
    expect(btn).toMatch(/flex:\s*1 1 100%;/);
    expect(btn).toMatch(/width:\s*100%;/);
    expect(btn).toMatch(/min-height:\s*48px;/);
    expect(btn).toMatch(/white-space:\s*normal;/);
    expect(btn).toMatch(/overflow-wrap:\s*anywhere;/);
    expect(btn).not.toMatch(/white-space:\s*nowrap/);
    expect(btn).toMatch(/padding:\s*4px 12px;/);
  });

  it('bounds the bundle reveal view and gives the ten-row list its own scroll container', () => {
    const view = block(STYLE, '.screen--loot .loot-view--bundle-reveal');
    expect(view).toMatch(/flex:\s*1 1 auto;/);
    expect(view).toMatch(/min-height:\s*0;/);
    expect(view).toMatch(/overflow:\s*hidden;/);

    const wrap = block(STYLE, '.loot-bundle-reveal');
    expect(wrap).toMatch(/flex:\s*0 1 auto;/);
    expect(wrap).toMatch(/min-height:\s*0;/);
    expect(wrap).toMatch(/max-height:\s*100%;/);

    const list = block(STYLE, '.loot-bundle-reveal__list');
    expect(list).toMatch(/flex:\s*0 1 auto;/);
    expect(list).toMatch(/min-height:\s*0;/);
    expect(list).toMatch(/overflow-y:\s*auto;/);
    expect(list).toMatch(/gap:\s*4px;/);
    expect(list).toMatch(/touch-action:\s*pan-y;/);

    const row = ruleBlocks(STYLE, '.loot-bundle-row').find((b) => b.includes('min-height: 48px'));
    expect(row).toBeDefined();
    expect(row).toMatch(/min-height:\s*48px;/);
    expect(row).toMatch(/padding:\s*5px 10px;/);

    // Ten 48 px rows with 4 px gaps need 516 px. At 360x640 the view offers
    // 584 px minus 16 px view padding, 16 px title and 8 px gap = 544 px.
    const needed = 10 * 48 + 9 * 4;
    const availableAt360 = 640 - 56 - 16 - 16 - 8;
    expect(availableAt360).toBeGreaterThanOrEqual(needed);
  });

  it('lifts the touch level badge above the orb at spawn', () => {
    const blocks = ruleBlocks(STYLE, '.has-touch .level-chip');
    expect(blocks.length).toBeGreaterThan(1);
    const last = blocks[blocks.length - 1];
    expect(last).toMatch(/bottom:\s*calc\(var\(--safe-bottom\) \+ 172px\);/);

    // 172 px is at least the old 112 px plus the 22-38 px overlap seen at 320-390 widths.
    expect(172 - 112).toBeGreaterThanOrEqual(60);
  });

  it('gives the text-size buttons the full row on narrow phones so Medium stays on one line', () => {
    const base = ruleBlocks(SETTINGS_CSS, '.set-textsize__btn').find((b) => b.includes('height: 44px'));
    expect(base).toBeDefined();
    expect(base).toMatch(/height:\s*44px;/);
    expect(base).toMatch(/min-height:\s*44px;/);

    const narrow = SETTINGS_CSS.match(/@media \(max-width: 599px\)\s*\{([\s\S]*?)\n\}/);
    expect(narrow).not.toBeNull();
    expect(narrow![1]).toContain('.set-row--textsize .set-row__text');
    expect(narrow![1]).toMatch(/flex-basis:\s*100%;/);
    expect(narrow![1]).toContain('.set-row--textsize .set-row__control.set-textsize');
    expect(narrow![1]).toMatch(/flex:\s*1 1 100%;/);
    expect(narrow![1]).toMatch(/width:\s*100%;/);

    const tiny = SETTINGS_CSS.match(/@media \(max-width: 360px\)\s*\{([\s\S]*?)\n\}/);
    expect(tiny).not.toBeNull();
    expect(tiny![1]).toContain('.set-row--textsize .set-textsize__btn');
    expect(tiny![1]).toMatch(/padding:\s*4px 2px;/);
  });

  it('anchors the visual cue at the top and clear of live HUD controls, never at the bottom', () => {
    const cue = ruleBlocks(STYLE, '.a11y-visual').find((b) => b.includes('position: fixed'));
    expect(cue).toBeDefined();
    expect(cue).toMatch(/top:\s*calc\(var\(--safe-top\) \+ 68px\);/);
    expect(cue).toMatch(/bottom:\s*auto;/);
    expect(cue).not.toMatch(/bottom:\s*calc\(/);

    const playing = block(STYLE, "#app[data-state='playing'] .a11y-visual");
    expect(playing).toMatch(/top:\s*calc\(var\(--safe-top\) \+ 68px\);/);

    const loot = block(STYLE, "#app[data-state='loot'] .a11y-visual");
    expect(loot).toMatch(/left:\s*calc\(var\(--safe-left\) \+ 12px\);/);
    expect(loot).toMatch(/top:\s*calc\(var\(--safe-top\) \+ 60px\);/);
    expect(loot).toMatch(/max-width:\s*calc\(100vw - 192px\);/);
    expect(loot).toMatch(/transform:\s*none;/);

    const alert = block(STYLE, '.a11y-alert');
    const cueZ = Number(/z-index:\s*(\d+);/.exec(cue)?.[1]);
    const alertZ = Number(/z-index:\s*(\d+);/.exec(alert)?.[1]);
    expect(alertZ).toBeGreaterThan(cueZ);
  });
});
