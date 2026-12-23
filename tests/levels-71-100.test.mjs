import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

let levels;
let strings;
let campaign;
let tempDir;

before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), 'neon-levels-71-100-'));
  const outputs = [
    ['src/game/levels.ts', 'levels.mjs'],
    ['src/game/strings.ts', 'strings.mjs'],
    ['src/game/campaignSave.ts', 'campaign.mjs'],
  ];
  for (const [entry, name] of outputs) {
    await build({
      entryPoints: [path.resolve(entry)],
      bundle: true,
      format: 'esm',
      platform: 'neutral',
      target: 'es2020',
      outfile: path.join(tempDir, name),
      logLevel: 'silent',
    });
  }
  levels = await import(pathToFileURL(path.join(tempDir, 'levels.mjs')).href);
  strings = await import(pathToFileURL(path.join(tempDir, 'strings.mjs')).href);
  campaign = await import(pathToFileURL(path.join(tempDir, 'campaign.mjs')).href);
});

after(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

test('levels 71-100 extend the table with the gentler curve and capped speed', () => {
  assert.equal(levels.MAX_LEVEL, 100);
  assert.equal(levels.MAX_STARS, 300);
  assert.equal(levels.LEVELS_TABLE.length, 100);
  assert.equal(levels.GENTLE_LEVEL_START, 71);
  assert.equal(levels.LEVEL_SPEED_CAP, 1400);
  assert.equal(levels.GENTLE_INTERVAL_START, 0.5);
  assert.equal(levels.GENTLE_INTERVAL_STEP, 0.0012);
  assert.equal(levels.GENTLE_INTERVALS.length, 30);

  let prevInterval = levels.getLevel(70).interval;
  assert.equal(prevInterval, 0.5);
  let prevPressure = levels.getLevel(70).speed / prevInterval;
  for (let L = 71; L <= 100; L++) {
    const d = levels.getLevel(L);
    assert.equal(d.id, L);
    assert.equal(d.target, 30 + L, `L${L} target`);
    assert.equal(d.speed, 1400, `L${L} speed`);
    assert.ok(d.speed <= levels.LEVEL_SPEED_CAP, `L${L} speed cap`);
    const expectedInterval = Math.round((0.5 - 0.0012 * (L - 70)) * 10000) / 10000;
    assert.equal(d.interval, expectedInterval, `L${L} interval`);
    assert.equal(d.interval, levels.spawnIntervalFor(L), `L${L} interval helper`);
    assert.equal(d.interval, levels.GENTLE_INTERVALS[L - 71], `L${L} gentle table`);
    assert.ok(d.interval >= 0.46, `L${L} interval floor`);
    assert.ok(d.interval < prevInterval, `L${L} interval drops gently`);
    assert.ok(prevInterval - d.interval <= 0.0013, `L${L} step is gentler than 61-70`);
    const pressure = d.speed / d.interval;
    assert.ok(pressure > prevPressure, `L${L} pressure rises`);
    prevInterval = d.interval;
    prevPressure = pressure;
    assert.equal(d.star3Share, 0.87, `L${L} star3 share`);
    assert.equal(d.star3Time, Math.round(0.87 * d.target * 10) / 10, `L${L} star3 time`);
    assert.equal(d.gold, levels.goldFor(L), `L${L} gold`);
    assert.equal(d.silver, levels.silverFor(L), `L${L} silver`);
    assert.ok(d.gold < levels.perfectRunFor(L), `L${L} gold below perfect run`);
  }
  // The 61-70 set keeps its original sharper interval curve.
  assert.deepEqual(
    [61, 62, 65, 69, 70].map((L) => levels.getLevel(L).interval),
    [0.54, 0.536, 0.524, 0.508, 0.5],
  );
});

test('levels 71-100 have unique EN and zh names with EN/zh string keys', () => {
  assert.ok(levels.getLevel(71).nameZh, 'L71 has a zh name');
  const zhNames = new Set();
  const enNames = new Set();
  const oldNames = new Set(levels.LEVELS_TABLE.slice(0, 70).map((d) => d.name));
  for (let L = 71; L <= 100; L++) {
    const d = levels.getLevel(L);
    assert.ok(d.name && d.name.trim().length > 0, `L${L} EN name`);
    assert.ok(d.nameZh && d.nameZh.trim().length > 0, `L${L} zh name`);
    assert.match(d.nameZh, /[\u4e00-\u9fff]/, `L${L} zh name uses Chinese characters`);
    assert.ok(!enNames.has(d.name), `L${L} EN name unique in 71-100`);
    assert.ok(!oldNames.has(d.name), `L${L} EN name does not reuse levels 1-70`);
    assert.ok(!zhNames.has(d.nameZh), `L${L} zh name unique in 71-100`);
    enNames.add(d.name);
    zhNames.add(d.nameZh);

    const key = `level.${L}.name`;
    assert.equal(strings.STRINGS.en[key], d.name, `L${L} EN string key`);
    assert.equal(strings.STRINGS.zh[key], d.nameZh, `L${L} zh string key`);
    assert.equal(strings.t(key, 'en'), d.name, `L${L} t en`);
    assert.equal(strings.t(key, 'zh'), d.nameZh, `L${L} t zh`);
  }
  assert.equal(enNames.size, 30);
  assert.equal(zhNames.size, 30);
});

test('levels 71-100 have pattern data with a 128 px fair-gap floor', () => {
  assert.equal(levels.FAIR_GAP_FLOOR_PX, 128);
  assert.deepEqual([...levels.LATE_LANE_CENTRES], [140, 500, 860]);
  assert.deepEqual(levels.LATE_BLOCK_WIDTHS, { solo: 180, pair: 220 });
  const laneSpan = levels.LATE_LANE_CENTRES[1] - levels.LATE_LANE_CENTRES[0];
  assert.ok(laneSpan - levels.LATE_BLOCK_WIDTHS.pair >= levels.FAIR_GAP_FLOOR_PX, 'PAIR gaps >= 128 px');
  assert.ok(laneSpan - levels.LATE_BLOCK_WIDTHS.solo >= levels.FAIR_GAP_FLOOR_PX, 'SOLO gaps >= 128 px');
  assert.ok(levels.LATE_BLOCK_WIDTHS.pair <= laneSpan - levels.FAIR_GAP_FLOOR_PX);

  const rules = ['step', 'stair', 'outer', 'pair-shift', 'pair-hold', 'pair-alt', 'center-hold'];
  const patterns = new Set();
  for (let L = 71; L <= 100; L++) {
    const d = levels.getLevel(L);
    assert.equal(d.pattern, d.name, `L${L} pattern name`);
    assert.ok(patterns.size < 30, 'sanity');
    assert.ok(!patterns.has(d.pattern), `L${L} pattern name unique`);
    patterns.add(d.pattern);

    const data = d.patternData;
    assert.ok(data, `L${L} pattern data`);
    assert.ok(rules.includes(data.rule), `L${L} rule ${data.rule}`);
    assert.ok(Array.isArray(data.cycle) && data.cycle.length >= 10, `L${L} cycle length`);
    const counts = { S: 0, P: 0, L: 0 };
    for (const step of data.cycle) {
      assert.ok(step === 'S' || step === 'P' || step === 'L', `L${L} cycle step ${step}`);
      counts[step]++;
    }
    assert.equal(d.mix.solo, counts.S, `L${L} solo count`);
    assert.equal(d.mix.pair, counts.P, `L${L} pair count`);
    assert.equal(d.mix.laser, counts.L, `L${L} laser count`);
    assert.equal(d.mix.per, data.cycle.length, `L${L} mix per`);
    assert.ok(Math.abs(d.mixShare.solo + d.mixShare.pair + d.mixShare.laser - 1) < 1e-9, `L${L} mix shares`);
    assert.equal(data.fairGap, 128, `L${L} pattern fair gap`);
    assert.ok(data.fairGap >= levels.FAIR_GAP_FLOOR_PX, `L${L} fair gap floor`);
    assert.equal(d.fairGap, data.fairGap, `L${L} level fair gap`);
    assert.deepEqual([...d.allowed], ['SG', 'PR', 'LS'], `L${L} allowed gates`);
    assert.deepEqual([...d.patterns], ['SG', 'PR'], `L${L} patterns`);
    assert.deepEqual([...d.mechanics], ['LS'], `L${L} mechanics`);
    assert.equal(d.gauntlet, null, `L${L} no gauntlet`);
    assert.equal(d.solo, null, `L${L} no solo window`);
    assert.ok(d.wallGap >= levels.FAIR_GAP_FLOOR_PX, `L${L} wall gap`);
    assert.ok(d.mgGap >= levels.FAIR_GAP_FLOOR_PX, `L${L} MG gap`);
  }
  assert.equal(patterns.size, 30);
});

test('L75 is the ready BOSS 05 BOUNCE CORE slot', () => {
  const slot = levels.BOSS_SLOTS[75];
  assert.deepEqual(slot, { index: 5, id: 'bounce-core', name: 'BOUNCE CORE', ready: true });
  const l75 = levels.getLevel(75);
  assert.equal(l75.name, 'BOUNCE CORE');
  assert.equal(l75.nameZh, '反弹核心');
  assert.deepEqual(l75.bossSlot, slot);
  assert.equal(l75.boss5, true);
  assert.equal(l75.gauntlet, null, 'BOSS 05 uses its own script; gauntlet stays null');
  for (let L = 71; L <= 100; L++) {
    if (L !== 75) {
      assert.equal(levels.getLevel(L).bossSlot, undefined, `L${L} has no boss slot`);
      assert.equal(levels.getLevel(L).boss5, undefined, `L${L} is not BOSS 05`);
    }
  }
});

test('old saves keep stars and L71 opens only after L70 is cleared', () => {
  const old = campaign.sanitizeCampaign({
    version: 1,
    levels: Object.fromEntries(
      Array.from({ length: 60 }, (_, i) => [String(i + 1), { cleared: true, stars: 3, best: 1000 + i }]),
    ),
  });
  assert.equal(old.levels['60'].stars, 3);
  assert.equal(old.lateUnlocked, undefined, 'a 60-level save stays locked');
  assert.equal(levels.isLevelOpen(61, campaign.clearedLevelSet(old)), false);
  assert.equal(levels.isLevelOpen(71, campaign.clearedLevelSet(old)), false);
  assert.equal(levels.nextLevelFor(campaign.clearedLevelSet(old)), null);
  assert.equal(campaign.summarizeCampaign(old).percent, Math.round((180 / 300) * 100));

  // A save that already cleared 61-70 derives lateUnlocked, so L71 is open and L72 waits for L71.
  const saved = campaign.sanitizeCampaign({
    ...old,
    levels: {
      ...old.levels,
      ...Object.fromEntries(
        Array.from({ length: 10 }, (_, i) => [String(61 + i), { cleared: true, stars: 3, best: 2000 + i }]),
      ),
    },
  });
  const cleared = campaign.clearedLevelSet(saved);
  assert.equal(saved.lateUnlocked, true);
  assert.equal(campaign.summarizeCampaign(saved).percent, Math.round((210 / 300) * 100));
  assert.equal(levels.isLevelOpen(71, cleared, true), true);
  assert.equal(levels.isLevelOpen(72, cleared, true), false);
  assert.equal(levels.nextLevelFor(cleared, true), 71);

  const with71 = campaign.sanitizeCampaign({
    ...saved,
    levels: { ...saved.levels, '71': { cleared: true, stars: 2, best: 12345 } },
  });
  assert.equal(with71.levels['71'].stars, 2);
  assert.equal(levels.isLevelOpen(72, campaign.clearedLevelSet(with71), true), true);
  assert.equal(levels.nextLevelFor(campaign.clearedLevelSet(with71), true), 72);

  const full = campaign.emptyCampaign();
  for (let i = 1; i <= 100; i++) full.levels[String(i)] = { cleared: true, stars: 3, best: 1000 + i };
  full.lateUnlocked = true;
  const sum = campaign.summarizeCampaign(full);
  assert.equal(sum.cleared, 100);
  assert.equal(sum.stars, 300);
  assert.equal(sum.percent, 100);
  const merged = campaign.mergeCampaign(old, with71);
  assert.equal(merged.levels['71'].stars, 2);
  assert.equal(merged.lateUnlocked, true);
});

test('bot check covers levels 58-100 and keeps explicit pass bars', async () => {
  const script = await readFile(path.resolve('scripts/bot-check.mjs'), 'utf8');
  assert.match(script, /MAX_LEVEL - LATE_LEVEL_START \+ 1/);
  assert.match(script, /campaignPerLevel:\s*20/);
  assert.match(script, /runCapSeconds:\s*180/);
  assert.match(script, /infiniteNewMinPass:\s*16/);
  assert.match(script, /level >= 71/);
  assert.match(script, /FAIR_GAP_FLOOR_PX/);
  assert.match(script, /LEVEL_SPEED_CAP/);
  const pkg = JSON.parse(await readFile(path.resolve('package.json'), 'utf8'));
  assert.equal(pkg.scripts['bot:check'], 'node scripts/bot-check.mjs');
});

test('HTML copy shows the 100-level campaign', async () => {
  const html = await readFile(path.resolve('index.html'), 'utf8');
  assert.ok(html.includes('0/100 LEVELS · 0/300 ★'));
  assert.ok(html.includes('100 levels. New hazards as you go.'));
  assert.ok(html.includes('0/100 CLEARED · 0/300 ★ · 0%'));
  assert.ok(html.includes('aria-label="100 campaign levels"'));
  assert.ok(!html.includes('0/70'));
  assert.ok(!html.includes('0/210'));
});
