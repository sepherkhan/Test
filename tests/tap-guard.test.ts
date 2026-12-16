import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { RISKY_TAP_GUARD_MS, TapGuard } from '../src/game/tapGuard';

const read = (...parts: string[]): string => readFileSync(path.join(process.cwd(), ...parts), 'utf8');

describe('risky button retrigger guard', () => {
  it('blocks a second tap about 45 ms later and allows the next tap after the window', () => {
    expect(RISKY_TAP_GUARD_MS).toBe(45);
    let now = 1000;
    const guard = new TapGuard(45, () => now);

    expect(guard.allow()).toBe(true);
    now = 1044;
    expect(guard.allow()).toBe(false);
    now = 1045;
    expect(guard.allow()).toBe(false);
    now = 1046;
    expect(guard.allow()).toBe(true);
    now = 1091;
    expect(guard.allow()).toBe(false);
    now = 1092;
    expect(guard.allow()).toBe(true);
  });

  it('is wired into crate open and shop buy/equip paths', () => {
    const loot = read('src', 'ui', 'loot.ts');
    expect(loot).toMatch(/openGuard\.allow\(\)/);

    const shop = read('src', 'ui', 'shop.ts');
    expect(shop).toMatch(/actionGuard\.allow\(\)/);

    const game = read('src', 'game', 'game.ts');
    expect(game).toMatch(/lootTapGuard\.allow\(\)/);
    expect(game).toMatch(/buyTapGuard\.allow\(\)/);
    expect(game).toMatch(/equipTapGuard\.allow\(\)/);
  });
});
