/**
 * Build/config feature flags.
 *
 * - DEV_TOOLS_ENABLED keeps the hidden DEV panel (7 taps on the version line),
 *   every cheat code and the backup import/export code. It is OFF for the
 *   production / App Store build so no debug tools ship; set it to true only
 *   for local testing.
 * - DEBUG_URL_HOOKS_ENABLED allows the `?debug` handle that exposes
 *   `window.__neonDodge`. It is ON only in development builds (Vite DEV) so it
 *   never exists on the live site.
 */

export const DEV_TOOLS_ENABLED = false;
export const DEBUG_URL_HOOKS_ENABLED = import.meta.env.DEV;
