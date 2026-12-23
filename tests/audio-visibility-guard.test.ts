import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { AUDIO_RESUME_TIMEOUT_MS, AudioEngine } from '../src/game/audio';
import { Game } from '../src/game/game';
import { AUDIO_UNLOCK_EVENTS, installAudioUnlock } from '../src/game/audioUnlock';

const ROOT = process.cwd();
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const BODY = HTML.match(/<body[^>]*>([\s\S]*?)<\/body>/)?.[1] ?? '';
const MARKUP = BODY.replace(/<script[\s\S]*?<\/script>/g, '');

class FakeParam {
  value = 0;
  setValueAtTime(): void {}
  exponentialRampToValueAtTime(): void {}
  setTargetAtTime(): void {}
}

class FakeNode {
  addEventListener(): void {}
  connect(): void {}
}

class FakeGain extends FakeNode {
  gain = new FakeParam();
}

class FakeOscillator extends FakeNode {
  type = 'sine';
  frequency = new FakeParam();
  startCalls = 0;
  stopCalls = 0;
  start(): void {
    this.startCalls++;
  }
  stop(): void {
    this.stopCalls++;
  }
}

class FakeFilter extends FakeNode {
  type = 'lowpass';
  frequency = new FakeParam();
  Q = new FakeParam();
}

class FakeCompressor extends FakeNode {
  threshold = new FakeParam();
  knee = new FakeParam();
  ratio = new FakeParam();
  attack = new FakeParam();
  release = new FakeParam();
}

class FakeBuffer {
  getChannelData(): Float32Array {
    return new Float32Array(1);
  }
}

class FakeSource extends FakeNode {
  buffer: FakeBuffer | null = null;
  start(): void {}
  stop(): void {}
}

class FakeAudioContext {
  static last: FakeAudioContext | null = null;
  currentTime = 0;
  sampleRate = 48000;
  state: 'running' | 'suspended' | 'closed' = 'running';
  destination = new FakeNode();
  suspendCalls = 0;
  resumeCalls = 0;
  resumeImpl: (() => Promise<void>) | null = null;
  oscillators: FakeOscillator[] = [];
  private listeners = new Map<string, Set<() => void>>();

  constructor() {
    FakeAudioContext.last = this;
  }

  createGain(): FakeGain {
    return new FakeGain();
  }
  createOscillator(): FakeOscillator {
    const osc = new FakeOscillator();
    this.oscillators.push(osc);
    return osc;
  }
  createBiquadFilter(): FakeFilter {
    return new FakeFilter();
  }
  createDynamicsCompressor(): FakeCompressor {
    return new FakeCompressor();
  }
  createBuffer(): FakeBuffer {
    return new FakeBuffer();
  }
  createBufferSource(): FakeSource {
    return new FakeSource();
  }
  addEventListener(type: string, listener: () => void): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener);
  }
  removeEventListener(type: string, listener: () => void): void {
    this.listeners.get(type)?.delete(listener);
  }
  emit(type: string): void {
    for (const listener of this.listeners.get(type) ?? []) listener();
  }
  suspend(): Promise<void> {
    this.suspendCalls++;
    this.state = 'suspended';
    return Promise.resolve();
  }
  resume(): Promise<void> {
    this.resumeCalls++;
    if (this.resumeImpl) return this.resumeImpl();
    this.state = 'running';
    return Promise.resolve();
  }
}

type WindowWithAudio = { AudioContext?: unknown; webkitAudioContext?: unknown };
let savedAudioCtor: unknown;
let savedWebkitCtor: unknown;
let ownHidden: PropertyDescriptor | undefined;
let hiddenOverridden = false;
const engines: AudioEngine[] = [];

function installFakeAudio(): void {
  const w = window as unknown as WindowWithAudio;
  savedAudioCtor = w.AudioContext;
  savedWebkitCtor = w.webkitAudioContext;
  w.AudioContext = FakeAudioContext;
  delete w.webkitAudioContext;
  FakeAudioContext.last = null;
}

function restoreFakeAudio(): void {
  const w = window as unknown as WindowWithAudio;
  w.AudioContext = savedAudioCtor;
  w.webkitAudioContext = savedWebkitCtor;
}

function setHidden(hidden: boolean): void {
  if (!hiddenOverridden) {
    ownHidden = Object.getOwnPropertyDescriptor(document, 'hidden');
    hiddenOverridden = true;
  }
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
}

