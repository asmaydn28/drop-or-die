'use client';

import { useState } from 'react';
import { Dices, X } from 'lucide-react';
import { PCOLORS } from '@drop-or-die/shared';
import { FighterPreview } from '@/components/arena-preview';
import { Button } from '@/components/ui/button';
import { generateRandomNick } from '@/lib/random-nick';
import type { TranslationDict } from '@/i18n/tr';

interface FighterAvatarProps {
  color: string;
  sizeClass?: string;
}

/**
 * Circular tactical helmet avatar tinted with the player's chosen fighter color.
 */
export function FighterAvatarCircle({ color, sizeClass = 'h-10 w-10' }: FighterAvatarProps) {
  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border-2 bg-[#0b111c] shadow-lg ${sizeClass}`}
      style={{ borderColor: color, boxShadow: `0 0 14px ${color}44` }}
    >
      <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden="true">
        <defs>
          <radialGradient id={`av-glow-${color.replace('#', '')}`} cx="50%" cy="62%" r="55%">
            <stop offset="0%" stopColor={color} stopOpacity="0.45" />
            <stop offset="100%" stopColor="#080b11" stopOpacity="0.1" />
          </radialGradient>
        </defs>
        <circle cx="32" cy="32" r="32" fill={`url(#av-glow-${color.replace('#', '')})`} />
        {/* Shoulders / tactical armor collar */}
        <path
          d="M12 64 C13 48, 22 44, 32 44 C42 44, 51 48, 52 64 Z"
          fill={color}
          stroke="#070a10"
          strokeWidth="2.5"
        />
        <rect x="22" y="47" width="20" height="17" rx="3" fill="#141c29" stroke="#070a10" strokeWidth="1.8" />
        {/* Head */}
        <circle cx="32" cy="30" r="14" fill="#f1c27d" stroke="#070a10" strokeWidth="2.5" />
        {/* Ballistic helmet */}
        <path
          d="M16 31 C16 14, 24 10, 32 10 C40 10, 48 14, 48 29 L43 30 L21 30 Z"
          fill="#1f2937"
          stroke="#070a10"
          strokeWidth="2.5"
        />
        {/* Helmet color stripe */}
        <rect x="28" y="10.5" width="8" height="13" rx="2" fill={color} stroke="#070a10" strokeWidth="1.4" />
        {/* Ear comm */}
        <rect x="16" y="26" width="6" height="10" rx="2" fill="#111827" stroke="#070a10" strokeWidth="1.6" />
        {/* Glowing visor */}
        <rect x="27" y="24" width="18" height="9" rx="3.2" fill="#090d16" stroke="#070a10" strokeWidth="1.8" />
        <rect x="30" y="26.5" width="12.5" height="4.2" rx="1.5" fill="#22e0ff" />
        <path d="M32 26.5 L35.5 26.5 L33.5 30.7 L30.5 30.7 Z" fill="#ffffff" opacity="0.85" />
      </svg>
    </span>
  );
}

interface FighterAvatarButtonProps {
  nick: string;
  colorIndex: number;
  onClick: () => void;
}

export function FighterAvatarButton({ nick, colorIndex, onClick }: FighterAvatarButtonProps) {
  const color = PCOLORS[colorIndex]?.c ?? '#ffb020';
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex min-h-[38px] max-w-[128px] cursor-pointer items-center gap-2 rounded-full border border-white/15 bg-[#0a0f18]/78 py-0.5 pl-0.5 pr-2.5 text-left backdrop-blur-md transition-all hover:border-white/35 hover:bg-[#101827]/90 active:scale-[0.98] sm:min-h-[44px] sm:max-w-[210px] sm:gap-2.5 sm:py-1 sm:pl-1 sm:pr-3.5"
    >
      <FighterAvatarCircle color={color} sizeClass="h-8 w-8 sm:h-10 sm:w-10" />
      <span className="truncate font-display text-xs font-bold tracking-wide text-white group-hover:text-[var(--amber)] sm:text-base">
        {nick || 'Oyuncu'}
      </span>
    </button>
  );
}

interface ProfileEditorModalProps {
  t: TranslationDict;
  nick: string;
  colorIndex: number;
  onSave: (nick: string, colorIndex: number) => void;
  onClose: () => void;
}

export function ProfileEditorModal({
  t,
  nick,
  colorIndex,
  onSave,
  onClose,
}: ProfileEditorModalProps) {
  const [draftNick, setDraftNick] = useState(nick);
  const [draftColor, setDraftColor] = useState(colorIndex);
  const colorHex = PCOLORS[draftColor]?.c ?? '#ffb020';

  const handleSave = () => {
    const clean = draftNick.trim().slice(0, 16) || generateRandomNick();
    onSave(clean, draftColor);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm space-y-4 rounded-2xl border border-white/15 bg-[#0b101a]/96 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold tracking-wider text-[var(--amber)]">
            {t.profileTitle}
          </h2>
          <Button
            variant="ghost"
            size="sm"
            className="min-h-[40px] min-w-[40px] px-2"
            onClick={onClose}
            aria-label={t.close}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <FighterPreview color={colorHex} name={draftNick} weapon="rifle" />

        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold tracking-wider text-[var(--muted-foreground)]">
            {t.nickLabel}
          </label>
          <div className="flex gap-2">
            <input
              value={draftNick}
              maxLength={16}
              onChange={(e) => setDraftNick(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSave();
              }}
              className="min-h-[44px] flex-1 rounded-xl border border-white/15 bg-[#070a10] px-3 text-base font-medium text-white outline-none focus:border-[var(--cyan)] sm:text-sm"
            />
            <Button
              variant="secondary"
              size="sm"
              className="min-h-[44px] min-w-[44px] px-2.5"
              title={t.randomName}
              onClick={() => setDraftNick(generateRandomNick())}
            >
              <Dices className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold tracking-wider text-[var(--muted-foreground)]">
            {t.colorLabel}
          </div>
          <div className="grid grid-cols-6 gap-2">
            {PCOLORS.map((col, idx) => (
              <button
                key={col.n}
                type="button"
                title={col.n}
                onClick={() => setDraftColor(idx)}
                className={`h-11 rounded-xl border-2 transition-transform cursor-pointer ${
                  draftColor === idx
                    ? 'scale-105 border-white shadow-[0_0_12px_rgba(255,255,255,0.4)]'
                    : 'border-transparent opacity-80 hover:opacity-100'
                }`}
                style={{ backgroundColor: col.c }}
              />
            ))}
          </div>
        </div>

        <div className="flex gap-2 pt-1">
          <Button size="lg" className="flex-1 whitespace-nowrap" onClick={handleSave}>
            {t.save}
          </Button>
          <Button variant="secondary" size="lg" className="whitespace-nowrap" onClick={onClose}>
            {t.close}
          </Button>
        </div>
      </div>
    </div>
  );
}
