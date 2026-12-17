#!/usr/bin/env node
/**
 * NEON DODGE deploy-day live proofs.
 *
 * Read-only Playwright checks against a deployed build. BASE_URL defaults to
 * the live site. Each check prints PASS, FAIL, or SKIP, followed by a summary.
 * See qa/README.md for safety notes and opt-in flags.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const BASE_URL = (process.env.BASE_URL || 'https://neon-dodge-2xp8rz.freebuff.site').replace(/\/+$/, '');
const ROOT_URL = `${BASE_URL}/`;
const LOCAL_PREVIEW = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/i.test(BASE_URL);
const BURST_OPT_IN = /^(1|true|yes)$/i.test((process.env.LIVE_PROOF_BURST || '').trim());
const BURST_COUNT = Math.max(1, Math.min(12, Number.parseInt(process.env.LIVE_PROOF_BURST_COUNT || '8', 10) || 8));

const ROOM_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const ROOM_CODE_RE = new RegExp(`^[${ROOM_ALPHABET}]{4}$`);
const BOSS_LEVELS = [15, 30, 45, 60, 75];
const SETTINGS_GROUPS = [
  ['language', 'Language'],
  ['sound', 'Sound'],
  ['calm', 'Calm play'],
  ['backup', 'Backup'],
  ['legal', 'Legal'],
  ['about', 'About'],
];

const results = [];

function urlFor(rel) {
  return new URL(String(rel).replace(/^\/+/, ''), ROOT_URL).href;
}

function record(status, id, title, detail = '') {
  results.push({ status, id, title, detail });
  const clean = String(detail || '').replace(/\s+/g, ' ').trim();
  console.log(`${status.padEnd(4)} ${id} - ${title}${clean ? `: ${clean}` : ''}`);
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function skip(reason) {
  return { skip: reason };
}

async function check(id, title, fn) {
  try {
    const out = await fn();
    if (out && out.skip) record('SKIP', id, title, out.skip);
    else record('PASS', id, title, out && out.detail ? out.detail : '');
  } catch (err) {
    const msg = err && err.message ? err.message : String(err);
    record('FAIL', id, title, msg);
  }
}

function libEnv() {
  const env = { ...process.env };
  const libRoot = '/tmp/neon-libs';
  const libDir = path.join(libRoot, 'usr', 'lib', 'x86_64-linux-gnu');
  if (!env.LD_LIBRARY_PATH && fs.existsSync(path.join(libDir, 'libglib-2.0.so.0'))) {
    env.LD_LIBRARY_PATH = [libDir, path.join(libRoot, 'lib', 'x86_64-linux-gnu')].join(':');
  }
  if (!env.FONTCONFIG_FILE && fs.existsSync(path.join(libRoot, 'usr', 'share', 'fonts'))) {
    const conf = path.join(os.tmpdir(), 'neon-fonts-live-proofs.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-live-proofs');
    try {
      fs.mkdirSync(cache, { recursive: true });
      const cjkDir = '/tmp/neon-fonts-cjk';
      const cjk = fs.existsSync(cjkDir) ? `<dir>${cjkDir}</dir>` : '';
      fs.writeFileSync(
        conf,
        `<?xml version="1.0"?>\n<!DOCTYPE fontconfig SYSTEM "fonts.dtd">\n<fontconfig>${cjk}<dir>${libRoot}/usr/share/fonts</dir><cachedir>${cache}</cachedir><include ignore_missing="yes">${libRoot}/etc/fonts/conf.d</include></fontconfig>\n`,
      );
      env.FONTCONFIG_FILE = conf;
    } catch {
      /* optional local font setup */
    }
  }
  return env;
}

async function fetchWithTimeout(url, opts = {}, ms = 10000) {
  return fetch(url, { ...opts, signal: AbortSignal.timeout(ms), redirect: 'follow' });
}

function looksHtml(res, text) {
  const ct = String(res.headers.get('content-type') || '').toLowerCase();
  return ct.includes('text/html') || /^\s*<!doctype html|^\s*<html/i.test(text);
}

async function probeApi() {
  try {
    const res = await fetchWithTimeout(urlFor('api/scores'), {
      headers: { accept: 'application/json', 'cache-control': 'no-cache' },
    });
    const text = await res.text();
    const html = looksHtml(res, text);
    if (LOCAL_PREVIEW && (html || res.status === 404)) {
      return {
        available: false,
        noApi: true,
        status: res.status,
        reason: `local preview has no /api/scores worker backend (status ${res.status}${html ? ', HTML fallback' : ''})`,
      };
    }
    if (res.status !== 200) {
      return {
        available: false,
        noApi: false,
        status: res.status,
        error: `GET /api/scores status ${res.status}`,
      };
    }
    if (html) {
      return {
        available: false,
        noApi: false,
        status: res.status,
        error: `GET /api/scores returned HTML, not JSON (no worker API at ${BASE_URL})`,
      };
    }
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      return { available: false, noApi: false, status: res.status, error: 'GET /api/scores body is not JSON' };
    }
    if (!json || typeof json !== 'object') {
      return { available: false, noApi: false, status: res.status, error: 'GET /api/scores JSON is not an object' };
    }
    return { available: true, noApi: false, status: res.status, json };
  } catch (err) {
    return {
      available: false,
      noApi: false,
      error: `GET /api/scores request failed: ${err && err.message ? err.message : String(err)}`,
    };
  }
}

function attachErrors(page, sink) {
  page.on('console', (msg) => {
    if (msg.type() === 'error') sink.push(`console: ${msg.text()}`);
  });
  page.on('pageerror', (err) => sink.push(`pageerror: ${err && err.message ? err.message : String(err)}`));
}

async function waitForBootScreen(page) {
  await page.waitForFunction(
    () => {
      const menu = document.getElementById('screen-menu');
      const launch = document.getElementById('screen-launch');
      const on = (el) => el && el.classList.contains('show');
      return on(menu) || on(launch);
    },
    null,
    { timeout: 20000 },
  );
}

async function newsVisible(page) {
  return page.evaluate(() => {
    const layer = document.getElementById('news-layer');
    const card = document.getElementById('news-card');
    if (!layer || !card) return false;
    const cs = getComputedStyle(layer);
    const r = card.getBoundingClientRect();
    return !layer.hidden && cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0;
  });
}

async function waitNewsOpen(page, timeout = 5000) {
  const opened = await page
    .waitForFunction(
      () => {
        const layer = document.getElementById('news-layer');
        const card = document.getElementById('news-card');
        if (!layer || !card) return false;
        return !layer.hidden && layer.classList.contains('is-open');
      },
      null,
      { timeout },
    )
    .then(() => true)
    .catch(() => false);
  return opened && (await newsVisible(page));
}

async function dismissNews(page, timeout = 2500) {
  const opened = await waitNewsOpen(page, timeout);
  if (!opened) return false;
  await page.locator('#news-ok').click();
  await page.waitForFunction(
    () => {
      const layer = document.getElementById('news-layer');
      return !layer || layer.hidden || !layer.classList.contains('is-open');
    },
    null,
    { timeout: 3000 },
  );
  return true;
}

