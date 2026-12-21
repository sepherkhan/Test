/**
 * Reduce Motion walk: crate reveal (ordinary + forced Secret), level start and death.
 * Emulates the device Reduce Motion setting, captures full-page frames and
 * high-rate in-page canvas frames, and reports luminance deltas, bright/dark/red
 * fractions and running CSS animations. Writes plans/claims-walk/motion-<W>x<H>.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '../../node_modules/playwright/index.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:4174';
const width = Number(process.env.W || 1024), height = Number(process.env.H || 768);
const OUT_DIR = path.resolve('plans/claims-walk');
const SHOT_DIR = path.join(OUT_DIR, 'screenshots');
fs.mkdirSync(SHOT_DIR, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shotName = (name) => path.join(SHOT_DIR, `${width}x${height}-reduce-${name}.png`);
const SECRET_SEED = 43; // mulberry32 first draw 0.99981 >= 0.999 -> Secret bucket.

const NOW = Date.now();
const SAVE = {
  v: 3, best: 12000, sparks: 5000, sparksAt: NOW, owned: ['ship-starhopper', 'ship-neon'], skin: 'ship-starhopper', skinAt: NOW,
  theme: 'midnight', themeAt: NOW, daily: [], dailyHub: { claims: [], streak: 0, lastStreakDate: '', activity: { level: '', crate: '', quick: '' } },
  sound: false, soundAt: NOW, music: false, musicAt: NOW, volume: 70, volumeAt: NOW, ballSpeed: 100, ballSpeedAt: NOW,
  controls: 'drag', controlsAt: NOW, leftHanded: false, leftHandedAt: NOW, shake: 'full', shakeAt: NOW, reduceMotion: false, reduceMotionAt: NOW,
  haptics: false, hapticsAt: NOW, premiumPity: 0, premiumPityAt: NOW, onboarded: true, onboardedAt: NOW, badges: [],
  stats: { runs: 12, streak: 3, bestStreak: 4, lastPlayDate: '2026-12-19', matches: 2, wins: 1, sparksEarned: 10220 }, badgeMigration: 1, updatedAt: NOW,
  calmPlay: false, calmPlayAt: NOW, calmSofter: false, calmNoBg: false, calmSteady: false,
};
const initSeed = `(() => { try {
  if (localStorage.getItem('neonDodge.save')) return;
  localStorage.setItem('nd.lang','en'); localStorage.setItem('neonDodge.username','ReduceQA');
  const s=${JSON.stringify(SAVE)};
  localStorage.setItem('neonDodge.save', JSON.stringify(s)); localStorage.setItem('neonDodge.save.backup', JSON.stringify(s));
  localStorage.setItem('nd.tour.done','1'); localStorage.setItem('nd.tutDone','true'); localStorage.setItem('nd.seenIntro','true'); localStorage.setItem('nd.newsSeen','passD-1');
  localStorage.setItem('neonDodge.installHint.v1','1');
  localStorage.removeItem('neonDodge.leaderboard');
} catch(e){} })();`;

const report = {
  size: `${width}x${height}`, base: BASE, startedAt: new Date().toISOString(),
  env: {}, reveal: {}, revealSecret: {}, levelStart: {}, death: {}, errors: [], failed: [], bad: [], screenshots: [],
};

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const ctx = await browser.newContext({
  viewport: { width, height }, screen: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2,
  reducedMotion: 'reduce',
});
await ctx.addInitScript(initSeed);
await ctx.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, rows: [], total: 0, searching: false, match: null, room: null, rank: 1, best: 0, serverTime: Date.now() }) }));
const page = await ctx.newPage();
page.setDefaultTimeout(15000);
page.on('pageerror', (e) => report.errors.push('PAGEERROR ' + String(e)));
page.on('console', (m) => { if (m.type() === 'error') report.errors.push('CONSOLE ' + m.text()); });
page.on('requestfailed', (r) => report.failed.push({ url: r.url(), err: r.failure()?.errorText }));
page.on('response', (r) => { if (r.status() >= 400) report.bad.push({ status: r.status(), url: r.url() }); });

const shot = (name, buf) => {
  const file = shotName(name);
  fs.writeFileSync(file, buf);
  const rel = path.relative(process.cwd(), file);
  if (!report.screenshots.includes(rel)) report.screenshots.push(rel);
};

// Full-page frame analyzer (same metrics as the first walk, plus frame-to-frame MAD).
const analyzeFrames = async (frames) => {
  const urls = frames.map((b) => 'data:image/png;base64,' + Buffer.from(b).toString('base64'));
  return page.evaluate(async (urls) => {
    const W = 160;
    const info = [];
    let prev = null;
    for (const url of urls) {
      const blob = await (await fetch(url)).blob();
      const img = await createImageBitmap(blob);
      const h = Math.max(1, Math.round((W * img.height) / img.width));
      const c = new OffscreenCanvas(W, h);
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0, W, h);
      const d = g.getImageData(0, 0, W, h).data;
      const n = W * h;
      let sum = 0, max = 0, dark = 0, bright = 0, red = 0, purple = 0, mad = 0;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], gg = d[i + 1], b = d[i + 2];
        const lum = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
        sum += lum;
        if (lum > max) max = lum;
        if (lum < 8) dark++;
        if (lum > 235) bright++;
        if (r > 150 && r > gg * 1.5 && r > b * 1.35) red++;
        if (r > 60 && b > 90 && b > gg * 1.35 && r > gg * 1.2) purple++;
        if (prev) mad += Math.abs(d[i] - prev[i]) + Math.abs(d[i + 1] - prev[i + 1]) + Math.abs(d[i + 2] - prev[i + 2]);
      }
      prev = d.slice();
      info.push({
        mean: +(sum / n).toFixed(2), max: +max.toFixed(1),
        darkFrac: +(dark / n).toFixed(4), brightFrac: +(bright / n).toFixed(4),
        redFrac: +(red / n).toFixed(4), purpleFrac: +(purple / n).toFixed(4),
        mad: +(mad / (n * 3)).toFixed(2),
      });
    }
    return info;
  }, urls);
};
const summarize = (stats, times) => {
  const deltas = stats.map((s, i) => (i === 0 ? 0 : +(s.mean - stats[i - 1].mean).toFixed(2)));
  const abs = deltas.map(Math.abs);
  const maxDelta = Math.max(...abs);
  const maxDeltaIdx = abs.indexOf(maxDelta);
  let reversals = 0;
  for (let i = 2; i < deltas.length; i++) {
    if (Math.abs(deltas[i]) > 2.5 && Math.abs(deltas[i - 1]) > 2.5 && Math.sign(deltas[i]) !== Math.sign(deltas[i - 1])) reversals++;
  }
  return {
    frames: stats.length,
    timesMs: times,
    means: stats.map((s) => s.mean),
    meanMin: Math.min(...stats.map((s) => s.mean)),
    meanMax: Math.max(...stats.map((s) => s.mean)),
    deltas,
    maxAbsDeltaMean: maxDelta,
    maxDeltaAtMs: times ? times[maxDeltaIdx] : null,
    maxMad: Math.max(...stats.map((s) => s.mad)),
    maxBrightFrac: Math.max(...stats.map((s) => s.brightFrac)),
    maxDarkFrac: Math.max(...stats.map((s) => s.darkFrac)),
    maxRedFrac: Math.max(...stats.map((s) => s.redFrac)),
    maxPurpleFrac: Math.max(...stats.map((s) => s.purpleFrac)),
    signReversalsOver2_5: reversals,
    stats,
  };
};

// In-page canvas sampler + running CSS/Web animation recorder (performance.now clock).
const samplerScript = () => {
  window.__samples = [];
  window.__animLog = [];
  window.__sampling = true;
  window.__t0 = performance.now();
  const canvas = document.getElementById('game');
  const W = 64, H = 48;
  const off = document.createElement('canvas');
  off.width = W; off.height = H;
  const g = off.getContext('2d', { willReadFrequently: true });
  const seenAnim = new Set();
  const tick = () => {
    if (!window.__sampling) return;
    const t = performance.now();
    const rec = { t, state: document.getElementById('app')?.dataset.state || null };
    try {
      g.drawImage(canvas, 0, 0, W, H);
      const d = g.getImageData(0, 0, W, H).data;
      let sum = 0, max = 0, dark = 0, bright = 0, red = 0, purple = 0;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], gg = d[i + 1], b = d[i + 2];
        const lum = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
        sum += lum;
        if (lum > max) max = lum;
        if (lum < 8) dark++;
        if (lum > 235) bright++;
        if (r > 150 && r > gg * 1.5 && r > b * 1.35) red++;
        if (r > 60 && b > 90 && b > gg * 1.35 && r > gg * 1.2) purple++;
      }
      const n = W * H;
      Object.assign(rec, { mean: +(sum / n).toFixed(2), max: +max.toFixed(1), darkFrac: +(dark / n).toFixed(4), brightFrac: +(bright / n).toFixed(4), redFrac: +(red / n).toFixed(4), purpleFrac: +(purple / n).toFixed(4) });
    } catch (e) { rec.err = String(e); }
    try {
      for (const a of document.getAnimations()) {
        if (a.playState !== 'running') continue;
        const name = a.animationName || a.transitionProperty || 'anim';
        const el = a.effect && a.effect.target;
        const key = `${name}|${el?.id || ''}|${String(el?.className || '').slice(0, 30)}`;
        if (!seenAnim.has(key)) { seenAnim.add(key); window.__animLog.push({ t: Math.round(t - window.__t0), name, target: el?.id || String(el?.className || '').slice(0, 40) }); }
      }
    } catch { /* ignore */ }
    window.__samples.push(rec);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};
