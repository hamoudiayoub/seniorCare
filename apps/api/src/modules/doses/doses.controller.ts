import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import {
  adherenceQuerySchema,
  currentStreak,
  dailyAdherence,
  dosesQuerySchema,
  intakeRequestSchema,
  snoozeRequestSchema,
  summarize,
  syncIntakesRequestSchema,
  type AdherenceQuery,
  type AdherenceReport,
  type Dose,
  type DosesQuery,
  type IntakeResult,
  type PlanResponse,
  type SnoozeRequest,
  type SyncIntakesResponse,
} from '@seniorcare/shared';
import { Inject } from '@nestjs/common';
import { and, between, eq } from 'drizzle-orm';
import type { z } from 'zod';
import { CurrentUser, type AuthUser } from '../../common/auth';
import { zod } from '../../common/zod.pipe';
import { DB, type Database } from '../../database/database';
import { doses } from '../../database/schema';
import { AccessService } from '../seniors/access.service';
import { DosesService } from './doses.service';

const uuid = new ParseUUIDPipe({ version: '4' });

@Controller()
export class DosesController {
  constructor(
    private readonly doses: DosesService,
    private readonly access: AccessService,
    @Inject(DB) private readonly db: Database,
  ) {}

  @Get('seniors/:seniorId/doses')
  list(
    @CurrentUser() user: AuthUser,
    @Param('seniorId', uuid) seniorId: string,
    @Query(zod(dosesQuerySchema)) query: DosesQuery,
  ): Promise<Dose[]> {
    return this.doses.listDoses(user, seniorId, new Date(query.from), new Date(query.to));
  }

  @Get('seniors/:seniorId/plan')
  plan(@CurrentUser() user: AuthUser, @Param('seniorId', uuid) seniorId: string): Promise<PlanResponse> {
    return this.doses.plan(user, seniorId);
  }

  @Post('doses/:doseId/intake')
  @HttpCode(200)
  intake(
    @CurrentUser() user: AuthUser,
    @Param('doseId', uuid) doseId: string,
    @Body(zod(intakeRequestSchema)) body: z.output<typeof intakeRequestSchema>,
  ): Promise<IntakeResult> {
    return this.doses.recordIntake(user, doseId, body);
  }

  @Post('doses/:doseId/snooze')
  @HttpCode(200)
  snooze(
    @CurrentUser() user: AuthUser,
    @Param('doseId', uuid) doseId: string,
    @Body(zod(snoozeRequestSchema)) body: SnoozeRequest,
  ): Promise<Dose> {
    return this.doses.snooze(user, doseId, body.minutes);
  }

  @Post('sync/intakes')
  @HttpCode(200)
  sync(
    @CurrentUser() user: AuthUser,
    @Body(zod(syncIntakesRequestSchema)) body: z.output<typeof syncIntakesRequestSchema>,
  ): Promise<SyncIntakesResponse> {
    return this.doses.syncIntakes(user, body);
  }

  @Get('seniors/:seniorId/adherence')
  async adherence(
    @CurrentUser() user: AuthUser,
    @Param('seniorId', uuid) seniorId: string,
    @Query(zod(adherenceQuerySchema)) query: AdherenceQuery,
  ): Promise<AdherenceReport> {
    await this.access.assertRead(user, seniorId, 'adherence');
    const rows = await this.db
      .select({
        status: doses.status,
        scheduledAt: doses.scheduledAt,
        takenAt: doses.takenAt,
        localDate: doses.localDate,
      })
      .from(doses)
      .where(and(eq(doses.seniorId, seniorId), between(doses.localDate, query.from, query.to)));
    const days = dailyAdherence(rows, query.from, query.to);
    return {
      seniorId,
      from: query.from,
      to: query.to,
      totals: summarize(rows),
      currentStreakDays: currentStreak(days),
      days,
    };
  }
}
