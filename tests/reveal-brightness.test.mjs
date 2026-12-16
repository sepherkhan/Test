import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync('src/style.css', 'utf8');

function blocksFor(fragment) {
  const pattern = new RegExp(`([^{}]*${fragment}[^{}]*)\\{([^{}]*)\\}`, 'g');
  return [...css.matchAll(pattern)].map((match) => ({
    selector: match[1].trim(),
    body: match[2],
  }));
}

test('the reveal card is fully opaque for non-secret and Secret results', () => {
  const cardRules = blocksFor('\\.loot-reveal-card');
  assert.ok(cardRules.length >= 3, 'the reveal card has its base and Secret rules');

  for (const { selector, body } of cardRules) {
    const opacity = body.match(/opacity:\s*([^;]+);/);
    if (opacity) {
      assert.equal(opacity[1].trim(), '1', `${selector} keeps the card at full opacity`);
    }
  }

  assert.match(
    css,
    /#loot-view-reveal \.loot-reveal-card,\s*#loot-view-reveal \.loot-reveal-card\.is-secret\s*\{\s*opacity: 1;/,
    'non-secret and Secret share the same card opacity',
  );
});

test('no reveal stage dims the card, name or tier', () => {
  assert.doesNotMatch(
    css,
    /data-secret-stage='(?:tell|hush|land)'\][^{]*\{[^}]*opacity:\s*0(?:\.\d+)?;/,
    'no staged reveal rule sets opacity below 1',
  );

  for (const { selector, body } of blocksFor('\\.loot-reveal__(?:name|tier)')) {
    const opacity = body.match(/opacity:\s*([^;]+);/);
    if (opacity) {
      assert.equal(opacity[1].trim(), '1', `${selector} keeps the name and tier at full opacity`);
    }
  }
});

test('Reduce Motion keeps the card bright and fades only the name for 0.3 s', () => {
  const reducedCard = css.match(
    /#app\[data-reduce-motion='true'\] \.loot-reveal-card\.is-secret\s*\{([^}]*)\}/,
  )?.[1];
  assert.ok(reducedCard, 'the Reduce Motion Secret card rule exists');
  assert.match(reducedCard, /opacity: 1;/);
  assert.match(reducedCard, /animation: none;/);

  assert.match(
    css,
    /#app\[data-reduce-motion='true'\] #loot-view-reveal\.is-secret-pending \.loot-reveal__name\s*\{[^}]*animation: loot-reveal-name-fade 0\.3s/,
  );
  assert.match(
    css,
    /@keyframes loot-reveal-name-fade\s*\{\s*from \{ opacity: 0; \}\s*to \{ opacity: 1; \}/,
  );
});
