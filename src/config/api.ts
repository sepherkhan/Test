/**
 * Backend base URL for the leaderboard and Quick Match API.
 *
 * Default: empty string, so the website keeps using same-origin `/api/...`
 * paths. For an app wrapper on another origin, set one of:
 *  - build-time: `VITE_API_BASE_URL=https://api.example.com`
 *  - runtime: `window.__NEON_DODGE_API_BASE__ = 'https://api.example.com'`
 */

declare global {
  interface Window {
    __NEON_DODGE_API_BASE__?: string;
  }
}

const ENV_BASE = typeof import.meta !== 'undefined' ? import.meta.env?.VITE_API_BASE_URL : undefined;

/** Trim and remove trailing slashes. Returns '' for relative same-origin use. */
export function normalizeApiBase(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\/+$/, '');
}

/** Effective API base URL: explicit override, then runtime global, then build env. */
export function resolveApiBase(override?: string | null): string {
  if (override !== undefined && override !== null) return normalizeApiBase(override);
  const runtime =
    typeof window !== 'undefined' && typeof window.__NEON_DODGE_API_BASE__ === 'string'
      ? window.__NEON_DODGE_API_BASE__
      : undefined;
  return normalizeApiBase(runtime ?? ENV_BASE ?? '');
}

/** Join the API base and a `/api/...` path. Empty base returns the path as-is. */
export function apiUrl(path: string, base: string = resolveApiBase()): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const cleanBase = normalizeApiBase(base);
  return cleanBase ? `${cleanBase}${cleanPath}` : cleanPath;
}
