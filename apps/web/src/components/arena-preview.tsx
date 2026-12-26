'use client';

import { useState } from 'react';
import { MAPS, WH, WW, type WeaponKey } from '@drop-or-die/game-core';

interface ArenaThemePreview {
  skyTop: string;
  skyMid: string;
  skyBot: string;
  slab: string;
  slabTop: string;
  oneWay: string;
  accent: string;
  glow: string;
}

const PREVIEW_THEMES: readonly ArenaThemePreview[] = [
  // 0: DÖKÜMHANE
  {
    skyTop: '#160c09',
    skyMid: '#361a0e',
    skyBot: '#0b090e',
    slab: '#1f242e',
    slabTop: '#ff961c',
    oneWay: '#5c6678',
    accent: '#ff7a18',
    glow: '#ffbe3d',
  },
  // 1: LİMAN
  {
    skyTop: '#061224',
    skyMid: '#12294a',
    skyBot: '#070f1d',
    slab: '#192638',
    slabTop: '#38bdf8',
    oneWay: '#4d6785',
    accent: '#38bdf8',
    glow: '#fbbf24',
  },
  // 2: METRO
  {
    skyTop: '#041216',
    skyMid: '#0a2228',
    skyBot: '#05090e',
    slab: '#141f24',
    slabTop: '#f5b726',
    oneWay: '#46616a',
    accent: '#9dff3c',
    glow: '#4da3ff',
  },
  // 3: KALE
  {
    skyTop: '#0b1024',
    skyMid: '#1d2240',
    skyBot: '#0b1224',
    slab: '#1a2234',
    slabTop: '#facc15',
    oneWay: '#5c6987',
    accent: '#facc15',
    glow: '#38bdf8',
  },
];

interface ArenaThumbnailProps {
  mapIdx: number;
  className?: string;
  showGeometryOverlay?: boolean;
}

/**
 * Renders the realistic generated arena preview painting with an optional crisp
 * miniature schematic overlay of the actual `MAPS` platform layout.
 */
export function ArenaThumbnail({
  mapIdx,
  className = 'w-full h-16',
  showGeometryOverlay = true,
}: ArenaThumbnailProps) {
  const [retryCount, setRetryCount] = useState(0);
  const [imgFailed, setImgFailed] = useState(false);
  const map = MAPS[mapIdx] ?? MAPS[0]!;
  const th = PREVIEW_THEMES[mapIdx] ?? PREVIEW_THEMES[0]!;
  const mw = map.w || WW;
  const mh = map.h || WH;
  const gradId = `arena-sky-${mapIdx}`;
  const imgSrc = map.preview
    ? retryCount > 0
      ? `${map.preview}?r=${retryCount}`
      : map.preview
    : null;

  return (
    <div className={`relative overflow-hidden bg-[#080b11] ${className}`}>
      {imgSrc && !imgFailed ? (
        <img
          src={imgSrc}
          alt={map.name}
          loading="eager"
          decoding="async"
          onError={() => {
            if (retryCount < 1) {
              setRetryCount((c) => c + 1);
            } else {
              setImgFailed(true);
            }
          }}
          className="h-full w-full object-cover object-center"
        />
      ) : null}

      {/* Fallback gradient + silhouettes when preview image unavailable */}
      {(!map.preview || imgFailed) && (
        <svg
          viewBox={`0 0 ${mw} ${mh}`}
          preserveAspectRatio="xMidYMid slice"
          className="absolute inset-0 h-full w-full"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={th.skyTop} />
              <stop offset="58%" stopColor={th.skyMid} />
              <stop offset="100%" stopColor={th.skyBot} />
            </linearGradient>
          </defs>
          <rect x={0} y={0} width={mw} height={mh} fill={`url(#${gradId})`} />
        </svg>
      )}

      {/* Subtle readability vignette */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(6,9,15,0.18) 0%, rgba(6,9,15,0.12) 45%, rgba(6,9,15,0.68) 100%)',
        }}
        aria-hidden="true"
      />

      {/* Crisp platform geometry overlay matching exact map dimensions */}
      {showGeometryOverlay && (
        <svg
          viewBox={`0 0 ${mw} ${mh}`}
          preserveAspectRatio="xMidYMid slice"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-55"
          aria-hidden="true"
        >
          {map.tiles.map((tile, i) =>
            tile.solid ? (
              <g key={i}>
                <rect
                  x={tile.x}
                  y={tile.y}
                  width={tile.w}
                  height={tile.h}
                  fill="#05080f"
                  fillOpacity={imgFailed ? 0.92 : 0.42}
                />
                <rect
                  x={tile.x}
                  y={tile.y}
                  width={tile.w}
                  height={14}
                  fill={th.slabTop}
                  fillOpacity={imgFailed ? 0.95 : 0.72}
                />
              </g>
            ) : (
              <rect
                key={i}
                x={tile.x}
                y={tile.y}
                width={tile.w}
                height={Math.max(tile.h, 20)}
                rx={4}
                fill={th.oneWay}
                fillOpacity={imgFailed ? 0.95 : 0.7}
              />
            ),
          )}
        </svg>
      )}
    </div>
  );
}

