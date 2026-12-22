#!/usr/bin/env node
/**
 * Browser check for the support URL with no trailing path and no extension.
 * Opens /support, checks the support heading and confirms the game canvas is not loaded.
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-support-route.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-support-route');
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

const PORT = Number(process.env.SUPPORT_ROUTE_PORT || 3222);
const base = `http://127.0.0.1:${PORT}`;
const localVite = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
const viteBin = fs.existsSync(localVite) ? localVite : path.resolve(ROOT, '..', '..', 'node_modules', 'vite', 'bin', 'vite.js');
const server = spawn(
  process.execPath,
  [viteBin, '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
  { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: libEnv() },
);
let serverLog = '';
server.stdout.on('data', (d) => (serverLog += d.toString()));
server.stderr.on('data', (d) => (serverLog += d.toString()));
async function waitForServer() {
  for (let i = 0; i < 120; i++) {
    if (server.exitCode !== null) throw new Error(`vite dev server exited early:\n${serverLog}`);
    try {
      const res = await fetch(base + '/support', { cache: 'no-store' });
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`vite dev server did not start:\n${serverLog}`);
}
await waitForServer();

let checks = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  checks++;
}

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });

try {
  for (const urlPath of ['/support', '/support.html']) {
    for (const width of [343, 1024]) {
      const context = await browser.newContext({
        viewport: { width, height: width === 343 ? 740 : 768 },
        isMobile: width < 600,
        hasTouch: width < 600,
        deviceScaleFactor: 1,
      });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (err) => errors.push(String(err)));
      try {
        const response = await page.goto(base + urlPath, { waitUntil: 'domcontentloaded', timeout: 45_000 });
        ok(response?.status() === 200, `${urlPath} ${width}: HTTP 200`);
        const snap = await page.evaluate(() => {
          const h1 = document.querySelector('header h1');
          const game = document.querySelector('canvas#game');
          const board = document.getElementById('board');
          return {
            title: document.title,
            h1: h1 ? h1.innerText.replace(/\s+/g, ' ').trim() : '',
            hasGameCanvas: !!game,
            hasBoard: !!board,
            bodyHasSupportContent: document.body.innerText.includes('What the game is'),
            path: location.pathname,
          };
        });
        ok(snap.path === urlPath, `${urlPath} ${width}: browser stays on support URL`);
        ok(snap.title.includes('NEON DODGE — Support'), `${urlPath} ${width}: support title`);
        ok(snap.h1.includes('NEON DODGE Support'), `${urlPath} ${width}: support heading shows`);
        ok(!snap.hasGameCanvas, `${urlPath} ${width}: game canvas is not loaded`);
        ok(!snap.hasBoard, `${urlPath} ${width}: game shell is not loaded`);
        ok(snap.bodyHasSupportContent, `${urlPath} ${width}: support content shows`);
        ok(errors.length === 0, `${urlPath} ${width}: no page errors (${errors.join(' | ')})`);
      } finally {
        await context.close();
      }
    }
  }
  console.log(`SUPPORT ROUTE browser check: ${checks} assertions passed`);
} finally {
  await browser.close();
  server.kill();
}
