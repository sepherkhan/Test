#!/usr/bin/env node
/**
 * Generate NEON DODGE App Store / PWA PNG assets with no image libraries.
 * Writes a tiny PNG encoder (RGB, no alpha) and draws the orb + hazards art
 * from simple signed-distance shapes.
 *
 * Run: node scripts/generate-icons.mjs
 */

import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');
const APP_ICON_DIR = path.join(ROOT, 'ios/App/App/Assets.xcassets/AppIcon.appiconset');

// ---------------------------------------------------------------------------
// Minimal PNG encoder (8-bit RGB, filter 0)
// ---------------------------------------------------------------------------
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(width, height, rgb) {
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgb.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Tiny drawing helpers (colors 0..255, alpha coverage 0..1)
// ---------------------------------------------------------------------------
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const mix = (a, b, t) => a + (b - a) * t;
const coverage = (sd, px) => clamp(0.5 - sd / px, 0, 1);
const hex = (value) => [(value >> 16) & 255, (value >> 8) & 255, value & 255];

function blend(dst, i, color, alpha) {
  if (alpha <= 0) return;
  dst[i] = Math.round(mix(dst[i], color[0], alpha));
  dst[i + 1] = Math.round(mix(dst[i + 1], color[1], alpha));
  dst[i + 2] = Math.round(mix(dst[i + 2], color[2], alpha));
}

function circleSd(x, y, cx, cy, r) {
  return Math.hypot(x - cx, y - cy) - r;
}

function roundRectSd(x, y, cx, cy, hw, hh, r) {
  const dx = Math.abs(x - cx) - (hw - r);
  const dy = Math.abs(y - cy) - (hh - r);
  const ox = Math.max(dx, 0);
  const oy = Math.max(dy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(dx, dy), 0) - r;
}

function renderImage(width, height, draw) {
  const rgb = Buffer.alloc(width * height * 3);
  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      const [r, g, b] = draw(px + 0.5, py + 0.5, width, height);
      const i = (py * width + px) * 3;
      rgb[i] = clamp(Math.round(r), 0, 255);
      rgb[i + 1] = clamp(Math.round(g), 0, 255);
      rgb[i + 2] = clamp(Math.round(b), 0, 255);
    }
  }
  return rgb;
}

