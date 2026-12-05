import { Inject, Injectable } from '@nestjs/common';
import {
  ERROR_CODES,
  defaultMinIntervalMinutes,
  normalizeTimes,
  smallestGapMinutes,
  createTreatmentSchema,
  updateTreatmentSchema,
  type Medication,
  type MedicationSearchQuery,
  type Treatment,
} from '@seniorcare/shared';
import { and, asc, eq, ilike, ne, or } from 'drizzle-orm';
import type { z } from 'zod';
import type { AuthUser } from '../../common/auth';
import { AuditService } from '../../common/audit.service';
import { Clock } from '../../common/clock';
import { AppError } from '../../common/errors';
import { searchKey } from '../../database/catalog';
import { DB, type Database } from '../../database/database';
import { medications, treatments, type TreatmentRow } from '../../database/schema';
import { DosesService } from '../doses/doses.service';
import { toTreatmentDto } from '../mappers';
import { RealtimeService } from '../realtime/realtime.service';
import { AccessService } from '../seniors/access.service';

type CreateInput = z.output<typeof createTreatmentSchema>;
type UpdateInput = z.output<typeof updateTreatmentSchema>;

const SCHEDULE_FIELDS = ['timesOfDay', 'daysOfWeek', 'startDate', 'endDate', 'status'] as const;

