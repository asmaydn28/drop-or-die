import { AIM_Y, WEAPONS, type Match } from '@drop-or-die/game-core';
import { createDefaultInput, type InputState } from '@drop-or-die/shared';
import { computeTouchInput, type ControlSettings, type TouchInputSource } from '../controls';

export interface LocalInputEdges {
  jump: boolean;
  punch: boolean;
  pick: boolean;
  roll: boolean;
}

export interface LocalInputContext {
  match: Match;
  localId: string;
  keys: ReadonlySet<string>;
  codes: ReadonlySet<string>;
  edges: LocalInputEdges;
  mouseDown: boolean;
  mouseRightDown: boolean;
  mouseActive: boolean;
  mouseX: number;
  mouseY: number;
  touchInput: TouchInputSource | null;
  controlSettings: ControlSettings;
  screenToWorld: ((x: number, y: number) => { x: number; y: number }) | null;
}

export interface ResolvedLocalInput {
  input: InputState;
  mouseActive: boolean;
}

/**
 * Pure input resolver unifying keyboard, mobile dual-stick + aim assist,
 * and PC mouse (left-click manual aim, right-click auto-aim & fire).
 */
export function resolveLocalInput(ctx: LocalInputContext): ResolvedLocalInput {
  const inp = createDefaultInput();
  const me = ctx.match.byId(ctx.localId);
  let mouseActive = ctx.mouseActive;

  // Keyboard movement
  const left =
    ctx.keys.has('a') ||
    ctx.codes.has('KeyA') ||
    ctx.keys.has('arrowleft') ||
    ctx.codes.has('ArrowLeft');
  const right =
    ctx.keys.has('d') ||
    ctx.codes.has('KeyD') ||
    ctx.keys.has('arrowright') ||
    ctx.codes.has('ArrowRight');
  const downKey =
    ctx.keys.has('s') ||
    ctx.codes.has('KeyS') ||
    ctx.keys.has('arrowdown') ||
    ctx.codes.has('ArrowDown');
  const jumpHeld =
    ctx.codes.has('Space') ||
    ctx.keys.has(' ') ||
    ctx.codes.has('KeyW') ||
    ctx.keys.has('w') ||
    ctx.codes.has('ArrowUp') ||
    ctx.keys.has('arrowup');

  inp.mx = (left ? -1 : 0) + (right ? 1 : 0);
  inp.down = downKey;
  inp.fire = ctx.mouseDown || ctx.mouseRightDown || ctx.keys.has('j') || ctx.codes.has('KeyJ');
  inp.jump = ctx.edges.jump || (jumpHeld && !downKey && Boolean(me?.onGround));
  inp.punch = ctx.edges.punch;
  inp.pick = ctx.edges.pick;
  inp.roll = ctx.edges.roll;

  // Touch override
  let touchAimUsed = false;
  if (ctx.touchInput) {
    const hasTouchActive =
      ctx.touchInput.moveActive ||
      ctx.touchInput.aimActive ||
      ctx.touchInput.edgeJump ||
      ctx.touchInput.edgePunch ||
      ctx.touchInput.edgePick ||
      ctx.touchInput.edgeRoll ||
      ctx.touchInput.manualFire;
    if (hasTouchActive) {
      const ti = computeTouchInput(ctx.touchInput, ctx.controlSettings);
      inp.mx = ti.mx;
      inp.down = ti.down;
      if (ti.jump) inp.jump = true;
      if (ti.punch) inp.punch = true;
      if (ti.pick) inp.pick = true;
      if (ti.roll) inp.roll = true;
      if (ti.aimMode === 'stick') {
        let aimAngle = ti.aim;
        if (ctx.controlSettings.aimAssist && me) {
          const maxCone = 0.24; // ~14° gentle cone
          const maxDist = me.weapon ? WEAPONS[me.weapon].range * 1.15 : 320;
          let bestDiff = maxCone;
          let bestAngle: number | null = null;
          for (const o of ctx.match.players) {
            if (o === me || !o.alive || ctx.match.areTeammates(me, o)) continue;
            const dx = o.x - me.x;
            const dy = o.y - AIM_Y - (me.y - AIM_Y);
            const dist = Math.hypot(dx, dy);
            if (dist > maxDist) continue;
            const targetAngle = Math.atan2(dy, dx);
            let diff = targetAngle - aimAngle;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            if (
              Math.abs(diff) < Math.abs(bestDiff) &&
              ctx.match.los(me.x, me.y - AIM_Y, o.x, o.y - AIM_Y)
            ) {
              bestDiff = diff;
              bestAngle = targetAngle;
            }
          }
          if (bestAngle !== null) {
            aimAngle = aimAngle + bestDiff * 0.55;
          }
        }
        inp.aim = aimAngle;
        inp.aimMode = 'stick';
        if (ti.fire) inp.fire = true;
        mouseActive = false;
        touchAimUsed = true;
      } else if (ti.aimMode === 'auto') {
        inp.aimMode = 'auto';
        mouseActive = false;
        if (ti.fire) inp.fire = true;
        touchAimUsed = true;
      } else if (ti.fire) {
        inp.aimMode = 'auto';
        inp.fire = true;
        mouseActive = false;
        touchAimUsed = true;
      }
    }
  }

  // PC controls:
  // - Right-click held (without left-click): auto-aim nearest enemy in weapon range & fire!
  // - Left-click or moving mouse: manual cursor aim & fire
  if (!touchAimUsed) {
    if (ctx.mouseRightDown && !ctx.mouseDown) {
      inp.aimMode = 'auto';
      inp.fire = true;
    } else if (mouseActive && me && ctx.screenToWorld) {
      const worldPt = ctx.screenToWorld(ctx.mouseX, ctx.mouseY);
      inp.ax = worldPt.x;
      inp.ay = worldPt.y;
      inp.aimMode = 'mouse';
      inp.aim = Math.atan2(worldPt.y - (me.y - AIM_Y), worldPt.x - me.x);
    }
  }

  return { input: inp, mouseActive };
}

export function clearTouchSourceEdges(touchInput: TouchInputSource | null): void {
  if (!touchInput) return;
  touchInput.edgeJump = false;
  touchInput.edgePunch = false;
  touchInput.edgePick = false;
  touchInput.edgeRoll = false;
}
