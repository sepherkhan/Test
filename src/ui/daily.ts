/**
 * DAILY HUB screen: seven calm rows (free box, SPARKS streak, daily challenge,
 * three quests, quest bonus), each with one code-drawn icon and one button.
 * No timers, no pulses, no red dots and no countdown clock. The date is plain
 * text ("Today"). Every label is in English and simplified Chinese.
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
import { SEASON_TEXT, seasonDaysText } from '../game/season';
import { getSkin } from '../game/skins';
import { dailyFlagSvg, dailyIconSvg } from './dailyArt';

export interface DailyUIHandlers {
  onClaim: (id: DailyHubClaimId) => void;
  onGo: () => void;
  onBack: () => void;
  onSeason?: () => void;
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

function questRow(input: {
  id: DailyHubClaimId;
  title: string;
  zhTitle: string;
  task: string;
  zhTask: string;
  amount: number;
  done: boolean;
  claimed: boolean;
  shortZh: string;
}): RowModel {
  const { id, title, zhTitle, task, zhTask, amount, done, claimed, shortZh } = input;
  const rule = claimed ? `Done today · +${amount} SPARKS claimed.` : `${task} · +${amount} SPARKS.`;
  const zhRule = claimed ? `今日已完成 · 已领 ${amount} SPARKS。` : `${zhTask} · +${amount} SPARKS。`;
  const button = claimed
    ? claimedButton('Claimed', '已领取', `${title} claimed · ${shortZh}已领取`)
    : claimButton(
        'Claim',
        '领取',
        done ? `Claim ${title} · 领取${shortZh}` : `${title} is not done yet · ${shortZh}尚未完成`,
        done,
      );
  return {
    id,
    title,
    zhTitle,
    rule,
    zhRule,
    done: claimed,
    ready: done && !claimed,
    flag: false,
    button,
  };
}

function buildRows(view: DailyHubView, weekKey: string, hubForSave: DailyHubState): RowModel[] {
  const rows: RowModel[] = [];

  // 1. Daily free box.
  const fb = view.freeBox;
  const fbClaimed = fb.claimed;
  const fbSkin = fb.skinId ? getSkin(fb.skinId).name : '';
  let fbRule = `Open 1 free skin from the ${fb.crateName} crate.`;
  let fbRuleZh = `免费开 1 个 ${fb.crateName} 箱子，每天 1 次。`;
  if (fbClaimed) {
    if (fb.refund > 0) {
      fbRule = `Duplicate ${fbSkin}: +${fb.refund} SPARKS.`;
      fbRuleZh = `重复 ${fbSkin}，返还 ${fb.refund} SPARKS。`;
    } else {
      fbRule = `Claimed: ${fbSkin} joined your collection.`;
      fbRuleZh = `已领取：${fbSkin} 已加入收藏。`;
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
    zhTitle: '每日 SPARKS',
    rule: sp.claimed
      ? `Streak ${sp.streak} ${dayWord}. Today: +${sp.amount} SPARKS claimed.`
      : `Streak ${sp.streak} ${dayWord}. Today pays +${sp.amount} SPARKS.`,
    zhRule: sp.claimed
      ? `连续 ${sp.streak} 天，今日已领 +${sp.amount} SPARKS。`
      : `连续 ${sp.streak} 天，今日可领 +${sp.amount} SPARKS。`,
    streakSave: streakSaveLine(hubForSave, weekKey),
    done: sp.claimed,
    ready: !sp.claimed,
    flag: false,
    button: sp.claimed
      ? claimedButton('Claimed', '已领取', 'Daily SPARKS claimed today · 今日 SPARKS 已领取')
      : claimButton('Claim', '领取', 'Claim Daily SPARKS · 领取每日 SPARKS', true),
  });

  // 3. Daily challenge.
  const ch = view.challenge;
  let chRule: string;
  let chRuleZh: string;
  let chButton: RowButton;
  if (ch.claimed) {
    chRule = `Cleared today. +${DAILY_REWARD.challenge} SPARKS claimed.`;
    chRuleZh = `今日已通关，已领 ${DAILY_REWARD.challenge} SPARKS。`;
    chButton = claimedButton('Claimed', '已领取', 'Daily Challenge claimed · 每日挑战已领取');
  } else if (ch.cleared) {
    chRule = `Cleared today. Claim +${DAILY_REWARD.challenge} SPARKS.`;
    chRuleZh = `今日已通关，可领 ${DAILY_REWARD.challenge} SPARKS。`;
    chButton = claimButton('Claim', '领取', 'Claim Daily Challenge reward · 领取每日挑战奖励', true);
  } else {
    chRule = `Clear any 1 campaign level · +${DAILY_REWARD.challenge} SPARKS, once a day.`;
    chRuleZh = `通关任意 1 个战役关卡 · +${DAILY_REWARD.challenge} SPARKS，每天 1 次。`;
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

  // 4-6. Three daily quests.
  rows.push(
    questRow({
      id: 'quest_level',
      title: 'Clear 1 Level',
      zhTitle: '通关 1 关',
      shortZh: '通关 1 关任务',
      task: 'Clear any 1 campaign level',
      zhTask: '通关任意 1 个战役关卡',
      amount: DAILY_REWARD.questLevel,
      done: view.quests.level,
      claimed: view.quests.levelClaimed,
    }),
    questRow({
      id: 'quest_crate',
      title: 'Open 1 Crate',
      zhTitle: '开 1 个箱子',
      shortZh: '开箱子任务',
      task: 'Open any 1 crate (the free box counts)',
      zhTask: '开任意 1 个箱子（免费箱也算）',
      amount: DAILY_REWARD.questCrate,
      done: view.quests.crate,
      claimed: view.quests.crateClaimed,
    }),
    questRow({
      id: 'quest_quick',
      title: 'Play Quick Match',
      zhTitle: '快速对战 1 场',
      shortZh: '快速对战任务',
      task: 'Play any 1 Quick Match',
      zhTask: '完成任意 1 场快速对战',
      amount: DAILY_REWARD.questQuick,
      done: view.quests.quick,
      claimed: view.quests.quickClaimed,
    }),
  );

  // 7. Quest bonus.
  const bn = view.bonus;
  let bnRule: string;
  let bnRuleZh: string;
  if (bn.claimed) {
    bnRule = `Done today · +${DAILY_REWARD.questBonus} SPARKS claimed.`;
    bnRuleZh = `今日已完成 · 已领 ${DAILY_REWARD.questBonus} SPARKS。`;
  } else if (bn.unlocked) {
    bnRule = `All 3 quests claimed. Claim +${DAILY_REWARD.questBonus} SPARKS.`;
    bnRuleZh = `3 个任务已领取，可领 ${DAILY_REWARD.questBonus} SPARKS。`;
  } else {
    bnRule = `+${DAILY_REWARD.questBonus} SPARKS when all 3 quests are claimed.`;
    bnRuleZh = `3 个任务都领取后，再得 ${DAILY_REWARD.questBonus} SPARKS。`;
  }
  rows.push({
    id: 'quest_bonus',
    title: 'Quest Bonus',
    zhTitle: '全清奖励',
    rule: bnRule,
    zhRule: bnRuleZh,
    done: bn.claimed,
    ready: bn.unlocked && !bn.claimed,
    flag: false,
    button: bn.claimed
      ? claimedButton('Claimed', '已领取', 'Quest bonus claimed · 全清奖励已领取')
      : claimButton(
          'Claim',
          '领取',
          bn.unlocked ? 'Claim quest bonus · 领取全清奖励' : 'Quest bonus is not ready yet · 全清奖励尚未解锁',
          bn.unlocked,
        ),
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
          this.handlers.onBack();
        },
        { signal },
      );
    }
    const seasonBtn = document.getElementById('btn-season-track');
    if (seasonBtn) {
      seasonBtn.addEventListener(
        'click',
        (e) => {
          e.preventDefault();
          seasonBtn.blur();
          this.handlers.onSeason?.();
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
          this.handlers.onGo();
          return;
        }
        this.focusRow = id;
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
  }

  /** Render every row from the current hub state and today's UTC+8 date. */
  render(hub: DailyHubState, today: string, weekKey: string = mondayWeekKey(today)): DailyHubView {
    const view = dailyHubView(hub, today);
    const frag = document.createDocumentFragment();
    for (const row of buildRows(view, weekKey, hub)) frag.appendChild(rowElement(row));
    this.list.replaceChildren(frag);
    this.restoreFocus();
    return view;
  }

  /** One 72 px season row under the Daily Hub header, plus the one-time reset line. */
  setSeasonRow(daysLeft: number, showReset: boolean): void {
    const days = seasonDaysText(daysLeft);
    const en = document.getElementById('daily-season-text');
    const zh = document.getElementById('daily-season-text-zh');
    if (en) en.textContent = days.en;
    if (zh) zh.textContent = days.zh;
    const reset = document.getElementById('daily-season-reset');
    if (!reset) return;
    if (!showReset) {
      reset.hidden = true;
      reset.replaceChildren();
      return;
    }
    const resetEn = document.createElement('span');
    resetEn.className = 'daily-season-reset__en';
    resetEn.textContent = SEASON_TEXT.reset.en;
    const resetZh = document.createElement('span');
    resetZh.className = 'daily-season-reset__zh';
    resetZh.lang = 'zh-CN';
    resetZh.textContent = SEASON_TEXT.reset.zh;
    reset.replaceChildren(resetEn, resetZh);
    reset.hidden = false;
  }

  /** Screen-reader announcement after one claim attempt. */
  announce(outcome: DailyClaimOutcome): void {
    let text: string;
    if (outcome.ok) {
      if (outcome.id === 'free_box' && outcome.freeBox) {
        const fb = outcome.freeBox;
        text = fb.duplicate
          ? `Free box: duplicate ${fb.skinName}, +${fb.refund} SPARKS · 免费箱重复，返还 ${fb.refund} SPARKS`
          : `Free box: ${fb.skinName} joined your collection · 免费箱：${fb.skinName} 已加入收藏`;
      } else if (outcome.id === 'sparks') {
        text = `+${outcome.sparks} SPARKS claimed, streak day ${outcome.streak ?? 1} · 已领取 +${outcome.sparks} SPARKS`;
      } else {
        text = `+${outcome.sparks} SPARKS claimed · 已领取 +${outcome.sparks} SPARKS`;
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
    if (!row) return;
    this.focusRow = '';
    const buttons = Array.from(this.list.querySelectorAll<HTMLButtonElement>('button.daily-btn'));
    const target =
      buttons.find((b) => !b.disabled && b.dataset.dailyId === row) ??
      buttons.find((b) => !b.disabled) ??
      this.closeBtn;
    try {
      target.focus({ preventScroll: true });
    } catch {
      /* Focus is a nicety only. */
    }
  }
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
