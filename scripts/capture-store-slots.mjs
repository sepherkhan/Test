#!/usr/bin/env node
/**
 * Capture App Store re-shoot screenshots for slots 1-10 (phone + iPad).
 *
 * Method follows store/screenshots-final/SHOT-LIST.md (build 4b39eed):
 * - Serve the built release dist locally over HTTP.
 * - Route /api/* through the real hosting/worker.js with an in-memory D1 seed.
 * - Capture with Playwright Chromium at the two App Store sizes.
 * - Use a fresh seeded English test save for every PNG.
 *
 * Output files match the current set naming (one phone and one iPad PNG per slot):
 *   slot-01-phone.png ... slot-10-phone.png
 *   slot-01-ipad.png  ... slot-10-ipad.png
 *
 * The script writes to store/screenshots-next by default. Pass --out <dir> to
 * pick another folder (for example --out store/screenshots-final).
 *
 * Run:
 *   npm run build
 *   node scripts/capture-store-slots.mjs
 *   node scripts/capture-store-slots.mjs --out <dir> [--dist <dir>] [--port 4305]
 */

import { chromium } from 'playwright';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';
import worker from '../hosting/worker.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_OUT = path.join(ROOT, 'store', 'screenshots-next');
const FINAL_DIR = path.join(ROOT, 'store', 'screenshots-final');
const SLOTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

const DEVICES = [
  {
    name: 'phone',
    label: 'iPhone 6.9-inch',
    viewport: { width: 440, height: 956 },
    deviceScaleFactor: 3,
    expected: { width: 1320, height: 2868 },
    isPad: false,
  },
  {
    name: 'ipad',
    label: 'iPad 13-inch',
    viewport: { width: 1024, height: 1366 },
    deviceScaleFactor: 2,
    expected: { width: 2048, height: 2732 },
    isPad: true,
  },
];

// Current 41 crate ids. Marking all of them seen removes every NEW pill.
const CRATE_IDS = [
  'spaceship',
  'animal',
  'alien',
  'car',
  'christmas',
  'sports',
  'food',
  'music',
  'fantasy',
  'robot',
  'ocean',
  'dinosaur',
  'pickleball',
  'garden',
  'weather',
  'toybox',
  'school',
  'camping',
  'cinema',
  'ninja',
  'clinic',
  'detective',
  'deep_sea',
  'big_top',
  'robot_lab',
  'pirate_crew',
  'frost',
  'dino_park',
  'bloom',
  'ghosts',
  'spellbook',
  'volcano',
  'arcade',
  'desert',
  'knight',
  'jungle',
  'clock_tower',
  'dream',
  'puzzle',
  'night_market',
  'fireworks',
];

// All 16 legacy achievements are pre-seeded in the campaign save so Spark Saver
// (hold 500 SPARKS) does not unlock on boot and pay an extra +20 SPARKS.
const ACHIEVEMENT_IDS = [
  'first_light',
  'clean_exit',
  'campaign_10',
  'halfway',
  'gauntlet_runner',
  'redline',
  'stars_30',
  'stars_60',
  'perfect_10',
  'no_shield',
  'star_hunter',
  'bombardier',
  'ghost_walker',
  'marathon',
  'redline_diver',
  'shard_saver',
];

const EXPECTED_ODDS_TITLE = 'Crate odds';
const EXPECTED_ODDS_LINE =
  'These odds are fixed. They are the same for every player, and they show before every crate you open.';
const EXPECTED_ODDS_ROWS = [
  ['Common', '49.9%', '1 in 2.004', 'DUPLICATE +5'],
  ['Uncommon', '30%', '1 in 3.333', 'DUPLICATE +10'],
  ['Rare', '15%', '1 in 6.667', 'DUPLICATE +20'],
  ['Epic', '5%', '1 in 20', 'DUPLICATE +40'],
  ['Secret', '0.1%', '1 in 1,000', 'DUPLICATE +50'],
];
const EXPECTED_RARITY_CHIPS = ['All', 'Common', 'Uncommon', 'Rare', 'Epic', 'Secret'];
const EXPECTED_COLLECTION_SKINS = ['Magma Lamp', 'Ash Puff', 'Steam Vent', 'Fire Gem', 'Rock Heap'];
const EXPECTED_DUEL_LEGEND = [
  'Shield Blocks all hits for 8 s.',
  'Blink Skips up to 2 hazards for 6 s.',
  'Slow Time Hazards slow to 0.75 speed for 3 s after 70 ms.',
  'Surge Score gain x1.5 for 2.5 s.',
];
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const PLACEHOLDER = /\{\{\s*[A-Z0-9_]+\s*\}\}|CONTACT_EMAIL|GOVERNING_LAW/;
const CJK = /[\u3400-\u9fff]/;

function parseArgs(argv) {
  const opts = { out: DEFAULT_OUT, dist: path.join(ROOT, 'dist'), port: 4305, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--out') opts.out = path.resolve(process.cwd(), argv[++i] ?? '');
    else if (arg === '--dist') opts.dist = path.resolve(process.cwd(), argv[++i] ?? '');
    else if (arg === '--port') opts.port = Number(argv[++i]);
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!Number.isInteger(opts.port) || opts.port < 0 || opts.port > 65535) {
    throw new Error(`Invalid port: ${opts.port}`);
  }
  return opts;
}

function printHelp() {
  console.log(`Usage: node scripts/capture-store-slots.mjs [options]

Options:
  --out <dir>   Output folder (default: ${path.relative(ROOT, DEFAULT_OUT)})
  --dist <dir>  Built release dist folder (default: dist)
  --port <n>    Local HTTP port (default: 4305; uses a free port if busy)
  --help        Show this help
`);
}

function makeSave() {
  const now = Date.now();
  const newSeen = Object.fromEntries(CRATE_IDS.map((id) => [id, true]));
  return {
    v: 3,
    best: 55,
    bestSteady: 0,
    sparks: 5020,
    sparksAt: now,
    dupRefundTotal: 0,
    dupCount: 0,
    owned: ['ship-starhopper'],
    skin: 'ship-starhopper',
    skinAt: now,
    theme: 'midnight',
    themeAt: now,
    daily: [],
    dailyHub: {
      claims: [],
      streak: 0,
      lastStreakDate: '',
      activity: { level: '', crate: '', quick: '' },
    },
    sound: false,
    soundAt: now,
    music: false,
    musicAt: now,
    volume: 70,
    volumeAt: now,
    ballSpeed: 100,
    ballSpeedAt: now,
    controls: 'drag',
    controlsAt: now,
    leftHanded: false,
    leftHandedAt: now,
    shake: 'full',
    shakeAt: now,
    reduceMotion: false,
    reduceMotionAt: now,
    haptics: false,
    hapticsAt: now,
    lang: 'en',
    langAt: now,
    calmPlay: false,
    calmPlayAt: now,
    premiumPity: 0,
    premiumPityAt: now,
    onboarded: true,
    onboardedAt: now,
    newSeen,
    badges: [],
    badgePaid: {},
    achPaid: {},
    stats: {
      runs: 0,
      streak: 0,
      bestStreak: 0,
      lastPlayDate: '',
      matches: 0,
      wins: 0,
      sparksEarned: 0,
    },
    badgeMigration: 1,
    badgeAchBackfill: 1,
    badgeWave3Backfill: 1,
    badgeWave4Backfill: 1,
    updatedAt: now,
  };
}

function makeCampaign() {
  const now = Date.now();
  const date = new Date(now).toISOString().slice(0, 10);
  const levels = {};
  for (let level = 1; level <= 6; level++) {
    levels[String(level)] = { cleared: true, stars: 3, best: 1000 + level * 100 };
  }
  const achievements = Object.fromEntries(
    ACHIEVEMENT_IDS.map((id, index) => [id, { at: now - 100000 + index * 1000, date }]),
  );
  return { version: 1, levels, unlockedCosmetics: [], achievements, daily: [] };
}

function initScript(save, campaign, username = 'TESTPILOT') {
  const nameJson = JSON.stringify(username);
  return `(() => { try {
    localStorage.clear();
    localStorage.setItem('nd.lang', 'en');
    localStorage.setItem('neonDodge.username', ${nameJson});
    localStorage.setItem('nd.name', ${nameJson});
    localStorage.setItem('neonDodge.best', String(${save.best}));
    const s = ${JSON.stringify(save)};
    localStorage.setItem('neonDodge.save', JSON.stringify(s));
    localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
    const c = ${JSON.stringify(campaign)};
    localStorage.setItem('neonDodge.campaign', JSON.stringify(c));
    localStorage.setItem('neonDodge.campaign.backup', JSON.stringify(c));
    localStorage.removeItem('neonDodge.campaign.unreadable');
    localStorage.setItem('nd.newsSeen', 'passD-1');
    localStorage.setItem('nd.seenIntro', 'true');
    localStorage.setItem('nd.tutDone', 'true');
    localStorage.setItem('nd.tour.done', '1');
    localStorage.setItem('nd.controlMode', 'touch');
    localStorage.setItem('nd.bk.done', '1');
    localStorage.setItem('nd.bk.off', '1');
    localStorage.removeItem('neonDodge.leaderboard');
    localStorage.removeItem('neonDodge.blockedNames');
    localStorage.removeItem('neonDodge.lastSubmit');
    localStorage.removeItem('neonDodge.seasonReset');
    localStorage.removeItem('nd.st.cratePaid');
    localStorage.removeItem('nd.st.cratePaidMigrated');
  } catch {}
})();`;
}

// Minimal D1 adapter used by the Worker tests: real SQLite in memory.
class FakeStatement {
  constructor(db, sql, params = []) {
    this.db = db;
    this.sql = sql;
    this.params = params;
  }

  bind(...params) {
    return new FakeStatement(this.db, this.sql, params);
  }

  async first(column) {
    const row = this.db.prepare(this.sql).get(...this.params);
    if (!row) return null;
    if (column) return row[column] ?? null;
    return row;
  }

  async all() {
    return { results: this.db.prepare(this.sql).all(...this.params), success: true };
  }

  async run() {
    const info = this.db.prepare(this.sql).run(...this.params);
    return {
      success: true,
      meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) },
    };
  }
}

class FakeD1 {
  constructor(db = new DatabaseSync(':memory:')) {
    this.db = db;
  }

  prepare(sql) {
    return new FakeStatement(this.db, sql);
  }

  async batch(statements) {
    const out = [];
    this.db.exec('BEGIN');
    try {
      for (const statement of statements) {
        const info = this.db.prepare(statement.sql).run(...statement.params);
        out.push({
          success: true,
          meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) },
        });
      }
      this.db.exec('COMMIT');
      return out;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
}

async function seedWorker() {
  const fake = new FakeD1();
  const env = {
    DB: fake,
    ASSETS: { async fetch() { return new Response('Not found', { status: 404 }); } },
  };

  // First request creates the Worker schema on the in-memory D1.
  const warmup = await worker.fetch(new Request('http://127.0.0.1/api/scores?period=all'), env);
  if (!warmup.ok) throw new Error(`Worker schema warmup failed: HTTP ${warmup.status}`);

  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  const db = fake.db;
  db.exec('DELETE FROM scores');
  const insert = db.prepare(
    'INSERT INTO scores (name, score, mode, created_at, day, verified, steady) VALUES (?, ?, ?, ?, ?, 1, ?)',
  );
  // Both rows are verified Steady Field runs. The old set used the same names
  // and scores; mode is campaign because Steady Field is a Campaign rule.
  insert.run('TESTPILOT', 55, 'campaign', now - 1000, day, 1);
  insert.run('RIVAL01', 24, 'campaign', now - 2000, day, 1);

  return env;
}

