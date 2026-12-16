import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { apiUrl, normalizeApiBase, resolveApiBase } from '../src/config/api';

describe('API base URL selection', () => {
  beforeEach(() => {
    delete window.__NEON_DODGE_API_BASE__;
  });
  afterEach(() => {
    delete window.__NEON_DODGE_API_BASE__;
  });

  it('normalizes base URLs and keeps the relative default empty', () => {
    expect(normalizeApiBase(' https://api.example.com/// ')).toBe('https://api.example.com');
    expect(normalizeApiBase(null)).toBe('');
    expect(normalizeApiBase('')).toBe('');
    expect(resolveApiBase('')).toBe('');
    expect(resolveApiBase('https://worker.example.com/')).toBe('https://worker.example.com');
  });

  it('uses the runtime Capacitor/WebView global when set', () => {
    expect(resolveApiBase()).toBe('');
    window.__NEON_DODGE_API_BASE__ = ' https://neon-dodge-2xp8rz.freebuff.site/ ';
    expect(resolveApiBase()).toBe('https://neon-dodge-2xp8rz.freebuff.site');
    // Explicit argument wins over the runtime global (tests / debug override).
    expect(resolveApiBase('https://other.example')).toBe('https://other.example');
    expect(resolveApiBase('')).toBe('');
  });

  it('joins API paths without double slashes', () => {
    expect(apiUrl('/api/scores', 'https://neon-dodge-2xp8rz.freebuff.site/')).toBe(
      'https://neon-dodge-2xp8rz.freebuff.site/api/scores',
    );
    expect(apiUrl('api/quick/join', 'https://neon-dodge-2xp8rz.freebuff.site')).toBe(
      'https://neon-dodge-2xp8rz.freebuff.site/api/quick/join',
    );
    expect(apiUrl('/api/scores', '')).toBe('/api/scores');
    expect(apiUrl('/api/scores')).toBe('/api/scores');
  });

  it('the Capacitor build mode points at the live HTTPS Worker', () => {
    const env = readFileSync(resolve(process.cwd(), '.env.capacitor'), 'utf8');
    expect(env).toMatch(/^\s*VITE_API_BASE_URL=https:\/\/neon-dodge-2xp8rz\.freebuff\.site\s*$/m);
  });
});
