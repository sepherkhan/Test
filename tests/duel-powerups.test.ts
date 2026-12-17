import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  DUEL_POWERUP_ORDER,
  DUEL_POWERUPS,
  buildDuelPowerState,
  duelAcceptedScore,
  duelBaseScoreForTime,
  duelCooldownRemainingMs,
  duelHudTiming,
  duelPowerEffectWindow,
  duelPowerForSlot,
  evaluateDuelPowerUse,
} from '../src/game/duelPowerups';
import { t } from '../src/game/strings';
import { DuelPowerHudUI, duelPowerBarFraction } from '../src/ui/duelPowerHud';
import { createDuelState, stepDuel } from '../src/game/duelSim';
import { createQuickRun, quickRunScore, stepQuickRun } from '../src/game/quickRun';
import type { DuelPowerStateJson } from '../src/net/duelPowerState';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS = readFileSync(path.join(ROOT, 'src/style.css'), 'utf8');

const START = 1_000_000;

function stateAt(serverNow: number, overrides: Record<string, unknown> = {}): DuelPowerStateJson {
  return buildDuelPowerState({
    matchId: 'm_0123456789abcdef',
    startAt: START,
    endsAt: START + 300_000,
    serverNow,
    viewerId: 'a'.repeat(32),
    side: 'a',
    ownerId: 'a'.repeat(32),
    guestId: 'b'.repeat(32),
    opponentName: 'BOB',
    bot: false,
    uses: [],
    ...overrides,
  }) as DuelPowerStateJson;
}

function useRow(overrides: Record<string, unknown> = {}) {
  return {
    match_id: 'm_0123456789abcdef',
    player_id: 'a'.repeat(32),
    slot_index: 0,
    power: 'shield',
    used_at: START + 20_000,
    starts_at: START + 20_000,
    ends_at: START + 28_000,
    hazards_skipped: 0,
    ended_at: null,
    ...overrides,
  };
}

const DOM_HTML = HTML.replace(/<script[\s\S]*?<\/script>/gi, '');

beforeEach(() => {
  document.body.innerHTML = DOM_HTML;
});

afterEach(() => {
  document.body.innerHTML = '';
});

