/**
 * DAILY HUB screen: three calm hub rows (free box, SPARKS streak, daily
 * challenge) plus the three daily quests section. Each row has one code-drawn
 * icon and one button. No timers, no pulses, no red dots and no countdown
 * clock. The date is plain text ("Today"). Every label is in English and
 * simplified Chinese.
 */

import {
  DAILY_REWARD,
  STREAK_BONUS_START_DAY,
  dailyHubView,
  mondayWeekKey,
  streakSaveLine,
  type DailyClaimOutcome,
  type DailyHubClaimId,
  type DailyHubState,
  type DailyHubView,
} from '../game/daily';
import { getSkin } from '../game/skins';
import type { DailyChallengeCardView } from '../game/dailyChallenge';
import {
  QUEST_IDS,
  isQuestId,
  peekQuestView,
  type QuestHubView,
  type QuestId,
  type QuestRowView,
} from '../game/quests';
import { formatString, t } from '../game/strings';
import { announce as announceLive } from './a11y';
import {
  peekWeeklyGoal,
  weeklyGoalWeekKey,
  type WeeklyGoalClaimOutcome,
  type WeeklyGoalId,
  type WeeklyGoalRowView,
  type WeeklyGoalView,
} from '../game/weeklyGoal';
import {
  isWeeklyMissionId,
  peekWeeklyMissions,
  weeklyMissionWeekKey,
  type WeeklyMissionClaimOutcome,
  type WeeklyMissionId,
  type WeeklyMissionRowView,
  type WeeklyMissionsView,
} from '../game/weeklyMissions';
import { dailyFlagSvg, dailyIconSvg, questIconSvg, questSparkSvg } from './dailyArt';

export interface DailyUIHandlers {
  onClaim: (id: DailyHubClaimId) => void;
  onQuestClaim?: (id: QuestId) => void;
  onWeeklyClaim?: () => void;
  onWeeklyMissionClaim?: (id: WeeklyMissionId) => void;
  onGo: () => void;
  onBack: () => void;
  /** DAILY CHALLENGE RUN card: start or retry one fixed seeded try. */
  onDailyChallengeStart?: () => void;
}

interface RowButton {
  action: 'claim' | 'go';
  en: string;
  zh: string;
  ariaEn: string;
  ariaZh: string;
  disabled: boolean;
  claim: boolean;
}

interface RowModel {
  id: DailyHubClaimId;
  title: string;
  zhTitle: string;
  rule: string;
  zhRule: string;
  note?: string;
  zhNote?: string;
  streakSave?: { en: string; zh: string };
  streakDay?: number;
  done: boolean;
  ready: boolean;
  flag: boolean;
  button: RowButton;
}

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`NEON DODGE: missing element #${id}`);
  return el as T;
}

function pickLang(en: string, zh: string): string {
  return getTriesLang() === 'zh' ? zh : en;
}

function claimedButton(en: string, zh: string, ariaEn: string, ariaZh: string): RowButton {
  return { action: 'claim', en, zh, ariaEn, ariaZh, disabled: true, claim: false };
}

function claimButton(en: string, zh: string, ariaEn: string, ariaZh: string, enabled: boolean): RowButton {
  return { action: 'claim', en, zh, ariaEn, ariaZh, disabled: !enabled, claim: enabled };
}

