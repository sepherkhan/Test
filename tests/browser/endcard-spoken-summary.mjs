#!/usr/bin/env node
/** PASS J browser check: end-card spoken summary, toggle default off, EN/zh, Calm/Reduce Motion, Large text, 343/1024, offline. */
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-endcard.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-endcard');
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
const PORT = Number(process.env.ENDCARD_SUMMARY_PORT || 3227);
const base = `http://127.0.0.1:${PORT}`;
const localVite = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
const viteBin = fs.existsSync(localVite) ? localVite : path.resolve(ROOT, '..', '..', 'node_modules', 'vite', 'bin', 'vite.js');
const server = spawn(process.execPath, [viteBin, '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
  cwd: ROOT,
  stdio: ['ignore', 'pipe', 'pipe'],
  env: libEnv(),
});
let serverLog = '';
server.stdout.on('data', (d) => (serverLog += d.toString()));
server.stderr.on('data', (d) => (serverLog += d.toString()));
async function waitForServer() {
  for (let i = 0; i < 140; i++) {
    if (server.exitCode !== null) throw new Error(`vite exited early:\n${serverLog}`);
    try {
      const res = await fetch(base + '/', { cache: 'no-store' });
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`vite did not start:\n${serverLog}`);
}
await waitForServer();

const NOW = Date.UTC(2026, 11, 18, 10, 0, 0);
const SEED = {
  v: 3,
  best: 50000,
  sparks: 120,
  sparksAt: NOW,
  owned: ['ship-starhopper', 'ship-neon'],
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
  calmPlay: false,
  calmPlayAt: NOW,
  calmSofter: false,
  calmNoBg: false,
  calmSteady: false,
};

const TX = {
  en: {
    toggle: 'Spoken end summary',
    toggleOn: 'Spoken end summary, on',
    toggleOff: 'Spoken end summary, off',
    large: 'Text size, Large',
    infinite: 'Infinite. Score 48,250. Best 50,000.',
    infiniteNewBest: 'Infinite. Score 60,000. Best 60,000. New best.',
    campaignClear: 'Campaign. Level 1. Score 1,234. Best 9,999.',
    campaignFail: 'Campaign. Level 2. Score 321. Best 9,999.',
    daily: 'Daily Challenge. Score 4,321. Best 4,321.',
    practice: 'Practice. Score 750. Best 750.',
  },
  zh: {
    toggle: '朗读结算',
    toggleOn: '朗读结算，开',
    toggleOff: '朗读结算，关',
    large: '文字大小，大',
    infinite: '无尽模式。分数 48,250。最佳 50,000。',
    infiniteNewBest: '无尽模式。分数 60,000。最佳 60,000。新最佳成绩。',
    campaignClear: '战役。第 1 关。分数 1,234。最佳 9,999。',
    campaignFail: '战役。第 2 关。分数 321。最佳 9,999。',
    daily: '每日挑战。分数 4,321。最佳 4,321。',
    practice: '练习。分数 750。最佳 750。',
  },
};

function initScript(lang, calmPlay) {
  const save = { ...SEED, calmPlay, calmPlayAt: NOW };
  return `(() => { try {
    localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
    localStorage.setItem('neonDodge.save', JSON.stringify(${JSON.stringify(save)}));
    localStorage.setItem('neonDodge.save.backup', JSON.stringify(${JSON.stringify(save)}));
    localStorage.setItem('nd.newsSeen', 'passD-1');
    localStorage.setItem('nd.st.last', 'inf');
    localStorage.removeItem('neonDodge.campaign');
    localStorage.removeItem('neonDodge.leaderboard');
    localStorage.removeItem('neonDodge.blockedNames');
  } catch (e) {} })();`;
}
let checks = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  checks++;
}
function eq(a, b, msg) {
  assert.equal(a, b, `${msg} (got ${JSON.stringify(a)}, expected ${JSON.stringify(b)})`);
  checks++;
}

