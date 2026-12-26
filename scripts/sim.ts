import { performance } from 'node:perf_hooks';
import {
  FIXED_STEP,
  MAPS,
  Match,
  createSeededRng,
  type DamageKind,
  type RosterEntry,
} from '../packages/game-core/src/index';
import type { BotLevel, MatchSettings } from '../packages/shared/src/index';

interface MapStats {
  mapName: string;
  rounds: number;
  durations: number[];
  suddenRounds: number;
  causes: Record<DamageKind | 'pit-push' | 'pit-self', number>;
  weaponKills: Record<string, number>;
}

const ROUNDS_PER_MAP = Number(process.env.SIM_ROUNDS || '200');
const BOT_LEVEL: BotLevel = (process.env.SIM_LEVEL as BotLevel) || 'normal';

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1]! + sorted[mid]!) / 2 : sorted[mid]!;
}

function pct(part: number, total: number): string {
  if (total <= 0) return '0.0%';
  return `${((part / total) * 100).toFixed(1)}%`;
}

function createBotRoster(): RosterEntry[] {
  return [
    { id: 'bot-0', name: 'Bot-1', ci: 0, bot: true },
    { id: 'bot-1', name: 'Bot-2', ci: 1, bot: true },
    { id: 'bot-2', name: 'Bot-3', ci: 2, bot: true },
    { id: 'bot-3', name: 'Bot-4', ci: 3, bot: true },
  ];
}

function runMapSimulation(mapIdx: number, level: BotLevel, targetRounds: number): MapStats {
  let simMs = 0;
  const clock = { now: () => simMs };
  const rng = createSeededRng(1000 + mapIdx * 97 + targetRounds);
  const settings: MatchSettings = {
    map: mapIdx,
    wins: targetRounds + 10,
    roundTime: 90,
    botCount: 4,
    botLevel: level,
    spawnRate: 'normal',
    barrels: true,
    teamMode: false,
    maxPlayers: 6,
  };
  const roster = createBotRoster();
  const match = new Match(mapIdx, settings, roster, { clock, rng });

  const stats: MapStats = {
    mapName: MAPS[mapIdx]?.name ?? `MAP_${mapIdx}`,
    rounds: 0,
    durations: [],
    suddenRounds: 0,
    causes: {
      gun: 0,
      punch: 0,
      boom: 0,
      sudden: 0,
      pit: 0,
      'pit-push': 0,
      'pit-self': 0,
    },
    weaponKills: {},
  };

  let inActiveRound = false;
  let roundElapsed = 0;
  let roundHadSudden = false;
  const maxSteps = targetRounds * 60 * 140;

  for (let step = 0; step < maxSteps && stats.rounds < targetRounds; step++) {
    simMs += FIXED_STEP * 1000;
    const prevPhase = match.phase;
    match.step(FIXED_STEP);

    if (prevPhase !== 'playing' && match.phase === 'playing') {
      inActiveRound = true;
      roundElapsed = 0;
      roundHadSudden = false;
    }

    if (inActiveRound) {
      roundElapsed += FIXED_STEP;
      if (match.sudden) roundHadSudden = true;
    }

    for (const ev of match.events) {
      if (ev.t === 'kill') {
        if (ev.kind === 'pit') {
          if (ev.k) stats.causes['pit-push'] += 1;
          else stats.causes['pit-self'] += 1;
          stats.causes.pit += 1;
        } else {
          stats.causes[ev.kind] += 1;
        }
        if (ev.kind === 'gun' && ev.k) {
          const killer = match.byId(ev.k);
          const wKey = killer?.weapon ?? 'last-shot';
          stats.weaponKills[wKey] = (stats.weaponKills[wKey] ?? 0) + 1;
        } else if (ev.kind === 'boom') {
          const killer = ev.k ? match.byId(ev.k) : undefined;
          const bKey = killer?.weapon === 'rocket' ? 'rocket-boom' : 'boom';
          stats.weaponKills[bKey] = (stats.weaponKills[bKey] ?? 0) + 1;
        } else if (ev.kind === 'punch') {
          stats.weaponKills.punch = (stats.weaponKills.punch ?? 0) + 1;
        }
      } else if (ev.t === 'roundwin' || ev.t === 'draw') {
        if (inActiveRound) {
          stats.rounds += 1;
          stats.durations.push(roundElapsed);
          if (roundHadSudden) stats.suddenRounds += 1;
          inActiveRound = false;
        }
      }
    }
    match.events.length = 0;

    // Prevent endless match end if somehow hit
    if (match.phase === 'matchend') {
      match.restart();
    }
  }

  return stats;
}

const t0 = performance.now();
console.log(`DROP OR DIE Simulation — ${ROUNDS_PER_MAP} rounds/map, 4 bots (${BOT_LEVEL})`);
console.log('='.repeat(78));

const totalCauses: Record<string, number> = {
  gun: 0,
  punch: 0,
  boom: 0,
  sudden: 0,
  'pit-push': 0,
  'pit-self': 0,
};
const totalWeapons: Record<string, number> = {};
const allDurations: number[] = [];
let totalRounds = 0;
let totalSudden = 0;

for (let i = 0; i < MAPS.length; i++) {
  const s = runMapSimulation(i, BOT_LEVEL, ROUNDS_PER_MAP);
  const totalKills =
    s.causes.gun + s.causes.punch + s.causes.boom + s.causes.sudden + s.causes.pit;
  console.log(
    `${s.mapName.padEnd(8)} | rounds=${String(s.rounds).padStart(3)} | median=${median(s.durations).toFixed(1).padStart(4)}s | sudden=${pct(s.suddenRounds, s.rounds).padStart(5)} | gun=${pct(s.causes.gun, totalKills).padStart(5)} punch=${pct(s.causes.punch, totalKills).padStart(5)} boom=${pct(s.causes.boom, totalKills).padStart(5)} pitPush=${pct(s.causes['pit-push'], totalKills).padStart(5)} pitSelf=${pct(s.causes['pit-self'], totalKills).padStart(5)}`,
  );
  totalRounds += s.rounds;
  totalSudden += s.suddenRounds;
  allDurations.push(...s.durations);
  for (const k of Object.keys(totalCauses)) {
    totalCauses[k] = (totalCauses[k] ?? 0) + (s.causes[k as keyof MapStats['causes']] ?? 0);
  }
  for (const [wk, cnt] of Object.entries(s.weaponKills)) {
    totalWeapons[wk] = (totalWeapons[wk] ?? 0) + cnt;
  }
}

const grandKills = Object.values(totalCauses).reduce((a, b) => a + b, 0);
console.log('-'.repeat(78));
console.log(
  `OVERALL  | rounds=${totalRounds} | median=${median(allDurations).toFixed(1)}s | sudden=${pct(totalSudden, totalRounds)} | gun=${pct(totalCauses.gun!, grandKills)} punch=${pct(totalCauses.punch!, grandKills)} boom=${pct(totalCauses.boom!, grandKills)} pitPush=${pct(totalCauses['pit-push']!, grandKills)} pitSelf=${pct(totalCauses['pit-self']!, grandKills)}`,
);
const sortedWeapons = Object.entries(totalWeapons).sort((a, b) => b[1] - a[1]);
console.log(
  'Weapons  | ' + sortedWeapons.map(([k, v]) => `${k}:${v} (${pct(v, grandKills)})`).join('  '),
);
console.log(`Elapsed  | ${((performance.now() - t0) / 1000).toFixed(2)}s`);
