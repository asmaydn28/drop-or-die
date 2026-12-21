export interface Rng {
  /** [0, 1) aralığında sözde-rastgele sayı döndürür. */
  next(): number;
}

export interface Clock {
  /** Milisaniye cinsinden monotonik zaman döndürür. */
  now(): number;
}

/** Deterministik testler için mulberry32 tabanlı tohumlu PRNG. */
export function createSeededRng(seed: number): Rng {
  let state = seed >>> 0;
  return {
    next(): number {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  };
}

export function createDefaultRng(): Rng {
  return {
    next(): number {
      return Math.random();
    },
  };
}

export function createSystemClock(): Clock {
  return {
    now(): number {
      if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
        return performance.now();
      }
      return Date.now();
    },
  };
}

export interface ManualClock extends Clock {
  advance(ms: number): void;
  set(ms: number): void;
}

export function createManualClock(initialMs = 0): ManualClock {
  let current = initialMs;
  return {
    now(): number {
      return current;
    },
    advance(ms: number): void {
      current += ms;
    },
    set(ms: number): void {
      current = ms;
    },
  };
}
