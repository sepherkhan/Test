#!/usr/bin/env node
/**
 * Compatibility smoke for the old calm-tour browser entry.
 * The four-card tour is replaced by the PASS J item 5 three-card first-run guide;
 * full coverage now lives in tests/browser/first-run-refresh.mjs.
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
  const candidates = [path.join(ROOT, 'node_modules', 'playwright', 'index.mjs'), 'playwright'];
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-calm-tour-compat.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-calm-tour-compat');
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
const server = spawn(process.execPath, [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
  cwd: ROOT,
  stdio: ['ignore', 'pipe', 'pipe'],
  env: libEnv(),
});
for (let i = 0; i < 120; i++) {
  try {
    const res = await fetch(base + '/', { cache: 'no-store' });
    if (res.ok) break;
  } catch {}
  await new Promise((r) => setTimeout(r, 250));
}

let checks = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  checks++;
}
function eq(actual, expected, msg) {
  assert.equal(actual, expected, msg);
  checks++;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function openApp(browser, { width, height, lang, mode = 'fresh' }) {
  const context = await browser.newContext({ viewport: { width, height }, isMobile: width < 600, hasTouch: width < 600, deviceScaleFactor: 1 });
  await context.addInitScript(`(() => { try {
    localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
    if (localStorage.getItem('nd.newsSeen') === null) localStorage.setItem('nd.newsSeen', 'passD-1');
    if (${JSON.stringify(mode)} === 'old' && !localStorage.getItem('neonDodge.save')) {
      const s = { v: 3, best: 4321, onboarded: true, owned: ['ship-starhopper'], skin: 'ship-starhopper', theme: 'midnight', controls: 'drag', updatedAt: 1 };
      localStorage.setItem('neonDodge.save', JSON.stringify(s));
      localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
      localStorage.setItem('nd.seenIntro', 'true');
      localStorage.setItem('nd.tutDone', 'true');
    }
  } catch (e) {} })();`);
  await context.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith(base + '/api/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'offline' }) });
    if (url.startsWith(base)) return route.continue();
    return route.abort();
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__neonDodge && ['launch', 'menu'].includes(document.getElementById('app')?.dataset.state), null, { timeout: 15_000 });
  return { context, page, errors };
}

async function launchToGuide(page) {
  if ((await page.evaluate(() => document.getElementById('app')?.dataset.state)) === 'launch') {
    await page.locator('#btn-launch-start').click();
  }
  await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu' && window.__neonDodge.debugState().calmTour?.open === true, null, { timeout: 10_000 });
  await wait(120);
}

async function nextCard(page, step) {
  await page.locator('#btn-calm-tour-next').click();
  await page.waitForFunction((n) => document.getElementById('calm-tour-card')?.dataset.step === String(n), step, { timeout: 5_000 });
}

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });
try {
  {
    const { context, page, errors } = await openApp(browser, { width: 343, height: 740, lang: 'en' });
    await launchToGuide(page);
    eq(await page.locator('#calm-tour-title').textContent(), 'Move', 'fresh EN opens on Move');
    eq(await page.locator('#calm-tour-progress').textContent(), '1 of 3', 'fresh EN progress 1 of 3');
    eq(await page.locator('#btn-calm-tour-skip').isVisible(), true, 'Skip visible card 1');
    await nextCard(page, 2);
    eq(await page.locator('#calm-tour-title').textContent(), 'Calm Play', 'card 2 Calm Play');
    await nextCard(page, 3);
    eq(await page.locator('#calm-tour-title').textContent(), 'One-thumb', 'card 3 One-thumb');
    eq(await page.locator('#btn-calm-tour-next').textContent(), 'Start First Run', 'card 3 Start First Run');
    eq(await page.locator('#btn-calm-tour-skip').isVisible(), true, 'Skip visible card 3');
    await page.locator('#btn-calm-tour-skip').click();
    await page.waitForFunction(() => document.getElementById('calm-tour')?.hidden === true, null, { timeout: 5_000 });
    eq(await page.evaluate(() => localStorage.getItem('nd.tour.done')), 'true', 'Skip writes nd.tour.done=true');
    eq(await page.evaluate(() => window.__neonDodge.debugState().screen), 'menu', 'Skip stays Home');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__neonDodge && window.__neonDodge.debugState().screen === 'menu', null, { timeout: 15_000 });
    await wait(250);
    eq(await page.evaluate(() => document.getElementById('calm-tour')?.hidden), true, 'reload never shows guide again');
    eq(errors.length, 0, 'fresh EN no page errors');
    await context.close();
  }
  {
    const { context, page, errors } = await openApp(browser, { width: 1024, height: 768, lang: 'zh' });
    await launchToGuide(page);
    eq(await page.locator('#calm-tour-title').textContent(), '移动', 'fresh zh opens on 移动');
    eq(await page.locator('#calm-tour-progress').textContent(), '1/3', 'fresh zh progress 1/3');
    eq(await page.locator('#btn-calm-tour-skip').textContent(), '跳过', 'fresh zh Skip');
    await nextCard(page, 2);
    await nextCard(page, 3);
    eq(await page.locator('#calm-tour-title').textContent(), '单手玩', 'zh card 3');
    eq(await page.locator('#btn-calm-tour-next').textContent(), '开始第一局', 'zh Start First Run');
    await page.locator('#btn-calm-tour-next').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'playing', null, { timeout: 10_000 });
    eq(await page.evaluate(() => window.__neonDodge.debugState().level), 1, 'zh Start starts level 1');
    eq(await page.evaluate(() => localStorage.getItem('nd.tour.done')), 'true', 'zh Start writes flag');
    eq(errors.length, 0, 'fresh zh no page errors');
    await context.close();
  }
  {
    const { context, page, errors } = await openApp(browser, { width: 343, height: 740, lang: 'en', mode: 'old' });
    await page.waitForFunction(() => !!window.__neonDodge && window.__neonDodge.debugState().screen === 'menu', null, { timeout: 15_000 });
    await wait(250);
    eq(await page.evaluate(() => window.__neonDodge.debugState().calmTour.open), false, 'old save does not show guide');
    eq(await page.evaluate(() => document.getElementById('calm-tour')?.hidden), true, 'old save guide hidden');
    eq(await page.evaluate(() => localStorage.getItem('nd.tour.done')), null, 'old save no flag written');
    eq(errors.length, 0, 'old save no page errors');
    await context.close();
  }
} finally {
  await browser.close();
  server.kill('SIGTERM');
  await wait(250);
}
console.log(`PASS J calm-tour compatibility smoke passed: ${checks}`);
