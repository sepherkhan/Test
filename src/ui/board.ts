/**
 * Leaderboard overlay: filter tabs, top-20 rows, own-row highlight, own rank
 * line, offline tag and the "change name" inline form.
 */

import {
  normalizeUsername,
  usernameError,
  type BoardFilter,
  type BoardRow,
  type BoardSnapshot,
} from '../game/leaderboard';
import type { RetentionLine } from '../game/retention';
import { blockName, isBlockedName, reportPlayer } from '../moderation';
import { setRetentionLine } from './retention';

export interface BoardHandlers {
  onClose: () => void;
  onFilter: (filter: BoardFilter) => void;
  onName: (name: string) => void;
  onRetry: () => void;
}

const LOAD_SHOW_MS = 300;
const LOAD_SLOW_MS = 8000;

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`NEON DODGE: missing element #${id}`);
  return el as T;
}

function formatScore(value: number): string {
  return Math.floor(value).toLocaleString('en-US');
}

function modeLabel(mode: string): string {
  if (mode === 'campaign') return 'CAM';
  if (mode === 'duel') return 'DUEL';
  return 'INF';
}

export class BoardUI {
  private readonly abort = new AbortController();
  private readonly handlers: BoardHandlers;
  private readonly list: HTMLElement;
  private readonly empty: HTMLElement;
  private readonly loading: HTMLElement;
  private readonly loadingLine: HTMLElement;
  private readonly slowLine: HTMLElement;
  private readonly slowRetry: HTMLButtonElement;
  private readonly error: HTMLElement;
  private readonly bestRow: HTMLElement;
  private readonly bestScore: HTMLElement;
  private readonly offlineTag: HTMLElement;
  private readonly meLine: HTMLElement;
  private readonly rivalLineEl: HTMLElement;
  private readonly usernameLine: HTMLElement;
  private readonly tabAll: HTMLButtonElement;
  private readonly tabToday: HTMLButtonElement;
  private readonly colMode: HTMLElement | null;
  private readonly nameForm: HTMLFormElement;
  private readonly nameInput: HTMLInputElement;
  private readonly nameError: HTMLElement;

  private name = '';
  private lastSnap: BoardSnapshot | null = null;
  private notice = '';
  private loadingActive = false;
  private loadShowTimer = 0;
  private loadSlowTimer = 0;

  constructor(handlers: BoardHandlers) {
    this.handlers = handlers;
    this.list = byId('board-list');
    this.empty = byId('board-empty');
    this.loading = byId('board-loading');
    this.loadingLine = byId('board-loading-line');
    this.slowLine = byId('board-slow-line');
    this.slowRetry = byId<HTMLButtonElement>('btn-board-slow-retry');
    this.error = byId('board-error');
    this.bestRow = byId('board-best-row');
    this.bestScore = byId('board-best-score');
    this.offlineTag = byId('board-offline');
    this.meLine = byId('board-me');
    this.rivalLineEl = byId('board-rival');
    this.usernameLine = byId('board-username');
    this.tabAll = byId<HTMLButtonElement>('board-tab-all');
    this.tabToday = byId<HTMLButtonElement>('board-tab-today');
    this.colMode = document.querySelector<HTMLElement>('.board-cols span:nth-child(3)');
    this.nameForm = byId<HTMLFormElement>('board-name-form');
    this.nameInput = byId<HTMLInputElement>('board-name-input');
    this.nameError = byId('board-name-error');
    this.bind();
  }

  private bind(): void {
    const { signal } = this.abort;
    const click = (el: HTMLElement, fn: () => void) => {
      el.addEventListener(
        'click',
        (e) => {
          e.preventDefault();
          el.blur();
          fn();
        },
        { signal },
      );
    };

    click(byId('btn-board-close'), () => this.handlers.onClose());
    click(this.tabAll, () => {
      this.setFilter('all');
      this.handlers.onFilter('all');
    });
    click(this.tabToday, () => {
      this.setFilter('today');
      this.handlers.onFilter('today');
    });
    click(this.slowRetry, () => this.handlers.onRetry());
    click(byId('btn-board-retry'), () => this.handlers.onRetry());
    click(byId('btn-board-name'), () => this.openNameForm());
    click(byId('board-name-cancel'), () => this.closeNameForm());
    this.nameForm.addEventListener(
      'submit',
      (e) => {
        e.preventDefault();
        this.submitName();
      },
      { signal },
    );
    this.nameInput.addEventListener(
      'input',
      () => {
        this.nameError.textContent = '';
      },
      { signal },
    );
  }

  destroy(): void {
    this.clearLoadTimers();
    this.abort.abort();
  }

