import {
  DECOR,
  MAPS,
  WKEYS,
  WH,
  WW,
  type MapDef,
  type TileDef,
  type WeaponKey,
} from '@drop-or-die/game-core';
import type Phaser from 'phaser';

export interface MapVisualPalette {
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  skyBot: string;
  farColor: string;
  midColor: string;
  windowColor: string;
  accentHex: string;
  glowHex: string;
  shaftColor: string;
  lampColor: string;
  slabTop: string;
  slabMid: string;
  slabBot: string;
  slabTrim: string;
  oneWayTop: string;
  oneWayBody: string;
  pitColorTop: string;
  pitColorBot: string;
  ambientTint: number;
  ambientRate: number;
  fogTint: number;
  style: 'foundry' | 'harbor' | 'metro' | 'citadel';
}

export const MAP_PALETTES: readonly MapVisualPalette[] = [
  // 0: DÖKÜMHANE — Molten Industrial Foundry
  {
    skyTop: '#110a08',
    skyMid: '#2a150b',
    skyHorizon: '#4c220f',
    skyBot: '#120a09',
    farColor: '#1d100c',
    midColor: '#160d0e',
    windowColor: '#ffaa2c',
    accentHex: '#ff7a18',
    glowHex: '#ffbe3d',
    shaftColor: 'rgba(255, 168, 70, 0.14)',
    lampColor: 'rgba(255, 185, 85, 0.22)',
    slabTop: '#565e6b',
    slabMid: '#2c313b',
    slabBot: '#13161c',
    slabTrim: '#f59e0b',
    oneWayTop: '#647080',
    oneWayBody: '#2b323d',
    pitColorTop: 'rgba(255,122,24,0)',
    pitColorBot: 'rgba(255,84,20,0.34)',
    ambientTint: 0xffa62b,
    ambientRate: 16,
    fogTint: 0x3b1b0e,
    style: 'foundry',
  },
  // 1: LİMAN — Rainy Night Shipping Container Harbor
  {
    skyTop: '#060c1a',
    skyMid: '#0f1f38',
    skyHorizon: '#1c3554',
    skyBot: '#070e1c',
    farColor: '#0c192c',
    midColor: '#102238',
    windowColor: '#7dd3fc',
    accentHex: '#22e0ff',
    glowHex: '#ff7b3b',
    shaftColor: 'rgba(56, 224, 255, 0.11)',
    lampColor: 'rgba(56, 224, 255, 0.22)',
    slabTop: '#3e4c5c',
    slabMid: '#1f2833',
    slabBot: '#0d131a',
    slabTrim: '#22e0ff',
    oneWayTop: '#4e6073',
    oneWayBody: '#222d3a',
    pitColorTop: 'rgba(34,224,255,0)',
    pitColorBot: 'rgba(34,224,255,0.28)',
    ambientTint: 0x67e8f9,
    ambientRate: 18,
    fogTint: 0x102238,
    style: 'harbor',
  },
  // 2: METRO — Vaulted Subterranean Transit Station
  {
    skyTop: '#061116',
    skyMid: '#0d2229',
    skyHorizon: '#16353c',
    skyBot: '#060c10',
    farColor: '#0a1b20',
    midColor: '#0f252b',
    windowColor: '#bef264',
    accentHex: '#a3e635',
    glowHex: '#60a5fa',
    shaftColor: 'rgba(180, 245, 225, 0.12)',
    lampColor: 'rgba(195, 255, 185, 0.2)',
    slabTop: '#4c5f66',
    slabMid: '#233036',
    slabBot: '#10171b',
    slabTrim: '#eab308',
    oneWayTop: '#597078',
    oneWayBody: '#26343a',
    pitColorTop: 'rgba(96,165,250,0)',
    pitColorBot: 'rgba(96,165,250,0.28)',
    ambientTint: 0xbef264,
    ambientRate: 10,
    fogTint: 0x0c242b,
    style: 'metro',
  },
  // 3: KALE — Sprawling Stormy Highland Citadel
  {
    skyTop: '#0b1024',
    skyMid: '#1d2240',
    skyHorizon: '#352e52',
    skyBot: '#0b1224',
    farColor: '#151a33',
    midColor: '#12182d',
    windowColor: '#fde047',
    accentHex: '#facc15',
    glowHex: '#38bdf8',
    shaftColor: 'rgba(250, 220, 120, 0.12)',
    lampColor: 'rgba(250, 204, 21, 0.2)',
    slabTop: '#525b73',
    slabMid: '#262d3f',
    slabBot: '#111622',
    slabTrim: '#facc15',
    oneWayTop: '#636f8c',
    oneWayBody: '#2a3247',
    pitColorTop: 'rgba(56,189,248,0)',
    pitColorBot: 'rgba(56,189,248,0.38)',
    ambientTint: 0xfde047,
    ambientRate: 14,
    fogTint: 0x1a203b,
    style: 'citadel',
  },
];

export interface FighterTextureSet {
  torso: string;
  head: string;
  legFront: string;
  legBack: string;
  arm: string;
  glove: string;
}

export const TEXTURE_KEYS = {
  dot: 'dod_dot',
  spark: 'dod_spark',
  smoke: 'dod_smoke',
  ring: 'dod_ring',
  flash: 'dod_flash',
  shell: 'dod_shell',
  shadow: 'dod_shadow',
  glow: 'dod_glow',
  vignette: 'dod_vignette',
  barrel: 'dod_barrel',
  barrelDanger: 'dod_barrel_danger',
  medkit: 'dod_medkit',
  crosshair: 'dod_crosshair',
  rocketProj: 'dod_rocket_proj',
  rainDrop: 'dod_rain',
  weapon: (w: WeaponKey) => `dod_wpn_${w}`,
  mapSky: (idx: number) => `dod_map_sky_${idx}`,
  mapBgFar: (idx: number) => `dod_map_far_${idx}`,
  mapBgMid: (idx: number) => `dod_map_mid_${idx}`,
  mapTiles: (idx: number) => `dod_map_tiles_${idx}`,
  mapPit: (idx: number) => `dod_map_pit_${idx}`,
} as const;

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function registerCanvas(
  scene: Phaser.Scene,
  key: string,
  canvas: HTMLCanvasElement,
): void {
  if (scene.textures.exists(key)) {
    scene.textures.remove(key);
  }
  scene.textures.addCanvas(key, canvas);
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function seededRand(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function shiftHex(hex: string, amt: number): string {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const n = Number.parseInt(clean, 16);
  const r = Math.max(0, Math.min(255, ((n >> 16) & 255) + amt));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt));
  const b = Math.max(0, Math.min(255, (n & 255) + amt));
  return `rgb(${r},${g},${b})`;
}

/**
 * Adds subtle realistic concrete/steel surface weathering inside a rectangle.
 */
function paintSurfaceGrain(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  rnd: () => number,
  density = 0.0022,
): void {
  const count = Math.min(280, Math.floor(w * h * density));
  for (let i = 0; i < count; i++) {
    const gx = x + rnd() * w;
    const gy = y + rnd() * h;
    const gs = rnd() * 2.4 + 0.8;
    const light = rnd() > 0.52;
    ctx.fillStyle = light ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.14)';
    ctx.fillRect(gx, gy, gs, gs);
  }
}

/**
 * Builds high-DPI (2x) cel-shaded tactical operator body parts for a specific player palette.
 * Native GPU sprite rendering guarantees silky 60 FPS, clean outlines, shading, and crisp rotation!
 */
