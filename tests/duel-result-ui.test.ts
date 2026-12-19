import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DuelResultUI } from '../src/ui/duelResult';
import { duelResultFromMatch } from '../src/ui/duelResultState';

const MARKUP = `
<section id="screen-quick" class="screen screen--quick">
  <div id="duel-result" class="duel-result" hidden>
    <div id="duel-result-card" class="duel-result-card">
      <p id="duel-result-pending" class="duel-result__pending">Checking result...</p>
      <h2 id="duel-result-word" class="duel-result__word" hidden>WIN</h2>
      <div id="duel-result-rows" class="duel-result__rows" hidden>
        <div class="duel-result__head"><span id="duel-result-score-label">Score</span></div>
        <div class="duel-result__row"><span id="duel-result-name-you">You</span><span id="duel-result-score-you">0</span></div>
        <div class="duel-result__row"><span id="duel-result-name-opponent">Opponent</span><span id="duel-result-score-opponent">0</span></div>
      </div>
      <div id="duel-result-actions" class="duel-result__actions" hidden>
        <button id="btn-duel-result-rematch" type="button" hidden>REMATCH</button>
        <button id="btn-duel-result-back" type="button">Back</button>
        <p id="duel-result-rematch-status" class="duel-result__rematch-status" role="status" hidden></p>
      </div>
    </div>
  </div>
</section>`;

function player(side: string, name: string, score: number) {
  return {
    side: side as 'a' | 'b',
    name,
    score,
    tMs: 0,
    final: 1,
    finished: 1,
    ready: true,
    rematch: false,
  };
}

function match(overrides: Record<string, unknown> = {}) {
  return {
    matchId: 'm-1',
    seed: 1,
    target: 0,
    status: 'finished' as const,
    startAt: 1000,
    endsAt: 301000,
    deadlineAt: 305000,
    you: player('a', 'ALICE', 220),
    opponent: player('b', 'BOB', 180),
    winner: 'a' as 'a' | 'b' | 'draw' | null,
    reason: 'finished',
    rematchClosed: false,
    ...overrides,
  };
}

let active: DuelResultUI | null = null;

beforeEach(() => {
  document.body.innerHTML = MARKUP;
});

afterEach(() => {
  active?.destroy();
  active = null;
  document.body.innerHTML = '';
});

