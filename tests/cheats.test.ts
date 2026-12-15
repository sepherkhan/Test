import { beforeEach, describe, expect, it } from 'vitest';
import { applyCheatCode, CHEAT_CODES, CHEAT_SPARKS_CAP } from '../src/cheats';
import { CampaignStore, clearedLevelSet } from '../src/game/campaignSave';
import { STORAGE_KEYS } from '../src/game/config';
import { goldFor, isLevelOpen, MAX_LEVEL, nextLevelFor, silverFor, skinRewardKey } from '../src/game/levels';
import { SaveStore } from '../src/game/save';
import { ALL_SKINS } from '../src/game/skins';

function storageSnapshot(): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i);
    if (key !== null) out[key] = window.localStorage.getItem(key) ?? '';
  }
  return out;
}

/** Seed a realistic save with settings, sparks, a bought skin, campaign progress and identity. */
function seedProgress(): void {
  const save = new SaveStore();
  save.mergeWrite({
    best: 4321,
    sparks: 120,
    daily: ['2026-01-02'],
    sound: false,
    volume: 35,
    ballSpeed: 125,
    controls: 'keys',
    leftHanded: true,
    shake: 'low',
    theme: 'teal',
  });
  save.grantSkin('ember');
  save.equipSkin('ember');

  const campaign = new CampaignStore();
  campaign.setLevel(1, { cleared: true, stars: 2, best: 1200 });
  campaign.mergeWrite({ unlockedCosmetics: ['theme:neonvoid'], daily: ['2026-01-02'] });
  campaign.unlockAchievement('first_light', '2026-01-02', 1767312000000);

  window.localStorage.setItem(STORAGE_KEYS.username, 'Tester');
  window.localStorage.setItem(
    STORAGE_KEYS.leaderboard,
    JSON.stringify([
      { username: 'Tester', score: 4321, level: 3 },
      { username: 'Other', score: 900, level: 2 },
    ]),
  );
}

function readSave(): ReturnType<SaveStore['readStored']> {
  return new SaveStore().readStored();
}

function readCampaign(): ReturnType<CampaignStore['readStored']> {
  return new CampaignStore().readStored();
}

describe('cheat code list', () => {
  it('exports all five cheat code definitions', () => {
    const patterns = CHEAT_CODES.map((c) => c.pattern);
    expect(patterns).toEqual(expect.arrayContaining(['UNLOCKALL', 'SPARKS<number>', 'ALLSKINS', 'STARS25', 'RESETPROGRESS']));
    expect(CHEAT_CODES).toHaveLength(5);
    for (const info of CHEAT_CODES) {
      expect(info.code.length).toBeGreaterThan(0);
      expect(info.description.length).toBeGreaterThan(0);
    }
  });
});

describe('UNLOCKALL', () => {
  beforeEach(() => window.localStorage.clear());

  it('unlocks every campaign level with 3 stars', () => {
    const result = applyCheatCode('UNLOCKALL');
    expect(result.ok).toBe(true);
    expect(result.message.length).toBeGreaterThan(0);

    const campaign = readCampaign();
    expect(Object.keys(campaign.levels)).toHaveLength(MAX_LEVEL);
    for (let level = 1; level <= MAX_LEVEL; level++) {
      const prog = campaign.levels[String(level)];
      expect(prog).toBeDefined();
      expect(prog.cleared).toBe(true);
      expect(prog.stars).toBe(3);
      expect(prog.best).toBe(goldFor(level));
    }

    const cleared = clearedLevelSet(campaign);
    for (let level = 1; level <= MAX_LEVEL; level++) {
      expect(isLevelOpen(level, cleared)).toBe(true);
    }
    expect(nextLevelFor(cleared)).toBeNull();
  });

  it('persists all unlocked levels after a reload', () => {
    expect(applyCheatCode('UNLOCKALL').ok).toBe(true);
    const reloaded = new CampaignStore().current;
    expect(Object.keys(reloaded.levels)).toHaveLength(MAX_LEVEL);
    for (let level = 1; level <= MAX_LEVEL; level++) {
      expect(reloaded.levels[String(level)]?.cleared).toBe(true);
      expect(reloaded.levels[String(level)]?.stars).toBe(3);
    }
  });
});

