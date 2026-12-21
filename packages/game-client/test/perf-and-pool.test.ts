import { describe, expect, it, vi } from 'vitest';
import { PerfMonitor, SlotPool } from '@drop-or-die/game-client';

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
