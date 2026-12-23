/**
 * Cheat codes for the hidden DEV panel.
 *
 * One config list (`CHEAT_DEFS`) holds every code: its display text, a short description,
 * the matcher and the action. `applyCheatCode(raw)` trims and upper-cases the input, finds
 * the matching entry, applies exactly one action through the normal save stores
 * (`SaveStore` / `CampaignStore`, so the read-merge-write layer and the backup slot keep
 * working), plays a short sound cue and returns a clear message. A bad code changes nothing.
 */

import { DEV_TOOLS_ENABLED } from './config/flags';
import { AudioEngine, type SoundName } from './game/audio';
import { CampaignStore, type CampaignState, type LevelProgress } from './game/campaignSave';
import { STORAGE_KEYS } from './game/config';
import { goldFor, MAX_LEVEL, silverFor } from './game/levels';
import { SaveStore } from './game/save';
import { ALL_SKINS } from './game/skins';
import { readString, writeString } from './game/storage';

/** Hard cap for one SPARKS<number> use. */
export const CHEAT_SPARKS_CAP = 1_000_000;

/** One entry shown in the DEV panel code list. */
export interface CheatCodeInfo {
  /** The code as shown to the owner, for example "UNLOCKALL" or "SPARKS<number>". */
  code: string;
  /** Short syntax pattern for the list. */
  pattern: string;
  /** Short description for the list. */
  description: string;
}

export interface CheatResult {
  ok: boolean;
  message: string;
}

interface CheatContext {
  save: SaveStore;
  campaign: CampaignStore;
}

interface CheatDef extends CheatCodeInfo {
  /** Matcher against the trimmed, upper-cased input. */
  re: RegExp;
  apply: (match: RegExpMatchArray, ctx: CheatContext) => string;
}

function formatInt(value: number): string {
  return Math.round(value).toLocaleString('en-US');
}

function duplicateLevels(level: number, stars: number, best: (id: number) => number): CampaignState['levels'] {
  const levels: CampaignState['levels'] = {};
  for (let i = 1; i <= level; i++) {
    const prog: LevelProgress = { cleared: true, stars, best: best(i) };
    levels[String(i)] = prog;
  }
  return levels;
}

/** Remove the stored name and its local leaderboard rows (the KEEP reset path). */
function clearLocalIdentity(): void {
  const name = readString(STORAGE_KEYS.username, '').trim();
  writeString(STORAGE_KEYS.username, '');
  if (!name) return;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.leaderboard);
    if (!raw) return;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return;
    const target = name.toLowerCase();
    const kept = parsed.filter(
      (row) =>
        !row ||
        typeof row !== 'object' ||
        typeof (row as { username?: unknown }).username !== 'string' ||
        (row as { username: string }).username.toLowerCase() !== target,
    );
    if (kept.length !== parsed.length) window.localStorage.setItem(STORAGE_KEYS.leaderboard, JSON.stringify(kept));
  } catch {
    /* Storage blocked or corrupt rows: the reset still stands. */
  }
}

/**
 * The one config list of cheat codes. Case-insensitive and trimmed on input.
 * Each code maps to exactly one action.
 */