// ---------------------------------------------------------------------------
// Icon art (same layout as favicon.svg, drawn analytically)
// ---------------------------------------------------------------------------
function iconPixel(px, py, width, height) {
  // Work in a 64 x 64 art space.
  const scale = Math.min(width, height) / 64;
  const ox = (width - 64 * scale) / 2;
  const oy = (height - 64 * scale) / 2;
  const x = (px - ox) / scale;
  const y = (py - oy) / scale;
  const unit = 1 / scale;
  const out = [0, 0, 0];

  // Background radial gradient: #13205a centre (32,24) to #04061a edge.
  const bgDist = clamp(Math.hypot(x - 32, (y - 24) * 0.9) / 46, 0, 1);
  const bgTop = hex(0x13205a);
  const bgBottom = hex(0x04061a);
  out[0] = mix(bgTop[0], bgBottom[0], bgDist);
  out[1] = mix(bgTop[1], bgBottom[1], bgDist);
  out[2] = mix(bgTop[2], bgBottom[2], bgDist);

  // Faint neon grid.
  const gridX = Math.abs((((x % 8) + 8) % 8) - 4);
  const gridY = Math.abs((((y % 8) + 8) % 8) - 4);
  if (gridX > 3.9 || gridY > 3.9) {
    const a = (gridX > 3.9 ? clamp((gridX - 3.9) / unit, 0, 1) : 0) + (gridY > 3.9 ? clamp((gridY - 3.9) / unit, 0, 1) : 0);
    blend(out, 0, [0x35, 0x8c, 0xff], clamp(a, 0, 1) * 0.1);
  }

  // Neon trail behind the orb: a short tapered curve, readable at 40 px.
  for (let i = 0; i < 8; i++) {
    const t = i / 7;
    const tx = 13 + (32 - 13) * t;
    const ty = 57 + (41 - 57) * t - Math.sin(t * Math.PI) * 4.5;
    const tr = 1.1 + 3.4 * t;
    const ta = 0.1 + 0.26 * t;
    blend(out, 0, [0x35, 0xf2, 0xff], coverage(circleSd(x, y, tx, ty, tr + 2.2), unit) * ta * 0.35);
    blend(out, 0, [0x67, 0xe8, 0xf9], coverage(circleSd(x, y, tx, ty, tr), unit) * ta);
  }

  // Orb outer glow.
  const glow = coverage(circleSd(x, y, 32, 41, 19), unit);
  blend(out, 0, [0x22, 0xd3, 0xee], glow * 0.18);

  // Red hazard blocks with a soft red halo.
  const blocks = [
    [14, 8, 12, 6, 3],
    [38, 13, 14, 6, 3],
  ];
  for (const [cx, cy, w, h, r] of blocks) {
    const sd = roundRectSd(x, y, cx, cy, w / 2, h / 2, r);
    blend(out, 0, [0xff, 0x2d, 0x55], coverage(sd - 2.2, unit) * 0.2);
    blend(out, 0, [0xff, 0x2d, 0x55], coverage(sd, unit));
  }

  // Gold star pickup.
  blend(out, 0, [0xff, 0xc5, 0x3d], coverage(circleSd(x, y, 49, 32, 4.6), unit) * 0.2);
  blend(out, 0, [0xff, 0xc5, 0x3d], coverage(circleSd(x, y, 49, 32, 3.2), unit));

  // Cyan orb: radial gradient from white highlight to deep blue.
  const orbSd = circleSd(x, y, 32, 41, 11);
  const orbA = coverage(orbSd, unit);
  if (orbA > 0) {
    const orbDist = clamp(Math.hypot((x - 28.5) * 0.95, (y - 36.5) * 0.85) / 14, 0, 1);
    const c0 = hex(0xf0fdff);
    const c1 = hex(0x67e8f9);
    const c2 = hex(0x0ea5e9);
    const c3 = hex(0x1d4ed8);
    let color;
    if (orbDist < 0.4) {
      const t = orbDist / 0.4;
      color = [mix(c0[0], c1[0], t), mix(c0[1], c1[1], t), mix(c0[2], c1[2], t)];
    } else if (orbDist < 0.75) {
      const t = (orbDist - 0.4) / 0.35;
      color = [mix(c1[0], c2[0], t), mix(c1[1], c2[1], t), mix(c1[2], c2[2], t)];
    } else {
      const t = (orbDist - 0.75) / 0.25;
      color = [mix(c2[0], c3[0], t), mix(c2[1], c3[1], t), mix(c2[2], c3[2], t)];
    }
    blend(out, 0, color, orbA);
  }

  // Thin bright ring around the orb.
  const ringSd = Math.abs(circleSd(x, y, 32, 41, 9.2)) - 0.7;
  blend(out, 0, [0xba, 0xe6, 0xfd], coverage(ringSd, unit) * 0.8);

  return out;
}

function splashPixel(px, py, width, height) {
  // Background gradient + faint grid, then the icon art centered at 38% height.
  const out = [0, 0, 0];
  const t = clamp(Math.hypot((px - width / 2) / width, (py - height * 0.5) / height) * 1.4, 0, 1);
  const top = hex(0x13205a);
  const bottom = hex(0x03040e);
  out[0] = mix(top[0], bottom[0], t);
  out[1] = mix(top[1], bottom[1], t);
  out[2] = mix(top[2], bottom[2], t);

  const cell = Math.max(48, Math.round(width / 10));
  const gx = Math.abs(((px % cell) + cell) % cell - cell / 2);
  const gy = Math.abs(((py % cell) + cell) % cell - cell / 2);
  if (gx > cell / 2 - 1.5 || gy > cell / 2 - 1.5) blend(out, 0, [0x35, 0x8c, 0xff], 0.08);

  const size = Math.min(width, height) * 0.42;
  const left = (width - size) / 2;
  const topY = (height - size) / 2;
  const tileSd = roundRectSd(px, py, width / 2, height / 2, size / 2, size / 2, size * 0.22);
  const tileA = coverage(tileSd, 1);
  if (tileA > 0) {
    const [r, g, b] = iconPixel(px - left, py - topY, size, size);
    out[0] = mix(out[0], r, tileA);
    out[1] = mix(out[1], g, tileA);
    out[2] = mix(out[2], b, tileA);
  }
  // Soft glow and a thin edge make the centred icon read as one calm tile.
  blend(out, 0, [0x22, 0xd3, 0xee], coverage(tileSd - size * 0.05, 1) * 0.12);
  blend(out, 0, [0x67, 0xe8, 0xf9], coverage(Math.abs(tileSd) - 1.2, 1) * 0.22);
  return out;
}

