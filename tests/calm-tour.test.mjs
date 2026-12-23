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
  tempDir = await mkdtemp(path.join(tmpdir(), 'neon-first-run-guide-'));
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
  const state = { blocked: false, writes: 0 };
  return {
    state,
    data,
    getItem(key) {
      if (state.blocked) throw new Error('blocked');
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      if (state.blocked) throw new Error('blocked');
      state.writes++;
      data.set(key, String(value));
    },
  };
}

test('uses only nd.tour.done, writes true once and accepts old markers', () => {
  assert.equal(tour.CALM_TOUR_KEY, 'nd.tour.done');
  assert.deepEqual(tour.CALM_TOUR_KEYS, { done: 'nd.tour.done' });
  assert.equal(tour.CALM_TOUR_CARD_COUNT, 3);
  const storage = memoryStorage();
  assert.equal(tour.isCalmTourDone(storage), false);
  assert.equal(tour.markCalmTourDone(storage), true);
  assert.equal(storage.data.get('nd.tour.done'), 'true');
  assert.equal(storage.state.writes, 1);
  assert.equal(tour.markCalmTourDone(storage), true);
  assert.equal(storage.state.writes, 1);
  assert.deepEqual([...storage.data.keys()], ['nd.tour.done']);
  for (const raw of ['true', '1', 'yes']) assert.equal(tour.isCalmTourDone(memoryStorage({ 'nd.tour.done': raw })), true);
  for (const raw of ['false', '0', 'no', '']) assert.equal(tour.isCalmTourDone(memoryStorage({ 'nd.tour.done': raw })), false);
});

test('ignore blocked storage and show only a fresh save without the flag', () => {
  const blocked = memoryStorage();
  blocked.state.blocked = true;
  assert.equal(tour.isCalmTourDone(blocked), false);
  assert.equal(tour.markCalmTourDone(blocked), false);
  assert.equal(tour.shouldShowCalmTour(true, blocked), true);

  const oldAbsent = memoryStorage({ 'neonDodge.save': '{"v":3}' });
  assert.equal(tour.shouldShowCalmTour(false, oldAbsent), false);
  assert.equal(oldAbsent.data.has('nd.tour.done'), false);
  assert.equal(oldAbsent.state.writes, 0);
  assert.equal(tour.shouldShowCalmTour(true, memoryStorage()), true);
  assert.equal(tour.shouldShowCalmTour(true, memoryStorage({ 'nd.tour.done': 'true' })), false);
});

test('three cards in order with exact EN and zh copy, buttons, progress and word', () => {
  assert.deepEqual(tour.CALM_TOUR_CARDS.map((c) => c.id), ['move', 'calm', 'thumb']);
  const en = [
    ['Move', 'Drag anywhere to move your ship. Dodge the shapes. Hard parts slow down first, so you can read them.'],
    ['Calm Play', 'Calm Play keeps the screen still. Turn it on any time in Settings. The game never starts by itself.'],
    ['One-thumb', 'All buttons sit near the bottom of the screen. You can play with one thumb.'],
  ];
  const zh = [
    ['移动', '在屏幕上拖动来移动飞船。躲开障碍。难点会先慢下来，让你看清再通过。'],
    ['平静模式', '平静模式让画面保持静止。随时可以在设置中开启。游戏不会自己开始。'],
    ['单手玩', '所有按钮都在屏幕下方。用一只手的大拇指就能玩。'],
  ];
  for (let i = 0; i < 3; i++) {
    const a = tour.calmTourCardCopy(i, 'en');
    assert.deepEqual([a.title, a.body], en[i]);
    assert.ok(a.body.length < 140);
    const b = tour.calmTourCardCopy(i, 'zh');
    assert.deepEqual([b.title, b.body], zh[i]);
    assert.ok(b.body.length < 140);
  }
  assert.deepEqual(tour.calmTourButtonCopy('en'), { next: 'Next', start: 'Start First Run', skip: 'Skip' });
  assert.deepEqual(tour.calmTourButtonCopy('zh'), { next: '下一步', start: '开始第一局', skip: '跳过' });
  assert.deepEqual([0, 1, 2].map((i) => tour.calmTourProgress(i, 'en')), ['1 of 3', '2 of 3', '3 of 3']);
  assert.deepEqual([0, 1, 2].map((i) => tour.calmTourProgress(i, 'zh')), ['1/3', '2/3', '3/3']);
  assert.equal(tour.calmTourVisualWord('en'), 'Drag');
  assert.equal(tour.calmTourVisualWord('zh'), '拖动');
});