function listen(server, preferredPort) {
  return new Promise((resolve, reject) => {
    const attempt = (port) => {
      const onError = (err) => {
        server.removeListener('listening', onListening);
        if (err && err.code === 'EADDRINUSE' && port !== 0) attempt(0);
        else reject(err);
      };
      const onListening = () => {
        server.removeListener('error', onError);
        resolve(server.address().port);
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(port, '127.0.0.1');
    };
    attempt(preferredPort);
  });
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
};

async function startServer(dist, workerEnv, preferredPort) {
  const distRoot = path.resolve(dist);
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
        let body;
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          const chunks = [];
          for await (const chunk of req) chunks.push(chunk);
          body = Buffer.concat(chunks);
        }
        const request = new Request(url.href, {
          method: req.method,
          headers: req.headers,
          ...(body && body.length > 0 ? { body } : {}),
        });
        const response = await worker.fetch(request, workerEnv);
        res.writeHead(response.status, Object.fromEntries(response.headers.entries()));
        res.end(Buffer.from(await response.arrayBuffer()));
        return;
      }

      let pathname = decodeURIComponent(url.pathname);
      if (pathname === '/') pathname = '/index.html';
      let file = path.resolve(distRoot, `.${pathname}`);
      if (file !== distRoot && !file.startsWith(distRoot + path.sep)) {
        res.writeHead(403, { 'content-type': 'text/plain' });
        res.end('Forbidden');
        return;
      }
      if (!existsSync(file) || statSync(file).isDirectory()) {
        if (!path.extname(pathname)) file = path.join(distRoot, 'index.html');
        else {
          res.writeHead(404, { 'content-type': 'text/plain' });
          res.end('Not found');
          return;
        }
      }
      const data = readFileSync(file);
      res.writeHead(200, {
        'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'cache-control': 'no-store',
      });
      res.end(data);
    } catch (error) {
      res.writeHead(500, { 'content-type': 'text/plain' });
      res.end(`Server error: ${error?.message || error}`);
    }
  });
  const port = await listen(server, preferredPort);
  return { server, port, distRoot };
}

function libEnv() {
  const env = { ...process.env };
  const libRoot = '/tmp/neon-libs';
  const libDir = path.join(libRoot, 'usr', 'lib', 'x86_64-linux-gnu');
  if (!env.LD_LIBRARY_PATH && existsSync(path.join(libDir, 'libglib-2.0.so.0'))) {
    env.LD_LIBRARY_PATH = [libDir, path.join(libRoot, 'lib', 'x86_64-linux-gnu')].join(':');
  }
  if (!env.FONTCONFIG_FILE && existsSync(path.join(libRoot, 'usr', 'share', 'fonts'))) {
    const conf = path.join(os.tmpdir(), 'neon-fonts-store-shots.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-store-shots');
    try {
      mkdirSync(cache, { recursive: true });
      const xml = `<?xml version="1.0"?>\n<!DOCTYPE fontconfig SYSTEM "fonts.dtd">\n<fontconfig><dir>${libRoot}/usr/share/fonts</dir><cachedir>${cache}</cachedir><include ignore_missing="yes">${libRoot}/etc/fonts/conf.d</include></fontconfig>\n`;
      // Write a per-user config so parallel accounts never touch the same file.
      const userConf = `${conf}.${process.pid}`;
      writeFileSync(userConf, xml);
      env.FONTCONFIG_FILE = userConf;
    } catch {}
  }
  return env;
}

function pngSize(file) {
  const data = readFileSync(file);
  if (data.length < 24 || data.toString('ascii', 1, 4) !== 'PNG') return null;
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function waitForScreen(page, state, selector) {
  await page.waitForFunction(
    ({ state, selector }) => {
      const app = document.getElementById('app');
      const el = document.querySelector(selector);
      return app?.dataset.state === state && el?.classList.contains('show');
    },
    { state, selector },
    { timeout: 15000 },
  );
}

async function settle(page) {
  await page.evaluate(() => (document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()));
  await page.waitForTimeout(350);
}

async function checkCommon(page, label) {
  const info = await page.evaluate(() => {
    const text = document.body.innerText || '';
    const visible = (el) => {
      if (!el) return false;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0';
    };
    const devSelectors = ['#dev-panel', '.dev-panel', '#debug-panel', '.debug-panel', '#devtools', '[data-dev-panel]'];
    const devVisible = devSelectors.some((sel) => Array.from(document.querySelectorAll(sel)).some(visible));
    const toastSelectors = ['#achievement-toasts', '.ach-toast', '#levels-toast', '#bg-toast'];
    const toastVisible = toastSelectors.some((sel) =>
      Array.from(document.querySelectorAll(sel)).some(visible),
    );
    return {
      text,
      devVisible,
      debugHook: typeof window.__neonDodge !== 'undefined',
      toastVisible,
      lang: document.documentElement.lang,
    };
  });
  assert(!PLACEHOLDER.test(info.text), `${label}: visible text contains a legal placeholder`);
  assert(!CJK.test(info.text), `${label}: visible text contains Chinese characters in the English set`);
  assert(!info.devVisible, `${label}: a dev/debug panel is visible`);
  assert(!info.toastVisible, `${label}: a toast is visible`);
  return info;
}

async function checkFraming(page, label, slot) {
  const report = await page.evaluate(
    ({ slot }) => {
      const rootBySlot = {
        1: '#screen-menu',
        2: '#app',
        3: '#screen-levels',
        4: '#screen-quick',
        5: '#screen-duel',
        6: '#screen-loot',
        7: '#screen-loot',
        8: '#screen-collection',
        9: '#screen-loot',
        10: '#screen-board',
      };
      const rootSelector = rootBySlot[slot] || '#screen-loot';
      const root = document.querySelector(rootSelector);
      if (!root) return { violations: [`${rootSelector} missing`], scrollbars: [] };
      const violations = [];
      const scrollbars = [];
      const tol = 0.75;
      const desc = (el) => {
        const own = (el.id ? `#${el.id}` : '') + (el.classList.length ? `.${[...el.classList].join('.')}` : '');
        const text = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40);
        return `${own || el.tagName.toLowerCase()}${text ? ` \"${text}\"` : ''}`;
      };
      const visible = (el) => {
        if (!el || el.closest('[hidden]') || el.closest('.sr-only')) return false;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
        return el.getClientRects().length > 0;
      };

      // Visible scrollbars only: width difference after borders, or root viewport difference.
      const de = document.documentElement;
      if (window.innerWidth - de.clientWidth > 1 || window.innerHeight - de.clientHeight > 1) {
        scrollbars.push(`page scrollbar (viewport ${window.innerWidth}x${window.innerHeight}, client ${de.clientWidth}x${de.clientHeight})`);
      }
      for (const el of [de, document.body, ...root.querySelectorAll('*')]) {
        if (!el || !visible(el)) continue;
        const cs = getComputedStyle(el);
        const bwL = parseFloat(cs.borderLeftWidth) || 0;
        const bwR = parseFloat(cs.borderRightWidth) || 0;
        const bwT = parseFloat(cs.borderTopWidth) || 0;
        const bwB = parseFloat(cs.borderBottomWidth) || 0;
        const sbV = el.offsetWidth - el.clientWidth - bwL - bwR;
        const sbH = el.offsetHeight - el.clientHeight - bwT - bwB;
        const canV = el.scrollHeight > el.clientHeight + 1;
        const canH = el.scrollWidth > el.clientWidth + 1;
        if ((['auto', 'scroll'].includes(cs.overflowY) && canV && sbV > 1) ||
            (['auto', 'scroll'].includes(cs.overflowX) && canH && sbH > 1)) {
          scrollbars.push(desc(el));
        }
      }

      const viewport = { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight, name: 'viewport' };
      const clipsFor = (el) => {
        const clips = [viewport];
        let p = el.parentElement;
        let order = 0;
        while (p && p !== document.documentElement) {
          const cs = getComputedStyle(p);
          const clipsX = ['hidden', 'auto', 'scroll', 'clip'].includes(cs.overflowX);
          const clipsY = ['hidden', 'auto', 'scroll', 'clip'].includes(cs.overflowY);
          if (clipsX || clipsY) {
            const r = p.getBoundingClientRect();
            clips.push({
              left: clipsX ? r.left : -1e9,
              right: clipsX ? r.right : 1e9,
              top: clipsY ? r.top : -1e9,
              bottom: clipsY ? r.bottom : 1e9,
              name: p.id ? `#${p.id}` : desc(p),
            });
          }
          p = p.parentElement;
          order++;
        }
        return clips;
      };
      const clippedRect = (rect, clips) => {
        let left = rect.left;
        let top = rect.top;
        let right = rect.right;
        let bottom = rect.bottom;
        for (const c of clips) {
          left = Math.max(left, c.left);
          top = Math.max(top, c.top);
          right = Math.min(right, c.right);
          bottom = Math.min(bottom, c.bottom);
        }
        if (right - left <= 0.5 || bottom - top <= 0.5) return null;
        return { left, top, right, bottom };
      };
      const checkRect = (rect, target, kind) => {
        if (!rect || rect.width < 0.5 || rect.height < 0.5) return;
        const clips = clipsFor(elForRect);
        const outsideAll = clips.some(
          (c) =>
            rect.right <= c.left + 0.5 ||
            rect.left >= c.right - 0.5 ||
            rect.bottom <= c.top + 0.5 ||
            rect.top >= c.bottom - 0.5,
        );
        if (outsideAll) return;
        for (const c of clips) {
          if (
            rect.left < c.left - tol ||
            rect.right > c.right + tol ||
            rect.top < c.top - tol ||
            rect.bottom > c.bottom + tol
          ) {
            violations.push(
              `${kind} ${target} cut by ${c.name}: [${rect.left.toFixed(1)}, ${rect.top.toFixed(1)}, ${rect.right.toFixed(1)}, ${rect.bottom.toFixed(1)}] vs [${c.left.toFixed(1)}, ${c.top.toFixed(1)}, ${c.right.toFixed(1)}, ${c.bottom.toFixed(1)}]`,
            );
            return;
          }
        }
        const shown = clippedRect(rect, clips);
        if (!shown) return;
        for (const b of buttons) {
          if (b.el === elForRect || b.el.contains(elForRect) || elForRect.contains(b.el)) continue;
          if (elForRect.tagName === 'BUTTON' && b.el.tagName === 'BUTTON') continue;
          const overlapX = Math.min(shown.right, b.rect.right) - Math.max(shown.left, b.rect.left);
          const overlapY = Math.min(shown.bottom, b.rect.bottom) - Math.max(shown.top, b.rect.top);
          if (overlapX > 0.5 && overlapY > 0.5) {
            violations.push(
              `${kind} ${target} cut by button ${b.name}: [${shown.left.toFixed(1)}, ${shown.top.toFixed(1)}, ${shown.right.toFixed(1)}, ${shown.bottom.toFixed(1)}] vs [${b.rect.left.toFixed(1)}, ${b.rect.top.toFixed(1)}, ${b.rect.right.toFixed(1)}, ${b.rect.bottom.toFixed(1)}]`,
            );
            return;
          }
        }
      };

      const all = [...root.querySelectorAll('*')];
      const buttons = all
        .filter((el) => el.tagName === 'BUTTON' && visible(el))
        .map((el) => {
          const clipped = clippedRect(el.getBoundingClientRect(), clipsFor(el));
          return clipped ? { el, rect: clipped, name: desc(el) } : null;
        })
        .filter(Boolean);

      let elForRect = null;
      const seen = new Set();
      for (const el of all) {
        if (!visible(el)) continue;
        const isButton = el.tagName === 'BUTTON';
        const isKey =
          isButton ||
          el.matches(
            '.shop-tile, .col-tile, .shop-group-header, .loot-odds-row, .board-row, .shop-filter, .col-chip, .board-tab, ' +
              '.level-tile, .level-cell, .lv-chapter__header, .levels-title, .levels-summary, .level-mastery-card, ' +
              '.loot-reveal-card, .loot-reveal__tier, .loot-reveal__name, .loot-reveal__note, .loot-reveal__near, ' +
              '.loot-reveal__actions, .duel-lobby__content, .duel-lobby__legend, .duel-legend-row, .duel-slot, ' +
              '.duel-wait-code, .duel-wait-code__cell, .quick-hud, .quick-hud__tag, .quick-hud__you, ' +
              '.quick-hud__timer, .quick-hud__rival, .campaign-hud, .hud__bar, .pad-btn, .quick-panel, ' +
              '.quick-names, .quick-actions, .a11y-visual',
          );
        const ownText = [...el.childNodes]
          .filter((n) => n.nodeType === 3 && n.textContent.trim())
          .map((n) => n.textContent.trim())
          .join(' ');
        if (!isKey && !ownText) continue;
        elForRect = el;
        const rect = el.getBoundingClientRect();
        if (isKey) {
          const key = `el|${el.tagName}|${ownText}|${rect.left.toFixed(1)}|${rect.top.toFixed(1)}|${rect.right.toFixed(1)}|${rect.bottom.toFixed(1)}`;
          if (!seen.has(key)) {
            seen.add(key);
            checkRect(rect, desc(el), 'element');
          }
        }
        if (ownText) {
          for (const node of el.childNodes) {
            if (node.nodeType !== 3 || !node.textContent.trim()) continue;
            const range = document.createRange();
            range.selectNodeContents(node);
            const tr = range.getBoundingClientRect();
            const text = node.textContent.replace(/\s+/g, ' ').trim().slice(0, 40);
            checkRect(tr, `text \"${text}\" in ${desc(el)}`, 'text');
          }
        }
      }
      return { violations, scrollbars };
    },
    { slot },
  );
  assert(report.scrollbars.length === 0, `${label}: scrollbar visible: ${report.scrollbars.join(' | ')}`);
  assert(report.violations.length === 0, `${label}: cut element/label: ${report.violations.join(' | ')}`);
  return report;
}

