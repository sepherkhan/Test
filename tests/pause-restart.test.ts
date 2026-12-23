import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Game } from '../src/game/game';
import { addQuestDodge } from '../src/game/quests';
import { translateToZh } from '../src/i18n';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const FIRST_RUN_CSS = readFileSync(path.join(ROOT, 'src/firstRun.css'), 'utf8');
const BODY = HTML.match(/<body[^>]*>([\s\S]*?)<\/body>/)?.[1] ?? '';
const MARKUP = BODY.replace(/<script[\s\S]*?<\/script>/g, '');
const DAY = '2026-12-17';

let game: Game | null = null;
let frameClock = 0;

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
}

function click(id: string): void {
  byId(id).click();
}

function disposeGame(): void {
  if (game) {
    try {
      game.destroy();
    } catch {
      /* ignore */
    }
    game = null;
  }
  document.body.innerHTML = '';
}

function freshMenu(): Game {
  window.localStorage.clear();
  window.localStorage.setItem('nd.tour.done', '1');
  document.body.innerHTML = MARKUP;
  game = new Game();
  if (game.debugState().screen === 'launch') click('btn-launch-start');
  expect(game.debugState().screen).toBe('menu');
  return game;
}

function stepFrames(g: Game, count: number, dtMs = 16): void {
  const frame = (g as unknown as { frame: (now: number) => void }).frame.bind(g);
  for (let i = 0; i < count; i++) {
    frameClock = Math.max(frameClock + dtMs, performance.now() + dtMs);
    frame(frameClock);
  }
}

function waitForScreen(g: Game, expected: string, max = 180): void {
  for (let i = 0; i < max && g.debugState().screen !== expected; i++) stepFrames(g, 1, 16);
  expect(g.debugState().screen).toBe(expected);
}

function openAndConfirmRestart(g: Game): void {
  click('btn-pause');
  expect(g.debugState().screen).toBe('paused');
  expect(byId('btn-restart-pause').hidden).toBe(false);
  click('btn-restart-pause');
  expect(g.debugState().screen).toBe('paused');
  expect(byId('pause-confirm').hidden).toBe(false);
  expect(byId('screen-pause').classList.contains('is-confirming')).toBe(true);
  click('btn-restart-confirm');
}

function expectCleanRestart(g: Game, startState: ReturnType<Game['debugState']>): void {
  const st = g.debugState();
  expect(st.screen).toBe('playing');
  expect(st.score).toBe(0);
  expect(st.time).toBe(0);
  expect(st.combo).toBe(0);
  expect(st.feverTime).toBe(0);
  expect(st.playerX).toBe(startState.playerX);
  expect(st.playerY).toBe(startState.playerY);
  expect(st.obstacles).toHaveLength(0);
  expect(st.pickups).toHaveLength(0);
  expect(st.ready).toBe(0);
  expect(st.revive.phase).toBe('idle');
  expect(st.runCommitted).toBe(false);
  expect(st.runResult).toBeNull();
  expect(byId('countdown').textContent).toBe('');
  expect(byId('pause-confirm').hidden).toBe(true);
  expect(byId('screen-pause').classList.contains('show')).toBe(false);
  expect(byId('screen-pause').classList.contains('is-confirming')).toBe(false);
  expect(byId('btn-restart-pause').hidden).toBe(true);
}

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 16; i++) await Promise.resolve();
}

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  document.body.innerHTML = '';
  frameClock = 0;
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} });
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
    const noop = () => {};
    const gradient = () => ({ addColorStop: noop });
    return new Proxy(
      {
        measureText: (t: string) => ({ width: t.length * 8 }),
        createLinearGradient: gradient,
        createRadialGradient: gradient,
        createPattern: () => null,
        getLineDash: () => [],
        setTransform: noop,
        clearRect: noop,
        save: noop,
        restore: noop,
        translate: noop,
        rotate: noop,
        scale: noop,
        beginPath: noop,
        closePath: noop,
        moveTo: noop,
        lineTo: noop,
        arc: noop,
        arcTo: noop,
        ellipse: noop,
        quadraticCurveTo: noop,
        bezierCurveTo: noop,
        rect: noop,
        fill: noop,
        stroke: noop,
        fillRect: noop,
        strokeRect: noop,
        clip: noop,
        drawImage: noop,
        setLineDash: noop,
      },
      { get: (target, prop) => (prop in target ? target[prop as keyof typeof target] : noop), set: () => true },
    ) as unknown as CanvasRenderingContext2D;
  });
});

