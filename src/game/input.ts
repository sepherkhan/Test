/**
 * Input controller: keyboard (arrows / A-D), drag anywhere on the playfield,
 * and the optional on-screen left/right buttons for touch devices.
 */

import { clamp } from './math';
import type { ControlState } from './types';

export interface InputHandlers {
  /** Escape / P pressed. */
  onPauseToggle: () => void;
  /** Enter / Space pressed while no button is focused. */
  onConfirm: () => void;
  /** First user gesture: unlock audio and detect touch devices. */
  onGesture: () => void;
  /** A touch pointer was seen; the layout may need to reserve room for the pads. */
  onTouchDetected: () => void;
}

const LEFT_KEYS = new Set(['ArrowLeft', 'a', 'A']);
const RIGHT_KEYS = new Set(['ArrowRight', 'd', 'D']);
/** Drag gain: the orb travels slightly further than the finger for relaxed thumb play. */
const DRAG_GAIN = 1.3;

export class InputController {
  /** Steering is only accepted while the game is running. */
  enabled = false;

  private readonly canvas: HTMLCanvasElement;
  private readonly leftBtn: HTMLButtonElement;
  private readonly rightBtn: HTMLButtonElement;
  private readonly handlers: InputHandlers;
  private readonly abort = new AbortController();

  private worldWidth = 750;
  private minX = 38;
  private maxX = 712;

  private targetX: number | null = null;
  private keys = new Set<string>();
  private buttons = new Map<number, -1 | 1>();

  private dragPointer: number | null = null;
  private dragStartClientX = 0;
  private dragRectWidth = 1;
  private dragBaseWorldX = 0;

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
  }

  setBounds(minX: number, maxX: number, worldWidth: number): void {
    this.minX = minX;
    this.maxX = Math.max(minX, maxX);
    this.worldWidth = Math.max(1, worldWidth);
    if (this.targetX !== null) this.targetX = clamp(this.targetX, minX, this.maxX);
  }

  setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    if (!enabled) this.releaseAll();
  }

  /** Follow the player position (used after steering with keys/buttons or after a reset). */
  setTargetX(x: number): void {
    this.targetX = clamp(x, this.minX, this.maxX);
  }

  get worldX(): number {
    return this.targetX ?? this.worldWidth / 2;
  }

  /** Forget any in-progress drag and place the steering target at x. */
  reset(x: number): void {
    this.dragPointer = null;
    this.targetX = clamp(x, this.minX, this.maxX);
  }

  /** Release all held inputs (used when pausing or losing focus). */
  releaseAll(): void {
    this.keys.clear();
    this.buttons.clear();
    this.leftBtn.classList.remove('is-held');
    this.rightBtn.classList.remove('is-held');
    this.dragPointer = null;
  }

  getState(): ControlState {
    let axis = 0;
    let fast = false;
    for (const key of this.keys) {
      if (key === 'ArrowLeft' || key === 'a') axis -= 1;
      else if (key === 'ArrowRight' || key === 'd') axis += 1;
    }
    for (const dir of this.buttons.values()) {
      axis += dir;
      fast = true;
    }
    axis = clamp(axis, -1, 1);
    return {
      axis,
      fast,
      dragTargetX: this.dragPointer !== null ? this.targetX : null,
    };
  }

  destroy(): void {
    this.abort.abort();
  }

  private attach(): void {
    const { signal } = this.abort;

    window.addEventListener(
      'keydown',
      (e: KeyboardEvent) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const key = e.key;
        if (LEFT_KEYS.has(key) || RIGHT_KEYS.has(key)) {
          e.preventDefault();
          this.keys.add(key);
          this.handlers.onGesture();
          return;
        }
        if (key === 'Escape' || key === 'p' || key === 'P') {
          if (!e.repeat) this.handlers.onPauseToggle();
          return;
        }
        if (key === ' ' || key === 'Enter') {
          const target = e.target as HTMLElement | null;
          if (target && typeof target.closest === 'function' && target.closest('button')) return;
          e.preventDefault();
          if (!e.repeat) this.handlers.onConfirm();
        }
      },
      { signal },
    );

    window.addEventListener(
      'keyup',
      (e: KeyboardEvent) => {
        this.keys.delete(e.key);
      },
      { signal },
    );

    window.addEventListener('blur', () => this.releaseAll(), { signal });

    // Drag steering on the playfield.
    this.canvas.addEventListener(
      'pointerdown',
      (e: PointerEvent) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        this.handlers.onGesture();
        if (e.pointerType === 'touch') this.handlers.onTouchDetected();
        if (!this.enabled) return;
        if (this.dragPointer !== null) return;
        e.preventDefault();
        const rect = this.canvas.getBoundingClientRect();
        this.dragPointer = e.pointerId;
        this.dragStartClientX = e.clientX;
        this.dragRectWidth = Math.max(1, rect.width);
        this.dragBaseWorldX = this.targetX ?? this.worldWidth / 2;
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
        const pointerDx = e.clientX - this.dragStartClientX;
        const worldDx = (pointerDx / this.dragRectWidth) * this.worldWidth * DRAG_GAIN;
        this.targetX = clamp(this.dragBaseWorldX + worldDx, this.minX, this.maxX);
      },
      { signal },
    );

    const endDrag = (e: PointerEvent) => {
      if (e.pointerId === this.dragPointer) this.dragPointer = null;
    };
    this.canvas.addEventListener('pointerup', endDrag, { signal });
    this.canvas.addEventListener('pointercancel', endDrag, { signal });
    this.canvas.addEventListener('lostpointercapture', endDrag, { signal });

    // On-screen steering pads.
    const bindPad = (btn: HTMLButtonElement, dir: -1 | 1) => {
      btn.addEventListener(
        'pointerdown',
        (e: PointerEvent) => {
          e.preventDefault();
          e.stopPropagation();
          this.handlers.onGesture();
          this.handlers.onTouchDetected();
          this.buttons.set(e.pointerId, dir);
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
        if (!this.buttons.delete(e.pointerId)) return;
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

  private syncPadClasses(): void {
    const dirs = Array.from(this.buttons.values());
    this.leftBtn.classList.toggle('is-held', dirs.includes(-1));
    this.rightBtn.classList.toggle('is-held', dirs.includes(1));
  }
}
