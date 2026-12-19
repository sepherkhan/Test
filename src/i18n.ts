/**
 * Language state, storage and live DOM translation.
 *
 * - Choice is stored in `nd.lang` (separate from the save shape).
 * - Switching updates `<html lang>`, translates visible text and attributes in
 *   place, and keeps the original English so a switch back restores it.
 * - Strings without a Chinese translation stay English (never a key or blank).
 */

import { UI_EN, UI_ZH } from './game/uiStrings';
import { STRINGS, type Locale } from './game/strings';

export type { Locale };

export const LANG_KEY = 'nd.lang';
export const DEFAULT_LANG: Locale = 'en';

const listeners = new Set<(lang: Locale) => void>();
let currentLang: Locale = DEFAULT_LANG;
let domInstalled = false;
let observer: MutationObserver | null = null;
let applying = false;

const originalText = new WeakMap<Text, string>();
const originalAttr = new WeakMap<Element, Map<string, string>>();
const registeredText = new Set<Text>();
const registeredEl = new Set<Element>();

/** Exact English -> Chinese map built from the central tables. */
const EN_TO_ZH = new Map<string, string>();
function addPairs(en: Readonly<Record<string, string>>, zh: Readonly<Record<string, string>>): void {
  for (const [key, enText] of Object.entries(en)) {
    const zhText = zh[key];
    if (typeof zhText === 'string' && zhText.trim() !== '' && zhText !== enText) {
      EN_TO_ZH.set(enText, zhText);
    }
  }
}
// Central STRINGS win over the legacy UI table when two pairs share English
// text (for example REMATCH -> 再来一局 must win over the old 再战一局).
addPairs(UI_EN, UI_ZH);
addPairs(STRINGS.en, STRINGS.zh);

/** Look up one English string in the switch table. Missing Chinese stays English. */
export function translateExact(text: string): string {
  return EN_TO_ZH.get(text) ?? text;
}

/** Replace {name} placeholders. Missing values stay as-is. */
export function fmt(template: string, vars?: Readonly<Record<string, string | number>>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match,
  );
}

function readStored(): Locale {
  try {
    const raw = window.localStorage.getItem(LANG_KEY);
    if (raw === 'zh') return 'zh';
    if (raw === 'en') return 'en';
    const query = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('lang') : null;
    return query === 'zh' ? 'zh' : 'en';
  } catch {
    return DEFAULT_LANG;
  }
}

/** Current app language. Defaults to English. */
export function getLang(): Locale {
  return currentLang;
}

function applyLanguage(lang: Locale, translateDom: boolean): void {
  currentLang = lang;
  if (typeof document !== 'undefined' && document.documentElement) {
    const html = document.documentElement;
    html.lang = lang === 'zh' ? 'zh-CN' : 'en';
    html.dataset.lang = lang;
  }
  if (!translateDom) return;
  if (lang === 'zh') {
    installDomTranslator();
    if (typeof document !== 'undefined' && document.body) translateTree(document.body);
  } else {
    restoreEnglish();
  }
}

/** Persist the choice and apply it immediately. */
export function setLang(lang: Locale): void {
  const next: Locale = lang === 'zh' ? 'zh' : 'en';
  try {
    window.localStorage.setItem(LANG_KEY, next);
  } catch {
    /* Storage blocked: the choice still applies for this session. */
  }
  applyLanguage(next, true);
  for (const listener of Array.from(listeners)) {
    try {
      listener(next);
    } catch {
      /* Listener failure must not break the switch. */
    }
  }
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent('nd-langchange', { detail: next }));
    } catch {
      /* Event dispatch failure must not break the switch. */
    }
  }
}