describe('SPARKS<number>', () => {
  beforeEach(() => window.localStorage.clear());

  it('adds the requested number of SPARKS to the stored balance', () => {
    const save = new SaveStore();
    save.earnSparks(75);

    const result = applyCheatCode('SPARKS250');
    expect(result.ok).toBe(true);
    expect(readSave().sparks).toBe(325);
  });

  it('caps one use at 1,000,000 SPARKS per use', () => {
    expect(CHEAT_SPARKS_CAP).toBe(1_000_000);
    expect(applyCheatCode('SPARKS2000000').ok).toBe(true);
    expect(readSave().sparks).toBe(1_000_000);

    // The cap is per use, not a total balance cap.
    expect(applyCheatCode('SPARKS1500').ok).toBe(true);
    expect(readSave().sparks).toBe(1_001_500);
  });

  it('accepts exactly the 1,000,000 cap without cutting it short', () => {
    const result = applyCheatCode('SPARKS1000000');
    expect(result.ok).toBe(true);
    expect(readSave().sparks).toBe(1_000_000);
  });

  it('caps a number too large to represent at 1,000,000', () => {
    const result = applyCheatCode(`SPARKS${'9'.repeat(400)}`);
    expect(result.ok).toBe(true);
    expect(readSave().sparks).toBe(CHEAT_SPARKS_CAP);
  });

  it('adds nothing for SPARKS0 but still accepts it as a number', () => {
    const result = applyCheatCode('SPARKS0');
    expect(result.ok).toBe(true);
    expect(readSave().sparks).toBe(0);
  });

  it('persists the new balance after a reload', () => {
    expect(applyCheatCode('SPARKS4200').ok).toBe(true);
    const reloaded = new SaveStore().readStored();
    expect(reloaded.sparks).toBe(4200);
  });
});

describe('ALLSKINS', () => {
  beforeEach(() => window.localStorage.clear());

  it('gives every box skin as owned', () => {
    const result = applyCheatCode('ALLSKINS');
    expect(result.ok).toBe(true);
    expect(result.message.length).toBeGreaterThan(0);

    const save = readSave();
    const expected = ALL_SKINS.map((skin) => skin.id).sort();
    expect(save.owned.slice().sort()).toEqual(expected);
    for (const skin of ALL_SKINS) expect(save.owned).toContain(skin.id);

    const campaign = readCampaign();
    for (const skin of ALL_SKINS) {
      expect(campaign.unlockedCosmetics).toContain(skinRewardKey(skin.id));
    }
  });

  it('persists all owned skins after a reload', () => {
    expect(applyCheatCode('ALLSKINS').ok).toBe(true);
    const reloaded = new SaveStore().current;
    expect(reloaded.owned.slice().sort()).toEqual(ALL_SKINS.map((skin) => skin.id).sort());
  });
});

describe('STARS25', () => {
  beforeEach(() => window.localStorage.clear());

  it('gives exactly 2 stars on levels 1 to 25 and unlocks level 26 only', () => {
    const result = applyCheatCode('STARS25');
    expect(result.ok).toBe(true);
    expect(result.message.length).toBeGreaterThan(0);

    const campaign = readCampaign();
    for (let level = 1; level <= 25; level++) {
      const prog = campaign.levels[String(level)];
      expect(prog).toBeDefined();
      expect(prog.cleared).toBe(true);
      expect(prog.stars).toBe(2);
      expect(prog.best).toBe(silverFor(level));
    }
    for (let level = 26; level <= MAX_LEVEL; level++) {
      expect(campaign.levels[String(level)]).toBeUndefined();
    }

    const cleared = clearedLevelSet(campaign);
    expect(cleared.has(25)).toBe(true);
    expect(cleared.has(26)).toBe(false);
    expect(isLevelOpen(26, cleared)).toBe(true);
    expect(isLevelOpen(27, cleared)).toBe(false);
    expect(nextLevelFor(cleared)).toBe(26);
  });

  it('does not change the main save', () => {
    seedProgress();
    const before = readSave();
    expect(applyCheatCode('STARS25').ok).toBe(true);
    expect(readSave()).toEqual(before);
  });

  it('persists the stars and level-26 unlock after a reload', () => {
    expect(applyCheatCode('STARS25').ok).toBe(true);
    const reloaded = new CampaignStore().current;
    for (let level = 1; level <= 25; level++) {
      expect(reloaded.levels[String(level)]?.stars).toBe(2);
    }
    expect(isLevelOpen(26, clearedLevelSet(reloaded))).toBe(true);
    expect(isLevelOpen(27, clearedLevelSet(reloaded))).toBe(false);
  });

  it('does not touch existing progress on levels 26 to 60', () => {
    const campaign = new CampaignStore();
    campaign.setLevel(26, { cleared: false, stars: 1, best: 9100 });
    campaign.setLevel(30, { cleared: true, stars: 3, best: 12760 });
    campaign.setLevel(55, { cleared: true, stars: 1, best: 21000 });
    campaign.setLevel(60, { cleared: true, stars: 2, best: 26000 });

    const result = applyCheatCode('STARS25');
    expect(result.ok).toBe(true);
    const stored = new CampaignStore().readStored();
    for (let level = 1; level <= 25; level++) {
      expect(stored.levels[String(level)]).toEqual({ cleared: true, stars: 2, best: silverFor(level) });
    }
    expect(stored.levels['26']).toEqual({ cleared: false, stars: 1, best: 9100 });
    expect(stored.levels['30']).toEqual({ cleared: true, stars: 3, best: 12760 });
    expect(stored.levels['55']).toEqual({ cleared: true, stars: 1, best: 21000 });
    expect(stored.levels['60']).toEqual({ cleared: true, stars: 2, best: 26000 });
    for (const level of [27, 28, 29, 31, 32, 40, 50, 54, 56, 59]) {
      expect(stored.levels[String(level)]).toBeUndefined();
    }
  });
});

