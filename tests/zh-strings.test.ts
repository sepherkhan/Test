import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { UI_EN, UI_ZH } from '../src/game/uiStrings';
import { STRINGS, NEWS_COPY } from '../src/game/strings';
import { SHARE_STRINGS } from '../src/share/shareStrings';
import {
  WAVE5_EN_SKIN_NAMES,
  WAVE5_ZH_SKIN_NAMES,
  WAVE5_EN_CRATE_NAMES,
  WAVE5_ZH_CRATE_NAMES,
  WAVE5_EN_CRATE_DESCS,
  WAVE5_ZH_CRATE_DESCS,
} from '../src/game/stringsWave5';
import {
  WAVE6_EN_SKIN_NAMES,
  WAVE6_ZH_SKIN_NAMES,
  WAVE6_EN_CRATE_NAMES,
  WAVE6_ZH_CRATE_NAMES,
  WAVE6_EN_CRATE_DESCS,
  WAVE6_ZH_CRATE_DESCS,
} from '../src/game/stringsWave6';
import { UGC_STRINGS } from '../src/ugcNames';
import { BADGES, BADGE_GROUPS } from '../src/game/badges';
import { LEVELS_TABLE } from '../src/game/levels';
import { translateToZh } from '../src/i18n';
import { tierBucketLabel } from '../src/game/tierLabels';

/**
 * Values that are intentionally identical in English and simplified Chinese:
 * proper names, cheat-code words, language names, the public URL and
 * placeholder-only templates. Everything else must have a real translation.
 */
const SAME_VALUE_ALLOWLIST = new Set([
  'NEON DODGE',
  'ALLSKINS',
  'STARS25',
  'RESETPROGRESS',
  'UNLOCKALL',
  '{n}',
  '{a}/{b}',
  '{n}/{total}',
  '{crate} · {n}/10',
  '???',
  'English',
  '简体中文',
  'neon-dodge-2xp8rz.freebuff.site',
]);

function assertLocalized(en: Record<string, string>, zh: Record<string, string>, label: string): void {
  const bad: string[] = [];
  for (const [key, enText] of Object.entries(en)) {
    const zhText = zh[key];
    if (typeof zhText !== 'string' || zhText.trim() === '') {
      bad.push(`${label}.${key}: missing zh for ${JSON.stringify(enText)}`);
    } else if (zhText === enText && !SAME_VALUE_ALLOWLIST.has(enText)) {
      bad.push(`${label}.${key}: zh still equals en ${JSON.stringify(enText)}`);
    }
  }
  expect(bad).toEqual([]);
}

