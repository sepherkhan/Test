/**
 * Soft background music for NEON DODGE, synthesised with WebAudio only.
 *
 * Two 16-bar loops share one key and tempo: 108 BPM, A minor, Am-F-C-G.
 * Each bar is four beats (about 2.22 s), so one loop lasts about 35.6 s.
 * Menu and run arrangements both use four gentle synth voices (bass, pad,
 * arpeggio and soft bells) with slow attacks and releases, so the loop and
 * mode switches have no click or jump. All frequencies stay at or below
 * 880 Hz and the bus stays quiet under the sound effects.
 */

export type MusicMode = 'menu' | 'run';
export type MusicVoice = 'bass' | 'pad' | 'arp' | 'bell';

export interface MusicNote {
  /** Frequency in Hz. */
  freq: number;
  /** Start offset inside the bar, seconds. */
  at: number;
  /** Total note length, seconds. */
  dur: number;
  /** Peak gain before the quiet music bus. */
  gain: number;
  /** Soft attack time, seconds. */
  attack: number;
  /** Soft release time, seconds (ends at dur). */
  release: number;
  type: OscillatorType;
  /** Which synth voice plays the note. */
  voice: MusicVoice;
}

export interface MusicBar {
  duration: number;
  notes: MusicNote[];
}

export const MUSIC_BPM = 108;
export const MUSIC_KEY = 'A minor';
export const MUSIC_BARS = 16;
export const MUSIC_BEATS_PER_BAR = 4;
export const MUSIC_PROGRESSION = ['Am', 'F', 'C', 'G'] as const;
export const MUSIC_BEAT_SECONDS = 60 / MUSIC_BPM;
export const MUSIC_BAR_SECONDS = MUSIC_BEAT_SECONDS * MUSIC_BEATS_PER_BAR;
export const MUSIC_LOOP_SECONDS = MUSIC_BAR_SECONDS * MUSIC_BARS;

export const MUSIC = Object.freeze({
  bpm: MUSIC_BPM,
  key: MUSIC_KEY,
  beatsPerBar: MUSIC_BEATS_PER_BAR,
  beatSeconds: MUSIC_BEAT_SECONDS,
  bars: MUSIC_BARS,
  progression: MUSIC_PROGRESSION,
  /** Length of one bar in seconds. */
  barSeconds: MUSIC_BAR_SECONDS,
  /** Length of the full 16-bar loop in seconds (about 35.6 s). */
  loopSeconds: MUSIC_LOOP_SECONDS,
  /** How far ahead notes are scheduled, seconds. */
  lookaheadSeconds: 0.45,
  /** Scheduler tick in milliseconds. */
  schedulerMs: 150,
  /** Quiet music bus gain, relative to the SFX master / limiter input. */
  busLevel: 0.12,
  /** Music bus gain multiplier while a sound cue is playing. */
  duckLevel: 0.55,
  /** How long the music stays ducked after a cue, milliseconds. */
  duckMs: 280,
  /** Soft gain crossfade time when a mode changes, seconds. */
  crossfadeSeconds: 0.9,
  /** Low-pass filter cutoff keeps every note soft, no bright hiss. */
  filterHz: 1400,
  /** Number of bars in one full chord cycle. */
  cycleBars: MUSIC_BARS,
  /** Longest note reaches this far past its bar start (seamless overlap). */
  maxOvershoot: 0.65,
} as const);

interface ChordDef {
  name: (typeof MUSIC_PROGRESSION)[number];
  bass: number;
  pad: readonly [number, number, number];
  arp: readonly [number, number, number, number];
  bell: number;
}

const CHORDS: readonly ChordDef[] = [
  {
    name: 'Am',
    bass: 110.0, // A2
    pad: [220.0, 261.63, 329.63], // A3 C4 E4
    arp: [440.0, 523.25, 659.25, 523.25], // A4 C5 E5 C5
    bell: 659.25, // E5
  },
  {
    name: 'F',
    bass: 87.31, // F2
    pad: [174.61, 220.0, 261.63], // F3 A3 C4
    arp: [349.23, 440.0, 523.25, 440.0], // F4 A4 C5 A4
    bell: 523.25, // C5
  },
  {
    name: 'C',
    bass: 130.81, // C3
    pad: [261.63, 329.63, 392.0], // C4 E4 G4
    arp: [392.0, 523.25, 659.25, 523.25], // G4 C5 E5 C5
    bell: 659.25, // E5
  },
  {
    name: 'G',
    bass: 98.0, // G2
    pad: [196.0, 246.94, 293.66], // G3 B3 D4
    arp: [392.0, 493.88, 587.33, 493.88], // G4 B4 D5 B4
    bell: 587.33, // D5
  },
];