  /** Prepare the screen for a fresh open. */
  open(filter: BoardFilter, name: string): void {
    this.setFilter(filter);
    this.closeNameForm();
    this.setUsername(name);
    this.offlineTag.hidden = true;
    this.clearLoadTimers();
    this.loadingActive = false;
    this.loading.hidden = true;
    this.error.hidden = true;
    this.list.hidden = false;
    this.list.replaceChildren();
    this.empty.hidden = true;
    this.meLine.textContent = '';
    this.lastSnap = null;
    this.notice = '';
  }

  close(): void {
    this.closeNameForm();
    this.clearLoadTimers();
    this.loadingActive = false;
    this.loading.hidden = true;
    this.loading.classList.remove('is-slow');
    this.loadingLine.hidden = false;
    this.slowLine.hidden = true;
    this.slowRetry.hidden = true;
    this.error.hidden = true;
  }

  /** Bilingual rival line under the board footer; null hides it. */
  setRival(line: RetentionLine | null): void {
    setRetentionLine(this.rivalLineEl, line);
  }

  setUsername(name: string): void {
    this.name = name;
    this.usernameLine.textContent = name ? `PLAYING AS ${name}` : 'NO NAME YET';
    byId('btn-board-name').textContent = name ? 'CHANGE NAME' : 'SET NAME';
  }

  setFilter(filter: BoardFilter): void {
    const all = filter === 'all';
    this.tabAll.classList.toggle('is-active', all);
    this.tabToday.classList.toggle('is-active', !all);
    this.tabAll.setAttribute('aria-selected', String(all));
    this.tabToday.setAttribute('aria-selected', String(!all));
  }

  private clearLoadTimers(): void {
    if (this.loadShowTimer) {
      window.clearTimeout(this.loadShowTimer);
      this.loadShowTimer = 0;
    }
    if (this.loadSlowTimer) {
      window.clearTimeout(this.loadSlowTimer);
      this.loadSlowTimer = 0;
    }
  }

  setLoading(on: boolean): void {
    this.clearLoadTimers();
    this.loadingActive = on;
    this.loading.hidden = true;
    this.loading.classList.remove('is-slow');
    this.loadingLine.hidden = false;
    this.slowLine.hidden = true;
    this.slowRetry.hidden = true;
    if (!on) {
      this.error.hidden = true;
      this.list.hidden = false;
      this.list.classList.remove('is-loading');
      return;
    }
    this.list.classList.remove('is-loading');
    this.list.hidden = true;
    this.empty.hidden = true;
    this.error.hidden = true;
    this.offlineTag.hidden = true;
    this.meLine.textContent = '';
    this.loadShowTimer = window.setTimeout(() => {
      this.loadShowTimer = 0;
      if (!this.loadingActive) return;
      this.loading.hidden = false;
      this.loadingLine.hidden = false;
      this.slowLine.hidden = true;
      this.slowRetry.hidden = true;
    }, LOAD_SHOW_MS);
    this.loadSlowTimer = window.setTimeout(() => {
      this.loadSlowTimer = 0;
      if (!this.loadingActive) return;
      this.loading.hidden = false;
      this.loading.classList.add('is-slow');
      this.loadingLine.hidden = true;
      this.slowLine.hidden = false;
      this.slowRetry.hidden = false;
    }, LOAD_SLOW_MS);
  }

  /** Static error card with the local best row (only when a local best exists). */
  showError(bestScore: number | null): void {
    this.clearLoadTimers();
    this.loadingActive = false;
    this.loading.hidden = true;
    this.empty.hidden = true;
    this.offlineTag.hidden = true;
    this.list.hidden = true;
    this.list.replaceChildren();
    this.meLine.textContent = '';
    this.error.hidden = false;
    const hasBest = bestScore !== null && Number.isFinite(bestScore) && bestScore > 0;
    this.bestRow.hidden = !hasBest;
    this.bestScore.textContent = hasBest ? formatScore(bestScore as number) : '';
  }

