#!/usr/bin/env node
/**
 * Real local API test: Worker + local D1 (Wrangler dev), no FakeD1 mock.
 *
 * - Creates a fresh local D1 database under .tmp-local-d1/state.
 * - Applies migrations/0001..0010 in order with `wrangler d1 execute --local`.
 * - Starts `wrangler dev --local` with a temporary config that binds DB.
 * - Sends real HTTP requests and runs the cron handler with /__scheduled.
 * - Writes every request, response, seed and check to qa/api-local-d1/transcript.json.
 *
 * Run from the repo root: node scripts/api-local-d1-test.mjs
 * Needs network on the first run if npx has not cached wrangler yet.
 * Takes about 3 minutes because the rate-limit window reset and the 45-second
 * room close are tested with real elapsed time.
 */

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TMP_DIR = join(ROOT, '.tmp-local-d1');
const STATE_DIR = join(TMP_DIR, 'state');
const CONFIG_REL = '.tmp-local-d1/wrangler.toml';
const STATE_REL = '.tmp-local-d1/state';
const TRANSCRIPT_PATH = join(ROOT, 'qa', 'api-local-d1', 'transcript.json');
const NPX = process.platform === 'win32' ? 'npx.cmd' : 'npx';

const transcript = {
  startedAt: new Date().toISOString(),
  repoRoot: ROOT,
  wrangler: null,
  migrations: [],
  waits: [],
  seeds: [],
  fetchRetries: [],
  requests: [],
  checks: [],
  error: null,
};
const checks = transcript.checks;
const requests = transcript.requests;
const seeds = transcript.seeds;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);
const utc8Day = (ms) => new Date(ms + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
const sqlString = (value) => `'${String(value).replace(/'/g, "''")}'`;

let baseUrl = '';
let child = null;
let devLog = '';
let ipCounter = 10;
let cacheSeq = 0;
const fresh = (path) => {
  cacheSeq += 1;
  return `${path}${path.includes('?') ? '&' : '?'}cb=${Date.now()}-${cacheSeq}`;
};

function nextIp() {
  ipCounter += 1;
  return `198.51.100.${ipCounter}`;
}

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
  if (res.status !== 0) {
    throw new Error(`d1 execute failed (${label}): ${res.stderr || res.stdout}`);
  }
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
  seeds.push({ at: new Date().toISOString(), reason, sql });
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
      transcript.fetchRetries.push({
        label,
        attempt,
        error: error?.cause?.code || error?.message || String(error),
      });
      await sleep(400);
    }
  }
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* Non-JSON response (for example /__scheduled). */
  }
  const record = {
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
      allow: res.headers.get('allow'),
    },
    responseBody: text,
  };
  requests.push(record);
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

function migrationFiles() {
  return readdirSync(join(ROOT, 'migrations'))
    .filter((name) => /^00(0[1-9]|10)_.*\.sql$/.test(name))
    .sort();
}

