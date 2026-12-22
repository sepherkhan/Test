#!/usr/bin/env node
/** PASS I browser check: labels, hidden canvas, focus, live region, EN/zh, 343/1024, Reduce Motion on/off. */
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-voiceover.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-voiceover');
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
const PORT = Number(process.env.VOICEOVER_PORT || 3226);
const base = `http://127.0.0.1:${PORT}`;
const localVite = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
const viteBin = fs.existsSync(localVite) ? localVite : path.resolve(ROOT, '..', '..', 'node_modules', 'vite', 'bin', 'vite.js');
const server = spawn(process.execPath, [viteBin, '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
  cwd: ROOT,
  stdio: ['ignore', 'pipe', 'pipe'],
  env: libEnv(),
});
let serverLog = '';
server.stdout.on('data', (d) => (serverLog += d.toString()));
server.stderr.on('data', (d) => (serverLog += d.toString()));
async function waitForServer() {
  for (let i = 0; i < 140; i++) {
    if (server.exitCode !== null) throw new Error(`vite exited early:\n${serverLog}`);
    try {
      const res = await fetch(base + '/', { cache: 'no-store' });
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`vite did not start:\n${serverLog}`);
}
await waitForServer();

const NOW = Date.UTC(2026, 11, 18, 10, 0, 0);
const SEED = {
  v: 3,
  best: 18420,
  sparks: 120,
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
const TX = {
  en: {
    continuePrefix: 'Continue:',
    today: 'Today',
    calmOn: 'Calm Play, on',
    calmOff: 'Calm Play, off',
    textLarge: 'Text size, Large',
    sfx: (n) => `SFX ${n}%`,
    openTopic: 'Open topic: Basics',
    close: 'Close',
    back: 'Back',
    backTopics: 'Back to Topics',
    search: 'Search skins',
    owned: 'owned',
    equipped: 'equipped',
    favourite: 'favourite',
    odds: 'Crate odds',
    openCrate: 'Open 1 crate',
    openCrates: (n) => `Open ${n} crates`,
    pause: 'Pause',
    score: (n) => `Score ${n}`,
    end: /^Infinite\. Score 48,250\. Best [\d,]+\.( New best\.)?$/,
  },
  zh: {
    continuePrefix: '继续：',
    today: '今日',
    calmOn: '平静模式，开',
    calmOff: '平静模式，关',
    textLarge: '字号，大',
    sfx: (n) => `音效 ${n}%`,
    openTopic: '打开主题：基础玩法',
    close: '关闭',
    back: '返回',
    backTopics: '返回目录',
    search: '搜索皮肤',
    owned: '已拥有',
    equipped: '已装备',
    favourite: '已收藏',
    odds: '宝箱概率',
    openCrate: '打开 1 个宝箱',
    openCrates: (n) => `打开 ${n} 个宝箱`,
    pause: '暂停',
    score: (n) => `分数 ${n}`,
    end: /^无尽模式。分数 48,250。最佳 [\d,]+。(新最佳成绩。)?$/,
  },
};
function initScript(lang) {
  const save = { ...SEED };
  return `(() => { try {
    localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
    localStorage.setItem('neonDodge.save', JSON.stringify(${JSON.stringify(save)}));
    localStorage.setItem('neonDodge.save.backup', JSON.stringify(${JSON.stringify(save)}));
    localStorage.setItem('nd.newsSeen', 'passD-1');
    localStorage.setItem('nd.st.last', 'inf');
    localStorage.setItem('nd.st.history', JSON.stringify([{ mode: 'campaign', level: 3, score: 1200, date: '2026-12-18' }]));
    localStorage.removeItem('neonDodge.leaderboard');
    localStorage.removeItem('neonDodge.blockedNames');
  } catch (e) {} })();`;
}
let checks = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  checks++;
}
function eq(a, b, msg) {
  assert.equal(a, b, `${msg} (got ${JSON.stringify(a)}, expected ${JSON.stringify(b)})`);
  checks++;
}

async function openApp(browser, { width, lang, reducedMotion }) {
  const isMobile = width < 600;
  const context = await browser.newContext({
    viewport: { width, height: width === 343 ? 740 : 768 },
    isMobile,
    hasTouch: isMobile,
    deviceScaleFactor: 1,
  });
  await context.addInitScript(initScript(lang));
  const page = await context.newPage();
  await page.emulateMedia({ reducedMotion });
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !msg.text().includes('Failed to load resource')) errors.push(msg.text());
  });
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15_000,
  });
  return { context, page, errors };
}
const activeId = (page) => page.evaluate(() => document.activeElement?.id ?? '');
const liveText = (page) => page.evaluate(() => document.getElementById('sr-live')?.textContent ?? '');

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });
try {
  for (const width of [343, 1024]) {
    for (const lang of ['en', 'zh']) {
      for (const reducedMotion of ['no-preference', 'reduce']) {
        const scope = `${lang} ${width}px RM=${reducedMotion}`;
        const tx = TX[lang];
        const { context, page, errors } = await openApp(browser, { width, lang, reducedMotion });
        try {
          // 1. Canvas hidden; every visible button has a name; one live region.
          const baseSnap = await page.evaluate(() => {
            const canvas = document.getElementById('game');
            const visible = (el) => el.offsetParent !== null || el.getClientRects().length > 0;
            const buttons = Array.from(document.querySelectorAll('button')).filter(visible);
            const unnamed = buttons
              .filter((b) => !(b.getAttribute('aria-label') || '').trim() && !(b.textContent || '').trim())
              .map((b) => b.id || b.className);
            const liveNodes = Array.from(document.querySelectorAll('[aria-live="polite"], [role="status"]')).filter(
              (el) => el.id !== 'sr-live' && el.getAttribute('aria-live') !== 'off',
            );
            return {
              canvasHidden: canvas?.getAttribute('aria-hidden'),
              canvasRole: canvas?.getAttribute('role'),
              unnamed,
              liveCount: liveNodes.length + (document.getElementById('sr-live') ? 1 : 0), liveIds: liveNodes.map((el) => el.id || el.className || el.tagName),
              srLive: document.getElementById('sr-live')?.getAttribute('aria-live'),
              positiveTab: Array.from(document.querySelectorAll('[tabindex]')).filter((el) => Number(el.getAttribute('tabindex')) > 0).length,
              keys: Object.keys(localStorage).sort(),
            };
          });
          eq(baseSnap.canvasHidden, 'true', `${scope}: playfield canvas hidden`);
          eq(baseSnap.canvasRole, 'presentation', `${scope}: canvas is presentation`);
          eq(baseSnap.unnamed.length, 0, `${scope}: every visible button has a name (${baseSnap.unnamed.join(',')})`);
          eq(baseSnap.liveCount, 1, `${scope}: exactly one polite live region (${baseSnap.liveIds.join(',')})`);
          eq(baseSnap.srLive, 'polite', `${scope}: live region is polite`);
          eq(baseSnap.positiveTab, 0, `${scope}: no positive tabindex`);
          ok(baseSnap.keys.includes('neonDodge.save'), `${scope}: save exists`);

          // 2. Home focus order + Continue label + Today.
          const home = await page.evaluate(() => {
            const cont = document.getElementById('btn-home-continue');
            const ids = Array.from(document.querySelectorAll('#screen-menu button, #screen-menu a[href], #screen-menu input'))
              .filter((el) => el.offsetParent !== null && !el.hidden && !el.disabled && el.tabIndex >= 0 && el.closest('#screen-menu'))
              .map((el) => el.id);
            return { contLabel: cont?.getAttribute('aria-label') ?? '', contHidden: cont?.hidden, ids, today: document.getElementById('btn-daily')?.getAttribute('aria-label') };
          });
          ok(!home.contHidden, `${scope}: Continue is visible`);
          ok(home.contLabel.startsWith(tx.continuePrefix), `${scope}: Continue label starts with ${tx.continuePrefix} (${home.contLabel})`);
          eq(home.today, tx.today, `${scope}: Today card label`);
          const order = ['btn-lang', 'btn-sound', 'btn-home-play', 'btn-home-continue', 'btn-start', 'btn-campaign', 'btn-quick', 'btn-duel', 'btn-daily'].map((id) => home.ids.indexOf(id));
          ok(order.every((i) => i >= 0), `${scope}: home controls present`);
          ok(
            order[0] < order[1] && order[1] < order[2] && order[2] < order[3] && order[3] < order[4] && order[4] < order[5] && order[5] < order[6] && order[6] < order[7] && order[7] < order[8],
            `${scope}: Home reading order utilities -> Play -> Continue -> modes -> Today (${JSON.stringify(order)})`,
          );
          await page.evaluate(() => document.activeElement?.blur());
          await page.keyboard.press('Tab');
          const ring = await page.evaluate(() => {
            const el = document.activeElement;
            const cs = getComputedStyle(el);
            return { id: el?.id ?? '', width: cs.outlineWidth, style: cs.outlineStyle, color: cs.outlineColor };
          });
          eq(ring.id, 'btn-lang', `${scope}: Tab starts on top-left utility control`);
          ok(
            ring.width === '3px' && ring.style === 'solid' && (ring.color === 'rgb(53, 242, 255)' || ring.color.toLowerCase() === '#35f2ff'),
            `${scope}: focus ring is 3px #35F2FF (${ring.width} ${ring.style} ${ring.color})`,
          );

          // 3. Settings labels, toggles, sliders, large text, Stats, Help, return focus.
          await page.locator('#btn-settings').click();
          await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'settings');
          eq(await activeId(page), 'set-title', `${scope}: Settings opens with focus on title`);
          eq(await page.locator('#btn-settings-close').getAttribute('aria-label'), tx.back, `${scope}: Settings Back label`);
          eq(await page.locator('#set-calm-play').getAttribute('aria-label'), tx.calmOff, `${scope}: Calm Play off label`);
          await page.locator('#set-calm-play').evaluate((el) => el.click());
          eq(await page.locator('#set-calm-play').getAttribute('aria-label'), tx.calmOn, `${scope}: Calm Play on label after toggle`);
          eq(await liveText(page), tx.calmOn, `${scope}: toggle announced once`);
          await page.locator('#set-calm-play').evaluate((el) => el.click());
          eq(await liveText(page), tx.calmOff, `${scope}: toggle off announced once`);
          await page.locator('#set-end-summary').evaluate((el) => el.click());
          eq(
            await page.locator('#set-end-summary').getAttribute('aria-label'),
            lang === 'zh' ? '朗读结算，开' : 'Spoken end summary, on',
            `${scope}: Spoken end summary toggle on label`,
          );
          eq(await page.locator('#set-text-l').getAttribute('aria-label'), tx.textLarge, `${scope}: Text size Large label`);
          await page.locator('#set-text-l').click();
          eq(await liveText(page), tx.textLarge, `${scope}: text size change announced once`);
          eq(await page.locator('#set-vol-sfx').getAttribute('aria-label'), tx.sfx(70), `${scope}: SFX slider name`);
          eq(await page.locator('#set-vol-sfx').getAttribute('aria-valuetext'), '70%', `${scope}: SFX slider value text`);
          await page.locator('#set-vol-sfx').evaluate((el) => {
            el.value = '55';
            el.dispatchEvent(new Event('input', { bubbles: true }));
          });
          eq(await page.locator('#set-vol-sfx').getAttribute('aria-label'), tx.sfx(55), `${scope}: SFX slider updates to 55`);
          const overflowSettings = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
          ok(overflowSettings <= 1, `${scope}: Settings no horizontal clip at ${width} (${overflowSettings})`);

          await page.locator('#set-stats-btn').click();
          await page.waitForFunction(() => !document.getElementById('stats-page').hidden);
          eq(await activeId(page), 'stats-title', `${scope}: Stats opens with title focus`);
          eq(await page.locator('#stats-recent-title').textContent(), lang === 'zh' ? '最近记录' : 'Recent runs', `${scope}: Recent runs label`);
          eq(await page.locator('#btn-runs-clear').textContent(), lang === 'zh' ? '清除记录' : 'Clear runs', `${scope}: Clear runs label`);
          await page.locator('#btn-runs-clear').click();
          eq(await activeId(page), 'btn-runs-clear-confirm', `${scope}: clear runs asks for confirm`);
          await page.locator('#btn-runs-clear-confirm').click();
          eq(await activeId(page), 'stats-runs-empty', `${scope}: clear runs moves focus to empty state`);
          eq(await liveText(page), lang === 'zh' ? '已清除最近记录。' : 'Recent runs cleared.', `${scope}: clear runs announced once`);
          await page.locator('#btn-stats-close').click();
          eq(await activeId(page), 'set-stats-btn', `${scope}: Stats close returns to opener row`);

          // 4. Help: Topics, open topic focus title, Back to Topics, Close returns opener.
          await page.locator('#btn-help').click();
          await page.waitForFunction(() => !document.getElementById('help-sheet').hidden);
          eq(await activeId(page), 'help-title', `${scope}: Help opens with title focus`);
          eq(await page.locator('#btn-help-close').getAttribute('aria-label'), tx.close, `${scope}: Help Close label`);
          eq(await page.locator('.help-index__link').first().getAttribute('aria-label'), tx.openTopic, `${scope}: Open topic label`);
          await page.locator('.help-index__link').first().click();
          eq(await page.evaluate(() => document.activeElement?.closest('#help-topic-1')?.id ?? ''), 'help-topic-1', `${scope}: open topic focus goes to topic title`);
          eq(await page.locator('#btn-help-back-topics').isVisible(), true, `${scope}: Back to Topics shown`);
          eq(await page.locator('#btn-help-back-topics').getAttribute('aria-label'), tx.backTopics, `${scope}: Back to Topics label`);
          await page.locator('#btn-help-back-topics').click();
          eq(await activeId(page), 'help-index-title', `${scope}: Back to Topics returns focus to Topics`);
          await page.locator('#btn-help-close').click();
          eq(await activeId(page), 'btn-help', `${scope}: Help close returns to opener row`);

          // Close Settings: focus returns to Home Continue.
          await page.locator('#btn-settings-close').click();
          await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu');
          eq(await activeId(page), 'btn-home-continue', `${scope}: closing Settings returns focus to Continue`);

          // 5. Collection: search, card states, chips, detail focus return, no clip at 343 Large.
          await page.locator('#btn-collection').click();
          await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'collection');
          eq(await activeId(page), 'collection-title', `${scope}: Collection opens with title focus`);
          eq(await page.locator('#collection-search').getAttribute('aria-label'), tx.search, `${scope}: Search skins label`);
          const tileState = await page.evaluate(() => {
            const tile = document.querySelector('.col-tile[data-skin="ship-starhopper"]');
            const open = tile?.querySelector('.col-tile__open');
            const star = tile?.querySelector('.col-tile__star');
            const chips = Array.from(document.querySelectorAll('#collection-filters [data-filter]')).map((b) => b.getAttribute('aria-pressed'));
            const r = tile?.getBoundingClientRect();
            return { label: open?.getAttribute('aria-label') ?? '', star: !!star, chips, overflow: document.documentElement.scrollWidth - innerWidth, tileW: r?.width ?? 0 };
          });
          ok(tileState.label.includes(tx.owned) && tileState.label.includes(tx.equipped), `${scope}: card reads owned and equipped (${tileState.label})`);
          ok(tileState.chips.every((v) => v === 'true' || v === 'false'), `${scope}: collection chips read pressed`);
          ok(tileState.overflow <= 1 && tileState.tileW > 0, `${scope}: Collection no clip at 343 Large (${tileState.overflow})`);
          if (tileState.star) {
            await page.locator('.col-tile[data-skin="ship-starhopper"] .col-tile__star').click();
            const favLabel = await page.locator('.col-tile[data-skin="ship-starhopper"] .col-tile__open').getAttribute('aria-label');
            ok(favLabel.includes(tx.favourite), `${scope}: favourite state read (${favLabel})`);
          }
          await page.locator('.col-tile[data-skin="ship-starhopper"] .col-tile__open').click();
          eq(await activeId(page), 'collection-detail-name', `${scope}: skin detail focuses its title`);
          await page.locator('#btn-collection-detail-close').click();
          const returned = await page.evaluate(() => document.activeElement?.closest('.col-tile')?.dataset.skin ?? '');
          eq(returned, 'ship-starhopper', `${scope}: closing skin detail returns focus to same card`);
          await page.locator('#btn-collection-back').click();
          await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu');
          eq(await activeId(page), 'btn-home-continue', `${scope}: closing Collection returns focus to Continue`);

          // 6. Shop (crate picker opens from menu): labels, odds text, confirm trap, close returns opener.
          await page.locator('#btn-shop').click();
          await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'loot');
          eq(await activeId(page), 'loot-title', `${scope}: Shop opens with title focus`);
          eq(await page.locator('#btn-loot-open-one').getAttribute('aria-label'), tx.openCrate, `${scope}: Open 1 crate label`);
          eq(await page.locator('#btn-loot-open-ten').getAttribute('aria-label'), tx.openCrates(10), `${scope}: Open 10 crates label`);
          await page.locator('.shop-tile').first().click();
          await page.waitForFunction(() => !document.getElementById('shop-sheet').hidden);
          eq(await activeId(page), 'shop-sheet-title', `${scope}: crate sheet focuses title`);
          eq(await page.locator('#shop-odds-panel').getAttribute('aria-label'), tx.odds, `${scope}: odds panel label`);
          const oddsText = await page.locator('#shop-odds-body').textContent();
          ok((oddsText ?? '').includes('%'), `${scope}: odds read as text`);
          for (let i = 0; i < 5; i++) {
            await page.keyboard.press('Tab');
            ok(await page.evaluate(() => !!document.activeElement?.closest('#shop-sheet')), `${scope}: crate sheet traps focus (${i})`);
          }
          await page.locator('#btn-shop-sheet-close').click();
          eq(await page.evaluate(() => !!document.activeElement?.classList.contains('shop-tile')), true, `${scope}: crate sheet close returns focus to opener tile`);
          await page.locator('#btn-loot-close').click();
          await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu');
          ok(['btn-shop', 'btn-home-continue'].includes(await activeId(page)), `${scope}: closing Shop returns focus to Continue or opener (${await activeId(page)})`);

          // 7. Run HUD: Pause first, score not live, pause score once, end summary once, Restart silent.
          await page.locator('#btn-start').click();
          await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'playing');
          await page.waitForTimeout(reducedMotion === 'reduce' ? 80 : 500);
          const hud = await page.evaluate(() => {
            const visible = (el) => el.offsetParent !== null || el.getClientRects().length > 0;
            const focusables = Array.from(document.querySelectorAll('button, a[href], input, select, textarea, [tabindex]')).filter(
              (el) => visible(el) && !el.disabled && el.tabIndex >= 0 && el.getAttribute('aria-hidden') !== 'true' && !el.closest('[hidden]') && el.getAttribute('aria-disabled') !== 'true',
            );
            const pause = document.getElementById('btn-pause');
            const r = pause?.getBoundingClientRect();
            const top = r ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
            return {
              first: focusables[0]?.id,
              pauseLabel: pause?.getAttribute('aria-label'),
              onTop: top?.id || top?.closest('button')?.id || '',
              scoreLive: document.getElementById('hud-score')?.getAttribute('aria-live'),
            };
          });
          eq(hud.first, 'btn-pause', `${scope}: Pause is first focus stop in run`);
          eq(hud.pauseLabel, tx.pause, `${scope}: Pause label`);
          ok(hud.onTop === 'btn-pause' && !hud.onTop.startsWith('game'), `${scope}: Pause is not covered by canvas (${hud.onTop})`);
          eq(hud.scoreLive, 'off', `${scope}: score is not a live region`);
          await page.evaluate(() => window.__neonDodge.debugSetScore(1234));
          await page.waitForFunction(() => document.getElementById('hud-score')?.getAttribute('aria-label') !== 'Score 0' && document.getElementById('hud-score')?.getAttribute('aria-label') !== '分数 0', { timeout: 3000 });
          const liveScoreLabel = await page.locator('#hud-score').getAttribute('aria-label');
          ok((lang === 'zh' ? /^分数 [\d,]+$/ : /^Score [\d,]+$/).test(liveScoreLabel) && liveScoreLabel !== tx.score('0'), `${scope}: score aria-label updates in background (${liveScoreLabel})`);
          const during = await liveText(page);
          ok(!/Score|分数/.test(during), `${scope}: score update is not announced during play (${during})`);
          await page.locator('#btn-pause').click();
          await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'paused');
          eq(await activeId(page), 'pause-title', `${scope}: pause opens with title focus`);
          const pausedScore = await page.locator('#hud-score').getAttribute('aria-label');
          eq(await liveText(page), pausedScore, `${scope}: score announced once on pause`);
          ok((lang === 'zh' ? /^分数 [\d,]+$/ : /^Score [\d,]+$/).test(pausedScore), `${scope}: paused score format (${pausedScore})`);
          await page.keyboard.press('Tab');
          eq(await activeId(page), 'btn-resume', `${scope}: pause focus order starts Resume`);
          const pauseOrder = await page.evaluate(() => {
            const visible = (el) => el.offsetParent !== null && !el.hidden && !el.disabled && el.tabIndex >= 0;
            return Array.from(document.querySelectorAll('#screen-pause .pause-actions button')).filter(visible).slice(0, 3).map((b) => b.id);
          });
          ok(pauseOrder[0] === 'btn-resume' && pauseOrder.includes('btn-menu-pause'), `${scope}: pause order Resume -> ... -> Quit (${pauseOrder.join(',')})`);
          await page.locator('#btn-resume').click();
          await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'playing');
          eq(await activeId(page), 'btn-pause', `${scope}: closing pause returns focus to Pause`);
          eq(await liveText(page), '', `${scope}: old pause score cleared on resume`);

          await page.evaluate(() => window.__neonDodge.debugKill(48250));
          await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'gameover', { timeout: 4000 });
          await page.waitForFunction(() => (document.getElementById('sr-live')?.textContent ?? '') !== '', { timeout: 2000 });
          const summary = await liveText(page);
          ok(tx.end.test(summary), `${scope}: end summary spoken once (${summary})`);
          const endActive = await activeId(page);
          eq(endActive, 'over-title', `${scope}: end card focuses its title (${endActive})`);
          eq(await page.locator('#btn-over-close').getAttribute('aria-label'), tx.close, `${scope}: run-end Close icon is named Close`);
          await page.waitForTimeout(220);
          await page.evaluate(() => document.getElementById('btn-restart')?.click());
          await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'playing');
          const afterRestart = await liveText(page);
          ok(afterRestart !== summary && !afterRestart.includes('48,250'), `${scope}: Restart does not repeat end summary (${afterRestart})`);
          await page.evaluate(() => window.__neonDodge.debugKill(12345));
          await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'gameover', { timeout: 4000 });
          await page.waitForTimeout(220);
          await page.evaluate(() => (document.getElementById('btn-over-close')?.getClientRects().length ? document.getElementById('btn-over-close') : document.getElementById('btn-menu'))?.click());
          await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu');
          eq(await activeId(page), 'btn-home-continue', `${scope}: leaving a run returns focus to Continue`);

          // 8. Offline labels/focus, no new storage key, save still v3.
          await context.setOffline(true);
          await page.locator('#btn-settings').click();
          await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'settings');
          eq(await activeId(page), 'set-title', `${scope}: offline Settings still focuses title`);
          eq(await page.locator('#set-calm-play').getAttribute('aria-label'), tx.calmOff, `${scope}: offline toggle label works`);
          await page.locator('#btn-settings-close').click();
          await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'menu');
          const offlineCheck = await page.evaluate(() => {
            const raw = localStorage.getItem('neonDodge.save');
            let v = null;
            try {
              v = JSON.parse(raw || '{}').v;
            } catch {}
            return { v, keys: Object.keys(localStorage).sort() };
          });
          eq(offlineCheck.v, 3, `${scope}: SAVE_VERSION stays 3`);
          ok(offlineCheck.keys.every((k) => !/a11y|voiceover|voice-label/i.test(k)), `${scope}: no accessibility storage keys added`);
          ok(offlineCheck.keys.includes('nd.lang') && offlineCheck.keys.includes('neonDodge.save'), `${scope}: existing keys kept`);
          eq(errors.length, 0, `${scope}: no page errors (${errors.join(' | ')})`);
        } finally {
          await context.close();
        }
      }
    }
  }
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
console.log(`PASS I VoiceOver labels browser checks passed: ${checks}`);
