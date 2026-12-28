import Phaser from 'phaser';
import {
  AIM_Y,
  HIT_H,
  ROLLD,
  WEAPONS,
  clamp,
  lerp,
  type PlayerState,
  type WeaponKey,
} from '@drop-or-die/game-core';
import { TEAMS } from '@drop-or-die/shared';
import { hexToNum, lightenColor } from './fx';
import {
  TEXTURE_KEYS,
  ensureFighterTextures,
  type FighterTextureSet,
} from '../phaser-textures';

export interface FighterRig {
  root: Phaser.GameObjects.Container;
  shadow: Phaser.GameObjects.Image;
  aura: Phaser.GameObjects.Image;
  bodyGroup: Phaser.GameObjects.Container;
  spinGroup: Phaser.GameObjects.Container;
  scarfGfx: Phaser.GameObjects.Graphics;
  legBack: Phaser.GameObjects.Image;
  legFront: Phaser.GameObjects.Image;
  torso: Phaser.GameObjects.Image;
  head: Phaser.GameObjects.Image;
  armGroup: Phaser.GameObjects.Container;
  muzzleLight: Phaser.GameObjects.Image;
  armSprite: Phaser.GameObjects.Image;
  weaponSprite: Phaser.GameObjects.Image;
  muzzleSprite: Phaser.GameObjects.Image;
  punchGfx: Phaser.GameObjects.Graphics;
  gloveSprite: Phaser.GameObjects.Image;
  shieldGfx: Phaser.GameObjects.Graphics;
  labelGroup: Phaser.GameObjects.Container;
  nameText: Phaser.GameObjects.Text;
  hpGfx: Phaser.GameObjects.Graphics;
  texSet: FighterTextureSet;
  paletteKey: string;
  walkPhase: number;
  runDustAcc: number;
  recoil: number;
  muzzleT: number;
  ghostAcc: number;
  scarfPhase: number;
  squashX: number;
  squashY: number;
  wasOnGround: boolean;
  lastVy: number;
  lastHp: number;
  lastName: string;
  lastWeapon: WeaponKey | null;
}

function applyPartTint(img: Phaser.GameObjects.Image, hurt: boolean, isWebGL: boolean): void {
  if (hurt) {
    img.setTint(0xffffff);
    if (isWebGL) {
      img.setTintMode(Phaser.TintModes.FILL);
    }
  } else {
    img.clearTint();
  }
}

const scratchActiveFighterIds = new Set<string>();

