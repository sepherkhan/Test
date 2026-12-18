#!/usr/bin/env node
/**
 * Browser check for PASS L item 3 LEVEL MASTERY DISPLAY at 343 px and 1024 px,
 * EN + zh-Hans, Calm Play and Reduce Motion. Read-only: no SPARKS or save writes.
 * Run from repo root:
 *   FONTCONFIG_FILE=/tmp/neon-fonts-level-mastery.conf node tests/browser/level-mastery-display.mjs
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-level-mastery.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-level-mastery');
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

const PORT = Number(process.env.MASTERY_PORT || 3260);
const base = `http://127.0.0.1:${PORT}`;
const viteBin = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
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
      const res = await fetch(base + '/', { cache: 'no-store' });
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`vite dev server did not start:\n${serverLog}`);
}
await waitForServer();

const NOW = Date.UTC(2026, 11, 18, 10, 0, 0);
const SEED = {
  v: 3,
  best: 18420,
  sparks: 3380,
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
  stats: { runs: 12, streak: 3, bestStreak: 4, lastPlayDate: '2026-12-17', matches: 2, wins: 1, sparksEarned: 10220 },
  badgeMigration: 1,
  updatedAt: NOW,
  calmPlay: false,
  calmSofter: false,
  calmNoBg: false,
  calmSteady: false,
};

function makeCampaign(levels) {
  return { version: 1, levels, unlockedCosmetics: [], achievements: {}, daily: [] };
}

const MIXED = {
  '1': { cleared: true, stars: 3, best: 1000 },
  '2': { cleared: true, stars: 2, best: 1100 },
  '5': { cleared: true, stars: 1, best: 1200 },
  '12': { cleared: true, stars: 3, best: 1300 },
  '15': { cleared: true, stars: 2, best: 1400 },
};
const ALL_MASTERED = Object.fromEntries(
  Array.from({ length: 100 }, (_, i) => [String(i + 1), { cleared: true, stars: 3, best: 1000 + i }]),
);

function initScript({ lang, savePatch, levels, rawCampaign }) {
  const save = { ...SEED, ...(savePatch || {}) };
  const campaign = rawCampaign ?? JSON.stringify(makeCampaign(levels || {}));
  return `(() => { try {
    localStorage.clear();
    localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
    const s = ${JSON.stringify(save)};
    localStorage.setItem('neonDodge.save', JSON.stringify(s));
    localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
    localStorage.setItem('neonDodge.campaign', ${JSON.stringify(campaign)});
    localStorage.setItem('nd.newsSeen', 'passD-1');
  } catch (e) {} })();`;
}

let checks = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  checks++;
}
function eq(actual, expected, msg) {
  ok(actual === expected, `${msg} (got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)})`);
}
function near(actual, expected, tolerance, msg) {
  ok(Math.abs(actual - expected) <= tolerance, `${msg} (got ${actual}, expected ~${expected} ±${tolerance})`);
}

const TEXT = {
  en: {
    title: 'Level mastery',
    cleared: (n, m) => `Levels cleared: ${n} of ${m}`,
    stars: (n, m) => `Stars: ${n} of ${m}`,
    mastered: (n) => `Mastered: ${n}`,
    srCard: (c, m, s, sm, k) => `Level mastery. Levels cleared ${c} of ${m}. Stars ${s} of ${sm}. Mastered ${k}.`,
    row: (n) => `Level ${n}`,
    rowStars: (n) => `${n} of 3 stars`,
    clearedRow: 'Cleared',
    notCleared: 'Not cleared yet',
    tag: 'Mastered',
    empty: 'Play a level to start your mastery list.',
    all: 'All levels mastered.',
    srRowCleared: (n, s) => `Level ${n}, ${s} of 3 stars, cleared.`,
    srRowNot: (n, s) => `Level ${n}, ${s} of 3 stars, not cleared yet.`,
    srMastered: 'Mastered.',
    close: 'Close',
  },
  zh: {
    title: '关卡掌握',
    cleared: (n, m) => `已通关：${n} / ${m}`,
    stars: (n, m) => `星星：${n} / ${m}`,
    mastered: (n) => `已精通：${n}`,
    srCard: (c, m, s, sm, k) => `关卡掌握。已通关 ${c} / ${m}。星星 ${s} / ${sm}。已精通 ${k}。`,
    row: (n) => `第 ${n} 关`,
    rowStars: (n) => `${n} / 3 颗星`,
    clearedRow: '已通关',
    notCleared: '尚未通关',
    tag: '已精通',
    empty: '玩一个关卡，开始你的掌握记录。',
    all: '全部关卡已精通。',
    srRowCleared: (n, s) => `第 ${n} 关，${s} / 3 颗星，已通关。`,
    srRowNot: (n, s) => `第 ${n} 关，${s} / 3 颗星，尚未通关。`,
    srMastered: '已精通。',
    close: '关闭',
  },
};

async function openApp(browser, { width, height, lang, levels, rawCampaign, savePatch = {}, reducedMotion = null }) {
  const isMobile = width < 600;
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile,
    hasTouch: isMobile,
    deviceScaleFactor: 1,
  });
  await context.addInitScript(initScript({ lang, savePatch, levels, rawCampaign }));
  let apiCalls = 0;
  await context.route('**/api/**', (route) => {
    apiCalls += 1;
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'offline' }) });
  });
  const page = await context.newPage();
  if (reducedMotion) await page.emulateMedia({ reducedMotion });
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15_000,
  });
  return { context, page, errors, apiCalls: () => apiCalls };
}

async function openLevels(page) {
  if (await page.evaluate(() => window.__neonDodge.debugState().screen !== 'levels')) {
    await page.locator('#btn-levels').click();
  }
  await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'levels', { timeout: 8_000 });
  await page.waitForFunction(() => document.getElementById('screen-levels')?.classList.contains('show'), {
    timeout: 8_000,
  });
}

async function snapshot(page) {
  return page.evaluate(() => {
    const storage = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key) storage[key] = localStorage.getItem(key);
    }
    const d = window.__neonDodge.debugState();
    return {
      storage,
      keys: Object.keys(storage).sort(),
      save: JSON.stringify(d.save),
      sparks: d.save.sparks,
      screen: d.screen,
      masteryOpen: document.getElementById('level-mastery-sheet')?.hidden === false,
      masteryRows: document.querySelectorAll('.level-mastery-row').length,
    };
  });
}

async function inspectCard(page) {
  return page.evaluate(() => {
    const card = document.getElementById('level-mastery-card');
    if (!card) return null;
    const grid = document.getElementById('level-grid');
    const scroll = document.getElementById('levels-scroll');
    const cr = card.getBoundingClientRect();
    const gr = grid.getBoundingClientRect();
    const sr = scroll.getBoundingClientRect();
    const cs = getComputedStyle(card);
    return {
      hidden: card.hidden,
      title: document.getElementById('level-mastery-card-title')?.textContent ?? '',
      cleared: document.getElementById('level-mastery-cleared')?.textContent ?? '',
      stars: document.getElementById('level-mastery-stars')?.textContent ?? '',
      mastered: document.getElementById('level-mastery-mastered')?.textContent ?? '',
      ariaLabel: card.getAttribute('aria-label'),
      ariaExpanded: card.getAttribute('aria-expanded'),
      ariaControls: card.getAttribute('aria-controls'),
      role: card.getAttribute('role'),
      tag: card.tagName,
      rect: { left: cr.left, right: cr.right, top: cr.top, bottom: cr.bottom, width: cr.width, height: cr.height },
      gridTop: gr.top,
      scrollTop: sr.top,
      docOverflow: document.documentElement.scrollWidth - innerWidth,
      cardOverflow: card.scrollWidth - card.clientWidth,
      animationName: cs.animationName,
      transitionDuration: cs.transitionDuration,
      display: cs.display,
    };
  });
}

async function inspectSheet(page) {
  return page.evaluate(() => {
    const sheet = document.getElementById('level-mastery-sheet');
    const list = document.getElementById('level-mastery-list');
    const empty = document.getElementById('level-mastery-empty');
    const all = document.getElementById('level-mastery-all');
    const close = document.getElementById('btn-level-mastery-close');
    const scroller = sheet?.querySelector('.level-mastery-sheet__scroll');
    const rows = list ? [...list.querySelectorAll('.level-mastery-row')] : [];
    const rowInfo = (n) => {
      const row = list?.querySelector(`.level-mastery-row[data-level="${n}"]`);
      if (!row) return null;
      const stars = [...row.querySelectorAll('.level-mastery-row__star')];
      const rect = row.getBoundingClientRect();
      return {
        text: row.textContent,
        ariaLabel: row.getAttribute('aria-label'),
        label: row.querySelector('.level-mastery-row__label')?.textContent ?? '',
        starsText: row.querySelector('.level-mastery-row__stars-text')?.textContent ?? '',
        status: row.querySelector('.level-mastery-row__status')?.textContent ?? '',
        tag: row.querySelector('.level-mastery-row__tag')?.textContent ?? null,
        starCount: stars.length,
        starOn: stars.map((s) => s.dataset.on),
        fills: stars.map((s) => s.querySelector('path')?.getAttribute('fill')),
        strokes: stars.map((s) => s.querySelector('path')?.getAttribute('stroke')),
        rect: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height },
      };
    };
    const sr = sheet?.getBoundingClientRect();
    const cr = close?.getBoundingClientRect();
    const srCs = sheet ? getComputedStyle(sheet) : null;
    const crCs = close ? getComputedStyle(close) : null;
    const rowCs = rows[0] ? getComputedStyle(rows[0]) : null;
    return {
      hidden: sheet?.hidden ?? null,
      title: document.getElementById('level-mastery-title')?.textContent ?? '',
      closeText: close?.textContent ?? '',
      closeDisplay: crCs?.display ?? '',
      emptyHidden: empty?.hidden ?? null,
      emptyText: empty?.textContent ?? '',
      allHidden: all?.hidden ?? null,
      allText: all?.textContent ?? '',
      listHidden: list?.hidden ?? null,
      rows: rows.length,
      rowIds: rows.slice(0, 3).map((r) => Number(r.dataset.level)),
      row1: rowInfo(1),
      row2: rowInfo(2),
      row3: rowInfo(3),
      row12: rowInfo(12),
      row60: rowInfo(60),
      row999: rowInfo(999),
      buttonsInSheet: sheet ? sheet.querySelectorAll('button, a, input, [role="button"]').length : 0,
      claimText: /claim|领取|sparks|火花/i.test(sheet?.textContent ?? ''),
      sheetRect: sr ? { left: sr.left, right: sr.right, top: sr.top, bottom: sr.bottom, width: sr.width, height: sr.height } : null,
      closeRect: cr ? { left: cr.left, right: cr.right, top: cr.top, bottom: cr.bottom, width: cr.width, height: cr.height } : null,
      sheetOverflow: sheet ? sheet.scrollWidth - sheet.clientWidth : 0,
      listOverflow: list ? list.scrollWidth - list.clientWidth : 0,
      scrollerTop: scroller ? scroller.scrollTop : 0,
      animationName: srCs?.animationName ?? '',
      transitionDuration: srCs?.transitionDuration ?? '',
      closeAnimation: crCs?.animationName ?? '',
      closeTransition: crCs?.transitionDuration ?? '',
      rowAnimation: rowCs?.animationName ?? '',
      rowTransition: rowCs?.transitionDuration ?? '',
      docOverflow: document.documentElement.scrollWidth - innerWidth,
      focusId: document.activeElement?.id ?? '',
    };
  });
}

async function clickCard(page) {
  await page.locator('#level-mastery-card').click();
  await page.waitForFunction(() => document.getElementById('level-mastery-sheet')?.hidden === false, { timeout: 4_000 });
}

async function closeSheetWithButton(page) {
  await page.locator('#btn-level-mastery-close').click();
  await page.waitForFunction(() => document.getElementById('level-mastery-sheet')?.hidden === true, { timeout: 4_000 });
}

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });

try {
  // --- Empty state, layout, read-only and no save writes (343 and 1024, EN + zh) ---
  for (const vp of [
    { name: '343', width: 343, height: 760 },
    { name: '1024', width: 1024, height: 768 },
  ]) {
    for (const lang of ['en', 'zh']) {
      const t = TEXT[lang];
      const scope = `${vp.name}-${lang}`;
      const { context, page, errors, apiCalls } = await openApp(browser, {
        width: vp.width,
        height: vp.height,
        lang,
        levels: {},
      });
      try {
        await openLevels(page);
        const before = await snapshot(page);
        const card = await inspectCard(page);
        ok(card !== null, `${scope}: mastery card exists above the grid`);
        eq(card.hidden, false, `${scope}: card visible`);
        eq(card.tag, 'BUTTON', `${scope}: card is a button`);
        eq(card.title, t.title, `${scope}: card title`);
        eq(card.cleared, t.cleared(0, 100), `${scope}: empty cleared line`);
        eq(card.stars, t.stars(0, 300), `${scope}: empty stars line`);
        eq(card.mastered, t.mastered(0), `${scope}: empty mastered line`);
        eq(card.ariaLabel, t.srCard(0, 100, 0, 300, 0), `${scope}: card SR label`);
        eq(card.ariaExpanded, 'false', `${scope}: card starts collapsed`);
        eq(card.ariaControls, 'level-mastery-sheet', `${scope}: card controls sheet`);
        ok(card.rect.height >= 44, `${scope}: card at least 44 px tall (${card.rect.height})`);
        ok(card.rect.top >= 0 && card.rect.bottom <= card.scrollTop + 1 && card.rect.bottom <= card.gridTop + 1, `${scope}: card above grid`);
        ok(card.rect.left >= 0 && card.rect.right <= vp.width + 1, `${scope}: card inside viewport`);
        ok(card.docOverflow <= 1 && card.cardOverflow <= 1, `${scope}: card no horizontal overflow`);
        eq(card.animationName, 'none', `${scope}: card has no animation`);
        eq(card.transitionDuration, '0s', `${scope}: card has no transition`);

        await clickCard(page);
        const openCard = await inspectCard(page);
        const sheet = await inspectSheet(page);
        eq(sheet.hidden, false, `${scope}: sheet opens on tap`);
        eq(openCard.ariaExpanded, 'true', `${scope}: card aria-expanded updates after open`);
        eq(sheet.title, t.title, `${scope}: sheet title`);
        eq(sheet.closeText, t.close, `${scope}: close button text`);
        eq(sheet.emptyHidden, false, `${scope}: empty text shown`);
        eq(sheet.emptyText, t.empty, `${scope}: empty text exact`);
        eq(sheet.listHidden, true, `${scope}: list hidden for new player`);
        eq(sheet.rows, 0, `${scope}: no zero rows for new player`);
        eq(sheet.allHidden, true, `${scope}: all mastered hidden`);
        eq(sheet.docOverflow <= 1 && sheet.sheetOverflow <= 1 && sheet.listOverflow <= 1, true, `${scope}: sheet no horizontal overflow`);
        ok(sheet.sheetRect.left >= 0 && sheet.sheetRect.right <= vp.width + 1, `${scope}: sheet inside viewport`);
        eq(sheet.animationName, 'none', `${scope}: sheet has no animation`);
        eq(sheet.transitionDuration, '0s', `${scope}: sheet has no transition`);
        eq(sheet.closeAnimation, 'none', `${scope}: close has no animation`);
        eq(sheet.closeTransition, '0s', `${scope}: close has no transition`);
        ok(['level-mastery-title', 'btn-level-mastery-close'].includes(sheet.focusId), `${scope}: focus moves into sheet (${sheet.focusId})`);
        ok(sheet.closeRect.top >= 0 && sheet.closeRect.bottom <= vp.height + 0.5, `${scope}: close inside viewport`);
        ok(sheet.sheetRect.top >= 0 && sheet.sheetRect.bottom <= vp.height + 0.5, `${scope}: sheet inside viewport height`);
        eq(sheet.claimText, false, `${scope}: no claim or SPARKS copy in sheet`);

        const after = await snapshot(page);
        eq(JSON.stringify(after.storage), JSON.stringify(before.storage), `${scope}: opening mastery writes nothing`);
        eq(after.save, before.save, `${scope}: save unchanged`);
        eq(after.sparks, before.sparks, `${scope}: SPARKS unchanged`);
        eq(after.screen, 'levels', `${scope}: stays on level select`);
        eq(after.masteryOpen, true, `${scope}: sheet open in DOM`);
        eq(after.masteryRows, 0, `${scope}: zero rendered rows`);
        eq(apiCalls(), 0, `${scope}: no API calls`);
        eq(Object.keys(after.storage).filter((k) => /mastery/i.test(k)).length, 0, `${scope}: no mastery save key`);

        await closeSheetWithButton(page);
        const closedCard = await inspectCard(page);
        eq(closedCard.ariaExpanded, 'false', `${scope}: card collapsed after close`);
        await page.locator('#level-mastery-card').click();
        await page.waitForFunction(() => document.getElementById('level-mastery-sheet')?.hidden === false, { timeout: 4_000 });
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => document.getElementById('level-mastery-sheet')?.hidden === true, { timeout: 4_000 });
        eq(await page.evaluate(() => document.getElementById('level-mastery-card')?.getAttribute('aria-expanded')), 'false', `${scope}: Escape closes sheet`);
        const final = await snapshot(page);
        eq(JSON.stringify(final.storage), JSON.stringify(before.storage), `${scope}: closing mastery writes nothing`);
        ok(errors.length === 0, `${scope}: no page errors (${errors.join(' | ')})`);
      } finally {
        await context.close();
      }
    }
  }

  // --- Mixed data, mastered, unplayed rows, unknown id ignored, read-only, no animation ---
  for (const vp of [
    { name: '343', width: 343, height: 760 },
    { name: '1024', width: 1024, height: 768 },
  ]) {
    for (const lang of ['en', 'zh']) {
      const t = TEXT[lang];
      const scope = `mixed-${vp.name}-${lang}`;
      const rawCampaign = JSON.stringify(
        makeCampaign({
          ...MIXED,
          '999': { cleared: true, stars: 3, best: 9999 },
          '0': { cleared: true, stars: 2, best: 9999 },
        }),
      );
      const { context, page, errors, apiCalls } = await openApp(browser, {
        width: vp.width,
        height: vp.height,
        lang,
        rawCampaign,
      });
      try {
        await openLevels(page);
        const before = await snapshot(page);
        const card = await inspectCard(page);
        eq(card.title, t.title, `${scope}: title`);
        eq(card.cleared, t.cleared(5, 100), `${scope}: cleared totals match known rows`);
        eq(card.stars, t.stars(11, 300), `${scope}: stars totals match row sum`);
        eq(card.mastered, t.mastered(2), `${scope}: mastered count is 3 of 3`);
        eq(card.ariaLabel, t.srCard(5, 100, 11, 300, 2), `${scope}: card SR label`);
        ok(card.rect.bottom <= card.gridTop + 1, `${scope}: card sits above grid`);
        eq(card.animationName, 'none', `${scope}: card static`);
        eq(card.transitionDuration, '0s', `${scope}: card has no transition`);

        await clickCard(page);
        const sheet = await inspectSheet(page);
        eq(sheet.hidden, false, `${scope}: sheet opens`);
        eq(sheet.emptyHidden, true, `${scope}: empty hidden with progress`);
        eq(sheet.allHidden, true, `${scope}: all mastered hidden with mixed data`);
        eq(sheet.listHidden, false, `${scope}: list shown`);
        eq(sheet.rows, 100, `${scope}: all levels listed once`);
        eq(sheet.row999, null, `${scope}: unknown id 999 ignored`);
        eq(sheet.rowIds.length, 3, `${scope}: first rows present`);
        eq(sheet.buttonsInSheet, 1, `${scope}: close is the only button in the list sheet`);
        eq(sheet.claimText, false, `${scope}: no claim or SPARKS text`);
        ok(sheet.docOverflow <= 1 && sheet.sheetOverflow <= 1 && sheet.listOverflow <= 1, true, `${scope}: no horizontal overflow`);
        eq(sheet.animationName, 'none', `${scope}: sheet has no animation`);
        eq(sheet.transitionDuration, '0s', `${scope}: sheet has no transition`);
        eq(sheet.rowAnimation, 'none', `${scope}: row has no animation`);
        eq(sheet.rowTransition, '0s', `${scope}: row has no transition`);

        eq(sheet.row1.label, t.row(1), `${scope}: Level 1 label`);
        eq(sheet.row1.starsText, t.rowStars(3), `${scope}: Level 1 stars text`);
        eq(sheet.row1.status, t.clearedRow, `${scope}: Level 1 cleared`);
        eq(sheet.row1.tag, t.tag, `${scope}: Level 1 mastered tag`);
        eq(sheet.row1.ariaLabel, `${t.srRowCleared(1, 3)}${lang === 'zh' ? '' : ' '}${t.srMastered}`, `${scope}: Level 1 SR row`);
        eq(sheet.row12.label, t.row(12), `${scope}: Level 12 label`);
        eq(sheet.row12.starsText, t.rowStars(3), `${scope}: Level 12 stars text`);
        eq(sheet.row12.status, t.clearedRow, `${scope}: Level 12 cleared`);
        eq(sheet.row12.tag, t.tag, `${scope}: Level 12 mastered tag`);
        eq(sheet.row12.ariaLabel, `${t.srRowCleared(12, 3)}${lang === 'zh' ? '' : ' '}${t.srMastered}`, `${scope}: Level 12 SR row`);
        eq(sheet.row2.label, t.row(2), `${scope}: Level 2 label`);
        eq(sheet.row2.starsText, t.rowStars(2), `${scope}: Level 2 stars text`);
        eq(sheet.row2.status, t.clearedRow, `${scope}: Level 2 cleared`);
        eq(sheet.row2.tag, null, `${scope}: Level 2 not mastered`);
        eq(sheet.row2.ariaLabel, t.srRowCleared(2, 2), `${scope}: Level 2 SR row`);
        eq(sheet.row2.starCount, 3, `${scope}: 3 star shapes per row`);
        eq(JSON.stringify(sheet.row2.starOn), JSON.stringify(['true', 'true', 'false']), `${scope}: star fill state`);
        eq(JSON.stringify(sheet.row2.fills), JSON.stringify(['#FFD36B', '#FFD36B', 'none']), `${scope}: filled vs hollow shapes`);
        eq(JSON.stringify(sheet.row2.strokes), JSON.stringify(['#FFD36B', '#FFD36B', '#A9A3C9']), `${scope}: hollow star outline`);
        eq(sheet.row2.starsText, t.rowStars(2), `${scope}: row always has text count`);
        eq(sheet.row3.label, t.row(3), `${scope}: unplayed row label`);
        eq(sheet.row3.starsText, t.rowStars(0), `${scope}: unplayed row 0 stars`);
        eq(sheet.row3.status, t.notCleared, `${scope}: unplayed row status`);
        eq(sheet.row3.tag, null, `${scope}: unplayed row no tag`);
        eq(sheet.row3.ariaLabel, t.srRowNot(3, 0), `${scope}: unplayed row SR`);
        eq(JSON.stringify(sheet.row3.starOn), JSON.stringify(['false', 'false', 'false']), `${scope}: unplayed row empty stars`);
        eq(sheet.row60.status, t.notCleared, `${scope}: later unplayed row status`);
        eq(sheet.row1.rect.left >= 0 && sheet.row1.rect.right <= vp.width + 1, true, `${scope}: row inside viewport`);
        eq(sheet.closeRect.top >= 0 && sheet.closeRect.bottom <= vp.height + 0.5, true, `${scope}: close inside viewport`);

        const opened = await snapshot(page);
        eq(JSON.stringify(opened.storage), JSON.stringify(before.storage), `${scope}: opening list writes nothing`);
        eq(opened.save, before.save, `${scope}: save unchanged`);
        eq(opened.sparks, before.sparks, `${scope}: SPARKS unchanged`);
        eq(opened.screen, 'levels', `${scope}: stays on level select`);
        // A row is read-only: clicking it does not start a level or write storage.
        await page.locator('.level-mastery-row[data-level="2"]').click();
        await page.waitForTimeout(30);
        const afterRow = await snapshot(page);
        eq(afterRow.screen, 'levels', `${scope}: row click does not start a level`);
        eq(JSON.stringify(afterRow.storage), JSON.stringify(before.storage), `${scope}: row click writes nothing`);
        eq(apiCalls(), 0, `${scope}: no API calls`);
        eq(Object.keys(afterRow.storage).filter((k) => /mastery/i.test(k)).length, 0, `${scope}: no mastery key written`);

        await closeSheetWithButton(page);
        eq(await page.evaluate(() => document.getElementById('level-mastery-sheet')?.hidden), true, `${scope}: sheet closes`);
        ok(errors.length === 0, `${scope}: no page errors (${errors.join(' | ')})`);
      } finally {
        await context.close();
      }
    }
  }

  // --- All mastered state ---
  for (const lang of ['en', 'zh']) {
    const t = TEXT[lang];
    const scope = `all-mastered-${lang}`;
    const { context, page, errors } = await openApp(browser, {
      width: 343,
      height: 760,
      lang,
      levels: ALL_MASTERED,
    });
    try {
      await openLevels(page);
      const card = await inspectCard(page);
      eq(card.cleared, t.cleared(100, 100), `${scope}: cleared 100 of 100`);
      eq(card.stars, t.stars(300, 300), `${scope}: stars 300 of 300`);
      eq(card.mastered, t.mastered(100), `${scope}: mastered 100`);
      await clickCard(page);
      const sheet = await inspectSheet(page);
      eq(sheet.emptyHidden, true, `${scope}: empty hidden`);
      eq(sheet.allHidden, false, `${scope}: all mastered shown`);
      eq(sheet.allText, t.all, `${scope}: all mastered copy`);
      eq(sheet.listHidden, false, `${scope}: list shown`);
      eq(sheet.rows, 100, `${scope}: 100 rows`);
      eq(sheet.row1.tag, t.tag, `${scope}: row tag present`);
      eq(sheet.row12.tag, t.tag, `${scope}: row 12 mastered tag`);
      const tags = await page.locator('.level-mastery-row__tag').count();
      eq(tags, 100, `${scope}: all rows tagged mastered`);
      ok(errors.length === 0, `${scope}: no page errors (${errors.join(' | ')})`);
    } finally {
      await context.close();
    }
  }

  // --- Calm Play and Reduce Motion: static and same layout ---
  const motionCases = [
    { name: 'normal', savePatch: {}, reducedMotion: null },
    { name: 'calm', savePatch: { calmPlay: true, calmPlayAt: NOW + 1 }, reducedMotion: null },
    { name: 'rm-save', savePatch: { reduceMotion: true, reduceMotionAt: NOW + 1 }, reducedMotion: null },
    { name: 'rm-system', savePatch: {}, reducedMotion: 'reduce' },
  ];
  let baseRects = null;
  for (const mc of motionCases) {
    const { context, page, errors } = await openApp(browser, {
      width: 343,
      height: 760,
      lang: 'en',
      levels: MIXED,
      savePatch: mc.savePatch,
      reducedMotion: mc.reducedMotion,
    });
    try {
      await openLevels(page);
      const card = await inspectCard(page);
      eq(card.animationName, 'none', `${mc.name}: card no animation`);
      eq(card.transitionDuration, '0s', `${mc.name}: card no transition`);
      await clickCard(page);
      const sheet = await inspectSheet(page);
      eq(sheet.animationName, 'none', `${mc.name}: sheet no animation`);
      eq(sheet.transitionDuration, '0s', `${mc.name}: sheet no transition`);
      eq(sheet.rowAnimation, 'none', `${mc.name}: row no animation`);
      eq(sheet.rowTransition, '0s', `${mc.name}: row no transition`);
      eq(sheet.closeAnimation, 'none', `${mc.name}: close no animation`);
      eq(sheet.closeTransition, '0s', `${mc.name}: close no transition`);
      const rects = JSON.stringify({ card: card.rect, sheet: sheet.sheetRect, row1: sheet.row1.rect });
      if (baseRects === null) baseRects = rects;
      else eq(rects, baseRects, `${mc.name}: layout matches normal case`);
      ok(errors.length === 0, `${mc.name}: no page errors (${errors.join(' | ')})`);
    } finally {
      await context.close();
    }
  }

  // --- Leaving the level screen closes an open sheet, and no animation on open ---
  {
    const { context, page, errors } = await openApp(browser, { width: 343, height: 760, lang: 'en', levels: MIXED });
    try {
      await openLevels(page);
      await clickCard(page);
      eq(await page.evaluate(() => document.getElementById('level-mastery-sheet')?.hidden), false, 'leave: sheet open');
      await page.evaluate(() => window.__neonDodge.goToMenu());
      await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu', { timeout: 5_000 });
      eq(await page.evaluate(() => document.getElementById('level-mastery-sheet')?.hidden), true, 'leave: sheet closed on menu');
      await openLevels(page);
      eq(await page.evaluate(() => document.getElementById('level-mastery-sheet')?.hidden), true, 'leave: sheet stays closed on re-entry');
      eq(await page.evaluate(() => document.getElementById('level-mastery-card')?.getAttribute('aria-expanded')), 'false', 'leave: card collapsed on re-entry');
      ok(errors.length === 0, `leave: no page errors (${errors.join(' | ')})`);
    } finally {
      await context.close();
    }
  }

  console.log(`LEVEL MASTERY DISPLAY browser check: ${checks} assertions passed`);
} finally {
  await browser.close();
  server.kill();
}
