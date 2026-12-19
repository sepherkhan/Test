import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'src', 'style.css'), 'utf8');
const strings = fs.readFileSync(path.join(root, 'src', 'game', 'strings.ts'), 'utf8');
const summary = fs.readFileSync(path.join(root, 'src', 'ui', 'endSummary.ts'), 'utf8');
const save = fs.readFileSync(path.join(root, 'src', 'game', 'save.ts'), 'utf8');
const flags = fs.readFileSync(path.join(root, 'src', 'config', 'flags.ts'), 'utf8');

test('PASS J: exact EN and zh end-summary templates exist with mode, level and new-best forms', () => {
  for (const text of [
    "'vo.endSummaryWithLevel': '{mode}. Level {level}. Score {score}. Best {best}.',",
    "'vo.endSummaryNoLevel': '{mode}. Score {score}. Best {best}.',",
    "'vo.endSummaryNewBest': ' New best.',",
    "'vo.endSummaryWithLevel': '{mode}。第 {level} 关。分数 {score}。最佳 {best}。',",
    "'vo.endSummaryNoLevel': '{mode}。分数 {score}。最佳 {best}。',",
    "'vo.endSummaryNewBest': '新最佳成绩。',",
  ]) {
    assert.ok(strings.includes(text), `missing template: ${text}`);
  }
});

test('PASS J: toggle is in Sound group, default off, bilingual, with no storage key', () => {
  const sound = html.indexOf('data-group="sound"');
  const calm = html.indexOf('data-group="calm"');
  const toggle = html.indexOf('id="set-end-summary"');
  assert.ok(sound > -1 && toggle > sound && toggle < calm);
  const tag = html.slice(html.lastIndexOf('<input', toggle), html.indexOf('>', toggle) + 1);
  assert.doesNotMatch(tag, /\bchecked\b/);
  assert.match(tag, /type="checkbox"/);
  assert.match(html, /data-i18n="set\.endSummary"/);
  assert.match(html, /data-i18n-aria="set\.endSummary"/);
  for (const label of ["'set.endSummary': 'Spoken end summary'", "'set.endSummary': '朗读结算'", "'set.endSummary.desc': 'Speaks one short result line when a run ends.'", "'set.endSummary.desc': '每局结束时朗读一句结算摘要。'"]) {
    assert.ok(strings.includes(label), `missing toggle label: ${label}`);
  }
  assert.doesNotMatch(summary, /localStorage|sessionStorage|readString|writeString|STORAGE_KEYS/);
});

test('PASS J: one polite region, cleared-then-rAF announce, in-memory run id, no timers/audio/alert', () => {
  assert.match(html, /id="sr-live"[^>]*role="status"[^>]*aria-live="polite"/);
  assert.match(summary, /export function presentEndSummary/);
  assert.match(summary, /summaryAnnouncedForRun/);
  assert.match(summary, /clearAnnouncement\(\)/);
  assert.match(summary, /requestAnimationFrame\(cb\)/);
  assert.doesNotMatch(summary, /setTimeout|setInterval|role="alert"|new Audio|audio\.|play\(/);
  assert.match(css, /#screen-over \.card--over\.has-run-end > #over-title/);
  assert.match(css, /#screen-clear \.card--clear\.has-run-end > #clear-level/);
  assert.match(css, /#screen-fail \.card--fail\.has-run-end > h2/);
});

test('PASS J: save version stays 3 and dev tools stay build-switched', () => {
  assert.match(save, /SAVE_VERSION\s*=\s*3/);
  assert.match(flags, /DEV_TOOLS_ENABLED\s*=\s*devToolsSetting/);
});
