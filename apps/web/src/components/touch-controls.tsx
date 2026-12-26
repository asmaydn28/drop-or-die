'use client';

import { useEffect, useRef, useState } from 'react';
import {
  getStickRadiusPx,
  resetTouchInputSource,
  updateMoveStickState,
  type ControlSettings,
  type TouchInputSource,
} from '@drop-or-die/game-client';
import type { TranslationDict } from '@/i18n/tr';

function clampVal(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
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
 * - Sol analog (%42 sol alan): YALNIZCA yatay hareket (yukarı itince zıplamaz, flick takla atmaz).
 * - Sağ analog (%42 sağ alan): nişan + otomatik ateş (silahsızken yumruk).
 * - Ortadaki %16 ölü bölge sayesinde iki analog asla ekran ortasında üst üste binmez veya kaymaz.
 * - Sağ analoğun üstünde eşit boyutlu ve eşit aralıklı ZIPLA, YUVARLAN ve AL butonları yer alır.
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
  const [pressedBtn, setPressedBtn] = useState<'jump' | 'roll' | 'pick' | 'punch' | null>(null);

  useEffect(() => {
    onUserGestureRef.current = onUserGesture;
  }, [onUserGesture]);

  const safeW = Math.max(320, viewW || 667);
  const safeH = Math.max(300, viewH || 375);
  const stickRadius = getStickRadiusPx(settings.controlSize, safeW, safeH);
  const baseSize = stickRadius * 2;
  const knobSize = Math.round(stickRadius * 0.76);
  const maxTravel = Math.max(22, stickRadius - knobSize * 0.36);

  // Sağ analoğa daha yakın, çakışma garantili yay geometrisi (0° ZIPLA, 45° YUVARLAN, 90° AL + yanında YUMRUK)
  const sizeScale = settings.controlSize === 'sm' ? 0.92 : settings.controlSize === 'lg' ? 1.08 : 1;
  const guideSize = Math.round(clampVal(baseSize * 0.68, 66, 94));
  const btnSize = Math.round(clampVal(safeH * 0.162 * sizeScale, 56, 72));
  const punchSize = Math.round(clampVal(btnSize * 0.86, 48, 62));
  const btnGap = Math.round(clampVal(btnSize * 0.12, 6, 10));
  const edgeOffsetPx = Math.round(clampVal(safeW * 0.014, 8, 16));
  const stickBottomPx = Math.round(clampVal(safeH * 0.024, 8, 16));
  const guideSideOffsetPx = edgeOffsetPx + Math.round(clampVal(btnSize * 0.08, 4, 8));

  // Sağ analog rehber halkasının merkezi ve çakışma garantili yay yarıçapı (45° aralıkta kiriş >= btnSize + boşluk)
  const guideCenterSidePx = guideSideOffsetPx + guideSize / 2;
  const guideCenterBottomPx = stickBottomPx + guideSize / 2;
  const minArcChordGap = Math.round(clampVal(btnSize * 0.11, 6, 9));
  const minOrbitForNoOverlap = (btnSize + minArcChordGap) / (2 * Math.sin(Math.PI / 8));
  const orbitRadius = Math.max(guideSize / 2 + btnSize / 2 + btnGap, minOrbitForNoOverlap);
  const diag = orbitRadius * Math.SQRT1_2; // 45°

  // Çeyrek daire yay konumları (sol el modunda otomatik aynalanır)
  const alSidePx = Math.round(guideCenterSidePx - btnSize / 2);
  const alBottomPx = Math.round(guideCenterBottomPx + orbitRadius - btnSize / 2);

  const rollSidePx = Math.round(guideCenterSidePx + diag - btnSize / 2);
  const rollBottomPx = Math.round(guideCenterBottomPx + diag - btnSize / 2);

  const jumpSidePx = Math.round(guideCenterSidePx + orbitRadius - btnSize / 2);
  const jumpBottomPx = Math.round(guideCenterBottomPx - btnSize / 2);

  const punchGap = Math.round(clampVal(btnSize * 0.14, 8, 12));
  const punchSidePx = Math.round(jumpSidePx + btnSize + punchGap);
  const punchBottomPx = Math.round(guideCenterBottomPx - punchSize / 2);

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

    // iOS Safari güvenlik ağı: ekranda hiç parmak kalmadıysa takılı analogları sıfırla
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
    // Başka bir parmak zaten sol analogdaysa veya aynı parmak sağ analogdaysa yoksay
    if (st.movePid !== null || e.pointerId === st.aimPid) return;

    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Eski Safari'de capture başarısız olursa pencere listener'ı devralır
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
    // Başka bir parmak zaten sağ analogdaysa veya aynı parmak sol analogdaysa yoksay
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

  const bindAction = (kind: 'jump' | 'roll' | 'pick' | 'punch') => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      onUserGestureRef.current?.();
      e.stopPropagation();
      e.preventDefault();
      const src = touchRef.current;
      src.lastTouchAt = performance.now();
      setPressedBtn(kind);
      if (kind === 'jump') src.edgeJump = true;
      else if (kind === 'roll') src.edgeRoll = true;
      else if (kind === 'punch') src.edgePunch = true;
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
  const labelFontPx = Math.round(clampVal(btnSize * 0.185, 11, 14));
  const rollFontPx = Math.round(clampVal(btnSize * 0.15, 9, 12));

  const placeArcButton = (
    sidePx: number,
    bottomPx: number,
    fontSize: number = labelFontPx,
    size: number = btnSize,
  ): React.CSSProperties => {
    const bottomDelta = bottomPx - stickBottomPx;
    const sideDelta = sidePx - guideSideOffsetPx;
    return {
      width: size,
      height: size,
      fontSize,
      bottom: `calc(max(${stickBottomPx}px, env(safe-area-inset-bottom)) + ${bottomDelta}px)`,
      ...(leftIsMove
        ? {
            right: `calc(max(${guideSideOffsetPx}px, env(safe-area-inset-right)) + ${sideDelta}px)`,
          }
        : {
            left: `calc(max(${guideSideOffsetPx}px, env(safe-area-inset-left)) + ${sideDelta}px)`,
          }),
    };
  };

  return (
    <div
      className="pointer-events-none fixed inset-0 z-20 overflow-hidden touch-none select-none"
      style={{ opacity: settings.opacity }}
    >
      {/* Sol alan (%42 genişlik — ortadaki %16 boşluk sayesinde merkeze analog gelmez) */}
      <div
        ref={moveZoneRef}
        onPointerDown={handleMoveDown}
        onLostPointerCapture={(e) => handleLostCapture('move', e)}
        className={`pointer-events-auto absolute top-16 bottom-0 w-[42%] touch-none ${
          leftIsMove ? 'left-0' : 'right-0'
        }`}
        aria-label={t.touchMoveTag}
      >
        {/* Sönük rehber halka (parmak basılı değilken) */}
        {!moveActiveUi && (
          <div
            className="pointer-events-none absolute flex items-center justify-center rounded-full border border-white/25 bg-white/[0.04]"
            style={{
              width: guideSize,
              height: guideSize,
              bottom: `max(${stickBottomPx}px, env(safe-area-inset-bottom))`,
              ...(leftIsMove
                ? { left: `max(${guideSideOffsetPx}px, env(safe-area-inset-left))` }
                : { right: `max(${guideSideOffsetPx}px, env(safe-area-inset-right))` }),
            }}
          >
            <span className="font-display text-[10px] font-bold tracking-widest text-white/45">
              ‹ {t.touchMoveTag} ›
            </span>
          </div>
        )}

        {/* Dinamik yüzen hareket analoğu (yatay hareket + aşağı itince platformdan inme) */}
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

      {/* Sağ alan (%42 genişlik — nişan + otomatik ateş / silahsızken yumruk) */}
      <div
        ref={aimZoneRef}
        onPointerDown={handleAimDown}
        onLostPointerCapture={(e) => handleLostCapture('aim', e)}
        className={`pointer-events-auto absolute top-16 bottom-0 w-[42%] touch-none ${
          leftIsMove ? 'right-0' : 'left-0'
        }`}
        aria-label={t.touchAimTag}
      >
        {!aimActiveUi && (
          <div
            className="pointer-events-none absolute flex items-center justify-center rounded-full border border-[var(--amber)]/35 bg-[var(--amber)]/[0.05]"
            style={{
              width: guideSize,
              height: guideSize,
              bottom: `max(${stickBottomPx}px, env(safe-area-inset-bottom))`,
              ...(leftIsMove
                ? { right: `max(${guideSideOffsetPx}px, env(safe-area-inset-right))` }
                : { left: `max(${guideSideOffsetPx}px, env(safe-area-inset-left))` }),
            }}
          >
            <span className="font-display text-[10px] font-bold tracking-widest text-[var(--amber)]/60">
              {t.touchAimTag}
            </span>
          </div>
        )}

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

      {/* Sağ analoğu yay şeklinde saran eşit boyutlu yuvarlak tuşlar (AL / YUVARLAN / ZIPLA) */}
      <button
        type="button"
        {...bindAction('pick')}
        style={placeArcButton(alSidePx, alBottomPx)}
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
        style={placeArcButton(rollSidePx, rollBottomPx, rollFontPx)}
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
        style={placeArcButton(jumpSidePx, jumpBottomPx)}
        className={`pointer-events-auto fixed z-30 flex items-center justify-center rounded-full border-2 font-display font-bold leading-none tracking-wide transition-transform touch-none ${
          pressedBtn === 'jump'
            ? 'scale-95 border-[var(--acid)] bg-[var(--acid)]/50 text-white'
            : 'border-[var(--acid)]/75 bg-[#080b11]/74 text-[var(--acid)]'
        }`}
      >
        {t.touchJump}
      </button>

      <button
        type="button"
        {...bindAction('punch')}
        style={placeArcButton(punchSidePx, punchBottomPx, rollFontPx, punchSize)}
        className={`pointer-events-auto fixed z-30 flex items-center justify-center rounded-full border-2 font-display font-bold leading-none tracking-tight transition-transform touch-none ${
          pressedBtn === 'punch'
            ? 'scale-95 border-[var(--flame)] bg-[var(--flame)]/50 text-white'
            : 'border-[var(--flame)]/75 bg-[#080b11]/74 text-[var(--flame)]'
        }`}
      >
        {t.touchPunch}
      </button>
    </div>
  );
}
