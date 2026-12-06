import { tzdataProblems, type TzdataProblem } from '@seniorcare/shared';
import type { Env } from '../config/env';

export class OutdatedTzdataError extends Error {
  constructor(readonly problems: TzdataProblem[]) {
    super(
      `Outdated tz database (runtime tz ${process.versions.tz ?? 'unknown'}): ` +
        problems
          .map((p) => `${p.zone} at ${p.at} should be UTC${fmt(p.offsetMinutes)} but is ${p.actualOffsetMinutes === null ? 'unknown' : `UTC${fmt(p.actualOffsetMinutes)}`} (${p.reason}; tzdata >= ${p.since})`)
          .join('; ') +
        '. Upgrade the Node.js runtime image.',
    );
    this.name = 'OutdatedTzdataError';
  }
}

const fmt = (minutes: number) => `${minutes >= 0 ? '+' : '-'}${Math.abs(minutes / 60)}`;

/**
 * Startup guard: a runtime with stale time-zone rules computes every reminder at the wrong hour.
 * In production the process refuses to start (the rollout stops on the failing pod); elsewhere the
 * problem is reported and the process continues.
 */
export function checkTzdata(
  env: Pick<Env, 'NODE_ENV' | 'TZDATA_ENFORCE'>,
  warn: (message: string) => void,
  problems: TzdataProblem[] = tzdataProblems(),
): void {
  if (problems.length === 0) return;
  const error = new OutdatedTzdataError(problems);
  if (env.TZDATA_ENFORCE ?? env.NODE_ENV === 'production') throw error;
  warn(error.message);
}