describe('duel power-up schedule and server HUD state', () => {
  it('uses the exact four colours and cycle order', () => {
    expect(DUEL_POWERUP_ORDER).toEqual(['shield', 'blink', 'slow', 'surge']);
    expect(DUEL_POWERUPS.shield.color).toBe('#35F2FF');
    expect(DUEL_POWERUPS.blink.color).toBe('#FFD36B');
    expect(DUEL_POWERUPS.slow.color).toBe('#8A5CFF');
    expect(DUEL_POWERUPS.surge.color).toBe('#FF3EA5');
    expect(duelPowerForSlot(0)).toBe('shield');
    expect(duelPowerForSlot(1)).toBe('blink');
    expect(duelPowerForSlot(2)).toBe('slow');
    expect(duelPowerForSlot(3)).toBe('surge');
    expect(duelPowerForSlot(4)).toBe('shield');
  });

  it('shows the same current and next slot for both seats at 20..174 s', () => {
    const offsets = [20_000, 42_000, 64_000, 86_000, 108_000, 130_000, 152_000, 174_000];
    for (let i = 0; i < offsets.length; i++) {
      const now = START + offsets[i];
      const a = stateAt(now);
      const b = buildDuelPowerState({
        matchId: 'm_0123456789abcdef',
        startAt: START,
        endsAt: START + 300_000,
        serverNow: now,
        viewerId: 'b'.repeat(32),
        side: 'b',
        ownerId: 'a'.repeat(32),
        guestId: 'b'.repeat(32),
        opponentName: 'ALICE',
        uses: [],
      }) as DuelPowerStateJson;
      expect(a.currentSlot?.kind).toBe(DUEL_POWERUP_ORDER[i % 4]);
      expect(a.nextSlot?.kind).toBe(DUEL_POWERUP_ORDER[(i + 1) % 4]);
      expect(a.currentSlot?.at).toBe(now);
      expect(a.nextSlot?.at).toBe(now + 22_000);
      expect(a.nextSlot?.countdownSec).toBe(22);
      expect(b.currentSlot?.kind).toBe(a.currentSlot?.kind);
      expect(b.nextSlot?.kind).toBe(a.nextSlot?.kind);
      expect(b.nextSlot?.at).toBe(a.nextSlot?.at);
    }
    // Countdown rounds up and clamps to 0 at slot start.
    expect(duelHudTiming(START, START + 19_001).nextSlot?.countdownSec).toBe(23);
    expect(duelHudTiming(START, START + 19_000 + 1).currentSlot?.countdownSec).toBe(1);
    expect(duelHudTiming(START, START + 20_000).currentSlot?.countdownSec).toBe(0);
  });

  it('evaluates early, cooldown, one-per-slot and exact effect windows', () => {
    const playerId = 'a'.repeat(32);
    const early = evaluateDuelPowerUse({
      startAt: START,
      serverNow: START + 18_999,
      playerId,
      slotIndex: 0,
      uses: [],
    });
    expect(early.ok).toBe(false);
    expect(early.error).toBe('early');

    const ok = evaluateDuelPowerUse({
      startAt: START,
      serverNow: START + 19_000,
      playerId,
      slotIndex: 0,
      uses: [],
    });
    expect(ok.ok).toBe(true);
    expect(ok.kind).toBe('shield');
    expect(ok.startsAt).toBe(START + 19_000);
    expect(ok.endsAt).toBe(START + 27_000);

    const uses = [useRow()];
    const cooldown = evaluateDuelPowerUse({
      startAt: START,
      serverNow: START + 34_000,
      playerId,
      slotIndex: 0,
      uses,
    });
    expect(cooldown.ok).toBe(false);
    expect(cooldown.error).toBe('cooldown');
    expect(cooldown.cooldownMs).toBe(1_000);
    expect(duelCooldownRemainingMs('shield', START + 20_000, START + 34_999)).toBe(1);
    expect(duelCooldownRemainingMs('shield', START + 20_000, START + 35_000)).toBe(0);

    const used = evaluateDuelPowerUse({
      startAt: START,
      serverNow: START + 35_000,
      playerId,
      slotIndex: 0,
      uses,
    });
    expect(used.ok).toBe(false);
    expect(used.error).toBe('slot_used');

    const slow = duelPowerEffectWindow('slow', 500);
    expect(slow).toEqual({ startsAt: 570, endsAt: 3_570 });
    const surge = duelPowerEffectWindow('surge', 500);
    expect(surge).toEqual({ startsAt: 500, endsAt: 3_000 });
  });

  it('derives active effect, cooldown fraction and opponent cue from server state', () => {
    const ownEffect = useRow({ slot_index: 1, power: 'blink', used_at: START + 46_000, starts_at: START + 46_000, ends_at: START + 52_000 });
    const foeBlink = useRow({
      player_id: 'b'.repeat(32),
      slot_index: 1,
      power: 'blink',
      used_at: START + 42_000,
      starts_at: START + 42_000,
      ends_at: START + 48_000,
    });
    const snap = stateAt(START + 47_000, { uses: [ownEffect, foeBlink] });
    expect(snap.own.effect?.kind).toBe('blink');
    expect(snap.own.effect?.remainingMs).toBe(5_000);
    expect(snap.own.effect?.fraction).toBeCloseTo(5_000 / 6_000, 4);
    expect(snap.own.canUse).toBe(false);
    expect(snap.opponent.effect?.kind).toBe('blink');
    expect(snap.opponent.effect?.remainingMs).toBe(1_000);

    // Opponent SLOW starts 70 ms after confirm and moves hazards at x0.75.
    const foeSlow = useRow({
      player_id: 'b'.repeat(32),
      slot_index: 2,
      power: 'slow',
      used_at: START + 64_000,
      starts_at: START + 64_070,
      ends_at: START + 67_070,
    });
    const slowSnap = stateAt(START + 64_500, { uses: [foeSlow] });
    expect(slowSnap.own.effect).toBeNull();
    expect(slowSnap.opponent.effect?.kind).toBe('slow');
    expect(slowSnap.opponent.effect?.remainingMs).toBe(2_570);
    expect(slowSnap.opponent.effect?.hazardSpeed).toBe(0.75);
  });

  it('server accepted score only adds SURGE x1.5 inside the 2.5 s window', () => {
    expect(duelBaseScoreForTime(300_000)).toBe(12_212);
    const base = duelBaseScoreForTime(88_000);
    const windows = [
      useRow({
        slot_index: 3,
        power: 'surge',
        used_at: START + 86_000,
        starts_at: START + 86_000,
        ends_at: START + 88_500,
      }),
    ];
    const boosted = duelAcceptedScore(88_000, START, windows);
    const noSurge = duelAcceptedScore(88_000, START, []);
    expect(noSurge).toBe(base);
    expect(boosted).toBeGreaterThan(base);
    expect(boosted).toBeLessThan(base * 1.5);
    // At 86 s exactly before the window no gain is boosted.
    expect(duelAcceptedScore(86_000, START, windows)).toBe(duelBaseScoreForTime(86_000));
  });
});

