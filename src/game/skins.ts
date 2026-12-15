/**
 * Orb skins: definitions, prices and the drawing code for the orb, its glow,
 * orbiting arcs, shield ring and the special looks (Magma, Prism, Panda, Star).
 * Used by the game renderer and by the shop's animated swatches, so previews
 * always match the real thing.
 */

import { SHIELD } from './config';
import { TAU } from './math';
import { BOX_SKIN_DATA, type BoxShape, type BoxSkinData, type BoxTrail, type SkinTier } from './boxSkins';

export type { BoxShape, BoxTrail, SkinTier } from './boxSkins';

export type SkinStyle = 'standard' | 'magma' | 'prism' | 'panda' | 'star' | 'volt' | 'aurora' | 'nova' | 'box';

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
  /** Price in sparks (0 = free). */
  price: number;
  /** Campaign level needed to buy or equip this skin (already-owned skins stay owned). */
  unlockLevel: number;
  /** True for level-only rewards: never buyable, granted by a campaign clear only. */
  levelOnly?: boolean;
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
  /** Loot-box metadata. Present only on BOX_SKINS. */
  box?: {
    tier: SkinTier;
    shape: BoxShape;
    trail: BoxTrail;
    palette: readonly string[];
  };
}

export const SKINS: readonly SkinDef[] = [
  {
    id: 'classic',
    name: 'Classic Cyan',
    price: 0,
    unlockLevel: 1,
    blurb: 'The classic cyan orb.',
    style: 'standard',
    body: ['#f4feff', '#8df2ff', '#22c1e8', '#1d6fe0', '#3730a3'],
    rim: 'rgba(207,250,254,0.9)',
    glow: '56,189,248',
    glow2: '34,211,238',
    arcMain: 'rgba(165,243,252,0.85)',
    arcAlt: 'rgba(96,165,250,0.55)',
    trail: ['34,211,238', '56,189,248', '125,211,252'],
    spark: '224,242,254',
    shield: { light: '#fff8dc', mid: '#ffc53d', deep: '#ff9f1c', rgb: '255,197,61', rgbLight: '255,236,179' },
  },
  {
    id: 'ember',
    name: 'Ember',
    price: 40,
    unlockLevel: 3,
    blurb: 'A hot little ember with a fiery wake.',
    style: 'standard',
    body: ['#fff8ec', '#ffd18c', '#ff7d33', '#e0341f', '#7c1224'],
    rim: 'rgba(255,214,170,0.9)',
    glow: '255,122,47',
    glow2: '255,60,40',
    arcMain: 'rgba(255,220,160,0.88)',
    arcAlt: 'rgba(255,110,60,0.55)',
    trail: ['255,140,60', '255,90,40', '255,200,110'],
    spark: '255,236,200',
    shield: { light: '#fff3d6', mid: '#ffb347', deep: '#ff6a00', rgb: '255,150,60', rgbLight: '255,220,170' },
  },
  {
    id: 'violet',
    name: 'Violet Pulse',
    price: 60,
    unlockLevel: 6,
    blurb: 'Electric violet with a purple halo.',
    style: 'standard',
    body: ['#fcf7ff', '#d8b4fe', '#a855f7', '#7c3aed', '#3b1a8f'],
    rim: 'rgba(233,213,255,0.9)',
    glow: '168,85,247',
    glow2: '139,92,246',
    arcMain: 'rgba(233,213,255,0.88)',
    arcAlt: 'rgba(192,132,252,0.58)',
    trail: ['168,85,247', '139,92,246', '232,121,249'],
    spark: '243,232,255',
    shield: { light: '#fbeaff', mid: '#d8b4fe', deep: '#a855f7', rgb: '192,132,252', rgbLight: '233,213,255' },
  },
  {
    id: 'lime',
    name: 'Toxic Lime',
    price: 100,
    unlockLevel: 9,
    blurb: 'Toxic green glow. Handle with gloves.',
    style: 'standard',
    body: ['#f7ffe8', '#d9ff8a', '#a3e635', '#57a30d', '#1f5a1a'],
    rim: 'rgba(230,255,190,0.9)',
    glow: '163,230,53',
    glow2: '132,204,22',
    arcMain: 'rgba(217,249,157,0.88)',
    arcAlt: 'rgba(132,204,22,0.55)',
    trail: ['163,230,53', '132,204,22', '217,249,157'],
    spark: '244,255,214',
    shield: { light: '#f4ffd6', mid: '#bef264', deep: '#4d7c0f', rgb: '163,230,53', rgbLight: '217,249,157' },
  },
  {
    id: 'solar',
    name: 'Solar Gold',
    price: 110,
    unlockLevel: 12,
    blurb: 'Polished gold with a sunny shimmer.',
    style: 'standard',
    body: ['#fffdf0', '#fff1a8', '#ffc53d', '#f59e0b', '#9a4a06'],
    rim: 'rgba(255,243,196,0.92)',
    glow: '255,197,61',
    glow2: '255,159,28',
    arcMain: 'rgba(255,243,196,0.92)',
    arcAlt: 'rgba(255,197,61,0.6)',
    trail: ['255,197,61', '255,214,102', '255,159,28'],
    spark: '255,250,220',
    shield: { light: '#fffbe6', mid: '#ffe08a', deep: '#f59e0b', rgb: '255,205,80', rgbLight: '255,243,196' },
  },
  {
    id: 'panda',
    name: 'Panda',
    price: 120,
    unlockLevel: 15,
    blurb: 'A tiny panda wrapped around your orb.',
    style: 'panda',
    body: ['#ffffff', '#ffffff', '#f4fdff', '#e9f8ff', '#dff4ff'],
    rim: 'rgba(191,239,255,0.35)',
    glow: '159,243,255',
    glow2: '201,246,255',
    arcMain: 'rgba(255,255,255,0.8)',
    arcAlt: 'rgba(159,243,255,0.5)',
    trail: ['255,255,255', '233,248,255', '201,246,255'],
    spark: '255,255,255',
    shield: { light: '#E5C6FF', mid: '#C77DFF', deep: '#7B2CBF', rgb: '199,125,255', rgbLight: '229,198,255' },
  },
  {
    id: 'magma',
    name: 'Magma',
    price: 140,
    unlockLevel: 18,
    blurb: 'Dark obsidian core, molten orange rim.',
    style: 'magma',
    body: ['#3a1408', '#220a05', '#120405', '#0c0304', '#080203'],
    rim: 'rgba(255,140,60,0.95)',
    glow: '255,106,0',
    glow2: '255,60,0',
    arcMain: 'rgba(255,180,110,0.85)',
    arcAlt: 'rgba(255,90,30,0.5)',
    trail: ['255,120,40', '255,70,20', '255,180,90'],
    spark: '255,200,130',
    shield: { light: '#ffe1c2', mid: '#ff8c42', deep: '#d92d0f', rgb: '255,120,50', rgbLight: '255,200,150' },
  },
  {
    id: 'ice',
    name: 'Ice White',
    price: 160,
    unlockLevel: 21,
    blurb: 'Cold white light and a frosty trail.',
    style: 'standard',
    body: ['#ffffff', '#f0f9ff', '#c3e4ff', '#7fb8f0', '#3b6fbf'],
    rim: 'rgba(255,255,255,0.92)',
    glow: '191,227,255',
    glow2: '147,197,253',
    arcMain: 'rgba(255,255,255,0.9)',
    arcAlt: 'rgba(186,230,253,0.6)',
    trail: ['224,242,254', '191,219,254', '147,197,253'],
    spark: '255,255,255',
    shield: { light: '#ffffff', mid: '#dbeafe', deep: '#60a5fa', rgb: '191,219,254', rgbLight: '255,255,255' },
  },
  {
    id: 'prism',
    name: 'Prism',
    price: 250,
    unlockLevel: 24,
    blurb: 'A shifting rainbow core that never sits still.',
    style: 'prism',
    body: ['#ffffff', '#ffffff', '#ffffff', '#ffffff', '#ffffff'],
    rim: 'rgba(255,255,255,0.9)',
    glow: '170,120,255',
    glow2: '80,200,255',
    arcMain: 'rgba(255,255,255,0.85)',
    arcAlt: 'rgba(255,255,255,0.5)',
    trail: ['255,80,120', '255,180,60', '120,230,120', '80,200,255', '170,120,255'],
    spark: '255,255,255',
    shield: { light: '#ffffff', mid: '#d8b4fe', deep: '#60a5fa', rgb: '170,120,255', rgbLight: '255,255,255' },
  },
  {
    id: 'star',
    name: 'Star',
    price: 400,
    unlockLevel: 27,
    blurb: 'White-gold starlight with a sparkling trail.',
    style: 'star',
    body: ['#ffffff', '#fff8dc', '#ffe08a', '#ffc53d', '#d98a00'],
    rim: 'rgba(255,246,214,0.95)',
    glow: '255,226,140',
    glow2: '255,197,61',
    arcMain: 'rgba(255,248,220,0.92)',
    arcAlt: 'rgba(255,214,102,0.6)',
    trail: ['255,243,196', '255,214,102', '255,255,255'],
    spark: '255,255,255',
    shield: { light: '#fffdf2', mid: '#ffe9a8', deep: '#ffb020', rgb: '255,220,130', rgbLight: '255,246,214' },
  },
  {
    id: 'volt',
    name: 'Volt',
    price: 0,
    unlockLevel: 15,
    levelOnly: true,
    blurb: 'Yellow orb, white core, zigzag trail. Clear Level 15.',
    style: 'volt',
    body: ['#ffffff', '#fff8b8', '#ffe14a', '#ffb300', '#b86e00'],
    rim: 'rgba(255,248,196,0.95)',
    glow: '255,225,74',
    glow2: '255,179,0',
    arcMain: 'rgba(255,250,214,0.95)',
    arcAlt: 'rgba(255,225,74,0.62)',
    trail: ['255,236,120', '255,255,255', '255,200,40'],
    spark: '255,255,255',
    shield: { light: '#fffbe0', mid: '#ffe36b', deep: '#f59e0b', rgb: '255,225,100', rgbLight: '255,248,200' },
  },
  {
    id: 'aurora',
    name: 'Aurora',
    price: 0,
    unlockLevel: 20,
    levelOnly: true,
    blurb: 'A hue that cycles over six seconds. Clear Level 20.',
    style: 'aurora',
    body: ['#ffffff', '#b8fff4', '#5eead4', '#818cf8', '#4c1d95'],
    rim: 'rgba(220,255,248,0.92)',
    glow: '94,234,212',
    glow2: '129,140,248',
    arcMain: 'rgba(220,255,248,0.9)',
    arcAlt: 'rgba(129,140,248,0.6)',
    trail: ['94,234,212', '129,140,248', '244,114,182'],
    spark: '230,255,250',
    shield: { light: '#e6fffb', mid: '#7df3e1', deep: '#6366f1', rgb: '110,231,216', rgbLight: '214,255,248' },
  },
  {
    id: 'nova',
    name: 'Nova',
    price: 0,
    unlockLevel: 30,
    levelOnly: true,
    blurb: 'White-gold orb with a six-point flare. Clear Level 30.',
    style: 'nova',
    body: ['#ffffff', '#fffbe8', '#ffe9a8', '#ffd166', '#d98a00'],
    rim: 'rgba(255,252,232,0.96)',
    glow: '255,236,170',
    glow2: '255,197,61',
    arcMain: 'rgba(255,252,232,0.95)',
    arcAlt: 'rgba(255,214,102,0.66)',
    trail: ['255,248,214', '255,214,102', '255,255,255'],
    spark: '255,255,255',
    shield: { light: '#fffef4', mid: '#fff0b8', deep: '#ffb020', rgb: '255,230,150', rgbLight: '255,250,224' },
  },
];

