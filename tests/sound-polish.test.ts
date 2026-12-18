import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  MUSIC,
  MUSIC_BARS,
  MUSIC_BPM,
  MUSIC_KEY,
  MUSIC_PROGRESSION,
  chordForBar,
  isSoftNote,
  musicBar,
  musicGainTarget,
} from '../src/game/music';
import { AudioEngine, type SoundName } from '../src/game/audio';
import {
  CUE_GATE,
  CUE_SAFETY,
  CUE_TONES,
  CueGate,
  NEW_CUES,
  coalesceTickTimes,
  coalesceWheelLandings,
  isSoftCueTone,
  playCrateCue,
  playCrateWheelBatch,
  wheelLandCue,
  wheelTierFor,
  type WheelTier,
} from '../src/game/cues';
import { SaveStore, defaultSave, sanitizeSave } from '../src/game/save';

const ROOT = process.cwd();
const read = (...parts: string[]): string => readFileSync(path.join(ROOT, ...parts), 'utf8');

// ---------------------------------------------------------------------------
// Minimal fake WebAudio used to observe cue/music playback decisions.
// ---------------------------------------------------------------------------

class FakeParam {
  value = 0;
  lastTarget: number | null = null;
  setValueAtTime(value: number): void {
    this.lastTarget = value;
  }
  exponentialRampToValueAtTime(value: number): void {
    this.lastTarget = value;
  }
  setTargetAtTime(value: number): void {
    this.lastTarget = value;
  }
}

class FakeNode {
  addEventListener(): void {}
  connect(): void {}
}

class FakeGain extends FakeNode {
  gain = new FakeParam();
}

class FakeOscillator extends FakeNode {
  type = 'sine';
  frequency = new FakeParam();
  start(): void {}
  stop(): void {}
}

class FakeFilter extends FakeNode {
  type = 'lowpass';
  frequency = new FakeParam();
  Q = new FakeParam();
}

class FakeCompressor extends FakeNode {
  threshold = new FakeParam();
  knee = new FakeParam();
  ratio = new FakeParam();
  attack = new FakeParam();
  release = new FakeParam();
}

class FakeBuffer {
  constructor(private readonly frames: number) {}
  getChannelData(): Float32Array {
    return new Float32Array(this.frames);
  }
}

class FakeSource extends FakeNode {
  buffer: FakeBuffer | null = null;
  start(): void {}
  stop(): void {}
}

class FakeAudioContext {
  static last: FakeAudioContext | null = null;
  currentTime = 0;
  sampleRate = 48000;
  state = 'running';
  destination = new FakeNode();
  gains: FakeGain[] = [];
  oscillators: FakeOscillator[] = [];
  noiseSources: FakeSource[] = [];

  constructor() {
    FakeAudioContext.last = this;
  }

  createGain(): FakeGain {
    const gain = new FakeGain();
    this.gains.push(gain);
    return gain;
  }
  createOscillator(): FakeOscillator {
    const osc = new FakeOscillator();
    this.oscillators.push(osc);
    return osc;
  }
  createBiquadFilter(): FakeFilter {
    return new FakeFilter();
  }
  createDynamicsCompressor(): FakeCompressor {
    return new FakeCompressor();
  }
  createBuffer(_channels: number, frames: number): FakeBuffer {
    return new FakeBuffer(frames);
  }
  createBufferSource(): FakeSource {
    const src = new FakeSource();
    this.noiseSources.push(src);
    return src;
  }
  resume(): Promise<void> {
    return Promise.resolve();
  }
}

type WindowWithAudio = { AudioContext?: unknown; webkitAudioContext?: unknown };
let savedAudioCtor: unknown;
let savedWebkitCtor: unknown;

function installFakeAudio(): void {
  const w = window as unknown as WindowWithAudio;
  savedAudioCtor = w.AudioContext;
  savedWebkitCtor = w.webkitAudioContext;
  w.AudioContext = FakeAudioContext;
  delete w.webkitAudioContext;
  FakeAudioContext.last = null;
}

