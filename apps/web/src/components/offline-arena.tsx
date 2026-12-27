'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  HelpCircle,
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
  getSharedSoundEngine,
  sanitizeControlSettings,
  unlockSharedAudio,
  type ControlSettings,
  type FxQualityMode,
  type HudSnapshot,
  type TransportStatus,
} from '@drop-or-die/game-client';
import type { OnlineSessionConfig } from '@drop-or-die/game-client/phaser';
import { MAPS, WEAPONS } from '@drop-or-die/game-core';
import {
  ALLOWED_WINS,
  PCOLORS,
  TEAMS,
  normalizeRoomCode,
  safeSettings,
  type MatchSettings,
  type RoomStatePayload,
  type ServerMessage,
  type TargetWinsOption,
} from '@drop-or-die/shared';
import { WeaponSilhouette } from '@/components/arena-preview';
import { FighterAvatarButton, ProfileEditorModal } from '@/components/fighter-avatar';
import { HowToPlayModal } from '@/components/how-to-play-modal';
import { BotMatchSetupView, QuickMatchSetupView } from '@/components/mode-setup-views';
import { OnlineLobby } from '@/components/online-lobby';
import type { PhaserArenaHandle } from '@/components/phaser-arena-view';
import { OfflineIndicator, PWAInstallButton } from '@/components/pwa-controls';
import { RotateBlocker } from '@/components/rotate-blocker';
import { SettingsDrawer } from '@/components/settings-drawer';
import { StudioSplash } from '@/components/studio-splash';
import { TouchControls, TouchLayoutEditor } from '@/components/touch-controls';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useViewport } from '@/hooks/use-viewport';
import { MESSAGES, isLocale } from '@/i18n';
import { attachMobileLifecycle } from '@/lib/mobile-lifecycle';
import { generateRandomNick } from '@/lib/random-nick';
import { useUiStore } from '@/store/ui-store';

const PhaserArenaView = dynamic(
  () => import('@/components/phaser-arena-view').then((m) => m.PhaserArenaView),
  { ssr: false },
);

