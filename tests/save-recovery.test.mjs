import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

let saveMod;
let campaignMod;
let tempDir;

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  const state = { blockRead: false, blockWrite: false };
  const storage = {
    state,
    getItem(key) {
      if (state.blockRead) throw new Error('SecurityError');
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      if (state.blockWrite) throw new Error('QuotaExceededError');
      data.set(key, String(value));
    },
    removeItem(key) {
      if (state.blockWrite) throw new Error('QuotaExceededError');
      data.delete(key);
    },
    dump: () => Object.fromEntries(data),
  };
  return storage;
}

before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), 'neon-save-recovery-'));
  for (const [name, entry] of [
    ['save', 'src/game/save.ts'],
    ['campaign', 'src/game/campaignSave.ts'],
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
    if (name === 'save') saveMod = await import(pathToFileURL(outfile).href);
    else campaignMod = await import(pathToFileURL(outfile).href);
  }
});

after(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

/** The save object shape written by the M1 build (index-6Haz5DPL.js): v1, loot box skins, all settings. */
function m1SaveFixture() {
  const now = 1765800000000;
  return {
    v: 1,
    best: 42420,
    sparks: 9876,
    sparksAt: now,
    owned: ['ship-starhopper', 'animal-tabby-cat', 'car-neon-drift', 'ship-void-star'],
    skin: 'ship-void-star',
    skinAt: now,
    theme: 'neonvoid',
    themeAt: now,
    daily: ['2026-12-13', '2026-12-14'],
    sound: false,
    soundAt: now,
    volume: 70,
    volumeAt: now,
    ballSpeed: 120,
    ballSpeedAt: now,
    controls: 'keys',
    controlsAt: now,
    leftHanded: true,
    leftHandedAt: now,
    shake: 'low',
    shakeAt: now,
    reduceMotion: true,
    reduceMotionAt: now,
    haptics: false,
    hapticsAt: now,
    premiumPity: 0,
    premiumPityAt: 0,
    updatedAt: now,
  };
}

/** Daily Hub starts empty on older saves: no claims, no streak, no activity, no SPARKS paid. */
function emptyDailyHubFixture() {
  return {
    claims: [],
    streak: 0,
    lastStreakDate: '',
    activity: { level: '', crate: '', quick: '' },
    date: '',
    saveWeek: '',
    graceUsed: false,
  };
}


function m1CampaignFixture() {
  const now = 1765800000000;
  return {
    version: 1,
    levels: {
      '1': { cleared: true, stars: 3, best: 3880 },
      '15': { cleared: true, stars: 2, best: 12000 },
      '30': { cleared: true, stars: 1, best: 9500 },
    },
    unlockedCosmetics: ['theme:neonvoid', 'skin:volt', 'skin:nova'],
    achievements: { first_light: { at: now, date: '2026-12-13', claim: 'oldtab-1' } },
    daily: ['2026-12-14'],
  };
}

test('M1 save shape loads with every field after pass A and seeds the backup', () => {
  const m1 = m1SaveFixture();
  const m1Campaign = m1CampaignFixture();
  const storage = memoryStorage({
    'neonDodge.save': JSON.stringify(m1),
    'neonDodge.campaign': JSON.stringify(m1Campaign),
  });
  globalThis.window = { localStorage: storage };
  const store = new saveMod.SaveStore();
  const campaign = new campaignMod.CampaignStore();
  // Old M1 saves had no music switch (default ON), predate onboarding (returning player)
  // and predate the badges wall (empty badge list, zero stats, migration pending).
  const expected = {
    ...m1,
    bestSteady: 0,
    mute: false,
    muteAt: 0,
    volSfx: 70,
    volSfxAt: 1765800000000,
    volMusic: 70,
    volMusicAt: 1765800000000,
    muted: false,
    mutedAt: 0,
    calmPlay: false,
    calmPlayAt: 0,
    softerFx: false,
    softerFxAt: 0,
    stillBg: false,
    stillBgAt: 0,
    steadyField: false,
    steadyFieldAt: 0,
    v: saveMod.SAVE_VERSION,
    dupRefundTotal: 0,
    dupCount: 0,
    music: true,
    musicAt: 0,
    onboarded: true,
    onboardedAt: 1,
    newSeen: {},
    badges: [],
    badgePaid: {},
    achPaid: {
      w4_skins_25: false, w4_skins_75: false, w4_crates_20: false, w4_epic_10: false,
      w4_crate_full: false, w4_daily_25: false, w4_daily_100: false, w4_week_top10: false,
      w4_week_top1: false, w4_season_10: false, w4_season_top: false, w4_calm_10: false,
      w4_calm_50: false, w4_boss1: false, w4_boss2: false, w4_boss3: false, w4_boss4: false,
      w4_level_65: false, w4_level_70: false, w4_inf_60: false, w4_inf_150: false,
      w4_quick_5: false, w4_quick_25: false, w4_duel_power_10: false, w4_duel_power_50: false,
    },
    stats: {
      runs: 0,
      streak: 0,
      bestStreak: 0,
      lastPlayDate: '',
      matches: 0,
      wins: 0,
      sparksEarned: 0,
      bestScore: 0,
      dailyDaysClaimed: 0,
      lastDailyClaimDay: '',
      streakBest: 0,
      flawlessClears: 0,
      revivesUsed: 0,
      quickWins: 0,
      infiniteBestTime: 0,
      ticketRuns: 0,
      hazardsDodged: 0,
      bestCombo: 0,
      cratesOpened: 0,
      duelsFinished: 0,
      seasonBestPoints: 0,
      weeklyBestRank: 0,
      ticketBestLevel: 0,
      ticketInfiniteBestTime: 0,
      skinsOwned: 0,
      cratesTouched: 0,
      epicPlusOwned: 0,
      fullCrateCount: 0,
      dailyQuestsDone: 0,
      weeklyTop10Count: 0,
      weeklyTop1Count: 0,
      seasonBestTier: 0,
      seasonTierCount: 0,
      calmRunsDone: 0,
      boss1Cleared: false,
      boss2Cleared: false,
      boss3Cleared: false,
      boss4Cleared: false,
      levelBestCleared: 0,
      infBestMs: 0,
      quickRoundsDone: 0,
      duelPowerupsUsed: 0,
      calmRuns: 0,
      weeklyPosts: 0,
      seasonClaims: 0,
      guideDone: 0,
      levelSelectReach: 0,
    },
    badgeMigration: 0,
    badgeAchBackfill: 0,
    badgeWave3Backfill: 0,
    badgeWave4Backfill: 0,
    dailyHub: emptyDailyHubFixture(),
    season: { id: 0, points: 0, best: 0, claimed: [], rollover: null },
    lang: 'en',
    langAt: 0,
    textSize: 'm',
    textSizeAt: 0,
    contrast: false,
    contrastAt: 0,
    mute: false,
    muteAt: 0,
    volSfx: 70,
    volSfxAt: 1765800000000,
    volMusic: 70,
    volMusicAt: 1765800000000,
    muted: false,
    mutedAt: 0,
    calmPlay: false,
    calmPlayAt: 0,
    calmSofter: false,
    calmSofterAt: 0,
    calmNoBg: false,
    calmNoBgAt: 0,
    calmSteady: false,
    calmSteadyAt: 0,
    oneThumb: false,
    oneThumbAt: 0,
  };
  assert.deepEqual(store.current, expected);
  assert.equal(store.storageIssue, 'none');
  assert.equal(store.recovered, false);
  assert.deepEqual(campaign.current, { ...m1Campaign, achievements: { first_light: { at: m1Campaign.achievements.first_light.at, date: '2026-12-13', claim: 'oldtab-1' } } });
  // The backup slot now holds the same fields.
  assert.deepEqual(JSON.parse(storage.getItem('neonDodge.save.backup')), expected);
  assert.deepEqual(JSON.parse(storage.getItem('neonDodge.campaign.backup')), campaign.current);
  // No quarantine key on a clean load.
  assert.equal(storage.getItem('neonDodge.save.unreadable'), null);
  assert.equal(storage.getItem('neonDodge.campaign.unreadable'), null);
});

test('a corrupted main save keeps its raw text and loads from the backup (both stores)', () => {
  const good = m1SaveFixture();
  const goodCampaign = m1CampaignFixture();
  const badSave = '{"v":1,"best":99999,"sparks":7777,"owned":["classic"';
  const badCampaign = '{"version":1,"levels":{"1":{"cleared":true';
  const storage = memoryStorage({
    'neonDodge.save': badSave,
    'neonDodge.save.backup': JSON.stringify(good),
    'neonDodge.campaign': badCampaign,
    'neonDodge.campaign.backup': JSON.stringify(goodCampaign),
  });
  globalThis.window = { localStorage: storage };
  const store = new saveMod.SaveStore();
  const campaign = new campaignMod.CampaignStore();
  assert.equal(storage.getItem('neonDodge.save.unreadable'), badSave, 'raw corrupt save is kept');
  assert.equal(storage.getItem('neonDodge.campaign.unreadable'), badCampaign, 'raw corrupt campaign is kept');
  assert.equal(store.recovered, true);
  assert.equal(store.storageIssue, 'recovered');
  assert.deepEqual(store.current, {
    ...good,
    bestSteady: 0,
    mute: false,
    muteAt: 0,
    volSfx: 70,
    volSfxAt: 1765800000000,
    volMusic: 70,
    volMusicAt: 1765800000000,
    muted: false,
    mutedAt: 0,
    calmPlay: false,
    calmPlayAt: 0,
    softerFx: false,
    softerFxAt: 0,
    stillBg: false,
    stillBgAt: 0,
    steadyField: false,
    steadyFieldAt: 0,
    v: saveMod.SAVE_VERSION,
    dupRefundTotal: 0,
    dupCount: 0,
    music: true,
    musicAt: 0,
    onboarded: true,
    onboardedAt: 1,
    newSeen: {},
    badges: [],
    badgePaid: {},
    achPaid: {
      w4_skins_25: false, w4_skins_75: false, w4_crates_20: false, w4_epic_10: false,
      w4_crate_full: false, w4_daily_25: false, w4_daily_100: false, w4_week_top10: false,
      w4_week_top1: false, w4_season_10: false, w4_season_top: false, w4_calm_10: false,
      w4_calm_50: false, w4_boss1: false, w4_boss2: false, w4_boss3: false, w4_boss4: false,
      w4_level_65: false, w4_level_70: false, w4_inf_60: false, w4_inf_150: false,
      w4_quick_5: false, w4_quick_25: false, w4_duel_power_10: false, w4_duel_power_50: false,
    },
    stats: {
      runs: 0,
      streak: 0,
      bestStreak: 0,
      lastPlayDate: '',
      matches: 0,
      wins: 0,
      sparksEarned: 0,
      bestScore: 0,
      dailyDaysClaimed: 0,
      lastDailyClaimDay: '',
      streakBest: 0,
      flawlessClears: 0,
      revivesUsed: 0,
      quickWins: 0,
      infiniteBestTime: 0,
      ticketRuns: 0,
      hazardsDodged: 0,
      bestCombo: 0,
      cratesOpened: 0,
      duelsFinished: 0,
      seasonBestPoints: 0,
      weeklyBestRank: 0,
      ticketBestLevel: 0,
      ticketInfiniteBestTime: 0,
      skinsOwned: 0,
      cratesTouched: 0,
      epicPlusOwned: 0,
      fullCrateCount: 0,
      dailyQuestsDone: 0,
      weeklyTop10Count: 0,
      weeklyTop1Count: 0,
      seasonBestTier: 0,
      seasonTierCount: 0,
      calmRunsDone: 0,
      boss1Cleared: false,
      boss2Cleared: false,
      boss3Cleared: false,
      boss4Cleared: false,
      levelBestCleared: 0,
      infBestMs: 0,
      quickRoundsDone: 0,
      duelPowerupsUsed: 0,
      calmRuns: 0,
      weeklyPosts: 0,
      seasonClaims: 0,
      guideDone: 0,
      levelSelectReach: 0,
    },
    badgeMigration: 0,
    badgeAchBackfill: 0,
    badgeWave3Backfill: 0,
    badgeWave4Backfill: 0,
    dailyHub: emptyDailyHubFixture(),
    season: { id: 0, points: 0, best: 0, claimed: [], rollover: null },
    lang: 'en',
    langAt: 0,
    textSize: 'm',
    textSizeAt: 0,
    contrast: false,
    contrastAt: 0,
    mute: false,
    muteAt: 0,
    volSfx: 70,
    volSfxAt: 1765800000000,
    volMusic: 70,
    volMusicAt: 1765800000000,
    muted: false,
    mutedAt: 0,
    calmPlay: false,
    calmPlayAt: 0,
    calmSofter: false,
    calmSofterAt: 0,
    calmNoBg: false,
    calmNoBgAt: 0,
    calmSteady: false,
    calmSteadyAt: 0,
    oneThumb: false,
    oneThumbAt: 0,
  });
  assert.equal(campaign.recovered, true);
  assert.deepEqual(campaign.current.levels, goodCampaign.levels);
  assert.deepEqual(campaign.current.unlockedCosmetics, goodCampaign.unlockedCosmetics);
  // Main slots were repaired from the backup.
  assert.deepEqual(JSON.parse(storage.getItem('neonDodge.save')), store.current);
  assert.deepEqual(JSON.parse(storage.getItem('neonDodge.campaign')), campaign.current);
  // The next reload is clean and keeps everything.
  const reloaded = new saveMod.SaveStore();
  const reloadedCampaign = new campaignMod.CampaignStore();
  assert.equal(reloaded.current.sparks, good.sparks);
  assert.equal(reloaded.current.skin, 'ship-void-star');
  assert.equal(reloaded.current.best, good.best);
  assert.equal(reloadedCampaign.current.levels['30'].stars, 1);
});

test('an unreadable save with no backup is never overwritten by defaults', () => {
  const badSave = '{"v":1,"best":5000,"sparks":7777,"owned":["classic"';
  const badCampaign = '{"version":1,"levels":';
  const storage = memoryStorage({
    'neonDodge.save': badSave,
    'neonDodge.save.unreadable': '',
    'neonDodge.best': '5000',
    'neonDodge.campaign': badCampaign,
  });
  storage.removeItem('neonDodge.save.unreadable');
  globalThis.window = { localStorage: storage };
  const store = new saveMod.SaveStore();
  const campaign = new campaignMod.CampaignStore();
  assert.equal(store.storageIssue, 'unreadable');
  assert.equal(campaign.storageIssue, 'unreadable');
  assert.equal(storage.getItem('neonDodge.save.unreadable'), badSave);
  assert.equal(storage.getItem('neonDodge.campaign.unreadable'), badCampaign);
  // A new in-memory action must not write defaults over the raw saves.
  store.earnSparks(50);
  store.setSound(false);
  store.mergeWrite({ sparks: 123, sparksAt: 10 });
  campaign.recordClear(1, 4000, 3, '2026-12-15');
  campaign.unlockAchievement('first_light', '2026-12-15', 1765800000000);
  assert.equal(storage.getItem('neonDodge.save'), badSave, 'main save raw text untouched');
  assert.equal(storage.getItem('neonDodge.campaign'), badCampaign, 'campaign raw text untouched');
  assert.equal(storage.getItem('neonDodge.save.backup'), null, 'no default backup written');
  assert.equal(storage.getItem('neonDodge.campaign.backup'), null, 'no empty campaign backup written');
  // The best mirror was not zeroed either.
  assert.equal(storage.getItem('neonDodge.best'), '5000');
  // Explicit reset is allowed to clear the bad save and quarantine.
  store.resetProgress(true);
  campaign.reset();
  assert.equal(storage.getItem('neonDodge.save.unreadable'), null);
  assert.equal(storage.getItem('neonDodge.campaign.unreadable'), null);
  assert.equal(new saveMod.SaveStore().current.sparks, 0);
  assert.equal(new campaignMod.CampaignStore().current.levels['1'], undefined);
});

test('two tabs, a stale tab and a hidden tab do not wipe the main tab progress', () => {
  const storage = memoryStorage();
  globalThis.window = { localStorage: storage };
  const mainTab = new saveMod.SaveStore();
  mainTab.earnSparks(350);
  mainTab.grantSkin('animal-tabby-cat');
  mainTab.equipSkin('animal-tabby-cat');
  // A stale tab opened before any progress: its in-memory save is still defaults.
  const staleTab = new saveMod.SaveStore();
  // Main tab earns more and equips a skin in the meantime.
  mainTab.earnSparks(250);
  mainTab.grantSkin('car-neon-drift');
  const storedBefore = JSON.parse(storage.getItem('neonDodge.save'));
  assert.equal(storedBefore.sparks, 600);
  assert.ok(storedBefore.owned.includes('animal-tabby-cat') && storedBefore.owned.includes('car-neon-drift'));
  // The hidden/stale tab changes a setting: read-merge-write must keep main tab data.
  staleTab.setSound(false);
  const storedAfterStale = JSON.parse(storage.getItem('neonDodge.save'));
  assert.equal(storedAfterStale.sparks, 600, 'stale tab keeps the merged balance');
  assert.ok(storedAfterStale.owned.includes('animal-tabby-cat') && storedAfterStale.owned.includes('car-neon-drift'), 'stale tab keeps owned skins');
  assert.equal(storedAfterStale.skin, 'animal-tabby-cat', 'stale tab keeps the equipped skin');
  assert.equal(storedAfterStale.sound, false, 'stale tab setting is saved');
  // A storage event refresh in the main tab takes the setting and keeps its progress.
  assert.equal(mainTab.syncFromStorage(), true);
  assert.equal(mainTab.current.sound, false);
  assert.equal(mainTab.current.sparks, 600);
  assert.equal(mainTab.current.best, storedBefore.best);
  // A second tab earning sparks while the main tab is hidden merges upward.
  const otherTab = new saveMod.SaveStore();
  otherTab.earnSparks(40);
  assert.equal(JSON.parse(storage.getItem('neonDodge.save')).sparks, 640);
  // Main tab (hidden) writes a setting: its older in-memory balance must not lower 640.
  mainTab.setVolume(55);
  const merged = JSON.parse(storage.getItem('neonDodge.save'));
  assert.equal(merged.sparks, 640);
  assert.equal(merged.skin, 'animal-tabby-cat');
  assert.ok(merged.owned.includes('car-neon-drift'));
  assert.equal(merged.volume, 55);
  // Campaign store: two tabs and a stale tab never wipe stars.
  const campA = new campaignMod.CampaignStore();
  const campB = new campaignMod.CampaignStore();
  campA.recordClear(5, 6000, 3, '2026-12-15');
  const staleCamp = new campaignMod.CampaignStore();
  staleCamp.recordClear(1, 4000, 2, '2026-12-15');
  campB.recordClear(6, 7000, 3, '2026-12-15');
  const storedCamp = JSON.parse(storage.getItem('neonDodge.campaign'));
  assert.equal(storedCamp.levels['1'].stars, 2);
  assert.equal(storedCamp.levels['5'].stars, 3);
  assert.equal(storedCamp.levels['6'].stars, 3);
  // A hidden tab refresh reads all three clears and does not write an older copy.
  const rawBefore = storage.getItem('neonDodge.campaign');
  campA.syncFromStorage();
  assert.equal(campA.current.levels['6'].stars, 3);
  assert.equal(storage.getItem('neonDodge.campaign'), rawBefore);
});

test('blocked storage never writes defaults over a good save, and writes recover later', () => {
  const good = m1SaveFixture();
  const goodCampaign = m1CampaignFixture();
  const storage = memoryStorage({
    'neonDodge.save': JSON.stringify(good),
    'neonDodge.campaign': JSON.stringify(goodCampaign),
  });
  globalThis.window = { localStorage: storage };
  // Reads and writes throw (blocked / private tab) while the good save is in storage.
  storage.state.blockRead = true;
  storage.state.blockWrite = true;
  const blocked = new saveMod.SaveStore();
  const blockedCampaign = new campaignMod.CampaignStore();
  assert.equal(blocked.storageIssue, 'blocked');
  assert.equal(blockedCampaign.storageIssue, 'blocked');
  // Storage becomes available again in the same session: in-memory actions still must not
  // overwrite the good save with the defaults the blocked boot saw.
  storage.state.blockRead = false;
  storage.state.blockWrite = false;
  blocked.earnSparks(10);
  blocked.setSound(true);
  blockedCampaign.recordClear(1, 1000, 1, '2026-12-15');
  assert.deepEqual(JSON.parse(storage.getItem('neonDodge.save')), good, 'good main save is untouched');
  assert.deepEqual(JSON.parse(storage.getItem('neonDodge.campaign')), goodCampaign, 'good campaign is untouched');
  // A fresh load sees the original good progress.
  const reload = new saveMod.SaveStore();
  const reloadCampaign = new campaignMod.CampaignStore();
  assert.equal(reload.current.sparks, good.sparks);
  assert.equal(reload.current.skin, 'ship-void-star');
  assert.equal(reloadCampaign.current.levels['15'].stars, 2);

  // Write-only failure (private mode style): reads work, writes throw, no overwrite happens.
  storage.state.blockWrite = true;
  const writeFail = new saveMod.SaveStore();
  assert.equal(writeFail.storageIssue, 'blocked', 'write failure is detected even on the boot mirror write');
  writeFail.earnSparks(100);
  assert.equal(writeFail.storageIssue, 'blocked');
  assert.equal(writeFail.current.sparks, good.sparks + 100, 'in-memory save still works');
  storage.state.blockWrite = false;
  assert.equal(JSON.parse(storage.getItem('neonDodge.save')).sparks, good.sparks, 'stored save is the last good copy');
  const reloadAgain = new saveMod.SaveStore();
  assert.equal(reloadAgain.current.sparks, good.sparks);
  assert.equal(reloadAgain.current.skin, 'ship-void-star');
});

test('explicit reset clears the backup so old progress cannot come back', () => {
  const good = m1SaveFixture();
  const storage = memoryStorage({
    'neonDodge.save': '{"v":1,"best":500,"sparks":777',
    'neonDodge.save.backup': JSON.stringify(good),
  });
  globalThis.window = { localStorage: storage };
  const store = new saveMod.SaveStore();
  assert.equal(store.recovered, true);
  assert.equal(store.current.sparks, good.sparks);
  const reset = store.resetProgress(true);
  assert.equal(reset.sparks, 0);
  assert.equal(JSON.parse(storage.getItem('neonDodge.save')).sparks, 0);
  assert.equal(JSON.parse(storage.getItem('neonDodge.save.backup')).sparks, 0);
  assert.equal(storage.getItem('neonDodge.save.unreadable'), null);
  const reload = new saveMod.SaveStore();
  assert.equal(reload.current.sparks, 0);
  assert.equal(reload.current.best, 0);
  assert.equal(reload.recovered, false);
});
