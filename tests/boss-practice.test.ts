import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  bossPracticeEntries,
  bossPracticeEntry,
  isPracticeBoss,
  medalCount,
  medalThresholds,
  medalsForTime,
  readBossBestMs,
} from '../src/game/bossPractice';
import { getLevel, MAX_LEVEL } from '../src/game/levels';
import { STRINGS, t } from '../src/game/strings';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS = readFileSync(path.join(ROOT, 'src/style.css'), 'utf8');

describe('boss practice medal rules', () => {
  it('uses the live fight cap and floors FAST/ACE to the whole second', () => {
    expect(medalThresholds(64_000)).toEqual({
      capMs: 64_000,
      clearMs: 64_000,
      fastMs: 48_000,
      aceMs: 35_000,
    });
    expect(medalThresholds(70_000)).toEqual({
      capMs: 70_000,
      clearMs: 70_000,
      fastMs: 52_000,
      aceMs: 38_000,
    });
    expect(medalThresholds(80_000)).toEqual({
      capMs: 80_000,
      clearMs: 80_000,
      fastMs: 60_000,
      aceMs: 44_000,
    });
    expect(medalThresholds(90_000)).toEqual({
      capMs: 90_000,
      clearMs: 90_000,
      fastMs: 67_000,
      aceMs: 49_000,
    });
  });

  it('awards 1/2/3/0 medals at 64,000 / 48,000 / 35,000 / 64,001 ms', () => {
    expect(medalsForTime(64_000, 64_000).map((m) => m.reached)).toEqual([true, false, false]);
    expect(medalsForTime(64_000, 48_000).map((m) => m.reached)).toEqual([true, true, false]);
    expect(medalsForTime(64_000, 35_000).map((m) => m.reached)).toEqual([true, true, true]);
    expect(medalsForTime(64_000, 64_001).map((m) => m.reached)).toEqual([false, false, false]);
    expect(medalCount(medalsForTime(64_000, 64_000))).toBe(1);
    expect(medalCount(medalsForTime(64_000, 48_000))).toBe(2);
    expect(medalCount(medalsForTime(64_000, 35_000))).toBe(3);
    expect(medalCount(medalsForTime(64_000, 64_001))).toBe(0);
  });
});

describe('boss practice entry and best time', () => {
  it('lists only live boss levels with the same cap as the campaign level', () => {
    const entries = bossPracticeEntries();
    expect(entries.map((e) => e.level)).toEqual([40, 50, 60]);
    for (const entry of entries) {
      const def = getLevel(entry.level);
      expect(isPracticeBoss(def)).toBe(true);
      expect(entry.capMs).toBe(def.target * 1000);
      expect(entry.name).toBe(def.gauntlet?.boss);
      expect(entry.bossId).toBe(entries.indexOf(entry) + 1);
    }
    // L75 does not exist live, so no entry is created for it.
    expect(bossPracticeEntry(75)).toBeNull();
    for (let level = 1; level <= MAX_LEVEL; level++) {
      if (level === 40 || level === 50 || level === 60) continue;
      expect(isPracticeBoss(getLevel(level))).toBe(false);
    }
  });

  it('reads an existing best-time key and never creates one', () => {
    window.localStorage.clear();
    expect(readBossBestMs(40)).toBeNull();
    expect(window.localStorage.length).toBe(0);
    window.localStorage.setItem('boss1BestMs', '52000');
    expect(readBossBestMs(40)).toBe(52_000);
    expect(window.localStorage.getItem('boss1BestMs')).toBe('52000');
    expect(window.localStorage.length).toBe(1);
    // Non-boss levels never read or write a best-time key.
    window.localStorage.setItem('boss2BestMs', '61000');
    expect(readBossBestMs(1)).toBeNull();
  });
});

describe('boss practice labels and markup', () => {
  it('has the exact EN and zh practice and medal strings', () => {
    const expected: Array<[string, string, string]> = [
      ['practice.tag', 'PRACTICE', '练习'],
      ['practice.mode', 'PRACTICE MODE', '练习模式'],
      ['practice.medals', 'MEDALS', '奖章'],
      ['medal.clear', 'CLEAR', '通关'],
      ['medal.fast', 'FAST', '快速'],
      ['medal.ace', 'ACE', '王牌'],
      ['practice.best', 'BEST', '最佳'],
      ['practice.noBest', 'NO BEST YET', '暂无最佳'],
      ['practice.time', 'TIME', '用时'],
      ['practice.start', 'START', '开始'],
      ['practice.retry', 'RETRY', '再来一次'],
      ['practice.back', 'BACK', '返回'],
      ['practice.noSparks', 'NO SPARKS', '无火花'],
      ['practice.noStars', 'NO STARS', '无星星'],
      ['practice.timeout', 'TIME OUT', '超时'],
      ['practice.introLine', 'PRACTICE · MEDALS ONLY', '练习 · 仅得奖章'],
      ['practice.targets', 'FAST {fast} s · ACE {ace} s', '快速 {fast} 秒 · 王牌 {ace} 秒'],
      ['practice.resultMedals', 'MEDALS', '奖章'],
      ['practice.noMedal', 'NO MEDAL', '未获奖章'],
      ['practice.hint', 'NO REWARDS. BEST IS FROM CAMPAIGN.', '无奖励。最佳成绩来自闯关。'],
    ];
    for (const [key, en, zh] of expected) {
      expect(t(key, 'en')).toBe(en);
      expect(t(key, 'zh')).toBe(zh);
    }
    expect(Object.keys(STRINGS.en).filter((key) => key.startsWith('practice.') || key.startsWith('medal.'))).toEqual(
      Object.keys(STRINGS.zh).filter((key) => key.startsWith('practice.') || key.startsWith('medal.')),
    );
  });

  it('uses medals, never the word pip, on the practice screens and strings', () => {
    const introStart = HTML.indexOf('id="screen-intro"');
    const clearStart = HTML.indexOf('id="screen-clear"');
    const practiceStart = HTML.indexOf('id="screen-practice-result"');
    const settingsStart = HTML.indexOf('id="screen-settings"');
    expect(introStart).toBeGreaterThan(-1);
    expect(practiceStart).toBeGreaterThan(clearStart);
    expect(settingsStart).toBeGreaterThan(practiceStart);
    const practiceMarkup = HTML.slice(introStart, clearStart) + HTML.slice(practiceStart, settingsStart);
    expect(practiceMarkup.toLowerCase()).not.toContain('pip');
    expect(practiceMarkup).toContain('intro-medals');
    expect(practiceMarkup).toContain('practice-result-medals');
    const practiceStrings = Object.entries(STRINGS.en)
      .concat(Object.entries(STRINGS.zh))
      .filter(([key]) => key.startsWith('practice.') || key.startsWith('medal.'))
      .map(([, value]) => value.toLowerCase());
    expect(practiceStrings.join(' ')).not.toContain('pip');
    // Campaign pips stay in the campaign HUD.
    expect(HTML).toContain('id="campaign-pips"');
    expect(CSS).toContain('.campaign-pips i.is-on');
  });

  it('keeps the practice chip static at 18 px with a 2 px border and uses 140 ms/100 ms medal fills', () => {
    expect(CSS).toMatch(/\.practice-chip\s*\{[^}]*font-size:\s*18px;/);
    expect(CSS).toMatch(/\.practice-chip\s*\{[^}]*border:\s*2px solid/);
    expect(CSS).toContain('animation: practice-medal-fill 140ms');
    expect(CSS).toContain('animation: practice-medal-crossfade 100ms');
    expect(CSS).toContain("data-reduce-motion='true'] .medal-slot.is-on .medal-slot__icon");
  });
});
