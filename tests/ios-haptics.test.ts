import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  TAP_HAPTIC_BUTTON_IDS,
  TAP_HAPTIC_SWITCH_CLASS,
  TAP_HAPTIC_TICK_MS,
  TAP_HAPTIC_WRAP_CLASS,
  detectTapHapticPlatform,
  initTapHaptics,
} from '../src/ui/tapHaptics';

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPAD_UA =
  'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPADOS_DESKTOP_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';
const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';

const BUTTON_IDS = [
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
];

function nav(ua: string, extra: Record<string, unknown> = {}) {
  return { userAgent: ua, platform: 'iPhone', maxTouchPoints: 5, ...extra };
}

function mountButtons(ids: readonly string[] = BUTTON_IDS): void {
  document.body.innerHTML = ids
    .map((id) => `<div class="holder"><button id="${id}" type="button">${id}</button></div>`)
    .join('');
}

function stubRect(el: Element, left = 10, top = 20, width = 120, height = 48): void {
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
    x: left,
    y: top,
    left,
    top,
    right: left + width,
    bottom: top + height,
    width,
    height,
    toJSON: () => ({}),
  } as DOMRect);
}

describe('tap haptics platform detection', () => {
  it('detects iPhone only, never iPad/iPadOS desktop or iPod', () => {
    expect(detectTapHapticPlatform(nav(IPHONE_UA))).toBe('iphone');
    expect(detectTapHapticPlatform({ userAgent: IPHONE_UA, platform: 'iPhone', maxTouchPoints: 5 })).toBe('iphone');
    expect(detectTapHapticPlatform(nav(IPAD_UA, { platform: 'iPad' }))).toBe('other');
    expect(detectTapHapticPlatform(nav(IPADOS_DESKTOP_UA, { platform: 'MacIntel', maxTouchPoints: 5 }))).toBe('other');
    expect(detectTapHapticPlatform({ userAgent: 'Mozilla/5.0 (iPod touch)', platform: 'iPod', maxTouchPoints: 5 })).toBe('other');
    expect(detectTapHapticPlatform(nav(DESKTOP_UA, { platform: 'Win32', maxTouchPoints: 0 }))).toBe('other');
    expect(detectTapHapticPlatform(nav(ANDROID_UA, { platform: 'Linux armv8l', maxTouchPoints: 5 }))).toBe('android');
    expect(detectTapHapticPlatform(null)).toBe('other');
  });
});

