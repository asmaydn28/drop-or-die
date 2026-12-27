import type { WeaponKey } from '@drop-or-die/game-core';
import type { MatchPhase, TeamId } from '@drop-or-die/shared';

export { PerfMonitor, type FxQualityMode, type PerfMetrics } from './perf-monitor';
export { SlotPool } from './pool';
export {
  SoundEngine,
  getSharedSoundEngine,
  unlockSharedAudio,
  type SoundName,
} from './sound';
export {
  type MessageListener,
  type StatusListener,
  type Transport,
  type TransportStatus,
} from './net/transport';
export { WebSocketTransport, type WebSocketTransportOptions } from './net/ws-transport';
export {
  PredictionBuffer,
  RemoteInterpolator,
  pruneDisconnectedPlayers,
  type InterpolatedPose,
  type PendingInput,
  type PrunePlayersTarget,
  type ReconcileStepResult,
} from './net/reconciliation';
export {
  DEFAULT_CONTROL_SETTINGS,
  DOUBLE_TAP_ROLL_MS,
  DROP_DOWN_THRESHOLD,
  DROP_MAX_X,
  FLICK_ROLL_SPEED,
  JUMP_REARM_THRESHOLD,
  JUMP_UP_THRESHOLD,
  computeTouchInput,
  createTouchInputSource,
  detectTouchDevice,
  getActionButtonSizePx,
  getStickRadiusPx,
  resetTouchInputSource,
  sanitizeControlOffsets,
  sanitizeControlSettings,
  triggerHaptic,
  updateMoveStickState,
  type ComputedTouchInput,
  type ControlElementKey,
  type ControlLayoutOffsets,
  type ControlOffset,
  type ControlSettings,
  type ControlSize,
  type HapticKind,
  type TouchInputSource,
  type TouchMode,
} from './controls';
export {
  clearTouchSourceEdges,
  resolveLocalInput,
  type LocalInputContext,
  type LocalInputEdges,
  type ResolvedLocalInput,
} from './arena/input';
export {
  MOBILE_CAMERA_MIN_ZOOM,
  computeArenaCameraTarget,
  type ArenaCameraInput,
  type ArenaCameraTarget,
} from './arena/camera';
export {
  computeAttackerAngle,
  computeLowHpPulse,
  darkenColor,
  drawDirectionalHitIndicator,
  drawLowHpEdgeVignette,
  drawOffscreenEnemyArrows,
  drawRocketLockWarning,
  hexToNum,
  lightenColor,
} from './arena/fx';
export { buildHudSnapshot, type BuildHudSnapshotInput } from './arena/hud';
export {
  applyAuthoritativeSnapshot,
  extrapolateProjectiles,
  mapSnapshotBullet,
  type ApplySnapshotParams,
} from './arena/net';

export interface HudPlayerSummary {
  id: string;
  name: string;
  color: string;
  hp: number;
  alive: boolean;
  score: number;
  kills: number;
  deaths: number;
  dmg: number;
  weapon: WeaponKey | null;
  ammo: number;
  maxAmmo: number;
  bot: boolean;
  team?: TeamId;
}

export interface KillFeedEntry {
  id: number;
  killerName: string | null;
  killerColor: string;
  victimName: string;
  victimColor: string;
  kind: string;
  ttl: number;
}

export interface HudSnapshot {
  phase: MatchPhase;
  phaseT: number;
  round: number;
  wins: number;
  roundTime: number;
  sudden: boolean;
  winnerName: string | null;
  matchWinnerName: string | null;
  mapName: string;
  localId: string;
  me: HudPlayerSummary | null;
  players: HudPlayerSummary[];
  fps: number;
  frameMs?: number;
  resolutionScale?: number;
  lowFx?: boolean;
  activeParticles?: number;
  paused: boolean;
  nearPickupLabel: string | null;
  banner?: string | null;
  killFeed?: KillFeedEntry[];
  online?: boolean;
  roomCode?: string;
  pingMs?: number;
  teamMode?: boolean;
  winnerTeam?: TeamId | null;
  matchWinnerTeam?: TeamId | null;
}
