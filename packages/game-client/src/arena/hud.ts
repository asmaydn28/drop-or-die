import { WEAPONS, type Match } from '@drop-or-die/game-core';
import { TEAMS, parseTeamWinnerKey } from '@drop-or-die/shared';
import type { HudPlayerSummary, HudSnapshot, KillFeedEntry } from '../index';
import type { PerfMonitor } from '../perf-monitor';

export interface BuildHudSnapshotInput {
  match: Match;
  localId: string;
  perf: PerfMonitor;
  activeParticles: number;
  paused: boolean;
  banner: string | null;
  killFeed: readonly KillFeedEntry[];
  online: boolean;
  roomCode?: string;
  pingMs?: number;
}

export function buildHudSnapshot(input: BuildHudSnapshotInput): HudSnapshot {
  const {
    match,
    localId,
    perf,
    activeParticles,
    paused,
    banner,
    killFeed,
    online,
    roomCode,
    pingMs,
  } = input;

  const players: HudPlayerSummary[] = match.players.map((p) => ({
    id: p.id,
    name: p.name,
    color: p.color,
    hp: Math.max(0, Math.round(p.hp)),
    alive: p.alive,
    score: p.score,
    kills: p.kills,
    deaths: p.deaths,
    dmg: Math.round(p.dmg),
    weapon: p.weapon,
    ammo: p.ammo,
    maxAmmo: p.weapon ? WEAPONS[p.weapon].ammo : 0,
    bot: p.bot,
    ...(p.team === 0 || p.team === 1 ? { team: p.team } : {}),
  }));

  const me = players.find((p) => p.id === localId) ?? null;
  const rawMe = match.byId(localId);
  let nearPickupLabel: string | null = null;
  if (rawMe && rawMe.alive) {
    for (const k of match.pickups) {
      if (k.kind === 'weapon' && k.ammo <= 0) continue;
      if (Math.hypot(k.x - rawMe.x, k.y - (rawMe.y - 26)) < 58) {
        nearPickupLabel = k.kind === 'health' ? 'CAN +38' : WEAPONS[k.w].n;
        break;
      }
    }
  }

  const winnerTeam = parseTeamWinnerKey(match.winner);
  const matchWinnerTeam = parseTeamWinnerKey(match.matchWinner);
  const winnerPlayer =
    match.winner && winnerTeam === null ? match.byId(match.winner) : undefined;
  const matchWinnerPlayer =
    match.matchWinner && matchWinnerTeam === null ? match.byId(match.matchWinner) : undefined;

  return {
    phase: match.phase,
    phaseT: match.phaseT,
    round: match.round,
    wins: match.settings.wins,
    roundTime: match.roundTime,
    sudden: match.sudden,
    winnerName:
      winnerTeam !== null ? `${TEAMS[winnerTeam].name} TAKIM` : (winnerPlayer?.name ?? null),
    matchWinnerName:
      matchWinnerTeam !== null
        ? `${TEAMS[matchWinnerTeam].name} TAKIM`
        : (matchWinnerPlayer?.name ?? null),
    mapName: match.map.name,
    localId,
    me,
    players,
    fps: perf.fps,
    frameMs: perf.frameMs,
    resolutionScale: perf.resolutionScale,
    lowFx: perf.lowFx,
    activeParticles,
    paused,
    nearPickupLabel,
    banner,
    killFeed: [...killFeed],
    online,
    roomCode,
    pingMs,
    teamMode: Boolean(match.settings.teamMode),
    winnerTeam,
    matchWinnerTeam,
  };
}
