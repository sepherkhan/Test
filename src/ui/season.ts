/**
 * SEASON TRACK screen: season name/number, day line, points bar with six fixed
 * tier marks, true next-tier line, six one-tap claim rows and season best.
 * Calm static layout: no popup, no notification, no countdown timer, no motion.
 * Every label is shown in English and simplified Chinese and wraps at 200% text.
 */

import {
  SEASON_LENGTH_DAYS,
  type SeasonState,
  type SeasonTierView,
  type SeasonView,
  seasonView,
} from '../game/season';
import { readSeasonHistory, type SeasonHistory } from '../game/seasonHistory';

export interface SeasonUIHandlers {
  onClaim: (tierPoints: number) => void;
  onBack: () => void;
}

export interface SeasonClaimOutcome {
  ok: boolean;
  tier: number;
  sparks: number;
  reason?: 'already' | 'not_ready' | 'invalid';
}

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`NEON DODGE: missing element #${id}`);
  return el as T;
}

function span(className: string, text: string, zh = false): HTMLSpanElement {
  const el = document.createElement('span');
  el.className = className;
  if (zh) {
    el.lang = 'zh-CN';
    el.textContent = text;
  } else {
    el.textContent = text;
  }
  return el;
}

function dayLineEn(view: SeasonView): string {
  const { info } = view;
  const left = `${info.daysLeft} ${info.daysLeft === 1 ? 'day' : 'days'} left`;
  return `Day ${info.day} of ${SEASON_LENGTH_DAYS} · Ends ${info.endDate} (UTC+8) · ${left}`;
}

function dayLineZh(view: SeasonView): string {
  const { info } = view;
  return `第 ${info.day} 天 / 共 ${SEASON_LENGTH_DAYS} 天 · 结束日期 ${info.endDate}（UTC+8）· 剩余 ${info.daysLeft} 天`;
}

function nextLineEn(view: SeasonView): string {
  if (!view.next) return 'All tiers reached this season.';
  return `Next tier: ${view.next.remaining} more points for +${view.next.sparks} SPARKS`;
}

function nextLineZh(view: SeasonView): string {
  if (!view.next) return '本赛季所有档位已达成。';
  return `下一档：还差 ${view.next.remaining} 分，可领 +${view.next.sparks} 火花`;
}

export class SeasonUI {
  private readonly handlers: SeasonUIHandlers;
  private readonly abort = new AbortController();
  private readonly list: HTMLElement;
  private readonly status: HTMLElement;
  private readonly closeBtn: HTMLButtonElement;
  private readonly nameEn: HTMLElement;
  private readonly nameZh: HTMLElement;
  private readonly dayEn: HTMLElement;
  private readonly dayZh: HTMLElement;
  private readonly pointsEn: HTMLElement;
  private readonly pointsZh: HTMLElement;
  private readonly bestEn: HTMLElement;
  private readonly bestZh: HTMLElement;
  private readonly rolloverWrap: HTMLElement;
  private readonly rolloverEn: HTMLElement;
  private readonly rolloverZh: HTMLElement;
  private readonly nextEn: HTMLElement;
  private readonly nextZh: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly barFill: HTMLElement;
  private readonly historySeasonsEn: HTMLElement | null;
  private readonly historySeasonsZh: HTMLElement | null;
  private readonly historyClaimsEn: HTMLElement | null;
  private readonly historyClaimsZh: HTMLElement | null;
  private readonly historyBestEn: HTMLElement | null;
  private readonly historyBestZh: HTMLElement | null;
  private readonly historyLocalEn: HTMLElement | null;
  private readonly historyLocalZh: HTMLElement | null;
  /** Tier whose claim button was just tapped, so focus lands on the next useful button. */
  private focusTier: number | null = null;

