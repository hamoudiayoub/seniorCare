import {
  DEFAULT_SENIOR_SETTINGS,
  defaultMinIntervalMinutes,
  expandSchedule,
  nextEscalationAt,
  toLocalDate,
} from '@seniorcare/shared';
import { eq, sql } from 'drizzle-orm';
import { hmac } from '../common/crypto';
import { MEDICATION_CATALOG, searchKey } from './catalog';
import type { Database } from './database';
import { careLinks, doses, medications, pairingCodes, seniorProfiles, treatments, users } from './schema';

/** Reference data — idempotent, safe to run on every boot. */
export async function seedCatalog(db: Database): Promise<void> {
  await db
    .insert(medications)
    .values(
      MEDICATION_CATALOG.map((m) => ({
        name: m.name,
        nameAr: m.nameAr,
        strength: m.strength,
        form: m.form,
        searchText: searchKey(m.name, m.strength),
      })),
    )
    .onConflictDoNothing();
}

export const DEMO = {
  caregiverPhone: '+212600000001',
  autonomousSeniorPhone: '+212600000002',
  pairingCode: '246810',
} as const;

/**
 * Demo dataset for local development and UAT: Sarah (caregiver, Casablanca) follows her father
 * Ahmed (managed senior, Fès) with a realistic polypharmacy plan and two weeks of history.
 * Never runs in production (refused by env validation).
 */
export async function seedDemo(db: Database, pepper: string, now = new Date()): Promise<boolean> {
  const [existing] = await db.select({ n: sql<number>`count(*)::int` }).from(users);
  if ((existing?.n ?? 0) > 0) return false;

  const [sarah] = await db
    .insert(users)
    .values({ role: 'CAREGIVER', phoneE164: DEMO.caregiverPhone, displayName: 'Sarah', locale: 'fr' })
    .returning();
  const [ahmed] = await db.insert(users).values({ role: 'SENIOR', displayName: 'Ahmed', locale: 'ar' }).returning();
  const [fatima] = await db
    .insert(users)
    .values({ role: 'SENIOR', phoneE164: DEMO.autonomousSeniorPhone, displayName: 'Fatima', locale: 'fr' })
    .returning();

  const profile = { ...DEFAULT_SENIOR_SETTINGS };
  await db.insert(seniorProfiles).values([
    { userId: ahmed!.id, birthYear: 1952, ...profile, cognitiveSafetyMode: true },
    { userId: fatima!.id, birthYear: 1958, ...profile, selfManaged: true, introAudio: 'INVOCATION' },
  ]);
  await db.insert(careLinks).values({
    seniorId: ahmed!.id,
    caregiverId: sarah!.id,
    role: 'PRIMARY',
    relationship: 'Fille',
    consentedAt: now,
  });
  await db.insert(pairingCodes).values({
    seniorId: ahmed!.id,
    createdBy: sarah!.id,
    purpose: 'SENIOR_DEVICE',
    codeHash: hmac(pepper, `pair:${DEMO.pairingCode}`),
    expiresAt: new Date(now.getTime() + 365 * 86_400_000),
  });

  const catalog = await db.select().from(medications);
  const med = (name: string, strength: string) => catalog.find((m) => m.name === name && m.strength === strength)!;
  const start = toLocalDate(new Date(now.getTime() - 14 * 86_400_000), profile.timezone);
  const plan = [
    { m: med('Metformine', '500 mg'), times: ['08:00', '20:00'], color: '#F5F5F5', meal: 'WITH_MEAL' as const, stock: 40 },
    { m: med('Amlodipine', '5 mg'), times: ['08:00'], color: '#FFF3C4', meal: 'NONE' as const, stock: 28 },
    { m: med('Atorvastatine', '20 mg'), times: ['20:00'], color: '#FFFFFF', meal: 'NONE' as const, stock: 6 },
    { m: med('Aspirine', '100 mg'), times: ['13:00'], color: '#E3F2FD', meal: 'AFTER_MEAL' as const, stock: null },
  ];

  for (const p of plan) {
    const [t] = await db
      .insert(treatments)
      .values({
        seniorId: ahmed!.id,
        medicationId: p.m.id,
        displayName: p.m.name,
        strength: p.m.strength,
        form: p.m.form,
        doseQuantity: 1,
        doseUnit: 'comprimé',
        mealInstruction: p.meal,
        pillColor: p.color,
        timesOfDay: p.times,
        daysOfWeek: [1, 2, 3, 4, 5, 6, 7],
        startDate: start,
        minIntervalMinutes: defaultMinIntervalMinutes(p.times),
        stockQuantity: p.stock,
        lowStockThreshold: p.stock === null ? null : 5,
        createdBy: sarah!.id,
      })
      .returning();

    const occurrences = expandSchedule(
      t!,
      profile.timezone,
      new Date(now.getTime() - 14 * 86_400_000),
      new Date(now.getTime() + 7 * 86_400_000),
    );
    let i = 0;
    const rows = occurrences.map((o) => {
      i++;
      const past = o.scheduledAt.getTime() < now.getTime() - 2 * 3_600_000;
      // Deterministic, realistic history: ~85 % on time, ~5 % late, ~10 % missed.
      const roll = (i * 37 + p.times.length * 11) % 20;
      const status = !past ? 'PENDING' : roll < 2 ? 'MISSED' : 'TAKEN';
      const offsetMin = roll === 3 ? 95 : (roll % 7) * 3;
      return {
        treatmentId: t!.id,
        seniorId: ahmed!.id,
        scheduledAt: o.scheduledAt,
        localDate: o.localDate,
        localTime: o.localTime,
        status: status as 'PENDING' | 'MISSED' | 'TAKEN',
        takenAt: status === 'TAKEN' ? new Date(o.scheduledAt.getTime() + offsetMin * 60_000) : null,
        late: status === 'TAKEN' && offsetMin > 60,
        source: status === 'TAKEN' ? ('SENIOR_APP' as const) : null,
        recordedBy: status === 'TAKEN' ? ahmed!.id : null,
        escalationLevel: status === 'MISSED' ? 2 : 0,
        nextEscalationAt:
          status === 'PENDING'
            ? nextEscalationAt({ status, escalationLevel: 0, scheduledAt: o.scheduledAt, snoozedUntil: null }, profile)
            : null,
      };
    });
    if (rows.length) await db.insert(doses).values(rows).onConflictDoNothing();
  }
  return true;
}

/** CLI: `npm run db:seed` (uses the same env as the API). */
async function main() {
  const { loadEnv } = require('../config/env') as typeof import('../config/env');
  const { createDatabase, runMigrations } = require('./database') as typeof import('./database');
  const env = loadEnv();
  const handle = await createDatabase(env);
  await runMigrations(handle);
  await seedCatalog(handle.db);
  if (env.DB_SEED_DEMO) {
    const seeded = await seedDemo(handle.db, env.HASH_PEPPER);
    console.log(seeded ? 'Demo data seeded' : 'Database not empty, demo data skipped');
  }
  const [count] = await handle.db.select({ n: sql<number>`count(*)::int` }).from(medications).where(eq(medications.form, 'TABLET'));
  console.log(`Catalogue ready (${count?.n ?? 0} tablets)`);
  await handle.close();
}

if (typeof require !== 'undefined' && require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
