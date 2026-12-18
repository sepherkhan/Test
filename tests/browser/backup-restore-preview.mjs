#!/usr/bin/env node
/**
 * Browser check for PASS J item 8 BACKUP RESTORE PREVIEW.
 * Covers 343 px and 1024 px, EN + zh, preview rows, Cancel, tap outside, Replace,
 * bad code, newer version, settings preservation, zero progress, write failure,
 * Large text, Calm Play and Reduce Motion static sheet.
 * Run after `npm run build`: node tests/browser/backup-restore-preview.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import net from 'node:net';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIST = path.join(ROOT, 'dist');
if (!fs.existsSync(path.join(DIST, 'index.html'))) {
  console.error('dist/index.html is missing. Run `npm run build` first.');
  process.exit(1);
}

function libEnv() {
  const env = { ...process.env };
  const libRoot = '/tmp/neon-libs';
  const libDir = path.join(libRoot, 'usr', 'lib', 'x86_64-linux-gnu');
  if (!env.LD_LIBRARY_PATH && fs.existsSync(path.join(libDir, 'libglib-2.0.so.0'))) {
    env.LD_LIBRARY_PATH = [libDir, path.join(libRoot, 'lib', 'x86_64-linux-gnu')].join(':');
  }
  if (!env.FONTCONFIG_FILE && fs.existsSync(path.join(libRoot, 'usr', 'share', 'fonts'))) {
    const conf = '/tmp/neon-fonts.conf';
    const cache = '/tmp/neon-fc-cache';
    try {
      fs.mkdirSync(cache, { recursive: true });
      if (!fs.existsSync(conf)) {
        fs.writeFileSync(
          conf,
          `<?xml version="1.0"?>\n<!DOCTYPE fontconfig SYSTEM "fonts.dtd">\n<fontconfig><dir>${libRoot}/usr/share/fonts</dir><cachedir>${cache}</cachedir><include ignore_missing="yes">/etc/fonts/conf.d</include></fontconfig>\n`,
        );
      }
      env.FONTCONFIG_FILE = conf;
    } catch {
      /* Fonts stay as available. */
    }
  }
  return env;
}

async function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const port = probe.address().port;
      probe.close(() => resolve(port));
    });
  });
}

