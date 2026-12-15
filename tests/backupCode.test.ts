import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { BACKUP_CODE_VERSION, encodeSaveCode, importSaveCode } from '../src/backupCode';
import { STORAGE_KEYS } from '../src/game/config';
import { SaveStore, sanitizeSave, sameSave, type SaveState } from '../src/game/save';

class MemoryStorage {
  private readonly map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
}

const storage = new MemoryStorage();
(globalThis as unknown as { window: unknown }).window = { localStorage: storage };

function seedSave(): SaveState {
  const store = new SaveStore();
  store.mergeWrite({
    best: 12345,
    sparks: 678,
    owned: ['classic', 'ember', 'panda'],
    skin: 'ember',
    theme: 'magenta',
    daily: ['2026-12-13', '2026-12-14'],
    sound: false,
    volume: 70,
    ballSpeed: 125,
    controls: 'keys',
    leftHanded: true,
    shake: 'low',
    reduceMotion: true,
    haptics: false,
  });
  return store.current;
}

function storedSave(): SaveState {
  const raw = storage.getItem(STORAGE_KEYS.save);
  assert.ok(raw, 'neonDodge.save should exist');
  return sanitizeSave(JSON.parse(raw));
}

function codepoints(text: string): boolean {
  return /^[A-Za-z0-9._-]+$/.test(text);
}

