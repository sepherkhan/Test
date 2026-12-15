/**
 * Build-time service worker generator for NEON DODGE.
 *
 * The built site is a single versioned cache:
 * - `PRECACHE` is the exact list of files in `dist/` (everything except `sw.js`).
 * - `VERSION` is a SHA-256 hash of that file list and file contents, so any
 *   changed HTML, JS, CSS, icon or manifest produces a new cache name.
 * - `sw.js` itself is generated after the files are written, so tests can check
 *   that the cached list matches the build.
 */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SW_FILENAME = 'sw.js';
export const SW_TEMPLATE_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../src/pwa/service-worker.template.js',
);

/** Every file under outDir except sw.js, sorted as POSIX relative paths. */
export function listPrecacheFiles(outDir) {
  const files = [];
  const walk = (dir, prefix) => {
    for (const entry of readdirSync(dir)) {
      if (entry === '.DS_Store') continue;
      const full = path.join(dir, entry);
      const rel = prefix ? `${prefix}/${entry}` : entry;
      const info = statSync(full);
      if (info.isDirectory()) walk(full, rel);
      else if (rel !== SW_FILENAME) files.push(rel);
    }
  };
  if (!existsSync(outDir)) return files;
  walk(outDir, '');
  return files.sort();
}

/** Deterministic version of the precache contents; changes with any file change. */
export function computeSwVersion(outDir, files = listPrecacheFiles(outDir)) {
  const hash = createHash('sha256');
  hash.update('neon-dodge-precache-v1\n');
  for (const file of files) {
    hash.update(file);
    hash.update('\0');
    hash.update(readFileSync(path.join(outDir, file)));
    hash.update('\0');
  }
  return hash.digest('hex').slice(0, 16);
}

export function renderServiceWorker({ version, precache }) {
  const template = readFileSync(SW_TEMPLATE_PATH, 'utf8');
  return template
    .replace('__NEON_DODGE_SW_VERSION__', version)
    .replace('__NEON_DODGE_SW_PRECACHE__', JSON.stringify(precache, null, 2));
}

/** Write outDir/sw.js from the files currently in outDir. */
export function writeServiceWorker(outDir) {
  const files = listPrecacheFiles(outDir);
  const version = computeSwVersion(outDir, files);
  writeFileSync(path.join(outDir, SW_FILENAME), renderServiceWorker({ version, precache: files }));
  return { version, files };
}

/** Vite build plugin: runs after `dist/` and public files are written. */
export function pwaOfflinePlugin() {
  let root = process.cwd();
  let outDir = 'dist';
  return {
    name: 'neon-dodge-pwa-offline',
    apply: 'build',
    configResolved(config) {
      root = config.root;
      outDir = config.build.outDir;
    },
    closeBundle() {
      const target = path.isAbsolute(outDir) ? outDir : path.resolve(root, outDir);
      writeServiceWorker(target);
    },
  };
}