export function onLangChange(fn: (lang: Locale) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Read `nd.lang` on boot. Invalid or absent values mean English. */
export function initLang(): Locale {
  currentLang = readStored();
  installDomTranslator();
  applyLanguage(currentLang, true);
  return currentLang;
}

/** Reload language from storage (for example after importing a backup code). */
export function reloadLang(): Locale {
  const next = readStored();
  if (next !== currentLang) setLang(next);
  else applyLanguage(next, true);
  return next;
}

/** Localized key lookup with non-empty fallback to English. */
export function tr(key: string, vars?: Readonly<Record<string, string | number>>): string {
  const table = currentLang === 'zh' ? STRINGS.zh : STRINGS.en;
  const fallback = currentLang === 'zh' ? STRINGS.en : STRINGS.zh;
  const preferred = table[key];
  const backup = fallback[key];
  const template =
    typeof preferred === 'string' && preferred.trim() !== ''
      ? preferred
      : typeof backup === 'string' && backup.trim() !== ''
        ? backup
        : key;
  return fmt(template, vars);
}

/** Pick a localized skin name by id, with English fallback. */
export function skinName(id: string, fallback: string): string {
  const key = `skin.${id}.name`;
  if (currentLang === 'zh') {
    const zh = STRINGS.zh[key];
    if (typeof zh === 'string' && zh.trim() !== '') return zh;
  }
  const en = STRINGS.en[key];
  return typeof en === 'string' && en.trim() !== '' ? en : fallback;
}

/** Pick a localized crate name or description, with English fallback. */
export function crateName(crate: { id: string; name: string; desc?: string }, what: 'name' | 'desc' = 'name'): string {
  const key = `crate.${crate.id}.${what}`;
  if (currentLang === 'zh') {
    const zh = STRINGS.zh[key];
    if (typeof zh === 'string' && zh.trim() !== '') return zh;
  }
  const en = STRINGS.en[key];
  if (typeof en === 'string' && en.trim() !== '') return en;
  return what === 'name' ? crate.name : (crate.desc ?? '');
}

/** Pick a localized tier label. */
export function tierName(tier: string): string {
  const key = `tier.${tier}`;
  const table = currentLang === 'zh' ? UI_ZH : UI_EN;
  const value = table[key];
  return typeof value === 'string' && value.trim() !== '' ? value : tier.toUpperCase();
}

/** Pick a UI extra key with non-empty fallback. */
export function uiText(key: string, vars?: Readonly<Record<string, string | number>>): string {
  const table = currentLang === 'zh' ? UI_ZH : UI_EN;
  const fallback = currentLang === 'zh' ? UI_EN : UI_ZH;
  const preferred = table[key];
  const backup = fallback[key];
  const template =
    typeof preferred === 'string' && preferred.trim() !== ''
      ? preferred
      : typeof backup === 'string' && backup.trim() !== ''
        ? backup
        : key;
  return fmt(template, vars);
}

/** Pick localized level copy. */
export function levelCopy(id: number, what: 'name' | 'tip' | 'intro.title' | 'intro.line', fallback = ''): string {
  const key = `level.${id}.${what}`;
  if (currentLang === 'zh') {
    const zh = STRINGS.zh[key];
    if (typeof zh === 'string' && zh.trim() !== '') return zh;
  }
  const en = STRINGS.en[key];
  return typeof en === 'string' && en.trim() !== '' ? en : fallback;
}

// ---------------------------------------------------------------------------
// Live DOM translation
// ---------------------------------------------------------------------------

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'CODE', 'PRE']);

function shouldSkip(el: Element | null): boolean {
  if (!el) return true;
  if (SKIP_TAGS.has(el.tagName)) return true;
  if (el.closest('svg')) return true;
  const zhHost = el.closest('[lang="zh-CN"]');
  if (zhHost && zhHost !== document.documentElement) return true;
  if (el.closest('[data-no-i18n]')) return true;
  return false;
}

let extraPattern: ((text: string) => string | null) | null = null;
export function setTranslatePatterns(pattern: (text: string) => string | null): void {
  extraPattern = pattern;
}