async function frameSlot6Grid(page, device) {
  const framing = await page.evaluate((isPad) => {
    const scroll = document.getElementById('shop-grid-scroll');
    const grid = document.getElementById('shop-grid');
    if (!scroll || !grid) throw new Error('slot 6: shop grid is missing');
    scroll.scrollTop = 0;
    const sr = scroll.getBoundingClientRect();
    const rows = [];
    for (const el of grid.children) {
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      const top = r.top - sr.top;
      const bottom = r.bottom - sr.top;
      const last = rows[rows.length - 1];
      if (last && Math.abs(last.top - top) < 0.5 && Math.abs(last.bottom - bottom) < 0.5) continue;
      rows.push({
        top,
        bottom,
        header: el.classList.contains('shop-group-header'),
        label: el.classList.contains('shop-group-header') ? (el.textContent || '').trim() : '',
      });
    }
    if (rows.length === 0) throw new Error('slot 6: shop grid has no rows');
    const H = scroll.clientHeight;
    const lastEnd = rows[rows.length - 1].bottom;
    const round = (n) => Math.round(n * 100) / 100;

    if (!isPad) {
      // Top view: add a capture-only top padding so the last whole row ends a few
      // pixels above the scroll edge and the next row stays fully hidden.
      let pick = null;
      for (let i = 0; i < rows.length - 1; i++) {
        const end = rows[i].bottom;
        const next = rows[i + 1].top;
        if (end >= H || next <= end) continue;
        const minT = H - next;
        const maxT = H - end - 4;
        const T = Math.round(minT + 4);
        if (T > 0 && T <= maxT && T >= 8) {
          if (!pick || T < pick.padding) {
            pick = { mode: 'top', padding: T, edge: 'padding-top', anchor: null };
          }
        }
      }
      if (!pick) throw new Error('slot 6 phone: no clean whole-row stop found');
      const style = document.createElement('style');
      style.id = 'capture-slot6-frame';
      style.textContent = `#shop-grid { padding-top: ${pick.padding}px !important; }`;
      document.head.appendChild(style);
      scroll.scrollTop = 0;
      return { ...pick, H: round(H), lastEnd: round(lastEnd) };
    }

    // End view: add a capture-only bottom padding so the max scroll stops at the
    // LIVE CRATES header and all live rows end above a clean bottom margin.
    let pick = null;
    const candidates = [
      ...rows.filter((r) => r.header && /LIVE CRATES/i.test(r.label)),
      ...rows,
    ];
    for (const row of candidates) {
      const padding = H - (lastEnd - row.top);
      if (padding >= 24 && padding <= H) {
        pick = {
          mode: 'end',
          padding: Math.round(padding),
          edge: 'padding-bottom',
          anchor: row.label || (row.header ? 'header' : 'row'),
        };
        break;
      }
    }
    if (!pick) throw new Error('slot 6 iPad: no clean whole-row stop found');
    const style = document.createElement('style');
    style.id = 'capture-slot6-frame';
    style.textContent = `#shop-grid { padding-bottom: ${pick.padding}px !important; }`;
    document.head.appendChild(style);
    scroll.scrollTop = scroll.scrollHeight;
    return { ...pick, H: round(H), lastEnd: round(lastEnd) };
  }, device.isPad);
  await page.waitForTimeout(50);
  return framing;
}

async function frameSlot3Chapters(page) {
  const framing = await page.evaluate(() => {
    const sc = document.getElementById('levels-scroll');
    const chapters = document.getElementById('level-grid');
    if (!sc || !chapters) throw new Error('slot 3: campaign list is missing');
    sc.scrollTop = 0;
    const sr = sc.getBoundingClientRect();
    const rows = [];
    for (const el of chapters.querySelectorAll('.lv-chapter__header, .level-cell')) {
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      const top = r.top - sr.top;
      const bottom = r.bottom - sr.top;
      const last = rows[rows.length - 1];
      if (last && Math.abs(last.top - top) < 0.5 && Math.abs(last.bottom - bottom) < 0.5) continue;
      rows.push({ top, bottom });
    }
    if (rows.length === 0) throw new Error('slot 3: campaign list has no rows');
    const H = sc.clientHeight;
    let pick = null;
    for (let i = 0; i < rows.length - 1; i++) {
      const end = rows[i].bottom;
      const next = rows[i + 1].top;
      if (end >= H || next <= end) continue;
      const minT = H - next;
      const maxT = H - end - 4;
      const T = Math.ceil(minT) + 4;
      if (T >= 8 && T <= maxT && (!pick || T < pick.padding)) {
        pick = { padding: T };
      }
    }
    if (!pick) throw new Error('slot 3: no clean whole-row stop found');
    const style = document.createElement('style');
    style.id = 'capture-slot3-frame';
    style.textContent = `.levels-chapters { padding-top: ${pick.padding}px !important; }`;
    document.head.appendChild(style);
    sc.scrollTop = 0;
    const round = (n) => Math.round(n * 100) / 100;
    return {
      mode: 'top',
      padding: pick.padding,
      edge: 'padding-top',
      H: round(H),
      maxScroll: round(sc.scrollHeight - sc.clientHeight),
    };
  });
  await page.waitForTimeout(50);
  return framing;
}

async function prepareSlot1(page) {
  await page.waitForFunction(() => document.getElementById('screen-menu')?.classList.contains('show'), null, {
    timeout: 15000,
  });
  await settle(page);
  const state = await page.evaluate(() => {
    const visible = (el) => {
      if (!el || el.closest('[hidden]')) return false;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return (
        r.width > 0 &&
        r.height > 0 &&
        cs.display !== 'none' &&
        cs.visibility !== 'hidden' &&
        cs.opacity !== '0'
      );
    };
    const play = document.getElementById('btn-home-play');
    const cont = document.getElementById('btn-home-continue');
    const pr = play?.getBoundingClientRect();
    const hiddenIds = [
      'install-banner',
      'install-save-note',
      'backup-reminder',
      'daily-reminder',
      'save-warning',
      'name-required',
      'sw-update',
      'boot-error',
      'a11y-error-alert',
      'a11y-visual',
      'offline-chip',
      'quiet-recap',
    ];
    return {
      appState: document.getElementById('app')?.dataset.state ?? '',
      screenShown: document.getElementById('screen-menu')?.classList.contains('show') ?? false,
      logo: document.querySelector('#screen-menu .logo')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      tagline: document.querySelector('#screen-menu .tagline')?.textContent?.trim() ?? '',
      langButton: document.getElementById('btn-lang')?.textContent?.trim() ?? '',
      playText: play?.textContent?.trim() ?? '',
      playVisible: visible(play),
      playInside:
        !!pr &&
        pr.left >= 0 &&
        pr.top >= 0 &&
        pr.right <= window.innerWidth &&
        pr.bottom <= window.innerHeight,
      continueVisible: visible(cont),
      continueHidden: cont?.hidden === true,
      best: document.getElementById('menu-best')?.textContent?.trim() ?? '',
      sparks: document.getElementById('menu-coins')?.textContent?.trim() ?? '',
      campaignPct: document.getElementById('menu-campaign-pct')?.textContent?.trim() ?? '',
      nextChip: document.getElementById('menu-next-chip')?.textContent?.trim() ?? '',
      campaignLabel: document.getElementById('menu-campaign-label')?.textContent?.trim() ?? '',
      campaignSub: document.getElementById('menu-campaign-sub')?.textContent?.trim() ?? '',
      overlayHidden: Object.fromEntries(
        hiddenIds.map((id) => [id, document.getElementById(id)?.hidden === true]),
      ),
    };
  });
  assert(state.appState === 'menu' && state.screenShown, 'slot 1: Home screen is not shown');
  assert(state.logo === 'NEON DODGE', `slot 1: logo is ${JSON.stringify(state.logo)}`);
  assert(state.tagline === 'DODGE. SURVIVE. REPEAT.', `slot 1: tagline is ${JSON.stringify(state.tagline)}`);
  assert(state.langButton === 'EN', `slot 1: language button is ${JSON.stringify(state.langButton)}`);
  assert(
    state.playText === 'Play' && state.playVisible && state.playInside,
    `slot 1: Play button is not fully visible (text ${JSON.stringify(state.playText)})`,
  );
  assert(
    !state.continueVisible && state.continueHidden,
    'slot 1: Continue button is visible or not hidden',
  );
  assert(state.best === '55', `slot 1: BEST is ${JSON.stringify(state.best)}, expected 55`);
  assert(state.sparks === '5,020', `slot 1: SPARKS is ${JSON.stringify(state.sparks)}, expected 5,020`);
  assert(state.campaignPct === 'CAMPAIGN 6%', `slot 1: campaign percent is ${JSON.stringify(state.campaignPct)}`);
  assert(state.nextChip === 'NEXT: LEVEL 7', `slot 1: next chip is ${JSON.stringify(state.nextChip)}`);
  assert(
    state.campaignLabel === '6/100 LEVELS · 18/300 ★',
    `slot 1: campaign label is ${JSON.stringify(state.campaignLabel)}`,
  );
  assert(
    state.campaignSub === 'LEVEL 7 · LASER LINE',
    `slot 1: campaign mode sub is ${JSON.stringify(state.campaignSub)}`,
  );
  const shownOverlays = Object.entries(state.overlayHidden)
    .filter(([, hidden]) => !hidden)
    .map(([id]) => id);
  assert(shownOverlays.length === 0, `slot 1: banner or overlay is visible: ${shownOverlays.join(', ')}`);
  return state;
}

