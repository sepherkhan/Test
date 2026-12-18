#!/usr/bin/env node
/**
 * Browser check for PASS L item 5 WEEKLY MISSION CHAIN at 343 px and 1024 px,
 * EN + zh-Hans, Reduce Motion and Calm Play. Run after `npm run build`:
 * node tests/browser/weekly-mission-chain.mjs
 * Starts a local Vite dev server (?debug) on a free port and mocks all /api/** requests.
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-weekly-mission-chain.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-weekly-mission-chain');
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

const DAY = '2026-12-17';
const NEXT_WEEK = '2026-12-24';
const W1 = '2026-12-14';
const W2 = '2026-12-21';
const NOW = Date.UTC(2026, 11, 17, 10, 0, 0);
const SEED = {
  v: 3,
  best: 12345,
  sparks: 5000,
  sparksAt: NOW,
  owned: ['ship-starhopper'],
  skin: 'ship-starhopper',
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
};

const initScript = (lang, overrides = {}) => `(() => { try {
  localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
  localStorage.setItem('neonDodge.username', 'MissionQA717');
  const s = { ...${JSON.stringify(SEED)}, ...${JSON.stringify(overrides)} };
  localStorage.setItem('neonDodge.save', JSON.stringify(s));
  localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
  localStorage.removeItem('neonDodge.leaderboard');
  localStorage.removeItem('neonDodge.blockedNames');
  localStorage.removeItem('nd.dcday');
  localStorage.removeItem('nd.dcbest');
  localStorage.removeItem('nd.weeklyGoalRuns');
  localStorage.removeItem('nd.wmweek');
  localStorage.removeItem('nd.wmprog');
  localStorage.removeItem('nd.wmclaim');
  localStorage.setItem('nd.newsSeen', 'passD-1');
  localStorage.setItem('nd.tutDone', 'true');
  localStorage.setItem('nd.tour.done', '1');
  ${overrides.calmPlay ? "localStorage.setItem('nd.calmPlay', 'true');" : "localStorage.removeItem('nd.calmPlay');"}
} catch (e) {} })();`;

const COPY = {
  en: {
    title: 'Weekly Missions',
    missions: ['Clear 5 levels this week.', 'Earn 15 stars this week.', 'Play 3 Daily Challenge runs this week.'],
    claim: 'Claim 20 SPARKS',
    claimed: 'Claimed',
    progress: ['0/5', '0/15', '0/3'],
  },
  zh: {
    title: '每周任务',
    missions: ['本周通关 5 个关卡', '本周获得 15 颗星星', '本周游玩 3 次每日挑战'],
    claim: '领取 20 火花',
    claimed: '已领取',
    progress: ['0/5', '0/15', '0/3'],
  },
};

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let checks = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  checks++;
}
function eq(actual, expected, msg) {
  assert.equal(actual, expected, msg);
  checks++;
}

async function openApp(browser, { width, height, lang, overrides = {} }) {
  const isMobile = width < 600;
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile,
    hasTouch: isMobile,
    deviceScaleFactor: 1,
  });
  await context.addInitScript(initScript(lang, overrides));
  const requests = [];
  await context.route('**/api/**', async (route) => {
    requests.push(`${route.request().method()} ${route.request().url()}`);
    return route.fulfill({
      status: 404,
      contentType: 'application/json',
      body: JSON.stringify({ ok: false, error: 'not_found', serverTime: Date.now() }),
    });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15_000,
  });
  return { context, page, requests };
}

async function waitState(page, screen) {
  await page.waitForFunction((s) => window.__neonDodge.debugState().screen === s, screen, { timeout: 15_000 });
}

async function openDaily(page) {
  await page.locator('#btn-daily').click();
  await waitState(page, 'daily');
  await page.waitForSelector('#weekly-missions');
}

async function freshOldSaveHub(page) {
  await page.evaluate((day) => {
    localStorage.removeItem('nd.wmweek');
    localStorage.removeItem('nd.wmprog');
    localStorage.removeItem('nd.wmclaim');
    window.__neonDodge.debugSetToday(day);
  }, DAY);
  await openDaily(page);
}

async function seedMissions(page, week, prog, claims) {
  await page.evaluate(
    ({ w, p, c }) => {
      localStorage.setItem('nd.wmweek', w);
      localStorage.setItem('nd.wmprog', JSON.stringify(p));
      if (c === null) localStorage.removeItem('nd.wmclaim');
      else localStorage.setItem('nd.wmclaim', JSON.stringify(c));
    },
    { w: week, p: prog, c: claims },
  );
}

async function closeThenOpenDaily(page) {
  await page.locator('#btn-daily-back').click();
  await waitState(page, 'menu');
  await openDaily(page);
}

async function cardMetrics(page) {
  return page.evaluate(() => {
    const card = document.getElementById('weekly-missions');
    if (!card) return null;
    const R = (el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
    };
    const visibleText = (root) => {
      const els = Array.from(root.querySelectorAll('.i18n-en, [lang="zh-CN"]'));
      const el = els.find((e) => getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0);
      return el ? (el.textContent ?? '').trim() : '';
    };
    const rows = Array.from(card.querySelectorAll('.wmission-row')).map((row) => {
      const btn = row.querySelector('button.wmission-claim');
      const cs = getComputedStyle(row);
      const bcs = getComputedStyle(btn);
      return {
        id: row.dataset.mission,
        state: row.dataset.state,
        progress: row.querySelector('.wmission-row__progress')?.textContent ?? '',
        label: visibleText(row.querySelector('.wmission-row__label')),
        rowRect: R(row),
        rowAnim: cs.animationName,
        rowTransition: cs.transitionDuration,
        btn: {
          id: btn.id,
          state: btn.dataset.state,
          week: btn.dataset.week,
          disabled: btn.disabled,
          label: visibleText(btn),
          rect: R(btn),
          anim: bcs.animationName,
          transition: bcs.transitionDuration,
        },
      };
    });
    const cs = getComputedStyle(card);
    const red = [];
    for (const el of [card, ...card.querySelectorAll('*')]) {
      const c = getComputedStyle(el);
      for (const v of [c.color, c.backgroundColor, c.borderTopColor, c.borderBottomColor, c.borderLeftColor, c.borderRightColor]) {
        const m = v.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
        if (m && Number(m[1]) > 180 && Number(m[2]) < 100 && Number(m[3]) < 100) red.push(v);
      }
    }
    const save = window.__neonDodge.debugState().save;
    return {
      vw: innerWidth,
      scrollW: document.documentElement.scrollWidth,
      cardRect: R(card),
      cardAnim: cs.animationName,
      cardTransition: cs.transitionDuration,
      title: visibleText(document.getElementById('weekly-missions-title')),
      rows,
      prevId: card.previousElementSibling?.id ?? '',
      nextId: card.nextElementSibling?.id ?? '',
      innerText: card.innerText.trim(),
      red,
      week: card.dataset.week,
      cardState: card.dataset.state,
      clockBack: card.dataset.clockBack,
      wmweek: localStorage.getItem('nd.wmweek'),
      wmprog: JSON.parse(localStorage.getItem('nd.wmprog') || 'null'),
      wmclaim: JSON.parse(localStorage.getItem('nd.wmclaim') || 'null'),
      sparks: save.sparks,
      saveVersion: save.v,
      calm: document.getElementById('app')?.dataset.calm,
      reduceMotion: document.getElementById('app')?.dataset.reduceMotion,
    };
  });
}

async function checkLayout(m, { width, lang }) {
  const c = COPY[lang];
  ok(m, `card exists at ${width}-${lang}`);
  eq(m.vw, width, `viewport ${width}`);
  ok(m.scrollW <= width + 1, `no horizontal overflow at ${width}: ${m.scrollW}`);
  eq(m.prevId, 'weekly-goal', `card follows weekly goal at ${width}-${lang}`);
  eq(m.nextId, 'daily-quests', `card sits before daily quests at ${width}-${lang}`);
  eq(m.title, c.title, `title exact at ${width}-${lang}`);
  eq(m.rows.length, 3, `three missions at ${width}-${lang}`);
  eq(m.rows.map((r) => r.id).join(','), 'clear5,star15,dc3', `mission order at ${width}-${lang}`);
  for (let i = 0; i < 3; i++) {
    eq(m.rows[i].label, c.missions[i], `mission ${i} copy at ${width}-${lang}`);
  }
  if (width === 343) {
    ok(Math.abs(m.cardRect.w - 311) <= 1, `phone card 311 px at ${width}-${lang}: ${m.cardRect.w}`);
  } else {
    ok(Math.abs(m.cardRect.w - 720) <= 1, `iPad card 720 px at ${width}-${lang}: ${m.cardRect.w}`);
  }
  ok(Math.abs(m.cardRect.x + m.cardRect.w / 2 - width / 2) <= 1.5, `card centred at ${width}-${lang}`);
  for (const row of m.rows) {
    ok(row.btn.rect.h >= 48, `touch target >= 48 high (${row.id}, ${row.btn.rect.h}) at ${width}-${lang}`);
    ok(row.btn.rect.w >= 48, `touch target >= 48 wide (${row.id}, ${row.btn.rect.w}) at ${width}-${lang}`);
    eq(row.rowAnim, 'none', `row ${row.id} no animation at ${width}-${lang}`);
    eq(row.rowTransition, '0s', `row ${row.id} no transition at ${width}-${lang}`);
    eq(row.btn.anim, 'none', `button ${row.id} no animation at ${width}-${lang}`);
    eq(row.btn.transition, '0s', `button ${row.id} no transition at ${width}-${lang}`);
  }
  eq(m.cardAnim, 'none', `card no animation at ${width}-${lang}`);
  eq(m.cardTransition, '0s', `card no transition at ${width}-${lang}`);
  eq(m.red.length, 0, `no red in card at ${width}-${lang}: ${m.red.join(', ')}`);
  ok(
    !/countdown|timer|ends in|expire|expiry|lost|loss|reset|real money|usd|\$|倒计时|剩余|结束|过期|失效|重置|充值|元/i.test(m.innerText),
    `no guilt/timer/urgency copy at ${width}-${lang}: ${m.innerText}`,
  );
}

async function runStandard(browser, width, height, lang) {
  const scope = `${width}-${lang}`;
  const { context, page, requests } = await openApp(browser, { width, height, lang });
  try {
    await freshOldSaveHub(page);
    let m = await cardMetrics(page);
    await checkLayout(m, { width, lang });
    eq(m.week, W1, `${scope}: week key W1`);
    eq(m.wmweek, W1, `${scope}: stored nd.wmweek`);
    eq(JSON.stringify(m.wmprog), JSON.stringify({ clear5: 0, star15: 0, dc3: 0 }), `${scope}: old save defaults progress 0`);
    eq(m.wmclaim, null, `${scope}: no claim id yet`);
    eq(m.saveVersion, 3, `${scope}: save version stays 3`);
    const sparks0 = m.sparks;
    for (const row of m.rows) {
      eq(row.progress, COPY[lang].progress[m.rows.indexOf(row)], `${scope}: progress ${row.id}`);
      eq(row.btn.disabled, true, `${scope}: locked button ${row.id}`);
      eq(row.btn.state, 'locked', `${scope}: locked state ${row.id}`);
      eq(row.btn.label, COPY[lang].claim, `${scope}: claim label ${row.id}`);
    }
    eq(m.sparks, sparks0, `${scope}: no sparks on open`);

    // Ready missions: each claim tap pays 20 once; not on open, not on double tap.
    await page.locator('#btn-daily-back').click();
    await waitState(page, 'menu');
    await seedMissions(page, W1, { clear5: 5, star15: 15, dc3: 3 }, []);
    await openDaily(page);
    m = await cardMetrics(page);
    await checkLayout(m, { width, lang });
    eq(m.cardState, 'claimable', `${scope}: card claimable`);
    eq(m.sparks, sparks0, `${scope}: no auto-pay on open`);
    for (const row of m.rows) {
      eq(row.progress, ['5/5', '15/15', '3/3'][m.rows.indexOf(row)], `${scope}: capped progress ${row.id}`);
      eq(row.btn.disabled, false, `${scope}: claimable button ${row.id}`);
      eq(row.btn.state, 'claimable', `${scope}: claimable state ${row.id}`);
      eq(row.btn.label, COPY[lang].claim, `${scope}: claim label ${row.id}`);
      eq(row.btn.week, W1, `${scope}: button week ${row.id}`);
    }

    await page.locator('#btn-wmission-clear5').click();
    await wait(80);
    m = await cardMetrics(page);
    eq(m.sparks, sparks0 + 20, `${scope}: first claim pays +20`);
    eq(JSON.stringify(m.wmclaim), JSON.stringify(['clear5']), `${scope}: stored claimed id`);
    eq(m.saveVersion, 3, `${scope}: save version 3 after claim`);
    eq(m.rows[0].btn.disabled, true, `${scope}: claimed button disabled`);
    eq(m.rows[0].btn.state, 'claimed', `${scope}: claimed state`);
    eq(m.rows[0].btn.label, COPY[lang].claimed, `${scope}: claimed label`);
    await page.locator('#btn-wmission-clear5').evaluate((el) => el.click());
    await wait(80);
    m = await cardMetrics(page);
    eq(m.sparks, sparks0 + 20, `${scope}: double tap pays once`);
    eq(JSON.stringify(m.wmclaim), JSON.stringify(['clear5']), `${scope}: claim ids stay once`);

    await page.locator('#btn-wmission-star15').click();
    await wait(80);
    await page.locator('#btn-wmission-dc3').click();
    await wait(80);
    m = await cardMetrics(page);
    eq(m.sparks, sparks0 + 60, `${scope}: all three claims pay 60 total`);
    eq(JSON.stringify(m.wmclaim), JSON.stringify(['clear5', 'star15', 'dc3']), `${scope}: all claimed ids`);
    eq(m.rows.every((r) => r.btn.disabled && r.btn.state === 'claimed' && r.btn.label === COPY[lang].claimed), true, `${scope}: all claimed buttons`);
    eq(m.cardState, 'claimed', `${scope}: card all claimed`);
    eq(m.sparks - sparks0, 60, `${scope}: exact total mission payout`);

    // New week: unclaimed missions expire, progress resets, no old claim available.
    await page.locator('#btn-daily-back').click();
    await waitState(page, 'menu');
    await seedMissions(page, W1, { clear5: 5, star15: 15, dc3: 3 }, ['clear5']);
    await page.evaluate((day) => window.__neonDodge.debugSetToday(day), NEXT_WEEK);
    await openDaily(page);
    const sparksBeforeNewWeek = sparks0 + 60;
    m = await cardMetrics(page);
    await checkLayout(m, { width, lang });
    eq(m.week, W2, `${scope}: new week key W2`);
    eq(m.wmweek, W2, `${scope}: stored new week W2`);
    eq(JSON.stringify(m.wmprog), JSON.stringify({ clear5: 0, star15: 0, dc3: 0 }), `${scope}: new week progress resets`);
    eq(JSON.stringify(m.wmclaim), JSON.stringify([]), `${scope}: old claims cleared on new week`);
    eq(m.sparks, sparksBeforeNewWeek, `${scope}: new week pays nothing automatically`);
    for (const row of m.rows) {
      eq(row.progress, COPY[lang].progress[m.rows.indexOf(row)], `${scope}: new week progress ${row.id}`);
      eq(row.btn.disabled, true, `${scope}: new week button locked ${row.id}`);
      eq(row.btn.label, COPY[lang].claim, `${scope}: new week claim label ${row.id}`);
    }

    eq(requests.length, 0, `${scope}: no network calls: ${requests.join(' | ')}`);
  } catch (err) {
    console.error(`FAILED at ${scope}`);
    throw err;
  } finally {
    await context.close();
  }
  console.log(`  PASS ${scope}`);
}

async function runReducedMotion(browser, width, height, lang) {
  const scope = `${width}-${lang}-rm`;
  const { context, page, requests } = await openApp(browser, {
    width,
    height,
    lang,
    overrides: { reduceMotion: true },
  });
  try {
    await page.evaluate((day) => window.__neonDodge.debugSetToday(day), DAY);
    await freshOldSaveHub(page);
    let m = await cardMetrics(page);
    eq(m.reduceMotion, 'true', `${scope}: Reduce Motion active`);
    await checkLayout(m, { width, lang });
    eq(m.cardAnim, 'none', `${scope}: card static`);
    await closeThenOpenDaily(page);
    const sparksBefore = m.sparks;
    await page.locator('#btn-daily-back').click();
    await waitState(page, 'menu');
    await seedMissions(page, W1, { clear5: 5, star15: 15, dc3: 3 }, []);
    await openDaily(page);
    await page.locator('#btn-wmission-clear5').click();
    await wait(80);
    m = await cardMetrics(page);
    await checkLayout(m, { width, lang });
    eq(m.sparks, sparksBefore + 20, `${scope}: Reduce Motion claim pays once`);
    eq(m.rows[0].btn.state, 'claimed', `${scope}: Reduce Motion claim state`);
    eq(m.rows[0].btn.label, COPY[lang].claimed, `${scope}: Reduce Motion claimed label`);
    eq(m.wmclaim?.join(','), 'clear5', `${scope}: Reduce Motion claim stored`);
    eq(requests.length, 0, `${scope}: no network calls`);
  } catch (err) {
    console.error(`FAILED at ${scope}`);
    throw err;
  } finally {
    await context.close();
  }
  console.log(`  PASS ${scope}`);
}

async function runCalm(browser, width, height) {
  const scope = `${width}-calm`;
  const { context, page, requests } = await openApp(browser, {
    width,
    height,
    lang: 'en',
    overrides: { calmPlay: true },
  });
  try {
    await page.evaluate((day) => window.__neonDodge.debugSetToday(day), DAY);
    await freshOldSaveHub(page);
    let m = await cardMetrics(page);
    eq(m.calm, 'true', `${scope}: Calm Play active`);
    await checkLayout(m, { width, lang: 'en' });
    const sparksBefore = m.sparks;
    await page.locator('#btn-daily-back').click();
    await waitState(page, 'menu');
    await seedMissions(page, W1, { clear5: 5, star15: 15, dc3: 3 }, []);
    await openDaily(page);
    await page.evaluate(() => window.__neonDodge.debugResetAudio());
    await page.locator('#btn-wmission-clear5').click();
    await wait(80);
    m = await cardMetrics(page);
    eq(m.sparks, sparksBefore + 20, `${scope}: Calm claim pays once`);
    const audio = await page.evaluate(() => window.__neonDodge.debugState().audio);
    eq(audio.played, 0, `${scope}: no sound in Calm: ${audio.played} ${audio.recent.join(',')}`);
    eq(m.rows[0].btn.label, 'Claimed', `${scope}: Calm claimed state visible`);
    eq(requests.length, 0, `${scope}: no network calls`);
  } catch (err) {
    console.error(`FAILED at ${scope}`);
    throw err;
  } finally {
    await context.close();
  }
  console.log(`  PASS ${scope}`);
}

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });
try {
  await waitForServer();
  const VIEWPORTS = [
    { width: 343, height: 720 },
    { width: 1024, height: 768 },
  ];
  for (const vp of VIEWPORTS) {
    for (const lang of ['en', 'zh']) {
      await runStandard(browser, vp.width, vp.height, lang);
    }
    await runReducedMotion(browser, vp.width, vp.height, vp.width === 343 ? 'zh' : 'en');
  }
  await runCalm(browser, 343, 720);
  console.log(`\nWEEKLY MISSION CHAIN BROWSER CHECK (343/1024, EN/zh, Reduce Motion, Calm): PASS (${checks} assertions)`);
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