function restoreFakeAudio(): void {
  const w = window as unknown as WindowWithAudio;
  w.AudioContext = savedAudioCtor;
  w.webkitAudioContext = savedWebkitCtor;
}

describe('sound polish: two aligned music loops', () => {
  it('uses 108 BPM, A minor, Am-F-C-G, 16 bars and about 35.6 s', () => {
    expect(MUSIC_BPM).toBe(108);
    expect(MUSIC_KEY).toBe('A minor');
    expect(MUSIC_BARS).toBe(16);
    expect(MUSIC_PROGRESSION).toEqual(['Am', 'F', 'C', 'G']);
    expect(MUSIC.bpm).toBe(108);
    expect(MUSIC.bars).toBe(16);
    expect(MUSIC.barSeconds).toBeCloseTo((60 / 108) * 4, 8);
    expect(MUSIC.loopSeconds).toBeCloseTo(35.56, 1);
    expect(MUSIC.cycleBars).toBe(16);
    for (let i = 0; i < MUSIC_BARS; i++) {
      expect(chordForBar(i)).toBe(MUSIC_PROGRESSION[i % 4]);
      expect(chordForBar(i)).toBe(chordForBar(i + MUSIC_BARS));
    }
  });

  it('gives menu and run the same key, tempo, progression and bar alignment', () => {
    for (let i = 0; i < MUSIC_BARS; i++) {
      const menu = musicBar('menu', i);
      const run = musicBar('run', i);
      expect(menu.duration).toBe(MUSIC.barSeconds);
      expect(run.duration).toBe(MUSIC.barSeconds);
      // Same chord root at the same bar slot in both loops: a mode switch stays in harmony.
      const root = (mode: 'menu' | 'run') => musicBar(mode, i).notes.find((n) => n.voice === 'bass' && n.at === 0)?.freq;
      expect(root('menu')).toBe(root('run'));
      expect(musicBar('menu', i + MUSIC_BARS)).toEqual(menu);
      expect(musicBar('run', i + MUSIC_BARS)).toEqual(run);
    }
  });

  it('has bass, pad, arp and soft bells in both loops, quiet and click-free', () => {
    for (const mode of ['menu', 'run'] as const) {
      const voicesAcrossLoop = new Set<string>();
      for (let i = 0; i < MUSIC_BARS; i++) {
        const bar = musicBar(mode, i);
        let peak = 0;
        for (const note of bar.notes) {
          expect(isSoftNote(note), `${mode} bar ${i} ${note.voice} ${note.freq}`).toBe(true);
          expect(note.freq).toBeLessThanOrEqual(880);
          expect(note.attack).toBeGreaterThanOrEqual(0.07);
          expect(note.at).toBeGreaterThanOrEqual(0);
          expect(note.at + note.dur).toBeLessThanOrEqual(MUSIC.barSeconds + MUSIC.maxOvershoot + 1e-9);
          expect(note.dur).toBeGreaterThan(note.attack + note.release);
          peak += note.gain;
          voicesAcrossLoop.add(note.voice);
        }
        expect(new Set(bar.notes.map((n) => n.voice))).toEqual(new Set(['bass', 'pad', 'arp', 'bell']));
        expect(peak * MUSIC.busLevel).toBeLessThan(0.05);
        expect(bar.notes[0].at).toBe(0);
        expect(bar.notes[0].attack).toBeGreaterThanOrEqual(0.1);
      }
      expect(voicesAcrossLoop).toEqual(new Set(['bass', 'pad', 'arp', 'bell']));
    }
    expect(MUSIC.busLevel).toBeGreaterThan(0);
    expect(MUSIC.busLevel).toBeLessThanOrEqual(0.2);
    expect(MUSIC.filterHz).toBeLessThanOrEqual(1600);
    expect(MUSIC.duckLevel).toBeGreaterThan(0);
    expect(MUSIC.duckLevel).toBeLessThan(1);
  });

  it('ducks the music bus smoothly under cues while keeping it quiet', () => {
    const full = musicGainTarget(true, false, false);
    const ducked = musicGainTarget(true, false, true);
    expect(full).toBe(MUSIC.busLevel);
    expect(ducked).toBeLessThan(full);
    expect(ducked).toBeGreaterThan(0);
    expect(musicGainTarget(false, false, false)).toBe(0.0001);
    expect(musicGainTarget(true, true, false)).toBe(0.0001);
    expect(MUSIC.crossfadeSeconds).toBeGreaterThan(0);
  });

  it('volume 0 silences music and SFX gain targets fully and applies live', () => {
    expect(musicGainTarget(true, false, false, 0)).toBe(0);
    expect(musicGainTarget(true, false, true, 0)).toBe(0);
    expect(musicGainTarget(true, false, false, 0.5)).toBeCloseTo(MUSIC.busLevel * 0.5, 8);
    expect(musicGainTarget(true, false, true, 0.5)).toBeCloseTo(MUSIC.busLevel * MUSIC.duckLevel * 0.5, 8);

    installFakeAudio();
    try {
      const audio = new AudioEngine();
      audio.unlock();
      const ctx = FakeAudioContext.last;
      expect(ctx).not.toBeNull();
      if (!ctx) return;
      expect(ctx.gains.length).toBeGreaterThanOrEqual(2);
      audio.setVolume(0);
      expect(ctx.gains[0].gain.lastTarget, 'SFX master gain is 0').toBe(0);
      expect(ctx.gains[1].gain.lastTarget, 'music bus gain is 0').toBe(0);
      audio.setVolume(100);
      expect(ctx.gains[0].gain.lastTarget).toBeGreaterThan(0);
      expect(ctx.gains[1].gain.lastTarget).toBeGreaterThan(0);
      audio.destroy();
    } finally {
      restoreFakeAudio();
    }
  });

  it('changing music mode keeps the bar clock instead of restarting the loop', () => {
    installFakeAudio();
    try {
      const audio = new AudioEngine();
      audio.unlock();
      expect(audio.debugStats().music.mode).toBe('menu');
      const before = audio.debugStats().music.barIndex;
      audio.setMusicMode('run');
      expect(audio.debugStats().music.mode).toBe('run');
      expect(audio.debugStats().music.barIndex).toBe(before);
      audio.setMusicMode('menu');
      expect(audio.debugStats().music.barIndex).toBe(before);
      audio.destroy();
    } finally {
      restoreFakeAudio();
    }
  });
});

