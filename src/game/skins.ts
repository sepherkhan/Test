/**
 * Skin catalogue: 410 themed crate characters (41 crates x 10).
 * The 410 existing skins stay unchanged; Wave 6 adds 10 crates and 100 skins.
 * Old box, shop, event and level skins are retired and no longer exist in the
 * game. Drawing uses the layered character art in `characters.ts`.
 */

import { SHIELD } from './config';
import { TAU } from './math';
import { CRATE_SKIN_ROWS, type CrateId, type CrateTier } from './crates';
import { drawCharacterArt, type CharacterSpec } from './characters';
import { glowCache } from './glowCache';

export type { CrateId, CrateTier } from './crates';
export type { CharacterSpec } from './characters';
export { CRATES, CRATE_IDS, CRATE_SECRET_IDS, CRATE_SKIN_ROWS, CRATE_COUNTS } from './crates';

/** Trail/shape words kept as types for the shared particle trail code. */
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

export type CollectionSource = 'crate';
export type CollectionTier = CrateTier;
export type SkinStyle = 'standard' | 'magma' | 'prism' | 'panda' | 'star' | 'volt' | 'aurora' | 'nova' | 'box' | 'character';

export interface ShieldTint {
  /** Gradient stops for the hexagon ring. */
  light: string;
  mid: string;
  deep: string;
  /** Main "r, g, b" tint for the bubble glow. */
  rgb: string;
  /** Light "r, g, b" tint for inner ring and orbiting sparks. */
  rgbLight: string;
}

