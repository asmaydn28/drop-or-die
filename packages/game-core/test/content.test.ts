import { describe, expect, it } from 'vitest';
import {
  DROP_WEIGHTS,
  FIXED_STEP,
  GUNGAME_ORDER,
  MAPS,
  Match,
  PLAYER_MAX_HP,
  WEAPONS,
  WKEYS,
  createSeededRng,
  type Clock,
} from '@drop-or-die/game-core';
import { COSTUMES, createDefaultInput, safeSettings } from '@drop-or-die/shared';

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
    { id: 'p1', name: 'A', color: '#ffb020', ci: 0, bot: false, costume: 'ninja' as const },
    { id: 'p2', name: 'B', color: '#22e0ff', ci: 1, bot: false, costume: 'robot' as const },
  ];
}

describe('Faz 4 content: weapons, KULE map, costumes, and Gun Game', () => {
  it('defines 8 weapons with dodgeable projectile speeds and excludes axe from ground drops', () => {
    expect(WKEYS).toHaveLength(8);
    expect(DROP_WEIGHTS).not.toContain('axe');
    expect(WEAPONS.pistol).toMatchObject({ dmg: 14, rof: 0.24, ammo: 16, spd: 920, pel: 1 });
    expect(WEAPONS.uzi).toMatchObject({ dmg: 8, rof: 0.08, ammo: 44, spd: 960, pel: 1 });
    expect(WEAPONS.shotgun).toMatchObject({ dmg: 9, rof: 0.68, ammo: 9, spd: 860, pel: 7 });
    expect(WEAPONS.rifle).toMatchObject({ dmg: 21, rof: 0.165, ammo: 26, spd: 1180, pel: 1 });
    expect(WEAPONS.rocket).toMatchObject({
      dmg: 54,
      rof: 1.18,
      ammo: 3,
      spd: 680,
      rocket: true,
    });
    expect(WEAPONS.sniper).toMatchObject({ dmg: 68, ammo: 5, spd: 1480 });
    expect(WEAPONS.grenade).toMatchObject({ bounce: true, blastRadius: 132, blastDamage: 60 });
    expect(WEAPONS.axe).toMatchObject({ melee: true, guaranteedDisarm: true, dmg: 48 });
  });

  it('includes 6 distinct costume silhouettes and valid KULE tower map', () => {
    expect(COSTUMES.map((c) => c.id)).toEqual([
      'soldier',
      'ninja',
      'pilot',
      'robot',
      'punk',
      'crown',
    ]);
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
    expect(Math.hypot(match.bullets[0]!.vx, match.bullets[0]!.vy)).toBeCloseTo(1480, 0);

    for (let i = 0; i < 25 && p2.hp === PLAYER_MAX_HP; i++) {
      match.stepBullets(FIXED_STEP);
    }
    expect(p2.hp).toBe(PLAYER_MAX_HP - WEAPONS.sniper.dmg);
  });

  it('grenade bounces off solid floor and explodes when fuse expires', () => {
    const { clock } = makeClock();
    const match = new Match(0, safeSettings({ map: 0, barrels: false }), makePlayers(), {
      rng: createSeededRng(11),
      clock,
    });
    const p1 = match.byId('p1')!;
    const p2 = match.byId('p2')!;
    p1.x = 200;
    p1.y = 820;
    p1.invT = 0;
    p1.weapon = 'grenade';
    p1.ammo = WEAPONS.grenade.ammo;
    p1.aim = 0.25;
    p2.x = 1450;
    p2.y = 820;
    p2.invT = 0;
    match.phase = 'playing';

    match.shoot(p1);
    expect(match.bullets[0]?.bounce).toBe(true);

    let bounced = false;
    let exploded = false;
    for (let i = 0; i < 140; i++) {
      match.events.length = 0;
      match.stepBullets(FIXED_STEP);
      if (match.events.some((e) => e.t === 'spark')) bounced = true;
      if (match.events.some((e) => e.t === 'boom')) {
        exploded = true;
        break;
      }
    }
    expect(bounced).toBe(true);
    expect(exploded).toBe(true);
    expect(match.bullets).toHaveLength(0);
  });

  it('axe melee hits close targets and guarantees disarm', () => {
    const { clock } = makeClock();
    const match = new Match(0, safeSettings({ map: 0, barrels: false }), makePlayers(), {
      rng: createSeededRng(12),
      clock,
    });
    const p1 = match.byId('p1')!;
    const p2 = match.byId('p2')!;
    p1.x = 400;
    p1.y = 820;
    p1.aim = 0;
    p1.weapon = 'axe';
    p1.ammo = WEAPONS.axe.ammo;
    p2.x = 440;
    p2.y = 820;
    p2.invT = 0;
    p2.weapon = 'rifle';
    p2.ammo = 20;
    match.phase = 'playing';

    match.shoot(p1);
    expect(p2.hp).toBe(PLAYER_MAX_HP - WEAPONS.axe.dmg);
    expect(p2.weapon).toBeNull();
    expect(match.events.some((e) => e.t === 'disarm')).toBe(true);
  });

  it('gungame progresses weapons on kill, heals +25, keeps infinite ammo, and ends match on final kill', () => {
    const { clock } = makeClock();
    const settings = safeSettings({ map: 0, barrels: false, mode: 'gungame', wins: 3 });
    const match = new Match(0, settings, makePlayers(), {
      rng: createSeededRng(13),
      clock,
    });
    const p1 = match.byId('p1')!;
    const p2 = match.byId('p2')!;
    expect(p1.weapon).toBe(GUNGAME_ORDER[0]);

    match.phase = 'playing';
    const startAmmo = p1.ammo;
    match.setInput('p1', { ...createDefaultInput(), fire: true });
    match.shoot(p1);
    expect(p1.ammo).toBe(startAmmo);

    for (let step = 1; step < GUNGAME_ORDER.length; step++) {
      p1.hp = 50;
      p2.alive = true;
      p2.hp = 10;
      match.kill(p2, p1, 'gun');
      expect(p1.weapon).toBe(GUNGAME_ORDER[step]);
      expect(p1.hp).toBe(75);
      expect(match.phase).toBe('playing');
    }

    p2.alive = true;
    p2.hp = 10;
    match.kill(p2, p1, 'boom');
    expect(match.phase).toBe('matchend');
    expect(match.matchWinner).toBe('p1');

    // Step should not overwrite matchend with roundend
    match.step(FIXED_STEP);
    expect(match.phase).toBe('matchend');
    expect(match.matchWinner).toBe('p1');
  });
});
