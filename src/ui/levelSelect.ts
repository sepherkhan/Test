/**
 * Level select view: chapters of 10, 3/5 columns, three progress pegs,
 * boss marks, custom drag/fling/soft snap and saved scroll position.
 */

import type { CampaignState } from '../game/campaignSave';
import { bossPracticeEntry, isPracticeBoss } from '../game/bossPractice';
import { LevelMasteryUI, type LevelMasteryElements } from './levelMastery';
import { LEVELS_TABLE, type LevelDef } from '../game/levels';
import { formatString, t } from '../game/strings';
import {
  LV_FLING,
  buildLevelChapters,
  chapterRangeLabel,
  clampFlingSpeed,
  clampScrollTop,
  flingIsActive,
  formatLevelScore,
  getLevelSelectLang,
  isBossLevelDef,
  levelDisplayName,
  isLevelSelectTap,
  levelSelectProgress,
  levelTileModel,
  lvString,
  parseLevelScroll,
  readLevelScroll,
  runReturnScrollTop,
  softSnapDelta,
  stepFling,
  writeLevelScroll,
  type LevelChapter,
  type LevelSelectDef,
  type LevelSelectProgress,
  type LevelSelectSaveState,
} from '../game/levelSelect';

export interface LevelSelectUIHandlers {
  onPick: (level: number) => void;
  onPractice?: (level: number) => void;
  onHalfway?: (level: number) => void;
}

export interface LevelSelectElements {
  scroll: HTMLElement;
  grid: HTMLElement;
  allClear: HTMLElement;
  summary: HTMLElement;
  mastery?: LevelMasteryElements | null;
}

export interface LevelSelectOptions {
  defs?: readonly LevelSelectDef[];
  isReducedMotion?: () => boolean;
  getLang?: () => ReturnType<typeof getLevelSelectLang>;
  now?: () => number;
}

type OpenMode = 'restore' | 'run';

interface DragSample {
  y: number;
  t: number;
}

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

function svgIcon(name: 'lock' | 'burst' | 'star' | 'peg-current' | 'peg-unlocked' | 'peg-cleared'): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  if (name === 'lock') {
    svg.classList.add('level-tile__lock');
    svg.innerHTML =
      '<rect x="5.5" y="10.5" width="13" height="10" rx="2" fill="currentColor"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>';
  } else if (name === 'burst') {
    svg.classList.add('level-tile__boss-burst-svg');
    svg.innerHTML =
      '<path d="M12 1.8 14.5 8l6.5.8-4.8 4.5 1.2 6.5L12 16.5 6.6 19.8l1.2-6.5L3 8.8 9.5 8 12 1.8Z" fill="currentColor"/>';
  } else if (name === 'star') {
    svg.classList.add('level-tile__star-svg');
    svg.innerHTML =
      '<path d="M12 2.6 14.9 8.6l6.6.9-4.8 4.6 1.2 6.5L12 17.5 6.1 20.6l1.2-6.5L2.5 9.5l6.6-.9L12 2.6Z" vector-effect="non-scaling-stroke"/>';
  } else if (name === 'peg-current') {
    svg.innerHTML = '<path d="M6 3.2 19 12 6 20.8V3.2Z" fill="currentColor"/>';
  } else if (name === 'peg-unlocked') {
    svg.innerHTML = '<circle cx="12" cy="12" r="7.5" fill="none" stroke="currentColor" stroke-width="2.5"/>';
  } else {
    svg.innerHTML =
      '<path d="M4.5 12.4 9.8 17.5 19.5 6.8" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>';
  }
  return svg;
}

export class LevelSelectUI {
  private readonly scroll: HTMLElement;
  private readonly grid: HTMLElement;
  private readonly allClearEl: HTMLElement;
  private readonly summaryEl: HTMLElement;
  private readonly handlers: LevelSelectUIHandlers;
  private readonly mastery: LevelMasteryUI | null;
  private readonly defs: readonly LevelSelectDef[];
  private readonly isReducedMotion: () => boolean;
  private readonly getLang: () => ReturnType<typeof getLevelSelectLang>;
  private readonly now: () => number;

  private state: LevelSelectSaveState | null = null;
  private progress: LevelSelectProgress | null = null;
  private chapters: readonly LevelChapter[] = [];
  private lang = getLevelSelectLang();

