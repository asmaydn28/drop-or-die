'use client';

import { Flame, Gamepad2, HelpCircle, Shield, Smartphone, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { TranslationDict } from '@/i18n/tr';

interface HowToPlayModalProps {
  t: TranslationDict;
  onClose: () => void;
}

export function HowToPlayModal({ t, onClose }: HowToPlayModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="max-h-[88dvh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/15 bg-[#0b101a]/96 p-5 shadow-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
          <div className="flex items-center gap-2 font-display text-lg font-bold tracking-widest text-[var(--amber)]">
            <HelpCircle className="h-5 w-5" />
            <span>{t.howToPlayTitle}</span>
          </div>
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

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5 rounded-xl border border-white/10 bg-[#070a10]/90 p-3.5">
            <div className="flex items-center gap-1.5 font-display text-xs font-bold tracking-wider text-white">
              <Shield className="h-4 w-4 shrink-0 text-[var(--amber)]" />
              <span>{t.howGoalTitle}</span>
            </div>
            <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">{t.howGoalDesc}</p>
          </div>

          <div className="space-y-1.5 rounded-xl border border-white/10 bg-[#070a10]/90 p-3.5">
            <div className="flex items-center gap-1.5 font-display text-xs font-bold tracking-wider text-white">
              <Flame className="h-4 w-4 shrink-0 text-[var(--flame)]" />
              <span>{t.howCombatTitle}</span>
            </div>
            <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">{t.howCombatDesc}</p>
          </div>

          <div className="space-y-1.5 rounded-xl border border-white/10 bg-[#070a10]/90 p-3.5">
            <div className="flex items-center gap-1.5 font-display text-xs font-bold tracking-wider text-white">
              <Shield className="h-4 w-4 shrink-0 text-[var(--cyan)]" />
              <span>{t.howTeamTitle}</span>
            </div>
            <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">{t.howTeamDesc}</p>
          </div>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 rounded-xl border border-[var(--cyan)]/25 bg-[#070a10]/90 p-3.5">
            <div className="flex items-center gap-1.5 font-display text-xs font-bold tracking-wider text-[var(--cyan)]">
              <Gamepad2 className="h-4 w-4 shrink-0" />
              <span>{t.howControlsPcTitle}</span>
            </div>
            <p className="text-xs leading-relaxed text-white/80">{t.howControlsPcDesc}</p>
          </div>

          <div className="space-y-1.5 rounded-xl border border-[var(--amber)]/25 bg-[#070a10]/90 p-3.5">
            <div className="flex items-center gap-1.5 font-display text-xs font-bold tracking-wider text-[var(--amber)]">
              <Smartphone className="h-4 w-4 shrink-0" />
              <span>{t.howControlsMobileTitle}</span>
            </div>
            <p className="text-xs leading-relaxed text-white/80">{t.howControlsMobileDesc}</p>
          </div>
        </div>

        <div className="mt-5 flex justify-end">
          <Button size="lg" className="min-w-[120px] whitespace-nowrap" onClick={onClose}>
            {t.close}
          </Button>
        </div>
      </div>
    </div>
  );
}
