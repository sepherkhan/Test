import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

let chain;
let practice;
let tempDir;

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  const writes = [];
  return {
    writes,
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => {
      writes.push({ key, value: String(value) });
      data.set(key, String(value));
    },
    removeItem: (key) => data.delete(key),
    dump: () => Object.fromEntries(data),
  };
}

before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), 'neon-boss-chain-'));
  for (const [name, entry] of [
    ['chain', 'src/game/bossChain.ts'],
    ['practice', 'src/game/bossPractice.ts'],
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
    if (name === 'chain') chain = mod;
    else practice = mod;
  }
});

after(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

test('boss chain roster: fixed canon order, live names and live caps', () => {
  const roster = chain.bossChainRoster();
  assert.deepEqual(roster.map((boss) => boss.level), [15, 30, 45, 60, 75]);
  assert.deepEqual(
    roster.map((boss) => boss.name),
    ['PULSE WARDEN', 'TWIN TIDE', 'LOCK CORE', 'ECHO CORE', 'BOUNCE CORE'],
  );
  const live = practice.bossPracticeEntries();
  for (const boss of roster) {
    const entry = live.find((candidate) => candidate.level === boss.level);
    assert.ok(entry);
    assert.equal(boss.name, entry.name);
    assert.equal(boss.bossId, entry.bossId);
    assert.equal(boss.capMs, entry.capMs);
  }
  assert.equal(chain.CHAIN_COUNTDOWN_MS, 3000);
  assert.deepEqual([...chain.CHAIN_BOSS_ORDER], [15, 30, 45, 60, 75]);
});

test('boss chain pool: only cleared live bosses, out-of-order clears stay in fixed order', () => {
  const campaign = (cleared) => ({
    levels: Object.fromEntries(cleared.map((level) => [String(level), { cleared: true, stars: 3, best: 1 }])),
  });
  assert.deepEqual(
    chain.bossChainPool(campaign([75, 15, 45])).map((boss) => boss.level),
    [15, 45, 75],
  );
  assert.deepEqual(
    chain.bossChainPool({
      levels: {
        '15': { cleared: true },
        '30': { cleared: false },
        '45': { cleared: false },
        '60': { cleared: true },
        '75': { cleared: false },
      },
    }).map((boss) => boss.level),
    [15, 60],
  );
  assert.equal(chain.bossChainPool(campaign([])).length, 0);
  assert.equal(chain.bossChainPool(null).length, 0);
  assert.equal(chain.chainEntryCount(campaign([15])), 1);
  // Levels that are not live boss entries never enter the pool.
  assert.deepEqual(
    chain.bossChainPoolFromCleared(new Set([1, 10, 15, 44, 45, 99])).map((boss) => boss.level),
    [15, 45],
  );
});

test('boss chain counters: writes only nd.st.pracRuns and nd.st.pracBosses, never pracBossRecord', () => {
  const storage = memoryStorage({ 'nd.st.pracRuns': '2', 'nd.st.pracBosses': '4', 'neonDodge.save': '{"x":1}' });
  const result = chain.recordChainCounters(3, storage);
  assert.deepEqual(result, { pracRuns: 3, pracBosses: 7 });
  assert.deepEqual(
    storage.writes.map((write) => write.key),
    ['nd.st.pracRuns', 'nd.st.pracBosses'],
  );
  assert.equal(storage.getItem('nd.st.pracRuns'), '3');
  assert.equal(storage.getItem('nd.st.pracBosses'), '7');
  assert.equal(storage.getItem('nd.st.pracBossRecord'), null);
  assert.equal(storage.getItem('neonDodge.save'), '{"x":1}');

  // A chain failed on the first boss adds one run and no boss defeats.
  const failedFirst = memoryStorage();
  assert.deepEqual(chain.recordChainCounters(0, failedFirst), { pracRuns: 1, pracBosses: 0 });
  assert.deepEqual(failedFirst.writes.map((write) => write.key), ['nd.st.pracRuns']);
  assert.equal(failedFirst.getItem('nd.st.pracBosses'), null);
  assert.equal(failedFirst.getItem('nd.st.pracBossRecord'), null);

  // Each boss defeated adds one to pracBosses; bad counts clamp to 0..5.
  const high = memoryStorage({ 'nd.st.pracRuns': '9', 'nd.st.pracBosses': '9' });
  assert.deepEqual(chain.recordChainCounters(2, high), { pracRuns: 10, pracBosses: 11 });
  assert.deepEqual(high.writes.map((write) => write.key), ['nd.st.pracRuns', 'nd.st.pracBosses']);
  const bad = memoryStorage();
  assert.deepEqual(chain.recordChainCounters(-4, bad), { pracRuns: 1, pracBosses: 0 });
  assert.equal(bad.getItem('nd.st.pracBossRecord'), null);
  assert.deepEqual(chain.recordChainCounters(99, bad), { pracRuns: 2, pracBosses: 5 });
});

test('boss chain module has no reward, network or extra-save hooks', async () => {
  const source = await import('node:fs/promises').then((fs) => fs.readFile('src/game/bossChain.ts', 'utf8'));
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(code, /fetch\(|XMLHttpRequest|WebSocket|sendBeacon|Notification|pushManager/i);
  assert.doesNotMatch(code, /earnSparks|spendSparks|refundSparks|grantSkin|recordPracticeFinish|pracBossRecord/i);
});
