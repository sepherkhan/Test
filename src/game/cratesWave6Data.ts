/**
 * CRATES WAVE 6: 10 new themed crates with 10 code-drawn skins each (100 skins).
 *
 * Tier shape for the new crates:
 *   crates 1-5: 5 common, 3 rare, 1 epic, 1 legendary
 *   crates 6-9: 5 common, 3 rare, 2 epic
 *   crate 10:   5 common, 3 rare, 1 epic, 1 secret
 * The 12 live crates and 120 live rows in crates.ts stay untouched.
 */

import type { CrateDef, CrateSkinRow, CrateTier } from './crates';

export const WAVE6_CRATE_IDS = [
  'volcano',
  'arcade',
  'desert',
  'knight',
  'jungle',
  'clock_tower',
  'dream',
  'puzzle',
  'night_market',
  'fireworks',
] as const;

export type Wave6CrateId = (typeof WAVE6_CRATE_IDS)[number];

const CRATE_INK: Readonly<Record<Wave6CrateId, string>> = {
  volcano: '#3A2205',
  arcade: '#3F0A3A',
  desert: '#4A3200',
  knight: '#141A40',
  jungle: '#073318',
  clock_tower: '#40260A',
  dream: '#2D1B4D',
  puzzle: '#063B3A',
  night_market: '#401A00',
  fireworks: '#2A0A40',
};

export const WAVE6_CRATE_DEFS: readonly CrateDef[] = [
  { id: 'volcano', name: 'VOLCANO', desc: 'Volcano pals.', tagline: 'Volcano pals.', color: '#FFA726', border: '#FFE9CC', ink: '#3A2205', glow: '255,167,38' },
  { id: 'arcade', name: 'ARCADE', desc: 'Arcade pals.', tagline: 'Arcade pals.', color: '#FF2ED9', border: '#FFE0FA', ink: '#3F0A3A', glow: '255,46,217' },
  { id: 'desert', name: 'DESERT', desc: 'Desert pals.', tagline: 'Desert pals.', color: '#FFD166', border: '#FFF4D6', ink: '#4A3200', glow: '255,209,102' },
  { id: 'knight', name: 'KNIGHT', desc: 'Knight pals.', tagline: 'Knight pals.', color: '#7F9CFF', border: '#E6ECFF', ink: '#141A40', glow: '127,156,255' },
  { id: 'jungle', name: 'JUNGLE', desc: 'Jungle pals.', tagline: 'Jungle pals.', color: '#00A86B', border: '#D6F8E8', ink: '#073318', glow: '0,168,107' },
  { id: 'clock_tower', name: 'CLOCK TOWER', desc: 'Clock tower pals.', tagline: 'Clock tower pals.', color: '#FFB86B', border: '#FFEED6', ink: '#40260A', glow: '255,184,107' },
  { id: 'dream', name: 'DREAM', desc: 'Dream pals.', tagline: 'Dream pals.', color: '#C4A6FF', border: '#F0E8FF', ink: '#2D1B4D', glow: '196,166,255' },
  { id: 'puzzle', name: 'PUZZLE', desc: 'Puzzle pals.', tagline: 'Puzzle pals.', color: '#2EE6D6', border: '#DBFFFA', ink: '#063B3A', glow: '46,230,214' },
  { id: 'night_market', name: 'NIGHT MARKET', desc: 'Night market pals.', tagline: 'Night market pals.', color: '#FF8A3D', border: '#FFE8D6', ink: '#401A00', glow: '255,138,61' },
  { id: 'fireworks', name: 'FIREWORKS', desc: 'Fireworks pals.', tagline: 'Fireworks pals.', color: '#C45CFF', border: '#F0DFFF', ink: '#2A0A40', glow: '196,92,255' },
];

const TIER_EFFECTS: Readonly<Record<CrateTier, readonly string[]>> = {
  uncommon: [],
  common: ['calm-idle'],
  rare: ['calm-idle', 'sway'],
  epic: ['calm-idle', 'sway', 'glow'],
  legendary: ['calm-idle', 'sway', 'glow', 'halo'],
  secret: ['calm-idle', 'orbit', 'sparkle', 'halo'],
};

function row(
  crate: Wave6CrateId,
  id: string,
  name: string,
  tier: CrateTier,
  form: string,
  light: string,
  main: string,
  accent: string,
): CrateSkinRow {
  const ink = CRATE_INK[crate];
  return { id, name, crate, tier, form, palette: [light, main, accent, ink], ink, effects: TIER_EFFECTS[tier] };
}

