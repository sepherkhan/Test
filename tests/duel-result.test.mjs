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
    'rematch.button': ['REMATCH', '再来一局'],
    'rematch.starting': ['STARTING…', '即将开始…'],
    'rematch.waiting': ['WAITING FOR START', '等待开始'],
    'rematch.closed': ['Room ended', '房间已结束'],
    'rematch.ended': ['Room ended', '房间已结束'],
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

test('hidden or missing opponent name uses Player / 玩家 placeholder, never empty', () => {
  assert.equal(mod.duelResultOpponentName('', 'en'), 'Player');
  assert.equal(mod.duelResultOpponentName('', 'zh'), '玩家');
  assert.equal(mod.duelResultOpponentName(null, 'en'), 'Player');
  assert.equal(mod.duelResultOpponentName(undefined, 'zh'), '玩家');
  const en = mod.duelResultFromMatch(
    match({ you: player('a', { score: 220 }), opponent: player('b', { name: '', score: 180 }), winner: 'a' }),
    'en',
  );
  assert.equal(en.rows[0].name, 'You');
  assert.equal(en.rows[1].name, 'Player');
  const zh = mod.duelResultFromMatch(
    match({ you: player('a', { score: 220 }), opponent: player('b', { name: '', score: 180 }), winner: 'a' }),
    'zh',
  );
  assert.equal(zh.rows[0].name, '你');
  assert.equal(zh.rows[1].name, '玩家');
});

test('rematch role is owner for friend-room seat a, guest for seat b, none for Quick Match or bots', () => {
  const owner = mod.duelResultFromMatch(match({ room: true, roomCode: 'ABCD', roundNo: 1 }));
  assert.equal(owner.rematchRole, 'owner');
  assert.equal(owner.rematchStarting, false);
  assert.equal(owner.rematchClosed, false);
  const guest = mod.duelResultFromMatch(
    match({
      room: true,
      roomCode: 'ABCD',
      you: player('b', { score: 180 }),
      opponent: player('a', { score: 220 }),
      winner: 'a',
    }),
  );
  assert.equal(guest.rematchRole, 'guest');
  assert.equal(mod.duelResultFromMatch(match()).rematchRole, 'none');
  assert.equal(
    mod.duelResultFromMatch(match({ room: true, roomCode: 'ABCD', roomBot: true })).rematchRole,
    'none',
  );
  const starting = mod.duelResultFromMatch(match({ room: true, roomCode: 'ABCD' }), 'en', { starting: true });
  assert.equal(starting.rematchStarting, true);
  const closed = mod.duelResultFromMatch(match({ room: true, roomCode: 'ABCD' }), 'en', { closed: true });
  assert.equal(closed.rematchClosed, true);
});

test('rematch countdown label counts 3, 2, 1 from startAt and is null at startAt', () => {
  assert.equal(mod.duelRematchCountdownLabel(4000, 1000), '3');
  assert.equal(mod.duelRematchCountdownLabel(4000, 1999), '3');
  assert.equal(mod.duelRematchCountdownLabel(4000, 2000), '2');
  assert.equal(mod.duelRematchCountdownLabel(4000, 3000), '1');
  assert.equal(mod.duelRematchCountdownLabel(4000, 4000), null);
  assert.equal(mod.duelRematchCountdownLabel(4000, 4500), null);
  assert.equal(mod.duelRematchCountdownLabel(null, 1000), null);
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
    'width: 160px;',
    'height: 48px;',
    'gap: 12px;',
    'border: 2px solid #2EE6D6;',
    'border-radius: 12px;',
    '.duel-result__rematch-status {',
    'transition: transform 110ms ease;',
    'transition-duration: 70ms;',
    '#app[data-calm=\'true\'] .duel-result__btn--rematch:active:not(:disabled)',
    '#app[data-reduce-motion=\'true\'] .duel-result__btn--rematch:active:not(:disabled)',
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
  assert.ok(html.includes('id="duel-result-rematch-status"'));
  assert.ok(html.includes('id="btn-duel-result-back"'));
  const resultStart = css.indexOf('DUEL RESULT (server-authoritative');
  const resultEnd = css.indexOf('SKIN COLLECTION SCREEN', resultStart);
  const resultCss = css.slice(resultStart, resultEnd > resultStart ? resultEnd : undefined);
  assert.ok(resultCss.length > 0);
  assert.ok(!/(?:^|[;{\s])(?:color|background|border-color)\s*:\s*(?:red|#f00|#ff0000|crimson)\b/i.test(resultCss));
  assert.ok(!/#ff3ea5|#f472b6|#ef4444/i.test(resultCss));
});
