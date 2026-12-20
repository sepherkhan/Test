import { vi } from 'vitest';
import type { GameEngine } from '../../src/game/engine';
import { SaveStore } from '../../src/game/save';
import type { LootUI } from '../../src/ui/loot';
import type { UI } from '../../src/ui/ui';

export interface CalmMotionTarget {
  app?: HTMLElement | null;
  engine?: GameEngine;
  ui?: UI;
  loot?: LootUI;
  softer?: boolean;
}

/**
 * Store Reduce Motion and Calm Play as on before a Game or UI boots.
 * Use with stubSystemReduceMotion so the system media query also reports Reduce Motion.
 */
export function seedCalmMotionForBoot(): void {
  const save = new SaveStore();
  save.mergeWrite({ reduceMotion: true, calmPlay: true });
  try {
    window.localStorage.setItem('nd.calmPlay', 'true');
  } catch {
    /* Storage blocked: the save object still holds the values. */
  }
}

/** Stub the system Reduce Motion media query to always match. */
export function stubSystemReduceMotion(): void {
  vi.stubGlobal(
    'matchMedia',
    (query: string): MediaQueryList =>
      ({
        matches: /prefers-reduced-motion:\s*reduce/.test(query),
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(() => false),
      }) as unknown as MediaQueryList,
  );
}

/**
 * Turn Reduce Motion and Calm Play on for UI/engine instances and the app root.
 * LootUI takes Calm Play on its view state; pass calmLootState(...) to open/play.
 */
export function turnOnCalmMotion(target: CalmMotionTarget = {}): void {
  const app = target.app === undefined ? document.getElementById('app') : target.app;
  if (app) {
    app.dataset.reduceMotion = 'true';
    app.dataset.calm = 'true';
  }
  const softer = target.softer ?? true;
  target.engine?.setReducedMotion(true);
  target.engine?.setCalm(true, softer);
  target.ui?.setReducedMotion(true);
  target.ui?.setCalm(true, softer);
  target.loot?.setReducedMotion(true);
}

/** Add the Reduce Motion and Calm Play flags to a LootUI view state. */
export function calmLootState<T extends { reduceMotion?: boolean; calm?: boolean }>(
  state: T,
): T & { reduceMotion: true; calm: true } {
  return { ...state, reduceMotion: true, calm: true };
}
