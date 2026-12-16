/**
 * Build/config feature flags.
 *
 * DEV tools switch (single place):
 * - Cloud/site builds (`npm run build`, mode production): DEV tools are ON.
 *   RIGBY still uses the hidden DEV panel and every cheat code on his iPad.
 * - App Store release build (`npm run build:release`, Vite mode release):
 *   DEV tools are OFF.
 * Do not remove cheat codes and do not change the 7-tap version line opener.
 *
 * `DEBUG_URL_HOOKS_ENABLED` allows the `?debug` handle that exposes
 * `window.__neonDodge`. It is ON only in development builds (Vite DEV) so it
 * never exists in production or release builds.
 */

const APP_STORE_RELEASE = import.meta.env.MODE === 'release';

export const DEV_TOOLS_ENABLED = !APP_STORE_RELEASE;
export const DEBUG_URL_HOOKS_ENABLED = import.meta.env.DEV;
