import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

class MemoryStorage {
  constructor() {
    this.map = new Map();
  }
  getItem(key) {
    return this.map.has(key) ? this.map.get(key) : null;
  }
  setItem(key, value) {
    this.map.set(key, String(value));
  }
}

let dir;
let mod;

before(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'neon-backup-reminder-'));
  const outfile = path.join(dir, 'bundle.mjs');
  await build({
    stdin: {
      contents: "export * from './src/game/backupReminder.ts';\nexport * from './src/game/strings.ts';\n",
      resolveDir: process.cwd(),
      loader: 'ts',
    },
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'es2020',
    outfile,
    logLevel: 'silent',
  });
  mod = await import(pathToFileURL(outfile).href);
});

after(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
});

const DAY = 24 * 60 * 60 * 1000;
const T = 1_800_000_000_000;

test('keys match the spec and missing keys read as 0 or empty', () => {
  const storage = new MemoryStorage();
  assert.deepEqual(mod.BACKUP_REMINDER_KEYS, {
    need: 'nd.bk.need',
    last: 'nd.bk.last',
    later: 'nd.bk.later',
    got: 'nd.bk.got',
    off: 'nd.bk.off',
    done: 'nd.bk.done',
    dayCount: 'nd.bk.dayCount',
    dayLast: 'nd.bk.dayLast',
  });
  assert.deepEqual(mod.readBackupReminder(storage), {
    need: false,
    last: 0,
    later: 0,
    got: 0,
    off: false,
    done: false,
    dayCount: 0,
    dayLast: '',
  });
  assert.equal(mod.canShowBackupReminder(mod.readBackupReminder(storage), T), false);
});

test('first crate open sets need=1; day count triggers on the third UTC+8 date only', () => {
  const s1 = new MemoryStorage();
  mod.recordBackupCrateOpened(s1);
  assert.equal(s1.getItem('nd.bk.need'), '1');
  assert.equal(mod.canShowBackupReminder(mod.readBackupReminder(s1), T), true);

  const s2 = new MemoryStorage();
  assert.equal(mod.recordBackupFinishedRunDay('2026-12-16', s2).state.dayCount, 1);
  assert.equal(mod.recordBackupFinishedRunDay('2026-12-16', s2).changed, false);
  assert.equal(mod.recordBackupFinishedRunDay('2026-12-17', s2).state.dayCount, 2);
  assert.equal(s2.getItem('nd.bk.need'), null);
  const third = mod.recordBackupFinishedRunDay('2026-12-18', s2);
  assert.equal(third.state.dayCount, 3);
  assert.equal(third.triggered, true);
  assert.equal(s2.getItem('nd.bk.need'), '1');
  assert.equal(s2.getItem('nd.bk.dayLast'), '2026-12-18');
  assert.equal(mod.recordBackupFinishedRunDay('2026-12-20', s2).state.dayCount, 3);
  assert.equal(mod.recordBackupFinishedRunDay('bad-date', s2).changed, false);
});

test('at most one show per 7 days; Later 7 days, Got it 14 days, off and done forever', () => {
  const s = new MemoryStorage();
  mod.markBackupReminderNeeded(s);
  mod.markBackupReminderShown(T, s);
  assert.equal(s.getItem('nd.bk.last'), String(T));
  assert.equal(mod.canShowBackupReminder(mod.readBackupReminder(s), T + mod.BK_SHOW_GAP_MS - 1), false);
  assert.equal(mod.canShowBackupReminder(mod.readBackupReminder(s), T + mod.BK_SHOW_GAP_MS), true);

  mod.dismissBackupReminder('later', T + 100, s);
  assert.equal(mod.canShowBackupReminder(mod.readBackupReminder(s), T + 100 + mod.BK_LATER_HIDE_MS - 1), false);
  assert.equal(mod.canShowBackupReminder(mod.readBackupReminder(s), T + 100 + mod.BK_LATER_HIDE_MS), true);

  mod.dismissBackupReminder('got', T + 200, s);
  assert.equal(mod.canShowBackupReminder(mod.readBackupReminder(s), T + 200 + mod.BK_GOT_HIDE_MS - 1), false);
  assert.equal(mod.canShowBackupReminder(mod.readBackupReminder(s), T + 200 + mod.BK_GOT_HIDE_MS), true);

  mod.dismissBackupReminder('never', T + 300, s);
  assert.equal(s.getItem('nd.bk.off'), '1');
  assert.equal(mod.canShowBackupReminder(mod.readBackupReminder(s), T + 900 * DAY), false);

  const s2 = new MemoryStorage();
  mod.markBackupReminderNeeded(s2);
  mod.markBackupReminderDone(s2);
  assert.equal(s2.getItem('nd.bk.done'), '1');
  assert.equal(mod.canShowBackupReminder(mod.readBackupReminder(s2), T + 900 * DAY), false);
});

test('strings, lengths and static CSS tokens match the spec', () => {
  assert.equal(mod.t('bk.title', 'en'), 'Back up your progress');
  assert.equal(mod.t('bk.title', 'zh'), '备份你的进度');
  assert.equal(
    mod.t('bk.body', 'en'),
    'Keep a copy of your save. Export your code in Settings, then use it on a new device.',
  );
  assert.equal(mod.t('bk.body', 'zh'), '请保存一份存档。在设置中导出代码，即可在新设备上使用。');
  assert.equal(mod.t('bk.export', 'en'), 'Export code');
  assert.equal(mod.t('bk.export', 'zh'), '导出码');
  assert.equal(mod.t('bk.got', 'en'), 'Got it');
  assert.equal(mod.t('bk.got', 'zh'), '知道了');
  assert.equal(mod.t('bk.later', 'en'), 'Later');
  assert.equal(mod.t('bk.later', 'zh'), '稍后');
  assert.equal(mod.t('bk.never', 'en'), 'Stop reminders');
  assert.equal(mod.t('bk.never', 'zh'), '不再提醒');
  assert.ok(mod.t('bk.title', 'en').length <= 24);
  assert.ok([...mod.t('bk.title', 'zh')].length <= 8);
  assert.ok(mod.t('bk.body', 'en').length <= 110);
  assert.ok([...mod.t('bk.body', 'zh')].length <= 44);
  for (const key of ['bk.export', 'bk.got', 'bk.later', 'bk.never']) {
    assert.ok(mod.t(key, 'en').length <= 16, key);
    assert.ok([...mod.t(key, 'zh')].length <= 6, key);
  }
});
