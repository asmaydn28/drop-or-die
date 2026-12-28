'use client';

import { useState } from 'react';
import { Move, RotateCcw, X } from 'lucide-react';
import {
  DEFAULT_CONTROL_SETTINGS,
  type ControlSettings,
  type ControlSize,
  type FxQualityMode,
  type TouchMode,
} from '@drop-or-die/game-client';
import { PWAInstallButton } from '@/components/pwa-controls';
import { Button } from '@/components/ui/button';
import type { Locale } from '@/i18n';
import type { TranslationDict } from '@/i18n/tr';

interface SettingsDrawerProps {
  t: TranslationDict;
  locale: Locale;
  controlSettings: ControlSettings;
  fxQuality: FxQualityMode;
  soundEnabled: boolean;
  musicEnabled: boolean;
  onChangeControls: (next: ControlSettings) => void;
  onChangeFx: (mode: FxQualityMode) => void;
  onToggleSound: () => void;
  onToggleMusic: () => void;
  onToggleLocale: () => void;
  onOpenLayoutEditor?: () => void;
  onClose: () => void;
}

export function SettingsDrawer({
  t,
  locale,
  controlSettings,
  fxQuality,
  soundEnabled,
  musicEnabled,
  onChangeControls,
  onChangeFx,
  onToggleSound,
  onToggleMusic,
  onToggleLocale,
  onOpenLayoutEditor,
  onClose,
}: SettingsDrawerProps) {
  const [tab, setTab] = useState<'controls' | 'display'>('controls');

  const update = <K extends keyof ControlSettings>(key: K, value: ControlSettings[K]) => {
    onChangeControls({ ...controlSettings, [key]: value });
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl border border-white/15 bg-[#0c111b]/95 p-5 shadow-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
          <h2 className="font-display text-lg font-bold tracking-wider text-white">{t.settings}</h2>
          <Button variant="ghost" size="sm" onClick={onClose} className="min-h-[44px] min-w-[44px]">
            <X className="h-5 w-5" />
          </Button>
        </div>

        {/* Sekmeler */}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setTab('controls')}
            className={`min-h-[44px] rounded-lg border font-display text-xs font-bold tracking-wider cursor-pointer ${
              tab === 'controls'
                ? 'border-[var(--cyan)] bg-[var(--cyan)]/15 text-[var(--cyan)]'
                : 'border-white/10 bg-[#080b11] text-[var(--muted-foreground)]'
            }`}
          >
            {t.tabControls}
          </button>
          <button
            type="button"
            onClick={() => setTab('display')}
            className={`min-h-[44px] rounded-lg border font-display text-xs font-bold tracking-wider cursor-pointer ${
              tab === 'display'
                ? 'border-[var(--amber)] bg-[var(--amber)]/15 text-[var(--amber)]'
                : 'border-white/10 bg-[#080b11] text-[var(--muted-foreground)]'
            }`}
          >
            {t.tabDisplay}
          </button>
        </div>

        {tab === 'controls' ? (
          <div className="mt-4 space-y-3.5 text-xs">
            {/* Dokunmatik Mod */}
            <div className="space-y-1.5">
              <div className="font-semibold text-[var(--muted-foreground)]">{t.touchMode}</div>
              <div className="grid grid-cols-3 gap-2">
                {(['auto', 'on', 'off'] as TouchMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => update('touchMode', m)}
                    className={`min-h-[44px] rounded-lg border font-bold cursor-pointer ${
                      controlSettings.touchMode === m
                        ? 'border-[var(--cyan)] bg-[var(--cyan)]/15 text-white'
                        : 'border-white/10 bg-[#080b11] text-[var(--muted-foreground)]'
                    }`}
                  >
                    {m === 'auto' ? t.touchAuto : m === 'on' ? t.touchOn : t.touchOff}
                  </button>
                ))}
              </div>
            </div>

            {/* Buton Boyutu */}
            <div className="space-y-1.5">
              <div className="font-semibold text-[var(--muted-foreground)]">{t.controlSize}</div>
              <div className="grid grid-cols-3 gap-2">
                {(['sm', 'md', 'lg'] as ControlSize[]).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => update('controlSize', sz)}
                    className={`min-h-[44px] rounded-lg border font-display font-bold cursor-pointer ${
                      controlSettings.controlSize === sz
                        ? 'border-[var(--amber)] bg-[var(--amber)]/15 text-[var(--amber)]'
                        : 'border-white/10 bg-[#080b11] text-[var(--muted-foreground)]'
                    }`}
                  >
                    {sz === 'sm' ? t.sizeSm : sz === 'md' ? t.sizeMd : t.sizeLg}
                  </button>
                ))}
              </div>
            </div>

            {/* Slider'lar */}
            <label className="block space-y-1">
              <div className="flex justify-between font-semibold text-[var(--muted-foreground)]">
                <span>{t.opacity}</span>
                <span className="text-white">{Math.round(controlSettings.opacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.25}
                max={1}
                step={0.05}
                value={controlSettings.opacity}
                onChange={(e) => update('opacity', Number(e.target.value))}
                className="h-9 w-full accent-[var(--amber)]"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between font-semibold text-[var(--muted-foreground)]">
                <span>{t.aimSensitivity}</span>
                <span className="text-white">{controlSettings.aimSensitivity.toFixed(1)}×</span>
              </div>
              <input
                type="range"
                min={0.6}
                max={1.8}
                step={0.1}
                value={controlSettings.aimSensitivity}
                onChange={(e) => update('aimSensitivity', Number(e.target.value))}
                className="h-9 w-full accent-[var(--cyan)]"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between font-semibold text-[var(--muted-foreground)]">
                <span>{t.deadzone}</span>
                <span className="text-white">{Math.round(controlSettings.deadzone * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.08}
                max={0.32}
                step={0.02}
                value={controlSettings.deadzone}
                onChange={(e) => update('deadzone', Number(e.target.value))}
                className="h-9 w-full accent-[var(--cyan)]"
              />
            </label>

            {/* Toggle butonları */}
            <div className="grid grid-cols-1 gap-2 pt-1">
              {(
                [
                  ['leftHanded', t.leftHanded],
                  ['autoFire', t.autoFire],
                  ['aimAssist', t.aimAssist],
                  ['haptics', t.haptics],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => update(key, !controlSettings[key])}
                  className="flex min-h-[44px] items-center justify-between rounded-lg border border-white/10 bg-[#080b11] px-3 font-semibold text-white cursor-pointer"
                >
                  <span>{label}</span>
                  <span
                    className={`rounded px-2 py-0.5 font-display text-[11px] font-bold ${
                      controlSettings[key]
                        ? 'bg-[var(--acid)]/20 text-[var(--acid)]'
                        : 'bg-white/10 text-[var(--muted-foreground)]'
                    }`}
                  >
                    {controlSettings[key] ? t.soundOn : t.soundOff}
                  </span>
                </button>
              ))}
            </div>

            {onOpenLayoutEditor && (
              <Button
                variant="cyan"
                className="w-full min-h-[44px]"
                onClick={() => {
                  onClose();
                  onOpenLayoutEditor();
                }}
              >
                <Move className="h-4 w-4" />
                {t.editLayout}
              </Button>
            )}

            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="secondary"
                className="w-full"
                onClick={() =>
                  onChangeControls({
                    ...DEFAULT_CONTROL_SETTINGS,
                    layoutOffsets: controlSettings.layoutOffsets,
                  })
                }
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {t.resetSettings}
              </Button>
              <Button
                variant="secondary"
                className="w-full"
                disabled={!controlSettings.layoutOffsets}
                onClick={() => {
                  const next: ControlSettings = { ...controlSettings };
                  delete next.layoutOffsets;
                  onChangeControls(next);
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {t.resetLayout}
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-3.5 text-xs">
            <div className="space-y-1.5">
              <div className="font-semibold text-[var(--muted-foreground)]">{t.fxQuality}</div>
              <div className="grid grid-cols-3 gap-2">
                {(['auto', 'high', 'low'] as FxQualityMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onChangeFx(m)}
                    className={`min-h-[44px] rounded-lg border font-bold cursor-pointer ${
                      fxQuality === m
                        ? 'border-[var(--amber)] bg-[var(--amber)]/15 text-[var(--amber)]'
                        : 'border-white/10 bg-[#080b11] text-[var(--muted-foreground)]'
                    }`}
                  >
                    {m === 'auto' ? t.fxAuto : m === 'high' ? t.fxHigh : t.fxLow}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => update('screenShake', !controlSettings.screenShake)}
              className="flex min-h-[44px] w-full items-center justify-between rounded-lg border border-white/10 bg-[#080b11] px-3 font-semibold text-white cursor-pointer"
            >
              <span>{t.screenShake}</span>
              <span
                className={`rounded px-2 py-0.5 font-display text-[11px] font-bold ${
                  controlSettings.screenShake
                    ? 'bg-[var(--amber)]/20 text-[var(--amber)]'
                    : 'bg-white/10 text-[var(--muted-foreground)]'
                }`}
              >
                {controlSettings.screenShake ? t.soundOn : t.soundOff}
              </span>
            </button>

            <button
              type="button"
              onClick={() => update('screenFlash', !controlSettings.screenFlash)}
              className="flex min-h-[44px] w-full items-center justify-between rounded-lg border border-white/10 bg-[#080b11] px-3 font-semibold text-white cursor-pointer"
            >
              <span>{t.screenFlash}</span>
              <span
                className={`rounded px-2 py-0.5 font-display text-[11px] font-bold ${
                  controlSettings.screenFlash
                    ? 'bg-[var(--amber)]/20 text-[var(--amber)]'
                    : 'bg-white/10 text-[var(--muted-foreground)]'
                }`}
              >
                {controlSettings.screenFlash ? t.soundOn : t.soundOff}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleSound}
              className="flex min-h-[44px] w-full items-center justify-between rounded-lg border border-white/10 bg-[#080b11] px-3 font-semibold text-white cursor-pointer"
            >
              <span>{t.sound}</span>
              <span
                className={`rounded px-2 py-0.5 font-display text-[11px] font-bold ${
                  soundEnabled
                    ? 'bg-[var(--acid)]/20 text-[var(--acid)]'
                    : 'bg-white/10 text-[var(--muted-foreground)]'
                }`}
              >
                {soundEnabled ? t.soundOn : t.soundOff}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleMusic}
              className="flex min-h-[44px] w-full items-center justify-between rounded-lg border border-white/10 bg-[#080b11] px-3 font-semibold text-white cursor-pointer"
            >
              <span>{t.music}</span>
              <span
                className={`rounded px-2 py-0.5 font-display text-[11px] font-bold ${
                  musicEnabled && soundEnabled
                    ? 'bg-[var(--cyan)]/20 text-[var(--cyan)]'
                    : 'bg-white/10 text-[var(--muted-foreground)]'
                }`}
              >
                {musicEnabled
                  ? soundEnabled
                    ? t.soundOn
                    : t.musicLinkedOff
                  : t.soundOff}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleLocale}
              className="flex min-h-[44px] w-full items-center justify-between rounded-lg border border-white/10 bg-[#080b11] px-3 font-semibold text-white cursor-pointer"
            >
              <span>{t.language}</span>
              <span className="rounded bg-[var(--cyan)]/20 px-2 py-0.5 font-display text-[11px] font-bold text-[var(--cyan)]">
                {locale.toUpperCase()}
              </span>
            </button>

            <PWAInstallButton t={t} fullWidth />
          </div>
        )}
      </div>
    </div>
  );
}
