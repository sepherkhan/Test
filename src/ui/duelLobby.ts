/**
 * DUEL LOBBY DOM: create room, join by 4-character code, waiting state,
 * computer-player tap, copy confirmation and the static power-up legend.
 * Calm Play and Reduce Motion friendly; no red and no new sound calls.
 */

import type { RoomBotTier, RoomJson } from '../net/roomClient';
import { t } from '../game/strings';
import { getLang } from '../i18n';
import { readRecentRoomEntries } from '../game/recentRooms';
import {
  ROOM_BOT_WAIT_MS,
  isValidRoomCode,
  lobbyBotButtonVisible,
  lobbyBotWaitRemaining,
  lobbyCopyCode,
  lobbyTierEditable,
  normalizeRoomCodeInput,
  roomCodeCells,
} from './duelLobbyState';

export interface DuelLobbyUIHandlers {
  onBack: () => void;
  onCreate: () => void;
  onJoin: (code: string) => void;
  onEdit: () => void;
  onLeave: () => void;
  onBot: () => void;
  onTier: (tier: RoomBotTier) => void;
  onStart: () => void;
  onLookupRecent?: (code: string) => Promise<boolean>;
  onNewRoom?: (name: string) => void;
}

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`NEON DODGE: missing element #${id}`);
  return el as T;
}

function storageOrNull(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch {
    /* Storage blocked. */
  }
  return null;
}

/** First visit shows duel.intro once, then sets nd.duelIntro true. */
export function readDuelIntroSeen(storage: Storage | null = storageOrNull()): boolean {
  try {
    return storage?.getItem('nd.duelIntro') === 'true';
  } catch {
    return false;
  }
}

export function markDuelIntroSeen(storage: Storage | null = storageOrNull()): void {
  try {
    storage?.setItem('nd.duelIntro', 'true');
  } catch {
    /* Storage blocked: the note can show again next time. */
  }
}

export class DuelLobbyUI {
  private readonly abort = new AbortController();
  private readonly handlers: DuelLobbyUIHandlers;

  private readonly lobby: HTMLElement;
  private readonly screen: HTMLElement;
  private readonly start: HTMLElement;
  private readonly waiting: HTMLElement;
  private readonly intro: HTMLElement;
  private readonly boxes: HTMLElement[];
  private readonly codeInput: HTMLInputElement;
  private readonly btnCreate: HTMLButtonElement;
  private readonly btnJoin: HTMLButtonElement;
  private readonly errorLine: HTMLElement;
  private readonly offlineNote: HTMLElement | null;
  private readonly waitError: HTMLElement;
  private readonly waitCode: HTMLElement;
  private readonly waitCodeCells: HTMLElement[];
  private readonly copySlot: HTMLElement;
  private readonly btnCopy: HTMLButtonElement;
  private readonly copyFallback: HTMLInputElement;
  private readonly copiedLine: HTMLElement;
  private readonly waitingStatus: HTMLElement;
  private readonly noPlayer: HTMLElement;
  private readonly slotYouHost: HTMLElement;
  private readonly slotYouName: HTMLElement;
  private readonly slotOpp: HTMLElement;
  private readonly slotOppLabel: HTMLElement;
  private readonly slotOppName: HTMLElement;
  private readonly tierBox: HTMLElement;
  private readonly btnTierNone: HTMLButtonElement;
  private readonly btnTierEasy: HTMLButtonElement;
  private readonly btnTierNormal: HTMLButtonElement;
  private readonly botJoin: HTMLElement;
  private readonly botFill: HTMLElement;
  private readonly btnBot: HTMLButtonElement;
  private readonly botNote: HTMLElement;
  private readonly ownerOnly: HTMLElement;
  private readonly btnStart: HTMLButtonElement;
  private readonly btnLeave: HTMLButtonElement;
  private readonly recentBox: HTMLElement;
  private readonly recentList: HTMLElement;
  private readonly recentCopied: HTMLElement;
  private readonly inviteBox: HTMLElement;
  private readonly inviteText: HTMLTextAreaElement;
  private readonly waitInviteBox: HTMLElement;
  private readonly waitInviteText: HTMLTextAreaElement;

  private view: 'start' | 'waiting' | 'hidden' = 'hidden';
  private room: RoomJson | null = null;
  private codeValue = '';
  private createBusy = false;
  private joinBusy = false;
  private botBusy = false;
  private tierBusy = false;
  private startBusy = false;
  private copiedTimer = 0;
  private recentCopiedTimer = 0;
  private botTimer = 0;
  private errorKey = '';
  private waitErrorKey = '';
  private offline = false;
  private recentLookupSeq = 0;
  private inviteName = '';