const PORT = Number(process.env.BACKUP_RESTORE_PREVIEW_PORT || (await freePort()));
const base = `http://127.0.0.1:${PORT}`;
const server = spawn(
  process.execPath,
  [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
  { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: libEnv() },
);
let serverLog = '';
server.stdout.on('data', (d) => (serverLog += d.toString()));
server.stderr.on('data', (d) => (serverLog += d.toString()));
async function waitForServer() {
  for (let i = 0; i < 120; i++) {
    if (server.exitCode !== null) throw new Error(`vite dev server exited early:\n${serverLog}`);
    try {
      const res = await fetch(base + '/', { cache: 'no-store' });
      if (res.ok) return;
    } catch {
      /* Keep waiting. */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`vite dev server did not start:\n${serverLog}`);
}
await waitForServer();

const NOW = Date.UTC(2026, 11, 17, 10, 0, 0);
const STARTER = 'ship-starhopper';
const STARTERS = [STARTER, 'animal-tabby-cat', 'car-neon-drift'];
const MIXED_SPARKS = 1234567;

const COPY = {
  en: {
    title: 'Check this backup',
    version: 'Save version:',
    sparksLabel: 'SPARKS:',
    cratesLabel: 'Crates opened:',
    skinsLabel: 'Skins owned:',
    badgesLabel: 'Badges:',
    note: 'This replaces your current progress on this device. Your current save is not kept.',
    empty: 'This backup has no progress yet. Loading it will clear your current progress.',
    replace: 'Replace save',
    cancel: 'Cancel',
    invalid: 'This backup code is not valid. Your save was not changed.',
    newer: 'This backup is from a newer version. Update the game before loading it.',
    loaded: 'Backup loaded. Your progress is now from this backup.',
  },
  zh: {
    title: '请确认这份存档',
    version: '存档版本：',
    sparksLabel: '火花：',
    cratesLabel: '已开宝箱：',
    skinsLabel: '已拥有皮肤：',
    badgesLabel: '徽章：',
    note: '这会替换此设备上的当前进度，当前存档不会保留。',
    empty: '这份存档还没有进度。载入后会清除当前进度。',
    replace: '替换存档',
    cancel: '取消',
    invalid: '存档码无效。现有存档没有改变。',
    newer: '这份存档来自更新的版本。请先更新游戏再载入。',
    loaded: '存档已载入。当前进度已换成这份存档。',
  },
};

function fnv1a(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function b64url(text) {
  return Buffer.from(text, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function makeCode(payload) {
  const data = b64url(JSON.stringify(payload));
  return `ND1.${fnv1a(data)}.${data}`;
}

function mixedPayload() {
  return {
    v: 3,
    best: 9000,
    sparks: MIXED_SPARKS,
    owned: STARTERS,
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
      'nd.set.volSfx': '1',
      'nd.lang': 'en',
      'nd.tour.done': '0',
      'nd.err.log': 'backup-error',
      'neonDodge.devGuard': '0',
    },
    lang: 'en',
  };
}

function zeroPayload() {
  return {
    v: 3,
    best: 0,
    sparks: 0,
    owned: [],
    skin: STARTER,
    theme: 'midnight',
    sound: true,
  };
}

function targetSave({ lang, calmPlay = false, reduceMotion = false, textSize = 'm' }) {
  return {
    v: 3,
    best: 111,
    bestSteady: 0,
    sparks: 222,
    sparksAt: NOW,
    owned: [STARTER],
    skin: STARTER,
    skinAt: NOW,
    theme: 'teal',
    themeAt: NOW,
    daily: [],
    dailyHub: { claims: [], streak: 0, lastStreakDate: '', activity: { level: '', crate: '', quick: '' } },
    sound: false,
    soundAt: NOW,
    music: false,
    musicAt: NOW,
    volume: 35,
    volumeAt: NOW,
    volSfx: 35,
    volSfxAt: NOW,
    volMusic: 80,
    volMusicAt: NOW,
    ballSpeed: 120,
    ballSpeedAt: NOW,
    controls: 'keys',
    controlsAt: NOW,
    leftHanded: true,
    leftHandedAt: NOW,
    shake: 'low',
    shakeAt: NOW,
    reduceMotion,
    reduceMotionAt: NOW,
    haptics: false,
    hapticsAt: NOW,
    lang,
    langAt: NOW,
    mute: true,
    muteAt: NOW,
    muted: true,
    mutedAt: NOW,
    textSize,
    textSizeAt: NOW,
    contrast: false,
    contrastAt: NOW,
    calmPlay,
    calmPlayAt: NOW,
    calmSofter: calmPlay,
    calmSofterAt: NOW,
    calmNoBg: calmPlay,
    calmNoBgAt: NOW,
    calmSteady: calmPlay,
    calmSteadyAt: NOW,
    softerFx: calmPlay,
    softerFxAt: NOW,
    stillBg: calmPlay,
    stillBgAt: NOW,
    steadyField: calmPlay,
    steadyFieldAt: NOW,
    oneThumb: true,
    oneThumbAt: NOW,
    premiumPity: 0,
    premiumPityAt: NOW,
    onboarded: true,
    onboardedAt: NOW,
    badges: [],
    stats: { runs: 0, streak: 0, bestStreak: 0, lastPlayDate: '', matches: 0, wins: 0, sparksEarned: 0 },
    badgeMigration: 1,
    updatedAt: NOW,
  };
}

function initScript({ lang, save, keys = {} }) {
  return `(() => { try {
    localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
    const save = ${JSON.stringify(save)};
    localStorage.setItem('neonDodge.save', JSON.stringify(save));
    localStorage.setItem('neonDodge.save.backup', JSON.stringify(save));
    localStorage.setItem('neonDodge.best', String(save.best));
    localStorage.removeItem('neonDodge.campaign');
    localStorage.removeItem('neonDodge.campaign.backup');
    const keys = ${JSON.stringify(keys)};
    for (const [key, value] of Object.entries(keys)) localStorage.setItem(key, String(value));
    localStorage.setItem('nd.newsSeen', 'passD-1');
  } catch (e) {} })();`;
}

let checks = 0;
let failed = 0;
function ok(cond, msg) {
  checks++;
  if (cond) return;
  failed++;
  console.error(`FAIL: ${msg}`);
}
function eq(actual, expected, msg) {
  const same = actual === expected || JSON.stringify(actual) === JSON.stringify(expected);
  ok(same, `${msg} (got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)})`);
}

const { chromium } = await import('playwright');
const browser = await chromium.launch({
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
  env: libEnv(),
});

const contexts = [];
const activeWorkers = { count: 0 };

async function openApp({ width, height, lang, save, keys = {}, reducedMotion = 'no-preference' }) {
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile: width < 600,
    hasTouch: width < 600,
    deviceScaleFactor: 1,
    reducedMotion,
  });
  contexts.push(context);
  await context.addInitScript(initScript({ lang, save, keys }));
  const stats = { apiCalls: 0, external: 0, errors: [], consoleErrors: [] };
  await context.route('**/api/**', async (route) => {
    stats.apiCalls++;
    await route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ ok: false }) });
  });
  context.on('request', (req) => {
    const url = req.url();
    if (!url.startsWith(base) && !url.startsWith('data:') && !url.startsWith('blob:') && !url.startsWith('ws:')) stats.external++;
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  page.on('pageerror', (err) => stats.errors.push(String(err && err.message ? err.message : err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') stats.consoleErrors.push(msg.text());
  });
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15_000,
  });
  await page.evaluate(() => {
    window.__bpWrites = [];
    const orig = Storage.prototype.setItem;
    window.__bpOrigSetItem = orig;
    Storage.prototype.setItem = function patchedSetItem(key, value) {
      if (key === 'neonDodge.save') window.__bpWrites.push(String(key));
      return orig.call(this, key, value);
    };
    window.__bpWorkerCount = 0;
    const OrigWorker = window.Worker;
    if (typeof OrigWorker === 'function') {
      window.Worker = function CountingWorker(...args) {
        window.__bpWorkerCount++;
        return new OrigWorker(...args);
      };
      window.Worker.prototype = OrigWorker.prototype;
    }
  });
  return { context, page, stats };
}

