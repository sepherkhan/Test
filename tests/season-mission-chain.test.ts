import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Game } from '../src/game/game';
import { AudioEngine } from '../src/game/audio';
import { DEV_TOOLS_ENABLED } from '../src/config/flags';
import { SAVE_VERSION } from '../src/game/save';
import {
  SEASON_CONFIG,
  SEASON_MAX_SPARKS,
  SEASON_TIER_SPARKS,
  SEASON_TIERS,
} from '../src/game/season';
import {
  SEASON_MISSIONS_KEY,
  SEASON_MISSION_COPY,
  SEASON_MISSION_IDS,
  SEASON_MISSION_TARGETS,
  claimSeasonMissionBadge,
  emptySeasonMissions,
  readSeasonMissions,
  recordSeasonMissionCampaignClear,
  seasonMissionBadge,
  seasonMissionView,
  syncSeasonMissions,
  type SeasonMissionsState,
} from '../src/game/seasonMissions';
import { SeasonUI } from '../src/ui/season';
import { setLang } from '../src/i18n';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS = readFileSync(path.join(ROOT, 'src/style.css'), 'utf8');
const MODULE_SOURCE = readFileSync(path.join(ROOT, 'src/game/seasonMissions.ts'), 'utf8');
const BODY = HTML.match(/<body[^>]*>([\s\S]*?)<\/body>/)?.[1] ?? '';
const MARKUP = BODY.replace(/<script[\s\S]*?<\/script>/g, '');

const DAY_MS = 86_400_000;
const BEFORE_S1 = Date.parse('2026-12-18T12:00:00+08:00');
const S1_START = Date.parse(SEASON_CONFIG.seasons[0].start);
const S1_END = Date.parse(SEASON_CONFIG.seasons[0].end);
const S1_GRACE_END = S1_END + SEASON_CONFIG.graceDays * DAY_MS;
const MID_S1 = Date.parse('2027-01-20T12:00:00+08:00');
const S2_START = Date.parse(SEASON_CONFIG.seasons[1].start);
const MID_S2 = Date.parse('2027-02-20T12:00:00+08:00');
const S2_END = Date.parse(SEASON_CONFIG.seasons[1].end);
const S2_GRACE_END = S2_END + SEASON_CONFIG.graceDays * DAY_MS;
const S2_GRACE_OPEN = S2_END + 3 * DAY_MS;
const S1_GRACE_OPEN = S2_START + DAY_MS;

let activeUI: SeasonUI | null = null;
let game: Game | null = null;

function stored(): SeasonMissionsState {
  return JSON.parse(window.localStorage.getItem(SEASON_MISSIONS_KEY) ?? 'null') as SeasonMissionsState;
}

function seedState(state: Partial<SeasonMissionsState>): void {
  window.localStorage.setItem(
    SEASON_MISSIONS_KEY,
    JSON.stringify({
      seasonId: 1,
      claimed: [],
      badge: false,
      progress: { sparks: 0, clears: 0, stars: 0, tier6: 0 },
      sparksBase: 0,
      earnedBadges: [],
      pendingGrace: null,
      ...state,
    }),
  );
}

function completeSeasonOne(): void {
  syncSeasonMissions(MID_S1, 0, undefined, 1600);
  for (let i = 0; i < 10; i++) {
    recordSeasonMissionCampaignClear(MID_S1, {
      clears: 1,
      stars: 3,
      sparksEarned: (i + 1) * 10,
      sparksBefore: i * 10,
    });
  }
}

function completeSeasonTwo(): void {
  syncSeasonMissions(MID_S2, 7000, undefined, 1600);
  for (let i = 0; i < 10; i++) {
    recordSeasonMissionCampaignClear(MID_S2, {
      clears: 1,
      stars: 3,
      sparksEarned: 7000 + (i + 1) * 10,
      sparksBefore: 7000 + i * 10,
    });
  }
}

function seasonMarkup(): string {
  return HTML.slice(HTML.indexOf('<section id="screen-season"'), HTML.indexOf('<!-- Skins shop -->'));
}

function mountSeasonUI() {
  document.body.innerHTML = seasonMarkup();
  const onClaim = vi.fn();
  const onBack = vi.fn();
  const onClaimMission = vi.fn();
  const ui = new SeasonUI({ onClaim, onBack, onClaimMission });
  activeUI = ui;
  return { ui, onClaim, onBack, onClaimMission };
}

function completeContextS1() {
  return { sparksEarned: 100, seasonPoints: 1600 };
}

