import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '../../node_modules/playwright/index.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:4174';
const now = Date.now();
const SAVE = {
  v: 3, best: 12000, sparks: 5000, sparksAt: now, owned: ['ship-starhopper'], skin: 'ship-starhopper', skinAt: now,
  theme: 'midnight', themeAt: now, daily: [], dailyHub: { claims: [], streak: 0, lastStreakDate: '', activity: { level: '', crate: '', quick: '' } },
  sound: false, soundAt: now, music: false, musicAt: now, volume: 70, volumeAt: now, ballSpeed: 100, ballSpeedAt: now,
  controls: 'drag', controlsAt: now, leftHanded: false, leftHandedAt: now, shake: 'full', shakeAt: now, reduceMotion: false, reduceMotionAt: now,
  haptics: false, hapticsAt: now, premiumPity: 0, premiumPityAt: now, onboarded: true, onboardedAt: now, badges: [],
  stats: { runs: 12, streak: 3, bestStreak: 4, lastPlayDate: '2026-12-19', matches: 2, wins: 1, sparksEarned: 10220 }, badgeMigration: 1, updatedAt: now,
  calmPlay: false, calmPlayAt: now, calmSofter: false, calmNoBg: false, calmSteady: false,
};
const initSeed = `(() => { try {
  if (localStorage.getItem('neonDodge.save')) return;
  localStorage.setItem('nd.lang','en'); localStorage.setItem('neonDodge.username','LiveQA616');
  const s=${JSON.stringify(SAVE)};
  localStorage.setItem('neonDodge.save', JSON.stringify(s)); localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
  localStorage.setItem('nd.tour.done','1'); localStorage.setItem('nd.tutDone','true'); localStorage.setItem('nd.seenIntro','true'); localStorage.setItem('nd.newsSeen','passD-1');
} catch(e){} })();`;
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const report = {};
for (const [width, height] of [[1024, 768], [820, 1180]]) {
  const ctx = await browser.newContext({ viewport: { width, height }, screen: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await ctx.addInitScript(initSeed);
  await ctx.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, rows: [], total: 0 }) }));
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'menu');
  await page.waitForTimeout(400);
  await page.locator('#btn-settings').click();
  await page.waitForFunction(() => document.getElementById('screen-settings')?.classList.contains('show'));
  for (let i = 0; i < 7; i++) await page.locator('#set-version-row').click();
  await page.waitForFunction(() => !document.getElementById('dev-panel')?.hidden);
  for (const code of ['UNLOCKALL', 'STARS25']) {
    await page.locator('#dev-cheat-input').fill(code);
    await page.locator('#btn-dev-apply').click();
    await page.waitForTimeout(150);
  }
  await page.locator('#btn-dev-close').click();
  await page.locator('#btn-settings-close').click();
  await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'menu');
  await page.locator('#btn-levels').click();
  await page.waitForFunction(() => document.getElementById('screen-levels')?.classList.contains('show'));
  await page.waitForTimeout(350);
  await page.evaluate(() => document.querySelector('.level-tile[data-level="15"]')?.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(450);
  const metrics = await page.evaluate(() => {
    const btns = [...document.querySelectorAll('.level-practice-btn')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0; }).map((b) => { const r = b.getBoundingClientRect(); return { text: b.innerText.replace(/\s+/g, ' ').trim().slice(0, 40), w: +r.width.toFixed(1), h: +r.height.toFixed(1), x: +r.x.toFixed(1), y: +r.y.toFixed(1) }; });
    const half = [...document.querySelectorAll('.level-halfway-btn')].map((b) => { const r = b.getBoundingClientRect(); return { w: +r.width.toFixed(1), h: +r.height.toFixed(1) }; }).filter((b) => b.w > 0);
    return { practiceCount: btns.length, btns, minH: btns.length ? Math.min(...btns.map((b) => b.h)) : null, minW: btns.length ? Math.min(...btns.map((b) => b.w)) : null, halfwayMaxW: half.length ? Math.max(...half.map((b) => b.w)) : null, docSW: document.documentElement.scrollWidth, iw: innerWidth };
  });
  await page.screenshot({ path: path.resolve('plans/ipad-walk/screenshots', `${width}x${height}-levels-boss-practice.png`) });
  report[`${width}x${height}`] = metrics;
  console.log('PRACTICE', `${width}x${height}`, JSON.stringify({ practiceCount: metrics.practiceCount, minH: metrics.minH, minW: metrics.minW, halfwayMaxW: metrics.halfwayMaxW, docSW: metrics.docSW, iw: metrics.iw, first: metrics.btns[0] }));
  await ctx.close();
}
fs.writeFileSync(path.resolve('plans/ipad-walk/practice-fix-proof.json'), JSON.stringify(report, null, 2));
await browser.close();
