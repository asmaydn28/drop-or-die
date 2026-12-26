'use client';

import { useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Crown,
  Play,
  Plus,
  LogIn,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { TransportStatus } from '@drop-or-die/game-client';
import { MAPS } from '@drop-or-die/game-core';
import {
  ALLOWED_WINS,
  TEAMS,
  normalizeRoomCode,
  type BotLevel,
  type MatchSettings,
  type RoomStatePayload,
  type TeamId,
} from '@drop-or-die/shared';
import { ArenaThumbnail } from '@/components/arena-preview';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { TranslationDict } from '@/i18n/tr';

interface OnlineLobbyProps {
  t: TranslationDict;
  connStatus: TransportStatus;
  pingMs: number;
  clientId: string | null;
  room: RoomStatePayload | null;
  errorMsg: string | null;
  initialCode: string;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onToggleReady: (ready: boolean) => void;
  onSelectTeam: (team: TeamId) => void;
  onUpdateSettings: (patch: Partial<MatchSettings>) => void;
  onStartMatch: () => void;
  onBackMenu: () => void;
}

export function OnlineLobby({
  t,
  connStatus,
  pingMs,
  clientId,
  room,
  errorMsg,
  initialCode,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onToggleReady,
  onSelectTeam,
  onUpdateSettings,
  onStartMatch,
  onBackMenu,
}: OnlineLobbyProps) {
  const [joinCode, setJoinCode] = useState(initialCode);
  const [copied, setCopied] = useState(false);

  const isTeamMode = Boolean(room?.settings.teamMode);
  const blueHumans = room?.players.filter((p) => (p.team ?? 0) === 0).length ?? 0;
  const redHumans = room?.players.filter((p) => p.team === 1).length ?? 0;
  let blueTotal = blueHumans;
  let redTotal = redHumans;
  if (room && isTeamMode) {
    const botSlots = Math.max(0, Math.min(room.settings.botCount, 6 - room.players.length));
    for (let i = 0; i < botSlots; i++) {
      if (blueTotal <= redTotal) blueTotal += 1;
      else redTotal += 1;
    }
  }

  const isHost = Boolean(room && clientId && room.hostId === clientId);
  const me = room?.players.find((p) => p.id === clientId) ?? null;

  const statusText =
    connStatus === 'connected'
      ? `${t.connConnected}${pingMs > 0 ? ` · ${pingMs} ms` : ''}`
      : connStatus === 'waking'
        ? t.connWaking
        : connStatus === 'reconnecting'
          ? t.connReconnecting
          : connStatus === 'closed'
            ? t.connClosed
            : t.connConnecting;

  const statusColor =
    connStatus === 'connected'
      ? 'text-[var(--acid)] border-[var(--acid)]/40'
      : connStatus === 'closed'
        ? 'text-[var(--flame)] border-[var(--flame)]/40'
        : 'text-[var(--amber)] border-[var(--amber)]/40';

  const handleCopy = async () => {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(room.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <main className="relative z-10 flex min-h-dvh w-full flex-col justify-center px-4 pb-6 pt-[calc(max(0.75rem,env(safe-area-inset-top))+4rem)]">
      <div className="mx-auto w-full max-w-3xl space-y-4">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Button
              variant="secondary"
              size="sm"
              className="min-h-[44px] min-w-[44px] bg-[#0a0f18]/80 backdrop-blur-md"
              onClick={() => {
                if (room) onLeaveRoom();
                onBackMenu();
              }}
              title={t.backHome}
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div>
              <h1 className="font-display text-2xl font-bold tracking-wider text-[var(--cyan)] drop-shadow sm:text-3xl">
                {t.onlineTitle}
              </h1>
            </div>
          </div>

          <div
            className={`flex items-center gap-1.5 rounded-xl border bg-[#0a0f18]/80 px-3 py-1.5 font-display text-xs font-bold backdrop-blur-md ${statusColor}`}
          >
            {connStatus === 'connected' ? (
              <Wifi className="h-3.5 w-3.5" />
            ) : (
              <WifiOff className="h-3.5 w-3.5" />
            )}
            <span className="whitespace-nowrap">{statusText}</span>
          </div>
        </header>

        {connStatus === 'waking' && (
          <div
            role="status"
            className="rounded-lg border border-[var(--amber)]/50 bg-[var(--amber)]/12 px-4 py-2.5 text-xs text-[var(--amber)]"
          >
            <strong className="font-display tracking-wider">{t.connWaking}</strong>{' '}
            <span className="text-white/85">{t.connWakingHint}</span>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-lg border border-[var(--flame)]/60 bg-[var(--flame)]/15 px-4 py-2.5 text-sm text-white">
            {errorMsg}
          </div>
        )}

        {!room ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Card className="flex flex-col justify-between gap-4 border-white/15 bg-[#0a0f18]/80 p-5 backdrop-blur-md">
              <div className="space-y-1.5">
                <h2 className="font-display text-lg font-bold tracking-wide text-[var(--amber)]">
                  {t.createRoom}
                </h2>
                <p className="text-xs text-[var(--muted-foreground)]">{t.onlineRoomDesc}</p>
              </div>
              <Button
                size="lg"
                className="min-h-[48px] w-full whitespace-nowrap"
                disabled={connStatus !== 'connected'}
                onClick={onCreateRoom}
              >
                <Plus className="h-4 w-4" />
                {t.createRoom}
              </Button>
            </Card>

            <Card className="flex flex-col justify-between gap-4 border-white/15 bg-[#0a0f18]/80 p-5 backdrop-blur-md">
              <div className="space-y-2">
                <label className="text-[11px] font-semibold tracking-wider text-[var(--muted-foreground)]">
                  {t.roomCodeLabel}
                </label>
                <input
                  value={joinCode}
                  maxLength={6}
                  inputMode="text"
                  autoCapitalize="characters"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={t.roomCodePlaceholder}
                  onChange={(e) => setJoinCode(normalizeRoomCode(e.target.value))}
                  className="min-h-[48px] w-full rounded-xl border border-white/15 bg-[#070a10]/90 px-3 text-center font-display text-xl font-bold tracking-[0.25em] text-white uppercase outline-none focus:border-[var(--cyan)]"
                />
              </div>
              <Button
                variant="cyan"
                size="lg"
                className="min-h-[48px] w-full whitespace-nowrap"
                disabled={connStatus !== 'connected' || joinCode.length < 4}
                onClick={() => onJoinRoom(joinCode)}
              >
                <LogIn className="h-4 w-4" />
                {t.joinRoom}
              </Button>
            </Card>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {/* Left: Room code + Players */}
            <Card className="space-y-4 border-white/15 bg-[#0a0f18]/80 p-5 backdrop-blur-md">
              <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--amber)]/40 bg-[#080b11] px-4 py-3">
                <div>
                  <div className="text-[10px] font-semibold tracking-wider text-[var(--muted-foreground)]">
                    {t.roomCodeLabel}
                  </div>
                  <div className="font-display text-3xl font-bold tracking-[0.22em] text-[var(--amber)]">
                    {room.code}
                  </div>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  className="min-h-[44px]"
                  onClick={() => void handleCopy()}
                >
                  {copied ? <Check className="h-4 w-4 text-[var(--acid)]" /> : <Copy className="h-4 w-4" />}
                  {copied ? t.copied : t.copyCode}
                </Button>
              </div>

              {isTeamMode && (
                <div className="space-y-1.5 rounded-xl border border-white/10 bg-[#080b11]/80 px-3 py-2.5">
                  <div className="flex items-center justify-between text-xs font-display font-bold tracking-wider">
                    <span style={{ color: TEAMS[0].color }}>
                      {t.teamBlue} {blueTotal}
                    </span>
                    <span className="text-[11px] text-white/60">
                      {blueTotal}v{redTotal}
                    </span>
                    <span style={{ color: TEAMS[1].color }}>
                      {redTotal} {t.teamRed}
                    </span>
                  </div>
                  <p className="text-center text-[10px] font-medium text-[var(--muted-foreground)]">
                    {t.friendlyFireOff}
                  </p>
                </div>
              )}

              <div className="space-y-2">
                {room.players.map((p) => {
                  const pTeam: TeamId = p.team === 1 ? 1 : 0;
                  const teamInfo = TEAMS[pTeam];
                  const isMe = p.id === clientId;
                  return (
                    <div
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#080b11] px-3 py-2"
                      style={isTeamMode ? { borderColor: `${teamInfo.color}66` } : undefined}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="h-3.5 w-3.5 shrink-0 rounded-sm"
                          style={{ backgroundColor: p.color }}
                        />
                        <span className="truncate text-sm font-semibold text-white">{p.name}</span>
                        {isTeamMode && !isMe && (
                          <span
                            className="rounded px-1.5 py-0.5 font-display text-[10px] font-bold leading-none text-[#080b11]"
                            style={{ backgroundColor: teamInfo.color }}
                          >
                            {pTeam === 0 ? 'M' : 'K'}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isTeamMode && isMe && (
                          <div className="flex items-center gap-1">
                            {([0, 1] as TeamId[]).map((tid) => {
                              const ti = TEAMS[tid];
                              const active = pTeam === tid;
                              return (
                                <button
                                  key={tid}
                                  type="button"
                                  onClick={() => onSelectTeam(tid)}
                                  className={`min-h-[32px] rounded px-2 font-display text-[10px] font-bold tracking-wider transition-all cursor-pointer ${
                                    active
                                      ? 'text-[#080b11]'
                                      : 'border border-white/15 bg-white/5 text-white/65 hover:text-white'
                                  }`}
                                  style={active ? { backgroundColor: ti.color } : undefined}
                                >
                                  {tid === 0 ? t.teamBlue : t.teamRed}
                                </button>
                              );
                            })}
                          </div>
                        )}
                        {p.host ? (
                          <span className="flex items-center gap-1 rounded bg-[var(--amber)]/15 px-2 py-0.5 font-display text-[10px] font-bold text-[var(--amber)]">
                            <Crown className="h-3 w-3" />
                            {t.hostBadge}
                          </span>
                        ) : (
                          <span
                            className={`rounded px-2 py-0.5 font-display text-[10px] font-bold ${
                              p.ready
                                ? 'bg-[var(--acid)]/15 text-[var(--acid)]'
                                : 'bg-white/5 text-[var(--muted-foreground)]'
                            }`}
                          >
                            {p.ready ? t.readyBtn : t.notReadyBtn}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex gap-2">
                {isHost ? (
                  <Button size="lg" className="flex-1 min-h-[48px]" onClick={onStartMatch}>
                    <Play className="h-4 w-4" />
                    {t.startOnlineMatch}
                  </Button>
                ) : (
                  <Button
                    variant={me?.ready ? 'secondary' : 'cyan'}
                    size="lg"
                    className="flex-1 min-h-[48px]"
                    onClick={() => onToggleReady(!me?.ready)}
                  >
                    {me?.ready ? t.notReadyBtn : t.readyBtn}
                  </Button>
                )}
                <Button variant="secondary" size="lg" className="min-h-[48px]" onClick={onLeaveRoom}>
                  {t.leaveRoom}
                </Button>
              </div>

              {!isHost && (
                <p className="text-center text-xs text-[var(--muted-foreground)]">{t.waitingHost}</p>
              )}
            </Card>

            {/* Right: Settings (host editable, guest read-only) */}
            <Card className="space-y-4 border-white/15 bg-[#0a0f18]/80 p-5 backdrop-blur-md">
              <div className="space-y-2">
                <div className="text-[11px] font-semibold tracking-wider text-[var(--muted-foreground)]">
                  {t.map}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {MAPS.map((m, idx) => (
                    <button
                      key={m.name}
                      type="button"
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ map: idx })}
                      className={`group overflow-hidden rounded-xl border text-left transition-colors ${
                        room.settings.map === idx
                          ? 'border-[var(--amber)] bg-[var(--amber)]/12'
                          : 'border-white/10 bg-[#070a10]/90'
                      } ${isHost ? 'cursor-pointer hover:border-white/30' : 'opacity-80 cursor-default'}`}
                    >
                      <div className="relative h-14 w-full overflow-hidden border-b border-white/10">
                        <ArenaThumbnail mapIdx={idx} className="h-full w-full" />
                      </div>
                      <div className="flex items-center justify-between gap-1 px-2.5 py-1.5">
                        <span
                          className={`truncate font-display text-xs font-bold tracking-wider ${
                            room.settings.map === idx ? 'text-[var(--amber)]' : 'text-white/90'
                          }`}
                        >
                          {m.name}
                        </span>
                        {m.w >= 2000 && (
                          <span className="shrink-0 font-display text-[9px] font-bold tracking-wider text-[var(--cyan)]">
                            {t.largeArenaHint}
                          </span>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold tracking-wider text-[var(--muted-foreground)]">
                  {t.gameModeLabel}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={!isHost}
                    onClick={() => onUpdateSettings({ teamMode: false })}
                    className={`min-h-[44px] rounded-lg border font-display text-xs font-bold tracking-wider transition-colors ${
                      !isTeamMode
                        ? 'border-[var(--amber)] bg-[var(--amber)]/15 text-[var(--amber)]'
                        : 'border-white/10 bg-[#080b11] text-[var(--muted-foreground)]'
                    } ${isHost ? 'cursor-pointer hover:border-white/25' : 'opacity-75 cursor-default'}`}
                  >
                    {t.modeFfa}
                  </button>
                  <button
                    type="button"
                    disabled={!isHost}
                    onClick={() => onUpdateSettings({ teamMode: true })}
                    className={`min-h-[44px] rounded-lg border font-display text-xs font-bold tracking-wider transition-colors ${
                      isTeamMode
                        ? 'border-[var(--cyan)] bg-[var(--cyan)]/15 text-[var(--cyan)]'
                        : 'border-white/10 bg-[#080b11] text-[var(--muted-foreground)]'
                    } ${isHost ? 'cursor-pointer hover:border-white/25' : 'opacity-75 cursor-default'}`}
                  >
                    {t.modeTeam}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold tracking-wider text-[var(--muted-foreground)]">
                    {t.bots}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={!isHost}
                      className="min-h-[44px] min-w-[44px]"
                      onClick={() =>
                        onUpdateSettings({ botCount: Math.max(0, room.settings.botCount - 1) })
                      }
                    >
                      −
                    </Button>
                    <span className="flex-1 text-center font-display text-lg font-bold">
                      {room.settings.botCount}
                    </span>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={!isHost}
                      className="min-h-[44px] min-w-[44px]"
                      onClick={() =>
                        onUpdateSettings({ botCount: Math.min(5, room.settings.botCount + 1) })
                      }
                    >
                      +
                    </Button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold tracking-wider text-[var(--muted-foreground)]">
                    {t.difficulty}
                  </div>
                  <select
                    disabled={!isHost}
                    value={room.settings.botLevel}
                    onChange={(e) => onUpdateSettings({ botLevel: e.target.value as BotLevel })}
                    className="w-full min-h-[44px] rounded-lg border border-white/15 bg-[#080b11] px-2 text-base sm:text-sm text-white outline-none focus:border-[var(--cyan)] disabled:opacity-75"
                  >
                    <option value="easy">{t.easy}</option>
                    <option value="normal">{t.normal}</option>
                    <option value="hard">{t.hard}</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold tracking-wider text-[var(--muted-foreground)]">
                  {t.targetWins}
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {ALLOWED_WINS.map((w) => (
                    <button
                      key={w}
                      type="button"
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ wins: w })}
                      className={`min-h-[44px] rounded-lg border font-display text-sm font-bold ${
                        room.settings.wins === w
                          ? 'border-[var(--amber)] bg-[var(--amber)]/15 text-[var(--amber)]'
                          : 'border-white/10 bg-[#080b11] text-[var(--muted-foreground)]'
                      } ${isHost ? 'cursor-pointer' : 'opacity-75 cursor-default'}`}
                    >
                      {w}
                    </button>
                  ))}
                </div>
              </div>
            </Card>
          </div>
        )}
      </div>
    </main>
  );
}
