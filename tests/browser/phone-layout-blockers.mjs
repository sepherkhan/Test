#!/usr/bin/env node
/**
 * Real-browser proof for the last phone layout blockers at 320x568, 360x640 and 390x844:
 * - OPEN 10 CRATES button: scrollWidth <= clientWidth, >= 44 px tall, sheet in viewport.
 * - Ten-crate reveal rows: all visible at 360/390; the list scrolls to row 10 at 320.
 * - Level badge at spawn: no intersection with the orb on touch screens.
 * - Settings Medium button: one line, no clip, >= 44 px tall.
 * - Visual cue toasts: top anchored and never over a visible interactive control.
 *
 * Saves screenshots under qa/layout-proof/.
 * Run: node tests/browser/phone-layout-blockers.mjs
 * Optional: TEXT_SCALE=150 runs every check at 150% text size (default 100).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOT_DIR = path.join(ROOT, 'qa', 'layout-proof');
fs.mkdirSync(SHOT_DIR, { recursive: true });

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
    const conf = path.join(os.tmpdir(), 'neon-fonts-phone-layout.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-phone-layout');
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

const PORT = Number(process.env.PHONE_LAYOUT_PORT || (await freePort()));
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

const TEXT_SCALE = Number(process.env.TEXT_SCALE || 100) / 100;
const TEXT_DATA_SIZE = TEXT_SCALE > 1 ? 'l' : 'm';
const NOW = Date.now();
const SAVE = {
  v: 3,
  best: 12000,
  sparks: 5000,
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
  reduceMotion: true,
  reduceMotionAt: NOW,
  haptics: false,
  hapticsAt: NOW,
  premiumPity: 0,
  premiumPityAt: NOW,
  onboarded: true,
  onboardedAt: NOW,
  badges: [],
  stats: { runs: 12, streak: 3, bestStreak: 4, lastPlayDate: '2026-12-19', matches: 2, wins: 1, sparksEarned: 10220 },
  badgeMigration: 1,
  updatedAt: NOW,
  calmPlay: false,
  calmPlayAt: NOW,
  calmSofter: false,
  calmNoBg: false,
  calmSteady: false,
};

const initScript = (lang) => `(() => { try {
  localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
  localStorage.setItem('nd.set.textSize', ${JSON.stringify(TEXT_DATA_SIZE)});
  if (!localStorage.getItem('neonDodge.save')) {
    const s = ${JSON.stringify(SAVE)};
    localStorage.setItem('neonDodge.save', JSON.stringify(s));
    localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
    localStorage.setItem('nd.tour.done', '1');
    localStorage.setItem('nd.tutDone', 'true');
    localStorage.setItem('nd.seenIntro', 'true');
    localStorage.setItem('nd.newsSeen', 'passD-1');
    localStorage.removeItem('neonDodge.username');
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

async function openApp(width, height, lang = 'en') {
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
  });
  await context.addInitScript(initScript(lang));
  await context.route('**/api/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, rows: [], me: null }) });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15000,
  });
  if (TEXT_SCALE !== 1) {
    await page.evaluate(
      ({ scale, dataSize }) => {
        document.documentElement.dataset.textSize = dataSize;
        const app = document.getElementById('app');
        if (app) app.dataset.textSize = dataSize;
        document.documentElement.style.setProperty('--text-scale', String(scale));
      },
      { scale: TEXT_SCALE, dataSize: TEXT_DATA_SIZE },
    );
  }
  return { context, page, errors };
}

const shot = (name) => path.join(SHOT_DIR, name);

const CUES = [
  { kind: 'crate', en: 'Crate opened', zh: '宝箱已开启' },
  { kind: 'score', en: 'Score 744', zh: '得分 744' },
  { kind: 'quest', en: 'Quest done · +30 SPARKS', zh: '任务完成 · +30 火花' },
  { kind: 'boss', en: 'Boss incoming', zh: '首领即将出现' },
];

async function showCue(page, cue) {
  await page.evaluate((c) => window.__neonDodge.ui.showA11yVisual(c.kind, c.en, c.zh), cue);
  await page.waitForTimeout(25);
}

