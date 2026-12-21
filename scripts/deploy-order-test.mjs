#!/usr/bin/env node
/**
 * Prove the 1.0.1 deploy order on a fresh local D1 (Wrangler dev, no mocks).
 *
 * 1. Apply migrations/0001..0010 one at a time in filename order.
 * 2. Rerun each migration on the existing schema and record what happens
 *    (which files are one-time only and whether data is lost).
 * 3. Start the Worker, then use the real HTTP paths: run ticket, score,
 *    board read, room create/join, report, and rate-limit counter rows.
 * 4. Check 0011: rooms exist after Worker ensureSchema without 0011, and
 *    applying 0011 afterwards is a no-op.
 *
 * Writes qa/deploy-order/transcript.json.
 * Run from the repo root: node scripts/deploy-order-test.mjs
 */

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TMP_DIR = join(ROOT, '.tmp-deploy-order');
const CONFIG_REL = '.tmp-deploy-order/wrangler.toml';
const STATE_REL = '.tmp-deploy-order/state';
const TRANSCRIPT_PATH = join(ROOT, 'qa', 'deploy-order', 'transcript.json');
const NPX = process.platform === 'win32' ? 'npx.cmd' : 'npx';

const transcript = {
  startedAt: new Date().toISOString(),
  repoRoot: ROOT,
  wrangler: null,
  migrations: [],
  reruns: [],
  seeds: [],
  schemaQueries: [],
  requests: [],
  checks: [],
  error: null,
};
const checks = transcript.checks;
const requests = transcript.requests;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const utc8Day = (ms) => new Date(ms + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
const stripAnsi = (s) => String(s).replace(/\u001b\[[0-9;]*m/g, '');

let baseUrl = '';
let child = null;
let devLog = '';
let seq = 0;
const fresh = (path) => {
  seq += 1;
  return `${path}${path.includes('?') ? '&' : '?'}cb=${Date.now()}-${seq}`;
};

function check(name, ok, detail = '') {
  const passed = Boolean(ok);
  checks.push({ name, ok: passed, detail: passed ? '' : String(detail) });
  console.log(`  ${passed ? 'PASS' : 'FAIL'} ${name}${passed || !detail ? '' : ` :: ${detail}`}`);
  return passed;
}

function expectStatus(label, res, status) {
  return check(`${label} returns HTTP ${status}`, res.status === status, `HTTP ${res.status} ${res.text}`);
}

function runWrangler(args, timeout = 90_000) {
  return spawnSync(NPX, ['--yes', 'wrangler', ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout,
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
  });
}

function d1Exec(sql, label) {
  const res = runWrangler([
    'd1',
    'execute',
    'DB',
    '--local',
    '--config',
    CONFIG_REL,
    '--persist-to',
    STATE_REL,
    '--command',
    sql,
  ]);
  transcript.schemaQueries.push({
    label,
    sql,
    exitCode: res.status,
    output: stripAnsi(`${res.stdout}\n${res.stderr}`).trim(),
  });
  if (res.status !== 0) {
    throw new Error(`d1 execute failed (${label}): ${res.stderr || res.stdout}`);
  }
  return res;
}

function d1Query(sql) {
  const res = runWrangler([
    'd1',
    'execute',
    'DB',
    '--local',
    '--config',
    CONFIG_REL,
    '--persist-to',
    STATE_REL,
    '--command',
    sql,
  ]);
  if (res.status !== 0) {
    throw new Error(`d1 query failed: ${res.stderr || res.stdout}`);
  }
  const out = res.stdout;
  const start = out.indexOf('[');
  const end = out.lastIndexOf(']');
  if (start < 0 || end < start) throw new Error(`d1 query returned no JSON: ${out}`);
  const parsed = JSON.parse(out.slice(start, end + 1));
  return parsed[parsed.length - 1]?.results ?? [];
}

function d1Value(sql, column = 'n') {
  const rows = d1Query(sql);
  return rows[0] ? rows[0][column] : null;
}

function seed(reason, sql) {
  transcript.seeds.push({ at: new Date().toISOString(), reason, sql });
  d1Exec(sql, reason);
}

async function api(label, method, path, opts = {}) {
  const headers = {};
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  if (opts.ip) headers['cf-connecting-ip'] = opts.ip;
  const bodyText =
    opts.body === undefined ? undefined : typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body);
  let res;
  for (let attempt = 1; ; attempt++) {
    try {
      res = await fetch(`${baseUrl}${path}`, { method, headers, body: bodyText });
      break;
    } catch (error) {
      if (attempt >= 3) throw error;
      await sleep(400);
    }
  }
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* Non-JSON response. */
  }
  requests.push({
    seq: requests.length + 1,
    label,
    method,
    path,
    ip: opts.ip ?? null,
    requestBody: opts.body ?? null,
    status: res.status,
    responseHeaders: {
      'content-type': res.headers.get('content-type'),
      'retry-after': res.headers.get('retry-after'),
    },
    responseBody: text,
  });
  const preview = text.length > 220 ? `${text.slice(0, 220)}...` : text;
  console.log(`  ${label}: ${method} ${path} -> HTTP ${res.status} ${preview}`);
  return { status: res.status, text, json, headers: res.headers };
}

