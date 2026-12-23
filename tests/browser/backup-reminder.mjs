#!/usr/bin/env node
/**
 * Browser check for Pass F BACKUP REMINDER at 343 px and 1024 px, EN + zh-Hans,
 * plus Calm Play and Reduce Motion.
 * Run after `npm run build`: node tests/browser/backup-reminder.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import net from 'node:net';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIST = path.join(ROOT, 'dist');
if (!fs.existsSync(path.join(DIST, 'index.html'))) {
  console.error('dist/index.html is missing. Run `npm run build` first.');
  process.exit(1);
}

function libEnv() {
  const env = { ...process.env };
  const libRoot = '/tmp/neon-libs';
  const libDir = path.join(libRoot, 'usr', 'lib', 'x86_64-linux-gnu');
  if (!env.LD_LIBRARY_PATH && fs.existsSync(path.join(libDir, 'libglib-2.0.so.0'))) {
    env.LD_LIBRARY_PATH = [libDir, path.join(libRoot, 'lib', 'x86_64-linux-gnu')].join(':');
  }
  if (!env.FONTCONFIG_FILE && fs.existsSync(path.join(libRoot, 'usr', 'share', 'fonts'))) {
    const conf = '/tmp/neon-fonts.conf';
    const cache = '/tmp/neon-fc-cache';
    try {
      fs.mkdirSync(cache, { recursive: true });
      if (!fs.existsSync(conf)) {
        fs.writeFileSync(
          conf,
          `<?xml version="1.0"?>\n<!DOCTYPE fontconfig SYSTEM "fonts.dtd">\n<fontconfig><dir>${libRoot}/usr/share/fonts</dir><cachedir>${cache}</cachedir><include ignore_missing="yes">/etc/fonts/conf.d</include></fontconfig>\n`,
        );
      }
      env.FONTCONFIG_FILE = conf;
    } catch {
      /* Fonts stay as available. */
    }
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

const PORT = Number(process.env.BACKUP_REMINDER_PORT || (await freePort()));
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
      if (res.ok) {
        if (server.exitCode !== null) throw new Error(`vite dev server exited after start:\n${serverLog}`);
        return;
      }
    } catch {
      /* Keep waiting. */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`vite dev server did not start:\n${serverLog}`);
}
await waitForServer();

const DAY = 24 * 60 * 60 * 1000;
const WEEK = 7 * DAY;
const TWO_WEEKS = 14 * DAY;
const NOW = Date.UTC(2026, 11, 17, 10, 0, 0);
const STARTER = 'ship-starhopper';
const COPY = {
  en: {
    title: 'Back up your progress',
    body: 'Keep a copy of your save. Export your code in Settings, then use it on a new device.',
    export: 'Export code',
    got: 'Got it',
    later: 'Later',
    never: 'Stop reminders',
  },
  zh: {
    title: '备份你的进度',
    body: '请保存一份存档。在设置中导出代码，即可在新设备上使用。',
    export: '导出码',
    got: '知道了',
    later: '稍后',
    never: '不再提醒',
  },
};
const COLORS = {
  card: [31, 26, 66],
  border: [43, 36, 86],
  title: [244, 241, 255],
  body: [169, 163, 201],
  primary: [53, 242, 255],
  primaryText: [11, 10, 31],
  other: [43, 36, 86],
  otherText: [244, 241, 255],
};

function seedSave({ calmPlay = false, reduceMotion = false }) {
  return {
    v: 1,
    best: 12345,
    sparks: 5000,
    sparksAt: NOW,
    owned: [STARTER],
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
    sound: true,
    soundAt: NOW,
    music: true,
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
    stats: { runs: 0, streak: 0, bestStreak: 0, lastPlayDate: '', matches: 0, wins: 0, sparksEarned: 0 },
    badgeMigration: 1,
    updatedAt: NOW,
  };
}

const initScript = ({ lang, save, bk = null, calmPlay = false, textSize = null }) => `(() => { try {
  localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
  ${textSize ? `localStorage.setItem('nd.set.textSize', ${JSON.stringify(textSize)});` : ''}
  if (${calmPlay ? 'true' : 'false'}) localStorage.setItem('nd.calmPlay', 'true');
  else localStorage.removeItem('nd.calmPlay');
  if (!localStorage.getItem('neonDodge.save')) {
    const s = ${JSON.stringify(save)};
    localStorage.setItem('neonDodge.save', JSON.stringify(s));
    localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
    localStorage.removeItem('neonDodge.username');
    localStorage.removeItem('neonDodge.leaderboard');
    localStorage.removeItem('neonDodge.blockedNames');
    localStorage.removeItem('neonDodge.campaign');
    localStorage.removeItem('neonDodge.campaign.backup');
    localStorage.setItem('nd.newsSeen', 'passD-1');
    const bk = ${JSON.stringify(bk)};
    if (bk) for (const [key, value] of Object.entries(bk)) localStorage.setItem(key, String(value));
  }
} catch (e) {} })();`;

let checks = 0;
let failed = 0;
function ok(cond, msg) {
  checks++;
  if (cond) return;
  failed++;
  console.error(`FAIL: ${msg}`);
}

const { chromium } = await import('playwright');
const browser = await chromium.launch({
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
  env: libEnv(),
});

const contexts = [];
async function openApp({ width, height, lang, save, bk = null, calmPlay = false, textSize = null }) {
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile: width < 600,
    hasTouch: width < 600,
    deviceScaleFactor: 1,
  });
  contexts.push(context);
  await context.addInitScript(initScript({ lang, save, bk, calmPlay, textSize }));
  const stats = { apiCalls: 0, otherApiCalls: 0, runStartCalls: 0, apiUrls: [], external: 0, errors: [], consoleErrors: [] };
  await context.route('**/api/**', async (route) => {
    const url = route.request().url();
    stats.apiCalls++;
    stats.apiUrls.push(url);
    // The base game requests a leaderboard run ticket when a run starts; that is unrelated to the reminder.
    if (/\/api\/runs\/start(?:\?.*)?$/.test(url)) {
      stats.runStartCalls++;
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, runId: 'test-run-ticket' }) });
      return;
    }
    stats.otherApiCalls++;
    await route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ ok: false }) });
  });
  context.on('request', (req) => {
    const url = req.url();
    if (!url.startsWith(base) && !url.startsWith('data:') && !url.startsWith('blob:') && !url.startsWith('ws:')) stats.external++;
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  page.on('pageerror', (err) => stats.errors.push(String(err && err.message ? err.message : err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') stats.consoleErrors.push(msg.text());
  });
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15_000,
  });
  return { context, page, stats };
}

async function waitMenu(page) {
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15_000,
  });
}

async function reload(page) {
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 45_000 });
  await waitMenu(page);
}

async function bkRaw(page) {
  return page.evaluate(() => {
    const keys = ['nd.bk.need', 'nd.bk.last', 'nd.bk.later', 'nd.bk.got', 'nd.bk.off', 'nd.bk.done', 'nd.bk.dayCount', 'nd.bk.dayLast'];
    const out = {};
    for (const key of keys) out[key] = localStorage.getItem(key);
    return out;
  });
}

