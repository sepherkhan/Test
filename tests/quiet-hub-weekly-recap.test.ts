import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { DEV_TOOLS_ENABLED } from '../src/config/flags';
import { mondayWeekKey } from '../src/game/daily';
import { LOCAL_STATS_KEY } from '../src/game/localStats';
import { RUN_HISTORY_KEY } from '../src/game/runHistory';
import { SAVE_VERSION } from '../src/game/save';
import { isWeeklyGoalWeekKey, weeklyGoalWeekKey } from '../src/game/weeklyGoal';
import {
  WEEKLY_RECAP_READ_KEYS,
  buildWeeklyRecap,
  parseWeeklyRecapCrates,
  readWeeklyRecap,
  weeklyRecapText,
} from '../src/game/weeklyRecap';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS = readFileSync(path.join(ROOT, 'src', 'style.css'), 'utf8');
const RECAP_SRC = readFileSync(path.join(ROOT, 'src', 'game', 'weeklyRecap.ts'), 'utf8');
const W1 = '2026-12-14';
const W2 = '2026-12-21';

function entry(level: number, date: string, mode: 'campaign' | 'practice' | 'infinite' | 'daily' = 'campaign', score = 100) {
  return { mode, level, score, date };
}

function recapCssBlock(): string {
  const start = CSS.indexOf('/* PASS L item 10: Quiet Hub weekly recap.');
  expect(start).toBeGreaterThan(-1);
  const end = CSS.indexOf('/* PASS I:', start);
  expect(end).toBeGreaterThan(start);
  return CSS.slice(start, end);
}

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  window.localStorage.clear();
  document.body.innerHTML = '';
});