async function getFreePort() {
  return new Promise((resolvePort, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolvePort(port));
    });
  });
}

function stopDevServer() {
  if (!child) return;
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    try {
      child.kill('SIGTERM');
    } catch {
      /* Already stopped. */
    }
  }
  child = null;
}

function applyMigration(file, bucket, label) {
  const res = runWrangler([
    'd1',
    'execute',
    'DB',
    '--local',
    '--file',
    `migrations/${file}`,
    '--config',
    CONFIG_REL,
    '--persist-to',
    STATE_REL,
  ]);
  const output = stripAnsi(`${res.stdout}\n${res.stderr}`).trim();
  const record = {
    at: new Date().toISOString(),
    file,
    label,
    exitCode: res.status,
    output,
  };
  bucket.push(record);
  return record;
}

async function runMigrations() {
  console.log('[1] Apply migrations 0001..0010 on a fresh local D1, one at a time');
  const allFiles = readdirSync(join(ROOT, 'migrations'))
    .filter((name) => /^\d{4}_.*\.sql$/.test(name))
    .sort();
  const ordered = allFiles.filter((name) => /^00(0[1-9]|10)_/.test(name));
  check(
    'migrations 0001..0010 exist in filename order',
    ordered.length === 10 &&
      ordered.every((name, i) => name.startsWith(`00${String(i + 1).padStart(2, '0')}_`)),
    JSON.stringify(allFiles),
  );
  for (const file of ordered) {
    const record = applyMigration(file, transcript.migrations, 'fresh apply');
    check(`fresh apply ${file} exits 0`, record.exitCode === 0, record.output);
  }

  const tables = d1Query("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").map(
    (r) => r.name,
  );
  transcript.schemaQueries.push({ label: 'tables after 0010', tables });
  const expectedTables = [
    'duel_uses',
    'leaderboard_hidden_names',
    'leaderboard_reports',
    'matches',
    'queue',
    'rate_limit_counters',
    'rate_limits',
    'report_rate_limits',
    'reports',
    'results',
    'runs',
    'scores',
  ];
  check(
    'all tables expected from 0001..0010 exist',
    expectedTables.every((t) => tables.includes(t)),
    JSON.stringify(tables),
  );
  check(
    'rooms table does NOT exist after 0001..0010 (0011 or Worker ensureSchema adds it)',
    !tables.includes('rooms'),
    JSON.stringify(tables),
  );
  const scoreCols = d1Query('PRAGMA table_info(scores)').map((r) => r.name);
  check(
    'scores has verified, run_id and steady columns after chain',
    ['verified', 'run_id', 'steady'].every((c) => scoreCols.includes(c)),
    JSON.stringify(scoreCols),
  );
  const roomColCheck = runWrangler([
    'd1',
    'execute',
    'DB',
    '--local',
    '--config',
    CONFIG_REL,
    '--persist-to',
    STATE_REL,
    '--command',
    'SELECT COUNT(*) AS n FROM rooms',
  ]);
  transcript.schemaQueries.push({
    label: 'rooms query after 0010 only',
    exitCode: roomColCheck.status,
    output: stripAnsi(`${roomColCheck.stdout}\n${roomColCheck.stderr}`).trim(),
  });
  check(
    'SQL query on rooms after 0010 only fails with no such table',
    roomColCheck.status !== 0 && /no such table: rooms/i.test(`${roomColCheck.stdout}\n${roomColCheck.stderr}`),
    stripAnsi(`${roomColCheck.stdout}\n${roomColCheck.stderr}`).trim(),
  );
}

