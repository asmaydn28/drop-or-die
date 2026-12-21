export const PROTO_VERSION = 1;
export const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

export interface PlayerColorOption {
  readonly n: string;
  readonly c: string;
}

export const PCOLORS: readonly PlayerColorOption[] = [
  { n: 'Kehribar', c: '#ffb020' },
  { n: 'Camgöbeği', c: '#22e0ff' },
  { n: 'Macenta', c: '#ff2e88' },
  { n: 'Asit', c: '#9dff3c' },
  { n: 'Kobalt', c: '#5b8cff' },
  { n: 'Alev', c: '#ff5a3c' },
];

export interface CostumeOption {
  readonly id: 'soldier' | 'ninja' | 'pilot' | 'robot' | 'punk' | 'crown';
  readonly n: string;
  readonly nEn: string;
}

export const COSTUMES: readonly CostumeOption[] = [
  { id: 'soldier', n: 'ASKER', nEn: 'SOLDIER' },
  { id: 'ninja', n: 'NİNJA', nEn: 'NINJA' },
  { id: 'pilot', n: 'PİLOT', nEn: 'PILOT' },
  { id: 'robot', n: 'ROBOT', nEn: 'BOT' },
  { id: 'punk', n: 'PUNK', nEn: 'PUNK' },
  { id: 'crown', n: 'KRAL', nEn: 'KING' },
];

export const SKINS: readonly string[] = [
  '#f0c39a',
  '#d99b6c',
  '#a9714a',
  '#7a4b2c',
  '#f6d5b8',
  '#c98a5e',
];

export const BOTNAMES: readonly string[] = [
  'Tetik',
  'Kabus',
  'Gölge',
  'Kasap',
  'Fırtına',
  'Pusu',
  'Barut',
  'Yıldırım',
  'Kıvılcım',
  'Çelik',
  'Zıpzıp',
  'Nişancı',
  'Demir',
  'Şimşek',
];

export const NAMES_A: readonly string[] = [
  'Çılgın',
  'Sessiz',
  'Kara',
  'Hızlı',
  'Ateşli',
  'Soğuk',
  'Yorgun',
  'Vahşi',
  'Gizli',
  'Kızgın',
];

export const NAMES_B: readonly string[] = [
  'Tetikçi',
  'Yumruk',
  'Kurt',
  'Şahin',
  'Panter',
  'Hayalet',
  'Bomba',
  'Kaptan',
  'Ninja',
  'Cellat',
];

export const DEFAULT_PLAYER_COLOR = '#ffb020';
export const DEFAULT_PLAYER_NAME = 'Oyuncu';
export const ALLOWED_ROUND_TIMES = [0, 60, 90, 120] as const;
