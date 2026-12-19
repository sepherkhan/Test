#!/usr/bin/env node
/**
 * Browser check for PASS H item 10 SPARKS-ONLY CRATE BUNDLES at 343 px and
 * 1024 px, EN + zh-Hans, including short balance, double tap, calm timing,
 * Reduce Motion / Calm Play static rows, Skip one tap, summary and reload.
 * Run after `npm run build`: node tests/browser/sparks-bundles.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIST = path.join(ROOT, 'dist');
if (!fs.existsSync(path.join(DIST, 'index.html'))) {
  console.error('dist/index.html is missing. Run `npm run build` first.');
  process.exit(1);
}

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
    const conf = path.join(os.tmpdir(), 'neon-fonts-sparks-bundles.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-sparks-bundles');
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

const PORT = Number(process.env.SPARKS_BUNDLES_PORT || (await freePort()));
const base = `http://127.0.0.1:${PORT}`;
const server = spawn(
  process.execPath,
  [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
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
      if (res.ok) {
        if (server.exitCode !== null) throw new Error(`vite dev server exited after start:\n${serverLog}`);
        return;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`vite dev server did not start:\n${serverLog}`);
}
await waitForServer();

const NOW = Date.UTC(2026, 11, 17, 10, 0, 0);
const STARTER = 'ship-starhopper';

function seedSave({ sparks = 1000, owned = [], reduceMotion = false, calmPlay = false }) {
  return {
    v: 3,
    best: 12345,
    sparks,
    sparksAt: NOW,
    owned: [...new Set([STARTER, ...owned])],
    skin: STARTER,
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
    reduceMotion,
    reduceMotionAt: NOW,
    calmPlay,
    calmPlayAt: NOW,
    haptics: false,
    hapticsAt: NOW,
    premiumPity: 0,
    premiumPityAt: NOW,
    onboarded: true,
    onboardedAt: NOW,
    badges: [],
    stats: {
      runs: 0,
      streak: 0,
      bestStreak: 0,
      lastPlayDate: '',
      matches: 0,
      wins: 0,
      sparksEarned: 0,
      cratesOpened: 0,
    },
    badgeMigration: 1,
    updatedAt: NOW,
  };
}

const initScript = ({ lang, save, calmPlay = false }) => `(() => { try {
  localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
  localStorage.setItem('neonDodge.username', 'BundleQA');
  if (${calmPlay ? 'true' : 'false'}) localStorage.setItem('nd.calmPlay', 'true');
  else localStorage.removeItem('nd.calmPlay');
  if (!localStorage.getItem('neonDodge.save')) {
    const s = ${JSON.stringify(save)};
    localStorage.setItem('neonDodge.save', JSON.stringify(s));
    localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
    localStorage.removeItem('neonDodge.leaderboard');
    localStorage.removeItem('neonDodge.blockedNames');
    localStorage.removeItem('nd.st.cratePaid');
    localStorage.removeItem('nd.st.cratePaidMigrated');
    localStorage.setItem('nd.newsSeen', 'passD-1');
  }
} catch (e) {} })();`;

const COPY = {
  en: {
    title: 'Bundles',
    b3: '3 crates · 150 SPARKS',
    b10: '10 crates · 500 SPARKS',
    b25: '25 crates · 1,250 SPARKS',
    open: 'Open',
    open3: 'Open 3 crates',
    open10: 'Open 10 crates',
    odds: 'Odds per crate',
    tiers: { common: 'Common', rare: 'Uncommon', epic: 'Rare', legendary: 'Epic', secret: 'Secret' },
    short100: 'You need 100 more SPARKS.',
    skip: 'Skip',
    summary: 'Bundle summary',
    refund: (n) => `Duplicate refund: ${n} SPARKS`,
    close: 'Close',
    cancel: 'Cancel',
    total3: 'Total: 3 crates · 150 SPARKS',
    total10: 'Total: 10 crates · 500 SPARKS',
    left0: 'SPARKS left: 0',
  },
  zh: {
    title: '礼包',
    b3: '3 个宝箱 · 150 火花',
    b10: '10 个宝箱 · 500 火花',
    b25: '25 个宝箱 · 1,250 火花',
    open: '打开',
    open3: '打开 3 个宝箱',
    open10: '打开 10 个宝箱',
    odds: '每个宝箱的概率',
    tiers: { common: '普通', rare: '精良', epic: '稀有', legendary: '史诗', secret: '隐藏' },
    short100: '还差 100 火花。',
    skip: '跳过',
    summary: '宝箱汇总',
    refund: (n) => `重复返还：${n} 火花`,
    close: '关闭',
    cancel: '取消',
    total3: '总计：3 个宝箱 · 150 火花',
    total10: '总计：10 个宝箱 · 500 火花',
    left0: '剩余火花：0',
  },
};

let checks = 0;
let failed = 0;
function ok(cond, msg) {
  checks++;
  if (cond) return;
  failed++;
  console.error(`FAIL: ${msg}`);
}

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });
const networkErrors = [];

async function openApp({ width, height, lang, save, calmPlay = false }) {
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile: width < 600,
    hasTouch: width < 600,
    deviceScaleFactor: 1,
  });
  await context.addInitScript(initScript({ lang, save, calmPlay }));
  const stats = { apiCalls: 0, external: 0, errors: [] };
  await context.route('**/api/**', async (route) => {
    stats.apiCalls++;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
  });
  context.on('request', (req) => {
    const url = req.url();
    if (!url.startsWith(base) && !url.startsWith('data:') && !url.startsWith('blob:') && !url.startsWith('ws:')) stats.external++;
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  page.on('pageerror', (err) => stats.errors.push(String(err && err.message ? err.message : err)));
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15_000,
  });
  networkErrors.push(stats);
  return { context, page, stats };
}

async function openSheet(page) {
  await page.locator('#btn-shop').click();
  await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'loot', { timeout: 8_000 });
  await page.locator('.shop-tile').first().click();
  await page.waitForFunction(() => !document.getElementById('shop-sheet')?.hidden, { timeout: 8_000 });
}

async function snap(page) {
  return page.evaluate(() => {
    const d = window.__neonDodge.debugState();
    return {
      screen: d.screen,
      coins: d.coins,
      loot: d.loot,
      save: d.save,
      calmPlay: d.calmPlay,
      reducedMotion: d.reducedMotion,
    };
  });
}

function isReddish(rgbText) {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(String(rgbText || ''));
  if (!m) return false;
  const [r, g, b] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return r >= 160 && g <= r * 0.58 && b <= r * 0.58;
}

try {
  // -------------------------------------------------------------------------
  // 1. Main EN phone flow: shop bundles, confirm odds, double tap, calm reveal, Skip, summary, reload.
  // -------------------------------------------------------------------------
  {
    const { context, page, stats } = await openApp({ width: 343, height: 720, lang: 'en', save: seedSave({ sparks: 1000 }) });
    await openSheet(page);
    const exp = COPY.en;
    const rows = await page.evaluate(() => {
      const el = (id) => document.getElementById(id);
      const labels = Array.from(document.querySelectorAll('.shop-bundle-row__label')).map((n) => n.textContent.trim());
      const buttons = Array.from(document.querySelectorAll('.shop-bundle-row__open')).map((n) => ({
        text: n.textContent.trim(),
        id: n.id,
        h: n.getBoundingClientRect().height,
      }));
      const bundles = el('shop-bundles').getBoundingClientRect();
      const single = el('btn-loot-open-one').getBoundingClientRect();
      return {
        visible: !el('shop-bundles').hidden && bundles.height > 0,
        title: document.getElementById('shop-bundles-title')?.textContent.trim(),
        labels,
        buttons,
        bundlesTop: bundles.top,
        singleTop: single.top,
        overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
        sheetH: el('shop-sheet').getBoundingClientRect().height,
        singleH: single.height,
      };
    });
    ok(rows.visible, 'en-343: Bundles group visible in shop sheet');
    ok(rows.title === exp.title, `en-343: title ${exp.title} (${rows.title})`);
    ok(JSON.stringify(rows.labels) === JSON.stringify([exp.b3, exp.b10, exp.b25]), `en-343: 3 bundle rows (${rows.labels.join(' | ')})`);
    ok(rows.buttons.length === 3 && rows.buttons.every((b) => b.text === exp.open), 'en-343: each bundle row has Open');
    ok(rows.bundlesTop < rows.singleTop, 'en-343: Bundles group sits above single crate');
    ok(rows.buttons.every((b) => b.h >= 44), 'en-343: bundle Open targets >= 44 px');
    ok(rows.singleH >= 44, 'en-343: single crate target >= 44 px');
    ok(!rows.overflowX, 'en-343: no horizontal overflow');
    ok(rows.sheetH <= 720, `en-343: sheet fits viewport (${rows.sheetH})`);

    await page.locator('#btn-loot-open-ten').click();
    await page.waitForFunction(() => !document.getElementById('loot-bundle-confirm')?.hidden, { timeout: 5_000 });
    const confirm = await page.evaluate(() => {
      const el = (id) => document.getElementById(id);
      const odds = Array.from(document.querySelectorAll('#loot-bundle-confirm-odds .loot-bundle-confirm__odds-row')).map((r) => ({
        tier: r.dataset.tier,
        label: r.querySelector('span')?.textContent.trim(),
        value: r.querySelector('b')?.textContent.trim(),
      }));
      const btn = el('btn-loot-bundle-open');
      return {
        title: el('loot-bundle-confirm-title')?.textContent.trim(),
        total: el('loot-bundle-confirm-total')?.textContent.trim(),
        left: el('loot-bundle-confirm-left')?.textContent.trim(),
        oddsTitle: document.querySelector('#loot-bundle-confirm .loot-bundle-confirm__odds .eyebrow')?.textContent.trim(),
        odds,
        btnText: btn.textContent.trim(),
        disabled: btn.disabled,
        shortHidden: el('loot-bundle-confirm-short').hidden,
        btnH: btn.getBoundingClientRect().height,
        text: el('loot-bundle-confirm').textContent,
      };
    });
    ok(confirm.title === exp.b10, `en-343: confirm count label (${confirm.title})`);
    ok(confirm.total.includes('500'), `en-343: confirm total price (${confirm.total})`);
    ok(confirm.left.startsWith('SPARKS left:') && /\d/.test(confirm.left), `en-343: confirm SPARKS left (${confirm.left})`);
    ok(confirm.oddsTitle === exp.odds, `en-343: odds title (${confirm.oddsTitle})`);
    const expectedOdds = [
      ['common', exp.tiers.common, '49.9%'],
      ['rare', exp.tiers.rare, '30%'],
      ['epic', exp.tiers.epic, '15%'],
      ['legendary', exp.tiers.legendary, '5%'],
      ['secret', exp.tiers.secret, '0.1%'],
    ];
    ok(confirm.odds.length === 5, `en-343: 5 odds rows (${confirm.odds.length})`);
    for (let i = 0; i < expectedOdds.length; i++) {
      const [tier, label, value] = expectedOdds[i];
      ok(
        confirm.odds[i]?.tier === tier && confirm.odds[i]?.label === label && confirm.odds[i]?.value === value,
        `en-343: odds ${tier} = ${label} ${value} (${JSON.stringify(confirm.odds[i])})`,
      );
    }
    ok(confirm.btnText === exp.open10, `en-343: confirm button ${exp.open10} (${confirm.btnText})`);
    ok(confirm.disabled === false && confirm.shortHidden === true, 'en-343: confirm button enabled when affordable');
    ok(confirm.btnH >= 44, 'en-343: confirm button >= 44 px');
    ok(!/\b(usd|buy|pay|purchase|real money)\b|\$/i.test(confirm.text), 'en-343: no real-money wording in confirm');

    // Double tap: two synchronous clicks on confirm must charge once and grant 10 crates once.
    const before = await snap(page);
    ok(confirm.left === `SPARKS left: ${(before.save.sparks - 500).toLocaleString('en-US')}`, `en-343: confirm SPARKS left equals balance after price (${confirm.left} vs ${before.save.sparks})`);
    await page.evaluate(() => {
      const b = document.getElementById('btn-loot-bundle-open');
      b.click();
      b.click();
    });
    await page.waitForFunction(() => !document.getElementById('loot-view-bundle-reveal')?.hidden, { timeout: 5_000 });
    const afterOpen = await snap(page);
    ok(afterOpen.loot.lastSpent === 500, `en-343: spent exactly 500 (${afterOpen.loot.lastSpent})`);
    ok(afterOpen.save.stats.cratesOpened === 10, `en-343: double tap granted 10 crates once (${afterOpen.save.stats.cratesOpened})`);
    ok(afterOpen.save.sparks >= 0, `en-343: SPARKS never below 0 (${afterOpen.save.sparks})`);
    ok(
      afterOpen.save.sparks ===
        before.save.sparks - 500 + afterOpen.loot.lastRefund + afterOpen.loot.lastBadgeSparks + (afterOpen.loot.lastMilestoneSparks ?? 0),
      `en-343: balance math (${before.save.sparks} -> ${afterOpen.save.sparks}, refund ${afterOpen.loot.lastRefund})`,
    );

    const revealStart = await page.evaluate(() => {
      const list = document.getElementById('loot-bundle-reveal-list');
      const rows = Array.from(list.children);
      return {
        visible: !document.getElementById('loot-view-bundle-reveal').hidden,
        spinHidden: document.getElementById('loot-view-spin').hidden,
        nearHidden: document.getElementById('loot-near-miss').hidden,
        rows: rows.length,
        gap: list.dataset.gapMs,
        rowH: rows[0]?.getBoundingClientRect().height ?? 0,
        width: document.querySelector('.loot-bundle-reveal').getBoundingClientRect().width,
        skipVisible: !document.getElementById('btn-loot-skip').hidden,
        closeHidden: document.getElementById('btn-loot-close').hidden,
      };
    });
    ok(revealStart.visible && revealStart.rows === 1, `en-343: reveal starts with one row (${revealStart.rows})`);
    ok(revealStart.spinHidden && revealStart.nearHidden, 'en-343: no wheel, strobing or near-miss');
    ok(revealStart.gap === '1200', `en-343: reveal gap 1.2 s (${revealStart.gap})`);
    ok(revealStart.rowH >= 48, `en-343: reveal row height >= 48 (${revealStart.rowH})`);
    ok(revealStart.width <= 343.5, `en-343: reveal width <= 343 (${revealStart.width})`);
    ok(revealStart.skipVisible && revealStart.closeHidden, 'en-343: Skip visible during reveal');

    await page.waitForTimeout(1350);
    const afterGap = await page.evaluate(() => {
      const rows = Array.from(document.getElementById('loot-bundle-reveal-list').children);
      return {
        count: rows.length,
        lefts: rows.map((r) => r.getBoundingClientRect().left),
        widths: rows.map((r) => r.getBoundingClientRect().width),
        heights: rows.map((r) => r.getBoundingClientRect().height),
        texts: rows.map((r) => r.textContent),
        refunds: rows.map((r) => r.dataset.refund),
        duplicates: rows.map((r) => r.dataset.duplicate),
      };
    });
    ok(afterGap.count === 2, `en-343: second row appears after 1.2 s (${afterGap.count})`);
    ok(afterGap.lefts.every((l) => Math.abs(l - afterGap.lefts[0]) < 1), 'en-343: reveal is a single column');
    ok(afterGap.widths.every((w) => Math.abs(w - afterGap.widths[0]) < 1), 'en-343: equal row widths');
    ok(afterGap.heights.every((h) => h >= 48), 'en-343: every row >= 48 px');
    for (let i = 0; i < afterGap.count; i++) {
      ok(afterGap.texts[i].length > 0, `en-343: row ${i} shows item and rarity`);
      if (afterGap.duplicates[i] === 'true') {
        ok(
          afterGap.texts[i].includes(exp.refund(Number(afterGap.refunds[i]).toLocaleString('en-US'))),
          `en-343: row ${i} shows duplicate refund (${afterGap.texts[i]})`,
        );
      }
    }

    await page.locator('#btn-loot-skip').click();
    await page.waitForFunction(() => !document.getElementById('loot-view-bundle-summary')?.hidden, { timeout: 5_000 });
    const summary = await page.evaluate(() => {
      const root = document.getElementById('loot-bundle-summary');
      return {
        title: root.querySelector('.loot-summary__title')?.textContent.trim(),
        total: document.getElementById('loot-bundle-summary-total')?.textContent.trim(),
        rarities: Array.from(document.querySelectorAll('.loot-bundle-summary__rarity')).map((r) => ({
          tier: r.dataset.tier,
          label: r.querySelector('span')?.textContent.trim(),
          count: Number(r.querySelector('b')?.textContent.trim()),
        })),
        refund: document.getElementById('loot-bundle-summary-refund')?.textContent.trim(),
        buttons: Array.from(root.querySelectorAll('button')).filter((b) => !b.hidden).map((b) => b.textContent.trim()),
        width: root.getBoundingClientRect().width,
        skipHidden: document.getElementById('btn-loot-skip').hidden,
        closeHidden: document.getElementById('btn-loot-close').hidden,
      };
    });
    ok(summary.title === exp.summary, `en-343: summary title (${summary.title})`);
    ok(summary.total === exp.total10, `en-343: summary total (${summary.total})`);
    ok(summary.rarities.length === 5, 'en-343: summary has 5 rarity rows');
    ok(summary.rarities.reduce((s, r) => s + r.count, 0) === 10, 'en-343: summary rarity counts sum to 10');
    ok(
      summary.rarities.every(
        (r, i) => r.label === [exp.tiers.common, exp.tiers.rare, exp.tiers.epic, exp.tiers.legendary, exp.tiers.secret][i],
      ),
      'en-343: summary rarity labels',
    );
    ok(summary.refund === exp.refund(afterOpen.loot.lastRefund.toLocaleString('en-US')), `en-343: summary refund (${summary.refund})`);
    ok(summary.buttons.length === 1 && summary.buttons[0] === exp.close, `en-343: one Close button (${summary.buttons.join(',')})`);
    ok(summary.width <= 343.5, `en-343: summary width <= 343 (${summary.width})`);
    ok(summary.skipHidden && summary.closeHidden, 'en-343: only Close shown on summary');
    await page.waitForTimeout(1300);
    ok(await page.evaluate(() => !document.getElementById('loot-view-bundle-summary')?.hidden), 'en-343: summary has no timer');

    await page.locator('#btn-loot-bundle-close').click();
    await page.waitForFunction(() => !document.getElementById('loot-view-open')?.hidden, { timeout: 5_000 });
    ok(await page.evaluate(() => document.getElementById('loot-view-bundle-summary').hidden), 'en-343: Close returns to shop');

    const resultSkinIds = afterOpen.loot.lastResults.map((r) => r.skinId);
    const savedSparks = afterOpen.save.sparks;
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', { timeout: 15_000 });
    const reloaded = await snap(page);
    ok(reloaded.save.sparks === savedSparks, `en-343: reload keeps saved SPARKS (${reloaded.save.sparks} vs ${savedSparks})`);
    ok(reloaded.save.stats.cratesOpened === 10, `en-343: reload does not repeat charge/grant (${reloaded.save.stats.cratesOpened})`);
    ok(resultSkinIds.every((id) => reloaded.save.owned.includes(id)), 'en-343: all caught items are in COLLECTION after reload');
    ok(stats.errors.length === 0, `en-343: no page errors (${stats.errors.join(' | ')})`);
    await context.close();
  }

  // -------------------------------------------------------------------------
  // 2. Short balance (400 SPARKS): confirm is disabled with shortfall; no charge. EN + zh, 343 + 1024.
  // -------------------------------------------------------------------------
  for (const vp of [
    { name: '343', width: 343, height: 720 },
    { name: '1024', width: 1024, height: 768 },
  ]) {
    for (const lang of ['en', 'zh']) {
      const exp = COPY[lang];
      const { context, page, stats } = await openApp({ width: vp.width, height: vp.height, lang, save: seedSave({ sparks: 400 }) });
      await openSheet(page);
      const sheetCopy = await page.evaluate(() => ({
        title: document.getElementById('shop-bundles-title')?.textContent.trim(),
        labels: Array.from(document.querySelectorAll('.shop-bundle-row__label')).map((n) => n.textContent.trim()),
        buttons: Array.from(document.querySelectorAll('.shop-bundle-row__open')).map((n) => n.textContent.trim()),
        overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
      }));
      ok(sheetCopy.title === exp.title, `${vp.name}-${lang}: Bundles title (${sheetCopy.title})`);
      ok(JSON.stringify(sheetCopy.labels) === JSON.stringify([exp.b3, exp.b10, exp.b25]), `${vp.name}-${lang}: bundle labels (${sheetCopy.labels.join(' | ')})`);
      ok(sheetCopy.buttons.every((b) => b === exp.open), `${vp.name}-${lang}: bundle Open labels`);
      ok(!sheetCopy.overflowX, `${vp.name}-${lang}: no horizontal overflow`);

      await page.locator('#btn-loot-open-ten').click();
      await page.waitForFunction(() => !document.getElementById('loot-bundle-confirm')?.hidden, { timeout: 5_000 });
      const short = await page.evaluate(() => {
        const b = document.getElementById('btn-loot-bundle-open');
        return {
          disabled: b.disabled,
          buttonText: b.textContent.trim(),
          shortText: document.getElementById('loot-bundle-confirm-short')?.textContent.trim(),
          shortHidden: document.getElementById('loot-bundle-confirm-short').hidden,
          oddsTitle: document.querySelector('#loot-bundle-confirm .loot-bundle-confirm__odds .eyebrow')?.textContent.trim(),
          tiers: Array.from(document.querySelectorAll('#loot-bundle-confirm-odds .loot-bundle-confirm__odds-row span')).map((s) => s.textContent.trim()),
          cancelText: document.getElementById('btn-loot-bundle-cancel')?.textContent.trim(),
          left: document.getElementById('loot-bundle-confirm-left')?.textContent.trim(),
        };
      });
      ok(short.disabled === true, `${vp.name}-${lang}: short confirm button disabled`);
      ok(short.buttonText === exp.open10, `${vp.name}-${lang}: confirm button label (${short.buttonText})`);
      ok(short.shortHidden === false && short.shortText === exp.short100, `${vp.name}-${lang}: short text ${exp.short100} (${short.shortText})`);
      ok(short.oddsTitle === exp.odds, `${vp.name}-${lang}: odds title (${short.oddsTitle})`);
      ok(
        JSON.stringify(short.tiers) ===
          JSON.stringify([exp.tiers.common, exp.tiers.rare, exp.tiers.epic, exp.tiers.legendary, exp.tiers.secret]),
        `${vp.name}-${lang}: tier labels (${short.tiers.join(',')})`,
      );
      ok(short.cancelText === exp.cancel, `${vp.name}-${lang}: cancel text (${short.cancelText})`);
      ok(short.left.includes('400'), `${vp.name}-${lang}: current balance shown (${short.left})`);
      await page.evaluate(() => document.getElementById('btn-loot-bundle-open').click());
      await page.waitForTimeout(200);
      const still = await snap(page);
      ok(still.save.sparks === 400, `${vp.name}-${lang}: no charge when short (${still.save.sparks})`);
      ok(still.save.stats.cratesOpened === 0, `${vp.name}-${lang}: no crates granted when short`);
      ok(await page.evaluate(() => !document.getElementById('loot-bundle-confirm')?.hidden), `${vp.name}-${lang}: confirm stays open when short`);
      await page.locator('#btn-loot-bundle-cancel').click();
      ok(await page.evaluate(() => document.getElementById('loot-bundle-confirm').hidden), `${vp.name}-${lang}: cancel closes confirm`);
      ok(await page.evaluate(() => !document.getElementById('shop-sheet').hidden), `${vp.name}-${lang}: cancel returns to crate sheet`);
      ok(stats.errors.length === 0, `${vp.name}-${lang}: no page errors`);
      await context.close();
    }
  }

  // -------------------------------------------------------------------------
  // 3. Exact price + Reduce Motion static rows + Skip one tap; Calm Play static rows; widths and zh.
  // -------------------------------------------------------------------------
  for (const scenario of [
    { name: '343-en-rm', width: 343, height: 720, lang: 'en', reduceMotion: true, calmPlay: false },
    { name: '1024-zh-calm', width: 1024, height: 768, lang: 'zh', reduceMotion: false, calmPlay: true },
  ]) {
    const exp = COPY[scenario.lang];
    const { context, page, stats } = await openApp({
      width: scenario.width,
      height: scenario.height,
      lang: scenario.lang,
      save: seedSave({ sparks: 150, reduceMotion: scenario.reduceMotion, calmPlay: scenario.calmPlay }),
      calmPlay: scenario.calmPlay,
    });
    await openSheet(page);
    await page.locator('#btn-loot-bundle-3').click();
    await page.waitForFunction(() => !document.getElementById('loot-bundle-confirm')?.hidden, { timeout: 5_000 });
    const confirm = await page.evaluate(() => ({
      title: document.getElementById('loot-bundle-confirm-title')?.textContent.trim(),
      total: document.getElementById('loot-bundle-confirm-total')?.textContent.trim(),
      left: document.getElementById('loot-bundle-confirm-left')?.textContent.trim(),
      button: document.getElementById('btn-loot-bundle-open')?.textContent.trim(),
      disabled: document.getElementById('btn-loot-bundle-open')?.disabled,
    }));
    ok(confirm.title === exp.b3, `${scenario.name}: confirm 3 crate label (${confirm.title})`);
    ok(confirm.total === (scenario.lang === 'en' ? 'Total: 150 SPARKS' : '总计：150 火花'), `${scenario.name}: confirm price (${confirm.total})`);
    ok(confirm.left === exp.left0 && confirm.disabled === false, `${scenario.name}: exact price allowed, SPARKS left 0 (${confirm.left})`);
    ok(confirm.button === exp.open3, `${scenario.name}: confirm button (${confirm.button})`);
    await page.locator('#btn-loot-bundle-open').click();
    await page.waitForFunction(() => !document.getElementById('loot-view-bundle-reveal')?.hidden, { timeout: 5_000 });
    const staticRows = await page.evaluate(() => {
      const rows = Array.from(document.getElementById('loot-bundle-reveal-list').children);
      const wrap = document.querySelector('.loot-bundle-reveal').getBoundingClientRect();
      return {
        count: rows.length,
        rows: rows.map((r) => ({
          h: r.getBoundingClientRect().height,
          w: r.getBoundingClientRect().width,
          left: r.getBoundingClientRect().left,
          anim: getComputedStyle(r).animationName,
          text: r.textContent,
          tier: r.dataset.tier,
        })),
        width: wrap.width,
        isStatic: document.getElementById('loot-bundle-reveal-list').classList.contains('is-static'),
        skipHidden: document.getElementById('btn-loot-skip').hidden,
      };
    });
    ok(staticRows.count === 3, `${scenario.name}: Reduce Motion/Calm shows all 3 static rows immediately (${staticRows.count})`);
    ok(staticRows.isStatic, `${scenario.name}: static reveal list class`);
    ok(staticRows.rows.every((r) => r.anim === 'none'), `${scenario.name}: static rows have no animation (${staticRows.rows.map((r) => r.anim).join(',')})`);
    ok(staticRows.rows.every((r) => r.h >= 48), `${scenario.name}: static rows >= 48 px`);
    ok(staticRows.rows.every((r) => Math.abs(r.left - staticRows.rows[0].left) < 1), `${scenario.name}: static reveal single column`);
    ok(
      staticRows.width <= (scenario.width < 600 ? 343.5 : 720.5),
      `${scenario.name}: reveal width ${scenario.width < 600 ? 343 : 720} (${staticRows.width})`,
    );
    ok(
      staticRows.rows.every((r) => Object.values(exp.tiers).some((t) => r.text.includes(t))),
      `${scenario.name}: rows show item and rarity`,
    );
    ok(staticRows.skipHidden === false, `${scenario.name}: Skip visible on static reveal`);
    await page.locator('#btn-loot-skip').click();
    await page.waitForFunction(() => !document.getElementById('loot-view-bundle-summary')?.hidden, { timeout: 5_000 });
    const sum = await page.evaluate(() => {
      const root = document.getElementById('loot-bundle-summary');
      return {
        title: root.querySelector('.loot-summary__title')?.textContent.trim(),
        total: document.getElementById('loot-bundle-summary-total')?.textContent.trim(),
        sum: Array.from(root.querySelectorAll('.loot-bundle-summary__rarity b')).reduce((s, b) => s + Number(b.textContent), 0),
        refund: document.getElementById('loot-bundle-summary-refund')?.textContent.trim(),
        button: root.querySelector('button')?.textContent.trim(),
        width: root.getBoundingClientRect().width,
      };
    });
    ok(sum.title === exp.summary, `${scenario.name}: summary title (${sum.title})`);
    ok(sum.total === exp.total3, `${scenario.name}: summary total (${sum.total})`);
    ok(sum.sum === 3, `${scenario.name}: summary counts 3`);
    ok(/Duplicate refund: \d[\d,]* SPARKS|重复返还：\d[\d,]* 火花/.test(sum.refund), `${scenario.name}: summary refund line (${sum.refund})`);
    ok(sum.button === exp.close, `${scenario.name}: summary Close (${sum.button})`);
    ok(
      sum.width <= (scenario.width < 600 ? 343.5 : 720.5),
      `${scenario.name}: summary width ${scenario.width < 600 ? 343 : 720} (${sum.width})`,
    );
    const afterExact = await snap(page);
    ok(afterExact.loot.lastSpent === 150, `${scenario.name}: charged exactly 150 (${afterExact.loot.lastSpent})`);
    ok(afterExact.save.sparks >= 0, `${scenario.name}: SPARKS >= 0 after exact-price bundle (${afterExact.save.sparks})`);
    await page.locator('#btn-loot-bundle-close').click();
    await page.waitForFunction(() => !document.getElementById('loot-view-open')?.hidden, { timeout: 5_000 });
    ok(stats.errors.length === 0, `${scenario.name}: no page errors`);
    await context.close();
  }

  // -------------------------------------------------------------------------
  // 4. Normal calm timing: rows arrive 1.2 s apart and summary follows without Skip.
  // -------------------------------------------------------------------------
  {
    const { context, page, stats } = await openApp({ width: 343, height: 720, lang: 'en', save: seedSave({ sparks: 150 }) });
    await openSheet(page);
    await page.locator('#btn-loot-bundle-3').click();
    await page.waitForFunction(() => !document.getElementById('loot-bundle-confirm')?.hidden, { timeout: 5_000 });
    await page.locator('#btn-loot-bundle-open').click();
    await page.waitForFunction(() => !document.getElementById('loot-view-bundle-reveal')?.hidden, { timeout: 5_000 });
    const t0 = Date.now();
    const rowTimes = [0];
    await page.waitForFunction(() => document.getElementById('loot-bundle-reveal-list').children.length >= 2, { timeout: 3_000 });
    rowTimes.push(Date.now() - t0);
    await page.waitForFunction(() => document.getElementById('loot-bundle-reveal-list').children.length >= 3, { timeout: 3_000 });
    rowTimes.push(Date.now() - t0);
    await page.waitForFunction(() => !document.getElementById('loot-view-bundle-summary')?.hidden, { timeout: 3_000 });
    const summaryTime = Date.now() - t0;
    const gap1 = rowTimes[1] - rowTimes[0];
    const gap2 = rowTimes[2] - rowTimes[1];
    const gap3 = summaryTime - rowTimes[2];
    ok(gap1 >= 1050 && gap1 <= 1650, `en-343: first gap about 1.2 s (${gap1} ms)`);
    ok(gap2 >= 1050 && gap2 <= 1650, `en-343: second gap about 1.2 s (${gap2} ms)`);
    ok(gap3 >= 1050 && gap3 <= 1750, `en-343: summary follows the last 1.2 s gap (${gap3} ms)`);
    ok(stats.errors.length === 0, 'en-343: timing scenario no page errors');
    await context.close();
  }

  // -------------------------------------------------------------------------
  // 5. App closed during reveal: items were already saved; no repeat charge.
  // -------------------------------------------------------------------------
  {
    const { context, page, stats } = await openApp({ width: 343, height: 720, lang: 'en', save: seedSave({ sparks: 150 }) });
    await openSheet(page);
    await page.locator('#btn-loot-bundle-3').click();
    await page.waitForFunction(() => !document.getElementById('loot-bundle-confirm')?.hidden, { timeout: 5_000 });
    await page.locator('#btn-loot-bundle-open').click();
    await page.waitForFunction(() => !document.getElementById('loot-view-bundle-reveal')?.hidden, { timeout: 5_000 });
    const atGrant = await snap(page);
    ok(atGrant.save.stats.cratesOpened === 3, 'close-during-reveal: all 3 crates saved at grant');
    const resultIds = atGrant.loot.lastResults.map((r) => r.skinId);
    await page.waitForTimeout(150);
    await page.close();
    const page2 = await context.newPage();
    page2.setDefaultTimeout(12_000);
    const errors2 = [];
    page2.on('pageerror', (err) => errors2.push(String(err && err.message ? err.message : err)));
    await page2.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
    await page2.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', { timeout: 15_000 });
    const reopened = await snap(page2);
    ok(reopened.screen === 'menu', `close-during-reveal: app boots to menu, no auto-reveal (${reopened.screen})`);
    ok(reopened.save.sparks === atGrant.save.sparks, `close-during-reveal: no repeat charge (${reopened.save.sparks} vs ${atGrant.save.sparks})`);
    ok(reopened.save.stats.cratesOpened === 3, 'close-during-reveal: still 3 crates opened');
    ok(resultIds.every((id) => reopened.save.owned.includes(id)), 'close-during-reveal: items already in COLLECTION');
    ok(errors2.length === 0 && stats.errors.length === 0, 'close-during-reveal: no page errors');
    await context.close();
  }

  // -------------------------------------------------------------------------
  // 6. No red in bundle controls / rows.
  // -------------------------------------------------------------------------
  {
    const { context, page, stats } = await openApp({ width: 343, height: 720, lang: 'en', save: seedSave({ sparks: 150 }) });
    await openSheet(page);
    await page.locator('#btn-loot-bundle-3').click();
    await page.waitForFunction(() => !document.getElementById('loot-bundle-confirm')?.hidden, { timeout: 5_000 });
    const colors = await page.evaluate(() => {
      const ids = ['btn-loot-bundle-open', 'btn-loot-bundle-cancel'];
      const els = [
        ...ids.map((id) => document.getElementById(id)),
        ...Array.from(document.querySelectorAll('.shop-bundle-row__open')),
        document.getElementById('loot-bundle-confirm-title'),
        document.getElementById('loot-bundle-confirm-short'),
      ];
      return els.map((el) => {
        const cs = getComputedStyle(el);
        return { color: cs.color, bg: cs.backgroundColor, border: cs.borderColor };
      });
    });
    for (const c of colors) {
      ok(!isReddish(c.color) && !isReddish(c.bg) && !isReddish(c.border), `no red in bundle controls (${JSON.stringify(c)})`);
    }
    ok(stats.errors.length === 0, 'colors scenario no page errors');
    await context.close();
  }

  // -------------------------------------------------------------------------
  // 7. Phone fit: OPEN 10 CRATES never clips and all ten reveal rows are reachable.
  // -------------------------------------------------------------------------
  for (const vp of [
    { name: '320x568', width: 320, height: 568 },
    { name: '360x640', width: 360, height: 640 },
    { name: '390x844', width: 390, height: 844 },
  ]) {
    const { context, page, stats } = await openApp({
      width: vp.width,
      height: vp.height,
      lang: 'en',
      save: seedSave({ sparks: 1000, reduceMotion: true }),
    });
    await openSheet(page);
    await page.locator('#btn-loot-open-ten').click();
    await page.waitForFunction(() => !document.getElementById('loot-bundle-confirm')?.hidden, { timeout: 5_000 });
    const scope = `${vp.name}-bundle`;
    const confirm = await page.evaluate(() => {
      const btn = document.getElementById('btn-loot-bundle-open');
      const sheet = document.querySelector('.loot-bundle-confirm__sheet');
      const r = btn.getBoundingClientRect();
      const sr = sheet.getBoundingClientRect();
      return {
        label: btn.innerText.replace(/\s+/g, ' ').trim(),
        scrollW: btn.scrollWidth,
        clientW: btn.clientWidth,
        scrollH: btn.scrollHeight,
        clientH: btn.clientHeight,
        top: r.top,
        bottom: r.bottom,
        h: r.height,
        sheetTop: sr.top,
        sheetBottom: sr.bottom,
        sheetScrollH: sheet.scrollHeight,
        sheetClientH: sheet.clientHeight,
        vw: innerWidth,
        vh: innerHeight,
        docSW: document.documentElement.scrollWidth,
      };
    });
    ok(confirm.label === 'OPEN 10 CRATES', `${scope}: confirm label keeps OPEN 10 CRATES (${confirm.label})`);
    ok(
      confirm.scrollW <= confirm.clientW + 1,
      `${scope}: OPEN 10 CRATES is not clipped (scrollW ${confirm.scrollW} <= clientW ${confirm.clientW})`,
    );
    ok(
      confirm.scrollH <= confirm.clientH + 1,
      `${scope}: confirm label is not clipped vertically (scrollH ${confirm.scrollH} <= clientH ${confirm.clientH})`,
    );
    ok(confirm.h >= 44, `${scope}: confirm button stays >= 44 px tall (${confirm.h})`);
    ok(
      confirm.top >= -0.5 && confirm.bottom <= vp.height + 0.5,
      `${scope}: confirm button stays in the viewport (${confirm.top.toFixed(1)}-${confirm.bottom.toFixed(1)} / ${vp.height})`,
    );
    ok(
      confirm.sheetTop >= -0.5 && confirm.sheetBottom <= vp.height + 0.5,
      `${scope}: confirm sheet stays in the viewport (${confirm.sheetTop.toFixed(1)}-${confirm.sheetBottom.toFixed(1)} / ${vp.height})`,
    );
    ok(
      confirm.sheetScrollH <= confirm.sheetClientH + 1,
      `${scope}: confirm sheet needs no hidden scroll (${confirm.sheetScrollH}/${confirm.sheetClientH})`,
    );
    ok(confirm.docSW <= confirm.vw + 1, `${scope}: no page horizontal overflow (${confirm.docSW}/${confirm.vw})`);

    await page.locator('#btn-loot-bundle-open').click();
    await page.waitForFunction(() => !document.getElementById('loot-view-bundle-reveal')?.hidden, { timeout: 5_000 });
    await page.waitForFunction(() => document.getElementById('loot-bundle-reveal-list')?.children.length === 10, {
      timeout: 5_000,
    });
    const reveal = await page.evaluate(() => {
      const list = document.getElementById('loot-bundle-reveal-list');
      const view = document.getElementById('loot-view-bundle-reveal');
      const rows = [...list.children];
      const lr = list.getBoundingClientRect();
      const first = rows[0].getBoundingClientRect();
      const last = rows[rows.length - 1].getBoundingClientRect();
      return {
        count: rows.length,
        overflowY: getComputedStyle(list).overflowY,
        clientH: list.clientHeight,
        scrollH: list.scrollHeight,
        firstH: first.height,
        lastBottom: last.bottom,
        vw: innerWidth,
        vh: innerHeight,
        docSW: document.documentElement.scrollWidth,
      };
    });
    ok(reveal.count === 10, `${scope}: ten reveal rows render (${reveal.count})`);
    ok(reveal.overflowY === 'auto' || reveal.overflowY === 'scroll', `${scope}: reveal list is a scrolling container (${reveal.overflowY})`);
    ok(reveal.firstH >= 44, `${scope}: reveal rows stay at least 44 px tall (${reveal.firstH})`);
    ok(reveal.docSW <= reveal.vw + 1, `${scope}: reveal has no page horizontal overflow (${reveal.docSW}/${reveal.vw})`);
    if (vp.height >= 640) {
      ok(
        reveal.scrollH <= reveal.clientH + 1,
        `${scope}: all ten reveal rows fit without scroll (${reveal.scrollH}/${reveal.clientH})`,
      );
      ok(
        reveal.lastBottom <= vp.height + 0.5,
        `${scope}: tenth reveal row is inside the viewport (${reveal.lastBottom.toFixed(1)} <= ${vp.height})`,
      );
    } else {
      ok(
        reveal.scrollH > reveal.clientH,
        `${scope}: short phone uses the reveal list scroll (${reveal.scrollH}/${reveal.clientH})`,
      );
      await page.evaluate(() => {
        const list = document.getElementById('loot-bundle-reveal-list');
        list.scrollTop = list.scrollHeight;
      });
      const last = await page.evaluate(() => {
        const list = document.getElementById('loot-bundle-reveal-list');
        const row = list.children[list.children.length - 1].getBoundingClientRect();
        const lr = list.getBoundingClientRect();
        return { top: row.top, bottom: row.bottom, listTop: lr.top, listBottom: lr.bottom, vh: innerHeight };
      });
      ok(
        last.top >= last.listTop - 0.5 && last.bottom <= last.listBottom + 0.5,
        `${scope}: tenth row reaches the list viewport when scrolled (${last.top.toFixed(1)}-${last.bottom.toFixed(1)} in ${last.listTop.toFixed(1)}-${last.listBottom.toFixed(1)})`,
      );
      ok(
        last.bottom <= last.vh + 0.5,
        `${scope}: tenth row reaches the screen when scrolled (${last.bottom.toFixed(1)} <= ${last.vh})`,
      );
    }
    ok(stats.errors.length === 0, `${scope}: no page errors (${stats.errors.join('; ')})`);
    await context.close();
  }

  const apiTotal = networkErrors.reduce((sum, s) => sum + s.apiCalls, 0);
  const externalTotal = networkErrors.reduce((sum, s) => sum + s.external, 0);
  ok(apiTotal === 0 && externalTotal === 0, `no API or external requests during bundle flow (api ${apiTotal}, external ${externalTotal})`);
} finally {
  server.kill('SIGTERM');
  await new Promise((r) => setTimeout(r, 250));
  await browser.close();
}

if (failed > 0) {
  console.error(`\n${failed} FAILED out of ${checks} checks`);
  process.exit(1);
}
console.log(`PASS: ${checks} checks`);