// ---------------------------------------------------------------------------
// Loot-box catalogue
// ---------------------------------------------------------------------------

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

/** One data row becomes one SkinDef. Every box skin shares this palette-band mapping. */
function boxSkinDef(data: BoxSkinData): SkinDef {
  const body = data.palette[0];
  const mid = data.palette[1];
  const accent = data.palette[2];
  const outline = data.palette[3] ?? data.palette[2];
  return {
    id: data.id,
    name: data.name,
    price: 0,
    unlockLevel: 1,
    blurb: `${data.tier.toUpperCase()} ${data.shape} with a ${data.trail} trail.`,
    style: 'box',
    body: [mixHex(body, '#ffffff', 0.55), body, mid, accent, mixHex(outline, '#000000', 0.35)],
    rim: rgba(outline, 0.9),
    glow: rgbTriplet(mid),
    glow2: rgbTriplet(accent),
    arcMain: rgba(body, 0.85),
    arcAlt: rgba(mid, 0.55),
    trail: [rgbTriplet(mid), rgbTriplet(accent), rgbTriplet(body)],
    spark: rgbTriplet(body),
    shield: {
      light: body,
      mid,
      deep: outline,
      rgb: rgbTriplet(mid),
      rgbLight: rgbTriplet(body),
    },
    box: {
      tier: data.tier,
      shape: data.shape,
      trail: data.trail,
      palette: data.palette,
    },
  };
}

