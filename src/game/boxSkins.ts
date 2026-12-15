/**
 * LOOT BOX skin catalogue: 306 data-only skins.
 *
 * The requested tier counts (160 + 80 + 40 + 10 + 3 + 1) sum to 294, not 306.
 * To keep the requested 306 total, the 12 missing entries are common skins.
 * Actual counts are exported in BOX_SKIN_COUNTS.
 *
 * No canvas, DOM or project imports here. skins.ts turns this data into the
 * shared SkinDef shape and one shared draw function.
 */

export type SkinTier = 'common' | 'uncommon' | 'rare' | 'epic' | 'red' | 'mythic';

export type BoxShape =
  | 'circle'
  | 'diamond'
  | 'star'
  | 'hex'
  | 'ring'
  | 'square'
  | 'capsule'
  | 'triangle'
  | 'heart'
  | 'moon'
  | 'cloud'
  | 'blob'
  | 'leaf'
  | 'spiral'
  | 'flower'
  | 'gem'
  | 'pixel'
  | 'skull'
  | 'ellipse'
  | 'egg'
  | 'creature';

export type BoxTrail =
  | 'none'
  | 'dots'
  | 'fuzz'
  | 'thread'
  | 'dust'
  | 'crumbs'
  | 'glint'
  | 'bubbles'
  | 'drips'
  | 'steam'
  | 'wobble'
  | 'flutter'
  | 'pixel'
  | 'spark'
  | 'snow'
  | 'comet'
  | 'stars'
  | 'smoke'
  | 'ribbon'
  | 'aurora'
  | 'flames'
  | 'embers'
  | 'bolts'
  | 'drops'
  | 'feathers';

export interface BoxSkinData {
  id: string;
  name: string;
  /** 3 or 4 lowercase hex colours: body, mid, outline, optional accent. */
  palette: readonly [string, string, string] | readonly [string, string, string, string];
  shape: BoxShape;
  trail: BoxTrail;
  tier: SkinTier;
}

export const BOX_SHAPES: readonly BoxShape[] = [
  'circle',
  'diamond',
  'star',
  'hex',
  'ring',
  'square',
  'capsule',
  'triangle',
  'heart',
  'moon',
  'cloud',
  'blob',
  'leaf',
  'spiral',
  'flower',
  'gem',
  'pixel',
  'skull',
  'ellipse',
  'egg',
  'creature',
];

export const BOX_TRAILS: readonly BoxTrail[] = [
  'none',
  'dots',
  'fuzz',
  'thread',
  'dust',
  'crumbs',
  'glint',
  'bubbles',
  'drips',
  'steam',
  'wobble',
  'flutter',
  'pixel',
  'spark',
  'snow',
  'comet',
  'stars',
  'smoke',
  'ribbon',
  'aurora',
  'flames',
  'embers',
  'bolts',
  'drops',
  'feathers',
];

const PREFIXES = [
  'Amber',
  'Ash',
  'Azure',
  'Berry',
  'Blaze',
  'Bloom',
  'Brisk',
  'Cinder',
  'Cloud',
  'Coral',
  'Crystal',
  'Dawn',
  'Dusk',
  'Echo',
  'Ember',
  'Fern',
  'Frost',
  'Glow',
] as const;

const NOUNS = [
  'Bat',
  'Bee',
  'Bird',
  'Cat',
  'Crab',
  'Deer',
  'Dove',
  'Fox',
  'Frog',
  'Ghost',
  'Hare',
  'Hawk',
  'Moth',
  'Owl',
  'Pup',
  'Snake',
  'Wolf',
] as const;