const CHEAT_DEFS: readonly CheatDef[] = [
  {
    code: 'UNLOCKALL',
    pattern: 'UNLOCKALL',
    description: 'Unlock all levels.',
    re: /^UNLOCKALL$/,
    apply: (_m, { campaign }) => {
      // Every level in the campaign table: cleared with 3 stars so all of them open.
      const levels: CampaignState['levels'] = {};
      for (let i = 1; i <= MAX_LEVEL; i++) {
        levels[String(i)] = { cleared: true, stars: 3, best: goldFor(i) };
      }
      campaign.mergeWrite({ levels, lateUnlocked: true });
      return `UNLOCKALL applied. All ${MAX_LEVEL} levels unlocked.`;
    },
  },
  {
    code: 'SPARKS<number>',
    pattern: 'SPARKS<number>',
    description: 'Add that many SPARKS, e.g. SPARKS5000. One use tops out at 1,000,000.',
    re: /^SPARKS(\d+)$/,
    apply: (match, { save }) => {
      const requested = Number(match[1]);
      const capped = !Number.isFinite(requested) || requested > CHEAT_SPARKS_CAP;
      const amount = capped ? CHEAT_SPARKS_CAP : Math.max(0, Math.floor(requested));
      const balance = save.earnSparks(amount);
      const capNote = capped ? ` (capped at ${formatInt(CHEAT_SPARKS_CAP)} per use)` : '';
      return `Added ${formatInt(amount)} SPARKS${capNote}. Balance: ${formatInt(balance)} SPARKS.`;
    },
  },
  {
    code: 'ALLSKINS',
    pattern: 'ALLSKINS',
    description: 'Give all 410 crate character skins as owned.',
    re: /^ALLSKINS$/,
    apply: (_m, { save }) => {
      const ids = ALL_SKINS.map((skin) => skin.id);
      save.mergeWrite({ owned: ids });
      return `ALLSKINS applied. All ${ids.length} skins, including crate secrets, are owned.`;
    },
  },
  {
    code: 'STARS25',
    pattern: 'STARS25',
    description: 'Give 2 stars on levels 1 to 25 and unlock level 26.',
    re: /^STARS25$/,
    apply: (_m, { campaign }) => {
      // Levels 1..25 cleared with exactly 2 stars (merge-safe: higher stored stars are kept).
      // Clearing level 25 opens level 26. Level 26 and later are left as they are.
      const upTo = Math.min(25, MAX_LEVEL);
      campaign.mergeWrite({ levels: duplicateLevels(upTo, 2, silverFor) });
      const unlockNote = MAX_LEVEL >= 26 ? ' Level 26 unlocked.' : '';
      return `STARS25 applied. 2 stars on levels 1 to ${upTo}.${unlockNote}`;
    },
  },
  {
    code: 'RESETPROGRESS',
    pattern: 'RESETPROGRESS',
    description: 'Normal reset. Keeps SPARKS and bought skins.',
    re: /^RESETPROGRESS$/,
    apply: (_m, { save, campaign }) => {
      // The normal (KEEP) reset path from Settings: campaign, stars, best score, other
      // achievements and name are cleared; sparks, bought skins and every setting stay.
      // Spark Saver stays claimed while sparks >= 500 so a reload cannot pay it again.
      campaign.reset({ keepShardSaver: true });
      save.resetProgress(false);
      clearLocalIdentity();
      return 'Progress reset. Campaign, best score and name cleared; SPARKS and bought skins kept.';
    },
  },
];

/** The list of codes for the DEV panel: pattern/code and a short description. */
export const CHEAT_CODES: readonly CheatCodeInfo[] = DEV_TOOLS_ENABLED
  ? CHEAT_DEFS.map(({ code, pattern, description }) => ({
      code,
      pattern,
      description,
    }))
  : [];

let cueEngine: AudioEngine | null = null;

function playCueWith(sound: boolean, volume: number, cue: SoundName): void {
  try {
    if (!cueEngine) cueEngine = new AudioEngine();
    cueEngine.setEnabled(sound);
    cueEngine.setVolume(volume);
    cueEngine.play(cue);
  } catch {
    /* Sound is optional feedback; the code still applies. */
  }
}

/** Short sound cue, gated by the saved sound setting and volume. Never breaks a cheat. */
function playCue(save: SaveStore, cue: SoundName): void {
  playCueWith(save.current.sound && !save.current.muted, save.current.volSfx, cue);
}

/** Cue for a rejected code: read the sound preference only, never create or write a save. */
function playStoredCue(cue: SoundName): void {
  let sound = true;
  let volume = 100;
  try {
    const raw = readString(STORAGE_KEYS.save, '');
    if (raw) {
      const parsed = JSON.parse(raw) as { sound?: unknown; volSfx?: unknown; volume?: unknown; muted?: unknown; mute?: unknown };
      if (typeof parsed.sound === 'boolean') sound = parsed.sound;
      if (parsed.muted === true || parsed.mute === true) sound = false;
      if (typeof parsed.volSfx === 'number' && Number.isFinite(parsed.volSfx)) volume = parsed.volSfx;
      else if (typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)) volume = parsed.volume;
    }
  } catch {
    /* Corrupt save: use the defaults for the cue only. */
  }
  playCueWith(sound, volume, cue);
}

/**
 * Apply one cheat code.
 * Trims and ignores case. Applies exactly one action through the normal save stores,
 * plays a short sound cue and returns a clear message. A bad code changes nothing.
 */
export function applyCheatCode(raw: string): CheatResult {
  if (!DEV_TOOLS_ENABLED) return { ok: false, message: '' };
  const code = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (!code) return { ok: false, message: 'Enter a code.' };

  for (const def of CHEAT_DEFS) {
    const match = def.re.exec(code);
    if (!match) continue;
    try {
      const save = new SaveStore();
      const campaign = new CampaignStore();
      const message = def.apply(match, { save, campaign });
      // DEV codes never call checkAchievements and never pay badges. A separate guard key
      // stops a later normal load from backfilling badges out of cheated data.
      try {
        window.localStorage.setItem('neonDodge.devGuard', '1');
      } catch {
        /* Storage blocked: the code still applied in memory. */
      }
      playCue(save, 'bonus');
      return { ok: true, message };
    } catch {
      return { ok: false, message: 'The code could not be applied. Try again.' };
    }
  }

  playStoredCue('tick');
  return { ok: false, message: 'Unknown code. Check the DEV code list.' };
}
