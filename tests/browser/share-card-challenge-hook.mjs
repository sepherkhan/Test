#!/usr/bin/env node
/**
 * PASS L item 8 SHARE CARD CHALLENGE HOOK browser check.
 * Run from the repo root: node tests/browser/share-card-challenge-hook.mjs
 * Covers 343/1024 px EN/zh, cleared level run strip + save-sheet note,
 * failed run and Daily Challenge (no strip), Calm Play / Reduce Motion
 * static identical picture, reload determinism, no new key or network call.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-share-challenge.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-share-challenge');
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

const PORT = Number(process.env.SHARE_CHALLENGE_PORT || 3242);
const base = `http://127.0.0.1:${PORT}`;
const localVite = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
const viteBin = fs.existsSync(localVite) ? localVite : path.resolve(ROOT, '..', '..', 'node_modules', 'vite', 'bin', 'vite.js');
const server = spawn(process.execPath, [viteBin, '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
  cwd: ROOT,
  stdio: ['ignore', 'pipe', 'pipe'],
  env: libEnv(),
});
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let checks = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  checks++;
}
function eq(actual, expected, msg) {
  ok(actual === expected, `${msg} (got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)})`);
}

const NOW = Date.now();
const BASE_SAVE = {
  v: 1,
  best: 0,
  sparks: 500,
  sparksAt: NOW,
  owned: ['ship-starhopper'],
  skin: 'ship-starhopper',
  skinAt: NOW,
  theme: 'midnight',
  themeAt: NOW,
  daily: [],
  dailyHub: {
    claims: [],
    streak: 0,
    lastStreakDate: '',
    activity: { level: '', crate: '', quick: '' },
  },
  sound: false,
  soundAt: NOW,
  music: false,
  musicAt: NOW,
  volume: 70,
  volumeAt: NOW,
  mute: false,
  muteAt: NOW,
  volSfx: 70,
  volMusic: 70,
  lang: 'en',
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
  badgeMigration: 1,
  updatedAt: NOW,
};

function initScript(cfg) {
  const save = {
    ...BASE_SAVE,
    ...(cfg.savePatch || {}),
    lang: cfg.lang,
    ...(cfg.calm ? { calmPlay: true, calmPlayAt: NOW } : {}),
  };
  return `(() => { try {
    localStorage.clear();
    const s = ${JSON.stringify(save)};
    localStorage.setItem('nd.lang', ${JSON.stringify(cfg.lang)});
    localStorage.setItem('neonDodge.save', JSON.stringify(s));
    localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
    localStorage.setItem('nd.seenIntro', 'true');
    localStorage.setItem('nd.newsSeen', 'passD-1');
    localStorage.setItem('nd.tour.done', '1');
    ${cfg.calm ? "localStorage.setItem('nd.calmPlay', 'true');" : ''}
    const orig = CanvasRenderingContext2D.prototype.fillText;
    window.__shareTexts = [];
    window.__shareCapture = false;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      if (window.__shareCapture && this.canvas && this.canvas.width === 1080) {
        window.__shareTexts.push({
          text: String(text),
          x,
          y,
          font: String(this.font),
          color: String(this.fillStyle),
          canvasW: this.canvas.width,
          canvasH: this.canvas.height,
        });
      }
      return orig.apply(this, arguments);
    };
  } catch (e) {} })();`;
}

async function openApp(browser, cfg) {
  const width = cfg.width;
  const height = cfg.height;
  const isMobile = width < 600;
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile,
    hasTouch: isMobile,
    deviceScaleFactor: 1,
    reducedMotion: cfg.reducedMotion ? 'reduce' : 'no-preference',
  });
  await context.addInitScript(initScript(cfg));
  await context.route('**/api/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'offline' }) }),
  );
  const page = await context.newPage();
  const errors = [];
  const requests = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('request', (req) => requests.push(req.url()));
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await waitForMenu(page);
  return { context, page, errors, requests };
}

async function waitForMenu(page) {
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', null, {
    timeout: 15_000,
  });
}

async function waitState(page, state) {
  await page.waitForFunction((s) => window.__neonDodge?.debugState().screen === s, state, { timeout: 10_000 });
}

