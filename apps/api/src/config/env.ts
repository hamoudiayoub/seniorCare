import { z } from 'zod';

const bool = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
  .transform((v) => v === true || v === 'true' || v === '1');

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    /** api = HTTP + WebSocket, worker = background jobs, all = both (local dev). */
    APP_ROLE: z.enum(['api', 'worker', 'all']).default('all'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

    DB_DRIVER: z.enum(['postgres', 'pglite']).default('postgres'),
    DATABASE_URL: z.string().optional(),
    PGLITE_DATA_DIR: z.string().optional(),
    DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
    DB_AUTO_MIGRATE: bool.default(false),
    DB_SEED_DEMO: bool.default(false),

    JWT_SECRET: z.string().min(32),
    HASH_PEPPER: z.string().min(32),
    JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
    REFRESH_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
    CORS_ORIGINS: z
      .string()
      .default('')
      .transform((v) =>
        v
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      ),

    OTP_DEV_ECHO: bool.default(false),
    SMS_PROVIDER: z.enum(['log', 'http']).default('log'),
    SMS_HTTP_URL: z.url().optional(),
    SMS_HTTP_TOKEN: z.string().optional(),
    PUSH_PROVIDER: z.enum(['log', 'expo']).default('log'),
    EXPO_ACCESS_TOKEN: z.string().optional(),
    REDIS_URL: z.string().optional(),

    THROTTLE_ENABLED: bool.default(true),
    /** Number of reverse-proxy hops in front of the API (1 behind the Kubernetes ingress). */
    TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
    THROTTLE_LIMIT: z.coerce.number().int().min(1).default(120),
    THROTTLE_TTL_SECONDS: z.coerce.number().int().min(1).default(60),
    SWAGGER_ENABLED: bool.optional(),

    SWEEP_INTERVAL_MS: z.coerce.number().int().min(1000).default(30_000),
    DISPATCH_INTERVAL_MS: z.coerce.number().int().min(500).default(5_000),
    MATERIALIZE_INTERVAL_MS: z.coerce.number().int().min(10_000).default(900_000),
    /**
     * Refuse to start when the runtime's tz database is outdated (reminders would ring at the wrong
     * hour). Defaults to true in production.
     */
    TZDATA_ENFORCE: bool.optional(),
  })
  .superRefine((env, ctx) => {
    if (env.DB_DRIVER === 'postgres' && !env.DATABASE_URL) {
      ctx.addIssue({ code: 'custom', path: ['DATABASE_URL'], message: 'Required when DB_DRIVER=postgres' });
    }
    if (env.NODE_ENV === 'production') {
      if (env.OTP_DEV_ECHO) {
        ctx.addIssue({ code: 'custom', path: ['OTP_DEV_ECHO'], message: 'Forbidden in production' });
      }
      if (env.DB_DRIVER !== 'postgres') {
        ctx.addIssue({ code: 'custom', path: ['DB_DRIVER'], message: 'Production requires PostgreSQL' });
      }
      if (env.DB_SEED_DEMO) {
        ctx.addIssue({ code: 'custom', path: ['DB_SEED_DEMO'], message: 'Forbidden in production' });
      }
      if (env.SMS_PROVIDER === 'log' || env.PUSH_PROVIDER === 'log') {
        ctx.addIssue({ code: 'custom', path: ['SMS_PROVIDER'], message: 'Real SMS and push providers are required in production' });
      }
    }
    if (env.SMS_PROVIDER === 'http' && !env.SMS_HTTP_URL) {
      ctx.addIssue({ code: 'custom', path: ['SMS_HTTP_URL'], message: 'Required when SMS_PROVIDER=http' });
    }
  });

export type Env = z.infer<typeof envSchema>;

/** Validates the environment once at boot and fails fast with a readable message. */
export function loadEnv(source: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${details}`);
  }
  return parsed.data;
}

export const ENV = Symbol('ENV');
