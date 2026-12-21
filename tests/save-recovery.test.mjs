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
  const state = { blockRead: false, blockWrite: false, dropWrite: false };
  const storage = {
    state,
    getItem(key) {
      if (state.blockRead) throw new Error('SecurityError');
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      if (state.blockWrite) throw new Error('QuotaExceededError');
      if (state.dropWrite) return;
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
    tabSessions: 0,
    tabSaveNoticeSeen: false,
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
    tabSessions: 0,
    tabSaveNoticeSeen: false,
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

function currentSaveFixture(overrides = {}) {
  return {
    ...saveMod.defaultSave(),
    best: 5400,
    sparks: 800,
    onboarded: true,
    updatedAt: 1_700_000_000_000,
    ...overrides,
  };
}

test('normal save and load round trip keeps the save and its last-good backup identical', () => {
  const storage = memoryStorage();
  globalThis.window = { localStorage: storage };
  const store = new saveMod.SaveStore();
  store.mergeWrite({
    best: 7654,
    sparks: 321,
    sound: false,
    volume: 42,
    volSfx: 42,
    volMusic: 30,
    ballSpeed: 120,
    controls: 'keys',
    theme: 'teal',
    textSize: 'l',
    contrast: true,
  });
  store.grantSkin('animal-tabby-cat');
  store.equipSkin('animal-tabby-cat');

  const rawMain = storage.getItem('neonDodge.save');
  const rawBackup = storage.getItem('neonDodge.save.backup');
  assert.ok(rawMain, 'stored save text exists');
  assert.equal(rawBackup, rawMain, 'backup is the newest confirmed complete write');
  const stored = JSON.parse(rawMain);
  const reloaded = new saveMod.SaveStore();
  assert.equal(reloaded.storageIssue, 'none');
  assert.equal(reloaded.current.best, 7654);
  assert.equal(reloaded.current.sparks, 321);
  assert.equal(reloaded.current.sound, false);
  assert.equal(reloaded.current.volSfx, 42);
  assert.equal(reloaded.current.volMusic, 30);
  assert.equal(reloaded.current.ballSpeed, 120);
  assert.equal(reloaded.current.controls, 'keys');
  assert.equal(reloaded.current.theme, 'teal');
  assert.equal(reloaded.current.textSize, 'l');
  assert.equal(reloaded.current.contrast, true);
  assert.equal(reloaded.current.skin, 'animal-tabby-cat');
  assert.ok(reloaded.current.owned.includes('animal-tabby-cat'));
  assert.equal(reloaded.current.v, saveMod.SAVE_VERSION);
  assert.equal(JSON.parse(storage.getItem('neonDodge.save.backup')).best, stored.best);
});

test('corrupt JSON main save keeps the bad raw text and loads the backup', () => {
  const good = currentSaveFixture({ best: 6000, sparks: 750 });
  const bad = '{"v":3,"best":99999,"sparks":777,"owned":';
  const storage = memoryStorage({
    'neonDodge.save': bad,
    'neonDodge.save.backup': JSON.stringify(good),
  });
  globalThis.window = { localStorage: storage };
  const store = new saveMod.SaveStore();
  assert.equal(storage.getItem('neonDodge.save.unreadable'), bad);
  assert.equal(store.recovered, true);
  assert.equal(store.storageIssue, 'recovered');
  assert.equal(store.current.best, 6000);
  assert.equal(store.current.sparks, 750);
  assert.equal(JSON.parse(storage.getItem('neonDodge.save')).best, 6000);
});

test('truncated JSON main save never wins over the last complete backup', () => {
  const good = currentSaveFixture({ best: 6200, sparks: 640 });
  const truncated = JSON.stringify({ ...good, best: 99999, sparks: 1, owned: ['animal-tabby-cat'] }).slice(0, 96);
  const storage = memoryStorage({
    'neonDodge.save': truncated,
    'neonDodge.save.backup': JSON.stringify(good),
  });
  globalThis.window = { localStorage: storage };
  const store = new saveMod.SaveStore();
  assert.equal(store.recovered, true);
  assert.equal(store.current.best, 6200);
  assert.equal(store.current.sparks, 640);
  assert.notEqual(store.current.best, 99999);
  assert.equal(storage.getItem('neonDodge.save.unreadable'), truncated);
  assert.equal(JSON.parse(storage.getItem('neonDodge.save')).best, 6200);
});

test('missing keys load without wiping the fields that are still good', () => {
  const noBackup = memoryStorage({
    'neonDodge.save': JSON.stringify({
      v: 3,
      best: 4321,
      owned: ['animal-tabby-cat'],
      skin: 'animal-tabby-cat',
      updatedAt: 200,
    }),
  });
  globalThis.window = { localStorage: noBackup };
  const store = new saveMod.SaveStore();
  assert.equal(store.storageIssue, 'none');
  assert.equal(store.current.best, 4321);
  assert.equal(store.current.sparks, 0);
  assert.equal(store.current.skin, 'animal-tabby-cat');
  assert.ok(store.current.owned.includes('animal-tabby-cat'));
  assert.equal(JSON.parse(noBackup.getItem('neonDodge.save')).best, 4321);

  // With a complete backup, a main missing core keys is a half write: the backup wins.
  const goodMain = {
    v: 3,
    best: 4321,
    owned: ['animal-tabby-cat'],
    skin: 'animal-tabby-cat',
    updatedAt: 500,
  };
  const backup = currentSaveFixture({
    best: 100,
    sparks: 555,
    owned: [...saveMod.defaultSave().owned, 'animal-tabby-cat'],
    skin: 'animal-tabby-cat',
    updatedAt: 100,
  });
  const storage = memoryStorage({
    'neonDodge.save': JSON.stringify(goodMain),
    'neonDodge.save.backup': JSON.stringify(backup),
  });
  globalThis.window = { localStorage: storage };
  const repaired = new saveMod.SaveStore();
  assert.equal(repaired.recovered, true);
  assert.equal(repaired.current.best, 100, 'complete backup beats a half write');
  assert.equal(repaired.current.sparks, 555);
  assert.equal(repaired.current.skin, 'animal-tabby-cat');
  assert.equal(JSON.parse(storage.getItem('neonDodge.save')).sparks, 555);
});

test('wrong field types keep the good parts and fall back safely for bad parts', () => {
  const storage = memoryStorage({
    'neonDodge.save': JSON.stringify({
      v: 3,
      best: 2468,
      sparks: { bad: true },
      volume: 'loud',
      daily: 'not-an-array',
      owned: ['animal-tabby-cat'],
      skin: 'animal-tabby-cat',
      updatedAt: 500,
    }),
    'neonDodge.save.backup': JSON.stringify(
      currentSaveFixture({
        best: 100,
        sparks: 777,
        owned: [...saveMod.defaultSave().owned, 'animal-tabby-cat'],
        skin: 'animal-tabby-cat',
        updatedAt: 100,
      }),
    ),
  });
  globalThis.window = { localStorage: storage };
  const store = new saveMod.SaveStore();
  assert.equal(store.storageIssue, 'none');
  assert.equal(store.current.best, 2468, 'good main best is kept');
  assert.equal(store.current.sparks, 777, 'bad sparks come from the backup');
  assert.equal(store.current.volume, 70);
  assert.equal(store.current.volSfx, 70);
  assert.equal(store.current.skin, 'animal-tabby-cat');
  assert.ok(Array.isArray(store.current.daily));
  assert.ok(store.current.owned.includes('animal-tabby-cat'));

  const noBackup = memoryStorage({
    'neonDodge.save': JSON.stringify({
      v: 3,
      best: 2468,
      sparks: 'many',
      owned: ['animal-tabby-cat'],
      skin: 'animal-tabby-cat',
      updatedAt: 500,
    }),
  });
  globalThis.window = { localStorage: noBackup };
  const fallback = new saveMod.SaveStore();
  assert.equal(fallback.current.best, 2468);
  assert.equal(fallback.current.sparks, 0);
  assert.ok(fallback.current.owned.includes('animal-tabby-cat'));
});

test('out-of-range numbers are clamped to player-facing ranges and good fields stay', () => {
  const storage = memoryStorage({
    'neonDodge.save': JSON.stringify(
      currentSaveFixture({
        best: -50,
        bestSteady: 9_999_999_999,
        sparks: 9_999_999_999,
        volume: 999,
        volSfx: -5,
        volMusic: 150,
        ballSpeed: 999,
        controls: 'nonsense',
        premiumPity: 77,
        owned: [...saveMod.defaultSave().owned, 'animal-tabby-cat'],
        skin: 'animal-tabby-cat',
      }),
    ),
  });
  globalThis.window = { localStorage: storage };
  const store = new saveMod.SaveStore();
  const s = store.current;
  assert.equal(s.best, 0);
  assert.equal(s.bestSteady, saveMod.MAX_SAVE_BALANCE);
  assert.equal(s.sparks, saveMod.MAX_SAVE_BALANCE);
  assert.ok(s.volume >= 0 && s.volume <= 100);
  assert.ok(s.volSfx >= 0 && s.volSfx <= 100);
  assert.ok(s.volMusic >= 0 && s.volMusic <= 100);
  assert.ok(s.ballSpeed >= saveMod.BALL_SPEED_MIN && s.ballSpeed <= saveMod.BALL_SPEED_MAX);
  assert.equal(s.controls, 'drag');
  assert.ok(s.premiumPity >= 0 && s.premiumPity <= 9);
  assert.equal(s.skin, 'animal-tabby-cat');
  assert.ok(s.owned.includes('animal-tabby-cat'));
  const stored = JSON.parse(storage.getItem('neonDodge.save'));
  assert.ok(stored.sparks <= saveMod.MAX_SAVE_BALANCE);
  assert.ok(stored.best >= 0);
});

test('a version 4 save is kept untouched, not downgraded, and reports newer (save + campaign)', () => {
  const v4 = { ...currentSaveFixture({ best: 77777, sparks: 8888 }), v: 4, futureField: { kept: true } };
  const backup = currentSaveFixture({ best: 1234, sparks: 200, updatedAt: 50 });
  const rawV4 = JSON.stringify(v4);
  const rawBackup = JSON.stringify(backup);
  const storage = memoryStorage({
    'neonDodge.save': rawV4,
    'neonDodge.save.backup': rawBackup,
  });
  globalThis.window = { localStorage: storage };
  const store = new saveMod.SaveStore();
  assert.equal(store.storageIssue, 'newer');
  assert.equal(store.requiresUpdate, true);
  assert.equal(store.newerVersion, 4);
  assert.equal(store.recovered, false);
  assert.notEqual(store.current.best, 77777, 'the newer save is not downgraded into memory');
  assert.equal(storage.getItem('neonDodge.save'), rawV4);
  assert.equal(storage.getItem('neonDodge.save.backup'), rawBackup);
  assert.equal(storage.getItem('neonDodge.save.unreadable'), null);

  store.earnSparks(500);
  store.setSound(false);
  store.mergeWrite({ best: 999999, sparks: 1, updatedAt: 2 });
  store.resetProgress(true);
  assert.equal(storage.getItem('neonDodge.save'), rawV4, 'normal actions and resets never overwrite a newer save');
  assert.equal(storage.getItem('neonDodge.save.backup'), rawBackup);

  // A newer save in the backup slot is protected too.
  const backupNewer = memoryStorage({
    'neonDodge.save': JSON.stringify(backup),
    'neonDodge.save.backup': rawV4,
  });
  globalThis.window = { localStorage: backupNewer };
  const store2 = new saveMod.SaveStore();
  assert.equal(store2.storageIssue, 'newer');
  store2.earnSparks(10);
  assert.equal(backupNewer.getItem('neonDodge.save.backup'), rawV4);
  assert.equal(JSON.parse(backupNewer.getItem('neonDodge.save')).v, saveMod.SAVE_VERSION);

  // Campaign version 2 follows the same rule.
  const rawCampaign = JSON.stringify({
    version: 2,
    levels: { '1': { cleared: true, stars: 3, best: 9999 } },
    unlockedCosmetics: ['skin:volt'],
    achievements: {},
    daily: [],
    futureCampaignField: true,
  });
  const campaignStorage = memoryStorage({ 'neonDodge.campaign': rawCampaign });
  globalThis.window = { localStorage: campaignStorage };
  const campaign = new campaignMod.CampaignStore();
  assert.equal(campaign.storageIssue, 'newer');
  assert.equal(campaign.newerVersion, 2);
  campaign.recordClear(2, 5000, 3, '2026-12-20');
  campaign.mergeWrite({ levels: { '3': { cleared: true, stars: 3, best: 1 } } });
  campaign.reset();
  assert.equal(campaignStorage.getItem('neonDodge.campaign'), rawCampaign);
  assert.equal(campaignStorage.getItem('neonDodge.campaign.backup'), null);
});

test('half-written save never wins and the complete backup is restored', () => {
  const good = currentSaveFixture({ best: 6200, sparks: 640, sound: false });
  const candidate = JSON.stringify({ ...good, best: 99999, sparks: 1 });
  const half = candidate.slice(0, 96);
  assert.ok(half.includes('99999'));
  const storage = memoryStorage({
    'neonDodge.save': half,
    'neonDodge.save.backup': JSON.stringify(good),
  });
  globalThis.window = { localStorage: storage };
  const store = new saveMod.SaveStore();
  assert.equal(store.recovered, true);
  assert.equal(store.current.best, 6200);
  assert.equal(store.current.sparks, 640);
  assert.equal(store.current.sound, false);
  assert.equal(storage.getItem('neonDodge.save.unreadable'), half);
  const repaired = JSON.parse(storage.getItem('neonDodge.save'));
  assert.equal(repaired.best, 6200);
  assert.equal(repaired.sparks, 640);
  assert.equal(repaired.sound, false);
});

test('quota exceeded on write keeps both stored copies and the in-memory save still works', () => {
  const storage = memoryStorage();
  globalThis.window = { localStorage: storage };
  const store = new saveMod.SaveStore();
  store.mergeWrite({ best: 3000, sparks: 100 });
  const mainBefore = storage.getItem('neonDodge.save');
  const backupBefore = storage.getItem('neonDodge.save.backup');
  assert.equal(JSON.parse(mainBefore).sparks, 100);

  storage.state.blockWrite = true;
  store.earnSparks(500);
  store.setSound(false);
  assert.equal(store.current.sparks, 600, 'in-memory save still updates');
  assert.equal(store.storageIssue, 'blocked');
  assert.equal(storage.getItem('neonDodge.save'), mainBefore, 'main save is still the last good copy');
  assert.equal(storage.getItem('neonDodge.save.backup'), backupBefore, 'backup is not touched on a failed write');

  storage.state.blockWrite = false;
  const reloaded = new saveMod.SaveStore();
  assert.equal(reloaded.current.sparks, 100);
  assert.equal(reloaded.current.best, 3000);
  assert.equal(reloaded.current.sound, true);
});

test('backup is refreshed only after the new save is confirmed by read-back', () => {
  const storage = memoryStorage();
  globalThis.window = { localStorage: storage };
  const store = new saveMod.SaveStore();
  store.mergeWrite({ best: 3000, sparks: 100 });
  const mainBefore = storage.getItem('neonDodge.save');
  const backupBefore = storage.getItem('neonDodge.save.backup');

  // Storage silently drops the write (no throw): the read-back check must catch it.
  storage.state.dropWrite = true;
  const next = store.mergeWrite({ best: 9999 });
  assert.equal(next.best, 9999);
  assert.equal(store.storageIssue, 'blocked');
  assert.equal(storage.getItem('neonDodge.save'), mainBefore);
  assert.equal(storage.getItem('neonDodge.save.backup'), backupBefore, 'old backup stays last-good');

  storage.state.dropWrite = false;
  const reloaded = new saveMod.SaveStore();
  assert.equal(reloaded.current.best, 3000);
  assert.equal(reloaded.current.sparks, 100);
});

test('two tabs: newest complete write wins and a half write never wins', () => {
  const storage = memoryStorage();
  globalThis.window = { localStorage: storage };
  const tabA = new saveMod.SaveStore();
  tabA.earnSparks(200);
  tabA.grantSkin('animal-tabby-cat');
  tabA.equipSkin('animal-tabby-cat');
  const staleTab = new saveMod.SaveStore();
  tabA.earnSparks(300);
  const complete = JSON.parse(storage.getItem('neonDodge.save'));
  assert.equal(complete.sparks, 500);

  staleTab.setSound(false);
  const merged = JSON.parse(storage.getItem('neonDodge.save'));
  assert.equal(merged.sparks, 500, 'stale tab keeps the newest complete balance');
  assert.equal(merged.sound, false, 'stale tab setting is saved');
  assert.ok(merged.owned.includes('animal-tabby-cat'));
  assert.equal(merged.skin, 'animal-tabby-cat');

  // A half write never wins over that complete backup.
  storage.setItem('neonDodge.save', '{"v":3,"best":99999,"sparks":777');
  const afterHalf = new saveMod.SaveStore();
  assert.equal(afterHalf.recovered, true);
  assert.equal(afterHalf.current.sparks, 500);
  assert.equal(afterHalf.current.best, complete.best);
  assert.notEqual(afterHalf.current.best, 99999);

  // A valid-JSON half write missing core keys with a newer updatedAt also loses to the backup.
  const halfJson = JSON.stringify({ v: 3, best: 99999, updatedAt: Date.now() + 10000 });
  storage.setItem('neonDodge.save', halfJson);
  const afterHalfJson = new saveMod.SaveStore();
  assert.equal(afterHalfJson.recovered, true);
  assert.equal(afterHalfJson.current.best, complete.best);
  assert.equal(afterHalfJson.current.sparks, 500);
});