/** 306 loot-box skins. They are never added to the shop grid. */
export const BOX_SKINS: readonly SkinDef[] = BOX_SKIN_DATA.map(boxSkinDef);

/** Shop skins first, then box skins. Used for ownership and lookup only. */
export const ALL_SKINS: readonly SkinDef[] = [...SKINS, ...BOX_SKINS];

/** Catalogue shape used by the pure loot roller. */
export const BOX_LOOT_CATALOGUE: readonly { id: string; tier: SkinTier }[] = BOX_SKINS.map((skin) => ({
  id: skin.id,
  tier: skin.box?.tier ?? 'common',
}));

const SKIN_INDEX: Map<string, SkinDef> = new Map(ALL_SKINS.map((skin) => [skin.id, skin]));

/** Panda shield ring: violet at r=31 with a #7B2CBF halo. */
const PANDA_SHIELD: ShieldTint = {
  light: '#E5C6FF',
  mid: '#C77DFF',
  deep: '#7B2CBF',
  rgb: '199,125,255',
  rgbLight: '229,198,255',
};

export function isSkinId(value: unknown): value is string {
  return typeof value === 'string' && SKIN_INDEX.has(value);
}

/** Starter skins are free and open from the start (Classic Cyan only). */
export function isStarterSkin(skin: SkinDef): boolean {
  return !skin.levelOnly && skin.price <= 0 && skin.unlockLevel <= 1;
}

/** Level-only reward skins are never buyable with sparks. */
export function isLevelOnlySkin(id: string): boolean {
  return getSkin(id).levelOnly === true;
}

/** Look up a skin by id. Unknown or missing ids fall back to Classic Cyan. */
export function getSkin(id: string | null | undefined): SkinDef {
  if (id) {
    const found = SKIN_INDEX.get(id);
    if (found) return found;
  }
  return SKINS[0];
}

// ---------------------------------------------------------------------------
// Art
// ---------------------------------------------------------------------------

export interface OrbArtOptions {
  /** Seconds since the run started (drives the panda blink and ear bounce). */
  runTime?: number;
  reducedMotion?: boolean;
}

function hueColor(hue: number, sat: number, light: number): string {
  return `hsl(${(((hue % 360) + 360) % 360).toFixed(1)}, ${sat}%, ${light}%)`;
}

function hsl(hue: number, sat: number, light: number, alpha: number): string {
  return `hsla(${(((hue % 360) + 360) % 360).toFixed(1)}, ${sat}%, ${light}%, ${alpha.toFixed(3)})`;
}

function star4(ctx: CanvasRenderingContext2D, x: number, y: number, outer: number, inner: number, rotation: number): void {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const rr = i % 2 === 0 ? outer : inner;
    const a = rotation + (i * Math.PI) / 4 - Math.PI / 2;
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

const PANDA_DARK = '#141B27';

// Box skins share a small set of baked glow sprites. No shadowBlur in the frame loop.
const BOX_GLOW_CACHE = new Map<string, HTMLCanvasElement>();

function boxGlowSprite(rgb: string): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const cached = BOX_GLOW_CACHE.get(rgb);
  if (cached) return cached;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, `rgba(${rgb},0.55)`);
  gradient.addColorStop(0.42, `rgba(${rgb},0.2)`);
  gradient.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  BOX_GLOW_CACHE.set(rgb, canvas);
  return canvas;
}

