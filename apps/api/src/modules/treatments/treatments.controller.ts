import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  createTreatmentSchema,
  medicationSearchQuerySchema,
  updateTreatmentSchema,
  type Medication,
  type MedicationSearchQuery,
  type Treatment,
} from '@seniorcare/shared';
import type { z } from 'zod';
import { CurrentUser, type AuthUser } from '../../common/auth';
import { zod } from '../../common/zod.pipe';
import { TreatmentsService } from './treatments.service';

const uuid = new ParseUUIDPipe({ version: '4' });

@Controller()
export class TreatmentsController {
  constructor(private readonly treatments: TreatmentsService) {}

  @Get('medications')
  search(@Query(zod(medicationSearchQuerySchema)) query: MedicationSearchQuery): Promise<Medication[]> {
    return this.treatments.searchMedications(query);
  }

  @Get('seniors/:seniorId/treatments')
  list(
    @CurrentUser() user: AuthUser,
    @Param('seniorId', uuid) seniorId: string,
    @Query('includeArchived') includeArchived?: string,
  ): Promise<Treatment[]> {
    return this.treatments.list(user, seniorId, includeArchived === 'true');
  }

  @Post('seniors/:seniorId/treatments')
  create(
    @CurrentUser() user: AuthUser,
    @Param('seniorId', uuid) seniorId: string,
    @Body(zod(createTreatmentSchema)) body: z.output<typeof createTreatmentSchema>,
  ): Promise<Treatment> {
    return this.treatments.create(user, seniorId, body);
  }

  @Patch('seniors/:seniorId/treatments/:treatmentId')
  update(
    @CurrentUser() user: AuthUser,
    @Param('seniorId', uuid) seniorId: string,
    @Param('treatmentId', uuid) treatmentId: string,
    @Body(zod(updateTreatmentSchema)) body: z.output<typeof updateTreatmentSchema>,
  ): Promise<Treatment> {
    return this.treatments.update(user, seniorId, treatmentId, body);
  }

  @Delete('seniors/:seniorId/treatments/:treatmentId')
  @HttpCode(204)
  archive(
    @CurrentUser() user: AuthUser,
    @Param('seniorId', uuid) seniorId: string,
    @Param('treatmentId', uuid) treatmentId: string,
  ): Promise<void> {
    return this.treatments.archive(user, seniorId, treatmentId);
  }
}
