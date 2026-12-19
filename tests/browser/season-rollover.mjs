#!/usr/bin/env node
/**
 * Browser check for SEASON ROLLOVER + SEASON 2 at 343 px and 1024 px, EN + zh.
 * Run after install (no build needed): node tests/browser/season-rollover.mjs
 * Starts the Vite dev server so ?debug exposes window.__neonDodge.debugSetNow.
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
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'neon-fonts-season-rollover-'));
    const conf = path.join(dir, 'fonts.conf');
    const cache = path.join(dir, 'cache');
    fs.mkdirSync(cache, { recursive: true });
    fs.writeFileSync(conf, `<?xml version="1.0"?>\n<!DOCTYPE fontconfig SYSTEM "fonts.dtd">\n<fontconfig><dir>${libRoot}/usr/share/fonts</dir><cachedir>${cache}</cachedir><include ignore_missing="yes">${libRoot}/etc/fonts/conf.d</include></fontconfig>\n`);
    env.FONTCONFIG_FILE = conf;
  }
  return env;
}

const PORT = Number(process.env.SEASON_ROLLOVER_PORT || 3213);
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
const MID_S1 = '2027-01-20T12:00:00+08:00';
const S2_START = '2027-02-02T00:00:00+08:00';
const MID_S2 = '2027-02-20T12:00:00+08:00';
const S1_GRACE_END = '2027-02-09T00:00:00+08:00';

function seed(season, sparks = 100) {
  return {
    v: 2,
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
  };
}

const initScript = (lang, saveSeed) => `(() => { try {
  localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
  localStorage.setItem('neonDodge.username', 'SeasonQA718');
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
    s1Title: 'First Light',
    s2Title: 'Deep Tide',
    s1New: 'First Light is here. Play to earn season rewards.',
    s2New: 'Deep Tide is here. Play to earn season rewards.',
    s1Ended: 'Season ended on 2027-02-02. Claim your earned rewards.',
    s1Grace: 'Unclaimed rewards can be claimed until 2027-02-09.',
    closed: 'The claim window is closed.',
  },
  zh: {
    s1Title: '霓虹初光',
    s2Title: '霓虹潮汐',
    s1New: '霓虹初光 已开始。游玩即可获得赛季奖励。',
    s2New: '霓虹潮汐 已开始。游玩即可获得赛季奖励。',
    s1Ended: '赛季已于 2027-02-02 结束。请领取已获得的奖励。',
    s1Grace: '未领取的奖励可在 2027-02-09 前领取。',
    closed: '领取时间已结束。',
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
  await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'menu', { timeout: 15000 });
  return { context, page };
}

async function setNow(page, value) {
  await page.evaluate((v) => window.__neonDodge.debugSetNow(v), value);
}

async function openSeason(page) {
  await page.locator('#btn-season').click();
  await page.waitForFunction(() => document.getElementById('screen-season')?.classList.contains('show'), { timeout: 6000 });
  // Let the 0.4s card-in animation finish before measuring sizes.
  await page.waitForTimeout(900);
}

async function readSeason(page) {
  return page.evaluate(() => {
    const R = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; };
    const save = window.__neonDodge.debugState().save;
    const card = document.querySelector('#screen-season .card');
    const scroll = document.getElementById('season-scroll');
    const t = (id) => (document.getElementById(id)?.textContent || '').trim();
    const hidden = (id) => !!document.getElementById(id)?.hidden;
    const rows = (list) => [...document.querySelectorAll(`${list} .season-tier`)].map((li) => {
      const b = li.querySelector('button.season-claim');
      return {
        tier: li.dataset.tier,
        h: li.getBoundingClientRect().height,
        btnH: b?.getBoundingClientRect().height || 0,
        disabled: b?.disabled,
        text: (b?.textContent || '').trim(),
        scrollX: li.scrollWidth - li.clientWidth,
        right: li.getBoundingClientRect().right,
      };
    });
    return {
      vw: innerWidth, vh: innerHeight, docSW: document.documentElement.scrollWidth,
      card: R(card), scroll: R(scroll), scrollX: scroll.scrollWidth - scroll.clientWidth,
      titleEn: t('season-name-en'), titleZh: t('season-name-zh'),
      dayEn: t('season-day-en'), dayZh: t('season-day-zh'),
      newEn: t('season-new-en'), newZh: t('season-new-zh'),
      endedHidden: hidden('season-ended'), closedHidden: hidden('season-closed'), graceHidden: hidden('season-grace'),
      endedEn: t('season-ended-en'), endedZh: t('season-ended-zh'),
      graceEn: t('season-grace-line-en'), graceZh: t('season-grace-line-zh'),
      closedEn: t('season-closed-en'), closedZh: t('season-closed-zh'),
      pointsEn: t('season-points-en'),
      mainRows: rows('#season-list'),
      graceRows: rows('#season-grace-list'),
      sparks: save.sparks,
      seasonState: save.season,
      badges: save.badges,
      map: JSON.parse(localStorage.getItem('nd.st.seasonClaims') || '{}'),
      seasonsKey: localStorage.getItem('nd.st.seasons'),
      bestKey: localStorage.getItem('nd.st.seasonBest'),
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
  // Main check: every viewport x language.
  for (const vp of VIEWPORTS) {
    for (const lang of LANGS) {
      const scope = `${vp.name}-${lang}`;
      const tx = TEXT[lang];
      const { context, page } = await openApp(vp, lang, seed({ id: 1, points: 700, best: 700, claimed: [50], rollover: null }, 100));
      await setNow(page, MID_S1);
      await openSeason(page);
      let m = await readSeason(page);

      // Season 1 screen, title, new line, static tiers and calm layout.
      ok(m.titleEn === 'Season 1 · First Light', `${scope}: EN S1 title (${m.titleEn})`);
      ok(m.titleZh === '第 1 赛季 · 霓虹初光', `${scope}: zh S1 title (${m.titleZh})`);
      ok(m.dayEn.includes('2027-02-02') && m.dayZh.includes('2027-02-02'), `${scope}: S1 end date 2027-02-02 shown`);
      ok(m.dayEn.includes('Day 16 of 28') && m.dayZh.includes('第 16 天'), `${scope}: S1 day count shown`);
      ok(m.newEn === TEXT.en.s1New && m.newZh === TEXT.zh.s1New, `${scope}: S1 new-season copy`);
      ok(m.titleEn.includes('First Light') && m.titleZh.includes('霓虹初光'), `${scope}: S1 title text`);
      ok(m.endedHidden && m.closedHidden && m.graceHidden, `${scope}: ended/closed/grace hidden in active S1`);
      ok(m.mainRows.length === 6 && m.mainRows.every((r) => r.btnH >= 44), `${scope}: six S1 tiers with >=44px buttons (${m.mainRows.map((r) => r.btnH).join(',')}; rows=${m.mainRows.map((r) => r.h).join(',')})`);
      ok(m.mainRows.every((r) => r.scrollX <= 1 && r.right <= vp.width + 0.5), `${scope}: S1 rows fit width`);
      checkLayout(m, vp, scope);

      // Claim S1 tier 150, reload, and make sure the same tier cannot pay twice.
      const row150 = m.mainRows.find((r) => r.tier === '150');
      ok(row150 && row150.disabled === false, `${scope}: S1 tier 150 claimable before tap`);
      await page.locator('#season-list .season-tier[data-tier="150"] button.season-claim').click();
      await page.waitForFunction(() => window.__neonDodge.debugState().save.sparks === 160, { timeout: 4000 });
      m = await readSeason(page);
      ok(m.sparks === 160, `${scope}: S1 tier 150 paid +60 once (sparks=${m.sparks})`);
      ok(m.mainRows.find((r) => r.tier === '150').disabled === true, `${scope}: S1 tier 150 disabled after claim`);

      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'menu', { timeout: 15000 });
      await setNow(page, MID_S1);
      await openSeason(page);
      m = await readSeason(page);
      ok(m.sparks === 160, `${scope}: S1 balance kept after reload`);
      ok(m.mainRows.find((r) => r.tier === '150').disabled === true, `${scope}: S1 tier 150 still disabled after reload`);
      await page.locator('#season-list .season-tier[data-tier="150"] button.season-claim').evaluate((b) => b.click());
      await page.waitForTimeout(100);
      m = await readSeason(page);
      ok(m.sparks === 160, `${scope}: S1 tier 150 does not pay twice after reload`);

      // Boundary: first open of S2 resets the S2 track, shows grace for S1, keeps S1 rewards claimable.
      await setNow(page, S2_START);
      await page.waitForFunction(() => document.getElementById('season-name-en')?.textContent?.includes('Deep Tide'), { timeout: 4000 });
      m = await readSeason(page);
      ok(m.titleEn === 'Season 2 · Deep Tide', `${scope}: EN S2 title at boundary (${m.titleEn})`);
      ok(m.titleZh === '第 2 赛季 · 霓虹潮汐', `${scope}: zh S2 title at boundary (${m.titleZh})`);
      ok(m.titleEn.includes('Deep Tide') && m.titleZh.includes('霓虹潮汐'), `${scope}: S2 title text`);
      ok(m.newEn === TEXT.en.s2New && m.newZh === TEXT.zh.s2New, `${scope}: S2 new-season copy`);
      ok(m.seasonState.id === 2 && m.seasonState.points === 0 && m.seasonState.claimed.length === 0, `${scope}: S2 state starts fresh (${JSON.stringify(m.seasonState)})`);
      ok(m.pointsEn === 'Season points: 0', `${scope}: S2 track shows 0 points`);
      ok(m.mainRows.length === 6 && m.mainRows.every((r) => r.disabled === true), `${scope}: six S2 tiers all locked at 0 points`);
      ok(m.seasonsKey === '0' && m.bestKey === '0', `${scope}: seasons and seasonBest reset to 0 (${m.seasonsKey}/${m.bestKey})`);
      ok(m.endedHidden === false && m.closedHidden === true && m.graceHidden === false, `${scope}: S1 grace block visible, closed hidden`);
      ok(m.endedEn === TEXT.en.s1Ended && m.endedZh === TEXT.zh.s1Ended, `${scope}: S1 ended copy`);
      ok(m.graceEn === TEXT.en.s1Grace && m.graceZh === TEXT.zh.s1Grace, `${scope}: S1 grace copy`);
      ok(m.graceRows.length === 4, `${scope}: S1 grace shows 4 reached tiers (${m.graceRows.length})`);
      ok(m.graceRows.find((r) => r.tier === '50')?.disabled === true && m.graceRows.find((r) => r.tier === '150')?.disabled === true, `${scope}: claimed S1 tiers stay claimed in grace`);
      ok(m.graceRows.find((r) => r.tier === '300')?.disabled === false && m.graceRows.find((r) => r.tier === '600')?.disabled === false, `${scope}: unclaimed S1 tiers claimable in grace`);
      ok(m.map['1'] && m.map['1'].points === 700 && JSON.stringify(m.map['1'].claimed) === JSON.stringify([50, 150]), `${scope}: S1 claim map kept with claims (${JSON.stringify(m.map)})`);
      ok(m.map['2'] && m.map['2'].points === 0 && m.map['2'].claimed.length === 0, `${scope}: new S2 claim map starts empty`);
      ok(m.graceRows.every((r) => r.btnH >= 44 && r.right <= vp.width + 0.5 && r.scrollX <= 1), `${scope}: grace rows fit width with >=44px buttons (${m.graceRows.map((r) => `${r.btnH}/${r.right}/${r.scrollX}`).join(';')})`);
      checkLayout(m, vp, scope);

      // Claim one S1 grace tier, then clock back to January: reward stays claimed, no second claim.
      await page.locator('#season-grace-list .season-tier[data-tier="300"] button.season-claim').click();
      await page.waitForFunction(() => window.__neonDodge.debugState().save.sparks === 260, { timeout: 4000 });
      m = await readSeason(page);
      ok(m.sparks === 260, `${scope}: S1 grace tier 300 paid +100 (sparks=${m.sparks})`);
      ok(m.graceRows.find((r) => r.tier === '300')?.disabled === true, `${scope}: grace tier 300 disabled after claim`);
      ok(m.seasonState.id === 2 && m.seasonState.points === 0, `${scope}: grace claim leaves S2 track untouched`);
      ok(JSON.stringify(m.map['1'].claimed) === JSON.stringify([50, 150, 300]), `${scope}: S1 map records grace claim`);

      await setNow(page, MID_S1);
      await page.waitForTimeout(150);
      m = await readSeason(page);
      ok(m.titleEn.includes('Deep Tide') && m.titleZh.includes('霓虹潮汐'), `${scope}: clock back to January keeps S2 track shown`);
      ok(m.sparks === 260, `${scope}: clock back keeps balance`);
      ok(m.graceRows.find((r) => r.tier === '300')?.disabled === true, `${scope}: clock back keeps grace tier 300 claimed`);
      ok(JSON.stringify(m.map['1'].claimed) === JSON.stringify([50, 150, 300]), `${scope}: clock back keeps S1 claim map`);
      await page.locator('#season-grace-list .season-tier[data-tier="300"] button.season-claim').evaluate((b) => b.click());
      await page.waitForTimeout(100);
      m = await readSeason(page);
      ok(m.sparks === 260, `${scope}: clock back pays no second claim`);

      // Grace expiry: unclaimed rewards gone, closed copy shown.
      await setNow(page, S1_GRACE_END);
      await page.waitForFunction(() => document.getElementById('season-closed')?.hidden === false, { timeout: 4000 });
      m = await readSeason(page);
      ok(m.endedHidden === true && m.graceHidden === true && m.closedHidden === false, `${scope}: grace expired, closed block visible`);
      ok(m.closedEn === TEXT.en.closed && m.closedZh === TEXT.zh.closed, `${scope}: closed copy`);
      ok(m.graceRows.length === 0, `${scope}: no grace rows after expiry`);
      ok(m.map['1'] === undefined && m.map['2'] && m.map['2'].points === 0, `${scope}: S1 claim map removed after grace`);
      ok(m.seasonState.id === 2 && m.sparks === 260, `${scope}: S2 state and SPARKS kept after grace expiry`);
      checkLayout(m, vp, scope);

      console.log(`PASS ${scope}: S1/S2/grace/closed copy and layout; sparks=${m.sparks}`);
      await context.close();
    }
  }

  // No double claim of Season 2 tier 6 (badge) after reload, at 343 px EN.
  {
    const vp = VIEWPORTS[0];
    const scope = '343x640-en-tier6';
    const { context, page } = await openApp(
      vp,
      'en',
      seed({ id: 2, points: 1600, best: 1600, claimed: [50, 150, 300, 600, 1000], rollover: null }, 100),
    );
    await setNow(page, MID_S2);
    await openSeason(page);
    let m = await readSeason(page);
    ok(m.titleEn === 'Season 2 · Deep Tide', `${scope}: S2 screen shown`);
    const tier6 = m.mainRows.find((r) => r.tier === '1600');
    ok(tier6 && tier6.disabled === false, `${scope}: S2 tier 1600 claimable`);
    await page.locator('#season-list .season-tier[data-tier="1600"] button.season-claim').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().save.sparks === 430, { timeout: 4000 });
    m = await readSeason(page);
    ok(m.sparks === 430, `${scope}: tier 6 paid +330 once`);
    ok(m.badges.filter((b) => b?.id === 'season2_deep_tide').length === 1, `${scope}: free Season 2 badge recorded once`);
    ok(m.mainRows.find((r) => r.tier === '1600')?.disabled === true, `${scope}: tier 6 disabled after claim`);
    ok(JSON.stringify(m.map['2']?.claimed) === JSON.stringify([50, 150, 300, 600, 1000, 1600]), `${scope}: S2 map records tier 6`);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'menu', { timeout: 15000 });
    await setNow(page, MID_S2);
    await openSeason(page);
    m = await readSeason(page);
    ok(m.sparks === 430, `${scope}: reload keeps SPARKS at 430`);
    ok(m.badges.filter((b) => b?.id === 'season2_deep_tide').length === 1, `${scope}: badge kept once after reload`);
    ok(m.mainRows.find((r) => r.tier === '1600')?.disabled === true, `${scope}: tier 6 still disabled after reload`);
    await page.locator('#season-list .season-tier[data-tier="1600"] button.season-claim').evaluate((b) => b.click());
    await page.waitForTimeout(120);
    m = await readSeason(page);
    ok(m.sparks === 430, `${scope}: reload + retry does not pay tier 6 twice`);
    ok(m.badges.filter((b) => b?.id === 'season2_deep_tide').length === 1, `${scope}: badge is not duplicated on retry`);
    checkLayout(m, vp, scope);
    console.log(`PASS ${scope}: tier 6 badge once; sparks=${m.sparks}`);
    await context.close();
  }

  console.log(`\nSEASON ROLLOVER BROWSER TEST: PASS (${checks} assertions)`);
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
