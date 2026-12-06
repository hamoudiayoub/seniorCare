import { describe, expect, it } from 'vitest';
import { tzdataProblems, wallTimeToInstant } from './tzdata';

describe('tzdataProblems', () => {
  it('reports nothing when the runtime agrees with the expectations', () => {
    expect(tzdataProblems([{ zone: 'UTC', at: '2026-10-15T12:00:00Z', offsetMinutes: 0, since: 'x', reason: 'r' }])).toEqual([]);
  });

  it('reports a zone whose offset differs from the expected one', () => {
    const [problem] = tzdataProblems([{ zone: 'UTC', at: '2026-10-15T12:00:00Z', offsetMinutes: 60, since: 'x', reason: 'r' }]);
    expect(problem).toMatchObject({ zone: 'UTC', offsetMinutes: 60, actualOffsetMinutes: 0 });
  });

  it('reports an unknown zone', () => {
    const [problem] = tzdataProblems([{ zone: 'Nowhere/Land', at: '2026-10-15T12:00:00Z', offsetMinutes: 0, since: 'x', reason: 'r' }]);
    expect(problem?.actualOffsetMinutes).toBeNull();
  });

  it('agrees with Morocco summer 2026 (UTC+1) on every supported runtime', () => {
    expect(wallTimeToInstant('2026-06-15', '08:00', 'Africa/Casablanca').toISOString()).toBe('2026-06-15T07:00:00.000Z');
  });
});

describe('wallTimeToInstant', () => {
  it('resolves a wall-clock time in the zone', () => {
    expect(wallTimeToInstant('2026-03-29', '08:00', 'Europe/Paris').toISOString()).toBe('2026-03-29T06:00:00.000Z');
  });
});
