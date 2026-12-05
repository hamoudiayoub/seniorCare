import { describe, expect, it } from 'vitest';
import { loadEnv } from './env';

const base = {
  JWT_SECRET: 'x'.repeat(32),
  HASH_PEPPER: 'y'.repeat(32),
  DATABASE_URL: 'postgres://localhost/seniorcare',
};

describe('loadEnv', () => {
  it('applies safe defaults', () => {
    const env = loadEnv(base);
    expect(env).toMatchObject({ NODE_ENV: 'development', APP_ROLE: 'all', PORT: 3000, THROTTLE_ENABLED: true, OTP_DEV_ECHO: false });
    expect(env.CORS_ORIGINS).toEqual([]);
  });

  it('parses booleans and lists from strings', () => {
    const env = loadEnv({ ...base, THROTTLE_ENABLED: 'false', CORS_ORIGINS: 'https://a.ma, https://b.ma' });
    expect(env.THROTTLE_ENABLED).toBe(false);
    expect(env.CORS_ORIGINS).toEqual(['https://a.ma', 'https://b.ma']);
  });

  it('rejects short secrets', () => {
    expect(() => loadEnv({ ...base, JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/);
  });

  it('requires DATABASE_URL for PostgreSQL', () => {
    expect(() => loadEnv({ JWT_SECRET: base.JWT_SECRET, HASH_PEPPER: base.HASH_PEPPER })).toThrow(/DATABASE_URL/);
  });

  it('refuses insecure settings in production', () => {
    expect(() =>
      loadEnv({ ...base, NODE_ENV: 'production', OTP_DEV_ECHO: 'true', SMS_PROVIDER: 'http', SMS_HTTP_URL: 'https://sms.ma', PUSH_PROVIDER: 'expo' }),
    ).toThrow(/OTP_DEV_ECHO/);
    expect(() => loadEnv({ ...base, NODE_ENV: 'production' })).toThrow(/SMS_PROVIDER/);
    expect(() =>
      loadEnv({ ...base, NODE_ENV: 'production', DB_DRIVER: 'pglite', SMS_PROVIDER: 'http', SMS_HTTP_URL: 'https://sms.ma', PUSH_PROVIDER: 'expo' }),
    ).toThrow(/DB_DRIVER/);
    expect(
      loadEnv({ ...base, NODE_ENV: 'production', SMS_PROVIDER: 'http', SMS_HTTP_URL: 'https://sms.ma', PUSH_PROVIDER: 'expo' }).NODE_ENV,
    ).toBe('production');
  });
});
