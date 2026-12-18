import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import {
  BACKUP_CODE_VERSION,
  confirmBackupRestore,
  encodeSaveCode,
  isBackupProgressKey,
  previewBackupCode,
} from '../src/backupCode';
import { CampaignStore, emptyCampaign, sanitizeCampaign } from '../src/game/campaignSave';
import { STORAGE_KEYS } from '../src/game/config';
import { defaultSave, sanitizeSave, SaveStore, type SaveState } from '../src/game/save';
import { t } from '../src/game/strings';
import { SettingsUI, type SettingsHandlers, type SettingsView } from '../src/ui/settings';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS = readFileSync(path.join(ROOT, 'src', 'settings.css'), 'utf8');

const EN = {
  title: 'Check this backup',
  version: 'Save version: {n}',
  sparks: 'SPARKS: {n}',
  crates: 'Crates opened: {n}',
  skins: 'Skins owned: {n}',
  badges: 'Badges: {n}',
  note: 'This replaces your current progress on this device. Your current save is not kept.',
  empty: 'This backup has no progress yet. Loading it will clear your current progress.',
  replace: 'Replace save',
  cancel: 'Cancel',
  invalid: 'This backup code is not valid. Your save was not changed.',
  newer: 'This backup is from a newer version. Update the game before loading it.',
  loaded: 'Backup loaded. Your progress is now from this backup.',
};
const ZH = {
  title: '请确认这份存档',
  version: '存档版本：{n}',
  sparks: '火花：{n}',
  crates: '已开宝箱：{n}',
  skins: '已拥有皮肤：{n}',
  badges: '徽章：{n}',
  note: '这会替换此设备上的当前进度，当前存档不会保留。',
  empty: '这份存档还没有进度。载入后会清除当前进度。',
  replace: '替换存档',
  cancel: '取消',
  invalid: '存档码无效。现有存档没有改变。',
  newer: '这份存档来自更新的版本。请先更新游戏再载入。',
  loaded: '存档已载入。当前进度已换成这份存档。',
};

function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function b64url(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function makeCode(payload: unknown, version = BACKUP_CODE_VERSION): string {
  const data = b64url(JSON.stringify(payload));
  return `${version}.${fnv1a(data)}.${data}`;
}

function storageSnapshot(): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i);
    if (key !== null) out[key] = window.localStorage.getItem(key) ?? '';
  }
  return out;
}

function writeSettingsTarget(): void {
  const current = sanitizeSave({
    ...defaultSave(),
    v: 3,
    best: 111,
    sparks: 222,
    owned: ['ship-starhopper'],
    skin: 'ship-starhopper',
    theme: 'teal',
    sound: false,
    music: false,
    volSfx: 35,
    volMusic: 80,
    muted: true,
    mute: true,
    calmPlay: true,
    calmSofter: true,
    calmNoBg: true,
    calmSteady: true,
    softerFx: true,
    stillBg: true,
    steadyField: true,
    reduceMotion: true,
    oneThumb: true,
    textSize: 'l',
    contrast: true,
    lang: 'zh',
    haptics: false,
    ballSpeed: 120,
    controls: 'keys',
    leftHanded: true,
    shake: 'low',
    updatedAt: 1111,
  });
  window.localStorage.setItem(STORAGE_KEYS.save, JSON.stringify(current));
  window.localStorage.setItem(STORAGE_KEYS.saveBackup, JSON.stringify(current));
  window.localStorage.setItem(STORAGE_KEYS.best, '111');
  const campaign = sanitizeCampaign({
    ...emptyCampaign(),
    levels: { '5': { cleared: true, stars: 2, best: 4321 } },
    daily: ['2026-01-01'],
  });
  window.localStorage.setItem(STORAGE_KEYS.campaign, JSON.stringify(campaign));
  window.localStorage.setItem(STORAGE_KEYS.campaignBackup, JSON.stringify(campaign));
  window.localStorage.setItem('nd.set.volSfx', '35');
  window.localStorage.setItem('nd.set.volMusic', '80');
  window.localStorage.setItem('nd.set.muted', 'true');
  window.localStorage.setItem('nd.set.textSize', 'l');
  window.localStorage.setItem('nd.set.contrast', 'true');
  window.localStorage.setItem('nd.set.quietHub', 'true');
  window.localStorage.setItem('nd.set.oneThumb', 'true');
  window.localStorage.setItem('nd.calmPlay', 'true');
  window.localStorage.setItem('nd.tour.done', '1');
  window.localStorage.setItem('nd.err.log', 'device-old-error');
  window.localStorage.setItem('neonDodge.devGuard', '1');
  window.localStorage.setItem('nd.lang', 'zh');
  // Old progress keys that a backup must replace or clear.
  window.localStorage.setItem('nd.stats', '{"runs":99}');
  window.localStorage.setItem('nd.st.seasonBest', '7');
  window.localStorage.setItem('nd.st.last', 'old-level');
  window.localStorage.setItem('nd.rec.rooms', '["OLD1"]');
  window.localStorage.setItem('nd.dcbest', '9999');
  window.localStorage.setItem('nd.qprog', '{"run":8}');
  window.localStorage.setItem('nd.wgoal', 'old-week');
  window.localStorage.setItem('nd.col.fav', '["old-skin"]');
  window.localStorage.setItem('nd.hs.notice', 'old-notice');
}

function mixedPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    v: 3,
    best: 9000,
    sparks: 1234567,
    owned: ['ship-starhopper', 'animal-tabby-cat', 'car-neon-drift'],
    skin: 'animal-tabby-cat',
    theme: 'midnight',
    sound: true,
    daily: [],
    dailyHub: { claims: [], streak: 0, lastStreakDate: '', activity: { level: '', crate: '', quick: '' } },
    badges: [{ id: 'first_skin', at: 1700000000000, date: '2023-11-14' }],
    stats: { runs: 4, cratesOpened: 42 },
    campaign: {
      levels: { '1': { cleared: true, stars: 3, best: 100 } },
      unlockedCosmetics: [],
      achievements: {},
      daily: [],
    },
    progress: {
      'nd.stats': '{"runs":4}',
      'nd.qprog': '{"run":2}',
      'nd.col.fav': '["animal-tabby-cat"]',
      'nd.dcbest': '777',
      // Never overwrite settings, language, tour, error log or dev keys.
      'nd.set.volSfx': '1',
      'nd.lang': 'en',
      'nd.tour.done': '0',
      'nd.err.log': 'backup-error',
      'neonDodge.devGuard': '0',
    },
    lang: 'en',
    ...overrides,
  };
}

function parsedSettings(): Document {
  return new DOMParser().parseFromString(HTML, 'text/html');
}

/** Patch this storage instance's setItem and return a restore hook. */
function patchSetItem(
  fn: (key: string, value: string, original: (key: string, value: string) => void) => void,
): () => void {
  const storage = window.localStorage;
  const original = storage.setItem.bind(storage);
  const previous = Object.getOwnPropertyDescriptor(storage, 'setItem');
  Object.defineProperty(storage, 'setItem', {
    configurable: true,
    writable: true,
    value: function patched(key: string, value: string): void {
      fn(key, value, original);
    },
  });
  return () => {
    if (previous) Object.defineProperty(storage, 'setItem', previous);
    else
      Object.defineProperty(storage, 'setItem', {
        configurable: true,
        writable: true,
        value: original,
      });
  };
}

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing #${id}`);
  return node as T;
}

function baseView(overrides: Partial<SettingsView> = {}): SettingsView {
  return {
    volSfx: 70,
    volMusic: 70,
    muted: false,
    lang: 'en',
    calmPlay: false,
    calmSofter: false,
    calmNoBg: false,
    calmSteady: false,
    systemReducedMotion: false,
    name: '',
    textSize: 'm',
    contrast: false,
    ...overrides,
  };
}

