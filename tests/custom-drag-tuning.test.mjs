import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let drag;
let tempDir;

before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), 'neon-drag-tuning-'));
  const outfile = path.join(tempDir, 'dragTuning.mjs');
  await build({
    entryPoints: [path.resolve(ROOT, 'src/game/dragTuning.ts')],
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    target: 'es2020',
    outfile,
    logLevel: 'silent',
  });
  drag = await import(pathToFileURL(outfile).href);
});

after(async () => {
  if (tempDir) await rm(tempDir, { recursive: true, force: true });
});

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
  };
}

test('PASS K drag scale key, values and Normal default', () => {
  assert.equal(drag.DRAG_SCALE_KEY, 'nd.set.dragScale');
  assert.equal(drag.DRAG_SCALE_SLOW, 0.8);
  assert.equal(drag.DRAG_SCALE_NORMAL, 1);
  assert.equal(drag.DRAG_SCALE_FAST, 1.25);
  assert.equal(drag.DEFAULT_DRAG_SCALE, 1);
  assert.deepEqual(
    drag.DRAG_SCALE_OPTIONS.map((o) => [o.id, o.scale]),
    [
      ['slow', 0.8],
      ['normal', 1],
      ['fast', 1.25],
    ],
  );
});

test('PASS K drag scale normalization accepts only Slow, Normal and Fast', () => {
  for (const [input, expected] of [
    [0.8, 0.8],
    ['0.8', 0.8],
    [1, 1],
    ['1.0', 1],
    [1.25, 1.25],
    ['1.25', 1.25],
    [null, 1],
    [undefined, 1],
    ['slow', 1],
    ['', 1],
    [2, 1],
  ]) {
    assert.equal(drag.normalizeDragScale(input), expected, `normalize ${String(input)}`);
  }
  assert.equal(drag.parseDragScale('slow'), null);
});

test('PASS K drag scale storage reads, writes and survives reload', () => {
  const storage = memoryStorage({ 'neonDodge.save': '{"v":3}' });
  assert.equal(drag.readDragScale(storage), 1);
  for (const [value, raw] of [
    [0.8, '0.8'],
    [1, '1'],
    [1.25, '1.25'],
  ]) {
    assert.equal(drag.writeDragScale(value, storage), true);
    assert.equal(storage.getItem('nd.set.dragScale'), raw);
    assert.equal(drag.readDragScale(storage), value);
    assert.equal(storage.getItem('neonDodge.save'), '{"v":3}');
  }
  assert.equal(drag.writeDragScale('bad', storage), false);
  assert.equal(drag.writeDragScale(2, storage), false);
  assert.equal(drag.writeDragScale(null, storage), false);
  storage.setItem('nd.set.dragScale', 'unknown');
  assert.equal(drag.readDragScale(storage), 1);

  const failing = memoryStorage({ 'nd.set.dragScale': '0.8' });
  failing.setItem = () => {
    throw new Error('quota');
  };
  assert.equal(drag.writeDragScale(1.25, failing), false);
  assert.equal(drag.readDragScale(failing), 0.8);
});

test('PASS K source keeps the key plain, SAVE_VERSION 3 and DEV tools on', async () => {
  const save = await readFile(path.join(ROOT, 'src/game/save.ts'), 'utf8');
  const flags = await readFile(path.join(ROOT, 'src/config/flags.ts'), 'utf8');
  assert.match(save, /export const SAVE_VERSION = 3;/);
  assert.match(flags, /export const DEV_TOOLS_ENABLED\s*=\s*devToolsSetting/);
  assert.doesNotMatch(save, /dragScale:/);
});

test('PASS K markup and strings carry the Controls copy in EN and zh', async () => {
  const html = await readFile(path.join(ROOT, 'index.html'), 'utf8');
  const strings = await readFile(path.join(ROOT, 'src/game/strings.ts'), 'utf8');
  const css = await readFile(path.join(ROOT, 'src/settings.css'), 'utf8');
  assert.match(html, /id="settings-controls"[^>]*data-group="controls"/);
  assert.match(html, /id="set-drag-slow"[^>]*data-drag-scale="0\.8"/);
  assert.match(html, /id="set-drag-normal"[^>]*data-drag-scale="1"/);
  assert.match(html, /id="set-drag-fast"[^>]*data-drag-scale="1\.25"/);
  for (const copy of [
    "'set.dragSensitivity': 'Drag sensitivity'",
    "'set.dragSensitivity': '拖动灵敏度'",
    "'set.dragSensitivity.desc': 'Changes how far your drag moves the player.'",
    "'set.dragSensitivity.desc': '调整拖动时玩家移动的距离。'",
    "'set.dragSensitivity.sr.normal': 'Drag sensitivity, Normal'",
    "'set.dragSensitivity.sr.normal': '拖动灵敏度，标准'",
  ]) {
    assert.ok(strings.includes(copy), copy);
  }
  assert.match(css, /\.set-row--dragscale \.set-row__control\.set-textsize/);
});
