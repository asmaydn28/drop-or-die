import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONTROL_SETTINGS,
  computeTouchInput,
  createTouchInputSource,
  getActionButtonSizePx,
  getStickRadiusPx,
  resetTouchInputSource,
  sanitizeControlSettings,
  updateMoveStickState,
} from '@drop-or-die/game-client';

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
        aim: { x: 0, y: 0 },
      },
    });
    expect(withOffsets.opacity).toBe(0.25);
    expect(withOffsets.layoutOffsets?.move).toEqual({ x: 360, y: -320 });
    expect(withOffsets.layoutOffsets?.jump).toEqual({ x: -45, y: 12 });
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
    updateMoveStickState(src, 0, -0.95, 0, 0.016);
    expect(src.edgeJump).toBe(false);
    expect(src.edgeRoll).toBe(false);
    expect(computeTouchInput(src, DEFAULT_CONTROL_SETTINGS).down).toBe(false);

    updateMoveStickState(src, 0.95, 0, 0.1, 0.02);
    expect(src.edgeRoll).toBe(false);
    expect(computeTouchInput(src, DEFAULT_CONTROL_SETTINGS).down).toBe(false);

    // Slight thumb downward drift while running left/right must NOT drop through platforms on Jump
    updateMoveStickState(src, 0.65, 0.64, 0.5, 0.016);
    expect(computeTouchInput(src, DEFAULT_CONTROL_SETTINGS).down).toBe(false);

    updateMoveStickState(src, -0.5, 0.85, -0.4, 0.016);
    expect(computeTouchInput(src, DEFAULT_CONTROL_SETTINGS).down).toBe(false);

    updateMoveStickState(src, 0.1, 0.9, 0.1, 0.016);
    expect(computeTouchInput(src, DEFAULT_CONTROL_SETTINGS).down).toBe(true);
    expect(computeTouchInput(src, DEFAULT_CONTROL_SETTINGS).jump).toBe(false);
  });

  it('restores instant auto-aim & fire inside deadzone and manual stick aim outside deadzone', () => {
    const src = createTouchInputSource();
    src.aimActive = true;
    src.aimX = 0.05;
    src.aimY = 0.02;

    // Inside deadzone: auto-aim & fire immediately when autoFire is enabled
    const tapAuto = computeTouchInput(src, DEFAULT_CONTROL_SETTINGS);
    expect(tapAuto.aimMode).toBe('auto');
    expect(tapAuto.fire).toBe(true);

    // Above deadzone (0.15): manual stick aim & fire immediately (no 35% gate)
    src.aimX = 0.25;
    src.aimY = 0;
    const softAim = computeTouchInput(src, DEFAULT_CONTROL_SETTINGS);
    expect(softAim.aimMode).toBe('stick');
    expect(softAim.aim).toBeCloseTo(0);
    expect(softAim.fire).toBe(true);

    src.aimX = 0.8;
    src.aimY = 0;
    const stickAim = computeTouchInput(src, DEFAULT_CONTROL_SETTINGS);
    expect(stickAim.aimMode).toBe('stick');
    expect(stickAim.aim).toBeCloseTo(0);
    expect(stickAim.fire).toBe(true);

    const noAutoFire = computeTouchInput(src, { ...DEFAULT_CONTROL_SETTINGS, autoFire: false });
    expect(noAutoFire.aimMode).toBe('stick');
    expect(noAutoFire.fire).toBe(false);
  });

  it('clears all active flags and edges on resetTouchInputSource', () => {
    const src = createTouchInputSource();
    src.moveActive = true;
    src.moveX = 1;
    src.aimActive = true;
    src.edgeJump = true;
    src.edgePunch = true;
    src.edgePick = true;
    src.edgeRoll = true;
    resetTouchInputSource(src);
    expect(src.moveActive).toBe(false);
    expect(src.moveX).toBe(0);
    expect(src.aimActive).toBe(false);
    expect(src.edgeJump).toBe(false);
    expect(src.edgePunch).toBe(false);
    expect(src.edgePick).toBe(false);
    expect(src.edgeRoll).toBe(false);
  });
});

describe('responsive touch control sizing', () => {
  it('keeps stick radii and action buttons >= 46px across target viewports', () => {
    const viewports: Array<[number, number]> = [
      [667, 375], // iPhone SE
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
      expect(smStick).toBeGreaterThanOrEqual(46);
      expect(mdStick).toBeGreaterThanOrEqual(smStick);
      expect(lgStick).toBeGreaterThanOrEqual(mdStick);

      const smBtn = getActionButtonSizePx('sm', w, h);
      const lgBtn = getActionButtonSizePx('lg', w, h);
      expect(smBtn).toBeGreaterThanOrEqual(46);
      expect(lgBtn).toBeGreaterThanOrEqual(smBtn);
    }
  });
});