/** Translate one dynamic string using exact table first, then numeric patterns. */
export function translateToZh(text: string): string {
  const core = text.trim();
  if (!core) return text;
  const direct = translateExact(core);
  if (direct !== core) return text.replace(core, direct);

  let m: RegExpMatchArray | null;
  if ((m = core.match(/^BEST ([\d,]+)$/))) return text.replace(core, `最佳 ${m[1]}`);
  if ((m = core.match(/^Best ([\d,]+)$/))) return text.replace(core, `最佳 ${m[1]}`);
  if ((m = core.match(/^COMBO x(\d+)$/))) return text.replace(core, `连击 x${m[1]}`);
  if ((m = core.match(/^BOSS · LEVEL (\d+)$/))) return text.replace(core, `首领 · 关卡 ${m[1]}`);
  if ((m = core.match(/^BOSS BEST (\d+)\/(\d+)$/))) return text.replace(core, `首领最佳 ${m[1]}/${m[2]}`);
  if ((m = core.match(/^BOSS: (.+)$/))) return text.replace(core, `首领：${translateExact(m[1])}`);
  if ((m = core.match(/^GAUNTLET: (.+)$/))) return text.replace(core, `试炼：${translateExact(m[1])}`);
  if ((m = core.match(/^Campaign · Level (\d+) · (.+)$/))) return text.replace(core, `战役 · 关卡 ${m[1]} · ${m[2]}`);
  if ((m = core.match(/^Campaign · Level (\d+)$/))) return text.replace(core, `战役 · 关卡 ${m[1]}`);
  if ((m = core.match(/^Campaign · (.+)$/))) return text.replace(core, `战役 · ${m[1]}`);
  if ((m = core.match(/^Infinite · (.+)$/))) return text.replace(core, `无限模式 · ${m[1]}`);
  if ((m = core.match(/^Quick Match · (.+)$/))) return text.replace(core, `快速匹配 · ${m[1]}`);
  if ((m = core.match(/^(\d+) of 3 stars$/))) return text.replace(core, `3 星中的 ${m[1]} 星`);
  if ((m = core.match(/^SCORE ([\d,]+) · BEST ([\d,]+)( · NEW BEST)?$/)))
    return text.replace(core, `得分 ${m[1]} · 最佳 ${m[2]}${m[3] ? ' · 新纪录' : ''}`);
  if ((m = core.match(/^LEVEL (\d+) · ([\d.]+) s \/ (\d+) s$/)))
    return text.replace(core, `关卡 ${m[1]} · ${m[2]} 秒 / ${m[3]} 秒`);
  if ((m = core.match(/^LEVEL (\d+) · BOSS (\d+)$/))) return text.replace(core, `关卡 ${m[1]} · 首领 ${m[2]}`);
  if ((m = core.match(/^LEVEL (\d+) · (.+)$/))) return text.replace(core, `关卡 ${m[1]} · ${translateExact(m[2])}`);
  if ((m = core.match(/^LEVEL (\d+)$/))) return text.replace(core, `关卡 ${m[1]}`);
  if ((m = core.match(/^SURVIVE (\d+) s$/))) return text.replace(core, `坚持 ${m[1]} 秒`);
  if ((m = core.match(/^CLEAR LEVEL (\d+)$/))) return text.replace(core, `通关关卡 ${m[1]}`);
  if ((m = core.match(/^1 CLEAR · 2 ([\d,]+) · 3 ([\d,]+) · ★★★ ([\d.]+) s$/)))
    return text.replace(core, `1 通关 · 2 ${m[1]} · 3 ${m[2]} · ★★★ ${m[3]} 秒`);
  if ((m = core.match(/^1 CLEAR · 2 (.+) · 3 (.+)$/))) return text.replace(core, `1 通关 · 2 ${m[1]} · 3 ${m[2]}`);
  if ((m = core.match(/^LVL (\d+) · (.+?) · x([\d.]+)$/)))
    return text.replace(core, `等级 ${m[1]} · ${translateExact(m[2])} · x${m[3]}`);
  if ((m = core.match(/^(\d+)\/(\d+) LEVELS · (\d+)\/(\d+) ★$/)))
    return text.replace(core, `${m[1]}/${m[2]} 关卡 · ${m[3]}/${m[4]} ★`);
  if ((m = core.match(/^(\d+)\/(\d+) CLEARED · (\d+)\/(\d+) ★ · (\d+)%$/)))
    return text.replace(core, `${m[1]}/${m[2]} 已通关 · ${m[3]}/${m[4]} ★ · ${m[5]}%`);
  if ((m = core.match(/^NEXT: LEVEL (\d+)$/))) return text.replace(core, `下一关：关卡 ${m[1]}`);
  if ((m = core.match(/^ALL (\d+) LEVELS CLEARED$/))) return text.replace(core, `全部 ${m[1]} 关已通关`);
  if ((m = core.match(/^CAMPAIGN (\d+)%$/))) return text.replace(core, `战役 ${m[1]}%`);
  if ((m = core.match(/^(\d+)% of all (\d+) stars$/))) return text.replace(core, `全部 ${m[2]} 星中的 ${m[1]}%`);
  if ((m = core.match(/^(\d+) \/ (\d+) OWNED(?: · (\d+) SHOWN)?$/)))
    return text.replace(core, `${m[1]} / ${m[2]} 已拥有${m[3] ? ` · 显示 ${m[3]}` : ''}`);
  if ((m = core.match(/^([\d,]+) \/ ([\d,]+) CRATE SKINS OWNED$/)))
    return text.replace(core, `已拥有 ${m[1]} / ${m[2]} 个宝箱皮肤`);
  if ((m = core.match(/^([\d,]+) \/ ([\d,]+) OWNED$/))) return text.replace(core, `已拥有 ${m[1]} / ${m[2]}`);
  if ((m = core.match(/^\+(\d[\d,]*) sparks$/))) return text.replace(core, `+${m[1]} 火花`);
  if ((m = core.match(/^\+(\d[\d,]*) SPARKS$/))) return text.replace(core, `+${m[1]} 火花`);
  if ((m = core.match(/^\+(\d[\d,]*) SPARKS claimed, streak day (\d+)(?: · .+)?$/)))
    return text.replace(core, `已领取 +${m[1]} 火花，连续第 ${m[2]} 天`);
  if ((m = core.match(/^\+(\d[\d,]*) SPARKS · DAILY BONUS$/))) return text.replace(core, `+${m[1]} 火花 · 每日奖励`);
  if ((m = core.match(/^([\d,]+) SHORT OF THE GOLD GOAL$/))) return text.replace(core, `距金牌目标还差 ${m[1]}`);
  if ((m = core.match(/^UNLOCKED — NEXT LEVEL: (.+)$/)))
    return text.replace(core, `已解锁 — 下一关：${translateExact(m[1])}`);
  if ((m = core.match(/^UNLOCKED — (.+)$/))) return text.replace(core, `已解锁 — ${translateExact(m[1])}`);
  if ((m = core.match(/^(\d+) \/ (\d+) found$/))) return text.replace(core, `已找到 ${m[1]} / ${m[2]}`);
  if ((m = core.match(/^(\d+) \/ (\d+) FOUND · SECRET: (.+)$/)))
    return text.replace(core, `已找到 ${m[1]} / ${m[2]} · 隐藏：${translateExact(m[3])}`);
  if ((m = core.match(/^ONE OPEN 50 SPARKS · TEN OPEN 500 SPARKS · (.+) CRATE$/)))
    return text.replace(core, `单开 50 火花 · 十连开 500 火花 · ${crateLabel(m[1])}`);
  if ((m = core.match(/^(.+) CRATE · SAME ODDS IN EVERY CRATE$/)))
    return text.replace(core, `${crateLabel(m[1])} · 每个宝箱概率相同`);
  if ((m = core.match(/^(COMMON|UNCOMMON|RARE|EPIC|LEGENDARY|SECRET) · (.+) CRATE$/)))
    return text.replace(core, `${translateExact(m[1])} · ${crateLabel(m[2])}`);
  if ((m = core.match(/^(.+) CRATE$/))) return text.replace(core, crateLabel(m[1]));
  if ((m = core.match(/^(.+) crate$/))) return text.replace(core, crateLabel(m[1]));
  if ((m = core.match(/^(.+), (.+) crate skin, (COMMON|UNCOMMON|RARE|EPIC|LEGENDARY|SECRET)$/)))
    return text.replace(core, `${translateExact(m[1])}，${crateLabel(m[2])}，${translateExact(m[3])} 皮肤`);
  if ((m = core.match(/^(.+) crate skin, (COMMON|UNCOMMON|RARE|EPIC|LEGENDARY|SECRET)$/)))
    return text.replace(core, `${crateLabel(m[1])}，${translateExact(m[2])} 皮肤`);
  if ((m = core.match(/^(\d+\.\d+) s$/))) return text.replace(core, `${m[1]} 秒`);
  if ((m = core.match(/^(\d+) s$/))) return text.replace(core, `${m[1]} 秒`);
  if ((m = core.match(/^(.+) crate( \(FEATURED today\))?, ([\d/]+) owned$/)))
    return text.replace(core, `${crateLabel(m[1])}${m[2] ? '（今日精选）' : ''}，已拥有 ${m[3]}`);
  if ((m = core.match(/^(.+), equipped$/))) return text.replace(core, `${translateExact(m[1])}，已装备`);
  if ((m = core.match(/^(.+), owned$/))) return text.replace(core, `${translateExact(m[1])}，已拥有`);
  if ((m = core.match(/^(.+), locked\. Open crates to unlock\.$/)))
    return text.replace(core, `${translateExact(m[1])}，未解锁。开启宝箱即可解锁。`);
  if ((m = core.match(/^(.+), selected$/))) return text.replace(core, `${translateExact(m[1])}，已选中`);
  if ((m = core.match(/^(COMMON|UNCOMMON|RARE|EPIC|LEGENDARY|SECRET) · (.+)$/)))
    return text.replace(core, `${translateExact(m[1])} · ${translateExact(m[2])}`);
  if ((m = core.match(/^Need (\d+) SPARKS$/))) return text.replace(core, `需要 ${m[1]} 火花`);
  if ((m = core.match(/^SPENT (\d+)$/))) return text.replace(core, `花费 ${m[1]}`);
  if ((m = core.match(/^DUPLICATES \+(\d+)$/))) return text.replace(core, `重复返还 +${m[1]}`);
  if ((m = core.match(/^DUPLICATE REFUND: \+([\d,]+) SPARKS$/))) return text.replace(core, `重复返还：+${m[1]} 火花`);
  if ((m = core.match(/^SPENT: ([\d,]+) SPARKS$/))) return text.replace(core, `花费：${m[1]} 火花`);
  if ((m = core.match(/^DUPLICATE · \+([\d,]+) SPARKS$/))) return text.replace(core, `重复 · +${m[1]} 火花`);
  if ((m = core.match(/^DUPLICATE \+([\d,]+)( SPARKS)?$/))) return text.replace(core, `重复 +${m[1]}`);
  if ((m = core.match(/^1 in ([\d,.]+)$/))) return text.replace(core, `概率 1/${m[1]}`);
  if ((m = core.match(/^OPENING ONE (.+) WHEEL…$/))) return text.replace(core, `正在开启 ${translateExact(m[1])} 转盘…`);
  if ((m = core.match(/^OPENING 10 (.+) WHEELS…$/)))
    return text.replace(core, `正在开启 10 个 ${translateExact(m[1])} 转盘…`);
  if ((m = core.match(/^REVEALING (\d+)\/10$/))) return text.replace(core, `揭晓中 ${m[1]}/10`);
  if ((m = core.match(/^Secret: (.+)$/))) return text.replace(core, `隐藏：${translateExact(m[1])}`);
  if ((m = core.match(/^(\d+) \/ (\d+) found · Secret (owned|not owned)$/)))
    return text.replace(core, `已找到 ${m[1]} / ${m[2]} · 隐藏皮肤${m[3] === 'owned' ? '已拥有' : '未拥有'}`);
  if ((m = core.match(/^FORM · (.+)$/))) return text.replace(core, `形态 · ${translateExact(m[1])}`);
  if ((m = core.match(/^CRATE · (.+)$/))) return text.replace(core, `宝箱 · ${translateExact(m[1])}`);
  if ((m = core.match(/^(.+) CRATE SKIN$/))) return text.replace(core, `${translateExact(m[1])} 宝箱皮肤`);
  if ((m = core.match(/^(.+) CRATE CHARACTER\.$/))) return text.replace(core, `${translateExact(m[1])} 宝箱角色。`);
  if ((m = core.match(/^FOUND IN THE (.+) CRATE FOR 50 SPARKS\.$/)))
    return text.replace(core, `可在 ${translateExact(m[1])} 宝箱中以 50 火花找到。`);
  if ((m = core.match(/^Sparks: 1 per 18 score · 3 per smash · 10 new best · 5 daily · max 150 per run$/)))
    return text.replace(core, `火花：每 18 分 1 个 · 每次撞碎 3 个 · 新纪录 10 个 · 每日 5 个 · 每局最多 150 个`);
  if ((m = core.match(/^Level (\d+), (.+), (next level|locked|cleared, \d+ stars, best [\d,]+)$/)))
    return text.replace(core, `关卡 ${m[1]}，${translateExact(m[2])}，${m[3] === 'next level' ? '下一关' : m[3] === 'locked' ? '未解锁' : '已通关'}`);
  if ((m = core.match(/^Level (\d+), (.+), ready$/))) return text.replace(core, `关卡 ${m[1]}，${translateExact(m[2])}，可挑战`);
  if ((m = core.match(/^Follows your device setting \(currently (ON|OFF)\)\.$/)))
    return text.replace(core, `跟随设备设置（当前：${m[1] === 'ON' ? '开' : '关'}）。`);
  if ((m = core.match(/^Custom: ON \(fades only, no shake or zoom\)\.$/)))
    return text.replace(core, '自定义：开（仅淡入淡出，无震动或缩放）。');
  if ((m = core.match(/^\+(\d[\d,]*) over your best$/))) return text.replace(core, `超过最佳 +${m[1]}`);
  if ((m = core.match(/^score ([\d,]+) · smash (\d+) · best (\d+)(?: · daily (\d+))?$/)))
    return text.replace(core, `得分 ${m[1]} · 撞碎 ${m[2]} · 新纪录 ${m[3]}${m[4] ? ` · 每日 ${m[4]}` : ''}`);
  if ((m = core.match(/^UNLOCKED ([\d-]+) · \+(\d+) SPARKS$/)))
    return text.replace(core, `已解锁 ${m[1]} · +${m[2]} 火花`);
  if ((m = core.match(/^LOCKED · (.+) · \+(\d+) SPARKS$/)))
    return text.replace(core, `未解锁 · ${translateExact(m[1])} · +${m[2]} 火花`);
  if ((m = core.match(/^PLAYING AS (.+)$/))) return text.replace(core, `当前玩家：${m[1]}`);
  if ((m = core.match(/^YOUR BEST · RANK (\d+) · ([\d,]+) PTS · (.+)$/)))
    return text.replace(core, `你的最佳 · 排名 ${m[1]} · ${m[2]} 分 · ${m[3]}`);
  if ((m = core.match(/^RANK (\d+) · TOP OF THE BOARD$/)))
    return text.replace(core, `第 ${m[1]} 名 · 排行榜榜首`);
  if ((m = core.match(/^RANK (\d+) · ([\d,]+) TO TOP 10$/)))
    return text.replace(core, `第 ${m[1]} 名 · 距前 10 名还差 ${m[2]} 分`);
  if ((m = core.match(/^RANK (\d+) · ([\d,]+) TO RANK (\d+)$/)))
    return text.replace(core, `第 ${m[1]} 名 · 距第 ${m[3]} 名还差 ${m[2]} 分`);
  if ((m = core.match(/^BLOCKED (.+)$/))) return text.replace(core, `已屏蔽 ${m[1]}`);
  if ((m = core.match(/^Report (.+)$/))) return text.replace(core, `举报 ${m[1]}`);
  if ((m = core.match(/^Block (.+)$/))) return text.replace(core, `屏蔽 ${m[1]}`);
  if ((m = core.match(/^Version (.+)$/))) return text.replace(core, `版本 ${m[1]}`);
  if ((m = core.match(/^How to play, step (\d+) of (\d+)$/))) return text.replace(core, `玩法说明，第 ${m[1]} 步，共 ${m[2]} 步`);
  if ((m = core.match(/^SPARKS ([\d,]+)$/))) return text.replace(core, `火花 ${m[1]}`);
  if ((m = core.match(/^Not enough SPARKS\. Need ([\d,]+) more\.$/)))
    return text.replace(core, `火花不足，还差 ${m[1]}。`);
  if ((m = core.match(/^NOT ENOUGH SPARKS · NEED ([\d,]+)$/)))
    return text.replace(core, `火花不足 · 需要 ${m[1]}`);
  if ((m = core.match(/^OPEN (\d+) (.+) CRATES? FOR ([\d,]+) SPARKS\?\nBALANCE AFTER: ([\d,]+) SPARKS$/)))
    return text.replace(core, `开启 ${m[1]} 个${crateLabel(m[2])}，花费 ${m[3]} 火花？\n余额：${m[4]} 火花`);
  if ((m = core.match(/^DUPLICATE REFUNDS: COMMON \+(\d+) · UNCOMMON \+(\d+) · RARE \+(\d+) · EPIC \+(\d+) · SECRET \+([\d,]+) SPARKS$/)))
    return text.replace(core, `重复返还：普通 +${m[1]} · 精良 +${m[2]} · 稀有 +${m[3]} · 史诗 +${m[4]} · 隐藏 +${m[5]} 火花`);
  if ((m = core.match(/^(\d+) \/ (\d+) REVEALED$/))) return text.replace(core, `已揭晓 ${m[1]} / ${m[2]}`);
  if ((m = core.match(/^OPEN (\d+) · ([\d,]+)$/))) return text.replace(core, `开启 ${m[1]} 次 · ${m[2]}`);
  if ((m = core.match(/^(.+), (\d+)\/(\d+) owned$/)))
    return text.replace(core, `${crateLabel(m[1])}，已拥有 ${m[2]}/${m[3]}`);
  if ((m = core.match(/^Practice (.+)$/))) return text.replace(core, `练习 ${translateExact(m[1])}`);
  if ((m = core.match(/^CAP ([\d.]+) s$/))) return text.replace(core, `上限 ${m[1]} 秒`);
  if ((m = core.match(/^FAST ([\d.]+) s · ACE ([\d.]+) s$/)))
    return text.replace(core, `快速 ${m[1]} 秒 · 王牌 ${m[2]} 秒`);
  if ((m = core.match(/^BEST ([\d.]+) s$/))) return text.replace(core, `最佳 ${m[1]} 秒`);
  if ((m = core.match(/^TIME ([\d.]+) s$/))) return text.replace(core, `用时 ${m[1]} 秒`);
  if ((m = core.match(/^A friend scored ([\d.]+) s\.$/))) return text.replace(core, `好友跑出了 ${m[1]} 秒。`);
  if ((m = core.match(/^Your score — ([\d.]+) s$/))) return text.replace(core, `你的成绩 — ${m[1]} 秒`);
  if ((m = core.match(/^YOU ([\d.]+) s$/))) return text.replace(core, `你 ${m[1]} 秒`);
  if ((m = core.match(/^TARGET ([\d.]+) s$/))) return text.replace(core, `目标 ${m[1]} 秒`);
  if ((m = core.match(/^([\d.]+) s beats ([\d.]+) s\.$/)))
    return text.replace(core, `${m[1]} 秒胜过 ${m[2]} 秒。`);
  if ((m = core.match(/^([\d.]+) s vs ([\d.]+) s\.$/))) return text.replace(core, `${m[1]} 秒对 ${m[2]} 秒。`);
  if ((m = core.match(/^([\d.]+) s each\.$/))) return text.replace(core, `双方 ${m[1]} 秒。`);
  if ((m = core.match(/^Season (\d+)$/))) return text.replace(core, `第 ${m[1]} 赛季`);
  if ((m = core.match(/^Best ([\d,]+) \/ ([\d,]+) days$/)))
    return text.replace(core, `最佳 ${m[1]} / ${m[2]} 天`);
  if ((m = core.match(/^Best ([\d,]+) \/ ([\d,]+) s$/)))
    return text.replace(core, `最佳 ${m[1]} / ${m[2]} 秒`);
  if ((m = core.match(/^Best ([\d,]+) \/ ([\d,]+) ms$/)))
    return text.replace(core, `最佳 ${m[1]} / ${m[2]} 毫秒`);
  if ((m = core.match(/^Best ([\d,]+) \/ ([\d,]+)$/))) return text.replace(core, `最佳 ${m[1]} / ${m[2]}`);
  if ((m = core.match(/^([\d,]+) \/ ([\d,]+) days$/)))
    return text.replace(core, `${m[1]} / ${m[2]} 天`);
  if ((m = core.match(/^([\d,]+) \/ ([\d,]+) s$/))) return text.replace(core, `${m[1]} / ${m[2]} 秒`);
  if ((m = core.match(/^([\d,]+) \/ ([\d,]+) ms$/))) return text.replace(core, `${m[1]} / ${m[2]} 毫秒`);
  if ((m = core.match(/^CLAIM \+([\d,]+) SPARKS · 领取$/))) return text.replace(core, `领取 +${m[1]} 火花`);
  if ((m = core.match(/^EARNED (.+) · 已获得$/))) return text.replace(core, `已获得 ${m[1]}`);
  if (extraPattern) {
    const out = extraPattern(core);
    if (out && out !== core) return text.replace(core, out);
  }
  // Fallback: keep English (never blank, never a key name).
  return text;
}

