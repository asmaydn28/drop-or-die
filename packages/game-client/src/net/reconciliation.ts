import { clamp, lerp } from '@drop-or-die/game-core';
import type { InputState, SnapshotPlayer } from '@drop-or-die/shared';

export interface PendingInput {
  seq: number;
  input: InputState;
  dt: number;
}

export interface ReconcileStepResult {
  corrX: number;
  corrY: number;
  snapped: boolean;
  replayed: number;
}

/**
 * Tracks unacknowledged local inputs for client-side prediction & server reconciliation.
 * Smooths small reconciliation mismatches via decaying visual offsets; snaps large teleports.
 */
export class PredictionBuffer {
  private readonly maxPending: number;
  private readonly snapDistance: number;
  private readonly pending: PendingInput[] = [];
  private nextSeq = 1;

  corrX = 0;
  corrY = 0;

  constructor(maxPending = 60, snapDistance = 96) {
    this.maxPending = maxPending;
    this.snapDistance = snapDistance;
  }

  record(input: InputState, dt: number): number {
    const seq = this.nextSeq++;
    this.pending.push({ seq, input: { ...input }, dt });
    if (this.pending.length > this.maxPending) {
      this.pending.shift();
    }
    return seq;
  }

  ack(lastAckSeq: number): PendingInput[] {
    if (lastAckSeq > 0) {
      let dropCount = 0;
      while (dropCount < this.pending.length && this.pending[dropCount]!.seq <= lastAckSeq) {
        dropCount += 1;
      }
      if (dropCount > 0) {
        this.pending.splice(0, dropCount);
      }
    }
    return this.pending;
  }

  applyCorrection(prevX: number, prevY: number, newX: number, newY: number): ReconcileStepResult {
    const dx = prevX - newX;
    const dy = prevY - newY;
    const dist = Math.hypot(dx, dy);

    if (dist > this.snapDistance) {
      this.corrX = 0;
      this.corrY = 0;
      return { corrX: 0, corrY: 0, snapped: true, replayed: this.pending.length };
    }

    if (dist > 0.75) {
      this.corrX = clamp(this.corrX + dx, -this.snapDistance, this.snapDistance);
      this.corrY = clamp(this.corrY + dy, -this.snapDistance, this.snapDistance);
    }

    return { corrX: this.corrX, corrY: this.corrY, snapped: false, replayed: this.pending.length };
  }

  decay(dt: number): void {
    const k = 1 - Math.pow(0.0008, dt);
    this.corrX = lerp(this.corrX, 0, k);
    this.corrY = lerp(this.corrY, 0, k);
    if (Math.abs(this.corrX) < 0.2) this.corrX = 0;
    if (Math.abs(this.corrY) < 0.2) this.corrY = 0;
  }

  clear(): void {
    this.pending.length = 0;
    this.corrX = 0;
    this.corrY = 0;
  }

  getPendingCount(): number {
    return this.pending.length;
  }
}

interface RemoteSample {
  timeMs: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  aim: number;
}

export interface InterpolatedPose {
  x: number;
  y: number;
  aim: number;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/**
 * Buffers timestamped remote player snapshots and renders them slightly in the past
 * (adaptive delay based on measured snapshot interval + jitter) for jitter-free movement
 * across mobile networks targeting ~100ms delay at 30 Hz.
 */
export class RemoteInterpolator {
  private readonly buffers = new Map<string, RemoteSample[]>();
  private readonly maxSamples = 16;
  private lastArrivalMs = -1;
  private avgIntervalMs = 33.3; // 30 Hz server default
  private jitterMs = 8;

  recordArrival(timeMs: number): void {
    if (this.lastArrivalMs >= 0 && timeMs > this.lastArrivalMs) {
      const dt = timeMs - this.lastArrivalMs;
      // Ignore long pauses / tab switches when tracking network cadence
      if (dt >= 8 && dt <= 220) {
        const diff = Math.abs(dt - this.avgIntervalMs);
        this.avgIntervalMs = this.avgIntervalMs * 0.85 + dt * 0.15;
        this.jitterMs = this.jitterMs * 0.8 + diff * 0.2;
      }
    }
    if (timeMs > this.lastArrivalMs) {
      this.lastArrivalMs = timeMs;
    }
  }

  getAdaptiveDelayMs(): number {
    // Target ~100ms at 30 Hz + 20ms jitter; tighter (~72ms) on clean connections
    const raw = this.avgIntervalMs * 1.8 + Math.max(12, this.jitterMs * 1.8);
    return Math.round(clamp(raw, 65, 160));
  }

