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
    expect(WEAPONS.pistol).toMatchObject({ dmg: 22, rof: 0.44, ammo: 12, spd: 980, pel: 1 });
    expect(WEAPONS.uzi).toMatchObject({ dmg: 8, rof: 0.095, ammo: 32, spd: 960, pel: 1 });
    expect(WEAPONS.shotgun).toMatchObject({ dmg: 10, rof: 0.86, ammo: 6, spd: 880, pel: 7 });
    expect(WEAPONS.rifle).toMatchObject({ dmg: 20, rof: 0.145, ammo: 30, spd: 1200, pel: 1 });
    expect(WEAPONS.rocket).toMatchObject({
      dmg: 62,
      rof: 1.5,
      ammo: 3,
      spd: 660,
      rocket: true,
    });
    expect(WEAPONS.sniper).toMatchObject({ dmg: 78, rof: 1.38, ammo: 5, spd: 1520, snd: 'sniper' });
  });

  it('includes a valid KULE tower map', () => {
    const kule = MAPS[3];
    expect(kule).toBeDefined();
    expect(kule?.name).toBe('KULE');
    expect(kule?.pit).toBe(true);
    expect(kule?.tiles.length).toBeGreaterThanOrEqual(8);
    expect(kule?.spawns.length).toBeGreaterThanOrEqual(6);
    expect(kule?.wspawn.length).toBeGreaterThanOrEqual(6);
    expect(kule?.barrels.length).toBeGreaterThanOrEqual(2);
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
    expect(Math.hypot(match.bullets[0]!.vx, match.bullets[0]!.vy)).toBeCloseTo(1520, 0);

    for (let i = 0; i < 25 && p2.hp === PLAYER_MAX_HP; i++) {
      match.stepBullets(FIXED_STEP);
    }
    expect(p2.hp).toBe(PLAYER_MAX_HP - WEAPONS.sniper.dmg);
  });
});