async function openSettings(page, lang) {
  await page.locator('#btn-settings').click();
  await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'settings', { timeout: 8_000 });
  await page.waitForFunction(
    () => document.getElementById('screen-settings')?.dataset.lang === undefined || true,
    { timeout: 1_000 },
  ).catch(() => {});
  await page.locator('#set-import-btn').click();
  await page.waitForFunction(() => !document.getElementById('set-import-panel')?.hidden, { timeout: 8_000 });
  return lang;
}

async function fillImport(page, code) {
  if (await page.locator('#set-import-panel').isHidden()) {
    await page.locator('#set-import-btn').click();
    await page.waitForFunction(() => !document.getElementById('set-import-panel')?.hidden, { timeout: 8_000 });
  }
  await page.locator('#set-import-code').fill(code);
  await page.locator('#btn-set-import').click();
}

async function waitPreview(page) {
  await page.waitForFunction(() => document.getElementById('backup-preview')?.hidden === false, { timeout: 8_000 });
}

async function snapshot(page) {
  return page.evaluate(() =>
    JSON.stringify(
      Object.fromEntries(
        Array.from({ length: localStorage.length }, (_, i) => {
          const key = localStorage.key(i);
          return [key, localStorage.getItem(key)];
        }).sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
      ),
    ),
  );
}

async function previewInfo(page) {
  return page.evaluate(() => {
    const rect = (node) => {
      const r = node.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
    };
    const wrap = document.getElementById('backup-preview');
    const sheet = document.getElementById('backup-preview-sheet');
    const title = document.getElementById('backup-preview-title');
    const rows = Array.from(document.querySelectorAll('#backup-preview .backup-preview__row')).map((row) => {
      const label = row.querySelector('.backup-preview__label');
      const value = row.querySelector('.backup-preview__value');
      const lr = rect(label);
      const vr = rect(value);
      return {
        row: row.getAttribute('data-backup-row'),
        label: label.textContent,
        value: value.textContent,
        rowText: row.textContent.replace(/\s+/g, ' ').trim(),
        ariaLabelledby: row.getAttribute('aria-labelledby'),
        labelRect: lr,
        valueRect: vr,
        labelScroll: label.scrollWidth,
        labelClient: label.clientWidth,
        valueScroll: value.scrollWidth,
        valueClient: value.clientWidth,
        rowScroll: row.scrollWidth,
        rowClient: row.clientWidth,
      };
    });
    const all = [wrap, ...wrap.querySelectorAll('*')];
    const style = (el) => {
      const cs = getComputedStyle(el);
      return {
        animationName: cs.animationName,
        transitionDuration: cs.transitionDuration,
        transform: cs.transform,
        color: cs.color,
        backgroundColor: cs.backgroundColor,
        borderTopColor: cs.borderTopColor,
      };
    };
    const reds = all
      .map((el) => style(el))
      .flatMap((s) => [s.color, s.backgroundColor, s.borderTopColor])
      .filter((v) => {
        const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(v || '');
        if (!m) return false;
        const [r, g, b] = [Number(m[1]), Number(m[2]), Number(m[3])];
        return r >= 150 && r > g * 1.45 && r > b * 1.45;
      }).length;
    const animated = all.filter((el) => {
      const s = style(el);
      const anim = (s.animationName || '').split(',').some((v) => v.trim() !== 'none' && v.trim() !== '');
      const trans = (s.transitionDuration || '').split(',').some((v) => v.trim() !== '0s' && v.trim() !== '');
      return anim || trans;
    }).length;
    return {
      hidden: wrap.hidden,
      title: title.textContent,
      titleFocused: document.activeElement === title,
      activeId: document.activeElement?.id ?? '',
      rows,
      noProgressHidden: document.getElementById('backup-preview-no-progress').hidden,
      noProgress: document.getElementById('backup-preview-no-progress').textContent,
      note: document.getElementById('backup-preview-note').textContent,
      replace: document.getElementById('btn-backup-preview-replace').textContent,
      cancel: document.getElementById('btn-backup-preview-cancel').textContent,
      sheetRect: rect(sheet),
      sheetPadding: getComputedStyle(sheet).padding,
      sheetOverflowX: sheet.scrollWidth - sheet.clientWidth,
      bodyOverflowX: document.documentElement.scrollWidth - window.innerWidth,
      viewport: { w: window.innerWidth, h: window.innerHeight },
      animated,
      reds,
      live: {
        importRole: document.getElementById('set-import-status').getAttribute('role'),
        importLive: document.getElementById('set-import-status').getAttribute('aria-live'),
        errorRole: document.getElementById('backup-preview-error').getAttribute('role'),
        errorLive: document.getElementById('backup-preview-error').getAttribute('aria-live'),
        loadedRole: document.getElementById('set-backup-loaded').getAttribute('role'),
        loadedLive: document.getElementById('set-backup-loaded').getAttribute('aria-live'),
      },
    };
  });
}

