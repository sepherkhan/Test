/**
 * PASS D: five themed character crates with 10 skins each.
 *
 * Every crate has the same even tier shape: 3 common, 2 rare, 2 epic,
 * 2 legendary and 1 secret. No uncommon tier. Old box skins become LEGACY
 * and never drop from these crates.
 */

export type CrateId = 'spaceship' | 'animal' | 'alien' | 'car' | 'christmas';
export type CrateTier = 'common' | 'rare' | 'epic' | 'legendary' | 'secret';

export interface CrateDef {
  id: CrateId;
  name: string;
  tagline: string;
  color: string;
  glow: string;
}

export interface CrateSkinRow {
  id: string;
  name: string;
  crate: CrateId;
  tier: CrateTier;
  form: string;
  /** light, main, accent, dark outline */
  palette: readonly [string, string, string, string];
  effects?: readonly string[];
}

export const CRATES: readonly CrateDef[] = [
  {
    id: 'spaceship',
    name: 'SPACESHIP',
    tagline: 'Rockets, saucers and star cruisers',
    color: '#38bdf8',
    glow: '56,189,248',
  },
  {
    id: 'animal',
    name: 'ANIMAL',
    tagline: 'Pets, wild cats and a space whale',
    color: '#fb923c',
    glow: '251,146,60',
  },
  {
    id: 'alien',
    name: 'ALIEN',
    tagline: 'Slimes, squids and alien royalty',
    color: '#c084fc',
    glow: '192,132,252',
  },
  {
    id: 'car',
    name: 'CAR',
    tagline: 'Coupes, monster trucks and a ghost racer',
    color: '#f87171',
    glow: '248,113,113',
  },
  {
    id: 'christmas',
    name: 'CHRISTMAS',
    tagline: 'Snow, gifts and a secret Santa',
    color: '#4ade80',
    glow: '74,222,128',
  },
];

