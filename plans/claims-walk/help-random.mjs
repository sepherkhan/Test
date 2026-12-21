/**
 * Help-page spot check: follow the in-game Settings -> Support link to the
 * Support page, open the Help index (EN and ZH), pick 3 random EN + 3 random ZH
 * help pages, and check each at 390x844 and 1024x768 for raw tokens, HTTP or
 * console errors, horizontal overflow, off-screen elements and broken images.
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomInt } from 'node:crypto';
import { chromium } from '../../node_modules/playwright/index.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:4174';
const OUT_DIR = path.resolve('plans/claims-walk');
const SHOT_DIR = path.join(OUT_DIR, 'screenshots');
fs.mkdirSync(SHOT_DIR, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const NOW = Date.now();
const SAVE = {
  v: 3, best: 12000, sparks: 5000, sparksAt: NOW, owned: ['ship-starhopper', 'ship-neon'], skin: 'ship-starhopper', skinAt: NOW,
  theme: 'midnight', themeAt: NOW, daily: [], dailyHub: { claims: [], streak: 0, lastStreakDate: '', activity: { level: '', crate: '', quick: '' } },
  sound: false, soundAt: NOW, music: false, musicAt: NOW, volume: 70, volumeAt: NOW, ballSpeed: 100, ballSpeedAt: NOW,
  controls: 'drag', controlsAt: NOW, leftHanded: false, leftHandedAt: NOW, shake: 'full', shakeAt: NOW, reduceMotion: false, reduceMotionAt: NOW,
  haptics: false, hapticsAt: NOW, premiumPity: 0, premiumPityAt: NOW, onboarded: true, onboardedAt: NOW, badges: [],
  stats: { runs: 12, streak: 3, bestStreak: 4, lastPlayDate: '2026-12-19', matches: 2, wins: 1, sparksEarned: 10220 }, badgeMigration: 1, updatedAt: NOW,
  calmPlay: false, calmPlayAt: NOW, calmSofter: false, calmNoBg: false, calmSteady: false,
};
const initSeed = `(() => { try {
  if (localStorage.getItem('neonDodge.save')) return;
  localStorage.setItem('nd.lang','en'); localStorage.setItem('neonDodge.username','HelpQA');
  const s=${JSON.stringify(SAVE)};
  localStorage.setItem('neonDodge.save', JSON.stringify(s)); localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
  localStorage.setItem('nd.tour.done','1'); localStorage.setItem('nd.tutDone','true'); localStorage.setItem('nd.seenIntro','true'); localStorage.setItem('nd.newsSeen','passD-1');
} catch(e){} })();`;

const pick = (arr, n) => {
  const pool = arr.slice();
  const out = [];
  while (out.length < n && pool.length) out.push(pool.splice(randomInt(pool.length), 1)[0]);
  return out;
};

const report = { base: BASE, startedAt: new Date().toISOString(), route: {}, picks: {}, pages: [], errors: [], failed: [], bad: [], screenshots: [] };
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });

// ---- Step 1: find the in-game help/support route (menu, 390x844) ----
const ctx0 = await browser.newContext({ viewport: { width: 390, height: 844 }, screen: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await ctx0.addInitScript(initSeed);
await ctx0.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, rows: [], total: 0 }) }));
const home = await ctx0.newPage();
home.setDefaultTimeout(15000);
home.on('pageerror', (e) => report.errors.push('PAGEERROR ' + String(e)));
home.on('console', (m) => { if (m.type() === 'error') report.errors.push('CONSOLE ' + m.text()); });
await home.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
await home.waitForFunction(() => document.getElementById('app')?.dataset.state === 'menu', { timeout: 15000 });
await sleep(400);
await home.locator('#btn-settings').click();
await home.waitForSelector('#screen-settings.show', { state: 'visible', timeout: 8000 });
await sleep(350);

// In-game Help sheet: record whether it links to the static help pages.
await home.locator('#btn-help').click();
await sleep(350);
const helpSheet = await home.evaluate(() => {
  const sheet = [...document.querySelectorAll('#screen-settings *, body > *')].find((el) => el.id && /help/.test(el.id) && !el.hidden && el.classList.contains('show')) || document.getElementById('help-sheet') || document.getElementById('help-panel') || document.querySelector('[id*="help"][id*="sheet"], .help-sheet');
  const sc = sheet || document;
  const anchors = [...sc.querySelectorAll('a[href]')].map((a) => ({ text: (a.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 60), href: a.getAttribute('href') }));
  const topicButtons = [...sc.querySelectorAll('button[id*="help"], [data-help-topic]')].slice(0, 20).map((b) => (b.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 50));
  const visible = [...document.querySelectorAll('[id*="help"]')].filter((el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 100 && r.height > 80 && cs.visibility !== 'hidden' && cs.display !== 'none' && !el.hidden; }).map((el) => el.id);
  return { anchors, topicButtons, visibleContainers: visible };
});
await home.screenshot({ path: path.join(SHOT_DIR, 'help-00-in-game-help-sheet.png') });
report.screenshots.push('screenshots/help-00-in-game-help-sheet.png');
report.route.inGameHelpSheet = helpSheet;
if (await home.locator('#btn-help-close').isVisible().catch(() => false)) await home.locator('#btn-help-close').click().catch(() => {});
await sleep(300);
if (await home.locator('#screen-settings.show').isVisible().catch(() => false) === false) {
  await home.locator('#btn-settings').click().catch(() => {});
  await sleep(300);
}
const support = await home.evaluate(() => {
  const a = document.getElementById('link-support');
  if (!a) return null;
  const r = a.getBoundingClientRect();
  return { href: a.getAttribute('href'), resolved: a.href, target: a.getAttribute('target'), text: (a.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 80), visible: r.width > 1 && r.height > 1 };
});
report.route.supportLink = support;
const supportPath = support ? new URL(support.href, BASE).pathname : '/support.html';
report.route.supportPathUsed = supportPath;

// Visit the Support page (local candidate copy of the linked path).
await home.goto(BASE + supportPath, { waitUntil: 'domcontentloaded', timeout: 30000 });
await sleep(250);
const supportPage = await home.evaluate(() => ({
  title: document.title, lang: document.documentElement.lang,
  helpLinks: [...document.querySelectorAll('a[href]')].map((a) => ({ text: (a.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 60), href: a.getAttribute('href') })).filter((a) => /help\//.test(a.href)),
}));
report.route.supportPage = supportPage;
await home.screenshot({ path: path.join(SHOT_DIR, 'help-01-support-page.png') });
report.screenshots.push('screenshots/help-01-support-page.png');

// Follow the EN "Help and how-to pages" link, then list topic links from the EN index.
const enIndexHref = (supportPage.helpLinks.find((a) => /help\/index\.html$/.test(a.href)) || {}).href || 'help/index.html';
await home.goto(new URL(enIndexHref, BASE + supportPath).href, { waitUntil: 'domcontentloaded', timeout: 30000 });
await sleep(250);
const enIndex = await home.evaluate(() => ({
  url: location.pathname, lang: document.documentElement.lang, title: document.title,
  links: [...document.querySelectorAll('a[href]')].map((a) => ({ text: (a.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 70), href: a.getAttribute('href') })).filter((a) => /\.html$/.test(a.href) && !/^https?:/.test(a.href) && !/^zh\//.test(a.href) && !/index\.html$/.test(a.href)),
  zhLink: (document.querySelector('a[href*="zh/index.html"]') || {}).getAttribute?.('href') || null,
}));
const zhIndexHref = enIndex.zhLink || 'zh/index.html';
await home.goto(new URL(zhIndexHref, new URL(enIndex.url, BASE)).href, { waitUntil: 'domcontentloaded', timeout: 30000 });
await sleep(250);
const zhIndex = await home.evaluate(() => ({
  url: location.pathname, lang: document.documentElement.lang, title: document.title,
  links: [...document.querySelectorAll('a[href]')].map((a) => ({ text: (a.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 70), href: a.getAttribute('href') })).filter((a) => /\.html$/.test(a.href) && !/^https?:/.test(a.href) && !/^\.\.\//.test(a.href) && !/index\.html$/.test(a.href)),
}));
report.route.indexes = {
  en: { url: enIndex.url, lang: enIndex.lang, title: enIndex.title, topics: enIndex.links.length, slugs: enIndex.links.map((a) => a.href) },
  zh: { url: zhIndex.url, lang: zhIndex.lang, title: zhIndex.title, topics: zhIndex.links.length, slugs: zhIndex.links.map((a) => a.href) },
};
const enPicks = pick(enIndex.links.map((a) => a.href), 3);
const zhPicks = pick(zhIndex.links.map((a) => a.href), 3);
report.picks = {
  method: 'crypto.randomInt uniform pick without replacement, 3 from each index page at run time',
  en: enPicks.map((href) => new URL(href, new URL(enIndex.url, BASE)).pathname),
  zh: zhPicks.map((href) => new URL(href, new URL(zhIndex.url, BASE)).pathname),
};
// Keep home page loaded for potential back-link check on first page.
await home.goto(BASE + '/help/index.html', { waitUntil: 'domcontentloaded' });
await home.screenshot({ path: path.join(SHOT_DIR, 'help-02-en-index.png') });
report.screenshots.push('screenshots/help-02-en-index.png');
await ctx0.close();

// ---- Step 2: open each picked page at both sizes ----
const targets = [
  ...enPicks.map((href) => ({ lang: 'en', href, url: new URL(href, new URL(enIndex.url, BASE)).pathname })),
  ...zhPicks.map((href) => ({ lang: 'zh', href, url: new URL(href, new URL(zhIndex.url, BASE)).pathname })),
];
for (const [width, height] of [[390, 844], [1024, 768]]) {
  const ctx = await browser.newContext({ viewport: { width, height }, screen: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  for (const t of targets) {
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    const entry = { size: `${width}x${height}`, lang: t.lang, path: t.url };
    page.on('pageerror', (e) => report.errors.push({ ...entry, error: 'PAGEERROR ' + String(e) }));
    page.on('console', (m) => { if (m.type() === 'error') report.errors.push({ ...entry, console: m.text() }); });
    page.on('requestfailed', (r) => report.failed.push({ ...entry, url: r.url(), err: r.failure()?.errorText }));
    page.on('response', (r) => { if (r.status() >= 400) report.bad.push({ ...entry, status: r.status(), url: r.url() }); });
    try {
      const resp = await page.goto(BASE + t.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForLoadState('load', { timeout: 15000 }).catch(() => {});
      await sleep(300);
      entry.status = resp ? resp.status() : null;
      const info = await page.evaluate(() => {
        const cs = (el) => getComputedStyle(el);
        const vis = (el) => { const r = el.getBoundingClientRect(); const s = cs(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && parseFloat(s.opacity) > 0.01; };
        const text = document.body.innerText || '';
        const html = document.documentElement.outerHTML || '';
        const tokenRe = /\{\{[^}]*\}\}/g;
        const textTokens = text.match(tokenRe) || [];
        const htmlTokens = html.match(tokenRe) || [];
        const suspiciousText = (text.match(/CONTACT_EMAIL|GOVERNING_LAW|\[object Object\]|undefined|\bNaN\b|<!--|\{\{/g) || []);
        const overflow = [];
        for (const el of document.querySelectorAll('body *')) {
          if (!vis(el)) continue;
          const r = el.getBoundingClientRect();
          if (r.right > innerWidth + 1 || r.left < -1) {
            const txt = (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 50);
            if (overflow.length < 12) overflow.push({ tag: el.tagName, id: el.id || null, cls: String(el.className || '').slice(0, 40), left: +r.left.toFixed(1), right: +r.right.toFixed(1), w: +r.width.toFixed(1), text: txt });
          }
        }
        const back = document.querySelector('a.back, .back a, a[class*="back"], a[href$="../"], a[href="../"], a[href*="index.html"]');
        const br = back ? back.getBoundingClientRect() : null;
        const h1 = document.querySelector('h1');
        const imgs = [...document.querySelectorAll('img')].map((i) => ({ src: i.getAttribute('src'), ok: !i.complete || i.naturalWidth > 0, complete: i.complete, nw: i.naturalWidth }));
        const anchors = [...document.querySelectorAll('a[href]')].filter((a) => !/^https?:/.test(a.getAttribute('href')) && !/^#/.test(a.getAttribute('href'))).map((a) => ({ href: a.getAttribute('href'), text: (a.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 40), visible: vis(a) }));
        return {
          title: document.title, lang: document.documentElement.lang, h1: h1 ? (h1.innerText || '').replace(/\s+/g, ' ').trim() : null,
          docSW: document.documentElement.scrollWidth, bodySW: document.body.scrollWidth, iw: innerWidth, ih: innerHeight,
          horizontalScroll: document.documentElement.scrollWidth > innerWidth + 1,
          textTokens, htmlTokenCount: htmlTokens.length, suspiciousText: [...new Set(suspiciousText)],
          overflow, back: back ? { tag: back.tagName, cls: String(back.className || ''), href: back.getAttribute('href'), text: (back.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 30), visible: vis(back), inside: !!(br && br.left >= -1 && br.right <= innerWidth + 1 && br.top >= -1 && br.bottom <= innerHeight + 1) } : null,
          imgs, brokenImgs: imgs.filter((i) => i.src && i.complete && i.nw === 0).length,
          hasCjk: /[\u4e00-\u9fff]/.test(text), textLen: text.replace(/\s+/g, '').length,
          minBodyFontPx: (() => { const p = document.querySelector('main p, article p, .wrap p, p'); return p ? parseFloat(cs(p).fontSize) : null; })(),
          anchors,
        };
      });
      Object.assign(entry, info);
      const slug = t.url.split('/').filter(Boolean).pop().replace(/\.html$/, '');
      const file = path.join(SHOT_DIR, `${width}x${height}-help-${t.lang}-${slug}.png`);
      await page.screenshot({ path: file });
      report.screenshots.push(path.relative(OUT_DIR, file));
      entry.screenshot = path.relative(process.cwd(), file);
      // Back-link navigation check on the first page of each language (same origin).
      if (info.back?.href) {
        const target = new URL(info.back.href, BASE + t.url).href;
        const r2 = await page.request.get(target);
        entry.backTarget = { href: info.back.href, resolvedPath: new URL(target).pathname, status: r2.status() };
      }
      entry.ok = entry.status === 200 && !info.horizontalScroll && info.overflow.length === 0 && info.textTokens.length === 0 && entry.brokenImgs === 0;
    } catch (e) {
      entry.error = String(e);
    }
    report.pages.push(entry);
    await page.close();
  }
  await ctx.close();
}

report.finishedAt = new Date().toISOString();
const out = path.join(OUT_DIR, 'help-random.json');
fs.writeFileSync(out, JSON.stringify(report, null, 2));
console.log('HELP-ROUTE', JSON.stringify({
  supportLink: report.route.supportLink && { href: report.route.supportLink.href, target: report.route.supportLink.target, text: report.route.supportLink.text, visible: report.route.supportLink.visible },
  helpSheetAnchors: report.route.inGameHelpSheet?.anchors, helpSheetContainers: report.route.inGameHelpSheet?.visibleContainers,
  supportHelpLinks: report.route.supportPage?.helpLinks,
  enTopics: report.route.indexes?.en?.topics, zhTopics: report.route.indexes?.zh?.topics,
  picks: report.picks,
}));
for (const p of report.pages) {
  console.log('HELP', p.size, p.lang, p.path, JSON.stringify({ ok: p.ok, status: p.status, title: p.title, lang: p.lang, h1: p.h1, docSW: p.docSW, iw: p.iw, horiz: p.horizontalScroll, overflow: p.overflow?.length, textTokens: p.textTokens, suspicious: p.suspiciousText, brokenImgs: p.brokenImgs, back: p.back && { href: p.back.href, visible: p.back.visible, inside: p.back.inside }, backTarget: p.backTarget, hasCjk: p.hasCjk, err: p.error }));
}
console.log('HELP-SUMMARY', JSON.stringify({ total: report.pages.length, ok: report.pages.filter((p) => p.ok).length, errors: report.errors.length, failed: report.failed.length, bad: report.bad.length }));
if (report.errors.length) console.log('ERRORS', JSON.stringify(report.errors.slice(0, 6)));
console.log('OUT', out);
await browser.close().catch(() => {});