@Injectable()
export class TreatmentsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly access: AccessService,
    private readonly doses: DosesService,
    private readonly realtime: RealtimeService,
    private readonly audit: AuditService,
    private readonly clock: Clock,
  ) {}

  async searchMedications(query: MedicationSearchQuery): Promise<Medication[]> {
    const term = searchKey(query.q);
    const rows = await this.db
      .select()
      .from(medications)
      .where(
        term
          ? or(ilike(medications.searchText, `%${term.replace(/[%_\\]/g, (c) => `\\${c}`)}%`), ilike(medications.nameAr, `%${query.q}%`))
          : undefined,
      )
      .orderBy(asc(medications.name), asc(medications.strength))
      .limit(query.limit);
    return rows.map((m) => ({ id: m.id, name: m.name, nameAr: m.nameAr, strength: m.strength, form: m.form }));
  }

  async list(user: AuthUser, seniorId: string, includeArchived: boolean): Promise<Treatment[]> {
    await this.access.assertRead(user, seniorId, 'treatments');
    const rows = await this.db
      .select()
      .from(treatments)
      .where(
        and(eq(treatments.seniorId, seniorId), includeArchived ? undefined : ne(treatments.status, 'ARCHIVED')),
      )
      .orderBy(asc(treatments.displayName));
    return rows.map(toTreatmentDto);
  }

  async create(user: AuthUser, seniorId: string, input: CreateInput): Promise<Treatment> {
    const { profile } = await this.access.assertManageTreatments(user, seniorId);
    const timesOfDay = normalizeTimes(input.timesOfDay);

    let displayName = input.customName ?? '';
    let strength = input.strength ?? null;
    if (input.medicationId) {
      const [med] = await this.db.select().from(medications).where(eq(medications.id, input.medicationId));
      if (!med) throw AppError.validation([{ path: 'medicationId', message: 'Unknown medication' }]);
      displayName = input.customName ?? med.name;
      strength = input.strength ?? med.strength;
    }

    const { treatment, events } = await this.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(treatments)
        .values({
          seniorId,
          medicationId: input.medicationId ?? null,
          displayName,
          strength,
          form: input.form,
          doseQuantity: input.doseQuantity,
          doseUnit: input.doseUnit,
          mealInstruction: input.mealInstruction,
          pillColor: input.pillColor ?? null,
          notes: input.notes ?? null,
          timesOfDay,
          daysOfWeek: [...new Set(input.daysOfWeek)].sort(),
          startDate: input.startDate,
          endDate: input.endDate ?? null,
          minIntervalMinutes: input.minIntervalMinutes ?? defaultMinIntervalMinutes(timesOfDay),
          stockQuantity: input.stockQuantity ?? null,
          lowStockThreshold: input.lowStockThreshold ?? null,
          createdBy: user.id,
          createdAt: this.clock.now(),
          updatedAt: this.clock.now(),
        })
        .returning();
      await this.doses.rematerializeTreatment(tx, created!, profile);
      await this.audit.record(
        { actorId: user.id, actorRole: user.role, action: 'treatment.created', resourceType: 'treatment', resourceId: created!.id, seniorId },
        tx,
      );
      return { treatment: created!, events: await this.doses.notifyPlanChanged(tx, seniorId) };
    });
    this.realtime.publish(events);
    return toTreatmentDto(treatment);
  }

  async update(user: AuthUser, seniorId: string, treatmentId: string, input: UpdateInput): Promise<Treatment> {
    const { profile } = await this.access.assertManageTreatments(user, seniorId);

    const { treatment, events } = await this.db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(treatments)
        .where(and(eq(treatments.id, treatmentId), eq(treatments.seniorId, seniorId)))
        .for('update');
      if (!current) throw AppError.notFound('Treatment');
      if (current.version !== input.version) {
        throw AppError.conflict(ERROR_CODES.TREATMENT_VERSION_CONFLICT, 'The treatment was modified by someone else', {
          currentVersion: current.version,
        });
      }

      const timesOfDay = input.timesOfDay ? normalizeTimes(input.timesOfDay) : current.timesOfDay;
      let minInterval = input.minIntervalMinutes ?? current.minIntervalMinutes;
      if (input.timesOfDay && input.minIntervalMinutes === undefined) {
        // Keep the interval coherent with the new schedule.
        minInterval = Math.min(minInterval, defaultMinIntervalMinutes(timesOfDay));
      }
      if (minInterval >= smallestGapMinutes(timesOfDay)) {
        throw AppError.validation([{ path: 'minIntervalMinutes', message: 'Must be shorter than the smallest gap between intake times' }]);
      }
      const startDate = input.startDate ?? current.startDate;
      const endDate = input.endDate === undefined ? current.endDate : input.endDate;
      if (endDate && endDate < startDate) {
        throw AppError.validation([{ path: 'endDate', message: 'endDate must be on or after startDate' }]);
      }

      const patch: Partial<TreatmentRow> = {
        ...(input.customName !== undefined ? { displayName: input.customName } : {}),
        ...(input.strength !== undefined ? { strength: input.strength } : {}),
        ...(input.form !== undefined ? { form: input.form } : {}),
        ...(input.doseQuantity !== undefined ? { doseQuantity: input.doseQuantity } : {}),
        ...(input.doseUnit !== undefined ? { doseUnit: input.doseUnit } : {}),
        ...(input.mealInstruction !== undefined ? { mealInstruction: input.mealInstruction } : {}),
        ...(input.pillColor !== undefined ? { pillColor: input.pillColor } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        ...(input.daysOfWeek !== undefined ? { daysOfWeek: [...new Set(input.daysOfWeek)].sort() } : {}),
        ...(input.stockQuantity !== undefined ? { stockQuantity: input.stockQuantity } : {}),
        ...(input.lowStockThreshold !== undefined ? { lowStockThreshold: input.lowStockThreshold } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        timesOfDay,
        startDate,
        endDate,
        minIntervalMinutes: minInterval,
        version: current.version + 1,
        updatedAt: this.clock.now(),
      };

      const [updated] = await tx.update(treatments).set(patch).where(eq(treatments.id, treatmentId)).returning();
      const scheduleChanged = SCHEDULE_FIELDS.some((f) => input[f] !== undefined);
      if (scheduleChanged) await this.doses.rematerializeTreatment(tx, updated!, profile);
      await this.audit.record(
        {
          actorId: user.id,
          actorRole: user.role,
          action: 'treatment.updated',
          resourceType: 'treatment',
          resourceId: treatmentId,
          seniorId,
          metadata: { fields: Object.keys(input).filter((k) => k !== 'version'), version: updated!.version },
        },
        tx,
      );
      return { treatment: updated!, events: await this.doses.notifyPlanChanged(tx, seniorId) };
    });
    this.realtime.publish(events);
    return toTreatmentDto(treatment);
  }

  async archive(user: AuthUser, seniorId: string, treatmentId: string): Promise<void> {
    const [current] = await this.db
      .select({ version: treatments.version })
      .from(treatments)
      .where(and(eq(treatments.id, treatmentId), eq(treatments.seniorId, seniorId)));
    if (!current) {
      await this.access.resolve(user, seniorId);
      throw AppError.notFound('Treatment');
    }
    await this.update(user, seniorId, treatmentId, { version: current.version, status: 'ARCHIVED' });
  }
}
