import { Inject, Injectable } from '@nestjs/common';
import { ERROR_CODES } from '@seniorcare/shared';
import { and, eq, isNull } from 'drizzle-orm';
import type { AuthUser } from '../../common/auth';
import { AuditService } from '../../common/audit.service';
import { AppError } from '../../common/errors';
import { DB, type Database } from '../../database/database';
import {
  careLinks,
  seniorProfiles,
  users,
  type CareLinkRow,
  type SeniorProfileRow,
  type UserRow,
} from '../../database/schema';

export interface SeniorAccess {
  actor: 'SENIOR' | 'CAREGIVER';
  link: CareLinkRow | null;
  senior: UserRow;
  profile: SeniorProfileRow;
}

/**
 * Central authorisation for everything scoped to a senior (see the matrix in
 * docs/03-architecture.md §7). Unknown or unlinked seniors yield 404 — never reveal existence.
 */
@Injectable()
export class AccessService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly audit: AuditService,
  ) {}

  async resolve(user: AuthUser, seniorId: string): Promise<SeniorAccess> {
    const [row] = await this.db
      .select({ senior: users, profile: seniorProfiles })
      .from(users)
      .innerJoin(seniorProfiles, eq(seniorProfiles.userId, users.id))
      .where(and(eq(users.id, seniorId), isNull(users.deletedAt)))
      .limit(1);
    if (!row) throw AppError.notFound('Senior');

    if (user.role === 'SENIOR') {
      if (user.id !== seniorId) throw AppError.notFound('Senior');
      return { actor: 'SENIOR', link: null, ...row };
    }

    const [link] = await this.db
      .select()
      .from(careLinks)
      .where(
        and(
          eq(careLinks.seniorId, seniorId),
          eq(careLinks.caregiverId, user.id),
          eq(careLinks.status, 'ACTIVE'),
        ),
      )
      .limit(1);
    if (!link) throw AppError.notFound('Senior');
    return { actor: 'CAREGIVER', link, ...row };
  }

  /** Read access; caregiver reads of health data are audited (FR-63). */
  async assertRead(user: AuthUser, seniorId: string, resource: string): Promise<SeniorAccess> {
    const access = await this.resolve(user, seniorId);
    if (access.actor === 'CAREGIVER') {
      await this.audit.record({
        actorId: user.id,
        actorRole: user.role,
        action: 'senior.read',
        resourceType: resource,
        seniorId,
      });
    }
    return access;
  }

  async assertManageTreatments(user: AuthUser, seniorId: string): Promise<SeniorAccess> {
    const access = await this.resolve(user, seniorId);
    if (access.actor === 'SENIOR') {
      if (!access.profile.selfManaged || access.profile.cognitiveSafetyMode) {
        throw new AppError(
          403,
          ERROR_CODES.SELF_MANAGEMENT_DISABLED,
          'Treatments of this senior are managed by their caregiver',
        );
      }
      return access;
    }
    if (access.link?.role !== 'PRIMARY') throw AppError.forbidden('Only the primary caregiver can do this');
    return access;
  }

  async assertRecordIntake(user: AuthUser, seniorId: string): Promise<SeniorAccess> {
    const access = await this.resolve(user, seniorId);
    if (access.actor === 'CAREGIVER' && access.link?.role !== 'PRIMARY') {
      throw AppError.forbidden('Only the primary caregiver can record an intake');
    }
    return access;
  }

  async assertPrimaryCaregiver(user: AuthUser, seniorId: string): Promise<SeniorAccess> {
    const access = await this.resolve(user, seniorId);
    if (access.actor !== 'CAREGIVER' || access.link?.role !== 'PRIMARY') {
      throw AppError.forbidden('Only the primary caregiver can do this');
    }
    return access;
  }

  /** Ids of all seniors a user can see (self for a senior, linked seniors for a caregiver). */
  async accessibleSeniorIds(user: Pick<AuthUser, 'id' | 'role'>): Promise<string[]> {
    if (user.role === 'SENIOR') return [user.id];
    const rows = await this.db
      .select({ seniorId: careLinks.seniorId })
      .from(careLinks)
      .where(and(eq(careLinks.caregiverId, user.id), eq(careLinks.status, 'ACTIVE')));
    return rows.map((r) => r.seniorId);
  }
}
