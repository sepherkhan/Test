/**
 * Build-time service worker generator for NEON DODGE.
 *
 * The built site has one versioned shell cache (`nd-shell-<buildHash>`):
 * - `PRECACHE` comes from the Vite manifest (`dist/.vite/manifest.json`):
 *   index.html, hashed JS/CSS, fonts, icons and the golden fixture. No API paths,
 *   user data, source maps or iOS launch images (`splash/`) enter the cache.
 * - `VERSION` is the build hash (or a content hash when regenerating sw.js
 *   directly in tests), so a new build alone bumps the cache name.
 * - `sw.js` itself is written after the files are written, so tests can check
 *   that the cached list matches the build.
 */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SW_FILENAME = 'sw.js';
export const CACHE_PREFIX = 'nd-shell-';
export const MANIFEST_RELATIVE_PATH = '.vite/manifest.json';
export const SW_TEMPLATE_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../src/pwa/service-worker.template.js',
);
/** Legal pages must always be in the precache list. */
export const REQUIRED_PRECACHE_FILES = ['privacy.html', 'terms.html'];
/** iOS-only launch images stay in dist but never enter the web precache. */
export const EXCLUDED_PRECACHE_PREFIXES = ['splash/', '.vite/'];
/** Bumped to v4: manifest precache, nd-shell cache name, update handshake. */
export const SW_CACHE_SEED = 'neon-dodge-shell-v4\n';

/** Files/directories whose contents determine the build id written to the app and sw.js. */
const BUILD_INPUT_DIRS = ['src', 'public', 'hosting'];
const BUILD_INPUT_FILES = [
  'index.html',
  'package.json',
  'vite.config.ts',
  'tsconfig.json',
  'legal-tokens.json',
  'scripts/legal-tokens.mjs',
  'scripts/pwa-offline.mjs',
];

/** Static public files that belong to the shell (besides manifest assets). */
const STATIC_SHELL_FILES = new Set(['index.html', 'manifest.webmanifest', 'privacy.html', 'terms.html', 'support.html']);
const STATIC_SHELL_PREFIXES = ['legal/', 'help/'];

const FONT_RE = /\.(?:woff2?|ttf|otf|eot)$/i;
const ICON_RE = /^(?:icons\/|apple-touch-icon|favicon|icon-)/i;
const GOLDEN_RE = /(?:^|\/)(?:golden|fixtures?)(?:[^/]*)(?:\/|\.|$)/i;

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

/** Read the Vite build manifest, or null when it is absent/unreadable. */
export function readBuildManifest(outDir) {
  try {
    const raw = readFileSync(path.join(outDir, MANIFEST_RELATIVE_PATH), 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Collect the emitted asset paths listed in the Vite manifest. */
export function manifestFiles(outDir) {
  const manifest = readBuildManifest(outDir);
  const files = new Set();
  if (!manifest) return files;
  const add = (value) => {
    if (typeof value !== 'string' || !value) return;
    const rel = value.replace(/^\.?\//, '').split('?')[0];
    if (!rel || rel.includes('..')) return;
    if (rel === SW_FILENAME || rel === MANIFEST_RELATIVE_PATH) return;
    if (existsSync(path.join(outDir, rel)) && statSync(path.join(outDir, rel)).isFile()) files.add(rel);
  };
  for (const entry of Object.values(manifest)) {
    if (!entry || typeof entry !== 'object') continue;
    add(entry.file);
    if (Array.isArray(entry.css)) entry.css.forEach(add);
    if (Array.isArray(entry.assets)) entry.assets.forEach(add);
  }
  return files;
}

export function isFontFile(rel) {
  return FONT_RE.test(rel);
}

export function isIconFile(rel) {
  return ICON_RE.test(rel);
}

export function isGoldenFixtureFile(rel) {
  return GOLDEN_RE.test(rel);
}

/** True for shell-owned static files and hashed assets, false for API/user paths. */
export function isPrecacheCandidate(rel, manifestSet = new Set()) {
  if (!rel || rel === SW_FILENAME) return false;
  if (EXCLUDED_PRECACHE_PREFIXES.some((skip) => rel.startsWith(skip))) return false;
  if (/(^|\/)\.vite(\/|$)/.test(rel)) return false;
  if (/(^|\/)api(\/|$)/i.test(rel)) return false;
  if (rel.endsWith('.map')) return false;
  if (manifestSet.has(rel)) return true;
  if (STATIC_SHELL_FILES.has(rel) || STATIC_SHELL_PREFIXES.some((prefix) => rel.startsWith(prefix))) return true;
  if (isFontFile(rel) || isIconFile(rel) || isGoldenFixtureFile(rel)) return true;
  return false;
}

/** Add required legal pages to a file list, sorted and deduplicated. */
export function withRequiredPrecache(files) {
  return Array.from(new Set([...files, ...REQUIRED_PRECACHE_FILES])).sort();
}

/** Precache list built from the Vite manifest plus shell fonts/icons/golden fixture. */
export function listPrecacheFiles(outDir) {
  const files = [];
  const manifest = manifestFiles(outDir);
  const manifestHasAssets = manifest.size > 0;
  const walk = (dir, prefix) => {
    for (const entry of readdirSync(dir)) {
      if (entry === '.DS_Store') continue;
      const full = path.join(dir, entry);
      const rel = prefix ? `${prefix}/${entry}` : entry;
      const info = statSync(full);
      if (info.isDirectory()) walk(full, rel);
      else if (isPrecacheCandidate(rel, manifest)) files.push(rel);
    }
  };
  if (!existsSync(outDir)) return files;
  walk(outDir, '');
  // If the manifest was not written (for example an older/custom build), keep
  // hashed JS/CSS under assets so the shell stays playable offline.
  if (!manifestHasAssets) {
    const addAssets = (dir, prefix) => {
      for (const entry of readdirSync(dir)) {
        const full = path.join(dir, entry);
        const rel = prefix ? `${prefix}/${entry}` : entry;
        const info = statSync(full);
        if (info.isDirectory()) addAssets(full, rel);
        else if (/^assets\/.+\.(?:js|css)$/i.test(rel) && !files.includes(rel)) files.push(rel);
      }
    };
    const assetsDir = path.join(outDir, 'assets');
    if (existsSync(assetsDir)) addAssets(assetsDir, 'assets');
  }
  return Array.from(new Set(files)).sort();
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
      return {
        build: { manifest: true },
        define: { __NEON_BUILD_ID__: JSON.stringify(buildId) },
      };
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
