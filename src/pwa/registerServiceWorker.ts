/** Register the generated service worker in production builds only. */
import { showUpdatePrompt } from './updatePrompt';

export function registerServiceWorker(): void {
  if (!import.meta.env.PROD) return;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

  const register = () => {
    const swUrl = new URL('sw.js', document.baseURI).href;
    navigator.serviceWorker
      .register(swUrl, { scope: './', updateViaCache: 'none' })
      .then((registration) => {
        const announce = (worker: ServiceWorker | null | undefined) => {
          // A waiting worker is an update only when an old worker controls this page.
          if (!worker || !navigator.serviceWorker.controller) return;
          showUpdatePrompt({ waiting: worker });
        };
        const watch = (worker: ServiceWorker | null) => {
          if (!worker) return;
          if (worker.state === 'installed') announce(registration.waiting ?? worker);
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed') announce(registration.waiting ?? worker);
          });
        };

        // A worker may already be waiting from an earlier visit, or install now.
        announce(registration.waiting);
        watch(registration.installing);
        registration.addEventListener('updatefound', () => watch(registration.installing));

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
