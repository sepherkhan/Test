#!/usr/bin/env node
/**
 * Capture App Store screenshots from the real game.
 *
 * Starts the Vite dev server (the only build that exposes the ?debug hook),
 * seeds one fixed save, then captures the home screen, crate picker, a
 * near-miss reveal and the Daily Hub at 6.5-inch iPhone and 13-inch iPad
 * portrait sizes.
 *
 * Run: npm run store:screenshots
 */

import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'store', 'screenshots');
const PORT = Number(process.env.STORE_PORT || 4191);
const URL = `http://127.0.0.1:${PORT}/?debug`;

const FIXED_SAVE = {
  best: 12840,
  sparks: 4200,
  owned: [
    'ship-starhopper',
    'ship-red-comet',
    'ship-lunar-scout',
    'ship-astro-blaze',
    'ship-nebula-wing',
    'animal-tabby-cat',
    'animal-happy-pup',
    'animal-golden-chick',
    'animal-red-panda',
    'alien-slime-buddy',
    'alien-martian-mite',
    'alien-glorp',
    'alien-zorg',
  ],
  skin: 'ship-starhopper',
  onboarded: true,
  sound: false,
  music: false,
};

const DEVICES = [
  {
    name: 'iphone-6.5',
    viewport: { width: 414, height: 896 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  },
  {
    name: 'ipad-13',
    viewport: { width: 1024, height: 1366 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
];

async function waitForServer(url, timeoutMs = 30000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      /* server is still starting */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Vite did not start at ${url}`);
}

async function seed(page) {
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__neonDodge), null, { timeout: 20000 });
  await page.evaluate(
    ({ save, name }) => {
      const game = window.__neonDodge;
      game.debugMergeSave(save);
      game.debugSetUsername(name);
    },
    { save: FIXED_SAVE, name: 'RIGBY' },
  );
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__neonDodge), null, { timeout: 20000 });
  await page.waitForSelector('#screen-menu.show');
  await page.waitForTimeout(500);
}

async function shot(page, name) {
  const file = path.join(OUT, `${name}.png`);
  await page.screenshot({ path: file });
  console.log(`${path.relative(ROOT, file)}  ${statSync(file).size} bytes`);
}

async function capture(browser, device) {
  const context = await browser.newContext({
    viewport: device.viewport,
    deviceScaleFactor: device.deviceScaleFactor,
    isMobile: device.isMobile,
    hasTouch: device.hasTouch,
    locale: 'en-US',
  });
  const page = await context.newPage();
  await seed(page);

  await shot(page, `${device.name}-home`);

  await page.click('#btn-shop');
  await page.waitForSelector('#screen-shop.show');
  await page.click('#btn-shop-loot');
  await page.waitForSelector('#screen-loot.show');
  await page.waitForTimeout(400);
  await shot(page, `${device.name}-crates`);

  let nearMiss = false;
  for (let attempt = 0; attempt < 4 && !nearMiss; attempt++) {
    await page.click('#btn-loot-open-one');
    await page.waitForSelector('#loot-view-reveal:not([hidden])', { timeout: 15000 });
    await page.waitForTimeout(700);
    nearMiss = await page.locator('#loot-reveal-near').isVisible();
    if (!nearMiss) {
      await page.click('#btn-loot-reveal-done');
      await page.waitForSelector('#screen-shop.show');
      await page.click('#btn-shop-loot');
      await page.waitForSelector('#screen-loot.show');
    }
  }
  if (!nearMiss) throw new Error('No near-miss reveal after four crate opens');
  await shot(page, `${device.name}-near-miss`);

  await page.click('#btn-loot-reveal-done');
  await page.waitForSelector('#screen-shop.show');
  await page.click('#btn-shop-close');
  await page.waitForSelector('#screen-menu.show');
  await page.click('#btn-daily');
  await page.waitForSelector('#screen-daily.show');
  await page.waitForTimeout(400);
  await shot(page, `${device.name}-daily`);

  await context.close();
}

const vite = path.join(ROOT, 'node_modules', '.bin', 'vite');
const server = spawn(vite, ['--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
  cwd: ROOT,
  stdio: 'ignore',
});
const stop = () => {
  if (!server.killed) server.kill('SIGTERM');
};
process.on('exit', stop);
process.on('SIGINT', () => {
  stop();
  process.exit(130);
});

try {
  mkdirSync(OUT, { recursive: true });
  await waitForServer(URL);
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    for (const device of DEVICES) await capture(browser, device);
  } finally {
    await browser.close();
  }
  console.log(`\nWrote ${DEVICES.length * 4} screenshots to ${path.relative(ROOT, OUT)}/`);
} finally {
  stop();
}