describe('duel power-up strings and markup', () => {
  it('has exact EN/zh strings within max chars', () => {
    const rows: Array<[string, string, string, number, number]> = [
      ['pu.shield', 'SHIELD', '护盾', 8, 4],
      ['pu.blink', 'BLINK', '闪移', 8, 4],
      ['pu.slow', 'SLOW TIME', '减速', 10, 4],
      ['pu.surge', 'SURGE', '加速', 8, 4],
      ['pu.ready', 'READY', '就绪', 8, 4],
      ['pu.active', 'ACTIVE', '生效中', 8, 4],
      ['pu.cooldown', '{n}s', '{n}秒', 4, 4],
      ['pu.next', 'NEXT', '下一个', 8, 4],
      ['pu.nextIn', 'NEXT IN {n}s', '下一个 {n}秒', 14, 10],
      ['pu.foeActive', 'OPPONENT ACTIVE: {name}', '对手生效中：{name}', 32, 16],
      ['pu.waiting', 'WAITING', '等待中', 8, 4],
      ['pu.tapUse', 'TAP TO USE', '点击使用', 12, 6],
    ];
    for (const [key, en, zh, maxEn, maxZh] of rows) {
      expect(t(key, 'en')).toBe(en);
      expect(t(key, 'zh')).toBe(zh);
      expect(Array.from(en).length).toBeLessThanOrEqual(maxEn);
      expect(Array.from(zh).length).toBeLessThanOrEqual(maxZh);
    }
  });

  it('adds the HUD strip, trigger, active bar and enemy edge to the quick screen', () => {
    for (const id of [
      'duel-pu-hud',
      'duel-pu-badge',
      'duel-pu-name',
      'duel-pu-status',
      'duel-pu-hint',
      'duel-pu-next-label',
      'duel-pu-next-name',
      'duel-pu-next-time',
      'duel-pu-foe',
      'duel-pu-foe-dot',
      'duel-pu-foe-label',
      'duel-pu-foe-time',
      'duel-pu-activebar',
      'duel-pu-activefill',
      'btn-duel-pu',
      'btn-duel-pu-fill',
      'btn-duel-pu-label',
      'btn-duel-pu-time',
      'duel-pu-edge',
    ]) {
      expect(HTML).toContain(`id="${id}"`);
    }
  });

  it('CSS uses exact colours, dimensions, safe areas, static calm/RM and no red', () => {
    for (const hex of ['#35F2FF', '#FFD36B', '#8A5CFF', '#FF3EA5']) expect(CSS).toContain(hex);
    expect(CSS).toContain('height: 44px;');
    expect(CSS).toContain('width: min(360px, 96%);');
    expect(CSS).toContain('top: calc(var(--quick-hud-h) + var(--safe-top) + 8px);');
    expect(CSS).toContain('width: 96px;');
    expect(CSS).toContain('width: 72px;');
    expect(CSS).toContain('min-width: 44px;');
    expect(CSS).toContain('border-radius: 20px;');
    expect(CSS).toContain('border: 3px solid var(--pu-color);');
    expect(CSS).toContain('height: 4px;');
    expect(CSS).toContain('inset 0 0 0 2px');
    expect(CSS).toContain('width: 28px;');
    expect(CSS).toContain('width: 2px;');
    expect(CSS).toContain('opacity: 0.4;');
    expect(CSS).toContain("data-calm='true'");
    expect(CSS).toContain("data-reduce-motion='true'");
    expect(CSS).toContain('prefers-reduced-motion: reduce');
    expect(CSS).toContain('--pu-glow: 0.22;');
    expect(CSS).toContain('--pu-glow: 0.1;');
    const triggerBlock = CSS.slice(CSS.indexOf('.duel-pu-trigger {'), CSS.indexOf('.duel-pu-trigger__fill'));
    expect(triggerBlock).toContain('--pu-glow: 0.22;');
    expect(CSS).toContain('max-width: 66%;');
    expect(CSS).toContain('letter-spacing: -0.05em;');
    expect(CSS).toContain("#app[data-calm='true'] .duel-pu-trigger.is-active");
    expect(CSS).toContain("#app[data-reduce-motion='true'] .duel-pu-trigger.is-active");
    const block = CSS.slice(CSS.indexOf('DUEL POWER-UP HUD'), CSS.indexOf('DAILY HUB (feature/daily-hub)'));
    expect(block).not.toMatch(/@keyframes|animation:\s*(?!none\b)[a-z]/i);
    expect(block).not.toMatch(/#ff0000|#f00\b|rgb\(255,\s*0,\s*0/i);
  });
});

describe('duel power-up HUD DOM', () => {
  let ui: DuelPowerHudUI | null = null;
  let uses = 0;

  beforeEach(() => {
    document.body.innerHTML = DOM_HTML;
    const app = document.getElementById('app');
    if (app) {
      app.dataset.calm = 'false';
      app.dataset.reduceMotion = 'false';
    }
    uses = 0;
    ui = new DuelPowerHudUI({ onUse: () => { uses++; } });
    ui.show();
  });

  afterEach(() => {
    ui?.destroy();
    ui = null;
  });

  const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

  it('shows READY, enables one tap and shows NEXT with server seconds', () => {
    const snap = stateAt(START + 20_000);
    ui!.render(snap);
    expect(el('duel-pu-hud').hidden).toBe(false);
    expect(el('duel-pu-name').textContent).toBe('SHIELD');
    expect(el('duel-pu-status').textContent).toBe('READY');
    expect(el('duel-pu-hint').textContent).toBe('TAP TO USE');
    expect(el('duel-pu-next-label').textContent).toBe('NEXT');
    expect(el('duel-pu-next-name').textContent).toBe('BLINK');
    expect(el('duel-pu-next-time').textContent).toBe('NEXT IN 22s');
    expect(el('duel-pu-hud').dataset.power).toBe('shield');
    expect(el('btn-duel-pu').dataset.power).toBe('shield');
    expect(el('btn-duel-pu').disabled).toBe(false);
    el<HTMLButtonElement>('btn-duel-pu').click();
    expect(uses).toBe(1);
    // Cooldown disables the button and shows bottom-up fill with seconds left.
    const cooling = stateAt(START + 29_000, { uses: [useRow()] });
    ui!.render(cooling);
    expect(el('btn-duel-pu').disabled).toBe(true);
    expect(el('btn-duel-pu').dataset.state).toBe('cooldown');
    expect(el('btn-duel-pu').style.getPropertyValue('--pu-fill')).toBe('0.6000');
    expect(el('btn-duel-pu-time').textContent).toBe('6s');
    el<HTMLButtonElement>('btn-duel-pu').click();
    expect(uses).toBe(1);
  });

  it('freezes numbers and shows WAITING when no server update arrives for 1,000 ms', () => {
    const snap = stateAt(START + 20_000);
    ui!.render(snap);
    const nextBefore = el('duel-pu-next-time').textContent;
    const statusBefore = el('duel-pu-status').textContent;
    ui!.render(snap, { stale: true });
    expect(el('duel-pu-status').textContent).toBe('WAITING');
    expect(statusBefore).toBe('READY');
    expect(el('duel-pu-next-time').textContent).toBe(nextBefore);
    expect(el('duel-pu-hud').hidden).toBe(false);
    expect(el('btn-duel-pu').disabled).toBe(true);
  });

  it('shows ACTIVE bar, active ring and the opponent cue with colour dot and edge bar', () => {
    const own = useRow({
      slot_index: 1,
      power: 'blink',
      used_at: START + 42_000,
      starts_at: START + 42_000,
      ends_at: START + 48_000,
    });
    const foe = useRow({
      player_id: 'b'.repeat(32),
      slot_index: 1,
      power: 'blink',
      used_at: START + 42_000,
      starts_at: START + 42_000,
      ends_at: START + 48_000,
    });
    const snap = stateAt(START + 45_000, { uses: [own, foe] });
    ui!.render(snap);
    expect(el('duel-pu-status').textContent).toBe('ACTIVE');
    expect(el('duel-pu-activebar').hidden).toBe(false);
    expect(el('duel-pu-activebar').dataset.power).toBe('blink');
    expect(Number(el('duel-pu-activebar').style.getPropertyValue('--pu-bar'))).toBeCloseTo(0.5, 3);
    expect(el('btn-duel-pu').classList.contains('is-active')).toBe(true);
    expect(el('btn-duel-pu').style.getPropertyValue('--pu-effect-color')).toBe('#FFD36B');
    expect(el('duel-pu-foe').hidden).toBe(false);
    expect(el('duel-pu-foe').dataset.power).toBe('blink');
    expect(el('duel-pu-foe-label').textContent).toBe('OPPONENT ACTIVE: BLINK');
    expect(el('duel-pu-foe-time').textContent).toBe('3s');
    expect(el('duel-pu-edge').hidden).toBe(false);
    expect(el('duel-pu-edge').dataset.power).toBe('blink');
    ui!.render(snap, { locale: 'zh' });
    expect(el('duel-pu-foe-label').textContent).toBe('对手生效中：闪移');
  });

  it('formats zh strings and steps the Reduce Motion bar in 1 s jumps', () => {
    const snap = stateAt(START + 20_000, { uses: [useRow()] });
    ui!.render(snap, { locale: 'zh' });
    expect(el('duel-pu-name').textContent).toBe('护盾');
    expect(el('duel-pu-status').textContent).toBe('生效中');
    expect(el('duel-pu-next-label').textContent).toBe('下一个');
    expect(el('duel-pu-next-name').textContent).toBe('闪移');
    expect(el('duel-pu-next-time').textContent).toBe('下一个 22秒');
    const effect = snap.own.effect!;
    expect(duelPowerBarFraction(effect, false)).toBe(1);
    expect(duelPowerBarFraction({ ...effect, remainingMs: 7_900, fraction: 0.9875 }, true)).toBe(1);
    expect(duelPowerBarFraction({ ...effect, remainingMs: 7_000, fraction: 0.875 }, true)).toBe(0.875);
  });

  it('no new save key or sound call is added for power-ups', () => {
    const files = [
      'hosting/duel-powerups.js',
      'src/game/duelPowerups.ts',
      'src/ui/duelPowerHud.ts',
      'src/net/duelPowerState.ts',
    ];
    for (const file of files) {
      const text = readFileSync(path.join(ROOT, file), 'utf8');
      expect(text).not.toMatch(/localStorage|sessionStorage|STORAGE_KEYS/);
      expect(text).not.toMatch(/audio\.play|playSound/);
    }
    const game = readFileSync(path.join(ROOT, 'src/game/game.ts'), 'utf8');
    const start = game.indexOf('private async duelPowerUse');
    const end = game.indexOf('private duelPowerStepAt', start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    expect(game.slice(start, end)).not.toContain('audio.play');
    expect(game.slice(start, end)).not.toMatch(/localStorage|sessionStorage|STORAGE_KEYS/);
  });
});

describe('live effect simulation', () => {
  it('SHIELD blocks hits, BLINK skips at most two hazards', () => {
    const hit = () => {
      const sim = createDuelState(7);
      sim.hazards.push({
        id: 1,
        kind: 'block',
        x: sim.player.x,
        y: sim.player.y,
        prevX: sim.player.x,
        prevY: sim.player.y,
        w: 120,
        h: 40,
        vx: 0,
        vy: 0,
        phase: 0,
      });
      return sim;
    };
    const shielded = hit();
    stepDuel(shielded, { axis: 0, dragTargetX: null, snap: false }, { shield: true });
    expect(shielded.mode).toBe('running');
    expect(shielded.hazards).toHaveLength(0);

    const blinked = hit();
    let skips = 0;
    const blink = { blinkSkipsRemaining: 2, onBlinkSkip: () => { skips++; } };
    stepDuel(blinked, { axis: 0, dragTargetX: null, snap: false }, blink);
    expect(blinked.mode).toBe('running');
    expect(blink.blinkSkipsRemaining).toBe(1);
    expect(skips).toBe(1);

    // Third hit with no skips left kills the player.
    blinked.hazards.push({
      id: 2,
      kind: 'block',
      x: blinked.player.x,
      y: blinked.player.y,
      prevX: blinked.player.x,
      prevY: blinked.player.y,
      w: 120,
      h: 40,
      vx: 0,
      vy: 0,
      phase: 0,
    });
    stepDuel(blinked, { axis: 0, dragTargetX: null, snap: false }, { blinkSkipsRemaining: 0 });
    expect(blinked.mode).toBe('dead');
  });

  it('SLOW TIME moves hazards at x0.75 and SURGE multiplies score gain by x1.5', () => {
    const runA = createDuelState(11);
    const runB = createDuelState(11);
    runA.hazards.push({ id: 1, kind: 'block', x: 500, y: 100, prevX: 500, prevY: 100, w: 120, h: 40, vx: 0, vy: 300, phase: 0 });
    runB.hazards.push({ id: 1, kind: 'block', x: 500, y: 100, prevX: 500, prevY: 100, w: 120, h: 40, vx: 0, vy: 300, phase: 0 });
    stepDuel(runA, { axis: 0, dragTargetX: null, snap: false }, { hazardSpeed: 1 });
    stepDuel(runB, { axis: 0, dragTargetX: null, snap: false }, { hazardSpeed: 0.75 });
    const dyA = runA.hazards[0].y - 100;
    const dyB = runB.hazards[0].y - 100;
    expect(dyB / dyA).toBeCloseTo(0.75, 5);

    const base = createQuickRun(5);
    const surged = createQuickRun(5);
    const input = { axis: 0, dragTargetX: null, snap: false };
    for (let i = 0; i < 30; i++) {
      stepQuickRun(base, input);
      stepQuickRun(surged, input, { scoreMultiplier: 1.5 });
    }
    // Small early score: 30 steps at 12 pts/s = 6 points base.
    expect(quickRunScore(base)).toBeGreaterThan(0);
    expect(quickRunScore(surged)).toBeGreaterThanOrEqual(Math.floor(quickRunScore(base) * 1.5) - 1);
  });
});