const stopSampler = () => page.evaluate(() => {
  window.__sampling = false;
  return { t0: window.__t0 || 0, samples: window.__samples || [], anims: window.__animLog || [] };
});
const summarizeCanvas = (res, mode = 'all') => {
  let s = (res.samples || []).filter((x) => !x.err && typeof x.mean === 'number');
  if (!s.length) return { frames: 0 };
  const t0 = res.t0 || s[0].t;
  const transitions = [];
  let last = null;
  for (const x of s) { if (x.state !== last) { transitions.push({ t: Math.round(x.t - t0), state: x.state }); last = x.state; } }
  let windowKind = mode;
  if (mode === 'death') {
    let i = -1;
    for (let k = 1; k < s.length; k++) {
      if (s[k].state !== s[k - 1].state && ['fail', 'clear', 'gameover'].includes(s[k].state)) { i = k; break; }
    }
    if (i >= 0) {
      const dT = s[i].t;
      s = s.filter((x) => x.t >= dT - 3000 && x.t <= dT + 2000);
      windowKind = `death+-3s/2s (state change at t=${Math.round(dT - t0)}ms)`;
    } else windowKind = 'death: no state change found, whole sampler';
  }
  const deltas = s.map((x, i) => (i === 0 ? 0 : +(x.mean - s[i - 1].mean).toFixed(2)));
  const abs = deltas.map(Math.abs);
  let reversals = 0;
  for (let i = 2; i < deltas.length; i++) {
    if (Math.abs(deltas[i]) > 2.5 && Math.abs(deltas[i - 1]) > 2.5 && Math.sign(deltas[i]) !== Math.sign(deltas[i - 1])) reversals++;
  }
  return {
    frames: s.length, window: windowKind, durationMs: Math.round(s[s.length - 1].t - s[0].t),
    meanMin: Math.min(...s.map((x) => x.mean)), meanMax: Math.max(...s.map((x) => x.mean)),
    maxAbsDeltaMean: Math.max(...abs), maxDeltaAtMs: Math.round(s[abs.indexOf(Math.max(...abs))]?.t - t0 ?? 0),
    maxBrightFrac: Math.max(...s.map((x) => x.brightFrac)), maxDarkFrac: Math.max(...s.map((x) => x.darkFrac)),
    maxRedFrac: Math.max(...s.map((x) => x.redFrac)), maxPurpleFrac: Math.max(...s.map((x) => x.purpleFrac)),
    signReversalsOver2_5: reversals, states: [...new Set(s.map((x) => x.state))],
    stateTransitions: transitions,
    topDeltas: s.map((x, i) => ({ t: Math.round(x.t - t0), state: x.state, mean: x.mean, d: deltas[i], bright: x.brightFrac, red: x.redFrac })).filter((x) => Math.abs(x.d) >= 2.5).slice(0, 16),
  };
};

