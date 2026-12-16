/**
 * Build-time service worker generator for NEON DODGE.
 *
 * The built site is a single versioned cache:
 * - `PRECACHE` is every file in `dist/` except `sw.js` and the iOS launch
 *   images under `splash/`, plus the required legal pages privacy.html and
 *   terms.html. iOS fetches launch images itself, so the web game does not
 *   precache them.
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
/** Legal pages must always be in the precache list. */
export const REQUIRED_PRECACHE_FILES = ['privacy.html', 'terms.html'];
/** iOS-only launch images stay in dist but never enter the web precache. */
export const EXCLUDED_PRECACHE_PREFIXES = ['splash/'];
/** Bumped to v3: the worker announces waiting updates with a build id. */
export const SW_CACHE_SEED = 'neon-dodge-precache-v3\n';

/** Files/directories whose contents determine the build id written to the app and sw.js. */
const BUILD_INPUT_DIRS = ['src', 'public'];
const BUILD_INPUT_FILES = [
  'index.html',
  'package.json',
  'vite.config.ts',
  'tsconfig.json',
  'scripts/pwa-offline.mjs',
];

function listBuildInputFiles(root) {
  const files = [];
  const walk = (dir, prefix) => {
    for (const entry of readdirSync(dir)) {
      if (entry === '.DS_Store') continue;
      const full = path.join(dir, entry);
      const rel = prefix ? `${prefix}/${entry}` : entry;
      const info = statSync(full);
      if (info.isDirectory()) walk(full, rel);
      else files.push(rel);
    }
  };
  for (const dir of BUILD_INPUT_DIRS) {
    const full = path.join(root, dir);
    if (existsSync(full)) walk(full, dir);
  }
  for (const entry of readdirSync(root)) {
    if (entry.startsWith('.env') && statSync(path.join(root, entry)).isFile()) files.push(entry);
  }
  for (const file of BUILD_INPUT_FILES) {
    if (existsSync(path.join(root, file))) files.push(file);
  }
  return files.sort();
}

/** Deterministic build id printed in Settings and used as the SW cache version. */
export function computeBuildId(root = process.cwd(), mode = 'production') {
  const hash = createHash('sha256');
  hash.update(SW_CACHE_SEED);
  hash.update(`mode:${mode}\0`);
  for (const file of listBuildInputFiles(root)) {
    hash.update(file);
    hash.update('\0');
    hash.update(readFileSync(path.join(root, file)));
    hash.update('\0');
  }
  return hash.digest('hex').slice(0, 16);
}

/** Add required legal pages to a file list, sorted and deduplicated. */
export function withRequiredPrecache(files) {
  return Array.from(new Set([...files, ...REQUIRED_PRECACHE_FILES])).sort();
}

/** Every file under outDir except sw.js and launch images, sorted as POSIX relative paths. */
export function listPrecacheFiles(outDir) {
  const files = [];
  const walk = (dir, prefix) => {
    for (const entry of readdirSync(dir)) {
      if (entry === '.DS_Store') continue;
      const full = path.join(dir, entry);
      const rel = prefix ? `${prefix}/${entry}` : entry;
      const info = statSync(full);
      if (info.isDirectory()) walk(full, rel);
      else if (rel !== SW_FILENAME && !EXCLUDED_PRECACHE_PREFIXES.some((skip) => rel.startsWith(skip))) files.push(rel);
    }
  };
  if (!existsSync(outDir)) return files;
  walk(outDir, '');
  return files.sort();
}

/** Deterministic version of the precache contents; changes with any file change. */
export function computeSwVersion(outDir, files = listPrecacheFiles(outDir)) {
  const hash = createHash('sha256');
  hash.update(SW_CACHE_SEED);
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
  const files = withRequiredPrecache(precache);
  return template
    .replace('__NEON_DODGE_SW_VERSION__', version)
    .replace('__NEON_DODGE_SW_PRECACHE__', JSON.stringify(files, null, 2));
}

/** Write outDir/sw.js from the files currently in outDir. */
export function writeServiceWorker(outDir, options = {}) {
  const files = withRequiredPrecache(listPrecacheFiles(outDir));
  const version = options.version ?? computeSwVersion(outDir, files);
  writeFileSync(path.join(outDir, SW_FILENAME), renderServiceWorker({ version, precache: files }));
  return { version, files };
}

/** Vite build plugin: injects the build id and writes sw.js after `dist/` is complete. */
export function pwaOfflinePlugin() {
  let root = process.cwd();
  let outDir = 'dist';
  let command = 'build';
  let buildId = '';
  return {
    name: 'neon-dodge-pwa-offline',
    config(config, env) {
      root = config.root ? path.resolve(config.root) : process.cwd();
      buildId = computeBuildId(root, env?.mode ?? 'production');
      return { define: { __NEON_BUILD_ID__: JSON.stringify(buildId) } };
    },
    configResolved(config) {
      root = config.root;
      outDir = config.build.outDir;
      command = config.command;
      if (!buildId) buildId = computeBuildId(root, config.mode);
    },
    closeBundle() {
      if (command !== 'build') return;
      const target = path.isAbsolute(outDir) ? outDir : path.resolve(root, outDir);
      writeServiceWorker(target, { version: buildId });
    },
  };
}
