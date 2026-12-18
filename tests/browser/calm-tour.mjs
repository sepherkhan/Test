#!/usr/bin/env node
/**
 * Browser check for Pass F item 3 FIRST-RUN CALM TOUR at 343 px and 1024 px,
 * EN + zh: card copy/order, static layout, Skip/Next keys, no second show,
 * existing-save skip, large-text body scroll and Reduce Motion.
 * Run from the repo root: node tests/browser/calm-tour.mjs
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-calm-tour.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-calm-tour');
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

const PORT = Number(process.env.CALM_TOUR_PORT || 3214);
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
const SEED_SAVE = {
  v: 3,
  best: 18420,
  bestSteady: 6400,
  sparks: 3380,
  sparksAt: NOW,
  dupRefundTotal: 0,
  dupCount: 0,
  owned: ['ship-starhopper', 'ship-neon'],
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
  stats: {
    runs: 12,
    streak: 3,
    bestStreak: 4,
    lastPlayDate: '2026-12-17',
    matches: 2,
    wins: 1,
    sparksEarned: 10220,
  },
  badgeMigration: 1,
  updatedAt: NOW,
};

const EXPECT = {
  en: {
    cards: [
      ['Move', 'Hold left or right to move.'],
      ['Dodge', 'Stay clear of the glow blocks.'],
      ['Pause', 'Tap pause to stop the run at any time.'],
      ['Calm Play', 'Turn on Calm Play in Settings for still, quiet play.'],
    ],
    next: 'Next',
    skip: 'Skip',
  },
  zh: {
    cards: [
      ['移动', '按住左或右移动。'],
      ['躲避', '避开发光方块。'],
      ['暂停', '点暂停可随时停止本局。'],
      ['平静模式', '在设置中开启平静模式，获得安静画面。'],
    ],
    next: '下一步',
    skip: '跳过',
  },
};

function initScript(mode, lang) {
  return `(() => { try {
    localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
    localStorage.setItem('nd.newsSeen', 'passD-1');
    const mode = ${JSON.stringify(mode)};
    if (mode === 'existing') {
      const s = ${JSON.stringify(SEED_SAVE)};
      localStorage.setItem('neonDodge.save', JSON.stringify(s));
      localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
      localStorage.setItem('nd.seenIntro', 'true');
      localStorage.setItem('nd.tutDone', 'true');
    } else if (mode === 'done') {
      localStorage.setItem('nd.tour.done', '1');
      localStorage.setItem('nd.seenIntro', 'true');
      localStorage.setItem('nd.tutDone', 'true');
    } else if (mode === 'fresh-done') {
      localStorage.setItem('nd.seenIntro', 'true');
      localStorage.setItem('nd.tutDone', 'true');
    }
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

async function openApp(browser, { width, height = 740, lang = 'en', mode = 'fresh', reducedMotion = null }) {
  const isMobile = width < 600;
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile,
    hasTouch: isMobile,
    deviceScaleFactor: 1,
    reducedMotion: reducedMotion || 'no-preference',
  });
  await context.addInitScript(initScript(mode, lang));
  await context.route('**/api/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'offline' }) }),
  );
  const page = await context.newPage();
  if (reducedMotion) await page.emulateMedia({ reducedMotion });
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForFunction(
    () => !!window.__neonDodge && ['launch', 'menu'].includes(document.getElementById('app')?.dataset.state),
    { timeout: 15_000 },
  );
  return { context, page, errors };
}

async function toHome(page) {
  const state = await page.evaluate(() => document.getElementById('app')?.dataset.state);
  if (state === 'launch') {
    await page.locator('#btn-launch-start').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu', { timeout: 10_000 });
  }
  // The What's New card is seeded as seen; close it if a future build still opens it.
  const newsOpen = await page.evaluate(() => !!window.__neonDodge.debugState().news?.open);
  if (newsOpen) {
    const got = page.locator('#btn-news-got-it');
    if (await got.isVisible().catch(() => false)) await got.click();
  }
  await page.waitForFunction(
    () => window.__neonDodge.debugState().screen === 'menu' && !window.__neonDodge.debugState().calmTour?.open,
    { timeout: 10_000 },
  );
}

