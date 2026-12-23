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
  assert.match(duelHud, /height: calc\(var\(--duel-hud-h\) \+ var\(--safe-top\)\)/);
  assert.match(duelHud, /padding-top: var\(--safe-top\)/);

  const duelBar = rule('.duel-actionbar');
  assert.match(duelBar, /height: calc\(var\(--duel-action-h\) \+ var\(--safe-bottom\)\)/);
  assert.match(duelBar, /padding-bottom: var\(--safe-bottom\)/);

  const duelField = rule('.duel-playfield');
  assert.match(duelField, /top: calc\(var\(--duel-hud-h\) \+ var\(--safe-top\)\)/);
  assert.match(duelField, /bottom: calc\(var\(--duel-action-h\) \+ var\(--safe-bottom\)\)/);

  const quickHud = rule('.quick-hud');
  assert.match(quickHud, /height: calc\(var\(--quick-hud-h\) \+ var\(--safe-top\)\)/);
  assert.match(quickHud, /padding-top: var\(--safe-top\)/);

  const quickBar = rule('.quick-actionbar');
  assert.match(quickBar, /height: calc\(var\(--quick-action-h\) \+ var\(--safe-bottom\)\)/);
  assert.match(quickBar, /padding-bottom: var\(--safe-bottom\)/);

  const quickField = rule('.quick-playfield');
  assert.match(quickField, /top: calc\(var\(--quick-hud-h\) \+ var\(--safe-top\)\)/);
  assert.match(quickField, /bottom: calc\(var\(--quick-action-h\) \+ var\(--safe-bottom\)\)/);
});

test('standalone home-screen mode fills the screen and respects safe areas', () => {
  assert.match(indexHtml, /viewport-fit=cover/);
  assert.match(indexHtml, /apple-mobile-web-app-status-bar-style" content="black-translucent"/);
  assert.match(indexHtml, /html,\s*body\s*\{\s*background:\s*#03040e;/);
  assert.match(
    indexHtml,
    /@media \(display-mode: standalone\), \(display-mode: fullscreen\) \{\s*html,\s*body\s*\{\s*height: 100vh;\s*height: 100dvh;/,
  );
  assert.match(pwaCss, /@media \(display-mode: standalone\), \(display-mode: fullscreen\)/);
  assert.match(pwaCss, /height: 100dvh/);
  assert.doesNotMatch(pwaCss, /#app\s*\{[^}]*height:\s*100dvh/);
  assert.match(pwaCss, /var\(--safe-bottom\)/);
  assert.match(pwaCss, /var\(--safe-left\)/);
  assert.match(pwaCss, /var\(--safe-right\)/);
  assert.match(pwaCss, /prefers-reduced-motion: reduce/);
  // Standalone keeps a 62 px top floor; Safari tabs keep the plain env() inset.
  assert.match(
    css,
    /@media \(display-mode: standalone\), \(display-mode: fullscreen\)\s*\{\s*:root\s*\{\s*--safe-top:\s*max\(env\(safe-area-inset-top, 0px\), 62px\);/,
  );
  // Screens pad by the safe-area variables and the playfield reads the safe probe.
  assert.match(css, /padding-top: calc\(var\(--safe-top\) \+ var\(--s4\)\)/);
  const game = readFileSync('src/game/game.ts', 'utf8');
  assert.match(game, /this\.app\.clientWidth/);
  assert.match(game, /this\.app\.clientHeight/);
  assert.match(game, /this\.readInsets\(\)/);
});