  constructor(handlers: SeasonUIHandlers) {
    this.handlers = handlers;
    this.list = byId('season-list');
    this.status = byId('season-status');
    this.closeBtn = byId<HTMLButtonElement>('btn-season-close');
    this.nameEn = byId('season-name-en');
    this.nameZh = byId('season-name-zh');
    this.dayEn = byId('season-day-en');
    this.dayZh = byId('season-day-zh');
    this.pointsEn = byId('season-points-en');
    this.pointsZh = byId('season-points-zh');
    this.bestEn = byId('season-best-en');
    this.bestZh = byId('season-best-zh');
    this.rolloverWrap = byId('season-rollover');
    this.rolloverEn = byId('season-rollover-en');
    this.rolloverZh = byId('season-rollover-zh');
    this.nextEn = byId('season-next-en');
    this.nextZh = byId('season-next-zh');
    this.bar = byId('season-bar');
    this.barFill = byId('season-bar-fill');
    this.historySeasonsEn = document.getElementById('season-history-seasons-en');
    this.historySeasonsZh = document.getElementById('season-history-seasons-zh');
    this.historyClaimsEn = document.getElementById('season-history-claims-en');
    this.historyClaimsZh = document.getElementById('season-history-claims-zh');
    this.historyBestEn = document.getElementById('season-history-best-en');
    this.historyBestZh = document.getElementById('season-history-best-zh');
    this.historyLocalEn = document.getElementById('season-history-local-en');
    this.historyLocalZh = document.getElementById('season-history-local-zh');
    const { signal } = this.abort;

    for (const btn of [byId<HTMLButtonElement>('btn-season-back'), this.closeBtn]) {
      btn.addEventListener(
        'click',
        (e) => {
          e.preventDefault();
          btn.blur();
          this.focusTier = null;
          this.handlers.onBack();
        },
        { signal },
      );
    }

    this.list.addEventListener(
      'click',
      (e) => {
        const target = e.target as HTMLElement | null;
        const btn =
          target && typeof target.closest === 'function'
            ? target.closest<HTMLButtonElement>('button.season-claim')
            : null;
        if (!btn || btn.disabled) return;
        e.preventDefault();
        const tier = Number(btn.dataset.seasonTier);
        if (!Number.isFinite(tier)) return;
        btn.blur();
        this.focusTier = tier;
        this.handlers.onClaim(tier);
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

  clearFocus(): void {
    this.focusTier = null;
  }

  /** Render the whole screen from the stored season state and current time. */
  render(
    state: SeasonState,
    nowMs: number,
    history: SeasonHistory = readSeasonHistory(),
  ): SeasonView {
    const view = seasonView(state, nowMs);
    const { info } = view;
    this.renderHistory(history);

    this.nameEn.textContent = `Season ${info.id}`;
    this.nameZh.textContent = `第 ${info.id} 赛季`;
    this.dayEn.textContent = dayLineEn(view);
    this.dayZh.textContent = dayLineZh(view);
    this.pointsEn.textContent = `Season points: ${view.points}`;
    this.pointsZh.textContent = `赛季积分：${view.points}`;
    this.bestEn.textContent = `Best this season: ${view.best} pts`;
    this.bestZh.textContent = `本赛季最佳：${view.best} 分`;
    this.nextEn.textContent = nextLineEn(view);
    this.nextZh.textContent = nextLineZh(view);
    this.barFill.style.width = `${view.percent.toFixed(3)}%`;
    this.bar.setAttribute('aria-valuenow', String(view.points));

    if (view.rollover) {
      this.rolloverWrap.hidden = false;
      this.rolloverEn.textContent = `Last season rewards: +${view.rollover.sparks} SPARKS`;
      this.rolloverZh.textContent = `上赛季奖励：+${view.rollover.sparks} 火花`;
    } else {
      this.rolloverWrap.hidden = true;
      this.rolloverEn.textContent = '';
      this.rolloverZh.textContent = '';
    }

    const frag = document.createDocumentFragment();
    for (const tier of view.tiers) frag.appendChild(tierElement(tier));
    this.list.replaceChildren(frag);
    this.restoreFocus();
    return view;
  }

  /** Static read-only season history lines (same in normal, Calm and RM). */
  private renderHistory(history: SeasonHistory): void {
    if (this.historySeasonsEn) this.historySeasonsEn.textContent = `Seasons played ${history.seasons}`;
    if (this.historySeasonsZh) this.historySeasonsZh.textContent = `已参与赛季 ${history.seasons}`;
    if (this.historyClaimsEn) this.historyClaimsEn.textContent = `Tiers claimed ${history.seasonClaims}`;
    if (this.historyClaimsZh) this.historyClaimsZh.textContent = `已领取等级 ${history.seasonClaims}`;
    if (this.historyBestEn) this.historyBestEn.textContent = `Best season ${history.seasonBest} tiers`;
    if (this.historyBestZh) this.historyBestZh.textContent = `最佳赛季 ${history.seasonBest} 档`;
    if (this.historyLocalEn) this.historyLocalEn.textContent = 'Season history is saved on this device';
    if (this.historyLocalZh) this.historyLocalZh.textContent = '赛季记录只保存在本设备';
  }

  /** Screen-reader live-region line after one claim attempt. */
  announce(outcome: SeasonClaimOutcome): void {
    let text: string;
    if (outcome.ok) {
      text = `+${outcome.sparks} SPARKS claimed · 已领取 +${outcome.sparks} SPARKS`;
    } else if (outcome.reason === 'already') {
      text = 'Already claimed this season · 本赛季已领取';
    } else {
      text = `Reach ${outcome.tier} points first · 请先达到 ${outcome.tier} 分`;
    }
    this.status.textContent = text;
  }

  private restoreFocus(): void {
    const tier = this.focusTier;
    if (tier === null) return;
    this.focusTier = null;
    const buttons = Array.from(this.list.querySelectorAll<HTMLButtonElement>('button.season-claim'));
    const target =
      buttons.find((b) => !b.disabled && Number(b.dataset.seasonTier) === tier) ??
      buttons.find((b) => !b.disabled) ??
      this.closeBtn;
    try {
      target.focus({ preventScroll: true });
    } catch {
      /* Focus is a nicety only. */
    }
  }
}

function tierElement(tier: SeasonTierView): HTMLLIElement {
  const li = document.createElement('li');
  li.className = `season-tier${tier.claimed ? ' is-claimed' : ''}${tier.claimable ? ' is-claimable' : ''}${
    tier.reached ? ' is-reached' : ' is-locked'
  }`;
  li.dataset.tier = String(tier.points);

  const body = document.createElement('span');
  body.className = 'season-tier__body';

  const label = document.createElement('span');
  label.className = 'season-tier__label';
  label.append(
    span('season-tier__points-en', `${tier.points} pts`),
    span('season-tier__points-zh', `${tier.points} 分`, true),
  );

  const reward = document.createElement('span');
  reward.className = 'season-tier__reward';
  reward.append(
    span('season-tier__reward-en', `+${tier.sparks} SPARKS`),
    span('season-tier__reward-zh', `+${tier.sparks} 火花`, true),
  );

  body.append(label, reward);

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `season-claim${tier.claimable ? ' is-claim' : ''}`;
  btn.dataset.seasonTier = String(tier.points);
  btn.disabled = !tier.claimable;
  let en: string;
  let zh: string;
  if (tier.claimed) {
    en = 'Claimed';
    zh = '已领取';
    btn.setAttribute('aria-label', `${tier.points} points tier claimed · ${tier.points} 分档位已领取`);
  } else if (tier.claimable) {
    en = 'Claim';
    zh = '领取';
    btn.setAttribute('aria-label', `Claim ${tier.points} points tier · 领取 ${tier.points} 分档位`);
  } else {
    en = 'Locked';
    zh = '未达成';
    btn.setAttribute('aria-label', `Reach ${tier.points} points to claim · 达到 ${tier.points} 分可领取`);
  }
  btn.append(span('season-claim__en', en), span('season-claim__zh', zh, true));

  li.append(body, btn);
  return li;
}
