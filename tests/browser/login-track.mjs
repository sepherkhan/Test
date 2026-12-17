#!/usr/bin/env node
/**
 * Browser check for Pass E 7-DAY LOGIN TRACK at 343 px and 1024 px, EN + zh-Hans.
 * Run after `npm run build`: node tests/browser/login-track.mjs
 * Starts the local Vite dev server (?debug). No API calls are needed for this flow.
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-login-track.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-login-track');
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

const PORT = Number(process.env.LOGIN_TRACK_PORT || 3201);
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
function seedSave({ calm = false, reduceMotion = false } = {}) {
  return {
    v: 3,
    best: 12345,
    sparks: 1000,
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
    sound: true,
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
    calmPlay: calm,
    calmPlayAt: NOW,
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
      dailyDaysClaimed: 0,
      lastDailyClaimDay: '',
      streakBest: 0,
    },
    badgeMigration: 1,
    updatedAt: NOW,
  };
}

function initScript(lang, { calm = false, reduceMotion = false } = {}) {
  const save = seedSave({ calm, reduceMotion });
  return `(() => { try {
    localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
    localStorage.setItem('neonDodge.username', 'LoginQA717');
    if (!localStorage.getItem('neonDodge.save')) {
      const s = ${JSON.stringify(save)};
      localStorage.setItem('neonDodge.save', JSON.stringify(s));
      localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
    }
    localStorage.setItem('nd.calmPlay', ${JSON.stringify(String(calm))});
    localStorage.removeItem('neonDodge.leaderboard');
    localStorage.removeItem('neonDodge.blockedNames');
    localStorage.setItem('nd.newsSeen', 'passD-1');
    localStorage.setItem('nd.seenIntro', 'true');
  } catch (e) {} })();`;
}

const TEXT = {
  en: {
    title: '7-DAY LOGIN',
    total: 'THIS WEEK: 600 SPARKS',
    day: (n) => `DAY ${n}`,
    amount: (n) => `${n} SPARKS`,
    claim: 'CLAIM',
    claimed: 'CLAIMED',
    next: (n) => `NEXT: DAY ${n}`,
    done: 'TRACK DONE',
    miss: 'MISSED DAYS STAY OPEN',
    hint: 'ONE CLAIM PER DAY',
  },
  zh: {
    title: '7 天登录',
    total: '本周共 600 火花',
    day: (n) => `第 ${n} 天`,
    amount: (n) => `${n} 火花`,
    claim: '领取',
    claimed: '已领取',
    next: (n) => `下一格：第 ${n} 天`,
    done: '本轮完成',
    miss: '漏签不清零',
    hint: '每天领一次',
  },
};

let checks = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  checks++;
}

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });

async function openApp({ width, height, lang, calm = false, reduceMotion = false, keepStorage = false }) {
  const isMobile = width < 600;
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile,
    hasTouch: isMobile,
    deviceScaleFactor: 1,
  });
  if (!keepStorage) await context.addInitScript(initScript(lang, { calm, reduceMotion }));
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15_000,
  });
  return { context, page };
}

async function openDailyFromHome(page) {
  await page.locator('#menu-login-track').click();
  await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'daily', { timeout: 6_000 });
}

async function setToday(page, date) {
  await page.evaluate((d) => window.__neonDodge.debugSetToday(d), date);
}

async function instrumentAudio(page) {
  await page.evaluate(() => {
    const g = window.__neonDodge;
    window.__loginAudioCalls = [];
    if (g && g.audio && typeof g.audio.play === 'function' && !g.audio.__loginInstrumented) {
      const orig = g.audio.play.bind(g.audio);
      g.audio.play = (name, ...args) => {
        window.__loginAudioCalls.push(name);
        return orig(name, ...args);
      };
      g.audio.__loginInstrumented = true;
    }
  });
}

async function storageSnapshot(page) {
  return page.evaluate(() => {
    const keys = Object.keys(localStorage).filter((k) => k.startsWith('nd.st.')).sort();
    const save = JSON.parse(localStorage.getItem('neonDodge.save') || '{}');
    const out = { keys, day: null, lastClaim: null, sparks: save.sparks, values: {} };
    for (const key of keys) out.values[key] = localStorage.getItem(key);
    out.day = localStorage.getItem('nd.st.loginDay');
    out.lastClaim = localStorage.getItem('nd.st.loginLastClaim');
    return out;
  });
}

async function layoutSnapshot(page) {
  return page.evaluate(() => {
    const R = (el) => {
      const b = el.getBoundingClientRect();
      return { x: b.x, y: b.y, w: b.width, h: b.height, right: b.right, bottom: b.bottom };
    };
    const card = document.querySelector('.card--daily');
    const track = document.getElementById('login-track-card');
    const claim = document.getElementById('btn-login-track-claim');
    const tiles = Array.from(document.querySelectorAll('.login-tile'));
    const tileData = tiles.map((el) => {
      const cs = getComputedStyle(el);
      return {
        day: Number(el.dataset.loginDay),
        state: el.dataset.state,
        disabled: el.disabled,
        rect: R(el),
        radius: cs.borderTopLeftRadius,
        borderWidth: cs.borderTopWidth,
        borderColor: cs.borderTopColor,
        opacity: cs.opacity,
        background: cs.backgroundColor,
        check: el.querySelector('.login-tile__check')?.textContent ?? null,
      };
    });
    const trackCs = getComputedStyle(track);
    const cardCs = getComputedStyle(card);
    const active = tiles.find((el) => el.dataset.state === 'today');
    const activeAmount = active?.querySelector('.login-tile__amount');
    const red = [];
    for (const el of [track, ...track.querySelectorAll('*')]) {
      const cs = getComputedStyle(el);
      const vals = [cs.color, cs.backgroundColor, cs.borderTopColor, cs.borderRightColor, cs.borderBottomColor, cs.borderLeftColor];
      for (const val of vals) {
        const m = String(val).match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
        if (!m) continue;
        const [r, g, b] = [Number(m[1]), Number(m[2]), Number(m[3])];
        if (r > 120 && r > g * 1.35 && r > b * 1.35) red.push({ tag: el.tagName, cls: el.className, val });
      }
    }
    return {
      card: {
        ...R(card),
        paddingLeft: parseFloat(cardCs.paddingLeft),
        paddingRight: parseFloat(cardCs.paddingRight),
        borderLeft: parseFloat(cardCs.borderLeftWidth),
        borderRight: parseFloat(cardCs.borderRightWidth),
      },
      track: { ...R(track), background: trackCs.backgroundColor, color: trackCs.color },
      claim: R(claim),
      tiles: tileData,
      activeAmountColor: activeAmount ? getComputedStyle(activeAmount).color : null,
      red,
      text: track.innerText,
      rows: Array.from(document.querySelectorAll('#daily-list > li')).map((el) => el.id || el.dataset.row || el.className),
      homeHidden: document.getElementById('screen-menu')?.classList.contains('show') === false,
      oldStreakRow: !!document.querySelector('[data-row="sparks"], .daily-row--sparks, .daily-row--has-save'),
      questStreakCss: !!Array.from(document.styleSheets).some((sheet) => {
        try {
          return Array.from(sheet.cssRules).some((rule) => String(rule.selectorText || '').includes('.dq-streak'));
        } catch {
          return false;
        }
      }),
      soundBtn: !!document.getElementById('btn-sound'),
    };
  });
}

try {
  const VIEWPORTS = [
    { name: '343', width: 343, height: 720 },
    { name: '1024', width: 1024, height: 768 },
  ];

  for (const vp of VIEWPORTS) {
    for (const lang of ['en', 'zh']) {
      const scope = `${vp.name}-${lang}`;
      const tx = TEXT[lang];
      const other = lang === 'en' ? TEXT.zh : TEXT.en;

      // ---- Normal mode: layout, text, claim, reload, clock guard, day rules, home card ----
      {
        const { context, page } = await openApp({ width: vp.width, height: vp.height, lang });
        try {
          await setToday(page, '2026-12-15');
          const home = await page.evaluate(() => {
            const el = document.getElementById('menu-login-track');
            const b = el.getBoundingClientRect();
            return {
              visible: b.width > 0 && b.height > 0,
              text: el.innerText,
              next: document.getElementById('menu-login-next').innerText,
              claim: document.getElementById('menu-login-claim').innerText,
              minH: parseFloat(getComputedStyle(el).minHeight),
              keys: el.dataset.loginKeys,
            };
          });
          ok(home.visible, `${scope}: Home login card visible`);
          ok(home.text.includes(tx.title) && !home.text.includes(other.title), `${scope}: Home card shows only active language title`);
          ok(home.next.includes(tx.next(1)), `${scope}: Home card shows next day 1 (${home.next})`);
          ok(home.claim.includes(tx.claim), `${scope}: Home card shows CLAIM (${home.claim})`);
          ok(home.minH >= 44, `${scope}: Home login card touch target >= 44px (${home.minH})`);
          ok(home.keys === 'nd.st.loginDay,nd.st.loginLastClaim', `${scope}: Home card references only the two login keys`);

          await openDailyFromHome(page);
          const baseline = await page.evaluate(() => JSON.parse(localStorage.getItem('neonDodge.save')).sparks);
          const snap = await layoutSnapshot(page);
          const rowCount = snap.rows.length;
          ok(rowCount >= 3, `${scope}: Daily Hub has login track, free box, challenge (${snap.rows.join(',')})`);
          ok(snap.rows[0] === 'login-track-card', `${scope}: login track is the first Daily Hub card`);
          ok(!snap.oldStreakRow, `${scope}: old SPARKS streak row / save row removed`);
          ok(snap.text.includes(tx.title) && !snap.text.includes(other.title), `${scope}: title language isolated`);
          ok(snap.text.includes(tx.total), `${scope}: total line ${tx.total}`);
          ok(!snap.text.includes(other.total), `${scope}: other-language total hidden`);
          for (const n of [1, 2, 3, 4, 5, 6, 7]) {
            ok(snap.text.includes(tx.day(n)), `${scope}: day ${n} label`);
            ok(snap.text.includes(tx.amount([50, 60, 70, 80, 90, 100, 150][n - 1])), `${scope}: day ${n} amount`);
          }
          ok(!snap.text.includes(other.day(1)), `${scope}: other-language day label hidden`);
          ok(snap.text.includes(tx.hint) && snap.text.includes(tx.miss), `${scope}: hint + miss note shown`);
          ok(snap.text.includes(tx.next(1)), `${scope}: next line day 1`);
          ok(snap.text.includes(tx.claim), `${scope}: CLAIM shown`);
          ok(!/countdown|expires in|resets in|missed day lost|timer|00:00|\d+:\d+|streak|buy|\$|real money/i.test(snap.text), `${scope}: no forbidden text (${snap.text.slice(0, 80)})`);
          ok(snap.questStreakCss, `${scope}: daily quest streak row CSS kept`);
          ok(snap.red.length === 0, `${scope}: no red hues in login track (${JSON.stringify(snap.red)})`);

          const tiles = snap.tiles;
          ok(tiles.length === 7, `${scope}: 7 tiles`);
          ok(tiles[0].state === 'today' && !tiles[0].disabled, `${scope}: day 1 active, tappable`);
          for (let i = 1; i < 7; i++) {
            ok(tiles[i].state === 'future' && tiles[i].disabled && Number(tiles[i].opacity) < 0.6, `${scope}: day ${i + 1} future dimmed/disabled`);
          }
          ok(Math.abs(snap.claim.w - 280) <= 1 && Math.abs(snap.claim.h - 56) <= 1, `${scope}: CLAIM 280x56 (${snap.claim.w}x${snap.claim.h})`);
          ok(snap.claim.h >= 44, `${scope}: CLAIM touch height >= 44`);
          ok(snap.track.background === 'rgb(11, 15, 26)', `${scope}: BG #0B0F1A (${snap.track.background})`);
          ok(snap.track.color === 'rgb(245, 247, 255)', `${scope}: TEXT #F5F7FF (${snap.track.color})`);
          ok(snap.activeAmountColor === 'rgb(255, 209, 102)', `${scope}: STAR #FFD166 amount (${snap.activeAmountColor})`);
          ok(tiles[0].borderColor === 'rgb(46, 230, 214)' && tiles[0].borderWidth === '2px', `${scope}: today ACCENT 2px border (${tiles[0].borderWidth} ${tiles[0].borderColor})`);

          const cardContent =
            snap.card.w - snap.card.borderLeft - snap.card.borderRight - snap.card.paddingLeft - snap.card.paddingRight;
          if (vp.width === 343) {
            ok(
              Math.abs(snap.card.paddingLeft + snap.card.borderLeft - 16) <= 0.5 &&
                Math.abs(snap.card.paddingRight + snap.card.borderRight - 16) <= 0.5,
              `${scope}: 16px card margins (border+padding=${snap.card.paddingLeft}+${snap.card.borderLeft})`,
            );
            ok(Math.abs(cardContent - 311) <= 1, `${scope}: content width 311 (${cardContent})`);
            ok(Math.abs(snap.track.w - 311) <= 1, `${scope}: track width 311 (${snap.track.w})`);
            ok(tiles.slice(0, 4).every((t) => Math.abs(t.rect.w - 71) <= 0.6 && Math.abs(t.rect.h - 84) <= 0.6), `${scope}: row 1 tiles 71x84`);
            ok(tiles.slice(0, 4).every((t) => t.radius === '12px'), `${scope}: row 1 radius 12`);
            ok(tiles.slice(0, 4).every((t) => Math.abs(t.rect.y - tiles[0].rect.y) <= 0.5), `${scope}: row 1 same row`);
            for (let i = 1; i < 4; i++) ok(Math.abs(tiles[i].rect.x - tiles[i - 1].rect.right - 8) <= 0.6, `${scope}: row 1 gap 8`);
            ok(tiles.slice(4, 6).every((t) => Math.abs(t.rect.w - 71) <= 0.6 && Math.abs(t.rect.h - 84) <= 0.6), `${scope}: row 2 day 5/6 71x84`);
            ok(Math.abs(tiles[6].rect.w - 150) <= 0.6 && Math.abs(tiles[6].rect.h - 84) <= 0.6, `${scope}: row 2 day 7 150x84 (${tiles[6].rect.w}x${tiles[6].rect.h})`);
            ok(tiles.slice(4).every((t) => t.radius === '12px'), `${scope}: row 2 radius 12`);
            ok(Math.abs(tiles[4].rect.y - tiles[0].rect.bottom - 8) <= 0.6, `${scope}: row gap 8`);
            ok(Math.abs(tiles[5].rect.x - tiles[4].rect.right - 8) <= 0.6, `${scope}: row 2 day 5/6 gap 8`);
            ok(Math.abs(tiles[6].rect.x - tiles[5].rect.right - 8) <= 0.6, `${scope}: row 2 day 6/7 gap 8`);
          } else {
            ok(Math.abs(cardContent - 956) <= 1, `${scope}: card content max 956 (${cardContent})`);
            ok(Math.abs(snap.track.w - 956) <= 1, `${scope}: track width 956 (${snap.track.w})`);
            ok(Math.abs(snap.card.w - 1020) <= 1, `${scope}: card capped at 1020 wide`);
            ok(tiles.every((t) => Math.abs(t.rect.w - 128) <= 0.6 && Math.abs(t.rect.h - 136) <= 0.6), `${scope}: one row tiles 128x136`);
            ok(tiles.every((t) => t.radius === '16px'), `${scope}: radius 16`);
            ok(tiles.every((t) => Math.abs(t.rect.y - tiles[0].rect.y) <= 0.5), `${scope}: all 7 on one row`);
            for (let i = 1; i < 7; i++) ok(Math.abs(tiles[i].rect.x - tiles[i - 1].rect.right - 10) <= 0.6, `${scope}: gap 10`);
          }

          // Future tile does nothing.
          await page.evaluate(() => document.querySelector('.login-tile[data-login-day="2"]')?.click());
          let st = await storageSnapshot(page);
          ok(st.sparks === baseline && st.keys.length === 0, `${scope}: future tile tap does nothing (sparks=${st.sparks} baseline=${baseline} keys=${st.keys.join(',')})`);

          // Instrument claim audio, then claim via the active day tile.
          await instrumentAudio(page);
          const immediate = await page.evaluate(() => {
            const tile = document.querySelector('.login-tile[data-login-day="1"]');
            tile.click();
            const fresh = document.querySelector('.login-tile[data-login-day="1"]');
            const coins = document.getElementById('daily-coins');
            const btn = document.getElementById('btn-login-track-claim');
            return {
              tick: fresh?.classList.contains('is-tick') === true,
              tickDuration: fresh ? getComputedStyle(fresh).animationDuration : '',
              countup: coins?.dataset.countupMs ?? null,
              coins: coins?.textContent,
              btnDisabled: btn.disabled,
              btnText: btn.innerText,
              cardState: document.getElementById('login-track-card')?.dataset.state,
              audio: (window.__loginAudioCalls || []).slice(),
              keys: Object.keys(localStorage).filter((k) => k.startsWith('nd.st.')).sort(),
              day: localStorage.getItem('nd.st.loginDay'),
              lastClaim: localStorage.getItem('nd.st.loginLastClaim'),
              sparks: JSON.parse(localStorage.getItem('neonDodge.save')).sparks,
            };
          });
          ok(immediate.keys.length === 2 && immediate.keys[0] === 'nd.st.loginDay' && immediate.keys[1] === 'nd.st.loginLastClaim', `${scope}: only two nd.st keys after claim (${immediate.keys})`);
          ok(immediate.day === '2' && immediate.lastClaim === '2026-12-15', `${scope}: claim guard written first (${immediate.day}/${immediate.lastClaim})`);
          ok(immediate.sparks === baseline + 50, `${scope}: day 1 pays exactly +50 SPARKS (${immediate.sparks}, baseline ${baseline})`);
          ok(immediate.tick, `${scope}: normal tile tick class present`);
          ok(immediate.countup === '600', `${scope}: normal count-up 600 ms marker (${immediate.countup})`);
          ok(Number(String(immediate.coins).replace(/[^0-9]/g, '')) === baseline, `${scope}: normal count-up starts from old balance (${immediate.coins})`);
          ok(immediate.audio.length === 1 && immediate.audio[0] === 'bonus', `${scope}: one short claim sound (${JSON.stringify(immediate.audio)})`);
          ok(immediate.btnDisabled && immediate.btnText.includes(tx.claimed), `${scope}: button shows CLAIMED (${immediate.btnText})`);
          await page.waitForTimeout(720);
          const after = await page.evaluate(() => ({
            coins: document.getElementById('daily-coins')?.textContent,
            tick: document.querySelector('.login-tile[data-login-day="1"]')?.classList.contains('is-tick') === true,
            countup: document.getElementById('daily-coins')?.dataset.countupMs ?? null,
            tile1: {
              state: document.querySelector('.login-tile[data-login-day="1"]')?.dataset.state,
              check: document.querySelector('.login-tile[data-login-day="1"] .login-tile__check')?.textContent,
            },
            next: document.getElementById('login-track-next')?.innerText,
            active: document.querySelectorAll('.login-tile--today').length,
            text: document.getElementById('login-track-card')?.innerText,
          }));
          ok(Number(String(after.coins).replace(/[^0-9]/g, '')) === baseline + 50, `${scope}: count-up ends at new balance (${after.coins})`);
          ok(!after.tick && after.countup === null, `${scope}: tick/count-up cleaned up`);
          ok(after.tile1.state === 'done' && after.tile1.check === '✓', `${scope}: day 1 done with check`);
          ok(after.next.includes(tx.next(2)), `${scope}: next line shows day 2 (${after.next})`);
          ok(after.active === 0, `${scope}: no active tile after claiming`);

          // Double tap / same-day claim cannot pay twice; active tile click on done does nothing.
          await page.evaluate(() => {
            document.getElementById('btn-login-track-claim')?.click();
            document.querySelector('.login-tile[data-login-day="1"]')?.click();
          });
          st = await storageSnapshot(page);
          ok(st.sparks === baseline + 50 && st.day === '2' && st.lastClaim === '2026-12-15', `${scope}: second same-day tap pays nothing`);

          // Reload: claimed state and balance survive, no second pay.
          await page.reload({ waitUntil: 'domcontentloaded', timeout: 45_000 });
          await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', { timeout: 15_000 });
          await setToday(page, '2026-12-15');
          const reloadedHome = await page.evaluate(() => ({
            next: document.getElementById('menu-login-next')?.innerText,
            claim: document.getElementById('menu-login-claim')?.innerText,
            state: document.getElementById('menu-login-track')?.dataset.state,
          }));
          ok(reloadedHome.state === 'claimed' && reloadedHome.claim.includes(tx.claimed), `${scope}: home card stays CLAIMED after reload`);
          ok(reloadedHome.next.includes(tx.next(2)), `${scope}: home card next day 2 after reload`);
          await openDailyFromHome(page);
          st = await storageSnapshot(page);
          const reloadedDaily = await page.evaluate(() => ({
            state: document.getElementById('login-track-card')?.dataset.state,
            btnDisabled: document.getElementById('btn-login-track-claim')?.disabled,
            btnText: document.getElementById('btn-login-track-claim')?.innerText,
            dbg: window.__neonDodge.debugState().loginTrack,
            coins: document.getElementById('daily-coins')?.textContent,
          }));
          ok(st.sparks === baseline + 50, `${scope}: reload does not pay again (${st.sparks})`);
          ok(reloadedDaily.state === 'claimed' && reloadedDaily.btnDisabled && reloadedDaily.btnText.includes(tx.claimed), `${scope}: reload shows CLAIMED`);
          ok(reloadedDaily.dbg.status === 'claimed' && reloadedDaily.dbg.storedLastClaim === '2026-12-15' && reloadedDaily.dbg.storedDay === 2, `${scope}: debug state keeps claimed date/day`);
          ok(Number(String(reloadedDaily.coins).replace(/[^0-9]/g, '')) === baseline + 50, `${scope}: reloaded balance matches (${reloadedDaily.coins})`);

          // Clock set back: no claim, no countdown, WAITING/CLAIMED.
          await setToday(page, '2026-12-14');
          const back = await page.evaluate(() => {
            document.getElementById('btn-login-track-claim')?.click();
            return {
              state: document.getElementById('login-track-card')?.dataset.state,
              btnDisabled: document.getElementById('btn-login-track-claim')?.disabled,
              btnText: document.getElementById('btn-login-track-claim')?.innerText,
              active: document.querySelectorAll('.login-tile--today').length,
              text: document.getElementById('login-track-card')?.innerText,
              day: localStorage.getItem('nd.st.loginDay'),
              lastClaim: localStorage.getItem('nd.st.loginLastClaim'),
              sparks: JSON.parse(localStorage.getItem('neonDodge.save')).sparks,
            };
          });
          ok(back.state === 'waiting' && back.btnDisabled, `${scope}: clock back is waiting/disabled`);
          ok(back.btnText.includes(tx.claimed), `${scope}: clock back shows CLAIMED`);
          ok(back.active === 0, `${scope}: clock back has no active tile`);
          ok(!/countdown|expires in|resets in|\d+:\d+/i.test(back.text), `${scope}: clock back has no countdown text`);
          ok(back.day === '2' && back.lastClaim === '2026-12-15' && back.sparks === baseline + 50, `${scope}: clock back does not pay or change keys`);

          // Next local date: day 2 active, claim via CLAIM button pays 60.
          await setToday(page, '2026-12-16');
          const day2Before = await page.evaluate(() => ({
            active: document.querySelector('.login-tile[data-login-day="2"]')?.dataset.state,
            next: document.getElementById('login-track-next')?.innerText,
            btnDisabled: document.getElementById('btn-login-track-claim')?.disabled,
            btnText: document.getElementById('btn-login-track-claim')?.innerText,
          }));
          ok(day2Before.active === 'today' && !day2Before.btnDisabled && day2Before.btnText.includes(tx.claim), `${scope}: new local date activates day 2`);
          ok(day2Before.next.includes(tx.next(2)), `${scope}: new date next line reads NEXT: DAY 2`);
          await instrumentAudio(page);
          const d2 = await page.evaluate(() => {
            document.getElementById('btn-login-track-claim').click();
            return {
              day: localStorage.getItem('nd.st.loginDay'),
              lastClaim: localStorage.getItem('nd.st.loginLastClaim'),
              sparks: JSON.parse(localStorage.getItem('neonDodge.save')).sparks,
              audio: (window.__loginAudioCalls || []).slice(),
              countup: document.getElementById('daily-coins')?.dataset.countupMs ?? null,
            };
          });
          ok(d2.day === '3' && d2.lastClaim === '2026-12-16' && d2.sparks === baseline + 110, `${scope}: day 2 CLAIM button pays +60 (${d2.sparks}, baseline ${baseline})`);
          ok(d2.audio.length === 1 && d2.audio[0] === 'bonus', `${scope}: one short claim sound on day 2`);
          ok(d2.countup === '600', `${scope}: day 2 count-up 600 ms`);
          await page.waitForTimeout(720);

          // Forward jump / missed days: day 3 stays open, pays one claim only.
          await setToday(page, '2026-12-20');
          const jump = await page.evaluate(() => ({
            active: document.querySelector('.login-tile[data-login-day="3"]')?.dataset.state,
            day: window.__neonDodge.debugState().loginTrack.storedDay,
            next: document.getElementById('login-track-next')?.innerText,
          }));
          ok(jump.day === 3 && jump.active === 'today', `${scope}: missed days stay open, day 3 waits`);
          ok(jump.next.includes(tx.next(3)), `${scope}: forward jump next day 3`);

          // Day 7 wrap: simulate being on day 7, claim, then next date starts day 1.
          await page.evaluate(() => {
            localStorage.setItem('nd.st.loginDay', '7');
            localStorage.setItem('nd.st.loginLastClaim', '2026-12-19');
          });
          await setToday(page, '2026-12-20');
          const day7 = await page.evaluate(() => ({
            state: document.querySelector('.login-tile[data-login-day="7"]')?.dataset.state,
            disabled: document.getElementById('btn-login-track-claim')?.disabled,
            sparksBefore: JSON.parse(localStorage.getItem('neonDodge.save')).sparks,
          }));
          ok(day7.state === 'today' && !day7.disabled, `${scope}: day 7 active`);
          await instrumentAudio(page);
          const d7 = await page.evaluate(() => {
            document.getElementById('btn-login-track-claim').click();
            return {
              day: localStorage.getItem('nd.st.loginDay'),
              lastClaim: localStorage.getItem('nd.st.loginLastClaim'),
              sparks: JSON.parse(localStorage.getItem('neonDodge.save')).sparks,
              next: document.getElementById('login-track-next')?.innerText,
              cardClass: document.getElementById('login-track-card')?.className,
              doneTiles: document.querySelectorAll('.login-tile--done').length,
            };
          });
          ok(d7.day === '1' && d7.lastClaim === '2026-12-20', `${scope}: after day 7 stored day wraps to 1`);
          ok(d7.sparks === day7.sparksBefore + 150, `${scope}: day 7 pays 150 (${d7.sparks - day7.sparksBefore})`);
          ok(d7.next.includes(tx.done) && d7.cardClass.includes('is-done') && d7.doneTiles === 7, `${scope}: TRACK DONE shown after day 7`);
          await page.waitForTimeout(720);
          await setToday(page, '2026-12-21');
          const nextRound = await page.evaluate(() => ({
            active: document.querySelector('.login-tile[data-login-day="1"]')?.dataset.state,
            next: document.getElementById('login-track-next')?.innerText,
            btnDisabled: document.getElementById('btn-login-track-claim')?.disabled,
            btnText: document.getElementById('btn-login-track-claim')?.innerText,
          }));
          ok(nextRound.active === 'today' && !nextRound.btnDisabled, `${scope}: day 1 starts on the next local date after day 7`);
          ok(nextRound.next.includes(tx.next(1)) && nextRound.btnText.includes(tx.claim), `${scope}: next round shows NEXT: DAY 1 and CLAIM`);

          // Home card after closing reflects the ready day 1.
          await page.locator('#btn-daily-close').click();
          await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'menu', { timeout: 5_000 });
          const homeAfter = await page.evaluate(() => ({
            state: document.getElementById('menu-login-track')?.dataset.state,
            next: document.getElementById('menu-login-next')?.innerText,
            claim: document.getElementById('menu-login-claim')?.innerText,
          }));
          ok(homeAfter.state === 'ready' && homeAfter.next.includes(tx.next(1)) && homeAfter.claim.includes(tx.claim), `${scope}: Home card updates after closing hub`);
        } finally {
          await context.close();
        }
      }

      // ---- Calm Play: no sound, no tick/count-up, same static result and numbers ----
      {
        const { context, page } = await openApp({ width: vp.width, height: vp.height, lang, calm: true });
        try {
          await setToday(page, '2026-12-15');
          await openDailyFromHome(page);
          const calmBase = await page.evaluate(() => JSON.parse(localStorage.getItem('neonDodge.save')).sparks);
          const mode = await page.evaluate(() => ({
            calm: document.getElementById('app')?.dataset.calm,
            rm: document.getElementById('app')?.dataset.reduceMotion,
          }));
          ok(mode.calm === 'true' && mode.rm === 'true', `${scope} calm: Calm Play active (${JSON.stringify(mode)})`);
          await instrumentAudio(page);
          const res = await page.evaluate(() => {
            const tile = document.querySelector('.login-tile[data-login-day="1"]');
            const activeBefore = document.querySelector('.login-tile--today');
            const todayBorder = activeBefore ? getComputedStyle(activeBefore).borderTopWidth : null;
            const todayBorderColor = activeBefore ? getComputedStyle(activeBefore).borderTopColor : null;
            tile.click();
            const fresh = document.querySelector('.login-tile[data-login-day="1"]');
            const coins = document.getElementById('daily-coins');
            return {
              isTick: fresh?.classList.contains('is-tick') === true,
              anyTick: document.querySelectorAll('.login-tile.is-tick').length,
              countup: coins?.dataset.countupMs ?? null,
              coins: coins?.textContent,
              animation: fresh ? getComputedStyle(fresh).animationName : '',
              audio: (window.__loginAudioCalls || []).slice(),
              day: localStorage.getItem('nd.st.loginDay'),
              lastClaim: localStorage.getItem('nd.st.loginLastClaim'),
              sparks: JSON.parse(localStorage.getItem('neonDodge.save')).sparks,
              btnDisabled: document.getElementById('btn-login-track-claim')?.disabled,
              btnText: document.getElementById('btn-login-track-claim')?.innerText,
              next: document.getElementById('login-track-next')?.innerText,
              todayBorder,
              todayBorderColor,
            };
          });
          ok(res.audio.length === 0, `${scope} calm: no claim sound (${JSON.stringify(res.audio)})`);
          ok(!res.isTick && res.anyTick === 0 && res.animation === 'none', `${scope} calm: no tile tick`);
          ok(res.countup === null && Number(String(res.coins).replace(/[^0-9]/g, '')) === calmBase + 50, `${scope} calm: no count-up, static final amount (${res.coins})`);
          ok(res.day === '2' && res.lastClaim === '2026-12-15' && res.sparks === calmBase + 50, `${scope} calm: same keys and numbers (+50)`);
          ok(res.btnDisabled && res.btnText.includes(tx.claimed) && res.next.includes(tx.next(2)), `${scope} calm: same CLAIMED/next result`);
          ok(res.todayBorder === '2px' && res.todayBorderColor === 'rgb(46, 230, 214)', `${scope} calm: static today border stays 2px accent (${res.todayBorder} ${res.todayBorderColor})`);
        } finally {
          await context.close();
        }
      }

      // ---- Reduce Motion: normal claim sound, but no tick/count-up; static border and same numbers ----
      {
        const { context, page } = await openApp({ width: vp.width, height: vp.height, lang, reduceMotion: true });
        try {
          await setToday(page, '2026-12-15');
          await openDailyFromHome(page);
          const rmBase = await page.evaluate(() => JSON.parse(localStorage.getItem('neonDodge.save')).sparks);
          const mode = await page.evaluate(() => ({
            calm: document.getElementById('app')?.dataset.calm,
            rm: document.getElementById('app')?.dataset.reduceMotion,
          }));
          ok(mode.calm === 'false' && mode.rm === 'true', `${scope} rm: Reduce Motion active (${JSON.stringify(mode)})`);
          await instrumentAudio(page);
          const res = await page.evaluate(() => {
            const tile = document.querySelector('.login-tile[data-login-day="1"]');
            const activeBefore = document.querySelector('.login-tile--today');
            const todayBorder = activeBefore ? getComputedStyle(activeBefore).borderTopWidth : null;
            const todayBorderColor = activeBefore ? getComputedStyle(activeBefore).borderTopColor : null;
            tile.click();
            const fresh = document.querySelector('.login-tile[data-login-day="1"]');
            const coins = document.getElementById('daily-coins');
            return {
              isTick: fresh?.classList.contains('is-tick') === true,
              anyTick: document.querySelectorAll('.login-tile.is-tick').length,
              countup: coins?.dataset.countupMs ?? null,
              coins: coins?.textContent,
              animation: fresh ? getComputedStyle(fresh).animationName : '',
              audio: (window.__loginAudioCalls || []).slice(),
              day: localStorage.getItem('nd.st.loginDay'),
              lastClaim: localStorage.getItem('nd.st.loginLastClaim'),
              sparks: JSON.parse(localStorage.getItem('neonDodge.save')).sparks,
              btnDisabled: document.getElementById('btn-login-track-claim')?.disabled,
              btnText: document.getElementById('btn-login-track-claim')?.innerText,
              next: document.getElementById('login-track-next')?.innerText,
              todayBorder,
              todayBorderColor,
            };
          });
          ok(res.audio.length === 1 && res.audio[0] === 'bonus', `${scope} rm: one short claim sound stays in Reduce Motion (${JSON.stringify(res.audio)})`);
          ok(!res.isTick && res.anyTick === 0 && res.animation === 'none', `${scope} rm: no tile tick`);
          ok(res.countup === null && Number(String(res.coins).replace(/[^0-9]/g, '')) === rmBase + 50, `${scope} rm: no count-up, amount appears at once (${res.coins})`);
          ok(res.day === '2' && res.lastClaim === '2026-12-15' && res.sparks === rmBase + 50, `${scope} rm: same keys and numbers (+50)`);
          ok(res.btnDisabled && res.btnText.includes(tx.claimed) && res.next.includes(tx.next(2)), `${scope} rm: same CLAIMED/next result`);
          ok(res.todayBorder === '2px' && res.todayBorderColor === 'rgb(46, 230, 214)', `${scope} rm: static today border stays 2px accent (${res.todayBorder} ${res.todayBorderColor})`);
        } finally {
          await context.close();
        }
      }
    }
  }

  console.log(`PASS login-track browser checks: ${checks}`);
} finally {
  await browser.close();
  server.kill();
}
