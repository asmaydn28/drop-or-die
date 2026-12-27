import {
  AIM_Y,
  ROCKET_GRAVITY,
  ROCKET_TURN_RATE,
  WKEYS,
  clamp,
  type BulletState,
  type Match,
  type PlayerState,
} from '@drop-or-die/game-core';
import {
  applyDeltaSnapshot,
  type MatchSnapshot,
  type NetSnapshotMessage,
  type SnapshotBullet,
} from '@drop-or-die/shared';
import {
  pruneDisconnectedPlayers,
  type PredictionBuffer,
  type RemoteInterpolator,
} from '../net/reconciliation';

export function mapSnapshotBullet(b: SnapshotBullet): BulletState {
  return {
    x: b[0],
    y: b[1],
    vx: b[2],
    vy: b[3],
    dmg: 0,
    own: '',
    life: 1,
    type: b[4] === 1 ? 'rocket' : 'bullet',
    c: b[6] || '#ffb020',
    ci: b[5],
    targetId: b[7] ?? null,
    lockBroken: false,
  };
}

/**
 * Smoothly extrapolates projectiles between 30 Hz authoritative server snapshots.
 * Locked rockets turn smoothly toward their server-assigned target at `ROCKET_TURN_RATE`
 * with zero gravity (matching `Match.stepBullets`) so online rockets never jitter or snap.
 */
export function extrapolateProjectiles(
  bullets: BulletState[],
  getPlayer: (id: string) => PlayerState | undefined,
  dt: number,
): void {
  if (dt <= 0) return;
  for (const b of bullets) {
    if (b.type === 'rocket' && b.targetId && !b.lockBroken) {
      const tg = getPlayer(b.targetId);
      const curSpd = Math.hypot(b.vx, b.vy);
      if (!tg || !tg.alive || tg.rollT > 0 || curSpd <= 1) {
        b.targetId = null;
        b.lockBroken = true;
      } else {
        const dx = tg.x - b.x;
        const dy = tg.y - AIM_Y - b.y;
        if (dx * b.vx + dy * b.vy <= 0) {
          b.targetId = null;
          b.lockBroken = true;
        } else {
          const curAng = Math.atan2(b.vy, b.vx);
          const desired = Math.atan2(dy, dx);
          let diff = desired - curAng;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const maxTurn = ROCKET_TURN_RATE * dt;
          const nextAng = curAng + clamp(diff, -maxTurn, maxTurn);
          b.vx = Math.cos(nextAng) * curSpd;
          b.vy = Math.sin(nextAng) * curSpd;
        }
      }
    }

    b.x += b.vx * dt;
    b.y += b.vy * dt;
    // Gravity disabled while locked onto a target (matches server)
    if (b.type === 'rocket' && !b.targetId) {
      b.vy += (b.gravity ?? ROCKET_GRAVITY) * dt;
    }
  }
}

export interface ApplySnapshotParams {
  match: Match;
  localId: string;
  lastNetSnap: MatchSnapshot | null;
  msg: NetSnapshotMessage;
  isInitial: boolean;
  nowMs: number;
  predictor: PredictionBuffer;
  interpolator: RemoteInterpolator;
  onPlayerRemoved?: (id: string) => void;
}

/**
 * Reconstructs the authoritative snapshot, reconciles the local player's predicted state,
 * pushes remote player samples into the adaptive interpolator, and syncs bullets/pickups/barrels.
 */
