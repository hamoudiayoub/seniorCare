import { Controller, Get, HttpException, HttpStatus, Inject } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { tzdataProblems } from '@seniorcare/shared';
import { sql } from 'drizzle-orm';
import { Public } from '../../common/auth';
import { DB, type Database } from '../../database/database';

@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(@Inject(DB) private readonly db: Database) {}

  /** Liveness: the process is up (no dependency checks, to avoid restart storms). */
  @Get('live')
  live() {
    return { status: 'ok' };
  }

  /** Readiness: the instance can serve traffic (database reachable). */
  @Get('ready')
  async ready() {
    try {
      await this.db.execute(sql`select 1`);
      return { status: 'ok', checks: { database: 'up', tzdata: tzdataProblems().length === 0 ? 'current' : 'outdated' } };
    } catch {
      throw new HttpException({ status: 'error', checks: { database: 'down' } }, HttpStatus.SERVICE_UNAVAILABLE);
    }
  }
}
