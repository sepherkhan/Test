#!/usr/bin/env node
/**
 * Browser check for PASS I item 3: SHARE RESULT CARD (local image).
 * EN + zh at 343 and 1024 px, normal + Large text, Calm Play + Reduce Motion,
 * system share, Cancel, download fallback, full failure and the existing
 * share preview sheet EN/zh. Run after `npm run build`:
 *   node tests/browser/share-result-card.mjs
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-share-result.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-share-result');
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

const chromium = await loadPlaywright();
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
  textSize: 'm',
  textSizeAt: NOW,
  updatedAt: NOW,
};

const COPY = {
  en: {
    button: 'Save result image',
    failure: 'Could not save the image. Your result is still on this screen.',
    sheetTitle: 'SHARE CARD',
    sheetLine: 'My best score: 50',
  },
  zh: {
    button: '保存成绩图片',
    failure: '无法保存图片。本局成绩仍显示在此页面。',
    sheetTitle: '分享卡片',
    sheetLine: '我的最高分：50',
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

async function openApp(browser, { width, height, lang = 'en', size = 'm', calm = false, reduced = false, reducedMotion = 'no-preference' }) {
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile: width < 600,
    hasTouch: width < 600,
    deviceScaleFactor: 1,
    reducedMotion,
  });
  const save = {
    ...SEED,
    lang,
    textSize: size,
    textSizeAt: NOW,
    calmPlay: calm,
    calmPlayAt: NOW,
    reduceMotion: reduced,
    reduceMotionAt: NOW,
  };
  await context.addInitScript(`(() => { try {
    localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
    if (sessionStorage.getItem('__srcInit')) return;
    sessionStorage.setItem('__srcInit', '1');
    localStorage.setItem('neonDodge.save', ${JSON.stringify(JSON.stringify(save))});
    localStorage.setItem('neonDodge.save.backup', ${JSON.stringify(JSON.stringify(save))});
    localStorage.setItem('nd.set.oneThumb', 'false');
    localStorage.setItem('nd.set.volSfx', '70');
    localStorage.setItem('nd.set.volMusic', '70');
    localStorage.setItem('nd.set.muted', 'false');
    localStorage.setItem('nd.set.textSize', ${JSON.stringify(size)});
    localStorage.setItem('nd.set.contrast', 'true');
    localStorage.setItem('nd.newsSeen', 'passD-1');
    localStorage.setItem('nd.st.last', 'camp:1');
    localStorage.setItem('nd.installNoteSeen', '0');
    localStorage.setItem('nd.calmPlay', ${JSON.stringify(String(calm))});
  } catch (e) {} })();`);
  await context.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'offline' }) }));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', { timeout: 15000 });
  await page.waitForFunction(() => !document.getElementById('app')?.classList.contains('has-ach-toasts'), null, { timeout: 5000 }).catch(() => {});
  await wait(400);
  return { context, page, errors };
}

async function goClear(page, score = 1234, level = 3) {
  await page.evaluate((lv) => window.__neonDodge.debugStartLevel(lv), level);
  await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'playing', null, { timeout: 10000 });
  await wait(80);
  await page.evaluate((s) => window.__neonDodge.debugWin(s, 5000), score);
  await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'clear', null, { timeout: 10000 });
  await wait(320);
}

async function goFail(page, score = 50) {
  await page.evaluate(() => window.__neonDodge.debugStartLevel(2));
  await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'playing', null, { timeout: 10000 });
  await wait(80);
  await page.evaluate((s) => window.__neonDodge.debugKill(s), score);
  await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'fail', null, { timeout: 10000 });
  await wait(320);
}

async function snapshotStorage(page) {
  return page.evaluate(() => Object.fromEntries(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)])));
}

async function prepPage(page, mode) {
  await page.evaluate((mode) => {
    window.__shareCalls = [];
    window.__shareFile = null;
    window.__anchorClicks = [];
    window.__toBlobCalls = 0;
    if (!window.__origAnchorClick) {
      window.__origAnchorClick = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function patchedAnchorClick() {
        if (this.hasAttribute('download')) {
          if (window.__throwAnchorClick) throw new Error('download blocked');
          window.__anchorClicks.push({ download: this.download, href: this.getAttribute('href') || this.href });
          return;
        }
        return window.__origAnchorClick.call(this);
      };
    }
    if (!window.__origToBlob) {
      window.__origToBlob = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = function patchedToBlob(cb, type, quality) {
        window.__toBlobCalls++;
        if (window.__nullToBlob) {
          cb(null);
          return;
        }
        return window.__origToBlob.call(this, cb, type, quality);
      };
    }
    window.__throwAnchorClick = false;
    window.__nullToBlob = false;
    try {
      if (mode === 'ok') {
        Object.defineProperty(navigator, 'canShare', {
          configurable: true,
          value: (data) => Boolean(data && Array.isArray(data.files) && data.files.length === 1 && data.files[0] instanceof File),
        });
        Object.defineProperty(navigator, 'share', {
          configurable: true,
          value: (data) => {
            window.__shareCalls.push({
              keys: Object.keys(data).sort(),
              title: data.title,
              names: data.files.map((f) => f.name),
              types: data.files.map((f) => f.type),
              sizes: data.files.map((f) => f.size),
            });
            window.__shareFile = data.files[0];
            return Promise.resolve();
          },
        });
      } else if (mode === 'cancel') {
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
        Object.defineProperty(navigator, 'share', {
          configurable: true,
          value: (data) => {
            window.__shareCalls.push({ title: data.title, names: data.files.map((f) => f.name) });
            throw Object.assign(new Error('cancel'), { name: 'AbortError' });
          },
        });
      } else if (mode === 'absent') {
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: undefined });
        Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
      } else if (mode === 'fail') {
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: undefined });
        Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
        window.__throwAnchorClick = true;
        window.__nullToBlob = true;
        window.open = () => {
          throw new Error('open blocked');
        };
      }
    } catch {}
  }, mode);
}

async function waitShareCalls(page, count) {
  await page.waitForFunction((n) => Array.isArray(window.__shareCalls) && window.__shareCalls.length >= n, count, { timeout: 8000 });
}

const STATIC_INFO = `(() => {
  const btn = document.querySelector('#btn-clear-save-result');
  const card = document.querySelector('#screen-clear .card--clear');
  const status = document.getElementById('btn-clear-save-result-status');
  const next = document.getElementById('btn-clear-next');
  const rect = (el) => {
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), right: Math.round(b.right), bottom: Math.round(b.bottom) };
  };
  const cs = getComputedStyle(btn);
  const ccs = getComputedStyle(card);
  const cardRect = rect(card);
  const padL = parseFloat(ccs.paddingLeft) + parseFloat(ccs.borderLeftWidth);
  const padR = parseFloat(ccs.paddingRight) + parseFloat(ccs.borderRightWidth);
  const contentW = cardRect.w - padL - padR;
  const contentX = cardRect.x + padL;
  const btnRect = rect(btn);
  const statusCs = getComputedStyle(status);
  return {
    htmlTextSize: document.documentElement.dataset.textSize || '',
    appCalm: document.getElementById('app')?.dataset.calm || '',
    appReduced: document.getElementById('app')?.dataset.reduceMotion || '',
    text: btn?.textContent || '',
    aria: btn?.getAttribute('aria-label') || '',
    disabled: Boolean(btn?.disabled),
    visible: Boolean(btn && getComputedStyle(btn).display !== 'none' && btn.getBoundingClientRect().width > 0),
    btn: btnRect,
    next: rect(next),
    contentW,
    contentX,
    card: cardRect,
    animationName: cs.animationName,
    transitionDuration: cs.transitionDuration,
    transform: cs.transform,
    color: cs.color,
    background: cs.backgroundColor,
    borderColor: cs.borderColor,
    statusHidden: Boolean(status?.hidden),
    statusText: status?.textContent || '',
    statusRole: status?.getAttribute('role'),
    statusLive: status?.getAttribute('aria-live'),
    statusAnimation: statusCs.animationName,
    statusTransition: statusCs.transitionDuration,
  };
})()`;

function isRedRgb(value) {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(String(value));
  if (!m) return false;
  const r = Number(m[1]);
  const g = Number(m[2]);
  const b = Number(m[3]);
  return r > g + 30 && r > b + 30;
}

function noMotion(value) {
  return String(value)
    .split(',')
    .every((part) => part.trim() === '0s' || part.trim() === '0ms');
}

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });
process.on('exit', () => {
  try {
    server.kill('SIGTERM');
  } catch {}
});

// 1. Layout and static matrix: EN/zh, 343/1024, normal/Large text.
for (const width of [343, 1024]) {
  for (const lang of ['en', 'zh']) {
    for (const size of ['m', 'l']) {
      const height = width === 343 ? 720 : 768;
      const scope = `${width}-${lang}-${size}`;
      const { context, page, errors } = await openApp(browser, { width, height, lang, size });
      await goClear(page, 1234, 3);
      await page.locator('#btn-clear-save-result').scrollIntoViewIfNeeded();
      const info = await page.evaluate(STATIC_INFO);
      const copy = COPY[lang];
      eq(info.text, copy.button, `${scope}: localized button label`);
      eq(info.aria, copy.button, `${scope}: localized voiceover label`);
      ok(info.visible, `${scope}: save button is visible on clear end card`);
      eq(info.disabled, false, `${scope}: button stays normal before tap`);
      if (size === 'l') eq(info.htmlTextSize, 'l', `${scope}: Large text flag is applied`);
      ok(info.contentW > 100, `${scope}: card has readable content width (${info.contentW})`);
      ok(info.btn.x >= info.contentX - 2 && info.btn.right <= info.contentX + info.contentW + 2, `${scope}: button stays inside card content`);
      ok(info.btn.h >= 44, `${scope}: button target height >= 44 (${info.btn.h})`);
      if (width === 343 || size === 'l') {
        ok(Math.abs(info.btn.w - info.contentW) <= 3, `${scope}: save button takes its own full-width row (${info.btn.w}/${info.contentW})`);
      } else {
        ok(info.btn.w <= 322 && info.btn.w <= info.contentW + 1, `${scope}: desktop button stays calm and capped (${info.btn.w})`);
      }
      if (info.next) {
        ok(info.btn.y >= info.next.y + info.next.h - 2, `${scope}: save button sits under the action row / Restart`);
      }
      eq(info.animationName, 'none', `${scope}: save button has no animation`);
      ok(noMotion(info.transitionDuration), `${scope}: save button has no transition (${info.transitionDuration})`);
      eq(info.transform, 'none', `${scope}: save button has no transform`);
      ok(!isRedRgb(info.color) && !isRedRgb(info.background) && !isRedRgb(info.borderColor), `${scope}: no red on save button`);
      eq(info.statusHidden, true, `${scope}: failure line starts hidden`);
      eq(info.statusText, '', `${scope}: failure line starts empty`);
      eq(info.statusLive ?? null, null, `${scope}: failure line is not a live region`);
      eq(info.statusRole ?? null, null, `${scope}: failure line is not a status toast`);
      eq(info.statusAnimation, 'none', `${scope}: failure line has no animation`);
      ok(noMotion(info.statusTransition), `${scope}: failure line has no transition`);
      eq(errors.length, 0, `${scope}: no page errors (${errors.join(' | ')})`);
      await context.close();
    }
  }
}

// 2. EN end card: share, Cancel, download fallback, full failure, existing sheet.
{
  const { context, page, errors } = await openApp(browser, { width: 343, height: 720, lang: 'en', size: 'm' });
  await goClear(page, 1234, 3);
  const endText = await page.locator('#clear-score').textContent();
  ok(String(endText).includes('SCORE 1,234') && String(endText).includes('BEST'), `en: end card shows real score and best (${endText})`);

  // Share-supported device: open the format sheet, then system share receives the PNG.
  await prepPage(page, 'ok');
  let before = await snapshotStorage(page);
  await page.locator('#btn-clear-save-result').scrollIntoViewIfNeeded();
  await page.locator('#btn-clear-save-result').click();
  await page.waitForFunction(() => document.getElementById('result-save-sheet')?.hidden === false, null, { timeout: 8000 });
  eq(await page.locator('#result-save-title').textContent(), 'Share result', 'en: result sheet title');
  eq(await page.locator('#result-save-format-square').textContent(), 'Square', 'en: square label');
  eq(await page.locator('#result-save-format-story').textContent(), 'Story', 'en: story label');
  eq(await page.locator('#result-save-steps').textContent(), 'Tap Share result, then Share. Or touch and hold the picture to save it to Photos.', 'en: result sheet steps');
  await page.locator('#result-save-share').click();
  await waitShareCalls(page, 1);
  await wait(120);
  const share = await page.evaluate(() => window.__shareCalls[0]);
  eq(JSON.stringify(share.keys), JSON.stringify(['files', 'title']), 'en: share data is files and title only');
  eq(share.title, 'NEON DODGE', 'en: share title is NEON DODGE');
  eq(share.names[0], 'neon-dodge-result-square.png', 'en: share file name');
  eq(share.types[0], 'image/png', 'en: share file MIME');
  ok(share.sizes[0] > 1000, `en: share PNG has bytes (${share.sizes[0]})`);
  const dims = await page.evaluate(async () => {
    const url = URL.createObjectURL(window.__shareFile);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return { w: img.naturalWidth, h: img.naturalHeight };
    } finally {
      URL.revokeObjectURL(url);
    }
  });
  eq(dims.w, 1080, 'en: share PNG width 1080');
  eq(dims.h, 1080, 'en: share PNG height 1080');
  let after = await snapshotStorage(page);
  eq(JSON.stringify(after), JSON.stringify(before), 'en: share writes nothing to storage');
  eq(await page.locator('#result-save-status').textContent(), 'Shared.', 'en: share success status');
  const afterShare = await page.evaluate(STATIC_INFO);
  eq(afterShare.statusHidden, true, 'en: share success keeps end-card failure line hidden');
  eq(afterShare.disabled, false, 'en: share success keeps button normal');
  eq(afterShare.text, 'Save result image', 'en: share success keeps label');
  eq(await page.evaluate(() => window.__anchorClicks.length), 0, 'en: share path starts no download');
  await page.locator('#result-save-close').click();
  await page.waitForFunction(() => document.getElementById('result-save-sheet')?.hidden === true, null, { timeout: 4000 });

  // Cancel share sheet: quiet, no error, no download.
  await prepPage(page, 'cancel');
  before = await snapshotStorage(page);
  await page.locator('#btn-clear-save-result').click();
  await page.waitForFunction(() => document.getElementById('result-save-sheet')?.hidden === false, null, { timeout: 8000 });
  await page.locator('#result-save-share').click();
  await waitShareCalls(page, 1);
  await wait(120);
  after = await snapshotStorage(page);
  eq(JSON.stringify(after), JSON.stringify(before), 'en: Cancel changes nothing');
  eq(await page.locator('#result-save-status').textContent(), '', 'en: Cancel keeps status empty');
  const afterCancel = await page.evaluate(STATIC_INFO);
  eq(afterCancel.statusHidden, true, 'en: Cancel shows no failure line');
  eq(afterCancel.text, 'Save result image', 'en: Cancel keeps button normal');
  eq(await page.evaluate(() => window.__anchorClicks.length), 0, 'en: Cancel starts no download');
  await page.locator('#result-save-close').click();
  await page.waitForFunction(() => document.getElementById('result-save-sheet')?.hidden === true, null, { timeout: 4000 });

  // No share support: sheet shows the image and steps; download fallback runs.
  await prepPage(page, 'absent');
  before = await snapshotStorage(page);
  await page.locator('#btn-clear-save-result').click();
  await page.waitForFunction(() => document.getElementById('result-save-sheet')?.hidden === false, null, { timeout: 8000 });
  eq(await page.locator('#result-save-share').isHidden(), true, 'en: share button hidden without file share support');
  eq(await page.locator('#result-save-image').isVisible(), true, 'en: image shown for long-press save');
  eq(await page.locator('#result-save-steps').isVisible(), true, 'en: save steps shown');
  await page.locator('#result-save-download').click();
  await page.waitForFunction(() => window.__anchorClicks.length >= 1, null, { timeout: 8000 });
  await wait(100);
  const downloads = await page.evaluate(() => window.__anchorClicks);
  eq(downloads.length, 1, 'en: fallback starts one download');
  eq(downloads[0].download, 'neon-dodge-result-square.png', 'en: fallback file name');
  ok(String(downloads[0].href).length > 0, 'en: fallback has an image href');
  ok((await page.evaluate(() => window.__toBlobCalls)) >= 1, 'en: fallback builds canvas.toBlob');
  after = await snapshotStorage(page);
  eq(JSON.stringify(after), JSON.stringify(before), 'en: fallback writes nothing to storage');
  const afterFallback = await page.evaluate(STATIC_INFO);
  eq(afterFallback.statusHidden, true, 'en: fallback success keeps end-card line hidden');
  eq(afterFallback.disabled, false, 'en: fallback keeps button normal');
  await page.locator('#result-save-close').click();
  await page.waitForFunction(() => document.getElementById('result-save-sheet')?.hidden === true, null, { timeout: 4000 });

  // Full failure: calm line once in the sheet, no live-region toast, result stays on screen.
  await prepPage(page, 'fail');
  before = await snapshotStorage(page);
  await page.locator('#btn-clear-save-result').click();
  await page.waitForFunction(() => document.getElementById('result-save-sheet')?.hidden === false, null, { timeout: 8000 });
  await page.locator('#result-save-download').click();
  await page.waitForFunction(() => document.getElementById('result-save-status')?.dataset.state === 'failed', null, { timeout: 8000 });
  await wait(100);
  const failInfo = await page.evaluate(() => {
    const status = document.getElementById('result-save-status');
    const sheet = document.getElementById('result-save-sheet');
    return {
      text: status?.textContent || '',
      hidden: Boolean(status?.hidden),
      role: status?.getAttribute('role'),
      live: status?.getAttribute('aria-live'),
      occurrences: (sheet?.textContent || '').split('Could not save the image. Your result is still on this screen.').length - 1,
      buttonText: document.getElementById('btn-clear-save-result')?.textContent || '',
      disabled: Boolean(document.getElementById('btn-clear-save-result')?.disabled),
      endVisible: getComputedStyle(document.getElementById('screen-clear')).display !== 'none',
    };
  });
  eq(failInfo.hidden, false, 'en: full failure shows failure line');
  eq(failInfo.text, COPY.en.failure, 'en: full failure exact line');
  eq(failInfo.occurrences, 1, 'en: full failure line is shown once');
  eq(failInfo.role ?? null, null, 'en: failure line is not a live-region toast');
  eq(failInfo.live ?? null, null, 'en: failure line has no aria-live');
  eq(failInfo.buttonText, 'Save result image', 'en: failure keeps button normal');
  eq(failInfo.disabled, false, 'en: failure button is not stuck');
  ok(failInfo.endVisible, 'en: result stays on screen after failure');
  after = await snapshotStorage(page);
  eq(JSON.stringify(after), JSON.stringify(before), 'en: failure writes nothing to storage');
  await page.locator('#result-save-close').click();
  await page.waitForFunction(() => document.getElementById('result-save-sheet')?.hidden === true, null, { timeout: 4000 });

  // Existing share preview sheet still opens and closes with zero writes.
  await goFail(page, 50);
  before = await snapshotStorage(page);
  await page.locator('#btn-fail-share').scrollIntoViewIfNeeded();
  await page.locator('#btn-fail-share').click();
  await page.waitForFunction(() => document.getElementById('share-card')?.hidden === false, null, { timeout: 8000 });
  eq(await page.locator('#share-title').textContent(), COPY.en.sheetTitle, 'en: share sheet title');
  eq(await page.locator('#share-line').textContent(), COPY.en.sheetLine, 'en: share sheet summary');
  await page.locator('#share-close').click();
  await page.waitForFunction(() => document.getElementById('share-card')?.hidden === true, null, { timeout: 4000 });
  after = await snapshotStorage(page);
  eq(JSON.stringify(after), JSON.stringify(before), 'en: sheet Cancel changes nothing');
  eq(errors.length, 0, `en: no page errors (${errors.join(' | ')})`);
  await context.close();
}

// 3. zh end card: exact labels/failure line and zh share sheet summary.
{
  const { context, page, errors } = await openApp(browser, { width: 343, height: 720, lang: 'zh', size: 'm' });
  await goClear(page, 1234, 3);
  await prepPage(page, 'fail');
  const before = await snapshotStorage(page);
  await page.locator('#btn-clear-save-result').scrollIntoViewIfNeeded();
  await page.locator('#btn-clear-save-result').click();
  await page.waitForFunction(() => document.getElementById('result-save-sheet')?.hidden === false, null, { timeout: 8000 });
  eq(await page.locator('#result-save-title').textContent(), '分享成绩', 'zh: result sheet title');
  eq(await page.locator('#result-save-format-square').textContent(), '方形', 'zh: square label');
  eq(await page.locator('#result-save-format-story').textContent(), '故事', 'zh: story label');
  eq(await page.locator('#result-save-steps').textContent(), '点“分享成绩”，再点“分享”。也可以长按图片，存到相册。', 'zh: result sheet steps');
  await page.locator('#result-save-download').click();
  await page.waitForFunction(() => document.getElementById('result-save-status')?.dataset.state === 'failed', null, { timeout: 8000 });
  await wait(100);
  const info = await page.evaluate(() => {
    const status = document.getElementById('result-save-status');
    const sheet = document.getElementById('result-save-sheet');
    return {
      status: status?.textContent || '',
      occurrences: (sheet?.textContent || '').split('无法保存图片。本局成绩仍显示在此页面。').length - 1,
      button: document.getElementById('btn-clear-save-result')?.textContent || '',
      aria: document.getElementById('btn-clear-save-result')?.getAttribute('aria-label') || '',
      role: status?.getAttribute('role'),
      live: status?.getAttribute('aria-live'),
    };
  });
  eq(info.status, COPY.zh.failure, 'zh: exact failure line');
  eq(info.occurrences, 1, 'zh: failure line shown once');
  eq(info.button, COPY.zh.button, 'zh: exact button label');
  eq(info.aria, COPY.zh.button, 'zh: exact voiceover label');
  eq(info.role ?? null, null, 'zh: failure line is not a toast');
  eq(info.live ?? null, null, 'zh: failure line has no aria-live');
  const after = await snapshotStorage(page);
  eq(JSON.stringify(after), JSON.stringify(before), 'zh: failure writes nothing to storage');
  await page.locator('#result-save-close').click();
  await page.waitForFunction(() => document.getElementById('result-save-sheet')?.hidden === true, null, { timeout: 4000 });

  await goFail(page, 50);
  await prepPage(page, 'ok');
  const beforeSheet = await snapshotStorage(page);
  await page.locator('#btn-fail-share').scrollIntoViewIfNeeded();
  await page.locator('#btn-fail-share').click();
  await page.waitForFunction(() => document.getElementById('share-card')?.hidden === false, null, { timeout: 8000 });
  eq(await page.locator('#share-title').textContent(), COPY.zh.sheetTitle, 'zh: share sheet title');
  eq(await page.locator('#share-line').textContent(), COPY.zh.sheetLine, 'zh: share sheet summary');
  await page.locator('#share-close').click();
  await page.waitForFunction(() => document.getElementById('share-card')?.hidden === true, null, { timeout: 4000 });
  const afterSheet = await snapshotStorage(page);
  eq(JSON.stringify(afterSheet), JSON.stringify(beforeSheet), 'zh: sheet Cancel changes nothing');
  eq(errors.length, 0, `zh: no page errors (${errors.join(' | ')})`);
  await context.close();
}

// 4. Calm Play and Reduce Motion: static, same share path.
for (const mode of ['calm', 'reduce']) {
  const { context, page, errors } = await openApp(browser, {
    width: 343,
    height: 720,
    lang: 'en',
    size: 'm',
    calm: mode === 'calm',
    reduced: mode === 'reduce',
    reducedMotion: mode === 'reduce' ? 'reduce' : 'no-preference',
  });
  await goClear(page, 1234, 3);
  await prepPage(page, 'ok');
  await page.locator('#btn-clear-save-result').scrollIntoViewIfNeeded();
  const info = await page.evaluate(STATIC_INFO);
  if (mode === 'calm') eq(info.appCalm, 'true', 'calm: Calm Play flag is on');
  if (mode === 'reduce') {
    ok(await page.evaluate(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches), 'reduce: prefers-reduced-motion is active');
  }
  eq(info.animationName, 'none', `${mode}: save button has no animation`);
  ok(noMotion(info.transitionDuration), `${mode}: save button has no transition (${info.transitionDuration})`);
  eq(info.transform, 'none', `${mode}: save button has no transform`);
  eq(info.statusAnimation, 'none', `${mode}: status has no animation`);
  ok(noMotion(info.statusTransition), `${mode}: status has no transition`);
  ok(!isRedRgb(info.borderColor), `${mode}: no red`);
  const before = await snapshotStorage(page);
  await page.locator('#btn-clear-save-result').click();
  await page.waitForFunction(() => document.getElementById('result-save-sheet')?.hidden === false, null, { timeout: 8000 });
  const sheetMotion = await page.evaluate(() => {
    const sheet = document.getElementById('result-save-sheet');
    const cs = getComputedStyle(sheet);
    return { animationName: cs.animationName, transitionDuration: cs.transitionDuration };
  });
  eq(sheetMotion.animationName, 'none', `${mode}: result sheet has no animation`);
  ok(noMotion(sheetMotion.transitionDuration), `${mode}: result sheet has no transition`);
  await page.locator('#result-save-share').click();
  await waitShareCalls(page, 1);
  await wait(100);
  eq(await page.evaluate(() => window.__shareCalls[0].names[0]), 'neon-dodge-result-square.png', `${mode}: share still uses the PNG`);
  eq(await page.evaluate(() => window.__anchorClicks.length), 0, `${mode}: share does not download`);
  const after = await snapshotStorage(page);
  eq(JSON.stringify(after), JSON.stringify(before), `${mode}: share writes nothing to storage`);
  await page.locator('#result-save-close').click();
  await page.waitForFunction(() => document.getElementById('result-save-sheet')?.hidden === true, null, { timeout: 4000 });
  eq(errors.length, 0, `${mode}: no page errors (${errors.join(' | ')})`);
  await context.close();
}

await browser.close();
server.kill('SIGTERM');
console.log(`${checks} checks, 0 failed`);
