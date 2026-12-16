import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import {
  GAUNTLETS,
  LEVEL_SPEED_CAP,
  MIN_REACTION_SECONDS,
  REACTION_DISTANCE,
  MAX_LEVEL,
  getLevel,
  reactionTimeFor,
  speedFormulaFor,
} from '../src/game/levels';
import {
  MECH,
  MechSystem,
  laserSafeWidth,
  laserStartX,
  laserStopX,
} from '../src/game/mechanics';
import { PLAYER, POWER } from '../src/game/config';
import {
  BALL_SPEED_DEFAULT,
  BALL_SPEED_MAX,
  BALL_SPEED_MIN,
  SaveStore,
  defaultSave,
  sanitizeSave,
} from '../src/game/save';
import { MUSIC, isSoftNote, musicBar } from '../src/game/music';
import { AudioEngine } from '../src/game/audio';
import { GameEngine } from '../src/game/engine';

const ROOT = process.cwd();

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) sourceFiles(full, out);
    else if (/\.(ts|css)$/.test(name)) out.push(full);
  }
  return out;
}

function read(...parts: string[]): string {
  return readFileSync(path.join(ROOT, ...parts), 'utf8');
}

describe('Pass D: level 31-60 tuning', () => {
  it('keeps L1-30 unchanged and caps L31-60 at 1,400 units/s', () => {
    for (let L = 1; L <= 30; L++) {
      const def = getLevel(L);
      expect(def.speed).toBe(Math.round((320 * Math.pow(1.04, L - 1)) / 5) * 5);
      expect(def.speed).toBe(speedFormulaFor(L));
      expect(def.speed).toBeLessThanOrEqual(1000);
    }
    const speeds: number[] = [];
    for (let L = 31; L <= 60; L++) {
      const def = getLevel(L);
      expect(def.speed).toBe(speedFormulaFor(L));
      expect(def.speed).toBeLessThanOrEqual(LEVEL_SPEED_CAP);
      expect(def.interval).toBe(L === 60 ? 0.55 : 0.46);
      speeds.push(def.speed);
    }
    expect(LEVEL_SPEED_CAP).toBe(1400);
    expect(getLevel(60).speed).toBe(1400);
    expect(getLevel(31).speed).toBeGreaterThan(getLevel(30).speed);
    // Smooth: never drops and no large jumps.
    let prev = getLevel(30).speed;
    for (const speed of speeds) {
      expect(speed).toBeGreaterThanOrEqual(prev);
      expect(speed / prev).toBeLessThanOrEqual(1.06);
      prev = speed;
    }
    for (const def of Object.values(GAUNTLETS)) {
      expect(def.speed).toBeLessThanOrEqual(LEVEL_SPEED_CAP);
    }
  });

  it('meets the reaction targets where the 1,400 cap allows and never drops below 0.42 s', () => {
    expect(REACTION_DISTANCE).toBe(850);
    expect(MIN_REACTION_SECONDS).toBe(0.42);
    expect(reactionTimeFor(30)).toBeCloseTo(0.85, 2);
    expect(reactionTimeFor(40)).toBeCloseTo(0.65, 1);
    // The base cap sets a floor near 0.61 s; a Speed Zone (1.35x) stays above 0.42 s.
    expect(reactionTimeFor(50)).toBeGreaterThanOrEqual(0.55);
    expect(reactionTimeFor(60)).toBeGreaterThanOrEqual(0.45);
    for (let L = 1; L <= 60; L++) {
      expect(reactionTimeFor(L)).toBeGreaterThanOrEqual(MIN_REACTION_SECONDS);
      expect(REACTION_DISTANCE / (getLevel(L).speed * 1.35)).toBeGreaterThanOrEqual(MIN_REACTION_SECONDS);
    }
  });

  it('every wall/laser gauntlet pattern keeps a passable gap and inside-field bounds', () => {
    const fieldW = 1000;
    const minGap = 2 * PLAYER.hitRadius + 80; // 114 units: orb plus generous room to steer
    const inside = (centre: number, gap: number): boolean =>
      centre - gap / 2 >= 0 && centre + gap / 2 <= fieldW;
    expect(MECH.laser.width).toBeLessThanOrEqual(fieldW / 2);
    expect(laserSafeWidth(fieldW)).toBe(fieldW / 2);

    for (const [level, def] of Object.entries(GAUNTLETS)) {
      for (const e of def.entries) {
        if (e.code === 'PR') {
          // spawnPairAt uses 88-wide blocks with a 280 gap; centre must fit both blocks.
          expect(e.centre).toBeGreaterThanOrEqual(236);
          expect(e.centre).toBeLessThanOrEqual(764);
        } else if (e.code === 'MG' || e.code === 'WG') {
          expect(e.gap).toBeGreaterThanOrEqual(minGap);
          expect(inside(e.centre, e.gap)).toBe(true);
        } else if (e.code === 'DG' || e.code === 'MF') {
          expect(e.gaps.length).toBeGreaterThanOrEqual(1);
          for (const gap of e.gaps) {
            expect(gap.gap).toBeGreaterThanOrEqual(minGap);
            expect(inside(gap.centre, gap.gap)).toBe(true);
            // Mirror walls must also fit after the left/right flip.
            expect(inside(fieldW - gap.centre, gap.gap)).toBe(true);
          }
        } else if (e.code === 'CG') {
          expect(e.fixedGap).toBeGreaterThanOrEqual(minGap);
          expect(e.closeGap).toBeGreaterThanOrEqual(minGap);
          expect(inside(e.fixedCentre, e.fixedGap)).toBe(true);
          expect(inside(e.closeCentre, e.closeGap)).toBe(true);
        } else if (e.code === 'LS') {
          expect(e.side === 'left' || e.side === 'right').toBe(true);
          expect(laserStopX(e.side, fieldW) + MECH.laser.width / 2 <= fieldW / 2 + 1e-9 || laserStopX(e.side, fieldW) - MECH.laser.width / 2 >= fieldW / 2 - 1e-9).toBe(true);
          expect(laserSafeWidth(fieldW)).toBeGreaterThanOrEqual(fieldW / 2);
        } else if (e.code === 'FS') {
          expect(e.lane).toBeGreaterThanOrEqual(32);
          expect(e.lane).toBeLessThanOrEqual(fieldW - 32);
        } else if (e.code === 'SG' || e.code === 'BN') {
          expect(e.x).toBeGreaterThanOrEqual(0);
          expect(e.x).toBeLessThanOrEqual(fieldW);
        } else if (e.code === 'SP') {
          expect(e.centre - MECH.splitter.w / 2).toBeGreaterThanOrEqual(0);
          expect(e.centre + MECH.splitter.w / 2).toBeLessThanOrEqual(fieldW);
        } else if (e.code === 'HM') {
          expect(e.lockY).toBeGreaterThan(0);
          expect(e.maxLateral).toBeGreaterThan(0);
        } else if (e.code === 'SZ') {
          expect(inside(e.x, e.width)).toBe(true);
        }
      }
      expect(Number(level)).toBeGreaterThan(0);
    }

    for (let L = 1; L <= MAX_LEVEL; L++) {
      const def = getLevel(L);
      expect(def.wallGap).toBeGreaterThanOrEqual(minGap);
      expect(def.mgGap).toBeGreaterThanOrEqual(minGap);
      expect(def.mgGap).toBeLessThanOrEqual(fieldW);
    }
  });
});

