#!/usr/bin/env node
/**
 * Browser check for the support page at 343 px and 1024 px and Large text.
 * Loads /support.html, checks the saved language picks one article, checks the
 * language switch links work, checks the seven headings, and checks no {{ }} or
 * [ ] placeholder text reaches the page.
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-support-page.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-support-page');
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

const PORT = Number(process.env.SUPPORT_PORT || 3221);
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
      const res = await fetch(base + '/support.html', { cache: 'no-store' });
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`vite dev server did not start:\n${serverLog}`);
}
await waitForServer();

const EXPECTED = {
  en: {
    title: 'NEON DODGE — Support',
    h1: 'NEON DODGE Support',
    headings: ['What the game is', 'How to play', 'Game modes', 'Help pages', 'Report a name', 'Contact support', 'Version'],
    text: [
      'NEON DODGE is a free arcade game. Drag your thumb to dodge and survive longer.',
      'It has 100 levels, with bosses at 15, 30, 45, 60 and 75.',
      'It has 41 crates and 410 skins, including 24 Secret skins.',
      'Drag one thumb left and right to move. Stay on the track and avoid what falls from above.',
      'Lasers warn you before they fire. Dodge after the warning.',
      'Portrait only. Works on iPhone and iPad with iOS 16 or later.',
      'Campaign has 100 levels. Endless has no end. Practice slows the pace. Daily Challenge gives one fixed level each day.',
      'Quick Match plays one run against another player. Duel plays one run against a friend with a 4-character room code.',
      'A duel room stays open for 30 minutes. It closes 45 seconds after a match.',
      'The help pages explain play, saves, SPARKS, crates and names.',
      'Use the links below to open a group.',
      'Start playing',
      'Game modes',
      'SPARKS and crates',
      'Progress and saves',
      'Leaderboard and names',
      'Something is wrong',
      'Contact us',
      'On the leaderboard, you can report or block a name. Block hides the name on your device only.',
      'A name hides after reports on 5 different days within 90 days.',
      'Reports are kept for 90 days.',
      'Write to the contact address on this page with your leaderboard name, device model and iOS version.',
      'Tell us what went wrong. We read every message.',
      'There are no accounts, no sign-in and no chat. We cannot look up a save for you.',
      'Version: 1.0.1',
      'Last updated:',
    ],
  },
  zh: {
    title: 'NEON DODGE — 支持',
    h1: 'NEON DODGE 支持',
    headings: ['游戏简介', '怎么玩', '游戏模式', '帮助页面', '举报名称', '联系支持', '版本'],
    text: [
      'NEON DODGE 是一款免费街机游戏。用拇指拖动来躲避，坚持更久。',
      '游戏有 100 个关卡，在 15、30、45、60 和 75 关有首领。',
      '游戏有 41 种宝箱和 410 款皮肤，其中 24 款是隐藏皮肤。',
      '用一根拇指左右拖动来移动。留在轨道上，避开从上方落下的东西。',
      '激光发射前会先发出警告。看到警告后再躲避。',
      '仅支持竖屏。可在 iPhone 和 iPad 上运行，需要 iOS 16 或更高版本。',
      '战役有 100 个关卡。无限模式没有终点。练习模式会放慢节奏。每日挑战每天提供一个固定关卡。',
      '快速匹配让你与另一名玩家进行一局对战。好友对战让你用 4 个字符的房间代码与好友进行一局对战。',
      '对战房间开放 30 分钟。一局对战结束后 45 秒关闭。',
      '帮助页面介绍了玩法、存档、火花、宝箱和名字。',
      '使用下面的链接打开一组页面。',
      '开始玩',
      '游戏模式',
      '火花和宝箱',
      '进度和存档',
      '排行榜和名字',
      '遇到问题',
      '联系我们',
      '在排行榜上，你可以举报或屏蔽一个名字。屏蔽只会在这台设备上隐藏这个名字。',
      '如果一个名字在 90 天内收到 5 个不同日子的举报，这个名字会被隐藏。',
      '举报记录保留 90 天。',
      '请写信至本页上的联系地址，并附上你的排行榜名字、设备型号和 iOS 版本。',
      '告诉我们哪里出了问题。我们会阅读每一条消息。',
      '游戏没有账号、登录和聊天功能。我们无法为你查找存档。',
      '版本：1.0.1',
      '最后更新：',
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

async function readPage(page) {
  return page.evaluate(() => {
    const visible = (el) => {
      const r = el.getBoundingClientRect();
      return getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden' && r.width > 0 && r.height > 0;
    };
    const out = {};
    for (const [key, lang] of [['en', 'en'], ['zh', 'zh-Hans']]) {
      const article = document.querySelector(`article[lang="${lang}"]`);
      out[key] = {
        exists: !!article,
        visible: !!article && visible(article),
        hidden: !!article?.hidden,
        lang: article?.getAttribute('lang') ?? null,
        h2: article ? Array.from(article.querySelectorAll('h2')).map((h) => h.textContent.trim()) : [],
        h3: article ? Array.from(article.querySelectorAll('h3')).map((h) => h.textContent.trim()) : [],
        text: article ? article.textContent.replace(/\s+/g, ' ').trim() : '',
        innerText: article ? article.innerText.replace(/\s+/g, ' ').trim() : '',
      };
    }
    const bodyText = `${document.body.innerText || ''} ${out.en.text} ${out.zh.text}`;
    const braces = [...bodyText.matchAll(/\{\{([^{}]*)\}\}/g)].map((m) => m[0]);
    const brackets = [...bodyText.matchAll(/\[([^\[\]]*)\]/g)].map((m) => m[0]);
    const remainingBraces = bodyText.replace(/\{\{[^{}]*\}\}/g, '').match(/\{\{|\}\}/g) ?? [];
    const remainingBrackets = bodyText.replace(/\[[^\[\]]*\]/g, '').match(/\[|\]/g) ?? [];
    const h1 = document.querySelector('header h1');
    return {
      htmlLang: document.documentElement.lang,
      title: document.title,
      h1Text: h1 ? h1.innerText.replace(/\s+/g, ' ').trim() : '',
      h1Visible: !!h1 && visible(h1),
      langLinks: Array.from(document.querySelectorAll('.lang-nav a')).map((a) => ({
        href: a.getAttribute('href'),
        text: a.textContent.trim(),
        current: a.getAttribute('aria-current'),
      })),
      articles: out,
      braces,
      brackets,
      remainingBraces,
      remainingBrackets,
      docSW: document.documentElement.scrollWidth,
      vw: innerWidth,
      bodyFont: getComputedStyle(document.body).fontFamily,
    };
  });
}

function checkContent(snap, lang, scope) {
  const expected = EXPECTED[lang];
  const article = snap.articles[lang];
  eq(article.h2.length, expected.headings.length, `${scope}: seven section headings`);
  for (let i = 0; i < expected.headings.length; i++) {
    eq(article.h2[i], expected.headings[i], `${scope}: heading ${i + 1}`);
  }
  eq(article.h3.length, 0, `${scope}: no old common-problem subheadings`);
  for (const line of expected.text) {
    ok(article.text.includes(line), `${scope}: text includes ${JSON.stringify(line.slice(0, 40))}`);
  }
  eq(article.text.split('[support email]').length - 1, 0, `${scope}: no support email placeholder`);
  eq(article.text.split('{{GOVERNING_LAW}}').length - 1, 0, `${scope}: no raw governing law token`);
}

function checkSpecific(snap, lang, scope) {
  const expected = EXPECTED[lang];
  const other = lang === 'en' ? 'zh' : 'en';
  eq(snap.htmlLang, lang === 'zh' ? 'zh-Hans' : 'en', `${scope}: html lang follows ${lang}`);
  eq(snap.title, expected.title, `${scope}: title follows ${lang}`);
  eq(snap.h1Text, expected.h1, `${scope}: header title follows ${lang}`);
  ok(snap.articles[lang].visible, `${scope}: ${lang} article renders`);
  eq(snap.articles[other].visible, false, `${scope}: ${other} article is hidden`);
  eq(snap.articles[other].hidden, true, `${scope}: ${other} article has the hidden attribute`);
  eq(snap.langLinks.length, 2, `${scope}: one language switch with two links`);
  eq(snap.langLinks[0].href, '#en', `${scope}: English language link`);
  eq(snap.langLinks[0].text, 'English', `${scope}: English language link text`);
  eq(snap.langLinks[1].href, '#zh-hans', `${scope}: Chinese language link`);
  eq(snap.langLinks[1].text, '简体中文', `${scope}: Chinese language link text`);
  eq(snap.langLinks[lang === 'en' ? 0 : 1].current, 'true', `${scope}: active language link is marked`);
  ok(snap.h1Visible, `${scope}: title header renders`);
}

async function newPage(width, height, savedLang) {
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile: width < 600,
    hasTouch: width < 600,
    deviceScaleFactor: 1,
  });
  if (savedLang) {
    await context.addInitScript((lang) => {
      try { localStorage.setItem('nd.lang', lang); } catch (e) {}
    }, savedLang);
  }
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  return { context, page, errors };
}

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });

try {
  for (const width of [343, 1024]) {
    const height = width === 343 ? 740 : 768;

    // Saved English: English article only, then switch to Chinese with the link.
    {
      const { context, page, errors } = await newPage(width, height, 'en');
      try {
        await page.goto(base + '/support.html', { waitUntil: 'domcontentloaded', timeout: 45_000 });
        let snap = await readPage(page);
        const scope = `${width} saved en`;
        eq(snap.articles.en.exists, true, `${scope}: English article exists`);
        eq(snap.articles.zh.exists, true, `${scope}: Chinese article exists`);
        eq(snap.articles.en.lang, 'en', `${scope}: English lang`);
        eq(snap.articles.zh.lang, 'zh-Hans', `${scope}: Chinese lang`);
        checkSpecific(snap, 'en', scope);
        checkContent(snap, 'en', scope);
        checkContent(snap, 'zh', `${scope} (zh DOM)`);
        eq(snap.braces.length, 0, `${scope}: no raw {{ }} braces`);
        eq(snap.brackets.length, 0, `${scope}: no raw [ ] brackets`);
        eq(snap.remainingBraces.length, 0, `${scope}: no stray {{ }} placeholder types`);
        eq(snap.remainingBrackets.length, 0, `${scope}: no stray [ ] placeholder types`);
        ok(snap.docSW <= width + 1, `${scope}: no horizontal overflow (${snap.docSW})`);
        ok(errors.length === 0, `${scope}: no page errors (${errors.join(' | ')})`);

        await page.locator('.lang-nav a[href="#zh-hans"]').click();
        await page.waitForFunction(() => document.documentElement.lang === 'zh-Hans', { timeout: 3000 });
        snap = await readPage(page);
        const zhScope = `${width} switch to zh`;
        eq(await page.evaluate(() => location.hash), '#zh-hans', `${zhScope}: hash follows the language link`);
        checkSpecific(snap, 'zh', zhScope);
        checkContent(snap, 'zh', zhScope);
        ok(errors.length === 0, `${zhScope}: no page errors (${errors.join(' | ')})`);

        await page.locator('.lang-nav a[href="#en"]').click();
        await page.waitForFunction(() => document.documentElement.lang === 'en', { timeout: 3000 });
        snap = await readPage(page);
        const enScope = `${width} switch back to en`;
        checkSpecific(snap, 'en', enScope);
        ok(errors.length === 0, `${enScope}: no page errors (${errors.join(' | ')})`);
      } finally {
        await context.close();
      }
    }

    // Saved Chinese: Chinese article only without any hash.
    {
      const { context, page, errors } = await newPage(width, height, 'zh');
      try {
        await page.goto(base + '/support.html', { waitUntil: 'domcontentloaded', timeout: 45_000 });
        const snap = await readPage(page);
        const scope = `${width} saved zh`;
        checkSpecific(snap, 'zh', scope);
        checkContent(snap, 'zh', scope);
        eq(snap.braces.length, 0, `${scope}: no raw {{ }} braces`);
        eq(snap.brackets.length, 0, `${scope}: no raw [ ] brackets`);
        ok(snap.docSW <= width + 1, `${scope}: no horizontal overflow (${snap.docSW})`);
        ok(errors.length === 0, `${scope}: no page errors (${errors.join(' | ')})`);

        // Large text: double the root size and check reading is not blocked.
        const styleTag = await page.addStyleTag({ content: 'html { font-size: 32px !important; }' });
        await page.waitForTimeout(50);
        const large = await page.evaluate(() => {
          const p = document.querySelector('article#zh-hans p');
          const r = p.getBoundingClientRect();
          const h2 = document.querySelector('article#zh-hans h2');
          return {
            pHeight: r.height,
            pWidth: r.width,
            pFontSize: getComputedStyle(p).fontSize,
            h2FontSize: getComputedStyle(h2).fontSize,
            docSW: document.documentElement.scrollWidth,
            vw: innerWidth,
            textVisible: r.height > 0 && r.width > 0,
          };
        });
        ok(parseFloat(large.pFontSize) >= 32, `${scope}: Large text enlarges body text (${large.pFontSize})`);
        ok(parseFloat(large.h2FontSize) >= 44, `${scope}: Large text enlarges headings (${large.h2FontSize})`);
        ok(large.textVisible && large.pHeight > 0 && large.pWidth > 0, `${scope}: Large text keeps text visible`);
        ok(large.docSW <= large.vw + 1, `${scope}: Large text has no horizontal overflow (${large.docSW})`);
        await styleTag.evaluate((node) => node.remove());
      } finally {
        await context.close();
      }
    }
  }

  console.log(`SUPPORT PAGE browser check: ${checks} assertions passed`);
} finally {
  await browser.close();
  server.kill();
}