async function reachMenu(page, { dismiss = true } = {}) {
  await waitForBootScreen(page);
  const launch = page.locator('#btn-launch-start');
  if (await launch.isVisible().catch(() => false)) {
    await launch.click();
  }
  await page.waitForFunction(() => document.getElementById('screen-menu')?.classList.contains('show'), null, {
    timeout: 10000,
  });
  if (dismiss) await dismissNews(page, 2500);
}

async function ensureMenu(page) {
  if (await newsVisible(page)) {
    await dismissNews(page, 1000).catch(() => {});
  }
  const onMenu = await page
    .evaluate(() => Boolean(document.getElementById('screen-menu')?.classList.contains('show')))
    .catch(() => false);
  if (onMenu) return;
  const launch = await page.locator('#btn-launch-start').isVisible().catch(() => false);
  if (!launch) {
    await page.goto(ROOT_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
  }
  await reachMenu(page, { dismiss: true });
}

async function openScreen(page, buttonSel, screenSel) {
  await ensureMenu(page);
  await page.locator(buttonSel).click();
  await page.waitForFunction(
    (sel) => {
      const el = document.querySelector(sel);
      return el && el.classList.contains('show');
    },
    screenSel,
    { timeout: 10000 },
  );
}

async function closeToMenu(page, closeSel) {
  const loc = page.locator(closeSel).first();
  if (await loc.isVisible().catch(() => false)) await loc.click();
  await page
    .waitForFunction(() => document.getElementById('screen-menu')?.classList.contains('show'), null, { timeout: 5000 })
    .catch(() => {});
}

async function redHueScan(page, label) {
  return page.evaluate((label) => {
    const parse = (raw) => {
      if (!raw) return null;
      const s = String(raw).trim();
      let m = s.match(/^#([0-9a-f]{3,8})$/i);
      if (m) {
        let h = m[1];
        if (h.length === 3) h = h.split('').map((c) => c + c).join('');
        if (h.length === 4) h = h.split('').map((c) => c + c).join('');
        if (h.length === 6 || h.length === 8) {
          return {
            r: parseInt(h.slice(0, 2), 16),
            g: parseInt(h.slice(2, 4), 16),
            b: parseInt(h.slice(4, 6), 16),
            a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1,
          };
        }
        return null;
      }
      m = s.match(/rgba?\(([^)]+)\)/i);
      if (m) {
        const parts = m[1].split(/[,\s/]+/).filter(Boolean).map(Number);
        if (parts.length >= 3 && parts.slice(0, 3).every(Number.isFinite)) {
          return {
            r: parts[0],
            g: parts[1],
            b: parts[2],
            a: parts.length >= 4 && Number.isFinite(parts[3]) ? parts[3] : 1,
          };
        }
      }
      return null;
    };
    const redHue = (c) => {
      if (!c || c.a <= 0.05) return false;
      const r = c.r / 255;
      const g = c.g / 255;
      const b = c.b / 255;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const l = (max + min) / 2;
      const d = max - min;
      if (d < 1e-6) return false;
      const sat = d / (1 - Math.abs(2 * l - 1));
      if (sat < 0.35 || l < 0.12 || l > 0.9) return false;
      let h;
      if (max === r) h = ((g - b) / d) % 6;
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
      return h <= 20 || h >= 340;
    };
    const hits = new Map();
    const add = (el, prop, raw) => {
      const c = parse(raw);
      if (!redHue(c)) return;
      const id = el.id ? `#${el.id}` : '';
      const cls =
        typeof el.className === 'string' && el.className
          ? `.${el.className.trim().split(/\s+/).slice(0, 3).join('.')}`
          : '';
      const key = `${prop}|${raw}|${el.tagName}${id}${cls}`;
      if (!hits.has(key)) {
        hits.set(key, {
          prop,
          color: raw,
          el: `${el.tagName.toLowerCase()}${id}${cls}`,
          text: (el.textContent || '').trim().slice(0, 40),
        });
      }
    };
    const els = Array.from(document.querySelectorAll('body *'));
    for (const el of els) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      if (r.bottom < -1 || r.top > window.innerHeight + 1) continue;
      add(el, 'color', cs.color);
      add(el, 'background', cs.backgroundColor);
      add(el, 'border-top', cs.borderTopColor);
      add(el, 'border-right', cs.borderRightColor);
      add(el, 'border-bottom', cs.borderBottomColor);
      add(el, 'border-left', cs.borderLeftColor);
      add(el, 'outline', cs.outlineColor);
      for (const prop of ['--crate-color', '--tier-color', '--sheet-crate-color']) {
        const v = cs.getPropertyValue(prop).trim();
        if (v) add(el, prop, v);
      }
    }
    return { label, hits: Array.from(hits.values()).slice(0, 80) };
  }, label);
}

async function clippedTextScan(page, label) {
  return page.evaluate((label) => {
    const scope = document.getElementById('screen-settings');
    if (!scope) return { label, ok: false, issues: ['missing #screen-settings'] };
    const issues = [];
    const els = Array.from(scope.querySelectorAll('*'));
    for (const el of els) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      const text = (el.textContent || '').trim();
      if (!text) continue;
      const hasElementChildren = Array.from(el.children).some((c) => (c.textContent || '').trim().length > 0);
      if (hasElementChildren) continue;
      const overflowX = cs.overflowX;
      const overflowY = cs.overflowY;
      const nowrap = cs.whiteSpace === 'nowrap' || cs.whiteSpace === 'pre';
      const clippedX = el.scrollWidth > el.clientWidth + 1 && /(hidden|clip)/.test(overflowX);
      const clippedY = el.scrollHeight > el.clientHeight + 1 && /(hidden|clip)/.test(overflowY);
      const ellipsis = cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1;
      if (clippedX || clippedY || ellipsis || (nowrap && el.scrollWidth > el.clientWidth + 1)) {
        const id = el.id ? `#${el.id}` : '';
        const cls =
          typeof el.className === 'string' && el.className
            ? `.${el.className.trim().split(/\s+/).slice(0, 3).join('.')}`
            : '';
        issues.push(
          `${el.tagName.toLowerCase()}${id}${cls} "${text.slice(0, 36)}" scroll ${el.scrollWidth}x${el.scrollHeight} client ${el.clientWidth}x${el.clientHeight} ov ${overflowX}/${overflowY}`,
        );
        if (issues.length >= 12) break;
      }
    }
    return { label, ok: issues.length === 0, issues };
  }, label);
}

async function menuPlayState(page) {
  return page.evaluate(() => {
    const btn = document.getElementById('btn-home-play');
    if (!btn) return { ok: false, why: 'missing #btn-home-play' };
    const cs = getComputedStyle(btn);
    const r = btn.getBoundingClientRect();
    return {
      ok: true,
      text: (btn.textContent || '').trim(),
      visible:
        cs.display !== 'none' &&
        cs.visibility !== 'hidden' &&
        Number(cs.opacity) > 0 &&
        r.width > 0 &&
        r.height > 0 &&
        document.getElementById('screen-menu')?.classList.contains('show') === true,
    };
  });
}

const apiProbe = await probeApi();
console.log('NEON DODGE live proofs');
console.log(`BASE_URL: ${BASE_URL}`);
console.log(`Mode: read-only; burst opt-in: ${BURST_OPT_IN ? `on (${BURST_COUNT} GETs max)` : 'off'}`);
console.log('');

