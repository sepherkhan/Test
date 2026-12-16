/** Small bilingual helpers for the UGC name UI and global status line. */

import { UGC_STRINGS, type UgcStringKey } from '../ugcNames';

let statusTimer = 0;

export function renderBilingual(
  el: HTMLElement,
  key: UgcStringKey,
  placeholders: Record<string, string> = {},
): void {
  const entry = UGC_STRINGS[key];
  const en = document.createElement('span');
  en.className = 'ugc-en';
  let enText: string = entry.en;
  let zhText: string = entry.zh;
  for (const [needle, value] of Object.entries(placeholders)) {
    enText = enText.split(needle).join(value);
    zhText = zhText.split(needle).join(value);
  }
  en.textContent = enText;
  const zh = document.createElement('span');
  zh.className = 'ugc-zh';
  zh.lang = 'zh-CN';
  zh.textContent = zhText;
  el.replaceChildren(en, zh);
}

/** Show a short bilingual status line (report sent, blocked, name saved). */
export function showUgcStatus(key: UgcStringKey, ms = 2600): void {
  const el = document.getElementById('ugc-status');
  if (!el) return;
  renderBilingual(el, key);
  el.hidden = false;
  window.clearTimeout(statusTimer);
  statusTimer = window.setTimeout(() => {
    el.hidden = true;
  }, ms);
}
