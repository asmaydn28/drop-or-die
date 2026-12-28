'use client';

import { useCallback, useEffect, useState } from 'react';
import { detectTouchDevice } from '@drop-or-die/game-client';

interface OrientationWithLock {
  lock?: (orientation: 'landscape' | 'portrait') => Promise<void>;
}

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request: (type: 'screen') => Promise<WakeLockSentinelLike>;
  };
}

export interface ViewportInfo {
  width: number;
  height: number;
  isPortrait: boolean;
  isIos: boolean;
  detectedTouch: boolean;
  requestLandscapeFullscreen: () => Promise<boolean>;
}

/**
 * visualViewport senkronizasyonu (iOS adres çubuğu), dikey/yatay algılama,
 * tam ekran + yatay kilitleme ve maç sırasında Wake Lock yönetimi.
 */
export function useViewport(keepAwake: boolean): ViewportInfo {
  const [info, setInfo] = useState({
    width: 1280,
    height: 720,
    isIos: false,
    detectedTouch: false,
  });

  useEffect(() => {
    const ua = navigator.userAgent || '';
    const ios =
      /iphone|ipad|ipod/i.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    let touch = detectTouchDevice();

    const root = document.documentElement;
    let busy = false;
    const sync = () => {
      if (busy) return;
      busy = true;
      try {
        const vv = window.visualViewport;
        const w = Math.round(vv ? vv.width : window.innerWidth);
        const h = Math.round(vv ? vv.height : window.innerHeight);
        const t = Math.round(vv ? vv.offsetTop : 0);
        root.style.setProperty('--vvw', `${w}px`);
        root.style.setProperty('--vvh', `${h}px`);
        root.style.setProperty('--vvt', `${t}px`);
        setInfo((prev) =>
          prev.width === w && prev.height === h && prev.isIos === ios && prev.detectedTouch === touch
            ? prev
            : { width: w, height: h, isIos: ios, detectedTouch: touch },
        );
      } finally {
        busy = false;
      }
    };

    const onOrientation = () => {
      window.setTimeout(sync, 200);
    };

    const onPointerDown = (e: PointerEvent) => {
      const nextTouch =
        e.pointerType === 'touch' ? true : e.pointerType === 'mouse' ? detectTouchDevice() : touch;
      if (nextTouch !== touch) {
        touch = nextTouch;
        sync();
      }
    };

    const initRaf = requestAnimationFrame(sync);
    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', onOrientation);
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.visualViewport?.addEventListener('resize', sync);
    window.visualViewport?.addEventListener('scroll', sync);

    return () => {
      cancelAnimationFrame(initRaf);
      window.removeEventListener('resize', sync);
      window.removeEventListener('orientationchange', onOrientation);
      window.removeEventListener('pointerdown', onPointerDown);
      window.visualViewport?.removeEventListener('resize', sync);
      window.visualViewport?.removeEventListener('scroll', sync);
    };
  }, []);

  // Wake Lock yalnızca aktif maç sırasında tutulur (pil koruması)
  useEffect(() => {
    if (!keepAwake) return;
    let sentinel: WakeLockSentinelLike | null = null;
    let cancelled = false;

    const acquire = async () => {
      const nav = navigator as NavigatorWithWakeLock;
      if (!nav.wakeLock || document.hidden || cancelled) return;
      try {
        sentinel = await nav.wakeLock.request('screen');
      } catch {
        // Desteklenmiyor veya pil tasarrufu aktif
      }
    };

    const onVisibility = () => {
      if (!document.hidden && !sentinel) {
        void acquire();
      }
    };

    void acquire();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      void sentinel?.release().catch(() => {});
      sentinel = null;
    };
  }, [keepAwake]);

  const requestLandscapeFullscreen = useCallback(async (): Promise<boolean> => {
    try {
      const el = document.documentElement;
      if (!document.fullscreenElement && typeof el.requestFullscreen === 'function') {
        await el.requestFullscreen();
      }
      const orientation = screen.orientation as OrientationWithLock | undefined;
      if (orientation?.lock) {
        await orientation.lock('landscape');
      }
      return true;
    } catch {
      return false;
    }
  }, []);

  return {
    width: info.width,
    height: info.height,
    isPortrait: info.height > info.width,
    isIos: info.isIos,
    detectedTouch: info.detectedTouch,
    requestLandscapeFullscreen,
  };
}
