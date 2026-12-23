import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { SaveStore, VOLUME_DEFAULT } from '../src/game/save';
import { t } from '../src/game/strings';
import { GameEngine } from '../src/game/engine';
import { AudioEngine } from '../src/game/audio';
import { CALM_CUE_TONES, CALM_SOUND_SPEC, UI_CLICK_PEAK, isCalmCueTone } from '../src/game/cues';
import { buildSnapshot, type BoardRow } from '../src/game/leaderboard';
import { validateSubmission } from '../hosting/leaderboard-rules.js';

const HTML = readFileSync(path.resolve('index.html'), 'utf8');
const CSS = readFileSync(path.resolve('src/style.css'), 'utf8');

const OLD_SAVE = {
  v: 1,
  best: 1200,
  sparks: 345,
  sparksAt: 1765800000000,
  owned: ['ship-starhopper'],
  skin: 'ship-starhopper',
  skinAt: 1765800000000,
  theme: 'midnight',
  themeAt: 1765800000000,
  daily: [],
  dailyHub: { claims: [], streak: 0, lastStreakDate: '', activity: { level: '', crate: '', quick: '' } },
  sound: true,
  soundAt: 1765800000000,
  music: true,
  musicAt: 0,
  volume: 55,
  volumeAt: 1765800000000,
  ballSpeed: 100,
  ballSpeedAt: 1765800000000,
  controls: 'drag',
  controlsAt: 1765800000000,
  leftHanded: false,
  leftHandedAt: 1765800000000,
  shake: 'full',
  shakeAt: 1765800000000,
  reduceMotion: null,
  reduceMotionAt: 1765800000000,
  haptics: true,
  hapticsAt: 1765800000000,
  premiumPity: 0,
  premiumPityAt: 0,
  onboarded: true,
  onboardedAt: 1,
  badges: [],
  badgeMigration: 1,
  stats: {
    runs: 0,
    streak: 0,
    bestStreak: 0,
    lastPlayDate: '',
    matches: 0,
    wins: 0,
    sparksEarned: 0,
    bestScore: 0,
    dailyDaysClaimed: 0,
    lastDailyClaimDay: '',
    streakBest: 0,
    flawlessClears: 0,
    revivesUsed: 0,
    quickWins: 0,
    infiniteBestTime: 0,
    ticketRuns: 0,
  },
  updatedAt: 1765800000000,
};

const EXPECTED_STATS = {
  ...OLD_SAVE.stats,
  hazardsDodged: 0,
  bestCombo: 0,
  cratesOpened: 0,
  duelsFinished: 0,
  seasonBestPoints: 0,
  weeklyBestRank: 0,
  ticketBestLevel: 0,
  ticketInfiniteBestTime: 0,
  skinsOwned: 0,
  cratesTouched: 0,
  epicPlusOwned: 0,
  fullCrateCount: 0,
  dailyQuestsDone: 0,
  weeklyTop10Count: 0,
  weeklyTop1Count: 0,
  seasonBestTier: 0,
  seasonTierCount: 0,
  calmRunsDone: 0,
  boss1Cleared: false,
  boss2Cleared: false,
  boss3Cleared: false,
  boss4Cleared: false,
  levelBestCleared: 0,
  infBestMs: 0,
  quickRoundsDone: 0,
  duelPowerupsUsed: 0,
  calmRuns: 0,
  weeklyPosts: 0,
  seasonClaims: 0,
  guideDone: 0,
  levelSelectReach: 0,
};

function seedSave(overrides: Record<string, unknown> = {}) {
  const save = { ...OLD_SAVE, ...overrides };
  window.localStorage.setItem('neonDodge.save', JSON.stringify(save));
  window.localStorage.setItem('neonDodge.save.backup', JSON.stringify(save));
}

beforeEach(() => window.localStorage.clear());
afterEach(() => window.localStorage.clear());