function buildRows(view: DailyHubView, weekKey: string, hubForSave: DailyHubState): RowModel[] {
  const rows: RowModel[] = [];

  // 1. Daily free box.
  const fb = view.freeBox;
  const fbClaimed = fb.claimed;
  const fbSkin = fb.skinId ? getSkin(fb.skinId).name : '';
  const fbSkinZh = fb.skinId ? t(`skin.${fb.skinId}.name`, 'zh') : '';
  const fbCrateZh = t(`crate.${fb.crate}.name`, 'zh');
  const fbCrateZhLabel = fbCrateZh.endsWith('宝箱') ? fbCrateZh : `${fbCrateZh}宝箱`;
  let fbRule = `Open 1 free skin from the ${fb.crateName} crate.`;
  let fbRuleZh = `免费开 1 个${fbCrateZhLabel}，每天 1 次。`;
  if (fbClaimed) {
    if (fb.refund > 0) {
      fbRule = `Duplicate ${fbSkin}: +${fb.refund} SPARKS.`;
      fbRuleZh = `重复 ${fbSkinZh || fbSkin}，返还 ${fb.refund} 火花。`;
    } else {
      fbRule = `Claimed: ${fbSkin} joined your collection.`;
      fbRuleZh = `已领取：${fbSkinZh || fbSkin} 已加入收藏。`;
    }
  }
  rows.push({
    id: 'free_box',
    title: 'Free Box',
    zhTitle: '免费宝箱',
    rule: fbRule,
    zhRule: fbRuleZh,
    done: fbClaimed,
    ready: !fbClaimed,
    flag: !fbClaimed,
    button: fbClaimed
      ? claimedButton('Claimed', '已领取', 'Free box claimed today', '今日免费宝箱已领取')
      : claimButton('Claim', '领取', 'Claim daily free box', '领取每日免费宝箱', true),
  });

  // 2. Daily SPARKS streak. Days 1..7 keep the existing row copy. Bonus loop
  // days 8..14 use the bonus claim copy and the claimed-today line.
  const sp = view.sparks;
  const dayWord = sp.streak === 1 ? 'day' : 'days';
  const bonusDay = sp.day >= STREAK_BONUS_START_DAY;
  const bonusClaimEn = formatString(t('daily.claimSparks', 'en'), { n: sp.amount });
  const bonusClaimZh = formatString(t('daily.claimSparks', 'zh'), { n: sp.amount });
  rows.push({
    id: 'sparks',
    title: 'Daily SPARKS',
    zhTitle: '每日火花',
    rule: sp.claimed
      ? bonusDay
        ? `Streak ${sp.streak} ${dayWord}. +${sp.amount} SPARKS. ${t('daily.todayClaimed', 'en')}`
        : `Streak ${sp.streak} ${dayWord}. Today: +${sp.amount} SPARKS claimed.`
      : `Streak ${sp.streak} ${dayWord}. Today pays +${sp.amount} SPARKS.`,
    zhRule: sp.claimed
      ? bonusDay
        ? `连续 ${sp.streak} 天，+${sp.amount} 火花。${t('daily.todayClaimed', 'zh')}`
        : `连续 ${sp.streak} 天，今日已领 +${sp.amount} 火花。`
      : `连续 ${sp.streak} 天，今日可领 +${sp.amount} 火花。`,
    streakSave: streakSaveLine(hubForSave, weekKey),
    streakDay: sp.day,
    done: sp.claimed,
    ready: !sp.claimed,
    flag: false,
    button: sp.claimed
      ? claimedButton(t('daily.claimed', 'en'), t('daily.claimed', 'zh'), 'Daily SPARKS claimed today', '今日火花已领取')
      : bonusDay
        ? claimButton(bonusClaimEn, bonusClaimZh, bonusClaimEn, bonusClaimZh, true)
        : claimButton(
            'Claim',
            '领取',
            formatString(t('vo.claim', 'en'), { n: sp.amount }),
            formatString(t('vo.claim', 'zh'), { n: sp.amount }),
            true,
          ),
  });

  // 3. Daily challenge.
  const ch = view.challenge;
  let chRule: string;
  let chRuleZh: string;
  let chButton: RowButton;
  if (ch.claimed) {
    chRule = `Cleared today. +${DAILY_REWARD.challenge} SPARKS claimed.`;
    chRuleZh = `今日已通关，已领 ${DAILY_REWARD.challenge} 火花。`;
    chButton = claimedButton('Claimed', '已领取', 'Daily Challenge claimed', '每日挑战已领取');
  } else if (ch.cleared) {
    chRule = `Cleared today. Claim +${DAILY_REWARD.challenge} SPARKS.`;
    chRuleZh = `今日已通关，可领 ${DAILY_REWARD.challenge} 火花。`;
    chButton = claimButton(
      'Claim',
      '领取',
      `${formatString(t('vo.claim', 'en'), { n: DAILY_REWARD.challenge })} · Daily Challenge`,
      `每日挑战 · ${formatString(t('vo.claim', 'zh'), { n: DAILY_REWARD.challenge })}`,
      true,
    );
  } else {
    chRule = `Clear any 1 campaign level · +${DAILY_REWARD.challenge} SPARKS, once a day.`;
    chRuleZh = `通关任意 1 个战役关卡 · +${DAILY_REWARD.challenge} 火花，每天 1 次。`;
    chButton = {
      action: 'go',
      en: 'GO',
      zh: '开始',
      ariaEn: 'Go to Daily Challenge',
      ariaZh: '开始每日挑战',
      disabled: false,
      claim: true,
    };
  }
  rows.push({
    id: 'challenge',
    title: 'Daily Challenge',
    zhTitle: '每日挑战',
    rule: chRule,
    zhRule: chRuleZh,
    done: ch.claimed,
    ready: !ch.claimed,
    flag: false,
    button: chButton,
  });

  return rows;
}

function isWeeklyGoalView(
  view: DailyChallengeCardView | WeeklyGoalView | undefined,
): view is WeeklyGoalView {
  return !!view && Array.isArray((view as WeeklyGoalView).rows);
}

export class DailyUI {
  private readonly handlers: DailyUIHandlers;
  private readonly abort = new AbortController();
  private readonly list: HTMLElement;
  private readonly status: HTMLElement;
  private readonly closeBtn: HTMLButtonElement;
  /** Row whose claim button was just tapped, so focus lands on the next useful button. */
  private focusRow: DailyHubClaimId | '' = '';
  /** Daily quest whose claim button was just tapped. */
  private focusQuest: QuestId | '' = '';
  /** Weekly goal claim button whose tap should hand focus to the next useful button. */
  private focusWeekly = false;
  /** Weekly mission whose claim button was just tapped. */
  private focusMission: WeeklyMissionId | '' = '';