async function setup() {
  const version = runWrangler(['--version']);
  transcript.wrangler = version.status === 0 ? version.stdout.trim().split('\n').pop() : 'unknown';
  console.log(`Wrangler: ${transcript.wrangler}`);

  rmSync(TMP_DIR, { recursive: true, force: true });
  mkdirSync(TMP_DIR, { recursive: true });
  writeFileSync(
    join(TMP_DIR, 'wrangler.toml'),
    [
      'name = "neon-dodge-local-test"',
      'main = "../hosting/worker.js"',
      'compatibility_date = "2026-12-15"',
      '',
      '[[d1_databases]]',
      'binding = "DB"',
      'database_name = "neon-dodge-local-test"',
      'database_id = "00000000-0000-0000-0000-000000000000"',
      '',
    ].join('\n'),
  );

  const files = migrationFiles();
  check(
    'migrations 0001..0010 found in order',
    files.length === 10 && files[0].startsWith('0001_') && files[9].startsWith('0010_'),
    JSON.stringify(files),
  );
  for (const file of files) {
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
    transcript.migrations.push({
      file,
      exitCode: res.status,
      output: res.status === 0 ? 'ok' : res.stderr || res.stdout,
    });
    check(`migration ${file} applies to fresh local D1`, res.status === 0, res.stderr || res.stdout);
  }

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
    '--test-scheduled',
    '--show-interactive-dev-session=false',
  ];
  child = spawn(NPX, args, {
    cwd: ROOT,
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });
  child.stdout.on('data', (d) => {
    devLog += d.toString();
  });
  child.stderr.on('data', (d) => {
    devLog += d.toString();
  });

  let ready = false;
  for (let i = 0; i < 90; i++) {
    if (child.exitCode !== null) {
      throw new Error(`wrangler dev exited early (${child.exitCode}): ${devLog.slice(-2000)}`);
    }
    try {
      const res = await fetch(`${baseUrl}/api/scores?period=all`);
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
  const readyRes = await api('readiness GET scores all', 'GET', fresh('/api/scores?period=all'));
  expectStatus('readiness GET scores all', readyRes, 200);
  check('empty fresh board is {rows:[],total:0}', JSON.stringify(readyRes.json) === '{"rows":[],"total":0}', readyRes.text);
}

async function postVerifiedScore(name, score, ip) {
  const start = await api(`run-start ${name}`, 'POST', '/api/runs/start', { body: { name }, ip });
  expectStatus(`run-start ${name}`, start, 200);
  if (!start.json?.runId) return null;
  const submitted = await api(`score ${name} ${score}`, 'POST', '/api/scores', {
    body: {
      name,
      score,
      mode: 'infinite',
      durationMs: 0,
      runId: start.json.runId,
      seed: start.json.seed,
      simVersion: start.json.simVersion,
    },
    ip,
  });
  expectStatus(`score ${name} ${score}`, submitted, 200);
  return submitted.json;
}

async function sectionLeaderboard() {
  console.log('\n[1] Leaderboard: submit, all/week/today boards, sort order, duplicate name');
  const cachePath = '/api/scores?period=all&cachecheck=1';
  const cacheEmpty = await api('cache probe before writes', 'GET', cachePath);
  expectStatus('cache probe before writes', cacheEmpty, 200);
  check(
    'cache probe starts empty and is cached',
    Array.isArray(cacheEmpty.json?.rows) && cacheEmpty.json.rows.length === 0 && cacheEmpty.json?.total === 0,
    cacheEmpty.text,
  );

  const first = await postVerifiedScore('ALPHA', 300, nextIp());
  const second = await postVerifiedScore('BRAVO', 300, nextIp());
  const third = await postVerifiedScore('CHARLIE', 400, nextIp());
  const dup = await postVerifiedScore('ALPHA', 450, nextIp());

  check(
    'POST score response shape is {ok,rank,best,rows,total}',
    first &&
      Object.keys(first).sort().join(',') === 'best,ok,rank,rows,total' &&
      first.ok === true &&
      first.rank === 1 &&
      first.best === 300 &&
      first.total === 1 &&
      Array.isArray(first.rows) &&
      first.rows.length === 1,
    JSON.stringify(first),
  );
  check(
    'POST score row shape is {rank,name,score,mode,when,steady}',
    first?.rows?.[0] &&
      Object.keys(first.rows[0]).sort().join(',') === 'mode,name,rank,score,steady,when',
    JSON.stringify(first?.rows?.[0]),
  );
  check('tie score ranks older row first', second?.rank === 2 && third?.rank === 1, JSON.stringify({ second, third }));
  check(
    'duplicate name adds a second row and best is the max for that name',
    dup?.rank === 1 && dup?.best === 450 && dup?.total === 4 && Array.isArray(dup?.rows) && dup.rows.length === 4,
    JSON.stringify(dup),
  );

  const cached = await api('cache probe after writes (same URL)', 'GET', cachePath);
  expectStatus('cache probe after writes', cached, 200);
  check(
    '30 s edge cache serves the pre-write board for the same URL within 30 s',
    Array.isArray(cached.json?.rows) && cached.json.rows.length === 0 && cached.json?.total === 0,
    cached.text,
  );

  for (const period of ['all', 'today']) {
    const board = await api(`GET scores ${period}`, 'GET', fresh(`/api/scores?period=${period}`));
    expectStatus(`GET scores ${period}`, board, 200);
    const rows = board.json?.rows ?? [];
    check(
      `${period} board shape, duplicate rows and order`,
      board.json &&
        board.json.total === 4 &&
        rows.length === 4 &&
        rows.map((r) => r.rank).join(',') === '1,2,3,4' &&
        rows.map((r) => r.name).join(',') === 'ALPHA,CHARLIE,ALPHA,BRAVO' &&
        rows.map((r) => r.score).join(',') === '450,400,300,300' &&
        rows.every((r) => Object.keys(r).sort().join(',') === 'mode,name,rank,score,steady,when') &&
        rows.every((r, i) => i === 0 || rows[i - 1].score >= r.score),
      JSON.stringify(board.json),
    );
  }
  const week = await api('GET scores week', 'GET', fresh('/api/scores?period=week'));
  expectStatus('GET scores week', week, 200);
  const weekRows = week.json?.rows ?? [];
  check(
    'week board keeps one best row per name and orders score desc',
    week.json &&
      week.json.total === 3 &&
      weekRows.length === 3 &&
      weekRows.map((r) => r.rank).join(',') === '1,2,3' &&
      weekRows.map((r) => r.name).join(',') === 'ALPHA,CHARLIE,BRAVO' &&
      weekRows.map((r) => r.score).join(',') === '450,400,300' &&
      weekRows.every((r) => Object.keys(r).sort().join(',') === 'mode,name,rank,score,when') &&
      weekRows.every((r, i) => i === 0 || weekRows[i - 1].score >= r.score),
    JSON.stringify(week.json),
  );
  const bad = await api('GET scores bad period', 'GET', '/api/scores?period=month');
  expectStatus('GET scores bad period', bad, 400);
  check('bad period body is invalid_period', JSON.stringify(bad.json) === '{"ok":false,"error":"invalid_period"}', bad.text);
}

async function sectionRateLimits() {
  console.log('\n[2] Rate limits: >20 score submits in 60 s, >6 reports, reset after window');
  const ip = '203.0.113.77';
  const today8 = utc8Day(Date.now());
  d1Exec(
    `DELETE FROM rate_limit_counters WHERE key IN ('score:${ip}', 'report:${ip}')`,
    'clear rate-limit rows for the limit test IP',
  );

  let allowedScores = 0;
  for (let i = 1; i <= 20; i++) {
    const res = await api(`score-submit ${i}`, 'POST', '/api/scores', {
      body: { name: `RATE${i}`, score: 10, mode: 'infinite', durationMs: 0 },
      ip,
    });
    if (res.status === 200 && res.json?.ok === true) allowedScores += 1;
  }
  check('first 20 score submits from one IP are 200', allowedScores === 20, `allowed=${allowedScores}`);
  const overScore = await api('score-submit 21', 'POST', '/api/scores', {
    body: { name: 'RATE21', score: 10, mode: 'infinite', durationMs: 0 },
    ip,
  });
  expectStatus('score submit 21', overScore, 429);
  check(
    'score submit 21 body is rate_limited',
    JSON.stringify(overScore.json) === '{"ok":false,"error":"rate_limited"}',
    overScore.text,
  );
  check(
    'score submit 21 has retry-after >= 1',
    Number(overScore.headers.get('retry-after')) >= 1,
    `retry-after=${overScore.headers.get('retry-after')}`,
  );
  let scoreCounter = d1Query(
    `SELECT window_start, count FROM rate_limit_counters WHERE key = 'score:${ip}'`,
  )[0];
  check(
    'score counter is 21 after 21 attempts',
    Number(scoreCounter?.count) === 21,
    JSON.stringify(scoreCounter),
  );

  let allowedReports = 0;
  for (let i = 1; i <= 6; i++) {
    const res = await api(`report ${i}`, 'POST', '/api/report', {
      body: { name: 'FLOODNAME', mode: 'infinite', day: today8 },
      ip,
    });
    if (res.status === 200 && res.json?.ok === true) allowedReports += 1;
  }
  check('first 6 reports from one IP are 200', allowedReports === 6, `allowed=${allowedReports}`);
  const overReport = await api('report 7', 'POST', '/api/report', {
    body: { name: 'FLOODNAME', mode: 'infinite', day: today8 },
    ip,
  });
  expectStatus('report 7', overReport, 429);
  check(
    'report 7 body is rate_limited',
    JSON.stringify(overReport.json) === '{"ok":false,"error":"rate_limited"}',
    overReport.text,
  );
  check(
    'report 7 has retry-after >= 1',
    Number(overReport.headers.get('retry-after')) >= 1,
    `retry-after=${overReport.headers.get('retry-after')}`,
  );
  const reportStored = Number(
    d1Value("SELECT COALESCE(SUM(count), 0) AS n FROM leaderboard_reports WHERE name = 'FLOODNAME'"),
  );
  check('report 7 was not stored (6 stored)', reportStored === 6, `stored=${reportStored}`);
  let reportCounter = d1Query(
    `SELECT window_start, count FROM rate_limit_counters WHERE key = 'report:${ip}'`,
  )[0];
  check(
    'report counter is 7 after 7 attempts',
    Number(reportCounter?.count) === 7,
    JSON.stringify(reportCounter),
  );

  const oldWindow = Number(scoreCounter?.window_start ?? 0);
  const nextBoundary = (Math.floor(Date.now() / 60_000) + 1) * 60_000;
  const waitMs = Math.max(0, nextBoundary - Date.now() + 300);
  transcript.waits.push({ reason: 'rate-limit fixed 60 s window reset', waitMs });
  console.log(`  waiting ${waitMs} ms for the next fixed 60 s window...`);
  await sleep(waitMs);

  const afterResetScore = await api('score-submit after window', 'POST', '/api/scores', {
    body: { name: 'AFTERWIN', score: 10, mode: 'infinite', durationMs: 0 },
    ip,
  });
  expectStatus('score submit after window', afterResetScore, 200);
  scoreCounter = d1Query(`SELECT window_start, count FROM rate_limit_counters WHERE key = 'score:${ip}'`)[0];
  check(
    'score counter resets to 1 in the next window',
    Number(scoreCounter?.count) === 1 && Number(scoreCounter?.window_start) > oldWindow,
    JSON.stringify(scoreCounter),
  );

  const afterResetReport = await api('report after window', 'POST', '/api/report', {
    body: { name: 'FLOODNAME', mode: 'infinite', day: utc8Day(Date.now()) },
    ip,
  });
  expectStatus('report after window', afterResetReport, 200);
  reportCounter = d1Query(`SELECT window_start, count FROM rate_limit_counters WHERE key = 'report:${ip}'`)[0];
  check(
    'report counter resets to 1 in the next window',
    Number(reportCounter?.count) === 1 && Number(reportCounter?.window_start) > oldWindow,
    JSON.stringify(reportCounter),
  );
}

async function sectionRooms() {
  console.log('\n[3] Rooms: create, join, wrong code, expired room, 30-minute life, 45-second close');
  const A = 'a'.repeat(32);
  const B = 'b'.repeat(32);
  const C = 'c'.repeat(32);
  const D = 'd'.repeat(32);

  const created = await api('room create', 'POST', '/api/rooms/create', {
    body: { playerId: A, name: 'ALICE' },
    ip: nextIp(),
  });
  expectStatus('room create', created, 200);
  const room = created.json?.room;
  const code = room?.code;
  check(
    'room create returns ok, 4-char code and open status',
    created.json?.ok === true && typeof code === 'string' && /^[A-HJ-NP-Z2-9]{4}$/.test(code) && room?.status === 'open',
    created.text,
  );
  check(
    'room life is 30 minutes (expiresAt - createdAt = 1800000 ms)',
    room && Number(room.expiresAt) - Number(room.createdAt) === 1_800_000,
    JSON.stringify({ createdAt: room?.createdAt, expiresAt: room?.expiresAt }),
  );

  const joined = await api('room join', 'POST', '/api/rooms/join', {
    body: { playerId: B, name: 'BOB', code },
    ip: nextIp(),
  });
  expectStatus('room join', joined, 200);
  check(
    'room join seats BOB as guest',
    joined.json?.ok === true && joined.json?.room?.guestName === 'BOB' && joined.json?.room?.status === 'open',
    joined.text,
  );

  const wrongCode = ['AAAA', 'BBBB', 'CCCC', 'DDDD'].find((c) => c !== code) ?? 'ZZZZ';
  const wrong = await api('room join wrong code', 'POST', '/api/rooms/join', {
    body: { playerId: B, name: 'BOB', code: wrongCode },
    ip: nextIp(),
  });
  expectStatus('room join wrong code', wrong, 404);
  check(
    'wrong code returns not_found',
    JSON.stringify(wrong.json) === `{"ok":false,"error":"not_found","serverTime":${wrong.json?.serverTime}}`,
    wrong.text,
  );

  const created2 = await api('room2 create', 'POST', '/api/rooms/create', {
    body: { playerId: C, name: 'CAROL' },
    ip: nextIp(),
  });
  expectStatus('room2 create', created2, 200);
  const code2 = created2.json?.room?.code;
  const past = Date.now() - 60_000;
  seed(
    'Simulate 30 minutes passed for room2: set expires_at to 60 s in the past (real wait is 30 minutes).',
    `UPDATE rooms SET expires_at = ${past} WHERE code = ${sqlString(code2)};`,
  );
  const expiredJoin = await api('room2 join expired', 'POST', '/api/rooms/join', {
    body: { playerId: D, name: 'DAVE', code: code2 },
    ip: nextIp(),
  });
  expectStatus('room2 join after expiry', expiredJoin, 410);
  check(
    'expired room join returns ended',
    expiredJoin.json?.ok === false && expiredJoin.json?.error === 'ended',
    expiredJoin.text,
  );
  const room2Status = d1Value(`SELECT status FROM rooms WHERE code = ${sqlString(code2)}`, 'status');
  check('expired room row is closed in D1', room2Status === 'closed', `status=${room2Status}`);

  const started = await api('room start', 'POST', '/api/rooms/start', {
    body: { playerId: A, code },
    ip: nextIp(),
  });
  expectStatus('room start', started, 200);
  const matchId = started.json?.room?.matchId;
  check(
    'room start sets racing and a match id',
    started.json?.ok === true && started.json?.room?.status === 'racing' && typeof matchId === 'string',
    started.text,
  );

  const startSlackWaitMs = 800;
  transcript.waits.push({ reason: 'wait past the duel start slack so tMs 0 is valid', waitMs: startSlackWaitMs });
  await sleep(startSlackWaitMs);

  const resA = await api('quick result A', 'POST', '/api/quick/result', {
    body: { playerId: A, matchId, score: 0, tMs: 0 },
    ip: nextIp(),
  });
  expectStatus('quick result A', resA, 200);
  const resB = await api('quick result B', 'POST', '/api/quick/result', {
    body: { playerId: B, matchId, score: 0, tMs: 0 },
    ip: nextIp(),
  });
  expectStatus('quick result B', resB, 200);
  check('both results finish the room match', resB.json?.match?.status === 'finished', resB.text);

  const pollEarly = await api('room poll at close+1s', 'GET', `/api/rooms/poll?playerId=${A}&code=${code}`, {
    ip: nextIp(),
  });
  expectStatus('room poll right after result', pollEarly, 200);
  check(
    'room is still open for rematch right after the result',
    pollEarly.json?.ok === true && pollEarly.json?.room?.status === 'racing',
    pollEarly.text,
  );

  const closeWaitMs = 46_000;
  transcript.waits.push({ reason: 'real 45-second rematch close window', waitMs: closeWaitMs });
  console.log(`  waiting ${closeWaitMs} ms for the 45-second rematch close...`);
  await sleep(closeWaitMs);

  const pollLate = await api('room poll after 46s', 'GET', `/api/rooms/poll?playerId=${A}&code=${code}`, {
    ip: nextIp(),
  });
  expectStatus('room poll after 46 s', pollLate, 409);
  check(
    'room poll after 45 s returns ROOM_CLOSED',
    pollLate.json?.ok === false && pollLate.json?.error === 'ROOM_CLOSED',
    pollLate.text,
  );
  const roomStatus = d1Value(`SELECT status FROM rooms WHERE code = ${sqlString(code)}`, 'status');
  check('room row is closed after 45 s', roomStatus === 'closed', `status=${roomStatus}`);
}

async function sectionReportHide() {
  console.log('\n[4] Report and hide: 5 reports on 5 different UTC+8 days');
  const submitted = await postVerifiedScore('TROLLNAME', 200, nextIp());
  check('TROLLNAME is on the board before reports', submitted?.ok === true && submitted?.total >= 1, JSON.stringify(submitted));

  const now = Date.now();
  const today8 = utc8Day(now);
  const yesterday8 = utc8Day(now - 86_400_000);
  const day2 = utc8Day(now - 2 * 86_400_000);
  const day3 = utc8Day(now - 3 * 86_400_000);
  const day4 = utc8Day(now - 4 * 86_400_000);
  seed(
    'Seed 3 older UTC+8 report days for TROLLNAME. The API only accepts today or yesterday UTC+8, so real requests cannot create days -2, -3 and -4.',
    `INSERT INTO leaderboard_reports (name, day, count) VALUES (${sqlString('TROLLNAME')}, ${sqlString(day2)}, 1), (${sqlString('TROLLNAME')}, ${sqlString(day3)}, 1), (${sqlString('TROLLNAME')}, ${sqlString(day4)}, 1);`,
  );

  const fourth = await api('report day 4 (yesterday)', 'POST', '/api/report', {
    body: { name: 'TROLLNAME', mode: 'infinite', day: yesterday8 },
    ip: nextIp(),
  });
  expectStatus('report day 4', fourth, 200);
  const board4 = await api('board after 4 days', 'GET', fresh('/api/scores?period=all&name=TROLLNAME'));
  expectStatus('board after 4 days', board4, 200);
  check(
    '4 distinct report days do not hide the name',
    board4.json?.rows?.some((r) => r.name === 'TROLLNAME') && board4.json?.hidden === undefined,
    board4.text,
  );

  const fifth = await api('report day 5 (today)', 'POST', '/api/report', {
    body: { name: 'TROLLNAME', mode: 'infinite', day: today8 },
    ip: nextIp(),
  });
  expectStatus('report day 5', fifth, 200);
  check('report day 5 returns {ok:true}', fifth.json?.ok === true, fifth.text);

  const hiddenRow = d1Query("SELECT name, hidden FROM leaderboard_hidden_names WHERE name = 'trollname'")[0];
  check('name is hidden in leaderboard_hidden_names', Number(hiddenRow?.hidden) === 1, JSON.stringify(hiddenRow));
  const distinctDays = Number(
    d1Value("SELECT COUNT(DISTINCT day) AS n FROM leaderboard_reports WHERE lower(name) = 'trollname'"),
  );
  check('5 distinct UTC+8 report days are stored', distinctDays === 5, `days=${distinctDays}`);
  const scoreRows = Number(d1Value("SELECT COUNT(*) AS n FROM scores WHERE name = 'TROLLNAME'"));
  check('hiding does not delete the score row', scoreRows === 1, `rows=${scoreRows}`);

  const boardHidden = await api('board hidden name query', 'GET', fresh('/api/scores?period=all&name=TROLLNAME'));
  expectStatus('board hidden name query', boardHidden, 200);
  check(
    'hidden name is absent from rows and flagged hidden:true',
    boardHidden.json?.hidden === true && !boardHidden.json?.rows?.some((r) => r.name === 'TROLLNAME'),
    boardHidden.text,
  );
  const boardPlain = await api('board without name param', 'GET', fresh('/api/scores?period=all'));
  expectStatus('board plain after hide', boardPlain, 200);
  check(
    'hidden name is absent from the public board',
    !boardPlain.json?.rows?.some((r) => r.name === 'TROLLNAME'),
    boardPlain.text,
  );

  const oldDay = utc8Day(now - 5 * 86_400_000);
  const rejected = await api('report old day rejected', 'POST', '/api/report', {
    body: { name: 'TROLLNAME', mode: 'infinite', day: oldDay },
    ip: nextIp(),
  });
  expectStatus('report old day', rejected, 400);
  check(
    'report with a day older than yesterday is invalid_day',
    rejected.json?.ok === false && rejected.json?.error === 'invalid_day',
    rejected.text,
  );
}

async function sectionRetention() {
  console.log('\n[5] Retention queries: 180-day scores, 90-day reports, 24-hour rows, 7-day rate limits');
  const source = readFileSync(join(ROOT, 'hosting', 'worker.js'), 'utf8');
  check('source has score 180-day delete query', source.includes('DELETE FROM scores WHERE created_at < ?'));
  check('source has legacy report 90-day delete query', source.includes('DELETE FROM reports WHERE created_at < ?'));
  check(
    'source has leaderboard report 90-day delete query',
    source.includes('DELETE FROM leaderboard_reports WHERE day < ?'),
  );
  check(
    'source selects rooms by expires_at and deletes them',
    source.includes("SELECT * FROM rooms WHERE expires_at < ?") &&
      source.includes("DELETE FROM rooms WHERE code = ?"),
  );
  check(
    'source has 24-hour match delete query',
    source.includes("DELETE FROM matches WHERE status IN ('finished', 'abandoned') AND COALESCE(finished_at, created_at) < ?"),
  );
  check(
    'source has 24-hour result delete query',
    source.includes("DELETE FROM results WHERE match_id IN (SELECT match_id FROM matches WHERE status IN ('finished', 'abandoned')"),
  );
  check('source has 7-day rate_limit_counters delete query', source.includes('DELETE FROM rate_limit_counters WHERE window_start < ?'));
  check('source has 7-day rate_limits delete query', source.includes('DELETE FROM rate_limits WHERE last_at < ?'));
  check(
    'source has 7-day report_rate_limits delete query',
    source.includes('DELETE FROM report_rate_limits WHERE last_at < ?'),
  );
  check(
    'scheduled() calls ensureSchema then runQuickCron',
    source.includes('await ensureSchema(env);\n    return runQuickCron(env.DB, Date.now());'),
  );
  check(
    'no room 24-hour age query exists (rooms delete by expires_at)',
    !/DELETE FROM rooms[^;]*(created_at|updated_at)/s.test(source) && !/ROOM_MAX_AGE|24 \* 60 \* 60 \* 1000[^\n]*room/i.test(source),
  );

  const now = Date.now();
  const old180 = now - 181 * 86_400_000;
  const old90 = now - 91 * 86_400_000;
  const old24h = now - 25 * 60 * 60 * 1000;
  const old7d = now - 8 * 86_400_000;
  const oldDay = utc8Day(new Date(now - 91 * 86_400_000).getTime());
  const keepDay = utc8Day(new Date(now - 10 * 86_400_000).getTime());
  const oldExpired = now - 60 * 60 * 1000;
  const newClosed = now + 1_800_000;

  seed(
    'Seed old and fresh rows for every retention query. Timestamps are fabricated in the past because the cron uses real time.',
    [
      `INSERT INTO scores (name, score, mode, created_at, day, verified, steady) VALUES ('OLDSCORE', 100, 'infinite', ${old180}, ${sqlString(utcDay(old180))}, 1, 0), ('NEWSCORE', 100, 'infinite', ${now}, ${sqlString(utcDay(now))}, 1, 0);`,
      `INSERT INTO runs (id, name, started_at, seed, sim_version, used) VALUES ('run_old', NULL, ${old180}, 1, 1, 0), ('run_new', NULL, ${now}, 1, 1, 0);`,
      `INSERT INTO reports (name, reason, source, created_at) VALUES ('OLDLEGACY', 'x', 'other', ${old90}), ('NEWLEGACY', 'x', 'other', ${now});`,
      `INSERT INTO leaderboard_reports (name, day, count) VALUES ('OLDDAY', ${sqlString(oldDay)}, 1), ('KEEPDAY', ${sqlString(keepDay)}, 1);`,
      `INSERT INTO matches (match_id, seed, player_a, player_b, name_a, name_b, status, created_at, finished_at) VALUES ('m_oldfinished', 1, 'p_old1', 'p_old2', 'OLD1', 'OLD2', 'finished', ${old24h}, ${old24h}), ('m_newfinished', 1, 'p_new1', 'p_new2', 'NEW1', 'NEW2', 'finished', ${now}, ${now});`,
      `INSERT INTO results (match_id, player_id, side, score, t_ms, final, finished, updated_at) VALUES ('m_oldfinished', 'p_old1', 'a', 5, 1000, 1, 1, ${old24h}), ('m_newfinished', 'p_new1', 'a', 5, 1000, 1, 1, ${now});`,
      `INSERT INTO rooms (code, owner_id, owner_name, status, seed, created_at, updated_at, waiting_since, expires_at) VALUES ('OLD1', 'c${'c'.repeat(31)}', 'CAROL', 'closed', 1, ${old24h}, ${old24h}, ${old24h}, ${oldExpired}), ('NEW1', 'c${'c'.repeat(31)}', 'CAROL', 'open', 1, ${now}, ${now}, ${now}, ${newClosed});`,
      `INSERT INTO rate_limits (ip, last_at) VALUES ('198.51.100.241', ${old7d}), ('198.51.100.242', ${now});`,
      `INSERT INTO report_rate_limits (ip, last_at) VALUES ('198.51.100.243', ${old7d}), ('198.51.100.244', ${now});`,
      `INSERT INTO rate_limit_counters (key, window_start, count) VALUES ('retention_old', ${old7d}, 1), ('retention_new', ${now}, 1);`,
    ].join('\n'),
  );

  const cron = await api('trigger scheduled cron', 'GET', '/__scheduled?cron=*/10+*+*+*+*');
  expectStatus('scheduled cron trigger', cron, 200);
  check('scheduled handler ran', cron.text.includes('Ran scheduled event'), cron.text);

  const expectGone = (label, sql, expectedPresent, column = 'n') => {
    const value = Number(d1Value(sql, column));
    check(label, value === expectedPresent, `value=${value}`);
  };
  expectGone("score older than 180 days is deleted", "SELECT COUNT(*) AS n FROM scores WHERE name = 'OLDSCORE'", 0);
  expectGone("fresh score is kept", "SELECT COUNT(*) AS n FROM scores WHERE name = 'NEWSCORE'", 1);
  expectGone("run older than 180 days is deleted", "SELECT COUNT(*) AS n FROM runs WHERE id = 'run_old'", 0);
  expectGone("fresh run is kept", "SELECT COUNT(*) AS n FROM runs WHERE id = 'run_new'", 1);
  expectGone("legacy report older than 90 days is deleted", "SELECT COUNT(*) AS n FROM reports WHERE name = 'OLDLEGACY'", 0);
  expectGone("fresh legacy report is kept", "SELECT COUNT(*) AS n FROM reports WHERE name = 'NEWLEGACY'", 1);
  expectGone(
    "leaderboard report older than 90 days is deleted",
    "SELECT COUNT(*) AS n FROM leaderboard_reports WHERE name = 'OLDDAY'",
    0,
  );
  expectGone(
    "10-day leaderboard report is kept",
    "SELECT COUNT(*) AS n FROM leaderboard_reports WHERE name = 'KEEPDAY'",
    1,
  );
  expectGone(
    "finished match older than 24 hours is deleted",
    "SELECT COUNT(*) AS n FROM matches WHERE match_id = 'm_oldfinished'",
    0,
  );
  expectGone("fresh finished match is kept", "SELECT COUNT(*) AS n FROM matches WHERE match_id = 'm_newfinished'", 1);
  expectGone(
    "result of match older than 24 hours is deleted",
    "SELECT COUNT(*) AS n FROM results WHERE match_id = 'm_oldfinished'",
    0,
  );
  expectGone(
    "result of fresh match is kept",
    "SELECT COUNT(*) AS n FROM results WHERE match_id = 'm_newfinished'",
    1,
  );
  expectGone("expired room row is deleted", "SELECT COUNT(*) AS n FROM rooms WHERE code = 'OLD1'", 0);
  expectGone("unexpired room row is kept", "SELECT COUNT(*) AS n FROM rooms WHERE code = 'NEW1'", 1);
  expectGone(
    "rate_limits row older than 7 days is deleted",
    "SELECT COUNT(*) AS n FROM rate_limits WHERE ip = '198.51.100.241'",
    0,
  );
  expectGone(
    "fresh rate_limits row is kept",
    "SELECT COUNT(*) AS n FROM rate_limits WHERE ip = '198.51.100.242'",
    1,
  );
  expectGone(
    "report_rate_limits row older than 7 days is deleted",
    "SELECT COUNT(*) AS n FROM report_rate_limits WHERE ip = '198.51.100.243'",
    0,
  );
  expectGone(
    "fresh report_rate_limits row is kept",
    "SELECT COUNT(*) AS n FROM report_rate_limits WHERE ip = '198.51.100.244'",
    1,
  );
  expectGone(
    "rate_limit_counters row older than 7 days is deleted",
    "SELECT COUNT(*) AS n FROM rate_limit_counters WHERE key = 'retention_old'",
    0,
  );
  expectGone(
    "fresh rate_limit_counters row is kept",
    "SELECT COUNT(*) AS n FROM rate_limit_counters WHERE key = 'retention_new'",
    1,
  );
}

async function sectionErrors() {
  console.log('\n[6] Error probes, 5xx scan, and stack/table-name leak scan');
  const notFound = await api('unknown API route', 'GET', '/api/nope');
  expectStatus('unknown API route', notFound, 404);
  check(
    'unknown API route returns JSON not_found',
    JSON.stringify(notFound.json) === '{"ok":false,"error":"not_found"}',
    notFound.text,
  );
  const badJson = await api('report malformed JSON', 'POST', '/api/report', { body: '{not json', ip: nextIp() });
  expectStatus('malformed JSON report', badJson, 400);
  check(
    'malformed JSON returns bad_json',
    badJson.json?.ok === false && badJson.json?.error === 'bad_json',
    badJson.text,
  );

  const fiveXx = requests.filter((r) => r.status >= 500);
  check('no HTTP 5xx responses in any recorded request', fiveXx.length === 0, JSON.stringify(fiveXx));
  const leakRe =
    /SQLITE|D1_ERROR|D1_ERROR|no such table|UNIQUE constraint|syntax error|TypeError|ReferenceError|worker\.js:\d+|\bat\s+\S+\s+\([^)]*:\d+:\d+\)/i;
  const leaks = requests.filter((r) => leakRe.test(r.responseBody));
  check(
    'no response leaks a stack trace or table/schema detail',
    leaks.length === 0,
    JSON.stringify(leaks.map((r) => ({ label: r.label, body: r.responseBody }))),
  );
}

async function main() {
  try {
    await setup();
    await sectionLeaderboard();
    await sectionRateLimits();
    await sectionRooms();
    await sectionReportHide();
    await sectionRetention();
    await sectionErrors();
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
      requests: requests.length,
      passed: checks.filter((c) => c.ok).length,
      failed: checks.filter((c) => !c.ok).length,
      waitsMs: transcript.waits.reduce((sum, w) => sum + w.waitMs, 0),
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
