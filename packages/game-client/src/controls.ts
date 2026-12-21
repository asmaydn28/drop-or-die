import { clamp } from '@drop-or-die/game-core';

export type TouchMode = 'auto' | 'on' | 'off';
export type ControlSize = 'sm' | 'md' | 'lg';

export interface ControlSettings {
  touchMode: TouchMode;
  controlSize: ControlSize;
  opacity: number;
  leftHanded: boolean;
  aimSensitivity: number;
  deadzone: number;
  autoFire: boolean;
  haptics: boolean;
}

export const DEFAULT_CONTROL_SETTINGS: ControlSettings = {
  touchMode: 'auto',
  controlSize: 'md',
  opacity: 0.78,
  leftHanded: false,
  aimSensitivity: 1.0,
  deadzone: 0.15,
  autoFire: true,
  haptics: true,
};

export function sanitizeControlSettings(raw: Partial<ControlSettings> | null | undefined): ControlSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_CONTROL_SETTINGS };
  }
  const touchMode: TouchMode =
    raw.touchMode === 'on' || raw.touchMode === 'off' || raw.touchMode === 'auto'
      ? raw.touchMode
      : DEFAULT_CONTROL_SETTINGS.touchMode;
  const controlSize: ControlSize =
    raw.controlSize === 'sm' || raw.controlSize === 'md' || raw.controlSize === 'lg'
      ? raw.controlSize
      : DEFAULT_CONTROL_SETTINGS.controlSize;
  const opacity = Number.isFinite(raw.opacity)
    ? clamp(Number(raw.opacity), 0.35, 1)
    : DEFAULT_CONTROL_SETTINGS.opacity;
  const aimSensitivity = Number.isFinite(raw.aimSensitivity)
    ? clamp(Number(raw.aimSensitivity), 0.6, 1.8)
    : DEFAULT_CONTROL_SETTINGS.aimSensitivity;
  const deadzone = Number.isFinite(raw.deadzone)
    ? clamp(Number(raw.deadzone), 0.08, 0.32)
    : DEFAULT_CONTROL_SETTINGS.deadzone;

  return {
    touchMode,
    controlSize,
    opacity,
    leftHanded: typeof raw.leftHanded === 'boolean' ? raw.leftHanded : DEFAULT_CONTROL_SETTINGS.leftHanded,
    aimSensitivity,
    deadzone,
    autoFire: typeof raw.autoFire === 'boolean' ? raw.autoFire : DEFAULT_CONTROL_SETTINGS.autoFire,
    haptics: typeof raw.haptics === 'boolean' ? raw.haptics : DEFAULT_CONTROL_SETTINGS.haptics,
  };
}

/**
 * Sıfır-GC paylaşılan dokunmatik girdi durumu.
 * React state/Zustand üzerinden DEĞİL, doğrudan ref ile 60 Hz motor tarafından okunur.
 */
export interface TouchInputSource {
  moveActive: boolean;
  moveX: number; // -1..1
  moveY: number; // -1..1
  moveJumpArmed: boolean;
  aimActive: boolean;
  aimX: number; // -1..1
  aimY: number; // -1..1
  edgeJump: boolean;
  edgePunch: boolean;
  edgePick: boolean;
  edgeRoll: boolean;
  manualFire: boolean;
  lastTouchAt: number;
}

export function createTouchInputSource(): TouchInputSource {
  return {
    moveActive: false,
    moveX: 0,
    moveY: 0,
    moveJumpArmed: true,
    aimActive: false,
    aimX: 0,
    aimY: 0,
    edgeJump: false,
    edgePunch: false,
    edgePick: false,
    edgeRoll: false,
    manualFire: false,
    lastTouchAt: 0,
  };
}

export function resetTouchInputSource(src: TouchInputSource): void {
  src.moveActive = false;
  src.moveX = 0;
  src.moveY = 0;
  src.moveJumpArmed = true;
  src.aimActive = false;
  src.aimX = 0;
  src.aimY = 0;
  src.edgeJump = false;
  src.edgePunch = false;
  src.edgePick = false;
  src.edgeRoll = false;
  src.manualFire = false;
}

export interface ComputedTouchInput {
  mx: number;
  down: boolean;
  jump: boolean;
  punch: boolean;
  pick: boolean;
  roll: boolean;
  fire: boolean;
  aim: number;
  aimMode: 'stick' | 'auto' | 'none';
}

export const JUMP_UP_THRESHOLD = -0.68;
export const JUMP_REARM_THRESHOLD = -0.44;
export const DROP_DOWN_THRESHOLD = 0.72;
export const DROP_MAX_X = 0.62;
export const FLICK_ROLL_SPEED = 4.6; // normalized stick units/sec
export const DOUBLE_TAP_ROLL_MS = 280;

