import { describe, expect, it } from 'vitest';
import { POWER, SHIELD } from '../src/game/config';
import { createQuickPowerupState } from '../src/game/quickPowerups';
import type { QuickMechEvent, QuickMechState } from '../src/game/quickMechanics';
import {
  DuelPowerHud,
  POWER_DURATIONS,
  POWER_ICONS,
  POWER_LABELS,
  POWER_SLOTS,
  effectItemStates,
  formatEffectTimer,
  mechanicTagState,
  scoreChipsState,
} from '../src/ui/duelHud';

function mechFixture(
  phase: QuickMechState['phase'],
  overrides: { banner?: string; progress?: number; warnRemaining?: number } = {},
): QuickMechState {
  const event = {
    index: 3,
    code: 'WG',
    banner: overrides.banner ?? 'MOVING GAP',
  } as unknown as QuickMechEvent;
  return {
    event,
    phase,
    progress: overrides.progress ?? 0.4,
    warnRemaining: overrides.warnRemaining ?? 1.25,
  } as unknown as QuickMechState;
}

function makeRefs(): {
  row: HTMLElement;
  x2: HTMLElement;
  shield: HTMLElement;
  shieldTime: HTMLElement;
  shieldCharge: HTMLElement;
  shieldBar: HTMLElement;
  mechTag: HTMLElement;
  mechText: HTMLElement;
  mechBar: HTMLElement;
} {
  const row = document.createElement('div');
  const x2 = document.createElement('span');
  x2.hidden = true;
  const shield = document.createElement('span');
  shield.hidden = true;
  const shieldTime = document.createElement('span');
  const shieldCharge = document.createElement('span');
  const shieldBar = document.createElement('i');
  const mechTag = document.createElement('div');
  mechTag.hidden = true;
  const mechText = document.createElement('span');
  const mechBar = document.createElement('i');
  return { row, x2, shield, shieldTime, shieldCharge, shieldBar, mechTag, mechText, mechBar };
}

describe('formatEffectTimer', () => {
  it('formats with one decimal, rounded up so an active effect never reads 0.0s', () => {
    expect(formatEffectTimer(4)).toBe('4.0s');
    expect(formatEffectTimer(2.34)).toBe('2.4s');
    expect(formatEffectTimer(0.04)).toBe('0.1s');
    expect(formatEffectTimer(0.001)).toBe('0.1s');
    expect(formatEffectTimer(12.345)).toBe('12.4s');
  });

  it('clamps zero, negative and bad values to 0.0s', () => {
    expect(formatEffectTimer(0)).toBe('0.0s');
    expect(formatEffectTimer(-3)).toBe('0.0s');
    expect(formatEffectTimer(Number.NaN)).toBe('0.0s');
    expect(formatEffectTimer(Number.POSITIVE_INFINITY)).toBe('0.0s');
  });
});