async function openTourFromPlay(page, button = '#btn-home-play') {
  await page.locator(button).click();
  await page.waitForFunction(
    () => !!window.__neonDodge.debugState().calmTour?.open && !document.getElementById('calm-tour')?.hidden,
    { timeout: 10_000 },
  );
}

async function readTour(page) {
  return page.evaluate(() => {
    const root = document.getElementById('calm-tour');
    const card = document.getElementById('calm-tour-card');
    const title = document.getElementById('calm-tour-title');
    const body = document.getElementById('calm-tour-body');
    const text = document.getElementById('calm-tour-text');
    const skip = document.getElementById('btn-calm-tour-skip');
    const next = document.getElementById('btn-calm-tour-next');
    const r = (el) => {
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { x: b.x, y: b.y, left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height };
    };
    const cs = (el) => (el ? getComputedStyle(el) : null);
    return {
      visible: !!root && !root.hidden && cs(root).display !== 'none',
      root: r(root),
      card: r(card),
      titleRect: r(title),
      bodyRect: r(body),
      textRect: r(text),
      skipRect: r(skip),
      nextRect: r(next),
      skipVisible: !!skip && !skip.hidden && cs(skip).display !== 'none' && r(skip).width > 0,
      nextVisible: !!next && cs(next).display !== 'none',
      titleText: title?.textContent || '',
      bodyText: text?.textContent || '',
      nextText: next?.textContent || '',
      skipText: skip?.textContent || '',
      step: card?.dataset.step || '',
      cardId: card?.dataset.card || '',
      scrim: {
        position: cs(root).position,
        background: cs(root).backgroundColor,
        zIndex: cs(root).zIndex,
      },
      cardStyle: {
        width: cs(card).width,
        minHeight: cs(card).minHeight,
        maxHeight: cs(card).maxHeight,
        display: cs(card).display,
        flexDirection: cs(card).flexDirection,
        overflow: cs(card).overflow,
        animationName: cs(card).animationName,
        transitionDuration: cs(card).transitionDuration,
      },
      titleStyle: {
        fontSize: parseFloat(cs(title).fontSize),
        fontWeight: cs(title).fontWeight,
      },
      textStyle: {
        fontSize: parseFloat(cs(text).fontSize),
        lineHeight: cs(text).lineHeight,
      },
      bodyStyle: {
        overflowY: cs(body).overflowY,
        clientHeight: body.clientHeight,
        scrollHeight: body.scrollHeight,
        clientWidth: body.clientWidth,
        scrollWidth: body.scrollWidth,
        scrollTop: body.scrollTop,
      },
      skipStyle: {
        position: cs(skip).position,
        width: r(skip)?.width,
        height: r(skip)?.height,
        minWidth: cs(skip).minWidth,
        minHeight: cs(skip).minHeight,
      },
      nextStyle: {
        width: r(next)?.width,
        height: r(next)?.height,
        minWidth: cs(next).minWidth,
        minHeight: cs(next).minHeight,
      },
      scrimAnimation: cs(root).animationName,
      scrimTransition: cs(root).transitionDuration,
      docOverflowX: document.documentElement.scrollWidth - window.innerWidth,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      key: localStorage.getItem('nd.tour.done'),
      debug: window.__neonDodge.debugState().calmTour,
    };
  });
}

