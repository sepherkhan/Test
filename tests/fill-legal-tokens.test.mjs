import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(ROOT, 'scripts', 'fill-legal-tokens.mjs');

const GOOD_EMAIL = 'rigby@neondodge.invalid';
const GOOD_LAW = 'the laws of England and Wales';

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
    const noEmail = runFill(dir, ['--law', GOOD_LAW]);
    assert.notEqual(noEmail.status, 0);
    assert.match(noEmail.stderr, /missing --email/);
    const noLaw = runFill(dir, ['--email', GOOD_EMAIL]);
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
    const emptyLaw = runFill(dir, ['--email', GOOD_EMAIL, '--law', '']);
    assert.notEqual(emptyLaw.status, 0);
    assert.match(emptyLaw.stderr, /--law is empty/);
    const blankEmail = runFill(dir, ['--email', '   ', '--law', GOOD_LAW]);
    assert.notEqual(blankEmail.status, 0);
    assert.match(blankEmail.stderr, /--email is empty/);
    assert.equal(readTokens(dir), before);
  });
});

test('refuses a bad email and changes nothing', () => {
  withTempRoot((dir) => {
    const before = readTokens(dir);
    for (const bad of ['not-an-email', 'a@b', 'a b@example.com', 'a@example', '@example.com']) {
      const res = runFill(dir, ['--email', bad, '--law', GOOD_LAW]);
      assert.notEqual(res.status, 0, `bad email rejected: ${bad}`);
      assert.match(res.stderr, /not a plain email/);
    }
    assert.equal(readTokens(dir), before);
  });
});

test('refuses a value with {{ or }} and changes nothing', () => {
  withTempRoot((dir) => {
    const before = readTokens(dir);
    const lawBraces = runFill(dir, ['--email', GOOD_EMAIL, '--law', 'the laws of {{PLACE}}']);
    assert.notEqual(lawBraces.status, 0);
    assert.match(lawBraces.stderr, /must not contain \{\{ or \}\}/);
    const lawClose = runFill(dir, ['--email', GOOD_EMAIL, '--law', 'the laws of X}}']);
    assert.notEqual(lawClose.status, 0);
    assert.match(lawClose.stderr, /must not contain \{\{ or \}\}/);
    const emailBraces = runFill(dir, ['--email', 'rigby@neondodge.invalid{{x}}', '--law', GOOD_LAW]);
    assert.notEqual(emailBraces.status, 0);
    assert.match(emailBraces.stderr, /must not contain \{\{ or \}\}/);
    assert.equal(readTokens(dir), before);
  });
});

test('refuses any value containing < or > and says what to do', () => {
  withTempRoot((dir) => {
    const before = readTokens(dir);
    const lawBrackets = runFill(dir, ['--email', GOOD_EMAIL, '--law', '<the law you choose>']);
    assert.equal(lawBrackets.status, 2);
    assert.match(lawBrackets.stderr, /--law must not contain < or >\. Remove the brackets and write your real value\./);
    const lawOpen = runFill(dir, ['--email', GOOD_EMAIL, '--law', 'the laws of <Testland']);
    assert.equal(lawOpen.status, 2);
    assert.match(lawOpen.stderr, /--law must not contain < or >/);
    const emailBrackets = runFill(dir, ['--email', '<rigby@neondodge.invalid>', '--law', GOOD_LAW]);
    assert.equal(emailBrackets.status, 2);
    assert.match(emailBrackets.stderr, /--email must not contain < or >\. Remove the brackets and write your real value\./);
    assert.equal(readTokens(dir), before);
  });
});

test('refuses an email on example.com, example.org or example.net and says what to do', () => {
  withTempRoot((dir) => {
    const before = readTokens(dir);
    for (const bad of [
      'support@example.com',
      'rigby@example.com',
      'rigby@example.org',
      'rigby@example.net',
      'rigby@EXAMPLE.COM',
    ]) {
      const res = runFill(dir, ['--email', bad, '--law', GOOD_LAW]);
      assert.equal(res.status, 2, `placeholder domain rejected: ${bad}`);
      assert.match(res.stderr, /uses the placeholder domain example\.(com|org|net)\. Write the real support email address that you own and read\./);
    }
    assert.equal(readTokens(dir), before);
  });
});

test('refuses a placeholder local part (test, example, support@example) and says what to do', () => {
  withTempRoot((dir) => {
    const before = readTokens(dir);
    for (const bad of [
      'test@neondodge.invalid',
      'TEST@neondodge.invalid',
      'example@neondodge.invalid',
      'support@example.test',
      'support@example.org',
    ]) {
      const res = runFill(dir, ['--email', bad, '--law', GOOD_LAW]);
      assert.equal(res.status, 2, `placeholder address rejected: ${bad}`);
      assert.match(res.stderr, /Write the real support email address that you own and read\./);
    }
    assert.equal(readTokens(dir), before);
  });
});

