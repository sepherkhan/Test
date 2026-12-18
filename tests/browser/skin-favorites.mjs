#!/usr/bin/env node
/**
 * Browser check for Pass F item 5 SKIN FAVORITES at 343 px and 1024 px, EN + zh.
 * Run after `npm run build`: node tests/browser/skin-favorites.mjs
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-skin-favorites.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-skin-favorites');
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

const NOW = Date.UTC(2026, 12, 18, 10, 0, 0);
const STARTER = 'ship-starhopper';
const OWNED_A = 'ship-red-comet';
const OWNED_B = 'ship-lunar-scout';
const LOCKED = 'ship-astro-blaze';

function seed(lang, { owned = [STARTER, OWNED_A, OWNED_B], reduceMotion = false, calmPlay = false } = {}) {
  return {
    v: 2, best: 12345, sparks: 5000, sparksAt: NOW, owned, skin: STARTER, skinAt: NOW,
    theme: 'midnight', themeAt: NOW, daily: [],
    dailyHub: { claims: [], streak: 0, lastStreakDate: '', activity: { level: '', crate: '', quick: '' } },
    sound: false, soundAt: NOW, music: false, musicAt: NOW, volume: 70, volumeAt: NOW,
    ballSpeed: 100, ballSpeedAt: NOW, controls: 'drag', controlsAt: NOW, leftHanded: false, leftHandedAt: NOW,
    shake: 'full', shakeAt: NOW, reduceMotion, reduceMotionAt: NOW, haptics: false, hapticsAt: NOW,
    lang, langAt: NOW, calmPlay, premiumPity: 0, premiumPityAt: NOW,
    onboarded: true, onboardedAt: NOW, badges: [],
    stats: { runs: 0, streak: 0, bestStreak: 0, lastPlayDate: '', matches: 0, wins: 0, sparksEarned: 0 },
    badgeMigration: 1, updatedAt: NOW,
  };
}

const initScript = (lang, saveSeed, favRaw = null, calm = false) => `(() => { try {
  localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
  localStorage.setItem('neonDodge.username', 'SkinFavQA718');
  if (!localStorage.getItem('neonDodge.save')) {
    localStorage.setItem('neonDodge.save', ${JSON.stringify(JSON.stringify(saveSeed))});
    localStorage.setItem('neonDodge.save.backup', ${JSON.stringify(JSON.stringify(saveSeed))});
    localStorage.removeItem('neonDodge.leaderboard');
    localStorage.removeItem('neonDodge.blockedNames');
    localStorage.removeItem('nd.colFilter');
    localStorage.removeItem('nd.colCrate');
    localStorage.removeItem('nd.colLast');
    localStorage.removeItem('nd.col.fav');
    ${favRaw === null ? '' : `localStorage.setItem('nd.col.fav', ${JSON.stringify(favRaw)});`}
  }
  ${calm ? "localStorage.setItem('nd.calmPlay', 'true');" : ''}
  localStorage.setItem('nd.newsSeen', 'passD-1');
} catch (e) {} })();`;

const TEXT = {
  en: { fav: 'Favorites', starred: 'Starred', filters: ['All', 'Favorites', 'Owned', 'Missing'] },
  zh: { fav: '收藏', starred: '已收藏', filters: ['全部', '收藏', '已拥有', '未拥有'] },
};
const VIEWPORTS = [
  { name: '343x640', width: 343, height: 640, isMobile: true, hasTouch: true },
  { name: '1024x768', width: 1024, height: 768, isMobile: false, hasTouch: false },
];
const LANGS = ['en', 'zh'];
let checks = 0;
function ok(cond, msg) { assert.ok(cond, msg); checks++; }

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });

async function openApp(vp, lang, saveSeed, { favRaw = null, calm = false } = {}) {
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.isMobile, hasTouch: vp.hasTouch, deviceScaleFactor: 1 });
  await context.addInitScript(initScript(lang, saveSeed, favRaw, calm));
  await context.route('**/api/**', (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, rows: [], total: 0, rank: 0, best: 0 }) });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  await page.goto(base + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'menu', { timeout: 15000 });
  await page.locator('#btn-collection').click();
  await page.waitForFunction(() => document.getElementById('screen-collection')?.classList.contains('show'), { timeout: 6000 });
  await page.waitForFunction(() => document.querySelectorAll('#collection-grid .col-tile').length === 410, { timeout: 8000 });
  await page.waitForTimeout(120);
  return { context, page };
}

async function openCollection(page) {
  await page.locator('#btn-collection').click();
  await page.waitForFunction(() => document.getElementById('screen-collection')?.classList.contains('show'), { timeout: 6000 });
  await page.waitForFunction(() => document.querySelectorAll('#collection-grid .col-tile').length === 410, { timeout: 8000 });
  await page.waitForTimeout(120);
}

async function readCollection(page, ownedA, locked) {
  return page.evaluate(({ ownedA, locked }) => {
    const R = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; };
    const tiles = [...document.querySelectorAll('#collection-grid .col-tile')];
    const tileA = document.querySelector(`.col-tile[data-skin="${ownedA}"]`);
    const tileLocked = document.querySelector(`.col-tile[data-skin="${locked}"]`);
    const starA = tileA?.querySelector('.col-tile__star');
    const markA = starA?.querySelector('.col-tile__star-mark');
    const nameA = tileA?.querySelector('.col-tile__name');
    const tierA = tileA?.querySelector('.col-tile__tierline');
    const cssStar = starA ? getComputedStyle(starA) : null;
    const cssMark = markA ? getComputedStyle(markA) : null;
    const filters = [...document.querySelectorAll('#collection-filters [data-filter]')].map((b) => ({
      filter: b.dataset.filter,
      pressed: b.getAttribute('aria-pressed'),
      label: (b.querySelector('.col-filter__pill')?.textContent || b.textContent || '').trim(),
      rect: R(b),
      pill: b.querySelector('.col-filter__pill') ? R(b.querySelector('.col-filter__pill')) : null,
    }));
    const card = document.querySelector('#screen-collection .col-card');
    const grid = document.getElementById('collection-grid');
    const favRaw = localStorage.getItem('nd.col.fav');
    let save = null;
    try { save = JSON.parse(localStorage.getItem('neonDodge.save') || 'null'); } catch {}
    return {
      vw: innerWidth, vh: innerHeight, docSW: document.documentElement.scrollWidth,
      card: R(card), grid: R(grid),
      tileCount: tiles.length,
      visible: tiles.filter((t) => !t.hidden).map((t) => t.dataset.skin),
      ownedStarCount: tiles.filter((t) => t.querySelector('.col-tile__star')).length,
      filters,
      tileA: tileA ? R(tileA) : null,
      tileLocked: tileLocked ? R(tileLocked) : null,
      starA: starA ? R(starA) : null,
      markA: markA ? R(markA) : null,
      nameA: nameA ? R(nameA) : null,
      tierA: tierA ? R(tierA) : null,
      starAState: starA ? {
        pressed: starA.getAttribute('aria-pressed'),
        label: starA.getAttribute('aria-label'),
        title: starA.title || '',
        srText: (starA.querySelector('.col-tile__star-label')?.textContent || '').trim(),
        starred: starA.classList.contains('is-starred'),
        animationName: cssStar?.animationName || '',
        transitionDuration: cssStar?.transitionDuration || '',
        markFill: cssMark?.fill || '',
      } : null,
      lockedHasStar: !!tileLocked?.querySelector('.col-tile__star'),
      detailOpen: document.getElementById('collection-detail')?.classList.contains('is-open') || false,
      favRaw,
      filterPref: localStorage.getItem('nd.colFilter'),
      saveV: save?.v ?? null,
      uiCalm: document.getElementById('screen-collection')?.classList.contains('is-calm-play') || false,
      uiReduce: document.getElementById('screen-collection')?.classList.contains('is-reduce-motion') || false,
    };
  }, { ownedA, locked });
}

try {
  // Main check: 343 / 1024 in EN and zh.
  for (const vp of VIEWPORTS) {
    for (const lang of LANGS) {
      const scope = `${vp.name}-${lang}`;
      const tx = TEXT[lang];
      const { context, page } = await openApp(vp, lang, seed(lang));
      let m = await readCollection(page, OWNED_A, LOCKED);

      // Layout and tile/star geometry.
      ok(m.docSW <= vp.width + 1, `${scope}: no document horizontal overflow`);
      ok(m.card.x >= -0.5 && m.card.right <= vp.width + 0.5 && m.card.y >= -0.5 && m.card.bottom <= vp.height + 0.5, `${scope}: collection card fits viewport`);
      ok(m.grid.right <= vp.width + 0.5, `${scope}: grid fits viewport width`);
      ok(m.tileCount === 410, `${scope}: 410 collection tiles (${m.tileCount})`);
      ok(m.visible.length === 410, `${scope}: All filter shows 410 tiles`);
      ok(m.ownedStarCount === 3, `${scope}: only 3 owned tiles have stars (${m.ownedStarCount})`);
      ok(m.lockedHasStar === false, `${scope}: locked tile has no star`);
      ok(m.starA && m.markA && m.tileA && m.nameA, `${scope}: owned tile has star and name`);
      ok(Math.abs(m.starA.w - 48) <= 0.6 && Math.abs(m.starA.h - 48) <= 0.6, `${scope}: star tap area is 48x48 (${m.starA.w}x${m.starA.h})`);
      ok(Math.abs(m.markA.w - 32) <= 0.6 && Math.abs(m.markA.h - 32) <= 0.6, `${scope}: star mark is 32x32 (${m.markA.w}x${m.markA.h})`);
      ok(Math.abs((m.starA.y - m.tileA.y) - 4) <= 0.7, `${scope}: star top inset is 4 px (${(m.starA.y - m.tileA.y).toFixed(1)})`);
      ok(Math.abs((m.tileA.right - m.starA.right) - 4) <= 0.7, `${scope}: star right inset is 4 px (${(m.tileA.right - m.starA.right).toFixed(1)})`);
      ok(m.starA.bottom <= m.nameA.y + 0.5 || !m.tierA || m.starA.bottom <= m.tierA.y + 0.5, `${scope}: star does not cover the skin name or rarity`);
      ok(m.starA.w >= 44 && m.starA.h >= 44, `${scope}: star tap area is at least 44 px`);
      ok(m.starAState && m.starAState.pressed === 'false' && m.starAState.label === tx.fav, `${scope}: unstarred label is ${tx.fav} (${m.starAState?.label})`);
      ok(m.starAState?.animationName === 'none' && (m.starAState?.transitionDuration === '0s' || m.starAState?.transitionDuration === '0s, 0s' || m.starAState?.transitionDuration === '0s, 0s, 0s, 0s'), `${scope}: star has no animation or transition (${m.starAState?.animationName}/${m.starAState?.transitionDuration})`);

      // Filter chip order, labels, heights and max lengths.
      ok(m.filters.map((f) => f.filter).join(',') === 'all,fav,own,miss', `${scope}: filter order All, Favorites, then remaining chips (${m.filters.map((f) => f.filter)})`);
      ok(m.filters.map((f) => f.label).join('|') === tx.filters.join('|'), `${scope}: filter labels (${m.filters.map((f) => f.label)})`);
      for (const f of m.filters) {
        ok(f.rect.h >= 44 && f.pill && Math.abs(f.pill.h - 44) <= 0.6, `${scope}: chip ${f.filter} is 44 px high (${f.rect.h}/${f.pill?.h})`);
        ok(f.label.length <= (lang === 'en' ? 12 : 4), `${scope}: chip ${f.filter} label max length (${f.label.length})`);
      }
      ok(m.filters[0].rect.right <= vp.width + 0.5 && m.filters[m.filters.length - 1].rect.right <= vp.width + 0.5, `${scope}: filter chips fit viewport`);

      // Locked tile tap does nothing to favorites.
      const beforeLocked = m.favRaw;
      await page.locator(`.col-tile[data-skin="${LOCKED}"]`).click({ position: { x: 80, y: 20 }, force: true });
      await page.waitForTimeout(80);
      m = await readCollection(page, OWNED_A, LOCKED);
      ok(m.favRaw === beforeLocked && m.favRaw === null, `${scope}: tapping a locked tile never writes nd.col.fav`);
      ok(m.lockedHasStar === false, `${scope}: locked tile still has no star after tap`);
      if (m.detailOpen) {
        await page.locator('#btn-collection-detail-close').click();
        await page.waitForTimeout(50);
      }

      // Toggle two owned stars on: immediate highlight, exact labels, no animation, no detail sheet.
      await page.locator(`.col-tile[data-skin="${OWNED_A}"] .col-tile__star`).click();
      await page.waitForFunction((id) => (localStorage.getItem('nd.col.fav') || '').includes(id), OWNED_A, { timeout: 3000 });
      m = await readCollection(page, OWNED_A, LOCKED);
      ok(m.detailOpen === false, `${scope}: star tap does not open the detail sheet`);
      ok(m.starAState.pressed === 'true' && m.starAState.starred === true, `${scope}: star highlights at once`);
      ok(m.starAState.label === tx.starred && m.starAState.srText === tx.starred && m.starAState.title === tx.starred, `${scope}: starred label is ${tx.starred} (${m.starAState.label})`);
      ok(JSON.parse(m.favRaw || '[]').includes(OWNED_A), `${scope}: nd.col.fav contains starred id (${m.favRaw})`);
      ok(m.starAState.markFill !== 'none' && m.starAState.markFill !== 'rgb(169, 163, 201)', `${scope}: starred mark fills with highlight colour (${m.starAState.markFill})`);
      ok(m.starAState.animationName === 'none' && m.starAState.transitionDuration === '0s', `${scope}: star toggle has no animation`);

      await page.locator(`.col-tile[data-skin="${OWNED_B}"] .col-tile__star`).click();
      await page.waitForFunction((id) => (localStorage.getItem('nd.col.fav') || '').includes(id), OWNED_B, { timeout: 3000 });

      // Favorites filter shows only starred unlocked skins.
      await page.locator('#collection-filters [data-filter="fav"]').click();
      await page.waitForTimeout(100);
      m = await readCollection(page, OWNED_A, LOCKED);
      ok(m.filters.find((f) => f.filter === 'fav')?.pressed === 'true', `${scope}: Favorites chip is pressed`);
      ok(m.visible.length === 2 && m.visible.includes(OWNED_A) && m.visible.includes(OWNED_B), `${scope}: Favorites shows only the 2 starred skins (${m.visible.join(',')})`);
      ok(!m.visible.includes(LOCKED), `${scope}: Favorites hides locked skins`);
      ok(m.filterPref === 'fav', `${scope}: Favorites filter preference saved`);

      // Reload keeps stars and the filtered set.
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'menu', { timeout: 15000 });
      await openCollection(page);
      m = await readCollection(page, OWNED_A, LOCKED);
      ok(m.starAState.pressed === 'true' && m.starAState.starred === true, `${scope}: reload keeps the star state`);
      ok(m.visible.length === 2 && m.visible.includes(OWNED_A) && m.visible.includes(OWNED_B), `${scope}: reload keeps Favorites results (${m.visible.length})`);
      ok(JSON.parse(m.favRaw || '[]').sort().join(',') === [OWNED_A, OWNED_B].sort().join(','), `${scope}: reload keeps nd.col.fav (${m.favRaw})`);
      ok(m.saveV === 2, `${scope}: save version stays 2 (${m.saveV})`);

      // Back to All: 410 tiles again.
      await page.locator('#collection-filters [data-filter="all"]').click();
      await page.waitForTimeout(80);
      m = await readCollection(page, OWNED_A, LOCKED);
      ok(m.visible.length === 410, `${scope}: All filter returns all 410 tiles`);
      console.log(`PASS ${scope}: 410 tiles, star geometry, Favorites filter and reload`);
      await context.close();
    }
  }

  // Edge check at 343 px EN: unknown id ignored, duplicate removed, locked favorite hidden.
  {
    const vp = VIEWPORTS[0];
    const scope = '343x640-en-edges';
    const raw = JSON.stringify([OWNED_A, LOCKED, 'not-a-skin', OWNED_A]);
    const { context, page } = await openApp(vp, 'en', seed('en', { owned: [STARTER, OWNED_A] }), { favRaw: raw });
    let m = await readCollection(page, OWNED_A, LOCKED);
    ok(JSON.parse(m.favRaw || '[]').join(',') === [OWNED_A, LOCKED].join(','), `${scope}: unknown and duplicate ids cleaned on load (${m.favRaw})`);
    ok(m.lockedHasStar === false, `${scope}: locked favorite has no star`);
    ok(m.starAState.pressed === 'true', `${scope}: owned favorite keeps its star`);
    await page.locator('#collection-filters [data-filter="fav"]').click();
    await page.waitForTimeout(100);
    m = await readCollection(page, OWNED_A, LOCKED);
    ok(m.visible.length === 1 && m.visible[0] === OWNED_A, `${scope}: locked favorite is hidden from the filter (${m.visible.join(',')})`);
    ok(m.ownedStarCount === 2, `${scope}: only owned tiles have stars`);
    ok(m.saveV === 2, `${scope}: save version stays 2`);
    console.log(`PASS ${scope}: cleaned nd.col.fav and hidden locked favorite`);
    await context.close();
  }

  // Calm Play + Reduce Motion at 343 px EN.
  {
    const vp = VIEWPORTS[0];
    const scope = '343x640-en-calm-reduce';
    const { context, page } = await openApp(vp, 'en', seed('en', { owned: [STARTER, OWNED_A], reduceMotion: true, calmPlay: true }), { calm: true });
    let m = await readCollection(page, OWNED_A, LOCKED);
    ok(m.uiCalm === true && m.uiReduce === true, `${scope}: Calm Play and Reduce Motion are active (${m.uiCalm}/${m.uiReduce})`);
    ok(m.starAState.animationName === 'none', `${scope}: star has no animation in calm mode`);
    await page.locator(`.col-tile[data-skin="${OWNED_A}"] .col-tile__star`).click();
    await page.waitForFunction((id) => (localStorage.getItem('nd.col.fav') || '').includes(id), OWNED_A, { timeout: 3000 });
    m = await readCollection(page, OWNED_A, LOCKED);
    ok(m.starAState.pressed === 'true' && m.starAState.starred === true, `${scope}: star toggles in calm mode`);
    ok(m.starAState.animationName === 'none' && m.starAState.transitionDuration === '0s', `${scope}: star toggle still has no animation in calm mode`);
    ok(m.detailOpen === false, `${scope}: star tap does not open detail in calm mode`);
    console.log(`PASS ${scope}: star works with no animation under Calm Play and Reduce Motion`);
    await context.close();
  }

  console.log(`\nSKIN FAVORITES BROWSER TEST: PASS (${checks} assertions)`);
} finally {
  await browser.close();
  await new Promise((r) => server.close(r));
}
