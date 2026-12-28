import type { BotLevel, SpawnRate } from '@drop-or-die/shared';

export type WeaponKey =
  | 'pistol'
  | 'uzi'
  | 'shotgun'
  | 'rifle'
  | 'rocket'
  | 'sniper';

export type WeaponSoundKey = 'pistol' | 'uzi' | 'shotgun' | 'rifle' | 'rocket' | 'sniper' | 'punch';

export interface WeaponDef {
  readonly key: WeaponKey;
  readonly n: string;
  readonly dmg: number;
  readonly rof: number;
  readonly ammo: number;
  readonly spd: number;
  readonly spread: number;
  readonly pel: number;
  readonly rec: number;
  readonly c: string;
  readonly snd: WeaponSoundKey;
  readonly range: number;
  readonly life: number;
  readonly rocket?: boolean;
  readonly gravity?: number;
  readonly blastRadius?: number;
  readonly blastDamage?: number;
  readonly falloffStart?: number;
  readonly minDmgMult?: number;
}

export interface BotDifficultyParams {
  readonly err: number;
  readonly react: number;
  readonly aggr: number;
}

/** Arena boyutları ve sabit simülasyon adımı */
export const WW = 1600;
export const WH = 900;
export const FIXED_STEP = 1 / 60;

/** Fizik sabitleri (mevcut oyunun "his"ini birebir korur) */
export const GRAV = 2000;
export const FALL_GRAV = 2280;
export const MOVE = 325;
export const JUMPV = 845;
export const ROLLV = 560;
export const ROLLD = 0.28;

export const PHYSICS = {
  maxFallSpeed: 1550,
  maxRiseSpeed: -1200,
  groundAccel: 3400,
  groundDecel: 2900,
  airAccel: 2150,
  airDecel: 820,
  inactiveDecel: 1800,
  coyoteTime: 0.13,
  jumpBuffer: 0.15,
  oneWayDropTime: 0.24,
  rollCooldown: 0.95,
  rollInvuln: 0.24,
  rollJumpCancelBelow: 0.14,
  ledgeForgivenessY: 12,
  ledgeForgivenessMinVy: -160,
  skyCapY: -180,
} as const;

/** Oyuncu boyutları ve can sabitleri */
export const PW = 26;
export const PH = 48;
export const HIT_H = 56;
export const AIM_Y = 32;
export const PLAYER_MAX_HP = 100;
export const SPAWN_INVULN = 0.6;
export const INPUT_STALE_TIMEOUT_MS = 600;

/** Yakın dövüş (yumruk) ve silah düşürme */
export const PUNCH_COOLDOWN = 0.34;
export const PUNCH_DURATION = 0.18;
export const PUNCH_DAMAGE = 8;
export const PUNCH_KNOCKBACK_X = 300;
export const PUNCH_KNOCKBACK_Y = -220;
export const DISARM_CHANCE = 0.35;
export const REGRAB = 0.14;

/** Patlama ve varil sabitleri */
export const BOOM_CAP = 52;
export const BOOM_WINDOW = 420;
export const ROCKET_GRAVITY = 220;
export const ROCKET_HIT_PAD = 12;
export const ROCKET_BLAST_RADIUS = 138;
export const ROCKET_BLAST_DAMAGE = 40;
export const ROCKET_HOMING_DELAY = 0.15;
export const ROCKET_HOMING_RANGE = 700;
export const ROCKET_HOMING_CONE_RAD = Math.PI / 3; // ±60°
export const ROCKET_TURN_RATE = 3.5; // rad/s
export const BARREL_HP = 34;
export const BARREL_BLAST_RADIUS = 140;
export const BARREL_BLAST_DAMAGE = 38;
export const BARREL_FUSE = 0.15;
export const BARREL_CHAIN_DAMAGE = 40;
export const BARREL_CHAIN_RADIUS_MULT = 1.05;

/** Eşya (pickup) ve yerleşim sabitleri */
export const MIN_SPAWN_CLEARANCE = 80;
export const MAX_PICKUPS = 10;
export const HEALTH_DROP_CHANCE = 0.24;
export const HEALTH_PACK_HEAL = 38;
export const PICKUP_LIFE = 38;
export const DROPPED_WEAPON_LIFE = 28;
export const PICKUP_INTERACT_RADIUS = 58;

