#!/usr/bin/env node
/**
 * Browser end-to-end check for the 1.0.1 save backup and restore.
 *
 * Steps:
 * 1. Play a short Campaign run (level 1 clear) and read neonDodge.save and neonDodge.campaign.
 * 2. Use the Settings backup (export code) step and check neonDodge.save.backup and
 *    neonDodge.campaign.backup.
 * 3. Write broken JSON into neonDodge.save and neonDodge.campaign, then restore with the
 *    Settings import code flow (preview + Replace save).
 * 4. Check the same level and SPARKS come back, in storage and on screen, with no crash screen.
 * 5. Put unreadable text in neonDodge.save, reload, and check the game starts with no crash
 *    and keeps the bad text in neonDodge.save.unreadable. This is checked with a good backup
 *    (recovery) and with no backup (unreadable fallback).
 *
 * Run after `npm run build`: node tests/browser/save-backup-e2e.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import net from 'node:net';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIST = path.join(ROOT, 'dist');
if (!fs.existsSync(path.join(DIST, 'index.html'))) {
  console.error('dist/index.html is missing. Run `npm run build` first.');
  process.exit(1);
}

function libEnv() {
  const env = { ...process.env };
  const libRoot = '/tmp/neon-libs';
  const libDir = path.join(libRoot, 'usr', 'lib', 'x86_64-linux-gnu');
  if (!env.LD_LIBRARY_PATH && fs.existsSync(path.join(libDir, 'libglib-2.0.so.0'))) {
    env.LD_LIBRARY_PATH = [libDir, path.join(libRoot, 'lib', 'x86_64-linux-gnu')].join(':');
  }
  if (!env.FONTCONFIG_FILE && fs.existsSync(path.join(libRoot, 'usr', 'share', 'fonts'))) {
    const conf = '/tmp/neon-fonts.conf';
    const cache = '/tmp/neon-fc-cache';
    try {
      fs.mkdirSync(cache, { recursive: true });
      if (!fs.existsSync(conf)) {
        fs.writeFileSync(
          conf,
          `<?xml version="1.0"?>\n<!DOCTYPE fontconfig SYSTEM "fonts.dtd">\n<fontconfig><dir>${libRoot}/usr/share/fonts</dir><cachedir>${cache}</cachedir><include ignore_missing="yes">/etc/fonts/conf.d</include></fontconfig>\n`,
        );
      }
      env.FONTCONFIG_FILE = conf;
    } catch {
      /* Fonts stay as available. */
    }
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

const PORT = Number(process.env.SAVE_BACKUP_E2E_PORT || (await freePort()));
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
    } catch {
      /* Keep waiting. */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`vite dev server did not start:\n${serverLog}`);
}
await waitForServer();

const KEYS = {
  save: 'neonDodge.save',
  saveBackup: 'neonDodge.save.backup',
  saveUnreadable: 'neonDodge.save.unreadable',
  campaign: 'neonDodge.campaign',
  campaignBackup: 'neonDodge.campaign.backup',
  campaignUnreadable: 'neonDodge.campaign.unreadable',
  best: 'neonDodge.best',
  last: 'nd.st.last',
};
const SNAPSHOT_KEYS = Object.values(KEYS);

let checks = 0;
class CheckError extends Error {}
function ok(cond, msg) {
  checks++;
  if (!cond) throw new CheckError(msg);
}
function eq(actual, expected, msg) {
  checks++;
  const same = actual === expected || JSON.stringify(actual) === JSON.stringify(expected);
  if (!same) throw new CheckError(`${msg} (got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)})`);
}
function parseJson(raw, key) {
  if (typeof raw !== 'string' || raw === '') throw new CheckError(`${key} is missing or empty (value=${JSON.stringify(raw)})`);
  try {
    return JSON.parse(raw);
  } catch (err) {
    throw new CheckError(`${key} is not valid JSON: ${err.message} (value=${JSON.stringify(raw)})`);
  }
}
function formatNumber(value) {
  return Math.floor(value).toLocaleString('en-US');
}
async function snapshot(page) {
  return page.evaluate((keys) => {
    const out = {};
    for (const key of keys) {
      try {
        out[key] = localStorage.getItem(key);
      } catch (err) {
        out[key] = `<storage read failed: ${String(err)}>`;
      }
    }
    return out;
  }, SNAPSHOT_KEYS);
}
function storageLine(snap) {
  return Object.entries(snap)
    .map(([key, value]) => `${key}=${value === null ? 'null' : JSON.stringify(value)}`)
    .join(' | ');
}
async function step(name, page, fn) {
  try {
    return await fn();
  } catch (err) {
    let detail = '';
    if (page) {
      try {
        detail = `\n  localStorage: ${storageLine(await snapshot(page))}`;
      } catch {
        detail = '\n  localStorage: (unavailable)';
      }
    }
    const message = err instanceof CheckError ? err.message : (err && err.stack) || String(err);
    throw new CheckError(`STEP FAILED [${name}]: ${message}${detail}`);
  }
}