describe('sound polish: cue list, scheduling and coalescing', () => {
  it('defines soft, warm recipes for every new cue', () => {
    expect(Object.keys(CUE_TONES).sort()).toEqual([...NEW_CUES].sort());
    expect(NEW_CUES).toEqual(
      expect.arrayContaining([
        'wheel-tick',
        'wheel-land-common',
        'wheel-land-rare',
        'wheel-land-epic',
        'wheel-land-legendary',
        'secret-swell',
        'ten-open-start',
        'ten-open-land',
        'equip',
        'owned-filter',
        'boss-warning',
        'revive-tick',
        'revive-success',
        'new-best',
      ]),
    );
    for (const cue of NEW_CUES) {
      const tones = CUE_TONES[cue];
      expect(tones.length, cue).toBeGreaterThan(0);
      for (const tone of tones) {
        expect(isSoftCueTone(tone), `${cue} ${tone.f}Hz`).toBe(true);
        expect(tone.f).toBeLessThanOrEqual(CUE_SAFETY.maxHz);
        expect(tone.v).toBeLessThanOrEqual(CUE_SAFETY.maxGain);
        expect(tone.attack ?? 0).toBeGreaterThanOrEqual(CUE_SAFETY.minAttackSeconds);
      }
    }
  });

  it('AudioEngine accepts every required cue, including level up and revive', () => {
    const required: SoundName[] = [
      'wheel-tick',
      'wheel-land-common',
      'wheel-land-rare',
      'wheel-land-epic',
      'wheel-land-legendary',
      'secret-swell',
      'ten-open-start',
      'ten-open-land',
      'equip',
      'owned-filter',
      'levelup',
      'boss-warning',
      'revive-tick',
      'revive-success',
      'new-best',
    ];
    const audio = new AudioEngine();
    try {
      expect(audio.debugStats().masterVolume).toBeLessThanOrEqual(0.5);
      for (const name of required) {
        audio.debugResetStats();
        audio.play(name);
        const stats = audio.debugStats();
        expect(stats.lastCue, name).toBe(name);
        expect(stats.played, name).toBe(1);
      }
    } finally {
      audio.destroy();
    }
  });

  it('coalesces 10 close wheel ticks into one spaced stream, not a burst', () => {
    expect(coalesceTickTimes(Array.from({ length: 10 }, () => 500))).toEqual([500]);
    expect(coalesceTickTimes([0, 10, 69, 70, 140, 145, 220])).toEqual([0, 70, 140, 220]);
    const burst = Array.from({ length: 100 }, (_, i) => i * 7);
    const spaced = coalesceTickTimes(burst);
    expect(spaced.length).toBeLessThan(burst.length);
    for (let i = 1; i < spaced.length; i++) {
      expect(spaced[i] - spaced[i - 1]).toBeGreaterThanOrEqual(CUE_GATE.wheelTickMinGapMs);
    }
    // A gate-fed stream of 10 simultaneous wheel ticks admits only one cue.
    const gate = new CueGate();
    const results = Array.from({ length: 10 }, () => gate.admit('wheel-tick', 1000));
    expect(results.filter((r) => r === 'ok')).toHaveLength(1);
    expect(results.filter((r) => r === 'coalesced')).toHaveLength(9);
    expect(gate.admit('wheel-tick', 1069)).toBe('coalesced');
    expect(gate.admit('wheel-tick', 1070)).toBe('ok');
  });

  it('enforces the global rate cap and same-cue retrigger guard', () => {
    const gate = new CueGate();
    expect(gate.admit('click', 0)).toBe('ok');
    expect(gate.admit('click', 44)).toBe('retrigger');
    expect(gate.admit('click', 45)).toBe('ok');

    // The guard checks the latest same-cue time, not an older entry in the window.
    const latest = new CueGate();
    expect(latest.admit('click', 2000)).toBe('ok');
    expect(latest.admit('click', 2045)).toBe('ok');
    expect(latest.admit('click', 2046)).toBe('retrigger');
    expect(latest.admit('click', 2091)).toBe('ok');

    const fresh = new CueGate();
    for (let i = 0; i < CUE_GATE.maxOneshotsPerSecond; i++) {
      expect(fresh.admit(`cue-${i}`, 500)).toBe('ok');
    }
    expect(fresh.admit('one-too-many', 500)).toBe('rate');
    expect(fresh.admit('one-too-many', 1500)).toBe('ok');
  });

  it('coalesces close wheel landings to the best tier in each window', () => {
    const grouped = coalesceWheelLandings([
      { atMs: 120, tier: 'epic' },
      { atMs: 0, tier: 'common' },
      { atMs: 15, tier: 'rare' },
      { atMs: 25, tier: 'legendary' },
      { atMs: 65, tier: 'common' },
    ]);
    expect(grouped).toEqual([
      { atMs: 0, tier: 'legendary' },
      { atMs: 65, tier: 'epic' },
    ]);
    const gate = new CueGate();
    expect(gate.admit('wheel-land-common', 2000)).toBe('ok');
    expect(gate.admit('wheel-land-legendary', 2010)).toBe('coalesced');
    expect(gate.admit('wheel-land-epic', 2075)).toBe('ok');
  });

  it('runs repeated AudioEngine wheel ticks through the coalescing gate', () => {
    const audio = new AudioEngine();
    try {
      for (let i = 0; i < 10; i++) audio.play('wheel-tick');
      const stats = audio.debugStats();
      expect(stats.played).toBe(1);
      expect(stats.blockedCoalesced).toBe(9);
      expect(stats.recent).toEqual(['wheel-tick']);
      expect(stats.music.ducking).toBe(true);
    } finally {
      audio.destroy();
    }
  });

  it('exposes one clean crate hook and tier mapping', () => {
    expect(wheelTierFor('common')).toBe('common');
    expect(wheelTierFor('uncommon')).toBe('common');
    expect(wheelTierFor('rare')).toBe('rare');
    expect(wheelTierFor('epic')).toBe('epic');
    expect(wheelTierFor('red')).toBe('legendary');
    expect(wheelTierFor('mythic')).toBe('legendary');
    expect(wheelLandCue('epic')).toBe('wheel-land-epic');

    const seen: string[] = [];
    const sink = { play: (name: SoundName) => seen.push(name) };
    playCrateCue(sink, { type: 'wheel-tick' });
    playCrateCue(sink, { type: 'wheel-land', tier: 'common' });
    playCrateCue(sink, { type: 'wheel-land', tier: 'rare' });
    playCrateCue(sink, { type: 'wheel-land', tier: 'epic' });
    playCrateCue(sink, { type: 'wheel-land', tier: 'legendary' });
    playCrateCue(sink, { type: 'secret-swell' });
    playCrateCue(sink, { type: 'ten-open-start' });
    playCrateCue(sink, { type: 'ten-open-land' });
    playCrateCue(sink, { type: 'equip' });
    playCrateCue(sink, { type: 'owned-filter' });
    playCrateWheelBatch(sink, ['common', 'rare', 'legendary', 'epic'] as WheelTier[]);
    playCrateWheelBatch(sink, []);
    expect(seen).toEqual([
      'wheel-tick',
      'wheel-land-common',
      'wheel-land-rare',
      'wheel-land-epic',
      'wheel-land-legendary',
      'secret-swell',
      'ten-open-start',
      'ten-open-land',
      'equip',
      'owned-filter',
      'wheel-land-legendary',
    ]);
  });
});