async function toastOverlap(page) {
  return page.evaluate(() => {
    const toast = document.getElementById('a11y-visual');
    if (!toast || toast.hidden) return { hidden: true };
    const tr = toast.getBoundingClientRect();
    const visible = (el) => {
      if (el.closest('[hidden]')) return false;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
    };
    const controls = [...document.querySelectorAll('button, input, a[href], select, textarea, [role="button"]')].filter(
      (el) => el !== toast && visible(el),
    );
    const pad = 0.5;
    const hits = controls
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.left < tr.right - pad && r.right > tr.left + pad && r.top < tr.bottom - pad && r.bottom > tr.top + pad;
      })
      .map((el) => {
        const r = el.getBoundingClientRect();
        return {
          id: el.id || String(el.className).slice(0, 40),
          x: Math.round(r.x),
          y: Math.round(r.y),
          w: Math.round(r.width),
          h: Math.round(r.height),
        };
      });
    return {
      hidden: false,
      text: toast.innerText.replace(/\s+/g, ' ').trim(),
      rect: {
        x: Math.round(tr.x * 10) / 10,
        y: Math.round(tr.y * 10) / 10,
        w: Math.round(tr.width * 10) / 10,
        h: Math.round(tr.height * 10) / 10,
        bottom: Math.round(tr.bottom * 10) / 10,
      },
      inViewport: tr.left >= -0.5 && tr.right <= innerWidth + 0.5 && tr.top >= -0.5 && tr.bottom <= innerHeight + 0.5,
      hits,
    };
  });
}

async function checkCues(page, scope, cues = CUES) {
  for (const cue of cues) {
    await showCue(page, cue);
    const m = await toastOverlap(page);
    ok(!m.hidden, `${scope}: ${cue.en} cue is visible`);
    ok(m.inViewport, `${scope}: ${cue.en} cue stays in the viewport (${JSON.stringify(m.rect)})`);
    ok(
      m.hits.length === 0,
      `${scope}: ${cue.en} cue (${JSON.stringify(m.rect)}) does not cover an interactive element (${JSON.stringify(m.hits)})`,
    );
  }
}

async function cueShareClearance(page) {
  return page.evaluate(() => {
    const cue = document.getElementById('a11y-visual')?.getBoundingClientRect();
    const share = document.getElementById('btn-loot-share')?.getBoundingClientRect();
    if (!cue || !share) return { missing: true };
    const gapX = share.left - cue.right;
    const gapY = Math.max(share.top - cue.bottom, cue.top - share.bottom);
    const overlaps = gapX < -0.5 && gapY < -0.5;
    return {
      missing: false,
      overlaps,
      gapX: Math.round(gapX * 10) / 10,
      gapY: Math.round(gapY * 10) / 10,
      cue: { left: Math.round(cue.left * 10) / 10, right: Math.round(cue.right * 10) / 10, top: Math.round(cue.top * 10) / 10, bottom: Math.round(cue.bottom * 10) / 10 },
      share: { left: Math.round(share.left * 10) / 10, right: Math.round(share.right * 10) / 10, top: Math.round(share.top * 10) / 10, bottom: Math.round(share.bottom * 10) / 10 },
    };
  });
}

