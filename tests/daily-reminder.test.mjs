import test, { after, before } from 'node:test';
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
  removeItem(key) {
    this.map.delete(key);
  }
}

let dir;
let mod;

before(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'neon-daily-reminder-'));
  const outfile = path.join(dir, 'bundle.mjs');
  await build({
    stdin: {
      contents: "export * from './src/game/dailyReminder.ts';\nexport * from './src/game/strings.ts';\n",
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

const TODAY = '2026-12-17';
const TOMORROW = '2026-12-18';
const YESTERDAY = '2026-12-16';

function withStorage(fn) {
  const storage = new MemoryStorage();
  const previous = globalThis.window;
  globalThis.window = { localStorage: storage };
  try {
    return fn(storage);
  } finally {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  }
}

test('default off, toggle persists, and nd.dcday stays read-only', () => {
  withStorage((storage) => {
    assert.equal(mod.DAILY_REMINDER_KEY, 'nd.set.remind');
    assert.equal(mod.DAILY_REMINDER_READ_KEYS.dailyChallengeDay, 'nd.dcday');
    assert.equal(mod.readDailyReminder(), false);
    assert.equal(storage.getItem('nd.set.remind'), null);

    storage.setItem('nd.dcday', `${YESTERDAY}|1`);
    assert.equal(mod.writeDailyReminder(true), true);
    assert.equal(storage.getItem('nd.set.remind'), 'true');
    assert.equal(mod.readDailyReminder(), true);
    assert.equal(storage.getItem('nd.dcday'), `${YESTERDAY}|1`);

    assert.equal(mod.writeDailyReminder(false), false);
    assert.equal(storage.getItem('nd.set.remind'), 'false');
    assert.equal(mod.readDailyReminder(), false);
    assert.equal(storage.getItem('nd.dcday'), `${YESTERDAY}|1`);

    storage.setItem('nd.set.remind', 'garbage');
    assert.equal(mod.readDailyReminder(), false);
    storage.setItem('nd.set.remind', '1');
    assert.equal(mod.readDailyReminder(), true);
  });
});

test('next-time string uses the real local-midnight Daily Challenge reset time', () => {
  const now = new Date(2026, 11, 17, 10, 30, 0).getTime();
  const reset = new Date(mod.nextDailyChallengeReset(now));
  assert.equal(reset.getFullYear(), 2026);
  assert.equal(reset.getMonth(), 11);
  assert.equal(reset.getDate(), 18);
  assert.equal(reset.getHours(), 0);
  assert.equal(reset.getMinutes(), 0);
  assert.equal(mod.formatNextDailyChallengeTime(now), '00:00');
  assert.equal(mod.formatNextDailyChallengeTime(new Date(2026, 11, 17, 23, 59, 59).getTime()), '00:00');
  assert.equal(
    mod.formatString(mod.t('set.remind.next', 'en'), { time: mod.formatNextDailyChallengeTime(now) }),
    'Next Daily Challenge: 00:00',
  );
  assert.equal(
    mod.formatString(mod.t('set.remind.next', 'zh'), { time: mod.formatNextDailyChallengeTime(now) }),
    '下一次每日挑战：00:00',
  );
});

test('note shows once per day only when on and nd.dcday is older than today', () => {
  withStorage((storage) => {
    storage.setItem('nd.dcday', `${YESTERDAY}|1`);
    mod.writeDailyReminder(false);
    assert.equal(mod.isDailyReminderDue(TODAY), false);

    mod.writeDailyReminder(true);
    assert.equal(mod.isDailyChallengeReady(TODAY), true);
    assert.equal(mod.isDailyReminderDue(TODAY), true);
    assert.equal(mod.markDailyReminderSeen(TODAY), true);
    assert.equal(storage.getItem(mod.DAILY_REMINDER_SEEN_KEY), TODAY);
    assert.equal(mod.isDailyReminderDue(TODAY), false);
    assert.equal(mod.isDailyReminderDue(TOMORROW), true);
    mod.markDailyReminderSeen(TOMORROW);
    assert.equal(mod.isDailyReminderDue(TOMORROW), false);

    storage.setItem('nd.dcday', `${TOMORROW}|1`);
    assert.equal(mod.isDailyChallengeReady(TOMORROW), false);
    storage.setItem('nd.dcday', `${TODAY}|0`);
    assert.equal(mod.isDailyChallengeReady(TODAY), false);
    storage.setItem('nd.dcday', 'bad|1');
    assert.equal(mod.isDailyChallengeReady(TODAY), true);
    assert.equal(storage.getItem('nd.dcday'), 'bad|1');
  });
});

test('exact EN and zh strings match the brief', () => {
  assert.equal(mod.t('set.remind', 'en'), 'Daily Challenge reminder');
  assert.equal(mod.t('set.remind', 'zh'), '每日挑战提醒');
  assert.equal(
    mod.t('set.remind.desc', 'en'),
    'Shows the next Daily Challenge time and a note when a new one is ready.',
  );
  assert.equal(mod.t('set.remind.desc', 'zh'), '显示下一次每日挑战的时间，并在新的挑战准备好时显示提示。');
  assert.equal(
    mod.t('set.remind.note', 'en'),
    'Shows in the app only. The app does not send alerts when it is closed.',
  );
  assert.equal(mod.t('set.remind.note', 'zh'), '仅在游戏内显示。游戏关闭时不会发送提醒。');
  assert.equal(mod.t('set.remind.ready', 'en'), 'A new Daily Challenge is ready.');
  assert.equal(mod.t('set.remind.ready', 'zh'), '新的每日挑战已准备好。');
  assert.equal(mod.t('set.remind.open', 'en'), 'Open Daily Challenge');
  assert.equal(mod.t('set.remind.open', 'zh'), '打开每日挑战');
  assert.equal(mod.t('set.remind.notNow', 'en'), 'Not now');
  assert.equal(mod.t('set.remind.notNow', 'zh'), '暂不');
});
