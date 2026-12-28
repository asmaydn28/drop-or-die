import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONTROL_SETTINGS,
  MOBILE_CAMERA_MIN_ZOOM,
  computeArenaCameraTarget,
  computeLowHpPulse,
  computeTouchInput,
  createTouchInputSource,
  getActionButtonSizePx,
  getStickRadiusPx,
  resetTouchInputSource,
  resolveLocalInput,
  sanitizeControlSettings,
  updateMoveStickState,
} from '@drop-or-die/game-client';
import { Match } from '@drop-or-die/game-core';
import { safeSettings } from '@drop-or-die/shared';

describe('sanitizeControlSettings', () => {
  it('returns defaults for invalid or empty input', () => {
    expect(sanitizeControlSettings(null)).toEqual(DEFAULT_CONTROL_SETTINGS);
    expect(sanitizeControlSettings(undefined)).toEqual(DEFAULT_CONTROL_SETTINGS);
  });

  it('clamps numeric values and rejects invalid enum values', () => {
    const clean = sanitizeControlSettings({
      touchMode: 'invalid' as 'auto',
      controlSize: 'huge' as 'md',
      opacity: 5,
      aimSensitivity: 0.1,
      deadzone: 0.9,
      leftHanded: true,
      autoFire: false,
      aimAssist: false,
      haptics: false,
    });
    expect(clean.touchMode).toBe('auto');
    expect(clean.controlSize).toBe('md');
    expect(clean.opacity).toBe(1);
    expect(clean.aimSensitivity).toBe(0.6);
    expect(clean.deadzone).toBe(0.32);
    expect(clean.leftHanded).toBe(true);
    expect(clean.autoFire).toBe(false);
    expect(clean.aimAssist).toBe(false);
    expect(clean.haptics).toBe(false);

    const withOffsets = sanitizeControlSettings({
      opacity: 0.25,
      layoutOffsets: {
        move: { x: 999, y: -999 },
        jump: { x: -45, y: 12 },
        fire: { x: -18, y: -24 },
        aim: { x: 0, y: 0 },
      },
    });
    expect(withOffsets.opacity).toBe(0.25);
    expect(withOffsets.layoutOffsets?.move).toEqual({ x: 360, y: -320 });
    expect(withOffsets.layoutOffsets?.jump).toEqual({ x: -45, y: 12 });
    expect(withOffsets.layoutOffsets?.fire).toEqual({ x: -18, y: -24 });
    expect(withOffsets.layoutOffsets?.aim).toBeUndefined();
  });
});