describe('DuelResultUI', () => {
  it('shows only the static Checking result line in pending, with no score', () => {
    const onRematch = vi.fn();
    const onBack = vi.fn();
    const ui = new DuelResultUI({ onRematch, onBack });
    active = ui;
    ui.showPending();
    const root = document.getElementById('duel-result')!;
    const screen = document.getElementById('screen-quick')!;
    const pending = document.getElementById('duel-result-pending')!;
    const word = document.getElementById('duel-result-word')!;
    const rows = document.getElementById('duel-result-rows')!;
    const actions = document.getElementById('duel-result-actions')!;
    expect(root.hidden).toBe(false);
    expect(screen.classList.contains('is-duel-result')).toBe(true);
    expect(pending.hidden).toBe(false);
    expect(pending.textContent).toBe('Checking result...');
    expect(word.hidden).toBe(true);
    expect(rows.hidden).toBe(true);
    expect(actions.hidden).toBe(true);
    expect(document.getElementById('duel-result-score-you')!.textContent).toBe('');
    expect(document.getElementById('duel-result-score-opponent')!.textContent).toBe('');
    expect(document.querySelector('.spinner, [class*="spinner"], [class*="timer"]')).toBeNull();
  });

  it('renders the server word and both rows in order; owner REMATCH and Back call handlers', () => {
    const onRematch = vi.fn();
    const onBack = vi.fn();
    const ui = new DuelResultUI({ onRematch, onBack });
    active = ui;
    const model = duelResultFromMatch(match({ room: true, roomCode: 'ABCD', roundNo: 1 }));
    if (model.status !== 'result') throw new Error('expected result');
    ui.showResult(model);
    expect(document.getElementById('duel-result-word')!.textContent).toBe('WIN');
    expect(document.getElementById('duel-result-word')!.dataset.outcome).toBe('win');
    expect(document.getElementById('duel-result-name-you')!.textContent).toBe('You');
    expect(document.getElementById('duel-result-score-you')!.textContent).toBe('220');
    expect(document.getElementById('duel-result-name-opponent')!.textContent).toBe('BOB');
    expect(document.getElementById('duel-result-score-opponent')!.textContent).toBe('180');
    const rematch = document.getElementById('btn-duel-result-rematch') as HTMLButtonElement;
    const back = document.getElementById('btn-duel-result-back') as HTMLButtonElement;
    expect(rematch.hidden).toBe(false);
    expect(rematch.textContent).toBe('REMATCH');
    expect(back.textContent).toBe('Back');
    expect(rematch.disabled).toBe(false);
    rematch.click();
    back.click();
    expect(onRematch).toHaveBeenCalledTimes(1);
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('shows Player instead of empty names for hidden or missing rows', () => {
    const ui = new DuelResultUI({ onRematch: vi.fn(), onBack: vi.fn() });
    active = ui;
    ui.showResult({
      status: 'result',
      outcome: 'win',
      word: 'WIN',
      rows: [
        { key: 'you', name: '', score: 10, bot: false },
        { key: 'opponent', name: '', score: 5, bot: false },
      ],
      rematchClosed: false,
      rematchWaiting: false,
      rematchRole: 'none',
      rematchStarting: false,
    });
    expect(document.getElementById('duel-result-name-you')!.textContent).toBe('Player');
    expect(document.getElementById('duel-result-name-opponent')!.textContent).toBe('Player');
  });

  it('hides REMATCH in Quick Match and for bot opponents', () => {
    const ui = new DuelResultUI({ onRematch: vi.fn(), onBack: vi.fn() });
    active = ui;
    for (const m of [
      match(),
      match({ room: true, roomCode: 'ABCD', opponent: player('b', 'Computer', 0) }),
      match({ room: true, roomCode: 'ABCD', roomBot: true }),
    ]) {
      const model = duelResultFromMatch(m);
      if (model.status !== 'result') throw new Error('expected result');
      ui.showResult(model);
      const rematch = document.getElementById('btn-duel-result-rematch') as HTMLButtonElement;
      const status = document.getElementById('duel-result-rematch-status') as HTMLElement;
      expect(rematch.hidden).toBe(true);
      expect(rematch.disabled).toBe(true);
      expect(status.hidden).toBe(true);
    }
  });

  it('guest sees static WAITING FOR START with no button; closed hides Rematch and shows Room ended', () => {
    const ui = new DuelResultUI({ onRematch: vi.fn(), onBack: vi.fn() });
    active = ui;
    const guestMatch = match({
      room: true,
      roomCode: 'ABCD',
      you: player('b', 'BOB', 180),
      opponent: player('a', 'ALICE', 220),
      winner: 'a',
    });
    const model = duelResultFromMatch(guestMatch);
    if (model.status !== 'result') throw new Error('expected result');
    ui.showResult(model);
    const rematch = document.getElementById('btn-duel-result-rematch') as HTMLButtonElement;
    const status = document.getElementById('duel-result-rematch-status') as HTMLElement;
    expect(rematch.hidden).toBe(true);
    expect(status.hidden).toBe(false);
    expect(status.textContent).toBe('WAITING FOR START');
    expect(status.dataset.state).toBe('waiting');

    const closed = duelResultFromMatch(match({ room: true, roomCode: 'ABCD', rematchClosed: true }));
    if (closed.status !== 'result') throw new Error('expected result');
    ui.showResult(closed);
    expect(rematch.hidden).toBe(true);
    expect(rematch.disabled).toBe(true);
    expect(status.hidden).toBe(false);
    expect(status.textContent).toBe('Room ended');
    expect(status.dataset.state).toBe('closed');
  });

  it('owner tap shows STARTING… disabled and repeat taps do nothing', () => {
    const onRematch = vi.fn();
    const ui = new DuelResultUI({ onRematch, onBack: vi.fn() });
    active = ui;
    const model = duelResultFromMatch(match({ room: true, roomCode: 'ABCD' }));
    if (model.status !== 'result') throw new Error('expected result');
    ui.showResult(model);
    const rematch = document.getElementById('btn-duel-result-rematch') as HTMLButtonElement;
    ui.setRematchStarting();
    expect(rematch.disabled).toBe(true);
    expect(rematch.textContent).toBe('STARTING…');
    expect(rematch.dataset.state).toBe('starting');
    rematch.click();
    expect(onRematch).not.toHaveBeenCalled();
    ui.setRematchClosed();
    expect(rematch.hidden).toBe(true);
    expect(rematch.disabled).toBe(true);
    const status = document.getElementById('duel-result-rematch-status') as HTMLElement;
    expect(status.hidden).toBe(false);
    expect(status.textContent).toBe('Room ended');
    expect(status.dataset.state).toBe('closed');
  });

  it('shows TIE for equal server scores and the fixed bot label', () => {
    const ui = new DuelResultUI({ onRematch: vi.fn(), onBack: vi.fn() });
    active = ui;
    const tie = duelResultFromMatch(
      match({
        winner: 'draw',
        you: player('a', 'ALICE', 150),
        opponent: player('b', 'BOB', 150),
      }),
    );
    if (tie.status !== 'result') throw new Error('expected result');
    ui.showResult(tie);
    expect(document.getElementById('duel-result-word')!.textContent).toBe('TIE');
    expect(document.getElementById('duel-result-word')!.dataset.outcome).toBe('tie');
    expect(document.getElementById('duel-result-score-you')!.textContent).toBe('150');
    expect(document.getElementById('duel-result-score-opponent')!.textContent).toBe('150');

    const bot = duelResultFromMatch(
      match({
        you: player('a', 'ALICE', 300),
        opponent: player('b', 'Computer', 0),
        winner: 'a',
      }),
    );
    if (bot.status !== 'result') throw new Error('expected result');
    ui.showResult(bot);
    expect(document.getElementById('duel-result-name-opponent')!.textContent).toBe('Computer 电脑玩家');
  });

  it('hides and clears the card, and disables owner REMATCH when the rematch is closed', () => {
    const ui = new DuelResultUI({ onRematch: vi.fn(), onBack: vi.fn() });
    active = ui;
    const closed = duelResultFromMatch(match({ room: true, roomCode: 'ABCD', rematchClosed: true }));
    if (closed.status !== 'result') throw new Error('expected result');
    ui.showResult(closed);
    expect((document.getElementById('btn-duel-result-rematch') as HTMLButtonElement).hidden).toBe(true);
    expect((document.getElementById('btn-duel-result-rematch') as HTMLButtonElement).disabled).toBe(true);
    ui.hide();
    expect(document.getElementById('duel-result')!.hidden).toBe(true);
    expect(document.getElementById('screen-quick')!.classList.contains('is-duel-result')).toBe(false);
    expect(document.getElementById('duel-result-score-you')!.textContent).toBe('');
  });
});
