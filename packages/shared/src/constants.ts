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
export const ALLOWED_WINS = [1, 3, 5, 10] as const;
export type TargetWinsOption = (typeof ALLOWED_WINS)[number];

export type TeamId = 0 | 1;

export interface TeamInfo {
  readonly id: TeamId;
  readonly key: 'blue' | 'red';
  readonly name: string;
  readonly short: string;
  readonly color: string;
}

export const TEAMS: readonly [TeamInfo, TeamInfo] = [
  { id: 0, key: 'blue', name: 'MAVİ', short: 'M', color: '#38bdf8' },
  { id: 1, key: 'red', name: 'KIRMIZI', short: 'K', color: '#fb7185' },
] as const;

export function getTeamWinnerKey(team: TeamId): string {
  return `team:${team}`;
}

export function parseTeamWinnerKey(winner: string | null | undefined): TeamId | null {
  if (winner === 'team:0') return 0;
  if (winner === 'team:1') return 1;
  return null;
}

