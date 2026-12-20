#!/usr/bin/env node
/**
 * Real-browser proof that every overlay stays readable and playable in
 * Simplified Chinese with long Chinese labels, at 100%, 125% and 150% text size,
 * on iPhone SE (375x667) and iPhone 15 (393x852).
 *
 * Checks per screen and scale:
 * - no element overflows its parent or clips its own content
 * - no visible text is clipped by an overflow-hidden ancestor
 * - every visible button is at least 44 px tall
 * - every visible control stays clear of the top and bottom safe areas
 * - the screen's primary action is visible and above the bottom safe area
 *
 * Simulates the Home indicator with CSS --safe-bottom (34 px on iPhone 15,
 * 0 px on iPhone SE) and the top inset with --safe-top. The app reads both
 * tokens from :root, so this is the same layout path as env(safe-area-inset-*).
 *
 * Also covers the in-play HUD, the pause stats (best 12,345) and the campaign
 * strip on 320x568, 360x640 and 390x844 at 100% and 150% text in both
 * languages: none of them may clip, overflow or overlap.
 *
 * Needs the CJK fonts in /tmp/neon-libs/usr/share/fonts (or FONTCONFIG_FILE
 * pointing to a font config with a Chinese font). If the fonts are missing the
 * test fails loudly with exit code 1; it never passes on fallback fonts.
 *
 * Run: node tests/browser/text-scale.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOT_DIR = path.join(ROOT, 'qa', 'text-scale');
fs.mkdirSync(SHOT_DIR, { recursive: true });
const shot = (name) => path.join(SHOT_DIR, name);

const CJK_FONT_DIR = '/tmp/neon-libs/usr/share/fonts';

function hasFontFiles(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).some((entry) => {
      const full = path.join(dir, entry.name);
      return entry.isDirectory() ? hasFontFiles(full) : /\.(ttf|ttc|otf)$/i.test(entry.name);
    });
  } catch {
    return false;
  }
}

function fontSetupError() {
  if (process.env.FONTCONFIG_FILE) {
    if (fs.existsSync(process.env.FONTCONFIG_FILE)) return null;
    return `FONTCONFIG_FILE points to a missing file: ${process.env.FONTCONFIG_FILE}`;
  }
  if (!fs.existsSync(CJK_FONT_DIR)) {
    return `CJK font directory is missing: ${CJK_FONT_DIR}. Install the fonts (WenQuanYi Micro Hei) there, or set FONTCONFIG_FILE to a font config with a Chinese font.`;
  }
  if (!hasFontFiles(CJK_FONT_DIR)) {
    return `CJK font directory has no font files: ${CJK_FONT_DIR}`;
  }
  return null;
}

const fontError = fontSetupError();
if (fontError) {
  console.error(`FONT SETUP ERROR: ${fontError}`);
  console.error('TEXT SCALE LAYOUT TEST: FAIL (font setup, no browser checks ran)');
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-text-scale.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-text-scale');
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

const PORT = Number(process.env.TEXT_SCALE_PORT || (await freePort()));
const base = `http://127.0.0.1:${PORT}`;
let vite;
let browser;
try {
  vite = spawn(
    process.execPath,
    [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
    { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: libEnv() },
  );
  let viteLog = '';
  vite.stdout.on('data', (d) => (viteLog += d.toString()));
  vite.stderr.on('data', (d) => (viteLog += d.toString()));
  let viteUp = false;
  for (let i = 0; i < 160; i++) {
    if (vite.exitCode !== null) throw new Error(`vite exited early:\n${viteLog}`);
    try {
      const res = await fetch(base + '/', { cache: 'no-store' });
      if (res.ok) {
        viteUp = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!viteUp) throw new Error(`vite did not start on ${base}:\n${viteLog}`);
  const chromium = await loadPlaywright();
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });
} catch (err) {
  console.error('TEXT SCALE LAYOUT TEST: SETUP FAILED');
  console.error(err);
  try {
    vite?.kill('SIGKILL');
  } catch {}
  process.exit(1);
}

const NOW = Date.now();
const LONG_NAME = '超长中文玩家昵称一二三四';
const LONG_RIVAL = '超长中文对手昵称甲乙丙丁';
const SAVE = {
  v: 3,
  best: 12345,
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

const ROWS = [
  { rank: 1, name: LONG_NAME, score: 5231, mode: 'infinite', when: NOW - 1000 },
  { rank: 2, name: LONG_RIVAL, score: 2834, mode: 'infinite', when: NOW - 2000 },
  { rank: 3, name: '长中文玩家昵称测试用', score: 175, mode: 'infinite', when: NOW - 3000 },
  { rank: 4, name: '汉字昵称一二三四五', score: 52, mode: 'infinite', when: NOW - 4000 },
  { rank: 5, name: '排行榜测试玩家', score: 51, mode: 'infinite', when: NOW - 5000 },
];

const DEVICES = [
  { id: 'se', name: 'iPhone SE 375x667', width: 375, height: 667, safeTop: 20, safeBottom: 0 },
  { id: '15', name: 'iPhone 15 393x852', width: 393, height: 852, safeTop: 59, safeBottom: 34 },
];
const SCALES = [
  { scale: 1, label: '100%', dataSize: 'm' },
  { scale: 1.25, label: '125%', dataSize: 'l' },
  { scale: 1.5, label: '150%', dataSize: 'l' },
];
const ONLY = new Set((process.env.TEXT_SCALE_ONLY || '').split(',').filter(Boolean));
const SHOTS = process.env.TEXT_SCALE_SHOTS === '1';

const initScript = (lang, dataSize) => `(() => { try {
  localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
  localStorage.setItem('nd.set.textSize', ${JSON.stringify(dataSize)});
  localStorage.setItem('neonDodge.username', ${JSON.stringify(LONG_NAME)});
  if (!localStorage.getItem('neonDodge.save')) {
    const s = ${JSON.stringify(SAVE)};
    localStorage.setItem('neonDodge.save', JSON.stringify(s));
    localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
    localStorage.setItem('nd.tour.done', '1');
    localStorage.setItem('nd.tutDone', 'true');
    localStorage.setItem('nd.seenIntro', 'true');
    localStorage.setItem('nd.newsSeen', 'passD-1');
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

function makeReadyMatch() {
  const now = Date.now();
  const player = (side, name) => ({
    side,
    name,
    score: 0,
    tMs: 0,
    final: 0,
    finished: 0,
    ready: true,
    rematch: false,
  });
  return {
    matchId: 'm_text_scale',
    parentId: null,
    seed: 1234,
    target: 0,
    status: 'ready',
    startAt: now + 5000,
    endsAt: now + 65_000,
    deadlineAt: now + 80_000,
    finishedAt: null,
    you: player('a', LONG_NAME),
    opponent: player('b', LONG_RIVAL),
    winner: null,
    reason: null,
    rematchClosed: false,
    room: false,
  };
}

async function applyScale(page, device, scale, dataSize) {
  await page.evaluate(
    ({ device: d, scale: s, dataSize: ds }) => {
      document.documentElement.dataset.textSize = ds;
      const app = document.getElementById('app');
      if (app) app.dataset.textSize = ds;
      document.documentElement.style.setProperty('--text-scale', String(s));
      document.documentElement.style.setProperty('--safe-top', `${d.safeTop}px`);
      document.documentElement.style.setProperty('--safe-bottom', `${d.safeBottom}px`);
      document.documentElement.style.setProperty('--safe-left', '0px');
      document.documentElement.style.setProperty('--safe-right', '0px');
    },
    { device, scale, dataSize },
  );
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 30))),
      ),
  );
}

/**
 * Runs inside the page. Returns every layout violation in the active screen.
 */