async function runReruns() {
  console.log('\n[2] Rerun each migration on the existing schema');
  seed(
    'seed rows before migration rerun test',
    "INSERT INTO scores (name, score, mode, created_at, day, verified, steady) VALUES ('KEEP', 123, 'infinite', 1, '2026-01-01', 1, 0), ('QATMPKEEP', 50, 'infinite', 2, '2026-01-01', 1, 0)",
  );
  const idempotent = [
    '0001_scores.sql',
    '0002_quick.sql',
    '0003_reports.sql',
    '0005_ugc_names.sql',
    '0007_duel_uses.sql',
    '0008_rate_limit.sql',
    '0009_moderation_hide.sql',
    '0010_rate_limit_counters.sql',
  ];
  for (const file of idempotent) {
    const record = applyMigration(file, transcript.reruns, 'rerun');
    check(`rerun ${file} exits 0 (idempotent)`, record.exitCode === 0, record.output);
    const keep = d1Value("SELECT COUNT(*) AS n FROM scores WHERE name = 'KEEP'");
    check(`KEEP row still exists after rerun ${file}`, keep === 1, `count=${keep}`);
  }
  const before = d1Query(
    "SELECT name FROM scores WHERE name IN ('KEEP','QATMPKEEP') ORDER BY name",
  ).map((r) => r.name);
  check('rows before dangerous reruns are KEEP and QATMPKEEP', before.join(',') === 'KEEP,QATMPKEEP', before.join(','));

  for (const file of ['0004_run_tickets.sql', '0006_steady.sql']) {
    const record = applyMigration(file, transcript.reruns, 'rerun');
    const expectedError = file.startsWith('0004')
      ? /duplicate column name:\s*verified/i
      : /duplicate column name:\s*steady/i;
    check(`rerun ${file} exits non-zero`, record.exitCode !== 0, `exit=${record.exitCode} output=${record.output}`);
    check(`rerun ${file} reports duplicate column`, expectedError.test(record.output), record.output);
    const after = d1Query(
      "SELECT name FROM scores WHERE name IN ('KEEP','QATMPKEEP') ORDER BY name",
    ).map((r) => r.name);
    const recordRows = {
      file,
      before: before.join(','),
      after: after.join(','),
      qatmpKept: after.includes('QATMPKEEP'),
      keepKept: after.includes('KEEP'),
    };
    record.rowsBefore = before.join(',');
    record.rowsAfter = after.join(',');
    transcript.reruns.push({ file, rowCheck: recordRows });
    check(`KEEP row survives failed rerun ${file}`, after.includes('KEEP'), JSON.stringify(recordRows));
  }

  // Remove the rerun test rows so the API test starts with an empty leaderboard.
  seed(
    'clean rerun test rows before API test',
    "DELETE FROM scores WHERE name IN ('KEEP','QATMPKEEP')",
  );
  check('scores table is empty before API test', d1Value('SELECT COUNT(*) AS n FROM scores') === 0, 'not empty');
}

