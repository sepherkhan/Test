/** Shared helpers for Pass C QA (read-only live testing). */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '..', '..');
export const OUT_DIR = path.join(HERE, 'runs');
export const SHOT_DIR = path.join(HERE, 'screenshots');
export const TARGET = 'https://neon-dodge-2xp8rz.freebuff.site';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function loadPlaywright() {
  const candidates = ['playwright'];
  const npxRoot = path.join(os.homedir(), '.npm', '_npx');
  try {
    for (const d of fs.readdirSync(npxRoot)) {
      const p = path.join(npxRoot, d, 'node_modules', 'playwright', 'index.mjs');
      if (fs.existsSync(p)) candidates.push(p);
    }
  } catch {}
  const errs = [];
  for (const c of candidates) {
    try {
      const mod = await import(c === 'playwright' ? c : pathToFileURL(c).href);
      const chromium = mod.chromium || mod.default?.chromium;
      if (chromium) return chromium;
    } catch (e) { errs.push(`${c}: ${e.message}`); }
  }
  throw new Error('Could not load Playwright:\n' + errs.join('\n'));
}

export function prepareLibEnv() {
  const env = { ...process.env };
  const libRoot = '/tmp/neon-libs';
  const libDir = path.join(libRoot, 'usr', 'lib', 'x86_64-linux-gnu');
  if (!env.LD_LIBRARY_PATH && fs.existsSync(path.join(libDir, 'libglib-2.0.so.0'))) {
    env.LD_LIBRARY_PATH = [libDir, path.join(libRoot, 'lib', 'x86_64-linux-gnu')].join(':');
  }
  if (!env.FONTCONFIG_FILE && fs.existsSync(path.join(libRoot, 'usr', 'share', 'fonts'))) {
    const conf = path.join(os.tmpdir(), 'neon-fonts-passc.conf');
    const cache = path.join(os.tmpdir(), 'neon-fc-cache-passc');
    try {
      fs.mkdirSync(cache, { recursive: true });
      fs.writeFileSync(conf, `<?xml version="1.0"?>\n<!DOCTYPE fontconfig SYSTEM "fonts.dtd">\n<fontconfig><dir>${libRoot}/usr/share/fonts</dir><cachedir>${cache}</cachedir><include ignore_missing="yes">${libRoot}/etc/fonts/conf.d</include></fontconfig>\n`);
      env.FONTCONFIG_FILE = conf;
    } catch {}
  }
  return env;
}

