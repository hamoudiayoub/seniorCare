import { Inject, Injectable } from '@nestjs/common';
import {
  DEFAULT_SENIOR_SETTINGS,
  ERROR_CODES,
  PAIRING_CODE_TTL_MINUTES,
  createSeniorSchema,
  seniorSettingsSchema,
  type AcceptInvitationRequest,
  type CareLink,
  type CodeResponse,
  type PairingPurpose,
  type Senior,
  type SeniorOverview,
  type UpdateSeniorSettingsRequest,
} from '@seniorcare/shared';
import { and, eq, gt, isNull, ne } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { z } from 'zod';
import type { AuthUser } from '../../common/auth';
import { AuditService } from '../../common/audit.service';
import { Clock } from '../../common/clock';
import { hmac, numericCode } from '../../common/crypto';
import { AppError } from '../../common/errors';
import { ENV, type Env } from '../../config/env';
import { DB, type Database } from '../../database/database';
import { careLinks, pairingCodes, seniorProfiles, users } from '../../database/schema';
import { AlertsService } from '../alerts/alerts.service';
import { DosesService } from '../doses/doses.service';
import { toCareLinkDto, toSeniorDto } from '../mappers';
import { RealtimeService } from '../realtime/realtime.service';
import { AccessService } from './access.service';

const seniorUser = alias(users, 'senior_user');
const caregiverUser = alias(users, 'caregiver_user');

