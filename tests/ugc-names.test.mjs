import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BLOCKED,
  DEFAULT_NAME,
  LEET,
  NAME_MAX,
  NAME_MIN,
  RESERVED,
  countCodePoints,
  foldName,
  isValidName,
  safeDisplayName,
  stripBadChars,
  validateName,
} from '../hosting/leaderboard-rules.js';

test('UGC name rule exports constants and exact lists', () => {
  assert.equal(NAME_MAX, 12);
  assert.equal(NAME_MIN, 1);
  assert.equal(DEFAULT_NAME, 'Player');
  assert.deepEqual(LEET, {
    '0': 'o',
    '1': 'i',
    '3': 'e',
    '4': 'a',
    '5': 's',
    '7': 't',
    '8': 'b',
    '@': 'a',
    '$': 's',
    '!': 'i',
  });
  for (const word of [
    'admin',
    'administrator',
    'system',
    'staff',
    'neon',
    'dev',
    'developer',
    'mod',
    'moderator',
    'support',
    'help',
    'official',
    'rigby',
    'rigbyplayz',
    'owner',
    'root',
    'null',
    'undefined',
    'player',
    'anonymous',
    'ghost',
    'bot',
    '官方',
    '管理员',
    '管理',
    '系统',
    '客服',
    '开发者',
    '工作人员',
  ]) {
    assert.ok(RESERVED.includes(word), `RESERVED contains ${word}`);
  }
  for (const word of [
    'fuck',
    'shit',
    'bitch',
    'cunt',
    'dick',
    'cock',
    'pussy',
    'asshole',
    'slut',
    'whore',
    'nigger',
    'faggot',
    'retard',
    'rape',
    'nazi',
    'porn',
    'sex',
    'hitler',
    '傻逼',
    '煞笔',
    '操你',
    '草泥马',
    '妈的',
    '婊子',
    '贱人',
    '去死',
    '色情',
    '裸聊',
  ]) {
    assert.ok(BLOCKED.includes(word), `BLOCKED contains ${word}`);
  }
});

test('UGC name rule: empty, trailing space and 12/13 code point limits', () => {
  assert.deepEqual(validateName(''), { ok: false, cleaned: '', code: 'empty' });
  assert.deepEqual(validateName('   '), { ok: false, cleaned: '', code: 'empty' });
  assert.deepEqual(validateName(null), { ok: false, cleaned: '', code: 'empty' });
  assert.deepEqual(validateName(123), { ok: false, cleaned: '', code: 'empty' });
  assert.equal(countCodePoints('😀'), 1);
  assert.equal(countCodePoints('小笼包'), 3);

  const twelve = 'ABCDEFGHIJKL';
  assert.equal(validateName(twelve).ok, true);
  assert.equal(validateName(twelve).cleaned, twelve);
  assert.equal(isValidName(twelve), true);
  assert.equal(validateName(twelve + 'M').code, 'too_long');
  assert.equal(validateName('一二三四五六七八九十甲乙').ok, true); // 12 CJK chars
  assert.equal(validateName('一二三四五六七八九十甲乙丙').code, 'too_long'); // 13 CJK chars
  assert.equal(countCodePoints('一二三四五六七八九十甲乙'), 12);

  // Trailing spaces are trimmed before validation.
  assert.deepEqual(validateName('  Alice  '), { ok: true, cleaned: 'Alice', code: 'ok' });
  assert.equal(validateName('小笼包_01').ok, true);
});

test('UGC name rule: allowed characters and NFKC', () => {
  assert.equal(validateName('bad name').code, 'bad_char');
  assert.equal(validateName('bad-name').code, 'bad_char');
  assert.equal(validateName('bad!name').code, 'bad_char');
  assert.equal(validateName('emoji😀').code, 'bad_char');
  assert.equal(validateName('ＡＬＩＣＥ').cleaned, 'ALICE'); // NFKC fullwidth -> ASCII
});

test('UGC name rule: controls, zero-width and trailing space cleaning', () => {
  assert.equal(stripBadChars('Al\u0000ice'), 'Alice');
  assert.equal(stripBadChars('Al\u001fice'), 'Alice');
  assert.equal(stripBadChars('Al\u007fice'), 'Alice');
  assert.equal(stripBadChars('Al\u200Bice'), 'Alice');
  assert.equal(stripBadChars('Al\u200C\u200D\u200E\u200Fice'), 'Alice');
  assert.equal(stripBadChars('Al\u2060ice'), 'Alice');
  assert.equal(stripBadChars('Al\uFEFFice'), 'Alice');
  assert.equal(stripBadChars('  Alice  '), 'Alice');
  assert.equal(stripBadChars(null), '');
  assert.equal(stripBadChars(42), '');
  assert.deepEqual(validateName(' Al\u200Bice '), { ok: true, cleaned: 'Alice', code: 'ok' });
  // Zero-width chars are removed, not counted against the 12 code point limit.
  assert.equal(countCodePoints('A\u200B\u200B\u200B'), 4);
  assert.equal(validateName('Al\u200B\u200Bice').ok, true);
});

test('UGC name rule: leet folding, repeats and blocked/reserved hits', () => {
  assert.equal(foldName('F_U_C_K'), 'fuck');
  assert.equal(foldName('Rude_1'), 'rudei');
  assert.equal(foldName('Sh1t'), 'shit');
  assert.equal(foldName('haaappy'), 'haappy');
  assert.equal(foldName('AaAa'), 'aa');

  assert.equal(validateName('sh1t').code, 'blocked');
  assert.equal(validateName('F_U_C_K').code, 'blocked');
  assert.equal(validateName('fuuuck').code, 'blocked'); // after removing the 2nd repeated letter
  assert.equal(validateName('n1gg3r').code, 'blocked');
  assert.equal(validateName('f4gg0t').code, 'blocked');
  assert.equal(validateName('傻逼').code, 'blocked');
  assert.equal(validateName('fuck').code, 'blocked');
  assert.equal(validateName('fuuuuuck').code, 'blocked');
  assert.equal(validateName('fuk').ok, true);

  assert.equal(validateName('admin').code, 'blocked');
  assert.equal(validateName('Adm1n').code, 'blocked');
  assert.equal(validateName('mod').code, 'blocked');
  assert.equal(validateName('moderator').code, 'blocked');
  assert.equal(validateName('rigby').code, 'blocked');
  assert.equal(validateName('R1gbyPlayz').code, 'blocked');
  assert.equal(validateName('player').code, 'blocked');
  // The exact default name is allowed even though the folded word is reserved.
  assert.deepEqual(validateName('Player'), { ok: true, cleaned: 'Player', code: 'ok' });
  assert.equal(validateName('bot').code, 'blocked');
  assert.equal(validateName('官方').code, 'blocked');
  assert.equal(validateName('管理员').code, 'blocked');
  assert.equal(validateName('NeonRider').code, 'blocked');
});

test('safeDisplayName never returns a raw invalid name', () => {
  assert.equal(safeDisplayName('  Alice  '), 'Alice');
  assert.equal(safeDisplayName('小笼包_01'), '小笼包_01');
  assert.equal(safeDisplayName('fuck'), 'Player');
  assert.equal(safeDisplayName('f_u_c_k'), 'Player');
  assert.equal(safeDisplayName('admin'), 'Player');
  assert.equal(safeDisplayName('bad-name'), 'Player');
  assert.equal(safeDisplayName('bad name'), 'Player');
  assert.equal(safeDisplayName('张'.repeat(13)), 'Player');
  assert.equal(safeDisplayName(''), 'Player');
  assert.equal(safeDisplayName(null), 'Player');
});
