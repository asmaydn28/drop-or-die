'use client';

import { useEffect, useRef, useState } from 'react';
import {
  DOUBLE_TAP_ROLL_MS,
  getActionButtonSizePx,
  getStickRadiusPx,
  resetTouchInputSource,
  updateMoveStickState,
  type ControlSettings,
  type TouchInputSource,
} from '@drop-or-die/game-client';
import type { TranslationDict } from '@/i18n/tr';

interface StickVisual {
  active: boolean;
  cx: number;
  cy: number;
  kx: number;
  ky: number;
}

const IDLE_STICK: StickVisual = { active: false, cx: 0, cy: 0, kx: 0, ky: 0 };

interface TouchControlsProps {
  touchRef: React.MutableRefObject<TouchInputSource>;
  settings: ControlSettings;
  viewW: number;
  viewH: number;
  hasWeapon: boolean;
  nearPickupLabel: string | null;
  t: TranslationDict;
}

/**
 * İki başparmaklı yüzen (floating) sanal analog ve eylem butonları.
 * - Sol yarı: hareket, yukarı itişte zıplama, aşağı itişte platformdan inme, flick/çift dokunuşta takla.
 * - Sağ yarı: nişan + otomatik ateş (ayarlanabilir).
 * - Her kontrol kendi pointerId'sini takip eder; iOS Safari takılı parmak korumalıdır.
 * - 60 Hz konum değerleri yalnızca `touchRef` içine yazılır (React re-render olmaz).
 */
