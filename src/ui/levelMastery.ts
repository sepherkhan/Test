/**
 * PASS L item 3: static, read-only Level mastery summary card and list sheet.
 * No animations, no write paths, no buttons that start levels or claim rewards.
 */

import { LEVELS_TABLE } from '../game/levels';
import {
  buildLevelMastery,
  type LevelMasteryRow,
  type LevelMasterySource,
} from '../game/levelMastery';
import { getLevelSelectLang, type LevelSelectDef } from '../game/levelSelect';
import { t, type Locale } from '../game/strings';

export interface LevelMasteryElements {
  card: HTMLButtonElement;
  cardTitle: HTMLElement;
  clearedLine: HTMLElement;
  starsLine: HTMLElement;
  masteredLine: HTMLElement;
  sheet: HTMLElement;
  title: HTMLElement;
  close: HTMLButtonElement;
  empty: HTMLElement;
  all: HTMLElement;
  list: HTMLElement;
}

export interface LevelMasteryOptions {
  defs?: readonly LevelSelectDef[];
  getLang?: () => Locale;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const STAR_PATH =
  'M12 2.6 14.9 8.6l6.6.9-4.8 4.6 1.2 6.5L12 17.5 6.1 20.6l1.2-6.5L2.5 9.5l6.6-.9L12 2.6Z';

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function starSvg(filled: boolean): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.classList.add('level-mastery-row__star-svg');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', STAR_PATH);
  path.setAttribute('fill', filled ? '#FFD36B' : 'none');
  path.setAttribute('stroke', filled ? '#FFD36B' : '#A9A3C9');
  path.setAttribute('stroke-width', '1.6');
  path.setAttribute('stroke-linejoin', 'round');
  path.setAttribute('vector-effect', 'non-scaling-stroke');
  svg.appendChild(path);
  return svg;
}

export class LevelMasteryUI {
  private readonly els: LevelMasteryElements;
  private readonly defs: readonly LevelSelectDef[];
  private readonly getLang: () => Locale;
  private readonly abort = new AbortController();

  constructor(elements: LevelMasteryElements, options: LevelMasteryOptions = {}) {
    this.els = elements;
    this.defs = options.defs ?? LEVELS_TABLE;
    this.getLang = options.getLang ?? getLevelSelectLang;

    const { signal } = this.abort;
    this.els.card.addEventListener('click', () => this.open(), { signal });
    this.els.close.addEventListener('click', () => this.close(), { signal });
    document.addEventListener('keydown', this.onKeyDown, { capture: true, signal });
    this.els.card.setAttribute('aria-haspopup', 'dialog');
    this.els.card.setAttribute('aria-expanded', 'false');
    this.els.card.setAttribute('aria-controls', this.els.sheet.id || 'level-mastery-sheet');
    this.els.sheet.hidden = true;
  }

  destroy(): void {
    this.abort.abort();
  }

  isOpen(): boolean {
    return !this.els.sheet.hidden;
  }

  open(): void {
    if (!this.els.sheet.hidden) return;
    this.els.sheet.hidden = false;
    this.els.card.setAttribute('aria-expanded', 'true');
    const scroller = this.els.sheet.querySelector<HTMLElement>('.level-mastery-sheet__scroll');
    if (scroller) scroller.scrollTop = 0;
    try {
      this.els.close.focus({ preventScroll: true });
    } catch {
      /* Focus is best effort in non-browser tests. */
    }
  }

  close(): void {
    if (this.els.sheet.hidden) return;
    const hadFocus = typeof document !== 'undefined' && this.els.sheet.contains(document.activeElement);
    this.els.sheet.hidden = true;
    this.els.card.setAttribute('aria-expanded', 'false');
    if (hadFocus) {
      try {
        this.els.card.focus({ preventScroll: true });
      } catch {
        /* Focus is best effort in non-browser tests. */
      }
    }
  }

  /** Fill the card and list from campaign state. Read-only: writes nothing. */
  render(state: LevelMasterySource | null | undefined, lang: Locale = this.getLang()): void {
    const model = buildLevelMastery(state, lang, this.defs);

    this.els.cardTitle.textContent = model.title;
    this.els.clearedLine.textContent = model.clearedText;
    this.els.starsLine.textContent = model.starsLine;
    this.els.masteredLine.textContent = model.masteredLine;
    this.els.card.setAttribute('aria-label', model.srCard);
    this.els.title.textContent = model.title;
    this.els.close.textContent = t('help.close', lang);
    this.els.empty.textContent = model.emptyText;
    this.els.all.textContent = model.allMasteredText;
    this.els.empty.hidden = !model.empty;
    this.els.all.hidden = !model.allMastered || model.empty;
    this.els.list.hidden = model.empty;
    this.els.list.replaceChildren();

    if (model.empty) return;
    const frag = document.createDocumentFragment();
    for (const row of model.rows) frag.appendChild(this.buildRow(row));
    this.els.list.appendChild(frag);
  }

  private buildRow(row: LevelMasteryRow): HTMLLIElement {
    const li = el('li', 'level-mastery-row');
    li.dataset.level = String(row.id);
    li.dataset.cleared = row.cleared ? 'true' : 'false';
    li.dataset.mastered = row.mastered ? 'true' : 'false';
    li.dataset.stars = String(row.stars);
    li.setAttribute('aria-label', row.srText);

    li.appendChild(el('span', 'level-mastery-row__label', row.label));

    const stars = el('span', 'level-mastery-row__stars');
    stars.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 3; i++) {
      const filled = i < row.stars;
      const star = el('span', 'level-mastery-row__star' + (filled ? ' is-on' : ''));
      star.dataset.on = filled ? 'true' : 'false';
      star.appendChild(starSvg(filled));
      stars.appendChild(star);
    }
    li.appendChild(stars);

    li.appendChild(el('span', 'level-mastery-row__stars-text', row.starsText));
    li.appendChild(el('span', 'level-mastery-row__status', row.statusText));
    if (row.tagText !== null) {
      li.appendChild(el('span', 'level-mastery-row__tag', row.tagText));
    }
    return li;
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || this.els.sheet.hidden) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.close();
  };
}
