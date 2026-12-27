'use client';

import { useEffect, useState } from 'react';
import { Download, Share, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useOnlineStatus, usePWAInstall } from '@/hooks/use-pwa-install';
import type { TranslationDict } from '@/i18n/tr';

/**
 * Registers the offline-shell Service Worker cleanly on mount.
 * Never blocks rendering and gracefully ignores unsupported contexts.
 */
export function PwaRegister() {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    if (process.env.NODE_ENV !== 'production') {
      void navigator.serviceWorker.getRegistrations().then((regs) => {
        for (const reg of regs) {
          void reg.unregister();
        }
      });
      if ('caches' in window) {
        void caches.keys().then((keys) => {
          for (const key of keys) {
            if (key.startsWith('drop-or-die-')) {
              void caches.delete(key);
            }
          }
        });
      }
      return;
    }

    let refreshing = false;
    const onControllerChange = () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

    const register = () => {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .then((reg) => {
          if (reg.waiting) setWaitingWorker(reg.waiting);
          reg.addEventListener('updatefound', () => {
            const installing = reg.installing;
            if (!installing) return;
            installing.addEventListener('statechange', () => {
              if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                setWaitingWorker(installing);
              }
            });
          });
        })
        .catch(() => {
          // Ignore SW registration failures inside restricted embedded contexts
        });
    };
    if (document.readyState === 'complete') {
      register();
    } else {
      window.addEventListener('load', register, { once: true });
    }
    return () => {
      window.removeEventListener('load', register);
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
    };
  }, []);

  if (!waitingWorker) return null;

  return (
    <div
      role="status"
      className="safe-hud-bottom fixed bottom-3 right-3 z-50 flex items-center gap-2 rounded-xl border border-[var(--cyan)]/50 bg-[#0d131d]/95 px-3 py-2 text-xs text-white shadow-xl"
    >
      <span>Yeni sürüm hazır</span>
      <Button
        variant="cyan"
        size="sm"
        className="min-h-[36px] px-3"
        onClick={() => waitingWorker.postMessage({ type: 'SKIP_WAITING' })}
      >
        Yenile
      </Button>
    </div>
  );
}

interface PWAInstallButtonProps {
  t: TranslationDict;
  compact?: boolean;
  fullWidth?: boolean;
}

export function PWAInstallButton({ t, compact = false, fullWidth = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <Button
        variant="cyan"
        size="sm"
        onClick={() => void install()}
        className={`min-h-[44px] ${fullWidth ? 'w-full' : ''}`}
        title={t.installApp}
      >
        <Download className="h-4 w-4" />
        <span className={compact ? 'hidden sm:inline' : ''}>{t.installApp}</span>
      </Button>
    );
  }

  if (isIOS) {
    return (
      <>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setShowIOSGuide(true)}
          className={`min-h-[44px] ${fullWidth ? 'w-full' : ''}`}
          title={t.installIos}
        >
          <Share className="h-4 w-4" />
          <span className={compact ? 'hidden sm:inline' : ''}>{t.installIos}</span>
        </Button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
            <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#0d131d] p-5 text-left shadow-2xl">
              <h3 className="font-display text-lg font-bold tracking-wider text-[var(--amber)]">
                {t.installIosTitle}
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-[var(--muted-foreground)]">
                {t.installIosStep1}
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--muted-foreground)]">
                {t.installIosStep2}
              </p>
              <Button
                variant="secondary"
                className="mt-4 w-full min-h-[44px]"
                onClick={() => setShowIOSGuide(false)}
              >
                {t.close}
              </Button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

interface OfflineIndicatorProps {
  t: TranslationDict;
}

export function OfflineIndicator({ t }: OfflineIndicatorProps) {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="safe-hud-bottom pointer-events-none fixed bottom-3 left-3 z-50 flex items-center gap-2 rounded-lg border border-[var(--amber)]/50 bg-[#0d131d]/95 px-3 py-2 text-xs font-semibold text-[var(--amber)] shadow-lg"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>{t.offlineBanner}</span>
    </div>
  );
}
