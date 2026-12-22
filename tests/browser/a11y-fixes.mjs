#!/usr/bin/env node
/**
 * PASS H item 1 ACCESSIBILITY FIXES browser check.
 * 343 px + 1024 px, EN + zh-Hans, Large text, Calm Play, Reduce Motion.
 * Run after `npm run build`: node tests/browser/a11y-fixes.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIST = path.join(ROOT, 'dist');
if (!fs.existsSync(path.join(DIST, 'index.html'))) {
  console.error('dist/index.html is missing. Run `npm run build` first.');
  process.exit(1);
}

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
    const conf = path.join(os.tmpdir(), 'neon-fonts-a11y-fixes.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-a11y-fixes');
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
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitForServer() {
  for (let i = 0; i < 120; i++) {
    if (server.exitCode !== null) throw new Error(`vite dev server exited early:\n${serverLog}`);
    try {
      const res = await fetch(base + '/', { cache: 'no-store' });
      if (res.ok) return;
    } catch {}
    await wait(250);
  }
  throw new Error(`vite dev server did not start:\n${serverLog}`);
}

const DAY = '2026-12-17';
const NOW = Date.UTC(2026, 11, 17, 10, 0, 0);
const STARTER = 'ship-starhopper';
const OWNED_A = 'ship-red-comet';
const LOCKED = 'ship-astro-blaze';

function seed(lang, { reduceMotion = false, calmPlay = false, sound = false } = {}) {
  return {
    v: 2,
    best: 12345,
    sparks: 5000,
    sparksAt: NOW,
    owned: [STARTER, OWNED_A],
    skin: STARTER,
    skinAt: NOW,
    theme: 'midnight',
    themeAt: NOW,
    daily: [],
    dailyHub: { claims: [], streak: 0, lastStreakDate: '', activity: { level: '', crate: '', quick: '' } },
    sound,
    soundAt: NOW,
    music: false,
    musicAt: NOW,
    volume: 70,
    volumeAt: NOW,
    ballSpeed: 100,
    ballSpeedAt: NOW,
    controls: 'drag',
    controlsAt: NOW,
    leftHanded: false,
    leftHandedAt: NOW,
    shake: 'full',
    shakeAt: NOW,
    reduceMotion,
    reduceMotionAt: NOW,
    haptics: false,
    hapticsAt: NOW,
    lang,
    langAt: NOW,
    calmPlay,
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

const initScript = (lang, overrides = {}, blockSave = false) => `(() => { try {
  localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
  localStorage.setItem('neonDodge.username', 'A11yQA');
  const s = ${JSON.stringify(seed(lang))};
  Object.assign(s, ${JSON.stringify(overrides)});
  localStorage.setItem('neonDodge.save', JSON.stringify(s));
  localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
  localStorage.removeItem('neonDodge.leaderboard');
  localStorage.removeItem('neonDodge.blockedNames');
  localStorage.setItem('nd.newsSeen', 'passD-1');
  localStorage.setItem('nd.passDSeen', '1');
  if (s.calmPlay) localStorage.setItem('nd.calmPlay', 'true');
  else localStorage.removeItem('nd.calmPlay');
  ${blockSave ? `const origSet = Storage.prototype.setItem;
  Storage.prototype.setItem = function (key, value) {
    if (String(key).startsWith('neonDodge.save')) throw new Error('blocked');
    return origSet.call(this, key, value);
  };` : ''}
} catch (e) {} })();`;

const TEXT = {
  en: {
    canvas: 'Play area. Use arrow keys or drag to move.',
    pause: 'Pause',
    sound: 'Sound',
    share: 'Share',
    locked: 'Locked',
    owned: 'Owned',
    selected: 'Selected',
    paused: 'Paused',
    closed: 'Sheet closed',
    crate: 'Crate opened',
  },
  zh: {
    canvas: '游戏区域。用方向键或拖动来移动。',
    pause: '暂停',
    sound: '声音',
    share: '分享',
    locked: '未解锁',
    owned: '已拥有',
    selected: '已选中',
    paused: '已暂停',
    closed: '面板已关闭',
    crate: '宝箱已开启',
  },
};

let checks = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  checks++;
}
function eq(actual, expected, msg) {
  assert.equal(actual, expected, msg);
  checks++;
}

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });

async function openApp({ width, height, lang, overrides = {}, reducedMotion = null, apiFail = true, blockSave = false }) {
  const isMobile = width < 600;
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile,
    hasTouch: isMobile,
    deviceScaleFactor: 1,
  });
  await context.addInitScript(initScript(lang, overrides, blockSave));
  await context.route('**/api/**', (route) => {
    if (!apiFail) {
      if (route.request().method() === 'GET') {
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, rows: [], total: 0, rank: 0, best: 0 }) });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    }
    return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'not_found', serverTime: Date.now() }) });
  });
  const page = await context.newPage();
  if (reducedMotion) await page.emulateMedia({ reducedMotion });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource|404/i.test(m.text())) errors.push(m.text());
  });
  page.setDefaultTimeout(15_000);
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', { timeout: 15_000 });
  return { context, page, errors };
}

async function waitState(page, screen) {
  await page.waitForFunction((s) => window.__neonDodge.debugState().screen === s, screen, { timeout: 15_000 });
}

async function dismissAlert(page) {
  const visible = await page.evaluate(() => {
    const el = document.getElementById('a11y-error-alert');
    return !!el && !el.hidden;
  });
  if (visible) await page.keyboard.press('Escape');
  await wait(40);
}

async function activeInfo(page) {
  return page.evaluate(() => {
    const el = document.activeElement;
    const dlg = el?.closest?.('[role="dialog"], [role="alertdialog"]');
    return { id: el?.id || '', tag: el?.tagName || '', inside: !!dlg, dlgId: dlg?.id || '' };
  });
}

try {
  await waitForServer();

  for (const vp of [
    { name: '343', width: 343, height: 740 },
    { name: '1024', width: 1024, height: 768 },
  ]) {
    for (const lang of ['en', 'zh']) {
      const scope = `${vp.name}-${lang}`;
      const t = TEXT[lang];
      const { context, page, errors } = await openApp({ width: vp.width, height: vp.height, lang, apiFail: true });
      try {
        // ---- 1. Labels, hidden help, live region ----
        const labels = await page.evaluate(() => {
          const help = document.getElementById('game-help');
          const cs = help ? getComputedStyle(help) : null;
          const shareBtns = [...document.querySelectorAll('button[id*="share"]')].filter((b) => b.getAttribute('aria-label'));
          return {
            role: document.getElementById('game')?.getAttribute('role'),
            hidden: document.getElementById('game')?.getAttribute('aria-hidden'),
            label: document.getElementById('game')?.getAttribute('aria-label'),
            describedBy: document.getElementById('game')?.getAttribute('aria-describedby'),
            tabIndex: document.getElementById('game')?.getAttribute('tabindex'),
            helpText: help?.textContent?.replace(/\s+/g, ' ').trim() || '',
            helpClass: help?.className || '',
            helpW: help ? help.getBoundingClientRect().width : 99,
            helpH: help ? help.getBoundingClientRect().height : 99,
            pause: document.getElementById('btn-pause')?.getAttribute('aria-label'),
            sound: document.getElementById('btn-sound')?.getAttribute('aria-label'),
            soundPressed: document.getElementById('btn-sound')?.getAttribute('aria-pressed'),
            soundHudPressed: document.getElementById('btn-sound-hud')?.getAttribute('aria-pressed'),
            shares: shareBtns.map((b) => b.getAttribute('aria-label')),
            statusCount: document.querySelectorAll('#sr-live[role="status"][aria-live="polite"]').length,
            hudInLive: !!document.getElementById('hud-score')?.closest('[aria-live="polite"], [aria-live="assertive"]'),
            statusText: document.getElementById('sr-live')?.textContent || '',
          };
        });
        eq(labels.hidden, 'true', `${scope}: canvas hidden from screen readers`);
        eq(labels.role, 'presentation', `${scope}: canvas role presentation`);
        eq(labels.label, null, `${scope}: canvas has no aria-label`);
        eq(labels.describedBy, null, `${scope}: canvas has no describedby`);
        eq(labels.tabIndex, null, `${scope}: canvas not focusable`);
        ok(labels.helpText.includes(lang === 'en' ? 'arrow keys' : '方向键'), `${scope}: hidden help text`);
        eq(labels.helpClass, 'sr-only', `${scope}: help is visually hidden`);
        ok(labels.helpW <= 2 && labels.helpH <= 2, `${scope}: help is 1px hidden (${labels.helpW}x${labels.helpH})`);
        eq(labels.pause, t.pause, `${scope}: Pause label`);
        eq(labels.sound, t.sound, `${scope}: Sound label`);
        eq(labels.soundPressed, 'false', `${scope}: Sound aria-pressed false`);
        eq(labels.soundHudPressed, 'false', `${scope}: HUD Sound aria-pressed false`);
        ok(labels.shares.length > 0 && labels.shares.every((x) => x === t.share), `${scope}: Share labels (${labels.shares.join(',')})`);
        ok(labels.statusCount === 1, `${scope}: one polite status node (${labels.statusCount})`);
        ok(!labels.hudInLive, `${scope}: live score not in aria-live`);
        ok(!/\d/.test(labels.statusText), `${scope}: status node has no score`);

        // ---- 2. Sheet dialog semantics, focus, trap, Escape restore ----
        await page.locator('#btn-settings').focus();
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => document.getElementById('screen-settings')?.classList.contains('show'));
        await wait(80);
        const dlg = await page.evaluate(() => {
          const el = document.getElementById('screen-settings');
          const lb = el.getAttribute('aria-labelledby');
          return {
            role: el.getAttribute('role'),
            modal: el.getAttribute('aria-modal'),
            labelledby: lb,
            title: lb ? document.getElementById(lb)?.textContent?.trim() || '' : '',
            active: document.activeElement?.id || '',
          };
        });
        eq(dlg.role, 'dialog', `${scope}: settings role dialog`);
        eq(dlg.modal, 'true', `${scope}: settings aria-modal`);
        ok(dlg.labelledby && dlg.title.length > 0, `${scope}: settings labelledby title`);
        ok(dlg.active === 'btn-settings-close' || dlg.active === dlg.labelledby || dlg.active === 'set-title', `${scope}: focus to close/title (${dlg.active})`);
        for (let i = 0; i < 18; i++) {
          await page.keyboard.press('Tab');
          const a = await activeInfo(page);
          ok(a.inside && a.dlgId === 'screen-settings', `${scope}: Tab ${i} stays in settings (${a.id}/${a.dlgId})`);
        }
        for (let i = 0; i < 6; i++) {
          await page.keyboard.press('Shift+Tab');
          const a = await activeInfo(page);
          ok(a.inside && a.dlgId === 'screen-settings', `${scope}: Shift+Tab ${i} stays in settings (${a.id})`);
        }
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => !document.getElementById('screen-settings')?.classList.contains('show'));
        await wait(100);
        const afterClose = await page.evaluate(() => ({
          active: document.activeElement?.id || '',
          status: document.getElementById('sr-live')?.textContent || '',
        }));
        eq(afterClose.active, 'btn-settings', `${scope}: focus restored to settings opener`);
        eq(afterClose.status, '', `${scope}: closing sheet clears the live region`);
        ok(errors.length === 0, `${scope}: no console errors (${errors.join(' | ')})`);

        // ---- 3. Collection state icons, text, aria-pressed, grayscale ----
        await page.locator('#btn-collection').focus();
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => document.getElementById('screen-collection')?.classList.contains('show'));
        await page.waitForFunction(() => document.querySelectorAll('#collection-grid .col-tile').length === 410);
        await wait(120);
        const colDlg = await page.evaluate(() => {
          const el = document.getElementById('screen-collection');
          const lb = el.getAttribute('aria-labelledby');
          return {
            role: el.getAttribute('role'),
            modal: el.getAttribute('aria-modal'),
            title: lb ? document.getElementById(lb)?.textContent?.trim() || '' : '',
            active: document.activeElement?.id || '',
            activeInside: !!document.activeElement?.closest?.('#screen-collection'),
          };
        });
        eq(colDlg.role, 'dialog', `${scope}: collection role dialog`);
        eq(colDlg.modal, 'true', `${scope}: collection aria-modal`);
        ok(colDlg.title.length > 0, `${scope}: collection labelledby title`);
        ok(colDlg.activeInside && (colDlg.active === 'collection-title' || colDlg.active === 'btn-collection-back'), `${scope}: collection focus title/close (${colDlg.active})`);
        const colStates = await page.evaluate(({ STARTER, OWNED_A, LOCKED }) => {
          const read = (skin) => {
            const tile = document.querySelector(`.col-tile[data-skin="${skin}"]`);
            const badge = tile?.querySelector('.col-tile__state');
            const open = tile?.querySelector('.col-tile__open');
            return {
              state: tile?.dataset.state || '',
              text: badge?.querySelector('.col-tile__state-text')?.textContent?.trim() || '',
              svg: !!badge?.querySelector('svg'),
              pressed: open?.getAttribute('aria-pressed'),
              tileLabel: tile?.getAttribute('aria-label') || '',
            };
          };
          // Grayscale check: state text and icons stay in DOM and readable under a grayscale filter.
          const app = document.getElementById('app');
          app.style.filter = 'grayscale(1)';
          const grayBadge = document.querySelector(`.col-tile[data-skin="${STARTER}"] .col-tile__state`);
          const grayCs = grayBadge ? getComputedStyle(grayBadge) : null;
          const grayVisible = !!grayBadge && grayBadge.getClientRects().length > 0 && grayCs.display !== 'none';
          const grayText = grayBadge?.textContent?.trim() || '';
          app.style.filter = '';
          return {
            selected: read(STARTER),
            owned: read(OWNED_A),
            locked: read(LOCKED),
            grayVisible,
            grayText,
          };
        }, { STARTER, OWNED_A, LOCKED });
        eq(colStates.selected.state, 'selected', `${scope}: selected state kind`);
        eq(colStates.selected.text, t.selected, `${scope}: Selected text`);
        ok(colStates.selected.svg, `${scope}: Selected ring icon`);
        eq(colStates.selected.pressed, 'true', `${scope}: selected card aria-pressed true`);
        eq(colStates.owned.state, 'owned', `${scope}: owned state kind`);
        eq(colStates.owned.text, t.owned, `${scope}: Owned text`);
        ok(colStates.owned.svg, `${scope}: Owned check icon`);
        eq(colStates.owned.pressed, 'false', `${scope}: owned card aria-pressed false`);
        eq(colStates.locked.state, 'locked', `${scope}: locked state kind`);
        eq(colStates.locked.text, t.locked, `${scope}: Locked text`);
        ok(colStates.locked.svg, `${scope}: Locked lock icon`);
        eq(colStates.locked.pressed, 'false', `${scope}: locked card aria-pressed false`);
        ok(colStates.grayVisible && colStates.grayText === t.selected, `${scope}: grayscale keeps state cue`);
        ok(colStates.selected.tileLabel.includes(lang === 'zh' ? '已拥有' : 'owned') && colStates.selected.tileLabel.includes(lang === 'zh' ? '已装备' : 'equipped'), `${scope}: tile label includes owned and equipped state`);
        // Skin detail sheet: focus, focus trap, Escape closes only the top sheet, focus returns to the tile.
        await page.locator(`.col-tile[data-skin="${OWNED_A}"] .col-tile__open`).click();
        await page.waitForFunction(() => document.getElementById('collection-detail')?.classList.contains('is-open'));
        await wait(80);
        const detailDlg = await page.evaluate(() => {
          const el = document.getElementById('collection-detail-sheet');
          const lb = el.getAttribute('aria-labelledby');
          return {
            role: el.getAttribute('role'),
            modal: el.getAttribute('aria-modal'),
            title: lb ? document.getElementById(lb)?.textContent?.trim() || '' : '',
            active: document.activeElement?.id || '',
            inside: !!document.activeElement?.closest?.('#collection-detail-sheet'),
          };
        });
        eq(detailDlg.role, 'dialog', `${scope}: detail role dialog`);
        eq(detailDlg.modal, 'true', `${scope}: detail aria-modal`);
        ok(detailDlg.title.length > 0, `${scope}: detail labelledby title`);
        ok(detailDlg.inside && (detailDlg.active === 'btn-collection-detail-close' || detailDlg.active === 'collection-detail-name'), `${scope}: detail focus close/title (${detailDlg.active})`);
        for (let i = 0; i < 5; i++) {
          await page.keyboard.press('Tab');
          const a = await activeInfo(page);
          ok(a.inside && a.dlgId === 'collection-detail-sheet', `${scope}: detail Tab ${i} stays inside (${a.id})`);
        }
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => !document.getElementById('collection-detail')?.classList.contains('is-open'));
        await wait(100);
        const detailAfter = await page.evaluate(() => ({
          collectionStillOpen: document.getElementById('screen-collection')?.classList.contains('show'),
          active: document.activeElement?.className || '',
          activeSkin: document.activeElement?.closest?.('.col-tile')?.dataset.skin || '',
        }));
        ok(detailAfter.collectionStillOpen, `${scope}: Escape closes only the top detail sheet`);
        ok(detailAfter.active.includes('col-tile__open') && detailAfter.activeSkin === OWNED_A, `${scope}: detail focus restored to tile (${detailAfter.activeSkin})`);
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => !document.getElementById('screen-collection')?.classList.contains('show'));
        await wait(100);
        eq(await page.evaluate(() => document.activeElement?.id || ''), 'btn-collection', `${scope}: collection focus restored`);

        // ---- 4. Keyboard-only start, move, pause; Space never starts ----
        await page.locator('#btn-start').focus();
        await page.keyboard.press('Space');
        await wait(120);
        eq(await page.evaluate(() => window.__neonDodge.debugState().screen), 'menu', `${scope}: Space never starts a run`);
        await page.keyboard.press('Enter');
        await waitState(page, 'playing');
        ok(true, `${scope}: Enter starts a run`);
        await wait(120);
        const beforeX = await page.evaluate(() => window.__neonDodge.debugState().playerX);
        await page.keyboard.down('ArrowRight');
        await wait(180);
        await page.keyboard.up('ArrowRight');
        const afterX = await page.evaluate(() => window.__neonDodge.debugState().playerX);
        ok(afterX > beforeX + 1, `${scope}: arrows move player (${beforeX.toFixed(1)} -> ${afterX.toFixed(1)})`);
        await page.keyboard.press('Space');
        await waitState(page, 'paused');
        let st = await page.evaluate(() => ({
          status: document.getElementById('sr-live')?.textContent || '',
          paused: window.__neonDodge.debugA11y().pausedScreen,
        }));
        ok(st.paused && (lang === 'zh' ? /^分数 [\d,]+$/ : /^Score [\d,]+$/).test(st.status), `${scope}: Space pauses and announces score (${st.status})`);
        // Esc closes pause same as Resume button.
        await page.keyboard.press('Escape');
        await waitState(page, 'playing');

        // ---- 5. Focus loss pauses the run; it resumes only when the player returns; a hidden page never runs ----
        const setHidden = (hidden) =>
          page.evaluate((h) => {
            Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
            Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
            document.dispatchEvent(new Event('visibilitychange'));
          }, hidden);
        await page.evaluate(() => window.dispatchEvent(new Event('blur')));
        await waitState(page, 'paused');
        st = await page.evaluate(() => ({ status: document.getElementById('sr-live')?.textContent || '', paused: window.__neonDodge.debugA11y().pausedScreen }));
        ok(st.paused && (lang === 'zh' ? /^分数 [\d,]+$/ : /^Score [\d,]+$/).test(st.status), `${scope}: blur pauses with score status (${st.status})`);
        const unfocusedTime = await page.evaluate(() => window.__neonDodge.debugState().time);
        await wait(400);
        eq(await page.evaluate(() => window.__neonDodge.debugState().screen), 'paused', `${scope}: stays paused while unfocused`);
        eq(await page.evaluate(() => window.__neonDodge.debugState().time), unfocusedTime, `${scope}: run timer stops while unfocused`);
        await page.evaluate(() => window.dispatchEvent(new Event('focus')));
        await waitState(page, 'playing');
        ok(true, `${scope}: resumes after focus returns`);
        await wait(150);
        ok(
          (await page.evaluate(() => window.__neonDodge.debugState().time)) > unfocusedTime,
          `${scope}: run timer moves again after focus returns`,
        );
        await setHidden(true);
        await waitState(page, 'paused');
        eq(await page.evaluate(() => window.__neonDodge.debugState().screen), 'paused', `${scope}: hidden page pauses the run`);
        const hiddenTime = await page.evaluate(() => window.__neonDodge.debugState().time);
        await page.evaluate(() => window.dispatchEvent(new Event('focus')));
        await wait(400);
        eq(await page.evaluate(() => window.__neonDodge.debugState().screen), 'paused', `${scope}: stays paused while page is hidden`);
        eq(await page.evaluate(() => window.__neonDodge.debugState().time), hiddenTime, `${scope}: run timer stops while page is hidden`);
        await setHidden(false);
        await waitState(page, 'playing');
        ok(true, `${scope}: resumes after the page is visible again`);
        await page.keyboard.press('Space');
        await waitState(page, 'paused');

        // ---- 6. Flash limit and failed post alert persistence ----
        await page.evaluate(() => {
          const g = window.__neonDodge;
          for (let i = 0; i < 6; i++) g.engine.flashEdge();
        });
        const flashes = await page.evaluate(() => window.__neonDodge.debugA11y().flashes);
        ok(flashes.edgeLastSecond <= 3, `${scope}: edge flashes capped at 3/s (${flashes.edgeLastSecond})`);
        await page.locator('#btn-resume').click();
        await waitState(page, 'playing');
        await page.evaluate(() => window.__neonDodge.debugStartLevel(1));
        await waitState(page, 'playing');
        await wait(80);
        await page.evaluate(() => window.__neonDodge.debugWin(1200, 5000));
        await waitState(page, 'clear');
        await wait(150);
        const clearInfo = await page.evaluate(() => {
          const el = document.getElementById('screen-clear');
          const lb = el.getAttribute('aria-labelledby');
          return {
            role: el.getAttribute('role'),
            modal: el.getAttribute('aria-modal'),
            title: lb ? document.getElementById(lb)?.textContent?.trim() || '' : '',
            activeInside: !!document.activeElement?.closest?.('#screen-clear'),
            active: document.activeElement?.id || document.activeElement?.tagName || '',
          };
        });
        eq(clearInfo.role, 'dialog', `${scope}: clear screen role dialog`);
        eq(clearInfo.modal, 'true', `${scope}: clear screen aria-modal`);
        ok(clearInfo.title.length > 0, `${scope}: clear screen labelledby title`);
        ok(clearInfo.activeInside, `${scope}: clear screen focus inside (${clearInfo.active})`);
        ok(errors.length === 0, `${scope}: no console errors after run (${errors.join(' | ')})`);
      } finally {
        await context.close();
      }
    }
  }

  // ---- Failed score post alert: persistent, role=alert, follows text size, tap closes ----
  for (const lang of ['en', 'zh']) {
    const scope = `post-alert-${lang}`;
    const { context, page, errors } = await openApp({ width: 343, height: 740, lang, apiFail: true });
    try {
      await page.locator('#btn-start').click();
      await waitState(page, 'playing');
      await wait(100);
      await page.evaluate(() => window.__neonDodge.debugKill(1500));
      await waitState(page, 'gameover');
      await page.waitForFunction(() => {
        const el = document.getElementById('a11y-error-alert');
        return !!el && !el.hidden;
      }, { timeout: 8000 });
      const alertInfo = await page.evaluate(() => {
        const el = document.getElementById('a11y-error-alert');
        const cs = getComputedStyle(el);
        return {
          role: el.getAttribute('role'),
          text: el.textContent || '',
          color: cs.color,
          bg: cs.backgroundColor,
          fontSize: parseFloat(cs.fontSize),
        };
      });
      eq(alertInfo.role, 'group', `${scope}: post alert visual role (single #sr-live)`);
      ok(alertInfo.text.length > 0, `${scope}: post alert text`);
      ok(alertInfo.color === 'rgb(244, 241, 255)', `${scope}: post alert text #F4F1FF (${alertInfo.color})`);
      ok(alertInfo.bg === 'rgb(11, 8, 32)' || alertInfo.bg === 'rgb(20, 16, 46)', `${scope}: post alert bg dark (${alertInfo.bg})`);
      await wait(1400);
      ok(await page.evaluate(() => !document.getElementById('a11y-error-alert').hidden), `${scope}: post alert never auto-closes`);
      const largeSize = await page.evaluate(() => {
        document.documentElement.style.fontSize = '72px';
        const size = parseFloat(getComputedStyle(document.getElementById('a11y-error-alert')).fontSize);
        document.documentElement.style.fontSize = '';
        return size;
      });
      ok(largeSize > alertInfo.fontSize + 8, `${scope}: post alert follows Large text (${alertInfo.fontSize} -> ${largeSize})`);
      await page.locator('#btn-a11y-error-close').click();
      await wait(60);
      ok(await page.evaluate(() => document.getElementById('a11y-error-alert').hidden), `${scope}: tap closes post alert`);
      ok(errors.length === 0, `${scope}: no console errors (${errors.join(' | ')})`);
    } finally {
      await context.close();
    }
  }

  // ---- Failed save warning: persistent, role=alert, dark / white, tap closes ----
  for (const lang of ['en', 'zh']) {
    const scope = `save-alert-${lang}`;
    const { context, page, errors } = await openApp({ width: 343, height: 740, lang, apiFail: false, blockSave: true });
    try {
      // Force a save write so the blocked-storage warning appears on Home.
      await page.locator('#btn-sound').click();
      await wait(120);
      const warn = await page.evaluate(() => {
        const el = document.getElementById('save-warning');
        const cs = getComputedStyle(el);
        return {
          hidden: el.hidden,
          role: el.getAttribute('role'),
          text: el.textContent || '',
          color: cs.color,
          bg: cs.backgroundColor,
          fontSize: parseFloat(cs.fontSize),
        };
      });
      eq(warn.hidden, false, `${scope}: save warning visible`);
      eq(warn.role, 'group', `${scope}: save warning visual role (single #sr-live)`);
      ok(warn.text.trim().length > 0, `${scope}: save warning text`);
      ok(warn.color === 'rgb(244, 241, 255)', `${scope}: save warning text #F4F1FF (${warn.color})`);
      ok(warn.bg === 'rgb(11, 8, 32)' || warn.bg === 'rgb(20, 16, 46)', `${scope}: save warning bg dark (${warn.bg})`);
      await wait(1200);
      ok(await page.evaluate(() => !document.getElementById('save-warning').hidden), `${scope}: save warning never auto-closes`);
      const largeSize = await page.evaluate(() => {
        document.documentElement.style.fontSize = '72px';
        const size = parseFloat(getComputedStyle(document.getElementById('save-warning')).fontSize);
        document.documentElement.style.fontSize = '';
        return size;
      });
      ok(largeSize > warn.fontSize + 8, `${scope}: save warning follows Large text (${warn.fontSize} -> ${largeSize})`);
      await page.locator('#btn-save-warning-close').click();
      await wait(60);
      ok(await page.evaluate(() => document.getElementById('save-warning').hidden), `${scope}: tap closes save warning`);
      ok(errors.length === 0, `${scope}: no console errors (${errors.join(' | ')})`);
    } finally {
      await context.close();
    }
  }

  // ---- Reduce Motion / Calm Play static cues and mute crate reveal ----
  for (const lang of ['en', 'zh']) {
    const t = TEXT[lang];
    const scope = `reduced-${lang}`;
    const { context, page, errors } = await openApp({
      width: 343,
      height: 740,
      lang,
      overrides: { reduceMotion: true, calmPlay: true, sound: false },
      reducedMotion: 'reduce',
      apiFail: false,
    });
    try {
      await page.evaluate(() => window.__neonDodge.debugStartLevel(1));
      await waitState(page, 'playing');
      await wait(120);
      const rm = await page.evaluate(() => {
        const g = window.__neonDodge;
        for (let i = 0; i < 5; i++) g.engine.flashEdge();
        const snap = g.debugA11y().flashes;
        g.engine.hitTint = 0.12;
        return { snap, flash: g.debugState().flash };
      });
      eq(rm.flash, 0, `${scope}: no flash under Reduce Motion`);
      ok(rm.snap.stillFlash > 0, `${scope}: still edge cue under Reduce Motion (${rm.snap.stillFlash})`);
      ok(rm.snap.edgeLastSecond <= 3, `${scope}: still capped at 3/s (${rm.snap.edgeLastSecond})`);

      // Muted crate open shows visible twin and readable reveal.
      await page.evaluate(() => window.__neonDodge.goToMenu());
      await waitState(page, 'menu');
      await page.locator('#btn-shop').click();
      await page.waitForFunction(() => document.getElementById('screen-loot')?.classList.contains('show'));
      await page.locator('#shop-grid .shop-tile').first().click();
      await page.waitForFunction(() => !document.getElementById('shop-sheet')?.hidden);
      await page.locator('#btn-loot-open-one').click();
      await page.waitForFunction(() => !document.getElementById('loot-view-reveal')?.hidden, { timeout: 12000 });
      // Reduce Motion uses the short reveal path (about 1.35 s); Done appears when it completes.
      await page.waitForFunction(
        () => {
          const btn = document.getElementById('btn-loot-reveal-done');
          return !!btn && btn.getClientRects().length > 0;
        },
        { timeout: 12000 },
      );
      const loot = await page.evaluate(() => ({
        visual: document.getElementById('a11y-visual')?.textContent?.replace(/\s+/g, ' ').trim() || '',
        visualHidden: document.getElementById('a11y-visual')?.hidden,
        visualKind: document.getElementById('a11y-visual')?.dataset.kind || '',
        name: document.getElementById('loot-reveal-name')?.textContent?.trim() || '',
        tier: document.getElementById('loot-reveal-tier')?.textContent?.trim() || '',
        doneVisible: !!document.getElementById('btn-loot-reveal-done')?.getClientRects().length,
      }));
      ok(loot.visualHidden === false && loot.visual.includes(t.crate), `${scope}: muted crate cue visible (${loot.visual})`);
      eq(loot.visualKind, 'crate', `${scope}: crate cue kind`);
      ok(loot.name.length > 0 && loot.tier.length > 0 && loot.doneVisible, `${scope}: muted crate reveal readable`);
      ok(errors.length === 0, `${scope}: no console errors (${errors.join(' | ')})`);
    } finally {
      await context.close();
    }
  }

  console.log(`a11y-fixes browser checks: ${checks} passed`);
} catch (err) {
  console.error(err);
  console.error(`failed after ${checks} checks`);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
