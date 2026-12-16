/** Session, logging, animation and perf helpers for Pass C QA. */
import fs from 'node:fs';
import path from 'node:path';
import { TARGET, sleep, decodePng, pngStats, pngDiff } from './lib.mjs';

export const VIEWPORTS = {
  tablet: { width: 1024, height: 768, isMobile: false, hasTouch: true },
  phone: { width: 343, height: 720, isMobile: true, hasTouch: true },
};

export function attachLogs(page, bucket) {
  const logs = bucket || { consoleErrors: [], pageErrors: [], failedRequests: [], badResponses: [], apiRequests: [], liveWrites: [] };
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    if (/favicon/i.test(t)) return;
    logs.consoleErrors.push(t.slice(0, 400));
  });
  page.on('pageerror', (e) => logs.pageErrors.push(String(e.message || e).slice(0, 400)));
  page.on('requestfailed', (r) => {
    const f = r.failure()?.errorText || '';
    if (/ERR_ABORTED|NS_BINDING_ABORTED/i.test(f)) return;
    logs.failedRequests.push({ url: r.url(), method: r.method(), error: f });
  });
  page.on('response', (r) => {
    if (r.status() >= 400 && !/favicon/i.test(r.url())) logs.badResponses.push({ url: r.url(), status: r.status() });
  });
  page.on('request', (req) => {
    const u = req.url();
    if (/\/api\//.test(u)) {
      const rec = { method: req.method(), url: u, body: (req.postData() || '').slice(0, 300) };
      logs.apiRequests.push(rec);
      if (req.method() !== 'GET') logs.liveWrites.push(rec);
    }
  });
  return logs;
}

export async function mockApi(context, state) {
  await context.route('**/api/**', async (route) => {
    const req = route.request();
    const u = req.url();
    if (/\/api\/scores/.test(u) && req.method() === 'GET') {
      if (state && typeof state.onScoresGet === 'function') return state.onScoresGet(route);
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, rows: [], total: 0, serverTime: Date.now() }) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, rows: [], total: 0, match: null, searching: true, serverTime: Date.now() }) });
  });
}

export async function createContext(browser, vpName, opts = {}) {
  const vp = typeof vpName === 'string' ? VIEWPORTS[vpName] : vpName;
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, hasTouch: !!vp.hasTouch, deviceScaleFactor: 1, isMobile: !!vp.isMobile });
  if (opts.mockApi !== false) await mockApi(context, opts.apiState);
  if (opts.initScript) await context.addInitScript(opts.initScript);
  return context;
}

export async function newPage(context, logs) {
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  if (logs) attachLogs(page, logs);
  return page;
}

export async function gotoMenu(page, target = TARGET) {
  await page.goto(target + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45000 });
  await waitMenu(page);
}
export async function waitMenu(page) {
  await page.waitForSelector('#app', { timeout: 15000 });
  await page.waitForFunction(() => document.getElementById('app')?.dataset.state === 'menu', { timeout: 15000 });
  await sleep(150);
}
export async function readSave(page) {
  return page.evaluate(() => { try { return JSON.parse(localStorage.getItem('neonDodge.save') || '{}'); } catch { return {}; } });
}
export async function writeSave(page, save) {
  await page.evaluate((s) => { localStorage.setItem('neonDodge.save', JSON.stringify(s)); localStorage.setItem('neonDodge.best', String(s.best ?? 0)); }, save);
}
export async function patchSave(page, patch, reload = true) {
  const save = await readSave(page);
  const now = Date.now();
  Object.assign(save, patch, { updatedAt: now });
  await writeSave(page, save);
  if (reload) { await page.reload({ waitUntil: 'domcontentloaded' }); await waitMenu(page); }
  return save;
}
export async function debugState(page) {
  return page.evaluate(() => { try { return window.__neonDodge?.debugState?.() || null; } catch (e) { return { error: String(e) }; } });
}

// FPS via rAF for a fixed window (runs inside page, blocking JS timers not included).
export async function measureFps(page, durationMs = 2500) {
  return page.evaluate((ms) => new Promise((resolve) => {
    const stamps = [];
    const t0 = performance.now();
    function tick(t) {
      stamps.push(t);
      if (t - t0 < ms) requestAnimationFrame(tick);
      else {
        const deltas = [];
        for (let i = 1; i < stamps.length; i++) deltas.push(stamps[i] - stamps[i - 1]);
        const elapsed = (stamps[stamps.length - 1] - stamps[0]) / 1000;
        const sorted = deltas.slice().sort((a, b) => a - b);
        const mean = deltas.reduce((a, b) => a + b, 0) / Math.max(1, deltas.length);
        const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] || 0;
        const worst = sorted[sorted.length - 1] || 0;
        const longFrames = deltas.filter((d) => d > 33.4).length;
        resolve({
          frames: stamps.length, elapsedMs: Math.round(elapsed * 1000), fps: +(stamps.length / elapsed).toFixed(1),
          meanFrameMs: +mean.toFixed(2), p95FrameMs: +p95.toFixed(2), worstFrameMs: +worst.toFixed(2), longFrames,
          deltas: deltas.map((d) => +d.toFixed(1)),
        });
      }
    }
    requestAnimationFrame(tick);
  }), durationMs);
}