async function cardState(page) {
  return page.evaluate(() => {
    const el = document.getElementById('backup-reminder');
    const d = window.__neonDodge.debugState();
    const r = el?.getBoundingClientRect();
    return {
      hidden: el?.hidden ?? true,
      display: el ? getComputedStyle(el).display : '',
      width: r?.width ?? 0,
      height: r?.height ?? 0,
      visible: d.backupReminder.visible,
      debug: d.backupReminder,
      screen: d.screen,
    };
  });
}

async function cardSnapshot(page) {
  return page.evaluate(() => {
    const card = document.getElementById('backup-reminder');
    const q = (sel) => card?.querySelector(sel) ?? null;
    const text = (el) => (el ? (el.innerText ?? '').replace(/\s+/g, ' ').trim() : null);
    const rect = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: r.width, h: r.height };
    };
    const style = (el) => {
      if (!el) return null;
      const cs = getComputedStyle(el);
      return {
        color: cs.color,
        bg: cs.backgroundColor,
        borderTop: cs.borderTopColor,
        borderTopWidth: cs.borderTopWidth,
        radius: cs.borderTopLeftRadius,
        paddingTop: cs.paddingTop,
        paddingRight: cs.paddingRight,
        paddingBottom: cs.paddingBottom,
        paddingLeft: cs.paddingLeft,
        rowGap: cs.rowGap,
        columnGap: cs.columnGap,
        fontSize: cs.fontSize,
        lineHeight: cs.lineHeight,
        textAlign: cs.textAlign,
        animationName: cs.animationName,
        animationDuration: cs.animationDuration,
        transitionDuration: cs.transitionDuration,
        transform: cs.transform,
        opacity: cs.opacity,
        display: cs.display,
        visibility: cs.visibility,
        overflowX: el.scrollWidth > el.clientWidth + 1,
      };
    };
    const lines = (el) => {
      if (!el) return null;
      const cs = getComputedStyle(el);
      const lineHeight = Number.parseFloat(cs.lineHeight) || Number.parseFloat(cs.fontSize) * 1.2;
      const r = el.getBoundingClientRect();
      return {
        lineHeight,
        height: r.height,
        lines: r.height / lineHeight,
        scrollHeight: el.scrollHeight,
        clientHeight: el.clientHeight,
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
      };
    };
    const visibleSpan = (btn) => Array.from(btn?.children ?? []).find((el) => getComputedStyle(el).display !== 'none') ?? null;
    const close = q('#btn-bk-got');
    const exp = q('#btn-bk-export');
    const later = q('#btn-bk-later');
    const never = q('#btn-bk-never');
    const title = q('#bk-title');
    const body = q('.bk-card__body');
    const actions = q('.bk-card__actions');
    const all = card ? [card, ...card.querySelectorAll('*')] : [];
    const animated = all.filter((el) => {
      const cs = getComputedStyle(el);
      return (
        (cs.animationName && cs.animationName !== 'none') ||
        (cs.transitionDuration || '').split(',').some((v) => v.trim() !== '0s' && v.trim() !== '')
      );
    }).length;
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
    const r = rect(card);
    return {
      hidden: card?.hidden === true,
      rect: r,
      viewport: { w: window.innerWidth, h: window.innerHeight },
      style: style(card),
      title: { text: text(title), rect: rect(title), style: style(title), lines: lines(title) },
      body: { text: text(body), rect: rect(body), style: style(body), lines: lines(body) },
      close: {
        text: text(close),
        aria: close?.getAttribute('aria-label') ?? null,
        rect: rect(close),
        style: style(close),
        span: lines(visibleSpan(close)),
      },
      export: {
        text: text(exp),
        rect: rect(exp),
        style: style(exp),
        span: lines(visibleSpan(exp)),
      },
      later: {
        text: text(later),
        rect: rect(later),
        style: style(later),
        span: lines(visibleSpan(later)),
      },
      never: {
        text: text(never),
        rect: rect(never),
        style: style(never),
        span: lines(visibleSpan(never)),
      },
      actions: { rect: rect(actions), style: style(actions) },
      buttons: card ? card.querySelectorAll('button').length : 0,
      progressbars: card ? card.querySelectorAll('[role="progressbar"], progress').length : 0,
      liveRegions: card ? card.querySelectorAll('[aria-live]').length : 0,
      cardText: text(card),
      animated,
      reds: reds.length,
    };
  });
}

async function textBoxReport(page) {
  return page.evaluate(() => {
    const card = document.getElementById('backup-reminder');
    if (!card || card.hidden) return { hidden: true, overflows: [], escaped: [], titleStyle: null, titleLines: 0 };
    const cardRect = card.getBoundingClientRect();
    const overflows = [];
    const escaped = [];
    const els = [card, ...card.querySelectorAll('*')];
    for (const el of els) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const text = (el.innerText ?? '').trim();
      if (!text) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const overflowY = el.scrollHeight - el.clientHeight;
      const overflowX = el.scrollWidth - el.clientWidth;
      if (overflowY > 1 || overflowX > 1) {
        overflows.push({
          id: el.id || null,
          cls: String(el.className || ''),
          text: text.slice(0, 40),
          scrollHeight: el.scrollHeight,
          clientHeight: el.clientHeight,
          scrollWidth: el.scrollWidth,
          clientWidth: el.clientWidth,
          fontSize: cs.fontSize,
          lineHeight: cs.lineHeight,
        });
      }
      for (const rr of el.getClientRects()) {
        if (rr.width === 0 || rr.height === 0) continue;
        if (
          rr.left < cardRect.left - 1 ||
          rr.right > cardRect.right + 1 ||
          rr.top < cardRect.top - 1 ||
          rr.bottom > cardRect.bottom + 1
        ) {
          escaped.push({
            id: el.id || null,
            cls: String(el.className || ''),
            text: text.slice(0, 40),
            rect: { left: rr.left, right: rr.right, top: rr.top, bottom: rr.bottom },
          });
          break;
        }
      }
    }
    const title = document.getElementById('bk-title');
    const titleCs = getComputedStyle(title);
    const titleLineHeight = parseFloat(titleCs.lineHeight) || parseFloat(titleCs.fontSize) * 1.2;
    const titleRect = title.getBoundingClientRect();
    return {
      hidden: false,
      card: { top: cardRect.top, bottom: cardRect.bottom, left: cardRect.left, right: cardRect.right, width: cardRect.width, height: cardRect.height },
      viewport: { w: window.innerWidth, h: window.innerHeight },
      titleStyle: {
        lineClamp: titleCs.webkitLineClamp,
        overflow: titleCs.overflow,
        textOverflow: titleCs.textOverflow,
        scrollHeight: title.scrollHeight,
        clientHeight: title.clientHeight,
      },
      titleLines: titleRect.height / titleLineHeight,
      overflows,
      escaped,
    };
  });
}

function rgbOf(text) {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(String(text || ''));
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}
function sameRgb(text, expected) {
  const c = rgbOf(text);
  return !!c && c[0] === expected[0] && c[1] === expected[1] && c[2] === expected[2];
}
function near(a, b, tol = 0.75) {
  return Math.abs(a - b) <= tol;
}
function allTransitionZero(duration) {
  return String(duration || '')
    .split(',')
    .every((v) => v.trim() === '0s' || v.trim() === '');
}
function decodedPayload(code) {
  const payload = code.split('.')[2];
  const b64 = payload.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (payload.length % 4)) % 4);
  return JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
}

