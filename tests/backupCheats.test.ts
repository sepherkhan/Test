import { beforeEach, describe, expect, it } from 'vitest';
import { encodeSaveCode, importSaveCode } from '../src/backupCode';
import { applyCheatCode } from '../src/cheats';
import { CampaignStore } from '../src/game/campaignSave';
import { STORAGE_KEYS } from '../src/game/config';
import { SaveStore, sameSave } from '../src/game/save';
import { ALL_SKINS } from '../src/game/skins';

function storageSnapshot(): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i);
    if (key !== null) out[key] = window.localStorage.getItem(key) ?? '';
  }
  return out;
}

describe('cheat codes with the save backup slot and backup code', () => {
  beforeEach(() => window.localStorage.clear());

  it('round-trips a save changed by cheat codes to a fresh device', () => {
    const save = new SaveStore();
    save.mergeWrite({
      best: 3210,
      sparks: 50,
      sound: false,
      volume: 65,
      ballSpeed: 110,
      controls: 'pads',
      theme: 'teal',
    });
    save.grantSkin('animal-tabby-cat');
    save.equipSkin('animal-tabby-cat');

    expect(applyCheatCode('SPARKS9876').ok).toBe(true);
    expect(applyCheatCode('ALLSKINS').ok).toBe(true);
    const before = new SaveStore().readStored();
    expect(before.sparks).toBe(50 + 9876);

    const code = encodeSaveCode();
    window.localStorage.clear();

    const result = importSaveCode(code);
    expect(result.ok).toBe(true);
    const after = new SaveStore().readStored();
    // Import runs checkAchievements once: all 120 owned skins pay the 5 wave-2 Crate Collector
    // badges (250 SPARKS) plus wave-3 Thirty Skins (40) and Sixty Skins (60) while the cheated
    // save itself never paid anything. (Spec ach_skins100 is dropped: wave-2 ach_col_100 owns the rule.)
    expect(after.sparks).toBe(before.sparks + 250 + 40 + 60);
    expect(after.owned).toHaveLength(ALL_SKINS.length);
    expect(after.badges.map((b) => b.id)).toEqual(expect.arrayContaining(['ach_col_25', 'ach_col_50', 'ach_col_75', 'ach_col_100', 'ach_col_120', 'ach_skins30', 'ach_skins60']));
    expect(after.badgePaid.ach_col_25).toBe(true);
    expect(after.skin).toBe('animal-tabby-cat');
    expect(after.sound).toBe(false);
    expect(after.volume).toBe(65);
    expect(after.ballSpeed).toBe(110);
    expect(after.controls).toBe('pads');
    expect(after.theme).toBe('teal');
    expect(window.localStorage.getItem(STORAGE_KEYS.best)).toBe('3210');
  });

  it('keeps the save backup slot and best-score mirror consistent after every code', () => {
    const codes = ['UNLOCKALL', 'SPARKS250', 'ALLSKINS', 'STARS25', 'RESETPROGRESS'];
    for (const code of codes) {
      window.localStorage.clear();
      const save = new SaveStore();
      save.mergeWrite({ best: 7777, sparks: 10 });
      new CampaignStore().setLevel(1, { cleared: true, stars: 1, best: 900 });

      const result = applyCheatCode(code);
      expect(result.ok, `${code} should apply`).toBe(true);

      const rawSave = window.localStorage.getItem(STORAGE_KEYS.save);
      expect(rawSave, `${code} should keep neonDodge.save`).toBeTruthy();
      const stored = new SaveStore().readStored();
      expect(JSON.parse(rawSave as string).best, `${code} stored best`).toBe(stored.best);
      expect(window.localStorage.getItem(STORAGE_KEYS.best), `${code} best mirror`).toBe(String(stored.best));

      const rawCampaign = window.localStorage.getItem(STORAGE_KEYS.campaign);
      expect(rawCampaign, `${code} should keep neonDodge.campaign`).toBeTruthy();
      const storedCampaign = new CampaignStore().readStored();
      expect(JSON.parse(rawCampaign as string), `${code} stored campaign`).toEqual(storedCampaign);

      if (code === 'RESETPROGRESS') {
        expect(stored.best).toBe(0);
        expect(window.localStorage.getItem(STORAGE_KEYS.best)).toBe('0');
        expect(storedCampaign.levels).toEqual({});
      } else {
        expect(stored.best).toBe(7777);
        expect(window.localStorage.getItem(STORAGE_KEYS.best)).toBe('7777');
      }
    }
  });

  it('a bad import code changes nothing after cheat codes were applied', () => {
    expect(applyCheatCode('UNLOCKALL').ok).toBe(true);
    expect(applyCheatCode('SPARKS500').ok).toBe(true);
    expect(applyCheatCode('ALLSKINS').ok).toBe(true);
    expect(new CampaignStore().readStored().levels['1']?.cleared).toBe(true);

    const before = storageSnapshot();
    for (const raw of ['NONSENSE', '', 'ND1.00000000.abc', 'ND1.bad.payload', 'ND1.short']) {
      const result = importSaveCode(raw);
      expect(result.ok).toBe(false);
      expect(result.message.length).toBeGreaterThan(0);
      expect(storageSnapshot(), `bad import ${JSON.stringify(raw)} must change nothing`).toEqual(before);
    }
    expect(new SaveStore().readStored().sparks).toBe(500);
    expect(new CampaignStore().readStored().levels['1']?.cleared).toBe(true);
  });
});
