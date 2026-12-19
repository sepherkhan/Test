import type { CapacitorConfig } from '@capacitor/cli';

/**
 * NEON DODGE iOS wrapper.
 *
 * The built web game (`dist/`, made with `npm run build:app`) is bundled inside
 * the app instead of using `server.url`:
 * - Capacitor documents `server.url` as "not intended for use in production".
 * - A bundled app starts offline (the game works offline with the local board).
 * - The WebView origin is `capacitor://localhost` on iOS, so `.env.capacitor`
 *   points the API base URL at the live HTTPS Worker and the Worker CORS headers
 *   allow the Capacitor origins.
 */
const config: CapacitorConfig = {
  appId: 'com.rigbyplayz.neondodge',
  appName: 'NEON DODGE',
  webDir: 'dist',
  backgroundColor: '#03040e',
  loggingBehavior: 'production',
  ios: {
    // CSS uses env(safe-area-inset-*) with viewport-fit=cover. Keep the WebView
    // edge to edge and do not add a second UIKit inset.
    contentInset: 'never',
    backgroundColor: '#03040e',
    zoomEnabled: false,
  },
  plugins: {
    // Registers the native @capacitor/haptics plugin used by src/haptics.ts.
    Haptics: {},
  },
};

export default config;