describe('computeTouchInput & updateMoveStickState', () => {
  it('applies deadzone to horizontal movement and scales cleanly', () => {
    const src = createTouchInputSource();
    src.moveActive = true;
    src.moveX = 0.1;
    expect(computeTouchInput(src, DEFAULT_CONTROL_SETTINGS).mx).toBe(0);

    src.moveX = 0.9;
    expect(computeTouchInput(src, DEFAULT_CONTROL_SETTINGS).mx).toBeGreaterThan(0.8);

    src.moveX = -1;
    expect(computeTouchInput(src, DEFAULT_CONTROL_SETTINGS).mx).toBe(-1);
  });

  it('does not trigger jump or roll from left analog vertical/flick input, and sets down for platform drop', () => {
    const src = createTouchInputSource();
    updateMoveStickState(src, 0, -0.95);
    expect(src.edgeJump).toBe(false);
    expect(src.edgeRoll).toBe(false);
    expect(computeTouchInput(src, DEFAULT_CONTROL_SETTINGS).down).toBe(false);

    updateMoveStickState(src, 0.95, 0);
    expect(src.edgeRoll).toBe(false);
    expect(computeTouchInput(src, DEFAULT_CONTROL_SETTINGS).down).toBe(false);

    // Slight thumb downward drift while running left/right must NOT drop through platforms on Jump
    updateMoveStickState(src, 0.65, 0.64);
    expect(computeTouchInput(src, DEFAULT_CONTROL_SETTINGS).down).toBe(false);

    updateMoveStickState(src, -0.5, 0.85);
    expect(computeTouchInput(src, DEFAULT_CONTROL_SETTINGS).down).toBe(false);

    updateMoveStickState(src, 0.1, 0.9);
    expect(computeTouchInput(src, DEFAULT_CONTROL_SETTINGS).down).toBe(true);
    expect(computeTouchInput(src, DEFAULT_CONTROL_SETTINGS).jump).toBe(false);
  });

  it('uses fixed deadzone with hysteresis independent of aimSensitivity and supports manualFire', () => {
    const src = createTouchInputSource();
    const highSens = { ...DEFAULT_CONTROL_SETTINGS, aimSensitivity: 1.8, deadzone: 0.2 };
    src.aimActive = true;
    src.aimX = 0.14;
    src.aimY = 0;

    // Even at max sensitivity (1.8), mag 0.14 < deadzone 0.20 must stay in auto mode!
    const inside = computeTouchInput(src, highSens);
    expect(inside.aimMode).toBe('auto');
    expect(inside.fire).toBe(true);

    // Cross above deadzone -> locks into stick mode
    src.aimX = 0.25;
    src.aimY = 0;
    const entered = computeTouchInput(src, highSens);
    expect(entered.aimMode).toBe('stick');
    expect(entered.aim).toBeCloseTo(0);

    // Hysteresis: pull back to 0.17 (between 0.15 exit threshold and 0.20 enter threshold) -> stays in stick!
    src.aimX = 0.17;
    const hysteresisHold = computeTouchInput(src, highSens);
    expect(hysteresisHold.aimMode).toBe('stick');

    // Drop below exit threshold (0.20 * 0.75 = 0.15) -> returns to auto
    src.aimX = 0.12;
    const exited = computeTouchInput(src, highSens);
    expect(exited.aimMode).toBe('auto');

    // Low-pass smoothing moves smoothly toward new angle without jumping wildly
    src.aimX = 0.8;
    src.aimY = 0;
    computeTouchInput(src, { ...DEFAULT_CONTROL_SETTINGS, aimSensitivity: 0.7 });
    src.aimX = 0;
    src.aimY = 0.8;
    const smoothed = computeTouchInput(src, { ...DEFAULT_CONTROL_SETTINGS, aimSensitivity: 0.7 });
    expect(smoothed.aim).toBeGreaterThan(0);
    expect(smoothed.aim).toBeLessThan(Math.PI / 2);

    // Auto-fire off + manualFire on
    const noAutoFire = computeTouchInput(src, { ...DEFAULT_CONTROL_SETTINGS, autoFire: false });
    expect(noAutoFire.aimMode).toBe('stick');
    expect(noAutoFire.fire).toBe(false);

    src.manualFire = true;
    const manualOn = computeTouchInput(src, { ...DEFAULT_CONTROL_SETTINGS, autoFire: false });
    expect(manualOn.fire).toBe(true);

    // resolveLocalInput honors manualFire even when aim stick is idle
    const match = new Match(0, safeSettings({ map: 0 }), [
      { id: 'me', name: 'Me', color: '#ffb020', ci: 0, bot: false },
    ]);
    const idleManualSrc = createTouchInputSource();
    idleManualSrc.manualFire = true;
    const resolved = resolveLocalInput({
      match,
      localId: 'me',
      keys: new Set(),
      codes: new Set(),
      edges: { jump: false, punch: false, pick: false, roll: false },
      mouseDown: false,
      mouseRightDown: false,
      mouseActive: false,
      mouseX: 0,
      mouseY: 0,
      touchInput: idleManualSrc,
      controlSettings: { ...DEFAULT_CONTROL_SETTINGS, autoFire: false },
      screenToWorld: null,
    });
    expect(resolved.input.fire).toBe(true);
    expect(resolved.input.aimMode).toBe('auto');
  });

  it('clears all active flags, hysteresis state, smoothing, and edges on resetTouchInputSource', () => {
    const src = createTouchInputSource();
    src.moveActive = true;
    src.moveX = 1;
    src.aimActive = true;
    src.aimStickLocked = true;
    src.smoothAimX = 0.6;
    src.smoothAimY = 0.2;
    src.edgeJump = true;
    src.edgePunch = true;
    src.edgePick = true;
    src.edgeRoll = true;
    src.manualFire = true;
    resetTouchInputSource(src);
    expect(src.moveActive).toBe(false);
    expect(src.moveX).toBe(0);
    expect(src.aimActive).toBe(false);
    expect(src.aimStickLocked).toBe(false);
    expect(src.smoothAimX).toBe(0);
    expect(src.smoothAimY).toBe(0);
    expect(src.edgeJump).toBe(false);
    expect(src.edgePunch).toBe(false);
    expect(src.edgePick).toBe(false);
    expect(src.edgeRoll).toBe(false);
    expect(src.manualFire).toBe(false);
  });
});

