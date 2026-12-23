import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { STRINGS, t } from '../src/game/strings';
import { translateToZh } from '../src/i18n';
import { lobbyCopyCode } from '../src/ui/duelLobbyState';

const ROOT = path.resolve(__dirname, '..');

function read(...parts: string[]): string {
  return readFileSync(path.join(ROOT, ...parts), 'utf8');
}

describe('Pass G: Duel Copy code', () => {
  it('uses the exact EN and zh copy strings within the length limits', () => {
    expect(STRINGS.en['duel.copy']).toBe('Copy code');
    expect(STRINGS.zh['duel.copy']).toBe('复制房间代码');
    expect(STRINGS.en['duel.copied']).toBe('Code copied');
    expect(STRINGS.zh['duel.copied']).toBe('已复制房间代码');

    expect(STRINGS.en['duel.copy'].length).toBeLessThanOrEqual(12);
    expect(STRINGS.zh['duel.copy'].length).toBeLessThanOrEqual(7);
    expect(STRINGS.en['duel.copied'].length).toBeLessThanOrEqual(12);
    expect(STRINGS.zh['duel.copied'].length).toBeLessThanOrEqual(7);

    expect(t('duel.copy', 'en')).toBe('Copy code');
    expect(t('duel.copy', 'zh')).toBe('复制房间代码');
    expect(t('duel.copied', 'en')).toBe('Code copied');
    expect(t('duel.copied', 'zh')).toBe('已复制房间代码');
    expect(translateToZh('Copy code')).toBe('复制房间代码');
    expect(translateToZh('Code copied')).toBe('已复制房间代码');
  });

  it('copies the exact uppercase 4-character room code, even when the room is closed or expired', () => {
    expect(lobbyCopyCode({ code: 'ABCD' })).toBe('ABCD');
    expect(lobbyCopyCode({ code: 'k7qd' })).toBe('K7QD');
    expect(lobbyCopyCode({ code: '  zx9p  ' })).toBe('ZX9P');
    expect(lobbyCopyCode({ code: 'w2m8' })).toBe('W2M8');
    // Expired/closed room snapshots still copy the same code and add no validity claim.
    const expired = { code: 'Q4RT', status: 'closed', expiresAt: 1 } as unknown as { code: string };
    expect(lobbyCopyCode(expired)).toBe('Q4RT');
    expect(lobbyCopyCode(null)).toBe('');
    expect(lobbyCopyCode(undefined)).toBe('');
    expect(lobbyCopyCode({ code: '' })).toBe('');
  });

  it('keeps the Copy code button and selectable fallback next to the room code', () => {
    const html = read('index.html');
    expect(html).toContain('id="btn-duel-copy"');
    expect(html).toContain('data-i18n="duel.copy">Copy code</button>');
    expect(html).toMatch(/id="duel-lobby-copy-fallback"[^>]*type="text"[^>]*readonly[^>]*hidden/);
    expect(html).toContain('id="duel-lobby-copy-slot"');

    const css = read('src', 'style.css');
    expect(css).toMatch(/\.duel-lobby__secondary\s*\{[^}]*min-height:\s*52px/);
    expect(css).toMatch(/\.duel-lobby__copy-fallback\s*\{[^}]*min-height:\s*48px/);
    expect(css).toMatch(/\.duel-lobby__copied\s*\{[^}]*min-height:\s*20px/);
  });

  it('never falls back to execCommand and never checks room status before copying', () => {
    const source = read('src', 'ui', 'duelLobby.ts');
    expect(source).not.toContain('execCommand');
    expect(source).not.toMatch(/room\.status\s*===\s*'closed'\s*\)\s*return/);
    expect(source).toContain('lobbyCopyCode(this.room)');
    expect(source).toContain('showCopyFallback(code)');
  });
});