try {
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'menu', { timeout: 15000 });
  await sleep(600);
  report.env = await page.evaluate(() => ({
    mediaReduce: matchMedia('(prefers-reduced-motion: reduce)').matches,
    appReduce: document.getElementById('app')?.dataset.reduceMotion ?? null,
    appCalm: document.getElementById('app')?.dataset.calm ?? null,
    runningAnimationsAtHome: document.getAnimations().filter((a) => a.playState === 'running').length,
    devToolsMeta: document.querySelector('meta[name="neon-build-dev-tools"]')?.content ?? null,
  }));

  // ============ 1. CRATE REVEAL (Reduce Motion ON) ============
  await page.locator('#btn-shop').click();
  await page.waitForSelector('#screen-loot.show', { state: 'visible', timeout: 8000 });
  await sleep(450);
  await page.locator('.shop-tile[data-crate="spaceship"]').click();
  await page.waitForFunction(() => !document.getElementById('shop-sheet')?.hidden, { timeout: 6000 });
  await sleep(350);

  const captureReveal = async (label, forcedSeed) => {
    await page.evaluate(samplerScript);
    if (forcedSeed != null) {
      await page.evaluate((seed) => {
        window.__origGRV = crypto.getRandomValues.bind(crypto);
        crypto.getRandomValues = (arr) => {
          if (Object.prototype.toString.call(arr) === '[object Uint32Array]' && arr.length === 1) { arr[0] = seed; return arr; }
          return window.__origGRV(arr);
        };
      }, forcedSeed);
    }
    const clickAt = Date.now();
    await page.locator('#btn-loot-open-one').click();
    if (forcedSeed != null) await page.evaluate(() => { if (window.__origGRV) crypto.getRandomValues = window.__origGRV; });
    const frames = []; const times = []; const stageLog = [];
    let revealAt = null; let doneAt = null; let lastEvalAt = 0; let overlay = {}; let firstSpin = null;
    for (let i = 0; i < 70; i++) {
      const now = Date.now();
      let snap = null;
      if (now - lastEvalAt > 110) {
        snap = await page.evaluate(() => ({
          spin: !document.getElementById('loot-view-spin')?.hidden,
          reveal: !document.getElementById('loot-view-reveal')?.hidden,
          actions: !document.getElementById('loot-reveal-actions')?.hidden,
          cardClass: document.getElementById('loot-reveal-card')?.className || '',
          stage: document.getElementById('loot-view-reveal')?.dataset.secretStage || null,
          running: document.getAnimations().filter((a) => a.playState === 'running').map((a) => a.animationName || a.transitionProperty || 'anim').slice(0, 8),
        }));
        lastEvalAt = now;
        overlay = snap;
        const tag = { at: now - clickAt, stage: snap.stage, cls: snap.cardClass.replace(/\s+/g, ' ').trim(), actions: snap.actions, running: snap.running };
        const prevTag = stageLog[stageLog.length - 1];
        if (!prevTag || prevTag.stage !== tag.stage || prevTag.actions !== tag.actions || JSON.stringify(prevTag.running) !== JSON.stringify(tag.running)) stageLog.push(tag);
        if (snap.spin && firstSpin === null) firstSpin = now;
        if (snap.reveal && revealAt === null) revealAt = now;
        if (snap.actions && revealAt !== null) { doneAt = now; }
      }
      if (overlay.spin || revealAt !== null) {
        const buf = await page.screenshot({ scale: 'css' });
        times.push(Date.now() - clickAt);
        frames.push(buf);
      }
      if (doneAt) { await sleep(70); const buf = await page.screenshot({ scale: 'css' }); frames.push(buf); times.push(Date.now() - clickAt); break; }
      await sleep(30);
    }
    const canvas = await stopSampler();
    const stats = await analyzeFrames(frames);
    const summary = summarize(stats, times);
    const savedNames = [];
    for (const [idx, suffix] of [[0, 'early'], [Math.floor(frames.length / 2), 'mid'], [frames.length - 1, 'done']]) {
      if (frames[idx]) { shot(`${label}-${suffix}`, frames[idx]); savedNames.push(`${label}-${suffix}`); }
    }
    const post = await page.evaluate(() => {
      const v = document.getElementById('loot-view-reveal'); const card = document.getElementById('loot-reveal-card'); const actions = document.getElementById('loot-reveal-actions');
      const cr = card?.getBoundingClientRect(); const ar = actions?.getBoundingClientRect();
      const cs = card ? getComputedStyle(card) : null; const as = actions ? getComputedStyle(actions) : null;
      return {
        tier: document.getElementById('loot-reveal-tier')?.textContent, name: document.getElementById('loot-reveal-name')?.textContent,
        note: document.getElementById('loot-reveal-note')?.textContent,
        stage: v?.dataset.secretStage || null, viewClass: v?.className || '',
        cardClass: card?.className || '',
        cardAnim: cs?.animationName || null, cardTransition: cs?.transitionDuration || null,
        cardOpacity: cs?.opacity || null, cardTransform: cs?.transform || null,
        actionsAnim: as?.animationName || null, actionsTransition: as?.transitionDuration || null,
        nameAnim: getComputedStyle(document.getElementById('loot-reveal-name')).animationName,
        nameTransition: getComputedStyle(document.getElementById('loot-reveal-name')).transitionDuration,
        actionsBox: ar ? { x: +ar.x.toFixed(1), y: +ar.y.toFixed(1), w: +ar.width.toFixed(1), h: +ar.height.toFixed(1), right: +ar.right.toFixed(1), bottom: +ar.bottom.toFixed(1) } : null,
        cardBox: cr ? { x: +cr.x.toFixed(1), y: +cr.y.toFixed(1), w: +cr.width.toFixed(1), h: +cr.height.toFixed(1) } : null,
        appReduce: document.getElementById('app')?.dataset.reduceMotion,
        runningAnimations: document.getAnimations().filter((a) => a.playState === 'running').length,
        buttons: [...(actions?.querySelectorAll('.btn') || [])].map((b) => { const r = b.getBoundingClientRect(); return { id: b.id, text: (b.innerText || '').replace(/\s+/g, ' ').trim(), w: +r.width.toFixed(1), h: +r.height.toFixed(1), bottom: +r.bottom.toFixed(1) }; }),
      };
    });
    return {
      revealDurationMs: revealAt && doneAt ? doneAt - revealAt : null,
      totalFromClickMs: doneAt ? doneAt - clickAt : null,
      spinMs: firstSpin && revealAt ? revealAt - firstSpin : null,
      ...summary,
      canvas: summarizeCanvas(canvas, 'all'),
      animLog: canvas.anims,
      stageLog,
      post, framesSaved: savedNames,
    };
  };
  report.reveal = await captureReveal('reveal', null);
  await page.locator('#btn-loot-reveal-done').click();
  await sleep(350);
  // Done returns to the loot shop list; open the sheet again for the Secret pull.
  if (await page.evaluate(() => document.getElementById('shop-sheet')?.hidden ?? true)) {
    await page.locator('.shop-tile[data-crate="spaceship"]').click();
    await page.waitForFunction(() => !document.getElementById('shop-sheet')?.hidden, { timeout: 6000 });
    await sleep(320);
  }
  report.revealSecret = await captureReveal('reveal-secret', SECRET_SEED);
  await page.screenshot({ path: shotName('reveal-secret-final'), scale: 'css' }).catch(() => {});
  await page.locator('#btn-loot-reveal-done').click();
  await sleep(300);
  await page.locator('#btn-loot-close').click();
  await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'menu', { timeout: 8000 });
  await sleep(400);

  // ============ 2. LEVEL START (Reduce Motion ON) ============
  {
    await page.evaluate(samplerScript);
    const clickAt = Date.now();
    await page.locator('#btn-home-play').click();
    const frames = []; const times = [];
    let startState = '';
    for (let i = 0; i < 34; i++) {
      const buf = await page.screenshot({ scale: 'css' });
      times.push(Date.now() - clickAt);
      frames.push(buf);
      const st = await page.evaluate(() => ({
        state: document.getElementById('app')?.dataset.state,
        countdownText: document.getElementById('countdown')?.textContent || '',
        countdownClass: document.getElementById('countdown')?.className || '',
        countdownAnim: getComputedStyle(document.getElementById('countdown')).animationName,
        countdownTransform: getComputedStyle(document.getElementById('countdown')).transform,
        bannerText: document.getElementById('campaign-banner')?.textContent?.replace(/\s+/g, ' ').trim().slice(0, 60) || '',
        bannerAnim: getComputedStyle(document.getElementById('campaign-banner')).animationName,
      }));
      if (st.state === 'playing' && !startState) startState = st.state;
      if (i === 1 || i === 3 || i === 6) report.levelStart[`domAt_${i}`] = st;
      if (Date.now() - clickAt > 2300 && st.state === 'playing') break;
      await sleep(15);
    }
    const canvas = await stopSampler();
    const stats = await analyzeFrames(frames);
    const summary = summarize(stats, times);
    for (const [idx, suffix] of [[0, '0'], [Math.min(2, frames.length - 1), 'early'], [Math.floor(frames.length / 2), 'mid'], [frames.length - 1, 'play']]) {
      if (frames[idx]) shot(`levelstart-${suffix}`, frames[idx]);
    }
    report.levelStart = {
      ...report.levelStart,
      startState,
      totalMs: times[times.length - 1],
      ...summary,
      canvas: summarizeCanvas(canvas, 'all'),
      animLog: canvas.anims,
      framesSaved: report.screenshots.filter((s) => /reduce-levelstart/.test(s)),
    };
    // Pause and quit back to Home.
    await page.keyboard.press('Escape');
    await sleep(400);
    let stateNow = await page.evaluate(() => document.getElementById('app')?.dataset.state);
    if (stateNow === 'paused') {
      await page.locator('#btn-menu-pause').click().catch(() => {});
      await sleep(450);
      const confirmVisible = await page.locator('#pause-confirm').isVisible().catch(() => false);
      if (confirmVisible) await page.locator('#btn-pause-confirm-yes').click().catch(() => {});
      await sleep(450);
    }
    stateNow = await page.evaluate(() => document.getElementById('app')?.dataset.state);
    if (stateNow !== 'menu') {
      await page.evaluate(() => { document.getElementById('btn-menu')?.click(); });
      await sleep(400);
      stateNow = await page.evaluate(() => document.getElementById('app')?.dataset.state);
    }
    if (stateNow !== 'menu') {
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'menu', { timeout: 10000 });
      await sleep(400);
    }
    report.levelStart.stateAfterQuit = stateNow;
  }

  // ============ 3. DEATH (Reduce Motion ON) ============
  {
    await page.evaluate(samplerScript);
    const clickAt = Date.now();
    await page.locator('#btn-home-play').click();
    let deathAt = null; let endState = null; let sawPlaying = false;
    const deadline = Date.now() + 65000;
    while (Date.now() < deadline) {
      const st = await page.evaluate(() => document.getElementById('app')?.dataset.state || '');
      if (st === 'playing') sawPlaying = true;
      if (st === 'paused') await page.keyboard.press('Escape');
      if (sawPlaying && ['fail', 'clear', 'gameover'].includes(st)) { deathAt = Date.now(); endState = st; break; }
      await sleep(35);
    }
    const frames = []; const times = [];
    let postAnim0 = [];
    if (deathAt) {
      postAnim0 = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').map((a) => ({ name: a.animationName || a.transitionProperty || 'anim', target: (a.effect?.target?.id || String(a.effect?.target?.className || '')).slice(0, 40) })).slice(0, 12));
      for (let i = 0; i < 24; i++) {
        const buf = await page.screenshot({ scale: 'css' });
        times.push(Date.now() - deathAt);
        frames.push(buf);
        await sleep(25);
      }
    }
    const postDeath = await page.evaluate(() => ({
      state: document.getElementById('app')?.dataset.state,
      failVisible: !!document.querySelector('#screen-fail.show'),
      clearVisible: !!document.querySelector('#screen-clear.show'),
      overVisible: !!document.querySelector('#screen-over.show'),
      runningAnimations: document.getAnimations().filter((a) => a.playState === 'running').map((a) => a.animationName || a.transitionProperty || 'anim').slice(0, 8),
      failCardAnim: (() => { const el = document.querySelector('#screen-fail .card'); return el ? getComputedStyle(el).animationName : null; })(),
      docSW: document.documentElement.scrollWidth, iw: innerWidth,
    }));
    const canvas = await stopSampler();
    let deathStats = { frames: 0 };
    if (frames.length) {
      const stats = await analyzeFrames(frames);
      deathStats = summarize(stats, times);
      for (const [idx, suffix] of [[0, '0'], [Math.min(2, frames.length - 1), 'early'], [Math.floor(frames.length / 2), 'mid'], [frames.length - 1, 'done']]) {
        if (frames[idx]) shot(`death-${suffix}`, frames[idx]);
      }
    }
    report.death = {
      sawPlaying, endState, deathAfterClickMs: deathAt ? deathAt - clickAt : null,
      canvasWholeRun: summarizeCanvas(canvas, 'all'),
      canvasAroundDeath: summarizeCanvas(canvas, 'death'),
      animLog: canvas.anims,
      postAnimAtDeath: postAnim0,
      postDeath,
      postFrames: { ...deathStats, framesSaved: report.screenshots.filter((s) => /reduce-death/.test(s)) },
    };
  }
} catch (e) {
  report.fatal = String(e) + '\n' + (e.stack || '');
  console.log('FATAL', report.fatal);
} finally {
  report.finishedAt = new Date().toISOString();
  const out = path.join(OUT_DIR, `motion-${width}x${height}.json`);
  fs.writeFileSync(out, JSON.stringify(report, null, 2));
  const slim = (o) => o && ({
    dur: o.revealDurationMs ?? null, total: o.totalFromClickMs ?? null, spinMs: o.spinMs ?? null, frames: o.frames, maxDelta: o.maxAbsDeltaMean, maxDeltaAt: o.maxDeltaAtMs, maxMad: o.maxMad,
    maxBright: o.maxBrightFrac, maxDark: o.maxDarkFrac, maxRed: o.maxRedFrac, maxPurple: o.maxPurpleFrac, reversals: o.signReversalsOver2_5,
    canvasFrames: o.canvas?.frames, canvasMaxDelta: o.canvas?.maxAbsDeltaMean, canvasBright: o.canvas?.maxBrightFrac, canvasRed: o.canvas?.maxRedFrac, canvasMaxMean: o.canvas?.meanMax, canvasMinMean: o.canvas?.meanMin,
  });
  const slimC = (c) => c && ({ frames: c.frames, win: c.window, maxDelta: c.maxAbsDeltaMean, maxDeltaAt: c.maxDeltaAtMs, maxRed: c.maxRedFrac, maxBright: c.maxBrightFrac, maxDark: c.maxDarkFrac, maxMean: c.meanMax, minMean: c.meanMin, maxPurple: c.maxPurpleFrac, reversals: c.signReversalsOver2_5, states: c.states, transitions: c.stateTransitions, top: c.topDeltas?.slice(0, 5) });
  const slimPost = (p) => p && ({ tier: p.tier, name: p.name, note: p.note, stage: p.stage, cardClass: p.cardClass, cardAnim: p.cardAnim, cardTrans: p.cardTransition, nameAnim: p.nameAnim, nameTrans: p.nameTransition, cardOpacity: p.cardOpacity, cardTransform: p.cardTransform, actionsAnim: p.actionsAnim, actionsW: p.actionsBox?.w, actX: p.actionsBox?.x, running: p.runningAnimations });
  console.log('MOTION', width + 'x' + height, JSON.stringify({
    env: report.env,
    reveal: slim(report.reveal), revealPost: slimPost(report.reveal.post), revealStages: report.reveal.stageLog?.map((s) => [s.at, s.stage, s.actions, s.running.join('+')]),
    revealSecret: slim(report.revealSecret), revealSecretPost: slimPost(report.revealSecret.post), revealSecretStages: report.revealSecret.stageLog?.map((s) => [s.at, s.stage, s.actions, s.running.join('+')]),
    levelStart: slim(report.levelStart), levelStartCanvas: slimC(report.levelStart.canvas), levelStartDom: report.levelStart.domAt_1,
    death: report.death && {
      sawPlaying: report.death.sawPlaying, end: report.death.endState, deathMs: report.death.deathAfterClickMs,
      whole: slimC(report.death.canvasWholeRun), around: slimC(report.death.canvasAroundDeath),
      post: slim(report.death.postFrames), postDeath: report.death.postDeath,
    },
    errors: report.errors.length, failed: report.failed.length, bad: report.bad.length, fatal: report.fatal || null,
  }));
  console.log('OUT', out);
  if (report.errors.length) console.log('ERRORS', JSON.stringify(report.errors.slice(0, 8)));
  await browser.close().catch(() => {});
}
