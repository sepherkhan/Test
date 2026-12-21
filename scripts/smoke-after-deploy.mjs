#!/usr/bin/env node
/**
 * NEON DODGE smoke test after any deploy.
 *
 * Checks the live site (or a local test Worker) and prints PASS or FAIL per row:
 *   - / loads
 *   - /api/scores?period=all answers with a board JSON
 *   - /support.html loads (redirects are followed)
 *   - sw.js VERSION matches the local build (dist/sw.js, or --version)
 *   - every help page under help/ loads
 *   - privacy, support, terms and legal pages show no "{{" token
 *
 * Usage (one command, from the repo root after `npm run build`):
 *   node scripts/smoke-after-deploy.mjs
 *   node scripts/smoke-after-deploy.mjs --url http://127.0.0.1:8796
 *   node scripts/smoke-after-deploy.mjs --expect "/help/faq.html=some new text"
 *
 * Options:
 *   --url <base>            Site URL (default: SMOKE_URL or https://neon-dodge-2xp8rz.freebuff.site)
 *   --dir <dist>            Local build folder for sw.js VERSION and the help list (default: dist)
 *   --version <id>          Expected shell VERSION when dist/sw.js is not available
 *   --expect <path=text>    Extra row: path returns 200 and contains this text (repeatable)
 *   --timeout <ms>          Per-request timeout (default: 15000)
 *
 * Exit code 0 only when every row passes. Read-only: no scores or reports are posted.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_URL = 'https://neon-dodge-2xp8rz.freebuff.site';
const LEGAL_PAGES = [
  'privacy.html',
  'support.html',
  'terms.html',
  'legal/privacy.html',
  'legal/privacy.zh.html',
  'legal/terms.html',
  'legal/terms.zh.html',
];

function parseArgs(argv) {
  const opts = {
    url: process.env.SMOKE_URL || DEFAULT_URL,
    dir: path.join(ROOT, 'dist'),
    version: '',
    expectedText: [],
    timeout: 15000,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      const v = argv[++i];
      if (!v) throw new Error(`${arg} needs a value.`);
      return v;
    };
    if (arg === '--url') opts.url = next();
    else if (arg === '--dir') opts.dir = path.resolve(next());
    else if (arg === '--version') opts.version = next();
    else if (arg === '--timeout') opts.timeout = Number(next());
    else if (arg === '--expect') opts.expectedText.push(next());
    else if (arg === '--help' || arg === '-h') {
      console.log('Usage: node scripts/smoke-after-deploy.mjs [--url <base>] [--dir <dist>] [--version <id>] [--expect "<path>=<text>"]');
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  opts.url = opts.url.replace(/\/+$/, '');
  if (!Number.isFinite(opts.timeout) || opts.timeout < 1000) throw new Error('--timeout must be at least 1000 ms.');
  return opts;
}

function readLocalVersion(dir) {
  const swFile = path.join(dir, 'sw.js');
  if (!fs.existsSync(swFile)) return { file: swFile, version: '' };
  const raw = fs.readFileSync(swFile, 'utf8');
  const match = raw.match(/^const VERSION = '([^']+)'/m);
  return { file: swFile, version: match ? match[1] : '' };
}

function localHelpPaths(dir) {
  const helpDir = path.join(dir, 'help');
  if (!fs.existsSync(helpDir)) return [];
  const out = [];
  const walk = (folder, prefix) => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(folder, entry.name);
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(full, rel);
      else if (entry.isFile() && entry.name.endsWith('.html')) out.push(`help/${rel}`);
    }
  };
  walk(helpDir, '');
  return out;
}

function helpPathsFromHtml(html, basePath) {
  const out = [];
  for (const match of html.matchAll(/href=["']([^"'#?]+\.html)(?:[?#][^"']*)?["']/gi)) {
    const href = match[1];
    if (/^(?:https?:)?\/\//i.test(href)) continue;
    const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(basePath), href));
    if (resolved.startsWith('help/') && !out.includes(resolved)) out.push(resolved);
  }
  return out;
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let index = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const current = index++;
      if (current >= items.length) return;
      results[current] = await fn(items[current], current);
    }
  });
  await Promise.all(workers);
  return results;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const base = opts.url;
  const rows = [];
  const add = (ok, name, detail) => {
    rows.push({ ok: Boolean(ok), name, detail: detail || '' });
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` (${detail})` : ''}`);
  };

  async function get(pathname, timeout = opts.timeout) {
    const url = `${base}${pathname.startsWith('/') ? pathname : `/${pathname}`}`;
    const res = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(timeout),
      headers: { 'cache-control': 'no-cache', 'user-agent': 'neon-dodge-smoke-after-deploy/1.0' },
    });
    const text = await res.text();
    return { status: res.status, url: res.url, contentType: res.headers.get('content-type') || '', text };
  }

  const localVersion = opts.version ? { file: '(from --version)', version: opts.version } : readLocalVersion(opts.dir);
  let remoteVersion = '';
  console.log(`NEON DODGE smoke-after-deploy — ${base} (expected build ${localVersion.version || 'unknown'})`);
  console.log('');

  // 1. / loads
  try {
    const res = await get('/');
    const ok = res.status === 200 && /text\/html/i.test(res.contentType) && res.text.includes('id="app"') && /NEON DODGE/i.test(res.text);
    add(ok, '/ loads', ok ? `HTTP ${res.status}` : `HTTP ${res.status}, html=${/text\/html/i.test(res.contentType)}, app=${res.text.includes('id="app"')}`);
  } catch (err) {
    add(false, '/ loads', String(err?.message || err));
  }

  // 2. /api/scores?period=all answers
  try {
    const res = await get('/api/scores?period=all');
    let json = null;
    try {
      json = JSON.parse(res.text);
    } catch {}
    const ok = res.status === 200 && json && Array.isArray(json.rows) && typeof json.total === 'number';
    add(
      ok,
      '/api/scores?period=all answers',
      ok ? `HTTP 200, rows=${json.rows.length}, total=${json.total}` : `HTTP ${res.status}, body=${res.text.slice(0, 100).replace(/\s+/g, ' ')}`,
    );
  } catch (err) {
    add(false, '/api/scores?period=all answers', String(err?.message || err));
  }

  // 3. /support.html loads (307 to /support is followed and OK)
  try {
    const res = await get('/support.html');
    const finalPath = new URL(res.url).pathname;
    const ok = res.status === 200 && /text\/html/i.test(res.contentType) && /support|支持/i.test(res.text);
    add(ok, '/support.html loads', ok ? `HTTP ${res.status}, final ${finalPath}` : `HTTP ${res.status}, final ${finalPath}`);
  } catch (err) {
    add(false, '/support.html loads', String(err?.message || err));
  }

  // 4. sw.js VERSION matches the build
  try {
    const res = await get('/sw.js');
    const match = res.text.match(/^const VERSION = '([^']+)'/m);
    remoteVersion = match ? match[1] : '';
    if (!localVersion.version) {
      add(false, 'sw.js VERSION matches the build', `no local VERSION in ${localVersion.file}; run npm run build or pass --version`);
    } else if (res.status !== 200 || !remoteVersion) {
      add(false, 'sw.js VERSION matches the build', `HTTP ${res.status}, live VERSION=${remoteVersion || 'missing'}`);
    } else {
      add(remoteVersion === localVersion.version, 'sw.js VERSION matches the build', remoteVersion === localVersion.version ? remoteVersion : `live ${remoteVersion}, build ${localVersion.version}`);
    }
  } catch (err) {
    add(false, 'sw.js VERSION matches the build', String(err?.message || err));
  }

  // 5. Help pages load (all pages under dist/help; fallback: links on the help home pages)
  try {
    let helpPaths = localHelpPaths(opts.dir);
    if (helpPaths.length === 0) {
      const index = await get('/help/index.html');
      const zhIndex = await get('/help/zh/index.html').catch(() => null);
      const found = new Set(['help/index.html']);
      for (const p of helpPathsFromHtml(index.text, 'help/index.html')) found.add(p);
      if (zhIndex) for (const p of helpPathsFromHtml(zhIndex.text, 'help/zh/index.html')) found.add(p);
      helpPaths = Array.from(found).sort();
    }
    const failures = [];
    const results = await mapLimit(helpPaths, 6, async (rel) => {
      try {
        const res = await get(`/${rel}`);
        const ok = res.status === 200 && /text\/html/i.test(res.contentType) && res.text.includes('<html');
        if (!ok) failures.push(`${rel}: HTTP ${res.status}`);
        return ok;
      } catch (err) {
        failures.push(`${rel}: ${String(err?.message || err)}`);
        return false;
      }
    });
    const passed = results.filter(Boolean).length;
    const ok = helpPaths.length > 0 && passed === helpPaths.length;
    add(ok, 'help pages load', ok ? `${passed}/${helpPaths.length} pages` : `${passed}/${helpPaths.length} pages; ${failures.slice(0, 5).join('; ')}`);
  } catch (err) {
    add(false, 'help pages load', String(err?.message || err));
  }

  // 6. Legal pages show no "{{" token
  for (const rel of LEGAL_PAGES) {
    try {
      const res = await get(`/${rel}`);
      const hasToken = res.text.includes('{{');
      const ok = res.status === 200 && !hasToken;
      add(ok, `${rel} has no {{ token`, ok ? `HTTP ${res.status}` : hasToken ? `HTTP ${res.status}, found "{{"` : `HTTP ${res.status}`);
    } catch (err) {
      add(false, `${rel} has no {{ token`, String(err?.message || err));
    }
  }

  // Optional --expect rows for a hotfix check.
  for (const spec of opts.expectedText) {
    const eq = spec.indexOf('=');
    if (eq <= 0) {
      add(false, `expected text ${spec}`, 'use --expect "/path=text"');
      continue;
    }
    const target = spec.slice(0, eq);
    const needle = spec.slice(eq + 1);
    try {
      const res = await get(target.startsWith('/') ? target : `/${target}`);
      const ok = res.status === 200 && res.text.includes(needle);
      add(ok, `expected text on ${target}`, ok ? `HTTP ${res.status}, found text` : `HTTP ${res.status}, text ${res.text.includes(needle) ? 'found' : 'NOT found'}`);
    } catch (err) {
      add(false, `expected text on ${target}`, String(err?.message || err));
    }
  }

  const failed = rows.filter((r) => !r.ok).length;
  console.log('');
  console.log(failed === 0 ? `RESULT: PASS (${rows.length}/${rows.length} rows)` : `RESULT: FAIL (${failed} failed of ${rows.length} rows)`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(`RESULT: FAIL (${String(err?.message || err)})`);
  process.exit(1);
});
