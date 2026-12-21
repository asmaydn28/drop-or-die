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
  TutorialAction,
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
  showHitboxes: boolean;
  controlSettings: ControlSettings;
  touchInputRef?: React.MutableRefObject<TouchInputSource>;
  tutorial?: boolean;
  online?: OnlineSessionConfig;
  loadingLabel: string;
  onHudUpdate: (hud: HudSnapshot) => void;
  onTutorialAction?: (action: TutorialAction) => void;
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
    showHitboxes,
    controlSettings,
    touchInputRef,
    tutorial,
    online,
    loadingLabel,
    onHudUpdate,
    onTutorialAction,
  },
  ref,
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<ActiveController | null>(null);
  const onHudUpdateRef = useRef(onHudUpdate);
  const onTutorialActionRef = useRef(onTutorialAction);
  const initialPropsRef = useRef({
    settings,
    nick,
    colorIndex,
    costume,
    botLevel,
    fxQuality,
    soundEnabled,
    showHitboxes,
    controlSettings,
    touchInputRef,
    tutorial,
    online,
  });

  const [ready, setReady] = useState(false);

  useEffect(() => {
    onHudUpdateRef.current = onHudUpdate;
  }, [onHudUpdate]);

  useEffect(() => {
    onTutorialActionRef.current = onTutorialAction;
  }, [onTutorialAction]);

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
    const init = initialPropsRef.current;
    const createCanvas = (): HTMLCanvasElement => {
      container.replaceChildren();
      const cv = document.createElement('canvas');
      cv.className = 'block h-full w-full cursor-crosshair touch-none';
      container.appendChild(cv);
      return cv;
    };

    const mount = async () => {
      let activeCanvas = createCanvas();
      try {
        const { PixiArenaController: Controller } = await import('@drop-or-die/game-client/pixi');
        if (cancelled || !containerRef.current) return;

        const ctrl = new Controller({
          canvas: activeCanvas,
          settings: init.settings,
          nick: init.nick,
          colorIndex: init.colorIndex,
          costume: init.costume,
          botLevel: init.botLevel,
          fxQuality: init.fxQuality,
          soundEnabled: init.soundEnabled,
          controlSettings: init.controlSettings,
          touchInput: init.touchInputRef?.current,
          tutorial: init.tutorial,
          online: init.online,
          onHudUpdate: (snapshot) => onHudUpdateRef.current(snapshot),
          onTutorialAction: (action) => onTutorialActionRef.current?.(action),
        });
        ctrl.setShowHitboxes(init.showHitboxes);
        controllerRef.current = ctrl;
        await ctrl.start();
        if (cancelled) {
          ctrl.destroy();
          controllerRef.current = null;
          return;
        }
        setReady(true);
      } catch (err) {
        console.warn('PixiJS WebGL başlatılamadı, Canvas 2D moduna geçiliyor:', err);
        if (controllerRef.current) {
          controllerRef.current.destroy();
          controllerRef.current = null;
        }
        // WebGL başarısız olursa taze bir <canvas> üzerinde Canvas 2D referans motoruna düş
        if (cancelled || !containerRef.current) return;
        activeCanvas = createCanvas();
        const fallback = new DebugArenaController({
          canvas: activeCanvas,
          settings: init.settings,
          nick: init.nick,
          colorIndex: init.colorIndex,
          botLevel: init.botLevel,
          onHudUpdate: (snapshot) => onHudUpdateRef.current(snapshot),
        });
        fallback.setShowHitboxes(init.showHitboxes);
        controllerRef.current = fallback;
        fallback.start();
        setReady(true);
      }
    };

    void mount();

    return () => {
      cancelled = true;
      if (controllerRef.current) {
        controllerRef.current.destroy();
        controllerRef.current = null;
      }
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
    if (ctrl && 'setControlSettings' in ctrl) {
      ctrl.setControlSettings(controlSettings);
    }
  }, [controlSettings]);

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className="h-full w-full" />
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