function auditScreenInPage({ screenId, primarySelector, safeTop, safeBottom, viewportWidth, viewportHeight }) {
  const root = document.getElementById(screenId);
  if (!root) return { missing: true, violations: [], scrolls: [], clips: [] };
  const vw = viewportWidth || innerWidth;
  const vh = viewportHeight || innerHeight;
  const violations = [];
  const scrolls = [];
  const clips = [];
  let checkedElements = 0;
  let checkedControls = 0;
  let checkedTexts = 0;
  const IGNORE = '.sr-only, #fx-layer, .confetti, .edge-glow, .fever-glow, .a11y-visual, #achievement-toasts, .spark-gain, canvas, svg, script, style, noscript';
  const desc = (el) => {
    if (!el) return 'null';
    const id = el.id ? `#${el.id}` : '';
    const cls = [...el.classList].slice(0, 3).map((c) => `.${c}`).join('');
    const text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 36);
    return `${el.tagName.toLowerCase()}${id}${cls}${text ? ` "${text}"` : ''}`;
  };
  const ignored = (el) => {
    if (el.closest(IGNORE) || el.closest('[aria-hidden="true"]')) return true;
    // Visually hidden labels (clip-path/rect) are not rendered text.
    const cs = getComputedStyle(el);
    if (/inset\(50%\)/.test(cs.clipPath || '')) return true;
    if (/^rect\(0(px)?[, ]+0(px)?[, ]+0(px)?[, ]+0(px)?\)$/.test(cs.clip || '')) return true;
    return false;
  };
  const displayed = (el) => {
    if (!el || !el.isConnected) return false;
    if (el.checkVisibility && !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0.5 && r.height > 0.5;
  };
  // Decorative absolute pseudo-elements (glows) can enlarge scrollWidth/Height
  // without clipping any content; children and text are checked separately.
  const pseudoExplains = (el, axis) => {
    for (const pseudo of ['::before', '::after']) {
      const pcs = getComputedStyle(el, pseudo);
      if (!pcs || pcs.content === 'none' || pcs.display === 'none') continue;
      if (pcs.position !== 'absolute' && pcs.position !== 'fixed') continue;
      const a = axis === 'x' ? [pcs.left, pcs.right] : [pcs.top, pcs.bottom];
      for (const value of a) {
        const n = parseFloat(value);
        if (Number.isFinite(n) && n < -0.5) return true;
      }
    }
    return false;
  };
  const rectOf = (el) => el.getBoundingClientRect();
  const intersect = (a, b) => ({
    left: Math.max(a.left, b.left),
    top: Math.max(a.top, b.top),
    right: Math.min(a.right, b.right),
    bottom: Math.min(a.bottom, b.bottom),
  });
  const visibleRect = (el) => {
    let r = intersect({ left: 0, top: 0, right: vw, bottom: vh }, rectOf(el));
    let p = el.parentElement;
    while (p && p !== document.documentElement) {
      const cs = getComputedStyle(p);
      const pr = rectOf(p);
      if (cs.overflowX !== 'visible') {
        r = intersect(r, { left: pr.left, top: r.top, right: pr.right, bottom: r.bottom });
      }
      if (cs.overflowY !== 'visible') {
        r = intersect(r, { left: r.left, top: pr.top, right: r.right, bottom: pr.bottom });
      }
      p = p.parentElement;
    }
    return r;
  };
  const hasArea = (r) => r.right - r.left > 0.5 && r.bottom - r.top > 0.5;
  const push = (kind, el, detail) => {
    const key = `${kind}|${desc(el)}`;
    if (violations.some((v) => v.key === key && v.detail === detail)) return;
    violations.push({ key, kind, detail, el: desc(el) });
  };

  const all = [root, ...root.querySelectorAll('*')];
  for (const el of all) {
    if (!displayed(el) || ignored(el)) continue;
    checkedElements++;
    const cs = getComputedStyle(el);
    const r = rectOf(el);

    // 1. An element that hides/clips its own overflowing content.
    const ox = cs.overflowX;
    const oy = cs.overflowY;
    if ((ox === 'hidden' || ox === 'clip') && el.scrollWidth > el.clientWidth + 1 && !pseudoExplains(el, 'x')) {
      push('clips-x', el, `scrollWidth ${el.scrollWidth} > clientWidth ${el.clientWidth}`);
    }
    if ((oy === 'hidden' || oy === 'clip') && el.scrollHeight > el.clientHeight + 1 && !pseudoExplains(el, 'y')) {
      const detail = `scrollHeight ${el.scrollHeight} > clientHeight ${el.clientHeight}`;
      push('clips-y', el, detail);
      clips.push({ el: desc(el), detail });
    }
    if (oy === 'auto' || oy === 'scroll') {
      if (el.scrollHeight > el.clientHeight + 1) {
        scrolls.push({ el: desc(el), detail: `y ${el.scrollHeight}/${el.clientHeight}` });
      }
    }
    if (ox === 'auto' || ox === 'scroll') {
      if (el.scrollWidth > el.clientWidth + 1) {
        scrolls.push({ el: desc(el), detail: `x ${el.scrollWidth}/${el.clientWidth}` });
      }
    }
    if (cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) {
      push('ellipsis', el, `scrollWidth ${el.scrollWidth} > clientWidth ${el.clientWidth}`);
    }

    // 2. A normal-flow child that extends beyond its parent's box.
    const parent = el.parentElement;
    if (parent && parent !== document.documentElement && displayed(parent)) {
      if (cs.position !== 'absolute' && cs.position !== 'fixed') {
        const pcs = getComputedStyle(parent);
        const pr = rectOf(parent);
        const tol = 1.5;
        if (r.left < pr.left - tol || r.right > pr.right + tol) {
          push(
            'overflows-parent-x',
            el,
            `child ${r.left.toFixed(1)}-${r.right.toFixed(1)} vs parent ${pr.left.toFixed(1)}-${pr.right.toFixed(1)} (${desc(parent)})`,
          );
        }
        const parentScrollY = pcs.overflowY === 'auto' || pcs.overflowY === 'scroll';
        if (r.top < pr.top - tol) {
          push(
            'overflows-parent-top',
            el,
            `child top ${r.top.toFixed(1)} < parent top ${pr.top.toFixed(1)} (${desc(parent)})`,
          );
        }
        if (!parentScrollY && r.bottom > pr.bottom + tol) {
          push(
            'overflows-parent-bottom',
            el,
            `child bottom ${r.bottom.toFixed(1)} > parent bottom ${pr.bottom.toFixed(1)} (${desc(parent)})`,
          );
        }
      }
    }

    // 3. Fixed/absolute content must still stay inside the horizontal viewport.
    if ((cs.position === 'fixed' || cs.position === 'absolute') && (r.left < -1 || r.right > vw + 1)) {
      push('offscreen-x', el, `rect ${r.left.toFixed(1)}-${r.right.toFixed(1)} in ${vw}`);
    }
  }

  // 4. Text nodes: no visible line may be cut by an overflow-hidden/clip ancestor.
  const textWalker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = textWalker.nextNode())) {
    if (!/\S/.test(node.nodeValue || '')) continue;
    const parent = node.parentElement;
    if (!parent || ignored(parent) || !displayed(parent)) continue;
    checkedTexts++;
    const range = document.createRange();
    range.selectNodeContents(node);
    const rects = [...range.getClientRects()].filter((r) => r.width > 0.5 && r.height > 0.5);
    if (!rects.length) continue;
    const text = (node.nodeValue || '').replace(/\s+/g, ' ').trim().slice(0, 42);
    // Only the nearest clipping or scrolling ancestor on each axis matters:
    // text inside a scrollable list is reachable by scrolling, not clipped by
    // the card that contains the list.
    let hClip = null;
    let vClip = null;
    let hScroll = false;
    let vScroll = false;
    let ancestor = parent;
    while (ancestor && ancestor !== document.documentElement) {
      const acs = getComputedStyle(ancestor);
      const ar = rectOf(ancestor);
      if (!hClip && !hScroll && acs.overflowX !== 'visible') {
        if (acs.overflowX === 'auto' || acs.overflowX === 'scroll') hScroll = true;
        else if (acs.overflowX === 'hidden' || acs.overflowX === 'clip') hClip = { ar, el: ancestor };
      }
      if (!vClip && !vScroll && acs.overflowY !== 'visible') {
        if (acs.overflowY === 'auto' || acs.overflowY === 'scroll') vScroll = true;
        else if (acs.overflowY === 'hidden' || acs.overflowY === 'clip') vClip = { ar, el: ancestor };
      }
      if ((hClip || hScroll) && (vClip || vScroll)) break;
      ancestor = ancestor.parentElement;
    }
    for (const r of rects) {
      if (hClip && (r.left < hClip.ar.left - 1 || r.right > hClip.ar.right + 1)) {
        push(
          'text-clipped-x',
          parent,
          `"${text}" ${r.left.toFixed(1)}-${r.right.toFixed(1)} inside ${hClip.ar.left.toFixed(1)}-${hClip.ar.right.toFixed(1)} (${desc(hClip.el)})`,
        );
      }
      if (vClip && (r.top < vClip.ar.top - 1 || r.bottom > vClip.ar.bottom + 1)) {
        push(
          'text-clipped-y',
          parent,
          `"${text}" ${r.top.toFixed(1)}-${r.bottom.toFixed(1)} inside ${vClip.ar.top.toFixed(1)}-${vClip.ar.bottom.toFixed(1)} (${desc(vClip.el)})`,
        );
      }
      if (!hScroll && (r.left < -1 || r.right > vw + 1)) {
        push('text-offscreen-x', parent, `"${text}" ${r.left.toFixed(1)}-${r.right.toFixed(1)} in ${vw}`);
      }
    }
  }

  // 5. Buttons and interactive controls: 44 px minimum and safe-area bounds.
  const controls = [...root.querySelectorAll('button, a[href], [role="button"], summary')].filter(
    (el) => displayed(el) && !ignored(el),
  );
  for (const el of controls) {
    checkedControls++;
    const r = rectOf(el);
    if (r.height < 43.5) {
      push('small-button', el, `height ${r.height.toFixed(1)} < 44`);
    }
    const vis = visibleRect(el);
    if (!hasArea(vis)) continue;
    if (vis.bottom > vh - safeBottom + 1) {
      push(
        'control-under-bottom-safe-area',
        el,
        `bottom ${vis.bottom.toFixed(1)} > ${(vh - safeBottom).toFixed(1)} (safe-bottom ${safeBottom})`,
      );
    }
    if (vis.top < safeTop - 1) {
      push('control-under-top-safe-area', el, `top ${vis.top.toFixed(1)} < ${safeTop}`);
    }
    if (vis.left < -1 || vis.right > vw + 1) {
      push('control-offscreen-x', el, `visible ${vis.left.toFixed(1)}-${vis.right.toFixed(1)} in ${vw}`);
    }
  }

  // 6. The screen's main action must be visible without scrolling and clear of the Home indicator.
  let primary = null;
  if (primarySelector) {
    const el = root.querySelector(primarySelector);
    if (!el || !displayed(el)) {
      violations.push({ key: `primary-missing|${primarySelector}`, kind: 'primary-missing', detail: primarySelector, el: '' });
    } else {
      const r = rectOf(el);
      const vis = visibleRect(el);
      primary = {
        el: desc(el),
        rect: { top: +r.top.toFixed(1), bottom: +r.bottom.toFixed(1), left: +r.left.toFixed(1), right: +r.right.toFixed(1), h: +r.height.toFixed(1) },
      };
      if (!hasArea(vis)) {
        push('primary-not-visible', el, `rect ${r.top.toFixed(1)}-${r.bottom.toFixed(1)} clipped by an ancestor`);
      } else if (vis.bottom > vh - safeBottom + 1) {
        push(
          'primary-under-bottom-safe-area',
          el,
          `bottom ${vis.bottom.toFixed(1)} > ${(vh - safeBottom).toFixed(1)} (safe-bottom ${safeBottom})`,
        );
      } else if (r.top < safeTop - 1) {
        push('primary-under-top-safe-area', el, `top ${r.top.toFixed(1)} < ${safeTop}`);
      } else if (r.left < -1 || r.right > vw + 1) {
        push('primary-offscreen-x', el, `rect ${r.left.toFixed(1)}-${r.right.toFixed(1)} in ${vw}`);
      } else if (r.height < 43.5) {
        push('primary-too-short', el, `height ${r.height.toFixed(1)} < 44`);
      }
    }
  }

  return {
    missing: false,
    violations,
    scrolls,
    clips,
    primary,
    root: desc(root),
    elements: checkedElements,
    controls: checkedControls,
    texts: checkedTexts,
  };
}