describe('effectItemStates', () => {
  it('exposes all five timed effects plus Aegis with icons and labels', () => {
    const items = effectItemStates({ powers: { slow: 2.5, ghost: 0, magnet: 0, double: 0, freeze: 0 } });
    expect(items.map((i) => i.kind)).toEqual(['slow', 'ghost', 'magnet', 'double', 'freeze', 'aegis']);
    for (const kind of POWER_SLOTS) {
      expect(POWER_ICONS[kind].length).toBeGreaterThan(10);
      expect(POWER_LABELS[kind].length).toBeGreaterThan(2);
      expect(POWER_DURATIONS[kind]).toBeGreaterThan(0);
    }
    expect(POWER_ICONS.bomb.length).toBeGreaterThan(10);
  });

  it('reports active state, remaining time, fraction and expiring window', () => {
    const items = effectItemStates({
      powers: { slow: 2.5, ghost: 0, magnet: POWER.magnetDuration, double: 1.2, freeze: 0 },
    });
    const slow = items.find((i) => i.kind === 'slow')!;
    expect(slow.active).toBe(true);
    expect(slow.remaining).toBe(2.5);
    expect(slow.fraction).toBeCloseTo(2.5 / POWER.slowDuration, 6);
    expect(slow.expiring).toBe(false);

    const ghost = items.find((i) => i.kind === 'ghost')!;
    expect(ghost.active).toBe(false);
    expect(ghost.fraction).toBe(0);
    expect(ghost.expiring).toBe(false);

    const magnet = items.find((i) => i.kind === 'magnet')!;
    expect(magnet.active).toBe(true);
    expect(magnet.fraction).toBeCloseTo(1, 6);
    expect(magnet.expiring).toBe(false);

    const double = items.find((i) => i.kind === 'double')!;
    expect(double.active).toBe(true);
    expect(double.expiring).toBe(true);
    expect(double.expiring).toBe(double.remaining <= POWER.warnSeconds);

    const freeze = items.find((i) => i.kind === 'freeze')!;
    expect(freeze.active).toBe(false);
  });

  it('maps Aegis from shield time and extra shield charges', () => {
    const active = effectItemStates({
      powers: { slow: 0, ghost: 0, magnet: 0, double: 0, freeze: 0 },
      shieldTime: 3,
      shieldCharges: 1.9,
    }).find((i) => i.kind === 'aegis')!;
    expect(active.active).toBe(true);
    expect(active.remaining).toBe(3);
    expect(active.duration).toBe(SHIELD.duration);
    expect(active.fraction).toBeCloseTo(3 / SHIELD.duration, 6);
    expect(active.charge).toBe(1);
    expect(active.icon).toBe(POWER_ICONS.aegis);

    const idle = effectItemStates({
      powers: { slow: 0, ghost: 0, magnet: 0, double: 0, freeze: 0 },
      shieldTime: 0,
      shieldCharges: 2,
    }).find((i) => i.kind === 'aegis')!;
    expect(idle.active).toBe(false);
    expect(idle.charge).toBe(0);
  });

  it('is safe with no source or bad numbers', () => {
    const items = effectItemStates(null);
    expect(items).toHaveLength(6);
    expect(items.every((i) => !i.active && i.fraction === 0)).toBe(true);
    const bad = effectItemStates({
      powers: { slow: Number.NaN, ghost: -1, magnet: Number.POSITIVE_INFINITY, double: 0, freeze: 0 },
      shieldTime: Number.NaN,
      shieldCharges: Number.NaN,
    });
    expect(bad.every((i) => !i.active)).toBe(true);
  });
});

describe('scoreChipsState', () => {
  it('shows x2 only while Double Points is active', () => {
    const off = scoreChipsState({ powers: { slow: 0, ghost: 0, magnet: 0, double: 0, freeze: 0 } });
    expect(off).toMatchObject({ double: false, multiplier: 1, shield: false, charge: 0 });
    const on = scoreChipsState({ powers: { slow: 0, ghost: 0, magnet: 0, double: 0.5, freeze: 0 } });
    expect(on).toMatchObject({ double: true, multiplier: POWER.doubleMultiplier });
  });

  it('shows shield time, clamped fraction and charge only while the shield is up', () => {
    const active = scoreChipsState({
      powers: { slow: 0, ghost: 0, magnet: 0, double: 0, freeze: 0 },
      shieldTime: 4,
      shieldCharges: 2,
    });
    expect(active.shield).toBe(true);
    expect(active.shieldTime).toBe(4);
    expect(active.shieldFraction).toBeCloseTo(4 / SHIELD.duration, 6);
    expect(active.charge).toBe(2);
    const waiting = scoreChipsState({
      powers: { slow: 0, ghost: 0, magnet: 0, double: 0, freeze: 0 },
      shieldTime: 0,
      shieldCharges: 2,
    });
    expect(waiting.shield).toBe(false);
    expect(waiting.charge).toBe(0);
  });
});