async function prepareSlot2(page) {
  await page.locator('#btn-campaign').click();
  await waitForScreen(page, 'levels', '#screen-levels');
  await page.waitForFunction(() => document.querySelectorAll('#levels-scroll .level-tile').length === 100, null, {
    timeout: 10000,
  });
  const level7 = page.locator('#levels-scroll .level-tile[data-level="7"]');
  await level7.scrollIntoViewIfNeeded();
  await level7.click();
  await waitForScreen(page, 'intro', '#screen-intro');
  await page.locator('#btn-intro-play').click();
  await page.waitForFunction(
    () => {
      const app = document.getElementById('app');
      const score = Number(document.getElementById('hud-score')?.textContent?.replace(/[^\d]/g, '') || '0');
      const banner = document.getElementById('campaign-banner');
      return (
        app?.dataset.state === 'playing' &&
        score >= 250 &&
        !document.getElementById('countdown')?.classList.contains('is-on') &&
        !banner?.classList.contains('is-on')
      );
    },
    null,
    { timeout: 12000 },
  );
  const state = await page.evaluate(() => {
    const visible = (el) => {
      if (!el || el.closest('[hidden]')) return false;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return (
        r.width > 0 &&
        r.height > 0 &&
        cs.display !== 'none' &&
        cs.visibility !== 'hidden' &&
        cs.opacity !== '0'
      );
    };
    const scoreText = document.getElementById('hud-score')?.textContent?.trim() ?? '';
    const score = Number(scoreText.replace(/[^\d]/g, '') || '0');
    const bestText = document.getElementById('hud-best')?.textContent?.trim() ?? '';
    const best = Number(bestText.replace(/[^\d]/g, '') || '0');
    const timeText = document.getElementById('hud-time')?.textContent?.trim() ?? '';
    return {
      appState: document.getElementById('app')?.dataset.state ?? '',
      score,
      scoreText,
      best,
      bestText,
      timeText,
      timeLeft: Number(timeText.replace(/[^\d]/g, '') || '0'),
      levelLabel: document.getElementById('campaign-level-label')?.textContent?.trim() ?? '',
      campaignHudVisible: visible(document.getElementById('campaign-hud')),
      pauseVisible: visible(document.getElementById('btn-pause')),
      leftPadVisible: visible(document.getElementById('btn-left')),
      rightPadVisible: visible(document.getElementById('btn-right')),
      countdownOn: document.getElementById('countdown')?.classList.contains('is-on') ?? false,
      bannerOn: document.getElementById('campaign-banner')?.classList.contains('is-on') ?? false,
      newBestOn: document.getElementById('hud-newbest')?.classList.contains('is-on') ?? false,
      introShown: document.getElementById('screen-intro')?.classList.contains('show') ?? false,
      pauseShown: document.getElementById('screen-pause')?.classList.contains('show') ?? false,
      overShown: document.getElementById('screen-over')?.classList.contains('show') ?? false,
      failShown: document.getElementById('screen-fail')?.classList.contains('show') ?? false,
      clearShown: document.getElementById('screen-clear')?.classList.contains('show') ?? false,
      bootErrorHidden: document.getElementById('boot-error')?.hidden === true,
      a11yErrorHidden: document.getElementById('a11y-error-alert')?.hidden === true,
    };
  });
  assert(state.appState === 'playing', `slot 2: app state is ${JSON.stringify(state.appState)}, expected playing`);
  assert(state.score >= 250, `slot 2: HUD score is ${state.score}, expected at least 250`);
  assert(state.best >= state.score && state.bestText.startsWith('BEST '), `slot 2: HUD best line is ${JSON.stringify(state.bestText)}`);
  assert(state.timeLeft > 0 && state.timeLeft <= 37, `slot 2: HUD timer is ${JSON.stringify(state.timeText)}`);
  assert(
    state.levelLabel === 'LEVEL 7 · LASER LINE',
    `slot 2: level label is ${JSON.stringify(state.levelLabel)}`,
  );
  assert(state.campaignHudVisible, 'slot 2: campaign HUD is not visible');
  assert(state.pauseVisible, 'slot 2: pause button is not visible');
  assert(state.leftPadVisible && state.rightPadVisible, 'slot 2: touch pads are not visible');
  assert(!state.countdownOn, 'slot 2: countdown cue is still active');
  assert(!state.bannerOn, 'slot 2: warning banner is still active');
  assert(
    !state.introShown && !state.pauseShown && !state.overShown && !state.failShown && !state.clearShown,
    'slot 2: an intro, pause, fail or clear screen is visible during play',
  );
  assert(state.bootErrorHidden && state.a11yErrorHidden, 'slot 2: error UI is visible');
  return state;
}

async function prepareSlot3(page, device) {
  await page.locator('#btn-campaign').click();
  await waitForScreen(page, 'levels', '#screen-levels');
  await page.waitForFunction(() => document.querySelectorAll('#levels-scroll .level-tile').length === 100, null, {
    timeout: 10000,
  });
  const framing = await frameSlot3Chapters(page);
  await settle(page);
  const state = await page.evaluate(() => {
    const sc = document.getElementById('levels-scroll');
    const sr = sc.getBoundingClientRect();
    const tiles = Array.from(document.querySelectorAll('#levels-scroll .level-tile'));
    const visibleTiles = [];
    for (const tile of tiles) {
      const r = tile.getBoundingClientRect();
      if (
        r.width > 0 &&
        r.height > 0 &&
        r.top >= sr.top - 0.5 &&
        r.bottom <= sr.bottom + 0.5 &&
        r.left >= sr.left - 0.5 &&
        r.right <= sr.right + 0.5
      ) {
        visibleTiles.push(Number(tile.dataset.level));
      }
    }
    const visibleHeaders = Array.from(document.querySelectorAll('#levels-scroll .lv-chapter__header'))
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.top >= sr.top - 0.5 && r.bottom <= sr.bottom + 0.5;
      })
      .map((el) => el.textContent?.replace(/\s+/g, ' ').trim() ?? '');
    const current = document.querySelector('#levels-scroll .level-tile.is-current');
    return {
      appState: document.getElementById('app')?.dataset.state ?? '',
      screenShown: document.getElementById('screen-levels')?.classList.contains('show') ?? false,
      eyebrow: document.querySelector('#screen-levels .levels-head .eyebrow')?.textContent?.trim() ?? '',
      title: document.querySelector('#screen-levels .levels-title')?.textContent?.trim() ?? '',
      summary: document.getElementById('levels-summary')?.textContent?.trim() ?? '',
      masteryTitle: document.getElementById('level-mastery-card-title')?.textContent?.trim() ?? '',
      masteryCleared: document.getElementById('level-mastery-cleared')?.textContent?.trim() ?? '',
      masteryStars: document.getElementById('level-mastery-stars')?.textContent?.trim() ?? '',
      masteryMastered: document.getElementById('level-mastery-mastered')?.textContent?.trim() ?? '',
      tiles: tiles.length,
      cleared: tiles.filter((el) => el.classList.contains('is-cleared')).length,
      locked: tiles.filter((el) => el.classList.contains('is-locked')).length,
      currentLevel: current ? Number(current.dataset.level) : null,
      currentText: current?.innerText.replace(/\s+/g, ' ').trim() ?? '',
      visibleTiles,
      visibleHeaders,
      scrollTop: sc.scrollTop,
      maxScroll: sc.scrollHeight - sc.clientHeight,
      allClearHidden: document.getElementById('levels-allclear')?.hidden === true,
      masterySheetHidden: document.getElementById('level-mastery-sheet')?.hidden === true,
      toastText: document.getElementById('levels-toast')?.textContent?.trim() ?? '',
      bootErrorHidden: document.getElementById('boot-error')?.hidden === true,
    };
  });
  state.framing = framing;
  const lastExpected = device.isPad ? 35 : 13;
  assert(state.appState === 'levels' && state.screenShown, 'slot 3: Campaign list is not shown');
  assert(state.eyebrow === 'CAMPAIGN', `slot 3: eyebrow is ${JSON.stringify(state.eyebrow)}`);
  assert(state.title === 'LEVELS', `slot 3: title is ${JSON.stringify(state.title)}`);
  assert(
    state.summary === '6/100 CLEARED · 18/300 ★ · 6%',
    `slot 3: summary is ${JSON.stringify(state.summary)}`,
  );
  assert(state.masteryTitle === 'Level mastery', `slot 3: mastery title is ${JSON.stringify(state.masteryTitle)}`);
  assert(
    state.masteryCleared === 'Levels cleared: 6 of 100' &&
      state.masteryStars === 'Stars: 18 of 300' &&
      state.masteryMastered === 'Mastered: 6',
    `slot 3: mastery lines are ${JSON.stringify([state.masteryCleared, state.masteryStars, state.masteryMastered])}`,
  );
  assert(state.tiles === 100, `slot 3: expected 100 level tiles, found ${state.tiles}`);
  assert(state.cleared === 6, `slot 3: expected 6 cleared tiles, found ${state.cleared}`);
  assert(state.locked === 93, `slot 3: expected 93 locked tiles, found ${state.locked}`);
  assert(
    state.currentLevel === 7 && state.currentText.includes('07') && state.currentText.includes('LASER LINE'),
    `slot 3: current tile is level ${state.currentLevel} ${JSON.stringify(state.currentText)}`,
  );
  assert(
    state.visibleTiles.length === lastExpected &&
      state.visibleTiles.every((value, index) => value === index + 1),
    `slot 3: visible whole tiles are ${JSON.stringify(state.visibleTiles)}, expected 1-${lastExpected}`,
  );
  assert(state.visibleHeaders[0] === 'Levels 1-10', `slot 3: first header is ${JSON.stringify(state.visibleHeaders[0])}`);
  if (device.isPad) {
    assert(state.visibleHeaders.includes('Levels 31-40'), `slot 3 iPad: headers are ${JSON.stringify(state.visibleHeaders)}`);
  } else {
    assert(state.visibleHeaders.includes('Levels 11-20'), `slot 3 phone: headers are ${JSON.stringify(state.visibleHeaders)}`);
  }
  assert(Math.abs(state.scrollTop) <= 1, `slot 3: scrollTop is ${state.scrollTop}, expected 0`);
  assert(state.framing.padding >= 8, 'slot 3: framing top margin is missing');
  assert(state.allClearHidden, 'slot 3: all-clear message is visible');
  assert(state.masterySheetHidden, 'slot 3: mastery sheet is open');
  assert(state.toastText === '', `slot 3: levels toast says ${JSON.stringify(state.toastText)}`);
  assert(state.bootErrorHidden, 'slot 3: boot error is visible');
  console.log(
    `slot 3 ${device.name} framing: ${state.framing.edge} ${state.framing.padding}px, visible tiles 1-${state.visibleTiles[state.visibleTiles.length - 1]}`,
  );
  return state;
}

async function fitSlot5Lobby(page, device) {
  const fit = await page.evaluate((isPad) => {
    const lobby = document.getElementById('duel-lobby');
    const scroll = lobby?.querySelector('.duel-lobby__scroll');
    const content = lobby?.querySelector('.duel-lobby__content');
    if (!lobby || !scroll || !content) throw new Error('slot 5: duel lobby is missing');
    lobby.scrollTop = 0;
    const H = lobby.clientHeight;
    const top = 20;
    const bottom = 20;
    const ch = content.getBoundingClientRect().height;
    const maxH = H - top - bottom;
    let scale = 1;
    if (!isPad && ch > maxH) {
      // Phone capture-only fit: the waiting lobby is taller than the viewport.
      // Scale the lobby content so the room code, players, tiers, buttons and
      // power-up legend all fit inside the screen without a scrollbar.
      scale = Math.min(1, Math.floor((maxH / ch) * 1000) / 1000);
      if (scale < 0.75) throw new Error(`slot 5: duel lobby scale too small (${scale})`);
      const style = document.createElement('style');
      style.id = 'capture-slot5-fit';
      style.textContent =
        `.duel-lobby__scroll { padding-top: ${top}px !important; padding-bottom: ${bottom}px !important; } ` +
        `.duel-lobby__content { zoom: ${scale}; }`;
      document.head.appendChild(style);
      lobby.scrollTop = 0;
    }
    const cr = content.getBoundingClientRect();
    const round = (n) => Math.round(n * 100) / 100;
    return {
      applied: scale < 1,
      scale,
      edge: 'zoom',
      top,
      bottom,
      H,
      scrollHeight: lobby.scrollHeight,
      clientHeight: lobby.clientHeight,
      contentHeight: round(cr.height),
      contentTop: round(cr.top),
      contentBottom: round(cr.bottom),
      contentLeft: round(cr.left),
      contentRight: round(cr.right),
    };
  }, device.isPad);
  await page.waitForTimeout(80);
  return fit;
}