export function syncFighterRigs(params: {
  scene: Phaser.Scene;
  playerLayer: Phaser.GameObjects.Layer;
  fighters: Map<string, FighterRig>;
  players: readonly PlayerState[];
  localId: string;
  teamMode: boolean;
  textRes: number;
}): void {
  const { scene, playerLayer, fighters, players, localId, teamMode, textRes } = params;

  const activeIds = scratchActiveFighterIds;
  activeIds.clear();
  for (let i = 0; i < players.length; i++) {
    activeIds.add(players[i]!.id);
  }
  for (const [id, rig] of fighters.entries()) {
    if (!activeIds.has(id)) {
      rig.root.destroy();
      fighters.delete(id);
    }
  }

  for (const p of players) {
    const isMe = p.id === localId;
    const paletteKey = `${p.color}_${p.skin || '#f1c27d'}_${isMe ? '1' : '0'}`;
    const existing = fighters.get(p.id);
    if (existing) {
      if (existing.paletteKey !== paletteKey) {
        const nextTex = ensureFighterTextures(scene, p.color, p.skin || '#f1c27d', isMe);
        existing.texSet = nextTex;
        existing.paletteKey = paletteKey;
        existing.torso.setTexture(nextTex.torso);
        existing.head.setTexture(nextTex.head);
        existing.legFront.setTexture(nextTex.legFront);
        existing.legBack.setTexture(nextTex.legBack);
        existing.armSprite.setTexture(nextTex.arm);
        existing.gloveSprite.setTexture(nextTex.glove);
        existing.aura.setTint(hexToNum(p.color));
      }
      continue;
    }

    const texSet = ensureFighterTextures(scene, p.color, p.skin || '#f1c27d', isMe);

    const root = scene.add.container(p.x, p.y);
    const shadow = scene.add.image(0, 0, TEXTURE_KEYS.shadow).setAlpha(0.75);
    const teamInfoInit =
      teamMode && (p.team === 0 || p.team === 1) ? TEAMS[p.team] : null;
    const aura = scene.add
      .image(0, -24, TEXTURE_KEYS.glow)
      .setTint(teamInfoInit ? hexToNum(teamInfoInit.color) : hexToNum(p.color))
      .setAlpha(teamInfoInit ? (isMe ? 0.34 : 0.24) : isMe ? 0.26 : 0.14)
      .setScale(teamInfoInit ? 0.86 : 0.76);

    const bodyGroup = scene.add.container(0, 0);
    const spinGroup = scene.add.container(0, -24);

    const scarfGfx = scene.add.graphics();
    const legBack = scene.add
      .image(-2, 8, texSet.legBack)
      .setOrigin(0.47, 0.083)
      .setScale(0.48);
    const legFront = scene.add
      .image(2, 8, texSet.legFront)
      .setOrigin(0.47, 0.083)
      .setScale(0.48);
    const torso = scene.add
      .image(0, -2, texSet.torso)
      .setOrigin(0.5, 0.5)
      .setScale(0.5);
    const head = scene.add
      .image(1, -21, texSet.head)
      .setOrigin(0.5, 0.5)
      .setScale(0.49);

    const armGroup = scene.add.container(0, 24 - AIM_Y);
    const muzzleLight = scene.add
      .image(26, 0, TEXTURE_KEYS.glow)
      .setTint(0xffcf6e)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(0.9)
      .setAlpha(0.5)
      .setVisible(false);
    const armSprite = scene.add
      .image(0, 0, texSet.arm)
      .setOrigin(0.136, 0.5)
      .setScale(0.52);
    const weaponSprite = scene.add
      .image(16, 0, TEXTURE_KEYS.weapon('pistol'))
      .setScale(0.54)
      .setVisible(false);
    const muzzleSprite = scene.add
      .image(40, -1, TEXTURE_KEYS.flash)
      .setScale(0.72)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setVisible(false);
    armGroup.add([muzzleLight, armSprite, weaponSprite, muzzleSprite]);

    const punchGfx = scene.add.graphics();
    const gloveSprite = scene.add
      .image(0, 0, texSet.glove)
      .setScale(0.58)
      .setVisible(false);

    spinGroup.add([scarfGfx, legBack, legFront, torso, head, armGroup, punchGfx, gloveSprite]);
    bodyGroup.add(spinGroup);

    const shieldGfx = scene.add.graphics();

    const labelGroup = scene.add.container(0, -76);
    const hpGfx = scene.add.graphics();
    const teamInfo =
      teamMode && (p.team === 0 || p.team === 1) ? TEAMS[p.team] : null;
    const labelTitle = teamInfo ? `[${teamInfo.short}] ${p.name}` : p.name;
    const labelColor = isMe ? '#fef08a' : (teamInfo?.color ?? '#ffffff');
    const nameText = scene.add
      .text(0, -19, labelTitle, {
        fontFamily: '"Chakra Petch", sans-serif',
        fontSize: '15px',
        fontStyle: 'bold',
        color: labelColor,
        backgroundColor: 'rgba(6, 9, 15, 0.78)',
        stroke: '#05070c',
        strokeThickness: 4.5,
        resolution: textRes,
        padding: { left: 6, right: 6, top: 2, bottom: 2 },
      })
      .setOrigin(0.5);
    labelGroup.add([hpGfx, nameText]);

    root.add([shadow, aura, bodyGroup, shieldGfx, labelGroup]);
    playerLayer.add(root);

    fighters.set(p.id, {
      root,
      shadow,
      aura,
      bodyGroup,
      spinGroup,
      scarfGfx,
      legBack,
      legFront,
      torso,
      head,
      armGroup,
      muzzleLight,
      armSprite,
      weaponSprite,
      muzzleSprite,
      punchGfx,
      gloveSprite,
      shieldGfx,
      labelGroup,
      nameText,
      hpGfx,
      texSet,
      paletteKey,
      walkPhase: Math.random() * Math.PI * 2,
      runDustAcc: 0,
      recoil: 0,
      muzzleT: 0,
      ghostAcc: 0,
      scarfPhase: Math.random() * Math.PI * 2,
      squashX: 1,
      squashY: 1,
      wasOnGround: true,
      lastVy: 0,
      lastHp: -1,
      lastName: p.name,
      lastWeapon: null,
    });
  }
}

