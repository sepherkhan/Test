/** DOM renderer for the shared SPEC B run-end breakdown. */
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

export function renderRunBreakdown(host: HTMLElement, model: RunEndModel): void {
  host.replaceChildren();
  host.dataset.mode = model.mode;
  host.setAttribute('aria-label', 'Run breakdown');

  // Line 1: score, large #F4F1FF.
  host.appendChild(node('div', 'run-end__score', formatScore(model.score)));

  // Line 2: best, 20px #A9A3C9; new best turns gold with the run.best.new tag.
  const bestRow = node('div', `run-end__best-row${model.isNewBest ? ' is-new-best' : ''}`);
  bestRow.appendChild(node('span', 'run-end__best', `Best ${formatScore(model.best)}`));
  if (model.isNewBest && model.bestTag) {
    const tag = node('span', 'run-end__new-best');
    tag.append(
      node('span', 'run-end__tag-en', model.bestTag),
      document.createTextNode(' · '),
      node('span', 'run-end__tag-zh', model.bestTagZh),
    );
    tag.lastElementChild?.setAttribute('lang', 'zh-CN');
    bestRow.appendChild(tag);
  }
  host.appendChild(bestRow);

  // Line 3: mode / level / time.
  host.appendChild(node('div', 'run-end__meta', model.metaLine));

  // Line 4: campaign stars (44px, gap 16px) and count label.
  if (model.showStars) {
    const starWrap = node('div', 'run-end__stars-wrap');
    const stars = node('div', 'run-end__stars');
    stars.setAttribute('role', 'img');
    stars.setAttribute('aria-label', model.starsLabel);
    for (let i = 0; i < 3; i++) {
      const star = node('span', `run-end__star${model.filledStars[i] ? ' is-earned' : ''}`, '★');
      star.dataset.earned = model.filledStars[i] ? 'true' : 'false';
      stars.appendChild(star);
    }
    starWrap.appendChild(stars);
    const label = node('div', 'run-end__stars-label');
    const enLabel = node('span', 'run-end__label-en', model.starsLabel);
    const zhLabel = node('span', 'run-end__label-zh', model.starsLabelZh);
    zhLabel.setAttribute('lang', 'zh-CN');
    label.append(enLabel, document.createTextNode(' · '), zhLabel);
    starWrap.appendChild(label);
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
    const amount = node('span', 'run-end__sparks');
    const enAmount = node('span', 'run-end__sparks-en', model.sparksLine);
    const zhAmount = node('span', 'run-end__sparks-zh', model.sparksLineZh);
    zhAmount.setAttribute('lang', 'zh-CN');
    amount.append(enAmount, document.createTextNode(' · '), zhAmount);
    sparksRow.appendChild(amount);
    host.appendChild(sparksRow);
    if (model.sparkReason) {
      const reason = node('div', 'run-end__reason');
      const enReason = node('span', 'run-end__reason-en', model.sparkReason);
      const zhReason = node('span', 'run-end__reason-zh', model.sparkReasonZh);
      zhReason.setAttribute('lang', 'zh-CN');
      reason.append(enReason, document.createTextNode(' · '), zhReason);
      host.appendChild(reason);
    }
  }
}