/** Bake the shared box glow sprites once, after the DOM is ready. */
export function warmBoxGlowSprites(): void {
  for (const skin of BOX_SKINS) boxGlowSprite(skin.glow);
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
  const r = radius;
  const style = skin.style;
  const hue = (time * 52 + 180) % 360;
  // Aurora cycles its hue over 6 s; Reduce Motion freezes it on one fixed gradient.
  const auroraHue = style === 'aurora' ? (options.reducedMotion ? 176 : ((time % 6) / 6) * 360) : hue;

  ctx.save();

  // --- Outer bloom -------------------------------------------------------
  ctx.globalCompositeOperation = 'lighter';
  const glowR = r * (3.5 + 0.35 * Math.sin(time * 5.2)) * (style === 'star' ? 1.12 : 1);
  if (style === 'box') {
    const sprite = boxGlowSprite(skin.glow);
    if (sprite) {
      ctx.drawImage(sprite, -glowR, -glowR, glowR * 2, glowR * 2);
    } else {
      const fallback = ctx.createRadialGradient(0, 0, r * 0.5, 0, 0, glowR);
      fallback.addColorStop(0, `rgba(${skin.glow},0.5)`);
      fallback.addColorStop(0.4, `rgba(${skin.glow2},0.2)`);
      fallback.addColorStop(1, `rgba(${skin.glow2},0)`);
      ctx.fillStyle = fallback;
      ctx.beginPath();
      ctx.arc(0, 0, glowR, 0, TAU);
      ctx.fill();
    }
  } else {
    const glow = ctx.createRadialGradient(0, 0, r * 0.5, 0, 0, glowR);
    if (style === 'prism') {
      glow.addColorStop(0, hsl(hue, 95, 62, 0.5));
      glow.addColorStop(0.4, hsl(hue + 40, 95, 62, 0.2));
      glow.addColorStop(1, hsl(hue + 40, 95, 62, 0));
    } else if (style === 'aurora') {
      glow.addColorStop(0, hsl(auroraHue, 90, 66, 0.5));
      glow.addColorStop(0.4, hsl(auroraHue + 70, 90, 66, 0.22));
      glow.addColorStop(1, hsl(auroraHue + 110, 90, 66, 0));
    } else {
      glow.addColorStop(0, `rgba(${skin.glow},0.5)`);
      glow.addColorStop(0.4, `rgba(${skin.glow2},0.2)`);
      glow.addColorStop(1, `rgba(${skin.glow2},0)`);
    }
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, glowR, 0, TAU);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';

  // --- Orbiting energy arcs ---------------------------------------------
  ctx.lineCap = 'round';
  const ringR = r * 1.34;
  for (let i = 0; i < 3; i++) {
    const a0 = time * 1.7 + i * (TAU / 3);
    let stroke: string;
    if (style === 'prism') {
      stroke = i === 0 ? 'rgba(255,255,255,0.85)' : hsl(hue + 120 + i * 60, 95, 70, 0.6);
    } else if (style === 'aurora') {
      stroke = i === 0 ? 'rgba(255,255,255,0.88)' : hsl(auroraHue + 60 + i * 80, 92, 72, 0.62);
    } else {
      stroke = i === 0 ? skin.arcMain : skin.arcAlt;
    }
    ctx.strokeStyle = stroke;
    ctx.lineWidth = i === 0 ? 2.6 : 2;
    ctx.beginPath();
    ctx.arc(0, 0, ringR + i * 0.6, a0, a0 + 0.72);
    ctx.stroke();
  }

  // --- Panda has its own complete look ----------------------------------
  if (style === 'panda') {
    drawPanda(ctx, time, r, options);
    ctx.restore();
    return;
  }

  // --- Box skins: one shared draw function for all 306 -------------------
  if (style === 'box') {
    drawBoxSkin(ctx, skin, time, r, tilt, pulse, options);
    ctx.restore();
    return;
  }

  const popScale = 1 + 0.06 * pulse;

  if (style === 'magma') {
    // Obsidian body with a glowing ember core.
    ctx.save();
    ctx.scale(popScale, popScale);
    const body = ctx.createRadialGradient(-r * 0.3 - tilt * r * 0.1, -r * 0.34, r * 0.08, 0, 0, r * 1.06);
    body.addColorStop(0, '#3a1408');
    body.addColorStop(0.5, '#220a05');
    body.addColorStop(1, '#0c0304');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();

    ctx.globalCompositeOperation = 'lighter';
    const coreR = r * (0.36 + 0.05 * Math.sin(time * 3.1));
    const ember = ctx.createRadialGradient(0, 0, 0, 0, 0, coreR);
    ember.addColorStop(0, 'rgba(255,150,60,0.85)');
    ember.addColorStop(1, 'rgba(255,90,20,0)');
    ctx.fillStyle = ember;
    ctx.beginPath();
    ctx.arc(0, 0, coreR, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255,140,50,0.75)';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const a = time * 0.9 + i * 2.1;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.62, a, a + 0.5);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';

    // Molten rim.
    ctx.lineWidth = 3.2;
    const rim = ctx.createLinearGradient(-r, -r, r, r);
    rim.addColorStop(0, '#ffd27a');
    rim.addColorStop(0.5, '#ff7a1f');
    rim.addColorStop(1, '#c7280a');
    ctx.strokeStyle = rim;
    ctx.beginPath();
    ctx.arc(0, 0, r - 1.6, 0, TAU);
    ctx.stroke();

    ctx.lineWidth = 2.2;
    ctx.strokeStyle = 'rgba(255,214,150,0.85)';
    ctx.beginPath();
    ctx.arc(tilt * r * 0.08, 0, r - 5.2, -2.35, 0.3);
    ctx.stroke();
    ctx.restore();
  } else {
    // Standard radial body (also used by Prism and Star with their own colours).
    ctx.save();
    ctx.scale(popScale, popScale);
    const body = ctx.createRadialGradient(-r * 0.3 - tilt * r * 0.14, -r * 0.36, r * 0.08, 0, 0, r * 1.08);
    if (style === 'prism') {
      body.addColorStop(0, hueColor(hue, 100, 97));
      body.addColorStop(0.26, hueColor(hue + 20, 95, 80));
      body.addColorStop(0.55, hueColor(hue + 45, 92, 62));
      body.addColorStop(0.82, hueColor(hue + 75, 88, 52));
      body.addColorStop(1, hueColor(hue + 115, 78, 36));
    } else if (style === 'aurora') {
      body.addColorStop(0, hueColor(auroraHue, 100, 97));
      body.addColorStop(0.26, hueColor(auroraHue + 55, 92, 84));
      body.addColorStop(0.55, hueColor(auroraHue + 120, 86, 68));
      body.addColorStop(0.82, hueColor(auroraHue + 180, 82, 58));
      body.addColorStop(1, hueColor(auroraHue + 230, 72, 38));
    } else {
      body.addColorStop(0, skin.body[0]);
      body.addColorStop(0.26, skin.body[1]);
      body.addColorStop(0.55, skin.body[2]);
      body.addColorStop(0.82, skin.body[3]);
      body.addColorStop(1, skin.body[4]);
    }
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();

    // Hot core, biased toward the direction of travel.
    const coreX = tilt * r * 0.14;
    const core = ctx.createRadialGradient(coreX, 0, 0, coreX, 0, r * 0.64);
    core.addColorStop(0, 'rgba(255,255,255,0.95)');
    core.addColorStop(0.5, 'rgba(255,255,255,0.42)');
    core.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(coreX, 0, r * 0.64, 0, TAU);
    ctx.fill();

    // Rim.
    ctx.lineWidth = 2.2;
    ctx.strokeStyle =
      style === 'prism'
        ? hsl(hue + 30, 100, 88, 0.9)
        : style === 'aurora'
          ? hsl(auroraHue + 40, 100, 90, 0.92)
          : skin.rim;
    ctx.beginPath();
    ctx.arc(0, 0, r - 1.1, 0, TAU);
    ctx.stroke();

    // Specular arc.
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(tilt * r * 0.1, 0, r - 4.4, -2.4, 0.5);
    ctx.stroke();
    ctx.restore();

    if (style === 'star') {
      // Twinkling four-point sparkles orbiting the orb.
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 4; i++) {
        const a = time * 0.9 + i * (TAU / 4) + 0.4;
        const dist = r * (1.72 + 0.22 * Math.sin(time * 3.4 + i * 1.7));
        const px = Math.cos(a) * dist;
        const py = Math.sin(a) * dist;
        const s = r * (0.34 + 0.16 * Math.sin(time * 5.1 + i * 2.2));
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,252,232,0.95)' : 'rgba(255,226,140,0.9)';
        star4(ctx, px, py, s, s * 0.3, time * 0.8 + i);
      }
      ctx.restore();
    }

    if (style === 'nova') {
      // Six-point white-gold flare; steady with Reduce Motion.
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const spin = options.reducedMotion ? 0 : time * 0.35;
      const flare = r * (options.reducedMotion ? 2.05 : 1.95 + 0.2 * Math.sin(time * 3.6));
      ctx.fillStyle = 'rgba(255,248,214,0.9)';
      starPoints(ctx, flare, r * 0.3, 6, spin);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      starPoints(ctx, flare * 0.66, r * 0.22, 6, spin + Math.PI / 6);
      ctx.restore();
    }

    if (style === 'volt') {
      // Zigzag crackle ring: a sharp yellow-white lightning loop around the core.
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(255,240,140,0.9)';
      ctx.lineWidth = 2.2;
      ctx.lineJoin = 'miter';
      const rot = options.reducedMotion ? 0 : time * 1.2;
      const spikes = 10;
      ctx.beginPath();
      for (let i = 0; i < spikes; i++) {
        const a = rot + (i / spikes) * TAU;
        const rr = r * (i % 2 === 0 ? 1.62 : 1.24);
        const px = Math.cos(a) * rr;
        const py = Math.sin(a) * rr;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }
  }

  ctx.restore();
}

