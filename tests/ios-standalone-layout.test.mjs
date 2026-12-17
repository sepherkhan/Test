import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync('src/style.css', 'utf8');
const pwaCss = readFileSync('src/pwa.css', 'utf8');
const onboardingCss = readFileSync('src/onboarding.css', 'utf8');
const shareCss = readFileSync('src/share.css', 'utf8');
const indexHtml = readFileSync('index.html', 'utf8');
const game = readFileSync('src/game/game.ts', 'utf8');

function rule(source, selector) {
  const start = source.indexOf(`\n${selector} {`);
  assert.notEqual(start, -1, `${selector} exists`);
  const end = source.indexOf('\n}', start);
  return source.slice(start, end);
}

function fixedRules(source) {
  const found = [];
  const pattern = /([^{}]+)\{([^{}]*position:\s*fixed;[^{}]*)\}/g;
  let match;
  while ((match = pattern.exec(source))) {
    found.push({ selectors: match[1].trim(), body: match[2] });
  }
  return found;
}

test('installed app uses 100vh while browser tabs keep 100%', () => {
  assert.match(indexHtml, /viewport-fit=cover/);
  assert.match(indexHtml, /apple-mobile-web-app-status-bar-style" content="black-translucent"/);
  assert.match(
    indexHtml,
    /@media \(display-mode: standalone\), \(display-mode: fullscreen\) \{\s*html,\s*body\s*\{\s*height: 100vh;/,
  );
  assert.match(pwaCss, /@media \(display-mode: standalone\), \(display-mode: fullscreen\)/);
  assert.match(pwaCss, /height: 100vh/);
  assert.match(pwaCss, /min-height: 100vh/);
  assert.doesNotMatch(pwaCss, /100dvh/);
  assert.match(css, /html,\s*body\s*\{[\s\S]*?height: 100%;/);
});

test('safe-area variables have zero fallbacks and inset the HUD, screens, crate button and fixed UI', () => {
  for (const side of ['top', 'right', 'bottom', 'left']) {
    assert.match(css, new RegExp(`--safe-${side}: env\\(safe-area-inset-${side}, 0px\\);`));
  }

  const hud = rule(css, '.hud');
  assert.match(hud, /var\(--safe-top\)/);
  assert.match(hud, /var\(--safe-left\)/);
  assert.match(hud, /var\(--safe-right\)/);

  const screen = rule(css, '.screen');
  assert.match(screen, /padding-top: calc\(var\(--safe-top\) \+ var\(--s4\)\)/);
  assert.match(screen, /padding-right: calc\(var\(--safe-right\) \+ var\(--s5\)\)/);
  assert.match(screen, /padding-bottom: calc\(var\(--safe-bottom\) \+ var\(--s4\)\)/);
  assert.match(screen, /padding-left: calc\(var\(--safe-left\) \+ var\(--s5\)\)/);

  assert.match(css, /\.screen--menu\s*\{[^}]*var\(--safe-top\)/);
  assert.match(css, /\.loot-crate-picker\s*\{[^}]*padding-bottom: var\(--safe-bottom\)/);
  assert.doesNotMatch(css, /\.loot-crate-picker\s*\{[^}]*padding: 0;/);

  const sound = rule(css, '.sound-btn');
  assert.match(sound, /var\(--safe-top\)/);
  assert.match(sound, /var\(--safe-right\)/);

  // Badges and Daily Hub headers sit inside .screen, so its safe-area padding insets them.
  assert.match(css, /\.badges-head\s*\{/);
  assert.match(css, /\.daily-head\s*\{/);
});

test('shop grid clears the share row and keeps the top safe area', () => {
  const gridScroll = rule(css, '.shop-grid-scroll');
  assert.match(gridScroll, /top: calc\(152px \+ var\(--safe-top\)\)/);
  assert.match(css, /\.shop-grid-scroll \{ top: calc\(158px \+ var\(--safe-top\)\); \}/);
});

test('every fixed UI element uses the safe-area variables', () => {
  const fixed = [css, pwaCss, onboardingCss, shareCss].flatMap(fixedRules);
  const fullBleedShells = new Set(['body', '#app', '#safe-probe', '#onboarding']);

  for (const { selectors, body } of fixed) {
    const cleaned = selectors.replace(/\/\*[\s\S]*?\*\//g, '').trim();
    for (const selector of cleaned.split(',').map((part) => part.trim())) {
      if (fullBleedShells.has(selector)) continue;
      assert.match(body, /var\(--safe-(top|right|bottom|left)\)/, `${selector} uses a safe-area variable`);
    }
  }

  assert.match(rule(onboardingCss, '.onboarding__tutorial'), /var\(--safe-top\)/);
  assert.match(rule(onboardingCss, '.onboarding__tutorial'), /var\(--safe-bottom\)/);
  assert.match(rule(onboardingCss, '.onboarding__skip'), /var\(--safe-top\)/);
  assert.match(rule(onboardingCss, '.onboarding__skip'), /var\(--safe-right\)/);
  assert.match(rule(shareCss, '#share-card'), /var\(--safe-top\)/);
});

test('the canvas keeps one measured height source and relayouts on rotation', () => {
  assert.match(game, /const cssW = Math\.max\(1, this\.app\.clientWidth\);/);
  assert.match(game, /const cssH = Math\.max\(1, this\.app\.clientHeight\);/);
  assert.doesNotMatch(game, /window\.innerHeight|document\.documentElement\.clientHeight/);
  assert.match(game, /visualViewport\.addEventListener\('resize', relayout/);
  assert.match(game, /orientationchange[\s\S]*?this\.scheduleLayout\(\)/);

  const app = rule(css, '#app');
  assert.match(app, /position: fixed/);
  assert.match(app, /inset: 0/);

  const canvas = rule(css, '#game');
  assert.match(canvas, /width: 100%/);
  assert.match(canvas, /height: 100%/);

  assert.match(indexHtml, /<div id="app"[^>]*>\s*<canvas id="game"/);
});
