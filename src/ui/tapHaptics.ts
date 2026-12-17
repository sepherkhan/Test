/**
 * Light tap haptics for a small set of primary buttons (OSS Q7).
 *
 * - iPhone: an invisible native `<input type="checkbox" switch>` sits over the
 *   button inside a wrapper. iOS 17.4+ gives the system switch tick on a real
 *   user tap; the input's `change` event then fires the original button's click
 *   exactly once. Script clicks on the input are not used for the tick. The
 *   input is positioned inside the button's scroll container (not fixed) so a
 *   drag that starts on the button scrolls natively.
 * - Android: the original button is kept and a passive click listener calls
 *   `navigator.vibrate(8)` in a try/catch.
 * - iPad/iPod, desktop and everything else: silent no-op; the DOM is untouched.
 *
 * Every path is best-effort: no path throws, and the original button action
 * still fires even if the haptic call fails. The input allows panning
 * (`touch-action: manipulation`) so a drag that starts on the button scrolls
 * the page instead of being blocked.
 */

export type TapHapticPlatform = 'iphone' | 'android' | 'other';

export interface NavigatorLike {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
  vibrate?: (pattern: number | number[]) => unknown;
}

export const TAP_HAPTIC_TICK_MS = 8;
export const TAP_HAPTIC_WRAP_CLASS = 'tap-haptic-wrap';
export const TAP_HAPTIC_SWITCH_CLASS = 'tap-haptic-switch';

/** Only these buttons get the light tick. The badge claim button is optional (waves 5a/5b). */
export const TAP_HAPTIC_BUTTON_IDS = [
  'btn-home-play',
  'btn-revive-over',
  'btn-revive-fail',
  'btn-loot-open-one',
  'btn-loot-open-ten',
  'btn-loot-again-one',
  'btn-loot-again-ten',
  'btn-loot-summary-again',
  'btn-shop-action',
  'btn-collection-equip',
  'btn-badge-claim',
] as const;

export interface TapHapticsOptions {
  document?: Document;
  navigator?: NavigatorLike | null;
  /** Defaults to true. Game passes the existing haptics + mute preference. */
  enabled?: boolean;
  /** Defaults to TAP_HAPTIC_BUTTON_IDS. */
  ids?: readonly string[];
}

export interface TapHapticsController {
  readonly platform: TapHapticPlatform;
  setEnabled(enabled: boolean): void;
  refresh(): void;
  destroy(): void;
  wiredIds(): readonly string[];
}

/** iPhone only: iPad/iPod (including iPadOS desktop UA), desktop, Android are not iPhone. */
export function detectTapHapticPlatform(nav: NavigatorLike | null | undefined): TapHapticPlatform {
  try {
    const ua = typeof nav?.userAgent === 'string' ? nav.userAgent : '';
    const platform = typeof nav?.platform === 'string' ? nav.platform : '';
    const touch = Number(nav?.maxTouchPoints ?? 0);
    // iPad/iPod have no Taptic Engine. iPadOS can report a desktop Macintosh UA.
    if (/iPad|iPod/i.test(ua) || /iPad|iPod/i.test(platform)) return 'other';
    if (/Macintosh/i.test(ua) && touch > 1) return 'other';
    // The user agent wins when both fields are present; platform is a fallback.
    if (/iPhone/i.test(ua)) return 'iphone';
    if (/Android/i.test(ua)) return 'android';
    if (/iPhone/i.test(platform)) return 'iphone';
    if (/Android/i.test(platform)) return 'android';
    return 'other';
  } catch {
    return 'other';
  }
}

export function isTapHapticIPhone(nav: NavigatorLike | null | undefined): boolean {
  return detectTapHapticPlatform(nav) === 'iphone';
}

function byId(doc: Document, id: string): HTMLButtonElement | null {
  try {
    const el = doc.getElementById(id);
    if (!el) return null;
    // Only real buttons are wrapped; a non-button with the same id is ignored safely.
    return el.tagName === 'BUTTON' ? (el as HTMLButtonElement) : null;
  } catch {
    return null;
  }
}