// Tiny checksum/base64 helpers so tests can craft codes with a valid checksum.
function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function b64url(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function makeCode(json: string, version = 'ND1'): string {
  const payload = b64url(json);
  return `${version}.${fnv1a(payload)}.${payload}`;
}

beforeEach(() => {
  storage.clear();
});

test('round-trip encodes the whole save and restores it on a fresh device', () => {
  const original = seedSave();
  const code = encodeSaveCode();

  assert.ok(code.startsWith(`${BACKUP_CODE_VERSION}.`));
  assert.ok(codepoints(code), 'code uses only copy/type-safe characters');
  assert.ok(code.length < 1400, `code stays short (${code.length} chars)`);

  // Simulate another device with empty storage.
  storage.clear();
  const result = importSaveCode(code);
  assert.equal(result.ok, true);
  assert.match(result.message, /restored/i);

  const restored = storedSave();
  assert.equal(sameSave(restored, original), true);
  assert.equal(restored.best, 12345);
  assert.equal(restored.sparks, 678);
  assert.deepEqual([...restored.owned].sort(), ['classic', 'ember', 'panda']);
  assert.equal(restored.skin, 'ember');
  assert.equal(restored.theme, 'magenta');
  assert.equal(restored.sound, false);
  assert.equal(restored.volume, 70);
  assert.equal(restored.ballSpeed, 125);
  assert.equal(restored.controls, 'keys');
  assert.equal(restored.leftHanded, true);
  assert.equal(restored.shake, 'low');
  assert.equal(restored.reduceMotion, true);
  assert.equal(restored.haptics, false);
  assert.deepEqual(restored.daily, ['2026-12-13', '2026-12-14']);
  assert.equal(restored.v, 1);
});

test('import restores the backup over a reset save and updates the best mirror slot', () => {
  const original = seedSave();
  const code = encodeSaveCode();

  // Reset on the same device bumps several timestamps to now.
  const store = new SaveStore();
  store.resetProgress(true);
  const reset = storedSave();
  assert.equal(reset.best, 0);
  assert.equal(reset.sparks, 0);
  assert.equal(reset.skin, 'classic');
  assert.equal(storage.getItem(STORAGE_KEYS.best), '0');

  const result = importSaveCode(code);
  assert.equal(result.ok, true);

  const restored = storedSave();
  assert.equal(restored.best, original.best);
  assert.equal(restored.sparks, original.sparks);
  assert.equal(restored.skin, original.skin);
  assert.equal(restored.theme, original.theme);
  assert.ok(restored.owned.includes('ember'));
  // The existing best-score mirror slot stays in sync with neonDodge.save.
  assert.equal(storage.getItem(STORAGE_KEYS.best), String(restored.best));
  assert.equal(restored.best, 12345);
});

test('the backup slot keeps the higher best score and owned skins on merge', () => {
  const store = new SaveStore();
  const code = encodeSaveCode(); // default save
  storage.clear();

  const target = new SaveStore();
  target.mergeWrite({ best: 90000, sparks: 100, owned: ['classic', 'violet'], skin: 'violet' });

  const result = importSaveCode(code);
  assert.equal(result.ok, true);

  const merged = storedSave();
  assert.equal(merged.best, 90000, 'a backup never lowers the stored best score');
  assert.ok(merged.owned.includes('violet'), 'owned skins are kept');
  assert.equal(storage.getItem(STORAGE_KEYS.best), '90000');
});

test('pastable codes tolerate surrounding and inner whitespace', () => {
  seedSave();
  const code = encodeSaveCode();
  storage.clear();
  const wrapped = `  ${code.slice(0, 20)}\n${code.slice(20)}  `;
  const result = importSaveCode(wrapped);
  assert.equal(result.ok, true);
  assert.equal(storedSave().best, 12345);
});

test('bad, cut-off or tampered codes return ok:false and change nothing', () => {
  seedSave();
  const beforeRaw = storage.getItem(STORAGE_KEYS.save);
  const beforeBest = storage.getItem(STORAGE_KEYS.best);
  const code = encodeSaveCode();

  const payloadStart = code.lastIndexOf('.') + 1;
  const flipAt = payloadStart + Math.floor((code.length - payloadStart) / 2);
  const flippedChar = code[flipAt] === 'A' ? 'B' : 'A';
  const tampered = `${code.slice(0, flipAt)}${flippedChar}${code.slice(flipAt + 1)}`;

  const badInputs: Array<[unknown, RegExp]> = [
    ['', /enter a backup code/i],
    ['   \n\t ', /enter a backup code/i],
    [null, /enter a backup code/i],
    [42, /enter a backup code/i],
    ['hello world', /not a neon dodge backup code/i],
    ['XX1.' + code.split('.').slice(1).join('.'), /not a neon dodge backup code/i],
    [code.slice(0, Math.floor(code.length / 2)), /cut off|damaged/i],
    [code.slice(0, 12), /cut off|damaged/i],
    [`ND1.00000000.${code.split('.')[2]}`, /damaged|changed/i],
    [`ND1.${code.split('.')[1]}`, /cut off|damaged/i],
    [code.replace(`.${code.split('.')[1]}.`, '.zzzzzzzz.'), /damaged|cut off/i],
    [tampered, /damaged|changed/i],
    [makeCode('not json at all'), /valid save/i],
    [makeCode(JSON.stringify({ v: 1, best: 10 })), /valid neon dodge save/i],
    [makeCode(JSON.stringify({ v: 99, best: 1, sparks: 1, owned: [], skin: 'classic', theme: 'midnight', sound: true })), /valid neon dodge save/i],
    [makeCode(JSON.stringify({ v: 1, best: 1, sparks: 1, owned: [], skin: 'classic', theme: 'midnight', sound: true }), 'ND2'), /not supported/i],
  ];

  for (const [input, pattern] of badInputs) {
    const result = importSaveCode(input as string);
    assert.equal(result.ok, false, `expected failure for ${String(input)}`);
    assert.match(result.message, pattern);
    assert.ok(result.message.length > 0);
    assert.equal(storage.getItem(STORAGE_KEYS.save), beforeRaw, 'failed import must not change the save');
    assert.equal(storage.getItem(STORAGE_KEYS.best), beforeBest, 'failed import must not change the best mirror');
  }
});

test('bad input on an empty device leaves storage untouched', () => {
  assert.equal(storage.length, 0);
  for (const input of ['', 'nonsense', 'ND1.00000000.abc', 'ND1.bad.payload']) {
    const result = importSaveCode(input);
    assert.equal(result.ok, false);
  }
  assert.equal(storage.length, 0, 'failed import must not create or change any key');
});

test('a tampered code with a recomputed checksum but wrong old data is rejected by shape', () => {
  seedSave();
  const beforeRaw = storage.getItem(STORAGE_KEYS.save);
  // Valid checksum over JSON that is not a save object.
  const bad = makeCode(JSON.stringify([1, 2, 3]));
  const result = importSaveCode(bad);
  assert.equal(result.ok, false);
  assert.match(result.message, /valid neon dodge save/i);
  assert.equal(storage.getItem(STORAGE_KEYS.save), beforeRaw);
});
