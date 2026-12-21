/**
 * Copy and constants for the one-time browser-tab save notice.
 *
 * PLACEHOLDER WORDS: RIGBY must approve the final English and Chinese wording
 * before release. Do not treat these strings as final copy until RIGBY signs off.
 *
 * Safari can delete script-writeable storage after 7 days without a visit.
 * The installed Home Screen app is exempt, so this notice is browser-tab only.
 * It never tries to detect a deletion: every marker dies by the same rule.
 */

export const TAB_SAVE_NOTICE_SESSION = 3;
export const TAB_SAVE_NOTICE_HELP_ID = 'help-add-to-home';

export const TAB_SAVE_NOTICE_COPY = {
  en: {
    lead: 'Progress can be lost if the game is not opened for a week.',
    step: 'Use Share → Add to Home Screen.',
  },
  zh: {
    lead: '如果一周不打开游戏，进度可能会丢失。',
    step: '点击分享 → 添加到主屏幕。',
  },
} as const;
