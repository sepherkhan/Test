import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(ROOT, 'scripts', 'patch-ios-device-family.mjs');
const FIXTURE = path.join(ROOT, 'tests', 'fixtures', 'capacitor-project.pbxproj');

function withTempCopy(fn) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'neon-ios-patch-'));
  const file = path.join(dir, 'project.pbxproj');
  copyFileSync(FIXTURE, file);
  try {
    return fn(dir, file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function runPatch(file) {
  return spawnSync(process.execPath, [SCRIPT, file], { cwd: ROOT, encoding: 'utf8' });
}

test('codemagic.yaml calls the patch script, not an inline sed', () => {
  const yaml = readFileSync(path.join(ROOT, 'codemagic.yaml'), 'utf8');
  assert.match(yaml, /node scripts\/patch-ios-device-family\.mjs ios\/App\/App\.xcodeproj\/project\.pbxproj/);
  assert.doesNotMatch(yaml, /sed -i '' -E 's\/TARGETED_DEVICE_FAMILY/);
});

test('patches a Capacitor-shaped project.pbxproj from "1,2" to 1', () => {
  const original = readFileSync(FIXTURE, 'utf8');
  assert.match(original, /TARGETED_DEVICE_FAMILY = "1,2";/);
  withTempCopy((dir, file) => {
    const result = runPatch(file);
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.match(result.stdout, /PATCHED: TARGETED_DEVICE_FAMILY = 1/);
    const patched = readFileSync(file, 'utf8');
    assert.doesNotMatch(patched, /1,2/);
    assert.doesNotMatch(patched, /"1"/);
    const lines = patched.split('\n').filter((line) => line.includes('TARGETED_DEVICE_FAMILY'));
    assert.equal(lines.length, 2);
    for (const line of lines) {
      assert.equal(line, '\t\t\t\tTARGETED_DEVICE_FAMILY = 1;');
    }
    // Only the device family lines change.
    const before = original.split('\n').filter((line) => !line.includes('TARGETED_DEVICE_FAMILY'));
    const after = patched.split('\n').filter((line) => !line.includes('TARGETED_DEVICE_FAMILY'));
    assert.deepEqual(after, before);
  });
});

test('keeps TARGETED_DEVICE_FAMILY = 1 when it is already 1', () => {
  withTempCopy((dir, file) => {
    const first = runPatch(file);
    assert.equal(first.status, 0, first.stderr || first.stdout);
    const once = readFileSync(file, 'utf8');
    const second = runPatch(file);
    assert.equal(second.status, 0, second.stderr || second.stdout);
    assert.equal(readFileSync(file, 'utf8'), once);
    const lines = once.split('\n').filter((line) => line.includes('TARGETED_DEVICE_FAMILY'));
    assert.equal(lines.length, 2);
    for (const line of lines) {
      assert.equal(line, '\t\t\t\tTARGETED_DEVICE_FAMILY = 1;');
    }
  });
});

test('patches unquoted and spaced values too', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'neon-ios-patch-'));
  const file = path.join(dir, 'project.pbxproj');
  try {
    writeFileSync(
      file,
      '\t\t\t\tTARGETED_DEVICE_FAMILY = 1,2;\n\t\t\t\tTARGETED_DEVICE_FAMILY = "1, 2";\n',
    );
    const result = runPatch(file);
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.equal(
      readFileSync(file, 'utf8'),
      '\t\t\t\tTARGETED_DEVICE_FAMILY = 1;\n\t\t\t\tTARGETED_DEVICE_FAMILY = 1;\n',
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('fails when the file has no TARGETED_DEVICE_FAMILY setting', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'neon-ios-patch-'));
  const file = path.join(dir, 'project.pbxproj');
  try {
    writeFileSync(file, '// !$*UTF8*$!\n{\n\tarchiveVersion = 1;\n}\n');
    const result = runPatch(file);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /No TARGETED_DEVICE_FAMILY setting found/);
    assert.equal(readFileSync(file, 'utf8'), '// !$*UTF8*$!\n{\n\tarchiveVersion = 1;\n}\n');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