export function TouchControls({
  touchRef,
  settings,
  viewW,
  viewH,
  hasWeapon,
  nearPickupLabel,
  t,
}: TouchControlsProps) {
  const moveZoneRef = useRef<HTMLDivElement | null>(null);
  const aimZoneRef = useRef<HTMLDivElement | null>(null);
  const moveKnobRef = useRef<HTMLDivElement | null>(null);
  const moveBaseRef = useRef<HTMLDivElement | null>(null);
  const aimKnobRef = useRef<HTMLDivElement | null>(null);
  const aimBaseRef = useRef<HTMLDivElement | null>(null);

  const [moveActiveUi, setMoveActiveUi] = useState(false);
  const [aimActiveUi, setAimActiveUi] = useState(false);
  const [pressedBtn, setPressedBtn] = useState<'punch' | 'pick' | 'roll' | null>(null);

  const stickRadius = getStickRadiusPx(settings.controlSize, viewW, viewH);
  const btnSize = getActionButtonSizePx(settings.controlSize, viewW, viewH);
  const knobSize = Math.round(stickRadius * 0.78);
  const baseSize = stickRadius * 2;
  const maxTravel = Math.max(24, stickRadius - knobSize * 0.36);

  const stateRef = useRef({
    movePid: null as number | null,
    moveOriginX: 0,
    moveOriginY: 0,
    moveLastAt: 0,
    moveLastTapAt: 0,
    aimPid: null as number | null,
    aimOriginX: 0,
    aimOriginY: 0,
    aimLastAt: 0,
    visMove: { ...IDLE_STICK },
    visAim: { ...IDLE_STICK },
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
        baseEl.style.transform = `translate3d(${cx - stickRadius}px, ${cy - stickRadius}px, 0)`;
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
        applyBase(moveBaseRef.current, moveKnobRef.current, st.moveOriginX, st.moveOriginY, dx, dy, true);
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
        applyBase(aimBaseRef.current, aimKnobRef.current, st.aimOriginX, st.aimOriginY, dx, dy, true);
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
    const src = touchRef.current;
    const st = stateRef.current;
    const now = performance.now();
    src.lastTouchAt = now;
    if (st.movePid !== null && now - st.moveLastAt < 650) return;

    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore capture failures on older Safari
    }

    // Çift dokunuş: takla
    if (now - st.moveLastTapAt < DOUBLE_TAP_ROLL_MS) {
      src.edgeRoll = true;
      st.moveLastTapAt = 0;
    } else {
      st.moveLastTapAt = now;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const ox = e.clientX - rect.left;
    const oy = e.clientY - rect.top;
    st.movePid = e.pointerId;
    st.moveOriginX = ox;
    st.moveOriginY = oy;
    st.moveLastAt = now;
    src.moveActive = true;
    src.moveX = 0;
    src.moveY = 0;
    src.moveJumpArmed = true;
    setMoveActiveUi(true);

    if (moveBaseRef.current) {
      moveBaseRef.current.style.opacity = '1';
      moveBaseRef.current.style.transform = `translate3d(${ox - stickRadius}px, ${oy - stickRadius}px, 0)`;
    }
    if (moveKnobRef.current) {
      moveKnobRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
    }
  };

  const handleAimDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const src = touchRef.current;
    const st = stateRef.current;
    const now = performance.now();
    src.lastTouchAt = now;
    if (st.aimPid !== null && now - st.aimLastAt < 650) return;

    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const ox = e.clientX - rect.left;
    const oy = e.clientY - rect.top;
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
      aimBaseRef.current.style.transform = `translate3d(${ox - stickRadius}px, ${oy - stickRadius}px, 0)`;
    }
    if (aimKnobRef.current) {
      aimKnobRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
    }
  };

  const handleLostCapture = (which: 'move' | 'aim') => {
    const src = touchRef.current;
    const st = stateRef.current;
    if (which === 'move') {
      st.movePid = null;
      src.moveActive = false;
      src.moveX = 0;
      src.moveY = 0;
      src.moveJumpArmed = true;
      setMoveActiveUi(false);
      if (moveBaseRef.current) moveBaseRef.current.style.opacity = '0';
    } else {
      st.aimPid = null;
      src.aimActive = false;
      src.aimX = 0;
      src.aimY = 0;
      setAimActiveUi(false);
      if (aimBaseRef.current) aimBaseRef.current.style.opacity = '0';
    }
  };

  const bindAction = (kind: 'punch' | 'pick' | 'roll') => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      e.preventDefault();
      const src = touchRef.current;
      src.lastTouchAt = performance.now();
      setPressedBtn(kind);
      if (kind === 'punch') src.edgePunch = true;
      else if (kind === 'pick') src.edgePick = true;
      else src.edgeRoll = true;
    },
    onPointerUp: () => setPressedBtn(null),
    onPointerCancel: () => setPressedBtn(null),
    onLostPointerCapture: () => setPressedBtn(null),
  });

  const leftIsMove = !settings.leftHanded;
  const pickHighlighted = Boolean(nearPickupLabel);
  const sidePos = leftIsMove
    ? { right: 'max(0.75rem, env(safe-area-inset-right))' }
    : { left: 'max(0.75rem, env(safe-area-inset-left))' };
  const rollSidePos = leftIsMove
    ? { left: 'max(0.75rem, env(safe-area-inset-left))' }
    : { right: 'max(0.75rem, env(safe-area-inset-right))' };

  return (
    <div
      className="pointer-events-none absolute inset-0 z-20 overflow-hidden"
      style={{ opacity: settings.opacity }}
    >
      {/* Sol yarım (veya sol-el modunda sağ yarım) yüzen analog alanı */}
      <div
        ref={moveZoneRef}
        onPointerDown={handleMoveDown}
        onLostPointerCapture={() => handleLostCapture('move')}
        className={`pointer-events-auto absolute top-14 bottom-0 w-1/2 touch-none ${
          leftIsMove ? 'left-0' : 'right-0'
        }`}
        aria-label={t.touchMoveTag}
      >
        {/* Sönük rehber halka (parmak basılı değilken) */}
        {!moveActiveUi && (
          <div
            className="pointer-events-none absolute flex items-center justify-center rounded-full border border-white/20 bg-white/[0.04]"
            style={{
              width: Math.round(baseSize * 0.72),
              height: Math.round(baseSize * 0.72),
              bottom: 'max(1.1rem, env(safe-area-inset-bottom))',
              ...(leftIsMove
                ? { left: 'max(1.2rem, env(safe-area-inset-left))' }
                : { right: 'max(1.2rem, env(safe-area-inset-right))' }),
            }}
          >
            <span className="font-display text-[10px] font-bold tracking-widest text-white/35">
              {t.touchMoveTag}
            </span>
          </div>
        )}

        {/* Dinamik yüzen analog */}
        <div
          ref={moveBaseRef}
          className="pointer-events-none absolute left-0 top-0 flex items-center justify-center rounded-full border-2 border-[var(--cyan)]/60 bg-[#080b11]/35 transition-opacity duration-75"
          style={{ width: baseSize, height: baseSize, opacity: 0 }}
        >
          <div className="absolute top-1.5 h-1.5 w-1.5 rounded-full bg-[var(--acid)]/80" />
          <div
            ref={moveKnobRef}
            className="rounded-full border-2 border-[var(--cyan)] bg-[var(--cyan)]/35 shadow-lg"
            style={{ width: knobSize, height: knobSize }}
          />
        </div>
      </div>

      {/* Sağ yarım (veya sol-el modunda sol yarım) yüzen nişan + ateş analog alanı */}
      <div
        ref={aimZoneRef}
        onPointerDown={handleAimDown}
        onLostPointerCapture={() => handleLostCapture('aim')}
        className={`pointer-events-auto absolute top-14 bottom-0 w-1/2 touch-none ${
          leftIsMove ? 'right-0' : 'left-0'
        }`}
        aria-label={t.touchAimTag}
      >
        {!aimActiveUi && (
          <div
            className="pointer-events-none absolute flex items-center justify-center rounded-full border border-[var(--amber)]/25 bg-[var(--amber)]/[0.04]"
            style={{
              width: Math.round(baseSize * 0.72),
              height: Math.round(baseSize * 0.72),
              bottom: 'max(1.1rem, env(safe-area-inset-bottom))',
              ...(leftIsMove
                ? { right: 'max(1.6rem, env(safe-area-inset-right))' }
                : { left: 'max(1.6rem, env(safe-area-inset-left))' }),
            }}
          >
            <span className="font-display text-[10px] font-bold tracking-widest text-[var(--amber)]/45">
              {t.touchAimTag}
            </span>
          </div>
        )}

        <div
          ref={aimBaseRef}
          className="pointer-events-none absolute left-0 top-0 flex items-center justify-center rounded-full border-2 border-[var(--amber)]/70 bg-[#080b11]/35 transition-opacity duration-75"
          style={{ width: baseSize, height: baseSize, opacity: 0 }}
        >
          <div
            ref={aimKnobRef}
            className="rounded-full border-2 border-[var(--amber)] bg-[var(--amber)]/40 shadow-lg"
            style={{ width: knobSize, height: knobSize }}
          />
        </div>
      </div>

      {/* Sağ kenar ergonomik eylem butonları (≥ 46px; analog merkezini kapatmaz) */}
      <div
        className="pointer-events-auto absolute flex flex-col gap-2.5"
        style={{
          ...sidePos,
          top: '34%',
        }}
      >
        <button
          type="button"
          {...bindAction('punch')}
          style={{ width: btnSize, height: btnSize }}
          className={`flex items-center justify-center rounded-full border-2 font-display text-[10px] font-bold tracking-wider text-white transition-transform touch-none ${
            pressedBtn === 'punch'
              ? 'scale-95 border-[var(--magenta)] bg-[var(--magenta)]/55'
              : 'border-[var(--magenta)]/75 bg-[#080b11]/70'
          }`}
        >
          {t.touchPunch}
        </button>

        <button
          type="button"
          {...bindAction('pick')}
          style={{ width: btnSize, height: btnSize }}
          className={`flex items-center justify-center rounded-full border-2 font-display text-[10px] font-bold tracking-wider transition-transform touch-none ${
            pickHighlighted
              ? 'animate-pickup-pulse border-[var(--amber)] bg-[var(--amber)]/30 text-[var(--amber)]'
              : pressedBtn === 'pick'
                ? 'scale-95 border-[var(--amber)] bg-[var(--amber)]/50 text-white'
                : 'border-white/30 bg-[#080b11]/65 text-white/85'
          }`}
        >
          {nearPickupLabel || !hasWeapon ? t.touchPick : t.touchThrow}
        </button>
      </div>

      {/* İsteğe bağlı küçük TAKLA butonu (hareket tarafının üst-kenarı) */}
      <button
        type="button"
        {...bindAction('roll')}
        style={{
          ...rollSidePos,
          width: Math.max(46, Math.round(btnSize * 0.92)),
          height: Math.max(46, Math.round(btnSize * 0.92)),
          top: '44%',
        }}
        className={`pointer-events-auto absolute flex items-center justify-center rounded-full border-2 font-display text-[10px] font-bold tracking-wider text-[var(--cyan)] transition-transform touch-none ${
          pressedBtn === 'roll'
            ? 'scale-95 border-[var(--cyan)] bg-[var(--cyan)]/45 text-white'
            : 'border-[var(--cyan)]/60 bg-[#080b11]/65'
        }`}
      >
        {t.touchRoll}
      </button>
    </div>
  );
}