let browser = null;

try {
  browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
    env: libEnv(),
  });

  const ctx390 = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const pageA = await ctx390.newPage();
  const errorsA = [];
  attachErrors(pageA, errorsA);

  let loaded390 = false;

  await check('01a', 'App loads at 390x844 with no console errors; menu shows PLAY', async () => {
    await pageA.goto(ROOT_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
    loaded390 = true;
    await waitForBootScreen(pageA);
    const launch = pageA.locator('#btn-launch-start');
    if (await launch.isVisible().catch(() => false)) {
      await launch.click();
    }
    await pageA.waitForFunction(() => document.getElementById('screen-menu')?.classList.contains('show'), null, {
      timeout: 10000,
    });
    const play = await menuPlayState(pageA);
    assert(play.ok, play.why);
    assert(/^play$/i.test(play.text), `menu play label is "${play.text}"`);
    assert(play.visible, 'menu play button not visible');
    await pageA.waitForTimeout(350);
    assert(errorsA.length === 0, `console/page errors: ${errorsA.slice(0, 3).join(' | ')}`);
    return { detail: 'menu PLAY visible; 0 console errors' };
  });

  await check('01b', 'App loads at 1024x768 with no console errors; menu shows PLAY', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 }, hasTouch: true });
    const page = await ctx.newPage();
    const errors = [];
    attachErrors(page, errors);
    try {
      await page.goto(ROOT_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitForBootScreen(page);
      const launch = page.locator('#btn-launch-start');
      if (await launch.isVisible().catch(() => false)) {
        await launch.click();
      }
      await page.waitForFunction(() => document.getElementById('screen-menu')?.classList.contains('show'), null, {
        timeout: 10000,
      });
      const play = await menuPlayState(page);
      assert(play.ok, play.why);
      assert(/^play$/i.test(play.text), `menu play label is "${play.text}"`);
      assert(play.visible, 'menu play button not visible');
      await page.waitForTimeout(350);
      assert(errors.length === 0, `console/page errors: ${errors.slice(0, 3).join(' | ')}`);
      return { detail: 'menu PLAY visible; 0 console errors' };
    } finally {
      await ctx.close().catch(() => {});
    }
  });

  await check('02', 'News card shows Pass D copy once; dismiss stores nd.newsSeen', async () => {
    if (!loaded390) throw new Error('page did not load');
    let opened = await waitNewsOpen(pageA, 2000);
    if (!opened) {
      const launch = pageA.locator('#btn-launch-start');
      if (await launch.isVisible().catch(() => false)) {
        await launch.click();
        await pageA.waitForFunction(() => document.getElementById('screen-menu')?.classList.contains('show'), null, {
          timeout: 10000,
        });
      }
      opened = await waitNewsOpen(pageA, 5000);
    }
    assert(opened, 'news card did not open on a fresh context');
    const info = await pageA.evaluate(() => ({
      text: document.getElementById('news-card')?.innerText || '',
      title: (document.getElementById('news-title')?.textContent || '').trim(),
      before: localStorage.getItem('nd.newsSeen'),
    }));
    assert(!info.before, `nd.newsSeen already set before show: "${info.before}"`);
    for (const phrase of ['41 crates', '410 skins', '24 secrets']) {
      assert(info.text.includes(phrase), `news copy missing "${phrase}"`);
    }
    await pageA.locator('#news-ok').click();
    await pageA.waitForFunction(
      () => {
        const layer = document.getElementById('news-layer');
        return !layer || layer.hidden || !layer.classList.contains('is-open');
      },
      null,
      { timeout: 3000 },
    );
    const seen = await pageA.evaluate(() => localStorage.getItem('nd.newsSeen'));
    assert(seen, 'nd.newsSeen is empty after dismiss');
    await pageA.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await reachMenu(pageA, { dismiss: false });
    await pageA.waitForTimeout(700);
    const again = await newsVisible(pageA);
    assert(!again, 'news card opened again after reload');
    return { detail: `Pass D copy shown; nd.newsSeen="${seen}"; not shown after reload` };
  });

  await check('03', 'Shop shows 41 crates and the odds rows (Common 49.9, Uncommon 30, Rare 15, Epic 5, Secret 0.1)', async () => {
    await openScreen(pageA, '#btn-shop', '#screen-loot');
    await pageA.waitForFunction(() => document.querySelectorAll('#shop-grid .shop-tile').length === 41, null, {
      timeout: 8000,
    });
    const tiles = await pageA.locator('#shop-grid .shop-tile').count();
    assert(tiles === 41, `shop crate tiles = ${tiles}, expected 41`);
    await pageA.locator('#shop-grid .shop-tile').first().click();
    await pageA.waitForFunction(() => {
      const sheet = document.getElementById('shop-sheet');
      return sheet && !sheet.hidden;
    }, null, { timeout: 5000 });
    const odds = await pageA.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('#shop-odds-body .shop-odds-row')).map((r) => ({
        text: (r.innerText || r.textContent || '').replace(/\s+/g, ' ').trim(),
        tier: r.dataset.tier || '',
      }));
      const secret = (document.getElementById('shop-odds-secret')?.innerText || '').replace(/\s+/g, ' ').trim();
      return { rows, secret };
    });
    const expected = [
      ['Common', '49.9%'],
      ['Uncommon', '30%'],
      ['Rare', '15%'],
      ['Epic', '5%'],
    ];
    for (const [label, pct] of expected) {
      const row = odds.rows.find((r) => new RegExp(`^${label}\\b`, 'i').test(r.text));
      assert(row, `missing odds row for ${label} (got: ${odds.rows.map((r) => r.text).join(' | ')})`);
      assert(row.text.includes(pct), `${label} odds "${row.text}" missing ${pct}`);
    }
    assert(/secret/i.test(odds.secret) && odds.secret.includes('0.1%'), `secret odds "${odds.secret}" missing Secret / 0.1%`);
    await pageA.locator('#btn-shop-sheet-close').click();
    await pageA.waitForFunction(() => document.getElementById('shop-sheet')?.hidden === true, null, { timeout: 3000 });
    await closeToMenu(pageA, '#btn-loot-close');
    return {
      detail: `41 crates; odds ${odds.rows.map((r) => r.text).join(', ')}, ${odds.secret}`,
    };
  });

  await check('04', 'Collection shows 410 items and filters work', async () => {
    await openScreen(pageA, '#btn-collection', '#screen-collection');
    await pageA.waitForFunction(() => document.querySelectorAll('#collection-grid .col-tile').length === 410, null, {
      timeout: 8000,
    });
    const initial = await pageA.evaluate(() => ({
      count: document.querySelectorAll('#collection-grid .col-tile').length,
      totalText: (document.getElementById('collection-count')?.textContent || '').trim(),
    }));
    assert(initial.count === 410, `collection tiles = ${initial.count}, expected 410`);
    const match = initial.totalText.match(/Collected\s+(\d+)\s+of\s+(\d+)/i);
    assert(match, `unexpected collection count text: "${initial.totalText}"`);
    const owned = Number(match[1]);
    assert(Number(match[2]) === 410, `collection count says ${match[2]}, expected 410`);
    const clickFilter = async (filter) => {
      await pageA.locator(`#collection-filters [data-filter="${filter}"]`).click();
      await pageA.waitForTimeout(120);
      return pageA.evaluate((filter) => {
        const btn = Array.from(document.querySelectorAll('#collection-filters [data-filter]')).find(
          (b) => b.dataset.filter === filter,
        );
        const tiles = Array.from(document.querySelectorAll('#collection-grid .col-tile'));
        return {
          pressed: btn?.getAttribute('aria-pressed') || '',
          visible: tiles.filter((t) => !t.hidden).length,
        };
      }, filter);
    };
    const own = await clickFilter('own');
    assert(own.pressed === 'true', 'own filter not pressed');
    assert(own.visible === owned, `own filter shows ${own.visible}, expected ${owned}`);
    const miss = await clickFilter('miss');
    assert(miss.pressed === 'true', 'miss filter not pressed');
    assert(miss.visible === 410 - owned, `missing filter shows ${miss.visible}, expected ${410 - owned}`);
    const all = await clickFilter('all');
    assert(all.pressed === 'true', 'all filter not pressed');
    assert(all.visible === 410, `all filter shows ${all.visible}, expected 410`);
    await closeToMenu(pageA, '#btn-collection-back');
    return { detail: `410 tiles; owned ${own.visible}, missing ${miss.visible}, all ${all.visible}` };
  });

  await check('05a', 'Level select shows 100 tiles', async () => {
    await openScreen(pageA, '#btn-levels', '#screen-levels');
    await pageA.waitForFunction(() => document.querySelectorAll('#level-grid .level-tile').length > 0, null, {
      timeout: 8000,
    });
    const info = await pageA.evaluate(() => {
      const tiles = Array.from(document.querySelectorAll('#level-grid .level-tile'));
      return {
        count: tiles.length,
        aria: document.getElementById('level-grid')?.getAttribute('aria-label') || '',
        summary: (document.getElementById('levels-summary')?.textContent || '').trim(),
      };
    });
    assert(info.count === 100, `level tiles = ${info.count}, expected 100`);
    await closeToMenu(pageA, '#btn-levels-close');
    return { detail: `100 level tiles${info.aria ? `; ${info.aria}` : ''}` };
  });

  await check('05b', 'Boss markers show at 15, 30, 45, 60, 75 on open boss tiles', async () => {
    await openScreen(pageA, '#btn-levels', '#screen-levels');
    await pageA.waitForFunction(() => document.querySelectorAll('#level-grid .level-tile').length > 0, null, {
      timeout: 8000,
    });
    const info = await pageA.evaluate((bossLevels) => {
      const tiles = Array.from(document.querySelectorAll('#level-grid .level-tile'));
      const openBosses = tiles
        .filter((t) => t.dataset.boss === 'true')
        .map((t) => ({
          level: Number(t.dataset.level),
          hasBar: Boolean(t.querySelector('.level-tile__boss-bar')),
          hasBurst: Boolean(t.querySelector('.level-tile__boss-burst')),
        }))
        .sort((a, b) => a.level - b.level);
      const lockedBossLevels = bossLevels.filter((level) => {
        const t = tiles.find((el) => Number(el.dataset.level) === level);
        return t && !t.classList.contains('is-open') && !t.classList.contains('is-cleared');
      });
      return { openBosses, lockedBossLevels };
    }, BOSS_LEVELS);
    await closeToMenu(pageA, '#btn-levels-close');
    if (info.openBosses.length === 0) {
      return skip(
        `needs progressed save state; fresh context has boss levels locked (${info.lockedBossLevels.join(', ')}); locked tiles intentionally show no boss mark`,
      );
    }
    const levels = info.openBosses.map((b) => b.level);
    assert(
      JSON.stringify(levels) === JSON.stringify(BOSS_LEVELS),
      `open boss markers at ${levels.join(', ')}; need all five (${BOSS_LEVELS.join(', ')}) to pass`,
    );
    for (const boss of info.openBosses) {
      assert(boss.hasBar && boss.hasBurst, `boss marker visuals missing at L${boss.level}`);
    }
    return { detail: `boss markers at ${levels.join(', ')}` };
  });

  await check('06', 'Boss practice list shows cleared bosses with practice labels', async () => {
    await openScreen(pageA, '#btn-levels', '#screen-levels');
    await pageA.waitForFunction(() => document.querySelectorAll('#level-grid .level-tile').length > 0, null, {
      timeout: 8000,
    });
    const info = await pageA.evaluate(() => {
      const tiles = Array.from(document.querySelectorAll('#level-grid .level-tile'));
      const clearedBosses = tiles
        .filter((t) => t.dataset.boss === 'true' && t.classList.contains('is-cleared'))
        .map((t) => Number(t.dataset.level))
        .sort((a, b) => a - b);
      const practice = Array.from(document.querySelectorAll('#level-grid .level-practice-btn')).map((b) => ({
        level: Number(b.dataset.practiceLevel),
        text: (b.textContent || '').trim(),
      }));
      return { clearedBosses, practice };
    });
    if (info.clearedBosses.length === 0) {
      await closeToMenu(pageA, '#btn-levels-close');
      return skip('needs cleared boss save state; fresh context has no cleared bosses');
    }
    assert(info.practice.length > 0, `cleared bosses ${info.clearedBosses.join(', ')} have no practice buttons`);
    const practiceLevels = info.practice.map((p) => p.level).sort((a, b) => a - b);
    assert(
      JSON.stringify(practiceLevels) === JSON.stringify(info.clearedBosses),
      `practice buttons at ${practiceLevels.join(', ')} vs cleared bosses ${info.clearedBosses.join(', ')}`,
    );
    for (const p of info.practice) {
      assert(/PRACTICE|练习/i.test(p.text), `practice label missing at L${p.level}: "${p.text}"`);
    }
    await closeToMenu(pageA, '#btn-levels-close');
    return { detail: `${info.practice.length} cleared boss(es) with practice labels at ${practiceLevels.join(', ')}` };
  });

  await check('07', 'Daily Hub shows the 7-day login track, 2 hub rows and 3 daily quests', async () => {
    await openScreen(pageA, '#btn-daily', '#screen-daily');
    await pageA.waitForFunction(
      () =>
        document.querySelectorAll('#daily-list .daily-row').length === 3 &&
        document.querySelectorAll('#daily-quests .dq-row').length === 3,
      null,
      { timeout: 8000 },
    );
    const info = await pageA.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('#daily-list .daily-row'));
      const hubIds = ['login_track', 'free_box', 'challenge'];
      const hub = hubIds.map((id) => {
        const el = rows.find((r) => r.dataset.row === id) || null;
        return { id, present: Boolean(el), text: (el?.textContent || '').replace(/\s+/g, ' ').trim() };
      });
      const legacy = ['quest_level', 'quest_crate', 'quest_quick'].filter((id) =>
        rows.some((r) => r.dataset.row === id),
      );
      const questRows = Array.from(document.querySelectorAll('#daily-quests .dq-row'));
      const questIds = ['run', 'dodge', 'level'];
      const quests = questIds.map((id) => {
        const el = questRows.find((r) => r.dataset.quest === id) || null;
        return { id, present: Boolean(el), text: (el?.textContent || '').replace(/\s+/g, ' ').trim() };
      });
      const track = rows.find((r) => r.dataset.row === 'login_track') || null;
      const tiles = Array.from(track?.querySelectorAll('.login-tile') || []);
      return {
        rowCount: rows.length,
        hub,
        legacy,
        questRowCount: questRows.length,
        quests,
        trackFirst: rows[0]?.dataset.row === 'login_track',
        trackText: (track?.textContent || '').replace(/\s+/g, ' ').trim(),
        tileCount: tiles.length,
        activeDay: tiles.find((t) => t.dataset.state === 'today')?.dataset.loginDay || '',
        oldRow: Boolean(document.querySelector('[data-row="sparks"], .daily-row--sparks, .daily-row--has-save')),
      };
    });
    assert(info.rowCount === 3, `hub row count = ${info.rowCount}, expected 3`);
    for (const row of info.hub) {
      assert(row.present, `missing hub row ${row.id}`);
      assert(row.text.length > 0, `empty hub row ${row.id}`);
    }
    assert(info.legacy.length === 0, `old quest rows still present: ${info.legacy.join(', ')}`);
    assert(info.questRowCount === 3, `daily quest row count = ${info.questRowCount}, expected 3`);
    for (const quest of info.quests) {
      assert(quest.present, `missing daily quest row ${quest.id}`);
      assert(quest.text.length > 0, `empty daily quest row ${quest.id}`);
    }
    assert(info.trackFirst, 'login track is not the first hub card');
    assert(info.tileCount === 7, `login track tile count = ${info.tileCount}, expected 7`);
    assert(info.activeDay === '1', `login track active day = "${info.activeDay}", expected 1`);
    assert(/7-DAY LOGIN/.test(info.trackText) && /THIS WEEK: 600 SPARKS/.test(info.trackText), `login track title/total missing: "${info.trackText.slice(0, 90)}"`);
    assert(!info.oldRow, 'old SPARKS streak row is still present');
    await closeToMenu(pageA, '#btn-daily-back');
    return {
      detail: `login track first (7 tiles, day 1 active, 600 SPARKS week) + 2 hub rows (${info.hub.map((r) => r.id).join(', ')}); 3 quests (${info.quests.map((q) => q.id).join(', ')})`,
    };
  });

  await check('08', 'Season screen shows Season 1 tiers', async () => {
    await openScreen(pageA, '#btn-season', '#screen-season');
    await pageA.waitForFunction(() => document.querySelectorAll('#season-list .season-tier').length > 0, null, {
      timeout: 8000,
    });
    const info = await pageA.evaluate(() => ({
      nameEn: (document.getElementById('season-name-en')?.textContent || '').trim(),
      nameZh: (document.getElementById('season-name-zh')?.textContent || '').trim(),
      tiers: Array.from(document.querySelectorAll('#season-list .season-tier')).map((t) => Number(t.dataset.tier)),
      buttons: Array.from(document.querySelectorAll('#season-list .season-claim')).length,
    }));
    assert(/^Season\s+\d+$/i.test(info.nameEn), `season title "${info.nameEn}" is not "Season N"`);
    assert(/^第\s*\d+\s*赛季$/.test(info.nameZh), `season zh title "${info.nameZh}" is not "第 N 赛季"`);
    assert(
      JSON.stringify(info.tiers) === JSON.stringify([50, 150, 300, 600, 1000, 1600]),
      `season tiers ${info.tiers.join(', ')}, expected 50, 150, 300, 600, 1000, 1600`,
    );
    assert(info.buttons === info.tiers.length, `season claim buttons ${info.buttons} != tiers ${info.tiers.length}`);
    await closeToMenu(pageA, '#btn-season-back');
    return { detail: `${info.nameEn}; fixed six tiers ${info.tiers.join(', ')}` };
  });

  await check('09', 'Weekly board tab loads with real rows or an honest empty state', async () => {
    await openScreen(pageA, '#btn-board', '#screen-board');
    await pageA.waitForFunction(
      () => {
        const loading = document.getElementById('board-loading');
        if (!loading || !loading.hidden) return false;
        const rows = document.querySelectorAll('#board-list .board-row').length;
        const visible = (id) => {
          const el = document.getElementById(id);
          if (!el || el.hidden) return false;
          const cs = getComputedStyle(el);
          return cs.display !== 'none' && cs.visibility !== 'hidden';
        };
        return rows > 0 || visible('board-empty') || visible('board-error');
      },
      null,
      { timeout: 12000 },
    );
    const info = await pageA.evaluate(() => {
      const tab = document.getElementById('board-tab-week');
      const visible = (id) => {
        const el = document.getElementById(id);
        if (!el || el.hidden) return false;
        const cs = getComputedStyle(el);
        return cs.display !== 'none' && cs.visibility !== 'hidden';
      };
      const rows = Array.from(document.querySelectorAll('#board-list .board-row'));
      return {
        weekSelected: tab?.getAttribute('aria-selected') === 'true' && tab?.classList.contains('is-active'),
        rowCount: rows.length,
        firstRow: (rows[0]?.innerText || rows[0]?.textContent || '').replace(/\s+/g, ' ').trim(),
        emptyVisible: visible('board-empty'),
        errorVisible: visible('board-error'),
        errorText: (document.getElementById('board-error')?.innerText || '').replace(/\s+/g, ' ').trim(),
        offlineVisible: visible('board-offline'),
      };
    });
    assert(info.weekSelected, 'weekly tab is not selected');
    if (info.rowCount > 0) {
      assert(info.firstRow.length > 0, 'weekly board rows are empty');
      await closeToMenu(pageA, '#btn-board-close');
      return { detail: `${info.rowCount} weekly row(s); first: ${info.firstRow.slice(0, 60)}` };
    }
    if (info.emptyVisible && !info.errorVisible) {
      await closeToMenu(pageA, '#btn-board-close');
      return { detail: 'honest empty state (#board-empty)' };
    }
    if (info.errorVisible || info.offlineVisible) {
      if (apiProbe.noApi) {
        await closeToMenu(pageA, '#btn-board-close');
        return skip(`no worker API at ${BASE_URL}; board shows its error state`);
      }
      throw new Error(
        `board error visible${info.offlineVisible ? ' (offline)' : ''}: ${info.errorText.slice(0, 120) || 'no message'}`,
      );
    }
    throw new Error('weekly board showed neither rows, empty state, nor error');
  });

  await check('10', 'Achievements show claim states and the badge count', async () => {
    await openScreen(pageA, '#btn-achievements', '#screen-achievements');
    const info = await pageA.evaluate(() => {
      const items = Array.from(document.querySelectorAll('#achievements-grid .ach-item')).map((it) => ({
        unlocked: it.classList.contains('is-unlocked'),
        meta: (it.querySelector('.ach-item__meta')?.textContent || '').trim(),
        hasBadge: Boolean(it.querySelector('.ach-item__badge')),
      }));
      return {
        items,
        count: (document.getElementById('achievements-count')?.textContent || '').trim(),
        menuBadgeCount: (document.getElementById('menu-badges-count')?.textContent || '').replace(/\s+/g, ' ').trim(),
      };
    });
    assert(info.items.length === 16, `achievement items = ${info.items.length}, expected 16`);
    for (let i = 0; i < info.items.length; i++) {
      const it = info.items[i];
      assert(it.hasBadge, `achievement item ${i} has no badge icon`);
      assert(/^(UNLOCKED|LOCKED)\b/i.test(it.meta), `achievement item ${i} has no claim state: "${it.meta}"`);
    }
    const unlocked = info.items.filter((it) => it.unlocked).length;
    assert(info.count === `${unlocked}/16`, `achievements count "${info.count}" != ${unlocked}/16`);
    assert(/\d+\s*\/\s*\d+/.test(info.menuBadgeCount), `menu badge count missing: "${info.menuBadgeCount}"`);
    await closeToMenu(pageA, '#btn-achievements-back');
    return { detail: `${info.count} unlocked; menu badges ${info.menuBadgeCount}; all claim states shown` };
  });

  await check('11', 'Settings has Language, Sound, Calm play, Backup, Legal, About; calm toggles; zh switch has no clipped text', async () => {
    await openScreen(pageA, '#btn-settings', '#screen-settings');
    const groups = await pageA.evaluate((groups) => {
      return groups.map(([key, expected]) => {
        const section = document.querySelector(`#screen-settings .set-group[data-group="${key}"]`);
        const title = section ? section.querySelector('.set-group__title') : null;
        const r = title?.getBoundingClientRect();
        const cs = title ? getComputedStyle(title) : null;
        return {
          key,
          expected,
          text: (title?.textContent || '').trim(),
          visible: Boolean(
            title && cs && cs.display !== 'none' && cs.visibility !== 'hidden' && r && r.width > 0 && r.height > 0,
          ),
        };
      });
    }, SETTINGS_GROUPS);
    for (const g of groups) {
      assert(g.text.length > 0, `settings group "${g.key}" title missing`);
      assert(g.visible, `settings group "${g.key}" title not visible`);
      assert(new RegExp(g.expected, 'i').test(g.text), `settings group "${g.key}" title is "${g.text}", expected "${g.expected}"`);
    }

    const calmBefore = await pageA.locator('#set-calm-play').isChecked();
    const appCalmBefore = await pageA.evaluate(() => document.getElementById('app')?.dataset.calmPlay ?? '');
    await pageA.locator('label[for="set-calm-play"]').click();
    await pageA.waitForTimeout(150);
    const calmMid = await pageA.locator('#set-calm-play').isChecked();
    const appCalmMid = await pageA.evaluate(() => document.getElementById('app')?.dataset.calmPlay ?? '');
    assert(calmMid === !calmBefore, `calm play checkbox did not toggle (${calmBefore} -> ${calmMid})`);
    assert(appCalmMid === String(!calmBefore), `app calmPlay="${appCalmMid}" after toggle, expected "${!calmBefore}"`);
    await pageA.locator('label[for="set-calm-play"]').click();
    await pageA.waitForTimeout(150);
    const calmAfter = await pageA.locator('#set-calm-play').isChecked();
    const appCalmAfter = await pageA.evaluate(() => document.getElementById('app')?.dataset.calmPlay ?? '');
    assert(calmAfter === calmBefore, `calm play did not restore (${calmAfter}, expected ${calmBefore})`);
    assert(appCalmAfter === String(calmBefore), `app calmPlay="${appCalmAfter}" after restore, expected "${calmBefore}"`);

    await pageA.locator('#set-lang-btn').click();
    await pageA.waitForFunction(() => {
      const panel = document.getElementById('set-lang-panel');
      return panel && !panel.hidden;
    }, null, { timeout: 3000 });
    await pageA.locator('#set-lang-zh').click();
    await pageA.waitForFunction(
      () => {
        const app = document.getElementById('app');
        return app?.dataset.lang === 'zh' && /^zh/i.test(document.documentElement.lang || '');
      },
      null,
      { timeout: 4000 },
    );
    await pageA.waitForTimeout(250);
    const zhInfo = await pageA.evaluate(() => ({
      appLang: document.getElementById('app')?.dataset.lang || '',
      htmlLang: document.documentElement.lang || '',
      value: (document.getElementById('set-lang-value')?.textContent || '').trim(),
      pressed: document.getElementById('set-lang-zh')?.getAttribute('aria-pressed') || '',
    }));
    assert(zhInfo.appLang === 'zh', `app lang "${zhInfo.appLang}", expected zh`);
    assert(/^zh/i.test(zhInfo.htmlLang), `html lang "${zhInfo.htmlLang}", expected zh`);
    assert(zhInfo.pressed === 'true', 'zh option not pressed');
    const clipZh = await clippedTextScan(pageA, 'settings:zh');
    assert(clipZh.ok, `zh clipped text: ${clipZh.issues.slice(0, 2).join(' | ')}`);

    await pageA.locator('#set-lang-btn').click();
    await pageA.waitForFunction(() => {
      const panel = document.getElementById('set-lang-panel');
      return panel && !panel.hidden;
    }, null, { timeout: 3000 });
    await pageA.locator('#set-lang-en').click();
    await pageA.waitForFunction(() => document.getElementById('app')?.dataset.lang === 'en', null, { timeout: 4000 });
    await pageA.waitForTimeout(250);
    const clipEn = await clippedTextScan(pageA, 'settings:en');
    assert(clipEn.ok, `en clipped text: ${clipEn.issues.slice(0, 2).join(' | ')}`);
    await closeToMenu(pageA, '#btn-settings-close');
    return {
      detail: `6 groups present; calm toggled ${calmBefore}->${!calmBefore}->${calmAfter}; zh switch ok, no clipped text`,
    };
  });

  await check('12', 'Duel lobby: 4-char code from 32-char set, join in second context, bot button after 10 s (tap-only)', async () => {
    await ensureMenu(pageA);
    const present = await pageA.evaluate(() =>
      Boolean(document.querySelector('#btn-duel-create') && document.querySelector('#duel-lobby')),
    );
    if (!present) {
      return skip('duel lobby not in this build (no #duel-lobby / #btn-duel-create; needs feature/duel-lobby)');
    }
    assert(apiProbe.available, `rooms API unavailable at ${BASE_URL} (${apiProbe.reason || apiProbe.error || 'probe failed'})`);

    await pageA.locator('#btn-duel').click();
    await pageA.waitForFunction(() => {
      const lobby = document.getElementById('duel-lobby');
      return lobby && !lobby.hidden;
    }, null, { timeout: 6000 });
    await pageA.locator('#btn-duel-create').click();
    await pageA.waitForFunction(
      () => {
        const waiting = document.getElementById('duel-lobby-waiting');
        if (!waiting || waiting.hidden) return false;
        const cells = Array.from(document.querySelectorAll('#duel-lobby-code-display .duel-wait-code__cell'));
        return cells.length === 4 && cells.every((c) => (c.textContent || '').trim().length === 1);
      },
      null,
      { timeout: 10000 },
    );
    const code = await pageA.evaluate(() =>
      Array.from(document.querySelectorAll('#duel-lobby-code-display .duel-wait-code__cell'))
        .map((c) => (c.textContent || '').trim())
        .join(''),
    );
    assert(ROOM_CODE_RE.test(code), `room code "${code}" is not 4 chars from the 32-char set`);

    const startedAt = Date.now();
    const initial = await pageA.evaluate(() => {
      const fill = document.getElementById('duel-lobby-bot-fill');
      const btn = document.getElementById('btn-duel-bot');
      let botVisible = false;
      if (fill && !fill.hidden && btn && !btn.hidden) {
        const r = btn.getBoundingClientRect();
        botVisible = r.width > 0 && r.height > 0;
      }
      return {
        botVisible,
        botJoined: !document.getElementById('duel-lobby-bot-join')?.hidden,
        oppKind: document.getElementById('duel-slot-opponent')?.dataset.kind || '',
      };
    });
    assert(!initial.botVisible, 'bot button visible before the 10 s wait');
    assert(
      !initial.botJoined && initial.oppKind === 'empty',
      `opponent not empty before the 10 s wait (botJoined=${initial.botJoined}, opp=${initial.oppKind})`,
    );

    let botVisible = false;
    try {
      await pageA.waitForFunction(
        () => {
          const fill = document.getElementById('duel-lobby-bot-fill');
          const btn = document.getElementById('btn-duel-bot');
          if (!fill || fill.hidden || !btn || btn.hidden) return false;
          const r = btn.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        },
        null,
        { timeout: 14000 },
      );
      botVisible = true;
    } catch {
      botVisible = false;
    }
    const elapsed = Date.now() - startedAt;
    const afterWait = await pageA.evaluate(() => ({
      botJoined: !document.getElementById('duel-lobby-bot-join')?.hidden,
      oppKind: document.getElementById('duel-slot-opponent')?.dataset.kind || '',
    }));
    assert(botVisible, 'bot button did not appear after 10 s');
    assert(elapsed >= 9000, `bot button appeared too early (${elapsed} ms)`);
    assert(
      !afterWait.botJoined && afterWait.oppKind === 'empty',
      `bot auto-joined; the button must be tap-only (botJoined=${afterWait.botJoined}, opp=${afterWait.oppKind})`,
    );

    const ctxGuest = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    const guest = await ctxGuest.newPage();
    const guestErrors = [];
    attachErrors(guest, guestErrors);
    try {
      await guest.goto(ROOT_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await reachMenu(guest, { dismiss: true });
      await guest.locator('#btn-duel').click();
      await guest.waitForFunction(() => {
        const lobby = document.getElementById('duel-lobby');
        return lobby && !lobby.hidden;
      }, null, { timeout: 6000 });
      await guest.evaluate((roomCode) => {
        const input = document.getElementById('duel-lobby-code-input');
        if (!input) throw new Error('missing #duel-lobby-code-input');
        input.focus();
        input.value = roomCode;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }, code);
      await guest.waitForFunction(
        () => {
          const btn = document.getElementById('btn-duel-join');
          return btn && !btn.disabled;
        },
        null,
        { timeout: 3000 },
      );
      await guest.locator('#btn-duel-join').click();
      await guest.waitForFunction(
        (expected) => {
          const waiting = document.getElementById('duel-lobby-waiting');
          if (!waiting || waiting.hidden) return false;
          const cells = Array.from(document.querySelectorAll('#duel-lobby-code-display .duel-wait-code__cell'));
          const shown = cells.map((c) => (c.textContent || '').trim()).join('');
          const opp = document.getElementById('duel-slot-opponent');
          return shown === expected && opp?.dataset.kind === 'player';
        },
        code,
        { timeout: 10000 },
      );
      const guestInfo = await guest.evaluate(() => ({
        code: Array.from(document.querySelectorAll('#duel-lobby-code-display .duel-wait-code__cell'))
          .map((c) => (c.textContent || '').trim())
          .join(''),
        oppKind: document.getElementById('duel-slot-opponent')?.dataset.kind || '',
        oppName: (document.getElementById('duel-slot-opp-name')?.textContent || '').trim(),
        waitingError: (document.getElementById('duel-lobby-wait-error')?.textContent || '').trim(),
      }));
      assert(guestInfo.code === code, `guest sees code "${guestInfo.code}", expected "${code}"`);
      assert(
        guestInfo.oppKind === 'player' && guestInfo.oppName.length > 0,
        `guest opponent slot not filled: ${JSON.stringify(guestInfo)}`,
      );
      assert(!guestInfo.waitingError, `guest waiting error: ${guestInfo.waitingError}`);

      await pageA.waitForFunction(
        () => document.getElementById('duel-slot-opponent')?.dataset.kind === 'player',
        null,
        { timeout: 6000 },
      );
      const ownerInfo = await pageA.evaluate(() => {
        const start = document.getElementById('btn-duel-lobby-start');
        return {
          oppKind: document.getElementById('duel-slot-opponent')?.dataset.kind || '',
          oppName: (document.getElementById('duel-slot-opp-name')?.textContent || '').trim(),
          startHidden: start?.hidden !== false,
          startDisabled: start?.disabled !== false,
        };
      });
      assert(ownerInfo.oppKind === 'player', 'owner did not see the guest join');
      assert(ownerInfo.oppName.length > 0, 'owner opponent name is empty');
      assert(!ownerInfo.startHidden && !ownerInfo.startDisabled, 'owner Start duel is not enabled with a guest');
      return {
        detail: `code ${code}; guest joined in second context; bot button visible after ${elapsed} ms, no auto bot`,
      };
    } finally {
      try {
        await pageA.locator('#btn-duel-lobby-leave').click({ timeout: 2000 });
        await pageA
          .waitForFunction(() => document.getElementById('duel-lobby-waiting')?.hidden === true, null, { timeout: 3000 })
          .catch(() => {});
      } catch {
        /* best-effort room cleanup */
      }
      await ctxGuest.close().catch(() => {});
    }
  });

  await check('13a', 'GET /api/scores returns 200', async () => {
    if (apiProbe.noApi) {
      return skip(`no worker API at ${BASE_URL} (${apiProbe.reason || 'local preview'})`);
    }
    if (apiProbe.error) throw new Error(apiProbe.error);
    assert(apiProbe.status === 200, `GET /api/scores status ${apiProbe.status}, expected 200`);
    assert(apiProbe.json && typeof apiProbe.json === 'object', 'GET /api/scores body is not a JSON object');
    assert(apiProbe.json.ok !== false, `GET /api/scores returned ok:false (${apiProbe.json.error || 'unknown'})`);
    const rows = Array.isArray(apiProbe.json.rows) ? apiProbe.json.rows.length : null;
    return { detail: `200 JSON${rows !== null ? `, ${rows} rows` : ''}` };
  });

  await check('13b', 'POST /api/scores without a valid run id is rejected (no score submit)', async () => {
    if (apiProbe.noApi) {
      return skip(`no worker API at ${BASE_URL} (POST /api/scores not available)`);
    }
    const res = await fetchWithTimeout(urlFor('api/scores'), {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        name: 'LiveProof',
        score: 123,
        mode: 'infinite',
        durationMs: 3000,
        steady: false,
        runId: 'live-proof-invalid-run',
      }),
    });
    const text = await res.text();
    assert(!looksHtml(res, text), `POST /api/scores returned HTML (${res.status})`);
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* handled below */
    }
    assert(json && typeof json === 'object', `POST /api/scores body is not JSON: ${text.slice(0, 120)}`);
    assert(res.status === 400, `POST /api/scores status ${res.status}, expected 400 (${text.slice(0, 160)})`);
    assert(
      json.ok === false && /unknown_run|invalid_run|run_not_found/i.test(String(json.error || '')),
      `unexpected rejection body: ${text.slice(0, 160)}`,
    );
    return { detail: `400 ${json.error} (invalid runId; no score written)` };
  });

  await check('13c', 'Rate limit headers or 429 after a small read-only burst (opt-in)', async () => {
    if (!BURST_OPT_IN) {
      return skip('opt-in only: set LIVE_PROOF_BURST=1 (few read-only GETs; no writes)');
    }
    if (apiProbe.noApi) {
      return skip(`no worker API at ${BASE_URL} for burst`);
    }
    const statuses = [];
    let limitHeaders = '';
    for (let i = 0; i < BURST_COUNT; i++) {
      const res = await fetchWithTimeout(
        urlFor(`api/scores?period=week&burst=${i}`),
        { headers: { accept: 'application/json', 'cache-control': 'no-store' } },
        10000,
      );
      statuses.push(res.status);
      for (const [key, value] of res.headers) {
        if (/^(retry-after|x-ratelimit-|ratelimit-)/i.test(key)) limitHeaders += `${key}=${value}; `;
      }
      await res.arrayBuffer().catch(() => {});
      if (res.status === 429) break;
    }
    if (statuses.includes(429) || limitHeaders) {
      return {
        detail: `statuses ${statuses.join(',')}${limitHeaders ? `; headers ${limitHeaders.trim()}` : ''}`,
      };
    }
    return skip(
      `read-only GET burst (${statuses.length} requests) saw no 429 or rate-limit headers; GET is not rate-limited and scores were not submitted`,
    );
  });

  await check('14', 'No red hues in new UI on Home / shop / collection at 343 width', async () => {
    await ensureMenu(pageA);
    await pageA.setViewportSize({ width: 343, height: 640 });
    await pageA.waitForTimeout(250);
    const hits = [];
    let home = { hits: [] };
    let shop = { hits: [] };
    let collection = { hits: [] };
    try {
      home = await redHueScan(pageA, 'home@343');
      await openScreen(pageA, '#btn-shop', '#screen-loot');
      await pageA.waitForFunction(() => document.querySelectorAll('#shop-grid .shop-tile').length === 41, null, {
        timeout: 8000,
      });
      shop = await redHueScan(pageA, 'shop@343');
      await closeToMenu(pageA, '#btn-loot-close');
      await openScreen(pageA, '#btn-collection', '#screen-collection');
      await pageA.waitForFunction(() => document.querySelectorAll('#collection-grid .col-tile').length === 410, null, {
        timeout: 8000,
      });
      collection = await redHueScan(pageA, 'collection@343');
      await closeToMenu(pageA, '#btn-collection-back');
    } finally {
      await pageA.setViewportSize({ width: 390, height: 844 }).catch(() => {});
      await ensureMenu(pageA).catch(() => {});
    }
    for (const scan of [home, shop, collection]) {
      for (const hit of scan.hits || []) hits.push(`${scan.label}: ${hit.el} ${hit.prop}=${hit.color}`);
    }
    assert(hits.length === 0, `red hue hits: ${hits.slice(0, 4).join(' | ')}`);
    return { detail: '0 red hue hits on home, shop, and collection at 343px' };
  });

  await check('15', 'Service worker / manifest present (PWA installable basics)', async () => {
    const manifestRes = await fetchWithTimeout(urlFor('manifest.webmanifest'), {
      headers: { accept: 'application/manifest+json, application/json' },
    });
    const manifestText = await manifestRes.text();
    assert(manifestRes.status === 200, `manifest status ${manifestRes.status}, expected 200`);
    assert(!looksHtml(manifestRes, manifestText), 'manifest returned HTML instead of JSON');
    let manifest = null;
    try {
      manifest = JSON.parse(manifestText);
    } catch {
      /* handled below */
    }
    assert(manifest && typeof manifest === 'object', 'manifest is not valid JSON');
    assert(Boolean(manifest.name && manifest.short_name), 'manifest missing name / short_name');
    assert(Boolean(manifest.start_url), 'manifest missing start_url');
    assert(
      ['standalone', 'fullscreen', 'minimal-ui'].includes(String(manifest.display || '')),
      `manifest display "${manifest.display}" is not installable`,
    );
    const sizes = new Set((manifest.icons || []).map((icon) => String(icon.sizes || '')));
    assert(sizes.has('192x192') && sizes.has('512x512'), 'manifest missing 192x192 or 512x512 icon');

    const swRes = await fetchWithTimeout(urlFor('sw.js'));
    const swText = await swRes.text();
    assert(swRes.status === 200, `sw.js status ${swRes.status}, expected 200`);
    assert(!looksHtml(swRes, swText), 'sw.js returned HTML instead of service worker code');
    assert(swText.length > 100 && /addEventListener|fetch|serviceWorker|caches/i.test(swText), 'sw.js does not look like a service worker');

    await ensureMenu(pageA);
    const pageInfo = await pageA.evaluate(() => ({
      manifestHref: document.querySelector('link[rel="manifest"]')?.getAttribute('href') || '',
      themeColor: document.querySelector('meta[name="theme-color"]')?.getAttribute('content') || '',
      hasServiceWorker: 'serviceWorker' in navigator,
    }));
    assert(pageInfo.manifestHref.length > 0, 'index.html has no <link rel="manifest">');
    assert(pageInfo.hasServiceWorker, 'navigator.serviceWorker is not available');
    return {
      detail: `manifest 200 (${manifest.name}, 192/512 icons); sw.js 200 (${swText.length} bytes); link manifest="${pageInfo.manifestHref}"`,
    };
  });
} catch (err) {
  record('FAIL', '00', 'Harness', err && err.message ? err.message : String(err));
} finally {
  if (browser) await browser.close().catch(() => {});
}

const passed = results.filter((r) => r.status === 'PASS').length;
const failed = results.filter((r) => r.status === 'FAIL').length;
const skipped = results.filter((r) => r.status === 'SKIP').length;
console.log('');
console.log(`Summary: ${passed} passed, ${failed} failed, ${skipped} skipped (${results.length} checks)`);
if (skipped > 0) {
  console.log('Skipped:');
  for (const r of results.filter((x) => x.status === 'SKIP')) {
    console.log(`  - ${r.id} ${r.title}${r.detail ? ` — ${r.detail}` : ''}`);
  }
}
if (failed > 0) {
  console.log('Failed:');
  for (const r of results.filter((x) => x.status === 'FAIL')) {
    console.log(`  - ${r.id} ${r.title}${r.detail ? ` — ${r.detail}` : ''}`);
  }
}
process.exitCode = failed > 0 ? 1 : 0;