describe('iPhone switch overlay', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('wraps only the allowed buttons and keeps the original button in the wrapper', () => {
    mountButtons([...BUTTON_IDS, 'btn-not-wrapped']);
    const ctl = initTapHaptics({ navigator: nav(IPHONE_UA) });
    expect(ctl.platform).toBe('iphone');
    expect(ctl.wiredIds()).toEqual(BUTTON_IDS);

    for (const id of BUTTON_IDS) {
      const btn = document.getElementById(id) as HTMLButtonElement;
      const wrap = btn.parentElement as HTMLElement;
      expect(wrap.classList.contains(TAP_HAPTIC_WRAP_CLASS)).toBe(true);
      expect(wrap.parentElement?.classList.contains('holder')).toBe(true);
      const input = wrap.querySelector<HTMLInputElement>(`.${TAP_HAPTIC_SWITCH_CLASS}`);
      expect(input).not.toBeNull();
      expect(input!.type).toBe('checkbox');
      expect(input!.hasAttribute('switch')).toBe(true);
      expect(input!.getAttribute('aria-hidden')).toBe('true');
      expect(input!.tabIndex).toBe(-1);
      expect(input!.style.touchAction).toBe('manipulation');
    }
    const untouched = document.getElementById('btn-not-wrapped')!;
    expect(untouched.parentElement?.classList.contains('holder')).toBe(true);
    expect(untouched.parentElement?.querySelector('input')).toBeNull();
    ctl.destroy();
  });

  it('fires the original button click exactly once per input change and toggles the switch once', () => {
    mountButtons(['btn-home-play']);
    const btn = document.getElementById('btn-home-play') as HTMLButtonElement;
    stubRect(btn);
    let clicks = 0;
    btn.addEventListener('click', (e) => {
      clicks++;
      e.preventDefault();
    });
    const ctl = initTapHaptics({ navigator: nav(IPHONE_UA) });
    const input = document.querySelector<HTMLInputElement>(`.${TAP_HAPTIC_SWITCH_CLASS}`)!;
    expect(input.hidden).toBe(false);
    expect(input.disabled).toBe(false);

    // A real checkbox tap toggles once and fires change (no script click on the input here).
    input.checked = true;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    expect(clicks).toBe(1);
    expect(input.checked).toBe(true);

    input.checked = false;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    expect(clicks).toBe(2);
    expect(input.checked).toBe(false);

    // Script clicks on the original button still work once each and never touch the switch.
    btn.click();
    expect(clicks).toBe(3);
    expect(input.checked).toBe(false);
    ctl.destroy();
  });

  it('positions and sizes the overlay exactly over the button', () => {
    mountButtons(['btn-shop-action']);
    const btn = document.getElementById('btn-shop-action') as HTMLButtonElement;
    stubRect(btn, 13, 27, 240, 56);
    const ctl = initTapHaptics({ navigator: nav(IPHONE_UA) });
    const input = document.querySelector<HTMLInputElement>(`.${TAP_HAPTIC_SWITCH_CLASS}`)!;
    expect(input.style.left).toBe('13px');
    expect(input.style.top).toBe('27px');
    expect(input.style.width).toBe('240px');
    expect(input.style.height).toBe('56px');
    ctl.destroy();
  });

  it('hides and disables the overlay for disabled buttons and when haptics are off', () => {
    mountButtons(['btn-collection-equip']);
    const btn = document.getElementById('btn-collection-equip') as HTMLButtonElement;
    stubRect(btn);
    let clicks = 0;
    btn.addEventListener('click', () => clicks++);
    const ctl = initTapHaptics({ navigator: nav(IPHONE_UA) });
    const input = document.querySelector<HTMLInputElement>(`.${TAP_HAPTIC_SWITCH_CLASS}`)!;

    btn.disabled = true;
    ctl.refresh();
    expect(input.hidden).toBe(true);
    expect(input.disabled).toBe(true);

    btn.disabled = false;
    ctl.refresh();
    expect(input.hidden).toBe(false);
    expect(input.disabled).toBe(false);

    ctl.setEnabled(false);
    expect(input.hidden).toBe(true);
    expect(input.disabled).toBe(true);
    input.checked = true;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    expect(clicks).toBe(0);
    // With haptics off the original button still works normally.
    btn.click();
    expect(clicks).toBe(1);

    ctl.setEnabled(true);
    expect(input.hidden).toBe(false);
    ctl.destroy();
  });

  it('still fires the original button click when the tick path fails', () => {
    mountButtons(['btn-revive-over']);
    const btn = document.getElementById('btn-revive-over') as HTMLButtonElement;
    stubRect(btn);
    let clicks = 0;
    btn.addEventListener('click', () => clicks++);
    const ctl = initTapHaptics({ navigator: nav(IPHONE_UA) });
    const input = document.querySelector<HTMLInputElement>(`.${TAP_HAPTIC_SWITCH_CLASS}`)!;
    // Make layout measurement throw inside the change handler's sync path.
    vi.spyOn(btn, 'getBoundingClientRect').mockImplementation(() => {
      throw new Error('layout failure');
    });
    input.checked = true;
    expect(() => input.dispatchEvent(new Event('change', { bubbles: true }))).not.toThrow();
    expect(clicks).toBe(1);
    ctl.destroy();
  });

  it('does not throw when optional or missing buttons are absent', () => {
    document.body.innerHTML = '<button id="btn-home-play" type="button">PLAY</button>';
    expect(() => {
      const ctl = initTapHaptics({ navigator: nav(IPHONE_UA) });
      expect(ctl.wiredIds()).toEqual(['btn-home-play']);
      ctl.setEnabled(false);
      ctl.refresh();
      ctl.destroy();
    }).not.toThrow();
  });

  it('destroy restores the original button into its parent', () => {
    mountButtons(['btn-home-play']);
    const btn = document.getElementById('btn-home-play') as HTMLButtonElement;
    const ctl = initTapHaptics({ navigator: nav(IPHONE_UA) });
    expect(btn.parentElement?.classList.contains(TAP_HAPTIC_WRAP_CLASS)).toBe(true);
    ctl.destroy();
    expect(btn.parentElement?.classList.contains('holder')).toBe(true);
    expect(document.querySelector(`.${TAP_HAPTIC_SWITCH_CLASS}`)).toBeNull();
  });

  it('anchors the overlay inside a scrollable ancestor so drags scroll, and restores it', () => {
    document.body.innerHTML =
      '<div id="scroller" style="overflow-y: auto"><div style="height: 900px"></div><button id="btn-loot-again-one" type="button">OPEN AGAIN</button></div>';
    const scroller = document.getElementById('scroller') as HTMLElement;
    const btn = document.getElementById('btn-loot-again-one') as HTMLButtonElement;
    stubRect(btn, 20, 120, 160, 44);
    const ctl = initTapHaptics({ navigator: nav(IPHONE_UA) });
    const input = document.querySelector<HTMLInputElement>(`.${TAP_HAPTIC_SWITCH_CLASS}`)!;
    expect(input.style.position).toBe('absolute');
    expect(scroller.style.position).toBe('relative');
    expect(input.style.top).toBe('120px');
    // Scrolling moves the button up by 40 px; the overlay stays at the same content
    // position (120 px) so it scrolls with the button and stays over it.
    const scrollerRect = { x: 0, y: 0, left: 0, top: 0, right: 200, bottom: 200, width: 200, height: 200, toJSON: () => ({}) } as DOMRect;
    vi.spyOn(scroller, 'getBoundingClientRect').mockReturnValue(scrollerRect);
    scroller.scrollTop = 40;
    stubRect(btn, 20, 80, 160, 44);
    ctl.refresh();
    expect(input.style.top).toBe('120px');
    ctl.destroy();
    expect(scroller.style.position).toBe('');
  });
});

