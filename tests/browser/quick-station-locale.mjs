#!/usr/bin/env node
/**
 * Browser proof for the Quick Match station HUD in EN and zh-Hans.
 * - English HUD uses only English station strings and has no Chinese characters.
 * - Chinese HUD still shows the Chinese station strings.
 * Run with FONTCONFIG_FILE set to the CJK font config:
 *   FONTCONFIG_FILE=/tmp/neon-fonts-cjk.conf node tests/browser/quick-station-locale.mjs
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
    try {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'neon-fonts-station-'));
      const conf = path.join(dir, 'fonts.conf');
      const cache = path.join(dir, 'cache');
      fs.mkdirSync(cache, { recursive: true });
      const cjkDir = '/tmp/neon-cjk-fonts';
      const extra = fs.existsSync(cjkDir) ? `<dir>${cjkDir}</dir>` : '';
      fs.writeFileSync(
        conf,
        `<?xml version="1.0"?>\n<!DOCTYPE fontconfig SYSTEM "fonts.dtd">\n<fontconfig><dir>${libRoot}/usr/share/fonts</dir>${extra}<cachedir>${cache}</cachedir><include ignore_missing="yes">${libRoot}/etc/fonts/conf.d</include></fontconfig>\n`,
      );
      env.FONTCONFIG_FILE = conf;
    } catch {}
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

const PORT = Number(process.env.QUICK_STATION_PORT || (await freePort()));
const base = `http://127.0.0.1:${PORT}`;
const vite = spawn(
  process.execPath,
  [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
  { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: libEnv() },
);
let viteLog = '';
vite.stdout.on('data', (d) => (viteLog += d.toString()));
vite.stderr.on('data', (d) => (viteLog += d.toString()));
for (let i = 0; i < 160; i++) {
  if (vite.exitCode !== null) throw new Error(`vite exited early:\n${viteLog}`);
  try {
    const res = await fetch(base + '/', { cache: 'no-store' });
    if (res.ok) break;
  } catch {}
  await new Promise((r) => setTimeout(r, 250));
}

const NOW = Date.UTC(2026, 11, 16, 10, 0, 0);
const SAVE = {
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
  ballSpeed: 100,
  ballSpeedAt: NOW,
  controls: 'drag',
  controlsAt: NOW,
  leftHanded: false,
  leftHandedAt: NOW,
  shake: 'full',
  shakeAt: NOW,
  reduceMotion: true,
  reduceMotionAt: NOW,
  haptics: false,
  hapticsAt: NOW,
  premiumPity: 0,
  premiumPityAt: NOW,
  onboarded: true,
  onboardedAt: NOW,
  badges: [],
  stats: { runs: 12, streak: 3, bestStreak: 4, lastPlayDate: '2026-12-16', matches: 2, wins: 1, sparksEarned: 10220 },
  badgeMigration: 1,
  updatedAt: NOW,
  calmPlay: false,
  calmPlayAt: NOW,
};

const initScript = (lang) => `(() => { try {
  localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
  localStorage.setItem('neonDodge.username', 'LiveQA616');
  if (!localStorage.getItem('neonDodge.save')) {
    const s = ${JSON.stringify(SAVE)};
    localStorage.setItem('neonDodge.save', JSON.stringify(s));
    localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
    localStorage.setItem('nd.tour.done', '1');
    localStorage.setItem('nd.tutDone', 'true');
    localStorage.setItem('nd.seenIntro', 'true');
    localStorage.setItem('nd.newsSeen', 'passD-1');
    localStorage.removeItem('neonDodge.leaderboard');
    localStorage.removeItem('neonDodge.blockedNames');
  }
} catch (e) {} })();`;

let checks = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  checks++;
}
function eq(a, b, msg) {
  assert.equal(a, b, `${msg} (got ${JSON.stringify(a)}, expected ${JSON.stringify(b)})`);
  checks++;
}

function makeMatch() {
  const now = Date.now();
  const player = (side, name) => ({
    side,
    name,
    score: 0,
    tMs: 0,
    final: 0,
    finished: 0,
    ready: true,
    rematch: false,
  });
  return {
    matchId: 'm_station',
    parentId: null,
    seed: 1234,
    target: 0,
    status: 'racing',
    startAt: now,
    endsAt: now + 60_000,
    deadlineAt: now + 75_000,
    finishedAt: null,
    you: player('a', 'LiveQA616'),
    opponent: player('b', 'BOB'),
    winner: null,
    reason: null,
    rematchClosed: false,
    room: false,
  };
}

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });

try {
  for (const lang of ['en', 'zh']) {
    const scope = `Quick HUD ${lang}`;
    const context = await browser.newContext({
      viewport: { width: 360, height: 640 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 1,
      locale: lang === 'zh' ? 'zh-CN' : 'en-US',
    });
    await context.addInitScript(initScript(lang));
    await context.route('**/api/**', async (route) => {
      const req = route.request();
      const u = new URL(req.url());
      const json = (status, body) =>
        route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ serverTime: Date.now(), ...body }) });
      if (u.pathname === '/api/quick/join' && req.method() === 'POST') {
        return json(200, { ok: true, searching: false, match: makeMatch() });
      }
      if ((u.pathname === '/api/quick/progress' || u.pathname === '/api/quick/result') && req.method() === 'POST') {
        return json(200, { ok: true, searching: false, match: makeMatch() });
      }
      if (u.pathname.startsWith('/api/quick/')) return json(200, { ok: true, searching: false, match: null });
      if (u.pathname.startsWith('/api/scores')) return json(200, { ok: true, rows: [], total: 0 });
      return json(200, { ok: true });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', (err) => errors.push(String(err)));
    try {
      await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
        timeout: 15000,
      });
      await page.locator('#btn-quick').click();
      await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'quick', { timeout: 10000 });
      await page.waitForFunction(
        () => {
          const tag = document.getElementById('quick-hud-tag');
          return document.getElementById('screen-quick')?.classList.contains('show') && !!tag && tag.textContent.trim().length > 0;
        },
        { timeout: 10000 },
      );
      await page.waitForTimeout(400);
      const hud = await page.evaluate(() => {
        const text = (id) => (document.getElementById(id)?.textContent ?? '').trim();
        return {
          htmlLang: document.documentElement.lang,
          tag: text('quick-hud-tag'),
          you: text('quick-hud-you'),
          rival: text('quick-hud-rival'),
          screenText: document.getElementById('screen-quick')?.innerText ?? '',
          debug: window.__neonDodge.debugState().quick,
        };
      });
      if (lang === 'en') {
        eq(hud.htmlLang, 'en', `${scope}: html lang is en`);
        eq(hud.tag, 'Quick Match', `${scope}: tag is English`);
        ok(hud.you.startsWith('You '), `${scope}: you label is English (${hud.you})`);
        ok(hud.rival.startsWith('Opponent '), `${scope}: rival label is English (${hud.rival})`);
        ok(!/[\u3400-\u9fff]/.test(hud.tag + ' ' + hud.you + ' ' + hud.rival), `${scope}: HUD has no Chinese characters`);
        ok(!/[\u3400-\u9fff]/.test(hud.screenText), `${scope}: visible Quick Match screen has no Chinese characters`);
      } else {
        eq(hud.htmlLang, 'zh-CN', `${scope}: html lang is zh-CN`);
        eq(hud.tag, '快速匹配', `${scope}: tag is Chinese`);
        ok(hud.you.startsWith('你 '), `${scope}: you label is Chinese (${hud.you})`);
        ok(hud.rival.startsWith('对手 '), `${scope}: rival label is Chinese (${hud.rival})`);
        ok(/[\u3400-\u9fff]/.test(hud.tag + ' ' + hud.you + ' ' + hud.rival), `${scope}: HUD shows Chinese text`);
      }
      ok(errors.length === 0, `${scope}: no page errors (${errors.join(' | ')})`);
      console.log(`PASS ${scope}: "${hud.tag}" | "${hud.you}" | "${hud.rival}"`);
    } finally {
      await context.close();
    }
  }
  console.log(`\nQUICK STATION LOCALE BROWSER PROOF: PASS (${checks} assertions)`);
} finally {
  await browser.close();
  vite.kill('SIGTERM');
}
