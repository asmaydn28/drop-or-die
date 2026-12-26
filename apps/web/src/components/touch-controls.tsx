'use client';

import { useEffect, useRef, useState } from 'react';
import { Move, RotateCcw, Check } from 'lucide-react';
import {
  getStickRadiusPx,
  resetTouchInputSource,
  sanitizeControlOffsets,
  updateMoveStickState,
  type ControlElementKey,
  type ControlLayoutOffsets,
  type ControlSettings,
  type ControlSize,
  type TouchInputSource,
} from '@drop-or-die/game-client';
import type { TranslationDict } from '@/i18n/tr';

function clampVal(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

interface TouchGeometry {
  safeW: number;
  safeH: number;
  stickRadius: number;
  baseSize: number;
  knobSize: number;
  maxTravel: number;
  guideSize: number;
  btnSize: number;
  edgeOffsetPx: number;
  stickBottomPx: number;
  guideSideOffsetPx: number;
  alSidePx: number;
  alBottomPx: number;
  rollSidePx: number;
  rollBottomPx: number;
  jumpSidePx: number;
  jumpBottomPx: number;
  labelFontPx: number;
  rollFontPx: number;
}

function computeTouchGeometry(settings: ControlSettings, viewW: number, viewH: number): TouchGeometry {
  const safeW = Math.max(320, viewW || 667);
  const safeH = Math.max(300, viewH || 375);
  const stickRadius = getStickRadiusPx(settings.controlSize, safeW, safeH);
  const baseSize = stickRadius * 2;
  const knobSize = Math.round(stickRadius * 0.76);
  const maxTravel = Math.max(22, stickRadius - knobSize * 0.36);

  const sizeScale = settings.controlSize === 'sm' ? 0.9 : settings.controlSize === 'lg' ? 1.12 : 1;
  const guideSize = Math.round(clampVal(baseSize * 0.68, 66, 98));
  const btnSize = Math.round(clampVal(safeH * 0.168 * sizeScale, 54, 78));
  const btnGap = Math.round(clampVal(btnSize * 0.14, 7, 12));
  const edgeOffsetPx = Math.round(clampVal(safeW * 0.016, 10, 18));
  const stickBottomPx = Math.round(clampVal(safeH * 0.028, 10, 18));
  const guideSideOffsetPx = edgeOffsetPx + Math.round(clampVal(btnSize * 0.08, 4, 8));

  // Sağ analoğu yay şeklinde saran 3 büyük buton (0° ZIPLA, 45° YUVARLAN, 90° AL — YUMRUK kaldırıldı!)
  const guideCenterSidePx = guideSideOffsetPx + guideSize / 2;
  const guideCenterBottomPx = stickBottomPx + guideSize / 2;
  const minArcChordGap = Math.round(clampVal(btnSize * 0.13, 7, 11));
  const minOrbitForNoOverlap = (btnSize + minArcChordGap) / (2 * Math.sin(Math.PI / 8));
  const orbitRadius = Math.max(guideSize / 2 + btnSize / 2 + btnGap, minOrbitForNoOverlap);
  const diag = orbitRadius * Math.SQRT1_2;

  const alSidePx = Math.round(guideCenterSidePx - btnSize / 2);
  const alBottomPx = Math.round(guideCenterBottomPx + orbitRadius - btnSize / 2);

  const rollSidePx = Math.round(guideCenterSidePx + diag - btnSize / 2);
  const rollBottomPx = Math.round(guideCenterBottomPx + diag - btnSize / 2);

  const jumpSidePx = Math.round(guideCenterSidePx + orbitRadius - btnSize / 2);
  const jumpBottomPx = Math.round(guideCenterBottomPx - btnSize / 2);

  const labelFontPx = Math.round(clampVal(btnSize * 0.185, 11, 14));
  const rollFontPx = Math.round(clampVal(btnSize * 0.15, 9, 12));

  return {
    safeW,
    safeH,
    stickRadius,
    baseSize,
    knobSize,
    maxTravel,
    guideSize,
    btnSize,
    edgeOffsetPx,
    stickBottomPx,
    guideSideOffsetPx,
    alSidePx,
    alBottomPx,
    rollSidePx,
    rollBottomPx,
    jumpSidePx,
    jumpBottomPx,
    labelFontPx,
    rollFontPx,
  };
}

/** Convert base screen-corner coordinates + user offset into safely clamped screen left/top px. */
function getElementScreenBox(
  key: ControlElementKey,
  geom: TouchGeometry,
  leftHanded: boolean,
  offsets?: ControlLayoutOffsets,
): { left: number; top: number; size: number } {
  const leftIsMove = !leftHanded;
  const off = offsets?.[key] ?? { x: 0, y: 0 };

  let baseLeft = 0;
  let baseBottom = geom.stickBottomPx;
  let size = geom.btnSize;

  if (key === 'move') {
    size = geom.guideSize;
    baseLeft = leftIsMove ? geom.guideSideOffsetPx : geom.safeW - geom.guideSideOffsetPx - size;
    baseBottom = geom.stickBottomPx;
  } else if (key === 'aim') {
    size = geom.guideSize;
    baseLeft = leftIsMove ? geom.safeW - geom.guideSideOffsetPx - size : geom.guideSideOffsetPx;
    baseBottom = geom.stickBottomPx;
  } else if (key === 'pick') {
    size = geom.btnSize;
    baseLeft = leftIsMove ? geom.safeW - geom.alSidePx - size : geom.alSidePx;
    baseBottom = geom.alBottomPx;
  } else if (key === 'roll') {
    size = geom.btnSize;
    baseLeft = leftIsMove ? geom.safeW - geom.rollSidePx - size : geom.rollSidePx;
    baseBottom = geom.rollBottomPx;
  } else {
    size = geom.btnSize;
    baseLeft = leftIsMove ? geom.safeW - geom.jumpSidePx - size : geom.jumpSidePx;
    baseBottom = geom.jumpBottomPx;
  }

  const baseTop = geom.safeH - baseBottom - size;
  const left = clampVal(baseLeft + off.x, 6, Math.max(6, geom.safeW - size - 6));
  const top = clampVal(baseTop + off.y, 48, Math.max(48, geom.safeH - size - 6));
  return { left, top, size };
}

interface TouchControlsProps {
  touchRef: React.MutableRefObject<TouchInputSource>;
  settings: ControlSettings;
  viewW: number;
  viewH: number;
  hasWeapon: boolean;
  nearPickupLabel: string | null;
  t: TranslationDict;
  onUserGesture?: () => void;
}

/**
 * İki başparmaklı mobil dokunmatik kontrol katmanı:
 * - Sol analog (%42 alan): yalnızca yatay hareket (+ aşağı itip ZIPLA: platformdan inme).
 * - Sağ analog (%42 alan): dokununca otomatik nişan + ateş; sürükleyince manuel nişan + ateş;
 *   silahsızken dokunulduğunda baktığı yöne/en yakın rakibe, sürüklendiğinde sürüklenen yöne yumruk atar.
 * - YUMRUK butonu kaldırıldı: sadece AL/AT, YUVARLAN ve ZIPLA butonları kalır.
 * - Tüm analog rehber halkaları ve butonlar kullanıcının özel konum/boyut/şeffaflık ayarlarını uygular.
 */
export function TouchControls({
  touchRef,
  settings,
  viewW,
  viewH,
  hasWeapon,
  nearPickupLabel,
  t,
  onUserGesture,
}: TouchControlsProps) {
  const moveZoneRef = useRef<HTMLDivElement | null>(null);
  const aimZoneRef = useRef<HTMLDivElement | null>(null);
  const moveKnobRef = useRef<HTMLDivElement | null>(null);
  const moveBaseRef = useRef<HTMLDivElement | null>(null);
  const aimKnobRef = useRef<HTMLDivElement | null>(null);
  const aimBaseRef = useRef<HTMLDivElement | null>(null);
  const onUserGestureRef = useRef(onUserGesture);

  const [moveActiveUi, setMoveActiveUi] = useState(false);
  const [aimActiveUi, setAimActiveUi] = useState(false);
  const [pressedBtn, setPressedBtn] = useState<'jump' | 'roll' | 'pick' | null>(null);

  useEffect(() => {
    onUserGestureRef.current = onUserGesture;
  }, [onUserGesture]);

  const geom = computeTouchGeometry(settings, viewW, viewH);
  const { stickRadius, baseSize, knobSize, maxTravel } = geom;

  const stateRef = useRef({
    movePid: null as number | null,
    moveOriginX: 0,
    moveOriginY: 0,
    moveLastAt: 0,
    aimPid: null as number | null,
    aimOriginX: 0,
    aimOriginY: 0,
    aimLastAt: 0,
  });

  useEffect(() => {
    const src = touchRef.current;
    const st = stateRef.current;

    const applyBase = (
      baseEl: HTMLDivElement | null,
      knobEl: HTMLDivElement | null,
      cx: number,
      cy: number,
      kx: number,
      ky: number,
      active: boolean,
    ) => {
      if (baseEl) {
        baseEl.style.opacity = active ? '1' : '0';
        baseEl.style.transform = `translate3d(${(cx - stickRadius).toFixed(1)}px, ${(cy - stickRadius).toFixed(1)}px, 0)`;
      }
      if (knobEl) {
        knobEl.style.transform = `translate3d(${kx.toFixed(1)}px, ${ky.toFixed(1)}px, 0)`;
      }
    };

    const resetMove = () => {
      st.movePid = null;
      st.moveLastAt = 0;
      src.moveActive = false;
      src.moveX = 0;
      src.moveY = 0;
      src.moveJumpArmed = true;
      setMoveActiveUi(false);
      applyBase(moveBaseRef.current, moveKnobRef.current, 0, 0, 0, 0, false);
    };

    const resetAim = () => {
      st.aimPid = null;
      st.aimLastAt = 0;
      src.aimActive = false;
      src.aimX = 0;
      src.aimY = 0;
      setAimActiveUi(false);
      applyBase(aimBaseRef.current, aimKnobRef.current, 0, 0, 0, 0, false);
    };

    const resetAll = () => {
      resetTouchInputSource(src);
      resetMove();
      resetAim();
      setPressedBtn(null);
    };

    const onWinMove = (e: PointerEvent) => {
      const now = performance.now();
      if (st.movePid !== null && e.pointerId === st.movePid) {
        const dt = Math.max(0.001, (now - st.moveLastAt) / 1000);
        st.moveLastAt = now;
        const zone = moveZoneRef.current?.getBoundingClientRect();
        const lx = e.clientX - (zone?.left ?? 0);
        const ly = e.clientY - (zone?.top ?? 0);
        let dx = lx - st.moveOriginX;
        let dy = ly - st.moveOriginY;
        const d = Math.hypot(dx, dy);
        if (d > maxTravel) {
          dx = (dx / d) * maxTravel;
          dy = (dy / d) * maxTravel;
        }
        const prevX = src.moveX;
        updateMoveStickState(src, dx / maxTravel, dy / maxTravel, prevX, dt);
        applyBase(
          moveBaseRef.current,
          moveKnobRef.current,
          st.moveOriginX,
          st.moveOriginY,
          dx,
          dy,
          true,
        );
      } else if (st.aimPid !== null && e.pointerId === st.aimPid) {
        st.aimLastAt = now;
        const zone = aimZoneRef.current?.getBoundingClientRect();
        const lx = e.clientX - (zone?.left ?? 0);
        const ly = e.clientY - (zone?.top ?? 0);
        let dx = lx - st.aimOriginX;
        let dy = ly - st.aimOriginY;
        const d = Math.hypot(dx, dy);
        if (d > maxTravel) {
          dx = (dx / d) * maxTravel;
          dy = (dy / d) * maxTravel;
        }
        src.aimX = dx / maxTravel;
        src.aimY = dy / maxTravel;
        src.aimActive = true;
        applyBase(
          aimBaseRef.current,
          aimKnobRef.current,
          st.aimOriginX,
          st.aimOriginY,
          dx,
          dy,
          true,
        );
      }
    };

    const onWinEnd = (e: PointerEvent) => {
      if (st.movePid !== null && e.pointerId === st.movePid) {
        resetMove();
      }
      if (st.aimPid !== null && e.pointerId === st.aimPid) {
        resetAim();
      }
    };

    const onTouchZeroCheck = (e: TouchEvent) => {
      if (e.touches && e.touches.length === 0) {
        if (src.moveActive || src.aimActive) {
          resetAll();
        }
      }
    };

    const onVisibility = () => {
      if (document.hidden) resetAll();
    };

    window.addEventListener('pointermove', onWinMove);
    window.addEventListener('pointerup', onWinEnd);
    window.addEventListener('pointercancel', onWinEnd);
    window.addEventListener('touchend', onTouchZeroCheck, { passive: true });
    window.addEventListener('touchcancel', onTouchZeroCheck, { passive: true });
    window.addEventListener('blur', resetAll);
    window.addEventListener('pagehide', resetAll);
    window.addEventListener('orientationchange', resetAll);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.removeEventListener('pointermove', onWinMove);
      window.removeEventListener('pointerup', onWinEnd);
      window.removeEventListener('pointercancel', onWinEnd);
      window.removeEventListener('touchend', onTouchZeroCheck);
      window.removeEventListener('touchcancel', onTouchZeroCheck);
      window.removeEventListener('blur', resetAll);
      window.removeEventListener('pagehide', resetAll);
      window.removeEventListener('orientationchange', resetAll);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [maxTravel, stickRadius, touchRef]);

  const handleMoveDown = (e: React.PointerEvent<HTMLDivElement>) => {
    onUserGestureRef.current?.();
    const src = touchRef.current;
    const st = stateRef.current;
    if (st.movePid !== null || e.pointerId === st.aimPid) return;

    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Safari fallback
    }

    const now = performance.now();
    src.lastTouchAt = now;

    const rect = e.currentTarget.getBoundingClientRect();
    const pad = stickRadius + 6;
    const ox = clampVal(e.clientX - rect.left, pad, Math.max(pad, rect.width - pad));
    const oy = clampVal(e.clientY - rect.top, pad, Math.max(pad, rect.height - pad));

    st.movePid = e.pointerId;
    st.moveOriginX = ox;
    st.moveOriginY = oy;
    st.moveLastAt = now;
    src.moveActive = true;
    src.moveX = 0;
    src.moveY = 0;
    setMoveActiveUi(true);

    if (moveBaseRef.current) {
      moveBaseRef.current.style.opacity = '1';
      moveBaseRef.current.style.transform = `translate3d(${(ox - stickRadius).toFixed(1)}px, ${(oy - stickRadius).toFixed(1)}px, 0)`;
    }
    if (moveKnobRef.current) {
      moveKnobRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
    }
  };

  const handleAimDown = (e: React.PointerEvent<HTMLDivElement>) => {
    onUserGestureRef.current?.();
    const src = touchRef.current;
    const st = stateRef.current;
    if (st.aimPid !== null || e.pointerId === st.movePid) return;

    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    const now = performance.now();
    src.lastTouchAt = now;

    const rect = e.currentTarget.getBoundingClientRect();
    const pad = stickRadius + 6;
    const ox = clampVal(e.clientX - rect.left, pad, Math.max(pad, rect.width - pad));
    const oy = clampVal(e.clientY - rect.top, pad, Math.max(pad, rect.height - pad));

    st.aimPid = e.pointerId;
    st.aimOriginX = ox;
    st.aimOriginY = oy;
    st.aimLastAt = now;
    src.aimActive = true;
    src.aimX = 0;
    src.aimY = 0;
    setAimActiveUi(true);

    if (aimBaseRef.current) {
      aimBaseRef.current.style.opacity = '1';
      aimBaseRef.current.style.transform = `translate3d(${(ox - stickRadius).toFixed(1)}px, ${(oy - stickRadius).toFixed(1)}px, 0)`;
    }
    if (aimKnobRef.current) {
      aimKnobRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
    }
  };

  const handleLostCapture = (which: 'move' | 'aim', e: React.PointerEvent<HTMLDivElement>) => {
    const src = touchRef.current;
    const st = stateRef.current;
    if (which === 'move' && st.movePid === e.pointerId) {
      st.movePid = null;
      st.moveLastAt = 0;
      src.moveActive = false;
      src.moveX = 0;
      src.moveY = 0;
      src.moveJumpArmed = true;
      setMoveActiveUi(false);
      if (moveBaseRef.current) {
        moveBaseRef.current.style.opacity = '0';
        moveBaseRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
      }
      if (moveKnobRef.current) {
        moveKnobRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
      }
    } else if (which === 'aim' && st.aimPid === e.pointerId) {
      st.aimPid = null;
      st.aimLastAt = 0;
      src.aimActive = false;
      src.aimX = 0;
      src.aimY = 0;
      setAimActiveUi(false);
      if (aimBaseRef.current) {
        aimBaseRef.current.style.opacity = '0';
        aimBaseRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
      }
      if (aimKnobRef.current) {
        aimKnobRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
      }
    }
  };

  const bindAction = (kind: 'jump' | 'roll' | 'pick') => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      onUserGestureRef.current?.();
      e.stopPropagation();
      e.preventDefault();
      const src = touchRef.current;
      src.lastTouchAt = performance.now();
      setPressedBtn(kind);
      if (kind === 'jump') src.edgeJump = true;
      else if (kind === 'roll') src.edgeRoll = true;
      else src.edgePick = true;
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      setPressedBtn((prev) => (prev === kind ? null : prev));
    },
    onPointerCancel: () => setPressedBtn((prev) => (prev === kind ? null : prev)),
    onLostPointerCapture: () => setPressedBtn((prev) => (prev === kind ? null : prev)),
  });

  const leftIsMove = !settings.leftHanded;
  const pickHighlighted = Boolean(nearPickupLabel);

  const moveGuideBox = getElementScreenBox('move', geom, settings.leftHanded, settings.layoutOffsets);
  const aimGuideBox = getElementScreenBox('aim', geom, settings.leftHanded, settings.layoutOffsets);
  const pickBox = getElementScreenBox('pick', geom, settings.leftHanded, settings.layoutOffsets);
  const rollBox = getElementScreenBox('roll', geom, settings.leftHanded, settings.layoutOffsets);
  const jumpBox = getElementScreenBox('jump', geom, settings.leftHanded, settings.layoutOffsets);

  return (
    <div
      className="pointer-events-none fixed inset-0 z-20 overflow-hidden touch-none select-none"
      style={{ opacity: settings.opacity }}
    >
      {/* Sol analog rehberi (konum özelleştirilebilir) */}
      {!moveActiveUi && (
        <div
          className="pointer-events-none fixed flex items-center justify-center rounded-full border border-white/28 bg-white/[0.05]"
          style={{
            width: moveGuideBox.size,
            height: moveGuideBox.size,
            left: moveGuideBox.left,
            top: moveGuideBox.top,
          }}
        >
          <span className="font-display text-[10px] font-bold tracking-widest text-white/50">
            ‹ {t.touchMoveTag} ›
          </span>
        </div>
      )}

      {/* Sağ analog rehberi (konum özelleştirilebilir) */}
      {!aimActiveUi && (
        <div
          className="pointer-events-none fixed flex items-center justify-center rounded-full border border-[var(--amber)]/40 bg-[var(--amber)]/[0.06]"
          style={{
            width: aimGuideBox.size,
            height: aimGuideBox.size,
            left: aimGuideBox.left,
            top: aimGuideBox.top,
          }}
        >
          <span className="font-display text-[10px] font-bold tracking-widest text-[var(--amber)]/65">
            {t.touchAimTag}
          </span>
        </div>
      )}

      {/* Sol dokunma alanı (%42 genişlik) */}
      <div
        ref={moveZoneRef}
        onPointerDown={handleMoveDown}
        onLostPointerCapture={(e) => handleLostCapture('move', e)}
        className={`pointer-events-auto absolute top-16 bottom-0 w-[42%] touch-none ${
          leftIsMove ? 'left-0' : 'right-0'
        }`}
        aria-label={t.touchMoveTag}
      >
        <div
          ref={moveBaseRef}
          className="pointer-events-none absolute left-0 top-0 flex items-center justify-center rounded-full border-2 border-[var(--cyan)]/65 bg-[#080b11]/35 will-change-transform"
          style={{ width: baseSize, height: baseSize, opacity: 0 }}
        >
          <div
            ref={moveKnobRef}
            className="rounded-full border-2 border-[var(--cyan)] bg-[var(--cyan)]/35 shadow-lg will-change-transform"
            style={{ width: knobSize, height: knobSize }}
          />
        </div>
      </div>

      {/* Sağ dokunma alanı (%42 genişlik — dokun: oto nişan & ateş / sürükle: manuel / silahsız: yumruk) */}
      <div
        ref={aimZoneRef}
        onPointerDown={handleAimDown}
        onLostPointerCapture={(e) => handleLostCapture('aim', e)}
        className={`pointer-events-auto absolute top-16 bottom-0 w-[42%] touch-none ${
          leftIsMove ? 'right-0' : 'left-0'
        }`}
        aria-label={t.touchAimTag}
      >
        <div
          ref={aimBaseRef}
          className="pointer-events-none absolute left-0 top-0 flex items-center justify-center rounded-full border-2 border-[var(--amber)]/75 bg-[#080b11]/35 will-change-transform"
          style={{ width: baseSize, height: baseSize, opacity: 0 }}
        >
          <div
            ref={aimKnobRef}
            className="rounded-full border-2 border-[var(--amber)] bg-[var(--amber)]/40 shadow-lg will-change-transform"
            style={{ width: knobSize, height: knobSize }}
          />
        </div>
      </div>

      {/* Özelleştirilebilir 3 aksiyon butonu (AL/AT, YUVARLAN, ZIPLA) */}
      <button
        type="button"
        {...bindAction('pick')}
        style={{
          width: pickBox.size,
          height: pickBox.size,
          left: pickBox.left,
          top: pickBox.top,
          fontSize: geom.labelFontPx,
        }}
        className={`pointer-events-auto fixed z-30 flex items-center justify-center rounded-full border-2 font-display font-bold leading-none tracking-wide transition-transform touch-none ${
          pickHighlighted
            ? 'animate-pickup-pulse border-[var(--amber)] bg-[var(--amber)]/30 text-[var(--amber)]'
            : pressedBtn === 'pick'
              ? 'scale-95 border-[var(--amber)] bg-[var(--amber)]/50 text-white'
              : 'border-[var(--amber)]/75 bg-[#080b11]/74 text-[var(--amber)]'
        }`}
      >
        {nearPickupLabel || !hasWeapon ? t.touchPick : t.touchThrow}
      </button>

      <button
        type="button"
        {...bindAction('roll')}
        style={{
          width: rollBox.size,
          height: rollBox.size,
          left: rollBox.left,
          top: rollBox.top,
          fontSize: geom.rollFontPx,
        }}
        className={`pointer-events-auto fixed z-30 flex items-center justify-center rounded-full border-2 font-display font-bold leading-none tracking-tight transition-transform touch-none ${
          pressedBtn === 'roll'
            ? 'scale-95 border-[var(--cyan)] bg-[var(--cyan)]/50 text-white'
            : 'border-[var(--cyan)]/75 bg-[#080b11]/74 text-[var(--cyan)]'
        }`}
      >
        {t.touchRoll}
      </button>

      <button
        type="button"
        {...bindAction('jump')}
        style={{
          width: jumpBox.size,
          height: jumpBox.size,
          left: jumpBox.left,
          top: jumpBox.top,
          fontSize: geom.labelFontPx,
        }}
        className={`pointer-events-auto fixed z-30 flex items-center justify-center rounded-full border-2 font-display font-bold leading-none tracking-wide transition-transform touch-none ${
          pressedBtn === 'jump'
            ? 'scale-95 border-[var(--acid)] bg-[var(--acid)]/50 text-white'
            : 'border-[var(--acid)]/75 bg-[#080b11]/74 text-[var(--acid)]'
        }`}
      >
        {t.touchJump}
      </button>
    </div>
  );
}

