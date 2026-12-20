import { describe, expect, it } from 'vitest';
import { canRegisterServiceWorker } from '../src/pwa/registerServiceWorker';

const swNav = { serviceWorker: {} } as unknown as Navigator;

describe('service worker registration guard', () => {
  it('allows a normal https browser', () => {
    expect(canRegisterServiceWorker({ protocol: 'https:' }, swNav, {} as Window)).toBe(true);
    expect(canRegisterServiceWorker({ protocol: 'http:' }, swNav, {} as Window)).toBe(true);
  });

  it('does not register from the bundled iOS app shell', () => {
    expect(canRegisterServiceWorker({ protocol: 'capacitor:' }, swNav, {} as Window)).toBe(false);
    expect(canRegisterServiceWorker({ protocol: 'file:' }, swNav, {} as Window)).toBe(false);
    expect(
      canRegisterServiceWorker({ protocol: 'https:' }, swNav, {
        Capacitor: { isNativePlatform: () => true },
      } as unknown as Window),
    ).toBe(false);
  });

  it('skips when the browser has no service worker support', () => {
    expect(canRegisterServiceWorker({ protocol: 'https:' }, {} as Navigator, {} as Window)).toBe(false);
    expect(canRegisterServiceWorker(null, swNav, {} as Window)).toBe(false);
  });
});