afterEach(() => {
  disposeGame();
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Pass F pause-menu Restart', () => {
  it('(a) campaign Restart keeps SPARKS, quest progress, daily counters and achievements', () => {
    const g = freshMenu();
    g.debugSetToday(DAY);
    g.debugMergeSave({ sparks: 4321, best: 777 });
    addQuestDodge(4, DAY);
    g.debugStartLevel(2);
    expect(g.debugState().screen).toBe('playing');
    g.debugGod();
    g.debugSetScore(900);
    g.debugSetTime(12);
    g.debugSetCombo(7);
    stepFrames(g, 40);

    click('btn-pause');
    expect(g.debugState().screen).toBe('paused');
    expect(byId('btn-restart-pause').hidden).toBe(false);
    const before = g.debugState();
    const saved = {
      sparks: before.save.sparks,
      daily: JSON.stringify(before.save.daily),
      statsRuns: before.save.stats.runs,
      sparksEarned: before.save.stats.sparksEarned,
      best: before.save.best,
      achievements: JSON.stringify(before.campaign.achievements),
      quests: JSON.stringify(before.quests.view),
      questProg: JSON.stringify(before.quests.prog),
      questRunId: before.quests.runId,
      saveVersion: before.save.v,
    };
    expect(saved.questProg).toContain('"dodge":4');
    expect(before.quests.prog.run).toBe(0);

    click('btn-restart-pause');
    expect(g.debugState().screen).toBe('paused');
    expect(byId('pause-confirm').hidden).toBe(false);
    click('btn-restart-confirm');

    expectCleanRestart(g, before);
    const after = g.debugState();
    expect(after.activeLevel).toBe(2);
    expect(after.save.sparks).toBe(saved.sparks);
    expect(JSON.stringify(after.save.daily)).toBe(saved.daily);
    expect(after.save.stats.runs).toBe(saved.statsRuns);
    expect(after.save.stats.sparksEarned).toBe(saved.sparksEarned);
    expect(after.save.best).toBe(saved.best);
    expect(JSON.stringify(after.campaign.achievements)).toBe(saved.achievements);
    expect(JSON.stringify(after.quests.view)).toBe(saved.quests);
    expect(JSON.stringify(after.quests.prog)).toBe(saved.questProg);
    expect(after.quests.runId).not.toBe(saved.questRunId);
    expect(after.save.v).toBe(saved.saveVersion);
    // The old run never reached a result: no commit, no run count, no quest run credit.
    expect(after.runCommitted).toBe(false);
    expect(after.quests.prog.run).toBe(0);
  });

  it('(b) hides Restart in Duel and never opens the confirm sheet there', () => {
    const g = freshMenu();
    expect(g.debugDuelStart('setter', 1234)).toBe(true);
    expect(g.debugState().screen).toBe('duel-run');
    click('btn-duel-pause');
    expect(g.debugState().screen).toBe('duel-paused');
    expect(byId('duel-pause-card').hidden).toBe(false);
    expect(byId('screen-pause').classList.contains('show')).toBe(false);
    expect(byId('btn-restart-pause').hidden).toBe(true);
    expect(byId('duel-pause-card').querySelector('#btn-restart-pause')).toBeNull();
    click('btn-restart-pause');
    expect(byId('pause-confirm').hidden).toBe(true);
    expect(g.debugState().screen).toBe('duel-paused');
  });

  it('(b) hides Restart in Quick Match and never opens the confirm sheet there', () => {
    const g = freshMenu();
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})));
    click('btn-quick');
    expect(g.debugState().screen).toBe('quick');
    expect(byId('screen-quick').classList.contains('show')).toBe(true);
    expect(byId('btn-restart-pause').hidden).toBe(true);
    expect(byId('screen-pause').classList.contains('show')).toBe(false);
    expect(byId('screen-quick').querySelector('#btn-restart-pause')).toBeNull();
    click('btn-restart-pause');
    expect(byId('pause-confirm').hidden).toBe(true);
    expect(g.debugState().screen).toBe('quick');
  });

  it('(b) hides Restart in practice and in a revive offer/countdown', () => {
    const g = freshMenu();
    g.debugMergeCampaign({ levels: { '15': { cleared: true, stars: 3, best: 1 } }, lateUnlocked: false });
    expect(g.debugStartPractice(15)).toBe(true);
    click('btn-pause');
    expect(g.debugState().screen).toBe('paused');
    expect(byId('btn-restart-pause').hidden).toBe(true);
    click('btn-restart-pause');
    expect(byId('pause-confirm').hidden).toBe(true);
    click('btn-resume');
    expect(g.debugState().screen).toBe('playing');

    disposeGame();
    const g2 = freshMenu();
    g2.debugMergeSave({ sparks: 600 });
    click('btn-start');
    expect(g2.debugState().screen).toBe('playing');
    g2.debugKill(120);
    waitForScreen(g2, 'gameover');
    expect(g2.debugState().revive.phase).toBe('offered');
    expect(byId('btn-restart-pause').hidden).toBe(true);
    click('btn-restart-pause');
    expect(byId('pause-confirm').hidden).toBe(true);
    expect(g2.debugState().screen).toBe('gameover');

    // Start the paid revive countdown through the same handler the card button uses.
    const uiHandlers = (g2 as unknown as { ui: { handlers: { onRevive: (w: 'over' | 'fail') => void } } }).ui.handlers;
    uiHandlers.onRevive('over');
    expect(g2.debugState().revive.phase).toBe('countdown');
    const scoreBefore = g2.debugState().score;
    byId('btn-restart-confirm').click();
    expect(g2.debugState().screen).toBe('gameover');
    expect(g2.debugState().revive.phase).toBe('countdown');
    expect(g2.debugState().score).toBe(scoreBefore);
  });

  it('(c) two Infinite restarts in a row leave a clean run each time', () => {
    const g = freshMenu();
    click('btn-start');
    expect(g.debugState().screen).toBe('playing');
    const startState = g.debugState();
    const engine = (g as unknown as { engine: { player: { x: number; y: number } } }).engine;

    g.debugGod();
    g.debugSetScore(1111);
    g.debugSetTime(14);
    g.debugSetCombo(6);
    engine.player.x = startState.playerX - 120;
    stepFrames(g, 30);
    openAndConfirmRestart(g);
    expectCleanRestart(g, startState);

    g.debugGod();
    g.debugSetScore(2222);
    g.debugSetTime(22);
    g.debugSetCombo(11);
    engine.player.x = startState.playerX + 140;
    stepFrames(g, 30);
    openAndConfirmRestart(g);
    expectCleanRestart(g, startState);
    expect(g.debugState().coins).toBe(0);
  });

  it('shows the confirm sheet with the exact copy, Cancel closes it, and double taps are ignored', () => {
    const g = freshMenu();
    click('btn-start');
    g.debugSetScore(888);
    g.debugSetTime(9);
    click('btn-pause');
    const runIdBefore = g.debugState().quests.runId;

    click('btn-restart-pause');
    click('btn-restart-pause');
    expect(g.debugState().screen).toBe('paused');
    expect(byId('pause-confirm').hidden).toBe(false);
    expect(byId('pause-confirm-title').textContent).toContain('Restart run?');
    expect(byId('pause-confirm-title').textContent).toContain('重新开始本局？');
    expect(byId('pause-confirm-note').textContent).toContain("Restarting loses this run's score.");
    expect(byId('pause-confirm-note').textContent).toContain('重新开始将放弃本局分数。');
    expect(byId('btn-restart-cancel').textContent).toContain('Cancel');
    expect(byId('btn-restart-cancel').textContent).toContain('取消');

    click('btn-restart-cancel');
    expect(byId('pause-confirm').hidden).toBe(true);
    expect(byId('screen-pause').classList.contains('is-confirming')).toBe(false);
    expect(g.debugState().screen).toBe('paused');
    expect(g.debugState().score).toBe(888);
    expect(g.debugState().time).toBe(9);
    expect(g.debugState().quests.runId).toBe(runIdBefore);

    // Confirm twice in a row: the second tap must not start a second run.
    click('btn-restart-pause');
    click('btn-restart-confirm');
    expect(g.debugState().screen).toBe('playing');
    const runIdAfter = g.debugState().quests.runId;
    expect(runIdAfter).not.toBe(runIdBefore);
    click('btn-restart-confirm');
    expect(g.debugState().quests.runId).toBe(runIdAfter);
    expect(g.debugState().screen).toBe('playing');
  });

  it('abandons the old run ticket on confirm and arms a new ticket for the new run', async () => {
    const g = freshMenu();
    g.debugSetApiBase('https://api.example.test');
    let resolveOld: ((res: Response) => void) | null = null;
    let resolveNew: ((res: Response) => void) | null = null;
    let starts = 0;
    const fetchMock = vi.fn((url: unknown) => {
      if (String(url).endsWith('/api/runs/start')) {
        starts++;
        if (starts === 1) return new Promise<Response>((resolve) => (resolveOld = resolve));
        if (starts === 2) return new Promise<Response>((resolve) => (resolveNew = resolve));
      }
      return Promise.resolve(
        new Response(JSON.stringify({ ok: false, error: 'not_found' }), {
          status: 404,
          headers: { 'content-type': 'application/json' },
        }),
      );
    });
    vi.stubGlobal('fetch', fetchMock);
    click('btn-start');
    expect(g.debugState().screen).toBe('playing');
    expect(starts).toBe(1);

    openAndConfirmRestart(g);
    expect(g.debugState().screen).toBe('playing');
    expect(starts).toBe(2);

    const board = (g as unknown as { board: { runTicket: { id: string; seed: number; simVersion: number } | null; takeRunTicket(): string | undefined } }).board;
    resolveOld?.(
      new Response(JSON.stringify({ ok: true, runId: 'run_old', id: 'run_old', seed: 11, simVersion: 1 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    await flushMicrotasks();
    expect(board.runTicket).toBeNull();

    resolveNew?.(
      new Response(JSON.stringify({ ok: true, runId: 'run_new', id: 'run_new', seed: 22, simVersion: 1 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    await flushMicrotasks();
    expect(board.runTicket).toEqual({ id: 'run_new', seed: 22, simVersion: 1 });
    expect(board.takeRunTicket()).toBe('run_new');
  });

  it('ships the required markup, order, strings and static sizing rules', () => {
    expect(HTML).toContain('id="btn-restart-pause"');
    expect(HTML).toContain('id="pause-confirm"');
    expect(HTML).toMatch(/id="btn-restart-pause"[^>]*hidden/);
    expect(HTML).toContain('Restart run?');
    expect(HTML).toContain('重新开始本局？');
    expect(HTML).toContain("Restarting loses this run's score.");
    expect(HTML).toContain('重新开始将放弃本局分数。');
    expect(HTML).toContain('>Restart</span> <span lang="zh-CN">重新开始</span>');

    const actions = HTML.slice(HTML.indexOf('pause-actions'), HTML.indexOf('pause-utility-row'));
    expect(actions.indexOf('id="btn-resume"')).toBeGreaterThan(-1);
    expect(actions.indexOf('id="btn-resume"')).toBeLessThan(actions.indexOf('id="btn-restart-pause"'));
    expect(actions.indexOf('id="btn-restart-pause"')).toBeLessThan(actions.indexOf('id="btn-menu-pause"'));
    const confirm = HTML.slice(HTML.indexOf('id="pause-confirm"'));
    expect(confirm.indexOf('id="btn-restart-cancel"')).toBeGreaterThan(-1);
    expect(confirm.indexOf('id="btn-restart-cancel"')).toBeLessThan(confirm.indexOf('id="btn-restart-confirm"'));

    expect(FIRST_RUN_CSS).toMatch(/\.pause-card \.pause-actions\s*\{[^}]*gap:\s*12px/s);
    expect(FIRST_RUN_CSS).toMatch(/#btn-restart-pause\.pause-row-btn[^{]*\{[^}]*height:\s*48px[^}]*min-height:\s*48px/s);
    expect(FIRST_RUN_CSS).toMatch(/#btn-restart-pause\.pause-row-btn\[hidden\]\s*\{[^}]*display:\s*none/s);
    expect(FIRST_RUN_CSS).toMatch(/\.pause-confirm__actions\s*\{[^}]*flex-direction:\s*row[^}]*gap:\s*12px/s);
    expect(FIRST_RUN_CSS).toMatch(/\.pause-confirm__btn\s*\{[^}]*height:\s*48px[^}]*min-height:\s*48px/s);
    expect(FIRST_RUN_CSS).toContain("data-reduce-motion='true'");
    expect(FIRST_RUN_CSS).toContain("data-calm='true'");

    expect(translateToZh('Restart')).toBe('重新开始');
    expect(translateToZh('Restart run?')).toBe('重新开始本局？');
    expect(translateToZh("Restarting loses this run's score.")).toBe('重新开始将放弃本局分数。');
    expect(translateToZh('Cancel')).toBe('取消');
  });
});
