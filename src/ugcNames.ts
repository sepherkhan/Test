/**
 * UGC name strings and local-only rename-rule helpers (weekly UTC+8 limit,
 * one-time "choose a new name" prompt). No DOM and no dependencies.
 */

import {
  stripBadChars,
  validateName,
  type NameCode,
} from '../hosting/leaderboard-rules.js';

export interface UgcStringEntry {
  en: string;
  zh: string;
  enMax: number;
  zhMax: number;
}

export const UGC_STRINGS = Object.freeze({
  'name.title': { en: 'Change name', zh: '修改昵称', enMax: 12, zhMax: 6 },
  'name.hint': {
    en: 'Shown on the leaderboard. 12 characters max.',
    zh: '昵称会显示在排行榜上，最多 12 个字符。',
    enMax: 44,
    zhMax: 22,
  },
  'name.preview': { en: 'Shown as: {name}', zh: '显示为：{name}', enMax: 20, zhMax: 14 },
  'name.save': { en: 'Save', zh: '保存', enMax: 8, zhMax: 4 },
  'name.cancel': { en: 'Cancel', zh: '取消', enMax: 8, zhMax: 4 },
  'name.saved': { en: 'Name saved.', zh: '昵称已保存。', enMax: 16, zhMax: 8 },
  'name.err.empty': { en: 'Enter a name.', zh: '请输入昵称。', enMax: 16, zhMax: 8 },
  'name.err.length': {
    en: 'Use 1 to 12 characters.',
    zh: '请使用 1 到 12 个字符。',
    enMax: 24,
    zhMax: 14,
  },
  'name.err.char': {
    en: 'Use letters, numbers, _ or Chinese characters.',
    zh: '请使用字母、数字、下划线或汉字。',
    enMax: 46,
    zhMax: 18,
  },
  'name.err.blocked': { en: 'Please choose another name.', zh: '请换一个昵称。', enMax: 24, zhMax: 8 },
  'name.change_used': {
    en: 'You can change your name again next week.',
    zh: '下周可以再次修改昵称。',
    enMax: 42,
    zhMax: 14,
  },
  'name.required': { en: 'Choose a new name.', zh: '请重新设置昵称。', enMax: 18, zhMax: 8 },
  'board.menu': { en: 'Name options', zh: '昵称选项', enMax: 14, zhMax: 6 },
  'board.report': { en: 'Report', zh: '举报', enMax: 8, zhMax: 2 },
  'board.block': { en: 'Block', zh: '屏蔽', enMax: 6, zhMax: 2 },
  'board.cancel': { en: 'Cancel', zh: '取消', enMax: 8, zhMax: 4 },
  'board.report.confirm': {
    en: 'Report this name? We will review it.',
    zh: '举报这个昵称？我们会进行审核。',
    enMax: 40,
    zhMax: 16,
  },
  'board.report.sent': {
    en: 'Thank you. Your report was sent, and we check every report.',
    zh: '谢谢。举报已发送，我们会查看每一份举报。',
    enMax: 59,
    zhMax: 20,
  },
  'board.report.failed': { en: 'Could not send. Try again.', zh: '发送失败，请重试。', enMax: 26, zhMax: 10 },
  'board.block.done': {
    en: 'Blocked. You will not see this player.',
    zh: '已屏蔽，你将不再看到这名玩家。',
    enMax: 40,
    zhMax: 16,
  },
  'board.blocked.title': { en: 'Blocked names', zh: '已屏蔽昵称', enMax: 16, zhMax: 6 },
  'board.blocked.unblock': { en: 'Unblock', zh: '取消屏蔽', enMax: 8, zhMax: 4 },
  'board.blocked.empty': { en: 'No blocked names.', zh: '没有已屏蔽的昵称。', enMax: 20, zhMax: 10 },
} as const satisfies Record<string, UgcStringEntry>);

export type UgcStringKey = keyof typeof UGC_STRINGS;

export function ugcEntry(key: UgcStringKey): UgcStringEntry {
  return UGC_STRINGS[key];
}

export function ugcText(key: UgcStringKey, locale: 'en' | 'zh' | 'both' = 'both'): string {
  const entry = UGC_STRINGS[key];
  if (locale === 'en') return entry.en;
  if (locale === 'zh') return entry.zh;
  return `${entry.en} / ${entry.zh}`;
}

export function ugcPreviewText(raw: string, locale: 'en' | 'zh' | 'both' = 'both'): string {
  const entry = UGC_STRINGS['name.preview'];
  if (locale === 'en') return entry.en.replace('{name}', raw);
  if (locale === 'zh') return entry.zh.replace('{name}', raw);
  return `${entry.en.replace('{name}', raw)} / ${entry.zh.replace('{name}', raw)}`;
}

export function validationErrorKey(code: NameCode | string): UgcStringKey | null {
  switch (code) {
    case 'empty':
      return 'name.err.empty';
    case 'too_long':
      return 'name.err.length';
    case 'bad_char':
      return 'name.err.char';
    case 'blocked':
      return 'name.err.blocked';
    default:
      return null;
  }
}

export const NAME_CHANGE_WEEK_KEY = 'neonDodge.nameChangeWeek';
export const NAME_PROMPT_KEY = 'neonDodge.namePromptFor';

function safeStorage(storage?: Storage | null): Storage | null {
  if (storage !== undefined) return storage;
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch {
    /* Storage blocked. */
  }
  return null;
}

/** Monday key (YYYY-MM-DD) in UTC+8 for the weekly rename allowance. */
export function weekKeyUTC8(now = Date.now()): string {
  const shifted = new Date(now + 8 * 60 * 60 * 1000);
  const daysSinceMonday = (shifted.getUTCDay() + 6) % 7;
  const monday = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate() - daysSinceMonday,
  );
  return new Date(monday).toISOString().slice(0, 10);
}

export function readNameChangeWeek(storage?: Storage | null): string {
  try {
    return safeStorage(storage)?.getItem(NAME_CHANGE_WEEK_KEY) ?? '';
  } catch {
    return '';
  }
}

export function markNameChangeWeek(now = Date.now(), storage?: Storage | null): void {
  try {
    safeStorage(storage)?.setItem(NAME_CHANGE_WEEK_KEY, weekKeyUTC8(now));
  } catch {
    /* Ignore storage failures. */
  }
}

/** True when a valid saved name has already used this week's free change. */
export function isNameChangeUsed(
  currentRaw: string,
  now = Date.now(),
  storage?: Storage | null,
): boolean {
  const current = validateName(currentRaw);
  if (!current.ok) return false;
  return readNameChangeWeek(storage) === weekKeyUTC8(now);
}

/** Read the raw saved nickname without validating or deleting it. */
export function clearNamePromptMark(storage?: Storage | null): void {
  try {
    safeStorage(storage)?.removeItem(NAME_PROMPT_KEY);
  } catch {
    /* Ignore. */
  }
}

/**
 * On load, return true once for a saved non-empty nickname that fails the new
 * rule. The saved raw name is never deleted by this check.
 */
export function consumeInvalidNamePrompt(raw: string, storage?: Storage | null): boolean {
  const clean = stripBadChars(raw);
  if (!clean) return false;
  const result = validateName(raw);
  const store = safeStorage(storage);
  if (result.ok) {
    clearNamePromptMark(store);
    return false;
  }
  try {
    if (store?.getItem(NAME_PROMPT_KEY) === raw) return false;
    store?.setItem(NAME_PROMPT_KEY, raw);
    return true;
  } catch {
    return true;
  }
}