export function ensureFighterTextures(
  scene: Phaser.Scene,
  colorHex: string,
  skinHex: string,
  isLocal: boolean,
): FighterTextureSet {
  const safeCol = colorHex.replace('#', '').toLowerCase();
  const safeSkin = (skinHex || '#f1c27d').replace('#', '').toLowerCase();
  const prefix = `dod_f_${safeCol}_${safeSkin}_${isLocal ? 'me' : 'foe'}`;
  const set: FighterTextureSet = {
    torso: `${prefix}_torso`,
    head: `${prefix}_head`,
    legFront: `${prefix}_legf`,
    legBack: `${prefix}_legb`,
    arm: `${prefix}_arm`,
    glove: `${prefix}_glove`,
  };
  if (scene.textures.exists(set.torso)) {
    return set;
  }

  const base = colorHex;
  const hi = shiftHex(colorHex, 52);
  const midDark = shiftHex(colorHex, -38);
  const deepDark = shiftHex(colorHex, -78);
  const skinHi = shiftHex(skinHex || '#f1c27d', 24);
  const skinLo = shiftHex(skinHex || '#f1c27d', -36);

  // ---- TORSO (72x78 @ 2x -> rendered at ~36x39) ----
  {
    const [cv, ctx] = makeCanvas(72, 78);
    ctx.translate(36, 40);

    // Backpack silhouette peek behind torso
    ctx.fillStyle = '#18202c';
    roundRect(ctx, -22, -19, 13, 30, 4);
    ctx.fill();
    ctx.strokeStyle = '#070a10';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = midDark;
    ctx.fillRect(-19, -12, 7, 4);

    // Broad armored torso jacket
    const tGrad = ctx.createLinearGradient(-16, -24, 18, 22);
    tGrad.addColorStop(0, hi);
    tGrad.addColorStop(0.32, base);
    tGrad.addColorStop(0.76, midDark);
    tGrad.addColorStop(1, deepDark);
    ctx.fillStyle = tGrad;
    ctx.beginPath();
    ctx.moveTo(-14, -22);
    ctx.lineTo(14, -22);
    ctx.quadraticCurveTo(22, -18, 20, -4);
    ctx.lineTo(16, 18);
    ctx.quadraticCurveTo(0, 22, -16, 18);
    ctx.lineTo(-20, -4);
    ctx.quadraticCurveTo(-22, -18, -14, -22);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#06090f';
    ctx.lineWidth = 3.2;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Padded tactical collar
    ctx.fillStyle = '#1a2230';
    roundRect(ctx, -11, -26, 22, 9, 4);
    ctx.fill();
    ctx.strokeStyle = '#06090f';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Ballistic plate carrier chest rig
    const vGrad = ctx.createLinearGradient(0, -16, 0, 10);
    vGrad.addColorStop(0, '#2d3748');
    vGrad.addColorStop(0.5, '#1b2230');
    vGrad.addColorStop(1, '#111620');
    ctx.fillStyle = vGrad;
    roundRect(ctx, -13, -14, 26, 22, 4);
    ctx.fill();
    ctx.strokeStyle = '#06090f';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Molle mag pouches on chest
    for (const px of [-9, -2.5, 4]) {
      ctx.fillStyle = '#242e3f';
      roundRect(ctx, px, -3, 5.5, 9, 1.5);
      ctx.fill();
      ctx.fillStyle = hi;
      ctx.fillRect(px + 1, -2, 3.5, 1.8);
    }

    // Diagonal tactical harness strap
    ctx.strokeStyle = hi;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-12, -18);
    ctx.lineTo(13, 12);
    ctx.stroke();

    // Utility belt + metallic amber buckle + side pouch
    ctx.fillStyle = '#10151e';
    roundRect(ctx, -17, 11, 34, 8, 2);
    ctx.fill();
    ctx.strokeStyle = '#06090f';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#fbbf24';
    roundRect(ctx, 1, 12.2, 8, 5.6, 1.2);
    ctx.fill();
    ctx.fillStyle = '#2c3545';
    roundRect(ctx, -14, 10.5, 8, 9, 1.5);
    ctx.fill();

    // Rim specular highlight on front shoulder
    ctx.strokeStyle = 'rgba(255,255,255,0.42)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-13, -20);
    ctx.quadraticCurveTo(0, -23, 13, -20);
    ctx.stroke();

    // Shoulder pauldron trim
    ctx.fillStyle = '#18202c';
    roundRect(ctx, -19, -19, 8, 12, 3);
    ctx.fill();
    ctx.strokeStyle = '#06090f';
    ctx.lineWidth = 2;
    ctx.stroke();

    registerCanvas(scene, set.torso, cv);
  }

  // ---- HEAD (68x68 @ 2x -> rendered at ~34x34, facing right) ----
  {
    const [cv, ctx] = makeCanvas(68, 68);
    ctx.translate(32, 36);

    // Lower head / jaw with skin shading
    const skGrad = ctx.createRadialGradient(4, 2, 2, 2, 4, 20);
    skGrad.addColorStop(0, skinHi);
    skGrad.addColorStop(0.68, skinHex || '#f1c27d');
    skGrad.addColorStop(1, skinLo);
    ctx.fillStyle = skGrad;
    ctx.beginPath();
    ctx.arc(1, 2, 16.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#06090f';
    ctx.lineWidth = 3.2;
    ctx.stroke();

    // Determined dark mouth/jawline shadow
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(-1, 10, 12, 4);
    ctx.strokeStyle = '#2d1c10';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(4, 11.5);
    ctx.lineTo(11, 10.5);
    ctx.stroke();

    // Sculpted ballistic operator helmet dome
    const hGrad = ctx.createLinearGradient(-14, -22, 18, 4);
    hGrad.addColorStop(0, '#3a465c');
    hGrad.addColorStop(0.45, '#1f2838');
    hGrad.addColorStop(1, '#0e131d');
    ctx.fillStyle = hGrad;
    ctx.beginPath();
    ctx.moveTo(-18, 3);
    ctx.quadraticCurveTo(-20, -18, 1, -21);
    ctx.quadraticCurveTo(21, -20, 21, -3);
    ctx.lineTo(14, -1);
    ctx.lineTo(-10, -1);
    ctx.quadraticCurveTo(-15, 3, -18, 3);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#06090f';
    ctx.lineWidth = 3.2;
    ctx.stroke();

    // Team-color helmet crest band
    ctx.fillStyle = base;
    roundRect(ctx, -6, -21, 12, 16, 3);
    ctx.fill();
    ctx.strokeStyle = '#06090f';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Top helmet highlight sheen
    ctx.strokeStyle = 'rgba(255,255,255,0.38)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, -2, 16.5, Math.PI * 1.15, Math.PI * 1.72);
    ctx.stroke();

    // Tactical earpiece headset & boom mic
    ctx.fillStyle = '#151c27';
    roundRect(ctx, -14, -2, 9, 13, 3);
    ctx.fill();
    ctx.strokeStyle = '#06090f';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = hi;
    ctx.fillRect(-11.5, 2, 4, 5);
    ctx.strokeStyle = '#0f141e';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-8, 9);
    ctx.quadraticCurveTo(0, 15, 10, 12);
    ctx.stroke();

    // Wraparound combat visor / goggles
    ctx.fillStyle = '#090d16';
    roundRect(ctx, 1, -6.5, 18.5, 10.5, 3.5);
    ctx.fill();
    ctx.strokeStyle = '#06090f';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    const vColor = isLocal ? '#38e4ff' : hi;
    const vGrad = ctx.createLinearGradient(3, -5, 17, 3);
    vGrad.addColorStop(0, '#ffffff');
    vGrad.addColorStop(0.28, vColor);
    vGrad.addColorStop(1, shiftHex(isLocal ? '#38e4ff' : base, -50));
    ctx.fillStyle = vGrad;
    roundRect(ctx, 3.5, -4, 13.5, 5.5, 2);
    ctx.fill();
    // Sharp glossy lens glint
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.moveTo(6, -3.5);
    ctx.lineTo(10, -3.5);
    ctx.lineTo(7, 1);
    ctx.lineTo(4.5, 1);
    ctx.closePath();
    ctx.fill();

    registerCanvas(scene, set.head, cv);
  }

  // ---- LEGS (pivot at top hip center) ----
  const buildLeg = (key: string, tintDark: boolean) => {
    const [cv, ctx] = makeCanvas(34, 48);
    ctx.translate(16, 4);
    const lGrad = ctx.createLinearGradient(-7, 0, 8, 30);
    if (tintDark) {
      lGrad.addColorStop(0, deepDark);
      lGrad.addColorStop(1, '#141a24');
    } else {
      lGrad.addColorStop(0, base);
      lGrad.addColorStop(0.5, midDark);
      lGrad.addColorStop(1, '#1f2735');
    }
    // Tactical pant leg
    ctx.fillStyle = lGrad;
    roundRect(ctx, -7, 0, 14, 29, 5);
    ctx.fill();
    ctx.strokeStyle = '#06090f';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Knee pad
    ctx.fillStyle = tintDark ? '#1a212e' : '#2e384b';
    roundRect(ctx, -4, 11, 11, 9, 2.5);
    ctx.fill();
    ctx.strokeStyle = '#06090f';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Combat boot
    ctx.fillStyle = tintDark ? '#121721' : '#1b2230';
    ctx.beginPath();
    ctx.moveTo(-7, 25);
    ctx.lineTo(8, 25);
    ctx.quadraticCurveTo(14, 28, 14, 34);
    ctx.lineTo(-8, 34);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#06090f';
    ctx.lineWidth = 2.8;
    ctx.stroke();
    // Rubber sole
    ctx.fillStyle = '#090c12';
    ctx.fillRect(-8, 32, 22, 4);

    registerCanvas(scene, key, cv);
  };
  buildLeg(set.legFront, false);
  buildLeg(set.legBack, true);

  // ---- ARM (pivot at shoulder) ----
  {
    const [cv, ctx] = makeCanvas(44, 22);
    ctx.translate(6, 11);
    const aGrad = ctx.createLinearGradient(0, -6, 0, 6);
    aGrad.addColorStop(0, hi);
    aGrad.addColorStop(0.5, base);
    aGrad.addColorStop(1, midDark);
    ctx.fillStyle = aGrad;
    roundRect(ctx, -2, -5.5, 24, 11, 4.5);
    ctx.fill();
    ctx.strokeStyle = '#06090f';
    ctx.lineWidth = 2.8;
    ctx.stroke();
    // Tactical glove
    ctx.fillStyle = '#1b2230';
    roundRect(ctx, 18, -5, 11, 10, 3.5);
    ctx.fill();
    ctx.strokeStyle = '#06090f';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.fillStyle = skinHex || '#f1c27d';
    ctx.fillRect(21, -2.5, 4, 5);
    registerCanvas(scene, set.arm, cv);
  }

  // ---- PUNCH GLOVE ----
  {
    const [cv, ctx] = makeCanvas(32, 32);
    ctx.translate(16, 16);
    const g = ctx.createRadialGradient(-3, -3, 1, 0, 0, 12);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.45, hi);
    g.addColorStop(1, midDark);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#06090f';
    ctx.lineWidth = 3;
    ctx.stroke();
    registerCanvas(scene, set.glove, cv);
  }

  return set;
}

