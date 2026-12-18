#!/usr/bin/env node
/**
 * Browser check for PASS H item 4: ONE-THUMB LAYOUT.
 * 343x720 + 1024x768, EN + zh, Calm Play / Reduce Motion, toggle off restore.
 * Run after `npm run build`: node tests/browser/one-thumb-layout.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

async function loadPlaywright() {
  const candidates = ['playwright'];
  try {
    for (const d of fs.readdirSync(path.join(os.homedir(), '.npm', '_npx'))) {
      candidates.push(path.join(os.homedir(), '.npm', '_npx', d, 'node_modules', 'playwright', 'index.mjs'));
    }
  } catch {}
  for (const c of candidates) {
    try {
      const mod = await import(c === 'playwright' ? c : pathToFileURL(c).href);
      const chromium = mod.chromium || mod.default?.chromium;
      if (chromium) return chromium;
    } catch {}
  }
  throw new Error('Playwright Chromium is not available.');
}

function libEnv() {
  const env = { ...process.env };
  const libRoot = '/tmp/neon-libs';
  const libDir = path.join(libRoot, 'usr', 'lib', 'x86_64-linux-gnu');
  if (!env.LD_LIBRARY_PATH && fs.existsSync(path.join(libDir, 'libglib-2.0.so.0'))) {
    env.LD_LIBRARY_PATH = [libDir, path.join(libRoot, 'lib', 'x86_64-linux-gnu')].join(':');
  }
  if (!env.FONTCONFIG_FILE && fs.existsSync(path.join(libRoot, 'usr', 'share', 'fonts'))) {
    const conf = path.join(os.tmpdir(), 'neon-fonts-one-thumb.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-one-thumb');
    try {
      fs.mkdirSync(cache, { recursive: true });
      fs.writeFileSync(
        conf,
        `<?xml version="1.0"?>\n<!DOCTYPE fontconfig SYSTEM "fonts.dtd">\n<fontconfig><dir>${libRoot}/usr/share/fonts</dir><cachedir>${cache}</cachedir><include ignore_missing="yes">${libRoot}/etc/fonts/conf.d</include></fontconfig>\n`,
      );
      env.FONTCONFIG_FILE = conf;
    } catch {}
  }
  return env;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
  });
}

const PORT = await freePort();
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
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`vite dev server did not start:\n${serverLog}`);
}
await waitForServer();

const NOW = Date.UTC(2026, 11, 18, 10, 0, 0);
const SEED = {
  v: 3,
  best: 12345,
  sparks: 5000,
  sparksAt: NOW,
  owned: ['ship-starhopper'],
  skin: 'ship-starhopper',
  skinAt: NOW,
  theme: 'midnight',
  themeAt: NOW,
  daily: [],
  dailyHub: { claims: [], streak: 0, lastStreakDate: '', activity: { level: '', crate: '', quick: '' } },
  sound: false,
  soundAt: NOW,
  music: false,
  musicAt: NOW,
  volume: 70,
  volumeAt: NOW,
  volSfx: 70,
  volSfxAt: NOW,
  volMusic: 70,
  volMusicAt: NOW,
  muted: false,
  mutedAt: NOW,
  mute: false,
  muteAt: NOW,
  ballSpeed: 100,
  ballSpeedAt: NOW,
  controls: 'drag',
  controlsAt: NOW,
  leftHanded: false,
  leftHandedAt: NOW,
  shake: 'full',
  shakeAt: NOW,
  reduceMotion: false,
  reduceMotionAt: NOW,
  haptics: false,
  hapticsAt: NOW,
  premiumPity: 0,
  premiumPityAt: NOW,
  onboarded: true,
  onboardedAt: NOW,
  badges: [],
  stats: { runs: 12, streak: 3, bestStreak: 4, lastPlayDate: '2026-12-18', matches: 2, wins: 1, sparksEarned: 10220 },
  badgeMigration: 1,
  calmPlay: false,
  calmPlayAt: NOW,
  calmSofter: false,
  calmSofterAt: NOW,
  calmNoBg: false,
  calmNoBgAt: NOW,
  calmSteady: false,
  calmSteadyAt: NOW,
  updatedAt: NOW,
};

const TEXT = {
  en: {
    label: 'One-thumb layout',
    desc: 'Moves main buttons to the lower screen.',
    play: 'Play',
  },
  zh: {
    label: '单手布局',
    desc: '将主要按钮移到屏幕下方。',
    play: '开始',
  },
};

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let checks = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  checks++;
}
function eq(actual, expected, msg) {
  assert.equal(actual, expected, msg);
  checks++;
}

async function openApp(browser, { width, height, lang = 'en', overrides = {}, reducedMotion = 'no-preference' }) {
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile: width < 600,
    hasTouch: width < 600,
    deviceScaleFactor: 1,
    reducedMotion,
  });
  const save = { ...SEED, lang, ...overrides };
  await context.addInitScript(`(() => { try {
    localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
    if (sessionStorage.getItem('__otInit')) return;
    sessionStorage.setItem('__otInit', '1');
    localStorage.setItem('neonDodge.save', ${JSON.stringify(JSON.stringify(save))});
    localStorage.setItem('neonDodge.save.backup', ${JSON.stringify(JSON.stringify(save))});
    localStorage.setItem('nd.set.oneThumb', 'false');
    localStorage.setItem('nd.set.volSfx', '70');
    localStorage.setItem('nd.set.volMusic', '70');
    localStorage.setItem('nd.set.muted', 'false');
    localStorage.setItem('nd.set.textSize', 'm');
    localStorage.setItem('nd.set.contrast', 'true');
    localStorage.setItem('nd.newsSeen', 'passD-1');
    localStorage.setItem('nd.st.last', 'camp:1');
    localStorage.setItem('nd.installNoteSeen', '0');
    ${overrides.calmPlay ? "localStorage.setItem('nd.calmPlay', 'true');" : "localStorage.removeItem('nd.calmPlay');"}
  } catch (e) {} })();`);
  await context.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'offline' }) }));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', { timeout: 15000 });
  await page.waitForFunction(() => !document.getElementById('app')?.classList.contains('has-ach-toasts'), null, { timeout: 5000 }).catch(() => {});
  await wait(500);
  return { context, page, errors };
}

const RECT = `(sel) => {
  const el = typeof sel === 'string' ? document.querySelector(sel) : sel;
  if (!el) return null;
  const cs = getComputedStyle(el);
  const b = el.getBoundingClientRect();
  return { display: cs.display, vis: cs.visibility, hidden: el.hidden, x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), b: Math.round(b.bottom), r: Math.round(b.right) };
}`;
const measure = (page, selectors) => page.evaluate(`(() => { const R = ${RECT}; const sels = ${JSON.stringify(selectors)}; const out = {}; for (const k of Object.keys(sels)) out[k] = R(sels[k]); return out; })()`);
const visible = (r) => r && r.display !== 'none' && r.vis !== 'hidden' && !r.hidden && r.w > 0 && r.h > 0;

async function toggleSettings(page, on, text) {
  const current = await page.evaluate(() => document.getElementById('app')?.dataset.state);
  if (current !== 'settings') {
    await page.locator('#btn-settings').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'settings');
    await wait(200);
  }
  const info = await page.evaluate(`(() => { const R = ${RECT}; return { row: R('#set-one-thumb-row'), label: document.querySelector('label[for="set-one-thumb"]')?.textContent, desc: document.querySelector('#set-one-thumb-row .set-row__desc')?.textContent, checked: document.getElementById('set-one-thumb').checked }; })()`);
  eq(info.label, text.label, 'one-thumb label');
  eq(info.desc, text.desc, 'one-thumb helper');
  ok(info.row.h >= 48, 'one-thumb row min height 48');
  ok(info.checked === !on, 'toggle initial state');
  await page.locator('#set-one-thumb').click();
  const stored = await page.evaluate(() => ({
    app: document.getElementById('app').dataset.oneThumb,
    plain: localStorage.getItem('nd.set.oneThumb'),
    save: JSON.parse(localStorage.getItem('neonDodge.save') || '{}').oneThumb,
    textSize: localStorage.getItem('nd.set.textSize'),
    contrast: localStorage.getItem('nd.set.contrast'),
  }));
  eq(stored.app, String(on), 'app data-one-thumb');
  eq(stored.plain, String(on), 'nd.set.oneThumb plain key');
  eq(stored.save, on, 'save object oneThumb');
  eq(stored.textSize, 'm', 'textSize untouched');
  eq(stored.contrast, 'true', 'contrast untouched');
}

async function runLayout(browser, width, height, lang) {
  const scope = `${width}-${lang}`;
  const text = TEXT[lang];
  const { context, page, errors } = await openApp(browser, { width, height, lang });
  try {
    const baseline = await measure(page, { play: '#btn-home-play', menu: '.menu', control: '#home-control-line', bottom: '.menu-bottom' });
    ok(visible(baseline.play), `${scope} baseline Play visible`);
    eq(baseline.play.w, width < 600 ? width - 20 : 340, `${scope} baseline Play width`);

    // Settings row sits inside the Calm Play group after the existing rows.
    await page.locator('#btn-settings').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'settings');
    await wait(200);
    const layout = await page.evaluate(() => ({
      calm: ['set-calm-play', 'set-calm-softer', 'set-calm-nobg', 'set-calm-steady'].map((id) => document.getElementById(id)?.getBoundingClientRect().top),
      one: document.getElementById('set-one-thumb-row')?.getBoundingClientRect().top,
      groups: Array.from(document.querySelectorAll('#screen-settings .set-group')).map((g) => g.dataset.group),
      sfx: document.getElementById('set-vol-sfx')?.getBoundingClientRect().top,
      music: document.getElementById('set-vol-music')?.getBoundingClientRect().top,
    }));
    ok(layout.one > layout.calm[3], `${scope} one-thumb row below existing calm rows`);
    ok(layout.calm.every((v, i) => i === 0 || v > layout.calm[i - 1]), `${scope} calm rows order unchanged`);
    eq(layout.groups.length, 12, `${scope} settings groups stay (incl. controls, appearance and errorlog)`);
    eq(layout.groups[0], 'display', `${scope} display group order`);
    eq(layout.groups[5], 'calm', `${scope} calm group order`);
    ok(layout.sfx < layout.music && layout.sfx < layout.calm[0], `${scope} sound sliders stay above calm`);
    await page.locator('#btn-settings-close').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu');
    await wait(200);

    await toggleSettings(page, true, text);
    await page.locator('#btn-settings-close').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu');
    await wait(300);
    const on = await measure(page, { play: '#btn-home-play', actions: '#home-actions', menu: '.menu', control: '#home-control-line', bottom: '.menu-bottom' });
    ok(visible(on.play), `${scope} Play visible with one-thumb on`);
    ok(on.play.y >= height * 0.6 - 2, `${scope} Play sits in lower 40% (y=${on.play.y}, threshold=${Math.round(height * 0.6)})`);
    ok(on.play.b <= height, `${scope} Play above bottom edge`);
    ok(on.play.h >= 48 && on.play.w >= 48, `${scope} Play target >= 48`);
    eq(on.actions.display, 'flex', `${scope} action block is flex`);
    if (width >= 1024) {
      ok(on.menu.w <= 720, `${scope} Home menu capped at 720 (${on.menu.w})`);
      ok(Math.abs(on.menu.x + on.menu.w / 2 - width / 2) <= 1, `${scope} Home menu centered`);
      ok(on.actions.w <= 720 && Math.abs(on.actions.x + on.actions.w / 2 - width / 2) <= 1, `${scope} action block centered/capped`);
      ok(on.actions.w <= 720 && on.play.w <= 720, `${scope} no stretch`);
    }
    if (await page.locator('#btn-home-continue').count()) {
      const cont = (await measure(page, { c: '#btn-home-continue' })).c;
      if (visible(cont)) {
        ok(cont.y >= height * 0.6 - 2 && cont.b <= height && cont.h >= 48, `${scope} Continue reachable in lower screen`);
        ok(cont.b <= on.play.y + 1, `${scope} button order Continue then Play (PASS I)`);
      }
    }

    // Install note + save notice both shown, note above action block, never covered.
    const notes = await page.evaluate(`(async () => { const R = ${RECT}; const ui = window.__neonDodge.ui; ui.showInstallSaveNote(); ui.setSaveWarning('blocked'); await new Promise((r) => setTimeout(r, 250)); const m = document.querySelector('.menu'); m.scrollTop = 0; m.scrollLeft = 0; return { note: R('#install-save-note'), warn: R('#save-warning'), actions: R('#home-actions'), play: R('#btn-home-play'), sh: m.scrollHeight, ch: m.clientHeight }; })()`);
    ok(visible(notes.note), `${scope} install note shown`);
    ok(visible(notes.warn), `${scope} save notice shown`);
    ok(notes.note.y >= notes.warn.y, `${scope} install note after save notice`);
    ok(notes.note.b <= notes.actions.y + 1, `${scope} install note above action block (note ${notes.note.b}, actions ${notes.actions.y})`);
    ok(visible(notes.play) && notes.play.b <= height, `${scope} Play visible with notes shown`);
    ok(notes.note.b > 0 && notes.note.b <= height, `${scope} install note inside viewport`);
    await page.evaluate(() => { document.getElementById('install-save-note').hidden = true; document.getElementById('save-warning').hidden = true; });

    // Game over end card: action row above safe area, Share after Restart.
    await page.locator('#btn-start').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'playing');
    await wait(100);
    await page.evaluate(() => window.__neonDodge.debugKill(100));
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'gameover', null, { timeout: 8000 });
    await wait(300);
    const over = await measure(page, { card: '#over-card', runEnd: '#run-end-over', row: '#over-card .result-row', restart: '#btn-restart', share: '#btn-over-share' });
    ok(visible(over.restart) && visible(over.share), `${scope} over Restart and Share visible in one-thumb`);
    ok(over.restart.b <= height && over.share.b <= height, `${scope} over actions clear bottom`);
    ok(over.share.b <= height - 12, `${scope} over Share above safe-area inset`);
    ok(over.restart.y < over.share.y || (over.restart.y === over.share.y && over.restart.x < over.share.x), `${scope} over Share/Restart order unchanged`);
    ok(over.restart.h >= 48 && over.share.h >= 48, `${scope} over targets >= 48`);
    ok(over.runEnd.b <= over.row.y, `${scope} score breakdown stays above action row`);
    const domOrderOver = await page.evaluate(() => {
      const a = document.getElementById('btn-restart');
      const b = document.getElementById('btn-over-share');
      return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? 'restart-first' : 'share-first';
    });
    eq(domOrderOver, 'restart-first', `${scope} over DOM order unchanged`);

    // Campaign fail end card.
    await page.evaluate(() => window.__neonDodge.debugStartLevel(1));
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'playing');
    await wait(100);
    await page.evaluate(() => window.__neonDodge.debugKill(50));
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'fail', null, { timeout: 10000 });
    await wait(300);
    const fail = await measure(page, { card: '#screen-fail .card--fail', row: '#screen-fail .result-row', retry: '#btn-fail-retry', levels: '#btn-fail-levels', share: '#btn-fail-share' });
    ok(visible(fail.retry) && visible(fail.share), `${scope} fail action row and Share visible`);
    ok(fail.retry.b <= height && fail.share.b <= height - 12, `${scope} fail actions clear safe area`);
    ok(fail.row.b < fail.share.y, `${scope} fail action row stays above Share`);
    ok(fail.retry.h >= 48 && fail.share.h >= 48, `${scope} fail targets >= 48`);
    const domOrderFail = await page.evaluate(() => {
      const a = document.getElementById('btn-fail-retry');
      const b = document.getElementById('btn-fail-share');
      return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? 'retry-first' : 'share-first';
    });
    eq(domOrderFail, 'retry-first', `${scope} fail DOM order unchanged`);

    // Collection detail sheet with long text: body scrolls, action row stays visible.
    await page.locator('#btn-fail-levels').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'levels');
    await page.locator('#btn-levels-close').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu');
    await wait(250);
    await page.locator('#btn-collection').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'collection');
    await wait(250);
    await page.locator('.col-tile').first().click();
    await wait(300);
    const col = await page.evaluate(`(() => {
      const R = ${RECT};
      const sheet = document.getElementById('collection-detail-sheet');
      const status = document.getElementById('collection-detail-status');
      sheet.scrollTop = 0;
      const before = { sh: sheet.scrollHeight, ch: sheet.clientHeight, top: sheet.scrollTop, actions: R('.col-sheet__actions'), equip: R('#btn-collection-equip'), share: R('#btn-collection-share'), sheet: R('#collection-detail-sheet') };
      return before;
    })()`);
    // Long text makes the sheet body scroll.
    await page.evaluate(() => {
      const status = document.getElementById('collection-detail-status');
      const extra = document.createElement('p');
      extra.id = 'one-thumb-long-text';
      extra.textContent = Array.from({ length: 80 }, (_, i) => `Long detail line ${i}`).join(' ');
      status?.after(extra);
    });
    const colLong = await page.evaluate(`(() => {
      const R = ${RECT};
      const sheet = document.getElementById('collection-detail-sheet');
      const before = { sh: sheet.scrollHeight, ch: sheet.clientHeight, actions: R('.col-sheet__actions'), equip: R('#btn-collection-equip'), share: R('#btn-collection-share') };
      sheet.scrollTop = sheet.scrollHeight;
      const after = { top: sheet.scrollTop, actions: R('.col-sheet__actions'), equip: R('#btn-collection-equip'), share: R('#btn-collection-share') };
      return { before, after, sheet: R('#collection-detail-sheet') };
    })()`);
    ok(colLong.before.sh > colLong.before.ch, `${scope} collection sheet body scrolls with long text`);
    ok(colLong.after.top > 20, `${scope} collection body actually scrolls`);
    ok(visible(colLong.before.equip) && visible(colLong.before.share), `${scope} collection actions visible before scroll`);
    ok(visible(colLong.after.equip) && visible(colLong.after.share), `${scope} collection actions visible after scroll`);
    ok(Math.abs(colLong.after.equip.y - colLong.before.equip.y) <= 2 && Math.abs(colLong.after.share.y - colLong.before.share.y) <= 2, `${scope} collection action row pinned`);
    ok(colLong.after.share.b <= height && colLong.after.share.b <= height - 8, `${scope} collection actions clear bottom`);
    ok(colLong.after.equip.h >= 48 && colLong.after.share.h >= 48, `${scope} collection targets >= 48`);
    if (width >= 1024) {
      ok(colLong.sheet.w <= 720 && Math.abs(colLong.sheet.x + colLong.sheet.w / 2 - width / 2) <= 1, `${scope} collection sheet centered/capped 720`);
    }
    assertEqualsNoHorizontalOverflow(await page.evaluate(() => document.documentElement.scrollWidth), width, `${scope} collection no horizontal overflow`);
    await page.locator('#btn-collection-detail-close').click();
    await wait(200);
    await page.locator('#btn-collection-back').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu');
    await wait(200);

    // Help sheet long body scrolls, Close action stays visible.
    await page.locator('#btn-settings').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'settings');
    await wait(200);
    await page.locator('#btn-help').click();
    await wait(250);
    await page.evaluate(() => {
      const content = document.querySelector('#help-scroll .help-sheet__content');
      const extra = document.createElement('p');
      extra.id = 'one-thumb-help-long';
      extra.textContent = Array.from({ length: 60 }, (_, i) => `Long help line ${i}`).join(' ');
      content?.appendChild(extra);
    });
    const help = await page.evaluate(`(() => { const R = ${RECT}; const scroll = document.getElementById('help-scroll'); const before = { sh: scroll.scrollHeight, ch: scroll.clientHeight, close: R('#btn-help-close'), footer: R('.help-footer'), content: R('.help-sheet__content') }; scroll.scrollTop = scroll.scrollHeight; const after = { top: scroll.scrollTop, close: R('#btn-help-close') }; return { before, after }; })()`);
    ok(help.before.sh > help.before.ch, `${scope} help body scrolls`);
    ok(help.after.top > 20, `${scope} help body actually scrolls`);
    ok(visible(help.before.close) && visible(help.after.close), `${scope} help Close visible before and after scroll`);
    ok(Math.abs(help.after.close.y - help.before.close.y) <= 2, `${scope} help action row pinned`);
    ok(help.after.close.b <= height - 8 && help.after.close.h >= 48, `${scope} help Close clears safe area`);
    if (width >= 1024) {
      ok(help.before.content.w <= 720 && Math.abs(help.before.content.x + help.before.content.w / 2 - width / 2) <= 1, `${scope} help content centered/capped 720`);
    }
    await page.locator('#btn-help-close').click();
    await wait(150);

    // Toggle off restores the old layout exactly and keys are false.
    await wait(150);
    await page.locator('#set-one-thumb').click();
    const offStored = await page.evaluate(() => ({
      app: document.getElementById('app').dataset.oneThumb,
      plain: localStorage.getItem('nd.set.oneThumb'),
      save: JSON.parse(localStorage.getItem('neonDodge.save') || '{}').oneThumb,
      textSize: localStorage.getItem('nd.set.textSize'),
      contrast: localStorage.getItem('nd.set.contrast'),
    }));
    eq(offStored.app, 'false', `${scope} toggle off app flag`);
    eq(offStored.plain, 'false', `${scope} toggle off plain key`);
    eq(offStored.save, false, `${scope} toggle off save value`);
    eq(offStored.textSize, 'm', `${scope} textSize still untouched`);
    eq(offStored.contrast, 'true', `${scope} contrast still untouched`);
    await page.locator('#btn-settings-close').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu');
    await wait(300);
    await page.evaluate(() => { const m = document.querySelector('.menu'); if (m) { m.scrollTop = 0; m.scrollLeft = 0; } });
    await wait(80);
    const off = await measure(page, { play: '#btn-home-play', actions: '#home-actions', menu: '.menu', control: '#home-control-line', bottom: '.menu-bottom' });
    eq(off.actions.display, 'contents', `${scope} wrapper restores display contents`);
    eq(off.play.x, baseline.play.x, `${scope} Play x restored`);
    eq(off.play.y, baseline.play.y, `${scope} Play y restored`);
    eq(off.play.w, baseline.play.w, `${scope} Play width restored`);
    eq(off.play.h, baseline.play.h, `${scope} Play height restored`);
    eq(off.menu.w, baseline.menu.w, `${scope} menu width restored`);
    eq(off.menu.h, baseline.menu.h, `${scope} menu height restored`);
    eq(off.control.y, baseline.control.y, `${scope} control line restored`);
    eq(off.bottom.y, baseline.bottom.y, `${scope} bottom entries restored`);
    eq(errors.length, 0, `${scope} no page errors: ${errors.join('; ')}`);
  } finally {
    await context.close();
  }
}

function assertEqualsNoHorizontalOverflow(actual, expected, msg) {
  ok(actual <= expected, `${msg} (scrollWidth=${actual})`);
}

async function runCalmReduceMotion(browser) {
  const scope = '343-calm-rm';
  const { context, page, errors } = await openApp(browser, {
    width: 343,
    height: 720,
    lang: 'en',
    overrides: { calmPlay: true, reduceMotion: true },
    reducedMotion: 'reduce',
  });
  try {
    const before = await page.evaluate(() => ({
      calm: document.getElementById('app').dataset.calm,
      reduce: document.getElementById('app').dataset.reduceMotion,
      state: window.__neonDodge.debugState().screen,
    }));
    eq(before.calm, 'true', 'Calm Play stays on');
    eq(before.reduce, 'true', 'Reduce Motion stays on');
    await toggleSettings(page, true, TEXT.en);
    await page.locator('#btn-settings-close').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu');
    await wait(300);
    const motion = await page.evaluate(() => {
      const home = document.getElementById('home-actions');
      const play = document.getElementById('btn-home-play');
      const sheet = document.getElementById('collection-detail-sheet');
      const help = document.getElementById('help-sheet');
      const pick = (el) => {
        const cs = getComputedStyle(el);
        return { animation: cs.animationName, duration: cs.transitionDuration, delay: cs.transitionDelay };
      };
      return {
        calm: document.getElementById('app').dataset.calm,
        reduce: document.getElementById('app').dataset.reduceMotion,
        home: pick(home),
        play: pick(play),
        sheet: pick(sheet),
        help: pick(help),
        playRect: play.getBoundingClientRect().toJSON(),
      };
    });
    eq(motion.calm, 'true', 'Calm Play still on after layout switch');
    eq(motion.reduce, 'true', 'Reduce Motion still on after layout switch');
    for (const key of ['home', 'sheet', 'help']) {
      ok(motion.home && motion[key].duration === '0s', `Reduce Motion: ${key} layout has no transition (${motion[key].duration})`);
    }
    ok(motion.home.animation === 'none' && motion.play.animation === 'none', 'Reduce Motion: Home action block has no animation');
    ok(motion.playRect.y >= 720 * 0.6 - 2 && motion.playRect.bottom <= 720, 'Reduce Motion: Play still in lower screen');
    // No auto-start and no timer in the layout toggle.
    const stateBefore = await page.evaluate(() => ({ state: window.__neonDodge.debugState().screen, time: window.__neonDodge.debugState().timeMs ?? 0 }));
    await wait(900);
    const stateAfter = await page.evaluate(() => ({ state: window.__neonDodge.debugState().screen, time: window.__neonDodge.debugState().timeMs ?? 0 }));
    eq(stateBefore.state, 'menu', 'no auto-start after toggle');
    eq(stateAfter.state, 'menu', 'still on menu after wait');
    eq(stateAfter.time, stateBefore.time, 'no timer while on menu');
    eq(errors.length, 0, `calm-rm no page errors: ${errors.join('; ')}`);
  } finally {
    await context.close();
  }
}

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });
try {
  await runLayout(browser, 343, 720, 'en');
  await runLayout(browser, 343, 720, 'zh');
  await runLayout(browser, 1024, 768, 'en');
  await runCalmReduceMotion(browser);
  console.log(`\nPASS H item 4 one-thumb layout: ${checks} checks passed (343 + 1024, EN + zh, Calm/Reduce Motion)`);
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
