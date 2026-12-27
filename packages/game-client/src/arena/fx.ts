import type Phaser from 'phaser';
import { AIM_Y, clamp, type PlayerState } from '@drop-or-die/game-core';
import { TEAMS } from '@drop-or-die/shared';

export function hexToNum(hex: string): number {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const n = Number.parseInt(clean, 16);
  return Number.isFinite(n) ? n : 0xffffff;
}

export function darkenColor(hex: number, factor = 0.6): number {
  const r = Math.max(0, Math.min(255, Math.round(((hex >> 16) & 255) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(((hex >> 8) & 255) * factor)));
  const b = Math.max(0, Math.min(255, Math.round((hex & 255) * factor)));
  return (r << 16) | (g << 8) | b;
}

export function lightenColor(hex: number, factor = 0.35): number {
  const r = Math.min(255, Math.round(((hex >> 16) & 255) + (255 - ((hex >> 16) & 255)) * factor));
  const g = Math.min(255, Math.round(((hex >> 8) & 255) + (255 - ((hex >> 8) & 255)) * factor));
  const b = Math.min(255, Math.round((hex & 255) + (255 - (hex & 255)) * factor));
  return (r << 16) | (g << 8) | b;
}

/**
 * Computes subtle pulsing red edge intensity when the local player is low on HP (<= 30).
 */
export function computeLowHpPulse(hp: number, alive: boolean, clockT: number): number {
  if (!alive || hp <= 0 || hp > 30) return 0;
  const severity = clamp((30 - hp) / 25, 0.25, 1);
  const pulse = 0.55 + Math.sin(clockT * (6.2 + severity * 3.5)) * 0.45;
  return clamp(pulse * severity * 0.48, 0, 0.48);
}

/**
 * Converts a hit event's knockback direction (`ev.dir`: bullet travel direction) or explicit
 * attacker vector into the screen-space angle pointing TOWARD the attacker.
 */
export function computeAttackerAngle(dir: number): number {
  // If projectile traveled right (dir > 0), attacker is to the left (PI).
  // If projectile traveled left (dir < 0), attacker is to the right (0).
  return dir >= 0 ? Math.PI : 0;
}

/**
 * Draws a crisp red pulsing diamond + `!` warning marker above a fighter locked by a homing rocket.
 */
export function drawRocketLockWarning(
  gfx: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  pulse: number,
): void {
  const size = 11 + pulse * 3;
  const alpha = 0.72 + pulse * 0.28;

  // Pulsing outer ring
  gfx.lineStyle(2.4, 0xff3b30, alpha * 0.75);
  gfx.strokeCircle(x, y, size + 6 + pulse * 3);

  // Dark backed red diamond badge
  gfx.fillStyle(0x160507, 0.9);
  gfx.lineStyle(2.5, 0xff3b30, alpha);
  gfx.beginPath();
  gfx.moveTo(x, y - size);
  gfx.lineTo(x + size, y);
  gfx.lineTo(x, y + size);
  gfx.lineTo(x - size, y);
  gfx.closePath();
  gfx.fillPath();
  gfx.strokePath();

  // Exclamation mark inside diamond
  gfx.fillStyle(0xffffff, alpha);
  gfx.fillRect(x - 1.6, y - size * 0.48, 3.2, size * 0.56);
  gfx.fillRect(x - 1.8, y + size * 0.22, 3.6, 3.2);
}

/**
 * Draws screen-space low-HP pulsing border glow (keeps center crystal clear).
 * Note: Phaser scales `scrollFactor(0)` graphics around camera center, so dimensions
 * are compensated by `1 / camScale`.
 */
export function drawLowHpEdgeVignette(
  gfx: Phaser.GameObjects.Graphics,
  viewW: number,
  viewH: number,
  camScale: number,
  alpha: number,
): void {
  if (alpha <= 0.01) return;
  const z = Math.max(0.2, camScale);
  const w = viewW / z;
  const h = viewH / z;
  const left = viewW / 2 - w / 2;
  const top = viewH / 2 - h / 2;

  const layers = 4;
  for (let i = 0; i < layers; i++) {
    const frac = i / layers;
    const thickness = (18 + i * 24) / z;
    const layerAlpha = alpha * (1 - frac * 0.72) * 0.52;
    gfx.fillStyle(0xff1e24, layerAlpha);
    // Top
    gfx.fillRect(left, top, w, thickness);
    // Bottom
    gfx.fillRect(left, top + h - thickness, w, thickness);
    // Left
    gfx.fillRect(left, top + thickness, thickness, Math.max(0, h - thickness * 2));
    // Right
    gfx.fillRect(left + w - thickness, top + thickness, thickness, Math.max(0, h - thickness * 2));
  }
}

/**
 * Draws a crisp directional red damage indicator arc around screen center pointing toward the attacker.
 */
export function drawDirectionalHitIndicator(
  gfx: Phaser.GameObjects.Graphics,
  viewW: number,
  viewH: number,
  camScale: number,
  attackerAngle: number,
  alpha: number,
): void {
  if (alpha <= 0.01) return;
  const z = Math.max(0.2, camScale);
  const cx = viewW / 2;
  const cy = viewH / 2;
  const radius = Math.min(viewW, viewH) * 0.34 / z;
  const spread = 0.42;
  const thickness = 8 / z;

  // Soft outer glow arc
  gfx.lineStyle(thickness * 2.1, 0xff2a2a, alpha * 0.28);
  gfx.beginPath();
  gfx.arc(cx, cy, radius, attackerAngle - spread, attackerAngle + spread, false);
  gfx.strokePath();

  // Sharp core arc
  gfx.lineStyle(thickness, 0xff3b30, alpha * 0.92);
  gfx.beginPath();
  gfx.arc(cx, cy, radius, attackerAngle - spread * 0.85, attackerAngle + spread * 0.85, false);
  gfx.strokePath();

  // Small directional chevron pointing toward attacker
  const tipR = radius + 12 / z;
  const baseR = radius + 2 / z;
  const tipX = cx + Math.cos(attackerAngle) * tipR;
  const tipY = cy + Math.sin(attackerAngle) * tipR;
  const lx = cx + Math.cos(attackerAngle - 0.14) * baseR;
  const ly = cy + Math.sin(attackerAngle - 0.14) * baseR;
  const rx = cx + Math.cos(attackerAngle + 0.14) * baseR;
  const ry = cy + Math.sin(attackerAngle + 0.14) * baseR;
  gfx.fillStyle(0xff5247, alpha);
  gfx.beginPath();
  gfx.moveTo(tipX, tipY);
  gfx.lineTo(lx, ly);
  gfx.lineTo(rx, ry);
  gfx.closePath();
  gfx.fillPath();
}

/**
 * Draws colored triangular screen-edge indicator arrows for off-screen alive enemies
 * (critical on touch screens with closer `minZoom = 0.65` camera framing).
 */
export function drawOffscreenEnemyArrows(
  gfx: Phaser.GameObjects.Graphics,
  viewW: number,
  viewH: number,
  camScale: number,
  camX: number,
  camY: number,
  players: readonly PlayerState[],
  localPlayer: PlayerState | undefined,
  teamMode: boolean,
): void {
  const z = Math.max(0.2, camScale);
  const halfWorldW = viewW / (2 * z);
  const halfWorldH = viewH / (2 * z);
  const cx = viewW / 2;
  const cy = viewH / 2;
  const marginX = 28 / z;
  const marginY = 36 / z;
  const maxX = halfWorldW - marginX;
  const maxY = halfWorldH - marginY;
  const size = 11 / z;

  for (const p of players) {
    if (!p.alive) continue;
    if (localPlayer && p.id === localPlayer.id) continue;
    if (teamMode && localPlayer && p.team !== undefined && p.team === localPlayer.team) {
      continue;
    }
    const dx = p.x - camX;
    const dy = p.y - AIM_Y - camY;
    // Skip fighters already visible on screen (with small margin)
    if (Math.abs(dx) <= halfWorldW - 14 / z && Math.abs(dy) <= halfWorldH - 14 / z) {
      continue;
    }
    const ang = Math.atan2(dy, dx);
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    const tx = Math.abs(cos) > 0.001 ? maxX / Math.abs(cos) : Infinity;
    const ty = Math.abs(sin) > 0.001 ? maxY / Math.abs(sin) : Infinity;
    const dist = Math.min(tx, ty);
    const px = cx + cos * dist;
    const py = cy + sin * dist;

    const arrowColor =
      teamMode && (p.team === 0 || p.team === 1) ? hexToNum(TEAMS[p.team].color) : hexToNum(p.color);

    const tipX = px + cos * size;
    const tipY = py + sin * size;
    const perpX = -sin;
    const perpY = cos;
    const backX = px - cos * (size * 0.72);
    const backY = py - sin * (size * 0.72);

    gfx.fillStyle(arrowColor, 0.94);
    gfx.lineStyle(2.2 / z, 0x05080f, 0.92);
    gfx.beginPath();
    gfx.moveTo(tipX, tipY);
    gfx.lineTo(backX + perpX * (size * 0.75), backY + perpY * (size * 0.75));
    gfx.lineTo(backX - perpX * (size * 0.75), backY - perpY * (size * 0.75));
    gfx.closePath();
    gfx.fillPath();
    gfx.strokePath();
  }
}
