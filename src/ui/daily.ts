/**
 * DAILY HUB screen: three calm hub rows (free box, SPARKS streak, daily
 * challenge) plus the three daily quests section. Each row has one code-drawn
 * icon and one button. No timers, no pulses, no red dots and no countdown
 * clock. The date is plain text ("Today"). Every label is in English and
 * simplified Chinese.
 */

import {
  DAILY_REWARD,
  dailyHubView,
  mondayWeekKey,
  streakSaveLine,
  type DailyClaimOutcome,
  type DailyHubClaimId,
  type DailyHubState,
  type DailyHubView,
} from '../game/daily';
import { getSkin } from '../game/skins';
import {
  dailyChallengeCardView,
  type DailyChallengeCardView,
} from '../game/dailyChallenge';
import {
  QUEST_IDS,
  isQuestId,
  peekQuestView,
  type QuestHubView,
  type QuestId,
  type QuestRowView,
} from '../game/quests';
import { formatString, t } from '../game/strings';
import { dailyFlagSvg, dailyIconSvg, questIconSvg, questSparkSvg } from './dailyArt';

export interface DailyUIHandlers {
  onClaim: (id: DailyHubClaimId) => void;
  onQuestClaim?: (id: QuestId) => void;
  onGo: () => void;
  onBack: () => void;
  /** DAILY CHALLENGE RUN card: start or retry one fixed seeded try. */
  onDailyChallengeStart?: () => void;
}

