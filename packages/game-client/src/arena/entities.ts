import Phaser from 'phaser';
import {
  AIM_Y,
  BARREL_HP,
  HIT_H,
  PH,
  PW,
  WEAPONS,
  clamp,
  type BarrelState,
  type BulletState,
  type PickupState,
  type PlayerState,
} from '@drop-or-die/game-core';
import { drawRocketLockWarning, hexToNum, lightenColor } from './fx';
import { TEXTURE_KEYS } from '../phaser-textures';

export interface BarrelNode {
  container: Phaser.GameObjects.Container;
  shadow: Phaser.GameObjects.Image;
  body: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image;
}

export interface PickupNode {
  container: Phaser.GameObjects.Container;
  glow: Phaser.GameObjects.Image;
  ring: Phaser.GameObjects.Image;
  icon: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
  lastLabelKey: string;
}

export interface RocketNode {
  sprite: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image;
  smokeAcc: number;
}

const scratchBarrelSeen = new Set<number>();
const scratchPickupSeen = new Set<number>();
const scratchLockedIds = new Set<string>();

export function renderBarrelsLayer(params: {
  scene: Phaser.Scene;
  barrelLayer: Phaser.GameObjects.Layer;
  barrelsMap: Map<number, BarrelNode>;
  barrels: readonly BarrelState[];
  clockT: number;
}): void {
  const { scene, barrelLayer, barrelsMap, barrels, clockT } = params;
  const seen = scratchBarrelSeen;
  seen.clear();

  for (const b of barrels) {
    if (!b.alive) continue;
    seen.add(b.id);
    let node = barrelsMap.get(b.id);
    if (!node) {
      const container = scene.add.container(b.x, b.y);
      const shadow = scene.add.image(0, 1, TEXTURE_KEYS.shadow).setScale(0.72, 0.55);
      const glow = scene.add
        .image(0, -22, TEXTURE_KEYS.glow)
        .setTint(0xff5a3c)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0.18)
        .setScale(0.65);
      const body = scene.add.image(0, -23, TEXTURE_KEYS.barrel).setScale(0.84);
      container.add([shadow, glow, body]);
      barrelLayer.add(container);
      node = { container, shadow, body, glow };
      barrelsMap.set(b.id, node);
    }
    node.container.setPosition(b.x, b.y);
    const low = b.hp < BARREL_HP * 0.55;
    node.body.setTexture(low ? TEXTURE_KEYS.barrelDanger : TEXTURE_KEYS.barrel);
    node.glow.setAlpha(low ? 0.36 + Math.sin(clockT * 16) * 0.2 : 0.14);
  }

  for (const [id, node] of barrelsMap.entries()) {
    if (!seen.has(id)) {
      node.container.destroy();
      barrelsMap.delete(id);
    }
  }
}

export function renderPickupsLayer(params: {
  scene: Phaser.Scene;
  pickupLayer: Phaser.GameObjects.Layer;
  pickupBadge: Phaser.GameObjects.Text | null;
  pickupsMap: Map<number, PickupNode>;
  pickups: readonly PickupState[];
  me: PlayerState | undefined;
  isTouchUi: boolean;
  textRes: number;
  clockT: number;
}): void {
  const { scene, pickupLayer, pickupBadge, pickupsMap, pickups, me, isTouchUi, textRes, clockT } =
    params;

  let nearestId = -1;
  let nearestLabel = '';
  let nearestX = 0;
  let nearestY = 0;
  let bestDist = 66;

  const seen = scratchPickupSeen;
  seen.clear();
  for (const k of pickups) {
    seen.add(k.id);
    const colHex = k.kind === 'health' ? 0x9dff3c : hexToNum(WEAPONS[k.w].c);
    const labelStr = k.kind === 'health' ? '+38 CAN' : WEAPONS[k.w].n;
    const labelKey = k.kind === 'health' ? 'health' : k.w;
    const labelColor =
      k.kind === 'health' ? '#bef264' : `#${lightenColor(colHex, 0.38).toString(16).padStart(6, '0')}`;

    let node = pickupsMap.get(k.id);
    if (!node) {
      const container = scene.add.container(k.x, k.y);
      const glow = scene.add
        .image(0, 0, TEXTURE_KEYS.glow)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setScale(0.84)
        .setAlpha(0.36);
      const ring = scene.add.image(0, 14, TEXTURE_KEYS.ring).setScale(0.4, 0.14).setAlpha(0.75);
      const icon = scene.add.image(
        0,
        0,
        k.kind === 'health' ? TEXTURE_KEYS.medkit : TEXTURE_KEYS.weapon(k.w),
      );
      const label = scene.add
        .text(0, -24, labelStr, {
          fontFamily: '"Chakra Petch", sans-serif',
          fontSize: '13px',
          fontStyle: 'bold',
          color: labelColor,
          backgroundColor: 'rgba(6, 9, 15, 0.88)',
          stroke: '#05070c',
          strokeThickness: 3.5,
          resolution: textRes,
          padding: { left: 6, right: 6, top: 2, bottom: 2 },
        })
        .setOrigin(0.5, 1);
      container.add([glow, ring, icon, label]);
      pickupLayer.add(container);
      node = { container, glow, ring, icon, label, lastLabelKey: labelKey };
      pickupsMap.set(k.id, node);
    }
    const bob = Math.sin(k.bob * 3.2 + clockT * 2.5) * 4;
    node.container.setPosition(k.x, k.y);
    node.glow.setTint(colHex).setPosition(0, bob).setAlpha(0.34 + Math.sin(clockT * 4) * 0.12);
    node.ring.setTint(colHex);
    if (k.kind === 'health') {
      node.icon.setTexture(TEXTURE_KEYS.medkit).setScale(0.78).setPosition(0, bob);
    } else {
      node.icon.setTexture(TEXTURE_KEYS.weapon(k.w)).setScale(0.58).setPosition(0, bob);
    }
    if (node.lastLabelKey !== labelKey) {
      node.label.setText(labelStr).setColor(labelColor);
      node.lastLabelKey = labelKey;
    }
    node.label.setPosition(0, -22 + bob);

    if (me && me.alive && (k.kind === 'health' || k.ammo > 0)) {
      const d = Math.hypot(k.x - me.x, k.y - (me.y - 24));
      if (d < bestDist) {
        bestDist = d;
        nearestId = k.id;
        nearestLabel = isTouchUi ? labelStr : `[E] ${labelStr}`;
        nearestX = k.x;
        nearestY = k.y - 26 + bob;
      }
    }
  }

  for (const [id, node] of pickupsMap.entries()) {
    if (!seen.has(id)) {
      node.container.destroy();
      pickupsMap.delete(id);
    } else {
      node.label.setVisible(id !== nearestId);
    }
  }

  if (pickupBadge) {
    if (nearestId >= 0) {
      pickupBadge.setVisible(true).setText(nearestLabel).setPosition(nearestX, nearestY);
    } else {
      pickupBadge.setVisible(false);
    }
  }
}

