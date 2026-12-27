'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type {
  ControlSettings,
  FxQualityMode,
  HudSnapshot,
  TouchInputSource,
} from '@drop-or-die/game-client';
import type {
  OnlineSessionConfig,
  PhaserArenaController,
} from '@drop-or-die/game-client/phaser';
import type { BotLevel, MatchSettings, TeamId } from '@drop-or-die/shared';

export interface PhaserArenaHandle {
  restart: (
    settings?: MatchSettings,
    nick?: string,
    colorIndex?: number,
    playerTeam?: TeamId,
    allyBotCount?: number,
  ) => void;
  togglePause: () => void;
  setShowHitboxes: (value: boolean) => void;
  setFxQuality: (mode: FxQualityMode) => void;
  setSoundEnabled: (enabled: boolean) => void;
  setMusicEnabled: (enabled: boolean) => void;
  unlockAudio: () => void;
  setControlSettings: (settings: ControlSettings) => void;
}

export interface PhaserArenaViewProps {
  settings: MatchSettings;
  nick: string;
  colorIndex: number;
  playerTeam?: TeamId;
  allyBotCount?: number;
  botLevel: BotLevel;
  fxQuality: FxQualityMode;
  soundEnabled: boolean;
  musicEnabled?: boolean;
  showHitboxes?: boolean;
  controlSettings: ControlSettings;
  touchInputRef?: React.MutableRefObject<TouchInputSource>;
  online?: OnlineSessionConfig;
  loadingLabel: string;
  onHudUpdate: (hud: HudSnapshot) => void;
}

/**
 * Loads the Phaser 4.3.0 arena engine strictly on the client via dynamic import,
 * keeping `phaser` out of the initial SSR / main menu bundle.
 * Phaser natively selects WebGL with Canvas fallback via detectExplicitRenderType().
 */
