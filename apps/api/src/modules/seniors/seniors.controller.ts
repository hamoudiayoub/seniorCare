import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import {
  acceptInvitationSchema,
  createSeniorSchema,
  updateSeniorSettingsSchema,
  type AcceptInvitationRequest,
  type CareLink,
  type CodeResponse,
  type Senior,
  type SeniorOverview,
  type UpdateSeniorSettingsRequest,
} from '@seniorcare/shared';
import type { z } from 'zod';
import { CurrentUser, Roles, type AuthUser } from '../../common/auth';
import { zod } from '../../common/zod.pipe';
import { SeniorsService } from './seniors.service';

const uuid = new ParseUUIDPipe({ version: '4' });

@Controller()
export class SeniorsController {
  constructor(private readonly seniors: SeniorsService) {}

  @Post('seniors')
  @Roles('CAREGIVER')
  create(
    @CurrentUser() user: AuthUser,
    @Body(zod(createSeniorSchema)) body: z.output<typeof createSeniorSchema>,
  ): Promise<Senior> {
    return this.seniors.create(user, body);
  }

  @Get('seniors')
  @Roles('CAREGIVER')
  overview(@CurrentUser() user: AuthUser): Promise<SeniorOverview[]> {
    return this.seniors.overview(user);
  }

  @Get('seniors/:seniorId')
  get(@CurrentUser() user: AuthUser, @Param('seniorId', uuid) seniorId: string): Promise<Senior> {
    return this.seniors.get(user, seniorId);
  }

  @Patch('seniors/:seniorId/settings')
  updateSettings(
    @CurrentUser() user: AuthUser,
    @Param('seniorId', uuid) seniorId: string,
    @Body(zod(updateSeniorSettingsSchema)) body: UpdateSeniorSettingsRequest,
  ): Promise<Senior> {
    return this.seniors.updateSettings(user, seniorId, body);
  }

  @Post('seniors/:seniorId/pairing-codes')
  @Roles('CAREGIVER')
  pairingCode(@CurrentUser() user: AuthUser, @Param('seniorId', uuid) seniorId: string): Promise<CodeResponse> {
    return this.seniors.createPairingCode(user, seniorId);
  }

  @Post('seniors/:seniorId/invitations')
  invitation(@CurrentUser() user: AuthUser, @Param('seniorId', uuid) seniorId: string): Promise<CodeResponse> {
    return this.seniors.createInvitation(user, seniorId);
  }

  @Get('seniors/:seniorId/care-links')
  links(@CurrentUser() user: AuthUser, @Param('seniorId', uuid) seniorId: string): Promise<CareLink[]> {
    return this.seniors.listLinks(user, seniorId);
  }

  @Post('care-links/accept')
  @Roles('CAREGIVER')
  accept(
    @CurrentUser() user: AuthUser,
    @Body(zod(acceptInvitationSchema)) body: AcceptInvitationRequest,
  ): Promise<CareLink> {
    return this.seniors.acceptInvitation(user, body);
  }

  @Delete('care-links/:linkId')
  @HttpCode(204)
  revoke(@CurrentUser() user: AuthUser, @Param('linkId', uuid) linkId: string): Promise<void> {
    return this.seniors.revokeLink(user, linkId);
  }
}
