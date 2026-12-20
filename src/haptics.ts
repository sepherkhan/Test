/**
 * One small haptics helper.
 *
 * iOS Safari has no Vibration API. When the game runs inside a Capacitor app
 * wrapper the native @capacitor/haptics plugin is present and is used.
 * Everywhere else (iPhone Safari web, iPad without a Taptic Engine, desktop)
 * it does nothing quietly. No path throws.
 */

import { Haptics } from '@capacitor/haptics';

export type HapticStrength = 'LIGHT' | 'MEDIUM' | 'HEAVY';

interface CapacitorHapticsPlugin {
  impact?: (options: { style: HapticStrength }) => unknown;
  vibrate?: (options: { duration: number }) => unknown;
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  Plugins?: Record<string, unknown>;
}

function usable(plugin: unknown): CapacitorHapticsPlugin | null {
  if (!plugin || typeof plugin !== 'object') return null;
  const p = plugin as CapacitorHapticsPlugin;
  if (typeof p.impact !== 'function' && typeof p.vibrate !== 'function') return null;
  return p;
}

function getPlugin(): CapacitorHapticsPlugin | null {
  try {
    const cap = (globalThis as { Capacitor?: CapacitorGlobal }).Capacitor;
    // On the web (including iOS Safari) Capacitor can expose a web proxy that
    // never calls navigator.vibrate (iPhone Safari ignores it). Only use haptics on a native Capacitor platform.
    if (cap && typeof cap.isNativePlatform === 'function' && !cap.isNativePlatform()) return null;
    const registered = usable(cap?.Plugins?.Haptics);
    if (registered) return registered;
    // Native wrapper: @capacitor/haptics registered its proxy on Capacitor.Plugins.
    if (cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()) {
      return usable(Haptics);
    }
    return null;
  } catch {
    return null;
  }
}

/** True when the Capacitor Haptics plugin is present. */
export function hapticsAvailable(): boolean {
  return getPlugin() !== null;
}

function styleFor(ms: number): HapticStrength {
  if (!Number.isFinite(ms) || ms <= 8) return 'LIGHT';
  if (ms >= 20) return 'HEAVY';
  return 'MEDIUM';
}

/**
 * Fire one haptic tap when enabled and a plugin exists.
 * Returns true if a plugin call was made; false otherwise. Never throws.
 */
export function haptic(ms: number, enabled = true): boolean {
  if (!enabled) return false;
  const plugin = getPlugin();
  if (!plugin) return false;
  try {
    if (typeof plugin.impact === 'function') {
      const result = plugin.impact({ style: styleFor(ms) });
      if (result && typeof (result as Promise<unknown>).catch === 'function') {
        (result as Promise<unknown>).catch(() => undefined);
      }
      return true;
    }
    if (typeof plugin.vibrate === 'function') {
      const duration = Number.isFinite(ms) ? Math.max(1, Math.round(ms)) : 10;
      const result = plugin.vibrate({ duration });
      if (result && typeof (result as Promise<unknown>).catch === 'function') {
        (result as Promise<unknown>).catch(() => undefined);
      }
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
