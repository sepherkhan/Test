/**
 * One small haptics helper.
 *
 * iOS Safari has no Vibration API. When the game runs inside a Capacitor app
 * wrapper the Capacitor Haptics plugin is present and is used. Everywhere else
 * (iPhone Safari web, iPad without a Taptic Engine, desktop) it does nothing
 * quietly. No path throws.
 */

export type HapticStrength = 'LIGHT' | 'MEDIUM' | 'HEAVY';

interface CapacitorHapticsPlugin {
  impact?: (options: { style: HapticStrength }) => unknown;
  vibrate?: (options: { duration: number }) => unknown;
}

function getPlugin(): CapacitorHapticsPlugin | null {
  try {
    const cap = (globalThis as { Capacitor?: { Plugins?: Record<string, unknown> } }).Capacitor;
    const plugin = cap?.Plugins?.Haptics as CapacitorHapticsPlugin | undefined;
    if (!plugin || typeof plugin !== 'object') return null;
    if (typeof plugin.impact !== 'function' && typeof plugin.vibrate !== 'function') return null;
    return plugin;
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
