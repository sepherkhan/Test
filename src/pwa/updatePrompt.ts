/**
 * Calm update handshake for the static menu line.
 *
 * The waiting worker stays waiting until the player taps the line and the page
 * posts SKIP_WAITING. A controllerchange reloads once, guarded, into the new
 * build, but only at a safe point: never in a run and never while the SAVE/SKIP
 * name choice or a score post is still pending. The line is shown on the
 * menu/result screens only when those holds are clear. If the player leaves the
 * menu after a tap, the reload waits until they return to the menu.
 * The waiting build id is stored once and cleared after the reload lands on it.
 */
import { getBuildId } from './buildId';

export const UPDATE_LINE_ID = 'sw-update';
export const UPDATE_READY_EN = 'Update ready. Tap to restart.';
export const UPDATE_READY_ZH = '更新已就绪，点击重启。';
export const UPDATE_WAITING_MESSAGE = 'NEON_DODGE_UPDATE_WAITING';
export const GET_BUILD_ID_MESSAGE = 'NEON_DODGE_GET_BUILD_ID';
export const UPDATE_SHOWN_KEY = 'neonDodge.updatePrompt.shownBuild';

export interface WaitingWorkerLike {
  state?: string;
  postMessage(message: unknown): void;
}

export interface ControllerChangeSourceLike {
  addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: AddEventListenerOptions | boolean,
  ): void;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface UpdateNoticeOptions {
  doc?: Document;
  line?: HTMLElement | null;
  storage?: StorageLike | null;
  currentBuildId?: string;
  controllerChangeTarget?: ControllerChangeSourceLike | null;
  reload?: () => void;
  initialScreen?: string;
}

const CARD_RESULT_SCREENS: ReadonlySet<string> = new Set(['gameover', 'clear', 'fail']);
const RESULT_SCREENS: ReadonlySet<string> = new Set([
  ...CARD_RESULT_SCREENS,
  'duel-setter-result',
  'duel-win',
  'duel-loss',
  'duel-draw',
]);

/** Screens where gameplay is active and the update line must stay held. */
export function isInRunScreen(state: string): boolean {
  return (
    state === 'playing' ||
    state === 'paused' ||
    state === 'duel-run' ||
    state === 'duel-paused' ||
    state === 'quick'
  );
}

/** Result cards that cover Home; the line can show in a layer above these. */
export function isCardResultScreen(state: string): boolean {
  return CARD_RESULT_SCREENS.has(state);
}

/** The line is only allowed on the menu or a result screen. */
export function canShowUpdateLine(state: string): boolean {
  return state === 'menu' || RESULT_SCREENS.has(state);
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

function defaultControllerChangeTarget(): ControllerChangeSourceLike | null {
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    return navigator.serviceWorker as unknown as ControllerChangeSourceLike;
  }
  return null;
}

export class UpdateNotice {
  private readonly line: HTMLElement | null;
  private readonly storage: StorageLike | null;
  private readonly currentBuildId: string;
  private readonly controllerChangeTarget: ControllerChangeSourceLike | null;
  private readonly reload: () => void;
  private screen: string;
  private waiting: WaitingWorkerLike | null = null;
  private waitingBuildId: string | null = null;
  private suppressedBuildId: string | null = null;
  private reloadRequested = false;
  private reloaded = false;
  private controllerChanged = false;
  private waitForHome = false;
  private sameBuildActivated: string | null = null;
  private readonly holds = new Set<string>();

  constructor(options: UpdateNoticeOptions = {}) {
    const doc = options.doc ?? document;
    this.line = options.line !== undefined ? options.line : doc.getElementById(UPDATE_LINE_ID);
    this.storage = options.storage !== undefined ? options.storage : defaultStorage();
    this.currentBuildId = options.currentBuildId ?? getBuildId();
    this.controllerChangeTarget =
      options.controllerChangeTarget !== undefined
        ? options.controllerChangeTarget
        : defaultControllerChangeTarget();
    this.reload = options.reload ?? (() => window.location.reload());
    this.screen = options.initialScreen ?? 'menu';

    // After reloading into the waiting build, clear its stored id. If the old
    // build is still open, keep suppressing that same waiting build.
    const stored = this.readStored();
    if (stored !== null) {
      if (stored === this.currentBuildId) this.removeStored();
      else this.suppressedBuildId = stored;
    }

    this.line?.addEventListener('click', this.handleTap);
    this.sync();
  }

  get waitingBuild(): string | null {
    return this.waitingBuildId;
  }

  get isShown(): boolean {
    return !!this.line && !this.line.hidden;
  }

