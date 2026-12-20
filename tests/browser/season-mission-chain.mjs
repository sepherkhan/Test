#!/usr/bin/env node
/**
 * Browser check for PASS L item 7: SEASONAL MISSION CHAIN at 343 px and 1024 px,
 * EN + zh, claim once, reload, rollover to S2, Reduce Motion and offline claim.
 * Run after install: node tests/browser/season-mission-chain.mjs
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
    const conf = path.join(os.tmpdir(), 'neon-fonts-season-mission-chain.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-season-mission-chain');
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

const PORT = Number(process.env.SEASON_MISSION_PORT || 3247);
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
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`vite dev server did not start:\n${serverLog}`);
}
await waitForServer();

const NOW = Date.UTC(2026, 11, 18, 10, 0, 0);
const MID_S1 = '2027-01-20T12:00:00+08:00';
const S1_GRACE_OPEN = '2027-02-03T12:00:00+08:00';
const S1_GRACE_END = '2027-02-09T00:00:00+08:00';
const MID_S2 = '2027-02-20T12:00:00+08:00';
const MISSIONS_KEY = 'nd.st.seasonMissions';

function seedSave(season, sparks = 100, reduceMotion = false) {
  return {
    v: 3,
    best: 12345,
    sparks,
    sparksAt: NOW,
    owned: ['ship-starhopper'],
    skin: 'ship-starhopper',
    skinAt: NOW,
    theme: 'midnight',
    themeAt: NOW,
    daily: [],
    dailyHub: { claims: [], streak: 0, lastStreakDate: '', activity: { level: '', crate: '', quick: '' } },
    season,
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
    haptics: false,
    hapticsAt: NOW,
    lang: 'en',
    langAt: NOW,
    premiumPity: 0,
    premiumPityAt: NOW,
    onboarded: true,
    onboardedAt: NOW,
    badges: [],
    stats: {
      runs: 12,
      streak: 3,
      bestStreak: 4,
      lastPlayDate: '2026-12-18',
      matches: 2,
      wins: 1,
      sparksEarned: 10220,
    },
    badgeMigration: 1,
    updatedAt: NOW,
  };
}

function seedMissions(complete = true, seasonId = 1) {
  return {
    seasonId,
    claimed: [],
    badge: false,
    progress: complete
      ? { sparks: 100, clears: 10, stars: 30, tier6: 1600 }
      : { sparks: 40, clears: 4, stars: 5, tier6: 0 },
    sparksBase: 10000,
    earnedBadges: [],
    pendingGrace: null,
  };
}

const initScript = (lang, saveSeed, missionSeed) => `(() => { try {
  localStorage.setItem('nd.lang', ${JSON.stringify(lang)});
  localStorage.setItem('neonDodge.username', 'SeasonMissionQA');
  if (!localStorage.getItem('neonDodge.save')) {
    const s = ${JSON.stringify(saveSeed)};
    localStorage.setItem('neonDodge.save', JSON.stringify(s));
    localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
  }
  if (!localStorage.getItem(${JSON.stringify(MISSIONS_KEY)})) {
    localStorage.setItem(${JSON.stringify(MISSIONS_KEY)}, ${JSON.stringify(JSON.stringify(missionSeed))});
  }
  localStorage.removeItem('neonDodge.leaderboard');
  localStorage.removeItem('neonDodge.blockedNames');
  localStorage.setItem('nd.newsSeen', 'passD-1');
} catch (e) {} })();`;

const VIEWPORTS = [
  { name: 'phone343', width: 343, height: 640, isMobile: true, hasTouch: true },
  { name: 'ipad1024', width: 1024, height: 768, isMobile: false, hasTouch: false },
];
const LANGS = ['en', 'zh'];

let checks = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  checks++;
}

const chromium = await loadPlaywright();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'], env: libEnv() });

async function openApp(vp, lang, saveSeed, missionSeed, opts = {}) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    isMobile: vp.isMobile,
    hasTouch: vp.hasTouch,
    deviceScaleFactor: 1,
    reducedMotion: opts.reducedMotion ? 'reduce' : 'no-preference',
  });
  await context.addInitScript(initScript(lang, saveSeed, missionSeed));
  const apiCalls = [];
  context.on('request', (req) => {
    if (req.url().includes('/api/')) apiCalls.push(req.url());
  });
  await context.route('**/api/**', (route) => {
    if (route.request().method() === 'GET') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, rows: [], total: 0, rank: 0, best: 0 }) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'menu', { timeout: 15000 });
  return { context, page, apiCalls };
}

async function setNow(page, value) {
  await page.evaluate((v) => window.__neonDodge.debugSetNow(v), value);
}

async function openSeason(page, waitMs = 750) {
  await page.locator('#btn-season').click();
  await page.waitForFunction(() => document.getElementById('screen-season')?.classList.contains('show'), { timeout: 6000 });
  await page.waitForTimeout(waitMs);
  // Wait for the card-in entrance animation so layout measurements are at scale 1.
  await page.waitForFunction(
    () => {
      const card = document.querySelector('#screen-season .card--season');
      if (!card || typeof card.getAnimations !== 'function') return true;
      return card.getAnimations().every((a) => a.playState === 'finished' || a.playState === 'idle');
    },
    { timeout: 8000 },
  );
}

async function readChain(page) {
  return page.evaluate(() => {
    const R = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height, left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    };
    const t = (id) => (document.getElementById(id)?.textContent || '').trim();
    const hidden = (id) => !!document.getElementById(id)?.hidden;
    const chain = document.getElementById('season-missions');
    const list = document.getElementById('season-list');
    const scroll = document.getElementById('season-scroll');
    const card = document.querySelector('#screen-season .card--season');
    const tiers = [...document.querySelectorAll('#season-list .season-tier')];
    const lastTier = tiers[tiers.length - 1];
    const btn = document.getElementById('btn-season-mission-claim');
    const grace = document.getElementById('season-missions-grace');
    const graceBtn = document.getElementById('btn-season-mission-grace-claim');
    const rows = [...document.querySelectorAll('#season-missions-list .season-mission-row')].map((li) => ({
      id: li.dataset.mission,
      done: li.dataset.done,
      rect: R(li),
      labelEn: li.querySelector('.season-mission-row__label-en')?.textContent || '',
      labelZh: li.querySelector('.season-mission-row__label-zh')?.textContent || '',
      progress: li.querySelector('.season-mission-row__progress-text')?.textContent || '',
      doneEn: li.querySelector('.season-mission-row__done-en')?.textContent || null,
      doneZh: li.querySelector('.season-mission-row__done-zh')?.textContent || null,
      aria: li.getAttribute('aria-label') || '',
      scrollX: li.scrollWidth - li.clientWidth,
    }));
    const badgeWrap = document.querySelector('.season-missions__badge');
    const svg = chain?.querySelector('svg');
    const styles = (el) => {
      if (!el) return null;
      const cs = getComputedStyle(el);
      return {
        animationName: cs.animationName,
        transitionDuration: cs.transitionDuration,
        transitionProperty: cs.transitionProperty,
        display: cs.display,
      };
    };
    return {
      vw: innerWidth,
      vh: innerHeight,
      docSW: document.documentElement.scrollWidth,
      card: R(card),
      scroll: R(scroll),
      scrollX: scroll ? scroll.scrollWidth - scroll.clientWidth : 0,
      chain: R(chain),
      tierList: R(list),
      lastTier: R(lastTier),
      nextSiblingId: list?.nextElementSibling?.id || '',
      titleEn: t('season-missions-title-en'),
      titleZh: t('season-missions-title-zh'),
      badgeEn: t('season-missions-badge-en'),
      badgeZh: t('season-missions-badge-zh'),
      descEn: t('season-missions-desc-en'),
      descZh: t('season-missions-desc-zh'),
      rows,
      earnedHidden: hidden('season-missions-earned'),
      earnedEn: t('season-missions-earned-en'),
      earnedZh: t('season-missions-earned-zh'),
      badgeStateHidden: hidden('season-missions-badge-state'),
      badgeStateEn: t('season-missions-badge-state-en'),
      badgeStateZh: t('season-missions-badge-state-zh'),
      btnHidden: hidden('btn-season-mission-claim'),
      btnDisabled: !!btn?.disabled,
      btnState: btn?.dataset.state || '',
      btnRect: R(btn),
      btnText: (btn?.textContent || '').replace(/\s+/g, ' ').trim(),
      graceHidden: hidden('season-missions-grace'),
      graceRect: R(grace),
      graceBadgeEn: t('season-missions-grace-badge-en'),
      graceBadgeZh: t('season-missions-grace-badge-zh'),
      graceDescEn: t('season-missions-grace-desc-en'),
      graceDescZh: t('season-missions-grace-desc-zh'),
      graceBtnHidden: hidden('btn-season-mission-grace-claim'),
      graceBtnDisabled: !!graceBtn?.disabled,
      graceBtnState: graceBtn?.dataset.state || '',
      graceBtnRect: R(graceBtn),
      graceBtnText: (graceBtn?.textContent || '').replace(/\s+/g, ' ').trim(),
      graceBtnAria: graceBtn?.getAttribute('aria-label') || '',
      badgeWrapAria: badgeWrap?.getAttribute('aria-label') || '',
      chainAria: chain?.getAttribute('aria-label') || '',
      svg: svg ? { w: svg.getBoundingClientRect().width, h: svg.getBoundingClientRect().height } : null,
      styles: {
        chain: styles(chain),
        row: styles(document.querySelector('#season-missions-list .season-mission-row')),
        button: styles(btn),
        grace: styles(grace),
        graceButton: styles(graceBtn),
        card: styles(card),
      },
      seasonTitleEn: t('season-name-en'),
      missionState: JSON.parse(localStorage.getItem('nd.st.seasonMissions') || 'null'),
      save: window.__neonDodge.debugState().save,
      saveRaw: JSON.stringify(window.__neonDodge.debugState().save),
    };
  });
}

function checkCommonCopy(m, scope) {
  ok(m.titleEn === 'Season missions' && m.titleZh === '赛季任务', `${scope}: mission title exact (${m.titleEn}/${m.titleZh})`);
  ok(m.rows.length === 4, `${scope}: four mission rows`);
  ok(m.rows.map((r) => r.id).join(',') === 'sparks100,clear10,star30,tier6', `${scope}: row order`);
  ok(m.rows[0].labelEn === 'Earn 100 SPARKS this season.', `${scope}: M1 EN copy`);
  ok(m.rows[1].labelEn === 'Clear 10 levels this season.', `${scope}: M2 EN copy`);
  ok(m.rows[2].labelEn === 'Earn 30 stars this season.', `${scope}: M3 EN copy`);
  ok(m.rows[3].labelEn === 'Reach tier 6 this season.', `${scope}: M4 EN copy`);
  ok(m.rows[0].labelZh === '本赛季获得 100 火花。', `${scope}: M1 zh copy`);
  ok(m.rows[1].labelZh === '本赛季通关 10 个关卡。', `${scope}: M2 zh copy`);
  ok(m.rows[2].labelZh === '本赛季获得 30 颗星。', `${scope}: M3 zh copy`);
  ok(m.rows[3].labelZh === '本赛季达到第 6 档。', `${scope}: M4 zh copy`);
  ok(m.svg && m.svg.w > 0 && m.svg.h > 0, `${scope}: static badge SVG is present`);
}

function checkLayout(m, vp, scope) {
  ok(m.docSW <= vp.width + 1, `${scope}: no document horizontal overflow (${m.docSW} > ${vp.width})`);
  ok(m.scrollX <= 1, `${scope}: season scroll has no horizontal overflow (${m.scrollX}px)`);
  ok(m.card.left >= -0.5 && m.card.right <= vp.width + 0.5, `${scope}: season card fits viewport horizontally`);
  ok(m.chain.left >= -0.5 && m.chain.right <= vp.width + 0.5, `${scope}: mission card fits viewport horizontally`);
  ok(m.nextSiblingId === 'season-missions', `${scope}: mission card is directly below the tier track (${m.nextSiblingId})`);
  ok(m.lastTier.bottom <= m.chain.top + 1, `${scope}: last tier is above mission card (${m.lastTier.bottom} <= ${m.chain.top})`);
  ok(m.rows.every((r) => r.rect.left >= -0.5 && r.rect.right <= vp.width + 0.5 && r.scrollX <= 1), `${scope}: rows fit width`);
  for (let i = 1; i < m.rows.length; i++) {
    ok(m.rows[i].rect.top >= m.rows[i - 1].rect.bottom - 1, `${scope}: single column row ${i} below row ${i - 1}`);
  }
  if (vp.name === 'phone343') {
    ok(m.card.w <= 343.5, `${scope}: phone card is single column width (${m.card.w})`);
  } else {
    ok(Math.abs(m.card.w - 720) <= 2, `${scope}: iPad card is 720 px wide (${m.card.w})`);
    ok(Math.abs(m.card.left + m.card.w / 2 - vp.width / 2) <= 2, `${scope}: iPad card is centred`);
  }
}

function checkEarnedState(m, scope) {
  ok(m.btnHidden === true, `${scope}: claim button hidden when badge owned`);
  ok(m.badgeStateHidden === false, `${scope}: Badge earned state visible`);
  ok(m.badgeStateEn === 'Badge earned' && m.badgeStateZh === '已获得徽章', `${scope}: Badge earned exact copy`);
  ok(m.missionState.badge === true, `${scope}: storage badge true`);
  ok(JSON.stringify(m.missionState.claimed) === JSON.stringify(['sparks100', 'clear10', 'star30', 'tier6']), `${scope}: claimed mission ids stored`);
}

try {
  for (const vp of VIEWPORTS) {
    for (const lang of LANGS) {
      const scope = `${vp.name}-${lang}`;
      const { context, page, apiCalls } = await openApp(vp, lang, seedSave({ id: 1, points: 1600, best: 1600, claimed: [], rollover: null }), seedMissions(true, 1));
      await setNow(page, MID_S1);
      await openSeason(page);
      let m = await readChain(page);

      checkCommonCopy(m, scope);
      checkLayout(m, vp, scope);
      ok(m.badgeEn === 'First Light Badge' && m.badgeZh === '霓虹初光徽章', `${scope}: S1 badge name`);
      ok(m.descEn === 'Earned by finishing all Season 1 missions.', `${scope}: S1 badge EN description`);
      ok(m.descZh === '完成第 1 赛季全部任务获得。', `${scope}: S1 badge zh description`);
      ok(m.rows.map((r) => r.done).join(',') === 'true,true,true,true', `${scope}: all four missions complete`);
      ok(m.rows.map((r) => r.progress).join('|') === '100 / 100|10 / 10|30 / 30|1600 / 1600', `${scope}: capped progress labels (${m.rows.map((r) => r.progress).join('|')})`);
      ok(m.rows.every((r) => r.doneEn === 'Completed' && r.doneZh === '已完成'), `${scope}: Completed lines shown`);
      if (lang === 'zh') {
        ok(
          m.rows[1].aria.includes('赛季任务。本赛季通关 10 个关卡。进度 10 / 10。已完成。') && !m.rows[1].aria.includes('Season missions'),
          `${scope}: zh-only screen reader line (${m.rows[1].aria})`,
        );
      } else {
        ok(
          m.rows[1].aria.includes('Season missions. Clear 10 levels this season. Progress 10 of 10. Completed.') && !m.rows[1].aria.includes('赛季任务'),
          `${scope}: EN-only screen reader line (${m.rows[1].aria})`,
        );
      }
      ok(m.btnHidden === false && m.btnDisabled === false && m.btnState === 'claimable', `${scope}: claim button ready`);
      ok(m.btnText.includes('Claim badge') && m.btnText.includes('领取徽章'), `${scope}: claim button exact copy`);
      ok(m.btnRect.h >= 48, `${scope}: claim button touch target >= 48px (${m.btnRect.h})`);
      ok(m.badgeStateHidden === true, `${scope}: Badge earned state hidden before claim`);
      ok(m.earnedHidden === true, `${scope}: no earned badge line before claim`);
      const saveBefore = m.saveRaw;
      const sparksBefore = m.save.sparks;
      const apiBefore = apiCalls.length;

      await page.locator('#btn-season-mission-claim').click();
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('nd.st.seasonMissions') || 'null')?.badge === true, { timeout: 4000 });
      await page.waitForTimeout(80);
      m = await readChain(page);
      checkEarnedState(m, scope);
      ok(
        m.badgeWrapAria === (lang === 'zh' ? '霓虹初光徽章。已获得徽章。' : 'First Light Badge. Badge earned.'),
        `${scope}: active-language badge screen reader line (${m.badgeWrapAria})`,
      );
      ok(m.earnedHidden === false && m.earnedEn === 'Badge earned: First Light Badge' && m.earnedZh === '已获得徽章：霓虹初光徽章', `${scope}: S1 badge shown owned`);
      ok(m.saveRaw === saveBefore && m.save.sparks === sparksBefore, `${scope}: claim changes no save data and adds 0 SPARKS`);
      ok(apiCalls.length === apiBefore, `${scope}: claim makes no network call`);
      ok(m.missionState.earnedBadges.includes('season1_first_light_badge'), `${scope}: S1 badge saved locally`);

      // Double click / second activation never awards twice.
      await page.locator('#btn-season-mission-claim').evaluate((b) => b.click());
      await page.waitForTimeout(80);
      m = await readChain(page);
      ok(m.saveRaw === saveBefore && m.missionState.earnedBadges.filter((x) => x === 'season1_first_light_badge').length === 1, `${scope}: no second award`);

      // Reload keeps the badge owned and the button hidden.
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'menu', { timeout: 15000 });
      await setNow(page, MID_S1);
      await openSeason(page);
      m = await readChain(page);
      checkEarnedState(m, `${scope}-reload`);
      ok(m.saveRaw === saveBefore, `${scope}: reload keeps save/SPARKS unchanged`);
      ok(m.earnedEn === 'Badge earned: First Light Badge', `${scope}: reload keeps S1 badge owned`);

      // Rollover to S2: empty chain, S1 badge still owned, S2 badge unearned.
      await setNow(page, MID_S2);
      await page.waitForFunction(() => document.getElementById('season-name-en')?.textContent?.includes('Deep Tide'), { timeout: 4000 });
      await page.waitForTimeout(150);
      m = await readChain(page);
      ok(m.seasonTitleEn.includes('Deep Tide'), `${scope}: season 2 active`);
      ok(m.missionState.seasonId === 2 && m.missionState.badge === false && m.missionState.claimed.length === 0, `${scope}: S2 chain reset`);
      ok(JSON.stringify(m.missionState.earnedBadges) === JSON.stringify(['season1_first_light_badge']), `${scope}: S1 badge kept after rollover`);
      ok(m.missionState.pendingGrace === null, `${scope}: S1 badge already claimed, no pending grace after S1 grace ends`);
      ok(m.graceHidden === true && m.graceBtnHidden === true, `${scope}: no pending grace block after S1 grace ends`);
      ok(m.badgeEn === 'Deep Tide Badge' && m.badgeZh === '潮汐徽章', `${scope}: S2 badge name`);
      ok(m.descEn === 'Earned by finishing all Season 2 missions.', `${scope}: S2 badge EN description`);
      ok(m.descZh === '完成第 2 赛季全部任务获得。', `${scope}: S2 badge zh description`);
      ok(m.rows.every((r) => r.done === 'false' && r.doneEn === null), `${scope}: S2 chain rows empty`);
      ok(m.rows.map((r) => r.progress).join('|') === '0 / 100|0 / 10|0 / 30|0 / 1600', `${scope}: S2 progress zero (${m.rows.map((r) => r.progress).join('|')})`);
      ok(m.btnHidden === false && m.btnDisabled === true && m.btnState === 'progress', `${scope}: S2 claim button disabled, not earned`);
      ok(m.badgeStateHidden === true, `${scope}: S2 badge not earned`);
      ok(m.earnedHidden === false && m.earnedEn === 'Badge earned: First Light Badge' && m.earnedZh === '已获得徽章：霓虹初光徽章', `${scope}: S1 badge still owned in S2`);
      ok(m.btnText.includes('Claim badge') && m.btnText.includes('领取徽章'), `${scope}: S2 claim copy exact`);
      checkLayout(m, vp, `${scope}-s2`);
      ok(m.save.sparks === sparksBefore && m.save.season.id === 2, `${scope}: rollover leaves SPARKS unchanged and moves season state to S2`);
      ok(m.save.season.points === 0 && m.save.season.claimed.length === 0, `${scope}: S2 season track starts clean`);
      ok(m.save.v === 3, `${scope}: SAVE_VERSION stays 3`);

      console.log(`PASS ${scope}: layout, copy, claim, reload, rollover (card=${m.card.w.toFixed(0)}px)`);
      await context.close();
    }
  }

  // Past-season S1 grace claim: complete in S1, roll over to S2, claim S1 badge during S1 grace, then fail closed after grace.
  for (const vp of VIEWPORTS) {
    for (const lang of LANGS) {
      const scope = `grace-${vp.name}-${lang}`;
      const { context, page, apiCalls } = await openApp(
        vp,
        lang,
        seedSave({ id: 1, points: 1600, best: 1600, claimed: [], rollover: null }),
        seedMissions(true, 1),
      );
      await setNow(page, S1_GRACE_OPEN);
      await openSeason(page);
      let m = await readChain(page);
      ok(m.seasonTitleEn.includes('Deep Tide'), `${scope}: S2 is active while S1 grace is open`);
      ok(m.missionState.seasonId === 2 && m.missionState.badge === false && m.missionState.claimed.length === 0, `${scope}: S2 chain stays empty`);
      ok(m.rows.every((r) => r.done === 'false') && m.rows.map((r) => r.progress).join('|') === '0 / 100|0 / 10|0 / 30|0 / 1600', `${scope}: S2 rows stay at zero`);
      ok(m.badgeEn === 'Deep Tide Badge' && m.badgeZh === '潮汐徽章', `${scope}: current badge is S2`);
      ok(
        m.missionState.pendingGrace?.seasonId === 1 && m.missionState.pendingGrace?.badgeId === 'season1_first_light_badge',
        `${scope}: S1 completed unclaimed chain kept in pending grace`,
      );
      ok(m.graceHidden === false, `${scope}: grace claim block visible during S1 grace`);
      ok(m.graceBadgeEn === 'First Light Badge' && m.graceBadgeZh === '霓虹初光徽章', `${scope}: grace badge name exact`);
      ok(m.graceDescEn === 'Earned by finishing all Season 1 missions.', `${scope}: grace badge EN description exact`);
      ok(m.graceDescZh === '完成第 1 赛季全部任务获得。', `${scope}: grace badge zh description exact`);
      ok(m.graceBtnHidden === false && m.graceBtnDisabled === false && m.graceBtnState === 'claimable', `${scope}: grace claim button ready`);
      ok(m.graceBtnText.includes('Claim badge') && m.graceBtnText.includes('领取徽章'), `${scope}: grace claim button exact copy`);
      ok(m.graceBtnRect.h >= 48, `${scope}: grace claim button touch target >= 48px (${m.graceBtnRect.h})`);
      ok(m.graceRect.left >= -0.5 && m.graceRect.right <= vp.width + 0.5, `${scope}: grace block fits viewport width`);
      checkLayout(m, vp, `${scope}-open`);
      ok(m.save.v === 3, `${scope}: SAVE_VERSION stays 3`);
      const saveBefore = m.saveRaw;
      const sparksBefore = m.save.sparks;
      const apiBefore = apiCalls.length;

      // Pending grace survives a reload before the claim (freeze the page clock inside S1 grace).
      await page.addInitScript((fixedNow) => {
        const RealDate = Date;
        class FixedDate extends RealDate {
          constructor(...args) {
            if (args.length === 0) super(fixedNow);
            else super(...args);
          }
          static now() {
            return fixedNow;
          }
        }
        globalThis.Date = FixedDate;
      }, Date.parse(S1_GRACE_OPEN));
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'menu', { timeout: 15000 });
      await setNow(page, S1_GRACE_OPEN);
      await openSeason(page);
      m = await readChain(page);
      ok(m.graceHidden === false && m.missionState.pendingGrace?.seasonId === 1, `${scope}: pending grace survives reload`);
      ok(m.saveRaw === saveBefore && m.save.sparks === sparksBefore, `${scope}: reload during grace changes no save/SPARKS`);

      await page.locator('#btn-season-mission-grace-claim').click();
      await page.waitForFunction(
        () => {
          const s = JSON.parse(localStorage.getItem('nd.st.seasonMissions') || 'null');
          return s?.pendingGrace === null && s?.earnedBadges?.includes('season1_first_light_badge');
        },
        { timeout: 4000 },
      );
      await page.waitForTimeout(80);
      m = await readChain(page);
      ok(m.missionState.seasonId === 2, `${scope}: grace claim stays in S2 state`);
      ok(m.missionState.claimed.length === 0 && m.missionState.badge === false, `${scope}: grace claim does not mark S2 badge owned`);
      ok(JSON.stringify(m.missionState.progress) === JSON.stringify({ sparks: 0, clears: 0, stars: 0, tier6: 0 }), `${scope}: grace claim leaves S2 chain progress untouched`);
      ok(JSON.stringify(m.missionState.earnedBadges) === JSON.stringify(['season1_first_light_badge']), `${scope}: S1 badge owned after grace claim`);
      ok(m.missionState.pendingGrace === null, `${scope}: pending grace cleared after claim`);
      ok(m.graceHidden === true && m.graceBtnHidden === true && m.graceBtnDisabled === true, `${scope}: grace block hidden after claim`);
      ok(m.earnedHidden === false && m.earnedEn === 'Badge earned: First Light Badge' && m.earnedZh === '已获得徽章：霓虹初光徽章', `${scope}: S1 badge shown owned after grace claim`);
      ok(m.btnHidden === false && m.btnDisabled === true && m.btnState === 'progress', `${scope}: S2 claim remains disabled and unearned`);
      ok(m.saveRaw === saveBefore && m.save.sparks === sparksBefore, `${scope}: grace claim adds 0 SPARKS and changes no save`);
      ok(apiCalls.length === apiBefore, `${scope}: grace claim makes no network call`);

      // Second activation never awards twice.
      await page.locator('#btn-season-mission-grace-claim').evaluate((b) => b.click());
      await page.waitForTimeout(80);
      m = await readChain(page);
      ok(m.missionState.earnedBadges.length === 1 && m.saveRaw === saveBefore, `${scope}: no second award from grace claim`);

      // Reload keeps S1 badge owned and grace block gone.
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'menu', { timeout: 15000 });
      await setNow(page, S1_GRACE_OPEN);
      await openSeason(page);
      m = await readChain(page);
      ok(m.graceHidden === true && m.missionState.pendingGrace === null, `${scope}: reload after grace claim keeps pending gone`);
      ok(m.earnedEn === 'Badge earned: First Light Badge' && m.saveRaw === saveBefore, `${scope}: reload after grace claim keeps S1 badge owned`);
      console.log(`PASS ${scope}: S1 grace claim after S2 rollover (0 SPARKS)`);
      await context.close();
    }
  }

  // After S1 grace ends, pending completed state is dropped and the claim fails closed.
  for (const vp of VIEWPORTS) {
    const lang = 'en';
    const scope = `grace-closed-${vp.name}`;
    const { context, page } = await openApp(
      vp,
      lang,
      seedSave({ id: 1, points: 1600, best: 1600, claimed: [], rollover: null }),
      seedMissions(true, 1),
    );
    await setNow(page, S1_GRACE_OPEN);
    await openSeason(page);
    let m = await readChain(page);
    ok(m.graceHidden === false && m.missionState.pendingGrace?.seasonId === 1, `${scope}: pending grace present before S1 grace ends`);
    const saveBefore = m.saveRaw;

    await setNow(page, S1_GRACE_END);
    await page.waitForTimeout(150);
    m = await readChain(page);
    ok(m.seasonTitleEn.includes('Deep Tide'), `${scope}: S2 stays active after S1 grace ends`);
    ok(m.missionState.pendingGrace === null, `${scope}: pending grace dropped from storage after grace ends`);
    ok(JSON.stringify(m.missionState.earnedBadges) === JSON.stringify([]), `${scope}: S1 badge stays unowned after grace ends`);
    ok(m.missionState.seasonId === 2 && m.missionState.badge === false && m.missionState.claimed.length === 0, `${scope}: S2 state stays clean`);
    ok(m.graceHidden === true && m.graceBtnHidden === true && m.graceBtnDisabled === true, `${scope}: grace block hidden after grace ends`);
    ok(!(await page.locator('#season-missions').textContent() || '').includes('First Light Badge'), `${scope}: no S1 badge claim copy on card after grace ends`);
    ok(m.earnedHidden === true, `${scope}: no earned badge line after grace ends`);
    ok(m.saveRaw === saveBefore, `${scope}: grace end drop changes no save or SPARKS`);

    await page.locator('#btn-season-mission-grace-claim').evaluate((b) => b.click());
    await page.waitForTimeout(80);
    m = await readChain(page);
    ok(m.missionState.pendingGrace === null && m.missionState.badge === false, `${scope}: forced hidden click after grace awards nothing`);
    ok(JSON.stringify(m.missionState.earnedBadges) === JSON.stringify([]), `${scope}: S1 badge remains unowned after forced click`);
    ok(m.saveRaw === saveBefore, `${scope}: forced hidden click changes no save or SPARKS`);
    console.log(`PASS ${scope}: pending S1 grace dropped and claim fails closed`);
    await context.close();
  }

  // Reduce Motion: static screen, no animation or transition, claim still local.
  {
    const vp = VIEWPORTS[0];
    const { context, page } = await openApp(vp, 'en', seedSave({ id: 1, points: 1600, best: 1600, claimed: [], rollover: null }, 100, true), seedMissions(true, 1), { reducedMotion: true });
    await setNow(page, MID_S1);
    await openSeason(page, 150);
    let m = await readChain(page);
    const animated = (s) => s && (s.animationName !== 'none' || (s.transitionDuration !== '0s' && s.transitionProperty !== 'none'));
    ok(!animated(m.styles.chain), `reduced-motion: chain has no animation/transition (${JSON.stringify(m.styles.chain)})`);
    ok(!animated(m.styles.row), `reduced-motion: row has no animation/transition (${JSON.stringify(m.styles.row)})`);
    ok(!animated(m.styles.button), `reduced-motion: claim button has no animation/transition (${JSON.stringify(m.styles.button)})`);
    ok(!animated(m.styles.card), `reduced-motion: season card has no animation/transition (${JSON.stringify(m.styles.card)})`);
    await page.locator('#btn-season-mission-claim').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('nd.st.seasonMissions') || 'null')?.badge === true, { timeout: 4000 });
    m = await readChain(page);
    checkEarnedState(m, 'reduced-motion');
    ok(!animated(m.styles.chain) && !animated(m.styles.button), 'reduced-motion: stays static after claim');
    console.log('PASS reduced-motion: static chain and claim');
    await context.close();
  }

  // Offline claim saves locally with no network call.
  {
    const vp = VIEWPORTS[0];
    const { context, page, apiCalls } = await openApp(vp, 'en', seedSave({ id: 1, points: 1600, best: 1600, claimed: [], rollover: null }), seedMissions(true, 1));
    await setNow(page, MID_S1);
    await openSeason(page);
    const before = await readChain(page);
    await context.setOffline(true);
    const apiBefore = apiCalls.length;
    await page.locator('#btn-season-mission-claim').click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('nd.st.seasonMissions') || 'null')?.badge === true, { timeout: 4000 });
    const after = await readChain(page);
    checkEarnedState(after, 'offline');
    ok(after.missionState.seasonId === 1, 'offline: claim saved under Season 1');
    ok(after.missionState.earnedBadges.includes('season1_first_light_badge'), 'offline: badge ownership saved locally');
    ok(after.saveRaw === before.saveRaw, 'offline: claim adds no SPARKS and changes no save');
    ok(apiCalls.length === apiBefore, `offline: claim made no network request (${apiCalls.length - apiBefore})`);
    await context.setOffline(false);
    console.log('PASS offline: claim saved locally');
    await context.close();
  }

  console.log(`ALL SEASONAL MISSION CHAIN BROWSER CHECKS PASSED (${checks} checks)`);
} finally {
  await browser.close().catch(() => {});
  server.kill('SIGTERM');
}
