/**
 * Open a live HTTPS link outside the app WebView.
 *
 * In a browser window.open opens a new tab. In the Capacitor iOS app,
 * WKWebView passes target=_blank / window.open to its native handler, which
 * opens the URL in the system browser. Never open bare paths here.
 */

export function isAbsoluteHttpsUrl(value: string): boolean {
  if (!/^https:\/\//i.test(value.trim())) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname.length > 0;
  } catch {
    return false;
  }
}

export function openExternalUrl(url: string): boolean {
  if (!isAbsoluteHttpsUrl(url)) return false;
  try {
    const opened = window.open(url, '_blank');
    if (opened) {
      try {
        opened.opener = null;
      } catch {
        /* Cross-origin window: opener is already isolated. */
      }
    }
    return true;
  } catch {
    return false;
  }
}

/** Set the link URL and bind one click handler that opens the live page. */
export function bindExternalLink(link: HTMLAnchorElement, url: string): void {
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.addEventListener('click', (event) => {
    if (event.defaultPrevented) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    openExternalUrl(url);
  });
}
