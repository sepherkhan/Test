/**
 * Badges wall UI: four calm groups of badge tiles, a count, and a detail popup.
 * Every tile shows the badge name and its plain rule in English and simplified Chinese,
 * also when locked. Countable badges show a progress bar. Nothing flashes or animates,
 * so the wall is Reduce Motion friendly by construction.
 */

import {
  BADGES,
  BADGE_GROUPS,
  badgeProgress,
  badgeRuleMet,
  getBadge,
  type BadgeDef,
  type BadgeGroup,
  type BadgeId,
  type BadgeRecord,
} from '../game/badges';
import type { CampaignState } from '../game/campaignSave';
import type { SaveState } from '../game/save';
import { getLang } from '../i18n';
import { groupIconSvg, iconSvgForBadge } from './badgeArt';

/** UI chrome text in English and simplified Chinese. */
export const BADGES_TEXT = {
  earned: 'EARNED',
  earnedZh: '已获得',
  locked: 'LOCKED',
  lockedZh: '未获得',
  closeDetail: 'Close badge details',
  closeDetailZh: '关闭徽章详情',
  closeWall: 'Close badges',
  closeWallZh: '关闭徽章墙',
  back: 'BACK',
  backZh: '返回',
  progress: 'PROGRESS',
  progressZh: '进度',
  claim: 'CLAIM',
  claimZh: '领取',
  ready: 'READY TO CLAIM',
  readyZh: '可领取',
  claimed: 'CLAIMED',
  claimedZh: '已领取',
} as const;

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`NEON DODGE: missing element #${id}`);
  return el as T;
}

/** One-language claim state label for a claim badge tile and its detail button. */
function claimLabel(lang: 'en' | 'zh', earned: boolean, claimable: boolean, reward: number): string {
  if (earned) return lang === 'zh' ? BADGES_TEXT.claimedZh : BADGES_TEXT.claimed;
  if (claimable) {
    return lang === 'zh'
      ? `${BADGES_TEXT.claimZh} +${reward} 火花`
      : `${BADGES_TEXT.claim} +${reward} SPARKS`;
  }
  return lang === 'zh' ? BADGES_TEXT.lockedZh : BADGES_TEXT.locked;
}

function progressText(def: BadgeDef, value: number, target: number, label?: string): string {
  if (label) return label;
  const unit =
    def.id === 'streak_3' || def.id === 'streak_7' || def.id === 'streak_30' || def.id === 'ach_streak_30' || def.id === 'ach_daily_1' || def.id === 'ach_daily_7' || def.id === 'ach_daily_30'
      ? ' days'
      : def.id === 'ach_inf_300'
        ? ' s'
        : '';
  return `${value} / ${target}${unit}`;
}

export class BadgesUI {
  private readonly abort = new AbortController();
  private readonly count: HTMLElement;
  private readonly scroll: HTMLElement;
  private readonly detail: HTMLElement;
  private readonly detailIcon: HTMLElement;
  private readonly detailGroup: HTMLElement;
  private readonly detailName: HTMLElement;
  private readonly detailNameZh: HTMLElement;
  private readonly detailRule: HTMLElement;
  private readonly detailRuleZh: HTMLElement;
  private readonly detailProgress: HTMLElement;
  private readonly detailFill: HTMLElement;
  private readonly detailProgressText: HTMLElement;
  private readonly detailProgressLabel: HTMLElement;
  private readonly detailState: HTMLElement;
  private readonly btnDetailClose: HTMLButtonElement;
  private readonly detailClaim: HTMLButtonElement | null;
  private readonly onClaim: ((id: BadgeId) => void) | null;
  private detailId: BadgeId | null = null;
  private earnedMap = new Map<string, BadgeRecord>();
  private lastFocus: HTMLElement | null = null;
  private lastSave: SaveState | null = null;
  private lastCampaign: CampaignState | null = null;

