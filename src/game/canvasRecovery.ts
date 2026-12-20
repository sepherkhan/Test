/**
 * Canvas 2D lifecycle support for iOS Safari/WebKit.
 *
 * WebKit bug 195325: a canvas with no strong references is not reclaimed fast.
 * Set width and height to 0 before dropping a canvas reference.
 *
 * WebKit bug 186799597 (fixed in Safari 27.3): a canvas 2D context can remain
 * unusable after a temporary failure to allocate its backing store. A 1 x 1
 * probe canvas checks for a readable pixel. getImageData runs on that probe
 * only, never on the game canvas.
 */

export const CANVAS_PROBE_INTERVAL_MS = 1000;
export const CANVAS_PROBE_FAILURE_LIMIT = 3;

/** Free a canvas backing store before the last reference is dropped. */
export function releaseCanvas(canvas: HTMLCanvasElement | null | undefined): void {
  if (!canvas) return;
  try {
    canvas.width = 0;
  } catch {
    /* A mock or detached canvas can refuse the write. */
  }
  try {
    canvas.height = 0;
  } catch {
    /* A mock or detached canvas can refuse the write. */
  }
}

/** Make the 1 x 1 probe canvas. Returns null outside a DOM. */
export function createProbeCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const probe = document.createElement('canvas');
  probe.width = 1;
  probe.height = 1;
  return probe;
}

/** Read one white pixel from the probe. Any throw, empty data or clear pixel fails. */
export function probeCanvas2d(probe: HTMLCanvasElement | null | undefined): boolean {
  if (!probe) return false;
  try {
    if (probe.width !== 1) probe.width = 1;
    if (probe.height !== 1) probe.height = 1;
    const c = probe.getContext('2d');
    if (!c) return false;
    if (typeof c.setTransform === 'function') c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
    if (typeof c.clearRect === 'function') c.clearRect(0, 0, 1, 1);
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, 1, 1);
    const pixel = c.getImageData(0, 0, 1, 1);
    if (!pixel || !pixel.data || pixel.data.length < 4) return false;
    return pixel.data[3] > 0;
  } catch {
    return false;
  }
}

export interface CanvasHealthWatchdogOptions {
  /** Rebuild the game canvas and its contexts. Runs at most once per live run. */
  onRecover: () => void;
  createProbe?: () => HTMLCanvasElement | null;
  readProbe?: (probe: HTMLCanvasElement) => boolean;
  log?: (message: string) => void;
  intervalMs?: number;
  failureLimit?: number;
}

/**
 * Checks the Canvas 2D backing store once per second while a run is live.
 * Three failed reads in a row call onRecover once. A successful read clears
 * the failure streak. The probe canvas stays separate from the game canvas.
 */
export class CanvasHealthWatchdog {
  readonly intervalMs: number;
  readonly failureLimit: number;

  private readonly createProbe: () => HTMLCanvasElement | null;
  private readonly readProbe: (probe: HTMLCanvasElement) => boolean;
  private readonly onRecover: () => void;
  private readonly log: ((message: string) => void) | undefined;

  private probe: HTMLCanvasElement | null = null;
  private lastCheckAt: number | null = null;
  private failures = 0;
  private live = false;
  private recovered = false;

  constructor(options: CanvasHealthWatchdogOptions) {
    this.onRecover = options.onRecover;
    this.createProbe = options.createProbe ?? createProbeCanvas;
    this.readProbe = options.readProbe ?? probeCanvas2d;
    this.log = options.log;
    this.intervalMs = Math.max(1, options.intervalMs ?? CANVAS_PROBE_INTERVAL_MS);
    this.failureLimit = Math.max(1, Math.round(options.failureLimit ?? CANVAS_PROBE_FAILURE_LIMIT));
  }

  get isLive(): boolean {
    return this.live;
  }

  get consecutiveFailures(): number {
    return this.failures;
  }

  get recoveryUsed(): boolean {
    return this.recovered;
  }

  /** Call with true while a run is live. Leaving a run resets the probe streak. */
  setLive(live: boolean): void {
    const next = Boolean(live);
    if (next === this.live) return;
    this.live = next;
    this.lastCheckAt = null;
    this.failures = 0;
    if (!next) {
      this.recovered = false;
      this.releaseProbe();
    }
  }

  /**
   * Call once per frame with a monotonic time in ms. Returns true when this
   * call ran a probe.
   */
  tick(nowMs: number): boolean {
    if (!this.live || !Number.isFinite(nowMs)) return false;
    if (this.lastCheckAt === null) {
      this.lastCheckAt = nowMs;
      return false;
    }
    if (nowMs - this.lastCheckAt < this.intervalMs) return false;
    this.lastCheckAt = nowMs;

    if (this.readOnce()) {
      this.failures = 0;
      return true;
    }

    this.failures += 1;
    if (this.failures >= this.failureLimit && !this.recovered) {
      this.recovered = true;
      this.releaseProbe();
      try {
        this.onRecover();
      } catch (error) {
        const detail = error instanceof Error ? error.message || error.name : String(error ?? 'unknown');
        try {
          this.log?.(`Canvas recovery callback failed: ${detail}`);
        } catch {
          /* Logging must never break the loop. */
        }
      }
    }
    return true;
  }

  /** Drop the probe canvas (zero its backing store first). */
  dispose(): void {
    this.live = false;
    this.lastCheckAt = null;
    this.failures = 0;
    this.recovered = false;
    this.releaseProbe();
  }

  private readOnce(): boolean {
    try {
      if (!this.probe) {
        const created = this.createProbe();
        if (!created) return false;
        created.width = 1;
        created.height = 1;
        this.probe = created;
      }
      if (this.probe.width !== 1) this.probe.width = 1;
      if (this.probe.height !== 1) this.probe.height = 1;
      return this.readProbe(this.probe);
    } catch {
      return false;
    }
  }

  private releaseProbe(): void {
    releaseCanvas(this.probe);
    this.probe = null;
  }
}