  getStats(): { avgIntervalMs: number; jitterMs: number; delayMs: number } {
    return {
      avgIntervalMs: this.avgIntervalMs,
      jitterMs: this.jitterMs,
      delayMs: this.getAdaptiveDelayMs(),
    };
  }

  push(player: SnapshotPlayer, timeMs: number): void {
    this.recordArrival(timeMs);
    let list = this.buffers.get(player.i);
    if (!list) {
      list = [];
      this.buffers.set(player.i, list);
    }
    const last = list[list.length - 1];
    if (last && timeMs <= last.timeMs) {
      last.x = player.x;
      last.y = player.y;
      last.vx = player.vx;
      last.vy = player.vy;
      last.aim = player.a;
      return;
    }
    list.push({
      timeMs,
      x: player.x,
      y: player.y,
      vx: player.vx,
      vy: player.vy,
      aim: player.a,
    });
    if (list.length > this.maxSamples) {
      list.shift();
    }
  }

  sample(id: string, renderNowMs: number, delayMs?: number): InterpolatedPose | null {
    const list = this.buffers.get(id);
    if (!list || list.length === 0) return null;
    if (list.length === 1) {
      const only = list[0]!;
      return { x: only.x, y: only.y, aim: only.aim };
    }

    const effectiveDelay = delayMs !== undefined ? delayMs : this.getAdaptiveDelayMs();
    const targetTime = renderNowMs - clamp(effectiveDelay, 50, 220);

    // Older than oldest sample
    if (targetTime <= list[0]!.timeMs) {
      const first = list[0]!;
      return { x: first.x, y: first.y, aim: first.aim };
    }

    // Newer than newest sample: gentle velocity extrapolation (capped at 80ms)
    const newest = list[list.length - 1]!;
    if (targetTime >= newest.timeMs) {
      const extraSec = clamp((targetTime - newest.timeMs) / 1000, 0, 0.08);
      return {
        x: newest.x + newest.vx * extraSec,
        y: newest.y + newest.vy * extraSec,
        aim: newest.aim,
      };
    }

    for (let i = list.length - 2; i >= 0; i--) {
      const a = list[i]!;
      const b = list[i + 1]!;
      if (targetTime >= a.timeMs && targetTime <= b.timeMs) {
        const span = Math.max(1, b.timeMs - a.timeMs);
        const t = clamp((targetTime - a.timeMs) / span, 0, 1);
        // Snap if player respawned / teleported across the map
        if (Math.hypot(b.x - a.x, b.y - a.y) > 220) {
          return { x: b.x, y: b.y, aim: b.aim };
        }
        return {
          x: lerp(a.x, b.x, t),
          y: lerp(a.y, b.y, t),
          aim: lerpAngle(a.aim, b.aim, t),
        };
      }
    }

    return { x: newest.x, y: newest.y, aim: newest.aim };
  }

  remove(id: string): void {
    this.buffers.delete(id);
  }

  prune(activeIds: ReadonlySet<string>): string[] {
    const removed: string[] = [];
    for (const id of this.buffers.keys()) {
      if (!activeIds.has(id)) {
        this.buffers.delete(id);
        removed.push(id);
      }
    }
    return removed;
  }

  clear(): void {
    this.buffers.clear();
    this.lastArrivalMs = -1;
    this.avgIntervalMs = 33.3;
    this.jitterMs = 8;
  }
}

export interface PrunePlayersTarget {
  players: readonly { id: string }[];
  removePlayer(id: string): boolean;
}

/**
 * Removes players absent from the latest authoritative snapshot from match state,
 * interpolation buffers, and optional fighter rig map.
 */
export function pruneDisconnectedPlayers(
  match: PrunePlayersTarget,
  interpolator: RemoteInterpolator,
  presentIds: ReadonlySet<string>,
  localId: string,
  onRemove?: (id: string) => void,
): string[] {
  const removed: string[] = [];
  const staleIds: string[] = [];
  for (const p of match.players) {
    if (!presentIds.has(p.id) && p.id !== localId) {
      staleIds.push(p.id);
    }
  }
  for (const id of staleIds) {
    if (match.removePlayer(id)) {
      removed.push(id);
    }
    interpolator.remove(id);
    onRemove?.(id);
  }
  interpolator.prune(presentIds);
  return removed;
}