describe('calm play: save defaults, migration and repeat load', () => {
  it('old saves missing the keys get the calm defaults without changing SPARKS or stats, and repeat load changes nothing', () => {
    seedSave();
    const first = new SaveStore();
    const s = first.current;
    expect(s.calmPlay).toBe(false);
    expect(s.softerFx).toBe(false);
    expect(s.stillBg).toBe(false);
    expect(s.steadyField).toBe(false);
    expect(s.mute).toBe(false);
    expect(s.bestSteady).toBe(0);
    expect(s.sparks).toBe(345);
    expect(s.stats).toEqual(EXPECTED_STATS);
    const stored1 = window.localStorage.getItem('neonDodge.save');

    const second = new SaveStore();
    expect(second.current.calmPlay).toBe(false);
    expect(second.current.softerFx).toBe(false);
    expect(second.current.stillBg).toBe(false);
    expect(second.current.steadyField).toBe(false);
    expect(second.current.mute).toBe(false);
    expect(window.localStorage.getItem('neonDodge.save')).toBe(stored1);
    expect(second.current.sparks).toBe(345);
    expect(second.current.stats).toEqual(EXPECTED_STATS);
  });

  it('a brand-new save uses volume 70 and all calm switches off', () => {
    const store = new SaveStore();
    expect(VOLUME_DEFAULT).toBe(70);
    expect(store.current.volume).toBe(70);
    expect(store.current.mute).toBe(false);
    expect(window.localStorage.getItem('nd.calmPlay')).toBe('false');
    expect(window.localStorage.getItem('nd.softerFx')).toBe('false');
    expect(window.localStorage.getItem('nd.stillBg')).toBe('false');
    expect(window.localStorage.getItem('nd.steadyField')).toBe('false');
    expect(window.localStorage.getItem('nd.volume')).toBe('70');
    expect(window.localStorage.getItem('nd.mute')).toBe('false');
    expect(store.current.calmPlay).toBe(false);
    expect(store.current.softerFx).toBe(false);
    expect(store.current.stillBg).toBe(false);
    expect(store.current.steadyField).toBe(false);
  });

  it('wrong types fall back to defaults and setters persist each key', () => {
    seedSave({ calmPlay: 'yes', softerFx: 1, stillBg: null, steadyField: 'on', mute: 1, volume: 'loud' });
    const store = new SaveStore();
    expect(store.current.calmPlay).toBe(false);
    expect(store.current.softerFx).toBe(false);
    expect(store.current.stillBg).toBe(false);
    expect(store.current.steadyField).toBe(false);
    expect(store.current.mute).toBe(false);
    expect(store.current.volume).toBe(70);
    store.setCalmPlay(true);
    store.setSofterFx(true);
    store.setStillBg(true);
    store.setSteadyField(true);
    store.setMute(true);
    store.setVolume(85);
    const again = new SaveStore();
    expect(again.current.calmPlay).toBe(true);
    expect(again.current.softerFx).toBe(true);
    expect(again.current.stillBg).toBe(true);
    expect(again.current.steadyField).toBe(true);
    expect(again.current.mute).toBe(true);
    expect(again.current.volume).toBe(85);
  });

  it('keeps normal best and bestSteady separate and never touches SPARKS for a steady campaign best', () => {
    seedSave({ best: 2000, sparks: 123 });
    const store = new SaveStore();
    store.recordSteadyCampaignBest(900);
    expect(store.current.best).toBe(2000);
    expect(store.current.bestSteady).toBe(900);
    expect(store.current.sparks).toBe(123);
    store.recordSteadyCampaignBest(400);
    expect(store.current.bestSteady).toBe(900);
  });
});

