#!/usr/bin/env node
/**
 * Browser verification for OSS Q7 light tap haptics.
 * Run after `npm run build`: node tests/browser/ios-haptics.mjs
 * Serves dist/ locally, checks each wrapped button with a real touch tap
 * (one original click + one switch toggle), verifies drag scrolling starts
 * on the overlay, and checks Android/iPad/no-wrapper behavior.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-ios-haptics.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-ios-haptics');
    try {
      fs.mkdirSync(cache, { recursive: true });
      fs.writeFileSync(conf, `<?xml version="1.0"?>\n<!DOCTYPE fontconfig SYSTEM "fonts.dtd">\n<fontconfig><dir>${libRoot}/usr/share/fonts</dir><cachedir>${cache}</cachedir><include ignore_missing="yes">${libRoot}/etc/fonts/conf.d</include></fontconfig>\n`);
      env.FONTCONFIG_FILE = conf;
    } catch {}
  }
  return env;
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  try {
    let pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    if (pathname === '/') pathname = '/index.html';
    let file = path.join(DIST, pathname);
    if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      if (path.extname(pathname)) { res.writeHead(404); res.end('not found'); return; }
      file = path.join(DIST, 'index.html');
    }
    let body = fs.readFileSync(file);
    if (path.basename(file) === 'index.html') {
      const html = body.toString('utf8');
      // Older builds had no badge claim button; keep a safe no-op/wrap fallback only then.
      if (!html.includes('id="btn-badge-claim"')) {
        body = Buffer.from(html.replace('</body>', '<div style="display:none"><button id="btn-badge-claim" type="button">CLAIM</button></div></body>'));
      }
    }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  } catch (e) { res.writeHead(500); res.end(String(e)); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPAD_UA = 'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const NOW = Date.UTC(2026, 11, 16, 10, 0, 0);
const SEED = {
  v: 1, best: 12345, sparks: 5000, sparksAt: NOW, owned: ['ship-starhopper'], skin: 'ship-starhopper', skinAt: NOW,
  theme: 'midnight', themeAt: NOW, daily: [], dailyHub: { claims: [], streak: 0, lastStreakDate: '', activity: { level: '', crate: '', quick: '' } },
  sound: true, soundAt: NOW, music: false, musicAt: NOW, volume: 70, volumeAt: NOW, ballSpeed: 100, ballSpeedAt: NOW,
  controls: 'drag', controlsAt: NOW, leftHanded: false, leftHandedAt: NOW, shake: 'full', shakeAt: NOW,
  reduceMotion: false, reduceMotionAt: NOW, haptics: true, hapticsAt: NOW, mute: false, muteAt: NOW,
  lang: 'en', langAt: NOW, premiumPity: 0, premiumPityAt: NOW,
  onboarded: true, onboardedAt: NOW, badges: [],
  stats: { runs: 12, streak: 3, bestStreak: 4, lastPlayDate: '2026-12-16', matches: 2, wins: 1, sparksEarned: 10220 },
  badgeMigration: 1, updatedAt: NOW,
};
const INIT = `(() => { try {
  localStorage.setItem('neonDodge.username', 'HapticQA');
  localStorage.setItem('neonDodge.installHint.v1', '1');
  localStorage.setItem('nd.seenIntro', 'true');
  localStorage.setItem('nd.tutDone', 'true');
  localStorage.setItem('nd.newsSeen', 'passD-1');
  if (!localStorage.getItem('neonDodge.save')) {
    const s = ${JSON.stringify(SEED)};
    localStorage.setItem('neonDodge.save', JSON.stringify(s));
    localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
  }
  localStorage.removeItem('neonDodge.leaderboard');
  localStorage.removeItem('neonDodge.blockedNames');
} catch (e) {} })();`;

const TARGETS = [
  'btn-home-play', 'btn-revive-over', 'btn-revive-fail',
  'btn-loot-open-one', 'btn-loot-open-ten',
  'btn-loot-again-one', 'btn-loot-again-ten', 'btn-loot-summary-again',
  'btn-shop-action', 'btn-collection-equip', 'btn-badge-claim',
];

let checks = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  checks++;
}

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });

async function newPage(ua, extraInit = '') {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
    userAgent: ua,
  });
  await context.addInitScript(INIT + (extraInit ? `\n${extraInit}` : ''));
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  await page.goto(base + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'menu', { timeout: 15000 });
  return { context, page };
}

try {
  // --- iPhone: the real menu PLAY button with the live overlay ---
  {
    const { context: menuContext, page: menuPage } = await newPage(IPHONE_UA);
    await menuPage.waitForTimeout(900);
    const play = await menuPage.evaluate(() => {
      const btn = document.getElementById('btn-home-play');
      const input = btn?.closest('.tap-haptic-wrap')?.querySelector('input.tap-haptic-switch');
      if (!btn || !input) return null;
      const br = btn.getBoundingClientRect();
      const ir = input.getBoundingClientRect();
      const cx = br.left + br.width / 2;
      const cy = br.top + br.height / 2;
      window.__qaClicks = 0;
      btn.addEventListener('click', () => { window.__qaClicks++; });
      return {
        cx, cy,
        hidden: input.hasAttribute('hidden') || input.disabled,
        matches: Math.abs(br.left - ir.left) < 0.75 && Math.abs(br.top - ir.top) < 0.75 &&
          Math.abs(br.width - ir.width) < 0.75 && Math.abs(br.height - ir.height) < 0.75,
        topIsInput: document.elementFromPoint(cx, cy) === input,
      };
    });
    ok(Boolean(play), 'iphone live: menu PLAY has the switch overlay');
    ok(!play.hidden, 'iphone live: menu PLAY overlay is visible and enabled');
    ok(play.matches, 'iphone live: menu PLAY overlay matches the button rect');
    ok(play.topIsInput, 'iphone live: menu PLAY overlay is the tap target');
    await menuPage.touchscreen.tap(play.cx, play.cy);
    await menuPage.waitForTimeout(150);
    const playAfter = await menuPage.evaluate(() => {
      const input = document.getElementById('btn-home-play')?.closest('.tap-haptic-wrap')?.querySelector('input.tap-haptic-switch');
      return { clicks: window.__qaClicks, checked: input?.checked, state: document.getElementById('app')?.dataset.state };
    });
    ok(playAfter.clicks === 1, `iphone live: one tap on menu PLAY fires exactly one click (got ${playAfter.clicks})`);
    ok(playAfter.checked === true, `iphone live: one tap on menu PLAY toggles the switch once (got ${playAfter.checked})`);
    ok(playAfter.state !== 'menu', `iphone live: menu PLAY action ran (state ${playAfter.state})`);
    await menuContext.close();
  }

  // --- iPhone: every wrapped button under a real touch tap ---
  const { context, page } = await newPage(IPHONE_UA);
  const wrappers = await page.evaluate((ids) => ids.map((id) => {
    const btn = document.getElementById(id);
    const wrap = btn?.closest('.tap-haptic-wrap');
    const input = wrap?.querySelector('input.tap-haptic-switch');
    return {
      id,
      wrapped: Boolean(wrap && btn && wrap.querySelector(`#${id}`) === btn),
      switchInput: Boolean(input && input.type === 'checkbox' && input.hasAttribute('switch')),
      touchAction: input ? getComputedStyle(input).touchAction : '',
      displayContents: wrap ? getComputedStyle(wrap).display === 'contents' : false,
    };
  }), TARGETS);
  for (const w of wrappers) {
    ok(w.wrapped, `iphone: #${w.id} is inside a wrapper with its original button`);
    ok(w.switchInput, `iphone: #${w.id} has a checkbox switch overlay`);
    ok(w.touchAction === 'manipulation', `iphone: #${w.id} overlay allows panning (${w.touchAction})`);
    ok(w.displayContents, `iphone: #${w.id} wrapper adds no layout box`);
  }
  // Non-target buttons must stay untouched.
  const untouched = await page.evaluate(() => ['btn-start', 'btn-shop-loot', 'btn-loot-skip', 'btn-collection', 'btn-settings'].map((id) => {
    const b = document.getElementById(id);
    return { id, wrapped: Boolean(b?.closest('.tap-haptic-wrap')) };
  }));
  for (const u of untouched) ok(!u.wrapped, `iphone: non-target #${u.id} is not wrapped`);

  for (const id of TARGETS) {
    const info = await page.evaluate((targetId) => {
      const old = document.getElementById('qa-haptic-fixture');
      if (old) old.remove();
      const btn = document.getElementById(targetId);
      const wrap = btn?.closest('.tap-haptic-wrap');
      if (!btn || !wrap) return { missing: true };
      btn.hidden = false;
      btn.disabled = false;
      btn.removeAttribute('aria-disabled');
      const host = document.createElement('div');
      host.id = 'qa-haptic-fixture';
      host.style.cssText = 'position:fixed;left:28px;top:200px;width:240px;height:64px;z-index:99999;background:#111;';
      document.body.appendChild(host);
      host.appendChild(wrap);
      window.__qaClicks = 0;
      btn.addEventListener('click', () => { window.__qaClicks++; });
      const input = wrap.querySelector('input.tap-haptic-switch');
      if (input) input.checked = false;
      window.dispatchEvent(new Event('resize'));
      return { missing: false };
    }, id);
    ok(!info.missing, `iphone: #${id} exists and is wrapped`);
    await page.waitForTimeout(80);
    const geom = await page.evaluate((targetId) => {
      const btn = document.getElementById(targetId);
      const input = btn?.closest('.tap-haptic-wrap')?.querySelector('input.tap-haptic-switch');
      if (!btn || !input) return null;
      const br = btn.getBoundingClientRect();
      const ir = input.getBoundingClientRect();
      const cx = br.left + br.width / 2;
      const cy = br.top + br.height / 2;
      const top = document.elementFromPoint(cx, cy);
      return {
        br: { left: br.left, top: br.top, width: br.width, height: br.height },
        ir: { left: ir.left, top: ir.top, width: ir.width, height: ir.height },
        hidden: input.hasAttribute('hidden') || input.disabled,
        topIsInput: top === input,
        cx, cy,
      };
    }, id);
    ok(Boolean(geom), `iphone: #${id} geometry readable`);
    ok(!geom.hidden, `iphone: #${id} overlay is visible and enabled`);
    ok(
      Math.abs(geom.br.left - geom.ir.left) < 0.75 && Math.abs(geom.br.top - geom.ir.top) < 0.75 &&
        Math.abs(geom.br.width - geom.ir.width) < 0.75 && Math.abs(geom.br.height - geom.ir.height) < 0.75,
      `iphone: #${id} overlay exactly matches button rect`,
    );
    ok(geom.topIsInput, `iphone: #${id} overlay is the tap target at the button center`);

    await page.touchscreen.tap(geom.cx, geom.cy);
    await page.waitForTimeout(120);
    const after = await page.evaluate((targetId) => {
      const btn = document.getElementById(targetId);
      const input = btn?.closest('.tap-haptic-wrap')?.querySelector('input.tap-haptic-switch');
      return { clicks: window.__qaClicks, checked: input?.checked };
    }, id);
    ok(after.clicks === 1, `iphone: one tap on #${id} fires exactly one original click (got ${after.clicks})`);
    ok(after.checked === true, `iphone: one tap on #${id} toggles the switch once (got ${after.checked})`);
  }

  await context.close();

  // --- iPhone: a drag starting on the overlay scrolls instead of clicking ---
  {
    const { context: scrollContext, page: scrollPage } = await newPage(IPHONE_UA);
    await scrollPage.evaluate(() => {
      const btn = document.getElementById('btn-loot-again-one');
      const wrap = btn.closest('.tap-haptic-wrap');
      btn.hidden = false;
      btn.disabled = false;
      const host = document.createElement('div');
      host.id = 'qa-scroll-fixture';
      host.style.cssText = 'position:fixed;left:28px;top:140px;width:260px;height:320px;overflow-y:auto;touch-action:pan-y;z-index:99999;background:#111;';
      const spacerTop = document.createElement('div');
      spacerTop.style.height = '150px';
      const spacerBottom = document.createElement('div');
      spacerBottom.style.height = '900px';
      host.append(spacerTop, wrap, spacerBottom);
      document.body.appendChild(host);
      window.__qaClicks = 0;
      btn.addEventListener('click', () => { window.__qaClicks++; });
      const input = wrap.querySelector('input.tap-haptic-switch');
      if (input) input.checked = false;
      window.dispatchEvent(new Event('resize'));
    });
    await scrollPage.waitForTimeout(100);
    const dragStart = await scrollPage.evaluate(() => {
      const host = document.getElementById('qa-scroll-fixture');
      const btn = document.getElementById('btn-loot-again-one');
      const input = btn.closest('.tap-haptic-wrap').querySelector('input.tap-haptic-switch');
      const r = input.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, scrollTop: host.scrollTop };
    });
    const cdp = await scrollContext.newCDPSession(scrollPage);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: dragStart.x, y: dragStart.y, id: 1 }] });
    for (let i = 1; i <= 8; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: dragStart.x, y: dragStart.y - i * 14, id: 1 }] });
      await scrollPage.waitForTimeout(12);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await scrollPage.waitForTimeout(250);
    const dragEnd = await scrollPage.evaluate(() => {
      const host = document.getElementById('qa-scroll-fixture');
      const input = document.getElementById('btn-loot-again-one').closest('.tap-haptic-wrap').querySelector('input.tap-haptic-switch');
      return { scrollTop: host.scrollTop, clicks: window.__qaClicks, checked: input.checked };
    });
    ok(dragEnd.scrollTop > dragStart.scrollTop + 20, `iphone: drag on overlay scrolls (scrollTop ${dragStart.scrollTop} -> ${dragEnd.scrollTop})`);
    ok(dragEnd.clicks === 0, `iphone: drag on overlay does not fire the button (got ${dragEnd.clicks})`);
    ok(dragEnd.checked === false, `iphone: drag on overlay does not toggle the switch (got ${dragEnd.checked})`);
    await scrollContext.close();
  }

  // --- Android: original button kept, navigator.vibrate(8) on tap ---
  {
    const { context: androidContext, page: androidPage } = await newPage(ANDROID_UA, `window.__vibes = []; try { navigator.vibrate = (p) => { window.__vibes.push(p); return true; }; } catch {}`);
    const android = await androidPage.evaluate(() => ({
      wrapped: document.querySelectorAll('.tap-haptic-wrap').length,
      inputs: document.querySelectorAll('input.tap-haptic-switch').length,
      playParent: document.getElementById('btn-home-play')?.parentElement?.className,
    }));
    ok(android.wrapped === 0 && android.inputs === 0, 'android: no iPhone overlay is added');
    const play = await androidPage.evaluate(() => {
      const btn = document.getElementById('btn-home-play');
      window.__clicks = 0;
      btn.addEventListener('click', () => { window.__clicks++; });
      const r = btn.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    await androidPage.waitForTimeout(900);
    await androidPage.touchscreen.tap(play.x, play.y);
    await androidPage.waitForTimeout(120);
    const androidAfter = await androidPage.evaluate(() => ({ vibes: window.__vibes, clicks: window.__clicks }));
    ok(androidAfter.clicks === 1, `android: tap fires original button once (got ${androidAfter.clicks})`);
    ok(JSON.stringify(androidAfter.vibes) === '[8]', `android: tap calls navigator.vibrate(8) once (got ${JSON.stringify(androidAfter.vibes)})`);
    await androidContext.close();
  }

  // --- iPad: no Taptic Engine, no DOM change ---
  {
    const { context: ipadContext, page: ipadPage } = await newPage(IPAD_UA);
    const ipad = await ipadPage.evaluate(() => ({
      wrapped: document.querySelectorAll('.tap-haptic-wrap').length,
      inputs: document.querySelectorAll('input.tap-haptic-switch').length,
      playParentTag: document.getElementById('btn-home-play')?.parentElement?.tagName,
    }));
    ok(ipad.wrapped === 0 && ipad.inputs === 0, 'ipad: no wrapper or overlay is added');
    ok(ipad.playParentTag !== 'SPAN', 'ipad: original Play button parent is untouched');
    await ipadContext.close();
  }

  console.log(`ios-haptics browser checks passed (${checks} checks)`);
} finally {
  await browser.close();
  server.close();
}