async function startWorker() {
  console.log('\n[3] Start Worker and test normal API paths');
  transcript.wrangler = (() => {
    const v = runWrangler(['--version']);
    return v.status === 0 ? stripAnsi(v.stdout || v.stderr).trim().split('\n').pop() : 'unknown';
  })();
  console.log(`  Wrangler: ${transcript.wrangler}`);

  const port = await getFreePort();
  baseUrl = `http://127.0.0.1:${port}`;
  const args = [
    '--yes',
    'wrangler',
    'dev',
    '--config',
    CONFIG_REL,
    '--port',
    String(port),
    '--ip',
    '127.0.0.1',
    '--local',
    '--persist-to',
    STATE_REL,
    '--show-interactive-dev-session=false',
  ];
  child = spawn(NPX, args, {
    cwd: ROOT,
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });
  child.stdout.on('data', (d) => (devLog += d.toString()));
  child.stderr.on('data', (d) => (devLog += d.toString()));
  let ready = false;
  for (let i = 0; i < 90; i++) {
    if (child.exitCode !== null) {
      throw new Error(`wrangler dev exited early (${child.exitCode}): ${devLog.slice(-2000)}`);
    }
    try {
      const res = await fetch(`${baseUrl}/api/scores?period=all&probe=1`);
      await res.text();
      if (res.status === 200) {
        ready = true;
        break;
      }
    } catch {
      /* Server not up yet. */
    }
    await sleep(500);
  }
  if (!ready) throw new Error(`wrangler dev did not become ready: ${devLog.slice(-2000)}`);
}