@Injectable()
export class SeniorsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
    private readonly access: AccessService,
    private readonly doses: DosesService,
    private readonly alerts: AlertsService,
    private readonly realtime: RealtimeService,
    private readonly audit: AuditService,
    private readonly clock: Clock,
  ) {}

  /** FR-03 — a caregiver creates a managed senior profile and becomes its PRIMARY caregiver. */
  async create(user: AuthUser, input: z.output<typeof createSeniorSchema>): Promise<Senior> {
    if (user.role !== 'CAREGIVER') throw AppError.forbidden('Only caregivers can create senior profiles');
    const settings = seniorSettingsSchema.safeParse({ ...DEFAULT_SENIOR_SETTINGS, ...input.settings });
    if (!settings.success) {
      throw AppError.validation(settings.error.issues.map((i) => ({ path: `settings.${i.path.join('.')}`, message: i.message })));
    }
    const now = this.clock.now();
    return this.db.transaction(async (tx) => {
      const [senior] = await tx
        .insert(users)
        .values({ role: 'SENIOR', displayName: input.displayName, locale: input.locale, createdAt: now, updatedAt: now })
        .returning();
      const [profile] = await tx
        .insert(seniorProfiles)
        .values({ userId: senior!.id, birthYear: input.birthYear ?? null, ...settings.data, selfManaged: false })
        .returning();
      await tx.insert(careLinks).values({
        seniorId: senior!.id,
        caregiverId: user.id,
        role: 'PRIMARY',
        relationship: input.relationship,
        createdAt: now,
      });
      await this.audit.record(
        { actorId: user.id, actorRole: user.role, action: 'senior.created', resourceType: 'senior', resourceId: senior!.id, seniorId: senior!.id },
        tx,
      );
      return toSeniorDto(senior!, profile!, false);
    });
  }

  /** FR-50 — caregiver home: linked seniors with today's progress and open alerts. */
  async overview(user: AuthUser): Promise<SeniorOverview[]> {
    if (user.role !== 'CAREGIVER') throw AppError.forbidden();
    const rows = await this.db
      .select({ link: careLinks, senior: users, profile: seniorProfiles })
      .from(careLinks)
      .innerJoin(users, eq(users.id, careLinks.seniorId))
      .innerJoin(seniorProfiles, eq(seniorProfiles.userId, careLinks.seniorId))
      .where(and(eq(careLinks.caregiverId, user.id), eq(careLinks.status, 'ACTIVE'), isNull(users.deletedAt)))
      .orderBy(careLinks.createdAt);

    const [me] = await this.db.select({ name: users.displayName }).from(users).where(eq(users.id, user.id));
    return Promise.all(
      rows.map(async ({ link, senior, profile }) => ({
        senior: toSeniorDto(senior, profile, await this.doses.isPaired(senior.id)),
        link: toCareLinkDto(link, senior.displayName, me?.name ?? ''),
        today: await this.doses.todaySummary(senior.id, profile),
        openAlerts: await this.alerts.countOpen(senior.id),
      })),
    );
  }

  async get(user: AuthUser, seniorId: string): Promise<Senior> {
    const { senior, profile } = await this.access.assertRead(user, seniorId, 'senior');
    return toSeniorDto(senior, profile, await this.doses.isPaired(seniorId));
  }

  /** FR-60 — reminder & safety settings. A senior can never relax their own safety mode. */
  async updateSettings(user: AuthUser, seniorId: string, patch: UpdateSeniorSettingsRequest): Promise<Senior> {
    const access = await this.access.resolve(user, seniorId);
    if (access.actor === 'CAREGIVER' && access.link?.role !== 'PRIMARY') {
      throw AppError.forbidden('Only the primary caregiver can change settings');
    }
    if (access.actor === 'SENIOR') {
      if (patch.selfManaged !== undefined && patch.selfManaged !== access.profile.selfManaged) {
        throw AppError.forbidden('Self-management can only be changed by a caregiver');
      }
      if (access.profile.cognitiveSafetyMode && patch.cognitiveSafetyMode === false) {
        throw AppError.forbidden('Cognitive-safety mode can only be disabled by a caregiver');
      }
    }

    const { userId: _u, birthYear: _b, createdAt: _c, updatedAt: _up, ...current } = access.profile;
    const merged = seniorSettingsSchema.safeParse({ ...current, ...patch });
    if (!merged.success) {
      throw AppError.validation(merged.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
    }

    const { profile, events } = await this.db.transaction(async (tx) => {
      const [updated] = await tx
        .update(seniorProfiles)
        .set({ ...merged.data, updatedAt: this.clock.now() })
        .where(eq(seniorProfiles.userId, seniorId))
        .returning();
      if (patch.escalationDelayMinutes !== undefined || patch.missedAfterMinutes !== undefined || patch.timezone !== undefined) {
        await this.doses.recomputeEscalations(tx, seniorId, updated!);
      }
      await this.audit.record(
        { actorId: user.id, actorRole: user.role, action: 'senior.settings.updated', resourceType: 'senior', resourceId: seniorId, seniorId, metadata: { fields: Object.keys(patch) } },
        tx,
      );
      return { profile: updated!, events: await this.doses.notifyPlanChanged(tx, seniorId) };
    });
    this.realtime.publish(events);
    return toSeniorDto(access.senior, profile, await this.doses.isPaired(seniorId));
  }

  private async issueCode(user: AuthUser, seniorId: string, purpose: PairingPurpose): Promise<CodeResponse> {
    const now = this.clock.now();
    const expiresAt = new Date(now.getTime() + PAIRING_CODE_TTL_MINUTES * 60_000);
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = numericCode(6);
      const codeHash = hmac(this.env.HASH_PEPPER, `pair:${code}`);
      const [clash] = await this.db
        .select({ id: pairingCodes.id })
        .from(pairingCodes)
        .where(and(eq(pairingCodes.codeHash, codeHash), isNull(pairingCodes.consumedAt), gt(pairingCodes.expiresAt, now)))
        .limit(1);
      if (clash) continue;
      await this.db.insert(pairingCodes).values({ seniorId, createdBy: user.id, purpose, codeHash, expiresAt, createdAt: now });
      await this.audit.record({
        actorId: user.id,
        actorRole: user.role,
        action: purpose === 'SENIOR_DEVICE' ? 'senior.pairing_code.created' : 'senior.invitation.created',
        resourceType: 'senior',
        resourceId: seniorId,
        seniorId,
      });
      return { code, expiresAt: expiresAt.toISOString() };
    }
    throw new AppError(503, ERROR_CODES.INTERNAL, 'Could not allocate a code, retry');
  }

  /** FR-04 — 6-digit code typed on the senior's phone. */
  async createPairingCode(user: AuthUser, seniorId: string): Promise<CodeResponse> {
    await this.access.assertPrimaryCaregiver(user, seniorId);
    return this.issueCode(user, seniorId, 'SENIOR_DEVICE');
  }

  /** FR-06 — invitation code for another caregiver (from the senior or the primary caregiver). */
  async createInvitation(user: AuthUser, seniorId: string): Promise<CodeResponse> {
    const access = await this.access.resolve(user, seniorId);
    if (access.actor === 'CAREGIVER' && access.link?.role !== 'PRIMARY') {
      throw AppError.forbidden('Only the senior or the primary caregiver can invite');
    }
    return this.issueCode(user, seniorId, 'CAREGIVER_INVITE');
  }

  async acceptInvitation(user: AuthUser, input: AcceptInvitationRequest): Promise<CareLink> {
    if (user.role !== 'CAREGIVER') throw AppError.forbidden('Only caregivers can accept invitations');
    const now = this.clock.now();
    return this.db.transaction(async (tx) => {
      const [invite] = await tx
        .select()
        .from(pairingCodes)
        .where(
          and(
            eq(pairingCodes.codeHash, hmac(this.env.HASH_PEPPER, `pair:${input.code}`)),
            eq(pairingCodes.purpose, 'CAREGIVER_INVITE'),
            isNull(pairingCodes.consumedAt),
            gt(pairingCodes.expiresAt, now),
          ),
        )
        .for('update');
      if (!invite) throw new AppError(400, ERROR_CODES.INVITATION_INVALID, 'Invalid or expired invitation');

      const [existing] = await tx
        .select({ id: careLinks.id })
        .from(careLinks)
        .where(and(eq(careLinks.seniorId, invite.seniorId), eq(careLinks.caregiverId, user.id), eq(careLinks.status, 'ACTIVE')));
      if (existing) throw AppError.conflict(ERROR_CODES.CARE_LINK_EXISTS, 'You already follow this senior');

      const [primary] = await tx
        .select({ id: careLinks.id })
        .from(careLinks)
        .where(and(eq(careLinks.seniorId, invite.seniorId), eq(careLinks.role, 'PRIMARY'), eq(careLinks.status, 'ACTIVE')));
      const invitedBySenior = invite.createdBy === invite.seniorId;

      await tx.update(pairingCodes).set({ consumedAt: now, consumedBy: user.id }).where(eq(pairingCodes.id, invite.id));
      const [link] = await tx
        .insert(careLinks)
        .values({
          seniorId: invite.seniorId,
          caregiverId: user.id,
          role: invitedBySenior && !primary ? 'PRIMARY' : 'SECONDARY',
          relationship: input.relationship,
          // An invitation created by the senior is their explicit consent.
          consentedAt: invitedBySenior ? now : null,
          createdAt: now,
        })
        .returning();
      await this.audit.record(
        { actorId: user.id, actorRole: user.role, action: 'care_link.created', resourceType: 'care_link', resourceId: link!.id, seniorId: invite.seniorId },
        tx,
      );
      const [names] = await tx
        .select({ senior: seniorUser.displayName, caregiver: caregiverUser.displayName })
        .from(seniorUser)
        .innerJoin(caregiverUser, eq(caregiverUser.id, user.id))
        .where(eq(seniorUser.id, invite.seniorId));
      return toCareLinkDto(link!, names?.senior ?? '', names?.caregiver ?? '');
    });
  }

  async listLinks(user: AuthUser, seniorId: string): Promise<CareLink[]> {
    await this.access.resolve(user, seniorId);
    const rows = await this.db
      .select({ link: careLinks, senior: seniorUser.displayName, caregiver: caregiverUser.displayName })
      .from(careLinks)
      .innerJoin(seniorUser, eq(seniorUser.id, careLinks.seniorId))
      .innerJoin(caregiverUser, eq(caregiverUser.id, careLinks.caregiverId))
      .where(and(eq(careLinks.seniorId, seniorId), eq(careLinks.status, 'ACTIVE')))
      .orderBy(careLinks.createdAt);
    return rows.map((r) => toCareLinkDto(r.link, r.senior, r.caregiver));
  }

  /** FR-07 — the senior can revoke any link; a caregiver can leave; the primary can remove others. */
  async revokeLink(user: AuthUser, linkId: string): Promise<void> {
    const [link] = await this.db.select().from(careLinks).where(and(eq(careLinks.id, linkId), ne(careLinks.status, 'REVOKED')));
    if (!link) throw AppError.notFound('Care link');
    const access = await this.access.resolve(user, link.seniorId);
    const allowed =
      access.actor === 'SENIOR' ||
      link.caregiverId === user.id ||
      (access.link?.role === 'PRIMARY' && link.role === 'SECONDARY');
    if (!allowed) throw AppError.forbidden('You cannot revoke this link');

    const now = this.clock.now();
    await this.db.transaction(async (tx) => {
      await tx.update(careLinks).set({ status: 'REVOKED', revokedAt: now }).where(eq(careLinks.id, linkId));
      await this.audit.record(
        { actorId: user.id, actorRole: user.role, action: 'care_link.revoked', resourceType: 'care_link', resourceId: linkId, seniorId: link.seniorId },
        tx,
      );
    });
  }
}
