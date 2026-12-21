import { Rectangle, Texture } from 'pixi.js';
import {
  BARREL_HP,
  DECOR,
  MAPS,
  WEAPONS,
  WH,
  WW,
  type MapDef,
  type WeaponKey,
} from '@drop-or-die/game-core';

export interface ParticleAtlas {
  readonly baseTexture: Texture;
  readonly spark: Texture;
  readonly smoke: Texture;
  readonly ring: Texture;
  readonly glow: Texture;
  readonly flash: Texture;
  readonly shell: Texture;
  readonly dust: Texture;
  readonly dot: Texture;
}

export interface CoreTextureSet {
  readonly particles: ParticleAtlas;
  readonly weapons: Readonly<Record<WeaponKey, Texture>>;
  readonly barrel: Texture;
  readonly barrelGlow: Texture;
  readonly healthPack: Texture;
  readonly glowDisc: Texture;
  readonly shadowEllipse: Texture;
  readonly vignette: Texture;
  readonly hurtVignette: Texture;
  readonly crosshair: Texture;
  readonly pixel: Texture;
  destroy(): void;
}

export interface MapTextureCache {
  readonly mapIdx: number;
  readonly sky: Texture;
  readonly far: Texture;
  readonly mid: Texture;
  readonly shafts: Texture;
  readonly tiles: Texture;
  readonly pitGlow: Texture | null;
  destroy(): void;
}

function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(width));
  c.height = Math.max(1, Math.round(height));
  return c;
}

