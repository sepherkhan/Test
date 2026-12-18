#!/usr/bin/env node
/**
 * Browser check for PASS J item 5: FIRST-RUN GUIDE REFRESH.
 * Run after `npm run build`: node tests/browser/first-run-refresh.mjs
 * Covers EN/zh at 343 and 1024 px, Large text, Calm Play and Reduce Motion static,
 * first-run seen once and not shown again, old saves, Start/Skip, close mid-guide,
 * no red, offline and no storage writes beyond nd.tour.done.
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
  if (!env.FONTCONFIG_FILE && fs.existsSync(path.join(libRoot, 'usr', 'share', 'fonts'))) {
    const conf = path.join(os.tmpdir(), 'neon-fonts-first-run.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-first-run');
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
await waitForServer();

const NOW = Date.UTC(2026, 11, 18, 10, 0, 0);
const OLD_SAVE = {
  v: 3,
  best: 4321,
  bestSteady: 0,
  sparks: 120,
  sparksAt: NOW,
  dupRefundTotal: 0,
  dupCount: 0,
  owned: ['ship-starhopper'],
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
  volSfx: 70,
  volSfxAt: NOW,
  volMusic: 70,
  volMusicAt: NOW,
  muted: false,
  mutedAt: NOW,
  mute: false,
  muteAt: NOW,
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
  stats: { runs: 12, streak: 3, bestStreak: 4, lastPlayDate: '2026-12-18', matches: 2, wins: 1, sparksEarned: 10220 },
  badgeMigration: 1,
  calmPlay: false,
  calmPlayAt: NOW,
  calmSofter: false,
  calmSofterAt: NOW,
  calmNoBg: false,
  calmNoBgAt: NOW,
  calmSteady: false,
  calmSteadyAt: NOW,
  textSize: 'm',
  textSizeAt: NOW,
  contrast: false,
  contrastAt: NOW,
  oneThumb: false,
  oneThumbAt: NOW,
  updatedAt: NOW,
};

const COPY = {
  en: {
    cards: [
      ['Move', 'Drag anywhere to move your ship. Dodge the shapes. Hard parts slow down first, so you can read them.'],
      ['Calm Play', 'Calm Play keeps the screen still. Turn it on any time in Settings. The game never starts by itself.'],
      ['One-thumb', 'All buttons sit near the bottom of the screen. You can play with one thumb.'],
    ],
    next: 'Next',
    start: 'Start First Run',
    skip: 'Skip',
    progress: ['1 of 3', '2 of 3', '3 of 3'],
    word: 'Drag',
  },
  zh: {
    cards: [
      ['移动', '在屏幕上拖动来移动飞船。躲开障碍。难点会先慢下来，让你看清再通过。'],
      ['平静模式', '平静模式让画面保持静止。随时可以在设置中开启。游戏不会自己开始。'],
      ['单手玩', '所有按钮都在屏幕下方。用一只手的大拇指就能玩。'],
    ],
    next: '下一步',
    start: '开始第一局',
    skip: '跳过',
    progress: ['1/3', '2/3', '3/3'],
    word: '拖动',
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
function near(actual, expected, tol, msg) {
  assert.ok(Math.abs(actual - expected) <= tol, `${msg} (got ${actual}, expected ${expected} ± ${tol})`);
  checks++;
}

async function openApp(browser, options = {}) {
  const {
    width = 343,
    height = 740,
    lang = 'en',
    mode = 'fresh',
    largeText = false,
    calm = false,
    reducedMotion = 'no-preference',
  } = options;
  const isMobile = width < 600;
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile,
    hasTouch: isMobile,
    deviceScaleFactor: 1,
    reducedMotion,
  });
  await context.addInitScript(`(() => { try {
    const mode = ${JSON.stringify(mode)};
    localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
    if (localStorage.getItem('nd.newsSeen') === null) localStorage.setItem('nd.newsSeen', 'passD-1');
    if (${JSON.stringify(largeText)} && localStorage.getItem('nd.set.textSize') === null) localStorage.setItem('nd.set.textSize', 'l');
    if (${JSON.stringify(calm)} && localStorage.getItem('nd.calmPlay') === null) localStorage.setItem('nd.calmPlay', 'true');
    if ((mode === 'old-done' || mode === 'old-absent') && !localStorage.getItem('neonDodge.save')) {
      const s = ${JSON.stringify(OLD_SAVE)};
      localStorage.setItem('neonDodge.save', JSON.stringify(s));
      localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
      localStorage.setItem('nd.seenIntro', 'true');
      localStorage.setItem('nd.tutDone', 'true');
      if (mode === 'old-done') localStorage.setItem('nd.tour.done', '1');
    }
  } catch (e) {} })();`);
  const external = [];
  await context.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith(base + '/api/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'offline' }) });
    if (url.startsWith(base)) return route.continue();
    external.push(url);
    return route.abort();
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !msg.text().includes('net::ERR')) errors.push(msg.text());
  });
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForFunction(
    () => !!window.__neonDodge && ['launch', 'menu'].includes(document.getElementById('app')?.dataset.state),
    null,
    { timeout: 15_000 },
  );
  return { context, page, errors, external };
}

async function waitGuideOpen(page) {
  await page.waitForFunction(
    () =>
      window.__neonDodge.debugState().screen === 'menu' &&
      window.__neonDodge.debugState().calmTour?.open === true &&
      document.getElementById('calm-tour')?.hidden === false,
    null,
    { timeout: 10_000 },
  );
  await wait(150);
}

async function toHomeFreshGuide(page) {
  const state = await page.evaluate(() => document.getElementById('app')?.dataset.state);
  if (state === 'launch') {
    await page.locator('#btn-launch-start').click();
  }
  await waitGuideOpen(page);
}

async function toHomeNoGuide(page) {
  const state = await page.evaluate(() => document.getElementById('app')?.dataset.state);
  if (state === 'launch') {
    await page.locator('#btn-launch-start').click();
  }
  await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu', null, { timeout: 10_000 });
  await wait(300);
}

async function waitNoGuide(page) {
  await page.waitForFunction(
    () => window.__neonDodge.debugState().screen === 'menu' && document.getElementById('calm-tour')?.hidden === true,
    null,
    { timeout: 10_000 },
  );
  await wait(300);
  eq(await page.evaluate(() => window.__neonDodge.debugState().calmTour.open), false, 'guide is not open');
}

async function readGuide(page) {
  return page.evaluate(() => {
    const root = document.getElementById('calm-tour');
    const card = document.getElementById('calm-tour-card');
    const title = document.getElementById('calm-tour-title');
    const body = document.getElementById('calm-tour-body');
    const text = document.getElementById('calm-tour-text');
    const progress = document.getElementById('calm-tour-progress');
    const next = document.getElementById('btn-calm-tour-next');
    const skip = document.getElementById('btn-calm-tour-skip');
    const word = document.getElementById('calm-tour-visual-word');
    const visual = card?.querySelector('.calm-tour__visual');
    const r = (el) => {
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { x: b.x, y: b.y, left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height };
    };
    const cs = (el) => (el ? getComputedStyle(el) : null);
    const parse = (t) => {
      const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(String(t || ''));
      return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
    };
    const isRed = (rgb) => {
      if (!rgb) return false;
      const [r0, g0, b0] = rgb;
      if (r0 < 130) return false;
      const max = Math.max(r0, g0, b0);
      const min = Math.min(r0, g0, b0);
      const d = max - min;
      if (d === 0) return false;
      let hue = max === r0 ? ((g0 - b0) / d) % 6 : max === g0 ? (b0 - r0) / d + 2 : (r0 - g0) / d + 4;
      hue *= 60;
      if (hue < 0) hue += 360;
      return hue <= 25 || hue >= 305;
    };
    const reds = [];
    if (root) {
      for (const el of [root, ...root.querySelectorAll('*')]) {
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        for (const prop of ['color', 'backgroundColor', 'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor', 'outlineColor']) {
          if (isRed(parse(style[prop]))) reds.push({ el: el.id || el.className || el.tagName, prop, val: style[prop] });
        }
        if (el.tagName.toLowerCase() === 'svg' || el.closest('svg')) {
          for (const attr of ['fill', 'stroke']) {
            const raw = el.getAttribute(attr);
            if (/^#[0-9a-f]{6}$/i.test(raw || '')) {
              const n = parseInt(raw.slice(1), 16);
              if (isRed([(n >> 16) & 255, (n >> 8) & 255, n & 255])) reds.push({ el: el.tagName, prop: attr, val: raw });
            }
          }
        }
      }
    }
    const visuals = {};
    for (const id of ['move', 'calm', 'thumb']) {
      const el = document.getElementById('calm-tour-visual-' + id);
      const svg = el?.querySelector('svg');
      visuals[id] = {
        visible: !!el && !el.hidden && cs(el).display !== 'none',
        rect: r(el),
        svgHidden: svg?.getAttribute('aria-hidden') === 'true',
        svgFocusable: svg?.getAttribute('focusable') ?? '',
        fills: svg ? Array.from(svg.querySelectorAll('[fill]')).map((n) => n.getAttribute('fill')) : [],
        strokes: svg ? Array.from(svg.querySelectorAll('[stroke]')).map((n) => n.getAttribute('stroke')) : [],
        images: svg ? svg.querySelectorAll('img, image').length : 0,
      };
    }
    const data = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k !== null) data[k] = localStorage.getItem(k);
    }
    const storage = {};
    for (const k of Object.keys(data).sort()) storage[k] = data[k];
    return {
      visible: !!root && !root.hidden && cs(root).display !== 'none',
      root: r(root),
      card: r(card),
      titleRect: r(title),
      visualRect: r(visual),
      bodyRect: r(body),
      textRect: r(text),
      progressRect: r(progress),
      nextRect: r(next),
      skipRect: r(skip),
      title: title?.textContent?.trim() || '',
      text: text?.textContent?.trim() || '',
      progress: progress?.textContent?.trim() || '',
      nextText: next?.textContent?.trim() || '',
      skipText: skip?.textContent?.trim() || '',
      word: word?.textContent?.trim() || '',
      step: card?.dataset.step || '',
      cardId: card?.dataset.card || '',
      titleTabindex: title?.getAttribute('tabindex'),
      bodyTabindex: body?.getAttribute('tabindex'),
      activeId: document.activeElement?.id || '',
      visuals,
      visualAriaHidden: visual?.getAttribute('aria-hidden'),
      visualTabindexes: visual ? visual.querySelectorAll('[tabindex]').length : -1,
      skipVisible: !!skip && !skip.hidden && cs(skip).display !== 'none' && r(skip).width > 0,
      nextVisible: !!next && cs(next).display !== 'none' && r(next).width > 0,
      nextStyle: { height: r(next)?.height, minHeight: cs(next).minHeight, background: cs(next).backgroundColor, color: cs(next).color },
      skipStyle: { height: r(skip)?.height, minHeight: cs(skip).minHeight },
      titleStyle: { tabindex: title?.getAttribute('tabindex'), outlineWidth: cs(title).outlineWidth, outlineStyle: cs(title).outlineStyle, outlineColor: cs(title).outlineColor },
      rootStyle: { position: cs(root).position, padding: cs(root).padding, background: cs(root).backgroundColor, animation: cs(root).animationName, transition: cs(root).transitionDuration },
      cardStyle: {
        width: r(card)?.width,
        padding: cs(card).padding,
        maxWidth: cs(card).maxWidth,
        maxHeight: cs(card).maxHeight,
        overflowY: cs(card).overflowY,
        overflowX: cs(card).overflowX,
        scrollWidth: card?.scrollWidth,
        clientWidth: card?.clientWidth,
        scrollHeight: card?.scrollHeight,
        clientHeight: card?.clientHeight,
        animation: cs(card).animationName,
        transition: cs(card).transitionDuration,
        display: cs(card).display,
        flexDirection: cs(card).flexDirection,
      },
      actionsStyle: { flexDirection: cs(card?.querySelector('.calm-tour__actions'))?.flexDirection },
      buttons: {
        nextScrollWidth: next?.scrollWidth,
        nextClientWidth: next?.clientWidth,
        skipScrollWidth: skip?.scrollWidth,
        skipClientWidth: skip?.clientWidth,
      },
      ariaLive: root ? root.querySelectorAll('[aria-live]').length : -1,
      progressAriaLive: progress?.getAttribute('aria-live'),
      progressRole: progress?.getAttribute('role'),
      docOverflowX: document.documentElement.scrollWidth - window.innerWidth,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      reds,
      storage,
      flag: localStorage.getItem('nd.tour.done'),
      debug: window.__neonDodge.debugState().calmTour,
      screen: window.__neonDodge.debugState().screen,
      time: window.__neonDodge.debugState().time,
      onboarding: window.__neonDodge.debugState().onboarding,
      audioPlayed: window.__neonDodge.debugState().audio.played,
      reducedMotion: window.__neonDodge.debugState().reducedMotion,
      appCalm: document.getElementById('app')?.dataset.calmPlay,
      appCalmMaster: document.getElementById('app')?.dataset.calm,
      appReduceSetting: document.getElementById('app')?.dataset.reduceMotionSetting,
      htmlTextSize: document.documentElement.dataset.textSize,
      saveVersion: (() => {
        try {
          return JSON.parse(localStorage.getItem('neonDodge.save') || '{}').v;
        } catch {
          return null;
        }
      })(),
    };
  });
}

function checkCard(snap, { lang, width, height, step, prevSkipRect }) {
  const spec = COPY[lang];
  const [title, body] = spec.cards[step - 1];
  const label = `${lang} ${width}px card ${step}`;
  ok(snap.visible, `${label}: guide visible`);
  eq(snap.title, title, `${label}: title`);
  eq(snap.text, body, `${label}: body`);
  eq(snap.progress, spec.progress[step - 1], `${label}: progress`);
  eq(snap.nextText, step === 3 ? spec.start : spec.next, `${label}: primary label`);
  eq(snap.skipText, spec.skip, `${label}: Skip label`);
  eq(snap.step, String(step), `${label}: step`);
  eq(snap.activeId, 'calm-tour-title', `${label}: title has focus`);
  eq(snap.titleTabindex, '-1', `${label}: title tabindex -1`);
  eq(snap.bodyTabindex, '0', `${label}: body tabindex 0`);
  eq(snap.visualAriaHidden, 'true', `${label}: visual container aria-hidden`);
  eq(snap.visualTabindexes, 0, `${label}: no visual in tab order`);
  eq(snap.ariaLive, 0, `${label}: no aria-live inside guide`);
  eq(snap.progressAriaLive, null, `${label}: progress is plain text`);
  eq(snap.progressRole, null, `${label}: progress has no live/status role`);
  ok(snap.skipVisible, `${label}: Skip always visible`);
  ok(snap.nextVisible, `${label}: primary visible`);
  ok(snap.skipRect.top >= snap.nextRect.bottom - 1, `${label}: Skip sits below primary`);
  ok(snap.nextStyle.height >= 48 - 0.5, `${label}: primary >= 48 px (${snap.nextStyle.height})`);
  ok(snap.skipStyle.height >= 48 - 0.5, `${label}: Skip >= 48 px (${snap.skipStyle.height})`);
  if (prevSkipRect) {
    near(snap.skipRect.x, prevSkipRect.x, 0.6, `${label}: Skip same x as card 1`);
    near(snap.skipRect.y, prevSkipRect.y, 0.6, `${label}: Skip same y as card 1`);
    near(snap.skipRect.width, prevSkipRect.width, 0.6, `${label}: Skip same width as card 1`);
    near(snap.skipRect.height, prevSkipRect.height, 0.6, `${label}: Skip same height as card 1`);
  }
  for (const id of ['move', 'calm', 'thumb']) {
    eq(snap.visuals[id].visible, id === ['move', 'calm', 'thumb'][step - 1], `${label}: only ${id === 'move' ? 'move' : id} visual visibility`);
    eq(snap.visuals[id].svgHidden, true, `${label}: ${id} svg aria-hidden`);
    eq(snap.visuals[id].images, 0, `${label}: ${id} has no images`);
  }
  const currentVisual = snap.visuals[['move', 'calm', 'thumb'][step - 1]];
  ok(currentVisual.fills.includes('#0B0A1F'), `${label}: visual has #0B0A1F`);
  ok(currentVisual.fills.includes('#1F1A42'), `${label}: visual has #1F1A42`);
  ok(currentVisual.fills.includes('#35F2FF') || currentVisual.strokes.includes('#35F2FF'), `${label}: visual has #35F2FF`);
  ok(currentVisual.fills.includes('#F4F1FF') || currentVisual.strokes.includes('#F4F1FF'), `${label}: visual has #F4F1FF`);
  if (step === 1) eq(snap.word, spec.word, `${label}: Drag word under frame`);
  eq(snap.rootStyle.position, 'fixed', `${label}: fixed scrim`);
  ok(snap.rootStyle.background.startsWith('rgba('), `${label}: scrim has backdrop`);
  eq(snap.rootStyle.padding, '16px', `${label}: scrim 16 px padding`);
  eq(snap.cardStyle.padding, '16px', `${label}: card 16 px padding`);
  eq(snap.cardStyle.animation, 'none', `${label}: card has no animation`);
  eq(snap.cardStyle.transition, '0s', `${label}: card has no transition`);
  eq(snap.rootStyle.animation, 'none', `${label}: scrim has no animation`);
  eq(snap.rootStyle.transition, '0s', `${label}: scrim has no transition`);
  eq(snap.cardStyle.display, 'flex', `${label}: card is flex column`);
  eq(snap.cardStyle.flexDirection, 'column', `${label}: card column`);
  eq(snap.cardStyle.overflowY, 'auto', `${label}: card scrolls on overflow`);
  eq(snap.actionsStyle.flexDirection, 'column', `${label}: buttons stacked column`);
  const expectedCardW = Math.min(720, width - 32);
  near(snap.card.width, expectedCardW, 1, `${label}: card width ${expectedCardW}`);
  near(snap.card.left, (width - expectedCardW) / 2, 1.2, `${label}: card horizontally centred`);
  ok(snap.card.top >= -1 && snap.card.bottom <= height + 1, `${label}: card fits viewport height`);
  ok(snap.cardStyle.scrollWidth <= snap.cardStyle.clientWidth + 1, `${label}: card has no horizontal overflow`);
  ok(snap.buttons.nextScrollWidth <= snap.buttons.nextClientWidth + 1, `${label}: primary no clipped text`);
  ok(snap.buttons.skipScrollWidth <= snap.buttons.skipClientWidth + 1, `${label}: Skip no clipped text`);
  ok(snap.docOverflowX <= 1, `${label}: page has no horizontal overflow`);
  eq(snap.reds.length, 0, `${label}: no red (${JSON.stringify(snap.reds)})`);
  eq(snap.saveVersion, 3, `${label}: SAVE_VERSION 3`);
  eq(snap.titleStyle.outlineWidth, '3px', `${label}: focus ring 3 px`);
  eq(snap.titleStyle.outlineStyle, 'solid', `${label}: focus ring solid`);
  ok(snap.titleStyle.outlineColor === 'rgb(53, 242, 255)' || snap.titleStyle.outlineColor === 'rgba(53, 242, 255, 1)', `${label}: focus ring #35F2FF (${snap.titleStyle.outlineColor})`);
  eq(snap.flag, null, `${label}: no flag written while viewing`);
}

async function clickNextTo(page, step) {
  await page.locator('#btn-calm-tour-next').click();
  await page.waitForFunction((n) => document.getElementById('calm-tour-card')?.dataset.step === String(n), step, { timeout: 5_000 });
  await wait(80);
}

async function snapshotStorage(page) {
  return page.evaluate(() => {
    const out = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k !== null) out[k] = localStorage.getItem(k);
    }
    return out;
  });
}

async function wrapTourWrites(page) {
  await page.evaluate(() => {
    window.__tourWrites = [];
    const proto = Storage.prototype;
    if (!window.__origSetItemFR) window.__origSetItemFR = proto.setItem;
    proto.setItem = function (k, v) {
      if (k === 'nd.tour.done') window.__tourWrites.push(String(v));
      return window.__origSetItemFR.call(this, k, v);
    };
  });
}

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });

try {
  // ---------------------------------------------------------------------------
  // A. Fresh guide: EN/zh at 343 and 1024, order, focus order, Skip, storage, once
  // ---------------------------------------------------------------------------
  for (const width of [343, 1024]) {
    for (const lang of ['en', 'zh']) {
      const height = width === 343 ? 740 : 768;
      const scope = `A-${width}-${lang}`;
      const { context, page, errors, external } = await openApp(browser, { width, height, lang });
      try {
        await toHomeFreshGuide(page);
        const opened = await readGuide(page);
        eq(opened.screen, 'menu', `${scope}: guide opens on Home`);
        eq(opened.flag, null, `${scope}: fresh flag absent on open`);
        eq(opened.onboarding.active, false, `${scope}: old tutorial is not active`);
        eq(opened.htmlTextSize === null || opened.htmlTextSize === 'm', true, `${scope}: normal text size`);
        const audioOpen = opened.audioPlayed;
        await wait(450);
        const still = await readGuide(page);
        eq(still.screen, 'menu', `${scope}: no auto-start while guide is open`);
        eq(still.time, 0, `${scope}: run timer does not start`);
        eq(still.audioPlayed, audioOpen, `${scope}: opening guide plays no sound`);
        eq(still.flag, null, `${scope}: opening/viewing writes no flag`);

        let snap = await readGuide(page);
        checkCard(snap, { lang, width, height, step: 1 });
        const skipRect = snap.skipRect;
        // Focus order with real Tab: title -> body -> primary -> Skip.
        await page.keyboard.press('Tab');
        eq(await page.evaluate(() => document.activeElement?.id), 'calm-tour-body', `${scope}: Tab 1 goes to body`);
        await page.keyboard.press('Tab');
        eq(await page.evaluate(() => document.activeElement?.id), 'btn-calm-tour-next', `${scope}: Tab 2 goes to primary`);
        await page.keyboard.press('Tab');
        eq(await page.evaluate(() => document.activeElement?.id), 'btn-calm-tour-skip', `${scope}: Tab 3 goes to Skip`);
        const beforeNav = await snapshotStorage(page);
        const audioBeforeNav = snap.audioPlayed;

        await clickNextTo(page, 2);
        snap = await readGuide(page);
        checkCard(snap, { lang, width, height, step: 2, prevSkipRect: skipRect });
        eq(snap.audioPlayed, audioBeforeNav, `${scope}: Next plays no sound`);
        const afterNav1 = await snapshotStorage(page);
        eq(JSON.stringify(afterNav1), JSON.stringify(beforeNav), `${scope}: card 2 writes no storage`);

        await clickNextTo(page, 3);
        snap = await readGuide(page);
        checkCard(snap, { lang, width, height, step: 3, prevSkipRect: skipRect });
        eq(snap.audioPlayed, audioBeforeNav, `${scope}: Next 2 plays no sound`);
        const afterNav2 = await snapshotStorage(page);
        eq(JSON.stringify(afterNav2), JSON.stringify(beforeNav), `${scope}: card 3 writes no storage`);

        // Skip on card 3 writes only nd.tour.done=true once, closes to Home and starts no run.
        await wrapTourWrites(page);
        await page.locator('#btn-calm-tour-skip').click();
        await waitNoGuide(page);
        const afterSkip = await readGuide(page);
        eq(afterSkip.flag, 'true', `${scope}: Skip writes nd.tour.done=true`);
        eq(JSON.stringify(await page.evaluate(() => window.__tourWrites)), JSON.stringify(['true']), `${scope}: Skip writes flag once`);
        eq(afterSkip.screen, 'menu', `${scope}: Skip stays on Home`);
        eq(afterSkip.time, 0, `${scope}: Skip starts no run`);
        eq(afterSkip.audioPlayed, audioBeforeNav, `${scope}: Skip plays no sound`);
        const afterSkipStorage = await snapshotStorage(page);
        const changed = Object.keys({ ...beforeNav, ...afterSkipStorage }).filter((k) => beforeNav[k] !== afterSkipStorage[k]);
        eq(JSON.stringify(changed), JSON.stringify(['nd.tour.done']), `${scope}: Skip changes only nd.tour.done`);

        // Reload: seen once, never shown again; old tutorial does not return.
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => !!window.__neonDodge && window.__neonDodge.debugState().screen === 'menu', null, { timeout: 15_000 });
        await waitNoGuide(page);
        const reloaded = await readGuide(page);
        eq(reloaded.flag, 'true', `${scope}: flag survives reload`);
        eq(reloaded.onboarding.active, false, `${scope}: no old tutorial after reload`);
        await page.locator('#btn-home-play').click();
        await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'playing', null, { timeout: 10_000 });
        eq(await page.evaluate(() => window.__neonDodge.debugState().calmTour.open), false, `${scope}: Play after reload never shows guide`);
        eq(await page.evaluate(() => window.__neonDodge.debugState().onboarding.active), false, `${scope}: Play after reload goes straight to level 1, no old tutorial`);
        eq(errors.length, 0, `${scope}: no page errors (${errors.join('; ')})`);
        eq(external.length, 0, `${scope}: no external requests`);
        console.log(`  PASS fresh guide copy/focus/layout/skip/once (${width}-${lang})`);
      } finally {
        await context.close();
      }
    }
  }

  // ---------------------------------------------------------------------------
  // B. Large text EN/zh at 343 px, no clipping, card scrolls, buttons reachable
  // ---------------------------------------------------------------------------
  for (const lang of ['en', 'zh']) {
    const scope = `B-${lang}`;
    const { context, page, errors } = await openApp(browser, { width: 343, height: 600, lang, largeText: true });
    try {
      await toHomeFreshGuide(page);
      let snap = await readGuide(page);
      eq(snap.htmlTextSize, 'l', `${scope}: Large text flag applied`);
      checkCard(snap, { lang, width: 343, height: 600, step: 1 });
      // Extreme Large text: force overflow and verify the card actually scrolls to reach both buttons.
      const styleHandle = await page.addStyleTag({ content: 'html { font-size: 32px !important; }' });
      try {
        snap = await readGuide(page);
        ok(snap.cardStyle.scrollHeight > snap.cardStyle.clientHeight, `${scope}: Large text card scrolls (${snap.cardStyle.scrollHeight} > ${snap.cardStyle.clientHeight})`);
        ok(snap.cardStyle.scrollWidth <= snap.cardStyle.clientWidth + 1, `${scope}: Large text card has no horizontal overflow`);
        await page.locator('#btn-calm-tour-skip').scrollIntoViewIfNeeded();
        const afterScroll = await readGuide(page);
        ok(afterScroll.skipRect.top >= -1 && afterScroll.skipRect.bottom <= 600 + 1, `${scope}: Skip reachable at Large text`);
        ok(afterScroll.skipRect.left >= afterScroll.card.left - 1 && afterScroll.skipRect.right <= afterScroll.card.right + 1, `${scope}: Skip stays inside card at Large text`);
        ok(afterScroll.skipStyle.height >= 48 - 0.5, `${scope}: Skip stays >= 48 px at Large text`);
        eq(afterScroll.reds.length, 0, `${scope}: no red at Large text`);
        await clickNextTo(page, 2);
        await clickNextTo(page, 3);
        await page.locator('#btn-calm-tour-next').scrollIntoViewIfNeeded();
        const card3 = await readGuide(page);
        ok(card3.nextRect.top >= -1 && card3.nextRect.bottom <= 600 + 1, `${scope}: Start First Run reachable at Large text`);
        ok(card3.nextStyle.height >= 48 - 0.5, `${scope}: Start First Run >= 48 px at Large text`);
        eq(card3.nextText, COPY[lang].start, `${scope}: card 3 label at Large text`);
      } finally {
        await styleHandle.evaluate((node) => node.remove());
      }
      eq(errors.length, 0, `${scope}: no page errors (${errors.join('; ')})`);
      console.log(`  PASS Large text EN/zh at 343 (${lang})`);
    } finally {
      await context.close();
    }
  }

  // ---------------------------------------------------------------------------
  // C. Calm Play + Reduce Motion: fully static, instant cards, no sound, offline
  // ---------------------------------------------------------------------------
  for (const lang of ['en', 'zh']) {
    const scope = `C-${lang}`;
    const { context, page, errors, external } = await openApp(browser, {
      width: 343,
      height: 740,
      lang,
      calm: true,
      reducedMotion: 'reduce',
    });
    try {
      await toHomeFreshGuide(page);
      let snap = await readGuide(page);
      eq(snap.appCalm, 'true', `${scope}: Calm Play on`);
      eq(snap.appCalmMaster, 'true', `${scope}: Calm Play master on`);
      eq(snap.appReduceSetting, 'true', `${scope}: Reduce Motion on`);
      eq(snap.reducedMotion, true, `${scope}: game reducedMotion true`);
      eq(snap.cardStyle.animation, 'none', `${scope}: no card animation in Calm/RM`);
      eq(snap.cardStyle.transition, '0s', `${scope}: no card transition in Calm/RM`);
      eq(snap.rootStyle.animation, 'none', `${scope}: no scrim animation in Calm/RM`);
      eq(snap.rootStyle.transition, '0s', `${scope}: no scrim transition in Calm/RM`);
      const audio0 = snap.audioPlayed;
      checkCard(snap, { lang, width: 343, height: 740, step: 1 });

      // Offline mid-guide: card cuts still work instantly, no network.
      await context.setOffline(true);
      await page.locator('#btn-calm-tour-next').click();
      await page.waitForFunction(() => document.getElementById('calm-tour-card')?.dataset.step === '2', null, { timeout: 2_000 });
      snap = await readGuide(page);
      eq(snap.progress, COPY[lang].progress[1], `${scope}: instant cut to card 2 offline`);
      eq(snap.audioPlayed, audio0, `${scope}: Next silent in Calm/RM offline`);
      eq(snap.reds.length, 0, `${scope}: no red in Calm/RM`);
      await clickNextTo(page, 3);
      await page.locator('#btn-calm-tour-skip').click();
      await waitNoGuide(page);
      eq(await page.evaluate(() => localStorage.getItem('nd.tour.done')), 'true', `${scope}: Skip writes flag offline`);
      eq((await readGuide(page)).audioPlayed, audio0, `${scope}: Skip silent in Calm/RM`);
      eq(errors.length, 0, `${scope}: no page errors (${errors.join('; ')})`);
      eq(external.length, 0, `${scope}: no external requests`);
      console.log(`  PASS Calm Play + Reduce Motion static/offline (${lang})`);
    } finally {
      await context.close();
    }
  }

  // ---------------------------------------------------------------------------
  // D. Old saves: flag true or absent -> no guide, flag/data untouched
  // ---------------------------------------------------------------------------
  {
    const scope = 'D-old-done';
    const { context, page, errors } = await openApp(browser, { width: 343, height: 740, lang: 'en', mode: 'old-done' });
    try {
      await toHomeNoGuide(page);
      await waitNoGuide(page);
      let snap = await readGuide(page);
      eq(snap.flag, '1', `${scope}: old flag stays exactly 1`);
      eq(snap.debug.open, false, `${scope}: guide closed for old done save`);
      eq(snap.debug.done, true, `${scope}: done flag read`);
      eq(snap.saveVersion, 3, `${scope}: save version 3`);
      const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('neonDodge.save') || '{}'));
      eq(saved.best, 4321, `${scope}: best data preserved`);
      eq(saved.owned[0], 'ship-starhopper', `${scope}: owned data preserved`);
      eq(saved.sparks, 120, `${scope}: sparks data preserved`);
      const backup = await page.evaluate(() => JSON.parse(localStorage.getItem('neonDodge.save.backup') || '{}'));
      eq(backup.best, 4321, `${scope}: backup data preserved`);
      await wrapTourWrites(page);
      await page.locator('#btn-home-play').click();
      await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'playing', null, { timeout: 10_000 });
      snap = await readGuide(page);
      eq(snap.flag, '1', `${scope}: Play keeps old flag 1`);
      eq(JSON.stringify(await page.evaluate(() => window.__tourWrites)), JSON.stringify([]), `${scope}: Play writes no tour flag`);
      eq(snap.debug.open, false, `${scope}: no guide on Play`);
      eq(snap.onboarding.active, false, `${scope}: old save Play starts directly`);
      eq(errors.length, 0, `${scope}: no page errors (${errors.join('; ')})`);
      console.log('  PASS old save with nd.tour.done true');
    } finally {
      await context.close();
    }
  }
  {
    const scope = 'D-old-absent';
    const { context, page, errors } = await openApp(browser, { width: 1024, height: 768, lang: 'zh', mode: 'old-absent' });
    try {
      await toHomeNoGuide(page);
      await waitNoGuide(page);
      let snap = await readGuide(page);
      eq(snap.flag, null, `${scope}: old absent flag stays absent`);
      eq(snap.debug.open, false, `${scope}: guide closed for old save without flag`);
      const returnSnap = await page.evaluate(() => {
        const raw = localStorage.getItem('neonDodge.save') || '{}';
        const s = JSON.parse(raw);
        return { best: s.best, owned: s.owned?.[0], sparks: s.sparks, v: s.v };
      });
      eq(returnSnap.best, 4321, `${scope}: best data preserved`);
      eq(returnSnap.owned, 'ship-starhopper', `${scope}: owned data preserved`);
      eq(returnSnap.sparks, 120, `${scope}: sparks data preserved`);
      eq(returnSnap.v, 3, `${scope}: SAVE_VERSION 3`);
      await wrapTourWrites(page);
      await page.locator('#btn-home-play').click();
      await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'playing', null, { timeout: 10_000 });
      snap = await readGuide(page);
      eq(snap.flag, null, `${scope}: Play writes no nd.tour.done for old save`);
      eq(JSON.stringify(await page.evaluate(() => window.__tourWrites)), JSON.stringify([]), `${scope}: no tour flag write on old save`);
      eq(snap.debug.open, false, `${scope}: no guide on old save Play`);
      eq(snap.onboarding.active, false, `${scope}: old save Play starts directly`);
      eq(errors.length, 0, `${scope}: no page errors (${errors.join('; ')})`);
      console.log('  PASS old save with nd.tour.done absent');
    } finally {
      await context.close();
    }
  }

  // ---------------------------------------------------------------------------
  // E. Start First Run: flag true once, closes, starts level 1, never returns
  // ---------------------------------------------------------------------------
  {
    const scope = 'E-start';
    const { context, page, errors } = await openApp(browser, { width: 343, height: 740, lang: 'en' });
    try {
      await toHomeFreshGuide(page);
      await clickNextTo(page, 2);
      await clickNextTo(page, 3);
      await wrapTourWrites(page);
      const audioBefore = (await readGuide(page)).audioPlayed;
      await page.locator('#btn-calm-tour-next').click();
      await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'playing', null, { timeout: 10_000 });
      await wait(150);
      const after = await readGuide(page);
      eq(after.debug.open, false, `${scope}: guide closed after Start`);
      eq(after.flag, 'true', `${scope}: Start writes nd.tour.done=true`);
      eq(JSON.stringify(await page.evaluate(() => window.__tourWrites)), JSON.stringify(['true']), `${scope}: Start writes flag once`);
      eq(after.screen, 'playing', `${scope}: run starts`);
      eq(await page.evaluate(() => window.__neonDodge.debugState().level), 1, `${scope}: first run is level 1`);
      eq(after.onboarding.active, false, `${scope}: old tutorial is not the entry`);
      eq(await page.evaluate(() => document.getElementById('onboarding')?.hidden), true, `${scope}: old tutorial DOM hidden`);
      eq(after.saveVersion, 3, `${scope}: SAVE_VERSION still 3`);
      void audioBefore;

      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !!window.__neonDodge && window.__neonDodge.debugState().screen === 'menu', null, { timeout: 15_000 });
      await waitNoGuide(page);
      const again = await readGuide(page);
      eq(again.flag, 'true', `${scope}: flag survives reload`);
      await page.locator('#btn-home-play').click();
      await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'playing', null, { timeout: 10_000 });
      eq(await page.evaluate(() => window.__neonDodge.debugState().calmTour.open), false, `${scope}: guide never shows again`);
      eq(await page.evaluate(() => window.__neonDodge.debugState().onboarding.active), false, `${scope}: next Play still goes straight to level 1`);
      eq(errors.length, 0, `${scope}: no page errors (${errors.join('; ')})`);
      console.log('  PASS Start First Run flow');
    } finally {
      await context.close();
    }
  }

  // ---------------------------------------------------------------------------
  // F. Skip on card 2: flag true once, Home, no run; reload never shows guide
  // ---------------------------------------------------------------------------
  {
    const scope = 'F-skip';
    const { context, page, errors } = await openApp(browser, { width: 343, height: 740, lang: 'zh' });
    try {
      await toHomeFreshGuide(page);
      await clickNextTo(page, 2);
      const beforeSkip = await snapshotStorage(page);
      await wrapTourWrites(page);
      const audioBefore = (await readGuide(page)).audioPlayed;
      await page.locator('#btn-calm-tour-skip').click();
      await waitNoGuide(page);
      const after = await readGuide(page);
      eq(after.flag, 'true', `${scope}: Skip writes nd.tour.done=true`);
      eq(JSON.stringify(await page.evaluate(() => window.__tourWrites)), JSON.stringify(['true']), `${scope}: Skip writes flag once`);
      eq(after.screen, 'menu', `${scope}: Skip returns to Home`);
      eq(after.time, 0, `${scope}: Skip starts no run`);
      eq(after.audioPlayed, audioBefore, `${scope}: Skip plays no sound`);
      eq(after.onboarding.active, false, `${scope}: no old tutorial starts`);
      const afterStorage = await snapshotStorage(page);
      const changed = Object.keys({ ...beforeSkip, ...afterStorage }).filter((k) => beforeSkip[k] !== afterStorage[k]);
      eq(JSON.stringify(changed), JSON.stringify(['nd.tour.done']), `${scope}: Skip writes only nd.tour.done`);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !!window.__neonDodge && window.__neonDodge.debugState().screen === 'menu', null, { timeout: 15_000 });
      await waitNoGuide(page);
      await page.locator('#btn-home-play').click();
      await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'playing', null, { timeout: 10_000 });
      eq(await page.evaluate(() => window.__neonDodge.debugState().calmTour.open), false, `${scope}: Play after Skip never shows guide`);
      eq(await page.evaluate(() => window.__neonDodge.debugState().level), 1, `${scope}: Play after Skip starts level 1`);
      eq(await page.evaluate(() => window.__neonDodge.debugState().onboarding.active), false, `${scope}: Play after Skip has no old tutorial`);
      eq(errors.length, 0, `${scope}: no page errors (${errors.join('; ')})`);
      console.log('  PASS Skip on card 2 flow');
    } finally {
      await context.close();
    }
  }

  // ---------------------------------------------------------------------------
  // G. Close mid-guide: no flag, guide returns next open (Escape and reload)
  // ---------------------------------------------------------------------------
  {
    const scope = 'G-close';
    const { context, page, errors } = await openApp(browser, { width: 343, height: 740, lang: 'en' });
    try {
      await toHomeFreshGuide(page);
      await clickNextTo(page, 2);
      await wrapTourWrites(page);
      await page.keyboard.press('Escape');
      await waitNoGuide(page);
      let snap = await readGuide(page);
      eq(snap.flag, null, `${scope}: Escape writes no flag`);
      eq(JSON.stringify(await page.evaluate(() => window.__tourWrites)), JSON.stringify([]), `${scope}: Escape writes no nd.tour.done`);
      eq(snap.screen, 'menu', `${scope}: stays on Home`);
      eq(snap.time, 0, `${scope}: no run`);

      // Tab closed mid-guide (reload): guide returns next open, still no flag.
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !!window.__neonDodge, null, { timeout: 15_000 });
      await waitGuideOpen(page);
      snap = await readGuide(page);
      eq(snap.flag, null, `${scope}: reload mid-guide keeps flag absent`);
      eq(snap.title, COPY.en.cards[0][0], `${scope}: guide returns on card 1 next open`);
      eq(snap.progress, COPY.en.progress[0], `${scope}: progress reset on reopen`);
      eq(snap.onboarding.active, false, `${scope}: old tutorial not shown instead of guide`);

      // Reload again without acting: still no flag, guide still returns.
      await clickNextTo(page, 2);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !!window.__neonDodge, null, { timeout: 15_000 });
      await waitGuideOpen(page);
      snap = await readGuide(page);
      eq(snap.flag, null, `${scope}: second reload mid-guide still no flag`);
      eq(snap.title, COPY.en.cards[0][0], `${scope}: second reopen starts at card 1`);
      eq(errors.length, 0, `${scope}: no page errors (${errors.join('; ')})`);
      console.log('  PASS close mid-guide / reopen flow');
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
  server.kill('SIGTERM');
  await wait(250);
}

console.log(`PASS J first-run refresh browser checks passed: ${checks}`);
