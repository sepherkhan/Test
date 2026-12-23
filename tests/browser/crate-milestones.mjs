#!/usr/bin/env node
/**
 * Browser check for Pass E CRATE MILESTONES at 343 px and 1024 px, EN + zh-Hans.
 * Run after `npm run build`: node tests/browser/crate-milestones.mjs
 * Starts the local Vite dev server (?debug) and verifies zero API/network calls.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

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
    const conf = path.join(os.tmpdir(), 'neon-fonts-crate-milestones.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-crate-milestones');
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

// Load the live crate rosters through esbuild so the check uses the real 10-skin lists.
const tempDir = await mkdtemp(path.join(os.tmpdir(), 'neon-crate-milestones-browser-'));
const skinsOut = path.join(tempDir, 'skins.mjs');
await build({
  entryPoints: [path.join(ROOT, 'src/game/skins.ts')],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  target: 'es2020',
  outfile: skinsOut,
  logLevel: 'silent',
});
const skinsMod = await import(pathToFileURL(skinsOut).href);
const STARTER = skinsMod.STARTER_SKIN_ID;
const animalSkins = skinsMod.crateSkins('animal').map((s) => s.id);
const musicSkins = skinsMod.crateSkins('music').map((s) => s.id);
if (animalSkins.length !== 10 || musicSkins.length !== 10) throw new Error('expected 10 skins per crate');

const PORT = Number(process.env.CRATE_MILESTONES_PORT || 3198);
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

const NOW = Date.UTC(2026, 11, 17, 10, 0, 0);
function seedSave({ owned, sparks = 500, reduceMotion = false, calmPlay = false }) {
  return {
    v: 1,
    best: 12345,
    sparks,
    sparksAt: NOW,
    owned,
    skin: STARTER,
    skinAt: NOW,
    theme: 'midnight',
    themeAt: NOW,
    daily: [],
    dailyHub: {
      claims: [],
      streak: 0,
      lastStreakDate: '',
      activity: { level: '', crate: '', quick: '' },
    },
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
    calmPlay,
    calmPlayAt: NOW,
    haptics: false,
    hapticsAt: NOW,
    premiumPity: 0,
    premiumPityAt: NOW,
    onboarded: true,
    onboardedAt: NOW,
    badges: [],
    stats: { runs: 12, streak: 3, bestStreak: 4, lastPlayDate: '2026-12-17', matches: 2, wins: 1, sparksEarned: 500 },
    badgeMigration: 1,
    updatedAt: NOW,
  };
}

const initScript = ({ lang, save, calmPlay = false }) => `(() => { try {
  localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
  localStorage.setItem('neonDodge.username', 'LiveQA717');
  if (${calmPlay ? 'true' : 'false'}) localStorage.setItem('nd.calmPlay', 'true');
  else localStorage.removeItem('nd.calmPlay');
  // Seed once per context; reloads keep the saved balance, ownership and paid milestones.
  if (!localStorage.getItem('neonDodge.save')) {
    const s = ${JSON.stringify(save)};
    localStorage.setItem('neonDodge.save', JSON.stringify(s));
    localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
    localStorage.removeItem('neonDodge.leaderboard');
    localStorage.removeItem('neonDodge.blockedNames');
    localStorage.removeItem('nd.st.cratePaid');
    localStorage.removeItem('nd.st.cratePaidMigrated');
    localStorage.setItem('nd.newsSeen', 'passD-1');
  }
} catch (e) {} })();`;

const EXPECT = {
  en: {
    header0: 'Milestones 0/41',
    header1: 'Milestones 1/41',
    header2: 'Milestones 2/41',
    claim: 'CLAIM 40',
    claimed: 'Claimed',
    crateAll: 'All crates',
  },
  zh: {
    header0: '里程碑 0/41',
    header1: '里程碑 1/41',
    header2: '里程碑 2/41',
    claim: '领取 40',
    claimed: '已领取',
    crateAll: '全部宝箱',
  },
};

let checks = 0;
let failed = 0;
function ok(cond, msg) {
  checks++;
  if (cond) return;
  failed++;
  console.error(`FAIL: ${msg}`);
}

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });

async function openApp({ width, height, lang, save, calmPlay = false }) {
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile: width < 600,
    hasTouch: width < 600,
    deviceScaleFactor: 1,
  });
  await context.addInitScript(initScript({ lang, save, calmPlay }));
  const stats = { apiCalls: 0, external: 0, errors: [] };
  await context.route('**/api/**', async (route) => {
    stats.apiCalls++;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
  });
  context.on('request', (req) => {
    const url = req.url();
    if (!url.startsWith(base) && !url.startsWith('data:') && !url.startsWith('blob:') && !url.startsWith('ws:')) stats.external++;
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  page.on('pageerror', (err) => stats.errors.push(String(err && err.message ? err.message : err)));
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15_000,
  });
  return { context, page, stats };
}

async function openCollection(page) {
  await page.locator('#btn-collection').click();
  await page.waitForFunction(
    () =>
      document.getElementById('app')?.dataset.state === 'collection' &&
      document.querySelectorAll('#collection-crate-tiles .col-crate-tile').length === 41,
    { timeout: 8_000 },
  );
}

async function collectionSnapshot(page) {
  return page.evaluate(() => {
    const grid = document.getElementById('collection-crate-tiles');
    const animal = document.querySelector('.col-crate-tile[data-crate="animal"]');
    const music = document.querySelector('.col-crate-tile[data-crate="music"]');
    const rectOf = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    };
    const claimOf = (tile) => {
      const claim = tile?.querySelector('.col-crate-claim');
      if (!claim) return null;
      const cs = getComputedStyle(claim);
      return {
        hidden: claim.hidden,
        disabled: claim.disabled,
        text: claim.textContent,
        rect: rectOf(claim),
        bg: cs.backgroundColor,
        border: cs.borderTopColor,
        color: cs.color,
        animation: cs.animationName,
        transition: cs.transitionDuration,
      };
    };
    const gridStyle = grid ? getComputedStyle(grid) : null;
    return {
      tiles: document.querySelectorAll('#collection-crate-tiles .col-crate-tile').length,
      columns: gridStyle ? gridStyle.gridTemplateColumns.split(/\s+/).filter(Boolean).length : 0,
      header: document.getElementById('collection-milestones')?.textContent ?? '',
      animalProgress: animal?.querySelector('.col-crate-tile__progress')?.textContent ?? '',
      animalTile: rectOf(animal),
      animalClaim: claimOf(animal),
      musicTile: rectOf(music),
      musicClaim: claimOf(music),
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
      calmClass: document.getElementById('screen-collection')?.classList.contains('is-calm-play') ?? false,
      reduceClass: document.getElementById('screen-collection')?.classList.contains('is-reduce-motion') ?? false,
      animatedInCollection: Array.from(document.querySelectorAll('#screen-collection, #screen-collection *')).filter((el) => {
        if (el.closest('[hidden]')) return false;
        const cs = getComputedStyle(el);
        if (cs.visibility === 'hidden' || cs.display === 'none') return false;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return false;
        return cs.animationName && cs.animationName !== 'none';
      }).length,
      confettiInCollection: document.querySelectorAll('#screen-collection .confetti, #screen-collection .particle, #screen-collection .collection-detail__particle').length,
    };
  });
}

async function debugInfo(page) {
  return page.evaluate(() => {
    const d = window.__neonDodge.debugState();
    return {
      screen: d.screen,
      coins: d.coins,
      milestones: d.collection.milestones,
      milestonePaid: d.collection.milestonePaid,
      crateTiles: d.collection.crateTiles,
      saveSparks: d.save.sparks,
    };
  });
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

try {
  const VIEWPORTS = [
    { name: '343', width: 343, height: 720, expectedCols: 2 },
    { name: '1024', width: 1024, height: 768, expectedCols: 4 },
  ];

  for (const vp of VIEWPORTS) {
    for (const lang of ['en', 'zh']) {
      const scope = `${vp.name}-${lang}`;
      const exp = EXPECT[lang];
      const baseline = { coins: 0 };

      // ---- Scenario 1: 9/10 -> complete in-session -> claim 40 once -> reload Claimed ----
      {
        const seedOwned = [STARTER, ...animalSkins.slice(0, 9)];
        const fullOwned = [STARTER, ...animalSkins];
        const { context, page, stats } = await openApp({
          width: vp.width,
          height: vp.height,
          lang,
          save: seedSave({ owned: seedOwned, sparks: 500 }),
        });
        try {
          await openCollection(page);
          let snap = await collectionSnapshot(page);
          ok(snap.tiles === 41, `${scope}: 41 crate tiles (${snap.tiles})`);
          ok(snap.columns === vp.expectedCols, `${scope}: ${vp.expectedCols} tiles per row (${snap.columns})`);
          ok(snap.header === exp.header0, `${scope}: initial header ${exp.header0} (${snap.header})`);
          ok(snap.animalProgress === '9/10', `${scope}: animal progress 9/10 (${snap.animalProgress})`);
          ok(snap.animalClaim && snap.animalClaim.hidden === true, `${scope}: no claim chip before 10/10`);
          ok(!snap.overflowX, `${scope}: no horizontal overflow`);
          let info = await debugInfo(page);
          baseline.coins = info.coins;
          ok(info.coins > 0 && info.milestones === 0 && info.milestonePaid === 0, `${scope}: start state 0 milestones (${info.milestones})`);

          // Completing the crate in-session keeps the ready claim visible (no auto-claim).
          await page.evaluate((owned) => window.__neonDodge.debugMergeSave({ owned }), fullOwned);
          await page.waitForFunction(
            (expected) => document.getElementById('collection-milestones')?.textContent === expected,
            exp.header1,
            { timeout: 5_000 },
          );
          snap = await collectionSnapshot(page);
          ok(snap.header === exp.header1, `${scope}: completion header ${exp.header1} (${snap.header})`);
          ok(snap.animalProgress === '10/10', `${scope}: animal progress 10/10 (${snap.animalProgress})`);
          ok(snap.animalClaim && snap.animalClaim.hidden === false, `${scope}: claim chip appears at 10/10`);
          ok(snap.animalClaim?.text === exp.claim, `${scope}: claim chip text ${exp.claim} (${snap.animalClaim?.text})`);
          ok(snap.animalClaim?.disabled === false, `${scope}: claim chip enabled`);
          ok(Math.abs((snap.animalClaim?.rect?.height ?? 0) - 48) <= 0.6, `${scope}: claim chip 48 px high (${snap.animalClaim?.rect?.height})`);
          const tileW = snap.animalTile?.width ?? 0;
          const chipW = snap.animalClaim?.rect?.width ?? 0;
          ok(chipW >= tileW * 0.8, `${scope}: claim chip spans tile (${chipW.toFixed(1)} of ${tileW.toFixed(1)})`);
          ok(!isReddish(snap.animalClaim?.bg) && !isReddish(snap.animalClaim?.border), `${scope}: claim chip uses no red`);
          info = await debugInfo(page);
          ok(info.coins === baseline.coins, `${scope}: completing alone pays nothing (${info.coins} vs ${baseline.coins})`);
          const paidBefore = await page.evaluate(() => localStorage.getItem('nd.st.cratePaid'));
          ok(paidBefore === null, `${scope}: no paid marker before claim (${paidBefore})`);

          // Claim once: +40 SPARKS, stored paid id, Claimed.
          await page.locator('.col-crate-tile[data-crate="animal"] .col-crate-claim').click();
          await page.waitForFunction(
            (expected) => document.querySelector('.col-crate-tile[data-crate="animal"] .col-crate-claim')?.textContent === expected,
            exp.claimed,
            { timeout: 5_000 },
          );
          snap = await collectionSnapshot(page);
          info = await debugInfo(page);
          const paidCoins = baseline.coins + 40;
          ok(info.coins === paidCoins && info.saveSparks === paidCoins, `${scope}: claim pays 40 once (${info.coins} vs ${paidCoins})`);
          ok(snap.animalClaim?.text === exp.claimed, `${scope}: claim chip shows ${exp.claimed} (${snap.animalClaim?.text})`);
          ok(snap.animalClaim?.disabled === false, `${scope}: claimed chip stays tappable`);
          ok(snap.header === exp.header1, `${scope}: header stays ${exp.header1} after claim (${snap.header})`);
          const paidJson = await page.evaluate(() => JSON.parse(localStorage.getItem('nd.st.cratePaid') || 'null'));
          ok(Array.isArray(paidJson) && paidJson.length === 1 && paidJson[0] === 'animal', `${scope}: nd.st.cratePaid stores animal once (${JSON.stringify(paidJson)})`);
          const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('neonDodge.save') || '{}'));
          ok(saved.sparks === paidCoins, `${scope}: save stores claimed SPARKS (${saved.sparks} vs ${paidCoins})`);

          // Tap the Claimed chip again = +0 and no handler call.
          await page.locator('.col-crate-tile[data-crate="animal"] .col-crate-claim').click();
          await page.waitForTimeout(160);
          info = await debugInfo(page);
          const paidAfterAgain = await page.evaluate(() => JSON.parse(localStorage.getItem('nd.st.cratePaid') || '[]'));
          snap = await collectionSnapshot(page);
          ok(info.coins === paidCoins && paidAfterAgain.length === 1, `${scope}: second tap pays 0 (${info.coins})`);
          ok(snap.animalClaim?.text === exp.claimed, `${scope}: second tap keeps ${exp.claimed} (${snap.animalClaim?.text})`);

          // Reload keeps Claimed and the balance.
          await page.reload({ waitUntil: 'domcontentloaded' });
          await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', { timeout: 15_000 });
          await openCollection(page);
          snap = await collectionSnapshot(page);
          info = await debugInfo(page);
          ok(snap.animalClaim?.text === exp.claimed && snap.animalClaim?.disabled === false, `${scope}: reload keeps ${exp.claimed}`);
          ok(snap.header === exp.header1, `${scope}: reload header ${exp.header1} (${snap.header})`);
          ok(info.coins === paidCoins && info.milestonePaid === 1, `${scope}: reload keeps claimed SPARKS and paid set (${info.coins})`);
          ok(!snap.overflowX && snap.columns === vp.expectedCols, `${scope}: reload layout still ${vp.expectedCols} columns`);
          ok(stats.apiCalls === 0, `${scope}: 0 API calls (${stats.apiCalls})`);
          ok(stats.external === 0, `${scope}: 0 external requests (${stats.external})`);
          ok(stats.errors.length === 0, `${scope}: no page errors (${stats.errors.join('; ')})`);
        } finally {
          await context.close();
        }
      }

      // ---- Scenario 2: old save with full crate -> paid on load +0, Claimed; later crate pays once ----
      {
        const fullAnimal = [STARTER, ...animalSkins];
        const withMusic = [...fullAnimal, ...musicSkins];
        const { context, page, stats } = await openApp({
          width: vp.width,
          height: vp.height,
          lang,
          save: seedSave({ owned: fullAnimal, sparks: 500 }),
        });
        try {
          await openCollection(page);
          let snap = await collectionSnapshot(page);
          let info = await debugInfo(page);
          ok(snap.header === exp.header1, `${scope}: old save header ${exp.header1} (${snap.header})`);
          ok(snap.animalClaim?.hidden === false && snap.animalClaim?.text === exp.claimed, `${scope}: old save shows ${exp.claimed} (${snap.animalClaim?.text})`);
          ok(snap.animalClaim?.disabled === false, `${scope}: old save Claimed chip stays tappable`);
          ok(info.coins === baseline.coins && info.milestonePaid === 1, `${scope}: old save migration +0 SPARKS (${info.coins} vs ${baseline.coins})`);
          const paidOld = await page.evaluate(() => JSON.parse(localStorage.getItem('nd.st.cratePaid') || 'null'));
          ok(Array.isArray(paidOld) && paidOld.length === 1 && paidOld[0] === 'animal', `${scope}: old save marked animal paid (${JSON.stringify(paidOld)})`);
          const marker = await page.evaluate(() => localStorage.getItem('nd.st.cratePaidMigrated'));
          ok(marker === '1', `${scope}: migration marker written (${marker})`);

          // A crate completed later (music) is ready, not auto-paid.
          await page.evaluate((owned) => window.__neonDodge.debugMergeSave({ owned }), withMusic);
          await page.waitForFunction(
            (expected) => document.getElementById('collection-milestones')?.textContent === expected,
            exp.header2,
            { timeout: 5_000 },
          );
          snap = await collectionSnapshot(page);
          ok(snap.header === exp.header2, `${scope}: later completion header ${exp.header2} (${snap.header})`);
          ok(snap.musicClaim?.hidden === false && snap.musicClaim?.text === exp.claim, `${scope}: later crate keeps ready ${exp.claim} (${snap.musicClaim?.text})`);
          ok(snap.animalClaim?.text === exp.claimed, `${scope}: old paid crate stays ${exp.claimed}`);
          info = await debugInfo(page);
          ok(info.coins === baseline.coins, `${scope}: later completion pays nothing automatically (${info.coins})`);

          await page.locator('.col-crate-tile[data-crate="music"] .col-crate-claim').click();
          await page.waitForFunction(
            (expected) => document.querySelector('.col-crate-tile[data-crate="music"] .col-crate-claim')?.textContent === expected,
            exp.claimed,
            { timeout: 5_000 },
          );
          info = await debugInfo(page);
          const paidTwo = await page.evaluate(() => JSON.parse(localStorage.getItem('nd.st.cratePaid') || '[]'));
          ok(info.coins === baseline.coins + 40, `${scope}: later crate pays 40 once (${info.coins})`);
          ok(paidTwo.includes('animal') && paidTwo.includes('music') && paidTwo.length === 2, `${scope}: paid ids include animal + music (${JSON.stringify(paidTwo)})`);
          ok(stats.apiCalls === 0 && stats.external === 0, `${scope}: old save 0 network calls (api=${stats.apiCalls}, ext=${stats.external})`);
          ok(stats.errors.length === 0, `${scope}: old save no page errors (${stats.errors.join('; ')})`);
        } finally {
          await context.close();
        }
      }

      // ---- Scenario 3: Calm Play + Reduce Motion: static, no red, no confetti, claim still works ----
      {
        const seedOwned = [STARTER, ...animalSkins.slice(0, 9)];
        const fullOwned = [STARTER, ...animalSkins];
        const { context, page, stats } = await openApp({
          width: vp.width,
          height: vp.height,
          lang,
          calmPlay: true,
          save: seedSave({ owned: seedOwned, sparks: 500, reduceMotion: true, calmPlay: true }),
        });
        try {
          await openCollection(page);
          await page.evaluate((owned) => window.__neonDodge.debugMergeSave({ owned }), fullOwned);
          await page.waitForFunction(
            (expected) => document.getElementById('collection-milestones')?.textContent === expected,
            exp.header1,
            { timeout: 5_000 },
          );
          const snap = await collectionSnapshot(page);
          ok(snap.calmClass && snap.reduceClass, `${scope}: Calm Play + Reduce Motion active (calm=${snap.calmClass}, reduce=${snap.reduceClass})`);
          ok(snap.animalClaim?.hidden === false && snap.animalClaim?.text === exp.claim, `${scope}: calm claim chip visible`);
          ok(snap.animalClaim?.animation === 'none', `${scope}: calm chip has no animation (${snap.animalClaim?.animation})`);
          ok((snap.animalClaim?.transition || '').split(',').every((v) => v.trim() === '0s'), `${scope}: calm chip has no transition (${snap.animalClaim?.transition})`);
          ok(snap.animatedInCollection === 0, `${scope}: no animated elements in collection (${snap.animatedInCollection})`);
          ok(snap.confettiInCollection === 0, `${scope}: no confetti or particles in collection (${snap.confettiInCollection})`);
          ok(!isReddish(snap.animalClaim?.bg) && !isReddish(snap.animalClaim?.border) && !isReddish(snap.animalClaim?.color), `${scope}: calm chip has no red`);
          ok(Math.abs((snap.animalClaim?.rect?.height ?? 0) - 48) <= 0.6, `${scope}: calm chip 48 px high (${snap.animalClaim?.rect?.height})`);
          await page.locator('.col-crate-tile[data-crate="animal"] .col-crate-claim').click();
          await page.waitForFunction(
            (expected) => document.querySelector('.col-crate-tile[data-crate="animal"] .col-crate-claim')?.textContent === expected,
            exp.claimed,
            { timeout: 5_000 },
          );
          const info = await debugInfo(page);
          ok(info.coins === baseline.coins + 40, `${scope}: calm claim still pays 40 (${info.coins})`);
          ok(stats.apiCalls === 0 && stats.external === 0, `${scope}: calm 0 network calls`);
          ok(stats.errors.length === 0, `${scope}: calm no page errors (${stats.errors.join('; ')})`);
        } finally {
          await context.close();
        }
      }
    }
  }

  console.log(`crate-milestones browser checks: ${checks - failed}/${checks} passed`);
  if (failed > 0) process.exitCode = 1;
} finally {
  await browser.close();
  server.kill('SIGTERM');
  await rm(tempDir, { recursive: true, force: true });
}
