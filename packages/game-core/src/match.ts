import {
  SKINS,
  TEAMS,
  createDefaultInput,
  getTeamWinnerKey,
  type InputState,
  type MatchPhase,
  type MatchSettings,
  type MatchSnapshot,
  type MatchViewInput,
  type RosterEntry,
} from '@drop-or-die/shared';
import {
  AIM_Y,
  BARREL_BLAST_DAMAGE,
  BARREL_BLAST_RADIUS,
  BARREL_CHAIN_DAMAGE,
  BARREL_CHAIN_RADIUS_MULT,
  BARREL_FUSE,
  BARREL_HP,
  BOOM_CAP,
  BOOM_WINDOW,
  BOTDIFF,
  DISARM_CHANCE,
  DROPPED_WEAPON_LIFE,
  DROP_WEIGHTS,
  FALL_GRAV,
  FREE_MODE_SUDDEN_AFTER,
  GRAV,
  HEALTH_DROP_CHANCE,
  HEALTH_PACK_HEAL,
  HIT_H,
  INPUT_STALE_TIMEOUT_MS,
  JUMPV,
  MAX_PICKUPS,
  MOVE,
  PH,
  PHYSICS,
  PICKUP_INTERACT_RADIUS,
  PICKUP_LIFE,
  PLAYER_MAX_HP,
  PUNCH_COOLDOWN,
  PUNCH_DAMAGE,
  PUNCH_DURATION,
  PUNCH_KNOCKBACK_X,
  PUNCH_KNOCKBACK_Y,
  PW,
  REGRAB,
  ROCKET_BLAST_DAMAGE,
  ROCKET_BLAST_RADIUS,
  ROCKET_GRAVITY,
  ROCKET_HIT_PAD,
  ROLLD,
  ROLLV,
  ROUND_COUNTDOWN,
  ROUND_END_DELAY,
  SPAWN_INVULN,
  SPAWN_RATES,
  SUDDEN_DEATH_DPS,
  WEAPONS,
  WH,
  WKEYS,
  WW,
  isWeaponKey,
  type WeaponKey,
} from './balance';
import { MAPS, type MapDef, type TileDef } from './maps';
import { ang, approach, clamp, lerp, num, pickOne, randInt, randRange } from './math';
import { createDefaultRng, createSystemClock, type Clock, type Rng } from './rng';
import type {
  BarrelState,
  BulletState,
  DamageKind,
  GameEvent,
  MatchOptions,
  PickupState,
  PlayerState,
} from './types';

function isPickupGoal(goal: PlayerState | PickupState): goal is PickupState {
  return 'kind' in goal;
}

/** Slab segment-vs-AABB intersection so fast/diagonal rockets never tunnel past airborne players. */
function segmentHitsBox(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = x2 - x1;
  const dy = y2 - y1;

  if (Math.abs(dx) < 1e-8) {
    if (x1 < minX || x1 > maxX) return false;
  } else {
    const inv = 1 / dx;
    let tx1 = (minX - x1) * inv;
    let tx2 = (maxX - x1) * inv;
    if (tx1 > tx2) {
      const tmp = tx1;
      tx1 = tx2;
      tx2 = tmp;
    }
    t0 = Math.max(t0, tx1);
    t1 = Math.min(t1, tx2);
    if (t0 > t1) return false;
  }

  if (Math.abs(dy) < 1e-8) {
    if (y1 < minY || y1 > maxY) return false;
  } else {
    const inv = 1 / dy;
    let ty1 = (minY - y1) * inv;
    let ty2 = (maxY - y1) * inv;
    if (ty1 > ty2) {
      const tmp = ty1;
      ty1 = ty2;
      ty2 = tmp;
    }
    t0 = Math.max(t0, ty1);
    t1 = Math.min(t1, ty2);
    if (t0 > t1) return false;
  }

  return true;
}

/**
 * Saf TypeScript simülasyon motoru (React/DOM bağımlılığı yok).
 * Deterministik testler için RNG ve saat enjekte edilebilir.
 */
export class Match {
  readonly mapIdx: number;
  readonly map: MapDef;
  readonly mapW: number;
  readonly mapH: number;
  readonly settings: MatchSettings;
  readonly isAttract: boolean;
  readonly tiles: readonly TileDef[];
  readonly solids: readonly TileDef[];
  readonly groundY: number | null;
  readonly rng: Rng;
  readonly clock: Clock;

  events: GameEvent[] = [];
  players: PlayerState[] = [];
  bullets: BulletState[] = [];
  pickups: PickupState[] = [];
  barrels: BarrelState[] = [];

  round = 1;
  phase: MatchPhase = 'countdown';
  phaseT: number = ROUND_COUNTDOWN;
  roundTime: number;
  freeT = 0;
  sudden = false;
  winner: string | null = null;
  matchWinner: string | null = null;
  spawnT = 1.5;
  pkId = 1;
  localId: string | null = null;

  private lastPickupsSig = '';
  private lastBarrelsSig = '';
  private snapSeq = 0;

  constructor(
    mapIdx: number,
    settings: MatchSettings,
    roster: readonly RosterEntry[],
    options?: MatchOptions,
  ) {
    this.rng = options?.rng ?? createDefaultRng();
    this.clock = options?.clock ?? createSystemClock();
    this.isAttract = Boolean(options?.isAttract);

    const safeIdx = clamp(Math.trunc(mapIdx), 0, MAPS.length - 1);
    const chosenMap = MAPS[safeIdx] ?? MAPS[0];
    if (!chosenMap) {
      throw new Error('MAPS is empty');
    }

    this.mapIdx = safeIdx;
    this.map = chosenMap;
    this.mapW = chosenMap.w || WW;
    this.mapH = chosenMap.h || WH;
    this.settings = settings;
    this.tiles = this.map.tiles;
    this.solids = this.tiles.filter((t) => t.solid);

    const mainFloor = !this.map.pit ? this.solids.find((t) => t.w >= this.mapW * 0.8) : undefined;
    this.groundY = mainFloor ? mainFloor.y : null;

    this.roundTime = settings.roundTime || 0;

    for (const r of roster) {
      this.addPlayer(r);
    }
    this.resetRound();
  }

  static fromView(
    view: MatchViewInput,
    settings: MatchSettings,
    roster: readonly RosterEntry[],
    localId: string | null,
    options?: MatchOptions,
  ): Match {
    const m = new Match(view.mapIdx, settings, roster, { ...options, isAttract: false });
    m.localId = localId;
    m.round = view.round && view.round > 0 ? view.round : 1;
    m.phase = view.phase === 'matchend' ? 'roundend' : (view.phase ?? 'playing');
    m.phaseT = Math.max(1, view.phaseT ?? 2);
    m.roundTime = view.roundTime ?? 0;
    m.sudden = Boolean(view.sudden);
    m.winner = view.winner ?? null;
    m.matchWinner = null;

    for (const vp of view.players) {
      const p = m.byId(vp.id);
      if (!p) continue;
      p.x = clamp(num(vp.x), PW / 2, m.mapW - PW / 2);
      p.y = num(vp.y);
      p.vx = num(vp.vx);
      p.vy = num(vp.vy);
      p.hp = num(vp.hp);
      p.alive = Boolean(vp.alive);
      p.weapon = isWeaponKey(vp.weapon) ? vp.weapon : null;
      p.ammo = p.weapon ? num(vp.ammo) : 0;
      p.kills = num(vp.kills);
      p.deaths = num(vp.deaths);
      p.score = num(vp.score);
      p.dmg = num(vp.dmg);
      p.facing = vp.facing >= 0 ? 1 : -1;
      p.aim = Number.isFinite(vp.aim) ? vp.aim : 0;
      p.invT = 0.4;

      if (m.groundY !== null && p.y > m.groundY) {
        p.y = m.groundY;
      } else if (!m.map.pit && p.y > m.mapH - 4) {
        p.y = m.floorAt(p.x);
      }
      if (p.y < PHYSICS.skyCapY) {
        p.y = PHYSICS.skyCapY;
      }
      p.safeX = p.x;
      p.safeY = p.y;
      if (p.alive) {
        m.resolveSolids(p, true);
      }
    }

    m.pickups = (view.pickups ?? []).map((k) => ({
      id: k.id,
      x: num(k.x),
      y: num(k.y),
      vx: 0,
      vy: 0,
      kind: k.kind,
      w: isWeaponKey(k.w) ? k.w : 'pistol',
      ammo: num(k.ammo),
      life: 24,
      bob: 0,
    }));
    m.pkId = m.pickups.reduce((acc, k) => Math.max(acc, k.id + 1), 1);

    for (const b of view.barrels ?? []) {
      const mb = m.barrels[b.id];
      if (!mb) continue;
      if (typeof b.x === 'number' && Number.isFinite(b.x)) mb.x = b.x;
      if (typeof b.y === 'number' && Number.isFinite(b.y)) mb.y = b.y;
      mb.hp = b.hp;
      mb.alive = Boolean(b.alive);
      if (!mb.alive) mb.fuse = -1;
    }

    m.events.length = 0;
    return m;
  }

