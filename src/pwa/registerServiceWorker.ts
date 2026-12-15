/** Register the generated service worker in production builds only. */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD) return;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

  const register = () => {
    const swUrl = new URL('sw.js', document.baseURI).href;
    navigator.serviceWorker
      .register(swUrl, { scope: './', updateViaCache: 'none' })
      .then((registration) => {
        // Check for a newer build when the app returns to the foreground.
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible' && navigator.onLine !== false) {
            registration.update().catch(() => {});
          }
        });
      })
      .catch(() => {
        /* Registration is an enhancement; the game still runs online. */
      });
  };

  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}