  constructor(handlers: DuelLobbyUIHandlers) {
    this.handlers = handlers;
    this.lobby = byId('duel-lobby');
    this.screen = byId('screen-duel');
    this.start = byId('duel-lobby-start');
    this.waiting = byId('duel-lobby-waiting');
    this.intro = byId('duel-lobby-intro');
    this.boxes = Array.from(byId('duel-code-boxes').querySelectorAll<HTMLElement>('.duel-code-box'));
    this.codeInput = byId<HTMLInputElement>('duel-lobby-code-input');
    this.btnCreate = byId<HTMLButtonElement>('btn-duel-create');
    this.btnJoin = byId<HTMLButtonElement>('btn-duel-join');
    this.errorLine = byId('duel-lobby-error');
    this.offlineNote = document.getElementById('duel-offline-note');
    this.waitError = byId('duel-lobby-wait-error');
    this.waitCode = byId('duel-lobby-code-display');
    this.waitCodeCells = Array.from(this.waitCode.querySelectorAll<HTMLElement>('.duel-wait-code__cell'));
    this.copySlot = byId('duel-lobby-copy-slot');
    this.btnCopy = byId<HTMLButtonElement>('btn-duel-copy');
    this.copyFallback = byId<HTMLInputElement>('duel-lobby-copy-fallback');
    this.copiedLine = byId('duel-lobby-copied');
    this.waitingStatus = byId('duel-lobby-waiting-status');
    this.noPlayer = byId('duel-lobby-no-player');
    this.slotYouHost = byId('duel-slot-you-host');
    this.slotYouName = byId('duel-slot-you-name');
    this.slotOpp = byId('duel-slot-opponent');
    this.slotOppLabel = byId('duel-slot-opp-label');
    this.slotOppName = byId('duel-slot-opp-name');
    this.tierBox = byId('duel-lobby-tier');
    this.btnTierNone = byId<HTMLButtonElement>('btn-duel-tier-none');
    this.btnTierEasy = byId<HTMLButtonElement>('btn-duel-tier-easy');
    this.btnTierNormal = byId<HTMLButtonElement>('btn-duel-tier-normal');
    this.btnTierNone.textContent = t('duel.botNone', 'en');
    this.btnTierEasy.textContent = t('duel.botEasy', 'en');
    this.btnTierNormal.textContent = t('duel.botNormal', 'en');
    this.botJoin = byId('duel-lobby-bot-join');
    this.botFill = byId('duel-lobby-bot-fill');
    this.btnBot = byId<HTMLButtonElement>('btn-duel-bot');
    this.botNote = byId('duel-lobby-bot-note');
    this.ownerOnly = byId('duel-lobby-owner-only');
    this.btnStart = byId<HTMLButtonElement>('btn-duel-lobby-start');
    this.btnLeave = byId<HTMLButtonElement>('btn-duel-lobby-leave');
    this.recentBox = byId('duel-recent-rooms');
    this.recentList = byId('duel-recent-list');
    this.recentCopied = byId('duel-recent-copied');
    this.inviteBox = byId('duel-lobby-invite');
    this.inviteText = byId<HTMLTextAreaElement>('duel-invite-text');
    this.waitInviteBox = byId('duel-wait-invite');
    this.waitInviteText = byId<HTMLTextAreaElement>('duel-wait-invite-text');
    this.bind();
  }