async function prepareSlot5(page, device) {
  await page.locator('#btn-duel').click();
  await waitForScreen(page, 'duel-lobby', '#screen-duel');
  await page.waitForFunction(
    () => {
      const btn = document.getElementById('btn-duel-create');
      const lobby = document.getElementById('duel-lobby');
      return !!btn && !btn.hidden && !!lobby && !lobby.hidden && btn.getBoundingClientRect().width > 0;
    },
    null,
    { timeout: 10000 },
  );
  await page.locator('#btn-duel-create').click();
  await page.waitForFunction(
    () => {
      const waiting = document.getElementById('duel-lobby-waiting');
      const cells = Array.from(document.querySelectorAll('#duel-lobby-code-display .duel-wait-code__cell'));
      const code = cells.map((el) => el.textContent?.trim() ?? '').join('');
      return (
        !!waiting &&
        !waiting.hidden &&
        cells.length === 4 &&
        cells.every((el) => el.textContent?.trim().length === 1) &&
        /^[A-Z0-9]{4}$/.test(code)
      );
    },
    null,
    { timeout: 15000 },
  );
  await page.waitForTimeout(150);
  const fit = await fitSlot5Lobby(page, device);
  await page.waitForTimeout(80);

  const state = await page.evaluate(() => {
    const visible = (el) => {
      if (!el || el.closest('[hidden]')) return false;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return (
        r.width > 0 &&
        r.height > 0 &&
        cs.display !== 'none' &&
        cs.visibility !== 'hidden' &&
        cs.opacity !== '0'
      );
    };
    const lobby = document.getElementById('duel-lobby');
    const content = lobby?.querySelector('.duel-lobby__content');
    const lr = lobby?.getBoundingClientRect();
    const cr = content?.getBoundingClientRect();
    const cells = Array.from(document.querySelectorAll('#duel-lobby-code-display .duel-wait-code__cell'));
    const startBtn = document.getElementById('btn-duel-lobby-start');
    const buttons = Array.from(document.querySelectorAll('#screen-duel button'))
      .filter(visible)
      .map((el) => ({
        id: el.id,
        text: el.textContent?.replace(/\s+/g, ' ').trim() ?? '',
        disabled: el.disabled,
      }));
    return {
      appState: document.getElementById('app')?.dataset.state ?? '',
      screenClass: document.getElementById('screen-duel')?.className ?? '',
      lobbyHidden: lobby?.hidden === true,
      waitingHidden: document.getElementById('duel-lobby-waiting')?.hidden === true,
      startPanelHidden: document.getElementById('duel-lobby-start')?.hidden === true,
      code: cells.map((el) => el.textContent?.trim() ?? '').join(''),
      codeAria: document.getElementById('duel-lobby-code-display')?.getAttribute('aria-label') ?? '',
      startVisible: visible(startBtn),
      startDisabled: startBtn?.disabled === true,
      copyVisible: visible(document.getElementById('btn-duel-copy')),
      leaveVisible: visible(document.getElementById('btn-duel-lobby-leave')),
      youName: document.getElementById('duel-slot-you-name')?.innerText?.trim() ?? '',
      oppName: document.getElementById('duel-slot-opp-name')?.innerText?.trim() ?? '',
      hostVisible: visible(document.getElementById('duel-slot-you-host')),
      hostText: document.getElementById('duel-slot-you-host')?.innerText?.trim() ?? '',
      legendVisible: visible(document.getElementById('duel-lobby-legend')),
      legendRows: Array.from(document.querySelectorAll('#duel-lobby-legend .duel-legend-row')).map((row) =>
        row.innerText.replace(/\s+/g, ' ').trim(),
      ),
      buttons,
      errorText: document.getElementById('duel-lobby-error')?.textContent?.trim() ?? '',
      waitErrorText: document.getElementById('duel-lobby-wait-error')?.textContent?.trim() ?? '',
      copiedText: document.getElementById('duel-lobby-copied')?.textContent?.trim() ?? '',
      offlineHidden: document.getElementById('duel-offline-note')?.hidden === true,
      botJoinHidden: document.getElementById('duel-lobby-bot-join')?.hidden === true,
      botFillHidden: document.getElementById('duel-lobby-bot-fill')?.hidden === true,
      ownerOnlyHidden: document.getElementById('duel-lobby-owner-only')?.hidden === true,
      lobbyRect: lr ? { top: lr.top, bottom: lr.bottom, left: lr.left, right: lr.right } : null,
      contentRect: cr ? { top: cr.top, bottom: cr.bottom, left: cr.left, right: cr.right, height: cr.height } : null,
      scrollTop: lobby?.scrollTop ?? 0,
      scrollHeight: lobby?.scrollHeight ?? 0,
      clientHeight: lobby?.clientHeight ?? 0,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      bootErrorHidden: document.getElementById('boot-error')?.hidden === true,
    };
  });
  state.fit = fit;
  assert(
    state.appState === 'duel-lobby' && state.screenClass.includes('show') && state.screenClass.includes('is-lobby'),
    `slot 5: Duel lobby is not shown (state ${JSON.stringify(state.appState)})`,
  );
  assert(!state.lobbyHidden && !state.waitingHidden && state.startPanelHidden, 'slot 5: waiting room view is not active');
  assert(
    state.code.length === 4 && [...state.code].every((ch) => ROOM_CODE_ALPHABET.includes(ch)),
    `slot 5: room code is ${JSON.stringify(state.code)}`,
  );
  assert(state.codeAria === 'Room code', `slot 5: room code aria-label is ${JSON.stringify(state.codeAria)}`);
  assert(
    state.startVisible && state.startDisabled && state.copyVisible && state.leaveVisible,
    'slot 5: start, copy or leave button is missing or enabled',
  );
  const buttonIds = state.buttons.map((b) => b.id);
  assert(!buttonIds.includes('btn-duel-bot'), 'slot 5: Add a computer player button is visible');
  assert(!buttonIds.includes('btn-duel-join'), 'slot 5: join panel button is visible');
  const texts = state.buttons.map((b) => b.text);
  for (const expectedText of ['Copy code', 'No computer player', 'Computer: Easy', 'Computer: Normal', 'Start duel', 'Leave']) {
    assert(texts.includes(expectedText), `slot 5: visible button ${JSON.stringify(expectedText)} is missing (${JSON.stringify(texts)})`);
  }
  assert(state.youName === 'TESTPILOT', `slot 5: your seat name is ${JSON.stringify(state.youName)}`);
  assert(state.oppName === 'Waiting...', `slot 5: opponent seat name is ${JSON.stringify(state.oppName)}`);
  assert(state.hostVisible && state.hostText === 'Host', `slot 5: host tag is ${JSON.stringify(state.hostText)}`);
  assert(state.legendVisible, 'slot 5: power-up legend is not visible');
  assert(
    JSON.stringify(state.legendRows) === JSON.stringify(EXPECTED_DUEL_LEGEND),
    `slot 5: legend rows are ${JSON.stringify(state.legendRows)}`,
  );
  assert(state.errorText === '', `slot 5: lobby error is ${JSON.stringify(state.errorText)}`);
  assert(state.waitErrorText === '', `slot 5: waiting error is ${JSON.stringify(state.waitErrorText)}`);
  assert(state.copiedText === '', `slot 5: copied status is ${JSON.stringify(state.copiedText)}`);
  assert(
    state.offlineHidden && state.botJoinHidden && state.botFillHidden && state.ownerOnlyHidden,
    'slot 5: offline, bot or owner-only notice is visible',
  );
  assert(state.bootErrorHidden, 'slot 5: boot error is visible');
  assert(Math.abs(state.scrollTop) <= 1, `slot 5: lobby scrollTop is ${state.scrollTop}, expected 0`);
  assert(
    state.scrollHeight <= state.clientHeight + 1,
    `slot 5: lobby is scrollable (${state.scrollHeight} > ${state.clientHeight})`,
  );
  assert(
    !!state.contentRect &&
      state.contentRect.top >= 8 &&
      state.contentRect.bottom <= state.clientHeight - 8 &&
      state.contentRect.left >= 0 &&
      state.contentRect.right <= state.viewportWidth,
    `slot 5: lobby content is outside the viewport: ${JSON.stringify(state.contentRect)}`,
  );
  if (device.isPad) {
    assert(!state.fit.applied && state.fit.scale === 1, `slot 5 iPad: unexpected zoom ${state.fit.scale}`);
  } else {
    assert(state.fit.applied && state.fit.scale < 1 && state.fit.scale >= 0.8, `slot 5 phone: zoom is ${state.fit.scale}`);
  }
  console.log(
    `slot 5 ${device.name} framing: zoom ${state.fit.scale}${state.fit.applied ? ' (capture-only fit)' : ' (natural)'}, code ${state.code}, content ${state.fit.contentTop}-${state.fit.contentBottom} of ${state.fit.H}`,
  );
  return state;
}

