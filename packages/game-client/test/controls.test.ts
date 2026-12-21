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
      haptics: false,
    });
    expect(clean.touchMode).toBe('auto');
    expect(clean.controlSize).toBe('md');
    expect(clean.opacity).toBe(1);
    expect(clean.aimSensitivity).toBe(0.6);
    expect(clean.deadzone).toBe(0.32);
    expect(clean.leftHanded).toBe(true);
    expect(clean.autoFire).toBe(false);
    expect(clean.haptics).toBe(false);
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

  it('triggers jump once on upward push and rearms only after returning down', () => {
    const src = createTouchInputSource();
    updateMoveStickState(src, 0, -0.8, 0, 0.016);
    expect(src.edgeJump).toBe(true);
    expect(src.moveJumpArmed).toBe(false);

    // Clear consumed edge while still holding up — must NOT re-trigger
    src.edgeJump = false;
    updateMoveStickState(src, 0, -0.85, 0, 0.016);
    expect(src.edgeJump).toBe(false);

    // Return near center to rearm
    updateMoveStickState(src, 0, -0.1, 0, 0.016);
    expect(src.moveJumpArmed).toBe(true);

    updateMoveStickState(src, 0, -0.75, 0, 0.016);
    expect(src.edgeJump).toBe(true);
  });

  it('triggers one-way drop only when pushing down without heavy sideways input', () => {
    const src = createTouchInputSource();
    src.moveActive = true;
    src.moveX = 0.2;
    src.moveY = 0.85;
    expect(computeTouchInput(src, DEFAULT_CONTROL_SETTINGS).down).toBe(true);

    src.moveX = 0.85;
    expect(computeTouchInput(src, DEFAULT_CONTROL_SETTINGS).down).toBe(false);
  });

  it('triggers roll on fast outward horizontal flick', () => {
    const src = createTouchInputSource();
    updateMoveStickState(src, 0.95, 0, 0.4, 0.02);
    expect(src.edgeRoll).toBe(true);
  });

  it('supports right stick directional aim, deadzone auto-aim, and autoFire toggle', () => {
    const src = createTouchInputSource();
    src.aimActive = true;
    src.aimX = 0.05;
    src.aimY = 0.02;

    const autoAim = computeTouchInput(src, DEFAULT_CONTROL_SETTINGS);
    expect(autoAim.aimMode).toBe('auto');
    expect(autoAim.fire).toBe(true);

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
