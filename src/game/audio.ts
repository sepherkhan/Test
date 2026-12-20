/**
 * Procedural synth for all game sounds and background music (Web Audio API, no audio files).
 * The AudioContext is created lazily inside a user gesture so iOS Safari allows playback.
 */

import { MUSIC, musicBar, musicGainTarget, type MusicMode, type MusicNote } from './music';
import { CALM_CUE_TONES, CALM_SOUND_SPEC, CUE_GATE, CUE_TONES, SPARK_CHIME, CueGate, UI_CLICK_PEAK, type CueTone, type SoundName } from './cues';

export type { SoundName } from './cues';

type ToneOptions = CueTone;

interface NoiseOptions {
  d: number;
  v: number;
  delay?: number;
  f?: number;
  f2?: number;
  q?: number;
}

const MASTER_VOLUME = 0.45;
/** Safety caps: master limiter ceiling, one-shot rate and same-cue retrigger guard. */
const LIMITER_THRESHOLD_DB = -3;
const MAX_ONESHOTS_PER_SECOND = CUE_GATE.maxOneshotsPerSecond;
const MIN_RETRIGGER_MS = CUE_GATE.minRetriggerMs;
/** Keep every cue tone warm: no piercing highs and no abrupt attack. */
const MAX_CUE_HZ = 1800;
const MIN_ATTACK_SECONDS = 0.012;
/** Max time to wait for AudioContext.resume() before audio is treated as dead for the session. */
export const AUDIO_RESUME_TIMEOUT_MS = 1500;

export interface AudioDebugStats {
  limiterThresholdDb: number;
  limiterRatio: number;
  limiterKnee: number;
  masterVolume: number;
  maxOneshotsPerSecond: number;
  minRetriggerMs: number;
  soundEnabled: boolean;
  audioDead: boolean;
  reducedMotion: boolean;
  muted: boolean;
  calm: boolean;
  suppressed: boolean;
  calmSoundMaxPeak: number;
  volume: number;
  sfxVolume: number;
  musicVolume: number;
  played: number;
  blockedRetrigger: number;
  blockedRate: number;
  blockedCoalesced: number;
  cancelledSequences: number;
  lastCue: string;
  recent: string[];
  music: {
    enabled: boolean;
    paused: boolean;
    mode: MusicMode;
    playing: boolean;
    barsScheduled: number;
    barIndex: number;
    voices: number;
    busLevel: number;
    ducking: boolean;
    duckLevel: number;
  };
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private enabled = true;
  /** Sound effects volume 0..1, applied on top of the master volume. */
  private volume = 1;
  /** Music volume 0..1, separate from the sound effects volume. */
  private musicVolume = 1;
  private muted = false;
  private calm = false;
  private suppressed = false;
  private calmVoicesThisPlay = 0;
  private broken = false;
  private activeSources = new Set<AudioScheduledSourceNode>();
  // Background music state: separate from the SFX switch and volume.
  private musicEnabled = true;
  private musicPaused = false;
  private musicMode: MusicMode = 'menu';
  private musicGain: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private musicTimer: number | null = null;
  private musicNextAt = 0;
  private musicBarIndex = 0;
  private musicBarsScheduled = 0;
  private musicVoices = new Set<OscillatorNode>();
  private readonly musicAbort = new AbortController();
  private audioDead = false;
  private resumePending = false;
  private resumeTimer: number | null = null;
  private suspendTimer: number | null = null;
  private wasHidden = false;
  private recoverableResume = false;
  private stateChangeHandler: (() => void) | null = null;
  private onAudioDead: (() => void) | null = null;
  private readonly runningListeners = new Set<() => void>();
  private musicDucking = false;
  private musicDuckTimer: number | null = null;
  private reducedMotion = false;
  private sparkChimeUntil = 0;
  private readonly gate = new CueGate();
  private stats = {
    played: 0,
    blockedRetrigger: 0,
    blockedRate: 0,
    blockedCoalesced: 0,
    cancelledSequences: 0,
    lastCue: '',
  };

  constructor() {
    if (typeof document !== 'undefined') {
      document.addEventListener(
        'visibilitychange',
        () => {
          if (document.hidden) this.handleHidden();
          else this.handleVisible();
        },
        { signal: this.musicAbort.signal },
      );
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', () => this.handleHidden(), { signal: this.musicAbort.signal });
      window.addEventListener(
        'pageshow',
        () => {
          if (!document.hidden) this.handleVisible();
        },
        { signal: this.musicAbort.signal },
      );
      window.addEventListener(
        'focus',
        () => {
          if (!document.hidden && (this.wasHidden || this.recoverableResume)) this.handleVisible();
        },
        { signal: this.musicAbort.signal },
      );
    }
  }

  private targetGain(): number {
    return this.enabled && !this.muted ? MASTER_VOLUME * this.volume : 0;
  }

