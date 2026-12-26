'use client';

import { useEffect, useRef } from 'react';
import type { PhaserMenuBgController } from '@drop-or-die/game-client/phaser';

interface PhaserMenuBackdropProps {
  mode?: 'splash' | 'menu' | 'subpage';
}

/**
 * Fullscreen DROP OR DIE key-art background paired with a live Phaser 4
 * particle/lighting overlay (embers on the foundry side, rain & cyan beam on
 * the harbor side, gentle pointer parallax). Safe client-only dynamic import.
 */
export function PhaserMenuBackdrop({ mode = 'menu' }: PhaserMenuBackdropProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctrlRef = useRef<PhaserMenuBgController | null>(null);

  useEffect(() => {
    ctrlRef.current?.setMode(mode);
  }, [mode]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;

    void (async () => {
      try {
        const mod = await import('@drop-or-die/game-client/phaser');
        if (cancelled || !canvasRef.current) return;
        const ctrl = new mod.PhaserMenuBgController({
          canvas: canvasRef.current,
          mode,
        });
        ctrlRef.current = ctrl;
      } catch {
        // Fallback: static key-art + CSS vignette remain visible
      }
    })();

    return () => {
      cancelled = true;
      ctrlRef.current?.destroy();
      ctrlRef.current = null;
    };
    // Mount once per backdrop lifetime; mode changes go through setMode()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dimClass =
    mode === 'splash'
      ? 'bg-[#06090f]/75'
      : mode === 'subpage'
        ? 'bg-[#070a10]/74 backdrop-blur-[3px]'
        : 'bg-gradient-to-b from-[#06090f]/58 via-[#06090f]/42 to-[#06090f]/76';

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#080b11]" aria-hidden="true">
      {/* Painterly DROP OR DIE key art matching the 4 arena maps */}
      <img
        src="/menu/hero.jpg"
        alt=""
        className={`h-full w-full object-cover object-center transition-all duration-700 ${
          mode === 'splash'
            ? 'scale-105 opacity-30 blur-[2px]'
            : mode === 'subpage'
              ? 'scale-[1.03] opacity-55'
              : 'scale-100 opacity-90'
        }`}
      />
      {/* Harmonizing amber-to-cyan cinematic scrim so foreground HUD & buttons pop */}
      <div className={`absolute inset-0 transition-all duration-500 ${dimClass}`} />
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 42%, transparent 0%, rgba(5,8,14,0.48) 68%, rgba(4,6,10,0.84) 100%)',
        }}
      />
      {/* Live Phaser 4 atmospheric effects layer */}
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
    </div>
  );
}
