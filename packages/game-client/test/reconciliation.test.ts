import { describe, expect, it } from 'vitest';
import { PredictionBuffer, RemoteInterpolator } from '@drop-or-die/game-client';
import { createDefaultInput, type SnapshotPlayer } from '@drop-or-die/shared';

function makeSnapPlayer(x: number, y: number, vx = 0, aim = 0): SnapshotPlayer {
  return {
    i: 'r1',
    x,
    y,
    vx,
    vy: 0,
    hp: 100,
    a: aim,
    f: 1,
    al: 1,
    w: 0,
    am: 10,
    rl: 0,
    hu: 0,
    pu: 0,
    og: 1,
    k: 0,
    d: 0,
    sc: 0,
    dm: 0,
  };
}

describe('prediction buffer & remote interpolation', () => {
  it('records inputs, prunes acknowledged sequence numbers, and caps buffer', () => {
    const buf = new PredictionBuffer(5, 96);
    const s1 = buf.record({ ...createDefaultInput(), mx: 1 }, 1 / 60);
    const s2 = buf.record({ ...createDefaultInput(), mx: 1 }, 1 / 60);
    const s3 = buf.record({ ...createDefaultInput(), mx: -1 }, 1 / 60);
    expect([s1, s2, s3]).toEqual([1, 2, 3]);
    expect(buf.ack(2)).toHaveLength(1);
    expect(buf.ack(2)[0]?.seq).toBe(3);

    for (let i = 0; i < 10; i++) buf.record(createDefaultInput(), 1 / 60);
    expect(buf.getPendingCount()).toBe(5);
  });

  it('smooths small reconciliation errors and snaps large teleports', () => {
    const buf = new PredictionBuffer(30, 80);
    const soft = buf.applyCorrection(120, 500, 100, 500);
    expect(soft.snapped).toBe(false);
    expect(soft.corrX).toBe(20);

    buf.decay(0.2);
    expect(Math.abs(buf.corrX)).toBeLessThan(20);

    const hard = buf.applyCorrection(500, 500, 100, 500);
    expect(hard.snapped).toBe(true);
    expect(hard.corrX).toBe(0);
    expect(hard.corrY).toBe(0);
  });

  it('interpolates remote players smoothly and snaps across respawn jumps', () => {
    const interp = new RemoteInterpolator();
    interp.push(makeSnapPlayer(100, 500, 200, 0), 1000);
    interp.push(makeSnapPlayer(200, 500, 200, 0.4), 1100);

    // At renderNow=1150 with delayMs=100, targetTime=1050 (midpoint)
    const mid = interp.sample('r1', 1150, 100);
    expect(mid).not.toBeNull();
    expect(mid!.x).toBeCloseTo(150, 1);
    expect(mid!.aim).toBeCloseTo(0.2, 2);

    // Large teleport/respawn should snap directly instead of gliding through walls
    interp.push(makeSnapPlayer(900, 200, 0, 0), 1200);
    const jumped = interp.sample('r1', 1250, 100);
    expect(jumped?.x).toBe(900);
    expect(jumped?.y).toBe(200);
  });
});
