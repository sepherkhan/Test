#!/usr/bin/env node
/**
 * Browser check for the support page at 343 px and 1024 px and Large text.
 * Loads /support.html, checks both languages render, checks the four headings
 * and the two intended placeholders exist, and checks no other {{ }} or [ ]
 * placeholder types remain.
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
    title: 'NEON DODGE Support',
    headings: ['Common problems', 'How to send a bug report', 'SPARKS and crates', 'For parents'],
    subheadings: [
      'Progress is missing',
      'A bug or a blank screen',
      'A name that should come down',
      'A duel code that will not join',
      'Move progress to a new device',
    ],
    text: [
      'What to do when something in NEON DODGE does not work.',
      'Progress is saved on this device, not on an account. Check that you are on the same device you played on. If it is still missing, send a bug report and tell us the last level you played.',
      'Send a bug report with the name in the subject line. Tell us where you saw the name. Use the support email below.',
      'Email [support email] and tell us:',
      'We cannot promise to restore progress that is not saved on your device.',
      'This page is governed by the law of {{GOVERNING_LAW}}.',
      'Last updated: 2026-12-19.',
    ],
  },
  zh: {
    title: 'NEON DODGE 支持',
    headings: ['常见问题', '如何发送问题报告', '火花与宝箱', '给家长'],
    subheadings: ['进度不见了', '出错或黑屏', '需要撤下的名称', '对战房间码无法加入', '把进度移到新设备'],
    text: [
      '当《霓虹闪避》出现问题时的处理办法。',
      '进度保存在此设备上，不在账号里。请确认你用的是游玩时的同一台设备。如果进度仍然不见，请发送问题报告，并告诉我们你最后玩到的关卡。',
      '请确认两台设备都已联网。请重新点“创建房间”或“输入房间码加入”，并请好友点“复制房间码”把房间码发给你。房间码是 4 位，好友有 30 秒时间接受，对战结束 45 秒后房间关闭，所以请新建一个房间。',
      '请发邮件到 [support email]，并告诉我们：',
      '我们无法承诺恢复未保存在你设备上的进度。',
      '本页受 {{GOVERNING_LAW}} 法律管辖。',
      '最后更新：2026-12-19。',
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

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });

try {
  for (const width of [343, 1024]) {
    const height = width === 343 ? 740 : 768;
    const context = await browser.newContext({
      viewport: { width, height },
      isMobile: width < 600,
      hasTouch: width < 600,
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (err) => errors.push(String(err)));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    try {
      await page.goto(base + '/support.html', { waitUntil: 'domcontentloaded', timeout: 45_000 });

      const snap = await page.evaluate(() => {
        const visible = (el) => {
          const r = el.getBoundingClientRect();
          return getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden' && r.width > 0 && r.height > 0;
        };
        const articleText = (lang) => {
          const el = document.querySelector(`article[lang="${lang}"]`);
          return el ? el.innerText.replace(/\s+/g, ' ').trim() : '';
        };
        const out = {};
        for (const [key, lang] of [['en', 'en'], ['zh', 'zh-Hans']]) {
          const article = document.querySelector(`article[lang="${lang}"]`);
          out[key] = {
            exists: !!article,
            visible: !!article && visible(article),
            lang: article?.getAttribute('lang') ?? null,
            h2: article ? Array.from(article.querySelectorAll('h2')).map((h) => h.textContent.trim()) : [],
            h3: article ? Array.from(article.querySelectorAll('h3')).map((h) => h.textContent.trim()) : [],
            text: article ? articleText(lang) : '',
          };
        }
        const bodyText = document.body.innerText;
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

      eq(snap.articles.en.exists, true, `${width}: English article exists`);
      eq(snap.articles.zh.exists, true, `${width}: Chinese article exists`);
      eq(snap.articles.en.lang, 'en', `${width}: English lang`);
      eq(snap.articles.zh.lang, 'zh-Hans', `${width}: Chinese lang`);
      ok(snap.articles.en.visible, `${width}: English article renders`);
      ok(snap.articles.zh.visible, `${width}: Chinese article renders`);
      ok(snap.h1Visible, `${width}: title header renders`);
      ok(snap.h1Text.includes(EXPECTED.en.title), `${width}: header shows English title`);
      ok(snap.h1Text.includes(EXPECTED.zh.title), `${width}: header shows Chinese title`);
      eq(snap.langLinks.length, 2, `${width}: one language switch with two links`);
      eq(snap.langLinks[0].href, '#en', `${width}: English language link`);
      eq(snap.langLinks[0].text, 'English', `${width}: English language link text`);
      eq(snap.langLinks[1].href, '#zh-hans', `${width}: Chinese language link`);
      eq(snap.langLinks[1].text, '简体中文', `${width}: Chinese language link text`);

      for (const lang of ['en', 'zh']) {
        const expected = EXPECTED[lang];
        const article = snap.articles[lang];
        eq(article.h2.length, 4, `${width} ${lang}: four section headings`);
        for (let i = 0; i < 4; i++) {
          eq(article.h2[i], expected.headings[i], `${width} ${lang}: heading ${i + 1}`);
        }
        eq(article.h3.length, 5, `${width} ${lang}: five common-problem subheadings`);
        for (let i = 0; i < 5; i++) {
          eq(article.h3[i], expected.subheadings[i], `${width} ${lang}: subheading ${i + 1}`);
        }
        for (const line of expected.text) {
          ok(article.text.includes(line), `${width} ${lang}: text includes ${JSON.stringify(line.slice(0, 40))}`);
        }
        eq(
          article.text.split('[support email]').length - 1,
          2,
          `${width} ${lang}: support email placeholder appears twice`,
        );
        eq(
          article.text.split('{{GOVERNING_LAW}}').length - 1,
          1,
          `${width} ${lang}: governing law placeholder appears once`,
        );
      }

      ok(snap.braces.length > 0 && snap.braces.every((b) => b === '{{GOVERNING_LAW}}'), `${width}: only GOVERNING_LAW braces`);
      ok(snap.brackets.length > 0 && snap.brackets.every((b) => b === '[support email]'), `${width}: only support email brackets`);
      eq(snap.remainingBraces.length, 0, `${width}: no stray {{ }} placeholder types`);
      eq(snap.remainingBrackets.length, 0, `${width}: no stray [ ] placeholder types`);
      ok(snap.docSW <= width + 1, `${width}: no horizontal overflow (${snap.docSW})`);
      ok(errors.length === 0, `${width}: no page errors (${errors.join(' | ')})`);

      // Large text: double the root size and check reading is not blocked.
      const styleTag = await page.addStyleTag({ content: 'html { font-size: 32px !important; }' });
      await page.waitForTimeout(50);
      const large = await page.evaluate(() => {
        const p = document.querySelector('article#en p');
        const r = p.getBoundingClientRect();
        const h2 = document.querySelector('article#en h2');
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
      ok(parseFloat(large.pFontSize) >= 32, `${width}: Large text enlarges body text (${large.pFontSize})`);
      ok(parseFloat(large.h2FontSize) >= 44, `${width}: Large text enlarges headings (${large.h2FontSize})`);
      ok(large.textVisible && large.pHeight > 0 && large.pWidth > 0, `${width}: Large text keeps text visible`);
      ok(large.docSW <= large.vw + 1, `${width}: Large text has no horizontal overflow (${large.docSW})`);
      await styleTag.evaluate((node) => node.remove());
    } finally {
      await context.close();
    }
  }

  console.log(`SUPPORT PAGE browser check: ${checks} assertions passed`);
} finally {
  await browser.close();
  server.kill();
}