function crateLabel(name: string): string {
  const zh = translateExact(name);
  if (zh === name) return name;
  return zh.endsWith('宝箱') ? zh : `${zh}宝箱`;
}

function translateTextNode(node: Text): void {
  const parent = node.parentElement;
  if (shouldSkip(parent)) return;
  if (currentLang !== 'zh') return;
  const value = node.nodeValue ?? '';
  if (!value.trim()) return;
  const prev = originalText.get(node);
  if (prev === undefined) {
    originalText.set(node, value);
    registeredText.add(node);
  } else {
    const prevZh = translateToZh(prev);
    // Our own translated value: leave it alone.
    if (value === prevZh && value !== prev) return;
    // The app wrote new English text while Chinese is active: make it the new source.
    if (value !== prev && value !== prevZh) originalText.set(node, value);
  }
  const source = originalText.get(node) ?? value;
  const translated = translateToZh(source);
  if (translated !== node.nodeValue) node.nodeValue = translated;
}

const ATTRS = ['aria-label', 'placeholder', 'title'] as const;

function translateAttrs(el: Element): void {
  if (shouldSkip(el)) return;
  if (currentLang !== 'zh') return;
  let map = originalAttr.get(el);
  for (const attr of ATTRS) {
    const value = el.getAttribute(attr);
    if (!value || !value.trim()) continue;
    if (!map) {
      map = new Map<string, string>();
      originalAttr.set(el, map);
      registeredEl.add(el);
    }
    if (!map.has(attr)) map.set(attr, value);
    else {
      const prev = map.get(attr) ?? '';
      const prevZh = translateToZh(prev);
      if (value === prevZh && value !== prev) continue;
      if (value !== prev && value !== prevZh) map.set(attr, value);
    }
    const source = map.get(attr) ?? value;
    const translated = translateToZh(source);
    if (translated !== value) el.setAttribute(attr, translated);
  }
}