describe('PASS L item 10 Quiet Hub weekly recap: data and copy', () => {
  it('empty state shows only the empty text (no zero grid) with exact EN/zh copy and SR block', () => {
    const data = buildWeeklyRecap(W1, [], 0);
    expect(data).toMatchObject({ week: W1, runs: 0, runsCapped: false, cratesOpened: 0, bestLevel: null, empty: true });

    const en = weeklyRecapText(data, 'en');
    expect(en.heading).toBe('This week');
    expect(en.empty).toBe('No runs yet this week.');
    expect(en.best).toBe('Best level: none yet');
    expect(en.runs).toBe('Runs: 0');
    expect(en.crates).toBe('Crates opened: 0');
    expect(en.sr).toBe('This week. No runs yet this week.');

    const zh = weeklyRecapText(data, 'zh');
    expect(zh.heading).toBe('本周');
    expect(zh.empty).toBe('本周还没有对局。');
    expect(zh.best).toBe('最高关卡：暂无');
    expect(zh.runs).toBe('对局：0');
    expect(zh.crates).toBe('已开宝箱：0');
    expect(zh.sr).toBe('本周。本周还没有对局。');

    // Missing crate counter also stays hidden on empty.
    const noCrates = buildWeeklyRecap(W1, [], null);
    expect(weeklyRecapText(noCrates, 'en').crates).toBeNull();
    expect(weeklyRecapText(noCrates, 'zh').crates).toBeNull();
  });

  it('mid-week counts, best level and crates row use exact EN/zh copy and SR block', () => {
    const entries = [
      entry(3, '2026-12-14', 'campaign'),
      entry(0, '2026-12-15', 'infinite'),
      entry(7, '2026-12-16', 'practice'),
      entry(99, '2026-12-13', 'campaign'), // Sunday before the Monday boundary
      entry(98, '2026-12-21', 'campaign'), // next week
    ];
    const data = buildWeeklyRecap(W1, entries, 4);
    expect(data).toMatchObject({ week: W1, runs: 3, runsCapped: false, cratesOpened: 4, bestLevel: 7, empty: false });

    expect(weeklyRecapText(data, 'en')).toEqual({
      heading: 'This week',
      runs: 'Runs: 3',
      crates: 'Crates opened: 4',
      best: 'Best level: 7',
      empty: 'No runs yet this week.',
      sr: 'This week. Runs 3. Crates opened 4. Best level 7.',
    });
    expect(weeklyRecapText(data, 'zh')).toEqual({
      heading: '本周',
      runs: '对局：3',
      crates: '已开宝箱：4',
      best: '最高关卡：7',
      empty: '本周还没有对局。',
      sr: '本周。对局 3。已开宝箱 4。最高关卡 7。',
    });
  });

  it('shows none yet best level and omits the crates part when that row is hidden', () => {
    const data = buildWeeklyRecap(W1, [entry(0, '2026-12-15', 'infinite')], null);
    expect(data).toMatchObject({ runs: 1, cratesOpened: null, bestLevel: null, empty: false });
    const en = weeklyRecapText(data, 'en');
    expect(en.best).toBe('Best level: none yet');
    expect(en.crates).toBeNull();
    expect(en.sr).toBe('This week. Runs 1. Best level none yet.');
    const zh = weeklyRecapText(data, 'zh');
    expect(zh.best).toBe('最高关卡：暂无');
    expect(zh.crates).toBeNull();
    expect(zh.sr).toBe('本周。对局 1。最高关卡暂无。');
  });

  it('week rollover resets counts using the Weekly Goal week boundary and keeps history', () => {
    // Weekly Goal week key is the UTC+8 Monday key.
    expect(weeklyGoalWeekKey(Date.UTC(2026, 11, 17, 10, 0, 0))).toBe(W1);
    expect(isWeeklyGoalWeekKey(W1)).toBe(true);
    expect(isWeeklyGoalWeekKey(W2)).toBe(true);
    expect(mondayWeekKey('2026-12-13')).toBe('2026-12-07');
    expect(mondayWeekKey('2026-12-14')).toBe(W1);

    const raw = JSON.stringify([
      entry(4, '2026-12-16', 'campaign'),
      entry(2, '2026-12-15', 'campaign'),
      entry(5, '2026-12-14', 'practice'),
    ]);
    window.localStorage.setItem(RUN_HISTORY_KEY, raw);
    expect(readWeeklyRecap(W1)).toMatchObject({ runs: 3, bestLevel: 5, empty: false });
    expect(readWeeklyRecap(W2)).toMatchObject({ runs: 0, bestLevel: null, empty: true });
    expect(window.localStorage.getItem(RUN_HISTORY_KEY)).toBe(raw);
  });

  it('history at 20 shows 20 or more in EN and zh, including when raw history is longer', () => {
    const entries = Array.from({ length: 25 }, (_, i) => entry(9, i === 0 ? '2026-12-16' : '2026-12-15', 'campaign', 100 + i));
    const data = buildWeeklyRecap(W1, entries, null);
    expect(data).toMatchObject({ runs: 20, runsCapped: true, bestLevel: 9, empty: false });
    expect(weeklyRecapText(data, 'en').runs).toBe('Runs: 20 or more');
    expect(weeklyRecapText(data, 'en').sr).toBe('This week. Runs 20 or more. Best level 9.');
    expect(weeklyRecapText(data, 'zh').runs).toBe('对局：20 或更多');
    expect(weeklyRecapText(data, 'zh').sr).toBe('本周。对局 20 或更多。最高关卡 9。');

    window.localStorage.setItem(RUN_HISTORY_KEY, JSON.stringify(entries));
    expect(readWeeklyRecap(W1)).toMatchObject({ runs: 20, runsCapped: true });
  });

  it('reads an optional crate counter from nd.stats and hides the row when it is missing or invalid', () => {
    expect(WEEKLY_RECAP_READ_KEYS).toEqual({ history: 'nd.st.history', stats: 'nd.stats' });
    expect(parseWeeklyRecapCrates(null)).toBeNull();
    expect(parseWeeklyRecapCrates('')).toBeNull();
    expect(parseWeeklyRecapCrates('not json')).toBeNull();
    expect(parseWeeklyRecapCrates('{}')).toBeNull();
    expect(parseWeeklyRecapCrates('{"runs":5}')).toBeNull();
    expect(parseWeeklyRecapCrates('[]')).toBeNull();
    expect(parseWeeklyRecapCrates('{"cratesOpened":"4"}')).toBeNull();
    expect(parseWeeklyRecapCrates('{"cratesOpened":-1}')).toBeNull();
    expect(parseWeeklyRecapCrates('{"cratesOpened":4}')).toBe(4);
    expect(parseWeeklyRecapCrates('{"cratesOpened":0}')).toBe(0);
    expect(parseWeeklyRecapCrates('{"crates":2}')).toBe(2);

    window.localStorage.setItem(RUN_HISTORY_KEY, JSON.stringify([entry(6, '2026-12-15', 'campaign')]));
    window.localStorage.removeItem(LOCAL_STATS_KEY);
    expect(readWeeklyRecap(W1).cratesOpened).toBeNull();
    window.localStorage.setItem(LOCAL_STATS_KEY, JSON.stringify({ runs: 2, bestScore: 10, bestLevel: 1 }));
    expect(readWeeklyRecap(W1).cratesOpened).toBeNull();
    window.localStorage.setItem(LOCAL_STATS_KEY, JSON.stringify({ cratesOpened: 3 }));
    expect(readWeeklyRecap(W1).cratesOpened).toBe(3);
    expect(weeklyRecapText(readWeeklyRecap(W1), 'en').crates).toBe('Crates opened: 3');
    window.localStorage.setItem(LOCAL_STATS_KEY, '{broken');
    expect(readWeeklyRecap(W1).cratesOpened).toBeNull();
  });
});