async function prepareSlot7(page) {
  await page.locator('#btn-shop').click();
  await waitForScreen(page, 'loot', '#screen-loot');
  await page.waitForFunction(() => document.querySelectorAll('#shop-grid .shop-tile').length === 41, null, {
    timeout: 10000,
  });
  await page.locator('#shop-filters [data-filter="all"]').click();
  await page.waitForFunction(() => document.querySelector('#shop-filters [data-filter="all"]')?.classList.contains('is-selected'));
  await page.locator('#shop-grid .shop-tile[data-crate="volcano"]').click();
  await page.waitForFunction(() => document.getElementById('shop-sheet')?.hidden === false, null, { timeout: 5000 });
  await page.locator('#btn-loot-open-one').click();
  await page.waitForFunction(
    () => {
      const reveal = document.getElementById('loot-view-reveal');
      const actions = document.getElementById('loot-reveal-actions');
      const name = document.getElementById('loot-reveal-name')?.textContent?.trim() ?? '';
      return !!reveal && !reveal.hidden && !!actions && !actions.hidden && name.length > 0;
    },
    null,
    { timeout: 20000 },
  );
  await settle(page);

  const state = await page.evaluate(() => {
    const visible = (el) => {
      if (!el || el.closest('[hidden]')) return false;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return (
        r.width > 0 &&
        r.height > 0 &&
        cs.display !== 'none' &&
        cs.visibility !== 'hidden' &&
        cs.opacity !== '0'
      );
    };
    let savedSparks = null;
    try {
      const raw = JSON.parse(localStorage.getItem('neonDodge.save') || 'null');
      if (raw && typeof raw.sparks === 'number') savedSparks = raw.sparks;
    } catch {}
    const cue = document.getElementById('a11y-visual');
    const near = document.getElementById('loot-reveal-near');
    const button = (id) => {
      const el = document.getElementById(id);
      return {
        text: el?.innerText.replace(/\s+/g, ' ').trim() ?? '',
        visible: visible(el),
        disabled: el?.disabled === true,
      };
    };
    return {
      title: document.getElementById('loot-title')?.textContent?.trim() ?? '',
      balance: document.getElementById('loot-balance')?.textContent?.trim() ?? '',
      savedSparks,
      selectedFilter: document.querySelector('#shop-filters .shop-filter.is-selected')?.textContent?.trim() ?? '',
      tiles: document.querySelectorAll('#shop-grid .shop-tile').length,
      visibleNewPills: Array.from(document.querySelectorAll('#shop-grid .shop-tile__new')).filter(visible).length,
      sheetHidden: document.getElementById('shop-sheet')?.hidden === true,
      revealHidden: document.getElementById('loot-view-reveal')?.hidden === true,
      openHidden: document.getElementById('loot-view-open')?.hidden === true,
      spinHidden: document.getElementById('loot-view-spin')?.hidden === true,
      oddsHidden: document.getElementById('loot-view-odds')?.hidden === true,
      actionsHidden: document.getElementById('loot-reveal-actions')?.hidden === true,
      actionsVisible: visible(document.getElementById('loot-reveal-actions')),
      tier: document.getElementById('loot-reveal-tier')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      name: document.getElementById('loot-reveal-name')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      note: document.getElementById('loot-reveal-note')?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
      nearHidden: near?.hidden === true,
      nearText: near?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
      revealText: document.getElementById('loot-view-reveal')?.innerText.replace(/\s+/g, ' ').trim() ?? '',
      cueVisible: visible(cue),
      cueText: cue?.innerText?.replace(/\s+/g, ' ').trim() ?? '',
      cueTextContent: cue?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      buttons: {
        againOne: button('btn-loot-again-one'),
        againTen: button('btn-loot-again-ten'),
        collection: button('btn-loot-reveal-collection'),
        done: button('btn-loot-reveal-done'),
      },
      bootErrorHidden: document.getElementById('boot-error')?.hidden === true,
      a11yErrorHidden: document.getElementById('a11y-error-alert')?.hidden === true,
    };
  });
  assert(state.title === 'SHOP', `slot 7: title is ${JSON.stringify(state.title)}, expected SHOP`);
  assert(state.balance === '4,970', `slot 7: SPARKS balance is ${JSON.stringify(state.balance)}, expected 4,970`);
  assert(state.savedSparks === 4970, `slot 7: saved SPARKS is ${JSON.stringify(state.savedSparks)}, expected 4970`);
  assert(state.selectedFilter === 'All', `slot 7: selected filter is ${JSON.stringify(state.selectedFilter)}`);
  assert(state.tiles === 41, `slot 7: expected 41 crate tiles, found ${state.tiles}`);
  assert(state.visibleNewPills === 0, `slot 7: expected no NEW pills, found ${state.visibleNewPills}`);
  assert(state.sheetHidden, 'slot 7: crate sheet is still open');
  assert(!state.revealHidden, 'slot 7: reward reveal is not visible');
  assert(state.openHidden && state.spinHidden && state.oddsHidden, 'slot 7: another loot view is visible');
  assert(!state.actionsHidden && state.actionsVisible, 'slot 7: reward actions are not visible');
  assert(
    /^(COMMON|UNCOMMON|RARE|EPIC|SECRET) · VOLCANO CRATE$/.test(state.tier),
    `slot 7: reveal tier is ${JSON.stringify(state.tier)}`,
  );
  assert(
    state.name.length > 0 && state.name !== 'SKIN' && !/^skin$/i.test(state.name),
    `slot 7: reveal name is ${JSON.stringify(state.name)}`,
  );
  assert(state.note === 'NEW SKIN', `slot 7: reveal note is ${JSON.stringify(state.note)}`);
  assert(!/DUPLICATE/i.test(state.revealText), 'slot 7: duplicate refund text is visible on a new skin');
  if (!state.tier.startsWith('SECRET')) {
    assert(!state.nearHidden && state.nearText === 'So close!', `slot 7: near-miss line is ${JSON.stringify(state.nearText)}`);
  }
  assert(state.cueVisible, 'slot 7: Crate opened cue is not visible');
  assert(
    state.cueText === 'Crate opened' && state.cueTextContent.startsWith('Crate opened'),
    `slot 7: cue text is ${JSON.stringify(state.cueText)} / ${JSON.stringify(state.cueTextContent)}`,
  );
  const expectedButtons = {
    againOne: 'OPEN AGAIN · 50',
    againTen: 'OPEN 10 · 500',
    collection: 'COLLECTION',
    done: 'Done',
  };
  for (const [key, text] of Object.entries(expectedButtons)) {
    const b = state.buttons[key];
    assert(b.visible && !b.disabled && b.text === text, `slot 7: button ${key} is ${JSON.stringify(b)}, expected ${JSON.stringify(text)}`);
  }
  assert(state.bootErrorHidden && state.a11yErrorHidden, 'slot 7: error UI is visible');
  console.log(`slot 7 ${state.tier} / ${state.name} / ${state.note}, SPARKS ${state.balance}`);
  return state;
}

async function prepareSlot6(page, device) {
  await page.locator('#btn-shop').click();
  await waitForScreen(page, 'loot', '#screen-loot');
  await page.waitForFunction(() => document.querySelectorAll('#shop-grid .shop-tile').length === 41, null, {
    timeout: 10000,
  });
  await page.locator('#shop-filters [data-filter="all"]').click();
  await page.waitForFunction(() => document.querySelector('#shop-filters [data-filter="all"]')?.classList.contains('is-selected'));
  const framing = await frameSlot6Grid(page, device);
  await settle(page);

  const state = await page.evaluate(() => {
    const btn = document.getElementById('btn-loot-odds-picker');
    const r = btn?.getBoundingClientRect();
    const centerEl = r ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
    return {
      title: document.getElementById('loot-title')?.textContent?.trim() ?? '',
      balance: document.getElementById('loot-balance')?.textContent?.trim() ?? '',
      selectedFilter: document.querySelector('#shop-filters .shop-filter.is-selected')?.textContent?.trim() ?? '',
      tiles: document.querySelectorAll('#shop-grid .shop-tile').length,
      visibleNewPills: Array.from(document.querySelectorAll('#shop-grid .shop-tile__new')).filter((el) => {
        const cr = el.getBoundingClientRect();
        return !el.hidden && cr.width > 0 && cr.height > 0;
      }).length,
      oddsButtonText: btn?.textContent?.trim() ?? '',
      oddsButtonAria: btn?.getAttribute('aria-label') ?? '',
      oddsButtonVisible:
        !!r && r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth,
      oddsButtonOnTop: !!btn && !!centerEl && (centerEl === btn || btn.contains(centerEl)),
      scrollTop: document.getElementById('shop-grid-scroll')?.scrollTop ?? 0,
      scrollHeight: document.getElementById('shop-grid-scroll')?.scrollHeight ?? 0,
      maxScroll:
        (document.getElementById('shop-grid-scroll')?.scrollHeight ?? 0) -
        (document.getElementById('shop-grid-scroll')?.clientHeight ?? 0),
    };
  });
  state.framing = framing;
  assert(state.title === 'SHOP', `slot 6: title is ${JSON.stringify(state.title)}, expected SHOP`);
  assert(state.balance === '5,020', `slot 6: SPARKS balance is ${JSON.stringify(state.balance)}, expected 5,020`);
  assert(state.selectedFilter === 'All', `slot 6: selected filter is ${JSON.stringify(state.selectedFilter)}, expected All`);
  assert(state.tiles === 41, `slot 6: expected 41 crate tiles, found ${state.tiles}`);
  assert(state.visibleNewPills === 0, `slot 6: expected no NEW pills, found ${state.visibleNewPills}`);
  assert(state.oddsButtonText === 'Crate odds', `slot 6: button text is ${JSON.stringify(state.oddsButtonText)}`);
  assert(state.oddsButtonAria === 'Crate odds', `slot 6: button aria-label is ${JSON.stringify(state.oddsButtonAria)}`);
  assert(state.oddsButtonVisible && state.oddsButtonOnTop, 'slot 6: Crate odds button is not visible and on top');
  if (device.isPad) {
    assert(state.framing.mode === 'end', `slot 6 iPad: framing mode is ${state.framing.mode}`);
    assert(state.framing.padding >= 24, 'slot 6 iPad: framing bottom margin is missing');
    assert(Math.abs(state.scrollTop - state.maxScroll) <= 1, 'slot 6 iPad: grid is not at its end stop');
  } else {
    assert(state.framing.mode === 'top', `slot 6 phone: framing mode is ${state.framing.mode}`);
    assert(state.framing.padding >= 8, 'slot 6 phone: framing top margin is missing');
    assert(Math.abs(state.scrollTop) <= 1, 'slot 6 phone: grid is not at its top stop');
  }
  console.log(
    `slot 6 ${device.name} framing: ${state.framing.edge} ${state.framing.padding}px, scrollTop ${state.scrollTop}/${state.maxScroll}${state.framing.anchor ? `, top ${state.framing.anchor}` : ''}`,
  );
  return state;
}

async function prepareSlot8(page) {
  await page.locator('#btn-collection').click();
  await waitForScreen(page, 'collection', '#screen-collection');
  await page.locator('#collection-rarity-chips [data-rarity="common"]').click();
  await page.locator('#collection-crate-button').click();
  await page.waitForFunction(() => document.getElementById('collection-crate-sheet-wrap')?.hidden === false, null, {
    timeout: 5000,
  });
  await page.locator('#collection-crate-list [data-crate="volcano"]').click();
  await page.waitForFunction(
    () => document.getElementById('collection-crate-button-label')?.textContent?.trim() === 'VOLCANO',
    null,
    { timeout: 5000 },
  );
  await page.waitForFunction(
    () => document.getElementById('collection-showing')?.textContent?.trim() === 'Showing 5 of 410',
    null,
    { timeout: 5000 },
  );
  await settle(page);

  const state = await page.evaluate(() => ({
    title: document.getElementById('collection-title')?.textContent?.trim() ?? '',
    count: document.getElementById('collection-count')?.textContent?.trim() ?? '',
    left: document.getElementById('collection-left')?.textContent?.trim() ?? '',
    milestones: document.getElementById('collection-milestones')?.textContent?.trim() ?? '',
    crate: document.getElementById('collection-crate-button-label')?.textContent?.trim() ?? '',
    crateSheetHidden: document.getElementById('collection-crate-sheet-wrap')?.hidden === true,
    rarityChips: Array.from(document.querySelectorAll('#collection-rarity-chips .col-chip')).map((el) => el.textContent?.trim() ?? ''),
    selectedRarity: document.querySelector('#collection-rarity-chips .col-chip.is-selected')?.textContent?.trim() ?? '',
    ownedChips: Array.from(document.querySelectorAll('#collection-owned-chips .col-chip')).map((el) => el.textContent?.trim() ?? ''),
    selectedOwned: document.querySelector('#collection-owned-chips .col-chip.is-selected')?.textContent?.trim() ?? '',
    showing: document.getElementById('collection-showing')?.textContent?.trim() ?? '',
    cards: Array.from(document.querySelectorAll('#collection-grid .col-tile:not([hidden])')).map((card) => ({
      name: card.querySelector('.col-tile__name')?.textContent?.trim() ?? '',
      locked:
        card.dataset.state === 'locked' &&
        card.querySelector('.col-tile__state-text')?.textContent?.trim() === 'Locked',
    })),
    searchValue: document.getElementById('collection-search')?.value ?? '',
  }));
  assert(state.title === 'Collection', `slot 8: title is ${JSON.stringify(state.title)}`);
  assert(state.count === 'Collected 1 of 410', `slot 8: count is ${JSON.stringify(state.count)}`);
  assert(state.left.includes('409 skins left'), `slot 8: left line is ${JSON.stringify(state.left)}`);
  assert(state.milestones === 'Milestones 0/41', `slot 8: milestones are ${JSON.stringify(state.milestones)}`);
  assert(state.crate === 'VOLCANO', `slot 8: crate filter is ${JSON.stringify(state.crate)}, expected VOLCANO`);
  assert(state.crateSheetHidden, 'slot 8: crate sheet is still open');
  assert(
    JSON.stringify(state.rarityChips) === JSON.stringify(EXPECTED_RARITY_CHIPS),
    `slot 8: rarity chips are ${JSON.stringify(state.rarityChips)}`,
  );
  assert(state.selectedRarity === 'Common', `slot 8: selected rarity is ${JSON.stringify(state.selectedRarity)}`);
  assert(state.selectedOwned === 'All', `slot 8: selected owned filter is ${JSON.stringify(state.selectedOwned)}`);
  assert(state.showing === 'Showing 5 of 410', `slot 8: showing line is ${JSON.stringify(state.showing)}`);
  assert(
    JSON.stringify(state.cards.map((card) => card.name)) === JSON.stringify(EXPECTED_COLLECTION_SKINS),
    `slot 8: card names are ${JSON.stringify(state.cards.map((card) => card.name))}`,
  );
  assert(state.cards.every((card) => card.locked), 'slot 8: expected all 5 cards marked Locked');
  assert(state.searchValue === '', 'slot 8: search field is not empty');
  return state;
}

