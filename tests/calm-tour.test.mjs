import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let tour;
let tempDir;

before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), 'neon-calm-tour-'));
  const outfile = path.join(tempDir, 'calmTour.mjs');
  await build({
    entryPoints: [path.resolve(ROOT, 'src/game/calmTour.ts')],
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    target: 'es2020',
    outfile,
    logLevel: 'silent',
  });
  tour = await import(pathToFileURL(outfile).href);
});

after(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  const state = { blocked: false };
  return {
    state,
    data,
    getItem(key) {
      if (state.blocked) throw new Error('blocked');
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      if (state.blocked) throw new Error('blocked');
      data.set(key, String(value));
    },
  };
}

test('uses only the nd.tour.done key and writes 1', () => {
  assert.equal(tour.CALM_TOUR_KEY, 'nd.tour.done');
  assert.deepEqual(tour.CALM_TOUR_KEYS, { done: 'nd.tour.done' });
  const storage = memoryStorage();
  assert.equal(tour.isCalmTourDone(storage), false);
  assert.equal(tour.markCalmTourDone(storage), true);
  assert.equal(storage.data.get('nd.tour.done'), '1');
  assert.equal(tour.isCalmTourDone(storage), true);
  assert.deepEqual([...storage.data.keys()], ['nd.tour.done']);
});

test('ignore malformed done values and storage failures', () => {
  assert.equal(tour.isCalmTourDone(memoryStorage({ 'nd.tour.done': '0' })), false);
  const blocked = memoryStorage();
  blocked.state.blocked = true;
  assert.equal(tour.isCalmTourDone(blocked), false);
  assert.equal(tour.markCalmTourDone(blocked), false);
  assert.equal(tour.shouldShowCalmTour(false, blocked), true);
});

test('existing save data always skips the tour, with or without nd.tour.done', () => {
  assert.equal(tour.shouldShowCalmTour(false, memoryStorage()), true);
  assert.equal(tour.shouldShowCalmTour(true, memoryStorage()), false);
  const done = memoryStorage({ 'nd.tour.done': '1' });
  assert.equal(tour.shouldShowCalmTour(false, done), false);
  assert.equal(tour.shouldShowCalmTour(true, done), false);
});

test('four cards in order with exact EN and zh copy and buttons', () => {
  assert.equal(tour.CALM_TOUR_CARD_COUNT, 4);
  assert.deepEqual(tour.CALM_TOUR_CARDS.map((c) => c.id), ['move', 'dodge', 'pause', 'calm']);
  const en = [
    ['Move', 'Hold left or right to move.'],
    ['Dodge', 'Stay clear of the glow blocks.'],
    ['Pause', 'Tap pause to stop the run at any time.'],
    ['Calm Play', 'Turn on Calm Play in Settings for still, quiet play.'],
  ];
  const zh = [
    ['移动', '按住左或右移动。'],
    ['躲避', '避开发光方块。'],
    ['暂停', '点暂停可随时停止本局。'],
    ['平静模式', '在设置中开启平静模式，获得安静画面。'],
  ];
  for (let i = 0; i < 4; i++) {
    const a = tour.calmTourCardCopy(i, 'en');
    assert.deepEqual([a.title, a.body], en[i]);
    const b = tour.calmTourCardCopy(i, 'zh');
    assert.deepEqual([b.title, b.body], zh[i]);
  }
  assert.deepEqual(tour.calmTourButtonCopy('en'), { next: 'Next', skip: 'Skip' });
  assert.deepEqual(tour.calmTourButtonCopy('zh'), { next: '下一步', skip: '跳过' });
});

test('markup, CSS and UI keep the static tour contract', async () => {
  const css = await readFile(path.join(ROOT, 'src/calmTour.css'), 'utf8');
  const html = await readFile(path.join(ROOT, 'index.html'), 'utf8');
  const ui = await readFile(path.join(ROOT, 'src/ui/calmTour.ts'), 'utf8');
  const main = await readFile(path.join(ROOT, 'src/main.ts'), 'utf8');
  assert.match(css, /\.calm-tour\s*\{[^}]*position:\s*fixed/s);
  assert.match(css, /\.calm-tour\s*\{[^}]*inset:\s*0/s);
  assert.match(css, /\.calm-tour__card\s*\{[^}]*width:\s*311px/s);
  assert.match(css, /\.calm-tour__card\s*\{[^}]*min\(720px,\s*calc\(100vw - 32px\)/s);
  assert.match(css, /\.calm-tour__card\s*\{[^}]*min-height:\s*320px/s);
  assert.match(css, /\.calm-tour__title\s*\{[^}]*font-size:\s*24px/s);
  assert.match(css, /\.calm-tour__text\s*\{[^}]*font-size:\s*16px/s);
  assert.match(css, /\.calm-tour__body\s*\{[^}]*overflow-y:\s*auto/s);
  assert.match(css, /\.calm-tour__skip\s*\{[^}]*width:\s*48px/s);
  assert.match(css, /\.calm-tour__skip\s*\{[^}]*height:\s*48px/s);
  assert.match(css, /\.calm-tour__next\s*\{[^}]*min-height:\s*48px/s);
  assert.doesNotMatch(css, /@keyframes|prefers-reduced-motion/);
  assert.doesNotMatch(ui, /setTimeout|setInterval|requestAnimationFrame/);
  assert.match(html, /id="calm-tour"[^>]*hidden/);
  assert.match(html, /id="btn-calm-tour-skip"/);
  assert.match(html, /id="btn-calm-tour-next"/);
  assert.match(html, /id="calm-tour-body"[^>]*aria-live="polite"/);
  assert.match(main, /import '\.\/calmTour\.css';/);
});

test('save version 3 and DEV tools stay on', async () => {
  const saveSrc = await readFile(path.join(ROOT, 'src/game/save.ts'), 'utf8');
  const flagsSrc = await readFile(path.join(ROOT, 'src/config/flags.ts'), 'utf8');
  const backupSrc = await readFile(path.join(ROOT, 'src/backupCode.ts'), 'utf8');
  assert.match(saveSrc, /export const SAVE_VERSION = 3;/);
  assert.match(flagsSrc, /export const DEV_TOOLS_ENABLED = true;/);
  assert.match(backupSrc, /r\.v === 2/);
});
