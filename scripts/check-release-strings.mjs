#!/usr/bin/env node
/**
 * Release string check.
 *
 * Fails if a release build still contains the debug handle, the DEV panel,
 * cheat code strings or an unfilled legal/help placeholder. With no arguments
 * it first runs the app release build (`npm run build:app`, which sets
 * VITE_DEV_TOOLS=0) and scans `dist/`.
 *
 * Usage:
 *   npm run release:check
 *   node scripts/check-release-strings.mjs
 *   node scripts/check-release-strings.mjs --dir dist
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const FORBIDDEN = [
  '__neonDodge',
  'dev-panel',
  'dev-cheat',
  'UNLOCKALL',
  'ALLSKINS',
  'STARS25',
  'RESETPROGRESS',
  'SPARKS<number>',
  'SPARKS5000',
  'CHEAT_DEFS',
  '{{CONTACT_EMAIL}}',
  '{{GOVERNING_LAW}}',
  '[support email]',
];

const PLACEHOLDER_TOKENS = new Set(['{{CONTACT_EMAIL}}', '{{GOVERNING_LAW}}', '[support email]']);

function parseArgs(argv) {
  let dir = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--dir') {
      dir = argv[++i];
      if (!dir) throw new Error('--dir needs a directory path.');
    } else if (arg.startsWith('--dir=')) {
      dir = arg.slice('--dir='.length);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return { dir };
}

function listFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full));
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function scanDir(dir) {
  const hits = [];
  const files = listFiles(dir);
  for (const file of files) {
    const buf = readFileSync(file);
    for (const token of FORBIDDEN) {
      if (buf.includes(Buffer.from(token))) {
        hits.push({ file: path.relative(ROOT, file), token });
      }
    }
  }
  return { files: files.length, hits };
}

const { dir } = parseArgs(process.argv.slice(2));
let targetDir;

if (dir) {
  targetDir = path.resolve(process.cwd(), dir);
} else {
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const build = spawnSync(npm, ['run', 'build:app'], {
    cwd: ROOT,
    stdio: 'inherit',
    env: { ...process.env, VITE_DEV_TOOLS: '0' },
    shell: process.platform === 'win32',
  });
  if (build.error) throw build.error;
  if (build.status !== 0) {
    console.error(`RELEASE STRING CHECK FAILED: build:app exited with status ${build.status}.`);
    process.exit(build.status ?? 1);
  }
  targetDir = path.join(ROOT, 'dist');
}

if (!existsSync(targetDir) || !statSync(targetDir).isDirectory()) {
  console.error(`RELEASE STRING CHECK FAILED: build output directory not found: ${targetDir}`);
  process.exit(1);
}

function readBuildDevToolsFlag(dir) {
  const index = path.join(dir, 'index.html');
  if (!existsSync(index)) return null;
  const html = readFileSync(index, 'utf8');
  const match = html.match(/<meta\s+name="neon-build-dev-tools"\s+content="(on|off)">/);
  return match ? match[1] : null;
}

const devToolsFlag = readBuildDevToolsFlag(targetDir);
if (devToolsFlag === 'on') {
  console.error(
    `RELEASE STRING CHECK FAILED: ${path.relative(ROOT, targetDir) || targetDir} was built with DEV tools ON. ` +
      'Build the release with "npm run build" (VITE_DEV_TOOLS=0) or "npm run build:app", then rerun.',
  );
  process.exit(1);
}

const { files, hits } = scanDir(targetDir);
if (hits.length > 0) {
  console.error(`RELEASE STRING CHECK FAILED: ${hits.length} forbidden string match(es) in ${path.relative(ROOT, targetDir) || targetDir}:`);
  for (const hit of hits) {
    const hint = PLACEHOLDER_TOKENS.has(hit.token) ? ' (unfilled placeholder)' : '';
    console.error(`  - ${hit.file}: ${hit.token}${hint}`);
  }
  if (hits.some((hit) => PLACEHOLDER_TOKENS.has(hit.token))) {
    console.error(
      '  Fill CONTACT_EMAIL and GOVERNING_LAW in legal-tokens.json, and remove any [support email] text, then rerun.',
    );
  }
  process.exit(1);
}

console.log(
  `RELEASE STRING CHECK PASSED: scanned ${files} files in ${path.relative(ROOT, targetDir) || targetDir}; DEV tools OFF; no __neonDodge, DEV panel, cheat strings or unfilled placeholders.`,
);
