import { Inject, Injectable, Logger } from '@nestjs/common';
import { nextEscalationAt, wallTimeToInstant } from '@seniorcare/shared';
import { and, asc, eq, gt } from 'drizzle-orm';
import { Clock } from '../../common/clock';
import { DB, type Database } from '../../database/database';
import { doses, seniorProfiles } from '../../database/schema';

const DAY = 86_400_000;

/**
 * Re-derives the UTC instant of upcoming doses from their wall-clock slot and the senior's zone.
 *
 * Instants are computed with the tz database of the runtime that materialised them. When the rules
 * of a zone change (Morocco's return to GMT on 2026-09-20), doses created by an older runtime would
 * ring one hour off. This job runs when a worker starts — the only moment the tz database can
 * change — and is idempotent: rows that are already correct are left untouched.
 */
@Injectable()
export class TzRealignService {
  private readonly logger = new Logger(TzRealignService.name);

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly clock: Clock,
  ) {}

  async run(pageSize = 500): Promise<number> {
    // Include yesterday: a dose that was one hour off may now be due later today.
    const since = new Date(this.clock.now().getTime() - DAY);
    let cursor = '00000000-0000-0000-0000-000000000000';
    let fixed = 0;
    for (;;) {
      const page = await this.db
        .select({ dose: doses, profile: seniorProfiles })
        .from(doses)
        .innerJoin(seniorProfiles, eq(seniorProfiles.userId, doses.seniorId))
        .where(and(eq(doses.status, 'PENDING'), gt(doses.scheduledAt, since), gt(doses.id, cursor)))
        .orderBy(asc(doses.id))
        .limit(pageSize);
      for (const { dose, profile } of page) {
        const expected = wallTimeToInstant(dose.localDate, dose.localTime, profile.timezone);
        if (expected.getTime() === dose.scheduledAt.getTime()) continue;
        await this.db
          .update(doses)
          .set({
            scheduledAt: expected,
            nextEscalationAt: nextEscalationAt(
              {
                status: 'PENDING',
                escalationLevel: dose.escalationLevel,
                scheduledAt: expected,
                snoozedUntil: dose.snoozedUntil,
              },
              profile,
            ),
          })
          .where(and(eq(doses.id, dose.id), eq(doses.status, 'PENDING')));
        fixed += 1;
      }
      if (page.length < pageSize) break;
      cursor = page[page.length - 1]!.dose.id;
    }
    if (fixed > 0) this.logger.warn(`Realigned ${fixed} upcoming dose(s) with the current tz database`);
    return fixed;
  }
}
