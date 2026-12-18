import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'vite';
import { pwaOfflinePlugin, writeServiceWorker, SW_FILENAME } from '../scripts/pwa-offline.mjs';

async function listFiles(dir, prefix = '') {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...(await listFiles(path.join(dir, entry.name), rel)));
    else out.push(rel);
  }
  return out.sort();
}

test('service worker precaches exactly the build files and changes version with content', async () => {
  const outDir = await mkdtemp(path.join(tmpdir(), 'neon-dodge-pwa-'));
  try {
    await build({
      configFile: false,
      root: process.cwd(),
      base: './',
      publicDir: path.resolve('public'),
      logLevel: 'silent',
      plugins: [pwaOfflinePlugin()],
      build: {
        outDir,
        emptyOutDir: true,
        target: 'es2020',
        sourcemap: false,
      },
    });

    const files = await listFiles(outDir);
    assert.ok(files.includes(SW_FILENAME), 'dist/sw.js is generated');
    assert.ok(files.includes('.vite/manifest.json'), 'build.manifest writes dist/.vite/manifest.json');
    assert.ok(files.includes('index.html'));
    const sw = await readFile(path.join(outDir, SW_FILENAME), 'utf8');

    const precacheMatch = sw.match(/const PRECACHE = (\[[\s\S]*?\]);/);
    assert.ok(precacheMatch, 'sw.js has a PRECACHE array');
    const precache = JSON.parse(precacheMatch[1]);
    const expected = files.filter(
      (file) => file !== SW_FILENAME && !file.startsWith('splash/') && !file.startsWith('.vite/'),
    );

    assert.deepEqual(precache, expected, 'cache list matches every built file except sw.js and launch images');
    assert.ok(files.some((file) => file.startsWith('splash/')), 'iOS launch images are built');
    assert.ok(precache.every((file) => !file.startsWith('splash/')), 'iOS launch images stay out of the web precache');
    assert.ok(precache.every((file) => !file.startsWith('.vite/')), 'the build manifest itself is not cached');
    assert.ok(precache.every((file) => !/(^|\/)api(\/|$)/.test(file)), 'no API path enters the precache');
    assert.ok(precache.includes('fixtures/golden.json'), 'the golden fixture is precached');
    for (const file of precache) {
      const info = await stat(path.join(outDir, file));
      assert.ok(info.isFile());
    }
    assert.ok(precache.includes('index.html'));
    assert.ok(precache.some((file) => file.endsWith('.js') && file.startsWith('assets/')));
    assert.ok(precache.some((file) => file.endsWith('.css') && file.startsWith('assets/')));
    assert.ok(precache.includes('icons/icon-1024.png'));
    assert.ok(precache.includes('apple-touch-icon.png'));
    assert.ok(precache.includes('manifest.webmanifest'));
    assert.ok(precache.includes('privacy.html'), 'privacy.html is in the precache list');
    assert.ok(precache.includes('terms.html'), 'terms.html is in the precache list');

    const version1 = sw.match(/const VERSION = '([0-9a-f]+)';/)?.[1];
    assert.ok(version1 && version1.length >= 8, 'sw.js has a content version');

    // The cache version changed from the old v1 seed even if file contents are identical.
    const oldHash = createHash('sha256');
    oldHash.update('neon-dodge-precache-v1\n');
    for (const file of precache) {
      oldHash.update(file);
      oldHash.update('\0');
      oldHash.update(await readFile(path.join(outDir, file)));
      oldHash.update('\0');
    }
    assert.notEqual(version1, oldHash.digest('hex').slice(0, 16), 'SW cache version is bumped');
    assert.match(sw, /nd-shell-\$\{VERSION\}/);
    assert.match(sw, /const CACHE_NAME = `nd-shell-\$\{VERSION\}`;/);
    assert.match(sw, /cache\.addAll\(/);
    assert.match(sw, /self\.skipWaiting\(\)/);
    assert.match(sw, /SKIP_WAITING/);
    assert.match(sw, /self\.clients\.claim\(\)/);
    assert.match(sw, /NEON_DODGE_UPDATE_WAITING/);
    assert.match(sw, /matchAll\(/);
    assert.match(sw, /key !== CACHE_NAME/);
    const builtScripts = await Promise.all(
      precache.filter((file) => file.endsWith('.js')).map((file) => readFile(path.join(outDir, file), 'utf8')),
    );
    assert.ok(
      builtScripts.some((script) => script.includes(version1)),
      'the Vite build embeds the same build id that sw.js writes',
    );
    const fetchHandler = sw.slice(sw.indexOf("self.addEventListener('fetch'"));
    assert.match(fetchHandler, /url\.pathname === '\/api' \|\| url\.pathname\.startsWith\('\/api\/'\)/);
    assert.ok(
      fetchHandler.indexOf("url.pathname.startsWith('/api/')") <
        fetchHandler.indexOf('event.respondWith('),
      'the /api bypass runs before any fetch response is served',
    );
    assert.doesNotMatch(sw, /cache\.put\(/, 'nothing is cached at runtime, only the build list');

    // Changing any precached file changes the cache version on the next build.
    const cssFile = precache.find((file) => file.endsWith('.css'));
    const cssPath = path.join(outDir, cssFile);
    await writeFile(cssPath, `${await readFile(cssPath, 'utf8')}\n/* version bump test */\n`);
    const { version: version2, files: files2 } = writeServiceWorker(outDir);
    assert.notEqual(version2, version1, 'cache version changes when a built file changes');
    assert.deepEqual(files2, precache, 'file list is unchanged by a content edit');

    const sw2 = await readFile(path.join(outDir, SW_FILENAME), 'utf8');
    assert.match(sw2, new RegExp(`const VERSION = '${version2}';`));
    assert.match(sw2, /nd-shell-/);
  } finally {
    await rm(outDir, { recursive: true, force: true });
  }
});
