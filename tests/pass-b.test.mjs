import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

let levels;
let campaign;
let tempDir;

before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), 'neon-pass-b-'));
  const outLevels = path.join(tempDir, 'levels.mjs');
  const outCampaign = path.join(tempDir, 'campaign.mjs');
  for (const [entry, outfile] of [
    ['src/game/levels.ts', outLevels],
    ['src/game/campaignSave.ts', outCampaign],
  ]) {
    await build({
      entryPoints: [path.resolve(entry)],
      bundle: true,
      format: 'esm',
      platform: 'neutral',
      target: 'es2020',
      outfile,
      logLevel: 'silent',
    });
  }
  levels = await import(pathToFileURL(outLevels).href);
  campaign = await import(pathToFileURL(outCampaign).href);
});

after(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

const pressure = (d) => d.speed / d.interval;
const PROFILE = {
  SG: 'pattern',
  PR: 'pattern',
  WG: 'pattern',
  FS: 'pattern',
  CO: 'pattern',
  ST: 'pattern',
  DG: 'pattern',
  DR: 'pattern',
  DS: 'pattern',
  CC: 'pattern',
  MG: 'mechanic',
  BN: 'mechanic',
  LS: 'mechanic',
  SP: 'mechanic',
  CG: 'mechanic',
  HM: 'mechanic',
  FN: 'mechanic',
  MF: 'mechanic',
  SZ: 'mechanic',
};

test('Pass B: 100-level table extends the old 30 levels without changes', () => {
  assert.equal(levels.MAX_LEVEL, 100);
  assert.equal(levels.MAX_STARS, 300);
  assert.equal(levels.LEVELS_TABLE.length, 100);
  for (let L = 1; L <= 100; L++) {
    const d = levels.getLevel(L);
    assert.equal(d.id, L);
    assert.equal(d.target, 30 + L, `L${L} target`);
  }
  // L1-30 keep the Pass A speed/interval; L15 and L30 now carry the first two bosses.
  assert.deepEqual(
    [1, 10, 18, 20, 25, 30].map((L) => {
      const d = levels.getLevel(L);
      return [d.name, d.speed, d.interval];
    }),
    [
      ['FIRST LIGHT', 320, 1.1],
      ['GAUNTLET I', 455, 0.821],
      ['SPLIT LANE', 625, 0.633],
      ['GAUNTLET II', 675, 0.593],
      ['OVERDRIVE LANE', 820, 0.504],
      ['TWIN TIDE', 1000, 0.46],
    ],
  );
  // L31-59 keep the existing speed/interval formulas; L60 gets the audit interval.
  for (let L = 31; L <= 59; L++) {
    const d = levels.getLevel(L);
    assert.equal(d.speed, levels.speedFormulaFor(L), `L${L} speed formula`);
    assert.equal(d.interval, levels.spawnIntervalFor(L), `L${L} interval formula`);
    assert.equal(d.interval, 0.46, `L${L} interval stays 0.46`);
  }
  assert.equal(levels.getLevel(60).speed, levels.speedFormulaFor(60));
  assert.equal(levels.getLevel(60).interval, 0.55);
  for (let L = 61; L <= 70; L++) {
    const d = levels.getLevel(L);
    assert.equal(d.speed, 1400, `L${L} speed 1400`);
    assert.equal(d.interval, levels.spawnIntervalFor(L), `L${L} interval`);
    assert.equal(d.target, 30 + L, `L${L} target`);
    assert.equal(d.star3Share, 0.87, `L${L} star3 share`);
    assert.equal(d.star3Time, Math.round((0.87 * (30 + L)) * 10) / 10, `L${L} star3 time`);
    assert.equal(d.gold, levels.goldFor(L), `L${L} gold`);
  }
  assert.equal(levels.getLevel(58).laserShare, 0.35);
  assert.equal(levels.getLevel(59).laserMinGap, 1.6);
  assert.equal(levels.getLevel(60).laserShare, 0.45);
  assert.equal(levels.getLevel(60).pairShare, 0.08);
  const lateNames = {
    61: 'TWIN GATES', 62: 'LANE SWAP', 63: 'STAIRCASE', 64: 'CROSS SWEEP', 65: 'NARROW HALL',
    66: 'ECHO', 67: 'SWITCHBACK', 68: 'GATE WARDEN', 69: 'WEAVE', 70: 'FINAL GATE',
  };
  const lateMixes = {
    61: [7, 1, 2], 62: [6, 2, 2], 63: [7, 0, 3], 64: [6, 1, 3], 65: [6, 1, 3],
    66: [5, 2, 3], 67: [5, 2, 3], 68: [5, 1, 4], 69: [5, 1, 4], 70: [48, 12, 40],
  };
  for (const L of Object.keys(lateNames).map(Number)) {
    const d = levels.getLevel(L);
    assert.equal(d.name, lateNames[L], `L${L} name`);
    if (L < 70) {
      assert.deepEqual([d.mix.solo, d.mix.pair, d.mix.laser], lateMixes[L], `L${L} mix`);
      assert.equal(d.mix.per, 10);
    } else {
      assert.equal(d.mix.solo / d.mix.per, 0.48);
      assert.equal(d.mix.pair / d.mix.per, 0.12);
      assert.equal(d.mix.laser / d.mix.per, 0.4);
    }
  }
  assert.equal(levels.star3TimeFor(61), 79.2);
  assert.equal(levels.star3TimeFor(70), 87);
  const names = levels.LEVELS_TABLE.map((d) => d.name);
  assert.equal(new Set(names).size, 100, 'level names are unique');
  assert.equal(levels.getLevel(68).name, 'GATE WARDEN');
});

test('Pass D: Pass B late-level speed is capped and smooth instead of 3,235 at L60', () => {
  const p30 = pressure(levels.getLevel(30));
  const p60 = pressure(levels.getLevel(60));
  assert.equal(levels.getLevel(60).speed, 1400);
  assert.equal(levels.getLevel(60).interval, 0.55);
  assert.ok(levels.getLevel(60).speed <= levels.LEVEL_SPEED_CAP);
  assert.ok(p60 > p30, 'late levels stay harder than L30');
  let prev = p30;
  for (let L = 31; L <= 59; L++) {
    const cur = pressure(levels.getLevel(L));
    assert.ok(cur >= prev, `L${L} pressure must not drop`);
    prev = cur;
  }
  // L60 audit softens its interval from 0.492 to 0.550 while keeping speed 1400.
  assert.ok(pressure(levels.getLevel(60)) < prev);
});

test('Pass B: star goals extend the 0.80-0.88 share and keep old ratios L1-60', () => {
  for (let L = 1; L <= 60; L++) {
    const d = levels.getLevel(L);
    const share = 0.8 + (0.08 * (L - 1)) / 59;
    const per = 100 * d.target + Math.floor(d.target / 4) * Math.round(250 * d.multiplier);
    const gold = Math.round(per * share);
    const silver = Math.round(gold * (131.25 / 178.125));
    assert.equal(d.gold, gold, `L${L} gold`);
    assert.equal(d.silver, silver, `L${L} silver`);
    assert.ok(d.gold < per && d.gold > 0.7 * per, `L${L} gold bound`);
  }
  const expect = [
    [31, 13009, 9586],
    [40, 16670, 12283],
    [50, 21886, 16127],
    [60, 27048, 19930],
  ];
  for (const [L, gold, silver] of expect) {
    const d = levels.getLevel(L);
    assert.equal(d.gold, gold, `L${L} gold`);
    assert.equal(d.silver, silver, `L${L} silver`);
  }
  assert.equal(levels.starShareFor(60), 0.88);
  assert.equal(levels.STAR_GOAL_SHARE_END, 0.88);
  assert.equal(levels.goldFor(60), 27048);
  assert.equal(levels.silverFor(60), 19930);
  assert.equal(levels.starsForScore(60, 27048), 3);
  assert.equal(levels.starsForScore(60, 27047), 2);
});

test('Pass B: one existing code is added per level and never two at once', () => {
  const base = new Set(['SG', 'PR', 'WG']);
  const addedOrder = ['MG', 'BN', 'FS', 'LS', 'SP', 'CO', 'CG', 'ST', 'HM', 'DG', 'DR', 'DS', 'FN', 'MF', 'SZ', 'CC'];
  let prev = base;
  for (let L = 31; L <= 60; L++) {
    const d = levels.getLevel(L);
    const codes = d.allowed.filter((c) => c !== 'GT');
    const mechanics = codes.filter((c) => PROFILE[c] === 'mechanic');
    // No retired mechanics and no unknown codes anywhere.
    for (const c of d.allowed) assert.ok(c === 'GT' || c in PROFILE, `L${L} unknown code ${c}`);
    for (const field of [d.allowed, d.mechanics, d.patterns]) {
      assert.ok(!field.includes('BL') && !field.includes('GW'), `L${L} retired mechanic`);
    }
    assert.deepEqual(new Set(mechanics), new Set(codes.filter((c) => PROFILE[c] === 'mechanic')));
    for (const c of prev) assert.ok(codes.includes(c), `L${L} keeps previous code ${c}`);
    const added = codes.filter((c) => !prev.has(c));
    assert.ok(added.length <= 1, `L${L} adds ${added.length} codes (${added.join(',')})`);
    if (L <= 46) {
      assert.deepEqual(added, [addedOrder[L - 31]], `L${L} adds ${addedOrder[L - 31]}`);
      assert.ok(d.intro, `L${L} has a focus intro for its new code`);
      assert.equal(d.solo ? d.solo.code : addedOrder[L - 31], addedOrder[L - 31], `L${L} introduces the new code`);
      if (d.solo) {
        assert.equal(d.solo.code, addedOrder[L - 31], `L${L} solo uses the new code`);
        assert.ok(d.mechanics.includes(d.solo.code), `L${L} solo code is allowed`);
        assert.ok(['MG', 'BN', 'LS', 'SP', 'CG', 'HM', 'FN', 'MF', 'SZ'].includes(d.solo.code), `L${L} solo code supported by engine`);
      }
    } else {
      assert.equal(added.length, 0, `L${L} adds no new code`);
      assert.equal(d.solo, null, `L${L} no solo window`);
      if (L === 60) {
        assert.ok(d.intro && d.intro.title.startsWith('BOSS:'), `L${L} shows its boss intro`);
      } else if (L === 50) {
        assert.ok(d.intro && d.intro.title.startsWith('GAUNTLET:'), `L${L} shows its gauntlet intro`);
      } else {
        assert.equal(d.intro, null, `L${L} no focus intro`);
      }
    }
    prev = new Set(codes);
  }
  const full = new Set(['SG', 'PR', 'WG', ...addedOrder]);
  for (const L of [46, 47, 50, 59, 60]) {
    const codes = levels.getLevel(L).allowed.filter((c) => c !== 'GT');
    assert.equal(codes.length, full.size, `L${L} full pool size`);
    for (const c of full) assert.ok(codes.includes(c), `L${L} full pool has ${c}`);
  }
});

test('Pass D: bosses exactly at L15, L30, L45, L60 and L75', () => {
  const live = [15, 30, 45, 60, 75];
  const names = { 15: 'PULSE WARDEN', 30: 'TWIN TIDE', 45: 'LOCK CORE', 60: 'ECHO CORE', 75: 'BOUNCE CORE' };
  assert.deepEqual(levels.BOSS_LEVELS, live);
  assert.deepEqual(levels.LEVELS_TABLE.filter((d) => d.bossSlot).map((d) => d.id), live);
  for (const L of live) {
    const d = levels.getLevel(L);
    assert.deepEqual(d.bossSlot, levels.BOSS_SLOTS[L], 'L' + L + ' boss slot');
    assert.equal(d.bossSlot.name, names[L], 'L' + L + ' boss name');
    assert.equal(d.name, names[L], 'L' + L + ' level name matches boss');
  }
  const gauntletIds = levels.LEVELS_TABLE.filter((d) => d.gauntlet).map((d) => d.id);
  assert.deepEqual(gauntletIds, [10, 15, 20, 30, 40, 50]);
  assert.deepEqual(Object.keys(levels.GAUNTLETS).map(Number), [10, 15, 20, 30, 40, 50]);
  for (const L of [10, 20]) assert.equal(levels.getLevel(L).gauntlet.boss, undefined);
  for (const L of [31, 32, 33, 34, 35, 36, 37, 38, 39, 41, 42, 43, 44, 45, 46, 47, 48, 49, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 75]) {
    assert.equal(levels.getLevel(L).gauntlet, null, 'L' + L + ' has no gauntlet');
  }
  assert.equal(levels.getLevel(45).boss3, true, 'L45 is BOSS 03');
  assert.equal(levels.getLevel(60).boss4, true, 'L60 is BOSS 04');
  assert.equal(levels.getLevel(75).boss5, true, 'L75 is BOSS 05');
  // L15 and L30 are boss gauntlets with the first two boss names.
  for (const L of [15, 30]) {
    const d = levels.getLevel(L);
    const g = d.gauntlet;
    assert.equal(g.boss, names[L], 'L' + L + ' boss name');
    assert.ok(d.allowed.includes('GT'));
    assert.equal(g.window, 15, 'L' + L + ' boss window');
    assert.equal(g.calm, 3, 'L' + L + ' boss calm');
    assert.equal(g.start(d.target), d.target - g.window - g.calm);
    assert.ok(g.entries.length >= 9, 'L' + L + ' boss entries');
    assert.equal(g.lastSpawn, g.entries[g.entries.length - 1].t);
    assert.ok(g.lastSpawn <= g.window - 2.2, 'L' + L + ' boss clear margin');
    assert.equal(g.clearBy, g.window);
    const waves = new Set(g.entries.map((e) => e.wave));
    assert.deepEqual([...waves].sort(), [1, 2, 3], 'L' + L + ' boss has 3 waves');
    let prevT = -1;
    for (const e of g.entries) {
      assert.ok(e.t >= prevT, 'L' + L + ' entry times never go back');
      prevT = e.t;
      assert.ok(e.t >= 0 && e.t <= g.window, 'L' + L + ' entry t within window');
      assert.equal(e.code === 'GT', false);
      assert.ok(d.allowed.includes(e.code), 'L' + L + ' boss entry ' + e.code + ' is in the level pool');
      if (e.code === 'MG' && e.gap !== undefined) assert.ok(e.gap >= 230, 'L' + L + ' moving gap');
      if ((e.code === 'WG' || e.code === 'DG' || e.code === 'MF') && e.gaps) {
        for (const gap of e.gaps) assert.ok(gap.gap >= 230, 'L' + L + ' gap width');
      }
      if (e.code === 'CG') {
        assert.ok(e.fixedGap >= 230 && e.closeGap >= 230, 'L' + L + ' collapse gaps');
      }
    }
  }
  // L40 and L50 are normal gauntlets (no boss trigger).
  for (const L of [40, 50]) {
    const d = levels.getLevel(L);
    const g = d.gauntlet;
    assert.equal(g.boss, undefined, 'L' + L + ' is not a boss');
    assert.equal(d.bossSlot, undefined, 'L' + L + ' has no boss slot');
    assert.ok(d.intro && d.intro.title.startsWith('GAUNTLET:'), 'L' + L + ' gauntlet intro');
    assert.ok(d.allowed.includes('GT'));
    assert.equal(g.window >= 20, true, 'L' + L + ' gauntlet window');
    assert.ok(g.calm >= 4, 'L' + L + ' gauntlet calm');
    assert.equal(g.start(d.target), d.target - g.window - g.calm);
    assert.equal(g.start(d.target), levels.GAUNTLETS[L].start(d.target));
    assert.ok(g.entries.length >= 10, 'L' + L + ' gauntlet entries');
    assert.equal(g.lastSpawn, g.entries[g.entries.length - 1].t);
    assert.ok(g.lastSpawn <= g.window - 2.2, 'L' + L + ' gauntlet clear margin');
    assert.equal(g.clearBy, g.window);
    assert.ok(g.speed >= 1200 && g.speed <= 1450, 'L' + L + ' scripted speed');
    const waves = new Set(g.entries.map((e) => e.wave));
    assert.deepEqual([...waves].sort(), [1, 2, 3], 'L' + L + ' gauntlet has 3 waves');
    let prevT = -1;
    for (const e of g.entries) {
      assert.ok(e.t > prevT, 'L' + L + ' entry times increase');
      prevT = e.t;
      assert.ok(e.t >= 0 && e.t <= g.window, 'L' + L + ' entry t within window');
      assert.equal(e.code === 'GT', false);
      assert.ok(d.allowed.includes(e.code), 'L' + L + ' gauntlet entry ' + e.code + ' is in the level pool');
      if (e.code === 'LS') assert.ok(e.warn >= 2.0, 'L' + L + ' laser telegraph >= 2.0s');
      if (e.code === 'MF') assert.ok(e.preview >= 2.0, 'L' + L + ' mirror telegraph >= 2.0s');
      if (e.code === 'MG' && e.gap !== undefined) assert.ok(e.gap >= 300, 'L' + L + ' moving gap');
      if (e.code === 'WG' || e.code === 'DG' || e.code === 'MF') {
        for (const gap of e.gaps) assert.ok(gap.gap >= 280, 'L' + L + ' gap width');
      }
      if (e.code === 'CG') {
        assert.ok(e.fixedGap >= 280 && e.closeGap >= 260, 'L' + L + ' collapse gaps');
      }
    }
    assert.ok(g.entries.some((e) => e.code === 'LS' && e.warn >= 2.0) || g.entries.some((e) => e.code === 'MF' && e.preview >= 2.0));
  }
  // Regular gauntlets stay as shipped.
  assert.equal(levels.getLevel(10).gauntlet.window, 12);
  assert.equal(levels.getLevel(20).gauntlet.window, 12);
});

test('Pass B: old saves keep working and the campaign accepts levels 31-100', () => {
  const old = campaign.sanitizeCampaign({
    version: 1,
    levels: {
      '1': { cleared: true, stars: 3, best: 7300 },
      '30': { cleared: true, stars: 2, best: 12000 },
    },
    unlockedCosmetics: ['theme:emberdusk'],
    achievements: { first_light: { at: 1000, date: '2026-12-01' } },
    daily: ['2026-12-01'],
  });
  assert.equal(old.levels['1'].stars, 3);
  assert.equal(old.levels['30'].stars, 2);
  assert.equal(old.levels['31'], undefined);
  const oldSummary = campaign.summarizeCampaign(old);
  assert.equal(oldSummary.cleared, 2);
  assert.equal(oldSummary.stars, 5);
  assert.equal(oldSummary.percent, Math.round((5 / 300) * 100));

  const next = campaign.sanitizeCampaign({
    ...old,
    levels: {
      ...old.levels,
      '31': { cleared: true, stars: 3, best: 13500 },
      '40': { cleared: true, stars: 2, best: 17500 },
      '60': { cleared: true, stars: 3, best: 28500 },
      '61': { cleared: true, stars: 3, best: 99999 },
      '0': { cleared: true, stars: 3, best: 1 },
      x: { cleared: true, stars: 3, best: 1 },
    },
  });
  assert.equal(next.levels['31'].stars, 3);
  assert.equal(next.levels['40'].stars, 2);
  assert.equal(next.levels['60'].stars, 3);
  assert.equal(next.levels['61'].stars, 3);
  assert.equal(next.levels['0'], undefined);
  assert.equal(next.levels.x, undefined);
  assert.equal(next.unlockedCosmetics[0], 'theme:emberdusk');
  assert.equal(next.achievements.first_light.date, '2026-12-01');
  const merged = campaign.mergeCampaign(old, next);
  assert.equal(merged.levels['1'].stars, 3);
  assert.equal(merged.levels['31'].stars, 3);
  assert.equal(merged.levels['60'].stars, 3);
  const oldFull = campaign.emptyCampaign();
  for (let i = 1; i <= 60; i++) oldFull.levels[String(i)] = { cleared: true, stars: 3, best: 1000 + i };
  const oldFullSummary = campaign.summarizeCampaign(oldFull);
  assert.equal(oldFullSummary.cleared, 60);
  assert.equal(oldFullSummary.stars, 180);
  assert.equal(oldFullSummary.percent, Math.round((180 / 300) * 100));
  assert.equal(levels.isLevelOpen(61, campaign.clearedLevelSet(oldFull)), false, 'old save starts L61 locked');
  assert.equal(levels.nextLevelFor(campaign.clearedLevelSet(oldFull)), null);
  const seventy = campaign.emptyCampaign();
  for (let i = 1; i <= 70; i++) seventy.levels[String(i)] = { cleared: true, stars: 3, best: 1000 + i };
  seventy.lateUnlocked = true;
  const seventySum = campaign.summarizeCampaign(seventy);
  assert.equal(seventySum.cleared, 70);
  assert.equal(seventySum.stars, 210);
  assert.equal(seventySum.percent, Math.round((210 / 300) * 100));
  assert.equal(levels.isLevelOpen(71, campaign.clearedLevelSet(seventy), true), true, 'cleared L70 opens L71');
  assert.equal(levels.nextLevelFor(campaign.clearedLevelSet(seventy), true), 71);
  const full = campaign.emptyCampaign();
  for (let i = 1; i <= 100; i++) full.levels[String(i)] = { cleared: true, stars: 3, best: 1000 + i };
  const sum = campaign.summarizeCampaign(full);
  assert.equal(sum.cleared, 100);
  assert.equal(sum.stars, 300);
  assert.equal(sum.percent, 100);
  assert.equal(campaign.clearedLevelSet(full).size, 100);
  assert.equal(levels.nextLevelFor(campaign.clearedLevelSet(full), true), null);
  const fiftyNine = new Set();
  for (let i = 1; i <= 59; i++) fiftyNine.add(i);
  assert.equal(levels.nextLevelFor(fiftyNine), 60);
});
