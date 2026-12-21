'use client';

import { create } from 'zustand';
import {
  DEFAULT_CONTROL_SETTINGS,
  type ControlSettings,
  type FxQualityMode,
} from '@drop-or-die/game-client';
import type { BotLevel, TargetWinsOption } from '@drop-or-die/shared';
import type { Locale } from '@/i18n';

interface UiState {
  locale: Locale;
  mapIdx: number;
  botCount: number;
  botLevel: BotLevel;
  targetWins: TargetWinsOption;
  colorIndex: number;
  nick: string;
  fxQuality: FxQualityMode;
  soundEnabled: boolean;
  musicEnabled: boolean;
  controlSettings: ControlSettings;
  setLocale: (locale: Locale) => void;
  setMapIdx: (mapIdx: number) => void;
  setBotCount: (botCount: number) => void;
  setBotLevel: (botLevel: BotLevel) => void;
  setTargetWins: (targetWins: TargetWinsOption) => void;
  setColorIndex: (colorIndex: number) => void;
  setNick: (nick: string) => void;
  setFxQuality: (fxQuality: FxQualityMode) => void;
  setSoundEnabled: (soundEnabled: boolean) => void;
  setMusicEnabled: (musicEnabled: boolean) => void;
  setControlSettings: (controlSettings: ControlSettings) => void;
}

/**
 * YALNIZCA düşük sıklıklı UI/ayar durumu (60 Hz oyun durumu burada ASLA tutulmaz).
 */
export const useUiStore = create<UiState>((set) => ({
  locale: 'tr',
  mapIdx: 0,
  botCount: 3,
  botLevel: 'normal',
  targetWins: 3,
  colorIndex: 0,
  nick: 'Oyuncu',
  fxQuality: 'auto',
  soundEnabled: true,
  musicEnabled: true,
  controlSettings: { ...DEFAULT_CONTROL_SETTINGS },
  setLocale: (locale) => set({ locale }),
  setMapIdx: (mapIdx) => set({ mapIdx }),
  setBotCount: (botCount) => set({ botCount }),
  setBotLevel: (botLevel) => set({ botLevel }),
  setTargetWins: (targetWins) => set({ targetWins }),
  setColorIndex: (colorIndex) => set({ colorIndex }),
  setNick: (nick) => set({ nick }),
  setFxQuality: (fxQuality) => set({ fxQuality }),
  setSoundEnabled: (soundEnabled) => set({ soundEnabled }),
  setMusicEnabled: (musicEnabled) => set({ musicEnabled }),
  setControlSettings: (controlSettings) => set({ controlSettings }),
}));