try {
  for (const { width, height } of [
    { width: 320, height: 568 },
    { width: 360, height: 640 },
    { width: 375, height: 667 },
    { width: 390, height: 844 },
  ]) {
    const scope = `EN ${width}x${height}`;

    // 1. Bundle confirm button and ten-row reveal list.
    {
      const { context, page, errors } = await openApp(width, height);
      try {
        await page.locator('#btn-shop').click();
        await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'loot', { timeout: 8000 });
        await checkCues(page, `${scope} loot open`, [CUES[0], CUES[1], CUES[2]]);
        await showCue(page, CUES[2]);
        const questShare = await cueShareClearance(page);
        ok(!questShare.missing, `${scope}: Quest done cue and Share button exist`);
        ok(
          !questShare.overlaps,
          `${scope}: Quest done cue clears the Share button (cue ${JSON.stringify(questShare.cue)}, share ${JSON.stringify(questShare.share)}, gapX ${questShare.gapX})`,
        );
        ok(
          questShare.gapX >= 8,
          `${scope}: Quest done cue keeps an 8 px gap left of the Share button (gapX ${questShare.gapX})`,
        );

        await page.locator('.shop-tile').first().click();
        await page.waitForFunction(() => !document.getElementById('shop-sheet')?.hidden, { timeout: 8000 });
        await checkCues(page, `${scope} crate sheet`, [CUES[0]]);

        await page.locator('#btn-loot-open-ten').click();
        await page.waitForFunction(() => !document.getElementById('loot-bundle-confirm')?.hidden, { timeout: 8000 });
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
          };
        });
        eq(confirm.label, 'OPEN 10 CRATES', `${scope}: confirm label keeps OPEN 10 CRATES`);
        ok(
          confirm.scrollW <= confirm.clientW + 1,
          `${scope}: OPEN 10 CRATES is not clipped (scrollW ${confirm.scrollW} <= clientW ${confirm.clientW})`,
        );
        ok(
          confirm.scrollH <= confirm.clientH + 1,
          `${scope}: OPEN 10 CRATES is not clipped vertically (scrollH ${confirm.scrollH} <= clientH ${confirm.clientH})`,
        );
        ok(confirm.h >= 44, `${scope}: confirm button is at least 44 px tall (${confirm.h})`);
        ok(
          confirm.top >= -0.5 && confirm.bottom <= confirm.vh + 0.5,
          `${scope}: confirm button stays inside the viewport (${confirm.top.toFixed(1)}-${confirm.bottom.toFixed(1)} / ${confirm.vh})`,
        );
        ok(
          confirm.sheetTop >= -0.5 && confirm.sheetBottom <= confirm.vh + 0.5,
          `${scope}: confirm sheet stays inside the viewport (${confirm.sheetTop.toFixed(1)}-${confirm.sheetBottom.toFixed(1)} / ${confirm.vh})`,
        );
        ok(
          confirm.sheetScrollH <= confirm.sheetClientH + 1,
          `${scope}: confirm sheet is not cut (${confirm.sheetScrollH}/${confirm.sheetClientH})`,
        );
        await checkCues(page, `${scope} bundle confirm`, [CUES[0]]);
        await page.screenshot({ path: shot(`${width}x${height}-bundle-confirm.png`) });

        await page.locator('#btn-loot-bundle-open').click();
        await page.waitForFunction(() => !document.getElementById('loot-view-bundle-reveal')?.hidden, { timeout: 8000 });
        await page.waitForFunction(() => document.getElementById('loot-bundle-reveal-list')?.children.length === 10, {
          timeout: 8000,
        });
        const reveal = await page.evaluate(() => {
          const list = document.getElementById('loot-bundle-reveal-list');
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
            vh: innerHeight,
          };
        });
        eq(reveal.count, 10, `${scope}: ten reveal rows render`);
        ok(reveal.overflowY === 'auto' || reveal.overflowY === 'scroll', `${scope}: reveal list is scrollable (${reveal.overflowY})`);
        ok(reveal.firstH >= 44, `${scope}: reveal rows stay at least 44 px tall (${reveal.firstH})`);
        if (height >= 640) {
          ok(
            reveal.scrollH <= reveal.clientH + 1,
            `${scope}: all ten reveal rows fit without scroll (${reveal.scrollH}/${reveal.clientH})`,
          );
          ok(
            reveal.lastBottom <= height + 0.5,
            `${scope}: tenth reveal row is inside the viewport (${reveal.lastBottom.toFixed(1)} <= ${height})`,
          );
        } else {
          ok(reveal.scrollH > reveal.clientH, `${scope}: short phone uses the reveal list scroll (${reveal.scrollH}/${reveal.clientH})`);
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
          ok(last.bottom <= last.vh + 0.5, `${scope}: tenth row reaches the screen when scrolled (${last.bottom.toFixed(1)} <= ${last.vh})`);
        }
        await page.screenshot({ path: shot(`${width}x${height}-bundle-reveal.png`) });
        await checkCues(page, `${scope} bundle reveal`, [CUES[0]]);
        eq(errors.length, 0, `${scope}: bundle flow has no page errors (${errors.join('; ')})`);
        console.log(
          `PASS ${scope}: OPEN 10 CRATES ${confirm.clientW}px fit, rows ${reveal.count}, reveal ${reveal.scrollH}/${reveal.clientH}, Quest cue clears Share by ${questShare.gapX} px`,
        );
      } finally {
        await context.close();
      }
    }

    // 2. Gameplay spawn level badge and in-run toast.
    {
      const { context, page, errors } = await openApp(width, height);
      try {
        await checkCues(page, `${scope} menu`, [CUES[0], CUES[1]]);
        await page.locator('#btn-start').click();
        await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'playing', { timeout: 8000 });
        await page.waitForTimeout(140);
        const spawn = await page.evaluate(() => {
          const d = window.__neonDodge.debugState();
          const chip = document.getElementById('level-chip').getBoundingClientRect();
          const scale = innerHeight / 1000;
          const player = {
            x: d.playerX * (innerWidth / d.worldW),
            y: d.playerY * scale,
            r: d.playerR * scale,
          };
          const cx = Math.max(chip.left, Math.min(player.x, chip.right));
          const cy = Math.max(chip.top, Math.min(player.y, chip.bottom));
          const distance = Math.hypot(player.x - cx, player.y - cy);
          return {
            chip: { x: chip.x, y: chip.y, w: chip.width, h: chip.height, bottom: chip.bottom },
            player,
            distance,
            overPlayer: distance < player.r,
            vh: innerHeight,
          };
        });
        ok(
          !spawn.overPlayer,
          `${scope}: level badge does not cover the player at spawn (chip ${JSON.stringify(spawn.chip)}, player ${JSON.stringify(spawn.player)}, distance ${spawn.distance.toFixed(1)})`,
        );
        ok(
          spawn.chip.x >= 0 && spawn.chip.bottom <= spawn.vh,
          `${scope}: level badge stays inside the viewport (${JSON.stringify(spawn.chip)})`,
        );
        await page.screenshot({ path: shot(`${width}x${height}-spawn.png`) });
        await checkCues(page, `${scope} playing`, [CUES[1], CUES[0], CUES[3], CUES[2]]);
        await showCue(page, CUES[1]);
        await page.screenshot({ path: shot(`${width}x${height}-spawn-toast.png`) });

        await page.locator('#btn-pause').click();
        await page.waitForFunction(() => window.__neonDodge.debugState().screen === 'paused', { timeout: 8000 });
        await page.waitForTimeout(140);
        await checkCues(page, `${scope} paused`, [CUES[1]]);
        eq(errors.length, 0, `${scope}: gameplay has no page errors (${errors.join('; ')})`);
        console.log(`PASS ${scope}: badge bottom ${spawn.chip.bottom.toFixed(0)}, player top ${(spawn.player.y - spawn.player.r).toFixed(0)}`);
      } finally {
        await context.close();
      }
    }

    // 3. Settings text-size buttons and toast over settings rows.
    {
      const { context, page, errors } = await openApp(width, height);
      try {
        await page.locator('#btn-settings').click();
        await page.waitForFunction(() => document.getElementById('screen-settings')?.classList.contains('show'), { timeout: 8000 });
        await page.waitForTimeout(120);
        const settings = await page.evaluate(() => {
          const info = ['set-text-s', 'set-text-m', 'set-text-l'].map((id) => {
            const el = document.getElementById(id);
            const r = el.getBoundingClientRect();
            const span = el.querySelector('span');
            const range = document.createRange();
            range.selectNodeContents(span);
            return {
              id,
              text: el.textContent.trim(),
              w: r.width,
              h: r.height,
              scrollW: el.scrollWidth,
              clientW: el.clientWidth,
              scrollH: el.scrollHeight,
              clientH: el.clientHeight,
              lines: [...range.getClientRects()].filter((q) => q.width > 0 && q.height > 0).length,
            };
          });
          return { info };
        });
        const medium = settings.info.find((b) => b.id === 'set-text-m');
        eq(medium.text, 'Medium', `${scope}: Medium button text`);
        eq(medium.lines, 1, `${scope}: Medium label stays on one line`);
        for (const b of settings.info) {
          eq(b.lines, 1, `${scope}: ${b.text} label stays on one line`);
          ok(b.h >= 44, `${scope}: ${b.text} button is at least 44 px tall (${b.h})`);
          ok(b.scrollW <= b.clientW + 1, `${scope}: ${b.text} label is not clipped horizontally (${b.scrollW}/${b.clientW})`);
          ok(b.scrollH <= b.clientH + 1, `${scope}: ${b.text} label is not clipped vertically (${b.scrollH}/${b.clientH})`);
        }
        await page.screenshot({ path: shot(`${width}x${height}-settings.png`) });
        await checkCues(page, `${scope} settings`, CUES);
        await showCue(page, CUES[0]);
        await page.screenshot({ path: shot(`${width}x${height}-settings-toast.png`) });
        eq(errors.length, 0, `${scope}: settings has no page errors (${errors.join('; ')})`);
        console.log(`PASS ${scope}: Medium one line (${medium.w.toFixed(0)}x${medium.h.toFixed(0)}), toasts clear of controls`);
      } finally {
        await context.close();
      }
    }
  }

  console.log(`\nPHONE LAYOUT BLOCKERS BROWSER TEST: PASS (${checks} assertions, ${Math.round(TEXT_SCALE * 100)}% text)`);
  console.log(`Screenshots: ${SHOT_DIR}`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await Promise.race([browser.close().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 1000))]);
  vite.kill('SIGKILL');
  await new Promise((resolve) => setTimeout(resolve, 200));
  process.exit(process.exitCode ?? 0);
}