export function applyAuthoritativeSnapshot(params: ApplySnapshotParams): MatchSnapshot | null {
  const {
    match,
    localId,
    lastNetSnap,
    msg,
    isInitial,
    nowMs,
    predictor,
    interpolator,
    onPlayerRemoved,
  } = params;

  const reconstructed = applyDeltaSnapshot(lastNetSnap, msg);
  if (!reconstructed) return null;

  const prevPhase = match.phase;
  match.phase = reconstructed.ph;
  match.phaseT = reconstructed.pt;
  match.roundTime = reconstructed.rt;
  match.round = reconstructed.rn;
  match.sudden = reconstructed.sd === 1;
  match.winner = reconstructed.wn;
  match.matchWinner = reconstructed.mw;

  const ackSeq = msg.ack[localId] ?? 0;

  // Record arrival once per snapshot batch for accurate jitter & interval estimation
  interpolator.recordArrival(nowMs);

  const presentIds = new Set(reconstructed.p.map((sp) => sp.i));
  pruneDisconnectedPlayers(match, interpolator, presentIds, localId, onPlayerRemoved);

  for (const sp of reconstructed.p) {
    const p = match.byId(sp.i);
    if (!p) continue;

    if (sp.i === localId && !isInitial && match.phase === 'playing') {
      const predX = p.x;
      const predY = p.y;

      p.x = sp.x;
      p.y = sp.y;
      p.vx = sp.vx;
      p.vy = sp.vy;
      p.hp = sp.hp;
      p.alive = sp.al === 1;
      p.facing = sp.f;
      p.aim = sp.a;
      p.weapon = sp.w >= 0 && sp.w < WKEYS.length ? (WKEYS[sp.w] ?? null) : null;
      p.ammo = sp.am;
      p.rollT = sp.rl;
      p.hurtT = sp.hu;
      p.punchT = sp.pu;
      p.onGround = sp.og === 1;
      p.kills = sp.k;
      p.deaths = sp.d;
      p.score = sp.sc;
      p.dmg = sp.dm;

      if (p.alive) {
        const pending = predictor.ack(ackSeq);
        for (let i = 0; i < pending.length; i++) {
          const item = pending[i]!;
          match.control(p, item.input, item.dt);
          match.physics(p, item.dt);
        }
        if (prevPhase === 'playing') {
          predictor.applyCorrection(predX, predY, p.x, p.y);
        }
      } else {
        predictor.clear();
      }
    } else {
      p.x = sp.x;
      p.y = sp.y;
      p.vx = sp.vx;
      p.vy = sp.vy;
      p.hp = sp.hp;
      p.alive = sp.al === 1;
      p.facing = sp.f;
      p.aim = sp.a;
      p.weapon = sp.w >= 0 && sp.w < WKEYS.length ? (WKEYS[sp.w] ?? null) : null;
      p.ammo = sp.am;
      p.rollT = sp.rl;
      p.hurtT = sp.hu;
      p.punchT = sp.pu;
      p.onGround = sp.og === 1;
      p.kills = sp.k;
      p.deaths = sp.d;
      p.score = sp.sc;
      p.dmg = sp.dm;
      if (sp.i !== localId) {
        interpolator.push(sp, nowMs);
      }
    }
  }

  match.bullets = reconstructed.b.map(mapSnapshotBullet);

  if (reconstructed.k) {
    const prevBob = new Map<number, number>();
    for (const old of match.pickups) prevBob.set(old.id, old.bob);
    match.pickups = reconstructed.k.map((k) => ({
      id: k.i,
      x: k.x,
      y: k.y,
      vx: 0,
      vy: 0,
      kind: k.kd === 1 ? 'health' : 'weapon',
      w: k.w >= 0 && k.w < WKEYS.length ? (WKEYS[k.w] ?? 'pistol') : 'pistol',
      ammo: k.am,
      life: 30,
      bob: prevBob.get(k.i) ?? 0,
    }));
  }

  if (reconstructed.r) {
    match.barrels = reconstructed.r.map((br) => ({
      id: br[0],
      hp: br[1],
      alive: br[2] === 1,
      x: br[3] ?? match.barrels[br[0]]?.x ?? 0,
      y: br[4] ?? match.barrels[br[0]]?.y ?? 0,
      fuse: br[2] === 1 ? 0 : -1,
      src: null,
    }));
  }

  return reconstructed;
}