  private targetMusicGain(): number {
    if (this.suppressed) return 0.0001;
    const gain = musicGainTarget(this.musicEnabled, this.musicPaused, this.musicDucking, this.musicVolume);
    return this.muted ? 0.0001 : gain;
  }

  /** Calm Play Boss Chain: mute every SFX and music voice without changing saved settings. */
  setSuppressed(suppressed: boolean): void {
    const next = Boolean(suppressed);
    if (this.suppressed === next) return;
    this.suppressed = next;
    try {
      if (next) {
        this.haltMusic();
        this.stopAll();
      } else if (this.ctx && this.musicEnabled && !this.musicPaused && !(typeof document !== 'undefined' && document.hidden)) {
        if (this.ctx.state !== 'running') this.resumeContext(this.recoverableResume);
        else this.beginMusic();
      }
    } catch {
      /* Audio suppression must never break the game. */
    }
  }

  isSuppressed(): boolean {
    return this.suppressed;
  }

  /** Mute all sound (SFX and music) without changing the saved volume. */
  setMuted(muted: boolean): void {
    this.muted = Boolean(muted);
    this.applyGain();
    this.applyMusicGain();
  }

  isMuted(): boolean {
    return this.muted;
  }

  /** Calm Play sound forms and caps. Reduce Motion never changes audio. */
  setCalm(calm: boolean): void {
    this.calm = Boolean(calm);
  }

  isCalm(): boolean {
    return this.calm;
  }

