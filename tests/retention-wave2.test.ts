import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AudioEngine } from '../src/game/audio';
import { CRATES, CRATE_SKIN_ROWS, CRATE_UNLOCK_LEVELS } from '../src/game/crates';
import { CUE_TONES, NEW_CUES, SPARK_CHIME } from '../src/game/cues';
import type { BoardRow, BoardSnapshot } from '../src/game/leaderboard';
import { goldFor, goldValueFor, silverFor } from '../src/game/levels';
import {
  collectionLeft,
  collectionTotalLeftLine,
  clearUnlockLine,
  crateLeftLine,
  cutRivalName,
  nearWinLine,
  rivalLine,
  sparkChimeApplies,
} from '../src/game/retention';
import { showNearWinLine } from '../src/ui/retention';

const read = (...parts: string[]): string => readFileSync(resolve(process.cwd(), ...parts), 'utf8');
const html = read('index.html');

function row(username: string, score: number, rank?: number): BoardRow {
  return { id: `${username}-${score}`, username, score, level: 1, createdAt: 1, rank };
}

function remoteSnapshot(
  rows: BoardRow[],
  myName: string,
  myScore: number,
  myRank: number,
): BoardSnapshot {
  return {
    filter: 'all',
    source: 'remote',
    rows,
    poolSize: rows.length,
    me: { name: myName, score: myScore, rank: myRank, next: null },
  };
}

describe('retention wave 2: SPARKS chime', () => {
  it('uses a soft two-note sine chime, one at a time, only after a positive earn save', () => {
    const recipe = CUE_TONES['spark-chime'];
    expect(NEW_CUES).toContain('spark-chime');
    expect(recipe).toHaveLength(2);
    expect(recipe[0]).toMatchObject({ f: 523, type: 'sine', d: 0.18, v: 0.04 });
    expect(recipe[1]).toMatchObject({ f: 659, type: 'sine', d: 0.18, v: 0.04, delay: 0.12 });
    expect(SPARK_CHIME.overlapMs).toBe(60);
    expect(SPARK_CHIME.durationMs * 2 - SPARK_CHIME.overlapMs).toBeLessThanOrEqual(SPARK_CHIME.maxDurationMs);
    expect(SPARK_CHIME.maxDurationMs).toBe(420);
    expect(SPARK_CHIME.peakGain).toBeCloseTo(SPARK_CHIME.clickGain * 0.4);

    const audio = new AudioEngine();
    try {
      audio.debugResetStats();
      audio.play('spark-chime');
      audio.play('spark-chime');
      expect(audio.debugStats().played).toBe(1);
      expect(audio.debugStats().lastCue).toBe('spark-chime');
    } finally {
      audio.destroy();
    }

    const muted = new AudioEngine();
    try {
      muted.setEnabled(false);
      muted.play('spark-chime');
      expect(muted.debugStats().played).toBe(0);
    } finally {
      muted.destroy();
    }

    expect(sparkChimeApplies(100, 120, 'earn')).toBe(true);
    expect(sparkChimeApplies(100, 100, 'earn')).toBe(false);
    expect(sparkChimeApplies(120, 100, 'earn')).toBe(false);
    for (const reason of ['spend', 'load', 'migration', 'dev', 'other'] as const) {
      expect(sparkChimeApplies(100, 200, reason)).toBe(false);
    }
  });
});

describe('retention wave 2: rival line', () => {
  it('shows passed, ahead and #1 lines from previous/new snapshots, with 12-char names and no tie/offline line', () => {
    const longName = 'ABCDEFGHIJKLMNOP';
    expect(cutRivalName(longName)).toBe('ABCDEFGHIJKL');

    const previous = remoteSnapshot(
      [row('Leader', 1200, 1), row(longName, 1000, 2), row('Me', 900, 3)],
      'Me',
      900,
      3,
    );
    const nextPassed = remoteSnapshot(
      [row('Leader', 1200, 1), row('Me', 1050, 2), row(longName, 1000, 3)],
      'Me',
      1050,
      2,
    );
    expect(rivalLine(previous, nextPassed)).toEqual({
      en: 'You passed ABCDEFGHIJKL',
      zh: '你超过了 ABCDEFGHIJKL',
    });

    const nextAhead = remoteSnapshot(
      [row('Leader', 1200, 1), row('Me', 900, 3), row('Other', 800, 4)],
      'Me',
      900,
      3,
    );
    expect(rivalLine(previous, nextAhead)).toEqual({
      en: 'Leader is 300 ahead',
      zh: 'Leader 领先 300 分',
    });

    const nextFirst = remoteSnapshot([row('Me', 1300, 1), row('Leader', 1200, 2)], 'Me', 1300, 1);
    expect(rivalLine(previous, nextFirst)).toEqual({
      en: 'You are #1 this season.',
      zh: '你是本赛季第 1 名。',
    });

    const tied = remoteSnapshot([row('Leader', 900, 1), row('Me', 900, 2)], 'Me', 900, 2);
    expect(rivalLine(previous, tied)).toBeNull();
    expect(rivalLine(previous, null, true)).toBeNull();
    expect(rivalLine(null, nextPassed)).toBeNull();
    expect(rivalLine(previous, { ...nextPassed, source: 'local' })).toBeNull();
  });
});

