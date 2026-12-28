import crypto from 'node:crypto';
import { FIXED_STEP, Match } from '../packages/game-core/src/index';
import {
  ALLOWED_WINS,
  BOTNAMES,
  ClientMessageSchema,
  NET_PROTO_VERSION,
  PCOLORS,
  allow,
  computeDeltaSnapshot,
  createDefaultInput,
  generateRoomCode,
  safeInput,
  safeName,
  safeSettings,
  type ClientMessage,
  type InputState,
  type MatchSettings,
  type MatchSnapshot,
  type NetEventPayload,
  type RateLimitedEntity,
  type RoomErrorCode,
  type RoomStatePayload,
  type RosterEntry,
  type ServerMessage,
  type TeamId,
} from '../packages/shared/src/index';

export interface ClientConnection extends RateLimitedEntity {
  id: string;
  token: string;
  send: (msg: ServerMessage) => void;
  roomCode: string | null;
  connected: boolean;
  disconnectedAt: number;
  lastSeenAt: number;
  rttMs: number;
  redirectedTo?: ClientConnection;
}

interface RoomMember {
  id: string;
  name: string;
  colorIndex: number;
  team: TeamId;
  ready: boolean;
  connected: boolean;
  disconnectedAt: number;
  lastInputSeq: number;
  pendingInput: InputState;
  latchedEdges: { jump: boolean; punch: boolean; pick: boolean; roll: boolean };
}

interface Room {
  code: string;
  hostId: string;
  status: 'lobby' | 'playing';
  settings: MatchSettings;
  members: Map<string, RoomMember>;
  createdAt: number;
  match: Match | null;
  roster: RosterEntry[];
  prevSnapshot: MatchSnapshot | null;
  pendingEvents: NetEventPayload[];
  snapSeq: number;
  baseSnapSeq: number;
  snapAcc: number;
  simAcc: number;
}

interface QueueEntry {
  clientId: string;
  profile: { name: string; colorIndex: number; team?: TeamId };
  joinedAt: number;
}

interface QueueBucket {
  key: string;
  wins: number;
  teamMode: boolean;
  mapPref: number; // -1 = random, 0..3 = specific map
  entries: QueueEntry[];
  countdownEndsAt: number | null;
  lastBroadcastSec: number | null;
}

const MAX_ROOMS = 200;
const SNAPSHOT_INTERVAL_SEC = 1 / 30; // 30 Hz delta snapshots
const URGENT_FLUSH_MIN_SEC = 1 / 60; // Flush combat/audio events immediately (16ms guard)
const MAX_PENDING_EVENTS = 64;
const URGENT_EVENT_TYPES = new Set([
  'shot',
  'boom',
  'kill',
  'round',
  'roundwin',
  'matchend',
  'punch',
  'heal',
  'pick',
  'disarm',
  'empty',
]);
const FULL_SNAPSHOT_EVERY = 15;
const RECONNECT_GRACE_MS = 45_000;
const QUICK_MATCH_MIN_PLAYERS = 2;
const QUICK_MATCH_MAX_PLAYERS = 6;
const QUICK_MATCH_WAIT_MS = 10_000;
const QUICK_MATCH_SOLO_BOT_WAIT_MS = 15_000;
const QUICK_MATCH_SOLO_COUNTDOWN_MS = 5_000;
const QUICK_MATCH_SOLO_BOT_COUNT = 3;
const STEP_SAMPLE_WINDOW = 120;

function normalizeQuickMatchWins(rawWins: number | undefined): number {
  if (typeof rawWins === 'number' && (ALLOWED_WINS as readonly number[]).includes(rawWins)) {
    return rawWins;
  }
  return 3;
}

function normalizeQuickMatchMap(rawMap: number | undefined): number {
  if (typeof rawMap === 'number' && Number.isInteger(rawMap) && rawMap >= 0 && rawMap <= 3) {
    return rawMap;
  }
  return -1;
}

function queueBucketKey(wins: number, teamMode: boolean, mapPref: number): string {
  return `${wins}|${teamMode ? 't' : 'f'}|${mapPref}`;
}

export interface RoomManagerOptions {
  now?: () => number;
  rand?: () => number;
}

function tokensEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Authoritative multiplayer room manager.
 * All simulation runs here at 60 Hz using @drop-or-die/game-core Match.
 */
export class RoomManager {
  private readonly rooms = new Map<string, Room>();
  private readonly clients = new Map<string, ClientConnection>();
  private readonly matchQueues = new Map<string, QueueBucket>();
  private readonly now: () => number;
  private readonly rand: () => number;
  private readonly stepSamplesMs: number[] = [];
  private stepMaxMs = 0;
  private totalTicks = 0;
  private idCounter = 1;

  constructor(options?: RoomManagerOptions) {
    this.now = options?.now ?? (() => Date.now());
    this.rand = options?.rand ?? Math.random;
  }

  private recordTickMs(ms: number): void {
    this.totalTicks += 1;
    if (ms > this.stepMaxMs) this.stepMaxMs = ms;
    this.stepSamplesMs.push(ms);
    if (this.stepSamplesMs.length > STEP_SAMPLE_WINDOW) {
      this.stepSamplesMs.shift();
    }
  }

