/**
 * CRATES WAVE 5: 9 new themed crates with 10 code-drawn skins each (90 skins).
 *
 * Tier shape for the new crates:
 *   crates 1-4: 5 common, 3 rare, 1 epic, 1 legendary
 *   crates 5-8: 5 common, 3 rare, 2 epic
 *   crate 9:    5 common, 3 rare, 1 epic, 1 secret
 * The 22 existing crates and 220 rows in crates.ts stay untouched; these 9 append after them.
 */

import type { CrateDef, CrateSkinRow, CrateTier } from './crates';

export const WAVE5_CRATE_IDS = [
  'deep_sea',
  'big_top',
  'robot_lab',
  'pirate_crew',
  'frost',
  'dino_park',
  'bloom',
  'ghosts',
  'spellbook',
] as const;

export type Wave5CrateId = (typeof WAVE5_CRATE_IDS)[number];

const CRATE_INK: Readonly<Record<Wave5CrateId, string>> = {
  deep_sea: '#04364D',
  big_top: '#4D1230',
  robot_lab: '#0A3B2A',
  pirate_crew: '#4A3004',
  frost: '#16394D',
  dino_park: '#23420E',
  bloom: '#42134D',
  ghosts: '#1F284D',
  spellbook: '#4D0F1C',
};

export const WAVE5_CRATE_DEFS: readonly CrateDef[] = [
  {
    id: 'deep_sea',
    name: 'DEEP SEA',
    desc: 'Deep sea pals.',
    tagline: 'Deep sea pals.',
    color: '#00B8FF',
    border: '#D9F7FF',
    ink: '#04364D',
    glow: '0,184,255',
  },
  {
    id: 'big_top',
    name: 'BIG TOP',
    desc: 'Big top pals.',
    tagline: 'Big top pals.',
    color: '#FF5CA8',
    border: '#FFE4F0',
    ink: '#4D1230',
    glow: '255,92,168',
  },
  {
    id: 'robot_lab',
    name: 'ROBOT LAB',
    desc: 'Robot lab pals.',
    tagline: 'Robot lab pals.',
    color: '#35E0A1',
    border: '#D9FFF1',
    ink: '#0A3B2A',
    glow: '53,224,161',
  },
  {
    id: 'pirate_crew',
    name: 'PIRATE CREW',
    desc: 'Pirate crew pals.',
    tagline: 'Pirate crew pals.',
    color: '#FFB020',
    border: '#FFF0D4',
    ink: '#4A3004',
    glow: '255,176,32',
  },
  {
    id: 'frost',
    name: 'FROST',
    desc: 'Frost pals.',
    tagline: 'Frost pals.',
    color: '#8FD3FF',
    border: '#EAF7FF',
    ink: '#16394D',
    glow: '143,211,255',
  },
  {
    id: 'dino_park',
    name: 'DINO PARK',
    desc: 'Dino park pals.',
    tagline: 'Dino park pals.',
    color: '#8BE04E',
    border: '#EEFFD9',
    ink: '#23420E',
    glow: '139,224,78',
  },
  {
    id: 'bloom',
    name: 'BLOOM',
    desc: 'Bloom pals.',
    tagline: 'Bloom pals.',
    color: '#E879F9',
    border: '#FCEBFF',
    ink: '#42134D',
    glow: '232,121,249',
  },
  {
    id: 'ghosts',
    name: 'GHOSTS',
    desc: 'Ghost pals.',
    tagline: 'Ghost pals.',
    color: '#B7C8FF',
    border: '#EDF1FF',
    ink: '#1F284D',
    glow: '183,200,255',
  },
  {
    id: 'spellbook',
    name: 'SPELLBOOK',
    desc: 'Spellbook pals.',
    tagline: 'Spellbook pals.',
    color: '#FF4D6D',
    border: '#FFE4E9',
    ink: '#4D0F1C',
    glow: '255,77,109',
  },
];

const TIER_EFFECTS: Readonly<Record<CrateTier, readonly string[]>> = {
  common: ['calm-idle'],
  uncommon: [],
  rare: ['calm-idle', 'sway'],
  epic: ['calm-idle', 'sway', 'glow'],
  legendary: ['calm-idle', 'sway', 'glow', 'halo'],
  secret: ['calm-idle', 'orbit', 'sparkle', 'halo'],
};

