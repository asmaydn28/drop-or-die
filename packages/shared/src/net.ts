import { z } from 'zod';
import {
  InputStateSchema,
  MatchSettingsSchema,
  TeamIdSchema,
} from './validators';
import type { TeamId } from './constants';
import type {
  InputState,
  MatchPhase,
  MatchSettings,
  MatchSnapshot,
  RosterEntry,
  SnapshotBarrel,
  SnapshotBullet,
  SnapshotPickup,
  SnapshotPlayer,
} from './types';

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 5;
export const MAX_WS_PAYLOAD_BYTES = 4096;
export const NET_PROTO_VERSION = 1;

export type RoomStatus = 'lobby' | 'playing';

export type RoomErrorCode =
  | 'INVALID_MSG'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'ALREADY_STARTED'
  | 'NOT_HOST'
  | 'NOT_ENOUGH_PLAYERS'
  | 'RATE_LIMITED'
  | 'RECONNECT_FAILED';

export interface PlayerProfilePayload {
  name: string;
  colorIndex: number;
  team?: TeamId;
}

export interface RoomStatePayload {
  code: string;
  status: RoomStatus;
  hostId: string;
  settings: MatchSettings;
  players: RosterEntry[];
  createdAt: number;
}

/**
 * Compact delta snapshot sent from authoritative server to clients.
 * `full === true` sends all players, pickups, and barrels.
 * `full === false` sends only changed players (`dp`), optional changed pickups/barrels.
 */
export type SnapshotPlayerDelta = { i: string } & Partial<Omit<SnapshotPlayer, 'i'>>;

export interface NetEventPayload {
  t: string;
  [key: string]: string | number | boolean | null | undefined;
}

export interface NetSnapshotMessage {
  t: 'snapshot';
  seq: number;
  baseSeq: number;
  full: boolean;
  ts: number;
  ph: MatchPhase;
  pt: number;
  rt: number;
  rn: number;
  sd: 0 | 1;
  wn: string | null;
  mw: string | null;
  ack: Record<string, number>;
  p?: SnapshotPlayer[];
  dp?: SnapshotPlayerDelta[];
  b: SnapshotBullet[];
  k?: SnapshotPickup[];
  r?: SnapshotBarrel[];
  ev?: NetEventPayload[];
}

export const PlayerProfileSchema = z.object({
  name: z.string().min(1).max(24),
  colorIndex: z.number().int().min(0).max(5),
  team: TeamIdSchema.optional(),
});

export const RoomCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z2-9]{4,6}$/);

export const ClientMessageSchema = z.discriminatedUnion('t', [
  z.object({
    t: z.literal('room:create'),
    profile: PlayerProfileSchema,
    settings: MatchSettingsSchema.partial().optional(),
  }),
  z.object({
    t: z.literal('room:join'),
    code: RoomCodeSchema,
    profile: PlayerProfileSchema,
  }),
  z.object({
    t: z.literal('room:reconnect'),
    code: RoomCodeSchema,
    token: z.string().min(16).max(128),
  }),
  z.object({ t: z.literal('room:leave') }),
  z.object({ t: z.literal('room:ready'), ready: z.boolean() }),
  z.object({ t: z.literal('room:team'), team: TeamIdSchema }),
  z.object({ t: z.literal('room:settings'), settings: MatchSettingsSchema.partial() }),
  z.object({ t: z.literal('room:start') }),
  z.object({ t: z.literal('room:rematch') }),
  z.object({
    t: z.literal('queue:join'),
    profile: PlayerProfileSchema,
    wins: z.number().int().min(1).max(10).optional(),
    map: z.number().int().min(-1).max(3).optional(),
    teamMode: z.boolean().optional(),
  }),
  z.object({ t: z.literal('queue:leave') }),
  z.object({
    t: z.literal('input'),
    seq: z.number().int().min(0).max(1_000_000_000),
    input: InputStateSchema,
  }),
  z.object({ t: z.literal('ping'), ts: z.number().finite() }),
]);

export type ClientMessage = z.infer<typeof ClientMessageSchema>;

export type ServerMessage =
  | { t: 'welcome'; clientId: string; token: string; serverTime: number; v: number }
  | { t: 'room:state'; room: RoomStatePayload }
  | { t: 'room:error'; code: RoomErrorCode; message: string }
  | {
      t: 'queue:status';
      searching: boolean;
      position: number;
      waiting: number;
      maxPlayers: number;
      wins: number;
      countdownSec: number | null;
    }
  | {
      t: 'match:start';
      roomCode: string;
      settings: MatchSettings;
      roster: RosterEntry[];
      snapshot: NetSnapshotMessage;
    }
  | NetSnapshotMessage
  | { t: 'pong'; ts: number; serverTime: number };

export function normalizeRoomCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
}