export const PhaserArenaView = forwardRef<PhaserArenaHandle, PhaserArenaViewProps>(
  function PhaserArenaView(
    {
      settings,
      nick,
      colorIndex,
      playerTeam = 0,
      allyBotCount = 0,
      botLevel,
      fxQuality,
      soundEnabled,
      musicEnabled = true,
      showHitboxes = false,
      controlSettings,
      touchInputRef,
      online,
      loadingLabel,
      onHudUpdate,
    },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const controllerRef = useRef<PhaserArenaController | null>(null);
    const onHudUpdateRef = useRef(onHudUpdate);
    const initialPropsRef = useRef({
      settings,
      nick,
      colorIndex,
      playerTeam,
      allyBotCount,
      botLevel,
      fxQuality,
      soundEnabled,
      musicEnabled,
      showHitboxes,
      controlSettings,
      touchInputRef,
      online,
    });

    const [ready, setReady] = useState(false);
    const [renderError, setRenderError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
      onHudUpdateRef.current = onHudUpdate;
    }, [onHudUpdate]);

    useImperativeHandle(
      ref,
      () => ({
        restart: (nextSettings, nextNick, nextColorIndex, nextPlayerTeam, nextAllyBotCount) => {
          controllerRef.current?.restart(
            nextSettings,
            nextNick,
            nextColorIndex,
            nextPlayerTeam,
            nextAllyBotCount,
          );
        },
        togglePause: () => {
          controllerRef.current?.togglePause();
        },
        setShowHitboxes: (value) => {
          controllerRef.current?.setShowHitboxes(value);
        },
        setFxQuality: (mode) => {
          controllerRef.current?.setFxQuality(mode);
        },
        setSoundEnabled: (enabled) => {
          controllerRef.current?.setSoundEnabled(enabled);
        },
        setMusicEnabled: (enabled) => {
          controllerRef.current?.setMusicEnabled(enabled);
        },
        unlockAudio: () => {
          controllerRef.current?.unlockAudio();
        },
        setControlSettings: (next) => {
          controllerRef.current?.setControlSettings(next);
        },
      }),
      [],
    );

    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      let cancelled = false;
      let activeCtrl: PhaserArenaController | null = null;
      const init = initialPropsRef.current;

      const createCanvas = (): HTMLCanvasElement => {
        container.replaceChildren();
        const cv = document.createElement('canvas');
        cv.className = 'absolute inset-0 block h-full w-full cursor-crosshair touch-none';
        container.appendChild(cv);
        return cv;
      };

      const disposeLocal = () => {
        if (!activeCtrl) return;
        const toDestroy = activeCtrl;
        activeCtrl = null;
        if (controllerRef.current === toDestroy) {
          controllerRef.current = null;
        }
        toDestroy.destroy();
      };

      const handleFatalError = (reason: unknown) => {
        if (cancelled) return;
        console.error('Phaser 4 renderer failed:', reason);
        disposeLocal();
        const msg =
          reason instanceof Error && reason.message
            ? reason.message
            : 'Render initialization failed';
        setRenderError(msg);
      };

      const mount = async () => {
        const initialCanvas = createCanvas();
        try {
          const { PhaserArenaController: Controller } = await import(
            '@drop-or-die/game-client/phaser'
          );
          if (cancelled || !containerRef.current) return;

          const ctrl = new Controller({
            canvas: initialCanvas,
            settings: init.settings,
            nick: init.nick,
            colorIndex: init.colorIndex,
            playerTeam: init.playerTeam,
            allyBotCount: init.allyBotCount,
            botLevel: init.botLevel,
            fxQuality: init.fxQuality,
            soundEnabled: init.soundEnabled,
            musicEnabled: init.musicEnabled,
            controlSettings: init.controlSettings,
            touchInput: init.touchInputRef?.current,
            online: init.online,
            onHudUpdate: (snapshot) => onHudUpdateRef.current(snapshot),
            onFatalRenderError: (err) => handleFatalError(err),
          });
          ctrl.setShowHitboxes(init.showHitboxes);
          activeCtrl = ctrl;
          controllerRef.current = ctrl;
          await ctrl.start();
          if (cancelled) {
            if (activeCtrl === ctrl) {
              disposeLocal();
            }
            return;
          }
          setReady(true);
        } catch (err) {
          if (cancelled) {
            disposeLocal();
            return;
          }
          handleFatalError(err);
        }
      };

      void mount();

      return () => {
        cancelled = true;
        disposeLocal();
        container.replaceChildren();
      };
    }, [attempt]);

    useEffect(() => {
      controllerRef.current?.setShowHitboxes(showHitboxes);
    }, [showHitboxes]);

    useEffect(() => {
      controllerRef.current?.setFxQuality(fxQuality);
    }, [fxQuality]);

    useEffect(() => {
      controllerRef.current?.setSoundEnabled(soundEnabled);
    }, [soundEnabled]);

    useEffect(() => {
      controllerRef.current?.setMusicEnabled(musicEnabled);
    }, [musicEnabled]);

    useEffect(() => {
      controllerRef.current?.setControlSettings(controlSettings);
    }, [controlSettings]);

    return (
      <div className="relative h-full w-full overflow-hidden">
        <div ref={containerRef} className="relative h-full w-full overflow-hidden" />
        {!ready && !renderError && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#080b11]">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/15 border-t-[var(--amber)]" />
            <div className="font-display text-xs font-semibold tracking-[0.2em] text-[var(--muted-foreground)] uppercase">
              {loadingLabel}
            </div>
          </div>
        )}
        {renderError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[#080b11] px-6 text-center">
            <div className="font-display text-sm font-bold tracking-[0.16em] text-[var(--amber)] uppercase">
              {renderError}
            </div>
            <button
              type="button"
              onClick={() => {
                setRenderError(null);
                setReady(false);
                setAttempt((n) => n + 1);
              }}
              className="rounded-xl border border-[var(--amber)]/60 bg-[var(--amber)]/15 px-5 py-2 font-display text-xs font-bold tracking-[0.16em] text-[var(--amber)] uppercase transition hover:bg-[var(--amber)]/25"
            >
              Tekrar Dene / Retry
            </button>
          </div>
        )}
      </div>
    );
  },
);
