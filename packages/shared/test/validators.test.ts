import { describe, expect, it } from 'vitest';
import {
  allow,
  safeColor,
  safeInput,
  safeName,
  safeRoster,
  safeSettings,
} from '@drop-or-die/shared';

describe('shared validators', () => {
  it('validates hex colors safely with default fallback', () => {
    expect(safeColor('#22e0ff')).toBe('#22e0ff');
    expect(safeColor('#ABCDEF')).toBe('#ABCDEF');
    expect(safeColor('red')).toBe('#ffb020');
    expect(safeColor('#fff')).toBe('#ffb020');
    expect(safeColor(null)).toBe('#ffb020');
  });

  it('sanitizes player names and strips control/HTML angle characters', () => {
    expect(safeName('  <b>Test\u0007</b>  ')).toBe('bTest/b');
    expect(safeName('')).toBe('Oyuncu');
    expect(safeName('   ')).toBe('Oyuncu');
    expect(safeName('12345678901234567890')).toHaveLength(14);
  });

  it('clamps and normalizes match settings', () => {
    const s = safeSettings({
      wins: 99,
      roundTime: 45,
      maxPlayers: 1,
      botCount: 10,
      botLevel: 'impossible',
      rate: 'turbo',
      barrels: false,
      shake: true,
      fx: 'low',
      map: 9,
    });
    expect(s).toEqual({
      wins: 5,
      roundTime: 90,
      maxPlayers: 2,
      botCount: 5,
      botLevel: 'normal',
      rate: 'normal',
      barrels: false,
      shake: true,
      fx: 'low',
      map: 3,
    });
  });

  it('preserves optional gungame mode in match settings', () => {
    const s = safeSettings({
      wins: 3,
      roundTime: 90,
      maxPlayers: 6,
      botCount: 3,
      botLevel: 'normal',
      rate: 'normal',
      barrels: true,
      shake: true,
      fx: 'high',
      map: 3,
      mode: 'gungame',
    });
    expect(s.mode).toBe('gungame');
    expect(s.map).toBe(3);
  });

  it('rejects non-object inputs and bounds numeric fields', () => {
    expect(safeInput(null)).toBeNull();
    expect(safeInput('bad')).toBeNull();
    const inp = safeInput({
      mx: 99,
      fire: 1,
      down: false,
      jump: true,
      punch: '',
      pick: 0,
      roll: false,
      aim: Number.NaN,
      ax: Number.POSITIVE_INFINITY,
      ay: true,
      aimMode: 'invalid',
    });
    expect(inp).toEqual({
      mx: 1,
      fire: true,
      down: false,
      jump: true,
      punch: false,
      pick: false,
      roll: false,
      aim: 0,
      ax: 0,
      ay: 0,
      aimMode: 'auto',
    });
  });

  it('filters roster entries with missing ids and caps at 8', () => {
    const roster = safeRoster([
      { id: '', name: 'Skip', color: '#22e0ff', ci: 1 },
      ...Array.from({ length: 10 }, (_, i) => ({
        id: `p${i}`,
        name: `P${i}`,
        color: 'invalid',
        ci: i,
        bot: i % 2 === 0,
      })),
    ]);
    expect(roster).toHaveLength(7);
    expect(roster[0]?.id).toBe('p0');
    expect(roster[0]?.color).toBe('#ffb020');
  });

  it('rate limits using injectable clock', () => {
    const bucket = {};
    expect(allow(bucket, 'in', 2, 1000, 100)).toBe(true);
    expect(allow(bucket, 'in', 2, 1000, 200)).toBe(true);
    expect(allow(bucket, 'in', 2, 1000, 300)).toBe(false);
    expect(allow(bucket, 'in', 2, 1000, 1200)).toBe(true);
  });
});
