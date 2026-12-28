import { clamp } from '@drop-or-die/game-core';

export type TouchMode = 'auto' | 'on' | 'off';
export type ControlSize = 'sm' | 'md' | 'lg';
export type ControlElementKey = 'move' | 'aim' | 'pick' | 'roll' | 'jump' | 'fire';

export interface ControlOffset {
  x: number;
  y: number;
}

export type ControlLayoutOffsets = Partial<Record<ControlElementKey, ControlOffset>>;

export interface ControlSettings {
  touchMode: TouchMode;
  controlSize: ControlSize;
  opacity: number;
  leftHanded: boolean;
  aimSensitivity: number;
  deadzone: number;
  autoFire: boolean;
  aimAssist: boolean;
  haptics: boolean;
  screenShake: boolean;
  screenFlash: boolean;
  layoutOffsets?: ControlLayoutOffsets;
}

export const DEFAULT_CONTROL_SETTINGS: ControlSettings = {
  touchMode: 'auto',
  controlSize: 'md',
  opacity: 0.78,
  leftHanded: false,
  aimSensitivity: 1.0,
  deadzone: 0.15,
  autoFire: true,
  aimAssist: true,
  haptics: true,
  screenShake: true,
  screenFlash: true,
};

const CONTROL_KEYS: readonly ControlElementKey[] = ['move', 'aim', 'pick', 'roll', 'jump', 'fire'];

export function sanitizeControlOffsets(raw: unknown): ControlLayoutOffsets | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const src = raw as Record<string, unknown>;
  const out: ControlLayoutOffsets = {};
  let hasAny = false;
  for (const key of CONTROL_KEYS) {
    const val = src[key];
    if (!val || typeof val !== 'object') continue;
    const obj = val as Record<string, unknown>;
    const x = Number(obj.x);
    const y = Number(obj.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const cx = Math.round(clamp(x, -360, 360));
    const cy = Math.round(clamp(y, -320, 320));
    if (cx !== 0 || cy !== 0) {
      out[key] = { x: cx, y: cy };
      hasAny = true;
    }
  }
  return hasAny ? out : undefined;
}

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
    ? clamp(Number(raw.opacity), 0.25, 1)
    : DEFAULT_CONTROL_SETTINGS.opacity;
  const aimSensitivity = Number.isFinite(raw.aimSensitivity)
    ? clamp(Number(raw.aimSensitivity), 0.6, 1.8)
    : DEFAULT_CONTROL_SETTINGS.aimSensitivity;
  const deadzone = Number.isFinite(raw.deadzone)
    ? clamp(Number(raw.deadzone), 0.08, 0.32)
    : DEFAULT_CONTROL_SETTINGS.deadzone;
  const layoutOffsets = sanitizeControlOffsets(raw.layoutOffsets);

  const clean: ControlSettings = {
    touchMode,
    controlSize,
    opacity,
    leftHanded: typeof raw.leftHanded === 'boolean' ? raw.leftHanded : DEFAULT_CONTROL_SETTINGS.leftHanded,
    aimSensitivity,
    deadzone,
    autoFire: typeof raw.autoFire === 'boolean' ? raw.autoFire : DEFAULT_CONTROL_SETTINGS.autoFire,
    aimAssist: typeof raw.aimAssist === 'boolean' ? raw.aimAssist : DEFAULT_CONTROL_SETTINGS.aimAssist,
    haptics: typeof raw.haptics === 'boolean' ? raw.haptics : DEFAULT_CONTROL_SETTINGS.haptics,
    screenShake:
      typeof raw.screenShake === 'boolean' ? raw.screenShake : DEFAULT_CONTROL_SETTINGS.screenShake,
    screenFlash:
      typeof raw.screenFlash === 'boolean' ? raw.screenFlash : DEFAULT_CONTROL_SETTINGS.screenFlash,
  };
  if (layoutOffsets) clean.layoutOffsets = layoutOffsets;
  return clean;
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
  aimStickLocked: boolean;
  smoothAimX: number;
  smoothAimY: number;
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
    aimStickLocked: false,
    smoothAimX: 0,
    smoothAimY: 0,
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
  src.aimStickLocked = false;
  src.smoothAimX = 0;
  src.smoothAimY = 0;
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

