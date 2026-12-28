import { describe, expect, it } from 'vitest';
import {
  BARREL_FUSE,
  BOOM_CAP,
  BOOM_WINDOW,
  FIXED_STEP,
  FREE_MODE_SUDDEN_AFTER,
  GRAV,
  HIT_H,
  JUMPV,
  MIN_SPAWN_CLEARANCE,
  Match,
  PHYSICS,
  PUNCH_DAMAGE,
  REGRAB,
  ROCKET_HOMING_DELAY,
  ROCKET_TURN_RATE,
  ROLLV,
  ROUND_COUNTDOWN,
  ROUND_END_DELAY,
  SUDDEN_DEATH_DPS,
  WEAPONS,
  createManualClock,
  createSeededRng,
} from '@drop-or-die/game-core';
import { createDefaultInput, safeSettings, type RosterEntry } from '@drop-or-die/shared';

function makeRoster(count = 2): RosterEntry[] {
  const palette = ['#ffb020', '#22e0ff', '#ff2e88', '#9dff3c', '#5b8cff', '#ff5a3c'];
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Oyuncu${i + 1}`,
    color: palette[i % palette.length] ?? '#ffb020',
    ci: i % 6,
    bot: false,
  }));
}

function makePlayingMatch(
  mapIdx = 0,
  seed = 12345,
  overrides: Record<string, unknown> = {},
  rosterCount = 2,
) {
  const clock = createManualClock(1000);
  const rng = createSeededRng(seed);
  const settings = safeSettings({ map: mapIdx, barrels: true, wins: 3, roundTime: 90, ...overrides });
  const match = new Match(mapIdx, settings, makeRoster(rosterCount), { rng, clock });
  match.phase = 'playing';
  match.phaseT = 0;
  for (const p of match.players) {
    p.invT = 0;
  }
  return { match, clock, rng };
}

function placePlayer(match: Match, id: string, x: number, y: number, onOneWay = false) {
  const p = match.byId(id)!;
  p.x = x;
  p.y = y;
  p.safeX = x;
  p.safeY = y;
  p.vx = 0;
  p.vy = 0;
  p.onGround = true;
  p.onOneWay = onOneWay;
  p.invT = 0;
  return p;
}

describe('Match physics & movement', () => {
  it('reaches expected jump apex height (~v^2 / (2g))', () => {
    const { match } = makePlayingMatch(0, 1);
    const p1 = placePlayer(match, 'p1', 200, 820);
    placePlayer(match, 'p2', 1400, 820);

    const startY = p1.y;
    let minY = startY;
    const inp = createDefaultInput();
    inp.jump = true;
    match.setInput('p1', inp);
    match.step(FIXED_STEP);
    inp.jump = false;

    for (let i = 0; i < 60; i++) {
      match.setInput('p1', inp);
      match.step(FIXED_STEP);
      if (p1.y < minY) minY = p1.y;
    }

    const jumpedHeight = startY - minY;
    const theoreticalApex = (JUMPV * JUMPV) / (2 * GRAV);
    expect(jumpedHeight).toBeGreaterThan(theoreticalApex * 0.9);
    expect(jumpedHeight).toBeLessThan(theoreticalApex * 1.05);
  });

  it('supports coyote time and jump buffer', () => {
    const { match } = makePlayingMatch(0, 2);
    const p1 = placePlayer(match, 'p1', 200, 820);
    placePlayer(match, 'p2', 1400, 820);

    // Coyote: havaya çıktıktan hemen sonra (< 0.13s) zıplayabilmeli
    p1.onGround = false;
    p1.coyote = PHYSICS.coyoteTime;
    const jumpInp = createDefaultInput();
    jumpInp.jump = true;
    match.setInput('p1', jumpInp);
    match.step(FIXED_STEP);
    expect(p1.vy).toBeLessThan(-700);

    // Jump buffer: yere değmeden hemen önce (< 0.15s) basılan zıplama inişte tetiklenmeli
    p1.y = 815;
    p1.vy = 400;
    p1.onGround = false;
    p1.coyote = 0;
    p1.jbuf = 0.08;
    const idleInp = createDefaultInput();
    match.setInput('p1', idleInp);
    match.step(FIXED_STEP);
    // Önce yere iner (onGround=true), sonraki adımda buffer zıplaması ateşlenir
    match.setInput('p1', idleInp);
    match.step(FIXED_STEP);
    expect(p1.vy).toBeLessThan(-700);
  });

  it('drops through one-way platform but never drops through solid main floor', () => {
    // One-way platform (FABRİKA: x=160..460, y=680)
    const { match: m1 } = makePlayingMatch(0, 3);
    const p1 = placePlayer(m1, 'p1', 300, 680, true);
    placePlayer(m1, 'p2', 1400, 820);
    const dropInp = createDefaultInput();
    dropInp.down = true;
    dropInp.jump = true;
    m1.setInput('p1', dropInp);
    m1.step(FIXED_STEP);
    expect(p1.dropT).toBeGreaterThan(0);
    expect(p1.y).toBeGreaterThan(680);

    // Solid ground floor (FABRİKA: y=820) — down+jump ASLA zeminin altına düşürmemeli
    const { match: m2 } = makePlayingMatch(0, 4);
    const g1 = placePlayer(m2, 'p1', 800, 820, false);
    placePlayer(m2, 'p2', 1400, 820);
    for (let i = 0; i < 40; i++) {
      const inp = createDefaultInput();
      inp.down = true;
      inp.jump = i % 5 === 0;
      m2.setInput('p1', inp);
      m2.step(FIXED_STEP);
      expect(g1.y).toBeLessThanOrEqual(820);
    }

    // METRO stacked solid train deck (x=540..1060, y=695 üzerinde ground y=830)
    const { match: m3 } = makePlayingMatch(2, 5);
    const mp = placePlayer(m3, 'p1', 800, 695, false);
    placePlayer(m3, 'p2', 1500, 830);
    mp.y = 780; // deck içine zorla sıkıştır
    m3.resolveSolids(mp, false);
    expect(mp.y).toBe(695);
  });

  it('grants roll invulnerability, burst speed, and jump-cancel window', () => {
    const { match } = makePlayingMatch(0, 6);
    const p1 = placePlayer(match, 'p1', 400, 820);
    placePlayer(match, 'p2', 1400, 820);

    const rollInp = createDefaultInput();
    rollInp.mx = 1;
    rollInp.roll = true;
    match.setInput('p1', rollInp);
    match.step(FIXED_STEP);

    expect(p1.rollT).toBeGreaterThan(0);
    expect(p1.invT).toBeGreaterThan(0.2);
    expect(p1.vx).toBe(ROLLV);

    // Invulnerable iken hasar almamalı
    match.damage(p1, 50, null, 0, 'gun');
    expect(p1.hp).toBe(100);

    // Jump-cancel penceresinde (< 0.14s) zıplayabilmeli
    p1.rollT = 0.1;
    p1.onGround = true;
    const cancelInp = createDefaultInput();
    cancelInp.jump = true;
    match.setInput('p1', cancelInp);
    match.step(FIXED_STEP);
    expect(p1.rollT).toBe(0);
    expect(p1.vy).toBeLessThan(-700);
  });

  it('caps sky ceiling and recovers from NaN coordinates', () => {
    const { match } = makePlayingMatch(0, 7);
    const p1 = placePlayer(match, 'p1', 400, 820);
    placePlayer(match, 'p2', 1400, 820);

    p1.y = -400;
    p1.vy = -900;
    match.physics(p1, FIXED_STEP);
    expect(p1.y).toBe(PHYSICS.skyCapY);

    p1.x = Number.NaN;
    p1.y = Number.POSITIVE_INFINITY;
    match.physics(p1, FIXED_STEP);
    expect(Number.isFinite(p1.x)).toBe(true);
    expect(Number.isFinite(p1.y)).toBe(true);
  });
});

describe('Match combat, explosions, and round flow', () => {
  it('registers bullet-player hit including upper headshot hitbox (HIT_H=56)', () => {
    const { match } = makePlayingMatch(0, 10);
    const shooter = placePlayer(match, 'p1', 200, 820);
    const target = placePlayer(match, 'p2', 320, 820);
    shooter.weapon = 'pistol';
    shooter.ammo = 5;

    // HIT_H=56 -> kafa üst bölgesi (y - 54) isabet almalı
    match.bullets.push({
      x: target.x - 10,
      y: target.y - (HIT_H - 2),
      vx: 1000,
      vy: 0,
      dmg: WEAPONS.pistol.dmg,
      own: shooter.id,
      life: 1,
      type: 'bullet',
      c: '#ffb020',
      ci: 0,
    });

    match.stepBullets(FIXED_STEP);
    expect(target.hp).toBe(100 - WEAPONS.pistol.dmg);
    expect(match.bullets).toHaveLength(0);
  });

  it('caps explosion chain damage at BOOM_CAP (70) inside BOOM_WINDOW (420ms)', () => {
    const { match, clock } = makePlayingMatch(0, 11);
    const p1 = placePlayer(match, 'p1', 652, 820);
    placePlayer(match, 'p2', 1400, 820);

    // Aynı pencere içinde iki büyük patlama -> en fazla 70 toplam hasar
    match.damage(p1, 55, null, 0, 'boom');
    clock.advance(100);
    match.damage(p1, 55, null, 0, 'boom');
    expect(p1.hp).toBe(100 - BOOM_CAP);

    // BOOM_WINDOW geçtikten sonra yeni hasar uygulanabilmeli
    clock.advance(BOOM_WINDOW + 10);
    match.damage(p1, 10, null, 0, 'boom');
    expect(p1.hp).toBe(100 - BOOM_CAP - 10);
  });

  it('triggers barrel chain explosions after fuse timer', () => {
    const { match } = makePlayingMatch(0, 12);
    placePlayer(match, 'p1', 200, 820);
    placePlayer(match, 'p2', 1400, 820);

    const b0 = match.barrels[0]!;
    const b1 = match.barrels[1]!;
    b1.x = b0.x + 80; // zincirleme menzilinde (140 * 1.05 = 147)
    b1.y = b0.y;

    match.hitBarrel(b0, 40, null);
    expect(b0.alive).toBe(false);
    expect(b0.fuse).toBe(BARREL_FUSE);

    for (let i = 0; i < 15; i++) {
      match.stepBarrels(FIXED_STEP);
    }
    expect(b1.alive).toBe(false);
  });

  it('disarms on punch deterministically and sets REGRAB lockout', () => {
    // 0 döndüren sahte RNG -> disarm (%60 şans) kesin tetiklenir
    const clock = createManualClock(1000);
    const alwaysZeroRng = { next: () => 0 };
    const settings = safeSettings({ map: 0, barrels: false });
    const match = new Match(0, settings, makeRoster(2), { rng: alwaysZeroRng, clock });
    match.phase = 'playing';

    const p1 = placePlayer(match, 'p1', 400, 820);
    const p2 = placePlayer(match, 'p2', 430, 820);
    p1.facing = 1;
    p2.weapon = 'rifle';
    p2.ammo = 20;

    match.punch(p1);
    expect(p2.hp).toBe(100 - PUNCH_DAMAGE);
    expect(p2.regrabT).toBe(REGRAB);
    expect(p2.weapon).toBeNull();
    expect(match.pickups.some((k) => k.kind === 'weapon' && k.w === 'rifle')).toBe(true);
  });

  it('handles round win, draw, and match end transitions', () => {
    const { match } = makePlayingMatch(0, 14, { wins: 1 });
    const p1 = placePlayer(match, 'p1', 200, 820);
    const p2 = placePlayer(match, 'p2', 1400, 820);

    // Berabere: ikisi de aynı anda ölür
    match.kill(p1, null, 'sudden');
    match.kill(p2, null, 'sudden');
    match.step(FIXED_STEP);
    expect(match.phase).toBe('roundend');
    expect(match.winner).toBeNull();

    // Sonraki tur
    match.phaseT = 0.01;
    match.step(FIXED_STEP);
    expect(match.phase).toBe('countdown');
    expect(match.round).toBe(2);
    expect(match.phaseT).toBeCloseTo(ROUND_COUNTDOWN - FIXED_STEP, 1);

    // Tek kazanan -> roundend -> matchend
    match.phase = 'playing';
    const r2p2 = match.byId('p2')!;
    r2p2.invT = 0;
    match.kill(r2p2, match.byId('p1')!, 'gun');
    match.step(FIXED_STEP);
    expect(match.phase).toBe('roundend');
    expect(match.winner).toBe('p1');
    expect(match.byId('p1')!.score).toBe(1);
    expect(match.phaseT).toBeCloseTo(ROUND_END_DELAY - FIXED_STEP, 1);

    match.phaseT = 0.01;
    match.step(FIXED_STEP);
    expect(match.phase).toBe('matchend');
    expect(match.matchWinner).toBe('p1');
  });

  it('activates sudden death at roundTime=0 and after 120s in free mode', () => {
    const { match: timed } = makePlayingMatch(0, 15, { roundTime: 60 });
    const tp = placePlayer(timed, 'p1', 200, 820);
    placePlayer(timed, 'p2', 1400, 820);
    timed.roundTime = 0.01;
    timed.step(FIXED_STEP);
    expect(timed.sudden).toBe(true);
    const hpBefore = tp.hp;
    timed.step(1.0);
    expect(tp.hp).toBeCloseTo(hpBefore - SUDDEN_DEATH_DPS, 0);

    const { match: free } = makePlayingMatch(0, 16, { roundTime: 0 });
    free.freeT = FREE_MODE_SUDDEN_AFTER;
    free.step(0.05);
    expect(free.sudden).toBe(true);
  });
});

describe('Determinism & snapshot/view roundtrip', () => {
  it('produces identical snapshots for identical seeds and inputs', () => {
    const runMatch = (seed: number) => {
      const clock = createManualClock(500);
      const rng = createSeededRng(seed);
      const settings = safeSettings({ map: 0, barrels: true, botLevel: 'normal' });
      const roster: RosterEntry[] = [
        { id: 'b1', name: 'Bot1', color: '#ffb020', ci: 0, bot: true },
        { id: 'b2', name: 'Bot2', color: '#22e0ff', ci: 1, bot: true },
      ];
      const m = new Match(0, settings, roster, { rng, clock });
      for (let i = 0; i < 420; i++) {
        clock.advance(16);
        m.step(FIXED_STEP);
      }
      return m.snapshot(true);
    };

    expect(runMatch(9999)).toEqual(runMatch(9999));
    expect(runMatch(9999)).not.toEqual(runMatch(10000));
  });

  it('roundtrips snapshot & fromView safely with invalid weapon/NaN guards', () => {
    const { match, clock, rng } = makePlayingMatch(0, 21);
    const p1 = placePlayer(match, 'p1', 500, 820);
    p1.weapon = 'shotgun';
    p1.ammo = 4;
    const snap = match.snapshot(true);
    expect(snap.t).toBe('s');
    expect(snap.v).toBe(1);
    expect(snap.p[0]?.w).toBe(2); // shotgun index

    const restored = Match.fromView(
      {
        mapIdx: 0,
        round: 2,
        phase: 'playing',
        phaseT: 5,
        roundTime: 40,
        sudden: false,
        winner: null,
        players: [
          {
            id: 'p1',
            x: Number.NaN,
            y: 950,
            vx: 0,
            vy: 0,
            hp: 80,
            alive: true,
            weapon: 'nonexistent_gun',
            ammo: 99,
            kills: 1,
            deaths: 0,
            score: 1,
            dmg: 45,
            facing: 1,
            aim: 0,
          },
          {
            id: 'p2',
            x: 1200,
            y: 820,
            vx: 0,
            vy: 0,
            hp: 100,
            alive: true,
            weapon: 'pistol',
            ammo: 10,
            kills: 0,
            deaths: 1,
            score: 0,
            dmg: 12,
            facing: -1,
            aim: Math.PI,
          },
        ],
      },
      match.settings,
      makeRoster(2),
      'p1',
      { rng, clock },
    );

    const rp1 = restored.byId('p1')!;
    expect(Number.isFinite(rp1.x)).toBe(true);
    expect(rp1.y).toBe(820); // groundY clamp
    expect(rp1.weapon).toBeNull(); // invalid weapon stripped
    expect(rp1.ammo).toBe(0);
  });

  it('hands control to bot AI when an online player disconnects mid-match', () => {
    const { match } = makePlayingMatch(0, 77);
    const p1 = placePlayer(match, 'p1', 350, 820);
    placePlayer(match, 'p2', 900, 820);
    p1.bot = false;
    p1.dc = true;
    const startX = p1.x;
    const startY = p1.y;

    for (let i = 0; i < 60; i++) {
      match.step(FIXED_STEP);
    }

    expect(Math.hypot(p1.x - startX, p1.y - startY)).toBeGreaterThan(20);
  });
});

describe('Weapon auto-discard, rocket airborne hits, and team mode', () => {
  it('auto-discards empty weapon from hand and vanishes without dropping a pickup', () => {
    const { match } = makePlayingMatch(0, 31);
    const p1 = placePlayer(match, 'p1', 300, 820);
    placePlayer(match, 'p2', 1400, 820);
    p1.weapon = 'pistol';
    p1.ammo = 1;
    p1.aim = 0;

    match.pickups = [];
    match.events = [];
    match.shoot(p1);

    expect(p1.weapon).toBeNull();
    expect(p1.ammo).toBe(0);
    expect(match.pickups).toHaveLength(0);
    expect(match.events.some((ev) => ev.t === 'empty')).toBe(true);
    expect(match.events.some((ev) => ev.t === 'shot')).toBe(true);
  });

  it('explodes rocket reliably on airborne jumping target contact', () => {
    const { match } = makePlayingMatch(0, 32, { barrels: false });
    const shooter = placePlayer(match, 'p1', 300, 820);
    const target = placePlayer(match, 'p2', 520, 740);
    target.onGround = false;
    target.vy = -300;
    shooter.weapon = 'rocket';
    shooter.ammo = 2;
    shooter.aim = Math.atan2(target.y - 28 - (shooter.y - 28), target.x - shooter.x);

    match.events = [];
    match.shoot(shooter);
    expect(match.bullets).toHaveLength(1);
    expect(match.bullets[0]?.type).toBe('rocket');

    let exploded = false;
    for (let i = 0; i < 30; i++) {
      match.physics(target, FIXED_STEP);
      match.stepBullets(FIXED_STEP);
      if (match.events.some((ev) => ev.t === 'boom')) {
        exploded = true;
        break;
      }
    }

    expect(exploded).toBe(true);
    expect(target.hp).toBeLessThan(100);
  });

  it('blocks friendly fire in team mode and awards round win to the entire winning team', () => {
    const clock = createManualClock(1000);
    const rng = createSeededRng(42);
    const roster: RosterEntry[] = [
      { id: 'b1', name: 'Mavi1', color: '#ffb020', ci: 0, bot: false, team: 0 },
      { id: 'b2', name: 'Mavi2', color: '#22e0ff', ci: 1, bot: false, team: 0 },
      { id: 'r1', name: 'Kirmizi1', color: '#ff2e88', ci: 2, bot: false, team: 1 },
      { id: 'r2', name: 'Kirmizi2', color: '#9dff3c', ci: 3, bot: false, team: 1 },
    ];
    const match = new Match(0, safeSettings({ map: 0, barrels: false, teamMode: true, wins: 2 }), roster, {
      rng,
      clock,
    });
    match.phase = 'playing';

    const b1 = placePlayer(match, 'b1', 300, 820);
    const b2 = placePlayer(match, 'b2', 360, 820);
    const r1 = placePlayer(match, 'r1', 420, 820);
    const r2 = placePlayer(match, 'r2', 1200, 820);

    // Friendly bullet passes straight through teammate b2 and hits enemy r1
    b1.weapon = 'rifle';
    b1.ammo = 10;
    match.bullets.push({
      x: b1.x + 20,
      y: b1.y - 28,
      vx: 1200,
      vy: 0,
      dmg: WEAPONS.rifle.dmg,
      own: b1.id,
      life: 1,
      type: 'bullet',
      c: '#ffb020',
      ci: 0,
    });
    for (let i = 0; i < 15; i++) {
      match.stepBullets(FIXED_STEP);
    }
    expect(b2.hp).toBe(100);
    expect(r1.hp).toBe(100 - WEAPONS.rifle.dmg);

    // Friendly punch does not hurt teammate b2
    b1.x = 330;
    b1.facing = 1;
    b2.x = 360;
    match.punch(b1);
    expect(b2.hp).toBe(100);

    // Friendly explosion does not hurt teammate b2
    match.explode(b1.x + 30, b1.y - 20, 120, 40, b1);
    expect(b2.hp).toBe(100);
    expect(r1.hp).toBeLessThan(100 - WEAPONS.rifle.dmg);

    // Friendly rocket passes through b2
    b2.x = 360;
    r1.x = 460;
    const r1HpBeforeRocket = r1.hp;
    match.bullets.push({
      x: b1.x + 15,
      y: b1.y - 28,
      vx: 700,
      vy: 0,
      dmg: WEAPONS.rocket.dmg,
      own: b1.id,
      life: 1,
      type: 'rocket',
      c: '#ff5a3c',
      ci: 0,
    });
    for (let i = 0; i < 20; i++) {
      match.stepBullets(FIXED_STEP);
    }
    expect(b2.hp).toBe(100);
    expect(r1.hp).toBeLessThan(r1HpBeforeRocket);

    // Eliminating enemy team awards round win to team:0 and +1 score to BOTH Blue players
    match.kill(r1, b1, 'gun');
    match.kill(r2, b2, 'gun');
    match.step(FIXED_STEP);

    expect(match.phase).toBe('roundend');
    expect(match.winner).toBe('team:0');
    expect(b1.score).toBe(1);
    expect(b2.score).toBe(1);
    expect(r1.score).toBe(0);
    expect(r2.score).toBe(0);
  });

  it('removes a leaving player mid-match and resolves the round without a ghost', () => {
    const { match } = makePlayingMatch(0, 61);
    const p1 = placePlayer(match, 'p1', 300, 820);
    placePlayer(match, 'p2', 900, 820);
    p1.weapon = 'pistol';
    p1.ammo = 5;

    match.removePlayer('p1');
    expect(match.players).toHaveLength(1);
    expect(match.byId('p1')).toBeUndefined();
    expect(match.pickups.some((k) => k.kind === 'weapon' && k.w === 'pistol')).toBe(true);
    expect(match.phase).toBe('roundend');
  });

  it('explodes rockets when their lifetime expires', () => {
    const { match } = makePlayingMatch(0, 62, { barrels: false });
    placePlayer(match, 'p1', 300, 820);
    placePlayer(match, 'p2', 1400, 820);
    match.events = [];
    match.bullets.push({
      x: 700,
      y: 600,
      vx: 300,
      vy: 0,
      dmg: 38,
      own: 'p1',
      life: 0.01,
      type: 'rocket',
      c: '#ff5a3c',
      ci: 0,
      blastRadius: 120,
      blastDamage: 40,
    });

    match.stepBullets(FIXED_STEP);
    expect(match.bullets).toHaveLength(0);
    expect(match.events.some((ev) => ev.t === 'boom')).toBe(true);
  });

  it('blocks explosion damage and knockback behind solid walls and during invulnerability', () => {
    const { match } = makePlayingMatch(0, 63, { barrels: false });
    const shooter = placePlayer(match, 'p1', 200, 820);
    // Solid pillar in FABRİKA sits at x=520..610, y=740..820
    const behindWall = placePlayer(match, 'p2', 640, 800);
    behindWall.invT = 0;

    match.explode(490, 790, 220, 40, shooter);
    expect(behindWall.hp).toBe(100);
    expect(behindWall.vx).toBe(0);

    // Invulnerable player takes neither damage nor knockback
    behindWall.x = 450;
    behindWall.invT = 0.2;
    match.explode(490, 790, 220, 40, shooter);
    expect(behindWall.hp).toBe(100);
    expect(behindWall.vx).toBe(0);
  });

  it('ignores health packs at full HP so players can still throw their weapon', () => {
    const { match } = makePlayingMatch(0, 64, { barrels: false });
    const p1 = placePlayer(match, 'p1', 500, 820);
    placePlayer(match, 'p2', 1200, 820);
    p1.hp = 100;
    p1.weapon = 'pistol';
    p1.ammo = 8;
    match.pickups = [
      { id: 99, x: 505, y: 810, vx: 0, vy: 0, kind: 'health', w: 'pistol', ammo: 0, life: 20, bob: 0 },
    ];
    match.events = [];

    match.pickAction(p1);
    expect(match.pickups.some((k) => k.id === 99 && k.kind === 'health')).toBe(true);
    expect(p1.weapon).toBeNull();
    expect(match.events.some((ev) => ev.t === 'throw')).toBe(true);
    expect(match.events.some((ev) => ev.t === 'heal')).toBe(false);
  });

  it('reduces damage with distance falloff on close-range weapons', () => {
    const { match } = makePlayingMatch(0, 66, { barrels: false });
    placePlayer(match, 'p1', 100, 628);
    const farTarget = placePlayer(match, 'p2', 1100, 628);
    farTarget.invT = 0;

    match.bullets.push({
      x: 1085,
      y: 600,
      vx: 980,
      vy: 0,
      dmg: WEAPONS.uzi.dmg,
      own: 'p1',
      life: 1,
      type: 'bullet',
      c: WEAPONS.uzi.c,
      ci: 0,
      startX: 100,
      startY: 600,
      falloffStart: WEAPONS.uzi.falloffStart,
      minDmgMult: WEAPONS.uzi.minDmgMult,
    });

    match.stepBullets(FIXED_STEP);
    const dmgTaken = 100 - farTarget.hp;
    expect(dmgTaken).toBeLessThan(WEAPONS.uzi.dmg);
    expect(dmgTaken).toBeCloseTo(WEAPONS.uzi.dmg * (WEAPONS.uzi.minDmgMult ?? 1), 1);
  });

  it('spawns barrels randomly across seeds, clears spawns, and includes coordinates in snapshot', () => {
    const coordsFor = (seed: number) => {
      const m = makePlayingMatch(3, seed).match; // KALE (5 random barrels)
      return m.barrels.map((b) => [b.x, b.y] as [number, number]);
    };
    const seen = new Set<string>();
    for (let s = 1; s <= 12; s++) {
      const list = coordsFor(s * 97);
      expect(list.length).toBe(5);
      seen.add(JSON.stringify(list));
    }
    expect(seen.size).toBeGreaterThan(1);

    const m = makePlayingMatch(0, 777).match;
    const snap = m.snapshot(true);
    expect(snap.r?.length).toBeGreaterThanOrEqual(1);
    expect(snap.r?.[0]).toHaveLength(5); // [id, hp, alive, x, y]
  });

  it('keeps bots actively moving and fighting even when the human player stands completely idle', () => {
    const clock = createManualClock(1000);
    const rng = createSeededRng(2025);
    const roster: RosterEntry[] = [
      { id: 'human', name: 'Idle', color: '#ffb020', ci: 0, bot: false },
      { id: 'bot1', name: 'Bot1', color: '#22e0ff', ci: 1, bot: true },
    ];
    const match = new Match(0, safeSettings({ map: 0, barrels: false, botLevel: 'normal' }), roster, {
      rng,
      clock,
    });
    match.phase = 'playing';
    const human = placePlayer(match, 'human', 300, 820);
    const bot = placePlayer(match, 'bot1', 1200, 820);
    const botStartX = bot.x;
    let movedDist = 0;
    let lastBotX = bot.x;

    for (let i = 0; i < 180; i++) {
      match.setInput('human', createDefaultInput());
      match.step(FIXED_STEP);
      movedDist += Math.abs(bot.x - lastBotX);
      lastBotX = bot.x;
    }

    expect(movedDist).toBeGreaterThan(120);
    expect(Math.abs(bot.x - botStartX) > 40 || human.hp < 100).toBe(true);
  });

  it('auto-aims at nearest enemy in range and lets unarmed players punch toward aim direction', () => {
    const { match } = makePlayingMatch(0, 88, { barrels: false });
    const p1 = placePlayer(match, 'p1', 600, 820);
    const p2 = placePlayer(match, 'p2', 850, 820);
    p1.weapon = 'pistol';
    p1.ammo = 6;
    p1.facing = -1; // facing away, auto-aim must snap toward enemy

    const autoInp = createDefaultInput();
    autoInp.aimMode = 'auto';
    autoInp.fire = true;
    match.setInput('p1', autoInp);
    match.step(FIXED_STEP);
    expect(match.bullets.length).toBe(1);
    expect(match.bullets[0]!.vx).toBeGreaterThan(0);

    // Unarmed directional punch: drag left toward enemy
    const p3 = placePlayer(match, 'p1', 600, 820);
    placePlayer(match, 'p2', 565, 820);
    p3.weapon = null;
    p3.ammo = 0;
    p3.facing = 1; // originally facing right
    p3.punchCd = 0;
    p3.punchT = 0;
    const prevP2Hp = p2.hp;
    const punchLeft = createDefaultInput();
    punchLeft.aimMode = 'stick';
    punchLeft.aim = Math.PI;
    punchLeft.fire = true;
    match.setInput('p1', punchLeft);
    match.step(FIXED_STEP);
    expect(p3.facing).toBe(-1);
    expect(p2.hp).toBeLessThan(prevP2Hp);
  });

  it('prevents bots from repeatedly picking up and dropping weapons in a swap loop', () => {
    const clock = createManualClock(1000);
    const rng = createSeededRng(4242);
    const roster: RosterEntry[] = [
      { id: 'bot1', name: 'Bot1', color: '#ffb020', ci: 0, bot: true },
      { id: 'human', name: 'Target', color: '#22e0ff', ci: 1, bot: false },
    ];
    const match = new Match(0, safeSettings({ map: 0, barrels: false, botLevel: 'normal' }), roster, {
      rng,
      clock,
    });
    match.phase = 'playing';
    const bot = placePlayer(match, 'bot1', 600, 820);
    placePlayer(match, 'human', 1200, 820);
    bot.weapon = 'pistol';
    bot.ammo = 2;

    // Spawn two competing weapon pickups right under the bot's feet
    match.pickups.push(
      { id: 9001, x: 604, y: 794, vx: 0, vy: 0, kind: 'weapon', w: 'uzi', ammo: 18, life: 30, bob: 0 },
      { id: 9002, x: 600, y: 794, vx: 0, vy: 0, kind: 'weapon', w: 'rifle', ammo: 16, life: 30, bob: 0 },
    );

    let swapOrThrowCount = 0;
    for (let i = 0; i < 150; i++) {
      match.events.length = 0;
      match.setInput('human', createDefaultInput());
      match.step(FIXED_STEP);
      for (const ev of match.events) {
        if (ev.t === 'pick' || ev.t === 'throw') swapOrThrowCount += 1;
      }
    }

    // Bot should pick up once and fight calmly — never juggle back and forth!
    expect(swapOrThrowCount).toBeLessThanOrEqual(2);
    expect(bot.weapon).not.toBeNull();
  });

  it('allows hard bots to tactically shoot explosive barrels near enemies when self is safe', () => {
    const clock = createManualClock(1000);
    const rng = createSeededRng(7777);
    const roster: RosterEntry[] = [
      { id: 'bot1', name: 'ProBot', color: '#ffb020', ci: 0, bot: true },
      { id: 'enemy', name: 'Enemy', color: '#22e0ff', ci: 1, bot: false },
    ];
    const match = new Match(0, safeSettings({ map: 0, barrels: true, botLevel: 'hard' }), roster, {
      rng,
      clock,
    });
    match.phase = 'playing';
    const bot = placePlayer(match, 'bot1', 590, 820);
    placePlayer(match, 'enemy', 960, 820);
    bot.weapon = 'rifle';
    bot.ammo = 20;
    bot.ai.fireT = 0;
    bot.ai.t = 0;

    // Place a live barrel right beside the enemy in the clear center lane (560..1040)
    match.barrels = [{ id: 1, x: 915, y: 820, hp: 34, alive: true, fuse: 0, src: null }];
    match.botThink(bot, FIXED_STEP, true);

    expect(bot.input.fire).toBe(true);
    // Aim vector should point right toward the barrel slightly left of enemy
    expect(Math.cos(bot.input.aim)).toBeGreaterThan(0.95);
  });
});

describe('Homing rocket & runtime spawn clearance', () => {
  it('locks onto closest alive enemy within cone, obeys turn-rate cap, and permanently breaks lock on roll', () => {
    const { match } = makePlayingMatch(0, 901, { barrels: false });
    const shooter = placePlayer(match, 'p1', 260, 500);
    const enemy = placePlayer(match, 'p2', 640, 420);
    shooter.weapon = 'rocket';
    shooter.ammo = 2;

    match.bullets.push({
      x: 280,
      y: 472,
      vx: 680,
      vy: 0,
      dmg: WEAPONS.rocket.dmg,
      own: shooter.id,
      weapon: 'rocket',
      life: 2.0,
      age: ROCKET_HOMING_DELAY + 0.01,
      type: 'rocket',
      c: '#ff5a3c',
      ci: 0,
      targetId: null,
      lockBroken: false,
    });

    // Step 1: acquires lock and starts curving upward toward enemy with turn rate <= ROCKET_TURN_RATE * dt
    const angleBefore = Math.atan2(match.bullets[0]!.vy, match.bullets[0]!.vx);
    match.stepBullets(FIXED_STEP);
    const rocket = match.bullets[0]!;
    expect(rocket.targetId).toBe(enemy.id);
    const angleAfter = Math.atan2(rocket.vy, rocket.vx);
    expect(angleAfter).toBeLessThan(angleBefore);
    expect(Math.abs(angleAfter - angleBefore)).toBeLessThanOrEqual(ROCKET_TURN_RATE * FIXED_STEP + 1e-4);

    // Roll breaks lock permanently — flies straight even after roll ends
    enemy.rollT = 0.25;
    match.stepBullets(FIXED_STEP);
    expect(rocket.targetId).toBeNull();
    expect(rocket.lockBroken).toBe(true);

    const lockedOffAngle = Math.atan2(rocket.vy, rocket.vx);
    enemy.rollT = 0;
    enemy.y = 600;
    match.stepBullets(FIXED_STEP);
    expect(rocket.targetId).toBeNull();
    expect(rocket.lockBroken).toBe(true);
    // Gravity resumes when unlocked, so it does NOT curve upward toward enemy at y=600
    expect(Math.atan2(rocket.vy, rocket.vx)).toBeGreaterThanOrEqual(lockedOffAngle);
  });

  it('never targets teammates in team mode', () => {
    const clock = createManualClock(1000);
    const rng = createSeededRng(902);
    const roster: RosterEntry[] = [
      { id: 'b1', name: 'Blue1', color: '#22e0ff', ci: 0, bot: false, team: 0 },
      { id: 'b2', name: 'Blue2', color: '#5b8cff', ci: 1, bot: false, team: 0 },
      { id: 'r1', name: 'Red1', color: '#ff2e88', ci: 2, bot: false, team: 1 },
    ];
    const match = new Match(0, safeSettings({ map: 0, barrels: false, teamMode: true }), roster, {
      rng,
      clock,
    });
    match.phase = 'playing';
    placePlayer(match, 'b1', 260, 820);
    placePlayer(match, 'b2', 520, 770); // closer teammate inside cone
    placePlayer(match, 'r1', 1200, 820); // farther enemy outside 700px range

    match.bullets.push({
      x: 280,
      y: 790,
      vx: 680,
      vy: 0,
      dmg: WEAPONS.rocket.dmg,
      own: 'b1',
      weapon: 'rocket',
      life: 2.0,
      age: ROCKET_HOMING_DELAY + 0.02,
      type: 'rocket',
      c: '#ff5a3c',
      ci: 0,
      targetId: null,
      lockBroken: false,
    });

    match.stepBullets(FIXED_STEP);
    expect(match.bullets[0]!.targetId).toBeNull();
  });

  it('permanently breaks lock when passing the target and never turns back or re-locks', () => {
    const { match } = makePlayingMatch(0, 903, { barrels: false });
    placePlayer(match, 'p1', 200, 820);
    const target = placePlayer(match, 'p2', 500, 620);

    match.bullets.push({
      x: 540, // clearly past target hitbox (500 + PW/2 = 516), moving right
      y: 620 - 28,
      vx: 680,
      vy: 0,
      dmg: WEAPONS.rocket.dmg,
      own: 'p1',
      weapon: 'rocket',
      life: 2.0,
      age: ROCKET_HOMING_DELAY + 0.05,
      type: 'rocket',
      c: '#ff5a3c',
      ci: 0,
      targetId: target.id,
      lockBroken: false,
    });

    match.stepBullets(FIXED_STEP);
    const rocket = match.bullets[0]!;
    expect(rocket.targetId).toBeNull();
    expect(rocket.lockBroken).toBe(true);
    expect(rocket.vx).toBeGreaterThan(0);

    // Subsequent ticks must never re-lock or reverse
    for (let i = 0; i < 6; i++) {
      match.stepBullets(FIXED_STEP);
    }
    expect(rocket.targetId).toBeNull();
    expect(rocket.vx).toBeGreaterThan(0);
  });

  it('maintains >= MIN_SPAWN_CLEARANCE (80px) between spawned barrels, pickups, and spawns', () => {
    for (let mapIdx = 0; mapIdx < 4; mapIdx++) {
      const { match } = makePlayingMatch(mapIdx, 31415 + mapIdx, { barrels: true });
      for (const b of match.barrels) {
        if (!b.alive) continue;
        for (const [sx, sy] of match.map.spawns) {
          expect(Math.hypot(b.x - sx, b.y - sy)).toBeGreaterThanOrEqual(MIN_SPAWN_CLEARANCE);
        }
        for (const p of match.pickups) {
          expect(Math.hypot(b.x - p.x, b.y - p.y)).toBeGreaterThanOrEqual(MIN_SPAWN_CLEARANCE);
        }
      }
    }
  });

  it('decides locked homing rocket dodge strictly once per rocket at easy ~8%, normal ~34%, hard ~72%', () => {
    const trials = 1000;
    const ticksPerTrial = 20;
    const expected: Record<'easy' | 'normal' | 'hard', [number, number]> = {
      easy: [0.05, 0.12],
      normal: [0.28, 0.40],
      hard: [0.66, 0.78],
    };

    for (const botLevel of ['easy', 'normal', 'hard'] as const) {
      const clock = createManualClock(1000);
      const rng = createSeededRng(botLevel === 'easy' ? 111 : botLevel === 'normal' ? 222 : 333);
      const roster: RosterEntry[] = [
        { id: 'bot1', name: 'Bot', color: '#ffb020', ci: 0, bot: true },
        { id: 'enemy', name: 'Enemy', color: '#22e0ff', ci: 1, bot: false },
      ];
      const match = new Match(0, safeSettings({ map: 0, barrels: false, botLevel }), roster, { rng, clock });
      match.phase = 'playing';

      let dodged = 0;
      for (let t = 0; t < trials; t++) {
        const bot = placePlayer(match, 'bot1', 780, 820);
        placePlayer(match, 'enemy', 1400, 820);
        bot.rollCd = 0;
        bot.rollT = 0;
        bot.ai.jumpT = 0;
        bot.ai.stuckT = 0;
        bot.ai.lastX = bot.x;
        bot.ai.lastY = bot.y;
        bot.ai.decidedRockets = undefined;
        bot.weapon = 'pistol';
        bot.ammo = 10;

        const rocket = {
          x: 560,
          y: 792,
          vx: 680,
          vy: 0,
          dmg: WEAPONS.rocket.dmg,
          own: 'enemy',
          weapon: 'rocket' as const,
          life: 2.0,
          age: 0.25,
          type: 'rocket' as const,
          c: '#ff5a3c',
          ci: 1,
          targetId: 'bot1',
          lockBroken: false,
        };
        match.bullets = [rocket];

        let didDodge = false;
        for (let k = 0; k < ticksPerTrial; k++) {
          match.botThink(bot, FIXED_STEP, true);
          if (bot.input.roll || bot.input.jump) {
            didDodge = true;
            break;
          }
        }
        if (didDodge) dodged += 1;
      }

      const rate = dodged / trials;
      const [lo, hi] = expected[botLevel];
      expect(rate).toBeGreaterThanOrEqual(lo);
      expect(rate).toBeLessThanOrEqual(hi);
    }
  });
});

describe('Countdown lock, random pickup replenishment, and bot AI upgrades', () => {
  it('clears jump/roll/fire/move inputs pressed during 3-2-1 countdown so nothing triggers on GO', () => {
    const clock = createManualClock(1000);
    const rng = createSeededRng(2026);
    const match = new Match(0, safeSettings({ map: 0, barrels: false }), makeRoster(2), { rng, clock });
    const p1 = placePlayer(match, 'p1', 300, 820);
    placePlayer(match, 'p2', 1200, 820);
    p1.weapon = 'pistol';
    p1.ammo = 6;
    match.phase = 'countdown';
    match.phaseT = FIXED_STEP * 0.5;
    p1.jbuf = 0.14;

    const spam = createDefaultInput();
    spam.mx = 1;
    spam.jump = true;
    spam.roll = true;
    spam.fire = true;
    spam.pick = true;
    match.setInput('p1', spam);
    match.step(FIXED_STEP);

    expect(match.phase).toBe('playing');
    expect(p1.jbuf).toBe(0);
    expect(p1.input.jump).toBe(false);
    expect(p1.input.roll).toBe(false);
    expect(p1.input.fire).toBe(false);
    expect(p1.input.mx).toBe(0);
    expect(p1.vy).toBe(0);
    expect(match.bullets).toHaveLength(0);
  });

  it('spawns weapons and health across varied flat surfaces and replenishes empty arenas safely', () => {
    const { match } = makePlayingMatch(0, 5150, { barrels: true, spawnRate: 'normal' });
    const xs = new Set<number>();
    match.pickups = [];
    for (let i = 0; i < 16; i++) {
      match.spawnPickup('weapon');
      const last = match.pickups[match.pickups.length - 1];
      if (last) {
        xs.add(Math.round(last.x / 40));
        for (const [sx, sy] of match.map.spawns) {
          expect(Math.hypot(last.x - sx, last.y - sy)).toBeGreaterThanOrEqual(MIN_SPAWN_CLEARANCE);
        }
      }
      if (match.pickups.length > 6) match.pickups.shift();
    }
    expect(xs.size).toBeGreaterThanOrEqual(4);

    // Empty weapon arena + injured player speeds up replenishment
    const p1 = match.byId('p1')!;
    p1.hp = 45;
    match.pickups = [];
    match.spawnT = 9;
    match.step(FIXED_STEP);
    expect(match.spawnT).toBeLessThanOrEqual(1.0);
    for (let i = 0; i < 360; i++) {
      match.step(FIXED_STEP);
    }
    expect(match.pickups.some((k) => k.kind === 'weapon')).toBe(true);
    expect(match.pickups.some((k) => k.kind === 'health')).toBe(true);
  });

  it('lets hard bots prioritize low-HP targets cleanly and upgrade weak pistol to nearby rifle', () => {
    const clock = createManualClock(1000);
    const rng = createSeededRng(8080);
    const roster: RosterEntry[] = [
      { id: 'bot1', name: 'HardBot', color: '#ffb020', ci: 0, bot: true },
      { id: 'eFull', name: 'Full', color: '#22e0ff', ci: 1, bot: false },
      { id: 'eLow', name: 'Low', color: '#ff2e88', ci: 2, bot: false },
    ];
    const match = new Match(0, safeSettings({ map: 0, barrels: false, botLevel: 'hard' }), roster, {
      rng,
      clock,
    });
    match.phase = 'playing';
    const bot = placePlayer(match, 'bot1', 600, 820);
    placePlayer(match, 'eFull', 900, 820).hp = 100;
    const eLow = placePlayer(match, 'eLow', 980, 820);
    eLow.hp = 15;
    bot.weapon = 'pistol';
    bot.ammo = 6;
    bot.ai.t = 0;

    match.botThink(bot, FIXED_STEP, true);
    expect(bot.ai.target?.id).toBe('eLow');

    // Nearby stronger rifle should trigger tactical upgrade swap when swapCd is ready
    bot.ai.swapCd = 0;
    bot.ai.t = 0;
    match.pickups = [
      { id: 777, x: 700, y: 794, vx: 0, vy: 0, kind: 'weapon', w: 'rifle', ammo: 24, life: 30, bob: 0 },
    ];
    match.botThink(bot, FIXED_STEP, true);
    expect(bot.ai.goal && 'kind' in bot.ai.goal && bot.ai.goal.id).toBe(777);
  });
});
