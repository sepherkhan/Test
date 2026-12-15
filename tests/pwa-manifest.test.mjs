import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

function pngSize(file) {
  const buf = readFileSync(file);
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${file} is a PNG`);
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

test('PWA manifest is valid and every listed icon exists with the right size', () => {
  const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'));
  assert.equal(manifest.name, 'NEON DODGE');
  assert.equal(manifest.short_name, 'NEON DODGE');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.theme_color, '#03040e');
  assert.equal(manifest.background_color, '#03040e');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 3);

  for (const icon of manifest.icons) {
    assert.equal(icon.type, 'image/png');
    assert.match(icon.sizes, /^\d+x\d+$/);
    const file = path.join('public', icon.src);
    assert.ok(existsSync(file), `${icon.src} exists`);
    const [w, h] = icon.sizes.split('x').map(Number);
    assert.deepEqual(pngSize(file), { width: w, height: h }, `${icon.src} dimensions`);
  }

  const sizes = new Set(manifest.icons.map((icon) => icon.sizes));
  assert.ok(sizes.has('192x192'));
  assert.ok(sizes.has('512x512'));
  assert.ok(sizes.has('1024x1024'), 'reuses the 1024 icon');

  // The 180 Apple touch icon is linked from HTML for iOS home-screen installs.
  assert.ok(existsSync('public/apple-touch-icon.png'));
  assert.deepEqual(pngSize('public/apple-touch-icon.png'), { width: 180, height: 180 });
});

test('index.html links the manifest, theme colour, touch icon and standalone meta', () => {
  const html = readFileSync('index.html', 'utf8');
  assert.match(html, /<meta\s+name="viewport"\s+content="[^"]*viewport-fit=cover/);
  assert.match(html, /<meta name="theme-color" content="#03040e"/);
  assert.match(html, /<meta name="apple-mobile-web-app-capable" content="yes"/);
  assert.match(html, /<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"/);
  assert.match(html, /<link rel="manifest" href="\.\/manifest\.webmanifest"/);
  assert.match(html, /<link rel="apple-touch-icon" sizes="180x180" href="\.\/apple-touch-icon\.png"/);
  assert.match(html, /<link rel="icon" type="image\/png" sizes="192x192" href="\.\/icons\/icon-192\.png"/);
});
