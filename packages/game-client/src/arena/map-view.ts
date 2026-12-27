import Phaser from 'phaser';
import { ensureMapTextures, getMapPalette, TEXTURE_KEYS } from '../phaser-textures';

export interface ArenaMapVisuals {
  bgSkyImg: Phaser.GameObjects.Image | null;
  bgFar: Phaser.GameObjects.Image | null;
  bgMid: Phaser.GameObjects.Image | null;
  tileImg: Phaser.GameObjects.Image | null;
  ambientEmitter: Phaser.GameObjects.Particles.ParticleEmitter | null;
}

export function createEmptyMapVisuals(): ArenaMapVisuals {
  return {
    bgSkyImg: null,
    bgFar: null,
    bgMid: null,
    tileImg: null,
    ambientEmitter: null,
  };
}

export function destroyMapVisuals(visuals: ArenaMapVisuals): void {
  visuals.bgSkyImg?.destroy();
  visuals.bgSkyImg = null;
  visuals.bgFar?.destroy();
  visuals.bgFar = null;
  visuals.bgMid?.destroy();
  visuals.bgMid = null;
  visuals.tileImg?.destroy();
  visuals.tileImg = null;
  visuals.ambientEmitter?.destroy();
  visuals.ambientEmitter = null;
}

/**
 * Loads ONLY the active map's artwork (parallax sky/far/mid, static platform tiles,
 * and biome-matched weather emitter) to minimize GPU VRAM on mobile devices.
 */
export function buildMapVisuals(params: {
  scene: Phaser.Scene;
  worldLayer: Phaser.GameObjects.Layer;
  prev: ArenaMapVisuals;
  mapIdx: number;
  mapW: number;
  mapH: number;
  viewW: number;
  viewH: number;
  lowFx: boolean;
}): ArenaMapVisuals {
  const { scene, worldLayer, prev, mapIdx, mapW, mapH, viewW, viewH, lowFx } = params;

  ensureMapTextures(scene, mapIdx);
  const pal = getMapPalette(mapIdx);

  destroyMapVisuals(prev);

  const bgSkyImg = scene.add
    .image(viewW / 2, viewH / 2, TEXTURE_KEYS.mapSky(mapIdx))
    .setScrollFactor(0)
    .setDepth(0);

  const bgFar = scene.add
    .image(mapW / 2, mapH / 2, TEXTURE_KEYS.mapBgFar(mapIdx))
    .setScale(1.12)
    .setDepth(2);

  const bgMid = scene.add
    .image(mapW / 2, mapH / 2, TEXTURE_KEYS.mapBgMid(mapIdx))
    .setScale(1.06)
    .setDepth(4);

  const tileImg = scene.add.image(mapW / 2, mapH / 2, TEXTURE_KEYS.mapTiles(mapIdx)).setDepth(10);
  worldLayer.add(tileImg);

  let ambientEmitter: Phaser.GameObjects.Particles.ParticleEmitter;
  if (pal.style === 'harbor' || pal.style === 'citadel') {
    const storm = pal.style === 'citadel';
    ambientEmitter = scene.add.particles(0, 0, TEXTURE_KEYS.rainDrop, {
      emitZone: {
        type: 'random',
        source: new Phaser.Geom.Rectangle(-160, -80, mapW + 420, 60),
      },
      frequency: lowFx ? 55 : storm ? 16 : 24,
      lifespan: { min: 1100, max: 1650 },
      speedX: storm ? { min: -250, max: -180 } : { min: -140, max: -90 },
      speedY: storm ? { min: 860, max: 1120 } : { min: 720, max: 940 },
      scaleX: storm ? 1.1 : 0.9,
      scaleY: storm ? 1.25 : 1.0,
      rotate: storm ? 14 : 8,
      alpha: { start: storm ? 0.42 : 0.32, end: 0.08 },
      tint: storm ? 0xcfe8ff : 0xa5f3fc,
      maxAliveParticles: lowFx ? 40 : storm ? 160 : 120,
    });
    ambientEmitter.setDepth(42);
  } else if (pal.style === 'foundry') {
    ambientEmitter = scene.add.particles(0, 0, TEXTURE_KEYS.dot, {
      emitZone: {
        type: 'random',
        source: new Phaser.Geom.Rectangle(0, 0, mapW, mapH),
      },
      frequency: lowFx ? 110 : 52,
      lifespan: { min: 2400, max: 4600 },
      speedY: { min: -64, max: -22 },
      speedX: { min: -22, max: 28 },
      scale: { start: 0.28, end: 0.05 },
      alpha: { start: 0.65, end: 0 },
      tint: pal.ambientTint,
      blendMode: Phaser.BlendModes.ADD,
      maxAliveParticles: lowFx ? 28 : 64,
    });
    ambientEmitter.setDepth(14);
  } else {
    ambientEmitter = scene.add.particles(0, 0, TEXTURE_KEYS.dot, {
      emitZone: {
        type: 'random',
        source: new Phaser.Geom.Rectangle(0, 0, mapW, mapH),
      },
      frequency: lowFx ? 160 : 88,
      lifespan: { min: 3200, max: 5400 },
      speedY: { min: -14, max: 12 },
      speedX: { min: -18, max: 18 },
      scale: { start: 0.2, end: 0.04 },
      alpha: { start: 0.36, end: 0 },
      tint: pal.ambientTint,
      blendMode: Phaser.BlendModes.ADD,
      maxAliveParticles: lowFx ? 20 : 42,
    });
    ambientEmitter.setDepth(14);
  }

  return { bgSkyImg, bgFar, bgMid, tileImg, ambientEmitter };
}