describe('calm play: exact strings in EN and zh', () => {
  it('exports the exact brief strings', () => {
    expect(t('calm.section', 'en')).toBe('Calm play');
    expect(t('calm.section', 'zh')).toBe('平静模式');
    expect(t('calm.master.desc', 'en')).toBe('One switch for calm, predictable motion.');
    expect(t('calm.master.desc', 'zh')).toBe('用一个开关，让画面更平静、更可预测。');
    expect(t('calm.rm_note', 'en')).toBe('Reduce Motion is on. Fades are off.');
    expect(t('calm.rm_note', 'zh')).toBe('已开启“减少动态效果”，淡入淡出已关闭。');
    expect(t('calm.softer', 'en')).toBe('Softer effects');
    expect(t('calm.softer', 'zh')).toBe('柔和效果');
    expect(t('calm.softer.desc', 'en')).toBe('Turns down hit feedback and lights. Same game, same score.');
    expect(t('calm.softer.desc', 'zh')).toBe('减弱碰撞反馈和灯光，玩法与分数不变。');
    expect(t('calm.stillbg', 'en')).toBe('No moving background');
    expect(t('calm.stillbg', 'zh')).toBe('背景不动');
    expect(t('calm.stillbg.desc', 'en')).toBe('Stops the moving background pattern. Hazards and runs stay the same.');
    expect(t('calm.stillbg.desc', 'zh')).toBe('停止移动的背景图案。障碍和奔跑不变。');
    expect(t('calm.steady', 'en')).toBe('Steady field');
    expect(t('calm.steady', 'zh')).toBe('稳定场地');
    expect(t('calm.steady.desc', 'en')).toBe('Level speed stays at its start speed. Campaign only.');
    expect(t('calm.steady.desc', 'zh')).toBe('关卡速度保持起始速度，仅限战役。');
    expect(t('calm.steady.note', 'en')).toBe('Campaign only.');
    expect(t('calm.steady.note', 'zh')).toBe('仅限战役。');
    expect(t('board.steady_tag', 'en')).toBe('Steady');
    expect(t('board.steady_tag', 'zh')).toBe('稳定场地');
    expect(t('board.tab.steady', 'en')).toBe('STEADY FIELD');
    expect(t('board.tab.steady', 'zh')).toBe('稳定场地');
    expect(t('board.tab.all', 'en')).toBe('ALL TIME');
    expect(t('board.tab.all', 'zh')).toBe('总榜');
    expect(t('calm.volume', 'en')).toBe('Volume');
    expect(t('calm.volume', 'zh')).toBe('音量');
    expect(t('calm.mute', 'en')).toBe('Mute');
    expect(t('calm.mute', 'zh')).toBe('静音');
    expect(t('common.on', 'en')).toBe('On');
    expect(t('common.off', 'en')).toBe('Off');
  });
});

describe('calm play: engine gates shake, flash, bursts and pulses', () => {
  it('keeps a valid combo trail when Calm Play turns on then off mid-run', () => {
    const engine = new GameEngine({ onEvent: () => {}, reducedMotion: false });
    engine.reset({ width: 1000, height: 1000, bottomOffset: 150 });
    engine.mercyTime = 0;
    engine.graceTime = 0;
    const idle = { axis: 0, dragTargetX: null, snap: false };
    engine.debugSetCombo(12);
    engine.update(1 / 60, idle);
    expect(engine.comboTrail.length).toBeGreaterThan(0);

    engine.setCalm(true, true);
    engine.update(1 / 60, idle);
    expect(engine.comboTrail.length).toBe(0);

    engine.setCalm(false, false);
    expect(() => {
      for (let i = 0; i < 12; i++) engine.update(1 / 60, idle);
    }).not.toThrow();
    expect(engine.combo).toBeGreaterThan(0);
    expect(engine.comboTrail.length).toBeGreaterThan(0);
  });

  it('turns off shake, bursts and growth for hit feedback, with one static 6 px ring', () => {
    const engine = new GameEngine({ onEvent: () => {}, reducedMotion: false });
    engine.reset({ width: 1000, height: 1000, bottomOffset: 150 });
    engine.setCalm(true, true);
    expect(engine.calmActive).toBe(true);
    (engine as unknown as { shakeWith: (a: number, ms: number) => void }).shakeWith(12, 300);
    expect(engine.shake).toBe(0);
    expect(engine.flash).toBe(0);
    (engine as unknown as { pickupFx: (x: number, y: number, shield: boolean) => void }).pickupFx(500, 500, false);
    expect(engine.particles.items.length).toBe(0);
    expect(engine.shake).toBe(0);
    (engine as unknown as { juiceRing: (...args: unknown[]) => void }).juiceRing(
      'hit',
      500,
      500,
      8,
      40,
      300,
      3,
      '255,0,0',
    );
    expect((engine as unknown as { lastRing: { static: boolean; width: number; life: number } }).lastRing).toMatchObject({
      static: true,
      width: 6,
      life: 0.15,
    });
    engine.particles.clear();
    engine.particles.emit({
      count: 10,
      x: 100,
      y: 100,
      speedMin: 10,
      speedMax: 20,
      lifeMin: 0.1,
      lifeMax: 0.2,
      sizeMin: 1,
      sizeMax: 2,
      colors: ['255,255,255'],
    });
    expect(engine.particles.items.length).toBe(0);
  });
});