async function openApp(browser, { width, lang, reducedMotion, calmPlay }) {
  const isMobile = width < 600;
  const context = await browser.newContext({
    viewport: { width, height: width === 343 ? 740 : 768 },
    isMobile,
    hasTouch: isMobile,
    deviceScaleFactor: 1,
  });
  await context.addInitScript(initScript(lang, calmPlay));
  const page = await context.newPage();
  await page.emulateMedia({ reducedMotion });
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !msg.text().includes('Failed to load resource')) errors.push(msg.text());
  });
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15_000,
  });
  return { context, page, errors };
}
const activeId = (page) => page.evaluate(() => document.activeElement?.id ?? '');
const liveText = (page) => page.evaluate(() => document.getElementById('sr-live')?.textContent ?? '');
const screenOf = (page) => page.evaluate(() => window.__neonDodge.debugState().screen);
async function waitScreen(page, screen, timeout = 5000) {
  await page.waitForFunction((s) => window.__neonDodge.debugState().screen === s, screen, { timeout });
}
async function waitLive(page, expected, timeout = 3000) {
  await page.waitForFunction((t) => (document.getElementById('sr-live')?.textContent ?? '') === t, expected, { timeout });
}
async function openSettingsFromMenu(page) {
  await page.locator('#btn-settings').click();
  await waitScreen(page, 'settings');
}
async function closeSettingsToMenu(page) {
  await page.locator('#btn-settings-close').click();
  await waitScreen(page, 'menu');
}
async function armLiveObserver(page) {
  await page.evaluate(() => {
    window.__liveEvents = [];
    const el = document.getElementById('sr-live');
    window.__liveObs?.disconnect();
    const obs = new MutationObserver(() => window.__liveEvents.push(el.textContent ?? ''));
    obs.observe(el, { childList: true, characterData: true, subtree: true });
    window.__liveObs = obs;
  });
}
async function readLiveEvents(page) {
  return page.evaluate(() => {
    window.__liveObs?.disconnect();
    window.__liveObs = null;
    return window.__liveEvents ?? [];
  });
}
async function startInfinite(page) {
  await page.locator('#btn-start').click();
  await waitScreen(page, 'playing');
  await page.waitForTimeout(80);
}
async function closeOverToMenu(page) {
  await page.waitForTimeout(220);
  await page.evaluate(() => document.getElementById('btn-over-close')?.click());
  await waitScreen(page, 'menu');
}
async function checkEndCardLayout(page, scope, selector) {
  const layout = await page.evaluate((sel) => {
    const live = document.getElementById('sr-live');
    const lr = live?.getBoundingClientRect();
    const lcs = live ? getComputedStyle(live) : null;
    const screen = document.querySelector(sel);
    const card = screen?.querySelector('.card');
    const cr = card?.getBoundingClientRect();
    const er = screen?.getBoundingClientRect();
    const pause = document.getElementById('screen-pause');
    const pr = pause?.getBoundingClientRect();
    const visible = (el) => !!el && el.classList.contains('show') && getComputedStyle(el).visibility === 'visible';
    return {
      liveW: lr?.width ?? -1,
      liveH: lr?.height ?? -1,
      livePos: lcs?.position ?? '',
      liveOverflow: lcs?.overflow ?? '',
      liveAriaLive: live?.getAttribute('aria-live') ?? '',
      liveRole: live?.getAttribute('role') ?? '',
      liveClip: lcs?.clip ?? lcs?.clipPath ?? '',
      overflowX: Math.max(0, document.documentElement.scrollWidth - innerWidth),
      cardW: cr?.width ?? 0,
      cardH: cr?.height ?? 0,
      endVisible: visible(screen),
      pauseVisible: visible(pause),
      liveInCard: !!card && !!live && card.contains(live),
      politeCount: Array.from(document.querySelectorAll('[aria-live="polite"], [role="status"]')).filter(
        (el) => el.id !== 'sr-live' && el.getAttribute('aria-live') !== 'off',
      ).length,
      liveClearOfCard: !cr || !lr || lr.right <= cr.left || lr.left >= cr.right || lr.bottom <= cr.top || lr.top >= cr.bottom,
      liveClearOfPause: !pr || !lr || !visible(pause) || lr.right <= pr.left || lr.left >= pr.right || lr.bottom <= pr.top || lr.top >= pr.bottom,
    };
  }, selector);
  ok(layout.liveW <= 1 && layout.liveH <= 1, `${scope}: live region visually hidden (${layout.liveW}x${layout.liveH})`);
  ok(layout.livePos === 'absolute' || layout.livePos === 'fixed', `${scope}: live region out of flow (${layout.livePos})`);
  ok(layout.liveOverflow === 'hidden' || layout.liveClip !== 'none', `${scope}: live region clipped`);
  eq(layout.liveAriaLive, 'polite', `${scope}: live region is polite`);
  eq(layout.liveRole, 'status', `${scope}: live region is status`);
  eq(layout.politeCount, 0, `${scope}: no second polite live region`);
  ok(!layout.liveInCard, `${scope}: live region is not inside end card`);
  ok(layout.overflowX <= 1, `${scope}: no horizontal clip at end card (${layout.overflowX})`);
  ok(layout.cardW > 0 && layout.cardH > 0, `${scope}: end card visible and sized`);
  ok(layout.endVisible, `${scope}: end card is shown`);
  ok(!layout.pauseVisible, `${scope}: pause menu is not shown with end card`);
  ok(layout.liveClearOfCard, `${scope}: hidden live region does not overlap card`);
  ok(layout.liveClearOfPause, `${scope}: hidden live region does not overlap pause menu`);
}

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });
try {
  const scopes = [
    { width: 343, lang: 'en', reducedMotion: 'reduce', calmPlay: true, large: true },
    { width: 1024, lang: 'en', reducedMotion: 'no-preference', calmPlay: false, large: true },
    { width: 343, lang: 'zh', reducedMotion: 'no-preference', calmPlay: true, large: true },
    { width: 1024, lang: 'zh', reducedMotion: 'reduce', calmPlay: false, large: true },
  ];
  for (const cfg of scopes) {
    const { width, lang, reducedMotion, calmPlay, large } = cfg;
    const scope = `${lang} ${width}px RM=${reducedMotion} calm=${calmPlay}`;
    const tx = TX[lang];
    const { context, page, errors } = await openApp(browser, cfg);
    try {
      // 1. Toggle exists, is default off, in Sound group; no speech when off.
      await openSettingsFromMenu(page);
      const toggleState = await page.evaluate(() => {
        const el = document.getElementById('set-end-summary');
        const sound = el?.closest('[data-group="sound"]');
        const calm = el?.closest('[data-group="calm"]');
        return {
          exists: !!el,
          checked: el?.checked,
          label: el?.getAttribute('aria-label'),
          inSound: !!sound,
          inCalm: !!calm,
          visible: !!el && el.getClientRects().length > 0,
          calmPlay: window.__neonDodge.debugState().save.calmPlay,
          save: JSON.parse(localStorage.getItem('neonDodge.save') || '{}'),
        };
      });
      ok(toggleState.exists, `${scope}: end-summary toggle exists`);
      eq(toggleState.checked, false, `${scope}: toggle default off`);
      eq(toggleState.label, tx.toggleOff, `${scope}: toggle off label`);
      ok(toggleState.inSound && !toggleState.inCalm, `${scope}: toggle lives in Sound group`);
      ok(toggleState.visible, `${scope}: toggle visible`);
      eq(toggleState.calmPlay, calmPlay, `${scope}: calm play state seeded`);
      eq(toggleState.save.v, 3, `${scope}: SAVE_VERSION stays 3`);
      await closeSettingsToMenu(page);

      await startInfinite(page);
      await page.evaluate(() => window.__neonDodge.debugKill(48250));
      await waitScreen(page, 'gameover');
      await page.waitForTimeout(250);
      eq(await liveText(page), '', `${scope}: no speech when toggle is off`);
      eq(await activeId(page), 'over-title', `${scope}: gameover focus moves to card title`);
      await closeOverToMenu(page);
      eq(await liveText(page), '', `${scope}: closing card clears live region`);

      // Pause menu during play does not show or announce the end summary.
      await startInfinite(page);
      await page.locator('#btn-pause').click();
      await waitScreen(page, 'paused');
      const pausedLive = await liveText(page);
      ok(!pausedLive.includes(tx.infinite.split('.')[0].split('。')[0]), `${scope}: pause menu does not show end summary (${pausedLive})`);
      await page.locator('#btn-resume').click();
      await waitScreen(page, 'playing');
      eq(await liveText(page), '', `${scope}: resume leaves region empty`);

      // 2. Enable toggle through Settings; label and live announcement; enable Large text.
      await page.evaluate(() => window.__neonDodge.debugKill(1));
      await waitScreen(page, 'gameover');
      await page.waitForTimeout(240);
      await closeOverToMenu(page);
      eq(await liveText(page), '', `${scope}: off card close clears region`);
      await openSettingsFromMenu(page);
      await page.locator('#set-end-summary').evaluate((el) => el.click());
      const enabledState = await page.evaluate(() => {
        const el = document.getElementById('set-end-summary');
        return { checked: el?.checked, label: el?.getAttribute('aria-label') };
      });
      eq(enabledState.checked, true, `${scope}: toggle turns on`);
      eq(enabledState.label, tx.toggleOn, `${scope}: toggle on label`);
      eq(await liveText(page), tx.toggleOn, `${scope}: toggle on announced once`);
      if (large) {
        await page.locator('#set-text-l').click();
        eq(await page.evaluate(() => document.documentElement.dataset.textSize), 'l', `${scope}: Large text applied`);
      }
      await closeSettingsToMenu(page);
      eq(await liveText(page), '', `${scope}: closing settings clears region`);

      // 3. Infinite end: exact no-level sentence once, after title focus; clear-then-speak frame.
      await startInfinite(page);
      await armLiveObserver(page);
      await page.evaluate(() => window.__neonDodge.debugKill(48250));
      await waitScreen(page, 'gameover');
      await waitLive(page, tx.infinite);
      const infEvents = await readLiveEvents(page);
      ok(infEvents.includes('') && infEvents.includes(tx.infinite), `${scope}: region clears then speaks (${JSON.stringify(infEvents)})`);
      eq(infEvents.filter((e) => e === tx.infinite).length, 1, `${scope}: infinite summary spoken once`);
      eq(await activeId(page), 'over-title', `${scope}: summary fires after title focus`);
      await checkEndCardLayout(page, scope, '#screen-over');
      const overMeta = await page.locator('#run-end-over .run-end__meta').textContent();
      ok(!/Level|第\s*\d+\s*关/.test(overMeta ?? ''), `${scope}: infinite card has no level row (${overMeta})`);
      const overAria = await page.evaluate(() => ({
        card: document.getElementById('over-card')?.getAttribute('aria-label') ?? '',
        title: document.getElementById('over-title')?.textContent ?? '',
      }));
      ok(!overAria.card.includes('48,250') && !overAria.title.includes('48,250'), `${scope}: summary not in card aria-label or title`);

      // Rerender same card: resize, wait, change text size/contrast via settings return; no repeat.
      await page.setViewportSize({ width: width === 343 ? 400 : 900, height: 768 });
      await page.waitForTimeout(300);
      await page.setViewportSize({ width, height: width === 343 ? 740 : 768 });
      await page.waitForTimeout(300);
      eq(await liveText(page), tx.infinite, `${scope}: resize keeps one sentence without repeat`);
      await page.evaluate(() => document.getElementById('btn-settings-over')?.click());
      await waitScreen(page, 'settings');
      await page.locator('#set-contrast').evaluate((el) => el.click());
      await page.locator('#set-text-l').click();
      await page.locator('#btn-settings-close').click();
      await waitScreen(page, 'gameover');
      await page.waitForTimeout(250);
      const afterRerender = await liveText(page);
      ok(!(await page.evaluate(() => !!document.querySelector('[role="alert"]'))), `${scope}: never role alert`);
      // If the region was cleared on leaving to settings, it must not re-announce on return.
      eq(afterRerender, '', `${scope}: rerender of same run does not re-announce`);

      // 4. Restart: region empty; identical score/best speaks again once; new best marker only when shown.
      await page.waitForTimeout(220);
      await page.evaluate(() => document.getElementById('btn-restart')?.click());
      await waitScreen(page, 'playing');
      await page.waitForTimeout(80);
      eq(await liveText(page), '', `${scope}: Restart leaves region empty`);
      await armLiveObserver(page);
      await page.evaluate(() => window.__neonDodge.debugKill(48250));
      await waitScreen(page, 'gameover');
      await waitLive(page, tx.infinite);
      const restartEvents = await readLiveEvents(page);
      eq(restartEvents.filter((e) => e === tx.infinite).length, 1, `${scope}: equal score/best speaks again once`);
      eq(await activeId(page), 'over-title', `${scope}: restarted card focuses title`);

      await page.waitForTimeout(220);
      await page.evaluate(() => document.getElementById('btn-restart')?.click());
      await waitScreen(page, 'playing');
      await page.waitForTimeout(80);
      await page.evaluate(() => window.__neonDodge.debugKill(60000));
      await waitScreen(page, 'gameover');
      await waitLive(page, tx.infiniteNewBest);
      ok(
        await page.evaluate(() => !!document.getElementById('over-card')?.classList.contains('is-record') && !!document.querySelector('#run-end-over .run-end__new-best')),
        `${scope}: new best marker shown on card`,
      );
      await checkEndCardLayout(page, scope, '#screen-over');
      await closeOverToMenu(page);
      eq(await liveText(page), '', `${scope}: Home/Close clears region`);

      // Update banner on menu stays clear of end cards and live region.
      await page.waitForTimeout(400);
      const bannerCheck = await page.evaluate(() => {
        const banner = document.getElementById('sw-update');
        if (!banner) return { exists: false };
        banner.hidden = false;
        const r = banner.getBoundingClientRect();
        const inView = r.width > 0 && r.height > 0 && r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth;
        const top = inView ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
        const visibleCards = Array.from(document.querySelectorAll('.card')).filter(
          (el) => el.classList.contains('show') || el.closest('.screen.show'),
        );
        const overlap = visibleCards.some((card) => {
          const cr = card.getBoundingClientRect();
          return !(r.right <= cr.left || r.left >= cr.right || r.bottom <= cr.top || r.top >= cr.bottom);
        });
        const live = document.getElementById('sr-live');
        const lr = live?.getBoundingClientRect();
        const liveOverlap = !!lr && r.width > 0 && !(lr.right <= r.left || lr.left >= r.right || lr.bottom <= r.top || lr.top >= r.bottom);
        return { exists: true, inView, onTop: top?.id === 'sw-update' || !!top?.closest('#sw-update'), overlap, liveOverlap };
      });
      ok(
        !bannerCheck.exists || (!bannerCheck.overlap && !bannerCheck.liveOverlap && (!bannerCheck.inView || bannerCheck.onTop)),
        `${scope}: update banner not overlapped (${JSON.stringify(bannerCheck)})`,
      );

      // 5. Campaign clear with level, Next level clears region; campaign fail with level.
      await page.evaluate(() => {
        window.__neonDodge.debugMergeCampaign({
          levels: {
            '1': { cleared: true, stars: 3, best: 9999 },
            '2': { cleared: true, stars: 3, best: 9999 },
          },
        });
      });
      await page.evaluate(() => window.__neonDodge.debugStartLevel(1));
      await waitScreen(page, 'playing');
      await page.waitForTimeout(80);
      await page.evaluate(() => window.__neonDodge.debugWin(1234, 12000));
      await waitScreen(page, 'clear');
      await waitLive(page, tx.campaignClear);
      eq(await activeId(page), 'clear-level', `${scope}: clear title focused before summary`);
      ok(
        !(await page.evaluate(() => !!document.querySelector('#run-end-clear .run-end__new-best'))),
        `${scope}: campaign clear without marker does not say new best`,
      );
      await checkEndCardLayout(page, scope, '#screen-clear');
      await page.waitForTimeout(320);
      await page.locator('#btn-clear-next').click();
      await page.waitForFunction(() => ['intro', 'playing'].includes(window.__neonDodge.debugState().screen), { timeout: 5000 });
      await page.waitForTimeout(80);
      eq(await liveText(page), '', `${scope}: Next level clears region`);
      await page.evaluate(() => window.__neonDodge.debugStartLevel(2));
      await waitScreen(page, 'playing');
      await page.waitForTimeout(80);
      await page.evaluate(() => window.__neonDodge.debugKill(321));
      await waitScreen(page, 'fail');
      await waitLive(page, tx.campaignFail);
      const failFocus = await page.evaluate(() => ({
        tag: document.activeElement?.tagName ?? '',
        inFail: !!document.activeElement?.closest('#screen-fail'),
      }));
      ok(failFocus.tag === 'H2' && failFocus.inFail, `${scope}: fail title focused before summary (${JSON.stringify(failFocus)})`);
      await checkEndCardLayout(page, scope, '#screen-fail');
      await page.waitForTimeout(220);
      await page.locator('#btn-fail-levels').click();
      await waitScreen(page, 'levels');
      eq(await liveText(page), '', `${scope}: fail close clears region`);
      await page.locator('#btn-levels-close').click();
      await waitScreen(page, 'menu');

      // 6. Daily Challenge end: no level template.
      await page.evaluate(() => window.__neonDodge.debugOpenDaily());
      await waitScreen(page, 'daily');
      await page.evaluate(() => window.__neonDodge.debugDailyStart());
      await waitScreen(page, 'playing');
      await page.waitForTimeout(80);
      await page.evaluate(() => window.__neonDodge.debugKill(4321));
      await waitScreen(page, 'daily-result');
      await waitLive(page, tx.daily);
      const dailyFocus = await page.evaluate(() => ({
        tag: document.activeElement?.tagName ?? '',
        inDaily: !!document.activeElement?.closest('#screen-daily-result'),
      }));
      ok(dailyFocus.tag === 'H2' && dailyFocus.inDaily, `${scope}: daily result title focused before summary`);
      const dailyScreenText = await page.locator('#screen-daily-result').textContent();
      ok(!/LEVEL|第\s*\d+\s*关/.test(dailyScreenText ?? ''), `${scope}: daily result has no level row`);
      await checkEndCardLayout(page, scope, '#screen-daily-result');
      await page.locator('#btn-daily-result-back').click();
      await waitScreen(page, 'daily');
      eq(await liveText(page), '', `${scope}: daily result close clears region`);

      // 7. Practice end: no level row, without-level template.
      await page.evaluate(() => {
        window.__neonDodge.debugMergeCampaign({ levels: { '15': { cleared: true, stars: 3, best: 0 } } });
      });
      const practiceStarted = await page.evaluate(() => window.__neonDodge.debugStartPractice(15));
      ok(practiceStarted, `${scope}: practice level 15 starts`);
      await waitScreen(page, 'playing');
      await page.waitForTimeout(80);
      await page.evaluate(() => {
        window.__neonDodge.debugSetScore(750);
        window.__neonDodge.debugPracticeFinish(20000, true);
      });
      await waitScreen(page, 'practice-result');
      await waitLive(page, tx.practice);
      eq(await activeId(page), 'practice-result-title', `${scope}: practice title focused before summary`);
      await checkEndCardLayout(page, scope, '#screen-practice-result');
      await page.locator('#btn-practice-back').click();
      await page.waitForTimeout(150);
      eq(await liveText(page), '', `${scope}: practice close clears region`);

      // 8. Offline still speaks the same line; no new save keys; SAVE_VERSION 3.
      const keysBefore = await page.evaluate(() => Object.keys(localStorage).sort());
      await context.setOffline(true);
      const stateNow = await screenOf(page);
      if (stateNow !== 'menu') {
        // Return to menu through the existing back path if practice ended elsewhere.
        await page.evaluate(() => window.__neonDodge.debugDailyLeaveResult?.());
        const s = await screenOf(page);
        if (s === 'daily') await page.locator('#btn-daily-back').click();
        await page.waitForTimeout(150);
      }
      if ((await screenOf(page)) === 'menu') {
        await startInfinite(page);
        await armLiveObserver(page);
        await page.evaluate(() => window.__neonDodge.debugKill(48250));
        await waitScreen(page, 'gameover');
        await waitLive(page, tx.infinite);
        const offlineEvents = await readLiveEvents(page);
        eq(offlineEvents.filter((e) => e === tx.infinite).length, 1, `${scope}: offline summary once`);
        await closeOverToMenu(page);
        eq(await liveText(page), '', `${scope}: offline close clears region`);
      }
      await context.setOffline(false);
      const finalCheck = await page.evaluate(() => {
        const raw = localStorage.getItem('neonDodge.save');
        let v = null;
        try {
          v = JSON.parse(raw || '{}').v;
        } catch {}
        return { v, keys: Object.keys(localStorage).sort() };
      });
      eq(finalCheck.v, 3, `${scope}: SAVE_VERSION stays 3`);
      ok(finalCheck.keys.every((k) => !/a11y|voiceover|end-summary|endSummary/i.test(k)), `${scope}: no end-summary storage key (${finalCheck.keys.join(',')})`);
      ok(
        finalCheck.keys.filter((k) => !keysBefore.includes(k)).every((k) => k === 'neonDodge.campaign' || k.includes('save') || k.includes('session')),
        `${scope}: only existing save keys added`,
      );

      // 9. Reload: toggle is in-memory, default off again.
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 45_000 });
      await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', { timeout: 15_000 });
      await openSettingsFromMenu(page);
      const afterReload = await page.evaluate(() => {
        const el = document.getElementById('set-end-summary');
        return { checked: el?.checked, label: el?.getAttribute('aria-label') };
      });
      eq(afterReload.checked, false, `${scope}: toggle is default off after reload (in-memory only)`);
      eq(afterReload.label, tx.toggleOff, `${scope}: toggle off label after reload`);
      eq(errors.length, 0, `${scope}: no page errors (${errors.join(' | ')})`);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
console.log(`PASS J end-card spoken summary browser checks passed: ${checks}`);