async function afterRestoreState(page) {
  return page.evaluate(() => {
    const get = (k) => localStorage.getItem(k);
    let save = null;
    let campaign = null;
    try {
      save = JSON.parse(get('neonDodge.save'));
    } catch {
      save = null;
    }
    try {
      campaign = JSON.parse(get('neonDodge.campaign'));
    } catch {
      campaign = null;
    }
    const loaded = document.getElementById('set-backup-loaded');
    const rows = document.querySelector('#set-g-backup')?.parentElement?.querySelector('.set-group__rows');
    return {
      hidden: document.getElementById('backup-preview').hidden,
      activeId: document.activeElement?.id ?? '',
      loadedHidden: loaded.hidden,
      loadedText: loaded.textContent,
      loadedTop: loaded.getBoundingClientRect().top,
      rowsTop: rows ? rows.getBoundingClientRect().top : 0,
      loadedInBackup: loaded.closest('.set-group')?.getAttribute('data-group') === 'backup',
      loadedCount: Array.from(document.querySelectorAll('[aria-live]')).filter(
        (el) => el.getAttribute('aria-live') === 'polite' && (el.textContent || '').trim() === loaded.textContent.trim(),
      ).length,
      save,
      campaign,
      best: get('neonDodge.best'),
      set: {
        volSfx: get('nd.set.volSfx'),
        volMusic: get('nd.set.volMusic'),
        muted: get('nd.set.muted'),
        textSize: get('nd.set.textSize'),
        contrast: get('nd.set.contrast'),
        quietHub: get('nd.set.quietHub'),
        oneThumb: get('nd.set.oneThumb'),
      },
      keep: {
        lang: get('nd.lang'),
        tour: get('nd.tour.done'),
        err: get('nd.err.log'),
        dev: get('neonDodge.devGuard'),
      },
      progress: {
        stats: get('nd.stats'),
        qprog: get('nd.qprog'),
        fav: get('nd.col.fav'),
        dcbest: get('nd.dcbest'),
        seasonBest: get('nd.st.seasonBest'),
        last: get('nd.st.last'),
        rooms: get('nd.rec.rooms'),
        wgoal: get('nd.wgoal'),
        hsNotice: get('nd.hs.notice'),
      },
      writes: window.__bpWrites.slice(),
      workers: window.__bpWorkerCount,
    };
  });
}

function assertGeometry(info, label, { large = false } = {}) {
  const { sheetRect, viewport } = info;
  eq(Math.round(sheetRect.left + sheetRect.width / 2), Math.round(viewport.w / 2), `${label}: sheet centered`);
  ok(Math.abs(sheetRect.width - Math.min(viewport.w, 720)) <= 1.5, `${label}: sheet width ${sheetRect.width} is min(viewport, 720)`);
  ok(sheetRect.left >= -1 && sheetRect.right <= viewport.w + 1, `${label}: sheet stays in viewport`);
  eq(info.sheetPadding, '16px', `${label}: sheet padding 16 px`);
  ok(info.sheetOverflowX <= 1, `${label}: sheet has no horizontal overflow (${info.sheetOverflowX})`);
  ok(info.bodyOverflowX <= 1, `${label}: page has no horizontal overflow (${info.bodyOverflowX})`);
  for (const row of info.rows) {
    const tag = `${label} ${row.row}`;
    ok(row.labelScroll <= row.labelClient + 1, `${tag}: label does not clip (${row.labelScroll}/${row.labelClient})`);
    ok(row.valueScroll <= row.valueClient + 1, `${tag}: value does not clip (${row.valueScroll}/${row.valueClient})`);
    ok(row.rowScroll <= row.rowClient + 1, `${tag}: row does not clip (${row.rowScroll}/${row.rowClient})`);
    ok(row.valueRect.right <= sheetRect.right + 1 && row.valueRect.left >= sheetRect.left - 1, `${tag}: value in sheet`);
    ok(row.labelRect.right <= sheetRect.right + 1 && row.labelRect.left >= sheetRect.left - 1, `${tag}: label in sheet`);
    if (large) {
      ok(row.valueRect.top >= row.labelRect.bottom - 1.5, `${tag}: large text value drops to next line`);
      ok(Math.abs(row.valueRect.left - row.labelRect.left) <= 2.5, `${tag}: large text value is left aligned`);
    } else {
      ok(Math.abs(row.valueRect.top - row.labelRect.top) <= 4, `${tag}: normal text label and value share one line`);
    }
  }
}

