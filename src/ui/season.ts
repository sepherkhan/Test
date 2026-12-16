/**
 * SEASON TRACK panel: points, six static tier rows, one claim button and the
 * free-track note. No timers, no pulses and no paid tier.
 */

import {
  SEASON_TEXT,
  SEASON_TIERS,
  claimableSeasonRewards,
  seasonPointsText,
  type BilingualText,
  type SeasonState,
} from '../game/season';
import type { SeasonClaimResult } from '../game/save';

export interface SeasonUIHandlers {
  onClose: () => void;
  onClaim: () => void;
}

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`NEON DODGE: missing element #${id}`);
  return el as T;
}

function lineSpan(className: string, text: BilingualText): HTMLSpanElement {
  const wrap = document.createElement('span');
  wrap.className = className;
  const en = document.createElement('span');
  en.className = `${className}__en`;
  en.textContent = text.en;
  const zh = document.createElement('span');
  zh.className = `${className}__zh`;
  zh.lang = 'zh-CN';
  zh.textContent = text.zh;
  wrap.append(en, zh);
  return wrap;
}

export class SeasonUI {
  private readonly handlers: SeasonUIHandlers;
  private readonly abort = new AbortController();
  private readonly tiers: HTMLElement;
  private readonly pointsEn: HTMLElement;
  private readonly pointsZh: HTMLElement;
  private readonly claimBtn: HTMLButtonElement;
  private readonly status: HTMLElement;

  constructor(handlers: SeasonUIHandlers) {
    this.handlers = handlers;
    this.tiers = byId('season-tiers');
    this.pointsEn = byId('season-points-en');
    this.pointsZh = byId('season-points-zh');
    this.claimBtn = byId<HTMLButtonElement>('btn-season-claim');
    this.status = byId('season-status');
    const { signal } = this.abort;

    for (const id of ['btn-season-close', 'btn-season-back']) {
      const btn = byId<HTMLButtonElement>(id);
      btn.addEventListener(
        'click',
        (e) => {
          e.preventDefault();
          btn.blur();
          this.handlers.onClose();
        },
        { signal },
      );
    }
    this.claimBtn.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        this.claimBtn.blur();
        if (this.claimBtn.disabled) return;
        this.handlers.onClaim();
      },
      { signal },
    );
  }

  destroy(): void {
    this.abort.abort();
  }

  clearStatus(): void {
    this.status.textContent = '';
  }

  render(state: SeasonState): void {
    const pts = seasonPointsText(state.pts);
    this.pointsEn.textContent = pts.en;
    this.pointsZh.textContent = pts.zh;

    const frag = document.createDocumentFragment();
    for (let i = 0; i < SEASON_TIERS.length; i++) {
      const tier = SEASON_TIERS[i];
      const claimed = state.claimed[i] === true;
      const reached = state.pts >= tier.points;
      const li = document.createElement('li');
      li.className = `season-tier${claimed ? ' is-claimed' : reached ? ' is-ready' : ''}`;
      li.dataset.tier = String(i);

      const bar = document.createElement('i');
      bar.className = 'season-tier__bar';
      bar.setAttribute('aria-hidden', 'true');

      const points = lineSpan('season-tier__threshold', { en: `${tier.points} pts`, zh: `${tier.points} 分` });
      const reward = document.createElement('span');
      reward.className = 'season-tier__reward';
      reward.textContent = `+${tier.sparks} SPARKS`;

      const stateText = claimed ? SEASON_TEXT.claimed : reached ? SEASON_TEXT.ready : SEASON_TEXT.locked;
      const status = lineSpan('season-tier__state', stateText);

      li.append(bar, points, reward, status);
      frag.appendChild(li);
    }
    this.tiers.replaceChildren(frag);

    const claimable = claimableSeasonRewards(state.pts, state.claimed);
    this.claimBtn.disabled = claimable.tiers.length === 0;
    this.claimBtn.classList.toggle('is-ready', claimable.tiers.length > 0);
  }

  announce(outcome: SeasonClaimResult): void {
    this.status.textContent =
      outcome.sparks > 0
        ? `+${outcome.sparks} SPARKS claimed · 已领取 +${outcome.sparks} SPARKS`
        : 'No rewards to claim · 暂无可领取奖励';
  }
}