export const CRATE_SKIN_ROWS: readonly CrateSkinRow[] = [
  /* ------------------------------ SPACESHIP ------------------------------ */
  { id: 'ship-starhopper', name: 'STARHOPPER', crate: 'spaceship', tier: 'common', form: 'rocket', palette: ['#f8fbff', '#8fb8ff', '#38bdf8', '#172554'] },
  { id: 'ship-red-comet', name: 'RED COMET', crate: 'spaceship', tier: 'common', form: 'jet', palette: ['#fff1f2', '#ff6b6b', '#fbbf24', '#450a0a'] },
  { id: 'ship-lunar-scout', name: 'LUNAR SCOUT', crate: 'spaceship', tier: 'common', form: 'saucer', palette: ['#f8fafc', '#cbd5e1', '#67e8f9', '#1e293b'] },
  { id: 'ship-astro-blaze', name: 'ASTRO BLAZE', crate: 'spaceship', tier: 'rare', form: 'fighter', palette: ['#fff7ed', '#fb923c', '#38bdf8', '#431407'] },
  { id: 'ship-nebula-wing', name: 'NEBULA WING', crate: 'spaceship', tier: 'rare', form: 'jet', palette: ['#f5f3ff', '#a78bfa', '#f472b6', '#2e1065'] },
  { id: 'ship-quasar-jet', name: 'QUASAR JET', crate: 'spaceship', tier: 'epic', form: 'fighter', palette: ['#ecfeff', '#22d3ee', '#facc15', '#083344'] },
  { id: 'ship-galaxy-cruiser', name: 'GALAXY CRUISER', crate: 'spaceship', tier: 'epic', form: 'cruiser', palette: ['#eff6ff', '#3b82f6', '#86efac', '#0c1a4a'] },
  { id: 'ship-nova-titan', name: 'NOVA TITAN', crate: 'spaceship', tier: 'legendary', form: 'battleship', palette: ['#fff7dc', '#fbbf24', '#ef4444', '#451a03'], effects: ['crown'] },
  { id: 'ship-solar-phoenix', name: 'SOLAR PHOENIX', crate: 'spaceship', tier: 'legendary', form: 'phoenix', palette: ['#fff7ed', '#f97316', '#fde047', '#7c2d12'], effects: ['flames'] },
  { id: 'ship-void-star', name: 'VOID STAR', crate: 'spaceship', tier: 'secret', form: 'voidstar', palette: ['#f5d0fe', '#7c3aed', '#22d3ee', '#0b0618'], effects: ['blackhole', 'orbit', 'sparkle'] },

  /* -------------------------------- ANIMAL ------------------------------- */
  { id: 'animal-tabby-cat', name: 'TABBY CAT', crate: 'animal', tier: 'common', form: 'cat', palette: ['#fff3d6', '#f59e0b', '#fff7ed', '#422006'] },
  { id: 'animal-happy-pup', name: 'HAPPY PUP', crate: 'animal', tier: 'common', form: 'dog', palette: ['#fff7ed', '#d6a06b', '#fb7185', '#3b1e0a'] },
  { id: 'animal-golden-chick', name: 'GOLDEN CHICK', crate: 'animal', tier: 'common', form: 'chick', palette: ['#fffbeb', '#fde047', '#fb923c', '#422006'] },
  { id: 'animal-red-panda', name: 'RED PANDA', crate: 'animal', tier: 'rare', form: 'redpanda', palette: ['#fff1e6', '#f97316', '#7c2d12', '#3b0a06'] },
  { id: 'animal-snow-bunny', name: 'SNOW BUNNY', crate: 'animal', tier: 'rare', form: 'bunny', palette: ['#ffffff', '#e0f2fe', '#f9a8d4', '#1e3a5f'] },
  { id: 'animal-king-lion', name: 'KING LION', crate: 'animal', tier: 'epic', form: 'lion', palette: ['#fef3c7', '#f59e0b', '#b45309', '#451a03'], effects: ['mane'] },
  { id: 'animal-polar-bear', name: 'POLAR BEAR', crate: 'animal', tier: 'epic', form: 'bear', palette: ['#ffffff', '#dbeafe', '#93c5fd', '#1e3a8a'] },
  { id: 'animal-fire-fox', name: 'FIRE FOX', crate: 'animal', tier: 'legendary', form: 'fox', palette: ['#fff7ed', '#fb923c', '#ef4444', '#7c2d12'], effects: ['flames', 'tails'] },
  { id: 'animal-rainbow-unicorn', name: 'RAINBOW UNICORN', crate: 'animal', tier: 'legendary', form: 'unicorn', palette: ['#ffffff', '#f0abfc', '#fde047', '#4a044e'], effects: ['rainbow', 'horn'] },
  { id: 'animal-aurora-whale', name: 'AURORA WHALE', crate: 'animal', tier: 'secret', form: 'whale', palette: ['#ecfeff', '#38bdf8', '#a7f3d0', '#0c2a4a'], effects: ['aurora', 'orbit', 'sparkle'] },

  /* -------------------------------- ALIEN -------------------------------- */
  { id: 'alien-slime-buddy', name: 'SLIME BUDDY', crate: 'alien', tier: 'common', form: 'slime', palette: ['#f0fdf4', '#4ade80', '#bef264', '#052e16'] },
  { id: 'alien-martian-mite', name: 'MARTIAN MITE', crate: 'alien', tier: 'common', form: 'martian', palette: ['#fff1f2', '#fb7185', '#fda4af', '#4c0519'] },
  { id: 'alien-glorp', name: 'GLORP', crate: 'alien', tier: 'common', form: 'tentacle', palette: ['#faf5ff', '#c084fc', '#f0abfc', '#2e1065'] },
  { id: 'alien-zorg', name: 'ZORG', crate: 'alien', tier: 'rare', form: 'threeeye', palette: ['#ecfeff', '#2dd4bf', '#fde047', '#134e4a'] },
  { id: 'alien-space-squid', name: 'SPACE SQUID', crate: 'alien', tier: 'rare', form: 'squid', palette: ['#fff1f2', '#f472b6', '#a78bfa', '#500724'] },
  { id: 'alien-cyber-mantis', name: 'CYBER MANTIS', crate: 'alien', tier: 'epic', form: 'mantis', palette: ['#f0fdfa', '#34d399', '#facc15', '#064e3b'] },
  { id: 'alien-crystal-grey', name: 'CRYSTAL GREY', crate: 'alien', tier: 'epic', form: 'grey', palette: ['#f8fafc', '#cbd5e1', '#a5f3fc', '#1e293b'], effects: ['crystal'] },
  { id: 'alien-galaxy-brain', name: 'GALAXY BRAIN', crate: 'alien', tier: 'legendary', form: 'brain', palette: ['#fdf4ff', '#e879f9', '#22d3ee', '#3b0764'], effects: ['cosmic', 'orbit'] },
  { id: 'alien-overlord-zrg', name: 'OVERLORD ZRG', crate: 'alien', tier: 'legendary', form: 'overlord', palette: ['#fff7ed', '#ef4444', '#a855f7', '#1e1b4b'], effects: ['crown', 'orbit'] },
  { id: 'alien-xeno-queen', name: 'XENO QUEEN', crate: 'alien', tier: 'secret', form: 'queen', palette: ['#f5f3ff', '#8b5cf6', '#f0abfc', '#1e1b4b'], effects: ['crown', 'orbit', 'sparkle'] },

  /* --------------------------------- CAR --------------------------------- */
  { id: 'car-mini-coupe', name: 'MINI COUPE', crate: 'car', tier: 'common', form: 'coupe', palette: ['#eff6ff', '#60a5fa', '#fef08a', '#172554'] },
  { id: 'car-beach-buggy', name: 'BEACH BUGGY', crate: 'car', tier: 'common', form: 'buggy', palette: ['#fff7ed', '#fdba74', '#38bdf8', '#7c2d12'] },
  { id: 'car-taxi-cab', name: 'TAXI CAB', crate: 'car', tier: 'common', form: 'taxi', palette: ['#fffbeb', '#facc15', '#111827', '#422006'] },
  { id: 'car-rally-racer', name: 'RALLY RACER', crate: 'car', tier: 'rare', form: 'rally', palette: ['#fef2f2', '#ef4444', '#f8fafc', '#450a0a'] },
  { id: 'car-hot-rod', name: 'HOT ROD', crate: 'car', tier: 'rare', form: 'hotrod', palette: ['#fef3c7', '#b45309', '#f97316', '#451a03'] },
  { id: 'car-neon-drift', name: 'NEON DRIFT', crate: 'car', tier: 'epic', form: 'drift', palette: ['#f0f9ff', '#0ea5e9', '#f0abfc', '#0c4a6e'] },
  { id: 'car-monster-truck', name: 'MONSTER TRUCK', crate: 'car', tier: 'epic', form: 'monster', palette: ['#fefce8', '#84cc16', '#f97316', '#1a2e05'] },
  { id: 'car-golden-gt', name: 'GOLDEN GT', crate: 'car', tier: 'legendary', form: 'gt', palette: ['#fffbeb', '#fbbf24', '#fef3c7', '#451a03'], effects: ['glint'] },
  { id: 'car-turbo-titan', name: 'TURBO TITAN', crate: 'car', tier: 'legendary', form: 'titan', palette: ['#fef2f2', '#dc2626', '#38bdf8', '#450a0a'], effects: ['turbo'] },
  { id: 'car-phantom-racer', name: 'PHANTOM RACER', crate: 'car', tier: 'secret', form: 'phantom', palette: ['#f5f3ff', '#6366f1', '#22d3ee', '#0b0618'], effects: ['ghost', 'orbit', 'sparkle'] },

  /* ------------------------------ CHRISTMAS ------------------------------ */
  { id: 'xmas-snowman', name: 'SNOWMAN', crate: 'christmas', tier: 'common', form: 'snowman', palette: ['#ffffff', '#e0f2fe', '#fb923c', '#1e3a5f'] },
  { id: 'xmas-gingerbread', name: 'GINGERBREAD', crate: 'christmas', tier: 'common', form: 'gingerbread', palette: ['#fff7ed', '#d97706', '#fca5a5', '#431407'] },
  { id: 'xmas-elf', name: 'ELF', crate: 'christmas', tier: 'common', form: 'elf', palette: ['#fefce8', '#4ade80', '#ef4444', '#14532d'] },
  { id: 'xmas-reindeer', name: 'REINDEER', crate: 'christmas', tier: 'rare', form: 'reindeer', palette: ['#fff7ed', '#b45309', '#fde68a', '#431407'] },
  { id: 'xmas-toy-soldier', name: 'TOY SOLDIER', crate: 'christmas', tier: 'rare', form: 'toy', palette: ['#fef2f2', '#ef4444', '#3b82f6', '#1e1b4b'] },
  { id: 'xmas-snow-queen', name: 'SNOW QUEEN', crate: 'christmas', tier: 'epic', form: 'snowqueen', palette: ['#f0f9ff', '#bae6fd', '#e9d5ff', '#0c4a6e'] },
  { id: 'xmas-yeti', name: 'YETI', crate: 'christmas', tier: 'epic', form: 'yeti', palette: ['#ffffff', '#bfdbfe', '#f472b6', '#1e3a8a'] },
  { id: 'xmas-frost-king', name: 'FROST KING', crate: 'christmas', tier: 'legendary', form: 'frostking', palette: ['#ecfeff', '#67e8f9', '#a5b4fc', '#083344'], effects: ['ice', 'crown'] },
  { id: 'xmas-rudolph', name: 'RUDOLPH', crate: 'christmas', tier: 'legendary', form: 'rudolph', palette: ['#fff7ed', '#a16207', '#ef4444', '#431407'], effects: ['noseglow'] },
  { id: 'xmas-santa', name: 'SANTA', crate: 'christmas', tier: 'secret', form: 'santa', palette: ['#fff1f2', '#e11d48', '#fef3c7', '#450a0a'], effects: ['santa', 'orbit', 'sparkle', 'gift'] },
];