beforeEach(() => {
  window.localStorage.clear();
  document.body.innerHTML = '';
});

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('PASS J item 8 backup restore preview: copy and markup', () => {
  it('matches the exact EN and zh preview strings', () => {
    const rows: Array<[string, string, string]> = [
      ['set.backup.preview.title', EN.title, ZH.title],
      ['set.backup.preview.version', EN.version, ZH.version],
      ['set.backup.preview.sparks', EN.sparks, ZH.sparks],
      ['set.backup.preview.crates', EN.crates, ZH.crates],
      ['set.backup.preview.skins', EN.skins, ZH.skins],
      ['set.backup.preview.badges', EN.badges, ZH.badges],
      ['set.backup.preview.note', EN.note, ZH.note],
      ['set.backup.preview.empty', EN.empty, ZH.empty],
      ['set.backup.preview.replace', EN.replace, ZH.replace],
      ['set.backup.preview.cancel', EN.cancel, ZH.cancel],
      ['set.backup.invalid', EN.invalid, ZH.invalid],
      ['set.backup.newer', EN.newer, ZH.newer],
      ['set.backup.loaded', EN.loaded, ZH.loaded],
    ];
    for (const [key, en, zh] of rows) {
      expect(t(key, 'en'), key).toBe(en);
      expect(t(key, 'zh'), key).toBe(zh);
    }
  });

  it('has the sheet markup, row order, focus title, button order and static loaded line', () => {
    const doc = parsedSettings();
    const backup = doc.querySelector('.set-group[data-group="backup"]')!;
    expect(backup.querySelector('#set-backup-loaded')?.getAttribute('role')).toBe('status');
    expect(backup.querySelector('#set-backup-loaded')?.getAttribute('aria-live')).toBe('polite');
    expect(backup.querySelector('#set-backup-loaded')?.hasAttribute('hidden')).toBe(true);
    const sheet = doc.querySelector('#backup-preview-sheet')!;
    expect(sheet.getAttribute('role')).toBe('dialog');
    expect(sheet.getAttribute('aria-modal')).toBe('true');
    expect(sheet.getAttribute('aria-labelledby')).toBe('backup-preview-title');
    expect(sheet.querySelector('#backup-preview-title')?.getAttribute('tabindex')).toBe('-1');
    expect(sheet.querySelector('#backup-preview-title')?.textContent).toBe('Check this backup');
    const rowIds = Array.from(sheet.querySelectorAll('.backup-preview__row')).map((row) => row.getAttribute('data-backup-row'));
    expect(rowIds).toEqual(['version', 'sparks', 'crates', 'skins', 'badges']);
    const buttons = Array.from(sheet.querySelectorAll('button')).map((b) => b.id);
    expect(buttons).toEqual(['btn-backup-preview-replace', 'btn-backup-preview-cancel']);
    expect(sheet.querySelector('#btn-backup-preview-replace')?.textContent).toBe('Replace save');
    expect(sheet.querySelector('#btn-backup-preview-cancel')?.textContent).toBe('Cancel');
    expect(HTML).not.toContain('points added');
  });

  it('keeps the CSS calm, full width, Large-text aware and free of nowrap or clipping', () => {
    expect(CSS).not.toMatch(/text-overflow:\s*ellipsis/);
    expect(CSS).not.toMatch(/white-space:\s*nowrap/);
    expect(CSS).toMatch(/\.backup-preview__sheet\s*\{[^}]*width:\s*100%;[^}]*max-width:\s*720px;[^}]*padding:\s*16px;/s);
    expect(CSS).toMatch(/html\[data-text-size='l'\] #backup-preview \.backup-preview__row\s*\{[^}]*flex-direction:\s*column;/s);
    expect(CSS).toMatch(/html\[data-text-size='l'\] #backup-preview \.backup-preview__value\s*\{[^}]*text-align:\s*left;/s);
    expect(CSS).toMatch(/#app\[data-calm='true'\] #backup-preview[\s\S]{0,260}animation:\s*none !important;/);
    expect(CSS).toMatch(/#app\[data-reduce-motion='true'\] #backup-preview[\s\S]{0,260}animation:\s*none !important;/);
    expect(CSS).not.toMatch(/#backup-preview[^{]*\{[^}]*(#ff|#f00|red)/i);
  });
});

describe('PASS J item 8: pure preview parsing', () => {
  it('reads all five counts from the backup only and never writes during preview', () => {
    window.localStorage.setItem('neonDodge.save', JSON.stringify({ sentinel: true }));
    window.localStorage.setItem('nd.set.contrast', 'true');
    const before = storageSnapshot();
    const result = previewBackupCode(makeCode(mixedPayload()));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.preview).toEqual({
      version: 3,
      sparks: 1234567,
      cratesOpened: 42,
      skinsOwned: 3,
      badges: 1,
      noProgress: false,
    });
    expect(result.plan.progress).toEqual({
      'nd.stats': '{"runs":4}',
      'nd.qprog': '{"run":2}',
      'nd.col.fav': '["animal-tabby-cat"]',
      'nd.dcbest': '777',
    });
    expect(storageSnapshot()).toEqual(before);
  });

  it('shows 0 for missing counts and marks a 0 progress backup without guessing', () => {
    const result = previewBackupCode(
      makeCode({
        v: 3,
        best: 0,
        sparks: 0,
        owned: [],
        skin: 'ship-starhopper',
        theme: 'midnight',
        sound: true,
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.preview).toEqual({
      version: 3,
      sparks: 0,
      cratesOpened: 0,
      skinsOwned: 0,
      badges: 0,
      noProgress: true,
    });
  });

  it('treats a starter-only fresh save as 0 progress', () => {
    const result = previewBackupCode(
      makeCode({
        v: 3,
        best: 0,
        sparks: 0,
        owned: ['ship-starhopper'],
        skin: 'ship-starhopper',
        theme: 'midnight',
        sound: true,
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.preview.skinsOwned).toBe(1);
    expect(result.preview.noProgress).toBe(true);
  });

  it('rejects bad codes and newer versions with the exact calm messages and no writes', () => {
    const before = storageSnapshot();
    for (const bad of ['', 'not a code', 'ND1.00000000.not-real', 'ND1.short', `${makeCode(mixedPayload()).slice(0, 30)}`]) {
      const result = previewBackupCode(bad);
      expect(result.ok).toBe(false);
      if (result.ok) continue;
      if (bad === '') expect(result.reason).toBe('empty');
      else {
        expect(result.reason).toBe('invalid');
        expect(result.message).toBe(EN.invalid);
      }
    }
    const newerSave = previewBackupCode(makeCode(mixedPayload({ v: 4 })));
    expect(newerSave.ok).toBe(false);
    if (!newerSave.ok) {
      expect(newerSave.reason).toBe('newer');
      expect(newerSave.message).toBe(EN.newer);
    }
    const newerCode = previewBackupCode(makeCode(mixedPayload(), 'ND2'));
    expect(newerCode.ok).toBe(false);
    if (!newerCode.ok) {
      expect(newerCode.reason).toBe('newer');
      expect(newerCode.message).toBe(EN.newer);
    }
    expect(storageSnapshot()).toEqual(before);
  });

  it('never restores settings, language, tour, error-log or dev keys from the progress field', () => {
    const planCode = previewBackupCode(makeCode(mixedPayload()));
    expect(planCode.ok).toBe(true);
    if (!planCode.ok) return;
    for (const key of ['nd.set.volSfx', 'nd.lang', 'nd.tour.done', 'nd.err.log', 'neonDodge.devGuard']) {
      expect(isBackupProgressKey(key)).toBe(false);
      expect(planCode.plan.progress?.[key]).toBeUndefined();
    }
  });
});

describe('PASS J item 8: confirm restore transaction', () => {
  it('replaces progress once, restores campaign and progress keys, and keeps settings, tour, error log, dev and language keys', () => {
    const preview = previewBackupCode(makeCode(mixedPayload()));
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;

    writeSettingsTarget();
    const oldSaveJson = window.localStorage.getItem(STORAGE_KEYS.save);
    const oldSetSfx = window.localStorage.getItem('nd.set.volSfx');
    const oldLangKey = window.localStorage.getItem('nd.lang');
    let saveWrites = 0;
    const restoreSet = patchSetItem((key, value, original) => {
      if (key === STORAGE_KEYS.save) saveWrites++;
      original(key, value);
    });
    let result: ReturnType<typeof confirmBackupRestore>;
    try {
      result = confirmBackupRestore(preview.plan);
    } finally {
      restoreSet();
    }
    expect(result.ok).toBe(true);
    expect(saveWrites, 'neonDodge.save is written exactly once').toBe(1);
    expect(window.localStorage.getItem(STORAGE_KEYS.save)).not.toBe(oldSaveJson);

    const restored = sanitizeSave(JSON.parse(window.localStorage.getItem(STORAGE_KEYS.save) as string));
    expect(restored.best).toBe(9000);
    expect(restored.sparks).toBe(1234567);
    expect(restored.owned).toEqual(expect.arrayContaining(['animal-tabby-cat', 'car-neon-drift']));
    expect(restored.skin).toBe('animal-tabby-cat');
    expect(restored.badges).toHaveLength(1);
    expect(restored.stats.cratesOpened).toBe(42);
    expect(restored.stats.runs).toBe(4);
    // Settings come from this device, not from the backup.
    expect(restored.sound).toBe(false);
    expect(restored.music).toBe(false);
    expect(restored.theme).toBe('teal');
    expect(restored.calmPlay).toBe(true);
    expect(restored.calmNoBg).toBe(true);
    expect(restored.reduceMotion).toBe(true);
    expect(restored.oneThumb).toBe(true);
    expect(restored.textSize).toBe('l');
    expect(restored.contrast).toBe(true);
    expect(restored.lang).toBe('zh');
    expect(restored.volSfx).toBe(35);
    expect(restored.volMusic).toBe(80);
    expect(restored.muted).toBe(true);
    expect(restored.controls).toBe('keys');
    expect(restored.ballSpeed).toBe(120);
    expect(restored.leftHanded).toBe(true);
    expect(restored.shake).toBe('low');

    expect(window.localStorage.getItem(STORAGE_KEYS.best)).toBe('9000');
    const restoredCampaign = sanitizeCampaign(JSON.parse(window.localStorage.getItem(STORAGE_KEYS.campaign) as string));
    expect(restoredCampaign.levels['1']).toEqual({ cleared: true, stars: 3, best: 100 });
    expect(restoredCampaign.levels['5']).toBeUndefined();

    // Settings, language, tour, error log and dev keys stay byte-identical.
    expect(window.localStorage.getItem('nd.set.volSfx')).toBe(oldSetSfx);
    expect(window.localStorage.getItem('nd.set.volMusic')).toBe('80');
    expect(window.localStorage.getItem('nd.set.muted')).toBe('true');
    expect(window.localStorage.getItem('nd.set.textSize')).toBe('l');
    expect(window.localStorage.getItem('nd.set.contrast')).toBe('true');
    expect(window.localStorage.getItem('nd.set.quietHub')).toBe('true');
    expect(window.localStorage.getItem('nd.set.oneThumb')).toBe('true');
    expect(window.localStorage.getItem('nd.lang')).toBe(oldLangKey);
    expect(window.localStorage.getItem('nd.tour.done')).toBe('1');
    expect(window.localStorage.getItem('nd.err.log')).toBe('device-old-error');
    expect(window.localStorage.getItem('neonDodge.devGuard')).toBe('1');

    // Progress keys come from the backup; old local progress keys not in it are removed.
    expect(window.localStorage.getItem('nd.stats')).toBe('{"runs":4}');
    expect(window.localStorage.getItem('nd.qprog')).toBe('{"run":2}');
    expect(window.localStorage.getItem('nd.col.fav')).toBe('["animal-tabby-cat"]');
    expect(window.localStorage.getItem('nd.dcbest')).toBe('777');
    expect(window.localStorage.getItem('nd.st.seasonBest')).toBeNull();
    expect(window.localStorage.getItem('nd.st.last')).toBeNull();
    expect(window.localStorage.getItem('nd.rec.rooms')).toBeNull();
    expect(window.localStorage.getItem('nd.wgoal')).toBeNull();
    expect(window.localStorage.getItem('nd.hs.notice')).toBeNull();
  });

  it('clears old progress and campaign for an old code with no progress snapshot', () => {
    const legacy = makeCode({
      v: 1,
      best: 4321,
      sparks: 99,
      owned: ['ship-starhopper'],
      skin: 'ship-starhopper',
      theme: 'midnight',
      sound: true,
    });
    const preview = previewBackupCode(legacy);
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    writeSettingsTarget();
    const result = confirmBackupRestore(preview.plan);
    expect(result.ok).toBe(true);
    expect(window.localStorage.getItem(STORAGE_KEYS.save)).toBeTruthy();
    expect(window.localStorage.getItem('nd.stats')).toBeNull();
    expect(window.localStorage.getItem('nd.qprog')).toBeNull();
    expect(window.localStorage.getItem('nd.col.fav')).toBeNull();
    expect(window.localStorage.getItem('nd.rec.rooms')).toBeNull();
    expect(window.localStorage.getItem('nd.dcbest')).toBeNull();
    expect(window.localStorage.getItem('nd.wgoal')).toBeNull();
    expect(window.localStorage.getItem('nd.hs.notice')).toBeNull();
    const campaign = sanitizeCampaign(JSON.parse(window.localStorage.getItem(STORAGE_KEYS.campaign) as string));
    expect(campaign.levels).toEqual({});
    expect(window.localStorage.getItem('nd.set.quietHub')).toBe('true');
    expect(window.localStorage.getItem('nd.lang')).toBe('zh');
  });

  it('keeps the old save and storage byte-identical when the main save write fails', () => {
    const preview = previewBackupCode(makeCode(mixedPayload()));
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    writeSettingsTarget();
    const before = storageSnapshot();
    const restoreSet = patchSetItem((key, value, original) => {
      if (key === STORAGE_KEYS.save) throw new Error('quota');
      original(key, value);
    });
    let result: ReturnType<typeof confirmBackupRestore>;
    try {
      result = confirmBackupRestore(preview.plan);
    } finally {
      restoreSet();
    }
    expect(result.ok).toBe(false);
    expect(storageSnapshot()).toEqual(before);
  });

  it('rolls back earlier writes when a later campaign write fails', () => {
    const preview = previewBackupCode(makeCode(mixedPayload()));
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    writeSettingsTarget();
    const before = storageSnapshot();
    const restoreSet = patchSetItem((key, value, original) => {
      if (key === STORAGE_KEYS.campaign) throw new Error('quota');
      original(key, value);
    });
    let result: ReturnType<typeof confirmBackupRestore>;
    try {
      result = confirmBackupRestore(preview.plan);
    } finally {
      restoreSet();
    }
    expect(result.ok).toBe(false);
    expect(storageSnapshot()).toEqual(before);
  });

  it('round-trips progress through the real export code path', () => {
    writeSettingsTarget();
    const code = encodeSaveCode();
    const preview = previewBackupCode(code);
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.preview.sparks).toBe(222);
    expect(preview.plan.progress?.['nd.stats']).toBe('{"runs":99}');
    expect(preview.plan.progress?.['nd.hs.notice']).toBe('old-notice');
  });
});

describe('PASS J item 8: Settings preview sheet behavior', () => {
  let ui: SettingsUI | null = null;
  let handlers: SettingsHandlers & Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    window.localStorage.clear();
    document.body.innerHTML = '';
    const doc = parsedSettings();
    document.body.innerHTML = doc.getElementById('screen-settings')!.outerHTML;
    HTMLElement.prototype.scrollIntoView = vi.fn() as unknown as typeof HTMLElement.prototype.scrollIntoView;
    const make = () => vi.fn();
    handlers = {
      onBack: make(),
      onVolSfx: make(),
      onVolMusic: make(),
      onMute: make(),
      onLang: make(),
      onCalmPlay: make(),
      onCalmSofter: make(),
      onCalmNoBg: make(),
      onCalmSteady: make(),
      onTextSize: make(),
      onContrast: make(),
      onName: make(),
      onReset: make(),
      onDataChanged: make(),
      onBackupDone: make(),
      onBackupRestored: make(),
    } as SettingsHandlers & Record<string, ReturnType<typeof vi.fn>>;
    ui = new SettingsUI(handlers);
    ui.open(baseView());
  });

  afterEach(() => {
    ui?.destroy();
    ui = null;
    document.body.innerHTML = '';
  });

  function openImport(raw: string): void {
    el<HTMLButtonElement>('set-import-btn').click();
    el<HTMLTextAreaElement>('set-import-code').value = raw;
    el<HTMLButtonElement>('btn-set-import').click();
  }

  it('previews mixed counts, keeps focus order and writes nothing until Replace', () => {
    const code = makeCode(mixedPayload());
    const before = storageSnapshot();
    openImport(code);
    expect(el('backup-preview').hidden).toBe(false);
    expect(el('backup-preview-title').textContent).toBe('Check this backup');
    expect(el('backup-preview-version-label').textContent).toBe('Save version:');
    expect(el('backup-preview-version-value').textContent).toBe('3');
    expect(el('backup-preview-sparks-label').textContent).toBe('SPARKS:');
    expect(el('backup-preview-sparks-value').textContent).toBe('1,234,567');
    expect(el('backup-preview-crates-value').textContent).toBe('42');
    expect(el('backup-preview-skins-value').textContent).toBe('3');
    expect(el('backup-preview-badges-value').textContent).toBe('1');
    expect(el('backup-preview-no-progress').hidden).toBe(true);
    expect(el('backup-preview-note').textContent).toBe(EN.note);
    expect(document.activeElement?.id).toBe('backup-preview-title');
    (el('backup-preview-title') as HTMLElement).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }),
    );
    expect(document.activeElement?.id).toBe('btn-backup-preview-replace');
    expect(storageSnapshot()).toEqual(before);
    expect(handlers.onBackupRestored).not.toHaveBeenCalled();
  });

  it('Cancel and tap outside close with zero writes and return focus to Import', () => {
    const code = makeCode(mixedPayload());
    const before = storageSnapshot();
    openImport(code);
    el('btn-backup-preview-cancel').click();
    expect(el('backup-preview').hidden).toBe(true);
    expect(document.activeElement?.id).toBe('btn-set-import');
    expect(storageSnapshot()).toEqual(before);

    openImport(code);
    el('backup-preview-backdrop').click();
    expect(el('backup-preview').hidden).toBe(true);
    expect(document.activeElement?.id).toBe('btn-set-import');
    expect(storageSnapshot()).toEqual(before);
  });

  it('shows 0 progress rows and the no-progress line, then shows the loaded line after Replace', () => {
    openImport(
      makeCode({
        v: 3,
        best: 0,
        sparks: 0,
        owned: [],
        skin: 'ship-starhopper',
        theme: 'midnight',
        sound: true,
      }),
    );
    expect(el('backup-preview').hidden).toBe(false);
    expect(el('backup-preview-sparks-value').textContent).toBe('0');
    expect(el('backup-preview-crates-value').textContent).toBe('0');
    expect(el('backup-preview-skins-value').textContent).toBe('0');
    expect(el('backup-preview-badges-value').textContent).toBe('0');
    expect(el('backup-preview-no-progress').hidden).toBe(false);
    expect(el('backup-preview-no-progress').textContent).toBe(EN.empty);
    el('btn-backup-preview-replace').click();
    expect(el('backup-preview').hidden).toBe(true);
    expect(el('set-backup-loaded').hidden).toBe(false);
    expect(el('set-backup-loaded').textContent).toBe(EN.loaded);
    expect(handlers.onBackupRestored).toHaveBeenCalledTimes(1);
    expect(handlers.onDataChanged).not.toHaveBeenCalled();

    // The loaded line clears on the next screen open.
    ui!.open(baseView());
    expect(el('set-backup-loaded').hidden).toBe(true);
    expect(el('set-backup-loaded').textContent).toBe('');
  });

  it('shows the exact bad-code and newer-version lines, no sheet, and returns focus to the field', () => {
    const before = storageSnapshot();
    openImport('not a real backup code');
    expect(el('backup-preview').hidden).toBe(true);
    expect(el('set-import-status').textContent).toBe(EN.invalid);
    expect(el('set-import-status').dataset.state).toBe('error');
    expect(el('set-import-status').getAttribute('role')).toBe('status');
    expect(el('set-import-status').getAttribute('aria-live')).toBe('polite');
    expect(document.activeElement?.id).toBe('set-import-code');
    expect(storageSnapshot()).toEqual(before);

    openImport(makeCode(mixedPayload({ v: 4 })));
    expect(el('backup-preview').hidden).toBe(true);
    expect(el('set-import-status').textContent).toBe(EN.newer);
    expect(el('set-import-status').dataset.state).toBe('error');
    expect(document.activeElement?.id).toBe('set-import-code');
    expect(storageSnapshot()).toEqual(before);
  });

  it('switches every preview row and line to zh and formats comma digits', () => {
    handlers.onLang.mockImplementation((lang: 'en' | 'zh') => ui?.setView(baseView({ lang })));
    el<HTMLButtonElement>('set-lang-zh').click();
    openImport(makeCode(mixedPayload()));
    expect(el('backup-preview-title').textContent).toBe(ZH.title);
    expect(el('backup-preview-version-label').textContent).toBe('存档版本：');
    expect(el('backup-preview-sparks-label').textContent).toBe('火花：');
    expect(el('backup-preview-crates-label').textContent).toBe('已开宝箱：');
    expect(el('backup-preview-skins-label').textContent).toBe('已拥有皮肤：');
    expect(el('backup-preview-badges-label').textContent).toBe('徽章：');
    expect(el('backup-preview-sparks-value').textContent).toBe('1,234,567');
    expect(el('backup-preview-note').textContent).toBe(ZH.note);
    expect(el('btn-backup-preview-replace').textContent).toBe(ZH.replace);
    expect(el('btn-backup-preview-cancel').textContent).toBe(ZH.cancel);
    el('btn-backup-preview-cancel').click();
    openImport('bad');
    expect(el('set-import-status').textContent).toBe(ZH.invalid);
  });

  it('keeps the preview open with a calm line and old save when storage write fails', () => {
    const preview = previewBackupCode(makeCode(mixedPayload()));
    expect(preview.ok).toBe(true);
    writeSettingsTarget();
    const before = storageSnapshot();
    const restoreSet = patchSetItem((key, value, original) => {
      if (key === STORAGE_KEYS.save) throw new Error('quota');
      original(key, value);
    });
    openImport(makeCode(mixedPayload()));
    try {
      el('btn-backup-preview-replace').click();
    } finally {
      restoreSet();
    }
    expect(el('backup-preview').hidden).toBe(false);
    expect(el('backup-preview-error').hidden).toBe(false);
    expect(el('backup-preview-error').textContent).toBe('Could not restore the save on this device.');
    expect(el('backup-preview-error').getAttribute('role')).toBe('status');
    expect(storageSnapshot()).toEqual(before);
    expect(handlers.onBackupRestored).not.toHaveBeenCalled();
  });

  it('focus trap cycles Replace save and Cancel, and Escape closes without writing', () => {
    openImport(makeCode(mixedPayload()));
    const title = el('backup-preview-title');
    const replace = el('btn-backup-preview-replace');
    const cancel = el('btn-backup-preview-cancel');
    title.focus();
    title.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(replace);
    replace.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(cancel);
    cancel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(replace);
    replace.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(cancel);
    el('backup-preview').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(el('backup-preview').hidden).toBe(true);
    expect(document.activeElement?.id).toBe('btn-set-import');
  });
});

describe('PASS J item 8: pure helper sanity', () => {
  it('does not write on preview for a code from an empty device', () => {
    const code = encodeSaveCode();
    window.localStorage.clear();
    expect(storageSnapshot()).toEqual({});
    const result = previewBackupCode(code);
    expect(result.ok).toBe(true);
    expect(storageSnapshot()).toEqual({});
    expect(existsSync(path.join(ROOT, 'tests', 'browser', 'backup-restore-preview.mjs'))).toBe(true);
  });

  it('CampaignStore still reads the campaign written by a confirmed restore', () => {
    const preview = previewBackupCode(makeCode(mixedPayload()));
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    writeSettingsTarget();
    expect(confirmBackupRestore(preview.plan).ok).toBe(true);
    const campaign = new CampaignStore().readStored();
    expect(campaign.levels['1']?.stars).toBe(3);
    const save = new SaveStore().readStored();
    expect(save.best).toBe(9000);
  });
});
