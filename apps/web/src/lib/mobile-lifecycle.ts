'use client';

import { getSharedSoundEngine } from '@drop-or-die/game-client';

interface BackHandlerOptions {
  soundEnabled: boolean;
  musicEnabled: boolean;
  onBack?: () => boolean;
  onForeground?: () => void;
}

/**
 * Attaches mobile/app lifecycle guards (works identically in PWA, browser, and Capacitor WebView):
 * - Suspends WebAudio immediately when backgrounded/hidden and restores cleanly on return.
 * - Triggers optional foreground reconnect callback when returning to the app.
 * - Handles optional Android hardware back button if Capacitor App plugin is present at runtime.
 */
export function attachMobileLifecycle(options: BackHandlerOptions): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => undefined;
  }

  const onVisibility = () => {
    const engine = getSharedSoundEngine();
    if (document.hidden) {
      engine.setEnabled(false);
    } else {
      engine.setEnabled(options.soundEnabled);
      engine.setMusicEnabled(options.musicEnabled);
      if (options.soundEnabled) engine.unlock();
      options.onForeground?.();
    }
  };

  document.addEventListener('visibilitychange', onVisibility);

  // Optional Capacitor hardware back button bridge (no hard dependency required on web)
  let removeBackListener: (() => void) | null = null;
  const win = window as unknown as {
    Capacitor?: {
      Plugins?: {
        App?: {
          addListener?: (
            event: string,
            cb: () => void,
          ) => Promise<{ remove: () => void }> | { remove: () => void };
        };
      };
    };
  };

  const appPlugin = win.Capacitor?.Plugins?.App;
  if (appPlugin && typeof appPlugin.addListener === 'function' && options.onBack) {
    const handle = appPlugin.addListener('backButton', () => {
      options.onBack?.();
    });
    if (handle && typeof (handle as Promise<{ remove: () => void }>).then === 'function') {
      void (handle as Promise<{ remove: () => void }>).then((res) => {
        removeBackListener = () => res.remove();
      });
    } else if (handle && typeof (handle as { remove: () => void }).remove === 'function') {
      removeBackListener = () => (handle as { remove: () => void }).remove();
    }
  }

  return () => {
    document.removeEventListener('visibilitychange', onVisibility);
    removeBackListener?.();
  };
}