interface WeaponSilhouetteProps {
  weapon: WeaponKey | null;
  color?: string;
  className?: string;
}

/**
 * Crisp side-profile silhouettes matching the Phaser 4 weapon designs for HUD and menu showcase.
 */
export function WeaponSilhouette({
  weapon,
  color = '#f4ece1',
  className = 'h-5 w-11',
}: WeaponSilhouetteProps) {
  if (!weapon) {
    return (
      <svg viewBox="0 0 44 20" className={className} fill="none" aria-hidden="true">
        <path
          d="M14 14V9.5c0-1.1.9-2 2-2h1.5V6.5c0-.8.7-1.5 1.5-1.5h1c.8 0 1.5.7 1.5 1.5V6h1c.8 0 1.5.7 1.5 1.5V8h1c.8 0 1.5.7 1.5 1.5v4c0 1.7-1.3 3-3 3H17c-1.7 0-3-1.3-3-3Z"
          fill={color}
          fillOpacity="0.9"
        />
      </svg>
    );
  }

  switch (weapon) {
    case 'pistol':
      return (
        <svg viewBox="0 0 48 20" className={className} fill="none" aria-hidden="true">
          <path d="M12 6h22v5H20l-2 7h-5l1.5-7H12V6Z" fill={color} />
          <rect x="27" y="4.5" width="7" height="1.8" rx="0.8" fill={color} opacity="0.65" />
          <rect x="14" y="7.5" width="14" height="1.6" rx="0.8" fill="#080b11" opacity="0.35" />
        </svg>
      );
    case 'uzi':
      return (
        <svg viewBox="0 0 48 20" className={className} fill="none" aria-hidden="true">
          <path d="M9 6h24v5.5H26l1 7h-4.5l-.8-7H16l-1.5 6.5h-4L12 11.5H9V6Z" fill={color} />
          <rect x="33" y="7.5" width="6" height="2.4" rx="0.8" fill={color} />
          <rect x="14" y="7.3" width="14" height="1.8" rx="0.8" fill="#080b11" opacity="0.35" />
        </svg>
      );
    case 'shotgun':
      return (
        <svg viewBox="0 0 54 20" className={className} fill="none" aria-hidden="true">
          <path d="M4 13.5 11 9h20v4H18l-2 4h-3l1-4H4v.5Z" fill={color} />
          <rect x="22" y="6.8" width="28" height="2.8" rx="1" fill={color} />
          <rect x="27" y="10.2" width="11" height="3.2" rx="1" fill="#080b11" opacity="0.4" />
        </svg>
      );
    case 'rifle':
      return (
        <svg viewBox="0 0 56 20" className={className} fill="none" aria-hidden="true">
          <path d="M4 13.5 10 8.5h22v4.5h-6l2 5h-4l-2.2-5H17l-1.2 4h-3.6l1-4H4v.5Z" fill={color} />
          <rect x="32" y="8" width="20" height="2.5" rx="1" fill={color} />
          <rect x="18" y="5.5" width="9" height="2.5" rx="0.8" fill={color} opacity="0.7" />
        </svg>
      );
    case 'rocket':
      return (
        <svg viewBox="0 0 56 20" className={className} fill="none" aria-hidden="true">
          <rect x="6" y="6" width="38" height="8" rx="2" fill={color} />
          <path d="M44 7.5 52 10l-8 2.5v-5Z" fill={color} />
          <rect x="2" y="4.8" width="5" height="10.4" rx="1" fill={color} opacity="0.75" />
          <rect x="18" y="13.5" width="4" height="5" rx="1" fill={color} />
          <rect x="14" y="8.5" width="22" height="2.4" rx="0.8" fill="#080b11" opacity="0.35" />
        </svg>
      );
    case 'sniper':
      return (
        <svg viewBox="0 0 60 20" className={className} fill="none" aria-hidden="true">
          <path d="M3 13.5 10 9h20v4H18l-1.5 4.2H13L14 13H3v.5Z" fill={color} />
          <rect x="29" y="8.4" width="29" height="2.2" rx="0.8" fill={color} />
          <rect x="17" y="4.5" width="16" height="3" rx="1.2" fill={color} />
          <rect x="55" y="7.4" width="4" height="4.2" rx="0.8" fill={color} />
        </svg>
      );
  }
}

interface FighterPreviewProps {
  color: string;
  name: string;
  weapon: WeaponKey | null;
}

/**
 * Compact tactical character preview matching the Phaser 4 helmeted fighter rig.
 */
