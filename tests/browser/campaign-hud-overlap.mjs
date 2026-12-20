#!/usr/bin/env node
/**
 * Campaign level strip vs score HUD browser check.
 * Measures #campaign-hud and the score HUD (.hud__score / .hud__bar) at
 * 100%, 115% and 150% text in English and Simplified Chinese on 375x667 and
 * 393x852. Fails on any overlap and keeps the 15 px gap under the HUD bar at
 * supported Large (115%) text.
 * Run: node tests/browser/campaign-hud-overlap.mjs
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-campaign-hud.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-campaign-hud');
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

const PORT = Number(process.env.CAMPAIGN_HUD_PORT || (await freePort()));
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

const NOW = Date.now();
function seed(lang) {
  return {
    v: 3,
    best: 12000,
    sparks: 5000,
    sparksAt: NOW,
    owned: ['ship-starhopper', 'ship-neon'],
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
    lang,
    langAt: NOW,
    premiumPity: 0,
    premiumPityAt: NOW,
    onboarded: true,
    onboardedAt: NOW,
    badges: [],
    stats: { runs: 12, streak: 3, bestStreak: 4, lastPlayDate: '2026-12-19', matches: 2, wins: 1, sparksEarned: 10220 },
    badgeMigration: 1,
    updatedAt: NOW,
    calmPlay: false,
    calmPlayAt: NOW,
    calmSofter: false,
    calmNoBg: false,
    calmSteady: false,
  };
}

const initScript = (lang) => `(() => { try {
  localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
  if (!localStorage.getItem('neonDodge.save')) {
    const s = ${JSON.stringify(seed(lang))};
    localStorage.setItem('neonDodge.save', JSON.stringify(s));
    localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
    localStorage.setItem('nd.tour.done', '1');
    localStorage.setItem('nd.tutDone', 'true');
    localStorage.setItem('nd.seenIntro', 'true');
    localStorage.setItem('nd.newsSeen', 'passD-1');
    localStorage.removeItem('neonDodge.username');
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

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });

async function openApp(width, height, lang) {
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
  });
  await context.addInitScript(initScript(lang));
  await context.route('**/api/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, rows: [], me: null }) });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15000,
  });
  return { context, page, errors };
}

const SCALES = [
  { pct: 100, size: 'm', force: null },
  { pct: 115, size: 'l', force: null },
  { pct: 150, size: 'l', force: 1.5 },
];

try {
  for (const { width, height } of [
    { width: 375, height: 667 },
    { width: 393, height: 852 },
  ]) {
    for (const lang of ['en', 'zh']) {
      for (const scale of SCALES) {
        const scope = `${width}x${height} ${lang} ${scale.pct}%`;
        const { context, page, errors } = await openApp(width, height, lang);
        try {
          await page.evaluate(
            ({ size, force }) => {
              document.documentElement.dataset.textSize = size;
              if (force) document.documentElement.style.setProperty('--text-scale', String(force));
              else document.documentElement.style.removeProperty('--text-scale');
            },
            { size: scale.size, force: scale.force },
          );
          await page.evaluate(() => window.__neonDodge.debugStartLevel(1));
          await page.waitForFunction(
            () =>
              window.__neonDodge.debugState().screen === 'playing' &&
              document.getElementById('app')?.classList.contains('is-campaign') &&
              !document.getElementById('campaign-hud')?.hidden,
            { timeout: 8000 },
          );
          await page.evaluate(
            () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 40)))),
          );
          const m = await page.evaluate(() => {
            const rect = (selector) => {
              const el = document.querySelector(selector);
              if (!el) return null;
              const r = el.getBoundingClientRect();
              return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height };
            };
            const score = document.getElementById('hud-score');
            const cs = getComputedStyle(document.getElementById('campaign-hud'));
            return {
              scale: cs.getPropertyValue('--text-scale').trim(),
              hudScore: rect('.hud__score'),
              hudBar: rect('.hud__bar'),
              hudLabel: document.querySelector('.hud__label')?.getBoundingClientRect().height ?? 0,
              hudValue: score?.getBoundingClientRect().height ?? 0,
              hudBest: document.getElementById('hud-best')?.getBoundingClientRect().height ?? 0,
              strip: rect('#campaign-hud'),
            };
          });
          const { hudScore, hudBar, strip } = m;
          ok(!!hudScore && !!strip, `${scope}: score HUD and campaign strip exist`);
          ok(strip.height > 0 && hudScore.height > 0, `${scope}: both boxes have height`);
          const overlapY = (a, b) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          const overlapX = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const overlapScore = overlapY(strip, hudScore) > 0.5 && overlapX(strip, hudScore) > 0.5;
          const overlapBar = overlapY(strip, hudBar) > 0.5 && overlapX(strip, hudBar) > 0.5;
          ok(
            !overlapScore,
            `${scope}: campaign strip does not overlap the score HUD (HUD bottom ${hudScore.bottom.toFixed(2)}, strip top ${strip.top.toFixed(2)})`,
          );
          ok(
            !overlapBar,
            `${scope}: campaign strip does not overlap the HUD bar (bar bottom ${hudBar.bottom.toFixed(2)}, strip top ${strip.top.toFixed(2)})`,
          );
          ok(
            strip.top >= hudScore.bottom - 0.01,
            `${scope}: campaign strip sits below the score HUD (gap ${(strip.top - hudScore.bottom).toFixed(2)} px)`,
          );
          const gap = strip.top - hudBar.bottom;
          if (scale.pct === 115) {
            ok(
              Math.abs(gap - 15) <= 0.51,
              `${scope}: 15 px gap under the HUD bar at supported Large text (gap ${gap.toFixed(2)} px)`,
            );
          }
          eq(errors.length, 0, `${scope}: no page errors (${errors.join('; ')})`);
          console.log(
            `PASS ${scope}: HUD ${hudScore.top.toFixed(1)}-${hudScore.bottom.toFixed(1)} (bars ${hudBar.bottom.toFixed(1)}), strip ${strip.top.toFixed(1)}-${strip.bottom.toFixed(1)}, gap ${gap.toFixed(2)} px`,
          );
        } finally {
          await context.close();
        }
      }
    }
  }
  console.log(`\nCAMPAIGN HUD OVERLAP BROWSER TEST: PASS (${checks} assertions)`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await Promise.race([browser.close().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 1000))]);
  vite.kill('SIGKILL');
  await new Promise((resolve) => setTimeout(resolve, 200));
  process.exit(process.exitCode ?? 0);
}