describe('calm play: max 3 Hz proof', () => {
  it('no infinite CSS animation repeats faster than 3 Hz (period >= 333 ms)', () => {
    const infinite = [...CSS.matchAll(/animation:\s*([^;]*)\binfinite\b[^;]*;/g)].map((m) => m[1]);
    expect(infinite.length).toBeGreaterThan(0);
    for (const value of infinite) {
      const times = [...value.matchAll(/(\d+(?:\.\d+)?)(ms|s)\b/g)].map((m) =>
        m[2] === 'ms' ? Number(m[1]) / 1000 : Number(m[1]),
      );
      expect(times.length, value).toBeGreaterThan(0);
      const periodSeconds = Math.min(...times);
      expect(1 / periodSeconds, `strobe faster than 3 Hz: ${value}`).toBeLessThanOrEqual(3);
    }
  });
});

describe('calm play: audio mute, volume and four calm sound forms', () => {
  it('mutes all sound, keeps the saved volume, and drops all wheel ticks at calm', () => {
    const audio = new AudioEngine();
    try {
      audio.setVolume(85);
      audio.setMuted(true);
      expect(audio.isMuted()).toBe(true);
      expect(audio.getVolume()).toBe(85);
      expect(audio.debugStats().muted).toBe(true);
      audio.setMuted(false);
      audio.setCalm(true);
      expect(audio.isCalm()).toBe(true);
      audio.debugResetStats();
      audio.play('wheel-tick');
      expect(audio.debugStats().played).toBe(0);
      expect(audio.debugStats().calmSoundMaxPeak).toBeLessThanOrEqual(UI_CLICK_PEAK);
    } finally {
      audio.destroy();
    }
  });

  it('keeps the four calm recipes within attack and peak caps', () => {
    expect(UI_CLICK_PEAK).toBeCloseTo(0.1, 6);
    expect(CALM_SOUND_SPEC.minAttackSeconds).toBeGreaterThanOrEqual(0.03);
    const secret = CALM_CUE_TONES.secret_reveal;
    expect(secret).toHaveLength(2);
    expect(Math.max(...secret.map((x) => x.d + (x.delay ?? 0)))).toBeCloseTo(0.24, 6);
    expect(Math.max(...secret.map((x) => x.v))).toBeCloseTo(UI_CLICK_PEAK * 0.4, 6);
    for (const tone of secret) expect(isCalmCueTone(tone)).toBe(true);
    for (const name of ['smash', 'death', 'shield-hit', 'fail']) {
      const tones = CALM_CUE_TONES[name];
      expect(tones, name).toHaveLength(1);
      expect(tones[0].d).toBeCloseTo(0.12, 6);
      expect(tones[0].v).toBeCloseTo(UI_CLICK_PEAK * 0.4, 6);
      expect(isCalmCueTone(tones[0])).toBe(true);
    }
    const nearMiss = CALM_CUE_TONES['near-miss'];
    expect(nearMiss).toHaveLength(1);
    expect(nearMiss[0].d).toBeCloseTo(0.02, 6);
    expect(nearMiss[0].v).toBeCloseTo(UI_CLICK_PEAK * 0.25, 6);
    expect(isCalmCueTone(nearMiss[0])).toBe(true);
    expect(CALM_CUE_TONES['wheel-tick']).toBeUndefined();
    for (const name of ['wheel-land-common', 'wheel-land-rare', 'wheel-land-epic', 'wheel-land-legendary', 'ten-open-land']) {
      expect(CALM_CUE_TONES[name]).toHaveLength(1);
      expect(isCalmCueTone(CALM_CUE_TONES[name][0])).toBe(true);
    }
  });
});