const PhaserMenuBackdrop = dynamic(
  () => import('@/components/phaser-menu-backdrop').then((m) => m.PhaserMenuBackdrop),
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
    teamMode,
    playerTeam,
    allyBotCount,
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
    setTeamMode,
    setPlayerTeam,
    setAllyBotCount,
    setTargetWins,
    setColorIndex,
    setNick,
    setFxQuality,
    setSoundEnabled,
    setMusicEnabled,
    setControlSettings,
  } = useUiStore();

  const [mode, setMode] = useState<
    'splash' | 'menu' | 'quick-setup' | 'bot-setup' | 'searching' | 'lobby' | 'online' | 'match'
  >('splash');
  const [quickMapIdx, setQuickMapIdx] = useState<number>(-1); // -1 = random
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [showPerf, setShowPerf] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [howToPlayOpen, setHowToPlayOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [layoutEditorOpen, setLayoutEditorOpen] = useState(false);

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
  const arenaRef = useRef<PhaserArenaHandle | null>(null);
  const transportRef = useRef<WebSocketTransport | null>(null);
  const touchRef = useRef(createTouchInputSource());

  const t = MESSAGES[locale];

  const showTouch =
    controlSettings.touchMode === 'on' ||
    (controlSettings.touchMode === 'auto' && viewport.detectedTouch);

  const showRotateBlocker = inGame && showTouch && viewport.isPortrait;
  const isCompactPhoneHud = showTouch && viewport.height > 0 && viewport.height < 500;

  const matchSettings = useMemo(
    () =>
      safeSettings({
        wins: targetWins,
        roundTime: 90,
        maxPlayers: 6,
        botCount,
        botLevel,
        teamMode,
        rate: 'normal',
        barrels: true,
        shake: true,
        fx: fxQuality === 'low' ? 'low' : 'high',
        map: mapIdx,
      }),
    [botCount, botLevel, fxQuality, mapIdx, targetWins, teamMode],
  );

  // Hydration-safe localStorage okuma (SSR sırasında çalışmaz)
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      try {
        const savedLocale = localStorage.getItem('dd_locale');
        if (isLocale(savedLocale)) setLocale(savedLocale);
        const savedNick = localStorage.getItem('dd_v2_nick');
        if (savedNick && savedNick.trim().length > 0) {
          setNick(savedNick.slice(0, 16));
        } else {
          const rnd = generateRandomNick();
          setNick(rnd);
          localStorage.setItem('dd_v2_nick', rnd);
        }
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

  // Harita önizleme görsellerini önceden yükle (mobilde anında açılsın)
  useEffect(() => {
    for (const m of MAPS) {
      if (!m.preview) continue;
      const img = new Image();
      img.decoding = 'async';
      img.src = m.preview;
    }
  }, []);

  // Hızlı Oyun bekleme sayacı
  useEffect(() => {
    if (mode !== 'searching') return;
    const id = window.setInterval(() => setSearchSec((prev) => prev + 1), 1000);
    return () => window.clearInterval(id);
  }, [mode]);

  // Mobil / PWA / Capacitor yaşam döngüsü: arka plana atınca sesi durdur, öne gelince bağlantıyı tazele, geri tuşu maçta duraklat menüsünü açsın
  useEffect(() => {
    return attachMobileLifecycle({
      soundEnabled,
      musicEnabled,
      onForeground: () => {
        if (mode === 'online' || mode === 'lobby' || mode === 'searching') {
          transportRef.current?.reconnectNow();
        }
      },
      onBack: () => {
        if (layoutEditorOpen) {
          setLayoutEditorOpen(false);
          return true;
        }
        if (settingsOpen) {
          setSettingsOpen(false);
          return true;
        }
        if (howToPlayOpen) {
          setHowToPlayOpen(false);
          return true;
        }
        if (profileOpen) {
          setProfileOpen(false);
          return true;
        }
        if (mode === 'quick-setup' || mode === 'bot-setup') {
          setMode('menu');
          return true;
        }
        if (mode === 'searching' || mode === 'lobby') {
          transportRef.current?.disconnect();
          transportRef.current = null;
          setMode('menu');
          return true;
        }
        if (mode === 'match' || mode === 'online') {
          if (hud?.phase !== 'matchend') {
            arenaRef.current?.togglePause();
            return true;
          }
          if (mode === 'online') {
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
          }
          setMode('menu');
          return true;
        }
        return false;
      },
    });
  }, [
    howToPlayOpen,
    hud?.phase,
    layoutEditorOpen,
    mode,
    musicEnabled,
    profileOpen,
    settingsOpen,
    soundEnabled,
  ]);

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
    const shared = getSharedSoundEngine();
    shared.setEnabled(next);
    if (next) {
      shared.unlock();
      shared.play('ui', 0.9, 0, true);
    }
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
    const shared = getSharedSoundEngine();
    shared.setMusicEnabled(next);
    if (next && soundEnabled) {
      shared.unlock();
    }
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

  const handleHudUpdate = useCallback((next: HudSnapshot) => {
    setHud(next);
    if (next.online && typeof next.pingMs === 'number') {
      setPingMs(next.pingMs);
    }
  }, []);

  const handleRestart = () => {
    if (mode === 'online') {
      transportRef.current?.send({ t: 'room:rematch' });
      return;
    }
    arenaRef.current?.restart(matchSettings, nick, colorIndex, playerTeam, allyBotCount);
  };

  const persistProfile = (nextNick = nick, nextCi = colorIndex) => {
    try {
      localStorage.setItem('dd_v2_nick', nextNick);
      localStorage.setItem('dd_v2_ci', String(nextCi));
    } catch {
      // ignore
    }
  };

  const handleSaveProfile = (nextNick: string, nextCi: number) => {
    setNick(nextNick);
    setColorIndex(nextCi);
    persistProfile(nextNick, nextCi);
  };

  const startMatch = () => {
    unlockSharedAudio(soundEnabled, musicEnabled);
    if (soundEnabled) getSharedSoundEngine().play('ui', 1, 0, true);
    persistProfile();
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
        if (showTouch && !viewport.isIos && !viewport.isPortrait) {
          void viewport.requestLandscapeFullscreen();
        }
      }
    });
    tr.connect();
    return tr;
  };

  const startQuickMatch = () => {
    unlockSharedAudio(soundEnabled, musicEnabled);
    if (soundEnabled) getSharedSoundEngine().play('ui', 1, 0, true);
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
      profile: {
        name: nick.trim() || 'Oyuncu',
        colorIndex,
        ...(teamMode ? { team: playerTeam } : {}),
      },
      wins: targetWins,
      map: quickMapIdx,
      teamMode,
    });
  };

  const cancelQuickMatch = () => {
    transportRef.current?.send({ t: 'queue:leave' });
    closeOnlineToMenu();
  };

  const openOnlineLobby = () => {
    unlockSharedAudio(soundEnabled, musicEnabled);
    if (soundEnabled) getSharedSoundEngine().play('ui', 1, 0, true);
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
      profile: { name: nick.trim() || 'Oyuncu', colorIndex, team: playerTeam },
      settings: matchSettings,
    });
  };

  const handleJoinRoom = (code: string) => {
    setRoomError(null);
    ensureTransport().send({
      t: 'room:join',
      code,
      profile: { name: nick.trim() || 'Oyuncu', colorIndex, team: playerTeam },
    });
  };

  const handleLeaveRoom = () => {
    transportRef.current?.send({ t: 'room:leave' });
    transportRef.current?.setActiveRoom(null);
    setRoomState(null);
    setOnlineSession(null);
    setMode('lobby');
  };

  const handleReturnToLobby = () => {
    setOnlineSession(null);
    setHud(null);
    setMode('lobby');
  };

  const handleUpdateRoomSettings = (patch: Partial<MatchSettings>) => {
    transportRef.current?.send({ t: 'room:settings', settings: patch });
  };

  const sortedPlayers = useMemo(() => {
    if (!hud) return [];
    return [...hud.players].sort((a, b) => b.score - a.score || b.kills - a.kills || b.dmg - a.dmg);
  }, [hud]);

  if (!inGame) {
    const backdropMode =
      mode === 'splash' ? 'splash' : mode === 'menu' ? 'menu' : 'subpage';
    const selectedQuickMapName =
      quickMapIdx >= 0 ? (MAPS[quickMapIdx]?.name ?? t.randomMap) : t.randomMap;

    const connText =
      connStatus === 'connected'
        ? `${t.connConnected}${pingMs > 0 ? ` · ${pingMs} ms` : ''}`
        : connStatus === 'waking'
          ? t.connWaking
          : connStatus === 'reconnecting'
            ? t.connReconnecting
            : connStatus === 'closed'
              ? t.connClosed
              : t.connConnecting;

    return (
      <div className="relative min-h-dvh w-full overflow-x-hidden bg-[#080b11] text-[var(--foreground)]">
        {/* Continuous live Phaser 4 key-art & atmospheric particles layer */}
        <PhaserMenuBackdrop mode={backdropMode} />

        {/* Studio intro splash (2A Studio) */}
        {mode === 'splash' && (
          <StudioSplash
            presentsLabel={t.studioPresents}
            onFinish={() => setMode('menu')}
          />
        )}

        {/* Shared top bar on menu & subpages */}
        {mode !== 'splash' && (
          <header className="safe-hud-top pointer-events-none fixed inset-x-0 top-0 z-30 flex items-center justify-between gap-2">
            {/* Top-left: Circular fighter avatar + name */}
            <div className="pointer-events-auto min-w-0 shrink">
              <FighterAvatarButton
                nick={nick}
                colorIndex={colorIndex}
                onClick={() => setProfileOpen(true)}
              />
            </div>

            {/* Top-right: ? (How to play), Sound, Music, Settings, Language */}
            <div className="pointer-events-auto flex shrink-0 items-center gap-1 sm:gap-1.5">
              <div className="hidden sm:inline-flex">
                <PWAInstallButton t={t} compact />
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setHowToPlayOpen(true)}
                title={t.howToPlayTitle}
                aria-label={t.howToPlayTitle}
                className="min-h-[36px] min-w-[36px] border-white/15 bg-[#0a0f18]/80 px-0 backdrop-blur-md hover:border-[var(--amber)]/60 hover:text-[var(--amber)] sm:min-h-[42px] sm:min-w-[42px]"
              >
                <HelpCircle className="h-4 w-4" />
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleToggleSound}
                title={t.sound}
                aria-label={t.sound}
                className="min-h-[36px] min-w-[36px] border-white/15 bg-[#0a0f18]/80 px-0 backdrop-blur-md sm:min-h-[42px] sm:min-w-[42px]"
              >
                {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleToggleMusic}
                title={t.music}
                aria-label={t.music}
                className={`min-h-[36px] min-w-[36px] border-white/15 bg-[#0a0f18]/80 px-0 backdrop-blur-md sm:min-h-[42px] sm:min-w-[42px] ${
                  musicEnabled && soundEnabled ? '' : 'opacity-45'
                }`}
              >
                <Music className="h-4 w-4" />
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setSettingsOpen(true)}
                title={t.settings}
                aria-label={t.settings}
                className="min-h-[36px] min-w-[36px] border-white/15 bg-[#0a0f18]/80 px-0 backdrop-blur-md sm:min-h-[42px] sm:min-w-[42px]"
              >
                <Settings className="h-4 w-4" />
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleToggleLocale}
                title={t.language}
                aria-label={t.language}
                className="min-h-[36px] min-w-[36px] whitespace-nowrap border-white/15 bg-[#0a0f18]/80 px-2 backdrop-blur-md sm:min-h-[42px] sm:min-w-[46px] sm:px-2.5"
              >
                <Languages className="h-4 w-4" />
                <span className="hidden sm:inline">{locale.toUpperCase()}</span>
              </Button>
            </div>
          </header>
        )}

        {/* MAIN MENU: strictly fullscreen title + 3 crisp mode buttons, zero overlap with top bar on any phone/desktop */}
        {mode === 'menu' && (
          <main className="relative z-10 flex h-dvh w-screen flex-col items-center justify-center overflow-y-auto px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[calc(max(0.75rem,env(safe-area-inset-top))+3.75rem)] sm:px-6 sm:pt-[calc(max(0.75rem,env(safe-area-inset-top))+4.25rem)]">
            <div className="animate-menu-rise my-auto flex w-full max-w-[320px] flex-col items-center text-center sm:max-w-sm">
              <h1
                className="font-display text-[clamp(2rem,8vw,4.5rem)] font-bold leading-none tracking-[0.1em] text-white drop-shadow-[0_8px_32px_rgba(0,0,0,0.85)] [@media(max-height:460px)]:text-4xl"
                style={{ textShadow: '0 6px 30px rgba(0,0,0,0.88), 0 0 40px rgba(255,176,32,0.22)' }}
              >
                <span className="text-[var(--amber)]">DROP</span>{' '}
                <span className="text-white/85">OR</span>{' '}
                <span className="text-[var(--cyan)]">DIE</span>
              </h1>

              {/* Glowing hairline accent */}
              <div
                className="mt-3 h-[2px] w-44 rounded-full sm:mt-4 sm:w-64"
                style={{
                  background:
                    'linear-gradient(90deg, transparent 0%, #ffb020 35%, #ffffff 50%, #22e0ff 65%, transparent 100%)',
                }}
              />

              {/* 3 primary mode buttons ONLY */}
              <div className="mt-6 flex w-full flex-col gap-2.5 sm:mt-10 sm:gap-3.5 [@media(max-height:460px)]:mt-4 [@media(max-height:460px)]:gap-2">
                <Button
                  size="lg"
                  onClick={() => {
                    unlockSharedAudio(soundEnabled, musicEnabled);
                    if (soundEnabled) getSharedSoundEngine().play('ui', 1, 0, true);
                    setMode('quick-setup');
                  }}
                  className="min-h-[48px] w-full shrink-0 whitespace-nowrap rounded-2xl border border-[#ffd06b]/45 bg-[var(--amber)] font-display text-sm font-bold tracking-[0.1em] text-[#080b11] shadow-[0_10px_30px_rgba(255,176,32,0.32)] transition-transform hover:scale-[1.02] hover:bg-[#ffc147] active:scale-[0.98] sm:min-h-[58px] sm:text-lg [@media(max-height:460px)]:min-h-[42px]"
                >
                  <Zap className="h-5 w-5 shrink-0" />
                  <span>{t.quickMatch}</span>
                </Button>

                <Button
                  variant="secondary"
                  size="lg"
                  onClick={() => {
                    unlockSharedAudio(soundEnabled, musicEnabled);
                    if (soundEnabled) getSharedSoundEngine().play('ui', 1, 0, true);
                    setMode('bot-setup');
                  }}
                  className="min-h-[48px] w-full shrink-0 whitespace-nowrap rounded-2xl border border-white/22 bg-[#0b1220]/78 font-display text-sm font-bold tracking-[0.1em] text-white backdrop-blur-md transition-transform hover:scale-[1.02] hover:border-white/45 hover:bg-[#131d31]/88 active:scale-[0.98] sm:min-h-[58px] sm:text-lg [@media(max-height:460px)]:min-h-[42px]"
                >
                  <Play className="h-5 w-5 shrink-0 text-[var(--amber)]" />
                  <span>{t.playOffline}</span>
                </Button>

                <Button
                  variant="cyan"
                  size="lg"
                  onClick={openOnlineLobby}
                  className="min-h-[48px] w-full shrink-0 whitespace-nowrap rounded-2xl border border-[#7cecff]/45 bg-[var(--cyan)] font-display text-sm font-bold tracking-[0.1em] text-[#061018] shadow-[0_10px_30px_rgba(34,224,255,0.25)] transition-transform hover:scale-[1.02] hover:bg-[#49e7ff] active:scale-[0.98] sm:min-h-[58px] sm:text-lg [@media(max-height:460px)]:min-h-[42px]"
                >
                  <Users className="h-5 w-5 shrink-0" />
                  <span>{t.playOnline}</span>
                </Button>
              </div>
            </div>
          </main>
        )}

        {/* Quick Match Setup Subpage */}
        {mode === 'quick-setup' && (
          <QuickMatchSetupView
            t={t}
            targetWins={targetWins}
            teamMode={teamMode}
            playerTeam={playerTeam}
            quickMapIdx={quickMapIdx}
            onChangeTargetWins={handleChangeTargetWins}
            onChangeTeamMode={setTeamMode}
            onChangePlayerTeam={setPlayerTeam}
            onChangeQuickMapIdx={setQuickMapIdx}
            onFindMatch={startQuickMatch}
            onBack={() => setMode('menu')}
          />
        )}

        {/* Bot Match Setup Subpage */}
        {mode === 'bot-setup' && (
          <BotMatchSetupView
            t={t}
            mapIdx={mapIdx}
            targetWins={targetWins}
            teamMode={teamMode}
            playerTeam={playerTeam}
            allyBotCount={allyBotCount}
            botCount={botCount}
            botLevel={botLevel}
            onChangeMapIdx={setMapIdx}
            onChangeTargetWins={handleChangeTargetWins}
            onChangeTeamMode={setTeamMode}
            onChangePlayerTeam={setPlayerTeam}
            onChangeAllyBotCount={setAllyBotCount}
            onChangeBotCount={setBotCount}
            onChangeBotLevel={setBotLevel}
            onStartMatch={startMatch}
            onBack={() => setMode('menu')}
          />
        )}

        {/* Searching Queue Screen */}
        {mode === 'searching' && (
          <main className="relative z-10 flex min-h-dvh items-center justify-center px-4 pb-8 pt-[calc(max(0.75rem,env(safe-area-inset-top))+4rem)]">
            <Card className="animate-menu-rise w-full max-w-md space-y-5 border-white/15 bg-[#0a0f18]/86 p-6 text-center backdrop-blur-md">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-[var(--acid)]/45 bg-[var(--acid)]/12">
                <Loader2 className="h-8 w-8 animate-spin text-[var(--acid)]" />
              </div>

              <div className="space-y-1.5">
                <h2 className="font-display text-2xl font-bold tracking-wider text-white">
                  {t.searchingTitle}
                </h2>
                <p className="text-xs text-[var(--muted-foreground)]">{t.searchingHint}</p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2 font-display text-[11px] font-bold tracking-wider">
                <span className="rounded-lg border border-white/15 bg-[#070a10] px-2.5 py-1 text-[var(--amber)]">
                  {selectedQuickMapName}
                </span>
                <span className="rounded-lg border border-white/15 bg-[#070a10] px-2.5 py-1 text-[var(--cyan)]">
                  {teamMode ? t.modeTeam : t.modeFfa}
                </span>
                <span className="rounded-lg border border-white/15 bg-[#070a10] px-2.5 py-1 text-white/85">
                  {targetWins} {t.roundsShort}
                </span>
              </div>

              {queueCountdownSec !== null && (
                <div className="rounded-xl border border-[var(--acid)]/50 bg-[var(--acid)]/14 px-4 py-2.5 font-display text-base font-bold tracking-wider text-[var(--acid)]">
                  {t.matchStartingIn}: {queueCountdownSec} {t.secShort}
                </div>
              )}

              <div className="flex items-center justify-center gap-4 rounded-xl border border-white/10 bg-[#070a10]/90 px-4 py-3 text-xs">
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
              </div>

              {(connStatus === 'waking' || (connStatus !== 'connected' && searchSec >= 4)) && (
                <p className="text-xs text-[var(--amber)]">
                  {connStatus === 'waking' ? t.connWakingHint : t.searchingWakeHint}
                </p>
              )}

              {roomError && (
                <div className="rounded-lg border border-[var(--flame)]/60 bg-[var(--flame)]/15 px-3 py-2 text-xs text-white">
                  {roomError}
                </div>
              )}

              <Button
                variant="secondary"
                size="lg"
                className="min-h-[48px] w-full whitespace-nowrap"
                onClick={cancelQuickMatch}
              >
                <ArrowLeft className="h-4 w-4" />
                {t.cancelSearch}
              </Button>
            </Card>
          </main>
        )}

        {/* Online Room Subpage */}
        {mode === 'lobby' && (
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
            onSelectTeam={(team) => transportRef.current?.send({ t: 'room:team', team })}
            onUpdateSettings={handleUpdateRoomSettings}
            onStartMatch={() => transportRef.current?.send({ t: 'room:start' })}
            onBackMenu={closeOnlineToMenu}
          />
        )}

        {/* Modals */}
        {profileOpen && (
          <ProfileEditorModal
            t={t}
            nick={nick}
            colorIndex={colorIndex}
            onSave={handleSaveProfile}
            onClose={() => setProfileOpen(false)}
          />
        )}
        {howToPlayOpen && (
          <HowToPlayModal t={t} onClose={() => setHowToPlayOpen(false)} />
        )}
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
            onOpenLayoutEditor={() => setLayoutEditorOpen(true)}
            onClose={() => setSettingsOpen(false)}
          />
        )}
        {layoutEditorOpen && (
          <TouchLayoutEditor
            settings={controlSettings}
            viewW={viewport.width}
            viewH={viewport.height}
            t={t}
            onSave={handleChangeControls}
            onClose={() => setLayoutEditorOpen(false)}
          />
        )}
        <OfflineIndicator t={t} />
      </div>
    );
  }

  const isOnlineHost = Boolean(
    mode === 'online' && roomState && clientId && roomState.hostId === clientId,
  );

  return (
    <div className="game-lock bg-[#080b11]">
      <PhaserArenaView
        key={mode === 'online' ? `online-${onlineSession?.roomCode ?? ''}` : mode}
        ref={arenaRef}
        settings={mode === 'online' && onlineSession ? onlineSession.settings : matchSettings}
        nick={nick}
        colorIndex={colorIndex}
        playerTeam={playerTeam}
        allyBotCount={allyBotCount}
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
      {showTouch &&
        !showRotateBlocker &&
        !hud?.paused &&
        !settingsOpen &&
        !layoutEditorOpen &&
        hud?.phase !== 'matchend' && (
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

      {/* Üst HUD (güvenli alan uyumlu; telefon yatay modda tek satır kompakt, PC'de değişmez) */}
      {isCompactPhoneHud ? (
        <div className="safe-hud-top pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-nowrap items-center justify-between gap-1">
          {/* Sol + Skorlar: tek satırda sıkışmadan sığan kompakt blok */}
          <div className="flex min-w-0 flex-1 flex-nowrap items-center gap-1 overflow-hidden">
            {hud?.me && (
              <div className="flex shrink-0 items-center gap-1 rounded-md border border-white/18 bg-[#06090f]/82 px-1.5 py-0.5 backdrop-blur-sm">
                <div className="flex flex-col">
                  <span className="font-display text-[10px] font-bold leading-none tabular-nums text-white">
                    {hud.me.hp}
                  </span>
                  <div className="mt-0.5 h-1 w-7 overflow-hidden rounded-full bg-white/15">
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
                <div className="flex items-center gap-0.5 border-l border-white/15 pl-1">
                  <div>
                    <div className="max-w-[44px] truncate font-display text-[7px] font-bold leading-tight tracking-wide text-white/95">
                      {hud.me.weapon ? WEAPONS[hud.me.weapon].n : t.fist}
                    </div>
                    <div className="font-display text-[8px] font-bold leading-tight tabular-nums text-[var(--amber)]">
                      {hud.me.weapon ? `${hud.me.ammo}/${hud.me.maxAmmo}` : '∞'}
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="shrink-0 rounded-md border border-white/10 bg-[#080b11]/68 px-1.5 py-0.5 font-display text-[8px] font-bold tracking-wider tabular-nums text-white/85 backdrop-blur-sm">
              <span>
                {hud?.round ?? 1}/{hud?.wins ?? 3}
              </span>
              <span className="mx-0.5 opacity-35">·</span>
              <span className="text-[var(--amber)]">
                {hud?.players.filter((p) => p.alive).length ?? 0}/{hud?.players.length ?? 0}
              </span>
            </div>

            {isMatchLike && hud && (
              <div className="flex min-w-0 flex-1 flex-nowrap items-center gap-0.5 overflow-hidden">
                {hud.players.map((p) => {
                  const teamInfo = hud.teamMode && p.team !== undefined ? TEAMS[p.team] : null;
                  return (
                    <div
                      key={p.id}
                      className={`flex shrink-0 items-center gap-0.5 rounded border bg-[#080b11]/72 px-1 py-0.5 text-[8px] leading-none backdrop-blur-sm ${
                        p.alive ? 'border-white/12' : 'border-white/5 opacity-45'
                      }`}
                      style={teamInfo ? { borderColor: `${teamInfo.color}99` } : undefined}
                    >
                      {teamInfo ? (
                        <span
                          className="rounded px-0.5 font-display text-[7px] font-bold leading-tight text-[#080b11]"
                          style={{ backgroundColor: teamInfo.color }}
                        >
                          {p.team === 0 ? 'M' : 'K'}
                        </span>
                      ) : (
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-[1px]"
                          style={{ backgroundColor: p.color }}
                        />
                      )}
                      <span className="max-w-[26px] truncate font-medium text-white/90">
                        {p.name.slice(0, 3)}
                      </span>
                      <span className="font-display font-bold tabular-nums text-[var(--amber)]">
                        {p.score}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Sağ: Kompakt Sayaç + ≥40px Dokunma Hedefli Butonlar */}
          <div className="flex shrink-0 flex-nowrap items-center gap-1">
            {isMatchLike && (
              <div
                className={`shrink-0 rounded-md border px-1.5 py-0.5 font-display text-[10px] font-bold tabular-nums backdrop-blur-sm ${
                  hud?.sudden
                    ? 'border-[var(--flame)] bg-[var(--flame)]/22 text-[var(--flame)]'
                    : 'border-white/12 bg-[#080b11]/76 text-white'
                }`}
              >
                {hud?.sudden ? t.suddenDeath : formatTimer(hud?.roundTime ?? 90)}
              </div>
            )}

            <div className="pointer-events-auto flex shrink-0 flex-nowrap items-center gap-1">
              {!viewport.isIos && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="min-h-[40px] min-w-[40px] px-0"
                  onClick={() => void viewport.requestLandscapeFullscreen()}
                  title={t.fullscreen}
                  aria-label={t.fullscreen}
                >
                  <Maximize2 className="h-4 w-4" />
                </Button>
              )}
              <Button
                variant="secondary"
                size="sm"
                className="min-h-[40px] min-w-[40px] px-0"
                onClick={() => setSettingsOpen(true)}
                title={t.settings}
                aria-label={t.settings}
              >
                <Settings className="h-4 w-4" />
              </Button>
              <Button
                variant="secondary"
                size="sm"
                className="min-h-[40px] min-w-[40px] px-0"
                onClick={() => arenaRef.current?.togglePause()}
                title={hud?.paused ? t.resume : t.pause}
                aria-label={hud?.paused ? t.resume : t.pause}
              >
                {hud?.paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="safe-hud-top pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-1 sm:gap-2">
          {/* Sol: Can + Silah + Tur/Harita */}
          <div className="flex min-w-0 items-center gap-1 sm:gap-2">
            {hud?.me && (
              <div className="flex items-center gap-1 rounded-md border border-white/18 bg-[#06090f]/82 px-1.5 py-0.5 backdrop-blur-sm sm:gap-2.5 sm:rounded-xl sm:px-3 sm:py-1.5">
                <div className="flex flex-col">
                  <span className="font-display text-[11px] font-bold leading-none tabular-nums text-white sm:text-base">
                    {hud.me.hp}
                  </span>
                  <div className="mt-0.5 h-1 w-8 overflow-hidden rounded-full bg-white/15 sm:mt-1 sm:h-2 sm:w-20">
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
                <div className="flex items-center gap-1 border-l border-white/15 pl-1 sm:gap-2 sm:pl-2.5">
                  <WeaponSilhouette
                    weapon={hud.me.weapon}
                    color={hud.me.weapon ? WEAPONS[hud.me.weapon].c : '#f4ece1'}
                    className="hidden h-4 w-9 sm:block"
                  />
                  <div>
                    <div className="font-display text-[8px] font-bold leading-tight tracking-wide text-white/95 sm:text-xs">
                      {hud.me.weapon ? WEAPONS[hud.me.weapon].n : t.fist}
                    </div>
                    <div className="font-display text-[9px] font-bold leading-tight tabular-nums text-[var(--amber)] sm:text-sm">
                      {hud.me.weapon ? `${hud.me.ammo}/${hud.me.maxAmmo}` : '∞'}
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="rounded-md border border-white/10 bg-[#080b11]/64 px-1.5 py-0.5 font-display text-[8px] font-bold tracking-wider tabular-nums text-white/85 backdrop-blur-sm sm:rounded-xl sm:px-3 sm:py-1.5 sm:text-[11px]">
              {hud?.online && hud.roomCode ? (
                <span className="hidden text-[var(--cyan)] md:inline">
                  {hud.roomCode} · {hud.pingMs ?? pingMs}ms ·{' '}
                </span>
              ) : null}
              <span>
                {t.round} {hud?.round ?? 1}/{hud?.wins ?? 3}
              </span>
              <span className="mx-1 opacity-35 sm:mx-1.5">·</span>
              <span className="text-[var(--amber)]">
                {hud?.players.filter((p) => p.alive).length ?? 0}/{hud?.players.length ?? 0}
              </span>
              <span className="hidden md:inline">
                <span className="mx-1.5 opacity-35">·</span>
                <span className="text-[var(--amber)]">{hud?.mapName ?? MAPS[mapIdx]?.name}</span>
              </span>
            </div>
          </div>

          {/* Orta: Sayaç */}
          {isMatchLike && (
            <div
              className={`rounded-md border px-1.5 py-0.5 font-display text-[11px] font-bold tabular-nums backdrop-blur-sm sm:rounded-xl sm:px-5 sm:py-1.5 sm:text-lg ${
                hud?.sudden
                  ? 'border-[var(--flame)] bg-[var(--flame)]/22 text-[var(--flame)]'
                  : 'border-white/12 bg-[#080b11]/76 text-white'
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
      )}

      {/* Performans tanı kutusu (F3) */}
      {showPerf && hud && (
        <div
          className={`pointer-events-none absolute right-2 z-20 rounded-lg border border-[var(--cyan)]/40 bg-[#080b11]/88 px-3 py-1.5 font-mono text-[10px] leading-relaxed text-[var(--cyan)] ${
            isCompactPhoneHud ? 'top-12' : 'top-14'
          }`}
        >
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
      {mode === 'online' &&
        (connStatus === 'waking' || connStatus === 'reconnecting' || pingMs > 140) && (
          <div
            role="status"
            className={`pointer-events-none fixed left-1/2 z-20 -translate-x-1/2 rounded-lg border border-[var(--amber)]/70 bg-[#0d131d]/92 px-3 py-1 font-display text-[11px] font-bold tracking-wider text-[var(--amber)] ${
              isCompactPhoneHud ? 'top-12' : 'top-14'
            }`}
          >
            {connStatus === 'waking'
              ? t.connWaking
              : connStatus === 'reconnecting'
                ? t.connReconnecting
                : `${t.weakConn} · ${pingMs}ms`}
          </div>
        )}

      {/* Öldürme akışı (kill feed — güvenli React çıktısı, üst sağ) */}
      {isMatchLike && !isCompactPhoneHud && hud?.killFeed && hud.killFeed.length > 0 && !showPerf && (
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
                  {t.killSudden} ›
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
        <div
          className={`pointer-events-none absolute left-1/2 z-20 -translate-x-1/2 rounded-xl border border-[var(--amber)]/70 bg-[#080b11]/85 px-4 py-1 font-display font-bold tracking-widest text-[var(--amber)] ${
            isCompactPhoneHud ? 'top-12 text-sm' : 'top-14 text-base sm:text-lg'
          }`}
        >
          {hud.banner}
        </div>
      )}

      {/* Kompakt skor çipleri (masaüstü / geniş ekranlarda sol üst alt; telefon yatay modda üst satırda) */}
      {isMatchLike && !isCompactPhoneHud && (
        <div className="safe-hud-top pointer-events-none absolute left-0 top-14 z-10 hidden flex-wrap gap-1 sm:flex">
          {hud?.players.map((p) => {
            const teamInfo = hud.teamMode && p.team !== undefined ? TEAMS[p.team] : null;
            return (
              <div
                key={p.id}
                className={`flex items-center gap-1.5 rounded-lg border bg-[#080b11]/72 px-2 py-1 text-[11px] backdrop-blur-sm ${
                  p.alive ? 'border-white/12' : 'border-white/5 opacity-45'
                }`}
                style={teamInfo ? { borderColor: `${teamInfo.color}99` } : undefined}
              >
                {teamInfo ? (
                  <span
                    className="rounded px-1 py-0.5 font-display text-[9px] font-bold leading-none text-[#080b11]"
                    style={{ backgroundColor: teamInfo.color }}
                  >
                    {p.team === 0 ? 'M' : 'K'}
                  </span>
                ) : (
                  <span className="h-2 w-2 rounded-xs" style={{ backgroundColor: p.color }} />
                )}
                <span className="font-medium text-white/95">{p.name}</span>
                <span className="font-display font-bold tabular-nums text-[var(--amber)]">{p.score}</span>
              </div>
            );
          })}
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
            <div
              className="mt-1 font-display text-3xl font-bold text-white"
              style={
                hud.phase === 'roundend' && hud.winnerTeam !== null && hud.winnerTeam !== undefined
                  ? { color: TEAMS[hud.winnerTeam].color }
                  : undefined
              }
            >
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
              <h2
                className="mt-1 font-display text-2xl font-bold text-[var(--amber)]"
                style={
                  hud.matchWinnerTeam !== null && hud.matchWinnerTeam !== undefined
                    ? { color: TEAMS[hud.matchWinnerTeam].color }
                    : undefined
                }
              >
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
                  {sortedPlayers.map((p) => {
                    const teamInfo = hud.teamMode && p.team !== undefined ? TEAMS[p.team] : null;
                    return (
                      <tr key={p.id} className="border-t border-white/5">
                        <td className="flex items-center gap-2 px-3 py-2 font-medium text-white">
                          {teamInfo ? (
                            <span
                              className="rounded px-1.5 py-0.5 font-display text-[9px] font-bold leading-none text-[#080b11]"
                              style={{ backgroundColor: teamInfo.color }}
                            >
                              {p.team === 0 ? 'M' : 'K'}
                            </span>
                          ) : (
                            <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: p.color }} />
                          )}
                          <span className="truncate max-w-[120px]">{p.name}</span>
                        </td>
                        <td className="px-2 py-2 text-center font-display font-bold text-[var(--amber)]">
                          {p.score}
                        </td>
                        <td className="px-2 py-2 text-center text-white/85">{p.kills}</td>
                        <td className="px-2 py-2 text-center text-white/60">{p.deaths}</td>
                        <td className="px-2 py-2 text-right text-[var(--cyan)]">{p.dmg}</td>
                      </tr>
                    );
                  })}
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
                  <Button variant="secondary" size="lg" onClick={handleReturnToLobby}>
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
            {mode !== 'online' && (
              <Button variant="secondary" size="lg" className="w-full" onClick={handleRestart}>
                <RotateCcw className="h-4 w-4" />
                {t.restart}
              </Button>
            )}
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
              onClick={() => (mode === 'online' ? closeOnlineToMenu() : setMode('menu'))}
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
          onOpenLayoutEditor={() => setLayoutEditorOpen(true)}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {/* Etkileşimli dokunmatik buton düzenleyici */}
      {layoutEditorOpen && (
        <TouchLayoutEditor
          settings={controlSettings}
          viewW={viewport.width}
          viewH={viewport.height}
          t={t}
          onSave={handleChangeControls}
          onClose={() => setLayoutEditorOpen(false)}
        />
      )}

      {/* Dikey ekran döndürme engeli */}
      {showRotateBlocker && (
        <RotateBlocker
          t={t}
          isIos={viewport.isIos}
          onTryFullscreen={() => void viewport.requestLandscapeFullscreen()}
          onBack={() => (mode === 'online' ? closeOnlineToMenu() : setMode('menu'))}
        />
      )}
      <OfflineIndicator t={t} />
    </div>
  );
}
