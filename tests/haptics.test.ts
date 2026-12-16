import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { hapticsAvailable, haptic } from '../src/haptics';

type CapGlobal = typeof globalThis & { Capacitor?: unknown };

function setCapacitor(value: unknown): void {
  if (value === undefined) {
    delete (globalThis as CapGlobal).Capacitor;
  } else {
    (globalThis as CapGlobal).Capacitor = value;
  }
}

describe('haptics helper', () => {
  beforeEach(() => setCapacitor(undefined));
  afterEach(() => setCapacitor(undefined));

  it('does nothing quietly when the Capacitor Haptics plugin is absent', () => {
    expect(hapticsAvailable()).toBe(false);
    expect(haptic(10)).toBe(false);
    expect(haptic(24, true)).toBe(false);
    expect(() => haptic(0)).not.toThrow();
  });

  it('does nothing when disabled even if the plugin exists', () => {
    const calls: unknown[] = [];
    setCapacitor({
      Plugins: {
        Haptics: {
          impact: (opts: unknown) => {
            calls.push(opts);
            return Promise.resolve();
          },
        },
      },
    });
    expect(hapticsAvailable()).toBe(true);
    expect(haptic(10, false)).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it('does nothing on the web platform even if a web Haptics proxy exists', () => {
    let calls = 0;
    setCapacitor({
      isNativePlatform: () => false,
      Plugins: {
        Haptics: {
          impact: () => {
            calls++;
            return Promise.resolve();
          },
        },
      },
    });
    expect(hapticsAvailable()).toBe(false);
    expect(haptic(10)).toBe(false);
    expect(calls).toBe(0);
  });

  it('uses the native Capacitor Haptics plugin when on a native platform', () => {
    const calls: Array<{ style: string }> = [];
    setCapacitor({
      isNativePlatform: () => true,
      Plugins: {
        Haptics: {
          impact: (opts: { style: string }) => {
            calls.push(opts);
            return Promise.resolve();
          },
        },
      },
    });
    expect(hapticsAvailable()).toBe(true);
    expect(haptic(12)).toBe(true);
    expect(calls).toEqual([{ style: 'MEDIUM' }]);
  });

  it('maps durations to Capacitor impact styles', () => {
    const calls: Array<{ style: string }> = [];
    setCapacitor({
      Plugins: {
        Haptics: {
          impact: (opts: { style: string }) => {
            calls.push(opts);
            return Promise.resolve();
          },
        },
      },
    });
    expect(haptic(5)).toBe(true);
    expect(haptic(12)).toBe(true);
    expect(haptic(24)).toBe(true);
    expect(calls.map((c) => c.style)).toEqual(['LIGHT', 'MEDIUM', 'HEAVY']);
  });

  it('falls back to plugin vibrate when impact is missing', () => {
    const calls: Array<{ duration: number }> = [];
    setCapacitor({
      Plugins: {
        Haptics: {
          vibrate: (opts: { duration: number }) => {
            calls.push(opts);
          },
        },
      },
    });
    expect(haptic(9)).toBe(true);
    expect(calls).toEqual([{ duration: 9 }]);
  });

  it('never throws when the plugin rejects or throws', () => {
    setCapacitor({
      Plugins: {
        Haptics: {
          impact: () => Promise.reject(new Error('no taptic engine')),
        },
      },
    });
    expect(() => haptic(10)).not.toThrow();
    expect(haptic(10)).toBe(true);

    setCapacitor({
      Plugins: {
        Haptics: {
          impact: () => {
            throw new Error('bridge missing');
          },
        },
      },
    });
    expect(haptic(10)).toBe(false);
    expect(hapticsAvailable()).toBe(true);

    setCapacitor({ Plugins: { Haptics: {} } });
    expect(hapticsAvailable()).toBe(false);
    expect(haptic(10)).toBe(false);
  });
});
