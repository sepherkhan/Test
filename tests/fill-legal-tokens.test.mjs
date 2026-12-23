import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(ROOT, 'scripts', 'fill-legal-tokens.mjs');

const BASE_TOKENS = {
  CONTACT_EMAIL: '',
  GOVERNING_LAW: '',
  NOTES: 'keep me as is',
  EXTRA: { nested: ['a', 1, true] },
  SUPPORT_URL: 'https://example.test/support',
};

function withTempRoot(fn, { tokens = BASE_TOKENS, dist = {} } = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'neon-legal-fill-'));
  try {
    writeFileSync(path.join(dir, 'legal-tokens.json'), `${JSON.stringify(tokens, null, 2)}\n`);
    mkdirSync(path.join(dir, 'dist'), { recursive: true });
    for (const [name, text] of Object.entries(dist)) {
      writeFileSync(path.join(dir, 'dist', name), text);
    }
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function runFill(root, extraArgs) {
  return spawnSync(process.execPath, [SCRIPT, '--root', root, ...extraArgs], {
    cwd: ROOT,
    encoding: 'utf8',
  });
}

function readTokens(root) {
  return readFileSync(path.join(root, 'legal-tokens.json'), 'utf8');
}

test('refuses a missing flag and changes nothing', () => {
  withTempRoot((dir) => {
    const before = readTokens(dir);
    const noEmail = runFill(dir, ['--law', 'the laws of England and Wales']);
    assert.notEqual(noEmail.status, 0);
    assert.match(noEmail.stderr, /missing --email/);
    const noLaw = runFill(dir, ['--email', 'support@example.com']);
    assert.notEqual(noLaw.status, 0);
    assert.match(noLaw.stderr, /missing --law/);
    const neither = runFill(dir, []);
    assert.notEqual(neither.status, 0);
    assert.match(neither.stderr, /missing --email/);
    assert.equal(readTokens(dir), before);
  });
});

test('refuses an empty value and changes nothing', () => {
  withTempRoot((dir) => {
    const before = readTokens(dir);
    const emptyLaw = runFill(dir, ['--email', 'support@example.com', '--law', '']);
    assert.notEqual(emptyLaw.status, 0);
    assert.match(emptyLaw.stderr, /--law is empty/);
    const blankEmail = runFill(dir, ['--email', '   ', '--law', 'the laws of England and Wales']);
    assert.notEqual(blankEmail.status, 0);
    assert.match(blankEmail.stderr, /--email is empty/);
    assert.equal(readTokens(dir), before);
  });
});

test('refuses a bad email and changes nothing', () => {
  withTempRoot((dir) => {
    const before = readTokens(dir);
    for (const bad of ['not-an-email', 'a@b', 'a b@example.com', 'a@example', '@example.com']) {
      const res = runFill(dir, ['--email', bad, '--law', 'the laws of England and Wales']);
      assert.notEqual(res.status, 0, `bad email rejected: ${bad}`);
      assert.match(res.stderr, /not a plain email/);
    }
    assert.equal(readTokens(dir), before);
  });
});

test('refuses a value with {{ or }} and changes nothing', () => {
  withTempRoot((dir) => {
    const before = readTokens(dir);
    const lawBraces = runFill(dir, ['--email', 'support@example.com', '--law', 'the laws of {{PLACE}}']);
    assert.notEqual(lawBraces.status, 0);
    assert.match(lawBraces.stderr, /must not contain \{\{ or \}\}/);
    const lawClose = runFill(dir, ['--email', 'support@example.com', '--law', 'the laws of X}}']);
    assert.notEqual(lawClose.status, 0);
    assert.match(lawClose.stderr, /must not contain \{\{ or \}\}/);
    const emailBraces = runFill(dir, ['--email', 'support@example.com{{x}}', '--law', 'the laws of England and Wales']);
    assert.notEqual(emailBraces.status, 0);
    assert.match(emailBraces.stderr, /must not contain \{\{ or \}\}/);
    assert.equal(readTokens(dir), before);
  });
});

test('good run on a temp copy writes both values, prints them and passes the check', () => {
  withTempRoot(
    (dir) => {
      const res = runFill(dir, ['--email', 'support@example.com', '--law', 'the laws of England and Wales']);
      assert.equal(res.status, 0, res.stderr);
      assert.match(res.stdout, /Wrote CONTACT_EMAIL = support@example\.com/);
      assert.match(res.stdout, /Wrote GOVERNING_LAW = the laws of England and Wales/);
      assert.match(res.stdout, /RELEASE STRING CHECK PASSED/);
      const data = JSON.parse(readTokens(dir));
      assert.equal(data.CONTACT_EMAIL, 'support@example.com');
      assert.equal(data.GOVERNING_LAW, 'the laws of England and Wales');
    },
    {
      dist: {
        'privacy.html': '<p>Contact: support@example.com. Governing law: the laws of England and Wales.</p>',
        'support.html': '<p>Contact: support@example.com.</p>',
      },
    },
  );
});

test('keeps every other key, its value and the key order unchanged', () => {
  withTempRoot(
    (dir) => {
      const before = JSON.parse(readTokens(dir));
      const res = runFill(dir, ['--email', 'support@example.com', '--law', 'the laws of England and Wales']);
      assert.equal(res.status, 0, res.stderr);
      const afterText = readTokens(dir);
      const after = JSON.parse(afterText);
      assert.deepEqual(Object.keys(after), Object.keys(before));
      assert.deepEqual(Object.keys(after), ['CONTACT_EMAIL', 'GOVERNING_LAW', 'NOTES', 'EXTRA', 'SUPPORT_URL']);
      assert.equal(after.NOTES, before.NOTES);
      assert.deepEqual(after.EXTRA, before.EXTRA);
      assert.equal(after.SUPPORT_URL, before.SUPPORT_URL);
      assert.equal(afterText, `${JSON.stringify({ ...before, CONTACT_EMAIL: 'support@example.com', GOVERNING_LAW: 'the laws of England and Wales' }, null, 2)}\n`);
    },
    { dist: { 'index.html': '<p>no placeholders</p>' } },
  );
});

test('exits non-zero and lists the remaining matches when the check still fails', () => {
  withTempRoot(
    (dir) => {
      const res = runFill(dir, ['--email', 'support@example.com', '--law', 'the laws of England and Wales']);
      assert.equal(res.status, 1);
      assert.match(res.stderr, /RELEASE STRING CHECK FAILED/);
      assert.match(res.stderr, /dist\/app\.js: __neonDodge/);
      assert.match(res.stderr, /still fails on the matches above/);
      const data = JSON.parse(readTokens(dir));
      assert.equal(data.CONTACT_EMAIL, 'support@example.com');
    },
    { dist: { 'app.js': 'const __neonDodge = 1;' } },
  );
});

test('the repo legal-tokens.json still holds empty placeholders on this branch', () => {
  const data = JSON.parse(readFileSync(path.join(ROOT, 'legal-tokens.json'), 'utf8'));
  assert.equal(data.CONTACT_EMAIL, '');
  assert.equal(data.GOVERNING_LAW, '');
});
