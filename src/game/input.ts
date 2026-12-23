/**
 * Input controller: keyboard (arrows / A-D), absolute drag steering on the playfield
 * and the optional on-screen left/right pads for touch devices.
 *
 * Precision rules:
 * - One active pointer only, tracked by pointerId, with pointer capture.
 * - The drag target is set on every pointer event from clientX in field units; clientY is ignored.
 * - No inertia: the orb follows the target and holds its place the moment the finger lifts.
 */

import { PLAYER } from './config';
import { normalizeDragScale, type DragScale } from './dragTuning';
import { clamp } from './math';
import { BALL_SPEED_MAX, BALL_SPEED_MIN, type ControlsMode } from './save';
import type { ControlState } from './types';

export interface InputHandlers {
  /** Escape / P pressed. */
  onPauseToggle: () => void;
  /** Space pressed while no button is focused: pause or resume only, never start a run. */
  onSpaceToggle: () => void;
  /** Enter pressed while no button is focused. */
  onConfirm: () => void;
  /** First user gesture: unlock audio and detect touch devices. */
  onGesture: () => void;
  /** A touch pointer was seen; the layout may need to reserve room for the pads. */
  onTouchDetected: () => void;
}

/** Keys are stored lower-case so Caps Lock and Shift never break steering. */
const LEFT_KEYS = new Set(['arrowleft', 'a']);
const RIGHT_KEYS = new Set(['arrowright', 'd']);
const SLOW_KEYS = new Set(['arrowdown', 's']);
/** Pad dead zone in milliseconds: the time a pad needs to travel PLAYER.padDeadZone units. */
const PAD_DEAD_ZONE_MS = (PLAYER.padDeadZone / PLAYER.padSpeed) * 1000;

export class InputController {
  /** Steering is only accepted while the game is running. */
  enabled = false;

  private canvas: HTMLCanvasElement;
  private readonly leftBtn: HTMLButtonElement;
  private readonly rightBtn: HTMLButtonElement;
  private readonly handlers: InputHandlers;
  private readonly abort = new AbortController();
  private canvasAbort = new AbortController();

  private worldWidth = 750;
  private minX = 38;
  private maxX = 712;

  private targetX: number | null = null;
  private keys = new Set<string>();
  private pointerHeldSince = 0;
  private slowKeyHeldSince = 0;
  private padHeldSince = 0;
  private tapTargetX: number | null = null;
  private tapAxis: -1 | 0 | 1 = 0;

  // Settings: control scheme and input-speed scale. Keyboard steering always works.
  private controlsMode: ControlsMode = 'drag';
  private speedScale = 1;
  // PASS K: drag delta scale only. The raw anchor keeps the touch start point exact.
  private dragScale: DragScale = 1;
  private dragRawX = 0;

  // One active drag pointer only.
  private dragPointer: number | null = null;
  private dragRectLeft = 0;
  private dragRectWidth = 1;
  // Campaign fixed field: fraction of the canvas occupied by the playfield.
  private fieldLeftFrac = 0;
  private fieldWidthFrac = 1;
  private lastPointerX = 0;
  private lastPointerTime = 0;
  private grabUntil = 0;
  private snapPending = false;
  // Playfield long press (>= 350 ms): hold-to-slow only.
  private slowHold = false;
  private slowHoldTimer = 0;
  private slowHoldPointer: number | null = null;
  // Duel: pointerdowns outside the playfield band (HUD / action bar) never steer.
  private dragBandTop = -Infinity;
  private dragBandBottom = Infinity;

  // Pads.
  private padPointers = new Map<number, -1 | 1>();
  private padDir: -1 | 0 | 1 = 0;
  private padHeldUntil = 0;
  private padPressedAt = 0;

  constructor(
    canvas: HTMLCanvasElement,
    leftBtn: HTMLButtonElement,
    rightBtn: HTMLButtonElement,
    handlers: InputHandlers,
  ) {
    this.canvas = canvas;
    this.leftBtn = leftBtn;
    this.rightBtn = rightBtn;
    this.handlers = handlers;
    this.attach();
    this.attachCanvas();
  }

  setBounds(minX: number, maxX: number, worldWidth: number): void {
    this.minX = minX;
    this.maxX = Math.max(minX, maxX);
    this.worldWidth = Math.max(1, worldWidth);
    if (this.targetX !== null) this.targetX = clamp(this.targetX, minX, this.maxX);
  }

