/**
 * One shared source for the public legal and support pages.
 *
 * Always use the live HTTPS site. Relative paths point at capacitor://localhost
 * inside the iOS app, where the pages do not open. The web build and the iOS
 * app both use these URLs.
 */

export const SITE_ORIGIN = 'https://neon-dodge-2xp8rz.freebuff.site';

export const LEGAL_LINKS = {
  terms: `${SITE_ORIGIN}/terms.html`,
  privacy: `${SITE_ORIGIN}/privacy.html`,
  support: `${SITE_ORIGIN}/support.html`,
} as const;

export type LegalLinkId = keyof typeof LEGAL_LINKS;

export const TERMS_URL = LEGAL_LINKS.terms;
export const PRIVACY_POLICY_URL = LEGAL_LINKS.privacy;
export const SUPPORT_URL = LEGAL_LINKS.support;