function restoreHidden(): void {
  if (!hiddenOverridden) return;
  if (ownHidden) Object.defineProperty(document, 'hidden', ownHidden);
  else delete (document as unknown as { hidden?: boolean }).hidden;
  hiddenOverridden = false;
  ownHidden = undefined;
}

function newEngine(): AudioEngine {
  const audio = new AudioEngine();
  engines.push(audio);
  return audio;
}

function stubCanvas(): void {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
    const noop = () => {};
    const gradient = () => ({ addColorStop: noop });
    return new Proxy(
      {
        measureText: (text: string) => ({ width: text.length * 8 }),
        createLinearGradient: gradient,
        createRadialGradient: gradient,
        createPattern: () => null,
        getLineDash: () => [],
        setTransform: noop,
        clearRect: noop,
        save: noop,
        restore: noop,
        translate: noop,
        rotate: noop,
        scale: noop,
        beginPath: noop,
        closePath: noop,
        moveTo: noop,
        lineTo: noop,
        arc: noop,
        arcTo: noop,
        ellipse: noop,
        quadraticCurveTo: noop,
        bezierCurveTo: noop,
        rect: noop,
        fill: noop,
        stroke: noop,
        fillRect: noop,
        strokeRect: noop,
        clip: noop,
        drawImage: noop,
        setLineDash: noop,
      },
      { get: (target, prop) => (prop in target ? target[prop as keyof typeof target] : noop), set: () => true },
    ) as unknown as CanvasRenderingContext2D;
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  installFakeAudio();
  window.localStorage.clear();
});

