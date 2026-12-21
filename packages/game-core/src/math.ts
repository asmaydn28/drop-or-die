import type { Rng } from './rng';

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function approach(v: number, target: number, delta: number): number {
  return v < target ? Math.min(v + delta, target) : Math.max(v - delta, target);
}

export function ang(x1: number, y1: number, x2: number, y2: number): number {
  return Math.atan2(y2 - y1, x2 - x1);
}

export function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function randRange(rng: Rng, min: number, max: number): number {
  return min + rng.next() * (max - min);
}

export function randInt(rng: Rng, min: number, max: number): number {
  return Math.floor(min + rng.next() * (max - min + 1));
}

export function pickOne<T>(rng: Rng, arr: readonly T[]): T {
  const idx = Math.floor(rng.next() * arr.length);
  const item = arr[idx];
  if (item === undefined) {
    throw new Error('pickOne called on empty array');
  }
  return item;
}