describe('retention wave 2: near-win line for 1 and 2 stars', () => {
  it('uses the static SO CLOSE block for one-hit star gaps and a 0-2.0 s time miss, never on quit', () => {
    const onePoint = nearWinLine({
      level: 5,
      stars: 1,
      score: silverFor(5) - 1,
      time: 35,
      target: 35,
    });
    expect(onePoint).toEqual({
      en: 'SO CLOSE! 1 point from 2 stars',
      zh: '就差一点！还差 1 分到二星',
    });

    const oneHit = nearWinLine({
      level: 5,
      stars: 1,
      score: silverFor(5) - goldValueFor(5),
      time: 35,
      target: 35,
    });
    expect(oneHit?.en).toContain('SO CLOSE!');
    expect(oneHit?.zh).toContain('就差一点！');
    expect(
      nearWinLine({
        level: 5,
        stars: 1,
        score: silverFor(5) - goldValueFor(5) - 1,
        time: 35,
        target: 35,
      }),
    ).toBeNull();

    const twoStarGap = nearWinLine({
      level: 5,
      stars: 2,
      score: goldFor(5) - 1,
      time: 35,
      target: 35,
    });
    expect(twoStarGap?.en).toContain('from 3 stars');
    expect(twoStarGap?.zh).toContain('三星');

    const nearTime = nearWinLine({ level: 5, stars: 0, score: 100, time: 33, target: 35 });
    expect(nearTime).toEqual({
      en: 'SO CLOSE! 2 s from 1 star',
      zh: '就差一点！还差 2 秒到一星',
    });
    expect(nearWinLine({ level: 5, stars: 0, score: 100, time: 32.99, target: 35 })).toBeNull();
    expect(nearWinLine({ level: 5, stars: 0, score: 100, time: 35, target: 35 })).toBeNull();
    expect(
      nearWinLine({ level: 5, stars: 0, score: 100, time: 33, target: 35, quit: true }),
    ).toBeNull();

    document.body.innerHTML = '<p id="clear-near" hidden></p><p id="fail-near" hidden></p>';
    showNearWinLine('clear-near', {
      level: 5,
      stars: 1,
      score: silverFor(5) - 1,
      time: 35,
      target: 35,
    });
    const clear = document.getElementById('clear-near') as HTMLElement;
    expect(clear.hidden).toBe(false);
    expect(clear.querySelector('.retention-line__en')?.textContent).toContain('SO CLOSE!');
    expect(clear.querySelector('.retention-line__zh')?.getAttribute('lang')).toBe('zh-CN');
  });
});

describe('retention wave 2: collection left to finish', () => {
  it('computes per-crate counts and total skin count on open, with no Secret name', () => {
    const crate = 'animal';
    const rows = CRATE_SKIN_ROWS.filter((item) => item.crate === crate);
    const lastThree = new Set(rows.slice(-3).map((item) => item.id));
    const counts = collectionLeft(lastThree);
    expect(counts.total).toBe(CRATE_SKIN_ROWS.length);
    expect(counts.owned).toBe(3);
    expect(counts.left).toBe(CRATE_SKIN_ROWS.length - 3);
    const animal = counts.crates.find((entry) => entry.id === crate);
    expect(animal).toMatchObject({ total: 10, owned: 3, left: 7 });

    expect(crateLeftLine(3)).toEqual({ en: '3 left', zh: '还差 3 个' });
    expect(collectionTotalLeftLine(1)).toEqual({ en: '1 skin left', zh: '全部图鉴还差 1 个' });
    expect(crateLeftLine(0)).toBeNull();
    expect(collectionTotalLeftLine(0)).toBeNull();
    expect(crateLeftLine(3)?.en).not.toContain(rows[rows.length - 1].name);
    expect(html).toContain('id="collection-left"');
    expect(read('src', 'ui', 'collection.ts')).toContain('this.updateLeft();');
  });
});

describe('retention wave 2: crate unlock line', () => {
  it('shows unlock, next and all-unlocked lines from the live table, never on a replay', () => {
    expect(Object.keys(CRATE_UNLOCK_LEVELS).sort()).toEqual(CRATES.map((crate) => crate.id).sort());
    expect(CRATE_UNLOCK_LEVELS.animal).toBe(5);
    expect(clearUnlockLine(1, true)).toEqual({
      en: 'Next: new crate at L5',
      zh: '下一个新宝箱：第 5 关',
    });
    expect(clearUnlockLine(5, true)).toEqual({
      en: 'New crate unlocked: ANIMAL',
      zh: '新宝箱已解锁：ANIMAL',
    });
    expect(clearUnlockLine(5, false)).toBeNull();
    expect(clearUnlockLine(60, true)).toEqual({
      en: 'New crate unlocked: PICKLEBALL',
      zh: '新宝箱已解锁：PICKLEBALL',
    });
    expect(clearUnlockLine(61, true)).toEqual({
      en: 'Next: new crate at L65',
      zh: '下一个新宝箱：第 65 关',
    });
    expect(clearUnlockLine(65, true)).toEqual({
      en: 'New crate unlocked: GARDEN',
      zh: '新宝箱已解锁：GARDEN',
    });
    expect(clearUnlockLine(70, true)).toEqual({
      en: 'New crate unlocked: WEATHER',
      zh: '新宝箱已解锁：WEATHER',
    });
    expect(html).toContain('id="clear-crate-unlock"');
  });
});