async function prepareSlot9(page) {
  await page.locator('#btn-shop').click();
  await waitForScreen(page, 'loot', '#screen-loot');
  await page.waitForFunction(() => document.querySelectorAll('#shop-grid .shop-tile').length === 41, null, {
    timeout: 10000,
  });
  await page.locator('#shop-grid .shop-tile[data-crate="volcano"]').click();
  await page.waitForFunction(() => document.getElementById('shop-sheet')?.hidden === false, null, { timeout: 5000 });
  await page.locator('#btn-shop-sheet-close').click();
  await page.waitForFunction(() => document.getElementById('shop-sheet')?.hidden === true, null, { timeout: 5000 });
  await page.locator('#btn-loot-odds-picker').click();
  await page.waitForFunction(
    () => {
      const odds = document.getElementById('loot-view-odds');
      const open = document.getElementById('loot-view-open');
      return !!odds && !odds.hidden && !!open && open.hidden;
    },
    null,
    { timeout: 5000 },
  );
  await settle(page);

  const state = await page.evaluate(() => ({
    title: document.getElementById('loot-title')?.textContent?.trim() ?? '',
    balance: document.getElementById('loot-balance')?.textContent?.trim() ?? '',
    oddsTitle: document.getElementById('loot-odds-title')?.textContent?.trim() ?? '',
    oddsLine: document.getElementById('loot-odds-line')?.textContent?.trim() ?? '',
    oddsCrate: document.getElementById('loot-odds-crate')?.textContent?.trim() ?? '',
    oddsRefunds: document.getElementById('loot-odds-refunds')?.textContent?.trim() ?? '',
    oddsRows: Array.from(document.querySelectorAll('#loot-odds-body .loot-odds-row')).map((row) => [
      row.querySelector('.loot-odds-row__name')?.textContent?.trim() ?? '',
      row.querySelector('.loot-odds-row__pct')?.textContent?.trim() ?? '',
      row.querySelector('.loot-odds-row__count')?.textContent?.trim() ?? '',
      row.querySelector('.loot-odds-row__dup')?.textContent?.trim() ?? '',
    ]),
    openHidden: document.getElementById('loot-view-open')?.hidden === true,
    spinHidden: document.getElementById('loot-view-spin')?.hidden === true,
    revealHidden: document.getElementById('loot-view-reveal')?.hidden === true,
    visibleText: document.getElementById('screen-loot')?.innerText ?? '',
  }));
  assert(state.title === 'SHOP', `slot 9: title is ${JSON.stringify(state.title)}`);
  assert(state.balance === '5,020', `slot 9: SPARKS balance is ${JSON.stringify(state.balance)}, expected 5,020`);
  assert(state.oddsTitle === EXPECTED_ODDS_TITLE, `slot 9: odds title is ${JSON.stringify(state.oddsTitle)}`);
  assert(state.oddsLine === EXPECTED_ODDS_LINE, `slot 9: odds note is ${JSON.stringify(state.oddsLine)}`);
  assert(
    state.oddsCrate === 'VOLCANO CRATE · SAME ODDS IN EVERY CRATE',
    `slot 9: crate line is ${JSON.stringify(state.oddsCrate)}`,
  );
  assert(
    state.oddsRefunds ===
      'DUPLICATE REFUNDS: COMMON +5 · UNCOMMON +10 · RARE +20 · EPIC +40 · SECRET +50 SPARKS',
    `slot 9: refunds line is ${JSON.stringify(state.oddsRefunds)}`,
  );
  assert(
    JSON.stringify(state.oddsRows) === JSON.stringify(EXPECTED_ODDS_ROWS),
    `slot 9: odds rows are ${JSON.stringify(state.oddsRows)}`,
  );
  assert(state.openHidden && state.spinHidden && state.revealHidden, 'slot 9: another loot view is visible');
  assert(!/REAL ODDS|PER OPEN/.test(state.visibleText), 'slot 9: old REAL ODDS / PER OPEN copy is still visible');
  return state;
}

async function prepareSlot10(page) {
  await page.locator('#btn-board').click();
  await waitForScreen(page, 'leaderboard', '#screen-board');
  await page.locator('#board-tab-steady').click();
  await page.waitForFunction(
    () => {
      const tab = document.getElementById('board-tab-steady');
      const loading = document.getElementById('board-loading');
      const rows = Array.from(document.querySelectorAll('#board-list .board-row'));
      return (
        !!tab &&
        tab.classList.contains('is-active') &&
        tab.getAttribute('aria-selected') === 'true' &&
        (!loading || loading.hidden) &&
        rows.length === 2 &&
        document.querySelectorAll('#board-list .board-row__steady').length === 2
      );
    },
    null,
    { timeout: 10000 },
  );
  await settle(page);

  const state = await page.evaluate(() => ({
    tabText: document.getElementById('board-tab-steady')?.textContent?.trim() ?? '',
    tabActive: document.getElementById('board-tab-steady')?.classList.contains('is-active') ?? false,
    tabSelected: document.getElementById('board-tab-steady')?.getAttribute('aria-selected') ?? '',
    tabs: Array.from(document.querySelectorAll('#screen-board .board-tab')).map((el) => el.textContent?.trim() ?? ''),
    rows: Array.from(document.querySelectorAll('#board-list .board-row')).map((row) => ({
      text: row.innerText.replace(/\s+/g, ' ').trim(),
      steady: !!row.querySelector('.board-row__steady'),
      mine: row.classList.contains('is-me'),
    })),
    meLine: document.getElementById('board-me')?.textContent?.trim() ?? '',
    whoLine: document.getElementById('board-username')?.textContent?.trim() ?? '',
    loadingHidden: document.getElementById('board-loading')?.hidden === true,
    errorHidden: document.getElementById('board-error')?.hidden === true,
    offlineHidden: document.getElementById('board-offline')?.hidden === true,
    offlineNoteHidden: document.getElementById('board-offline-note')?.hidden === true,
  }));
  assert(state.tabText === 'STEADY FIELD', `slot 10: steady tab text is ${JSON.stringify(state.tabText)}`);
  assert(state.tabActive && state.tabSelected === 'true', 'slot 10: STEADY FIELD tab is not selected');
  assert(
    JSON.stringify(state.tabs) === JSON.stringify(['THIS WEEK', 'TODAY', 'ALL TIME', 'STEADY FIELD']),
    `slot 10: tab list is ${JSON.stringify(state.tabs)}`,
  );
  assert(state.rows.length === 2, `slot 10: expected 2 rows, found ${state.rows.length}`);
  assert(
    state.rows[0].text.includes('TESTPILOT') &&
      state.rows[0].text.includes('YOU') &&
      state.rows[0].text.includes('55') &&
      state.rows[0].mine,
    `slot 10: row 1 is ${JSON.stringify(state.rows[0].text)}`,
  );
  assert(
    state.rows[1].text.includes('RIVAL01') && state.rows[1].text.includes('24') && !state.rows[1].mine,
    `slot 10: row 2 is ${JSON.stringify(state.rows[1].text)}`,
  );
  assert(state.rows.every((row) => row.steady), 'slot 10: expected Steady tags on both rows');
  assert(
    state.meLine === 'YOUR BEST · RANK 1 · 55 PTS · TESTPILOT',
    `slot 10: best line is ${JSON.stringify(state.meLine)}`,
  );
  assert(state.whoLine === 'PLAYING AS TESTPILOT', `slot 10: who line is ${JSON.stringify(state.whoLine)}`);
  assert(
    state.loadingHidden && state.errorHidden && state.offlineHidden && state.offlineNoteHidden,
    'slot 10: loading/error/offline UI is visible',
  );
  return state;
}

async function getQuickLiveState(page) {
  return page.evaluate(() => {
    const visible = (el) => {
      if (!el || el.closest('[hidden]')) return false;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return (
        r.width > 0 &&
        r.height > 0 &&
        cs.display !== 'none' &&
        cs.visibility !== 'hidden' &&
        cs.opacity !== '0'
      );
    };
    const screen = document.getElementById('screen-quick');
    const result = document.getElementById('duel-result');
    const tag = document.getElementById('quick-hud-tag')?.textContent?.trim() ?? '';
    const parseScore = (id, prefix) => {
      const text = document.getElementById(id)?.textContent?.trim() ?? '';
      if (!text.startsWith(prefix)) return -1;
      const value = Number(text.slice(prefix.length).trim());
      return Number.isFinite(value) ? value : -1;
    };
    const you = parseScore('quick-hud-you', 'You ');
    const rival = parseScore('quick-hud-rival', 'Opponent ');
    const timer = document.getElementById('quick-hud-timer')?.textContent?.trim() ?? '';
    const parts = timer.split(':').map(Number);
    const timerSeconds = parts.length === 2 && parts.every(Number.isFinite) ? parts[0] * 60 + parts[1] : -1;
    const live =
      !!screen &&
      screen.classList.contains('show') &&
      screen.classList.contains('is-race') &&
      !screen.classList.contains('is-duel-result') &&
      !!result &&
      result.hidden === true &&
      tag === 'Quick Match' &&
      document.getElementById('app')?.dataset.state === 'quick';
    return {
      live,
      you,
      rival,
      timer,
      timerSeconds,
      tag,
      screenClass: screen?.className ?? '',
      resultHidden: result?.hidden === true,
      resultShown: result?.hidden === false,
      paused: document.getElementById('screen-pause')?.classList.contains('show') ?? false,
      hudVisible: visible(document.getElementById('quick-hud')),
      offlineNoteHidden: document.getElementById('quick-offline-note')?.hidden === true,
      searchPanelHidden: document.getElementById('quick-panel-search')?.hidden === true,
      readyPanelHidden: document.getElementById('quick-panel-ready')?.hidden === true,
      resultPanelHidden: document.getElementById('quick-panel-result')?.hidden === true,
      waitingPanelHidden: document.getElementById('quick-panel-waiting')?.hidden === true,
      offlinePanelHidden: document.getElementById('quick-panel-offline')?.hidden === true,
      countdownOn: document.getElementById('quick-countdown')?.classList.contains('is-on') ?? false,
      countdownText: document.getElementById('quick-countdown')?.textContent?.trim() ?? '',
      visibleActionButtons: Array.from(document.querySelectorAll('#quick-actionbar button'))
        .filter(visible)
        .map((el) => el.id),
      bootErrorHidden: document.getElementById('boot-error')?.hidden === true,
    };
  });
}

function quickLiveReady(state) {
  return (
    state.live &&
    state.hudVisible &&
    state.you > 0 &&
    state.rival > 0 &&
    state.timerSeconds >= 280 &&
    state.timerSeconds <= 300 &&
    state.resultHidden &&
    !state.paused &&
    state.offlineNoteHidden &&
    state.searchPanelHidden &&
    state.readyPanelHidden &&
    state.resultPanelHidden &&
    state.waitingPanelHidden &&
    state.offlinePanelHidden &&
    !state.countdownOn &&
    state.countdownText === '' &&
    state.visibleActionButtons.length === 0 &&
    state.bootErrorHidden
  );
}

