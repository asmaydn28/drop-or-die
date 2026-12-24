'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  DebugArenaController,
  type ControlSettings,
  type FxQualityMode,
  type HudSnapshot,
  type TouchInputSource,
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

type ActiveController = PhaserArenaController | DebugArenaController;

/**
 * Loads the Phaser 4.3.0 arena engine strictly on the client via dynamic import,
 * keeping `phaser` out of the initial SSR / main menu bundle.
 * Automatically falls back to the lightweight Canvas 2D renderer if initialization fails.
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
    const controllerRef = useRef<ActiveController | null>(null);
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

    useEffect(() => {
      onHudUpdateRef.current = onHudUpdate;
    }, [onHudUpdate]);

    useImperativeHandle(
      ref,
      () => ({
        restart: (nextSettings, nextNick, nextColorIndex, nextPlayerTeam, nextAllyBotCount) => {
          const ctrl = controllerRef.current;
          if (!ctrl) return;
          ctrl.restart(nextSettings, nextNick, nextColorIndex, nextPlayerTeam, nextAllyBotCount);
        },
        togglePause: () => {
          controllerRef.current?.togglePause();
        },
        setShowHitboxes: (value) => {
          controllerRef.current?.setShowHitboxes(value);
        },
        setFxQuality: (mode) => {
          const ctrl = controllerRef.current;
          if (ctrl && 'setFxQuality' in ctrl) {
            ctrl.setFxQuality(mode);
          }
        },
        setSoundEnabled: (enabled) => {
          const ctrl = controllerRef.current;
          if (ctrl && 'setSoundEnabled' in ctrl) {
            ctrl.setSoundEnabled(enabled);
          }
        },
        setMusicEnabled: (enabled) => {
          const ctrl = controllerRef.current;
          if (ctrl && 'setMusicEnabled' in ctrl) {
            ctrl.setMusicEnabled(enabled);
          }
        },
        unlockAudio: () => {
          const ctrl = controllerRef.current;
          if (ctrl && 'unlockAudio' in ctrl) {
            ctrl.unlockAudio();
          }
        },
        setControlSettings: (next) => {
          const ctrl = controllerRef.current;
          if (ctrl && 'setControlSettings' in ctrl) {
            ctrl.setControlSettings(next);
          }
        },
      }),
      [],
    );

    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      let cancelled = false;
      let activeCtrl: ActiveController | null = null;
      let fellBack = false;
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

      const switchToCanvasFallback = (reason: unknown) => {
        if (cancelled || fellBack || !containerRef.current) return;
        fellBack = true;
        console.warn('Phaser 4 renderer failed, falling back to Canvas 2D:', reason);
        disposeLocal();
        const fallbackCanvas = createCanvas();
        const fallback = new DebugArenaController({
          canvas: fallbackCanvas,
          settings: init.settings,
          nick: init.nick,
          colorIndex: init.colorIndex,
          playerTeam: init.playerTeam,
          allyBotCount: init.allyBotCount,
          botLevel: init.botLevel,
          onHudUpdate: (snapshot) => onHudUpdateRef.current(snapshot),
        });
        fallback.setShowHitboxes(init.showHitboxes);
        activeCtrl = fallback;
        controllerRef.current = fallback;
        fallback.start();
        setReady(true);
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
            onFatalRenderError: (err) => switchToCanvasFallback(err),
          });
          ctrl.setShowHitboxes(init.showHitboxes);
          activeCtrl = ctrl;
          controllerRef.current = ctrl;
          await ctrl.start();
          if (cancelled || fellBack) {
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
          switchToCanvasFallback(err);
        }
      };

      void mount();

      return () => {
        cancelled = true;
        disposeLocal();
        container.replaceChildren();
      };
    }, []);

    useEffect(() => {
      controllerRef.current?.setShowHitboxes(showHitboxes);
    }, [showHitboxes]);

    useEffect(() => {
      const ctrl = controllerRef.current;
      if (ctrl && 'setFxQuality' in ctrl) {
        ctrl.setFxQuality(fxQuality);
      }
    }, [fxQuality]);

    useEffect(() => {
      const ctrl = controllerRef.current;
      if (ctrl && 'setSoundEnabled' in ctrl) {
        ctrl.setSoundEnabled(soundEnabled);
      }
    }, [soundEnabled]);

    useEffect(() => {
      const ctrl = controllerRef.current;
      if (ctrl && 'setMusicEnabled' in ctrl) {
        ctrl.setMusicEnabled(musicEnabled);
      }
    }, [musicEnabled]);

    useEffect(() => {
      const ctrl = controllerRef.current;
      if (ctrl && 'setControlSettings' in ctrl) {
        ctrl.setControlSettings(controlSettings);
      }
    }, [controlSettings]);

    return (
      <div className="relative h-full w-full overflow-hidden">
        <div ref={containerRef} className="relative h-full w-full overflow-hidden" />
        {!ready && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#080b11]">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/15 border-t-[var(--amber)]" />
            <div className="font-display text-xs font-semibold tracking-[0.2em] text-[var(--muted-foreground)] uppercase">
              {loadingLabel}
            </div>
          </div>
        )}
      </div>
    );
  },
);
