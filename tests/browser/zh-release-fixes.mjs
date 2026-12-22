#!/usr/bin/env node
/**
 * Real-browser proof for the Simplified Chinese release fixes at 360x640:
 * - Season missions show Chinese only when the saved language is zh.
 * - The Change name dialog and Name options sheet show Chinese only in zh.
 * - The leaderboard footer stays fully inside its card and the viewport.
 * - Home shows only the active language code (EN or 中文) and keeps the full
 *   language choice in Settings, with 1320x2868 Home screenshots in both languages.
 * - Support, Privacy and Terms follow nd.lang and the language links switch them.
 *
 * Saves screenshots under qa/zh-proof/.
 * Run: node tests/browser/zh-release-fixes.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOT_DIR = path.join(ROOT, 'qa', 'zh-proof');
fs.mkdirSync(SHOT_DIR, { recursive: true });
const shot = (name) => path.join(SHOT_DIR, name);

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
    try {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'neon-fonts-zh-release-'));
      const conf = path.join(dir, 'fonts.conf');
      const cache = path.join(dir, 'cache');
      fs.mkdirSync(cache, { recursive: true });
      const cjkDir = '/tmp/neon-cjk-fonts';
      const extra = fs.existsSync(cjkDir) ? `<dir>${cjkDir}</dir>` : '';
      fs.writeFileSync(
        conf,
        `<?xml version="1.0"?>\n<!DOCTYPE fontconfig SYSTEM "fonts.dtd">\n<fontconfig><dir>${libRoot}/usr/share/fonts</dir>${extra}<cachedir>${cache}</cachedir><include ignore_missing="yes">${libRoot}/etc/fonts/conf.d</include></fontconfig>\n`,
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

const PORT = Number(process.env.ZH_RELEASE_PORT || (await freePort()));
const base = `http://127.0.0.1:${PORT}`;
const vite = spawn(
  process.execPath,
  [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
  { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: libEnv() },
);
let viteLog = '';
vite.stdout.on('data', (d) => (viteLog += d.toString()));
vite.stderr.on('data', (d) => (viteLog += d.toString()));
for (let i = 0; i < 160; i++) {
  if (vite.exitCode !== null) throw new Error(`vite exited early:\n${viteLog}`);
  try {
    const res = await fetch(base + '/', { cache: 'no-store' });
    if (res.ok) break;
  } catch {}
  await new Promise((r) => setTimeout(r, 250));
}

const NOW = Date.UTC(2026, 11, 16, 10, 0, 0);
const SAVE = {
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
  reduceMotion: true,
  reduceMotionAt: NOW,
  haptics: false,
  hapticsAt: NOW,
  premiumPity: 0,
  premiumPityAt: NOW,
  onboarded: true,
  onboardedAt: NOW,
  badges: [],
  stats: { runs: 12, streak: 3, bestStreak: 4, lastPlayDate: '2026-12-16', matches: 2, wins: 1, sparksEarned: 10220 },
  badgeMigration: 1,
  updatedAt: NOW,
  calmPlay: false,
  calmPlayAt: NOW,
};

const ROWS = [
  { rank: 1, name: 'Adong', score: 5231, mode: 'infinite', when: NOW - 1000 },
  { rank: 2, name: 'MERGEPROOF', score: 2834, mode: 'infinite', when: NOW - 2000 },
  { rank: 3, name: 'LiveQA616', score: 175, mode: 'infinite', when: NOW - 3000 },
  { rank: 4, name: 'RUNPROOF', score: 52, mode: 'infinite', when: NOW - 4000 },
  { rank: 5, name: 'REVPROOF', score: 52, mode: 'infinite', when: NOW - 5000 },
];

const appInit = (lang = 'zh') => `(() => { try {
  localStorage.setItem('nd.lang', '${lang}');
  localStorage.setItem('neonDodge.username', 'LiveQA616');
  if (!localStorage.getItem('neonDodge.save')) {
    const s = ${JSON.stringify(SAVE)};
    localStorage.setItem('neonDodge.save', JSON.stringify(s));
    localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
    localStorage.setItem('nd.tour.done', '1');
    localStorage.setItem('nd.tutDone', 'true');
    localStorage.setItem('nd.seenIntro', 'true');
    localStorage.setItem('nd.newsSeen', 'passD-1');
    localStorage.removeItem('neonDodge.leaderboard');
    localStorage.removeItem('neonDodge.blockedNames');
  }
} catch (e) {} })();`;

let checks = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  checks++;
}
function eq(a, b, msg) {
  assert.equal(a, b, `${msg} (got ${JSON.stringify(a)}, expected ${JSON.stringify(b)})`);
  checks++;
}

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });

try {
  // 1. App screens in Chinese at 360x640.
  {
    const context = await browser.newContext({
      viewport: { width: 360, height: 640 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 1,
    });
    await context.addInitScript(appInit('zh'));
    await context.route('**/api/**', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.pathname === '/api/scores' && request.method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, rank: 3, best: 9000, rows: ROWS, total: ROWS.length }),
        });
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', (err) => errors.push(String(err)));
    try {
      await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
        timeout: 15000,
      });

      // Season missions: Chinese only.
      await page.locator('#btn-season').click();
      await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'season', { timeout: 8000 });
      await page.waitForTimeout(450);
      await page.evaluate(() => {
        const missions = document.getElementById('season-missions');
        const scroller = document.getElementById('season-scroll') || missions?.closest('.card');
        if (!missions || !scroller) return;
        const top = missions.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
        scroller.scrollTop = Math.max(0, top - 8);
      });
      await page.waitForTimeout(150);
      const season = await page.evaluate(() => {
        const root = document.getElementById('season-missions');
        const text = root ? root.innerText.replace(/\s+/g, ' ').trim() : '';
        const enSelectors = [
          '.season-missions__title-en',
          '#season-missions-badge-en',
          '#season-missions-desc-en',
          '#season-missions-grace-badge-en',
          '#season-missions-grace-desc-en',
          '#season-mission-grace-claim-en',
          '#season-missions-earned-en',
          '#season-missions-badge-state-en',
          '#season-mission-claim-en',
          '.season-mission-row__label-en',
          '.season-mission-row__done-en',
        ];
        const enShown = enSelectors.flatMap((sel) =>
          [...document.querySelectorAll(sel)]
            .filter((el) => {
              const cs = getComputedStyle(el);
              const r = el.getBoundingClientRect();
              return cs.display !== 'none' && r.width > 0 && r.height > 0;
            })
            .map((el) => sel),
        );
        const rowLabels = [...document.querySelectorAll('#season-missions-list .season-mission-row__label')].map((el) =>
          el.innerText.replace(/\s+/g, ' ').trim(),
        );
        const r = root ? root.getBoundingClientRect() : null;
        return {
          text,
          enShown,
          rowLabels,
          titleHidden: getComputedStyle(document.getElementById('season-missions-title-en')).display === 'none',
          rect: r ? { top: r.top, bottom: r.bottom, h: r.height } : null,
          vh: innerHeight,
        };
      });
      eq(season.titleHidden, true, 'Season missions: English title is hidden in zh');
      eq(season.enShown.length, 0, `Season missions: no English mission line is visible (${season.enShown.join(', ')})`);
      for (const line of [
        'Season missions',
        'First Light Badge',
        'Earned by finishing',
        'Earn 100 SPARKS',
        'Clear 10 levels',
        'Earn 30 stars',
        'Reach tier 6',
        'Claim badge',
        'Completed',
      ]) {
        ok(!season.text.includes(line), `Season missions: visible text excludes "${line}"`);
      }
      for (const line of ['赛季任务', '霓虹初光徽章', '完成第 1 赛季全部任务获得', '本赛季获得 100 火花', '本赛季通关 10 个关卡', '本赛季获得 30 颗星', '本赛季达到第 6 档', '领取徽章']) {
        ok(season.text.includes(line), `Season missions: visible text includes "${line}"`);
      }
      eq(season.rowLabels.length, 4, 'Season missions: four mission rows render');
      for (const label of season.rowLabels) {
        ok(/[\u4e00-\u9fff]/.test(label), `Season missions: row label is Chinese only (${label})`);
        ok(!/SPARKS|season|levels|stars|tier/i.test(label), `Season missions: row label has no English (${label})`);
      }
      ok(season.rect && season.rect.h > 120 && season.rect.h < 640, `Season missions: card is in view (${JSON.stringify(season.rect)})`);
      await page.screenshot({ path: shot('360x640-season-missions.png') });
      console.log(`PASS Season missions zh: 4 Chinese rows, no English (${season.rect?.h.toFixed(1)} px card)`);

      await page.locator('#btn-season-close').click();
      await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'menu', { timeout: 8000 });

      // Change name dialog: Chinese only.
      await page.locator('#btn-board').click();
      await page.waitForFunction(() => document.getElementById('screen-board')?.classList.contains('show'), { timeout: 6000 });
      await page.waitForFunction(() => document.querySelectorAll('#board-list .board-row').length === 5, { timeout: 6000 });
      await page.waitForTimeout(150);
      await page.locator('#btn-board-rename').click();
      await page.locator('#name-dialog').waitFor({ state: 'visible' });
      await page.waitForTimeout(150);
      const nameDialog = await page.evaluate(() => {
        const root = document.getElementById('name-dialog');
        const text = root.innerText.replace(/\s+/g, ' ').trim();
        const visibleEn = [...root.querySelectorAll('.i18n-en, .ugc-en')].filter((el) => {
          const cs = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return cs.display !== 'none' && r.width > 0 && r.height > 0;
        }).length;
        const title = document.getElementById('name-dialog-title').innerText.replace(/\s+/g, ' ').trim();
        const hint = document.getElementById('name-dialog-hint').innerText.replace(/\s+/g, ' ').trim();
        const preview = document.getElementById('name-dialog-preview').innerText.replace(/\s+/g, ' ').trim();
        const save = document.getElementById('btn-name-save').innerText.replace(/\s+/g, ' ').trim();
        const cancel = document.getElementById('btn-name-cancel').innerText.replace(/\s+/g, ' ').trim();
        const r = root.querySelector('.name-dialog').getBoundingClientRect();
        return { text, visibleEn, title, hint, preview, save, cancel, rect: { top: r.top, bottom: r.bottom } };
      });
      eq(nameDialog.visibleEn, 0, 'Change name dialog: no visible English span');
      eq(nameDialog.title, '修改昵称', 'Change name dialog: title is Chinese');
      eq(nameDialog.hint, '昵称会显示在排行榜上，最多 12 个字符。', 'Change name dialog: hint is Chinese only');
      eq(nameDialog.preview, '显示为：LiveQA616', 'Change name dialog: preview is Chinese only');
      eq(nameDialog.save, '保存', 'Change name dialog: Save is Chinese');
      eq(nameDialog.cancel, '取消', 'Change name dialog: Cancel is Chinese');
      for (const line of ['Change name', 'Shown on the leaderboard', 'Shown as', 'Save', 'Cancel']) {
        ok(!nameDialog.text.includes(line), `Change name dialog: visible text excludes "${line}"`);
      }
      ok(nameDialog.rect.top >= 0 && nameDialog.rect.bottom <= 640, `Change name dialog: fits viewport (${JSON.stringify(nameDialog.rect)})`);
      await page.screenshot({ path: shot('360x640-name-menu.png') });
      console.log(`PASS Change name dialog zh: title=${nameDialog.title} preview=${nameDialog.preview}`);
      await page.locator('#btn-name-cancel').click();
      await page.waitForFunction(() => document.getElementById('name-dialog')?.hidden === true, { timeout: 4000 });

      // Name options sheet (three dots): Chinese only.
      await page.locator('#board-list .board-row .row-menu-btn').first().click();
      await page.locator('#name-menu').waitFor({ state: 'visible' });
      await page.waitForTimeout(100);
      const nameMenu = await page.evaluate(() => {
        const root = document.getElementById('name-menu');
        const text = root.innerText.replace(/\s+/g, ' ').trim();
        const visibleEn = [...root.querySelectorAll('.i18n-en')].filter((el) => {
          const cs = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return cs.display !== 'none' && r.width > 0 && r.height > 0;
        }).length;
        return { text, visibleEn };
      });
      eq(nameMenu.visibleEn, 0, 'Name options sheet: no visible English span');
      for (const line of ['Name options', 'Report', 'Block', 'Cancel']) {
        ok(!nameMenu.text.includes(line), `Name options sheet: visible text excludes "${line}"`);
      }
      for (const line of ['昵称选项', '举报', '屏蔽', '取消']) {
        ok(nameMenu.text.includes(line), `Name options sheet: visible text includes "${line}"`);
      }
      await page.locator('#btn-name-menu-cancel').click();
      await page.waitForFunction(() => document.getElementById('name-menu')?.hidden === true, { timeout: 4000 });

      // Leaderboard footer: fully inside the card and viewport.
      const board = await page.evaluate(() => {
        const R = (el) => {
          const r = el.getBoundingClientRect();
          return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1) };
        };
        const card = document.querySelector('#screen-board .card');
        const foot = document.querySelector('.board-foot');
        const who = document.querySelector('.board-who');
        const namePublic = document.getElementById('board-name-public');
        const me = document.getElementById('board-me');
        const list = document.getElementById('board-list');
        return {
          vw: innerWidth,
          vh: innerHeight,
          docSW: document.documentElement.scrollWidth,
          card: R(card),
          cardScroll: card.scrollHeight - card.clientHeight,
          foot: R(foot),
          me: R(me),
          who: R(who),
          namePublic: R(namePublic),
          footText: foot.innerText.replace(/\s+/g, ' ').trim(),
          footVisible: getComputedStyle(foot).display !== 'none' && foot.getBoundingClientRect().height > 0,
          listBottom: R(list).bottom,
        };
      });
      ok(board.footVisible && board.foot.h > 0, 'Leaderboard footer: renders');
      ok(board.foot.y >= board.card.y - 0.5, `Leaderboard footer: starts inside card (${board.foot.y} >= ${board.card.y})`);
      ok(
        board.foot.bottom <= board.card.bottom + 0.5,
        `Leaderboard footer: bottom ${board.foot.bottom} stays inside card bottom ${board.card.bottom}`,
      );
      ok(board.foot.bottom <= board.vh + 0.5, `Leaderboard footer: bottom ${board.foot.bottom} stays inside viewport ${board.vh}`);
      ok(board.card.bottom <= board.vh + 0.5 && board.card.y >= -0.5, 'Leaderboard card: stays inside viewport');
      ok(board.cardScroll <= 1, `Leaderboard card: no clipped content (${board.cardScroll}px)`);
      ok(board.docSW <= board.vw + 1, `Leaderboard: no horizontal overflow (${board.docSW})`);
      ok(board.namePublic.bottom <= board.foot.bottom + 0.5, 'Leaderboard footer: public-name line is inside footer');
      ok(board.footText.includes('你的最佳') && board.footText.includes('当前玩家'), 'Leaderboard footer: Chinese copy shows');
      await page.screenshot({ path: shot('360x640-leaderboard-footer.png') });
      console.log(
        `PASS Leaderboard footer zh: foot ${board.foot.y}-${board.foot.bottom}, card ${board.card.y}-${board.card.bottom}, scroll ${board.cardScroll}`,
      );
      ok(errors.length === 0, `App zh: no page errors (${errors.join(' | ')})`);
    } finally {
      await context.close();
    }
  }

  // 1b. Home language button shows only the active language code.
  for (const lang of ['en', 'zh']) {
    const context = await browser.newContext({
      viewport: { width: 440, height: 956 },
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true,
      locale: lang === 'zh' ? 'zh-CN' : 'en-US',
    });
    await context.addInitScript(appInit(lang));
    await context.route('**/api/**', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', (err) => errors.push(String(err)));
    try {
      await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45000 });
      await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
        timeout: 15000,
      });
      await page.waitForFunction(() => (document.getElementById('achievement-toasts')?.children.length ?? 0) === 0, {
        timeout: 12000,
      });
      await page.waitForTimeout(500);
      const state = await page.evaluate(() => {
        const btn = document.getElementById('btn-lang');
        const r = btn.getBoundingClientRect();
        const cs = getComputedStyle(btn);
        return {
          htmlLang: document.documentElement.lang,
          screen: document.getElementById('app')?.dataset.state,
          text: btn.textContent,
          inner: btn.innerText.replace(/\s+/g, ' ').trim(),
          visible: cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0,
          rect: { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom },
          vw: innerWidth,
          vh: innerHeight,
          settingsLang: document.getElementById('set-lang-value')?.textContent ?? '',
        };
      });
      const expected = lang === 'zh' ? '中文' : 'EN';
      const expectedSettings = lang === 'zh' ? '简体中文' : 'English';
      const scope = `Home language button ${lang}`;
      eq(state.screen, 'menu', `${scope}: Home is open`);
      eq(state.htmlLang, lang === 'zh' ? 'zh-CN' : 'en', `${scope}: html lang is set`);
      eq(state.text, expected, `${scope}: button text is only the active code`);
      eq(state.inner, expected, `${scope}: visible button text is only the active code`);
      ok(!state.text.includes('/'), `${scope}: button has no slash`);
      eq(state.settingsLang, expectedSettings, `${scope}: Settings row keeps the full language choice`);
      ok(state.visible, `${scope}: button is visible`);
      ok(
        state.rect.x >= 0 && state.rect.y >= 0 && state.rect.right <= state.vw + 0.5 && state.rect.bottom <= state.vh + 0.5,
        `${scope}: button fits inside viewport`,
      );
      const file = shot(`1320x2868-home-${lang}.png`);
      const png = await page.screenshot({ path: file });
      eq(png.readUInt32BE(16), 1320, `${scope}: screenshot width is 1320`);
      eq(png.readUInt32BE(20), 2868, `${scope}: screenshot height is 2868`);
      ok(errors.length === 0, `${scope}: no page errors (${errors.join(' | ')})`);
      console.log(
        `PASS Home language button ${lang}: "${state.inner}", Settings "${state.settingsLang}", ${path.basename(file)}`,
      );
    } finally {
      await context.close();
    }
  }

  // 2. Static legal pages follow the saved language and the language links.
  const PAGES = [
    {
      path: '/support.html',
      enTitle: 'NEON DODGE — Support',
      zhTitle: 'NEON DODGE — 支持',
      enH1: 'NEON DODGE Support',
      zhH1: 'NEON DODGE 支持',
      enMarker: 'What the game is',
      zhMarker: '游戏简介',
      enAbsent: '游戏简介',
      zhAbsent: 'What the game is',
    },
    {
      path: '/privacy.html',
      enTitle: 'NEON DODGE — Privacy Policy',
      zhTitle: 'NEON DODGE — 隐私政策',
      enH1: 'Privacy Policy',
      zhH1: '隐私政策',
      enMarker: 'No accounts',
      zhMarker: '没有账号',
      enAbsent: '没有账号',
      zhAbsent: 'No accounts',
    },
    {
      path: '/terms.html',
      enTitle: 'NEON DODGE — Terms of Service & Children’s Note',
      zhTitle: 'NEON DODGE — 服务条款与儿童须知',
      enH1: 'Terms of Service & Children’s Note',
      zhH1: '服务条款与儿童须知',
      enMarker: 'Acceptance of these Terms',
      zhMarker: '接受本条款',
      enAbsent: '接受本条款',
      zhAbsent: 'Acceptance of these Terms',
    },
  ];

  async function staticPage(lang) {
    const context = await browser.newContext({
      viewport: { width: 360, height: 640 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 1,
    });
    await context.addInitScript((value) => {
      try { localStorage.setItem('nd.lang', value); } catch (e) {}
    }, lang);
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', (err) => errors.push(String(err)));
    return { context, page, errors };
  }

  async function readStatic(page) {
    return page.evaluate(() => {
      const visible = (el) => {
        if (!el) return false;
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0;
      };
      const en = document.getElementById('en');
      const zh = document.getElementById('zh-hans');
      const h1 = document.querySelector('header h1');
      const bodyText = document.body.innerText;
      return {
        htmlLang: document.documentElement.lang,
        title: document.title,
        h1: h1 ? h1.innerText.replace(/\s+/g, ' ').trim() : '',
        enVisible: visible(en),
        zhVisible: visible(zh),
        enHidden: !!en?.hidden,
        zhHidden: !!zh?.hidden,
        enText: en ? en.innerText.replace(/\s+/g, ' ').trim() : '',
        zhText: zh ? zh.innerText.replace(/\s+/g, ' ').trim() : '',
        bodyText,
        braces: [...bodyText.matchAll(/\{\{|\}\}/g)].map((m) => m[0]),
        brackets: [...bodyText.matchAll(/\[[^\[\]]*\]/g)].map((m) => m[0]),
        docSW: document.documentElement.scrollWidth,
        vw: innerWidth,
      };
    });
  }

  // Saved zh: each page serves Chinese only, switches to English and back.
  {
    const { context, page, errors } = await staticPage('zh');
    try {
      for (const item of PAGES) {
        const scope = `${item.path} saved zh`;
        await page.goto(base + item.path, { waitUntil: 'domcontentloaded', timeout: 45000 });
        await page.waitForTimeout(80);
        let snap = await readStatic(page);
        eq(snap.htmlLang, 'zh-Hans', `${scope}: html lang is zh-Hans`);
        eq(snap.title, item.zhTitle, `${scope}: title is Chinese`);
        eq(snap.h1, item.zhH1, `${scope}: heading is Chinese only`);
        eq(snap.zhVisible, true, `${scope}: Chinese article shows`);
        eq(snap.enVisible, false, `${scope}: English article is hidden`);
        eq(snap.enHidden, true, `${scope}: English article has the hidden attribute`);
        ok(snap.zhText.includes(item.zhMarker), `${scope}: Chinese text includes ${item.zhMarker}`);
        ok(!snap.bodyText.includes(item.zhAbsent), `${scope}: visible text excludes ${item.zhAbsent}`);
        eq(snap.braces.length, 0, `${scope}: no raw placeholders`);
        eq(snap.brackets.length, 0, `${scope}: no bracket placeholders`);
        ok(snap.docSW <= snap.vw + 1, `${scope}: no horizontal overflow (${snap.docSW})`);
        ok(!snap.bodyText.includes('{{CONTACT_EMAIL}}') && !snap.bodyText.includes('{{GOVERNING_LAW}}'), `${scope}: legal tokens are resolved`);

        if (item.path === '/privacy.html') {
          await page.screenshot({ path: shot('360x640-privacy-zh.png') });
        }

        await page.locator('.lang-nav a[href="#en"]').click();
        await page.waitForFunction(() => document.documentElement.lang === 'en', { timeout: 3000 });
        snap = await readStatic(page);
        const enScope = `${item.path} switch to en`;
        eq(await page.evaluate(() => location.hash), '#en', `${enScope}: hash changes to #en`);
        eq(snap.htmlLang, 'en', `${enScope}: html lang is en`);
        eq(snap.title, item.enTitle, `${enScope}: title is English`);
        eq(snap.h1, item.enH1, `${enScope}: heading is English only`);
        eq(snap.enVisible, true, `${enScope}: English article shows`);
        eq(snap.zhVisible, false, `${enScope}: Chinese article is hidden`);
        eq(snap.zhHidden, true, `${enScope}: Chinese article has the hidden attribute`);
        ok(snap.enText.includes(item.enMarker), `${enScope}: English text includes ${item.enMarker}`);
        ok(!snap.bodyText.includes(item.enAbsent), `${enScope}: visible text excludes ${item.enAbsent}`);

        await page.locator('.lang-nav a[href="#zh-hans"]').click();
        await page.waitForFunction(() => document.documentElement.lang === 'zh-Hans', { timeout: 3000 });
        snap = await readStatic(page);
        const backScope = `${item.path} switch back to zh`;
        eq(await page.evaluate(() => location.hash), '#zh-hans', `${backScope}: hash changes to #zh-hans`);
        eq(snap.title, item.zhTitle, `${backScope}: title returns to Chinese`);
        eq(snap.zhVisible, true, `${backScope}: Chinese article shows again`);
        eq(snap.enVisible, false, `${backScope}: English article hides again`);
        ok(!snap.bodyText.includes(item.zhAbsent), `${backScope}: visible text excludes ${item.zhAbsent}`);
        console.log(`PASS Static ${item.path} saved zh -> en -> zh`);
      }
      ok(errors.length === 0, `Static zh session: no page errors (${errors.join(' | ')})`);
    } finally {
      await context.close();
    }
  }

  // Saved en: each page serves English only.
  {
    const { context, page, errors } = await staticPage('en');
    try {
      for (const item of PAGES) {
        const scope = `${item.path} saved en`;
        await page.goto(base + item.path, { waitUntil: 'domcontentloaded', timeout: 45000 });
        await page.waitForTimeout(80);
        const snap = await readStatic(page);
        eq(snap.htmlLang, 'en', `${scope}: html lang is en`);
        eq(snap.title, item.enTitle, `${scope}: title is English`);
        eq(snap.h1, item.enH1, `${scope}: heading is English only`);
        eq(snap.enVisible, true, `${scope}: English article shows`);
        eq(snap.zhVisible, false, `${scope}: Chinese article is hidden`);
        eq(snap.zhHidden, true, `${scope}: Chinese article has the hidden attribute`);
        ok(snap.enText.includes(item.enMarker), `${scope}: English text includes ${item.enMarker}`);
        ok(!snap.bodyText.includes(item.enAbsent), `${scope}: visible text excludes ${item.enAbsent}`);
        console.log(`PASS Static ${item.path} saved en`);
      }
      ok(errors.length === 0, `Static en session: no page errors (${errors.join(' | ')})`);
    } finally {
      await context.close();
    }
  }

  console.log(`\nZH RELEASE FIXES BROWSER TEST: PASS (${checks} assertions)`);
  console.log(`Screenshots: ${SHOT_DIR}`);
} finally {
  await browser.close();
  vite.kill('SIGTERM');
}