export interface SkinDef {
  id: string;
  name: string;
  /** Kept for compatibility: crate skins are never bought with sparks. */
  price: number;
  /** Kept for compatibility: crate skins are unlocked from their crate. */
  unlockLevel: number;
  blurb: string;
  style: SkinStyle;
  /** Radial body gradient stops: highlight, mid, deep, edge, far edge. */
  body: readonly [string, string, string, string, string];
  rim: string;
  /** Glow tint as "r, g, b". */
  glow: string;
  glow2: string;
  arcMain: string;
  arcAlt: string;
  /** Trail particle colours as "r, g, b". */
  trail: readonly string[];
  spark: string;
  shield: ShieldTint;
  /** Optional legacy trail metadata shape (unused by crate characters). */
  box?: {
    tier: SkinTier;
    shape: BoxShape;
    trail: BoxTrail;
    palette: readonly string[];
  };
  /** Collection source tag. */
  source?: CollectionSource;
  /** Kept for compatibility with old saves; always undefined now. */
  levelOnly?: boolean;
  sourceLevel?: number;
  /** Tier shown in the collection. */
  collectionTier?: CollectionTier;
  /** Crate tag and character art spec. */
  crate?: CrateId;
  character?: CharacterSpec;
  /** Sorting rank used by the collection NEWEST sort. */
  newestRank?: number;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const raw = hex.replace('#', '');
  const value = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw;
  const n = Number.parseInt(value, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgbTriplet(hex: string): string {
  const { r, g, b } = hexToRgb(hex);
  return `${r}, ${g}, ${b}`;
}

function rgba(hex: string, alpha: number): string {
  return `rgba(${rgbTriplet(hex)},${alpha})`;
}

function mixHex(a: string, b: string, t: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  const k = Math.max(0, Math.min(1, t));
  const to = (x: number, y: number): string => Math.round(x + (y - x) * k).toString(16).padStart(2, '0');
  return `#${to(ca.r, cb.r)}${to(ca.g, cb.g)}${to(ca.b, cb.b)}`;
}

/** 410 themed crate characters (41 crates x 10). Only these drop from crates. */
export const CRATE_SKINS: readonly SkinDef[] = CRATE_SKIN_ROWS.map((row, i) => {
  const [light, main, accent] = row.palette;
  const ink = row.ink ?? row.palette[3] ?? '#14102e';
  const character: CharacterSpec = {
    category: row.crate,
    form: row.form,
    palette: row.palette,
    ink,
    tier: row.tier,
    effects: row.effects,
  };
  return {
    id: row.id,
    name: row.name,
    price: 0,
    unlockLevel: 1,
    blurb: `${row.tier.toUpperCase()} ${row.crate.toUpperCase()} crate character.`,
    style: 'character',
    body: [mixHex(light, '#ffffff', 0.35), light, main, accent, mixHex(ink, '#000000', 0.2)],
    rim: rgba(light, 0.9),
    glow: rgbTriplet(main),
    glow2: rgbTriplet(accent),
    arcMain: rgba(light, 0.85),
    arcAlt: rgba(accent, 0.55),
    trail: [rgbTriplet(accent), rgbTriplet(main), rgbTriplet(light)],
    spark: rgbTriplet(light),
    shield: {
      light,
      mid: main,
      deep: ink,
      rgb: rgbTriplet(main),
      rgbLight: rgbTriplet(light),
    },
    crate: row.crate,
    character,
    source: 'crate',
    collectionTier: row.tier,
    newestRank: 2000 + CRATE_SKIN_ROWS.length - i,
  };
});

/** The starter character is always owned and equipped on a fresh save. */
export const STARTER_SKIN_ID = CRATE_SKINS[0].id;

/** All skins in the game (410 crate characters). */
export const ALL_SKINS: readonly SkinDef[] = CRATE_SKINS;

/** Shop grid shows the same 410 crate characters (to preview and equip owned ones). */
export const SKINS: readonly SkinDef[] = CRATE_SKINS;

/** Every skin shown in the collection grid (410 skins). */
export const COLLECTION_SKINS: readonly SkinDef[] = ALL_SKINS;

/** Counts of skins by source for the collection header and tests. */
export const COLLECTION_SOURCE_COUNTS: Readonly<Record<CollectionSource, number>> = {
  crate: CRATE_SKINS.length,
};

/** Per-crate catalogue for the pure loot roller. */
export const CRATE_LOOT_CATALOGUES: Readonly<Record<CrateId, readonly { id: string; tier: CrateTier }[]>> = {
  spaceship: [],
  animal: [],
  alien: [],
  car: [],
  christmas: [],
  sports: [],
  food: [],
  music: [],
  fantasy: [],
  robot: [],
  ocean: [],
  dinosaur: [],
  pickleball: [],
  garden: [],
  weather: [],
  toybox: [],
  school: [],
  camping: [],
  cinema: [],
  ninja: [],
  clinic: [],
  detective: [],
  deep_sea: [],
  big_top: [],
  robot_lab: [],
  pirate_crew: [],
  frost: [],
  dino_park: [],
  bloom: [],
  ghosts: [],
  spellbook: [],
  volcano: [],
  arcade: [],
  desert: [],
  knight: [],
  jungle: [],
  clock_tower: [],
  dream: [],
  puzzle: [],
  night_market: [],
  fireworks: [],
} as Record<CrateId, readonly { id: string; tier: CrateTier }[]>;
for (const skin of CRATE_SKINS) {
  if (!skin.crate || !skin.character) continue;
  (CRATE_LOOT_CATALOGUES[skin.crate] as { id: string; tier: CrateTier }[]).push({
    id: skin.id,
    tier: skin.character.tier,
  });
}

/** Skins per crate, used by the loot screen and tests. */
export function crateSkins(skinCrate: CrateId): readonly SkinDef[] {
  return CRATE_SKINS.filter((skin) => skin.crate === skinCrate);
}

const SKIN_INDEX: Map<string, SkinDef> = new Map(ALL_SKINS.map((skin) => [skin.id, skin]));

export function isSkinId(value: unknown): value is string {
  return typeof value === 'string' && SKIN_INDEX.has(value);
}

/** Starter skins are free and open from the start (the first crate character only). */
export function isStarterSkin(skin: SkinDef): boolean {
  return skin.id === STARTER_SKIN_ID;
}

/** Look up a skin by id. Unknown or missing ids fall back to the starter character. */
export function getSkin(id: string | null | undefined): SkinDef {
  if (id) {
    const found = SKIN_INDEX.get(id);
    if (found) return found;
  }
  return CRATE_SKINS[0];
}

// ---------------------------------------------------------------------------
// Art
// ---------------------------------------------------------------------------

export interface OrbArtOptions {
  /** Seconds since the run started (drives idle motion). */
  runTime?: number;
  reducedMotion?: boolean;
}

function hsl(hue: number, sat: number, light: number, alpha: number): string {
  return `hsla(${(((hue % 360) + 360) % 360).toFixed(1)}, ${sat}%, ${light}%, ${alpha.toFixed(3)})`;
}

/**
 * Draw the orb centred on the current origin of `ctx`.
 * `radius` is the body radius in world units; `pulse` (0..1) is the pickup pop.
 */
export function drawOrbArt(
  ctx: CanvasRenderingContext2D,
  skin: SkinDef,
  time: number,
  radius: number,
  tilt = 0,
  pulse = 0,
  options: OrbArtOptions = {},
): void {
  if (skin.character) {
    drawCharacterArt(ctx, skin.character, time, radius, {
      reducedMotion: options.reducedMotion,
      tilt,
      pulse,
      runTime: options.runTime,
    });
    return;
  }
  // Defensive fallback: a simple cyan orb. Never reached by the 410 crate skins.
  ctx.save();
  ctx.fillStyle = '#22c1e8';
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function hexPath(ctx: CanvasRenderingContext2D, r: number, sides: number): void {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = (i * TAU) / sides;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/**
 * Draw the shield ring around the current origin. `radius` is the orb body radius;
 * the ring uses the skin's shield tint. `remaining` is the seconds left, used for the expiry blink.
 */
export function drawShieldArt(
  ctx: CanvasRenderingContext2D,
  skin: SkinDef,
  remaining: number,
  time: number,
  radius: number,
  calm = false,
): void {
  const tint = skin.shield;
  const R = radius * SHIELD.radiusScale * (1 + 0.035 * Math.sin(time * 6.5));
  const expiring = remaining < SHIELD.expireWarn;
  // Slow, gentle blink (about 1.6 pulses per second) — never a strobe.
  const blink = expiring && !calm ? 0.55 + 0.45 * Math.sin(time * 10) : 1;
  const sparkColor = `rgb(${tint.rgbLight})`;

  ctx.save();

  // Soft bubble (cached radial sprite; blink applied with globalAlpha).
  ctx.globalCompositeOperation = 'lighter';
  const bubble = glowCache.get(`shield:${tint.rgb}:${tint.rgbLight}`, tint.rgb, 128, (c, size) => {
    const half = size / 2;
    const grad = c.createRadialGradient(half, half, half * (0.3 / 1.28), half, half, half);
    grad.addColorStop(0, `rgba(${tint.rgb},0.05)`);
    grad.addColorStop(0.7, `rgba(${tint.rgb},0.11)`);
    grad.addColorStop(0.92, `rgba(${tint.rgbLight},0.34)`);
    grad.addColorStop(1, `rgba(${tint.rgb},0)`);
    c.fillStyle = grad;
    c.fillRect(0, 0, size, size);
  });
  ctx.globalAlpha = blink;
  ctx.drawImage(bubble, -R * 1.28, -R * 1.28, R * 2.56, R * 2.56);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';

  // Rotating hexagon.
  ctx.rotate(time * 0.7);
  ctx.globalAlpha = blink;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = `rgba(${tint.rgb},0.32)`;
  ctx.lineWidth = 8.5;
  hexPath(ctx, R, 6);
  ctx.stroke();

  // Ring: three stacked translucent strokes replace the per-frame linear gradient.
  const ringLayers: ReadonlyArray<readonly [string, number, number]> = [
    [tint.light, 3.1, 0.55],
    [tint.mid, 2.2, 0.55],
    [tint.deep, 1.3, 0.55],
  ];
  for (const [color, lineWidth, alpha] of ringLayers) {
    ctx.globalAlpha = blink * alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    hexPath(ctx, R, 6);
    ctx.stroke();
  }
  ctx.globalAlpha = blink;

  // Counter-rotating dashed inner ring.
  ctx.rotate(-time * 1.9);
  ctx.setLineDash([R * 0.3, R * 0.26]);
  ctx.strokeStyle = hsl((time * 52 + 180) % 360, 100, 86, 0.75);
  ctx.strokeStyle = `rgba(${tint.rgbLight},0.75)`;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.84, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);

  // Orbiting sparks.
  ctx.rotate(time * 2.3);
  ctx.fillStyle = sparkColor;
  for (let i = 0; i < 3; i++) {
    const a = (i * TAU) / 3;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * R, Math.sin(a) * R, 3.4, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}
