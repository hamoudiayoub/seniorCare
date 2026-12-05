import { describe, expect, it } from 'vitest';
import { backoffMs, MAX_PUSH_ATTEMPTS } from './outbox.service';

describe('push backoff', () => {
  it('doubles from 10 s and caps at 30 min', () => {
    expect([1, 2, 3, 4].map(backoffMs)).toEqual([10_000, 20_000, 40_000, 80_000]);
    expect(backoffMs(20)).toBe(30 * 60_000);
  });

  it('gives up after a bounded number of attempts (~21 min of retries)', () => {
    const total = Array.from({ length: MAX_PUSH_ATTEMPTS - 1 }, (_, i) => backoffMs(i + 1)).reduce((a, b) => a + b, 0);
    expect(total).toBeLessThan(60 * 60_000);
  });
});
