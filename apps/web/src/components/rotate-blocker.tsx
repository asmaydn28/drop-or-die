'use client';

import { Maximize2, RotateCw, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { TranslationDict } from '@/i18n/tr';

interface RotateBlockerProps {
  t: TranslationDict;
  isIos: boolean;
  onTryFullscreen: () => void;
  onBack: () => void;
}

/**
 * Dikey (portrait) modda oyunu durduran ve cihazı yatay çevirmeyi isteyen tam ekran uyarı.
 */
export function RotateBlocker({ t, isIos, onTryFullscreen, onBack }: RotateBlockerProps) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#080b11]/98 px-6 text-center">
      <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-2xl border border-[var(--amber)]/50 bg-[var(--amber)]/10 text-[var(--amber)]">
        <RotateCw className="h-10 w-10 animate-pulse" />
      </div>
      <h2 className="font-display text-2xl font-bold tracking-wider text-white">{t.rotateTitle}</h2>
      <p className="mt-2 max-w-xs text-sm text-[var(--muted-foreground)]">{t.rotateDesc}</p>

      <div className="mt-6 flex w-full max-w-xs flex-col gap-3">
        {!isIos ? (
          <Button size="lg" onClick={onTryFullscreen}>
            <Maximize2 className="h-4 w-4" />
            {t.tryFullscreen}
          </Button>
        ) : (
          <div className="rounded-xl border border-[var(--cyan)]/35 bg-[var(--cyan)]/10 px-4 py-3 text-xs leading-relaxed text-[var(--cyan)]">
            {t.rotateIosTip}
          </div>
        )}
        <Button variant="secondary" size="lg" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" />
          {t.backHome}
        </Button>
      </div>
    </div>
  );
}