describe('mechanicTagState', () => {
  it('is hidden when there is no event or the phase is idle', () => {
    expect(mechanicTagState(null)).toMatchObject({ visible: false, phase: 'idle', text: '' });
    expect(mechanicTagState(mechFixture('idle'))).toMatchObject({ visible: false, phase: 'idle' });
    const noEvent = { phase: 'warning', event: null, progress: 0.5, warnRemaining: 1 } as unknown as QuickMechState;
    expect(mechanicTagState(noEvent).visible).toBe(false);
  });

  it('shows the campaign banner name during warning and active phases', () => {
    const warning = mechanicTagState(mechFixture('warning', { banner: 'MOVING GAP', progress: 0.25 }));
    expect(warning).toMatchObject({
      visible: true,
      text: 'MOVING GAP',
      phase: 'warning',
      urgent: true,
      progress: 0.25,
      warnRemaining: 1.25,
    });
    const active = mechanicTagState(mechFixture('active', { banner: 'LASER INCOMING', progress: 0.75 }));
    expect(active).toMatchObject({
      visible: true,
      text: 'LASER INCOMING',
      phase: 'active',
      urgent: false,
      progress: 0.75,
    });
  });
});

describe('DuelPowerHud DOM controller', () => {
  it('turns on effect pills, score chips and the mechanic tag, then resets cleanly', () => {
    const refs = makeRefs();
    const hud = new DuelPowerHud(refs);
    const powerups = createQuickPowerupState(17);
    powerups.powers.slow = 2.5;
    powerups.powers.double = POWER.doubleDuration;
    powerups.shieldTime = SHIELD.duration;
    powerups.shieldCharges = 2;

    hud.update(powerups, mechFixture('warning'));
    expect(refs.row.querySelectorAll('.fx-pill.is-on')).toHaveLength(3);
    expect(refs.row.querySelector('.fx-pill--slow.is-on .fx-pill__time')?.textContent).toBe('2.5s');
    expect(refs.row.querySelector('.fx-pill--aegis.is-on .fx-pill__charge')?.textContent).toBe('+2');
    expect(refs.row.querySelector('.fx-pill--ghost.is-on')).toBeNull();
    expect(refs.x2.hidden).toBe(false);
    expect(refs.shield.hidden).toBe(false);
    expect(refs.shieldTime.textContent).toBe(formatEffectTimer(SHIELD.duration));
    expect(refs.shieldCharge.textContent).toBe('+2');
    expect(refs.mechTag.hidden).toBe(false);
    expect(refs.mechTag.classList.contains('is-warning')).toBe(true);
    expect(refs.mechText.textContent).toBe('MOVING GAP');

    hud.update(powerups, mechFixture('active', { banner: 'COLLAPSING GAP', progress: 0.5 }));
    expect(refs.mechTag.classList.contains('is-warning')).toBe(false);
    expect(refs.mechTag.classList.contains('is-active')).toBe(true);
    expect(refs.mechText.textContent).toBe('COLLAPSING GAP');
    expect(refs.mechBar.style.transform).toBe('scaleX(0.50)');

    const info = hud.debugInfo();
    expect(info.effectsOn).toEqual(['slow', 'double', 'aegis']);
    expect(info).toMatchObject({ x2: true, shield: true, mechVisible: true, mechLabel: 'COLLAPSING GAP' });

    hud.reset();
    expect(refs.row.querySelectorAll('.fx-pill.is-on')).toHaveLength(0);
    expect(refs.x2.hidden).toBe(true);
    expect(refs.shield.hidden).toBe(true);
    expect(refs.mechTag.hidden).toBe(true);
    expect(hud.debugInfo()).toMatchObject({ effectsOn: [], x2: false, shield: false, mechVisible: false });
  });

  it('handles a light update with no active effects and no mechanic', () => {
    const refs = makeRefs();
    const hud = new DuelPowerHud(refs);
    const powerups = createQuickPowerupState(21);
    hud.update(powerups, null);
    expect(refs.row.querySelectorAll('.fx-pill.is-on')).toHaveLength(0);
    expect(refs.x2.hidden).toBe(true);
    expect(refs.shield.hidden).toBe(true);
    expect(refs.mechTag.hidden).toBe(true);
    expect(refs.mechText.textContent).toBe('');
  });
});
