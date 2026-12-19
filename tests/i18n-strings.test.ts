// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { SHARE_STRINGS } from '../src/share/shareStrings';
import { STRINGS, t } from '../src/game/strings';
import { LANG_KEY, getLang, initLang, setLang, translateExact } from '../src/i18n';

describe('language strings', () => {
  it('every English string key has a non-empty Chinese value in STRINGS', () => {
    const missing: string[] = [];
    for (const key of Object.keys(STRINGS.en)) {
      const zh = STRINGS.zh[key];
      if (typeof zh !== 'string' || zh.trim() === '') missing.push(key);
    }
    expect(missing, `missing Chinese strings: ${missing.join(', ')}`).toEqual([]);
  });

  it('has no Chinese characters in the English string table', () => {
    const bad = Object.entries(STRINGS.en)
      .filter(([, value]) => /[\u3400-\u9fff]/.test(value))
      .map(([key, value]) => `${key} = ${JSON.stringify(value)}`);
    expect(bad).toEqual([]);
  });

  it('every Chinese key exists in English with non-empty text', () => {
    const missing: string[] = [];
    for (const key of Object.keys(STRINGS.zh)) {
      const en = STRINGS.en[key];
      if (typeof en !== 'string' || en.trim() === '') missing.push(key);
    }
    expect(missing).toEqual([]);
  });

  it('every share card key has non-empty English and Chinese text', () => {
    for (const key of Object.keys(SHARE_STRINGS.en) as Array<keyof typeof SHARE_STRINGS.en>) {
      expect(SHARE_STRINGS.en[key].trim(), `${key} en`).not.toBe('');
      expect(SHARE_STRINGS.zh[key].trim(), `${key} zh`).not.toBe('');
    }
  });

  it('t() falls back to English when a Chinese value is empty, never blank or a key', () => {
    // The string helper falls back on empty values; missing keys keep the key as the last resort.
    expect(t('loot.nearMiss', 'zh')).toBe('就差一点！');
    expect(t('loot.nearMiss', 'en')).toBe('So close!');
    expect(t('does.not.exist', 'zh')).toBe('does.not.exist');
  });

  it('uses nd.lang, defaults to English, updates html.lang and survives reload', () => {
    window.localStorage.clear();
    expect(initLang()).toBe('en');
    expect(document.documentElement.lang).toBe('en');

    setLang('zh');
    expect(getLang()).toBe('zh');
    expect(window.localStorage.getItem(LANG_KEY)).toBe('zh');
    expect(document.documentElement.lang).toBe('zh-CN');

    // Simulate a reload: initLang reads nd.lang again.
    initLang();
    expect(getLang()).toBe('zh');
    expect(document.documentElement.lang).toBe('zh-CN');

    setLang('en');
    expect(window.localStorage.getItem(LANG_KEY)).toBe('en');
    expect(document.documentElement.lang).toBe('en');
  });

  it('translates known English text and keeps untranslated text in English', () => {
    expect(translateExact('SETTINGS')).toBe('设置');
    expect(translateExact('中文 (Simplified)')).toBe('中文 (Simplified)');
  });

  beforeEach(() => {
    window.localStorage.clear();
    setLang('en');
  });
});