export function generateRoomCode(rand: () => number = Math.random): string {
  let out = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    const idx = Math.floor(rand() * ROOM_CODE_ALPHABET.length) % ROOM_CODE_ALPHABET.length;
    out += ROOM_CODE_ALPHABET[idx] ?? 'A';
  }
  return out;
}

const PLAYER_DELTA_KEYS: readonly (keyof Omit<SnapshotPlayer, 'i'>)[] = [
  'x',
  'y',
  'vx',
  'vy',
  'hp',
  'a',
  'f',
  'al',
  'w',
  'am',
  'rl',
  'hu',
  'pu',
  'og',
  'k',
  'd',
  'sc',
  'dm',
];

/**
 * Computes a compact delta snapshot relative to `prev` (`MatchSnapshot`), or a full keyframe when
 * `prev` is null or `forceFull` is true.
 */
export function computeDeltaSnapshot(
  curr: MatchSnapshot,
  prev: MatchSnapshot | null,
  seq: number,
  baseSeq: number,
  ack: Record<string, number>,
  ts: number,
  ev?: NetEventPayload[],
  forceFull = false,
): NetSnapshotMessage {
  const sendFull = forceFull || !prev || prev.p.length !== curr.p.length;

  const out: NetSnapshotMessage = {
    t: 'snapshot',
    seq,
    baseSeq: sendFull ? seq : baseSeq,
    full: sendFull,
    ts,
    ph: curr.ph,
    pt: curr.pt,
    rt: curr.rt,
    rn: curr.rn,
    sd: curr.sd,
    wn: curr.wn,
    mw: curr.mw,
    ack: { ...ack },
    b: curr.b,
  };

  if (sendFull) {
    out.p = curr.p.map((p) => ({ ...p }));
    if (curr.k) out.k = curr.k;
    if (curr.r) out.r = curr.r;
  } else {
    const prevById = new Map<string, SnapshotPlayer>();
    for (const pp of prev.p) prevById.set(pp.i, pp);

    const deltas: SnapshotPlayerDelta[] = [];
    for (const cp of curr.p) {
      const pp = prevById.get(cp.i);
      if (!pp) {
        deltas.push({ ...cp });
        continue;
      }
      const d: SnapshotPlayerDelta = { i: cp.i };
      let changed = false;
      for (const key of PLAYER_DELTA_KEYS) {
        if (cp[key] !== pp[key]) {
          // Safe narrow assignment across homogeneous numeric keys
          (d as Record<string, unknown>)[key] = cp[key];
          changed = true;
        }
      }
      if (changed) deltas.push(d);
    }
    out.dp = deltas;
    if (curr.k) out.k = curr.k;
    if (curr.r) out.r = curr.r;
  }

  if (ev && ev.length > 0) out.ev = ev;
  return out;
}

/**
 * Reconstructs a full `MatchSnapshot` on the client by applying a delta message onto `prev`.
 * Returns `null` if a delta arrives without a valid previous full snapshot (signals need for resync).
 */
export function applyDeltaSnapshot(
  prev: MatchSnapshot | null,
  msg: NetSnapshotMessage,
): MatchSnapshot | null {
  if (msg.full && msg.p) {
    return {
      t: 's',
      v: 1,
      ph: msg.ph,
      pt: msg.pt,
      rt: msg.rt,
      rn: msg.rn,
      sd: msg.sd,
      wn: msg.wn,
      mw: msg.mw,
      hi: prev?.hi ?? null,
      p: msg.p.map((p) => ({ ...p })),
      b: msg.b.map((b) => [...b] as SnapshotBullet),
      k: msg.k ? msg.k.map((k) => ({ ...k })) : prev?.k,
      r: msg.r ? msg.r.map((r) => [...r] as SnapshotBarrel) : prev?.r,
    };
  }

  if (!prev) return null;

  const nextPlayers = prev.p.map((p) => ({ ...p }));
  const byId = new Map<string, SnapshotPlayer>();
  for (const p of nextPlayers) byId.set(p.i, p);

  if (msg.dp) {
    for (const d of msg.dp) {
      const target = byId.get(d.i);
      if (target) {
        Object.assign(target, d);
      }
    }
  }

  return {
    t: 's',
    v: 1,
    ph: msg.ph,
    pt: msg.pt,
    rt: msg.rt,
    rn: msg.rn,
    sd: msg.sd,
    wn: msg.wn,
    mw: msg.mw,
    hi: prev.hi,
    p: nextPlayers,
    b: msg.b.map((b) => [...b] as SnapshotBullet),
    k: msg.k ? msg.k.map((k) => ({ ...k })) : prev.k,
    r: msg.r ? msg.r.map((r) => [...r] as SnapshotBarrel) : prev.r,
  };
}

export type InputMessage = {
  t: 'input';
  seq: number;
  input: InputState;
};