function writeIcon(relPath, size) {
  const file = path.join(PUBLIC, relPath);
  mkdirSync(path.dirname(file), { recursive: true });
  const rgb = renderImage(size, size, iconPixel);
  writeFileSync(file, encodePng(size, size, rgb));
  console.log(`wrote ${relPath} (${size}x${size})`);
}

function writeNativeIcon(filename, size) {
  const file = path.join(APP_ICON_DIR, filename);
  mkdirSync(APP_ICON_DIR, { recursive: true });
  const rgb = renderImage(size, size, iconPixel);
  writeFileSync(file, encodePng(size, size, rgb));
  console.log(`wrote AppIcon.appiconset/${filename} (${size}x${size})`);
}

function writeSplash(relPath, width, height) {
  const file = path.join(PUBLIC, relPath);
  mkdirSync(path.dirname(file), { recursive: true });
  const rgb = renderImage(width, height, splashPixel);
  writeFileSync(file, encodePng(width, height, rgb));
  console.log(`wrote ${relPath} (${width}x${height})`);
}

writeIcon('icons/icon-1024.png', 1024);
writeIcon('icons/icon-512.png', 512);
writeIcon('icons/icon-192.png', 192);
writeIcon('icons/icon-180.png', 180);
writeIcon('icons/icon-167.png', 167);
writeIcon('icons/icon-152.png', 152);
writeIcon('icons/icon-120.png', 120);
writeIcon('apple-touch-icon.png', 180);

// iPhone portrait launch images.
writeSplash('splash/apple-splash-750x1334.png', 750, 1334);
writeSplash('splash/apple-splash-828x1792.png', 828, 1792);
writeSplash('splash/apple-splash-1125x2436.png', 1125, 2436);
writeSplash('splash/apple-splash-1170x2532.png', 1170, 2532);
writeSplash('splash/apple-splash-1242x2688.png', 1242, 2688);
writeSplash('splash/apple-splash-1284x2778.png', 1284, 2778);
writeSplash('splash/apple-splash-1290x2796.png', 1290, 2796);

// iPad portrait launch images.
writeSplash('splash/apple-splash-1536x2048.png', 1536, 2048);
writeSplash('splash/apple-splash-1620x2160.png', 1620, 2160);
writeSplash('splash/apple-splash-1640x2360.png', 1640, 2360);
writeSplash('splash/apple-splash-1668x2388.png', 1668, 2388);
writeSplash('splash/apple-splash-2048x2732.png', 2048, 2732);

// Square 2732x2732 launch image for the native Capacitor iOS asset catalog.
writeSplash('splash/apple-splash-2732x2732.png', 2732, 2732);

// Native iOS AppIcon set: every iPhone and iPad slot plus the 1024 px marketing icon.
writeNativeIcon('AppIcon-20.png', 20);
writeNativeIcon('AppIcon-29.png', 29);
writeNativeIcon('AppIcon-40.png', 40);
writeNativeIcon('AppIcon-58.png', 58);
writeNativeIcon('AppIcon-60.png', 60);
writeNativeIcon('AppIcon-76.png', 76);
writeNativeIcon('AppIcon-80.png', 80);
writeNativeIcon('AppIcon-87.png', 87);
writeNativeIcon('AppIcon-120.png', 120);
writeNativeIcon('AppIcon-152.png', 152);
writeNativeIcon('AppIcon-167.png', 167);
writeNativeIcon('AppIcon-180.png', 180);
writeNativeIcon('AppIcon-512@2x.png', 1024);