export function renderFighterRigs(params: {
  scene: Phaser.Scene;
  playerLayer: Phaser.GameObjects.Layer;
  fighters: Map<string, FighterRig>;
  players: readonly PlayerState[];
  localId: string;
  teamMode: boolean;
  textRes: number;
  isWebGL: boolean;
  lowFx: boolean;
  clockT: number;
  corrX: number;
  corrY: number;
  dt: number;
  groundBelow: (x: number, y: number) => number;
  onRunDust: (x: number, y: number) => void;
  onRollGhost: (rig: FighterRig, p: PlayerState) => void;
}): void {
  const {
    scene,
    playerLayer,
    fighters,
    players,
    localId,
    teamMode,
    textRes,
    isWebGL,
    lowFx,
    clockT,
    corrX,
    corrY,
    dt,
    groundBelow,
    onRunDust,
    onRollGhost,
  } = params;

  syncFighterRigs({ scene, playerLayer, fighters, players, localId, teamMode, textRes });

  for (const p of players) {
    const rig = fighters.get(p.id);
    if (!rig) continue;

    if (!p.alive) {
      rig.root.setVisible(false);
      continue;
    }
    rig.root.setVisible(true);

    const isMe = p.id === localId;
    const rx = isMe ? p.x + corrX : p.x;
    const ry = isMe ? p.y + corrY : p.y;
    rig.root.setPosition(rx, ry);

    // Landing / Jumping squash & stretch physics!
    if (!rig.wasOnGround && p.onGround && rig.lastVy > 140) {
      const impact = clamp(rig.lastVy / 750, 0.35, 1);
      rig.squashX = 1 + 0.24 * impact;
      rig.squashY = 1 - 0.2 * impact;
    } else if (rig.wasOnGround && !p.onGround && p.vy < -160) {
      rig.squashX = 0.85;
      rig.squashY = 1.18;
    }
    rig.wasOnGround = p.onGround;
    rig.lastVy = p.vy;
    const sk = 1 - Math.pow(0.0005, dt);
    rig.squashX = lerp(rig.squashX, 1, sk);
    rig.squashY = lerp(rig.squashY, 1, sk);

    // Dynamic contact shadow hugs nearest platform below
    const groundY = groundBelow(rx, ry);
    const distGround = clamp(groundY - ry, 0, 220);
    const shScale = clamp(1 - distGround / 260, 0.25, 1.05);
    rig.shadow.setPosition(0, distGround + 1).setScale(shScale * 0.72, shScale * 0.65);
    rig.shadow.setAlpha(clamp(0.76 - distGround / 260, 0.12, 0.76));

    // Animation phases
    const speed = Math.abs(p.vx);
    if (p.onGround && speed > 30) {
      rig.walkPhase += dt * (speed / 30);
      rig.runDustAcc += dt;
      if (rig.runDustAcc > 0.11 && !lowFx) {
        rig.runDustAcc = 0;
        onRunDust(rx - p.facing * 8, ry - 2);
      }
    } else {
      rig.walkPhase += dt * 2.2;
    }
    rig.scarfPhase += dt * (4.2 + speed * 0.032);
    rig.recoil = Math.max(0, rig.recoil - dt * 44);
    if (rig.muzzleT > 0) rig.muzzleT -= dt;

    // Apply squash-and-stretch + subtle sprint lean on bodyGroup
    const lean = p.rollT > 0 ? 0 : clamp(p.vx / 1800, -0.14, 0.14);
    rig.bodyGroup.setScale(rig.squashX, rig.squashY);
    rig.bodyGroup.setRotation(lean);

    // Roll spin + ghost afterimages
    if (p.rollT > 0) {
      const k = 1 - p.rollT / ROLLD;
      rig.spinGroup.setRotation(p.facing * k * Phaser.Math.TAU);
      rig.ghostAcc += dt;
      if (rig.ghostAcc >= 0.042) {
        rig.ghostAcc = 0;
        onRollGhost(rig, p);
      }
    } else {
      rig.spinGroup.setRotation(0);
    }

    const f = p.facing;
    const aimLeft = Math.cos(p.aim) < 0;
    const lookLeft = p.weapon ? aimLeft : f < 0;
    const bob = p.onGround ? Math.sin(rig.walkPhase * 2) * (speed > 35 ? 2.0 : 0.7) : -1.5;

    // Articulated hip-pivoted leg swing
    const swing = p.onGround && speed > 35 ? Math.sin(rig.walkPhase) * 0.62 : p.onGround ? 0 : 0.34;
    rig.legBack.setFlipX(lookLeft).setPosition(-f * 2, 8 + bob * 0.4).setRotation(-swing);
    rig.legFront.setFlipX(lookLeft).setPosition(f * 2, 8 + bob * 0.4).setRotation(swing);

    // Torso & head facing direction + subtle breath bob
    rig.torso.setFlipX(lookLeft).setPosition(0, -2 + bob);
    const headTilt = p.weapon ? clamp(Math.sin(p.aim) * 0.18, -0.22, 0.22) : 0;
    rig.head
      .setFlipX(lookLeft)
      .setPosition((lookLeft ? -1 : 1) * 1.2, -21 + bob * 1.15)
      .setRotation(headTilt);

    // Phaser 4 crisp hurt tint across every body part
    const isHurt = p.hurtT > 0;
    applyPartTint(rig.legBack, isHurt, isWebGL);
    applyPartTint(rig.legFront, isHurt, isWebGL);
    applyPartTint(rig.torso, isHurt, isWebGL);
    applyPartTint(rig.head, isHurt, isWebGL);
    applyPartTint(rig.armSprite, isHurt, isWebGL);
    applyPartTint(rig.weaponSprite, isHurt, isWebGL);

    // Dynamic flowing tactical scarf tail
    const sg = rig.scarfGfx;
    sg.clear();
    const baseCol = hexToNum(p.color);
    const scarfCol = isHurt ? 0xffffff : lightenColor(baseCol, 0.36);
    const tailWave = Math.sin(rig.scarfPhase) * 4.5;
    const tailDrag = clamp(-p.vx * 0.048, -16, 16);
    const dir = lookLeft ? 1 : -1;
    sg.lineStyle(5, 0x06090f, 0.88);
    sg.beginPath();
    sg.moveTo(dir * 5, -13 + bob);
    sg.lineTo(dir * 14 + tailDrag * 0.55, -10 + bob + tailWave * 0.65);
    sg.lineTo(dir * 23 + tailDrag, -5 + bob + tailWave);
    sg.strokePath();
    sg.lineStyle(3.2, scarfCol, 0.96);
    sg.beginPath();
    sg.moveTo(dir * 5, -13 + bob);
    sg.lineTo(dir * 14 + tailDrag * 0.55, -10 + bob + tailWave * 0.65);
    sg.lineTo(dir * 23 + tailDrag, -5 + bob + tailWave);
    sg.strokePath();

    // Aiming arm + detailed 2x weapon sprite (with recoil kick + muzzle illumination!)
    rig.armGroup.setPosition(0, 24 - AIM_Y + bob);
    rig.armGroup.setRotation(p.aim);
    rig.armSprite.setFlipY(aimLeft);
    if (p.weapon) {
      if (rig.lastWeapon !== p.weapon) {
        rig.weaponSprite.setTexture(TEXTURE_KEYS.weapon(p.weapon));
        rig.lastWeapon = p.weapon;
      }
      rig.weaponSprite.setVisible(true);
      rig.weaponSprite.setFlipY(aimLeft);
      rig.armSprite.setPosition(-rig.recoil * 0.65, aimLeft ? -2 : 2);
      rig.weaponSprite.setPosition(17 - rig.recoil, aimLeft ? -1.5 : 1.5);
      if (rig.muzzleT > 0) {
        rig.muzzleSprite.setVisible(true);
        rig.muzzleSprite.setPosition(40 - rig.recoil, 0);
        rig.muzzleSprite.setScale(0.6 + Math.random() * 0.42);
        rig.muzzleSprite.setRotation(Math.random() * Math.PI);
        rig.muzzleLight.setVisible(true);
        rig.muzzleLight.setPosition(34 - rig.recoil, 0);
        rig.muzzleLight.setAlpha(0.55);
      } else {
        rig.muzzleSprite.setVisible(false);
        rig.muzzleLight.setVisible(false);
      }
    } else {
      rig.armSprite.setPosition(0, aimLeft ? -1 : 1);
      rig.weaponSprite.setVisible(false);
      rig.muzzleSprite.setVisible(false);
      rig.muzzleLight.setVisible(false);
      rig.lastWeapon = null;
    }

    // Melee punch glove + motion smear arc
    rig.punchGfx.clear();
    if (!p.weapon && p.punchT > 0) {
      const reach = 19 + Math.sin((p.punchT / 0.18) * Math.PI) * 20;
      const px = Math.cos(p.aim) * reach;
      const py = 24 - AIM_Y + Math.sin(p.aim) * reach;
      rig.punchGfx.lineStyle(7, scarfCol, 0.42);
      rig.punchGfx.beginPath();
      rig.punchGfx.moveTo(0, 24 - AIM_Y);
      rig.punchGfx.lineTo(px, py);
      rig.punchGfx.strokePath();
      rig.gloveSprite.setVisible(true).setPosition(px, py).setScale(0.66);
    } else {
      rig.gloveSprite.setVisible(false);
    }

    // Invulnerability shield ring
    rig.shieldGfx.clear();
    if (p.invT > 0) {
      rig.shieldGfx.lineStyle(2.5, 0x38e4ff, 0.65 + Math.sin(clockT * 18) * 0.25);
      rig.shieldGfx.strokeCircle(0, -HIT_H / 2 + 4, 31);
    }

    // Floating health bar + ammo micro-bar + crisp name badge
    rig.labelGroup.setPosition(0, -76 + bob);
    const teamInfo =
      teamMode && (p.team === 0 || p.team === 1) ? TEAMS[p.team] : null;
    const desiredLabel = teamInfo ? `[${teamInfo.short}] ${p.name}` : p.name;
    if (rig.lastName !== desiredLabel) {
      rig.nameText.setText(desiredLabel);
      rig.nameText.setColor(isMe ? '#fef08a' : (teamInfo?.color ?? '#ffffff'));
      rig.lastName = desiredLabel;
    }
    const hpInt = Math.max(0, Math.round(p.hp));
    const hpPct = clamp(hpInt / 100, 0, 1);
    const hg = rig.hpGfx;
    hg.clear();
    hg.fillStyle(0x05070c, 0.92);
    hg.fillRoundedRect(-30, -5, 60, 10, 3);
    hg.lineStyle(teamInfo ? 2 : 1, teamInfo ? hexToNum(teamInfo.color) : 0xffffff, teamInfo ? 0.95 : 0.22);
    hg.strokeRoundedRect(-30, -5, 60, 10, 3);
    const hpColor = hpInt > 55 ? 0x9dff3c : hpInt > 26 ? 0xffb020 : 0xff3b30;
    hg.fillStyle(hpColor, 1);
    if (hpPct > 0) {
      hg.fillRoundedRect(-28, -3, 56 * hpPct, 6, 2);
    }
    if (p.weapon) {
      const amPct = clamp(p.ammo / Math.max(1, WEAPONS[p.weapon].ammo), 0, 1);
      hg.fillStyle(0x05070c, 0.85);
      hg.fillRect(-28, 6, 56, 3);
      hg.fillStyle(hexToNum(WEAPONS[p.weapon].c), 1);
      if (amPct > 0) {
        hg.fillRect(-28, 6, 56 * amPct, 3);
      }
    }
    if (isMe) {
      hg.fillStyle(0xfef08a, 1);
      hg.beginPath();
      hg.moveTo(-5, -39);
      hg.lineTo(5, -39);
      hg.lineTo(0, -32);
      hg.closePath();
      hg.fill();
    }
    rig.lastHp = hpInt;
  }
}