export const SPAWN_RATES: Readonly<Record<SpawnRate, number>> = {
  slow: 8,
  normal: 4.8,
  fast: 2.8,
};

/** Tur ve ani ölüm sabitleri */
export const ROUND_COUNTDOWN = 2.0;
export const ROUND_END_DELAY = 2.5;
export const SUDDEN_DEATH_DPS = 7;
export const FREE_MODE_SUDDEN_AFTER = 120;

/** Ağ varsayılanları */
export const NETWORK_DEFAULTS = {
  inputIntervalSec: 0.033,
  snapshotIntervalSec: 0.066,
  pingIntervalSec: 2,
  remoteInterpMinMs: 95,
  remoteInterpMaxMs: 220,
  localInterpMinMs: 45,
  localInterpMaxMs: 130,
} as const;

/** Silah tanımları (dengeli çatışma süresi için optimize edilmiş hasarlar) */
export const WEAPONS: Readonly<Record<WeaponKey, WeaponDef>> = {
  pistol: {
    key: 'pistol',
    n: 'TABANCA',
    dmg: 16,
    rof: 0.4,
    ammo: 12,
    spd: 1020,
    spread: 0.018,
    pel: 1,
    rec: 60,
    c: '#ffb020',
    snd: 'pistol',
    range: 420,
    life: 1.4,
    falloffStart: 360,
    minDmgMult: 0.72,
  },
  uzi: {
    key: 'uzi',
    n: 'M. TABANCA',
    dmg: 7,
    rof: 0.095,
    ammo: 28,
    spd: 980,
    spread: 0.085,
    pel: 1,
    rec: 22,
    c: '#22e0ff',
    snd: 'uzi',
    range: 280,
    life: 1.0,
    falloffStart: 220,
    minDmgMult: 0.45,
  },
  shotgun: {
    key: 'shotgun',
    n: 'POMPALI',
    dmg: 7,
    rof: 0.82,
    ammo: 6,
    spd: 900,
    spread: 0.16,
    pel: 7,
    rec: 205,
    c: '#ff2e88',
    snd: 'shotgun',
    range: 220,
    life: 0.56,
    falloffStart: 170,
    minDmgMult: 0.4,
  },
  rifle: {
    key: 'rifle',
    n: 'TÜFEK',
    dmg: 11,
    rof: 0.135,
    ammo: 24,
    spd: 1220,
    spread: 0.026,
    pel: 1,
    rec: 62,
    c: '#9dff3c',
    snd: 'rifle',
    range: 520,
    life: 1.65,
    falloffStart: 420,
    minDmgMult: 0.68,
  },
  rocket: {
    key: 'rocket',
    n: 'ROKETATAR',
    dmg: 38,
    rof: 1.45,
    ammo: 3,
    spd: 680,
    spread: 0.006,
    pel: 1,
    rec: 220,
    c: '#ff5a3c',
    snd: 'rocket',
    range: 460,
    life: 2.3,
    rocket: true,
    gravity: ROCKET_GRAVITY,
    blastRadius: ROCKET_BLAST_RADIUS,
    blastDamage: ROCKET_BLAST_DAMAGE,
  },
  sniper: {
    key: 'sniper',
    n: 'KESKİN',
    dmg: 58,
    rof: 1.35,
    ammo: 5,
    spd: 1580,
    spread: 0.002,
    pel: 1,
    rec: 190,
    c: '#a855f7',
    snd: 'sniper',
    range: 740,
    life: 2.0,
  },
};

export const WKEYS: readonly WeaponKey[] = [
  'pistol',
  'uzi',
  'shotgun',
  'rifle',
  'rocket',
  'sniper',
];

export const DROP_WEIGHTS: readonly WeaponKey[] = [
  'pistol',
  'pistol',
  'uzi',
  'uzi',
  'shotgun',
  'shotgun',
  'rifle',
  'rocket',
  'sniper',
];

export const BOTDIFF: Readonly<Record<BotLevel, BotDifficultyParams>> = {
  easy: { err: 0.36, react: 0.92, aggr: 0.4 },
  normal: { err: 0.19, react: 0.48, aggr: 0.65 },
  hard: { err: 0.08, react: 0.24, aggr: 0.86 },
};

export function isWeaponKey(value: unknown): value is WeaponKey {
  return typeof value === 'string' && value in WEAPONS;
}