let failed = false;
let browser = null;
const contexts = [];

try {
  const { chromium } = await import('playwright');
  browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
    env: libEnv(),
  });

  async function openApp({ initScript = '', width = 390, height = 844 } = {}) {
    const context = await browser.newContext({
      viewport: { width, height },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 1,
    });
    contexts.push(context);
    await context.addInitScript(
      `(() => { try {
        localStorage.setItem('nd.lang', 'en');
        localStorage.setItem('nd.seenIntro', 'true');
        localStorage.setItem('nd.tutDone', 'true');
        localStorage.setItem('nd.tour.done', '1');
        localStorage.setItem('nd.bk.done', '1');
        localStorage.setItem('nd.bk.off', '1');
        localStorage.setItem('nd.newsSeen', 'passD-1');
        ${initScript}
      } catch (err) {} })();`,
    );
    const stats = { apiCalls: 0, errors: [], consoleErrors: [] };
    await context.route('**/api/**', async (route) => {
      stats.apiCalls++;
      const url = route.request().url();
      if (/\/api\/runs\/start(?:[?#].*)?$/.test(url)) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, runId: 'test-run-ticket' }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, rows: [], total: 0, rank: 0, best: 0, serverTime: Date.now() }),
      });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12_000);
    page.on('pageerror', (err) => stats.errors.push(String(err && err.message ? err.message : err)));
    page.on('console', (msg) => {
      if (msg.type() === 'error') stats.consoleErrors.push(msg.text());
    });
    await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
    await page.waitForFunction(
      () => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu',
      { timeout: 15_000 },
    );
    return { context, page, stats };
  }

  async function waitForScreen(page, screen) {
    await page.waitForFunction((s) => window.__neonDodge?.debugState?.().screen === s, screen, { timeout: 15_000 });
  }

  async function crashScreenState(page) {
    return page.evaluate(() => ({
      bootErrorHidden: document.getElementById('boot-error')?.hidden,
      appAriaHidden: document.getElementById('app')?.getAttribute('aria-hidden'),
      appState: document.getElementById('app')?.dataset.state,
      screen: window.__neonDodge?.debugState?.().screen,
    }));
  }

  function assertNoCrash(state, label) {
    ok(state.bootErrorHidden === true, `${label}: crash screen is visible (#boot-error hidden=${state.bootErrorHidden}, appState=${state.appState})`);
    ok(state.appAriaHidden !== 'true', `${label}: #app is aria-hidden (${state.appAriaHidden})`);
    eq(state.appState, 'menu', `${label}: app state`);
  }

  const { page, stats } = await openApp();
  let code = '';
  let before = null;

  // 1. Play a short Campaign run (level 1) so there is real progress.
  await step('1. Play Campaign level 1', page, async () => {
    await page.locator('#btn-campaign').click();
    await waitForScreen(page, 'levels');
    await page.locator('#level-grid .level-tile[data-level="1"]').click();
    await waitForScreen(page, 'intro');
    await page.locator('#btn-intro-play').click();
    await waitForScreen(page, 'playing');
    await page.waitForTimeout(200);
    await page.evaluate(() => window.__neonDodge.debugWin(1200, 5000));
    await waitForScreen(page, 'clear');
    await page.waitForFunction(
      () => {
        try {
          const campaign = JSON.parse(localStorage.getItem('neonDodge.campaign') || '{}');
          const save = JSON.parse(localStorage.getItem('neonDodge.save') || '{}');
          return campaign?.levels?.['1']?.cleared === true && Number(save?.sparks || 0) > 0;
        } catch {
          return false;
        }
      },
      { timeout: 8_000 },
    );
  });

  before = await step('1b. Read save and campaign from localStorage', page, async () => {
    // Badge and achievement rewards can land just after the clear card shows.
    // Read storage and the live state in one evaluate, and wait until SPARKS
    // settle on the same value, so a reward cannot land between the two reads.
    let snapRead = null;
    let save = null;
    let state = null;
    for (let i = 0; i < 60; i++) {
      snapRead = await page.evaluate((keys) => {
        const out = {};
        for (const key of keys) {
          try {
            out[key] = localStorage.getItem(key);
          } catch (err) {
            out[key] = `<storage read failed: ${String(err)}>`;
          }
        }
        const d = window.__neonDodge.debugState();
        return {
          keys: out,
          state: { coins: d.coins, saveSparks: d.save.sparks, cleared: d.campaignSummary.cleared },
        };
      }, SNAPSHOT_KEYS);
      save = parseJson(snapRead.keys[KEYS.save], KEYS.save);
      state = snapRead.state;
      if (
        Number(save.sparks) > 0 &&
        state.coins === save.sparks &&
        state.saveSparks === save.sparks &&
        state.cleared >= 1
      ) {
        break;
      }
      await page.waitForTimeout(100);
    }
    const snap = snapRead.keys;
    const campaign = parseJson(snap[KEYS.campaign], KEYS.campaign);
    const level1 = campaign?.levels?.['1'];
    ok(level1 && level1.cleared === true, `${KEYS.campaign} has no cleared level 1: levels['1']=${JSON.stringify(level1)}`);
    ok(Number(save.sparks) > 0, `${KEYS.save} has no SPARKS after the Campaign clear: sparks=${JSON.stringify(save.sparks)}`);
    eq(state.coins, save.sparks, `live SPARKS after Campaign clear (${KEYS.save} sparks=${save.sparks})`);
    eq(state.saveSparks, save.sparks, `in-memory SPARKS after Campaign clear (${KEYS.save} sparks=${save.sparks})`);
    ok(state.cleared >= 1, `campaign summary has no cleared level: campaignSummary.cleared=${state.cleared}`);
    return {
      sparks: save.sparks,
      best: save.best,
      level1,
      cleared: state.cleared,
      last: snap[KEYS.last],
    };
  });

  // 2. Settings backup (export code) step, then check both backup keys.
  await step('2. Use Settings backup step and check backup keys', page, async () => {
    await page.waitForTimeout(250);
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 45_000 });
    await page.waitForFunction(
      () => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu',
      { timeout: 15_000 },
    );
    // Reload settles the stored save (badge and achievement rewards land on boot), so this is
    // the live state that the Settings backup must capture.
    const liveSnap = await snapshot(page);
    const liveSave = parseJson(liveSnap[KEYS.save], KEYS.save);
    const liveCampaign = parseJson(liveSnap[KEYS.campaign], KEYS.campaign);
    ok(Number(liveSave.sparks) > 0, `${KEYS.save} has no SPARKS after reload: sparks=${JSON.stringify(liveSave.sparks)}`);
    ok(
      liveCampaign?.levels?.['1']?.cleared === true,
      `${KEYS.campaign} lost cleared level 1 after reload: levels['1']=${JSON.stringify(liveCampaign?.levels?.['1'])}`,
    );
    before = {
      ...before,
      sparks: liveSave.sparks,
      best: liveSave.best,
      level1: liveCampaign.levels['1'],
      last: liveSnap[KEYS.last],
    };
    await page.locator('#btn-settings').click();
    await waitForScreen(page, 'settings');
    await page.locator('#set-export-btn').click();
    await page.waitForFunction(
      () => document.getElementById('set-export-code')?.value.startsWith('ND1.'),
      { timeout: 8_000 },
    );
    code = await page.locator('#set-export-code').inputValue();
    ok(code.startsWith('ND1.'), `Settings backup code is missing or invalid: value=${JSON.stringify(code.slice(0, 80))}`);

    const snap = await snapshot(page);
    ok(
      snap[KEYS.saveBackup] !== null && snap[KEYS.saveBackup] !== '',
      `${KEYS.saveBackup} is missing after the Settings backup step: value=${JSON.stringify(snap[KEYS.saveBackup])}`,
    );
    ok(
      snap[KEYS.campaignBackup] !== null && snap[KEYS.campaignBackup] !== '',
      `${KEYS.campaignBackup} is missing after the Settings backup step: value=${JSON.stringify(snap[KEYS.campaignBackup])}`,
    );
    const backupSave = parseJson(snap[KEYS.saveBackup], KEYS.saveBackup);
    const backupCampaign = parseJson(snap[KEYS.campaignBackup], KEYS.campaignBackup);
    eq(
      backupSave.sparks,
      before.sparks,
      `${KEYS.saveBackup} SPARKS does not match the live save (backup sparks=${backupSave.sparks}, live sparks=${before.sparks})`,
    );
    eq(
      backupCampaign?.levels?.['1'],
      before.level1,
      `${KEYS.campaignBackup} level 1 does not match the live campaign (backup=${JSON.stringify(backupCampaign?.levels?.['1'])}, live=${JSON.stringify(before.level1)})`,
    );

    const payloadPart = code.split('.')[2] || '';
    const b64 = payloadPart.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (payloadPart.length % 4)) % 4);
    const payload = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
    eq(payload.sparks, before.sparks, `backup code payload SPARKS (payload sparks=${payload.sparks}, live sparks=${before.sparks})`);
    eq(
      payload.campaign?.levels?.['1'],
      before.level1,
      `backup code payload level 1 (payload=${JSON.stringify(payload.campaign?.levels?.['1'])}, live=${JSON.stringify(before.level1)})`,
    );
  });

  // 3. Damage both live save keys, then restore through Settings import + preview + Replace.
  const brokenSave = '{"v":3,"sparks":';
  const brokenCampaign = 'not-json live campaign {{{';
  await step('3. Damage live save keys and restore from Settings', page, async () => {
    await page.evaluate(
      ({ save, campaign }) => {
        localStorage.setItem('neonDodge.save', save);
        localStorage.setItem('neonDodge.campaign', campaign);
      },
      { save: brokenSave, campaign: brokenCampaign },
    );
    const damaged = await snapshot(page);
    eq(damaged[KEYS.save], brokenSave, `${KEYS.save} was not damaged before restore`);
    eq(damaged[KEYS.campaign], brokenCampaign, `${KEYS.campaign} was not damaged before restore`);

    if (await page.locator('#set-import-panel').isHidden()) {
      await page.locator('#set-import-btn').click();
      await page.waitForFunction(() => !document.getElementById('set-import-panel')?.hidden, { timeout: 8_000 });
    }
    await page.locator('#set-import-code').fill(code);
    await page.locator('#btn-set-import').click();
    await page.waitForFunction(() => document.getElementById('backup-preview')?.hidden === false, { timeout: 8_000 });
    const previewSparks = await page.locator('#backup-preview-sparks-value').textContent();
    eq(
      String(previewSparks || '').replace(/,/g, ''),
      String(before.sparks),
      `restore preview SPARKS does not match the live save before damage (preview=${JSON.stringify(previewSparks)}, before=${before.sparks})`,
    );
    await page.locator('#btn-backup-preview-replace').click();
    await page.waitForFunction(() => document.getElementById('backup-preview')?.hidden === true, { timeout: 8_000 });
    await page.waitForFunction(
      () => document.getElementById('set-backup-loaded')?.hidden === false,
      { timeout: 8_000 },
    );
    const restoredMessage = (await page.locator('#set-backup-loaded').textContent()) || '';
    ok(
      restoredMessage.includes('Backup loaded'),
      `Settings did not show the restored line after Replace: #set-backup-loaded=${JSON.stringify(restoredMessage)}`,
    );
  });

  // 4. Check the game comes back with the same level and SPARKS, and no crash screen.
  await step('4. Check restored level and SPARKS, and no crash screen', page, async () => {
    const snap = await snapshot(page);
    const save = parseJson(snap[KEYS.save], KEYS.save);
    const campaign = parseJson(snap[KEYS.campaign], KEYS.campaign);
    eq(save.sparks, before.sparks, `${KEYS.save} SPARKS after restore (got ${save.sparks}, expected ${before.sparks})`);
    eq(save.best, before.best, `${KEYS.save} best after restore (got ${save.best}, expected ${before.best})`);
    eq(
      campaign?.levels?.['1'],
      before.level1,
      `${KEYS.campaign} level 1 after restore (got ${JSON.stringify(campaign?.levels?.['1'])}, expected ${JSON.stringify(before.level1)})`,
    );
    eq(snap[KEYS.best], String(before.best), `${KEYS.best} mirror after restore (got ${JSON.stringify(snap[KEYS.best])}, expected ${JSON.stringify(String(before.best))})`);
    const backupSave = parseJson(snap[KEYS.saveBackup], KEYS.saveBackup);
    const backupCampaign = parseJson(snap[KEYS.campaignBackup], KEYS.campaignBackup);
    eq(backupSave.sparks, before.sparks, `${KEYS.saveBackup} SPARKS after restore (got ${backupSave.sparks}, expected ${before.sparks})`);
    eq(
      backupCampaign?.levels?.['1'],
      before.level1,
      `${KEYS.campaignBackup} level 1 after restore (got ${JSON.stringify(backupCampaign?.levels?.['1'])}, expected ${JSON.stringify(before.level1)})`,
    );

    const live = await page.evaluate(() => {
      const d = window.__neonDodge.debugState();
      const boot = document.getElementById('boot-error');
      const app = document.getElementById('app');
      const warning = document.getElementById('save-warning');
      return {
        screen: d.screen,
        coins: d.coins,
        saveSparks: d.save.sparks,
        campaignLevel1: d.campaign?.levels?.['1'],
        storedLevel1: d.campaignStored?.levels?.['1'],
        cleared: d.campaignSummary?.cleared,
        health: d.saveHealth,
        bootErrorHidden: boot?.hidden,
        appAriaHidden: app?.getAttribute('aria-hidden'),
        appState: app?.dataset.state,
        warningHidden: warning?.hidden,
        warningText: document.getElementById('save-warning-text')?.textContent || '',
      };
    });
    ok(live.bootErrorHidden === true, `crash screen is visible after restore: #boot-error hidden=${live.bootErrorHidden}, appState=${live.appState}`);
    ok(live.appAriaHidden !== 'true', `#app is aria-hidden after restore (${live.appAriaHidden})`);
    eq(live.appState, 'settings', 'app state right after restore');
    eq(live.coins, before.sparks, `live SPARKS after restore (coins=${live.coins}, expected ${before.sparks})`);
    eq(live.saveSparks, before.sparks, `in-memory save SPARKS after restore (sparks=${live.saveSparks}, expected ${before.sparks})`);
    eq(
      live.campaignLevel1,
      before.level1,
      `live campaign level 1 after restore (got ${JSON.stringify(live.campaignLevel1)}, expected ${JSON.stringify(before.level1)})`,
    );
    eq(
      live.storedLevel1,
      before.level1,
      `stored campaign level 1 after restore (got ${JSON.stringify(live.storedLevel1)}, expected ${JSON.stringify(before.level1)})`,
    );
    eq(live.cleared, before.cleared, `cleared level count after restore (got ${live.cleared}, expected ${before.cleared})`);
    ok(
      live.health?.issue !== 'unreadable' && live.health?.issue !== 'blocked',
      `save health is not clean after restore: saveHealth=${JSON.stringify(live.health)}`,
    );
    ok(
      live.warningHidden === true,
      `save warning is visible after restore: #save-warning hidden=${live.warningHidden}, text=${JSON.stringify(live.warningText)}`,
    );

    // Home shows the restored SPARKS and the same level as Continue.
    await page.locator('#btn-settings-close').click();
    await waitForScreen(page, 'menu');
    const home = await page.evaluate(() => ({
      appState: document.getElementById('app')?.dataset.state,
      bootErrorHidden: document.getElementById('boot-error')?.hidden,
      appAriaHidden: document.getElementById('app')?.getAttribute('aria-hidden'),
      coinsText: document.getElementById('menu-coins')?.textContent || '',
      continueHidden: document.getElementById('btn-home-continue')?.hidden,
      continueSub: document.getElementById('home-continue-sub')?.textContent || '',
      last: localStorage.getItem('nd.st.last'),
    }));
    eq(home.appState, 'menu', 'app state on Home after restore');
    ok(home.bootErrorHidden === true, `crash screen is visible on Home after restore: #boot-error hidden=${home.bootErrorHidden}`);
    ok(home.appAriaHidden !== 'true', `#app is aria-hidden on Home after restore (${home.appAriaHidden})`);
    eq(home.coinsText, formatNumber(before.sparks), `Home SPARKS text after restore (got ${JSON.stringify(home.coinsText)}, expected ${JSON.stringify(formatNumber(before.sparks))})`);
    ok(home.continueHidden === false, `Home Continue button is hidden after restore: ${JSON.stringify(home)}`);
    ok(
      home.continueSub.includes('LEVEL 1'),
      `Home Continue lost level 1 after restore: ${JSON.stringify(home.continueSub)} (nd.st.last=${JSON.stringify(home.last)})`,
    );

    // Campaign list still shows level 1 cleared with the same stars.
    await page.locator('#btn-campaign').click();
    await waitForScreen(page, 'levels');
    const tile = await page.evaluate(() => {
      const el = document.querySelector('#level-grid .level-tile[data-level="1"]');
      if (!el) return null;
      return {
        state: el.dataset.state,
        cleared: el.classList.contains('is-cleared'),
        stars: el.querySelectorAll('.level-tile__star.is-on').length,
        aria: el.getAttribute('aria-label') || '',
      };
    });
    ok(tile !== null, 'level 1 tile is missing from the Campaign list after restore');
    eq(tile.cleared, true, `level 1 tile is not cleared after restore (tile=${JSON.stringify(tile)})`);
    eq(tile.state, 'cleared', `level 1 tile state after restore (tile=${JSON.stringify(tile)})`);
    eq(tile.stars, before.level1.stars, `level 1 tile stars after restore (got ${tile.stars}, expected ${before.level1.stars})`);
    await page.locator('#btn-levels-close').click();
    await waitForScreen(page, 'menu');
  });

  // 5a. Unreadable main save with a good backup: recover, keep bad text, no crash.
  const badSaveWithBackup = '{"v":3,"best":999999,"sparks":';
  await step('5a. Unreadable neonDodge.save with good backup', page, async () => {
    await page.evaluate((bad) => localStorage.setItem('neonDodge.save', bad), badSaveWithBackup);
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 45_000 });
    await page.waitForFunction(
      () => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu',
      { timeout: 15_000 },
    );
    const crash = await crashScreenState(page);
    assertNoCrash(crash, 'unreadable save with backup');
    const state = await page.evaluate(() => {
      const d = window.__neonDodge.debugState();
      return {
        unreadable: localStorage.getItem('neonDodge.save.unreadable'),
        main: localStorage.getItem('neonDodge.save'),
        backup: localStorage.getItem('neonDodge.save.backup'),
        health: d.saveHealth,
        coins: d.coins,
        saveSparks: d.save.sparks,
        campaignLevel1: d.campaign?.levels?.['1'],
      };
    });
    eq(state.unreadable, badSaveWithBackup, `bad text is not kept in ${KEYS.saveUnreadable}`);
    eq(state.coins, before.sparks, `SPARKS after recovery from backup (coins=${state.coins}, expected ${before.sparks})`);
    eq(state.saveSparks, before.sparks, `in-memory SPARKS after recovery from backup (sparks=${state.saveSparks}, expected ${before.sparks})`);
    const repaired = parseJson(state.main, KEYS.save);
    eq(repaired.sparks, before.sparks, `${KEYS.save} repaired SPARKS after recovery (got ${repaired.sparks}, expected ${before.sparks})`);
    eq(
      state.campaignLevel1,
      before.level1,
      `campaign level 1 after save recovery (got ${JSON.stringify(state.campaignLevel1)}, expected ${JSON.stringify(before.level1)})`,
    );
    eq(state.health?.recoveredFromBackup, true, `save health did not report backup recovery: ${JSON.stringify(state.health)}`);
  });

  // 5b. Unreadable main save with no backup: start fresh with no crash, keep bad raw text.
  {
    const bad = 'not-json save without backup {{{';
    const { page: fallbackPage, stats: fallbackStats } = await openApp({
      initScript: `if (!sessionStorage.getItem('__saveBackupFallbackSeeded')) {
        sessionStorage.setItem('__saveBackupFallbackSeeded', '1');
        localStorage.removeItem('neonDodge.save.backup');
        localStorage.removeItem('neonDodge.save.unreadable');
        localStorage.setItem('neonDodge.save', ${JSON.stringify(bad)});
      }`,
    });
    await step('5b. Unreadable neonDodge.save with no backup', fallbackPage, async () => {
      const crash = await crashScreenState(fallbackPage);
      assertNoCrash(crash, 'unreadable save without backup');
      const state = await fallbackPage.evaluate(() => {
        const d = window.__neonDodge.debugState();
        return {
          unreadable: localStorage.getItem('neonDodge.save.unreadable'),
          main: localStorage.getItem('neonDodge.save'),
          backup: localStorage.getItem('neonDodge.save.backup'),
          health: d.saveHealth,
          screen: d.screen,
          warningHidden: document.getElementById('save-warning')?.hidden,
          warningText: document.getElementById('save-warning-text')?.textContent || '',
        };
      });
      eq(state.unreadable, bad, `bad text is not kept in ${KEYS.saveUnreadable}`);
      eq(state.main, bad, `${KEYS.save} bad raw text was overwritten`);
      eq(state.backup, null, `${KEYS.saveBackup} should stay missing when no backup exists`);
      eq(state.health?.issue, 'unreadable', `save health issue (${JSON.stringify(state.health)})`);
      eq(state.warningHidden, false, `save warning is hidden on unreadable fallback: text=${JSON.stringify(state.warningText)}`);
      ok(
        /unreadable/i.test(state.warningText) || state.warningText.length > 0,
        `save warning line is empty on unreadable fallback: ${JSON.stringify(state.warningText)}`,
      );
      ok(fallbackStats.errors.length === 0, `page errors on unreadable fallback: ${fallbackStats.errors.join(' | ')}`);
    });

    await step('5c. Restore from backup after unreadable boot becomes live and writable', fallbackPage, async () => {
      await fallbackPage.locator('#btn-settings').click();
      await waitForScreen(fallbackPage, 'settings');
      await fallbackPage.locator('#set-import-btn').click();
      await fallbackPage.waitForFunction(() => !document.getElementById('set-import-panel')?.hidden, { timeout: 8_000 });
      await fallbackPage.locator('#set-import-code').fill(code);
      await fallbackPage.locator('#btn-set-import').click();
      await fallbackPage.waitForFunction(() => document.getElementById('backup-preview')?.hidden === false, { timeout: 8_000 });
      await fallbackPage.locator('#btn-backup-preview-replace').click();
      await fallbackPage.waitForFunction(() => document.getElementById('backup-preview')?.hidden === true, { timeout: 8_000 });
      await fallbackPage.waitForFunction(() => document.getElementById('set-backup-loaded')?.hidden === false, { timeout: 8_000 });

      const restored = await fallbackPage.evaluate(() => {
        const d = window.__neonDodge.debugState();
        return {
          health: d.saveHealth,
          warningHidden: document.getElementById('save-warning')?.hidden,
          warningText: document.getElementById('save-warning-text')?.textContent || '',
          saveRaw: localStorage.getItem('neonDodge.save'),
        };
      });
      const restoredSave = parseJson(restored.saveRaw, KEYS.save);
      eq(restoredSave.sparks, before.sparks, `${KEYS.save} SPARKS after restoring over unreadable boot (got ${restoredSave.sparks}, expected ${before.sparks})`);
      eq(restored.health?.issue, 'none', `save health after restoring over unreadable boot (${JSON.stringify(restored.health)})`);
      eq(
        restored.warningHidden,
        true,
        `save warning is still visible after restoring over unreadable boot: text=${JSON.stringify(restored.warningText)}`,
      );

      await fallbackPage.locator('#btn-settings-close').click();
      await waitForScreen(fallbackPage, 'menu');
      const balance = await fallbackPage.evaluate(() => window.__neonDodge.debugGrantSparks(10));
      const afterGrant = await snapshot(fallbackPage);
      const storedSave = parseJson(afterGrant[KEYS.save], KEYS.save);
      eq(
        storedSave.sparks,
        before.sparks + 10,
        `${KEYS.save} did not save new SPARKS after restoring over unreadable boot (balance=${balance}, stored=${storedSave.sparks}, expected=${before.sparks + 10})`,
      );
      ok(fallbackStats.errors.length === 0, `page errors after restore over unreadable boot: ${fallbackStats.errors.join(' | ')}`);
    });
  }

  ok(stats.errors.length === 0, `page errors during backup/restore flow: ${stats.errors.join(' | ')}`);
  ok(stats.consoleErrors.length === 0, `console errors during backup/restore flow: ${stats.consoleErrors.join(' | ')}`);
} catch (err) {
  failed = true;
  const message = err instanceof CheckError ? err.message : (err && err.stack) || String(err);
  console.error(`SAVE BACKUP E2E FAILED: ${message}`);
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
  for (const context of contexts) {
    try {
      await context.close();
    } catch {
      /* Already closed. */
    }
  }
}

if (failed) {
  process.exit(1);
}
console.log(`SAVE BACKUP E2E PASSED: ${checks} checks, 0 failed`);
