import { beforeEach, describe, expect, it } from 'vitest';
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
    owned: ['ship-starhopper', 'animal-tabby-cat', 'car-neon-drift'],
    skin: 'animal-tabby-cat',
    theme: 'magenta',
    daily: ['2026-12-13', '2026-12-14'],
    sound: false,
    music: false,
    volume: 70,
    ballSpeed: 125,
    controls: 'keys',
    leftHanded: true,
    shake: 'low',
    reduceMotion: true,
    haptics: false,
  });
  store.setOnboarded();
  return store.current;
}

function storedSave(): SaveState {
  const raw = storage.getItem(STORAGE_KEYS.save);
  expect(raw, 'neonDodge.save should exist').toBeTruthy();
  return sanitizeSave(JSON.parse(raw as string));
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

describe('backup code', () => {
  it('round-trip encodes the whole save and restores it on a fresh device', () => {
    const original = seedSave();
    const code = encodeSaveCode();

    expect(code.startsWith(`${BACKUP_CODE_VERSION}.`)).toBe(true);
    expect(codepoints(code), 'code uses only copy/type-safe characters').toBe(true);
    expect(code.length).toBeLessThan(1400);

    // Simulate another device with empty storage.
    storage.clear();
    const result = importSaveCode(code);
    expect(result.ok).toBe(true);
    expect(result.message).toMatch(/restored/i);

    const restored = storedSave();
    expect(sameSave(restored, original)).toBe(true);
    expect(restored.best).toBe(12345);
    expect(restored.sparks).toBe(678);
    expect([...restored.owned].sort()).toEqual(['animal-tabby-cat', 'car-neon-drift', 'ship-starhopper']);
    expect(restored.skin).toBe('animal-tabby-cat');
    expect(restored.theme).toBe('magenta');
    expect(restored.sound).toBe(false);
    expect(restored.music).toBe(false);
    expect(restored.volume).toBe(70);
    expect(restored.ballSpeed).toBe(125);
    expect(restored.controls).toBe('keys');
    expect(restored.leftHanded).toBe(true);
    expect(restored.shake).toBe('low');
    expect(restored.reduceMotion).toBe(true);
    expect(restored.haptics).toBe(false);
    expect(restored.onboarded).toBe(true);
    expect(restored.daily).toEqual(['2026-12-13', '2026-12-14']);
    expect(restored.v).toBe(1);
  });

  it('import restores the backup over a reset save and updates the best mirror slot', () => {
    const original = seedSave();
    const code = encodeSaveCode();

    // Reset on the same device bumps several timestamps to now.
    const store = new SaveStore();
    store.resetProgress(true);
    const reset = storedSave();
    expect(reset.best).toBe(0);
    expect(reset.sparks).toBe(0);
    expect(reset.skin).toBe('ship-starhopper');
    expect(storage.getItem(STORAGE_KEYS.best)).toBe('0');

    const result = importSaveCode(code);
    expect(result.ok).toBe(true);

    const restored = storedSave();
    expect(restored.best).toBe(original.best);
    expect(restored.sparks).toBe(original.sparks);
    expect(restored.skin).toBe(original.skin);
    expect(restored.theme).toBe(original.theme);
    expect(restored.owned.includes('animal-tabby-cat')).toBe(true);
    // The existing best-score mirror slot stays in sync with neonDodge.save.
    expect(storage.getItem(STORAGE_KEYS.best)).toBe(String(restored.best));
    expect(restored.best).toBe(12345);
  });

  it('the backup slot keeps the higher best score and owned skins on merge', () => {
    const code = encodeSaveCode(); // default save
    storage.clear();

    const target = new SaveStore();
    target.mergeWrite({ best: 90000, sparks: 100, owned: ['ship-starhopper', 'xmas-santa'], skin: 'xmas-santa' });

    const result = importSaveCode(code);
    expect(result.ok).toBe(true);

    const merged = storedSave();
    expect(merged.best, 'a backup never lowers the stored best score').toBe(90000);
    expect(merged.owned.includes('xmas-santa'), 'owned skins are kept').toBe(true);
    expect(storage.getItem(STORAGE_KEYS.best)).toBe('90000');
  });

  it('pastable codes tolerate surrounding and inner whitespace', () => {
    seedSave();
    const code = encodeSaveCode();
    storage.clear();
    const wrapped = `  ${code.slice(0, 20)}\n${code.slice(20)}  `;
    const result = importSaveCode(wrapped);
    expect(result.ok).toBe(true);
    expect(storedSave().best).toBe(12345);
  });

  it('bad, cut-off or tampered codes return ok:false and change nothing', () => {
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
      [makeCode(JSON.stringify({ v: 99, best: 1, sparks: 1, owned: [], skin: 'ship-starhopper', theme: 'midnight', sound: true })), /valid neon dodge save/i],
      [makeCode(JSON.stringify({ v: 1, best: 1, sparks: 1, owned: [], skin: 'ship-starhopper', theme: 'midnight', sound: true }), 'ND2'), /not supported/i],
    ];

    for (const [input, pattern] of badInputs) {
      const result = importSaveCode(input as string);
      expect(result.ok, `expected failure for ${String(input)}`).toBe(false);
      expect(result.message).toMatch(pattern);
      expect(result.message.length).toBeGreaterThan(0);
      expect(storage.getItem(STORAGE_KEYS.save), 'failed import must not change the save').toBe(beforeRaw);
      expect(storage.getItem(STORAGE_KEYS.best), 'failed import must not change the best mirror').toBe(beforeBest);
    }
  });

  it('bad input on an empty device leaves storage untouched', () => {
    expect(storage.length).toBe(0);
    for (const input of ['', 'nonsense', 'ND1.00000000.abc', 'ND1.bad.payload']) {
      const result = importSaveCode(input);
      expect(result.ok).toBe(false);
    }
    expect(storage.length, 'failed import must not create or change any key').toBe(0);
  });

  it('a tampered code with a recomputed checksum but wrong old data is rejected by shape', () => {
    seedSave();
    const beforeRaw = storage.getItem(STORAGE_KEYS.save);
    // Valid checksum over JSON that is not a save object.
    const bad = makeCode(JSON.stringify([1, 2, 3]));
    const result = importSaveCode(bad);
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/valid neon dodge save/i);
    expect(storage.getItem(STORAGE_KEYS.save)).toBe(beforeRaw);
  });
});
