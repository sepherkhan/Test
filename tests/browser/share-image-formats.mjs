#!/usr/bin/env node
/**
 * Browser check for PASS L item 12: China-friendly Square/Story result image.
 * Phone (390x844) and iPad (1024x1366), EN + zh: format labels, exact image
 * sizes, safe boxes with empty outer bands, preview margins, native file share,
 * long-press-friendly image, Reduce Motion static output, deterministic reload
 * and the calm canvas-failure fallback.
 *   node tests/browser/share-image-formats.mjs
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-share-formats.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-share-formats');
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
    title: 'Share result',
    square: 'Square',
    story: 'Story',
    steps: 'Tap Share result, then Share. Or touch and hold the picture to save it to Photos.',
    failure: 'Could not save the image. Your result is still on this screen.',
  },
  zh: {
    title: '分享成绩',
    square: '方形',
    story: '故事',
    steps: '点“分享成绩”，再点“分享”。也可以长按图片，存到相册。',
    failure: '无法保存图片。本局成绩仍显示在此页面。',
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

async function openApp(browser, { width, height, lang = 'en', calm = false, reduced = false, reducedMotion = 'no-preference' }) {
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile: width < 1100,
    hasTouch: true,
    deviceScaleFactor: 1,
    reducedMotion,
  });
  const save = {
    ...SEED,
    lang,
    calmPlay: calm,
    calmPlayAt: NOW,
    reduceMotion: reduced,
    reduceMotionAt: NOW,
  };
  await context.addInitScript(`(() => { try {
    localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
    if (sessionStorage.getItem('__sifInit')) return;
    sessionStorage.setItem('__sifInit', '1');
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
    localStorage.setItem('nd.calmPlay', ${JSON.stringify(String(calm))});
  } catch (e) {} })();`);
  await context.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'offline' }) }));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', { timeout: 15000 });
  await page.waitForFunction(() => !document.getElementById('app')?.classList.contains('has-ach-toasts'), null, { timeout: 5000 }).catch(() => {});
  await wait(350);
  return { context, page, errors };
}

async function goClear(page, score = 1234, level = 23) {
  await page.evaluate((lv) => window.__neonDodge.debugStartLevel(lv), level);
  await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'playing', null, { timeout: 10000 });
  await wait(80);
  await page.evaluate((s) => window.__neonDodge.debugWin(s, 5000), score);
  await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'clear', null, { timeout: 10000 });
  await wait(320);
}

async function prepShare(page, supported = true) {
  await page.evaluate((supported) => {
    window.__shareCalls = [];
    window.__shareFile = null;
    if (supported) {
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
    } else {
      Object.defineProperty(navigator, 'canShare', { configurable: true, value: undefined });
      Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    }
  }, supported);
}

async function openSheet(page) {
  await page.locator('#btn-clear-save-result').scrollIntoViewIfNeeded();
  await page.locator('#btn-clear-save-result').click();
  await page.waitForFunction(() => document.getElementById('result-save-sheet')?.hidden === false, null, { timeout: 8000 });
  await waitImageDims(page, 1080, 1080);
}

async function waitImageDims(page, w, h) {
  await page.waitForFunction(
    ({ w, h }) => {
      const img = document.getElementById('result-save-image');
      return Boolean(img && !img.hidden && img.complete && img.naturalWidth === w && img.naturalHeight === h);
    },
    { w, h },
    { timeout: 8000 },
  );
}

async function chooseFormat(page, format) {
  await page.locator(`#result-save-format-${format}`).click();
  if (format === 'story') await waitImageDims(page, 1080, 1920);
  else await waitImageDims(page, 1080, 1080);
}

async function safeBorderCheck(page, format) {
  return page.evaluate(async (format) => {
    const img = document.getElementById('result-save-image');
    if (img.decode) await img.decode().catch(() => {});
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, c.width, c.height).data;
    const safe = format === 'square' ? { x: 90, y: 90, w: 900, h: 900 } : { x: 90, y: 250, w: 900, h: 1200 };
    const bg = [11, 10, 31];
    let bad = 0;
    let checked = 0;
    for (let y = 0; y < c.height; y += 3) {
      for (let x = 0; x < c.width; x += 3) {
        const outside = x < safe.x || x >= safe.x + safe.w || y < safe.y || y >= safe.y + safe.h;
        if (!outside) continue;
        checked++;
        const i = (y * c.width + x) * 4;
        if (
          Math.abs(data[i] - bg[0]) > 2 ||
          Math.abs(data[i + 1] - bg[1]) > 2 ||
          Math.abs(data[i + 2] - bg[2]) > 2
        ) {
          bad++;
        }
      }
    }
    return { width: c.width, height: c.height, bad, checked };
  }, format);
}

async function previewInfo(page) {
  return page.evaluate(() => {
    const img = document.getElementById('result-save-image');
    const preview = img.closest('.result-sheet__preview');
    const ir = img.getBoundingClientRect();
    const pr = preview.getBoundingClientRect();
    const cs = getComputedStyle(img);
    return {
      img: { x: ir.x, y: ir.y, w: ir.width, h: ir.height, right: ir.right, bottom: ir.bottom },
      preview: { x: pr.x, y: pr.y, w: pr.width, h: pr.height, right: pr.right, bottom: pr.bottom },
      userSelect: cs.userSelect || cs.webkitUserSelect || '',
      pointerEvents: cs.pointerEvents,
      touchAction: cs.touchAction,
      callout: cs.getPropertyValue('-webkit-touch-callout').trim(),
      src: img.getAttribute('src') || '',
      hidden: img.hidden,
    };
  });
}

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });
process.on('exit', () => {
  try {
    server.kill('SIGTERM');
  } catch {}
});

// 1. Phone and iPad, EN + zh: exact labels, sizes, safe margins, preview containment.
for (const device of [
  { name: 'phone', width: 390, height: 844 },
  { name: 'ipad', width: 1024, height: 1366 },
]) {
  for (const lang of ['en', 'zh']) {
    const scope = `${device.name}-${lang}`;
    const { context, page, errors } = await openApp(browser, { width: device.width, height: device.height, lang });
    await goClear(page, 1234, 23);
    await openSheet(page);
    const copy = COPY[lang];

    eq(await page.locator('#result-save-title').textContent(), copy.title, `${scope}: sheet title`);
    eq(await page.locator('#result-save-format-square').textContent(), copy.square, `${scope}: Square label`);
    eq(await page.locator('#result-save-format-story').textContent(), copy.story, `${scope}: Story label`);
    eq(await page.locator('#result-save-steps').textContent(), copy.steps, `${scope}: save steps`);
    eq(await page.locator('#result-save-format-square').getAttribute('aria-pressed'), 'true', `${scope}: Square selected by default`);

    const square = await safeBorderCheck(page, 'square');
    eq(square.width, 1080, `${scope}: square width`);
    eq(square.height, 1080, `${scope}: square height`);
    eq(square.bad, 0, `${scope}: square outer 90 px safe margin has no text or art`);
    ok(square.checked > 1000, `${scope}: square safe border sampled`);

    const squarePreview = await previewInfo(page);
    ok(squarePreview.hidden === false, `${scope}: square preview visible`);
    ok(squarePreview.img.x >= squarePreview.preview.x - 1 && squarePreview.img.right <= squarePreview.preview.right + 1, `${scope}: square preview fits horizontally`);
    ok(squarePreview.img.y >= squarePreview.preview.y - 1 && squarePreview.img.bottom <= squarePreview.preview.bottom + 1, `${scope}: square preview fits vertically`);
    ok(squarePreview.img.w <= squarePreview.preview.w - 8 && squarePreview.img.h <= squarePreview.preview.h - 8, `${scope}: square preview keeps visible margins`);
    ok(squarePreview.src.startsWith('data:image/png'), `${scope}: preview uses local PNG data URL`);
    ok(squarePreview.userSelect === 'auto' || squarePreview.userSelect === 'text', `${scope}: image stays selectable/long-pressable`);
    ok(squarePreview.pointerEvents === 'auto', `${scope}: image receives touch/pointer events`);
    ok(squarePreview.touchAction === 'auto', `${scope}: image touch action allows long-press`);
    ok(squarePreview.callout !== 'none', `${scope}: long-press callout is not blocked`);

    await chooseFormat(page, 'story');
    eq(await page.locator('#result-save-format-story').getAttribute('aria-pressed'), 'true', `${scope}: Story selected`);
    eq(await page.locator('#result-save-format-square').getAttribute('aria-pressed'), 'false', `${scope}: Square unselected`);
    const story = await safeBorderCheck(page, 'story');
    eq(story.width, 1080, `${scope}: story width`);
    eq(story.height, 1920, `${scope}: story height`);
    eq(story.bad, 0, `${scope}: story outer bands (top 250, bottom 470, x 90-990) have no text or art`);
    ok(story.checked > 1000, `${scope}: story safe border sampled`);
    const storyPreview = await previewInfo(page);
    ok(storyPreview.img.x >= storyPreview.preview.x - 1 && storyPreview.img.right <= storyPreview.preview.right + 1, `${scope}: story preview fits horizontally`);
    ok(storyPreview.img.y >= storyPreview.preview.y - 1 && storyPreview.img.bottom <= storyPreview.preview.bottom + 1, `${scope}: story preview fits vertically`);
    ok(storyPreview.img.w <= storyPreview.preview.w - 8 && storyPreview.img.h <= storyPreview.preview.h - 8, `${scope}: story preview keeps visible margins`);

    await chooseFormat(page, 'square');
    await waitImageDims(page, 1080, 1080);

    await page.locator('#result-save-close').click();
    await page.waitForFunction(() => document.getElementById('result-save-sheet')?.hidden === true, null, { timeout: 4000 });
    eq(errors.length, 0, `${scope}: no page errors (${errors.join(' | ')})`);
    await context.close();
  }
}

// 2. Native file share opens on phone and iPad with the chosen Story file.
for (const device of [
  { name: 'phone', width: 390, height: 844 },
  { name: 'ipad', width: 1024, height: 1366 },
]) {
  const scope = `share-${device.name}`;
  const { context, page, errors } = await openApp(browser, { width: device.width, height: device.height, lang: 'en' });
  await goClear(page, 1234, 23);
  await prepShare(page, true);
  await openSheet(page);
  eq(await page.locator('#result-save-share').isVisible(), true, `${scope}: native share button visible when supported`);
  await chooseFormat(page, 'story');
  await page.locator('#result-save-share').click();
  await page.waitForFunction(() => window.__shareCalls.length >= 1, null, { timeout: 8000 });
  await wait(100);
  const share = await page.evaluate(() => window.__shareCalls[0]);
  eq(JSON.stringify(share.keys), JSON.stringify(['files', 'title']), `${scope}: share payload is files and title only`);
  eq(share.title, 'NEON DODGE', `${scope}: share title`);
  eq(share.names[0], 'neon-dodge-result-story.png', `${scope}: share file name uses Story format`);
  eq(share.types[0], 'image/png', `${scope}: share file MIME`);
  ok(share.sizes[0] > 1000, `${scope}: share file has bytes (${share.sizes[0]})`);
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
  eq(dims.w, 1080, `${scope}: shared PNG width`);
  eq(dims.h, 1920, `${scope}: shared PNG height`);
  eq(await page.locator('#result-save-status').textContent(), 'Shared.', `${scope}: calm shared status`);
  await page.locator('#result-save-close').click();
  eq(errors.length, 0, `${scope}: no page errors (${errors.join(' | ')})`);
  await context.close();
}

// 3. No share support: image stays visible for long-press save; failure fallback keeps summary.
{
  const { context, page, errors } = await openApp(browser, { width: 390, height: 844, lang: 'en' });
  await goClear(page, 1234, 23);
  await prepShare(page, false);
  await openSheet(page);
  eq(await page.locator('#result-save-share').isHidden(), true, 'unsupported: share button hidden');
  ok(await page.locator('#result-save-image').isVisible(), 'unsupported: image visible for long-press save');
  ok(await page.locator('#result-save-steps').isVisible(), 'unsupported: save steps visible');
  eq(await page.locator('#result-save-title').textContent(), 'Share result', 'unsupported: title stays');
  await page.locator('#result-save-close').click();
  await page.waitForFunction(() => document.getElementById('result-save-sheet')?.hidden === true, null, { timeout: 4000 });

  await page.evaluate(() => {
    window.__origGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.locator('#btn-clear-save-result').click();
  await page.waitForFunction(() => document.getElementById('result-save-sheet')?.hidden === false, null, { timeout: 8000 });
  const fallback = await page.evaluate(() => {
    const fb = document.getElementById('result-save-fallback');
    const summary = document.getElementById('result-save-summary');
    const img = document.getElementById('result-save-image');
    return {
      hidden: fb?.hidden,
      text: fb?.textContent || '',
      summary: summary?.textContent || '',
      imageHidden: Boolean(img?.hidden),
      sheetVisible: document.getElementById('result-save-sheet')?.hidden === false,
      endVisible: getComputedStyle(document.getElementById('screen-clear')).display !== 'none',
      shareHidden: Boolean(document.getElementById('result-save-share')?.hidden),
    };
  });
  eq(fallback.hidden, false, 'export failure: fallback visible');
  eq(fallback.text, COPY.en.failure, 'export failure: exact existing fallback copy');
  ok(fallback.summary.includes('1,234'), `export failure: keeps text summary (${fallback.summary})`);
  eq(fallback.imageHidden, true, 'export failure: broken image hidden');
  eq(fallback.sheetVisible, true, 'export failure: sheet stays visible');
  eq(fallback.endVisible, true, 'export failure: result screen remains');
  eq(fallback.shareHidden, true, 'export failure: share hidden');
  await page.evaluate(() => {
    HTMLCanvasElement.prototype.getContext = window.__origGetContext;
  });
  await page.locator('#result-save-close').click();
  eq(errors.length, 0, `fallback: no page errors (${errors.join(' | ')})`);
  await context.close();
}

// 4. Reduce Motion + Calm Play: static sheet and identical image after reload.
{
  const { context, page, errors } = await openApp(browser, {
    width: 390,
    height: 844,
    lang: 'en',
    calm: true,
    reduced: true,
    reducedMotion: 'reduce',
  });
  await goClear(page, 1234, 23);
  await openSheet(page);
  await chooseFormat(page, 'story');
  const motion = await page.evaluate(() => {
    const sheet = document.getElementById('result-save-sheet');
    const panel = document.querySelector('.result-sheet__panel');
    const img = document.getElementById('result-save-image');
    const s = getComputedStyle(sheet);
    const p = getComputedStyle(panel);
    const i = getComputedStyle(img);
    return {
      sheetAnimation: s.animationName,
      sheetTransition: s.transitionDuration,
      panelAnimation: p.animationName,
      panelTransition: p.transitionDuration,
      imgAnimation: i.animationName,
      imgTransition: i.transitionDuration,
      prefersReduce: matchMedia('(prefers-reduced-motion: reduce)').matches,
      appReduced: document.getElementById('app')?.dataset.reduceMotion || '',
      appCalm: document.getElementById('app')?.dataset.calm || '',
    };
  });
  eq(motion.prefersReduce, true, 'reduce: system Reduce Motion active');
  eq(motion.appReduced, 'true', 'reduce: app Reduce Motion flag on');
  eq(motion.appCalm, 'true', 'reduce: Calm Play flag on');
  eq(motion.sheetAnimation, 'none', 'reduce: sheet has no animation');
  ok(String(motion.sheetTransition).split(',').every((p) => p.trim() === '0s' || p.trim() === '0ms'), `reduce: sheet has no transition (${motion.sheetTransition})`);
  eq(motion.panelAnimation, 'none', 'reduce: panel has no animation');
  ok(String(motion.panelTransition).split(',').every((p) => p.trim() === '0s' || p.trim() === '0ms'), `reduce: panel has no transition (${motion.panelTransition})`);
  eq(motion.imgAnimation, 'none', 'reduce: image has no animation');
  ok(String(motion.imgTransition).split(',').every((p) => p.trim() === '0s' || p.trim() === '0ms'), `reduce: image has no transition (${motion.imgTransition})`);
  const firstSrc = await page.locator('#result-save-image').getAttribute('src');
  ok(String(firstSrc).startsWith('data:image/png'), 'reduce: static PNG present');
  await page.locator('#result-save-close').click();
  await page.waitForFunction(() => document.getElementById('result-save-sheet')?.hidden === true, null, { timeout: 4000 });

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', { timeout: 15000 });
  await wait(350);
  await goClear(page, 1234, 23);
  await openSheet(page);
  await chooseFormat(page, 'story');
  const secondSrc = await page.locator('#result-save-image').getAttribute('src');
  eq(secondSrc, firstSrc, 'reload: same Story image data URL after reload');
  eq(errors.length, 0, `reduce/reload: no page errors (${errors.join(' | ')})`);
  await context.close();
}

// 5. Defensive item 8 strip rule when the level rule applies.
{
  const { context, page, errors } = await openApp(browser, { width: 390, height: 844, lang: 'en' });
  const strip = await page.evaluate(async () => {
    const mod = await import('/src/share/resultImage.ts');
    const cleared = mod.resolveResultImageData({ mode: 'campaign', level: 23, cleared: true, locale: 'en' });
    const clearedZh = mod.resolveResultImageData({ mode: 'campaign', level: 23, cleared: true, locale: 'zh' });
    const failed = mod.resolveResultImageData({ mode: 'campaign', level: 23, cleared: false, locale: 'en' });
    const infinite = mod.resolveResultImageData({ mode: 'infinite', level: 23, cleared: true, locale: 'en' });
    const defensive = mod.resolveResultImageData({ mode: 'campaign', level: 23, challengeStrip: true, locale: 'en' });
    return {
      cleared: [cleared.showChallengeStrip, cleared.challengeLabel, cleared.challengeLevelLabel],
      clearedZh: [clearedZh.showChallengeStrip, clearedZh.challengeLabel, clearedZh.challengeLevelLabel],
      failed: failed.showChallengeStrip,
      infinite: infinite.showChallengeStrip,
      defensive: defensive.showChallengeStrip,
    };
  });
  eq(JSON.stringify(strip.cleared), JSON.stringify([true, 'Try this level', 'Level 23']), 'strip: EN cleared level run');
  eq(JSON.stringify(strip.clearedZh), JSON.stringify([true, '试试这一关', '第 23 关']), 'strip: zh cleared level run');
  eq(strip.failed, false, 'strip: hidden on failed level run');
  eq(strip.infinite, false, 'strip: hidden when level rule does not apply');
  eq(strip.defensive, true, 'strip: defensive item 8 flag accepted on level rule');
  eq(errors.length, 0, `strip: no page errors (${errors.join(' | ')})`);
  await context.close();
}

await browser.close();
server.kill('SIGTERM');
console.log(`${checks} checks, 0 failed`);