  private activePointer: number | null = null;
  private startX = 0;
  private startY = 0;
  private startScroll = 0;
  private maxMove = 0;
  private samples: DragSample[] = [];
  private suppressClick = false;
  private suppressTimer = 0;

  private flingRaf = 0;
  private flingVelocity = 0;
  private flingLast = 0;
  private flingAccum = 0;
  private snapRaf = 0;

  private readonly abort = new AbortController();
  private readonly resizeObserver: ResizeObserver | null = null;

  constructor(elements: LevelSelectElements, handlers: LevelSelectUIHandlers, options: LevelSelectOptions = {}) {
    this.scroll = elements.scroll;
    this.grid = elements.grid;
    this.allClearEl = elements.allClear;
    this.summaryEl = elements.summary;
    this.handlers = handlers;
    this.defs = options.defs ?? LEVELS_TABLE;
    this.isReducedMotion = options.isReducedMotion ?? LevelSelectUI.systemReducedMotion;
    this.getLang = options.getLang ?? getLevelSelectLang;
    this.now = options.now ?? (() => performance.now());
    this.lang = this.getLang();
    this.mastery = elements.mastery
      ? new LevelMasteryUI(elements.mastery, { defs: this.defs, getLang: this.getLang })
      : null;

    const { signal } = this.abort;
    this.grid.addEventListener('click', this.onClick, { signal });
    this.scroll.addEventListener('click', this.onClickCapture, { capture: true, signal });
    this.scroll.addEventListener('pointerdown', this.onPointerDown, { signal });
    this.scroll.addEventListener('wheel', this.onWheel, { passive: true, signal });
    this.grid.addEventListener('keydown', this.onKeyDown, { signal });
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.fitNames());
      this.resizeObserver.observe(this.scroll);
    }
  }

  private static systemReducedMotion(): boolean {
    if (typeof document !== 'undefined') {
      const app = document.getElementById('app');
      if (app?.dataset.reduceMotion === 'true') return true;
    }
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      try {
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      } catch {
        return false;
      }
    }
    return false;
  }

  destroy(): void {
    this.cancelFling();
    this.cancelSnap();
    window.clearTimeout(this.suppressTimer);
    this.detachPointerListeners();
    this.resizeObserver?.disconnect();
    this.mastery?.destroy();
    this.abort.abort();
  }

  /** Close the read-only mastery list when leaving the level screen. */
  closeMastery(): void {
    this.mastery?.close();
  }

  /** Rebuild chapters and tiles. Keeps the current offset when refreshing in place. */
  render(state: CampaignState | LevelSelectSaveState, options: { preserveScroll?: boolean } = {}): void {
    const preserve = options.preserveScroll !== false;
    const previousTop = this.scroll.scrollTop;
    this.state = state;
    this.lang = this.getLang();
    this.chapters = buildLevelChapters(this.defs);
    this.progress = levelSelectProgress(this.defs, state);

    let stars = 0;
    for (const def of this.defs) {
      const prog = state.levels[String(def.id)];
      if (prog?.cleared) stars += Math.max(0, Math.min(3, Math.floor(Number(prog.stars) || 0)));
    }
    const total = this.defs.length;
    const cleared = this.progress.clearedIds.length;
    const percent = total > 0 ? Math.round((stars / (total * 3)) * 100) : 0;
    this.summaryEl.textContent = `${cleared}/${total} CLEARED · ${stars}/${total * 3} ★ · ${percent}%`;
    this.grid.setAttribute('aria-label', lvString('lv.grid', this.lang, { n: total }));
    this.grid.dataset.total = String(total);
    if (!preserve) this.mastery?.close();
    this.mastery?.render(state, this.lang);

    const frag = document.createDocumentFragment();
    for (const chapter of this.chapters) {
      const section = el('section', 'lv-chapter');
      section.dataset.chapter = String(chapter.index + 1);
      const header = el('h3', 'lv-chapter__header', chapterRangeLabel(chapter.start, chapter.end, this.lang));
      header.id = `lv-chapter-${chapter.start}`;
      section.setAttribute('aria-labelledby', header.id);
      const grid = el('div', 'lv-chapter__grid');
      grid.setAttribute('role', 'list');
      for (const def of chapter.levels) {
        const cell = el('div', 'level-cell');
        cell.appendChild(this.buildTile(def, this.progress));
        const cleared = this.state?.levels[String(def.id)]?.cleared === true;
        if (cleared && this.handlers.onHalfway) {
          const halfway = el('button', 'level-halfway-btn', t('practice.halfway', this.lang));
          halfway.type = 'button';
          halfway.dataset.halfwayLevel = String(def.id);
          halfway.setAttribute('aria-label', `${t('practice.halfway', this.lang)} — ${levelDisplayName(def, this.lang)}`);
          cell.appendChild(halfway);
        }
        if (cleared && isPracticeBoss(def) && this.handlers.onPractice) {
          const practiceLabel = t('practice.tag', this.lang);
          const practice = el('button', 'level-practice-btn', practiceLabel);
          practice.type = 'button';
          practice.dataset.practiceLevel = String(def.id);
          practice.setAttribute('aria-label', `${practiceLabel} — ${bossPracticeEntry(def.id)?.name ?? levelDisplayName(def, this.lang)}`);
          cell.appendChild(practice);
        }
        grid.appendChild(cell);
      }
      section.append(header, grid);
      frag.appendChild(section);
    }
    this.grid.replaceChildren(frag);

    this.allClearEl.textContent = lvString('lv.allclear', this.lang);
    this.allClearEl.hidden = !this.progress.allClear;

    if (preserve) {
      this.scroll.scrollTop = clampScrollTop(previousTop, this.scroll.scrollHeight, this.scroll.clientHeight);
    }
    this.fitNames();
  }

  private buildTile(def: LevelSelectDef, progress: LevelSelectProgress): HTMLButtonElement {
    const model = levelTileModel(def, this.state ?? { levels: {} }, progress, this.lang);
    const btn = el('button', 'level-tile');
    btn.type = 'button';
    btn.dataset.level = String(def.id);
    btn.dataset.state = model.state;
    btn.dataset.boss = String(model.boss);
    btn.setAttribute('role', 'listitem');
    btn.setAttribute('aria-label', model.ariaLabel);
    if (model.state === 'cleared') btn.classList.add('is-cleared');
    else if (model.state === 'current') btn.classList.add('is-current', 'is-open');
    else if (model.state === 'open') btn.classList.add('is-open');
    else btn.classList.add('is-locked');
    if (model.boss) btn.classList.add('is-boss');

    const num = el('span', 'level-tile__num', String(def.id).padStart(2, '0'));
    btn.appendChild(num);

    if (!model.open) {
      btn.appendChild(svgIcon('lock'));
      return btn;
    }

    if (model.boss) {
      const bar = el('span', 'level-tile__boss-bar');
      bar.setAttribute('aria-hidden', 'true');
      const burst = el('span', 'level-tile__boss-burst');
      burst.setAttribute('aria-hidden', 'true');
      burst.appendChild(svgIcon('burst'));
      btn.append(bar, burst);
    }

    const pegs = el('span', 'level-tile__pegs');
    pegs.setAttribute('aria-hidden', 'true');
    if (model.current) pegs.appendChild(this.buildPeg('current', svgIcon('peg-current')));
    if (model.newestUnlocked) pegs.appendChild(this.buildPeg('unlocked', svgIcon('peg-unlocked')));
    if (model.highestCleared) pegs.appendChild(this.buildPeg('cleared', svgIcon('peg-cleared')));
    if (pegs.childElementCount > 0) btn.appendChild(pegs);

    const name = el('span', 'level-tile__name', model.name);
    name.dataset.maxChars = this.lang === 'zh' ? '8' : '14';
    btn.appendChild(name);

    const body = el('span', 'level-tile__body');
    const stars = el('span', 'level-tile__stars');
    stars.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 3; i++) {
      const star = el('span', 'level-tile__star' + (i < model.stars ? ' is-on' : ''));
      star.appendChild(svgIcon('star'));
      stars.appendChild(star);
    }
    body.appendChild(stars);

    if (model.bestLabel !== null) {
      body.appendChild(el('span', 'level-tile__best', model.bestLabel));
    }
    if (
      model.nextStarLabel !== null &&
      model.nextStarStars !== null &&
      model.nextStarGap !== null &&
      model.nextStarShown !== null
    ) {
      const nextStarLine = el('span', 'level-tile__next-star');
      nextStarLine.dataset.stars = String(model.nextStarStars);
      nextStarLine.dataset.gap = String(model.nextStarGap);
      const buildLine = (locale: 'en' | 'zh'): HTMLElement => {
        const row = el('span', `level-tile__next-star-line level-tile__next-star--${locale}${locale === 'en' ? ' i18n-en' : ''}`);
        if (locale === 'zh') row.lang = 'zh-CN';
        const template = t('level.nextstar', locale);
        const split = template.split('{n}');
        const before = split[0] ?? '';
        const after = (split.slice(1).join('{n}') ?? '').replace('{s}', String(model.nextStarStars));
        const num = el('b', 'level-tile__next-star-num', String(model.nextStarShown));
        row.append(document.createTextNode(before), num, document.createTextNode(after));
        return row;
      };
      const en = formatString(t('level.nextstar', 'en'), { n: model.nextStarShown, s: model.nextStarStars });
      const zh = formatString(t('level.nextstar', 'zh'), { n: model.nextStarShown, s: model.nextStarStars });
      const activeLine = this.lang === 'zh' ? zh : en;
      nextStarLine.setAttribute('aria-label', activeLine);
      nextStarLine.dataset.zh = zh;
      nextStarLine.append(buildLine('en'), buildLine('zh'));
      body.appendChild(nextStarLine);
      btn.setAttribute('aria-label', `${model.ariaLabel}, ${activeLine}`);
    }
    btn.appendChild(body);
    return btn;
  }

  private buildPeg(kind: 'current' | 'unlocked' | 'cleared', icon: SVGSVGElement): HTMLSpanElement {
    const peg = el('span', `lv-peg lv-peg--${kind}`);
    peg.dataset.peg = kind;
    peg.appendChild(icon);
    return peg;
  }

  /** Auto-shrink names in 1 px steps so one line always fits. */
  fitNames(): void {
    if (this.scroll.clientWidth <= 0) return;
    const tablet = this.tabletLayout();
    const base = tablet ? 13 : 11;
    const names = Array.from(this.grid.querySelectorAll<HTMLElement>('.level-tile__name'));
    for (const name of names) {
      let size = base;
      name.style.fontSize = `${size}px`;
      let guard = 0;
      while (name.scrollWidth > name.clientWidth + 0.5 && size > 6 && guard < 12) {
        size -= 1;
        name.style.fontSize = `${size}px`;
        guard++;
      }
    }
  }

  private tabletLayout(): boolean {
    const width = this.scroll.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 0);
    return width >= 600;
  }

  /** Place the list on open: run return, all clear, or saved plain-tab offset. */
  focusOnOpen(mode: OpenMode): void {
    this.cancelFling();
    this.cancelSnap();
    const progress = this.progress;
    if (!progress) return;
    const viewportH = this.scroll.clientHeight;
    if (progress.allClear) {
      this.setScrollInstant(this.scroll.scrollHeight);
      return;
    }
    if (mode === 'run') {
      const level = progress.newestUnlockedId;
      const tile = level !== null ? this.findTile(level) : null;
      if (tile) {
        const scrollRect = this.scroll.getBoundingClientRect();
        const tileRect = tile.getBoundingClientRect();
        const tileTop = tileRect.top - scrollRect.top + this.scroll.scrollTop;
        this.setScrollInstant(runReturnScrollTop(tileTop, viewportH));
        return;
      }
    }
    const saved = readLevelScroll();
    if (saved) {
      this.setScrollInstant(saved.offset);
    } else {
      this.setScrollInstant(0);
    }
  }

  private findTile(level: number): HTMLElement | null {
    return this.grid.querySelector<HTMLElement>(`.level-tile[data-level="${level}"]`);
  }

  private setScrollInstant(top: number): void {
    this.scroll.scrollTop = clampScrollTop(top, this.scroll.scrollHeight, this.scroll.clientHeight);
  }

  /** Save nd.lvScroll = offset + current level id on leave. */
  savePlace(): void {
    const progress = this.progress;
    if (!progress) return;
    const offset = Math.max(0, Math.round(this.scroll.scrollTop));
    const level = progress.currentId ?? progress.highestClearedId ?? progress.newestUnlockedId ?? 1;
    writeLevelScroll(offset, level);
  }

  // DEV_TOOLS_START
  debugInfo(): Record<string, unknown> {
    return {
      offset: Math.round(this.scroll.scrollTop * 100) / 100,
      maxScroll: Math.max(0, this.scroll.scrollHeight - this.scroll.clientHeight),
      viewportHeight: this.scroll.clientHeight,
      currentId: this.progress?.currentId ?? null,
      newestUnlockedId: this.progress?.newestUnlockedId ?? null,
      highestClearedId: this.progress?.highestClearedId ?? null,
      allClear: this.progress?.allClear ?? false,
      bossIds: this.progress ? [...this.progress.bossIds] : [],
      chapters: this.chapters.length,
      total: this.defs.length,
      lang: this.lang,
      reducedMotion: this.isReducedMotion(),
      saved: parseLevelScroll(
        typeof window !== 'undefined' ? window.localStorage.getItem('nd.lvScroll') : null,
      ),
      flinging: this.flingRaf !== 0,
      snapping: this.snapRaf !== 0,
    };
  }
  // DEV_TOOLS_END


  private onClickCapture = (event: MouseEvent): void => {
    if (!this.suppressClick) return;
    this.suppressClick = false;
    window.clearTimeout(this.suppressTimer);
    event.preventDefault();
    event.stopPropagation();
  };

  private onClick = (event: MouseEvent): void => {
    const target = event.target as Element | null;
    const halfway =
      target && typeof target.closest === 'function' ? target.closest<HTMLElement>('.level-halfway-btn') : null;
    if (halfway) {
      const level = Number(halfway.dataset.halfwayLevel);
      if (this.handlers.onHalfway && Number.isInteger(level) && level >= 1) this.handlers.onHalfway(level);
      return;
    }
    const practice =
      target && typeof target.closest === 'function' ? target.closest<HTMLElement>('.level-practice-btn') : null;
    if (practice) {
      const level = Number(practice.dataset.practiceLevel);
      if (this.handlers.onPractice && Number.isInteger(level) && level >= 1) this.handlers.onPractice(level);
      return;
    }
    const tile = target && typeof target.closest === 'function' ? target.closest<HTMLElement>('.level-tile') : null;
    if (!tile) return;
    const level = Number(tile.dataset.level);
    const max = this.defs.length > 0 ? this.defs[this.defs.length - 1].id : 0;
    if (Number.isInteger(level) && level >= 1 && level <= max) this.handlers.onPick(level);
  };

  private onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const target = event.target as Element | null;
    const tile = target && typeof target.closest === 'function' ? target.closest<HTMLElement>('.level-tile') : null;
    if (!tile) return;
    event.preventDefault();
    tile.click();
  };

  private onWheel = (): void => {
    this.cancelFling();
    this.cancelSnap();
  };

  private onPointerDown = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (this.activePointer !== null) return;
    this.cancelFling();
    this.cancelSnap();
    this.activePointer = event.pointerId;
    this.startX = event.clientX;
    this.startY = event.clientY;
    this.startScroll = this.scroll.scrollTop;
    this.maxMove = 0;
    this.samples = [{ y: event.clientY, t: this.now() }];
    this.suppressClick = false;
    window.clearTimeout(this.suppressTimer);
    window.addEventListener('pointermove', this.onPointerMove, { passive: false });
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerCancel);
  };

  private onPointerMove = (event: PointerEvent): void => {
    if (event.pointerId !== this.activePointer) return;
    const dy = event.clientY - this.startY;
    const dx = event.clientX - this.startX;
    this.maxMove = Math.max(this.maxMove, Math.hypot(dx, dy));
    if (event.cancelable) event.preventDefault();
    this.scroll.scrollTop = clampScrollTop(
      this.startScroll - dy,
      this.scroll.scrollHeight,
      this.scroll.clientHeight,
    );
    const t = this.now();
    this.samples.push({ y: event.clientY, t });
    const cutoff = t - 100;
    while (this.samples.length > 2 && this.samples[0].t < cutoff) this.samples.shift();
  };

  private onPointerUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.activePointer) return;
    this.detachPointerListeners();
    this.activePointer = null;
    const isTap = isLevelSelectTap(this.startX, this.startY, event.clientX, event.clientY) && this.maxMove <= LV_FLING.tapDistance;
    const t = this.now();
    this.samples.push({ y: event.clientY, t });
    const cutoff = t - 100;
    while (this.samples.length > 2 && this.samples[0].t < cutoff) this.samples.shift();
    if (!isTap) {
      this.suppressClick = true;
      this.suppressTimer = window.setTimeout(() => {
        this.suppressClick = false;
      }, 80);
      if (!this.isReducedMotion()) {
        const velocity = -this.releaseVelocity();
        if (flingIsActive(velocity)) this.startFling(velocity);
      }
    }
  };

  private onPointerCancel = (event: PointerEvent): void => {
    if (event.pointerId !== this.activePointer) return;
    this.detachPointerListeners();
    this.activePointer = null;
  };

  private detachPointerListeners(): void {
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerCancel);
  }

  /** Screen y velocity in px/s from the trailing 100 ms of movement. */
  private releaseVelocity(): number {
    const samples = this.samples;
    if (samples.length < 2) return 0;
    const last = samples[samples.length - 1];
    let first = samples[0];
    for (let i = samples.length - 1; i >= 0; i--) {
      if (last.t - samples[i].t <= 100) first = samples[i];
      else break;
    }
    if (first === last) return 0;
    const dt = last.t - first.t;
    if (dt <= 0) return 0;
    return ((last.y - first.y) / dt) * 1000;
  }

  private startFling(velocity: number): void {
    this.cancelFling();
    this.cancelSnap();
    const tablet = this.tabletLayout();
    this.flingVelocity = clampFlingSpeed(velocity, tablet);
    if (!flingIsActive(this.flingVelocity)) {
      this.flingVelocity = 0;
      return;
    }
    this.flingLast = this.now();
    this.flingAccum = 0;
    this.flingRaf = requestAnimationFrame(this.flingTick);
  }

  private flingTick = (now: number): void => {
    if (this.flingRaf === 0) return;
    const elapsed = Math.max(0, now - this.flingLast);
    this.flingLast = now;
    this.flingAccum += elapsed;
    let stopped = false;
    const max = Math.max(0, this.scroll.scrollHeight - this.scroll.clientHeight);
    while (this.flingAccum >= LV_FLING.frameMs) {
      this.flingAccum -= LV_FLING.frameMs;
      if (!isActiveFling(this.flingVelocity)) {
        stopped = true;
        break;
      }
      const step = stepFling(this.flingVelocity);
      const next = this.scroll.scrollTop + step.delta;
      const clamped = Math.max(0, Math.min(max, next));
      if (Math.abs(clamped - next) > 0.01) {
        this.scroll.scrollTop = clamped;
        this.flingVelocity = 0;
        stopped = true;
        break;
      }
      this.scroll.scrollTop = clamped;
      this.flingVelocity = step.velocity;
      if (!isActiveFling(this.flingVelocity)) {
        stopped = true;
        break;
      }
    }
    if (stopped) {
      this.flingRaf = 0;
      this.flingVelocity = 0;
      this.onFlingStop();
      return;
    }
    this.flingRaf = requestAnimationFrame(this.flingTick);
  };

  private onFlingStop(): void {
    if (this.isReducedMotion()) return;
    const scrollRect = this.scroll.getBoundingClientRect();
    const headers = Array.from(this.grid.querySelectorAll<HTMLElement>('.lv-chapter__header'));
    const tops = headers.map((header) => header.getBoundingClientRect().top - scrollRect.top);
    const delta = softSnapDelta(tops);
    if (delta === null) return;
    this.animateSnap(this.scroll.scrollTop + delta);
  }

  private animateSnap(targetScroll: number): void {
    this.cancelSnap();
    if (this.isReducedMotion()) {
      this.setScrollInstant(targetScroll);
      return;
    }
    const start = this.scroll.scrollTop;
    const target = clampScrollTop(targetScroll, this.scroll.scrollHeight, this.scroll.clientHeight);
    if (Math.abs(target - start) < 0.5) return;
    const startAt = this.now();
    const duration = LV_FLING.snapMs;
    const tick = (now: number): void => {
      const p = Math.max(0, Math.min(1, (now - startAt) / duration));
      const eased = 1 - Math.pow(1 - p, 3);
      this.scroll.scrollTop = start + (target - start) * eased;
      if (p < 1) {
        this.snapRaf = requestAnimationFrame(tick);
      } else {
        this.snapRaf = 0;
      }
    };
    this.snapRaf = requestAnimationFrame(tick);
  }

  private cancelFling(): void {
    if (this.flingRaf) cancelAnimationFrame(this.flingRaf);
    this.flingRaf = 0;
    this.flingVelocity = 0;
    this.flingAccum = 0;
  }

  private cancelSnap(): void {
    if (this.snapRaf) cancelAnimationFrame(this.snapRaf);
    this.snapRaf = 0;
  }
}

function isActiveFling(velocity: number): boolean {
  return flingIsActive(velocity);
}

/* Re-export small helpers for callers that only import the UI module. */
export { formatLevelScore, isBossLevelDef, lvString };
export type { LevelDef };
