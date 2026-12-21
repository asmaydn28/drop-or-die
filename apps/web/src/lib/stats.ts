export interface LocalStats {
  matches: number;
  wins: number;
  kills: number;
  deaths: number;
  totalDamage: number;
}

export const EMPTY_STATS: LocalStats = {
  matches: 0,
  wins: 0,
  kills: 0,
  deaths: 0,
  totalDamage: 0,
};

const STORAGE_KEY = 'dd_v2_stats';

export function loadLocalStats(): LocalStats {
  if (typeof window === 'undefined') return { ...EMPTY_STATS };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...EMPTY_STATS };
    const parsed = JSON.parse(raw) as Partial<LocalStats>;
    return {
      matches: Number.isFinite(parsed.matches) ? Math.max(0, Math.trunc(Number(parsed.matches))) : 0,
      wins: Number.isFinite(parsed.wins) ? Math.max(0, Math.trunc(Number(parsed.wins))) : 0,
      kills: Number.isFinite(parsed.kills) ? Math.max(0, Math.trunc(Number(parsed.kills))) : 0,
      deaths: Number.isFinite(parsed.deaths) ? Math.max(0, Math.trunc(Number(parsed.deaths))) : 0,
      totalDamage: Number.isFinite(parsed.totalDamage)
        ? Math.max(0, Math.trunc(Number(parsed.totalDamage)))
        : 0,
    };
  } catch {
    return { ...EMPTY_STATS };
  }
}

export function recordMatchStats(
  prev: LocalStats,
  result: { won: boolean; kills: number; deaths: number; dmg: number },
): LocalStats {
  const next: LocalStats = {
    matches: prev.matches + 1,
    wins: prev.wins + (result.won ? 1 : 0),
    kills: prev.kills + Math.max(0, Math.trunc(result.kills)),
    deaths: prev.deaths + Math.max(0, Math.trunc(result.deaths)),
    totalDamage: prev.totalDamage + Math.max(0, Math.trunc(result.dmg)),
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}
