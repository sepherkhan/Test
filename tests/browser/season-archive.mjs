#!/usr/bin/env node
/**
 * Browser check for SEASON ARCHIVE at 343 px and 1024 px, EN + zh,
 * Large text, Calm Play and Reduce Motion.
 * Run after install: node tests/browser/season-archive.mjs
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
    // Use a private temp directory so another user's stale /tmp file cannot block the config write.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'neon-fonts-season-archive-'));
    const conf = path.join(dir, 'fonts.conf');
    const cache = path.join(dir, 'cache');
    fs.mkdirSync(cache, { recursive: true });
    fs.writeFileSync(
      conf,
      `<?xml version="1.0"?>\n<!DOCTYPE fontconfig SYSTEM "fonts.dtd">\n<fontconfig><dir>${libRoot}/usr/share/fonts</dir><cachedir>${cache}</cachedir><include ignore_missing="yes">${libRoot}/etc/fonts/conf.d</include></fontconfig>\n`,
    );
    env.FONTCONFIG_FILE = conf;
  }
  return env;
}

const PORT = Number(process.env.SEASON_ARCHIVE_PORT || 3237);
const base = `http://127.0.0.1:${PORT}`;
const server = spawn(
  process.execPath,
  [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
  { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: libEnv() },
);
let serverLog = '';
server.stdout.on('data', (d) => (serverLog += d.toString()));
server.stderr.on('data', (d) => (serverLog += d.toString()));
async function waitForServer() {
  for (let i = 0; i < 120; i++) {
    if (server.exitCode !== null) throw new Error(`vite dev server exited early:\n${serverLog}`);
    await new Promise((r) => setTimeout(r, 250));
    if (server.exitCode !== null) throw new Error(`vite dev server exited early:\n${serverLog}`);
    try {
      const res = await fetch(base + '/', { cache: 'no-store' });
      if (res.ok && server.exitCode === null) return;
    } catch {}
  }
  throw new Error(`vite dev server did not start:\n${serverLog}`);
}
await waitForServer();

const NOW = Date.UTC(2026, 11, 18, 10, 0, 0);
const MID_S1 = '2027-01-20T12:00:00+08:00';
const S2_START = '2027-02-02T00:00:00+08:00';
const MID_S2 = '2027-02-20T12:00:00+08:00';
const BEFORE_GRACE = '2027-02-08T23:59:59+08:00';
const S1_GRACE_END = '2027-02-09T00:00:00+08:00';

function seed(season, sparks = 100, extra = {}) {
  return {
    v: 3,
    best: 12345,
    sparks,
    sparksAt: NOW,
    owned: ['ship-starhopper'],
    skin: 'ship-starhopper',
    skinAt: NOW,
    theme: 'midnight',
    themeAt: NOW,
    daily: [],
    dailyHub: { claims: [], streak: 0, lastStreakDate: '', activity: { level: '', crate: '', quick: '' } },
    season,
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
    lang: 'en',
    langAt: NOW,
    premiumPity: 0,
    premiumPityAt: NOW,
    onboarded: true,
    onboardedAt: NOW,
    badges: [],
    stats: { runs: 12, streak: 3, bestStreak: 4, lastPlayDate: '2026-12-18', matches: 2, wins: 1, sparksEarned: 10220 },
    badgeMigration: 1,
    updatedAt: NOW,
    ...extra,
  };
}

const initScript = (lang, saveSeed) => `(() => { try {
  localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
  localStorage.setItem('neonDodge.username', 'ArchiveQA718');
  if (!localStorage.getItem('neonDodge.save')) {
    const s = ${JSON.stringify(saveSeed)};
    localStorage.setItem('neonDodge.save', JSON.stringify(s));
    localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
  }
  localStorage.removeItem('neonDodge.leaderboard');
  localStorage.removeItem('neonDodge.blockedNames');
  localStorage.setItem('nd.newsSeen', 'passD-1');
} catch (e) {} })();`;

const TEXT = {
  en: {
    earned: 'Season 1: First Light · Badge earned',
    none: 'Season 1: First Light · No badge',
  },
  zh: {
    earned: '第 1 赛季：霓虹初光 · 已获得徽章',
    none: '第 1 赛季：霓虹初光 · 未获得徽章',
  },
};

const VIEWPORTS = [
  { name: '343x640', width: 343, height: 640, isMobile: true, hasTouch: true },
  { name: '1024x768', width: 1024, height: 768, isMobile: false, hasTouch: false },
];
const LANGS = ['en', 'zh'];

let checks = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  checks++;
}

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });

async function openApp(vp, lang, saveSeed) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    isMobile: vp.isMobile,
    hasTouch: vp.hasTouch,
    deviceScaleFactor: 1,
  });
  await context.addInitScript(initScript(lang, saveSeed));
  await context.route('**/api/**', (route) => {
    if (route.request().method() === 'GET') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, rows: [], total: 0, rank: 0, best: 0 }) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForFunction(
    () => typeof window.__neonDodge?.debugSetNow === 'function' && document.getElementById('app')?.dataset.state === 'menu',
    { timeout: 15000 },
  );
  return { context, page };
}

async function setNow(page, value) {
  await page.evaluate((v) => window.__neonDodge.debugSetNow(v), value);
}

async function openSeason(page) {
  await page.locator('#btn-season').click();
  await page.waitForFunction(() => document.getElementById('screen-season')?.classList.contains('show'), { timeout: 6000 });
  await page.waitForTimeout(550);
}

async function readPage(page) {
  return page.evaluate(() => {
    const R = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; };
    const save = window.__neonDodge.debugState().save;
    const card = document.querySelector('#screen-season .card');
    const scroll = document.getElementById('season-scroll');
    const t = (id) => (document.getElementById(id)?.textContent || '').trim();
    const wrap = document.getElementById('season-archive');
    const rows = [...document.querySelectorAll('#season-archive-list .season-archive__row')].map((li) => {
      const en = li.querySelector('.season-archive__en');
      const zh = li.querySelector('.season-archive__zh');
      const enCs = en ? getComputedStyle(en) : null;
      const zhCs = zh ? getComputedStyle(zh) : null;
      return {
        id: li.dataset.seasonId,
        en: (en?.textContent || '').trim(),
        zh: (zh?.textContent || '').trim(),
        buttons: li.querySelectorAll('button').length,
        enColor: enCs?.color || '',
        zhColor: zhCs?.color || '',
        enFont: parseFloat(enCs?.fontSize || '0'),
        animation: enCs?.animationName || '',
        transition: enCs?.transitionDuration || '',
        scrollX: li.scrollWidth - li.clientWidth,
        right: li.getBoundingClientRect().right,
      };
    });
    const archiveRaw = localStorage.getItem('nd.st.archive');
    return {
      vw: innerWidth, vh: innerHeight, docSW: document.documentElement.scrollWidth,
      card: R(card), scroll: R(scroll), scrollX: scroll.scrollWidth - scroll.clientWidth,
      archiveHidden: !!wrap?.hidden,
      archiveText: (wrap?.textContent || '').trim(),
      archiveButtons: wrap?.querySelectorAll('button').length ?? 0,
      rows,
      archiveRaw,
      archive: archiveRaw ? JSON.parse(archiveRaw) : null,
      sparks: save.sparks,
      best: save.best,
      owned: save.owned,
      skin: save.skin,
      theme: save.theme,
      seasonState: save.season,
      badges: save.badges,
      map: JSON.parse(localStorage.getItem('nd.st.seasonClaims') || '{}'),
      dataset: { ...document.getElementById('app')?.dataset },
      rowStyle: (() => {
        const el = document.querySelector('#season-archive-list .season-archive__row');
        if (!el) return null;
        const cs = getComputedStyle(el);
        return { animation: cs.animationName, transition: cs.transitionDuration };
      })(),
    };
  });
}

function checkLayout(m, vp, scope) {
  ok(m.docSW <= vp.width + 1, `${scope}: no document horizontal overflow (${m.docSW} > ${vp.width})`);
  ok(m.scrollX <= 1, `${scope}: season scroll has no horizontal overflow (${m.scrollX}px)`);
  ok(m.card.x >= -0.5 && m.card.right <= vp.width + 0.5, `${scope}: season card fits viewport horizontally`);
  ok(m.card.y >= -0.5 && m.card.bottom <= vp.height + 0.5, `${scope}: season card fits viewport vertically`);
  ok(m.scroll.right <= vp.width + 0.5 && m.scroll.x >= -0.5, `${scope}: season content stays inside viewport width`);
}

try {
  for (const vp of VIEWPORTS) {
    for (const lang of LANGS) {
      const scope = `${vp.name}-${lang}`;
      const earnedSeed = seed(
        { id: 1, points: 1700, best: 900, claimed: [50, 150, 300, 600, 1000, 1600], rollover: null },
        1234,
        { owned: ['ship-starhopper', 'animal-tabby-cat'], skin: 'animal-tabby-cat' },
      );
      const { context, page } = await openApp(vp, lang, earnedSeed);
      await setNow(page, MID_S1);
      await openSeason(page);
      let m = await readPage(page);
      const baseSparks = m.sparks;
      const baseBest = m.best;
      ok(m.archiveHidden === true, `${scope}: empty archive section hidden during Season 1`);
      ok(m.rows.length === 0 && m.archiveRaw === null, `${scope}: no archive rows or key before grace`);
      checkLayout(m, vp, scope);

      // Season rollover starts Season 2; before grace ends there is still no archive.
      await setNow(page, S2_START);
      await page.waitForTimeout(120);
      await setNow(page, BEFORE_GRACE);
      await page.waitForTimeout(120);
      m = await readPage(page);
      ok(m.archiveHidden === true && m.rows.length === 0, `${scope}: no archive row before grace ends`);
      ok(m.archiveRaw === null, `${scope}: nd.st.archive not written before grace end`);
      ok(m.map['1'] && m.map['1'].points === 1700, `${scope}: S1 claim map stays until grace ends`);
      checkLayout(m, vp, scope);

      // At grace end: archive row appears, old claim map drops, progress stays intact.
      await setNow(page, S1_GRACE_END);
      await page.waitForFunction(() => document.getElementById('season-archive')?.hidden === false, { timeout: 4000 });
      m = await readPage(page);
      ok(m.archiveHidden === false, `${scope}: archive section visible at grace end`);
      ok(m.rows.length === 1, `${scope}: one archive row (${m.rows.length})`);
      ok(m.rows[0].en === TEXT.en.earned, `${scope}: exact EN earned row (${m.rows[0].en})`);
      ok(m.rows[0].zh === TEXT.zh.earned, `${scope}: exact zh earned row (${m.rows[0].zh})`);
      ok(m.rows[0].buttons === 0 && m.archiveButtons === 0, `${scope}: archive row has no buttons`);
      ok(m.archiveText === `${TEXT.en.earned}${TEXT.zh.earned}`, `${scope}: archive has plain text only (${m.archiveText})`);
      ok(!/countdown|timer|expires|days left|remaining/i.test(m.archiveText), `${scope}: no countdown or pressure copy`);
      ok(m.archive && m.archive['1'] && m.archive['1'].badgeEarned === true, `${scope}: archive saved earned badge`);
      ok(m.map['1'] === undefined && m.map['2'] && m.map['2'].points === 0, `${scope}: old S1 claim map dropped`);
      ok(m.sparks === baseSparks && m.best === baseBest, `${scope}: SPARKS and best intact (${m.sparks}/${m.best})`);
      ok(m.owned.includes('animal-tabby-cat') && m.skin === 'animal-tabby-cat' && m.theme === 'midnight', `${scope}: cosmetics/theme intact`);
      ok(m.seasonState.id === 2, `${scope}: Season 2 active`);
      for (const color of [m.rows[0].enColor, m.rows[0].zhColor]) {
        const rgb = (color.match(/\d+/g) || []).map(Number);
        ok(!(rgb.length >= 3 && rgb[0] > rgb[1] + 20 && rgb[0] > rgb[2] + 20), `${scope}: archive text is not red (${color})`);
      }
      ok(m.rows[0].scrollX <= 1 && m.rows[0].right <= vp.width + 0.5, `${scope}: archive row fits width`);
      checkLayout(m, vp, scope);

      // Reload: archive survives.
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(
        () => typeof window.__neonDodge?.debugSetNow === 'function' && document.getElementById('app')?.dataset.state === 'menu',
        { timeout: 15000 },
      );
      await setNow(page, MID_S2);
      await openSeason(page);
      m = await readPage(page);
      ok(m.rows.length === 1 && m.rows[0].en === TEXT.en.earned && m.rows[0].zh === TEXT.zh.earned, `${scope}: archive survives reload`);
      ok(m.archive && m.archive['1'] && m.map['1'] === undefined, `${scope}: archive stays and old claim map stays gone after reload`);
      ok(m.sparks === baseSparks && m.best === baseBest, `${scope}: progress survives reload`);

      // Large text: 72 px root; archive wraps and stays inside the viewport.
      await page.addStyleTag({ content: 'html { font-size: 72px !important; }' });
      await page.waitForTimeout(80);
      m = await readPage(page);
      ok(m.rows.length === 1 && m.rows[0].enFont >= 20, `${scope}: Large text scales archive row (${m.rows[0]?.enFont}px)`);
      ok(m.rows[0].scrollX <= 1 && m.rows[0].right <= vp.width + 0.5, `${scope}: Large text archive row wraps`);
      checkLayout(m, vp, scope);
      await page.evaluate(() => document.querySelectorAll('style').forEach((el) => { if (el.textContent?.includes('font-size: 72px')) el.remove(); }));

      // Calm Play + Reduce Motion: archive stays static with no animation.
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.evaluate(() => window.__neonDodge.debugMergeSave({ reduceMotion: true, calmPlay: true }));
      await page.waitForTimeout(100);
      m = await readPage(page);
      ok(m.dataset.reduceMotion === 'true' && m.dataset.calmPlay === 'true', `${scope}: Calm Play + Reduce Motion active (${m.dataset.reduceMotion}/${m.dataset.calmPlay})`);
      ok(m.rows.length === 1 && m.rows[0].en === TEXT.en.earned && m.rows[0].zh === TEXT.zh.earned, `${scope}: archive row visible in Calm + RM`);
      ok(m.rows[0].animation === 'none' && m.rowStyle?.animation === 'none', `${scope}: archive row has no animation in Calm + RM (${m.rows[0].animation}/${m.rowStyle?.animation})`);
      ok(m.rows[0].transition === '0s' && m.rowStyle?.transition === '0s', `${scope}: archive row has no transition in Calm + RM (${m.rows[0].transition})`);
      checkLayout(m, vp, scope);
      await context.close();

      // No-badge season across at grace end.
      const noneSeed = seed({ id: 1, points: 700, best: 300, claimed: [50, 150], rollover: null }, 500);
      const second = await openApp(vp, lang, noneSeed);
      const noneBaseSparks = await second.page.evaluate(() => window.__neonDodge.debugState().save.sparks);
      await setNow(second.page, S2_START);
      await setNow(second.page, S1_GRACE_END);
      await openSeason(second.page);
      m = await readPage(second.page);
      ok(m.archiveHidden === false && m.rows.length === 1, `${scope}: no-badge archive row appears`);
      ok(m.rows[0].en === TEXT.en.none, `${scope}: exact EN no-badge row (${m.rows[0].en})`);
      ok(m.rows[0].zh === TEXT.zh.none, `${scope}: exact zh no-badge row (${m.rows[0].zh})`);
      ok(m.archive && m.archive['1'] && m.archive['1'].badgeEarned === false, `${scope}: archive saved no badge`);
      ok(m.map['1'] === undefined && m.sparks === noneBaseSparks, `${scope}: old map dropped and SPARKS kept`);
      checkLayout(m, vp, scope);
      console.log(`PASS ${scope}: archive before/after grace, reload, Large text, Calm + RM, no-badge`);
      await second.context.close();
    }
  }

  console.log(`\nSEASON ARCHIVE BROWSER TEST: PASS (${checks} assertions)`);
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
