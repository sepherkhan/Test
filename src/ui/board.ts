/**
 * Leaderboard overlay: filter tabs, top-20 rows with a 44 px name menu button,
 * own-row highlight, own rank line, offline tag and header "Change name" button.
 */

import { foldName, safeDisplayName } from '../../hosting/leaderboard-rules.js';
import type { BoardFilter, BoardRow, BoardSnapshot } from '../game/leaderboard';
import { isBlockedName } from '../moderation';
import type { NameActionTarget } from './nameActions';
import { createRowMenuButton } from './nameActions';

export interface BoardHandlers {
  onClose: () => void;
  onFilter: (filter: BoardFilter) => void;
  onMenu: (target: NameActionTarget) => void;
  onRename: () => void;
}

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`NEON DODGE: missing element #${id}`);
  return el as T;
}

function formatScore(value: number): string {
  return Math.floor(value).toLocaleString('en-US');
}

export class BoardUI {
  private readonly abort = new AbortController();
  private readonly handlers: BoardHandlers;
  private readonly list: HTMLElement;
  private readonly empty: HTMLElement;
  private readonly loading: HTMLElement;
  private readonly offlineTag: HTMLElement;
  private readonly meLine: HTMLElement;
  private readonly usernameLine: HTMLElement;
  private readonly tabAll: HTMLButtonElement;
  private readonly tabToday: HTMLButtonElement;

  private name = '';
  private lastSnap: BoardSnapshot | null = null;
  private notice = '';

  constructor(handlers: BoardHandlers) {
    this.handlers = handlers;
    this.list = byId('board-list');
    this.empty = byId('board-empty');
    this.loading = byId('board-loading');
    this.offlineTag = byId('board-offline');
    this.meLine = byId('board-me');
    this.usernameLine = byId('board-username');
    this.tabAll = byId<HTMLButtonElement>('board-tab-all');
    this.tabToday = byId<HTMLButtonElement>('board-tab-today');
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
    click(byId('btn-board-rename'), () => this.handlers.onRename());
    click(this.tabAll, () => {
      this.setFilter('all');
      this.handlers.onFilter('all');
    });
    click(this.tabToday, () => {
      this.setFilter('today');
      this.handlers.onFilter('today');
    });
  }

  destroy(): void {
    this.abort.abort();
  }

  /** Prepare the screen for a fresh open. */
  open(filter: BoardFilter, name: string, displayName = name): void {
    this.setFilter(filter);
    this.setUsername(name, displayName);
    this.offlineTag.hidden = true;
    this.list.replaceChildren();
    this.empty.hidden = true;
    this.meLine.textContent = '';
    this.lastSnap = null;
    this.notice = '';
  }

  close(): void {
    this.notice = '';
  }

  setUsername(name: string, displayName = name): void {
    this.name = name;
    const shown = displayName ? safeDisplayName(displayName) : '';
    this.usernameLine.textContent = shown ? `PLAYING AS ${shown}` : 'NO NAME YET';
  }

  setFilter(filter: BoardFilter): void {
    const all = filter === 'all';
    this.tabAll.classList.toggle('is-active', all);
    this.tabToday.classList.toggle('is-active', !all);
    this.tabAll.setAttribute('aria-selected', String(all));
    this.tabToday.setAttribute('aria-selected', String(!all));
  }

  setLoading(on: boolean): void {
    this.loading.hidden = !on;
    this.list.classList.toggle('is-loading', on);
    if (on) {
      this.empty.hidden = true;
      this.meLine.textContent = 'LOADING…';
    }
  }

  /** Re-render the current snapshot (e.g. right after a local block). */
  refreshBlocked(): void {
    if (this.lastSnap) this.render(this.lastSnap);
  }

  /** Render one board snapshot: rows, highlight, own rank and offline tag. */
  render(snap: BoardSnapshot): void {
    this.lastSnap = snap;
    this.setFilter(snap.filter);
    this.offlineTag.hidden = snap.source !== 'local';

    const mineKey = foldName(this.name.trim());
    const isMine = (row: BoardRow): boolean => mineKey.length > 0 && foldName(row.username) === mineKey;
    const visibleRows = snap.rows.filter((row) => isMine(row) || !isBlockedName(row.username));
    const frag = document.createDocumentFragment();
    visibleRows.forEach((row, i) => {
      const rank = row.rank ?? i + 1;
      frag.appendChild(this.buildRow(row, rank, isMine(row)));
    });
    this.list.replaceChildren(frag);
    this.empty.hidden = visibleRows.length > 0;

    let base = '';
    if (snap.me) {
      base = `YOUR BEST · RANK ${snap.me.rank} · ${formatScore(snap.me.score)} PTS · ${safeDisplayName(snap.me.name)}`;
    } else if (mineKey.length > 0) {
      if (snap.filter === 'today') base = 'NO RUN FROM YOU TODAY YET';
      else if (snap.source === 'remote') base = 'NOT IN THE TOP 20 YET · PLAY TO GET A RANK';
      else base = 'NOT ON THE BOARD YET · PLAY TO GET A RANK';
    } else {
      base = 'SET A NAME ON THE GAME-OVER CARD TO JOIN THE BOARD';
    }
    this.meLine.textContent = this.notice ? `${this.notice} · ${base}` : base;
    this.notice = '';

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
    nameText.textContent = safeDisplayName(row.username);
    nameEl.appendChild(nameText);
    if (mine) {
      const tag = document.createElement('em');
      tag.className = 'board-row__you';
      tag.textContent = 'YOU';
      nameEl.appendChild(tag);
    }

    const scoreEl = document.createElement('span');
    scoreEl.className = 'board-row__score';
    scoreEl.textContent = formatScore(row.score);

    li.append(rankEl, nameEl, scoreEl);
    if (!mine) {
      const menu = createRowMenuButton(`Name options for ${safeDisplayName(row.username)}`);
      menu.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.handlers.onMenu({
          name: safeDisplayName(row.username),
          mode: row.mode ?? 'infinite',
          source: 'leaderboard',
        });
      });
      li.appendChild(menu);
    }
    return li;
  }

  private scrollToMe(): void {
    const row = this.list.querySelector<HTMLElement>('.board-row.is-me');
    if (!row) return;
    const target = row.offsetTop - (this.list.clientHeight - row.offsetHeight) / 2;
    const max = Math.max(0, this.list.scrollHeight - this.list.clientHeight);
    this.list.scrollTop = Math.min(max, Math.max(0, target));
  }
}