/**
 * Sol hareket analoğu güncellenirken yukarı itişle zıplama kenar tetiğini ve
 * hızlı dışa savurma (flick) ile takla tetiğini günceller.
 */
export function updateMoveStickState(
  src: TouchInputSource,
  nx: number,
  ny: number,
  prevX: number,
  dtSec: number,
): void {
  src.moveX = clamp(nx, -1, 1);
  src.moveY = clamp(ny, -1, 1);
  src.moveActive = true;

  // Yukarı itiş: tek seferlik zıpla kenar tetiği (parmak kaldırılmadan ateş+zıplama)
  if (src.moveY <= JUMP_UP_THRESHOLD && src.moveJumpArmed) {
    src.edgeJump = true;
    src.moveJumpArmed = false;
  } else if (src.moveY >= JUMP_REARM_THRESHOLD) {
    src.moveJumpArmed = true;
  }

  // Yatay dışa flick: hızlı çekişte takla tetiği
  if (dtSec > 0.004 && dtSec < 0.08) {
    const vx = (src.moveX - prevX) / dtSec;
    if (Math.abs(src.moveX) >= 0.88 && Math.abs(vx) >= FLICK_ROLL_SPEED && Math.sign(vx) === Math.sign(src.moveX)) {
      src.edgeRoll = true;
    }
  }
}

export function computeTouchInput(
  src: TouchInputSource,
  settings: ControlSettings,
): ComputedTouchInput {
  const dz = settings.deadzone;
  let mx = 0;
  if (src.moveActive && Math.abs(src.moveX) > dz) {
    const scaled = ((Math.abs(src.moveX) - dz) / Math.max(0.1, 1 - dz)) * Math.sign(src.moveX);
    mx = clamp(scaled * 1.18, -1, 1);
  }

  const down =
    src.moveActive && src.moveY >= DROP_DOWN_THRESHOLD && Math.abs(src.moveX) < DROP_MAX_X;

  const aimMag = Math.hypot(src.aimX, src.aimY);
  let aimMode: 'stick' | 'auto' | 'none' = 'none';
  let aim = 0;
  let fire = src.manualFire;

  if (src.aimActive) {
    const scaledMag = aimMag * settings.aimSensitivity;
    if (scaledMag > dz) {
      aimMode = 'stick';
      aim = Math.atan2(src.aimY, src.aimX);
      if (settings.autoFire) fire = true;
    } else {
      aimMode = 'auto';
      if (settings.autoFire) fire = true;
    }
  }

  return {
    mx,
    down,
    jump: src.edgeJump,
    punch: src.edgePunch,
    pick: src.edgePick,
    roll: src.edgeRoll,
    fire,
    aim,
    aimMode,
  };
}

/**
 * Ekran boyutuna ve kullanıcı seçimine göre sanal analog yarıçapını (px) hesaplar.
 * iPhone SE (667x375), iPhone 11/13 (844x390), Pro Max (932x430) ve iPad'e uyum sağlar.
 */
export function getStickRadiusPx(size: ControlSize, viewW: number, viewH: number): number {
  const vmin = Math.min(Math.max(320, viewW), Math.max(320, viewH));
  const mult = size === 'sm' ? 0.86 : size === 'lg' ? 1.16 : 1.0;
  return Math.round(clamp(vmin * 0.148 * mult, 46, 86));
}

export function getActionButtonSizePx(size: ControlSize, viewW: number, viewH: number): number {
  const vmin = Math.min(Math.max(320, viewW), Math.max(320, viewH));
  const mult = size === 'sm' ? 0.88 : size === 'lg' ? 1.15 : 1.0;
  return Math.round(clamp(vmin * 0.14 * mult, 46, 72));
}

/**
 * Dokunmatik cihaz algılama: `(pointer: coarse)` önceliklidir, böylece
 * dokunmatik ekranlı dizüstü bilgisayarlarda yanlışlıkla mobil arayüz açılmaz.
 */
export function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) {
      return true;
    }
    if (window.matchMedia && window.matchMedia('(any-pointer: coarse)').matches && window.innerWidth <= 980) {
      return true;
    }
  } catch {
    // matchMedia erişilemezse güvenli geri dönüş
  }
  return false;
}

export type HapticKind = 'light' | 'medium' | 'heavy';

/**
 * Android cihazlarda hafif/orta/güçlü titreşim geri bildirimi.
 * iOS Safari vibrate desteklemediği için sessizce yoksayılır.
 */
export function triggerHaptic(kind: HapticKind, enabled: boolean): void {
  if (!enabled || typeof navigator === 'undefined') return;
  if (typeof navigator.vibrate !== 'function') return;
  try {
    if (kind === 'light') {
      navigator.vibrate(12);
    } else if (kind === 'medium') {
      navigator.vibrate(28);
    } else {
      navigator.vibrate([32, 22, 48]);
    }
  } catch {
    // İzin yoksa sessizce atla
  }
}