interface RowButton {
  action: 'claim' | 'go';
  en: string;
  zh: string;
  aria: string;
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

function claimedButton(en: string, zh: string, aria: string): RowButton {
  return { action: 'claim', en, zh, aria, disabled: true, claim: false };
}

function claimButton(en: string, zh: string, aria: string, enabled: boolean): RowButton {
  return { action: 'claim', en, zh, aria, disabled: !enabled, claim: enabled };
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
  let fbRuleZh = `免费开 1 个 ${fbCrateZhLabel}，每天 1 次。`;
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
    zhTitle: '免费箱',
    rule: fbRule,
    zhRule: fbRuleZh,
    done: fbClaimed,
    ready: !fbClaimed,
    flag: !fbClaimed,
    button: fbClaimed
      ? claimedButton('Claimed', '已领取', 'Free box claimed today · 今日免费箱已领取')
      : claimButton('Claim', '领取', 'Claim daily free box · 领取每日免费箱', true),
  });

  // 2. Daily SPARKS streak.
  const sp = view.sparks;
  const dayWord = sp.streak === 1 ? 'day' : 'days';
  rows.push({
    id: 'sparks',
    title: 'Daily SPARKS',
    zhTitle: '每日火花',
    rule: sp.claimed
      ? `Streak ${sp.streak} ${dayWord}. Today: +${sp.amount} SPARKS claimed.`
      : `Streak ${sp.streak} ${dayWord}. Today pays +${sp.amount} SPARKS.`,
    zhRule: sp.claimed
      ? `连续 ${sp.streak} 天，今日已领 +${sp.amount} 火花。`
      : `连续 ${sp.streak} 天，今日可领 +${sp.amount} 火花。`,
    streakSave: streakSaveLine(hubForSave, weekKey),
    done: sp.claimed,
    ready: !sp.claimed,
    flag: false,
    button: sp.claimed
      ? claimedButton('Claimed', '已领取', 'Daily SPARKS claimed today · 今日火花已领取')
      : claimButton('Claim', '领取', 'Claim Daily SPARKS · 领取每日火花', true),
  });

  // 3. Daily challenge.
  const ch = view.challenge;
  let chRule: string;
  let chRuleZh: string;
  let chButton: RowButton;
  if (ch.claimed) {
    chRule = `Cleared today. +${DAILY_REWARD.challenge} SPARKS claimed.`;
    chRuleZh = `今日已通关，已领 ${DAILY_REWARD.challenge} 火花。`;
    chButton = claimedButton('Claimed', '已领取', 'Daily Challenge claimed · 每日挑战已领取');
  } else if (ch.cleared) {
    chRule = `Cleared today. Claim +${DAILY_REWARD.challenge} SPARKS.`;
    chRuleZh = `今日已通关，可领 ${DAILY_REWARD.challenge} 火花。`;
    chButton = claimButton('Claim', '领取', 'Claim Daily Challenge reward · 领取每日挑战奖励', true);
  } else {
    chRule = `Clear any 1 campaign level · +${DAILY_REWARD.challenge} SPARKS, once a day.`;
    chRuleZh = `通关任意 1 个战役关卡 · +${DAILY_REWARD.challenge} 火花，每天 1 次。`;
    chButton = {
      action: 'go',
      en: 'GO',
      zh: '开始',
      aria: 'Go to Daily Challenge · 开始每日挑战',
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
          this.handlers.onDailyChallengeStart?.();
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
          this.handlers.onGo();
          return;
        }
        this.focusRow = id;
        this.focusQuest = '';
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
  }

  /**
   * Render every row from the current hub state, today's UTC+8 hub date and the
   * local-day daily quests. The quest section sits under the daily challenge row.
   */
  render(
    hub: DailyHubState,
    today: string,
    weekKey: string = mondayWeekKey(today),
    quests?: QuestHubView,
    dailyChallenge?: DailyChallengeCardView,
  ): DailyHubView {
    const view = dailyHubView(hub, today);
    const questView = quests ?? peekQuestView(today);
    const dcView = dailyChallenge ?? dailyChallengeCardView({ dateKey: today, triesUsed: 0, best: 0 });
    const frag = document.createDocumentFragment();
    for (const row of buildRows(view, weekKey, hub)) {
      frag.appendChild(rowElement(row));
      // Daily Challenge Run is the third card (after Free Box and Daily SPARKS).
      if (row.id === 'sparks') frag.appendChild(dailyChallengeCardElement(dcView));
      if (row.id === 'challenge') frag.appendChild(questSectionElement(questView));
    }
    this.list.replaceChildren(frag);
    this.restoreFocus();
    return view;
  }

  /** Screen-reader announcement after one claim attempt. */
  announce(outcome: DailyClaimOutcome): void {
    let text: string;
    if (outcome.ok) {
      if (outcome.id === 'free_box' && outcome.freeBox) {
        const fb = outcome.freeBox;
        const skinZh = t(`skin.${fb.skinId}.name`, 'zh');
        text = fb.duplicate
          ? `Free box: duplicate ${fb.skinName}, +${fb.refund} SPARKS · 免费箱重复，返还 ${fb.refund} 火花`
          : `Free box: ${fb.skinName} joined your collection · 免费箱：${skinZh || fb.skinName} 已加入收藏`;
      } else if (outcome.id === 'sparks') {
        text = `+${outcome.sparks} SPARKS claimed, streak day ${outcome.streak ?? 1} · 已领取 +${outcome.sparks} 火花`;
      } else {
        text = `+${outcome.sparks} SPARKS claimed · 已领取 +${outcome.sparks} 火花`;
      }
    } else if (outcome.reason === 'already') {
      text = 'Already claimed today · 今日已领取';
    } else {
      text = 'Finish the task first · 请先完成任务';
    }
    this.status.textContent = text;
  }

  private restoreFocus(): void {
    const row = this.focusRow;
    const quest = this.focusQuest;
    if (!row && !quest) return;
    this.focusRow = '';
    this.focusQuest = '';
    const buttons = Array.from(
      this.list.querySelectorAll<HTMLButtonElement>('button.daily-btn, button.dq-claim'),
    );
    let target: HTMLButtonElement | undefined;
    if (row) target = buttons.find((b) => !b.disabled && b.dataset.dailyId === row);
    if (!target && quest) target = buttons.find((b) => !b.disabled && b.dataset.questId === quest);
    if (!target) target = buttons.find((b) => !b.disabled) ?? this.closeBtn;
    try {
      target.focus({ preventScroll: true });
    } catch {
      /* Focus is a nicety only. */
    }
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
  li.setAttribute('aria-label', `${titleEn} · ${titleZh} · ${bestEn} · ${triesEn}`);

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
  btn.setAttribute('aria-label', `${titleEn} · ${titleZh}: ${playEn} · ${playZh}`);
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

function questRowElement(row: QuestRowView): HTMLLIElement {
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
  li.setAttribute('aria-label', `${titleEn} · ${titleZh} · ${row.progress}/${row.goal} · +${row.reward} SPARKS · +${row.reward} 火花`);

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
    btn.setAttribute('aria-label', `${claimEn} ${titleEn} · ${claimZh}${titleZh}`);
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
  const ariaParts = [
    `${t('quest.done', 'en')} ${streak.days}`,
    t('quest.best', 'en').replace('{n}', String(streak.best)),
    ...(streak.current >= 2 ? [currentEn] : []),
    `${t('quest.done', 'zh')} ${streak.days}`,
    t('quest.best', 'zh').replace('{n}', String(streak.best)),
    ...(streak.current >= 2 ? [currentZh] : []),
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

function questSectionElement(view: QuestHubView): HTMLLIElement {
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

  const list = document.createElement('ul');
  list.className = 'daily-quests__list';
  list.setAttribute('aria-label', `${t('quest.title', 'en')} · ${t('quest.title', 'zh')}`);
  for (const id of QUEST_IDS) {
    const row = view.rows.find((item) => item.id === id);
    if (row) list.appendChild(questRowElement(row));
  }

  section.append(head, list);
  const streakRow = questStreakElement(view.streak);
  if (streakRow) section.appendChild(streakRow);
  return section;
}

function rowElement(row: RowModel): HTMLLIElement {
  const li = document.createElement('li');
  let rowSave: HTMLElement | null = null;
  li.className = `daily-row daily-row--${row.id}${row.done ? ' is-done' : ''}${row.ready ? ' is-ready' : ''}`;
  li.dataset.row = row.id;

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
  btn.setAttribute('aria-label', row.button.aria);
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