const failures = [];
const scrollReport = new Map();
let audits = 0;
let elementChecks = 0;
let controlChecks = 0;
let textChecks = 0;

async function openApp(device, dataSize, lang = 'zh') {
  const context = await browser.newContext({
    viewport: { width: device.width, height: device.height },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
    locale: lang === 'zh' ? 'zh-CN' : 'en-US',
    reducedMotion: 'reduce',
  });
  await context.addInitScript(initScript(lang, dataSize));
  await context.route('**/api/**', async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const json = (status, body) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ serverTime: Date.now(), ...body }) });
    if (u.pathname === '/api/scores' && req.method() === 'GET') {
      return json(200, { ok: true, rank: 3, best: 12345, rows: ROWS, total: ROWS.length });
    }
    if (u.pathname === '/api/quick/join' && req.method() === 'POST') {
      return json(200, { ok: true, searching: false, match: makeReadyMatch() });
    }
    if (u.pathname === '/api/quick/poll' && req.method() === 'GET') {
      return json(200, { ok: true, searching: false, match: makeReadyMatch() });
    }
    if (u.pathname.startsWith('/api/quick/')) return json(200, { ok: true, searching: false, match: null });
    if (u.pathname.startsWith('/api/rooms')) {
      return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'offline' }) });
    }
    if (u.pathname.startsWith('/api/scores')) return json(200, { ok: true, rows: ROWS, total: ROWS.length });
    return json(200, { ok: true });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
    timeout: 15000,
  });
  await page.waitForTimeout(150);
  return { context, page, errors };
}

