import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { CRATE_BUNDLES, DUPLICATE_REFUND, LOOT_COST, LOOT_ODDS, LOOT_ODDS_TOTAL, LOOT_TEN_COST, LOOT_TIERS, lootCostFor } from '../src/game/loot';
import { canOfferRevive, REVIVE_COST } from '../src/game/revive';
import { t } from '../src/game/strings';
import { seedCalmMotionForBoot, stubSystemReduceMotion, turnOnCalmMotion } from './helpers/calmMotion';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');

function installSettingsDom(): HTMLElement {
  const doc = new DOMParser().parseFromString(HTML, 'text/html');
  const app = document.createElement('div');
  app.id = 'app';
  app.innerHTML = doc.getElementById('screen-settings')!.outerHTML;
  document.body.replaceChildren(app);
  return app;
}

function settingsView() {
  return {
    volSfx: 70,
    volMusic: 70,
    muted: false,
    lang: 'en' as const,
    calmPlay: true,
    calmSofter: true,
    calmNoBg: true,
    calmSteady: true,
    systemReducedMotion: true,
    name: '',
    textSize: 'm' as const,
    contrast: false,
  };
}

function byId<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing #${id}`);
  return node as T;
}

async function mountSettingsWithDevTools() {
  stubSystemReduceMotion();
  vi.resetModules();
  vi.stubEnv('VITE_DEV_TOOLS', '1');
  const flags = await import('../src/config/flags');
  const cheats = await import('../src/cheats');
  const { SettingsUI } = await import('../src/ui/settings');
  const onDataChanged = vi.fn();
  const handlers = {
    onBack: vi.fn(),
    onVolSfx: vi.fn(),
    onVolMusic: vi.fn(),
    onMute: vi.fn(),
    onLang: vi.fn(),
    onCalmPlay: vi.fn(),
    onCalmSofter: vi.fn(),
    onCalmNoBg: vi.fn(),
    onCalmSteady: vi.fn(),
    onTextSize: vi.fn(),
    onContrast: vi.fn(),
    onName: vi.fn(() => ''),
    onReset: vi.fn(),
    onDataChanged,
    onBackupDone: vi.fn(),
    onBackupRestored: vi.fn(),
  };
  const settingsUi = new SettingsUI(handlers as never);
  settingsUi.open(settingsView());
  return { flags, cheats, settingsUi, onDataChanged };
}

beforeEach(() => {
  window.localStorage.clear();
  stubSystemReduceMotion();
  seedCalmMotionForBoot();
});

afterEach(() => {
  document.body.innerHTML = '';
  window.localStorage.clear();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
  vi.restoreAllMocks();
});

describe('DEV panel and cheat codes with Reduce Motion on', () => {
  it('opens the DEV panel and applies panel and direct cheat codes while Reduce Motion and Calm Play stay on', async () => {
    const app = installSettingsDom();
    turnOnCalmMotion({ app });
    expect(app.dataset.reduceMotion).toBe('true');
    expect(app.dataset.calm).toBe('true');

    const { flags, cheats, settingsUi, onDataChanged } = await mountSettingsWithDevTools();
    expect(flags.DEV_TOOLS_ENABLED).toBe(true);
    expect(byId('dev-panel').hidden).toBe(true);

    const versionRow = byId('set-version-row');
    for (let i = 0; i < 7; i++) versionRow.click();
    expect(byId('dev-panel').hidden).toBe(false);

    const input = byId<HTMLInputElement>('dev-cheat-input');
    input.value = 'STARS25';
    byId('btn-dev-apply').click();
    expect(onDataChanged).toHaveBeenCalledTimes(1);
    expect(byId('dev-cheat-msg').textContent).toContain('STARS25 applied');

    const direct = cheats.applyCheatCode('SPARKS250');
    expect(direct.ok).toBe(true);
    expect(direct.message).toContain('Added 250 SPARKS');

    const { CampaignStore } = await import('../src/game/campaignSave');
    const { SaveStore } = await import('../src/game/save');
    const levels = new CampaignStore().readStored().levels;
    for (let level = 1; level <= 25; level++) {
      expect(levels[String(level)], `level ${level}`).toMatchObject({ cleared: true, stars: 2 });
    }
    expect(levels['26']).toBeUndefined();

    const save = new SaveStore();
    expect(save.current.sparks).toBe(250);
    expect(save.current.reduceMotion).toBe(true);
    expect(save.current.calmPlay).toBe(true);
    expect(window.localStorage.getItem('nd.calmPlay')).toBe('true');
    expect(app.dataset.reduceMotion).toBe('true');
    expect(app.dataset.calm).toBe('true');

    settingsUi.destroy();
  });
});

describe('odds, prices and SPARKS values with Reduce Motion on', () => {
  it('keeps odds, crate prices and the 50/500/250 SPARKS values unchanged', () => {
    const app = document.createElement('div');
    app.id = 'app';
    document.body.replaceChildren(app);
    turnOnCalmMotion({ app });
    expect(app.dataset.reduceMotion).toBe('true');
    expect(app.dataset.calm).toBe('true');

    expect(LOOT_TIERS).toEqual(['common', 'rare', 'epic', 'legendary', 'secret']);
    expect(LOOT_ODDS).toEqual({
      common: 499_000,
      rare: 300_000,
      epic: 150_000,
      legendary: 50_000,
      secret: 1_000,
    });
    expect(LOOT_ODDS_TOTAL).toBe(1_000_000);
    expect(LOOT_TIERS.reduce((total, tier) => total + LOOT_ODDS[tier], 0)).toBe(LOOT_ODDS_TOTAL);

    expect(LOOT_COST).toBe(50);
    expect(LOOT_TEN_COST).toBe(500);
    expect(lootCostFor(1)).toBe(50);
    expect(lootCostFor(3)).toBe(150);
    expect(lootCostFor(10)).toBe(500);
    expect(lootCostFor(25)).toBe(1_250);
    expect(lootCostFor(2)).toBeNull();
    expect(CRATE_BUNDLES).toEqual([
      { count: 3, price: 150 },
      { count: 10, price: 500 },
      { count: 25, price: 1_250 },
    ]);
    expect(DUPLICATE_REFUND).toEqual({ common: 5, rare: 10, epic: 20, legendary: 40, secret: 50 });

    expect(REVIVE_COST).toBe(250);
    expect(canOfferRevive({ mode: 'infinite', balance: 249, used: false, score: 100, gauntlet: false })).toBe(false);
    expect(canOfferRevive({ mode: 'infinite', balance: 250, used: false, score: 100, gauntlet: false })).toBe(true);
    expect(t('revive.cost', 'en')).toBe('250 SPARKS to continue');
    expect(t('revive.cost', 'zh')).toBe('继续需要 250 火花');
  });
});
