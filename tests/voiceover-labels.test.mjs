import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'src', 'style.css'), 'utf8');
const strings = fs.readFileSync(path.join(root, 'src', 'game', 'strings.ts'), 'utf8');

test('PASS I: canvas hidden, live region, exact labels in source, focus ring, no positive tabindex', () => {
  assert.match(html, /<canvas id="game" aria-hidden="true" role="presentation"><\/canvas>/);
  assert.match(html, /id="sr-live"[^>]*role="status"[^>]*aria-live="polite"/);
  assert.doesNotMatch(html, /tabindex=["']?[1-9]/);
  assert.match(css, /outline:\s*3px solid #35F2FF/);
  for (const label of [
    'Continue: {mode}',
    '继续：{mode}',
    'Today',
    '今日',
    'News',
    '新闻',
    'Calm Play, on',
    '平静模式，开',
    'Text size, {size}',
    '文字大小，{size}',
    'SFX {n}%',
    '音效 {n}%',
    'Topics',
    '目录',
    'Open topic: {name}',
    '打开主题：{name}',
    'Recent runs',
    '最近记录',
    'Clear runs',
    '清除记录',
    'Search skins',
    '搜索皮肤',
    'Open {n} crates',
    '打开 {n} 个宝箱',
    'Odds per crate',
    '每个宝箱的概率',
    'Claim: {n} SPARKS',
    '领取：{n} 火花',
    'Daily Challenge, {n} tries left',
    '每日挑战，剩余 {n} 次',
    'Pause',
    '暂停',
    'Score {n}',
    '分数 {n}',
    'Resume',
    '继续',
    'Restart',
    '重新开始',
    'Level {level}. Score {score}. Best {best}.',
    '第 {level} 关。分数 {score}。最佳 {best}。',
  ]) {
    assert.ok(strings.includes(label), `missing label: ${label}`);
  }
});

test('PASS I: a11y helper adds no storage keys and save version stays 3', () => {
  const a11y = fs.readFileSync(path.join(root, 'src', 'ui', 'a11y.ts'), 'utf8');
  assert.doesNotMatch(a11y, /setItem\(/);
  assert.match(fs.readFileSync(path.join(root, 'src', 'game', 'save.ts'), 'utf8'), /SAVE_VERSION\s*=\s*3/);
  assert.match(fs.readFileSync(path.join(root, 'src', 'config', 'flags.ts'), 'utf8'), /DEV_TOOLS_ENABLED\s*=\s*devToolsSetting/);
});
