import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

let mod;
let tempDir;

before(async () => {
  tempDir = await mkdtemp(path.join(tmpdir(), 'neon-duel-result-'));
  const outfile = path.join(tempDir, 'duel-result.mjs');
  await build({
    stdin: {
      contents: `
        export * from './src/ui/duelResultState.ts';
        export * from './src/game/strings.ts';
      `,
      resolveDir: process.cwd(),
      loader: 'ts',
    },
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    target: 'es2020',
    outfile,
    logLevel: 'silent',
  });
  mod = await import(pathToFileURL(outfile).href);
});

after(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

function player(side, overrides = {}) {
  return {
    side,
    name: side === 'a' ? 'YOU' : 'RIVAL',
    score: 0,
    tMs: 0,
    final: 1,
    finished: 1,
    ready: true,
    rematch: false,
    ...overrides,
  };
}

function match(overrides = {}) {
  return {
    matchId: 'm-1',
    seed: 1234,
    target: 0,
    status: 'finished',
    startAt: 1000,
    endsAt: 301000,
    deadlineAt: 305000,
    you: player('a', { name: 'ALICE', score: 220 }),
    opponent: player('b', { name: 'BOB', score: 180 }),
    winner: 'a',
    reason: 'finished',
    rematchClosed: false,
    ...overrides,
  };
}

test('duel result strings match the EN and zh-Hans table exactly', () => {
  const expected = {
    'duel.win': ['WIN', '获胜'],
    'duel.lose': ['LOSE', '未获胜'],
    'duel.tie': ['TIE', '平局'],
    'duel.you': ['You', '你'],
    'duel.computer': ['Computer', '电脑玩家'],
    'duel.score': ['Score', '分数'],
    'duel.check': ['Checking result...', '正在确认结果…'],
    'duel.rematch': ['Rematch', '再来一局'],
    'duel.back': ['Back', '返回'],
  };
  for (const [key, [en, zh]] of Object.entries(expected)) {
    assert.equal(mod.t(key, 'en'), en, key);
    assert.equal(mod.t(key, 'zh'), zh, key);
  }
});

test('pending until the server match is finished, with no guessed score', () => {
  assert.deepEqual(mod.duelResultFromMatch(null), { status: 'pending' });
  for (const status of ['ready', 'racing', 'abandoned']) {
    assert.deepEqual(mod.duelResultFromMatch(match({ status })), { status: 'pending' });
  }
  const botState = {
    view: 'result',
    match: null,
    localScore: 999,
    outcome: 'win',
    bot: { seed: 1, botScore: 100, botFinalScore: 100, startedAt: 0 },
  };
  assert.equal(mod.duelResultFromQuickState(botState).status, 'result');
  assert.equal(mod.duelResultFromQuickState({ ...botState, bot: null }).status, 'pending');
});

test('finished server match gives server scores, word, row order and names', () => {
  const win = mod.duelResultFromMatch(match());
  assert.equal(win.status, 'result');
  assert.equal(win.outcome, 'win');
  assert.equal(win.word, 'WIN');
  assert.deepEqual(
    win.rows.map((r) => [r.key, r.name, r.score, r.bot]),
    [
      ['you', 'You', 220, false],
      ['opponent', 'BOB', 180, false],
    ],
  );

  const lose = mod.duelResultFromMatch(
    match({
      winner: 'b',
      you: player('a', { score: 100 }),
      opponent: player('b', { score: 300 }),
    }),
  );
  assert.equal(lose.outcome, 'lose');
  assert.equal(lose.word, 'LOSE');
  assert.deepEqual(lose.rows.map((r) => r.score), [100, 300]);
});

test('equal accepted scores are always TIE, with no tiebreak', () => {
  for (const winner of ['draw', 'a', 'b', null]) {
    const tie = mod.duelResultFromMatch(
      match({
        winner,
        you: player('a', { score: 150 }),
        opponent: player('b', { score: 150 }),
      }),
    );
    assert.equal(tie.outcome, 'tie');
    assert.equal(tie.word, 'TIE');
  }
});

test('bot row uses the fixed Computer 电脑玩家 label; real matches show player name', () => {
  const bot = mod.duelResultFromMatch(
    match({
      you: player('a', { score: 300 }),
      opponent: player('b', { name: 'Computer', score: 0 }),
      winner: 'a',
    }),
  );
  assert.equal(bot.rows[1].name, 'Computer 电脑玩家');
  assert.equal(bot.rows[1].bot, true);
  assert.equal(bot.rows[0].name, 'You');

  const real = mod.duelResultFromMatch(
    match({ you: player('a', { score: 10 }), opponent: player('b', { name: '真实玩家', score: 20 }), winner: 'b' }),
  );
  assert.equal(real.rows[1].name, '真实玩家');
  assert.equal(real.rows[1].bot, false);
});

test('local score edits never change the accepted result', () => {
  const server = match({
    you: player('a', { score: 220 }),
    opponent: player('b', { score: 180 }),
    winner: 'a',
  });
  const first = mod.duelResultFromQuickState({
    view: 'result',
    match: server,
    localScore: 99999,
    outcome: 'lose',
    submitted: true,
    rematchClosed: false,
    bot: null,
    searchingSince: 0,
    lookingAgain: false,
    timedOut: false,
    localTMs: 0,
    error: '',
  });
  const second = mod.duelResultFromQuickState({
    view: 'result',
    match: server,
    localScore: 1,
    outcome: 'lose',
    submitted: true,
    rematchClosed: false,
    bot: null,
    searchingSince: 0,
    lookingAgain: false,
    timedOut: false,
    localTMs: 0,
    error: '',
  });
  assert.deepEqual(first, second);
  assert.deepEqual(first.rows.map((r) => r.score), [220, 180]);
});

test('result screen styles keep the fixed palette, width, buttons and motion rules', async () => {
  const css = await readFile('src/style.css', 'utf8');
  const html = await readFile('index.html', 'utf8');
  for (const needle of [
    'width: 319px;',
    'width: 692px;',
    'background: #14102E;',
    'border: 1px solid #2B2456;',
    'font-size: 24px;',
    'color: #38E07B;',
    'color: #A9A3C9;',
    'color: #FFD36B;',
    'color: #F4F1FF;',
    'width: 140px;',
    'height: 48px;',
    'gap: 12px;',
    'background: #35F2FF;',
    'color: #0B0A1F;',
    'duel-result-open 160ms',
    'duel-result-fade',
    "data-reduce-motion='true'",
  ]) {
    assert.ok(css.includes(needle), `CSS missing ${needle}`);
  }
  assert.ok(html.includes('id="duel-result-pending"'));
  assert.ok(html.includes('id="duel-result-word"'));
  assert.ok(html.includes('id="btn-duel-result-rematch"'));
  assert.ok(html.includes('id="btn-duel-result-back"'));
  const resultStart = css.indexOf('DUEL RESULT (server-authoritative');
  const resultEnd = css.indexOf('SKIN COLLECTION SCREEN', resultStart);
  const resultCss = css.slice(resultStart, resultEnd > resultStart ? resultEnd : undefined);
  assert.ok(resultCss.length > 0);
  assert.ok(!/(?:^|[;{\s])(?:color|background|border-color)\s*:\s*(?:red|#f00|#ff0000|crimson)\b/i.test(resultCss));
  assert.ok(!/#ff3ea5|#f472b6|#ef4444/i.test(resultCss));
});