function translateTree(root: Node): void {
  if (currentLang !== 'zh') return;
  if (root.nodeType === Node.TEXT_NODE) {
    translateTextNode(root as Text);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) return;
  const el = root as Element | Document;
  if (el.nodeType === Node.ELEMENT_NODE) translateAttrs(el as Element);
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let n: Node | null = walker.nextNode();
  while (n) {
    if (n.nodeType === Node.TEXT_NODE) translateTextNode(n as Text);
    else if (n.nodeType === Node.ELEMENT_NODE) translateAttrs(n as Element);
    n = walker.nextNode();
  }
}

function restoreEnglish(): void {
  applying = true;
  for (const el of registeredEl) {
    if (!el.isConnected) continue;
    const map = originalAttr.get(el);
    if (!map) continue;
    for (const [attr, value] of map) el.setAttribute(attr, value);
  }
  for (const node of registeredText) {
    if (!node.isConnected) continue;
    const value = originalText.get(node);
    if (value !== undefined && node.nodeValue !== value) node.nodeValue = value;
  }
  applying = false;
}

function installDomTranslator(): void {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
  if (domInstalled) return;
  domInstalled = true;
  if (document.body) {
    observer = new MutationObserver((records) => {
      if (currentLang !== 'zh' || applying) return;
      applying = true;
      for (const record of records) {
        if (record.type === 'characterData') translateTextNode(record.target as Text);
        else if (record.type === 'attributes') translateAttrs(record.target as Element);
        else for (const node of Array.from(record.addedNodes)) translateTree(node);
      }
      applying = false;
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['aria-label', 'placeholder', 'title'],
    });
  }
}
