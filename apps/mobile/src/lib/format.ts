import type { Dose } from '@seniorcare/shared';
import type { TFunction } from 'i18next';

type Medication = Dose['medication'];

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * HH:MM in the senior's time zone when given (a caregiver abroad still sees Moroccan times),
 * falling back to the device zone if `Intl` time-zone support is unavailable.
 */
export function clockTime(iso: string | Date, timeZone?: string): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  if (timeZone) {
    try {
      return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone }).format(d);
    } catch {
      // fall through
    }
  }
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** YYYY-MM-DD in the given time zone (device zone by default). */
export function localDate(d: Date = new Date(), timeZone?: string): string {
  if (timeZone) {
    try {
      return new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone }).format(d);
    } catch {
      // fall through
    }
  }
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** DD/MM/YYYY HH:MM, the Moroccan convention, in the senior time zone when given. */
export function dateTime(iso: string | Date, timeZone?: string): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  const [y, m, day] = localDate(d, timeZone).split('-');
  return `${day}/${m}/${y} ${clockTime(d, timeZone)}`;
}

export function addDays(d: Date, days: number): Date {
  const copy = new Date(d);
  copy.setDate(copy.getDate() + days);
  return copy;
}

export function startOfLocalDay(d: Date = new Date()): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function medName(m: Pick<Medication, 'displayName' | 'strength'>): string {
  return m.strength ? `${m.displayName} ${m.strength}` : m.displayName;
}

export function quantity(m: Pick<Medication, 'doseQuantity' | 'doseUnit'>): string {
  const qty = Number.isInteger(m.doseQuantity) ? String(m.doseQuantity) : m.doseQuantity.toFixed(1).replace('.', ',');
  return `${qty} ${m.doseUnit}`;
}

export function mealText(t: TFunction, m: Pick<Medication, 'mealInstruction'>): string {
  return m.mealInstruction === 'NONE' ? '' : t(`meal.${m.mealInstruction}`);
}

export function percent(rate: number | null | undefined): string {
  return rate === null || rate === undefined ? '—' : `${Math.round(rate * 100)} %`;
}