async function clickReplaceAndCheck(page, lang, target, label) {
  const before = await afterRestoreState(page);
  const copy = COPY[lang];
  ok(before.writes.length === 0, `${label}: no save write before Replace (${before.writes.length})`);
  await page.locator('#btn-backup-preview-replace').click();
  await page.waitForFunction(() => document.getElementById('backup-preview')?.hidden === true, { timeout: 8_000 });
  const after = await afterRestoreState(page);
  ok(after.hidden, `${label}: preview closes after Replace`);
  eq(after.activeId, 'btn-set-import', `${label}: focus returns to Import after Replace`);
  eq(after.loadedHidden, false, `${label}: loaded line is visible`);
  eq(after.loadedText, copy.loaded, `${label}: loaded line exact copy`);
  ok(after.loadedInBackup, `${label}: loaded line is inside Backup`);
  ok(after.loadedTop < after.rowsTop, `${label}: loaded line is at top of Backup`);
  eq(after.loadedCount, 1, `${label}: loaded line announced once in a polite live region`);
  eq(after.writes.length, 1, `${label}: neonDodge.save written exactly once (${after.writes.length})`);
  eq(after.workers, 0, `${label}: no Worker started`);

  eq(after.save.best, 9000, `${label}: backup best restored`);
  eq(after.save.sparks, MIXED_SPARKS, `${label}: backup SPARKS restored`);
  ok(Array.isArray(after.save.owned) && after.save.owned.includes('animal-tabby-cat'), `${label}: backup skins restored`);
  eq(after.save.skin, 'animal-tabby-cat', `${label}: backup selected skin restored`);
  eq(after.save.badges.length, 1, `${label}: backup badges restored`);
  eq(after.save.stats.cratesOpened, 42, `${label}: backup crate count restored`);
  eq(after.save.stats.runs, 4, `${label}: backup stats restored`);
  eq(after.best, '9000', `${label}: best mirror synced`);

  // Device settings stay from before the restore.
  eq(after.save.sound, false, `${label}: sound setting kept`);
  eq(after.save.music, false, `${label}: music setting kept`);
  eq(after.save.theme, 'teal', `${label}: theme setting kept`);
  eq(after.save.volSfx, 35, `${label}: sfx volume kept`);
  eq(after.save.volMusic, 80, `${label}: music volume kept`);
  eq(after.save.muted, true, `${label}: mute kept`);
  eq(after.save.textSize, target.textSize, `${label}: text size kept`);
  eq(after.save.contrast, false, `${label}: contrast kept`);
  eq(after.save.oneThumb, true, `${label}: one-thumb kept`);
  eq(after.save.calmPlay, target.calmPlay, `${label}: calm play kept`);
  eq(after.save.reduceMotion, target.reduceMotion, `${label}: reduce motion kept`);
  eq(after.save.lang, lang, `${label}: language kept in save`);
  eq(after.set.volSfx, '35', `${label}: nd.set.volSfx kept`);
  eq(after.set.volMusic, '80', `${label}: nd.set.volMusic kept`);
  eq(after.set.muted, 'true', `${label}: nd.set.muted kept`);
  eq(after.set.textSize, target.textSize, `${label}: nd.set.textSize kept`);
  eq(after.set.contrast, 'false', `${label}: nd.set.contrast kept`);
  eq(after.set.quietHub, 'true', `${label}: nd.set.quietHub kept`);
  eq(after.set.oneThumb, 'true', `${label}: nd.set.oneThumb kept`);
  eq(after.keep.lang, lang, `${label}: nd.lang kept`);
  eq(after.keep.tour, '1', `${label}: nd.tour.done kept`);
  eq(after.keep.err, 'keep-error', `${label}: nd.err.log kept`);
  eq(after.keep.dev, '1', `${label}: dev key kept`);

  eq(after.progress.stats, '{"runs":4}', `${label}: backup nd.stats restored`);
  eq(after.progress.qprog, '{"run":2}', `${label}: backup nd.qprog restored`);
  eq(after.progress.fav, '["animal-tabby-cat"]', `${label}: backup nd.col.fav restored`);
  eq(after.progress.dcbest, '777', `${label}: backup nd.dcbest restored`);
  eq(after.progress.seasonBest, null, `${label}: old nd.st.* cleared`);
  eq(after.progress.last, null, `${label}: old nd.st.last cleared`);
  eq(after.progress.rooms, null, `${label}: old nd.rec.rooms cleared`);
  eq(after.progress.wgoal, null, `${label}: old nd.wgoal cleared`);
  eq(after.progress.hsNotice, null, `${label}: old nd.hs.notice cleared`);
  eq(after.campaign?.levels?.['1']?.stars, 3, `${label}: backup campaign restored`);

  // The loaded line clears on the next screen change.
  await page.locator('#btn-settings-close').click();
  await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'menu', { timeout: 8_000 });
  await openSettings(page, lang);
  const cleared = await page.evaluate(() => ({
    hidden: document.getElementById('set-backup-loaded').hidden,
    text: document.getElementById('set-backup-loaded').textContent,
  }));
  eq(cleared.hidden, true, `${label}: loaded line hidden after next screen open`);
  eq(cleared.text, '', `${label}: loaded line cleared after next screen open`);
}

