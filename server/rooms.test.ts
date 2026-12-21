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
      profile: { name: 'Host', colorIndex: 0, costume: 'crown' },
      settings: { map: 3, mode: 'gungame', botCount: 0, wins: 2 },
    });

    const createdState = host.inbox.find((m) => m.t === 'room:state');
    expect(createdState?.t).toBe('room:state');
    const code = createdState?.t === 'room:state' ? createdState.room.code : '';
    expect(code).toHaveLength(5);

    mgr.handleMessage(guest.conn, {
      t: 'room:join',
      code,
      profile: { name: 'Guest', colorIndex: 2, costume: 'ninja' },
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
      profile: { name: 'A', colorIndex: 0, costume: 'soldier' },
      settings: { botCount: 0 },
    });
    const code = host.inbox.find((m) => m.t === 'room:state' && m.room.code)?.t === 'room:state'
      ? (host.inbox.find((m) => m.t === 'room:state') as Extract<ServerMessage, { t: 'room:state' }>).room.code
      : '';

    mgr.handleMessage(guest.conn, {
      t: 'room:join',
      code,
      profile: { name: 'B', colorIndex: 1, costume: 'robot' },
    });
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
});