describe('Android vibration preset', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('calls navigator.vibrate(8) on a wrapped button click and keeps the action', () => {
    mountButtons(['btn-loot-open-one']);
    const btn = document.getElementById('btn-loot-open-one') as HTMLButtonElement;
    const vibrate = vi.fn(() => true);
    const androidNav = { ...nav(ANDROID_UA, { platform: 'Linux armv8l' }), vibrate };
    let clicks = 0;
    btn.addEventListener('click', () => clicks++);
    const ctl = initTapHaptics({ navigator: androidNav });
    expect(ctl.platform).toBe('android');
    expect(ctl.wiredIds()).toEqual(['btn-loot-open-one']);
    expect(document.querySelector(`.${TAP_HAPTIC_WRAP_CLASS}`)).toBeNull();
    expect(btn.parentElement?.classList.contains('holder')).toBe(true);

    btn.click();
    expect(clicks).toBe(1);
    expect(vibrate).toHaveBeenCalledTimes(1);
    expect(vibrate).toHaveBeenCalledWith(TAP_HAPTIC_TICK_MS);
    ctl.destroy();
  });

  it('swallows vibrate throws so the button action always fires, and respects disabled/off', () => {
    mountButtons(['btn-shop-action']);
    const btn = document.getElementById('btn-shop-action') as HTMLButtonElement;
    const vibrate = vi.fn(() => {
      throw new Error('no vibrator');
    });
    let clicks = 0;
    btn.addEventListener('click', () => clicks++);
    const ctl = initTapHaptics({ navigator: { ...nav(ANDROID_UA, { platform: 'Linux armv8l' }), vibrate } });

    expect(() => btn.click()).not.toThrow();
    expect(clicks).toBe(1);
    expect(vibrate).toHaveBeenCalledTimes(1);

    ctl.setEnabled(false);
    btn.click();
    expect(clicks).toBe(2);
    expect(vibrate).toHaveBeenCalledTimes(1);

    ctl.setEnabled(true);
    btn.disabled = true;
    btn.click();
    expect(vibrate).toHaveBeenCalledTimes(1);
    ctl.destroy();
  });
});

describe('non-iPhone no-op platforms', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it.each([
    ['iPad', nav(IPAD_UA, { platform: 'iPad', maxTouchPoints: 5 })],
    ['iPadOS desktop UA', nav(IPADOS_DESKTOP_UA, { platform: 'MacIntel', maxTouchPoints: 5 })],
    ['desktop', nav(DESKTOP_UA, { platform: 'Win32', maxTouchPoints: 0 })],
  ])('never wraps or interferes on %s', (_name, platformNav) => {
    mountButtons(['btn-home-play', 'btn-badge-claim']);
    const vibrate = vi.fn();
    Object.defineProperty(platformNav, 'vibrate', { value: vibrate, configurable: true });
    const ctl = initTapHaptics({ navigator: platformNav });
    expect(ctl.platform).toBe('other');
    expect(ctl.wiredIds()).toEqual([]);
    expect(document.querySelector(`.${TAP_HAPTIC_WRAP_CLASS}`)).toBeNull();
    expect(document.querySelector(`.${TAP_HAPTIC_SWITCH_CLASS}`)).toBeNull();
    const btn = document.getElementById('btn-home-play') as HTMLButtonElement;
    let clicks = 0;
    btn.addEventListener('click', () => clicks++);
    btn.click();
    expect(clicks).toBe(1);
    expect(vibrate).not.toHaveBeenCalled();
  });

  it('handles missing document/navigator quietly', () => {
    expect(() => initTapHaptics({ document: undefined, navigator: null })).not.toThrow();
  });
});

describe('button scope', () => {
  it('covers only the Q7 buttons', () => {
    expect(TAP_HAPTIC_BUTTON_IDS).toEqual([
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
    ]);
    expect(new Set(TAP_HAPTIC_BUTTON_IDS).size).toBe(TAP_HAPTIC_BUTTON_IDS.length);
  });
});
