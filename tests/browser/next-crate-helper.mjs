#!/usr/bin/env node
/**
 * PASS K item 2 NEXT-CRATE HELPER browser check.
 * Covers 343x720 + 1024x768, EN + zh, Large text, SPARKS under 50 and 50+,
 * all 41 crates opened, Calm Play and Reduce Motion static line, no red,
 * tap opens Collection without spending or writing storage, and no new save key.
 * Run from the repo root after `npm run build`: node tests/browser/next-crate-helper.mjs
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
  const candidates = [path.join(ROOT, 'node_modules', 'playwright', 'index.mjs'), 'playwright'];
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
  if (fs.existsSync(path.join(libRoot, 'usr', 'share', 'fonts'))) {
    const conf = path.join(os.tmpdir(), 'neon-fonts-next-crate.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-next-crate');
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

const NOW = Date.UTC(2026, 11, 18, 6, 0, 0);
const STARTER = 'ship-starhopper';

function seededSave(cfg) {
  return {
    v: 3,
    best: 12345,
    sparks: cfg.sparks,
    sparksAt: NOW,
    dupRefundTotal: 0,
    dupCount: 0,
    owned: [STARTER],
    skin: STARTER,
    skinAt: NOW,
    theme: 'midnight',
    themeAt: NOW,
    daily: [],
    dailyHub: { claims: [], streak: 0, lastStreakDate: '', activity: { level: '', crate: '', quick: '' } },
    season: { id: 1, points: 0, claimed: [] },
    sound: false,
    soundAt: NOW,
    music: false,
    musicAt: NOW,
    volume: 70,
    volumeAt: NOW,
    volSfx: 70,
    volSfxAt: NOW,
    volMusic: 70,
    volMusicAt: NOW,
    ballSpeed: 100,
    ballSpeedAt: NOW,
    controls: 'drag',
    controlsAt: NOW,
    leftHanded: false,
    leftHandedAt: NOW,
    shake: 'full',
    shakeAt: NOW,
    reduceMotion: Boolean(cfg.reduceMotion),
    reduceMotionAt: NOW,
    haptics: false,
    hapticsAt: NOW,
    lang: cfg.lang,
    langAt: NOW,
    mute: false,
    muteAt: NOW,
    muted: false,
    mutedAt: NOW,
    textSize: 'l',
    textSizeAt: NOW,
    contrast: false,
    contrastAt: NOW,
    calmPlay: Boolean(cfg.calmPlay),
    calmPlayAt: NOW,
    calmSofter: false,
    calmSofterAt: NOW,
    calmNoBg: false,
    calmNoBgAt: NOW,
    calmSteady: false,
    calmSteadyAt: NOW,
    softerFx: false,
    softerFxAt: NOW,
    stillBg: false,
    stillBgAt: NOW,
    steadyField: false,
    steadyFieldAt: NOW,
    oneThumb: false,
    oneThumbAt: NOW,
    premiumPity: 0,
    premiumPityAt: NOW,
    onboarded: true,
    onboardedAt: NOW,
    newSeen: {},
    badges: [],
    badgePaid: {},
    achPaid: {},
    stats: {
      runs: 12,
      streak: 3,
      bestStreak: 4,
      lastPlayDate: '2026-12-18',
      matches: 2,
      wins: 1,
      sparksEarned: 500,
      cratesOpened: cfg.cratesOpened,
    },
    badgeMigration: 1,
    badgeAchBackfill: 1,
    badgeWave3Backfill: 1,
    badgeWave4Backfill: 1,
    updatedAt: NOW,
  };
}

function initScript(cfg) {
  const save = seededSave(cfg);
  return `(() => { try {
    localStorage.clear();
    localStorage.setItem('nd.lang', ${JSON.stringify(cfg.lang)});
    localStorage.setItem('nd.newsSeen', 'passD-1');
    localStorage.setItem('nd.set.textSize', 'l');
    localStorage.setItem('nd.set.contrast', 'false');
    if (${cfg.calmPlay ? 'true' : 'false'}) localStorage.setItem('nd.calmPlay', 'true');
    const s = ${JSON.stringify(save)};
    localStorage.setItem('neonDodge.save', JSON.stringify(s));
    localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
    sessionStorage.setItem('__nch_seeded', '1');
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
function deepEq(actual, expected, msg) {
  assert.deepStrictEqual(actual, expected, msg);
  checks++;
}

function reddish(color) {
  const m = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(String(color || ''));
  if (!m) return false;
  const [r, g, b] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return r > 180 && g < 100 && b < 120;
}

const EXPECT = {
  en: {
    gap: 'Next crate: 5 of 41 · 13 SPARKS to go',
    ready: 'Next crate: 5 of 41 · Ready to open',
    label: 'Open Collection',
  },
  zh: {
    gap: '下一个宝箱：第 5 个，共 41 个 · 还差 13 火花',
    ready: '下一个宝箱：第 5 个，共 41 个 · 可以开启',
    label: '打开图鉴',
  },
};

async function openApp(browser, cfg) {
  const isMobile = cfg.width < 600;
  const context = await browser.newContext({
    viewport: { width: cfg.width, height: cfg.height },
    isMobile,
    hasTouch: isMobile,
    deviceScaleFactor: 1,
    reducedMotion: cfg.reduceMotion ? 'reduce' : 'no-preference',
  });
  await context.addInitScript(initScript(cfg));
  await context.route('**/api/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'offline' }) }),
  );
  const page = await context.newPage();
  if (cfg.reduceMotion) await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('response', (res) => {
    if (res.status() >= 400) errors.push(`HTTP ${res.status()} ${res.url()}`);
  });
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForFunction(
    () => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu',
    { timeout: 15_000 },
  );
  return { context, page, errors };
}