describe('responsive touch control sizing', () => {
  it('scales controls generously across phones (iPhone SE/11/14/15 PM, Android) and separates S/M/L clearly', () => {
    const viewports: Array<[number, number]> = [
      [667, 375], // iPhone SE
      [896, 414], // iPhone 11 landscape
      [808, 393], // iPhone 11 safe-area usable
      [896, 340], // iPhone 11 Safari bar open
      [844, 390], // iPhone 13/14/15
      [932, 430], // iPhone Pro Max
      [915, 412], // Pixel 7
      [640, 360], // small Android
      [1024, 768], // iPad
    ];

    for (const [w, h] of viewports) {
      const smStick = getStickRadiusPx('sm', w, h);
      const mdStick = getStickRadiusPx('md', w, h);
      const lgStick = getStickRadiusPx('lg', w, h);
      expect(smStick).toBeGreaterThanOrEqual(38);
      expect(lgStick).toBeLessThanOrEqual(66);
      expect(mdStick).toBeGreaterThanOrEqual(smStick);
      expect(lgStick).toBeGreaterThanOrEqual(mdStick);

      const smBtn = getActionButtonSizePx('sm', w, h);
      const mdBtn = getActionButtonSizePx('md', w, h);
      const lgBtn = getActionButtonSizePx('lg', w, h);
      expect(smBtn).toBeGreaterThanOrEqual(48);
      expect(lgBtn).toBeLessThanOrEqual(86);
      expect(mdBtn).toBeGreaterThanOrEqual(smBtn);
      expect(lgBtn).toBeGreaterThanOrEqual(mdBtn);
    }

    // iPhone 11 (896x414): md and lg stay comfortably sized in the tight oval arc
    expect(getStickRadiusPx('md', 896, 414)).toBe(46);
    expect(getActionButtonSizePx('md', 896, 414)).toBe(61);
    expect(getStickRadiusPx('lg', 896, 414)).toBe(52);
    expect(getActionButtonSizePx('lg', 896, 414)).toBe(75);

    // Distinct S/M/L separation on both iPhone 11 and iPad
    const phoneSm = getActionButtonSizePx('sm', 896, 414);
    const phoneMd = getActionButtonSizePx('md', 896, 414);
    const phoneLg = getActionButtonSizePx('lg', 896, 414);
    expect(phoneMd - phoneSm).toBeGreaterThanOrEqual(8);
    expect(phoneLg - phoneMd).toBeGreaterThanOrEqual(12);

    const padSm = getActionButtonSizePx('sm', 1024, 768);
    const padMd = getActionButtonSizePx('md', 1024, 768);
    const padLg = getActionButtonSizePx('lg', 1024, 768);
    expect(padMd - padSm).toBeGreaterThanOrEqual(10);
    expect(padLg - padMd).toBeGreaterThanOrEqual(9);
  });
});

describe('mobile camera framing & low-HP pulse FX', () => {
  it('zooms out slightly more on touch (844x390) within MOBILE_CAMERA_MIN_ZOOM while keeping PC framing unchanged', () => {
    const match = new Match(3, safeSettings({ map: 3 }), [
      { id: 'me', name: 'Local', color: '#ffb020', ci: 0, bot: false },
      { id: 'far', name: 'Far', color: '#22e0ff', ci: 1, bot: false },
    ]);
    const me = match.byId('me')!;
    const far = match.byId('far')!;
    me.x = 400;
    me.y = 850;
    me.alive = true;
    far.x = 2200;
    far.y = 850;
    far.alive = true;

    const mobileCam = computeArenaCameraTarget({
      mapW: match.mapW,
      mapH: match.mapH,
      viewW: 844,
      viewH: 390,
      players: match.players,
      localPlayer: me,
      corrX: 0,
      corrY: 0,
      lookAheadWorld: null,
      isTouch: true,
    });
    expect(MOBILE_CAMERA_MIN_ZOOM).toBeLessThan(0.6);
    expect(mobileCam.scale).toBeGreaterThanOrEqual(MOBILE_CAMERA_MIN_ZOOM);
    expect(mobileCam.scale).toBeLessThan(0.65);
    expect(mobileCam.tx).toBeLessThan(900); // stays centered near local player

    const pcCam = computeArenaCameraTarget({
      mapW: match.mapW,
      mapH: match.mapH,
      viewW: 1280,
      viewH: 720,
      players: match.players,
      localPlayer: me,
      corrX: 0,
      corrY: 0,
      lookAheadWorld: null,
      isTouch: false,
    });
    // PC zooms out to frame both far fighters across KALE
    expect(pcCam.scale).toBeLessThan(mobileCam.scale);
    expect(pcCam.tx).toBeGreaterThan(mobileCam.tx);
  });

  it('sanitizes screenShake/screenFlash toggles and pulses low-HP vignette only when hp <= 30', () => {
    const clean = sanitizeControlSettings({ screenShake: false, screenFlash: false });
    expect(clean.screenShake).toBe(false);
    expect(clean.screenFlash).toBe(false);
    expect(DEFAULT_CONTROL_SETTINGS.screenShake).toBe(true);
    expect(DEFAULT_CONTROL_SETTINGS.screenFlash).toBe(true);

    expect(computeLowHpPulse(100, true, 1.0)).toBe(0);
    expect(computeLowHpPulse(31, true, 1.0)).toBe(0);
    expect(computeLowHpPulse(20, false, 1.0)).toBe(0);
    expect(computeLowHpPulse(15, true, 1.0)).toBeGreaterThan(0);
  });
});