/** N-point star path (used for the Nova six-point flare). */
function starPoints(ctx: CanvasRenderingContext2D, outer: number, inner: number, points: number, rotation: number): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const rr = i % 2 === 0 ? outer : inner;
    const a = rotation + (i * Math.PI) / points - Math.PI / 2;
    const px = Math.cos(a) * rr;
    const py = Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

/**
 * Panda: white body, dark ears, eye patches, nose, mouth, paws and arms.
 * All coordinates are in orb units where the body radius is 24, then scaled.
 * The soft inner ring marks the true hitbox (r=17).
 */
function drawPanda(ctx: CanvasRenderingContext2D, time: number, radius: number, options: OrbArtOptions): void {
  const scale = radius / 24;
  const runTime = options.runTime ?? time;
  const calm = options.reducedMotion === true;
  const animate = !calm && runTime > 1;

  // Ear bounce: 220 ms about every 5 s.
  const bouncePhase = animate ? runTime % 5 : 5;
  const earLift = animate && bouncePhase < 0.22 ? -3 * Math.sin((Math.PI * bouncePhase) / 0.22) : 0;
  // Blink: 180 ms about every 4 s.
  const blinkPhase = animate ? runTime % 4 : 4;
  const blinking = animate && blinkPhase < 0.18;

  ctx.save();
  ctx.scale(scale, scale);

  // Rim glow #9FF3FF at 45% under the body.
  ctx.globalCompositeOperation = 'lighter';
  const glow = ctx.createRadialGradient(0, 0, 10, 0, 0, 34);
  glow.addColorStop(0, 'rgba(159,243,255,0.45)');
  glow.addColorStop(0.55, 'rgba(159,243,255,0.16)');
  glow.addColorStop(1, 'rgba(159,243,255,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 34, 0, TAU);
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';

  // Ears: r=5.5 at (-13,-22) and (13,-22), 85% opacity, no rim glow.
  ctx.globalAlpha = 0.85;
  ctx.fillStyle = PANDA_DARK;
  for (const ex of [-13, 13]) {
    ctx.beginPath();
    ctx.arc(ex, -22 + earLift, 5.5, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Body: white radial #FFFFFF to #E9F8FF.
  const body = ctx.createRadialGradient(-7, -9, 2, 0, 0, 24);
  body.addColorStop(0, '#FFFFFF');
  body.addColorStop(0.68, '#F4FDFF');
  body.addColorStop(1, '#E9F8FF');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(0, 0, 24, 0, TAU);
  ctx.fill();

  // Arms and paws: small dark ovals kept inside r=22, 85% opacity.
  ctx.globalAlpha = 0.85;
  ctx.fillStyle = PANDA_DARK;
  const limbs: ReadonlyArray<readonly [number, number, number, number, number]> = [
    [-16, 7, 4, 5.2, -0.5],
    [16, 7, 4, 5.2, 0.5],
    [-12, 14, 3.4, 2.8, -0.3],
    [12, 14, 3.4, 2.8, 0.3],
  ];
  for (const [lx, ly, rx, ry, rot] of limbs) {
    ctx.beginPath();
    ctx.ellipse(lx, ly, rx, ry, rot, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Eye patches: rx=5.5, ry=6.5 at (-9,-6) and (9,-6), tilted ±15 degrees, no pupils.
  const eyeRy = blinking ? 1.1 : 6.5;
  const eyes: ReadonlyArray<readonly [number, number]> = [
    [-9, -0.26],
    [9, 0.26],
  ];
  for (const [ex, rot] of eyes) {
    ctx.beginPath();
    ctx.ellipse(ex, -6, 5.5, eyeRy, rot, 0, TAU);
    ctx.fill();
  }

  // Nose: rx=2.6, ry=1.8 at (0,3), then two short mouth strokes.
  ctx.beginPath();
  ctx.ellipse(0, 3, 2.6, 1.8, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = PANDA_DARK;
  ctx.lineWidth = 1.1;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-2.8, 6.1);
  ctx.quadraticCurveTo(-1.4, 7.2, 0, 6.4);
  ctx.moveTo(0, 6.4);
  ctx.quadraticCurveTo(1.4, 7.2, 2.8, 6.1);
  ctx.stroke();

  // Outline #BFEFFF at 35%.
  ctx.strokeStyle = 'rgba(191,239,255,0.35)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, 23.4, 0, TAU);
  ctx.stroke();

  // True hitbox ring r=17, #8FE9FF at 35%.
  ctx.strokeStyle = 'rgba(143,233,255,0.35)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, 17, 0, TAU);
  ctx.stroke();

  ctx.restore();
}

// ---------------------------------------------------------------------------
// Box skin art: shared path templates + palette bands
// ---------------------------------------------------------------------------

function polygonPath(ctx: CanvasRenderingContext2D, points: readonly (readonly [number, number])[]): void {
  ctx.beginPath();
  for (let i = 0; i < points.length; i++) {
    const [x, y] = points[i];
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function starPath(ctx: CanvasRenderingContext2D, outer: number, inner: number, points: number, rotation = 0): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const rr = i % 2 === 0 ? outer : inner;
    const a = rotation + (i * Math.PI) / points - Math.PI / 2;
    const x = Math.cos(a) * rr;
    const y = Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/** One path template per shape word. All 306 box skins use this switch. */
function boxShapePath(ctx: CanvasRenderingContext2D, shape: BoxShape, r: number, time: number, calm: boolean): void {
  const wobble = calm ? 0 : Math.sin(time * 2.1) * 0.035;
  switch (shape) {
    case 'circle':
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      break;
    case 'diamond':
      polygonPath(ctx, [
        [0, -r * 1.04],
        [r * 0.78, 0],
        [0, r * 1.04],
        [-r * 0.78, 0],
      ]);
      break;
    case 'star':
      starPath(ctx, r * 1.04, r * 0.46, 5, calm ? 0 : time * 0.12);
      break;
    case 'hex':
      polygonPath(
        ctx,
        Array.from({ length: 6 }, (_, i) => {
          const a = (i * TAU) / 6 - Math.PI / 2;
          return [Math.cos(a) * r, Math.sin(a) * r] as const;
        }),
      );
      break;
    case 'ring':
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.78, 0, TAU);
      break;
    case 'square':
      polygonPath(ctx, [
        [-r * 0.8, -r * 0.8],
        [r * 0.8, -r * 0.8],
        [r * 0.8, r * 0.8],
        [-r * 0.8, r * 0.8],
      ]);
      break;
    case 'capsule':
      ctx.beginPath();
      ctx.moveTo(-r * 0.52, -r * 0.9);
      ctx.lineTo(r * 0.52, -r * 0.9);
      ctx.arc(r * 0.52, 0, r * 0.9, -Math.PI / 2, Math.PI / 2);
      ctx.lineTo(-r * 0.52, r * 0.9);
      ctx.arc(-r * 0.52, 0, r * 0.9, Math.PI / 2, (Math.PI * 3) / 2);
      ctx.closePath();
      break;
    case 'triangle':
      polygonPath(ctx, [
        [0, -r * 1.02],
        [r * 0.92, r * 0.76],
        [-r * 0.92, r * 0.76],
      ]);
      break;
    case 'heart':
      ctx.beginPath();
      ctx.moveTo(0, r * 0.9);
      ctx.bezierCurveTo(-r * 1.25, r * 0.05, -r * 0.72, -r * 0.95, 0, -r * 0.35);
      ctx.bezierCurveTo(r * 0.72, -r * 0.95, r * 1.25, r * 0.05, 0, r * 0.9);
      ctx.closePath();
      break;
    case 'moon':
      ctx.beginPath();
      ctx.arc(0, 0, r, 0.35, TAU - 0.35, false);
      ctx.arc(r * 0.36, 0, r * 0.82, TAU - 0.5, 0.5, true);
      ctx.closePath();
      break;
    case 'cloud':
      ctx.beginPath();
      ctx.arc(-r * 0.42, r * 0.08, r * 0.42, Math.PI * 0.5, Math.PI * 1.5);
      ctx.arc(-r * 0.05, -r * 0.28, r * 0.5, Math.PI, TAU);
      ctx.arc(r * 0.46, r * 0.02, r * 0.4, Math.PI * 1.5, Math.PI * 0.5);
      ctx.closePath();
      break;
    case 'blob':
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU;
        const rr = r * (0.92 + wobble * Math.sin(i * 2.7 + time * 1.4));
        const x = Math.cos(a) * rr;
        const y = Math.sin(a) * rr;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      break;
    case 'leaf':
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.bezierCurveTo(r * 1.05, -r * 0.45, r * 0.78, r * 0.55, 0, r);
      ctx.bezierCurveTo(-r * 0.78, r * 0.55, -r * 1.05, -r * 0.45, 0, -r);
      ctx.closePath();
      break;
    case 'spiral':
      ctx.beginPath();
      for (let i = 0; i < 46; i++) {
        const a = (i / 46) * TAU * 2.4;
        const rr = (i / 46) * r * 0.92;
        const x = Math.cos(a) * rr;
        const y = Math.sin(a) * rr;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      break;
    case 'flower':
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        ctx.ellipse(Math.cos(a) * r * 0.48, Math.sin(a) * r * 0.48, r * 0.42, r * 0.25, a, 0, TAU);
      }
      ctx.closePath();
      break;
    case 'gem':
      polygonPath(ctx, [
        [0, -r],
        [r * 0.82, -r * 0.35],
        [r * 0.58, r * 0.82],
        [0, r],
        [-r * 0.58, r * 0.82],
        [-r * 0.82, -r * 0.35],
      ]);
      break;
    case 'pixel':
      polygonPath(ctx, [
        [-r * 0.72, -r * 0.72],
        [r * 0.24, -r * 0.72],
        [r * 0.24, -r * 0.24],
        [r * 0.72, -r * 0.24],
        [r * 0.72, r * 0.72],
        [-r * 0.24, r * 0.72],
        [-r * 0.24, r * 0.24],
        [-r * 0.72, r * 0.24],
      ]);
      break;
    case 'skull':
      ctx.beginPath();
      ctx.arc(0, -r * 0.12, r * 0.82, Math.PI, TAU);
      ctx.lineTo(r * 0.62, r * 0.48);
      ctx.lineTo(r * 0.34, r * 0.48);
      ctx.lineTo(r * 0.34, r * 0.82);
      ctx.lineTo(-r * 0.34, r * 0.82);
      ctx.lineTo(-r * 0.34, r * 0.48);
      ctx.lineTo(-r * 0.62, r * 0.48);
      ctx.closePath();
      break;
    case 'ellipse':
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.72, r, 0, 0, TAU);
      break;
    case 'egg':
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.bezierCurveTo(r * 0.9, -r * 0.55, r * 0.82, r * 0.82, 0, r);
      ctx.bezierCurveTo(-r * 0.82, r * 0.82, -r * 0.9, -r * 0.55, 0, -r);
      ctx.closePath();
      break;
    case 'creature':
      ctx.beginPath();
      ctx.arc(0, r * 0.08, r * 0.82, 0, TAU);
      ctx.moveTo(-r * 0.58, -r * 0.48);
      ctx.lineTo(-r * 0.34, -r * 0.96);
      ctx.lineTo(-r * 0.08, -r * 0.5);
      ctx.moveTo(r * 0.58, -r * 0.48);
      ctx.lineTo(r * 0.34, -r * 0.96);
      ctx.lineTo(r * 0.08, -r * 0.5);
      break;
  }
}

/** PIXA: original pixel spirit. Cyan body, lime pixels, deep violet outline. */
function drawPixa(ctx: CanvasRenderingContext2D, skin: SkinDef, time: number, r: number, calm: boolean): void {
  const palette = skin.box?.palette ?? skin.body;
  const body = palette[2] ?? '#22d3ee';
  const lime = palette[1] ?? '#a3e635';
  const outline = palette[3] ?? '#1e1b4b';
  const u = r / 8;
  const bob = calm ? 0 : Math.sin(time * 2.4) * u * 0.45;
  ctx.save();
  ctx.translate(0, bob);
  ctx.lineWidth = Math.max(1, u * 0.45);
  ctx.strokeStyle = outline;
  ctx.fillStyle = body;
  const blocks: readonly (readonly [number, number, number, number])[] = [
    [-5, -6, 10, 7],
    [-6, -4, 12, 5],
    [-4, 1, 8, 5],
    [-6, 1, 2, 3],
    [4, 1, 2, 3],
    [-3, 6, 2, 2],
    [1, 6, 2, 2],
  ];
  for (const [x, y, w, h] of blocks) {
    ctx.fillRect(x * u, y * u, w * u, h * u);
    ctx.strokeRect(x * u, y * u, w * u, h * u);
  }
  // Lime cheek pixels and a small lime antenna.
  ctx.fillStyle = lime;
  ctx.fillRect(-5 * u, 2 * u, 2 * u, 2 * u);
  ctx.fillRect(3 * u, 2 * u, 2 * u, 2 * u);
  ctx.fillRect(-1 * u, -8 * u, 2 * u, 2 * u);
  // Eyes: white blocks with dark pupils.
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(-3 * u, -3 * u, 2 * u, 2 * u);
  ctx.fillRect(1 * u, -3 * u, 2 * u, 2 * u);
  ctx.fillStyle = outline;
  ctx.fillRect(-2.5 * u, -2.5 * u, u, u);
  ctx.fillRect(1.5 * u, -2.5 * u, u, u);
  ctx.restore();
}

function drawBoxSkin(
  ctx: CanvasRenderingContext2D,
  skin: SkinDef,
  time: number,
  r: number,
  tilt: number,
  pulse: number,
  options: OrbArtOptions,
): void {
  const box = skin.box;
  if (!box) return;
  const calm = options.reducedMotion === true;
  const palette = box.palette;
  const body = palette[0] ?? skin.body[1];
  const mid = palette[1] ?? skin.body[2];
  const accent = palette[2] ?? skin.body[3];
  const outline = palette[3] ?? accent;

  ctx.save();
  ctx.scale(1 + 0.06 * pulse, 1 + 0.06 * pulse);

  if (skin.id === 'box-pixa') {
    drawPixa(ctx, skin, time, r, calm);
    ctx.restore();
    return;
  }

  const fill = ctx.createLinearGradient(-r, -r, r, r);
  fill.addColorStop(0, mixHex(body, '#ffffff', 0.35));
  fill.addColorStop(0.45, body);
  fill.addColorStop(0.78, mid);
  fill.addColorStop(1, accent);

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.fillStyle = fill;
  ctx.strokeStyle = rgba(outline, 0.92);
  ctx.lineWidth = Math.max(1.4, r * 0.1);

  if (box.shape === 'ring') {
    ctx.lineWidth = Math.max(3, r * 0.26);
    ctx.strokeStyle = fill;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.78, 0, TAU);
    ctx.stroke();
    ctx.lineWidth = Math.max(1.2, r * 0.06);
    ctx.strokeStyle = rgba(outline, 0.9);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.92, 0, TAU);
    ctx.stroke();
  } else if (box.shape === 'spiral') {
    boxShapePath(ctx, box.shape, r, time, calm);
    ctx.lineWidth = Math.max(2.4, r * 0.16);
    ctx.strokeStyle = fill;
    ctx.stroke();
    ctx.lineWidth = Math.max(1, r * 0.05);
    ctx.strokeStyle = rgba(outline, 0.8);
    ctx.stroke();
  } else {
    boxShapePath(ctx, box.shape, r, time, calm);
    ctx.fill();
    ctx.stroke();
    // Gem facets and flower centre add depth without a second draw function.
    if (box.shape === 'gem') {
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = mixHex(body, '#ffffff', 0.65);
      ctx.lineWidth = Math.max(1, r * 0.04);
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(0, r);
      ctx.moveTo(-r * 0.82, -r * 0.35);
      ctx.lineTo(r * 0.82, -r * 0.35);
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else if (box.shape === 'flower') {
      ctx.fillStyle = mixHex(accent, '#ffffff', 0.2);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.28, 0, TAU);
      ctx.fill();
    }
  }

  // Soft specular highlight, biased by tilt.
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.28 + tilt * r * 0.08, -r * 0.34, r * 0.3, r * 0.15, -0.55, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Red and mythic tiers get capped orbiting particles. Reduce Motion freezes them.
  if (box.tier === 'red' || box.tier === 'mythic') {
    const count = 4;
    for (let i = 0; i < count; i++) {
      const a = (calm ? 0 : time * 1.7) + (i * TAU) / count;
      const dist = r * 1.55;
      ctx.fillStyle = i % 2 === 0 ? `rgb(${skin.glow})` : `rgb(${skin.glow2})`;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist, Math.max(1.6, r * 0.09), 0, TAU);
      ctx.fill();
    }
  }

  ctx.restore();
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
  const panda = skin.style === 'panda';
  const tint = panda ? PANDA_SHIELD : skin.shield;
  const prism = skin.style === 'prism';
  const hue = (time * 52 + 180) % 360;
  // Panda shield sits close to the body: r=31 with a #7B2CBF halo.
  const R = panda
    ? (radius / 24) * 31
    : radius * SHIELD.radiusScale * (1 + 0.035 * Math.sin(time * 6.5));
  const expiring = remaining < SHIELD.expireWarn;
  // Slow, gentle blink (about 1.6 pulses per second) — never a strobe.
  const blink = expiring && !calm ? 0.55 + 0.45 * Math.sin(time * 10) : 1;

  const bubbleRgb = prism ? null : tint.rgb;
  const ringLight = prism ? hueColor(hue, 100, 88) : tint.light;
  const ringMid = prism ? hueColor(hue + 60, 95, 70) : tint.mid;
  const ringDeep = prism ? hueColor(hue + 120, 90, 58) : tint.deep;
  const sparkColor = prism ? hueColor(hue + 30, 100, 92) : `rgb(${tint.rgbLight})`;

  ctx.save();

  // Soft bubble.
  ctx.globalCompositeOperation = 'lighter';
  const bubble = ctx.createRadialGradient(0, 0, R * 0.3, 0, 0, R * 1.28);
  if (prism) {
    bubble.addColorStop(0, hsl(hue, 95, 60, 0.05 * blink));
    bubble.addColorStop(0.7, hsl(hue, 95, 60, 0.11 * blink));
    bubble.addColorStop(0.92, hsl(hue, 95, 70, 0.34 * blink));
    bubble.addColorStop(1, hsl(hue, 95, 70, 0));
  } else {
    bubble.addColorStop(0, `rgba(${bubbleRgb},${(0.05 * blink).toFixed(3)})`);
    bubble.addColorStop(0.7, `rgba(${bubbleRgb},${(0.11 * blink).toFixed(3)})`);
    bubble.addColorStop(0.92, `rgba(${panda ? '123,44,191' : tint.rgbLight},${(0.34 * blink).toFixed(3)})`);
    bubble.addColorStop(1, `rgba(${bubbleRgb},0)`);
  }
  ctx.fillStyle = bubble;
  ctx.beginPath();
  ctx.arc(0, 0, R * 1.28, 0, TAU);
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';

  // Rotating hexagon.
  ctx.rotate(time * 0.7);
  ctx.globalAlpha = blink;
  ctx.lineJoin = 'round';
  if (panda) {
    // Violet halo behind the ring.
    ctx.strokeStyle = 'rgba(123,44,191,0.5)';
    ctx.lineWidth = 9;
    hexPath(ctx, R, 6);
    ctx.stroke();
  }
  ctx.strokeStyle = prism ? hsl(hue, 95, 66, 0.32) : `rgba(${tint.rgb},0.32)`;
  ctx.lineWidth = 8.5;
  hexPath(ctx, R, 6);
  ctx.stroke();

  const ring = ctx.createLinearGradient(-R, -R, R, R);
  ring.addColorStop(0, ringLight);
  ring.addColorStop(0.5, ringMid);
  ring.addColorStop(1, ringDeep);
  ctx.strokeStyle = ring;
  ctx.lineWidth = 3.1;
  hexPath(ctx, R, 6);
  ctx.stroke();

  // Counter-rotating dashed inner ring.
  ctx.rotate(-time * 1.9);
  ctx.setLineDash([R * 0.3, R * 0.26]);
  ctx.strokeStyle = prism ? hsl(hue + 30, 100, 86, 0.75) : `rgba(${tint.rgbLight},0.75)`;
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
