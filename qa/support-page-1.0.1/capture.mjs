// Captures full-page screenshots of the built support page at 375 px and 320 px.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.resolve(DIR, '..', '..', 'dist');

async function loadPlaywright() {
  const candidates = ['playwright'];
  const os = await import('node:os');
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

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.ico': 'image/x-icon',
};

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let rel = urlPath === '/' ? '/index.html' : urlPath;
  if (!path.extname(rel)) rel += '.html';
  const file = path.join(DIST, rel);
  if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404);
    res.end('not found');
    return;
  }
  res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

await new Promise((resolve) => server.listen(3231, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:3231';
const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
try {
  for (const width of [375, 320]) {
    const height = width === 375 ? 812 : 700;
    const context = await browser.newContext({
      viewport: { width, height },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
    });
    await context.addInitScript(() => {
      try { localStorage.setItem('nd.lang', 'en'); } catch {}
    });
    const page = await context.newPage();
    await page.goto(base + '/support.html', { waitUntil: 'load', timeout: 45000 });
    await page.waitForTimeout(200);
    const info = await page.evaluate(() => {
      const sw = document.documentElement.scrollWidth;
      const v = [...document.querySelectorAll('article#en h2')].find((h) => h.textContent.trim() === 'Version');
      const row = v ? v.nextElementSibling.innerText.trim() : '';
      const date = document.querySelector('article#en time[data-build-date]')?.textContent?.trim() ?? '';
      return { sw, vw: innerWidth, row, date, h: document.documentElement.scrollHeight };
    });
    await page.screenshot({ path: path.join(DIR, `support-${width}.png`), fullPage: true });
    console.log(`${width}px: scrollWidth=${info.sw} vw=${info.vw} version="${info.row}" date="${info.date}" pageHeight=${info.h}`);
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}