async function audit(page, scope, screenId, primarySelector, device) {
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 20))),
      ),
  );
  const result = await page.evaluate(auditScreenInPage, {
    screenId,
    primarySelector,
    safeTop: device.safeTop,
    safeBottom: device.safeBottom,
    viewportWidth: device.width,
    viewportHeight: device.height,
  });
  if (result.missing) {
    failures.push({ scope, screenId, kind: 'missing-screen', detail: screenId, el: '' });
    return result;
  }
  audits++;
  checks++;
  elementChecks += result.elements || 0;
  controlChecks += result.controls || 0;
  textChecks += result.texts || 0;
  for (const v of result.violations) {
    failures.push({ scope, screenId, ...v });
  }
  if (scope.includes('150%') || result.violations.length) {
    const key = `${device.id}-${scope.split(' ')[1]}-${screenId}`;
    scrollReport.set(key, {
      scope,
      screenId,
      scrolls: result.scrolls.map((s) => `${s.el} [${s.detail}]`),
      clips: result.clips.map((s) => `${s.el} [${s.detail}]`),
      primary: result.primary,
    });
  }
  if (result.violations.length || SHOTS) {
    await page.screenshot({ path: shot(`${device.id}-${scope.split(' ')[1].replace('%', '')}-${screenId}.png`) });
  }
  return result;
}

