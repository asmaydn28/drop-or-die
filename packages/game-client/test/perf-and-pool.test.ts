import { describe, expect, it, vi } from 'vitest';
import {
  computeAttackerAngle,
  drawDirectionalHitIndicator,
  PerfMonitor,
  SlotPool,
} from '@drop-or-die/game-client';
import { createSeededRng, Match } from '@drop-or-die/game-core';

describe('SlotPool', () => {
  it('allocates within fixed capacity and reuses released slots', () => {
    const pool = new SlotPool(3, (i) => ({ id: i, active: false }));
    expect(pool.capacity).toBe(3);
    expect(pool.countActive()).toBe(0);

    const a = pool.acquire();
    const b = pool.acquire();
    const c = pool.acquire();
    expect(pool.countActive()).toBe(3);
    expect(new Set([a.id, b.id, c.id]).size).toBe(3);

    a.active = false;
    const reused = pool.acquire();
    expect(reused).toBe(a);
    expect(pool.countActive()).toBe(3);
    expect(pool.items.length).toBe(3);
  });

  it('wraps oldest slot on overflow without growing array length', () => {
    const pool = new SlotPool(3, (i) => ({ id: i, active: false }));
    const first = pool.acquire();
    pool.acquire();
    pool.acquire();
    expect(pool.countActive()).toBe(3);

    const wrapped = pool.acquire();
    expect(wrapped).toBe(first);
    expect(pool.capacity).toBe(3);
    expect(pool.items.length).toBe(3);
  });

  it('respects maxActive limit and clears active items via callback', () => {
    const pool = new SlotPool(5, (i) => ({ id: i, active: false }));
    pool.acquire(2);
    pool.acquire(2);
    pool.acquire(2);
    expect(pool.countActive()).toBe(2);

    const onRelease = vi.fn();
    pool.clear(onRelease);
    expect(onRelease).toHaveBeenCalledTimes(2);
    expect(pool.countActive()).toBe(0);
  });
});

describe('PerfMonitor', () => {
  it('starts at full resolution scale and normal FX mode', () => {
    const pm = new PerfMonitor('auto');
    expect(pm.resolutionScale).toBe(1);
    expect(pm.lowFx).toBe(false);
    expect(pm.fps).toBe(60);
  });

  it('steps down resolution on sustained low FPS and enables lowFx on critical FPS', () => {
    const pm = new PerfMonitor('auto');

    // ~25 FPS (40ms per frame) sustained
    let sawResChange = false;
    for (let i = 0; i < 120; i++) {
      const m = pm.recordFrame(0.04);
      if (m.resolutionChanged) sawResChange = true;
    }

    expect(sawResChange).toBe(true);
    expect(pm.resolutionScale).toBeLessThan(1);
    expect(pm.lowFx).toBe(true);
  });

  it('recovers resolution scale and exits lowFx on sustained 60 FPS', () => {
    const pm = new PerfMonitor('auto');

    for (let i = 0; i < 120; i++) {
      pm.recordFrame(0.04);
    }
    const lowScale = pm.resolutionScale;
    expect(pm.lowFx).toBe(true);

    // Sustained 60 FPS (~16.6ms per frame)
    for (let i = 0; i < 900; i++) {
      pm.recordFrame(1 / 60);
    }

    expect(pm.resolutionScale).toBeGreaterThan(lowScale);
    expect(pm.lowFx).toBe(false);
  });

  it('respects manual high and low overrides and handles invalid dt safely', () => {
    const pm = new PerfMonitor('auto');
    pm.setMode('low');
    expect(pm.lowFx).toBe(true);

    pm.setMode('high');
    expect(pm.lowFx).toBe(false);
    expect(pm.resolutionScale).toBe(1);

    const res = pm.recordFrame(Number.NaN);
    expect(Number.isFinite(res.fps)).toBe(true);
    expect(Number.isFinite(res.frameMs)).toBe(true);

    const resNeg = pm.recordFrame(-5);
    expect(Number.isFinite(resNeg.fps)).toBe(true);

    const resHuge = pm.recordFrame(999);
    expect(resHuge.frameMs).toBeGreaterThan(0);
  });
});