export function FighterPreview({ color, name, weapon }: FighterPreviewProps) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#080b11]/85 px-3 py-2.5">
      <svg viewBox="0 0 64 64" className="h-14 w-14 shrink-0" aria-hidden="true">
        <ellipse cx="32" cy="57" rx="15" ry="3.5" fill="#000" opacity="0.52" />
        {/* Flowing scarf */}
        <path d="M22 25 Q11 27 7 34 L12 37 Q17 32 24 30 Z" fill={color} opacity="0.9" stroke="#070a10" strokeWidth="1.4" />
        {/* Backpack */}
        <rect x="14" y="25" width="8" height="15" rx="2.5" fill="#18202c" stroke="#070a10" strokeWidth="1.8" />
        <rect x="16" y="28" width="4" height="3" rx="0.6" fill={color} opacity="0.7" />
        {/* Legs + knee pads + combat boots */}
        <rect x="22.5" y="40" width="7" height="13" rx="2.5" fill="#161d29" stroke="#070a10" strokeWidth="1.8" />
        <rect x="24" y="45" width="5" height="4" rx="1" fill="#2d3748" />
        <path d="M21.5 52 H31 Q33 53 33 56 H21 Z" fill="#10151e" stroke="#070a10" strokeWidth="1.4" />
        <rect x="33" y="40" width="7" height="13" rx="2.5" fill="#263042" stroke="#070a10" strokeWidth="1.8" />
        <rect x="34.5" y="45" width="5" height="4" rx="1" fill="#3b475d" />
        <path d="M32 52 H41.5 Q43.5 53 43.5 56 H31.5 Z" fill="#161d2a" stroke="#070a10" strokeWidth="1.4" />
        {/* Torso armor + plate carrier + molle pouches */}
        <rect x="20" y="23" width="23" height="20" rx="5" fill={color} stroke="#070a10" strokeWidth="2.2" />
        <rect x="23.5" y="26" width="16" height="11" rx="2.5" fill="#192130" stroke="#070a10" strokeWidth="1.4" />
        <rect x="25.5" y="30" width="3.5" height="5" rx="0.8" fill="#2c374c" />
        <rect x="30" y="30" width="3.5" height="5" rx="0.8" fill="#2c374c" />
        <rect x="34.5" y="30" width="3.5" height="5" rx="0.8" fill="#2c374c" />
        <path d="M22 25 L41 37" stroke="#ffffff" strokeOpacity="0.24" strokeWidth="2" />
        <rect x="21" y="38.5" width="21" height="3.5" fill="#0f141e" />
        <rect x="31" y="38.5" width="5" height="3.5" rx="0.6" fill="#fbbf24" />
        {/* Gloved aiming arm */}
        <rect x="36" y="29" width="14" height="6" rx="2.8" fill={color} stroke="#070a10" strokeWidth="1.8" />
        <rect x="46" y="29" width="6" height="6" rx="2" fill="#192130" stroke="#070a10" strokeWidth="1.4" />
        {/* Head + ballistic helmet + ear comm + boom mic + glossy visor */}
        <circle cx="32" cy="16.5" r="9.8" fill="#f1c27d" stroke="#070a10" strokeWidth="2.2" />
        <path d="M21 17 Q21 5.5 32.5 5.5 Q43.5 6 43.5 15 L39 16 L24 16 Z" fill="#222c3e" stroke="#070a10" strokeWidth="2.1" />
        <rect x="29.5" y="6.2" width="5.5" height="8.5" rx="1.6" fill={color} stroke="#070a10" strokeWidth="1.2" />
        <rect x="22" y="14" width="4.5" height="7" rx="1.5" fill="#141a24" stroke="#070a10" strokeWidth="1.2" />
        <path d="M24 20 Q29 24 35 22" stroke="#111620" strokeWidth="1.4" fill="none" />
        <rect x="31.5" y="13.5" width="11" height="5.6" rx="2.2" fill="#090d16" stroke="#070a10" strokeWidth="1.3" />
        <rect x="33.5" y="14.9" width="7.2" height="2.7" rx="1" fill="#38e4ff" />
        <path d="M35 15 L37.2 15 L35.8 17.4 L34 17.4 Z" fill="#ffffff" opacity="0.85" />
      </svg>
      <div className="min-w-0 flex-1">
        <div className="truncate font-display text-sm font-bold tracking-wide text-white">
          {name.trim() || 'OYUNCU'}
        </div>
        <div className="mt-0.5 flex items-center gap-2 text-[10px] font-semibold tracking-wider text-[var(--muted-foreground)]">
          <span
            className="inline-block h-2 w-2 rounded-xs shrink-0"
            style={{ backgroundColor: color }}
          />
          <WeaponSilhouette weapon={weapon} color={color} className="h-3.5 w-9 opacity-85" />
        </div>
      </div>
    </div>
  );
}
