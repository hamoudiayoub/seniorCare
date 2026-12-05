import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/database/schema.ts',
  out: './drizzle',
  dbCredentials: { url: process.env.DATABASE_URL ?? 'postgres://seniorcare:seniorcare@localhost:5432/seniorcare' },
  strict: true,
  verbose: true,
});
