#!/usr/bin/env node
/**
 * Browser check for Pass E BOSS CHAIN PRACTICE at 343 px and 1024 px, EN + zh-Hans.
 * Run after `npm run build`: node tests/browser/boss-chain-practice.mjs
 * Covers: hidden/shown entry, full chain clear, fail end card, RETRY + BACK,
 * Calm Play + Reduce Motion, static cards, no red, counters-only writes and 0 network.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { mkdtemp, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import net from 'node:net';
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-boss-chain.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-boss-chain');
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

const tempDir = await mkdtemp(path.join(os.tmpdir(), 'neon-boss-chain-browser-'));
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
const PORT = Number(process.env.BOSS_CHAIN_PORT || (await freePort()));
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
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`vite dev server did not start:\n${serverLog}`);
}
await waitForServer();

const NOW = Date.UTC(2026, 11, 17, 10, 0, 0);
function seedSave({ reduceMotion = false, calmPlay = false }) {
  return {
    v: 1,
    best: 12345,
    sparks: 500,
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
  if (!localStorage.getItem('neonDodge.save')) {
    const s = ${JSON.stringify(save)};
    localStorage.setItem('neonDodge.save', JSON.stringify(s));
    localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
    localStorage.removeItem('neonDodge.leaderboard');
    localStorage.removeItem('neonDodge.blockedNames');
    localStorage.removeItem('neonDodge.campaign');
    localStorage.removeItem('neonDodge.campaign.backup');
    localStorage.removeItem('nd.st.pracRuns');
    localStorage.removeItem('nd.st.pracBosses');
    localStorage.removeItem('nd.st.pracBossRecord');
    localStorage.removeItem('nd.st.pracLast');
    localStorage.setItem('nd.newsSeen', 'passD-1');
  }
} catch (e) {} })();`;

const EXPECT = {
  en: {
    entry: 'Boss Chain',
    count5: '5 BOSSES',
    count1: '1 BOSSES',
    start: 'START CHAIN',
    intro: 'CHAIN PRACTICE · NO REWARDS',
    next: (name) => `NEXT: ${name}`,
    result: (a, b) => `CHAIN ${a} OF ${b}`,
    failed: (name) => `FAILED AT ${name}`,
    done: 'ALL CLEARED',
    noReward: 'NO SPARKS · NO STARS',
    retry: 'RETRY CHAIN',
    back: 'BACK',
  },
  zh: {
    entry: '首领连战',
    count5: '5 个首领',
    count1: '1 个首领',
    start: '开始连战',
    intro: '连战练习 · 无奖励',
    next: (name) => `下一个：${name}`,
    result: (a, b) => `连战 ${a}/${b}`,
    failed: (name) => `失败于 ${name}`,
    done: '全部通过',
    noReward: '无火花 · 无星星',
    retry: '重试连战',
    back: '返回',
  },
};
const BOSSES = [
  { level: 15, name: 'PULSE WARDEN', zh: '脉冲守卫' },
  { level: 30, name: 'TWIN TIDE', zh: '双子潮汐' },
  { level: 45, name: 'LOCK CORE', zh: '锁定核心' },
  { level: 60, name: 'ECHO CORE', zh: '回声核心' },
  { level: 75, name: 'BOUNCE CORE', zh: '反弹核心' },
];
const bossName = (boss, lang) => (lang === 'zh' ? boss.zh : boss.name);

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
  const stats = { apiCalls: 0, external: 0, errors: [], consoleErrors: [] };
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
  page.on('console', (msg) => {
    if (msg.type() === 'error') stats.consoleErrors.push(msg.text());
  });
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15_000,
  });
  return { context, page, stats };
}

async function openLevels(page) {
  await page.locator('#btn-levels').click();
  await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'levels', { timeout: 8_000 });
}

async function seedCampaign(page, levels) {
  await page.evaluate((levels) => {
    window.__neonDodge.debugMergeCampaign({
      levels: Object.fromEntries(levels.map((level) => [String(level), { cleared: true, stars: 3, best: 1 }])),
      lateUnlocked: false,
    });
  }, levels);
}

async function storageSnapshot(page) {
  return page.evaluate(() => {
    const out = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key) out[key] = localStorage.getItem(key);
    }
    return out;
  });
}

async function chainDebug(page) {
  return page.evaluate(() => {
    const d = window.__neonDodge.debugState();
    return {
      screen: d.screen,
      activeLevel: d.activeLevel,
      chain: d.chain,
      audio: { suppressed: d.audio.suppressed, played: d.audio.played, volume: d.audio.volume, soundEnabled: d.audio.soundEnabled },
      calmPlay: d.calmPlay,
      reducedMotion: d.reducedMotion,
      saveVersion: d.save.v,
      save: d.save,
      campaign: d.campaign,
    };
  });
}

async function layoutSnapshot(page, rootSelector) {
  return page.evaluate((rootSelector) => {
    const visible = (el) => {
      if (!el) return false;
      if (el.closest('[hidden]')) return false;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const root = document.querySelector(rootSelector);
    if (!root) return null;
    const rect = (sel) => {
      const el = typeof sel === 'string' ? root.querySelector(sel) : sel;
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return {
        hidden: el.hidden === true,
        text: el.textContent ?? '',
        x: Math.round(r.x * 100) / 100,
        y: Math.round(r.y * 100) / 100,
        w: Math.round(r.width * 100) / 100,
        h: Math.round(r.height * 100) / 100,
        left: r.left,
        right: r.right,
        top: r.top,
        bottom: r.bottom,
        fontSize: cs.fontSize,
        color: cs.color,
        bg: cs.backgroundColor,
        borderTop: cs.borderTopColor,
        radius: cs.borderTopLeftRadius,
        animation: cs.animationName,
        transition: cs.transitionDuration,
        transform: cs.transform,
        overflowX: el.scrollWidth > el.clientWidth + 1,
      };
    };
    const elements = Array.from(root.querySelectorAll('*')).filter(visible);
    const animated = elements.filter((el) => {
      const cs = getComputedStyle(el);
      return (cs.animationName && cs.animationName !== 'none') || (cs.transitionDuration || '').split(',').some((v) => v.trim() !== '0s' && v.trim() !== '');
    }).length;
    const reds = elements
      .map((el) => {
        const cs = getComputedStyle(el);
        return [cs.color, cs.backgroundColor, cs.borderTopColor, cs.borderBottomColor, cs.borderLeftColor, cs.borderRightColor];
      })
      .flat()
      .filter((v) => {
        const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(v || '');
        if (!m) return false;
        const [r, g, b] = [Number(m[1]), Number(m[2]), Number(m[3])];
        return r >= 160 && r > g * 1.45 && r > b * 1.45;
      }).length;
    return {
      hidden: root.hidden === true,
      display: getComputedStyle(root).display,
      rect: rect(root),
      title: rect('#chain-entry-title') || rect('#chain-result-title') || rect('#chain-countdown-name'),
      count: rect('#chain-entry-count'),
      intro: rect('#chain-entry-intro') || rect('#chain-countdown-note') || rect('#chain-result-note'),
      button: rect('#btn-chain-start') || rect('#btn-chain-retry'),
      back: rect('#btn-chain-back'),
      status: rect('#chain-result-status'),
      next: rect('#chain-countdown-next'),
      progress: rect('#chain-countdown-progress'),
      card: rect('.chain-card') || rect(root.querySelector('.chain-card')),
      bg: getComputedStyle(root).backgroundColor,
      animated,
      reds,
      overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
      titleText: root.querySelector('#chain-entry-title, #chain-result-title, #chain-countdown-name')?.textContent ?? '',
      countText: root.querySelector('#chain-entry-count')?.textContent ?? '',
      buttonText: root.querySelector('#btn-chain-start, #btn-chain-retry')?.textContent ?? '',
      backText: root.querySelector('#btn-chain-back')?.textContent ?? '',
      statusText: root.querySelector('#chain-result-status')?.textContent ?? '',
      nextText: root.querySelector('#chain-countdown-next')?.textContent ?? '',
      progressText: root.querySelector('#chain-countdown-progress')?.textContent ?? '',
      noteText: root.querySelector('#chain-entry-intro, #chain-countdown-note, #chain-result-note')?.textContent ?? '',
    };
  }, rootSelector);
}

function rgbOf(text) {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(String(text || ''));
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}
function sameRgb(text, expected) {
  const c = rgbOf(text);
  return !!c && c[0] === expected[0] && c[1] === expected[1] && c[2] === expected[2];
}
function isReddish(text) {
  const c = rgbOf(text);
  if (!c) return false;
  const [r, g, b] = c;
  return r >= 160 && r > g * 1.45 && r > b * 1.45;
}

async function waitScreen(page, screen) {
  await page.waitForFunction((expected) => window.__neonDodge.debugState().screen === expected, screen, { timeout: 10_000 });
}

try {
  const VIEWPORTS = [
    { name: '343', width: 343, height: 720 },
    { name: '1024', width: 1024, height: 768 },
  ];
  const BG = [11, 15, 26];
  const TEXT = [245, 247, 255];
  const ACCENT = [46, 230, 214];

  for (const vp of VIEWPORTS) {
    for (const lang of ['en', 'zh']) {
      const scope = `${vp.name}-${lang}`;
      const exp = EXPECT[lang];

      // ---- Scenario 1: hidden at 0, shown at 5; full clear; RETRY; fail; BACK; storage only counters ----
      {
        const { context, page, stats } = await openApp({
          width: vp.width,
          height: vp.height,
          lang,
          save: seedSave({}),
        });
        try {
          await openLevels(page);
          let snap = await layoutSnapshot(page, '#boss-chain-entry');
          ok(snap && snap.hidden === true && snap.display === 'none', `${scope}: entry hidden at 0 cleared (hidden=${snap?.hidden}, display=${snap?.display})`);
          const startHidden = await page.evaluate(() => {
            const btn = document.getElementById('btn-chain-start');
            return !btn || btn.getBoundingClientRect().width === 0 || btn.closest('[hidden]') !== null;
          });
          ok(startHidden, `${scope}: START button is not visible at 0 cleared`);

          await seedCampaign(page, BOSSES.map((b) => b.level));
          await page.waitForFunction(() => document.getElementById('boss-chain-entry')?.hidden === false, { timeout: 5_000 });
          snap = await layoutSnapshot(page, '#boss-chain-entry');
          const entryW = vp.width === 343 ? 311 : 956;
          const entryH = vp.width === 343 ? 72 : 80;
          const startW = vp.width === 343 ? 112 : 160;
          ok(snap && snap.hidden === false, `${scope}: entry visible after clears`);
          ok(snap.titleText === exp.entry, `${scope}: entry label ${exp.entry} (${snap.titleText})`);
          ok(snap.countText === exp.count5, `${scope}: entry count ${exp.count5} (${snap.countText})`);
          ok(snap.buttonText === exp.start, `${scope}: START text ${exp.start} (${snap.buttonText})`);
          ok(snap.noteText === exp.intro, `${scope}: entry intro ${exp.intro} (${snap.noteText})`);
          ok(Math.abs(snap.rect.w - entryW) <= 1.2, `${scope}: entry width ${entryW} (${snap.rect.w})`);
          ok(Math.abs(snap.rect.h - entryH) <= 0.6, `${scope}: entry height ${entryH} (${snap.rect.h})`);
          ok(snap.rect.left >= 15.5 && vp.width - snap.rect.right >= 15.5, `${scope}: entry side margins >= 16 (${snap.rect.left.toFixed(1)}, ${(vp.width - snap.rect.right).toFixed(1)})`);
          if (vp.width === 1024) {
            ok(snap.rect.left >= 31.5 && vp.width - snap.rect.right >= 31.5, `${scope}: 1024 side margins >= 32 (${snap.rect.left.toFixed(1)}, ${(vp.width - snap.rect.right).toFixed(1)})`);
          }
          ok(snap.rect.radius === '16px', `${scope}: entry radius 16 (${snap.rect.radius})`);
          ok(snap.title.fontSize === '16px', `${scope}: entry title 16 px (${snap.title.fontSize})`);
          ok(snap.count.fontSize === '14px', `${scope}: entry count 14 px (${snap.count.fontSize})`);
          ok(snap.button.h >= 47.4 && Math.abs(snap.button.h - 48) <= 0.6, `${scope}: START 48 px high (${snap.button.h})`);
          ok(Math.abs(snap.button.w - startW) <= 1.2, `${scope}: START width ${startW} (${snap.button.w})`);
          ok(snap.button.right <= snap.rect.right + 0.6 && snap.button.left > snap.title.right, `${scope}: START is right-aligned beside title/count`);
          ok(sameRgb(snap.rect.bg, BG), `${scope}: entry bg #0B0F1A (${snap.rect.bg})`);
          ok(sameRgb(snap.title.color, TEXT), `${scope}: entry title #F5F7FF (${snap.title.color})`);
          ok(sameRgb(snap.count.color, ACCENT), `${scope}: entry count #2EE6D6 (${snap.count.color})`);
          ok(sameRgb(snap.button.bg, ACCENT), `${scope}: START accent #2EE6D6 (${snap.button.bg})`);
          ok(!isReddish(snap.rect.borderTop) && !isReddish(snap.button.bg) && !isReddish(snap.title.color), `${scope}: entry has no red`);
          ok(snap.animated === 0, `${scope}: entry has no animations (${snap.animated})`);
          ok(!snap.overflowX && !snap.title.overflowX && !snap.count.overflowX && !snap.button.overflowX, `${scope}: entry text fits at ${vp.width}`);
          ok(!snap.overflowX, `${scope}: no page horizontal overflow on levels`);

          const before = await storageSnapshot(page);
          const beforeState = await chainDebug(page);
          await page.locator('#btn-chain-start').click();
          await waitScreen(page, 'playing');
          let dbg = await chainDebug(page);
          ok(dbg.activeLevel === 15, `${scope}: chain starts at L15 PULSE WARDEN (${dbg.activeLevel})`);
          ok(JSON.stringify(dbg.chain.pool.map((b) => b.level)) === JSON.stringify([15, 30, 45, 60, 75]), `${scope}: pool fixed order [15,30,45,60,75] (${JSON.stringify(dbg.chain.pool)})`);

          for (let i = 0; i < BOSSES.length; i++) {
            dbg = await chainDebug(page);
            ok(dbg.screen === 'playing' && dbg.activeLevel === BOSSES[i].level, `${scope}: boss ${i + 1} live fight L${BOSSES[i].level}`);
            ok(dbg.chain.defeated === i, `${scope}: defeated count ${i} before boss ${i + 1} (${dbg.chain.defeated})`);
            // Same live fight cap / pips: the HUD uses the live practice chip.
            const hud = await page.evaluate(() => ({
              practice: document.getElementById('practice-chip')?.textContent ?? '',
              bossHud: document.getElementById('boss-hud')?.className ?? '',
            }));
            ok(hud.practice.trim().length > 0, `${scope}: practice chip shown in live chain fight`);
            await page.evaluate(() => window.__neonDodge.debugWin(1000, 1000));
            if (i < 4) {
              await waitScreen(page, 'chain-countdown');
              const cd = await layoutSnapshot(page, '#screen-chain-countdown');
              ok(cd && cd.titleText === bossName(BOSSES[i + 1], lang), `${scope}: countdown names next boss ${bossName(BOSSES[i + 1], lang)} (${cd?.titleText})`);
              ok(cd.nextText === exp.next(bossName(BOSSES[i + 1], lang)), `${scope}: countdown line ${exp.next(bossName(BOSSES[i + 1], lang))} (${cd.nextText})`);
              ok(cd.progressText === exp.result(i + 2, 5), `${scope}: countdown progress ${exp.result(i + 2, 5)} (${cd.progressText})`);
              ok(cd.noteText === exp.intro, `${scope}: countdown intro ${exp.intro} (${cd.noteText})`);
              ok(cd.animated === 0, `${scope}: countdown card static (${cd.animated} animated/transitioning)`);
              ok(cd.card.animation === 'none', `${scope}: countdown card animation none (${cd.card.animation})`);
              ok(cd.card.transition.split(',').every((v) => v.trim() === '0s'), `${scope}: countdown card transition 0s (${cd.card.transition})`);
              ok(cd.card.transform === 'none' || cd.card.transform === 'matrix(1, 0, 0, 1, 0, 0)', `${scope}: countdown card no scale/slide (${cd.card.transform})`);
              ok(sameRgb(cd.bg, BG) && sameRgb(cd.card.bg, BG), `${scope}: countdown bg #0B0F1A (${cd.bg}, ${cd.card.bg})`);
              ok(sameRgb(cd.title.color, TEXT), `${scope}: countdown title #F5F7FF (${cd.title.color})`);
              ok(sameRgb(cd.progress.color, ACCENT), `${scope}: countdown accent #2EE6D6 (${cd.progress.color})`);
              ok(cd.reds === 0, `${scope}: countdown has no red (${cd.reds})`);
              ok(!cd.overflowX && !cd.title.overflowX && !cd.next.overflowX, `${scope}: countdown text fits`);
              // No counter writes before the chain ends.
              const mid = await storageSnapshot(page);
              ok(mid['nd.st.pracRuns'] === undefined && mid['nd.st.pracBosses'] === undefined, `${scope}: counters not written mid-chain`);
              if (i === 0) {
                // Let the real 3,000 ms between-boss timer run once.
                await page.waitForTimeout(700);
                ok((await chainDebug(page)).screen === 'chain-countdown', `${scope}: countdown stays for 3,000 ms (still shown at 700 ms)`);
                await waitScreen(page, 'playing');
                ok((await chainDebug(page)).activeLevel === BOSSES[1].level, `${scope}: real countdown advances to L30`);
              } else {
                await page.evaluate(() => window.__neonDodge.debugSkipChainCountdown());
                await waitScreen(page, 'playing');
              }
            }
          }

          await waitScreen(page, 'chain-result');
          const res = await layoutSnapshot(page, '#screen-chain-result');
          const immediateTexts = {
            title: await page.locator('#chain-result-title').textContent(),
            status: await page.locator('#chain-result-status').textContent(),
          };
          await page.waitForTimeout(350);
          const laterTexts = {
            title: await page.locator('#chain-result-title').textContent(),
            status: await page.locator('#chain-result-status').textContent(),
          };
          ok(res.titleText === exp.result(5, 5), `${scope}: clear result title ${exp.result(5, 5)} (${res.titleText})`);
          ok(res.statusText === exp.done, `${scope}: clear result status ${exp.done} (${res.statusText})`);
          ok(res.noteText === exp.noReward, `${scope}: clear result note ${exp.noReward} (${res.noteText})`);
          ok(res.buttonText === exp.retry, `${scope}: RETRY text ${exp.retry} (${res.buttonText})`);
          ok(res.backText === exp.back, `${scope}: BACK text ${exp.back} (${res.backText})`);
          ok(res.button.h >= 47.4 && res.back.h >= 47.4, `${scope}: result buttons >= 48 px (${res.button.h}, ${res.back.h})`);
          ok(res.animated === 0, `${scope}: result card static (${res.animated} animated/transitioning)`);
          ok(res.card.animation === 'none', `${scope}: result card animation none (${res.card.animation})`);
          ok(res.card.transition.split(',').every((v) => v.trim() === '0s'), `${scope}: result card transition 0s (${res.card.transition})`);
          ok(sameRgb(res.bg, BG) && sameRgb(res.card.bg, BG), `${scope}: result bg #0B0F1A (${res.bg}, ${res.card.bg})`);
          ok(sameRgb(res.title.color, ACCENT), `${scope}: clear result title accent #2EE6D6 (${res.title.color})`);
          ok(sameRgb(res.status.color, ACCENT), `${scope}: ALL CLEARED accent #2EE6D6 (${res.status.color})`);
          ok(res.reds === 0, `${scope}: result has no red (${res.reds})`);
          ok(!res.overflowX && !res.title.overflowX && !res.status.overflowX && !res.button.overflowX && !res.back.overflowX, `${scope}: result text fits at ${vp.width}`);
          ok(idEqual(immediateTexts, laterTexts), `${scope}: result values appear at once with no count-up`);
          ok(res.button.right <= vp.width && res.back.right <= vp.width && res.button.left >= 0 && res.back.left >= 0, `${scope}: result buttons stay inside viewport`);
          if (vp.width === 1024) {
            ok(Math.abs(res.button.w - 160) <= 1.2 && Math.abs(res.back.w - 160) <= 1.2, `${scope}: 1024 result buttons 160 px wide (${res.button.w}, ${res.back.w})`);
            ok(Math.abs(res.button.top - res.back.top) <= 1, `${scope}: 1024 result buttons share a row`);
          } else {
            ok(res.button.top < res.back.top, `${scope}: 343 result buttons stack`);
          }

          let dbgAfter = await chainDebug(page);
          ok(dbgAfter.chain.active === false, `${scope}: chain inactive on result`);
          ok(dbgAfter.chain.result && dbgAfter.chain.result.cleared === true && dbgAfter.chain.result.defeated === 5, `${scope}: chain result cleared 5/5 (${JSON.stringify(dbgAfter.chain.result)})`);
          let stored = await storageSnapshot(page);
          ok(stored['nd.st.pracRuns'] === '1', `${scope}: nd.st.pracRuns 1 after full clear (${stored['nd.st.pracRuns']})`);
          ok(stored['nd.st.pracBosses'] === '5', `${scope}: nd.st.pracBosses 5 after full clear (${stored['nd.st.pracBosses']})`);
          ok(stored['nd.st.pracBossRecord'] === undefined, `${scope}: no nd.st.pracBossRecord written`);
          const changed = Object.keys({ ...before, ...stored }).filter((k) => before[k] !== stored[k]).sort();
          ok(JSON.stringify(changed) === JSON.stringify(['nd.st.pracBosses', 'nd.st.pracLast', 'nd.st.pracRuns']), `${scope}: only counters and review keys changed after clear (${JSON.stringify(changed)})`);
          ok(JSON.stringify(dbgAfter.save) === JSON.stringify(beforeState.save), `${scope}: save object unchanged (0 SPARKS/stars/flags)`);
          ok(dbgAfter.saveVersion === beforeState.saveVersion, `${scope}: saveVersion unchanged`);
          ok(JSON.stringify(dbgAfter.campaign) === JSON.stringify(beforeState.campaign), `${scope}: campaign flags/best unchanged`);
          ok(dbgAfter.audio.volume === beforeState.audio.volume && dbgAfter.audio.soundEnabled === beforeState.audio.soundEnabled, `${scope}: sound settings unchanged`);

          // RETRY CHAIN restarts at the first boss; then fail at boss 2 and show FAILED AT.
          await page.locator('#btn-chain-retry').click();
          await waitScreen(page, 'playing');
          dbg = await chainDebug(page);
          ok(dbg.activeLevel === 15 && dbg.chain.defeated === 0, `${scope}: RETRY restarts at first boss L15`);
          ok((await page.evaluate(() => localStorage.getItem('nd.st.pracRuns'))) === '1', `${scope}: RETRY does not add counters before the next chain ends`);
          await page.evaluate(() => window.__neonDodge.debugWin(1000, 1000));
          await waitScreen(page, 'chain-countdown');
          await page.evaluate(() => window.__neonDodge.debugSkipChainCountdown());
          await waitScreen(page, 'playing');
          dbg = await chainDebug(page);
          ok(dbg.activeLevel === 30, `${scope}: retry reaches second boss L30`);
          await page.evaluate(() => window.__neonDodge.debugKill(0));
          await waitScreen(page, 'chain-result');
          const fail = await layoutSnapshot(page, '#screen-chain-result');
          ok(fail.titleText === exp.result(1, 5), `${scope}: fail result title ${exp.result(1, 5)} (${fail.titleText})`);
          ok(fail.statusText === exp.failed(bossName(BOSSES[1], lang)), `${scope}: fail status ${exp.failed(bossName(BOSSES[1], lang))} (${fail.statusText})`);
          ok(sameRgb(fail.status.color, TEXT), `${scope}: fail status #F5F7FF, not red (${fail.status.color})`);
          ok(fail.reds === 0, `${scope}: fail result has no red (${fail.reds})`);
          ok(fail.animated === 0, `${scope}: fail result static (${fail.animated})`);
          ok(fail.button.h >= 47.4 && fail.back.h >= 47.4, `${scope}: fail result buttons >= 48 px`);
          ok(fail.buttonText === exp.retry && fail.backText === exp.back, `${scope}: fail result buttons text`);
          dbgAfter = await chainDebug(page);
          ok(dbgAfter.chain.result && dbgAfter.chain.result.cleared === false && dbgAfter.chain.result.failedAt === 'TWIN TIDE', `${scope}: fail result failedAt TWIN TIDE`);
          stored = await storageSnapshot(page);
          ok(stored['nd.st.pracRuns'] === '2', `${scope}: nd.st.pracRuns 2 after retry fail (${stored['nd.st.pracRuns']})`);
          ok(stored['nd.st.pracBosses'] === '6', `${scope}: nd.st.pracBosses 6 after retry fail (${stored['nd.st.pracBosses']})`);
          ok(stored['nd.st.pracBossRecord'] === undefined, `${scope}: retry fail still writes no pracBossRecord`);
          const changedFail = Object.keys({ ...before, ...stored }).filter((k) => before[k] !== stored[k]).sort();
          ok(JSON.stringify(changedFail) === JSON.stringify(['nd.st.pracBosses', 'nd.st.pracLast', 'nd.st.pracRuns']), `${scope}: only counters and review keys changed after fail (${JSON.stringify(changedFail)})`);
          ok(JSON.stringify(dbgAfter.save) === JSON.stringify(beforeState.save), `${scope}: save still unchanged after fail`);
          ok(JSON.stringify(dbgAfter.campaign) === JSON.stringify(beforeState.campaign), `${scope}: campaign still unchanged after fail`);

          // BACK returns to the levels list with the entry still visible.
          await page.locator('#btn-chain-back').click();
          await waitScreen(page, 'levels');
          const afterBack = await layoutSnapshot(page, '#boss-chain-entry');
          ok(afterBack && afterBack.hidden === false && afterBack.countText === exp.count5, `${scope}: BACK returns to levels with entry count ${exp.count5}`);
          ok((await chainDebug(page)).chain.active === false, `${scope}: chain inactive after BACK`);
          ok(stats.apiCalls === 0, `${scope}: 0 API calls (${stats.apiCalls})`);
          ok(stats.external === 0, `${scope}: 0 external requests (${stats.external})`);
          ok(stats.errors.length === 0, `${scope}: no page errors (${stats.errors.join('; ')})`);
          ok(stats.consoleErrors.length === 0, `${scope}: no console errors (${stats.consoleErrors.join('; ')})`);
        } finally {
          await context.close();
        }
      }

      // ---- Scenario 2: Calm Play + Reduce Motion (2 cleared bosses): silent chain, static card, no red ----
      {
        const { context, page, stats } = await openApp({
          width: vp.width,
          height: vp.height,
          lang,
          calmPlay: true,
          save: seedSave({ reduceMotion: true, calmPlay: true }),
        });
        try {
          await openLevels(page);
          await seedCampaign(page, [15, 30]);
          await page.waitForFunction(() => document.getElementById('boss-chain-entry')?.hidden === false, { timeout: 5_000 });
          let entry = await layoutSnapshot(page, '#boss-chain-entry');
          ok(entry.countText === (lang === 'en' ? '2 BOSSES' : '2 个首领'), `${scope} calm: entry count 2 (${entry.countText})`);
          ok(entry.reds === 0 && entry.animated === 0, `${scope} calm: entry static and no red`);
          const before = await storageSnapshot(page);
          const mode = await page.evaluate(() => ({
            calm: document.getElementById('app')?.dataset.calm,
            reduce: document.getElementById('app')?.dataset.reduceMotion,
          }));
          ok(mode.calm === 'true' && mode.reduce === 'true', `${scope} calm: Calm + Reduce Motion active (${JSON.stringify(mode)})`);
          const beforeState = await chainDebug(page);
          await page.locator('#btn-chain-start').click();
          await waitScreen(page, 'playing');
          let dbg = await chainDebug(page);
          ok(dbg.chain.audioSuppressed === true && dbg.audio.suppressed === true, `${scope} calm: chain audio suppressed`);
          ok((await page.evaluate(() => document.getElementById('app')?.dataset.lang)) === lang, `${scope} calm: language is ${lang}`);
          ok(dbg.audio.played === beforeState.audio.played, `${scope} calm: no sound cue played on chain start (${beforeState.audio.played} -> ${dbg.audio.played})`);
          ok(dbg.activeLevel === 15, `${scope} calm: chain starts at L15`);

          await page.evaluate(() => window.__neonDodge.debugWin(1000, 1000));
          await waitScreen(page, 'chain-countdown');
          const cd = await layoutSnapshot(page, '#screen-chain-countdown');
          ok(cd.titleText === bossName(BOSSES[1], lang), `${scope} calm: countdown names ${bossName(BOSSES[1], lang)} (${cd.titleText})`);
          ok(cd.nextText === exp.next(bossName(BOSSES[1], lang)), `${scope} calm: countdown line ${exp.next(bossName(BOSSES[1], lang))} (${cd.nextText})`);
          ok(cd.animated === 0, `${scope} calm: countdown card has no animation/transition (${cd.animated})`);
          ok(cd.card.animation === 'none', `${scope} calm: countdown animation none (${cd.card.animation})`);
          ok(cd.card.transition.split(',').every((v) => v.trim() === '0s'), `${scope} calm: countdown transition 0s (${cd.card.transition})`);
          ok(cd.card.transform === 'none' || cd.card.transform === 'matrix(1, 0, 0, 1, 0, 0)', `${scope} calm: countdown no slide/scale (${cd.card.transform})`);
          ok(sameRgb(cd.bg, BG) && sameRgb(cd.card.bg, BG), `${scope} calm: countdown bg #0B0F1A`);
          ok(sameRgb(cd.title.color, TEXT) && sameRgb(cd.progress.color, ACCENT), `${scope} calm: countdown text colors exact`);
          ok(cd.reds === 0 && !cd.overflowX && !cd.title.overflowX, `${scope} calm: countdown no red and fits`);
          dbg = await chainDebug(page);
          ok(dbg.audio.suppressed === true && dbg.audio.played === beforeState.audio.played, `${scope} calm: countdown stays silent`);

          await page.waitForTimeout(300);
          ok((await chainDebug(page)).screen === 'chain-countdown', `${scope} calm: countdown card stays static text`);
          await page.evaluate(() => window.__neonDodge.debugSkipChainCountdown());
          await waitScreen(page, 'playing');
          ok((await chainDebug(page)).activeLevel === 30, `${scope} calm: advances to L30`);
          await page.evaluate(() => window.__neonDodge.debugKill(0));
          await waitScreen(page, 'chain-result');
          const res = await layoutSnapshot(page, '#screen-chain-result');
          ok(res.titleText === exp.result(1, 2), `${scope} calm: fail title ${exp.result(1, 2)} (${res.titleText})`);
          ok(res.statusText === exp.failed(bossName(BOSSES[1], lang)), `${scope} calm: fail status ${exp.failed(bossName(BOSSES[1], lang))} (${res.statusText})`);
          ok(res.animated === 0, `${scope} calm: result card static (${res.animated})`);
          ok(res.card.animation === 'none', `${scope} calm: result animation none`);
          ok(res.reds === 0, `${scope} calm: result no red (${res.reds})`);
          ok(res.button.h >= 47.4 && res.back.h >= 47.4, `${scope} calm: result buttons >= 48 px`);
          ok(!res.overflowX && !res.title.overflowX && !res.status.overflowX, `${scope} calm: result fits`);
          dbg = await chainDebug(page);
          ok(dbg.audio.suppressed === true && dbg.audio.played === beforeState.audio.played, `${scope} calm: result stays silent (${beforeState.audio.played} -> ${dbg.audio.played})`);
          ok(dbg.chain.result && dbg.chain.result.cleared === false && dbg.chain.result.defeated === 1, `${scope} calm: fail result 1/2 (${JSON.stringify(dbg.chain.result)})`);
          const stored = await storageSnapshot(page);
          ok(stored['nd.st.pracRuns'] === '1' && stored['nd.st.pracBosses'] === '1', `${scope} calm: 1 boss defeated -> counters 1/1 (${stored['nd.st.pracRuns']}, ${stored['nd.st.pracBosses']})`);
          const changed = Object.keys({ ...before, ...stored }).filter((k) => before[k] !== stored[k]).sort();
          ok(JSON.stringify(changed) === JSON.stringify(['nd.st.pracBosses', 'nd.st.pracLast', 'nd.st.pracRuns']), `${scope} calm: only counters and review keys written (${JSON.stringify(changed)})`);
          ok(stored['nd.st.pracBossRecord'] === undefined, `${scope} calm: no pracBossRecord`);
          ok(JSON.stringify(dbg.save) === JSON.stringify(beforeState.save), `${scope} calm: save object unchanged`);
          ok(dbg.saveVersion === beforeState.saveVersion, `${scope} calm: saveVersion unchanged`);

          await page.locator('#btn-chain-back').click();
          await waitScreen(page, 'levels');
          dbg = await chainDebug(page);
          ok(dbg.chain.audioSuppressed === false, `${scope} calm: suppression releases after leaving chain`);
          ok(stats.apiCalls === 0 && stats.external === 0, `${scope} calm: 0 network calls`);
          ok(stats.errors.length === 0, `${scope} calm: no page errors (${stats.errors.join('; ')})`);
          ok(stats.consoleErrors.length === 0, `${scope} calm: no console errors (${stats.consoleErrors.join('; ')})`);
        } finally {
          await context.close();
        }
      }
    }
  }

  console.log(`boss-chain-practice browser checks: ${checks - failed}/${checks} passed`);
  if (failed > 0) process.exitCode = 1;
} finally {
  await browser.close();
  server.kill('SIGTERM');
  await rm(tempDir, { recursive: true, force: true });
}

function idEqual(a, b) {
  return a.title === b.title && a.status === b.status;
}
