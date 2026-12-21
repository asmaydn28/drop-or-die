import type { BotLevel, SpawnRate } from '@drop-or-die/shared';

export type WeaponKey =
  | 'pistol'
  | 'uzi'
  | 'shotgun'
  | 'rifle'
  | 'rocket'
  | 'sniper'
  | 'axe';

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
  readonly bounce?: boolean;
  readonly melee?: boolean;
  readonly guaranteedDisarm?: boolean;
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
  pitKillOffsetY: 180,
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
export const PUNCH_DAMAGE = 12;
export const PUNCH_KNOCKBACK_X = 300;
export const PUNCH_KNOCKBACK_Y = -220;
export const DISARM_CHANCE = 0.6;
export const REGRAB = 0.14;

/** Patlama ve varil sabitleri */
export const BOOM_CAP = 70;
export const BOOM_WINDOW = 420;
export const ROCKET_GRAVITY = 260;
export const ROCKET_BLAST_RADIUS = 132;
export const ROCKET_BLAST_DAMAGE = 68;
export const BARREL_HP = 34;
export const BARREL_BLAST_RADIUS = 140;
export const BARREL_BLAST_DAMAGE = 62;
export const BARREL_FUSE = 0.15;
export const BARREL_CHAIN_DAMAGE = 40;
export const BARREL_CHAIN_RADIUS_MULT = 1.05;

/** Eşya (pickup) sabitleri */
export const MAX_PICKUPS = 7;
export const HEALTH_DROP_CHANCE = 0.17;
export const HEALTH_PACK_HEAL = 38;
export const PICKUP_LIFE = 34;
export const DROPPED_WEAPON_LIFE = 26;
export const PICKUP_INTERACT_RADIUS = 58;

export const SPAWN_RATES: Readonly<Record<SpawnRate, number>> = {
  slow: 11,
  normal: 7,
  fast: 4,
};

/** Tur ve ani ölüm sabitleri */
export const ROUND_COUNTDOWN = 3.2;
export const ROUND_END_DELAY = 4.0;
export const SUDDEN_DEATH_DPS = 7;
export const FREE_MODE_SUDDEN_AFTER = 120;

/** Ağ varsayılanları (referans/Faz 5 uyumluluğu) */
export const NETWORK_DEFAULTS = {
  inputIntervalSec: 0.033,
  snapshotIntervalSec: 0.066,
  pingIntervalSec: 2,
  remoteInterpMinMs: 95,
  remoteInterpMaxMs: 220,
  localInterpMinMs: 45,
  localInterpMaxMs: 130,
} as const;

/** Silah tanımları (birebir mevcut değerler) */
export const WEAPONS: Readonly<Record<WeaponKey, WeaponDef>> = {
  pistol: {
    key: 'pistol',
    n: 'TABANCA',
    dmg: 22,
    rof: 0.44,
    ammo: 12,
    spd: 980,
    spread: 0.02,
    pel: 1,
    rec: 62,
    c: '#ffb020',
    snd: 'pistol',
    range: 380,
    life: 1.35,
  },
  uzi: {
    key: 'uzi',
    n: 'M. TABANCA',
    dmg: 8,
    rof: 0.095,
    ammo: 32,
    spd: 960,
    spread: 0.075,
    pel: 1,
    rec: 24,
    c: '#22e0ff',
    snd: 'uzi',
    range: 290,
    life: 1.05,
  },
  shotgun: {
    key: 'shotgun',
    n: 'POMPALI',
    dmg: 10,
    rof: 0.86,
    ammo: 6,
    spd: 880,
    spread: 0.165,
    pel: 7,
    rec: 215,
    c: '#ff2e88',
    snd: 'shotgun',
    range: 205,
    life: 0.56,
  },
  rifle: {
    key: 'rifle',
    n: 'TÜFEK',
    dmg: 20,
    rof: 0.145,
    ammo: 30,
    spd: 1200,
    spread: 0.024,
    pel: 1,
    rec: 68,
    c: '#9dff3c',
    snd: 'rifle',
    range: 480,
    life: 1.65,
  },
  rocket: {
    key: 'rocket',
    n: 'ROKETATAR',
    dmg: 62,
    rof: 1.5,
    ammo: 3,
    spd: 660,
    spread: 0.006,
    pel: 1,
    rec: 240,
    c: '#ff5a3c',
    snd: 'rocket',
    range: 420,
    life: 2.5,
    rocket: true,
    gravity: ROCKET_GRAVITY,
    blastRadius: ROCKET_BLAST_RADIUS,
    blastDamage: ROCKET_BLAST_DAMAGE,
  },
  sniper: {
    key: 'sniper',
    n: 'KESKİN',
    dmg: 78,
    rof: 1.38,
    ammo: 5,
    spd: 1520,
    spread: 0.002,
    pel: 1,
    rec: 195,
    c: '#a855f7',
    snd: 'sniper',
    range: 680,
    life: 1.95,
  },
  axe: {
    key: 'axe',
    n: 'BALTA',
    dmg: 48,
    rof: 0.42,
    ammo: 10,
    spd: 0,
    spread: 0,
    pel: 1,
    rec: 25,
    c: '#38bdf8',
    snd: 'punch',
    range: 74,
    life: 0.1,
    melee: true,
    guaranteedDisarm: true,
  },
};

export const WKEYS: readonly WeaponKey[] = [
  'pistol',
  'uzi',
  'shotgun',
  'rifle',
  'rocket',
  'sniper',
  'axe',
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

/** Silah Oyunu (Gun Game) ilerleme sırası */
export const GUNGAME_ORDER: readonly WeaponKey[] = [
  'pistol',
  'uzi',
  'shotgun',
  'rifle',
  'sniper',
  'axe',
  'rocket',
];

export const BOTDIFF: Readonly<Record<BotLevel, BotDifficultyParams>> = {
  easy: { err: 0.34, react: 0.85, aggr: 0.42 },
  normal: { err: 0.2, react: 0.52, aggr: 0.62 },
  hard: { err: 0.11, react: 0.3, aggr: 0.78 },
};

export function isWeaponKey(value: unknown): value is WeaponKey {
  return typeof value === 'string' && value in WEAPONS;
}
