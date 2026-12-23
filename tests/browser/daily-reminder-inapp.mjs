#!/usr/bin/env node
/**
 * Browser check for PASS L item 2 HONEST COME-BACK REMINDER (Version A, in-app only).
 * Run from the repo root: node tests/browser/daily-reminder-inapp.mjs
 * Covers 343 px and 1024 px, EN + zh, Reduce Motion and Calm Play, default off,
 * toggle persistence, real next reset time, once-per-day note, Not now / Open
 * Daily Challenge, read-only nd.dcday, static no-red/no-sound/no-push behavior.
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-daily-reminder.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-daily-reminder');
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

const PORT = Number(process.env.DAILY_REMINDER_PORT || 3242);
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
  calmPlay: false,
  calmPlayAt: NOW,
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

const COPY = {
  en: {
    label: 'Daily Challenge reminder',
    desc: 'Shows the next Daily Challenge time and a note when a new one is ready.',
    note: 'Shows in the app only. The app does not send alerts when it is closed.',
    next: 'Next Daily Challenge: 00:00',
    ready: 'A new Daily Challenge is ready.',
    open: 'Open Daily Challenge',
    notNow: 'Not now',
  },
  zh: {
    label: '每日挑战提醒',
    desc: '显示下一次每日挑战的时间，并在新的挑战准备好时显示提示。',
    note: '仅在游戏内显示。游戏关闭时不会发送提醒。',
    next: '下一次每日挑战：00:00',
    ready: '新的每日挑战已准备好。',
    open: '打开每日挑战',
    notNow: '暂不',
  },
};

function initScript(cfg) {
  const save = { ...BASE_SAVE, ...(cfg.savePatch || {}) };
  return `(() => { try {
    if (!sessionStorage.getItem('__remind_seeded')) {
      localStorage.clear();
      const d = new Date();
      const key = (dt) => [dt.getFullYear(), String(dt.getMonth() + 1).padStart(2, '0'), String(dt.getDate()).padStart(2, '0')].join('-');
      const today = key(d);
      const y = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1);
      const t = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
      window.__today = today;
      window.__yesterday = key(y);
      window.__tomorrow = key(t);
      localStorage.setItem('nd.lang', ${JSON.stringify(cfg.lang || 'en')});
      const s = ${JSON.stringify(save)};
      localStorage.setItem('neonDodge.save', JSON.stringify(s));
      localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
      localStorage.setItem('nd.newsSeen', 'passD-1');
      localStorage.setItem('nd.dcday', window.__yesterday + '|1');
      localStorage.setItem('nd.dcbest', '77');
      ${cfg.remindOn ? "localStorage.setItem('nd.set.remind', 'true');" : "localStorage.removeItem('nd.set.remind');"}
      ${cfg.remindOn ? "localStorage.setItem('nd.set.remindSeen', window.__today);" : "localStorage.removeItem('nd.set.remindSeen');"}
      ${cfg.calmPlay ? "localStorage.setItem('nd.calmPlay', 'true');" : "localStorage.removeItem('nd.calmPlay');"}
      sessionStorage.setItem('__remind_seeded', '1');
    }
    window.__remindProbe = { permissionCalls: 0, swCalls: 0, pushCalls: 0 };
    try {
      if (typeof Notification !== 'undefined' && Notification.requestPermission) {
        Notification.requestPermission = () => { window.__remindProbe.permissionCalls++; return Promise.resolve('denied'); };
      }
    } catch {}
    try {
      if (navigator.serviceWorker && navigator.serviceWorker.register) {
        const orig = navigator.serviceWorker.register.bind(navigator.serviceWorker);
        navigator.serviceWorker.register = (...args) => { window.__remindProbe.swCalls++; return orig(...args); };
      }
    } catch {}
    try {
      if (typeof PushManager !== 'undefined' && PushManager.prototype.subscribe) {
        const orig = PushManager.prototype.subscribe;
        PushManager.prototype.subscribe = function (...args) { window.__remindProbe.pushCalls++; return orig.apply(this, args); };
      }
    } catch {}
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

async function openApp(browser, cfg) {
  const width = cfg.width ?? 343;
  const height = cfg.height ?? 760;
  const isMobile = width < 600;
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile,
    hasTouch: isMobile,
    deviceScaleFactor: 1,
  });
  await context.addInitScript(initScript(cfg));
  const apiUrls = [];
  await context.route('**/api/**', (route) => {
    apiUrls.push(route.request().url());
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'offline' }) });
  });
  const page = await context.newPage();
  if (cfg.reducedMotion) await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15_000,
  });
  return { context, page, errors, apiUrls };
}

async function openSettings(page) {
  await page.locator('#btn-settings').click();
  await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'settings', { timeout: 10_000 });
  await page.waitForTimeout(300);
}

async function closeSettings(page) {
  await page.locator('#btn-settings-close').click();
  await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu', { timeout: 10_000 });
  await page.waitForTimeout(150);
}

async function reload(page) {
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15_000,
  });
  await page.waitForTimeout(150);
}

async function settingsState(page) {
  return page.evaluate(() => {
    const row = document.getElementById('set-remind-row');
    const input = document.getElementById('set-remind');
    const label = row?.querySelector('label[for="set-remind"]');
    const descs = Array.from(row?.querySelectorAll('.set-row__desc') || []).map((el) => el.textContent);
    const note = document.getElementById('set-remind-note');
    const next = document.getElementById('set-remind-next');
    const track = row?.querySelector('.set-switch__track');
    const r = (el) => (el ? el.getBoundingClientRect().toJSON() : null);
    const cs = (el) => (el ? getComputedStyle(el) : null);
    return {
      row: r(row),
      label: r(label),
      desc: r(row?.querySelector('.set-row__desc')),
      input: r(input),
      labelText: label?.textContent,
      descText: descs[0],
      noteText: note?.textContent,
      noteHidden: note?.hidden,
      nextText: next?.textContent,
      nextHidden: next?.hidden,
      nextRect: r(next),
      inputChecked: input?.checked,
      inputAria: input?.getAttribute('aria-label'),
      rowAnimation: cs(row)?.animationName,
      rowTransition: cs(row)?.transitionDuration,
      trackTransition: track ? cs(track).transitionDuration : null,
      rowColor: cs(row)?.color,
      nextColor: next ? cs(next).color : null,
      rowText: row?.textContent || '',
    };
  });
}

async function cardState(page) {
  return page.evaluate(() => {
    const card = document.getElementById('daily-reminder');
    const next = document.getElementById('daily-reminder-next');
    const ready = document.getElementById('daily-reminder-ready');
    const actions = document.getElementById('daily-reminder-actions');
    const open = document.getElementById('btn-daily-reminder-open');
    const notNow = document.getElementById('btn-daily-reminder-notnow');
    const r = (el) => (el ? el.getBoundingClientRect().toJSON() : null);
    const cs = (el) => (el ? getComputedStyle(el) : null);
    const colors = [card, next, ready, open, notNow].map((el) => {
      const s = cs(el);
      return s ? { color: s.color, bg: s.backgroundColor, border: s.borderColor } : null;
    });
    const red = colors.some((c) => {
      if (!c) return false;
      return [c.color, c.bg, c.border].some((value) => {
        const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(value || '');
        if (!m) return false;
        const [rr, gg, bb] = [Number(m[1]), Number(m[2]), Number(m[3])];
        return rr > 180 && gg < 90 && bb < 90;
      });
    });
    const d = window.__neonDodge.debugState();
    return {
      hidden: card?.hidden,
      visible: d.dailyReminder.visible,
      noteVisible: d.dailyReminder.noteVisible,
      nextText: next?.textContent,
      nextHidden: next?.hidden,
      readyText: ready?.textContent,
      readyHidden: ready?.hidden,
      actionsHidden: actions?.hidden,
      openText: open?.textContent,
      notNowText: notNow?.textContent,
      cardRect: r(card),
      openRect: r(open),
      notNowRect: r(notNow),
      animation: cs(card)?.animationName,
      transition: cs(card)?.transitionDuration,
      opacity: cs(card)?.opacity,
      transform: cs(card)?.transform,
      red,
      enabled: d.dailyReminder.enabled,
      ready: d.dailyReminder.ready,
      due: d.dailyReminder.due,
      seen: d.dailyReminder.seen,
      nextTime: d.dailyReminder.nextTime,
      dcday: localStorage.getItem('nd.dcday'),
      dcbest: localStorage.getItem('nd.dcbest'),
      remind: localStorage.getItem('nd.set.remind'),
      seenKey: localStorage.getItem('nd.set.remindSeen'),
      played: d.audio.played,
      calmPlay: d.calmPlay,
      reducedMotion: d.reducedMotion,
      probe: window.__remindProbe,
    };
  });
}

const browser = await loadPlaywright().then((chromium) =>
  chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() }),
);
try {
  for (const width of [343, 1024]) {
    for (const lang of ['en', 'zh']) {
      const scope = `${width}/${lang}`;
      const copy = COPY[lang];
      const { context, page, errors, apiUrls } = await openApp(browser, { width, lang });
      const today = await page.evaluate(() => window.__today);
      const yesterday = await page.evaluate(() => window.__yesterday);
      const tomorrow = await page.evaluate(() => window.__tomorrow);

      // Default off: no card, no key, no note.
      const initial = await cardState(page);
      eq(initial.hidden, true, `${scope}: card hidden by default`);
      eq(initial.remind, null, `${scope}: nd.set.remind unset by default`);
      eq(initial.visible, false, `${scope}: debug card hidden by default`);
      eq(initial.dcday, `${yesterday}|1`, `${scope}: nd.dcday seeded yesterday`);

      // Settings row copy, default off, next time hidden.
      await openSettings(page);
      const s0 = await settingsState(page);
      eq(s0.labelText, copy.label, `${scope}: row label`);
      eq(s0.descText, copy.desc, `${scope}: row description`);
      eq(s0.noteText, copy.note, `${scope}: honesty note`);
      eq(s0.inputChecked, false, `${scope}: switch off by default`);
      eq(s0.nextHidden, true, `${scope}: next time hidden while off`);
      ok(s0.row && s0.row.height >= 48, `${scope}: row height >= 48 (got ${s0.row?.height})`);
      ok(s0.row.right <= width + 1 && s0.row.left >= -1, `${scope}: row fits viewport`);
      ok(s0.desc.top >= s0.label.top, `${scope}: description sits under label`);
      ok(s0.rowText.includes(copy.note), `${scope}: note is under the row description`);
      eq(s0.rowAnimation, 'none', `${scope}: row has no animation`);
      eq(s0.rowTransition, '0s', `${scope}: row has no transition`);

      // Toggle on: writes only nd.set.remind, shows next time, keeps nd.dcday read-only.
      await page.locator('#set-remind').click({ force: true });
      eq(await page.evaluate(() => localStorage.getItem('nd.set.remind')), 'true', `${scope}: toggle writes nd.set.remind=true`);
      eq(await page.evaluate(() => localStorage.getItem('nd.dcday')), `${yesterday}|1`, `${scope}: nd.dcday unchanged by toggle`);
      const s1 = await settingsState(page);
      eq(s1.inputChecked, true, `${scope}: switch on`);
      eq(s1.nextHidden, false, `${scope}: next time visible while on`);
      eq(s1.nextText, copy.next, `${scope}: next time uses real reset time`);
      ok(s1.nextRect && s1.nextRect.height > 0, `${scope}: next line has layout`);
      ok(s1.nextRect.right <= width + 1 && s1.nextRect.left >= -1, `${scope}: next line fits viewport`);
      ok(s1.rowText.includes(copy.next), `${scope}: next line is in the row`);

      // Close settings: Home card shows next time and one ready note with two buttons.
      await page.evaluate(() => window.__neonDodge.debugResetAudio());
      await closeSettings(page);
      const c1 = await cardState(page);
      eq(c1.hidden, false, `${scope}: Home card visible when on`);
      eq(c1.visible, true, `${scope}: debug card visible`);
      eq(c1.nextText, copy.next, `${scope}: Home next time`);
      eq(c1.readyText, copy.ready, `${scope}: ready note copy`);
      eq(c1.readyHidden, false, `${scope}: ready note visible`);
      eq(c1.actionsHidden, false, `${scope}: actions visible`);
      eq(c1.noteVisible, true, `${scope}: debug note visible`);
      eq(c1.openText, copy.open, `${scope}: Open button copy`);
      eq(c1.notNowText, copy.notNow, `${scope}: Not now button copy`);
      eq(c1.seenKey, today, `${scope}: note marks today seen once`);
      eq(c1.dcday, `${yesterday}|1`, `${scope}: showing note does not write nd.dcday`);
      eq(c1.dcbest, '77', `${scope}: nd.dcbest unchanged`);
      eq(c1.animation, 'none', `${scope}: card has no animation`);
      eq(c1.transition, '0s', `${scope}: card has no transition`);
      eq(c1.opacity, '1', `${scope}: card is static and opaque`);
      eq(c1.transform, 'none', `${scope}: card has no transform`);
      eq(c1.red, false, `${scope}: card has no red`);
      ok(c1.cardRect.left >= -1 && c1.cardRect.right <= width + 1, `${scope}: card fits viewport`);
      ok(c1.openRect.height >= 48 && c1.notNowRect.height >= 48, `${scope}: buttons are at least 48px tall`);
      ok(c1.openRect.left >= -1 && c1.openRect.right <= width + 1, `${scope}: Open button fits viewport`);
      ok(c1.notNowRect.left >= -1 && c1.notNowRect.right <= width + 1, `${scope}: Not now button fits viewport`);
      ok(c1.openRect.bottom <= c1.cardRect.bottom + 1 && c1.notNowRect.bottom <= c1.cardRect.bottom + 1, `${scope}: buttons stay inside card`);
      eq(c1.probe.permissionCalls, 0, `${scope}: no notification permission prompt`);
      eq(c1.probe.swCalls, 0, `${scope}: no service worker registration`);
      eq(c1.probe.pushCalls, 0, `${scope}: no push subscription`);

      // Reload: setting persists, next time stays, note does not repeat today.
      await reload(page);
      const c2 = await cardState(page);
      eq(c2.remind, 'true', `${scope}: reload keeps setting`);
      eq(c2.hidden, false, `${scope}: reload keeps card visible`);
      eq(c2.nextText, copy.next, `${scope}: reload keeps next time`);
      eq(c2.readyHidden, true, `${scope}: note hidden after once today`);
      eq(c2.actionsHidden, true, `${scope}: actions hidden after once today`);
      eq(c2.noteVisible, false, `${scope}: debug note hidden after once today`);
      eq(c2.seenKey, today, `${scope}: seen day stays today`);

      // Not now: hide the note for today, no sound, reload keeps it hidden.
      await page.evaluate((day) => {
        localStorage.removeItem('nd.set.remindSeen');
        window.__neonDodge.debugSetToday(day);
        window.__neonDodge.debugResetAudio();
      }, today);
      const c3 = await cardState(page);
      eq(c3.readyHidden, false, `${scope}: note shows again when not yet seen today`);
      await page.locator('#btn-daily-reminder-notnow').click();
      const c4 = await cardState(page);
      eq(c4.readyHidden, true, `${scope}: Not now hides the note`);
      eq(c4.actionsHidden, true, `${scope}: Not now hides the actions`);
      eq(c4.hidden, false, `${scope}: Not now keeps next time card`);
      eq(c4.seenKey, today, `${scope}: Not now marks today seen`);
      eq(c4.played, 0, `${scope}: Not now makes no sound`);
      eq(c4.dcday, `${yesterday}|1`, `${scope}: Not now does not write nd.dcday`);
      await reload(page);
      eq((await cardState(page)).readyHidden, true, `${scope}: Not now stays hidden after reload`);

      // Next day: note shows once again; Open Daily Challenge opens Daily Hub and syncs nd.dcday.
      await page.evaluate((day) => {
        window.__neonDodge.debugResetAudio();
        window.__neonDodge.debugSetToday(day);
      }, tomorrow);
      const c5 = await cardState(page);
      eq(c5.readyHidden, false, `${scope}: next day shows one fresh note`);
      eq(c5.played, 0, `${scope}: showing the note makes no sound`);
      eq(c5.seenKey, tomorrow, `${scope}: next day note marks tomorrow seen`);
      await page.locator('#btn-daily-reminder-open').click();
      await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'daily', { timeout: 10_000 });
      const opened = await page.evaluate(() => ({
        screen: window.__neonDodge.debugState().screen,
        dcday: localStorage.getItem('nd.dcday'),
        seen: localStorage.getItem('nd.set.remindSeen'),
        cardHidden: document.getElementById('daily-reminder')?.hidden,
      }));
      eq(opened.screen, 'daily', `${scope}: Open Daily Challenge opens Daily Hub`);
      eq(opened.dcday, `${tomorrow}|0`, `${scope}: Daily Hub syncs nd.dcday normally`);
      eq(opened.seen, tomorrow, `${scope}: Open marks tomorrow seen`);
      eq(opened.cardHidden, true, `${scope}: card hidden while away from Home`);
      await page.locator('#btn-daily-back').click();
      await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu', { timeout: 10_000 });
      await page.waitForTimeout(150);
      const c6 = await cardState(page);
      eq(c6.hidden, false, `${scope}: card returns with next time`);
      eq(c6.readyHidden, true, `${scope}: note hidden after challenge synced`);
      eq(c6.nextText, copy.next, `${scope}: next time stays after Daily Hub`);

      // Toggle off: next time hidden, Home card hidden, reload keeps off.
      await openSettings(page);
      await page.locator('#set-remind').click({ force: true });
      eq(await page.evaluate(() => localStorage.getItem('nd.set.remind')), 'false', `${scope}: toggle off writes false`);
      const s2 = await settingsState(page);
      eq(s2.inputChecked, false, `${scope}: switch off`);
      eq(s2.nextHidden, true, `${scope}: next time hidden when off`);
      await closeSettings(page);
      eq((await cardState(page)).hidden, true, `${scope}: Home card hidden when off`);
      await reload(page);
      const c7 = await cardState(page);
      eq(c7.hidden, true, `${scope}: reload keeps card hidden when off`);
      eq(c7.remind, 'false', `${scope}: reload keeps setting off`);
      eq(c7.probe.permissionCalls, 0, `${scope}: still no permission prompt`);
      eq(c7.probe.swCalls, 0, `${scope}: still no service worker registration`);
      eq(c7.probe.pushCalls, 0, `${scope}: still no push subscription`);
      ok(apiUrls.every((u) => !/push|notify|remind/i.test(u)), `${scope}: no reminder network calls (${apiUrls.join(', ')})`);
      eq(errors.length, 0, `${scope}: no page errors (${errors.join(' | ')})`);
      await context.close();
    }
  }

  // Reduce Motion + Calm Play: static card/row, no sound, settings unchanged.
  for (const width of [343, 1024]) {
    const scope = `RM+Calm ${width}`;
    const { context, page, errors } = await openApp(browser, {
      width,
      lang: 'en',
      remindOn: true,
      reducedMotion: true,
      calmPlay: true,
      savePatch: { reduceMotion: true, calmPlay: true },
    });
    const before = await cardState(page);
    eq(before.hidden, false, `${scope}: card visible with reminder on`);
    eq(before.readyHidden, true, `${scope}: seeded seen today hides note`);
    eq(before.animation, 'none', `${scope}: card animation none`);
    eq(before.transition, '0s', `${scope}: card transition none`);
    eq(before.calmPlay, true, `${scope}: Calm Play stays on`);
    eq(before.reducedMotion, true, `${scope}: Reduce Motion stays on`);
    await page.evaluate(() => {
      localStorage.removeItem('nd.set.remindSeen');
      window.__neonDodge.debugSetToday(window.__today);
      window.__neonDodge.debugResetAudio();
    });
    const shown = await cardState(page);
    eq(shown.readyHidden, false, `${scope}: note shows`);
    eq(shown.animation, 'none', `${scope}: note card animation none`);
    eq(shown.transition, '0s', `${scope}: note card transition none`);
    await page.locator('#btn-daily-reminder-notnow').click();
    const after = await cardState(page);
    eq(after.readyHidden, true, `${scope}: Not now hides note`);
    eq(after.played, 0, `${scope}: Not now makes no sound`);
    eq(after.calmPlay, true, `${scope}: Calm Play unchanged`);
    eq(after.reducedMotion, true, `${scope}: Reduce Motion unchanged`);
    await openSettings(page);
    const s = await settingsState(page);
    eq(s.rowAnimation, 'none', `${scope}: settings row animation none`);
    eq(s.rowTransition, '0s', `${scope}: settings row transition none`);
    eq(s.trackTransition, '0s', `${scope}: switch track transition none`);
    eq(s.nextHidden, false, `${scope}: next time visible`);
    eq(s.nextText, COPY.en.next, `${scope}: next time copy`);
    eq(errors.length, 0, `${scope}: no page errors (${errors.join(' | ')})`);
    await context.close();
  }

  console.log(`daily-reminder browser checks passed: ${checks}`);
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
