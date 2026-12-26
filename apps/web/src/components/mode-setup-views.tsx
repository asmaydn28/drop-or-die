'use client';

import { ArrowLeft, Play, Shuffle, Users, Zap } from 'lucide-react';
import { MAPS } from '@drop-or-die/game-core';
import {
  ALLOWED_WINS,
  TEAMS,
  type BotLevel,
  type TargetWinsOption,
  type TeamId,
} from '@drop-or-die/shared';
import { ArenaThumbnail } from '@/components/arena-preview';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { TranslationDict } from '@/i18n/tr';

interface QuickMatchSetupViewProps {
  t: TranslationDict;
  targetWins: TargetWinsOption;
  teamMode: boolean;
  playerTeam: TeamId;
  quickMapIdx: number; // -1 = random, 0..3 = specific map
  onChangeTargetWins: (wins: TargetWinsOption) => void;
  onChangeTeamMode: (teamMode: boolean) => void;
  onChangePlayerTeam: (team: TeamId) => void;
  onChangeQuickMapIdx: (idx: number) => void;
  onFindMatch: () => void;
  onBack: () => void;
}

export function QuickMatchSetupView({
  t,
  targetWins,
  teamMode,
  playerTeam,
  quickMapIdx,
  onChangeTargetWins,
  onChangeTeamMode,
  onChangePlayerTeam,
  onChangeQuickMapIdx,
  onFindMatch,
  onBack,
}: QuickMatchSetupViewProps) {
  return (
    <main className="relative z-10 flex min-h-dvh w-full flex-col justify-center px-4 pb-6 pt-[calc(max(0.75rem,env(safe-area-inset-top))+4rem)]">
      <div className="animate-menu-rise mx-auto w-full max-w-3xl space-y-4">
        <div className="flex items-center gap-3">
          <Button
            variant="secondary"
            size="sm"
            onClick={onBack}
            className="min-h-[44px] min-w-[44px] bg-[#0a0f18]/80 backdrop-blur-md"
            title={t.backHome}
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <h1 className="font-display text-2xl font-bold tracking-wider text-[var(--amber)] drop-shadow sm:text-3xl">
            {t.quickSetupTitle}
          </h1>
        </div>

        <Card className="space-y-4 border-white/15 bg-[#0a0f18]/82 p-4 backdrop-blur-md sm:p-5">
          {/* Tur + Oyun Modu */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold tracking-wider text-[var(--muted-foreground)]">
                {t.targetWins}
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {ALLOWED_WINS.map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => onChangeTargetWins(w)}
                    className={`min-h-[44px] cursor-pointer rounded-xl border font-display text-sm font-bold tabular-nums transition-colors ${
                      targetWins === w
                        ? 'border-[var(--amber)] bg-[var(--amber)]/18 text-[var(--amber)]'
                        : 'border-white/10 bg-[#070a10]/90 text-[var(--muted-foreground)] hover:border-white/25 hover:text-white'
                    }`}
                  >
                    {w}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold tracking-wider text-[var(--muted-foreground)]">
                {t.gameModeLabel}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onChangeTeamMode(false)}
                  className={`min-h-[44px] cursor-pointer whitespace-nowrap rounded-xl border font-display text-xs font-bold tracking-wider transition-colors ${
                    !teamMode
                      ? 'border-[var(--amber)] bg-[var(--amber)]/18 text-[var(--amber)]'
                      : 'border-white/10 bg-[#070a10]/90 text-[var(--muted-foreground)] hover:border-white/25 hover:text-white'
                  }`}
                >
                  {t.modeFfa}
                </button>
                <button
                  type="button"
                  onClick={() => onChangeTeamMode(true)}
                  className={`min-h-[44px] cursor-pointer whitespace-nowrap rounded-xl border font-display text-xs font-bold tracking-wider transition-colors ${
                    teamMode
                      ? 'border-[var(--cyan)] bg-[var(--cyan)]/18 text-[var(--cyan)]'
                      : 'border-white/10 bg-[#070a10]/90 text-[var(--muted-foreground)] hover:border-white/25 hover:text-white'
                  }`}
                >
                  {t.modeTeam}
                </button>
              </div>
            </div>
          </div>

          {/* Takım seçimi (sadece Takımlı modda) */}
          {teamMode && (
            <div className="space-y-2 rounded-xl border border-white/10 bg-[#070a10]/70 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold tracking-wider text-[var(--muted-foreground)]">
                  {t.teamLabel}
                </span>
                <span className="text-[10px] font-medium text-[var(--cyan)]/85">
                  {t.friendlyFireOff}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {([0, 1] as TeamId[]).map((tid) => {
                  const info = TEAMS[tid];
                  const selected = playerTeam === tid;
                  return (
                    <button
                      key={tid}
                      type="button"
                      onClick={() => onChangePlayerTeam(tid)}
                      className={`flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border-2 font-display text-xs font-bold tracking-wider transition-all ${
                        selected
                          ? 'text-white shadow-md'
                          : 'border-white/10 bg-[#0b101a] text-white/60 hover:text-white'
                      }`}
                      style={
                        selected
                          ? { borderColor: info.color, backgroundColor: `${info.color}28` }
                          : undefined
                      }
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: info.color }}
                      />
                      {tid === 0 ? t.teamBlue : t.teamRed}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Harita seçimi (Rastgele + 4 arena önizleme kartı, boyut ibaresiz) */}
          <div className="space-y-2">
            <div className="text-[11px] font-semibold tracking-wider text-[var(--muted-foreground)]">
              {t.mapGalleryLabel}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              <button
                type="button"
                onClick={() => onChangeQuickMapIdx(-1)}
                className={`group flex min-h-[92px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 p-2 transition-all ${
                  quickMapIdx === -1
                    ? 'border-[var(--amber)] bg-[var(--amber)]/16 text-[var(--amber)]'
                    : 'border-white/10 bg-[#070a10]/90 text-white/75 hover:border-white/30'
                }`}
              >
                <Shuffle className="h-5 w-5" />
                <span className="font-display text-xs font-bold tracking-wider">
                  {t.randomMap}
                </span>
              </button>

              {MAPS.map((m, idx) => {
                const selected = quickMapIdx === idx;
                return (
                  <button
                    key={m.name}
                    type="button"
                    onClick={() => onChangeQuickMapIdx(idx)}
                    className={`group overflow-hidden rounded-xl border-2 text-left transition-all cursor-pointer ${
                      selected
                        ? 'border-[var(--amber)] bg-[var(--amber)]/14 shadow-lg'
                        : 'border-white/10 bg-[#070a10]/90 hover:border-white/30'
                    }`}
                  >
                    <div className="relative h-14 w-full overflow-hidden border-b border-white/10 sm:h-16">
                      <ArenaThumbnail
                        mapIdx={idx}
                        showGeometryOverlay={false}
                        className="h-full w-full transition-transform duration-300 group-hover:scale-105"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-1 px-2 py-1.5">
                      <span
                        className={`truncate font-display text-[11px] font-bold tracking-wider ${
                          selected ? 'text-[var(--amber)]' : 'text-white'
                        }`}
                      >
                        {m.name}
                      </span>
                      {m.w >= 2000 && (
                        <span className="shrink-0 font-display text-[8px] font-bold text-[var(--cyan)]">
                          ★
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <Button
            size="lg"
            onClick={onFindMatch}
            className="min-h-[52px] w-full whitespace-nowrap bg-[var(--amber)] font-display text-base font-bold tracking-wider text-[#080b11] shadow-[0_8px_28px_rgba(255,176,32,0.28)] hover:bg-[#ffc147]"
          >
            <Zap className="h-5 w-5" />
            {t.findMatch}
          </Button>
        </Card>
      </div>
    </main>
  );
}

interface BotMatchSetupViewProps {
  t: TranslationDict;
  mapIdx: number;
  targetWins: TargetWinsOption;
  teamMode: boolean;
  playerTeam: TeamId;
  allyBotCount: number;
  botCount: number;
  botLevel: BotLevel;
  onChangeMapIdx: (idx: number) => void;
  onChangeTargetWins: (wins: TargetWinsOption) => void;
  onChangeTeamMode: (teamMode: boolean) => void;
  onChangePlayerTeam: (team: TeamId) => void;
  onChangeAllyBotCount: (count: number) => void;
  onChangeBotCount: (count: number) => void;
  onChangeBotLevel: (level: BotLevel) => void;
  onStartMatch: () => void;
  onBack: () => void;
}

export function BotMatchSetupView({
  t,
  mapIdx,
  targetWins,
  teamMode,
  playerTeam,
  allyBotCount,
  botCount,
  botLevel,
  onChangeMapIdx,
  onChangeTargetWins,
  onChangeTeamMode,
  onChangePlayerTeam,
  onChangeAllyBotCount,
  onChangeBotCount,
  onChangeBotLevel,
  onStartMatch,
  onBack,
}: BotMatchSetupViewProps) {
  return (
    <main className="relative z-10 flex min-h-dvh w-full flex-col justify-center px-4 pb-6 pt-[calc(max(0.75rem,env(safe-area-inset-top))+4rem)]">
      <div className="animate-menu-rise mx-auto w-full max-w-3xl space-y-4">
        <div className="flex items-center gap-3">
          <Button
            variant="secondary"
            size="sm"
            onClick={onBack}
            className="min-h-[44px] min-w-[44px] bg-[#0a0f18]/80 backdrop-blur-md"
            title={t.backHome}
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <h1 className="font-display text-2xl font-bold tracking-wider text-white drop-shadow sm:text-3xl">
            {t.botSetupTitle}
          </h1>
        </div>

        <Card className="space-y-4 border-white/15 bg-[#0a0f18]/82 p-4 backdrop-blur-md sm:p-5">
          {/* Tur + Oyun Modu + Zorluk */}
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold tracking-wider text-[var(--muted-foreground)]">
                {t.targetWins}
              </div>
              <div className="grid grid-cols-4 gap-1">
                {ALLOWED_WINS.map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => onChangeTargetWins(w)}
                    className={`min-h-[44px] cursor-pointer rounded-xl border font-display text-sm font-bold tabular-nums transition-colors ${
                      targetWins === w
                        ? 'border-[var(--amber)] bg-[var(--amber)]/18 text-[var(--amber)]'
                        : 'border-white/10 bg-[#070a10]/90 text-[var(--muted-foreground)] hover:border-white/25 hover:text-white'
                    }`}
                  >
                    {w}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold tracking-wider text-[var(--muted-foreground)]">
                {t.gameModeLabel}
              </div>
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => onChangeTeamMode(false)}
                  className={`min-h-[44px] cursor-pointer whitespace-nowrap rounded-xl border font-display text-xs font-bold tracking-wider transition-colors ${
                    !teamMode
                      ? 'border-[var(--amber)] bg-[var(--amber)]/18 text-[var(--amber)]'
                      : 'border-white/10 bg-[#070a10]/90 text-[var(--muted-foreground)] hover:border-white/25 hover:text-white'
                  }`}
                >
                  {t.modeFfa}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onChangeTeamMode(true);
                    if (allyBotCount + botCount > 5) {
                      onChangeBotCount(Math.max(1, 5 - allyBotCount));
                    }
                  }}
                  className={`min-h-[44px] cursor-pointer whitespace-nowrap rounded-xl border font-display text-xs font-bold tracking-wider transition-colors ${
                    teamMode
                      ? 'border-[var(--cyan)] bg-[var(--cyan)]/18 text-[var(--cyan)]'
                      : 'border-white/10 bg-[#070a10]/90 text-[var(--muted-foreground)] hover:border-white/25 hover:text-white'
                  }`}
                >
                  {t.modeTeam}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold tracking-wider text-[var(--muted-foreground)]">
                {t.difficulty}
              </div>
              <select
                value={botLevel}
                onChange={(e) => onChangeBotLevel(e.target.value as BotLevel)}
                className="min-h-[44px] w-full rounded-xl border border-white/15 bg-[#070a10]/90 px-3 text-base font-medium text-white outline-none focus:border-[var(--cyan)] sm:text-sm"
              >
                <option value="easy">{t.easy}</option>
                <option value="normal">{t.normal}</option>
                <option value="hard">{t.hard}</option>
              </select>
            </div>
          </div>

          {/* Takım veya FFA bot sayısı */}
          {teamMode ? (
            <div className="space-y-3 rounded-xl border border-white/10 bg-[#070a10]/70 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-[var(--muted-foreground)]">
                  <Users className="h-3.5 w-3.5 text-[var(--cyan)]" />
                  <span>{t.teamLabel}</span>
                </div>
                <span className="font-display text-xs font-bold tracking-wider tabular-nums text-white">
                  {playerTeam === 0
                    ? `${1 + allyBotCount}v${botCount}`
                    : `${botCount}v${1 + allyBotCount}`}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {([0, 1] as TeamId[]).map((tid) => {
                  const info = TEAMS[tid];
                  const selected = playerTeam === tid;
                  return (
                    <button
                      key={tid}
                      type="button"
                      onClick={() => onChangePlayerTeam(tid)}
                      className={`flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border-2 font-display text-xs font-bold tracking-wider transition-all ${
                        selected
                          ? 'text-white shadow-md'
                          : 'border-white/10 bg-[#0b101a] text-white/60 hover:text-white'
                      }`}
                      style={
                        selected
                          ? { borderColor: info.color, backgroundColor: `${info.color}28` }
                          : undefined
                      }
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: info.color }}
                      />
                      {tid === 0 ? t.teamBlue : t.teamRed}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold tracking-wider text-[var(--muted-foreground)]">
                    {t.allyBotsLabel}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="secondary"
                      size="sm"
                      className="min-h-[44px] min-w-[44px]"
                      onClick={() => onChangeAllyBotCount(Math.max(0, allyBotCount - 1))}
                    >
                      −
                    </Button>
                    <span className="flex-1 text-center font-display text-lg font-bold tabular-nums text-white">
                      {allyBotCount}
                    </span>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="min-h-[44px] min-w-[44px]"
                      onClick={() => {
                        const nextAlly = Math.min(2, allyBotCount + 1);
                        onChangeAllyBotCount(nextAlly);
                        if (nextAlly + botCount > 5) {
                          onChangeBotCount(Math.max(1, 5 - nextAlly));
                        }
                      }}
                    >
                      +
                    </Button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold tracking-wider text-[var(--muted-foreground)]">
                    {t.enemyBotsLabel}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="secondary"
                      size="sm"
                      className="min-h-[44px] min-w-[44px]"
                      onClick={() => onChangeBotCount(Math.max(1, botCount - 1))}
                    >
                      −
                    </Button>
                    <span className="flex-1 text-center font-display text-lg font-bold tabular-nums text-white">
                      {botCount}
                    </span>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="min-h-[44px] min-w-[44px]"
                      onClick={() =>
                        onChangeBotCount(Math.min(Math.max(1, 5 - allyBotCount), botCount + 1))
                      }
                    >
                      +
                    </Button>
                  </div>
                </div>
              </div>
              <p className="text-[11px] font-medium text-[var(--cyan)]/90">{t.friendlyFireOff}</p>
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold tracking-wider text-[var(--muted-foreground)]">
                {t.bots}
              </div>
              <div className="flex max-w-[220px] items-center gap-1.5">
                <Button
                  variant="secondary"
                  size="sm"
                  className="min-h-[44px] min-w-[44px]"
                  onClick={() => onChangeBotCount(Math.max(1, botCount - 1))}
                >
                  −
                </Button>
                <span className="flex-1 text-center font-display text-lg font-bold tabular-nums text-white">
                  {botCount}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  className="min-h-[44px] min-w-[44px]"
                  onClick={() => onChangeBotCount(Math.min(5, botCount + 1))}
                >
                  +
                </Button>
              </div>
            </div>
          )}

          {/* Harita kartları (boyut ibaresiz!) */}
          <div className="space-y-2">
            <div className="text-[11px] font-semibold tracking-wider text-[var(--muted-foreground)]">
              {t.mapGalleryLabel}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {MAPS.map((m, idx) => {
                const selected = mapIdx === idx;
                return (
                  <button
                    key={m.name}
                    type="button"
                    onClick={() => onChangeMapIdx(idx)}
                    className={`group overflow-hidden rounded-xl border-2 text-left transition-all cursor-pointer ${
                      selected
                        ? 'border-[var(--amber)] bg-[var(--amber)]/14 shadow-lg'
                        : 'border-white/10 bg-[#070a10]/90 hover:border-white/30'
                    }`}
                  >
                    <div className="relative h-16 w-full overflow-hidden border-b border-white/10 sm:h-20">
                      <ArenaThumbnail
                        mapIdx={idx}
                        showGeometryOverlay={false}
                        className="h-full w-full transition-transform duration-300 group-hover:scale-105"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-1 px-2.5 py-1.5">
                      <span
                        className={`truncate font-display text-xs font-bold tracking-wider ${
                          selected ? 'text-[var(--amber)]' : 'text-white'
                        }`}
                      >
                        {m.name}
                      </span>
                      {m.w >= 2000 && (
                        <span className="shrink-0 font-display text-[9px] font-bold text-[var(--cyan)]">
                          {t.largeArenaHint}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <Button
            size="lg"
            onClick={onStartMatch}
            className="min-h-[52px] w-full whitespace-nowrap bg-[var(--amber)] font-display text-base font-bold tracking-wider text-[#080b11] shadow-[0_8px_28px_rgba(255,176,32,0.28)] hover:bg-[#ffc147]"
          >
            <Play className="h-5 w-5" />
            {t.startBotMatch}
          </Button>
        </Card>
      </div>
    </main>
  );
}
