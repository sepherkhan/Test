import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AUDIO_UNLOCK_EVENTS,
  installAudioUnlock,
  isAudioActivationEvent,
  type AudioUnlockEngine,
  type AudioUnlockTarget,
} from '../src/game/audioUnlock';
import { AUDIO_RESUME_TIMEOUT_MS, AudioEngine } from '../src/game/audio';

class FakeTarget implements AudioUnlockTarget {
  listeners = new Map<string, Set<EventListener>>();
  added: string[] = [];

  addEventListener(type: string, listener: EventListener): void {
    this.added.push(type);
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener);
  }

  removeEventListener(type: string, listener: EventListener): void {
    this.listeners.get(type)?.delete(listener);
  }

  dispatch(type: string, pointerType?: string): void {
    const event = { type, pointerType } as unknown as Event;
    for (const listener of [...(this.listeners.get(type) ?? [])]) listener(event);
  }

  listenerCount(): number {
    let count = 0;
    for (const set of this.listeners.values()) count += set.size;
    return count;
  }
}

class FakeEngine implements AudioUnlockEngine {
  unlockCount = 0;
  running = false;
  autoRun = false;
  private runningListeners = new Set<() => void>();

  unlock(): void {
    this.unlockCount++;
    if (this.autoRun) this.running = true;
  }

  isRunning(): boolean {
    return this.running;
  }

  onRunning(listener: () => void): () => void {
    this.runningListeners.add(listener);
    return () => {
      this.runningListeners.delete(listener);
    };
  }

  markRunning(): void {
    this.running = true;
    for (const listener of [...this.runningListeners]) listener();
  }
}

class FakeParam {
  value = 0;
  setValueAtTime(): void {}
  exponentialRampToValueAtTime(): void {}
  setTargetAtTime(): void {}
}

class FakeNode {
  connect(): void {}
}

class HangingAudioContext {
  static last: HangingAudioContext | null = null;
  currentTime = 0;
  sampleRate = 48000;
  state = 'suspended';
  destination = new FakeNode();
  resumeCalls = 0;
  suspendCalls = 0;

  constructor() {
    HangingAudioContext.last = this;
  }
  createGain(): { gain: FakeParam; connect(): void } {
    return { gain: new FakeParam(), connect() {} };
  }
  createDynamicsCompressor(): Record<string, FakeParam> & { connect(): void } {
    return {
      threshold: new FakeParam(),
      knee: new FakeParam(),
      ratio: new FakeParam(),
      attack: new FakeParam(),
      release: new FakeParam(),
      connect() {},
    };
  }
  createBiquadFilter(): { type: string; frequency: FakeParam; Q: FakeParam; connect(): void } {
    return { type: 'lowpass', frequency: new FakeParam(), Q: new FakeParam(), connect() {} };
  }
  addEventListener(): void {}
  removeEventListener(): void {}
  resume(): Promise<void> {
    this.resumeCalls++;
    // A resume that never settles must never block the gesture handler.
    return new Promise<void>(() => {});
  }
  suspend(): Promise<void> {
    this.suspendCalls++;
    return Promise.resolve();
  }
}

let savedAudioCtor: unknown;
const engines: AudioEngine[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  const w = window as unknown as { AudioContext?: unknown; webkitAudioContext?: unknown };
  savedAudioCtor = w.AudioContext;
  w.AudioContext = HangingAudioContext;
  delete w.webkitAudioContext;
  HangingAudioContext.last = null;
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
  const w = window as unknown as { AudioContext?: unknown; webkitAudioContext?: unknown };
  w.AudioContext = savedAudioCtor;
  vi.useRealTimers();
});

