/**
 * Soft background music for NEON DODGE, synthesised with WebAudio only.
 * No audio files, no samples and no sudden percussion.
 *
 * Each bar is 2 s long and its pad notes overlap the next bar with slow
 * attacks and releases, so the loop has no click. Menu bars are warm low
 * chords. Run bars are lighter and airier, with low gain so sound effects
 * stay on top. Frequencies stay below 600 Hz and every note is gentle.
 */

export type MusicMode = 'menu' | 'run';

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
}

export interface MusicBar {
  duration: number;
  notes: MusicNote[];
}

export const MUSIC = Object.freeze({
  /** Length of one bar in seconds. */
  barSeconds: 2,
  /** How far ahead notes are scheduled, seconds. */
  lookaheadSeconds: 0.45,
  /** Scheduler tick in milliseconds. */
  schedulerMs: 150,
  /** Quiet music bus gain, relative to the SFX master / limiter input. */
  busLevel: 0.12,
  /** Low-pass filter cutoff keeps every note soft, no bright hiss. */
  filterHz: 1500,
  /** Number of bars in one full chord cycle. */
  cycleBars: 4,
  /** Longest note reaches this far past its bar start (seamless overlap). */
  maxOvershoot: 0.5,
} as const);

/** Menu: warm C / Am / F / G pads. Run: lighter, higher, airy chords. */
const CHORDS: Record<MusicMode, readonly (readonly [number, number, number])[]> = {
  menu: [
    [130.81, 196.0, 329.63],
    [110.0, 164.81, 261.63],
    [87.31, 130.81, 220.0],
    [98.0, 146.83, 246.94],
  ],
  run: [
    [261.63, 329.63, 392.0],
    [220.0, 261.63, 329.63],
    [174.61, 220.0, 349.23],
    [196.0, 246.94, 392.0],
  ],
};

/** One soft accent note per bar, kept in the same chord family. */
const ACCENTS: Record<MusicMode, readonly number[]> = {
  menu: [392.0, 329.63, 440.0, 392.0],
  run: [392.0, 440.0, 349.23, 493.88],
};

/** Deterministic bar for a mode and bar index. Cycles cleanly every 4 bars. */
export function musicBar(mode: MusicMode, index: number): MusicBar {
  const table = CHORDS[mode];
  const cycle = Array.isArray(table) && table.length > 0 ? table : CHORDS.menu;
  const i = ((Math.floor(index) % cycle.length) + cycle.length) % cycle.length;
  const chord = cycle[i];
  const accent = ACCENTS[mode][i];
  const notes: MusicNote[] = [];
  const padGain = mode === 'menu' ? 0.08 : 0.045;
  const padType: OscillatorType = 'sine';

  // Wide, slow pad: starts at the bar start and fades out past the bar line.
  for (const freq of chord) {
    notes.push({
      freq,
      at: 0,
      dur: MUSIC.barSeconds + 0.45,
      gain: padGain,
      attack: mode === 'menu' ? 0.45 : 0.3,
      release: 0.9,
      type: padType,
    });
  }

  if (mode === 'menu') {
    // Calm bell-like top note, very quiet.
    notes.push({
      freq: accent,
      at: 0.45,
      dur: 1.35,
      gain: 0.03,
      attack: 0.18,
      release: 0.65,
      type: 'triangle',
    });
  } else {
    // Lighter run bed: gentle four-note rise, no bass.
    const offsets = [0, 0.5, 1.0, 1.5];
    offsets.forEach((at, k) => {
      notes.push({
        freq: chord[k % chord.length],
        at,
        dur: 0.85,
        gain: 0.028,
        attack: 0.16,
        release: 0.42,
        type: 'sine',
      });
    });
  }

  return { duration: MUSIC.barSeconds, notes };
}

/** True when a note uses a gentle envelope and ends before it can click. */
export function isSoftNote(note: MusicNote): boolean {
  return (
    Number.isFinite(note.freq) &&
    note.freq >= 60 &&
    note.freq <= 600 &&
    note.at >= 0 &&
    note.gain > 0 &&
    note.gain <= 0.09 &&
    note.attack >= 0.1 &&
    note.release >= 0.3 &&
    note.dur > note.attack + note.release
  );
}
