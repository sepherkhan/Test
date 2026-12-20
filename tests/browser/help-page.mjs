#!/usr/bin/env node
/**
 * Browser check for Pass F item 10 HELP PAGE at 343 px and 1024 px, EN + zh-Hans,
 * Small and Large text. Starts a local Vite dev server (?debug) and checks the
 * exact 11 topics, index anchor scroll, fixed Close, Back/Escape, no network or
 * save writes, and Calm/Reduce Motion open animation.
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-help-page.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-help-page');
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

const PORT = Number(process.env.HELP_PORT || 3220);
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

const NOW = Date.UTC(2026, 11, 18, 10, 0, 0);
const SEED = {
  v: 3,
  best: 18420,
  sparks: 3380,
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

function initScript(lang, savePatch) {
  const save = { ...SEED, ...(savePatch || {}) };
  return `(() => { try {
    localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
    const s = ${JSON.stringify(save)};
    localStorage.setItem('neonDodge.save', JSON.stringify(s));
    localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
    localStorage.removeItem('neonDodge.leaderboard');
    localStorage.removeItem('neonDodge.blockedNames');
    localStorage.setItem('nd.newsSeen', 'passD-1');
  } catch (e) {} })();`;
}

const EXPECTED = {
  en: {
    heading: 'Help',
    indexHeading: 'Topics',
    index: [
      'Basics',
      'Controls',
      'Pause',
      'Calm Play',
      'Reduce Motion',
      'Crates and SPARKS',
      'Daily and Weekly',
      'Duel',
      'Save and Backup',
      'Support',
      'Names and Reports',
    ],
    titles: [
      'Basics',
      'Controls',
      'Pause',
      'Calm Play',
      'Reduce Motion',
      'Crates and SPARKS',
      'Daily and Weekly',
      'Duel',
      'Save and Backup',
      'Support',
      'Names and Reports',
    ],
    bodies: [
      'NEON DODGE is a free browser arcade dodger. You move a cyan orb at the bottom. Avoid hazards, collect gold stars and pickups, and survive to score. Play 100 campaign levels with bosses at L15, L30, L45, L60, and L75, or play Infinite mode. Typed leaderboard names are user content; you can report or block any name.',
      'Drag on the field to move, or use the pads on the left and right. On a keyboard, use the left and right arrow keys.',
      'Tap Pause to stop the run at any time. Resume continues the same run. In campaign and Infinite mode, Restart resets the current run and its score.',
      'Calm Play turns off shake, flashes, pulses, particles, and moving backgrounds. Feedback stays steady and clear. You can turn it on or off in Settings.',
      'Reduce Motion follows your device setting. When it is on, the game reduces motion, and this setting wins over others. Calm Play and Reduce Motion can be used together.',
      'SPARKS come from runs, quests, daily and weekly goals, the 7-day login track, crate milestones, and season tiers. One crate open costs 50 SPARKS; 10 opens cost 500. Odds show before you open. There are 41 crates and 410 skins; duplicates refund 5, 10, 20, 40, or 50 SPARKS by rarity. There are no real-money purchases, no ads, and no login.',
      'Daily quests, the Daily Challenge, and the 7-day login track reset each day at 00:00 UTC+8. The weekly goal resets every Monday at 00:00 UTC+8. Season 1 runs from 2027-01-05 to 2027-02-02 UTC+8, with 6 tiers and up to 900 SPARKS.',
      'Duel is a 1v1 match. A friend room uses a 4-character code; the room owner starts the match. Quick Match pairs you with a labeled Computer opponent when no player is found. Duel does not give SPARKS. A Duel room stays open for 30 minutes. After about 10 seconds, a computer player button appears. The room closes 45 seconds after a match ends.',
      'Your save is stored in this browser on this device. Use Export and Import in Settings to move your save with a backup code. A backup code contains your progress, so keep it private. Export a backup before you clear browser data.',
      'Open the Support page from Settings for common problems and how to send a bug report.',
      'If a name gets 5 reports on 5 different days, the name is hidden from the leaderboard. Scores are kept.',
    ],
  },
  zh: {
    heading: '帮助',
    indexHeading: '目录',
    index: ['基础玩法', '操作', '暂停', '平静模式', '减少动态效果', '宝箱与火花', '每日与每周', '好友对战', '存档与备份', '支持', '名字与举报'],
    titles: ['基础玩法', '操作', '暂停', '平静模式', '减少动态效果', '宝箱与火花', '每日与每周', '好友对战', '存档与备份', '支持', '名字与举报'],
    bodies: [
      '这是免费的网页街机躲避游戏。你控制底部的青色光球，避开障碍，收集金星和道具，存活得分。游戏有 100 个关卡，首领在 L15、L30、L45、L60、L75，另有无限模式。排行榜上的名字由玩家输入，你可以举报或屏蔽任何名字。',
      '在场上拖动来移动，或使用左右两侧的按键。使用键盘时，用左右方向键移动。',
      '点“暂停”可随时停止本局。点“继续”回到原来的进度。在关卡和无限模式中，“重新开始”会重置本局及本局分数。',
      '平静模式会关闭震动、闪光、脉冲、粒子和移动背景。反馈保持稳定清楚。你可以在设置中开启或关闭。',
      '减少动态效果跟随设备设置。开启后，游戏会减少动态效果，并优先于其他设置。平静模式和减少动态效果可以同时使用。',
      '火花来自游玩、任务、每日和每周目标、7 日登录、宝箱里程碑和赛季奖励。开启 1 个宝箱需 50 火花，十连开需 500 火花，概率会在开启前显示。游戏有 41 个宝箱和 410 款皮肤；重复皮肤按稀有度返还 5、10、20、40 或 50 火花。游戏没有真实付费、没有广告，也不需要登录。',
       '每日任务、每日挑战和 7 日登录在 UTC+8 每天 0 点刷新。每周目标在 UTC+8 每周一 0 点刷新。第 1 赛季时间为 2027-01-05 至 2027-02-02（UTC+8），共 6 档，最多 900 火花。',
       '好友对战是 1 对 1 比赛。好友房间使用 4 位房间代码，由房主开始比赛。快速匹配找不到玩家时，会与标注为电脑玩家的对手比赛。好友对战不发火花。好友对战房间会保持开放 30 分钟。大约 10 秒后，会出现电脑玩家按钮。房间会在对战结束 45 秒后关闭。',
      '存档保存在本设备此浏览器中。你可以在设置中使用“导出”和“导入”，用备份码转移存档。备份码包含你的进度，请妥善保管。清除浏览器数据前，请先导出备份。',
      '请从设置中打开“支持”页面，查看常见问题的处理办法以及如何发送问题报告。',
      '如果一个名字在 5 个不同的日子里收到 5 次举报，这个名字就会被隐藏，不再显示在排行榜上。成绩会保留。',
    ],
  },
};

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

async function openApp(browser, { width, height, lang, savePatch = {}, reducedMotion = null }) {
  const isMobile = width < 600;
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile,
    hasTouch: isMobile,
    deviceScaleFactor: 1,
  });
  await context.addInitScript(initScript(lang, savePatch));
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
  return { context, page, errors };
}

async function openSettings(page) {
  if ((await page.evaluate(() => window.__neonDodge.debugState().screen)) !== 'settings') {
    await page.locator('#btn-settings').click();
  }
  await page.waitForFunction(
    () => window.__neonDodge.debugState().screen === 'settings' && document.getElementById('screen-settings')?.classList.contains('show'),
    { timeout: 8_000 },
  );
  // Let the Settings card open animation settle before measuring touch targets.
  await page.waitForTimeout(450);
}

function storageSnapshotScript() {
  return `(() => {
    const out = {};
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key) out[key] = localStorage.getItem(key);
    }
    return JSON.stringify(out);
  })()`;
}

async function installSpies(page) {
  await page.evaluate(() => {
    window.__helpWrites = 0;
    const origSet = Storage.prototype.setItem;
    Storage.prototype.setItem = function (...args) {
      window.__helpWrites += 1;
      return origSet.apply(this, args);
    };
    window.__helpSounds = 0;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC && AC.prototype) {
      for (const fn of ['createOscillator', 'createBufferSource']) {
        const orig = AC.prototype[fn];
        if (typeof orig === 'function') {
          AC.prototype[fn] = function (...args) {
            window.__helpSounds += 1;
            return orig.apply(this, args);
          };
        }
      }
    }
    const origPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...args) {
      window.__helpSounds += 1;
      return origPlay.apply(this, args);
    };
  });
}

async function inspectHelp(page, lang) {
  return page.evaluate((lang) => {
    const visibleText = (el) => {
      if (!el) return '';
      const spans = Array.from(el.querySelectorAll('span'));
      const source =
        el.classList.contains('help-card') || el.classList.contains('help-index__link')
          ? spans
          : spans.length
            ? spans
            : [el];
      return source
        .filter((span) => getComputedStyle(span).display !== 'none')
        .map((span) => span.textContent.trim())
        .join(' ');
    };
    const rect = (el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
    };
    const sheet = document.getElementById('help-sheet');
    const scroll = document.getElementById('help-scroll');
    const content = sheet.querySelector('.help-sheet__content');
    const footer = sheet.querySelector('.help-footer');
    const close = document.getElementById('btn-help-close');
    const row = document.getElementById('btn-help');
    const title = document.getElementById('help-title');
    const indexTitle = document.getElementById('help-index-title');
    const indexLinks = Array.from(sheet.querySelectorAll('.help-index__link'));
    const cards = Array.from(sheet.querySelectorAll('.help-card'));
    const scs = getComputedStyle(sheet);
    const scrollCs = getComputedStyle(scroll);
    const closeCs = getComputedStyle(close);
    const firstTitle = cards[0]?.querySelector('.help-question');
    const firstBody = cards[0]?.querySelector('.help-answer');
    const firstCard = cards[0];
    const titleCs = firstTitle ? getComputedStyle(firstTitle) : null;
    const bodyCs = firstBody ? getComputedStyle(firstBody) : null;
    const cardCs = firstCard ? getComputedStyle(firstCard) : null;
    const listCs = getComputedStyle(document.getElementById('help-list'));
    const colors = Array.from(sheet.querySelectorAll('*'))
      .map((el) => getComputedStyle(el).color)
      .filter(Boolean);
    const bgColors = Array.from(sheet.querySelectorAll('*'))
      .map((el) => getComputedStyle(el).backgroundColor)
      .filter((c) => c && c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent');
    const redLike = (value) => {
      const m = value.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      if (!m) return false;
      const [r, g, b] = [Number(m[1]), Number(m[2]), Number(m[3])];
      return r > 190 && g < 120 && b < 120;
    };
    return {
      lang,
      htmlLang: document.documentElement.lang,
      vw: innerWidth,
      vh: innerHeight,
      docSW: document.documentElement.scrollWidth,
      screen: window.__neonDodge.debugState().screen,
      appCalm: document.getElementById('app')?.dataset.calm,
      appReduce: document.getElementById('app')?.dataset.reduceMotion,
      row: rect(row),
      rowDisplay: getComputedStyle(row).display,
      sheetHidden: sheet.hidden,
      sheetOpen: sheet.classList.contains('is-open'),
      sheet: { ...rect(sheet), animationName: scs.animationName, animationDuration: scs.animationDuration },
      scroll: {
        ...rect(scroll),
        scrollTop: scroll.scrollTop,
        scrollHeight: scroll.scrollHeight,
        clientHeight: scroll.clientHeight,
        scrollWidth: scroll.scrollWidth,
        clientWidth: scroll.clientWidth,
        scrollBehavior: scrollCs.scrollBehavior,
        overflowY: scrollCs.overflowY,
        snap: scrollCs.scrollSnapType,
      },
      content: rect(content),
      footer: rect(footer),
      close: {
        ...rect(close),
        text: visibleText(close),
        fontSize: closeCs.fontSize,
        overflowY: close.scrollHeight > close.clientHeight + 1,
      },
      title: { text: visibleText(title), ...(title ? rect(title) : {}) },
      indexTitle: { text: visibleText(indexTitle), fontSize: getComputedStyle(indexTitle).fontSize },
      indexTexts: indexLinks.map((a) => visibleText(a)),
      indexHrefs: indexLinks.map((a) => a.getAttribute('href')),
      cardCount: cards.length,
      cardIds: cards.map((c) => c.id),
      titles: cards.map((c) => visibleText(c.querySelector('.help-question'))),
      bodies: cards.map((c) => visibleText(c.querySelector('.help-answer'))),
      titleStyle: titleCs
        ? {
            fontSize: titleCs.fontSize,
            fontWeight: titleCs.fontWeight,
            color: titleCs.color,
            fontStyle: titleCs.fontStyle,
            textAlign: titleCs.textAlign,
          }
        : null,
      bodyStyle: bodyCs
        ? {
            fontSize: bodyCs.fontSize,
            color: bodyCs.color,
            fontStyle: bodyCs.fontStyle,
            textAlign: bodyCs.textAlign,
          }
        : null,
      cardStyle: cardCs
        ? {
            background: cardCs.backgroundColor,
            borderColor: cardCs.borderTopColor,
            borderWidth: cardCs.borderTopWidth,
            padding: cardCs.padding,
          }
        : null,
      listGap: listCs.rowGap,
      cardsVisible: cards.every((c) => {
        const r = c.getBoundingClientRect();
        return getComputedStyle(c).display !== 'none' && r.height > 0 && r.width > 0;
      }),
      cardOverflow: cards.map((c) => c.scrollWidth > c.clientWidth + 1),
      cardTextOverflow: cards.map((c) => {
        const cr = c.getBoundingClientRect();
        return Array.from(c.querySelectorAll('.help-question, .help-answer')).some((el) => {
          const r = el.getBoundingClientRect();
          return el.scrollWidth > el.clientWidth + 1 || r.right > cr.right + 1 || r.left < cr.left - 1;
        });
      }),
      maxOverflowX: Math.max(
        document.documentElement.scrollWidth - innerWidth,
        scroll.scrollWidth - scroll.clientWidth,
        ...cards.map((c) => c.scrollWidth - c.clientWidth),
      ),
      redFound: [...colors, ...bgColors].some(redLike),
      allFontStyles: [titleCs?.fontStyle, bodyCs?.fontStyle].filter(Boolean),
    };
  }, lang);
}

async function scrollHelp(page, top) {
  await page.locator('#help-scroll').evaluate((el, value) => {
    el.scrollTop = value;
  }, top);
  await page.waitForTimeout(40);
}

async function clickIndexLink(page, index) {
  await page.locator('.help-index__link').nth(index).click();
  await page.waitForTimeout(80);
}

async function closeHelpWithButton(page) {
  await page.locator('#btn-help-close').click();
  await page.waitForFunction(() => document.getElementById('help-sheet')?.hidden === true, { timeout: 4_000 });
}

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });

try {
  for (const width of [343, 1024]) {
    for (const lang of ['en', 'zh']) {
      const height = width === 343 ? 740 : 768;
      const expected = EXPECTED[lang];
      const { context, page, errors } = await openApp(browser, { width, height, lang });
      try {
        await openSettings(page);
        await installSpies(page);
        const rowSnap = await page.evaluate(() => {
          const row = document.getElementById('btn-help');
          const r = row.getBoundingClientRect();
          return {
            width: r.width,
            height: r.height,
            display: getComputedStyle(row).display,
            text: row.textContent.trim(),
          };
        });
        ok(rowSnap.display !== 'none' && rowSnap.height >= 47.5, `${lang} ${width}: Help row is visible and at least 48 px tall (${rowSnap.height})`);
        ok(rowSnap.width > 0, `${lang} ${width}: Help row has width (${rowSnap.width})`);

        const requests = [];
        page.on('request', (req) => requests.push(req.url()));
        const beforeStorage = await page.evaluate(storageSnapshotScript());

        // --- Small text, EN/zh: content, layout, index jump, no network/save/sound ---
        await page.locator('#btn-help').click();
        await page.waitForFunction(() => {
          const sheet = document.getElementById('help-sheet');
          return sheet && !sheet.hidden && sheet.classList.contains('is-open');
        }, { timeout: 4_000 });
        await page.waitForTimeout(180);

        const snap = await inspectHelp(page, lang);
        eq(snap.title.text, expected.heading, `${lang} ${width}: Help heading`);
        eq(snap.indexTitle.text, expected.indexHeading, `${lang} ${width}: index heading`);
        eq(snap.indexTexts.length, 11, `${lang} ${width}: 11 index links`);
        eq(snap.cardCount, 11, `${lang} ${width}: 11 topic cards`);
        for (let i = 0; i < 11; i++) {
          eq(snap.indexTexts[i], expected.index[i], `${lang} ${width}: index ${i + 1}`);
          eq(snap.indexHrefs[i], `#help-topic-${i + 1}`, `${lang} ${width}: index href ${i + 1}`);
          eq(snap.cardIds[i], `help-topic-${i + 1}`, `${lang} ${width}: topic id ${i + 1}`);
          eq(snap.titles[i], expected.titles[i], `${lang} ${width}: topic ${i + 1} title`);
          eq(snap.bodies[i], expected.bodies[i], `${lang} ${width}: topic ${i + 1} body`);
        }
        ok(snap.cardsVisible, `${lang} ${width}: all 11 cards rendered`);
        eq(snap.titleStyle?.fontSize, '13px', `${lang} ${width}: topic title 13 px`);
        eq(snap.titleStyle?.fontWeight, '700', `${lang} ${width}: topic title bold`);
        eq(snap.titleStyle?.color, 'rgb(53, 242, 255)', `${lang} ${width}: topic title #35F2FF`);
        eq(snap.bodyStyle?.fontSize, '13px', `${lang} ${width}: topic body 13 px`);
        eq(snap.bodyStyle?.color, 'rgb(244, 241, 255)', `${lang} ${width}: topic body #F4F1FF`);
        eq(snap.titleStyle?.fontStyle, 'normal', `${lang} ${width}: title no italics`);
        eq(snap.bodyStyle?.fontStyle, 'normal', `${lang} ${width}: body no italics`);
        eq(snap.titleStyle?.textAlign, 'left', `${lang} ${width}: title left aligned`);
        eq(snap.bodyStyle?.textAlign, 'left', `${lang} ${width}: body left aligned`);
        eq(snap.cardStyle?.background, 'rgb(20, 16, 46)', `${lang} ${width}: card fill #14102E`);
        eq(snap.cardStyle?.borderColor, 'rgb(43, 36, 86)', `${lang} ${width}: card border #2B2456`);
        eq(snap.cardStyle?.borderWidth, '1px', `${lang} ${width}: card border 1 px`);
        eq(snap.cardStyle?.padding, '8px', `${lang} ${width}: card padding 8 px`);
        eq(snap.listGap, '6px', `${lang} ${width}: card gap 6 px`);
        eq(snap.redFound, false, `${lang} ${width}: no red in Help`);
        near(snap.content.width, width === 343 ? 319 : 692, 1, `${lang} ${width}: content width ${width === 343 ? 319 : 692} px`);
        near(snap.content.left + snap.content.width / 2, width / 2, 1, `${lang} ${width}: content centered`);
        near(snap.sheet.width, width, 1, `${lang} ${width}: sheet covers viewport width`);
        near(snap.sheet.height, height, 1, `${lang} ${width}: sheet covers viewport height`);
        near(snap.footer.bottom, height, 1, `${lang} ${width}: footer fixed at bottom`);
        ok(snap.close.top >= 0 && snap.close.bottom <= height + 0.5, `${lang} ${width}: Close button inside viewport`);
        ok(snap.close.height >= 47.5, `${lang} ${width}: Close button at least 48 px tall (${snap.close.height})`);
        ok(snap.close.width >= 47.5, `${lang} ${width}: Close button at least 48 px wide (${snap.close.width})`);
        eq(snap.close.text, lang === 'en' ? 'Close' : '关闭', `${lang} ${width}: Close label`);
        eq(snap.close.overflowY, false, `${lang} ${width}: Close label not clipped`);
        eq(snap.scroll.scrollBehavior, 'auto', `${lang} ${width}: anchor scroll is not animated`);
        eq(snap.scroll.snap, 'none', `${lang} ${width}: no scroll snap`);
        ok(snap.scroll.overflowY === 'auto' || snap.scroll.overflowY === 'scroll', `${lang} ${width}: sheet scroll area scrolls`);
        ok(snap.scroll.scrollHeight > snap.scroll.clientHeight, `${lang} ${width}: all topics overflow the scroll area`);
        eq(snap.sheet.animationDuration, '0.16s', `${lang} ${width}: open fade is 160 ms`);
        ok(
          /^help-sheet-fade/.test(snap.sheet.animationName) || snap.sheet.animationDuration === '0s',
          `${lang} ${width}: normal open animation is the 160 ms fade (${snap.sheet.animationName})`,
        );

        // Scroll with no network, save writes or sound.
        await scrollHelp(page, 240);
        const afterScroll = await inspectHelp(page, lang);
        ok(afterScroll.scroll.scrollTop > 0, `${lang} ${width}: scrolling moves the Help sheet`);
        eq(await page.evaluate(() => window.__helpWrites), 0, `${lang} ${width}: no save writes while opening/scrolling`);

        // Plain anchor jump to a middle topic.
        await scrollHelp(page, 0);
        await clickIndexLink(page, 5);
        const jumped = await inspectHelp(page, lang);
        ok(jumped.scroll.scrollTop > 0, `${lang} ${width}: topic link scrolls the sheet`);
        const target6 = await page.evaluate(() => {
          const scroll = document.getElementById('help-scroll').getBoundingClientRect();
          const card = document.getElementById('help-topic-6').getBoundingClientRect();
          const title = document.querySelector('#help-topic-6 .help-question').getBoundingClientRect();
          return {
            scrollTop: scroll.top,
            scrollBottom: scroll.bottom,
            cardTop: card.top,
            titleTop: title.top,
            titleBottom: title.bottom,
          };
        });
        ok(target6.titleTop >= target6.scrollTop - 1 && target6.titleBottom <= target6.scrollBottom + 1, `${lang} ${width}: topic jump shows the topic title`);
        eq(await page.evaluate(() => window.__helpWrites), 0, `${lang} ${width}: no save writes after anchor jump`);
        eq(requests.length, 0, `${lang} ${width}: no network requests during open/scroll/jump`);

        // Close by button; Close stays reachable and Settings remains.
        await closeHelpWithButton(page);
        eq(await page.evaluate(() => window.__neonDodge.debugState().screen), 'settings', `${lang} ${width}: Close returns to Settings`);
        eq(await page.evaluate(() => window.__helpWrites), 0, `${lang} ${width}: no save writes on Close`);
        eq(await page.evaluate(() => window.__helpSounds), 0, `${lang} ${width}: no sound while using Help`);
        eq(requests.length, 0, `${lang} ${width}: no network requests on Close`);
        eq(await page.evaluate(storageSnapshotScript()), beforeStorage, `${lang} ${width}: localStorage unchanged after Help open/scroll/close`);

        // Back/Escape closes Help only, not Settings.
        await page.locator('#btn-help').click();
        await page.waitForFunction(() => document.getElementById('help-sheet')?.hidden === false, { timeout: 4_000 });
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => document.getElementById('help-sheet')?.hidden === true, { timeout: 4_000 });
        eq(await page.evaluate(() => window.__neonDodge.debugState().screen), 'settings', `${lang} ${width}: Back closes Help first and keeps Settings open`);
        eq(await page.evaluate(() => window.__helpWrites), 0, `${lang} ${width}: no save writes on Back`);
        eq(await page.evaluate(storageSnapshotScript()), beforeStorage, `${lang} ${width}: localStorage unchanged after Back`);

        // --- Large text at 200%+ ---
        const styleTag = await page.addStyleTag({ content: 'html { font-size: 72px !important; }' });
        await page.locator('#btn-help').click();
        await page.waitForFunction(() => document.getElementById('help-sheet')?.hidden === false, { timeout: 4_000 });
        await page.waitForTimeout(120);
        const large = await inspectHelp(page, lang);
        ok(parseFloat(large.titleStyle.fontSize) > 30, `${lang} ${width}: Large text enlarges topic titles (${large.titleStyle.fontSize})`);
        ok(parseFloat(large.bodyStyle.fontSize) > 30, `${lang} ${width}: Large text enlarges topic bodies (${large.bodyStyle.fontSize})`);
        eq(large.cardCount, 11, `${lang} ${width}: Large text keeps all 11 topics`);
        ok(large.cardsVisible, `${lang} ${width}: Large text keeps cards visible`);
        near(large.content.width, width === 343 ? 319 : 692, 1, `${lang} ${width}: Large text keeps content width`);
        ok(large.scroll.scrollHeight > large.scroll.clientHeight, `${lang} ${width}: Large text sheet scrolls`);
        ok(large.maxOverflowX <= 1, `${lang} ${width}: Large text has no horizontal overflow (${large.maxOverflowX})`);
        ok(large.docSW <= width + 1, `${lang} ${width}: Large text page has no horizontal overflow (${large.docSW})`);
        ok(large.cardOverflow.every((v) => !v), `${lang} ${width}: Large text cards wrap inside their box`);
        ok(large.cardTextOverflow.every((v) => !v), `${lang} ${width}: Large text titles and bodies stay inside cards`);
        ok(large.close.top >= -0.5 && large.close.bottom <= height + 0.5, `${lang} ${width}: Large text Close stays inside viewport`);
        ok(large.close.height >= 47.5, `${lang} ${width}: Large text Close stays at least 48 px`);
        ok(large.close.width >= 47.5, `${lang} ${width}: Large text Close stays at least 48 px wide`);
        eq(large.close.overflowY, false, `${lang} ${width}: Large text Close label is not clipped`);
        eq(large.redFound, false, `${lang} ${width}: Large text has no red`);

        // Long zh body wraps and scrolls; topic jump lands on the topic title.
        await scrollHelp(page, 0);
        await clickIndexLink(page, 9);
        const largeJump = await page.evaluate(() => {
          const scrollEl = document.getElementById('help-scroll');
          const scroll = scrollEl.getBoundingClientRect();
          const card = document.getElementById('help-topic-10').getBoundingClientRect();
          const title = document.querySelector('#help-topic-10 .help-question').getBoundingClientRect();
          const body = document.querySelector('#help-topic-10 .help-answer').getBoundingClientRect();
          return {
            scrollOffset: scrollEl.scrollTop,
            scrollTop: scroll.top,
            scrollBottom: scroll.bottom,
            cardTop: card.top,
            cardWidth: card.width,
            titleTop: title.top,
            titleBottom: title.bottom,
            titleWidth: title.width,
            bodyRight: body.right,
            bodyScrollWidth: document.querySelector('#help-topic-10 .help-answer').scrollWidth,
            bodyClientWidth: document.querySelector('#help-topic-10 .help-answer').clientWidth,
          };
        });
        ok(largeJump.scrollOffset > 0, `${lang} ${width}: Large text jump scrolls the sheet`);
        ok(largeJump.titleTop >= largeJump.scrollTop - 1 && largeJump.titleBottom <= largeJump.scrollBottom + 1, `${lang} ${width}: Large text topic jump lands on the topic title`);
        ok(largeJump.titleWidth <= largeJump.cardWidth + 1, `${lang} ${width}: Large text topic title wraps inside the card`);
        ok(largeJump.bodyScrollWidth <= largeJump.bodyClientWidth + 1, `${lang} ${width}: Large text long body wraps without overflow`);
        eq(await page.evaluate(() => window.__helpWrites), 0, `${lang} ${width}: no save writes in Large text`);
        eq(await page.evaluate(() => window.__helpSounds), 0, `${lang} ${width}: no sound in Large text`);
        eq(requests.length, 0, `${lang} ${width}: no network requests in Large text`);

        // Close is always reachable at Large text after scrolling.
        await closeHelpWithButton(page);
        await styleTag.evaluate((node) => node.remove());
        eq(await page.evaluate(() => window.__neonDodge.debugState().screen), 'settings', `${lang} ${width}: Large text Close returns to Settings`);
        ok(errors.length === 0, `${lang} ${width}: no page errors (${errors.join(' | ')})`);
      } finally {
        await context.close();
      }
    }
  }

  // --- Motion: 160 ms fade in Calm Play; Reduce Motion always wins ---
  const motionCases = [
    { name: 'Calm Play', savePatch: { calmPlay: true, calmPlayAt: NOW + 1 }, reducedMotion: null, expectFade: true },
    { name: 'Reduce Motion save', savePatch: { calmPlay: true, reduceMotion: true, reduceMotionAt: NOW + 1 }, reducedMotion: null, expectFade: false },
    { name: 'Reduce Motion system', savePatch: { calmPlay: true, calmPlayAt: NOW + 1 }, reducedMotion: 'reduce', expectFade: false },
  ];
  for (const testCase of motionCases) {
    const { context, page, errors } = await openApp(browser, {
      width: 343,
      height: 740,
      lang: 'en',
      savePatch: testCase.savePatch,
      reducedMotion: testCase.reducedMotion,
    });
    try {
      await openSettings(page);
      await page.locator('#btn-help').click();
      await page.waitForFunction(() => document.getElementById('help-sheet')?.hidden === false, { timeout: 4_000 });
      const motion = await page.evaluate(() => {
        const sheet = document.getElementById('help-sheet');
        const cs = getComputedStyle(sheet);
        const app = document.getElementById('app');
        return {
          animationName: cs.animationName,
          animationDuration: cs.animationDuration,
          transitionDuration: cs.transitionDuration,
          appCalm: app?.dataset.calm,
          appReduce: app?.dataset.reduceMotion,
          appReduceSetting: app?.dataset.reduceMotionSetting,
        };
      });
      if (testCase.expectFade) {
        eq(motion.appCalm, 'true', `${testCase.name}: app Calm Play on`);
        eq(motion.appReduceSetting, 'false', `${testCase.name}: actual Reduce Motion off`);
        ok(/^help-sheet-fade/.test(motion.animationName), `${testCase.name}: Help uses fade animation (${motion.animationName})`);
        eq(motion.animationDuration, '0.16s', `${testCase.name}: fade is 160 ms`);
      } else {
        eq(motion.appReduce, 'true', `${testCase.name}: Reduce Motion wins and is on`);
        eq(motion.appReduceSetting, 'true', `${testCase.name}: actual Reduce Motion marker is on`);
        eq(motion.animationName, 'none', `${testCase.name}: Help open is an instant cut`);
        eq(motion.animationDuration, '0s', `${testCase.name}: animation duration is 0 s`);
        eq(motion.transitionDuration, '0s', `${testCase.name}: transition duration is 0 s`);
      }
      ok(errors.length === 0, `${testCase.name}: no page errors (${errors.join(' | ')})`);
    } finally {
      await context.close();
    }
  }

  console.log(`HELP PAGE browser check: ${checks} assertions passed`);
} finally {
  await browser.close();
  server.kill();
}
