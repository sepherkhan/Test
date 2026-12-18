#!/usr/bin/env node
/**
 * Browser check for PASS K item 3 TODAY CARD (Home).
 * Run after `npm run build`: node tests/browser/today-card.mjs
 * Covers EN and zh-Hans at 343 px and 1024 px, Large text, Calm Play and
 * Reduce Motion static behavior, not-played/played/calm defaults, login
 * day/claimed/default, hidden rules, no red, no overflow, 48 px targets,
 * existing card order, read-only refresh and Play starting Daily Challenge only.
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-today-card.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-today-card');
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

async function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const port = probe.address().port;
      probe.close(() => resolve(port));
    });
  });
}

const PORT = Number(process.env.TODAY_CARD_PORT || (await freePort()));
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
const BASE_SAVE = {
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
  mute: false,
  muteAt: NOW,
  volSfx: 70,
  volMusic: 70,
  lang: 'en',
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
  calmPlay: false,
  calmPlayAt: NOW,
  textSize: 'm',
  contrast: false,
  oneThumb: false,
  haptics: false,
  hapticsAt: NOW,
  premiumPity: 0,
  premiumPityAt: NOW,
  onboarded: true,
  onboardedAt: NOW,
  badges: [],
  stats: { runs: 12, streak: 3, bestStreak: 4, lastPlayDate: '2026-12-18', matches: 2, wins: 1, sparksEarned: 10220 },
  badgeMigration: 1,
  updatedAt: NOW,
};

const COPY = {
  en: {
    title: 'Today',
    dailyNotPlayed: 'Daily Challenge: not played yet',
    dailyBest: (n) => `Daily Challenge: best ${n}`,
    dailyCalm: 'Daily Challenge: ready when you are',
    loginDay: (n) => `7-Day Login: day ${n}`,
    loginClaimed: '7-Day Login: claimed today',
    loginCalm: '7-Day Login: open Daily Hub to check',
    play: 'Play Daily Challenge',
    aria: 'Today card',
  },
  zh: {
    title: '今日',
    dailyNotPlayed: '每日挑战：今日未玩',
    dailyBest: (n) => `每日挑战：最佳 ${n}`,
    dailyCalm: '每日挑战：随时可玩',
    loginDay: (n) => `7 日登录：第 ${n} 天`,
    loginClaimed: '7 日登录：今日已领取',
    loginCalm: '7 日登录：打开每日中心查看',
    play: '开始每日挑战',
    aria: '今日卡片',
  },
};

function initScript(cfg) {
  const save = {
    ...BASE_SAVE,
    lang: cfg.lang,
    calmPlay: Boolean(cfg.calmPlay),
    textSize: cfg.largeText ? 'l' : 'm',
  };
  return `(() => { try {
    if (sessionStorage.getItem('__today_seeded')) return;
    localStorage.clear();
    const d = new Date();
    const today = [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
    const y = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1);
    const yesterday = [y.getFullYear(), String(y.getMonth() + 1).padStart(2, '0'), String(y.getDate()).padStart(2, '0')].join('-');
    window.__today = today;
    window.__yesterday = yesterday;
    localStorage.setItem('nd.lang', ${JSON.stringify(cfg.lang)});
    const s = ${JSON.stringify(save)};
    localStorage.setItem('neonDodge.save', JSON.stringify(s));
    localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
    localStorage.setItem('nd.newsSeen', 'passD-1');
    if (${cfg.calmPlay ? 'true' : 'false'}) localStorage.setItem('nd.calmPlay', 'true');
    else localStorage.removeItem('nd.calmPlay');
    if (${cfg.largeText ? 'true' : 'false'}) localStorage.setItem('nd.set.textSize', 'l');
    else localStorage.removeItem('nd.set.textSize');
    if (${cfg.tourDone === false ? 'true' : 'false'}) localStorage.removeItem('nd.tour.done');
    else localStorage.setItem('nd.tour.done', '1');
    if (${cfg.quietHub ? 'true' : 'false'}) localStorage.setItem('nd.set.quietHub', 'true');
    else localStorage.setItem('nd.set.quietHub', 'false');

    const daily = ${JSON.stringify(cfg.daily ?? null)};
    if (daily) {
      const tries = daily.tries ?? 0;
      const day = daily.day === 'today' ? today : daily.day === 'yesterday' ? yesterday : today;
      localStorage.setItem('nd.dcday', day + '|' + tries);
      if (daily.best !== null && daily.best !== undefined) localStorage.setItem('nd.dcbest', String(daily.best));
      else localStorage.removeItem('nd.dcbest');
    } else {
      localStorage.removeItem('nd.dcday');
      localStorage.removeItem('nd.dcbest');
    }

    const login = ${JSON.stringify(cfg.login ?? null)};
    if (login) {
      if (login.day !== null && login.day !== undefined) localStorage.setItem('nd.st.loginDay', String(login.day));
      else localStorage.removeItem('nd.st.loginDay');
      const claim = login.claim === 'today' ? today : login.claim === 'yesterday' ? yesterday : '';
      if (claim) localStorage.setItem('nd.st.loginLastClaim', claim);
      else localStorage.removeItem('nd.st.loginLastClaim');
    } else {
      localStorage.removeItem('nd.st.loginDay');
      localStorage.removeItem('nd.st.loginLastClaim');
    }
    sessionStorage.setItem('__today_seeded', '1');
  } catch (e) {} })();`;
}

let checks = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  checks++;
}
function eq(actual, expected, msg) {
  assert.equal(actual, expected, `${msg} (got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)})`);
  checks++;
}
function near(actual, expected, tol, msg) {
  ok(Math.abs(actual - expected) <= tol, `${msg} (got ${actual}, expected ${expected} +/- ${tol})`);
}

const chromium = await loadPlaywright();
const browser = await chromium.launch({
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
  env: libEnv(),
});
const contexts = [];

async function openApp(cfg) {
  const width = cfg.width ?? 343;
  const height = cfg.height ?? 760;
  const isMobile = width < 600;
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile,
    hasTouch: isMobile,
    deviceScaleFactor: 1,
  });
  contexts.push(context);
  await context.addInitScript(initScript(cfg));
  await context.route('**/api/**', async (route) => {
    const url = route.request().url();
    if (/\/api\/runs\/start(?:\?.*)?$/.test(url)) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, runId: 'test-run-ticket' }) });
      return;
    }
    await route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ ok: false }) });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  if (cfg.reducedMotion) await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err?.message ?? err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15_000,
  });
  return { context, page, errors };
}

async function cardState(page) {
  return page.evaluate(() => {
    const card = document.getElementById('today-card');
    const menu = document.querySelector('#screen-menu .menu');
    const q = (sel) => card?.querySelector(sel) ?? null;
    const text = (el) => (el ? (el.innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim() : '');
    const rect = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height };
    };
    const style = (el) => {
      if (!el) return null;
      const cs = getComputedStyle(el);
      return {
        color: cs.color,
        bg: cs.backgroundColor,
        borderTop: cs.borderTopColor,
        borderTopWidth: cs.borderTopWidth,
        paddingTop: cs.paddingTop,
        paddingRight: cs.paddingRight,
        paddingBottom: cs.paddingBottom,
        paddingLeft: cs.paddingLeft,
        fontSize: cs.fontSize,
        lineHeight: cs.lineHeight,
        whiteSpace: cs.whiteSpace,
        overflowWrap: cs.overflowWrap,
        overflow: cs.overflow,
        textOverflow: cs.textOverflow,
        textAlign: cs.textAlign,
        flexDirection: cs.flexDirection,
        animationName: cs.animationName,
        animationDuration: cs.animationDuration,
        transitionDuration: cs.transitionDuration,
        transform: cs.transform,
        opacity: cs.opacity,
        display: cs.display,
        visibility: cs.visibility,
      };
    };
    const overflow = (el) => {
      if (!el) return null;
      return {
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
        scrollHeight: el.scrollHeight,
        clientHeight: el.clientHeight,
        overflowX: el.scrollWidth > el.clientWidth + 1,
        overflowY: el.scrollHeight > el.clientHeight + 1,
      };
    };
    const title = q('#today-card-title');
    const daily = q('#today-daily');
    const login = q('#today-login');
    const button = q('#btn-today-play');
    const all = card ? [card, ...card.querySelectorAll('*')] : [];
    const animations = all.map((el) => {
      const cs = getComputedStyle(el);
      return {
        id: el.id,
        animationName: cs.animationName,
        animationDuration: cs.animationDuration,
        transitionDuration: cs.transitionDuration,
      };
    });
    const pseudoAnimated = all.some((el) => {
      const before = getComputedStyle(el, '::before');
      const after = getComputedStyle(el, '::after');
      return (
        (before.animationName && before.animationName !== 'none') ||
        (after.animationName && after.animationName !== 'none')
      );
    });
    const reds = all
      .map((el) => {
        const cs = getComputedStyle(el);
        return [cs.color, cs.backgroundColor, cs.borderTopColor, cs.borderBottomColor, cs.borderLeftColor, cs.borderRightColor];
      })
      .flat()
      .filter((v) => {
        const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(v || '');
        if (!m) return false;
        const [r, g, b] = [Number(m[1]), Number(m[2]), Number(m[3])];
        return r >= 150 && r > g * 1.45 && r > b * 1.45;
      });
    const children = menu ? Array.from(menu.children) : [];
    const indexOf = (pred) => children.findIndex(pred);
    const order = {
      backup: indexOf((el) => el.id === 'backup-reminder'),
      modes: indexOf((el) => el.classList.contains('mode-cards')),
      today: indexOf((el) => el.id === 'today-card'),
      bottom: indexOf((el) => el.classList.contains('menu-bottom')),
    };
    return {
      hidden: card?.hidden === true,
      display: card ? getComputedStyle(card).display : '',
      rect: rect(card),
      viewport: { w: window.innerWidth, h: window.innerHeight },
      docSW: document.documentElement.scrollWidth,
      bodySW: document.body.scrollWidth,
      title: { text: text(title), rect: rect(title), style: style(title), overflow: overflow(title) },
      daily: { text: text(daily), rect: rect(daily), style: style(daily), overflow: overflow(daily) },
      login: { text: text(login), rect: rect(login), style: style(login), overflow: overflow(login) },
      button: {
        text: text(button),
        rect: rect(button),
        style: style(button),
        overflow: overflow(button),
        disabled: !!button?.disabled,
      },
      aria: card?.getAttribute('aria-label') ?? null,
      cardStyle: style(card),
      cardOverflow: overflow(card),
      buttons: card ? card.querySelectorAll('button').length : 0,
      linksOrArt: card ? card.querySelectorAll('a, svg, img, picture').length : 0,
      cardText: text(card),
      animations,
      pseudoAnimated,
      webAnimations: card && typeof card.getAnimations === 'function' ? card.getAnimations({ subtree: true }).length : 0,
      reds: reds.length,
      order,
      backupPresent: !!document.getElementById('backup-reminder'),
      modeCardsPresent: document.querySelectorAll('.mode-cards .mode-card, .mode-cards .mode-card-quick').length,
      todayCardAnimated: animations.some(
        (a) =>
          (a.animationName && a.animationName !== 'none') ||
          (a.transitionDuration || '').split(',').some((v) => v.trim() !== '0s' && v.trim() !== ''),
      ),
    };
  });
}

function assertStatic(s, scope) {
  eq(s.todayCardAnimated, false, `${scope}: card and children have no CSS animation or transition`);
  eq(s.pseudoAnimated, false, `${scope}: card has no pseudo-element animation`);
  eq(s.webAnimations, 0, `${scope}: no active Web Animations on the card`);
  eq(s.cardStyle?.animationName, 'none', `${scope}: card animation-name none`);
  eq(s.cardStyle?.transitionDuration, '0s', `${scope}: card transition-duration 0s`);
}

function assertLayout(s, { width, scope }) {
  ok(s.rect && s.rect.w > 0 && s.rect.h > 0, `${scope}: card has a visible box`);
  ok(s.docSW <= s.viewport.w + 1, `${scope}: no document horizontal overflow (${s.docSW} > ${s.viewport.w})`);
  ok(s.bodySW <= s.viewport.w + 1, `${scope}: no body horizontal overflow`);
  ok(s.rect.left >= -1 && s.rect.right <= width + 1, `${scope}: card fits viewport width`);
  if (width === 343) {
    near(s.rect.w, 311, 1.5, `${scope}: 343 px card is 311 px wide (16 px side gutters)`);
    near(s.rect.left, 16, 1.5, `${scope}: 343 px card left gutter 16 px`);
    near(width - s.rect.right, 16, 1.5, `${scope}: 343 px card right gutter 16 px`);
  } else {
    near(s.rect.w, 720, 1.5, `${scope}: 1024 px card capped at 720 px`);
    near((s.rect.left + s.rect.right) / 2, width / 2, 2, `${scope}: 1024 px card is centered`);
  }
  eq(s.cardStyle?.display, 'flex', `${scope}: card is visible flex`);
  eq(s.cardStyle?.flexDirection, 'column', `${scope}: one column`);
  eq(s.cardStyle?.paddingLeft, '16px', `${scope}: left padding 16 px`);
  eq(s.cardStyle?.paddingRight, '16px', `${scope}: right padding 16 px`);
  ok(parseFloat(s.cardStyle?.paddingTop) >= 16, `${scope}: top padding >= 16 px`);
  ok(parseFloat(s.cardStyle?.paddingBottom) >= 16, `${scope}: bottom padding >= 16 px plus safe area`);
  eq(s.buttons, 1, `${scope}: exactly one button in the card`);
  eq(s.linksOrArt, 0, `${scope}: card has no links or images`);
  ok(s.button.rect && s.button.rect.w >= 48, `${scope}: Play target width >= 48 px (${s.button.rect?.w})`);
  ok(s.button.rect && s.button.rect.h >= 48, `${scope}: Play target height >= 48 px (${s.button.rect?.h})`);
  ok(s.button.rect.left >= s.rect.left - 1 && s.button.rect.right <= s.rect.right + 1, `${scope}: button inside card`);
  for (const key of ['title', 'daily', 'login', 'button']) {
    const item = s[key];
    ok(item.overflow && !item.overflow.overflowX, `${scope}: ${key} has no horizontal clipping`);
    ok(item.overflow && !item.overflow.overflowY, `${scope}: ${key} is not vertically clipped`);
    ok(item.style.whiteSpace === 'normal', `${scope}: ${key} wraps (${item.style.whiteSpace})`);
    ok(item.style.textOverflow !== 'ellipsis', `${scope}: ${key} has no ellipsis`);
  }
  ok(parseFloat(s.title.rect.top) < parseFloat(s.daily.rect.top), `${scope}: title above daily line`);
  ok(parseFloat(s.daily.rect.top) <= parseFloat(s.login.rect.top), `${scope}: daily line above login line`);
  ok(parseFloat(s.login.rect.bottom) <= parseFloat(s.button.rect.top) + 1, `${scope}: login line above Play button`);
  ok(s.order.backup >= 0 && s.order.modes > s.order.backup, `${scope}: backup reminder before mode cards`);
  ok(s.order.today > s.order.modes, `${scope}: Today card after mode cards`);
  ok(s.order.bottom > s.order.today, `${scope}: menu-bottom still after Today card`);
  eq(s.backupPresent, true, `${scope}: backup reminder card still present`);
  eq(s.modeCardsPresent, 4, `${scope}: four mode cards still present`);
  eq(s.reds, 0, `${scope}: no red computed colors in the card`);
  eq(s.cardOverflow?.overflowX, false, `${scope}: card has no horizontal overflow`);
}

function assertPalette(s, scope) {
  eq(s.cardStyle?.bg, 'rgb(20, 16, 46)', `${scope}: card background #14102E`);
  eq(s.title.style?.color, 'rgb(244, 241, 255)', `${scope}: title #F4F1FF`);
  eq(s.login.style?.color, 'rgb(169, 163, 201)', `${scope}: login line #A9A3C9`);
  eq(s.button.style?.bg, 'rgb(53, 242, 255)', `${scope}: button #35F2FF`);
  eq(s.button.style?.color, 'rgb(20, 16, 46)', `${scope}: button text #14102E`);
  eq(s.cardStyle?.borderTop, 'rgb(53, 242, 255)', `${scope}: card border accent #35F2FF`);
}

function assertCopy(s, lang, expected, scope) {
  const c = COPY[lang];
  eq(s.aria, c.aria, `${scope}: screen reader label`);
  eq(s.title.text, c.title, `${scope}: title`);
  eq(s.daily.text, expected.daily, `${scope}: daily line`);
  eq(s.login.text, expected.login, `${scope}: login line`);
  eq(s.button.text, c.play, `${scope}: button label`);
  ok(s.cardText.includes(expected.daily) && s.cardText.includes(expected.login), `${scope}: card text shows state`);
  ok(!/weekly|周目标/i.test(s.cardText), `${scope}: no weekly goal line`);
  ok(!/SPARKS|火花/i.test(s.cardText), `${scope}: no SPARKS copy`);
  ok(!/\bclaim\b|\b领取\b/i.test(s.cardText), `${scope}: no separate claim action copy`);
}

async function storageSnapshot(page) {
  return page.evaluate(() => {
    const out = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k !== null) out[k] = localStorage.getItem(k);
    }
    return out;
  });
}

async function waitMenu(page) {
  await page.waitForFunction(() => window.__neonDodge?.debugState().screen === 'menu', { timeout: 10_000 });
}

try {
  // -------------------------------------------------------------------------
  // 1. EN and zh at 343 and 1024: not-played/login-day, played/claimed, Large text.
  // -------------------------------------------------------------------------
  for (const width of [343, 1024]) {
    for (const lang of ['en', 'zh']) {
      const c = COPY[lang];

      // Goal not reached: Daily not played yet, 7-Day Login on a real day.
      {
        const scope = `${width}-${lang}-not-reached`;
        const { context, page, errors } = await openApp({
          width,
          height: width === 343 ? 760 : 768,
          lang,
          daily: { tries: 0, best: null },
          login: { day: 2, claim: 'yesterday' },
        });
        const s = await cardState(page);
        eq(s.hidden, false, `${scope}: Today card visible`);
        eq(s.display, 'flex', `${scope}: Today card display flex`);
        assertCopy(s, lang, { daily: c.dailyNotPlayed, login: c.loginDay(2) }, scope);
        assertLayout(s, { width, scope });
        assertPalette(s, scope);
        assertStatic(s, scope);
        eq(s.button.disabled, false, `${scope}: Play enabled`);

        // Refresh is read-only: the card refresh and debug date refresh write nothing.
        const before = await storageSnapshot(page);
        const timersBefore = await page.evaluate(() => {
          window.__timerCalls = 0;
          const st = window.setTimeout;
          const si = window.setInterval;
          window.setTimeout = function (...args) {
            window.__timerCalls++;
            return st.apply(this, args);
          };
          window.setInterval = function (...args) {
            window.__timerCalls++;
            return si.apply(this, args);
          };
          return 0;
        });
        void timersBefore;
        await page.evaluate(() => window.__neonDodge.debugSetToday(window.__today));
        await page.waitForTimeout(100);
        const after = await storageSnapshot(page);
        assert.deepEqual(after, before, `${scope}: refresh writes no storage key`);
        const timerCalls = await page.evaluate(() => window.__timerCalls);
        eq(timerCalls, 0, `${scope}: Today card refresh starts no timer`);

        // Large text: labels grow, wrap if needed, do not truncate, and still fit.
        const dailyFontBefore = parseFloat(s.daily.style.fontSize);
        const buttonHeightBefore = s.button.rect.h;
        await page.locator('#btn-settings').click();
        await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'settings', { timeout: 10_000 });
        await page.locator('#set-text-l').click();
        await page.waitForFunction(() => document.documentElement.dataset.textSize === 'l', { timeout: 10_000 });
        await page.locator('#btn-settings-close').click();
        await waitMenu(page);
        await page.waitForFunction(() => !document.getElementById('today-card')?.hidden, { timeout: 10_000 });
        const large = await cardState(page);
        assertCopy(large, lang, { daily: c.dailyNotPlayed, login: c.loginDay(2) }, `${scope}-large`);
        assertLayout(large, { width, scope: `${scope}-large` });
        assertPalette(large, scope);
        assertStatic(large, `${scope}-large`);
        ok(parseFloat(large.daily.style.fontSize) > dailyFontBefore, `${scope}: Large text grows the line text`);
        ok(large.button.rect.h >= buttonHeightBefore - 0.5 && large.button.rect.h >= 48, `${scope}: Large text keeps a >=48 px Play button`);
        eq(errors.length, 0, `${scope}: no page errors (${errors.join('; ')})`);
        await context.close();
      }

      // Goal reached: Daily best today and 7-Day Login claimed today.
      {
        const scope = `${width}-${lang}-reached`;
        const { context, page, errors } = await openApp({
          width,
          height: width === 343 ? 760 : 768,
          lang,
          daily: { tries: 2, best: 4321 },
          login: { day: 4, claim: 'today' },
        });
        const s = await cardState(page);
        eq(s.hidden, false, `${scope}: Today card visible`);
        assertCopy(s, lang, { daily: c.dailyBest(4321), login: c.loginClaimed }, scope);
        assertLayout(s, { width, scope });
        assertPalette(s, scope);
        assertStatic(s, scope);
        eq(s.button.disabled, false, `${scope}: Play enabled with one try left`);
        eq(errors.length, 0, `${scope}: no page errors (${errors.join('; ')})`);
        await context.close();
      }
    }
  }

  // -------------------------------------------------------------------------
  // 2. Calm default copy when keys are missing.
  // -------------------------------------------------------------------------
  for (const width of [343, 1024]) {
    const lang = width === 343 ? 'en' : 'zh';
    const c = COPY[lang];
    const scope = `${width}-${lang}-calm-default`;
    const { context, page, errors } = await openApp({ width, height: width === 343 ? 760 : 768, lang });
    const s = await cardState(page);
    eq(s.hidden, false, `${scope}: Today card visible with calm defaults`);
    assertCopy(s, lang, { daily: c.dailyCalm, login: c.loginCalm }, scope);
    assertLayout(s, { width, scope });
    assertPalette(s, scope);
    assertStatic(s, scope);
    eq(s.button.disabled, false, `${scope}: Play enabled`);
    eq(errors.length, 0, `${scope}: no page errors (${errors.join('; ')})`);
    await context.close();
  }

  // -------------------------------------------------------------------------
  // 3. Calm Play and Reduce Motion stay static; Reduce Motion wins.
  // -------------------------------------------------------------------------
  {
    const scope = '343-en-calm';
    const { context, page, errors } = await openApp({
      width: 343,
      lang: 'en',
      calmPlay: true,
      daily: { tries: 1, best: 900 },
      login: { day: 3, claim: 'yesterday' },
    });
    await page.waitForFunction(() => document.getElementById('app')?.dataset.calm === 'true', { timeout: 10_000 });
    const s = await cardState(page);
    eq(s.hidden, false, `${scope}: card visible under Calm Play`);
    assertCopy(s, 'en', { daily: COPY.en.dailyBest(900), login: COPY.en.loginDay(3) }, scope);
    assertLayout(s, { width: 343, scope });
    assertStatic(s, scope);
    const first = s.rect;
    await page.waitForTimeout(250);
    const again = await cardState(page);
    assert.deepEqual(again.rect, first, `${scope}: card stays still over time`);
    eq(errors.length, 0, `${scope}: no page errors (${errors.join('; ')})`);
    await context.close();
  }
  {
    const scope = '1024-zh-reduce-motion';
    const { context, page, errors } = await openApp({
      width: 1024,
      height: 768,
      lang: 'zh',
      reducedMotion: true,
      daily: { tries: 0, best: null },
      login: { day: 6, claim: 'yesterday' },
    });
    await page.waitForFunction(() => document.getElementById('app')?.dataset.reduceMotion === 'true', { timeout: 10_000 });
    const s = await cardState(page);
    eq(s.hidden, false, `${scope}: card visible under Reduce Motion`);
    assertCopy(s, 'zh', { daily: COPY.zh.dailyNotPlayed, login: COPY.zh.loginDay(6) }, scope);
    assertLayout(s, { width: 1024, scope });
    assertStatic(s, scope);
    const first = s.rect;
    await page.waitForTimeout(250);
    const again = await cardState(page);
    assert.deepEqual(again.rect, first, `${scope}: card stays still over time`);
    eq(errors.length, 0, `${scope}: no page errors (${errors.join('; ')})`);
    await context.close();
  }
  {
    const scope = '343-en-calm-and-reduce-motion';
    const { context, page, errors } = await openApp({
      width: 343,
      lang: 'en',
      calmPlay: true,
      reducedMotion: true,
      daily: { tries: 1, best: 900 },
      login: { day: 3, claim: 'yesterday' },
    });
    await page.waitForFunction(
      () =>
        document.getElementById('app')?.dataset.calm === 'true' &&
        document.getElementById('app')?.dataset.reduceMotion === 'true',
      { timeout: 10_000 },
    );
    const s = await cardState(page);
    eq(s.hidden, false, `${scope}: card visible with both modes`);
    assertStatic(s, scope);
    assertLayout(s, { width: 343, scope });
    eq(errors.length, 0, `${scope}: no page errors (${errors.join('; ')})`);
    await context.close();
  }

  // -------------------------------------------------------------------------
  // 4. Hidden rules: quietHub on, tour.done not true.
  // -------------------------------------------------------------------------
  {
    const scope = 'quietHub-on';
    const { context, page, errors } = await openApp({
      width: 343,
      lang: 'en',
      quietHub: true,
      daily: { tries: 1, best: 900 },
      login: { day: 3, claim: 'yesterday' },
    });
    const s = await cardState(page);
    eq(s.hidden, true, `${scope}: Today card hidden when nd.set.quietHub is true`);
    eq(s.display, 'none', `${scope}: hidden card has display none`);
    eq(errors.length, 0, `${scope}: no page errors (${errors.join('; ')})`);
    await context.close();
  }
  {
    const scope = 'tour-not-done';
    const { context, page, errors } = await openApp({
      width: 343,
      lang: 'en',
      tourDone: false,
      daily: { tries: 1, best: 900 },
      login: { day: 3, claim: 'yesterday' },
    });
    const s = await cardState(page);
    eq(s.hidden, true, `${scope}: Today card hidden when nd.tour.done is not true`);
    eq(s.display, 'none', `${scope}: hidden card has display none`);
    eq(errors.length, 0, `${scope}: no page errors (${errors.join('; ')})`);
    await context.close();
  }

  // -------------------------------------------------------------------------
  // 5. Play button: starts today's Daily Challenge only; no claim/sparks/extras.
  // -------------------------------------------------------------------------
  for (const [width, lang] of [[343, 'en'], [1024, 'zh']]) {
    const scope = `${width}-${lang}-play`;
    const { context, page, errors } = await openApp({
      width,
      height: width === 343 ? 760 : 768,
      lang,
      daily: { tries: 1, best: 420 },
      login: { day: 3, claim: 'yesterday' },
    });
    const today = await page.evaluate(() => window.__today);
    const before = await storageSnapshot(page);
    const beforeState = await page.evaluate(() => {
      const d = window.__neonDodge.debugState();
      return { coins: d.coins, claims: JSON.stringify(d.save.dailyHub.claims), sparks: d.save.sparks };
    });
    await page.locator('#btn-today-play').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'playing', { timeout: 10_000 });
    const after = await storageSnapshot(page);
    const afterState = await page.evaluate(() => {
      const d = window.__neonDodge.debugState();
      return {
        screen: d.screen,
        coins: d.coins,
        claims: JSON.stringify(d.save.dailyHub.claims),
        sparks: d.save.sparks,
        dailyActive: d.dailyChallenge.active,
        dailyDate: d.dailyChallenge.dateKey,
        todayCardVisible: d.todayCard.visible,
      };
    });
    eq(afterState.screen, 'playing', `${scope}: Play starts the Daily Challenge run`);
    eq(afterState.dailyActive, true, `${scope}: Daily Challenge active`);
    eq(afterState.dailyDate, today, `${scope}: Daily Challenge uses today's date`);
    eq(afterState.coins, beforeState.coins, `${scope}: no SPARKS change`);
    eq(afterState.sparks, beforeState.sparks, `${scope}: save SPARKS unchanged`);
    eq(afterState.claims, beforeState.claims, `${scope}: no Daily Hub claim`);
    eq(afterState.todayCardVisible, false, `${scope}: Today card hidden during the run`);
    eq(after['nd.st.loginDay'], before['nd.st.loginDay'], `${scope}: loginDay unchanged`);
    eq(after['nd.st.loginLastClaim'], before['nd.st.loginLastClaim'], `${scope}: loginLastClaim unchanged`);
    eq(after['nd.dcday'], `${today}|2`, `${scope}: existing Daily Challenge try key advances by one`);
    eq(after['nd.dcbest'], '420', `${scope}: real best score unchanged`);
    const changed = Object.keys(after).filter((k) => after[k] !== before[k]).sort();
    eq(JSON.stringify(changed), JSON.stringify(['nd.dcday', 'nd.st.last']), `${scope}: only existing Daily start keys change`);
    const newKeys = Object.keys(after).filter((k) => !(k in before));
    eq(JSON.stringify(newKeys), JSON.stringify(['nd.st.last']), `${scope}: no new Today-card key added`);
    ok(!Object.keys(after).some((k) => /today/i.test(k)), `${scope}: no Today-card storage key`);
    eq(errors.length, 0, `${scope}: no page errors (${errors.join('; ')})`);
    await context.close();
  }

  // -------------------------------------------------------------------------
  // 6. Disabled Play when all three tries are used; calm best still shown.
  // -------------------------------------------------------------------------
  {
    const scope = '343-en-tries-done';
    const { context, page, errors } = await openApp({
      width: 343,
      lang: 'en',
      daily: { tries: 3, best: 900 },
      login: { day: 4, claim: 'today' },
    });
    const s = await cardState(page);
    eq(s.hidden, false, `${scope}: card visible`);
    assertCopy(s, 'en', { daily: COPY.en.dailyBest(900), login: COPY.en.loginClaimed }, scope);
    eq(s.button.disabled, true, `${scope}: Play disabled after 3 tries`);
    eq(errors.length, 0, `${scope}: no page errors (${errors.join('; ')})`);
    await context.close();
  }

  console.log(`Today card browser checks passed: ${checks} assertions.`);
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  for (const context of contexts) {
    try {
      await context.close();
    } catch {}
  }
  await browser.close().catch(() => {});
  server.kill();
}