interface TouchLayoutEditorProps {
  settings: ControlSettings;
  viewW: number;
  viewH: number;
  t: TranslationDict;
  onSave: (next: ControlSettings) => void;
  onClose: () => void;
}

const EDITOR_ELEMENTS: readonly ControlElementKey[] = ['move', 'aim', 'pick', 'roll', 'jump'];

/**
 * Etkileşimli dokunmatik düzenleyici:
 * Oyuncu HAREKET/NİŞAN analoglarını ve AL/YUVARLAN/ZIPLA butonlarını parmakla veya fareyle sürükler,
 * boyut (S/M/L) ve şeffaflık (%25-%100) değerlerini canlı olarak görüp kaydeder.
 */
export function TouchLayoutEditor({
  settings,
  viewW,
  viewH,
  t,
  onSave,
  onClose,
}: TouchLayoutEditorProps) {
  const [draft, setDraft] = useState<ControlSettings>(() => ({
    ...settings,
    layoutOffsets: settings.layoutOffsets ? { ...settings.layoutOffsets } : undefined,
  }));
  const [activeKey, setActiveKey] = useState<ControlElementKey | null>(null);
  const dragRef = useRef<{
    key: ControlElementKey;
    pid: number;
    startX: number;
    startY: number;
    origOffX: number;
    origOffY: number;
  } | null>(null);

  const geom = computeTouchGeometry(draft, viewW, viewH);

  const handlePointerDown = (key: ControlElementKey, e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    const cur = draft.layoutOffsets?.[key] ?? { x: 0, y: 0 };
    dragRef.current = {
      key,
      pid: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origOffX: cur.x,
      origOffY: cur.y,
    };
    setActiveKey(key);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.pid) return;
    e.preventDefault();
    const nextOffX = Math.round(clampVal(d.origOffX + (e.clientX - d.startX), -360, 360));
    const nextOffY = Math.round(clampVal(d.origOffY + (e.clientY - d.startY), -320, 320));
    setDraft((prev) => ({
      ...prev,
      layoutOffsets: {
        ...(prev.layoutOffsets ?? {}),
        [d.key]: { x: nextOffX, y: nextOffY },
      },
    }));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current && e.pointerId === dragRef.current.pid) {
      dragRef.current = null;
      setActiveKey(null);
    }
  };

  const metaFor = (key: ControlElementKey): { label: string; border: string; text: string; bg: string; font: number } => {
    switch (key) {
      case 'move':
        return {
          label: `‹ ${t.touchMoveTag} ›`,
          border: 'border-white/55',
          text: 'text-white/90',
          bg: 'bg-white/12',
          font: 10,
        };
      case 'aim':
        return {
          label: t.touchAimTag,
          border: 'border-[var(--amber)]',
          text: 'text-[var(--amber)]',
          bg: 'bg-[var(--amber)]/15',
          font: 10,
        };
      case 'pick':
        return {
          label: t.touchPick,
          border: 'border-[var(--amber)]',
          text: 'text-[var(--amber)]',
          bg: 'bg-[#080b11]/85',
          font: geom.labelFontPx,
        };
      case 'roll':
        return {
          label: t.touchRoll,
          border: 'border-[var(--cyan)]',
          text: 'text-[var(--cyan)]',
          bg: 'bg-[#080b11]/85',
          font: geom.rollFontPx,
        };
      case 'jump':
        return {
          label: t.touchJump,
          border: 'border-[var(--acid)]',
          text: 'text-[var(--acid)]',
          bg: 'bg-[#080b11]/85',
          font: geom.labelFontPx,
        };
    }
  };

  const handleReset = () => {
    setDraft((prev) => {
      const next = { ...prev };
      delete next.layoutOffsets;
      return next;
    });
  };

  const handleSave = () => {
    const cleanOffsets = sanitizeControlOffsets(draft.layoutOffsets);
    const next: ControlSettings = {
      ...draft,
      layoutOffsets: cleanOffsets,
    };
    if (!cleanOffsets) delete next.layoutOffsets;
    onSave(next);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-[#05080f]/86 backdrop-blur-sm touch-none select-none">
      {/* Subtle alignment grid */}
      <div
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(255,255,255,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.14) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
        }}
        aria-hidden="true"
      />

      {/* Top compact toolbar */}
      <div className="fixed left-1/2 top-3 z-20 flex w-[min(94vw,620px)] -translate-x-1/2 flex-col gap-2 rounded-2xl border border-white/15 bg-[#0c111b]/95 p-3 shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Move className="h-4 w-4 shrink-0 text-[var(--amber)]" />
            <div className="min-w-0">
              <div className="font-display text-sm font-bold tracking-wider text-white">
                {t.editLayoutTitle}
              </div>
              <div className="hidden truncate text-[11px] text-[var(--muted-foreground)] sm:block">
                {t.editLayoutHint}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleReset}
              className="flex min-h-[38px] items-center gap-1 rounded-lg border border-white/15 bg-[#080b11] px-2.5 font-display text-[11px] font-bold tracking-wider text-white/85 hover:border-white/35 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {t.resetLayout}
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="flex min-h-[38px] items-center gap-1 rounded-lg bg-[var(--amber)] px-3.5 font-display text-[11px] font-bold tracking-wider text-[#080b11] hover:bg-[#ffc147] cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" />
              {t.save}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 border-t border-white/10 pt-2 sm:grid-cols-2">
          <div className="flex items-center gap-2">
            <span className="shrink-0 text-[10px] font-semibold tracking-wider text-[var(--muted-foreground)]">
              {t.controlSize}
            </span>
            <div className="grid flex-1 grid-cols-3 gap-1">
              {(['sm', 'md', 'lg'] as ControlSize[]).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, controlSize: sz }))}
                  className={`min-h-[34px] rounded-md border font-display text-xs font-bold cursor-pointer ${
                    draft.controlSize === sz
                      ? 'border-[var(--amber)] bg-[var(--amber)]/20 text-[var(--amber)]'
                      : 'border-white/10 bg-[#080b11] text-[var(--muted-foreground)]'
                  }`}
                >
                  {sz === 'sm' ? t.sizeSm : sz === 'md' ? t.sizeMd : t.sizeLg}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2">
            <span className="shrink-0 text-[10px] font-semibold tracking-wider text-[var(--muted-foreground)]">
              {t.opacity}
            </span>
            <input
              type="range"
              min={0.25}
              max={1}
              step={0.05}
              value={draft.opacity}
              onChange={(e) => setDraft((prev) => ({ ...prev, opacity: Number(e.target.value) }))}
              className="h-7 flex-1 accent-[var(--cyan)]"
            />
            <span className="w-10 text-right font-display text-xs font-bold tabular-nums text-white">
              {Math.round(draft.opacity * 100)}%
            </span>
          </label>
        </div>
      </div>

      {/* Draggable preview controls */}
      <div className="fixed inset-0" style={{ opacity: draft.opacity }}>
        {EDITOR_ELEMENTS.map((key) => {
          const box = getElementScreenBox(key, geom, draft.leftHanded, draft.layoutOffsets);
          const meta = metaFor(key);
          const active = activeKey === key;
          return (
            <div
              key={key}
              role="button"
              tabIndex={0}
              onPointerDown={(e) => handlePointerDown(key, e)}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              style={{
                width: box.size,
                height: box.size,
                left: box.left,
                top: box.top,
                fontSize: meta.font,
              }}
              className={`fixed flex cursor-grab items-center justify-center rounded-full border-2 border-dashed font-display font-bold leading-none tracking-wide shadow-xl active:cursor-grabbing ${
                meta.border
              } ${meta.text} ${meta.bg} ${active ? 'scale-105 ring-2 ring-white' : ''}`}
            >
              {meta.label}
            </div>
          );
        })}
      </div>
    </div>
  );
}
