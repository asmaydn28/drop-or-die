export type BotLevel = 'easy' | 'normal' | 'hard';
export type SpawnRate = 'slow' | 'normal' | 'fast';
export type FxLevel = 'low' | 'high';
export type AimMode = 'mouse' | 'stick' | 'auto';
export type RoundTimeOption = 0 | 60 | 90 | 120;
export type MatchPhase = 'countdown' | 'playing' | 'roundend' | 'matchend';
export type GameMode = 'ffa' | 'gungame';
export type CostumeId = 'soldier' | 'ninja' | 'pilot' | 'robot' | 'punk' | 'crown';

export interface MatchSettings {
  wins: number;
  roundTime: RoundTimeOption;
  maxPlayers: number;
  botCount: number;
  botLevel: BotLevel;
  rate: SpawnRate;
  barrels: boolean;
  shake: boolean;
  fx: FxLevel;
  map: number;
  mode?: GameMode;
}

export interface RosterEntry {
  id: string;
  name: string;
  color: string;
  ci: number;
  bot: boolean;
  host?: boolean;
  ready?: boolean;
  costume?: CostumeId;
}

export interface InputState {
  mx: number;
  fire: boolean;
  jump: boolean;
  punch: boolean;
  pick: boolean;
  roll: boolean;
  down: boolean;
  aim: number;
  ax: number;
  ay: number;
  aimMode: AimMode;
}

export interface SnapshotPlayer {
  i: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  a: number;
  f: 1 | -1;
  al: 0 | 1;
  w: number;
  am: number;
  rl: number;
  hu: number;
  pu: number;
  og: 0 | 1;
  k: number;
  d: number;
  sc: number;
  dm: number;
}

/** [x, y, vx, vy, isRocket(0|1), colorIndex, colorHex] */
export type SnapshotBullet = [number, number, number, number, 0 | 1, number, string];

export interface SnapshotPickup {
  i: number;
  x: number;
  y: number;
  kd: 0 | 1;
  w: number;
  am: number;
}

/** [id, hp, alive(0|1)] */
export type SnapshotBarrel = [number, number, 0 | 1];

export interface MatchSnapshot {
  t: 's';
  v: 1;
  ph: MatchPhase;
  pt: number;
  rt: number;
  rn: number;
  sd: 0 | 1;
  wn: string | null;
  mw: string | null;
  hi: string | null;
  p: SnapshotPlayer[];
  b: SnapshotBullet[];
  k?: SnapshotPickup[];
  r?: SnapshotBarrel[];
}

export interface ViewPlayerState {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  alive: boolean;
  weapon: string | null;
  ammo: number;
  kills: number;
  deaths: number;
  score: number;
  dmg: number;
  facing: number;
  aim: number;
}

export interface ViewPickupState {
  id: number;
  x: number;
  y: number;
  kind: 'health' | 'weapon';
  w: string;
  ammo: number;
}

export interface ViewBarrelState {
  id: number;
  hp: number;
  alive: boolean;
}

export interface MatchViewInput {
  mapIdx: number;
  round?: number;
  phase?: MatchPhase;
  phaseT?: number;
  roundTime?: number;
  sudden?: boolean;
  winner?: string | null;
  players: ViewPlayerState[];
  pickups?: ViewPickupState[];
  barrels?: ViewBarrelState[];
}
