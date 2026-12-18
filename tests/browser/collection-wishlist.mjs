#!/usr/bin/env node
/**
 * Browser check for PASS L item 4 COLLECTION WISHLIST.
 * Run after `npm run build`: node tests/browser/collection-wishlist.mjs
 * Covers 343 px and 1024 px, EN and zh, Large text, Calm Play and Reduce Motion,
 * cap 12, owned auto-remove, unknown ids, old nd.col.fav data, two-tap clear,
 * SR labels, no red, no network and no extra storage writes.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-collection-wishlist.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-collection-wishlist');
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
const server = spawn(
  process.execPath,
  [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
  { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: libEnv() },
);
let serverLog = '';
server.stdout.on('data', (d) => (serverLog += d.toString()));
server.stderr.on('data', (d) => (serverLog += d.toString()));
for (let i = 0; i < 120; i++) {
  if (server.exitCode !== null) throw new Error(`vite dev server exited early:\n${serverLog}`);
  try {
    const res = await fetch(base + '/', { cache: 'no-store' });
    if (res.ok) break;
  } catch {}
  await new Promise((resolve) => setTimeout(resolve, 250));
  if (i === 119) throw new Error(`vite dev server did not start:\n${serverLog}`);
}


const NOW = Date.UTC(2026, 11, 18, 10, 0, 0);
const STARTER = 'ship-starhopper';
const OWNED_A = 'ship-red-comet';
const OWNED_B = 'ship-lunar-scout';
const LOCKED_A = 'ship-astro-blaze';
const LOCKED_B = 'car-neon-drift';

function seedSave(lang, { owned = [STARTER, OWNED_A], calmPlay = false, reduceMotion = false } = {}) {
  return {
    v: 3,
    best: 12345,
    sparks: 5000,
    sparksAt: NOW,
    owned,
    skin: STARTER,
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
    reduceMotion,
    reduceMotionAt: NOW,
    haptics: false,
    hapticsAt: NOW,
    lang,
    langAt: NOW,
    calmPlay,
    premiumPity: 0,
    premiumPityAt: NOW,
    onboarded: true,
    onboardedAt: NOW,
    badges: [],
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
    updatedAt: NOW,
  };
}

const initScript = (cfg) => `(() => { try {
  if (sessionStorage.getItem('__wishlist_seeded')) return;
  sessionStorage.setItem('__wishlist_seeded', '1');
  localStorage.removeItem('nd.lang');
  localStorage.setItem('nd.lang', ${JSON.stringify(cfg.lang)});
  localStorage.setItem('neonDodge.username', 'WishQA741');
  const s = ${JSON.stringify(cfg.save)};
  localStorage.setItem('neonDodge.save', JSON.stringify(s));
  localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
  localStorage.setItem('nd.newsSeen', 'passD-1');
  localStorage.setItem('nd.tour.done', '1');
  localStorage.removeItem('nd.colFilter');
  localStorage.removeItem('nd.colCrate');
  localStorage.removeItem('nd.colLast');
  localStorage.removeItem('nd.col.fav');
  localStorage.removeItem('nd.col.wish');
  ${cfg.favRaw ? `localStorage.setItem('nd.col.fav', ${JSON.stringify(cfg.favRaw)});` : ''}
  ${cfg.wishRaw ? `localStorage.setItem('nd.col.wish', ${JSON.stringify(cfg.wishRaw)});` : ''}
  ${cfg.calm ? "localStorage.setItem('nd.calmPlay', 'true');" : "localStorage.removeItem('nd.calmPlay');"}
  ${cfg.textSize ? `localStorage.setItem('nd.set.textSize', ${JSON.stringify(cfg.textSize)});` : "localStorage.removeItem('nd.set.textSize');"}
} catch (e) {} })();`;

const TEXT = {
  en: {
    filter: 'Wishlist',
    add: 'Add to wishlist',
    inList: 'In wishlist',
    remove: 'Remove from wishlist',
    cap: 'You can track up to 12 skins. Remove one first.',
    empty: 'No skins in your wishlist yet. Open a skin and tap Add to wishlist.',
    clear: 'Clear wishlist',
    confirm: 'Clear all wishlisted skins?',
    sr: (n) => `Wishlist, ${n} skins`,
    buttonRemove: (name) => `Remove from wishlist, ${name}`,
    showing: (n) => `Showing ${n} of 410`,
  },
  zh: {
    filter: '心愿单',
    add: '加入心愿单',
    inList: '已在心愿单',
    remove: '从心愿单移除',
    cap: '最多追踪 12 个皮肤。请先移除一个。',
    empty: '心愿单还是空的。打开皮肤，点“加入心愿单”。',
    clear: '清空心愿单',
    confirm: '清空全部心愿单皮肤？',
    sr: (n) => `心愿单，${n} 个皮肤`,
    buttonRemove: (name) => `从心愿单移除，${name}`,
    showing: (n) => `显示 ${n} / 410`,
  },
};

const VIEWPORTS = [
  { name: '343x720', width: 343, height: 720, isMobile: true, hasTouch: true },
  { name: '1024x768', width: 1024, height: 768, isMobile: false, hasTouch: false },
];
const LANGS = ['en', 'zh'];
let checks = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  checks++;
}
function eq(actual, expected, msg) {
  ok(actual === expected, `${msg} (got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)})`);
}
function deepEq(actual, expected, msg) {
  assert.deepStrictEqual(actual, expected, msg);
  checks++;
}

const chromium = await loadPlaywright();
const browser = await chromium.launch({
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
  env: libEnv(),
});

async function openApp(vp, cfg) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    isMobile: vp.isMobile,
    hasTouch: vp.hasTouch,
    deviceScaleFactor: 1,
  });
  await context.addInitScript(initScript(cfg));
  const stats = { apiCalls: 0, external: 0, errors: [] };
  await context.route('**/api/**', async (route) => {
    stats.apiCalls++;
    if (cfg.offline) return route.abort();
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
  });
  context.on('request', (req) => {
    const url = req.url();
    if (!url.startsWith(base) && !url.startsWith('data:') && !url.startsWith('blob:')) stats.external++;
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.on('pageerror', (err) => stats.errors.push(String(err && err.message ? err.message : err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') stats.errors.push(`console: ${msg.text()}`);
  });
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15000,
  });
  if (cfg.offline) await context.setOffline(true);
  return { context, page, stats };
}

async function waitMenu(page) {
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15000,
  });
}

async function openCollection(page) {
  await page.locator('#btn-collection').click();
  await page.waitForFunction(
    () =>
      document.getElementById('app')?.dataset.state === 'collection' &&
      document.getElementById('screen-collection')?.classList.contains('show') &&
      document.querySelectorAll('#collection-grid .col-tile').length === 410,
    { timeout: 10000 },
  );
  await page.waitForTimeout(80);
}

async function clearSearch(page) {
  const value = await page.locator('#collection-search').inputValue();
  if (!value) return;
  await page.locator('#btn-collection-search-clear').click();
  await page.waitForTimeout(60);
}

async function openDetail(page, skinId) {
  const name = await page.evaluate(
    (id) => document.querySelector(`#collection-grid .col-tile[data-skin="${id}"] .col-tile__name`)?.textContent || '',
    skinId,
  );
  await page.locator('#collection-search').fill(name);
  await page.waitForFunction(
    (id) => {
      const tile = document.querySelector(`#collection-grid .col-tile[data-skin="${id}"]`);
      return !!tile && !tile.hidden;
    },
    skinId,
    { timeout: 5000 },
  );
  await page.locator(`#collection-grid .col-tile[data-skin="${skinId}"] .col-tile__open`).click();
  await page.waitForFunction(() => document.getElementById('collection-detail')?.classList.contains('is-open'), {
    timeout: 5000,
  });
  await page.waitForTimeout(60);
}

async function closeDetail(page) {
  if (await page.locator('#collection-detail').evaluate((el) => el.classList.contains('is-open'))) {
    await page.locator('#btn-collection-detail-close').click();
    await page.waitForFunction(() => !document.getElementById('collection-detail')?.classList.contains('is-open'), {
      timeout: 5000,
    });
    await page.waitForTimeout(60);
  }
}

async function snapshotStorage(page) {
  return page.evaluate(() => {
    const out = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key !== null) out[key] = localStorage.getItem(key);
    }
    return out;
  });
}

function storageDiff(before, after, ignore = []) {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  const diff = [];
  for (const key of keys) {
    if (ignore.includes(key)) continue;
    if (before[key] !== after[key]) diff.push(key);
  }
  return diff.sort();
}

const RED_ELEMENTS = `
  const red = [];
  const scan = (el) => {
    if (!el) return;
    const s = getComputedStyle(el);
    for (const v of [s.color, s.backgroundColor, s.borderTopColor, s.borderBottomColor, s.borderLeftColor, s.borderRightColor]) {
      const m = String(v).match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/);
      if (m && Number(m[1]) >= 160 && Number(m[1]) > Number(m[2]) * 1.45 && Number(m[1]) > Number(m[3]) * 1.45) {
        red.push(v);
      }
    }
  };
  const motion = (el) => {
    if (!el) return { animation: '', transition: '' };
    const s = getComputedStyle(el);
    return { animation: s.animationName, transition: s.transitionDuration };
  };
  const rect = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
  };
`;

async function readWishlist(page) {
  return page.evaluate(
    ({ RED_ELEMENTS, STAR_SKIN }) => {
      // eslint-disable-next-line no-new-func
      const helpers = new Function(`${RED_ELEMENTS}; return { red, scan, motion, rect };`)();
      const { red, scan, motion, rect } = helpers;
      const chip = document.getElementById('collection-wishlist-filter');
      const clear = document.getElementById('btn-collection-wishlist-clear');
      const row = document.getElementById('collection-wishlist-filters');
      const empty = document.getElementById('collection-empty');
      const showing = document.getElementById('collection-showing');
      const grid = document.getElementById('collection-grid');
      const controls = document.getElementById('collection-controls');
      const rarity = document.getElementById('collection-rarity-filters');
      const owned = document.getElementById('collection-owned-filters');
      const rows = [...document.querySelectorAll('#collection-controls .col-chip-row')];
      scan(chip);
      scan(clear);
      const chipCs = chip ? getComputedStyle(chip) : null;
      const clearCs = clear ? getComputedStyle(clear) : null;
      const tiles = [...document.querySelectorAll('#collection-grid .col-tile')];
      const starTile = document.querySelector(`#collection-grid .col-tile[data-skin="${STAR_SKIN}"]`);
      const redStar = starTile?.querySelector('.col-tile__star');
      return {
        vw: innerWidth,
        vh: innerHeight,
        docSW: document.documentElement.scrollWidth,
        chip: {
          hidden: chip?.hidden ?? true,
          text: chip?.textContent ?? '',
          aria: chip?.getAttribute('aria-label') ?? '',
          pressed: chip?.getAttribute('aria-pressed') ?? '',
          selected: !!chip?.classList.contains('is-selected'),
          rect: rect(chip),
          minHeight: chipCs?.minHeight ?? '',
          whiteSpace: chipCs?.whiteSpace ?? '',
          motion: motion(chip),
          overflowX: chip ? chip.scrollWidth > chip.clientWidth + 1 : false,
          overflowY: chip ? chip.scrollHeight > chip.clientHeight + 1 : false,
        },
        clear: {
          hidden: clear?.hidden ?? true,
          text: clear?.textContent ?? '',
          aria: clear?.getAttribute('aria-label') ?? '',
          confirming: clear?.dataset.confirming ?? '',
          isConfirming: !!clear?.classList.contains('is-confirming'),
          rect: rect(clear),
          minHeight: clearCs?.minHeight ?? '',
          motion: motion(clear),
          overflowX: clear ? clear.scrollWidth > clear.clientWidth + 1 : false,
          overflowY: clear ? clear.scrollHeight > clear.clientHeight + 1 : false,
        },
        row: {
          rect: rect(row),
          lastId: rows[rows.length - 1]?.id ?? '',
          afterRarity: !!row && !!rarity && rect(row).y > rect(rarity).y,
          afterOwned: !!row && !!owned && rect(row).y > rect(owned).y,
          controlsRect: rect(controls),
        },
        matched: Number(showing?.dataset.matched),
        showingText: showing?.textContent ?? '',
        gridHidden: grid?.hidden ?? false,
        visible: tiles.filter((tile) => !tile.hidden).map((tile) => tile.dataset.skin),
        empty: { hidden: empty?.hidden ?? true, text: empty?.textContent ?? '', rect: rect(empty) },
        liveText: document.getElementById('sr-live')?.textContent ?? '',
        wishRaw: localStorage.getItem('nd.col.wish'),
        favRaw: localStorage.getItem('nd.col.fav'),
        saveRaw: localStorage.getItem('neonDodge.save'),
        starPressed: redStar?.getAttribute('aria-pressed') ?? null,
        badRed: red,
      };
    },
    { RED_ELEMENTS, STAR_SKIN: OWNED_A },
  );
}

async function readDetail(page) {
  return page.evaluate(
    ({ RED_ELEMENTS }) => {
      // eslint-disable-next-line no-new-func
      const helpers = new Function(`${RED_ELEMENTS}; return { red, scan, motion, rect };`)();
      const { red, scan, motion, rect } = helpers;
      const btn = document.getElementById('btn-collection-wishlist');
      const stateEl = document.getElementById('collection-wishlist-state');
      const note = document.getElementById('collection-wishlist-note');
      const sheet = document.getElementById('collection-detail-sheet');
      const nameEl = document.getElementById('collection-detail-name');
      scan(btn);
      scan(stateEl);
      scan(note);
      const btnCs = btn ? getComputedStyle(btn) : null;
      return {
        open: !!document.getElementById('collection-detail')?.classList.contains('is-open'),
        name: nameEl?.textContent ?? '',
        sheetRect: rect(sheet),
        button: {
          hidden: btn?.hidden ?? true,
          disabled: btn?.disabled ?? true,
          text: btn?.textContent ?? '',
          aria: btn?.getAttribute('aria-label') ?? '',
          pressed: btn?.getAttribute('aria-pressed') ?? '',
          isOn: !!btn?.classList.contains('is-on'),
          rect: rect(btn),
          minHeight: btnCs?.minHeight ?? '',
          whiteSpace: btnCs?.whiteSpace ?? '',
          motion: motion(btn),
          overflowX: btn ? btn.scrollWidth > btn.clientWidth + 1 : false,
          overflowY: btn ? btn.scrollHeight > btn.clientHeight + 1 : false,
        },
        state: {
          hidden: stateEl?.hidden ?? true,
          text: stateEl?.textContent ?? '',
          motion: motion(stateEl),
          overflowX: stateEl ? stateEl.scrollWidth > stateEl.clientWidth + 1 : false,
        },
        note: {
          hidden: note?.hidden ?? true,
          text: note?.textContent ?? '',
          rect: rect(note),
          motion: motion(note),
          overflowX: note ? note.scrollWidth > note.clientWidth + 1 : false,
          overflowY: note ? note.scrollHeight > note.clientHeight + 1 : false,
        },
        liveText: document.getElementById('sr-live')?.textContent ?? '',
        docSW: document.documentElement.scrollWidth,
        vw: innerWidth,
        badRed: red,
      };
    },
    { RED_ELEMENTS },
  );
}

function staticMotion(m) {
  return m.animation === 'none' && (m.transition === '0s' || /^(0s(,\s*0s)*)$/.test(m.transition));
}

async function runMatrix(vp, lang) {
  const scope = `${vp.name}-${lang}`;
  const tx = TEXT[lang];
  const cfg = {
    lang,
    save: seedSave(lang, { owned: [STARTER, OWNED_A] }),
    favRaw: JSON.stringify([OWNED_A]),
  };
  const { context, page, stats } = await openApp(vp, cfg);
  try {
    await openCollection(page);
    let s = await readWishlist(page);
    const bootSave = JSON.parse(s.saveRaw);
    eq(bootSave.v, 3, `${scope}: save version opens at 3`);
    const sparksBefore = bootSave.sparks;

    // Filter row, labels, geometry, no red and no overflow.
    ok(s.docSW <= vp.width + 1, `${scope}: no document horizontal overflow (${s.docSW})`);
    ok(s.row.lastId === 'collection-wishlist-filters', `${scope}: Wishlist is the last filter row (${s.row.lastId})`);
    ok(s.row.afterRarity && s.row.afterOwned, `${scope}: Wishlist sits after rarity and owned rows`);
    eq(s.chip.hidden, false, `${scope}: Wishlist filter visible for new player`);
    eq(s.chip.text, tx.filter, `${scope}: filter label`);
    eq(s.chip.aria, tx.sr(0), `${scope}: filter SR label with 0`);
    eq(s.chip.pressed, 'false', `${scope}: filter starts off`);
    eq(s.clear.hidden, true, `${scope}: clear hidden when list empty`);
    ok(s.chip.rect.h >= 44, `${scope}: filter chip height >= 44 (${s.chip.rect.h})`);
    ok(parseFloat(s.chip.minHeight) >= 44, `${scope}: filter chip min-height >= 44`);
    ok(s.chip.rect.right <= vp.width + 0.5, `${scope}: filter chip fits width (${s.chip.rect.right})`);
    deepEq(s.badRed, [], `${scope}: no red on wishlist filter controls`);
    ok(staticMotion(s.chip.motion), `${scope}: filter chip is static (${JSON.stringify(s.chip.motion)})`);

    const beforeFilter = await snapshotStorage(page);
    await page.evaluate(() => {
      window.__wishLiveEvents = 0;
      const live = document.getElementById('sr-live');
      const obs = new MutationObserver(() => {
        if ((live?.textContent || '').trim()) window.__wishLiveEvents++;
      });
      obs.observe(live, { childList: true, characterData: true, subtree: true });
      window.__wishLiveObs = obs;
    });
    await page.locator('#collection-wishlist-filter').click();
    await page.waitForFunction(() => document.getElementById('collection-empty')?.hidden === false, { timeout: 4000 });
    await page.waitForTimeout(80);
    s = await readWishlist(page);
    eq(s.chip.pressed, 'true', `${scope}: filter pressed`);
    eq(s.chip.selected, true, `${scope}: filter selected style`);
    ok(staticMotion(s.chip.motion), `${scope}: selected filter chip stays static`);
    eq(s.matched, 0, `${scope}: empty wishlist filter matches 0`);
    eq(s.visible.length, 0, `${scope}: no tiles shown for empty wishlist`);
    eq(s.gridHidden, true, `${scope}: grid hidden when wishlist empty`);
    eq(s.empty.hidden, false, `${scope}: wishlist empty state visible`);
    eq(s.empty.text, tx.empty, `${scope}: exact wishlist empty state copy`);
    eq(s.liveText, tx.empty, `${scope}: empty state read once on open`);
    eq(await page.evaluate(() => window.__wishLiveEvents), 1, `${scope}: one announcement when filter opens`);
    const afterFilter = await snapshotStorage(page);
    deepEq(storageDiff(beforeFilter, afterFilter), [], `${scope}: opening wishlist filter writes no storage`);

    // Changing search while the filter stays open must not read the empty state again.
    await page.locator('#collection-search').fill('NO SUCH SKIN ZZ');
    await page.waitForTimeout(80);
    eq(await page.evaluate(() => window.__wishLiveEvents), 1, `${scope}: empty state not read again`);
    s = await readWishlist(page);
    eq(s.empty.text, tx.empty, `${scope}: empty state copy stays`);
    await clearSearch(page);

    await page.locator('#collection-wishlist-filter').click();
    await page.waitForFunction(() => Number(document.getElementById('collection-showing')?.dataset.matched) === 410, {
      timeout: 4000,
    });
    s = await readWishlist(page);
    eq(s.chip.pressed, 'false', `${scope}: filter off`);
    eq(s.matched, 410, `${scope}: filter off restores 410`);
    eq(s.empty.hidden, true, `${scope}: generic empty state hidden`);

    // Detail toggle: off -> on, newest first, only nd.col.wish written.
    await openDetail(page, LOCKED_A);
    let d = await readDetail(page);
    eq(d.open, true, `${scope}: detail sheet open`);
    eq(d.button.hidden, false, `${scope}: Add to wishlist visible on locked skin`);
    eq(d.button.disabled, false, `${scope}: wishlist button enabled`);
    eq(d.button.text, tx.add, `${scope}: off button text`);
    eq(d.button.aria, tx.add, `${scope}: off button SR label`);
    eq(d.button.pressed, 'false', `${scope}: off aria-pressed`);
    eq(d.state.hidden, true, `${scope}: In wishlist state hidden when off`);
    ok(d.button.rect.h >= 44, `${scope}: detail wishlist button height >= 44 (${d.button.rect.h})`);
    ok(staticMotion(d.button.motion), `${scope}: detail wishlist button static`);
    deepEq(d.badRed, [], `${scope}: no red on detail wishlist controls`);
    const detailName = d.name;

    const beforeWish = await snapshotStorage(page);
    await page.locator('#btn-collection-wishlist').click();
    await page.waitForFunction((id) => (localStorage.getItem('nd.col.wish') || '').includes(id), LOCKED_A, {
      timeout: 3000,
    });
    d = await readDetail(page);
    eq(d.button.text, tx.remove, `${scope}: on button text`);
    eq(d.button.aria, tx.buttonRemove(detailName), `${scope}: on button SR label with skin name`);
    eq(d.button.pressed, 'true', `${scope}: on aria-pressed`);
    eq(d.button.isOn, true, `${scope}: on style class`);
    eq(d.state.hidden, false, `${scope}: In wishlist state visible when on`);
    eq(d.state.text, tx.inList, `${scope}: In wishlist copy`);
    ok(d.button.rect.h >= 44, `${scope}: on button height >= 44`);
    ok(staticMotion(d.button.motion), `${scope}: on button stays static`);
    deepEq(d.badRed, [], `${scope}: on state has no red`);
    const afterWish = await snapshotStorage(page);
    deepEq(storageDiff(beforeWish, afterWish, ['nd.col.wish']), [], `${scope}: toggle writes only nd.col.wish`);
    eq(afterWish['nd.col.wish'], JSON.stringify([LOCKED_A]), `${scope}: wishlist stores newest id`);
    eq(afterWish['nd.col.fav'], cfg.favRaw, `${scope}: nd.col.fav untouched by add`);

    await closeDetail(page);
    await clearSearch(page);
    s = await readWishlist(page);
    eq(s.chip.aria, tx.sr(1), `${scope}: filter SR label updates to 1`);
    eq(s.clear.hidden, false, `${scope}: clear visible with 1 item`);
    eq(s.clear.text, tx.clear, `${scope}: clear label`);
    eq(s.clear.aria, tx.clear, `${scope}: clear SR label`);
    ok(s.clear.rect.h >= 44, `${scope}: clear button height >= 44 (${s.clear.rect.h})`);
    ok(staticMotion(s.clear.motion), `${scope}: clear button static`);
    deepEq(s.badRed, [], `${scope}: no red on clear button`);

    await page.locator('#collection-wishlist-filter').click();
    await page.waitForFunction(() => Number(document.getElementById('collection-showing')?.dataset.matched) === 1, {
      timeout: 4000,
    });
    s = await readWishlist(page);
    eq(s.matched, 1, `${scope}: wishlist filter shows 1 skin`);
    deepEq(s.visible, [LOCKED_A], `${scope}: wishlist filter shows the wishlisted skin`);
    eq(s.showingText, tx.showing(1), `${scope}: showing line for wishlist filter`);
    ok(staticMotion(s.clear.motion), `${scope}: clear stays static in filter view`);

    // Two-tap clear: first asks, second clears only nd.col.wish.
    const beforeClear = await snapshotStorage(page);
    await page.locator('#btn-collection-wishlist-clear').click();
    await page.waitForTimeout(40);
    s = await readWishlist(page);
    eq(s.clear.text, tx.confirm, `${scope}: first clear tap shows confirm copy`);
    eq(s.clear.aria, tx.confirm, `${scope}: first clear tap shows confirm SR label`);
    eq(s.clear.confirming, 'true', `${scope}: clear confirming flag`);
    eq(s.clear.isConfirming, true, `${scope}: clear confirming style`);
    eq(s.wishRaw, beforeClear['nd.col.wish'], `${scope}: first tap does not clear storage`);
    eq(s.matched, 1, `${scope}: first tap does not clear list`);
    deepEq(storageDiff(beforeClear, await snapshotStorage(page)), [], `${scope}: first clear tap writes nothing`);

    await page.locator('#btn-collection-wishlist-clear').click();
    await page.waitForFunction(() => localStorage.getItem('nd.col.wish') === '[]', { timeout: 3000 });
    await page.waitForTimeout(60);
    s = await readWishlist(page);
    eq(s.wishRaw, '[]', `${scope}: second tap clears wishlist key`);
    eq(s.clear.hidden, true, `${scope}: clear hides after list is empty`);
    eq(s.matched, 0, `${scope}: cleared wishlist filter shows 0`);
    eq(s.gridHidden, true, `${scope}: grid hidden after clear`);
    eq(s.empty.hidden, false, `${scope}: empty state after clear`);
    eq(s.empty.text, tx.empty, `${scope}: empty copy after clear`);
    const afterClear = await snapshotStorage(page);
    deepEq(storageDiff(beforeClear, afterClear, ['nd.col.wish']), [], `${scope}: clear touches only nd.col.wish`);
    eq(afterClear['nd.col.fav'], cfg.favRaw, `${scope}: clear keeps nd.col.fav`);

    // Filter off restores full collection; favorite star, save version and SPARKS stay unchanged.
    await page.locator('#collection-wishlist-filter').click();
    await page.waitForFunction(() => Number(document.getElementById('collection-showing')?.dataset.matched) === 410, {
      timeout: 4000,
    });
    s = await readWishlist(page);
    eq(s.matched, 410, `${scope}: filter off after clear shows 410`);
    eq(s.starPressed, 'true', `${scope}: favorite star stays on`);
    const save = JSON.parse(afterClear['neonDodge.save']);
    eq(save.v, 3, `${scope}: save version stays 3`);
    eq(save.sparks, sparksBefore, `${scope}: SPARKS unchanged by wishlist actions`);
    eq(s.favRaw, cfg.favRaw, `${scope}: nd.col.fav readable and unchanged`);
    eq(stats.external, 0, `${scope}: no external requests`);
    deepEq(stats.errors, [], `${scope}: no page errors`);
    console.log(`PASS ${scope}: filter, empty state, SR labels, toggle, two-tap clear, no red`);
  } finally {
    await context.close();
  }
}

async function runEdges(vp) {
  // Unknown ids, duplicate ids, old nd.col.fav, owned auto-remove, and ownership gained while open.
  {
    const scope = `${vp.name}-en-edges`;
    const cfg = {
      lang: 'en',
      save: seedSave('en', { owned: [STARTER, OWNED_A] }),
      favRaw: JSON.stringify([OWNED_A]),
      wishRaw: JSON.stringify([OWNED_A, 'not-a-skin', LOCKED_A, LOCKED_A]),
    };
    const { context, page, stats } = await openApp(vp, cfg);
    try {
      await openCollection(page);
      let s = await readWishlist(page);
      eq(s.wishRaw, JSON.stringify([LOCKED_A]), `${scope}: unknown, duplicate and owned ids cleaned on load`);
      eq(s.favRaw, cfg.favRaw, `${scope}: old nd.col.fav stays readable and unchanged`);
      eq(s.chip.aria, TEXT.en.sr(1), `${scope}: SR label shows 1 after clean`);

      await openDetail(page, OWNED_A);
      let d = await readDetail(page);
      eq(d.button.hidden, true, `${scope}: owned skin has no wishlist toggle`);
      eq(d.button.disabled, true, `${scope}: owned toggle disabled`);
      await closeDetail(page);
      await clearSearch(page);

      await openDetail(page, LOCKED_A);
      d = await readDetail(page);
      eq(d.state.text, TEXT.en.inList, `${scope}: loaded locked skin is in wishlist`);
      const beforeMerge = JSON.parse(s.saveRaw);
      eq(beforeMerge.v, 3, `${scope}: save version 3 before ownership change`);
      await page.evaluate(
        ({ starter, ownedA, lockedA }) =>
          window.__neonDodge.debugMergeSave({ owned: [starter, ownedA, lockedA] }),
        { starter: STARTER, ownedA: OWNED_A, lockedA: LOCKED_A },
      );
      await page.waitForFunction(() => window.__neonDodge.debugState().collection.owned === 3, { timeout: 4000 });
      await page.waitForFunction(() => localStorage.getItem('nd.col.wish') === '[]', { timeout: 4000 });
      await page.waitForTimeout(80);
      d = await readDetail(page);
      eq(d.button.hidden, true, `${scope}: gained owned skin hides wishlist toggle`);
      eq(d.state.hidden, true, `${scope}: gained owned skin hides In wishlist state`);
      s = await readWishlist(page);
      eq(s.wishRaw, '[]', `${scope}: owned skin auto-removed from storage`);
      eq(s.favRaw, cfg.favRaw, `${scope}: favorites remain untouched after auto-remove`);
      await closeDetail(page);
      await clearSearch(page);
      ok(
        await page.locator(`#collection-grid .col-tile[data-skin="${OWNED_A}"] .col-tile__star`).getAttribute('aria-pressed') === 'true',
        `${scope}: favorite star remains on`,
      );
      s = await readWishlist(page);
      eq(s.chip.aria, TEXT.en.sr(0), `${scope}: SR label updates to 0`);
      await page.locator('#collection-wishlist-filter').click();
      await page.waitForFunction(() => document.getElementById('collection-empty')?.hidden === false, { timeout: 4000 });
      s = await readWishlist(page);
      eq(s.empty.text, TEXT.en.empty, `${scope}: empty state after auto-remove`);
      const save = JSON.parse(s.saveRaw);
      eq(save.v, 3, `${scope}: save version 3`);
      eq(save.sparks, beforeMerge.sparks, `${scope}: SPARKS unchanged after auto-remove`);
      eq(stats.external, 0, `${scope}: no external requests`);
      deepEq(stats.errors, [], `${scope}: no page errors`);
      console.log(`PASS ${scope}: unknown ids, old favorites, owned auto-remove`);
    } finally {
      await context.close();
    }
  }

  // Cap 12: exact message in EN and zh, no silent drop, remove then add succeeds newest first.
  for (const lang of LANGS) {
    const scope = `${vp.name}-${lang}-cap`;
    const tx = TEXT[lang];
    const cfg = {
      lang,
      save: seedSave(lang, { owned: [STARTER, OWNED_A] }),
      favRaw: JSON.stringify([OWNED_A]),
    };
    const { context, page, stats } = await openApp(vp, cfg);
    try {
      await openCollection(page);
      const ids = await page.evaluate(() =>
        [...document.querySelectorAll('#collection-grid .col-tile')]
          .filter((tile) => !tile.querySelector('.col-tile__star') && !tile.classList.contains('is-secret'))
          .slice(0, 13)
          .map((tile) => tile.dataset.skin),
      );
      eq(ids.length, 13, `${scope}: found 13 locked skins`);
      const twelve = ids.slice(0, 12);
      const thirteenth = ids[12];
      await page.evaluate((raw) => localStorage.setItem('nd.col.wish', raw), JSON.stringify(twelve));
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 45000 });
      await waitMenu(page);
      await openCollection(page);
      let s = await readWishlist(page);
      eq(s.wishRaw, JSON.stringify(twelve), `${scope}: 12 seeded items stay newest first`);
      eq(s.chip.aria, tx.sr(12), `${scope}: SR label shows 12`);

      await openDetail(page, thirteenth);
      let d = await readDetail(page);
      eq(d.button.text, tx.add, `${scope}: 13th skin starts off`);
      await page.locator('#btn-collection-wishlist').click();
      await page.waitForFunction(() => document.getElementById('collection-wishlist-note')?.hidden === false, {
        timeout: 3000,
      });
      d = await readDetail(page);
      eq(await page.evaluate(() => localStorage.getItem('nd.col.wish')), JSON.stringify(twelve), `${scope}: cap keeps all 12`);
      eq(d.button.text, tx.add, `${scope}: cap leaves button off`);
      eq(d.note.hidden, false, `${scope}: cap message visible`);
      eq(d.note.text, tx.cap, `${scope}: exact cap copy`);
      eq(d.liveText, tx.cap, `${scope}: cap message announced`);
      eq(d.docSW <= vp.width + 1, true, `${scope}: no horizontal overflow at cap message`);
      deepEq(d.badRed, [], `${scope}: no red on cap message`);

      await closeDetail(page);
      await clearSearch(page);
      await openDetail(page, ids[0]);
      await page.locator('#btn-collection-wishlist').click();
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('nd.col.wish') || '[]').length === 11, {
        timeout: 3000,
      });
      await closeDetail(page);
      await clearSearch(page);
      await openDetail(page, thirteenth);
      await page.locator('#btn-collection-wishlist').click();
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('nd.col.wish') || '[]').length === 12, {
        timeout: 3000,
      });
      await page.waitForTimeout(60);
      d = await readDetail(page);
      const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('nd.col.wish') || '[]'));
      eq(saved.length, 12, `${scope}: add after remove succeeds at 12`);
      eq(saved[0], thirteenth, `${scope}: newest item is first`);
      eq(saved.includes(ids[0]), false, `${scope}: removed oldest item is gone`);
      eq(d.note.hidden, true, `${scope}: cap message hides after success`);
      eq(d.button.text, tx.remove, `${scope}: 13th skin now on`);
      eq(stats.external, 0, `${scope}: no external requests`);
      deepEq(stats.errors, [], `${scope}: no page errors`);
      console.log(`PASS ${scope}: cap 12, exact message, oldest removal and newest-first add`);
    } finally {
      await context.close();
    }
  }

  // Large text at 343 EN with a non-empty wishlist: controls wrap, no clip, no overflow.
  {
    const scope = '343x720-en-large';
    const cfg = {
      lang: 'en',
      save: seedSave('en', { owned: [STARTER, OWNED_A] }),
      favRaw: JSON.stringify([OWNED_A]),
      wishRaw: JSON.stringify([LOCKED_A]),
      textSize: 'l',
    };
    const { context, page, stats } = await openApp(vp, cfg);
    try {
      await openCollection(page);
      let s = await readWishlist(page);
      eq(await page.evaluate(() => document.documentElement.dataset.textSize), 'l', `${scope}: Large text applied`);
      eq(s.chip.text, TEXT.en.filter, `${scope}: filter label at Large text`);
      ok(s.chip.rect.h >= 44, `${scope}: filter chip height >= 44 at Large text (${s.chip.rect.h})`);
      ok(!s.chip.overflowX && !s.chip.overflowY, `${scope}: filter chip not clipped at Large text`);
      ok(s.clear.rect.h >= 44, `${scope}: clear height >= 44 at Large text (${s.clear.rect.h})`);
      ok(!s.clear.overflowX && !s.clear.overflowY, `${scope}: clear button not clipped at Large text`);
      ok(s.docSW <= vp.width + 1, `${scope}: no horizontal overflow at Large text (${s.docSW})`);

      await openDetail(page, LOCKED_A);
      let d = await readDetail(page);
      ok(d.button.rect.h >= 44, `${scope}: detail button height >= 44 at Large text`);
      ok(!d.button.overflowX && !d.button.overflowY, `${scope}: detail button not clipped at Large text`);
      ok(!d.state.overflowX, `${scope}: detail state not clipped horizontally at Large text`);
      ok(d.docSW <= vp.width + 1, `${scope}: no horizontal overflow with detail at Large text`);
      ok(d.sheetRect.x >= -0.5 && d.sheetRect.right <= vp.width + 0.5, `${scope}: detail sheet fits Large text width`);
      await closeDetail(page);
      await clearSearch(page);
      eq(stats.external, 0, `${scope}: no external requests`);
      deepEq(stats.errors, [], `${scope}: no page errors`);
      console.log(`PASS ${scope}: Large text filter, clear and detail controls wrap without clip`);
    } finally {
      await context.close();
    }
  }

  // Calm Play + Reduce Motion + offline: static wishlist controls, no network, no errors.
  for (const { lang, vp: calmVp } of [
    { lang: 'en', vp: VIEWPORTS[0] },
    { lang: 'zh', vp: VIEWPORTS[1] },
  ]) {
    const scope = `calm-rm-offline-${calmVp.name}-${lang}`;
    const tx = TEXT[lang];
    const cfg = {
      lang,
      save: seedSave(lang, { owned: [STARTER, OWNED_A], calmPlay: true, reduceMotion: true }),
      favRaw: JSON.stringify([OWNED_A]),
      wishRaw: JSON.stringify([LOCKED_A, LOCKED_B]),
      calm: true,
      offline: true,
    };
    const { context, page, stats } = await openApp(calmVp, cfg);
    try {
      await openCollection(page);
      const flags = await page.evaluate(() => ({
        calm: document.getElementById('screen-collection')?.classList.contains('is-calm-play'),
        reduce: document.getElementById('screen-collection')?.classList.contains('is-reduce-motion'),
        dataCalm: document.getElementById('screen-collection')?.dataset.calmPlay,
        dataReduce: document.getElementById('screen-collection')?.dataset.reduceMotion,
        appCalm: document.getElementById('app')?.dataset.calm,
        appReduce: document.getElementById('app')?.dataset.reduceMotion,
      }));
      eq(flags.calm, true, `${scope}: Calm Play class active`);
      eq(flags.reduce, true, `${scope}: Reduce Motion class active`);
      eq(flags.dataCalm, 'true', `${scope}: Calm Play dataset`);
      eq(flags.dataReduce, 'true', `${scope}: Reduce Motion dataset`);
      eq(flags.appReduce, 'true', `${scope}: app Reduce Motion dataset`);
      ok(staticMotion((await readWishlist(page)).chip.motion), `${scope}: filter chip static`);
      const s0 = await readWishlist(page);
      ok(staticMotion(s0.clear.motion), `${scope}: clear static`);
      eq(s0.chip.aria, tx.sr(2), `${scope}: SR label 2 in calm mode`);

      await openDetail(page, LOCKED_A);
      let d = await readDetail(page);
      ok(staticMotion(d.button.motion), `${scope}: detail wishlist button static`);
      ok(staticMotion(d.state.motion), `${scope}: detail wishlist state static`);
      eq(d.state.text, tx.inList, `${scope}: In wishlist copy in calm mode`);
      await page.locator('#btn-collection-wishlist').click();
      await page.waitForFunction(
        () => JSON.parse(localStorage.getItem('nd.col.wish') || '[]').length === 1,
        { timeout: 3000 },
      );
      d = await readDetail(page);
      eq(d.button.text, tx.add, `${scope}: remove works in calm mode`);
      eq(d.state.hidden, true, `${scope}: state hides after remove`);
      ok(staticMotion(d.button.motion), `${scope}: button stays static after toggle`);
      await page.locator('#btn-collection-wishlist').click();
      await page.waitForFunction(
        () => JSON.parse(localStorage.getItem('nd.col.wish') || '[]').length === 2,
        { timeout: 3000 },
      );
      await closeDetail(page);
      await clearSearch(page);
      const s1 = await readWishlist(page);
      eq(s1.wishRaw, JSON.stringify([LOCKED_A, LOCKED_B]), `${scope}: re-add newest first offline`);
      ok(staticMotion(s1.chip.motion) && staticMotion(s1.clear.motion), `${scope}: controls static after toggles`);

      await page.locator('#collection-wishlist-filter').click();
      await page.waitForFunction(() => Number(document.getElementById('collection-showing')?.dataset.matched) === 2, {
        timeout: 4000,
      });
      await page.locator('#btn-collection-wishlist-clear').click();
      await page.waitForTimeout(80);
      const s2 = await readWishlist(page);
      eq(s2.clear.text, tx.confirm, `${scope}: confirm copy in calm mode`);
      ok(staticMotion(s2.clear.motion), `${scope}: confirm clear static`);
      await page.locator('#btn-collection-wishlist-clear').click();
      await page.waitForFunction(() => localStorage.getItem('nd.col.wish') === '[]', { timeout: 3000 });
      await page.waitForTimeout(60);
      const s3 = await readWishlist(page);
      eq(s3.wishRaw, '[]', `${scope}: two-tap clear works offline`);
      eq(s3.empty.text, tx.empty, `${scope}: empty state offline`);
      eq(s3.favRaw, cfg.favRaw, `${scope}: favorites untouched offline`);
      eq(stats.external, 0, `${scope}: no external requests offline`);
      deepEq(stats.errors, [], `${scope}: no page errors offline`);
      console.log(`PASS ${scope}: Calm Play, Reduce Motion static and offline wishlist works`);
    } finally {
      await context.close();
    }
  }
}

try {
  for (const vp of VIEWPORTS) {
    for (const lang of LANGS) {
      await runMatrix(vp, lang);
    }
  }
  await runEdges(VIEWPORTS[0]);
  console.log(`\nCOLLECTION WISHLIST BROWSER TEST: PASS (${checks} assertions)`);
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