/** Chord name for a bar index (shared by menu and run so modes stay aligned). */
export function chordForBar(index: number): (typeof MUSIC_PROGRESSION)[number] {
  const i = ((Math.floor(index) % MUSIC_BARS) + MUSIC_BARS) % MUSIC_BARS;
  return CHORDS[i % CHORDS.length].name;
}

/** Menu bars are warmer with a quieter arpeggio; run bars add a pulsing bass. */
const ARP_PATTERN = [0, 1, 2, 3, 2, 1, 2, 0] as const;
const BELL_BEATS: Record<MusicMode, readonly number[]> = {
  menu: [1.5, 2.0, 1.0, 1.5],
  run: [2.0, 2.5, 1.5, 2.0],
};

/** Deterministic bar for a mode and bar index. Loops cleanly every 16 bars. */
export function musicBar(mode: MusicMode, index: number): MusicBar {
  const i = ((Math.floor(index) % MUSIC_BARS) + MUSIC_BARS) % MUSIC_BARS;
  const chord = CHORDS[i % CHORDS.length];
  const phrase = Math.floor(i / CHORDS.length); // 0..3, gives the loop 16-bar movement
  const notes: MusicNote[] = [];
  const beat = MUSIC_BEAT_SECONDS;
  const bar = MUSIC_BAR_SECONDS;

  // Pad: slow, overlapping chord bed, same chord position in both modes.
  const padGain = mode === 'menu' ? 0.052 : 0.036;
  const padAttack = mode === 'menu' ? 0.55 : 0.4;
  const padRelease = mode === 'menu' ? 0.9 : 0.8;
  for (const freq of chord.pad) {
    notes.push({
      freq,
      at: 0,
      dur: bar + (mode === 'menu' ? 0.35 : 0.25),
      gain: padGain,
      attack: padAttack,
      release: padRelease,
      type: 'sine',
      voice: 'pad',
    });
  }

  // Bass: one long root in menu, two soft half-bar pulses in runs.
  if (mode === 'menu') {
    notes.push({
      freq: chord.bass,
      at: 0,
      dur: bar + 0.05,
      gain: 0.065,
      attack: 0.16,
      release: 0.55,
      type: 'sine',
      voice: 'bass',
    });
  } else {
    const half = bar / 2;
    for (let k = 0; k < 2; k++) {
      notes.push({
        freq: chord.bass,
        at: k * half,
        dur: half - 0.06,
        gain: 0.048,
        attack: 0.1,
        release: 0.35,
        type: 'triangle',
        voice: 'bass',
      });
    }
  }

  // Arp: quarter-note ripples in menu, eighth-note ripples in run.
  if (mode === 'menu') {
    for (let step = 0; step < 4; step++) {
      notes.push({
        freq: chord.arp[step],
        at: step * beat,
        dur: 0.82,
        gain: 0.016,
        attack: 0.08,
        release: 0.35,
        type: 'sine',
        voice: 'arp',
      });
    }
  } else {
    const eighth = beat / 2;
    for (let step = 0; step < 8; step++) {
      const idx = ARP_PATTERN[(step + phrase) % ARP_PATTERN.length];
      notes.push({
        freq: chord.arp[idx],
        at: step * eighth,
        dur: 0.6,
        gain: 0.017,
        attack: 0.07,
        release: 0.3,
        type: 'triangle',
        voice: 'arp',
      });
    }
  }

  // Soft bell: one gentle accent per bar; its beat changes each phrase.
  const bellBeat = BELL_BEATS[mode][phrase] ?? 1.5;
  notes.push({
    freq: chord.bell,
    at: bellBeat * beat,
    dur: mode === 'menu' ? 1.35 : 1.05,
    gain: mode === 'menu' ? 0.024 : 0.018,
    attack: mode === 'menu' ? 0.18 : 0.12,
    release: mode === 'menu' ? 0.6 : 0.45,
    type: 'sine',
    voice: 'bell',
  });

  return { duration: bar, notes };
}

/** True when a note uses a gentle envelope and ends before it can click. */
export function isSoftNote(note: MusicNote): boolean {
  return (
    Number.isFinite(note.freq) &&
    note.freq >= 60 &&
    note.freq <= 880 &&
    note.at >= 0 &&
    note.gain > 0 &&
    note.gain <= 0.09 &&
    note.attack >= 0.05 &&
    note.release >= 0.25 &&
    note.dur > note.attack + note.release
  );
}

/** Music bus target gain with ducking, the Music switch and the player volume applied. */
export function musicGainTarget(musicEnabled: boolean, paused: boolean, ducked = false, volume = 1): number {
  const level = Number.isFinite(volume) ? Math.max(0, Math.min(1, volume)) : 1;
  if (level <= 0) return 0;
  if (!musicEnabled || paused) return 0.0001;
  return MUSIC.busLevel * (ducked ? MUSIC.duckLevel : 1) * level;
}