function checkLayout(snap, { width, height, lang, step }) {
  const spec = EXPECT[lang];
  const expectedWidth = width <= 600 ? 311 : 720;
  const [title, body] = spec.cards[step - 1];
  const label = `${lang} ${width}px card ${step}`;
  ok(snap.visible, `${label}: tour is visible`);
  eq(snap.titleText, title, `${label}: title`);
  eq(snap.bodyText, body, `${label}: body`);
  eq(snap.nextText, spec.next, `${label}: Next label`);
  eq(snap.skipText, spec.skip, `${label}: Skip label`);
  eq(snap.step, String(step), `${label}: step`);
  eq(snap.skipVisible, step === 1, `${label}: Skip is visible only on card 1`);
  if (step > 1) eq(snap.skipRect.height > 0 && snap.skipVisible, false, `${label}: Skip hidden after card 1`);
  ok(snap.nextVisible, `${label}: Next visible`);

  near(snap.root.x, 0, 0.5, `${label}: scrim x`);
  near(snap.root.y, 0, 0.5, `${label}: scrim y`);
  near(snap.root.width, width, 0.6, `${label}: scrim full width`);
  near(snap.root.height, height, 0.6, `${label}: scrim full height`);
  eq(snap.scrim.position, 'fixed', `${label}: static fixed scrim`);
  ok(snap.scrim.background.startsWith('rgba('), `${label}: scrim has backdrop`);
  ok(Number(snap.scrim.zIndex) >= 100, `${label}: scrim is above the menu`);

  near(snap.card.width, expectedWidth, 1, `${label}: card width`);
  ok(snap.card.height >= 320 - 0.5, `${label}: card min-height 320 (got ${snap.card.height})`);
  ok(snap.card.top >= -0.5 && snap.card.bottom <= height + 0.5, `${label}: card fits viewport height`);
  ok(snap.card.left >= 0 && snap.card.right <= width + 0.5, `${label}: card fits viewport width`);
  near(snap.card.left + snap.card.width / 2, width / 2, 1, `${label}: card centered`);
  near(snap.card.top + snap.card.height / 2, height / 2, 1.5, `${label}: card vertically centered`);
  eq(snap.cardStyle.minHeight, '320px', `${label}: computed min-height`);
  ok(snap.cardStyle.display === 'flex' && snap.cardStyle.flexDirection === 'column', `${label}: card is a flex column`);
  eq(snap.cardStyle.animationName, 'none', `${label}: card has no animation`);
  eq(snap.cardStyle.transitionDuration, '0s', `${label}: card has no transition duration`);
  eq(snap.scrimAnimation, 'none', `${label}: scrim has no animation`);
  eq(snap.scrimTransition, '0s', `${label}: scrim has no transition duration`);

  near(snap.titleStyle.fontSize, 24, 0.3, `${label}: title 24 px`);
  near(snap.textStyle.fontSize, 16, 0.3, `${label}: body 16 px`);
  near(snap.titleRect.left, snap.card.left + 24, 1.5, `${label}: title at card left padding`);
  ok(snap.bodyStyle.overflowY === 'auto' || snap.bodyStyle.overflowY === 'scroll', `${label}: body scrolls on overflow`);
  ok(snap.bodyStyle.scrollWidth <= snap.bodyStyle.clientWidth + 1, `${label}: body has no horizontal overflow`);
  ok(snap.textRect.right <= snap.card.right - 16 + 1, `${label}: body text stays inside the card`);

  eq(snap.skipStyle.position, 'absolute', `${label}: Skip positioned in card`);
  if (step === 1) {
    near(snap.skipRect.width, 48, 0.6, `${label}: Skip 48 px wide`);
    near(snap.skipRect.height, 48, 0.6, `${label}: Skip 48 px tall`);
    near(snap.skipRect.right, snap.card.right - 16, 1, `${label}: Skip top-right right edge`);
    near(snap.skipRect.top, snap.card.top + 16, 1, `${label}: Skip top-right top edge`);
  }
  near(snap.nextRect.height, 48, 0.6, `${label}: Next 48 px tall`);
  ok(snap.nextRect.width >= 48 - 0.5, `${label}: Next at least 48 px wide`);
  ok(snap.nextRect.right <= snap.card.right + 0.5 && snap.nextRect.right >= snap.card.right - 36, `${label}: Next at card bottom-right right edge`);
  ok(snap.nextRect.bottom <= snap.card.bottom + 0.5 && snap.nextRect.bottom >= snap.card.bottom - 36, `${label}: Next at card bottom-right bottom edge`);
  ok(snap.nextRect.right > snap.card.left + snap.card.width * 0.6, `${label}: Next sits on the right half`);
  ok(snap.nextRect.bottom > snap.card.top + snap.card.height * 0.6, `${label}: Next sits on the bottom half`);
  ok(snap.docOverflowX <= 1, `${label}: page has no horizontal overflow (${snap.docOverflowX})`);
  ok(snap.key === null, `${label}: no key written while tour is open`);
}

