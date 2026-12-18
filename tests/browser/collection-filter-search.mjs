#!/usr/bin/env node
/**
 * Browser check for PASS I item 2 COLLECTION FILTER AND SEARCH.
 * Run after `npm run build`: node tests/browser/collection-filter-search.mjs
 * Covers 343 px and 1024 px, EN and zh, the 5 brief tests, Large text and an
 * offline Reduce Motion + Calm Play context. Serves dist/ locally.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-collection-filter.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-collection-filter');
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

const PORT = Number(process.env.COLLECTION_FILTER_PORT || 3241);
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
for (let i = 0; i < 120; i++) {
  if (server.exitCode !== null) throw new Error(`vite dev server exited early:\n${serverLog}`);
  try {
    const res = await fetch(base + '/', { cache: 'no-store' });
    if (res.ok) break;
  } catch {}
  await new Promise((r) => setTimeout(r, 250));
  if (i === 119) throw new Error(`vite dev server did not start:\n${serverLog}`);
}

const NOW = Date.UTC(2026, 11, 18, 10, 0, 0);
const STARTER = 'ship-starhopper';
const RED = 'ship-red-comet';
const LUNAR = 'ship-lunar-scout';
const CRATE_COUNT = 41;
const TOTAL = 410;
const PAGE = 24;

function seedSave({ owned = [STARTER], skin = STARTER, calmPlay = false, reduceMotion = false } = {}) {
  return {
    v: 3,
    best: 12345,
    sparks: 5000,
    sparksAt: NOW,
    owned,
    skin,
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
    lang: 'en',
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

const LABELS = {
  en: {
    placeholder: 'Search skins',
    clear: 'Clear',
    crate: 'Crate',
    allCrates: 'All crates',
    rarity: 'Rarity',
    owned: 'Owned',
    all: 'All',
    rarities: ['All', 'Common', 'Rare', 'Epic', 'Legendary', 'Secret'],
    ownedChips: ['All', 'Not owned'],
    showing: (n) => `Showing ${n} of ${TOTAL}`,
    empty: 'No skins match these filters. Try another filter or clear search.',
    equipped: 'Equipped',
    notOwned: 'Not owned',
  },
  zh: {
    placeholder: '搜索皮肤',
    clear: '清除',
    crate: '宝箱',
    allCrates: '全部宝箱',
    rarity: '稀有度',
    owned: '拥有',
    all: '全部',
    rarities: ['全部', '普通', '稀有', '史诗', '传说', '隐藏'],
    ownedChips: ['全部', '未拥有'],
    showing: (n) => `显示 ${n} / ${TOTAL}`,
    empty: '没有符合条件的皮肤。换个筛选，或清除搜索。',
    equipped: '已装备',
    notOwned: '未拥有',
  },
};

const initScript = (cfg) => `(() => { try {
  if (sessionStorage.getItem('__collection_filter_seeded')) return;
  sessionStorage.setItem('__collection_filter_seeded', '1');
  localStorage.clear();
  localStorage.setItem('nd.lang', ${JSON.stringify(cfg.lang)});
  localStorage.setItem('neonDodge.username', 'FilterQA729');
  const s = ${JSON.stringify(cfg.save)};
  localStorage.setItem('neonDodge.save', JSON.stringify(s));
  localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
  localStorage.setItem('nd.newsSeen', 'passD-1');
  ${cfg.fav ? `localStorage.setItem('nd.col.fav', ${JSON.stringify(JSON.stringify(cfg.fav))});` : ''}
  ${cfg.calm ? "localStorage.setItem('nd.calmPlay', 'true');" : "localStorage.removeItem('nd.calmPlay');"}
  ${cfg.textSize ? `localStorage.setItem('nd.set.textSize', ${JSON.stringify(cfg.textSize)});` : ''}
} catch (e) {} })();`;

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
function rgb(text) {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(String(text || ''));
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}
function isReddish(text) {
  const c = rgb(text);
  if (!c) return false;
  const [r, g, b] = c;
  return r >= 160 && r > g * 1.45 && r > b * 1.45;
}

const VIEWPORTS = [
  { name: '343x720', width: 343, height: 720 },
  { name: '1024x768', width: 1024, height: 768 },
];
const LANGS = ['en', 'zh'];

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });

async function openApp(vp, cfg) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    isMobile: vp.width < 600,
    hasTouch: vp.width < 600,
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
  try {
    await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
      timeout: 15000,
    });
  } catch (e) {
    const boot = await page.evaluate(() => ({
      state: document.getElementById('app')?.dataset.state,
      hasDebug: !!window.__neonDodge,
      text: (document.body?.innerText || '').slice(0, 400),
    }));
    console.error('BOOT FAIL', JSON.stringify({ stats, boot }));
    throw e;
  }
  if (cfg.offline) await context.setOffline(true);
  if (cfg.preloadScale) {
    await page.evaluate((scale) => {
      document.documentElement.style.setProperty('--text-scale', scale);
    }, cfg.preloadScale);
  }
  return { context, page, stats };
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

async function readCollection(page) {
  return page.evaluate(({ RED }) => {
    const R = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
    };
    const allTiles = [...document.querySelectorAll('#collection-grid .col-tile')];
    const visible = allTiles.filter((tile) => !tile.hidden);
    const showing = document.getElementById('collection-showing');
    const empty = document.getElementById('collection-empty');
    const selectedChip = document.querySelector('#collection-rarity-chips .col-chip.is-selected');
    const selectedOwned = document.querySelector('#collection-owned-chips .col-chip.is-selected');
    const cs = (el) => (el ? getComputedStyle(el) : null);
    const css = (el) => {
      const s = cs(el);
      return s
        ? {
            color: s.color,
            background: s.backgroundColor,
            borderColor: s.borderTopColor,
            outline: `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}`,
            transition: s.transitionDuration,
            animation: s.animationName,
            display: s.display,
          }
        : null;
    };
    const tileFor = (id) => document.querySelector(`#collection-grid .col-tile[data-skin="${id}"]`);
    const card = document.querySelector('#screen-collection .col-card');
    const controls = document.getElementById('collection-controls');
    return {
      vw: innerWidth,
      vh: innerHeight,
      docSW: document.documentElement.scrollWidth,
      showing: {
        matched: Number(showing?.dataset.matched),
        total: Number(showing?.dataset.total),
        showing: Number(showing?.dataset.showing),
        text: showing?.textContent ?? '',
        rect: R(showing),
      },
      allTiles: allTiles.length,
      visible: visible.map((tile) => tile.dataset.skin),
      visibleCount: visible.length,
      empty: {
        hidden: empty?.hidden,
        text: empty?.textContent ?? '',
        color: cs(empty)?.color ?? '',
        inGridArea: !!empty?.closest('.col-grid-wrap'),
        rect: R(empty),
      },
      gridHidden: document.getElementById('collection-grid')?.hidden,
      search: {
        value: document.getElementById('collection-search')?.value ?? '',
        placeholder: document.getElementById('collection-search')?.placeholder ?? '',
        aria: document.getElementById('collection-search')?.getAttribute('aria-label') ?? '',
        rect: R(document.getElementById('collection-search')),
      },
      clear: {
        text: document.getElementById('btn-collection-search-clear')?.textContent ?? '',
        aria: document.getElementById('btn-collection-search-clear')?.getAttribute('aria-label') ?? '',
        inField: !!document.getElementById('btn-collection-search-clear')?.closest('.col-search'),
        rect: R(document.getElementById('btn-collection-search-clear')),
      },
      labels: {
        crate: document.getElementById('collection-crate-label')?.textContent ?? '',
        rarity: document.getElementById('collection-rarity-label')?.textContent ?? '',
        owned: document.getElementById('collection-owned-label')?.textContent ?? '',
        crateButton: document.getElementById('collection-crate-button-label')?.textContent ?? '',
      },
      rarities: [...document.querySelectorAll('#collection-rarity-chips .col-chip')].map((chip) => ({
        id: chip.dataset.rarity,
        text: chip.textContent ?? '',
        pressed: chip.getAttribute('aria-pressed'),
        selected: chip.classList.contains('is-selected'),
        rect: R(chip),
        css: css(chip),
        minHeight: cs(chip)?.minHeight ?? '',
        fontSize: cs(chip)?.fontSize ?? '',
      })),
      ownedChips: [...document.querySelectorAll('#collection-owned-chips .col-chip')].map((chip) => ({
        id: chip.dataset.owned,
        text: chip.textContent ?? '',
        pressed: chip.getAttribute('aria-pressed'),
        selected: chip.classList.contains('is-selected'),
        rect: R(chip),
        css: css(chip),
        minHeight: cs(chip)?.minHeight ?? '',
        fontSize: cs(chip)?.fontSize ?? '',
      })),
      selectedChipCss: css(selectedChip),
      selectedOwnedCss: css(selectedOwned),
      crateButton: {
        text: document.getElementById('collection-crate-button-label')?.textContent ?? '',
        expanded: document.getElementById('collection-crate-button')?.getAttribute('aria-expanded'),
        rect: R(document.getElementById('collection-crate-button')),
        minHeight: cs(document.getElementById('collection-crate-button'))?.minHeight ?? '',
        css: css(document.getElementById('collection-crate-button')),
      },
      crateSheet: {
        hidden: document.getElementById('collection-crate-sheet-wrap')?.hidden,
        open: document.getElementById('collection-crate-sheet-wrap')?.classList.contains('is-open'),
        ariaHidden: document.getElementById('collection-crate-sheet-wrap')?.getAttribute('aria-hidden'),
        sheetCss: css(document.getElementById('collection-crate-sheet')),
        rowCount: document.querySelectorAll('#collection-crate-list .col-crate-row').length,
        firstText: document.querySelector('#collection-crate-list .col-crate-row')?.textContent ?? '',
        rows: [...document.querySelectorAll('#collection-crate-list .col-crate-row')].map((row) => ({
          crate: row.dataset.crate,
          text: row.textContent ?? '',
          pressed: row.getAttribute('aria-pressed'),
          selected: row.classList.contains('is-selected'),
          rect: R(row),
          css: css(row),
        })),
        activeElement: document.activeElement?.id ?? document.activeElement?.className ?? '',
      },
      card: R(card),
      controls: R(controls),
      controlsCss: css(controls),
      rowRects: [...document.querySelectorAll('#collection-controls .col-chip-row')].map(R),
      tileRedEquippedHidden: tileFor(RED)?.querySelector('.col-tile__equipped')?.hidden ?? null,
      tileRedEquippedText: tileFor(RED)?.querySelector('.col-tile__equipped')?.textContent ?? '',
      tileRedEquippedVisible: Boolean(tileFor(RED) && !tileFor(RED).hidden && tileFor(RED).querySelector('.col-tile__equipped') && !tileFor(RED).querySelector('.col-tile__equipped').hidden),
      tileRedStarPressed: tileFor(RED)?.querySelector('.col-tile__star')?.getAttribute('aria-pressed') ?? null,
      favRaw: localStorage.getItem('nd.col.fav'),
      filterKey: localStorage.getItem('nd.colFilter'),
      crateKey: localStorage.getItem('nd.colCrate'),
      keys: Object.keys(localStorage).sort(),
      state: window.__neonDodge ? window.__neonDodge.debugState() : null,
      controlAnim: [...document.querySelectorAll('#collection-controls, #collection-controls *')]
        .filter((el) => {
          const s = getComputedStyle(el);
          return s.display !== 'none' && s.visibility !== 'hidden';
        })
        .map((el) => {
          const s = getComputedStyle(el);
          return { tag: el.tagName, cls: el.className, animation: s.animationName, transition: s.transitionDuration };
        }),
    };
  }, { RED });
}

async function clickRarity(page, rarity) {
  await page.locator(`#collection-rarity-chips [data-rarity="${rarity}"]`).click();
}
async function clickOwned(page, owned) {
  await page.locator(`#collection-owned-chips [data-owned="${owned}"]`).click();
}
async function chooseCrate(page, crate) {
  await page.locator('#collection-crate-button').click();
  await page.waitForFunction(() => document.getElementById('collection-crate-sheet-wrap')?.hidden === false);
  await page.locator(`#collection-crate-list .col-crate-row[data-crate="${crate}"]`).click();
  await page.waitForFunction(() => document.getElementById('collection-crate-sheet-wrap')?.hidden === true);
  await page.waitForTimeout(30);
}
async function clearSearch(page) {
  await page.locator('#btn-collection-search-clear').click();
  await page.waitForTimeout(30);
}
async function resetFilters(page) {
  await clickRarity(page, 'all');
  await clickOwned(page, 'all');
  await chooseCrate(page, 'all');
  await clearSearch(page);
}

try {
  for (const vp of VIEWPORTS) {
    for (const lang of LANGS) {
      const scope = `${vp.name}-${lang}`;
      const tx = LABELS[lang];
      const save = seedSave({ owned: [STARTER, RED], skin: RED });
      const { context, page, stats } = await openApp(vp, {
        lang,
        save,
        fav: [RED],
      });
      await openCollection(page);
      let s = await readCollection(page);

      // Layout and labels.
      eq(s.search.placeholder, tx.placeholder, `${scope}: search placeholder`);
      eq(s.search.aria, tx.placeholder, `${scope}: search aria-label`);
      eq(s.clear.text, tx.clear, `${scope}: Clear label`);
      eq(s.clear.aria, tx.clear, `${scope}: Clear aria-label`);
      ok(s.clear.inField, `${scope}: Clear sits inside the field`);
      eq(s.labels.crate, tx.crate, `${scope}: Crate row label`);
      eq(s.labels.rarity, tx.rarity, `${scope}: Rarity row label`);
      eq(s.labels.owned, tx.owned, `${scope}: Owned row label`);
      eq(s.labels.crateButton, tx.allCrates, `${scope}: All crates chip`);
      deepEq(s.rarities.map((c) => c.text), tx.rarities, `${scope}: rarity chip labels`);
      deepEq(s.ownedChips.map((c) => c.text), tx.ownedChips, `${scope}: owned chip labels`);
      eq(s.rarities.length, 6, `${scope}: 6 rarity chips (All + 5)`);
      eq(s.ownedChips.length, 2, `${scope}: 2 owned chips`);
      ok(s.card.w <= 721, `${scope}: card max width 720 (${s.card.w})`);
      ok(s.docSW <= s.vw + 1, `${scope}: no horizontal overflow (${s.docSW} > ${s.vw})`);
      if (vp.width === 343) {
        ok(s.search.rect.w <= s.vw && s.clear.rect.right <= s.vw, `${scope}: search fits phone width`);
        ok(s.rowRects[0].y < s.rowRects[1].y && s.rowRects[1].y < s.rowRects[2].y, `${scope}: chip rows stack on phone`);
      }
      for (const chip of [...s.rarities, ...s.ownedChips]) {
        ok(chip.rect.h >= 44, `${scope}: chip height >= 44 (${chip.text}: ${chip.rect.h})`);
        ok(chip.minHeight === '48px' || parseFloat(chip.minHeight) >= 44, `${scope}: chip min-height >= 44 (${chip.minHeight})`);
      }
      ok(s.crateButton.rect.h >= 44, `${scope}: crate chip height >= 44`);

      // Selected chip colours: #35F2FF border, #171233 fill, #F4F1FF text, no red.
      const sel = s.selectedChipCss;
      ok(sel.borderColor === 'rgb(53, 242, 255)', `${scope}: selected chip border #35F2FF (${sel.borderColor})`);
      ok(sel.background === 'rgb(23, 18, 51)', `${scope}: selected chip fill #171233 (${sel.background})`);
      ok(sel.color === 'rgb(244, 241, 255)', `${scope}: selected chip text #F4F1FF (${sel.color})`);
      ok(!isReddish(sel.borderColor) && !isReddish(sel.background) && !isReddish(sel.color), `${scope}: selected chip has no red`);

      // Focus ring 3 px #35F2FF when moving by keyboard.
      await page.locator('#collection-search').focus();
      await page.keyboard.press('Tab'); // Clear
      await page.keyboard.press('Tab'); // Crate chip
      let ring = await page.evaluate(() => {
        const el = document.activeElement;
        const cs = getComputedStyle(el);
        return { id: el?.id ?? '', outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}` };
      });
      eq(ring.outline, 'solid 3px rgb(53, 242, 255)', `${scope}: keyboard focus ring 3px #35F2FF (${ring.id})`);
      await page.locator('#btn-collection-back').focus();

      // Test 1: counts add up.
      eq(s.showing.text, tx.showing(410), `${scope}: count line 410 on open`);
      eq(s.showing.matched, 410, `${scope}: matched 410 on open`);
      eq(s.showing.total, 410, `${scope}: total 410`);
      eq(s.allTiles, 410, `${scope}: 410 tiles`);
      eq(s.visibleCount, PAGE, `${scope}: 24 cards per page`);
      eq(s.showing.showing, PAGE, `${scope}: showing dataset 24`);

      const rarityCounts = [];
      for (const rarity of ['common', 'rare', 'epic', 'legendary', 'secret']) {
        await clickRarity(page, rarity);
        const cur = await readCollection(page);
        eq(cur.showing.total, 410, `${scope}: rarity ${rarity} total 410`);
        ok(cur.showing.matched > 0, `${scope}: rarity ${rarity} has matches`);
        eq(cur.selectedChipCss.borderColor, 'rgb(53, 242, 255)', `${scope}: selected ${rarity} chip border`);
        eq(cur.selectedChipCss.background, 'rgb(23, 18, 51)', `${scope}: selected ${rarity} chip fill`);
        eq(cur.selectedChipCss.color, 'rgb(244, 241, 255)', `${scope}: selected ${rarity} chip text`);
        rarityCounts.push(cur.showing.matched);
        const chip = cur.rarities.find((c) => c.id === rarity);
        eq(chip.pressed, 'true', `${scope}: ${rarity} aria-pressed`);
        eq(chip.selected, true, `${scope}: ${rarity} is-selected`);
      }
      eq(rarityCounts.reduce((a, b) => a + b, 0), 410, `${scope}: rarity sum 410 (${rarityCounts.join('+')})`);
      deepEq(rarityCounts, [197, 101, 62, 35, 15], `${scope}: rarity bucket counts`);
      await clickRarity(page, 'all');

      // Crate sheet: All crates + 41 rows; a crate row equals its skins.
      await page.locator('#collection-crate-button').click();
      await page.waitForFunction(() => document.getElementById('collection-crate-sheet-wrap')?.hidden === false);
      s = await readCollection(page);
      eq(s.crateSheet.rowCount, CRATE_COUNT + 1, `${scope}: crate sheet = 41 rows + All crates`);
      eq(s.crateSheet.firstText, tx.allCrates, `${scope}: crate sheet first row All crates`);
      eq(s.crateSheet.rows.filter((r) => r.crate !== 'all').length, CRATE_COUNT, `${scope}: 41 crate rows`);
      ok(s.crateSheet.rows.every((r) => r.rect.h >= 44), `${scope}: crate rows height >= 44`);
      eq(s.crateSheet.ariaHidden, 'false', `${scope}: crate sheet visible`);
      const allRow = s.crateSheet.rows.find((r) => r.crate === 'all');
      eq(allRow.pressed, 'true', `${scope}: All crates selected in sheet`);
      await page.locator('#collection-crate-list .col-crate-row[data-crate="animal"]').click();
      await page.waitForFunction(() => document.getElementById('collection-crate-sheet-wrap')?.hidden === true);
      s = await readCollection(page);
      eq(s.showing.matched, 10, `${scope}: animal crate has 10 skins`);
      eq(s.visibleCount, 10, `${scope}: animal shows 10 cards`);
      eq(s.showing.text, tx.showing(10), `${scope}: animal count line`);
      eq(s.labels.crateButton, lang === 'zh' ? '动物宝箱' : 'ANIMAL', `${scope}: crate chip shows chosen crate`);
      eq(s.filterKey, null, `${scope}: crate filter does not write nd.colFilter`);
      eq(s.crateKey, null, `${scope}: crate filter does not write nd.colCrate`);

      // 24 per page loads more when the list scrolls.
      await resetFilters(page);
      s = await readCollection(page);
      eq(s.visibleCount, 24, `${scope}: reset to 24 shown`);
      await page.evaluate(() => {
        const wrap = document.getElementById('collection-grid-wrap');
        wrap.scrollTop = wrap.scrollHeight;
      });
      await page.waitForFunction(() => {
        const visible = [...document.querySelectorAll('#collection-grid .col-tile')].filter((t) => !t.hidden);
        return visible.length >= 48;
      }, { timeout: 4000 });
      s = await readCollection(page);
      eq(s.visibleCount, 48, `${scope}: scroll loads next 24 cards`);
      await page.evaluate(() => {
        const wrap = document.getElementById('collection-grid-wrap');
        wrap.scrollTop = 0;
      });

      // Test 2: Owned + Not owned = 410; owned rises after new crate skins.
      await clickOwned(page, 'not-owned');
      s = await readCollection(page);
      eq(s.showing.matched, 408, `${scope}: 2 owned leaves 408 not owned`);
      eq(s.state.collection.owned, 2, `${scope}: owned count 2`);
      eq(s.showing.matched + s.state.collection.owned, 410, `${scope}: owned + not owned = 410`);
      const collectedText = await page.locator('#collection-count').textContent();
      ok(collectedText.includes('2') && collectedText.includes('410'), `${scope}: header collected 2 of 410 (${collectedText})`);
      await clickOwned(page, 'all');
      s = await readCollection(page);
      eq(s.showing.matched, 410, `${scope}: owned all = 410`);

      // One crate open adds new skins: owned rises, not-owned falls, sum stays 410.
      await page.evaluate(
        ({ starter, red, lunar }) => window.__neonDodge.debugMergeSave({ owned: [starter, red, lunar] }),
        { starter: STARTER, red: RED, lunar: LUNAR },
      );
      await page.waitForFunction(() => window.__neonDodge.debugState().collection.owned === 3);
      await clickOwned(page, 'not-owned');
      s = await readCollection(page);
      eq(s.state.collection.owned, 3, `${scope}: owned rises to 3 after crate skins`);
      eq(s.showing.matched, 407, `${scope}: not owned falls to 407`);
      eq(s.showing.matched + s.state.collection.owned, 410, `${scope}: sum stays 410 after crate open`);
      await clickOwned(page, 'all');

      // Test 3: search trims, ignores case, matches zh, combines filters, Clear restores 410.
      await page.locator('#collection-search').fill('  NEON ');
      await page.waitForTimeout(50);
      s = await readCollection(page);
      ok(s.showing.matched > 0 && s.showing.matched < 410, `${scope}: NEON search matches a subset (${s.showing.matched})`);
      eq(s.showing.text, tx.showing(s.showing.matched), `${scope}: search count line matched / 410`);
      const neonCount = s.showing.matched;
      await page.locator('#collection-search').fill('neon');
      await page.waitForTimeout(50);
      s = await readCollection(page);
      eq(s.showing.matched, neonCount, `${scope}: search ignores case`);

      await page.locator('#collection-search').fill('星跃火箭');
      await page.waitForTimeout(50);
      s = await readCollection(page);
      ok(s.showing.matched >= 1, `${scope}: zh name matches with one query (${s.showing.matched})`);
      ok(s.visible.includes(STARTER), `${scope}: zh search finds starter`);

      await page.locator('#collection-search').fill('');
      await chooseCrate(page, 'spaceship');
      await clickRarity(page, 'rare');
      s = await readCollection(page);
      eq(s.showing.matched, 2, `${scope}: crate spaceship + rarity rare = 2`);
      await clickOwned(page, 'not-owned');
      await page.locator('#collection-search').fill('  ASTRO ');
      await page.waitForTimeout(50);
      s = await readCollection(page);
      eq(s.showing.matched, 1, `${scope}: filters + search combine with AND`);
      deepEq(s.visible, ['ship-astro-blaze'], `${scope}: combined result is ship-astro-blaze`);
      await clearSearch(page);
      s = await readCollection(page);
      eq(s.search.value, '', `${scope}: Clear empties the text only`);
      eq(s.showing.matched, 2, `${scope}: Clear keeps crate + rarity + owned filters`);
      eq(s.crateButton.text, lang === 'zh' ? '太空宝箱' : 'SPACESHIP', `${scope}: crate filter kept after Clear`);
      eq(s.rarities.find((c) => c.id === 'rare').pressed, 'true', `${scope}: rarity kept after Clear`);
      eq(s.ownedChips.find((c) => c.id === 'not-owned').pressed, 'true', `${scope}: owned kept after Clear`);
      await clickOwned(page, 'all');
      await clickRarity(page, 'all');
      await chooseCrate(page, 'all');
      s = await readCollection(page);
      eq(s.showing.text, tx.showing(410), `${scope}: Clear + reset restores 410`);
      eq(s.showing.matched, 410, `${scope}: matched restored 410`);

      // Test 4: empty state line in EN/zh; controls stay live; no red.
      await page.locator('#collection-search').fill('NO SUCH SKIN ZZ');
      await page.waitForTimeout(50);
      s = await readCollection(page);
      eq(s.showing.matched, 0, `${scope}: no-match matched 0`);
      eq(s.showing.text, tx.showing(0), `${scope}: no-match count line`);
      eq(s.empty.hidden, false, `${scope}: empty state visible`);
      eq(s.empty.text, tx.empty, `${scope}: exact empty state line`);
      ok(s.empty.inGridArea, `${scope}: empty state sits in the grid area`);
      eq(s.gridHidden, true, `${scope}: skin grid hidden when empty`);
      ok(!isReddish(s.empty.color), `${scope}: empty state has no red (${s.empty.color})`);
      await clickRarity(page, 'secret');
      await clickOwned(page, 'not-owned');
      s = await readCollection(page);
      eq(s.empty.hidden, false, `${scope}: empty state stays while filters change`);
      eq(s.showing.matched, 0, `${scope}: still no match`);
      await page.locator('#collection-search').fill('AURORA');
      await page.waitForTimeout(50);
      s = await readCollection(page);
      ok(s.showing.matched > 0, `${scope}: controls remain usable after empty state (${s.showing.matched})`);
      eq(s.empty.hidden, true, `${scope}: empty state hides on match`);
      await resetFilters(page);

      // Test 5: state/save: no filter key written, favourites/equipped unchanged, reset on reopen.
      s = await readCollection(page);
      ok(s.keys.includes('nd.col.fav'), `${scope}: nd.col.fav seeded`);
      const keysBefore = s.keys.join(',');
      eq(s.favRaw, JSON.stringify([RED]), `${scope}: favourite seeded`);
      ok(s.tileRedEquippedText === `✓ ${tx.equipped}` || s.tileRedEquippedText.includes(tx.equipped), `${scope}: equipped mark text (${s.tileRedEquippedText})`);
      eq(s.tileRedStarPressed, 'true', `${scope}: favourite star visible`);
      ok(s.tileRedEquippedVisible, `${scope}: equipped mark shows on open`);
      await page.locator('#collection-search').fill('TABBY');
      await page.waitForTimeout(50);
      s = await readCollection(page);
      eq(s.showing.matched, 1, `${scope}: filter hides equipped/favourite tile`);
      ok(!s.visible.includes(RED), `${scope}: equipped tile hidden by search`);
      eq(s.tileRedStarPressed, 'true', `${scope}: hidden favourite keeps state`);
      eq(s.favRaw, JSON.stringify([RED]), `${scope}: filter does not change nd.col.fav`);
      eq(s.filterKey, null, `${scope}: filter writes no nd.colFilter`);
      eq(s.crateKey, null, `${scope}: filter writes no nd.colCrate`);
      eq(s.keys.join(','), keysBefore, `${scope}: filter/search writes no new key`);
      await clearSearch(page);
      s = await readCollection(page);
      ok(s.visible.includes(RED), `${scope}: favourite/equipped tile returns after Clear`);
      eq(s.tileRedStarPressed, 'true', `${scope}: favourite state kept`);
      ok(s.tileRedEquippedVisible, `${scope}: equipped mark shows when visible`);
      eq(s.favRaw, JSON.stringify([RED]), `${scope}: filter/search never writes nd.col.fav`);
      eq(s.keys.join(','), keysBefore, `${scope}: no key written by filter/search`);

      // Leave Collection and reopen: filters reset; favourites and equipped stay.
      await clickRarity(page, 'secret');
      await chooseCrate(page, 'animal');
      await page.locator('#collection-search').fill('AURORA');
      await page.waitForTimeout(50);
      await page.locator('#btn-collection-back').click();
      await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'menu');
      await openCollection(page);
      s = await readCollection(page);
      eq(s.search.value, '', `${scope}: search resets when leaving Collection`);
      eq(s.showing.text, tx.showing(410), `${scope}: filters reset on reopen`);
      eq(s.showing.matched, 410, `${scope}: matched 410 on reopen`);
      eq(s.rarities.find((c) => c.id === 'all').pressed, 'true', `${scope}: rarity resets to All`);
      eq(s.ownedChips.find((c) => c.id === 'all').pressed, 'true', `${scope}: owned resets to All`);
      eq(s.labels.crateButton, tx.allCrates, `${scope}: crate resets to All crates`);
      eq(s.favRaw, JSON.stringify([RED]), `${scope}: favourites unchanged on reopen`);
      eq(s.filterKey, null, `${scope}: reopen writes no nd.colFilter`);
      eq(s.crateKey, null, `${scope}: reopen writes no nd.colCrate`);
      eq(s.tileRedStarPressed, 'true', `${scope}: favourite kept after reopen`);
      ok(s.tileRedEquippedVisible, `${scope}: equipped mark kept after reopen`);

      // Equipped mark follows the selected skin.
      await page.evaluate(({ starter }) => window.__neonDodge.debugMergeSave({ skin: starter }), { starter: STARTER });
      await page.waitForTimeout(80);
      s = await readCollection(page);
      ok(s.tileRedEquippedHidden === true || s.tileRedEquippedVisible === false, `${scope}: equipped moves away from old skin`);
      eq(s.state.collection.owned, 3, `${scope}: ownership unchanged by filters`);
      eq(stats.external, 0, `${scope}: no external requests`);
      deepEq(stats.errors, [], `${scope}: no page errors`);

      // Large text: chips get taller, never clipped, no horizontal overflow.
      await page.evaluate(() => localStorage.setItem('nd.set.textSize', 'l'));
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
        timeout: 15000,
      });
      await openCollection(page);
      const large = await page.evaluate(() => {
        const chips = [...document.querySelectorAll('#collection-controls .col-chip, #collection-crate-button, .col-chip-row, .col-search, #collection-search, #btn-collection-search-clear')];
        return {
          htmlSize: document.documentElement.dataset.textSize,
          scale: getComputedStyle(document.documentElement).getPropertyValue('--text-scale'),
          chips: chips.map((el) => {
            const r = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            return {
              text: (el.textContent || '').trim().slice(0, 12),
              h: r.height,
              w: r.width,
              overflowX: el.scrollWidth > el.clientWidth + 1,
              overflowY: el.scrollHeight > el.clientHeight + 1 && !el.matches('input'),
              fontSize: cs.fontSize,
              minHeight: cs.minHeight,
              whiteSpace: cs.whiteSpace,
            };
          }),
          docSW: document.documentElement.scrollWidth,
          vw: innerWidth,
        };
      });
      eq(large.htmlSize, 'l', `${scope}: large text applied`);
      ok(large.chips.every((c) => c.h >= 44), `${scope}: large text chips stay >= 44 high (${JSON.stringify(large.chips.filter((c) => c.h < 44))})`);
      ok(large.chips.every((c) => !c.overflowY), `${scope}: large text chips are not clipped vertically`);
      ok(large.chips.every((c) => !c.overflowX), `${scope}: large text chips are not clipped horizontally`);
      ok(large.docSW <= large.vw + 1, `${scope}: large text has no horizontal overflow`);
      ok(large.chips.filter((c) => parseFloat(c.minHeight) >= 44).length > 0, `${scope}: large text chips keep min-height`);

      console.log(`PASS ${scope}: tests 1-5, labels, layout, Large text (${stats.errors.length} errors)`);
      await context.close();
    }
  }

  // Offline + Reduce Motion + Calm Play: static list and crate sheet, no errors, no network.
  for (const { vp, lang } of [
    { vp: VIEWPORTS[0], lang: 'en' },
    { vp: VIEWPORTS[1], lang: 'zh' },
  ]) {
    const scope = `offline-${vp.name}-${lang}`;
    const save = seedSave({ owned: [STARTER, RED], skin: RED, calmPlay: true, reduceMotion: true });
    const { context, page, stats } = await openApp(vp, { lang, save, fav: [RED], calm: true, offline: true });
    await openCollection(page);
    const s = await readCollection(page);
    eq(s.showing.matched, 410, `${scope}: offline full function (410)`);
    eq(s.visibleCount, PAGE, `${scope}: offline 24 cards per page`);
    eq(s.state.collection.reduceMotion, true, `${scope}: Reduce Motion active`);
    eq(s.state.collection.calmPlay, true, `${scope}: Calm Play active`);
    const animated = s.controlAnim.filter((c) => c.animation !== 'none' || c.transition !== '0s');
    deepEq(animated, [], `${scope}: Reduce Motion wins, no slide/fade on controls`);
    ok(s.controlsCss.transition === '0s' && s.controlsCss.animation === 'none', `${scope}: controls static`);

    await page.locator('#collection-crate-button').click();
    await page.waitForFunction(() => document.getElementById('collection-crate-sheet-wrap')?.hidden === false);
    const sheet = await readCollection(page);
    eq(sheet.crateSheet.sheetCss.transition, '0s', `${scope}: crate sheet no slide/fade`);
    eq(sheet.crateSheet.sheetCss.animation, 'none', `${scope}: crate sheet no animation`);
    ok(sheet.crateSheet.rows.every((r) => r.css.transition === '0s' && r.css.animation === 'none'), `${scope}: crate rows static`);
    await page.locator('#collection-crate-list .col-crate-row[data-crate="animal"]').click();
    await page.waitForTimeout(50);
    const filtered = await readCollection(page);
    eq(filtered.showing.matched, 10, `${scope}: offline crate filter works`);
    await page.locator('#collection-search').fill('TABBY');
    await page.waitForTimeout(50);
    const searched = await readCollection(page);
    eq(searched.showing.matched, 1, `${scope}: offline search works`);
    eq(stats.external, 0, `${scope}: no external requests offline`);
    deepEq(stats.errors, [], `${scope}: no page errors offline`);
    console.log(`PASS ${scope}: offline Reduce Motion + Calm Play static`);
    await context.close();
  }

  console.log(`\nCOLLECTION FILTER AND SEARCH BROWSER TEST: PASS (${checks} assertions)`);
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