async function waitForScreen(page, selector) {
  await page.waitForFunction((sel) => {
    const el = document.querySelector(sel);
    if (!el) return false;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return el.classList.contains('show') && cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0;
  }, selector, { timeout: 10000 });
  await page.waitForTimeout(80);
}

/** Audit a screen without changing the main audit counters. */
async function auditExtra(page, scope, rootId, kind, primarySelector, device) {
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 20))),
      ),
  );
  const result = await page.evaluate(auditScreenInPage, {
    screenId: rootId,
    primarySelector,
    safeTop: device.safeTop,
    safeBottom: device.safeBottom,
    viewportWidth: device.width,
    viewportHeight: device.height,
  });
  if (result.missing) {
    failures.push({ scope, screenId: kind, kind: 'missing-screen', detail: rootId, el: '' });
    return result;
  }
  checks++;
  for (const v of result.violations) failures.push({ scope, screenId: kind, ...v });
  if (result.violations.length) {
    await page
      .screenshot({ path: shot(`narrow-${device.width}-${scope.replace(/[^a-z0-9]+/gi, '-')}-${kind}.png`) })
      .catch(() => {});
  }
  return result;
}

/** Fail when two visible boxes intersect. Missing or hidden boxes are skipped. */
async function expectNoOverlap(page, scope, screenId, pairs) {
  const overlaps = await page.evaluate((pairList) => {
    const rectOf = (sel) => {
      const el = document.querySelector(sel);
      if (!el || el.hidden) return null;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return null;
      const r = el.getBoundingClientRect();
      return r.width > 0.5 && r.height > 0.5 ? { l: r.left, t: r.top, r: r.right, b: r.bottom } : null;
    };
    const out = [];
    for (const [a, b] of pairList) {
      const ra = rectOf(a);
      const rb = rectOf(b);
      if (!ra || !rb) continue;
      const ix = Math.min(ra.r, rb.r) - Math.max(ra.l, rb.l);
      const iy = Math.min(ra.b, rb.b) - Math.max(ra.t, rb.t);
      if (ix > 0.5 && iy > 0.5) {
        out.push(`${a} overlaps ${b} by ${ix.toFixed(1)} x ${iy.toFixed(1)} px`);
      }
    }
    return out;
  }, pairs);
  checks++;
  for (const detail of overlaps) failures.push({ scope, screenId, kind: 'overlap', detail, el: '' });
}

