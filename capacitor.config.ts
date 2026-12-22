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
 *
 * Bundle ID: set `CAPACITOR_APP_ID` in the environment (for example in
 * `codemagic.yaml` vars) to the real App Store bundle ID. The fallback below is
 * a placeholder and must not be shipped.
 */
const appId = process.env.CAPACITOR_APP_ID || 'com.example.neondodge';

// Capacitor has no version field in its config type. Keep this wrapper version
// equal to package.json and IOS_MARKETING_VERSION in codemagic.yaml; the
// ios:precheck script reads it.
type WrapperConfig = CapacitorConfig & { version: string };

const config: WrapperConfig = {
  appId,
  appName: 'NEON DODGE',
  version: '1.0.1',
  webDir: 'dist',
  backgroundColor: '#000000',
  zoomEnabled: false,
  loggingBehavior: 'production',
  ios: {
    // CSS uses env(safe-area-inset-*) with viewport-fit=cover. Keep the WebView
    // edge to edge and do not add a second UIKit inset.
    contentInset: 'never',
    backgroundColor: '#000000',
    scrollEnabled: false,
    zoomEnabled: false,
    allowsLinkPreview: false,
    preferredContentMode: 'mobile',
  },
  plugins: {
    // Registers the native @capacitor/haptics plugin used by src/haptics.ts.
    Haptics: {},
  },
};

export default config;
