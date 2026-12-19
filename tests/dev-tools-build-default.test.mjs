import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const flags = readFileSync('src/config/flags.ts', 'utf8');
const vite = readFileSync('vite.config.ts', 'utf8');
const check = readFileSync('scripts/check-release-strings.mjs', 'utf8');

test('the site build script turns DEV tools OFF by default and allows an opt-in', () => {
  assert.equal(pkg.scripts.build, 'tsc --noEmit && VITE_DEV_TOOLS=${VITE_DEV_TOOLS:-0} vite build');
  assert.match(pkg.scripts.build, /VITE_DEV_TOOLS=\$\{VITE_DEV_TOOLS:-0\} vite build/);
  assert.doesNotMatch(pkg.scripts.build, /VITE_DEV_TOOLS=1/);
  assert.match(pkg.scripts['build:dev'], /VITE_DEV_TOOLS=1 vite build/);
  assert.match(pkg.scripts['build:app'], /VITE_DEV_TOOLS=0 vite build/);
});

test('the dev server keeps DEV tools ON by default', () => {
  assert.equal(pkg.scripts.dev, 'vite --host 0.0.0.0 --port 3000');
  assert.match(flags, /export const DEV_TOOLS_ENABLED = devToolsSetting === undefined \|\| devToolsSetting === '1';/);
});

test('builds write the DEV tools flag into index.html and release:check rejects an ON build', () => {
  assert.match(vite, /neon-build-dev-tools/);
  assert.match(vite, /content="\$\{enabled \? 'on' : 'off'\}"/);
  assert.match(check, /neon-build-dev-tools/);
  assert.match(check, /was built with DEV tools ON/);
  assert.match(check, /'dev-panel'/);
});
