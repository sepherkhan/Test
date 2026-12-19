/**
 * Build/config feature flags.
 *
 * - DEV_TOOLS_ENABLED keeps the hidden DEV panel (7 taps on the version line),
 *   every cheat code and the DEV backup import/export. It is a build-time switch:
 *   VITE_DEV_TOOLS=1 turns it ON. Any other set value (`0`, `false`, empty, etc.)
 *   turns it OFF. If the value is missing, it stays ON for existing dev/site builds.
 *   Release builds must set VITE_DEV_TOOLS=0; the bundler then drops DEV code and text.
 * - DEBUG_URL_HOOKS_ENABLED allows the `?debug` handle that exposes
 *   `window.__neonDodge`. It is ON only in development builds with DEV tools ON,
 *   so it never exists in production or release builds.
 */

const devToolsSetting = import.meta.env?.VITE_DEV_TOOLS;
export const DEV_TOOLS_ENABLED = devToolsSetting === undefined || devToolsSetting === '1';
export const DEBUG_URL_HOOKS_ENABLED = DEV_TOOLS_ENABLED && import.meta.env?.DEV === true;
