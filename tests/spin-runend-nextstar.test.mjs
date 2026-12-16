import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

let loot;
let levels;
let strings;
let runEnd;
let tempDir;

before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), 'neon-spin-runend-'));
  const bundle = async (entry, name) => {
    const outfile = path.join(tempDir, name);
    await build({
      entryPoints: [path.resolve(entry)],
      bundle: true,
      format: 'esm',
      platform: 'neutral',
      target: 'es2020',
      outfile,
      logLevel: 'silent',
    });
    return import(pathToFileURL(outfile).href);
  };
  loot = await bundle('src/game/loot.ts', 'loot.mjs');
  levels = await bundle('src/game/levels.ts', 'levels.mjs');
  strings = await bundle('src/game/strings.ts', 'strings.mjs');
  runEnd = await bundle('src/game/runEnd.ts', 'run-end.mjs');
});

after(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

test('SPEC A odds are unchanged and real Secret remains a win', () => {
  assert.deepEqual(loot.LOOT_ODDS, {
    common: 499000,
    rare: 300000,
    epic: 150000,
    legendary: 50000,
    secret: 1000,
  });
  assert.deepEqual(loot.WHEEL_NEAR_MISS, {
    cells: 16,
    winnerCell: 14,
    secretCell: 15,
    singleFrameHeight: 150,
    tenFrameHeight: 92,
    peekRatio: 0.26,
    singleMs: 1400,
    tenMs: 1400,
    reduceMs: 300,
  });
  // Real odds are untouched; a Secret plan is still a real Secret win (not a near miss).
  const opened = loot.resolveLootOpen({
    balance: 500,
    owned: [],
    count: 1,
    seed: 1,
    catalogue: [
      { id: 'c1', tier: 'common' },
      { id: 'r1', tier: 'rare' },
      { id: 'e1', tier: 'epic' },
      { id: 'l1', tier: 'legendary' },
      { id: 's1', tier: 'secret' },
    ],
  });
  assert.equal(opened.ok, true);
  assert.ok(['common', 'rare', 'epic', 'legendary', 'secret'].includes(opened.results[0].tier));
  assert.equal(loot.planSpinStrip('secret', 319).isSecretWin, true);
});

test('SPEC A strip geometry: 88px card, 8px gap, 96px pitch, fixed Secret cycle', () => {
  const F = loot.SPIN_FEEL;
  assert.equal(F.cardWidth, 88);
  assert.equal(F.gap, 8);
  assert.equal(F.pitch, 96);
  assert.equal(F.lanePhone, 319);
  assert.equal(F.lanePad, 560);
  assert.equal(F.cycle, 12);
  assert.equal(F.secretSlot, 3);
  assert.equal(F.marker.width, 4);
  assert.equal(F.marker.height, 48);
  assert.equal(F.marker.color, '#FFD36B');
  assert.equal(F.trail.width, 2);
  assert.equal(F.trail.color, '#35F2FF');
  assert.equal(F.glowMaxAlpha, 0.25);
  assert.ok(F.maxAdditiveDraws <= 6);

  const phone = loot.planSpinStrip('epic', 319);
  const pad = loot.planSpinStrip('epic', 560);
  assert.equal(phone.winnerCell % 12, 1);
  assert.equal(phone.secretCell - phone.winnerCell, 2);
  assert.equal(phone.secretDistancePx, 192);
  assert.equal(phone.finalOffsetPx + phone.winnerCell * 96 + 44, 319 / 2);
  assert.equal(pad.finalOffsetPx + pad.winnerCell * 96 + 44, 560 / 2);
  assert.equal(phone.startOffsetPx - phone.finalOffsetPx, 2900);
  assert.equal(phone.durationMs, 2970);
  assert.equal(loot.planSpinStrip('epic', 319, { reducedMotion: true }).durationMs, 300);

  const mythic = loot.planSpinStrip('legendary', 319);
  assert.equal(mythic.winnerCell % 12, 2);
  assert.equal(mythic.secretCell - mythic.winnerCell, 1);
  assert.equal(mythic.secretDistancePx, 96);
  assert.equal(mythic.secretEdgeGapPx, 8);
  assert.equal(mythic.isSecretWin, false);

  const secret = loot.planSpinStrip('secret', 319);
  assert.equal(secret.winnerCell % 12, 3);
  assert.equal(secret.secretCell, secret.winnerCell);
  assert.equal(secret.isSecretWin, true);
  assert.equal(secret.secretDistancePx, 0);
  for (const plan of [phone, mythic, secret]) assert.equal(plan.pitch, 96);
});

test('SPEC A stage timeline: open, launch, cruise, slow, settle overshoot, hold', () => {
  const T = (ms) => loot.spinStageFrameAt(ms);
  assert.deepEqual(T(0), { stage: 'open', distancePx: 0, markerMix: 0, winnerScale: 1, trail: false });
  assert.deepEqual(T(119), { stage: 'open', distancePx: 0, markerMix: 0, winnerScale: 1, trail: false });
  assert.equal(T(120).stage, 'launch');
  assert.equal(T(120).trail, true);
  assert.equal(T(120).distancePx, 0);
  assert.equal(T(520).distancePx, 280);
  assert.equal(T(520).trail, false);
  assert.equal(T(1120).stage, 'cruise');
  assert.ok(Math.abs(T(1720).distancePx - 1960) < 1e-9);
  assert.equal(T(1720).stage, 'slow');
  assert.equal(T(2040).markerMix, 1); // 40% through the slow stage
  assert.ok(T(1720 + 400).distancePx > 1960 + 450);
  assert.ok(Math.abs(T(2520).distancePx - 2860) < 1e-9);
  assert.equal(T(2520).stage, 'settle');
  // 6px overshoot and return within settle, ending exactly on the winner.
  assert.ok(Math.max(T(2650).distancePx, T(2600).distancePx, T(2700).distancePx) <= 2906 + 1e-9);
  assert.ok(T(2650).distancePx > 2900);
  assert.equal(T(2770).distancePx, 2900);
  assert.equal(T(2770).stage, 'hold');
  assert.ok(Math.abs(T(2870).winnerScale - 1.04) < 1e-9);
  assert.equal(T(2970).winnerScale, 1);
  assert.equal(T(2970).stage, 'done');
  assert.equal(T(999999).distancePx, 2900);
  assert.equal(loot.SPIN_FEEL.stages.settle.returnMs, 120);
});

test('SPEC B strings exist in EN and ZH with exact wording', () => {
  const en = strings.STRINGS.en;
  const zh = strings.STRINGS.zh;
  assert.equal(en['run.best.new'], 'New best');
  assert.equal(zh['run.best.new'], '新纪录');
  assert.equal(en['run.stars.count'], '{n} of 3 stars');
  assert.equal(zh['run.stars.count'], '3 星中的 {n} 星');
  assert.equal(en['run.sparks.line'], '+{n} SPARKS');
  assert.equal(zh['run.sparks.line'], '+{n} 火花');
  assert.equal(en['run.sparks.cap'], 'Daily run cap: {used} / 150');
  assert.equal(zh['run.sparks.cap'], '今日上限：{used} / 150');
  assert.equal(en['run.sparks.capped'], 'Daily SPARKS cap reached. +0 this run.');
  assert.equal(zh['run.sparks.capped'], '今日火花已达上限，本局 +0。');
  assert.equal(en['run.next.campaign'], 'Next level');
  assert.equal(zh['run.next.campaign'], '下一关');
  assert.equal(en['run.retry'], 'Retry');
  assert.equal(zh['run.retry'], '重试');
  assert.equal(en['run.home'], 'Home');
  assert.equal(zh['run.home'], '返回主页');
  assert.equal(en['level.nextstar'], '{n} more for {s} stars');
  assert.equal(zh['level.nextstar'], '再得 {n} 分可拿 {s} 星');
});

test('SPEC B run-end model: real values, no fake gains, modes and cap branch', () => {
  const campaign = runEnd.runEndModel({
    mode: 'campaign',
    score: 12450,
    best: 12450,
    level: 3,
    timeSec: 62,
    isNewBest: true,
    stars: 2,
    sparks: 40,
  });
  assert.equal(campaign.score, 12450);
  assert.equal(campaign.best, 12450);
  assert.equal(campaign.isNewBest, true);
  assert.equal(campaign.bestTag, 'New best');
  assert.equal(campaign.metaLine, 'Campaign · Level 3 · 1:02');
  assert.deepEqual(campaign.filledStars, [true, true, false]);
  assert.equal(campaign.starsLabel, '2 of 3 stars');
  assert.equal(campaign.sparksLine, '+40 SPARKS');
  assert.equal(campaign.sparkReason, 'Daily run cap: 40 / 150');
  assert.equal(campaign.buttonLabel, 'Next level');

  const zero = runEnd.runEndModel({
    mode: 'infinite',
    score: 50,
    best: 300,
    level: 2,
    timeSec: 12,
    isNewBest: false,
    sparks: 0,
  });
  assert.equal(zero.isNewBest, false);
  assert.equal(zero.bestTag, '');
  assert.equal(zero.showSparks, false);
  assert.equal(zero.sparksLine, ''); // no fake "+0"
  assert.equal(zero.buttonLabel, 'Retry');
  assert.equal(zero.metaLine, 'Infinite · 0:12');

  const capped = runEnd.runEndModel({
    mode: 'campaign',
    score: 8000,
    best: 12000,
    level: 5,
    timeSec: 40,
    isNewBest: false,
    stars: 1,
    sparks: 0,
    sparksUsed: 150,
    sparksCapReached: true,
  });
  assert.equal(capped.sparksLine, '+0 SPARKS');
  assert.equal(capped.sparkReason, 'Daily SPARKS cap reached. +0 this run.');
  assert.deepEqual(capped.filledStars, [true, false, false]);

  const zh = runEnd.runEndModel(
    { mode: 'campaign', score: 500, best: 500, level: 1, timeSec: 1, isNewBest: true, stars: 1, sparks: 20 },
    'zh',
  );
  assert.equal(zh.bestTag, '新纪录');
  assert.equal(zh.starsLabel, '3 星中的 1 星');
  assert.equal(zh.sparksLine, '+20 火花');
  assert.equal(zh.sparkReason, '今日上限：20 / 150');
  assert.equal(zh.buttonLabel, '下一关');

  const quick = runEnd.runEndModel({ mode: 'quick', score: 900, best: 900, timeSec: 60, isNewBest: false, sparks: 0 });
  assert.equal(quick.buttonLabel, 'Home');
  assert.equal(quick.showStars, false);
  assert.equal(quick.showSparks, false);
  assert.equal(quick.metaLine, 'Quick Match · 1:00');
});

test('SPEC C next-star gap uses real thresholds, show rule and ceil to 10', () => {
  assert.equal(levels.nextStarGap(1, 0), null); // no best
  const t2 = levels.silverFor(1);
  const t3 = levels.goldFor(1);
  assert.equal(levels.nextStarGap(1, t3), null); // 3 stars reached
  assert.equal(levels.nextStarGap(1, t3 + 500), null);

  const gap1 = levels.nextStarGap(1, t2 - 1);
  assert.deepEqual(gap1, { stars: 2, gap: 1, shown: 10 });

  const L = 1;
  const s = levels.silverFor(L);
  const g = levels.goldFor(L);
  // 3-star gap works when the player is within 500 of Gold.
  const next3 = levels.nextStarGap(L, g - 301);
  assert.deepEqual(next3, { stars: 3, gap: 301, shown: 310 });
  assert.equal(levels.nextStarGap(L, s), null); // true 3-star gap > 500 => nothing

  const gap500 = levels.nextStarGap(L, s - 500);
  assert.deepEqual(gap500, { stars: 2, gap: 500, shown: 500 });
  assert.equal(levels.nextStarGap(L, s - 501), null); // g > 500 => nothing
  assert.equal(levels.nextStarGap(L, 1), null); // true gap > 500
});
