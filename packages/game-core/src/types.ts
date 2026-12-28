import type { InputState, TeamId } from '@drop-or-die/shared';
import type { WeaponKey } from './balance';
import type { Clock, Rng } from './rng';

export interface PlayerAiState {
  t: number;
  target: PlayerState | null;
  goal: PlayerState | PickupState | null;
  fireT: number;
  strafe: 1 | -1;
  jumpT: number;
  turnT: number;
  stuckT: number;
  lastX: number;
  lastY: number;
  patrolX: number;
  swapCd: number;
  lastDroppedPickupId: number;
  decidedRockets?: WeakMap<BulletState, boolean>;
  smoothAim?: number;
}

export interface PlayerState {
  id: string;
  name: string;
  color: string;
  ci: number;
  skin: string;
  bot: boolean;
  dc: boolean;
  team?: TeamId;
  x: number;
  y: number;
  safeX: number;
  safeY: number;
  vx: number;
  vy: number;
  hp: number;
  alive: boolean;
  facing: 1 | -1;
  aim: number;
  onGround: boolean;
  onOneWay: boolean;
  weapon: WeaponKey | null;
  ammo: number;
  rtt: number;
  fireCd: number;
  punchCd: number;
  punchT: number;
  rollCd: number;
  rollT: number;
  invT: number;
  hurtT: number;
  dropT: number;
  coyote: number;
  jbuf: number;
  regrabT: number;
  boomAt: number;
  boomSum: number;
  lastHitBy: string | null;
  lastHitAt: number;
  kills: number;
  deaths: number;
  dmg: number;
  score: number;
  inputAt: number;
  input: InputState;
  ai: PlayerAiState;
  pending: boolean;
}

export interface BulletState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  dmg: number;
  own: string;
  life: number;
  type: 'bullet' | 'rocket';
  c: string;
  ci: number;
  gravity?: number;
  blastRadius?: number;
  blastDamage?: number;
  startX?: number;
  startY?: number;
  falloffStart?: number;
  minDmgMult?: number;
  weapon?: WeaponKey;
  age?: number;
  targetId?: string | null;
  lockBroken?: boolean;
}

export interface PickupState {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  kind: 'health' | 'weapon';
  w: WeaponKey;
  ammo: number;
  life: number;
  bob: number;
}

export interface BarrelState {
  id: number;
  x: number;
  y: number;
  hp: number;
  alive: boolean;
  fuse: number;
  src: PlayerState | null;
}

export type DamageKind = 'gun' | 'punch' | 'boom' | 'sudden';

export type GameEvent =
  | { t: 'round'; n: number }
  | { t: 'tick' }
  | { t: 'go' }
  | { t: 'sudden' }
  | { t: 'spawn'; x: number; y: number; c: string }
  | { t: 'roll'; x: number; y: number; c: string }
  | { t: 'jump'; x: number; y: number }
  | { t: 'land'; x: number; y: number }
  | { t: 'empty'; x: number; y: number }
  | { t: 'spark'; x: number; y: number; c: string }
  | { t: 'shot'; x: number; y: number; a: number; w: WeaponKey; c: string; ci: number }
  | { t: 'punch'; x: number; y: number; hit: boolean; c: string; f: 1 | -1 }
  | { t: 'disarm'; x: number; y: number }
  | { t: 'heal'; x: number; y: number }
  | { t: 'pick'; x: number; y: number; c: string; w: WeaponKey }
  | { t: 'throw'; x: number; y: number }
  | { t: 'hit'; x: number; y: number; d: number; c: string; dir: number; kind: DamageKind }
  | {
      t: 'kill';
      k: string | null;
      kn: string | null;
      kc: string;
      v: string;
      vn: string;
      vc: string;
      x: number;
      y: number;
      kind: DamageKind;
      kb: number;
      w?: WeaponKey | 'barrel';
    }
  | { t: 'boom'; x: number; y: number; r: number; c: string }
  | { t: 'roundwin'; id: string; n: string; c: string }
  | { t: 'draw' }
  | { t: 'matchend' };

export interface MatchOptions {
  rng?: Rng;
  clock?: Clock;
  isAttract?: boolean;
}