function buildParticleAtlas(): ParticleAtlas {
  // Tek doku atlası (512x256, 4x2 = 128x128 hücre): tüm parçacıklar tek draw-call'da toplu çizilir.
  const cell = 128;
  const cv = makeCanvas(cell * 4, cell * 2);
  const ctx = cv.getContext('2d')!;
  ctx.clearRect(0, 0, cv.width, cv.height);

  // [0,0] spark (uzatılmış parlak kıvılcım)
  {
    const cx = cell * 0.5;
    const cy = cell * 0.5;
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, 52);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.85)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1.1, 0.42);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // [1,0] smoke (yumuşak bulutsu duman)
  {
    const cx = cell * 1.5;
    const cy = cell * 0.5;
    const blobs: readonly [number, number, number, number][] = [
      [0, 0, 42, 0.5],
      [-18, -10, 28, 0.35],
      [18, 6, 30, 0.35],
      [4, -18, 26, 0.28],
      [-8, 18, 24, 0.28],
    ];
    for (const [ox, oy, r, a] of blobs) {
      const g = ctx.createRadialGradient(cx + ox, cy + oy, 2, cx + ox, cy + oy, r);
      g.addColorStop(0, `rgba(255,255,255,${a})`);
      g.addColorStop(0.6, `rgba(255,255,255,${a * 0.45})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx + ox, cy + oy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // [2,0] ring (şok dalgası halkası)
  {
    const cx = cell * 2.5;
    const cy = cell * 0.5;
    const g = ctx.createRadialGradient(cx, cy, 34, cx, cy, 60);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.75, 'rgba(255,255,255,0.8)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, 60, 0, Math.PI * 2);
    ctx.fill();
  }

  // [3,0] glow (yumuşak ışık topu)
  {
    const cx = cell * 3.5;
    const cy = cell * 0.5;
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, 58);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.3, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, 58, 0, Math.PI * 2);
    ctx.fill();
  }

  // [0,1] flash (4 köşeli namlu/patlama parlaması)
  {
    const cx = cell * 0.5;
    const cy = cell * 1.5;
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, 52);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.4, 'rgba(255,255,255,0.65)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, 52, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 58);
    ctx.lineTo(cx + 10, cy - 10);
    ctx.lineTo(cx + 58, cy);
    ctx.lineTo(cx + 10, cy + 10);
    ctx.lineTo(cx, cy + 58);
    ctx.lineTo(cx - 10, cy + 10);
    ctx.lineTo(cx - 58, cy);
    ctx.lineTo(cx - 10, cy - 10);
    ctx.closePath();
    ctx.fill();
  }

  // [1,1] shell (pirinç kovan)
  {
    const cx = cell * 1.5;
    const cy = cell * 1.5;
    ctx.fillStyle = '#e5b84b';
    ctx.fillRect(cx - 26, cy - 10, 52, 20);
    ctx.fillStyle = '#fff0b3';
    ctx.fillRect(cx - 22, cy - 8, 44, 6);
    ctx.fillStyle = '#996b1f';
    ctx.fillRect(cx - 26, cy + 4, 52, 6);
  }

  // [2,1] dust (koşu/iniş/takla toz bulutu)
  {
    const cx = cell * 2.5;
    const cy = cell * 1.5;
    const g = ctx.createRadialGradient(cx, cy, 6, cx, cy, 52);
    g.addColorStop(0, 'rgba(255,255,255,0.65)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.32)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, 52, 0, Math.PI * 2);
    ctx.fill();
  }

  // [3,1] dot (net beyaz daire — mermi çekirdeği/nokta parçacık)
  {
    const cx = cell * 3.5;
    const cy = cell * 1.5;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cy, 40, 0, Math.PI * 2);
    ctx.fill();
  }

  const baseTexture = Texture.from(cv);
  const sub = (col: number, row: number): Texture =>
    new Texture({
      source: baseTexture.source,
      frame: new Rectangle(col * cell, row * cell, cell, cell),
    });

  return {
    baseTexture,
    spark: sub(0, 0),
    smoke: sub(1, 0),
    ring: sub(2, 0),
    glow: sub(3, 0),
    flash: sub(0, 1),
    shell: sub(1, 1),
    dust: sub(2, 1),
    dot: sub(3, 1),
  };
}

function buildWeaponTexture(key: WeaponKey): Texture {
  const accent = WEAPONS[key].c;
  const cv = makeCanvas(96, 40);
  const ctx = cv.getContext('2d')!;
  ctx.translate(16, 20);
  ctx.scale(2, 2);

  // Koyu dış kontur (küçük ekranda net okunabilirlik)
  ctx.fillStyle = '#0a0e16';
  if (key === 'pistol') {
    ctx.fillRect(-1, -4, 17, 7);
    ctx.fillRect(1, 1, 7, 9);
    ctx.fillStyle = '#475569';
    ctx.fillRect(0, -3, 15, 5);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(2, 1, 5, 8);
    ctx.fillStyle = accent;
    ctx.fillRect(10, -3, 5, 2.2);
  } else if (key === 'uzi') {
    ctx.fillRect(-6, -5, 26, 9);
    ctx.fillRect(3, 2, 7, 11);
    ctx.fillStyle = '#334155';
    ctx.fillRect(-5, -3, 6, 5);
    ctx.fillStyle = '#475569';
    ctx.fillRect(0, -4, 19, 7);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(4, 2, 5, 10);
    ctx.fillStyle = accent;
    ctx.fillRect(14, -4, 5, 2.5);
    ctx.fillRect(1, -2, 8, 1.5);
  } else if (key === 'shotgun') {
    ctx.fillRect(-7, -4, 36, 8);
    ctx.fillRect(5, 2, 12, 5);
    ctx.fillStyle = '#27303f';
    ctx.fillRect(-6, -2, 7, 6);
    ctx.fillStyle = '#475569';
    ctx.fillRect(0, -3, 28, 5);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(0, -3, 28, 1.8);
    ctx.fillStyle = accent;
    ctx.fillRect(8, 2, 8, 3);
  } else if (key === 'rifle') {
    ctx.fillRect(-8, -4, 41, 7);
    ctx.fillRect(7, 2, 7, 11);
    ctx.fillRect(9, -8, 11, 5);
    ctx.fillStyle = '#27303f';
    ctx.fillRect(-7, -3, 8, 6);
    ctx.fillStyle = '#475569';
    ctx.fillRect(0, -3, 32, 5);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(0, -3, 32, 1.6);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(8, 2, 5, 10);
    ctx.fillStyle = accent;
    ctx.fillRect(10, -7, 9, 3);
  } else if (key === 'sniper') {
    ctx.fillRect(-10, -4, 48, 6);
    ctx.fillRect(6, 2, 7, 10);
    ctx.fillRect(8, -9, 16, 6);
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(-9, -3, 10, 5);
    ctx.fillStyle = '#475569';
    ctx.fillRect(0, -3, 37, 4);
    ctx.fillStyle = accent;
    ctx.fillRect(9, -8, 14, 3);
    ctx.fillRect(35, -2.5, 4, 3);
  } else if (key === 'grenade') {
    ctx.fillStyle = '#0a0e16';
    ctx.beginPath();
    ctx.arc(8, 1, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(8, 1, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.fillRect(1, 0, 14, 3);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(6, -9, 5, 4);
    ctx.fillStyle = '#ff5a3c';
    ctx.fillRect(11, -8, 3, 2.5);
  } else if (key === 'axe') {
    ctx.fillStyle = '#0a0e16';
    ctx.fillRect(-4, -2, 30, 5);
    ctx.fillStyle = '#7c4a2d';
    ctx.fillRect(-3, -1, 28, 3);
    ctx.fillStyle = '#0a0e16';
    ctx.beginPath();
    ctx.moveTo(15, -11);
    ctx.lineTo(27, -7);
    ctx.lineTo(27, 8);
    ctx.lineTo(15, 11);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.moveTo(16, -9);
    ctx.lineTo(25, -6);
    ctx.lineTo(25, 7);
    ctx.lineTo(16, 9);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.fillRect(23, -6, 2.5, 13);
  } else {
    ctx.fillRect(-5, -6, 38, 12);
    ctx.fillRect(5, 4, 8, 10);
    const g = ctx.createLinearGradient(0, -5, 0, 5);
    g.addColorStop(0, '#64748b');
    g.addColorStop(0.5, '#334155');
    g.addColorStop(1, '#1e293b');
    ctx.fillStyle = g;
    ctx.fillRect(-4, -5, 36, 10);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(6, 4, 6, 9);
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(31, -5.5);
    ctx.lineTo(39, 0);
    ctx.lineTo(31, 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(2, -5, 4, 10);
  }

  return Texture.from(cv);
}

function buildBarrelTextures(): { barrel: Texture; barrelGlow: Texture } {
  const cv = makeCanvas(40, 52);
  const ctx = cv.getContext('2d')!;
  const x = 5;
  const y = 4;
  const g = ctx.createLinearGradient(x, 0, x + 30, 0);
  g.addColorStop(0, '#691810');
  g.addColorStop(0.32, '#d84026');
  g.addColorStop(0.55, '#a82a18');
  g.addColorStop(1, '#4f120b');
  ctx.fillStyle = g;
  ctx.fillRect(x, y, 30, 44);
  ctx.strokeStyle = '#0c0809';
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, 30, 44);
  // Metalik çemberler ve tehlike şeritleri
  ctx.fillStyle = '#ffb020';
  ctx.fillRect(x, y + 11, 30, 5);
  ctx.fillRect(x, y + 28, 30, 5);
  ctx.fillStyle = '#2a1208';
  ctx.fillRect(x, y, 30, 4);
  ctx.fillRect(x, y + 40, 30, 4);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(x + 7, y + 4, 4, 36);

  const glowCv = makeCanvas(40, 52);
  const gctx = glowCv.getContext('2d')!;
  gctx.fillStyle = '#ff5a3c';
  gctx.fillRect(x, y, 30, 44);

  return {
    barrel: Texture.from(cv),
    barrelGlow: Texture.from(glowCv),
  };
}

function buildHealthPackTexture(): Texture {
  const cv = makeCanvas(36, 36);
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = '#0f1c12';
  ctx.fillRect(5, 6, 26, 24);
  ctx.strokeStyle = '#9dff3c';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(5, 6, 26, 24);
  ctx.fillStyle = '#9dff3c';
  ctx.fillRect(15, 11, 6, 14);
  ctx.fillRect(10, 15, 16, 6);
  return Texture.from(cv);
}

function buildRadialTexture(size: number, innerColor: string, outerColor: string): Texture {
  const cv = makeCanvas(size, size);
  const ctx = cv.getContext('2d')!;
  const r = size / 2;
  const g = ctx.createRadialGradient(r, r, r * 0.05, r, r, r);
  g.addColorStop(0, innerColor);
  g.addColorStop(1, outerColor);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return Texture.from(cv);
}

function buildShadowEllipse(): Texture {
  const cv = makeCanvas(48, 16);
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(24, 8, 20, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  return Texture.from(cv);
}

function buildVignette(colorRgba: string, innerStop: number): Texture {
  const cv = makeCanvas(512, 512);
  const ctx = cv.getContext('2d')!;
  const g = ctx.createRadialGradient(256, 256, 256 * innerStop, 256, 256, 362);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, colorRgba);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  return Texture.from(cv);
}

function buildCrosshairTexture(): Texture {
  const cv = makeCanvas(48, 48);
  const ctx = cv.getContext('2d')!;
  ctx.translate(24, 24);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(0, 0, 11, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-19, 0);
  ctx.lineTo(-7, 0);
  ctx.moveTo(7, 0);
  ctx.lineTo(19, 0);
  ctx.moveTo(0, -19);
  ctx.lineTo(0, -7);
  ctx.moveTo(0, 7);
  ctx.lineTo(0, 19);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(0, 0, 2, 0, Math.PI * 2);
  ctx.fill();
  return Texture.from(cv);
}

function buildPixelTexture(): Texture {
  const cv = makeCanvas(4, 4);
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 4, 4);
  return Texture.from(cv);
}

export function createCoreTextures(): CoreTextureSet {
  const particles = buildParticleAtlas();
  const weapons: Record<WeaponKey, Texture> = {
    pistol: buildWeaponTexture('pistol'),
    uzi: buildWeaponTexture('uzi'),
    shotgun: buildWeaponTexture('shotgun'),
    rifle: buildWeaponTexture('rifle'),
    rocket: buildWeaponTexture('rocket'),
    sniper: buildWeaponTexture('sniper'),
    grenade: buildWeaponTexture('grenade'),
    axe: buildWeaponTexture('axe'),
  };
  const { barrel, barrelGlow } = buildBarrelTextures();
  const healthPack = buildHealthPackTexture();
  const glowDisc = buildRadialTexture(128, 'rgba(255,255,255,0.9)', 'rgba(255,255,255,0)');
  const shadowEllipse = buildShadowEllipse();
  const vignette = buildVignette('rgba(2,4,8,0.72)', 0.42);
  const hurtVignette = buildVignette('rgba(255,28,28,0.85)', 0.34);
  const crosshair = buildCrosshairTexture();
  const pixel = buildPixelTexture();

  return {
    particles,
    weapons,
    barrel,
    barrelGlow,
    healthPack,
    glowDisc,
    shadowEllipse,
    vignette,
    hurtVignette,
    crosshair,
    pixel,
    destroy(): void {
      particles.baseTexture.destroy(true);
      Object.values(weapons).forEach((t) => t.destroy(true));
      barrel.destroy(true);
      barrelGlow.destroy(true);
      healthPack.destroy(true);
      glowDisc.destroy(true);
      shadowEllipse.destroy(true);
      vignette.destroy(true);
      hurtVignette.destroy(true);
      crosshair.destroy(true);
      pixel.destroy(true);
    },
  };
}

/**
 * Bir haritanın tüm statik katmanlarını (gökyüzü, uzak/orta paralaks şehir,
 * ışık hüzmeleri, tüm arena karoları) BİR KEZ çizip GPU dokusuna önbellekler.
 */
export function buildMapTextureCache(mapIdx: number): MapTextureCache {
  const safeIdx = Math.max(0, Math.min(MAPS.length - 1, Math.trunc(mapIdx)));
  const map: MapDef = MAPS[safeIdx] ?? MAPS[0]!;
  const th = map.theme;
  const decor = DECOR[safeIdx] ?? DECOR[0]!;

  // 1) Gökyüzü (tek seferlik gradient)
  const skyCv = makeCanvas(64, 512);
  const skyCtx = skyCv.getContext('2d')!;
  const skyGrad = skyCtx.createLinearGradient(0, 0, 0, 512);
  skyGrad.addColorStop(0, th.sky[0]);
  skyGrad.addColorStop(0.75, th.sky[1]);
  skyGrad.addColorStop(1, '#04060b');
  skyCtx.fillStyle = skyGrad;
  skyCtx.fillRect(0, 0, 64, 512);

  // Ufuk parlaması
  const horizGrad = skyCtx.createLinearGradient(0, 260, 0, 440);
  horizGrad.addColorStop(0, 'rgba(255,255,255,0)');
  horizGrad.addColorStop(0.5, th.fog);
  horizGrad.addColorStop(1, 'rgba(255,255,255,0)');
  skyCtx.fillStyle = horizGrad;
  skyCtx.fillRect(0, 260, 64, 180);

  // 2) Uzak paralaks binalar (2400x600)
  const farCv = makeCanvas(2400, 600);
  const farCtx = farCv.getContext('2d')!;
  farCtx.fillStyle = th.far;
  for (const b of decor.far) {
    farCtx.globalAlpha = 0.55;
    farCtx.fillRect(b.x + 250, 520 - b.h, b.w, b.h + 120);
  }
  farCtx.globalAlpha = 1;

  // 3) Orta paralaks binalar + pencere ışıkları (2400x600, tek seferlik!)
  const midCv = makeCanvas(2400, 600);
  const midCtx = midCv.getContext('2d')!;
  for (const b of decor.mid) {
    const bx = b.x + 250;
    const by = 520 - b.h;
    midCtx.fillStyle = th.mid;
    midCtx.globalAlpha = 0.9;
    midCtx.fillRect(bx, by, b.w, b.h + 120);
    // Çatı neon şeridi
    midCtx.fillStyle = th.accent;
    midCtx.globalAlpha = 0.22;
    midCtx.fillRect(bx, by, b.w, 3);
    if (b.lit) {
      midCtx.fillStyle = th.glow;
      for (let wy = by + 20; wy < 510; wy += 26) {
        for (let wx = bx + 10; wx < bx + b.w - 14; wx += 22) {
          if (((Math.floor(wx) + Math.floor(wy)) % 3) < 1.3) {
            midCtx.globalAlpha = 0.14;
            midCtx.fillRect(wx, wy, 7, 10);
          }
        }
      }
    }
  }
  midCtx.globalAlpha = 1;

  // 4) Işık hüzmeleri (tek seferlik, additive)
  const shaftCv = makeCanvas(1024, 512);
  const shaftCtx = shaftCv.getContext('2d')!;
  const shaftGrad = shaftCtx.createLinearGradient(0, 0, 512, 512);
  shaftGrad.addColorStop(0, th.glow);
  shaftGrad.addColorStop(1, 'rgba(0,0,0,0)');
  shaftCtx.globalAlpha = 0.12;
  shaftCtx.fillStyle = shaftGrad;
  shaftCtx.beginPath();
  shaftCtx.moveTo(120, 0);
  shaftCtx.lineTo(340, 0);
  shaftCtx.lineTo(640, 512);
  shaftCtx.lineTo(310, 512);
  shaftCtx.closePath();
  shaftCtx.fill();

  shaftCtx.beginPath();
  shaftCtx.moveTo(670, 0);
  shaftCtx.lineTo(800, 0);
  shaftCtx.lineTo(1000, 512);
  shaftCtx.lineTo(820, 512);
  shaftCtx.closePath();
  shaftCtx.fill();

  // 5) Tüm statik ve one-way harita karoları (1600x900 tek doku!)
  const tileCv = makeCanvas(WW, WH + 100);
  const ctx = tileCv.getContext('2d')!;

  // Arena iç sisi
  ctx.fillStyle = th.fog;
  ctx.fillRect(0, 0, WW, WH);

  for (const t of map.tiles) {
    if (t.solid) {
      const g = ctx.createLinearGradient(0, t.y, 0, t.y + t.h);
      g.addColorStop(0, '#323c4e');
      g.addColorStop(0.12, '#1c2433');
      g.addColorStop(1, '#0d121b');
      ctx.fillStyle = g;
      ctx.fillRect(t.x, t.y, t.w, t.h);

      // Panel çizgileri & endüstriyel doku
      ctx.strokeStyle = 'rgba(255,255,255,0.055)';
      ctx.lineWidth = 1;
      for (let x = t.x + 24; x < t.x + t.w; x += 48) {
        ctx.beginPath();
        ctx.moveTo(x, t.y + 6);
        ctx.lineTo(x, t.y + t.h);
        ctx.stroke();
      }
      for (let y = t.y + 26; y < t.y + t.h; y += 30) {
        ctx.beginPath();
        ctx.moveTo(t.x, y);
        ctx.lineTo(t.x + t.w, y);
        ctx.stroke();
      }

      // Neon üst kenar ve gölge
      ctx.fillStyle = th.accent;
      ctx.globalAlpha = 0.92;
      ctx.fillRect(t.x, t.y, t.w, 4);
      ctx.globalAlpha = 0.25;
      ctx.fillRect(t.x, t.y + 4, t.w, 5);
      ctx.globalAlpha = 1;

      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.lineWidth = 2;
      ctx.strokeRect(t.x + 1, t.y + 1, t.w - 2, t.h - 2);
    } else {
      // One-way platform (tehlike şeritli + destek ayaklı)
      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      ctx.fillRect(t.x + 10, t.y + t.h, 6, 12);
      ctx.fillRect(t.x + t.w - 16, t.y + t.h, 6, 12);

      ctx.fillStyle = '#151d29';
      ctx.fillRect(t.x, t.y + 4, t.w, t.h - 4);
      ctx.fillStyle = '#2d3748';
      ctx.fillRect(t.x, t.y, t.w, 5);

      ctx.save();
      ctx.beginPath();
      ctx.rect(t.x, t.y, t.w, 4);
      ctx.clip();
      for (let x = t.x - 14; x < t.x + t.w + 14; x += 18) {
        ctx.fillStyle = (Math.floor(x / 18) % 2) === 0 ? th.glow : '#0e141e';
        ctx.beginPath();
        ctx.moveTo(x, t.y);
        ctx.lineTo(x + 9, t.y);
        ctx.lineTo(x + 17, t.y + 4);
        ctx.lineTo(x + 8, t.y + 4);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // Arena sınırı
  ctx.strokeStyle = 'rgba(255,255,255,0.09)';
  ctx.lineWidth = 3;
  ctx.strokeRect(0, 0, WW, WH);

  // Pit tehlike parlaması (ÇATILAR)
  let pitGlow: Texture | null = null;
  if (map.pit) {
    const pitCv = makeCanvas(64, 220);
    const pctx = pitCv.getContext('2d')!;
    const pg = pctx.createLinearGradient(0, 0, 0, 220);
    pg.addColorStop(0, 'rgba(255,46,136,0)');
    pg.addColorStop(0.55, 'rgba(255,46,136,0.16)');
    pg.addColorStop(1, 'rgba(255,46,136,0.42)');
    pctx.fillStyle = pg;
    pctx.fillRect(0, 0, 64, 220);
    pitGlow = Texture.from(pitCv);
  }

  return {
    mapIdx: safeIdx,
    sky: Texture.from(skyCv),
    far: Texture.from(farCv),
    mid: Texture.from(midCv),
    shafts: Texture.from(shaftCv),
    tiles: Texture.from(tileCv),
    pitGlow,
    destroy(): void {
      this.sky.destroy(true);
      this.far.destroy(true);
      this.mid.destroy(true);
      this.shafts.destroy(true);
      this.tiles.destroy(true);
      this.pitGlow?.destroy(true);
    },
  };
}

export { BARREL_HP };
