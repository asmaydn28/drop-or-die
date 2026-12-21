'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Languages,
  Loader2,
  Maximize2,
  Music,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  WebSocketTransport,
  createTouchInputSource,
  sanitizeControlSettings,
  type ControlSettings,
  type FxQualityMode,
  type HudSnapshot,
  type TransportStatus,
} from '@drop-or-die/game-client';
import type { OnlineSessionConfig } from '@drop-or-die/game-client/pixi';
import { MAPS, WEAPONS } from '@drop-or-die/game-core';
import {
  ALLOWED_WINS,
  PCOLORS,
  normalizeRoomCode,
  safeSettings,
  type BotLevel,
  type MatchSettings,
  type RoomStatePayload,
  type ServerMessage,
  type TargetWinsOption,
} from '@drop-or-die/shared';
import { OnlineLobby } from '@/components/online-lobby';
import type { PixiArenaHandle } from '@/components/pixi-arena-view';
import { OfflineIndicator, PWAInstallButton } from '@/components/pwa-controls';
import { RotateBlocker } from '@/components/rotate-blocker';
import { SettingsDrawer } from '@/components/settings-drawer';
import { TouchControls } from '@/components/touch-controls';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useViewport } from '@/hooks/use-viewport';
import { MESSAGES, isLocale } from '@/i18n';
import { EMPTY_STATS, loadLocalStats, recordMatchStats, type LocalStats } from '@/lib/stats';
import { useUiStore } from '@/store/ui-store';

const PixiArenaView = dynamic(
  () => import('@/components/pixi-arena-view').then((m) => m.PixiArenaView),
  { ssr: false },
);

function isFxMode(v: string | null): v is FxQualityMode {
  return v === 'auto' || v === 'high' || v === 'low';
}

