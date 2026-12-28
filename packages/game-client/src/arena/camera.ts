import { AIM_Y, clamp, lerp, type PlayerState } from '@drop-or-die/game-core';

export interface ArenaCameraInput {
  mapW: number;
  mapH: number;
  viewW: number;
  viewH: number;
  players: readonly PlayerState[];
  localPlayer: PlayerState | undefined;
  corrX: number;
  corrY: number;
  lookAheadWorld: { x: number; y: number } | null;
  isTouch?: boolean;
}

export interface ArenaCameraTarget {
  tx: number;
  ty: number;
  scale: number;
}

export const MOBILE_CAMERA_MIN_ZOOM = 0.52;

/**
 * Dynamic camera framing:
 * - On PC: zooms out smoothly as fighters spread across the arena and zooms in when close.
 * - On touch/mobile: enforces minZoom = 0.52 and follows the local fighter with a wider view
 *   so approaching enemies and pickups are easier to read on phones (off-screen enemies use edge arrows).
 */
export function computeArenaCameraTarget(input: ArenaCameraInput): ArenaCameraTarget {
  const {
    mapW,
    mapH,
    viewW,
    viewH,
    players,
    localPlayer: me,
    corrX,
    corrY,
    lookAheadWorld,
    isTouch = false,
  } = input;
  const isLargeMap = mapW >= 2000;

  let tx = mapW / 2;
  let ty = mapH / 2;
  let needW = isLargeMap ? 1680 : 1120;
  let needH = isLargeMap ? 880 : 660;

  if (isTouch && me && me.alive) {
    const rx = me.x + corrX;
    const ry = me.y + corrY;
    let lookX = 0;
    let lookY = 0;
    if (lookAheadWorld) {
      lookX = clamp((lookAheadWorld.x - rx) * 0.16, -108, 108);
      lookY = clamp((lookAheadWorld.y - (ry - AIM_Y)) * 0.12, -64, 64);
    }
    tx = rx + lookX;
    ty = ry - 52 + lookY;
    needW = isLargeMap ? 1280 : 1160;
    needH = isLargeMap ? 680 : 620;
  } else if (me && me.alive) {
    const rx = me.x + corrX;
    const ry = me.y + corrY;
    let x1 = rx;
    let x2 = rx;
    let y1 = ry;
    let y2 = ry;
    let aliveCount = 1;
    for (let i = 0; i < players.length; i++) {
      const p = players[i]!;
      if (!p.alive || p === me) continue;
      aliveCount += 1;
      x1 = Math.min(x1, p.x);
      x2 = Math.max(x2, p.x);
      y1 = Math.min(y1, p.y);
      y2 = Math.max(y2, p.y);
    }

    const spreadW = x2 - x1;
    const spreadH = y2 - y1;
    const groupMidX = (x1 + x2) / 2;
    const groupMidY = (y1 + y2) / 2;

    let lookX = 0;
    let lookY = 0;
    if (lookAheadWorld) {
      lookX = clamp((lookAheadWorld.x - rx) * 0.14, -120, 120);
      lookY = clamp((lookAheadWorld.y - (ry - AIM_Y)) * 0.11, -75, 75);
    }

    tx = lerp(rx, groupMidX, aliveCount > 1 ? 0.55 : 0) + lookX;
    ty = lerp(ry, groupMidY, aliveCount > 1 ? 0.45 : 0) - 44 + lookY;
    needW = clamp(
      spreadW + (isLargeMap ? 680 : 540),
      isLargeMap ? 1180 : 820,
      Math.max(isLargeMap ? 2480 : 1680, mapW + 80),
    );
    needH = clamp(
      spreadH + (isLargeMap ? 560 : 460),
      isLargeMap ? 640 : 470,
      Math.max(isLargeMap ? 1140 : 940, mapH + 80),
    );
  } else {
    let x1 = Infinity;
    let x2 = -Infinity;
    let y1 = Infinity;
    let y2 = -Infinity;
    let aliveCount = 0;
    for (let i = 0; i < players.length; i++) {
      const p = players[i]!;
      if (!p.alive) continue;
      aliveCount += 1;
      x1 = Math.min(x1, p.x);
      x2 = Math.max(x2, p.x);
      y1 = Math.min(y1, p.y);
      y2 = Math.max(y2, p.y);
    }
    if (aliveCount > 0) {
      tx = (x1 + x2) / 2;
      ty = (y1 + y2) / 2 - 42;
      needW = clamp(x2 - x1 + 640, isLargeMap ? 1200 : 860, Math.max(1680, mapW + 80));
      needH = clamp(y2 - y1 + 500, isLargeMap ? 660 : 500, Math.max(940, mapH + 80));
    }
  }

  const maxZoom = isTouch ? (isLargeMap ? 0.9 : 1.02) : isLargeMap ? 1.12 : 1.48;
  const minZoom = isTouch ? MOBILE_CAMERA_MIN_ZOOM : isLargeMap ? 0.28 : 0.34;
  const scale = clamp(Math.min(viewW / needW, viewH / needH), minZoom, maxZoom);
  const halfW = viewW / (2 * scale);
  const halfH = viewH / (2 * scale);
  const maxY = mapH + 40;

  tx = mapW > halfW * 2 ? clamp(tx, halfW, mapW - halfW) : mapW / 2;
  ty = maxY > halfH * 2 ? clamp(ty, halfH, maxY - halfH) : maxY / 2;

  return { tx, ty, scale };
}
