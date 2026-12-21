import { z } from 'zod';
import {
  ALLOWED_ROUND_TIMES,
  DEFAULT_PLAYER_COLOR,
  DEFAULT_PLAYER_NAME,
  HEX_COLOR_REGEX,
} from './constants';
import type {
  AimMode,
  BotLevel,
  InputState,
  MatchSettings,
  RosterEntry,
  RoundTimeOption,
  SpawnRate,
} from './types';

function clampNum(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function toFinite(v: unknown): number {
  if (typeof v === 'boolean' || v === null || v === undefined || v === '') return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export const HexColorSchema = z.string().regex(HEX_COLOR_REGEX);

export const BotLevelSchema = z.enum(['easy', 'normal', 'hard']);
export const SpawnRateSchema = z.enum(['slow', 'normal', 'fast']);
export const FxLevelSchema = z.enum(['low', 'high']);
export const AimModeSchema = z.enum(['mouse', 'stick', 'auto']);
export const GameModeSchema = z.enum(['ffa', 'gungame']);
export const CostumeIdSchema = z.enum(['soldier', 'ninja', 'pilot', 'robot', 'punk', 'crown']);

export const MatchSettingsSchema = z.object({
  wins: z.number().int().min(1).max(5),
  roundTime: z.union([z.literal(0), z.literal(60), z.literal(90), z.literal(120)]),
  maxPlayers: z.number().int().min(2).max(6),
  botCount: z.number().int().min(0).max(5),
  botLevel: BotLevelSchema,
  rate: SpawnRateSchema,
  barrels: z.boolean(),
  shake: z.boolean(),
  fx: FxLevelSchema,
  map: z.number().int().min(0).max(3),
  mode: GameModeSchema.optional(),
});

export const RosterEntrySchema = z.object({
  id: z.string().min(1).max(24),
  name: z.string().min(1).max(14),
  color: HexColorSchema,
  ci: z.number().int().min(0).max(5),
  bot: z.boolean(),
  host: z.boolean().optional(),
  ready: z.boolean().optional(),
  costume: CostumeIdSchema.optional(),
});

export const InputStateSchema = z.object({
  mx: z.number().finite().min(-1).max(1),
  fire: z.boolean(),
  down: z.boolean(),
  jump: z.boolean(),
  punch: z.boolean(),
  pick: z.boolean(),
  roll: z.boolean(),
  aim: z.number().finite(),
  ax: z.number().finite(),
  ay: z.number().finite(),
  aimMode: AimModeSchema,
});

export function safeColor(c: unknown): string {
  const parsed = HexColorSchema.safeParse(c);
  return parsed.success ? parsed.data : DEFAULT_PLAYER_COLOR;
}

export function safeName(n: unknown): string {
  const raw = n === null || n === undefined ? '' : String(n);
  const cleaned = raw
    .replace(/[\u0000-\u001f<>]/g, '')
    .trim()
    .slice(0, 14);
  return cleaned || DEFAULT_PLAYER_NAME;
}

export function safeSettings(input: unknown): MatchSettings {
  const s = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  const rawRound = Math.round(toFinite(s.roundTime));
  const roundTime: RoundTimeOption = (ALLOWED_ROUND_TIMES as readonly number[]).includes(rawRound)
    ? (rawRound as RoundTimeOption)
    : 90;
  const botLevelParsed = BotLevelSchema.safeParse(s.botLevel);
  const rateParsed = SpawnRateSchema.safeParse(s.rate);
  const botLevel: BotLevel = botLevelParsed.success ? botLevelParsed.data : 'normal';
  const rate: SpawnRate = rateParsed.success ? rateParsed.data : 'normal';

  const modeParsed = GameModeSchema.safeParse(s.mode);
  const normalized: MatchSettings = {
    wins: clampNum(Math.round(toFinite(s.wins)) || 3, 1, 5),
    roundTime,
    maxPlayers: clampNum(Math.round(toFinite(s.maxPlayers)) || 6, 2, 6),
    botCount: clampNum(Math.round(toFinite(s.botCount)), 0, 5),
    botLevel,
    rate,
    barrels: s.barrels !== false,
    shake: s.shake !== false,
    fx: s.fx === 'low' ? 'low' : 'high',
    map: clampNum(Math.round(toFinite(s.map)), 0, 3),
    ...(modeParsed.success ? { mode: modeParsed.data } : {}),
  };

  return MatchSettingsSchema.parse(normalized);
}

export function safeRoster(input: unknown): RosterEntry[] {
  if (!Array.isArray(input)) return [];
  const out: RosterEntry[] = [];
  for (const item of input.slice(0, 8)) {
    const x = item && typeof item === 'object' ? (item as Record<string, unknown>) : null;
    if (!x) continue;
    const id = String(x.id ?? '').slice(0, 24);
    if (!id) continue;
    const costumeParsed = CostumeIdSchema.safeParse(x.costume);
    const entry: RosterEntry = {
      id,
      name: safeName(x.name),
      color: safeColor(x.color),
      ci: clampNum(Math.round(toFinite(x.ci)), 0, 5),
      bot: Boolean(x.bot),
      host: Boolean(x.host),
      ready: Boolean(x.ready),
      ...(costumeParsed.success ? { costume: costumeParsed.data } : {}),
    };
    const parsed = RosterEntrySchema.safeParse(entry);
    if (parsed.success) out.push(parsed.data);
  }
  return out;
}

export function safeInput(input: unknown): InputState | null {
  if (!input || typeof input !== 'object') return null;
  const i = input as Record<string, unknown>;
  const aimModeParsed = AimModeSchema.safeParse(i.aimMode);
  const aimMode: AimMode = aimModeParsed.success ? aimModeParsed.data : 'auto';
  const normalized: InputState = {
    mx: clampNum(toFinite(i.mx), -1, 1),
    fire: Boolean(i.fire),
    down: Boolean(i.down),
    jump: Boolean(i.jump),
    punch: Boolean(i.punch),
    pick: Boolean(i.pick),
    roll: Boolean(i.roll),
    aim: toFinite(i.aim),
    ax: toFinite(i.ax),
    ay: toFinite(i.ay),
    aimMode,
  };
  const parsed = InputStateSchema.safeParse(normalized);
  return parsed.success ? parsed.data : null;
}

export function createDefaultInput(): InputState {
  return {
    mx: 0,
    fire: false,
    jump: false,
    punch: false,
    pick: false,
    roll: false,
    down: false,
    aim: 0,
    ax: 0,
    ay: 0,
    aimMode: 'auto',
  };
}

export interface RateBucketState {
  n: number;
  t: number;
}

export interface RateLimitedEntity {
  __r?: Record<string, RateBucketState>;
}

/** İstek hızı sınırlayıcı (mevcut allow() mantığı, enjekte edilebilir saat ile). */
export function allow(
  entity: RateLimitedEntity,
  key: string,
  limit: number,
  windowMs: number,
  nowMs?: number,
): boolean {
  const now = nowMs ?? (typeof performance !== 'undefined' ? performance.now() : Date.now());
  if (!entity.__r) entity.__r = {};
  let bucket = entity.__r[key];
  if (!bucket) {
    bucket = { n: 0, t: now };
    entity.__r[key] = bucket;
  }
  if (now - bucket.t > windowMs) {
    bucket.n = 0;
    bucket.t = now;
  }
  bucket.n += 1;
  return bucket.n <= limit;
}
