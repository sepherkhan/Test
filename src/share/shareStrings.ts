/**
 * SHARE CARD strings in English and simplified Chinese.
 * Every key is flat and exists in both locales. Short labels are chosen to
 * fit 343 px phones with the CSS in `src/share.css`.
 */

export type ShareLocale = 'en' | 'zh';

const EN = {
  'share.title': 'SHARE CARD',
  'share.save': 'SAVE IMAGE',
  'share.share': 'SHARE',
  'share.copyLink': 'COPY LINK',
  'share.close': 'CLOSE',
  'share.line': 'My best score: {score}',
  'share.best': 'BEST SCORE',
  'share.level': 'LEVEL {level}',
  'share.story': 'STORY 9:16',
  'share.chat': 'CHAT 16:9',
  'share.hint': 'Long-press the image to save it to your photos.',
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
  'share.imageAlt': 'NEON DODGE share card: {skin}, best score {score}, level {level}',
  'share.closeLabel': 'Close share preview',
  'share.formatsLabel': 'Card format',
  'share.linkLabel': 'Game link',
} as const;

export type ShareStringKey = keyof typeof EN;

const ZH: Record<ShareStringKey, string> = {
  'share.title': '分享卡片',
  'share.save': '保存图片',
  'share.share': '分享',
  'share.copyLink': '复制链接',
  'share.close': '关闭',
  'share.line': '我的最高分：{score}',
  'share.best': '最高分',
  'share.level': '关卡 {level}',
  'share.story': '竖版 9:16',
  'share.chat': '聊天 16:9',
  'share.hint': '长按图片可保存到相册。',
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
  'share.imageAlt': 'NEON DODGE 分享卡片：{skin}，最高分 {score}，关卡 {level}',
  'share.closeLabel': '关闭分享预览',
  'share.formatsLabel': '卡片格式',
  'share.linkLabel': '游戏链接',
};

export const SHARE_STRINGS: Readonly<Record<ShareLocale, Readonly<Record<ShareStringKey, string>>>> = {
  en: EN,
  zh: ZH,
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