export const CRATE_IDS: readonly CrateId[] = CRATES.map((crate) => crate.id);

export function isCrateId(value: unknown): value is CrateId {
  return typeof value === 'string' && CRATES.some((crate) => crate.id === value);
}

export function getCrate(id: CrateId): CrateDef {
  return CRATES.find((crate) => crate.id === id) ?? CRATES[0];
}

export function skinsInCrate(crate: CrateId): readonly CrateSkinRow[] {
  return CRATE_SKIN_ROWS.filter((row) => row.crate === crate);
}

export const CRATE_TIER_ORDER: readonly CrateTier[] = ['common', 'rare', 'epic', 'legendary', 'secret'];

/** Counts per crate, checked by tests: every crate has the same shape. */
export const CRATE_COUNTS: Readonly<Record<CrateTier, number>> = {
  common: CRATE_SKIN_ROWS.filter((row) => row.tier === 'common').length,
  rare: CRATE_SKIN_ROWS.filter((row) => row.tier === 'rare').length,
  epic: CRATE_SKIN_ROWS.filter((row) => row.tier === 'epic').length,
  legendary: CRATE_SKIN_ROWS.filter((row) => row.tier === 'legendary').length,
  secret: CRATE_SKIN_ROWS.filter((row) => row.tier === 'secret').length,
};

/** One secret and at least one legendary in every crate, and no uncommon. */
export const CRATE_SECRET_IDS: Readonly<Record<CrateId, string>> = {
  spaceship: 'ship-void-star',
  animal: 'animal-aurora-whale',
  alien: 'alien-xeno-queen',
  car: 'car-phantom-racer',
  christmas: 'xmas-santa',
};
