import { describe, expect, it } from 'vitest';
import {
  DROP_WEIGHTS,
  FIXED_STEP,
  MAPS,
  Match,
  PLAYER_MAX_HP,
  WEAPONS,
  WKEYS,
  createSeededRng,
  type Clock,
} from '@drop-or-die/game-core';
import { safeSettings } from '@drop-or-die/shared';

function makeClock(start = 1000): { clock: Clock; advance: (ms: number) => void } {
  let now = start;
  return {
    clock: { now: () => now },
    advance: (ms: number) => {
      now += ms;
    },
  };
}

function makePlayers() {
  return [
    { id: 'p1', name: 'A', color: '#ffb020', ci: 0, bot: false },
    { id: 'p2', name: 'B', color: '#22e0ff', ci: 1, bot: false },
  ];
}

describe('arena content: weapons and KULE map', () => {
  it('defines 6 ranged weapons with realistic stats and drops', () => {
    expect(WKEYS).toHaveLength(6);
    expect(WKEYS).not.toContain('axe');
    expect(DROP_WEIGHTS).not.toContain('axe');
    expect(DROP_WEIGHTS).not.toContain('grenade');
    expect(WEAPONS.pistol).toMatchObject({ dmg: 16, rof: 0.4, ammo: 12, spd: 1020, pel: 1 });
    expect(WEAPONS.uzi).toMatchObject({ dmg: 7, rof: 0.095, ammo: 28, spd: 980, pel: 1 });
    expect(WEAPONS.shotgun).toMatchObject({ dmg: 7, rof: 0.82, ammo: 6, spd: 900, pel: 7 });
    expect(WEAPONS.rifle).toMatchObject({ dmg: 11, rof: 0.175, ammo: 24, spd: 1220, pel: 1 });
    expect(WEAPONS.rocket).toMatchObject({
      dmg: 38,
      rof: 1.45,
      ammo: 3,
      spd: 680,
      rocket: true,
    });
    expect(WEAPONS.sniper).toMatchObject({ dmg: 58, rof: 1.35, ammo: 5, spd: 1580, snd: 'sniper' });
  });

  it('includes a valid KULE tower map and keeps all barrels away from spawns on every map', () => {
    const kule = MAPS[3];
    expect(kule).toBeDefined();
    expect(kule?.name).toBe('KULE');
    expect(kule?.pit).toBe(true);
    expect(kule?.tiles.length).toBeGreaterThanOrEqual(8);
    expect(kule?.spawns.length).toBeGreaterThanOrEqual(6);
    expect(kule?.wspawn.length).toBeGreaterThanOrEqual(6);
    expect(kule?.barrels.length).toBeGreaterThanOrEqual(2);

    for (const map of MAPS) {
      for (const [bx, by] of map.barrels) {
        for (const [sx, sy] of map.spawns) {
          const dist = Math.hypot(bx - sx, by - sy);
          expect(dist, `${map.name} barrel (${bx},${by}) too close to spawn (${sx},${sy})`).toBeGreaterThanOrEqual(80);
        }
      }
    }
  });

  it('sniper fires high-speed high-damage bullet', () => {
    const { clock } = makeClock();
    const match = new Match(0, safeSettings({ map: 0, barrels: false }), makePlayers(), {
      rng: createSeededRng(10),
      clock,
    });
    const p1 = match.byId('p1')!;
    const p2 = match.byId('p2')!;
    p1.x = 630;
    p1.y = 820;
    p1.invT = 0;
    p1.weapon = 'sniper';
    p1.ammo = WEAPONS.sniper.ammo;
    p1.aim = 0;
    p2.x = 920;
    p2.y = 820;
    p2.invT = 0;
    match.phase = 'playing';

    match.shoot(p1);
    expect(match.bullets).toHaveLength(1);
    expect(Math.hypot(match.bullets[0]!.vx, match.bullets[0]!.vy)).toBeCloseTo(1580, 0);

    for (let i = 0; i < 25 && p2.hp === PLAYER_MAX_HP; i++) {
      match.stepBullets(FIXED_STEP);
    }
    expect(p2.hp).toBe(PLAYER_MAX_HP - WEAPONS.sniper.dmg);
  });
});