  private bind(): void {
    const { signal } = this.abort;
    const wire = (id: string, fn: () => void) => {
      const btn = byId<HTMLButtonElement>(id);
      btn.addEventListener(
        'click',
        (e) => {
          e.preventDefault();
          btn.blur();
          fn();
        },
        { signal },
      );
    };
    wire('btn-duel-lobby-back', () => this.handlers.onBack());
    wire('btn-duel-create', () => {
      if (this.createBusy) return;
      this.clearError();
      this.handlers.onCreate();
    });
    wire('btn-duel-join', () => this.onJoinTap());
    wire('btn-duel-copy', () => void this.copyCode());
    wire('btn-duel-bot', () => {
      if (this.botBusy || !this.room) return;
      if (this.room.botTier === 'none') return;
      this.handlers.onBot();
    });
    const wireTier = (btn: HTMLButtonElement, tier: RoomBotTier) => {
      btn.addEventListener(
        'click',
        (e) => {
          e.preventDefault();
          btn.blur();
          if (this.tierBusy || !this.room || !lobbyTierEditable(this.room)) return;
          if (this.room.botTier === tier) return;
          this.handlers.onTier(tier);
        },
        { signal },
      );
    };
    wireTier(this.btnTierNone, 'none');
    wireTier(this.btnTierEasy, 'easy');
    wireTier(this.btnTierNormal, 'normal');
    wire('btn-duel-lobby-start', () => {
      if (this.startBusy) return;
      this.handlers.onStart();
    });
    wire('btn-duel-lobby-leave', () => this.handlers.onLeave());

    // Tap any code box to focus the single hidden input.
    for (const box of this.boxes) {
      box.addEventListener(
        'pointerdown',
        (e) => {
          e.preventDefault();
          this.codeInput.focus();
          const idx = Number(box.dataset.index ?? 0);
          const pos = Math.min(this.codeValue.length, Math.max(0, idx));
          try {
            this.codeInput.setSelectionRange(pos, pos);
          } catch {
            /* ignore */
          }
          this.renderCodeBoxes();
        },
        { signal },
      );
    }
    this.codeInput.addEventListener(
      'input',
      () => {
        const clean = normalizeRoomCodeInput(this.codeInput.value);
        this.codeValue = clean;
        if (this.codeInput.value !== clean) this.codeInput.value = clean;
        this.renderCodeBoxes();
        this.updateJoinEnabled();
        this.clearError();
        this.handlers.onEdit();
      },
      { signal },
    );
    this.codeInput.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.onJoinTap();
          return;
        }
        if (e.key === 'Backspace') {
          // Delete the last character and move the focus box back one step.
          if (this.codeValue.length > 0) {
            e.preventDefault();
            this.codeValue = this.codeValue.slice(0, -1);
            this.codeInput.value = this.codeValue;
            this.renderCodeBoxes();
            this.updateJoinEnabled();
            this.clearError();
            this.handlers.onEdit();
          }
          const pos = Math.max(0, this.codeValue.length - 1);
          try {
            this.codeInput.setSelectionRange(pos, pos);
          } catch {
            /* ignore */
          }
          this.renderCodeBoxes();
        }
      },
      { signal },
    );
    this.codeInput.addEventListener('focus', () => this.renderCodeBoxes(), { signal });
    this.codeInput.addEventListener('blur', () => this.renderCodeBoxes(), { signal });

    // Recent rooms: one action per row. Copy copies only; New room opens Create Room.
    this.recentList.addEventListener(
      'click',
      (e) => {
        if (!(e.target instanceof Element)) return;
        const actionBtn = e.target.closest<HTMLButtonElement>('button[data-recent-action]');
        if (!actionBtn || actionBtn.disabled) return;
        e.preventDefault();
        actionBtn.blur();
        const row = actionBtn.closest<HTMLElement>('.duel-recent__row');
        const code = actionBtn.dataset.recentCode ?? row?.dataset.recentCode ?? '';
        const name = row?.dataset.recentName ?? '';
        if (actionBtn.dataset.recentAction === 'copy') {
          void this.copyRecentCode(code, row);
          return;
        }
        if (actionBtn.dataset.recentAction === 'new') {
          this.startNewRoom(name);
        }
      },
      { signal },
    );
  }

  destroy(): void {
    this.clearTimers();
    this.abort.abort();
  }

  private clearTimers(): void {
    if (this.copiedTimer) {
      window.clearTimeout(this.copiedTimer);
      this.copiedTimer = 0;
    }
    if (this.recentCopiedTimer) {
      window.clearTimeout(this.recentCopiedTimer);
      this.recentCopiedTimer = 0;
    }
    if (this.botTimer) {
      window.clearTimeout(this.botTimer);
      this.botTimer = 0;
    }
  }

  /** Stop timers when the app moves to the background; the room is closed by the controller. */
  suspend(): void {
    this.clearTimers();
    this.copiedLine.textContent = '';
    this.copiedLine.classList.remove('is-on');
    this.hideCopyFallback();
    this.hideRecentCopied();
  }

  private hideCopyFallback(): void {
    this.copySlot.classList.remove('is-fallback');
    this.copyFallback.hidden = true;
    this.copyFallback.value = '';
  }

  private clearCopiedToast(): void {
    if (this.copiedTimer) {
      window.clearTimeout(this.copiedTimer);
      this.copiedTimer = 0;
    }
    this.copiedLine.textContent = '';
    this.copiedLine.classList.remove('is-on');
  }

  private checkIntro(): void {
    if (readDuelIntroSeen()) {
      this.intro.hidden = true;
      return;
    }
    this.intro.hidden = false;
    markDuelIntroSeen();
  }

  private setLobbyView(view: 'start' | 'waiting'): void {
    this.view = view;
    this.lobby.hidden = false;
    this.screen.classList.add('is-lobby');
    this.start.hidden = view !== 'start';
    this.waiting.hidden = view !== 'waiting';
  }

  /** Calm offline note on the lobby; no error card, no animation. */
  setOffline(offline: boolean): void {
    this.offline = Boolean(offline);
    if (this.offlineNote) this.offlineNote.hidden = !this.offline;
    this.screen.dataset.offline = this.offline ? 'true' : 'false';
    if (this.offline) {
      this.clearError();
      this.clearWaitError();
    }
  }

  /** Show the lobby start panel (fresh visit or host/guest return). */
  showStart(opts: { errorKey?: string } = {}): void {
    this.clearTimers();
    this.setLobbyView('start');
    if (this.offlineNote) this.offlineNote.hidden = !this.offline;
    this.checkIntro();
    this.room = null;
    this.codeValue = '';
    this.codeInput.value = '';
    this.renderCodeBoxes();
    this.updateJoinEnabled();
    this.inviteName = '';
    this.renderRecentRooms();
    this.hideRecentCopied();
    this.syncInvite();
    this.createBusy = false;
    this.joinBusy = false;
    this.tierBusy = false;
    this.btnCreate.disabled = false;
    this.btnCreate.removeAttribute('aria-disabled');
    this.waitErrorKey = '';
    this.waitError.textContent = '';
    this.waitError.classList.remove('is-on');
    this.clearCopiedToast();
    this.btnCopy.hidden = true;
    this.hideCopyFallback();
    if (this.offline) this.clearError();
    else if (opts.errorKey) this.showErrorKey(opts.errorKey);
    else this.clearError();
  }

  hide(): void {
    this.clearTimers();
    this.recentLookupSeq++;
    this.view = 'hidden';
    this.room = null;
    this.inviteName = '';
    this.lobby.hidden = true;
    if (this.offlineNote) this.offlineNote.hidden = true;
    this.screen.classList.remove('is-lobby');
    this.btnCopy.hidden = true;
    this.clearCopiedToast();
    this.hideCopyFallback();
    this.waitError.textContent = '';
    this.hideRecentCopied();
    this.resetRecentFallbacks();
    this.syncInvite();
    this.clearError();
  }

  /** Open the normal Create Room flow, with an optional past opponent name in the invite text. */
  openNewRoom(name: string = ''): void {
    const clean = typeof name === 'string' ? name.trim() : '';
    if (this.view !== 'start') {
      this.showStart();
    } else {
      this.codeValue = '';
      this.codeInput.value = '';
      this.renderCodeBoxes();
      this.updateJoinEnabled();
      this.clearError();
      this.hideRecentCopied();
    }
    this.inviteName = clean;
    this.syncInvite();
  }

  setCreateBusy(busy: boolean): void {
    this.createBusy = busy;
    this.btnCreate.disabled = busy;
    if (busy) this.btnCreate.setAttribute('aria-disabled', 'true');
    else this.btnCreate.removeAttribute('aria-disabled');
  }

  setJoinBusy(busy: boolean): void {
    this.joinBusy = busy;
    this.updateJoinEnabled();
  }

  setBotBusy(busy: boolean): void {
    this.botBusy = busy;
    this.btnBot.disabled = busy;
    if (busy) this.btnBot.setAttribute('aria-disabled', 'true');
    else this.btnBot.removeAttribute('aria-disabled');
  }

  setTierBusy(busy: boolean): void {
    this.tierBusy = busy;
    this.renderTierDisabled();
  }

  setStartBusy(busy: boolean): void {
    this.startBusy = busy;
    this.updateStartEnabled();
  }

  setLeaveBusy(busy: boolean): void {
    this.btnLeave.disabled = busy;
    if (busy) this.btnLeave.setAttribute('aria-disabled', 'true');
    else this.btnLeave.removeAttribute('aria-disabled');
  }

  private setBilingual(el: HTMLElement, en: string, zh: string): void {
    const zhText = zh || en;
    if (el.dataset.en === en && el.dataset.zh === zhText) return;
    el.dataset.en = en;
    el.dataset.zh = zhText;
    el.replaceChildren();
    const enSpan = document.createElement('span');
    enSpan.className = 'duel-lobby__en';
    enSpan.textContent = en;
    const zhSpan = document.createElement('span');
    zhSpan.className = 'duel-lobby__zh';
    zhSpan.lang = 'zh-CN';
    zhSpan.textContent = zhText;
    el.append(enSpan, zhSpan);
  }

  private renderCodeBoxes(): void {
    const clean = this.codeValue;
    const focused = document.activeElement === this.codeInput;
    for (let i = 0; i < this.boxes.length; i++) {
      const box = this.boxes[i];
      const span = box.querySelector('span');
      if (span) span.textContent = clean[i] ?? '';
      const cursor = Math.min(clean.length, 3);
      box.classList.toggle('is-focused', focused && i === cursor);
      box.classList.toggle('is-filled', Boolean(clean[i]));
    }
  }

  private updateJoinEnabled(): void {
    const enabled = isValidRoomCode(this.codeValue) && !this.joinBusy;
    this.btnJoin.disabled = !enabled;
    if (enabled) this.btnJoin.removeAttribute('aria-disabled');
    else this.btnJoin.setAttribute('aria-disabled', 'true');
  }

  private onJoinTap(): void {
    if (this.joinBusy) return;
    this.clearError();
    if (!isValidRoomCode(this.codeValue)) {
      this.showErrorKey('duel.errShort');
      return;
    }
    this.handlers.onJoin(this.codeValue);
  }

  /** Render saved recent rooms from this device. Empty list hides the whole block. */
  private renderRecentRooms(): void {
    const rooms = readRecentRoomEntries();
    this.recentList.replaceChildren();
    this.recentBox.hidden = rooms.length === 0;
    const seq = ++this.recentLookupSeq;
    for (const entry of rooms) {
      const code = entry.code;
      const name = entry.name;
      const row = document.createElement('div');
      row.className = 'duel-recent__row';
      row.setAttribute('role', 'listitem');
      row.dataset.recentCode = code;
      row.dataset.recentName = name;

      const codeEl = document.createElement('span');
      codeEl.className = 'duel-recent__code';
      codeEl.textContent = code;
      const fallback = document.createElement('input');
      fallback.type = 'text';
      fallback.className = 'duel-recent__fallback';
      fallback.readOnly = true;
      fallback.hidden = true;
      fallback.spellcheck = false;
      fallback.autocomplete = 'off';
      fallback.setAttribute('aria-label', t('duel.stationRoomCode', getLang()));
      const actionBtn = document.createElement('button');
      actionBtn.type = 'button';
      actionBtn.className = 'duel-recent__action';
      actionBtn.dataset.recentCode = code;
      actionBtn.dataset.recentAction = 'checking';
      actionBtn.disabled = true;
      actionBtn.setAttribute('aria-disabled', 'true');
      actionBtn.textContent = '…';
      row.append(codeEl, fallback, actionBtn);
      this.recentList.append(row);

      // Read-only existing room lookup. Never joins or creates on its own.
      const lookup = this.handlers.onLookupRecent
        ? this.handlers.onLookupRecent(code)
        : Promise.resolve(true);
      void Promise.resolve(lookup).then(
        (valid) => {
          if (seq !== this.recentLookupSeq || !row.isConnected) return;
          this.applyRecentAction(row, code, Boolean(valid));
        },
        () => {
          if (seq !== this.recentLookupSeq || !row.isConnected) return;
          this.applyRecentAction(row, code, true);
        },
      );
    }
  }

  private applyRecentAction(row: HTMLElement, code: string, valid: boolean): void {
    const btn = row.querySelector<HTMLButtonElement>('.duel-recent__action');
    if (!btn) return;
    btn.disabled = false;
    btn.removeAttribute('aria-disabled');
    btn.dataset.recentCode = code;
    if (valid) {
      btn.dataset.recentAction = 'copy';
      btn.dataset.recentCopy = code;
      btn.textContent = t('duel.copy', getLang());
      btn.dataset.i18n = 'duel.copy';
    } else {
      btn.dataset.recentAction = 'new';
      btn.dataset.recentNew = code;
      btn.textContent = t('duel.newRoom', getLang());
      btn.dataset.i18n = 'duel.newRoom';
    }
  }

  private startNewRoom(name: string): void {
    const clean = typeof name === 'string' ? name.trim() : '';
    this.openNewRoom(clean);
    this.handlers.onNewRoom?.(clean);
  }

  private resetRecentFallbacks(): void {
    for (const row of Array.from(this.recentList.querySelectorAll<HTMLElement>('.duel-recent__row'))) {
      row.classList.remove('is-fallback');
      const input = row.querySelector<HTMLInputElement>('.duel-recent__fallback');
      if (input) {
        input.hidden = true;
        input.value = '';
      }
    }
  }

  private showRecentFallback(code: string, row: HTMLElement | null): void {
    this.resetRecentFallbacks();
    const target =
      row ??
      Array.from(this.recentList.querySelectorAll<HTMLElement>('.duel-recent__row')).find(
        (item) => item.dataset.recentCode === code,
      ) ??
      null;
    if (!target) return;
    const input = target.querySelector<HTMLInputElement>('.duel-recent__fallback');
    if (!input) return;
    input.value = code;
    input.readOnly = true;
    input.hidden = false;
    target.classList.add('is-fallback');
    try {
      input.focus({ preventScroll: true });
      input.select();
    } catch {
      /* Selection is best-effort; the field stays selectable. */
    }
  }

  private hideRecentCopied(): void {
    if (this.recentCopiedTimer) {
      window.clearTimeout(this.recentCopiedTimer);
      this.recentCopiedTimer = 0;
    }
    this.recentCopied.textContent = '';
    this.recentCopied.classList.remove('is-on');
    this.recentCopied.hidden = true;
  }

  private async copyRecentCode(code: string, row: HTMLElement | null = null): Promise<void> {
    if (!isValidRoomCode(code)) return;
    this.resetRecentFallbacks();
    this.hideRecentCopied();
    let ok = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(code);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      // Clipboard denied or missing: show the code in a selectable field.
      this.showRecentFallback(code, row);
      return;
    }
    this.recentCopied.textContent = t('duel.copied', getLang());
    this.recentCopied.dataset.i18n = 'duel.copied';
    this.recentCopied.hidden = false;
    this.recentCopied.classList.add('is-on');
    if (this.recentCopiedTimer) window.clearTimeout(this.recentCopiedTimer);
    this.recentCopiedTimer = window.setTimeout(() => {
      this.recentCopiedTimer = 0;
      this.recentCopied.textContent = '';
      this.recentCopied.classList.remove('is-on');
      this.recentCopied.hidden = true;
    }, 1600);
  }

  private setInviteText(el: HTMLTextAreaElement, text: string): void {
    if (el.value !== text) el.value = text;
    if (el.textContent !== text) el.textContent = text;
  }

  private syncInvite(): void {
    const name = this.inviteName.trim();
    const hasName = name.length > 0;
    const lang = getLang();
    const draft = hasName ? t('duel.inviteDraft', lang).replace('{name}', () => name) : '';
    this.setInviteText(this.inviteText, draft);
    this.inviteBox.hidden = !hasName || this.view !== 'start';
    const roomCode = this.room?.code ?? '';
    const waiting = hasName
      ? t('duel.inviteWaiting', lang).replace('{name}', () => name).replace('{code}', () => roomCode)
      : '';
    this.setInviteText(this.waitInviteText, waiting);
    this.waitInviteBox.hidden = !hasName || this.view !== 'waiting';
  }

  private clearErrorEl(el: HTMLElement): void {
    el.textContent = '';
    el.classList.remove('is-on');
  }

  private setErrorEl(el: HTMLElement, key: string): void {
    el.textContent = t(key, 'en');
    el.dataset.i18n = key;
    el.classList.remove('is-on');
    // One tiny reflow lets the fade restart without any scale or slide.
    void el.offsetWidth;
    el.classList.add('is-on');
  }

  clearError(): void {
    this.errorKey = '';
    this.clearErrorEl(this.errorLine);
  }

  showErrorKey(key: string): void {
    this.errorKey = key;
    this.setErrorEl(this.errorLine, key);
  }

  clearWaitError(): void {
    this.waitErrorKey = '';
    this.clearErrorEl(this.waitError);
  }

  showWaitErrorKey(key: string): void {
    this.waitErrorKey = key;
    this.setErrorEl(this.waitError, key);
  }

  /** Show/replace the waiting state from a server room snapshot. */
  showWaiting(room: RoomJson): void {
    if (this.view !== 'waiting') {
      this.setLobbyView('waiting');
      this.checkIntro();
      this.clearCopiedToast();
      this.hideCopyFallback();
      this.clearError();
      this.clearWaitError();
    }
    this.room = room;
    this.renderWaiting(room);
  }

  private renderWaiting(room: RoomJson): void {
    const cells = roomCodeCells(room.code);
    for (let i = 0; i < this.waitCodeCells.length; i++) {
      this.waitCodeCells[i].textContent = cells[i] ?? '';
    }
    this.waitCode.dataset.code = room.code;
    const copyCode = lobbyCopyCode(room);
    this.btnCopy.hidden = copyCode.length === 0;
    this.btnCopy.disabled = false;
    this.btnCopy.removeAttribute('aria-disabled');

    const isOwner = room.you.isOwner;
    const isGuest = room.you.isGuest;
    const hasBot = Boolean(room.bot);
    const hasRealGuest = Boolean(room.guest && !room.guest.bot);
    const hasOpponent = Boolean(room.guest || room.bot || room.opponent);

    this.setBilingual(this.slotYouName, room.you.name || room.hostName || 'PLAYER', room.you.name || '');
    if (!this.slotYouName.dataset.zh) this.slotYouName.dataset.zh = '';
    this.slotYouHost.hidden = !isOwner;
    this.slotYouHost.textContent = t('duel.stationHost', 'en');

    if (hasBot) {
      this.slotOppLabel.textContent = t('duel.stationComputer', 'en');
      this.slotOpp.dataset.kind = 'bot';
      this.setBilingual(this.slotOppName, t('duel.botLabel', 'en'), t('duel.botLabel', 'zh'));
      this.slotOppName.classList.add('is-bot');
    } else if (hasRealGuest) {
      this.slotOpp.dataset.kind = 'player';
      if (isGuest) {
        this.slotOppLabel.textContent = t('duel.stationHost', 'en');
        this.setBilingual(this.slotOppName, room.hostName || room.owner.name || 'PLAYER', '');
      } else {
        this.slotOppLabel.textContent = t('duel.stationOpponent', 'en');
        this.setBilingual(this.slotOppName, room.guest?.name || room.guestName || 'PLAYER', '');
      }
      this.slotOppName.classList.remove('is-bot');
    } else {
      this.slotOpp.dataset.kind = 'empty';
      this.slotOppLabel.textContent = t('duel.stationOpponent', 'en');
      this.setBilingual(this.slotOppName, t('duel.slotEmpty', 'en'), '等待中……');
      this.slotOppName.classList.remove('is-bot');
    }

    this.waitingStatus.textContent = t('duel.waiting', 'en');
    this.waitingStatus.dataset.i18n = 'duel.waiting';
    this.noPlayer.hidden = hasOpponent;
    this.noPlayer.textContent = t('duel.wait', 'en');
    this.noPlayer.dataset.i18n = 'duel.wait';

    this.botJoin.hidden = !hasBot;
    this.botJoin.textContent = t('duel.botJoin', 'en');
    this.botJoin.dataset.i18n = 'duel.botJoin';

    // Start is owner-only; a guest sees the exact owner-only note.
    this.btnStart.hidden = !isOwner;
    this.ownerOnly.hidden = isOwner;
    this.ownerOnly.textContent = t('duel.ownerOnly', 'en');
    this.ownerOnly.dataset.i18n = 'duel.ownerOnly';
    this.renderTier(room);
    this.updateStartEnabled();

    this.scheduleBotReveal(room);
    if (room.status === 'racing') {
      this.btnBot.disabled = true;
      this.btnStart.disabled = true;
    }
    this.syncInvite();
  }

  private updateStartEnabled(): void {
    if (!this.room) return;
    const hasOpponent = Boolean(this.room.guest || this.room.bot || this.room.opponent);
    const enabled = this.room.you.isOwner && this.room.status === 'open' && hasOpponent && !this.startBusy;
    if (this.btnStart.hidden) {
      this.btnStart.disabled = true;
      this.btnStart.setAttribute('aria-disabled', 'true');
      return;
    }
    this.btnStart.disabled = !enabled;
    if (enabled) this.btnStart.removeAttribute('aria-disabled');
    else this.btnStart.setAttribute('aria-disabled', 'true');
  }

  private scheduleBotReveal(room: RoomJson): void {
    if (this.botTimer) {
      window.clearTimeout(this.botTimer);
      this.botTimer = 0;
    }
    if (!room.you.isOwner || room.bot || room.guest || room.opponent || room.botTier === 'none') {
      this.renderBotFill(room, false);
      return;
    }
    if (lobbyBotButtonVisible(room, Date.now())) {
      this.renderBotFill(room, true);
      return;
    }
    // Hide until the 10 s wait passes; no auto bot and no ticking timer text.
    this.renderBotFill(room, false);
    const remaining = Math.max(1, Math.min(ROOM_BOT_WAIT_MS, lobbyBotWaitRemaining(room)));
    this.botTimer = window.setTimeout(() => {
      this.botTimer = 0;
      if (this.room && this.room.code === room.code && this.room.status === 'open') {
        this.renderBotFill(this.room, true);
      }
    }, remaining);
  }

  private renderTier(room: RoomJson): void {
    const editable = lobbyTierEditable(room);
    this.tierBox.hidden = !room.you.isOwner || room.status !== 'open';
    const tier = room.botTier ?? 'normal';
    this.btnTierNone.setAttribute('aria-pressed', tier === 'none' ? 'true' : 'false');
    this.btnTierEasy.setAttribute('aria-pressed', tier === 'easy' ? 'true' : 'false');
    this.btnTierNormal.setAttribute('aria-pressed', tier === 'normal' ? 'true' : 'false');
    for (const btn of [this.btnTierNone, this.btnTierEasy, this.btnTierNormal]) {
      btn.dataset.selected = tier === btn.dataset.tier ? 'true' : 'false';
      btn.disabled = !editable || this.tierBusy;
      if (btn.disabled) btn.setAttribute('aria-disabled', 'true');
      else btn.removeAttribute('aria-disabled');
    }
  }

  private renderTierDisabled(): void {
    const editable = lobbyTierEditable(this.room);
    for (const btn of [this.btnTierNone, this.btnTierEasy, this.btnTierNormal]) {
      btn.disabled = !editable || this.tierBusy;
      if (btn.disabled) btn.setAttribute('aria-disabled', 'true');
      else btn.removeAttribute('aria-disabled');
    }
  }

  private renderBotFill(room: RoomJson, visible: boolean): void {
    const hasBot = Boolean(room.bot);
    if (room.botTier === 'none') {
      // Tier none: no computer button and no computer note at any wait time.
      this.botFill.hidden = true;
      this.btnBot.hidden = true;
      this.btnBot.disabled = true;
      this.btnBot.setAttribute('aria-disabled', 'true');
      this.botNote.hidden = true;
      return;
    }
    const showBlock = room.you.isOwner && (visible || hasBot) && !room.guest;
    this.botFill.hidden = !showBlock;
    this.btnBot.hidden = hasBot;
    this.btnBot.textContent = t('duel.botBtn', 'en');
    this.btnBot.dataset.i18n = 'duel.botBtn';
    this.btnBot.disabled = hasBot || this.botBusy;
    if (this.btnBot.disabled) this.btnBot.setAttribute('aria-disabled', 'true');
    else this.btnBot.removeAttribute('aria-disabled');
    this.botNote.textContent = t('duel.botNote', 'en');
    this.botNote.dataset.i18n = 'duel.botNote';
    // The note stays under the slot until match start, including after a bot joins.
    this.botNote.hidden = !showBlock;
  }

  /** Copy the room code only: no request, no room-state change. Closed or expired codes still copy. */
  private async copyCode(): Promise<void> {
    const code = lobbyCopyCode(this.room);
    if (!code) return;
    this.hideCopyFallback();
    let ok = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(code);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (ok) {
      this.showCopiedToast();
      return;
    }
    // Clipboard denied or missing: show the code in a selectable text field.
    this.clearCopiedToast();
    this.showCopyFallback(code);
  }

  private showCopiedToast(): void {
    this.copiedLine.textContent = t('duel.copied', 'en');
    this.copiedLine.dataset.i18n = 'duel.copied';
    this.copiedLine.classList.add('is-on');
    if (this.copiedTimer) window.clearTimeout(this.copiedTimer);
    this.copiedTimer = window.setTimeout(() => {
      this.copiedTimer = 0;
      this.copiedLine.textContent = '';
      this.copiedLine.classList.remove('is-on');
    }, 1600);
  }

  private showCopyFallback(code: string): void {
    this.copyFallback.value = code;
    this.copyFallback.hidden = false;
    this.copySlot.classList.add('is-fallback');
    try {
      this.copyFallback.focus({ preventScroll: true });
      this.copyFallback.select();
    } catch {
      /* Selection is best-effort; the field stays selectable. */
    }
  }

  /** Read-only debug snapshot used by ?debug checks. */
  // DEV_TOOLS_START
  debugInfo(): Record<string, unknown> {
    return {
      view: this.view,
      visible: !this.lobby.hidden,
      code: this.codeValue,
      boxes: this.boxes.map((box) => box.querySelector('span')?.textContent ?? ''),
      joinDisabled: this.btnJoin.disabled,
      error: this.errorLine.textContent ?? '',
      errorKey: this.errorKey,
      offline: this.offline,
      offlineNoteVisible: this.offlineNote ? !this.offlineNote.hidden : false,
      waitingError: this.waitError.textContent ?? '',
      waitingErrorKey: this.waitErrorKey,
      roomCode: this.room?.code ?? '',
      roomStatus: this.room?.status ?? '',
      isOwner: this.room?.you.isOwner ?? false,
      opponentName: this.slotOppName.textContent ?? '',
      botVisible: !this.botFill.hidden && !this.btnBot.hidden,
      botJoined: Boolean(this.room?.bot),
      botTier: this.room?.botTier ?? 'normal',
      tierVisible: !this.tierBox.hidden,
      tierSelected: this.room?.botTier ?? 'normal',
      tierBusy: this.tierBusy,
      botNoteVisible: !this.botNote.hidden,
      ownerOnlyVisible: !this.ownerOnly.hidden,
      startVisible: !this.btnStart.hidden,
      startDisabled: this.btnStart.disabled,
      copied: this.copiedLine.textContent ?? '',
      recentVisible: !this.recentBox.hidden,
      recentRooms: readRecentRoomEntries().map((entry) => entry.code),
      recentEntries: readRecentRoomEntries(),
      recentActions: Array.from(this.recentList.querySelectorAll<HTMLButtonElement>('.duel-recent__action')).map((btn) => ({
        code: btn.dataset.recentCode ?? '',
        action: btn.dataset.recentAction ?? '',
        text: btn.textContent ?? '',
        disabled: btn.disabled,
      })),
      recentCopied: this.recentCopied.hidden ? '' : this.recentCopied.textContent ?? '',
      recentInviteName: this.inviteName,
      inviteVisible: !this.inviteBox.hidden,
      inviteText: this.inviteText.value,
      waitInviteVisible: !this.waitInviteBox.hidden,
      waitInviteText: this.waitInviteText.value,
      copyVisible: !this.btnCopy.hidden,
      copyDisabled: this.btnCopy.disabled,
      copyFallbackVisible: !this.copyFallback.hidden,
      copyFallbackCode: this.copyFallback.value,
      introVisible: !this.intro.hidden,
      createBusy: this.createBusy,
      joinBusy: this.joinBusy,
      botBusy: this.botBusy,
      startBusy: this.startBusy,
    };
  }
  // DEV_TOOLS_END

}
