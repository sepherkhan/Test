import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync('src/style.css', 'utf8');
const pwaCss = readFileSync('src/pwa.css', 'utf8');
const indexHtml = readFileSync('index.html', 'utf8');

function rule(selector) {
  const start = css.indexOf(`\n${selector} {`);
  assert.notEqual(start, -1, `${selector} exists`);
  const end = css.indexOf('\n}', start);
  return css.slice(start, end);
}

test('duel and quick-match HUD and action bars add the safe-area inset to their height', () => {
  const duelHud = rule('.duel-hud');
  assert.match(duelHud, /height: calc\(var\(--duel-hud-h\) \+ env\(safe-area-inset-top, 0px\)\)/);
  assert.match(duelHud, /padding-top: env\(safe-area-inset-top, 0px\)/);

  const duelBar = rule('.duel-actionbar');
  assert.match(duelBar, /height: calc\(var\(--duel-action-h\) \+ env\(safe-area-inset-bottom, 0px\)\)/);
  assert.match(duelBar, /padding-bottom: env\(safe-area-inset-bottom, 0px\)/);

  const duelField = rule('.duel-playfield');
  assert.match(duelField, /top: calc\(var\(--duel-hud-h\) \+ env\(safe-area-inset-top, 0px\)\)/);
  assert.match(duelField, /bottom: calc\(var\(--duel-action-h\) \+ env\(safe-area-inset-bottom, 0px\)\)/);

  const quickHud = rule('.quick-hud');
  assert.match(quickHud, /height: calc\(var\(--quick-hud-h\) \+ env\(safe-area-inset-top, 0px\)\)/);
  assert.match(quickHud, /padding-top: env\(safe-area-inset-top, 0px\)/);

  const quickBar = rule('.quick-actionbar');
  assert.match(quickBar, /height: calc\(var\(--quick-action-h\) \+ env\(safe-area-inset-bottom, 0px\)\)/);
  assert.match(quickBar, /padding-bottom: env\(safe-area-inset-bottom, 0px\)/);

  const quickField = rule('.quick-playfield');
  assert.match(quickField, /top: calc\(var\(--quick-hud-h\) \+ env\(safe-area-inset-top, 0px\)\)/);
  assert.match(quickField, /bottom: calc\(var\(--quick-action-h\) \+ env\(safe-area-inset-bottom, 0px\)\)/);
});

test('standalone home-screen mode fills the screen and respects safe areas', () => {
  assert.match(indexHtml, /viewport-fit=cover/);
  assert.match(pwaCss, /@media \(display-mode: standalone\), \(display-mode: fullscreen\)/);
  assert.match(pwaCss, /height: 100dvh/);
  assert.match(pwaCss, /min-height: 100dvh/);
  assert.match(pwaCss, /env\(safe-area-inset-bottom, 0px\)/);
  assert.match(pwaCss, /env\(safe-area-inset-left, 0px\)/);
  assert.match(pwaCss, /env\(safe-area-inset-right, 0px\)/);
  assert.match(pwaCss, /prefers-reduced-motion: reduce/);
  // Screens already pad by safe-area insets and the playfield reads the safe probe.
  assert.match(css, /padding-top: calc\(env\(safe-area-inset-top, 0\) \+ var\(--s4\)\)/);
  const game = readFileSync('src/game/game.ts', 'utf8');
  assert.match(game, /this\.app\.clientWidth/);
  assert.match(game, /this\.app\.clientHeight/);
  assert.match(game, /this\.readInsets\(\)/);
});