// Start an FPS sampler in the background (non-blocking) and return a stop function via window hook.
export async function startFpsSampler(page) {
  await page.evaluate(() => {
    window.__qaFps = { stamps: [], active: true, raf: 0 };
    const s = window.__qaFps;
    function tick(t) {
      if (!s.active) return;
      s.stamps.push(t);
      s.raf = requestAnimationFrame(tick);
    }
    s.raf = requestAnimationFrame(tick);
  });
}
export async function stopFpsSampler(page) {
  return page.evaluate(() => {
    const s = window.__qaFps;
    if (!s) return null;
    s.active = false; cancelAnimationFrame(s.raf);
    const st = s.stamps;
    const deltas = [];
    for (let i = 1; i < st.length; i++) deltas.push(+(st[i] - st[i - 1]).toFixed(1));
    const elapsed = st.length > 1 ? (st[st.length - 1] - st[0]) / 1000 : 0;
    const sorted = deltas.slice().sort((a, b) => a - b);
    return {
      frames: st.length, elapsedMs: Math.round(elapsed * 1000), fps: elapsed > 0 ? +(st.length / elapsed).toFixed(1) : 0,
      meanFrameMs: deltas.length ? +(deltas.reduce((a, b) => a + b, 0) / deltas.length).toFixed(2) : 0,
      p95FrameMs: sorted.length ? sorted[Math.floor(sorted.length * 0.95)] : 0,
      worstFrameMs: sorted.length ? sorted[sorted.length - 1] : 0,
      longFrames: deltas.filter((d) => d > 33.4).length,
      deltas,
    };
  });
}

// Count currently running animations: CSS animations, transitions, WAAPI.
export async function animationReport(page) {
  return page.evaluate(() => {
    const all = [];
    try {
      for (const a of document.getAnimations()) {
        const tgt = a.effect?.target;
        const cs = tgt ? getComputedStyle(tgt) : null;
        const r = tgt?.getBoundingClientRect?.();
        const visible = tgt && (!tgt.closest('[hidden]')) && cs && cs.display !== 'none' && cs.visibility !== 'hidden' && r && r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
        if (!visible) continue;
        all.push({
          cls: tgt ? (typeof tgt.className === 'string' ? tgt.className : '') : '',
          id: tgt?.id || '',
          tag: tgt?.tagName || '',
          animationName: cs?.animationName || '',
          playState: a.playState,
          iterations: a.effect?.getTiming?.()?.iterations ?? null,
          duration: a.effect?.getTiming?.()?.duration ?? null,
          isTile: !!tgt?.closest?.('.collection-tile, [data-skin]'),
        });
      }
    } catch {}
    const animEls = [...document.querySelectorAll('*')].filter((el) => {
      if (el.closest('[hidden]')) return false;
      const cs = getComputedStyle(el);
      if (!cs.animationName || cs.animationName === 'none') return false;
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
    });
    const tileAnimated = animEls.filter((el) => el.closest('.collection-tile, [data-skin]'));
    return {
      running: all.length,
      runningWithInfinite: all.filter((a) => a.iterations === Infinity || a.iterations === null || a.iterations === 'Infinity').length,
      animatedEls: animEls.length,
      animatedTiles: tileAnimated.length,
      details: all.slice(0, 30),
    };
  });
}

// Burst screenshots and return stats + frame diffs (for strobing check).
export async function screenshotBurst(page, shots = 12, intervalMs = 70) {
  const frames = [];
  for (let i = 0; i < shots; i++) {
    const buf = await page.screenshot({ type: 'png' });
    const png = decodePng(buf);
    frames.push({ t: Date.now(), png, stats: pngStats(png) });
    if (i < shots - 1) await sleep(intervalMs);
  }
  const diffs = [];
  for (let i = 1; i < frames.length; i++) diffs.push(+pngDiff(frames[i - 1].png, frames[i].png).toFixed(2));
  const means = frames.map((f) => +f.stats.mean.toFixed(2));
  const dts = [];
  for (let i = 1; i < frames.length; i++) dts.push(frames[i].t - frames[i - 1].t);
  // Strobe heuristic: alternating large full-screen luminance swings (brightness jumps up then down repeatedly).
  let reversals = 0, bigSwings = 0;
  for (let i = 2; i < means.length; i++) {
    const d1 = means[i - 1] - means[i - 2], d2 = means[i] - means[i - 1];
    if (Math.sign(d1) !== Math.sign(d2) && Math.abs(d1) > 6 && Math.abs(d2) > 6) { reversals++; }
    if (Math.abs(d2) > 12) bigSwings++;
  }
  return { count: frames.length, means, diffs, dts, reversals, bigSwings, stats: frames.map((f) => ({ t: f.t, mean: +f.stats.mean.toFixed(2), std: +f.stats.std.toFixed(2), r: +f.stats.r.toFixed(1), g: +f.stats.g.toFixed(1), b: +f.stats.b.toFixed(1) })) };
}

export function saveScreenshot(page, file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  return page.screenshot({ path: file });
}
