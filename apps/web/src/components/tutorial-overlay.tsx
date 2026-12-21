'use client';

import { CheckCircle2, Play, RotateCcw } from 'lucide-react';
import type { TutorialAction } from '@drop-or-die/game-client/pixi';
import { Button } from '@/components/ui/button';
import type { TranslationDict } from '@/i18n/tr';

export const TUTORIAL_STEPS: readonly TutorialAction[] = [
  'move',
  'jump',
  'pick',
  'shoot',
  'punch',
  'roll',
];

interface TutorialOverlayProps {
  t: TranslationDict;
  stepIndex: number;
  done: boolean;
  isTouch: boolean;
  onSkip: () => void;
  onReplay: () => void;
  onPlayMatch: () => void;
}

export function TutorialOverlay({
  t,
  stepIndex,
  done,
  isTouch,
  onSkip,
  onReplay,
  onPlayMatch,
}: TutorialOverlayProps) {
  const step = TUTORIAL_STEPS[stepIndex] ?? 'move';

  const copy: Record<TutorialAction, { title: string; body: string }> = {
    move: { title: t.tutMoveTitle, body: isTouch ? t.tutMoveTouch : t.tutMoveDesk },
    jump: { title: t.tutJumpTitle, body: isTouch ? t.tutJumpTouch : t.tutJumpDesk },
    pick: { title: t.tutPickTitle, body: isTouch ? t.tutPickTouch : t.tutPickDesk },
    shoot: { title: t.tutShootTitle, body: isTouch ? t.tutShootTouch : t.tutShootDesk },
    punch: { title: t.tutPunchTitle, body: isTouch ? t.tutPunchTouch : t.tutPunchDesk },
    roll: { title: t.tutRollTitle, body: isTouch ? t.tutRollTouch : t.tutRollDesk },
  };

  if (done) {
    return (
      <div className="pointer-events-auto fixed inset-x-0 top-16 z-30 flex justify-center px-3">
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--acid)]/60 bg-[#0d131d]/92 px-4 py-3 shadow-xl">
          <CheckCircle2 className="h-6 w-6 text-[var(--acid)]" />
          <span className="font-display text-sm font-bold text-white">{t.tutorialDone}</span>
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={onPlayMatch} className="min-h-[44px]">
              <Play className="h-4 w-4" />
              {t.tutorialPlayMatch}
            </Button>
            <Button variant="secondary" size="sm" onClick={onReplay} className="min-h-[44px]">
              <RotateCcw className="h-4 w-4" />
              {t.tutorialReplay}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-x-0 top-14 z-30 flex justify-center px-3">
      <div className="pointer-events-auto flex max-w-md items-center gap-3 rounded-xl border border-[var(--cyan)]/60 bg-[#0d131d]/88 px-3.5 py-2 shadow-xl">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="font-display text-[10px] font-bold tracking-widest text-[var(--cyan)]">
              {t.tutorialTitle}
            </span>
            <div className="flex gap-1">
              {TUTORIAL_STEPS.map((s, idx) => (
                <span
                  key={s}
                  className={`h-1.5 w-3 rounded-full ${
                    idx < stepIndex
                      ? 'bg-[var(--acid)]'
                      : idx === stepIndex
                        ? 'bg-[var(--cyan)]'
                        : 'bg-white/15'
                  }`}
                />
              ))}
            </div>
          </div>
          <div className="font-display text-sm font-bold text-white">{copy[step].title}</div>
          <div className="text-[11px] leading-snug text-[var(--muted-foreground)]">
            {copy[step].body}
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={onSkip} className="min-h-[44px] shrink-0">
          {t.tutorialSkip}
        </Button>
      </div>
    </div>
  );
}