export const DROP_DOWN_THRESHOLD = 0.8;
export const DROP_MAX_X = 0.42;

/**
 * Sol hareket analoğu yalnızca yatay hareket içindir (aşağı + ZIPLA platformdan indirir).
 */
export function updateMoveStickState(src: TouchInputSource, nx: number, ny: number): void {
  src.moveX = clamp(nx, -1, 1);
  src.moveY = clamp(ny, -1, 1);
  src.moveActive = true;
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

  // Sol analog belirgin şekilde düz aşağı itilip ZIPLA'ya basıldığında tek yönlü platformdan inilir.
  const down =
    src.moveActive && src.moveY >= DROP_DOWN_THRESHOLD && Math.abs(src.moveX) < DROP_MAX_X;

  const aimMag = Math.hypot(src.aimX, src.aimY);
  let aimMode: 'stick' | 'auto' | 'none' = 'none';
  let aim = 0;
  let fire = src.manualFire;

  // Sağ analog:
  // - Ölü bölge geçişi sabit `deadzone` eşiğine bağlıdır (histerezis: çıkış `dz * 0.75`).
  // - `aimSensitivity` ölü bölgeyi daraltmaz; doğrusal olmayan tepki eğrisi ve yumuşatma (low-pass) uygular.
  // - Ölü bölge içinde dokunulduğunda otomatik nişan (+ autoFire açıksa ateş); dışında manuel nişan yönü.
  if (src.aimActive) {
    const exitDz = dz * 0.75;
    if (!src.aimStickLocked && aimMag > dz) {
      src.aimStickLocked = true;
    } else if (src.aimStickLocked && aimMag <= exitDz) {
      src.aimStickLocked = false;
    }

    if (src.aimStickLocked) {
      aimMode = 'stick';
      const sens = clamp(settings.aimSensitivity, 0.6, 1.8);
      const curveExp = clamp(1.3 / sens, 0.65, 2.2);
      const unitX = aimMag > 1e-4 ? src.aimX / aimMag : 0;
      const unitY = aimMag > 1e-4 ? src.aimY / aimMag : 0;
      const normMag = clamp((aimMag - exitDz) / Math.max(0.1, 1 - exitDz), 0, 1);
      const curvedMag = Math.pow(normMag, curveExp);
      const targetX = unitX * curvedMag;
      const targetY = unitY * curvedMag;
      const alpha = clamp(0.28 + sens * 0.28, 0.35, 0.82);

      if (src.smoothAimX === 0 && src.smoothAimY === 0) {
        src.smoothAimX = targetX;
        src.smoothAimY = targetY;
      } else {
        src.smoothAimX += (targetX - src.smoothAimX) * alpha;
        src.smoothAimY += (targetY - src.smoothAimY) * alpha;
      }

      if (Math.hypot(src.smoothAimX, src.smoothAimY) > 1e-5) {
        aim = Math.atan2(src.smoothAimY, src.smoothAimX);
      } else {
        aim = Math.atan2(src.aimY, src.aimX);
      }
      if (settings.autoFire) fire = true;
    } else {
      src.smoothAimX = 0;
      src.smoothAimY = 0;
      aimMode = 'auto';
      if (settings.autoFire) fire = true;
    }
  } else {
    src.aimStickLocked = false;
    src.smoothAimX = 0;
    src.smoothAimY = 0;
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
 */
export function getStickRadiusPx(size: ControlSize, viewW: number, viewH: number): number {
  const vmin = Math.min(Math.max(320, viewW), Math.max(320, viewH));
  const eff = Math.min(vmin, 540);
  const mult = size === 'sm' ? 0.84 : size === 'lg' ? 1.24 : 1.0;
  return Math.round(clamp(eff * 0.125 * mult, 40, 82));
}

export function getActionButtonSizePx(size: ControlSize, viewW: number, viewH: number): number {
  const vmin = Math.min(Math.max(320, viewW), Math.max(320, viewH));
  const eff = Math.min(vmin, 540);
  const mult = size === 'sm' ? 0.84 : size === 'lg' ? 1.28 : 1.0;
  return Math.round(clamp(eff * 0.155 * mult, 46, 94));
}

/**
 * Dokunmatik cihaz algılama: `(pointer: coarse)` önceliklidir.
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