const NARROW_DEVICES = [
  { width: 320, height: 568, safeTop: 20, safeBottom: 0 },
  { width: 360, height: 640, safeTop: 20, safeBottom: 0 },
  { width: 390, height: 844, safeTop: 47, safeBottom: 34 },
];
const NARROW_SCALES = [
  { scale: 1, label: '100%', dataSize: 'm' },
  { scale: 1.5, label: '150%', dataSize: 'l' },
];

/** Score HUD, pause stats and campaign strip on 320/360/390 px at 100% and 150%. */
async function runNarrowChecks() {
  for (const device of NARROW_DEVICES) {
    for (const { scale, label, dataSize } of NARROW_SCALES) {
      for (const lang of ['zh', 'en']) {
        const scope = `${device.width} ${label} ${lang}`;
        const { context, page, errors } = await openApp(device, dataSize, lang);
        const check = (cond, screenId, kind, detail) => {
          checks++;
          if (!cond) failures.push({ scope, screenId, kind, detail, el: '' });
        };
        try {
          await applyScale(page, device, scale, dataSize);

          // 1. In-play score HUD with the long score, best and timer values
          // that a mid-run phone shows at large text.
          await page.locator('#btn-start').click();
          await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'playing', { timeout: 8000 });
          await applyScale(page, device, scale, dataSize);
          await page.evaluate((l) => {
            document.getElementById('hud-score').textContent = '12,345';
            document.getElementById('hud-best').textContent = l === 'zh' ? '最佳 12,345' : 'BEST 12,345';
            document.getElementById('hud-time').textContent = l === 'zh' ? '60 秒' : '60 s';
          }, lang);
          await auditExtra(page, scope, 'hud', 'play', null, device);
          await expectNoOverlap(page, scope, 'play', [
            ['.hud__score', '.hud__timer'],
            ['.hud__score', '.hud__actions'],
            ['.hud__timer', '.hud__actions'],
          ]);
          await page.evaluate(() => document.getElementById('hud-newbest').classList.add('is-on'));
          await auditExtra(page, scope, 'hud', 'play', null, device);
          await expectNoOverlap(page, scope, 'play', [
            ['#hud-newbest', '.hud__timer'],
            ['#hud-newbest', '.hud__actions'],
            ['.hud__score', '.hud__timer'],
          ]);

          // 2. Pause stats: saved best 12,345 plus a 12,345 score and 1:23 time.
          await page.locator('#btn-pause').click();
          await waitForScreen(page, '#screen-pause');
          await applyScale(page, device, scale, dataSize);
          const pauseBest = (await page.locator('#pause-best').textContent())?.trim();
          check(
            pauseBest === '12,345',
            'pause',
            'pause-best',
            `${scope}: pause best shows saved best 12,345 (got ${JSON.stringify(pauseBest)})`,
          );
          await page.evaluate(() => {
            document.getElementById('pause-score').textContent = '12,345';
            document.getElementById('pause-time').textContent = '1:23';
          });
          await auditExtra(page, scope, 'screen-pause', 'pause', '#btn-resume', device);
          await expectNoOverlap(page, scope, 'pause', [
            ['.pause-stats .stat:nth-child(1)', '.pause-stats .stat:nth-child(2)'],
            ['.pause-stats .stat:nth-child(2)', '.pause-stats .stat:nth-child(3)'],
            ['.pause-stats .stat:nth-child(1)', '.pause-stats .stat:nth-child(3)'],
          ]);
          const bestBox = await page.evaluate(() => {
            const el = document.getElementById('pause-best');
            const card = document.getElementById('screen-pause').querySelector('.pause-card').getBoundingClientRect();
            const r = el.getBoundingClientRect();
            return { sw: el.scrollWidth, cw: el.clientWidth, left: r.left, right: r.right, cardLeft: card.left, cardRight: card.right };
          });
          check(
            bestBox.sw <= bestBox.cw + 1,
            'pause',
            'pause-best',
            `${scope}: pause best is not clipped (${bestBox.sw}/${bestBox.cw})`,
          );
          check(
            bestBox.left >= bestBox.cardLeft - 1 && bestBox.right <= bestBox.cardRight + 1,
            'pause',
            'pause-best',
            `${scope}: pause best stays inside the pause card (${bestBox.left.toFixed(1)}-${bestBox.right.toFixed(1)} in ${bestBox.cardLeft.toFixed(1)}-${bestBox.cardRight.toFixed(1)})`,
          );

          // 3. Campaign strip on a real gauntlet level (level 30, pips shown).
          await page.reload({ waitUntil: 'domcontentloaded' });
          await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
            timeout: 15000,
          });
          await applyScale(page, device, scale, dataSize);
          await page.evaluate(() => window.__neonDodge.debugStartLevel(30));
          await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'playing', { timeout: 8000 });
          await applyScale(page, device, scale, dataSize);
          await auditExtra(page, scope, 'hud', 'campaign', null, device);
          await expectNoOverlap(page, scope, 'campaign', [
            ['#campaign-hud', '.hud__bar'],
            ['#campaign-hud', '.hud__score'],
            ['#campaign-hud', '.hud__timer'],
            ['#campaign-hud', '.hud__actions'],
            ['.hud__score', '.hud__timer'],
          ]);
          const geo = await page.evaluate(() => {
            const strip = document.getElementById('campaign-hud');
            const label = document.getElementById('campaign-level-label');
            const sr = strip.getBoundingClientRect();
            const br = document.querySelector('.hud__bar').getBoundingClientRect();
            const lcs = getComputedStyle(label);
            return {
              stripTop: sr.top,
              stripLeft: sr.left,
              stripRight: sr.right,
              barBottom: br.bottom,
              labelText: (label.textContent || '').trim(),
              labelSW: label.scrollWidth,
              labelCW: label.clientWidth,
              labelWhiteSpace: lcs.whiteSpace,
              labelTextOverflow: lcs.textOverflow,
              vw: innerWidth,
            };
          });
          check(geo.labelText.length > 0, 'campaign', 'label', `${scope}: campaign label has text`);
          check(
            geo.labelSW <= geo.labelCW + 1,
            'campaign',
            'label',
            `${scope}: campaign label is not clipped (${geo.labelSW}/${geo.labelCW} "${geo.labelText}")`,
          );
          check(
            geo.labelWhiteSpace !== 'nowrap' && geo.labelTextOverflow !== 'ellipsis',
            'campaign',
            'label',
            `${scope}: campaign label wraps instead of eliding (${geo.labelWhiteSpace}/${geo.labelTextOverflow})`,
          );
          check(
            geo.stripTop >= geo.barBottom + 8,
            'campaign',
            'strip-clearance',
            `${scope}: campaign strip clears the HUD bar (top ${geo.stripTop.toFixed(1)} vs bar bottom ${geo.barBottom.toFixed(1)})`,
          );
          check(
            geo.stripLeft >= -0.5 && geo.stripRight <= geo.vw + 0.5,
            'campaign',
            'strip-viewport',
            `${scope}: campaign strip stays in the viewport (${geo.stripLeft.toFixed(1)}-${geo.stripRight.toFixed(1)} in ${geo.vw})`,
          );
          check(errors.length === 0, 'flow', 'page-errors', `${scope}: no page errors (${errors.join(' | ')})`);
        } catch (err) {
          failures.push({ scope, screenId: 'narrow', kind: 'flow-error', detail: String(err?.stack || err), el: '' });
          await page.screenshot({ path: shot(`narrow-${device.width}-${scope.replace(/[^a-z0-9]+/gi, '-')}-flow-error.png`) }).catch(() => {});
        } finally {
          await context.close();
        }
        const own = failures.filter((f) => f.scope === scope);
        console.log(`${own.length === 0 ? 'PASS' : 'FAIL'} ${scope} narrow HUD, pause and campaign strip`);
        for (const f of own) console.log(`  - [${f.screenId}] ${f.kind}: ${f.el} ${f.detail}`);
      }
    }
  }
}