function completeContextS2() {
  return { sparksEarned: 7100, seasonPoints: 1600 };
}

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id}`);
  return el as T;
}

function click(id: string): void {
  byId(id).click();
}

function dispose(): void {
  activeUI?.destroy();
  activeUI = null;
  if (game) {
    try {
      game.destroy();
    } catch {
      /* ignore */
    }
    game = null;
  }
  document.body.innerHTML = '';
  window.localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
}

function stubGameDom(): void {
  document.body.innerHTML = MARKUP;
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
    unobserve() {}
  });
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
    const noop = () => {};
    const gradient = () => ({ addColorStop: noop });
    return new Proxy(
      {
        measureText: (text: string) => ({ width: text.length * 8 }),
        createLinearGradient: gradient,
        createRadialGradient: gradient,
        createPattern: () => null,
        getLineDash: () => [],
        setTransform: noop,
        clearRect: noop,
        save: noop,
        restore: noop,
        translate: noop,
        rotate: noop,
        scale: noop,
        beginPath: noop,
        closePath: noop,
        moveTo: noop,
        lineTo: noop,
        arc: noop,
        arcTo: noop,
        ellipse: noop,
        quadraticCurveTo: noop,
        bezierCurveTo: noop,
        rect: noop,
        fill: noop,
        stroke: noop,
        fillRect: noop,
        strokeRect: noop,
        clip: noop,
        drawImage: noop,
        setLineDash: noop,
      },
      { get: (target, prop) => (prop in target ? target[prop as keyof typeof target] : noop), set: () => true },
    ) as unknown as CanvasRenderingContext2D;
  });
}

function freshMenu(): Game {
  stubGameDom();
  game = new Game();
  const g = game;
  if (g.debugState().screen === 'launch') click('btn-launch-start');
  expect(g.debugState().screen).toBe('menu');
  return g;
}

beforeEach(() => {
  window.localStorage.clear();
  document.body.innerHTML = '';
});

afterEach(() => {
  dispose();
});

describe('seasonal mission config, storage and old saves', () => {
  it('reads four missions, exact EN/zh copy and badges from SEASON_CONFIG with 900 tier SPARKS kept', () => {
    expect(SEASON_CONFIG.seasons.map((season) => season.id)).toEqual([1, 2]);
    expect(SEASON_MISSION_IDS).toEqual(['sparks100', 'clear10', 'star30', 'tier6']);
    expect(SEASON_MISSION_TARGETS).toEqual({ sparks100: 100, clear10: 10, star30: 30, tier6: 1600 });
    expect(SEASON_MISSION_TARGETS.tier6).toBe(SEASON_CONFIG.tiers[SEASON_CONFIG.tiers.length - 1].points);
    expect(SEASON_TIER_SPARKS).toEqual([40, 60, 100, 150, 220, 330]);
    expect(SEASON_TIER_SPARKS.reduce((a, b) => a + b, 0)).toBe(900);
    expect(SEASON_MAX_SPARKS).toBe(900);
    expect(SEASON_TIERS).toHaveLength(6);

    expect(seasonMissionBadge(1)).toMatchObject({
      nameEn: 'First Light Badge',
      nameZh: '初光徽章',
      descEn: 'Earned by finishing all Season 1 missions.',
      descZh: '完成第 1 赛季全部任务获得。',
    });
    expect(seasonMissionBadge(2)).toMatchObject({
      nameEn: 'Deep Tide Badge',
      nameZh: '潮汐徽章',
      descEn: 'Earned by finishing all Season 2 missions.',
      descZh: '完成第 2 赛季全部任务获得。',
    });
    expect(seasonMissionBadge(3)).toBeNull();

    expect(SEASON_MISSION_COPY.en.title).toBe('Season missions');
    expect(SEASON_MISSION_COPY.zh.title).toBe('赛季任务');
    expect(SEASON_MISSION_COPY.en.missions).toEqual({
      sparks100: 'Earn 100 SPARKS this season.',
      clear10: 'Clear 10 levels this season.',
      star30: 'Earn 30 stars this season.',
      tier6: 'Reach tier 6 this season.',
    });
    expect(SEASON_MISSION_COPY.zh.missions).toEqual({
      sparks100: '本赛季获得 100 火花。',
      clear10: '本赛季通关 10 个关卡。',
      star30: '本赛季获得 30 颗星。',
      tier6: '本赛季达到第 6 档。',
    });
    expect(SEASON_MISSION_COPY.en.completed).toBe('Completed');
    expect(SEASON_MISSION_COPY.zh.completed).toBe('已完成');
    expect(SEASON_MISSION_COPY.en.claim).toBe('Claim badge');
    expect(SEASON_MISSION_COPY.zh.claim).toBe('领取徽章');
    expect(SEASON_MISSION_COPY.en.earned).toBe('Badge earned');
    expect(SEASON_MISSION_COPY.zh.earned).toBe('已获得徽章');
    expect(SEASON_MISSION_COPY.en.progressLabel).toBe('Progress');
    expect(SEASON_MISSION_COPY.zh.progressLabel).toBe('进度');

    // Dates come only from SEASON_CONFIG; no fixed dates in the mission module.
    expect(S1_START).toBe(Date.parse(SEASON_CONFIG.seasons[0].start));
    expect(S1_END).toBe(Date.parse('2027-02-02T00:00:00+08:00'));
    expect(S1_GRACE_END).toBe(Date.parse('2027-02-09T00:00:00+08:00'));
    expect(S2_START).toBe(S1_END);
    expect(S2_END).toBe(Date.parse('2027-03-02T00:00:00+08:00'));
    expect(S2_GRACE_END).toBe(Date.parse('2027-03-09T00:00:00+08:00'));
    expect(MODULE_SOURCE).toContain('SEASON_CONFIG');
    expect(MODULE_SOURCE).not.toMatch(/2027-\d{2}-\d{2}/);
    expect(MODULE_SOURCE).not.toMatch(/2027/);

    expect(SAVE_VERSION).toBe(3);
    expect(DEV_TOOLS_ENABLED).toBe(true);
  });

  it('defaults old saves with no key cleanly, reads tier progress, writes nothing on read or before S1', () => {
    const read = readSeasonMissions(MID_S1, 5000);
    expect(read).toEqual({
      seasonId: 1,
      claimed: [],
      badge: false,
      progress: { sparks: 0, clears: 0, stars: 0, tier6: 0 },
      sparksBase: 5000,
      earnedBadges: [],
      pendingGrace: null,
    });
    expect(window.localStorage.length).toBe(0);
    const view = seasonMissionView(read, { sparksEarned: 5000, seasonPoints: 700 }, MID_S1);
    expect(view.rows.map((row) => [row.id, row.value, row.done])).toEqual([
      ['sparks100', 0, false],
      ['clear10', 0, false],
      ['star30', 0, false],
      ['tier6', 700, false],
    ]);
    expect(view.earned).toBe(false);
    expect(view.canClaim).toBe(false);

    // Before Season 1 starts, no key is written, so pre-season SPARKS cannot count later.
    const early = syncSeasonMissions(BEFORE_S1, 5000);
    expect(early.changed).toBe(false);
    expect(window.localStorage.getItem(SEASON_MISSIONS_KEY)).toBeNull();
    const opened = syncSeasonMissions(MID_S1, 5000);
    expect(opened.changed).toBe(true);
    expect(stored()).toEqual({
      seasonId: 1,
      claimed: [],
      badge: false,
      progress: { sparks: 0, clears: 0, stars: 0, tier6: 0 },
      sparksBase: 5000,
      earnedBadges: [],
      pendingGrace: null,
    });
    expect(seasonMissionView(opened.state, { sparksEarned: 5000, seasonPoints: 0 }, MID_S1).rows[0].value).toBe(0);
  });

  it('sanitizes malformed, inflated, unknown-id and unknown-season storage; missing counters give 0', () => {
    window.localStorage.setItem(SEASON_MISSIONS_KEY, '{bad json');
    expect(readSeasonMissions(MID_S1, 20).progress).toEqual({ sparks: 0, clears: 0, stars: 0, tier6: 0 });
    window.localStorage.setItem(
      SEASON_MISSIONS_KEY,
      JSON.stringify({
        seasonId: 1,
        claimed: ['unknown_badge', 'clear10', 'bogus', 'sparks100', 'clear10'],
        badge: true,
        progress: { sparks: 999, clears: 99, stars: -4 },
        sparksBase: 0,
      }),
    );
    const cleaned = readSeasonMissions(MID_S1, 100);
    expect(cleaned.progress).toEqual({ sparks: 100, clears: 10, stars: 0, tier6: 0 });
    expect(cleaned.claimed).toEqual(['sparks100', 'clear10']);
    expect(cleaned.badge).toBe(true);
    expect(cleaned.earnedBadges).toEqual(['season1_first_light_badge']);

    window.localStorage.setItem(
      SEASON_MISSIONS_KEY,
      JSON.stringify({
        seasonId: 99,
        claimed: ['sparks100', 'unknown'],
        badge: true,
        earnedBadges: ['unknown_badge', 'season1_first_light_badge'],
      }),
    );
    const reset = syncSeasonMissions(MID_S2, 100);
    expect(reset.reset).toBe(true);
    expect(reset.state.seasonId).toBe(2);
    expect(reset.state.progress).toEqual({ sparks: 0, clears: 0, stars: 0, tier6: 0 });
    expect(reset.state.claimed).toEqual([]);
    expect(reset.state.badge).toBe(false);
    expect(reset.state.earnedBadges).toEqual(['season1_first_light_badge']);
    expect(reset.state.pendingGrace).toBeNull();

    // Missing counters never crash and show 0 progress.
    window.localStorage.clear();
    const empty = emptySeasonMissions(MID_S1, 0);
    const view = seasonMissionView(empty, {} as { sparksEarned: number; seasonPoints: number }, MID_S1);
    expect(view.rows.map((row) => row.value)).toEqual([0, 0, 0, 0]);
    expect(view.allDone).toBe(false);
  });
});

describe('seasonal mission counts and caps', () => {
  it('counts sparks100 from the real earned SPARKS delta and caps at 100', () => {
    syncSeasonMissions(MID_S1, 500);
    expect(seasonMissionView(stored(), { sparksEarned: 540, seasonPoints: 0 }, MID_S1).rows[0]).toMatchObject({
      id: 'sparks100',
      value: 40,
      target: 100,
      progressLabel: '40 / 100',
      done: false,
    });
    expect(seasonMissionView(stored(), { sparksEarned: 600, seasonPoints: 0 }, MID_S1).rows[0]).toMatchObject({
      value: 100,
      done: true,
    });
    expect(seasonMissionView(stored(), { sparksEarned: 99999, seasonPoints: 0 }, MID_S1).rows[0]).toMatchObject({
      value: 100,
      done: true,
    });
    // A lower saved stat total never shows negative progress.
    window.localStorage.clear();
    syncSeasonMissions(MID_S1, 500);
    expect(seasonMissionView(stored(), { sparksEarned: 480, seasonPoints: 0 }, MID_S1).rows[0].value).toBe(0);
  });

  it('counts clear10 and star30 from real campaign events, ignores bad amounts, and caps each target', () => {
    syncSeasonMissions(MID_S1, 0);
    recordSeasonMissionCampaignClear(MID_S1, { clears: 1, stars: 2, sparksEarned: 0 });
    recordSeasonMissionCampaignClear(MID_S1, { clears: 1, stars: 0, sparksEarned: 0 });
    recordSeasonMissionCampaignClear(MID_S1, { clears: 1, stars: 1, sparksEarned: 0 });
    let view = seasonMissionView(stored(), { sparksEarned: 0, seasonPoints: 0 }, MID_S1);
    expect(view.rows[1]).toMatchObject({ id: 'clear10', value: 3, target: 10, progressLabel: '3 / 10', done: false });
    expect(view.rows[2]).toMatchObject({ id: 'star30', value: 3, target: 30, progressLabel: '3 / 30', done: false });

    recordSeasonMissionCampaignClear(MID_S1, { clears: 0, stars: -5, sparksEarned: 0 });
    recordSeasonMissionCampaignClear(MID_S1, { clears: Number.NaN, stars: Number.NaN, sparksEarned: 0 });
    expect(stored().progress).toEqual({ sparks: 0, clears: 3, stars: 3, tier6: 0 });

    for (let i = 0; i < 12; i++) {
      recordSeasonMissionCampaignClear(MID_S1, { clears: 1, stars: 4, sparksEarned: 0 });
    }
    view = seasonMissionView(stored(), { sparksEarned: 0, seasonPoints: 0 }, MID_S1);
    expect(view.rows[1].value).toBe(10);
    expect(view.rows[1].done).toBe(true);
    expect(view.rows[2].value).toBe(30);
    expect(view.rows[2].done).toBe(true);
    expect(stored().progress).toEqual({ sparks: 0, clears: 10, stars: 30, tier6: 0 });
  });

  it('counts tier6 from saved season points and caps at 1600', () => {
    const state = emptySeasonMissions(MID_S1, 0);
    expect(seasonMissionView(state, { sparksEarned: 0, seasonPoints: 1599 }, MID_S1).rows[3]).toMatchObject({
      id: 'tier6',
      value: 1599,
      target: 1600,
      progressLabel: '1599 / 1600',
      done: false,
    });
    expect(seasonMissionView(state, { sparksEarned: 0, seasonPoints: 1600 }, MID_S1).rows[3]).toMatchObject({
      value: 1600,
      done: true,
    });
    expect(seasonMissionView(state, { sparksEarned: 0, seasonPoints: 9999 }, MID_S1).rows[3].value).toBe(1600);
  });
});

describe('seasonal badge claim, grace window, one per season and rollover', () => {
  it('needs all four missions, writes claimed mission ids + badge true + 0 SPARKS, and claims once', () => {
    window.localStorage.setItem('unrelated.key', 'keep');
    window.localStorage.setItem('nd.st.seasonClaims', '{"1":{"50":1}}');
    syncSeasonMissions(MID_S1, 100);
    seedState({ seasonId: 1, progress: { sparks: 100, clears: 9, stars: 30, tier6: 1600 }, sparksBase: 0, claimed: [], badge: false });
    const notReady = claimSeasonMissionBadge(MID_S1, completeContextS1());
    expect(notReady).toMatchObject({ ok: false, reason: 'not_ready', sparks: 0 });
    expect(stored().claimed).toEqual([]);
    expect(stored().badge).toBe(false);

    seedState({ seasonId: 1, progress: { sparks: 100, clears: 10, stars: 30, tier6: 1600 }, sparksBase: 0, claimed: [], badge: false });
    const view = seasonMissionView(stored(), completeContextS1(), MID_S1);
    expect(view.allDone).toBe(true);
    expect(view.canClaim).toBe(true);
    expect(view.earned).toBe(false);
    expect(view.rows.map((row) => row.labelEn)).toEqual([
      'Earn 100 SPARKS this season.',
      'Clear 10 levels this season.',
      'Earn 30 stars this season.',
      'Reach tier 6 this season.',
    ]);
    expect(view.rows.map((row) => row.labelZh)).toEqual([
      '本赛季获得 100 火花。',
      '本赛季通关 10 个关卡。',
      '本赛季获得 30 颗星。',
      '本赛季达到第 6 档。',
    ]);
    expect(view.rows[1].ariaLabel).toContain(
      'Season missions. Clear 10 levels this season. Progress 10 of 10. Completed.',
    );
    expect(view.rows[1].ariaLabel).not.toContain('赛季任务');
    setLang('zh');
    try {
      expect(seasonMissionView(stored(), completeContextS1(), MID_S1).rows[1].ariaLabel).toBe(
        '赛季任务。本赛季通关 10 个关卡。进度 10 / 10。已完成。',
      );
    } finally {
      setLang('en');
    }

    const first = claimSeasonMissionBadge(MID_S1, completeContextS1());
    expect(first).toMatchObject({
      ok: true,
      badgeId: 'season1_first_light_badge',
      badgeEn: 'First Light Badge',
      badgeZh: '初光徽章',
      seasonId: 1,
      sparks: 0,
    });
    const after = stored();
    expect(after.seasonId).toBe(1);
    expect(after.claimed).toEqual(['sparks100', 'clear10', 'star30', 'tier6']);
    expect(after.badge).toBe(true);
    expect(after.progress).toEqual({ sparks: 100, clears: 10, stars: 30, tier6: 1600 });
    expect(after.earnedBadges).toEqual(['season1_first_light_badge']);
    expect(window.localStorage.getItem('unrelated.key')).toBe('keep');
    expect(window.localStorage.getItem('nd.st.seasonClaims')).toBe('{"1":{"50":1}}');

    const second = claimSeasonMissionBadge(MID_S1, completeContextS1());
    expect(second).toMatchObject({ ok: false, reason: 'already', sparks: 0 });
    expect(stored()).toEqual(after);
    const earnedView = seasonMissionView(stored(), completeContextS1(), MID_S1);
    expect(earnedView.earned).toBe(true);
    expect(earnedView.canClaim).toBe(false);
    expect(earnedView.badgeAriaLabel).toBe('First Light Badge. Badge earned.');
    expect(earnedView.badgeAriaLabel).not.toContain('初光徽章');
    setLang('zh');
    try {
      expect(seasonMissionView(stored(), completeContextS1(), MID_S1).badgeAriaLabel).toBe(
        '初光徽章。已获得徽章。',
      );
    } finally {
      setLang('en');
    }

    // Upcoming Season 1 never allows a badge claim.
    window.localStorage.clear();
    seedState({ seasonId: 1, progress: { sparks: 100, clears: 10, stars: 30, tier6: 1600 }, sparksBase: 0 });
    expect(claimSeasonMissionBadge(BEFORE_S1, completeContextS1())).toMatchObject({
      ok: false,
      reason: 'closed',
      sparks: 0,
    });
  });

  it('stops progress at season end but still allows a grace claim until the SEASON_CONFIG grace end', () => {
    // Partial S2 progress freezes at S2 end; events in grace add nothing.
    seedState({
      seasonId: 2,
      progress: { sparks: 40, clears: 4, stars: 5, tier6: 300 },
      sparksBase: 6960,
      claimed: [],
      badge: false,
    });
    const before = stored();
    recordSeasonMissionCampaignClear(S2_GRACE_OPEN, {
      clears: 1,
      stars: 3,
      sparksEarned: 99999,
      sparksBefore: 7040,
    });
    expect(stored().progress).toEqual(before.progress);
    const graceView = seasonMissionView(stored(), { sparksEarned: 99999, seasonPoints: 300 }, S2_GRACE_OPEN);
    expect(graceView.phase).toBe('grace');
    expect(graceView.rows.map((row) => row.value)).toEqual([40, 4, 5, 300]);
    expect(graceView.canClaim).toBe(false);

    // A completed chain can still claim during grace.
    window.localStorage.clear();
    completeSeasonTwo();
    expect(stored().progress).toEqual({ sparks: 100, clears: 10, stars: 30, tier6: 1600 });
    const atGrace = seasonMissionView(stored(), completeContextS2(), S2_GRACE_OPEN);
    expect(atGrace.phase).toBe('grace');
    expect(atGrace.allDone).toBe(true);
    expect(atGrace.canClaim).toBe(true);
    recordSeasonMissionCampaignClear(S2_GRACE_OPEN, { clears: 1, stars: 3, sparksEarned: 99999 });
    expect(stored().progress).toEqual({ sparks: 100, clears: 10, stars: 30, tier6: 1600 });
    const graceClaim = claimSeasonMissionBadge(S2_GRACE_OPEN, completeContextS2());
    expect(graceClaim).toMatchObject({ ok: true, badgeId: 'season2_deep_tide_badge', sparks: 0 });
    expect(stored().claimed).toEqual(['sparks100', 'clear10', 'star30', 'tier6']);
    expect(stored().badge).toBe(true);

    // After the grace end, claims close.
    seedState({
      seasonId: 2,
      progress: { sparks: 100, clears: 10, stars: 30, tier6: 1600 },
      sparksBase: 0,
      claimed: [],
      badge: false,
      earnedBadges: ['season1_first_light_badge'],
    });
    expect(claimSeasonMissionBadge(S2_GRACE_END - 1000, completeContextS2())).toMatchObject({ ok: true, sparks: 0 });
    seedState({
      seasonId: 2,
      progress: { sparks: 100, clears: 10, stars: 30, tier6: 1600 },
      sparksBase: 0,
      claimed: [],
      badge: false,
      earnedBadges: ['season1_first_light_badge'],
    });
    expect(claimSeasonMissionBadge(S2_GRACE_END, completeContextS2())).toMatchObject({
      ok: false,
      reason: 'closed',
      sparks: 0,
    });
    expect(stored().badge).toBe(false);
  });

  it('keeps a completed unclaimed S1 chain claimable through S1 grace after S2 rollover, then drops it', () => {
    completeSeasonOne();
    const rolled = syncSeasonMissions(S1_GRACE_OPEN, 7000);
    expect(rolled.reset).toBe(true);
    expect(rolled.state.seasonId).toBe(2);
    expect(rolled.state.progress).toEqual({ sparks: 0, clears: 0, stars: 0, tier6: 0 });
    expect(rolled.state.earnedBadges).toEqual([]);
    expect(rolled.state.pendingGrace).toEqual({ seasonId: 1, badgeId: 'season1_first_light_badge' });
    const view = seasonMissionView(rolled.state, { sparksEarned: 7000, seasonPoints: 0 }, S1_GRACE_OPEN);
    expect(view.seasonId).toBe(2);
    expect(view.rows.every((row) => row.value === 0 && !row.done)).toBe(true);
    expect(view.pendingGrace).toMatchObject({
      seasonId: 1,
      canClaim: true,
      badge: {
        nameEn: 'First Light Badge',
        nameZh: '初光徽章',
        descEn: 'Earned by finishing all Season 1 missions.',
        descZh: '完成第 1 赛季全部任务获得。',
      },
    });

    const claim = claimSeasonMissionBadge(S1_GRACE_OPEN, { sparksEarned: 7000, seasonPoints: 0 });
    expect(claim).toMatchObject({
      ok: true,
      badgeId: 'season1_first_light_badge',
      badgeEn: 'First Light Badge',
      badgeZh: '初光徽章',
      seasonId: 1,
      sparks: 0,
    });
    const after = stored();
    expect(after.seasonId).toBe(2);
    expect(after.claimed).toEqual([]);
    expect(after.badge).toBe(false);
    expect(after.progress).toEqual({ sparks: 0, clears: 0, stars: 0, tier6: 0 });
    expect(after.pendingGrace).toBeNull();
    expect(after.earnedBadges).toEqual(['season1_first_light_badge']);
    expect(claimSeasonMissionBadge(S1_GRACE_OPEN, { sparksEarned: 7000, seasonPoints: 0 })).toMatchObject({
      ok: false,
      reason: 'not_ready',
      sparks: 0,
    });
    expect(
      claimSeasonMissionBadge(S1_GRACE_OPEN, { sparksEarned: 7000, seasonPoints: 0 }, undefined, 1),
    ).toMatchObject({ ok: false, reason: 'already', sparks: 0 });

    // Explicit S1 grace claim leaves active S2 progress, claimed guard and badge untouched.
    window.localStorage.clear();
    completeSeasonOne();
    syncSeasonMissions(S1_GRACE_OPEN, 7000);
    recordSeasonMissionCampaignClear(S1_GRACE_OPEN, { clears: 1, stars: 2, sparksEarned: 7020, sparksBefore: 7000 });
    syncSeasonMissions(S1_GRACE_OPEN, 7020, undefined, 100);
    const beforeS2 = stored();
    expect(beforeS2.progress).toEqual({ sparks: 20, clears: 1, stars: 2, tier6: 100 });
    const explicit = claimSeasonMissionBadge(S1_GRACE_OPEN, { sparksEarned: 7020, seasonPoints: 100 }, undefined, 1);
    expect(explicit).toMatchObject({ ok: true, badgeId: 'season1_first_light_badge', seasonId: 1, sparks: 0 });
    const afterExplicit = stored();
    expect(afterExplicit.seasonId).toBe(2);
    expect(afterExplicit.claimed).toEqual([]);
    expect(afterExplicit.badge).toBe(false);
    expect(afterExplicit.progress).toEqual(beforeS2.progress);
    expect(afterExplicit.pendingGrace).toBeNull();
    expect(afterExplicit.earnedBadges).toEqual(['season1_first_light_badge']);

    // After S1 grace ends, the pending claim state is dropped and both claim paths fail closed.
    window.localStorage.clear();
    completeSeasonOne();
    const open = syncSeasonMissions(S1_GRACE_OPEN, 7000);
    expect(open.state.pendingGrace).not.toBeNull();
    const closed = syncSeasonMissions(S1_GRACE_END, 7000);
    expect(closed.state.pendingGrace).toBeNull();
    expect(closed.state.earnedBadges).toEqual([]);
    expect(stored().pendingGrace).toBeNull();
    const closedView = seasonMissionView(closed.state, { sparksEarned: 7000, seasonPoints: 0 }, S1_GRACE_END);
    expect(closedView.pendingGrace).toBeNull();
    expect(closedView.earned).toBe(false);
    expect(closedView.canClaim).toBe(false);
    expect(claimSeasonMissionBadge(S1_GRACE_END, { sparksEarned: 7000, seasonPoints: 0 })).toMatchObject({
      ok: false,
      reason: 'not_ready',
      sparks: 0,
    });
    expect(
      claimSeasonMissionBadge(S1_GRACE_END, { sparksEarned: 7000, seasonPoints: 0 }, undefined, 1),
    ).toMatchObject({ ok: false, reason: 'closed', sparks: 0 });
    expect(stored().pendingGrace).toBeNull();
    expect(stored().earnedBadges).toEqual([]);
  });

  it('resets chain progress and current badge on rollover, keeps S1 badge owned in S2, and allows S2 badge once', () => {
    completeSeasonOne();
    const s1 = claimSeasonMissionBadge(MID_S1, completeContextS1());
    expect(s1.ok).toBe(true);

    const rolled = syncSeasonMissions(MID_S2, 7000);
    expect(rolled.reset).toBe(true);
    expect(rolled.state.seasonId).toBe(2);
    expect(rolled.state.progress).toEqual({ sparks: 0, clears: 0, stars: 0, tier6: 0 });
    expect(rolled.state.sparksBase).toBe(7000);
    expect(rolled.state.badge).toBe(false);
    expect(rolled.state.claimed).toEqual([]);
    expect(rolled.state.earnedBadges).toEqual(['season1_first_light_badge']);
    expect(rolled.state.pendingGrace).toBeNull();
    const s2View = seasonMissionView(rolled.state, { sparksEarned: 7000, seasonPoints: 0 }, MID_S2);
    expect(s2View.badge).toMatchObject({
      nameEn: 'Deep Tide Badge',
      nameZh: '潮汐徽章',
      descEn: 'Earned by finishing all Season 2 missions.',
      descZh: '完成第 2 赛季全部任务获得。',
    });
    expect(s2View.earned).toBe(false);
    expect(s2View.rows.every((row) => row.value === 0 && !row.done)).toBe(true);
    expect(s2View.earnedBadges.map((badge) => badge.nameEn)).toEqual(['First Light Badge']);

    completeSeasonTwo();
    const s2Claim = claimSeasonMissionBadge(MID_S2, completeContextS2());
    expect(s2Claim).toMatchObject({ ok: true, badgeId: 'season2_deep_tide_badge', sparks: 0 });
    expect(stored().claimed).toEqual(['sparks100', 'clear10', 'star30', 'tier6']);
    expect(stored().badge).toBe(true);
    expect(stored().earnedBadges).toEqual(['season1_first_light_badge', 'season2_deep_tide_badge']);
    expect(claimSeasonMissionBadge(MID_S2, { sparksEarned: 7200, seasonPoints: 1600 })).toMatchObject({
      ok: false,
      reason: 'already',
    });
    expect(stored().claimed).toEqual(['sparks100', 'clear10', 'star30', 'tier6']);

    // Unclaimed progress is discarded on rollover, never turned into a badge.
    window.localStorage.clear();
    completeSeasonOne();
    const lost = syncSeasonMissions(MID_S2, 500);
    expect(lost.reset).toBe(true);
    expect(lost.state.claimed).toEqual([]);
    expect(lost.state.badge).toBe(false);
    expect(lost.state.progress).toEqual({ sparks: 0, clears: 0, stars: 0, tier6: 0 });
    expect(lost.state.earnedBadges).toEqual([]);
    expect(lost.state.pendingGrace).toBeNull();
    expect(claimSeasonMissionBadge(MID_S2, { sparksEarned: 500, seasonPoints: 0 })).toMatchObject({
      ok: false,
      reason: 'not_ready',
    });
  });

  it('uses the pre-event SPARKS baseline if a real clear is the first event of a new season', () => {
    seedState({
      seasonId: 1,
      claimed: ['sparks100', 'clear10', 'star30', 'tier6'],
      badge: true,
      progress: { sparks: 100, clears: 10, stars: 30, tier6: 1600 },
      sparksBase: 0,
      earnedBadges: ['season1_first_light_badge'],
    });
    const next = recordSeasonMissionCampaignClear(MID_S2, {
      clears: 1,
      stars: 2,
      sparksEarned: 520,
      sparksBefore: 500,
    });
    expect(next.seasonId).toBe(2);
    expect(next.progress).toEqual({ sparks: 20, clears: 1, stars: 2, tier6: 0 });
    expect(next.sparksBase).toBe(500);
    expect(next.badge).toBe(false);
    expect(next.claimed).toEqual([]);
    expect(next.earnedBadges).toEqual(['season1_first_light_badge']);
    expect(next.pendingGrace).toBeNull();
    const view = seasonMissionView(next, { sparksEarned: 520, seasonPoints: 100 }, MID_S2);
    expect(view.rows[0].value).toBe(20);
  });
});

describe('seasonal mission UI and static CSS', () => {
  it('renders exact EN/zh titles, badge copy, rows, progress, Completed, claim and earned states', () => {
    const { ui, onClaimMission } = mountSeasonUI();
    seedState({
      seasonId: 1,
      progress: { sparks: 100, clears: 7, stars: 10, tier6: 0 },
      sparksBase: 0,
    });
    ui.render(
      { id: 1, points: 1000, best: 1000, claimed: [], rollover: null },
      MID_S1,
      { seasons: 0, seasonClaims: 0, seasonBest: 0 },
      {},
      {},
      seasonMissionView(stored(), { sparksEarned: 100, seasonPoints: 1000 }, MID_S1),
    );
    expect(byId('season-missions-title-en').textContent).toBe('Season missions');
    expect(byId('season-missions-title-zh').textContent).toBe('赛季任务');
    expect(byId('season-missions-badge-en').textContent).toBe('First Light Badge');
    expect(byId('season-missions-badge-zh').textContent).toBe('初光徽章');
    expect(byId('season-missions-desc-en').textContent).toBe('Earned by finishing all Season 1 missions.');
    expect(byId('season-missions-desc-zh').textContent).toBe('完成第 1 赛季全部任务获得。');
    const rows = Array.from(document.querySelectorAll<HTMLElement>('#season-missions-list .season-mission-row'));
    expect(rows.map((row) => row.dataset.mission)).toEqual(['sparks100', 'clear10', 'star30', 'tier6']);
    expect(rows.map((row) => row.dataset.done)).toEqual(['true', 'false', 'false', 'false']);
    expect(rows[3].querySelector('.season-mission-row__progress-text')?.textContent).toBe('1000 / 1600');
    expect(rows[0].querySelector('.season-mission-row__label-en')?.textContent).toBe('Earn 100 SPARKS this season.');
    expect(rows[0].querySelector('.season-mission-row__label-zh')?.textContent).toBe('本赛季获得 100 火花。');
    expect(rows[1].querySelector('.season-mission-row__progress-text')?.textContent).toBe('7 / 10');
    expect(rows[1].querySelector('.season-mission-row__done-en')).toBeNull();
    expect(rows[0].querySelector('.season-mission-row__done-en')?.textContent).toBe('Completed');
    expect(rows[0].querySelector('.season-mission-row__done-zh')?.textContent).toBe('已完成');
    expect(rows[0].getAttribute('aria-label')).toContain(
      'Season missions. Earn 100 SPARKS this season. Progress 100 of 100. Completed.',
    );
    expect(rows[0].getAttribute('aria-label')).not.toContain('赛季任务');
    const btn = byId<HTMLButtonElement>('btn-season-mission-claim');
    expect(btn.hidden).toBe(false);
    expect(btn.disabled).toBe(true);
    expect(btn.dataset.state).toBe('progress');
    expect(btn.textContent).toContain('Claim badge');
    expect(btn.textContent).toContain('领取徽章');
    expect(byId('season-missions').textContent).not.toMatch(/\+\s*\d+\s*(?:SPARKS|火花)|reward|奖励/i);

    // Complete all four: one enabled claim button, Completed lines in both languages.
    seedState({
      seasonId: 1,
      progress: { sparks: 100, clears: 10, stars: 30, tier6: 1600 },
      sparksBase: 0,
    });
    ui.render(
      { id: 1, points: 1600, best: 1600, claimed: [], rollover: null },
      MID_S1,
      { seasons: 0, seasonClaims: 0, seasonBest: 0 },
      {},
      {},
      seasonMissionView(stored(), completeContextS1(), MID_S1),
    );
    const doneRows = Array.from(document.querySelectorAll<HTMLElement>('#season-missions-list .season-mission-row'));
    expect(doneRows.map((row) => row.dataset.done)).toEqual(['true', 'true', 'true', 'true']);
    expect(doneRows[1].querySelector('.season-mission-row__progress-text')?.textContent).toBe('10 / 10');
    expect(doneRows[1].querySelector('.season-mission-row__done-en')?.textContent).toBe('Completed');
    expect(doneRows[1].querySelector('.season-mission-row__done-zh')?.textContent).toBe('已完成');
    const claimBtn = byId<HTMLButtonElement>('btn-season-mission-claim');
    expect(claimBtn.hidden).toBe(false);
    expect(claimBtn.disabled).toBe(false);
    expect(claimBtn.dataset.state).toBe('claimable');
    expect(claimBtn.textContent).toContain('Claim badge');
    expect(claimBtn.textContent).toContain('领取徽章');
    claimBtn.click();
    expect(onClaimMission).toHaveBeenCalledTimes(1);

    // Earned state: static "Badge earned", no button, no second click handler.
    const earnedState: SeasonMissionsState = {
      ...stored(),
      claimed: [...SEASON_MISSION_IDS],
      badge: true,
      earnedBadges: ['season1_first_light_badge'],
    };
    ui.render(
      { id: 1, points: 1600, best: 1600, claimed: [], rollover: null },
      MID_S1,
      { seasons: 0, seasonClaims: 0, seasonBest: 0 },
      {},
      {},
      seasonMissionView(earnedState, completeContextS1(), MID_S1),
    );
    const earnedBtn = byId<HTMLButtonElement>('btn-season-mission-claim');
    expect(earnedBtn.hidden).toBe(true);
    expect(earnedBtn.dataset.state).toBe('earned');
    const badgeState = byId('season-missions-badge-state');
    expect(badgeState.hidden).toBe(false);
    expect(byId('season-missions-badge-state-en').textContent).toBe('Badge earned');
    expect(byId('season-missions-badge-state-zh').textContent).toBe('已获得徽章');
    expect(document.querySelector('.season-missions__badge')?.getAttribute('aria-label')).toBe(
      'First Light Badge. Badge earned.',
    );
    expect(byId('season-missions-earned').hidden).toBe(false);
    expect(byId('season-missions-earned-en').textContent).toBe('Badge earned: First Light Badge');
    expect(byId('season-missions-earned-zh').textContent).toBe('已获得徽章：初光徽章');
    claimBtn.click();
    expect(onClaimMission).toHaveBeenCalledTimes(1);
    ui.announceMission({
      ok: true,
      badgeId: 'season1_first_light_badge',
      badgeEn: 'First Light Badge',
      badgeZh: '初光徽章',
      seasonId: 1,
      sparks: 0,
    });
    expect(byId('season-status').textContent).toBe('Badge earned');
    expect(byId('season-status').textContent).not.toContain('已获得徽章');

    // S2: empty chain, new badge name/description, S1 badge still owned (no S2 button until complete).
    const s2State: SeasonMissionsState = {
      seasonId: 2,
      claimed: [],
      badge: false,
      progress: { sparks: 0, clears: 0, stars: 0, tier6: 0 },
      sparksBase: 0,
      earnedBadges: ['season1_first_light_badge'],
      pendingGrace: null,
    };
    ui.render(
      { id: 2, points: 0, best: 0, claimed: [], rollover: null },
      MID_S2,
      { seasons: 0, seasonClaims: 0, seasonBest: 0 },
      {},
      {},
      seasonMissionView(s2State, { sparksEarned: 0, seasonPoints: 0 }, MID_S2),
    );
    expect(byId('season-missions-badge-en').textContent).toBe('Deep Tide Badge');
    expect(byId('season-missions-badge-zh').textContent).toBe('潮汐徽章');
    expect(byId('season-missions-desc-en').textContent).toBe('Earned by finishing all Season 2 missions.');
    expect(byId('season-missions-desc-zh').textContent).toBe('完成第 2 赛季全部任务获得。');
    expect(byId('season-missions-list').textContent).toContain('0 / 100');
    const s2Btn = byId<HTMLButtonElement>('btn-season-mission-claim');
    expect(s2Btn.hidden).toBe(false);
    expect(s2Btn.disabled).toBe(true);
    expect(s2Btn.dataset.state).toBe('progress');
    expect(s2Btn.textContent).toContain('Claim badge');
    expect(byId('season-missions-badge-state').hidden).toBe(true);
    expect(byId('season-missions-earned-en').textContent).toBe('Badge earned: First Light Badge');
    expect(byId('season-missions-earned-zh').textContent).toBe('已获得徽章：初光徽章');
  });

  it('shows the past-season grace badge claim during S1 grace and hides it after grace ends', () => {
    const { ui, onClaimMission } = mountSeasonUI();
    const s2Pending: SeasonMissionsState = {
      seasonId: 2,
      claimed: [],
      badge: false,
      progress: { sparks: 0, clears: 0, stars: 0, tier6: 0 },
      sparksBase: 7000,
      earnedBadges: [],
      pendingGrace: { seasonId: 1, badgeId: 'season1_first_light_badge' },
    };
    ui.render(
      { id: 2, points: 0, best: 0, claimed: [], rollover: null },
      S1_GRACE_OPEN,
      { seasons: 0, seasonClaims: 0, seasonBest: 0 },
      {},
      {},
      seasonMissionView(s2Pending, { sparksEarned: 7000, seasonPoints: 0 }, S1_GRACE_OPEN),
    );
    expect(byId('season-missions-badge-en').textContent).toBe('Deep Tide Badge');
    const grace = byId('season-missions-grace');
    expect(grace.hidden).toBe(false);
    expect(byId('season-missions-grace-badge-en').textContent).toBe('First Light Badge');
    expect(byId('season-missions-grace-badge-zh').textContent).toBe('初光徽章');
    expect(byId('season-missions-grace-desc-en').textContent).toBe('Earned by finishing all Season 1 missions.');
    expect(byId('season-missions-grace-desc-zh').textContent).toBe('完成第 1 赛季全部任务获得。');
    const graceBtn = byId<HTMLButtonElement>('btn-season-mission-grace-claim');
    expect(graceBtn.hidden).toBe(false);
    expect(graceBtn.disabled).toBe(false);
    expect(graceBtn.dataset.state).toBe('claimable');
    expect(graceBtn.textContent).toContain('Claim badge');
    expect(graceBtn.textContent).toContain('领取徽章');
    expect(byId('season-missions').textContent).not.toMatch(/\+\s*\d+\s*(?:SPARKS|火花)|reward|奖励/i);
    graceBtn.click();
    expect(onClaimMission).toHaveBeenCalledTimes(1);
    expect(onClaimMission).toHaveBeenCalledWith(1);
    const currentBtn = byId<HTMLButtonElement>('btn-season-mission-claim');
    expect(currentBtn.disabled).toBe(true);
    currentBtn.click();
    expect(onClaimMission).toHaveBeenCalledTimes(1);

    // After S1 grace ends, no pending grace block is rendered and nothing calls claim.
    const closedState: SeasonMissionsState = { ...s2Pending, pendingGrace: null };
    ui.render(
      { id: 2, points: 0, best: 0, claimed: [], rollover: null },
      S1_GRACE_END,
      { seasons: 0, seasonClaims: 0, seasonBest: 0 },
      {},
      {},
      seasonMissionView(closedState, { sparksEarned: 7000, seasonPoints: 0 }, S1_GRACE_END),
    );
    expect(byId('season-missions-grace').hidden).toBe(true);
    expect(byId('btn-season-mission-grace-claim').hidden).toBe(true);
    expect(byId<HTMLButtonElement>('btn-season-mission-grace-claim').disabled).toBe(true);
    expect(document.querySelector('#season-missions')?.textContent).not.toContain('First Light Badge');
    graceBtn.click();
    expect(onClaimMission).toHaveBeenCalledTimes(1);
  });

  it('keeps the mission card below the tier track, 720 px max, calm, touch sized, non-red and motion-free', () => {
    const seasonListAt = HTML.indexOf('id="season-list"');
    const missionsAt = HTML.indexOf('id="season-missions"');
    const missionsTagAt = HTML.lastIndexOf('<section', missionsAt);
    const archiveAt = HTML.indexOf('id="season-archive"');
    const historyAt = HTML.indexOf('class="season-history"');
    expect(seasonListAt).toBeGreaterThan(0);
    expect(missionsAt).toBeGreaterThan(seasonListAt);
    expect(archiveAt).toBeGreaterThan(missionsAt);
    expect(historyAt).toBeGreaterThan(archiveAt);
    // Directly below the tier track: the only markup between the two is the closing </ul>.
    const between = HTML.slice(HTML.indexOf('id="season-list"'), missionsTagAt);
    expect(between.trim().endsWith('</ul>')).toBe(true);

    const start = HTML.indexOf('<section id="season-missions"');
    const end = HTML.indexOf('</section>', start) + '</section>'.length;
    const html = HTML.slice(start, end);
    expect(html.length).toBeGreaterThan(100);
    expect(html).not.toContain('<img');
    expect(html).toContain('<svg');
    expect(html).not.toMatch(/countdown|timer|tick|clock|setInterval|setTimeout|last chance/i);
    expect(html).toContain('lang="zh-CN"');
    expect(html).toContain('aria-label="Season missions."');
    expect(html).not.toContain('aria-label="Season missions. · 赛季任务。"');

    expect(CSS).toContain('.card--season {\n  width: min(100%, 720px);');
    expect(CSS).toContain('.season-mission-claim {\n  width: 100%;\n  min-width: 0;\n  min-height: 48px;');
    const cssStart = CSS.indexOf('.season-missions {');
    const cssEnd = CSS.indexOf('@media (max-width: 640px) {', cssStart);
    const css = CSS.slice(cssStart, cssEnd);
    expect(css).toContain('overflow-wrap: anywhere');
    expect(css).toContain('flex-wrap: wrap');
    expect(css).toContain('min-width: 0');
    expect(css).toContain('min-height: 48px');
    expect(css).not.toMatch(/\b(?:animation|transition)\s*:/);
    expect(css).not.toMatch(/\bred\b|#ff0000\b|#f00\b|rgb\(\s*255\s*,\s*0\s*,\s*0\s*\)/i);
    expect(MODULE_SOURCE).not.toContain('nd.st.seasons');
    expect(MODULE_SOURCE).not.toContain('nd.st.seasonClaims');
  });
});

describe('seasonal mission chain in the real game', () => {
  it('counts real campaign clears/stars, ignores practice, claims once for 0 SPARKS with no sound or save change', () => {
    const g = freshMenu();
    g.debugSetNow(MID_S1);
    expect(window.localStorage.getItem(SEASON_MISSIONS_KEY)).not.toBeNull();
    expect(stored().progress).toEqual({ sparks: 0, clears: 0, stars: 0, tier6: 0 });

    // One boss clear, then practice on the same level: practice never adds a clear or star.
    g.debugStartLevel(15);
    g.debugWin(100000);
    expect(g.debugState().screen).toBe('clear');
    expect(stored().progress.clears).toBe(1);
    expect(stored().progress.stars).toBe(3);
    expect(g.debugStartPractice(15)).toBe(true);
    expect(g.debugPracticeFinish(5000, true)).toBe(true);
    expect(g.debugState().screen).toBe('practice-result');
    expect(stored().progress.clears).toBe(1);
    expect(stored().progress.stars).toBe(3);

    // Nine more campaign levels: 10 clears and 30 new stars.
    for (let level = 1; level <= 9; level++) {
      g.debugStartLevel(level);
      expect(g.debugState().screen).toBe('playing');
      g.debugWin(100000);
      expect(g.debugState().screen).toBe('clear');
    }
    expect(stored().progress).toEqual({ sparks: 100, clears: 10, stars: 30, tier6: 0 });

    // Real season points reach tier 6 through the existing season play API.
    (g as unknown as { save: { addSeasonPlay(points: number, now: number): unknown } }).save.addSeasonPlay(1600, MID_S1);

    // Practice then back to menu opens the Season screen.
    expect(g.debugStartPractice(15)).toBe(true);
    expect(g.debugPracticeFinish(5000, true)).toBe(true);
    click('btn-practice-back');
    expect(g.debugState().screen).toBe('levels');
    click('btn-levels-close');
    expect(g.debugState().screen).toBe('menu');
    click('btn-season');
    expect(g.debugState().screen).toBe('season');

    const rows = Array.from(document.querySelectorAll<HTMLElement>('#season-missions-list .season-mission-row'));
    expect(rows.map((row) => row.dataset.done)).toEqual(['true', 'true', 'true', 'true']);
    expect(rows[0].querySelector('.season-mission-row__progress-text')?.textContent).toBe('100 / 100');
    expect(rows[1].querySelector('.season-mission-row__progress-text')?.textContent).toBe('10 / 10');
    expect(rows[2].querySelector('.season-mission-row__progress-text')?.textContent).toBe('30 / 30');
    expect(rows[3].querySelector('.season-mission-row__progress-text')?.textContent).toBe('1600 / 1600');

    const beforeSave = JSON.stringify(g.debugState().save);
    const before = g.debugState().save;
    const btn = byId<HTMLButtonElement>('btn-season-mission-claim');
    expect(btn.hidden).toBe(false);
    expect(btn.disabled).toBe(false);
    const playSpy = vi.spyOn(AudioEngine.prototype, 'play');
    playSpy.mockClear();
    btn.click();

    const after = g.debugState().save;
    expect(after.sparks).toBe(before.sparks);
    expect(after.stats.sparksEarned).toBe(before.stats.sparksEarned);
    expect(after.v).toBe(3);
    expect(after.badges).toEqual(before.badges);
    expect(after.season).toEqual(before.season);
    expect(SEASON_MAX_SPARKS).toBe(900);
    expect(JSON.stringify(after)).toBe(beforeSave);
    expect(playSpy).not.toHaveBeenCalled();
    expect(stored().claimed).toEqual(['sparks100', 'clear10', 'star30', 'tier6']);
    expect(stored().badge).toBe(true);
    expect(stored().earnedBadges).toEqual(['season1_first_light_badge']);
    expect(byId('season-missions-badge-en').textContent).toBe('First Light Badge');
    expect(byId('season-missions-badge-zh').textContent).toBe('初光徽章');
    const afterBtn = byId<HTMLButtonElement>('btn-season-mission-claim');
    expect(afterBtn.hidden).toBe(true);
    expect(byId('season-missions-badge-state').hidden).toBe(false);
    expect(byId('season-missions-badge-state-en').textContent).toBe('Badge earned');
    expect(byId('season-missions-badge-state-zh').textContent).toBe('已获得徽章');
    expect(byId('season-status').textContent).toContain('Badge earned');
    expect(byId('season-status').textContent).not.toContain('已获得徽章');
    // A second click on the hidden button never awards twice or pays SPARKS.
    afterBtn.click();
    expect(JSON.stringify(g.debugState().save)).toBe(beforeSave);
    expect(stored().earnedBadges).toEqual(['season1_first_light_badge']);

    // Rollover to S2: empty chain, S1 badge stays owned, no S2 badge yet.
    g.debugSetNow(MID_S2);
    expect(stored().seasonId).toBe(2);
    expect(stored().progress).toEqual({ sparks: 0, clears: 0, stars: 0, tier6: 0 });
    expect(stored().badge).toBe(false);
    expect(stored().claimed).toEqual([]);
    expect(stored().earnedBadges).toEqual(['season1_first_light_badge']);
    expect(stored().pendingGrace).toBeNull();
    expect(byId('season-missions-badge-en').textContent).toBe('Deep Tide Badge');
    expect(byId('season-missions-badge-zh').textContent).toBe('潮汐徽章');
    expect(byId('season-missions-list').textContent).toContain('0 / 100');
    expect(byId('season-missions-earned-en').textContent).toBe('Badge earned: First Light Badge');
    expect(byId('season-missions-earned-zh').textContent).toBe('已获得徽章：初光徽章');
    const s2Btn = byId<HTMLButtonElement>('btn-season-mission-claim');
    expect(s2Btn.hidden).toBe(false);
    expect(s2Btn.disabled).toBe(true);
  });
});