  /** A worker announced itself as waiting for this build id. */
  announce(waiting: WaitingWorkerLike | null | undefined, buildId: string | null | undefined): boolean {
    if (!waiting || !buildId || this.reloadRequested) return false;
    if (buildId === this.currentBuildId) {
      // The page already runs this build (for example after an online reload
      // following an offline load) while the old worker still controls it.
      // Activate the waiting worker now so the shell cache matches the page.
      if (this.sameBuildActivated !== buildId) {
        this.sameBuildActivated = buildId;
        try {
          waiting.postMessage({ type: 'SKIP_WAITING' });
        } catch {
          /* A worker that went away leaves the old worker in control; next load retries. */
        }
      }
      return false;
    }
    if (this.waitingBuildId === buildId) {
      this.waiting = waiting;
      return false;
    }
    this.waiting = waiting;
    this.waitingBuildId = buildId;
    return this.sync();
  }

  /** Keep the line held while a run is on screen; show it on menu/result. */
  setScreen(state: string): void {
    if (this.screen === state) return;
    this.screen = state;
    // A reload requested on Home must not land after a new run or result flow.
    if (this.reloadRequested && state !== 'menu') this.waitForHome = true;
    this.sync();
    this.maybeReload();
  }

  /** Hold the line and any requested reload while a result choice or score post is pending. */
  setHold(reason: string, active: boolean): void {
    if (active) this.holds.add(reason);
    else this.holds.delete(reason);
    this.sync();
    this.maybeReload();
  }

  destroy(): void {
    this.line?.removeEventListener('click', this.handleTap);
  }

  private sync(): boolean {
    const line = this.line;
    const buildId = this.waitingBuildId;
    const eligible =
      !!line &&
      !!this.waiting &&
      !!buildId &&
      canShowUpdateLine(this.screen) &&
      this.holds.size === 0 &&
      buildId !== this.suppressedBuildId &&
      !this.reloadRequested;
    if (eligible && buildId) {
      if (this.readStored() !== buildId) this.writeStored(buildId);
    }
    if (line) {
      line.hidden = !eligible;
      if (eligible) line.removeAttribute('aria-busy');
    }
    return eligible;
  }

  private readStored(): string | null {
    try {
      return this.storage?.getItem(UPDATE_SHOWN_KEY) ?? null;
    } catch {
      return null;
    }
  }

  private writeStored(buildId: string): void {
    try {
      this.storage?.setItem(UPDATE_SHOWN_KEY, buildId);
    } catch {
      /* Storage can be blocked in private tabs; the page still updates. */
    }
  }

  private removeStored(): void {
    try {
      this.storage?.removeItem(UPDATE_SHOWN_KEY);
    } catch {
      /* Ignore blocked storage. */
    }
  }

  private canReloadNow(): boolean {
    return (
      this.reloadRequested &&
      !this.reloaded &&
      this.controllerChanged &&
      this.holds.size === 0 &&
      canShowUpdateLine(this.screen) &&
      (!this.waitForHome || this.screen === 'menu')
    );
  }

  private maybeReload(): void {
    if (!this.canReloadNow()) return;
    this.reloaded = true;
    this.reload();
  }

  private readonly handleTap = (event: Event): void => {
    event.preventDefault();
    if (this.reloadRequested || !this.waiting || !this.waitingBuildId) return;
    if (!canShowUpdateLine(this.screen) || this.holds.size > 0) return;
    this.reloadRequested = true;
    this.waitForHome = false;
    if (this.line) {
      if ('disabled' in this.line) (this.line as HTMLButtonElement).disabled = true;
      this.line.setAttribute('aria-busy', 'true');
      this.line.hidden = true;
    }

    const onControllerChange = () => {
      this.controllerChanged = true;
      this.maybeReload();
    };
    this.controllerChangeTarget?.addEventListener('controllerchange', onControllerChange, { once: true });

    try {
      this.waiting.postMessage({ type: 'SKIP_WAITING' });
    } catch {
      /* If the worker went away, a manual reload still gets the latest build. */
    }
    if (this.waiting.state === 'activated') onControllerChange();
  };
}

let activeNotice: UpdateNotice | null = null;

/** One shared notice for the app page (clears stored state on boot). */
export function getUpdateNotice(): UpdateNotice {
  if (!activeNotice) activeNotice = new UpdateNotice();
  return activeNotice;
}

/** UI state hook: line stays held during runs and appears on menu/result. */
export function setUpdatePromptScreen(state: string): void {
  getUpdateNotice().setScreen(state);
}

/** Hold the prompt and any requested reload while a result choice or score post is pending. */
export function setUpdateHold(reason: string, active: boolean): void {
  getUpdateNotice().setHold(reason, active);
}

/** Test-only reset so each DOM test starts with a fresh notice. */
export function resetUpdateNoticeForTests(): void {
  activeNotice?.destroy();
  activeNotice = null;
}
