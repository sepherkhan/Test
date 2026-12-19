/**
 * SHARE CARD strings in English and simplified Chinese.
 * Every key is flat and exists in both locales. The V2 card labels follow the
 * max-length table in the brief; short overlay labels fit 319 px content width.
 */

export type ShareLocale = 'en' | 'zh';

const EN = {
  'share.title': 'SHARE CARD',
  'share.button': 'SHARE CARD',
  'share.score': 'SCORE',
  'share.best': 'BEST',
  'share.newBest': 'NEW BEST',
  'share.mode': 'MODE',
  'share.level': 'LEVEL',
  'share.stars': 'STARS',
  'share.challenge.cta': 'Try this level',
  'share.challenge.level': 'Level {level}',
  'share.noLinkNote': 'The picture has no link or QR code.',
  'share.nextStar': 'NEXT STAR: {rule}',
  'share.rankRule': 'RANK BY SCORE ONLY',
  'share.rankLine': '{rank} · RANK BY SCORE ONLY',
  'share.hideName': 'HIDE NAME',
  'share.square': 'SQUARE',
  'share.story': 'STORY',
  'share.save': 'SAVE IMAGE',
  'share.hint': 'PRESS AND HOLD TO SAVE',
  'share.close': 'CLOSE',
  'share.noBest': 'NO BEST YET',
  // Overlay and share-action copy.
  'share.share': 'SHARE',
  'share.copyLink': 'COPY LINK',
  'share.line': 'My best score: {score}',
  'share.url': 'neon-dodge-2xp8rz.freebuff.site',
  'share.saved': 'Download started. If nothing happens, long-press the image.',
  'share.saveFailed': 'Could not download. Long-press the image to save it, or copy the link.',
  'share.shared': 'Shared.',
  'share.shareCancelled': 'Share cancelled. The image is still here to save.',
  'share.shareFailed': 'Sharing failed. Save the image or copy the link below.',
  'share.shareUnavailable': 'Sharing is not available on this device. Save the image or copy the link below.',
  'share.copied': 'Link copied.',
  'share.copyFailed': 'Could not copy automatically. Copy the link shown below.',
  'share.renderFailed': 'Could not draw the card on this device. You can still copy the link.',
  'share.imageAlt': 'NEON DODGE share card: {skin}, score {score}, level {level}',
  'share.closeLabel': 'Close share preview',
  'share.formatsLabel': 'Card format',
  'share.linkLabel': 'Game link',
  'share.hideNameLabel': 'Hide player name',
} as const;

export type ShareStringKey = keyof typeof EN;

const ZH: Record<ShareStringKey, string> = {
  'share.title': '分享卡片',
  'share.button': '分享卡片',
  'share.score': '分数',
  'share.best': '最佳',
  'share.newBest': '新纪录',
  'share.mode': '模式',
  'share.level': '关卡',
  'share.stars': '星星',
  'share.challenge.cta': '试试这一关',
  'share.challenge.level': '第 {level} 关',
  'share.noLinkNote': '图片不含链接或二维码。',
  'share.nextStar': '下一颗星：{rule}',
  'share.rankRule': '评级只看分数',
  'share.rankLine': '{rank} · 评级只看分数',
  'share.hideName': '隐藏名字',
  'share.square': '方形',
  'share.story': '竖版',
  'share.save': '保存图片',
  'share.hint': '长按保存图片',
  'share.close': '关闭',
  'share.noBest': '暂无最佳',
  'share.share': '分享',
  'share.copyLink': '复制链接',
  'share.line': '我的最高分：{score}',
  'share.url': 'neon-dodge-2xp8rz.freebuff.site',
  'share.saved': '已开始下载。若没有反应，请长按图片保存。',
  'share.saveFailed': '无法下载。请长按图片保存，或复制链接。',
  'share.shared': '已分享。',
  'share.shareCancelled': '已取消分享。图片仍可保存。',
  'share.shareFailed': '分享失败。请保存图片或复制下方链接。',
  'share.shareUnavailable': '此设备不支持分享。请保存图片或复制下方链接。',
  'share.copied': '已复制链接。',
  'share.copyFailed': '无法自动复制。请手动复制下方链接。',
  'share.renderFailed': '无法在此设备上绘制卡片。你仍可复制链接。',
  'share.imageAlt': 'NEON DODGE 分享卡片：{skin}，分数 {score}，关卡 {level}',
  'share.closeLabel': '关闭分享预览',
  'share.formatsLabel': '卡片格式',
  'share.linkLabel': '游戏链接',
  'share.hideNameLabel': '隐藏玩家名字',
};

export const SHARE_STRINGS: Readonly<Record<ShareLocale, Readonly<Record<ShareStringKey, string>>>> = {
  en: EN,
  zh: ZH,
};

/** Max visible lengths from the V2 brief, used by tests and layout checks. */
export const SHARE_STRING_MAX: Readonly<Record<string, readonly [number, number]>> = {
  'share.button': [12, 6],
  'share.score': [8, 4],
  'share.best': [8, 4],
  'share.newBest': [10, 6],
  'share.mode': [8, 4],
  'share.level': [8, 4],
  'share.stars': [8, 4],
  'share.challenge.cta': [16, 8],
  'share.challenge.level': [16, 10],
  'share.noLinkNote': [40, 16],
  'share.nextStar': [32, 16],
  'share.rankRule': [20, 8],
  'share.rankLine': [26, 12],
  'share.hideName': [12, 6],
  'share.square': [8, 4],
  'share.story': [8, 4],
  'share.save': [12, 6],
  'share.hint': [24, 8],
  'share.close': [8, 4],
  'share.noBest': [14, 8],
};

/** Replace `{name}` placeholders with values. Unknown placeholders stay as-is. */
export function shareT(
  key: ShareStringKey,
  locale: ShareLocale = 'en',
  vars?: Readonly<Record<string, string | number>>,
): string {
  const template = SHARE_STRINGS[locale][key] ?? SHARE_STRINGS.en[key] ?? key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match,
  );
}

/** Plain, locale-stable score formatting for the card and share line. */
export function formatShareScore(value: number): string {
  const n = Number(value);
  const safe = Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
  return safe.toLocaleString('en-US');
}

export function shareLine(score: number, locale: ShareLocale = 'en'): string {
  return shareT('share.line', locale, { score: formatShareScore(score) });
}

/** Pick simplified Chinese for Chinese browser languages, English everywhere else. */
export function resolveShareLocale(language?: string): ShareLocale {
  let lang = language;
  if (lang === undefined) {
    try {
      lang = typeof navigator !== 'undefined' ? navigator.language || '' : '';
    } catch {
      lang = '';
    }
  }
  return String(lang).trim().toLowerCase().startsWith('zh') ? 'zh' : 'en';
}
