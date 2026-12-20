import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(ROOT, 'scripts', 'check-store-shots.mjs');
const SHOTS_DIR = path.join(ROOT, 'store', 'screenshots-final');
const DOC = path.join(ROOT, 'docs', 'store-screenshots-upload-1.0.1.md');

function runCheck(root) {
  const args = [SCRIPT];
  if (root) args.push('--root', root);
  return spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8' });
}

function makeTempCopy() {
  const tempRoot = mkdtempSync(path.join(os.tmpdir(), 'neon-store-shots-'));
  cpSync(SHOTS_DIR, path.join(tempRoot, 'store', 'screenshots-final'), { recursive: true });
  mkdirSync(path.join(tempRoot, 'docs'), { recursive: true });
  cpSync(DOC, path.join(tempRoot, 'docs', 'store-screenshots-upload-1.0.1.md'));
  return tempRoot;
}

test('store screenshot check passes on the current release files', () => {
  const result = runCheck();
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /STORE SCREENSHOT CHECK PASSED/);
});

test('store screenshot check fails clearly for a missing file and a bad hash in a temp copy', () => {
  const tempRoot = makeTempCopy();
  try {
    rmSync(path.join(tempRoot, 'store', 'screenshots-final', 'slot-07-ipad.png'));

    const badFile = path.join(tempRoot, 'store', 'screenshots-final', 'slot-03-phone.png');
    const bytes = readFileSync(badFile);
    bytes[bytes.length - 1] ^= 0xff;
    writeFileSync(badFile, bytes);

    const result = runCheck(tempRoot);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /STORE SCREENSHOT CHECK FAILED/);
    assert.match(result.stderr, /slot-07-ipad\.png: missing from store\/screenshots-final\//);
    assert.match(result.stderr, /slot-03-phone\.png: SHA-256 mismatch/);
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('store screenshot check fails clearly for a wrong pixel size and a duplicate slot in a temp copy', () => {
  const tempRoot = makeTempCopy();
  try {
    const wrongSize = path.join(tempRoot, 'store', 'screenshots-final', 'slot-04-phone.png');
    const bytes = readFileSync(wrongSize);
    bytes.writeUInt32BE(2868, 16);
    bytes.writeUInt32BE(1320, 20);
    writeFileSync(wrongSize, bytes);

    cpSync(
      path.join(tempRoot, 'store', 'screenshots-final', 'slot-01-ipad.png'),
      path.join(tempRoot, 'store', 'screenshots-final', 'slot-1-ipad.png'),
    );

    const result = runCheck(tempRoot);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /STORE SCREENSHOT CHECK FAILED/);
    assert.match(
      result.stderr,
      /slot-04-phone\.png: wrong pixel size 2868x1320 \(not portrait\); phone must be 1320x2868 portrait/,
    );
    assert.match(result.stderr, /slot-1-ipad\.png: duplicate slot file for slot-01-ipad\.png/);
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});
