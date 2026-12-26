'use client';

import { useEffect, useState } from 'react';

interface StudioSplashProps {
  presentsLabel: string;
  onFinish: () => void;
}

/**
 * Fullscreen AAA-style studio intro ("2A Studio") shown before the main menu.
 * Auto-advances smoothly after ~2.4s, and allows instant skip via click/tap/key.
 */
export function StudioSplash({ presentsLabel, onFinish }: StudioSplashProps) {
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const exitTimer = window.setTimeout(() => setExiting(true), 2050);
    const doneTimer = window.setTimeout(() => onFinish(), 2550);

    const skip = () => {
      setExiting(true);
      window.setTimeout(() => onFinish(), 260);
    };

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
        skip();
      }
    };
    window.addEventListener('keydown', handleKey);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
      window.removeEventListener('keydown', handleKey);
    };
  }, [onFinish]);

  const handleSkip = () => {
    if (exiting) return;
    setExiting(true);
    window.setTimeout(() => onFinish(), 220);
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={handleSkip}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') handleSkip();
      }}
      className={`fixed inset-0 z-50 flex cursor-pointer select-none flex-col items-center justify-center overflow-hidden bg-[#05070c]/88 backdrop-blur-sm transition-opacity duration-500 ${
        exiting ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {/* Subtle radial studio spotlight */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 48%, rgba(255,176,32,0.14) 0%, rgba(34,224,255,0.06) 28%, rgba(5,7,12,0.92) 70%)',
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 flex flex-col items-center px-6 text-center">
        {/* Crisp geometric 2A metallic emblem */}
        <div className="animate-studio-emblem relative flex h-24 w-24 items-center justify-center sm:h-28 sm:w-28">
          <svg viewBox="0 0 120 120" className="h-full w-full drop-shadow-[0_0_28px_rgba(255,176,32,0.45)]" aria-hidden="true">
            <defs>
              <linearGradient id="sa-ring" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#ffb020" />
                <stop offset="50%" stopColor="#fff3c4" />
                <stop offset="100%" stopColor="#22e0ff" />
              </linearGradient>
              <linearGradient id="sa-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#141c2b" />
                <stop offset="100%" stopColor="#090d16" />
              </linearGradient>
            </defs>
            <polygon
              points="60,8 108,34 108,86 60,112 12,86 12,34"
              fill="url(#sa-fill)"
              stroke="url(#sa-ring)"
              strokeWidth="4"
            />
            <polygon
              points="60,18 98,39 98,81 60,102 22,81 22,39"
              fill="none"
              stroke="rgba(255,255,255,0.12)"
              strokeWidth="1.5"
            />
            <text
              x="60"
              y="72"
              textAnchor="middle"
              fill="#f8fafc"
              fontFamily="'Chakra Petch', sans-serif"
              fontWeight="700"
              fontSize="44"
              letterSpacing="2"
            >
              2A
            </text>
          </svg>
        </div>

        {/* Studio Name */}
        <h1 className="animate-studio-emblem mt-5 font-display text-4xl font-bold tracking-[0.22em] text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.8)] sm:text-6xl">
          <span className="text-[var(--amber)]">2A</span>{' '}
          <span>STUDIO</span>
        </h1>

        {/* Amber-to-Cyan glowing divider */}
        <div
          className="animate-studio-line mt-4 h-[2px] w-52 origin-center rounded-full sm:w-72"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, #ffb020 30%, #ffffff 50%, #22e0ff 70%, transparent 100%)',
          }}
        />

        {/* Subtle kicker */}
        <div className="mt-3 font-display text-xs font-semibold tracking-[0.42em] text-white/65 sm:text-sm">
          {presentsLabel}
        </div>
      </div>
    </div>
  );
}
