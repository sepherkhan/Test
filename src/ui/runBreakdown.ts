/** DOM renderer for the shared SPEC B run-end breakdown. */
import { getLang, type Locale } from '../i18n';
import type { RunEndModel } from '../game/runEnd';

function node(tag: string, className: string, text?: string): HTMLElement {
  const el = document.createElement(tag);
  el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function formatScore(value: number): string {
  return Math.max(0, Math.floor(Number.isFinite(value) ? value : 0)).toLocaleString('en-US');
}

export function renderRunBreakdown(host: HTMLElement, model: RunEndModel, locale: Locale = getLang()): void {
  const zh = locale === 'zh';
  host.replaceChildren();
  host.dataset.mode = model.mode;
  host.lang = zh ? 'zh-CN' : 'en';
  host.setAttribute('aria-label', zh ? '本局结算' : 'Run breakdown');

  // Line 1: score, large #F4F1FF.
  host.appendChild(node('div', 'run-end__score', formatScore(model.score)));

  // Line 2: best, 20px #A9A3C9; new best turns gold with the run.best.new tag.
  const bestRow = node('div', `run-end__best-row${model.isNewBest ? ' is-new-best' : ''}`);
  const bestLine = zh
    ? model.bestLineZh || `最佳 ${formatScore(model.best)}`
    : model.bestLine || `Best ${formatScore(model.best)}`;
  bestRow.appendChild(node('span', 'run-end__best', bestLine));
  const bestTag = zh ? model.bestTagZh : model.bestTag;
  if (model.isNewBest && bestTag) {
    bestRow.appendChild(node('span', 'run-end__new-best', bestTag));
  }
  host.appendChild(bestRow);

  // Line 3: mode / level / time.
  host.appendChild(node('div', 'run-end__meta', zh ? model.metaLineZh || model.metaLine : model.metaLine));

  // Line 4: campaign stars (44px, gap 16px) and count label.
  if (model.showStars) {
    const starsLabel = zh ? model.starsLabelZh : model.starsLabel;
    const starWrap = node('div', 'run-end__stars-wrap');
    const stars = node('div', 'run-end__stars');
    stars.setAttribute('role', 'img');
    stars.setAttribute('aria-label', starsLabel);
    for (let i = 0; i < 3; i++) {
      const star = node('span', `run-end__star${model.filledStars[i] ? ' is-earned' : ''}`, '★');
      star.dataset.earned = model.filledStars[i] ? 'true' : 'false';
      stars.appendChild(star);
    }
    starWrap.appendChild(stars);
    starWrap.appendChild(node('div', 'run-end__stars-label', starsLabel));
    host.appendChild(starWrap);
  }

  // Line 5: SPARKS icon 24px + amount 28px cyan + reason 20px muted.
  if (model.showSparks) {
    const sparksRow = node('div', 'run-end__sparks-row');
    const icon = document.createElement('span');
    icon.className = 'run-end__spark-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML =
      '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M12 2.5 14.4 8l6 .7-4.5 4 1.2 5.9L12 15.7 6.9 18.6 8.1 12.7 3.6 8.7l6-.7L12 2.5Z" fill="currentColor"/></svg>';
    sparksRow.appendChild(icon);
    const sparksLine = zh ? model.sparksLineZh : model.sparksLine;
    sparksRow.appendChild(node('span', 'run-end__sparks', sparksLine));
    host.appendChild(sparksRow);
    const sparkReason = zh ? model.sparkReasonZh : model.sparkReason;
    if (sparkReason) host.appendChild(node('div', 'run-end__reason', sparkReason));
  }
}
