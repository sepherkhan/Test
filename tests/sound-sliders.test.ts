import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioEngine } from '../src/game/audio';
import {
  SAVE_VERSION,
  SOUND_KEYS,
  SaveStore,
  defaultSave,
  sanitizeSave,
} from '../src/game/save';

describe('Pass F: separate sound and music sliders', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  function stored(key: string): string | null {
    return window.localStorage.getItem(key);
  }

  it('defaults to 70 / 70 / unmuted, save version 3 and writes all three plain keys', () => {
    expect(SAVE_VERSION).toBe(3);
    expect(SOUND_KEYS).toEqual({
      volSfx: 'nd.set.volSfx',
      volMusic: 'nd.set.volMusic',
      muted: 'nd.set.muted',
    });
    expect(defaultSave()).toMatchObject({ v: 3, volSfx: 70, volMusic: 70, muted: false });
    const save = new SaveStore();
    expect(save.current).toMatchObject({ v: 3, volSfx: 70, volMusic: 70, muted: false });
    expect(stored('nd.set.volSfx')).toBe('70');
    expect(stored('nd.set.volMusic')).toBe('70');
    expect(stored('nd.set.muted')).toBe('false');
  });

  it('migrates the old single volume key into both new keys once', () => {
    window.localStorage.setItem('nd.volume', '55');
    const first = new SaveStore();
    expect(first.current.volSfx).toBe(55);
    expect(first.current.volMusic).toBe(55);
    expect(first.current.muted).toBe(false);
    expect(stored('nd.set.volSfx')).toBe('55');
    expect(stored('nd.set.volMusic')).toBe('55');
    expect(stored('nd.set.muted')).toBe('false');

    // Changing the old key later does not move the already-copied values.
    window.localStorage.setItem('nd.volume', '15');
    const second = new SaveStore();
    expect(second.current.volSfx).toBe(55);
    expect(second.current.volMusic).toBe(55);
    expect(stored('nd.set.volSfx')).toBe('55');
    expect(stored('nd.set.volMusic')).toBe('55');
  });

  it('uses 70 / 70 when the old value is missing', () => {
    const save = new SaveStore();
    expect(save.current.volSfx).toBe(70);
    expect(save.current.volMusic).toBe(70);
    expect(stored('nd.set.volSfx')).toBe('70');
    expect(stored('nd.set.volMusic')).toBe('70');
  });

  it('migrates a legacy v2 save volume and mute into the new fields and keys', () => {
    window.localStorage.setItem(
      'neonDodge.save',
      JSON.stringify({ v: 2, best: 12, sparks: 34, volume: 42, mute: true, updatedAt: 1 }),
    );
    const save = new SaveStore();
    expect(save.current.best).toBe(12);
    expect(save.current.sparks).toBe(34);
    expect(save.current.volSfx).toBe(42);
    expect(save.current.volMusic).toBe(42);
    expect(save.current.muted).toBe(true);
    expect(stored('nd.set.volSfx')).toBe('42');
    expect(stored('nd.set.volMusic')).toBe('42');
    expect(stored('nd.set.muted')).toBe('true');
    const reloaded = new SaveStore().current;
    expect(reloaded).toMatchObject({ volSfx: 42, volMusic: 42, muted: true, best: 12 });
  });

  it('clamps out-of-range old and new values to 0..100 and fixes the stored keys', () => {
    window.localStorage.setItem('nd.volume', '150');
    expect(new SaveStore().current).toMatchObject({ volSfx: 100, volMusic: 100 });
    expect(stored('nd.set.volSfx')).toBe('100');
    expect(stored('nd.set.volMusic')).toBe('100');

    window.localStorage.clear();
    window.localStorage.setItem('nd.volume', '-5');
    expect(new SaveStore().current).toMatchObject({ volSfx: 0, volMusic: 0 });
    expect(stored('nd.set.volSfx')).toBe('0');
    expect(stored('nd.set.volMusic')).toBe('0');

    window.localStorage.clear();
    window.localStorage.setItem('nd.volume', 'not-a-number');
    expect(new SaveStore().current).toMatchObject({ volSfx: 70, volMusic: 70 });

    window.localStorage.clear();
    window.localStorage.setItem('nd.set.volSfx', '140');
    window.localStorage.setItem('nd.set.volMusic', '-3');
    const save = new SaveStore();
    expect(save.current).toMatchObject({ volSfx: 100, volMusic: 0, muted: false });
    expect(stored('nd.set.volSfx')).toBe('100');
    expect(stored('nd.set.volMusic')).toBe('0');
    expect(stored('nd.set.muted')).toBe('false');
  });

  it('prefers the new keys over the old single volume/mute fields', () => {
    window.localStorage.setItem('nd.volume', '30');
    window.localStorage.setItem('nd.set.volSfx', '80');
    window.localStorage.setItem('nd.set.volMusic', '20');
    window.localStorage.setItem('nd.set.muted', 'true');
    const save = new SaveStore();
    expect(save.current).toMatchObject({ volSfx: 80, volMusic: 20, muted: true });
    expect(save.current.volume).toBe(80);
    expect(save.current.mute).toBe(true);
    expect(stored('nd.set.volSfx')).toBe('80');
    expect(stored('nd.set.volMusic')).toBe('20');
    expect(stored('nd.set.muted')).toBe('true');
  });

  it('saves each slider at once, separately, and Mute keeps both slider values', () => {
    const save = new SaveStore();
    save.setVolSfx(35);
    expect(save.current.volSfx).toBe(35);
    expect(save.current.volMusic).toBe(70);
    expect(stored('nd.set.volSfx')).toBe('35');
    expect(stored('nd.set.volMusic')).toBe('70');

    save.setVolMusic(82);
    expect(save.current.volSfx).toBe(35);
    expect(save.current.volMusic).toBe(82);
    expect(stored('nd.set.volMusic')).toBe('82');

    save.setMuted(true);
    expect(save.current).toMatchObject({ volSfx: 35, volMusic: 82, muted: true });
    expect(stored('nd.set.muted')).toBe('true');
    expect(stored('nd.set.volSfx')).toBe('35');
    expect(stored('nd.set.volMusic')).toBe('82');

    const reloaded = new SaveStore().current;
    expect(reloaded).toMatchObject({ volSfx: 35, volMusic: 82, muted: true });

    // Unmute keeps the slider values too.
    new SaveStore().setMuted(false);
    expect(new SaveStore().current).toMatchObject({ volSfx: 35, volMusic: 82, muted: false });
    expect(stored('nd.set.muted')).toBe('false');
  });

  it('clamps direct setter input and sanitizes legacy fallbacks', () => {
    const save = new SaveStore();
    save.setVolSfx(999);
    save.setVolMusic(-10);
    expect(save.current).toMatchObject({ volSfx: 100, volMusic: 0 });
    expect(sanitizeSave({ volume: 64 })).toMatchObject({ volSfx: 64, volMusic: 64, muted: false });
    expect(sanitizeSave({ volSfx: 150, volMusic: -1, muted: true, volume: 20 })).toMatchObject({
      volSfx: 100,
      volMusic: 0,
      muted: true,
      volume: 20,
    });
  });
});