  /** Render one board snapshot: rows, highlight, own rank and offline tag. */
  render(snap: BoardSnapshot): void {
    this.clearLoadTimers();
    this.loadingActive = false;
    this.loading.hidden = true;
    this.error.hidden = true;
    this.list.hidden = false;
    this.list.classList.remove('is-loading');
    this.lastSnap = snap;
    this.setFilter(snap.filter);
    this.offlineTag.hidden = snap.source !== 'local';
    if (this.colMode) this.colMode.textContent = snap.source === 'remote' ? 'MODE' : 'LEVEL';

    const mineKey = this.name.trim().toLowerCase();
    const visibleRows = snap.rows.filter((row) => !isBlockedName(row.username));
    const frag = document.createDocumentFragment();
    visibleRows.forEach((row, i) => {
      const rank = row.rank ?? i + 1;
      frag.appendChild(this.buildRow(row, rank, mineKey.length > 0 && row.username.toLowerCase() === mineKey));
    });
    this.list.replaceChildren(frag);
    this.empty.hidden = visibleRows.length > 0;

    let base = '';
    if (snap.me) {
      base = `YOUR BEST · RANK ${snap.me.rank} · ${formatScore(snap.me.score)} PTS · ${snap.me.name}`;
    } else if (mineKey.length > 0) {
      if (snap.filter === 'today') base = 'NO RUN FROM YOU TODAY YET';
      else if (snap.source === 'remote') base = 'NOT IN THE TOP 20 YET · PLAY TO GET A RANK';
      else base = 'NOT ON THE BOARD YET · PLAY TO GET A RANK';
    } else {
      base = 'SET A NAME ON THE GAME-OVER CARD TO JOIN THE BOARD';
    }
    this.meLine.textContent = this.notice ? `${this.notice} · ${base}` : base;
    this.notice = '';

    // Bring the player's own row into view with a direct scroll (no smooth scroll).
    if (mineKey.length > 0) this.scrollToMe();
  }

  private buildRow(row: BoardRow, rank: number, mine: boolean): HTMLLIElement {
    const li = document.createElement('li');
    li.className = 'board-row';
    if (rank <= 3) li.classList.add(`board-row--top${rank}`);
    if (mine) li.classList.add('is-me');

    const rankEl = document.createElement('span');
    rankEl.className = 'board-row__rank';
    rankEl.textContent = String(rank);

    const nameEl = document.createElement('span');
    nameEl.className = 'board-row__name';
    const nameText = document.createElement('span');
    nameText.className = 'board-row__name-text';
    nameText.textContent = row.username;
    nameEl.appendChild(nameText);
    if (mine) {
      const tag = document.createElement('em');
      tag.className = 'board-row__you';
      tag.textContent = 'YOU';
      nameEl.appendChild(tag);
    }

    const levelEl = document.createElement('span');
    levelEl.className = 'board-row__level';
    levelEl.textContent = row.mode ? modeLabel(row.mode) : String(row.level);

    const scoreEl = document.createElement('span');
    scoreEl.className = 'board-row__score';
    scoreEl.textContent = formatScore(row.score);

    li.append(rankEl, nameEl, levelEl, scoreEl);
    if (!mine) li.appendChild(this.buildActions(row));
    return li;
  }

  /** REPORT and BLOCK buttons for another player's row. */
  private buildActions(row: BoardRow): HTMLElement {
    const actions = document.createElement('span');
    actions.className = 'board-row__actions';

    const report = document.createElement('button');
    report.type = 'button';
    report.className = 'board-row__action';
    report.textContent = 'REPORT';
    report.setAttribute('aria-label', `Report ${row.username}`);
    report.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (report.disabled) return;
      report.disabled = true;
      report.textContent = '...';
      void reportPlayer({ name: row.username, source: 'leaderboard' }).then((res) => {
        report.textContent = res.ok ? 'SENT' : 'REPORT';
        if (!res.ok) report.disabled = false;
      });
    });

    const block = document.createElement('button');
    block.type = 'button';
    block.className = 'board-row__action';
    block.textContent = 'BLOCK';
    block.setAttribute('aria-label', `Block ${row.username}`);
    block.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      blockName(row.username);
      this.notice = `BLOCKED ${row.username.toUpperCase()}`;
      if (this.lastSnap) this.render(this.lastSnap);
    });

    actions.append(report, block);
    return actions;
  }

  private scrollToMe(): void {
    const row = this.list.querySelector<HTMLElement>('.board-row.is-me');
    if (!row) return;
    const target = row.offsetTop - (this.list.clientHeight - row.offsetHeight) / 2;
    const max = Math.max(0, this.list.scrollHeight - this.list.clientHeight);
    this.list.scrollTop = Math.min(max, Math.max(0, target));
  }

  private openNameForm(): void {
    this.nameInput.value = this.name;
    this.nameError.textContent = '';
    this.nameForm.hidden = false;
    try {
      this.nameInput.focus();
      this.nameInput.select();
    } catch {
      /* Ignore focus failures. */
    }
  }

  private closeNameForm(): void {
    this.nameForm.hidden = true;
    this.nameError.textContent = '';
  }

  private submitName(): void {
    const raw = this.nameInput.value;
    const error = usernameError(raw);
    if (error) {
      this.nameError.textContent = error;
      return;
    }
    const clean = normalizeUsername(raw);
    if (!clean) {
      this.nameError.textContent = 'Pick another name.';
      return;
    }
    this.closeNameForm();
    this.handlers.onName(clean);
  }
}