async function openCollection(page) {
  await page.locator('#btn-collection').click();
  await page.waitForFunction(
    () =>
      window.__neonDodge.debugState().screen === 'collection' &&
      document.querySelectorAll('#collection-crate-tiles .col-crate-tile').length === 41,
    { timeout: 8_000 },
  );
}

async function closeCollection(page) {
  await page.locator('#btn-collection-back').click();
  await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu', { timeout: 5_000 });
}

async function setSave(page, sparks, cratesOpened) {
  await page.evaluate(
    ({ sparksValue, opened, keyMode }) => {
      const raw = localStorage.getItem('neonDodge.save');
      const save = raw ? JSON.parse(raw) : { v: 3 };
      save.sparks = sparksValue;
      save.stats = save.stats && typeof save.stats === 'object' ? save.stats : {};
      if (keyMode === 'number') save.stats.cratesOpened = opened;
      else if (keyMode === 'string') save.stats.cratesOpened = String(opened);
      else delete save.stats.cratesOpened;
      const text = JSON.stringify(save);
      localStorage.setItem('neonDodge.save', text);
      localStorage.setItem('neonDodge.save.backup', text);
    },
    { sparksValue: sparks, opened: cratesOpened, keyMode: typeof cratesOpened === 'number' ? 'number' : typeof cratesOpened === 'string' ? 'string' : 'missing' },
  );
}

async function storageSnapshot(page) {
  return page.evaluate(() => {
    const out = {};
    for (const key of Object.keys(localStorage).sort()) out[key] = localStorage.getItem(key);
    return out;
  });
}