describe('zh-Hans string tables', () => {
  it('has a non-English value for every UI and game string', () => {
    assertLocalized(UI_EN, UI_ZH, 'UI');
    assertLocalized(STRINGS.en, STRINGS.zh, 'STRINGS');
    assertLocalized(
      SHARE_STRINGS.en as unknown as Record<string, string>,
      SHARE_STRINGS.zh as unknown as Record<string, string>,
      'SHARE',
    );
  });

  it('has no English fallbacks in wave 5/6 crate and skin names', () => {
    assertLocalized(WAVE5_EN_SKIN_NAMES, WAVE5_ZH_SKIN_NAMES, 'WAVE5.skins');
    assertLocalized(WAVE5_EN_CRATE_NAMES, WAVE5_ZH_CRATE_NAMES, 'WAVE5.crates');
    assertLocalized(WAVE5_EN_CRATE_DESCS, WAVE5_ZH_CRATE_DESCS, 'WAVE5.descs');
    assertLocalized(WAVE6_EN_SKIN_NAMES, WAVE6_ZH_SKIN_NAMES, 'WAVE6.skins');
    assertLocalized(WAVE6_EN_CRATE_NAMES, WAVE6_ZH_CRATE_NAMES, 'WAVE6.crates');
    assertLocalized(WAVE6_EN_CRATE_DESCS, WAVE6_ZH_CRATE_DESCS, 'WAVE6.descs');
  });

  it('translates every campaign level intro title and line', () => {
    const missing: string[] = [];
    for (const def of LEVELS_TABLE) {
      if (!def.intro) continue;
      for (const field of ['title', 'line'] as const) {
        const text = def.intro[field];
        if (text && translateToZh(text) === text) {
          missing.push(`level.${def.id}.intro.${field}: ${text}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it('translates dynamic HUD, boss intro and run-end strings', () => {
    expect(translateToZh('COMBO x7')).toBe('连击 x7');
    expect(translateToZh('BOSS: PULSE WARDEN')).toBe('首领：脉冲守卫');
    expect(translateToZh('BOSS: TWIN TIDE')).toBe('首领：双子潮汐');
    expect(translateToZh('GAUNTLET: GATEKEEPER')).toBe('试炼：守门人');
    expect(translateToZh('GAUNTLET: WARDEN')).toBe('试炼：典狱长');
    expect(translateToZh('BOSS: LOCK CORE')).toBe('首领：锁定核心');
    expect(translateToZh('BOSS: ECHO CORE')).toBe('首领：回声核心');
    expect(translateToZh('BOSS · LEVEL 75')).toBe('首领 · 关卡 75');
    expect(translateToZh('LEVEL 60 · BOSS 04')).toBe('关卡 60 · 首领 04');
    expect(translateToZh('BOSS BEST 12/45')).toBe('首领最佳 12/45');
    expect(translateToZh('45.000 s')).toBe('45.000 秒');
    expect(translateToZh('Best 18,420')).toBe('最佳 18,420');
    expect(translateToZh('Campaign · Level 15 · 0:12')).toBe('战役 · 关卡 15 · 0:12');
    expect(translateToZh('0 of 3 stars')).toBe('3 星中的 0 星');
  });

  it('keeps hidden UI level tables aligned with the live boss levels', () => {
    // Live screens use LEVELS_TABLE name, tip and intro values. Keep the legacy UI
    // level table aligned with them so no old boss title or name can leak.
    for (const id of [40, 45, 50, 60]) {
      const def = LEVELS_TABLE.find((level) => level.id === id)!;
      expect(UI_EN[`level.${id}.name`]).toBe(def.name);
      if (def.intro) {
        expect(UI_EN[`level.${id}.intro.title`]).toBe(def.intro.title);
        expect(UI_EN[`level.${id}.intro.line`]).toBe(def.intro.line);
        expect(translateToZh(def.intro.title)).not.toBe(def.intro.title);
        expect(translateToZh(def.intro.line)).not.toBe(def.intro.line);
      }
    }
    expect(UI_EN['level.40.intro.title']).toBe('GAUNTLET: GATEKEEPER');
    expect(UI_ZH['level.40.intro.title']).toBe('试炼：守门人');
    expect(UI_ZH['level.45.name']).toBe('锁定核心');
    expect(UI_EN['level.50.intro.title']).toBe('GAUNTLET: WARDEN');
    expect(UI_ZH['level.60.name']).toBe('回声核心');
    expect(UI_EN['level.60.intro.title']).toBe('BOSS: ECHO CORE');
  });

  it('has no English fallbacks in UGC, news, or badges', () => {
    const ugcBad: string[] = [];
    for (const [key, entry] of Object.entries(UGC_STRINGS)) {
      if (!entry.zh || entry.zh.trim() === '') ugcBad.push(`UGC.${key}: missing zh`);
      else if (entry.zh === entry.en && !SAME_VALUE_ALLOWLIST.has(entry.en)) {
        ugcBad.push(`UGC.${key}: zh still equals en ${JSON.stringify(entry.en)}`);
      }
    }
    expect(ugcBad).toEqual([]);

    const newsBad: string[] = [];
    const checkNews = (label: string, en: string, zh: string): void => {
      if (!zh || zh.trim() === '') newsBad.push(`NEWS.${label}: missing zh`);
      else if (zh === en && !SAME_VALUE_ALLOWLIST.has(en)) {
        newsBad.push(`NEWS.${label}: zh still equals en ${JSON.stringify(en)}`);
      }
    };
    for (const field of ['title', 'ok', 'a11y', 'closing'] as const) {
      checkNews(field, NEWS_COPY.en[field], NEWS_COPY.zh[field]);
    }
    NEWS_COPY.en.headlines.forEach((en, i) => checkNews(`headline[${i}]`, en, NEWS_COPY.zh.headlines[i] ?? ''));
    NEWS_COPY.en.body.forEach((en, i) => checkNews(`body[${i}]`, en, NEWS_COPY.zh.body[i] ?? ''));
    expect(newsBad).toEqual([]);

    const badgeBad: string[] = [];
    for (const badge of BADGES) {
      if (!badge.nameZh || badge.nameZh.trim() === '') badgeBad.push(`BADGES.${badge.id}.name: missing zh`);
      else if (badge.nameZh === badge.name && !SAME_VALUE_ALLOWLIST.has(badge.name)) {
        badgeBad.push(`BADGES.${badge.id}.name: zh still equals en ${JSON.stringify(badge.name)}`);
      }
      if (!badge.ruleZh || badge.ruleZh.trim() === '') badgeBad.push(`BADGES.${badge.id}.rule: missing zh`);
      else if (badge.ruleZh === badge.rule && !SAME_VALUE_ALLOWLIST.has(badge.rule)) {
        badgeBad.push(`BADGES.${badge.id}.rule: zh still equals en ${JSON.stringify(badge.rule)}`);
      }
    }
    for (const group of BADGE_GROUPS) {
      if (!group.labelZh || group.labelZh.trim() === '') badgeBad.push(`BADGE_GROUPS.${group.id}.label: missing zh`);
      else if (group.labelZh === group.label && !SAME_VALUE_ALLOWLIST.has(group.label)) {
        badgeBad.push(`BADGE_GROUPS.${group.id}.label: zh still equals en ${JSON.stringify(group.label)}`);
      }
    }
    expect(badgeBad).toEqual([]);
  });

  it('does not leave English in the zh station labels', () => {
    const expected: Record<string, string> = {
      'duel.stationYou': '你',
      'duel.stationOpponent': '对手',
      'duel.stationComputer': '电脑玩家',
      'duel.stationHost': '房主',
      'duel.stationRoomCode': '房间代码',
      'duel.stationQuickMatch': '快速匹配',
    };
    for (const [key, zh] of Object.entries(expected)) {
      expect(STRINGS.zh[key], key).toBe(zh);
      expect(STRINGS.zh[key], key).not.toMatch(/[A-Za-z]/);
    }
    expect(STRINGS.en['duel.stationYou']).toBe('You');
    expect(STRINGS.en['duel.stationOpponent']).toBe('Opponent');
    expect(STRINGS.en['duel.stationComputer']).toBe('Computer');
    expect(STRINGS.en['duel.stationHost']).toBe('Host');
    expect(STRINGS.en['duel.stationRoomCode']).toBe('Room code');
    expect(STRINGS.en['duel.stationQuickMatch']).toBe('Quick Match');
  });

  it('has no Chinese characters in English locale strings except the Chinese language name', () => {
    const bad = Object.entries(STRINGS.en)
      .filter(([key, value]) => key !== 'set.lang.zh' && /[\u3400-\u9fff]/.test(value))
      .map(([key, value]) => `${key} = ${JSON.stringify(value)}`);
    expect(bad).toEqual([]);
    expect(STRINGS.en['set.lang.zh']).toBe('简体中文');
    expect(STRINGS.zh['set.lang.zh']).toBe('简体中文');
  });

  it('uses one shared bucket name for every zh tier label and never uses 传说', () => {
    const tables: Array<[string, Readonly<Record<string, string>>]> = [
      ['STRINGS.zh', STRINGS.zh],
      ['UI_ZH', UI_ZH],
    ];
    const bad: string[] = [];
    for (const [name, table] of tables) {
      for (const [key, value] of Object.entries(table)) {
        if (value.includes('传说')) bad.push(`${name}.${key} = ${value}`);
      }
    }
    expect(bad, 'built zh strings must not use 传说').toEqual([]);
    expect((['common', 'rare', 'epic', 'legendary', 'secret'] as const).map((tier) => tierBucketLabel(tier, 'en'))).toEqual([
      'Common',
      'Uncommon',
      'Rare',
      'Epic',
      'Secret',
    ]);
    expect((['common', 'rare', 'epic', 'legendary', 'secret'] as const).map((tier) => tierBucketLabel(tier, 'zh'))).toEqual([
      '普通',
      '精良',
      '稀有',
      '史诗',
      '隐藏',
    ]);
    for (const [tier, zh] of [
      ['common', '普通'],
      ['rare', '精良'],
      ['epic', '稀有'],
      ['legendary', '史诗'],
      ['secret', '隐藏'],
    ] as const) {
      expect(STRINGS.zh[`col.filter.rarity.${tier}`], `col.filter.rarity.${tier}`).toBe(zh);
      expect(UI_ZH[`loot.bundle.tier.${tier}`], `loot.bundle.tier.${tier}`).toBe(zh);
      expect(STRINGS.zh[`col.tier.${tier}`], `col.tier.${tier}`).toBe(zh);
    }
  });

  it('translates the new help and duel static copy', () => {
    expect(translateToZh('Duel')).toBe('对战');
    expect(translateToZh('Blocks all hits for 8 s.')).toBe('8 秒内挡下所有碰撞。');
    expect(translateToZh('Skips up to 2 hazards for 6 s.')).toBe('6 秒内最多跳过 2 个障碍。');
    expect(translateToZh('Hazards slow to 0.75 speed for 3 s after 70 ms.')).toBe(
      '70 毫秒后障碍速度降为 0.75 倍，持续 3 秒。',
    );
    expect(translateToZh('Score gain x1.5 for 2.5 s.')).toBe('2.5 秒内得分增益 ×1.5。');
  });

  it('pairs every help FAQ entry with Chinese and hides the English copy in zh', () => {
    const root = path.resolve(__dirname, '..');
    const html = readFileSync(path.join(root, 'index.html'), 'utf8');
    const css = readFileSync(path.join(root, 'src', 'style.css'), 'utf8');
    const cards = Array.from(html.matchAll(/<article class="help-card"[\s\S]*?<\/article>/g), (m) => m[0]);
    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards) {
      expect(card).toMatch(
        /class="help-question-en"[^>]*>[^<]+<\/span>\s*<span class="help-question-zh" lang="zh-CN">[^<]*[\u3400-\u9fff][^<]*<\/span>/,
      );
      expect(card).toMatch(
        /class="help-answer-en"[^>]*>[^<]+<\/span>\s*<span class="help-answer-zh" lang="zh-CN">[^<]*[\u3400-\u9fff][^<]*<\/span>/,
      );
    }
    for (const cls of ['help-label-en', 'help-title-en', 'help-question-en', 'help-answer-en', 'help-close-en', 'duel-lobby__en']) {
      expect(css, cls).toContain(`html[lang^='zh'] .${cls}`);
    }
    expect(css).toMatch(/html\[lang\^='zh'\] \.help-label-en,[\s\S]*?display:\s*none !important;/);
  });

  it('hides paired English copy for the Daily Hub and daily quests in zh', () => {
    const root = path.resolve(__dirname, '..');
    const css = readFileSync(path.join(root, 'src', 'style.css'), 'utf8');
    for (const cls of [
      'daily-quests__title-en',
      'dq-title__en',
      'dq-goal__en',
      'dq-claim__en',
      'dq-claimed__en',
      'dq-streak__done-en',
      'dq-streak__best-en',
      'dq-streak__current-en',
    ]) {
      expect(css, cls).toContain(`html[lang^='zh'] .${cls}`);
    }
    expect(css).toMatch(/html\[lang\^='zh'\] \.daily-row__en,[\s\S]*?display:\s*none !important;/);
  });
});
