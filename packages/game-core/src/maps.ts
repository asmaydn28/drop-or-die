export interface TileDef {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly solid: boolean;
}

export interface MapTheme {
  readonly sky: readonly [string, string];
  readonly far: string;
  readonly mid: string;
  readonly accent: string;
  readonly glow: string;
  readonly fog: string;
}

export interface MapDef {
  readonly name: string;
  readonly pit: boolean;
  readonly theme: MapTheme;
  readonly tiles: readonly TileDef[];
  readonly spawns: readonly (readonly [number, number])[];
  readonly wspawn: readonly (readonly [number, number])[];
  readonly barrels: readonly (readonly [number, number])[];
}

export interface DecorBuildingFar {
  readonly x: number;
  readonly w: number;
  readonly h: number;
}

export interface DecorBuildingMid extends DecorBuildingFar {
  readonly lit: boolean;
}

export interface MapDecor {
  readonly far: readonly DecorBuildingFar[];
  readonly mid: readonly DecorBuildingMid[];
}

function T(x: number, y: number, w: number, h: number, solid: boolean): TileDef {
  return { x, y, w, h, solid };
}

/** js/world.js içindeki harita verileri birebir korunmuştur. */
export const MAPS: readonly MapDef[] = [
  {
    name: 'FABRİKA',
    pit: false,
    theme: {
      sky: ['#2a1608', '#0b0a12'],
      far: '#3a2113',
      mid: '#241a20',
      accent: '#ff7a18',
      glow: '#ffb020',
      fog: 'rgba(255,122,24,.07)',
    },
    tiles: [
      T(0, 820, 1600, 80, true),
      T(520, 740, 90, 80, true),
      T(990, 740, 90, 80, true),
      T(160, 680, 300, 20, false),
      T(1140, 680, 300, 20, false),
      T(610, 580, 380, 20, false),
      T(280, 450, 250, 18, false),
      T(1070, 450, 250, 18, false),
      T(680, 330, 240, 18, false),
    ],
    spawns: [
      [110, 820],
      [1490, 820],
      [310, 680],
      [1290, 680],
      [800, 580],
      [800, 330],
    ],
    wspawn: [
      [250, 680],
      [1350, 680],
      [800, 580],
      [405, 450],
      [1195, 450],
      [800, 330],
      [710, 820],
      [890, 820],
    ],
    barrels: [
      [652, 820],
      [948, 820],
      [1180, 680],
    ],
  },
  {
    name: 'ÇATILAR',
    pit: true,
    theme: {
      sky: ['#120a24', '#05070f'],
      far: '#1a1233',
      mid: '#241436',
      accent: '#ff2e88',
      glow: '#22e0ff',
      fog: 'rgba(34,224,255,.06)',
    },
    tiles: [
      T(0, 660, 360, 340, true),
      T(430, 740, 300, 260, true),
      T(810, 620, 270, 380, true),
      T(1180, 700, 420, 300, true),
      T(150, 610, 70, 50, true),
      T(1250, 650, 60, 50, true),
      T(350, 515, 220, 18, false),
      T(890, 470, 240, 18, false),
      T(1240, 545, 210, 18, false),
      T(600, 360, 230, 18, false),
    ],
    spawns: [
      [90, 660],
      [1500, 700],
      [560, 740],
      [940, 620],
      [460, 515],
      [715, 360],
    ],
    wspawn: [
      [265, 660],
      [1425, 700],
      [600, 740],
      [960, 620],
      [440, 515],
      [1010, 470],
      [715, 360],
      [1345, 545],
    ],
    barrels: [
      [305, 660],
      [1375, 700],
      [840, 620],
    ],
  },
  {
    name: 'METRO',
    pit: false,
    theme: {
      sky: ['#071a1c', '#05070f'],
      far: '#0d2429',
      mid: '#122a30',
      accent: '#9dff3c',
      glow: '#5b8cff',
      fog: 'rgba(91,140,255,.07)',
    },
    tiles: [
      T(0, 830, 1600, 70, true),
      T(600, 700, 400, 130, true),
      T(250, 720, 44, 110, true),
      T(1306, 720, 44, 110, true),
      T(110, 620, 270, 20, false),
      T(1220, 620, 270, 20, false),
      T(430, 490, 230, 18, false),
      T(940, 490, 230, 18, false),
      T(680, 370, 240, 18, false),
    ],
    spawns: [
      [80, 830],
      [1520, 830],
      [240, 620],
      [1360, 620],
      [800, 700],
      [800, 370],
    ],
    wspawn: [
      [200, 620],
      [1400, 620],
      [545, 490],
      [1055, 490],
      [800, 370],
      [800, 700],
      [440, 830],
      [1160, 830],
    ],
    barrels: [
      [500, 830],
      [1100, 830],
    ],
  },
  {
    name: 'KULE',
    pit: true,
    theme: {
      sky: ['#161029', '#05070f'],
      far: '#23183d',
      mid: '#1b1d36',
      accent: '#facc15',
      glow: '#22e0ff',
      fog: 'rgba(250,204,21,.06)',
    },
    tiles: [
      T(180, 770, 320, 220, true),
      T(1100, 770, 320, 220, true),
      T(610, 710, 380, 28, false),
      T(250, 610, 260, 20, false),
      T(1090, 610, 260, 20, false),
      T(630, 500, 340, 22, true),
      T(170, 410, 250, 18, false),
      T(1180, 410, 250, 18, false),
      T(590, 280, 420, 18, false),
    ],
    spawns: [
      [270, 770],
      [1330, 770],
      [800, 710],
      [800, 500],
      [295, 410],
      [1305, 410],
    ],
    wspawn: [
      [800, 280],
      [800, 500],
      [800, 710],
      [380, 610],
      [1220, 610],
      [295, 410],
      [1305, 410],
      [350, 770],
    ],
    barrels: [
      [430, 770],
      [1170, 770],
      [675, 500],
    ],
  },
];

export function decorFor(mapIdx: number): MapDecor {
  let s = mapIdx * 9973 + 17;
  const rnd = (): number => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
  const far: DecorBuildingFar[] = [];
  const mid: DecorBuildingMid[] = [];
  for (let x = -200; x < 2100; x += rnd() * 90 + 70) {
    far.push({ x, w: rnd() * 90 + 60, h: rnd() * 260 + 140 });
  }
  for (let x = -200; x < 2100; x += rnd() * 140 + 120) {
    mid.push({ x, w: rnd() * 130 + 90, h: rnd() * 200 + 120, lit: rnd() > 0.4 });
  }
  return { far, mid };
}

export const DECOR: readonly MapDecor[] = MAPS.map((_, i) => decorFor(i));