afterEach(() => {
  for (const audio of engines) {
    try {
      audio.destroy();
    } catch {
      /* Ignore cleanup errors. */
    }
  }
  engines.length = 0;
  restoreFakeAudio();
  restoreHidden();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('audio visibility guard', () => {
  it('suspends the AudioContext on hidden and pagehide without awaiting', () => {
    const audio = newEngine();
    audio.unlock();
    const ctx = FakeAudioContext.last!;
    expect(ctx).not.toBeNull();
    expect(ctx.suspendCalls).toBe(0);

    audio.play('click');
    const clickOsc = ctx.oscillators[ctx.oscillators.length - 1];
    const stopsBefore = clickOsc.stopCalls;

    setHidden(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(ctx.suspendCalls).toBe(1);
    expect(audio.isMusicPaused()).toBe(true);
    expect(clickOsc.stopCalls).toBeGreaterThan(stopsBefore);

    window.dispatchEvent(new Event('pagehide'));
    expect(ctx.suspendCalls).toBe(2);
  });

  it('does not reject or throw when resume never settles, and marks audio dead after one timeout', async () => {
    const audio = newEngine();
    audio.unlock();
    const ctx = FakeAudioContext.last!;
    ctx.state = 'suspended';
    ctx.resumeImpl = () => new Promise<void>(() => {});

    setHidden(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(ctx.resumeCalls).toBe(1);
    expect(audio.isAudioDead()).toBe(false);

    await Promise.resolve();
    expect(audio.isAudioDead()).toBe(false);
    vi.advanceTimersByTime(AUDIO_RESUME_TIMEOUT_MS - 1);
    expect(audio.isAudioDead()).toBe(false);
    vi.advanceTimersByTime(1);
    expect(audio.isAudioDead()).toBe(true);
    expect(audio.debugStats().audioDead).toBe(true);

    // No retry loop: later visibility, unlock and SFX calls do not call resume again.
    document.dispatchEvent(new Event('visibilitychange'));
    audio.unlock();
    audio.play('click');
    expect(ctx.resumeCalls).toBe(1);
  });

  it('catches a rejected resume without an unhandled rejection', async () => {
    const audio = newEngine();
    audio.unlock();
    const ctx = FakeAudioContext.last!;
    ctx.state = 'suspended';
    ctx.resumeImpl = () => Promise.reject(new Error('blocked'));

    setHidden(false);
    document.dispatchEvent(new Event('visibilitychange'));
    await Promise.resolve();
    await Promise.resolve();
    expect(ctx.resumeCalls).toBe(1);
    expect(audio.isAudioDead()).toBe(false);
  });

  it('rebuilds music only after resume resolves', async () => {
    const audio = newEngine();
    audio.unlock();
    const ctx = FakeAudioContext.last!;
    expect(audio.debugStats().music.playing).toBe(true);

    setHidden(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(audio.debugStats().music.playing).toBe(false);

    let resolveResume!: () => void;
    ctx.state = 'suspended';
    ctx.resumeImpl = () =>
      new Promise<void>((resolve) => {
        resolveResume = () => {
          ctx.state = 'running';
          resolve();
        };
      });
    setHidden(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(audio.debugStats().music.playing).toBe(false);

    resolveResume();
    await Promise.resolve();
    await Promise.resolve();
    expect(audio.debugStats().music.playing).toBe(true);
  });

  it('keeps a background resume retryable after a timeout and recovers on the next gesture', async () => {
    const audio = newEngine();
    audio.unlock();
    const ctx = FakeAudioContext.last!;
    setHidden(true);
    document.dispatchEvent(new Event('visibilitychange'));
    ctx.resumeCalls = 0;
    ctx.resumeImpl = () => new Promise<void>(() => {});
    setHidden(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(ctx.resumeCalls).toBe(1);
    vi.advanceTimersByTime(AUDIO_RESUME_TIMEOUT_MS);
    expect(audio.isAudioDead()).toBe(false);

    let resolveResume!: () => void;
    ctx.resumeImpl = () =>
      new Promise<void>((resolve) => {
        resolveResume = () => {
          ctx.state = 'running';
          resolve();
        };
      });
    audio.unlock();
    expect(ctx.resumeCalls).toBe(2);
    resolveResume();
    await Promise.resolve();
    await Promise.resolve();
    expect(audio.debugStats().music.playing).toBe(true);
    expect(audio.isAudioDead()).toBe(false);
  });

  it('rebuilds music when an iOS interrupted context returns to running', () => {
    const audio = newEngine();
    audio.unlock();
    const ctx = FakeAudioContext.last!;
    expect(audio.debugStats().music.playing).toBe(true);
    (ctx as unknown as { state: string }).state = 'interrupted';
    ctx.resumeImpl = () => new Promise<void>(() => {});
    ctx.emit('statechange');
    expect(audio.isMusicPaused()).toBe(true);
    expect(audio.debugStats().music.playing).toBe(false);

    (ctx as unknown as { state: string }).state = 'running';
    ctx.emit('statechange');
    expect(audio.isMusicPaused()).toBe(false);
    expect(audio.debugStats().music.playing).toBe(true);
  });

  it('keeps the existing running-state music resume working', () => {
    const audio = newEngine();
    audio.unlock();
    const ctx = FakeAudioContext.last!;
    expect(audio.debugStats().music.playing).toBe(true);

    setHidden(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(audio.debugStats().music.playing).toBe(false);

    ctx.state = 'running';
    setHidden(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(ctx.resumeCalls).toBe(0);
    expect(audio.debugStats().music.playing).toBe(true);
  });

  it('notifies the UI once when audio becomes dead', () => {
    const audio = newEngine();
    let calls = 0;
    audio.setOnAudioDead(() => {
      calls++;
    });
    audio.unlock();
    const ctx = FakeAudioContext.last!;
    ctx.state = 'suspended';
    ctx.resumeImpl = () => new Promise<void>(() => {});

    setHidden(false);
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(AUDIO_RESUME_TIMEOUT_MS);
    expect(calls).toBe(1);

    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(AUDIO_RESUME_TIMEOUT_MS);
    expect(calls).toBe(1);
  });

  it('does not block a run start when AudioContext.resume never settles', () => {
    class HangingAudioContext extends FakeAudioContext {
      constructor() {
        super();
        this.state = 'suspended';
        this.resumeImpl = () => new Promise<void>(() => {});
      }
    }
    (window as unknown as WindowWithAudio).AudioContext = HangingAudioContext;
    document.body.innerHTML = MARKUP;
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} });
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: false,
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }));
    stubCanvas();

    window.localStorage.setItem('nd.tour.done', '1');
    const game = new Game();
    try {
      document.getElementById('btn-launch-start')!.click();
      expect(game.debugState().screen).toBe('menu');
      document.getElementById('btn-start')!.click();
      expect(game.debugState().screen).toBe('playing');
      const ctx = FakeAudioContext.last!;
      expect(ctx.resumeCalls).toBeGreaterThanOrEqual(1);

      vi.advanceTimersByTime(AUDIO_RESUME_TIMEOUT_MS);
      expect(document.getElementById('btn-sound-pause')?.textContent).toBe('SOUND: OFF');
      expect(document.getElementById('btn-sound')?.getAttribute('aria-pressed')).toBe('false');
    } finally {
      game.destroy();
    }
  }, 15000);
});

describe('audio unlock listeners on the game page (Q19)', () => {
  function mountGame(): Game {
    vi.restoreAllMocks();
    document.body.innerHTML = MARKUP;
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} });
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: false,
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }));
    stubCanvas();
    window.localStorage.setItem('nd.tour.done', '1');
    return new Game();
  }

  function pointerEvent(type: string, pointerType: string): Event {
    const ev = new Event(type, { bubbles: true, cancelable: true });
    const set = (key: string, value: unknown) => Object.defineProperty(ev, key, { configurable: true, value });
    set('pointerType', pointerType);
    set('pointerId', 1);
    set('isPrimary', true);
    set('button', 0);
    set('clientX', 200);
    set('clientY', 400);
    return ev;
  }

  it('unlocks on the activation events and ignores touch pointerdown and mouse pointerup', () => {
    const cases: Array<[string, () => Event, boolean]> = [
      ['pointerup touch', () => pointerEvent('pointerup', 'touch'), true],
      ['pointerup pen', () => pointerEvent('pointerup', 'pen'), true],
      ['touchend', () => new Event('touchend'), true],
      ['click', () => new Event('click'), true],
      ['keydown', () => new KeyboardEvent('keydown', { key: 'a' }), true],
      ['mousedown', () => new Event('mousedown'), true],
      ['pointerdown mouse', () => pointerEvent('pointerdown', 'mouse'), true],
      ['pointerdown touch', () => pointerEvent('pointerdown', 'touch'), false],
      ['pointerup mouse', () => pointerEvent('pointerup', 'mouse'), false],
    ];
    for (const [label, makeEvent, shouldUnlock] of cases) {
      let unlockCalls = 0;
      let running = false;
      let onRunning: (() => void) | null = null;
      const stop = installAudioUnlock(
        {
          unlock: () => {
            unlockCalls++;
            running = true;
            onRunning?.();
          },
          isRunning: () => running,
          onRunning: (listener) => {
            onRunning = listener;
            return () => {
              onRunning = null;
            };
          },
        },
        window,
      );
      try {
        window.dispatchEvent(makeEvent());
        expect(unlockCalls, `${label} unlock calls`).toBe(shouldUnlock ? 1 : 0);
      } finally {
        stop();
      }
    }
  });

  it('does not rely on window touch pointerdown; touch pointerup and canvas pointerdown unlock', () => {
    const game = mountGame();
    try {
      FakeAudioContext.last = null;
      window.dispatchEvent(pointerEvent('pointerdown', 'touch'));
      expect(FakeAudioContext.last, 'window touch pointerdown alone creates no context').toBeNull();

      // The next activation event (touch pointerup) unlocks.
      window.dispatchEvent(pointerEvent('pointerup', 'touch'));
      expect(FakeAudioContext.last, 'touch pointerup unlocks audio').not.toBeNull();
    } finally {
      game.destroy();
    }

    const second = mountGame();
    try {
      FakeAudioContext.last = null;
      const canvas = document.getElementById('game') as HTMLCanvasElement;
      canvas.dispatchEvent(pointerEvent('pointerdown', 'touch'));
      expect(FakeAudioContext.last, 'canvas pointerdown still unlocks audio').not.toBeNull();
    } finally {
      second.destroy();
    }
  }, 15000);

  it('keeps unlock listeners until running and removes them on destroy', () => {
    const originalAdd = window.addEventListener.bind(window);
    const added: string[] = [];
    const win = window as unknown as {
      addEventListener: (type: string, listener: EventListener, options?: AddEventListenerOptions) => void;
    };
    win.addEventListener = (type, listener, options) => {
      added.push(String(type));
      originalAdd(type, listener, options);
    };
    const game = mountGame();
    try {
      for (const type of AUDIO_UNLOCK_EVENTS) expect(added, `${type} listener`).toContain(type);
    } finally {
      window.addEventListener = originalAdd as typeof window.addEventListener;
      game.destroy();
    }
  }, 15000);
});
