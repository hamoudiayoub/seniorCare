import { clockTime, dateTime, localDate, medName, percent, quantity } from './format';

describe('format', () => {
  it('shows times in the senior time zone, wherever the caregiver is', () => {
    // 07:00 UTC is 08:00 in Casablanca (UTC+1 in June 2026, before the return to GMT).
    expect(clockTime('2026-06-15T07:00:00.000Z', 'Africa/Casablanca')).toBe('08:00');
    expect(clockTime('2026-06-15T07:00:00.000Z', 'Europe/Paris')).toBe('09:00');
  });

  it('computes the calendar day in the senior time zone', () => {
    expect(localDate(new Date('2026-06-15T23:30:00.000Z'), 'Africa/Casablanca')).toBe('2026-06-16');
    expect(localDate(new Date('2026-06-15T23:30:00.000Z'), 'UTC')).toBe('2026-06-15');
  });

  it('falls back to the device zone for an unknown time zone', () => {
    expect(clockTime('2026-06-15T07:00:00.000Z', 'Not/AZone')).toMatch(/^\d{2}:\d{2}$/);
  });

  it('formats medicine names and quantities', () => {
    expect(medName({ displayName: 'Metformine', strength: '850 mg' })).toBe('Metformine 850 mg');
    expect(medName({ displayName: 'Vitamine D', strength: null })).toBe('Vitamine D');
    expect(quantity({ doseQuantity: 1, doseUnit: 'comprimé' })).toBe('1 comprimé');
    expect(quantity({ doseQuantity: 0.5, doseUnit: 'comprimé' })).toBe('0,5 comprimé');
  });

  it('formats adherence rates', () => {
    expect(percent(0.874)).toBe('87 %');
    expect(percent(null)).toBe('—');
  });
});

describe('dateTime', () => {
  it('uses the Moroccan day-first convention', () => {
    // June 2026: identical on every tz database version (the GMT switch happened in September).
    expect(dateTime('2026-06-05T07:30:00.000Z', 'Africa/Casablanca')).toBe('05/06/2026 08:30');
  });
});