test('refuses a template note (text that starts with "the " and ends with " you choose") and keeps ordinary words', () => {
  withTempRoot((dir) => {
    const before = readTokens(dir);
    for (const note of [
      'the law you choose',
      'The law that you choose',
      'the governing law you choose',
    ]) {
      const res = runFill(dir, ['--email', GOOD_EMAIL, '--law', note]);
      assert.equal(res.status, 2, `template note rejected: ${note}`);
      assert.match(res.stderr, /looks like a template note/);
      assert.match(res.stderr, /Write the real value you choose\./);
    }
    const emailNote = runFill(dir, ['--email', 'the email you choose', '--law', GOOD_LAW]);
    assert.equal(emailNote.status, 2);
    assert.match(emailNote.stderr, /--email looks like a template note/);
    assert.equal(readTokens(dir), before);
    // Ordinary words that are not a template note still pass the guards.
    for (const law of ['Testland', GOOD_LAW, 'the law of the land']) {
      const res = runFill(dir, ['--email', 'support@neondodge.invalid', '--law', law]);
      assert.equal(res.status, 0, `${law}: ${res.stderr}`);
    }
  });
});

test('good run on a temp copy writes both values, prints them and passes the check', () => {
  withTempRoot(
    (dir) => {
      const res = runFill(dir, ['--email', GOOD_EMAIL, '--law', GOOD_LAW]);
      assert.equal(res.status, 0, res.stderr);
      assert.match(res.stdout, /Wrote CONTACT_EMAIL = rigby@neondodge\.invalid/);
      assert.match(res.stdout, /Wrote GOVERNING_LAW = the laws of England and Wales/);
      assert.match(res.stdout, /RELEASE STRING CHECK PASSED/);
      const data = JSON.parse(readTokens(dir));
      assert.equal(data.CONTACT_EMAIL, GOOD_EMAIL);
      assert.equal(data.GOVERNING_LAW, GOOD_LAW);
    },
    {
      dist: {
        'privacy.html': '<p>Contact: rigby@neondodge.invalid. Governing law: the laws of England and Wales.</p>',
        'support.html': '<p>Contact: rigby@neondodge.invalid.</p>',
      },
    },
  );
});

test('keeps every other key, its value and the key order unchanged', () => {
  withTempRoot(
    (dir) => {
      const before = JSON.parse(readTokens(dir));
      const res = runFill(dir, ['--email', GOOD_EMAIL, '--law', GOOD_LAW]);
      assert.equal(res.status, 0, res.stderr);
      const afterText = readTokens(dir);
      const after = JSON.parse(afterText);
      assert.deepEqual(Object.keys(after), Object.keys(before));
      assert.deepEqual(Object.keys(after), ['CONTACT_EMAIL', 'GOVERNING_LAW', 'NOTES', 'EXTRA', 'SUPPORT_URL']);
      assert.equal(after.NOTES, before.NOTES);
      assert.deepEqual(after.EXTRA, before.EXTRA);
      assert.equal(after.SUPPORT_URL, before.SUPPORT_URL);
      assert.equal(afterText, `${JSON.stringify({ ...before, CONTACT_EMAIL: GOOD_EMAIL, GOVERNING_LAW: GOOD_LAW }, null, 2)}\n`);
    },
    { dist: { 'index.html': '<p>no placeholders</p>' } },
  );
});

test('exits non-zero and lists the remaining matches when the check still fails', () => {
  withTempRoot(
    (dir) => {
      const res = runFill(dir, ['--email', GOOD_EMAIL, '--law', GOOD_LAW]);
      assert.equal(res.status, 1);
      assert.match(res.stderr, /RELEASE STRING CHECK FAILED/);
      assert.match(res.stderr, /dist\/app\.js: __neonDodge/);
      assert.match(res.stderr, /still fails on the matches above/);
      const data = JSON.parse(readTokens(dir));
      assert.equal(data.CONTACT_EMAIL, GOOD_EMAIL);
    },
    { dist: { 'app.js': 'const __neonDodge = 1;' } },
  );
});

test('the repo legal-tokens.json still holds empty placeholders on this branch', () => {
  const data = JSON.parse(readFileSync(path.join(ROOT, 'legal-tokens.json'), 'utf8'));
  assert.equal(data.CONTACT_EMAIL, '');
  assert.equal(data.GOVERNING_LAW, '');
});