describe('calm play: steady field board rules and UI', () => {
  it('validates steady as a boolean and filters the board by steady', () => {
    expect(validateSubmission({ name: 'ACE', score: 10, mode: 'campaign', durationMs: 10_000 })).toMatchObject({
      ok: true,
      value: { steady: false },
    });
    expect(validateSubmission({ name: 'ACE', score: 10, mode: 'campaign', durationMs: 10_000, steady: true })).toMatchObject({
      ok: true,
      value: { steady: true },
    });
    const now = Date.now();
    const rows: BoardRow[] = [
      { id: '1', username: 'NORMAL', score: 500, level: 3, createdAt: now, steady: false },
      { id: '2', username: 'STEADY', score: 400, level: 1, createdAt: now, steady: true },
    ];
    const all = buildSnapshot(rows, 'all', 'local', '');
    expect(all.rows.map((r) => r.username)).toEqual(['NORMAL', 'STEADY']);
    const steady = buildSnapshot(rows, 'steady', 'local', '');
    expect(steady.rows.map((r) => r.username)).toEqual(['STEADY']);
    expect(steady.rows[0].steady).toBe(true);
  });

  it('has the Steady tab, static tag CSS, and fixed pause button rules', () => {
    expect(HTML).toContain('id="board-tab-steady"');
    expect(HTML).toContain('STEADY FIELD');
    expect(CSS).toContain('.board-row__steady');
    expect(CSS).toMatch(/#btn-pause\s*\{[^}]*position:\s*fixed/s);
    expect(CSS).toMatch(/#btn-pause\s*\{[^}]*width:\s*48px/s);
    expect(CSS).toMatch(/#btn-pause\s*\{[^}]*height:\s*48px/s);
    expect(CSS).toMatch(/#btn-pause\s*\{[^}]*border-radius:\s*12px/s);
    expect(CSS).toMatch(/#btn-pause\s*\{[^}]*background:\s*#171233/s);
    expect(CSS).toMatch(/#btn-pause\s*\{[^}]*border:\s*1px solid #2B2456/s);
    expect(CSS).toMatch(/#btn-pause\s*\{[^}]*var\(--safe-top\)/s);
    expect(CSS).toMatch(/#btn-pause\s*\{[^}]*var\(--safe-right\)/s);
    expect(CSS).toMatch(/#btn-pause svg\s*\{[^}]*width:\s*18px/s);
    expect(HTML).toContain('id="btn-menu-pause"');
    expect(HTML).toMatch(/id="btn-menu-pause"[^>]*><span class="i18n-en">QUIT<\/span>/);
  });

  it('puts Calm play after Sound, with volume/mute rows, exact heights, colors and RM cuts', () => {
    const soundAt = HTML.indexOf('aria-label="Sound"');
    const calmAt = HTML.indexOf('id="settings-calm"');
    expect(soundAt).toBeGreaterThan(0);
    expect(calmAt).toBeGreaterThan(soundAt);
    expect(HTML).toContain('id="set-vol-sfx"');
    expect(HTML).toContain('id="set-vol-music"');
    expect(HTML).toContain('id="set-mute"');
    expect(HTML).toContain('id="set-calm-play"');
    expect(HTML).toContain('id="set-softer-fx"');
    expect(HTML).toContain('id="set-still-bg"');
    expect(HTML).toContain('id="set-steady-field"');
    expect(HTML).toContain('id="settings-calm-rm-note"');
    expect(HTML).toContain('max="100"');
    expect(HTML).toMatch(/id="set-vol-sfx"[^>]*value="70"/);
    expect(HTML).toMatch(/id="set-vol-music"[^>]*value="70"/);
    expect(CSS).toMatch(/\.settings-row--calm-master\s*\{[^}]*min-height:\s*76px/s);
    expect(CSS).toMatch(/\.settings-row--sub\s*\{[^}]*padding-left:\s*16px/s);
    expect(CSS).toMatch(/\.switch--calm \.switch__track\s*\{[^}]*width:\s*52px[^}]*height:\s*32px/s);
    expect(CSS).toMatch(/\.settings-row--volume,\s*\.settings-row--mute\s*\{[^}]*min-height:\s*56px/s);
    expect(CSS).toContain('#A9A3C9');
    expect(CSS).toContain('#F4F1FF');
    expect(CSS).toContain('#35F2FF');
    expect(CSS).toContain('#2B2456');
    expect(CSS).toContain("data-calm='true'");
    expect(CSS).toContain("data-softer='true'");
    expect(CSS).toContain("data-still-bg='true'");
    expect(CSS).toContain("data-reduce-motion='true'");
    expect(CSS).toContain('160ms');
    expect(CSS).toContain('100ms');
  });
});