/**
 * Draws crisp, recognizable 2x tactical weapon textures centered at grip pivot.
 */
function buildWeaponTexture(scene: Phaser.Scene, w: WeaponKey): void {
  const W = 136;
  const H = 60;
  const [cv, ctx] = makeCanvas(W, H);
  ctx.translate(W / 2, H / 2);

  const strokeOutline = () => {
    ctx.strokeStyle = '#070a10';
    ctx.lineWidth = 2.8;
    ctx.lineJoin = 'round';
    ctx.stroke();
  };

  if (w === 'pistol') {
    ctx.fillStyle = '#1b2230';
    roundRect(ctx, -18, 2, 12, 19, 3);
    ctx.fill();
    strokeOutline();
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(-17, 18, 10, 3);
    ctx.fillStyle = '#2d3748';
    roundRect(ctx, -20, -4, 42, 10, 2);
    ctx.fill();
    strokeOutline();
    const slideGrad = ctx.createLinearGradient(0, -11, 0, 3);
    slideGrad.addColorStop(0, '#cbd5e1');
    slideGrad.addColorStop(0.45, '#5b687d');
    slideGrad.addColorStop(1, '#262f3d');
    ctx.fillStyle = slideGrad;
    roundRect(ctx, -20, -11, 44, 12, 2.5);
    ctx.fill();
    strokeOutline();
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(-6, -8.5, 19, 2.8);
    ctx.fillStyle = '#9dff3c';
    ctx.fillRect(19, -13, 3.5, 3);
    ctx.fillStyle = '#0e131d';
    ctx.fillRect(23, -8, 5, 6);
  } else if (w === 'uzi') {
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-22, -4);
    ctx.lineTo(-35, -4);
    ctx.lineTo(-35, 9);
    ctx.stroke();
    ctx.fillStyle = '#171f2c';
    roundRect(ctx, -6, 6, 9, 21, 1.5);
    ctx.fill();
    strokeOutline();
    ctx.fillStyle = '#22e0ff';
    ctx.fillRect(-4.5, 12, 6, 2.8);
    ctx.fillStyle = '#202938';
    roundRect(ctx, -18, 4, 10, 16, 2);
    ctx.fill();
    strokeOutline();
    const recGrad = ctx.createLinearGradient(0, -11, 0, 8);
    recGrad.addColorStop(0, '#b0c0d4');
    recGrad.addColorStop(0.45, '#435066');
    recGrad.addColorStop(1, '#1d2432');
    ctx.fillStyle = recGrad;
    roundRect(ctx, -22, -10.5, 45, 17, 2.5);
    ctx.fill();
    strokeOutline();
    ctx.fillStyle = '#22e0ff';
    ctx.fillRect(-16, -7.5, 34, 3);
    ctx.fillStyle = '#283344';
    roundRect(ctx, 22, -7.5, 17, 10, 2);
    ctx.fill();
    strokeOutline();
  } else if (w === 'shotgun') {
    const stkGrad = ctx.createLinearGradient(-44, -4, -18, 14);
    stkGrad.addColorStop(0, '#85462b');
    stkGrad.addColorStop(1, '#412012');
    ctx.fillStyle = stkGrad;
    ctx.beginPath();
    ctx.moveTo(-16, -3);
    ctx.lineTo(-43, 4);
    ctx.lineTo(-43, 17);
    ctx.lineTo(-14, 7);
    ctx.closePath();
    ctx.fill();
    strokeOutline();
    const brlGrad = ctx.createLinearGradient(0, -10, 0, 2);
    brlGrad.addColorStop(0, '#cbd5e1');
    brlGrad.addColorStop(0.45, '#475569');
    brlGrad.addColorStop(1, '#1c222d');
    ctx.fillStyle = brlGrad;
    roundRect(ctx, -18, -9.5, 66, 9.5, 2);
    ctx.fill();
    strokeOutline();
    ctx.fillStyle = '#2a3342';
    roundRect(ctx, 4, -1, 38, 7.5, 2);
    ctx.fill();
    strokeOutline();
    ctx.fillStyle = '#924b2e';
    roundRect(ctx, 11, -1.5, 23, 10.5, 3);
    ctx.fill();
    strokeOutline();
    ctx.fillStyle = '#ff2e88';
    ctx.fillRect(-10, -7, 18, 4.2);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(2, -6.5, 6, 3.2);
  } else if (w === 'rifle') {
    ctx.fillStyle = '#212a38';
    ctx.beginPath();
    ctx.moveTo(-22, -4);
    ctx.lineTo(-47, -6.5);
    ctx.lineTo(-49, 13);
    ctx.lineTo(-28, 7);
    ctx.lineTo(-22, 6);
    ctx.closePath();
    ctx.fill();
    strokeOutline();
    ctx.fillStyle = '#1d2430';
    ctx.beginPath();
    ctx.moveTo(4, 6);
    ctx.lineTo(14, 6);
    ctx.lineTo(19, 23);
    ctx.lineTo(8, 23);
    ctx.closePath();
    ctx.fill();
    strokeOutline();
    ctx.fillStyle = '#9dff3c';
    ctx.fillRect(9.5, 17, 6.5, 2.5);
    ctx.fillStyle = '#1f2633';
    roundRect(ctx, -18, 5, 10, 15, 2);
    ctx.fill();
    strokeOutline();
    const rGrad = ctx.createLinearGradient(0, -9, 0, 8);
    rGrad.addColorStop(0, '#cbd5e1');
    rGrad.addColorStop(0.45, '#475569');
    rGrad.addColorStop(1, '#1a2230');
    ctx.fillStyle = rGrad;
    roundRect(ctx, -22, -8.5, 58, 15.5, 2.5);
    ctx.fill();
    strokeOutline();
    ctx.fillStyle = '#1b2230';
    roundRect(ctx, -8, -17, 17, 9.5, 2);
    ctx.fill();
    strokeOutline();
    ctx.fillStyle = '#9dff3c';
    ctx.fillRect(-3, -13.5, 7, 3.2);
    ctx.fillStyle = '#475569';
    ctx.fillRect(36, -5.5, 20, 6.5);
    ctx.fillStyle = '#161d29';
    roundRect(ctx, 54, -7, 8, 9.5, 1.5);
    ctx.fill();
    strokeOutline();
    ctx.fillStyle = '#9dff3c';
    ctx.fillRect(6, -5.5, 26, 2.6);
  } else if (w === 'rocket') {
    const tGrad = ctx.createLinearGradient(0, -13, 0, 12);
    tGrad.addColorStop(0, '#809475');
    tGrad.addColorStop(0.45, '#42503c');
    tGrad.addColorStop(1, '#1d2419');
    ctx.fillStyle = tGrad;
    roundRect(ctx, -41, -11.5, 76, 23, 5);
    ctx.fill();
    strokeOutline();
    ctx.fillStyle = '#252d23';
    ctx.beginPath();
    ctx.moveTo(-41, -11.5);
    ctx.lineTo(-52, -16);
    ctx.lineTo(-52, 16);
    ctx.lineTo(-41, 11.5);
    ctx.closePath();
    ctx.fill();
    strokeOutline();
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(-21, -10.5, 6.5, 21);
    ctx.fillRect(10, -10.5, 6.5, 21);
    ctx.fillStyle = '#1a2029';
    roundRect(ctx, -8, 10.5, 10, 14, 2);
    ctx.fill();
    strokeOutline();
    roundRect(ctx, -12, -19, 15, 8.5, 2);
    ctx.fill();
    strokeOutline();
    ctx.fillStyle = '#ff5a3c';
    ctx.fillRect(-8, -16.5, 7, 4);
    const wGrad = ctx.createLinearGradient(0, -12, 0, 12);
    wGrad.addColorStop(0, '#ff9475');
    wGrad.addColorStop(0.5, '#ef4444');
    wGrad.addColorStop(1, '#7f1d1d');
    ctx.fillStyle = wGrad;
    ctx.beginPath();
    ctx.moveTo(35, -10.5);
    ctx.quadraticCurveTo(56, -8, 62, 0);
    ctx.quadraticCurveTo(56, 8, 35, 10.5);
    ctx.closePath();
    ctx.fill();
    strokeOutline();
  } else if (w === 'sniper') {
    ctx.fillStyle = '#252d3d';
    ctx.beginPath();
    ctx.moveTo(-22, -4);
    ctx.lineTo(-52, -6);
    ctx.lineTo(-54, 13);
    ctx.lineTo(-37, 13);
    ctx.lineTo(-28, 6);
    ctx.lineTo(-22, 6);
    ctx.closePath();
    ctx.fill();
    strokeOutline();
    ctx.fillStyle = '#19202e';
    roundRect(ctx, -12, 5, 9, 13, 2);
    ctx.fill();
    roundRect(ctx, 2, 5, 11, 14, 2);
    ctx.fill();
    const cGrad = ctx.createLinearGradient(0, -8, 0, 6);
    cGrad.addColorStop(0, '#cbd5e1');
    cGrad.addColorStop(0.45, '#4b5972');
    cGrad.addColorStop(1, '#1d2534');
    ctx.fillStyle = cGrad;
    roundRect(ctx, -22, -7.5, 44, 13.5, 2.5);
    ctx.fill();
    strokeOutline();
    ctx.fillStyle = '#64748b';
    ctx.fillRect(22, -4.5, 29, 6);
    ctx.fillStyle = '#1e2533';
    roundRect(ctx, 47, -6.5, 18, 9.5, 2);
    ctx.fill();
    strokeOutline();
    ctx.fillStyle = '#c084fc';
    ctx.fillRect(-10, -4, 30, 2.5);
    ctx.fillRect(50, -3, 12, 2);
    ctx.fillStyle = '#1e2433';
    roundRect(ctx, -15, -19, 32, 9, 2.5);
    ctx.fill();
    strokeOutline();
    ctx.fillStyle = '#c084fc';
    ctx.fillRect(14, -18, 4, 7);
    ctx.fillStyle = '#f3e8ff';
    ctx.fillRect(-10, -16.8, 17, 2);
  }

  registerCanvas(scene, TEXTURE_KEYS.weapon(w), cv);
}

