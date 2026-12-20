#!/usr/bin/env node
/**
 * Browser check for Pass E WEEKLY PERSONAL GOAL at 343 px and 1024 px, EN + zh-Hans.
 * Run from the repo root: node tests/browser/weekly-goal.mjs
 * Starts a local Vite dev server (?debug) and checks layout, text, payout, clock
 * guard, forward week change, Calm and Reduce Motion.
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-weekly-goal.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-weekly-goal');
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

const PORT = Number(process.env.WGOAL_PORT || 3206);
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
const W1 = '2026-12-14';
const W2 = '2026-12-21';
const SEED = {
  v: 1,
  best: 18420,
  sparks: 3380,
  sparksAt: NOW,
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
  stats: { runs: 12, streak: 3, bestStreak: 4, lastPlayDate: '2026-12-17', matches: 2, wins: 1, sparksEarned: 10220 },
  badgeMigration: 1,
  updatedAt: NOW,
};

function initScript(lang, savePatch, weekly) {
  const save = { ...SEED, ...(savePatch || {}) };
  return `(() => { try {
    localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
    if (!localStorage.getItem('neonDodge.save')) {
      const s = ${JSON.stringify(save)};
      localStorage.setItem('neonDodge.save', JSON.stringify(s));
      localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
    }
    localStorage.removeItem('nd.wgoal');
    localStorage.removeItem('nd.wgprog');
    localStorage.removeItem('nd.wgclaim');
    localStorage.removeItem('neonDodge.leaderboard');
    localStorage.removeItem('neonDodge.blockedNames');
    localStorage.setItem('nd.newsSeen', 'passD-1');
    const weekly = ${JSON.stringify(weekly || null)};
    if (weekly) {
      localStorage.setItem('nd.wgoal', weekly.week);
      localStorage.setItem('nd.wgprog', JSON.stringify(weekly.prog));
      if (weekly.claim === null) localStorage.removeItem('nd.wgclaim');
      else localStorage.setItem('nd.wgclaim', weekly.claim);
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

async function openApp(browser, { width, height, lang, savePatch = {}, weekly = null, reducedMotion = null }) {
  const isMobile = width < 600;
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile,
    hasTouch: isMobile,
    deviceScaleFactor: 1,
  });
  await context.addInitScript(initScript(lang, savePatch, weekly));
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
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15_000,
  });
  await page.evaluate(() => window.__neonDodge.debugSetToday('2026-12-17'));
  // The boot sync writes the real device week before the debug date is set.
  // Reset the weekly goal keys after the date override so the debug week is
  // the stored week, or the seed for this context.
  await page.evaluate((seed) => {
    localStorage.removeItem('nd.wgoal');
    localStorage.removeItem('nd.wgprog');
    localStorage.removeItem('nd.wgclaim');
    if (seed) {
      localStorage.setItem('nd.wgoal', seed.week);
      localStorage.setItem('nd.wgprog', JSON.stringify(seed.prog));
      if (seed.claim === null) localStorage.removeItem('nd.wgclaim');
      else localStorage.setItem('nd.wgclaim', seed.claim);
    }
  }, weekly);
  return { context, page, errors };
}

async function openDaily(page) {
  await page.locator('#btn-daily').click();
  await page.waitForFunction(
    () => window.__neonDodge.debugState().screen === 'daily' && !!document.getElementById('weekly-goal'),
    { timeout: 10_000 },
  );
}

async function backMenu(page) {
  await page.locator('#btn-daily-back').click();
  await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu', { timeout: 10_000 });
}

async function seedWeekly(page, week, prog, claim) {
  await page.evaluate(
    ({ week, prog, claim }) => {
      localStorage.setItem('nd.wgoal', week);
      localStorage.setItem('nd.wgprog', JSON.stringify(prog));
      if (claim === null) localStorage.removeItem('nd.wgclaim');
      else localStorage.setItem('nd.wgclaim', claim);
    },
    { week, prog, claim },
  );
}

async function inspect(page) {
  return page.evaluate(() => {
    const card = document.getElementById('weekly-goal');
    const rows = Array.from(document.querySelectorAll('#weekly-goal .wgoal-row'));
    const claim = document.getElementById('btn-weekly-goal-claim');
    const title = document.getElementById('weekly-goal-title');
    const done = document.getElementById('weekly-goal-done');
    const rect = (el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
    };
    const cs = getComputedStyle(card);
    const anims = card.getAnimations ? card.getAnimations({ subtree: true }).map((a) => a.animationName || a.constructor.name) : [];
    return {
      vw: innerWidth,
      docSW: document.documentElement.scrollWidth,
      htmlLang: document.documentElement.lang,
      appCalm: document.getElementById('app')?.dataset.calm,
      appReduce: document.getElementById('app')?.dataset.reduceMotion,
      card: {
        ...rect(card),
        padding: cs.padding,
        paddingLeft: cs.paddingLeft,
        borderRadius: cs.borderTopLeftRadius,
        background: cs.backgroundColor,
        color: cs.color,
        display: cs.display,
        animationName: cs.animationName,
        transitionDuration: cs.transitionDuration,
        state: card.dataset.state,
        week: card.dataset.week,
        complete: card.dataset.complete,
        claimed: card.dataset.claimed,
        clockBack: card.dataset.clockBack,
        clientWidth: card.clientWidth,
        scrollWidth: card.scrollWidth,
      },
      title: rect(title),
      doneHidden: done.hidden,
      doneText: done.innerText,
      rows: rows.map((r) => {
        const mark = r.querySelector('.wgoal-row__mark');
        const prog = r.querySelector('.wgoal-row__progress');
        const rcs = getComputedStyle(r);
        const pcs = getComputedStyle(prog);
        const mcs = getComputedStyle(mark);
        return {
          ...rect(r),
          fontSize: rcs.fontSize,
          display: rcs.display,
          background: rcs.backgroundColor,
          progressText: prog.textContent,
          progressColor: pcs.color,
          progressFontSize: pcs.fontSize,
          state: r.dataset.state,
          clientWidth: r.clientWidth,
          scrollWidth: r.scrollWidth,
          markHidden: mark.hidden,
          markDisplay: mcs.display,
          markVisibility: mcs.visibility,
          markAnimationName: mcs.animationName,
          markTransitionDuration: mcs.transitionDuration,
        };
      }),
      claim: {
        ...rect(claim),
        text: claim.innerText,
        disabled: claim.disabled,
        state: claim.dataset.state,
        background: getComputedStyle(claim).backgroundColor,
        color: getComputedStyle(claim).color,
        fontSize: getComputedStyle(claim).fontSize,
        animationName: getComputedStyle(claim).animationName,
        transitionDuration: getComputedStyle(claim).transitionDuration,
        clientWidth: claim.clientWidth,
        scrollWidth: claim.scrollWidth,
      },
      visibleText: card.innerText,
      animations: anims,
      audio: window.__neonDodge.debugState().audio,
      sparks: window.__neonDodge.debugState().save.sparks,
      storage: {
        week: localStorage.getItem('nd.wgoal'),
        prog: localStorage.getItem('nd.wgprog'),
        claim: localStorage.getItem('nd.wgclaim'),
      },
    };
  });
}

const TEXT = {
  en: {
    title: 'WEEKLY GOALS',
    week: 'THIS WEEK',
    runs: 'PLAY 3 RUNS',
    boss: 'CLEAR 1 BOSS',
    qdays: '3 QUEST DAYS',
    claim: 'CLAIM 30 SPARKS',
    claimed: 'CLAIMED',
    done: 'ALL DONE',
  },
  zh: {
    title: '每周目标',
    week: '本周',
    runs: '完成 3 局',
    boss: '击败 1 个首领',
    qdays: '完成 3 天任务',
    claim: '领取 30 火花',
    claimed: '已领取',
    done: '全部完成',
  },
};

const FORBIDDEN = /countdown|ends in|expire|expiry|lost|loss|reset|timer|倒计时|剩余|结束|过期|失效|重置/i;
const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });

try {
  const VIEWPORTS = [
    { name: '343', width: 343, height: 760 },
    { name: '1024', width: 1024, height: 768 },
  ];

  for (const vp of VIEWPORTS) {
    for (const lang of ['en', 'zh']) {
      const scope = `${vp.name}-${lang}`;
      const t = TEXT[lang];
      const other = TEXT[lang === 'en' ? 'zh' : 'en'];
      const { context, page, errors } = await openApp(browser, { width: vp.width, height: vp.height, lang });
      try {
        await openDaily(page);
        let s = await inspect(page);

        // 343 px and 1024 px measures.
        eq(s.htmlLang, lang === 'zh' ? 'zh-CN' : 'en', `${scope}: html lang`);
        eq(s.card.week, W1, `${scope}: week key`);
        eq(s.card.state, 'progress', `${scope}: fresh state`);
        ok(s.docSW <= s.vw, `${scope}: no horizontal overflow (${s.docSW} <= ${s.vw})`);
        near(s.card.width, vp.width === 343 ? 311 : 956, 0.9, `${scope}: card width`);
        if (vp.width === 343) {
          ok(s.card.left >= 15.5 && s.vw - s.card.right >= 15.5, `${scope}: 16 px side margins (${s.card.left} / ${s.vw - s.card.right})`);
          near(s.card.left, 16, 1, `${scope}: card left margin`);
          near(s.vw - s.card.right, 16, 1, `${scope}: card right margin`);
          eq(s.card.padding, '12px', `${scope}: card padding`);
          eq(s.card.borderRadius, '16px', `${scope}: card radius`);
          eq(s.claim.width > 0, true, `${scope}: claim visible`);
          near(s.claim.width, 280, 0.9, `${scope}: claim width`);
          near(s.claim.height, 56, 0.9, `${scope}: claim height`);
          for (const row of s.rows) {
            near(row.height, 44, 0.6, `${scope}: row height`);
            eq(row.fontSize, '14px', `${scope}: row font size`);
            near(row.width, s.card.width - 24 - 2, 0.9, `${scope}: row width inside card`);
          }
          ok(s.title.top < s.rows[0].top, `${scope}: title above rows`);
          ok(s.rows[1].top >= s.rows[0].bottom - 0.5 && s.rows[2].top >= s.rows[1].bottom - 0.5, `${scope}: rows stacked`);
          ok(s.claim.top >= s.rows[2].bottom - 0.5, `${scope}: claim below rows`);
        } else {
          ok(s.card.left >= 32 && s.vw - s.card.right >= 32, `${scope}: >=32 px side margins (${s.card.left} / ${s.vw - s.card.right})`);
          eq(s.card.display, 'grid', `${scope}: desktop card grid`);
          eq(s.card.padding, '12px', `${scope}: desktop card padding`);
          eq(s.card.borderRadius, '16px', `${scope}: desktop card radius`);
          near(s.claim.width, 160, 0.9, `${scope}: desktop claim width`);
          near(s.claim.height, 48, 0.9, `${scope}: desktop claim height`);
          ok(s.rows.length === 3, `${scope}: three goal rows`);
          const top = s.rows[0].top;
          ok(s.rows.every((r) => Math.abs(r.top - top) <= 0.8), `${scope}: three chips on one line`);
          const w = s.rows[0].width;
          ok(s.rows.every((r) => Math.abs(r.width - w) <= 0.8), `${scope}: three chips equal width`);
          ok(s.title.x < s.rows[0].x, `${scope}: title on the left`);
          ok(s.claim.x > s.rows[2].right, `${scope}: claim on the right`);
          ok(s.claim.right <= s.card.right - 10, `${scope}: claim stays inside card padding`);
          for (const row of s.rows) {
            near(row.height, 44, 0.6, `${scope}: chip height`);
            eq(row.fontSize, '14px', `${scope}: chip font size`);
          }
        }
        eq(s.card.background, 'rgb(11, 15, 26)', `${scope}: BG #0B0F1A`);
        eq(s.card.color, 'rgb(245, 247, 255)', `${scope}: TEXT #F5F7FF`);
        eq(s.rows[0].progressColor, 'rgb(46, 230, 214)', `${scope}: ACCENT #2EE6D6`);
        eq(s.rows[0].progressFontSize, '14px', `${scope}: progress 14 px`);
        eq(s.rows.length, 3, `${scope}: three goal rows`);
        eq(s.rows.map((r) => r.progressText).join(','), '0/3,0/1,0/3', `${scope}: progress a/b`);
        eq(s.claim.disabled, true, `${scope}: incomplete claim disabled`);
        eq(s.doneHidden, true, `${scope}: ALL DONE hidden before complete`);
        ok(s.rows.every((r) => r.markHidden && r.markDisplay === 'none'), `${scope}: no marks before complete`);
        ok(s.card.scrollWidth <= s.card.clientWidth + 1, `${scope}: card has no horizontal content overflow`);
        ok(s.rows.every((r) => r.scrollWidth <= r.clientWidth + 1), `${scope}: goal row text fits`);
        ok(s.claim.scrollWidth <= s.claim.clientWidth + 1, `${scope}: claim label fits`);

        // Visible text in the active language only; no countdown/loss/red etc.
        for (const key of ['title', 'week', 'runs', 'boss', 'qdays', 'claim']) {
          ok(s.visibleText.includes(t[key]), `${scope}: visible ${key} text "${t[key]}"`);
          ok(!s.visibleText.includes(other[key]), `${scope}: other locale hidden for ${key}`);
        }
        ok(!s.visibleText.includes(t.done), `${scope}: ALL DONE not shown before complete`);
        ok(!FORBIDDEN.test(s.visibleText), `${scope}: no forbidden countdown/loss/reset text`);

        // 1024 px title left, three goal chips in one line, claim right: all inside the card.
        eq(s.animations.length, 0, `${scope}: no running animations`);
        eq(s.card.animationName, 'none', `${scope}: card animation none`);
        eq(s.card.transitionDuration, '0s', `${scope}: card transition none`);

        // Complete, unclaimed: marks and ALL DONE appear at once, claim enabled; one tap pays 30.
        await seedWeekly(page, W1, { runs: 3, boss: 1, qdays: 3 }, null);
        await backMenu(page);
        await openDaily(page);
        s = await inspect(page);
        eq(s.card.state, 'claimable', `${scope}: complete state`);
        eq(s.doneHidden, false, `${scope}: ALL DONE visible`);
        ok(s.visibleText.includes(t.done), `${scope}: visible ALL DONE text`);
        ok(s.rows.every((r) => r.progressText === ['3/3', '1/1', '3/3'][s.rows.indexOf(r)]), `${scope}: complete progress`);
        ok(s.rows.every((r) => r.state === 'done' && !r.markHidden && r.markDisplay !== 'none' && r.markVisibility === 'visible'), `${scope}: marks visible at once`);
        eq(s.claim.disabled, false, `${scope}: complete claim enabled`);
        ok(s.claim.text.includes(t.claim), `${scope}: claim label when ready`);
        ok(s.rows.every((r) => r.scrollWidth <= r.clientWidth + 1), `${scope}: complete goal row text fits`);
        ok(s.claim.scrollWidth <= s.claim.clientWidth + 1, `${scope}: complete claim label fits`);
        const beforeClaim = s.sparks;
        await page.locator('#btn-weekly-goal-claim').click();
        await page.waitForFunction((week) => localStorage.getItem('nd.wgclaim') === week, W1, { timeout: 6_000 });
        s = await inspect(page);
        eq(s.sparks, beforeClaim + 30, `${scope}: +30 SPARKS paid once`);
        eq(s.storage.claim, W1, `${scope}: nd.wgclaim set`);
        eq(s.claim.disabled, true, `${scope}: claimed button disabled`);
        eq(s.claim.state, 'claimed', `${scope}: claimed state`);
        ok(s.claim.text.includes(t.claimed), `${scope}: CLAIMED label`);
        ok(s.rows.every((r) => r.progressText === ['3/3', '1/1', '3/3'][s.rows.indexOf(r)]), `${scope}: paid state keeps same numbers`);
        await page.evaluate(() => document.getElementById('btn-weekly-goal-claim').click());
        s = await inspect(page);
        eq(s.sparks, beforeClaim + 30, `${scope}: repeat tap pays 0`);
        eq(s.storage.claim, W1, `${scope}: receipt unchanged`);

        // Clock set back: keep stored week and progress, no reset, no claim.
        await seedWeekly(page, W2, { runs: 3, boss: 1, qdays: 3 }, W1);
        await backMenu(page);
        await openDaily(page);
        s = await inspect(page);
        eq(s.card.week, W2, `${scope}: stored week kept on clock back`);
        eq(s.card.clockBack, 'true', `${scope}: clock back flagged`);
        eq(s.card.state, 'done', `${scope}: clock back complete but not claimable`);
        eq(s.claim.disabled, true, `${scope}: clock back claim disabled`);
        ok(s.claim.text.includes(t.claim) && !s.claim.text.includes(t.claimed), `${scope}: clock back shows unclaimed label only`);
        eq(s.storage.week, W2, `${scope}: nd.wgoal not moved back`);
        eq(s.storage.claim, W1, `${scope}: nd.wgclaim untouched`);
        eq(s.storage.prog, JSON.stringify({ runs: 3, boss: 1, qdays: 3 }), `${scope}: progress not reset`);
        eq(s.sparks, beforeClaim + 30, `${scope}: clock back pays nothing`);
        ok(!FORBIDDEN.test(s.visibleText), `${scope}: clock back has no warning text`);

        // Forward week change: new key, zero progress, keep claim, no auto-pay.
        await seedWeekly(page, W1, { runs: 3, boss: 1, qdays: 3 }, null);
        await backMenu(page);
        await page.evaluate(() => window.__neonDodge.debugSetToday('2026-12-24'));
        await openDaily(page);
        s = await inspect(page);
        eq(s.card.week, W2, `${scope}: forward change moves to new week`);
        eq(s.card.state, 'progress', `${scope}: forward change resets goal state`);
        eq(s.storage.week, W2, `${scope}: new nd.wgoal written`);
        eq(s.storage.prog, JSON.stringify({ runs: 0, boss: 0, qdays: 0 }), `${scope}: progress reset to 0`);
        eq(s.storage.claim, null, `${scope}: nd.wgclaim kept null`);
        eq(s.sparks, beforeClaim + 30, `${scope}: forward change pays nothing automatically`);
        eq(s.claim.disabled, true, `${scope}: new week claim disabled`);
        eq(s.rows.map((r) => r.progressText).join(','), '0/3,0/1,0/3', `${scope}: new week progress labels`);

        eq(errors.length, 0, `${scope}: no page/console errors (${errors.join('; ')})`);
        console.log(`  PASS ${scope}`);
      } finally {
        await context.close();
      }
    }
  }

  // Calm + Reduce Motion: static card, no stamp/sweep, same numbers and paid state, no sound in Calm.
  for (const combo of [
    { name: 'calm-rm-343-en', width: 343, height: 760, lang: 'en' },
    { name: 'calm-rm-1024-zh', width: 1024, height: 768, lang: 'zh' },
  ]) {
    const t = TEXT[combo.lang];
    const { context, page, errors } = await openApp(browser, {
      width: combo.width,
      height: combo.height,
      lang: combo.lang,
      savePatch: { calmPlay: true, calmSofter: true, calmNoBg: true, calmSteady: true, reduceMotion: true },
      weekly: { week: W1, prog: { runs: 3, boss: 1, qdays: 3 }, claim: null },
      reducedMotion: 'reduce',
    });
    try {
      await openDaily(page);
      let s = await inspect(page);
      eq(s.appCalm, 'true', `${combo.name}: Calm dataset on`);
      eq(s.appReduce, 'true', `${combo.name}: Reduce Motion dataset on`);
      eq(s.card.state, 'claimable', `${combo.name}: same claimable state`);
      eq(s.doneHidden, false, `${combo.name}: ALL DONE appears at once`);
      ok(s.visibleText.includes(t.done), `${combo.name}: visible ALL DONE`);
      ok(s.rows.every((r) => r.state === 'done' && !r.markHidden && r.markDisplay !== 'none'), `${combo.name}: marks appear at once`);
      ok(s.rows.every((r) => r.markAnimationName === 'none' && r.markTransitionDuration === '0s'), `${combo.name}: marks static`);
      eq(s.card.animationName, 'none', `${combo.name}: card animation none`);
      eq(s.card.transitionDuration, '0s', `${combo.name}: card transition none`);
      eq(s.claim.animationName, 'none', `${combo.name}: claim animation none`);
      eq(s.claim.transitionDuration, '0s', `${combo.name}: claim transition none`);
      eq(s.animations.length, 0, `${combo.name}: no running animations or sweep`);
      eq(s.claim.disabled, false, `${combo.name}: claim enabled`);
      ok(s.claim.text.includes(t.claim), `${combo.name}: static amount text`);
      ok(s.card.scrollWidth <= s.card.clientWidth + 1, `${combo.name}: card has no horizontal content overflow`);
      ok(s.rows.every((r) => r.scrollWidth <= r.clientWidth + 1), `${combo.name}: row text fits`);
      ok(s.claim.scrollWidth <= s.claim.clientWidth + 1, `${combo.name}: claim label fits`);

      const beforeClaim = s.sparks;
      await page.evaluate(() => window.__neonDodge.debugResetAudio());
      const playedBefore = await page.evaluate(() => window.__neonDodge.debugState().audio.played);
      eq(playedBefore, 0, `${combo.name}: audio stats reset before claim`);
      await page.locator('#btn-weekly-goal-claim').click();
      await page.waitForFunction((week) => localStorage.getItem('nd.wgclaim') === week, W1, { timeout: 6_000 });
      s = await inspect(page);
      eq(s.sparks, beforeClaim + 30, `${combo.name}: +30 SPARKS in Calm/RM`);
      eq(s.storage.claim, W1, `${combo.name}: receipt set in Calm/RM`);
      eq(s.claim.disabled, true, `${combo.name}: claimed button disabled in Calm/RM`);
      ok(s.claim.text.includes(t.claimed), `${combo.name}: CLAIMED in Calm/RM`);
      ok(s.rows.every((r) => r.progressText === ['3/3', '1/1', '3/3'][s.rows.indexOf(r)]), `${combo.name}: same numbers in Calm/RM`);
      eq(s.animations.length, 0, `${combo.name}: no animation after claim`);
      eq(s.audio.played, 0, `${combo.name}: no sound in Calm on weekly claim`);
      eq(s.audio.calm, true, `${combo.name}: audio engine calm flag`);
      eq(errors.length, 0, `${combo.name}: no page/console errors (${errors.join('; ')})`);
      console.log(`  PASS ${combo.name}`);
    } finally {
      await context.close();
    }
  }

  console.log(`\nWEEKLY GOAL BROWSER CHECK (343/1024, EN/zh, Calm/RM): PASS (${checks} assertions)`);
} finally {
  await browser.close();
  server.kill();
}
