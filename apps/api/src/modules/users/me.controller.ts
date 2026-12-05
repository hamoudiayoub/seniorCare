import { Body, Controller, Delete, Get, HttpCode, Inject, Injectable, Patch, Put } from '@nestjs/common';
import {
  pushTokenSchema,
  updateMeSchema,
  type MeResponse,
  type PushTokenRequest,
  type UpdateMeRequest,
  type User,
} from '@seniorcare/shared';
import { and, eq, inArray, ne, or } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { CurrentUser, type AuthUser } from '../../common/auth';
import { AuditService } from '../../common/audit.service';
import { Clock } from '../../common/clock';
import { AppError } from '../../common/errors';
import { zod } from '../../common/zod.pipe';
import { DB, type Database } from '../../database/database';
import {
  alerts,
  auditLogs,
  careLinks,
  devices,
  doses,
  pairingCodes,
  seniorProfiles,
  treatments,
  users,
} from '../../database/schema';
import { TokenService } from '../auth/token.service';
import { DosesService } from '../doses/doses.service';
import { toCareLinkDto, toSeniorDto, toTreatmentDto, toUserDto } from '../mappers';

const seniorUser = alias(users, 'senior_user');
const caregiverUser = alias(users, 'caregiver_user');

@Injectable()
export class UsersService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly doses: DosesService,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
    private readonly clock: Clock,
  ) {}

  private async user(id: string) {
    const [u] = await this.db.select().from(users).where(eq(users.id, id));
    if (!u || u.deletedAt) throw AppError.unauthenticated();
    return u;
  }

  async me(auth: AuthUser): Promise<MeResponse> {
    const u = await this.user(auth.id);
    const [profile] = await this.db.select().from(seniorProfiles).where(eq(seniorProfiles.userId, u.id));
    const links = await this.db
      .select({ link: careLinks, senior: seniorUser.displayName, caregiver: caregiverUser.displayName })
      .from(careLinks)
      .innerJoin(seniorUser, eq(seniorUser.id, careLinks.seniorId))
      .innerJoin(caregiverUser, eq(caregiverUser.id, careLinks.caregiverId))
      .where(and(eq(careLinks.status, 'ACTIVE'), or(eq(careLinks.seniorId, u.id), eq(careLinks.caregiverId, u.id))));
    return {
      user: toUserDto(u),
      senior: profile ? toSeniorDto(u, profile, await this.doses.isPaired(u.id)) : null,
      careLinks: links.map((l) => toCareLinkDto(l.link, l.senior, l.caregiver)),
    };
  }

  async update(auth: AuthUser, patch: UpdateMeRequest): Promise<User> {
    const [u] = await this.db
      .update(users)
      .set({ ...patch, updatedAt: this.clock.now() })
      .where(eq(users.id, auth.id))
      .returning();
    return toUserDto(u!);
  }

  async setPushToken(auth: AuthUser, body: PushTokenRequest): Promise<void> {
    await this.db.transaction(async (tx) => {
      // A token belongs to one installation: detach it from any other device row first.
      await tx.update(devices).set({ pushToken: null }).where(and(eq(devices.pushToken, body.pushToken), ne(devices.id, auth.deviceId)));
      await tx
        .update(devices)
        .set({ pushToken: body.pushToken, platform: body.platform, lastSeenAt: this.clock.now() })
        .where(and(eq(devices.id, auth.deviceId), eq(devices.userId, auth.id)));
    });
  }

  /** FR-61 — right of access & portability (Law 09-08). */
  async export(auth: AuthUser): Promise<Record<string, unknown>> {
    const me = await this.me(auth);
    const ownTreatments = await this.db.select().from(treatments).where(eq(treatments.seniorId, auth.id));
    const ownDoses = await this.db.select().from(doses).where(eq(doses.seniorId, auth.id));
    const ownAlerts = await this.db.select().from(alerts).where(eq(alerts.seniorId, auth.id));
    const ownDevices = await this.db
      .select({ id: devices.id, platform: devices.platform, name: devices.name, createdAt: devices.createdAt, lastSeenAt: devices.lastSeenAt })
      .from(devices)
      .where(eq(devices.userId, auth.id));
    const access = await this.db
      .select({ action: auditLogs.action, actorId: auditLogs.actorId, resourceType: auditLogs.resourceType, createdAt: auditLogs.createdAt })
      .from(auditLogs)
      .where(eq(auditLogs.seniorId, auth.id));
    await this.audit.record({ actorId: auth.id, actorRole: auth.role, action: 'data.exported', resourceType: 'user', resourceId: auth.id });
    return {
      exportedAt: this.clock.now().toISOString(),
      ...me,
      treatments: ownTreatments.map(toTreatmentDto),
      doses: ownDoses,
      alerts: ownAlerts,
      devices: ownDevices,
      accessLog: access,
    };
  }

  /** FR-62 — erasure: personal data removed, a pseudonymous tombstone keeps audit integrity. */
  async erase(auth: AuthUser): Promise<void> {
    const now = this.clock.now();
    await this.db.transaction(async (tx) => {
      await this.tokens.revokeAllForUser(tx, auth.id);
      await tx
        .update(careLinks)
        .set({ status: 'REVOKED', revokedAt: now })
        .where(and(eq(careLinks.status, 'ACTIVE'), or(eq(careLinks.seniorId, auth.id), eq(careLinks.caregiverId, auth.id))));
      if (auth.role === 'SENIOR') {
        const ids = (await tx.select({ id: treatments.id }).from(treatments).where(eq(treatments.seniorId, auth.id))).map((t) => t.id);
        await tx.delete(alerts).where(eq(alerts.seniorId, auth.id));
        if (ids.length) await tx.delete(treatments).where(inArray(treatments.id, ids));
        await tx.delete(pairingCodes).where(eq(pairingCodes.seniorId, auth.id));
        await tx.delete(seniorProfiles).where(eq(seniorProfiles.userId, auth.id));
      }
      await tx
        .update(users)
        .set({ displayName: 'Utilisateur supprimé', phoneE164: null, deletedAt: now, updatedAt: now })
        .where(eq(users.id, auth.id));
      await this.audit.record({ actorId: auth.id, actorRole: auth.role, action: 'account.erased', resourceType: 'user', resourceId: auth.id }, tx);
    });
  }
}

@Controller('me')
export class MeController {
  constructor(private readonly users: UsersService) {}

  @Get()
  me(@CurrentUser() user: AuthUser): Promise<MeResponse> {
    return this.users.me(user);
  }

  @Patch()
  update(@CurrentUser() user: AuthUser, @Body(zod(updateMeSchema)) body: UpdateMeRequest): Promise<User> {
    return this.users.update(user, body);
  }

  @Put('push-token')
  @HttpCode(204)
  pushToken(@CurrentUser() user: AuthUser, @Body(zod(pushTokenSchema)) body: PushTokenRequest): Promise<void> {
    return this.users.setPushToken(user, body);
  }

  @Get('export')
  export(@CurrentUser() user: AuthUser): Promise<Record<string, unknown>> {
    return this.users.export(user);
  }

  @Delete()
  @HttpCode(204)
  erase(@CurrentUser() user: AuthUser): Promise<void> {
    return this.users.erase(user);
  }
}
