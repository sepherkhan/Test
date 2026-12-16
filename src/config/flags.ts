/**
 * Build/config feature flags.
 *
 * - DEV_TOOLS_ENABLED keeps the hidden DEV panel (7 taps on the version line),
 *   every cheat code and the backup import/export code. RIGBY still needs them
 *   for testing, so they stay ON for now. Set to false before App Store shipping.
 * - DEBUG_URL_HOOKS_ENABLED allows the `?debug` handle that exposes
 *   `window.__neonDodge`. It is ON only in development builds (Vite DEV) so it
 *   never exists on the live site.
 */

export const DEV_TOOLS_ENABLED = true;
export const DEBUG_URL_HOOKS_ENABLED = import.meta.env.DEV;