  addPlayer(r: RosterEntry): PlayerState {
    const ci = Math.max(0, Math.trunc(r.ci || 0));
    const skin = SKINS[ci % SKINS.length] ?? SKINS[0] ?? '#f0c39a';
    const p: PlayerState = {
      id: r.id,
      name: r.name,
      color: r.color,
      ci,
      skin,
      bot: Boolean(r.bot),
      dc: false,
      ...(r.team === 0 || r.team === 1 ? { team: r.team } : {}),
      x: 100,
      y: 700,
      safeX: 100,
      safeY: 700,
      vx: 0,
      vy: 0,
      hp: PLAYER_MAX_HP,
      alive: true,
      facing: 1,
      aim: 0,
      onGround: false,
      onOneWay: false,
      weapon: null,
      ammo: 0,
      rtt: 0,
      fireCd: 0,
      punchCd: 0,
      punchT: 0,
      rollCd: 0,
      rollT: 0,
      invT: 0,
      hurtT: 0,
      dropT: 0,
      coyote: 0,
      jbuf: 0,
      regrabT: 0,
      boomAt: 0,
      boomSum: 0,
      lastHitBy: null,
      lastHitAt: 0,
      kills: 0,
      deaths: 0,
      dmg: 0,
      score: 0,
      inputAt: 0,
      input: createDefaultInput(),
      ai: {
        t: 0,
        target: null,
        goal: null,
        fireT: 0,
        strafe: 1,
        jumpT: 0,
        turnT: 0,
        stuckT: 0,
        lastX: 100,
        lastY: 700,
        patrolX: this.mapW / 2,
        swapCd: 0,
        lastDroppedPickupId: -1,
      },
      pending: false,
    };
    this.players.push(p);
    return p;
  }

  removePlayer(id: string): boolean {
    const idx = this.players.findIndex((p) => p.id === id);
    if (idx < 0) return false;
    const p = this.players[idx]!;
    if (p.weapon) {
      this.dropWeapon(p, 0, -180);
    }
    this.players.splice(idx, 1);
    for (const o of this.players) {
      if (o.ai.target === p) o.ai.target = null;
      if (o.ai.goal === p) o.ai.goal = null;
      if (o.lastHitBy === id) o.lastHitBy = null;
    }
    if (this.phase === 'playing') {
      this.checkRoundEnd();
    }
    return true;
  }

  private checkRoundEnd(): void {
    const alive = this.players.filter((p) => p.alive && !p.pending);
    if (this.players.length <= 1) {
      if (this.players.length === 1 && !this.isAttract) {
        this.endRound(alive[0] ?? null);
      }
      return;
    }
    if (this.settings.teamMode) {
      const aliveTeams = new Set<number>();
      let unteamedAlive = 0;
      for (const p of alive) {
        if (p.team === 0 || p.team === 1) aliveTeams.add(p.team);
        else unteamedAlive += 1;
      }
      if (aliveTeams.size + unteamedAlive <= 1) {
        this.endRound(alive[0] ?? null);
      }
    } else if (alive.length <= 1) {
      this.endRound(alive[0] ?? null);
    }
  }

  byId(id: string | null | undefined): PlayerState | undefined {
    if (!id) return undefined;
    return this.players.find((p) => p.id === id);
  }

  areTeammates(a: PlayerState | null | undefined, b: PlayerState | null | undefined): boolean {
    if (!this.settings.teamMode || !a || !b || a === b) return false;
    return (a.team === 0 || a.team === 1) && a.team === b.team;
  }

  resetRound(): void {
    const sp = this.map.spawns.slice();
    for (let i = sp.length - 1; i > 0; i--) {
      const j = randInt(this.rng, 0, i);
      const cur = sp[i];
      const swap = sp[j];
      if (cur && swap) {
        sp[i] = swap;
        sp[j] = cur;
      }
    }

    this.players.forEach((p, i) => {
      const s = sp[i % sp.length] ?? [this.mapW / 2, this.mapH - 180];
      p.x = clamp(s[0] + randRange(this.rng, -12, 12), PW / 2 + 4, this.mapW - PW / 2 - 4);
      p.y = s[1];
      p.safeX = p.x;
      p.safeY = p.y;
      p.vx = 0;
      p.vy = 0;
      p.hp = PLAYER_MAX_HP;
      p.alive = true;
      p.pending = false;
      p.onGround = true;
      p.onOneWay = this.tiles.some(
        (t) => !t.solid && Math.abs(t.y - s[1]) < 4 && p.x >= t.x && p.x <= t.x + t.w,
      );
      p.coyote = 0;
      p.jbuf = 0;
      p.weapon = null;
      p.ammo = 0;
      p.fireCd = 0;
      p.punchCd = 0;
      p.punchT = 0;
      p.rollT = 0;
      p.rollCd = 0;
      p.invT = SPAWN_INVULN;
      p.hurtT = 0;
      p.dropT = 0;
      p.regrabT = 0;
      p.boomSum = 0;
      p.boomAt = 0;
      p.lastHitBy = null;
      p.lastHitAt = 0;
      p.facing = p.x < this.mapW / 2 ? 1 : -1;
      p.aim = p.facing > 0 ? 0 : Math.PI;
      if (p.bot) {
        p.ai.t = randRange(this.rng, 0.12, 0.35);
        p.ai.fireT = randRange(this.rng, 0.35, 0.9);
        p.ai.jumpT = randRange(this.rng, 0.25, 0.65);
        p.ai.stuckT = 0;
        p.ai.lastX = p.x;
        p.ai.lastY = p.y;
        p.ai.patrolX = randRange(this.rng, 140, this.mapW - 140);
        p.ai.swapCd = 0;
        p.ai.lastDroppedPickupId = -1;
        p.ai.goal = null;
      }
      this.resolveSolids(p, true);
    });

    this.bullets.length = 0;
    this.pickups.length = 0;
    this.barrels = this.settings.barrels ? this.spawnRandomBarrels() : [];
    this.roundTime = this.settings.roundTime || 0;
    this.freeT = 0;
    this.sudden = false;
    this.spawnT = 1.2;

    const initPickups = this.mapW >= 2000 ? 5 : 3;
    for (let i = 0; i < initPickups; i++) {
      this.spawnPickup();
    }

    this.phase = 'countdown';
    this.phaseT = ROUND_COUNTDOWN;
    this.winner = null;
    this.lastBarrelsSig = '';
    this.lastPickupsSig = '';
    this.events.push({ t: 'round', n: this.round });
  }

  private spawnRandomBarrels(): BarrelState[] {
    const desired = clamp(this.map.barrelCount || 3, 1, 8);
    // Filter spots strictly clear of all player spawns (>= 95px)
    const pool = this.map.barrels
      .filter((spot) =>
        this.map.spawns.every((sp) => Math.hypot(spot[0] - sp[0], spot[1] - sp[1]) >= 95),
      )
      .slice();

    // Fisher-Yates shuffle with deterministic match rng
    for (let i = pool.length - 1; i > 0; i--) {
      const j = randInt(this.rng, 0, i);
      const cur = pool[i];
      const swap = pool[j];
      if (cur && swap) {
        pool[i] = swap;
        pool[j] = cur;
      }
    }

    const chosen: BarrelState[] = [];
    for (const [bx, by] of pool) {
      if (chosen.length >= desired) break;
      const tooClose = chosen.some((other) => Math.hypot(other.x - bx, other.y - by) < 90);
      if (tooClose) continue;
      // Add slight horizontal jitter within flat surface bounds while keeping spawn clearance
      const jitter = randRange(this.rng, -24, 24);
      const jx = clamp(Math.round(bx + jitter), 48, this.mapW - 48);
      const onSurface = this.tiles.some(
        (t) => Math.abs(t.y - by) <= 4 && jx >= t.x + 22 && jx <= t.x + t.w - 22,
      );
      const clearOfSpawns = this.map.spawns.every(
        (sp) => Math.hypot(jx - sp[0], by - sp[1]) >= 90,
      );
      const clearOfOthers = chosen.every(
        (other) => Math.hypot(other.x - jx, other.y - by) >= 88,
      );
      const fx = onSurface && clearOfSpawns && clearOfOthers ? jx : bx;
      chosen.push({
        id: chosen.length,
        x: fx,
        y: by,
        hp: BARREL_HP,
        alive: true,
        fuse: 0,
        src: null,
      });
    }
    return chosen;
  }

  floorAt(x: number): number {
    let best: number | null = null;
    for (const t of this.solids) {
      if (x + PW / 2 > t.x && x - PW / 2 < t.x + t.w) {
        if (best === null || t.y < best) best = t.y;
      }
    }
    if (best !== null) return best;
    const wide = this.solids.find((t) => t.w >= this.mapW * 0.8);
    return wide ? wide.y : this.mapH - 80;
  }

