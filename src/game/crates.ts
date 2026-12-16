/**
 * CRATE WAVE 2: ten themed character crates with 10 skins each.
 *
 * Every crate has the same even tier shape: 3 common, 2 rare, 2 epic,
 * 2 legendary and 1 secret. No uncommon tier. Old box skins become LEGACY
 * and never drop from these crates.
 */

export type CrateId =
  | 'spaceship'
  | 'animal'
  | 'alien'
  | 'car'
  | 'christmas'
  | 'sports'
  | 'food'
  | 'music'
  | 'fantasy'
  | 'robot'
  | 'ocean'
  | 'dinosaur'
  | 'pickleball'
  | 'garden'
  | 'weather'
  | 'toybox'
  | 'school'
  | 'camping'
  | 'cinema'
  | 'ninja'
  | 'clinic'
  | 'detective';
export type CrateTier = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'secret';

export interface CrateDef {
  id: CrateId;
  name: string;
  /** One-line English description shown on the crate picker card. */
  desc: string;
  /** Legacy alias kept for older callers; same value as desc. */
  tagline: string;
  color: string;
  /** Badge border colour. */
  border: string;
  /** Crate ink colour for the 48 px outline on Wave 2 characters. */
  ink: string;
  glow: string;
}

export interface CrateSkinRow {
  id: string;
  name: string;
  crate: CrateId;
  tier: CrateTier;
  form: string;
  /** Listed palette colours: light, main, accent, extra... */
  palette: readonly string[];
  /** Crate ink colour used for outlines (Wave 2). */
  ink?: string;
  effects?: readonly string[];
}

export const CRATE_WAVE1_IDS: readonly CrateId[] = ['spaceship', 'animal', 'alien', 'car', 'christmas'];
export const CRATE_WAVE2_IDS: readonly CrateId[] = ['sports', 'food', 'music', 'fantasy', 'robot'];
export const CRATE_WAVE3_IDS: readonly CrateId[] = ['ocean', 'dinosaur'];
export const CRATE_WAVE4_IDS: readonly CrateId[] = ['pickleball', 'garden', 'weather', 'toybox', 'school'];
export const CRATE_WAVE5_IDS: readonly CrateId[] = ['camping', 'cinema', 'ninja', 'clinic', 'detective'];