async function checkLargeTextBodyScroll(page, label) {
  const style = await page.addStyleTag({ content: 'html { font-size: 72px !important; }' });
  try {
    const snap = await page.evaluate(() => {
      const card = document.getElementById('calm-tour-card');
      const body = document.getElementById('calm-tour-body');
      const next = document.getElementById('btn-calm-tour-next');
      const b = card.getBoundingClientRect();
      const nb = next.getBoundingClientRect();
      const before = body.scrollTop;
      body.scrollTop = 40;
      const after = body.scrollTop;
      body.scrollTop = 0;
      return {
        cardTop: b.top,
        cardBottom: b.bottom,
        cardHeight: b.height,
        viewportHeight: window.innerHeight,
        bodyOverflowY: getComputedStyle(body).overflowY,
        clientHeight: body.clientHeight,
        scrollHeight: body.scrollHeight,
        before,
        after,
        nextInside: nb.top >= b.top - 0.5 && nb.bottom <= b.bottom + 0.5 && nb.left >= b.left - 0.5 && nb.right <= b.right + 0.5,
        nextWidth: nb.width,
        nextHeight: nb.height,
      };
    });
    ok(snap.cardTop >= -0.5 && snap.cardBottom <= snap.viewportHeight + 0.5, `${label}: large text card fits viewport (${snap.cardTop}..${snap.cardBottom}/${snap.viewportHeight})`);
    ok(snap.bodyOverflowY === 'auto' || snap.bodyOverflowY === 'scroll', `${label}: large text body is scrollable`);
    ok(snap.scrollHeight > snap.clientHeight, `${label}: large text overflows the card body (${snap.scrollHeight} > ${snap.clientHeight})`);
    ok(snap.after > snap.before, `${label}: large text body actually scrolls`);
    ok(snap.nextInside, `${label}: Next stays inside the card at large text`);
    ok(snap.nextWidth >= 48 && snap.nextHeight >= 48 - 0.5, `${label}: Next stays at least 48 px at large text`);
  } finally {
    await style.evaluate((node) => node.remove());
  }
}