describe('Pass D: laser stops at the middle', () => {
  it('sweeps only half the field, covers at most half, and keeps a clear safe side', () => {
    const fieldW = 1000;
    const width = MECH.laser.width;
    const half = width / 2;
    expect(width).toBeLessThanOrEqual(fieldW / 2);
    expect(MECH.laser.maxCoverage).toBe(0.5);

    for (const side of ['left', 'right'] as const) {
      const start = laserStartX(side, fieldW);
      const stop = laserStopX(side, fieldW);
      if (side === 'left') {
        expect(start).toBeLessThan(0);
        expect(stop + half).toBeLessThanOrEqual(fieldW / 2 + 1e-9);
        expect(laserSafeWidth(fieldW, width)).toBe(fieldW / 2);
      } else {
        expect(start).toBeGreaterThan(fieldW);
        expect(stop - half).toBeGreaterThanOrEqual(fieldW / 2 - 1e-9);
        expect(laserSafeWidth(fieldW, width)).toBe(fieldW / 2);
      }
    }

    for (const side of ['left', 'right'] as const) {
      const mech = new MechSystem();
      mech.reset(fieldW);
      const laser = mech.spawnLS(side, { warn: 0.2, sweep: 0.8 });
      let hitsSafe = false;
      let hitsCoveredSide = false;
      const safeX = side === 'left' ? 750 : 250;
      const coveredProbeX = side === 'left' ? 250 : 750;
      for (let i = 0; i < 55; i++) {
        mech.update(0.02, { playerX: 500, playerY: 850, slow: 1 });
        const leftEdge = laser.x - half;
        const rightEdge = laser.x + half;
        if (side === 'left') expect(rightEdge).toBeLessThanOrEqual(fieldW / 2 + 1e-6);
        else expect(leftEdge).toBeGreaterThanOrEqual(fieldW / 2 - 1e-6);
        if (laser.state === 'sweep') {
          if (mech.hitTest(safeX, 850, PLAYER.hitRadius)) hitsSafe = true;
          if (mech.hitTest(coveredProbeX, 850, PLAYER.hitRadius)) hitsCoveredSide = true;
        }
      }
      expect(laser.x).toBeCloseTo(laserStopX(side, fieldW), 5);
      expect(hitsSafe).toBe(false);
      expect(hitsCoveredSide).toBe(true);
    }
  });
});