  /** Campaign/duel: map clientX through the letterboxed fixed field inside the canvas. */
  setField(offsetX: number, fieldWidthPx: number, canvasWidthPx: number): void {
    const cw = Math.max(1, canvasWidthPx);
    this.fieldLeftFrac = offsetX / cw;
    this.fieldWidthFrac = Math.max(0.0001, fieldWidthPx / cw);
  }

  /** Duel: pointerdowns outside this CSS-pixel y band (the playfield) never steer. */
  setDragBand(top: number, bottom: number): void {
    this.dragBandTop = Number.isFinite(top) ? top : -Infinity;
    this.dragBandBottom = Number.isFinite(bottom) ? bottom : Infinity;
  }

  setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    if (!enabled) this.releaseAll();
  }

  /** Select DRAG, PADS or KEYS. Switching drops any held input. */
  setControlsMode(mode: ControlsMode): void {
    if (mode !== 'drag' && mode !== 'pads' && mode !== 'keys') return;
    if (this.controlsMode === mode) return;
    this.controlsMode = mode;
    this.releaseAll();
  }

  getControlsMode(): ControlsMode {
    return this.controlsMode;
  }

  /** Ball move-speed multiplier (0.6..1.4). Does not touch hazard speed or difficulty. */
  setSpeedScale(scale: number): void {
    if (!Number.isFinite(scale)) return;
    this.speedScale = clamp(scale, BALL_SPEED_MIN / 100, BALL_SPEED_MAX / 100);
  }

  getSpeedScale(): number {
    return this.speedScale;
  }

  /** Drag sensitivity (0.8 Slow, 1.0 Normal, 1.25 Fast). Applies to the next drag move. */
  setDragScale(scale: number): void {
    this.dragScale = normalizeDragScale(scale);
  }

  getDragScale(): DragScale {
    return this.dragScale;
  }

  /** Follow the player position (used after steering with keys/pads or after a reset). */
  setTargetX(x: number): void {
    this.targetX = clamp(x, this.minX, this.maxX);
  }

  get worldX(): number {
    return this.targetX ?? this.worldWidth / 2;
  }

  /** True while a field drag is active. */
  get dragging(): boolean {
    return this.dragPointer !== null;
  }

  /** True while a playfield long press is slowing hazards (never pauses or ends a run). */
  get holdSlow(): boolean {
    return this.slowHold;
  }

  /** Forget any in-progress drag and place the steering target at x. */
  reset(x: number): void {
    this.clearPointer();
    this.tapTargetX = null;
    this.tapAxis = 0;
    this.targetX = clamp(x, this.minX, this.maxX);
  }

  /** Release all held inputs and clear the steering target (pause, blur, tab switch). */
  releaseAll(): void {
    this.keys.clear();
    this.padPointers.clear();
    this.padDir = 0;
    this.padHeldUntil = 0;
    this.slowKeyHeldSince = 0;
    this.padHeldSince = 0;
    this.tapTargetX = null;
    this.tapAxis = 0;
    this.leftBtn.classList.remove('is-held');
    this.rightBtn.classList.remove('is-held');
    this.clearPointer();
  }

  /** True while the player holds a slow input: Down / S, a canvas hold or a pad hold. */
  isSlowHeld(): boolean {
    if (this.dragPointer !== null) return true;
    if (this.padPointers.size > 0) return true;
    return this.keys.has('arrowdown') || this.keys.has('s');
  }

  /** How long the current slow input has been held, in milliseconds. */
  getHoldMs(): number {
    const now = performance.now();
    let ms = 0;
    if (this.dragPointer !== null && this.pointerHeldSince > 0) ms = Math.max(ms, now - this.pointerHeldSince);
    if (this.padPointers.size > 0 && this.padHeldSince > 0) ms = Math.max(ms, now - this.padHeldSince);
    if ((this.keys.has('arrowdown') || this.keys.has('s')) && this.slowKeyHeldSince > 0) {
      ms = Math.max(ms, now - this.slowKeyHeldSince);
    }
    return ms;
  }

  getState(): ControlState {
    const now = performance.now();
    const snap = this.snapPending;
    this.snapPending = false;
    const slow = this.isSlowHeld();
    const speedScale = this.speedScale * (slow ? 0.5 : 1);

    // A field drag always wins over the pads (DRAG mode only).
    if (this.dragPointer !== null && this.controlsMode === 'drag') {
      return { axis: 0, dragTargetX: this.targetX, snap, speedScale, holdSlow: this.slowHold };
    }

    // Quick tap latched between frames: move to the tap point once.
    if (this.tapTargetX !== null && this.controlsMode === 'drag') {
      const tapTarget = this.tapTargetX;
      this.tapTargetX = null;
      this.targetX = tapTarget;
      return { axis: 0, dragTargetX: tapTarget, snap: true, speedScale, holdSlow: this.slowHold };
    }

    let axis = 0;
    const left = this.keys.has('arrowleft') || this.keys.has('a');
    const right = this.keys.has('arrowright') || this.keys.has('d');
    if (left !== right) axis = left ? -1 : 1;
    if (axis === 0 && this.tapAxis !== 0) axis = this.tapAxis;
    if (axis !== 0 && this.tapAxis !== 0) this.tapAxis = 0;

    if (this.controlsMode === 'keys') {
      return { axis, dragTargetX: null, snap: false, speedScale, holdSlow: this.slowHold };
    }

    if (this.padPointers.size > 0) {
      let dir = 0;
      for (const value of this.padPointers.values()) dir += value;
      this.padDir = clamp(dir, -1, 1) as -1 | 0 | 1;
      // Pad dead zone: ignore the first few milliseconds of a press.
      if (now - this.padPressedAt >= PAD_DEAD_ZONE_MS && this.padDir !== 0) axis = this.padDir;
    } else if (this.padDir !== 0) {
      if (now < this.padHeldUntil) {
        if (now - this.padPressedAt >= PAD_DEAD_ZONE_MS) axis = this.padDir;
      } else {
        this.padDir = 0;
      }
    }

    return { axis, dragTargetX: null, snap: false, speedScale, holdSlow: this.slowHold };
  }

  /** Move playfield drag/touch listeners to a fresh canvas after context recovery. */
  rebindCanvas(canvas: HTMLCanvasElement): void {
    if (this.canvas === canvas) return;
    this.clearPointer();
    this.canvasAbort.abort();
    this.canvasAbort = new AbortController();
    this.canvas = canvas;
    this.attachCanvas();
  }

  destroy(): void {
    this.abort.abort();
    this.canvasAbort.abort();
  }

  // ------------------------------------------------------------------------
  // Internals
  // ------------------------------------------------------------------------

  private clearPointer(): void {
    this.dragPointer = null;
    this.dragRawX = 0;
    this.targetX = null;
    this.snapPending = false;
    this.grabUntil = 0;
    this.pointerHeldSince = 0;
    this.clearSlowHold();
  }

  private clearSlowHold(): void {
    if (this.slowHoldTimer) window.clearTimeout(this.slowHoldTimer);
    this.slowHoldTimer = 0;
    this.slowHoldPointer = null;
    this.slowHold = false;
  }

  /** Start the 350 ms playfield long-press timer (hold-to-slow only). */
  private beginSlowHold(pointerId: number): void {
    this.clearSlowHold();
    this.slowHoldPointer = pointerId;
    this.slowHoldTimer = window.setTimeout(() => {
      this.slowHoldTimer = 0;
      if (!this.enabled || this.slowHoldPointer !== pointerId) return;
      this.slowHold = true;
    }, 350);
  }

  /** Map clientX to unclamped field units (the drag anchor). */
  private rawWorldXFromClientX(clientX: number): number {
    const screenFrac = (clientX - this.dragRectLeft) / Math.max(1, this.dragRectWidth);
    return ((screenFrac - this.fieldLeftFrac) / this.fieldWidthFrac) * this.worldWidth;
  }

  /** Clamp a raw drag position to the playfield and apply the small-move dead zone. */
  private setTargetFromRawX(rawX: number, force: boolean): void {
    const next = clamp(rawX, this.minX, this.maxX);
    // Dead zone: ignore tiny finger jitter unless this move must snap.
    if (!force && this.targetX !== null && Math.abs(next - this.targetX) < PLAYER.dragDeadZone) return;
    this.targetX = next;
  }

  /** Start a drag at clientX: the touch start point is never scaled. */
  private setTargetFromClientX(clientX: number, force: boolean): void {
    this.dragRawX = this.rawWorldXFromClientX(clientX);
    this.setTargetFromRawX(this.dragRawX, force);
  }

  private attach(): void {
    const { signal } = this.abort;

    window.addEventListener(
      'keydown',
      (e: KeyboardEvent) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        // Typing in a name field must never steer, pause or start the game.
        const origin = e.target as HTMLElement | null;
        if (
          origin &&
          (origin.tagName === 'INPUT' || origin.tagName === 'TEXTAREA' || origin.isContentEditable)
        ) {
          return;
        }
        const key = e.key.toLowerCase();
        if (LEFT_KEYS.has(key) || RIGHT_KEYS.has(key)) {
          e.preventDefault();
          if (e.repeat) return;
          this.keys.add(key);
          this.tapAxis = LEFT_KEYS.has(key) ? -1 : 1;
          this.handlers.onGesture();
          return;
        }
        if (SLOW_KEYS.has(key)) {
          e.preventDefault();
          if (e.repeat) return;
          if (!this.keys.has(key)) this.slowKeyHeldSince = performance.now();
          this.keys.add(key);
          this.handlers.onGesture();
          return;
        }
        if (key === 'escape' || key === 'p') {
          if (!e.repeat) this.handlers.onPauseToggle();
          return;
        }
        if (key === ' ' || key === 'enter' || key === 'spacebar') {
          const target = e.target as HTMLElement | null;
          const control =
            target && typeof target.closest === 'function'
              ? target.closest<HTMLElement>('button, a, [role="button"], [role="option"], [role="radio"]')
              : null;
          // A focused control that is still visible handles Enter natively.
          // Space never starts a run: block it on run-start controls.
          // A hidden control left over from a closed screen must not swallow the key.
          if (control && control.getClientRects().length > 0) {
            if (
              key !== ' ' &&
              key !== 'spacebar'
            ) {
              return;
            }
            if (
              control.matches(
                '#btn-launch-start, #btn-home-play, #btn-start, #btn-campaign, #btn-quick, #btn-duel, #btn-levels, #btn-chain-start, #btn-intro-play, .level-card, .level-tile, [data-level-id], #btn-duel-start, #btn-duel-challenge-start, #btn-duel-lobby-start, #btn-duel-resume, #btn-quick-ready, #btn-quick-rematch, [id$="-retry"], [id$="-replay"]',
              )
            ) {
              e.preventDefault();
              return;
            }
            return;
          }
          e.preventDefault();
          if (e.repeat) return;
          if (key === 'enter') this.handlers.onConfirm();
          else this.handlers.onSpaceToggle();
        }
      },
      { signal },
    );

    window.addEventListener(
      'keyup',
      (e: KeyboardEvent) => {
        this.keys.delete(e.key.toLowerCase());
      },
      { signal },
    );

    window.addEventListener('blur', () => this.releaseAll(), { signal });
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) this.releaseAll();
      },
      { signal },
    );

    // On-screen steering pads.
    const bindPad = (btn: HTMLButtonElement, dir: -1 | 1) => {
      btn.addEventListener(
        'pointerdown',
        (e: PointerEvent) => {
          e.preventDefault();
          e.stopPropagation();
          this.handlers.onGesture();
          this.handlers.onTouchDetected();
          if (!this.enabled) return;
          // KEYS mode disables the touch pads; otherwise a field drag wins over a pad.
          if (this.controlsMode === 'keys') return;
          if (this.dragPointer !== null && this.controlsMode === 'drag') return;
          // One pad pointer only: a second finger never changes or releases steering.
          if (this.padPointers.size > 0) return;
          this.padPointers.set(e.pointerId, dir);
          this.padPressedAt = performance.now();
          this.padHeldUntil = 0;
          this.padHeldSince = performance.now();
          btn.classList.add('is-held');
          try {
            btn.setPointerCapture(e.pointerId);
          } catch {
            /* Ignore. */
          }
        },
        { signal },
      );
      const release = (e: PointerEvent) => {
        if (!this.padPointers.delete(e.pointerId)) return;
        // 10 ms hysteresis so a quick tap still latches.
        this.padHeldUntil = performance.now() + PLAYER.padHysteresis * 1000;
        // Pad release clears the steering target: the orb holds its place.
        this.targetX = null;
        this.syncPadClasses();
      };
      btn.addEventListener('pointerup', release, { signal });
      btn.addEventListener('pointercancel', release, { signal });
      btn.addEventListener('lostpointercapture', release, { signal });
      btn.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
    };
    bindPad(this.leftBtn, -1);
    bindPad(this.rightBtn, 1);
  }

  private attachCanvas(): void {
    const { signal } = this.canvasAbort;

    // Drag steering on the playfield: one pointer, absolute position, no inertia.
    this.canvas.addEventListener(
      'pointerdown',
      (e: PointerEvent) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        this.handlers.onGesture();
        if (e.pointerType === 'touch') this.handlers.onTouchDetected();
        if (!this.enabled) return;
        // PADS and KEYS modes ignore field drags.
        if (this.controlsMode !== 'drag') return;
        if (this.dragPointer !== null) return;
        // One primary pointer only: a palm or second finger never steers or steals hold-to-slow.
        if (e.pointerType === 'touch' && e.isPrimary === false) return;
        const rect = this.canvas.getBoundingClientRect();
        const localY = e.clientY - rect.top;
        if (localY < this.dragBandTop || localY > this.dragBandBottom) return;
        // Ignore touches in the letterbox bands outside the playfield.
        const fieldLeft = rect.left + rect.width * this.fieldLeftFrac;
        const fieldRight = fieldLeft + rect.width * this.fieldWidthFrac;
        if (e.clientX < fieldLeft - 1 || e.clientX > fieldRight + 1) return;
        this.beginSlowHold(e.pointerId);
        e.preventDefault();
        this.dragPointer = e.pointerId;
        this.pointerHeldSince = performance.now();
        this.dragRectLeft = rect.left;
        this.dragRectWidth = Math.max(1, rect.width);
        this.lastPointerX = e.clientX;
        this.lastPointerTime = e.timeStamp || performance.now();
        this.grabUntil = performance.now() + PLAYER.grabSnap * 1000;
        this.snapPending = true;
        this.setTargetFromClientX(e.clientX, true);
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch {
          /* Pointer capture is best-effort. */
        }
      },
      { signal },
    );

    this.canvas.addEventListener(
      'pointermove',
      (e: PointerEvent) => {
        if (e.pointerId !== this.dragPointer) return;
        const now = e.timeStamp || performance.now();
        const dt = Math.max(0.001, (now - this.lastPointerTime) / 1000);
        const dxWorld =
          ((e.clientX - this.lastPointerX) / Math.max(1, this.dragRectWidth) / this.fieldWidthFrac) * this.worldWidth;
        // PASS K: only the move delta is scaled. The touch start/anchor stays unscaled.
        const scaledDx = dxWorld * this.dragScale;
        const speed = Math.abs(scaledDx) / dt;
        this.lastPointerX = e.clientX;
        this.lastPointerTime = now;
        this.dragRawX += scaledDx;
        const snap =
          Math.abs(scaledDx) > PLAYER.snapDistance || speed > PLAYER.snapSpeed || now < this.grabUntil;
        if (snap) this.snapPending = true;
        this.setTargetFromRawX(this.dragRawX, snap);
      },
      { signal },
    );

    const endDrag = (e: PointerEvent) => {
      if (this.slowHoldPointer === e.pointerId) this.clearSlowHold();
      if (e.pointerId !== this.dragPointer) return;
      // A very quick tap can go down and up between two frames: latch its target
      // for one frame so "drag to move" always moves the orb.
      const pendingSnap = this.snapPending;
      const tappedX = this.targetX;
      this.clearPointer();
      if (pendingSnap && tappedX !== null) this.tapTargetX = tappedX;
    };
    this.canvas.addEventListener('pointerup', endDrag, { signal });
    this.canvas.addEventListener('pointercancel', endDrag, { signal });
    this.canvas.addEventListener('lostpointercapture', endDrag, { signal });

    // Stop iOS page scroll, rubber-band and pinch while a run accepts touch steering.
    this.canvas.addEventListener(
      'touchmove',
      (e: TouchEvent) => {
        if (this.enabled) e.preventDefault();
      },
      { signal, passive: false },
    );
  }

  private syncPadClasses(): void {
    const dirs = Array.from(this.padPointers.values());
    this.leftBtn.classList.toggle('is-held', dirs.includes(-1));
    this.rightBtn.classList.toggle('is-held', dirs.includes(1));
  }
}