async function startInfiniteAndDie(page, score = 50) {
  await page.locator('#btn-start').click();
  await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'playing', { timeout: 8_000 });
  await page.evaluate((score) => window.__neonDodge.debugKill(score), score);
  await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'gameover', { timeout: 12_000 });
}

async function waitResultSettled(page) {
  await page.waitForFunction(
    () => {
      const d = window.__neonDodge?.debugState?.();
      const over = document.getElementById('screen-over');
      return d?.screen === 'gameover' && over?.classList.contains('show') && !over.classList.contains('is-seq');
    },
    { timeout: 10_000 },
  );
}

async function closeResultToHome(page) {
  await waitResultSettled(page);
  // The base run-end layout hides this button on the result card, so trigger the wired result action directly.
  await page.evaluate(() => document.getElementById('btn-menu')?.click());
  await waitMenu(page);
}

let passedChecks = 0;
try {
  // -------------------------------------------------------------------------
  // 1. Layout and copy at 343 and 1024, EN + zh, and no block on play.
  // -------------------------------------------------------------------------
  const layoutCases = [
    { width: 343, height: 740, lang: 'en' },
    { width: 343, height: 740, lang: 'zh' },
    { width: 1024, height: 768, lang: 'en' },
    { width: 1024, height: 768, lang: 'zh' },
  ];
  for (const c of layoutCases) {
    const tag = `${c.width}-${c.lang}`;
    const { page, stats } = await openApp({
      width: c.width,
      height: c.height,
      lang: c.lang,
      save: seedSave({}),
      bk: { 'nd.bk.need': 1 },
    });
    await page.waitForFunction(() => !document.getElementById('backup-reminder')?.hidden, { timeout: 8_000 });
    const s = await cardSnapshot(page);
    const copy = COPY[c.lang];

    ok(!s.hidden, `${tag}: card is shown on Home when need=1`);
    ok(s.style.display === 'flex', `${tag}: card uses flex layout (${s.style.display})`);
    ok(s.style.visibility === 'visible' && s.style.opacity === '1', `${tag}: card is visible and opaque`);
    ok(
      near(Number.parseFloat(s.style.paddingTop), 12) &&
        near(Number.parseFloat(s.style.paddingRight), 12) &&
        near(Number.parseFloat(s.style.paddingBottom), 12) &&
        near(Number.parseFloat(s.style.paddingLeft), 12),
      `${tag}: padding is 12 px (${s.style.paddingTop}/${s.style.paddingRight}/${s.style.paddingBottom}/${s.style.paddingLeft})`,
    );
    ok(s.style.radius === '16px', `${tag}: radius is 16 px (${s.style.radius})`);
    ok(near(Number.parseFloat(s.style.rowGap), 8, 0.1), `${tag}: column gap is 8 px (${s.style.rowGap})`);
    ok(sameRgb(s.style.bg, COLORS.card), `${tag}: card background is #1F1A42 (${s.style.bg})`);
    ok(sameRgb(s.style.borderTop, COLORS.border) && near(Number.parseFloat(s.style.borderTopWidth), 1), `${tag}: card border is #2B2456 (${s.style.borderTop})`);
    ok(sameRgb(s.title.style.color, COLORS.title), `${tag}: title colour is #F4F1FF`);
    ok(sameRgb(s.body.style.color, COLORS.body), `${tag}: body colour is #A9A3C9`);
    ok(sameRgb(s.export.style.bg, COLORS.primary), `${tag}: primary button background is #35F2FF (${s.export.style.bg})`);
    ok(sameRgb(s.export.style.color, COLORS.primaryText), `${tag}: primary button text is #0B0A1F (${s.export.style.color})`);
    for (const name of ['later', 'never', 'close']) {
      ok(sameRgb(s[name].style.bg, COLORS.other), `${tag}: ${name} background is #2B2456 (${s[name].style.bg})`);
      ok(sameRgb(s[name].style.color, COLORS.otherText), `${tag}: ${name} text is #F4F1FF (${s[name].style.color})`);
    }
    ok(s.reds === 0, `${tag}: no red colours in the card (${s.reds})`);

    ok(s.title.text === copy.title, `${tag}: title copy (${s.title.text})`);
    ok(s.body.text === copy.body, `${tag}: body copy (${s.body.text})`);
    ok(s.export.text === copy.export, `${tag}: Export button copy (${s.export.text})`);
    ok(s.later.text === copy.later, `${tag}: Later button copy (${s.later.text})`);
    ok(s.never.text === copy.never, `${tag}: Stop reminders button copy (${s.never.text})`);
    ok(s.close.aria === copy.got, `${tag}: X label uses bk.got (${s.close.aria})`);
    ok(s.close.text === '×', `${tag}: X shows a static × glyph (${s.close.text})`);
    ok(s.buttons === 4, `${tag}: card has exactly four buttons (${s.buttons})`);
    ok(s.progressbars === 0 && s.liveRegions === 0, `${tag}: card has no timer, progress bar or live region`);
    ok(!/\d|%|SPARKS|火花|urgent|lost|risk|expire|last chance|丢失|风险|过期|仅剩|立即/i.test(s.cardText || ''), `${tag}: no urgency, counter, loss or SPARKS text (${s.cardText})`);

    // Text wraps to at most 2 lines and is not cut off.
    ok(s.title.lines.scrollHeight <= s.title.lines.clientHeight + 1, `${tag}: title is not clipped (${s.title.lines.scrollHeight}/${s.title.lines.clientHeight})`);
    ok(s.title.lines.lines <= 2.05, `${tag}: title wraps to at most 2 lines (${s.title.lines.lines.toFixed(2)})`);
    ok(s.body.lines.scrollHeight <= s.body.lines.clientHeight + 1, `${tag}: body is not clipped (${s.body.lines.scrollHeight}/${s.body.lines.clientHeight})`);
    ok(s.body.lines.lines <= 2.05, `${tag}: body wraps to at most 2 lines (${s.body.lines.lines.toFixed(2)})`);
    for (const name of ['close', 'export', 'later', 'never']) {
      const b = s[name];
      ok(b.rect.w >= 48 && b.rect.h >= 48, `${tag}: ${name} touch target is at least 48x48 (${b.rect.w.toFixed(1)}x${b.rect.h.toFixed(1)})`);
      ok(near(b.rect.h, 48), `${tag}: ${name} height is 48 px (${b.rect.h})`);
      ok(!b.style.overflowX, `${tag}: ${name} has no horizontal overflow`);
      if (b.span) {
        ok(b.span.lines <= 2.05, `${tag}: ${name} label wraps to at most 2 lines (${b.span.lines.toFixed(2)})`);
        ok(b.span.scrollWidth <= b.span.clientWidth + 1, `${tag}: ${name} label has no horizontal overflow`);
      }
    }
    ok(near(s.close.rect.w, 48) && near(s.close.rect.h, 48), `${tag}: X is 48x48 (${s.close.rect.w}x${s.close.rect.h})`);

    ok(!s.title.style.overflowX && !s.body.style.overflowX && !s.style.overflowX, `${tag}: no card text overflow`);

    if (c.width === 343) {
      ok(near(s.rect.w, 311), `${tag}: card width is 311 px (${s.rect.w})`);
      ok(near(s.rect.x, 16), `${tag}: card left margin is 16 px (${s.rect.x})`);
      ok(s.rect.h >= 196 - 0.5, `${tag}: card min-height is at least 196 px (${s.rect.h})`);
      ok(s.export.rect.x >= s.rect.x && s.export.rect.right <= s.rect.right + 0.5, `${tag}: Export button is inside the card`);
      ok(s.export.rect.w >= s.rect.w - 27, `${tag}: Export button is full-width (${s.export.rect.w} of ${s.rect.w})`);
      ok(near(s.later.rect.y, s.never.rect.y, 1), `${tag}: Later and Stop reminders share one row`);
      ok(s.export.rect.bottom <= s.later.rect.top + 0.5, `${tag}: Export button is above the other two`);
      ok(near(s.later.rect.top - s.export.rect.bottom, 8, 1.5), `${tag}: action row gap is 8 px (${s.later.rect.top - s.export.rect.bottom})`);
      ok(s.later.rect.w >= 48 && s.never.rect.w >= 48, `${tag}: bottom buttons keep 48 px min width`);
    } else {
      ok(near(s.rect.w, 640), `${tag}: card width is 640 px (${s.rect.w})`);
      ok(near(s.rect.x, (1024 - 640) / 2), `${tag}: card is centered (${s.rect.x})`);
      ok(s.rect.h >= 140 - 0.5, `${tag}: card min-height is at least 140 px (${s.rect.h})`);
      ok(near(s.export.rect.y, s.later.rect.y, 1) && near(s.later.rect.y, s.never.rect.y, 1), `${tag}: all three actions share one row`);
      ok(s.export.rect.w >= 48 && s.export.rect.right <= s.later.rect.x + 0.5, `${tag}: Export is beside Later`);
      ok(s.later.rect.right <= s.never.rect.x + 0.5, `${tag}: Later is beside Stop reminders`);
      ok(s.style.textAlign === 'left' && s.title.style.textAlign === 'left' && s.body.style.textAlign === 'left', `${tag}: text is left aligned`);
      const bottomGap = s.rect.bottom - Math.max(s.export.rect.bottom, s.later.rect.bottom, s.never.rect.bottom);
      ok(bottomGap >= 12 && bottomGap <= 14, `${tag}: actions sit at the bottom of the card (bottom gap ${bottomGap.toFixed(1)})`);
    }

    ok(s.rect.top >= -0.5 && s.rect.bottom <= s.viewport.h + 0.5, `${tag}: card is fully visible on the first Home frame (${s.rect.top.toFixed(1)}..${s.rect.bottom.toFixed(1)} / ${s.viewport.h})`);
    ok(s.title.style.animationName === 'none' && s.title.style.transitionDuration === '0s', `${tag}: card title is static`);
    ok(s.animated === 0, `${tag}: no animation or transition on the card or children (${s.animated})`);
    ok(s.style.transform === 'none', `${tag}: card has no transform`);
    ok(stats.apiCalls === 0 && stats.external === 0, `${tag}: no network calls (${stats.apiCalls}/${stats.external})`);
    ok(stats.errors.length === 0 && stats.consoleErrors.length === 0, `${tag}: no page errors (${stats.errors.concat(stats.consoleErrors).join(' | ')})`);

    // Card on Home does not block play; no show during the run or result.
    if (c.width === 343 && c.lang === 'en') {
      const lastBefore = (await bkRaw(page))['nd.bk.last'];
      ok(Number(lastBefore) > 0, '343-en: nd.bk.last is recorded when the card is shown');
      await page.locator('#btn-start').click();
      await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'playing', { timeout: 8_000 });
      const during = await cardState(page);
      ok(during.visible === false && during.hidden === true, '343-en: card is hidden during the run');
      await page.evaluate(() => window.__neonDodge.debugKill(50));
      await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'gameover', { timeout: 12_000 });
      const over = await cardState(page);
      ok(over.visible === false && over.hidden === true, '343-en: card is hidden on the result screen');
      await closeResultToHome(page);
      const home = await cardState(page);
      ok(home.visible === false && home.hidden === true, '343-en: no second show within 7 days after a run result closes');
      ok(stats.otherApiCalls === 0 && stats.external === 0, `343-en: play flow made no calls besides the base run-ticket request (${stats.apiUrls.join(', ')})`);
    }
    await page.context().close();
  }

  // -------------------------------------------------------------------------
  // 1b. All text fits its box at 1024, every text size and 200%, plus phone 440x956 and iPad 2048x2732.
  // -------------------------------------------------------------------------
  const fitCases = [
    { tag: '343-en', width: 343, height: 740, lang: 'en' },
    { tag: '343-zh', width: 343, height: 740, lang: 'zh' },
    { tag: '343x596-en', width: 343, height: 596, lang: 'en' },
    { tag: '343x596-zh', width: 343, height: 596, lang: 'zh' },
    { tag: '343x596-en-200', width: 343, height: 596, lang: 'en', rootFont: 32 },
    { tag: '343x596-zh-200', width: 343, height: 596, lang: 'zh', rootFont: 32 },
    { tag: '1024-en', width: 1024, height: 768, lang: 'en' },
    { tag: '1024-zh', width: 1024, height: 768, lang: 'zh' },
    { tag: '1024-en-small', width: 1024, height: 768, lang: 'en', textSize: 's' },
    { tag: '1024-zh-small', width: 1024, height: 768, lang: 'zh', textSize: 's' },
    { tag: '1024-en-large', width: 1024, height: 768, lang: 'en', textSize: 'l' },
    { tag: '1024-zh-large', width: 1024, height: 768, lang: 'zh', textSize: 'l' },
    { tag: '1024-en-200', width: 1024, height: 768, lang: 'en', rootFont: 32 },
    { tag: '1024-zh-200', width: 1024, height: 768, lang: 'zh', rootFont: 32 },
    { tag: '440x956-en', width: 440, height: 956, lang: 'en' },
    { tag: '440x956-zh', width: 440, height: 956, lang: 'zh' },
    { tag: '440x956-en-200', width: 440, height: 956, lang: 'en', rootFont: 32 },
    { tag: '440x956-zh-200', width: 440, height: 956, lang: 'zh', rootFont: 32 },
    { tag: '440x956-en-200-large', width: 440, height: 956, lang: 'en', textSize: 'l', rootFont: 32 },
    { tag: '440x956-zh-200-large', width: 440, height: 956, lang: 'zh', textSize: 'l', rootFont: 32 },
    { tag: '2048x2732-en-200', width: 2048, height: 2732, lang: 'en', rootFont: 32 },
    { tag: '2048x2732-zh-200', width: 2048, height: 2732, lang: 'zh', rootFont: 32 },
    { tag: '2048x2732-en-200-large', width: 2048, height: 2732, lang: 'en', textSize: 'l', rootFont: 32 },
    { tag: '2048x2732-zh-200-large', width: 2048, height: 2732, lang: 'zh', textSize: 'l', rootFont: 32 },
  ];
  const proofDir = path.join(ROOT, 'qa', 'backup-reminder-proof');
  const shotTags = new Set(['343-en', '343-zh', '343x596-en', '343x596-zh', '343x596-en-200', '343x596-zh-200', '1024-en', '1024-zh', '440x956-en', '440x956-zh', '440x956-en-200', '440x956-zh-200']);
  for (const c of fitCases) {
    const { page, stats } = await openApp({
      width: c.width,
      height: c.height,
      lang: c.lang,
      save: seedSave({}),
      bk: { 'nd.bk.need': 1 },
      textSize: c.textSize ?? null,
    });
    try {
      await page.waitForFunction(() => !document.getElementById('backup-reminder')?.hidden, { timeout: 8_000 });
      if (c.rootFont) {
        await page.addStyleTag({ content: `html { font-size: ${c.rootFont}px !important; }` });
        await page.waitForTimeout(80);
      }
      // At 200% text on a short phone the Home menu scrolls under the toast band.
      // Bring the reminder into view before checking that it fits on screen.
      await page.locator('#backup-reminder').scrollIntoViewIfNeeded();
      const report = await textBoxReport(page);
      const overflowText = report.overflows.map((o) => `${o.id || o.cls}:${o.text}:${o.scrollHeight}/${o.clientHeight} ${o.scrollWidth}/${o.clientWidth}`).join('; ');
      const escapedText = report.escaped.map((o) => `${o.id || o.cls}:${o.text}`).join('; ');
      ok(!report.hidden, `${c.tag}: card is shown`);
      ok(report.overflows.length === 0, `${c.tag}: every text fits its box (${overflowText})`);
      ok(report.escaped.length === 0, `${c.tag}: every text stays inside the card (${escapedText})`);
      ok(
        report.titleStyle.lineClamp === 'none' && report.titleStyle.overflow !== 'hidden' && report.titleStyle.textOverflow !== 'ellipsis',
        `${c.tag}: title has no clamp, hidden overflow or ellipsis (${JSON.stringify(report.titleStyle)})`,
      );
      ok(
        report.titleStyle.scrollHeight <= report.titleStyle.clientHeight + 1,
        `${c.tag}: title is not clipped (${report.titleStyle.scrollHeight}/${report.titleStyle.clientHeight})`,
      );
      ok(
        report.card.left >= -0.5 && report.card.right <= report.viewport.w + 0.5,
        `${c.tag}: card stays inside the viewport width (${report.card.left.toFixed(1)}..${report.card.right.toFixed(1)} / ${report.viewport.w})`,
      );
      if ((c.width === 343 && c.height === 596) || (c.width === 440 && c.height === 956) || (c.width === 2048 && c.height === 2732)) {
        ok(
          report.card.top >= -0.5 && report.card.bottom <= report.viewport.h + 0.5,
          `${c.tag}: card stays inside the viewport height (${report.card.top.toFixed(1)}..${report.card.bottom.toFixed(1)} / ${report.viewport.h})`,
        );
        ok(report.titleLines <= 2.05, `${c.tag}: title wraps to at most two lines (${report.titleLines.toFixed(2)})`);
      }
      ok(stats.errors.length === 0 && stats.consoleErrors.length === 0, `${c.tag}: no page errors (${stats.errors.concat(stats.consoleErrors).join(' | ')})`);
      if (shotTags.has(c.tag)) {
        fs.mkdirSync(proofDir, { recursive: true });
        await page.waitForTimeout(700);
        await page.screenshot({ path: path.join(proofDir, `backup-reminder-${c.tag}.png`) });
      }
    } finally {
      await page.context().close();
    }
  }

  // -------------------------------------------------------------------------
  // 2. Trigger: no card before first crate; first crate open sets need=1 and shows on Home.
  // -------------------------------------------------------------------------
  {
    const { page, stats } = await openApp({ width: 343, height: 740, lang: 'en', save: seedSave({}) });
    ok((await cardState(page)).visible === false, 'crate: no card before the first crate open');
    ok((await bkRaw(page))['nd.bk.need'] === null, 'crate: nd.bk.need is not set before the first crate');
    await page.locator('#btn-shop').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'loot', { timeout: 8_000 });
    ok((await cardState(page)).visible === false, 'crate: card is not visible in the crate screen');
    await page.locator('.shop-tile').first().click();
    await page.waitForFunction(() => !document.getElementById('shop-sheet')?.hidden, { timeout: 8_000 });
    await page.locator('#btn-loot-open-one').click();
    await page.waitForFunction(() => localStorage.getItem('nd.bk.need') === '1', { timeout: 8_000 });
    const lootState = await cardState(page);
    ok(lootState.visible === false && lootState.hidden === true, 'crate: card stays hidden while the crate reveal is open');
    ok((await bkRaw(page))['nd.bk.last'] === null, 'crate: nd.bk.last is not written before the card shows');
    await page.locator('#btn-loot-close').click();
    await waitMenu(page);
    await page.waitForFunction(() => !document.getElementById('backup-reminder')?.hidden, { timeout: 8_000 });
    const home = await cardSnapshot(page);
    ok(!home.hidden, 'crate: card appears on Home after the crate reveal closes');
    ok(Number((await bkRaw(page))['nd.bk.last']) > 0, 'crate: nd.bk.last is recorded when shown');
    ok(stats.apiCalls === 0 && stats.external === 0, 'crate: no network calls during the crate flow');
    ok(stats.errors.length === 0 && stats.consoleErrors.length === 0, 'crate: no page errors');
    await page.context().close();
  }

  // -------------------------------------------------------------------------
  // 3. Trigger: day count +1 once per UTC+8 date; card on day 3 after result closes.
  // -------------------------------------------------------------------------
  {
    const { page, stats } = await openApp({ width: 343, height: 740, lang: 'en', save: seedSave({}) });
    ok((await cardState(page)).visible === false, 'day3: no card before the third run day');
    const runs = [
      { day: '2026-12-16', count: 1, need: false, show: false },
      { day: '2026-12-16', count: 1, need: false, show: false },
      { day: '2026-12-17', count: 2, need: false, show: false },
      { day: '2026-12-18', count: 3, need: true, show: true },
    ];
    for (let i = 0; i < runs.length; i++) {
      const run = runs[i];
      await page.evaluate((day) => window.__neonDodge.debugSetToday(day), run.day);
      await startInfiniteAndDie(page, 40 + i);
      const during = await cardState(page);
      ok(during.visible === false && during.hidden === true, `day3 run ${i + 1}: card not visible during run/result`);
      await closeResultToHome(page);
      const raw = await bkRaw(page);
      const state = await cardState(page);
      ok(raw['nd.bk.dayCount'] === String(run.count), `day3 run ${i + 1}: dayCount is ${run.count} (${raw['nd.bk.dayCount']})`);
      ok(raw['nd.bk.dayLast'] === run.day, `day3 run ${i + 1}: dayLast is ${run.day} (${raw['nd.bk.dayLast']})`);
      ok((raw['nd.bk.need'] === '1') === run.need, `day3 run ${i + 1}: need=${run.need ? 1 : 0}`);
      ok(state.visible === run.show, `day3 run ${i + 1}: card visible=${run.show} on Home`);
      if (run.show) ok(Number(raw['nd.bk.last']) > 0, 'day3: nd.bk.last recorded on the day 3 show');
    }
    ok(stats.otherApiCalls === 0 && stats.external === 0, `day3: no network calls besides base run tickets during runs (${stats.apiUrls.join(', ')})`);
    ok(stats.errors.length === 0 && stats.consoleErrors.length === 0, 'day3: no page errors');
    await page.context().close();
  }

  // -------------------------------------------------------------------------
  // 4. Timing: 7-day show gap, X/Got it 14 days, Later 7 days, off forever, reloads.
  // -------------------------------------------------------------------------
  {
    const { page, stats } = await openApp({
      width: 343,
      height: 740,
      lang: 'en',
      save: seedSave({}),
      bk: { 'nd.bk.need': 1 },
    });
    await page.waitForFunction(() => !document.getElementById('backup-reminder')?.hidden, { timeout: 8_000 });
    const first = await bkRaw(page);
    const firstLast = Number(first['nd.bk.last']);
    ok(firstLast > 0, 'timing: first show records last');

    await reload(page);
    ok((await cardState(page)).visible === false && (await cardState(page)).hidden === true, 'timing: no second show on reload within 7 days');
    ok((await bkRaw(page))['nd.bk.last'] === String(firstLast), 'timing: hidden reload keeps last');

    await page.evaluate((ms) => {
      localStorage.setItem('nd.bk.last', String(Date.now() - ms - 2000));
      localStorage.removeItem('nd.bk.later');
      localStorage.removeItem('nd.bk.got');
    }, WEEK);
    await reload(page);
    await page.waitForFunction(() => !document.getElementById('backup-reminder')?.hidden, { timeout: 8_000 });
    const secondLast = Number((await bkRaw(page))['nd.bk.last']);
    ok(secondLast > firstLast, 'timing: card shows again after 7 days and records a new last');

    // X = Got it: hides 14 days, no sound.
    await page.evaluate(() => window.__neonDodge.debugResetAudio());
    await page.locator('#btn-bk-got').click();
    let raw = await bkRaw(page);
    ok((await cardState(page)).hidden === true && (await cardState(page)).visible === false, 'timing: X hides the card at once');
    ok(Number(raw['nd.bk.got']) > 0, 'timing: X sets nd.bk.got');
    ok((await page.evaluate(() => window.__neonDodge.debugState().audio.played)) === 0, 'timing: X makes no sound');
    await reload(page);
    ok((await cardState(page)).visible === false, 'timing: X hides across reload');
    await page.evaluate((ms) => {
      localStorage.setItem('nd.bk.last', String(Date.now() - ms - 2000));
      localStorage.setItem('nd.bk.got', String(Date.now() - ms + 60000));
    }, TWO_WEEKS);
    await reload(page);
    ok((await cardState(page)).visible === false, 'timing: Got it still hides at 14 days minus 1 minute');
    await page.evaluate((ms) => {
      localStorage.setItem('nd.bk.got', String(Date.now() - ms - 2000));
    }, TWO_WEEKS);
    await reload(page);
    await page.waitForFunction(() => !document.getElementById('backup-reminder')?.hidden, { timeout: 8_000 });
    ok(true, 'timing: card returns after 14 days');

    // Later: hides 7 days, no sound.
    await page.evaluate(() => window.__neonDodge.debugResetAudio());
    await page.locator('#btn-bk-later').click();
    raw = await bkRaw(page);
    ok((await cardState(page)).hidden === true, 'timing: Later hides the card at once');
    ok(Number(raw['nd.bk.later']) > 0, 'timing: Later sets nd.bk.later');
    ok((await page.evaluate(() => window.__neonDodge.debugState().audio.played)) === 0, 'timing: Later makes no sound');
    await reload(page);
    ok((await cardState(page)).visible === false, 'timing: Later hides across reload');
    await page.evaluate((ms) => {
      localStorage.setItem('nd.bk.last', String(Date.now() - ms - 2000));
      localStorage.setItem('nd.bk.later', String(Date.now() - ms + 60000));
    }, WEEK);
    await reload(page);
    ok((await cardState(page)).visible === false, 'timing: Later still hides at 7 days minus 1 minute');
    await page.evaluate((ms) => {
      localStorage.setItem('nd.bk.later', String(Date.now() - ms - 2000));
    }, WEEK);
    await reload(page);
    await page.waitForFunction(() => !document.getElementById('backup-reminder')?.hidden, { timeout: 8_000 });
    ok(true, 'timing: card returns after 7 days');

    // Stop reminders: off=1 forever, no sound.
    await page.evaluate(() => window.__neonDodge.debugResetAudio());
    await page.locator('#btn-bk-never').click();
    raw = await bkRaw(page);
    ok((await cardState(page)).hidden === true, 'timing: Stop reminders hides the card at once');
    ok(raw['nd.bk.off'] === '1', 'timing: Stop reminders sets nd.bk.off=1');
    ok((await page.evaluate(() => window.__neonDodge.debugState().audio.played)) === 0, 'timing: Stop reminders makes no sound');
    await page.evaluate(() => {
      localStorage.setItem('nd.bk.last', '0');
      localStorage.setItem('nd.bk.later', '0');
      localStorage.setItem('nd.bk.got', '0');
    });
    await reload(page);
    ok((await cardState(page)).visible === false, 'timing: off stays hidden across reload forever');
    ok(stats.apiCalls === 0 && stats.external === 0, 'timing: no network calls');
    ok(stats.errors.length === 0 && stats.consoleErrors.length === 0, 'timing: no page errors');
    await page.context().close();
  }

  // -------------------------------------------------------------------------
  // 5. Export success hook: Home Export code opens Settings export, sets done, hides forever.
  // -------------------------------------------------------------------------
  {
    const { page, stats } = await openApp({
      width: 343,
      height: 740,
      lang: 'en',
      save: seedSave({}),
      bk: { 'nd.bk.need': 1, 'nd.bk.dayCount': 2, 'nd.bk.dayLast': '2026-12-17' },
    });
    await page.waitForFunction(() => !document.getElementById('backup-reminder')?.hidden, { timeout: 8_000 });
    await page.evaluate(() => window.__neonDodge.debugResetAudio());
    await page.locator('#btn-bk-export').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'settings', { timeout: 8_000 });
    await page.waitForFunction(() => {
      const code = document.getElementById('set-export-code');
      return !!code && code.value.startsWith('ND1.');
    }, { timeout: 8_000 });
    const raw = await bkRaw(page);
    ok(raw['nd.bk.done'] === '1', 'export: export success sets nd.bk.done=1');
    ok((await page.evaluate(() => window.__neonDodge.debugState().audio.played)) === 0, 'export: Home Export action makes no sound');
    const code = await page.locator('#set-export-code').inputValue();
    const payload = decodedPayload(code);
    ok(payload && typeof payload.backupReminder === 'object', 'export: code payload includes backupReminder');
    ok(payload?.backupReminder?.need === 1 && payload?.backupReminder?.dayCount === 2 && payload?.backupReminder?.dayLast === '2026-12-17', 'export: code carries the reminder keys');
    ok(!(await page.locator('#set-export-panel').isHidden()), 'export: Settings export panel is open');
    ok((await cardState(page)).hidden === true && (await cardState(page)).visible === false, 'export: card hides after export success');
    await page.locator('#btn-settings-close').click();
    await waitMenu(page);
    ok((await cardState(page)).visible === false, 'export: card stays hidden on Home after closing Settings');
    await page.evaluate(() => {
      localStorage.setItem('nd.bk.last', '0');
      localStorage.setItem('nd.bk.later', '0');
      localStorage.setItem('nd.bk.got', '0');
    });
    await reload(page);
    ok((await cardState(page)).visible === false, 'export: done stays hidden across reload forever');
    ok(stats.apiCalls === 0 && stats.external === 0, 'export: no network calls');
    ok(stats.errors.length === 0 && stats.consoleErrors.length === 0, 'export: no page errors');
    await page.context().close();
  }

  // -------------------------------------------------------------------------
  // 6. Import success hook: restores the reminder keys, sets done, hides; wrong/cancel do not.
  // -------------------------------------------------------------------------
  let exportedCode = '';
  {
    const helper = await openApp({ width: 343, height: 740, lang: 'en', save: seedSave({}) });
    await helper.page.evaluate(() => {
      localStorage.setItem('nd.bk.need', '1');
      localStorage.setItem('nd.bk.last', '1800000000123');
      localStorage.setItem('nd.bk.later', '0');
      localStorage.setItem('nd.bk.got', '0');
      localStorage.setItem('nd.bk.off', '0');
      localStorage.setItem('nd.bk.done', '0');
      localStorage.setItem('nd.bk.dayCount', '2');
      localStorage.setItem('nd.bk.dayLast', '2026-12-17');
    });
    await helper.page.locator('#btn-settings').click();
    await helper.page.waitForFunction(() => window.__neonDodge.debugState().screen === 'settings', { timeout: 8_000 });
    await helper.page.locator('#set-export-btn').click();
    await helper.page.waitForFunction(() => document.getElementById('set-export-code')?.value.startsWith('ND1.'), { timeout: 8_000 });
    exportedCode = await helper.page.locator('#set-export-code').inputValue();
    ok(decodedPayload(exportedCode).backupReminder?.dayCount === 2, 'import helper: export carries dayCount');
    await helper.page.context().close();
  }
  {
    const { page, stats } = await openApp({
      width: 343,
      height: 740,
      lang: 'en',
      save: seedSave({}),
      bk: { 'nd.bk.need': 1, 'nd.bk.dayCount': 1, 'nd.bk.dayLast': '2026-12-16' },
    });
    await page.waitForFunction(() => !document.getElementById('backup-reminder')?.hidden, { timeout: 8_000 });
    await page.locator('#btn-settings').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'settings', { timeout: 8_000 });
    ok((await cardState(page)).hidden === true, 'import: card is hidden on Settings');
    await page.locator('#set-import-btn').click();
    await page.waitForFunction(() => !document.getElementById('set-import-panel')?.hidden, { timeout: 8_000 });
    await page.locator('#set-import-code').fill(exportedCode);
    await page.locator('#btn-set-import').click();
    await page.waitForFunction(() => document.getElementById('backup-preview')?.hidden === false, { timeout: 8_000 });
    await page.locator('#btn-backup-preview-replace').click();
    await page.waitForFunction(() => localStorage.getItem('nd.bk.done') === '1', { timeout: 8_000 });
    const loaded = await page.locator('#set-backup-loaded').textContent();
    ok(loaded === 'Backup loaded. Your progress is now from this backup.', `import: Settings shows loaded line (${loaded})`);
    const raw = await bkRaw(page);
    ok(raw['nd.bk.need'] === '1', 'import: need key restored');
    ok(raw['nd.bk.last'] === '1800000000123', 'import: last key restored');
    ok(raw['nd.bk.dayCount'] === '2' && raw['nd.bk.dayLast'] === '2026-12-17', 'import: day keys restored');
    ok(raw['nd.bk.done'] === '1', 'import: import success forces nd.bk.done=1');
    await page.locator('#btn-settings-close').click();
    await waitMenu(page);
    ok((await cardState(page)).visible === false, 'import: card hidden on Home after import');
    await page.evaluate(() => {
      localStorage.setItem('nd.bk.last', '0');
      localStorage.setItem('nd.bk.later', '0');
      localStorage.setItem('nd.bk.got', '0');
    });
    await reload(page);
    ok((await cardState(page)).visible === false, 'import: done stays hidden across reload forever');
    ok(stats.apiCalls === 0 && stats.external === 0, 'import: no network calls');
    ok(stats.errors.length === 0 && stats.consoleErrors.length === 0, 'import: no page errors');
    await page.context().close();
  }
  {
    const { page, stats } = await openApp({
      width: 343,
      height: 740,
      lang: 'en',
      save: seedSave({}),
      bk: { 'nd.bk.need': 1 },
    });
    await page.waitForFunction(() => !document.getElementById('backup-reminder')?.hidden, { timeout: 8_000 });
    await page.locator('#btn-settings').click();
    await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'settings', { timeout: 8_000 });
    await page.locator('#set-import-btn').click();
    await page.waitForFunction(() => !document.getElementById('set-import-panel')?.hidden, { timeout: 8_000 });

    // Wrong code.
    await page.locator('#set-import-code').fill('ND1.00000000.not-a-real-code');
    await page.locator('#btn-set-import').click();
    await page.waitForFunction(() => document.getElementById('set-import-status')?.dataset.state === 'error', { timeout: 8_000 });
    let raw = await bkRaw(page);
    ok(raw['nd.bk.done'] === null, 'wrong import: does not set nd.bk.done');
    ok(raw['nd.bk.need'] === '1', 'wrong import: keeps reminder keys');

    // Cancelled import: close the panel without submitting.
    await page.locator('#btn-set-import-close').click();
    ok(await page.locator('#set-import-panel').isHidden(), 'cancelled import: import panel is closed');
    raw = await bkRaw(page);
    ok(raw['nd.bk.done'] === null, 'cancelled import: does not set nd.bk.done');

    // Empty import also fails and does not set done.
    await page.locator('#set-import-btn').click();
    await page.locator('#set-import-code').fill('');
    await page.locator('#btn-set-import').click();
    await page.waitForFunction(() => document.getElementById('set-import-status')?.dataset.state === 'error', { timeout: 8_000 });
    raw = await bkRaw(page);
    ok(raw['nd.bk.done'] === null, 'empty import: does not set nd.bk.done');

    await page.locator('#btn-settings-close').click();
    await waitMenu(page);
    await page.evaluate(() => {
      localStorage.setItem('nd.bk.last', '0');
      localStorage.setItem('nd.bk.later', '0');
      localStorage.setItem('nd.bk.got', '0');
    });
    await reload(page);
    await page.waitForFunction(() => !document.getElementById('backup-reminder')?.hidden, { timeout: 8_000 });
    ok((await cardState(page)).visible === true, 'wrong/cancelled import: card can still show (not hidden forever)');
    ok(stats.apiCalls === 0 && stats.external === 0, 'wrong/cancelled import: no network calls');
    ok(stats.errors.length === 0 && stats.consoleErrors.length === 0, 'wrong/cancelled import: no page errors');
    await page.context().close();
  }

  // -------------------------------------------------------------------------
  // 7. Calm Play and Reduce Motion: static, fully visible on next Home frame, no sound.
  // -------------------------------------------------------------------------
  const modes = [
    { tag: 'calm-343-en', width: 343, height: 740, lang: 'en', calmPlay: true, reduceMotion: false },
    { tag: 'rm-1024-zh', width: 1024, height: 768, lang: 'zh', calmPlay: false, reduceMotion: true },
  ];
  for (const m of modes) {
    const { page, stats } = await openApp({
      width: m.width,
      height: m.height,
      lang: m.lang,
      save: seedSave({ calmPlay: m.calmPlay, reduceMotion: m.reduceMotion }),
      calmPlay: m.calmPlay,
      bk: { 'nd.bk.need': 0, 'nd.bk.dayCount': 2, 'nd.bk.dayLast': '2026-12-17' },
    });
    ok((await cardState(page)).visible === false, `${m.tag}: no card before third completed day`);
    await page.evaluate(() => window.__neonDodge.debugSetToday('2026-12-18'));
    await startInfiniteAndDie(page, 60);
    await waitResultSettled(page);
    const before = await page.evaluate(() => {
      const d = window.__neonDodge.debugState();
      return { visible: d.backupReminder.visible, hidden: document.getElementById('backup-reminder')?.hidden, screen: d.screen, calmPlay: d.calmPlay, reducedMotion: d.reducedMotion };
    });
    ok(before.screen === 'gameover' && before.visible === false && before.hidden === true, `${m.tag}: card is not shown on the result screen`);
    if (m.calmPlay) ok(before.calmPlay === true, `${m.tag}: Calm Play is on`);
    if (m.reduceMotion) ok(before.reducedMotion === true, `${m.tag}: Reduce Motion is on`);

    // Inspect synchronously in the same task as the result close, then on the next frame.
    const immediate = await page.evaluate(() => {
      window.__neonDodge.debugResetAudio();
      document.getElementById('btn-menu')?.click();
      const d = window.__neonDodge.debugState();
      const el = document.getElementById('backup-reminder');
      const cs = el ? getComputedStyle(el) : null;
      const r = el?.getBoundingClientRect();
      return {
        screen: d.screen,
        visible: d.backupReminder.visible,
        hidden: el?.hidden,
        opacity: cs?.opacity,
        animationName: cs?.animationName,
        transitionDuration: cs?.transitionDuration,
        transform: cs?.transform,
        width: r?.width,
        height: r?.height,
        top: r?.top,
        bottom: r?.bottom,
        last: localStorage.getItem('nd.bk.last'),
        need: localStorage.getItem('nd.bk.need'),
        dayCount: localStorage.getItem('nd.bk.dayCount'),
      };
    });
    ok(immediate.screen === 'menu' && immediate.visible === true && immediate.hidden === false, `${m.tag}: card is visible on the next Home frame`);
    ok(immediate.opacity === '1' && immediate.animationName === 'none' && immediate.transform === 'none', `${m.tag}: card is static and opaque immediately (${immediate.animationName}/${immediate.opacity}/${immediate.transform})`);
    ok(allTransitionZero(immediate.transitionDuration), `${m.tag}: no card transition (${immediate.transitionDuration})`);
    ok(immediate.need === '1' && immediate.dayCount === '3' && Number(immediate.last) > 0, `${m.tag}: day 3 sets need and records last`);
    ok(immediate.width > 0 && immediate.height >= (m.width === 343 ? 196 : 140) - 0.5, `${m.tag}: card has full size immediately (${immediate.width}x${immediate.height})`);
    ok(immediate.top >= -0.5 && immediate.bottom <= m.height + 0.5, `${m.tag}: card is fully visible immediately`);

    const nextFrames = await page.evaluate(
      () =>
        new Promise((resolve) => {
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              const d = window.__neonDodge.debugState();
              const el = document.getElementById('backup-reminder');
              const cs = getComputedStyle(el);
              const r = el.getBoundingClientRect();
              resolve({
                visible: d.backupReminder.visible,
                hidden: el.hidden,
                opacity: cs.opacity,
                animationName: cs.animationName,
                transitionDuration: cs.transitionDuration,
                width: r.width,
                height: r.height,
                top: r.top,
                opacityAfter: cs.opacity,
              });
            }),
          );
        }),
    );
    ok(nextFrames.visible === true && nextFrames.hidden === false, `${m.tag}: card stays visible on later frames`);
    ok(nextFrames.opacity === '1' && nextFrames.animationName === 'none' && allTransitionZero(nextFrames.transitionDuration), `${m.tag}: no fade, slide or pulse on later frames`);
    ok(near(nextFrames.width, immediate.width) && near(nextFrames.top, immediate.top), `${m.tag}: card does not move between frames`);
    const snap = await cardSnapshot(page);
    ok(snap.animated === 0 && snap.reds === 0, `${m.tag}: static layout with no red`);
    if (m.width === 343) {
      ok(near(snap.rect.w, 311) && near(snap.rect.x, 16), `${m.tag}: 343 layout holds after result close`);
    } else {
      ok(near(snap.rect.w, 640) && near(snap.rect.x, (1024 - 640) / 2), `${m.tag}: 1024 layout holds after result close`);
    }

    // Card actions apply at once and make no sound in Calm Play / Reduce Motion.
    await page.evaluate(() => window.__neonDodge.debugResetAudio());
    const actionId = m.calmPlay ? '#btn-bk-later' : '#btn-bk-got';
    await page.locator(actionId).click();
    const afterAction = await page.evaluate(() => ({
      hidden: document.getElementById('backup-reminder')?.hidden,
      visible: window.__neonDodge.debugState().backupReminder.visible,
      played: window.__neonDodge.debugState().audio.played,
      later: localStorage.getItem('nd.bk.later'),
      got: localStorage.getItem('nd.bk.got'),
      calmPlay: window.__neonDodge.debugState().calmPlay,
      reducedMotion: window.__neonDodge.debugState().reducedMotion,
    }));
    ok(afterAction.hidden === true && afterAction.visible === false, `${m.tag}: action hides the card at once`);
    ok(afterAction.played === 0, `${m.tag}: action makes no sound (${afterAction.played})`);
    if (m.calmPlay) {
      ok(Number(afterAction.later) > 0 && afterAction.got === null, `${m.tag}: Later sets nd.bk.later`);
      ok(afterAction.calmPlay === true, `${m.tag}: Calm Play stays on`);
    } else {
      ok(Number(afterAction.got) > 0 && afterAction.later === null, `${m.tag}: X/Got it sets nd.bk.got`);
      ok(afterAction.reducedMotion === true, `${m.tag}: Reduce Motion stays on`);
    }
    await reload(page);
    ok((await cardState(page)).visible === false, `${m.tag}: hidden state holds across reload`);
    const flags = await page.evaluate(() => {
      const d = window.__neonDodge.debugState();
      return { calmPlay: d.calmPlay, reducedMotion: d.reducedMotion };
    });
    ok(
      flags.calmPlay === before.calmPlay && flags.reducedMotion === before.reducedMotion,
      `${m.tag}: settings are unchanged by the card (${JSON.stringify(flags)} vs ${JSON.stringify({ calmPlay: before.calmPlay, reducedMotion: before.reducedMotion })} )`,
    );
    ok(stats.otherApiCalls === 0 && stats.external === 0, `${m.tag}: no network calls besides base run tickets (${stats.apiUrls.join(', ')})`);
    ok(stats.errors.length === 0 && stats.consoleErrors.length === 0, `${m.tag}: no page errors`);
    await page.context().close();
  }

  passedChecks = checks;
} finally {
  for (const context of contexts) {
    try {
      await context.close();
    } catch {
      /* Ignore cleanup errors. */
    }
  }
  await browser.close();
  server.kill('SIGTERM');
  await new Promise((resolve) => {
    const timer = setTimeout(resolve, 1000);
    server.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

console.log(`Backup reminder browser check: ${passedChecks - failed}/${passedChecks} checks passed.`);
if (failed > 0) {
  console.error(`${failed} check(s) failed.`);
  process.exit(1);
}