export const WAVE6_SKIN_ROWS: readonly CrateSkinRow[] = [
  /* -------------------------------- VOLCANO ------------------------------- */
  row('volcano', 'volcano_magma_lamp', 'Magma Lamp', 'common', 'magmalamp', '#FFE9D6', '#3A1B12', '#FF5A3D'),
  row('volcano', 'volcano_ash_puff', 'Ash Puff', 'common', 'ashpuff', '#E8E4E0', '#8A8580', '#FF7A3D'),
  row('volcano', 'volcano_steam_vent', 'Steam Vent', 'common', 'steamvent', '#F4F1EC', '#7A5A48', '#FFFFFF'),
  row('volcano', 'volcano_fire_gem', 'Fire Gem', 'common', 'firegem', '#FFD9B8', '#FF3B30', '#FFB020'),
  row('volcano', 'volcano_rock_heap', 'Rock Heap', 'common', 'rockheap', '#C9B8A8', '#6B5A4E', '#FF8A3D'),
  row('volcano', 'volcano_lava_flow', 'Lava Flow', 'rare', 'lavaflow', '#FFE0C2', '#FF3B30', '#FFD166'),
  row('volcano', 'volcano_ember_spark', 'Ember Spark', 'rare', 'emberspark', '#FFE8B8', '#FF7A1A', '#FFD166'),
  row('volcano', 'volcano_black_glass', 'Black Glass', 'rare', 'blackglass', '#D8D0FF', '#2A1B2E', '#FF5A3D'),
  row('volcano', 'volcano_caldera_king', 'Caldera King', 'epic', 'calderaking', '#FFE0C2', '#8A2A1E', '#FFD166'),
  row('volcano', 'volcano_magma_titan', 'Magma Titan', 'legendary', 'magmatitan', '#FFE8D6', '#4A1E1A', '#FF5A2A'),

  /* --------------------------------- ARCADE ------------------------------- */
  row('arcade', 'arcade_pixel_heart', 'Pixel Heart', 'common', 'pixelheart', '#FFE0F5', '#FF2ED9', '#FFFFFF'),
  row('arcade', 'arcade_coin_slot', 'Coin Slot', 'common', 'coinslot', '#E6EEF8', '#8A9BB0', '#FFD166'),
  row('arcade', 'arcade_joystick', 'Joystick', 'common', 'joystick', '#FFE0F5', '#2A1B44', '#FF3B5C'),
  row('arcade', 'arcade_high_score', 'High Score', 'common', 'highscore', '#1A1038', '#35F2FF', '#FFD166'),
  row('arcade', 'arcade_claw_prize', 'Claw Prize', 'common', 'clawprize', '#FFE8F8', '#9AA7B8', '#FF8FC8'),
  row('arcade', 'arcade_neon_token', 'Neon Token', 'rare', 'neontoken', '#FFE6F8', '#FF2ED9', '#FFD166'),
  row('arcade', 'arcade_pixel_cat', 'Pixel Cat', 'rare', 'pixelcat', '#FFE6C8', '#FFB020', '#2A1B44'),
  row('arcade', 'arcade_boss_sprite', 'Boss Sprite', 'rare', 'bosssprite', '#FFE6F0', '#8A5CFF', '#35F2FF'),
  row('arcade', 'arcade_game_champ', 'Game Champ', 'epic', 'gamechamp', '#FFE6F8', '#FF2ED9', '#FFD166'),
  row('arcade', 'arcade_neon_sprinter', 'Neon Sprinter', 'legendary', 'neonsprinter', '#E6FBFF', '#FF2ED9', '#35F2FF'),

  /* --------------------------------- DESERT ------------------------------- */
  row('desert', 'desert_sand_castle', 'Sand Castle', 'common', 'sandcastle', '#FFF3D6', '#E8B86B', '#FF5C8A'),
  row('desert', 'desert_cactus_pal', 'Cactus Pal', 'common', 'cactuspal', '#EEFFD9', '#3FAE6A', '#FF8FC8'),
  row('desert', 'desert_camel_hump', 'Camel Hump', 'common', 'camelhump', '#FFF0D6', '#C88A4A', '#8A5A2A'),
  row('desert', 'desert_sun_visor', 'Sun Visor', 'common', 'sunvisor', '#FFF3D6', '#FFD166', '#FF8A3D'),
  row('desert', 'desert_dune_wave', 'Dune Wave', 'common', 'dunewave', '#FFF4DC', '#E8B86B', '#FFD166'),
  row('desert', 'desert_scarab_shell', 'Scarab Shell', 'rare', 'scarabshell', '#E8FFF5', '#2FA89A', '#FFD166'),
  row('desert', 'desert_oasis_palm', 'Oasis Palm', 'rare', 'oasispalm', '#FFF3D6', '#3FAE6A', '#35C8F5'),
  row('desert', 'desert_mirage_gate', 'Mirage Gate', 'rare', 'miragegate', '#FFE9F5', '#C88AFF', '#FFD166'),
  row('desert', 'desert_pharaoh_mask', 'Pharaoh Mask', 'epic', 'pharaohmask', '#FFF3D6', '#FFD166', '#2E6BFF'),
  row('desert', 'desert_sun_serpent', 'Sun Serpent', 'legendary', 'sunserpent', '#FFF3C8', '#FFB020', '#FF5C5C'),

  /* --------------------------------- KNIGHT ------------------------------- */
  row('knight', 'knight_tin_shield', 'Tin Shield', 'common', 'tinshield', '#E6EEF8', '#8A9BB0', '#FFD166'),
  row('knight', 'knight_plume_helm', 'Plume Helm', 'common', 'plumehelm', '#E6EEF8', '#9AA7B8', '#FF4D5C'),
  row('knight', 'knight_metal_glove', 'Metal Glove', 'common', 'metalglove', '#E6EEF8', '#8A9BB0', '#FFD166'),
  row('knight', 'knight_cross_visor', 'Cross Visor', 'common', 'crossvisor', '#E8EEFF', '#7F9CFF', '#141A40'),
  row('knight', 'knight_short_sword', 'Short Sword', 'common', 'shortsword', '#F4F8FF', '#C9D3E6', '#FFD166'),
  row('knight', 'knight_pony_helm', 'Pony Helm', 'rare', 'ponyhelm', '#FFF0E6', '#C88A5A', '#7F9CFF'),
  row('knight', 'knight_herald_flag', 'Herald Flag', 'rare', 'heraldflag', '#FFE6EA', '#7F9CFF', '#FFD166'),
  row('knight', 'knight_tower_shield', 'Tower Shield', 'rare', 'towershield', '#E6EEF8', '#7F9CFF', '#FFD166'),
  row('knight', 'knight_royal_guard', 'Royal Guard', 'epic', 'royalguard', '#E8EEFF', '#4A5CC8', '#FFD166'),
  row('knight', 'knight_gilded_dragon', 'Gilded Dragon', 'legendary', 'gildeddragon', '#FFF3C8', '#FFB020', '#FF5C5C'),

  /* --------------------------------- JUNGLE ------------------------------- */
  row('jungle', 'jungle_leaf_crown', 'Leaf Crown', 'common', 'leafcrown', '#E8FFD9', '#00A86B', '#FFD166'),
  row('jungle', 'jungle_monkey_tail', 'Monkey Tail', 'common', 'monkeytail', '#FFE6C8', '#A86A3A', '#5A3418'),
  row('jungle', 'jungle_big_leaf', 'Big Leaf', 'common', 'bigleaf', '#E8FFD9', '#2FA85A', '#8BE04E'),
  row('jungle', 'jungle_tree_frog', 'Tree Frog', 'common', 'treefrog', '#E8FFE0', '#4FD16B', '#FFD166'),
  row('jungle', 'jungle_vine_swing', 'Vine Swing', 'common', 'vineswing', '#E8FFD9', '#3FAE6A', '#C88A3D'),
  row('jungle', 'jungle_river_boat', 'River Boat', 'rare', 'riverboat', '#E6F6FF', '#A86A3A', '#35C8F5'),
  row('jungle', 'jungle_tiger_stripe', 'Tiger Stripe', 'rare', 'tigerstripe', '#FFE9C8', '#FF9A1A', '#2A1B12'),
  row('jungle', 'jungle_toucan_beak', 'Toucan Beak', 'rare', 'toucanbeak', '#E8FFF5', '#2A1B44', '#FFB020'),
  row('jungle', 'jungle_leaf_idol', 'Leaf Idol', 'epic', 'leafidol', '#E8FFD9', '#2FA85A', '#FFD166'),
  row('jungle', 'jungle_golden_jaguar', 'Golden Jaguar', 'legendary', 'goldenjaguar', '#FFF3C8', '#FFB020', '#2A1B12'),

  /* -------------------------------- CLOCK TOWER --------------------------- */
  row('clock_tower', 'clock_tower_gear_tick', 'Gear Tick', 'common', 'geartick', '#FFF3D6', '#C88A3D', '#FFB86B'),
  row('clock_tower', 'clock_tower_bell_clapper', 'Bell Clapper', 'common', 'bellclapper', '#FFF3D6', '#FFB86B', '#8A5A2A'),
  row('clock_tower', 'clock_tower_hour_hand', 'Hour Hand', 'common', 'hourhand', '#FFF3D6', '#4A2E14', '#FFB86B'),
  row('clock_tower', 'clock_tower_pendulum', 'Pendulum', 'common', 'pendulum', '#FFF3D6', '#C88A3D', '#FFD166'),
  row('clock_tower', 'clock_tower_cuckoo_bird', 'Cuckoo Bird', 'common', 'cuckoobird', '#FFF3D6', '#FFB86B', '#8A5A2A'),
  row('clock_tower', 'clock_tower_roof_spire', 'Roof Spire', 'rare', 'roofspire', '#FFE9D6', '#C85A3A', '#FFD166'),
  row('clock_tower', 'clock_tower_cog_stack', 'Cog Stack', 'rare', 'cogstack', '#FFF3D6', '#C88A3D', '#8A5A2A'),
  row('clock_tower', 'clock_tower_sand_timer', 'Sand Timer', 'rare', 'sandtimer', '#FFF3D6', '#FFD166', '#C88A3D'),
  row('clock_tower', 'clock_tower_clock_keeper', 'Clock Keeper', 'epic', 'clockkeeper', '#FFF3D6', '#FFB86B', '#4A2E14'),
  row('clock_tower', 'clock_tower_midnight_chime', 'Midnight Chime', 'epic', 'midnightchime', '#E6E8FF', '#FFB86B', '#FFD166'),

  /* --------------------------------- DREAM -------------------------------- */
  row('dream', 'dream_pillow_puff', 'Pillow Puff', 'common', 'pillowpuff', '#F8F0FF', '#C4A6FF', '#FFD166'),
  row('dream', 'dream_night_cap', 'Night Cap', 'common', 'nightcap', '#E8E0FF', '#8A6BE0', '#FFD166'),
  row('dream', 'dream_sleepy_moon', 'Sleepy Moon', 'common', 'sleepymoon', '#FFF3C8', '#FFD166', '#C4A6FF'),
  row('dream', 'dream_cloud_bed', 'Cloud Bed', 'common', 'cloudbed', '#F4F1FF', '#B7C8FF', '#FFD166'),
  row('dream', 'dream_star_door', 'Star Door', 'common', 'stardoor', '#F0E8FF', '#8A6BE0', '#FFD166'),
  row('dream', 'dream_catcher_hoop', 'Catcher Hoop', 'rare', 'catcherhoop', '#F4F1FF', '#8A6BE0', '#FF8FC8'),
  row('dream', 'dream_counting_sheep', 'Counting Sheep', 'rare', 'countingsheep', '#FFFFFF', '#E8E0FF', '#C4A6FF'),
  row('dream', 'dream_twinkle_trail', 'Twinkle Trail', 'rare', 'twinkletrail', '#F0E8FF', '#C4A6FF', '#FFD166'),
  row('dream', 'dream_lullaby_bird', 'Lullaby Bird', 'epic', 'lullabybird', '#F8F0FF', '#C4A6FF', '#FFD166'),
  row('dream', 'dream_moon_rider', 'Moon Rider', 'epic', 'moonrider', '#FFF3C8', '#C4A6FF', '#FFD166'),

  /* --------------------------------- PUZZLE ------------------------------- */
  row('puzzle', 'puzzle_odd_piece', 'Odd Piece', 'common', 'oddpiece', '#E6FFFA', '#2EE6D6', '#FF8FC8'),
  row('puzzle', 'puzzle_square_pair', 'Square Pair', 'common', 'squarepair', '#E6FFFA', '#2EE6D6', '#8A5CFF'),
  row('puzzle', 'puzzle_dot_grid', 'Dot Grid', 'common', 'dotgrid', '#F4F1FF', '#8A6BE0', '#2EE6D6'),
  row('puzzle', 'puzzle_maze_ball', 'Maze Ball', 'common', 'mazeball', '#E6FFFA', '#2EA8C8', '#FFD166'),
  row('puzzle', 'puzzle_match_pair', 'Match Pair', 'common', 'matchpair', '#FFF3D6', '#FFB020', '#2EE6D6'),
  row('puzzle', 'puzzle_cube_fold', 'Cube Fold', 'rare', 'cubefold', '#E6FFFA', '#2EE6D6', '#FF8FC8'),
  row('puzzle', 'puzzle_hidden_piece', 'Hidden Piece', 'rare', 'hiddenpiece', '#E6FFFA', '#2EC4B6', '#FFD166'),
  row('puzzle', 'puzzle_tangram_cat', 'Tangram Cat', 'rare', 'tangramcat', '#FFF3D6', '#FFB020', '#2EE6D6'),
  row('puzzle', 'puzzle_grid_master', 'Grid Master', 'epic', 'gridmaster', '#E6FFFA', '#2EE6D6', '#FFD166'),
  row('puzzle', 'puzzle_logic_core', 'Logic Core', 'epic', 'logiccore', '#E6FFFA', '#2EA8C8', '#FF8FC8'),

  /* ------------------------------ NIGHT MARKET ---------------------------- */
  row('night_market', 'night_market_lantern_row', 'Lantern Row', 'common', 'lanternrow', '#FFE6C8', '#FF5C3D', '#FFD166'),
  row('night_market', 'night_market_skewer_stick', 'Skewer Stick', 'common', 'skewerstick', '#FFE8D6', '#C85A2A', '#FFD166'),
  row('night_market', 'night_market_steamed_bun', 'Steamed Bun', 'common', 'steamedbun', '#FFF3E6', '#F4C8A0', '#FF8A3D'),
  row('night_market', 'night_market_bubble_tea', 'Bubble Tea', 'common', 'bubbletea', '#FFE8D6', '#C88A5A', '#2A1B2E'),
  row('night_market', 'night_market_fish_ball', 'Fish Ball', 'common', 'fishball', '#E6F6FF', '#FF8A3D', '#FFD166'),
  row('night_market', 'night_market_folding_fan', 'Folding Fan', 'rare', 'foldingfan', '#FFE6F0', '#FF8A3D', '#FFD166'),
  row('night_market', 'night_market_dragon_kite', 'Dragon Kite', 'rare', 'dragonkite', '#FFE6E6', '#FF5C3D', '#FFD166'),
  row('night_market', 'night_market_sugar_dragon', 'Sugar Dragon', 'rare', 'sugardragon', '#FFF3C8', '#FFB020', '#C85A2A'),
  row('night_market', 'night_market_stall_keeper', 'Stall Keeper', 'epic', 'stallkeeper', '#FFE8D6', '#FF8A3D', '#FFD166'),
  row('night_market', 'night_market_neon_lion', 'Neon Lion', 'epic', 'neonlion', '#FFE6C8', '#FF5C8A', '#35F2FF'),

  /* -------------------------------- FIREWORKS ----------------------------- */
  row('fireworks', 'fireworks_sparkler', 'Sparkler', 'common', 'sparkler', '#FFF3C8', '#FFD166', '#FF5C8A'),
  row('fireworks', 'fireworks_rocket_pop', 'Rocket Pop', 'common', 'rocketpop', '#FFE6EA', '#FF5C8A', '#FFD166'),
  row('fireworks', 'fireworks_fuse_coil', 'Fuse Coil', 'common', 'fusecoils', '#FFE8D6', '#C88A3D', '#FF5C3D'),
  row('fireworks', 'fireworks_paper_tube', 'Paper Tube', 'common', 'papertube', '#FFE6EA', '#FF8FB0', '#FFD166'),
  row('fireworks', 'fireworks_peony_burst', 'Peony Burst', 'common', 'peonyburst', '#FFE6EA', '#FF5C8A', '#FFD166'),
  row('fireworks', 'fireworks_ring_burst', 'Ring Burst', 'rare', 'ringburst', '#E6FBFF', '#35F2FF', '#FF5C8A'),
  row('fireworks', 'fireworks_willow_fall', 'Willow Fall', 'rare', 'willowfall', '#FFF3C8', '#FFD166', '#FF8A3D'),
  row('fireworks', 'fireworks_double_bloom', 'Double Bloom', 'rare', 'doublebloom', '#FFE6EA', '#FF5C8A', '#35F2FF'),
  row('fireworks', 'fireworks_finale_sky', 'Finale Sky', 'epic', 'finalesky', '#E6E8FF', '#FF5C8A', '#FFD166'),
  row('fireworks', 'fireworks_eclipse_comet', 'Eclipse Comet', 'secret', 'eclipsecomet', '#F4F1FF', '#2A1B44', '#FFD166'),
];
