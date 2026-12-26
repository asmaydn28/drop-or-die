import { describe, expect, it } from 'vitest';
import {
  ClientMessageSchema,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  applyDeltaSnapshot,
  computeDeltaSnapshot,
  generateRoomCode,
  normalizeRoomCode,
  type MatchSnapshot,
} from '@drop-or-die/shared';

function sampleSnapshot(overrides?: Partial<MatchSnapshot>): MatchSnapshot {
  return {
    t: 's',
    v: 1,
    ph: 'playing',
    pt: 0,
    rt: 85.2,
    rn: 1,
    sd: 0,
    wn: null,
    mw: null,
    hi: null,
    p: [
      {
        i: 'u1',
        x: 300,
        y: 820,
        vx: 0,
        vy: 0,
        hp: 100,
        a: 0,
        f: 1,
        al: 1,
        w: 0,
        am: 16,
        rl: 0,
        hu: 0,
        pu: 0,
        og: 1,
        k: 0,
        d: 0,
        sc: 0,
        dm: 0,
      },
      {
        i: 'u2',
        x: 900,
        y: 820,
        vx: 0,
        vy: 0,
        hp: 100,
        a: Math.PI,
        f: -1,
        al: 1,
        w: -1,
        am: 0,
        rl: 0,
        hu: 0,
        pu: 0,
        og: 1,
        k: 0,
        d: 0,
        sc: 0,
        dm: 0,
      },
    ],
    b: [],
    k: [{ i: 1, x: 500, y: 800, kd: 0, w: 2, am: 9 }],
    r: [[0, 34, 1, 640, 820]],
    ...overrides,
  };
}

describe('shared multiplayer protocol & delta snapshots', () => {
  it('generates and normalizes unambiguous room codes', () => {
    const code = generateRoomCode();
    expect(code).toHaveLength(ROOM_CODE_LENGTH);
    for (const ch of code) {
      expect(ROOM_CODE_ALPHABET.includes(ch)).toBe(true);
    }
    expect(normalizeRoomCode(' ab-3c!d ')).toBe('AB3CD');
  });

  it('validates client messages and rejects malformed payloads', () => {
    const ok = ClientMessageSchema.safeParse({
      t: 'room:create',
      profile: { name: 'Ali', colorIndex: 2 },
      settings: { map: 3 },
    });
    expect(ok.success).toBe(true);

    const queueJoin = ClientMessageSchema.safeParse({
      t: 'queue:join',
      profile: { name: 'Ali', colorIndex: 1, team: 1 },
      wins: 10,
      map: 2,
      teamMode: true,
    });
    expect(queueJoin.success).toBe(true);
    expect(
      ClientMessageSchema.safeParse({
        t: 'queue:join',
        profile: { name: 'Ali', colorIndex: 1 },
        map: -1,
      }).success,
    ).toBe(true);
    expect(
      ClientMessageSchema.safeParse({
        t: 'queue:join',
        profile: { name: 'Ali', colorIndex: 1 },
        map: 9,
      }).success,
    ).toBe(false);
    expect(ClientMessageSchema.safeParse({ t: 'queue:leave' }).success).toBe(true);

    const badRoom = ClientMessageSchema.safeParse({
      t: 'room:join',
      code: '??',
      profile: { name: 'Ali', colorIndex: 0 },
    });
    expect(badRoom.success).toBe(false);

    const badInput = ClientMessageSchema.safeParse({
      t: 'input',
      seq: -5,
      input: {},
    });
    expect(badInput.success).toBe(false);
  });

  it('computes compact delta snapshots and reconstructs identical state', () => {
    const base = sampleSnapshot();
    const fullMsg = computeDeltaSnapshot(base, null, 1, 1, { u1: 1 }, 1000, [], true);
    expect(fullMsg.full).toBe(true);
    expect(fullMsg.p).toHaveLength(2);

    const clientAfterFull = applyDeltaSnapshot(null, fullMsg);
    expect(clientAfterFull?.p).toEqual(base.p);

    // Next frame: only u1 moved slightly
    const next = sampleSnapshot({
      rt: 85.1,
      p: [
        { ...base.p[0]!, x: 312, vx: 180 },
        { ...base.p[1]! },
      ],
      k: undefined,
      r: undefined,
    });

    const deltaMsg = computeDeltaSnapshot(next, base, 2, 1, { u1: 2 }, 1050, [], false);
    expect(deltaMsg.full).toBe(false);
    expect(deltaMsg.p).toBeUndefined();
    expect(deltaMsg.dp).toEqual([{ i: 'u1', x: 312, vx: 180 }]);
    expect(JSON.stringify(deltaMsg).length).toBeLessThan(JSON.stringify(fullMsg).length);

    const reconstructed = applyDeltaSnapshot(clientAfterFull, deltaMsg);
    expect(reconstructed?.p[0]).toEqual(next.p[0]);
    expect(reconstructed?.p[1]).toEqual(next.p[1]);
    // Unchanged pickups/barrels are preserved across delta frames
    expect(reconstructed?.k).toEqual(base.k);
    expect(reconstructed?.r).toEqual(base.r);
  });

  it('returns null when applying a delta without a base full snapshot', () => {
    const base = sampleSnapshot();
    const deltaMsg = computeDeltaSnapshot(base, base, 2, 1, {}, 1050, [], false);
    expect(deltaMsg.full).toBe(false);
    expect(applyDeltaSnapshot(null, deltaMsg)).toBeNull();
  });
});