  constructor(onBack: () => void, onClaim?: (id: BadgeId) => void) {
    this.count = byId('badges-count');
    this.scroll = byId('badges-scroll');
    this.detail = byId('badge-detail');
    this.detailIcon = byId('badge-detail-icon');
    this.detailGroup = byId('badge-detail-group');
    this.detailName = byId('badge-detail-name');
    this.detailNameZh = byId('badge-detail-name-zh');
    this.detailRule = byId('badge-detail-rule');
    this.detailRuleZh = byId('badge-detail-rule-zh');
    this.detailProgress = byId('badge-detail-progress');
    this.detailFill = byId('badge-detail-fill');
    this.detailProgressText = byId('badge-detail-progress-text');
    this.detailProgressLabel = byId('badge-detail-progress-label');
    this.detailState = byId('badge-detail-state');
    this.btnDetailClose = byId<HTMLButtonElement>('btn-badge-detail-close');
    this.detailClaim = document.getElementById('btn-badge-claim') as HTMLButtonElement | null;
    this.onClaim = onClaim ?? null;
    const { signal } = this.abort;

    for (const id of ['btn-badges-back', 'btn-badges-close']) {
      const btn = byId<HTMLButtonElement>(id);
      btn.addEventListener(
        'click',
        (e) => {
          e.preventDefault();
          btn.blur();
          this.closeDetail();
          onBack();
        },
        { signal },
      );
    }

    this.scroll.addEventListener(
      'click',
      (e) => {
        const target = e.target as HTMLElement | null;
        const tile = target && typeof target.closest === 'function' ? target.closest<HTMLElement>('.badge-tile') : null;
        if (!tile || !this.scroll.contains(tile)) return;
        const id = tile.dataset.badge;
        if (id && getBadge(id)) this.openDetail(id as BadgeId, tile);
      },
      { signal },
    );

    this.btnDetailClose.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        this.closeDetail();
      },
      { signal },
    );
    // Tapping the dim backdrop (not the card) closes the popup.
    this.detail.addEventListener(
      'click',
      (e) => {
        if (e.target === this.detail) this.closeDetail();
      },
      { signal },
    );
    // A claim happens only on this explicit button tap, never when the tile opens.
    this.detailClaim?.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        if (this.detailId && this.onClaim) this.onClaim(this.detailId);
      },
      { signal },
    );
  }

  destroy(): void {
    this.abort.abort();
  }

  get detailOpen(): boolean {
    return !this.detail.hidden;
  }

  /** Close the detail popup. Returns true when a popup was open. */
  closeDetail(): boolean {
    if (this.detail.hidden) return false;
    this.detail.hidden = true;
    this.detailId = null;
    const back = this.lastFocus;
    this.lastFocus = null;
    if (back && back.isConnected) back.focus();
    return true;
  }

  /** Render the whole wall from the current save and campaign. */
  render(save: SaveState, campaign: CampaignState | null, reopenDetail?: BadgeId): void {
    this.closeDetail();
    this.lastSave = save;
    this.lastCampaign = campaign;
    this.earnedMap = new Map(save.badges.map((record) => [record.id, record]));
    this.count.textContent = `${this.earnedMap.size} / ${BADGES.length}`;
    const frag = document.createDocumentFragment();
    for (const group of BADGE_GROUPS) {
      const defs = BADGES.filter((badge) => badge.group === group.id);
      if (defs.length === 0) continue;
      frag.appendChild(this.renderGroup(group, defs, save, campaign));
    }
    this.scroll.replaceChildren(frag);
    if (reopenDetail) {
      const tile = this.scroll.querySelector<HTMLElement>(`.badge-tile[data-badge="${reopenDetail}"]`);
      if (tile) this.openDetail(reopenDetail, tile);
    }
  }

  private renderGroup(
    group: BadgeGroup,
    defs: readonly BadgeDef[],
    save: SaveState,
    campaign: CampaignState | null,
  ): HTMLElement {
    const section = document.createElement('section');
    section.className = 'badges-group';
    section.dataset.group = group.id;

    const earned = defs.filter((def) => this.earnedMap.has(def.id)).length;
    const head = document.createElement('div');
    head.className = 'badges-group__head';
    const headMain = document.createElement('div');
    headMain.className = 'badges-group__head-main';
    const groupIcon = document.createElement('span');
    groupIcon.className = 'badges-group__icon';
    groupIcon.setAttribute('aria-hidden', 'true');
    groupIcon.innerHTML = groupIconSvg(group.id, group.color);
    const title = document.createElement('h3');
    title.className = 'badges-group__title';
    const en = document.createElement('span');
    en.textContent = group.label;
    const zh = document.createElement('span');
    zh.className = 'badges-group__zh';
    zh.lang = 'zh-CN';
    zh.textContent = group.labelZh;
    title.append(en, zh);
    headMain.append(groupIcon, title);
    const tally = document.createElement('b');
    tally.className = 'badges-group__count';
    tally.textContent = `${earned}/${defs.length}`;
    head.append(headMain, tally);

    const grid = document.createElement('div');
    grid.className = 'badges-grid';
    for (const def of defs) grid.appendChild(this.renderTile(def, save, campaign));

    section.append(head, grid);
    return section;
  }

  private renderTile(def: BadgeDef, save: SaveState, campaign: CampaignState | null): HTMLButtonElement {
    const record = this.earnedMap.get(def.id);
    const earned = Boolean(record);
    const progress = badgeProgress(def.id, save, campaign);
    const claimTap = def.claimTap === true;
    const claimable = claimTap && !earned && badgeRuleMet(def.id, save, campaign);
    const countable = progress !== null && (progress.target > 1 || claimTap);

    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = `badge-tile ${earned ? 'is-earned' : 'is-locked'}${claimTap ? ' badge-tile--claim' : ''}${claimable ? ' is-claimable' : ''}`;
    tile.dataset.badge = def.id;
    tile.dataset.earned = String(earned);
    tile.dataset.claimable = String(claimable);
    tile.setAttribute('aria-haspopup', 'dialog');
    const zh = getLang() === 'zh';
    const stateLabel = earned
      ? (zh ? `${BADGES_TEXT.earnedZh} ${record?.date ?? ''}` : `${BADGES_TEXT.earned} ${record?.date ?? ''}`).trim()
      : claimable
        ? (zh ? BADGES_TEXT.readyZh : BADGES_TEXT.ready)
        : (zh ? BADGES_TEXT.lockedZh : BADGES_TEXT.locked);
    const progressLabel = countable && progress ? ` ${progress.value}/${progress.target}.` : '';
    tile.setAttribute(
      'aria-label',
      zh
        ? `${def.nameZh}。${def.ruleZh}${progressLabel} ${stateLabel}`.trim()
        : `${def.name}. ${def.rule}${progressLabel} ${stateLabel}`.replace(/\s+/g, ' ').trim(),
    );

    const icon = document.createElement('span');
    icon.className = 'badge-tile__icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = iconSvgForBadge(def, earned);

    const name = document.createElement('span');
    name.className = 'badge-tile__name';
    name.textContent = def.name;

    const nameZh = document.createElement('span');
    nameZh.className = 'badge-tile__name-zh';
    nameZh.lang = 'zh-CN';
    nameZh.textContent = def.nameZh;

    const rule = document.createElement('span');
    rule.className = 'badge-tile__rule';
    rule.textContent = def.rule;

    const ruleZh = document.createElement('span');
    ruleZh.className = 'badge-tile__rule-zh';
    ruleZh.lang = 'zh-CN';
    ruleZh.textContent = def.ruleZh;

    tile.append(icon, name, nameZh, rule, ruleZh);

    if (countable && progress) {
      const pct = Math.max(0, Math.min(100, Math.round((progress.value / progress.target) * 100)));
      const bar = document.createElement('span');
      bar.className = 'badge-tile__bar';
      bar.setAttribute('aria-hidden', 'true');
      const fill = document.createElement('i');
      fill.style.width = `${pct}%`;
      bar.appendChild(fill);
      const text = document.createElement('span');
      text.className = 'badge-tile__progress';
      text.textContent = progressText(def, progress.value, progress.target, progress.label);
      tile.append(bar, text);
    }

    if (claimTap) {
      const lang = getLang();
      const claim = document.createElement('span');
      claim.className = 'badge-tile__claim';
      claim.textContent = claimLabel(lang, earned, claimable, def.reward ?? 0);
      tile.append(claim);
    }

    return tile;
  }

  private openDetail(id: BadgeId, tile: HTMLElement): void {
    const def = getBadge(id);
    if (!def) return;
    const save = this.lastSave;
    const campaign = this.lastCampaign;
    if (!save) return;
    const group = BADGE_GROUPS.find((g) => g.id === def.group) ?? BADGE_GROUPS[0];
    const record = this.earnedMap.get(id);
    void group;
    const earned = Boolean(record);
    const claimTap = def.claimTap === true;
    const claimable = claimTap && !earned && badgeRuleMet(def.id, save, campaign);
    this.detailId = id;

    this.detailIcon.innerHTML = iconSvgForBadge(def, earned);
    this.detailIcon.dataset.earned = String(earned);
    const groupEn = document.createElement('span');
    groupEn.className = 'i18n-en';
    groupEn.textContent = group.label;
    const groupZh = document.createElement('span');
    groupZh.lang = 'zh-CN';
    groupZh.textContent = ` · ${group.labelZh}`;
    this.detailGroup.replaceChildren(groupEn, groupZh);
    this.detailName.textContent = def.name;
    this.detailNameZh.textContent = def.nameZh;
    this.detailRule.textContent = def.rule;
    this.detailRuleZh.textContent = def.ruleZh;

    const progress = badgeProgress(id, save, campaign);
    if (progress) {
      const pct = Math.max(0, Math.min(100, Math.round((progress.value / progress.target) * 100)));
      this.detailProgress.hidden = false;
      const progressEn = document.createElement('span');
      progressEn.className = 'i18n-en';
      progressEn.textContent = BADGES_TEXT.progress;
      const progressZh = document.createElement('span');
      progressZh.lang = 'zh-CN';
      progressZh.textContent = ` · ${BADGES_TEXT.progressZh}`;
      this.detailProgressLabel.replaceChildren(progressEn, progressZh);
      this.detailFill.style.width = `${pct}%`;
      this.detailProgressText.textContent = progressText(
        def,
        Math.min(progress.value, progress.target),
        progress.target,
        progress.label,
      );
    } else {
      this.detailProgress.hidden = true;
      this.detailFill.style.width = '0%';
      this.detailProgressText.textContent = '';
    }

    const stateEn = document.createElement('span');
    stateEn.className = 'i18n-en';
    stateEn.textContent = earned
      ? `${BADGES_TEXT.earned} ${record?.date ?? ''}`
      : claimable
        ? BADGES_TEXT.ready
        : BADGES_TEXT.locked;
    const stateZh = document.createElement('span');
    stateZh.lang = 'zh-CN';
    stateZh.textContent = earned
      ? ` · ${BADGES_TEXT.earnedZh}`
      : claimable
        ? ` · ${BADGES_TEXT.readyZh}`
        : ` · ${BADGES_TEXT.lockedZh}`;
    this.detailState.replaceChildren(stateEn, stateZh);
    this.detailState.dataset.state = earned ? 'earned' : claimable ? 'ready' : 'locked';
    if (this.detailClaim) {
      this.detailClaim.hidden = !claimable;
      this.detailClaim.disabled = !claimable;
      this.detailClaim.textContent = claimTap
        ? claimLabel(getLang(), earned, claimable, def.reward ?? 0)
        : '';
    }

    this.lastFocus = tile;
    this.detail.hidden = false;
    this.btnDetailClose.focus();
  }

}
