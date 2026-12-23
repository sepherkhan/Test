import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const UI_FILES = [
  'src/game/strings.ts',
  'src/game/uiStrings.ts',
  'src/game/modes.ts',
  'src/game/badges.ts',
  'src/game/runEnd.ts',
  'src/i18n.ts',
  'src/ui/quickMatch.ts',
  'src/ui/endSummary.ts',
  'src/share/shareStrings.ts',
  'src/share/resultImage.ts',
  'index.html',
];

function read(rel) {
  return readFileSync(path.join(ROOT, rel), 'utf8');
}

test('Chinese UI labels never bring back a duplicate name for the same thing', () => {
  const banned = [
    ['无尽', 'Infinite mode is 无限模式 everywhere'],
    ['再战一局', 'Rematch is 再来一局 everywhere'],
    ['解除屏蔽', 'Unblock is 取消屏蔽 everywhere'],
    ['已屏蔽玩家', 'The blocked list is 已屏蔽昵称'],
    ['没有已屏蔽的玩家', 'The empty blocked list is 没有已屏蔽的昵称。'],
    ['胜利', 'Win is 获胜 everywhere'],
    ['柔和特效', 'Calm softer effects is 柔和效果 everywhere'],
  ];
  for (const file of UI_FILES) {
    const text = read(file);
    for (const [word, why] of banned) {
      assert.ok(!text.includes(word), `${file} must not contain "${word}". ${why}.`);
    }
  }
});

test('duel mode name is 好友对战; short 对战 stays only for versus text and descriptions', () => {
  const ui = read('src/game/uiStrings.ts');
  const modes = read('src/game/modes.ts');
  assert.match(modes, /duel: Object\.freeze\(\{ en: 'DUEL A FRIEND', zh: '好友对战' \}\)/);
  assert.ok(ui.includes("['DUEL A FRIEND', '好友对战']"), 'menu mode card names the duel mode 好友对战');
  assert.ok(ui.includes("['Duel a friend', '好友对战']"), 'aria text for the duel mode is 好友对战');
  assert.ok(ui.includes("['zhfix.duelAria', 'Duel', '好友对战']"), 'Duel aria name is 好友对战');
  assert.ok(ui.includes("['VS', '对战']"), 'VS keeps the short 对战');
  assert.ok(ui.includes("['Duel actions', '对战操作']"), 'duel action descriptions keep the short 对战');
});

test('the soft currency is 火花 and no SPARKS text says 星星', () => {
  const files = ['src/game/strings.ts', 'src/game/uiStrings.ts', 'index.html'];
  for (const file of files) {
    for (const line of read(file).split('\n')) {
      if (/sparks?/i.test(line) && line.includes('星星')) {
        assert.fail(`${file} must not call SPARKS "星星": ${line.trim().slice(0, 160)}`);
      }
    }
  }
  const ui = read('src/game/uiStrings.ts');
  assert.ok(ui.includes("['SPARKS', '火花']"), 'the SPARKS label is 火花');
});

test('campaign stars stay 星星 and are not renamed to 火花', () => {
  assert.match(read('src/share/shareStrings.ts'), /'share\.stars': '星星'/);
  assert.match(read('src/game/badges.ts'), /labelZh: '战役与星星'/);
});