function buttonDisabled(button: HTMLButtonElement): boolean {
  try {
    return button.disabled || button.hidden || button.getAttribute('aria-disabled') === 'true';
  } catch {
    return true;
  }
}

export function initTapHaptics(options: TapHapticsOptions = {}): TapHapticsController {
  let doc: Document | null = null;
  let nav: NavigatorLike | null = null;
  try {
    doc = options.document ?? (typeof document !== 'undefined' ? document : null);
    nav = options.navigator ?? doc?.defaultView?.navigator ?? (typeof navigator !== 'undefined' ? (navigator as unknown as NavigatorLike) : null);
  } catch {
    doc = null;
    nav = null;
  }

  const platform = detectTapHapticPlatform(nav);
  let enabled = options.enabled !== false;
  const ids = options.ids ?? TAP_HAPTIC_BUTTON_IDS;
  const wired: string[] = [];
  const syncers: Array<() => void> = [];
  const cleanups: Array<() => void> = [];
  /** Scroll containers or positioned anchors we temporarily made positioned. */
  const heldAnchors = new Map<HTMLElement, { count: number; prevValue: string; prevPriority: string }>();
  let recheckAnchor = false;
  const abort = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let resizeObserver: ResizeObserver | null = null;

  if (!doc || platform === 'other') {
    return {
      platform,
      setEnabled(on: boolean) {
        enabled = Boolean(on);
      },
      refresh() {},
      destroy() {},
      wiredIds: () => wired.slice(),
    };
  }

  const view = doc.defaultView;

  const runAllSyncers = (forceAnchor = false): void => {
    recheckAnchor = forceAnchor;
    for (const sync of syncers) {
      try {
        sync();
      } catch {
        /* One button's layout failure never affects the others. */
      }
    }
    recheckAnchor = false;
  };

  const holdAnchor = (el: HTMLElement): boolean => {
    const existing = heldAnchors.get(el);
    if (existing) {
      existing.count++;
      return true;
    }
    try {
      const cs = view?.getComputedStyle ? view.getComputedStyle(el) : null;
      const pos = cs?.position || 'static';
      const transformed = Boolean(cs?.transform && cs.transform !== 'none');
      if (pos !== 'static' || transformed) return false;
      const prevValue = el.style.getPropertyValue('position');
      const prevPriority = el.style.getPropertyPriority('position');
      el.style.setProperty('position', 'relative');
      heldAnchors.set(el, { count: 1, prevValue, prevPriority });
      return true;
    } catch {
      return false;
    }
  };

  const releaseHeldAnchors = (): void => {
    for (const [el, rec] of heldAnchors) {
      try {
        if (rec.prevValue) el.style.setProperty('position', rec.prevValue, rec.prevPriority);
        else el.style.removeProperty('position');
      } catch {
        /* Ignore cleanup failures. */
      }
    }
    heldAnchors.clear();
  };

  try {
    if (platform === 'android') {
      for (const id of ids) {
        const button = byId(doc, id);
        if (!button) continue;
        try {
          const onClick = (): void => {
            try {
              if (!enabled || buttonDisabled(button)) return;
              const vibrate = nav?.vibrate;
              if (typeof vibrate !== 'function') return;
              const result = vibrate.call(nav, TAP_HAPTIC_TICK_MS);
              if (result && typeof (result as Promise<unknown>).catch === 'function') {
                (result as Promise<unknown>).catch(() => undefined);
              }
            } catch {
              /* Vibrate failures stay silent; the button click still happened. */
            }
          };
          button.addEventListener('click', onClick, { passive: true, ...(abort ? { signal: abort.signal } : {}) });
          if (!abort) cleanups.push(() => button.removeEventListener('click', onClick));
          wired.push(id);
        } catch {
          /* Skip one broken button. */
        }
      }
      return makeController();
    }

    // iPhone: wrap each existing button in an invisible native switch overlay.
    const RO =
      (doc.defaultView as unknown as { ResizeObserver?: typeof ResizeObserver } | null)?.ResizeObserver ??
      (typeof ResizeObserver !== 'undefined' ? ResizeObserver : null);
    if (RO) {
      try {
        resizeObserver = new RO(() => runAllSyncers(true));
      } catch {
        resizeObserver = null;
      }
    }

    const sharedSync = (): void => runAllSyncers(false);
    const sharedRecheck = (): void => runAllSyncers(true);
    try {
      if (view) {
        view.addEventListener('resize', sharedRecheck, { passive: true, ...(abort ? { signal: abort.signal } : {}) });
        view.addEventListener('orientationchange', sharedRecheck, { passive: true, ...(abort ? { signal: abort.signal } : {}) });
        if (!abort) {
          cleanups.push(() => view.removeEventListener('resize', sharedRecheck));
          cleanups.push(() => view.removeEventListener('orientationchange', sharedRecheck));
        }
      }
      doc.addEventListener('scroll', sharedSync, { capture: true, passive: true, ...(abort ? { signal: abort.signal } : {}) });
      doc.addEventListener('click', sharedRecheck, { ...(abort ? { signal: abort.signal } : {}) });
      doc.addEventListener('transitionend', sharedRecheck, { capture: true, passive: true, ...(abort ? { signal: abort.signal } : {}) });
      if (!abort) {
        cleanups.push(() => doc?.removeEventListener('scroll', sharedSync, true));
        cleanups.push(() => doc?.removeEventListener('click', sharedRecheck));
        cleanups.push(() => doc?.removeEventListener('transitionend', sharedRecheck, true));
      }
    } catch {
      /* Viewport listeners are optional; sync still runs on creation and input changes. */
    }

    for (const id of ids) {
      const button = byId(doc, id);
      if (!button) continue;
      try {
        const parent = button.parentElement;
        if (!parent) continue;
        if (button.closest(`.${TAP_HAPTIC_WRAP_CLASS}`)) continue;

        const wrapper = doc.createElement('span');
        wrapper.className = TAP_HAPTIC_WRAP_CLASS;
        wrapper.setAttribute('data-tap-haptic', id);
        parent.insertBefore(wrapper, button);
        wrapper.appendChild(button);

        const input = doc.createElement('input');
        input.type = 'checkbox';
        input.setAttribute('switch', '');
        input.className = TAP_HAPTIC_SWITCH_CLASS;
        input.tabIndex = -1;
        input.setAttribute('aria-hidden', 'true');
        input.setAttribute('autocomplete', 'off');
        input.style.position = 'absolute';
        input.style.opacity = '0';
        input.style.margin = '0';
        input.style.padding = '0';
        input.style.border = '0';
        input.style.background = 'transparent';
        input.style.boxSizing = 'border-box';
        input.style.zIndex = '2';
        input.style.touchAction = 'manipulation';
        input.setAttribute('hidden', '');
        wrapper.appendChild(input);

        let anchorEl: HTMLElement | null = null;
        let anchorHeld = false;
        let anchorResolved = false;

        const releaseCurrentAnchor = (): void => {
          if (anchorHeld && anchorEl) {
            const rec = heldAnchors.get(anchorEl);
            if (rec) {
              rec.count--;
              if (rec.count <= 0) {
                try {
                  if (rec.prevValue) anchorEl.style.setProperty('position', rec.prevValue, rec.prevPriority);
                  else anchorEl.style.removeProperty('position');
                } catch {
                  /* Ignore cleanup failures. */
                }
                heldAnchors.delete(anchorEl);
              }
            }
          }
          anchorHeld = false;
          anchorEl = null;
          anchorResolved = false;
        };

        const resolveAnchor = (): HTMLElement | null => {
          if (anchorResolved && !recheckAnchor && (!anchorEl || anchorEl.contains(button))) return anchorEl;
          releaseCurrentAnchor();
          let el = button.parentElement;
          let found: HTMLElement | null = null;
          try {
            while (el && el !== doc.documentElement) {
              const cs = view?.getComputedStyle ? view.getComputedStyle(el) : null;
              const pos = cs?.position || '';
              const overflowY = cs?.overflowY || '';
              const overflowX = cs?.overflowX || '';
              const scrollable = /(auto|scroll|overlay)/.test(overflowY) || /(auto|scroll|overlay)/.test(overflowX);
              const positioned = (pos !== '' && pos !== 'static') || Boolean(cs?.transform && cs.transform !== 'none');
              if (scrollable || positioned) {
                found = el;
                break;
              }
              el = el.parentElement;
            }
          } catch {
            found = null;
          }
          anchorEl = found;
          anchorResolved = true;
          if (found) anchorHeld = holdAnchor(found);
          return anchorEl;
        };

        const sync = (): void => {
          try {
            if (!input.isConnected) return;
            const active = enabled && !buttonDisabled(button);
            input.disabled = !active;
            if (!active || !button.isConnected) {
              input.setAttribute('hidden', '');
              return;
            }
            const rect = button.getBoundingClientRect();
            const cs = view?.getComputedStyle ? view.getComputedStyle(button) : null;
            const visible =
              rect.width > 0 &&
              rect.height > 0 &&
              cs?.display !== 'none' &&
              cs?.visibility !== 'hidden';
            if (!visible) {
              input.setAttribute('hidden', '');
              return;
            }
            const anchor = resolveAnchor();
            let left: number;
            let top: number;
            if (anchor) {
              const ar = anchor.getBoundingClientRect();
              left = rect.left - ar.left - anchor.clientLeft + anchor.scrollLeft;
              top = rect.top - ar.top - anchor.clientTop + anchor.scrollTop;
            } else {
              left = rect.left + (view?.scrollX ?? 0);
              top = rect.top + (view?.scrollY ?? 0);
            }
            input.removeAttribute('hidden');
            input.style.left = `${left}px`;
            input.style.top = `${top}px`;
            input.style.width = `${rect.width}px`;
            input.style.height = `${rect.height}px`;
          } catch {
            try {
              input.setAttribute('hidden', '');
              input.disabled = true;
            } catch {
              /* Ignore. */
            }
          }
        };

        const onChange = (): void => {
          try {
            if (!enabled || buttonDisabled(button)) {
              sync();
              return;
            }
          } catch {
            return;
          }
          // The native switch already delivered the system tick on the real tap.
          // Keep the button action independent so a failing tick can never block it.
          try {
            button.click();
          } catch {
            /* Never throw from a haptic wrapper. */
          }
          sync();
        };

        input.addEventListener('change', onChange, abort ? { signal: abort.signal } : undefined);
        if (!abort) {
          cleanups.push(() => input.removeEventListener('change', onChange));
        }

        if (resizeObserver) {
          try {
            resizeObserver.observe(button);
          } catch {
            /* Optional. */
          }
        }

        syncers.push(sync);
        wired.push(id);
        cleanups.push(() => {
          try {
            releaseCurrentAnchor();
            if (wrapper.parentNode) wrapper.parentNode.insertBefore(button, wrapper);
            input.remove();
            wrapper.remove();
          } catch {
            /* Ignore cleanup failures. */
          }
        });
        sync();
      } catch {
        // Roll back a partial wrapper if the DOM rejected it; keep going.
        try {
          const stray = byId(doc, id);
          if (stray && stray.parentElement?.classList.contains(TAP_HAPTIC_WRAP_CLASS)) {
            const wrap = stray.parentElement;
            const parent = wrap.parentElement;
            if (parent) {
              parent.insertBefore(stray, wrap);
              wrap.remove();
            }
          }
        } catch {
          /* Ignore. */
        }
      }
    }
  } catch {
    /* Never throw from setup. */
  }

  return makeController();

  function makeController(): TapHapticsController {
    return {
      platform,
      setEnabled(on: boolean) {
        enabled = Boolean(on);
        runAllSyncers();
      },
      refresh() {
        runAllSyncers(true);
      },
      destroy() {
        try {
          if (resizeObserver) resizeObserver.disconnect();
        } catch {
          /* Ignore. */
        }
        try {
          abort?.abort();
        } catch {
          /* Ignore. */
        }
        for (const cleanup of cleanups.splice(0)) {
          try {
            cleanup();
          } catch {
            /* Ignore. */
          }
        }
        releaseHeldAnchors();
        syncers.length = 0;
      },
      wiredIds: () => wired.slice(),
    };
  }
}
