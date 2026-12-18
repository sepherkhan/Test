#!/usr/bin/env node
/**
 * PASS L item 10: Quiet Hub weekly recap browser checks.
 * Static card in Home below the main mode list, only when nd.set.quietHub is true.
 * Reads nd.st.history and optional nd.stats crate counter. Writes nothing.
 * Run from the repo root: node tests/browser/quiet-hub-weekly-recap.mjs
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-quiet-recap.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-quiet-recap');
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
const server = spawn(process.execPath, [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
  cwd: ROOT,
  stdio: ['ignore', 'pipe', 'pipe'],
  env: libEnv(),
});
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
}

const NOW = Date.UTC(2026, 11, 17, 10, 0, 0);
const BASE_SAVE = {
  v: 3,
  best: 120,
  sparks: 50,
  sparksAt: NOW,
  owned: ['ship-starhopper'],
  skin: 'ship-starhopper',
  skinAt: NOW,
  theme: 'midnight',
  themeAt: NOW,
  daily: [],
  dailyHub: { claims: [], streak: 0, lastStreakDate: '', activity: { level: '', crate: '', quick: '' } },
  sound: true,
  soundAt: NOW,
  music: true,
  musicAt: NOW,
  volume: 70,
  volumeAt: NOW,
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

function entry(level, date, mode = 'campaign', score = 100) {
  return { mode, level, score, date };
}

let checks = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  checks++;
}
function eq(actual, expected, msg) {
  assert.equal(actual, expected, msg);
  checks++;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function openApp(browser, cfg) {
  const width = cfg.width ?? 343;
  const height = cfg.height ?? 900;
  const isMobile = width < 600;
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile,
    hasTouch: isMobile,
    deviceScaleFactor: 1,
  });
  const save = { ...BASE_SAVE, ...(cfg.savePatch || {}) };
  const history = cfg.history === undefined ? null : JSON.stringify(cfg.history);
  const stats = cfg.stats === undefined ? null : JSON.stringify(cfg.stats);
  await context.addInitScript(`(() => { try {
    if (!sessionStorage.getItem('__recap_seeded')) {
      localStorage.clear();
      localStorage.setItem('nd.lang', ${JSON.stringify(cfg.lang || 'en')});
      const s = ${JSON.stringify(save)};
      localStorage.setItem('neonDodge.save', JSON.stringify(s));
      localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
      localStorage.setItem('nd.newsSeen', 'passD-1');
      localStorage.setItem('nd.tour.done', '1');
      localStorage.setItem('nd.tutDone', 'true');
      localStorage.setItem('nd.seenIntro', 'true');
      ${cfg.quietOn ? "localStorage.setItem('nd.set.quietHub', 'true');" : ''}
      ${history === null ? '' : `localStorage.setItem('nd.st.history', ${JSON.stringify(history)});`}
      ${stats === null ? '' : `localStorage.setItem('nd.stats', ${JSON.stringify(stats)});`}
      sessionStorage.setItem('__recap_seeded', '1');
    }
  } catch (e) {} })();`);
  await context.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith(base + '/api/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'offline' }) });
    if (url.startsWith(base)) return route.continue();
    return route.abort();
  });
  const page = await context.newPage();
  if (cfg.reducedMotion) await page.emulateMedia({ reducedMotion: cfg.reducedMotion });
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForFunction(() => !!window.__neonDodge && window.__neonDodge.debugState().screen === 'menu', null, { timeout: 15_000 });
  await page.evaluate((today) => window.__neonDodge.debugSetToday(today), cfg.today || '2026-12-17');
  await wait(120);
  return { context, page, errors };
}

async function storageSnapshot(page) {
  return page.evaluate(() => {
    const out = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key !== null) out[key] = localStorage.getItem(key);
    }
    return out;
  });
}

function changedKeys(before, after) {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  return Array.from(keys).filter((k) => before[k] !== after[k]).sort();
}

async function inspect(page) {
  return page.evaluate(() => {
    const card = document.getElementById('quiet-recap');
    const modes = document.querySelector('.mode-cards');
    const cs = card ? getComputedStyle(card) : null;
    const rectOf = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height };
    };
    const textOf = (id) => document.getElementById(id)?.textContent ?? null;
    const hiddenOf = (id) => {
      const el = document.getElementById(id);
      return el ? el.hidden || getComputedStyle(el).display === 'none' : null;
    };
    const visible = !!card && !card.hidden && cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity || '1') > 0 && rectOf(card).width > 0 && rectOf(card).height > 0;
    const colors = [];
    if (card) {
      for (const el of [card, ...card.querySelectorAll('*')]) {
        const s = getComputedStyle(el);
        colors.push(s.color, s.borderColor, s.backgroundColor);
      }
    }
    const animations = card && card.getAnimations ? card.getAnimations({ subtree: true }).map((a) => a.animationName || a.constructor.name) : [];
    let orderFollows = null;
    if (card && modes) orderFollows = Boolean(modes.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING);
    return {
      width: innerWidth,
      docSW: document.documentElement.scrollWidth,
      screen: window.__neonDodge.debugState().screen,
      calmPlay: document.getElementById('app')?.dataset.calmPlay,
      reduceSetting: document.getElementById('app')?.dataset.reduceMotionSetting,
      quietStored: localStorage.getItem('nd.set.quietHub'),
      historyRaw: localStorage.getItem('nd.st.history'),
      statsRaw: localStorage.getItem('nd.stats'),
      saveSparks: JSON.parse(localStorage.getItem('neonDodge.save') || '{}').sparks,
      coins: window.__neonDodge.debugState().coins,
      card: {
        hidden: card?.hidden,
        visible,
        className: card?.className ?? '',
        rect: rectOf(card),
        modesRect: rectOf(modes),
        orderFollows,
        animationName: cs?.animationName,
        transitionDuration: cs?.transitionDuration,
        animations,
        liveCount: card ? card.querySelectorAll('[aria-live], [role="status"], [role="alert"]').length : null,
        buttonCount: card ? card.querySelectorAll('button, a, input').length : null,
        title: textOf('quiet-recap-title'),
        runs: textOf('quiet-recap-runs'),
        crates: textOf('quiet-recap-crates'),
        best: textOf('quiet-recap-best'),
        empty: textOf('quiet-recap-empty'),
        sr: textOf('quiet-recap-sr'),
        rowsHidden: hiddenOf('quiet-recap-rows'),
        cratesHidden: hiddenOf('quiet-recap-crates'),
        emptyHidden: hiddenOf('quiet-recap-empty'),
        colors,
        text: card?.textContent ?? '',
      },
    };
  });
}

function noRedInState(state, scope) {
  for (const value of state.card.colors) {
    if (typeof value !== 'string') continue;
    const m = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(value);
    if (!m) continue;
    const [r, g, b] = [Number(m[1]), Number(m[2]), Number(m[3])];
    ok(!(r >= 160 && g <= 90 && b <= 90), `${scope}: no red in card styles (got ${value})`);
  }
}

function assertStatic(state, scope) {
  eq(state.card.animationName, 'none', `${scope}: card animation none`);
  eq(state.card.transitionDuration, '0s', `${scope}: card transition none`);
  eq(JSON.stringify(state.card.animations), '[]', `${scope}: no running card animations`);
  eq(state.card.liveCount, 0, `${scope}: no live region or status role in card`);
  eq(state.card.buttonCount, 0, `${scope}: no buttons or links in card`);
  ok(!/anim|rise|fade|pulse|timer|countdown/i.test(state.card.className), `${scope}: no animation class on card`);
}

function assertFits(state, scope) {
  const w = state.width;
  ok(state.docSW <= w + 1, `${scope}: no horizontal page overflow (${state.docSW} > ${w})`);
  ok(state.card.rect.left >= -1 && state.card.rect.right <= w + 1, `${scope}: card inside viewport`);
  ok(state.card.rect.width <= Math.min(620, w) + 1, `${scope}: card width capped at 620/width`);
  ok(state.card.orderFollows === true, `${scope}: card comes after main mode list in DOM`);
  ok(state.card.rect.top >= state.card.modesRect.bottom - 1, `${scope}: card sits below main mode list`);
}

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });
try {
  // A. Quiet on, mid-week counts + optional crate counter, EN/zh at 343 and 1024.
  for (const [width, lang] of [
    [343, 'en'],
    [343, 'zh'],
    [1024, 'en'],
    [1024, 'zh'],
  ]) {
    const scope = `A ${width}-${lang}`;
    const history = [
      entry(4, '2026-12-16', 'campaign'),
      entry(7, '2026-12-15', 'practice'),
      entry(0, '2026-12-14', 'infinite'),
      entry(99, '2026-12-13', 'campaign'),
      entry(98, '2026-12-21', 'campaign'),
    ];
    const { context, page, errors } = await openApp(browser, {
      width,
      lang,
      quietOn: true,
      history,
      stats: { runs: 3, cratesOpened: 5 },
      today: '2026-12-17',
    });
    const state = await inspect(page);
    ok(state.card.visible, `${scope}: card visible when quiet on`);
    eq(state.quietStored, 'true', `${scope}: quiet key on`);
    assertStatic(state, scope);
    assertFits(state, scope);
    noRedInState(state, scope);
    eq(state.card.title, lang === 'zh' ? '本周' : 'This week', `${scope}: heading`);
    eq(state.card.runs, lang === 'zh' ? '对局：3' : 'Runs: 3', `${scope}: runs this week`);
    eq(state.card.crates, lang === 'zh' ? '已开宝箱：5' : 'Crates opened: 5', `${scope}: crates row from nd.stats counter`);
    eq(state.card.cratesHidden, false, `${scope}: crates row visible`);
    eq(state.card.best, lang === 'zh' ? '最高关卡：7' : 'Best level: 7', `${scope}: best level this week`);
    eq(state.card.rowsHidden, false, `${scope}: rows visible`);
    eq(state.card.emptyHidden, true, `${scope}: empty hidden`);
    eq(
      state.card.sr,
      lang === 'zh' ? '本周。对局 3。已开宝箱 5。最高关卡 7。' : 'This week. Runs 3. Crates opened 5. Best level 7.',
      `${scope}: single static SR block`,
    );
    eq(state.coins, 50, `${scope}: no SPARKS change`);
    eq(state.saveSparks, 50, `${scope}: save sparks unchanged`);
    const before = await storageSnapshot(page);
    await page.evaluate(() => window.__neonDodge.debugSetToday('2026-12-17'));
    await wait(80);
    const after = await storageSnapshot(page);
    eq(JSON.stringify(changedKeys(before, after)), JSON.stringify([]), `${scope}: display/refresh writes nothing`);
    ok(!Object.keys(after).some((k) => k.startsWith('nd.recap')), `${scope}: no nd.recap key`);
    eq(after['nd.st.history'], JSON.stringify(history), `${scope}: history read-only`);
    eq(after['nd.stats'], JSON.stringify({ runs: 3, cratesOpened: 5 }), `${scope}: nd.stats read-only`);
    eq(errors.length, 0, `${scope}: no page errors (${errors.join(' | ')})`);
    await context.close();
  }

  // B. Quiet setting gates the card: hidden off, shown live after toggle, hidden again.
  for (const [width, lang] of [
    [343, 'en'],
    [1024, 'zh'],
  ]) {
    const scope = `B ${width}-${lang}`;
    const { context, page, errors } = await openApp(browser, {
      width,
      lang,
      quietOn: false,
      history: [entry(3, '2026-12-15', 'campaign'), entry(6, '2026-12-16', 'practice')],
      today: '2026-12-17',
    });
    const off = await inspect(page);
    eq(off.card.hidden, true, `${scope}: hidden when quiet off`);
    eq(off.card.visible, false, `${scope}: not visible when quiet off`);
    eq(await page.locator('#quiet-recap').isVisible(), false, `${scope}: display none when quiet off`);

    await page.locator('#btn-settings').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'settings', null, { timeout: 10_000 });
    await wait(150);
    const beforeToggle = await storageSnapshot(page);
    await page.locator('#set-quiet-hub').click({ force: true });
    const afterToggle = await storageSnapshot(page);
    eq(afterToggle['nd.set.quietHub'], 'true', `${scope}: toggle writes nd.set.quietHub only (value)`);
    eq(JSON.stringify(changedKeys(beforeToggle, afterToggle)), JSON.stringify(['nd.set.quietHub']), `${scope}: toggle writes only nd.set.quietHub`);
    await page.locator('#btn-settings-close').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu', null, { timeout: 10_000 });
    await wait(120);
    const on = await inspect(page);
    ok(on.card.visible, `${scope}: card appears live after quiet turned on`);
    eq(on.card.runs, lang === 'zh' ? '对局：2' : 'Runs: 2', `${scope}: screenshot/toggle counts`);
    eq(on.card.best, lang === 'zh' ? '最高关卡：6' : 'Best level: 6', `${scope}: toggle best level`);
    eq(on.card.cratesHidden, true, `${scope}: crates row hidden without counter`);
    assertStatic(on, scope);
    assertFits(on, scope);
    noRedInState(on, scope);
    eq(on.card.sr, lang === 'zh' ? '本周。对局 2。最高关卡 6。' : 'This week. Runs 2. Best level 6.', `${scope}: SR omits hidden crates row`);
    eq(on.coins, 50, `${scope}: no SPARKS change after toggle`);
    eq(errors.length, 0, `${scope}: no page errors (${errors.join(' | ')})`);
    await context.close();
  }

  // C. Calm Play + Reduce Motion: card stays static.
  for (const [lang, reduceMotion] of [
    ['en', false],
    ['zh', true],
  ]) {
    const scope = `C ${lang} calm/RM`;
    const calmPatch = {
      calmPlay: true,
      calmSofter: true,
      calmNoBg: true,
      calmSteady: true,
      softerFx: true,
      stillBg: true,
      steadyField: true,
      reduceMotion: true,
    };
    const { context, page, errors } = await openApp(browser, {
      width: 343,
      lang,
      quietOn: true,
      history: [entry(5, '2026-12-16', 'campaign')],
      stats: { cratesOpened: 2 },
      savePatch: calmPatch,
      reducedMotion: reduceMotion ? 'reduce' : undefined,
      today: '2026-12-17',
    });
    const state = await inspect(page);
    ok(state.card.visible, `${scope}: card visible in Calm/RM`);
    eq(state.calmPlay, 'true', `${scope}: Calm Play on`);
    eq(state.reduceSetting, 'true', `${scope}: Reduce Motion setting on`);
    assertStatic(state, scope);
    assertFits(state, scope);
    noRedInState(state, scope);
    eq(state.card.runs, lang === 'zh' ? '对局：1' : 'Runs: 1', `${scope}: run count`);
    eq(state.card.crates, lang === 'zh' ? '已开宝箱：2' : 'Crates opened: 2', `${scope}: crates count`);
    eq(state.card.best, lang === 'zh' ? '最高关卡：5' : 'Best level: 5', `${scope}: best level`);
    eq(errors.length, 0, `${scope}: no page errors (${errors.join(' | ')})`);
    await context.close();
  }

  // D. Empty state and history cleared: empty text only, no zero grid.
  for (const [width, lang] of [
    [343, 'en'],
    [1024, 'zh'],
  ]) {
    const scope = `D ${width}-${lang}`;
    const { context, page, errors } = await openApp(browser, {
      width,
      lang,
      quietOn: true,
      history: [],
      stats: { cratesOpened: 0 },
      today: '2026-12-17',
    });
    let state = await inspect(page);
    ok(state.card.visible, `${scope}: card visible on empty week`);
    eq(state.card.rowsHidden, true, `${scope}: no zero grid rows`);
    eq(state.card.text.includes(lang === 'zh' ? '对局：0' : 'Runs: 0'), false, `${scope}: no zero grid text when empty`);
    eq(state.card.text.includes(lang === 'zh' ? '已开宝箱：0' : 'Crates opened: 0'), false, `${scope}: no zero crates text when empty`);
    eq(state.card.emptyHidden, false, `${scope}: empty text visible`);
    eq(state.card.empty, lang === 'zh' ? '本周还没有对局。' : 'No runs yet this week.', `${scope}: empty copy`);
    eq(state.card.sr, lang === 'zh' ? '本周。本周还没有对局。' : 'This week. No runs yet this week.', `${scope}: empty SR block`);
    eq(state.card.title, lang === 'zh' ? '本周' : 'This week', `${scope}: empty heading`);
    assertStatic(state, scope);
    assertFits(state, scope);
    noRedInState(state, scope);
    eq(state.coins, 50, `${scope}: no SPARKS change on empty`);
    const before = await storageSnapshot(page);
    await page.evaluate(() => window.__neonDodge.debugSetToday('2026-12-17'));
    await wait(80);
    eq(JSON.stringify(changedKeys(before, await storageSnapshot(page))), JSON.stringify([]), `${scope}: empty display writes nothing`);
    eq(errors.length, 0, `${scope}: no page errors (${errors.join(' | ')})`);
    await context.close();
  }
  // History cleared after data existed updates to empty without deleting anything else.
  {
    const scope = 'D cleared';
    const { context, page, errors } = await openApp(browser, {
      width: 343,
      lang: 'en',
      quietOn: true,
      history: [entry(3, '2026-12-16', 'campaign')],
      today: '2026-12-17',
    });
    let state = await inspect(page);
    eq(state.card.runs, 'Runs: 1', `${scope}: starts with a run`);
    const before = await storageSnapshot(page);
    await page.evaluate(() => localStorage.setItem('nd.st.history', '[]'));
    await page.evaluate(() => window.__neonDodge.debugSetToday('2026-12-17'));
    await wait(80);
    state = await inspect(page);
    eq(state.card.emptyHidden, false, `${scope}: empty text after clear`);
    eq(state.card.rowsHidden, true, `${scope}: rows hidden after clear`);
    eq(state.card.sr, 'This week. No runs yet this week.', `${scope}: SR empty after clear`);
    eq(await page.evaluate(() => localStorage.getItem('nd.st.history')), '[]', `${scope}: cleared history stays []`);
    const after = await storageSnapshot(page);
    eq(JSON.stringify(changedKeys(before, after)), JSON.stringify(['nd.st.history']), `${scope}: no other write after manual clear`);
    eq(errors.length, 0, `${scope}: no page errors (${errors.join(' | ')})`);
    await context.close();
  }

  // E. History at 20 shows "20 or more" / "20 或更多"; missing crate counter hides the crates row.
  for (const [width, lang] of [
    [343, 'en'],
    [1024, 'zh'],
  ]) {
    const scope = `E ${width}-${lang}`;
    const twenty = Array.from({ length: 20 }, (_, i) => entry(i === 0 ? 9 : 4, i % 2 === 0 ? '2026-12-17' : '2026-12-16', i === 0 ? 'practice' : 'campaign'));
    const { context, page, errors } = await openApp(browser, {
      width,
      lang,
      quietOn: true,
      history: twenty,
      stats: undefined,
      today: '2026-12-17',
    });
    const state = await inspect(page);
    ok(state.card.visible, `${scope}: card visible at 20`);
    eq(state.card.runs, lang === 'zh' ? '对局：20 或更多' : 'Runs: 20 or more', `${scope}: 20 or more copy`);
    eq(state.card.cratesHidden, true, `${scope}: missing nd.stats crate counter hides row`);
    eq(state.card.best, lang === 'zh' ? '最高关卡：9' : 'Best level: 9', `${scope}: best level from 20 entries`);
    eq(
      state.card.sr,
      lang === 'zh' ? '本周。对局 20 或更多。最高关卡 9。' : 'This week. Runs 20 or more. Best level 9.',
      `${scope}: SR with no crates row`,
    );
    assertStatic(state, scope);
    assertFits(state, scope);
    noRedInState(state, scope);
    eq(state.historyRaw, JSON.stringify(twenty), `${scope}: history raw unchanged`);
    eq(errors.length, 0, `${scope}: no page errors (${errors.join(' | ')})`);
    await context.close();
  }

  // F. Week rollover resets counts, keeps history, and shows empty after a week with no runs.
  {
    const scope = 'F rollover';
    const history = [
      entry(6, '2026-12-20', 'campaign'), // Sunday of W1
      entry(4, '2026-12-16', 'practice'), // W1
      entry(8, '2026-12-21', 'campaign'), // Monday of W2
    ];
    const { context, page, errors } = await openApp(browser, {
      width: 343,
      lang: 'en',
      quietOn: true,
      history,
      today: '2026-12-17',
    });
    let state = await inspect(page);
    ok(state.card.visible, `${scope}: card visible`);
    eq(state.card.runs, 'Runs: 2', `${scope}: W1 counts only W1 runs`);
    eq(state.card.best, 'Best level: 6', `${scope}: W1 best level`);
    const before = await storageSnapshot(page);
    await page.evaluate(() => window.__neonDodge.debugSetToday('2026-12-22'));
    await wait(80);
    state = await inspect(page);
    eq(state.card.runs, 'Runs: 1', `${scope}: W2 counts only W2 runs`);
    eq(state.card.best, 'Best level: 8', `${scope}: W2 best level`);
    await page.evaluate(() => window.__neonDodge.debugSetToday('2026-12-29'));
    await wait(80);
    state = await inspect(page);
    eq(state.card.emptyHidden, false, `${scope}: W3 empty text resets`);
    eq(state.card.rowsHidden, true, `${scope}: W3 rows hidden`);
    eq(state.historyRaw, JSON.stringify(history), `${scope}: rollover does not delete history`);
    const after = await storageSnapshot(page);
    eq(JSON.stringify(changedKeys(before, after)), JSON.stringify([]), `${scope}: rollover writes nothing`);
    eq(errors.length, 0, `${scope}: no page errors (${errors.join(' | ')})`);
    await context.close();
  }

  // G. Large text at 343: card still fits and stays static.
  {
    const scope = 'G large-text 343-zh';
    const { context, page, errors } = await openApp(browser, {
      width: 343,
      lang: 'zh',
      quietOn: true,
      history: [entry(12, '2026-12-16', 'campaign'), entry(0, '2026-12-15', 'infinite')],
      stats: { cratesOpened: 12 },
      savePatch: { textSize: 'l' },
      today: '2026-12-17',
    });
    await page.evaluate(() => {
      document.documentElement.style.setProperty('font-size', '32px');
    });
    await wait(80);
    const state = await inspect(page);
    ok(state.card.visible, `${scope}: card visible at Large text`);
    assertStatic(state, scope);
    assertFits(state, scope);
    noRedInState(state, scope);
    eq(state.card.runs, '对局：2', `${scope}: Large text run count`);
    eq(state.card.crates, '已开宝箱：12', `${scope}: Large text crates`);
    eq(state.card.best, '最高关卡：12', `${scope}: Large text best`);
    eq(errors.length, 0, `${scope}: no page errors (${errors.join(' | ')})`);
    await context.close();
  }

  console.log(`PASS L item 10 quiet hub weekly recap browser checks passed: ${checks}`);
} finally {
  await browser.close();
  server.kill('SIGTERM');
  await wait(250);
}
