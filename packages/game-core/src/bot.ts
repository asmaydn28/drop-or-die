import type { MatchSettings } from '@drop-or-die/shared';
import {
  AIM_Y,
  BARREL_BLAST_RADIUS,
  BOTDIFF,
  PH,
  PICKUP_INTERACT_RADIUS,
  PLAYER_MAX_HP,
  ROCKET_GRAVITY,
  WEAPONS,
} from './balance';
import type { MapDef, TileDef } from './maps';
import { ang, randRange } from './math';
import type { Rng } from './rng';
import type { BarrelState, BulletState, PickupState, PlayerState } from './types';

function isPickupGoal(goal: PlayerState | PickupState): goal is PickupState {
  return 'kind' in goal;
}

function wrapAngle(a: number): number {
  let d = a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function approachAngle(current: number, target: number, maxStep: number): number {
  const diff = wrapAngle(target - current);
  if (Math.abs(diff) <= maxStep) return target;
  return current + Math.sign(diff) * maxStep;
}

function weaponTier(key: keyof typeof WEAPONS | null | undefined): number {
  switch (key) {
    case 'rocket':
      return 5;
    case 'sniper':
      return 4.5;
    case 'rifle':
      return 4;
    case 'shotgun':
      return 3.2;
    case 'uzi':
      return 2.4;
    case 'pistol':
      return 1;
    default:
      return 0;
  }
}

export interface BotContext {
  readonly settings: MatchSettings;
  readonly map: MapDef;
  readonly mapW: number;
  readonly mapH: number;
  readonly tiles: readonly TileDef[];
  readonly solids: readonly TileDef[];
  readonly players: readonly PlayerState[];
  readonly pickups: readonly PickupState[];
  readonly barrels: readonly BarrelState[];
  readonly bullets: readonly BulletState[];
  readonly rng: Rng;
  areTeammates(a: PlayerState | null | undefined, b: PlayerState | null | undefined): boolean;
  byId(id: string): PlayerState | undefined;
  los(x1: number, y1: number, x2: number, y2: number): boolean;
}

/**
 * Human-like tactical AI step for a single bot player.
 * Extracted from Match to keep simulation and AI logic cleanly separated.
 */
export function runBotThink(ctx: BotContext, p: PlayerState, dt: number, active: boolean): void {
  const D = BOTDIFF[ctx.settings.botLevel] ?? BOTDIFF.normal;
  const isHard = ctx.settings.botLevel === 'hard';
  const isEasy = ctx.settings.botLevel === 'easy';
  const inp = p.input;
  inp.jump = false;
  inp.punch = false;
  inp.pick = false;
  inp.roll = false;
  inp.down = false;

  if (!active) {
    inp.mx = 0;
    inp.fire = false;
    return;
  }

  p.ai.t -= dt;
  p.ai.fireT -= dt;
  p.ai.jumpT -= dt;
  if (p.ai.turnT > 0) p.ai.turnT -= dt;
  if (p.ai.swapCd > 0) p.ai.swapCd -= dt;

  // Immediately drop stale pickup goals so bots never chase deleted items or misfire throw
  if (p.ai.goal && isPickupGoal(p.ai.goal) && !ctx.pickups.includes(p.ai.goal)) {
    p.ai.goal = null;
    p.ai.t = 0;
  }

  // Stuck detection so bots NEVER freeze against pillars, corners, or standing players
  const movedSinceCheck = Math.hypot(p.x - p.ai.lastX, p.y - p.ai.lastY);
  if (movedSinceCheck < 14) {
    p.ai.stuckT += dt;
  } else {
    p.ai.stuckT = 0;
    p.ai.lastX = p.x;
    p.ai.lastY = p.y;
  }
  if (p.ai.stuckT > (isHard ? 0.48 : 0.62)) {
    p.ai.stuckT = 0;
    p.ai.lastX = p.x;
    p.ai.lastY = p.y;
    p.ai.strafe = p.ai.strafe > 0 ? -1 : 1;
    p.ai.turnT = 0.42;
    p.ai.patrolX = randRange(ctx.rng, 140, ctx.mapW - 140);
    if (p.onGround && p.ai.jumpT <= 0) {
      if (p.onOneWay && ctx.rng.next() < 0.45) {
        inp.down = true;
        inp.jump = true;
      } else {
        inp.jump = true;
      }
      p.ai.jumpT = 0.5;
    }
  }

  const needsGun = !p.weapon || p.ammo <= 0;
  const curTier = needsGun ? 0 : weaponTier(p.weapon);
  if (p.ai.t <= 0) {
    p.ai.t = isHard
      ? 0.12 + ctx.rng.next() * 0.1
      : isEasy
        ? 0.36 + ctx.rng.next() * 0.24
        : 0.2 + ctx.rng.next() * 0.16;

    let en: PlayerState | null = null;
    let ed = 1e9;
    let bestScore = 1e9;
    for (const o of ctx.players) {
      if (o === p || !o.alive || ctx.areTeammates(p, o)) continue;
      const rawD = Math.hypot(o.x - p.x, o.y - p.y);
      const hpFactor = isHard
        ? 0.62 + (o.hp / PLAYER_MAX_HP) * 0.48
        : !isEasy
          ? 0.8 + (o.hp / PLAYER_MAX_HP) * 0.25
          : 1.0;
      const scoreD = rawD * hpFactor;
      if (scoreD < bestScore) {
        bestScore = scoreD;
        ed = rawD;
        en = o;
      }
    }
    p.ai.target = en;

    let wpk: PickupState | null = null;
    let wpScore = 1e9;
    let wpd = 1e9;
    let hpk: PickupState | null = null;
    let hpd = 1e9;
    const canSwapUpgrade = p.ai.swapCd <= 0;
    for (const k of ctx.pickups) {
      const d = Math.hypot(k.x - p.x, k.y - (p.y - 26));
      if (k.kind === 'weapon' && k.ammo > 0) {
        if (!canSwapUpgrade && k.id === p.ai.lastDroppedPickupId) continue;
        const pickTier = weaponTier(k.w);
        const isAmmoUpgrade = k.ammo > Math.max(p.ammo + 3, 4);
        const isTierUpgrade = !isEasy && pickTier >= curTier + 1.5 && k.ammo >= 3 && d < (isHard ? 280 : 190);
        if (!needsGun && !isAmmoUpgrade && !isTierUpgrade) continue;
        // Normal & Hard prefer stronger nearby guns; Easy grabs whatever is closest
        const weighted = isEasy ? d : d / (1 + pickTier * 0.14);
        if (weighted < wpScore) {
          wpScore = weighted;
          wpd = d;
          wpk = k;
        }
      } else if (k.kind === 'health' && p.hp <= (isHard ? 74 : isEasy ? 50 : 64)) {
        if (d < hpd) {
          hpd = d;
          hpk = k;
        }
      }
    }

    const fleeForHealth =
      hpk && p.hp < (isHard ? 52 : isEasy ? 30 : 44) && hpd < (isHard ? 680 : isEasy ? 380 : 480);
    if (fleeForHealth) {
      p.ai.goal = hpk;
    } else if (needsGun) {
      const meleeEngageDist = isEasy ? 105 : isHard ? 88 : 96;
      if (wpk && (!en || ed > meleeEngageDist)) {
        p.ai.goal = wpk;
      } else if (en && ed <= meleeEngageDist) {
        p.ai.goal = en;
      } else {
        p.ai.goal = hpk ?? en;
      }
    } else if (en) {
      const wantsUpgradeSwap =
        canSwapUpgrade &&
        wpk &&
        ((p.ammo <= 2 && wpd < 360 && (!isEasy || ctx.rng.next() < 0.35)) ||
          (!isEasy &&
            weaponTier(wpk.w) >= curTier + 1.5 &&
            wpk.ammo >= 3 &&
            wpd < (isHard ? 260 : 180) &&
            ed > 180));
      if (wantsUpgradeSwap) {
        p.ai.goal = wpk;
      } else {
        p.ai.goal = en;
      }
    } else {
      p.ai.goal = wpk ?? hpk;
    }

    const strafeFlipChance = isHard ? 0.44 : isEasy ? 0.18 : 0.32;
    if (ctx.rng.next() < strafeFlipChance) {
      p.ai.strafe = p.ai.strafe > 0 ? -1 : 1;
    }
    if (Math.abs(p.x - p.ai.patrolX) < 60) {
      p.ai.patrolX = randRange(ctx.rng, 120, ctx.mapW - 120);
    }
  }

  const goal = p.ai.goal;
  const en = p.ai.target;
  if (!goal) {
    const pdx = p.ai.patrolX - p.x;
    inp.mx = Math.abs(pdx) > 30 ? Math.sign(pdx) : p.ai.strafe;
    inp.fire = false;
    inp.aimMode = 'auto';
    return;
  }

  if (p.weapon && p.ammo <= 0 && p.fireCd <= 0) {
    inp.pick = true;
  }

  const dx = goal.x - p.x;
  const dy = goal.y - p.y;
  const dist = Math.hypot(dx, dy);
  const isPick = isPickupGoal(goal);
  const centerPickDist = isPick ? Math.hypot(goal.x - p.x, goal.y - (p.y - 26)) : Infinity;
  const w = p.weapon && p.ammo > 0 ? WEAPONS[p.weapon] : null;
  const hasClearToEn = en ? ctx.los(p.x, p.y - AIM_Y, en.x, en.y - 28) : false;

  let mx = 0;
  if (isPick) {
    mx = Math.abs(dx) > 10 ? Math.sign(dx) : 0;
  } else if (!w) {
    if (en && Math.abs(dx) > 20) mx = Math.sign(dx);
    else mx = p.ai.strafe;
  } else {
    let wantMin = 150;
    let wantMax = 340;
    switch (w.key) {
      case 'shotgun':
        wantMin = 92;
        wantMax = 185;
        break;
      case 'uzi':
        wantMin = 128;
        wantMax = 240;
        break;
      case 'pistol':
        wantMin = 185;
        wantMax = 320;
        break;
      case 'rifle':
        wantMin = 230;
        wantMax = 410;
        break;
      case 'rocket':
        wantMin = isHard ? 245 : 195;
        wantMax = 460;
        break;
      case 'sniper':
        wantMin = isHard ? 390 : 320;
        wantMax = 620;
        break;
    }

    // Hurt Normal/Hard bots keep extra breathing room against armed foes
    const cautious = !isEasy && p.hp < (isHard ? 42 : 34) && Boolean(en?.weapon);
    if (cautious && w.key !== 'shotgun') {
      wantMin += 75;
    }

    if (!hasClearToEn) {
      mx = Math.abs(dx) > 28 ? Math.sign(dx) : p.ai.strafe;
    } else if (dist > wantMax) {
      mx = Math.sign(dx);
    } else if (dist < wantMin && (en?.weapon || w.key === 'rocket')) {
      mx = -Math.sign(dx || p.ai.strafe);
    } else {
      mx = p.ai.strafe;
    }

    if (p.x < 70 && mx < 0) {
      mx = 1;
      p.ai.strafe = 1;
    } else if (p.x > ctx.mapW - 70 && mx > 0) {
      mx = -1;
      p.ai.strafe = -1;
    }
  }

  let fleeingBarrel = false;
  if (!isEasy) {
    for (const b of ctx.barrels) {
      if (!b.alive && b.fuse > 0) {
        const bd = Math.hypot(p.x - b.x, p.y - b.y);
        if (bd < BARREL_BLAST_RADIUS + 28) {
          mx = p.x >= b.x ? 1 : -1;
          p.ai.strafe = mx >= 0 ? 1 : -1;
          fleeingBarrel = true;
          if (p.onGround && p.rollCd <= 0 && bd < BARREL_BLAST_RADIUS * 0.92) inp.roll = true;
          break;
        }
      }
    }
  }

  // Dodge locked-on homing rockets — decided ONCE per rocket (easy: 8%, normal: 34%, hard: 72%)
  const dodgeChance = isEasy ? 0.08 : isHard ? 0.72 : 0.34;
  let actedOnRocket = false;
  for (const b of ctx.bullets) {
    if (b.type !== 'rocket' || b.targetId !== p.id) continue;
    const distR = Math.hypot(p.x - b.x, p.y - AIM_Y - b.y);
    if (distR >= 340) continue;
    let decided = p.ai.decidedRockets;
    if (!decided) {
      decided = new WeakMap<BulletState, boolean>();
      p.ai.decidedRockets = decided;
    }
    let shouldDodge = decided.get(b);
    if (shouldDodge === undefined) {
      shouldDodge = ctx.rng.next() < dodgeChance;
      decided.set(b, shouldDodge);
    }
    if (!shouldDodge || actedOnRocket) continue;
    if (p.onGround && p.rollCd <= 0) {
      inp.roll = true;
      mx = p.x >= b.x ? 1 : -1;
      p.ai.strafe = mx >= 0 ? 1 : -1;
      actedOnRocket = true;
    } else if (distR < 260 && p.onGround && p.rollT <= 0 && p.ai.jumpT <= 0) {
      inp.jump = true;
      p.ai.jumpT = 0.55;
      actedOnRocket = true;
    }
  }

  if (p.ai.turnT > 0 && !fleeingBarrel && !actedOnRocket) mx = p.ai.strafe;

  // Hard unarmed bots can roll in to close distance on a gun holder and disarm them
  if (isHard && !isPick && !w && en?.weapon && dist > 95 && dist < 195 && Math.abs(dy) < 42 && p.onGround && p.rollCd <= 0 && !actedOnRocket) {
    if (ctx.rng.next() < 0.06) {
      inp.roll = true;
      mx = Math.sign(dx || p.facing);
    }
  }

  inp.mx = mx;

  if (p.onGround && p.ai.jumpT <= 0 && !inp.jump) {
    if (p.onOneWay && dy > 66 && Math.abs(dx) < 320) {
      inp.down = true;
      inp.jump = true;
      p.ai.jumpT = 0.6;
    } else {
      let jump = false;
      let nextCd = 0.7;
      if (dy < -58 && Math.abs(dx) < 300) {
        jump = true;
        nextCd = 0.68 + ctx.rng.next() * 0.25;
      } else if (
        w?.key === 'sniper' &&
        !isEasy &&
        p.y > ctx.mapH - 220 &&
        ctx.rng.next() < 0.04
      ) {
        jump = true;
        nextCd = 1.05;
      } else if (
        !isPick &&
        !hasClearToEn &&
        Math.abs(dx) < 360 &&
        ctx.rng.next() < (isHard ? 0.1 : 0.03)
      ) {
        jump = true;
        nextCd = 0.88;
      } else if (
        isHard &&
        !isPick &&
        hasClearToEn &&
        en?.input.fire &&
        ctx.rng.next() < 0.032
      ) {
        jump = true;
        nextCd = 1.05;
      }

      const aheadX = p.x + Math.sign(mx || p.facing) * 38;
      for (const t of ctx.solids) {
        if (aheadX > t.x - 6 && aheadX < t.x + t.w + 6 && p.y > t.y + 8 && p.y - PH < t.y + t.h) {
          jump = true;
          nextCd = 0.56;
          break;
        }
      }
      if (jump) {
        inp.jump = true;
        p.ai.jumpT = nextCd;
      }
    }
  }

  const turnSpeed = isHard ? 16.5 : isEasy ? 4.8 : 9.2;

  if (isPick) {
    const wantsPickup =
      goal.kind === 'health' ||
      !p.weapon ||
      p.ammo <= 0 ||
      (p.ai.swapCd <= 0 &&
        goal.id !== p.ai.lastDroppedPickupId &&
        ((p.ammo <= 2 && goal.ammo > Math.max(p.ammo + 3, 4)) ||
          (!isEasy && weaponTier(goal.w) >= curTier + 1.5 && goal.ammo >= 3)));
    if (centerPickDist < PICKUP_INTERACT_RADIUS - 4 && wantsPickup) {
      inp.pick = true;
    }
    inp.fire = false;
    inp.aimMode = 'auto';
    if (en) {
      const lookAng = ang(p.x, p.y - AIM_Y, en.x, en.y - 28);
      p.ai.smoothAim =
        p.ai.smoothAim === undefined || !Number.isFinite(p.ai.smoothAim)
          ? lookAng
          : approachAngle(p.ai.smoothAim, lookAng, turnSpeed * dt);
      p.aim = p.ai.smoothAim;
      const enDist = Math.hypot(en.x - p.x, en.y - p.y);
      if (!p.weapon && enDist < 58 && Math.abs(en.y - p.y) < 54 && p.punchCd <= 0) {
        inp.punch = true;
      }
    }
    return;
  }

  if (en) {
    const ex = en.x;
    const ey = en.y - 28;
    let aimX = ex;
    let aimY = ey;
    let hasShotTarget = hasClearToEn;
    let shootingBarrel = false;

    if (w && !isEasy) {
      for (const b of ctx.barrels) {
        if (!b.alive) continue;
        const enemyToBarrel = Math.hypot(en.x - b.x, en.y - 24 - (b.y - 22));
        const selfToBarrel = Math.hypot(p.x - b.x, p.y - 24 - (b.y - 22));
        if (
          enemyToBarrel < BARREL_BLAST_RADIUS * 0.92 &&
          selfToBarrel > BARREL_BLAST_RADIUS * 1.08 &&
          selfToBarrel < w.range * 1.35 &&
          ctx.los(p.x, p.y - AIM_Y, b.x, b.y - 22) &&
          (isHard || ctx.rng.next() < 0.55)
        ) {
          aimX = b.x;
          aimY = b.y - 22;
          hasShotTarget = true;
          shootingBarrel = true;
          break;
        }
      }
    }

    const shotDist = Math.hypot(aimX - p.x, aimY - (p.y - AIM_Y));
    const errScale = isHard ? 0.78 : isEasy ? 1.25 : 1.0;
    const err = (ctx.rng.next() - 0.5) * D.err * errScale * (1 + shotDist / 840);
    const lead = w ? shotDist / w.spd : 0;
    if (!shootingBarrel && w) {
      const leadMult = isHard ? 0.98 : isEasy ? 0.25 : 0.74;
      aimX += en.vx * lead * leadMult;
      aimY += en.vy * lead * (isHard ? 0.58 : isEasy ? 0.15 : 0.42);
    }
    if (w?.rocket && !isEasy) {
      const g = w.gravity ?? ROCKET_GRAVITY;
      aimY -= 0.5 * g * lead * lead * (isHard ? 1.0 : 0.72);
    }

    const targetAim = ang(p.x, p.y - AIM_Y, aimX, aimY) + err;
    p.ai.smoothAim =
      p.ai.smoothAim === undefined || !Number.isFinite(p.ai.smoothAim)
        ? targetAim
        : approachAngle(p.ai.smoothAim, targetAim, turnSpeed * dt);

    inp.aimMode = 'stick';
    inp.aim = p.ai.smoothAim;

    let allyBlocking = false;
    if (ctx.settings.teamMode && !isEasy && w) {
      const aimCos = Math.cos(inp.aim);
      const aimSin = Math.sin(inp.aim);
      for (const a of ctx.players) {
        if (a === p || !a.alive || !ctx.areTeammates(p, a)) continue;
        const ax = a.x - p.x;
        const ay = a.y - 28 - (p.y - AIM_Y);
        const proj = ax * aimCos + ay * aimSin;
        if (proj > 12 && proj < shotDist - 24) {
          const perp = Math.abs(-ax * aimSin + ay * aimCos);
          if (perp < 28) {
            allyBlocking = true;
            break;
          }
        }
      }
    }

    if (p.weapon && p.ammo > 0 && w) {
      const rocketTooClose = w.rocket && shotDist < 155 && !isEasy;
      const aimAligned = Math.abs(wrapAngle(inp.aim - targetAim)) < (isHard ? 0.34 : isEasy ? 0.52 : 0.42);
      if (
        hasShotTarget &&
        aimAligned &&
        !allyBlocking &&
        !rocketTooClose &&
        shotDist < w.range * 1.48 &&
        p.ai.fireT <= 0
      ) {
        inp.fire = true;
        const pauseChance = w.key === 'rifle' || w.key === 'uzi' ? (isHard ? 0.18 : isEasy ? 0.48 : 0.3) : isHard ? 0.22 : isEasy ? 0.52 : 0.36;
        if (ctx.rng.next() < pauseChance) {
          p.ai.fireT = D.react * randRange(ctx.rng, 0.55, 1.25);
        }
      } else {
        inp.fire = false;
      }
    } else if (!p.weapon) {
      inp.fire = false;
      const punchChance = isEasy ? 0.48 : isHard ? 0.94 : 0.75;
      if (dist < 62 && Math.abs(en.y - p.y) < 56 && p.punchCd <= 0 && ctx.rng.next() < punchChance) {
        inp.punch = true;
      }
    } else {
      inp.fire = false;
      if (p.fireCd <= 0) inp.pick = true;
    }

    if (p.rollCd <= 0 && p.onGround) {
      let incoming = false;
      let rocketNear = false;
      for (const b of ctx.bullets) {
        if (b.own === p.id || ctx.areTeammates(p, ctx.byId(b.own))) continue;
        // Locked homing rockets already made their once-per-rocket dodge decision above
        if (b.type === 'rocket' && b.targetId === p.id) continue;
        const bx = p.x - b.x;
        const by = p.y - 28 - b.y;
        const bd = Math.hypot(bx, by);
        if (bd < (b.type === 'rocket' ? 250 : 200) && bx * b.vx + by * b.vy > 0) {
          incoming = true;
          if (b.type === 'rocket') rocketNear = true;
          break;
        }
      }
      const dodgeChance = isEasy
        ? 0.035
        : isHard
          ? rocketNear
            ? 0.3
            : 0.18
          : rocketNear
            ? 0.18
            : 0.1;
      if (
        (incoming && ctx.rng.next() < dodgeChance * D.aggr * 1.35) ||
        (!isEasy && dist < 280 && en.input.fire && ctx.rng.next() < 0.022 * D.aggr)
      ) {
        inp.roll = true;
      }
    }
  } else {
    inp.fire = false;
    inp.aimMode = 'auto';
  }
}