let fatal = null;
try {
  for (const device of DEVICES) {
    for (const { scale, label, dataSize } of SCALES) {
      if (ONLY.size && !ONLY.has(`${device.id}:${label.replace('%', '')}`)) continue;
      const scope = `${device.id} ${label}`;
      const { context, page, errors } = await openApp(device, dataSize);
      try {
        await applyScale(page, device, scale, dataSize);

        // 1. Home
        await waitForScreen(page, '#screen-menu');
        await applyScale(page, device, scale, dataSize);
        await audit(page, scope, 'screen-menu', '#btn-home-play', device);

        // 2. Settings
        await page.locator('#btn-settings').click();
        await waitForScreen(page, '#screen-settings');
        await applyScale(page, device, scale, dataSize);
        await audit(page, scope, 'screen-settings', '#btn-settings-close', device);
        await page.locator('#btn-settings-close').click();
        await waitForScreen(page, '#screen-menu');
        await page.waitForTimeout(80);

        // 3. Campaign list
        await page.locator('#btn-campaign').click();
        await waitForScreen(page, '#screen-levels');
        await applyScale(page, device, scale, dataSize);
        await audit(page, scope, 'screen-levels', '.level-tile', device);
        await page.locator('#btn-levels-close').click();
        await waitForScreen(page, '#screen-menu');
        await page.waitForTimeout(80);

        // 4. Quick Match (ready panel with long Chinese player names)
        await page.locator('#btn-quick').click();
        await waitForScreen(page, '#screen-quick');
        await page.waitForFunction(() => !document.getElementById('quick-actions-ready')?.hidden, { timeout: 8000 });
        await applyScale(page, device, scale, dataSize);
        await audit(page, scope, 'screen-quick', '#btn-quick-ready', device);
        // Return to a clean Home (the ready panel has no Back button).
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu', {
          timeout: 15000,
        });
        await waitForScreen(page, '#screen-menu');
        await applyScale(page, device, scale, dataSize);

        // 5. Duel lobby
        await page.locator('#btn-duel').click();
        await waitForScreen(page, '#screen-duel');
        await page.waitForFunction(() => !document.getElementById('duel-lobby')?.hidden, { timeout: 8000 });
        await applyScale(page, device, scale, dataSize);
        await audit(page, scope, 'screen-duel', '#btn-duel-create', device);
        await page.locator('#btn-duel-lobby-back').click();
        await waitForScreen(page, '#screen-menu');
        await page.waitForTimeout(80);

        // 6. Crates
        await page.locator('#btn-shop').click();
        await waitForScreen(page, '#screen-loot');
        await page.waitForFunction(() => document.querySelectorAll('#shop-grid .shop-tile').length > 0, { timeout: 8000 });
        await applyScale(page, device, scale, dataSize);
        await audit(page, scope, 'screen-loot', '#btn-loot-close', device);
        await page.locator('#btn-loot-close').click();
        await waitForScreen(page, '#screen-menu');
        await page.waitForTimeout(80);

        // 7. Collection
        await page.locator('#btn-collection').click();
        await waitForScreen(page, '#screen-collection');
        await page.waitForFunction(() => document.querySelectorAll('#collection-grid .collection-tile, #collection-grid .col-tile').length > 0, {
          timeout: 8000,
        });
        await applyScale(page, device, scale, dataSize);
        await audit(page, scope, 'screen-collection', '#btn-collection-back', device);
        await page.locator('#btn-collection-back').click();
        await waitForScreen(page, '#screen-menu');
        await page.waitForTimeout(80);

        // 8. Leaderboard
        await page.locator('#btn-board').click();
        await waitForScreen(page, '#screen-board');
        await page.waitForFunction(() => document.querySelectorAll('#board-list .board-row').length >= 3, { timeout: 8000 });
        await applyScale(page, device, scale, dataSize);
        await audit(page, scope, 'screen-board', '#btn-board-close', device);
        await page.locator('#btn-board-close').click();
        await waitForScreen(page, '#screen-menu');
        await page.waitForTimeout(80);

        // 9. Pause (start an Infinite run, pause, audit)
        await page.locator('#btn-start').click();
        await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'playing', { timeout: 8000 });
        await page.locator('#btn-pause').click();
        await waitForScreen(page, '#screen-pause');
        await applyScale(page, device, scale, dataSize);
        await audit(page, scope, 'screen-pause', '#btn-resume', device);
        await page.locator('#btn-resume').click();
        await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'playing', { timeout: 8000 });

        // 10. Game over (kill the run, audit)
        await page.evaluate(() => window.__neonDodge.debugKill(1234));
        await waitForScreen(page, '#screen-over');
        await applyScale(page, device, scale, dataSize);
        await audit(page, scope, 'screen-over', '#btn-over-save-result', device);

        eq(errors.length, 0, `${scope}: no page errors (${errors.join(' | ')})`);
      } catch (err) {
        failures.push({ scope, screenId: 'flow', kind: 'flow-error', detail: String(err?.stack || err), el: '' });
        await page.screenshot({ path: shot(`${device.id}-${label}-flow-error.png`) }).catch(() => {});
      } finally {
        await context.close();
      }
      const own = failures.filter((f) => f.scope === scope);
      const pass = own.length === 0;
      console.log(`${pass ? 'PASS' : 'FAIL'} ${scope}`);
      if (!pass) {
        for (const f of own) {
          console.log(`  - [${f.screenId}] ${f.kind}: ${f.el} ${f.detail}`);
        }
      }
    }
  }

  await runNarrowChecks();

  console.log('\n=== 150% Chinese scroll and clip rules ===');
  for (const [key, entry] of scrollReport) {
    console.log(`\n${key} (${entry.scope}) primary=${entry.primary ? entry.primary.el : 'n/a'}`);
    for (const s of entry.scrolls) console.log(`  scroll: ${s}`);
    for (const c of entry.clips) console.log(`  clip:   ${c}`);
  }

  const expectedAudits = ONLY.size ? ONLY.size * 10 : DEVICES.length * SCALES.length * 10;
  ok(audits === expectedAudits, `expected ${expectedAudits} screen audits, ran ${audits}`);
  console.log(
    `\nTEXT SCALE LAYOUT TEST: ${failures.length === 0 ? 'PASS' : `FAIL (${failures.length})`} ` +
      `(${audits} screen audits, ${elementChecks} element checks, ${controlChecks} control checks, ` +
      `${textChecks} text checks, ${checks} meta assertions, ` +
      `${NARROW_DEVICES.length * NARROW_SCALES.length * 2} narrow HUD/pause/campaign scopes)`,
  );
  if (failures.length) {
    console.log(`Failures: ${failures.length}`);
    process.exitCode = 1;
  }
} catch (err) {
  fatal = err;
} finally {
  await Promise.race([browser.close().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 1000))]);
  vite.kill('SIGKILL');
  await new Promise((resolve) => setTimeout(resolve, 200));
}
if (fatal) {
  console.error('TEXT SCALE LAYOUT TEST: ERROR');
  console.error(fatal);
  process.exit(1);
}
process.exit(process.exitCode ?? 0);