describe('sound polish: separate toggles and Reduce Motion', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => {
    restoreFakeAudio();
  });

  it('shows a Sound group with Sound effects and Music sliders plus a Mute button', () => {
    const html = read('index.html');
    expect(html).toMatch(/<section class="set-group" data-group="sound"[^>]*>\s*<h3 class="set-group__title"[^>]*data-i18n="set\.group\.sound">Sound<\/h3>/);
    expect(html).toMatch(/<input id="set-vol-sfx" type="range" min="0" max="100" step="1" value="70"/);
    expect(html).toMatch(/<input id="set-vol-music" type="range" min="0" max="100" step="1" value="70"/);
    expect(html).toContain('data-i18n="set.soundEffects">Sound effects</label>');
    expect(html).toContain('data-i18n="set.music">Music</label>');
    expect(html).toMatch(/<button id="set-mute"[^>]*type="button"[^>]*aria-pressed="false"/);
    expect(html).toContain('data-i18n="set.mute">Mute</button>');
    const css = read('src', 'settings.css');
    expect(css).toContain('.set-group__title');
    expect(css).toContain('.set-mute-btn');
  });

  it('saves Sound Effects and Music independently', () => {
    expect(defaultSave().sound).toBe(true);
    expect(defaultSave().music).toBe(true);
    expect(sanitizeSave({ sound: false }).music).toBe(true);
    expect(sanitizeSave({ music: false }).sound).toBe(true);
    expect(sanitizeSave({ sound: false, music: false })).toMatchObject({ sound: false, music: false });

    const save = new SaveStore();
    save.setSound(false);
    expect(save.current.sound).toBe(false);
    expect(save.current.music).toBe(true);
    expect(new SaveStore().current.music).toBe(true);

    save.setMusic(false);
    expect(new SaveStore().current).toMatchObject({ sound: false, music: false });
    save.setSound(true);
    expect(new SaveStore().current).toMatchObject({ sound: true, music: false });
    save.setMusic(true);
    expect(new SaveStore().current).toMatchObject({ sound: true, music: true });
    expect(save.resetProgress(true)).toMatchObject({ sound: true, music: true });
  });

  it('persists volume 0 while keeping the Sound and Music switches enabled', () => {
    window.localStorage.clear();
    const save = new SaveStore();
    save.setVolume(0);
    expect(save.current.volume).toBe(0);

    const reloaded = new SaveStore().current;
    expect(reloaded.volume).toBe(0);
    expect(reloaded.sound).toBe(true);
    expect(reloaded.music).toBe(true);
    expect(sanitizeSave({ volume: 0 }).volume).toBe(0);
  });

  it('Sound Effects OFF silences cues only; Music OFF silences music only', () => {
    installFakeAudio();
    const audio = new AudioEngine();
    audio.unlock();
    const ctx = FakeAudioContext.last;
    expect(ctx).not.toBeNull();
    if (!ctx) return;
    expect(audio.debugStats().music.playing).toBe(true);

    // Sound Effects OFF: no cue voices, music stays enabled and playing.
    const oscBefore = ctx.oscillators.length;
    audio.setEnabled(false);
    audio.play('click');
    audio.play('wheel-tick');
    expect(ctx.oscillators.length).toBe(oscBefore);
    expect(audio.debugStats().soundEnabled).toBe(false);
    expect(audio.isMusicEnabled()).toBe(true);
    expect(audio.debugStats().music.playing).toBe(true);

    // Sound Effects ON again while Music is still ON: cue plays.
    audio.setEnabled(true);
    audio.debugResetStats();
    audio.play('click');
    expect(ctx.oscillators.length).toBeGreaterThan(oscBefore);
    expect(audio.debugStats().played).toBe(1);

    // Music OFF: music scheduler stops, cues still play.
    audio.setMusicEnabled(false);
    expect(audio.isMusicEnabled()).toBe(false);
    expect(audio.debugStats().music.playing).toBe(false);
    expect(audio.debugStats().music.ducking).toBe(false);
    const beforeCue = ctx.oscillators.length;
    audio.debugResetStats();
    audio.play('click');
    expect(ctx.oscillators.length).toBeGreaterThan(beforeCue);
    expect(audio.debugStats().played).toBe(1);

    // Turning music back on does not depend on the sound effects switch.
    audio.setEnabled(false);
    audio.setMusicEnabled(true);
    expect(audio.isMusicEnabled()).toBe(true);
    expect(audio.debugStats().music.playing).toBe(true);
    expect(audio.debugStats().soundEnabled).toBe(false);
    audio.destroy();
  });

  it('keeps sound on with Reduce Motion and skips only the motion whoosh layer', () => {
    installFakeAudio();
    const audio = new AudioEngine();
    audio.unlock();
    const ctx = FakeAudioContext.last;
    expect(ctx).not.toBeNull();
    if (!ctx) return;

    audio.setReducedMotion(true);
    expect(audio.debugStats().reducedMotion).toBe(true);
    audio.debugResetStats();
    const oscBefore = ctx.oscillators.length;
    const noiseBefore = ctx.noiseSources.length;
    audio.play('start');
    expect(audio.debugStats().played).toBe(1);
    expect(ctx.oscillators.length).toBeGreaterThan(oscBefore); // start cue still sounds
    expect(ctx.noiseSources.length).toBe(noiseBefore); // whoosh skipped

    audio.setReducedMotion(false);
    audio.debugResetStats();
    audio.play('start');
    expect(audio.debugStats().played).toBe(1);
    expect(ctx.noiseSources.length).toBe(noiseBefore + 1); // whoosh returns without Reduce Motion
    audio.destroy();

    const game = read('src', 'game', 'game.ts');
    expect(game).toContain('this.audio.setReducedMotion(this.reducedMotion)');
    expect(game).toContain("event.text === 'BOSS INCOMING'");
    expect(game).toContain("this.audio.play('boss-warning')");
    expect(game).toContain("this.audio.play('new-best')");
    expect(game).toContain("this.audio.play('equip')");
  });
});