async function waitForQuickLive(pageA, pageB, timeoutMs = 10000) {
  const started = Date.now();
  let last = null;
  while (Date.now() - started < timeoutMs) {
    const [a, b] = await Promise.all([getQuickLiveState(pageA), getQuickLiveState(pageB)]);
    last = { a, b };
    if (quickLiveReady(a) && quickLiveReady(b)) return last;
    if (a.resultShown || b.resultShown) {
      throw new Error(`slot 4: run ended before live capture: A ${JSON.stringify(a)}, B ${JSON.stringify(b)}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  throw new Error(`slot 4: timed out waiting for live race with both scores: ${JSON.stringify(last)}`);
}

async function runSlot4Attempt(browser, baseUrl, outDir, device, workerEnv, attempt) {
  const ipBase = 210 + attempt * 10;
  const a = await createSeededPage(browser, baseUrl, device, workerEnv, 'TESTPILOT', `198.51.100.${ipBase}`);
  const b = await createSeededPage(browser, baseUrl, device, workerEnv, 'RIVAL01', `198.51.100.${ipBase + 1}`);
  try {
    await a.page.locator('#btn-quick').click();
    await waitForScreen(a.page, 'quick', '#screen-quick');
    await a.page.waitForTimeout(200);
    await b.page.locator('#btn-quick').click();
    await waitForScreen(b.page, 'quick', '#screen-quick');
    await a.page.waitForFunction(
      () => {
        const ready = document.getElementById('quick-panel-ready');
        return (
          !!ready &&
          !ready.hidden &&
          document.getElementById('quick-ready-you')?.textContent?.trim().endsWith('TESTPILOT') &&
          document.getElementById('quick-ready-rival')?.textContent?.trim() === 'RIVAL01' &&
          !!document.getElementById('btn-quick-ready')
        );
      },
      null,
      { timeout: 15000 },
    );
    await b.page.waitForFunction(
      () => {
        const ready = document.getElementById('quick-panel-ready');
        return (
          !!ready &&
          !ready.hidden &&
          document.getElementById('quick-ready-you')?.textContent?.trim().endsWith('RIVAL01') &&
          document.getElementById('quick-ready-rival')?.textContent?.trim() === 'TESTPILOT'
        );
      },
      null,
      { timeout: 15000 },
    );

    const readyA = await a.page.evaluate(() => {
      const visible = (el) => {
        if (!el || el.closest('[hidden]')) return false;
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0';
      };
      const btn = document.getElementById('btn-quick-ready');
      const r = btn?.getBoundingClientRect();
      const youRaw = document.getElementById('quick-ready-you')?.textContent?.trim() ?? '';
      return {
        readyVisible: document.getElementById('quick-panel-ready')?.hidden === false,
        youText: youRaw,
        you: youRaw.replace(/^You\s+/, '').trim(),
        rival: document.getElementById('quick-ready-rival')?.textContent?.trim() ?? '',
        names: document.querySelector('#quick-panel-ready .quick-names')?.innerText.replace(/\s+/g, ' ').trim() ?? '',
        status: document.getElementById('quick-ready-status')?.innerText.replace(/\s+/g, ' ').trim() ?? '',
        buttonVisible: visible(btn),
        buttonText: btn?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
        buttonDisabled: btn?.disabled === true,
        buttonInside:
          !!r && r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight,
      };
    });
    const readyB = await b.page.evaluate(() => {
      const visible = (el) => {
        if (!el || el.closest('[hidden]')) return false;
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0';
      };
      const youRaw = document.getElementById('quick-ready-you')?.textContent?.trim() ?? '';
      return {
        readyVisible: document.getElementById('quick-panel-ready')?.hidden === false,
        youText: youRaw,
        you: youRaw.replace(/^You\s+/, '').trim(),
        rival: document.getElementById('quick-ready-rival')?.textContent?.trim() ?? '',
        status: document.getElementById('quick-ready-status')?.innerText.replace(/\s+/g, ' ').trim() ?? '',
        buttonVisible: visible(document.getElementById('btn-quick-ready')),
      };
    });
    assert(readyA.readyVisible && readyA.you === 'TESTPILOT' && readyA.rival === 'RIVAL01', `slot 4: host ready panel is ${JSON.stringify(readyA)}`);
    assert(
      readyA.buttonVisible && readyA.buttonInside && !readyA.buttonDisabled && readyA.buttonText === 'Start duel',
      `slot 4: host Start duel button is ${JSON.stringify(readyA)}`,
    );
    assert(readyB.readyVisible && readyB.you === 'RIVAL01' && readyB.rival === 'TESTPILOT', `slot 4: guest ready panel is ${JSON.stringify(readyB)}`);
    assert(!readyB.buttonVisible, 'slot 4: guest can see the host Start duel button');

    await a.page.locator('#btn-quick-ready').click();
    await a.page.keyboard.down('ArrowLeft');
    await b.page.keyboard.down('ArrowLeft');
    await waitForQuickLive(a.page, b.page, 10000);
    const live = await Promise.all([getQuickLiveState(a.page), getQuickLiveState(b.page)]);

    const file = path.join(outDir, `slot-04-${device.name}.png`);
    const label = `slot 4 ${device.name}`;
    await a.page.screenshot({ path: file, fullPage: false });
    const dims = pngSize(file);
    assert(dims, `${label}: output is not a PNG (${file})`);
    assert(
      dims.width === device.expected.width && dims.height === device.expected.height,
      `${label}: PNG is ${dims.width}x${dims.height}, expected ${device.expected.width}x${device.expected.height} (${file})`,
    );
    const post = await Promise.all([getQuickLiveState(a.page), getQuickLiveState(b.page)]);
    assert(quickLiveReady(post[0]) && quickLiveReady(post[1]), `slot 4: race ended during capture: ${JSON.stringify(post)}`);

    const commonA = await checkCommon(a.page, label);
    const commonB = await checkCommon(b.page, `${label} rival`);
    assert(a.pageErrors.length === 0, `${label}: page errors: ${a.pageErrors.join(' | ')}`);
    assert(b.pageErrors.length === 0, `${label} rival: page errors: ${b.pageErrors.join(' | ')}`);
    assert(commonA.lang === 'en' && commonB.lang === 'en', `${label}: html lang is not en`);
    await checkFraming(a.page, label, 4);
    assert(!/computer/i.test(commonA.text), `${label}: Computer label is visible in the live race`);
    const state = { readyA, readyB, liveA: live[0], liveB: live[1], postA: post[0], postB: post[1] };
    console.log(
      `${path.relative(ROOT, file)}  ${dims.width}x${dims.height}  ${statSync(file).size} bytes  ${device.label}`,
    );
    console.log(
      `slot 4 ${device.name} live: ${live[0].you} vs ${live[0].rival}, timer ${live[0].timer}, ${readyA.names}`,
    );
    return {
      slot: 4,
      device: device.name,
      file,
      width: dims.width,
      height: dims.height,
      bytes: statSync(file).size,
      state,
    };
  } finally {
    await a.context.close().catch(() => {});
    await b.context.close().catch(() => {});
  }
}

async function captureSlot4(browser, baseUrl, outDir, device, workerEnv) {
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return await runSlot4Attempt(browser, baseUrl, outDir, device, workerEnv, attempt);
    } catch (error) {
      lastError = error;
      if (attempt < 3) {
        console.log(`slot 4 ${device.name}: attempt ${attempt} failed (${error?.message || error}); retrying`);
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
    }
  }
  throw lastError;
}

async function routeApi(route, workerEnv) {
  const req = route.request();
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers())) {
    if (key === 'host' || key === 'content-length') continue;
    headers.set(key, value);
  }
  const body = req.postDataBuffer();
  const request = new Request(req.url(), {
    method: req.method(),
    headers,
    ...(body && body.length > 0 ? { body } : {}),
  });
  const response = await worker.fetch(request, workerEnv);
  const responseHeaders = Object.fromEntries(response.headers.entries());
  await route.fulfill({
    status: response.status,
    headers: responseHeaders,
    body: Buffer.from(await response.arrayBuffer()),
  });
}

async function createSeededPage(browser, baseUrl, device, workerEnv, username = 'TESTPILOT', clientIp = null) {
  const context = await browser.newContext({
    viewport: device.viewport,
    deviceScaleFactor: device.deviceScaleFactor,
    isMobile: true,
    hasTouch: true,
    locale: 'en-US',
    colorScheme: 'dark',
    serviceWorkers: 'block',
    ...(clientIp ? { extraHTTPHeaders: { 'cf-connecting-ip': clientIp } } : {}),
  });
  // The release build may set VITE_API_BASE_URL to the production Worker. Route every
  // /api/ call to the local Worker with the seeded in-memory D1, like the 4b39eed set.
  await context.route('**/api/**', (route) => routeApi(route, workerEnv));
  const save = makeSave();
  const campaign = makeCampaign();
  await context.addInitScript(initScript(save, campaign, username));
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(String(err?.message || err)));
  await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'menu', null, {
    timeout: 15000,
  });
  await settle(page);
  return { context, page, pageErrors };
}

async function capture(browser, baseUrl, outDir, device, slot, workerEnv) {
  const { context, page, pageErrors } = await createSeededPage(browser, baseUrl, device, workerEnv);
  try {
    let state;
    if (slot === 1) state = await prepareSlot1(page);
    else if (slot === 2) state = await prepareSlot2(page);
    else if (slot === 3) state = await prepareSlot3(page, device);
    else if (slot === 5) state = await prepareSlot5(page, device);
    else if (slot === 6) state = await prepareSlot6(page, device);
    else if (slot === 7) state = await prepareSlot7(page);
    else if (slot === 8) state = await prepareSlot8(page);
    else if (slot === 9) state = await prepareSlot9(page);
    else if (slot === 10) state = await prepareSlot10(page);
    else throw new Error(`Unsupported slot ${slot}`);

    const label = `slot ${slot} ${device.name}`;
    const common = await checkCommon(page, label);
    assert(pageErrors.length === 0, `${label}: page errors: ${pageErrors.join(' | ')}`);
    assert(common.lang === 'en', `${label}: html lang is ${JSON.stringify(common.lang)}, expected en`);
    await checkFraming(page, label, slot);

    const file = path.join(outDir, `slot-${String(slot).padStart(2, '0')}-${device.name}.png`);
    await page.screenshot({ path: file, fullPage: false });
    const dims = pngSize(file);
    assert(dims, `${label}: output is not a PNG (${file})`);
    assert(
      dims.width === device.expected.width && dims.height === device.expected.height,
      `${label}: PNG is ${dims.width}x${dims.height}, expected ${device.expected.width}x${device.expected.height} (${file})`,
    );
    console.log(
      `${path.relative(ROOT, file)}  ${dims.width}x${dims.height}  ${statSync(file).size} bytes  ${device.label}`,
    );
    return { slot, device: device.name, file, width: dims.width, height: dims.height, bytes: statSync(file).size, state };
  } finally {
    await page.close().catch(() => {});
    await context.close().catch(() => {});
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }
  if (!existsSync(path.join(opts.dist, 'index.html'))) {
    throw new Error(`dist/index.html not found in ${opts.dist}. Run npm run build first.`);
  }
  if (path.resolve(opts.out) === path.resolve(FINAL_DIR)) {
    console.log('Note: writing directly to store/screenshots-final. The approved set will be overwritten.');
  }
  mkdirSync(opts.out, { recursive: true });

  const workerEnv = await seedWorker();
  const { server, port, distRoot } = await startServer(opts.dist, workerEnv, opts.port);
  const baseUrl = `http://127.0.0.1:${port}`;
  console.log(`Serving ${path.relative(ROOT, distRoot) || '.'} at ${baseUrl} with local worker /api/`);
  console.log(`Writing slots ${SLOTS.join(', ')} to ${path.relative(ROOT, opts.out) || '.'}`);

  let browser;
  try {
    browser = await chromium.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
      env: libEnv(),
    });
    const results = [];
    for (const slot of SLOTS) {
      for (const device of DEVICES) {
        if (slot === 4) results.push(await captureSlot4(browser, baseUrl, opts.out, device, workerEnv));
        else results.push(await capture(browser, baseUrl, opts.out, device, slot, workerEnv));
      }
    }
    console.log(`\nCaptured ${results.length} PNGs:`);
    for (const r of results) {
      console.log(`  ${path.basename(r.file)}  ${r.width}x${r.height}  ${r.bytes} bytes`);
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((error) => {
  console.error(`Store slot capture failed: ${error?.message || error}`);
  process.exitCode = 1;
});
