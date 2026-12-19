#!/usr/bin/env node
/**
 * Browser regression test for the Game Over name prompt against the local Worker.
 *
 * Starts a local HTTP server that runs the real `hosting/worker.js` with an
 * in-memory SQLite D1 shim, and a Vite dev server for the app. The page points
 * its API base at the local Worker. The test finishes a run, types a name,
 * submits it, opens the leaderboard, reloads, and checks the row is still there.
 * It also checks the Game Over card layout at 390x844 and 360x640 in EN and ZH.
 *
 * Run: node tests/browser/gameover-name-submit.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';
import worker, { resetRateLimitMemory } from '../../hosting/worker.js';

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
    const conf = path.join(os.tmpdir(), 'neon-fonts-gameover-proof.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-gameover-proof');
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
    return { success: true, meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } };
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
        out.push({ success: true, meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } });
      }
      this.db.exec('COMMIT');
      return out;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
}

const env = {
  DB: new FakeD1(),
  ASSETS: {
    async fetch() {
      return new Response('not found', { status: 404, headers: { 'content-type': 'text/plain' } });
    },
  },
};

const WORKER_PORT = Number(process.env.GAMEOVER_WORKER_PORT || 3232);
const workerBase = `http://127.0.0.1:${WORKER_PORT}`;

async function startWorkerServer() {
  const server = http.createServer(async (req, res) => {
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const url = `${workerBase}${req.url || '/'}`;
      const headers = { ...req.headers };
      const hasBody = req.method !== 'GET' && req.method !== 'HEAD' && chunks.length > 0;
      const request = new Request(url, {
        method: req.method,
        headers,
        body: hasBody ? Buffer.concat(chunks) : undefined,
      });
      const response = await worker.fetch(request, env);
      const outHeaders = {};
      response.headers.forEach((value, key) => {
        outHeaders[key] = value;
      });
      res.writeHead(response.status, outHeaders);
      if (req.method === 'HEAD') res.end();
      else res.end(Buffer.from(await response.arrayBuffer()));
    } catch (error) {
      res.writeHead(500, { 'content-type': 'text/plain' });
      res.end(String(error));
    }
  });
  await new Promise((resolve) => server.listen(WORKER_PORT, '127.0.0.1', resolve));
  return server;
}

const workerServer = await startWorkerServer();
resetRateLimitMemory();
// First request creates the schema in the in-memory D1.
const seedRes = await worker.fetch(new Request(`${workerBase}/api/scores?period=all`), env);
assert.equal(seedRes.status, 200);

const NOW = Date.now();
const TODAY_UTC = new Date(NOW).toISOString().slice(0, 10);
const DEMO_ROWS = [
  { name: 'Adong', score: 5231, mode: 'infinite', createdAt: NOW - 4 * 60 * 1000 },
  { name: 'MERGEPROOF', score: 2834, mode: 'infinite', createdAt: NOW - 3 * 60 * 1000 },
];
for (const row of DEMO_ROWS) {
  env.DB.db
    .prepare('INSERT INTO scores (name, score, mode, created_at, day, verified) VALUES (?, ?, ?, ?, ?, 1)')
    .run(row.name, row.score, row.mode, row.createdAt, TODAY_UTC);
}

const VITE_PORT = Number(process.env.GAMEOVER_PROOF_PORT || 3231);
const appBase = `http://127.0.0.1:${VITE_PORT}`;
const localVite = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
const viteBin = fs.existsSync(localVite) ? localVite : path.resolve(ROOT, '..', '..', 'node_modules', 'vite', 'bin', 'vite.js');
const vite = spawn(process.execPath, [viteBin, '--host', '127.0.0.1', '--port', String(VITE_PORT), '--strictPort'], {
  cwd: ROOT,
  stdio: ['ignore', 'pipe', 'pipe'],
  env: libEnv(),
});
let viteLog = '';
vite.stdout.on('data', (d) => (viteLog += d.toString()));
vite.stderr.on('data', (d) => (viteLog += d.toString()));
async function waitForVite() {
  for (let i = 0; i < 160; i++) {
    if (vite.exitCode !== null) throw new Error(`vite exited early:\n${viteLog}`);
    try {
      const res = await fetch(appBase + '/', { cache: 'no-store' });
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`vite did not start:\n${viteLog}`);
}
await waitForVite();

const SEED_SAVE = {
  v: 3,
  best: 12000,
  sparks: 500,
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
  reduceMotion: false,
  reduceMotionAt: NOW,
  haptics: false,
  hapticsAt: NOW,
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

function initScript(lang) {
  return `(() => { try {
    window.__NEON_DODGE_API_BASE__ = ${JSON.stringify(workerBase)};
    localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
    if (!localStorage.getItem('neonDodge.save')) {
      const s = ${JSON.stringify(SEED_SAVE)};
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
}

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

const TX = {
  en: {
    publicLine: 'Your name and score show on the public leaderboard.',
    noRun: 'NO RUN FROM YOU THIS WEEK YET',
  },
  zh: {
    publicLine: '昵称和分数会显示在公开排行榜上。',
    noRun: '你本周还没有成绩',
  },
};

async function openApp({ width, height, lang }) {
  const isMobile = width < 600;
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile,
    hasTouch: isMobile,
    deviceScaleFactor: 1,
  });
  await context.addInitScript(initScript(lang));
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  await page.goto(appBase + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15000,
  });
  return { context, page, errors };
}

const screenOf = (page) => page.evaluate(() => window.__neonDodge.debugState().screen);
async function waitScreen(page, screen, timeout = 8000) {
  await page.waitForFunction((s) => window.__neonDodge.debugState().screen === s, screen, { timeout });
}
async function openBoard(page) {
  await page.locator('#btn-board').click();
  await page.waitForFunction(() => document.getElementById('screen-board')?.classList.contains('show'), { timeout: 6000 });
  await page.waitForFunction(() => document.querySelectorAll('#board-list .board-row').length > 0, { timeout: 8000 });
  return page.evaluate(() => ({
    names: [...document.querySelectorAll('#board-list .board-row .board-row__name-text')].map((el) => el.textContent ?? ''),
    meLine: document.getElementById('board-me')?.textContent ?? '',
    own: document.querySelector('#board-list .board-row.is-me .board-row__name-text')?.textContent ?? '',
    ownScore: document.querySelector('#board-list .board-row.is-me .board-row__score')?.textContent ?? '',
    rows: document.querySelectorAll('#board-list .board-row').length,
  }));
}
async function closeBoardToMenu(page) {
  await page.locator('#btn-board-close').click();
  await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'menu', { timeout: 5000 });
}

async function measureOverCard(page) {
  return page.evaluate(() => {
    const R = (el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
    };
    const card = document.getElementById('over-card');
    const extra = document.getElementById('over-extra');
    const form = document.getElementById('over-name');
    const input = document.getElementById('over-name-input');
    const save = document.getElementById('over-name-save');
    const skip = document.getElementById('over-name-skip');
    const label = form?.querySelector('.name-form__label');
    const pub = document.getElementById('over-name-public');
    const cr = card.getBoundingClientRect();
    const inside = (r) => r.x >= cr.left - 0.5 && r.right <= cr.right + 0.5 && r.y >= cr.top - 0.5 && r.bottom <= cr.bottom + 0.5;
    const rects = { input: R(input), save: R(save), skip: R(skip), label: R(label), pub: R(pub), card: R(card) };
    return {
      vw: innerWidth,
      vh: innerHeight,
      docSW: document.documentElement.scrollWidth,
      extraDisplay: getComputedStyle(extra).display,
      formDisplay: getComputedStyle(form).display,
      formHidden: form.hidden,
      extraHiddenAttr: extra.hidden,
      cardScrollOverflow: card.scrollHeight - card.clientHeight,
      inputValue: input.value,
      rects,
      inputInside: inside(rects.input),
      saveInside: inside(rects.save),
      skipInside: inside(rects.skip),
      labelInside: inside(rects.label),
      pubInside: inside(rects.pub),
      cardFits:
        rects.card.x >= -0.5 &&
        rects.card.right <= innerWidth + 0.5 &&
        rects.card.y >= -0.5 &&
        rects.card.bottom <= innerHeight + 0.5,
      noInputSaveOverlap: rects.input.right <= rects.save.x + 0.5,
      labelNoClip: label.scrollWidth <= label.clientWidth + 1,
      pubNoClip: pub.scrollWidth <= pub.clientWidth + 1,
      pubText: pub.textContent ?? '',
      labelText: label.textContent ?? '',
    };
  });
}

function checkCardLayout(m, scope, lang) {
  eq(m.docSW <= m.vw + 1, true, `${scope}: no horizontal overflow (${m.docSW} vs ${m.vw})`);
  ok(m.extraDisplay !== 'none', `${scope}: #over-extra is visible on the run-end card (${m.extraDisplay})`);
  ok(m.formDisplay !== 'none' && !m.formHidden, `${scope}: name form is visible`);
  eq(m.extraHiddenAttr, false, `${scope}: #over-extra is not hidden`);
  ok(m.cardFits, `${scope}: Game Over card fits the viewport (${JSON.stringify(m.rects.card)})`);
  ok(m.cardScrollOverflow <= 1, `${scope}: card content is not cut or scrolling (${m.cardScrollOverflow}px)`);
  ok(m.rects.input.w > 100 && m.rects.input.h >= 44, `${scope}: name input is visible and tappable (${m.rects.input.w}x${m.rects.input.h})`);
  ok(m.rects.save.w >= 44 && m.rects.save.h >= 44, `${scope}: SAVE button is tappable`);
  ok(m.rects.skip.w > 0 && m.rects.skip.h >= 28, `${scope}: SKIP button is visible and tappable (${m.rects.skip.w}x${m.rects.skip.h})`);
  ok(
    m.inputInside && m.saveInside && m.skipInside && m.labelInside && m.pubInside,
    `${scope}: name form stays inside the card (${JSON.stringify({ input: m.inputInside, save: m.saveInside, skip: m.skipInside, label: m.labelInside, pub: m.pubInside, rects: m.rects })}`,
  );
  ok(m.noInputSaveOverlap, `${scope}: name input and SAVE button do not overlap`);
  ok(m.labelNoClip && m.pubNoClip, `${scope}: name prompt text is not clipped`);
  eq(m.pubText, TX[lang].publicLine, `${scope}: public name line copy matches ${lang}`);
  ok(m.labelText.length > 0, `${scope}: name prompt label is present`);
}

async function startRunAndGameOver(page) {
  // Clear the Worker per-IP run debounce so each layout scope gets a real ticket.
  resetRateLimitMemory();
  env.DB.db.exec('DELETE FROM rate_limits; DELETE FROM rate_limit_counters;');
  const ticketPromise = page.waitForResponse((r) => r.url().includes('/api/runs/start') && r.request().method() === 'POST', {
    timeout: 10000,
  });
  await page.locator('#btn-start').click();
  await waitScreen(page, 'playing');
  const ticketRes = await ticketPromise;
  const ticket = await ticketRes.json();
  ok(ticketRes.status() === 200 && ticket.ok === true && typeof ticket.runId === 'string', `run ticket issued (${ticketRes.status()})`);
  await page.waitForTimeout(200);
  await page.evaluate(() => window.__neonDodge.debugKill(300));
  await waitScreen(page, 'gameover');
  await page.locator('#over-name-input').waitFor({ state: 'visible', timeout: 6000 });
  // The run-end tap guard ignores pointer clicks for 150 ms after Game Over appears.
  await page.waitForTimeout(220);
}

try {
  // 1. Full flow at 390x844 EN against the local Worker.
  {
    const scope = 'EN 390x844';
    const lang = 'en';
    const { context, page, errors } = await openApp({ width: 390, height: 844, lang });
    try {
      const before = await openBoard(page);
      ok(before.names.includes('Adong') && before.names.includes('MERGEPROOF'), `${scope}: demo names are on the board`);
      eq(before.own, '', `${scope}: no own row before submit`);
      eq(before.meLine, TX[lang].noRun, `${scope}: board shows the no-run line before submit`);
      await closeBoardToMenu(page);

      await startRunAndGameOver(page);
      const beforeSubmit = await measureOverCard(page);
      checkCardLayout(beforeSubmit, `${scope} before submit`, lang);

      const postPromise = page.waitForResponse(
        (r) => r.url().includes('/api/scores') && r.request().method() === 'POST',
        { timeout: 10000 },
      );
      await page.locator('#over-name-input').fill('AceProof');
      await page.locator('#over-name-save').click();
      const postRes = await postPromise;
      const postBody = JSON.parse(postRes.request().postData() || '{}');
      const postJson = await postRes.json();
      eq(postRes.status(), 200, `${scope}: POST /api/scores status`);
      eq(postJson.ok, true, `${scope}: POST /api/scores ok`);
      eq(postBody.name, 'AceProof', `${scope}: POST sends the typed name`);
      eq(postBody.score, 300, `${scope}: POST sends the run score`);
      ok(typeof postBody.runId === 'string' && postBody.runId.startsWith('run_'), `${scope}: POST sends the run ticket`);
      ok(postJson.rank >= 1, `${scope}: POST returns a real rank`);

      const rowsInDb = env.DB.db.prepare('SELECT name, score, verified FROM scores WHERE name = ?').all('AceProof');
      eq(rowsInDb.length, 1, `${scope}: local Worker DB has one submitted row`);
      eq(rowsInDb[0].verified, 1, `${scope}: submitted row is verified on the local Worker`);
      eq(rowsInDb[0].score, 300, `${scope}: local Worker stored the score`);

      await page.waitForFunction(() => document.getElementById('over-name')?.hidden === true, { timeout: 5000 });
      await page.waitForFunction(() => {
        const el = document.getElementById('over-rank');
        return !!el && !el.hidden && (el.textContent ?? '').includes('RANK');
      }, { timeout: 5000 });
      const rankText = await page.locator('#over-rank').textContent();
      eq(postJson.rank, 3, `${scope}: submitted score ranks behind the two demo rows`);
      ok((rankText ?? '').startsWith(`RANK ${postJson.rank} ·`), `${scope}: rank line appears on the card (${rankText})`);
      const afterSubmit = await measureOverCard(page);
      ok(afterSubmit.extraDisplay !== 'none', `${scope}: rank line stays visible on the run-end card`);
      ok(afterSubmit.cardFits && afterSubmit.cardScrollOverflow <= 1, `${scope}: card stays clean after submit`);

      await page.waitForTimeout(300);
      await page.locator('#btn-over-close').click();
      await waitScreen(page, 'menu');
      const board = await openBoard(page);
      ok(board.names.includes('Adong') && board.names.includes('MERGEPROOF'), `${scope}: demo names stay on the board`);
      eq(board.own, 'AceProof', `${scope}: own row name renders on the leaderboard`);
      eq(board.ownScore, '300', `${scope}: own row score renders on the leaderboard`);
      ok(
        board.meLine.includes('AceProof') && board.meLine.includes(`RANK ${postJson.rank} `),
        `${scope}: own rank line updates (${board.meLine})`,
      );

      // Reload: the submitted row must still be there from the local Worker DB.
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
        timeout: 15000,
      });
      const afterReload = await openBoard(page);
      eq(afterReload.own, 'AceProof', `${scope}: own row is still on the board after reload`);
      eq(afterReload.ownScore, '300', `${scope}: own score is still on the board after reload`);
      ok(afterReload.names.includes('Adong') && afterReload.names.includes('MERGEPROOF'), `${scope}: demo names still show after reload`);

      const apiRes = await fetch(`${workerBase}/api/scores?period=week&name=AceProof`);
      const apiJson = await apiRes.json();
      ok(apiJson.rows.some((r) => r.name === 'AceProof' && r.score === 300), `${scope}: Worker GET returns the submitted row`);
      ok(apiJson.me && apiJson.me.name === 'AceProof' && apiJson.me.score === 300, `${scope}: Worker GET returns the own row`);
      eq(errors.length, 0, `${scope}: no page errors (${errors.join('; ')})`);
      console.log(`PASS ${scope}: name field visible, POST ${postRes.status()}, own row rendered and kept after reload`);
    } finally {
      await Promise.race([context.close().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 1000))]);
    }
  }

  // 2. Layout check at 390x844 and 360x640, EN and ZH (name prompt visible, no cut text).
  const layouts = [
    { width: 390, height: 844, lang: 'zh' },
    { width: 360, height: 640, lang: 'en' },
    { width: 360, height: 640, lang: 'zh' },
  ];
  for (const cfg of layouts) {
    const lang = cfg.lang;
    const scope = `${lang.toUpperCase()} ${cfg.width}x${cfg.height}`;
    const { context, page, errors } = await openApp(cfg);
    try {
      await startRunAndGameOver(page);
      const m = await measureOverCard(page);
      checkCardLayout(m, scope, lang);
      if (lang === 'zh') {
        ok(m.labelText.includes('保存你的成绩'), `${scope}: name prompt label is translated (${m.labelText})`);
      }
      eq(errors.length, 0, `${scope}: no page errors (${errors.join('; ')})`);
      console.log(`PASS ${scope}: name prompt visible, card ${m.rects.card.w.toFixed(0)}x${m.rects.card.h.toFixed(0)}, scrollOverflow=${m.cardScrollOverflow}`);
    } finally {
      await Promise.race([context.close().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 1000))]);
    }
  }

  console.log(`\nGAMEOVER NAME SUBMIT BROWSER TEST: PASS (${checks} assertions)`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await Promise.race([browser.close().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 1000))]);
  vite.kill('SIGKILL');
  workerServer.closeAllConnections?.();
  workerServer.close();
  await new Promise((resolve) => setTimeout(resolve, 200));
  process.exit(process.exitCode ?? 0);
}