/**
 * Core particle, prop, vignette, crosshair and shadow textures.
 */
function buildCoreFxTextures(scene: Phaser.Scene): void {
  // Soft radial dot
  if (!scene.textures.exists(TEXTURE_KEYS.dot)) {
    const [cv, ctx] = makeCanvas(32, 32);
    const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.75)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 32, 32);
    registerCanvas(scene, TEXTURE_KEYS.dot, cv);
  }

  // Crisp elongated spark streak
  if (!scene.textures.exists(TEXTURE_KEYS.spark)) {
    const [cv, ctx] = makeCanvas(40, 12);
    const g = ctx.createLinearGradient(0, 6, 40, 6);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.92)');
    g.addColorStop(1, 'rgba(255,255,255,1)');
    ctx.fillStyle = g;
    roundRect(ctx, 0, 3, 40, 6, 3);
    ctx.fill();
    registerCanvas(scene, TEXTURE_KEYS.spark, cv);
  }

  // Soft cloudy smoke puff
  if (!scene.textures.exists(TEXTURE_KEYS.smoke)) {
    const [cv, ctx] = makeCanvas(64, 64);
    const blobs: readonly [number, number, number, number][] = [
      [32, 32, 26, 0.7],
      [22, 28, 18, 0.45],
      [42, 36, 19, 0.45],
      [34, 20, 16, 0.35],
    ];
    for (const [bx, by, r, a] of blobs) {
      const g = ctx.createRadialGradient(bx, by, 2, bx, by, r);
      g.addColorStop(0, `rgba(255,255,255,${a})`);
      g.addColorStop(0.6, `rgba(220,225,235,${a * 0.42})`);
      g.addColorStop(1, 'rgba(200,205,215,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, Math.PI * 2);
      ctx.fill();
    }
    registerCanvas(scene, TEXTURE_KEYS.smoke, cv);
  }

  // Crisp shockwave ring
  if (!scene.textures.exists(TEXTURE_KEYS.ring)) {
    const [cv, ctx] = makeCanvas(128, 128);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(64, 64, 54, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(64, 64, 44, 0, Math.PI * 2);
    ctx.stroke();
    registerCanvas(scene, TEXTURE_KEYS.ring, cv);
  }

  // Starburst muzzle flash
  if (!scene.textures.exists(TEXTURE_KEYS.flash)) {
    const [cv, ctx] = makeCanvas(72, 72);
    ctx.translate(36, 36);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.32, 'rgba(255,220,120,0.92)');
    g.addColorStop(1, 'rgba(255,120,20,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 32, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 4);
      ctx.beginPath();
      ctx.moveTo(-30, 0);
      ctx.lineTo(0, -5);
      ctx.lineTo(30, 0);
      ctx.lineTo(0, 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    registerCanvas(scene, TEXTURE_KEYS.flash, cv);
  }

  // Brass shell casing
  if (!scene.textures.exists(TEXTURE_KEYS.shell)) {
    const [cv, ctx] = makeCanvas(16, 9);
    ctx.fillStyle = '#eab308';
    roundRect(ctx, 1, 1.5, 14, 6, 1.5);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(2, 2.5, 10, 1.8);
    registerCanvas(scene, TEXTURE_KEYS.shell, cv);
  }

  // Rain streak for rooftop / storm maps
  if (!scene.textures.exists(TEXTURE_KEYS.rainDrop)) {
    const [cv, ctx] = makeCanvas(6, 32);
    const g = ctx.createLinearGradient(0, 0, 0, 32);
    g.addColorStop(0, 'rgba(180,230,255,0)');
    g.addColorStop(0.5, 'rgba(180,230,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0.85)');
    ctx.fillStyle = g;
    ctx.fillRect(2, 0, 2, 32);
    registerCanvas(scene, TEXTURE_KEYS.rainDrop, cv);
  }

  // Ground contact shadow ellipse
  if (!scene.textures.exists(TEXTURE_KEYS.shadow)) {
    const [cv, ctx] = makeCanvas(72, 26);
    const g = ctx.createRadialGradient(36, 13, 4, 36, 13, 32);
    g.addColorStop(0, 'rgba(0,0,0,0.72)');
    g.addColorStop(0.62, 'rgba(0,0,0,0.3)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.translate(36, 13);
    ctx.scale(1, 0.34);
    ctx.translate(-36, -13);
    ctx.fillStyle = g;
    ctx.fillRect(0, -18, 72, 64);
    ctx.restore();
    registerCanvas(scene, TEXTURE_KEYS.shadow, cv);
  }

  // Soft wide ambient glow
  if (!scene.textures.exists(TEXTURE_KEYS.glow)) {
    const [cv, ctx] = makeCanvas(128, 128);
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.38, 'rgba(255,255,255,0.32)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    registerCanvas(scene, TEXTURE_KEYS.glow, cv);
  }

  // Zero-FBO screen-space vignette texture (works cleanly on every WebGL & Canvas GPU!)
  if (!scene.textures.exists(TEXTURE_KEYS.vignette)) {
    const [cv, ctx] = makeCanvas(512, 288);
    const g = ctx.createRadialGradient(256, 144, 110, 256, 144, 300);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.65, 'rgba(0,0,0,0.12)');
    g.addColorStop(1, 'rgba(0,0,0,0.52)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 288);
    registerCanvas(scene, TEXTURE_KEYS.vignette, cv);
  }

  // Explosive Barrel (normal + danger)
  const buildBarrel = (key: string, danger: boolean) => {
    if (scene.textures.exists(key)) return;
    const [cv, ctx] = makeCanvas(46, 60);
    const grad = ctx.createLinearGradient(7, 0, 39, 0);
    grad.addColorStop(0, danger ? '#8f1910' : '#64130e');
    grad.addColorStop(0.28, danger ? '#ff5533' : '#e03926');
    grad.addColorStop(0.58, danger ? '#ff8559' : '#c4271a');
    grad.addColorStop(1, '#430d09');
    ctx.fillStyle = grad;
    roundRect(ctx, 7, 4, 32, 52, 5);
    ctx.fill();
    ctx.strokeStyle = '#0e0606';
    ctx.lineWidth = 2.6;
    ctx.stroke();

    for (const ry of [13, 30, 46]) {
      const hg = ctx.createLinearGradient(5, ry, 41, ry);
      hg.addColorStop(0, '#18202c');
      hg.addColorStop(0.35, '#94a3b8');
      hg.addColorStop(0.7, '#475569');
      hg.addColorStop(1, '#0f151f');
      ctx.fillStyle = hg;
      ctx.fillRect(5, ry - 2.5, 36, 5);
      ctx.strokeStyle = '#090c12';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(5, ry - 2.5, 36, 5);
    }

    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(14, 8, 5, 44);

    ctx.save();
    ctx.translate(23, 30);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(-7.5, -7.5, 15, 15);
    ctx.strokeStyle = '#120b05';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-7.5, -7.5, 15, 15);
    ctx.restore();
    ctx.fillStyle = '#1a0b05';
    ctx.beginPath();
    ctx.moveTo(23, 23);
    ctx.quadraticCurveTo(28, 29, 23, 35);
    ctx.quadraticCurveTo(18, 29, 23, 23);
    ctx.fill();

    registerCanvas(scene, key, cv);
  };
  buildBarrel(TEXTURE_KEYS.barrel, false);
  buildBarrel(TEXTURE_KEYS.barrelDanger, true);

  // Medkit case (high-contrast bright case + crisp dark outline for instant visibility)
  if (!scene.textures.exists(TEXTURE_KEYS.medkit)) {
    const [cv, ctx] = makeCanvas(46, 40);
    ctx.strokeStyle = '#05070c';
    ctx.lineWidth = 4.5;
    roundRect(ctx, 16, 3, 14, 7, 2);
    ctx.stroke();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2.6;
    roundRect(ctx, 16, 3, 14, 7, 2);
    ctx.stroke();
    const g = ctx.createLinearGradient(0, 8, 0, 36);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(1, '#dbeafe');
    ctx.fillStyle = g;
    roundRect(ctx, 5, 8, 36, 27, 5);
    ctx.fill();
    ctx.strokeStyle = '#05070c';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = 2.2;
    roundRect(ctx, 8, 11, 30, 21, 3.5);
    ctx.stroke();
    ctx.fillStyle = '#16a34a';
    roundRect(ctx, 19.5, 14, 7, 15, 1.5);
    ctx.fill();
    roundRect(ctx, 15.5, 18, 15, 7, 1.5);
    ctx.fill();
    registerCanvas(scene, TEXTURE_KEYS.medkit, cv);
  }

  // Rocket projectile sprite
  if (!scene.textures.exists(TEXTURE_KEYS.rocketProj)) {
    const [cv, ctx] = makeCanvas(42, 18);
    ctx.fillStyle = '#404e3b';
    roundRect(ctx, 6, 4, 21, 10, 2);
    ctx.fill();
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(10, 4, 4.5, 10);
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(27, 3.5);
    ctx.quadraticCurveTo(40, 9, 27, 14.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1f2633';
    ctx.fillRect(2, 1, 8, 4);
    ctx.fillRect(2, 13, 8, 4);
    registerCanvas(scene, TEXTURE_KEYS.rocketProj, cv);
  }

  // Tactical crosshair reticle
  if (!scene.textures.exists(TEXTURE_KEYS.crosshair)) {
    const [cv, ctx] = makeCanvas(48, 48);
    ctx.translate(24, 24);
    ctx.strokeStyle = '#070a10';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 2);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(7, 0);
      ctx.lineTo(18, 0);
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(0, 0, 2.6, 0, Math.PI * 2);
    ctx.fill();
    registerCanvas(scene, TEXTURE_KEYS.crosshair, cv);
  }
}

function buildMapSky(scene: Phaser.Scene, idx: number, pal: MapVisualPalette): void {
  const [cv, ctx] = makeCanvas(640, 360);
  const rnd = seededRand(idx * 4421 + 19);

  const g = ctx.createLinearGradient(0, 0, 0, 360);
  g.addColorStop(0, pal.skyTop);
  g.addColorStop(0.48, pal.skyMid);
  g.addColorStop(0.8, pal.skyHorizon);
  g.addColorStop(1, pal.skyBot);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 640, 360);

  // Soft painterly cloud banks / atmospheric haze layers
  for (let i = 0; i < 16; i++) {
    const cx = rnd() * 640;
    const cy = 40 + rnd() * 210;
    const rx = 80 + rnd() * 140;
    const ry = 22 + rnd() * 44;
    const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    if (pal.style === 'foundry') {
      cg.addColorStop(0, `rgba(255,130,45,${(0.06 + rnd() * 0.08).toFixed(3)})`);
    } else if (pal.style === 'harbor') {
      cg.addColorStop(0, `rgba(80,175,235,${(0.05 + rnd() * 0.07).toFixed(3)})`);
    } else if (pal.style === 'metro') {
      cg.addColorStop(0, `rgba(80,210,190,${(0.04 + rnd() * 0.06).toFixed(3)})`);
    } else {
      cg.addColorStop(0, `rgba(140,150,220,${(0.06 + rnd() * 0.09).toFixed(3)})`);
    }
    cg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    ctx.translate(-cx, -cy);
    ctx.fillStyle = cg;
    ctx.fillRect(cx - rx, cy - rx, rx * 2, rx * 2);
    ctx.restore();
  }

  // Stars, lighthouse glow or moon on outdoor maps
  if (pal.style === 'harbor' || pal.style === 'citadel') {
    for (let i = 0; i < 110; i++) {
      const sx = rnd() * 640;
      const sy = rnd() * 200;
      const sr = rnd() * 1.3 + 0.3;
      ctx.fillStyle = `rgba(255,255,255,${(rnd() * 0.55 + 0.12).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
    const mx = pal.style === 'harbor' ? 505 : 140;
    const my = 72;
    const mg = ctx.createRadialGradient(mx, my, 8, mx, my, 92);
    mg.addColorStop(
      0,
      pal.style === 'harbor' ? 'rgba(180,235,255,0.34)' : 'rgba(255,230,150,0.32)',
    );
    mg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = mg;
    ctx.fillRect(mx - 96, my - 96, 192, 192);
    ctx.fillStyle = pal.style === 'harbor' ? '#d8f3ff' : '#fff2cc';
    ctx.beginPath();
    ctx.arc(mx, my, 20, 0, Math.PI * 2);
    ctx.fill();
    if (pal.style === 'harbor') {
      // Distant dark ocean horizon band
      ctx.fillStyle = 'rgba(10,30,52,0.58)';
      ctx.fillRect(0, 260, 640, 100);
    }
  }

  registerCanvas(scene, TEXTURE_KEYS.mapSky(idx), cv);
}

function buildMapBgFar(scene: Phaser.Scene, idx: number, map: MapDef, pal: MapVisualPalette): void {
  const mapW = map.w || WW;
  const mapH = map.h || WH;
  const W = mapW + 240;
  const H = mapH + 240;
  const [cv, ctx] = makeCanvas(W, H);
  const decor = DECOR[idx] ?? DECOR[0]!;
  const rnd = seededRand(idx * 3137 + 91);

  // Horizon furnace / city atmospheric bounce glow
  const hGlow = ctx.createLinearGradient(0, H * 0.45, 0, H);
  hGlow.addColorStop(0, 'rgba(0,0,0,0)');
  hGlow.addColorStop(1, pal.shaftColor);
  ctx.fillStyle = hGlow;
  ctx.fillRect(0, H * 0.45, W, H * 0.55);

  if (pal.style === 'metro') {
    // Vaulted underground concrete tunnel ribs & ceramic brick bands
    ctx.fillStyle = '#09181d';
    ctx.fillRect(0, 0, W, 190);
    for (let ax = 0; ax < W; ax += 260) {
      // Deep arched recess
      const archG = ctx.createLinearGradient(ax + 130, 120, ax + 130, H - 140);
      archG.addColorStop(0, '#102830');
      archG.addColorStop(1, '#071216');
      ctx.fillStyle = archG;
      ctx.beginPath();
      ctx.arc(ax + 130, H - 240, 118, Math.PI, 0);
      ctx.lineTo(ax + 248, H);
      ctx.lineTo(ax + 12, H);
      ctx.closePath();
      ctx.fill();

      // Subtle concrete arch rib border
      ctx.strokeStyle = 'rgba(130,220,210,0.16)';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(ax + 130, H - 240, 118, Math.PI, 0);
      ctx.stroke();

      // Tiled station band inside arch
      ctx.fillStyle = 'rgba(255,255,255,0.04)';
      for (let ty = 340; ty < H - 160; ty += 36) {
        ctx.fillRect(ax + 28, ty, 204, 2);
      }
      // Illuminated transit sign plaque
      ctx.fillStyle = '#122b33';
      roundRect(ctx, ax + 78, 250, 104, 22, 4);
      ctx.fill();
      ctx.fillStyle = '#a3e635';
      ctx.fillRect(ax + 86, 258, 88, 6);
    }
    // Horizontal cable pipes
    ctx.fillStyle = '#17323a';
    ctx.fillRect(0, 152, W, 8);
    ctx.fillRect(0, 168, W, 5);
  } else {
    for (const b of decor.far) {
      const bx = b.x + 120;
      const by = H - b.h - 30;
      const bGrad = ctx.createLinearGradient(bx, by, bx, H);
      bGrad.addColorStop(0, shiftHex(pal.farColor, 18));
      bGrad.addColorStop(1, pal.farColor);
      ctx.fillStyle = bGrad;
      ctx.fillRect(bx, by, b.w, b.h + 120);

      // Architectural top bevel
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(bx, by, b.w, 3);

      if (pal.style === 'foundry') {
        // Tall tapered factory smokestacks + warm rim glow
        if (rnd() > 0.45) {
          const sx = bx + b.w * 0.25;
          ctx.fillStyle = '#1b1111';
          ctx.beginPath();
          ctx.moveTo(sx, by);
          ctx.lineTo(sx + 6, by - 125);
          ctx.lineTo(sx + 24, by - 125);
          ctx.lineTo(sx + 30, by);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = 'rgba(255,140,40,0.45)';
          ctx.fillRect(sx + 4, by - 128, 22, 5);
          // Soft smoke plume
          const sm = ctx.createRadialGradient(sx + 24, by - 155, 6, sx + 55, by - 195, 90);
          sm.addColorStop(0, 'rgba(60,38,32,0.45)');
          sm.addColorStop(1, 'rgba(60,38,32,0)');
          ctx.fillStyle = sm;
          ctx.fillRect(sx - 50, by - 270, 210, 160);
        }
      } else if (pal.style === 'citadel') {
        // Diagonal suspension cables, jagged ridge silhouettes & lattice watchtowers
        if (rnd() > 0.48) {
          ctx.strokeStyle = 'rgba(250,204,21,0.16)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(bx + b.w * 0.5, by);
          ctx.lineTo(bx + b.w * 0.5, by - 145);
          ctx.moveTo(bx, by);
          ctx.lineTo(bx + b.w * 0.5, by - 145);
          ctx.lineTo(bx + b.w, by);
          ctx.stroke();
        }
      } else if (pal.style === 'harbor') {
        // Giant harbor gantry cranes on the horizon
        if (rnd() > 0.55) {
          ctx.strokeStyle = '#182e46';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(bx + 12, by);
          ctx.lineTo(bx + 30, by - 170);
          ctx.lineTo(bx + 54, by);
          ctx.moveTo(bx - 30, by - 140);
          ctx.lineTo(bx + 135, by - 140);
          ctx.stroke();
          ctx.fillStyle = '#38e4ff';
          ctx.fillRect(bx + 28, by - 174, 6, 6);
        }
      }

      // Staggered lit window matrix
      ctx.fillStyle = pal.windowColor;
      for (let wy = by + 22; wy < H - 100; wy += 22) {
        for (let wx = bx + 10; wx < bx + b.w - 14; wx += 16) {
          if (rnd() > 0.54) {
            ctx.globalAlpha = pal.style === 'foundry' ? 0.18 + rnd() * 0.18 : 0.14 + rnd() * 0.28;
            ctx.fillRect(wx, wy, 7, 10);
          }
        }
      }
      ctx.globalAlpha = 1;
    }
  }

  // Dramatic diagonal volumetric light shafts (scales smoothly to wide maps like KALE)
  const shaftCount = Math.max(4, Math.ceil(W / 440));
  for (let i = 0; i < shaftCount; i++) {
    const sx = 170 + i * 440;
    const g = ctx.createLinearGradient(sx, 0, sx + 220, H);
    g.addColorStop(0, pal.shaftColor);
    g.addColorStop(0.75, pal.shaftColor.replace(/0\.\d+\)/, '0.03)'));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx + 150, 0);
    ctx.lineTo(sx + 440, H);
    ctx.lineTo(sx + 160, H);
    ctx.closePath();
    ctx.fill();
  }

  registerCanvas(scene, TEXTURE_KEYS.mapBgFar(idx), cv);
}

function buildMapBgMid(scene: Phaser.Scene, idx: number, map: MapDef, pal: MapVisualPalette): void {
  const mapW = map.w || WW;
  const mapH = map.h || WH;
  const W = mapW + 240;
  const H = mapH + 240;
  const [cv, ctx] = makeCanvas(W, H);
  const decor = DECOR[idx] ?? DECOR[0]!;
  const rnd = seededRand(idx * 6151 + 43);

  for (const b of decor.mid) {
    const bx = b.x + 120;
    const by = H - b.h + 10;
    const mGrad = ctx.createLinearGradient(bx, by, bx, H);
    mGrad.addColorStop(0, shiftHex(pal.midColor, 20));
    mGrad.addColorStop(1, pal.midColor);
    ctx.fillStyle = mGrad;
    ctx.fillRect(bx, by, b.w, b.h + 100);
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, by, b.w, b.h + 100);

    // Theme-specific landmarks
    if (pal.style === 'harbor') {
      // Stacked dock floodlight poles & distant shipping container blocks
      if (rnd() > 0.52) {
        const px = bx + b.w * 0.5;
        ctx.strokeStyle = '#253952';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(px, by + 60);
        ctx.lineTo(px, by - 125);
        ctx.stroke();
        const lg = ctx.createRadialGradient(px, by - 125, 4, px, by - 125, 68);
        lg.addColorStop(0, 'rgba(56,228,255,0.45)');
        lg.addColorStop(1, 'rgba(56,228,255,0)');
        ctx.fillStyle = lg;
        ctx.fillRect(px - 70, by - 195, 140, 140);
        ctx.fillStyle = '#e0faff';
        ctx.fillRect(px - 16, by - 130, 32, 8);
      }
      // Subtle corrugated cargo box backdrop
      if (rnd() > 0.45) {
        const cols = ['#4a1f1c', '#183f44', '#4d3b17'];
        ctx.fillStyle = cols[Math.floor(rnd() * cols.length)] ?? '#183f44';
        ctx.globalAlpha = 0.65;
        ctx.fillRect(bx + 10, by - 26, Math.min(110, b.w - 20), 26);
        ctx.globalAlpha = 1;
      }
    } else if (pal.style === 'foundry') {
      // Steel cross-truss gantry superstructure + molten grate glows
      ctx.fillStyle = '#241715';
      ctx.fillRect(bx + 10, by - 52, b.w - 20, 52);
      ctx.strokeStyle = 'rgba(255,155,48,0.28)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(bx + 10, by - 52);
      ctx.lineTo(bx + b.w - 10, by);
      ctx.moveTo(bx + b.w - 10, by - 52);
      ctx.lineTo(bx + 10, by);
      ctx.stroke();
      const fg = ctx.createRadialGradient(bx + b.w * 0.5, by + 40, 6, bx + b.w * 0.5, by + 40, 72);
      fg.addColorStop(0, 'rgba(255,120,24,0.28)');
      fg.addColorStop(1, 'rgba(255,120,24,0)');
      ctx.fillStyle = fg;
      ctx.fillRect(bx - 16, by - 24, b.w + 32, 130);
    } else if (pal.style === 'citadel') {
      // Fortress searchlight watchtower beacon
      const tx = bx + b.w * 0.5;
      ctx.strokeStyle = 'rgba(250,204,21,0.26)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(bx + b.w * 0.2, by);
      ctx.lineTo(tx, by - 135);
      ctx.lineTo(bx + b.w * 0.8, by);
      ctx.stroke();
      const sg = ctx.createRadialGradient(tx, by - 136, 4, tx, by - 136, 54);
      sg.addColorStop(0, 'rgba(253,224,71,0.45)');
      sg.addColorStop(1, 'rgba(253,224,71,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(tx - 55, by - 190, 110, 110);
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(tx, by - 136, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    if (b.lit && pal.style !== 'metro') {
      ctx.fillStyle = pal.windowColor;
      for (let wy = by + 18; wy < H - 40; wy += 28) {
        for (let wx = bx + 14; wx < bx + b.w - 20; wx += 22) {
          if (rnd() > 0.48) {
            ctx.globalAlpha = 0.16 + rnd() * 0.2;
            ctx.fillRect(wx, wy, 10, 12);
          }
        }
      }
      ctx.globalAlpha = 1;
    }
  }

  // Overhead fixtures & light cones for Metro / Foundry
  if (pal.style === 'metro') {
    for (let lx = 190; lx < W - 120; lx += 340) {
      const cone = ctx.createLinearGradient(lx, 120, lx, 520);
      cone.addColorStop(0, 'rgba(190,245,180,0.22)');
      cone.addColorStop(1, 'rgba(190,245,180,0)');
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(lx - 42, 120);
      ctx.lineTo(lx + 42, 120);
      ctx.lineTo(lx + 150, 520);
      ctx.lineTo(lx - 150, 520);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ecfccb';
      roundRect(ctx, lx - 38, 114, 76, 8, 3);
      ctx.fill();
    }
  } else if (pal.style === 'foundry') {
    for (let lx = 260; lx < W - 140; lx += 380) {
      ctx.strokeStyle = '#332422';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(lx, 0);
      ctx.lineTo(lx, 130);
      ctx.stroke();
      const cone = ctx.createLinearGradient(lx, 130, lx, 540);
      cone.addColorStop(0, 'rgba(255,175,65,0.2)');
      cone.addColorStop(1, 'rgba(255,175,65,0)');
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(lx - 26, 132);
      ctx.lineTo(lx + 26, 132);
      ctx.lineTo(lx + 170, 540);
      ctx.lineTo(lx - 170, 540);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#241a18';
      ctx.beginPath();
      ctx.moveTo(lx - 24, 136);
      ctx.lineTo(lx + 24, 136);
      ctx.lineTo(lx + 10, 120);
      ctx.lineTo(lx - 10, 120);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(lx - 12, 134, 24, 4);
    }
  }

  registerCanvas(scene, TEXTURE_KEYS.mapBgMid(idx), cv);
}

function buildMapTiles(scene: Phaser.Scene, idx: number, map: MapDef, pal: MapVisualPalette): void {
  const mapW = map.w || WW;
  const mapH = map.h || WH;
  const [cv, ctx] = makeCanvas(mapW, mapH);
  const rnd = seededRand(idx * 8887 + 55);

  // Subtle arena boundary frame
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, mapW - 3, mapH - 3);

  const drawSolid = (t: TileDef, ti: number) => {
    // Grounded drop shadow
    ctx.fillStyle = 'rgba(0,0,0,0.52)';
    ctx.fillRect(t.x + 5, t.y + 9, t.w, t.h);

    // Harbor shipping container realistic corrugated paint for elevated solid blocks
    if (pal.style === 'harbor' && t.w < mapW * 0.5) {
      const containerColors = [
        ['#993026', '#691c15', '#3d100d'],
        ['#1e6a70', '#12464a', '#092427'],
        ['#b07d22', '#7a5412', '#422c09'],
      ];
      const cc = containerColors[ti % containerColors.length]!;
      const cg = ctx.createLinearGradient(t.x, t.y, t.x, t.y + t.h);
      cg.addColorStop(0, cc[0]!);
      cg.addColorStop(0.55, cc[1]!);
      cg.addColorStop(1, cc[2]!);
      ctx.fillStyle = cg;
      ctx.fillRect(t.x, t.y, t.w, t.h);
      // Corrugated steel vertical ribs
      for (let rx = t.x + 10; rx < t.x + t.w - 8; rx += 14) {
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.fillRect(rx, t.y + 8, 5, t.h - 14);
        ctx.fillStyle = 'rgba(255,255,255,0.1)';
        ctx.fillRect(rx + 5, t.y + 8, 2, t.h - 14);
      }
      ctx.strokeStyle = 'rgba(0,0,0,0.72)';
      ctx.lineWidth = 3;
      ctx.strokeRect(t.x + 1.5, t.y + 1.5, t.w - 3, t.h - 3);
      ctx.fillStyle = pal.slabTrim;
      ctx.fillRect(t.x, t.y, t.w, 4.5);
      return;
    }

    // Metro stainless-steel parked subway car cover in center
    if (pal.style === 'metro' && t.w >= 400 && t.w < mapW * 0.6) {
      const tg = ctx.createLinearGradient(t.x, t.y, t.x, t.y + t.h);
      tg.addColorStop(0, '#9aa8b2');
      tg.addColorStop(0.28, '#5f6f79');
      tg.addColorStop(0.75, '#313d44');
      tg.addColorStop(1, '#151c20');
      ctx.fillStyle = tg;
      roundRect(ctx, t.x, t.y, t.w, t.h, 8);
      ctx.fill();
      // Accent transit stripe
      ctx.fillStyle = '#a3e635';
      ctx.fillRect(t.x + 6, t.y + t.h * 0.62, t.w - 12, 8);
      // Illuminated subway car windows
      for (let wx = t.x + 28; wx < t.x + t.w - 58; wx += 74) {
        ctx.fillStyle = '#0e1b22';
        roundRect(ctx, wx, t.y + 22, 52, 42, 6);
        ctx.fill();
        ctx.fillStyle = 'rgba(180,245,220,0.28)';
        roundRect(ctx, wx + 4, t.y + 26, 44, 34, 4);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.fillRect(wx + 8, t.y + 28, 14, 6);
      }
      ctx.strokeStyle = 'rgba(0,0,0,0.75)';
      ctx.lineWidth = 3;
      roundRect(ctx, t.x + 1.5, t.y + 1.5, t.w - 3, t.h - 3, 8);
      ctx.stroke();
      ctx.fillStyle = '#eab308';
      ctx.fillRect(t.x + 4, t.y, t.w - 8, 4.5);
      return;
    }

    // Rich metallic / concrete slab gradient
    const bg = ctx.createLinearGradient(t.x, t.y, t.x, t.y + t.h);
    bg.addColorStop(0, pal.slabTop);
    bg.addColorStop(0.14, pal.slabMid);
    bg.addColorStop(0.85, pal.slabBot);
    bg.addColorStop(1, '#07090e');
    ctx.fillStyle = bg;
    ctx.fillRect(t.x, t.y, t.w, t.h);

    // Realistic surface weathering grain
    paintSurfaceGrain(ctx, t.x, t.y + 10, t.w, t.h - 12, rnd, 0.0028);

    // Vertical concrete expansion seams & bolt plates
    for (let px = t.x + 80; px < t.x + t.w - 16; px += 80) {
      ctx.strokeStyle = 'rgba(0,0,0,0.38)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px, t.y + 10);
      ctx.lineTo(px, t.y + t.h);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.07)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px + 2, t.y + 10);
      ctx.lineTo(px + 2, t.y + t.h);
      ctx.stroke();
    }

    // Diagonal hazard stripe strip along upper face
    if (pal.style === 'foundry' || pal.style === 'metro' || pal.style === 'citadel') {
      ctx.save();
      ctx.beginPath();
      ctx.rect(t.x, t.y + 5, t.w, 10);
      ctx.clip();
      ctx.fillStyle = '#11161f';
      ctx.fillRect(t.x, t.y + 5, t.w, 10);
      ctx.fillStyle = pal.slabTrim;
      ctx.globalAlpha = pal.style === 'metro' ? 0.62 : 0.78;
      for (let hx = t.x - 16; hx < t.x + t.w + 16; hx += 24) {
        ctx.beginPath();
        ctx.moveTo(hx, t.y + 15);
        ctx.lineTo(hx + 10, t.y + 15);
        ctx.lineTo(hx + 17, t.y + 5);
        ctx.lineTo(hx + 7, t.y + 5);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    } else {
      // Wet asphalt pier puddle reflection shimmer on Harbor floor
      const ledge = ctx.createLinearGradient(t.x, t.y + 4, t.x, t.y + 18);
      ledge.addColorStop(0, 'rgba(34,224,255,0.3)');
      ledge.addColorStop(1, 'rgba(34,224,255,0)');
      ctx.fillStyle = ledge;
      ctx.fillRect(t.x, t.y + 4, t.w, 14);
    }

    // Crisp luminous walkable edge
    ctx.fillStyle = pal.slabTrim;
    ctx.fillRect(t.x, t.y, t.w, 4.5);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillRect(t.x, t.y, t.w, 1.5);

    // Structural rivets along steel trim
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    for (let rx = t.x + 18; rx < t.x + t.w - 12; rx += 40) {
      ctx.beginPath();
      ctx.arc(rx, t.y + 24, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath();
      ctx.arc(rx + 1, t.y + 25.2, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
    }

    // Deep bevel outline
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    ctx.lineWidth = 2.4;
    ctx.strokeRect(t.x + 1, t.y + 1, t.w - 2, t.h - 2);
  };

  const drawOneWay = (t: TileDef) => {
    // Support shadow
    ctx.fillStyle = 'rgba(0,0,0,0.44)';
    ctx.fillRect(t.x + 2, t.y + 6, t.w, t.h + 4);

    // Brushed steel girder body
    const g = ctx.createLinearGradient(t.x, t.y, t.x, t.y + t.h);
    g.addColorStop(0, pal.oneWayTop);
    g.addColorStop(1, pal.oneWayBody);
    ctx.fillStyle = g;
    roundRect(ctx, t.x, t.y, t.w, t.h, 3);
    ctx.fill();

    // Diagonal truss struts inside girder
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    for (let sx = t.x + 4; sx < t.x + t.w - 16; sx += 20) {
      ctx.moveTo(sx, t.y + t.h - 2);
      ctx.lineTo(sx + 10, t.y + 5);
      ctx.lineTo(sx + 20, t.y + t.h - 2);
    }
    ctx.stroke();

    // Subtle downward hanging brackets under walkway ends
    ctx.fillStyle = 'rgba(12,16,24,0.85)';
    ctx.fillRect(t.x + 10, t.y + t.h, 6, 9);
    ctx.fillRect(t.x + t.w - 16, t.y + t.h, 6, 9);

    // Glowing distinct walkable top lip
    ctx.fillStyle = pal.glowHex;
    roundRect(ctx, t.x, t.y, t.w, 4.2, 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.fillRect(t.x + 3, t.y + 0.5, t.w - 6, 1.5);

    ctx.strokeStyle = 'rgba(0,0,0,0.68)';
    ctx.lineWidth = 1.8;
    roundRect(ctx, t.x, t.y, t.w, t.h, 3);
    ctx.stroke();
  };

  map.tiles.forEach((t, ti) => {
    if (t.solid) drawSolid(t, ti);
    else drawOneWay(t);
  });

  registerCanvas(scene, TEXTURE_KEYS.mapTiles(idx), cv);
}

function buildMapPit(scene: Phaser.Scene, idx: number, map: MapDef, pal: MapVisualPalette): void {
  const mapW = map.w || WW;
  const [cv, ctx] = makeCanvas(mapW, 220);
  const g = ctx.createLinearGradient(0, 0, 0, 220);
  g.addColorStop(0, pal.pitColorTop);
  g.addColorStop(1, pal.pitColorBot);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, mapW, 220);
  registerCanvas(scene, TEXTURE_KEYS.mapPit(idx), cv);
}

/**
 * Generates shared core FX/weapon textures once (tiny memory footprint).
 */
export function buildCorePhaserTextures(scene: Phaser.Scene): void {
  buildCoreFxTextures(scene);
  for (const w of WKEYS) {
    if (!scene.textures.exists(TEXTURE_KEYS.weapon(w))) {
      buildWeaponTexture(scene, w);
    }
  }
}

/**
 * Lazily builds ONLY the active map's textures (75% less GPU memory, instant startup!).
 */
export function ensureMapTextures(scene: Phaser.Scene, mapIdx: number): void {
  const idx = Math.abs(mapIdx) % MAPS.length;
  const map = MAPS[idx] ?? MAPS[0]!;
  const pal = MAP_PALETTES[idx] ?? MAP_PALETTES[0]!;
  if (!scene.textures.exists(TEXTURE_KEYS.mapSky(idx))) {
    buildMapSky(scene, idx, pal);
  }
  if (!scene.textures.exists(TEXTURE_KEYS.mapBgFar(idx))) {
    buildMapBgFar(scene, idx, map, pal);
  }
  if (!scene.textures.exists(TEXTURE_KEYS.mapBgMid(idx))) {
    buildMapBgMid(scene, idx, map, pal);
  }
  if (!scene.textures.exists(TEXTURE_KEYS.mapTiles(idx))) {
    buildMapTiles(scene, idx, map, pal);
  }
  if (map.pit && !scene.textures.exists(TEXTURE_KEYS.mapPit(idx))) {
    buildMapPit(scene, idx, map, pal);
  }
}

export function getMapPalette(idx: number): MapVisualPalette {
  return MAP_PALETTES[Math.abs(idx) % MAP_PALETTES.length] ?? MAP_PALETTES[0]!;
}
