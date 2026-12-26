const CALLSIGNS = [
  'Kıvılcım',
  'Şahin',
  'Bozkurt',
  'Fırtına',
  'Yıldırım',
  'Atmaca',
  'Kasırga',
  'Kartal',
  'Gölge',
  'Çelik',
  'Bora',
  'Pars',
  'Alev',
  'Kuzgun',
  'Tornado',
  'Rüzgar',
  'Şimşek',
  'Akrep',
  'Volkan',
  'Sancak',
] as const;

export function generateRandomNick(): string {
  const word = CALLSIGNS[Math.floor(Math.random() * CALLSIGNS.length)] ?? 'Savaşçı';
  const num = Math.floor(10 + Math.random() * 89);
  return `${word}${num}`;
}