test('markup, CSS and UI keep one static guide with exact visuals and no timers/audio/storage writes', async () => {
  const css = await readFile(path.join(ROOT, 'src/calmTour.css'), 'utf8');
  const html = await readFile(path.join(ROOT, 'index.html'), 'utf8');
  const ui = await readFile(path.join(ROOT, 'src/ui/calmTour.ts'), 'utf8');
  const section = html.match(/<section id="calm-tour"[\s\S]*?<\/section>/)?.[0] ?? '';
  assert.match(css, /\.calm-tour\s*\{[^}]*position:\s*fixed/s);
  assert.match(css, /\.calm-tour\s*\{[^}]*padding:\s*16px/s);
  assert.match(css, /\.calm-tour__card\s*\{[^}]*padding:\s*16px/s);
  assert.match(css, /\.calm-tour__card\s*\{[^}]*overflow-y:\s*auto/s);
  assert.match(css, /\.calm-tour__card\s*\{[^}]*min\(720px,\s*calc\(100vw - 32px\)/s);
  assert.match(css, /\.calm-tour__next\s*\{[^}]*min-height:\s*48px/s);
  assert.match(css, /\.calm-tour__skip\s*\{[^}]*min-height:\s*48px/s);
  assert.match(css, /outline:\s*3px solid #35f2ff/i);
  assert.match(css, /\.calm-tour__actions\s*\{[^}]*flex-direction:\s*column/s);
  assert.doesNotMatch(css, /@keyframes|animation-name|animation-duration|transition-property|transition-duration|prefers-reduced-motion/);
  assert.doesNotMatch(ui, /setTimeout|setInterval|requestAnimationFrame|localStorage|sessionStorage|audio\.play/);
  assert.match(section, /id="calm-tour-title"[^>]*tabindex="-1"/);
  assert.match(section, /id="calm-tour-body"[^>]*tabindex="0"/);
  assert.match(section, /id="calm-tour-progress"/);
  assert.doesNotMatch(section, /aria-live/);
  assert.doesNotMatch(section, /<img/);
  assert.doesNotMatch(section, /tabindex="[1-9]/);
  for (const id of ['calm-tour-visual-move', 'calm-tour-visual-calm', 'calm-tour-visual-thumb']) {
    assert.match(section, new RegExp(`id="${id}"`));
  }
  assert.match(section, /aria-hidden="true"/);
  assert.match(section, /#0B0A1F/);
  assert.match(section, /#1F1A42/);
  assert.match(section, /#35F2FF/);
  assert.match(section, /#F4F1FF/);
  assert.ok(section.indexOf('id="btn-calm-tour-skip"') > section.indexOf('id="btn-calm-tour-next"'));
  assert.match(html, /id="calm-tour"[^>]*hidden/);
});

test('save version 3, DEV tools true and no removed old keys', async () => {
  const saveSrc = await readFile(path.join(ROOT, 'src/game/save.ts'), 'utf8');
  const flagsSrc = await readFile(path.join(ROOT, 'src/config/flags.ts'), 'utf8');
  const stringsSrc = await readFile(path.join(ROOT, 'src/game/strings.ts'), 'utf8');
  const stateSrc = await readFile(path.join(ROOT, 'src/game/calmTour.ts'), 'utf8');
  assert.match(saveSrc, /export const SAVE_VERSION = 3;/);
  assert.match(flagsSrc, /export const DEV_TOOLS_ENABLED = devToolsSetting === undefined \|\| devToolsSetting === '1';/);
  assert.match(stringsSrc, /'tour\.dodge\.title'/);
  assert.match(stringsSrc, /'tour\.pause\.title'/);
  assert.doesNotMatch(stateSrc, /removeItem/);
});
