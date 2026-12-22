#!/usr/bin/env node
/**
 * Browser regression test for the phone leaderboard row layout.
 * Run after `npm run build`: node tests/browser/board-phone.mjs
 * Serves dist/ locally and mocks all /api/** requests.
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-board-phone.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-board-phone');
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
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(fs.readFileSync(file));
  } catch (e) { res.writeHead(500); res.end(String(e)); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

const NOW = Date.UTC(2026, 11, 16, 10, 0, 0);
const LONG_EN = 'MAXIMILIAN_ALEXANDRIA_99_THE_THIRD_THE_SECOND';
const LONG_ZH = '超级无敌霹雳雷霆闪电小笼包';
const SEED = {
  v: 1, best: 12345, sparks: 5000, sparksAt: NOW, owned: ['ship-starhopper'], skin: 'ship-starhopper', skinAt: NOW,
  theme: 'midnight', themeAt: NOW, daily: [], dailyHub: { claims: [], streak: 0, lastStreakDate: '', activity: { level: '', crate: '', quick: '' } },
  sound: false, soundAt: NOW, music: false, musicAt: NOW, volume: 70, volumeAt: NOW, ballSpeed: 100, ballSpeedAt: NOW,
  controls: 'drag', controlsAt: NOW, leftHanded: false, leftHandedAt: NOW, shake: 'full', shakeAt: NOW,
  reduceMotion: false, reduceMotionAt: NOW, haptics: false, hapticsAt: NOW, premiumPity: 0, premiumPityAt: NOW,
  onboarded: true, onboardedAt: NOW, badges: [],
  stats: { runs: 12, streak: 3, bestStreak: 4, lastPlayDate: '2026-12-16', matches: 2, wins: 1, sparksEarned: 10220 },
  badgeMigration: 1, updatedAt: NOW,
};
const INIT = `(() => { try {
  localStorage.setItem('neonDodge.username', 'LiveQA616');
  if (!localStorage.getItem('neonDodge.save')) {
    const s = ${JSON.stringify(SEED)};
    localStorage.setItem('neonDodge.save', JSON.stringify(s));
    localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
  }
  localStorage.removeItem('neonDodge.leaderboard');
  localStorage.removeItem('neonDodge.blockedNames');
  localStorage.setItem('nd.newsSeen', 'passD-1');
} catch (e) {} })();`;
const ROWS = [
  { rank: 1, name: 'Adong', score: 5231, mode: 'infinite', when: NOW - 1000 },
  { rank: 2, name: 'MERGEPROOF', score: 2834, mode: 'infinite', when: NOW - 2000 },
  { rank: 3, name: 'LiveQA616', score: 175, mode: 'infinite', when: NOW - 3000 },
  { rank: 4, name: 'RUNPROOF', score: 52, mode: 'infinite', when: NOW - 4000 },
  { rank: 5, name: 'REVPROOF', score: 52, mode: 'infinite', when: NOW - 5000 },
  { rank: 6, name: 'DepthProbe', score: 42, mode: 'campaign', when: NOW - 6000 },
];
const NAMES = { 0: LONG_EN, 1: '小笼包-01', 2: 'LiveQA616', 3: LONG_ZH, 4: '陈小明', 5: 'DepthProbe' };
const VIEWPORTS = [
  { name: '343x640', width: 343, height: 640, isMobile: true, hasTouch: true },
  { name: '360x640', width: 360, height: 640, isMobile: true, hasTouch: true },
  { name: '343x720', width: 343, height: 720, isMobile: true, hasTouch: true },
  { name: '360x720', width: 360, height: 720, isMobile: true, hasTouch: true },
  { name: '390x844', width: 390, height: 844, isMobile: true, hasTouch: true },
  { name: '414x844', width: 414, height: 844, isMobile: true, hasTouch: true },
  { name: '740x1024', width: 740, height: 1024, isMobile: false, hasTouch: true },
];

let checks = 0;
function ok(cond, msg) { assert.ok(cond, msg); checks++; }

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });

async function openBoard(vp, handler) {
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.isMobile, hasTouch: vp.hasTouch, deviceScaleFactor: 1 });
  await context.addInitScript(INIT);
  const json = (route, status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  await context.route('**/api/**', (route) => handler(route, new URL(route.request().url()), route.request(), json));
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  await page.goto(base + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'menu', { timeout: 15000 });
  await page.locator('#btn-board').click();
  await page.waitForFunction(() => document.getElementById('screen-board')?.classList.contains('show'), { timeout: 6000 });
  return { context, page };
}

try {
  for (const vp of VIEWPORTS) {
    const { context, page } = await openBoard(vp, (route, u, req, json) => {
      if (u.pathname === '/api/scores' && req.method() === 'GET') {
        return json(route, 200, { ok: true, rank: 3, best: 9000, rows: ROWS, total: ROWS.length });
      }
      return json(route, 200, { ok: true });
    });
    await page.waitForFunction((n) => document.querySelectorAll('#board-list .board-row').length === n, ROWS.length);
    await page.evaluate((names) => {
      const rows = [...document.querySelectorAll('#board-list .board-row')];
      for (const [i, text] of Object.entries(names)) {
        const row = rows[Number(i)];
        const nt = row?.querySelector('.board-row__name-text');
        if (nt) nt.textContent = text;
      }
    }, NAMES);
    // Let the 0.4 s card scale-in finish before measuring 44 px hit targets.
    await page.waitForFunction(() => {
      const card = document.querySelector('#screen-board .card');
      return !!card && card.getAnimations().every((a) => a.playState === 'finished');
    }, { timeout: 3000 });
    await page.waitForTimeout(150);
    const m = await page.evaluate(() => {
      const R = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; };
      const card = document.querySelector('#screen-board .card');
      const list = document.getElementById('board-list');
      const foot = document.querySelector('#screen-board .board-foot');
      const title = document.querySelector('#screen-board .board-title');
      const close = document.getElementById('btn-board-close');
      const cr = card.getBoundingClientRect();
      const tr = title.getBoundingClientRect();
      const br = close.getBoundingClientRect();
      const titleCloseOverlapW = Math.max(0, Math.min(tr.right, br.right) - Math.max(tr.left, br.left));
      const titleCloseOverlapH = Math.max(0, Math.min(tr.bottom, br.bottom) - Math.max(tr.top, br.top));
      const titleCloseIntersect = titleCloseOverlapW > 0.5 && titleCloseOverlapH > 0.5;
      const insideCard = (r) => r.left >= cr.left - 0.5 && r.right <= cr.right + 0.5 && r.top >= cr.top - 0.5 && r.bottom <= cr.bottom + 0.5;
      const rows = [...document.querySelectorAll('#board-list .board-row')].map((row, i) => {
        const name = row.querySelector('.board-row__name');
        const nt = row.querySelector('.board-row__name-text');
        const menu = row.querySelector('.row-menu-btn');
        const rr = row.getBoundingClientRect();
        const mr = menu?.getBoundingClientRect();
        const cs = getComputedStyle(nt);
        return {
          i, mine: row.classList.contains('is-me'), text: nt.textContent,
          nameW: name.getBoundingClientRect().width, nameTextW: nt.getBoundingClientRect().width,
          nameScrollW: nt.scrollWidth, nameClientW: nt.clientWidth, textOverflow: cs.textOverflow, whiteSpace: cs.whiteSpace,
          row: R(row), rowScrollX: row.scrollWidth - row.clientWidth,
          menu: menu ? R(menu) : null,
          menuInsideCard: menu ? mr.left >= cr.left - 0.5 && mr.right <= cr.right + 0.5 && mr.top >= rr.top - 0.5 && mr.bottom <= rr.bottom + 0.5 : null,
          menuVisible: menu ? mr.width >= 43 && mr.height >= 43 : false,
          menuLabel: menu ? menu.getAttribute('aria-label') : '',
          rowInsideCardX: rr.left >= cr.left - 0.5 && rr.right <= cr.right + 0.5,
        };
      });
      return {
        vw: innerWidth, vh: innerHeight, docSW: document.documentElement.scrollWidth,
        card: R(card), cardScroll: card.scrollHeight - card.clientHeight, foot: foot ? R(foot) : null,
        footText: foot ? foot.innerText.replace(/\s+/g, ' ').trim() : '',
        list: R(list), listScrollX: list.scrollWidth - list.clientWidth, listClientH: list.clientHeight,
        header: {
          title: R(title), titleText: title.textContent.trim(), titleScrollW: title.scrollWidth, titleClientW: title.clientWidth,
          close: R(close), titleCloseIntersect, titleInsideCard: insideCard(tr), closeInsideCard: insideCard(br),
        },
        rows,
      };
    });
    const scope = `${vp.name}`;
    ok(m.docSW <= vp.width + 1, `${scope}: document has no horizontal overflow`);
    ok(m.card.x >= -0.5 && m.card.right <= vp.width + 0.5 && m.card.y >= -0.5 && m.card.bottom <= vp.height + 0.5, `${scope}: board card fits viewport`);
    ok(m.foot && m.foot.h > 0 && m.footText.length > 0, `${scope}: leaderboard footer renders text`);
    ok(m.foot && m.foot.y >= m.card.y - 0.5 && m.foot.bottom <= m.card.bottom + 0.5, `${scope}: leaderboard footer stays inside the card (foot ${JSON.stringify(m.foot)} card ${JSON.stringify(m.card)})`);
    ok(m.foot && m.foot.bottom <= vp.height + 0.5, `${scope}: leaderboard footer stays in the viewport (${m.foot?.bottom})`);
    ok(m.cardScroll <= 1, `${scope}: board card does not clip its content (${m.cardScroll}px)`);
    ok(m.header.titleText === 'LEADERBOARD' && m.header.titleScrollW <= m.header.titleClientW + 1, `${scope}: board title shows its full word`);
    ok(!m.header.titleCloseIntersect, `${scope}: board title and close button do not intersect`);
    ok(m.header.titleInsideCard && m.header.closeInsideCard, `${scope}: board title and close button stay inside card`);
    ok(m.listScrollX <= 1, `${scope}: board list has no horizontal scroll (${m.listScrollX}px)`);
    for (const r of m.rows) {
      ok(r.nameW > 0, `${scope}: row ${r.i} name column width ${r.nameW} > 0`);
      ok(r.nameTextW > 0, `${scope}: row ${r.i} name text width > 0`);
      ok(r.rowScrollX <= 1, `${scope}: row ${r.i} has no horizontal overflow (${r.rowScrollX}px)`);
      ok(r.rowInsideCardX, `${scope}: row ${r.i} stays inside card horizontally`);
      ok(r.row.h <= m.listClientH + 0.5, `${scope}: row ${r.i} height ${r.row.h} fits list viewport ${m.listClientH}`);
      if (r.nameScrollW > r.nameClientW) {
        ok(r.textOverflow === 'clip' && r.whiteSpace === 'normal', `${scope}: row ${r.i} overflowing name wraps without clipping`);
      }
      if (r.mine) {
        ok(r.menu === null, `${scope}: own row has no name menu`);
      } else {
        ok(r.menu && r.menu.w >= 43 && r.menu.h >= 43 && r.menuVisible, `${scope}: row ${r.i} 44 px name menu exists`);
        ok(r.menuInsideCard === true, `${scope}: row ${r.i} name menu stays inside card and row`);
        ok(r.menuLabel.startsWith('Name options for '), `${scope}: row ${r.i} name menu is labelled`);
      }
    }
    ok(
      m.rows.some(
        (r) =>
          r.text === LONG_EN &&
          r.whiteSpace === 'normal' &&
          r.textOverflow === 'clip' &&
          r.nameScrollW <= r.nameClientW + 1 &&
          r.rowInsideCardX,
      ),
      `${scope}: 24+ char name is present and wraps inside its row without clipping`,
    );
    ok(m.rows.some((r) => r.text === '小笼包-01' && r.nameTextW > 0), `${scope}: Chinese name is readable`);
    console.log(`PASS ${scope}: nameW=${m.rows.map((r) => r.nameW.toFixed(1)).join(',')} listX=${m.listScrollX} rowX=${m.rows.map((r) => r.rowScrollX).join(',')} titleRight=${m.header.title.right} closeLeft=${m.header.close.x}`);
    await context.close();
  }

  // Empty board and error fallback at 343x640 and 343x720.
  for (const vp of VIEWPORTS.slice(0, 2)) {
    for (const mode of ['empty', 'error']) {
      const { context, page } = await openBoard(vp, (route, u, req, json) => {
        if (u.pathname === '/api/scores' && req.method() === 'GET') {
          return mode === 'empty' ? json(route, 200, { ok: true, rank: 0, best: 0, rows: [], total: 0 }) : json(route, 500, { ok: false, error: 'qa_server_error' });
        }
        return json(route, 200, { ok: true });
      });
      await page.waitForTimeout(500);
      const m = await page.evaluate(() => {
        const R = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; };
        return {
          vw: innerWidth, vh: innerHeight, docSW: document.documentElement.scrollWidth, card: R(document.querySelector('#screen-board .card')),
          emptyHidden: document.getElementById('board-empty').hidden, loadingHidden: document.getElementById('board-loading').hidden,
          errorHidden: document.getElementById('board-error').hidden,
          errorText: document.getElementById('board-error').textContent.replace(/\s+/g, ' '),
          offlineHidden: document.getElementById('board-offline').hidden, offlineVisible: !!document.getElementById('board-offline').offsetParent,
        };
      });
      if (mode === 'empty') {
        ok(m.emptyHidden === false && m.loadingHidden === true && m.errorHidden === true, `${vp.name} empty: empty message shown, loading and error hidden`);
        ok(m.offlineHidden === true, `${vp.name} empty: offline indicator hidden`);
      } else {
        ok(m.errorHidden === false && m.emptyHidden === true && m.loadingHidden === true, `${vp.name} error: error card shown, empty and loading hidden`);
        ok(m.errorText.includes('Check your connection and try again.') && m.errorText.includes('请检查网络后重试。'), `${vp.name} error: bilingual error copy shown`);
        ok(m.offlineHidden === true, `${vp.name} error: offline indicator hidden`);
      }
      ok(m.docSW <= vp.width + 1 && m.card.x >= -0.5 && m.card.right <= vp.width + 0.5 && m.card.y >= -0.5 && m.card.bottom <= vp.height + 0.5, `${vp.name} ${mode}: layout fits viewport`);
      console.log(`PASS ${vp.name} ${mode}: empty=${!m.emptyHidden} offline=${!m.offlineHidden} docSW=${m.docSW}`);
      await context.close();
    }
  }

  // REPORT and BLOCK keep working.
  {
    const vp = VIEWPORTS[1];
    const reports = [];
    const { context, page } = await openBoard(vp, (route, u, req, json) => {
      if (u.pathname === '/api/scores' && req.method() === 'GET') return json(route, 200, { ok: true, rank: 3, best: 9000, rows: ROWS, total: ROWS.length });
      if (u.pathname === '/api/report' && req.method() === 'POST') { reports.push(req.postData() || ''); return json(route, 200, { ok: true }); }
      return json(route, 200, { ok: true });
    });
    await page.waitForFunction((n) => document.querySelectorAll('#board-list .board-row').length === n, ROWS.length);
    await page.locator('#board-list .board-row').nth(0).locator('.row-menu-btn').click();
    await page.locator('#name-menu').waitFor({ state: 'visible' });
    ok(await page.locator('#btn-name-menu-report').isVisible() && await page.locator('#btn-name-menu-block').isVisible(), 'name menu shows REPORT and BLOCK');
    await page.locator('#btn-name-menu-report').click();
    await page.locator('#report-confirm').waitFor({ state: 'visible' });
    await page.locator('#btn-report-confirm').click();
    await page.waitForFunction(() => !document.getElementById('ugc-status')?.hidden, { timeout: 4000 });
    const reportBody = reports.length === 1 ? JSON.parse(reports[0]) : {};
    ok(reports.length === 1 && reportBody.name === 'Adong' && reportBody.mode === 'infinite' && /^\d{4}-\d{2}-\d{2}$/.test(reportBody.day), 'REPORT posts name, mode and day');
    ok(
      (await page.locator('#ugc-status').textContent()).includes(
        'Thank you. Your report was sent, and we check every report.',
      ),
      'REPORT shows the sent status',
    );
    const before = await page.locator('#board-list .board-row').count();
    await page.locator('#board-list .board-row').nth(1).locator('.row-menu-btn').click();
    await page.locator('#name-menu').waitFor({ state: 'visible' });
    await page.locator('#btn-name-menu-block').click();
    await page.waitForFunction((n) => document.querySelectorAll('#board-list .board-row').length === n - 1, before, { timeout: 4000 });
    ok((await page.locator('#board-list .board-row').count()) === before - 1, 'BLOCK hides the row');
    ok((await page.locator('#ugc-status').textContent()).includes('Blocked. You will not see this player.'), 'BLOCK shows the blocked status');
    console.log('PASS report/block behavior');
    await context.close();
  }
  console.log(`\nBOARD PHONE BROWSER TEST: PASS (${checks} assertions)`);
} finally {
  await browser.close();
  await new Promise((r) => server.close(r));
}