export async function fetchBuild(target = TARGET) {
  const res = await fetch(target + '/', { cache: 'no-store' });
  const htmlBuf = Buffer.from(await res.arrayBuffer());
  const html = htmlBuf.toString('utf8');
  const refs = [...new Set([...html.matchAll(/assets\/index-[A-Za-z0-9_-]+\.(?:js|css)/g)].map((m) => m[0]))];
  const assets = [];
  for (const ref of refs) {
    const buf = Buffer.from(await (await fetch(target + '/' + ref)).arrayBuffer());
    assets.push({ file: ref, bytes: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex'), isJs: ref.endsWith('.js') });
  }
  return {
    status: res.status, htmlSha256: crypto.createHash('sha256').update(htmlBuf).digest('hex'),
    html, refs, assets,
    jsAsset: assets.find((a) => a.isJs)?.file || null,
    cssAsset: assets.find((a) => !a.isJs)?.file || null,
    offlineTagText: (html.match(/id="board-offline"[^>]*>([^<]*)</) || [])[1]?.trim() || null,
  };
}

// -------- Minimal PNG decoder (8-bit RGB/RGBA, non-interlaced) for screenshot analysis --------
export function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not png');
  let pos = 8, width = 0, height = 0, bitDepth = 0, colorType = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9];
      if (data[12] !== 0) throw new Error('interlaced png unsupported');
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  if (bitDepth !== 8 || (colorType !== 6 && colorType !== 2)) throw new Error(`unsupported png depth=${bitDepth} color=${colorType}`);
  const bpp = colorType === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const out = Buffer.alloc(width * height * bpp);
  let prev = Buffer.alloc(stride);
  let rp = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[rp++];
    const row = Buffer.from(raw.subarray(rp, rp + stride)); rp += stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? row[x - bpp] : 0;
      const b = prev[x];
      const c = x >= bpp ? prev[x - bpp] : 0;
      let v = row[x];
      if (filter === 1) v = (v + a) & 255;
      else if (filter === 2) v = (v + b) & 255;
      else if (filter === 3) v = (v + ((a + b) >> 1)) & 255;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        const pr = pa <= pb && pa <= pc ? a : (pb <= pc ? b : c);
        v = (v + pr) & 255;
      }
      row[x] = v;
    }
    row.copy(out, y * stride);
    prev = row;
  }
  return { width, height, bpp, data: out };
}
export function pngStats(png) {
  const { width, height, bpp, data } = png;
  let sum = 0, sum2 = 0, n = width * height;
  let rSum = 0, gSum = 0, bSum = 0;
  for (let i = 0; i < n; i++) {
    const r = data[i * bpp], g = data[i * bpp + 1], b = data[i * bpp + 2];
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    sum += lum; sum2 += lum * lum;
    rSum += r; gSum += g; bSum += b;
  }
  const mean = sum / n;
  return { width, height, mean, std: Math.sqrt(Math.max(0, sum2 / n - mean * mean)), r: rSum / n, g: gSum / n, b: bSum / n };
}
export function pngDiff(a, b) {
  if (a.width !== b.width || a.height !== b.height) return null;
  const { bpp, data: da } = a, { data: db } = b;
  let diff = 0, n = a.width * a.height;
  for (let i = 0; i < n; i++) {
    diff += Math.abs(da[i * bpp] - db[i * bpp]) + Math.abs(da[i * bpp + 1] - db[i * bpp + 1]) + Math.abs(da[i * bpp + 2] - db[i * bpp + 2]);
  }
  return diff / (n * 3);
}

// Canvas painted check (works for 2d; tries drawImage copy for webgl).
export const CANVAS_PAINTED_FN = `(canvas) => {
  try {
    const w = canvas.width || 0, h = canvas.height || 0;
    if (!w || !h) return { ok: false, reason: 'zero-size', w, h };
    const tmp = document.createElement('canvas'); tmp.width = w; tmp.height = h;
    const ctx = tmp.getContext('2d');
    ctx.drawImage(canvas, 0, 0);
    const d = ctx.getImageData(0, 0, w, h).data;
    let opaque = 0, colored = 0, lumSum = 0, lumSum2 = 0, distinct = new Set();
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i+1], b = d[i+2], a = d[i+3];
      if (a > 24) {
        opaque++;
        if (Math.abs(r-g) > 18 || Math.abs(g-b) > 18 || Math.abs(r-b) > 18) colored++;
        const lum = 0.2126*r + 0.7152*g + 0.0722*b;
        lumSum += lum; lumSum2 += lum*lum;
        if (distinct.size < 4000) distinct.add(((r>>3)<<10)|((g>>3)<<5)|(b>>3));
      }
    }
    const total = w*h;
    const mean = opaque ? lumSum/opaque : 0;
    const std = opaque ? Math.sqrt(Math.max(0, lumSum2/opaque - mean*mean)) : 0;
    return { ok: opaque > total*0.08 && (colored > total*0.02 || distinct.size >= 6), w, h, opaqueRatio: opaque/total, coloredRatio: colored/total, distinct: distinct.size, lumStd: std };
  } catch (e) { return { ok: false, reason: String(e) }; }
}`;

export function makeRecorder() {
  const results = [];
  function record(area, id, name, status, detail, evidence = {}) {
    const rec = { timestamp: new Date().toISOString(), area, id, name, status, detail: detail || '', evidence };
    results.push(rec);
    const extra = detail ? ` — ${String(detail).slice(0, 260)}` : '';
    console.log(`[${status}] ${id}: ${name}${status === 'PASS' ? '' : extra}`);
    return rec;
  }
  return { results, record };
}