describe('RESETPROGRESS', () => {
  beforeEach(() => {
    window.localStorage.clear();
    seedProgress();
  });

  it('does the normal reset: keeps SPARKS, bought skins and settings; clears progress and identity', () => {
    const before = readSave();
    const result = applyCheatCode('RESETPROGRESS');
    expect(result.ok).toBe(true);
    expect(result.message.length).toBeGreaterThan(0);

    const save = readSave();
    expect(save.best).toBe(0);
    expect(save.daily).toEqual([]);
    expect(save.sparks).toBe(before.sparks);
    expect(save.owned).toContain('classic');
    expect(save.owned).toContain('ember');
    expect(save.owned).not.toContain('volt');
    expect(save.skin).toBe('ember');
    expect(save.sound).toBe(false);
    expect(save.volume).toBe(35);
    expect(save.ballSpeed).toBe(125);
    expect(save.controls).toBe('keys');
    expect(save.leftHanded).toBe(true);
    expect(save.shake).toBe('low');
    expect(save.theme).toBe('teal');

    const campaign = readCampaign();
    expect(campaign.levels).toEqual({});
    expect(campaign.unlockedCosmetics).toEqual([]);
    expect(campaign.achievements).toEqual({});
    expect(campaign.daily).toEqual([]);

    expect(window.localStorage.getItem(STORAGE_KEYS.best)).toBe('0');
    expect(window.localStorage.getItem(STORAGE_KEYS.username)).toBe('');
    const rows = JSON.parse(window.localStorage.getItem(STORAGE_KEYS.leaderboard) ?? '[]') as Array<{ username: string }>;
    expect(rows.map((r) => r.username)).toEqual(['Other']);
  });

  it('persists the reset after a reload', () => {
    expect(applyCheatCode('RESETPROGRESS').ok).toBe(true);
    const save = new SaveStore().readStored();
    const campaign = new CampaignStore().readStored();
    expect(save.best).toBe(0);
    expect(save.sparks).toBe(120);
    expect(campaign.levels).toEqual({});
    expect(campaign.achievements).toEqual({});
    expect(window.localStorage.getItem(STORAGE_KEYS.username)).toBe('');
  });
});

describe('case-insensitive and trimmed codes', () => {
  beforeEach(() => window.localStorage.clear());

  it.each([
    ['  unlockall  ', 'UNLOCKALL'],
    ['\tSpArKs750\n', 'SPARKS750'],
    [' allskins ', 'ALLSKINS'],
    ['  stars25  ', 'STARS25'],
    [' resetprogress ', 'RESETPROGRESS'],
  ])('accepts %j', (raw) => {
    const result = applyCheatCode(raw);
    expect(result.ok).toBe(true);
    expect(result.message.length).toBeGreaterThan(0);
  });

  it('lower-case and padded codes apply the same changes', () => {
    expect(applyCheatCode('  unlockall  ').ok).toBe(true);
    expect(Object.keys(readCampaign().levels)).toHaveLength(MAX_LEVEL);

    window.localStorage.clear();
    expect(applyCheatCode('\tsparks750\n').ok).toBe(true);
    expect(readSave().sparks).toBe(750);

    window.localStorage.clear();
    expect(applyCheatCode(' allskins ').ok).toBe(true);
    expect(readSave().owned).toHaveLength(ALL_SKINS.length);

    window.localStorage.clear();
    expect(applyCheatCode('  stars25  ').ok).toBe(true);
    expect(readCampaign().levels['25']?.stars).toBe(2);

    window.localStorage.clear();
    seedProgress();
    expect(applyCheatCode(' resetprogress ').ok).toBe(true);
    expect(readCampaign().levels).toEqual({});
  });
});

describe('bad codes', () => {
  beforeEach(() => {
    window.localStorage.clear();
    seedProgress();
  });

  it.each([
    'NONSENSE',
    '',
    '   ',
    'SPARKS',
    'SPARKSabc',
    'SPARKS-100',
    'SPARKS12.5',
    'SPARKS 500',
    'SPARKS_500',
    'SPARKS500extra',
    'UNLOCKALL2',
    'ALLSKINS!',
    'STARS25X',
    'RESETPROGRESSX',
  ])('rejects %j with ok:false and changes nothing', (raw) => {
    const before = storageSnapshot();
    const result = applyCheatCode(raw);
    expect(result.ok).toBe(false);
    expect(result.message.length).toBeGreaterThan(0);
    expect(storageSnapshot()).toEqual(before);
  });
});