  /** Sound effects switch. It does not change the separate music switch. */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.applyGain();
  }

  /** Background music switch. Starts at once only if audio was already unlocked. */
  setMusicEnabled(enabled: boolean): void {
    const next = Boolean(enabled);
    if (this.musicEnabled === next) return;
    this.musicEnabled = next;
    try {
      if (next && this.ctx && !this.musicPaused) {
        if (this.ctx.state !== 'running') this.resumeContext(this.recoverableResume);
        else this.beginMusic();
      } else if (!next) {
        this.haltMusic();
      }
    } catch {
      /* Music must never break the game. */
    }
  }

  isMusicEnabled(): boolean {
    return this.musicEnabled;
  }

  /** Pause music when the tab is hidden; resume smoothly when it returns. */
  setMusicPaused(paused: boolean): void {
    const next = Boolean(paused);
    if (this.musicPaused === next) return;
    this.musicPaused = next;
    try {
      if (next) {
        this.haltMusic();
      } else if (this.ctx && this.musicEnabled) {
        if (this.ctx.state !== 'running') this.resumeContext(this.recoverableResume);
        else this.beginMusic();
      }
    } catch {
      /* Music must never break the game. */
    }
  }

  isMusicPaused(): boolean {
    return this.musicPaused;
  }

  /** True after one resume timeout: audio stays off for this session with no retry loop. */
  isAudioDead(): boolean {
    return this.audioDead;
  }

  /** True only while the AudioContext exists and reports state "running". */
  isRunning(): boolean {
    return !!this.ctx && this.ctx.state === 'running';
  }

  /** Notify when the context reaches "running"; returns an unsubscribe function. */
  onRunning(listener: () => void): () => void {
    this.runningListeners.add(listener);
    return () => {
      this.runningListeners.delete(listener);
    };
  }

  private notifyRunning(): void {
    for (const listener of [...this.runningListeners]) {
      try {
        listener();
      } catch {
        /* A listener must not break audio. */
      }
    }
  }

  /** Called once when audio becomes dead so the UI can show Sound as off. */
  setOnAudioDead(listener: (() => void) | null): void {
    this.onAudioDead = listener;
  }

  /**
   * Menu uses warm pads; runs use a lighter, airier bed. Both loops share the
   * key, tempo, chord progression and bar clock, so only the next scheduled bar
   * changes arrangement while the old pads ring out over it (a crossfade, not
   * a restart or click). The bar index is never reset mid-loop.
   */
  setMusicMode(mode: MusicMode): void {
    if (mode !== 'menu' && mode !== 'run') return;
    if (this.musicMode === mode) return;
    this.musicMode = mode;
  }

  /** Reduce Motion keeps sound and music on; only motion-tied whoosh layers are skipped. */
  setReducedMotion(enabled: boolean): void {
    this.reducedMotion = Boolean(enabled);
  }

  /** Set both volumes 0..100 (percent). Kept for older callers and tests. */
  setVolume(percentRaw: number): void {
    const pct = this.clampPercent(percentRaw);
    this.volume = pct / 100;
    this.musicVolume = pct / 100;
    this.applyGain();
    this.applyMusicGain();
  }

  /** Set the Sound effects volume 0..100 (percent). Applied live. */
  setSfxVolume(percentRaw: number): void {
    this.volume = this.clampPercent(percentRaw) / 100;
    this.applyGain();
  }

  /** Set the Music volume 0..100 (percent). Applied live. */
  setMusicVolume(percentRaw: number): void {
    this.musicVolume = this.clampPercent(percentRaw) / 100;
    this.applyMusicGain();
  }

  private clampPercent(percentRaw: number): number {
    return Number.isFinite(percentRaw) ? Math.max(0, Math.min(100, percentRaw)) : 70;
  }

  getVolume(): number {
    return Math.round(this.volume * 100);
  }

  getSfxVolume(): number {
    return Math.round(this.volume * 100);
  }

  getMusicVolume(): number {
    return Math.round(this.musicVolume * 100);
  }

  private applyGain(): void {
    if (this.ctx && this.master) {
      try {
        const target = this.targetGain();
        if (target <= 0) this.master.gain.setValueAtTime(0, this.ctx.currentTime);
        else this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
      } catch {
        /* Ignore. */
      }
    }
  }

  /** Create/resume the audio context. Safe to call from any user gesture. */
  unlock(): void {
    if (this.broken || this.audioDead) return;
    try {
      if (!this.ctx) {
        const Ctor: typeof AudioContext | undefined =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) {
          this.broken = true;
          return;
        }
        this.ctx = new Ctor();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.targetGain();
        // Limiter ceiling at -3 dBFS so overlaps and arpeggios never clip above the cap.
        this.limiter = this.ctx.createDynamicsCompressor();
        this.limiter.threshold.value = LIMITER_THRESHOLD_DB;
        this.limiter.knee.value = 0;
        this.limiter.ratio.value = 20;
        this.limiter.attack.value = 0.001;
        this.limiter.release.value = 0.1;
        this.master.connect(this.limiter);
        this.limiter.connect(this.ctx.destination);
        // Quiet music bus: low-pass filter then a small gain, both below the SFX.
        try {
          const musicGain = this.ctx.createGain();
          musicGain.gain.value = 0.0001;
          const musicFilter = this.ctx.createBiquadFilter();
          musicFilter.type = 'lowpass';
          musicFilter.frequency.value = MUSIC.filterHz;
          musicFilter.Q.value = 0.4;
          musicFilter.connect(musicGain);
          musicGain.connect(this.limiter);
          this.musicGain = musicGain;
          this.musicFilter = musicFilter;
        } catch {
          this.musicGain = null;
          this.musicFilter = null;
        }
      }
      if (this.stateChangeHandler === null) {
        const target = this.ctx as AudioContext & { addEventListener?: (type: string, listener: () => void) => void };
        if (typeof target.addEventListener === 'function') {
          this.stateChangeHandler = () => this.handleContextStateChange();
          target.addEventListener('statechange', this.stateChangeHandler);
        }
      }
      if (this.ctx.state !== 'running') {
        this.resumeContext(this.recoverableResume || this.wasHidden);
      } else {
        this.wasHidden = false;
        this.recoverableResume = false;
        if (this.musicEnabled && !this.musicPaused) this.beginMusic();
        this.notifyRunning();
      }
    } catch {
      this.broken = true;
      this.ctx = null;
      this.master = null;
    }
  }

  /** Hidden tab or pagehide: pause music, stop voices and suspend without awaiting. */
  private handleHidden(): void {
    try {
      this.musicPaused = true;
      this.wasHidden = true;
      if (this.ctx) this.recoverableResume = true;
      this.haltMusic();
      this.stopAll();
      this.suspendContext();
    } catch {
      /* Audio lifecycle must never break the page. */
    }
  }

  /** Visible again: resume behind the timeout guard, then rebuild music after it resolves. */
  private handleVisible(): void {
    try {
      if (this.audioDead) return;
      this.musicPaused = false;
      if (!this.ctx) {
        this.wasHidden = false;
        return;
      }
      const recoverable = this.wasHidden || this.recoverableResume;
      if (this.ctx.state !== 'running') this.resumeContext(recoverable);
      else {
        this.wasHidden = false;
        this.recoverableResume = false;
        if (this.musicEnabled) this.beginMusic();
      }
    } catch {
      /* Audio lifecycle must never break the page. */
    }
  }

  /**
   * iOS Safari marks the context 'interrupted' for the ring/silent switch or a
   * phone call and may suspend it without a visibility change. Recover from
   * both, and rebuild music only once the context reports running again.
   */
  private handleContextStateChange(): void {
    const ctx = this.ctx;
    if (!ctx || this.audioDead) return;
    const state = ctx.state as string;
    if (state === 'running') {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (this.resumeTimer !== null) {
        window.clearTimeout(this.resumeTimer);
        this.resumeTimer = null;
      }
      this.resumePending = false;
      this.musicPaused = false;
      this.recoverableResume = false;
      this.wasHidden = false;
      this.onContextRunning();
      return;
    }
    if (state !== 'interrupted' && state !== 'suspended') return;
    if (typeof document !== 'undefined' && document.hidden) return;
    this.recoverableResume = true;
    this.musicPaused = true;
    try {
      this.haltMusic();
      this.stopAll();
    } catch {
      /* Ignore cleanup errors. */
    }
    this.resumeContext(true);
  }

  /** Call ctx.suspend() without awaiting; race a 1500 ms timeout and catch errors. */
  private suspendContext(): void {
    const ctx = this.ctx;
    if (!ctx || this.audioDead) return;
    try {
      const promise = ctx.suspend();
      if (this.suspendTimer !== null) window.clearTimeout(this.suspendTimer);
      let settled = false;
      const timer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        if (this.suspendTimer === timer) this.suspendTimer = null;
      }, AUDIO_RESUME_TIMEOUT_MS);
      this.suspendTimer = timer;
      const done = (): void => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        if (this.suspendTimer === timer) this.suspendTimer = null;
      };
      if (promise && typeof promise.then === 'function') promise.then(done, done);
      else done();
    } catch {
      /* Ignore suspend errors. */
    }
  }

  /**
   * Call ctx.resume() behind a 1500 ms timeout. A hidden/background or
   * interruption resume is retryable on the next gesture; an initial resume
   * that never settles still marks audio dead. Never await.
   */
  private resumeContext(recoverable = false): void {
    if (this.audioDead) return;
    const ctx = this.ctx;
    if (!ctx) return;
    if (ctx.state === 'running') {
      this.recoverableResume = false;
      this.wasHidden = false;
      this.onContextRunning();
      return;
    }
    if (this.resumePending) return;
    this.resumePending = true;
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      if (this.resumeTimer === timer) this.resumeTimer = null;
      this.resumePending = false;
      if (ctx.state === 'running') {
        this.recoverableResume = false;
        this.wasHidden = false;
        this.onContextRunning();
        return;
      }
      if (recoverable) {
        this.recoverableResume = true;
        return;
      }
      this.markAudioDead();
    }, AUDIO_RESUME_TIMEOUT_MS);
    this.resumeTimer = timer;
    const done = (ok: boolean): void => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (this.resumeTimer === timer) this.resumeTimer = null;
      this.resumePending = false;
      if (!ok || this.audioDead) {
        if (recoverable) this.recoverableResume = true;
        return;
      }
      this.recoverableResume = false;
      this.wasHidden = false;
      this.onContextRunning();
    };
    try {
      const promise = ctx.resume();
      if (promise && typeof promise.then === 'function') promise.then(() => done(true), () => done(false));
      else done(true);
    } catch {
      done(false);
      if (!recoverable) this.markAudioDead();
    }
  }

  /** Resume succeeded: rebuild music only now, never before. */
  private onContextRunning(): void {
    if (this.audioDead) return;
    this.recoverableResume = false;
    this.wasHidden = false;
    if (this.musicEnabled && !this.musicPaused && !(typeof document !== 'undefined' && document.hidden)) {
      this.beginMusic();
    }
    this.notifyRunning();
  }

  /** One resume timeout ends audio for this session: no retry loop and no console spam. */
  private markAudioDead(): void {
    if (this.audioDead) return;
    this.audioDead = true;
    try {
      this.haltMusic();
      this.stopAll();
    } catch {
      /* Ignore cleanup errors. */
    }
    try {
      this.onAudioDead?.();
    } catch {
      /* Ignore UI callback errors. */
    }
  }

  /**
   * Admit or drop a one-shot. Global rate, same-cue retrigger, wheel-tick
   * spacing and wheel-landing coalescing live in the pure CueGate.
   */
  private admit(name: string): boolean {
    const result = this.gate.admit(name, performance.now());
    if (result === 'ok') {
      this.stats.played++;
      this.stats.lastCue = name;
      this.duckMusic();
      return true;
    }
    if (result === 'rate') this.stats.blockedRate++;
    else if (result === 'coalesced') this.stats.blockedCoalesced++;
    else this.stats.blockedRetrigger++;
    return false;
  }

  // DEV_TOOLS_START
  debugStats(): AudioDebugStats {
    return {
      limiterThresholdDb: LIMITER_THRESHOLD_DB,
      limiterRatio: 20,
      limiterKnee: 0,
      masterVolume: MASTER_VOLUME,
      muted: this.muted,
      calm: this.calm,
      suppressed: this.suppressed,
      calmSoundMaxPeak: this.calm ? UI_CLICK_PEAK : Math.max(UI_CLICK_PEAK, 0.26),
      volume: this.getVolume(),
      sfxVolume: this.getSfxVolume(),
      musicVolume: this.getMusicVolume(),
      maxOneshotsPerSecond: MAX_ONESHOTS_PER_SECOND,
      minRetriggerMs: MIN_RETRIGGER_MS,
      soundEnabled: this.enabled,
      audioDead: this.audioDead,
      reducedMotion: this.reducedMotion,
      ...this.stats,
      recent: this.gate.recentNames(),
      music: {
        enabled: this.musicEnabled,
        paused: this.musicPaused,
        mode: this.musicMode,
        playing: this.musicTimer !== null,
        barsScheduled: this.musicBarsScheduled,
        barIndex: this.musicBarIndex,
        voices: this.musicVoices.size,
        busLevel: MUSIC.busLevel,
        ducking: this.musicDucking,
        duckLevel: MUSIC.duckLevel,
      },
    };
  }
  // DEV_TOOLS_END


  /** Debug only: clear the rate-limit window and counters. */
  // DEV_TOOLS_START
  debugResetStats(): void {
    this.gate.reset();
    this.sparkChimeUntil = 0;
    this.stats = { played: 0, blockedRetrigger: 0, blockedRate: 0, blockedCoalesced: 0, cancelledSequences: 0, lastCue: '' };
  }
  // DEV_TOOLS_END


  /** Stop the music scheduler, its voices and the visibility listener. */
  destroy(): void {
    this.clearDuck();
    this.musicAbort.abort();
    if (this.ctx && this.stateChangeHandler) {
      try {
        const target = this.ctx as AudioContext & { removeEventListener?: (type: string, listener: () => void) => void };
        target.removeEventListener?.('statechange', this.stateChangeHandler);
      } catch {
        /* Ignore cleanup errors. */
      }
    }
    this.stateChangeHandler = null;
    if (this.resumeTimer !== null) {
      window.clearTimeout(this.resumeTimer);
      this.resumeTimer = null;
    }
    if (this.suspendTimer !== null) {
      window.clearTimeout(this.suspendTimer);
      this.suspendTimer = null;
    }
    this.resumePending = false;
    this.stopMusicTimer();
    for (const osc of this.musicVoices) {
      try {
        osc.stop();
      } catch {
        /* Already stopped. */
      }
    }
    this.musicVoices.clear();
    this.stopAll();
  }

  /** Stop scheduled and sounding SFX voices (used when a celebration is interrupted). */
  stopAll(): void {
    this.stats.cancelledSequences++;
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        /* Already stopped. */
      }
    }
    this.activeSources.clear();
  }

  play(name: SoundName): void {
    if (!this.enabled || this.audioDead || this.suppressed) return;
    try {
      this.playUnsafe(name);
    } catch {
      /* Never let audio break the game. */
    }
  }

  private playUnsafe(name: SoundName): void {
    if (name === 'spark-chime') {
      const now = performance.now();
      if (now < this.sparkChimeUntil) {
        this.stats.blockedRetrigger++;
        return;
      }
      this.sparkChimeUntil = now + SPARK_CHIME.maxDurationMs;
    }
    if (this.calm && name === 'wheel-tick') return;
    if (!this.admit(name)) return;
    this.calmVoicesThisPlay = 0;
    // Audio starts only after the first user gesture unlocks the context; a cue
    // before that is counted but makes no sound and creates no AudioContext.
    if (!this.ctx || !this.master) return;
    if (this.ctx.state !== 'running') {
      this.resumeContext(this.recoverableResume);
    }
    try {
      const calmSound = this.calm;
      if (calmSound) {
        const calmSpec = (CALM_CUE_TONES as Partial<Record<SoundName, readonly CueTone[]>>)[name];
        if (calmSpec) {
          for (const tone of calmSpec) this.tone(tone, true);
          return;
        }
        if (name.startsWith('wheel-land-')) {
          for (const tone of CALM_CUE_TONES['wheel-land-common']) this.tone(tone, true);
          return;
        }
      }
      // Polished cue list: warm, slow-attack recipes shared with crate hooks.
      const spec = (CUE_TONES as Partial<Record<SoundName, readonly CueTone[]>>)[name];
      if (spec) {
        for (const tone of spec) this.tone(tone);
        return;
      }
      switch (name) {
        case 'click':
          this.tone({ f: 620, f2: 880, type: 'triangle', d: 0.07, v: 0.1 });
          break;
        case 'start':
          this.tone({ f: 220, f2: 700, type: 'triangle', d: 0.22, v: 0.13 });
          this.tone({ f: 440, f2: 1320, type: 'sine', d: 0.3, v: 0.08, delay: 0.05 });
          // Rising air whoosh is tied to motion: skipped under Reduce Motion.
          this.whoosh({ d: 0.28, v: 0.07, f: 500, f2: 3200, q: 0.8 });
          break;
        case 'tick':
          this.tone({ f: 540, type: 'triangle', d: 0.07, v: 0.11 });
          break;
        case 'go':
          this.tone({ f: 880, f2: 1320, type: 'triangle', d: 0.18, v: 0.12 });
          this.tone({ f: 1320, type: 'sine', d: 0.24, v: 0.06, delay: 0.02 });
          break;
        case 'bonus':
          this.tone({ f: 1318.5, type: 'triangle', d: 0.1, v: 0.12 });
          this.tone({ f: 1975.5, type: 'triangle', d: 0.16, v: 0.11, delay: 0.07 });
          this.tone({ f: 2637, type: 'sine', d: 0.22, v: 0.06, delay: 0.14 });
          break;
        case 'shield':
          [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
            this.tone({ f, type: 'triangle', d: 0.26, v: 0.095, delay: i * 0.07 });
          });
          this.tone({ f: 1568, type: 'sine', d: 0.34, v: 0.05, delay: 0.28 });
          break;
        case 'shield-end':
          this.tone({ f: 880, f2: 440, type: 'sine', d: 0.2, v: 0.08 });
          this.tone({ f: 440, f2: 220, type: 'sine', d: 0.24, v: 0.06, delay: 0.09 });
          break;
        case 'smash':
          this.noise({ d: 0.2, v: 0.2, f: 2600, f2: 240, q: 0.7 });
          this.tone({ f: 210, f2: 65, type: 'square', d: 0.16, v: 0.07 });
          this.tone({ f: 990, f2: 660, type: 'triangle', d: 0.12, v: 0.07 });
          break;
        case 'levelup':
          this.tone({ f: 783.99, f2: 1174.7, type: 'triangle', d: 0.16, v: 0.085 });
          this.tone({ f: 1174.7, type: 'sine', d: 0.22, v: 0.05, delay: 0.09 });
          break;
        case 'milestone':
          // Short, quiet, bright chime.
          this.tone({ f: 1046.5, type: 'sine', d: 0.15, v: 0.065 });
          this.tone({ f: 1567.98, type: 'triangle', d: 0.18, v: 0.05, delay: 0.055 });
          this.tone({ f: 2093, type: 'sine', d: 0.2, v: 0.03, delay: 0.11 });
          break;
        case 'fever':
          this.tone({ f: 660, f2: 1320, type: 'triangle', d: 0.16, v: 0.075 });
          this.tone({ f: 990, f2: 1980, type: 'sine', d: 0.2, v: 0.04, delay: 0.07 });
          break;
        case 'power':
          this.tone({ f: 660, f2: 990, type: 'triangle', d: 0.14, v: 0.09 });
          this.tone({ f: 1320, type: 'sine', d: 0.2, v: 0.05, delay: 0.06 });
          break;
        case 'bomb':
          // Deep boom for the bomb smash.
          this.noise({ d: 0.42, v: 0.24, f: 2800, f2: 90, q: 0.6 });
          this.tone({ f: 150, f2: 42, type: 'square', d: 0.4, v: 0.09 });
          this.tone({ f: 880, f2: 180, type: 'triangle', d: 0.3, v: 0.06 });
          break;
        case 'death':
          this.noise({ d: 0.6, v: 0.26, f: 2400, f2: 110, q: 0.6 });
          this.tone({ f: 330, f2: 46, type: 'sawtooth', d: 0.58, v: 0.1 });
          this.tone({ f: 160, f2: 40, type: 'square', d: 0.42, v: 0.055 });
          break;
        case 'record':
          [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568].forEach((f, i) => {
            this.tone({ f, type: 'triangle', d: 0.3, v: 0.095, delay: 0.1 + i * 0.085 });
          });
          this.tone({ f: 2093, type: 'sine', d: 0.5, v: 0.05, delay: 0.62 });
          break;
        case 'win':
          [659.25, 783.99, 987.77, 1318.5].forEach((f, i) => {
            this.tone({ f, type: 'triangle', d: 0.26, v: 0.1, delay: i * 0.09 });
          });
          this.tone({ f: 1975.5, type: 'sine', d: 0.42, v: 0.55 * 0.1, delay: 0.36 });
          break;
        case 'fail':
          this.tone({ f: 392, f2: 196, type: 'triangle', d: 0.24, v: 0.1 });
          this.tone({ f: 261.6, f2: 130.8, type: 'triangle', d: 0.34, v: 0.09, delay: 0.16 });
          break;
        case 'unlock':
          [783.99, 987.77, 1174.66, 1567.98].forEach((f, i) => {
            this.tone({ f, type: 'triangle', d: 0.28, v: 0.1, delay: i * 0.08 });
          });
          this.tone({ f: 2349.3, type: 'sine', d: 0.5, v: 0.05, delay: 0.32 });
          break;
        case 'gauntlet':
          this.tone({ f: 196, f2: 392, type: 'square', d: 0.2, v: 0.06 });
          this.tone({ f: 392, f2: 784, type: 'triangle', d: 0.24, v: 0.08, delay: 0.1 });
          break;
        case 'star':
          // 880 + 1320 Hz bell.
          this.tone({ f: 880, type: 'triangle', d: 0.16, v: 0.1 });
          this.tone({ f: 1320, type: 'sine', d: 0.22, v: 0.07, delay: 0.03 });
          break;
        case 'near-miss':
          // Soft 1600 + 2000 Hz tick.
          this.tone({ f: 1600, type: 'sine', d: 0.07, v: 0.045 });
          this.tone({ f: 2000, type: 'sine', d: 0.09, v: 0.03, delay: 0.02 });
          break;
        case 'shield-hit':
          // Glass clang and thud.
          this.tone({ f: 2200, f2: 1600, type: 'triangle', d: 0.11, v: 0.09 });
          this.tone({ f: 3100, type: 'sine', d: 0.15, v: 0.04, delay: 0.01 });
          this.noise({ d: 0.18, v: 0.12, f: 220, f2: 50, q: 0.7, delay: 0.03 });
          this.tone({ f: 130, f2: 55, type: 'square', d: 0.18, v: 0.09, delay: 0.03 });
          break;
        case 'power-slow':
          this.tone({ f: 660, f2: 330, type: 'triangle', d: 0.2, v: 0.09 });
          this.tone({ f: 440, f2: 220, type: 'sine', d: 0.2, v: 0.05, delay: 0.02 });
          break;
        case 'power-ghost':
          this.tone({ f: 520, f2: 780, type: 'sine', d: 0.18, v: 0.08 });
          this.tone({ f: 780, f2: 1040, type: 'triangle', d: 0.16, v: 0.04, delay: 0.04 });
          break;
        case 'power-magnet':
          this.tone({ f: 330, f2: 660, type: 'triangle', d: 0.18, v: 0.09 });
          this.tone({ f: 660, f2: 990, type: 'square', d: 0.16, v: 0.03, delay: 0.02 });
          break;
        case 'power-double':
          this.tone({ f: 660, type: 'triangle', d: 0.1, v: 0.09 });
          this.tone({ f: 1320, type: 'triangle', d: 0.12, v: 0.08, delay: 0.08 });
          break;
        case 'power-aegis':
          // Rising two-note shield chord.
          this.tone({ f: 523, f2: 659, type: 'triangle', d: 0.14, v: 0.08 });
          this.tone({ f: 784, type: 'sine', d: 0.2, v: 0.06, delay: 0.07 });
          break;
        case 'power-bomb':
          this.tone({ f: 440, f2: 880, type: 'square', d: 0.16, v: 0.055 });
          this.tone({ f: 220, f2: 110, type: 'triangle', d: 0.2, v: 0.075, delay: 0.01 });
          break;
        case 'clear':
          // Rising arpeggio for a normal clear.
          [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
            this.tone({ f, type: 'triangle', d: 0.26, v: 0.08, delay: i * 0.13 });
          });
          break;
        case 'clear3':
          // Three star pings, then a final chord.
          [1318.5, 1568, 2093].forEach((f, i) => {
            this.tone({ f, type: 'sine', d: 0.2, v: 0.075, delay: i * 0.22 });
          });
          [523.25, 659.25, 783.99, 1046.5].forEach((f) => {
            this.tone({ f, type: 'triangle', d: 0.5, v: 0.055, delay: 0.85 });
          });
          break;
      }
    } catch {
      /* Never let audio break the game. */
    }
  }

  /** Rising pitch for a near-miss combo. Step 1 is the base note. */
  combo(step: number): void {
    if (!this.enabled || this.audioDead || this.suppressed) return;
    try {
      if (!this.admit('combo')) return;
      if (!this.ctx || !this.master) return;
      if (this.ctx.state !== 'running') this.resumeContext(this.recoverableResume);
      const safe = Math.max(1, Math.min(12, Math.floor(step)));
      const f = Math.min(MAX_CUE_HZ, 880 * Math.pow(1.06, safe - 1));
      this.tone({ f, type: 'triangle', d: 0.09, v: 0.06 });
    } catch {
      /* Never let audio break the game. */
    }
  }

  // ------------------------------------------------------------------------
  // Ducking helper: music dips gently under any admitted cue, then recovers.
  // ------------------------------------------------------------------------

  private duckMusic(): void {
    if (!this.musicEnabled || this.musicPaused) return;
    this.musicDucking = true;
    this.applyMusicGain();
    if (typeof window === 'undefined') return;
    if (this.musicDuckTimer !== null) window.clearTimeout(this.musicDuckTimer);
    this.musicDuckTimer = window.setTimeout(() => {
      this.musicDuckTimer = null;
      this.musicDucking = false;
      this.applyMusicGain();
    }, MUSIC.duckMs);
  }

  private clearDuck(): void {
    if (typeof window !== 'undefined' && this.musicDuckTimer !== null) window.clearTimeout(this.musicDuckTimer);
    this.musicDuckTimer = null;
    this.musicDucking = false;
  }

  // ------------------------------------------------------------------------
  // Background music (soft synth, look-ahead scheduler, click-free loop)
  // ------------------------------------------------------------------------

  private applyMusicGain(): void {
    if (this.ctx && this.musicGain) {
      try {
        const target = this.targetMusicGain();
        if (target <= 0) this.musicGain.gain.setValueAtTime(0, this.ctx.currentTime);
        else this.musicGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.06);
      } catch {
        /* Ignore. */
      }
    }
  }

  private stopMusicTimer(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private haltMusic(): void {
    this.stopMusicTimer();
    this.clearDuck();
    this.applyMusicGain();
    const ctx = this.ctx;
    if (!ctx) return;
    for (const osc of this.musicVoices) {
      try {
        osc.stop(ctx.currentTime + 0.35);
      } catch {
        /* Already stopped. */
      }
    }
    this.musicVoices.clear();
    this.musicNextAt = 0;
  }

  private beginMusic(): void {
    if (this.audioDead || this.suppressed) return;
    const ctx = this.ctx;
    if (!ctx || !this.musicGain || !this.musicFilter || this.broken) return;
    if (!this.musicEnabled || this.musicPaused) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    try {
      this.applyMusicGain();
      if (this.musicTimer !== null) return;
      this.musicNextAt = ctx.currentTime + 0.08;
      this.musicBarIndex = 0;
      this.scheduleMusic();
      this.musicTimer = window.setInterval(() => this.scheduleMusic(), MUSIC.schedulerMs);
    } catch {
      /* Music must never break the game. */
    }
  }

  private scheduleMusic(): void {
    if (this.audioDead || this.suppressed) return;
    const ctx = this.ctx;
    if (!ctx || !this.musicGain || !this.musicFilter || this.broken) return;
    if (!this.musicEnabled || this.musicPaused) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (!(this.musicNextAt > 0) || this.musicNextAt < ctx.currentTime - 0.25) {
      this.musicNextAt = ctx.currentTime + 0.08;
    }
    while (this.musicNextAt < ctx.currentTime + MUSIC.lookaheadSeconds) {
      const bar = musicBar(this.musicMode, this.musicBarIndex++);
      for (const note of bar.notes) this.scheduleMusicNote(note, this.musicNextAt);
      this.musicNextAt += bar.duration;
      this.musicBarsScheduled++;
    }
    this.applyMusicGain();
  }

  private scheduleMusicNote(note: MusicNote, barStart: number): void {
    const ctx = this.ctx;
    const filter = this.musicFilter;
    if (!ctx || !filter) return;
    try {
      const t0 = barStart + note.at;
      const end = t0 + note.dur;
      const attack = Math.min(note.attack, note.dur * 0.4);
      const releaseStart = Math.max(t0 + attack + 0.02, end - note.release);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = note.type;
      osc.frequency.setValueAtTime(Math.max(20, note.freq), t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, note.gain), t0 + attack);
      gain.gain.setValueAtTime(Math.max(0.0002, note.gain), releaseStart);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      osc.connect(gain);
      gain.connect(filter);
      this.musicVoices.add(osc);
      osc.addEventListener('ended', () => this.musicVoices.delete(osc));
      osc.start(t0);
      osc.stop(end + 0.05);
    } catch {
      /* Music must never break the game or effects. */
    }
  }

  private tone(opts: ToneOptions, exactCalm = false): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const t0 = ctx.currentTime + (opts.delay ?? 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(Math.max(20, Math.min(MAX_CUE_HZ, opts.f)), t0);
    if (opts.f2 !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, Math.min(MAX_CUE_HZ, opts.f2)), t0 + opts.d);
    }
    const calmCaps = (this.calm) && !exactCalm;
    if (calmCaps) {
      if (this.calmVoicesThisPlay >= 1) return;
      this.calmVoicesThisPlay += 1;
    }
    const peak = calmCaps ? Math.min(opts.v, UI_CLICK_PEAK) : opts.v;
    const minAttack = calmCaps ? CALM_SOUND_SPEC.minAttackSeconds : MIN_ATTACK_SECONDS;
    const attack = Math.min(Math.max(opts.attack ?? minAttack, minAttack), opts.d * 0.5);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.d);
    osc.connect(gain);
    gain.connect(master);
    this.activeSources.add(osc);
    osc.addEventListener('ended', () => this.activeSources.delete(osc));
    osc.start(t0);
    osc.stop(t0 + opts.d + 0.04);
  }

  /** Motion-tied whoosh layer: skipped under Reduce Motion while the cue stays on. */
  private whoosh(opts: NoiseOptions): void {
    if (this.reducedMotion) return;
    this.noise(opts);
  }

  private noise(opts: NoiseOptions): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    if (this.calm) return;
    const t0 = ctx.currentTime + (opts.delay ?? 0);
    const frames = Math.max(1, Math.floor(ctx.sampleRate * opts.d));
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = opts.q ?? 0.8;
    filter.frequency.setValueAtTime(Math.max(40, opts.f ?? 1200), t0);
    if (opts.f2 !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, opts.f2), t0 + opts.d);
    }
    const gain = ctx.createGain();
    const calmCaps = this.calm;
    const peak = calmCaps ? Math.min(opts.v, UI_CLICK_PEAK) : opts.v;
    const attack = calmCaps ? CALM_SOUND_SPEC.minAttackSeconds : 0.012;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + Math.min(attack, opts.d * 0.5));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.d);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    this.activeSources.add(src);
    src.addEventListener('ended', () => this.activeSources.delete(src));
    src.start(t0);
    src.stop(t0 + opts.d + 0.03);
  }
}