export function renderBulletsSightsAndCrosshair(params: {
  scene: Phaser.Scene;
  fxLayer: Phaser.GameObjects.Layer;
  bulletGfx: Phaser.GameObjects.Graphics;
  sightGfx: Phaser.GameObjects.Graphics;
  hitmarkerGfx: Phaser.GameObjects.Graphics;
  lockWarnGfx: Phaser.GameObjects.Graphics | null;
  crosshairImg: Phaser.GameObjects.Image | null;
  rockets: RocketNode[];
  bullets: readonly BulletState[];
  me: PlayerState | undefined;
  localId: string;
  byId: (id: string) => PlayerState | undefined;
  corrX: number;
  corrY: number;
  mouseActive: boolean;
  mouseX: number;
  mouseY: number;
  crosshairBloom: number;
  hitmarkerT: number;
  hitmarkerKill: boolean;
  clockT: number;
  lowFx: boolean;
  dt: number;
  onRocketSmoke: (x: number, y: number, locked: boolean) => void;
  onLocalLocked: () => void;
}): void {
  const {
    scene,
    fxLayer,
    bulletGfx: bg,
    sightGfx: sg,
    hitmarkerGfx: hmg,
    lockWarnGfx: lockGfx,
    crosshairImg,
    rockets,
    bullets,
    me,
    localId,
    byId,
    corrX,
    corrY,
    mouseActive,
    mouseX,
    mouseY,
    crosshairBloom,
    hitmarkerT,
    hitmarkerKill,
    clockT,
    lowFx,
    dt,
    onRocketSmoke,
    onLocalLocked,
  } = params;

  bg.clear();
  sg.clear();
  hmg.clear();

  // Tactical laser sight for local player when armed
  if (me && me.alive && me.weapon && me.ammo > 0) {
    const def = WEAPONS[me.weapon];
    const ox = me.x + corrX;
    const oy = me.y + corrY - AIM_Y;
    const len = Math.min(def.range, 400);
    const ex = ox + Math.cos(me.aim) * len;
    const ey = oy + Math.sin(me.aim) * len;
    sg.lineStyle(1.8, hexToNum(def.c), 0.25);
    sg.beginPath();
    sg.moveTo(ox + Math.cos(me.aim) * 28, oy + Math.sin(me.aim) * 28);
    sg.lineTo(ex, ey);
    sg.strokePath();
    sg.fillStyle(hexToNum(def.c), 0.6);
    sg.fillCircle(ex, ey, 3.2);
  }

  // Update rocket sprite pool & track homing lock targets
  const lockedIds = scratchLockedIds;
  lockedIds.clear();
  if (lockGfx) lockGfx.clear();

  let rocketIdx = 0;
  for (const b of bullets) {
    if (b.type === 'rocket') {
      const isLocked = Boolean(b.targetId);
      if (b.targetId) lockedIds.add(b.targetId);
      let rnode = rockets[rocketIdx];
      if (!rnode) {
        const sprite = scene.add.image(b.x, b.y, TEXTURE_KEYS.rocketProj).setScale(0.86);
        const glow = scene.add
          .image(b.x, b.y, TEXTURE_KEYS.glow)
          .setTint(0xff6b2c)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setScale(0.46)
          .setAlpha(0.78);
        fxLayer.add([glow, sprite]);
        rnode = { sprite, glow, smokeAcc: 0 };
        rockets.push(rnode);
      }
      const ang = Math.atan2(b.vy, b.vx);
      rnode.sprite.setVisible(true).setPosition(b.x, b.y).setRotation(ang);
      rnode.glow
        .setVisible(true)
        .setTint(isLocked ? 0xff3b30 : 0xff6b2c)
        .setScale(isLocked ? 0.56 : 0.46)
        .setPosition(b.x - Math.cos(ang) * 16, b.y - Math.sin(ang) * 16);
      rnode.smokeAcc += dt;
      const smokeInterval = isLocked ? 0.022 : 0.032;
      if (rnode.smokeAcc >= smokeInterval && !lowFx) {
        rnode.smokeAcc = 0;
        onRocketSmoke(b.x - Math.cos(ang) * 18, b.y - Math.sin(ang) * 18, isLocked);
      }
      rocketIdx += 1;
    } else {
      // High-visibility multi-layer ballistic tracer
      const tx = b.x - b.vx * 0.044;
      const ty = b.y - b.vy * 0.044;
      const col = hexToNum(b.c);
      bg.lineStyle(9, col, 0.34);
      bg.beginPath();
      bg.moveTo(b.x, b.y);
      bg.lineTo(tx, ty);
      bg.strokePath();

      bg.lineStyle(4, col, 0.96);
      bg.beginPath();
      bg.moveTo(b.x, b.y);
      bg.lineTo(tx, ty);
      bg.strokePath();

      bg.fillStyle(0xffffff, 1);
      bg.fillCircle(b.x, b.y, 3.8);
    }
  }
  for (let i = rocketIdx; i < rockets.length; i++) {
    const rnode = rockets[i]!;
    rnode.sprite.setVisible(false);
    rnode.glow.setVisible(false);
  }

  // Draw pulsing red `!` lock warning above targeted fighters & notify caller when local player is locked
  if (lockedIds.size > 0) {
    const pulse = 0.5 + Math.sin(clockT * 18) * 0.5;
    if (lockGfx) {
      for (const id of lockedIds) {
        const target = byId(id);
        if (!target || !target.alive) continue;
        const ox = id === localId ? corrX : 0;
        const oy = id === localId ? corrY : 0;
        drawRocketLockWarning(lockGfx, target.x + ox, target.y + oy - PH - 42, pulse);
      }
    }
    if (lockedIds.has(localId)) {
      onLocalLocked();
    }
  }

  // Dynamic world-space crosshair reticle + crisp hitmarker X flash!
  if (crosshairImg) {
    if (me && me.alive && mouseActive) {
      const pt = scene.cameras.main.getWorldPoint(mouseX, mouseY);
      const bloom = 0.74 + crosshairBloom * 0.24;
      crosshairImg.setVisible(true).setPosition(pt.x, pt.y).setScale(bloom);
      crosshairImg.setTint(hexToNum(me.weapon ? WEAPONS[me.weapon].c : me.color));

      if (hitmarkerT > 0) {
        const hmCol = hitmarkerKill ? 0xff3b30 : 0xffffff;
        const hmA = clamp(hitmarkerT / (hitmarkerKill ? 0.26 : 0.14), 0, 1);
        const s1 = 6;
        const s2 = hitmarkerKill ? 15 : 12;
        hmg.lineStyle(hitmarkerKill ? 3 : 2.2, hmCol, hmA);
        for (const dx of [-1, 1]) {
          for (const dy of [-1, 1]) {
            hmg.beginPath();
            hmg.moveTo(pt.x + dx * s1, pt.y + dy * s1);
            hmg.lineTo(pt.x + dx * s2, pt.y + dy * s2);
            hmg.strokePath();
          }
        }
      }
    } else {
      crosshairImg.setVisible(false);
    }
  }
}

export function renderHitboxesOverlay(
  hg: Phaser.GameObjects.Graphics | null,
  players: readonly PlayerState[],
  showHitboxes: boolean,
): void {
  if (!hg) return;
  hg.clear();
  if (!showHitboxes) return;
  for (const p of players) {
    if (!p.alive) continue;
    hg.lineStyle(1.5, 0x22e0ff, 0.8);
    hg.strokeRect(p.x - PW / 2, p.y - PH, PW, PH);
    hg.lineStyle(1.5, 0xff2e88, 0.8);
    hg.strokeRect(p.x - PW / 2, p.y - HIT_H, PW, HIT_H);
  }
}
