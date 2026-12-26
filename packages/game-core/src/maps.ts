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
  readonly w: number;
  readonly h: number;
  readonly pit: boolean;
  readonly preview: string;
  readonly barrelCount: number;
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

/**
 * 4 tamamen bağımsız, çukursuz (pit: false), gerçekçi arena.
 * Her haritanın kendi boyutları (KALE 2400×1080 geniş arena) ve
 * her tur rastgele seçilen varil aday noktaları vardır.
 */
export const MAPS: readonly MapDef[] = [
  // 0: DÖKÜMHANE — Endüstriyel çelik & eritme ocağı (1600×900, pit: false)
  {
    name: 'DÖKÜMHANE',
    w: 1600,
    h: 900,
    pit: false,
    preview: '/maps/foundry.jpg',
    barrelCount: 3,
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
      // İkiz eritme sütunları / siper blokları
      T(460, 725, 100, 95, true),
      T(1040, 725, 100, 95, true),
      // Yan vinç geçitleri
      T(90, 650, 290, 20, false),
      T(1220, 650, 290, 20, false),
      // Orta yüksek döküm köprüsü
      T(580, 560, 440, 22, false),
      // Üst kedi yolları
      T(250, 435, 250, 18, false),
      T(1100, 435, 250, 18, false),
      T(665, 310, 270, 18, false),
    ],
    spawns: [
      [110, 820],
      [1490, 820],
      [230, 650],
      [1370, 650],
      [800, 560],
      [800, 310],
    ],
    wspawn: [
      [230, 650],
      [1370, 650],
      [800, 560],
      [375, 435],
      [1225, 435],
      [800, 310],
      [690, 820],
      [910, 820],
      [510, 725],
      [1090, 725],
    ],
    barrels: [
      [640, 820],
      [800, 820],
      [960, 820],
      [340, 820],
      [1260, 820],
      [350, 650],
      [1250, 650],
      [650, 560],
      [950, 560],
      [510, 725],
      [1090, 725],
      [375, 435],
      [1225, 435],
    ],
  },

  // 1: LİMAN — Yağmurlu gece konteyner iskelesi (1600×900, pit: false)
  {
    name: 'LİMAN',
    w: 1600,
    h: 900,
    pit: false,
    preview: '/maps/harbor.jpg',
    barrelCount: 3,
    theme: {
      sky: ['#091326', '#040812'],
      far: '#11223a',
      mid: '#182b3f',
      accent: '#22e0ff',
      glow: '#ff7b3b',
      fog: 'rgba(34,224,255,.07)',
    },
    tiles: [
      // Tam boy ıslak asfalt iskele zemini (düşmek yok!)
      T(0, 820, 1600, 80, true),
      // Yük konteyneri siperleri (katı, atlanabilir / üstüne çıkılabilir)
      T(200, 710, 220, 110, true),
      T(690, 690, 220, 130, true),
      T(1180, 710, 220, 110, true),
      // Üst istif konteyner ve iskele köprüleri
      T(120, 550, 260, 20, false),
      T(460, 590, 190, 18, false),
      T(950, 590, 190, 18, false),
      T(1220, 550, 260, 20, false),
      // Dev liman vinci üst köprüleri
      T(580, 420, 440, 20, false),
      T(290, 320, 220, 18, false),
      T(1090, 320, 220, 18, false),
    ],
    spawns: [
      [90, 820],
      [1510, 820],
      [555, 820],
      [1045, 820],
      [800, 690],
      [800, 420],
    ],
    wspawn: [
      [310, 710],
      [800, 690],
      [1290, 710],
      [250, 550],
      [1350, 550],
      [555, 590],
      [1045, 590],
      [800, 420],
      [400, 320],
      [1200, 320],
    ],
    barrels: [
      [460, 820],
      [555, 590],
      [1045, 590],
      [1140, 820],
      [310, 710],
      [1290, 710],
      [250, 550],
      [1350, 550],
      [650, 420],
      [950, 420],
      [400, 320],
      [1200, 320],
    ],
  },

  // 2: METRO — Yeraltı tren istasyonu ve park etmiş vagon (1600×900, pit: false)
  {
    name: 'METRO',
    w: 1600,
    h: 900,
    pit: false,
    preview: '/maps/metro.jpg',
    barrelCount: 3,
    theme: {
      sky: ['#071a1c', '#05070f'],
      far: '#0d2429',
      mid: '#122a30',
      accent: '#9dff3c',
      glow: '#5b8cff',
      fog: 'rgba(91,140,255,.07)',
    },
    tiles: [
      // Tam boy istasyon zemini
      T(0, 830, 1600, 70, true),
      // Merkezde park etmiş çelik metro vagonu (çatıdan çatışma!)
      T(540, 695, 520, 135, true),
      // Bilet gişesi / beton kolon blokları
      T(210, 720, 64, 110, true),
      T(1326, 720, 64, 110, true),
      // Alt geçit yürüyüş platformları
      T(70, 595, 310, 20, false),
      T(1220, 595, 310, 20, false),
      // Asma kat (mezzanine) çelik yolları
      T(410, 470, 240, 18, false),
      T(950, 470, 240, 18, false),
      T(660, 340, 280, 18, false),
    ],
    spawns: [
      [85, 830],
      [1515, 830],
      [220, 595],
      [1380, 595],
      [800, 695],
      [800, 340],
    ],
    wspawn: [
      [210, 595],
      [1390, 595],
      [530, 470],
      [1070, 470],
      [800, 340],
      [680, 695],
      [920, 695],
      [410, 830],
      [1190, 830],
    ],
    barrels: [
      [360, 830],
      [475, 830],
      [1125, 830],
      [1240, 830],
      [615, 695],
      [985, 695],
      [110, 595],
      [1490, 595],
      [530, 470],
      [1070, 470],
    ],
  },

  // 3: KALE — DEV GENİŞLETİLMİŞ fırtınalı kale avlusu (2400×1080, pit: false, kamera uzaklaşır!)
  {
    name: 'KALE',
    w: 2400,
    h: 1080,
    pit: false,
    preview: '/maps/citadel.jpg',
    barrelCount: 5,
    theme: {
      sky: ['#101528', '#050811'],
      far: '#1c243d',
      mid: '#151c30',
      accent: '#facc15',
      glow: '#38bdf8',
      fog: 'rgba(250,204,21,.06)',
    },
    tiles: [
      // Tam boy geniş kale avlusu (düşmek yok!)
      T(0, 980, 2400, 100, true),
      // Sol & Sağ beton sığınaklar (bunkers)
      T(240, 855, 220, 125, true),
      T(1940, 855, 220, 125, true),
      // Orta avluda kademeli kale temeli
      T(960, 865, 480, 115, true),
      T(1060, 740, 280, 125, true),
      // Alt geçiş köprüleri
      T(540, 800, 320, 20, false),
      T(1540, 800, 320, 20, false),
      // Orta seviye sur platformları
      T(90, 680, 310, 20, false),
      T(700, 640, 280, 20, false),
      T(1420, 640, 280, 20, false),
      T(2000, 680, 310, 20, false),
      // Yüksek gözetleme köprüleri
      T(420, 505, 300, 20, false),
      T(1020, 500, 360, 22, false),
      T(1680, 505, 300, 20, false),
      // En tepe gözetleme kulesi balkonları
      T(740, 355, 230, 18, false),
      T(1430, 355, 230, 18, false),
      T(1080, 280, 240, 18, false),
    ],
    spawns: [
      [110, 980],
      [2290, 980],
      [700, 980],
      [1700, 980],
      [1200, 740],
      [1200, 500],
    ],
    wspawn: [
      [350, 855],
      [2050, 855],
      [700, 800],
      [1700, 800],
      [245, 680],
      [2155, 680],
      [840, 640],
      [1560, 640],
      [570, 505],
      [1830, 505],
      [1200, 500],
      [1200, 280],
      [855, 355],
      [1545, 355],
    ],
    barrels: [
      [530, 980],
      [880, 980],
      [1520, 980],
      [1870, 980],
      [350, 855],
      [2050, 855],
      [1010, 865],
      [1390, 865],
      [700, 800],
      [1700, 800],
      [245, 680],
      [2155, 680],
      [840, 640],
      [1560, 640],
      [570, 505],
      [1830, 505],
      [1070, 500],
      [1330, 500],
    ],
  },
];

export function decorFor(mapIdx: number): MapDecor {
  const map = MAPS[mapIdx] ?? MAPS[0]!;
  const maxW = map.w + 500;
  let s = mapIdx * 9973 + 17;
  const rnd = (): number => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
  const far: DecorBuildingFar[] = [];
  const mid: DecorBuildingMid[] = [];
  for (let x = -220; x < maxW; x += rnd() * 90 + 70) {
    far.push({ x, w: rnd() * 95 + 60, h: rnd() * 270 + 150 });
  }
  for (let x = -220; x < maxW; x += rnd() * 140 + 120) {
    mid.push({ x, w: rnd() * 135 + 90, h: rnd() * 210 + 120, lit: rnd() > 0.4 });
  }
  return { far, mid };
}

export const DECOR: readonly MapDecor[] = MAPS.map((_, i) => decorFor(i));