describe('Pass D: ball speed slider and save clamp', () => {
  beforeEach(() => window.localStorage.clear());

  it('uses 50% to 150% with default 100% in HTML, save and input clamp', () => {
    expect(BALL_SPEED_MIN).toBe(50);
    expect(BALL_SPEED_MAX).toBe(150);
    expect(BALL_SPEED_DEFAULT).toBe(100);

    const html = read('index.html');
    expect(html).toMatch(/id="set-ball-speed"[^>]*min="50"[^>]*max="150"/);
    expect(html).toContain('id="set-ball-speed-value"');

    expect(sanitizeSave({ ballSpeed: 1 }).ballSpeed).toBe(50);
    expect(sanitizeSave({ ballSpeed: 999 }).ballSpeed).toBe(150);
    expect(sanitizeSave({ ballSpeed: 145 }).ballSpeed).toBe(145);
    expect(defaultSave().ballSpeed).toBe(100);

    const save = new SaveStore();
    save.setBallSpeed(10);
    expect(save.current.ballSpeed).toBe(50);
    expect(new SaveStore().current.ballSpeed).toBe(50);
    save.setBallSpeed(500);
    expect(save.current.ballSpeed).toBe(150);
    expect(new SaveStore().current.ballSpeed).toBe(150);
    save.setBallSpeed(100);
    expect(save.current.ballSpeed).toBe(100);
  });
});

describe('Pass D: FREEZE power-up is gone', () => {
  beforeEach(() => window.localStorage.clear());

  it('removes FREEZE from weights, power state, HUD, code, styles and docs', () => {
    const weights = POWER.weights;
    expect(Object.keys(weights).sort()).toEqual(['aegis', 'bomb', 'double', 'ghost', 'magnet', 'slow']);
    expect(Object.values(weights).reduce((a, b) => a + b, 0)).toBe(100);
    expect('freeze' in weights).toBe(false);
    expect('freezeDuration' in POWER).toBe(false);

    const engine = new GameEngine();
    engine.reset({ width: 1000, height: 1000, bottomOffset: 150 });
    expect(Object.keys(engine.powers).sort()).toEqual(['double', 'ghost', 'magnet', 'slow']);
    expect('freeze' in engine.powers).toBe(false);

    const html = read('index.html');
    expect(html).not.toContain('power-freeze');
    expect(html).not.toMatch(/\bFREEZE\b/);

    const files = [...sourceFiles(path.join(ROOT, 'src')), path.join(ROOT, 'index.html'), path.join(ROOT, 'README.md')];
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      expect(text, `${path.relative(ROOT, file)} still mentions the FREEZE power-up`).not.toMatch(
        /power-freeze|freezeDuration|FREEZE\b|weights\.freeze/,
      );
    }
  });
});