  get stats(): {
    rooms: number;
    clients: number;
    activeMatches: number;
    ticks: number;
    stepAvgMs: number;
    stepP95Ms: number;
    stepMaxMs: number;
  } {
    let activeMatches = 0;
    for (const r of this.rooms.values()) {
      if (r.status === 'playing') activeMatches += 1;
    }
    let stepAvgMs = 0;
    let stepP95Ms = 0;
    if (this.stepSamplesMs.length > 0) {
      const sum = this.stepSamplesMs.reduce((a, b) => a + b, 0);
      stepAvgMs = sum / this.stepSamplesMs.length;
      const sorted = [...this.stepSamplesMs].sort((a, b) => a - b);
      const p95Idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
      stepP95Ms = sorted[p95Idx] ?? 0;
    }
    return {
      rooms: this.rooms.size,
      clients: this.clients.size,
      activeMatches,
      ticks: this.totalTicks,
      stepAvgMs: Number(stepAvgMs.toFixed(3)),
      stepP95Ms: Number(stepP95Ms.toFixed(3)),
      stepMaxMs: Number(this.stepMaxMs.toFixed(3)),
    };
  }

  registerClient(send: (msg: ServerMessage) => void): ClientConnection {
    const id = `u${this.idCounter++}_${crypto.randomBytes(3).toString('hex')}`;
    const token = crypto.randomBytes(24).toString('hex');
    const now = this.now();
    const client: ClientConnection = {
      id,
      token,
      send,
      roomCode: null,
      connected: true,
      disconnectedAt: 0,
      lastSeenAt: now,
      rttMs: 0,
    };
    this.clients.set(id, client);
    this.safeSend(client, {
      t: 'welcome',
      clientId: id,
      token,
      serverTime: now,
      v: NET_PROTO_VERSION,
    });
    return client;
  }

