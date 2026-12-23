/**
 * iOS Safari audio unlock listeners (Q19).
 *
 * A touch pointerdown and touchstart do not carry user activation on iOS
 * Safari. Only keydown, mousedown, pointerdown with pointerType "mouse",
 * pointerup with pointerType not "mouse", and touchend do (click follows an
 * activated gesture). Listen on all of them, keep the listeners until the
 * AudioContext state is "running", and never await resume() in a handler.
 */
export const AUDIO_UNLOCK_EVENTS = [
  'keydown',
  'mousedown',
  'pointerdown',
  'pointerup',
  'touchend',
  'click',
] as const;

export type AudioUnlockEventName = (typeof AUDIO_UNLOCK_EVENTS)[number];

export interface UnlockEventLike {
  type?: string;
  pointerType?: string;
}

/** True only for events that carry user activation on iOS Safari. */
export function isAudioActivationEvent(event: UnlockEventLike | null | undefined): boolean {
  const type = event?.type;
  if (type === 'pointerdown') return event?.pointerType === 'mouse';
  if (type === 'pointerup') return event?.pointerType !== 'mouse';
  return type === 'keydown' || type === 'mousedown' || type === 'touchend' || type === 'click';
}

export interface AudioUnlockEngine {
  unlock(): void;
  isRunning(): boolean;
  onRunning(listener: () => void): () => void;
}

export interface AudioUnlockTarget {
  addEventListener(type: string, listener: EventListener, options?: AddEventListenerOptions): void;
  removeEventListener(type: string, listener: EventListener, options?: EventListenerOptions): void;
}

/**
 * Attach the unlock listeners. They stay until the AudioContext reports
 * "running", then they are removed. Returns a stop function for teardown.
 */
export function installAudioUnlock(
  audio: AudioUnlockEngine,
  target: AudioUnlockTarget,
  signal?: AbortSignal,
): () => void {
  let stopped = false;
  let offRunning: (() => void) | null = null;

  const handler = (event: Event): void => {
    if (stopped) return;
    if (!isAudioActivationEvent(event as unknown as UnlockEventLike)) return;
    try {
      audio.unlock();
    } catch {
      /* A gesture handler must never throw. */
    }
    if (audio.isRunning()) stop();
  };

  const stop = (): void => {
    if (stopped) return;
    stopped = true;
    for (const type of AUDIO_UNLOCK_EVENTS) target.removeEventListener(type, handler);
    offRunning?.();
    offRunning = null;
  };

  for (const type of AUDIO_UNLOCK_EVENTS) {
    target.addEventListener(type, handler, signal ? { passive: true, signal } : { passive: true });
  }
  offRunning = audio.onRunning(stop);
  if (audio.isRunning()) stop();
  return stop;
}
