import { beforeEach, describe, expect, it } from 'vitest';
import { applyCheatCode } from '../src/cheats';
import { CampaignStore } from '../src/game/campaignSave';
import { SaveStore } from '../src/game/save';

describe('shard_saver is awarded once per save', () => {
  beforeEach(() => window.localStorage.clear());

  it('KEEP reset keeps the shard_saver claim across reloads so +20 SPARKS cannot repeat', () => {
    const save = new SaveStore();
    save.mergeWrite({ best: 9000, sparks: 500, daily: ['2026-12-16'] });
    save.grantSkin('animal-tabby-cat');
    save.equipSkin('animal-tabby-cat');

    const campaign = new CampaignStore();
    campaign.setLevel(1, { cleared: true, stars: 3, best: 1000 });
    const claim = campaign.unlockAchievement('shard_saver', '2026-12-16', 1765843200000);
    expect(claim).toBeTruthy();

    campaign.reset({ keepShardSaver: true });
    save.resetProgress(false);

    for (let i = 0; i < 3; i++) {
      const reloadSave = new SaveStore();
      const reloadCampaign = new CampaignStore();
      expect(reloadSave.current.sparks).toBe(500);
      expect(reloadSave.current.best).toBe(0);
      expect(reloadSave.current.owned).toContain('animal-tabby-cat');
      expect(reloadCampaign.hasAchievement('shard_saver')).toBe(true);
      expect(reloadCampaign.current.levels).toEqual({});
      expect(reloadCampaign.current.unlockedCosmetics).toEqual([]);
      expect(reloadCampaign.current.daily).toEqual([]);
      expect(
        reloadCampaign.unlockAchievement('shard_saver', '2026-12-17', 1765929600000),
        'backfill must not grant a second shard_saver',
      ).toBeNull();

      // Repeated KEEP reset also keeps the claim and the kept sparks balance.
      reloadCampaign.reset({ keepShardSaver: true });
      reloadSave.resetProgress(false);
    }
  });

  it('RESETPROGRESS KEEP keeps shard_saver while clearing the rest of the campaign', () => {
    const save = new SaveStore();
    save.mergeWrite({ best: 12000, sparks: 750, daily: ['2026-12-16'] });
    save.grantSkin('animal-tabby-cat');

    const campaign = new CampaignStore();
    campaign.setLevel(2, { cleared: true, stars: 3, best: 2500 });
    campaign.unlockAchievement('first_light', '2026-12-16', 1765843200000);
    campaign.unlockAchievement('shard_saver', '2026-12-16', 1765843200000);

    expect(applyCheatCode('RESETPROGRESS').ok).toBe(true);

    const saveAfter = new SaveStore().current;
    const campaignLoad = new CampaignStore();
    const campaignAfter = campaignLoad.current;
    expect(saveAfter.sparks).toBe(750);
    expect(saveAfter.best).toBe(0);
    expect(saveAfter.owned).toContain('animal-tabby-cat');
    expect(campaignAfter.levels).toEqual({});
    expect(campaignLoad.hasAchievement('first_light')).toBe(false);
    expect(campaignLoad.hasAchievement('shard_saver')).toBe(true);
    expect(campaignLoad.unlockAchievement('shard_saver', '2026-12-17', 1765929600000)).toBeNull();
  });
});
