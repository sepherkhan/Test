import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '../../node_modules/playwright/index.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:4174';
const width = Number(process.env.W || 1024), height = Number(process.env.H || 768);
const helpFiles = [];
function walk(dir, rel = '') {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const p = path.join(dir, entry.name);
    const r = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) walk(p, r);
    else if (entry.name.endsWith('.html')) helpFiles.push('/help/' + r);
  }
}
walk('dist/help');
const urls = [...helpFiles, '/privacy.html', '/support.html', '/terms.html'];
const keyShots = new Map([
  ['/help/index.html', 'help-en-index'],
  ['/help/zh/index.html', 'help-zh-index'],
  ['/help/collection.html', 'help-en-collection'],
  ['/help/zh/collection.html', 'help-zh-collection'],
  ['/help/crates-odds.html', 'help-en-crates-odds'],
  ['/privacy.html', 'legal-privacy'],
  ['/support.html', 'legal-support'],
  ['/terms.html', 'legal-terms'],
]);
const shotDir = path.resolve('plans/ipad-walk/screenshots');
const report = { size: `${width}x${height}`, total: urls.length, helpPages: helpFiles.length, pages: [], failures: [], consoleErrors: [], failedRequests: [], badResponses: [], screenshots: [] };
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const ctx = await browser.newContext({ viewport: { width, height }, screen: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const page = await ctx.newPage();
page.setDefaultTimeout(15000);
page.on('pageerror', (e) => report.consoleErrors.push('PAGEERROR ' + String(e)));
page.on('console', (m) => { if (m.type() === 'error') report.consoleErrors.push('CONSOLE ' + m.text()); });
page.on('requestfailed', (r) => report.failedRequests.push({ url: r.url(), err: r.failure()?.errorText }));
page.on('response', (r) => { if (r.status() >= 400) report.badResponses.push({ status: r.status(), url: r.url() }); });

try {
  for (const rel of urls) {
    const url = BASE + rel;
    const entry = { path: rel, ok: false, failures: [] };
    let resp = null;
    try {
      resp = await page.goto(url, { waitUntil: 'load', timeout: 30000 });
      entry.status = resp ? resp.status() : null;
      if (entry.status !== 200) entry.failures.push(`status ${entry.status}`);
      await page.waitForTimeout(60);
      const data = await page.evaluate(() => {
        const vw = innerWidth;
        const back = document.querySelector('a.back');
        const br = back ? back.getBoundingClientRect() : null;
        const visible = (el) => {
          const c = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return c.display !== 'none' && c.visibility !== 'hidden' && parseFloat(c.opacity) > 0.01 && r.width > 0.5 && r.height > 0.5;
        };
        const outOfBounds = [];
        for (const el of document.querySelectorAll('main *')) {
          if (!visible(el)) continue;
          const r = el.getBoundingClientRect();
          if (r.right > vw + 1 || r.left < -1) outOfBounds.push({ tag: el.tagName, cls: String(el.className).slice(0, 30), left: +r.left.toFixed(1), right: +r.right.toFixed(1) });
          if (outOfBounds.length >= 6) break;
        }
        const main = document.querySelector('main');
        const mr = main ? main.getBoundingClientRect() : null;
        const text = document.body.innerText || '';
        return {
          title: document.title,
          lang: document.documentElement.lang,
          docSW: document.documentElement.scrollWidth,
          bodySW: document.body.scrollWidth,
          innerWidth: vw,
          main: mr ? { left: +mr.left.toFixed(1), right: +mr.right.toFixed(1), width: +mr.width.toFixed(1) } : null,
          outOfBounds,
          visibleToken: /\{\{|CONTACT_EMAIL|GOVERNING_LAW/.test(text),
          tokenMatches: (text.match(/\{\{[^}]*\}\}|CONTACT_EMAIL|GOVERNING_LAW/g) || []),
          rawTokenInSource: /\{\{CONTACT_EMAIL\}\}|\{\{GOVERNING_LAW\}\}/.test(document.documentElement.outerHTML),
          back: back ? { text: (back.innerText || '').replace(/\s+/g, ' ').trim(), href: back.href, visible: visible(back), rect: br ? { x: +br.x.toFixed(1), y: +br.y.toFixed(1), w: +br.width.toFixed(1), h: +br.height.toFixed(1), right: +br.right.toFixed(1) } : null } : null,
          supportLinks: [...document.querySelectorAll('a[href]')].filter((a) => /support\.html/.test(a.getAttribute('href') || '')).map((a) => ({ text: (a.innerText || '').trim(), href: a.href })),
          supportFallbackVisible: /Support page|\u652f\u6301\u9875\u9762/.test(text),
          mainTextLen: text.trim().length,
        };
      });
      Object.assign(entry, data);
      if (data.docSW > data.innerWidth + 1) entry.failures.push(`horizontal overflow ${data.docSW}/${data.innerWidth}`);
      if (data.bodySW > data.innerWidth + 1) entry.failures.push(`body horizontal overflow ${data.bodySW}/${data.innerWidth}`);
      if (data.outOfBounds.length) entry.failures.push('out-of-bounds elements: ' + JSON.stringify(data.outOfBounds));
      if (data.visibleToken) entry.failures.push('visible token: ' + JSON.stringify(data.tokenMatches));
      if (!data.back || !data.back.visible) entry.failures.push('back link missing or hidden');
      if (data.back && !(data.back.rect && data.back.rect.x >= 0 && data.back.rect.right <= data.innerWidth + 1)) entry.failures.push('back link outside viewport');
      const shotKey = keyShots.get(rel);
      if (shotKey) {
        const file = path.join(shotDir, `${width}x${height}-${shotKey}.png`);
        await page.screenshot({ path: file });
        report.screenshots.push(path.relative(process.cwd(), file));
      }
      // Click the back link and verify it lands on the game root with 200.
      if (data.back && data.back.visible) {
        try {
          const [backResp] = await Promise.all([
            page.waitForResponse((r) => r.url() === BASE + '/' && r.request().resourceType() === 'document', { timeout: 8000 }),
            page.locator('a.back').click(),
          ]);
          await page.waitForFunction(() => location.pathname === '/', { timeout: 8000 });
          // Let the root game finish its chunk loads so the next help-page navigation does not abort them.
          await page.waitForFunction(() => ['launch', 'menu', 'playing'].includes(document.getElementById('app')?.dataset.state), { timeout: 10000 }).catch(() => {});
          await page.waitForTimeout(120);
          entry.backClick = { landed: new URL(page.url()).pathname, status: backResp.status() };
          if (backResp.status() !== 200 || new URL(page.url()).pathname !== '/') entry.failures.push('back link did not land on / with 200');
        } catch (err) {
          entry.failures.push('back click failed: ' + String(err).split('\n')[0]);
        }
      }
    } catch (err) {
      entry.failures.push('navigation error: ' + String(err).split('\n')[0]);
    }
    entry.ok = entry.failures.length === 0;
    if (!entry.ok) report.failures.push({ path: rel, failures: entry.failures });
    report.pages.push(entry);
    console.log(`${entry.ok ? 'PASS' : 'FAIL'} ${width}x${height} ${rel} status=${entry.status} docSW=${entry.docSW}/${entry.innerWidth} back=${entry.backClick ? entry.backClick.landed + ':' + entry.backClick.status : 'none'}${entry.failures.length ? ' :: ' + entry.failures.join(' | ') : ''}`);
  }
} catch (e) {
  report.fatal = String(e);
  console.error('FATAL', e);
} finally {
  report.summary = { total: report.total, passed: report.pages.filter((p) => p.ok).length, failed: report.pages.filter((p) => !p.ok).length, consoleErrors: report.consoleErrors.length, failedRequests: report.failedRequests.length, badResponses: report.badResponses.length };
  const out = path.resolve('plans/ipad-walk', `help-sweep-${width}x${height}.json`);
  fs.writeFileSync(out, JSON.stringify(report, null, 2));
  console.log('SUMMARY', width + 'x' + height, JSON.stringify(report.summary), 'OUT', out);
  if (report.consoleErrors.length) console.log('CONSOLE_ERRORS', JSON.stringify(report.consoleErrors));
  if (report.failedRequests.length) console.log('FAILED_REQUESTS', JSON.stringify(report.failedRequests));
  if (report.badResponses.length) console.log('BAD_RESPONSES', JSON.stringify(report.badResponses));
  await browser.close();
}
