import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  LEGAL_LINKS,
  PRIVACY_POLICY_URL,
  SITE_ORIGIN,
  SUPPORT_URL,
  TERMS_URL,
} from '../src/config/appLinks';
import { bindExternalLink, isAbsoluteHttpsUrl, openExternalUrl } from '../src/ui/externalLink';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const LIVE_ORIGIN = 'https://neon-dodge-2xp8rz.freebuff.site';

const EXPECTED_LINKS = {
  terms: `${LIVE_ORIGIN}/terms.html`,
  privacy: `${LIVE_ORIGIN}/privacy.html`,
  support: `${LIVE_ORIGIN}/support.html`,
};

describe('legal links', () => {
  it('uses absolute HTTPS URLs on the live site and no bare paths', () => {
    expect(SITE_ORIGIN).toBe(LIVE_ORIGIN);
    expect(LEGAL_LINKS).toEqual(EXPECTED_LINKS);
    const urls = [TERMS_URL, PRIVACY_POLICY_URL, SUPPORT_URL, ...Object.values(LEGAL_LINKS)];
    expect(Object.keys(LEGAL_LINKS)).toEqual(['terms', 'privacy', 'support']);
    for (const url of urls) {
      expect(url.startsWith('/')).toBe(false);
      expect(url).toMatch(/^https:\/\//);
      expect(isAbsoluteHttpsUrl(url)).toBe(true);
      const parsed = new URL(url);
      expect(parsed.protocol).toBe('https:');
      expect(parsed.origin).toBe(LIVE_ORIGIN);
      expect(parsed.pathname).toMatch(/^\/(terms|privacy|support)\.html$/);
    }
    expect(TERMS_URL).toBe(LEGAL_LINKS.terms);
    expect(PRIVACY_POLICY_URL).toBe(LEGAL_LINKS.privacy);
    expect(SUPPORT_URL).toBe(LEGAL_LINKS.support);
  });

  it('keeps the Settings legal rows in order with live HTTPS hrefs and no bare paths', () => {
    const doc = new DOMParser().parseFromString(HTML, 'text/html');
    const rows = Array.from(doc.querySelectorAll('.set-group[data-group="legal"] a.set-row--link'));
    expect(rows.map((row) => row.id)).toEqual(['link-terms', 'link-privacy', 'link-support']);
    expect(rows.map((row) => row.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'Terms of Use',
      'Privacy Policy',
      'Support',
    ]);
    expect(rows.map((row) => row.getAttribute('href'))).toEqual([
      EXPECTED_LINKS.terms,
      EXPECTED_LINKS.privacy,
      EXPECTED_LINKS.support,
    ]);
    for (const row of rows) {
      const href = row.getAttribute('href') ?? '';
      expect(href.startsWith('/')).toBe(false);
      expect(isAbsoluteHttpsUrl(href)).toBe(true);
    }
    expect(HTML).not.toMatch(/href="\/(terms|privacy|support)\.html"/);
  });

  it('binds a click handler that opens absolute HTTPS links in a new window and rejects bare paths', () => {
    const link = document.createElement('a');
    link.textContent = 'Terms of Use';
    document.body.append(link);
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    bindExternalLink(link, TERMS_URL);
    expect(link.getAttribute('href')).toBe(EXPECTED_LINKS.terms);
    expect(link.target).toBe('_blank');
    expect(link.rel).toContain('noopener');
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    expect(link.dispatchEvent(event)).toBe(false);
    expect(event.defaultPrevented).toBe(true);
    expect(open).toHaveBeenCalledWith(EXPECTED_LINKS.terms, '_blank');
    expect(openExternalUrl('/terms.html')).toBe(false);
    expect(isAbsoluteHttpsUrl('/terms.html')).toBe(false);
    expect(open).toHaveBeenCalledTimes(1);
    open.mockRestore();
    link.remove();
  });
});