async function runApiFlow() {
  const board0 = await api('fresh board before writes', 'GET', fresh('/api/scores?period=all'));
  expectStatus('fresh board before writes', board0, 200);
  check(
    'fresh board is empty',
    board0.json?.total === 0 && Array.isArray(board0.json?.rows) && board0.json.rows.length === 0,
    board0.text,
  );

  // Worker ensureSchema must have created rooms with the 0011 presence columns.
  const roomTables = d1Query("SELECT name FROM sqlite_master WHERE type='table' AND name='rooms'").map((r) => r.name);
  check('Worker ensureSchema created rooms without applying 0011', roomTables.join(',') === 'rooms', roomTables.join(','));
  const rooms = d1Query('PRAGMA table_info(rooms)').map((r) => r.name);
  check(
    'rooms has last_seen, owner_last_seen, guest_last_seen after Worker first request',
    ['last_seen', 'owner_last_seen', 'guest_last_seen'].every((c) => rooms.includes(c)),
    JSON.stringify(rooms),
  );

  const ipRun = '203.0.113.10';
  const ipScore = '203.0.113.11';
  const ipOwner = '203.0.113.12';
  const ipGuest = '203.0.113.13';
  const ipReport = '203.0.113.14';

  const runStart = await api('create run ticket', 'POST', '/api/runs/start', {
    body: { name: 'ORDER1' },
    ip: ipRun,
  });
  expectStatus('create run ticket', runStart, 200);
  check(
    'run ticket response has runId, id, seed, simVersion',
    runStart.json?.ok === true &&
      typeof runStart.json.runId === 'string' &&
      runStart.json.runId.startsWith('run_') &&
      runStart.json.id === runStart.json.runId &&
      Number.isInteger(runStart.json.seed) &&
      runStart.json.simVersion === 1,
    runStart.text,
  );
  const runRow = d1Query(
    "SELECT id, name, seed, sim_version, used FROM runs ORDER BY started_at DESC LIMIT 1",
  )[0];
  check(
    'runs row inserted by API has used=0',
    runRow && runRow.name === 'ORDER1' && Number(runRow.used) === 0 && Number(runRow.sim_version) === 1,
    JSON.stringify(runRow),
  );
  const runLimit = d1Query("SELECT key, count FROM rate_limit_counters WHERE key = 'run:" + ipRun + "'")[0];
  check(
    'rate_limit_counters row inserted for run path',
    runLimit && runLimit.key === `run:${ipRun}` && Number(runLimit.count) === 1,
    JSON.stringify(runLimit),
  );

  const submit = await api('submit score via run ticket', 'POST', '/api/scores', {
    body: {
      name: 'ORDER1',
      score: 250,
      mode: 'infinite',
      durationMs: 0,
      runId: runStart.json.runId,
      seed: runStart.json.seed,
      simVersion: runStart.json.simVersion,
    },
    ip: ipScore,
  });
  expectStatus('submit score via run ticket', submit, 200);
  check(
    'score response is ok, rank 1, best 250, total 1',
    submit.json?.ok === true &&
      submit.json.rank === 1 &&
      submit.json.best === 250 &&
      submit.json.total === 1 &&
      submit.json.rows?.length === 1 &&
      submit.json.rows[0].name === 'ORDER1' &&
      submit.json.rows[0].score === 250,
    submit.text,
  );
  const scoreRow = d1Query('SELECT name, score, verified, run_id FROM scores ORDER BY id DESC LIMIT 1')[0];
  check(
    'scores row inserted verified=1 with run_id',
    scoreRow && scoreRow.name === 'ORDER1' && Number(scoreRow.score) === 250 &&
      Number(scoreRow.verified) === 1 && scoreRow.run_id === runStart.json.runId,
    JSON.stringify(scoreRow),
  );
  const usedRow = d1Query("SELECT used FROM runs WHERE id = '" + runStart.json.runId + "'")[0];
  check('runs row consumed (used=1) after score', Number(usedRow?.used) === 1, JSON.stringify(usedRow));
  const scoreLimit = d1Query("SELECT key, count FROM rate_limit_counters WHERE key = 'score:" + ipScore + "'")[0];
  check(
    'rate_limit_counters row inserted for score path',
    scoreLimit && scoreLimit.key === `score:${ipScore}` && Number(scoreLimit.count) === 1,
    JSON.stringify(scoreLimit),
  );

  const board = await api('GET scores all after insert', 'GET', fresh('/api/scores?period=all'));
  expectStatus('GET scores all after insert', board, 200);
  check(
    'GET /api/scores?period=all shows the inserted score',
    board.json?.total === 1 &&
      board.json.rows?.length === 1 &&
      board.json.rows[0].name === 'ORDER1' &&
      board.json.rows[0].score === 250 &&
      board.json.rows[0].rank === 1,
    board.text,
  );

  const ownerId = 'a'.repeat(32);
  const guestId = 'b'.repeat(32);
  const roomCreate = await api('room create', 'POST', '/api/rooms/create', {
    body: { playerId: ownerId, name: 'OWNER1' },
    ip: ipOwner,
  });
  expectStatus('room create', roomCreate, 200);
  const code = roomCreate.json?.room?.code;
  check(
    'room create returns ok true with room code and 30-minute expiry',
    roomCreate.json?.ok === true &&
      typeof code === 'string' &&
      /^[A-Z0-9]{4}$/.test(code) &&
      Number(roomCreate.json.room.expiresAt) - Number(roomCreate.json.room.createdAt) === 1_800_000,
    roomCreate.text,
  );
  const roomJoin = await api('room join', 'POST', '/api/rooms/join', {
    body: { playerId: guestId, name: 'GUEST1', code },
    ip: ipGuest,
  });
  expectStatus('room join', roomJoin, 200);
  check(
    'room join returns ok true with guest seated',
    roomJoin.json?.ok === true && roomJoin.json.room?.guestName === 'GUEST1',
    roomJoin.text,
  );
  const roomRow = d1Query('SELECT code, owner_id, guest_id, last_seen, owner_last_seen, guest_last_seen FROM rooms')[0];
  check(
    'rooms row inserted with both seats and presence columns filled',
    roomRow &&
      roomRow.code === code &&
      roomRow.owner_id === ownerId &&
      roomRow.guest_id === guestId &&
      Number(roomRow.last_seen) > 0 &&
      Number(roomRow.owner_last_seen) > 0 &&
      Number(roomRow.guest_last_seen) > 0,
    JSON.stringify(roomRow),
  );
  const roomCreateLimit = d1Query("SELECT count FROM rate_limit_counters WHERE key = 'room_create:" + ipOwner + "'")[0];
  const roomJoinLimit = d1Query("SELECT count FROM rate_limit_counters WHERE key = 'room_join:" + ipGuest + "'")[0];
  check(
    'rate_limit_counters rows inserted for room_create and room_join',
    Number(roomCreateLimit?.count) === 1 && Number(roomJoinLimit?.count) === 1,
    JSON.stringify({ roomCreateLimit, roomJoinLimit }),
  );

  const day = utc8Day(Date.now());
  const report = await api('leaderboard report', 'POST', '/api/report', {
    body: { name: 'ORDER1', mode: 'infinite', day },
    ip: ipReport,
  });
  expectStatus('leaderboard report', report, 200);
  check('report response is {ok:true}', report.json?.ok === true, report.text);
  const reportRow = d1Query('SELECT name, day, count FROM leaderboard_reports ORDER BY day DESC LIMIT 1')[0];
  check(
    'leaderboard_reports row inserted by API',
    reportRow && reportRow.name.toLowerCase() === 'order1' && reportRow.day === day && Number(reportRow.count) === 1,
    JSON.stringify(reportRow),
  );
  const reportLimit = d1Query("SELECT count FROM rate_limit_counters WHERE key = 'report:" + ipReport + "'")[0];
  check(
    'rate_limit_counters row inserted for report path',
    Number(reportLimit?.count) === 1,
    JSON.stringify(reportLimit),
  );

  const fiveXx = requests.filter((r) => r.status >= 500);
  check('no HTTP 5xx responses in API flow', fiveXx.length === 0, JSON.stringify(fiveXx));
  const leakRe =
    /SQLITE|D1_ERROR|no such table|UNIQUE constraint|syntax error|TypeError|ReferenceError|worker\.js:\d+|\bat\s+\S+\s+\([^)]*:\d+:\d+\)/i;
  const leaks = requests.filter((r) => leakRe.test(r.responseBody));
  check(
    'no API response leaks a stack trace or table/schema detail',
    leaks.length === 0,
    JSON.stringify(leaks.map((r) => ({ label: r.label, body: r.responseBody }))),
  );

  const opt = applyMigration('0011_duel_seat_grace.sql', transcript.reruns, '0011 after Worker ensureSchema');
  check('0011 applies cleanly after Worker ensureSchema (no-op)', opt.exitCode === 0, opt.output);
}

