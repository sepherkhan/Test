import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { DEV_TOOLS_ENABLED } from '../src/config/flags';
import { SAVE_VERSION } from '../src/game/save';
import { t } from '../src/game/strings';
import {
  cardHasNewBestMarker,
  clearEndSummary,
  formatEndSummary,
  isEndSummaryEnabled,
  presentEndSummary,
  setEndSummaryEnabled,
} from '../src/ui/endSummary';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const MODULE_SRC = readFileSync(path.join(ROOT, 'src', 'ui', 'endSummary.ts'), 'utf8');

function live(): HTMLElement {
  return document.getElementById('sr-live') as HTMLElement;
}

describe('PASS J end-card spoken summary', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="sr-live" role="status" aria-live="polite"></div>';
    setEndSummaryEnabled(false);
    clearEndSummary();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    setEndSummaryEnabled(false);
    clearEndSummary();
    document.body.innerHTML = '';
  });

  it('formats the exact EN templates with level and without level', () => {
    expect(
      formatEndSummary({ runId: 'r1', mode: 'campaign', level: 12, score: 48250, best: 50000, locale: 'en' }),
    ).toBe('Campaign. Level 12. Score 48,250. Best 50,000.');
    expect(
      formatEndSummary({ runId: 'r2', mode: 'infinite', score: 48250, best: 50000, locale: 'en' }),
    ).toBe('Infinite. Score 48,250. Best 50,000.');
    expect(
      formatEndSummary({ runId: 'r3', mode: 'practice', level: null, score: 500, best: 500, locale: 'en' }),
    ).toBe('Practice. Score 500. Best 500.');
    expect(
      formatEndSummary({ runId: 'r4', mode: 'daily', score: 1200, best: 1500, locale: 'en' }),
    ).toBe('Daily Challenge. Score 1,200. Best 1,500.');
    expect(
      formatEndSummary({ runId: 'r5', mode: 'quick', score: 1000, best: 1000, locale: 'en' }),
    ).toBe('Quick Match. Score 1,000. Best 1,000.');
    expect(
      formatEndSummary({ runId: 'r6', mode: 'duel', score: 300, best: 300, locale: 'en' }),
    ).toBe('Duel. Score 300. Best 300.');
  });

  it('formats the exact zh templates with level and without level', () => {
    expect(
      formatEndSummary({ runId: 'z1', mode: 'campaign', level: 12, score: 48250, best: 50000, locale: 'zh' }),
    ).toBe('战役。第 12 关。分数 48,250。最佳 50,000。');
    expect(
      formatEndSummary({ runId: 'z2', mode: 'infinite', score: 48250, best: 50000, locale: 'zh' }),
    ).toBe('无限模式。分数 48,250。最佳 50,000。');
    expect(
      formatEndSummary({ runId: 'z3', mode: 'practice', level: null, score: 500, best: 500, locale: 'zh' }),
    ).toBe('练习。分数 500。最佳 500。');
    expect(
      formatEndSummary({ runId: 'z4', mode: 'daily', score: 1200, best: 1500, locale: 'zh' }),
    ).toBe('每日挑战。分数 1,200。最佳 1,500。');
    expect(
      formatEndSummary({ runId: 'z5', mode: 'quick', score: 1000, best: 1000, locale: 'zh' }),
    ).toBe('快速匹配。分数 1,000。最佳 1,000。');
    expect(
      formatEndSummary({ runId: 'z6', mode: 'duel', score: 300, best: 300, locale: 'zh' }),
    ).toBe('好友对战。分数 300。最佳 300。');
  });

  it('appends the new-best suffix only when true, matching the visible marker', () => {
    expect(
      formatEndSummary({
        runId: 'n1',
        mode: 'infinite',
        score: 48250,
        best: 48250,
        newBest: true,
        locale: 'en',
      }),
    ).toBe('Infinite. Score 48,250. Best 48,250. New best.');
    expect(
      formatEndSummary({
        runId: 'n2',
        mode: 'campaign',
        level: 3,
        score: 9000,
        best: 9000,
        newBest: true,
        locale: 'zh',
      }),
    ).toBe('战役。第 3 关。分数 9,000。最佳 9,000。新最佳成绩。');
    expect(
      formatEndSummary({ runId: 'n3', mode: 'infinite', score: 10, best: 20, newBest: false, locale: 'en' }),
    ).toBe('Infinite. Score 10. Best 20.');
    const yes = document.createElement('div');
    yes.innerHTML = '<span class="run-end__new-best">NEW BEST</span>';
    expect(cardHasNewBestMarker(yes)).toBe(true);
    const no = document.createElement('div');
    no.innerHTML = '<span class="run-end__score">SCORE 10</span>';
    expect(cardHasNewBestMarker(no)).toBe(false);
    const record = document.createElement('div');
    record.className = 'is-record';
    expect(cardHasNewBestMarker(record)).toBe(true);
  });

  it('is off by default and never speaks while off', () => {
    expect(isEndSummaryEnabled()).toBe(false);
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      frames.push(cb);
      return frames.length;
    });
    presentEndSummary({ runId: 'off-1', mode: 'infinite', score: 100, best: 200, locale: 'en' });
    expect(frames).toHaveLength(0);
    for (const cb of frames) cb(0);
    expect(live().textContent).toBe('');
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });

  it('clears for one frame, then announces once in the existing region', () => {
    setEndSummaryEnabled(true);
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      frames.push(cb);
      return frames.length;
    });
    live().textContent = 'old text';
    presentEndSummary({ runId: 'run-1', mode: 'infinite', score: 48250, best: 50000, locale: 'en' });
    expect(live().textContent).toBe('');
    expect(frames).toHaveLength(1);
    frames.shift()!(0);
    expect(live().textContent).toBe('Infinite. Score 48,250. Best 50,000.');
    expect(frames).toHaveLength(0);
  });

  it('does not re-announce a rerender of the same run, even if the region was cleared', () => {
    setEndSummaryEnabled(true);
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      frames.push(cb);
      return frames.length;
    });
    const details = { runId: 'same-run', mode: 'campaign' as const, level: 2, score: 900, best: 900, locale: 'en' as const };
    presentEndSummary(details);
    frames.shift()!(0);
    expect(live().textContent).toBe('Campaign. Level 2. Score 900. Best 900.');
    presentEndSummary(details);
    expect(frames).toHaveLength(0);
    expect(live().textContent).toBe('Campaign. Level 2. Score 900. Best 900.');
    // Same run id after a transient clear still must not speak again.
    live().textContent = '';
    presentEndSummary(details);
    expect(frames).toHaveLength(0);
    expect(live().textContent).toBe('');
  });

  it('clears on close and speaks again once for a new run with equal numbers', () => {
    setEndSummaryEnabled(true);
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      frames.push(cb);
      return frames.length;
    });
    const base = { mode: 'infinite' as const, score: 48250, best: 48250, locale: 'en' as const };
    presentEndSummary({ ...base, runId: 'run-1' });
    frames.shift()!(0);
    expect(live().textContent).toBe('Infinite. Score 48,250. Best 48,250.');
    clearEndSummary();
    expect(live().textContent).toBe('');
    presentEndSummary({ ...base, runId: 'run-2' });
    expect(live().textContent).toBe('');
    frames.shift()!(0);
    expect(live().textContent).toBe('Infinite. Score 48,250. Best 48,250.');
    expect(frames).toHaveLength(0);
  });

  it('cancels a pending announcement if the card is closed before the frame', () => {
    setEndSummaryEnabled(true);
    let pending: FrameRequestCallback | null = null;
    const cancel = vi.fn();
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      pending = cb;
      return 7;
    });
    vi.stubGlobal('cancelAnimationFrame', cancel);
    presentEndSummary({ runId: 'closed-run', mode: 'infinite', score: 10, best: 10, locale: 'en' });
    clearEndSummary();
    expect(cancel).toHaveBeenCalledWith(7);
    pending!(0);
    expect(live().textContent).toBe('');
  });

  it('uses the same sentence and timing under Calm / Reduce Motion and adds no sound', () => {
    // The module has no audio imports or calls; the formatter has no preference input.
    expect(MODULE_SRC).not.toMatch(/audio|play\(|setTimeout|setInterval/);
    expect(formatEndSummary({ runId: 'c1', mode: 'infinite', score: 10, best: 20, locale: 'en' })).toBe(
      'Infinite. Score 10. Best 20.',
    );
    expect(formatEndSummary({ runId: 'c2', mode: 'infinite', score: 10, best: 20, locale: 'zh' })).toBe(
      '无限模式。分数 10。最佳 20。',
    );
  });

  it('keeps the toggle in Settings under Sound, default off, with EN/zh labels and no storage key', () => {
    const soundStart = HTML.indexOf('data-group="sound"');
    const calmStart = HTML.indexOf('data-group="calm"');
    const toggle = HTML.indexOf('id="set-end-summary"');
    expect(soundStart).toBeGreaterThan(-1);
    expect(toggle).toBeGreaterThan(soundStart);
    expect(toggle).toBeLessThan(calmStart);
    const tag = HTML.slice(HTML.lastIndexOf('<input', toggle), HTML.indexOf('>', toggle) + 1);
    expect(tag).not.toMatch(/\bchecked\b/);
    expect(HTML).toContain('data-i18n="set.endSummary"');
    expect(HTML).toContain('data-i18n-aria="set.endSummary"');
    expect(t('set.endSummary', 'en')).toBe('Spoken end summary');
    expect(t('set.endSummary', 'zh')).toBe('朗读结算');
    expect(MODULE_SRC).not.toMatch(/localStorage|sessionStorage|readString|writeString|STORAGE_KEYS/);
    expect(SAVE_VERSION).toBe(3);
    expect(DEV_TOOLS_ENABLED).toBe(true);
    expect(HTML).toContain('id="sr-live"');
    expect(HTML).toContain('aria-live="polite"');
    expect(MODULE_SRC).not.toContain('role="alert"');
  });

  it('does not include names, room codes or dates in formatted sentences', () => {
    const cases = [
      formatEndSummary({ runId: 'x', mode: 'duel', score: 1200, best: 1200, locale: 'en' }),
      formatEndSummary({ runId: 'x', mode: 'duel', score: 1200, best: 1200, locale: 'zh' }),
      formatEndSummary({ runId: 'x', mode: 'daily', score: 1200, best: 1200, locale: 'en' }),
    ];
    for (const line of cases) {
      expect(line).not.toMatch(/\b[A-Z0-9]{4,}-[A-Z0-9]{4,}\b/);
      expect(line).not.toMatch(/\d{4}-\d{2}-\d{2}/);
      expect(line).not.toContain('room');
    }
  });
});
