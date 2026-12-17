/** Register the generated service worker in production builds only. */
import {
  GET_BUILD_ID_MESSAGE,
  getUpdateNotice,
  UPDATE_WAITING_MESSAGE,
  type WaitingWorkerLike,
} from './updatePrompt';

export function registerServiceWorker(onSettled?: () => void): void {
  const settle = () => onSettled?.();
  if (!import.meta.env.PROD) {
    settle();
    return;
  }
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    settle();
    return;
  }

  const sw = navigator.serviceWorker;
  const notice = getUpdateNotice();

  const register = () => {
    const swUrl = new URL('sw.js', document.baseURI).href;
    let registration: ServiceWorkerRegistration | null = null;
    let announcedBuildId = '';

    const requestWaitingInfo = (worker: ServiceWorker | null | undefined) => {
      if (!worker) return;
      try {
        worker.postMessage({ type: GET_BUILD_ID_MESSAGE });
      } catch {
        /* The registration statechange still retries the handshake. */
      }
    };

    // Waiting workers post their build id; a page that loaded after the install
    // can also ask the waiting worker directly.
    sw.addEventListener('message', (event) => {
      const data = event.data as { type?: unknown; buildId?: unknown } | null;
      if (!data || data.type !== UPDATE_WAITING_MESSAGE) return;
      const buildId = typeof data.buildId === 'string' ? data.buildId : '';
      if (!buildId) return;
      announcedBuildId = buildId;
      const waiting = registration?.waiting ?? registration?.installing ?? null;
      if (waiting && waiting.state === 'installed' && registration?.active) {
        notice.announce(waiting as WaitingWorkerLike, buildId);
      }
    });

    sw.register(swUrl, { scope: './', updateViaCache: 'none' })
      .then((reg) => {
        registration = reg;

        const announce = (worker: ServiceWorker | null | undefined, buildId: string) => {
          // A waiting worker is an update only when an old worker still exists.
          if (!worker || !reg.active || !buildId) return;
          notice.announce(worker as WaitingWorkerLike, buildId);
        };

        const watch = (worker: ServiceWorker | null | undefined) => {
          if (!worker) return;
          const check = () => {
            if (worker.state !== 'installed' || !reg.active) return;
            const waiting = reg.waiting ?? worker;
            if (announcedBuildId) announce(waiting, announcedBuildId);
            else requestWaitingInfo(waiting);
          };
          if (worker.state === 'installed') check();
          else worker.addEventListener('statechange', check);
        };

        // A worker may already be waiting from an earlier visit, or install now.
        if (reg.waiting) {
          if (announcedBuildId) announce(reg.waiting, announcedBuildId);
          else requestWaitingInfo(reg.waiting);
        }
        watch(reg.installing);
        reg.addEventListener('updatefound', () => watch(reg.installing));

        // Check for a newer build when the app returns to the foreground.
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible' && navigator.onLine !== false) {
            reg.update().catch(() => {});
          }
        });
        // The update prompt (if any) is now in the DOM; release later layers.
        settle();
      })
      .catch(() => {
        /* Registration is an enhancement; the game still runs online. */
        settle();
      });
  };

  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}
