/**
 * SEASON TRACK screen: season title, day/status line, points bar with six fixed
 * tier marks, true next-tier line, six one-tap claim rows and season best.
 * Calm static layout: no popup, no notification, no countdown timer, no motion.
 * Every label is shown in English and simplified Chinese and wraps at 200% text.
 * Grace claims for the ended season use a separate static list.
 */

import {
  SEASON_LENGTH_DAYS,
  type SeasonState,
  type SeasonTierView,
  type SeasonView,
  seasonDefInfo,
  seasonInfo,
  seasonView,
} from '../game/season';
import {
  SEASON_MISSION_COPY,
  seasonMissionView,
  type SeasonMissionClaimOutcome,
  type SeasonMissionsState,
  type SeasonMissionsView,
} from '../game/seasonMissions';
import {
  readSeasonArchive,
  readSeasonClaimsMap,
  readSeasonHistory,
  type SeasonArchiveMap,
  type SeasonClaimsMap,
  type SeasonHistory,
} from '../game/seasonHistory';
import { getLang } from '../i18n';

export interface SeasonUIHandlers {
  onClaim: (tierPoints: number, seasonId?: number) => void;
  onBack: () => void;
  onClaimMission?: (seasonId?: number) => void;
}

export interface SeasonClaimOutcome {
  ok: boolean;
  tier: number;
  sparks: number;
  seasonId?: number;
  reason?: 'already' | 'not_ready' | 'invalid' | 'closed' | 'expired';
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

function seasonTitleEn(view: SeasonView): string {
  return `Season ${view.info.id} · ${view.info.titleEn}`;
}

function seasonTitleZh(view: SeasonView): string {
  return `第 ${view.info.id} 赛季 · ${view.info.titleZh}`;
}

function dayLineEn(view: SeasonView): string {
  const { info } = view;
  if (info.phase === 'upcoming') {
    return `Starts ${info.startDate} (UTC+8) · ${SEASON_LENGTH_DAYS} days`;
  }
  if (view.ended || view.closed) {
    return `Season ended on ${info.endDate} (UTC+8)`;
  }
  const left = `${info.daysLeft} ${info.daysLeft === 1 ? 'day' : 'days'} left`;
  return `Day ${info.day} of ${info.lengthDays} · Ends ${info.endDate} (UTC+8) · ${left}`;
}

function dayLineZh(view: SeasonView): string {
  const { info } = view;
  if (info.phase === 'upcoming') {
    return `开始日期 ${info.startDate}（UTC+8）· 共 ${SEASON_LENGTH_DAYS} 天`;
  }
  if (view.ended || view.closed) {
    return `赛季已于 ${info.endDate} 结束（UTC+8）`;
  }
  return `第 ${info.day} 天 / 共 ${info.lengthDays} 天 · 结束日期 ${info.endDate}（UTC+8）· 剩余 ${info.daysLeft} 天`;
}

function nextLineEn(view: SeasonView): string {
  if (view.ended || view.closed) {
    return view.grace && view.grace.status === 'grace'
      ? 'Season ended. Claim your earned rewards above.'
      : 'The claim window is closed.';
  }
  if (view.info.phase === 'upcoming') return 'Season has not started yet.';
  if (!view.next) return 'All tiers reached this season.';
  return `Next tier: ${view.next.remaining} more points for +${view.next.sparks} SPARKS`;
}

function nextLineZh(view: SeasonView): string {
  if (view.ended || view.closed) {
    return view.grace && view.grace.status === 'grace'
      ? '赛季已结束。请领取已获得的奖励。'
      : '领取时间已结束。';
  }
  if (view.info.phase === 'upcoming') return '赛季尚未开始。';
  if (!view.next) return '本赛季所有档位已达成。';
  return `下一档：还差 ${view.next.remaining} 分，可领 +${view.next.sparks} 火花`;
}

function endedLine(date: string): { en: string; zh: string } {
  return {
    en: `Season ended on ${date}. Claim your earned rewards.`,
    zh: `赛季已于 ${date} 结束。请领取已获得的奖励。`,
  };
}

function graceLine(date: string): { en: string; zh: string } {
  return {
    en: `Unclaimed rewards can be claimed until ${date}.`,
    zh: `未领取的奖励可在 ${date} 前领取。`,
  };
}

const CLOSED_LINE = {
  en: 'The claim window is closed.',
  zh: '领取时间已结束。',
} as const;

function newSeasonLine(titleEn: string, titleZh: string): { en: string; zh: string } {
  return {
    en: `${titleEn} is here. Play to earn season rewards.`,
    zh: `${titleZh} 已开始。游玩即可获得赛季奖励。`,
  };
}

export class SeasonUI {
  private readonly handlers: SeasonUIHandlers;
  private readonly abort = new AbortController();
  private readonly list: HTMLElement;
  private readonly graceList: HTMLElement | null;
  private readonly graceWrap: HTMLElement | null;
  private readonly graceTitleEn: HTMLElement | null;
  private readonly graceTitleZh: HTMLElement | null;
  private readonly status: HTMLElement;
  private readonly closeBtn: HTMLButtonElement;
  private readonly nameEn: HTMLElement;
  private readonly nameZh: HTMLElement;
  private readonly dayEn: HTMLElement;
  private readonly dayZh: HTMLElement;
  private readonly newEn: HTMLElement | null;
  private readonly newZh: HTMLElement | null;
  private readonly endedWrap: HTMLElement | null;
  private readonly endedEn: HTMLElement | null;
  private readonly endedZh: HTMLElement | null;
  private readonly graceEn: HTMLElement | null;
  private readonly graceZh: HTMLElement | null;
  private readonly closedWrap: HTMLElement | null;
  private readonly closedEn: HTMLElement | null;
  private readonly closedZh: HTMLElement | null;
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
  private readonly archiveWrap: HTMLElement | null;
  private readonly archiveList: HTMLElement | null;
  private readonly missionsBadgeEn: HTMLElement;
  private readonly missionsBadgeZh: HTMLElement;
  private readonly missionsDescEn: HTMLElement;
  private readonly missionsDescZh: HTMLElement;
  private readonly missionsList: HTMLElement;
  private readonly missionsGrace: HTMLElement;
  private readonly missionsGraceBadgeEn: HTMLElement;
  private readonly missionsGraceBadgeZh: HTMLElement;
  private readonly missionsGraceDescEn: HTMLElement;
  private readonly missionsGraceDescZh: HTMLElement;
  private readonly missionGraceClaimBtn: HTMLButtonElement;
  private readonly missionGraceClaimEn: HTMLElement;
  private readonly missionGraceClaimZh: HTMLElement;
  private readonly missionsEarned: HTMLElement;
  private readonly missionsEarnedEn: HTMLElement;
  private readonly missionsEarnedZh: HTMLElement;
  private readonly missionsBadgeState: HTMLElement;
  private readonly missionsBadgeStateEn: HTMLElement;
  private readonly missionsBadgeStateZh: HTMLElement;
  private readonly missionClaimBtn: HTMLButtonElement;
  private readonly missionClaimEn: HTMLElement;
  private readonly missionClaimZh: HTMLElement;
  private graceMissionSeasonId: number | null = null;
  /** Tier whose claim button was just tapped, so focus lands on the next useful button. */
  private focusTier: number | null = null;
  private currentSeasonId = 0;