  /**
   * Gerçek minimum-penetration AABB ayrıştırması:
   * Ana zeminde ASLA aşağı veya yanlara ışınlamaz (v1.7 düzeltmesi).
   */
  resolveSolids(p: PlayerState, preferUp: boolean): void {
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      for (const t of this.solids) {
        if (p.x + PW / 2 <= t.x || p.x - PW / 2 >= t.x + t.w || p.y <= t.y || p.y - PH >= t.y + t.h) {
          continue;
        }
        const penTop = p.y - t.y;
        const penBot = t.y + t.h - (p.y - PH);
        const penL = p.x + PW / 2 - t.x;
        const penR = t.x + t.w - (p.x - PW / 2);
        const minX = Math.min(penL, penR);

        if (
          (t.w >= this.mapW * 0.8 && p.y > t.y) ||
          (t.w >= 240 && penTop <= Math.max(48, t.h * 0.6)) ||
          (preferUp && penTop <= minX + 20)
        ) {
          p.y = t.y;
          if (p.vy > 0) p.vy = 0;
          p.onGround = true;
          p.onOneWay = false;
          moved = true;
          continue;
        }

        const minPen = Math.min(penTop, penBot, penL, penR);
        if (minPen === penTop) {
          p.y = t.y;
          if (p.vy > 0) p.vy = 0;
          p.onGround = true;
          p.onOneWay = false;
        } else if (minPen === penBot) {
          p.y = t.y + t.h + PH;
          if (p.vy < 0) p.vy = 0;
        } else if (minPen === penL) {
          p.x = t.x - PW / 2;
          if (p.vx > 0) p.vx = 0;
        } else {
          p.x = t.x + t.w + PW / 2;
          if (p.vx < 0) p.vx = 0;
        }
        moved = true;
      }
      if (!moved) break;
    }