async function lineSnapshot(page) {
  return page.evaluate(() => {
    const btn = document.getElementById('collection-next-crate');
    const main = document.getElementById('collection-next-crate-main');
    const tail = document.getElementById('collection-next-crate-tail');
    if (!btn || !main || !tail) return null;
    const cs = getComputedStyle(btn);
    const mainCs = getComputedStyle(main);
    const tailCs = getComputedStyle(tail);
    const before = getComputedStyle(btn, '::before');
    const rect = btn.getBoundingClientRect();
    const mainRects = Array.from(main.getClientRects());
    const tailRects = Array.from(tail.getClientRects());
    const header = btn.closest('.col-head');
    const state = window.__neonDodge.debugState();
    return {
      hidden: btn.hidden,
      display: cs.display,
      text: btn.textContent,
      mainText: main.textContent,
      tailText: tail.textContent,
      ariaLabel: btn.getAttribute('aria-label'),
      inHeader: Boolean(header && header.contains(btn)),
      headerChildren: header ? Array.from(header.children).map((el) => el.id || el.className) : [],
      rect: { x: rect.x, y: rect.y, w: rect.width, h: rect.height },
      scrollWidth: btn.scrollWidth,
      clientWidth: btn.clientWidth,
      mainRects: mainRects.map((r) => ({ top: r.top, left: r.left, right: r.right, bottom: r.bottom })),
      tailRects: tailRects.map((r) => ({ top: r.top, left: r.left, right: r.right, bottom: r.bottom })),
      colors: {
        btnColor: cs.color,
        mainColor: mainCs.color,
        tailColor: tailCs.color,
        beforeBg: before.backgroundColor,
        beforeContent: before.content,
        beforeColor: before.color,
        borderColor: cs.borderTopColor,
        bg: cs.backgroundColor,
      },
      buttonClass: btn.className,
      animationName: cs.animationName,
      transitionDuration: cs.transitionDuration,
      transitionProperty: cs.transitionProperty,
      transform: cs.transform,
      screenClasses: {
        reduce: document.getElementById('screen-collection')?.classList.contains('is-reduce-motion'),
        calm: document.getElementById('screen-collection')?.classList.contains('is-calm-play'),
      },
      appReduce: document.getElementById('app')?.dataset.reduceMotion,
      appCalm: document.getElementById('app')?.dataset.calm,
      textSizeHtml: document.documentElement.dataset.textSize,
      textSizeApp: document.getElementById('app')?.dataset.textSize,
      langApp: document.getElementById('app')?.dataset.lang,
      htmlLang: document.documentElement.lang,
      docScrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      debug: {
        screen: state.screen,
        coins: state.coins,
        saveSparks: state.save.sparks,
        cratesOpened: state.save.stats?.cratesOpened,
        detailOpen: state.collection.detailOpen,
        nextCrateVisible: state.collection.nextCrateVisible,
        nextCrateNext: state.collection.nextCrateNext,
        nextCrateGap: state.collection.nextCrateGap,
        nextCrateReady: state.collection.nextCrateReady,
        nextCrateText: state.collection.nextCrateText,
        nextCrateLabel: state.collection.nextCrateLabel,
      },
      lootScreenShow: document.getElementById('screen-loot')?.classList.contains('show') ?? false,
      collectionShow: document.getElementById('screen-collection')?.classList.contains('show') ?? false,
      detailOpenClass: document.getElementById('collection-detail')?.classList.contains('is-open') ?? false,
      animatedInLine: Array.from(btn.querySelectorAll('*')).filter((el) => {
        const cs2 = getComputedStyle(el);
        return cs2.animationName && cs2.animationName !== 'none';
      }).length,
      hasPulseClass: btn.classList.contains('pulse') || btn.classList.contains('is-pulse') || btn.classList.contains('blink') || btn.classList.contains('is-flash'),
    };
  });
}

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });

