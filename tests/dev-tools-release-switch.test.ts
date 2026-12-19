import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');

function installSettingsDom(): void {
  const doc = new DOMParser().parseFromString(HTML, 'text/html');
  document.body.innerHTML = doc.getElementById('screen-settings')!.outerHTML;
}

function byId<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing #${id}`);
  return node as T;
}

function settingsView() {
  return {
    volSfx: 70,
    volMusic: 70,
    muted: false,
    lang: 'en' as const,
    calmPlay: false,
    calmSofter: false,
    calmNoBg: false,
    calmSteady: false,
    systemReducedMotion: false,
    name: '',
    textSize: 'm' as const,
    contrast: false,
  };
}

async function loadWithDevFlag(value: string | undefined) {
  vi.resetModules();
  if (value === undefined) vi.unstubAllEnvs();
  else vi.stubEnv('VITE_DEV_TOOLS', value);
  const flags = await import('../src/config/flags');
  const cheats = await import('../src/cheats');
  return { flags, cheats };
}

async function mountSettings() {
  const { SettingsUI } = await import('../src/ui/settings');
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
    onDataChanged: vi.fn(),
    onBackupDone: vi.fn(),
    onBackupRestored: vi.fn(),
  };
  const ui = new SettingsUI(handlers as never);
  ui.open(settingsView());
  return { ui, handlers };
}

function storageSnapshot(): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i);
    if (key !== null) out[key] = window.localStorage.getItem(key) ?? '';
  }
  return out;
}

describe('DEV tools release switch: flag parsing', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('keeps DEV tools ON when VITE_DEV_TOOLS is missing or exactly 1', async () => {
    const missing = await loadWithDevFlag(undefined);
    expect(missing.flags.DEV_TOOLS_ENABLED).toBe(true);
    expect(missing.cheats.CHEAT_CODES.length).toBeGreaterThan(0);

    const one = await loadWithDevFlag('1');
    expect(one.flags.DEV_TOOLS_ENABLED).toBe(true);
    expect(one.cheats.CHEAT_CODES.length).toBeGreaterThan(0);
  });

  it('turns DEV tools OFF for every other explicit value', async () => {
    for (const value of ['0', 'false', 'true', '', 'no', '01', ' 1 ']) {
      const loaded = await loadWithDevFlag(value);
      expect(loaded.flags.DEV_TOOLS_ENABLED, JSON.stringify(value)).toBe(false);
      expect(loaded.flags.DEBUG_URL_HOOKS_ENABLED, JSON.stringify(value)).toBe(false);
      expect(loaded.cheats.CHEAT_CODES, JSON.stringify(value)).toEqual([]);
    }
  });
});

describe('DEV tools release switch: OFF build', () => {
  beforeEach(() => {
    window.localStorage.clear();
    installSettingsDom();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    document.body.innerHTML = '';
  });

  it('ignores seven version taps and cheat codes, and ignores a saved devOn flag', async () => {
    const saveModule = await import('../src/game/save');
    const seeded = { ...saveModule.defaultSave(), devOn: true };
    window.localStorage.setItem('neonDodge.save', JSON.stringify(seeded));
    window.localStorage.setItem('neonDodge.devOn', 'true');
    window.localStorage.setItem('neonDodge.set', JSON.stringify({ devOn: true }));

    const { flags, cheats } = await loadWithDevFlag('0');
    expect(flags.DEV_TOOLS_ENABLED).toBe(false);
    expect(flags.DEBUG_URL_HOOKS_ENABLED).toBe(false);
    expect(cheats.CHEAT_CODES).toEqual([]);

    const before = storageSnapshot();
    const panel = byId('dev-panel');
    expect(panel.hidden).toBe(true);

    const { ui, handlers } = await mountSettings();
    const versionRow = byId('set-version-row');
    for (let i = 0; i < 14; i++) versionRow.click();
    expect(panel.hidden).toBe(true);

    for (const code of ['UNLOCKALL', 'SPARKS5000', 'ALLSKINS', 'STARS25', 'RESETPROGRESS']) {
      const result = cheats.applyCheatCode(code);
      expect(result.ok, code).toBe(false);
      expect(result.message, code).toBe('');
    }
    expect(handlers.onDataChanged).not.toHaveBeenCalled();
    expect(storageSnapshot()).toEqual(before);

    // The old devOn field stays inert and is not written back as a flag.
    const stored = saveModule.sanitizeSave(JSON.parse(window.localStorage.getItem('neonDodge.save')!) as unknown);
    expect((stored as unknown as Record<string, unknown>).devOn).toBeUndefined();

    ui.destroy();
  });
});

describe('DEV tools release switch: ON build', () => {
  beforeEach(() => {
    window.localStorage.clear();
    installSettingsDom();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    document.body.innerHTML = '';
  });

  it('opens the DEV panel after seven taps and closes it again', async () => {
    const { flags } = await loadWithDevFlag(undefined);
    expect(flags.DEV_TOOLS_ENABLED).toBe(true);

    const { ui } = await mountSettings();
    const panel = byId('dev-panel');
    expect(panel.hidden).toBe(true);
    const versionRow = byId('set-version-row');
    for (let i = 0; i < 6; i++) versionRow.click();
    expect(panel.hidden).toBe(true);
    versionRow.click();
    expect(panel.hidden).toBe(false);
    byId('btn-dev-close').click();
    expect(panel.hidden).toBe(true);
    ui.destroy();
  });

  it('applies STARS25 from the panel: 2 stars on levels 1-25, level 26 unlocked', async () => {
    const { flags, cheats } = await loadWithDevFlag('1');
    expect(flags.DEV_TOOLS_ENABLED).toBe(true);
    expect(cheats.CHEAT_CODES.map((entry) => entry.code)).toEqual(
      expect.arrayContaining(['UNLOCKALL', 'SPARKS<number>', 'ALLSKINS', 'STARS25', 'RESETPROGRESS']),
    );

    const { ui, handlers } = await mountSettings();
    const versionRow = byId('set-version-row');
    for (let i = 0; i < 7; i++) versionRow.click();
    expect(byId('dev-panel').hidden).toBe(false);

    const input = byId<HTMLInputElement>('dev-cheat-input');
    input.value = 'STARS25';
    byId('btn-dev-apply').click();

    expect(handlers.onDataChanged).toHaveBeenCalledTimes(1);
    expect(byId('dev-cheat-msg').textContent).toContain('STARS25 applied');

    const { CampaignStore } = await import('../src/game/campaignSave');
    const levels = new CampaignStore().readStored().levels;
    for (let level = 1; level <= 25; level++) {
      expect(levels[String(level)], `level ${level}`).toMatchObject({ cleared: true, stars: 2 });
    }
    expect(levels['26']).toBeUndefined();
    // Clearing level 25 unlocks level 26; level 27 stays locked behind uncleared level 26.
    expect(levels['25'].cleared).toBe(true);
    expect(Boolean(levels['26']?.cleared)).toBe(false);

    ui.destroy();
  });
});