/** One explicit four-colour palette per prefix. */
const PALETTES: Record<(typeof PREFIXES)[number], readonly [string, string, string, string]> = {
  Amber: ['#fff3c4', '#ffd166', '#f59e0b', '#7c2d12'],
  Ash: ['#f1f5f9', '#cbd5e1', '#64748b', '#1e293b'],
  Azure: ['#e0f2fe', '#7dd3fc', '#0ea5e9', '#0c4a6e'],
  Berry: ['#fce7f3', '#f9a8d4', '#db2777', '#500724'],
  Blaze: ['#fff7ed', '#fdba74', '#f97316', '#7c2d12'],
  Bloom: ['#fdf2f8', '#f0abfc', '#c026d3', '#4a044e'],
  Brisk: ['#ecfeff', '#a5f3fc', '#06b6d4', '#164e63'],
  Cinder: ['#fef2f2', '#fca5a5', '#dc2626', '#450a0a'],
  Cloud: ['#f8fafc', '#e2e8f0', '#94a3b8', '#334155'],
  Coral: ['#fff1f2', '#fda4af', '#fb7185', '#881337'],
  Crystal: ['#f0fdfa', '#99f6e4', '#14b8a6', '#134e4a'],
  Dawn: ['#fffbeb', '#fde68a', '#f59e0b', '#78350f'],
  Dusk: ['#eef2ff', '#c7d2fe', '#6366f1', '#1e1b4b'],
  Echo: ['#f5f3ff', '#ddd6fe', '#8b5cf6', '#2e1065'],
  Ember: ['#fff7ed', '#fdba74', '#ea580c', '#431407'],
  Fern: ['#f0fdf4', '#bbf7d0', '#22c55e', '#052e16'],
  Frost: ['#f0f9ff', '#bae6fd', '#38bdf8', '#082f49'],
  Glow: ['#fefce8', '#fef08a', '#eab308', '#422006'],
};

/** PIXA is the original mythic pixel spirit: cyan core, lime pixels, deep violet outline. */
const PIXA_PALETTE: readonly [string, string, string, string] = ['#f8fafc', '#a3e635', '#22d3ee', '#1e1b4b'];

function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Tier layout for 306 entries. The first 172 are common because the requested
 * tier counts only cover 294 skins; the other five tiers keep their exact counts.
 */
function tierForIndex(index: number): SkinTier {
  if (index < 172) return 'common';
  if (index < 252) return 'uncommon';
  if (index < 292) return 'rare';
  if (index < 302) return 'epic';
  if (index < 305) return 'red';
  return 'mythic';
}

function buildData(): BoxSkinData[] {
  const out: BoxSkinData[] = [];
  let index = 0;
  for (const prefix of PREFIXES) {
    for (const noun of NOUNS) {
      const name = `${prefix} ${noun}`;
      const isMythic = index === 305;
      out.push({
        id: isMythic ? 'box-pixa' : `box-${slug(name)}`,
        name: isMythic ? 'PIXA' : name,
        palette: isMythic ? PIXA_PALETTE : PALETTES[prefix],
        shape: isMythic ? 'creature' : BOX_SHAPES[(index * 5) % BOX_SHAPES.length],
        trail: isMythic ? 'pixel' : BOX_TRAILS[index % BOX_TRAILS.length],
        tier: tierForIndex(index),
      });
      index++;
    }
  }
  return out;
}

export const BOX_SKIN_DATA: readonly BoxSkinData[] = buildData();

export const BOX_SKIN_COUNTS: Readonly<Record<SkinTier, number>> = {
  common: BOX_SKIN_DATA.filter((s) => s.tier === 'common').length,
  uncommon: BOX_SKIN_DATA.filter((s) => s.tier === 'uncommon').length,
  rare: BOX_SKIN_DATA.filter((s) => s.tier === 'rare').length,
  epic: BOX_SKIN_DATA.filter((s) => s.tier === 'epic').length,
  red: BOX_SKIN_DATA.filter((s) => s.tier === 'red').length,
  mythic: BOX_SKIN_DATA.filter((s) => s.tier === 'mythic').length,
};

const INDEX: ReadonlyMap<string, BoxSkinData> = new Map(BOX_SKIN_DATA.map((skin) => [skin.id, skin]));

export function boxSkinById(id: string): BoxSkinData | undefined {
  return INDEX.get(id);
}

export function isBoxSkinId(value: unknown): value is string {
  return typeof value === 'string' && INDEX.has(value);
}