async function captureShare(page, clickId, opts = {}) {
  await page.evaluate(() => {
    window.__shareTexts = [];
    window.__shareCapture = true;
  });
  if (opts.story) {
    await page.locator('#share-format-story').click();
  } else {
    await page.locator(clickId).click();
  }
  try {
    await page.waitForFunction(
      () => {
        const card = document.getElementById('share-card');
        const img = document.getElementById('share-image');
        return card && !card.hidden && img && !img.hidden && (img.getAttribute('src') || '').startsWith('data:image/png');
      },
      null,
      { timeout: 8_000 },
    );
  } catch (e) {
    const diag = await page.evaluate(() => {
      const card = document.getElementById('share-card');
      const img = document.getElementById('share-image');
      const fb = document.querySelector('.share__fallback');
      const status = document.getElementById('share-status');
      return {
        root: Boolean(card),
        rootHidden: card?.hidden,
        imgHidden: img?.hidden,
        imgSrc: (img?.getAttribute('src') || '').slice(0, 40),
        fallbackHidden: fb?.hidden,
        fallbackText: fb?.textContent,
        status: status?.textContent,
        debugScreen: window.__neonDodge?.debugState?.().screen,
      };
    });
    throw new Error(`${e.message} ${JSON.stringify(diag)}`);
  }
  await sleep(120);
  await page.evaluate(() => {
    window.__shareCapture = false;
  });
  return page.evaluate(() => {
    const texts = window.__shareTexts;
    const card = document.getElementById('share-card');
    const panel = document.querySelector('.share__panel');
    const preview = document.querySelector('.share__preview');
    const previewRect = preview.getBoundingClientRect();
    const noteEl = document.getElementById('share-note');
    const noteRect = noteEl.getBoundingClientRect();
    const rect = panel.getBoundingClientRect();
    const img = document.getElementById('share-image');
    const line = texts.find((t) => t.text === 'Try this level' || t.text === '试试这一关') || null;
    let lineWidth = null;
    let lineFontPx = null;
    if (line) {
      const ctx = document.createElement('canvas').getContext('2d');
      ctx.font = line.font;
      lineWidth = ctx.measureText(line.text).width;
      const m = /(\d+)px/.exec(line.font);
      lineFontPx = m ? Number(m[1]) : 0;
    }
    return {
      texts,
      line,
      lineWidth,
      lineFontPx,
      imgSrc: (img.getAttribute('src') || '').slice(0, 22),
      imgSrcFull: img.getAttribute('src') || '',
      imgAlt: img.alt,
      cardHidden: card.hidden,
      cardTransition: getComputedStyle(card).transitionDuration,
      panel: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height },
      note: {
        hidden: noteEl.hidden,
        text: noteEl.textContent,
        display: getComputedStyle(noteEl).display,
        top: noteRect.top,
        bottom: noteRect.bottom,
        previewBottom: previewRect.bottom,
        previewTop: previewRect.top,
      },
      hint: document.getElementById('share-hint')?.textContent || '',
      vw: innerWidth,
      vh: innerHeight,
      scrollW: document.documentElement.scrollWidth,
      keys: Object.keys(localStorage).sort(),
      saveRaw: localStorage.getItem('neonDodge.save'),
    };
  });
}