function formatTimer(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function OfflineArena() {
  const {
    locale,
    mapIdx,
    botCount,
    botLevel,
    targetWins,
    colorIndex,
    nick,
    fxQuality,
    soundEnabled,
    musicEnabled,
    controlSettings,
    setLocale,
    setMapIdx,
    setBotCount,
    setBotLevel,
    setTargetWins,
    setColorIndex,
    setNick,
    setFxQuality,
    setSoundEnabled,
    setMusicEnabled,
    setControlSettings,
  } = useUiStore();

  const [mode, setMode] = useState<'menu' | 'searching' | 'lobby' | 'online' | 'match'>('menu');
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [showPerf, setShowPerf] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [stats, setStats] = useState<LocalStats>(EMPTY_STATS);

  // Online multiplayer state (low-frequency UI state only; 60 Hz sim runs outside React)
  const [connStatus, setConnStatus] = useState<TransportStatus>('idle');
  const [clientId, setClientId] = useState<string | null>(null);
  const [pingMs, setPingMs] = useState(0);
  const [roomState, setRoomState] = useState<RoomStatePayload | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [initialRoomCode, setInitialRoomCode] = useState('');
  const [onlineSession, setOnlineSession] = useState<OnlineSessionConfig | null>(null);
  const [queueWaiting, setQueueWaiting] = useState(0);
  const [queueMaxPlayers, setQueueMaxPlayers] = useState(6);
  const [queueCountdownSec, setQueueCountdownSec] = useState<number | null>(null);
  const [searchSec, setSearchSec] = useState(0);

  const inGame = mode === 'match' || mode === 'online';
  const isMatchLike = mode === 'match' || mode === 'online';
  const viewport = useViewport(inGame);
  const arenaRef = useRef<PixiArenaHandle | null>(null);
  const transportRef = useRef<WebSocketTransport | null>(null);
  const touchRef = useRef(createTouchInputSource());
  const recordedMatchRef = useRef(false);

  const t = MESSAGES[locale];

  const showTouch =
    controlSettings.touchMode === 'on' ||
    (controlSettings.touchMode === 'auto' && viewport.detectedTouch);

  const showRotateBlocker = inGame && showTouch && viewport.isPortrait;

  const matchSettings = useMemo(
    () =>
      safeSettings({
        wins: targetWins,
        roundTime: 90,
        maxPlayers: 6,
        botCount,
        botLevel,
        rate: 'normal',
        barrels: true,
        shake: true,
        fx: fxQuality === 'low' ? 'low' : 'high',
        map: mapIdx,
      }),
    [botCount, botLevel, fxQuality, mapIdx, targetWins],
  );

  // Hydration-safe localStorage okuma (SSR sırasında çalışmaz)
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      try {
        const savedLocale = localStorage.getItem('dd_locale');
        if (isLocale(savedLocale)) setLocale(savedLocale);
        const savedNick = localStorage.getItem('dd_v2_nick');
        if (savedNick) setNick(savedNick.slice(0, 14));
        const savedCi = localStorage.getItem('dd_v2_ci');
        if (savedCi !== null) {
          const parsed = Number(savedCi);
          if (Number.isFinite(parsed) && parsed >= 0 && parsed < PCOLORS.length) {
            setColorIndex(Math.trunc(parsed));
          }
        }
        const savedFx = localStorage.getItem('dd_v2_fx');
        if (isFxMode(savedFx)) setFxQuality(savedFx);
        const savedSfx = localStorage.getItem('dd_v2_sfx');
        if (savedSfx === '0' || savedSfx === '1') {
          setSoundEnabled(savedSfx === '1');
        }
        const savedMus = localStorage.getItem('dd_v2_mus');
        if (savedMus === '0' || savedMus === '1') {
          setMusicEnabled(savedMus === '1');
        }
        const savedWins = localStorage.getItem('dd_v2_wins');
        if (savedWins !== null) {
          const parsedWins = Number(savedWins);
          if ((ALLOWED_WINS as readonly number[]).includes(parsedWins)) {
            setTargetWins(parsedWins as TargetWinsOption);
          }
        }
        const savedCtrl = localStorage.getItem('dd_v2_ctrl');
        if (savedCtrl) {
          const parsed = JSON.parse(savedCtrl) as Partial<ControlSettings>;
          setControlSettings(sanitizeControlSettings(parsed));
        }
        setStats(loadLocalStats());
        const roomParam = new URLSearchParams(window.location.search).get('room');
        if (roomParam) {
          setInitialRoomCode(normalizeRoomCode(roomParam));
        }
      } catch {
        // localStorage erişilemezse varsayılanlarla devam et
      }
    });
    return () => cancelAnimationFrame(id);
  }, [
    setLocale,
    setNick,
    setColorIndex,
    setFxQuality,
    setSoundEnabled,
    setMusicEnabled,
    setTargetWins,
    setControlSettings,
  ]);

  // F3 performans katmanı kısayolu
  useEffect(() => {
    if (!inGame) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'F3' || e.key === 'F3') {
        e.preventDefault();
        setShowPerf((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inGame]);

  // Hızlı Oyun bekleme sayacı
  useEffect(() => {
    if (mode !== 'searching') return;
    const id = window.setInterval(() => setSearchSec((prev) => prev + 1), 1000);
    return () => window.clearInterval(id);
  }, [mode]);

  // Temizlik: bileşen ayrıldığında WebSocket bağlantısını kapat
  useEffect(() => {
    return () => {
      transportRef.current?.disconnect();
      transportRef.current = null;
    };
  }, []);

  const handleToggleLocale = () => {
    const next = locale === 'tr' ? 'en' : 'tr';
    setLocale(next);
    try {
      localStorage.setItem('dd_locale', next);
    } catch {
      // ignore
    }
  };

  const handleChangeFx = (next: FxQualityMode) => {
    setFxQuality(next);
    arenaRef.current?.setFxQuality(next);
    try {
      localStorage.setItem('dd_v2_fx', next);
    } catch {
      // ignore
    }
  };

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    arenaRef.current?.setSoundEnabled(next);
    try {
      localStorage.setItem('dd_v2_sfx', next ? '1' : '0');
    } catch {
      // ignore
    }
  };

  const handleToggleMusic = () => {
    const next = !musicEnabled;
    setMusicEnabled(next);
    arenaRef.current?.setMusicEnabled(next);
    try {
      localStorage.setItem('dd_v2_mus', next ? '1' : '0');
    } catch {
      // ignore
    }
  };

  const handleChangeTargetWins = (next: TargetWinsOption) => {
    setTargetWins(next);
    try {
      localStorage.setItem('dd_v2_wins', String(next));
    } catch {
      // ignore
    }
  };

  const handleChangeControls = (next: ControlSettings) => {
    const clean = sanitizeControlSettings(next);
    setControlSettings(clean);
    arenaRef.current?.setControlSettings(clean);
    try {
      localStorage.setItem('dd_v2_ctrl', JSON.stringify(clean));
    } catch {
      // ignore
    }
  };

  const handleHudUpdate = useCallback(
    (next: HudSnapshot) => {
      setHud(next);
      if (next.online && typeof next.pingMs === 'number') {
        setPingMs(next.pingMs);
      }
      if (
        next.phase === 'matchend' &&
        (mode === 'match' || mode === 'online') &&
        !recordedMatchRef.current &&
        next.me
      ) {
        recordedMatchRef.current = true;
        const won = Boolean(next.matchWinnerName && next.matchWinnerName === next.me.name);
        setStats((prev) =>
          recordMatchStats(prev, {
            won,
            kills: next.me?.kills ?? 0,
            deaths: next.me?.deaths ?? 0,
            dmg: next.me?.dmg ?? 0,
          }),
        );
      }
    },
    [mode],
  );

  const handleRestart = () => {
    recordedMatchRef.current = false;
    if (mode === 'online') {
      transportRef.current?.send({ t: 'room:rematch' });
      return;
    }
    arenaRef.current?.restart(matchSettings, nick, colorIndex);
  };

  const persistProfile = () => {
    try {
      localStorage.setItem('dd_v2_nick', nick);
      localStorage.setItem('dd_v2_ci', String(colorIndex));
    } catch {
      // ignore
    }
  };

  const startMatch = () => {
    persistProfile();
    recordedMatchRef.current = false;
    setHud(null);
    setSettingsOpen(false);
    setMode('match');
    if (showTouch && !viewport.isIos && !viewport.isPortrait) {
      void viewport.requestLandscapeFullscreen();
    }
  };

  const ensureTransport = (): WebSocketTransport => {
    if (transportRef.current) return transportRef.current;
    const configuredWsUrl = process.env.NEXT_PUBLIC_WS_URL?.trim() || undefined;
    const tr = new WebSocketTransport(configuredWsUrl ? { url: configuredWsUrl } : undefined);
    transportRef.current = tr;
    tr.onStatus((st) => setConnStatus(st));
    tr.onMessage((msg: ServerMessage) => {
      if (msg.t === 'welcome') {
        setClientId(msg.clientId);
        setRoomError(null);
      } else if (msg.t === 'pong') {
        setPingMs(tr.getRttMs());
      } else if (msg.t === 'room:error') {
        setRoomError(msg.message);
      } else if (msg.t === 'room:state') {
        tr.setActiveRoom(msg.room.code);
        setRoomState(msg.room);
        setRoomError(null);
      } else if (msg.t === 'queue:status') {
        setQueueWaiting(msg.waiting);
        setQueueMaxPlayers(msg.maxPlayers);
        setQueueCountdownSec(msg.countdownSec);
      } else if (msg.t === 'match:start') {
        recordedMatchRef.current = false;
        setHud(null);
        setSettingsOpen(false);
        setQueueWaiting(0);
        setQueueCountdownSec(null);
        setSearchSec(0);
        setOnlineSession({
          transport: tr,
          roomCode: msg.roomCode,
          localId: tr.getClientId() ?? '',
          roster: msg.roster,
          settings: msg.settings,
          initialSnapshot: msg.snapshot,
        });
        setMode('online');
      }
    });
    tr.connect();
    return tr;
  };

  const startQuickMatch = () => {
    persistProfile();
    setRoomError(null);
    setQueueWaiting(1);
    setQueueMaxPlayers(6);
    setQueueCountdownSec(null);
    setSearchSec(0);
    const tr = ensureTransport();
    setMode('searching');
    tr.send({
      t: 'queue:join',
      profile: { name: nick.trim() || 'Oyuncu', colorIndex },
      wins: targetWins,
    });
  };

  const cancelQuickMatch = () => {
    transportRef.current?.send({ t: 'queue:leave' });
    closeOnlineToMenu();
  };

  const openOnlineLobby = () => {
    persistProfile();
    setRoomError(null);
    ensureTransport();
    setMode('lobby');
  };

  const closeOnlineToMenu = () => {
    transportRef.current?.disconnect();
    transportRef.current = null;
    setConnStatus('idle');
    setClientId(null);
    setRoomState(null);
    setRoomError(null);
    setQueueWaiting(0);
    setQueueCountdownSec(null);
    setSearchSec(0);
    setOnlineSession(null);
    setMode('menu');
  };

  const handleCreateRoom = () => {
    setRoomError(null);
    ensureTransport().send({
      t: 'room:create',
      profile: { name: nick.trim() || 'Oyuncu', colorIndex },
      settings: matchSettings,
    });
  };

  const handleJoinRoom = (code: string) => {
    setRoomError(null);
    ensureTransport().send({
      t: 'room:join',
      code,
      profile: { name: nick.trim() || 'Oyuncu', colorIndex },
    });
  };

  const handleLeaveRoom = () => {
    transportRef.current?.send({ t: 'room:leave' });
    transportRef.current?.setActiveRoom(null);
    setRoomState(null);
    setOnlineSession(null);
    setMode('lobby');
  };

  const handleUpdateRoomSettings = (patch: Partial<MatchSettings>) => {
    transportRef.current?.send({ t: 'room:settings', settings: patch });
  };

  const sortedPlayers = useMemo(() => {
    if (!hud) return [];
    return [...hud.players].sort((a, b) => b.score - a.score || b.kills - a.kills || b.dmg - a.dmg);
  }, [hud]);

  if (mode === 'menu') {
    return (
      <main className="min-h-dvh bg-[#080b11] text-[var(--foreground)] px-4 py-5 md:py-10">
        <div className="mx-auto max-w-4xl space-y-4 md:space-y-6">
          <header className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-display text-3xl font-bold tracking-wider text-[var(--amber)] sm:text-4xl md:text-5xl">
                {t.brand}
              </h1>
              <p className="mt-0.5 text-xs text-[var(--muted-foreground)] sm:text-sm">{t.subtitle}</p>
            </div>
            <div className="flex items-center gap-2">
              <PWAInstallButton t={t} compact />
              <Button
                variant="secondary"
                size="sm"
                onClick={handleToggleSound}
                title={t.sound}
                className="min-h-[44px] min-w-[44px]"
              >
                {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleToggleMusic}
                title={t.music}
                className={`min-h-[44px] min-w-[44px] ${musicEnabled && soundEnabled ? '' : 'opacity-50'}`}
              >
                <Music className="h-4 w-4" />
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setSettingsOpen(true)}
                className="min-h-[44px]"
              >
                <Settings className="h-4 w-4" />
                <span className="hidden sm:inline">{t.settings}</span>
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleToggleLocale}
                className="min-h-[44px]"
              >
                <Languages className="h-4 w-4" />
                {locale.toUpperCase()}
              </Button>
            </div>
          </header>

          <div className="grid gap-4 md:grid-cols-2">
            <Card className="p-4 sm:p-5 space-y-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold tracking-wider text-[var(--muted-foreground)]">
                  {t.nickLabel}
                </label>
                <input
                  value={nick}
                  maxLength={14}
                  onChange={(e) => setNick(e.target.value)}
                  className="w-full min-h-[44px] rounded-lg border border-white/15 bg-[#080b11] px-3 text-sm text-white outline-none focus:border-[var(--cyan)]"
                />
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-semibold tracking-wider text-[var(--muted-foreground)]">
                  {t.colorLabel}
                </div>
                <div className="flex flex-wrap gap-2">
                  {PCOLORS.map((col, idx) => (
                    <button
                      key={col.c}
                      type="button"
                      onClick={() => setColorIndex(idx)}
                      aria-label={col.n}
                      className={`h-11 w-11 rounded-lg border-2 transition-transform cursor-pointer ${
                        colorIndex === idx
                          ? 'scale-105 border-white'
                          : 'border-transparent opacity-75 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: col.c }}
                    />
                  ))}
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
                      onClick={() => handleChangeTargetWins(w)}
                      className={`min-h-[44px] rounded-lg border font-display text-sm font-bold transition-colors cursor-pointer ${
                        targetWins === w
                          ? 'border-[var(--amber)] bg-[var(--amber)]/15 text-[var(--amber)]'
                          : 'border-white/10 bg-[#080b11] text-[var(--muted-foreground)] hover:border-white/30'
                      }`}
                    >
                      {w} {t.roundsShort}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5 pt-1">
                <Button
                  size="lg"
                  className="w-full min-h-[52px] bg-[var(--acid)] text-[#080b11] hover:bg-[#b8ff6a] font-display tracking-wider"
                  onClick={startQuickMatch}
                >
                  <Zap className="h-4 w-4" />
                  {t.quickMatch} ({targetWins} {t.roundsShort})
                </Button>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <Button size="lg" className="w-full min-h-[48px]" onClick={startMatch}>
                    <Play className="h-4 w-4" />
                    {t.playOffline}
                  </Button>
                  <Button
                    variant="cyan"
                    size="lg"
                    className="w-full min-h-[48px]"
                    onClick={openOnlineLobby}
                  >
                    <Users className="h-4 w-4" />
                    {t.playOnline}
                  </Button>
                </div>
              </div>
            </Card>

            <Card className="p-4 sm:p-5 space-y-4">
              <div className="space-y-2">
                <div className="text-[11px] font-semibold tracking-wider text-[var(--muted-foreground)]">
                  {t.map}
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {MAPS.map((m, idx) => (
                    <button
                      key={m.name}
                      type="button"
                      onClick={() => setMapIdx(idx)}
                      className={`min-h-[44px] rounded-lg border px-2 py-2 text-xs font-bold tracking-wide transition-colors cursor-pointer ${
                        mapIdx === idx
                          ? 'border-[var(--amber)] bg-[var(--amber)]/15 text-[var(--amber)]'
                          : 'border-white/10 bg-[#080b11] text-[var(--muted-foreground)] hover:border-white/30'
                      }`}
                    >
                      {m.name}
                    </button>
                  ))}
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
                      className="min-h-[44px] min-w-[44px]"
                      onClick={() => setBotCount(Math.max(1, botCount - 1))}
                    >
                      −
                    </Button>
                    <span className="flex-1 text-center font-display text-lg font-bold">
                      {botCount}
                    </span>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="min-h-[44px] min-w-[44px]"
                      onClick={() => setBotCount(Math.min(5, botCount + 1))}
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
                    value={botLevel}
                    onChange={(e) => setBotLevel(e.target.value as BotLevel)}
                    className="w-full min-h-[44px] rounded-lg border border-white/15 bg-[#080b11] px-2 text-sm text-white outline-none focus:border-[var(--cyan)]"
                  >
                    <option value="easy">{t.easy}</option>
                    <option value="normal">{t.normal}</option>
                    <option value="hard">{t.hard}</option>
                  </select>
                </div>
              </div>

              <div className="rounded-lg border border-white/10 bg-[#080b11]/70 p-3 space-y-2">
                <div className="text-[10px] font-semibold tracking-wider text-[var(--muted-foreground)]">
                  {t.statsTitle}
                </div>
                <div className="grid grid-cols-4 gap-2 text-center">
                  <div>
                    <div className="font-display text-base font-bold text-white">{stats.matches}</div>
                    <div className="text-[9px] text-[var(--muted-foreground)]">{t.statMatches}</div>
                  </div>
                  <div>
                    <div className="font-display text-base font-bold text-[var(--amber)]">{stats.wins}</div>
                    <div className="text-[9px] text-[var(--muted-foreground)]">{t.statWins}</div>
                  </div>
                  <div>
                    <div className="font-display text-base font-bold text-[var(--cyan)]">{stats.kills}</div>
                    <div className="text-[9px] text-[var(--muted-foreground)]">{t.statKills}</div>
                  </div>
                  <div>
                    <div className="font-display text-base font-bold text-white/90">{stats.totalDamage}</div>
                    <div className="text-[9px] text-[var(--muted-foreground)]">{t.statDamage}</div>
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-white/10 bg-[#080b11]/70 p-3 text-xs text-[var(--muted-foreground)] space-y-1">
                <div className="font-semibold text-white">{t.controlsTitle}</div>
                <p className="leading-relaxed">{showTouch ? t.mobileControlsHint : t.controlsSummary}</p>
              </div>
            </Card>
          </div>

        </div>

        {settingsOpen && (
          <SettingsDrawer
            t={t}
            locale={locale}
            controlSettings={controlSettings}
            fxQuality={fxQuality}
            soundEnabled={soundEnabled}
            musicEnabled={musicEnabled}
            onChangeControls={handleChangeControls}
            onChangeFx={handleChangeFx}
            onToggleSound={handleToggleSound}
            onToggleMusic={handleToggleMusic}
            onToggleLocale={handleToggleLocale}
            onClose={() => setSettingsOpen(false)}
          />
        )}
        <OfflineIndicator t={t} />
      </main>
    );
  }

  if (mode === 'searching') {
    const connText =
      connStatus === 'connected'
        ? `${t.connConnected}${pingMs > 0 ? ` · ${pingMs} ms` : ''}`
        : connStatus === 'reconnecting'
          ? t.connReconnecting
          : connStatus === 'closed'
            ? t.connClosed
            : t.connConnecting;

    return (
      <main className="flex min-h-dvh items-center justify-center bg-[#080b11] px-4 py-8 text-[var(--foreground)]">
        <Card className="w-full max-w-md space-y-5 p-6 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-[var(--acid)]/40 bg-[var(--acid)]/10">
            <Loader2 className="h-8 w-8 animate-spin text-[var(--acid)]" />
          </div>

          <div className="space-y-1.5">
            <h2 className="font-display text-2xl font-bold tracking-wider text-white">
              {t.searchingTitle}
            </h2>
            <p className="text-xs text-[var(--muted-foreground)]">{t.searchingHint}</p>
          </div>

          {queueCountdownSec !== null && (
            <div className="rounded-xl border border-[var(--acid)]/50 bg-[var(--acid)]/12 px-4 py-2.5 font-display text-base font-bold tracking-wider text-[var(--acid)]">
              {t.matchStartingIn}: {queueCountdownSec} {t.secShort}
            </div>
          )}

          <div className="flex items-center justify-center gap-4 rounded-xl border border-white/10 bg-[#080b11] px-4 py-3 text-xs">
            <div>
              <div className="font-display text-lg font-bold text-[var(--amber)]">
                {formatTimer(searchSec)}
              </div>
              <div className="text-[10px] text-[var(--muted-foreground)]">{connText}</div>
            </div>
            <div className="h-8 w-px bg-white/10" />
            <div>
              <div className="font-display text-lg font-bold text-[var(--cyan)]">
                {Math.max(1, queueWaiting)} / {queueMaxPlayers}
              </div>
              <div className="text-[10px] text-[var(--muted-foreground)]">
                {t.queueWaitingLabel}
              </div>
            </div>
            <div className="h-8 w-px bg-white/10" />
            <div>
              <div className="font-display text-lg font-bold text-white">
                {targetWins}
              </div>
              <div className="text-[10px] text-[var(--muted-foreground)]">
                {t.roundsShort}
              </div>
            </div>
          </div>

          {connStatus !== 'connected' && searchSec >= 4 && (
            <p className="text-xs text-[var(--amber)]">{t.searchingWakeHint}</p>
          )}

          {roomError && (
            <div className="rounded-lg border border-[var(--flame)]/60 bg-[var(--flame)]/15 px-3 py-2 text-xs text-white">
              {roomError}
            </div>
          )}

          <Button
            variant="secondary"
            size="lg"
            className="w-full min-h-[48px]"
            onClick={cancelQuickMatch}
          >
            <ArrowLeft className="h-4 w-4" />
            {t.cancelSearch}
          </Button>
        </Card>
        <OfflineIndicator t={t} />
      </main>
    );
  }

  if (mode === 'lobby') {
    return (
      <>
        <OnlineLobby
          t={t}
          connStatus={connStatus}
          pingMs={pingMs}
          clientId={clientId}
          room={roomState}
          errorMsg={roomError}
          initialCode={initialRoomCode}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onLeaveRoom={handleLeaveRoom}
          onToggleReady={(ready) => transportRef.current?.send({ t: 'room:ready', ready })}
          onUpdateSettings={handleUpdateRoomSettings}
          onStartMatch={() => transportRef.current?.send({ t: 'room:start' })}
          onBackMenu={closeOnlineToMenu}
        />
        <OfflineIndicator t={t} />
      </>
    );
  }

  const isOnlineHost = Boolean(
    mode === 'online' && roomState && clientId && roomState.hostId === clientId,
  );

  return (
    <div className="game-lock bg-[#080b11]">
      <PixiArenaView
        key={mode === 'online' ? `online-${onlineSession?.roomCode ?? ''}` : mode}
        ref={arenaRef}
        settings={mode === 'online' && onlineSession ? onlineSession.settings : matchSettings}
        nick={nick}
        colorIndex={colorIndex}
        botLevel={botLevel}
        fxQuality={fxQuality}
        soundEnabled={soundEnabled}
        musicEnabled={musicEnabled}
        showHitboxes={false}
        controlSettings={controlSettings}
        touchInputRef={touchRef}
        online={mode === 'online' && onlineSession ? onlineSession : undefined}
        loadingLabel={t.loadingEngine}
        onHudUpdate={handleHudUpdate}
      />

      {/* Dokunmatik yüzen çift analog + sağ kenar butonlar */}
      {showTouch && !showRotateBlocker && !hud?.paused && !settingsOpen && hud?.phase !== 'matchend' && (
        <TouchControls
          touchRef={touchRef}
          settings={controlSettings}
          viewW={viewport.width}
          viewH={viewport.height}
          hasWeapon={Boolean(hud?.me?.weapon)}
          nearPickupLabel={hud?.nearPickupLabel ?? null}
          t={t}
          onUserGesture={() => arenaRef.current?.unlockAudio()}
        />
      )}

      {/* Üst HUD (güvenli alan uyumlu, parmak alanlarını açık bırakır) */}
      <div className="safe-hud-top pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-2">
        {/* Sol: Can + Mermi + Harita */}
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          {hud?.me && (
            <div className="flex items-center gap-2 rounded-lg border border-white/15 bg-[#080b11]/78 px-2.5 py-1">
              <div className="flex flex-col">
                <span className="font-display text-sm font-bold leading-none text-white sm:text-base">
                  {hud.me.hp}
                </span>
                <div className="mt-0.5 h-1 w-12 overflow-hidden rounded-full bg-white/15 sm:w-16">
                  <div
                    className="h-full transition-all"
                    style={{
                      width: `${Math.max(0, Math.min(100, hud.me.hp))}%`,
                      backgroundColor:
                        hud.me.hp > 55 ? '#9dff3c' : hud.me.hp > 26 ? '#ffb020' : '#ff3b30',
                    }}
                  />
                </div>
              </div>
              <div className="border-l border-white/15 pl-2">
                <div className="text-[9px] font-semibold leading-none tracking-wider text-[var(--muted-foreground)]">
                  {hud.me.weapon ? WEAPONS[hud.me.weapon].n : t.fist}
                </div>
                <div className="font-display text-xs font-bold leading-tight text-[var(--amber)] sm:text-sm">
                  {hud.me.weapon ? `${hud.me.ammo}/${hud.me.maxAmmo}` : '∞'}
                </div>
              </div>
            </div>
          )}

          <div className="hidden rounded-lg border border-white/15 bg-[#080b11]/72 px-2.5 py-1 font-display text-[11px] font-bold tracking-wider text-[var(--cyan)] md:block">
            {hud?.online && hud.roomCode ? `${hud.roomCode} · ${hud.pingMs ?? pingMs}ms · ` : ''}
            {t.round} {hud?.round ?? 1}/{hud?.wins ?? 3} · {hud?.mapName ?? MAPS[mapIdx]?.name} ·{' '}
            {hud?.fps ?? 60} FPS
          </div>
        </div>

        {/* Orta: Sayaç (eğitimde gizli) */}
        {isMatchLike && (
          <div
            className={`rounded-lg border px-3 py-1 font-display text-base font-bold sm:px-4 sm:text-lg ${
              hud?.sudden
                ? 'border-[var(--flame)] bg-[var(--flame)]/20 text-[var(--flame)]'
                : 'border-white/15 bg-[#080b11]/78 text-white'
            }`}
          >
            {hud?.sudden ? t.suddenDeath : formatTimer(hud?.roundTime ?? 90)}
          </div>
        )}

        {/* Sağ: Kompakt kontrol butonları (≥44px dokunma hedefi) */}
        <div className="pointer-events-auto flex items-center gap-1">
          {!viewport.isIos && showTouch && (
            <Button
              variant="secondary"
              size="sm"
              className="min-h-[44px] min-w-[44px] px-2"
              onClick={() => void viewport.requestLandscapeFullscreen()}
              title={t.fullscreen}
            >
              <Maximize2 className="h-4 w-4" />
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            className="hidden min-h-[44px] min-w-[44px] px-2 sm:inline-flex"
            onClick={() => setShowPerf((prev) => !prev)}
            title={`${t.perf} (F3)`}
          >
            <Activity className="h-4 w-4" />
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className="min-h-[44px] min-w-[44px] px-2"
            onClick={() => setSettingsOpen(true)}
            title={t.settings}
          >
            <Settings className="h-4 w-4" />
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className="min-h-[44px] min-w-[44px] px-2"
            onClick={() => arenaRef.current?.togglePause()}
            title={hud?.paused ? t.resume : t.pause}
          >
            {hud?.paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
          </Button>
        </div>
      </div>

      {/* Performans tanı kutusu (F3) */}
      {showPerf && hud && (
        <div className="pointer-events-none absolute right-2 top-14 z-20 rounded-lg border border-[var(--cyan)]/40 bg-[#080b11]/88 px-3 py-1.5 font-mono text-[10px] leading-relaxed text-[var(--cyan)]">
          <div>
            FPS {hud.fps} · {hud.frameMs?.toFixed(1) ?? '16.7'} ms
          </div>
          <div>
            RES {Math.round((hud.resolutionScale ?? 1) * 100)}% · FX{' '}
            {hud.lowFx ? 'LOW' : 'HIGH'} ({fxQuality.toUpperCase()})
          </div>
          <div>PTC {hud.activeParticles ?? 0}</div>
          {hud.online && (
            <div>
              NET {hud.roomCode} · {hud.pingMs ?? pingMs} ms
            </div>
          )}
        </div>
      )}

      {/* Zayıf bağlantı uyarısı (online maç) */}
      {mode === 'online' && (connStatus === 'reconnecting' || pingMs > 140) && (
        <div
          role="status"
          className="pointer-events-none fixed left-1/2 top-14 z-20 -translate-x-1/2 rounded-lg border border-[var(--amber)]/70 bg-[#0d131d]/92 px-3 py-1 font-display text-[11px] font-bold tracking-wider text-[var(--amber)]"
        >
          {connStatus === 'reconnecting' ? t.connReconnecting : `${t.weakConn} · ${pingMs}ms`}
        </div>
      )}

      {/* Öldürme akışı (kill feed — güvenli React çıktısı, üst sağ) */}
      {isMatchLike && hud?.killFeed && hud.killFeed.length > 0 && !showPerf && (
        <div className="safe-hud-top pointer-events-none absolute right-0 top-14 z-10 hidden w-48 flex-col gap-1 sm:flex">
          {hud.killFeed.map((kf) => (
            <div
              key={kf.id}
              className="flex items-center justify-end gap-1 rounded-md border border-white/10 bg-[#080b11]/76 px-2 py-0.5 text-[10px] font-semibold"
            >
              {kf.killerName ? (
                <>
                  <span className="truncate max-w-[68px]" style={{ color: kf.killerColor }}>
                    {kf.killerName}
                  </span>
                  <span className="text-white/45">›</span>
                </>
              ) : (
                <span className="text-[var(--muted-foreground)]">
                  {kf.kind === 'pit' ? t.killPit : t.killSudden} ›
                </span>
              )}
              <span className="truncate max-w-[68px]" style={{ color: kf.victimColor }}>
                {kf.victimName}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Seri / Çoklu Öldürme / Ani Ölüm afişi */}
      {hud?.banner && isMatchLike && (
        <div className="pointer-events-none absolute left-1/2 top-14 z-20 -translate-x-1/2 rounded-xl border border-[var(--amber)]/70 bg-[#080b11]/85 px-4 py-1 font-display text-base font-bold tracking-widest text-[var(--amber)] sm:text-lg">
          {hud.banner}
        </div>
      )}

      {/* Kompakt skor çipleri (masaüstü / geniş ekranlarda sol üst alt) */}
      {isMatchLike && (
        <div className="safe-hud-top pointer-events-none absolute left-0 top-12 z-10 hidden flex-wrap gap-1 sm:flex">
          {hud?.players.map((p) => (
            <div
              key={p.id}
              className={`flex items-center gap-1.5 rounded-md border bg-[#080b11]/68 px-2 py-0.5 text-[11px] ${
                p.alive ? 'border-white/10' : 'border-white/5 opacity-45'
              }`}
            >
              <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: p.color }} />
              <span className="font-medium">{p.name}</span>
              <span className="font-display font-bold text-[var(--amber)]">{p.score}</span>
            </div>
          ))}
        </div>
      )}

      {/* Masaüstü yer eşyası ipucu */}
      {!showTouch && hud?.nearPickupLabel && (
        <div className="pointer-events-none absolute bottom-4 left-1/2 z-20 -translate-x-1/2 rounded-lg border border-[var(--amber)]/60 bg-[#080b11]/85 px-3 py-1 font-display text-xs font-bold text-[var(--amber)]">
          {t.pickupHint} · {hud.nearPickupLabel}
        </div>
      )}

      {/* Faz bildirimi (geri sayım / tur sonu) */}
      {(hud?.phase === 'countdown' || hud?.phase === 'roundend') && isMatchLike && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
          <div className="rounded-2xl border border-white/15 bg-[#080b11]/85 px-7 py-5 text-center">
            <div className="font-display text-xs font-semibold tracking-widest text-[var(--cyan)]">
              {hud.phase === 'countdown'
                ? hud.round === 1
                  ? t.ready
                  : t.newRound
                : t.round}
            </div>
            <div className="mt-1 font-display text-3xl font-bold text-white">
              {hud.phase === 'countdown'
                ? Math.max(1, Math.ceil(hud.phaseT))
                : hud.winnerName
                  ? `${hud.winnerName} ${t.wonRound}`
                  : t.draw}
            </div>
          </div>
        </div>
      )}

      {/* Maç sonu puan tablosu */}
      {hud?.phase === 'matchend' && isMatchLike && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl border border-[var(--amber)]/50 bg-[#0d131d] p-5 shadow-2xl">
            <div className="text-center">
              <div className="font-display text-xs font-semibold tracking-widest text-[var(--cyan)]">
                {t.brand}
              </div>
              <h2 className="mt-1 font-display text-2xl font-bold text-[var(--amber)]">
                {hud.matchWinnerName ?? '—'} {t.wonMatch}
              </h2>
            </div>

            <div className="mt-4 overflow-hidden rounded-xl border border-white/10">
              <table className="w-full text-left text-xs">
                <thead className="bg-white/5 font-display text-[10px] tracking-wider text-[var(--muted-foreground)]">
                  <tr>
                    <th className="px-3 py-2">{t.scoreboardPlayer}</th>
                    <th className="px-2 py-2 text-center">{t.scoreboardScore}</th>
                    <th className="px-2 py-2 text-center">{t.scoreboardKills}</th>
                    <th className="px-2 py-2 text-center">{t.scoreboardDeaths}</th>
                    <th className="px-2 py-2 text-right">{t.scoreboardDmg}</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedPlayers.map((p) => (
                    <tr key={p.id} className="border-t border-white/5">
                      <td className="flex items-center gap-2 px-3 py-2 font-medium text-white">
                        <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: p.color }} />
                        <span className="truncate max-w-[120px]">{p.name}</span>
                      </td>
                      <td className="px-2 py-2 text-center font-display font-bold text-[var(--amber)]">
                        {p.score}
                      </td>
                      <td className="px-2 py-2 text-center text-white/85">{p.kills}</td>
                      <td className="px-2 py-2 text-center text-white/60">{p.deaths}</td>
                      <td className="px-2 py-2 text-right text-[var(--cyan)]">{p.dmg}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2">
              {mode === 'online' ? (
                <>
                  {isOnlineHost ? (
                    <Button size="lg" onClick={handleRestart}>
                      <RotateCcw className="h-4 w-4" />
                      {t.playAgain}
                    </Button>
                  ) : (
                    <div className="flex items-center justify-center rounded-lg border border-white/10 bg-[#080b11] px-2 text-center text-[11px] text-[var(--muted-foreground)]">
                      {t.waitingHostRematch}
                    </div>
                  )}
                  <Button variant="secondary" size="lg" onClick={handleLeaveRoom}>
                    <ArrowLeft className="h-4 w-4" />
                    {t.backLobby}
                  </Button>
                </>
              ) : (
                <>
                  <Button size="lg" onClick={handleRestart}>
                    <RotateCcw className="h-4 w-4" />
                    {t.playAgain}
                  </Button>
                  <Button variant="secondary" size="lg" onClick={() => setMode('menu')}>
                    <ArrowLeft className="h-4 w-4" />
                    {t.backHome}
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Duraklat menüsü */}
      {hud?.paused && !settingsOpen && !showRotateBlocker && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/65 p-4">
          <div className="w-full max-w-xs space-y-2.5 rounded-2xl border border-white/15 bg-[#0d131d] p-5 text-center shadow-2xl">
            <h2 className="font-display text-xl font-bold tracking-wider text-white">{t.pause}</h2>
            <Button size="lg" className="w-full" onClick={() => arenaRef.current?.togglePause()}>
              <Play className="h-4 w-4" />
              {t.resume}
            </Button>
            <Button variant="secondary" size="lg" className="w-full" onClick={handleRestart}>
              <RotateCcw className="h-4 w-4" />
              {t.restart}
            </Button>
            <Button
              variant="secondary"
              size="lg"
              className="w-full"
              onClick={() => setSettingsOpen(true)}
            >
              <Settings className="h-4 w-4" />
              {t.settings}
            </Button>
            <Button
              variant="ghost"
              size="lg"
              className="w-full"
              onClick={() => setMode('menu')}
            >
              <ArrowLeft className="h-4 w-4" />
              {t.backHome}
            </Button>
          </div>
        </div>
      )}

      {/* Ayarlar çekmecesi */}
      {settingsOpen && (
        <SettingsDrawer
          t={t}
          locale={locale}
          controlSettings={controlSettings}
          fxQuality={fxQuality}
          soundEnabled={soundEnabled}
          musicEnabled={musicEnabled}
          onChangeControls={handleChangeControls}
          onChangeFx={handleChangeFx}
          onToggleSound={handleToggleSound}
          onToggleMusic={handleToggleMusic}
          onToggleLocale={handleToggleLocale}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {/* Dikey ekran döndürme engeli */}
      {showRotateBlocker && (
        <RotateBlocker
          t={t}
          isIos={viewport.isIos}
          onTryFullscreen={() => void viewport.requestLandscapeFullscreen()}
          onBack={() => setMode('menu')}
        />
      )}
      <OfflineIndicator t={t} />
    </div>
  );
}
