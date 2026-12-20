import { chromium } from 'playwright';

const BASE = 'http://127.0.0.1:4174/';
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
let failed = 0;
let total = 0;
function check(label, ok, detail) {
  total += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${ok ? '' : ' ' + JSON.stringify(detail)}`);
  if (!ok) failed++;
}

async function makeContext(lang, options = {}) {
  const context = await browser.newContext({ viewport: { width: 393, height: 852 }, ...options });
  await context.addInitScript((l) => {
    try {
      localStorage.setItem('nd.lang', l);
      window.__readyAt = 0;
      window.__splashDoneAt = 0;
      window.addEventListener('nd-app-ready', () => {
        window.__readyAt = performance.now();
      }, { once: true });
      document.addEventListener('DOMContentLoaded', () => {
        const splash = document.getElementById('splash');
        if (!splash) return;
        new MutationObserver(() => {
          if (splash.classList.contains('is-done') && !window.__splashDoneAt) {
            window.__splashDoneAt = performance.now();
          }
        }).observe(splash, { attributes: true, attributeFilter: ['class'] });
      });
    } catch (e) {}
  }, lang);
  return context;
}

try {
  // 1. Normal load: no error, no reload, splash waits for app ready, no chunk twice.
  {
    const context = await makeContext('en');
    const page = await context.newPage();
    const chunkReqs = [];
    let navs = 0;
    page.on('request', (r) => {
      if (/\/assets\/chunk-.*\.js(\?|$)/.test(r.url())) chunkReqs.push(r.url());
    });
    page.on('framenavigated', (f) => { if (f === page.mainFrame()) navs++; });
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(
      () => document.getElementById('app')?.dataset.ready === 'true' && document.getElementById('splash')?.classList.contains('is-done'),
      null,
      { timeout: 15000 },
    );
    await page.waitForTimeout(600);
    const stats = await page.evaluate(() => ({
      readyAt: window.__readyAt,
      doneAt: window.__splashDoneAt,
      errHidden: document.getElementById('boot-error').hidden,
    }));
    check('normal: no error panel', stats.errHidden === true, stats);
    check('normal: no reload', navs === 1, { navs });
    check('normal: splash hides after app ready', stats.readyAt > 0 && stats.doneAt >= stats.readyAt, stats);
    check('normal: splash waits at least 400 ms', stats.doneAt >= 400, stats);
    const uniq = new Set(chunkReqs);
    check('normal: no chunk loaded twice at boot', chunkReqs.length > 0 && uniq.size === chunkReqs.length, { total: chunkReqs.length, uniq: uniq.size, chunkReqs });
    await context.close();
  }

  // 2. Q22 boot recovery: one failed chunk, one forced fetch (cache reload),
  //    then one reload with ?r=<ts>. After one reload, the next boot failure in
  //    the same session shows the retry screen with no second fetch or reload.
  {
    // Block the service worker so the second navigation can fail the same chunk
    // at boot again (an active worker would serve it from its precache).
    const context = await makeContext('en', { serviceWorkers: 'block' });
    const page = await context.newPage();
    let failScriptOnce = false;
    let scriptHits = 0;
    let forcedFetches = 0;
    let navs = 0;
    page.on('framenavigated', (f) => { if (f === page.mainFrame()) navs++; });
    await page.route('**/assets/chunk-03-*.js', (route) => {
      const type = route.request().resourceType();
      if (type === 'script') {
        scriptHits++;
        if (failScriptOnce) {
          failScriptOnce = false;
          return route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
        }
      } else if (type === 'fetch') {
        forcedFetches++;
      }
      return route.continue();
    });
    failScriptOnce = true;
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.getElementById('app')?.dataset.ready === 'true', null, { timeout: 20000 });
    await page.waitForTimeout(500);
    const url = page.url();
    const marker = await page.evaluate(() => sessionStorage.getItem('nd.chunkReload'));
    check('q22: one failed chunk at boot does one forced fetch', forcedFetches === 1, { forcedFetches, scriptHits });
    check('q22: page reloads once with ?r=<ts>', navs === 2 && /[?&]r=\d+/.test(url), { navs, url });
    check('q22: one reload per session is recorded', marker === '1', { marker });
    check('q22: app boots after the reload with no error card', await page.locator('#boot-error').isHidden(), null);

    failScriptOnce = true;
    forcedFetches = 0;
    const navBeforeSecond = navs;
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.locator('#boot-error').waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForTimeout(800);
    check('q22: after one reload a chunk failure shows the retry screen', await page.locator('#boot-error').isVisible(), null);
    check('q22: after one reload no second forced fetch runs', forcedFetches === 0, { forcedFetches });
    check('q22: after one reload no second reload runs', navs === navBeforeSecond + 1, { navs, navBeforeSecond });
    check('q22: update banner stays hidden on the retry screen', await page.locator('#sw-update').isHidden(), null);
    await context.close();
  }

  // 3. Missing hashed chunk at boot after a new deploy: forced fetch fails, so
  //    the calm error card shows, no automatic reload, no update banner. Try
  //    again (tap) recovers. After app-ready, the Q23 mid-run guard is unchanged.
  for (const lang of ['en', 'zh']) {
    const context = await makeContext(lang);
    const page = await context.newPage();
    let missing = true;
    let scriptFails = 0;
    let forcedFetches = 0;
    let midHeadChecks = 0;
    let navs = 0;
    page.on('framenavigated', (f) => { if (f === page.mainFrame()) navs++; });
    await page.route('**/assets/chunk-03-*.js', (route) => {
      if (route.request().method() === 'HEAD') midHeadChecks++;
      else if (route.request().resourceType() === 'fetch') forcedFetches++;
      else scriptFails++;
      if (missing) return route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
      return route.continue();
    });
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.locator('#boot-error').waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForTimeout(800);
    const text = (await page.locator('#boot-error').innerText()).replace(/\s+/g, ' ').trim();
    const want = lang === 'zh'
      ? '游戏未能加载。 再试一次'
      : 'The game did not load. TRY AGAIN';
    const lineInfo = await page.evaluate(() => {
      const el = document.querySelector('#boot-error .boot-error__line');
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return { height: r.height, lh: parseFloat(cs.lineHeight), text: el.innerText.trim() };
    });
    check(`${lang}: missing hashed chunk shows one-line error text`, text === want, { text, want });
    check(`${lang}: message fits on one line`, lineInfo.height <= lineInfo.lh * 1.5, lineInfo);
    check(`${lang}: language text has no other language`, lang === 'zh' ? !/[A-Za-z]/.test(text) : !/[\u3400-\u9fff]/.test(text), { text });
    check(`${lang}: guard did the forced fetch before showing the retry screen`, forcedFetches >= 1 && scriptFails >= 1, { forcedFetches, scriptFails });
    check(`${lang}: no automatic reload`, navs === 1, { navs });
    check(`${lang}: no reload marker stored`, (await page.evaluate(() => sessionStorage.getItem('nd.chunkReload'))) === null, null);
    check(`${lang}: update banner stays hidden`, await page.locator('#sw-update').isHidden(), null);
    check(`${lang}: splash is cleared`, (await page.locator('#splash').getAttribute('class'))?.includes('is-done'), null);
    check(`${lang}: reload button focused`, await page.evaluate(() => document.activeElement?.id === 'btn-boot-reload'), null);
    await page.screenshot({ path: `/tmp/boot-error-${lang}-v4.png` });

    missing = false;
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'domcontentloaded' }),
      page.locator('#btn-boot-reload').click(),
    ]);
    await page.waitForFunction(
      () => document.querySelector('#screen-launch.show, #screen-menu.show') && document.getElementById('boot-error').hidden,
      null,
      { timeout: 15000 },
    );
    await page.waitForTimeout(500);
    check(`${lang}: Try again tap recovers the app`, await page.locator('#boot-error').isHidden(), null);
    check(`${lang}: reload keeps language`, (await page.evaluate(() => document.documentElement.lang)) === (lang === 'zh' ? 'zh-CN' : 'en'), null);

    // Non-chunk dynamic import failure after boot: ignored, no reload, no card.
    const navBefore = navs;
    await page.evaluate(() => {
      Promise.reject(new Error('Failed to fetch dynamically imported module: http://127.0.0.1:4174/assets/missing.js'));
    });
    await page.waitForTimeout(700);
    check(`${lang}: failed non-chunk dynamic import shows no error card`, await page.locator('#boot-error').isHidden(), null);
    check(`${lang}: failed non-chunk dynamic import does not reload`, navs === navBefore, { navs, navBefore });

    // Missing hashed chunk after the app is ready (mid-run): Q23 HEAD check,
    // card shown, no reload, no banner, no fetch reload marker.
    await page.route('**/assets/chunk-06-*.js', (route) => {
      if (route.request().method() === 'HEAD') midHeadChecks++;
      return route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
    });
    await page.evaluate(() => {
      Promise.reject(new TypeError('Failed to fetch dynamically imported module: http://127.0.0.1:4174/assets/chunk-06-old222.js'));
    });
    await page.locator('#boot-error').waitFor({ state: 'visible', timeout: 5000 });
    await page.waitForTimeout(400);
    const midText = (await page.locator('#boot-error').innerText()).replace(/\s+/g, ' ').trim();
    check(`${lang}: confirmed missing chunk after boot shows error text`, midText === want, { midText });
    check(`${lang}: after-boot guard used the HEAD check`, midHeadChecks >= 1, { midHeadChecks });
    check(`${lang}: missing chunk after boot does not reload`, navs === navBefore, { navs, navBefore });
    check(`${lang}: update banner never shows mid-run`, await page.locator('#sw-update').isHidden(), null);
    await context.close();
  }

  // 4. Transient/aborted chunk failure at boot: the forced fetch fails too, so
  //    the retry screen shows without any reload.
  {
    const context = await makeContext('en');
    const page = await context.newPage();
    let aborts = 0;
    let navs = 0;
    page.on('framenavigated', (f) => { if (f === page.mainFrame()) navs++; });
    await page.route('**/assets/chunk-03-*.js', (route) => {
      aborts++;
      return route.abort();
    });
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.locator('#boot-error').waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForTimeout(800);
    check('transient: aborted chunk failure does not reload the page', navs === 1, { navs, aborts });
    check('transient: aborted chunk failure shows the retry screen', await page.locator('#boot-error').isVisible(), { aborts });
    check('transient: guard did the forced fetch before deciding', aborts >= 2, { aborts });
    check('transient: update banner stays hidden', await page.locator('#sw-update').isHidden(), null);
    await context.close();
  }
} finally {
  await browser.close();
}
console.log(`GUARD CHECKS total=${total} failed=${failed}`);
if (failed) process.exitCode = 1;