  constructor(handlers: DailyUIHandlers) {
    this.handlers = handlers;
    this.list = byId('daily-list');
    this.status = byId('daily-status');
    this.closeBtn = byId<HTMLButtonElement>('btn-daily-close');
    const { signal } = this.abort;

    for (const id of ['btn-daily-back', 'btn-daily-close']) {
      const btn = byId<HTMLButtonElement>(id);
      btn.addEventListener(
        'click',
        (e) => {
          e.preventDefault();
          btn.blur();
          this.focusRow = '';
          this.focusQuest = '';
          this.focusWeekly = false;
          this.focusMission = '';
          this.handlers.onBack();
        },
        { signal },
      );
    }

    this.list.addEventListener(
      'click',
      (e) => {
        const target = e.target as HTMLElement | null;
        const dcBtn =
          target && typeof target.closest === 'function'
            ? target.closest<HTMLButtonElement>('button.dc-start')
            : null;
        if (dcBtn) {
          if (dcBtn.disabled) return;
          e.preventDefault();
          dcBtn.blur();
          this.focusRow = '';
          this.focusQuest = '';
          this.focusWeekly = false;
          this.focusMission = '';
          this.handlers.onDailyChallengeStart?.();
          return;
        }
        const missionBtn =
          target && typeof target.closest === 'function'
            ? target.closest<HTMLButtonElement>('button.wmission-claim')
            : null;
        if (missionBtn) {
          if (missionBtn.disabled) return;
          e.preventDefault();
          const mid = missionBtn.dataset.missionId;
          if (!isWeeklyMissionId(mid)) return;
          missionBtn.blur();
          this.focusRow = '';
          this.focusQuest = '';
          this.focusWeekly = false;
          this.focusMission = mid;
          this.handlers.onWeeklyMissionClaim?.(mid);
          return;
        }
        const weeklyBtn =
          target && typeof target.closest === 'function'
            ? target.closest<HTMLButtonElement>('button.wgoal-claim')
            : null;
        if (weeklyBtn) {
          if (weeklyBtn.disabled) return;
          e.preventDefault();
          weeklyBtn.blur();
          this.focusRow = '';
          this.focusQuest = '';
          this.focusWeekly = true;
          this.focusMission = '';
          this.handlers.onWeeklyClaim?.();
          return;
        }
        const questBtn =
          target && typeof target.closest === 'function'
            ? target.closest<HTMLButtonElement>('button.dq-claim')
            : null;
        if (questBtn) {
          if (questBtn.disabled) return;
          e.preventDefault();
          const qid = questBtn.dataset.questId;
          if (!isQuestId(qid)) return;
          questBtn.blur();
          this.focusRow = '';
          this.focusQuest = qid;
          this.focusWeekly = false;
          this.focusMission = '';
          this.handlers.onQuestClaim?.(qid);
          return;
        }
        const btn =
          target && typeof target.closest === 'function'
            ? target.closest<HTMLButtonElement>('button.daily-btn')
            : null;
        if (!btn || btn.disabled) return;
        e.preventDefault();
        const action = btn.dataset.dailyAction;
        const id = btn.dataset.dailyId as DailyHubClaimId | undefined;
        if (!id) return;
        btn.blur();
        if (action === 'go') {
          this.focusRow = '';
          this.focusQuest = '';
          this.focusWeekly = false;
          this.focusMission = '';
          this.handlers.onGo();
          return;
        }
        this.focusRow = id;
        this.focusQuest = '';
        this.focusWeekly = false;
        this.focusMission = '';
        this.handlers.onClaim(id);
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
    this.focusRow = '';
    this.focusQuest = '';
    this.focusWeekly = false;
    this.focusMission = '';
  }

  /**
   * Render every row from the current hub state, today's UTC+8 hub date, the
   * local-day daily quests and the weekly personal goal. The weekly card sits
   * under the daily challenge row and above the daily quests card; the future
   * 7-day login card can be inserted before it so the weekly goal sits second.
   */
  render(
    hub: DailyHubState,
    today: string,
    weekKey: string = mondayWeekKey(today),
    quests?: QuestHubView,
    dailyChallengeOrWeekly?: DailyChallengeCardView | WeeklyGoalView,
    weekly?: WeeklyGoalView,
    offline = false,
    missions?: WeeklyMissionsView,
  ): DailyHubView {
    const view = dailyHubView(hub, today);
    const questView = quests ?? peekQuestView(today);
    const legacyWeekly = isWeeklyGoalView(dailyChallengeOrWeekly) ? dailyChallengeOrWeekly : undefined;
    const dcView =
      dailyChallengeOrWeekly && !isWeeklyGoalView(dailyChallengeOrWeekly)
        ? dailyChallengeOrWeekly
        : undefined;
    const weeklyView = weekly ?? legacyWeekly ?? peekWeeklyGoal(weeklyGoalWeekKey());
    const missionView = missions ?? peekWeeklyMissions(weeklyMissionWeekKey());
    const frag = document.createDocumentFragment();
    for (const row of buildRows(view, weekKey, hub)) {
      frag.appendChild(rowElement(row));
      // Daily Challenge Run is the third card (after Free Box and Daily SPARKS).
      if (row.id === 'sparks' && dcView) frag.appendChild(dailyChallengeCardElement(dcView));
      if (row.id === 'challenge') {
        // Card order: hub rows -> [7-day login card slot] -> weekly goal -> weekly missions -> daily quests.
        frag.appendChild(weeklyGoalSectionElement(weeklyView));
        frag.appendChild(weeklyMissionsSectionElement(missionView));
        frag.appendChild(questSectionElement(questView, offline));
      }
    }
    this.list.replaceChildren(frag);
    if (offline) {
      // Quest rewards wait for a connection; buttons stay visible but disabled.
      this.list.querySelectorAll<HTMLButtonElement>('button.dq-claim, button#btn-weekly-goal-claim, button.wmission-claim').forEach((btn) => {
        btn.disabled = true;
        btn.setAttribute('aria-disabled', 'true');
      });
    }
    this.restoreFocus();
    return view;
  }

  /** Screen-reader announcement after one claim attempt. */
  announce(outcome: DailyClaimOutcome): void {
    const lang = getTriesLang();
    const zh = lang === 'zh';
    let text: string;
    if (outcome.ok) {
      if (outcome.id === 'free_box' && outcome.freeBox) {
        const fb = outcome.freeBox;
        const skinZh = t(`skin.${fb.skinId}.name`, 'zh');
        text = fb.duplicate
          ? zh
            ? `免费宝箱重复，返还 ${fb.refund} 火花`
            : `Free box: duplicate ${fb.skinName}, +${fb.refund} SPARKS`
          : zh
            ? `免费宝箱：${skinZh || fb.skinName} 已加入收藏`
            : `Free box: ${fb.skinName} joined your collection`;
      } else if (outcome.id === 'sparks') {
        text = zh
          ? `已领取 +${outcome.sparks} 火花，连续第 ${outcome.streak ?? 1} 天`
          : `+${outcome.sparks} SPARKS claimed, streak day ${outcome.streak ?? 1}`;
      } else {
        text = zh ? `已领取 +${outcome.sparks} 火花` : `+${outcome.sparks} SPARKS claimed`;
      }
    } else if (outcome.reason === 'already') {
      text = zh ? '今日已领取' : 'Already claimed today';
    } else {
      text = zh ? '请先完成任务' : 'Finish the task first';
    }
    this.status.textContent = text;
    if (outcome.ok && (outcome.id === 'sparks' || outcome.id === 'challenge')) {
      const n = Math.max(0, Math.floor(outcome.sparks));
      announceLive(formatString(t('vo.claimedSparks', lang), { n }).trim());
    } else {
      announceLive(text);
    }
  }

  /** Screen-reader announcement after one weekly goal claim attempt. */
  announceWeeklyGoal(outcome: WeeklyGoalClaimOutcome): void {
    const zh = getTriesLang() === 'zh';
    let text = '';
    if (outcome.ok) {
      text = zh ? `每周目标：已领取 +${outcome.reward} 火花` : `Weekly goals: +${outcome.reward} SPARKS claimed`;
    } else if (outcome.reason === 'already') {
      text = zh ? '每周目标已领取' : 'Weekly goals already claimed';
    } else if (outcome.reason === 'not_ready') {
      text = zh ? '请先完成全部 3 项每周目标' : 'Finish all 3 weekly goals first';
    }
    if (text) {
      this.status.textContent = text;
      announceLive(text);
    }
  }

  /** Screen-reader announcement after one weekly mission claim attempt. */
  announceWeeklyMission(outcome: WeeklyMissionClaimOutcome): void {
    const zh = getTriesLang() === 'zh';
    let text = '';
    if (outcome.ok) {
      text = zh ? `每周任务：已领取 +${outcome.reward} 火花` : `Weekly mission: +${outcome.reward} SPARKS claimed`;
    } else if (outcome.reason === 'already') {
      text = zh ? '每周任务已领取' : 'Weekly mission already claimed';
    } else if (outcome.reason === 'not_ready') {
      text = zh ? '请先完成每周任务' : 'Finish the weekly mission first';
    }
    if (text) {
      this.status.textContent = text;
      announceLive(text);
    }
  }

  private restoreFocus(): void {
    const row = this.focusRow;
    const quest = this.focusQuest;
    const weekly = this.focusWeekly;
    const mission = this.focusMission;
    if (!row && !quest && !weekly && !mission) return;
    this.focusRow = '';
    this.focusQuest = '';
    this.focusWeekly = false;
    this.focusMission = '';
    const buttons = Array.from(
      this.list.querySelectorAll<HTMLButtonElement>('button.daily-btn, button.dq-claim, button.wgoal-claim, button.wmission-claim'),
    );
    let target: HTMLButtonElement | undefined;
    if (row) target = buttons.find((b) => !b.disabled && b.dataset.dailyId === row);
    if (!target && quest) target = buttons.find((b) => !b.disabled && b.dataset.questId === quest);
    if (!target && mission) target = buttons.find((b) => !b.disabled && b.dataset.missionId === mission);
    if (!target && weekly) target = buttons.find((b) => !b.disabled && b.classList.contains('wgoal-claim'));
    if (!target && row) {
      const rowEl = this.list.querySelector<HTMLElement>(`[data-row="${row}"]`);
      if (rowEl) {
        rowEl.focus({ preventScroll: true });
        return;
      }
    }
    if (!target) target = buttons.find((b) => !b.disabled) ?? this.closeBtn;
    try {
      target.focus({ preventScroll: true });
    } catch {
      /* Focus is a nicety only. */
    }
  }
}

function getTriesLang(): 'en' | 'zh' {
  try {
    return window.localStorage.getItem('nd.lang') === 'zh' ? 'zh' : 'en';
  } catch {
    return 'en';
  }
}

/** Plain-text Daily Challenge Run card: title, note, two stats and one button. */
function dailyChallengeCardElement(view: DailyChallengeCardView): HTMLLIElement {
  const titleEn = t('dc.title', 'en');
  const titleZh = t('dc.title', 'zh');
  const noteEn = t('dc.note', 'en');
  const noteZh = t('dc.note', 'zh');
  const bestEn = formatString(t('dc.best', 'en'), { n: view.best });
  const bestZh = formatString(t('dc.best', 'zh'), { n: view.best });
  const triesEn = formatString(t('dc.tries', 'en'), { n: view.triesLeft });
  const triesZh = formatString(t('dc.tries', 'zh'), { n: view.triesLeft });
  const playEn = view.done ? t('dc.done', 'en') : t('dc.play', 'en');
  const playZh = view.done ? t('dc.done', 'zh') : t('dc.play', 'zh');

  const li = document.createElement('li');
  li.id = 'daily-challenge-run';
  li.className = `dc-card${view.done ? ' is-done' : ' is-ready'}`;
  li.dataset.dcDate = view.dateKey;
  li.dataset.dcBest = String(view.best);
  li.dataset.dcTries = String(view.triesLeft);
  li.dataset.dcState = view.done ? 'done' : 'ready';
  const dcLang = getTriesLang();
  li.setAttribute(
    'aria-label',
    dcLang === 'zh'
      ? `${titleZh} · ${bestZh} · ${triesZh}`
      : `${titleEn} · ${bestEn} · ${triesEn}`,
  );

  const head = document.createElement('div');
  head.className = 'dc-card__head';
  const title = document.createElement('h3');
  title.className = 'dc-card__title';
  const titleEnEl = document.createElement('span');
  titleEnEl.className = 'dc-card__title-en dc-en i18n-en';
  titleEnEl.textContent = titleEn;
  const titleZhEl = document.createElement('span');
  titleZhEl.className = 'dc-card__title-zh dc-zh';
  titleZhEl.lang = 'zh-CN';
  titleZhEl.textContent = titleZh;
  title.append(titleEnEl, titleZhEl);
  const note = document.createElement('p');
  note.className = 'dc-card__note';
  const noteEnEl = document.createElement('span');
  noteEnEl.className = 'dc-en i18n-en';
  noteEnEl.textContent = noteEn;
  const noteZhEl = document.createElement('span');
  noteZhEl.className = 'dc-zh';
  noteZhEl.lang = 'zh-CN';
  noteZhEl.textContent = noteZh;
  note.append(noteEnEl, noteZhEl);
  head.append(title, note);

  const stats = document.createElement('div');
  stats.className = 'dc-card__stats';
  const best = document.createElement('p');
  best.className = 'dc-card__stat dc-card__best';
  const bestEnEl = document.createElement('span');
  bestEnEl.className = 'dc-en i18n-en';
  bestEnEl.textContent = bestEn;
  const bestZhEl = document.createElement('span');
  bestZhEl.className = 'dc-zh';
  bestZhEl.lang = 'zh-CN';
  bestZhEl.textContent = bestZh;
  best.append(bestEnEl, bestZhEl);
  const tries = document.createElement('p');
  tries.className = 'dc-card__stat dc-card__tries';
  const triesEnEl = document.createElement('span');
  triesEnEl.className = 'dc-en i18n-en';
  triesEnEl.textContent = triesEn;
  const triesZhEl = document.createElement('span');
  triesZhEl.className = 'dc-zh';
  triesZhEl.lang = 'zh-CN';
  triesZhEl.textContent = triesZh;
  tries.append(triesEnEl, triesZhEl);
  stats.append(best, tries);

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'dc-start';
  btn.dataset.dailyChallengeStart = '1';
  btn.disabled = view.done;
  if (view.done) btn.setAttribute('aria-disabled', 'true');
  btn.setAttribute('aria-label', formatString(t('vo.triesLeft', getTriesLang()), { n: view.triesLeft }));
  const btnEn = document.createElement('span');
  btnEn.className = 'dc-start__en dc-en i18n-en';
  btnEn.textContent = playEn;
  const btnZh = document.createElement('span');
  btnZh.className = 'dc-start__zh dc-zh';
  btnZh.lang = 'zh-CN';
  btnZh.textContent = playZh;
  btn.append(btnEn, btnZh);

  li.append(head, stats, btn);
  return li;
}

const QUEST_KEYS: Record<QuestId, { title: string; note: string }> = {
  run: { title: 'quest.q1', note: 'quest.q1.note' },
  dodge: { title: 'quest.q2', note: 'quest.q2.note' },
  level: { title: 'quest.q3', note: 'quest.q3.note' },
};

function questRowElement(row: QuestRowView, offline = false): HTMLLIElement {
  const keys = QUEST_KEYS[row.id];
  const titleEn = t(keys.title, 'en');
  const titleZh = t(keys.title, 'zh');
  const noteEn = t(keys.note, 'en');
  const noteZh = t(keys.note, 'zh');
  const claimEn = t('quest.claim', 'en');
  const claimZh = t('quest.claim', 'zh');
  const claimedEn = t('quest.claimed', 'en');
  const claimedZh = t('quest.claimed', 'zh');

  const li = document.createElement('li');
  li.className = 'dq-row';
  li.id = `daily-quest-${row.id}`;
  li.dataset.quest = row.id;
  li.dataset.state = row.state;
  const questLang = getTriesLang();
  li.setAttribute(
    'aria-label',
    questLang === 'zh'
      ? `${titleZh} · ${row.progress}/${row.goal} · +${row.reward} 火花`
      : `${titleEn} · ${row.progress}/${row.goal} · +${row.reward} SPARKS`,
  );

  const icon = document.createElement('span');
  icon.className = 'dq-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.innerHTML = questIconSvg(row.id);

  const body = document.createElement('div');
  body.className = 'dq-body';

  const title = document.createElement('div');
  title.className = 'dq-title';
  const titleEnEl = document.createElement('span');
  titleEnEl.className = 'dq-title__en';
  titleEnEl.textContent = titleEn;
  const titleZhEl = document.createElement('span');
  titleZhEl.className = 'dq-title__zh';
  titleZhEl.lang = 'zh-CN';
  titleZhEl.textContent = titleZh;
  title.append(titleEnEl, titleZhEl);

  const goal = document.createElement('div');
  goal.className = 'dq-goal';
  const goalText = document.createElement('span');
  goalText.className = 'dq-goal__text';
  const goalEn = document.createElement('span');
  goalEn.className = 'dq-goal__en';
  goalEn.textContent = noteEn;
  const goalZh = document.createElement('span');
  goalZh.className = 'dq-goal__zh';
  goalZh.lang = 'zh-CN';
  goalZh.textContent = noteZh;
  goalText.append(goalEn, goalZh);
  const prog = document.createElement('span');
  prog.className = 'dq-prog';
  prog.textContent = row.progressLabel;
  if (row.state === 'locked' || row.state === 'claimed') prog.hidden = true;
  goal.append(goalText, prog);

  const bar = document.createElement('div');
  bar.className = 'dq-bar';
  bar.setAttribute('role', 'progressbar');
  bar.setAttribute('aria-valuemin', '0');
  bar.setAttribute('aria-valuemax', String(row.goal));
  bar.setAttribute('aria-valuenow', String(row.progress));
  const fill = document.createElement('i');
  fill.style.width = `${Math.max(0, Math.min(1, row.goal > 0 ? row.progress / row.goal : 0)) * 100}%`;
  bar.appendChild(fill);

  body.append(title, goal, bar);

  const right = document.createElement('div');
  right.className = 'dq-right';
  const reward = document.createElement('span');
  reward.className = 'dq-reward';
  reward.innerHTML = questSparkSvg();
  const count = document.createElement('span');
  count.className = 'dq-reward__count';
  count.textContent = String(row.reward);
  reward.appendChild(count);
  right.appendChild(reward);

  if (row.state === 'claimable') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dq-claim';
    btn.dataset.questId = row.id;
    btn.disabled = offline;
    if (offline) {
      btn.setAttribute('aria-disabled', 'true');
      btn.classList.add('is-offline');
    }
    btn.setAttribute('aria-label', getTriesLang() === 'zh' ? `${claimZh}${titleZh}` : `${claimEn} ${titleEn}`);
    const en = document.createElement('span');
    en.className = 'dq-claim__en';
    en.textContent = claimEn;
    const zh = document.createElement('span');
    zh.className = 'dq-claim__zh';
    zh.lang = 'zh-CN';
    zh.textContent = claimZh;
    btn.append(en, zh);
    right.appendChild(btn);
  } else if (row.state === 'claimed') {
    const claimed = document.createElement('span');
    claimed.className = 'dq-claimed';
    const en = document.createElement('span');
    en.className = 'dq-claimed__en';
    en.textContent = claimedEn;
    const zh = document.createElement('span');
    zh.className = 'dq-claimed__zh';
    zh.lang = 'zh-CN';
    zh.textContent = claimedZh;
    claimed.append(en, zh);
    right.appendChild(claimed);
  }

  li.append(icon, body, right);
  return li;
}

function questStreakElement(streak: QuestHubView['streak']): HTMLDivElement | null {
  if (!streak || streak.best <= 0) return null;
  const row = document.createElement('div');
  row.id = 'daily-quest-streak';
  row.className = 'dq-streak';
  row.dataset.qDays = String(streak.days);
  row.dataset.qBest = String(streak.best);
  row.dataset.streak = String(streak.current);
  const currentEn = t('quest.streak', 'en').replace('{n}', String(streak.current));
  const currentZh = t('quest.streak', 'zh').replace('{n}', String(streak.current));
  const ariaParts =
    getTriesLang() === 'zh'
      ? [
          `${t('quest.done', 'zh')} ${streak.days}`,
          t('quest.best', 'zh').replace('{n}', String(streak.best)),
          ...(streak.current >= 2 ? [currentZh] : []),
        ]
      : [
          `${t('quest.done', 'en')} ${streak.days}`,
          t('quest.best', 'en').replace('{n}', String(streak.best)),
          ...(streak.current >= 2 ? [currentEn] : []),
        ];
  row.setAttribute('aria-label', ariaParts.join(' · '));

  const addPair = (className: string, enText: string, zhText: string) => {
    const wrap = document.createElement('span');
    wrap.className = className;
    const en = document.createElement('span');
    en.className = `${className}-en`;
    en.textContent = enText;
    const zh = document.createElement('span');
    zh.className = `${className}-zh`;
    zh.lang = 'zh-CN';
    zh.textContent = zhText;
    wrap.append(en, zh);
    row.appendChild(wrap);
  };

  addPair('dq-streak__done', `${t('quest.done', 'en')} ${streak.days}`, `${t('quest.done', 'zh')} ${streak.days}`);
  addPair(
    'dq-streak__best',
    t('quest.best', 'en').replace('{n}', String(streak.best)),
    t('quest.best', 'zh').replace('{n}', String(streak.best)),
  );
  if (streak.current >= 2) {
    addPair(
      'dq-streak__current',
      t('quest.streak', 'en').replace('{n}', String(streak.current)),
      t('quest.streak', 'zh').replace('{n}', String(streak.current)),
    );
  }
  return row;
}

function questSectionElement(view: QuestHubView, offline = false): HTMLLIElement {
  const section = document.createElement('li');
  section.className = 'daily-quests';
  section.id = 'daily-quests';
  section.dataset.day = view.day;

  const head = document.createElement('div');
  head.className = 'daily-quests__head';
  const title = document.createElement('div');
  title.className = `daily-quests__title${view.allDone ? ' is-done' : ''}`;
  title.id = 'daily-quests-title';
  const titleKey = view.allDone ? 'quest.alldone' : 'quest.title';
  const en = document.createElement('span');
  en.className = 'daily-quests__title-en';
  en.textContent = t(titleKey, 'en');
  const zh = document.createElement('span');
  zh.className = 'daily-quests__title-zh';
  zh.lang = 'zh-CN';
  zh.textContent = t(titleKey, 'zh');
  title.append(en, zh);
  head.appendChild(title);

  const offlineNote = document.createElement('p');
  offlineNote.id = 'daily-quest-offline-note';
  offlineNote.className = 'offline-note daily-quest-offline-note';
  offlineNote.hidden = !offline;
  const offlineEn = document.createElement('span');
  offlineEn.className = 'i18n-en';
  offlineEn.textContent = t('offline.quest', 'en');
  const offlineZh = document.createElement('span');
  offlineZh.lang = 'zh-CN';
  offlineZh.textContent = t('offline.quest', 'zh');
  offlineNote.append(offlineEn, offlineZh);

  const list = document.createElement('ul');
  list.className = 'daily-quests__list';
  list.setAttribute('aria-label', t('quest.title', getTriesLang()));
  for (const id of QUEST_IDS) {
    const row = view.rows.find((item) => item.id === id);
    if (row) list.appendChild(questRowElement(row, offline));
  }

  section.append(head, offlineNote, list);
  const streakRow = questStreakElement(view.streak);
  if (streakRow) section.appendChild(streakRow);
  return section;
}

const WGOAL_ROW_KEYS: Record<WeeklyGoalId, string> = {
  runs: 'wgoal.runs',
  boss: 'wgoal.boss',
  qdays: 'wgoal.qdays',
};

const WMISSION_ROW_KEYS: Record<WeeklyMissionId, string> = {
  clear5: 'wmission.clear5',
  star15: 'wmission.star15',
  dc3: 'wmission.dc3',
};

function appendBilingual(parent: HTMLElement, enText: string, zhText: string): void {
  const en = document.createElement('span');
  en.className = 'i18n-en';
  en.textContent = enText;
  const zh = document.createElement('span');
  zh.lang = 'zh-CN';
  zh.textContent = zhText;
  parent.append(en, zh);
}

function bilingualSpan(className: string, enText: string, zhText: string): HTMLSpanElement {
  const el = document.createElement('span');
  el.className = className;
  appendBilingual(el, enText, zhText);
  return el;
}

function weeklyGoalRowElement(row: WeeklyGoalRowView): HTMLDivElement {
  const key = WGOAL_ROW_KEYS[row.id];
  const labelEn = t(key, 'en');
  const labelZh = t(key, 'zh');
  const el = document.createElement('div');
  el.className = `wgoal-row${row.done ? ' is-done' : ''}`;
  el.id = `weekly-goal-${row.id}`;
  el.dataset.goal = row.id;
  el.dataset.state = row.done ? 'done' : 'progress';
  el.dataset.progress = String(row.progress);
  el.dataset.goalTarget = String(row.goal);
  el.setAttribute('role', 'listitem');
  el.setAttribute('aria-label', `${pickLang(labelEn, labelZh)} · ${row.progressLabel}`);

  const label = bilingualSpan('wgoal-row__label', labelEn, labelZh);
  const progress = document.createElement('span');
  progress.className = 'wgoal-row__progress';
  progress.textContent = row.progressLabel;
  const mark = document.createElement('span');
  mark.className = 'wgoal-row__mark';
  mark.setAttribute('aria-hidden', 'true');
  mark.textContent = '✓';
  mark.hidden = !row.done;
  el.append(label, progress, mark);
  return el;
}

function weeklyGoalSectionElement(view: WeeklyGoalView): HTMLLIElement {
  const titleEn = t('wgoal.title', 'en');
  const titleZh = t('wgoal.title', 'zh');
  const card = document.createElement('li');
  card.id = 'weekly-goal';
  card.className = 'wgoal-card';
  card.dataset.week = view.week;
  card.dataset.state = view.claimed
    ? 'claimed'
    : view.claimable
      ? 'claimable'
      : view.complete
        ? 'done'
        : 'progress';
  card.dataset.complete = view.complete ? 'true' : 'false';
  card.dataset.claimed = view.claimed ? 'true' : 'false';
  card.dataset.clockBack = view.clockBack ? 'true' : 'false';
  const wgTitle = pickLang(titleEn, titleZh);
  card.setAttribute('aria-label', `${wgTitle} · ${view.week}`);

  const head = document.createElement('div');
  head.className = 'wgoal-head';
  const title = bilingualSpan('wgoal-title', titleEn, titleZh);
  title.id = 'weekly-goal-title';
  const meta = document.createElement('div');
  meta.className = 'wgoal-meta';
  meta.appendChild(bilingualSpan('wgoal-week', t('wgoal.week', 'en'), t('wgoal.week', 'zh')));
  const done = bilingualSpan('wgoal-done', t('wgoal.done', 'en'), t('wgoal.done', 'zh'));
  done.id = 'weekly-goal-done';
  done.hidden = !view.complete;
  meta.appendChild(done);
  head.append(title, meta);

  const goals = document.createElement('div');
  goals.className = 'wgoal-goals';
  goals.setAttribute('role', 'list');
  goals.setAttribute('aria-label', wgTitle);
  for (const row of view.rows) goals.appendChild(weeklyGoalRowElement(row));

  const claim = document.createElement('button');
  claim.type = 'button';
  claim.id = 'btn-weekly-goal-claim';
  claim.className = 'wgoal-claim';
  claim.dataset.week = view.week;
  claim.dataset.state = view.claimed ? 'claimed' : view.claimable ? 'claimable' : 'locked';
  claim.disabled = !view.claimable;
  const labelKey = view.claimed ? 'wgoal.claimed' : 'wgoal.claim';
  const claimEn = t(labelKey, 'en');
  const claimZh = t(labelKey, 'zh');
  claim.setAttribute('aria-label', pickLang(claimEn, claimZh));
  appendBilingual(claim, claimEn, claimZh);

  card.append(head, goals, claim);
  return card;
}

function weeklyMissionRowElement(row: WeeklyMissionRowView, week: string): HTMLDivElement {
  const key = WMISSION_ROW_KEYS[row.id];
  const labelEn = t(key, 'en');
  const labelZh = t(key, 'zh');
  const el = document.createElement('div');
  el.className = `wmission-row${row.done ? ' is-done' : ''}${row.claimed ? ' is-claimed' : ''}`;
  el.id = `weekly-mission-${row.id}`;
  el.dataset.mission = row.id;
  el.dataset.state = row.claimed ? 'claimed' : row.done ? 'done' : 'progress';
  el.dataset.progress = String(row.progress);
  el.dataset.target = String(row.target);
  el.setAttribute('role', 'listitem');
  el.setAttribute('aria-label', `${pickLang(labelEn, labelZh)} · ${row.progressLabel}`);

  const top = document.createElement('div');
  top.className = 'wmission-row__top';
  const label = bilingualSpan('wmission-row__label', labelEn, labelZh);
  const progress = document.createElement('span');
  progress.className = 'wmission-row__progress';
  progress.textContent = row.progressLabel;
  top.append(label, progress);

  const button = document.createElement('button');
  button.type = 'button';
  button.id = `btn-wmission-${row.id}`;
  button.className = 'wmission-claim';
  button.dataset.missionId = row.id;
  button.dataset.week = week;
  button.dataset.state = row.claimed ? 'claimed' : row.claimable ? 'claimable' : 'locked';
  button.disabled = !row.claimable;
  if (button.disabled) button.setAttribute('aria-disabled', 'true');
  const labelKey = row.claimed ? 'wmission.claimed' : 'wmission.claim';
  const claimEn = t(labelKey, 'en');
  const claimZh = t(labelKey, 'zh');
  button.setAttribute('aria-label', pickLang(claimEn, claimZh));
  appendBilingual(button, claimEn, claimZh);
  el.append(top, button);
  return el;
}

function weeklyMissionsSectionElement(view: WeeklyMissionsView): HTMLLIElement {
  const titleEn = t('wmission.title', 'en');
  const titleZh = t('wmission.title', 'zh');
  const card = document.createElement('li');
  card.id = 'weekly-missions';
  card.className = 'wmission-card';
  card.dataset.week = view.week;
  card.dataset.state = view.allClaimed ? 'claimed' : view.rows.some((row) => row.claimable) ? 'claimable' : 'progress';
  card.dataset.clockBack = view.clockBack ? 'true' : 'false';
  const wmTitle = pickLang(titleEn, titleZh);
  card.setAttribute('aria-label', `${wmTitle} · ${view.week}`);

  const head = document.createElement('div');
  head.className = 'wmission-head';
  const title = bilingualSpan('wmission-title', titleEn, titleZh);
  title.id = 'weekly-missions-title';
  head.append(title);

  const list = document.createElement('div');
  list.className = 'wmission-list';
  list.setAttribute('role', 'list');
  list.setAttribute('aria-label', wmTitle);
  for (const row of view.rows) list.appendChild(weeklyMissionRowElement(row, view.week));

  card.append(head, list);
  return card;
}

function rowElement(row: RowModel): HTMLLIElement {
  const li = document.createElement('li');
  let rowSave: HTMLElement | null = null;
  li.className = `daily-row daily-row--${row.id}${row.done ? ' is-done' : ''}${row.ready ? ' is-ready' : ''}`;
  li.dataset.row = row.id;
  if (row.streakDay !== undefined) li.dataset.streakDay = String(row.streakDay);
  li.setAttribute('tabindex', '-1');

  const icon = document.createElement('span');
  icon.className = 'daily-row__icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.innerHTML = dailyIconSvg(row.id) + (row.flag ? dailyFlagSvg() : '');

  const body = document.createElement('div');
  body.className = 'daily-row__body';

  const title = document.createElement('span');
  title.className = 'daily-row__title';
  const titleEn = document.createElement('span');
  titleEn.className = 'daily-row__en';
  titleEn.textContent = row.title;
  const titleZh = document.createElement('span');
  titleZh.className = 'daily-row__zh';
  titleZh.lang = 'zh-CN';
  titleZh.textContent = row.zhTitle;
  title.append(titleEn, titleZh);

  const rule = document.createElement('span');
  rule.className = 'daily-row__rule';
  rule.textContent = row.rule;

  const ruleZh = document.createElement('span');
  ruleZh.className = 'daily-row__rule-zh';
  ruleZh.lang = 'zh-CN';
  ruleZh.textContent = row.zhRule;

  body.append(title, rule, ruleZh);
  if (row.note && row.zhNote) {
    const note = document.createElement('span');
    note.className = 'daily-row__note';
    note.textContent = row.note;
    const noteZh = document.createElement('span');
    noteZh.className = 'daily-row__note-zh';
    noteZh.lang = 'zh-CN';
    noteZh.textContent = row.zhNote;
    body.append(note, noteZh);
  }
  if (row.streakSave) {
    const save = document.createElement('span');
    save.className = 'daily-row__streak-save';
    const saveEn = document.createElement('span');
    saveEn.className = 'daily-row__streak-save-en';
    saveEn.textContent = row.streakSave.en;
    const saveZh = document.createElement('span');
    saveZh.className = 'daily-row__streak-save-zh';
    saveZh.lang = 'zh-CN';
    saveZh.textContent = row.streakSave.zh;
    save.append(saveEn, saveZh);
    li.classList.add('daily-row--has-save');
    li.append(save);
    rowSave = save;
  }

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `daily-btn${row.button.claim && !row.button.disabled ? ' is-claim' : ''}`;
  btn.dataset.dailyAction = row.button.action;
  btn.dataset.dailyId = row.id;
  btn.disabled = row.button.disabled;
  if (row.button.disabled) btn.setAttribute('aria-disabled', 'true');
  btn.setAttribute('aria-label', pickLang(row.button.ariaEn, row.button.ariaZh));
  const en = document.createElement('span');
  en.className = 'daily-btn__en';
  en.textContent = row.button.en;
  const zh = document.createElement('span');
  zh.className = 'daily-btn__zh';
  zh.lang = 'zh-CN';
  zh.textContent = row.button.zh;
  btn.append(en, zh);

  li.append(icon, body, btn);
  if (rowSave) li.append(rowSave);
  return li;
}
