import { describe, expect, it } from 'vitest';
import { createDefaultInput, type ServerMessage } from '@drop-or-die/shared';
import { RoomManager } from './rooms';

function createTestClient(mgr: RoomManager) {
  const inbox: ServerMessage[] = [];
  const conn = mgr.registerClient((msg) => inbox.push(msg));
  return { conn, inbox };
}

describe('authoritative RoomManager', () => {
  it('supports create, join, host-only settings guard, ready, start, and delta ticks', () => {
    let nowMs = 10_000;
    const mgr = new RoomManager({ now: () => nowMs, rand: () => 0.1 });

    const host = createTestClient(mgr);
    const guest = createTestClient(mgr);

    expect(host.inbox[0]?.t).toBe('welcome');

    mgr.handleMessage(host.conn, {
      t: 'room:create',
      profile: { name: 'Host', colorIndex: 0 },
      settings: { map: 3, botCount: 0, wins: 2 },
    });

    const createdState = host.inbox.find((m) => m.t === 'room:state');
    expect(createdState?.t).toBe('room:state');
    const code = createdState?.t === 'room:state' ? createdState.room.code : '';
    expect(code).toHaveLength(5);

    mgr.handleMessage(guest.conn, {
      t: 'room:join',
      code,
      profile: { name: 'Guest', colorIndex: 2 },
    });

    // Non-host cannot modify room settings
    guest.inbox.length = 0;
    mgr.handleMessage(guest.conn, {
      t: 'room:settings',
      settings: { map: 0 },
    });
    expect(guest.inbox.some((m) => m.t === 'room:error' && m.code === 'NOT_HOST')).toBe(true);

    // Guest toggles ready and host starts match
    mgr.handleMessage(guest.conn, { t: 'room:ready', ready: true });
    mgr.handleMessage(host.conn, { t: 'room:start' });

    const startMsg = host.inbox.find((m) => m.t === 'match:start');
    expect(startMsg?.t).toBe('match:start');
    expect(guest.inbox.some((m) => m.t === 'match:start')).toBe(true);

    // Advance simulation past countdown and feed authoritative input
    nowMs += 4000;
    mgr.handleMessage(host.conn, {
      t: 'input',
      seq: 1,
      input: { ...createDefaultInput(), mx: 1, jump: true },
    });

    host.inbox.length = 0;
    for (let i = 0; i < 6; i++) {
      nowMs += 17;
      mgr.tick(1 / 60);
    }

    const snap = host.inbox.find((m) => m.t === 'snapshot');
    expect(snap?.t).toBe('snapshot');
    if (snap?.t === 'snapshot') {
      expect(snap.ack[host.conn.id]).toBe(1);
    }
  });

  it('promotes next host on disconnect and supports token-based reconnect', () => {
    let nowMs = 50_000;
    const mgr = new RoomManager({ now: () => nowMs, rand: () => 0.25 });

    const host = createTestClient(mgr);
    const guest = createTestClient(mgr);

    mgr.handleMessage(host.conn, {
      t: 'room:create',
      profile: { name: 'A', colorIndex: 0 },
      settings: { botCount: 0 },
    });
    const code = host.inbox.find((m) => m.t === 'room:state' && m.room.code)?.t === 'room:state'
      ? (host.inbox.find((m) => m.t === 'room:state') as Extract<ServerMessage, { t: 'room:state' }>).room.code
      : '';

    mgr.handleMessage(guest.conn, {
      t: 'room:join',
      code,
      profile: { name: 'B', colorIndex: 1 },
    });
    mgr.handleMessage(guest.conn, { t: 'room:ready', ready: true });
    mgr.handleMessage(host.conn, { t: 'room:start' });

    const hostToken = host.conn.token;
    mgr.disconnectClient(host.conn);

    const afterDc = guest.inbox.filter((m) => m.t === 'room:state').pop();
    expect(afterDc?.t === 'room:state' && afterDc.room.hostId).toBe(guest.conn.id);

    // Host reconnects on a new socket using original token
    const rejoined = createTestClient(mgr);
    mgr.handleMessage(rejoined.conn, {
      t: 'room:reconnect',
      code,
      token: hostToken,
    });

    const welcomeRejoin = rejoined.inbox.filter((m) => m.t === 'welcome').pop();
    expect(welcomeRejoin?.t === 'welcome' && welcomeRejoin.clientId).toBe(host.conn.id);
    expect(rejoined.inbox.some((m) => m.t === 'match:start')).toBe(true);

    // Reconnected socket routes room:leave to original identity; after grace expiry, room is removed
    mgr.handleMessage(rejoined.conn, { t: 'room:leave' });
    mgr.disconnectClient(guest.conn);
    nowMs += 46_000;
    mgr.tick(1 / 60);
    expect(mgr.stats.rooms).toBe(0);
  });

  it('starts a 10s gather countdown at 2 players and launches with however many join (2–6) and distinct colors', () => {
    let nowMs = 20_000;
    const mgr = new RoomManager({ now: () => nowMs, rand: () => 0.5 });
    const p1 = createTestClient(mgr);
    const p2 = createTestClient(mgr);
    const p3 = createTestClient(mgr);

    mgr.handleMessage(p1.conn, {
      t: 'queue:join',
      profile: { name: 'Bir', colorIndex: 0 },
      wins: 5,
    });

    expect(p1.inbox.filter((m) => m.t === 'queue:status').pop()).toEqual({
      t: 'queue:status',
      searching: true,
      position: 1,
      waiting: 1,
      maxPlayers: 6,
      wins: 5,
      countdownSec: null,
    });

    // Duplicate queue:join by the same player should not self-match or start countdown
    mgr.handleMessage(p1.conn, {
      t: 'queue:join',
      profile: { name: 'Bir', colorIndex: 0 },
      wins: 5,
    });
    expect(p1.inbox.some((m) => m.t === 'match:start')).toBe(false);
    expect(p1.inbox.filter((m) => m.t === 'queue:status').pop()).toMatchObject({
      waiting: 1,
      countdownSec: null,
    });

    // Second player joins -> starts 10s countdown, does NOT launch immediately
    mgr.handleMessage(p2.conn, {
      t: 'queue:join',
      profile: { name: 'Iki', colorIndex: 0 },
      wins: 5,
    });
    expect(p1.inbox.some((m) => m.t === 'match:start')).toBe(false);
    expect(p2.inbox.filter((m) => m.t === 'queue:status').pop()).toEqual({
      t: 'queue:status',
      searching: true,
      position: 2,
      waiting: 2,
      maxPlayers: 6,
      wins: 5,
      countdownSec: 10,
    });

    // Third player joins during countdown -> countdown continues
    nowMs += 4000;
    mgr.tick(1 / 60);
    mgr.handleMessage(p3.conn, {
      t: 'queue:join',
      profile: { name: 'Uc', colorIndex: 0 },
      wins: 5,
    });
    expect(p3.inbox.filter((m) => m.t === 'queue:status').pop()).toEqual({
      t: 'queue:status',
      searching: true,
      position: 3,
      waiting: 3,
      maxPlayers: 6,
      wins: 5,
      countdownSec: 6,
    });

    // After full 10s window elapses -> 3-player match launches with wins=5 and distinct colors
    nowMs += 6000;
    mgr.tick(1 / 60);
    const start1 = p1.inbox.find((m) => m.t === 'match:start');
    const start2 = p2.inbox.find((m) => m.t === 'match:start');
    const start3 = p3.inbox.find((m) => m.t === 'match:start');
    expect(start1?.t).toBe('match:start');
    expect(start2?.t).toBe('match:start');
    expect(start3?.t).toBe('match:start');
    if (start1?.t === 'match:start') {
      expect(start1.settings.wins).toBe(5);
      expect(start1.settings.botCount).toBe(0);
      expect(start1.settings.maxPlayers).toBe(6);
      expect(start1.roster).toHaveLength(3);
      const colors = new Set(start1.roster.map((r) => r.ci));
      expect(colors.size).toBe(3);
    }
  });

  it('launches immediately when 6 players join the same wins bucket and isolates different wins buckets', () => {
    const nowMs = 40_000;
    const mgr = new RoomManager({ now: () => nowMs, rand: () => 0.3 });
    const otherBucketPlayer = createTestClient(mgr);
    mgr.handleMessage(otherBucketPlayer.conn, {
      t: 'queue:join',
      profile: { name: 'OnTur', colorIndex: 1 },
      wins: 10,
    });

    const six = Array.from({ length: 6 }, () => createTestClient(mgr));
    for (let i = 0; i < 6; i++) {
      mgr.handleMessage(six[i]!.conn, {
        t: 'queue:join',
        profile: { name: `P${i + 1}`, colorIndex: 0 },
        wins: 1,
      });
    }

    // Separate wins=10 bucket must remain waiting
    expect(otherBucketPlayer.inbox.some((m) => m.t === 'match:start')).toBe(false);
    expect(otherBucketPlayer.inbox.filter((m) => m.t === 'queue:status').pop()).toMatchObject({
      searching: true,
      waiting: 1,
      wins: 10,
      countdownSec: null,
    });

    // All 6 in wins=1 bucket start immediately without waiting for timer
    for (const p of six) {
      expect(p.inbox.some((m) => m.t === 'match:start')).toBe(true);
    }
    const start0 = six[0]!.inbox.find((m) => m.t === 'match:start');
    if (start0?.t === 'match:start') {
      expect(start0.settings.wins).toBe(1);
      expect(start0.roster).toHaveLength(6);
      expect(new Set(start0.roster.map((r) => r.ci)).size).toBe(6);
    }
  });

  it('resets countdown when leaving drops queue to 1 player and removes disconnected players', () => {
    let nowMs = 30_000;
    const mgr = new RoomManager({ now: () => nowMs, rand: () => 0.2 });
    const p1 = createTestClient(mgr);
    const p2 = createTestClient(mgr);
    const p3 = createTestClient(mgr);

    mgr.handleMessage(p1.conn, {
      t: 'queue:join',
      profile: { name: 'Bir', colorIndex: 0 },
      wins: 3,
    });
    mgr.handleMessage(p2.conn, {
      t: 'queue:join',
      profile: { name: 'Iki', colorIndex: 1 },
      wins: 3,
    });
    expect(p1.inbox.filter((m) => m.t === 'queue:status').pop()).toMatchObject({
      waiting: 2,
      countdownSec: 10,
    });

    // p2 leaves -> p1 stays waiting with countdown reset to null
    mgr.handleMessage(p2.conn, { t: 'queue:leave' });
    expect(p2.inbox.filter((m) => m.t === 'queue:status').pop()).toEqual({
      t: 'queue:status',
      searching: false,
      position: 0,
      waiting: 0,
      maxPlayers: 6,
      wins: 3,
      countdownSec: null,
    });
    expect(p1.inbox.filter((m) => m.t === 'queue:status').pop()).toEqual({
      t: 'queue:status',
      searching: true,
      position: 1,
      waiting: 1,
      maxPlayers: 6,
      wins: 3,
      countdownSec: null,
    });

    // At 14s a solo player is still waiting (countdown shown in last 5s)
    nowMs += 14_000;
    mgr.tick(1 / 60);
    expect(p1.inbox.some((m) => m.t === 'match:start')).toBe(false);
    expect(p1.inbox.filter((m) => m.t === 'queue:status').pop()).toMatchObject({
      waiting: 1,
      countdownSec: 1,
    });

    // At 15s a solo match launches with 3 bots
    nowMs += 1_000;
    mgr.tick(1 / 60);
    const soloStart = p1.inbox.find((m) => m.t === 'match:start');
    expect(soloStart?.t).toBe('match:start');
    if (soloStart?.t === 'match:start') {
      expect(soloStart.settings.botCount).toBe(3);
      expect(soloStart.roster).toHaveLength(4);
    }

    // Disconnect removes p1 so p3 waits alone
    mgr.disconnectClient(p1.conn);
    mgr.handleMessage(p3.conn, {
      t: 'queue:join',
      profile: { name: 'Uc', colorIndex: 2 },
      wins: 3,
    });
    expect(p3.inbox.some((m) => m.t === 'match:start')).toBe(false);
    expect(p3.inbox.filter((m) => m.t === 'queue:status').pop()).toEqual({
      t: 'queue:status',
      searching: true,
      position: 1,
      waiting: 1,
      maxPlayers: 6,
      wins: 3,
      countdownSec: null,
    });
  });

  it('supports room:team switching and assigns bots to balance 2 humans vs 2 bots', () => {
    const nowMs = 60_000;
    const mgr = new RoomManager({ now: () => nowMs, rand: () => 0.15 });
    const host = createTestClient(mgr);
    const friend = createTestClient(mgr);

    mgr.handleMessage(host.conn, {
      t: 'room:create',
      profile: { name: 'Host', colorIndex: 0, team: 0 },
      settings: { teamMode: true, botCount: 2, wins: 3 },
    });

    const created = host.inbox.find((m) => m.t === 'room:state');
    const code = created?.t === 'room:state' ? created.room.code : '';
    expect(code).toHaveLength(5);

    mgr.handleMessage(friend.conn, {
      t: 'room:join',
      code,
      profile: { name: 'Arkadas', colorIndex: 1, team: 1 },
    });

    // Switch friend to Blue (team 0) so both humans are on Blue
    mgr.handleMessage(friend.conn, { t: 'room:team', team: 0 });
    const latestState = host.inbox.filter((m) => m.t === 'room:state').pop();
    expect(latestState?.t === 'room:state').toBe(true);
    if (latestState?.t === 'room:state') {
      expect(latestState.room.players.every((p) => p.team === 0)).toBe(true);
    }

    mgr.handleMessage(friend.conn, { t: 'room:ready', ready: true });
    mgr.handleMessage(host.conn, { t: 'room:start' });
    const startMsg = host.inbox.find((m) => m.t === 'match:start');
    expect(startMsg?.t).toBe('match:start');
    if (startMsg?.t === 'match:start') {
      expect(startMsg.settings.teamMode).toBe(true);
      expect(startMsg.roster).toHaveLength(4);
      const blues = startMsg.roster.filter((r) => r.team === 0);
      const reds = startMsg.roster.filter((r) => r.team === 1);
      expect(blues).toHaveLength(2);
      expect(reds).toHaveLength(2);
      expect(blues.every((r) => !r.bot)).toBe(true);
      expect(reds.every((r) => r.bot)).toBe(true);
    }
  });

  it('retains and urgently delivers shot events emitted across 60 Hz ticks', () => {
    let nowMs = 70_000;
    const mgr = new RoomManager({ now: () => nowMs, rand: () => 0.35 });
    const host = createTestClient(mgr);

    mgr.handleMessage(host.conn, {
      t: 'room:create',
      profile: { name: 'SesTest', colorIndex: 0 },
      settings: { map: 0, botCount: 5, botLevel: 'hard', wins: 3 },
    });
    mgr.handleMessage(host.conn, { t: 'room:start' });

    const shotEvents: Array<{ t: string; w?: string }> = [];
    let urgentSnapCount = 0;
    let lastSnapMs = 70_000;
    // Advance past countdown and simulate up to 20s of 60 Hz ticks (exits early once shots arrive)
    for (let i = 0; i < 60 * 20; i++) {
      nowMs += 17;
      mgr.tick(1 / 60);
      while (host.inbox.length > 0) {
        const msg = host.inbox.shift()!;
        if (msg.t === 'snapshot') {
          const dtMs = msg.ts - lastSnapMs;
          lastSnapMs = msg.ts;
          if (msg.ev) {
            const hasShot = msg.ev.some((ev) => ev.t === 'shot');
            if (hasShot && dtMs <= 35) urgentSnapCount += 1;
            for (const ev of msg.ev) {
              if (ev.t === 'shot') shotEvents.push(ev);
            }
          }
        }
      }
      if (shotEvents.length >= 3) break;
    }

    expect(shotEvents.length).toBeGreaterThanOrEqual(3);
    expect(urgentSnapCount).toBeGreaterThanOrEqual(1);
  });

  it('guards start on unready guests and unbalanced teams, and clears leaving ghosts mid-match', () => {
    const nowMs = 80_000;
    const mgr = new RoomManager({ now: () => nowMs, rand: () => 0.1 });
    const host = createTestClient(mgr);
    const guest = createTestClient(mgr);

    mgr.handleMessage(host.conn, {
      t: 'room:create',
      profile: { name: 'Host', colorIndex: 0, team: 0 },
      settings: { teamMode: true, botCount: 0, wins: 1 },
    });
    const code = (host.inbox.find((m) => m.t === 'room:state') as Extract<ServerMessage, { t: 'room:state' }>).room.code;

    mgr.handleMessage(guest.conn, {
      t: 'room:join',
      code,
      profile: { name: 'Guest', colorIndex: 1, team: 0 },
    });

    // Unready guest blocks start
    host.inbox.length = 0;
    mgr.handleMessage(host.conn, { t: 'room:start' });
    expect(host.inbox.some((m) => m.t === 'room:error' && m.code === 'NOT_ENOUGH_PLAYERS')).toBe(true);

    // Ready guest on same team with 0 bots still blocks unbalanced team start
    mgr.handleMessage(guest.conn, { t: 'room:ready', ready: true });
    host.inbox.length = 0;
    mgr.handleMessage(host.conn, { t: 'room:start' });
    expect(host.inbox.some((m) => m.t === 'room:error' && m.code === 'NOT_ENOUGH_PLAYERS')).toBe(true);

    // Move guest to Red -> match starts cleanly
    mgr.handleMessage(guest.conn, { t: 'room:team', team: 1 });
    mgr.handleMessage(host.conn, { t: 'room:start' });
    expect(host.inbox.some((m) => m.t === 'match:start')).toBe(true);

    // Guest leaves mid-match -> ghost removed, room still alive for host
    mgr.handleMessage(guest.conn, { t: 'room:leave' });
    expect(mgr.stats.rooms).toBe(1);
    const roomStateAfterLeave = host.inbox.filter((m) => m.t === 'room:state').pop();
    expect(roomStateAfterLeave?.t === 'room:state' && roomStateAfterLeave.room.players).toHaveLength(1);
  });

  it('returns room to lobby after matchend and stays well under 16ms tick budget with 4 active rooms', () => {
    let nowMs = 90_000;
    let seed = 0.17;
    const rand = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };
    const mgr = new RoomManager({ now: () => nowMs, rand });

    // 1. Deterministic matchend -> lobby return via 1v1 host/guest match
    const soloHost = createTestClient(mgr);
    const soloGuest = createTestClient(mgr);
    mgr.handleMessage(soloHost.conn, {
      t: 'room:create',
      profile: { name: 'H', colorIndex: 0 },
      settings: { map: 0, botCount: 0, wins: 1 },
    });
    const code = (soloHost.inbox.find((m) => m.t === 'room:state') as Extract<ServerMessage, { t: 'room:state' }>).room.code;
    mgr.handleMessage(soloGuest.conn, {
      t: 'room:join',
      code,
      profile: { name: 'G', colorIndex: 1 },
    });
    mgr.handleMessage(soloGuest.conn, { t: 'room:ready', ready: true });
    mgr.handleMessage(soloHost.conn, { t: 'room:start' });

    // Advance past 2.0s countdown into playing phase
    for (let i = 0; i < 140; i++) {
      nowMs += 17;
      mgr.tick(1 / 60);
    }
    // Guest leaves mid-match -> round ends for host -> advance past 2.5s roundend delay -> matchend -> lobby
    mgr.handleMessage(soloGuest.conn, { t: 'room:leave' });
    for (let i = 0; i < 180; i++) {
      nowMs += 17;
      mgr.tick(1 / 60);
    }
    const finalState = soloHost.inbox.filter((m) => m.t === 'room:state').pop();
    expect(finalState?.t === 'room:state' && finalState.room.status).toBe('lobby');

    // 2. Measure 4 concurrent active rooms across 240 ticks (4s simulated time)
    for (let i = 0; i < 4; i++) {
      const c = createTestClient(mgr);
      mgr.handleMessage(c.conn, {
        t: 'room:create',
        profile: { name: `Load${i}`, colorIndex: i % 6 },
        settings: { map: i % 4, botCount: 3, botLevel: 'normal', wins: 3 },
      });
      mgr.handleMessage(c.conn, { t: 'room:start' });
    }
    for (let i = 0; i < 240; i++) {
      nowMs += 17;
      mgr.tick(1 / 60);
    }

    expect(mgr.stats.activeMatches).toBe(4);
    expect(mgr.stats.ticks).toBeGreaterThan(200);
    expect(mgr.stats.stepAvgMs).toBeLessThan(16);
    expect(mgr.stats.stepP95Ms).toBeLessThan(16);
  });

  it('buckets quick match by wins, teamMode, and map and respects selected arena & team', () => {
    let nowMs = 100_000;
    const mgr = new RoomManager({ now: () => nowMs, rand: () => 0.1 });
    const ffa = createTestClient(mgr);
    const blue1 = createTestClient(mgr);
    const red1 = createTestClient(mgr);

    mgr.handleMessage(ffa.conn, {
      t: 'queue:join',
      profile: { name: 'SoloFFA', colorIndex: 0 },
      wins: 3,
      map: 2,
      teamMode: false,
    });
    mgr.handleMessage(blue1.conn, {
      t: 'queue:join',
      profile: { name: 'BlueOne', colorIndex: 1, team: 0 },
      wins: 3,
      map: 2,
      teamMode: true,
    });

    // FFA and Team buckets are isolated
    expect(ffa.inbox.filter((m) => m.t === 'queue:status').pop()).toMatchObject({ waiting: 1 });
    expect(blue1.inbox.filter((m) => m.t === 'queue:status').pop()).toMatchObject({ waiting: 1 });

    mgr.handleMessage(red1.conn, {
      t: 'queue:join',
      profile: { name: 'RedOne', colorIndex: 2, team: 1 },
      wins: 3,
      map: 2,
      teamMode: true,
    });

    nowMs += 10_000;
    mgr.tick(1 / 60);

    const start = blue1.inbox.find((m) => m.t === 'match:start');
    expect(start?.t).toBe('match:start');
    if (start?.t === 'match:start') {
      expect(start.settings.map).toBe(2);
      expect(start.settings.teamMode).toBe(true);
      expect(start.roster.find((r) => r.name === 'BlueOne')?.team).toBe(0);
      expect(start.roster.find((r) => r.name === 'RedOne')?.team).toBe(1);
    }
    // FFA player is still waiting in separate bucket
    expect(ffa.inbox.some((m) => m.t === 'match:start')).toBe(false);
  });
});