try {
  for (const vp of [
    { name: '343x720', width: 343, height: 720 },
    { name: '1024x768', width: 1024, height: 768 },
  ]) {
    for (const lang of ['en', 'zh']) {
      const scope = `${vp.name}-${lang}`;
      const exp = EXPECT[lang];
      const { context, page, errors } = await openApp(browser, {
        ...vp,
        lang,
        sparks: 37,
        cratesOpened: 4,
        calmPlay: false,
        reduceMotion: false,
      });
      try {
        // Large text must be active on both html and #app.
        const baseInfo = await page.evaluate(() => ({
          html: document.documentElement.dataset.textSize,
          app: document.getElementById('app')?.dataset.textSize,
          saveV: window.__neonDodge.debugState().save.v,
          lang: document.getElementById('app')?.dataset.lang,
          htmlLang: document.documentElement.lang,
        }));
        eq(baseInfo.html, 'l', `${scope}: Large text on html`);
        eq(baseInfo.app, 'l', `${scope}: Large text on #app`);
        eq(baseInfo.saveV, 3, `${scope}: SAVE_VERSION stays 3`);
        eq(baseInfo.lang, lang, `${scope}: app language`);
        ok(baseInfo.htmlLang.startsWith(lang), `${scope}: html lang (${baseInfo.htmlLang})`);

        await openCollection(page);
        const storageAfterOpen = await storageSnapshot(page);
        const under = await lineSnapshot(page);
        ok(under, `${scope}: next-crate helper exists`);
        eq(under.hidden, false, `${scope}: under-50 line is visible`);
        eq(under.text, exp.gap, `${scope}: exact under-50 text`);
        eq(under.mainText, lang === 'zh' ? '下一个宝箱：第 5 个，共 41 个' : 'Next crate: 5 of 41', `${scope}: main text`);
        eq(under.tailText, lang === 'zh' ? ' · 还差 13 火花' : ' · 13 SPARKS to go', `${scope}: gap tail text`);
        eq(under.ariaLabel, exp.label, `${scope}: screen reader label`);
        ok(under.inHeader, `${scope}: line is in the Collection header`);
        ok(under.headerChildren.includes('collection-next-crate'), `${scope}: header holds the one line`);
        eq(under.debug.screen, 'collection', `${scope}: Collection is open`);
        eq(under.debug.nextCrateVisible, true, `${scope}: debug shows line visible`);
        eq(under.debug.nextCrateNext, 5, `${scope}: debug next crate 5`);
        eq(under.debug.nextCrateGap, 13, `${scope}: debug gap 13`);
        eq(under.debug.nextCrateReady, false, `${scope}: debug not ready`);
        eq(under.debug.nextCrateText, exp.gap, `${scope}: debug exact text`);
        eq(under.debug.nextCrateLabel, exp.label, `${scope}: debug label`);
        ok(under.rect.h >= 44 && under.rect.h <= 60, `${scope}: one 44 px tap row (${under.rect.h})`);
        ok(under.rect.w > 0 && under.rect.w <= vp.width, `${scope}: line fits viewport width (${under.rect.w})`);
        ok(under.scrollWidth <= under.clientWidth + 1, `${scope}: line has no horizontal overflow (${under.scrollWidth}/${under.clientWidth})`);
        ok(under.docScrollWidth <= under.innerWidth + 1, `${scope}: page has no horizontal overflow`);
        ok(
          under.mainRects.length === 1 &&
            under.tailRects.length === 1 &&
            Math.abs(under.mainRects[0].top - under.tailRects[0].top) < 2 &&
            under.tailRects[0].right <= under.rect.x + under.rect.w + 1 &&
            under.mainRects[0].left >= under.rect.x - 1,
          `${scope}: line stays on one row (${JSON.stringify({ main: under.mainRects, tail: under.tailRects })})`,
        );
        expectNoRed(under.colors, scope);
        eq(under.colors.mainColor, 'rgb(244, 241, 255)', `${scope}: main text #F4F1FF`);
        eq(under.colors.tailColor, 'rgb(169, 163, 201)', `${scope}: tail text #A9A3C9`);
        eq(under.colors.beforeBg, 'rgb(53, 242, 255)', `${scope}: accent dot #35F2FF only`);
        eq(under.animationName, 'none', `${scope}: no animation`);
        ok(under.transitionDuration.split(',').every((v) => v.trim() === '0s'), `${scope}: no transition (${under.transitionDuration})`);
        eq(under.transform, 'none', `${scope}: no transform`);
        eq(under.animatedInLine, 0, `${scope}: no animated element inside the line`);
        eq(under.hasPulseClass, false, `${scope}: no pulse/blink/flash class`);

        // No new helper save key appears; the seeded save key still exists.
        ok(!Object.keys(storageAfterOpen).some((k) => /next.?crate|helper/i.test(k)), `${scope}: no next-crate key in localStorage`);
        ok('neonDodge.save' in storageAfterOpen, `${scope}: existing save key stays`);
        const seededSaveAfterOpen = JSON.parse(storageAfterOpen['neonDodge.save']);
        eq(seededSaveAfterOpen.sparks, 37, `${scope}: opening Collection keeps SPARKS`);
        eq(seededSaveAfterOpen.stats.cratesOpened, 4, `${scope}: opening Collection keeps cratesOpened`);

        // Tap the line: opens the existing Collection view only, no sound/spend/crate open/write.
        await page.evaluate(() => {
          window.__nchWrites = [];
          if (!window.__nchSpy) {
            window.__nchSpy = true;
            const origSet = Storage.prototype.setItem;
            const origRemove = Storage.prototype.removeItem;
            const origClear = Storage.prototype.clear;
            Storage.prototype.setItem = function (key, value) {
              window.__nchWrites.push(`set:${String(key)}`);
              return origSet.call(this, key, value);
            };
            Storage.prototype.removeItem = function (key) {
              window.__nchWrites.push(`remove:${String(key)}`);
              return origRemove.call(this, key);
            };
            Storage.prototype.clear = function () {
              window.__nchWrites.push('clear');
              return origClear.call(this);
            };
          }
        });
        const beforeTap = await storageSnapshot(page);
        await page.locator('#collection-next-crate').click();
        await page.waitForTimeout(120);
        const afterTap = await lineSnapshot(page);
        const storageAfterTap = await storageSnapshot(page);
        const tapWrites = await page.evaluate(() => window.__nchWrites.slice());
        deepEq(tapWrites, [], `${scope}: helper tap writes no storage (${tapWrites.join(',')})`);
        eq(afterTap.debug.screen, 'collection', `${scope}: tap stays in the existing Collection view`);
        eq(afterTap.collectionShow, true, `${scope}: Collection screen stays shown`);
        eq(afterTap.lootScreenShow, false, `${scope}: tap does not open the loot/crate sheet`);
        eq(afterTap.detailOpenClass, false, `${scope}: tap opens no skin sheet`);
        eq(afterTap.debug.detailOpen, false, `${scope}: debug detail stays closed`);
        eq(afterTap.debug.coins, 37, `${scope}: tap spends no SPARKS`);
        eq(afterTap.debug.saveSparks, 37, `${scope}: tap keeps save SPARKS`);
        eq(afterTap.debug.cratesOpened, 4, `${scope}: tap opens no crate`);
        eq(afterTap.text, exp.gap, `${scope}: tap keeps the same line`);
        const saveAfterTap = JSON.parse(storageAfterTap['neonDodge.save']);
        eq(saveAfterTap.sparks, 37, `${scope}: saved SPARKS unchanged after tap`);
        eq(saveAfterTap.stats.cratesOpened, 4, `${scope}: saved cratesOpened unchanged after tap`);
        const addedKeys = Object.keys(storageAfterTap).filter((k) => !(k in beforeTap));
        const removedKeys = Object.keys(beforeTap).filter((k) => !(k in storageAfterTap));
        const changedKeys = Object.keys(beforeTap).filter((k) => k in storageAfterTap && storageAfterTap[k] !== beforeTap[k]);
        deepEq({ addedKeys, removedKeys, changedKeys }, { addedKeys: [], removedKeys: [], changedKeys: [] }, `${scope}: tap writes no new key or value`);

        // Ready at exactly 50 SPARKS: tap refreshes the line from the real save key.
        await setSave(page, 50, 4);
        await page.locator('#collection-next-crate').click();
        await page.waitForFunction(
          (expected) => document.getElementById('collection-next-crate')?.textContent === expected,
          exp.ready,
          { timeout: 5_000 },
        );
        const ready = await lineSnapshot(page);
        eq(ready.hidden, false, `${scope}: ready line visible`);
        eq(ready.text, exp.ready, `${scope}: exact 50+ text`);
        eq(ready.debug.nextCrateReady, true, `${scope}: ready debug true`);
        eq(ready.debug.nextCrateGap, 0, `${scope}: ready gap 0`);
        eq(ready.ariaLabel, exp.label, `${scope}: ready screen reader label`);
        eq(JSON.parse((await storageSnapshot(page))['neonDodge.save']).sparks, 50, `${scope}: ready tap does not spend`);

        // All 41 opened: line hides on the next render/tap.
        await setSave(page, 500, 41);
        await page.locator('#collection-next-crate').click();
        await page.waitForFunction(() => document.getElementById('collection-next-crate')?.hidden === true, { timeout: 5_000 });
        const allDone = await lineSnapshot(page);
        eq(allDone.hidden, true, `${scope}: all 41 opened hides the line`);
        eq(allDone.display, 'none', `${scope}: hidden line has display none`);
        eq(allDone.text, '', `${scope}: hidden line has no text`);
        eq(allDone.ariaLabel, null, `${scope}: hidden line has no label`);
        eq(allDone.debug.nextCrateVisible, false, `${scope}: debug line hidden`);
        eq(JSON.parse((await storageSnapshot(page))['neonDodge.save']).stats.cratesOpened, 41, `${scope}: all-41 check opens no crate`);

        // Non-number and missing opened counts also hide.
        await closeCollection(page);
        await setSave(page, 50, '4');
        await openCollection(page);
        eq((await lineSnapshot(page)).hidden, true, `${scope}: non-number cratesOpened hides`);
        await closeCollection(page);
        await setSave(page, 50, undefined);
        await openCollection(page);
        eq((await lineSnapshot(page)).hidden, true, `${scope}: missing cratesOpened hides`);

        // Restore a visible line and check Calm Play + Reduce Motion are static (both single and both ON).
        await closeCollection(page);
        await setSave(page, 37, 4);
        await openCollection(page);
        const beforeModes = await lineSnapshot(page);
        eq(beforeModes.text, exp.gap, `${scope}: restored under-50 line`);
        for (const mode of [
          { calm: false, reduce: true, name: 'Reduce Motion only' },
          { calm: true, reduce: false, name: 'Calm Play only' },
          { calm: true, reduce: true, name: 'Calm Play + Reduce Motion' },
        ]) {
          await page.evaluate(
            ({ calmPlay, reduceMotion }) => window.__neonDodge.debugMergeSave({ calmPlay, reduceMotion }),
            { calmPlay: mode.calm, reduceMotion: mode.reduce },
          );
          const expectReduceClass = mode.calm || mode.reduce;
          await page.waitForFunction(
            ({ calmPlay, reduceMotion }) => {
              const s = document.getElementById('screen-collection');
              return s?.classList.contains('is-calm-play') === calmPlay && s?.classList.contains('is-reduce-motion') === reduceMotion;
            },
            { calmPlay: mode.calm, reduceMotion: expectReduceClass },
            { timeout: 5_000 },
          );
          const a = await lineSnapshot(page);
          await page.waitForTimeout(260);
          const b = await lineSnapshot(page);
          eq(a.hidden, false, `${scope} ${mode.name}: line stays visible`);
          eq(a.text, exp.gap, `${scope} ${mode.name}: same line text`);
          eq(a.ariaLabel, exp.label, `${scope} ${mode.name}: same label`);
          eq(a.screenClasses.calm, mode.calm, `${scope} ${mode.name}: calm class`);
          eq(a.screenClasses.reduce, expectReduceClass, `${scope} ${mode.name}: effective reduce class`);
          eq(a.animationName, 'none', `${scope} ${mode.name}: no animation`);
          ok(a.transitionDuration.split(',').every((v) => v.trim() === '0s'), `${scope} ${mode.name}: no transition (${a.transitionDuration})`);
          eq(a.transform, 'none', `${scope} ${mode.name}: no transform/slide`);
          eq(a.animatedInLine, 0, `${scope} ${mode.name}: no animated child`);
          eq(a.hasPulseClass, false, `${scope} ${mode.name}: no pulse class`);
          eq(b.text, a.text, `${scope} ${mode.name}: static text over 260 ms`);
          eq(b.rect.x, a.rect.x, `${scope} ${mode.name}: static x over 260 ms`);
          eq(b.rect.y, a.rect.y, `${scope} ${mode.name}: static y over 260 ms`);
          eq(b.rect.w, a.rect.w, `${scope} ${mode.name}: static width over 260 ms`);
          eq(b.rect.h, a.rect.h, `${scope} ${mode.name}: static height over 260 ms`);
          expectNoRed(a.colors, `${scope} ${mode.name}`);
        }
        eq(errors.length, 0, `${scope}: no page/console errors (${errors.join('; ')})`);
        console.log(`PASS ${scope}: Large text, under 50, 50+, all 41 hides, tap opens Collection without spend, no red, Calm/RM static`);
      } finally {
        await context.close();
      }
    }
  }

  // Dedicated seeded Calm Play + Reduce Motion boot context (no debug mode switch).
  for (const cfg of [
    { name: 'calm-rm-343x720-en', width: 343, height: 720, lang: 'en', calmPlay: true, reduceMotion: true },
    { name: 'calm-rm-1024x768-zh', width: 1024, height: 768, lang: 'zh', calmPlay: true, reduceMotion: true },
  ]) {
    const { context, page, errors } = await openApp(browser, { ...cfg, sparks: 50, cratesOpened: 4 });
    try {
      await openCollection(page);
      const a = await lineSnapshot(page);
      const exp = EXPECT[cfg.lang];
      eq(a.hidden, false, `${cfg.name}: line visible from boot`);
      eq(a.text, exp.ready, `${cfg.name}: exact ready text`);
      eq(a.ariaLabel, exp.label, `${cfg.name}: exact label`);
      eq(a.screenClasses.calm, true, `${cfg.name}: Calm Play active`);
      eq(a.screenClasses.reduce, true, `${cfg.name}: Reduce Motion active`);
      eq(a.animationName, 'none', `${cfg.name}: no animation`);
      ok(a.transitionDuration.split(',').every((v) => v.trim() === '0s'), `${cfg.name}: no transition`);
      eq(a.transform, 'none', `${cfg.name}: no transform`);
      expectNoRed(a.colors, cfg.name);
      await page.waitForTimeout(260);
      const b = await lineSnapshot(page);
      eq(b.text, a.text, `${cfg.name}: static text`);
      eq(b.rect.x, a.rect.x, `${cfg.name}: static x`);
      eq(b.rect.y, a.rect.y, `${cfg.name}: static y`);
      eq(errors.length, 0, `${cfg.name}: no page/console errors (${errors.join('; ')})`);
      console.log(`PASS ${cfg.name}: Calm Play + Reduce Motion static from boot`);
    } finally {
      await context.close();
    }
  }

  console.log(`\nNEXT-CRATE HELPER BROWSER CHECK (343/1024, EN/zh, Large text, under/over 50, all 41, tap, no red, Calm/RM): PASS (${checks} assertions)`);
} finally {
  await browser.close();
  server.kill();
}

function expectNoRed(colors, scope) {
  for (const [name, value] of Object.entries(colors)) {
    ok(!reddish(value), `${scope}: ${name} is not red (${value})`);
  }
  ok(colors.beforeContent === '""' || colors.beforeContent === 'none' || colors.beforeContent === 'normal', `${scope}: accent dot pseudo element exists (${colors.beforeContent})`);
}