describe('Pass F: audio output and first-tap start', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('creates no AudioContext before the first gesture, even when play() is called', () => {
    let created = 0;
    class CountingAudioContext {
      constructor() {
        created++;
        throw new Error('stop after counting');
      }
    }
    vi.stubGlobal('AudioContext', CountingAudioContext);
    const audio = new AudioEngine();
    audio.play('click');
    audio.play('combo');
    audio.play('hit');
    expect(created).toBe(0);

    audio.unlock();
    expect(created).toBe(1);
    audio.destroy();
  });

  it('keeps separate Sound effects and Music gains; Mute sets output to 0 and keeps values', () => {
    const audio = new AudioEngine();
    const internals = audio as unknown as { targetGain(): number; targetMusicGain(): number };
    audio.setEnabled(true);
    audio.setMusicEnabled(true);
    audio.setMusicPaused(false);
    audio.setSfxVolume(50);
    audio.setMusicVolume(40);
    expect(audio.getSfxVolume()).toBe(50);
    expect(audio.getMusicVolume()).toBe(40);
    expect(audio.debugStats()).toMatchObject({ sfxVolume: 50, musicVolume: 40, muted: false });

    const sfxHalf = internals.targetGain();
    const music40 = internals.targetMusicGain();
    expect(sfxHalf).toBeGreaterThan(0);
    expect(music40).toBeGreaterThan(0);

    audio.setSfxVolume(100);
    expect(internals.targetGain()).toBeCloseTo(sfxHalf * 2, 8);
    expect(audio.getMusicVolume()).toBe(40);
    expect(internals.targetMusicGain()).toBeCloseTo(music40, 8);

    audio.setMusicVolume(80);
    expect(internals.targetMusicGain()).toBeCloseTo(music40 * 2, 8);
    expect(audio.getSfxVolume()).toBe(100);

    const music80 = internals.targetMusicGain();
    audio.setMuted(true);
    expect(audio.debugStats().muted).toBe(true);
    expect(internals.targetGain()).toBe(0);
    expect(internals.targetMusicGain()).toBeLessThan(0.001);
    expect(audio.getSfxVolume()).toBe(100);
    expect(audio.getMusicVolume()).toBe(80);

    audio.setMuted(false);
    expect(internals.targetGain()).toBeCloseTo(sfxHalf * 2, 8);
    expect(internals.targetMusicGain()).toBeCloseTo(music80, 8);
    expect(audio.getSfxVolume()).toBe(100);
    expect(audio.getMusicVolume()).toBe(80);

    // Old setVolume keeps working for older callers and tests, setting both volumes.
    audio.setVolume(30);
    expect(audio.getSfxVolume()).toBe(30);
    expect(audio.getMusicVolume()).toBe(30);
    expect(audio.debugStats()).toMatchObject({ volume: 30, sfxVolume: 30, musicVolume: 30 });
    audio.destroy();
  });
});
