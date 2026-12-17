import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

let dc;
let spawnerMod;
let tempDir;

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      data.set(key, String(value));
    },
    removeItem(key) {
      data.delete(key);
    },
    dump: () => Object.fromEntries(data),
  };
}

before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), 'neon-daily-challenge-'));
  for (const [name, entry] of [
    ['dc', 'src/game/dailyChallenge.ts'],
    ['spawner', 'src/game/spawner.ts'],
  ]) {
    const outfile = path.join(tempDir, `${name}.mjs`);
    await build({
      entryPoints: [path.resolve(entry)],
      bundle: true,
      format: 'esm',
      platform: 'neutral',
      target: 'es2020',
      outfile,
      logLevel: 'silent',
    });
    const mod = await import(pathToFileURL(outfile).href);
    if (name === 'dc') dc = mod;
    else spawnerMod = mod;
  }
});

after(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

const DAY = '2026-12-17';
const NEXT = '2026-12-18';
const LATER = '2026-12-19';

test('seed: FNV-1a date hash and mulberry32 are fixed and cross-device deterministic', () => {
  assert.equal(dc.fnv1a32(''), 0x811c9dc5);
  assert.equal(dc.fnv1a32('hello'), 0x4f9f2cab);
  assert.equal(dc.dailyChallengeSeed(DAY), dc.fnv1a32(DAY));
  assert.notEqual(dc.dailyChallengeSeed(DAY), dc.dailyChallengeSeed(NEXT));
  const a = dc.mulberry32(1);
  const b = dc.mulberry32(1);
  assert.equal(a(), 0.6270739405881613);
  assert.equal(b(), 0.6270739405881613);
  for (let i = 0; i < 8; i++) {
    const x = a();
    const y = b();
    assert.equal(x, y);
    assert.ok(x >= 0 && x < 1);
  }
  assert.equal(dc.DAILY_CHALLENGE_DAY_KEY, 'nd.dcday');
  assert.equal(dc.DAILY_CHALLENGE_BEST_KEY, 'nd.dcbest');
  assert.equal(dc.localDateKey(new Date(2026, 11, 17, 23, 30)), DAY);
});

test('plan: same date gives the same 60 s plan, gaps >= 128, speed <= 1400, allowed step pool', () => {
  const planA = dc.buildDailyPatternPlan(DAY);
  const planB = dc.buildDailyPatternPlan(DAY);
  assert.deepEqual(planA, planB);
  assert.ok(planA.length > 0);
  assert.equal(planA[0].atMs, 1000);
  assert.ok(['slowTide', 'softStep'].includes(planA[0].patternId));

  let prevAt = 0;
  for (const entry of planA) {
    assert.deepEqual(entry, dc.buildDailyPatternPlan(DAY).find((e) => e.atMs === entry.atMs));
    assert.ok(entry.atMs > prevAt, 'spawn times increase');
    assert.ok(entry.atMs < 60_000, 'entry inside 60 s cap');
    prevAt = entry.atMs;
    assert.ok(entry.gap >= 128 && entry.gap <= 260, `gap ${entry.gap}`);
    assert.ok(entry.speed >= 320 && entry.speed <= 1400, `speed ${entry.speed}`);
    assert.ok(
      dc.allowedPatternsAtMs(entry.atMs).includes(entry.patternId),
      `${entry.patternId} allowed at ${entry.atMs}`,
    );
  }
  assert.ok(planA.some((e) => e.atMs >= 30_000), 'plan reaches the 30 s step-up');
  assert.equal(planA.some((e) => e.patternId === 'twinGap' || e.patternId === 'softEcho'), false);

  const longPlan = dc.buildDailyPatternPlan(DAY, 180_000);
  assert.deepEqual(
    [...new Set(longPlan.map((e) => e.patternId))].sort(),
    [...dc.DAILY_CHALLENGE_PATTERN_IDS].sort(),
  );
  for (const entry of longPlan) {
    assert.ok(dc.allowedPatternsAtMs(entry.atMs).includes(entry.patternId));
    assert.ok(entry.speed <= 1400 && entry.speed >= 320);
  }
  assert.deepEqual(dc.buildDailyPatternPlan(DAY, 180_000), longPlan);
  assert.notDeepEqual(dc.buildDailyPatternPlan(NEXT), planA.slice(0, 30));
});

test('plan speed never drops below the live start floor and never exceeds the cap', () => {
  assert.equal(dc.dailyChallengeSpeedFor(0, 0.1), 320);
  assert.equal(dc.dailyChallengeSpeedFor(5000, 5), 1400);
  assert.ok(dc.dailyChallengeGapFor('slowTide') >= 128);
  assert.ok(dc.dailyChallengeGapFor('twinGap') >= 128);
});

test('spawner daily mode is deterministic across widths and never calls Math.random', () => {
  const seed = dc.dailyChallengeSeed(DAY);
  const plan = dc.buildDailyPatternPlan(DAY);
  const makeWorld = (width, entry) => ({
    width,
    height: 1000,
    time: entry.atMs / 1000,
    level: 1,
    speed: entry.speed,
    playerX: width / 2,
    playerY: 850,
    existing: [],
    daily: true,
  });
  const a = new spawnerMod.Spawner();
  const b = new spawnerMod.Spawner();
  const c = new spawnerMod.Spawner();
  a.reset(seed);
  b.reset(seed);
  c.reset(seed);
  const originalRandom = Math.random;
  Math.random = () => {
    throw new Error('daily plan must not use Math.random');
  };
  try {
    for (let i = 0; i < plan.length; i++) {
      const entry = plan[i];
      const ra = a.next(makeWorld(750, entry));
      const rb = b.next(makeWorld(750, entry));
      const rc = c.next(makeWorld(1024, entry));
      assert.deepEqual(ra, rb, `same plan at entry ${i}`);
      assert.equal(ra.hazards.length, rc.hazards.length, `same hazard count across widths at ${i}`);
      assert.equal(ra.interval, rc.interval, `same timing across widths at ${i}`);
      const next = plan[i + 1];
      const expectedInterval = next ? (next.atMs - entry.atMs) / 1000 : 1;
      assert.ok(Math.abs(ra.interval - expectedInterval) < 1e-9);
      for (const h of ra.hazards) {
        assert.equal(h.kind, 'slab');
        assert.ok(h.vy >= 320 && h.vy <= 1400, `spawned speed ${h.vy}`);
        assert.equal(h.phase, 0);
      }
      for (let j = 0; j < ra.hazards.length; j++) {
        assert.ok(Math.abs(ra.hazards[j].vy - rc.hazards[j].vy) < 1e-9);
      }
    }
    const afterPlan = a.next(makeWorld(750, plan[plan.length - 1]));
    assert.equal(afterPlan.hazards.length, 0);
  } finally {
    Math.random = originalRandom;
  }
});

test('storage guard: up to 3 tries, done after 3, fresh day resets once', () => {
  const storage = memoryStorage();
  let loaded = dc.loadDailyChallenge(DAY, storage);
  assert.equal(loaded.reset, true);
  assert.equal(loaded.triesUsed, 0);
  assert.equal(loaded.best, 0);
  assert.equal(loaded.needsPersist, true);

  let first = dc.consumeDailyChallengeTry(DAY, storage);
  assert.equal(first.ok, true);
  assert.equal(first.reset, true);
  assert.equal(storage.getItem('nd.dcday'), `${DAY}|1`);
  assert.equal(storage.getItem('nd.dcbest'), '0');
  assert.equal(dc.consumeDailyChallengeTry(DAY, storage).state.triesUsed, 2);
  const third = dc.consumeDailyChallengeTry(DAY, storage);
  assert.equal(third.ok, true);
  assert.equal(third.state.triesUsed, 3);
  assert.equal(dc.dailyChallengeCardView(third.state).done, true);
  assert.equal(dc.dailyChallengeCardView(third.state).triesLeft, 0);
  const fourth = dc.consumeDailyChallengeTry(DAY, storage);
  assert.equal(fourth.ok, false);
  assert.equal(fourth.state.triesUsed, 3);
  assert.equal(storage.getItem('nd.dcday'), `${DAY}|3`);

  // Forward jump resets tries and best once for the current date.
  storage.setItem('nd.dcday', `${DAY}|3`);
  storage.setItem('nd.dcbest', '900');
  loaded = dc.loadDailyChallenge(LATER, storage);
  assert.equal(loaded.reset, true);
  assert.equal(loaded.dateKey, LATER);
  assert.equal(loaded.triesUsed, 0);
  assert.equal(loaded.best, 0);
  dc.persistDailyChallenge(loaded, storage);
  assert.equal(storage.getItem('nd.dcday'), `${LATER}|0`);
  assert.equal(storage.getItem('nd.dcbest'), '0');
  const once = dc.loadDailyChallenge(LATER, storage);
  assert.equal(once.reset, false);
  assert.equal(once.needsPersist, false);
  assert.equal(once.triesUsed, 0);
  const nextTry = dc.consumeDailyChallengeTry(LATER, storage);
  assert.equal(nextTry.ok, true);
  assert.equal(nextTry.state.triesUsed, 1);
  assert.equal(nextTry.reset, false);
  assert.equal(dc.loadDailyChallenge(LATER, storage).reset, false);
});

test('storage guard: clock back keeps stored date/tries/best and gives no extra tries', () => {
  const storage = memoryStorage({ 'nd.dcday': `${LATER}|2`, 'nd.dcbest': '450' });
  const loaded = dc.loadDailyChallenge(DAY, storage);
  assert.equal(loaded.clockBack, true);
  assert.equal(loaded.reset, false);
  assert.equal(loaded.needsPersist, false);
  assert.equal(loaded.dateKey, LATER);
  assert.equal(loaded.triesUsed, 2);
  assert.equal(loaded.best, 450);
  assert.equal(dc.consumeDailyChallengeTry(DAY, storage).state.triesUsed, 3);
  assert.equal(storage.getItem('nd.dcday'), `${LATER}|3`);
  assert.equal(storage.getItem('nd.dcbest'), '450');
  const again = dc.consumeDailyChallengeTry(DAY, storage);
  assert.equal(again.ok, false);
  assert.equal(again.state.triesUsed, 3);
  assert.equal(again.state.best, 450);
  assert.equal(storage.getItem('nd.dcday'), `${LATER}|3`);

  const three = memoryStorage({ 'nd.dcday': `${LATER}|3`, 'nd.dcbest': '700' });
  const backDone = dc.consumeDailyChallengeTry(DAY, three);
  assert.equal(backDone.ok, false);
  assert.equal(backDone.state.dateKey, LATER);
  assert.equal(backDone.state.triesUsed, 3);
  assert.equal(three.getItem('nd.dcday'), `${LATER}|3`);
});

test('best today: highest score only, lower score ignored, new date resets it', () => {
  const storage = memoryStorage({ 'nd.dcday': `${DAY}|1`, 'nd.dcbest': '500' });
  let state = dc.recordDailyChallengeBest(DAY, 1, 420, storage);
  assert.equal(state.best, 500);
  assert.equal(storage.getItem('nd.dcbest'), '500');
  state = dc.recordDailyChallengeBest(DAY, 1, 880, storage);
  assert.equal(state.best, 880);
  assert.equal(storage.getItem('nd.dcbest'), '880');
  state = dc.recordDailyChallengeBest(DAY, 1, 100, storage);
  assert.equal(state.best, 880);
  assert.equal(storage.getItem('nd.dcbest'), '880');
  // New date resets best.
  const next = dc.loadDailyChallenge(NEXT, storage);
  assert.equal(next.reset, true);
  assert.equal(next.best, 0);
  dc.persistDailyChallenge(next, storage);
  assert.equal(storage.getItem('nd.dcbest'), '0');
  assert.equal(storage.getItem('nd.dcday'), `${NEXT}|0`);
  assert.equal(dc.recordDailyChallengeBest(NEXT, 0, 50, storage).best, 50);
});

test('parsing bad storage data resets safely', () => {
  for (const raw of [null, '', 'bad', '2026-02-30|1', `${DAY}`, `${DAY}|4`, `${DAY}|-1`, `${DAY}|x`]) {
    assert.equal(dc.parseDailyDay(raw), null);
    const res = dc.resolveDailyChallenge(raw, 'not-a-number', DAY);
    assert.equal(res.dateKey, DAY);
    assert.equal(res.triesUsed, 0);
    assert.equal(res.best, 0);
    assert.equal(res.reset, true);
  }
  assert.equal(dc.parseDailyBest(null), 0);
  assert.equal(dc.parseDailyBest('-5'), 0);
  assert.equal(dc.parseDailyBest('42'), 42);
  assert.equal(dc.resolveDailyChallenge(`${DAY}|1`, '42', DAY).needsPersist, false);
  assert.equal(dc.resolveDailyChallenge(`${DAY}|1`, '042', DAY).needsPersist, true);
});

test('result view: quit scores 0 and finished try details keep best today only', () => {
  const state = { dateKey: DAY, triesUsed: 1, best: 700 };
  const quit = dc.dailyChallengeResultView(state, 0, 'quit', false);
  assert.equal(quit.score, 0);
  assert.equal(quit.ended, 'quit');
  assert.equal(quit.triesLeft, 2);
  assert.equal(quit.best, 700);
  const hit = dc.dailyChallengeResultView(state, 812, 'hit', true);
  assert.equal(hit.score, 812);
  assert.equal(hit.best, 700);
  assert.equal(hit.newBest, true);
  assert.equal(dc.DAILY_CHALLENGE_CAP_MS, 60_000);
  assert.equal(dc.DAILY_CHALLENGE_TRIES, 3);
});

test('weekly goal hook: one counter credit per finished try, no storage writes', () => {
  dc.resetWeeklyGoalRunCreditsForTests();
  const storage = memoryStorage();
  dc.creditWeeklyGoalRun({ dateKey: DAY, score: 100, timeMs: 12_000, ended: 'hit' });
  assert.equal(dc.getWeeklyGoalRunCredits(), 1);
  dc.creditWeeklyGoalRun({ dateKey: DAY, score: 200, timeMs: 60_000, ended: 'cap' });
  assert.equal(dc.getWeeklyGoalRunCredits(), 2);
  assert.deepEqual(storage.dump(), {});
});
