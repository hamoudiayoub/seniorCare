import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import type { Env } from '../config/env';
import * as schema from './schema';

/** Drizzle database (or transaction — PgTransaction extends PgDatabase). */
export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;

export interface DatabaseHandle {
  db: Database;
  driver: 'postgres' | 'pglite';
  close(): Promise<void>;
}

export const DB = Symbol('DB');
export const DB_HANDLE = Symbol('DB_HANDLE');

export function resolveMigrationsDir(): string {
  const candidates = [
    typeof __dirname !== 'undefined' ? resolve(__dirname, '..', '..', 'drizzle') : undefined,
    join(process.cwd(), 'drizzle'),
    join(process.cwd(), 'apps', 'api', 'drizzle'),
  ].filter((p): p is string => Boolean(p));
  const found = candidates.find((p) => existsSync(join(p, 'meta', '_journal.json')));
  if (!found) throw new Error(`Drizzle migrations folder not found (looked in ${candidates.join(', ')})`);
  return found;
}

type DbConfig = Pick<Env, 'DB_DRIVER' | 'DATABASE_URL' | 'PGLITE_DATA_DIR' | 'DB_POOL_MAX'>;

export async function createDatabase(env: DbConfig): Promise<DatabaseHandle> {
  if (env.DB_DRIVER === 'pglite') {
    const { PGlite } = await import('@electric-sql/pglite');
    const { drizzle } = await import('drizzle-orm/pglite');
    const client = env.PGLITE_DATA_DIR ? new PGlite(env.PGLITE_DATA_DIR) : new PGlite();
    await client.waitReady;
    const db = drizzle(client, { schema }) as unknown as Database;
    return { db, driver: 'pglite', close: () => client.close() };
  }

  const { Pool } = await import('pg');
  const { drizzle } = await import('drizzle-orm/node-postgres');
  const pool = new Pool({
    connectionString: env.DATABASE_URL,
    max: env.DB_POOL_MAX,
    application_name: 'seniorcare-api',
    statement_timeout: 10_000,
  });
  const db = drizzle(pool, { schema }) as unknown as Database;
  return { db, driver: 'postgres', close: () => pool.end() };
}

export async function runMigrations(handle: DatabaseHandle, migrationsFolder = resolveMigrationsDir()): Promise<void> {
  if (handle.driver === 'pglite') {
    const { migrate } = await import('drizzle-orm/pglite/migrator');
    await migrate(handle.db as never, { migrationsFolder });
  } else {
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    await migrate(handle.db as never, { migrationsFolder });
  }
}