    // Üst üste binmiş katı karolar arasında sıkışma kurtarma (ör. METRO platformu)
    for (const t of this.solids) {
      if (p.x + PW / 2 > t.x && p.x - PW / 2 < t.x + t.w && p.y > t.y + 1 && p.y - PH < t.y + t.h - 1) {
        p.y = this.floorAt(p.x);
        if (p.vy > 0) p.vy = 0;
        p.onGround = true;
        p.onOneWay = false;
        break;
      }
    }
  }

  spawnPickup(): void {
    if (this.pickups.length >= MAX_PICKUPS) return;
    const free = this.map.wspawn.filter(
      (s) => !this.pickups.some((k) => Math.abs(k.x - s[0]) < 40 && Math.abs(k.y - s[1]) < 40),
    );
    if (!free.length) return;
    const s = pickOne(this.rng, free);
    const health = this.rng.next() < HEALTH_DROP_CHANCE;
    const wk = pickOne(this.rng, DROP_WEIGHTS);
    this.pickups.push({
      id: this.pkId++,
      x: s[0],
      y: s[1] - 18,
      vx: 0,
      vy: 0,
      kind: health ? 'health' : 'weapon',
      w: wk,
      ammo: health ? 0 : WEAPONS[wk].ammo,
      life: PICKUP_LIFE,
      bob: randRange(this.rng, 0, 6),
    });
    this.events.push({ t: 'spawn', x: s[0], y: s[1] - 18, c: health ? '#9dff3c' : WEAPONS[wk].c });
  }

  setInput(id: string, inp: InputState): void {
    const p = this.byId(id);
    if (!p) return;
    p.input = { ...inp };
    p.inputAt = this.clock.now();
  }

  los(x1: number, y1: number, x2: number, y2: number): boolean {
    const d = Math.hypot(x2 - x1, y2 - y1);
    const n = Math.max(2, Math.ceil(d / 24));
    for (let i = 1; i < n; i++) {
      const x = lerp(x1, x2, i / n);
      const y = lerp(y1, y2, i / n);
      for (const t of this.solids) {
        if (x > t.x && x < t.x + t.w && y > t.y && y < t.y + t.h) return false;
      }
    }
    return true;
  }

  muzzlePos(x: number, y: number, angle: number, len: number): { x: number; y: number; blocked: boolean } {
    const steps = 8;
    let lx = x;
    let ly = y;
    for (let i = 1; i <= steps; i++) {
      const nx = x + Math.cos(angle) * ((len * i) / steps);
      const ny = y + Math.sin(angle) * ((len * i) / steps);
      let blocked = false;
      for (const t of this.solids) {
        if (nx > t.x && nx < t.x + t.w && ny > t.y && ny < t.y + t.h) {
          blocked = true;
          break;
        }
      }
      if (blocked) return { x: lx, y: ly, blocked: true };
      lx = nx;
      ly = ny;
    }
    return { x: lx, y: ly, blocked: false };
  }

  step(dt: number): void {
    if (!Number.isFinite(dt) || dt <= 0) return;

    if (this.phase === 'countdown') {
      const before = Math.ceil(this.phaseT);
      this.phaseT -= dt;
      const after = Math.ceil(this.phaseT);
      if (after !== before && after > 0) this.events.push({ t: 'tick' });
      if (this.phaseT <= 0) {
        this.phase = 'playing';
        this.events.push({ t: 'go' });
      }
    } else if (this.phase === 'playing') {
      if (this.roundTime > 0) {
        this.roundTime -= dt;
        if (this.roundTime <= 0 && !this.sudden) {
          this.sudden = true;
          this.roundTime = 0;
          this.events.push({ t: 'sudden' });
        }
      } else {
        this.freeT += dt;
        if (this.freeT > FREE_MODE_SUDDEN_AFTER && !this.sudden) {
          this.sudden = true;
          this.events.push({ t: 'sudden' });
        }
      }

      this.spawnT -= dt;
      if (this.spawnT <= 0) {
        const rate = SPAWN_RATES[this.settings.rate] ?? SPAWN_RATES.normal;
        this.spawnT = rate * randRange(this.rng, 0.75, 1.25);
        this.spawnPickup();
      }
    } else if (this.phase === 'roundend') {
      this.phaseT -= dt;
      if (this.phaseT <= 0) {
        this.nextRound();
      }
    }

    const active = this.phase === 'playing';
    const now = this.clock.now();

    for (const p of this.players) {
      if (!p.alive) continue;
      p.fireCd -= dt;
      p.punchCd -= dt;
      p.rollCd -= dt;
      p.invT -= dt;
      p.hurtT -= dt;
      p.dropT -= dt;
      p.punchT -= dt;
      p.regrabT -= dt;
      if (p.rollT > 0) p.rollT -= dt;

      if (p.bot || p.dc) {
        this.botThink(p, dt, active);
      } else if (p.id !== this.localId && now - p.inputAt > INPUT_STALE_TIMEOUT_MS) {
        const i = p.input;
        i.mx = 0;
        i.fire = false;
        i.jump = false;
        i.punch = false;
        i.pick = false;
        i.roll = false;
        i.down = false;
      }

      if (!active || p.pending) {
        p.vx = approach(p.vx, 0, PHYSICS.inactiveDecel * dt);
        p.input.jump = false;
        p.input.punch = false;
        p.input.pick = false;
        p.input.roll = false;
      } else {
        this.control(p, p.input, dt);
        p.input.jump = false;
        p.input.punch = false;
        p.input.pick = false;
        p.input.roll = false;
      }

      this.physics(p, dt);

      if (this.sudden && active) {
        p.hp -= SUDDEN_DEATH_DPS * dt;
        if (p.hp <= 0) this.kill(p, null, 'sudden');
      }
      if (this.map.pit && p.y > this.mapH + PHYSICS.pitKillOffsetY) {
        const attacker =
          p.lastHitBy && now - p.lastHitAt <= 4000 ? (this.byId(p.lastHitBy) ?? null) : null;
        this.kill(p, attacker, 'pit');
      }
    }

    this.stepBullets(dt);
    this.stepPickups(dt);
    this.stepBarrels(dt);

    if (active && this.phase === 'playing' && this.players.length > 1) {
      this.checkRoundEnd();
    }
  }

  control(p: PlayerState, inp: InputState, dt: number): void {
    const rolling = p.rollT > 0;
    const mx = Number.isFinite(inp.mx) ? clamp(inp.mx, -1, 1) : 0;

    if (!rolling) {
      const acc = p.onGround ? PHYSICS.groundAccel : PHYSICS.airAccel;
      const dec = p.onGround ? PHYSICS.groundDecel : PHYSICS.airDecel;
      const speedMult = p.bot
        ? this.settings.botLevel === 'easy'
          ? 0.62
          : this.settings.botLevel === 'normal'
            ? 0.76
            : 0.88
        : 1;
      if (mx !== 0) {
        p.vx = approach(p.vx, mx * MOVE * speedMult, acc * dt);
      } else {
        p.vx = approach(p.vx, 0, dec * dt);
      }
    }

    if (inp.roll && p.rollCd <= 0 && p.onGround) {
      p.rollT = ROLLD;
      p.rollCd = PHYSICS.rollCooldown;
      p.invT = PHYSICS.rollInvuln;
      const dir: 1 | -1 = mx !== 0 ? (mx > 0 ? 1 : -1) : p.facing;
      p.facing = dir;
      p.vx = dir * ROLLV;
      this.events.push({ t: 'roll', x: p.x, y: p.y, c: p.color });
    }

    if (inp.jump) {
      p.jbuf = PHYSICS.jumpBuffer;
    } else {
      p.jbuf -= dt;
    }

    if (p.onGround) {
      p.coyote = PHYSICS.coyoteTime;
    } else {
      p.coyote -= dt;
    }

    const canCancelRoll = !rolling || p.rollT < PHYSICS.rollJumpCancelBelow;
    if (p.jbuf > 0 && p.coyote > 0 && canCancelRoll) {
      const onSolidHere = this.solids.some(
        (t) => p.x + PW / 2 > t.x && p.x - PW / 2 < t.x + t.w && Math.abs(p.y - t.y) <= 4,
      );
      const dropHitsSolid = this.solids.some(
        (t) => p.x + PW / 2 > t.x && p.x - PW / 2 < t.x + t.w && p.y + 4 > t.y && p.y + 4 - PH < t.y + t.h,
      );

      if (inp.down && p.onOneWay && !onSolidHere && !dropHitsSolid) {
        p.dropT = PHYSICS.oneWayDropTime;
        p.coyote = 0;
        p.jbuf = 0;
        p.onGround = false;
        p.onOneWay = false;
        p.y += 4;
      } else {
        p.rollT = 0;
        p.vy = -JUMPV;
        p.onGround = false;
        p.onOneWay = false;
        p.coyote = 0;
        p.jbuf = 0;
        if (mx !== 0 && Math.abs(p.vx) < Math.abs(mx * MOVE * 0.78)) {
          p.vx = mx * MOVE * 0.86;
        }
        this.events.push({ t: 'jump', x: p.x, y: p.y });
      }
    }

    let autoTargetInRange = false;
    if (
      inp.aimMode === 'mouse' &&
      Number.isFinite(inp.ax) &&
      Number.isFinite(inp.ay) &&
      (inp.ax !== 0 || inp.ay !== 0)
    ) {
      p.aim = Math.atan2(inp.ay - (p.y - AIM_Y), inp.ax - p.x);
    } else if (inp.aimMode === 'stick' && Number.isFinite(inp.aim)) {
      p.aim = inp.aim;
    } else {
      let best: PlayerState | null = null;
      let bd = p.weapon ? Math.max(WEAPONS[p.weapon].range * 1.32, 380) : 130;
      for (const o of this.players) {
        if (o === p || !o.alive || this.areTeammates(p, o)) continue;
        const d = Math.hypot(o.x - p.x, o.y - p.y);
        if (d < bd && this.los(p.x, p.y - AIM_Y, o.x, o.y - AIM_Y)) {
          bd = d;
          best = o;
        }
      }
      if (best) {
        autoTargetInRange = true;
      } else if (mx !== 0) {
        p.facing = mx > 0 ? 1 : -1;
      }
      p.aim = best ? ang(p.x, p.y - AIM_Y, best.x, best.y - 28) : p.facing > 0 ? 0 : Math.PI;
    }
    void autoTargetInRange;

    if (!Number.isFinite(p.aim)) {
      p.aim = p.facing > 0 ? 0 : Math.PI;
    }
    if (Math.abs(Math.cos(p.aim)) > 0.15) {
      p.facing = Math.cos(p.aim) > 0 ? 1 : -1;
    } else if (mx !== 0) {
      p.facing = mx > 0 ? 1 : -1;
    }

    if (inp.punch && p.punchCd <= 0) this.punch(p);
    if (inp.fire && p.regrabT <= 0) {
      if (p.weapon && p.ammo > 0) {
        if (p.fireCd <= 0) this.shoot(p);
      } else if (p.weapon && p.ammo <= 0) {
        if (p.fireCd <= 0) {
          p.fireCd = 0.3;
          this.events.push({ t: 'empty', x: p.x, y: p.y });
        }
      } else if (p.punchCd <= 0) {
        this.punch(p);
      }
    }
    if (inp.pick) this.pickAction(p);
  }

  physics(p: PlayerState, dt: number): void {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.vx) || !Number.isFinite(p.vy)) {
      p.x = Number.isFinite(p.safeX) ? p.safeX : this.mapW / 2;
      p.y = Number.isFinite(p.safeY) ? p.safeY : this.mapH - 180;
      p.vx = 0;
      p.vy = 0;
    }

    const g = p.vy > 0 ? FALL_GRAV : GRAV;
    p.vy += g * dt;
    if (p.vy > PHYSICS.maxFallSpeed) p.vy = PHYSICS.maxFallSpeed;
    if (p.vy < PHYSICS.maxRiseSpeed) p.vy = PHYSICS.maxRiseSpeed;

    const prevX = p.x;
    const prevY = p.y;
    const prevVy = p.vy;

    // Yatay geçiş
    p.x += p.vx * dt;
    for (const t of this.solids) {
      if (p.x + PW / 2 <= t.x || p.x - PW / 2 >= t.x + t.w) continue;
      if (p.y <= t.y + 2 || p.y - PH >= t.y + t.h - 2) continue;
      const fromLeft = prevX + PW / 2 <= t.x + 2;
      const fromRight = prevX - PW / 2 >= t.x + t.w - 2;
      if (!fromLeft && !fromRight) continue;
      if (p.y - t.y <= PHYSICS.ledgeForgivenessY && p.vy >= PHYSICS.ledgeForgivenessMinVy && p.vx !== 0) {
        p.y = t.y;
        p.vy = 0;
        continue;
      }
      if (fromLeft) {
        p.x = t.x - PW / 2;
        if (p.vx > 0) p.vx = 0;
      } else if (fromRight) {
        p.x = t.x + t.w + PW / 2;
        if (p.vx < 0) p.vx = 0;
      }
    }
    p.x = clamp(p.x, PW / 2, this.mapW - PW / 2);

    // Dikey geçiş
    p.y += p.vy * dt;
    const wasAir = !p.onGround;
    let onSolid = false;
    p.onGround = false;
    p.onOneWay = false;

    for (const t of this.tiles) {
      if (t.solid) {
        if (p.x + PW / 2 <= t.x || p.x - PW / 2 >= t.x + t.w) continue;
        if (p.vy >= 0 && prevY <= t.y + 8 && p.y >= t.y) {
          p.y = t.y;
          p.vy = 0;
          p.onGround = true;
          onSolid = true;
          p.onOneWay = false;
        } else if (p.vy < 0 && prevY - PH >= t.y + t.h - 8 && p.y - PH <= t.y + t.h) {
          p.y = t.y + t.h + PH;
          p.vy = 0;
        }
      } else {
        if (p.x + PW / 2 - 3 <= t.x || p.x - PW / 2 + 3 >= t.x + t.w) continue;
        if (p.vy >= 0 && prevY <= t.y + 8 && p.y >= t.y && p.dropT <= 0 && !onSolid) {
          p.y = t.y;
          p.vy = 0;
          p.onGround = true;
          p.onOneWay = true;
        }
      }
    }

    this.resolveSolids(p, false);
    p.x = clamp(p.x, PW / 2, this.mapW - PW / 2);

    if (p.y < PHYSICS.skyCapY) {
      p.y = PHYSICS.skyCapY;
      if (p.vy < 0) p.vy = 0;
    }

    // Çukursuz haritalarda sert zemin değişmezi (v1.7)
    if (this.groundY !== null && p.y > this.groundY) {
      p.y = this.groundY;
      if (p.vy > 0) p.vy = 0;
      p.onGround = true;
      p.onOneWay = false;
    } else if (!this.map.pit && p.y > this.mapH - 4) {
      p.y = this.floorAt(p.x);
      p.vy = 0;
      p.onGround = true;
      p.onOneWay = false;
    }

    if (p.onGround && Number.isFinite(p.x) && Number.isFinite(p.y)) {
      p.safeX = p.x;
      p.safeY = p.y;
    }
    if (p.onGround && wasAir && prevVy > 180) {
      this.events.push({ t: 'land', x: p.x, y: p.y });
    }
  }

  shoot(p: PlayerState): void {
    if (!p.weapon) return;
    const w = WEAPONS[p.weapon];
    p.fireCd = w.rof;
    p.ammo -= 1;

    const sx = p.x;
    const sy = p.y - AIM_Y;

    const muz = this.muzzlePos(sx, sy, p.aim, 24);
    const ox = muz.x;
    const oy = muz.y;

    if (muz.blocked) {
      if (w.rocket) {
        this.explode(
          ox,
          oy,
          w.blastRadius ?? ROCKET_BLAST_RADIUS,
          w.blastDamage ?? ROCKET_BLAST_DAMAGE,
          p,
          w.c,
        );
      } else {
        this.events.push({ t: 'spark', x: ox, y: oy, c: w.c });
      }
    } else {
      for (let i = 0; i < w.pel; i++) {
        const a = p.aim + randRange(this.rng, -w.spread, w.spread);
        this.bullets.push({
          x: ox,
          y: oy,
          vx: Math.cos(a) * w.spd,
          vy: Math.sin(a) * w.spd,
          dmg: w.dmg,
          own: p.id,
          life: w.life || 1.3,
          type: w.rocket ? 'rocket' : 'bullet',
          c: w.c,
          ci: p.ci,
          gravity: w.gravity,
          blastRadius: w.blastRadius,
          blastDamage: w.blastDamage,
          startX: ox,
          startY: oy,
          falloffStart: w.falloffStart,
          minDmgMult: w.minDmgMult,
        });
      }
    }

    const recScale = p.onGround ? 0.8 : 0.65;
    p.vx -= Math.cos(p.aim) * w.rec * recScale;
    if (!p.onGround) {
      p.vy -= Math.sin(p.aim) * w.rec * 0.32;
    }

    this.events.push({ t: 'shot', x: ox, y: oy, a: p.aim, w: p.weapon, c: p.color, ci: p.ci });
    if (p.ammo <= 0) {
      // Mermisi biten silah elde kalmaz; otomatik olarak kaybolur
      p.weapon = null;
      p.ammo = 0;
      p.fireCd = Math.min(p.fireCd, 0.22);
      this.events.push({ t: 'empty', x: p.x, y: p.y });
      this.events.push({ t: 'throw', x: p.x, y: p.y - 24 });
      this.events.push({ t: 'spark', x: ox, y: oy, c: w.c });
    }
  }

  punch(p: PlayerState): void {
    p.punchCd = PUNCH_COOLDOWN;
    p.punchT = PUNCH_DURATION;
    const px = p.x + p.facing * 25;
    const py = p.y - 28;
    let hit = false;

    for (const o of this.players) {
      if (o === p || !o.alive || o.invT > 0 || this.areTeammates(p, o)) continue;
      if (Math.abs(o.x - px) < 32 && Math.abs(o.y - 26 - py) < 36) {
        hit = true;
        this.damage(o, PUNCH_DAMAGE, p, ang(p.x, p.y, o.x, o.y), 'punch');
        o.vx += p.facing * PUNCH_KNOCKBACK_X;
        o.vy = PUNCH_KNOCKBACK_Y;
        o.regrabT = REGRAB;
        if (o.weapon && this.rng.next() < DISARM_CHANCE) {
          this.dropWeapon(o, p.facing * 260, -260);
          this.events.push({ t: 'disarm', x: o.x, y: o.y - 30 });
        }
      }
    }

    for (const b of this.barrels) {
      if (b.alive && Math.abs(b.x - px) < 34 && Math.abs(b.y - 22 - py) < 40) {
        hit = true;
        this.hitBarrel(b, 14, p);
      }
    }

    this.events.push({ t: 'punch', x: px, y: py, hit, c: p.color, f: p.facing });
  }

  dropWeapon(p: PlayerState, vx?: number, vy?: number): PickupState | null {
    if (!p.weapon) return null;
    const dropped: PickupState = {
      id: this.pkId++,
      x: p.x,
      y: p.y - 26,
      vx: vx !== undefined ? vx : randRange(this.rng, -90, 90),
      vy: vy !== undefined ? vy : -220,
      kind: 'weapon',
      w: p.weapon,
      ammo: p.ammo,
      life: DROPPED_WEAPON_LIFE,
      bob: 0,
    };
    this.pickups.push(dropped);
    p.weapon = null;
    p.ammo = 0;
    return dropped;
  }

  pickAction(p: PlayerState): void {
    let best: PickupState | null = null;
    let bd = PICKUP_INTERACT_RADIUS;

    for (const k of this.pickups) {
      if (k.kind === 'weapon' && k.ammo <= 0) continue;
      if (k.kind === 'health' && p.hp >= PLAYER_MAX_HP) continue;
      // Bots temporarily ignore the exact weapon they just dropped so they never juggle it
      if (
        p.bot &&
        k.kind === 'weapon' &&
        p.ai.swapCd > 0 &&
        k.id === p.ai.lastDroppedPickupId
      ) {
        continue;
      }
      const d = Math.hypot(k.x - p.x, k.y - (p.y - 26));
      if (d < bd) {
        bd = d;
        best = k;
      }
    }

    if (best) {
      if (best.kind === 'health') {
        p.hp = Math.min(PLAYER_MAX_HP, p.hp + HEALTH_PACK_HEAL);
        this.events.push({ t: 'heal', x: p.x, y: p.y - 34 });
      } else {
        if (p.weapon) {
          const prev = this.dropWeapon(p, p.facing * 200, -240);
          if (p.bot && prev) {
            p.ai.lastDroppedPickupId = prev.id;
            p.ai.swapCd = 2.0;
          }
        }
        p.weapon = best.w;
        p.ammo = best.ammo;
        p.regrabT = REGRAB;
        this.events.push({ t: 'pick', x: p.x, y: p.y - 34, c: WEAPONS[best.w].c, w: best.w });
      }
      const idx = this.pickups.indexOf(best);
      if (idx >= 0) this.pickups.splice(idx, 1);
    } else if (p.weapon) {
      const prev = this.dropWeapon(p, p.facing * 430, -200);
      if (p.bot && prev) {
        p.ai.lastDroppedPickupId = prev.id;
        p.ai.swapCd = 1.6;
      }
      this.events.push({ t: 'throw', x: p.x, y: p.y - 28 });
    }
  }

  damage(o: PlayerState, amount: number, src: PlayerState | null, dir: number, kind: DamageKind): void {
    if (!o.alive || o.invT > 0 || this.areTeammates(src, o)) return;
    let dmg = amount;
    if (!Number.isFinite(dmg) || dmg <= 0) return;

    const now = this.clock.now();
    if (kind === 'boom') {
      if (now - o.boomAt > BOOM_WINDOW) {
        o.boomAt = now;
        o.boomSum = 0;
      }
      const room = Math.max(0, BOOM_CAP - o.boomSum);
      dmg = Math.min(dmg, room);
      o.boomSum += dmg;
      if (dmg <= 0.5) return;
    }

    o.hp -= dmg;
    o.hurtT = 0.18;
    if (src && src !== o) {
      src.dmg += Math.min(dmg, o.hp + dmg);
      o.lastHitBy = src.id;
      o.lastHitAt = now;
    }
    this.events.push({ t: 'hit', x: o.x, y: o.y - 28, d: Math.round(dmg), c: o.color, dir, kind });
    if (o.hp <= 0) {
      this.kill(o, src, kind);
    }
  }

  kill(o: PlayerState, src: PlayerState | null, kind: DamageKind): void {
    if (!o.alive) return;
    o.alive = false;
    o.hp = 0;
    o.deaths += 1;
    const kb = src ? ang(src.x, src.y, o.x, o.y) : randRange(this.rng, -3, -0.2);

    if (kind !== 'pit') {
      this.dropWeapon(o, Math.cos(kb) * 180, -300);
    } else {
      o.weapon = null;
      o.ammo = 0;
    }

    if (src && src !== o) {
      src.kills += 1;
    }

    this.events.push({
      t: 'kill',
      k: src ? src.id : null,
      kn: src ? src.name : null,
      kc: src ? src.color : '#ff3b30',
      v: o.id,
      vn: o.name,
      vc: o.color,
      x: o.x,
      y: o.y - 26,
      kind,
      kb,
    });
  }

  hitBarrel(b: BarrelState, dmg: number, src: PlayerState | null): void {
    if (!b.alive) return;
    b.hp -= dmg;
    if (b.hp <= 0) {
      b.alive = false;
      b.fuse = BARREL_FUSE;
      b.src = src;
    }
  }

  explode(x: number, y: number, radius: number, dmg: number, src: PlayerState | null, col?: string): void {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    this.events.push({ t: 'boom', x, y, r: radius, c: col ?? '#ff7a18' });

    const now = this.clock.now();
    for (const o of this.players) {
      if (!o.alive || o.invT > 0 || this.areTeammates(src, o)) continue;
      const d = Math.hypot(o.x - x, o.y - 26 - y);
      if (d < radius && this.los(x, y, o.x, o.y - 26)) {
        const fall = 1 - d / radius;
        const f = fall * 0.8 + 0.2;
        const a = ang(x, y, o.x, o.y - 26);
        this.damage(o, dmg * f, src, a, 'boom');
        if (src && src !== o) {
          o.lastHitBy = src.id;
          o.lastHitAt = now;
        }
        o.vx += Math.cos(a) * 430 * f;
        o.vy += Math.sin(a) * 380 * f - 160 * f;
      }
    }

    for (const b of this.barrels) {
      if (
        b.alive &&
        Math.hypot(b.x - x, b.y - 22 - y) < radius * BARREL_CHAIN_RADIUS_MULT &&
        this.los(x, y, b.x, b.y - 22)
      ) {
        this.hitBarrel(b, BARREL_CHAIN_DAMAGE, src);
      }
    }
  }

  stepBullets(dt: number): void {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      if (!b) continue;
      b.life -= dt;
      if (b.life <= 0 || !Number.isFinite(b.x) || !Number.isFinite(b.y)) {
        if (b.type === 'rocket' && Number.isFinite(b.x) && Number.isFinite(b.y)) {
          this.explode(
            b.x,
            b.y,
            b.blastRadius ?? ROCKET_BLAST_RADIUS,
            b.blastDamage ?? ROCKET_BLAST_DAMAGE,
            this.byId(b.own) ?? null,
            b.c,
          );
        }
        this.bullets.splice(i, 1);
        continue;
      }

      const owner = this.byId(b.own) ?? null;
      const pad =
        owner && !owner.bot && owner.id !== this.localId
          ? clamp((owner.rtt / 2 / 1000) * 300, 0, 14)
          : 0;
      const sp = Math.hypot(b.vx, b.vy);
      const steps = Math.max(1, Math.ceil((sp * dt) / 12));
      let dead = false;
      let exploded = false;

      for (let s = 0; s < steps && !dead; s++) {
        const prevX = b.x;
        const prevY = b.y;
        b.x += (b.vx * dt) / steps;
        b.y += (b.vy * dt) / steps;
        if (b.type === 'rocket') {
          b.vy += ((b.gravity ?? ROCKET_GRAVITY) * dt) / steps;
        }
        if (b.x < -60 || b.x > this.mapW + 60 || b.y > this.mapH + 220 || b.y < -300) {
          dead = true;
          exploded = true;
          break;
        }

        for (const t of this.solids) {
          if (b.x > t.x && b.x < t.x + t.w && b.y > t.y && b.y < t.y + t.h) {
            dead = true;
            this.events.push({ t: 'spark', x: b.x, y: b.y, c: b.c });
            break;
          }
        }
        if (dead) break;

        for (const p of this.players) {
          if (!p.alive || p.id === b.own || p.invT > 0 || this.areTeammates(owner, p)) continue;
          const isRocket = b.type === 'rocket';
          const hitPad = (isRocket ? ROCKET_HIT_PAD : 2) + pad;
          const hit = isRocket
            ? segmentHitsBox(
                prevX,
                prevY,
                b.x,
                b.y,
                p.x - PW / 2 - hitPad,
                p.y - HIT_H - hitPad,
                p.x + PW / 2 + hitPad,
                p.y + hitPad,
              )
            : b.x > p.x - PW / 2 - hitPad &&
              b.x < p.x + PW / 2 + hitPad &&
              b.y > p.y - HIT_H - hitPad &&
              b.y < p.y + hitPad;
          if (hit) {
            if (isRocket) {
              this.explode(
                b.x,
                b.y,
                b.blastRadius ?? ROCKET_BLAST_RADIUS,
                b.blastDamage ?? ROCKET_BLAST_DAMAGE,
                owner,
                b.c,
              );
              exploded = true;
            } else {
              let dmg = b.dmg;
              if (
                b.falloffStart !== undefined &&
                b.minDmgMult !== undefined &&
                b.startX !== undefined &&
                b.startY !== undefined
              ) {
                const traveled = Math.hypot(b.x - b.startX, b.y - b.startY);
                if (traveled > b.falloffStart) {
                  const t = clamp((traveled - b.falloffStart) / Math.max(120, b.falloffStart * 0.75), 0, 1);
                  dmg = b.dmg * (1 - t * (1 - b.minDmgMult));
                }
              }
              this.damage(p, dmg, owner, ang(b.x - b.vx, b.y - b.vy, b.x, b.y), 'gun');
              p.vx += Math.sign(b.vx) * 72;
            }
            dead = true;
            break;
          }
        }
        if (dead) break;

        for (const br of this.barrels) {
          if (!br.alive) continue;
          if (b.x > br.x - 16 && b.x < br.x + 16 && b.y > br.y - 44 && b.y < br.y) {
            if (b.type === 'rocket') {
              this.explode(
                b.x,
                b.y,
                b.blastRadius ?? ROCKET_BLAST_RADIUS,
                b.blastDamage ?? ROCKET_BLAST_DAMAGE,
                owner,
                b.c,
              );
              exploded = true;
            } else {
              this.hitBarrel(br, b.dmg, owner);
            }
            this.events.push({ t: 'spark', x: b.x, y: b.y, c: '#ffb020' });
            dead = true;
            break;
          }
        }
      }

      if (dead) {
        if (b.type === 'rocket' && !exploded) {
          this.explode(
            b.x,
            b.y,
            b.blastRadius ?? ROCKET_BLAST_RADIUS,
            b.blastDamage ?? ROCKET_BLAST_DAMAGE,
            owner,
            b.c,
          );
        }
        this.bullets.splice(i, 1);
      }
    }
  }

  stepPickups(dt: number): void {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const k = this.pickups[i];
      if (!k) continue;
      k.life -= dt;
      k.bob += dt;
      if (k.life <= 0) {
        this.pickups.splice(i, 1);
        continue;
      }

      k.vy += GRAV * 0.7 * dt;
      const prevX = k.x;
      const prevY = k.y;
      k.x += k.vx * dt;
      k.y += k.vy * dt;
      k.vx *= Math.pow(0.96, dt * 60);
      k.x = clamp(k.x, 14, this.mapW - 14);

      for (const t of this.solids) {
        if (k.x + 8 > t.x && k.x - 8 < t.x + t.w && k.y > t.y + 4 && k.y - 20 < t.y + t.h) {
          if (prevX + 8 <= t.x + 2) {
            k.x = t.x - 8;
            k.vx *= -0.3;
          } else if (prevX - 8 >= t.x + t.w - 2) {
            k.x = t.x + t.w + 8;
            k.vx *= -0.3;
          } else if (k.y - t.y <= 28) {
            k.y = t.y;
            k.vy = 0;
            k.vx *= 0.6;
          }
        }
      }

      for (const t of this.tiles) {
        if (k.x < t.x - 6 || k.x > t.x + t.w + 6) continue;
        if (k.vy >= 0 && prevY <= t.y + 6 && k.y >= t.y) {
          k.y = t.y;
          k.vy = 0;
          k.vx *= 0.6;
        }
      }

      if (k.y > this.mapH + 200) {
        this.pickups.splice(i, 1);
      }
    }
  }

  stepBarrels(dt: number): void {
    for (const b of this.barrels) {
      if (!b.alive && b.fuse > 0) {
        b.fuse -= dt;
        if (b.fuse <= 0) {
          b.fuse = -1;
          this.explode(b.x, b.y - 22, BARREL_BLAST_RADIUS, BARREL_BLAST_DAMAGE, b.src, '#ffb020');
        }
      }
    }
  }

  endRound(winner: PlayerState | null): void {
    this.phase = 'roundend';
    this.phaseT = ROUND_END_DELAY;
    if (this.settings.teamMode && winner && (winner.team === 0 || winner.team === 1)) {
      const winTeam = winner.team;
      const key = getTeamWinnerKey(winTeam);
      const info = TEAMS[winTeam];
      this.winner = key;
      for (const p of this.players) {
        if (p.team === winTeam) p.score += 1;
      }
      this.events.push({ t: 'roundwin', id: key, n: `${info.name} TAKIM`, c: info.color });
      return;
    }
    this.winner = winner ? winner.id : null;
    if (winner) {
      winner.score += 1;
      this.events.push({ t: 'roundwin', id: winner.id, n: winner.name, c: winner.color });
    } else {
      this.events.push({ t: 'draw' });
    }
  }

  nextRound(): void {
    const champ = this.players.find((p) => p.score >= this.settings.wins);
    if (champ) {
      this.phase = 'matchend';
      this.matchWinner =
        this.settings.teamMode && (champ.team === 0 || champ.team === 1)
          ? getTeamWinnerKey(champ.team)
          : champ.id;
      this.events.push({ t: 'matchend' });
    } else {
      this.round += 1;
      this.resetRound();
    }
  }

  botThink(p: PlayerState, dt: number, active: boolean): void {
    const D = BOTDIFF[this.settings.botLevel] ?? BOTDIFF.normal;
    const isHard = this.settings.botLevel === 'hard';
    const isEasy = this.settings.botLevel === 'easy';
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
    if (p.ai.goal && isPickupGoal(p.ai.goal) && !this.pickups.includes(p.ai.goal)) {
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
    if (p.ai.stuckT > (isHard ? 0.52 : 0.65)) {
      p.ai.stuckT = 0;
      p.ai.lastX = p.x;
      p.ai.lastY = p.y;
      p.ai.strafe = p.ai.strafe > 0 ? -1 : 1;
      p.ai.turnT = 0.42;
      p.ai.patrolX = randRange(this.rng, 140, this.mapW - 140);
      if (p.onGround && p.ai.jumpT <= 0) {
        if (p.onOneWay && this.rng.next() < 0.45) {
          inp.down = true;
          inp.jump = true;
        } else {
          inp.jump = true;
        }
        p.ai.jumpT = 0.52;
      }
    }

    const needsGun = !p.weapon || p.ammo <= 0;
    if (p.ai.t <= 0) {
      p.ai.t = isHard
        ? 0.14 + this.rng.next() * 0.12
        : isEasy
          ? 0.38 + this.rng.next() * 0.24
          : 0.22 + this.rng.next() * 0.18;

      let en: PlayerState | null = null;
      let ed = 1e9;
      for (const o of this.players) {
        if (o === p || !o.alive || this.areTeammates(p, o)) continue;
        // Prefer slightly closer OR lower-HP exposed enemies on Hard for realistic target focus
        const rawD = Math.hypot(o.x - p.x, o.y - p.y);
        const scoreD = isHard ? rawD * (0.72 + (o.hp / PLAYER_MAX_HP) * 0.38) : rawD;
        if (scoreD < ed) {
          ed = rawD;
          en = o;
        }
      }
      p.ai.target = en;

      // Closest valid weapon and health pickups (ignoring just-dropped weapon while swapCd active)
      let wpk: PickupState | null = null;
      let wpd = 1e9;
      let hpk: PickupState | null = null;
      let hpd = 1e9;
      const canSwapUpgrade = p.ai.swapCd <= 0;
      for (const k of this.pickups) {
        const d = Math.hypot(k.x - p.x, k.y - (p.y - 26));
        if (k.kind === 'weapon' && k.ammo > 0) {
          if (!canSwapUpgrade && k.id === p.ai.lastDroppedPickupId) continue;
          // If already holding a weapon with ammo, only consider strictly better pickups
          if (!needsGun && k.ammo <= Math.max(p.ammo + 3, 4)) continue;
          if (d < wpd) {
            wpd = d;
            wpk = k;
          }
        } else if (k.kind === 'health' && p.hp <= (isHard ? 72 : isEasy ? 50 : 60)) {
          if (d < hpd) {
            hpd = d;
            hpk = k;
          }
        }
      }

      const fleeForHealth = hpk && p.hp < (isHard ? 55 : isEasy ? 30 : 40) && hpd < (isHard ? 640 : 400);
      if (fleeForHealth) {
        p.ai.goal = hpk;
      } else if (needsGun) {
        const meleeEngageDist = isEasy ? 105 : isHard ? 84 : 94;
        if (wpk && (!en || ed > meleeEngageDist)) {
          p.ai.goal = wpk;
        } else if (en && ed <= meleeEngageDist) {
          p.ai.goal = en;
        } else {
          p.ai.goal = hpk ?? en;
        }
      } else if (en) {
        // Only go seek a replacement weapon when genuinely running dry & not on swap cooldown
        if (canSwapUpgrade && p.ammo <= 2 && wpk && wpd < 340 && (!isEasy || this.rng.next() < 0.35)) {
          p.ai.goal = wpk;
        } else {
          p.ai.goal = en;
        }
      } else {
        p.ai.goal = wpk ?? hpk;
      }

      // Human-like strafe rhythm
      const strafeFlipChance = isHard ? 0.4 : isEasy ? 0.2 : 0.3;
      if (this.rng.next() < strafeFlipChance) {
        p.ai.strafe = p.ai.strafe > 0 ? -1 : 1;
      }
      if (Math.abs(p.x - p.ai.patrolX) < 60) {
        p.ai.patrolX = randRange(this.rng, 120, this.mapW - 120);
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

    // Safely discard an empty gun only once when ready (never spam pick every frame)
    if (p.weapon && p.ammo <= 0 && p.fireCd <= 0) {
      inp.pick = true;
    }

    const dx = goal.x - p.x;
    const dy = goal.y - p.y;
    const dist = Math.hypot(dx, dy);
    const isPick = isPickupGoal(goal);
    const centerPickDist = isPick ? Math.hypot(goal.x - p.x, goal.y - (p.y - 26)) : Infinity;
    const w = p.weapon && p.ammo > 0 ? WEAPONS[p.weapon] : null;
    const hasClearToEn = en ? this.los(p.x, p.y - AIM_Y, en.x, en.y - 28) : false;

    let mx = 0;
    if (isPick) {
      mx = Math.abs(dx) > 10 ? Math.sign(dx) : 0;
    } else if (!w) {
      if (en && Math.abs(dx) > 20) mx = Math.sign(dx);
      else mx = p.ai.strafe;
    } else {
      // Weapon-specific optimal engagement distance (feels genuinely tactical & human!)
      let wantMin = 150;
      let wantMax = 340;
      switch (w.key) {
        case 'shotgun':
          wantMin = 95;
          wantMax = 185;
          break;
        case 'uzi':
          wantMin = 130;
          wantMax = 240;
          break;
        case 'pistol':
          wantMin = 190;
          wantMax = 320;
          break;
        case 'rifle':
          wantMin = 240;
          wantMax = 410;
          break;
        case 'rocket':
          // Never hug target with a rocket launcher!
          wantMin = isHard ? 245 : 195;
          wantMax = 460;
          break;
        case 'sniper':
          wantMin = isHard ? 390 : 320;
          wantMax = 620;
          break;
      }

      if (!hasClearToEn) {
        mx = Math.abs(dx) > 28 ? Math.sign(dx) : p.ai.strafe;
      } else if (dist > wantMax) {
        mx = Math.sign(dx);
      } else if (dist < wantMin && (en?.weapon || w.key === 'rocket')) {
        // Kite backward cleanly to preserve ideal weapon range / avoid self-blast
        mx = -Math.sign(dx || p.ai.strafe);
      } else {
        mx = p.ai.strafe;
      }

      // Avoid pinning self against arena edges
      if (p.x < 70 && mx < 0) {
        mx = 1;
        p.ai.strafe = 1;
      } else if (p.x > this.mapW - 70 && mx > 0) {
        mx = -1;
        p.ai.strafe = -1;
      }
    }

    // Normal & Hard bots step/roll away from burning barrels
    if (!isEasy) {
      for (const b of this.barrels) {
        if (!b.alive && b.fuse > 0) {
          const bd = Math.hypot(p.x - b.x, p.y - b.y);
          if (bd < BARREL_BLAST_RADIUS + 26) {
            mx = p.x >= b.x ? 1 : -1;
            p.ai.strafe = mx >= 0 ? 1 : -1;
            if (p.onGround && p.rollCd <= 0 && bd < BARREL_BLAST_RADIUS * 0.9) inp.roll = true;
            break;
          }
        }
      }
    }

    if (p.ai.turnT > 0) mx = p.ai.strafe;

    if (this.map.pit) {
      if (p.onGround && mx !== 0) {
        const gx = p.x + mx * 76;
        let ground = false;
        for (const t of this.tiles) {
          if (gx > t.x + 8 && gx < t.x + t.w - 8 && t.y >= p.y - 120 && t.y < p.y + 240) {
            ground = true;
            break;
          }
        }
        if (!ground) {
          let landingAhead = false;
          for (const t of this.tiles) {
            if (t.y < p.y - 185 || t.y > p.y + 260) continue;
            const nearEdge = mx > 0 ? t.x : t.x + t.w;
            const farEdge = mx > 0 ? t.x + t.w : t.x;
            const distNear = (nearEdge - p.x) * mx;
            const distFar = (farEdge - p.x) * mx;
            if (distFar > 80 && distNear < 290) {
              landingAhead = true;
              break;
            }
          }
          if (landingAhead && p.ai.jumpT <= 0 && dx * mx > 0) {
            inp.jump = true;
            p.ai.jumpT = 0.6;
          } else {
            mx = -mx;
            p.ai.strafe = mx >= 0 ? 1 : -1;
            p.ai.turnT = 0.48;
            if (Math.abs(p.vx) > 100 && Math.sign(p.vx) !== Math.sign(mx)) {
              p.vx *= 0.65;
            }
          }
        }
      } else if (!p.onGround) {
        let under = false;
        for (const t of this.tiles) {
          if (p.x > t.x - 10 && p.x < t.x + t.w + 10 && t.y >= p.y - 10 && t.y < this.mapH + 40) {
            under = true;
            break;
          }
        }
        if (!under) {
          mx = Math.abs(p.safeX - p.x) > 8 ? Math.sign(p.safeX - p.x) : 0;
        }
      }
    }

    inp.mx = mx;

    if (p.onGround && p.ai.jumpT <= 0 && !inp.jump) {
      if (p.onOneWay && dy > 66 && Math.abs(dx) < 320) {
        inp.down = true;
        inp.jump = true;
        p.ai.jumpT = 0.62;
      } else {
        let jump = false;
        let nextCd = 0.72;
        if (dy < -58 && Math.abs(dx) < 280) {
          jump = true;
          nextCd = 0.72 + this.rng.next() * 0.25;
        } else if (
          w?.key === 'sniper' &&
          !isEasy &&
          p.y > this.mapH - 220 &&
          this.rng.next() < 0.04
        ) {
          // Snipers occasionally hop onto elevated platforms for better angles
          jump = true;
          nextCd = 1.05;
        } else if (
          !isPick &&
          !hasClearToEn &&
          Math.abs(dx) < 360 &&
          this.rng.next() < (isHard ? 0.09 : 0.03)
        ) {
          jump = true;
          nextCd = 0.9;
        } else if (
          isHard &&
          !isPick &&
          hasClearToEn &&
          en?.input.fire &&
          this.rng.next() < 0.025
        ) {
          // Occasional combat hop during firefights to throw off enemy aim
          jump = true;
          nextCd = 1.15;
        }

        const aheadX = p.x + Math.sign(mx || p.facing) * 38;
        for (const t of this.solids) {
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

    if (isPick) {
      // Exact center-to-pickup check matches pickAction() so bots NEVER trigger throw fallback
      const wantsPickup =
        goal.kind === 'health' ||
        !p.weapon ||
        p.ammo <= 0 ||
        (p.ai.swapCd <= 0 && p.ammo <= 2 && goal.ammo > Math.max(p.ammo + 3, 4) && goal.id !== p.ai.lastDroppedPickupId);
      if (centerPickDist < PICKUP_INTERACT_RADIUS - 4 && wantsPickup) {
        inp.pick = true;
      }
      inp.fire = false;
      inp.aimMode = 'auto';
      if (en) {
        p.aim = ang(p.x, p.y - AIM_Y, en.x, en.y - 28);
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

      // Tactical explosive barrel shot for Normal & Hard bots when enemy is near a live barrel
      if (w && !isEasy) {
        for (const b of this.barrels) {
          if (!b.alive) continue;
          const enemyToBarrel = Math.hypot(en.x - b.x, en.y - 24 - (b.y - 22));
          const selfToBarrel = Math.hypot(p.x - b.x, p.y - 24 - (b.y - 22));
          if (
            enemyToBarrel < BARREL_BLAST_RADIUS * 0.92 &&
            selfToBarrel > BARREL_BLAST_RADIUS * 1.08 &&
            selfToBarrel < w.range * 1.35 &&
            this.los(p.x, p.y - AIM_Y, b.x, b.y - 22) &&
            (isHard || this.rng.next() < 0.55)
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
      const errScale = isHard ? 0.85 : isEasy ? 1.25 : 1.0;
      const err = (this.rng.next() - 0.5) * D.err * errScale * (1 + shotDist / 840);
      const lead = w ? shotDist / w.spd : 0;
      if (!shootingBarrel && w) {
        const leadMult = isHard ? 0.96 : isEasy ? 0.25 : 0.72;
        aimX += en.vx * lead * leadMult;
        aimY += en.vy * lead * (isHard ? 0.52 : isEasy ? 0.15 : 0.42);
      }
      // Rocket gravity arc compensation so Normal & Hard bots lob rockets accurately
      if (w?.rocket && !isEasy) {
        const g = w.gravity ?? ROCKET_GRAVITY;
        aimY -= 0.5 * g * lead * lead * (isHard ? 1.0 : 0.7);
      }

      inp.aimMode = 'stick';
      inp.aim = ang(p.x, p.y - AIM_Y, aimX, aimY) + err;

      // Friendly-fire awareness in team mode: hold shot if an ally stands right on the firing line
      let allyBlocking = false;
      if (this.settings.teamMode && !isEasy && w) {
        const aimCos = Math.cos(inp.aim);
        const aimSin = Math.sin(inp.aim);
        for (const a of this.players) {
          if (a === p || !a.alive || !this.areTeammates(p, a)) continue;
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
        if (hasShotTarget && !allyBlocking && !rocketTooClose && shotDist < w.range * 1.48 && p.ai.fireT <= 0) {
          inp.fire = true;
          if (this.rng.next() < (isHard ? 0.24 : isEasy ? 0.52 : 0.38)) {
            p.ai.fireT = D.react * randRange(this.rng, 0.55, 1.3);
          }
        } else {
          inp.fire = false;
        }
      } else if (!p.weapon) {
        inp.fire = false;
        const punchChance = isEasy ? 0.48 : isHard ? 0.92 : 0.72;
        if (dist < 60 && Math.abs(en.y - p.y) < 56 && p.punchCd <= 0 && this.rng.next() < punchChance) {
          inp.punch = true;
        }
      } else {
        inp.fire = false;
        if (p.fireCd <= 0) inp.pick = true;
      }

      // Smart roll-dodging of incoming bullets, snipers & rockets
      if (p.rollCd <= 0 && p.onGround) {
        let incoming = false;
        let rocketNear = false;
        for (const b of this.bullets) {
          if (b.own === p.id || this.areTeammates(p, this.byId(b.own))) continue;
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
              ? 0.28
              : 0.16
            : rocketNear
              ? 0.17
              : 0.09;
        if (
          (incoming && this.rng.next() < dodgeChance * D.aggr * 1.35) ||
          (!isEasy && dist < 280 && en.input.fire && this.rng.next() < 0.02 * D.aggr)
        ) {
          inp.roll = true;
        }
      }
    } else {
      inp.fire = false;
      inp.aimMode = 'auto';
    }
  }

  snapshot(force = false): MatchSnapshot {
    this.snapSeq += 1;
    const full = force || this.snapSeq % 15 === 0;
    const out: MatchSnapshot = {
      t: 's',
      v: 1,
      ph: this.phase,
      pt: Number(this.phaseT.toFixed(2)),
      rt: Number(this.roundTime.toFixed(1)),
      rn: this.round,
      sd: this.sudden ? 1 : 0,
      wn: this.winner,
      mw: this.matchWinner,
      hi: this.localId,
      p: this.players.map((p) => {
        const px = Number.isFinite(p.x) ? p.x : Number.isFinite(p.safeX) ? p.safeX : this.mapW / 2;
        const py = Number.isFinite(p.y) ? p.y : Number.isFinite(p.safeY) ? p.safeY : this.mapH - 180;
        const pa = Number.isFinite(p.aim) ? p.aim : 0;
        return {
          i: p.id,
          x: Math.round(px),
          y: Math.round(py),
          vx: Math.round(num(p.vx)),
          vy: Math.round(num(p.vy)),
          hp: Math.max(0, Math.round(num(p.hp))),
          a: Number(pa.toFixed(3)),
          f: p.facing,
          al: p.alive ? 1 : 0,
          w: p.weapon ? WKEYS.indexOf(p.weapon) : -1,
          am: p.ammo,
          rl: Number(Math.max(0, p.rollT).toFixed(2)),
          hu: Number(Math.max(0, p.hurtT).toFixed(2)),
          pu: Number(Math.max(0, p.punchT).toFixed(2)),
          og: p.onGround ? 1 : 0,
          k: p.kills,
          d: p.deaths,
          sc: p.score,
          dm: Math.round(p.dmg),
        };
      }),
      b: this.bullets.map((b) => [
        Math.round(b.x),
        Math.round(b.y),
        Math.round(b.vx),
        Math.round(b.vy),
        b.type === 'rocket' ? 1 : 0,
        b.ci,
        b.c || '',
      ]),
    };

    const ks = this.pickups
      .map((k) => `${k.id}:${Math.round(k.x)}:${Math.round(k.y)}:${k.ammo}`)
      .join('|');
    const rs = this.barrels
      .map((b) => `${b.id}:${Math.round(b.x)}:${Math.round(b.y)}:${Math.round(b.hp)}${b.alive ? 1 : 0}`)
      .join('|');

    if (full || ks !== this.lastPickupsSig) {
      this.lastPickupsSig = ks;
      out.k = this.pickups.map((k) => ({
        i: k.id,
        x: Math.round(k.x),
        y: Math.round(k.y),
        kd: k.kind === 'health' ? 1 : 0,
        w: WKEYS.indexOf(k.w),
        am: k.ammo,
      }));
    }
    if (full || rs !== this.lastBarrelsSig) {
      this.lastBarrelsSig = rs;
      out.r = this.barrels.map((b) => [
        b.id,
        Math.round(b.hp),
        b.alive ? 1 : 0,
        Math.round(b.x),
        Math.round(b.y),
      ]);
    }
    return out;
  }

  rosterMeta(): RosterEntry[] {
    return this.players.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      ci: p.ci,
      bot: p.bot,
      host: p.id === this.localId,
      ...(p.team === 0 || p.team === 1 ? { team: p.team } : {}),
    }));
  }
}

export type { WeaponKey };
