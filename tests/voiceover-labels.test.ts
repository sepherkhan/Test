import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { DEV_TOOLS_ENABLED } from '../src/config/flags';
import { SAVE_VERSION } from '../src/game/save';
import { t } from '../src/game/strings';
import { announce, consolidateLiveRegions, setDisabled } from '../src/ui/a11y';

const ROOT = path.resolve(__dirname, '..');
const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const css = readFileSync(path.join(ROOT, 'src', 'style.css'), 'utf8');

describe('PASS I VoiceOver labels: strings and markup', () => {
  it('has the exact EN and zh label templates', () => {
    expect(t('vo.continue', 'en')).toBe('Continue: {mode}');
    expect(t('vo.continue', 'zh')).toBe('继续：{mode}');
    expect(t('vo.today', 'en')).toBe('Today');
    expect(t('vo.today', 'zh')).toBe('今日');
    expect(t('vo.news', 'en')).toBe('News');
    expect(t('vo.news', 'zh')).toBe('新闻');
    expect(t('vo.back', 'en')).toBe('Back');
    expect(t('vo.back', 'zh')).toBe('返回');
    expect(t('vo.calmOn', 'en')).toBe('Calm Play, on');
    expect(t('vo.calmOn', 'zh')).toBe('平静模式，开');
    expect(t('vo.textSize', 'en')).toBe('Text size, {size}');
    expect(t('vo.textSize', 'zh')).toBe('文字大小，{size}');
    expect(t('vo.sfx', 'en')).toBe('SFX {n}%');
    expect(t('vo.sfx', 'zh')).toBe('音效 {n}%');
    expect(t('vo.topics', 'en')).toBe('Topics');
    expect(t('vo.topics', 'zh')).toBe('目录');
    expect(t('vo.openTopic', 'en')).toBe('Open topic: {name}');
    expect(t('vo.openTopic', 'zh')).toBe('打开主题：{name}');
    expect(t('vo.close', 'en')).toBe('Close');
    expect(t('vo.close', 'zh')).toBe('关闭');
    expect(t('vo.sinceUpdate', 'en')).toBe('Since this update');
    expect(t('vo.sinceUpdate', 'zh')).toBe('本次更新以来');
    expect(t('vo.recentRuns', 'en')).toBe('Recent runs');
    expect(t('vo.recentRuns', 'zh')).toBe('最近记录');
    expect(t('vo.clearRuns', 'en')).toBe('Clear runs');
    expect(t('vo.clearRuns', 'zh')).toBe('清除记录');
    expect(t('vo.searchSkins', 'en')).toBe('Search skins');
    expect(t('vo.searchSkins', 'zh')).toBe('搜索皮肤');
    expect(t('vo.skinState', 'en')).toBe('{name}, {states}');
    expect(t('vo.skinState', 'zh')).toBe('{name}，{states}');
    expect(t('vo.owned', 'en')).toBe('owned');
    expect(t('vo.owned', 'zh')).toBe('已拥有');
    expect(t('vo.equipped', 'en')).toBe('equipped');
    expect(t('vo.equipped', 'zh')).toBe('已装备');
    expect(t('vo.favourite', 'en')).toBe('favourite');
    expect(t('vo.favourite', 'zh')).toBe('已收藏');
    expect(t('vo.openCrates', 'en')).toBe('Open {n} crates');
    expect(t('vo.openCrates', 'zh')).toBe('打开 {n} 个宝箱');
    expect(t('vo.odds', 'en')).toBe('Odds per crate');
    expect(t('vo.odds', 'zh')).toBe('每个宝箱的概率');
    expect(t('vo.bundle', 'en')).toBe('{n} crates, {sparks} SPARKS');
    expect(t('vo.bundle', 'zh')).toBe('{n} 个宝箱，{sparks} 火花');
    expect(t('vo.claim', 'en')).toBe('Claim: {n} SPARKS');
    expect(t('vo.claim', 'zh')).toBe('领取：{n} 火花');
    expect(t('vo.claimedSparks', 'en')).toBe('Claimed {n} SPARKS.');
    expect(t('vo.claimedSparks', 'zh')).toBe('已领取 {n} 火花。');
    expect(t('vo.triesLeft', 'en')).toBe('Daily Challenge, {n} tries left');
    expect(t('vo.triesLeft', 'zh')).toBe('每日挑战，剩余 {n} 次');
    expect(t('vo.pause', 'en')).toBe('Pause');
    expect(t('vo.pause', 'zh')).toBe('暂停');
    expect(t('vo.score', 'en')).toBe('Score {n}');
    expect(t('vo.score', 'zh')).toBe('分数 {n}');
    expect(t('vo.resume', 'en')).toBe('Resume');
    expect(t('vo.resume', 'zh')).toBe('继续');
    expect(t('vo.restart', 'en')).toBe('Restart');
    expect(t('vo.restart', 'zh')).toBe('重新开始');
    expect(t('vo.endSummary', 'en')).toBe('Level {level}. Score {score}. Best {best}.');
    expect(t('vo.endSummary', 'zh')).toBe('第 {level} 关。分数 {score}。最佳 {best}。');
  });

  it('hides the playfield canvas and exposes one live region plus focus titles', () => {
    expect(html).toMatch(/<canvas id="game"[^>]*aria-hidden="true"/);
    expect(html).not.toContain('Neon Dodge playfield');
    expect(html).toMatch(/id="sr-live"[^>]*role="status"[^>]*aria-live="polite"/);
    expect(html).toMatch(/id="set-title"[^>]*tabindex="-1"/);
    expect(html).toMatch(/id="collection-title"[^>]*tabindex="-1"/);
    expect(html).toMatch(/id="hud-score"[^>]*aria-label="Score 0"/);
    expect(html).toMatch(/id="collection-search"[^>]*aria-label="Search skins"/);
    expect(html).toMatch(/id="stats-recent-title"[^>]*tabindex="-1"/);
    expect(html).toMatch(/id="btn-stats-clear-runs"/);
  });

  it('has no positive tabindex, keeps the 3 px cyan focus ring, and saves at version 3', () => {
    expect(html).not.toMatch(/tabindex=["']?[1-9]/);
    expect(css).toMatch(/outline:\s*3px solid #35F2FF/);
    expect(css).toContain('.sr-only');
    expect(SAVE_VERSION).toBe(3);
    expect(DEV_TOOLS_ENABLED).toBe(true);
  });

  it('consolidates live regions and replaces one message at a time', () => {
    document.body.innerHTML =
      '<div id="sr-live" role="status" aria-live="polite"></div><p id="old" role="status" aria-live="polite">Old</p><p id="alert" role="alert">Alert</p>';
    consolidateLiveRegions();
    expect(document.getElementById('old')?.getAttribute('aria-live')).toBe('off');
    expect(document.getElementById('old')?.hasAttribute('role')).toBe(false);
    expect(document.getElementById('alert')?.getAttribute('aria-live')).toBe('off');
    expect(document.getElementById('sr-live')?.getAttribute('role')).toBe('status');
    announce('First');
    expect(document.getElementById('sr-live')?.textContent).toBe('First');
    announce('Score 12');
    expect(document.getElementById('sr-live')?.textContent).toBe('Score 12');
    expect(document.getElementById('sr-live')?.textContent).not.toContain('First');
  });

  it('mirrors disabled with focusable aria-disabled', () => {
    const btn = document.createElement('button');
    setDisabled(btn, true);
    expect(btn.disabled).toBe(false);
    expect(btn.getAttribute('aria-disabled')).toBe('true');
    setDisabled(btn, false);
    expect(btn.hasAttribute('aria-disabled')).toBe(false);
  });
});
