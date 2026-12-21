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
  PixiArenaController,
} from '@drop-or-die/game-client/pixi';
import type { BotLevel, CostumeId, MatchSettings } from '@drop-or-die/shared';

export interface PixiArenaHandle {
  restart: (
    settings?: MatchSettings,
    nick?: string,
    colorIndex?: number,
    costume?: CostumeId,
  ) => void;
  togglePause: () => void;
  setShowHitboxes: (value: boolean) => void;
  setFxQuality: (mode: FxQualityMode) => void;
  setSoundEnabled: (enabled: boolean) => void;
  setMusicEnabled: (enabled: boolean) => void;
  unlockAudio: () => void;
  setControlSettings: (settings: ControlSettings) => void;
}

export interface PixiArenaViewProps {
  settings: MatchSettings;
  nick: string;
  colorIndex: number;
  costume: CostumeId;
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

type ActiveController = PixiArenaController | DebugArenaController;

/**
 * PixiJS v8 sahnesini yalnızca istemci tarafında dinamik import ile yükler.
 * Bu sayede `pixi.js` başlangıç menü paketinin (bundle) dışında tutulur.
 */
export const PixiArenaView = forwardRef<PixiArenaHandle, PixiArenaViewProps>(function PixiArenaView(
  {
    settings,
    nick,
    colorIndex,
    costume,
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
    costume,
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
      restart: (nextSettings, nextNick, nextColorIndex, nextCostume) => {
        const ctrl = controllerRef.current;
        if (!ctrl) return;
        if ('setControlSettings' in ctrl) {
          ctrl.restart(nextSettings, nextNick, nextColorIndex, nextCostume);
        } else {
          ctrl.restart(nextSettings, nextNick, nextColorIndex);
        }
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
      console.warn('PixiJS WebGL başlatılamadı veya kesildi, Canvas 2D moduna geçiliyor:', reason);
      disposeLocal();
      const fallbackCanvas = createCanvas();
      const fallback = new DebugArenaController({
        canvas: fallbackCanvas,
        settings: init.settings,
        nick: init.nick,
        colorIndex: init.colorIndex,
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
        const { PixiArenaController: Controller } = await import('@drop-or-die/game-client/pixi');
        if (cancelled || !containerRef.current) return;

        const ctrl = new Controller({
          canvas: initialCanvas,
          settings: init.settings,
          nick: init.nick,
          colorIndex: init.colorIndex,
          costume: init.costume,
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
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#080b11]">
          <div className="font-display text-sm font-semibold tracking-widest text-[var(--cyan)]">
            {loadingLabel}
          </div>
        </div>
      )}
    </div>
  );
});