async function main() {
  try {
    rmSync(TMP_DIR, { recursive: true, force: true });
    mkdirSync(TMP_DIR, { recursive: true });
    writeFileSync(
      join(TMP_DIR, 'wrangler.toml'),
      [
        'name = "neon-dodge-deploy-order-test"',
        'main = "../hosting/worker.js"',
        'compatibility_date = "2026-12-15"',
        '',
        '[[d1_databases]]',
        'binding = "DB"',
        'database_name = "neon-dodge-deploy-order-test"',
        'database_id = "00000000-0000-0000-0000-000000000000"',
        '',
      ].join('\n'),
    );
    await runMigrations();
    await runReruns();
    await startWorker();
    await runApiFlow();
  } catch (error) {
    transcript.error = error?.stack || String(error);
    transcript.devLogTail = devLog.slice(-4000);
    transcript.devExitCode = child ? child.exitCode : null;
    check('test run completed without an unexpected error', false, transcript.error);
  } finally {
    stopDevServer();
    await sleep(500);
    transcript.finishedAt = new Date().toISOString();
    transcript.summary = {
      migrationsApplied: transcript.migrations.length,
      reruns: transcript.reruns.filter((r) => r.file).length,
      requests: requests.length,
      passed: checks.filter((c) => c.ok).length,
      failed: checks.filter((c) => !c.ok).length,
    };
    mkdirSync(dirname(TRANSCRIPT_PATH), { recursive: true });
    writeFileSync(TRANSCRIPT_PATH, JSON.stringify(transcript, null, 2));
    try {
      rmSync(TMP_DIR, { recursive: true, force: true });
    } catch {
      /* Best effort cleanup. */
    }
    console.log(`\nTranscript: ${TRANSCRIPT_PATH}`);
    console.log(`Summary: ${JSON.stringify(transcript.summary)}`);
    if (transcript.summary.failed > 0) {
      console.log('\nFailed checks:');
      for (const c of checks.filter((x) => !x.ok)) console.log(`- ${c.name} :: ${c.detail}`);
      process.exitCode = 1;
    }
  }
}

main();