try {
  // Main matrix: EN/zh at 343 and 1024 px.
  for (const vp of [
    { name: '343', width: 343, height: 740 },
    { name: '1024', width: 1024, height: 768 },
  ]) {
    for (const lang of ['en', 'zh']) {
      const scope = `${vp.name}-${lang}`;
      const copy = COPY[lang];
      const target = targetSave({ lang, textSize: 'm' });
      const keys = {
        'nd.set.volSfx': '35',
        'nd.set.volMusic': '80',
        'nd.set.muted': 'true',
        'nd.set.textSize': 'm',
        'nd.set.contrast': 'false',
        'nd.set.quietHub': 'true',
        'nd.set.oneThumb': 'true',
        'nd.tour.done': '1',
        'nd.err.log': 'keep-error',
        'neonDodge.devGuard': '1',
        'nd.stats': '{"runs":99}',
        'nd.st.seasonBest': '7',
        'nd.st.last': 'old-level',
        'nd.rec.rooms': '["OLD1"]',
        'nd.dcbest': '9999',
        'nd.qprog': '{"run":8}',
        'nd.wgoal': 'old-week',
        'nd.col.fav': '["old-skin"]',
        'nd.hs.notice': 'old-notice',
      };
      const { page, stats } = await openApp({
        width: vp.width,
        height: vp.height,
        lang,
        save: target,
        keys,
      });
      await openSettings(page, lang);

      // Zero-progress preview: all rows and the no-progress line; cancel changes nothing.
      const zeroBefore = await snapshot(page);
      await fillImport(page, makeCode(zeroPayload()));
      await waitPreview(page);
      let info = await previewInfo(page);
      eq(info.title, copy.title, `${scope}: zero preview title`);
      eq(info.rows[0].value, '3', `${scope}: zero preview version row`);
      for (const row of info.rows.slice(1)) eq(row.value, '0', `${scope}: zero row ${row.row} shows 0`);
      eq(info.noProgressHidden, false, `${scope}: zero progress line visible`);
      eq(info.noProgress, copy.empty, `${scope}: zero progress line copy`);
      eq(info.note, copy.note, `${scope}: replaces note copy`);
      assertGeometry(info, `${scope}-zero`);
      await page.locator('#btn-backup-preview-cancel').click();
      await page.waitForFunction(() => document.getElementById('backup-preview')?.hidden === true, { timeout: 8_000 });
      eq(await snapshot(page), zeroBefore, `${scope}: zero Cancel writes nothing`);
      eq(await page.evaluate(() => document.activeElement?.id), 'btn-set-import', `${scope}: zero Cancel focus Import`);

      // Mixed valid backup preview, focus order, tap outside and cancel.
      const before = await snapshot(page);
      await fillImport(page, makeCode(mixedPayload()));
      await waitPreview(page);
      info = await previewInfo(page);
      eq(info.title, copy.title, `${scope}: preview title`);
      ok(info.titleFocused, `${scope}: focus starts on title`);
      eq(info.rows.map((r) => r.label), [copy.version, copy.sparksLabel, copy.cratesLabel, copy.skinsLabel, copy.badgesLabel], `${scope}: row labels`);
      eq(info.rows.map((r) => r.value), ['3', '1,234,567', '42', '3', '1'], `${scope}: row values with comma digits`);
      ok(info.rows.every((r) => r.ariaLabelledby), `${scope}: every row has an accessible name`);
      eq(info.noProgressHidden, true, `${scope}: no-progress line hidden for mixed backup`);
      eq(info.note, copy.note, `${scope}: note copy`);
      eq(info.replace, copy.replace, `${scope}: Replace button copy`);
      eq(info.cancel, copy.cancel, `${scope}: Cancel button copy`);
      eq(info.live.importRole, 'status', `${scope}: Import status role is status`);
      eq(info.live.importLive, 'polite', `${scope}: Import status aria-live is polite`);
      eq(info.live.errorRole, 'status', `${scope}: preview error role is status`);
      eq(info.live.errorLive, 'polite', `${scope}: preview error aria-live is polite`);
      eq(info.live.loadedRole, 'status', `${scope}: loaded line role is status`);
      eq(info.live.loadedLive, 'polite', `${scope}: loaded line aria-live is polite`);
      assertGeometry(info, scope);

      await page.keyboard.press('Tab');
      eq(await page.evaluate(() => document.activeElement?.id), 'btn-backup-preview-replace', `${scope}: Tab from title reaches Replace`);
      await page.keyboard.press('Tab');
      eq(await page.evaluate(() => document.activeElement?.id), 'btn-backup-preview-cancel', `${scope}: second Tab reaches Cancel`);
      await page.keyboard.press('Tab');
      eq(await page.evaluate(() => document.activeElement?.id), 'btn-backup-preview-replace', `${scope}: focus trap wraps to Replace`);
      await page.keyboard.press('Shift+Tab');
      eq(await page.evaluate(() => document.activeElement?.id), 'btn-backup-preview-cancel', `${scope}: Shift+Tab wraps to Cancel`);

      await page.locator('#btn-backup-preview-cancel').click();
      await page.waitForFunction(() => document.getElementById('backup-preview')?.hidden === true, { timeout: 8_000 });
      eq(await snapshot(page), before, `${scope}: Cancel writes nothing`);
      eq(await page.evaluate(() => document.activeElement?.id), 'btn-set-import', `${scope}: Cancel focus Import`);

      // Tap outside closes with no write.
      await fillImport(page, makeCode(mixedPayload()));
      await waitPreview(page);
      await page.mouse.click(4, 4);
      await page.waitForFunction(() => document.getElementById('backup-preview')?.hidden === true, { timeout: 8_000 });
      eq(await snapshot(page), before, `${scope}: tap outside writes nothing`);
      eq(await page.evaluate(() => document.activeElement?.id), 'btn-set-import', `${scope}: tap outside focus Import`);

      // Bad code and newer version: exact calm lines, no sheet, no write.
      await fillImport(page, 'ND1.00000000.not-a-real-code');
      await page.waitForFunction(() => document.getElementById('set-import-status')?.dataset.state === 'error', { timeout: 8_000 });
      eq(await page.locator('#set-import-status').textContent(), copy.invalid, `${scope}: bad code line exact`);
      eq(await page.locator('#backup-preview').isHidden(), true, `${scope}: bad code no sheet`);
      eq(await page.evaluate(() => document.activeElement?.id), 'set-import-code', `${scope}: bad code focus field`);
      eq(await snapshot(page), before, `${scope}: bad code writes nothing`);

      await fillImport(page, makeCode({ ...mixedPayload(), v: 4 }));
      await page.waitForFunction(
        (expected) => document.getElementById('set-import-status')?.textContent === expected,
        copy.newer,
        { timeout: 8_000 },
      );
      eq(await page.locator('#set-import-status').textContent(), copy.newer, `${scope}: newer version line exact`);
      eq(await page.locator('#backup-preview').isHidden(), true, `${scope}: newer version no sheet`);
      eq(await page.evaluate(() => document.activeElement?.id), 'set-import-code', `${scope}: newer version focus field`);
      eq(await snapshot(page), before, `${scope}: newer version writes nothing`);

      // Confirm Replace.
      await page.evaluate(() => {
        window.__bpWrites = [];
      });
      await fillImport(page, makeCode(mixedPayload()));
      await waitPreview(page);
      await clickReplaceAndCheck(page, lang, { ...target, textSize: 'm' }, scope);
      ok(stats.apiCalls === 0 && stats.external === 0, `${scope}: no network calls (${stats.apiCalls}/${stats.external})`);
      ok(stats.errors.length === 0 && stats.consoleErrors.length === 0, `${scope}: no page errors (${stats.errors.join(' | ')} / ${stats.consoleErrors.join(' | ')})`);
      await page.context().close();
    }
  }

  // Large text at 343 px: value drops to the next line, left aligned, no clipping.
  for (const lang of ['en', 'zh']) {
    const scope = `large-${lang}`;
    const target = targetSave({ lang, textSize: 'l' });
    const keys = {
      'nd.set.volSfx': '35',
      'nd.set.volMusic': '80',
      'nd.set.muted': 'true',
      'nd.set.textSize': 'l',
      'nd.set.contrast': 'false',
      'nd.set.quietHub': 'true',
      'nd.set.oneThumb': 'true',
      'nd.tour.done': '1',
      'nd.err.log': 'keep-error',
      'neonDodge.devGuard': '1',
    };
    const { page } = await openApp({ width: 343, height: 740, lang, save: target, keys });
    await openSettings(page, lang);
    await fillImport(page, makeCode(mixedPayload()));
    await waitPreview(page);
    const info = await previewInfo(page);
    eq(info.title, COPY[lang].title, `${scope}: title`);
    eq(info.rows[1].value, '1,234,567', `${scope}: comma digits`);
    assertGeometry(info, scope, { large: true });
    ok(info.animated === 0, `${scope}: static sheet has no animation (${info.animated})`);
    await page.locator('#btn-backup-preview-cancel').click();
    await page.context().close();
  }

  // Calm Play: static sheet, no slide/fade/scale.
  {
    const scope = 'calm-en';
    const lang = 'en';
    const target = targetSave({ lang, calmPlay: true });
    const keys = {
      'nd.set.volSfx': '35',
      'nd.set.volMusic': '80',
      'nd.set.muted': 'true',
      'nd.set.textSize': 'm',
      'nd.set.oneThumb': 'true',
      'nd.calmPlay': 'true',
    };
    const { page } = await openApp({ width: 343, height: 740, lang, save: target, keys });
    await openSettings(page, lang);
    await fillImport(page, makeCode(mixedPayload()));
    await waitPreview(page);
    const info = await previewInfo(page);
    const calm = await page.evaluate(() => ({
      calm: document.getElementById('app')?.dataset.calm,
      animated: (() => {
        const all = [document.getElementById('backup-preview'), ...document.querySelectorAll('#backup-preview *')];
        return all.filter((el) => {
          const cs = getComputedStyle(el);
          const anim = (cs.animationName || '').split(',').some((v) => v.trim() !== 'none' && v.trim() !== '');
          const trans = (cs.transitionDuration || '').split(',').some((v) => v.trim() !== '0s' && v.trim() !== '');
          return anim || trans || (cs.transform && cs.transform !== 'none');
        }).length;
      })(),
    }));
    eq(calm.calm, 'true', `${scope}: Calm Play flag on`);
    eq(info.animated, 0, `${scope}: Calm Play sheet has no animation`);
    eq(calm.animated, 0, `${scope}: Calm Play sheet has no transform or transition`);
    eq(info.reds, 0, `${scope}: Calm Play sheet has no red`);
    await page.locator('#btn-backup-preview-cancel').click();
    await page.context().close();
  }

  // Reduce Motion (system setting and saved setting): static sheet.
  {
    const scope = 'reduce-zh';
    const lang = 'zh';
    const target = targetSave({ lang, reduceMotion: true });
    const keys = {
      'nd.set.volSfx': '35',
      'nd.set.volMusic': '80',
      'nd.set.muted': 'true',
      'nd.set.textSize': 'm',
      'nd.set.oneThumb': 'true',
    };
    const { page } = await openApp({
      width: 343,
      height: 740,
      lang,
      save: target,
      keys,
      reducedMotion: 'reduce',
    });
    await openSettings(page, lang);
    await fillImport(page, makeCode(mixedPayload()));
    await waitPreview(page);
    const info = await previewInfo(page);
    const reduce = await page.evaluate(() => ({
      reduce: document.getElementById('app')?.dataset.reduceMotion,
      animated: (() => {
        const all = [document.getElementById('backup-preview'), ...document.querySelectorAll('#backup-preview *')];
        return all.filter((el) => {
          const cs = getComputedStyle(el);
          const anim = (cs.animationName || '').split(',').some((v) => v.trim() !== 'none' && v.trim() !== '');
          const trans = (cs.transitionDuration || '').split(',').some((v) => v.trim() !== '0s' && v.trim() !== '');
          return anim || trans || (cs.transform && cs.transform !== 'none');
        }).length;
      })(),
    }));
    eq(reduce.reduce, 'true', `${scope}: Reduce Motion flag on`);
    eq(info.animated, 0, `${scope}: Reduce Motion sheet has no animation`);
    eq(reduce.animated, 0, `${scope}: Reduce Motion sheet has no transform or transition`);
    eq(info.reds, 0, `${scope}: Reduce Motion sheet has no red`);
    eq(info.noProgressHidden, true, `${scope}: zh preview loaded on key line`);
    await page.locator('#btn-backup-preview-cancel').click();
    await page.context().close();
  }

  // Simulated write failure: keep old save in storage and memory, no partial write.
  {
    const scope = 'write-failure';
    const lang = 'en';
    const target = targetSave({ lang, textSize: 'm' });
    const keys = {
      'nd.set.volSfx': '35',
      'nd.set.volMusic': '80',
      'nd.set.muted': 'true',
      'nd.set.textSize': 'm',
      'nd.set.oneThumb': 'true',
      'nd.tour.done': '1',
      'nd.err.log': 'keep-error',
      'neonDodge.devGuard': '1',
      'nd.stats': '{"runs":99}',
    };
    const { page } = await openApp({ width: 343, height: 740, lang, save: target, keys });
    await openSettings(page, lang);
    const before = await snapshot(page);
    await fillImport(page, makeCode(mixedPayload()));
    await waitPreview(page);
    await page.evaluate(() => {
      const orig = Storage.prototype.setItem;
      window.__bpFailRestore = () => {
        Storage.prototype.setItem = orig;
      };
      Storage.prototype.setItem = function failingSave(key, value) {
        if (key === 'neonDodge.save') throw new DOMException('QuotaExceededError');
        return orig.call(this, key, value);
      };
    });
    await page.locator('#btn-backup-preview-replace').click();
    await page.waitForFunction(() => document.getElementById('backup-preview-error')?.hidden === false, { timeout: 8_000 });
    const failed = await page.evaluate(() => ({
      previewHidden: document.getElementById('backup-preview').hidden,
      error: document.getElementById('backup-preview-error').textContent,
      errorHidden: document.getElementById('backup-preview-error').hidden,
      activeId: document.activeElement?.id ?? '',
    }));
    eq(failed.previewHidden, false, `${scope}: preview stays open on write error`);
    eq(failed.error, 'Could not restore the save on this device.', `${scope}: calm write error line`);
    eq(failed.errorHidden, false, `${scope}: write error line visible`);
    eq(await snapshot(page), before, `${scope}: old storage byte-identical after write failure`);
    const liveState = await page.evaluate(() => ({
      sparks: window.__neonDodge.debugState ? window.__neonDodge.debugState().coins : null,
      saveSparks: JSON.parse(localStorage.getItem('neonDodge.save')).sparks,
    }));
    eq(liveState.saveSparks, 222, `${scope}: old save spark balance stays in storage`);
    if (liveState.sparks !== null) eq(liveState.sparks, 222, `${scope}: old save spark balance stays in memory`);
    await page.evaluate(() => window.__bpFailRestore());
    await page.locator('#btn-backup-preview-cancel').click();
    await page.waitForFunction(() => document.getElementById('backup-preview')?.hidden === true, { timeout: 8_000 });
    eq(await snapshot(page), before, `${scope}: Cancel after failure writes nothing`);
    await page.context().close();
  }
} finally {
  await browser.close();
  server.kill();
  for (const context of contexts) {
    try {
      await context.close();
    } catch {
      /* Already closed. */
    }
  }
}

console.log(`${checks} checks, ${failed} failed`);
if (failed > 0) process.exit(1);