describe('PASS L item 10 Quiet Hub weekly recap: static, read-only and safe', () => {
  it('writes no key, adds no nd.recap key, does not change SPARKS or save data', () => {
    const saveRaw = JSON.stringify({ v: 3, best: 1200, sparks: 555, owned: ['ship-starhopper'], stats: { cratesOpened: 9 } });
    const historyRaw = JSON.stringify([entry(2, '2026-12-15', 'campaign')]);
    const statsRaw = JSON.stringify({ runs: 3, cratesOpened: 4 });
    window.localStorage.setItem('neonDodge.save', saveRaw);
    window.localStorage.setItem(RUN_HISTORY_KEY, historyRaw);
    window.localStorage.setItem(LOCAL_STATS_KEY, statsRaw);
    const before = Object.fromEntries(Object.keys(window.localStorage).map((k) => [k, window.localStorage.getItem(k)]));

    const data = readWeeklyRecap(W1);
    weeklyRecapText(data, 'en');
    weeklyRecapText(data, 'zh');
    parseWeeklyRecapCrates(statsRaw);

    const after = Object.fromEntries(Object.keys(window.localStorage).map((k) => [k, window.localStorage.getItem(k)]));
    expect(after).toEqual(before);
    expect(window.localStorage.getItem('nd.recap.week')).toBeNull();
    expect(JSON.parse(window.localStorage.getItem('neonDodge.save')!).sparks).toBe(555);
    // The save's lifetime cratesOpened counter is not nd.stats, so the row still uses nd.stats only.
    expect(RECAP_SRC).not.toContain('nd.recap');
    expect(RECAP_SRC).not.toContain('earnSparks');
    expect(RECAP_SRC).not.toContain('claim');
    expect(SAVE_VERSION).toBe(3);
    expect(DEV_TOOLS_ENABLED).toBe(true);
  });

  it('reuses the Weekly Goal week key and daily Monday helper instead of a second boundary', () => {
    expect(RECAP_SRC).toContain("from './weeklyGoal'");
    expect(RECAP_SRC).toContain('weeklyGoalWeekKey');
    expect(RECAP_SRC).toContain('mondayWeekKey');
    expect(RECAP_SRC).not.toContain('getDay(');
    expect(RECAP_SRC).not.toContain('mondayWeekKeyAt');
  });

  it('markup places the card below the main mode list, hidden by default, with no buttons/live region/animation classes', () => {
    const doc = new DOMParser().parseFromString(HTML, 'text/html');
    const card = doc.getElementById('quiet-recap');
    expect(card).toBeTruthy();
    expect(card!.hasAttribute('hidden')).toBe(true);
    expect(card!.tagName).toBe('ASIDE');
    const modes = doc.querySelector('.mode-cards');
    expect(modes).toBeTruthy();
    expect(modes!.compareDocumentPosition(card!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const visual = card!.querySelector('.quiet-recap__visual');
    expect(visual?.getAttribute('aria-hidden')).toBe('true');
    const sr = card!.querySelector('#quiet-recap-sr');
    expect(sr?.classList.contains('sr-only')).toBe(true);
    expect(sr?.textContent).toBe('This week. No runs yet this week.');
    expect(card!.querySelectorAll('[aria-live], [role], button, a, input').length).toBe(0);
    expect(card!.textContent).not.toMatch(/claim|reward|SPARKS/i);
    expect(card!.querySelector('#quiet-recap-empty')?.textContent).toBe('No runs yet this week.');
    expect(card!.querySelector('#quiet-recap-rows')?.hasAttribute('hidden')).toBe(true);
    expect(card!.querySelector('#quiet-recap-crates')?.hasAttribute('hidden')).toBe(true);
    expect(card!.querySelector('#quiet-recap-title')?.textContent).toBe('This week');
    expect(card!.querySelector('#quiet-recap-runs')?.textContent).toBe('Runs: 0');
    expect(card!.querySelector('#quiet-recap-best')?.textContent).toBe('Best level: none yet');
    expect(card!.className).not.toMatch(/anim|rise|fade|pulse|timer|countdown/i);

    // The card only appears in the Home menu, never inside another screen.
    expect(card!.closest('#screen-menu')).toBeTruthy();
    expect(doc.querySelectorAll('#quiet-recap').length).toBe(1);
  });

  it('CSS keeps the card static with no animation/transitions and no red', () => {
    const block = recapCssBlock();
    expect(block).toMatch(/\.quiet-recap\s*\{[^}]*animation:\s*none\s*!important/);
    expect(block).toMatch(/\.quiet-recap\s*\{[^}]*transition:\s*none\s*!important/);
    expect(block).toContain('.screen.show .menu > .quiet-recap');
    expect(block).toMatch(/\.quiet-recap\s*\{[^}]*text-align:\s*left/);
    expect(block).toContain('calc((12px) * var(--text-scale))');
    expect(block).not.toMatch(/@keyframes|animation-duration|animation-name|transition-duration/);
    expect(block).not.toMatch(/#ff0000|#f00\b|#ef4444|#dc2626|#f43f5e|rgb\(\s*2[0-5]\d\s*,\s*\d+\s*,\s*\d+\s*\)/i);
    const scripts = HTML.match(/<script[\s\S]*?<\/script>/g) ?? [];
    const markup = scripts.reduce((all, s) => all.replace(s, ''), HTML);
    expect(markup).not.toMatch(/id="quiet-recap"[^>]*(animation|rise|fade)/i);
  });
});