  constructor(handlers: SeasonUIHandlers) {
    this.handlers = handlers;
    this.list = byId('season-list');
    this.graceList = document.getElementById('season-grace-list');
    this.graceWrap = document.getElementById('season-grace');
    this.graceTitleEn = document.getElementById('season-grace-title-en');
    this.graceTitleZh = document.getElementById('season-grace-title-zh');
    this.status = byId('season-status');
    this.closeBtn = byId<HTMLButtonElement>('btn-season-close');
    this.nameEn = byId('season-name-en');
    this.nameZh = byId('season-name-zh');
    this.dayEn = byId('season-day-en');
    this.dayZh = byId('season-day-zh');
    this.newEn = document.getElementById('season-new-en');
    this.newZh = document.getElementById('season-new-zh');
    this.endedWrap = document.getElementById('season-ended');
    this.endedEn = document.getElementById('season-ended-en');
    this.endedZh = document.getElementById('season-ended-zh');
    this.graceEn = document.getElementById('season-grace-line-en');
    this.graceZh = document.getElementById('season-grace-line-zh');
    this.closedWrap = document.getElementById('season-closed');
    this.closedEn = document.getElementById('season-closed-en');
    this.closedZh = document.getElementById('season-closed-zh');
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
    this.archiveWrap = document.getElementById('season-archive');
    this.archiveList = document.getElementById('season-archive-list');
    this.missionsBadgeEn = byId('season-missions-badge-en');
    this.missionsBadgeZh = byId('season-missions-badge-zh');
    this.missionsDescEn = byId('season-missions-desc-en');
    this.missionsDescZh = byId('season-missions-desc-zh');
    this.missionsList = byId('season-missions-list');
    this.missionsGrace = byId('season-missions-grace');
    this.missionsGraceBadgeEn = byId('season-missions-grace-badge-en');
    this.missionsGraceBadgeZh = byId('season-missions-grace-badge-zh');
    this.missionsGraceDescEn = byId('season-missions-grace-desc-en');
    this.missionsGraceDescZh = byId('season-missions-grace-desc-zh');
    this.missionGraceClaimBtn = byId<HTMLButtonElement>('btn-season-mission-grace-claim');
    this.missionGraceClaimEn = byId('season-mission-grace-claim-en');
    this.missionGraceClaimZh = byId('season-mission-grace-claim-zh');
    this.missionsEarned = byId('season-missions-earned');
    this.missionsEarnedEn = byId('season-missions-earned-en');
    this.missionsEarnedZh = byId('season-missions-earned-zh');
    this.missionsBadgeState = byId('season-missions-badge-state');
    this.missionsBadgeStateEn = byId('season-missions-badge-state-en');
    this.missionsBadgeStateZh = byId('season-missions-badge-state-zh');
    this.missionClaimBtn = byId<HTMLButtonElement>('btn-season-mission-claim');
    this.missionClaimEn = byId('season-mission-claim-en');
    this.missionClaimZh = byId('season-mission-claim-zh');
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

    const onListClick = (e: Event): void => {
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
      const seasonId = Number(btn.dataset.seasonId);
      if (Number.isFinite(seasonId) && seasonId > 0 && seasonId !== this.currentSeasonId) {
        this.handlers.onClaim(tier, seasonId);
      } else {
        this.handlers.onClaim(tier);
      }
    };
    this.list.addEventListener('click', onListClick, { signal });
    this.graceList?.addEventListener('click', onListClick, { signal });
    this.missionClaimBtn.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        if (this.missionClaimBtn.disabled) return;
        this.missionClaimBtn.blur();
        this.handlers.onClaimMission?.();
      },
      { signal },
    );
    this.missionGraceClaimBtn.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        if (this.missionGraceClaimBtn.disabled) return;
        this.missionGraceClaimBtn.blur();
        if (this.graceMissionSeasonId !== null) this.handlers.onClaimMission?.(this.graceMissionSeasonId);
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
    claims: SeasonClaimsMap = readSeasonClaimsMap(),
    archive: SeasonArchiveMap = readSeasonArchive(),
    missions?: SeasonMissionsView,
  ): SeasonView {
    const view = seasonView(state, nowMs, claims);
    const { info } = view;
    this.currentSeasonId = info.id;
    this.renderHistory(history);
    this.renderArchive(archive, nowMs);
    this.renderMissions(missions ?? fallbackMissionView(state, nowMs));

    this.nameEn.textContent = seasonTitleEn(view);
    this.nameZh.textContent = seasonTitleZh(view);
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

    const activeNew = view.info.phase === 'active' && !view.closed;
    if (this.newEn && this.newZh) {
      const line = newSeasonLine(info.titleEn, info.titleZh);
      this.newEn.textContent = activeNew ? line.en : '';
      this.newZh.textContent = activeNew ? line.zh : '';
    }

    const previousGrace = view.grace;
    const graceOpen = Boolean(previousGrace && previousGrace.status === 'grace');
    const endedInfo = view.ended ? view.info : previousGrace && graceOpen ? previousGrace.info : null;
    const closedNow = view.closed || Boolean(previousGrace && previousGrace.status === 'closed');
    if (this.endedWrap) {
      this.endedWrap.hidden = !endedInfo || closedNow;
      if (this.endedEn && this.endedZh && endedInfo) {
        const copy = endedLine(endedInfo.endDate);
        this.endedEn.textContent = copy.en;
        this.endedZh.textContent = copy.zh;
      }
    }
    const graceDate =
      closedNow || !graceOpen && !view.ended
        ? ''
        : view.ended
          ? info.graceEndDate
          : previousGrace && graceOpen
            ? previousGrace.info.graceEndDate
            : '';
    if (this.graceEn && this.graceZh) {
      const copy = graceDate ? graceLine(graceDate) : { en: '', zh: '' };
      this.graceEn.textContent = copy.en;
      this.graceZh.textContent = copy.zh;
    }
    if (this.closedWrap) this.closedWrap.hidden = !closedNow;
    if (this.closedEn && this.closedZh) {
      this.closedEn.textContent = closedNow ? CLOSED_LINE.en : '';
      this.closedZh.textContent = closedNow ? CLOSED_LINE.zh : '';
    }

    const frag = document.createDocumentFragment();
    for (const tier of view.tiers) frag.appendChild(tierElement(tier, info.id, false));
    this.list.replaceChildren(frag);

    if (this.graceWrap && this.graceList) {
      const showGraceRows = Boolean(previousGrace && previousGrace.status === 'grace' && !view.ended);
      this.graceWrap.hidden = !showGraceRows;
      this.graceList.replaceChildren();
      if (showGraceRows && previousGrace) {
        if (this.graceTitleEn) {
          this.graceTitleEn.textContent = `Season ${previousGrace.seasonId} · ${previousGrace.info.titleEn}`;
        }
        if (this.graceTitleZh) {
          this.graceTitleZh.textContent = `第 ${previousGrace.seasonId} 赛季 · ${previousGrace.info.titleZh}`;
        }
        const gfrag = document.createDocumentFragment();
        for (const tier of previousGrace.tiers) {
          if (!tier.reached && !tier.claimed) continue;
          gfrag.appendChild(tierElement(tier, previousGrace.seasonId, true));
        }
        this.graceList.replaceChildren(gfrag);
      }
    }

    this.restoreFocus();
    return view;
  }

  /** Static read-only finished-season rows, newest first; hidden when empty. */
  private renderArchive(archive: SeasonArchiveMap, nowMs: number): void {
    if (!this.archiveWrap || !this.archiveList) return;
    const entries = Object.values(archive)
      .filter((entry) => entry && Number.isFinite(entry.id) && entry.id > 0)
      .sort((a, b) => b.id - a.id);
    if (entries.length === 0) {
      this.archiveList.replaceChildren();
      this.archiveWrap.hidden = true;
      return;
    }
    const frag = document.createDocumentFragment();
    for (const entry of entries) {
      const def = seasonDefInfo(entry.id, nowMs);
      const titleEn =
        typeof entry.titleEn === 'string' && entry.titleEn.trim() !== ''
          ? entry.titleEn
          : def?.titleEn ?? `Season ${entry.id}`;
      const titleZh =
        typeof entry.titleZh === 'string' && entry.titleZh.trim() !== ''
          ? entry.titleZh
          : def?.titleZh ?? `第 ${entry.id} 赛季`;
      const earned = Boolean(entry.badgeEarned ?? entry.badge);
      const li = document.createElement('li');
      li.className = 'season-archive__row';
      li.dataset.seasonId = String(entry.id);
      li.append(
        span('season-archive__en', `Season ${entry.id}: ${titleEn} · ${earned ? 'Badge earned' : 'No badge'}`),
        span('season-archive__zh', `第 ${entry.id} 赛季：${titleZh} · ${earned ? '已获得徽章' : '未获得徽章'}`, true),
      );
      frag.appendChild(li);
    }
    this.archiveList.replaceChildren(frag);
    this.archiveWrap.hidden = false;
  }

  /** Static seasonal mission card: four rows, badge art, one claim button, no motion. */
  private renderMissions(view: SeasonMissionsView): void {
    this.missionsBadgeEn.textContent = view.badge.nameEn;
    this.missionsBadgeZh.textContent = view.badge.nameZh;
    this.missionsDescEn.textContent = view.badge.descEn;
    this.missionsDescZh.textContent = view.badge.descZh;
    const missionsSection = document.getElementById('season-missions');
    if (missionsSection) missionsSection.setAttribute('aria-label', view.screenReaderLabel);
    this.missionsBadgeEn.parentElement?.setAttribute('aria-label', view.badgeAriaLabel);
    const frag = document.createDocumentFragment();
    for (const row of view.rows) {
      const li = document.createElement('li');
      li.className = `season-mission-row${row.done ? ' is-done' : ''}`;
      li.dataset.mission = row.id;
      li.dataset.done = String(row.done);
      li.setAttribute('aria-label', row.ariaLabel);
      const label = document.createElement('span');
      label.className = 'season-mission-row__label';
      label.append(
        span('season-mission-row__label-en', row.labelEn),
        span('season-mission-row__label-zh', row.labelZh, true),
      );
      const progress = document.createElement('span');
      progress.className = 'season-mission-row__progress';
      progress.append(span('season-mission-row__progress-text', row.progressLabel));
      if (row.done) {
        progress.append(
          span('season-mission-row__done-en', SEASON_MISSION_COPY.en.completed),
          span('season-mission-row__done-zh', SEASON_MISSION_COPY.zh.completed, true),
        );
      }
      li.append(label, progress);
      frag.appendChild(li);
    }
    this.missionsList.replaceChildren(frag);

    if (view.earnedBadges.length > 0) {
      const namesEn = view.earnedBadges.map((entry) => entry.nameEn).join(' · ');
      const namesZh = view.earnedBadges.map((entry) => entry.nameZh).join(' · ');
      this.missionsEarned.hidden = false;
      this.missionsEarnedEn.textContent = `${SEASON_MISSION_COPY.en.earned}: ${namesEn}`;
      this.missionsEarnedZh.textContent = `${SEASON_MISSION_COPY.zh.earned}：${namesZh}`;
    } else {
      this.missionsEarned.hidden = true;
      this.missionsEarnedEn.textContent = '';
      this.missionsEarnedZh.textContent = '';
    }

    if (view.pendingGrace) {
      this.missionsGrace.hidden = false;
      this.missionsGraceBadgeEn.textContent = view.pendingGrace.badge.nameEn;
      this.missionsGraceBadgeZh.textContent = view.pendingGrace.badge.nameZh;
      this.missionsGraceDescEn.textContent = view.pendingGrace.badge.descEn;
      this.missionsGraceDescZh.textContent = view.pendingGrace.badge.descZh;
      const graceBtn = this.missionGraceClaimBtn;
      graceBtn.hidden = false;
      graceBtn.disabled = !view.pendingGrace.canClaim;
      graceBtn.dataset.seasonId = String(view.pendingGrace.seasonId);
      graceBtn.dataset.state = view.pendingGrace.canClaim ? 'claimable' : 'progress';
      this.missionGraceClaimEn.textContent = SEASON_MISSION_COPY.en.claim;
      this.missionGraceClaimZh.textContent = SEASON_MISSION_COPY.zh.claim;
      graceBtn.setAttribute('aria-label', view.pendingGrace.ariaLabel);
      this.graceMissionSeasonId = view.pendingGrace.seasonId;
    } else {
      this.missionsGrace.hidden = true;
      this.missionsGraceBadgeEn.textContent = '';
      this.missionsGraceBadgeZh.textContent = '';
      this.missionsGraceDescEn.textContent = '';
      this.missionsGraceDescZh.textContent = '';
      const graceBtn = this.missionGraceClaimBtn;
      graceBtn.hidden = true;
      graceBtn.disabled = true;
      graceBtn.dataset.state = 'progress';
      this.missionGraceClaimEn.textContent = '';
      this.missionGraceClaimZh.textContent = '';
      this.graceMissionSeasonId = null;
    }

    const btn = this.missionClaimBtn;
    const lang = getLang();
    btn.disabled = !view.canClaim;
    btn.dataset.state = view.earned ? 'earned' : view.canClaim ? 'claimable' : 'progress';
    if (view.earned) {
      btn.hidden = true;
      this.missionsBadgeState.hidden = false;
      this.missionsBadgeStateEn.textContent = SEASON_MISSION_COPY.en.earned;
      this.missionsBadgeStateZh.textContent = SEASON_MISSION_COPY.zh.earned;
      this.missionsBadgeState.setAttribute('aria-label', view.badgeAriaLabel);
      btn.setAttribute('aria-label', SEASON_MISSION_COPY[lang].earned);
    } else {
      btn.hidden = false;
      this.missionsBadgeState.hidden = true;
      this.missionsBadgeStateEn.textContent = '';
      this.missionsBadgeStateZh.textContent = '';
      this.missionClaimEn.textContent = SEASON_MISSION_COPY.en.claim;
      this.missionClaimZh.textContent = SEASON_MISSION_COPY.zh.claim;
      btn.setAttribute('aria-label', SEASON_MISSION_COPY[lang].claim);
    }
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

  /** Screen-reader live-region line after one badge claim attempt. No SPARKS copy. */
  announceMission(outcome: SeasonMissionClaimOutcome): void {
    const zh = getLang() === 'zh';
    let text: string;
    if (outcome.ok) {
      text = zh ? SEASON_MISSION_COPY.zh.earned : SEASON_MISSION_COPY.en.earned;
    } else if (outcome.reason === 'already') {
      text = zh ? SEASON_MISSION_COPY.zh.earned : 'Badge already earned';
    } else if (outcome.reason === 'closed') {
      text = zh ? '赛季已结束' : 'Season has ended';
    } else if (outcome.reason === 'not_ready') {
      text = zh ? '请先完成全部 4 个任务' : 'Finish all 4 missions first';
    } else {
      text = zh ? '赛季任务不可用' : 'Season mission unavailable';
    }
    this.status.textContent = text;
  }

  /** Screen-reader live-region line after one claim attempt. */
  announce(outcome: SeasonClaimOutcome): void {
    const zh = getLang() === 'zh';
    let text: string;
    if (outcome.ok) {
      text = zh ? `已领取 +${outcome.sparks} 火花` : `+${outcome.sparks} SPARKS claimed`;
    } else if (outcome.reason === 'already') {
      text = zh ? '本赛季已领取' : 'Already claimed this season';
    } else if (outcome.reason === 'closed' || outcome.reason === 'expired') {
      text = zh ? '领取时间已结束。' : 'The claim window is closed.';
    } else {
      text = zh ? `请先达到 ${outcome.tier} 分` : `Reach ${outcome.tier} points first`;
    }
    this.status.textContent = text;
  }

  private restoreFocus(): void {
    const tier = this.focusTier;
    if (tier === null) return;
    this.focusTier = null;
    const containers = [this.list, this.graceList].filter((el): el is HTMLElement => Boolean(el));
    const buttons = containers.flatMap((el) =>
      Array.from(el.querySelectorAll<HTMLButtonElement>('button.season-claim')),
    );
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

function fallbackMissionView(state: SeasonState, nowMs: number): SeasonMissionsView {
  const info = seasonInfo(nowMs);
  const seasonId = state.id > 0 ? state.id : info.id;
  const missions: SeasonMissionsState = {
    seasonId,
    claimed: [],
    badge: false,
    progress: { sparks: 0, clears: 0, stars: 0, tier6: 0 },
    sparksBase: 0,
    earnedBadges: [],
    pendingGrace: null,
  };
  return seasonMissionView(
    missions,
    { sparksEarned: 0, seasonPoints: state.id === seasonId ? state.points : 0 },
    nowMs,
  );
}

function tierElement(tier: SeasonTierView, seasonId: number, grace: boolean): HTMLLIElement {
  const li = document.createElement('li');
  li.className = `season-tier${tier.claimed ? ' is-claimed' : ''}${tier.claimable ? ' is-claimable' : ''}${
    tier.reached ? ' is-reached' : ' is-locked'
  }${grace ? ' season-tier--grace' : ''}`;
  li.dataset.tier = String(tier.points);
  li.dataset.seasonId = String(seasonId);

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
  btn.dataset.seasonId = String(seasonId);
  btn.disabled = !tier.claimable;
  let en: string;
  let zhText: string;
  let aria: string;
  const isZh = getLang() === 'zh';
  if (tier.claimed) {
    en = 'Claimed';
    zhText = '已领取';
    aria = isZh ? `${tier.points} 分档位已领取` : `${tier.points} points tier claimed`;
  } else if (tier.claimable) {
    en = 'Claim';
    zhText = '领取';
    aria = isZh ? `领取 ${tier.points} 分档位` : `Claim ${tier.points} points tier`;
  } else {
    en = 'Locked';
    zhText = '未达成';
    aria = isZh ? `达到 ${tier.points} 分可领取` : `Reach ${tier.points} points to claim`;
  }
  btn.setAttribute('aria-label', aria);
  btn.append(span('season-claim__en', en), span('season-claim__zh', zhText, true));

  li.append(body, btn);
  return li;
}