describe('audio unlock listeners (Q19)', () => {
  it('listens on keydown, mousedown, pointerdown, pointerup, touchend and click', () => {
    expect([...AUDIO_UNLOCK_EVENTS]).toEqual(['keydown', 'mousedown', 'pointerdown', 'pointerup', 'touchend', 'click']);
    const target = new FakeTarget();
    const audio = new FakeEngine();
    audio.running = true;
    installAudioUnlock(audio, target);
    expect([...new Set(target.added)].sort()).toEqual([...AUDIO_UNLOCK_EVENTS].sort());
    expect(target.added).toContain('pointerup');
    expect(target.added).toContain('touchend');
    expect(target.added).toContain('click');
    expect(target.added).toContain('keydown');
    expect(target.added).toContain('pointerdown');
    expect(target.added).not.toContain('touchstart');
  });

  it('uses only events that carry user activation on iOS Safari', () => {
    expect(isAudioActivationEvent({ type: 'pointerdown', pointerType: 'touch' })).toBe(false);
    expect(isAudioActivationEvent({ type: 'touchstart' })).toBe(false);
    expect(isAudioActivationEvent({ type: 'pointerdown', pointerType: 'mouse' })).toBe(true);
    expect(isAudioActivationEvent({ type: 'pointerup', pointerType: 'touch' })).toBe(true);
    expect(isAudioActivationEvent({ type: 'pointerup', pointerType: 'pen' })).toBe(true);
    expect(isAudioActivationEvent({ type: 'pointerup', pointerType: 'mouse' })).toBe(false);
    expect(isAudioActivationEvent({ type: 'keydown' })).toBe(true);
    expect(isAudioActivationEvent({ type: 'mousedown' })).toBe(true);
    expect(isAudioActivationEvent({ type: 'touchend' })).toBe(true);
    expect(isAudioActivationEvent({ type: 'click' })).toBe(true);
    expect(isAudioActivationEvent({ type: 'pointermove' })).toBe(false);
  });

  it('keeps the listeners until running, calls unlock only for activation events, then removes them', () => {
    const target = new FakeTarget();
    const audio = new FakeEngine();
    installAudioUnlock(audio, target);

    // Touch pointerdown does not activate audio and does not remove listeners.
    target.dispatch('pointerdown', 'touch');
    expect(audio.unlockCount).toBe(0);
    expect(target.listenerCount()).toBe(AUDIO_UNLOCK_EVENTS.length);

    // A real activation event calls unlock once; not running yet, so listeners stay.
    target.dispatch('pointerup', 'touch');
    expect(audio.unlockCount).toBe(1);
    expect(target.listenerCount()).toBe(AUDIO_UNLOCK_EVENTS.length);

    // A second event while still suspended calls unlock again (one resume per attempt).
    target.dispatch('touchend');
    expect(audio.unlockCount).toBe(2);

    // When the AudioContext reports running, every listener is removed.
    audio.markRunning();
    expect(target.listenerCount()).toBe(0);
    target.dispatch('click');
    target.dispatch('keydown');
    expect(audio.unlockCount).toBe(2);
  });

  it('removes the listeners at once when audio is already running', () => {
    const target = new FakeTarget();
    const audio = new FakeEngine();
    audio.running = true;
    installAudioUnlock(audio, target);
    expect(target.listenerCount()).toBe(0);
    target.dispatch('keydown');
    expect(audio.unlockCount).toBe(0);
  });

  it('removes the listeners after the AudioContext reaches running', async () => {
    class ResolvingAudioContext extends HangingAudioContext {
      resume(): Promise<void> {
        this.resumeCalls++;
        this.state = 'running';
        return Promise.resolve();
      }
    }
    (window as unknown as { AudioContext?: unknown }).AudioContext = ResolvingAudioContext;
    const audio = new AudioEngine();
    engines.push(audio);
    const target = new FakeTarget();
    installAudioUnlock(audio, target);
    target.dispatch('pointerup', 'touch');
    const ctx = HangingAudioContext.last!;
    expect(ctx.resumeCalls).toBe(1);
    expect(audio.isRunning()).toBe(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(target.listenerCount()).toBe(0, 'listeners are removed once running');
    target.dispatch('keydown');
    expect(ctx.resumeCalls).toBe(1);
  });

  it('never blocks the caller when resume() hangs, and makes one resume per attempt', async () => {
    const audio = new AudioEngine();
    engines.push(audio);
    const target = new FakeTarget();
    installAudioUnlock(audio, target);

    // dispatch() returns synchronously: nothing awaits the hanging resume.
    const returned = target.dispatch('keydown');
    expect(returned).toBeUndefined();
    const ctx = HangingAudioContext.last!;
    expect(ctx).not.toBeNull();
    expect(ctx.resumeCalls).toBe(1);
    expect(audio.isRunning()).toBe(false);

    // More activation events in the same attempt do not call resume again.
    target.dispatch('pointerup', 'touch');
    target.dispatch('touchend');
    target.dispatch('click');
    target.dispatch('mousedown');
    target.dispatch('pointerdown', 'mouse');
    expect(ctx.resumeCalls).toBe(1, 'one resume per attempt');
    expect(target.listenerCount()).toBe(AUDIO_UNLOCK_EVENTS.length, 'listeners stay until running');

    await Promise.resolve();
    expect(ctx.resumeCalls).toBe(1);
    expect(audio.isRunning()).toBe(false);

    // The existing 1500 ms guard still settles the hanging resume.
    vi.advanceTimersByTime(AUDIO_RESUME_TIMEOUT_MS - 1);
    expect(audio.isAudioDead()).toBe(false);
    vi.advanceTimersByTime(1);
    expect(audio.isAudioDead()).toBe(true);
    expect(ctx.resumeCalls).toBe(1);
  });
});