const chromium = await loadPlaywright();
let browser;
try {
  await waitForServer();
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });

  const scopes = [
    { label: '343-en', width: 343, height: 720, lang: 'en', checkReload: true },
    { label: '343-zh', width: 343, height: 720, lang: 'zh' },
    { label: '1024-en', width: 1024, height: 768, lang: 'en' },
    { label: '1024-zh', width: 1024, height: 768, lang: 'zh' },
    { label: '343-en-calm', width: 343, height: 720, lang: 'en', calm: true },
    { label: '343-zh-reduce', width: 343, height: 720, lang: 'zh', reducedMotion: true },
  ];
  const baselineByLang = {};

  for (const cfg of scopes) {
    const tag = cfg.label;
    const hook = cfg.lang === 'en' ? 'Try this level' : '试试这一关';
    const wrongHook = cfg.lang === 'en' ? '试试这一关' : 'Try this level';
    const expectedLevelLabel = cfg.lang === 'en' ? 'LEVEL' : '关卡';
    const expectedNote = cfg.lang === 'en' ? 'The picture has no link or QR code.' : '图片不含链接或二维码。';
    const expectedHint = cfg.lang === 'en' ? 'PRESS AND HOLD TO SAVE' : '长按保存图片';
    const { context, page, errors, requests } = await openApp(browser, cfg);
    try {
      await page.evaluate(() => window.__neonDodge.debugStartLevel(23));
      await waitState(page, 'playing');
      await page.evaluate(() => window.__neonDodge.debugWin(1200, 5000));
      await waitState(page, 'clear');
      await page.waitForFunction(() => !document.getElementById('screen-clear')?.classList.contains('is-seq'), null, {
        timeout: 10_000,
      });
      const before = await page.evaluate(() => ({
        keys: Object.keys(localStorage).sort(),
        saveRaw: localStorage.getItem('neonDodge.save'),
        btnVisible: Boolean(document.getElementById('btn-clear-share')?.getClientRects().length),
      }));
      ok(before.btnVisible, `${tag}: clear card shows SHARE CARD`);
      ok(await page.locator('#btn-clear-share').isVisible(), `${tag}: clear share button is visible`);

      const reqBefore = requests.length;
      const square = await captureShare(page, '#btn-clear-share');
      eq(requests.length, reqBefore, `${tag}: opening the card makes no network request`);
      eq(square.imgSrc, 'data:image/png;base64,', `${tag}: square card image is a PNG`);
      ok(square.line, `${tag}: cleared level strip is drawn`);
      eq(square.line?.text, hook, `${tag}: strip is the hook only (card already shows level)`);
      eq(square.line?.x, 540, `${tag}: strip text is centered`);
      eq(square.line?.y, 900, `${tag}: strip is in the bottom band of the square card`);
      ok(square.line?.canvasW === 1080 && square.line?.canvasH === 1080, `${tag}: square card is 1080x1080`);
      ok(square.lineFontPx >= 48, `${tag}: strip text meets the 48 px floor (${square.lineFontPx})`);
      ok(square.lineWidth <= 872, `${tag}: strip fits inside margins (${square.lineWidth.toFixed(1)} <= 872)`);
      eq((square.line?.color || '').toLowerCase(), '#35f2ff', `${tag}: strip uses the brief cyan`);
      const squareTexts = square.texts.map((t) => t.text);
      ok(squareTexts.includes(expectedLevelLabel), `${tag}: main block keeps the level label`);
      eq(squareTexts.filter((t) => t === '23').length, 1, `${tag}: card shows level 23 once in the main block`);
      ok(!squareTexts.includes('Level 23') && !squareTexts.includes('第 23 关'), `${tag}: strip does not repeat the level`);
      ok(!squareTexts.some((t) => t.includes(wrongHook)), `${tag}: no other-language strip copy`);
      ok(squareTexts.every((t) => !t.includes('\n')), `${tag}: no wrapped text on the card`);
      ok(squareTexts.filter((t) => t === '1,200').length >= 1, `${tag}: score is drawn on one line`);
      ok(squareTexts.every((t) => !/https?:\/\/|www\.|:\/\/|\bQR\b|qr code|二维码/i.test(t)), `${tag}: card has no URL or QR code`);
      eq(square.note.hidden, false, `${tag}: save sheet shows the note`);
      eq(square.note.text, expectedNote, `${tag}: exact save-sheet note`);
      ok(square.note.display !== 'none', `${tag}: save-sheet note is visible`);
      ok(square.note.top >= square.note.previewBottom - 1, `${tag}: note sits under the preview`);
      eq(square.hint, expectedHint, `${tag}: existing save-sheet wording unchanged`);
      ok(square.panel.left >= -1 && square.panel.right <= square.vw + 1, `${tag}: share panel fits viewport width`);
      ok(square.panel.top >= -1 && square.panel.bottom <= square.vh + 1, `${tag}: share panel fits viewport height`);
      ok(square.scrollW <= square.vw + 1, `${tag}: no horizontal overflow`);
      ok(square.imgAlt.length > 0, `${tag}: card image has alt text`);
      eq(JSON.stringify(square.keys), JSON.stringify(before.keys), `${tag}: opening share writes no new key`);
      eq(square.saveRaw, before.saveRaw, `${tag}: opening share changes no save or SPARKS`);
      if (!cfg.calm && !cfg.reducedMotion) {
        baselineByLang[cfg.lang] = square.imgSrcFull;
      } else {
        eq(square.imgSrcFull, baselineByLang[cfg.lang], `${tag}: card picture is unchanged from the normal mode`);
        eq(square.cardTransition, '0s', `${tag}: preview stays static (no fade)`);
      }

      const story = await captureShare(page, '', { story: true });
      eq(story.line?.text, hook, `${tag}: story card keeps the hook strip`);
      eq(story.line?.y, 1516, `${tag}: strip stays in the bottom band of the story card`);
      ok(story.line?.canvasW === 1080 && story.line?.canvasH === 1920, `${tag}: story card is 1080x1920`);
      ok(story.lineFontPx >= 56, `${tag}: story strip text meets the 56 px floor (${story.lineFontPx})`);
      ok(story.lineWidth <= 872, `${tag}: story strip fits inside margins (${story.lineWidth.toFixed(1)} <= 872)`);
      eq(story.note.hidden, false, `${tag}: story preview shows the save-sheet note`);
      eq(story.note.text, expectedNote, `${tag}: story note copy is exact`);
      eq(story.keys.filter((k) => k.startsWith('nd.share')).sort().join(','), 'nd.shareFormat', `${tag}: format toggle writes only nd.shareFormat`);

      await page.locator('#share-close').click();
      await page.waitForFunction(() => document.getElementById('share-card')?.hidden === true, null, { timeout: 5_000 });
      eq(await page.locator('#share-note').isHidden(), true, `${tag}: note hides when the preview closes`);

      if (cfg.checkReload) {
        await page.reload({ waitUntil: 'domcontentloaded', timeout: 45_000 });
        await waitForMenu(page);
        await page.evaluate(() => window.__neonDodge.debugStartLevel(23));
        await waitState(page, 'playing');
        await page.evaluate(() => window.__neonDodge.debugWin(1200, 5000));
        await waitState(page, 'clear');
        await page.waitForFunction(() => !document.getElementById('screen-clear')?.classList.contains('is-seq'), null, {
          timeout: 10_000,
        });
        const again = await captureShare(page, '#btn-clear-share');
        eq(again.imgSrcFull, square.imgSrcFull, `${tag}: reload and share again gives the same picture`);
        eq(again.line?.text, hook, `${tag}: reloaded strip copy is unchanged`);
        await page.locator('#share-close').click();
        await page.waitForFunction(() => document.getElementById('share-card')?.hidden === true, null, { timeout: 5_000 });
      }

      // Failed level run: same campaign card, but no challenge strip.
      await page.evaluate(() => window.__neonDodge.debugStartLevel(23));
      await waitState(page, 'playing');
      await page.evaluate(() => window.__neonDodge.debugKill(100));
      await waitState(page, 'fail');
      await page.waitForFunction(() => !document.getElementById('screen-fail')?.classList.contains('is-seq'), null, {
        timeout: 10_000,
      });
      await sleep(250); // run-end tap guard is 150 ms on fail
      const failed = await captureShare(page, '#btn-fail-share');
      eq(failed.imgSrc, 'data:image/png;base64,', `${tag}: failed level card image is a PNG`);
      ok(!failed.texts.some((t) => t.text.includes('Try this level') || t.text.includes('试试这一关')), `${tag}: failed level card hides the challenge strip`);
      eq(failed.note.hidden, false, `${tag}: failed preview still shows the save-sheet note`);
      eq(failed.note.text, expectedNote, `${tag}: failed preview note copy is exact`);
      ok(failed.panel.right <= failed.vw + 1, `${tag}: failed share panel fits viewport`);
      await page.locator('#share-close').click();
      await page.waitForFunction(() => document.getElementById('share-card')?.hidden === true, null, { timeout: 5_000 });

      // Daily Challenge result has no share card entry or challenge strip in this repo.
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 45_000 });
      await waitForMenu(page);
      eq(await page.evaluate(() => window.__neonDodge.debugOpenDaily()), true, `${tag}: Daily Hub opens`);
      await waitState(page, 'daily');
      eq(await page.evaluate(() => window.__neonDodge.debugDailyStart()), true, `${tag}: Daily Challenge starts`);
      await waitState(page, 'playing');
      await page.evaluate(() => window.__neonDodge.debugKill(1234));
      await waitState(page, 'daily-result');
      const daily = await page.evaluate(() => {
        const screen = document.getElementById('screen-daily-result');
        const shareEntries = Array.from(screen.querySelectorAll('button, a')).filter(
          (el) => /share|分享|Try this level|试试这一关/i.test(`${el.id} ${el.textContent || ''}`),
        );
        const bodyText = screen.textContent || '';
        return {
          visible: Boolean(screen.getClientRects().length),
          shareEntries: shareEntries.length,
          hasHook: /Try this level|试试这一关/.test(bodyText),
          cardOpen: document.getElementById('share-card')?.hidden === false,
        };
      });
      ok(daily.visible, `${tag}: Daily Challenge result card is shown`);
      eq(daily.shareEntries, 0, `${tag}: Daily Challenge result has no share card entry`);
      eq(daily.hasHook, false, `${tag}: Daily Challenge result has no challenge strip`);
      eq(daily.cardOpen, false, `${tag}: Daily Challenge result opens no share card`);

      eq(errors.length, 0, `${tag}: no page errors (${errors.join(' | ')})`);
      console.log(`  PASS ${tag}`);
    } finally {
      await context.close();
    }
  }

  console.log(`\nSHARE CARD CHALLENGE HOOK BROWSER CHECK: PASS (${checks} assertions)`);
} catch (err) {
  console.error('SHARE CARD CHALLENGE HOOK BROWSER CHECK: FAIL');
  console.error(err);
  process.exitCode = 1;
} finally {
  try {
    if (browser) await browser.close();
  } catch {}
  try {
    server.kill('SIGTERM');
  } catch {}
}
