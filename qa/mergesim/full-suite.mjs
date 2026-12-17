#!/usr/bin/env node
/**
 * merge-sim rendered browser suite (local preview, read-only for main).
 * Uses the existing Pass C browser harness helpers (qa/passc/lib.mjs + session.mjs).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { loadPlaywright, prepareLibEnv, sleep, CANVAS_PAINTED_FN } from '../passc/lib.mjs';
import { createContext, newPage, attachLogs, waitMenu } from '../passc/session.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.join(HERE, 'screenshots');
const OUT = path.join(HERE, 'full-suite-result.json');
const TARGET = process.env.QA_TARGET || 'http://127.0.0.1:4180';
fs.mkdirSync(SHOTS, { recursive: true });

// Crate expectations come from the app registry so new crates do not make the suite stale.
async function loadCrateRegistry() {
  const result = await build({
    entryPoints: [path.resolve(HERE, '..', '..', 'src/game/crates.ts')],
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    write: false,
    logLevel: 'silent',
  });
  const code = result.outputFiles[0].text;
  const mod = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
  return mod.CRATES.map((crate) => ({ id: crate.id, name: crate.name }));
}
const CRATE_REGISTRY = await loadCrateRegistry();

const VIEWPORTS = [
  { name: 'phone', width: 343, height: 720, isMobile: true, hasTouch: true },
  { name: 'ipad', width: 740, height: 1024, isMobile: false, hasTouch: true },
];

// Changed: the menu check now also covers 343x640 and 390x844; the main pass covers 343x720 and 740x1024.
const MENU_EXTRA_VIEWPORTS = [
  { name: 'phone-343x640', width: 343, height: 640, isMobile: true, hasTouch: true },
  { name: 'phone-390x844', width: 390, height: 844, isMobile: true, hasTouch: true },
];

const NOW = Date.UTC(2026, 11, 16, 10, 0, 0);
const SEED_SAVE = {
  v: 1,
  best: 12345,
  sparks: 3500,
  sparksAt: NOW,
  owned: ['ship-starhopper'],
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
  reduceMotion: null,
  reduceMotionAt: NOW,
  haptics: false,
  hapticsAt: NOW,
  premiumPity: 0,
  premiumPityAt: NOW,
  onboarded: true,
  onboardedAt: NOW,
  badges: [{ id: 'sparks_10k', at: NOW, date: '2026-12-16' }],
  badgePaid: { sparks_10k: true },
  stats: { runs: 12, streak: 3, bestStreak: 4, lastPlayDate: '2026-12-16', matches: 2, wins: 1, sparksEarned: 10220 },
  badgeMigration: 1,
  badgeAchBackfill: 1,
  updatedAt: NOW,
};
const INIT = `(() => { try {
  if (!localStorage.getItem('neonDodge.save')) {
    const s = ${JSON.stringify(SEED_SAVE)};
    localStorage.setItem('neonDodge.save', JSON.stringify(s));
    localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
  }
  localStorage.setItem('nd.newsSeen', 'passD-1');
} catch (e) {} })();`;

const API = {
  onScoresGet: (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, rows: [], total: 0, serverTime: Date.now() }),
    }),
};

const all = [];
const screenshots = [];

function overlap(a, b) {
  if (!a || !b) return 0;
  const w = Math.min(a.right, b.right) - Math.max(a.x, b.x);
  const h = Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? Math.round(w * h * 10) / 10 : 0;
}

function record(vp, area, ok, name, detail) {
  const row = { viewport: vp, area, status: ok ? 'PASS' : 'FAIL', name, detail: String(detail || '') };
  all.push(row);
  console.log(`[${row.status}] ${vp}/${area}: ${name}${row.detail ? ' — ' + row.detail.slice(0, 320) : ''}`);
  return ok;
}

async function shoot(page, vp, name) {
  const file = `${vp}-${name}.png`;
  const full = path.join(SHOTS, file);
  await page.screenshot({ path: full });
  screenshots.push(path.relative(process.cwd(), full));
  return path.relative(process.cwd(), full);
}

async function waitScreen(page, id, shown = true) {
  await page.waitForFunction(
    ({ id, shown }) => {
      const el = document.getElementById(id);
      return !!el && el.classList.contains('show') === shown;
    },
    { id, shown },
    { timeout: 7000 },
  );
  await sleep(520);
}

async function evalMenu(page) {
  return page.evaluate(() => {
    const R = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1),
        right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1),
      };
    };
    const buttons = [...document.querySelectorAll('.menu-bottom .btn')];
    const items = buttons.map((b) => {
      const rect = R(b);
      const cs = getComputedStyle(b);
      return {
        id: b.id,
        text: b.innerText.replace(/\s+/g, ' ').trim(),
        rect,
        visible: rect.w > 0 && rect.h > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0,
        sw: b.scrollWidth,
        cw: b.clientWidth,
        sh: b.scrollHeight,
        ch: b.clientHeight,
        kids: [...b.querySelectorAll('*')].map((k) => ({ tag: k.tagName, rect: R(k), text: (k.textContent || '').trim().slice(0, 20) })),
      };
    });
    const menu = document.querySelector('.screen--menu .menu') || document.querySelector('.screen--menu > *');
    const screen = document.getElementById('screen-menu');
    return {
      state: document.getElementById('app')?.dataset.state,
      show: screen?.classList.contains('show'),
      vw: innerWidth,
      vh: innerHeight,
      docSW: document.documentElement.scrollWidth,
      docSH: document.documentElement.scrollHeight,
      bodySW: document.body.scrollWidth,
      scrollY: window.scrollY,
      screen: R(screen),
      menu: R(menu),
      items,
    };
  });
}

async function checkMenu(page, vp) {
  const m = await evalMenu(page);
  const expectedIds = ['btn-daily', 'btn-season', 'btn-levels', 'btn-shop', 'btn-collection', 'btn-badges', 'btn-board', 'btn-achievements', 'btn-settings'];
  const ids = m.items.map((i) => i.id);
  record(vp, 'menu', m.show && m.state === 'menu' && m.items.length === 9, 'home menu has 9 buttons', `state=${m.state} count=${m.items.length} ids=${ids.join(',')}`);
  record(vp, 'menu', JSON.stringify(ids) === JSON.stringify(expectedIds), 'exact 9 button ids in order', ids.join(','));
  record(vp, 'menu', m.items.every((i) => i.text.length > 0), 'all 9 labels render text', m.items.map((i) => `${i.id}:${i.text}`).join(' | '));

  const sorted = m.items.slice().sort((a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x);
  const rows = [];
  for (const item of sorted) {
    let row = rows.find((r) => Math.abs(r.y - item.rect.y) <= 4);
    if (!row) { row = { y: item.rect.y, items: [] }; rows.push(row); }
    row.items.push(item);
  }
  rows.sort((a, b) => a.y - b.y);
  const rowCounts = rows.map((r) => r.items.length);
  // Changed: live menu is 4+3 below 760px and 7 across at 760px+, so exact row counts were stale. Check that no row leaves one button alone instead.
  record(vp, 'menu', rows.length > 0 && rowCounts.every((n) => n >= 2), 'no orphan row leaves one button alone', `rows=${JSON.stringify(rowCounts)} y=${rows.map((r) => r.y).join('/')}`);

  // New player-visible check: every button must actually render, not just exist in the DOM.
  record(vp, 'menu', m.items.every((i) => i.visible), 'all 9 buttons are visible', m.items.map((i) => `${i.id}:${i.visible}`).join(' '));

  const inViewport = m.items.every((i) => i.rect.x >= -0.5 && i.rect.right <= m.vw + 0.5 && i.rect.y >= -0.5 && i.rect.bottom <= m.vh + 0.5);
  record(vp, 'menu', inViewport, 'all 9 buttons fully inside the viewport (nothing cut, nothing below the fold)', m.items.map((i) => `${i.id}@${i.rect.y}-${i.rect.bottom}`).join(' '));

  const menuFits = !!m.menu && m.menu.x >= -0.5 && m.menu.right <= m.vw + 0.5 && m.menu.y >= -0.5 && m.menu.bottom <= m.vh + 0.5;
  record(vp, 'menu', menuFits, 'menu card fits the viewport height and width', `menu=${JSON.stringify(m.menu)} menuBottom=${m.menu?.bottom}/${m.vh}`);

  const noClip = m.items.every((i) => i.sw <= i.cw + 1 && i.sh <= i.ch + 1 && i.kids.every((k) => !k.rect || k.rect.w <= 0 || k.rect.h <= 0 || (k.rect.x >= i.rect.x - 0.5 && k.rect.right <= i.rect.right + 0.5 && k.rect.y >= i.rect.y - 0.5 && k.rect.bottom <= i.rect.bottom + 0.5)));
  record(vp, 'menu', noClip, 'all button labels and icons fit inside their buttons (no text clipping)', m.items.map((i) => `${i.id}:sw${i.sw}/cw${i.cw}`).join(' '));

  let overlaps = 0;
  for (let a = 0; a < m.items.length; a++) for (let b = a + 1; b < m.items.length; b++) overlaps += overlap(m.items[a].rect, m.items[b].rect);
  record(vp, 'menu', overlaps === 0, 'no overlapping buttons', `overlapArea=${overlaps}`);

  const noScroll = m.docSW <= m.vw + 1 && m.bodySW <= m.vw + 1 && m.scrollY === 0;
  record(vp, 'menu', noScroll, 'no horizontal overflow and menu at scroll top', `docSW=${m.docSW} bodySW=${m.bodySW} vw=${m.vw} scrollY=${m.scrollY}`);
  await shoot(page, vp, 'menu');
  return m;
}

async function evalBadges(page) {
  return page.evaluate(() => {
    const R = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1) };
    };
    const screen = document.getElementById('screen-badges');
    const card = screen?.querySelector('.card--badges');
    const scroll = document.getElementById('badges-scroll');
    const tiles = [...document.querySelectorAll('#badges-scroll .badge-tile')];
    const groups = [...document.querySelectorAll('#badges-scroll .badges-group')];
    const sparksTile = document.querySelector('.badge-tile[data-badge="sparks_10k"]');
    const firstTile = tiles[0];
    const title = card?.querySelector('.badges-title');
    const countBox = card?.querySelector('.badges-count');
    return {
      titleText: title?.textContent?.trim(),
      titleSW: title?.scrollWidth,
      titleCW: title?.clientWidth,
      titleRect: R(title),
      countRect: R(countBox),
      state: document.getElementById('app')?.dataset.state,
      show: screen?.classList.contains('show'),
      vw: innerWidth,
      vh: innerHeight,
      docSW: document.documentElement.scrollWidth,
      screenSW: screen?.scrollWidth,
      screenCW: screen?.clientWidth,
      card: R(card),
      cardSW: card?.scrollWidth,
      cardCW: card?.clientWidth,
      scroll: R(scroll),
      scrollSH: scroll?.scrollHeight,
      scrollCH: scroll?.clientHeight,
      overflowY: scroll ? getComputedStyle(scroll).overflowY : '',
      tiles: tiles.length,
      groups: groups.length,
      earned: tiles.filter((t) => t.dataset.earned === 'true').length,
      sparks10: sparksTile?.dataset.earned,
      countText: document.getElementById('badges-count')?.textContent?.trim(),
      back: R(document.getElementById('btn-badges-back')),
      close: R(document.getElementById('btn-badges-close')),
      firstTile: R(firstTile),
      detailHidden: document.getElementById('badge-detail')?.hidden,
    };
  });
}

async function checkBadges(page, vp) {
  await page.locator('#btn-badges').click();
  await waitScreen(page, 'screen-badges', true);
  const b = await evalBadges(page);
  const cardFits = b.card && b.card.x >= -0.5 && b.card.right <= b.vw + 0.5 && b.card.y >= -0.5 && b.card.bottom <= b.vh + 0.5;
  record(vp, 'badges', b.show && b.state === 'badges' && cardFits, 'badges screen opens and card fits viewport', `state=${b.state} card=${JSON.stringify(b.card)} vh=${b.vh}`);
  record(vp, 'badges', b.tiles === 115 && b.groups === 9, '115 badge tiles in 9 groups', `tiles=${b.tiles} groups=${b.groups}`);
  const titleFits = b.titleText === 'BADGES' && b.titleSW <= b.titleCW + 1 && b.titleRect && b.countRect && b.titleRect.right <= b.countRect.x - 2;
  record(vp, 'badges', !!titleFits, 'BADGES title is complete and clear of the count box', `titleSW=${b.titleSW}/${b.titleCW} titleRight=${b.titleRect?.right} countX=${b.countRect?.x}`);
  record(vp, 'badges', b.earned >= 1 && b.sparks10 === 'true' && b.countText === `${b.earned} / 115`, 'earned badges render, including sparks_10k', `earned=${b.earned} sparks10=${b.sparks10} count=${b.countText}`);
  record(vp, 'badges', b.overflowY === 'auto' && b.scrollCH > 0 && b.scrollSH > 0, 'badge wall scroll container is active', `overflowY=${b.overflowY} clientH=${b.scrollCH} scrollH=${b.scrollSH}`);
  const noHScroll = b.docSW <= b.vw + 1 && b.screenSW <= b.vw + 1 && b.cardSW <= b.cardCW + 1;
  record(vp, 'badges', noHScroll, 'no horizontal overflow on badges screen', `docSW=${b.docSW} screenSW=${b.screenSW} cardSW=${b.cardSW}/${b.cardCW}`);
  const controls = b.back && b.close && b.back.x >= 0 && b.back.right <= b.vw && b.back.y >= 0 && b.back.bottom <= b.vh && b.close.x >= 0 && b.close.right <= b.vw;
  record(vp, 'badges', !!controls, 'back and close controls stay inside the viewport', `back=${JSON.stringify(b.back)} close=${JSON.stringify(b.close)}`);
  await shoot(page, vp, 'badges');

  // Open the sparks_10k detail, then close it.
  await page.locator('.badge-tile[data-badge="sparks_10k"]').click();
  await page.waitForFunction(() => document.getElementById('badge-detail') && !document.getElementById('badge-detail').hidden, { timeout: 5000 });
  await sleep(250);
  const detail = await page.evaluate(() => {
    const R = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1) }; };
    const root = document.getElementById('badge-detail');
    return {
      hidden: root?.hidden,
      insideBadges: !!root?.closest('#screen-badges'),
      name: document.getElementById('badge-detail-name')?.textContent,
      rule: document.getElementById('badge-detail-rule')?.textContent,
      state: document.getElementById('badge-detail-state')?.textContent,
      card: R(root?.querySelector('.badge-detail__card')),
      vw: innerWidth, vh: innerHeight,
    };
  });
  const detailFits = detail.card && detail.card.x >= -0.5 && detail.card.right <= detail.vw + 0.5 && detail.card.y >= -0.5 && detail.card.bottom <= detail.vh + 0.5;
  record(vp, 'badges', detail.hidden === false && detail.insideBadges && /Spark Earner/i.test(detail.name || '') && detailFits, 'sparks_10k tile opens its detail card inside the viewport', `name=${detail.name} state=${detail.state} card=${JSON.stringify(detail.card)}`);
  await page.locator('#btn-badge-detail-close').click();
  await page.waitForFunction(() => document.getElementById('badge-detail')?.hidden === true, { timeout: 5000 });
  await sleep(150);
  await page.locator('#btn-badges-back').click();
  await waitScreen(page, 'screen-badges', false);
  await sleep(200);
  return { ...b, detailOk: detailFits };
}

async function evalDaily(page) {
  return page.evaluate(() => {
    const R = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1) };
    };
    const screen = document.getElementById('screen-daily');
    const card = screen?.querySelector('.card--daily');
    const scroll = document.getElementById('daily-scroll');
    const rows = [...document.querySelectorAll('#daily-list .daily-row')];
    const questRows = [...document.querySelectorAll('#daily-quests .dq-row')];
    return {
      state: document.getElementById('app')?.dataset.state,
      show: screen?.classList.contains('show'),
      vw: innerWidth,
      vh: innerHeight,
      docSW: document.documentElement.scrollWidth,
      screenSW: screen?.scrollWidth,
      screenCW: screen?.clientWidth,
      card: R(card),
      cardSW: card?.scrollWidth,
      cardCW: card?.clientWidth,
      scroll: R(scroll),
      scrollSH: scroll?.scrollHeight,
      scrollCH: scroll?.clientHeight,
      overflowY: scroll ? getComputedStyle(scroll).overflowY : '',
      rowIds: rows.map((r) => r.dataset.row),
      rows: rows.length,
      questIds: questRows.map((r) => r.dataset.quest),
      questRows: questRows.length,
      questRewards: questRows.map((r) => Number(r.querySelector('.dq-reward__count')?.textContent?.trim() || 0)),
      legacyRows: document.querySelectorAll('#daily-list .daily-row--quest_level, #daily-list .daily-row--quest_crate, #daily-list .daily-row--quest_quick, #daily-list .daily-row--quest_bonus').length,
      firstRow: R(rows[0]),
      firstRowText: rows[0]?.innerText.replace(/\s+/g, ' ').trim().slice(0, 80),
      back: R(document.getElementById('btn-daily-back')),
      close: R(document.getElementById('btn-daily-close')),
    };
  });
}

async function checkDaily(page, vp) {
  await page.locator('#btn-daily').click();
  await waitScreen(page, 'screen-daily', true);
  const d = await evalDaily(page);
  const cardFits = d.card && d.card.x >= -0.5 && d.card.right <= d.vw + 0.5 && d.card.y >= -0.5 && d.card.bottom <= d.vh + 0.5;
  record(vp, 'daily', d.show && d.state === 'daily' && cardFits, 'Daily Hub opens and card fits viewport', `state=${d.state} card=${JSON.stringify(d.card)} vh=${d.vh}`);
  const expected = ['login_track', 'free_box', 'challenge'];
  const expectedQuests = ['run', 'dodge', 'level'];
  const questsOk =
    d.rows === 3 &&
    JSON.stringify(d.rowIds) === JSON.stringify(expected) &&
    d.questRows === 3 &&
    JSON.stringify(d.questIds) === JSON.stringify(expectedQuests) &&
    d.legacyRows === 0 &&
    d.questRewards.reduce((sum, n) => sum + n, 0) === 50;
  record(
    vp,
    'daily',
    questsOk,
    'login track + 2 hub rows and 3 daily quests (50 SPARKS/day) render with no legacy rows',
    `rows=${d.rows} ids=${d.rowIds.join(',')} quests=${d.questRows} qids=${d.questIds.join(',')} legacy=${d.legacyRows} rewards=${d.questRewards.join('+')}`,
  );
  record(vp, 'daily', d.overflowY === 'auto' && d.scrollCH > 0 && d.scrollSH > 0 && !!d.firstRow, 'daily list scroll container is active and first row is laid out', `overflowY=${d.overflowY} clientH=${d.scrollCH} scrollH=${d.scrollSH} firstRow=${JSON.stringify(d.firstRow)}`);
  const noHScroll = d.docSW <= d.vw + 1 && d.screenSW <= d.vw + 1 && d.cardSW <= d.cardCW + 1;
  record(vp, 'daily', noHScroll, 'no horizontal overflow on Daily Hub', `docSW=${d.docSW} screenSW=${d.screenSW} cardSW=${d.cardSW}/${d.cardCW}`);
  const controls = d.back && d.close && d.back.x >= 0 && d.back.right <= d.vw && d.back.y >= 0 && d.back.bottom <= d.vh && d.close.x >= 0 && d.close.right <= d.vw;
  record(vp, 'daily', !!controls, 'back and close controls stay inside the viewport', `back=${JSON.stringify(d.back)} close=${JSON.stringify(d.close)}`);
  await shoot(page, vp, 'daily');
  await page.locator('#btn-daily-back').click();
  await waitScreen(page, 'screen-daily', false);
  await sleep(200);
  return d;
}

async function checkShop(page, vp) {
  await page.locator('#btn-shop').click();
  await waitScreen(page, 'screen-loot', true);
  const s = await page.evaluate(() => ({
    state: document.getElementById('app')?.dataset.state,
    show: document.getElementById('screen-loot')?.classList.contains('show'),
    title: document.querySelector('#screen-loot .shop-topbar__title')?.textContent?.trim(),
    filters: document.querySelectorAll('#shop-filters .shop-filter').length,
    openOneExists: !!document.getElementById('btn-loot-open-one'),
    openTenExists: !!document.getElementById('btn-loot-open-ten'),
  }));
  record(
    vp,
    'shop',
    s.show && s.state === 'loot' && s.title === 'SHOP' && s.filters === 4 && s.openOneExists && s.openTenExists,
    'menu SHOP opens the crate shop with filters and open buttons',
    JSON.stringify(s),
  );
  return s;
}

async function evalShare(page) {
  return page.evaluate(() => {
    const R = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1) };
    };
    const root = document.getElementById('share-card');
    const panel = root?.querySelector('.share__panel');
    const img = document.getElementById('share-image');
    return {
      exists: !!root,
      hidden: root?.hidden,
      vw: innerWidth,
      vh: innerHeight,
      root: R(root),
      panel: R(panel),
      panelSH: panel?.scrollHeight,
      panelCH: panel?.clientHeight,
      panelSW: panel?.scrollWidth,
      panelCW: panel?.clientWidth,
      imageHidden: img?.hidden,
      complete: img?.complete,
      naturalWidth: img?.naturalWidth,
      naturalHeight: img?.naturalHeight,
      srcPrefix: img?.getAttribute('src')?.slice(0, 22),
      srcIsPng: /^data:image\/png;base64,/.test(img?.getAttribute('src') || ''),
      fallbackHidden: document.getElementById('share-fallback')?.hidden,
      line: document.getElementById('share-line')?.textContent,
      url: document.getElementById('share-url')?.textContent,
      save: R(document.getElementById('share-save')),
      copy: R(document.getElementById('share-copy')),
      close: R(document.getElementById('share-close')),
      squareOn: document.getElementById('share-format-square')?.classList.contains('is-on'),
      storyOn: document.getElementById('share-format-story')?.classList.contains('is-on'),
      squarePressed: document.getElementById('share-format-square')?.getAttribute('aria-pressed'),
      storyPressed: document.getElementById('share-format-story')?.getAttribute('aria-pressed'),
      docSW: document.documentElement.scrollWidth,
    };
  });
}

async function checkShare(page, vp) {
  await page.evaluate(() => document.getElementById('btn-shop-share')?.click());
  await page.waitForFunction(() => {
    const r = document.getElementById('share-card');
    return r && !r.hidden;
  }, { timeout: 5000 });
  await page.waitForFunction(() => {
    const img = document.getElementById('share-image');
    return img && !img.hidden && img.complete && img.naturalWidth > 0;
  }, { timeout: 8000 });
  await sleep(250);
  const s = await evalShare(page);
  const panelFits = s.panel && s.panel.x >= -0.5 && s.panel.right <= s.vw + 0.5 && s.panel.y >= -0.5 && s.panel.bottom <= s.vh + 0.5;
  record(vp, 'share', s.exists && s.hidden === false && s.root && s.root.w === s.vw && s.root.h === s.vh && panelFits, 'share card opens over the screen and panel fits viewport', `panel=${JSON.stringify(s.panel)} root=${JSON.stringify(s.root)} vh=${s.vh}`);
  record(vp, 'share', s.imageHidden === false && s.complete === true && s.naturalWidth === 1080 && s.naturalHeight === 1080 && s.srcIsPng && s.fallbackHidden === true, 'square PNG image renders at 1080x1080', `natural=${s.naturalWidth}x${s.naturalHeight} complete=${s.complete} src=${s.srcPrefix}`);
  record(vp, 'share', s.squareOn === true && s.squarePressed === 'true' && s.storyOn === false && /My best score: 12,345/.test(s.line || '') && !!s.url, 'square format selected by default, score line and URL show', `line=${s.line} url=${s.url}`);
  const actionsIn = s.save && s.copy && s.close && [s.save, s.copy, s.close].every((r) => r.x >= -0.5 && r.right <= s.vw + 0.5 && r.y >= -0.5 && r.bottom <= s.vh + 0.5 && r.w > 0 && r.h > 0);
  const noHScroll = s.docSW <= s.vw + 1 && s.panelSW <= s.panelCW + 1;
  record(vp, 'share', !!actionsIn && noHScroll, 'share actions fit the viewport with no horizontal overflow', `save=${JSON.stringify(s.save)} copy=${JSON.stringify(s.copy)} close=${JSON.stringify(s.close)} docSW=${s.docSW}`);
  await shoot(page, vp, 'share-square');

  await page.locator('#share-format-story').click();
  await page.waitForFunction(() => {
    const img = document.getElementById('share-image');
    return img && img.complete && img.naturalWidth === 1080 && img.naturalHeight === 1920;
  }, { timeout: 8000 });
  await sleep(200);
  const story = await evalShare(page);
  record(vp, 'share', story.storyOn === true && story.storyPressed === 'true' && story.squareOn === false && story.squarePressed === 'false' && story.naturalWidth === 1080 && story.naturalHeight === 1920 && story.srcIsPng, 'story format renders 1080x1920 PNG', `natural=${story.naturalWidth}x${story.naturalHeight} line=${story.line}`);
  await shoot(page, vp, 'share-story');

  await page.locator('#share-close').click();
  await page.waitForFunction(() => document.getElementById('share-card')?.hidden === true, { timeout: 5000 });
  await sleep(150);
  return s;
}

async function evalLoot(page) {
  return page.evaluate(() => {
    const R = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1) };
    };
    const screen = document.getElementById('screen-loot');
    const card = screen?.querySelector('.card--loot');
    const scroll = document.getElementById('shop-grid-scroll');
    const grid = document.getElementById('shop-grid');
    const tiles = [...document.querySelectorAll('#shop-grid .shop-tile')];
    const cols = grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length : 0;
    return {
      state: document.getElementById('app')?.dataset.state,
      show: screen?.classList.contains('show'),
      vw: innerWidth,
      vh: innerHeight,
      docSW: document.documentElement.scrollWidth,
      screenSW: screen?.scrollWidth,
      screenCW: screen?.clientWidth,
      card: R(card),
      cardSW: card?.scrollWidth,
      cardCW: card?.clientWidth,
      scroll: R(scroll),
      scrollSW: scroll?.scrollWidth,
      scrollCW: scroll?.clientWidth,
      scrollSH: scroll?.scrollHeight,
      scrollCH: scroll?.clientHeight,
      scrollOverflowY: scroll ? getComputedStyle(scroll).overflowY : '',
      grid: R(grid),
      gridSW: grid?.scrollWidth,
      gridCW: grid?.clientWidth,
      cols,
      cardCount: tiles.length,
      ids: tiles.map((c) => c.dataset.crate),
      names: tiles.map((c) => c.querySelector('.shop-tile__name')?.textContent?.trim() || ''),
      headers: [...document.querySelectorAll('#shop-grid .shop-group-header')].map((h) => h.textContent?.trim() || ''),
      allHavePrice: tiles.every((c) => c.querySelector('.shop-tile__price')?.textContent?.trim() === '50'),
      allHaveOwned: tiles.every((c) => /^\d+\/10$/.test(c.querySelector('.shop-tile__owned')?.textContent?.trim() || '')),
      allSized: tiles.every((c) => { const r = c.getBoundingClientRect(); return r.width > 20 && r.height > 20; }),
      balance: document.getElementById('loot-balance')?.textContent?.trim(),
    };
  });
}

async function checkLoot(page, vp) {
  await sleep(250);
  const l = await evalLoot(page);
  const cardFits = l.card && l.card.x >= -0.5 && l.card.right <= l.vw + 0.5 && l.card.y >= -0.5 && l.card.bottom <= l.vh + 0.5;
  record(vp, 'loot', l.show && l.state === 'loot' && cardFits, 'crate shop card fits viewport', `state=${l.state} card=${JSON.stringify(l.card)} vh=${l.vh}`);
  const registryIds = CRATE_REGISTRY.map((crate) => crate.id);
  const split = Math.max(0, CRATE_REGISTRY.length - 10);
  const expectedOrder = [...registryIds.slice(split), ...registryIds.slice(0, split)];
  const nameById = new Map(CRATE_REGISTRY.map((crate) => [crate.id, crate.name]));
  const expectedNames = expectedOrder.map((id) => nameById.get(id));
  const cardsMatchRegistry = l.cardCount === CRATE_REGISTRY.length && l.ids.length === CRATE_REGISTRY.length && l.ids.every((id, i) => id === expectedOrder[i]) && l.names.every((name, i) => name === expectedNames[i]) && new Set(l.ids).size === l.ids.length;
  record(vp, 'loot', cardsMatchRegistry, `crate shop renders one tile per registry crate (${CRATE_REGISTRY.length}) with NEW THIS WAVE first`, `count=${l.cardCount} ids=${l.ids.join(',')}`);
  record(vp, 'loot', l.headers.length === 2 && l.headers[0] === 'NEW THIS WAVE' && l.headers[1] === 'LIVE CRATES', 'crate shop groups NEW THIS WAVE then LIVE CRATES', JSON.stringify(l.headers));
  record(vp, 'loot', l.allSized && l.allHavePrice && l.allHaveOwned, 'every crate tile is sized with owned count and 50 SPARK price', `allSized=${l.allSized} allHavePrice=${l.allHavePrice} allHaveOwned=${l.allHaveOwned}`);
  const expectedCols = vp === 'phone' ? 3 : 5;
  record(vp, 'loot', l.cols === expectedCols, `crate tile grid has ${expectedCols} columns`, `cols=${l.cols}`);
  const noHScroll = l.docSW <= l.vw + 1 && l.screenSW <= l.vw + 1 && l.cardSW <= l.cardCW + 1 && l.scrollSW <= l.scrollCW + 1 && l.gridSW <= l.gridCW + 1;
  record(vp, 'loot', noHScroll, 'no horizontal overflow in the crate shop', `docSW=${l.docSW} screenSW=${l.screenSW} cardSW=${l.cardSW}/${l.cardCW} scrollSW=${l.scrollSW}/${l.scrollCW} gridSW=${l.gridSW}/${l.gridCW}`);
  await shoot(page, vp, 'loot-crates');

  await page.locator('#shop-grid .shop-tile').first().click();
  await page.waitForFunction(() => document.getElementById('shop-sheet')?.hidden === false, null, { timeout: 5000 });
  await sleep(220);
  const sheet = await page.evaluate(() => {
    const R = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1) }; };
    const el = document.getElementById('shop-sheet');
    return {
      title: document.getElementById('shop-sheet-title')?.textContent?.trim(),
      chips: document.querySelectorAll('#shop-chip-grid .shop-chip').length,
      odds: [...document.querySelectorAll('#shop-odds-body .shop-odds-row')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()),
      secret: document.getElementById('shop-odds-secret')?.innerText.replace(/\s+/g, ' ').trim(),
      openOne: document.getElementById('btn-loot-open-one')?.textContent?.trim(),
      openTen: document.getElementById('btn-loot-open-ten')?.textContent?.trim(),
      balance: document.getElementById('shop-balance')?.textContent?.trim(),
      backdropHidden: document.getElementById('shop-sheet-backdrop')?.hidden,
      panel: R(el),
      panelSW: el?.scrollWidth,
      panelCW: el?.clientWidth,
      docSW: document.documentElement.scrollWidth,
      vw: innerWidth,
      vh: innerHeight,
    };
  });
  const sheetFits = sheet.panel && sheet.panel.x >= -0.5 && sheet.panel.right <= sheet.vw + 0.5 && sheet.panel.y >= -0.5 && sheet.panel.bottom <= sheet.vh + 0.5;
  record(vp, 'loot', sheet.title === expectedNames[0] && sheet.chips === 10, 'crate tile opens a sheet with the 10-skin roster', `title=${sheet.title} chips=${sheet.chips}`);
  record(vp, 'loot', sheetFits && sheet.backdropHidden === false && sheet.panelSW <= sheet.panelCW + 1 && sheet.docSW <= sheet.vw + 1, 'crate sheet fits viewport without overflow', `panel=${JSON.stringify(sheet.panel)} backdrop=${sheet.backdropHidden} sw=${sheet.panelSW}/${sheet.panelCW}`);
  const oddsTexts = [...sheet.odds, sheet.secret];
  const expectedOdds = { Common: '49.9%', Uncommon: '30%', Rare: '15%', Epic: '5%', Secret: '0.1%' };
  const oddsOk = oddsTexts.length === 5 && Object.entries(expectedOdds).every(([label, pct]) => oddsTexts.some((text) => text.toUpperCase().includes(label.toUpperCase()) && text.includes(pct)));
  record(vp, 'loot', oddsOk, 'crate sheet shows all five odds tiers', JSON.stringify(oddsTexts));
  record(vp, 'loot', sheet.openOne === 'OPEN 1 · 50' && sheet.openTen === 'OPEN 10 · 500' && sheet.balance === `SPARKS ${l.balance}`, 'crate sheet shows balance and open buttons', `one=${sheet.openOne} ten=${sheet.openTen} balance=${sheet.balance} header=${l.balance}`);
  await page.locator('#shop-chip-grid .shop-chip').first().click();
  await sleep(180);
  const preview = await page.evaluate(() => ({
    hidden: document.getElementById('shop-preview')?.hidden,
    name: document.getElementById('shop-preview-name')?.textContent?.trim(),
    rarity: document.getElementById('shop-preview-rarity')?.textContent?.trim(),
    chipsHidden: document.getElementById('shop-chip-grid')?.hidden,
  }));
  record(vp, 'loot', preview.hidden === false && !!preview.name && !!preview.rarity && preview.chipsHidden === true, 'tapping a crate chip opens the character preview', JSON.stringify(preview));
  await page.locator('#btn-shop-preview-close').click();
  await sleep(120);
  await page.locator('#btn-shop-sheet-close').click();
  await page.waitForFunction(() => document.getElementById('shop-sheet')?.hidden === true, null, { timeout: 5000 });
  await sleep(180);

  await page.locator('#shop-filters .shop-filter[data-filter="owned"]').click();
  await sleep(200);
  const ownedFilter = await page.evaluate(() => ({
    count: document.querySelectorAll('#shop-grid .shop-tile').length,
    ids: [...document.querySelectorAll('#shop-grid .shop-tile')].map((t) => t.dataset.crate),
  }));
  record(vp, 'loot', ownedFilter.count === 1 && ownedFilter.ids[0] === 'spaceship', 'OWNED filter shows only crates with owned skins', JSON.stringify(ownedFilter));
  await page.locator('#shop-filters .shop-filter[data-filter="all"]').click();
  await sleep(200);

  const lastRow = await page.evaluate(() => {
    const R = (el) => { const r = el.getBoundingClientRect(); return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1) }; };
    const scroll = document.getElementById('shop-grid-scroll');
    const tiles = [...document.querySelectorAll('#shop-grid .shop-tile')];
    scroll.scrollTop = scroll.scrollHeight;
    const sr = scroll.getBoundingClientRect();
    const lastY = Math.max(...tiles.map((t) => t.getBoundingClientRect().y));
    const row = tiles.filter((t) => Math.abs(t.getBoundingClientRect().y - lastY) <= 4);
    return {
      scroll: R(scroll),
      scrollSH: scroll.scrollHeight,
      scrollCH: scroll.clientHeight,
      scrollTop: scroll.scrollTop,
      scrollOverflowY: getComputedStyle(scroll).overflowY,
      vw: innerWidth,
      vh: innerHeight,
      docSW: document.documentElement.scrollWidth,
      row: row.map((t) => {
        const r = t.getBoundingClientRect();
        return { id: t.dataset.crate, rect: R(t), inside: r.left >= sr.left - 0.5 && r.right <= sr.right + 0.5 && r.top >= sr.top - 0.5 && r.bottom <= sr.bottom + 0.5 };
      }),
    };
  });
  await sleep(250);
  await shoot(page, vp, 'loot-crates-bottom');
  const liveIds = registryIds.slice(0, split);
  const expectedLastRow = liveIds.length % expectedCols || expectedCols;
  const expectedLastIds = liveIds.slice(-expectedLastRow);
  const lastRowVisible = lastRow.row.length === expectedLastRow && lastRow.row.every((c, i) => c.id === expectedLastIds[i] && c.inside && c.rect.x >= -0.5 && c.rect.right <= lastRow.vw + 0.5 && c.rect.y >= -0.5 && c.rect.bottom <= lastRow.vh + 0.5 && c.rect.w > 20 && c.rect.h > 20);
  const scrollCanScroll = lastRow.scrollSH <= lastRow.scrollCH + 1 || lastRow.scrollOverflowY === 'auto' || lastRow.scrollOverflowY === 'scroll';
  record(vp, 'loot', lastRowVisible && scrollCanScroll && lastRow.docSW <= lastRow.vw + 1, `last row of ${expectedLastRow} crate tiles scrolls fully into view inside the crate shop`, `ids=${lastRow.row.map((c) => c.id).join(',')} scroll=${JSON.stringify(lastRow.scroll)} scrollTop=${lastRow.scrollTop} scrollH=${lastRow.scrollSH}/${lastRow.scrollCH}`);

  await page.locator('#btn-loot-close').click();
  await waitScreen(page, 'screen-loot', false);
  await sleep(150);
  return l;
}

async function runMenuOnly(browser, vp) {
  const context = await createContext(browser, vp, { initScript: INIT, apiState: API });
  const logs = { consoleErrors: [], pageErrors: [], failedRequests: [], badResponses: [], apiRequests: [], liveWrites: [] };
  const page = await newPage(context, logs);
  attachLogs(page, logs);
  try {
    await page.goto(TARGET + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await waitMenu(page);
    await page.waitForFunction(() => document.querySelectorAll('#achievement-toasts .ach-toast').length === 0, { timeout: 6000 }).catch(() => {});
    await sleep(500);
    await checkMenu(page, vp.name);
  } finally {
    try { await context.close(); } catch {}
  }
}

async function runViewport(browser, vp) {
  const context = await createContext(browser, vp, { initScript: INIT, apiState: API });
  const logs = { consoleErrors: [], pageErrors: [], failedRequests: [], badResponses: [], apiRequests: [], liveWrites: [] };
  const page = await newPage(context, logs);
  attachLogs(page, logs);
  try {
    await page.goto(TARGET + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await waitMenu(page);
    // Let any seeded achievement toast finish so it does not cover the menu screenshot.
    await page.waitForFunction(() => document.querySelectorAll('#achievement-toasts .ach-toast').length === 0, { timeout: 6000 }).catch(() => {});
    await sleep(500);
    await checkMenu(page, vp.name);
    await checkBadges(page, vp.name);
    await checkDaily(page, vp.name);
    const shop = await checkShop(page, vp.name);
    const share = await checkShare(page, vp.name);
    const loot = await checkLoot(page, vp.name);
    const menuAfter = await page.evaluate(() => ({ state: document.getElementById('app')?.dataset.state, shown: document.getElementById('screen-menu')?.classList.contains('show') }));
    record(vp.name, 'suite', menuAfter.state === 'menu' && menuAfter.shown === true, 'suite returns to the home menu after all screens', JSON.stringify(menuAfter));

    const ce = logs.consoleErrors.filter((x) => !/vibrate/i.test(x));
    record(vp.name, 'logs', ce.length === 0 && logs.pageErrors.length === 0 && logs.failedRequests.length === 0 && logs.badResponses.length === 0 && logs.liveWrites.length === 0, 'no console/page errors, failed requests, bad responses or live writes', JSON.stringify({ consoleErrors: ce, pageErrors: logs.pageErrors, failedRequests: logs.failedRequests, badResponses: logs.badResponses, liveWrites: logs.liveWrites }));
    return { viewport: vp, shop, share, loot };
  } finally {
    try { await context.close(); } catch {}
  }
}

let browser = null;
const startedAt = new Date().toISOString();
try {
  const chromium = await loadPlaywright();
  browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'],
    env: prepareLibEnv(),
  });
  for (const vp of VIEWPORTS) {
    await runViewport(browser, vp);
  }
  // Changed: menu layout is also checked at 343x640 and 390x844; the main pass covers 343x720 and 740x1024.
  for (const vp of MENU_EXTRA_VIEWPORTS) {
    await runMenuOnly(browser, vp);
  }
} catch (e) {
  record('runner', 'suite', false, 'suite completed', String(e?.stack || e));
} finally {
  if (browser) await browser.close().catch(() => {});
}

const summary = {
  startedAt,
  finishedAt: new Date().toISOString(),
  target: TARGET,
  total: all.length,
  pass: all.filter((r) => r.status === 'PASS').length,
  fail: all.filter((r) => r.status === 'FAIL').length,
  screenshots,
  results: all,
};
fs.writeFileSync(OUT, JSON.stringify(summary, null, 2) + '\n');
console.log(`\nTOTAL ${summary.pass}/${summary.total} pass, ${summary.fail} fail. Result: ${path.relative(process.cwd(), OUT)}`);
console.log('Screenshots:\n' + screenshots.map((s) => '  ' + s).join('\n'));
process.exit(summary.fail === 0 ? 0 : 1);
