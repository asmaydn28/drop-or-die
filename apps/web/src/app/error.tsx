'use client';

import { Button } from '@/components/ui/button';

interface ErrorPageProps {
  reset: () => void;
}

export default function ErrorPage({ reset }: ErrorPageProps) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#080b11] p-4 text-[var(--foreground)]">
      <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#0d131d] p-6 text-center shadow-2xl">
        <h1 className="font-display text-2xl font-bold tracking-wider text-[var(--amber)]">
          DROP OR DIE
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--muted-foreground)]">
          Beklenmeyen bir hata oluştu. Arenayı yeniden yükleyebilirsin.
        </p>
        <Button size="lg" className="mt-5 w-full min-h-[44px]" onClick={reset}>
          Yeniden Dene
        </Button>
      </div>
    </main>
  );
}