  handleRawMessage(client: ClientConnection, raw: string | Buffer): void {
    const active = this.resolveClient(client);
    const text = typeof raw === 'string' ? raw : raw.toString('utf8');
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(text);
    } catch {
      this.sendError(active, 'INVALID_MSG', 'Geçersiz JSON mesajı.');
      return;
    }
    const parsed = ClientMessageSchema.safeParse(parsedJson);
    if (!parsed.success) {
      this.sendError(active, 'INVALID_MSG', 'Geçersiz mesaj biçimi.');
      return;
    }
    this.handleMessage(active, parsed.data);
  }

  handleMessage(rawClient: ClientConnection, msg: ClientMessage): void {
    const client = this.resolveClient(rawClient);
    const now = this.now();
    client.lastSeenAt = now;

    switch (msg.t) {
      case 'ping': {
        if (!allow(client, 'ping', 12, 1000, now)) return;
        this.safeSend(client, { t: 'pong', ts: msg.ts, serverTime: now });
        return;
      }
      case 'input': {
        if (!allow(client, 'input', 95, 1000, now)) return;
        this.handleInput(client, msg.seq, msg.input);
        return;
      }
      case 'room:create': {
        if (!allow(client, 'room', 12, 5000, now)) {
          this.sendError(client, 'RATE_LIMITED', 'Çok sık istek gönderdin.');
          return;
        }
        this.handleCreateRoom(client, msg);
        return;
      }
      case 'room:join': {
        if (!allow(client, 'room', 12, 5000, now)) {
          this.sendError(client, 'RATE_LIMITED', 'Çok sık istek gönderdin.');
          return;
        }
        this.handleJoinRoom(client, msg.code, msg.profile);
        return;
      }
      case 'room:reconnect': {
        if (!allow(client, 'room', 12, 5000, now)) {
          this.sendError(client, 'RATE_LIMITED', 'Çok sık istek gönderdin.');
          return;
        }
        this.handleReconnect(client, msg.code, msg.token);
        return;
      }
      case 'room:leave': {
        this.leaveRoom(client, true);
        return;
      }
      case 'room:ready': {
        if (!allow(client, 'room', 20, 5000, now)) return;
        this.handleReady(client, msg.ready);
        return;
      }
      case 'room:team': {
        if (!allow(client, 'room', 20, 5000, now)) return;
        this.handleTeam(client, msg.team);
        return;
      }
      case 'room:settings': {
        if (!allow(client, 'room', 20, 5000, now)) return;
        this.handleSettings(client, msg.settings);
        return;
      }
      case 'room:start': {
        if (!allow(client, 'room', 10, 5000, now)) return;
        this.handleStart(client, false);
        return;
      }
      case 'room:rematch': {
        if (!allow(client, 'room', 10, 5000, now)) return;
        this.handleStart(client, true);
        return;
      }
      case 'queue:join': {
        if (!allow(client, 'queue', 10, 5000, now)) {
          this.sendError(client, 'RATE_LIMITED', 'Çok sık istek gönderdin.');
          return;
        }
        this.handleQueueJoin(client, msg.profile, msg.wins, msg.map, msg.teamMode);
        return;
      }
      case 'queue:leave': {
        this.handleQueueLeave(client);
        return;
      }
    }
  }

  disconnectClient(rawClient: ClientConnection): void {
    const client = this.resolveClient(rawClient);
    client.connected = false;
    client.disconnectedAt = this.now();
    this.removeFromQueue(client.id, true);
    if (!client.roomCode) {
      this.clients.delete(client.id);
      return;
    }

    const room = this.rooms.get(client.roomCode);
    if (!room) {
      this.clients.delete(client.id);
      return;
    }

    if (room.status === 'lobby') {
      this.leaveRoom(client, true);
      this.clients.delete(client.id);
      return;
    }

    // Active match: keep slot briefly for auto-reconnect
    const member = room.members.get(client.id);
    if (member) {
      member.connected = false;
      member.disconnectedAt = client.disconnectedAt;
      member.pendingInput = createDefaultInput();
      member.latchedEdges = { jump: false, punch: false, pick: false, roll: false };
      const player = room.match?.byId(client.id);
      if (player) {
        player.dc = true;
        player.input = createDefaultInput();
      }
    }

    if (room.hostId === client.id) {
      this.promoteNextHost(room);
    }
    this.broadcastRoomState(room);
  }

  tick(dtSec: number): void {
    if (!Number.isFinite(dtSec) || dtSec <= 0) return;
    const tickStart = performance.now();
    const clampedDt = Math.min(dtSec, 0.1);
    const now = this.now();

    this.tickQueues(now);

    for (const [code, room] of this.rooms.entries()) {
      // Cleanup expired disconnected members
      let anyConnected = false;
      for (const [id, m] of room.members.entries()) {
        if (m.connected) {
          anyConnected = true;
        } else if (now - m.disconnectedAt > RECONNECT_GRACE_MS) {
          room.members.delete(id);
          this.clients.delete(id);
        }
      }
      if (!anyConnected && room.members.size === 0) {
        this.rooms.delete(code);
        continue;
      }
      if (!anyConnected && now - room.createdAt > RECONNECT_GRACE_MS) {
        // Check if everyone has been gone past grace
        const allExpired = [...room.members.values()].every(
          (m) => !m.connected && now - m.disconnectedAt > RECONNECT_GRACE_MS,
        );
        if (allExpired) {
          this.rooms.delete(code);
          continue;
        }
      }

      if (room.status !== 'playing' || !room.match) continue;

      room.simAcc += clampedDt;
      let steps = 0;

      while (room.simAcc >= FIXED_STEP && steps < 4) {
        const isPlayingPhase = room.match.phase === 'playing';
        for (const member of room.members.values()) {
          if (!isPlayingPhase) {
            member.latchedEdges = { jump: false, punch: false, pick: false, roll: false };
            room.match.setInput(member.id, {
              mx: 0,
              down: false,
              jump: false,
              punch: false,
              pick: false,
              roll: false,
              fire: false,
              aim: member.pendingInput.aim,
              aimMode: member.pendingInput.aimMode,
              ax: member.pendingInput.ax,
              ay: member.pendingInput.ay,
            });
            continue;
          }
          const inp: InputState = {
            ...member.pendingInput,
            jump: member.latchedEdges.jump,
            punch: member.latchedEdges.punch,
            pick: member.latchedEdges.pick,
            roll: member.latchedEdges.roll,
          };
          member.latchedEdges = { jump: false, punch: false, pick: false, roll: false };
          room.match.setInput(member.id, inp);
        }
        room.match.step(FIXED_STEP);
        for (const ev of room.match.events) {
          room.pendingEvents.push({ ...ev } as NetEventPayload);
        }
        room.match.events.length = 0;
        room.simAcc -= FIXED_STEP;
        steps += 1;
      }
      if (steps >= 4) room.simAcc = 0;

      if (room.pendingEvents.length > MAX_PENDING_EVENTS) {
        // Keep critical audio/combat events and trim oldest low-priority dust/spark events
        const kept: NetEventPayload[] = [];
        for (let i = room.pendingEvents.length - 1; i >= 0 && kept.length < MAX_PENDING_EVENTS; i--) {
          const ev = room.pendingEvents[i]!;
          if (URGENT_EVENT_TYPES.has(ev.t) || kept.length < MAX_PENDING_EVENTS - 16) {
            kept.push(ev);
          }
        }
        kept.reverse();
        room.pendingEvents = kept;
      }

      room.snapAcc += clampedDt;
      const hasUrgent = room.pendingEvents.some((e) => URGENT_EVENT_TYPES.has(e.t));
      const hasRoundEnd = room.pendingEvents.some(
        (e) => e.t === 'round' || e.t === 'roundwin' || e.t === 'matchend' || e.t === 'kill',
      );
      if (
        room.snapAcc >= SNAPSHOT_INTERVAL_SEC ||
        hasRoundEnd ||
        (hasUrgent && room.snapAcc >= URGENT_FLUSH_MIN_SEC)
      ) {
        room.snapAcc = 0;
        const events = room.pendingEvents;
        room.pendingEvents = [];
        this.broadcastSnapshot(room, events, false);
        if (room.match.phase === 'matchend') {
          room.status = 'lobby';
          for (const m of room.members.values()) {
            if (m.id !== room.hostId) m.ready = false;
          }
          this.broadcastRoomState(room);
        }
      }
    }

    this.recordTickMs(performance.now() - tickStart);
  }

  private handleCreateRoom(
    client: ClientConnection,
    msg: Extract<ClientMessage, { t: 'room:create' }>,
  ): void {
    this.removeFromQueue(client.id, true);
    this.leaveRoom(client, true);
    if (this.rooms.size >= MAX_ROOMS) {
      this.sendError(client, 'ROOM_FULL', 'Sunucu şu an dolu, birazdan tekrar dene.');
      return;
    }

    let code = generateRoomCode(this.rand);
    let attempts = 0;
    while (this.rooms.has(code)) {
      attempts += 1;
      code = generateRoomCode(attempts < 12 ? this.rand : Math.random);
    }

    const settings = safeSettings({
      wins: 3,
      roundTime: 90,
      maxPlayers: 6,
      botCount: 1,
      botLevel: 'normal',
      rate: 'normal',
      barrels: true,
      shake: true,
      fx: 'high',
      map: 0,
      ...(msg.settings ?? {}),
    });

    const room: Room = {
      code,
      hostId: client.id,
      status: 'lobby',
      settings,
      members: new Map(),
      createdAt: this.now(),
      match: null,
      roster: [],
      prevSnapshot: null,
      pendingEvents: [],
      snapSeq: 0,
      baseSnapSeq: 0,
      snapAcc: 0,
      simAcc: 0,
    };

    room.members.set(client.id, this.createMember(client.id, msg.profile, true, msg.profile.team ?? 0));
    this.rooms.set(code, room);
    client.roomCode = code;
    this.broadcastRoomState(room);
  }

  private handleJoinRoom(
    client: ClientConnection,
    code: string,
    profile: Extract<ClientMessage, { t: 'room:join' }>['profile'],
  ): void {
    const room = this.rooms.get(code.toUpperCase());
    if (!room) {
      this.sendError(client, 'ROOM_NOT_FOUND', 'Oda bulunamadı. Kodu kontrol et.');
      return;
    }
    if (room.status === 'playing') {
      this.sendError(client, 'ALREADY_STARTED', 'Bu odada maç zaten başladı.');
      return;
    }
    if (room.members.size >= room.settings.maxPlayers) {
      this.sendError(client, 'ROOM_FULL', 'Oda dolu.');
      return;
    }

    this.removeFromQueue(client.id, true);
    this.leaveRoom(client, true);
    let blueCount = 0;
    let redCount = 0;
    for (const m of room.members.values()) {
      if (m.team === 0) blueCount += 1;
      else redCount += 1;
    }
    const defaultTeam: TeamId = blueCount <= redCount ? 0 : 1;
    room.members.set(client.id, this.createMember(client.id, profile, false, profile.team ?? defaultTeam));
    client.roomCode = room.code;
    this.broadcastRoomState(room);
  }

  private handleQueueJoin(
    client: ClientConnection,
    rawProfile: { name: string; colorIndex: number; team?: TeamId },
    rawWins?: number,
    rawMap?: number,
    rawTeamMode?: boolean,
  ): void {
    const wins = normalizeQuickMatchWins(rawWins);
    const mapPref = normalizeQuickMatchMap(rawMap);
    const teamMode = Boolean(rawTeamMode);
    const bucketKey = queueBucketKey(wins, teamMode, mapPref);
    const now = this.now();

    this.leaveRoom(client, true);
    this.removeFromQueue(client.id, true);

    const cleanProfile: { name: string; colorIndex: number; team?: TeamId } = {
      name: safeName(rawProfile.name),
      colorIndex: Math.max(0, Math.min(PCOLORS.length - 1, Math.trunc(rawProfile.colorIndex))),
      ...(rawProfile.team === 0 || rawProfile.team === 1 ? { team: rawProfile.team } : {}),
    };

    const bucket = this.getOrCreateBucket(bucketKey, wins, teamMode, mapPref);
    this.pruneBucket(bucket);

    bucket.entries.push({
      clientId: client.id,
      profile: cleanProfile,
      joinedAt: now,
    });

    if (bucket.entries.length >= QUICK_MATCH_MAX_PLAYERS) {
      this.launchQuickMatch(bucket);
      return;
    }

    if (bucket.entries.length >= QUICK_MATCH_MIN_PLAYERS && bucket.countdownEndsAt === null) {
      bucket.countdownEndsAt = now + QUICK_MATCH_WAIT_MS;
      bucket.lastBroadcastSec = null;
    }

    this.broadcastQueueStatus(bucket);
  }

  private handleQueueLeave(client: ClientConnection): void {
    const leftWins = this.removeFromQueue(client.id, true);
    this.safeSend(client, {
      t: 'queue:status',
      searching: false,
      position: 0,
      waiting: 0,
      maxPlayers: QUICK_MATCH_MAX_PLAYERS,
      wins: leftWins ?? 3,
      countdownSec: null,
    });
  }

  private getOrCreateBucket(
    key: string,
    wins: number,
    teamMode: boolean,
    mapPref: number,
  ): QueueBucket {
    let bucket = this.matchQueues.get(key);
    if (!bucket) {
      bucket = {
        key,
        wins,
        teamMode,
        mapPref,
        entries: [],
        countdownEndsAt: null,
        lastBroadcastSec: null,
      };
      this.matchQueues.set(key, bucket);
    }
    return bucket;
  }

  private pruneBucket(bucket: QueueBucket): boolean {
    let changed = false;
    for (let i = bucket.entries.length - 1; i >= 0; i--) {
      const entry = bucket.entries[i]!;
      const c = this.clients.get(entry.clientId);
      if (!c || !c.connected || c.roomCode) {
        bucket.entries.splice(i, 1);
        changed = true;
      }
    }
    return changed;
  }

  private removeFromQueue(clientId: string, broadcast: boolean): number | null {
    let removedWins: number | null = null;
    for (const [key, bucket] of this.matchQueues.entries()) {
      const idx = bucket.entries.findIndex((q) => q.clientId === clientId);
      if (idx < 0) continue;
      bucket.entries.splice(idx, 1);
      removedWins = bucket.wins;
      if (bucket.entries.length === 0) {
        bucket.countdownEndsAt = null;
        bucket.lastBroadcastSec = null;
        this.matchQueues.delete(key);
        continue;
      }
      if (bucket.entries.length < QUICK_MATCH_MIN_PLAYERS) {
        bucket.countdownEndsAt = null;
        bucket.lastBroadcastSec = null;
      }
      if (broadcast) {
        this.broadcastQueueStatus(bucket);
      }
    }
    return removedWins;
  }

  private tickQueues(now: number): void {
    for (const [key, bucket] of this.matchQueues.entries()) {
      const pruned = this.pruneBucket(bucket);
      if (bucket.entries.length === 0) {
        bucket.countdownEndsAt = null;
        bucket.lastBroadcastSec = null;
        this.matchQueues.delete(key);
        continue;
      }
      if (bucket.entries.length < QUICK_MATCH_MIN_PLAYERS) {
        const soloEntry = bucket.entries[0]!;
        const soloTarget = soloEntry.joinedAt + QUICK_MATCH_SOLO_BOT_WAIT_MS;
        if (now >= soloTarget) {
          this.launchQuickMatch(bucket, true);
          continue;
        }
        const remainingMs = soloTarget - now;
        if (remainingMs <= QUICK_MATCH_SOLO_COUNTDOWN_MS) {
          const sec = Math.max(1, Math.ceil(remainingMs / 1000));
          bucket.countdownEndsAt = soloTarget;
          if (pruned || sec !== bucket.lastBroadcastSec) {
            this.broadcastQueueStatus(bucket);
          }
        } else if (bucket.countdownEndsAt !== null || pruned) {
          bucket.countdownEndsAt = null;
          bucket.lastBroadcastSec = null;
          this.broadcastQueueStatus(bucket);
        }
        continue;
      }
      if (bucket.entries.length >= QUICK_MATCH_MAX_PLAYERS) {
        this.launchQuickMatch(bucket, false);
        continue;
      }
      if (bucket.countdownEndsAt === null) {
        bucket.countdownEndsAt = now + QUICK_MATCH_WAIT_MS;
        bucket.lastBroadcastSec = null;
        this.broadcastQueueStatus(bucket);
        continue;
      }
      if (now >= bucket.countdownEndsAt) {
        this.launchQuickMatch(bucket, false);
        continue;
      }
      const sec = Math.max(1, Math.ceil((bucket.countdownEndsAt - now) / 1000));
      if (pruned || sec !== bucket.lastBroadcastSec) {
        this.broadcastQueueStatus(bucket);
      }
    }
  }

  private launchQuickMatch(bucket: QueueBucket, allowSoloBots = false): void {
    this.pruneBucket(bucket);
    const batch: Array<{ entry: QueueEntry; client: ClientConnection }> = [];
    while (bucket.entries.length > 0 && batch.length < QUICK_MATCH_MAX_PLAYERS) {
      const entry = bucket.entries.shift()!;
      const client = this.clients.get(entry.clientId);
      if (client && client.connected && !client.roomCode) {
        batch.push({ entry, client });
      }
    }

    const minNeeded = allowSoloBots ? 1 : QUICK_MATCH_MIN_PLAYERS;
    if (batch.length < minNeeded) {
      for (let i = batch.length - 1; i >= 0; i--) {
        bucket.entries.unshift(batch[i]!.entry);
      }
      bucket.countdownEndsAt = null;
      bucket.lastBroadcastSec = null;
      if (bucket.entries.length === 0) {
        this.matchQueues.delete(bucket.key);
      } else {
        this.broadcastQueueStatus(bucket);
      }
      return;
    }

    if (this.rooms.size >= MAX_ROOMS) {
      for (let i = batch.length - 1; i >= 0; i--) {
        bucket.entries.unshift(batch[i]!.entry);
        this.sendError(batch[i]!.client, 'ROOM_FULL', 'Sunucu şu an dolu, birazdan tekrar dene.');
      }
      bucket.countdownEndsAt = this.now() + QUICK_MATCH_WAIT_MS;
      bucket.lastBroadcastSec = null;
      this.broadcastQueueStatus(bucket);
      return;
    }

    const usedColors = new Set<number>();
    const assigned = batch.map(({ entry, client }) => {
      let colorIndex = entry.profile.colorIndex;
      if (usedColors.has(colorIndex)) {
        for (let ci = 0; ci < PCOLORS.length; ci++) {
          if (!usedColors.has(ci)) {
            colorIndex = ci;
            break;
          }
        }
      }
      usedColors.add(colorIndex);
      return {
        client,
        profile: { name: entry.profile.name, colorIndex, team: entry.profile.team },
      };
    });

    // Respect preferred teams in team mode, balancing if all humans picked one side
    const teams: TeamId[] = assigned.map((m, idx) =>
      bucket.teamMode && (m.profile.team === 0 || m.profile.team === 1)
        ? m.profile.team
        : ((idx % 2) as TeamId),
    );
    let fillBots = allowSoloBots && batch.length === 1 ? QUICK_MATCH_SOLO_BOT_COUNT : 0;
    if (bucket.teamMode && batch.length >= 2) {
      const hasBlue = teams.some((t) => t === 0);
      const hasRed = teams.some((t) => t === 1);
      if (!hasBlue || !hasRed) {
        if (batch.length <= QUICK_MATCH_MAX_PLAYERS - 1) {
          fillBots = Math.min(batch.length, QUICK_MATCH_MAX_PLAYERS - batch.length);
        } else {
          // 6 players all picked the same team: split evenly so match can start
          for (let i = 0; i < teams.length; i++) teams[i] = (i % 2) as TeamId;
        }
      }
    }

    let code = generateRoomCode(this.rand);
    let attempts = 0;
    while (this.rooms.has(code)) {
      attempts += 1;
      code = generateRoomCode(attempts < 12 ? this.rand : Math.random);
    }

    const mapIdx = bucket.mapPref >= 0 ? bucket.mapPref : Math.floor(this.rand() * 4) % 4;
    const settings = safeSettings({
      wins: bucket.wins,
      roundTime: 90,
      maxPlayers: QUICK_MATCH_MAX_PLAYERS,
      botCount: fillBots,
      botLevel: 'normal',
      rate: 'normal',
      barrels: true,
      shake: true,
      fx: 'high',
      map: mapIdx,
      teamMode: bucket.teamMode,
    });

    const hostClient = assigned[0]!.client;
    const room: Room = {
      code,
      hostId: hostClient.id,
      status: 'lobby',
      settings,
      members: new Map(),
      createdAt: this.now(),
      match: null,
      roster: [],
      prevSnapshot: null,
      pendingEvents: [],
      snapSeq: 0,
      baseSnapSeq: 0,
      snapAcc: 0,
      simAcc: 0,
    };

    assigned.forEach((member, idx) => {
      const team: TeamId = teams[idx] ?? ((idx % 2) as TeamId);
      room.members.set(member.client.id, this.createMember(member.client.id, member.profile, true, team));
      member.client.roomCode = code;
    });
    this.rooms.set(code, room);

    for (const member of assigned) {
      this.safeSend(member.client, {
        t: 'queue:status',
        searching: false,
        position: 0,
        waiting: 0,
        maxPlayers: QUICK_MATCH_MAX_PLAYERS,
        wins: bucket.wins,
        countdownSec: null,
      });
    }

    bucket.countdownEndsAt =
      bucket.entries.length >= QUICK_MATCH_MIN_PLAYERS ? this.now() + QUICK_MATCH_WAIT_MS : null;
    bucket.lastBroadcastSec = null;
    if (bucket.entries.length === 0) {
      this.matchQueues.delete(bucket.key);
    } else {
      this.broadcastQueueStatus(bucket);
    }

    this.handleStart(hostClient, false);
  }

  private broadcastQueueStatus(bucket: QueueBucket): void {
    this.pruneBucket(bucket);
    const waiting = bucket.entries.length;
    if (waiting === 0) {
      bucket.countdownEndsAt = null;
      bucket.lastBroadcastSec = null;
      this.matchQueues.delete(bucket.key);
      return;
    }
    const countdownSec =
      bucket.countdownEndsAt !== null
        ? Math.max(1, Math.ceil((bucket.countdownEndsAt - this.now()) / 1000))
        : null;
    bucket.lastBroadcastSec = countdownSec;

    for (let i = 0; i < waiting; i++) {
      const entry = bucket.entries[i]!;
      const c = this.clients.get(entry.clientId);
      if (c && c.connected) {
        this.safeSend(c, {
          t: 'queue:status',
          searching: true,
          position: i + 1,
          waiting,
          maxPlayers: QUICK_MATCH_MAX_PLAYERS,
          wins: bucket.wins,
          countdownSec,
        });
      }
    }
  }

  private handleReconnect(client: ClientConnection, code: string, token: string): void {
    const room = this.rooms.get(code.toUpperCase());
    if (!room) {
      this.sendError(client, 'RECONNECT_FAILED', 'Oda artık mevcut değil.');
      return;
    }

    // Locate prior disconnected client owning the same token inside this room
    let matchedId: string | null = null;
    for (const memberId of room.members.keys()) {
      const prior = this.clients.get(memberId);
      if (prior && !prior.connected && tokensEqual(prior.token, token)) {
        matchedId = memberId;
        break;
      }
    }
    if (!matchedId) {
      this.sendError(client, 'RECONNECT_FAILED', 'Yeniden bağlanma doğrulanamadı.');
      return;
    }

    const member = room.members.get(matchedId);
    const oldClient = this.clients.get(matchedId);
    if (!member || !oldClient) {
      this.sendError(client, 'RECONNECT_FAILED', 'Oyuncu oturumu bulunamadı.');
      return;
    }

    // Swap live socket sender onto existing player identity so match state continues cleanly
    this.clients.delete(client.id);
    client.redirectedTo = oldClient;
    oldClient.send = client.send;
    oldClient.connected = true;
    oldClient.disconnectedAt = 0;
    oldClient.lastSeenAt = this.now();
    oldClient.roomCode = room.code;
    member.connected = true;
    member.disconnectedAt = 0;
    const player = room.match?.byId(matchedId);
    if (player) player.dc = false;

    this.safeSend(oldClient, {
      t: 'welcome',
      clientId: oldClient.id,
      token: oldClient.token,
      serverTime: this.now(),
      v: NET_PROTO_VERSION,
    });
    this.safeSend(oldClient, { t: 'room:state', room: this.serializeRoom(room) });
    if (room.status === 'playing' && room.match) {
      const snap = this.buildSnapshot(room, [], true);
      this.safeSend(oldClient, {
        t: 'match:start',
        roomCode: room.code,
        settings: room.settings,
        roster: room.roster,
        snapshot: snap,
      });
    }
  }

  private leaveRoom(client: ClientConnection, removeMember: boolean): void {
    if (!client.roomCode) return;
    const room = this.rooms.get(client.roomCode);
    client.roomCode = null;
    if (!room) return;

    if (removeMember) {
      room.members.delete(client.id);
      if (room.status === 'playing' && room.match) {
        room.match.removePlayer(client.id);
      }
    }
    if (room.members.size === 0) {
      this.rooms.delete(room.code);
      return;
    }
    if (room.hostId === client.id) {
      this.promoteNextHost(room);
    }
    this.broadcastRoomState(room);
  }

  private handleReady(client: ClientConnection, ready: boolean): void {
    if (!client.roomCode) return;
    const room = this.rooms.get(client.roomCode);
    if (!room || room.status !== 'lobby') return;
    const m = room.members.get(client.id);
    if (!m) return;
    m.ready = ready;
    this.broadcastRoomState(room);
  }

  private handleTeam(client: ClientConnection, team: TeamId): void {
    if (!client.roomCode) return;
    const room = this.rooms.get(client.roomCode);
    if (!room || room.status !== 'lobby') return;
    const m = room.members.get(client.id);
    if (!m) return;
    m.team = team;
    this.broadcastRoomState(room);
  }

  private handleSettings(
    client: ClientConnection,
    patch: Partial<MatchSettings>,
  ): void {
    if (!client.roomCode) return;
    const room = this.rooms.get(client.roomCode);
    if (!room) return;
    if (room.hostId !== client.id) {
      this.sendError(client, 'NOT_HOST', 'Sadece oda sahibi ayarları değiştirebilir.');
      return;
    }
    room.settings = safeSettings({ ...room.settings, ...patch });
    this.broadcastRoomState(room);
  }

  private handleStart(client: ClientConnection, isRematch: boolean): void {
    if (!client.roomCode) return;
    const room = this.rooms.get(client.roomCode);
    if (!room) return;
    if (room.hostId !== client.id) {
      this.sendError(client, 'NOT_HOST', 'Sadece oda sahibi maçı başlatabilir.');
      return;
    }
    if (!isRematch && room.status === 'playing') return;

    if (!isRematch) {
      const unready = [...room.members.values()].some((m) => m.id !== room.hostId && !m.ready);
      if (unready) {
        this.sendError(client, 'NOT_ENOUGH_PLAYERS', 'Maçı başlatmak için tüm oyuncular hazır olmalı.');
        return;
      }
    }

    const roster = this.buildRoster(room);
    if (roster.length < 2) {
      this.sendError(client, 'NOT_ENOUGH_PLAYERS', 'Maç için en az 2 oyuncu veya 1 bot gerekir.');
      return;
    }
    if (room.settings.teamMode) {
      const hasBlue = roster.some((r) => r.team === 0);
      const hasRed = roster.some((r) => r.team === 1);
      if (!hasBlue || !hasRed) {
        this.sendError(client, 'NOT_ENOUGH_PLAYERS', 'Takımlı modda her iki takımda en az 1 oyuncu olmalı.');
        return;
      }
    }

    for (const m of room.members.values()) {
      m.lastInputSeq = 0;
      m.pendingInput = createDefaultInput();
      m.latchedEdges = { jump: false, punch: false, pick: false, roll: false };
    }

    room.roster = roster;
    room.match = new Match(room.settings.map, room.settings, roster, {
      clock: { now: () => this.now() },
    });
    room.status = 'playing';
    room.prevSnapshot = null;
    room.pendingEvents = [];
    room.snapSeq = 0;
    room.baseSnapSeq = 0;
    room.snapAcc = 0;
    room.simAcc = 0;

    const snap = this.buildSnapshot(room, [], true);
    const startMsg: ServerMessage = {
      t: 'match:start',
      roomCode: room.code,
      settings: room.settings,
      roster,
      snapshot: snap,
    };
    this.broadcastRoomState(room);
    this.broadcastToRoom(room, startMsg);
  }

  private handleInput(client: ClientConnection, seq: number, rawInput: InputState): void {
    if (!client.roomCode) return;
    const room = this.rooms.get(client.roomCode);
    if (!room || room.status !== 'playing') return;
    const m = room.members.get(client.id);
    if (!m) return;
    if (seq <= m.lastInputSeq) return; // Ignore stale/out-of-order input packet

    const clean = safeInput(rawInput);
    if (!clean) return;
    m.lastInputSeq = seq;
    if (!room.match || room.match.phase !== 'playing') {
      m.latchedEdges = { jump: false, punch: false, pick: false, roll: false };
      m.pendingInput = {
        mx: 0,
        down: false,
        jump: false,
        punch: false,
        pick: false,
        roll: false,
        fire: false,
        aim: clean.aim,
        aimMode: clean.aimMode,
        ax: clean.ax,
        ay: clean.ay,
      };
      return;
    }
    m.pendingInput = clean;
    if (clean.jump) m.latchedEdges.jump = true;
    if (clean.punch) m.latchedEdges.punch = true;
    if (clean.pick) m.latchedEdges.pick = true;
    if (clean.roll) m.latchedEdges.roll = true;
  }

  private createMember(
    id: string,
    profile: { name: string; colorIndex: number },
    ready: boolean,
    team: TeamId = 0,
  ): RoomMember {
    const ci = Math.max(0, Math.min(PCOLORS.length - 1, Math.trunc(profile.colorIndex)));
    return {
      id,
      name: safeName(profile.name),
      colorIndex: ci,
      team,
      ready,
      connected: true,
      disconnectedAt: 0,
      lastInputSeq: 0,
      pendingInput: createDefaultInput(),
      latchedEdges: { jump: false, punch: false, pick: false, roll: false },
    };
  }

  private buildRoster(room: Room): RosterEntry[] {
    const roster: RosterEntry[] = [];
    const teamMode = Boolean(room.settings.teamMode);
    let blueCount = 0;
    let redCount = 0;
    for (const m of room.members.values()) {
      const col = PCOLORS[m.colorIndex] ?? PCOLORS[0]!;
      if (m.team === 0) blueCount += 1;
      else redCount += 1;
      roster.push({
        id: m.id,
        name: m.name,
        color: col.c,
        ci: m.colorIndex,
        bot: false,
        host: m.id === room.hostId,
        ready: m.ready,
        ...(teamMode ? { team: m.team } : {}),
      });
    }

    const slotsLeft = Math.max(0, room.settings.maxPlayers - roster.length);
    const botTotal = Math.min(slotsLeft, room.settings.botCount);
    for (let i = 0; i < botTotal; i++) {
      const ci = (i + roster.length) % PCOLORS.length;
      const col = PCOLORS[ci] ?? PCOLORS[0]!;
      let team: TeamId | undefined;
      if (teamMode) {
        // Assign bots to whichever team currently has fewer members (e.g. 2 humans on Blue + 2 bots -> 2v2!)
        if (blueCount <= redCount) {
          team = 0;
          blueCount += 1;
        } else {
          team = 1;
          redCount += 1;
        }
      }
      roster.push({
        id: `bot_${i}`,
        name: BOTNAMES[i % BOTNAMES.length] ?? `Bot${i + 1}`,
        color: col.c,
        ci,
        bot: true,
        host: false,
        ready: true,
        ...(team !== undefined ? { team } : {}),
      });
    }
    return roster;
  }

  private buildSnapshot(
    room: Room,
    events: NetEventPayload[],
    forceFull: boolean,
  ): Extract<ServerMessage, { t: 'snapshot' }> {
    const match = room.match!;
    const rawSnap = match.snapshot(forceFull || room.snapSeq % FULL_SNAPSHOT_EVERY === 0);
    room.snapSeq += 1;
    const isFull =
      forceFull || !room.prevSnapshot || room.snapSeq % FULL_SNAPSHOT_EVERY === 1;

    const ack: Record<string, number> = {};
    for (const m of room.members.values()) {
      ack[m.id] = m.lastInputSeq;
    }

    const msg = computeDeltaSnapshot(
      rawSnap,
      room.prevSnapshot,
      room.snapSeq,
      room.baseSnapSeq,
      ack,
      this.now(),
      events,
      isFull,
    );

    if (msg.full) {
      room.baseSnapSeq = msg.seq;
    }
    room.prevSnapshot = rawSnap;
    return msg;
  }

  private broadcastSnapshot(room: Room, events: NetEventPayload[], forceFull: boolean): void {
    if (!room.match) return;
    const snap = this.buildSnapshot(room, events, forceFull);
    this.broadcastToRoom(room, snap);
  }

  private promoteNextHost(room: Room): void {
    for (const m of room.members.values()) {
      if (m.connected) {
        room.hostId = m.id;
        return;
      }
    }
    const first = room.members.values().next().value;
    if (first) room.hostId = first.id;
  }

  private serializeRoom(room: Room): RoomStatePayload {
    const players: RosterEntry[] = [];
    for (const m of room.members.values()) {
      const col = PCOLORS[m.colorIndex] ?? PCOLORS[0]!;
      players.push({
        id: m.id,
        name: m.name,
        color: col.c,
        ci: m.colorIndex,
        bot: false,
        host: m.id === room.hostId,
        ready: m.ready,
        team: m.team,
      });
    }
    return {
      code: room.code,
      status: room.status,
      hostId: room.hostId,
      settings: room.settings,
      players,
      createdAt: room.createdAt,
    };
  }

  private broadcastRoomState(room: Room): void {
    this.broadcastToRoom(room, { t: 'room:state', room: this.serializeRoom(room) });
  }

  private broadcastToRoom(room: Room, msg: ServerMessage): void {
    for (const memberId of room.members.keys()) {
      const client = this.clients.get(memberId);
      if (client && client.connected) {
        this.safeSend(client, msg);
      }
    }
  }

  private sendError(client: ClientConnection, code: RoomErrorCode, message: string): void {
    this.safeSend(client, { t: 'room:error', code, message });
  }

  private resolveClient(client: ClientConnection): ClientConnection {
    let cur = client;
    let guard = 0;
    while (cur.redirectedTo && guard < 8) {
      cur = cur.redirectedTo;
      guard += 1;
    }
    return cur;
  }

  private safeSend(client: ClientConnection, msg: ServerMessage): void {
    try {
      client.send(msg);
    } catch {
      // Closed socket handled by disconnect event
    }
  }
}