describe('computeAttackerAngle', () => {
  it('points toward attacker across cardinal and diagonal hit angles', () => {
    // Hit traveling right (attacker is to the LEFT -> PI)
    expect(Math.cos(computeAttackerAngle(0))).toBeCloseTo(-1, 5);
    expect(Math.sin(computeAttackerAngle(0))).toBeCloseTo(0, 5);

    // Hit traveling left (attacker is to the RIGHT -> 0)
    expect(Math.cos(computeAttackerAngle(Math.PI))).toBeCloseTo(1, 5);
    expect(Math.sin(computeAttackerAngle(Math.PI))).toBeCloseTo(0, 5);

    // Hit traveling UP (attacker is BELOW -> +PI/2 in screen coords)
    expect(Math.cos(computeAttackerAngle(-Math.PI / 2))).toBeCloseTo(0, 5);
    expect(Math.sin(computeAttackerAngle(-Math.PI / 2))).toBeCloseTo(1, 5);

    // Hit traveling DOWN (attacker is ABOVE -> -PI/2 in screen coords)
    expect(Math.cos(computeAttackerAngle(Math.PI / 2))).toBeCloseTo(0, 5);
    expect(Math.sin(computeAttackerAngle(Math.PI / 2))).toBeCloseTo(-1, 5);

    // Hit traveling UP-RIGHT (attacker is BELOW-LEFT -> +3*PI/4)
    const diag = computeAttackerAngle(-Math.PI / 4);
    expect(Math.cos(diag)).toBeCloseTo(-Math.SQRT1_2, 5);
    expect(Math.sin(diag)).toBeCloseTo(Math.SQRT1_2, 5);

    // Hit traveling UP-LEFT (attacker is BELOW-RIGHT -> +PI/4)
    const diagR = computeAttackerAngle((-3 * Math.PI) / 4);
    expect(Math.cos(diagR)).toBeCloseTo(Math.SQRT1_2, 5);
    expect(Math.sin(diagR)).toBeCloseTo(Math.SQRT1_2, 5);

    // Invalid input safely defaults to 0
    expect(computeAttackerAngle(Number.NaN)).toBe(0);
  });

  it('draws arc and chevron on the correct screen edge for real Match hits (bullets, rocket, punch, boom)', () => {
    const viewW = 1280;
    const viewH = 720;
    const cx = viewW / 2;
    const cy = viewH / 2;

    const recordDraw = (angle: number) => {
      const arcs: Array<{ start: number; end: number }> = [];
      const moves: Array<{ x: number; y: number }> = [];
      const gfx = {
        lineStyle: vi.fn(),
        fillStyle: vi.fn(),
        beginPath: vi.fn(),
        arc: (_x: number, _y: number, _r: number, start: number, end: number) => {
          arcs.push({ start, end });
        },
        strokePath: vi.fn(),
        moveTo: (x: number, y: number) => {
          moves.push({ x, y });
        },
        lineTo: vi.fn(),
        closePath: vi.fn(),
        fillPath: vi.fn(),
      };
      drawDirectionalHitIndicator(gfx as never, viewW, viewH, 1, angle, 1);
      const mid = (arcs[0]!.start + arcs[0]!.end) / 2;
      const tip = moves[0]!;
      return { mid, dx: tip.x - cx, dy: tip.y - cy };
    };

    const createMatch = () => {
      const match = new Match(
        0,
        { wins: 3, roundTime: 60, diff: 'normal', bots: 1 },
        [
          { id: 'victim', name: 'V', color: '#00ff88', ci: 0, bot: false, host: true, ready: true },
          { id: 'shooter', name: 'S', color: '#ff4444', ci: 1, bot: false, host: false, ready: true },
        ],
        { rng: createSeededRng(7) },
      );
      match.phase = 'playing';
      const victim = match.byId('victim')!;
      const shooter = match.byId('shooter')!;
      victim.x = 600;
      victim.y = 300;
      victim.vx = 0;
      victim.vy = 0;
      victim.invT = 0;
      victim.hp = 100;
      shooter.x = 1100;
      shooter.y = 300;
      shooter.invT = 0;
      shooter.hp = 100;
      match.events.length = 0;
      return { match, victim, shooter };
    };

    const runBulletFrom = (sx: number, sy: number, vx: number, vy: number, type: 'bullet' | 'rocket' = 'bullet') => {
      const { match } = createMatch();
      match.bullets.push({
        x: sx,
        y: sy,
        vx,
        vy,
        dmg: 20,
        own: 'shooter',
        life: 2,
        type,
        c: '#ffd166',
        ci: 1,
        ...(type === 'rocket' ? { blastRadius: 120, blastDamage: 40, gravity: 0 } : {}),
      });
      for (let i = 0; i < 20; i++) {
        match.stepBullets(1 / 60);
        const hitEv = match.events.find((e) => e.t === 'hit');
        if (hitEv && hitEv.t === 'hit') {
          return recordDraw(computeAttackerAngle(hitEv.dir));
        }
      }
      throw new Error('Expected hit event');
    };

    // Shot from BELOW -> arc & chevron at BOTTOM (dx ~ 0, dy > 0)
    const fromBelow = runBulletFrom(600, 360, 0, -900);
    expect(Math.cos(fromBelow.mid)).toBeCloseTo(0, 4);
    expect(Math.sin(fromBelow.mid)).toBeCloseTo(1, 4);
    expect(Math.abs(fromBelow.dx)).toBeLessThan(1);
    expect(fromBelow.dy).toBeGreaterThan(100);

    // Direct center ROCKET from BELOW -> still BOTTOM
    const rocketBelow = runBulletFrom(600, 330, 0, -900, 'rocket');
    expect(Math.abs(rocketBelow.dx)).toBeLessThan(1);
    expect(rocketBelow.dy).toBeGreaterThan(100);

    // Shot from ABOVE -> arc & chevron at TOP (dx ~ 0, dy < 0)
    const fromAbove = runBulletFrom(600, 220, 0, 900);
    expect(Math.abs(fromAbove.dx)).toBeLessThan(1);
    expect(fromAbove.dy).toBeLessThan(-100);

    // Shot from LEFT -> LEFT (dx < 0, dy ~ 0)
    const fromLeft = runBulletFrom(540, 274, 900, 0);
    expect(fromLeft.dx).toBeLessThan(-100);
    expect(Math.abs(fromLeft.dy)).toBeLessThan(1);

    // Shot from RIGHT -> RIGHT (dx > 0, dy ~ 0)
    const fromRight = runBulletFrom(660, 274, -900, 0);
    expect(fromRight.dx).toBeGreaterThan(100);
    expect(Math.abs(fromRight.dy)).toBeLessThan(1);

    // Shot from BELOW-LEFT -> BOTTOM-LEFT (dx < 0, dy > 0)
    const fromBelowLeft = runBulletFrom(540, 334, 650, -650);
    expect(fromBelowLeft.dx).toBeLessThan(-50);
    expect(fromBelowLeft.dy).toBeGreaterThan(50);

    // Shot from BELOW-RIGHT -> BOTTOM-RIGHT (dx > 0, dy > 0)
    const fromBelowRight = runBulletFrom(660, 334, -650, -650);
    expect(fromBelowRight.dx).toBeGreaterThan(50);
    expect(fromBelowRight.dy).toBeGreaterThan(50);

    // Punch from BELOW -> BOTTOM
    {
      const { match, shooter } = createMatch();
      shooter.x = 575;
      shooter.y = 330;
      shooter.facing = 1;
      match.punch(shooter);
      const hitEv = match.events.find((e) => e.t === 'hit');
      expect(hitEv && hitEv.t === 'hit').toBe(true);
      if (hitEv && hitEv.t === 'hit') {
        const res = recordDraw(computeAttackerAngle(hitEv.dir));
        expect(res.dy).toBeGreaterThan(100);
      }
    }

    // Explosion from BELOW -> BOTTOM
    {
      const { match, shooter } = createMatch();
      match.explode(600, 380, 180, 40, shooter, '#ff7a18', 'barrel');
      const hitEv = match.events.find((e) => e.t === 'hit');
      expect(hitEv && hitEv.t === 'hit').toBe(true);
      if (hitEv && hitEv.t === 'hit') {
        const res = recordDraw(computeAttackerAngle(hitEv.dir));
        expect(Math.abs(res.dx)).toBeLessThan(1);
        expect(res.dy).toBeGreaterThan(100);
      }
    }
  });
});
