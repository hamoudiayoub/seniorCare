import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { alertsQuerySchema, type Alert, type AlertsPage, type AlertsQuery } from '@seniorcare/shared';
import { CurrentUser, type AuthUser } from '../../common/auth';
import { zod } from '../../common/zod.pipe';
import { AlertsService } from './alerts.service';

@Controller('alerts')
export class AlertsController {
  constructor(private readonly alerts: AlertsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query(zod(alertsQuerySchema)) query: AlertsQuery): Promise<AlertsPage> {
    return this.alerts.list(user, query);
  }

  @Post(':alertId/acknowledge')
  @HttpCode(200)
  acknowledge(
    @CurrentUser() user: AuthUser,
    @Param('alertId', new ParseUUIDPipe({ version: '4' })) alertId: string,
  ): Promise<Alert> {
    return this.alerts.acknowledge(user, alertId);
  }
}