function row(
  crate: Wave5CrateId,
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

export const WAVE5_SKIN_ROWS: readonly CrateSkinRow[] = [
  /* -------------------------------- DEEP SEA ------------------------------ */
  row('deep_sea', 'deep_sea_bubble_helm', 'Bubble Helm', 'common', 'bubblehelm', '#E6FBFF', '#35C8F5', '#8FF0E0'),
  row('deep_sea', 'deep_sea_kelp_cape', 'Kelp Cape', 'common', 'kelpcape', '#E8FFE0', '#2FAE6B', '#9BE07A'),
  row('deep_sea', 'deep_sea_clam_shell', 'Clam Shell', 'common', 'clamshell', '#FFF3E6', '#F2B8A0', '#FFE6F0'),
  row('deep_sea', 'deep_sea_tiny_seahorse', 'Tiny Seahorse', 'common', 'seahorse', '#FFF8E0', '#FFB84D', '#8CE8FF'),
  row('deep_sea', 'deep_sea_pearl_dot', 'Pearl Dot', 'common', 'pearldot', '#FFFFFF', '#CFE9FF', '#8FD3FF'),
  row('deep_sea', 'deep_sea_angler_lamp', 'Angler Lamp', 'rare', 'anglerlamp', '#08304A', '#1C7CC8', '#FFE37A'),
  row('deep_sea', 'deep_sea_pincer_pair', 'Pincer Pair', 'rare', 'pincerpair', '#FFE9E0', '#F26B4E', '#FFD0A8'),
  row('deep_sea', 'deep_sea_coral_crest', 'Coral Crest', 'rare', 'coralcrest', '#FFEDE0', '#FF7E7E', '#FFE08A'),
  row('deep_sea', 'deep_sea_reef_warden', 'Reef Warden', 'epic', 'reefwarden', '#E6FFF5', '#2E9E8A', '#7FE3FF'),
  row('deep_sea', 'deep_sea_deep_whale', 'Deep Whale', 'legendary', 'deepwhale', '#E6FBFF', '#2D6FB8', '#7FE3FF'),

  /* --------------------------------- BIG TOP ------------------------------ */
  row('big_top', 'big_top_clown_nose', 'Clown Nose', 'common', 'clownnose', '#FFFFFF', '#FF4D6D', '#FFD36B'),
  row('big_top', 'big_top_tall_hat', 'Tall Hat', 'common', 'tallhat', '#2A1B44', '#7C4DFF', '#FFD36B'),
  row('big_top', 'big_top_juggling_ball', 'Juggling Ball', 'common', 'jugglingball', '#FFF3E6', '#FF8A5C', '#35F2FF'),
  row('big_top', 'big_top_trapeze_bar', 'Trapeze Bar', 'common', 'trapezebar', '#FFE6F0', '#FFD36B', '#8A5CFF'),
  row('big_top', 'big_top_popcorn_box', 'Popcorn Box', 'common', 'popcornbox', '#FFF8E6', '#FF5CA8', '#FFE08A'),
  row('big_top', 'big_top_stilt_boot', 'Stilt Boot', 'rare', 'stiltboot', '#FFE8D6', '#B85A12', '#FFD36B'),
  row('big_top', 'big_top_lion_hoop', 'Lion Hoop', 'rare', 'lionhoop', '#FFF3D6', '#FFB020', '#FF5CA8'),
  row('big_top', 'big_top_ferris_dot', 'Ferris Dot', 'rare', 'ferrisdot', '#E6F6FF', '#35F2FF', '#FF5CA8'),
  row('big_top', 'big_top_ringmaster', 'Ringmaster', 'epic', 'ringmaster', '#FFE9F0', '#FF3E7A', '#FFD36B'),
  row('big_top', 'big_top_striped_tent', 'Striped Tent', 'legendary', 'stripedtent', '#FFF3E6', '#FF5CA8', '#FFD36B'),

  /* ------------------------------- ROBOT LAB ------------------------------ */
  row('robot_lab', 'robot_lab_bolt_head', 'Bolt Head', 'common', 'bolthead', '#E6FFF7', '#9AA7B8', '#FFD36B'),
  row('robot_lab', 'robot_lab_gear_eye', 'Gear Eye', 'common', 'geareye', '#E6FFF7', '#35E0A1', '#35F2FF'),
  row('robot_lab', 'robot_lab_antenna_bot', 'Antenna Bot', 'common', 'antennabot', '#DFFFF4', '#5AC8FA', '#FFD36B'),
  row('robot_lab', 'robot_lab_tin_arm', 'Tin Arm', 'common', 'tinarm', '#EEF3FF', '#9AA7B8', '#FFB020'),
  row('robot_lab', 'robot_lab_spring_leg', 'Spring Leg', 'common', 'springleg', '#E6FFF7', '#4C6B8A', '#35E0A1'),
  row('robot_lab', 'robot_lab_circuit_cat', 'Circuit Cat', 'rare', 'circuitcat', '#E8FFF8', '#35E0A1', '#FF5CA8'),
  row('robot_lab', 'robot_lab_battery_pack', 'Battery Pack', 'rare', 'batterypack', '#F2FFE6', '#8BE04E', '#FFD36B'),
  row('robot_lab', 'robot_lab_wrench_pal', 'Wrench Pal', 'rare', 'wrenchpal', '#E6FBFF', '#7A8FA6', '#FFD36B'),
  row('robot_lab', 'robot_lab_lab_keeper', 'Lab Keeper', 'epic', 'labkeeper', '#E6FFF7', '#2EC4B6', '#FFB020'),
  row('robot_lab', 'robot_lab_mega_mech', 'Mega Mech', 'legendary', 'megamech', '#E0EEFF', '#4C6B8A', '#35E0A1'),

  /* ------------------------------ PIRATE CREW ----------------------------- */
  row('pirate_crew', 'pirate_crew_eye_patch', 'Eye Patch', 'common', 'eyepatch', '#2A1B2E', '#14102E', '#FFD36B'),
  row('pirate_crew', 'pirate_crew_peg_leg', 'Peg Leg', 'common', 'pegleg', '#FFE8C8', '#B06A2A', '#FFD36B'),
  row('pirate_crew', 'pirate_crew_parrot_pet', 'Parrot Pet', 'common', 'parrotpet', '#FFE6E6', '#FF5C5C', '#FFD36B'),
  row('pirate_crew', 'pirate_crew_long_scope', 'Long Scope', 'common', 'longscope', '#FFE8C8', '#C88A3D', '#FFD36B'),
  row('pirate_crew', 'pirate_crew_skull_flag', 'Skull Flag', 'common', 'skullflag', '#2A1B2E', '#F4F1FF', '#FF4D6D'),
  row('pirate_crew', 'pirate_crew_anchor_arm', 'Anchor Arm', 'rare', 'anchorarm', '#E6EEF8', '#8A9BB0', '#FFD36B'),
  row('pirate_crew', 'pirate_crew_ship_wheel', 'Ship Wheel', 'rare', 'shipwheel', '#FFE8C8', '#A86A2A', '#FFD36B'),
  row('pirate_crew', 'pirate_crew_cannon_ball', 'Cannon Ball', 'rare', 'cannonball', '#2A1B2E', '#14102E', '#FF8A3D'),
  row('pirate_crew', 'pirate_crew_sea_captain', 'Sea Captain', 'epic', 'seacaptain', '#E6EEF8', '#2B3A6B', '#FFD36B'),
  row('pirate_crew', 'pirate_crew_ghost_galleon', 'Ghost Galleon', 'legendary', 'ghostgalleon', '#D8FFF5', '#35C8B0', '#FFE37A'),

  /* ---------------------------------- FROST ------------------------------- */
  row('frost', 'frost_crystal_star', 'Crystal Star', 'common', 'crystalstar', '#EAF7FF', '#8FD3FF', '#FFFFFF'),
  row('frost', 'frost_ice_block', 'Ice Block', 'common', 'iceblock', '#E6FBFF', '#B7E6FF', '#FFFFFF'),
  row('frost', 'frost_knit_scarf', 'Knit Scarf', 'common', 'knitscarf', '#FFF0F0', '#FF8FA3', '#8FD3FF'),
  row('frost', 'frost_fur_boot', 'Fur Boot', 'common', 'furboot', '#FFF3E6', '#C9A27A', '#EAF7FF'),
  row('frost', 'frost_ice_wing', 'Ice Wing', 'common', 'icewing', '#F0FBFF', '#8FD3FF', '#D8C7FF'),
  row('frost', 'frost_ice_skater', 'Ice Skater', 'rare', 'iceskater', '#EAF7FF', '#6FC8FF', '#FF8FA3'),
  row('frost', 'frost_snow_globe', 'Snow Globe', 'rare', 'snowglobe', '#FFFFFF', '#B7E6FF', '#FFD36B'),
  row('frost', 'frost_polar_pal', 'Polar Pal', 'rare', 'polarpal', '#F4F1FF', '#EAF7FF', '#8FD3FF'),
  row('frost', 'frost_glacier_guard', 'Glacier Guard', 'epic', 'glacierguard', '#E6FBFF', '#4AA8E8', '#B7C8FF'),
  row('frost', 'frost_aurora_crown', 'Aurora Crown', 'epic', 'auroracrown', '#E6FFF7', '#8BE04E', '#C9A7FF'),

  /* -------------------------------- DINO PARK ----------------------------- */
  row('dino_park', 'dino_park_speckled_egg', 'Speckled Egg', 'common', 'speckledegg', '#FFF3E6', '#8BE04E', '#C88A3D'),
  row('dino_park', 'dino_park_bone_horn', 'Bone Horn', 'common', 'bonehorn', '#F4F1FF', '#D9C7A8', '#8BE04E'),
  row('dino_park', 'dino_park_tiny_claw', 'Tiny Claw', 'common', 'tinyclaw', '#EFFFDF', '#8BE04E', '#FFD36B'),
  row('dino_park', 'dino_park_tail_spike', 'Tail Spike', 'common', 'tailspike', '#DFFFDF', '#4FA85A', '#FFB020'),
  row('dino_park', 'dino_park_diplodocus', 'Diplodocus', 'common', 'diplodocus', '#E8FFD9', '#6FBF4A', '#FFE08A'),
  row('dino_park', 'dino_park_raptor_foot', 'Raptor Foot', 'rare', 'raptorfoot', '#E6FFF0', '#2FA89A', '#FF9B6B'),
  row('dino_park', 'dino_park_amber_drop', 'Amber Drop', 'rare', 'amberdrop', '#FFF3D6', '#FFB020', '#FF8A3D'),
  row('dino_park', 'dino_park_fern_snack', 'Fern Snack', 'rare', 'fernsnack', '#E8FFE0', '#3FAE6A', '#C9F29B'),
  row('dino_park', 'dino_park_fossil_king', 'Fossil King', 'epic', 'fossilking', '#F4F1FF', '#D9C7A8', '#FFD36B'),
  row('dino_park', 'dino_park_meteor_rex', 'Meteor Rex', 'epic', 'meteorrex', '#FFE9DF', '#FF5CA8', '#FFD36B'),

  /* ---------------------------------- BLOOM ------------------------------- */
  row('bloom', 'bloom_petal_puff', 'Petal Puff', 'common', 'petalpuff', '#FFF0F8', '#FF8FC8', '#FFE37A'),
  row('bloom', 'bloom_pot_sprout', 'Pot Sprout', 'common', 'potsprout', '#FFE8D6', '#C88A5A', '#8BE04E'),
  row('bloom', 'bloom_spot_bug', 'Spot Bug', 'common', 'spotbug', '#FFE6E6', '#FF4D6D', '#2A1B2E'),
  row('bloom', 'bloom_dew_drop', 'Dew Drop', 'common', 'dewdrop', '#EAFBFF', '#8FD3FF', '#FFFFFF'),
  row('bloom', 'bloom_bumble_pal', 'Bumble Pal', 'common', 'bumblepal', '#FFF7D6', '#FFD36B', '#2A1B2E'),
  row('bloom', 'bloom_sun_bloom', 'Sun Bloom', 'rare', 'sunbloom', '#FFF3C8', '#FFB020', '#FFD36B'),
  row('bloom', 'bloom_vine_wrap', 'Vine Wrap', 'rare', 'vinewrap', '#E8FFE0', '#3FAE6A', '#8BE04E'),
  row('bloom', 'bloom_splash_can', 'Splash Can', 'rare', 'wateringcan', '#E6F6FF', '#5AC8FA', '#8BE04E'),
  row('bloom', 'bloom_flower_queen', 'Flower Queen', 'epic', 'flowerqueen', '#FFE9F5', '#FF8FC8', '#FFD36B'),
  row('bloom', 'bloom_tiny_biome', 'Tiny Biome', 'epic', 'tinybiome', '#E8FFF5', '#8BE04E', '#B7E6FF'),

  /* --------------------------------- GHOSTS ------------------------------- */
  row('ghosts', 'ghosts_blanket_boo', 'Blanket Boo', 'common', 'blanketboo', '#F4F1FF', '#D8E0FF', '#B7C8FF'),
  row('ghosts', 'ghosts_boo_lantern', 'Boo Lantern', 'common', 'boolantern', '#E6F0FF', '#B7C8FF', '#FFD36B'),
  row('ghosts', 'ghosts_chain_link', 'Chain Link', 'common', 'chainlink', '#E6EEF8', '#8A9BB0', '#B7C8FF'),
  row('ghosts', 'ghosts_tomb_slab', 'Tomb Slab', 'common', 'tombslab', '#E6EEF8', '#9AA7B8', '#B7C8FF'),
  row('ghosts', 'ghosts_bat_wing', 'Bat Wing', 'common', 'batwing', '#2A1B44', '#6B5CA8', '#B7C8FF'),
  row('ghosts', 'ghosts_web_spinner', 'Web Spinner', 'rare', 'webspinner', '#F4F1FF', '#B7C8FF', '#6B5CA8'),
  row('ghosts', 'ghosts_mist_puff', 'Mist Puff', 'rare', 'mistpuff', '#EEF3FF', '#C9D6FF', '#FFFFFF'),
  row('ghosts', 'ghosts_bone_key', 'Bone Key', 'rare', 'bonekey', '#F4F1FF', '#E0D8C8', '#B7C8FF'),
  row('ghosts', 'ghosts_spectral_duke', 'Spectral Duke', 'epic', 'spectralduke', '#E8EEFF', '#7A8CFF', '#B7C8FF'),
  row('ghosts', 'ghosts_phantom_gate', 'Phantom Gate', 'epic', 'phantongate', '#DFE8FF', '#6B7CF0', '#B7C8FF'),

  /* ------------------------------- SPELLBOOK ------------------------------ */
  row('spellbook', 'spellbook_rune_rock', 'Rune Rock', 'common', 'runerock', '#EEF0FF', '#8A8FC8', '#FF4D6D'),
  row('spellbook', 'spellbook_wand_spark', 'Wand Spark', 'common', 'wandspark', '#FFF3D6', '#FFD36B', '#FF4D6D'),
  row('spellbook', 'spellbook_cape_clasp', 'Cape Clasp', 'common', 'capeclasp', '#E8EEFF', '#8A5CFF', '#FFD36B'),
  row('spellbook', 'spellbook_potion_flask', 'Potion Flask', 'common', 'potionflask', '#FFE6F0', '#FF4D6D', '#8FD3FF'),
  row('spellbook', 'spellbook_moon_book', 'Moon Book', 'common', 'moonbook', '#EEF0FF', '#5A6BFF', '#FFD36B'),
  row('spellbook', 'spellbook_scry_orb', 'Scry Orb', 'rare', 'scryorb', '#E6F6FF', '#8A5CFF', '#FF4D6D'),
  row('spellbook', 'spellbook_old_scroll', 'Old Scroll', 'rare', 'oldscroll', '#FFF3D6', '#C88A3D', '#8A5CFF'),
  row('spellbook', 'spellbook_wizard_hat', 'Wizard Hat', 'rare', 'wizardhat', '#EEF0FF', '#5A3FA0', '#FFD36B'),
  row('spellbook', 'spellbook_archmage_staff', 'Archmage Staff', 'epic', 'archmagestaff', '#F4F1FF', '#8A5CFF', '#35F2FF'),
  row('spellbook', 'spellbook_eclipse_owl', 'Eclipse Owl', 'secret', 'eclipseowl', '#F4F1FF', '#5A4BA8', '#FFD36B'),
];