Object.assign(process.env, libEnv());
const browser = await (await loadPlaywright()).launch({ headless: true });
try {
  // (b) Layout + copy + order at 343 px and 1024 px in EN and zh.
  for (const width of [343, 1024]) {
    for (const lang of ['en', 'zh']) {
      const height = width === 343 ? 740 : 768;
      const { context, page, errors } = await openApp(browser, { width, height, lang, mode: 'fresh' });
      try {
        await toHome(page);
        eq(await page.evaluate(() => localStorage.getItem('nd.tour.done')), null, `${lang} ${width}: fresh player has no done key`);
        await openTourFromPlay(page, '#btn-home-play');
        for (let step = 1; step <= 4; step++) {
          const snap = await readTour(page);
          checkLayout(snap, { width, height, lang, step });
          if (step === 4 && width === 343) await checkLargeTextBodyScroll(page, `${lang} ${width}px large text`);
          if (step < 4) {
            await page.locator('#btn-calm-tour-next').click();
            await page.waitForFunction((n) => document.getElementById('calm-tour-card')?.dataset.step === String(n), step + 1, { timeout: 5000 });
          }
        }
        // Fourth Next writes nd.tour.done = 1 and closes the tour back to Home.
        await page.locator('#btn-calm-tour-next').click();
        await page.waitForFunction(() => document.getElementById('calm-tour')?.hidden === true, { timeout: 5000 });
        const after = await page.evaluate(() => ({
          key: localStorage.getItem('nd.tour.done'),
          open: window.__neonDodge.debugState().calmTour.open,
          done: window.__neonDodge.debugState().calmTour.done,
          screen: window.__neonDodge.debugState().screen,
        }));
        eq(after.key, '1', `${lang} ${width}: card 4 sets nd.tour.done=1`);
        eq(after.open, false, `${lang} ${width}: tour closed after card 4`);
        eq(after.done, true, `${lang} ${width}: done flag after card 4`);
        eq(after.screen, 'menu', `${lang} ${width}: Home remains after card 4`);
        // The next Play starts the game and never shows the tour again.
        await page.locator('#btn-home-play').click();
        await page.waitForFunction(() => window.__neonDodge.debugState().screen !== 'menu', { timeout: 10_000 });
        const second = await page.evaluate(() => ({
          hidden: document.getElementById('calm-tour')?.hidden,
          open: window.__neonDodge.debugState().calmTour.open,
          key: localStorage.getItem('nd.tour.done'),
        }));
        eq(second.hidden, true, `${lang} ${width}: second Play does not show the tour`);
        eq(second.open, false, `${lang} ${width}: tour stays closed on second Play`);
        eq(second.key, '1', `${lang} ${width}: key remains 1`);
        eq(errors.length, 0, `${lang} ${width}: no page errors (${errors.join('; ')})`);
      } finally {
        await context.close();
      }
    }
  }

  // (a) Skip on card 1 sets the key once, closes, and reload/retry never shows again.
  {
    const { context, page, errors } = await openApp(browser, { width: 343, height: 740, lang: 'en', mode: 'fresh' });
    try {
      await toHome(page);
      await openTourFromPlay(page, '#btn-home-play');
      const first = await readTour(page);
      eq(first.titleText, 'Move', 'skip flow: card 1 title');
      await page.locator('#btn-calm-tour-skip').click();
      await page.waitForFunction(() => document.getElementById('calm-tour')?.hidden === true, { timeout: 5000 });
      const afterSkip = await page.evaluate(() => ({
        key: localStorage.getItem('nd.tour.done'),
        open: window.__neonDodge.debugState().calmTour.open,
        done: window.__neonDodge.debugState().calmTour.done,
        tourHidden: document.getElementById('calm-tour')?.hidden,
      }));
      eq(afterSkip.key, '1', 'skip: nd.tour.done=1');
      eq(afterSkip.open, false, 'skip: tour closed');
      eq(afterSkip.done, true, 'skip: done flag');
      eq(afterSkip.tourHidden, true, 'skip: hidden DOM');

      // The next Play on the same visit starts the game without the tour.
      await page.locator('#btn-home-play').click();
      await page.waitForFunction(() => window.__neonDodge.debugState().screen !== 'menu', { timeout: 10_000 });
      const afterPlay = await page.evaluate(() => ({
        hidden: document.getElementById('calm-tour')?.hidden,
        open: window.__neonDodge.debugState().calmTour.open,
        key: localStorage.getItem('nd.tour.done'),
      }));
      eq(afterPlay.hidden, true, 'skip: next Play does not show the tour');
      eq(afterPlay.open, false, 'skip: tour stays closed');
      eq(afterPlay.key, '1', 'skip: key stays 1');

      // Reloading after Skip must never show the tour again.
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !!window.__neonDodge, { timeout: 15_000 });
      await page.waitForFunction(() => {
        const s = document.getElementById('app')?.dataset.state;
        return s !== 'launch' && s !== '';
      }, { timeout: 10_000 });
      const afterReload = await page.evaluate(() => ({
        key: localStorage.getItem('nd.tour.done'),
        hidden: document.getElementById('calm-tour')?.hidden,
        open: window.__neonDodge.debugState().calmTour.open,
        onTour: !!window.__neonDodge.debugState().calmTour.open,
      }));
      eq(afterReload.key, '1', 'skip reload: key persists');
      eq(afterReload.hidden, true, 'skip reload: tour hidden');
      eq(afterReload.open, false, 'skip reload: tour not open');
      eq(afterReload.onTour, false, 'skip reload: never a second show');

      // Wait: the reload after playing shows the tutorial; finish it and confirm Home Play skips the tour.
      const screenAfterReload = await page.evaluate(() => window.__neonDodge.debugState().screen);
      if (screenAfterReload === 'playing') {
        await page.evaluate(() => window.localStorage.setItem('nd.tutDone', 'true'));
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => !!window.__neonDodge && window.__neonDodge.debugState().screen === 'menu', { timeout: 15_000 });
        await page.locator('#btn-home-play').click();
        await page.waitForFunction(() => window.__neonDodge.debugState().screen !== 'menu', { timeout: 10_000 });
        const replay = await page.evaluate(() => ({
          hidden: document.getElementById('calm-tour')?.hidden,
          open: window.__neonDodge.debugState().calmTour.open,
          key: localStorage.getItem('nd.tour.done'),
        }));
        eq(replay.hidden, true, 'skip replay: tour hidden');
        eq(replay.open, false, 'skip replay: tour never opens');
        eq(replay.key, '1', 'skip replay: key stays 1');
      }
    } finally {
      await context.close().catch(() => {});
    }
    eq(errors.length, 0, `skip flow: no page errors (${errors.join('; ')})`);
  }

  {
    const { context, page, errors } = await openApp(browser, { width: 343, height: 740, lang: 'zh', mode: 'done' });
    try {
      await toHome(page);
      await page.locator('#btn-home-play').click();
      await page.waitForFunction(() => window.__neonDodge.debugState().screen !== 'menu', { timeout: 10_000 });
      const after = await page.evaluate(() => ({
        key: localStorage.getItem('nd.tour.done'),
        hidden: document.getElementById('calm-tour')?.hidden,
        open: window.__neonDodge.debugState().calmTour.open,
        screen: window.__neonDodge.debugState().screen,
      }));
      eq(after.key, '1', 'done key flow: key kept');
      eq(after.hidden, true, 'done key flow: tour hidden');
      eq(after.open, false, 'done key flow: tour never opens');
      ok(after.screen !== 'menu', 'done key flow: Play starts the game');
      eq(errors.length, 0, `done key flow: no page errors (${errors.join('; ')})`);
    } finally {
      await context.close();
    }
  }

  // (c) Existing save data (any save data) never sees the tour, and no key is written.
  {
    const { context, page, errors } = await openApp(browser, { width: 1024, height: 768, lang: 'en', mode: 'existing' });
    try {
      await toHome(page);
      eq(await page.evaluate(() => localStorage.getItem('nd.tour.done')), null, 'existing save: no done key');
      await page.locator('#btn-home-play').click();
      await page.waitForFunction(() => window.__neonDodge.debugState().screen !== 'menu', { timeout: 10_000 });
      await page.waitForTimeout(150);
      const after = await page.evaluate(() => ({
        key: localStorage.getItem('nd.tour.done'),
        hidden: document.getElementById('calm-tour')?.hidden,
        open: window.__neonDodge.debugState().calmTour.open,
        done: window.__neonDodge.debugState().calmTour.done,
        screen: window.__neonDodge.debugState().screen,
      }));
      eq(after.key, null, 'existing save: no nd.tour.done written');
      eq(after.hidden, true, 'existing save: tour hidden');
      eq(after.open, false, 'existing save: tour never opens');
      eq(after.done, false, 'existing save: done flag stays false');
      ok(after.screen !== 'menu', 'existing save: play starts immediately');
      eq(errors.length, 0, `existing save: no page errors (${errors.join('; ')})`);
    } finally {
      await context.close();
    }
  }

  // Existing save + menu Infinite start also skips the tour.
  {
    const { context, page, errors } = await openApp(browser, { width: 343, height: 740, lang: 'zh', mode: 'existing' });
    try {
      await toHome(page);
      await page.locator('#btn-start').click();
      await page.waitForFunction(() => window.__neonDodge.debugState().screen !== 'menu', { timeout: 10_000 });
      const after = await page.evaluate(() => ({
        key: localStorage.getItem('nd.tour.done'),
        hidden: document.getElementById('calm-tour')?.hidden,
        open: window.__neonDodge.debugState().calmTour.open,
      }));
      eq(after.key, null, 'existing start: no key written');
      eq(after.hidden, true, 'existing start: tour hidden');
      eq(after.open, false, 'existing start: tour never opens');
      eq(errors.length, 0, `existing start: no page errors (${errors.join('; ')})`);
    } finally {
      await context.close();
    }
  }

  // Fresh no-save menu Infinite start also gets the tour, and card 4 sets the key.
  {
    const { context, page, errors } = await openApp(browser, { width: 343, height: 740, lang: 'en', mode: 'fresh-done' });
    try {
      await toHome(page);
      await openTourFromPlay(page, '#btn-start');
      eq((await readTour(page)).titleText, 'Move', 'menu start: tour starts on Move');
      for (let i = 0; i < 3; i++) {
        await page.locator('#btn-calm-tour-next').click();
        await page.waitForFunction((n) => document.getElementById('calm-tour-card')?.dataset.step === String(n), i + 2, { timeout: 5000 });
      }
      const last = await readTour(page);
      eq(last.titleText, 'Calm Play', 'menu start: card 4 title');
      eq(last.skipVisible, false, 'menu start: skip hidden on card 4');
      await page.locator('#btn-calm-tour-next').click();
      await page.waitForFunction(() => document.getElementById('calm-tour')?.hidden === true, { timeout: 5000 });
      const after = await page.evaluate(() => ({
        key: localStorage.getItem('nd.tour.done'),
        screen: window.__neonDodge.debugState().screen,
        open: window.__neonDodge.debugState().calmTour.open,
      }));
      eq(after.key, '1', 'menu start: card 4 sets key');
      eq(after.open, false, 'menu start: closes after card 4');
      eq(after.screen, 'menu', 'menu start: Home remains after card 4');
      await page.locator('#btn-start').click();
      await page.waitForFunction(() => window.__neonDodge.debugState().screen !== 'menu', { timeout: 10_000 });
      const second = await page.evaluate(() => ({
        hidden: document.getElementById('calm-tour')?.hidden,
        open: window.__neonDodge.debugState().calmTour.open,
      }));
      eq(second.hidden, true, 'menu start: second Start skips the tour');
      eq(second.open, false, 'menu start: tour stays closed');
      eq(errors.length, 0, `menu start: no page errors (${errors.join('; ')})`);
    } finally {
      await context.close();
    }
  }

  // Reduce Motion changes nothing: tour still opens and advances with the same static styles.
  for (const reducedMotion of ['reduce', 'no-preference']) {
    const { context, page, errors } = await openApp(browser, {
      width: 343,
      height: 740,
      lang: 'zh',
      mode: 'fresh',
      reducedMotion,
    });
    try {
      await toHome(page);
      await openTourFromPlay(page, '#btn-home-play');
      const snap = await readTour(page);
      checkLayout(snap, { width: 343, height: 740, lang: 'zh', step: 1 });
      eq(snap.scrimAnimation, 'none', `reduceMotion=${reducedMotion}: scrim static`);
      eq(snap.cardStyle.animationName, 'none', `reduceMotion=${reducedMotion}: card static`);
      eq(snap.cardStyle.transitionDuration, '0s', `reduceMotion=${reducedMotion}: no card transition`);
      await page.locator('#btn-calm-tour-next').click();
      await page.waitForFunction(() => document.getElementById('calm-tour-card')?.dataset.step === '2', { timeout: 5000 });
      eq((await readTour(page)).titleText, '躲避', `reduceMotion=${reducedMotion}: Next advances`);
      // Skip is hidden on card 2; a programmatic click must not finish the tour.
      await page.evaluate(() => document.getElementById('btn-calm-tour-skip')?.click());
      const stillOpen = await page.evaluate(() => window.__neonDodge.debugState().calmTour.open);
      eq(stillOpen, true, `reduceMotion=${reducedMotion}: hidden Skip does nothing on card 2`);
      eq(errors.length, 0, `reduceMotion=${reducedMotion}: no page errors (${errors.join('; ')})`);
    } finally {
      await context.close();
    }
  }

  console.log(`calm-tour browser check passed: ${checks} assertions at 343/1024 px EN/zh`);
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