describe('Pass D: background music and saved switch', () => {
  beforeEach(() => window.localStorage.clear());

  it('defaults music ON, saves it separately from sound effects, and keeps it on reset', () => {
    expect(defaultSave().music).toBe(true);
    expect(sanitizeSave({}).music).toBe(true);
    expect(sanitizeSave({ music: false }).music).toBe(false);
    expect(sanitizeSave({ music: 'no' }).music).toBe(true);

    const save = new SaveStore();
    expect(save.current.music).toBe(true);
    save.setMusic(false);
    expect(save.current.music).toBe(false);
    expect(save.current.sound).toBe(true);
    expect(new SaveStore().current.music).toBe(false);

    save.setSound(false);
    save.setMusic(true);
    expect(save.current.music).toBe(true);
    expect(save.current.sound).toBe(false);
    expect(new SaveStore().current.music).toBe(true);
    expect(new SaveStore().current.sound).toBe(false);

    save.setMusic(false);
    const afterReset = save.resetProgress(true);
    expect(afterReset.music).toBe(false);
    expect(new SaveStore().current.music).toBe(false);
  });

  it('has a MUSIC switch in Settings HTML, default on, and AudioEngine tracks its own switch', () => {
    const html = read('index.html');
    expect(html).toMatch(/<input id="set-music"[^>]*checked/);
    expect(html).toContain('id="settings-music-state"');

    const audio = new AudioEngine();
    expect(audio.isMusicEnabled()).toBe(true);
    audio.setMusicEnabled(false);
    expect(audio.isMusicEnabled()).toBe(false);
    audio.setEnabled(false);
    expect(audio.isMusicEnabled()).toBe(false);
    audio.setMusicEnabled(true);
    expect(audio.isMusicEnabled()).toBe(true);
    audio.setMusicMode('run');
    expect(audio.debugStats().music.mode).toBe('run');
    expect(audio.debugStats().music.busLevel).toBe(MUSIC.busLevel);
    audio.setMusicPaused(true);
    expect(audio.isMusicPaused()).toBe(true);
    audio.setMusicPaused(false);
    expect(audio.isMusicPaused()).toBe(false);
    audio.destroy();
  });

  it('schedules soft, quiet, click-free 16-bar loops that cycle smoothly', () => {
    expect(MUSIC.bpm).toBe(108);
    expect(MUSIC.key).toBe('A minor');
    expect(MUSIC.bars).toBe(16);
    expect(MUSIC.barSeconds).toBeCloseTo((60 / 108) * 4, 8);
    expect(MUSIC.loopSeconds).toBeCloseTo(MUSIC.barSeconds * 16, 8);
    expect(MUSIC.loopSeconds).toBeGreaterThan(35.5);
    expect(MUSIC.loopSeconds).toBeLessThan(35.7);
    expect(MUSIC.busLevel).toBeGreaterThan(0);
    expect(MUSIC.busLevel).toBeLessThanOrEqual(0.2);
    for (const mode of ['menu', 'run'] as const) {
      for (let i = 0; i < MUSIC.cycleBars; i++) {
        const bar = musicBar(mode, i);
        expect(bar.duration).toBe(MUSIC.barSeconds);
        expect(bar.notes.length).toBeGreaterThan(0);
        let peak = 0;
        for (const note of bar.notes) {
          expect(isSoftNote(note), `${mode} bar ${i} note ${note.freq}`).toBe(true);
          expect(note.at + note.dur).toBeLessThanOrEqual(MUSIC.barSeconds + MUSIC.maxOvershoot + 1e-9);
          peak += note.gain;
        }
        // All four synth voices are present in every bar.
        expect(new Set(bar.notes.map((note) => note.voice))).toEqual(new Set(['bass', 'pad', 'arp', 'bell']));
        // Quiet under the sound effects even when all voices overlap.
        expect(peak * MUSIC.busLevel).toBeLessThan(0.05);
        // The pad starts from silence with a slow attack, never a click.
        expect(bar.notes[0].at).toBe(0);
        expect(bar.notes[0].attack).toBeGreaterThanOrEqual(0.1);
      }
      expect(musicBar(mode, MUSIC.cycleBars)).toEqual(musicBar(mode, 0));
      // The 16-bar loop has movement across its four 4-bar phrases.
      expect(musicBar(mode, 4)).not.toEqual(musicBar(mode, 0));
    }
  });
});