export const CRATES: readonly CrateDef[] = [
  {
    id: 'spaceship',
    name: 'SPACESHIP',
    desc: 'Rockets, saucers and star cruisers',
    tagline: 'Rockets, saucers and star cruisers',
    color: '#38bdf8',
    border: '#d9f4ff',
    ink: '#172554',
    glow: '56,189,248',
  },
  {
    id: 'animal',
    name: 'ANIMAL',
    desc: 'Pets, wild cats and a space whale',
    tagline: 'Pets, wild cats and a space whale',
    color: '#fb923c',
    border: '#ffe2c2',
    ink: '#3b1e0a',
    glow: '251,146,60',
  },
  {
    id: 'alien',
    name: 'ALIEN',
    desc: 'Slimes, squids and alien royalty',
    tagline: 'Slimes, squids and alien royalty',
    color: '#c084fc',
    border: '#f1ddff',
    ink: '#2e1065',
    glow: '192,132,252',
  },
  {
    id: 'car',
    name: 'CAR',
    desc: 'Coupes, monster trucks and a ghost racer',
    tagline: 'Coupes, monster trucks and a ghost racer',
    color: '#f87171',
    border: '#ffd9d9',
    ink: '#450a0a',
    glow: '248,113,113',
  },
  {
    id: 'christmas',
    name: 'CHRISTMAS',
    desc: 'Snow, gifts and a secret Santa',
    tagline: 'Snow, gifts and a secret Santa',
    color: '#4ade80',
    border: '#d9ffe4',
    ink: '#14532d',
    glow: '74,222,128',
  },
  {
    id: 'sports',
    name: 'SPORTS',
    desc: 'Ten athletes drawn in code. Calm, fast, bright.',
    tagline: 'Ten athletes drawn in code. Calm, fast, bright.',
    color: '#38E07B',
    border: '#FFF7E0',
    ink: '#1B1B2F',
    glow: '56,224,123',
  },
  {
    id: 'food',
    name: 'FOOD',
    desc: 'Ten food friends drawn in code, with one golden chef hidden inside.',
    tagline: 'Ten food friends drawn in code, with one golden chef hidden inside.',
    color: '#FF9F43',
    border: '#FFE2B8',
    ink: '#2A1712',
    glow: '255,159,67',
  },
  {
    id: 'music',
    name: 'MUSIC',
    desc: 'Ten music makers drawn in code. Soft beat, bright sound.',
    tagline: 'Ten music makers drawn in code. Soft beat, bright sound.',
    color: '#6B3FA0',
    border: '#FFD36B',
    ink: '#2B2350',
    glow: '107,63,160',
  },
  {
    id: 'fantasy',
    name: 'FANTASY',
    desc: 'Ten storybook characters drawn in code, with one fairy queen hidden inside.',
    tagline: 'Ten storybook characters drawn in code, with one fairy queen hidden inside.',
    color: '#2EC4B6',
    border: '#CFFBF4',
    ink: '#1F1A33',
    glow: '46,196,182',
  },
  {
    id: 'robot',
    name: 'ROBOT',
    desc: 'Ten robots drawn in code. Quiet gears, bright eyes.',
    tagline: 'Ten robots drawn in code. Quiet gears, bright eyes.',
    color: '#4C6B8A',
    border: '#C9D3E6',
    ink: '#14102E',
    glow: '76,107,138',
  },
  {
    id: 'ocean',
    name: 'OCEAN',
    desc: 'Sea friends. One secret.',
    tagline: 'Sea friends. One secret.',
    color: '#0E8FD8',
    border: '#D9F7FF',
    ink: '#17324D',
    glow: '14,143,216',
  },
  {
    id: 'dinosaur',
    name: 'DINOSAUR',
    desc: 'Dino friends. One king.',
    tagline: 'Dino friends. One king.',
    color: '#6E9B2F',
    border: '#FFF0D0',
    ink: '#23331A',
    glow: '110,155,47',
  },
  {
    id: 'pickleball',
    name: 'PICKLEBALL',
    desc: 'Pickleball pals. One dink legend.',
    tagline: 'Pickleball pals. One dink legend.',
    color: '#9BE22D',
    border: '#F2FFD0',
    ink: '#1E2A0A',
    glow: '155,226,45',
  },
  {
    id: 'garden',
    name: 'GARDEN',
    desc: 'Garden pals. One keeper.',
    tagline: 'Garden pals. One keeper.',
    color: '#3CCB6E',
    border: '#D9FFE6',
    ink: '#12351F',
    glow: '60,203,110',
  },
  {
    id: 'weather',
    name: 'WEATHER',
    desc: 'Sky friends. One storm.',
    tagline: 'Sky friends. One storm.',
    color: '#B8F0FF',
    border: '#F0FCFF',
    ink: '#15354A',
    glow: '184,240,255',
  },
  {
    id: 'toybox',
    name: 'TOYBOX',
    desc: 'Toy friends. One king.',
    tagline: 'Toy friends. One king.',
    color: '#FFB13C',
    border: '#FFF1D6',
    ink: '#3A2208',
    glow: '255,177,60',
  },
  {
    id: 'school',
    name: 'SCHOOL',
    desc: 'School pals. One star.',
    tagline: 'School pals. One star.',
    color: '#6C8CFF',
    border: '#E4EBFF',
    ink: '#1A2550',
    glow: '108,140,255',
  },
  {
    id: 'camping',
    name: 'CAMPING',
    desc: 'Camp pals. One bigfoot.',
    tagline: 'Camp pals. One bigfoot.',
    color: '#FF7A1A',
    border: '#FFE4CC',
    ink: '#3A1A08',
    glow: '255,122,26',
  },
  {
    id: 'cinema',
    name: 'CINEMA',
    desc: 'Movie pals. One king.',
    tagline: 'Movie pals. One king.',
    color: '#E6396B',
    border: '#FFDCE6',
    ink: '#3A0F1E',
    glow: '230,57,107',
  },
  {
    id: 'ninja',
    name: 'NINJA',
    desc: 'Ninja pals. One master.',
    tagline: 'Ninja pals. One master.',
    color: '#7A5CFF',
    border: '#E4DDFF',
    ink: '#1B1638',
    glow: '122,92,255',
  },
  {
    id: 'clinic',
    name: 'CLINIC',
    desc: 'Clinic pals. One cure.',
    tagline: 'Clinic pals. One cure.',
    color: '#4FD6C8',
    border: '#D9FFFB',
    ink: '#0E3533',
    glow: '79,214,200',
  },
  {
    id: 'detective',
    name: 'DETECTIVE',
    desc: 'Case pals. One mind.',
    tagline: 'Case pals. One mind.',
    color: '#FFC107',
    border: '#FFF0C2',
    ink: '#3A2A08',
    glow: '255,193,7',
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
  { id: 'animal-rainbow-unicorn', name: 'RAINBOW UNI', crate: 'animal', tier: 'legendary', form: 'unicorn', palette: ['#ffffff', '#f0abfc', '#fde047', '#4a044e'], effects: ['rainbow', 'horn'] },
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

  /* -------------------------------- SPORTS ------------------------------- */
  { id: 'sport_kick', name: 'Kick Kid', crate: 'sports', tier: 'common', form: 'kick', palette: ['#FFFFFF', '#1B1B2F', '#38E07B', '#9BE8FF'], ink: '#1B1B2F', effects: ['slow-spin', 'grass-flecks'] },
  { id: 'sport_hoop', name: 'Hoopster', crate: 'sports', tier: 'common', form: 'hoop', palette: ['#FF8A2B', '#2A1A12', '#FFFFFF', '#FFC56B'], ink: '#1B1B2F', effects: ['soft-bounce', 'bounce-arc'] },
  { id: 'sport_ace', name: 'Ace Bat', crate: 'sports', tier: 'common', form: 'ace', palette: ['#FFF7E0', '#E0475A', '#8A5C3A', '#35F2FF'], ink: '#1B1B2F', effects: ['seam-glint', 'seam-dot'] },
  { id: 'sport_rally', name: 'Racket Kid', crate: 'sports', tier: 'rare', form: 'rally', palette: ['#D7FF3A', '#2B2B44', '#FFFFFF', '#4C7CFF'], ink: '#1B1B2F', effects: ['racket-sway', 'lime-trail'] },
  { id: 'sport_boxer', name: 'Boxer', crate: 'sports', tier: 'rare', form: 'boxer', palette: ['#E0303A', '#FFD36B', '#2B1420', '#FFFFFF'], ink: '#1B1B2F', effects: ['glove-bump', 'warm-trail', 'glove-shine'] },
  { id: 'sport_blade', name: 'Ice Blade', crate: 'sports', tier: 'epic', form: 'blade', palette: ['#BFEFFF', '#1B2A4A', '#2B6BFF', '#FFFFFF'], ink: '#1B1B2F', effects: ['frost-fade', 'ice-line', 'blue-aura'] },
  { id: 'sport_drift', name: 'Drift Racer', crate: 'sports', tier: 'epic', form: 'drift', palette: ['#FF3EA5', '#14102E', '#35F2FF', '#FFD36B'], ink: '#1B1B2F', effects: ['visor-sweep', 'tire-streak', 'magenta-aura'] },
  { id: 'sport_wave', name: 'Wave Rider', crate: 'sports', tier: 'legendary', form: 'wave', palette: ['#35F2FF', '#2B6BFF', '#FFFFFF', '#FFD36B'], ink: '#1B1B2F', effects: ['water-shimmer', 'wave-line', 'aura', 'wave-arc'] },
  { id: 'sport_general', name: 'Field General', crate: 'sports', tier: 'legendary', form: 'general', palette: ['#FFD36B', '#7A4B12', '#14102E', '#FFFFFF'], ink: '#1B1B2F', effects: ['star-glint', 'gold-stars', 'star-aura'] },
  { id: 'sport_champ', name: 'Golden Champ', crate: 'sports', tier: 'secret', form: 'champ', palette: ['#FFD36B', '#FF9A3C', '#FFF3C4', '#0B0A1F'], ink: '#1B1B2F', effects: ['orbit', 'sparkle', 'gold-aura', 'rays'] },

  /* --------------------------------- FOOD -------------------------------- */
  { id: 'food_burger', name: 'Burger', crate: 'food', tier: 'common', form: 'burger', palette: ['#F4A259', '#6B3F2A', '#62B85C', '#FFD05A', '#2A1712'], ink: '#2A1712', effects: ['bob', 'blink', 'lettuce-crumbs'] },
  { id: 'food_donut', name: 'Donut', crate: 'food', tier: 'common', form: 'donut', palette: ['#E8B36A', '#FF7EB6', '#FFE37A', '#7AD7F0', '#2A1712'], ink: '#2A1712', effects: ['rock', 'pink-puffs'] },
  { id: 'food_sushi', name: 'Sushi', crate: 'food', tier: 'common', form: 'sushi', palette: ['#FFF4E0', '#FF8C69', '#263A2E', '#9BD36A', '#2A1712'], ink: '#2A1712', effects: ['side-sway', 'rice-grains'] },
  { id: 'food_pizza', name: 'Pizza', crate: 'food', tier: 'rare', form: 'pizza', palette: ['#D99A4E', '#FFD05A', '#E4573D', '#C93B2E', '#2A1712'], ink: '#2A1712', effects: ['tilt', 'cheese-bubbles'] },
  { id: 'food_taco', name: 'Taco', crate: 'food', tier: 'rare', form: 'taco', palette: ['#F2C14E', '#66B85A', '#E4573D', '#FFD05A', '#2A1712'], ink: '#2A1712', effects: ['rock', 'tomato-cubes'] },
  { id: 'food_icecream', name: 'Ice Cream', crate: 'food', tier: 'epic', form: 'icecream', palette: ['#D9A05B', '#9BE8D8', '#FF9EB5', '#E03A3E', '#2A1712'], ink: '#2A1712', effects: ['drip', 'blink', 'mint-puffs'] },
  { id: 'food_watermelon', name: 'Watermelon', crate: 'food', tier: 'epic', form: 'watermelon', palette: ['#3FAE5A', '#D8F0B0', '#FF6B6B', '#2A1712', '#FFD9D9'], ink: '#2A1712', effects: ['float', 'seed-glint', 'red-arcs'] },
  { id: 'food_hotdog', name: 'Hot Dog', crate: 'food', tier: 'legendary', form: 'hotdog', palette: ['#F4B860', '#FFE0A6', '#D9534F', '#FFD23F', '#2A1712'], ink: '#2A1712', effects: ['side-glide', 'mustard-ribbon'] },
  { id: 'food_candy', name: 'Candy', crate: 'food', tier: 'legendary', form: 'candy', palette: ['#FF6FA8', '#FFC857', '#FFF7FA', '#FFB3CE', '#2A1712'], ink: '#2A1712', effects: ['flutter', 'sugar-rings'] },
  { id: 'food_goldchef', name: 'Golden Chef', crate: 'food', tier: 'secret', form: 'goldchef', palette: ['#FFF7D6', '#FFD24A', '#D99A2B', '#FF5A5F', '#2A1712'], ink: '#2A1712', effects: ['gold-ribbon', 'steam-curls', 'orbit', 'sparkle', 'halo'] },

  /* --------------------------------- MUSIC ------------------------------- */
  { id: 'music_cassette', name: 'Tape Pal', crate: 'music', tier: 'common', form: 'cassette', palette: ['#FF7AC6', '#2B2350', '#FFF7E0', '#35F2FF'], ink: '#2B2350', effects: ['reel-turn', 'note-trail'] },
  { id: 'music_drum', name: 'Drum Bud', crate: 'music', tier: 'common', form: 'drum', palette: ['#E0475A', '#FFF7E0', '#8A5C3A', '#FFD36B'], ink: '#2B2350', effects: ['pulse', 'stick-tap'] },
  { id: 'music_disc', name: 'Disc Spin', crate: 'music', tier: 'common', form: 'disc', palette: ['#1B1B2F', '#35F2FF', '#FF7AC6', '#FFF7E0'], ink: '#2B2350', effects: ['slow-rotation', 'groove-ring'] },
  { id: 'music_phones', name: 'Sound Cans', crate: 'music', tier: 'rare', form: 'phones', palette: ['#35F2FF', '#14102E', '#8A5CFF', '#FFF7E0'], ink: '#2B2350', effects: ['ear-sway', 'cyan-trail', 'rim-glint'] },
  { id: 'music_box', name: 'Boombox', crate: 'music', tier: 'rare', form: 'box', palette: ['#FFB347', '#2B1440', '#1B1B2F', '#FF7AC6'], ink: '#2B2350', effects: ['speaker-rings', 'warm-trail'] },
  { id: 'music_mic', name: 'Mic Drop', crate: 'music', tier: 'epic', form: 'mic', palette: ['#C9D3E6', '#2B2350', '#FF3EA5', '#FFF7E0'], ink: '#2B2350', effects: ['mesh-glint', 'pink-trail', 'magenta-aura'] },
  { id: 'music_guitar', name: 'Guitar Kid', crate: 'music', tier: 'epic', form: 'guitar', palette: ['#D98A3C', '#FFF7E0', '#2B2350', '#35F2FF'], ink: '#2B2350', effects: ['string-shimmer', 'amber-trail', 'amber-aura'] },
  { id: 'music_sax', name: 'Sax Star', crate: 'music', tier: 'legendary', form: 'sax', palette: ['#FFD36B', '#7A4B12', '#FFF3C4', '#8A5CFF'], ink: '#2B2350', effects: ['key-glow', 'gold-line', 'aura', 'note-arcs'] },
  { id: 'music_ball', name: 'Disco Ball', crate: 'music', tier: 'legendary', form: 'ball', palette: ['#C9D3E6', '#8A5CFF', '#35F2FF', '#FFD36B'], ink: '#2B2350', effects: ['mirror-glint', 'gold-sparkles', 'aura', 'soft-beam'] },
  { id: 'music_gold', name: 'Golden Mic', crate: 'music', tier: 'secret', form: 'gold', palette: ['#FFD36B', '#FF9A3C', '#FFF3C4', '#0B0A1F'], ink: '#2B2350', effects: ['orbit', 'sparkle', 'gold-aura', 'note-ring'] },

  /* -------------------------------- FANTASY ------------------------------ */
  { id: 'fantasy_slime', name: 'Moss Slime', crate: 'fantasy', tier: 'common', form: 'slime', palette: ['#8EDB7A', '#4FA45A', '#3D7A46', '#D6F5B8', '#22301F'], ink: '#1F1A33', effects: ['squash', 'blink', 'moss-dots'] },
  { id: 'fantasy_elf', name: 'Star Elf', crate: 'fantasy', tier: 'common', form: 'elf', palette: ['#FFD9B8', '#7D5BA6', '#FFE37A', '#5BC48A', '#2A1B2E'], ink: '#1F1A33', effects: ['side-sway', 'star-lift', 'rising-stars'] },
  { id: 'fantasy_pixie', name: 'Dew Pixie', crate: 'fantasy', tier: 'common', form: 'pixie', palette: ['#8FE3D6', '#BFEFFF', '#E8FBFF', '#FFA7C4', '#1E2E33'], ink: '#1F1A33', effects: ['wing-open', 'dew-lift', 'dew-trail'] },
  { id: 'fantasy_knight', name: 'Iron Knight', crate: 'fantasy', tier: 'rare', form: 'knight', palette: ['#9AA7B8', '#4E5B6B', '#E4573D', '#FFD05A', '#1B2230'], ink: '#1F1A33', effects: ['nod', 'plume-sway', 'pale-motes'] },
  { id: 'fantasy_wizard', name: 'Rune Wizard', crate: 'fantasy', tier: 'rare', form: 'wizard', palette: ['#6C4CD9', '#E8ECF5', '#FFD9B8', '#7FFFE0', '#1D1838'], ink: '#1F1A33', effects: ['hat-sway', 'rune-glow', 'rune-rings'] },
  { id: 'fantasy_unicorn', name: 'Moon Unicorn', crate: 'fantasy', tier: 'epic', form: 'unicorn', palette: ['#F4F1FF', '#8A7BFF', '#FFD86B', '#FFB8D9', '#241C3A'], ink: '#1F1A33', effects: ['mane-sway', 'horn-glow', 'moon-stars'] },
  { id: 'fantasy_castle', name: 'Sky Keep', crate: 'fantasy', tier: 'epic', form: 'castle', palette: ['#B8C7E0', '#65779A', '#7C5CFF', '#FF6B8A', '#1A2138'], ink: '#1F1A33', effects: ['flag-wave', 'float', 'cloud-puffs'] },
  { id: 'fantasy_wyrm', name: 'Ember Wyrm', crate: 'fantasy', tier: 'legendary', form: 'wyrm', palette: ['#E4573D', '#FFB45C', '#A93B2E', '#FFE0A6', '#2E1714'], ink: '#1F1A33', effects: ['wing-open', 'warm-glow', 'ember-rings'] },
  { id: 'fantasy_phoenix', name: 'Sun Phoenix', crate: 'fantasy', tier: 'legendary', form: 'phoenix', palette: ['#FFC83D', '#FF8A3D', '#E4573D', '#FFF1C9', '#331A12'], ink: '#1F1A33', effects: ['wing-lift', 'crest-sway', 'feather-arcs'] },
  { id: 'fantasy_fairyqueen', name: 'Fairy Queen', crate: 'fantasy', tier: 'secret', form: 'fairyqueen', palette: ['#8B6CFF', '#FFE0C2', '#FF9EE8', '#FFD24A', '#2B1640'], ink: '#1F1A33', effects: ['royal-bloom', 'gold-ribbon', 'orbit', 'sparkle', 'royal-halo'] },

  /* --------------------------------- ROBOT ------------------------------- */
  { id: 'robot_tin', name: 'Tin Pal', crate: 'robot', tier: 'common', form: 'tin', palette: ['#C9D3E6', '#4C6B8A', '#FFD36B', '#14102E'], ink: '#14102E', effects: ['antenna-blink', 'bolt-trail'] },
  { id: 'robot_toast', name: 'Toast Bot', crate: 'robot', tier: 'common', form: 'toast', palette: ['#FFB347', '#C9D3E6', '#7A4B12', '#FFF7E0'], ink: '#14102E', effects: ['toast-rise', 'crumb-trail'] },
  { id: 'robot_vac', name: 'Vac Bot', crate: 'robot', tier: 'common', form: 'vac', palette: ['#35F2FF', '#2B2350', '#FFF7E0', '#8A5CFF'], ink: '#14102E', effects: ['turn', 'dust-trail'] },
  { id: 'robot_clock', name: 'Clockwork', crate: 'robot', tier: 'rare', form: 'clock', palette: ['#D98A3C', '#FFF7E0', '#7A4B12', '#FFD36B'], ink: '#14102E', effects: ['clock-hand', 'amber-trail', 'gear-glint'] },
  { id: 'robot_drone', name: 'Hover Drone', crate: 'robot', tier: 'rare', form: 'drone', palette: ['#8A5CFF', '#C9D3E6', '#35F2FF', '#14102E'], ink: '#14102E', effects: ['hover-float', 'violet-trail', 'lens-shine'] },
  { id: 'robot_sat', name: 'Orbit Bot', crate: 'robot', tier: 'epic', form: 'sat', palette: ['#C9D3E6', '#2B6BFF', '#FFD36B', '#14102E'], ink: '#14102E', effects: ['panel-tilt', 'blue-trail', 'blue-aura'] },
  { id: 'robot_droid', name: 'Droid Kid', crate: 'robot', tier: 'epic', form: 'droid', palette: ['#35F2FF', '#1B2A4A', '#FF3EA5', '#FFF7E0'], ink: '#14102E', effects: ['visor-sweep', 'cyan-trail', 'cyan-aura'] },
  { id: 'robot_mech', name: 'Mech Pilot', crate: 'robot', tier: 'legendary', form: 'mech', palette: ['#E0475A', '#2B2350', '#FFD36B', '#C9D3E6'], ink: '#14102E', effects: ['shoulder-glow', 'red-gold-trail', 'aura'] },
  { id: 'robot_titan', name: 'Giant Bot', crate: 'robot', tier: 'legendary', form: 'titan', palette: ['#7A8FA6', '#14102E', '#FFD36B', '#35F2FF'], ink: '#14102E', effects: ['chest-lights', 'gold-sparks', 'aura', 'ground-ring'] },
  { id: 'robot_core', name: 'Omega Core', crate: 'robot', tier: 'secret', form: 'core', palette: ['#FFD36B', '#FF9A3C', '#FFF3C4', '#0B0A1F'], ink: '#14102E', effects: ['orbit', 'sparkle', 'gold-aura', 'ring-pulse'] },

  /* --------------------------------- OCEAN ------------------------------- */
  { id: 'ocean_bubbleray', name: 'Bubble Ray', crate: 'ocean', tier: 'common', form: 'bubbleray', palette: ['#7FD9FF', '#3FB6F2', '#D9F7FF', '#FF8FA3'], ink: '#17324D', effects: ['wings-lift', 'bubble-rise', 'bubble-trail'] },
  { id: 'ocean_coralcrab', name: 'Coral Crab', crate: 'ocean', tier: 'common', form: 'coralcrab', palette: ['#FF8A6B', '#E65C4E', '#FFC7A8', '#FFE18A'], ink: '#3B1F1A', effects: ['claws-open', 'dots-glow', 'sand-trail'] },
  { id: 'ocean_tidepony', name: 'Tide Pony', crate: 'ocean', tier: 'common', form: 'tidepony', palette: ['#FFB86B', '#FF8F5A', '#FFE3B0', '#7CE0D6'], ink: '#33221C', effects: ['body-sway', 'fin-lift', 'foam-trail'] },
  { id: 'ocean_reefturtle', name: 'Reef Turtle', crate: 'ocean', tier: 'rare', form: 'reefturtle', palette: ['#5FCF9A', '#2E9E73', '#B7F0D0', '#FFE0B8'], ink: '#17332B', effects: ['flippers-paddle', 'spots-glow', 'water-rings'] },
  { id: 'ocean_lanternfish', name: 'Lantern Fish', crate: 'ocean', tier: 'rare', form: 'lanternfish', palette: ['#3D6FB8', '#274A86', '#7FE3FF', '#FFE37A'], ink: '#101B33', effects: ['lure-sway', 'bulb-glow', 'orb-trail'] },
  { id: 'ocean_coralguardian', name: 'Coral Guardian', crate: 'ocean', tier: 'epic', form: 'coralguardian', palette: ['#FF7E7E', '#E0526A', '#FFD0B8', '#8AE6D8'], ink: '#2E1B2E', effects: ['shield-float', 'crown-sway', 'coral-ring'] },
  { id: 'ocean_pearlbloom', name: 'Pearl Bloom', crate: 'ocean', tier: 'epic', form: 'pearlbloom', palette: ['#C9A7FF', '#8E6BE0', '#FFF3D6', '#8FE3FF'], ink: '#241B3A', effects: ['shells-open', 'pearl-glow', 'pearl-orb'] },
  { id: 'ocean_stormeel', name: 'Storm Eel', crate: 'ocean', tier: 'legendary', form: 'stormeel', palette: ['#5B6CFF', '#3946C9', '#8FF5FF', '#FFE37A'], ink: '#101638', effects: ['body-curl', 'fin-glow', 'ribbon-trail'] },
  { id: 'ocean_icebergtitan', name: 'Iceberg Titan', crate: 'ocean', tier: 'legendary', form: 'icebergtitan', palette: ['#9CEBFF', '#5AC3EB', '#E9FBFF', '#2D78B8'], ink: '#12314F', effects: ['body-float', 'snow-glow', 'ice-shards'] },
  { id: 'ocean_kraken', name: 'Giant Kraken', crate: 'ocean', tier: 'secret', form: 'kraken', palette: ['#B24BFF', '#6F2AB8', '#FF9E8A', '#FFD24A'], ink: '#1D0F33', effects: ['arm-fan', 'crown-glow', 'bubbles-rise', 'gold-ring'] },

  /* ------------------------------- DINOSAUR ------------------------------ */
  { id: 'dino_hatchling', name: 'Egg Hatchling', crate: 'dinosaur', tier: 'common', form: 'hatchling', palette: ['#A8E06C', '#6FBF4A', '#FFF0D0', '#FFB3A0'], ink: '#23331A', effects: ['shell-rock', 'eye-blink', 'shell-chips'] },
  { id: 'dino_leafstego', name: 'Leaf Stego', crate: 'dinosaur', tier: 'common', form: 'leafstego', palette: ['#7BD88F', '#3FAE6A', '#C9F29B', '#FFE38A'], ink: '#173322', effects: ['plates-sway', 'body-bob', 'leaf-dots'] },
  { id: 'dino_trihorn', name: 'Trihorn Tot', crate: 'dinosaur', tier: 'common', form: 'trihorn', palette: ['#FFC857', '#E89A3C', '#FFE7B0', '#FF8D7A'], ink: '#33220F', effects: ['frill-open', 'horns-lift', 'dust-puffs'] },
  { id: 'dino_swiftclaw', name: 'Swift Claw', crate: 'dinosaur', tier: 'rare', form: 'swiftclaw', palette: ['#6FD6C2', '#2FA89A', '#FF9B6B', '#E9FF8A'], ink: '#13302D', effects: ['crest-sway', 'tail-curl', 'speed-lines'] },
  { id: 'dino_skypterry', name: 'Sky Pterry', crate: 'dinosaur', tier: 'rare', form: 'skypterry', palette: ['#FF9E7A', '#E2665A', '#FFD7A8', '#8FE3FF'], ink: '#321A1A', effects: ['wings-flap', 'body-lift', 'cloud-puffs'] },
  { id: 'dino_mossback', name: 'Mossback', crate: 'dinosaur', tier: 'epic', form: 'mossback', palette: ['#8ED36B', '#4B9B52', '#FFE28A', '#7AD9C8'], ink: '#1C3320', effects: ['neck-sway', 'tree-sway', 'leaf-dots'] },
  { id: 'dino_magmashell', name: 'Magma Shell', crate: 'dinosaur', tier: 'epic', form: 'magmashell', palette: ['#7A5B4A', '#4E3830', '#FF8A3D', '#FFD28A'], ink: '#1F1614', effects: ['tail-sway', 'plate-glow', 'warm-ring'] },
  { id: 'dino_sailspino', name: 'Sail Spino', crate: 'dinosaur', tier: 'legendary', form: 'sailspino', palette: ['#4FA8E8', '#2A6FB8', '#FF7A6B', '#FFE27A'], ink: '#10243B', effects: ['sail-sway', 'dots-glow', 'droplet-trail'] },
  { id: 'dino_prismhorn', name: 'Prism Horn', crate: 'dinosaur', tier: 'legendary', form: 'prismhorn', palette: ['#D8C7FF', '#9A7BE0', '#7FFFE0', '#FFE37A'], ink: '#20173A', effects: ['frill-open', 'crystal-glow', 'sparkle-trail'] },
  { id: 'dino_trexking', name: 'T-Rex King', crate: 'dinosaur', tier: 'secret', form: 'trexking', palette: ['#FF6B4A', '#C8392E', '#FFD24A', '#FFF1D6'], ink: '#2A1412', effects: ['crown-glow', 'gold-rings', 'crown-sparks', 'amber-halo'] },

  /* ------------------------------ PICKLEBALL ----------------------------- */
  { id: 'pickleball_paddle', name: 'Paddle Pal', crate: 'pickleball', tier: 'common', form: 'paddle', palette: ['#B7F23A', '#5E9C1C', '#E9FF9A', '#1E88E5', '#FF7A1A'], ink: '#1E2A0A', effects: ['face-rock', 'ball-bob', 'lime-motes'] },
  { id: 'pickleball_dinkdot', name: 'Dink Dot', crate: 'pickleball', tier: 'common', form: 'dinkdot', palette: ['#FFE14D', '#D19A16', '#FFF6B8', '#1FA38A', '#FFB000'], ink: '#2A2008', effects: ['body-sway', 'hole-blink', 'yellow-dots'] },
  { id: 'pickleball_netnewbie', name: 'Net Newbie', crate: 'pickleball', tier: 'common', form: 'netnewbie', palette: ['#6ED6FF', '#2C7FB8', '#C9F2FF', '#FF7A1A', '#4FB7FF'], ink: '#112A3B', effects: ['net-sway', 'eye-blink', 'net-puffs'] },
  { id: 'pickleball_kitchenkeeper', name: 'Kitchen Keeper', crate: 'pickleball', tier: 'rare', form: 'kitchenkeeper', palette: ['#FF8A3D', '#B84914', '#FFC28F', '#2A9DFF', '#FFB000'], ink: '#32180A', effects: ['rise-settle', 'line-widen', 'orange-dashes'] },
  { id: 'pickleball_servestar', name: 'Serve Star', crate: 'pickleball', tier: 'rare', form: 'servestar', palette: ['#FFD24A', '#C58B00', '#FFF3B0', '#2F8FFF', '#FFD24A'], ink: '#2A2008', effects: ['star-turn', 'ball-arc', 'gold-star-bits'] },
  { id: 'pickleball_rallyduo', name: 'Rally Duo', crate: 'pickleball', tier: 'epic', form: 'rallyduo', palette: ['#2F8FFF', '#164C9E', '#A6D4FF', '#FF5CA8', '#2F8FFF'], ink: '#101F3D', effects: ['paddle-tap', 'blue-pink-dots', 'crossed-tap'] },
  { id: 'pickleball_smashslice', name: 'Smash Slice', crate: 'pickleball', tier: 'epic', form: 'smashslice', palette: ['#7ED957', '#3A8F2A', '#D8FFB0', '#FF5C7A', '#FF8A3D'], ink: '#16300F', effects: ['slice-tilt', 'seed-blink', 'green-arcs'] },
  { id: 'pickleball_courtcrown', name: 'Court Crown', crate: 'pickleball', tier: 'legendary', form: 'courtcrown', palette: ['#FFD24A', '#B88600', '#FFF4B8', '#2F8FFF', '#FFD24A'], ink: '#2A2008', effects: ['crown-float', 'ball-settle', 'blue-streaks'] },
  { id: 'pickleball_picklepower', name: 'Pickle Power', crate: 'pickleball', tier: 'legendary', form: 'picklepower', palette: ['#58D68D', '#1E7A45', '#B8F5CF', '#FF8A3D', '#9BE22D'], ink: '#10321E', effects: ['squash-return', 'lime-pips', 'soft-arms'] },
  { id: 'pickleball_dinklegend', name: 'Dink Legend', crate: 'pickleball', tier: 'secret', form: 'dinklegend', palette: ['#FFD24A', '#B88600', '#FFF6C2', '#9BE22D', '#FFD24A'], ink: '#2A2008', effects: ['paddle-float', 'halo-glow', 'ball-orbit', 'gold-motes', 'gold-ring'] },

  /* --------------------------------- GARDEN ------------------------------ */
  { id: 'garden_sprout', name: 'Sprout Pal', crate: 'garden', tier: 'common', form: 'sprout', palette: ['#3CCB6E', '#238B4A', '#D9FBE3', '#FFE28A'], ink: '#12351F', effects: ['bob', 'leaf-fleck'] },
  { id: 'garden_ladybug', name: 'Dot Ladybug', crate: 'garden', tier: 'common', form: 'ladybug', palette: ['#E84A5F', '#A61E35', '#FFE3E8', '#231A2A'], ink: '#2B1418', effects: ['wing-sway', 'dot-glow'] },
  { id: 'garden_wateringcan', name: 'Watering Can', crate: 'garden', tier: 'common', form: 'watercan', palette: ['#4AA8E8', '#236BB0', '#DFF6FF', '#FFD66B'], ink: '#102C44', effects: ['bob', 'drop-trail'] },
  { id: 'garden_snail', name: 'Garden Snail', crate: 'garden', tier: 'common', form: 'snail', palette: ['#F2B45C', '#C57A2E', '#FFF0C2', '#8FD98A'], ink: '#3A2410', effects: ['slow-slide', 'shell-sway'] },
  { id: 'garden_mushroom', name: 'Moss Mushroom', crate: 'garden', tier: 'uncommon', form: 'mushroom', palette: ['#E85D5D', '#A93232', '#FFF2D8', '#8FE3A0'], ink: '#3A1B1B', effects: ['bob', 'spore-dots'] },
  { id: 'garden_bee', name: 'Busy Bee', crate: 'garden', tier: 'uncommon', form: 'bee', palette: ['#FFD24A', '#D99A1E', '#FFF7D6', '#3B2A10'], ink: '#2B1E08', effects: ['wing-flutter', 'pollen-trail'] },
  { id: 'garden_trowel', name: 'Tiny Trowel', crate: 'garden', tier: 'uncommon', form: 'trowel', palette: ['#B9C7D9', '#6C7F99', '#F2F7FF', '#8FE3A0'], ink: '#1D2A3A', effects: ['dig-bob', 'soil-flecks'] },
  { id: 'garden_rose', name: 'Rose Knight', crate: 'garden', tier: 'rare', form: 'rose', palette: ['#F0557A', '#A82245', '#FFE0E8', '#8FE3A0'], ink: '#3A1020', effects: ['petal-sway', 'petal-trail'] },
  { id: 'garden_sunflower', name: 'Sunny Bloom', crate: 'garden', tier: 'rare', form: 'sunflower', palette: ['#FFD24A', '#D99A1E', '#FFF3C4', '#3FAE6A'], ink: '#3A2A08', effects: ['petal-sway', 'seed-glint'] },
  { id: 'garden_gnome', name: 'Garden Keeper', crate: 'garden', tier: 'epic', form: 'gnome', palette: ['#3CCB6E', '#1E7F48', '#F4FFF7', '#FFD24A'], ink: '#10301D', effects: ['halo', 'sparkle', 'seal'] },

  /* -------------------------------- WEATHER ------------------------------ */
  { id: 'weather_sun', name: 'Sunny Pal', crate: 'weather', tier: 'common', form: 'sun', palette: ['#FFD24A', '#F29E1E', '#FFF4C2', '#FF8A5A'], ink: '#3A2608', effects: ['ray-turn', 'sun-flecks'] },
  { id: 'weather_cloud', name: 'Puff Cloud', crate: 'weather', tier: 'common', form: 'cloud', palette: ['#B8F0FF', '#6FB7D9', '#F2FCFF', '#FFFFFF'], ink: '#17364A', effects: ['float', 'cloud-puffs'] },
  { id: 'weather_rain', name: 'Rainy Drop', crate: 'weather', tier: 'common', form: 'raindrop', palette: ['#4BA8F0', '#246BC2', '#DFF6FF', '#B8F0FF'], ink: '#102A4A', effects: ['bob', 'rain-trail'] },
  { id: 'weather_snow', name: 'Snow Flake', crate: 'weather', tier: 'common', form: 'snowflake', palette: ['#B8F0FF', '#6FA8D9', '#F7FDFF', '#FFFFFF'], ink: '#1A3850', effects: ['slow-spin', 'snow-dots'] },
  { id: 'weather_wind', name: 'Breezy Wind', crate: 'weather', tier: 'uncommon', form: 'wind', palette: ['#9FE8D8', '#4FA89A', '#ECFFF9', '#D9F7FF'], ink: '#123D3A', effects: ['sway', 'wind-lines'] },
  { id: 'weather_rainbow', name: 'Mini Rainbow', crate: 'weather', tier: 'uncommon', form: 'rainbow', palette: ['#FF8A8A', '#FFD24A', '#8FE3FF', '#A8E6A0'], ink: '#2B2440', effects: ['arc-bounce', 'color-dots'] },
  { id: 'weather_fog', name: 'Misty Fog', crate: 'weather', tier: 'uncommon', form: 'fog', palette: ['#C9D7E3', '#8399AE', '#F7FBFF', '#B8F0FF'], ink: '#243746', effects: ['float', 'mist-puffs'] },
  { id: 'weather_storm', name: 'Storm Cloud', crate: 'weather', tier: 'rare', form: 'stormcloud', palette: ['#6F7FD9', '#3A4599', '#DDE6FF', '#FFD24A'], ink: '#151B3D', effects: ['cloud-rumble', 'rain-drops'] },
  { id: 'weather_sunset', name: 'Sunset Glow', crate: 'weather', tier: 'rare', form: 'sunset', palette: ['#FF8A5A', '#D94A6B', '#FFE3B8', '#FFD24A'], ink: '#3A1A24', effects: ['glow-bob', 'warm-dots'] },
  { id: 'weather_thunder', name: 'Thunder King', crate: 'weather', tier: 'epic', form: 'thunderking', palette: ['#B8F0FF', '#4A6FD9', '#F4FBFF', '#FFD24A'], ink: '#12284A', effects: ['halo', 'sparkle', 'seal'] },

  /* -------------------------------- TOYBOX ------------------------------- */
  { id: 'toybox_block', name: 'Toy Block', crate: 'toybox', tier: 'common', form: 'block', palette: ['#FFB13C', '#D97A1E', '#FFF1D6', '#4A8FE8'], ink: '#3A2208', effects: ['bob', 'stud-glint'] },
  { id: 'toybox_ball', name: 'Bouncy Ball', crate: 'toybox', tier: 'common', form: 'ball', palette: ['#FF6F8A', '#D93A5A', '#FFE0E6', '#FFD24A'], ink: '#3A1420', effects: ['bounce', 'stripe-glint'] },
  { id: 'toybox_top', name: 'Spinning Top', crate: 'toybox', tier: 'common', form: 'top', palette: ['#6C8CFF', '#3A4FB8', '#E5EBFF', '#FFB13C'], ink: '#1A2450', effects: ['spin', 'ring-fade'] },
  { id: 'toybox_kite', name: 'Paper Kite', crate: 'toybox', tier: 'common', form: 'kite', palette: ['#FFB13C', '#D96A2E', '#FFF1D6', '#6C8CFF'], ink: '#3A2208', effects: ['kite-sway', 'tail-flutter'] },
  { id: 'toybox_windup', name: 'Wind-Up Bot', crate: 'toybox', tier: 'uncommon', form: 'windup', palette: ['#8FD9E8', '#4A8FA8', '#F0FCFF', '#FFB13C'], ink: '#173440', effects: ['key-turn', 'gear-glint'] },
  { id: 'toybox_train', name: 'Toy Train', crate: 'toybox', tier: 'uncommon', form: 'train', palette: ['#E85D5D', '#A93232', '#FFE5D9', '#FFD24A'], ink: '#3A1818', effects: ['puff-bob', 'steam-dots'] },
  { id: 'toybox_drum', name: 'Toy Drum', crate: 'toybox', tier: 'uncommon', form: 'drum', palette: ['#FFB13C', '#C96A1E', '#FFF1D6', '#6C8CFF'], ink: '#3A2208', effects: ['drum-bump', 'note-dots'] },
  { id: 'toybox_teddy', name: 'Teddy Bear', crate: 'toybox', tier: 'rare', form: 'teddy', palette: ['#C98A5A', '#8A5430', '#FFE8CF', '#FFB13C'], ink: '#3A2012', effects: ['bear-sway', 'button-glint'] },
  { id: 'toybox_plane', name: 'Sky Toy', crate: 'toybox', tier: 'rare', form: 'plane', palette: ['#B8F0FF', '#4A8FE8', '#F4FBFF', '#FFB13C'], ink: '#15304A', effects: ['prop-turn', 'cloud-puffs'] },
  { id: 'toybox_king', name: 'Toybox King', crate: 'toybox', tier: 'epic', form: 'toyking', palette: ['#FFB13C', '#D96A1E', '#FFF3D6', '#6C8CFF'], ink: '#3A2008', effects: ['halo', 'sparkle', 'seal'] },

  /* -------------------------------- SCHOOL ------------------------------- */
  { id: 'school_book', name: 'Book Buddy', crate: 'school', tier: 'common', form: 'book', palette: ['#6C8CFF', '#3A4FB8', '#E9EEFF', '#FFD24A'], ink: '#1A2550', effects: ['page-sway', 'bookmark-glint'] },
  { id: 'school_pencil', name: 'Pencil Pal', crate: 'school', tier: 'common', form: 'pencil', palette: ['#FFD24A', '#D99A1E', '#FFF4C2', '#E85D5D'], ink: '#3A2608', effects: ['bob', 'pencil-dust'] },
  { id: 'school_apple', name: 'Red Apple', crate: 'school', tier: 'common', form: 'apple', palette: ['#E85D5D', '#A93232', '#FFE3E3', '#8FD98A'], ink: '#3A1414', effects: ['bob', 'leaf-sway'] },
  { id: 'school_bag', name: 'Book Bag', crate: 'school', tier: 'common', form: 'bookbag', palette: ['#6C8CFF', '#3A4FB8', '#E9EEFF', '#FFB13C'], ink: '#1A2550', effects: ['bob', 'strap-sway'] },
  { id: 'school_ruler', name: 'Ruler Kid', crate: 'school', tier: 'uncommon', form: 'ruler', palette: ['#FFD24A', '#D99A1E', '#FFF4C2', '#6C8CFF'], ink: '#3A2608', effects: ['tilt', 'tick-glint'] },
  { id: 'school_globe', name: 'Tiny Globe', crate: 'school', tier: 'uncommon', form: 'globe', palette: ['#6C8CFF', '#2E4FA8', '#D9F7FF', '#8FD98A'], ink: '#14244A', effects: ['globe-turn', 'star-dots'] },
  { id: 'school_brush', name: 'Paint Brush', crate: 'school', tier: 'uncommon', form: 'brush', palette: ['#E85D5D', '#A93232', '#FFF1D6', '#6C8CFF'], ink: '#3A1414', effects: ['brush-sway', 'paint-dots'] },
  { id: 'school_science', name: 'Science Kid', crate: 'school', tier: 'rare', form: 'science', palette: ['#8FD9E8', '#3A8FA8', '#F0FCFF', '#FFD24A'], ink: '#143440', effects: ['bubble-rise', 'flask-glint'] },
  { id: 'school_bell', name: 'School Bell', crate: 'school', tier: 'rare', form: 'bell', palette: ['#FFD24A', '#D99A1E', '#FFF4C2', '#E85D5D'], ink: '#3A2608', effects: ['bell-sway', 'star-glint'] },
  { id: 'school_honor', name: 'Honor Student', crate: 'school', tier: 'epic', form: 'honor', palette: ['#6C8CFF', '#3A4FB8', '#F0F3FF', '#FFD24A'], ink: '#16204A', effects: ['halo', 'sparkle', 'seal'] },

  /* -------------------------------- CAMPING ------------------------------ */
  { id: 'camping_tent_tot', name: 'Tent Tot', crate: 'camping', tier: 'common', form: 'tent', palette: ['#FFE0B8', '#FF7A1A', '#FFF6E8', '#2F6B3A'], ink: '#3A1A08', effects: ['tent-sway', 'eye-blink', 'warm-motes'] },
  { id: 'camping_campfire_pop', name: 'Campfire Pop', crate: 'camping', tier: 'common', form: 'campfire', palette: ['#FFE28A', '#FF7A1A', '#E63946', '#4A2210'], ink: '#3A1408', effects: ['flame-flicker', 'log-glow', 'ember-dots'] },
  { id: 'camping_mallow_mate', name: 'Mallow Mate', crate: 'camping', tier: 'common', form: 'mallow', palette: ['#FFF3D6', '#F2B36B', '#FFFFFF', '#FF7A1A'], ink: '#3A2410', effects: ['mallow-bob', 'toast-blink', 'soft-motes'] },
  { id: 'camping_glow_lamp', name: 'Glow Lamp', crate: 'camping', tier: 'common', form: 'lamp', palette: ['#FFE28A', '#FFB13C', '#FFF8E8', '#2E5A4A'], ink: '#3A2408', effects: ['lamp-sway', 'glow-pulse', 'light-dots'] },
  { id: 'camping_compass_pip', name: 'Compass Pip', crate: 'camping', tier: 'uncommon', form: 'compass', palette: ['#FFD36B', '#FF7A1A', '#F4FBFF', '#1F4E5F'], ink: '#14323A', effects: ['needle-turn', 'dial-bob', 'warm-motes'] },
  { id: 'camping_boot_bud', name: 'Boot Bud', crate: 'camping', tier: 'uncommon', form: 'boot', palette: ['#E9B06B', '#8A5430', '#FFF0D6', '#FF7A1A'], ink: '#321A0C', effects: ['boot-bob', 'lace-sway', 'dust-dots'] },
  { id: 'camping_sleepy_bag', name: 'Sleepy Bag', crate: 'camping', tier: 'uncommon', form: 'sleepbag', palette: ['#FFD9A8', '#D46B2E', '#FFF4E2', '#3E5C76'], ink: '#34190A', effects: ['bag-breathe', 'eye-sleep', 'dream-dots'] },
  { id: 'camping_ranger_hat', name: 'Ranger Hat', crate: 'camping', tier: 'rare', form: 'rangerhat', palette: ['#FFE0B8', '#8A5A2B', '#FFD36B', '#2F6B3A'], ink: '#2E1A0C', effects: ['brim-sway', 'badge-glint', 'trail-dots'] },
  { id: 'camping_star_scope', name: 'Star Scope', crate: 'camping', tier: 'rare', form: 'starscope', palette: ['#FFE6B0', '#C47A2C', '#D9F7FF', '#FFD24A'], ink: '#2A2010', effects: ['tube-tilt', 'star-twinkle', 'sky-dots'] },
  { id: 'camping_bigfoot_pal', name: 'Bigfoot Pal', crate: 'camping', tier: 'epic', form: 'bigfoot', palette: ['#FF7A1A', '#B85A12', '#F4E8D6', '#4A2C18'], ink: '#2E1808', effects: ['fur-bob', 'seal-glow', 'pine-dots', 'amber-ring'] },

  /* -------------------------------- CINEMA ------------------------------- */
  { id: 'cinema_ticket_tot', name: 'Ticket Tot', crate: 'cinema', tier: 'common', form: 'ticket', palette: ['#FFD9A8', '#E6396B', '#FFF6E8', '#3A1F2E'], ink: '#3A0F1E', effects: ['ticket-sway', 'eye-blink', 'pink-motes'] },
  { id: 'cinema_popcorn_puff', name: 'Popcorn Puff', crate: 'cinema', tier: 'common', form: 'popcorn', palette: ['#FFF3C4', '#FFE28A', '#E6396B', '#FFF8EC'], ink: '#3A2810', effects: ['puff-bob', 'stripe-dots', 'butter-motes'] },
  { id: 'cinema_clapper_kid', name: 'Clapper Kid', crate: 'cinema', tier: 'common', form: 'clapper', palette: ['#F2F2F2', '#2B2433', '#E6396B', '#FFF6E8'], ink: '#221A2E', effects: ['clap-tilt', 'stripe-shift', 'soft-motes'] },
  { id: 'cinema_glasses_giggle', name: 'Glasses Giggle', crate: 'cinema', tier: 'common', form: 'glasses', palette: ['#FFE0E8', '#E6396B', '#FFF8FC', '#5B2B4A'], ink: '#3A0F1E', effects: ['lens-bob', 'eye-blink', 'pink-motes'] },
  { id: 'cinema_reel_wheel', name: 'Reel Wheel', crate: 'cinema', tier: 'uncommon', form: 'reel', palette: ['#FFDCE5', '#E6396B', '#2B2433', '#FFF6E8'], ink: '#2A1420', effects: ['reel-turn', 'hole-blink', 'pink-motes'] },
  { id: 'cinema_screen_star', name: 'Screen Star', crate: 'cinema', tier: 'uncommon', form: 'screenstar', palette: ['#FFF0B8', '#E6396B', '#FFF8EC', '#FFD24A'], ink: '#3A0F1E', effects: ['star-pulse', 'screen-glow', 'gold-dots'] },
  { id: 'cinema_cammy_cam', name: 'Cammy Cam', crate: 'cinema', tier: 'uncommon', form: 'camera', palette: ['#E6ECF5', '#3E4C66', '#E6396B', '#FFF6E8'], ink: '#1E2838', effects: ['lens-turn', 'cam-bob', 'pink-motes'] },
  { id: 'cinema_projector_pal', name: 'Projector Pal', crate: 'cinema', tier: 'rare', form: 'projector', palette: ['#FFE0B8', '#C45A2E', '#FFF6D6', '#E6396B'], ink: '#3A1E10', effects: ['lens-glow', 'reel-bob', 'beam-dots'] },
  { id: 'cinema_director_hat', name: 'Director Hat', crate: 'cinema', tier: 'rare', form: 'directorhat', palette: ['#F2E6D8', '#5A3E2E', '#E6396B', '#FFF6E8'], ink: '#2E1E16', effects: ['brim-tilt', 'badge-glint', 'pink-motes'] },
  { id: 'cinema_screen_king', name: 'Screen King', crate: 'cinema', tier: 'epic', form: 'screenking', palette: ['#FFD24A', '#E6396B', '#FFF8EC', '#2B2433'], ink: '#3A0F1E', effects: ['crown-float', 'seal-glow', 'gold-dots', 'rose-ring'] },

  /* --------------------------------- NINJA ------------------------------- */
  { id: 'ninja_little_ninja', name: 'Little Ninja', crate: 'ninja', tier: 'common', form: 'littleninja', palette: ['#E9E4FF', '#7A5CFF', '#FFF6E8', '#2A234A'], ink: '#1B1638', effects: ['ninja-bob', 'band-sway', 'violet-motes'] },
  { id: 'ninja_shuri_star', name: 'Shuri Star', crate: 'ninja', tier: 'common', form: 'shuriken', palette: ['#D9D2FF', '#7A5CFF', '#FFF3C4', '#2A234A'], ink: '#1B1638', effects: ['star-spin', 'eye-blink', 'violet-motes'] },
  { id: 'ninja_scroll_puff', name: 'Scroll Puff', crate: 'ninja', tier: 'common', form: 'scroll', palette: ['#FFF0D6', '#D9A05B', '#7A5CFF', '#3A2A1A'], ink: '#2E1E10', effects: ['scroll-rock', 'eye-blink', 'violet-motes'] },
  { id: 'ninja_smoke_puff', name: 'Smoke Puff', crate: 'ninja', tier: 'common', form: 'smokepuff', palette: ['#E6E1F5', '#A99BD9', '#FFFFFF', '#7A5CFF'], ink: '#241E42', effects: ['smoke-drift', 'eye-blink', 'soft-motes'] },
  { id: 'ninja_dojo_drum', name: 'Dojo Drum', crate: 'ninja', tier: 'uncommon', form: 'drum', palette: ['#C45A3A', '#7A2E1E', '#FFE0B8', '#7A5CFF'], ink: '#2A140C', effects: ['drum-bob', 'stick-tap', 'violet-motes'] },
  { id: 'ninja_mask_mate', name: 'Mask Mate', crate: 'ninja', tier: 'uncommon', form: 'mask', palette: ['#E6E1FF', '#7A5CFF', '#FFF6E8', '#2A234A'], ink: '#1B1638', effects: ['mask-tilt', 'eye-blink', 'violet-motes'] },
  { id: 'ninja_bamboo_bend', name: 'Bamboo Bend', crate: 'ninja', tier: 'uncommon', form: 'bamboo', palette: ['#BFE8A8', '#4E9B5A', '#7A5CFF', '#2E5A3A'], ink: '#1E3A26', effects: ['stalk-bend', 'leaf-sway', 'green-motes'] },
  { id: 'ninja_paper_crane', name: 'Paper Crane', crate: 'ninja', tier: 'rare', form: 'crane', palette: ['#FFF6E8', '#7A5CFF', '#E6E1FF', '#3A2F5A'], ink: '#241E42', effects: ['wing-flap', 'crane-bob', 'violet-motes'] },
  { id: 'ninja_shadow_clone', name: 'Shadow Clone', crate: 'ninja', tier: 'rare', form: 'shadowclone', palette: ['#3A335C', '#1B1638', '#7A5CFF', '#FFE37A'], ink: '#0E0A20', effects: ['clone-sway', 'eye-glow', 'violet-dots'] },
  { id: 'ninja_grandmaster', name: 'Grandmaster', crate: 'ninja', tier: 'epic', form: 'grandmaster', palette: ['#E6E1FF', '#7A5CFF', '#FFD24A', '#1B1638'], ink: '#120E2A', effects: ['band-float', 'seal-glow', 'gold-dots', 'violet-ring'] },

  /* --------------------------------- CLINIC ------------------------------ */
  { id: 'clinic_doc_dot', name: 'Doc Dot', crate: 'clinic', tier: 'common', form: 'docdot', palette: ['#E6FFFB', '#4FD6C8', '#FFF6E8', '#2A5A5A'], ink: '#0E3533', effects: ['doc-bob', 'mirror-glint', 'mint-motes'] },
  { id: 'clinic_nurse_nice', name: 'Nurse Nice', crate: 'clinic', tier: 'common', form: 'nursenice', palette: ['#FFF6F6', '#FFE0E8', '#4FD6C8', '#C4424E'], ink: '#3A1A20', effects: ['cap-bob', 'cross-pulse', 'mint-motes'] },
  { id: 'clinic_pill_pal', name: 'Pill Pal', crate: 'clinic', tier: 'common', form: 'pill', palette: ['#FFFFFF', '#4FD6C8', '#FFE28A', '#2A4A5A'], ink: '#123A3A', effects: ['pill-rock', 'eye-blink', 'mint-motes'] },
  { id: 'clinic_bandage_bud', name: 'Bandage Bud', crate: 'clinic', tier: 'common', form: 'bandage', palette: ['#FFF0D6', '#E9B06B', '#4FD6C8', '#3A2A1A'], ink: '#2E2010', effects: ['strip-sway', 'eye-blink', 'mint-motes'] },
  { id: 'clinic_heart_beat', name: 'Heart Beat', crate: 'clinic', tier: 'uncommon', form: 'heartbeat', palette: ['#FFD9E0', '#E84A6B', '#4FD6C8', '#3A1A24'], ink: '#3A1420', effects: ['pulse-line', 'heart-bob', 'mint-motes'] },
  { id: 'clinic_tooth_smile', name: 'Tooth Smile', crate: 'clinic', tier: 'uncommon', form: 'tooth', palette: ['#FFFFFF', '#E6FFFB', '#4FD6C8', '#2A4A5A'], ink: '#143A3A', effects: ['smile-bob', 'sparkle-glint', 'mint-motes'] },
  { id: 'clinic_stetho_pal', name: 'Stetho Pal', crate: 'clinic', tier: 'uncommon', form: 'stetho', palette: ['#D9F7FF', '#4FD6C8', '#3A4A5A', '#FFF6E8'], ink: '#12323A', effects: ['tube-sway', 'tip-pulse', 'mint-motes'] },
  { id: 'clinic_xray_kid', name: 'X-Ray Kid', crate: 'clinic', tier: 'rare', form: 'xray', palette: ['#D9FBFF', '#4FD6C8', '#2B3A4A', '#FFFFFF'], ink: '#102E3A', effects: ['frame-glow', 'xray-sway', 'mint-motes'] },
  { id: 'clinic_microbe_max', name: 'Microbe Max', crate: 'clinic', tier: 'rare', form: 'microbe', palette: ['#D9F7D0', '#4FD6C8', '#FFD36B', '#2A4A3A'], ink: '#143A2E', effects: ['germ-wobble', 'dot-pulse', 'mint-motes'] },
  { id: 'clinic_miracle_cure', name: 'Miracle Cure', crate: 'clinic', tier: 'epic', form: 'cure', palette: ['#E6FFFB', '#4FD6C8', '#FFD24A', '#2A4A5A'], ink: '#0E3533', effects: ['drop-float', 'seal-glow', 'gold-dots', 'mint-ring'] },

  /* ------------------------------- DETECTIVE ----------------------------- */
  { id: 'detective_detective_dot', name: 'Detective Dot', crate: 'detective', tier: 'common', form: 'detectivedot', palette: ['#FFE6A8', '#FFC107', '#4A4A5A', '#FFF6E8'], ink: '#3A2A08', effects: ['cap-bob', 'eye-blink', 'gold-motes'] },
  { id: 'detective_magni_pal', name: 'Magni Pal', crate: 'detective', tier: 'common', form: 'magnifier', palette: ['#FFF0C2', '#FFC107', '#7FD9E8', '#3A2A08'], ink: '#3A2A08', effects: ['lens-bob', 'glint-sweep', 'gold-motes'] },
  { id: 'detective_footprint_pal', name: 'Footprint Pal', crate: 'detective', tier: 'common', form: 'footprint', palette: ['#FFE6A8', '#C48A1E', '#4FD6C8', '#3A2A08'], ink: '#3A2A08', effects: ['print-bob', 'eye-blink', 'gold-motes'] },
  { id: 'detective_keyhole_kid', name: 'Keyhole Kid', crate: 'detective', tier: 'common', form: 'keyhole', palette: ['#FFE08A', '#FFC107', '#3A335C', '#FFF6E8'], ink: '#3A2A08', effects: ['key-sway', 'eye-glow', 'gold-motes'] },
  { id: 'detective_clue_note', name: 'Clue Note', crate: 'detective', tier: 'uncommon', form: 'cluenote', palette: ['#FFF6D6', '#FFC107', '#E6396B', '#3A2A08'], ink: '#3A2A08', effects: ['note-flutter', 'pin-glint', 'gold-motes'] },
  { id: 'detective_lock_pal', name: 'Lock Pal', crate: 'detective', tier: 'uncommon', form: 'lock', palette: ['#FFE08A', '#FFC107', '#4A4A5A', '#FFF6E8'], ink: '#2E2A1A', effects: ['dial-turn', 'eye-blink', 'gold-motes'] },
  { id: 'detective_shadow_spy', name: 'Shadow Spy', crate: 'detective', tier: 'uncommon', form: 'shadowspy', palette: ['#4A445C', '#2B2438', '#FFC107', '#FFF6E8'], ink: '#1E1A28', effects: ['hat-sway', 'eye-blink', 'gold-motes'] },
  { id: 'detective_safe_pal', name: 'Safe Pal', crate: 'detective', tier: 'rare', form: 'safe', palette: ['#D9D9E0', '#6B6B7A', '#FFC107', '#2B2438'], ink: '#24222E', effects: ['dial-turn', 'lock-bob', 'gold-motes'] },
  { id: 'detective_clue_board', name: 'Clue Board', crate: 'detective', tier: 'rare', form: 'clueboard', palette: ['#E9C98A', '#8A5A2B', '#FFC107', '#E6396B'], ink: '#2E2010', effects: ['board-tilt', 'line-pulse', 'gold-motes'] },
  { id: 'detective_mastermind', name: 'Mastermind', crate: 'detective', tier: 'epic', form: 'mastermind', palette: ['#FFE08A', '#FFC107', '#7A5CFF', '#2A2438'], ink: '#2A2008', effects: ['hat-float', 'seal-glow', 'gold-dots', 'violet-ring'] },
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

export const CRATE_TIER_ORDER: readonly CrateTier[] = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'secret'];

/** Counts per crate, checked by tests: live crates use 3/2/2/2/1 and Wave 4 uses 4/3/2/1. */
export const CRATE_COUNTS: Readonly<Record<CrateTier, number>> = {
  common: CRATE_SKIN_ROWS.filter((row) => row.tier === 'common').length,
  uncommon: CRATE_SKIN_ROWS.filter((row) => row.tier === 'uncommon').length,
  rare: CRATE_SKIN_ROWS.filter((row) => row.tier === 'rare').length,
  epic: CRATE_SKIN_ROWS.filter((row) => row.tier === 'epic').length,
  legendary: CRATE_SKIN_ROWS.filter((row) => row.tier === 'legendary').length,
  secret: CRATE_SKIN_ROWS.filter((row) => row.tier === 'secret').length,
};

/**
 * The top collectible (Secret seal) for every crate. Live crates have one Secret
 * skin; GARDEN, WEATHER, TOYBOX and SCHOOL use their single Epic seal.
 */
export const CRATE_SECRET_IDS: Readonly<Record<CrateId, string>> = {
  spaceship: 'ship-void-star',
  animal: 'animal-aurora-whale',
  alien: 'alien-xeno-queen',
  car: 'car-phantom-racer',
  christmas: 'xmas-santa',
  sports: 'sport_champ',
  food: 'food_goldchef',
  music: 'music_gold',
  fantasy: 'fantasy_fairyqueen',
  robot: 'robot_core',
  ocean: 'ocean_kraken',
  dinosaur: 'dino_trexking',
  pickleball: 'pickleball_dinklegend',
  garden: 'garden_gnome',
  weather: 'weather_thunder',
  toybox: 'toybox_king',
  school: 'school_honor',
  camping: 'camping_bigfoot_pal',
  cinema: 'cinema_screen_king',
  ninja: 'ninja_grandmaster',
  clinic: 'clinic_miracle_cure',
  detective: 'detective_mastermind',
};
